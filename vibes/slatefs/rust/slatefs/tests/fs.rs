use bytes::Bytes;
use object_store::memory::InMemory;
use object_store::ObjectStore;
use rand::rngs::StdRng;
use rand::{RngExt, SeedableRng};
use slatedb::Db;
use slatedb_common::clock::DefaultSystemClock;
use slatefs::*;
use std::sync::Arc;

async fn mount_on(store: Arc<dyn ObjectStore>, opts: Options) -> (Fs, Db) {
    let db = Db::builder("db", store)
        .with_merge_operator(Arc::new(ChunkMerge))
        .build()
        .await
        .unwrap();
    let fs = Fs::mount(db.clone(), Arc::new(DefaultSystemClock::new()), opts)
        .await
        .unwrap();
    (fs, db)
}

async fn mount_blobs(store: Arc<dyn ObjectStore>, blobs: Arc<MemBlobs>, opts: Options) -> (Fs, Db) {
    let db = Db::builder("db", store)
        .with_merge_operator(Arc::new(ChunkMerge))
        .build()
        .await
        .unwrap();
    let fs = Fs::mount_with_blobs(db.clone(), Arc::new(DefaultSystemClock::new()), opts, blobs)
        .await
        .unwrap();
    (fs, db)
}

/// 1 KiB chunks, and files of 3000 bytes or more in blobs.
fn small_blobs() -> Options {
    Options {
        blob_min: 3000,
        ..small_chunks()
    }
}

async fn mount() -> (Fs, Db) {
    mount_on(Arc::new(InMemory::new()), Options::default()).await
}

fn small_chunks() -> Options {
    Options {
        chunk_size: 1024,
        inline_max: 100,
        write_buffer: 8 * 1024,
        ..Options::default()
    }
}

fn pattern(len: usize, seed: u8) -> Bytes {
    Bytes::from(
        (0..len)
            .map(|i| (i as u8).wrapping_mul(31).wrapping_add(seed))
            .collect::<Vec<u8>>(),
    )
}

async fn count_keys(db: &Db, prefix: u8) -> usize {
    let mut it = db.scan(&[prefix][..]..&[prefix + 1][..]).await.unwrap();
    let mut n = 0;
    while it.next().await.unwrap().is_some() {
        n += 1;
    }
    n
}

/// Compares bytes without printing them all when they differ.
#[track_caller]
fn same(got: &[u8], want: &[u8], what: &str) {
    if got == want {
        return;
    }
    let at = got
        .iter()
        .zip(want)
        .position(|(a, b)| a != b)
        .unwrap_or(got.len().min(want.len()));
    panic!(
        "{what}: lengths {} and {}, first difference at byte {at}",
        got.len(),
        want.len()
    );
}

fn names(entries: &[(DirEntry, Stat)]) -> Vec<String> {
    entries
        .iter()
        .map(|(e, _)| String::from_utf8(e.name.clone()).unwrap())
        .collect()
}

#[tokio::test]
async fn files_and_directories() {
    let (fs, _db) = mount().await;
    fs.mkdir_path("/docs", 0o755).await.unwrap();
    fs.mkdir_all("/a/b/c", 0o755).await.unwrap();
    fs.write_file("/docs/hello.txt", Bytes::from_static(b"hello"), 0o644)
        .await
        .unwrap();
    assert_eq!(
        &fs.read_file("/docs/hello.txt").await.unwrap()[..],
        b"hello"
    );
    let st = fs.stat("/docs/hello.txt").await.unwrap();
    assert_eq!(
        (st.kind, st.size, st.nlink, st.mode),
        (FileType::File, 5, 1, 0o644)
    );
    assert_eq!(fs.stat("/a/b").await.unwrap().nlink, 3);
    assert_eq!(fs.stat("/").await.unwrap().nlink, 4);
    assert_eq!(names(&fs.readdir_path("/").await.unwrap()), ["a", "docs"]);
    assert_eq!(
        names(&fs.readdir_path("/docs").await.unwrap()),
        ["hello.txt"]
    );

    assert_eq!(fs.stat("/nope").await, Err(FsError::NotFound));
    assert_eq!(fs.stat("/docs/hello.txt/x").await, Err(FsError::NotDir));
    assert_eq!(
        fs.mkdir_path("/docs", 0o755).await.map(|_| ()),
        Err(FsError::Exists)
    );
    assert_eq!(fs.rmdir_path("/a").await, Err(FsError::NotEmpty));
    assert_eq!(fs.unlink_path("/a").await, Err(FsError::IsDir));
    assert_eq!(fs.rmdir_path("/docs/hello.txt").await, Err(FsError::NotDir));
    assert_eq!(fs.read_file("/docs").await.map(|_| ()), Err(FsError::IsDir));
    assert!(matches!(
        fs.mkdir_path("/", 0o755).await,
        Err(FsError::Invalid(_))
    ));

    // overwrite, then remove
    fs.write_file("/docs/hello.txt", Bytes::from_static(b"bye"), 0o644)
        .await
        .unwrap();
    assert_eq!(&fs.read_file("/docs/hello.txt").await.unwrap()[..], b"bye");
    fs.unlink_path("/docs/hello.txt").await.unwrap();
    assert_eq!(fs.stat("/docs/hello.txt").await, Err(FsError::NotFound));
    fs.rmdir_path("/docs").await.unwrap();
    fs.remove_all("/a").await.unwrap();
    assert!(fs.readdir_path("/").await.unwrap().is_empty());
    assert_eq!(fs.stat("/").await.unwrap().nlink, 2);
    assert_eq!(fs.statfs().inodes, 1);
}

#[tokio::test]
async fn inline_and_chunked_sizes() {
    let (fs, db) = mount_on(Arc::new(InMemory::new()), small_chunks()).await;
    for (i, len) in [
        0usize, 1, 99, 100, 101, 1023, 1024, 1025, 2048, 5000, 20_000,
    ]
    .into_iter()
    .enumerate()
    {
        let path = format!("/f{len}");
        let data = pattern(len, i as u8);
        fs.write_file(&path, data.clone(), 0o644).await.unwrap();
        same(
            &fs.read_file(&path).await.unwrap(),
            &data,
            &format!("len {len}"),
        );
        assert_eq!(fs.stat(&path).await.unwrap().size, len as u64);
    }
    // files of at most inline_max bytes take no chunk
    let chunks = count_keys(&db, b'c').await;
    assert_eq!(chunks, 1 + 1 + 1 + 2 + 2 + 5 + 20);
    fs.remove_all("/f20000").await.unwrap();
    fs.sync().await.unwrap();
    assert_eq!(count_keys(&db, b'c').await, chunks - 20);
    assert_eq!(count_keys(&db, b'g').await, 0);
}

#[tokio::test]
async fn handles_read_write_append() {
    let (fs, _db) = mount_on(Arc::new(InMemory::new()), small_chunks()).await;
    let fd = fs
        .open_path("/log", O_WRONLY | O_CREAT | O_APPEND, 0o644)
        .await
        .unwrap();
    for i in 0..500 {
        fs.write(fd, 0, Bytes::from(format!("line {i:04}\n")))
            .await
            .unwrap();
    }
    // visible before close, through stat and through another handle
    assert_eq!(fs.stat("/log").await.unwrap().size, 500 * 10);
    let rd = fs.open_path("/log", O_RDONLY, 0).await.unwrap();
    assert_eq!(&fs.read(rd, 4990, 100).await.unwrap()[..], b"line 0499\n");
    assert_eq!(fs.read(rd, 5000, 10).await.unwrap().len(), 0);
    assert_eq!(
        fs.write(rd, 0, Bytes::from_static(b"x")).await,
        Err(FsError::BadFd)
    );
    assert_eq!(fs.read(fd, 0, 1).await.map(|_| ()), Err(FsError::BadFd));
    fs.close(fd).await.unwrap();
    fs.close(rd).await.unwrap();
    assert_eq!(fs.close(rd).await, Err(FsError::BadFd));
    let all = fs.read_file("/log").await.unwrap();
    assert_eq!(all.len(), 5000);
    assert_eq!(&all[1230..1240], b"line 0123\n");

    assert_eq!(
        fs.open_path("/log", O_WRONLY | O_CREAT | O_EXCL, 0o644)
            .await,
        Err(FsError::Exists)
    );
    let fd = fs.open_path("/log", O_RDWR | O_TRUNC, 0).await.unwrap();
    assert_eq!(fs.fstat(fd).await.unwrap().size, 0);
    fs.write(fd, 3, Bytes::from_static(b"abc")).await.unwrap();
    assert_eq!(&fs.read(fd, 0, 10).await.unwrap()[..], b"\0\0\0abc");
    fs.fsync(fd).await.unwrap();
    fs.close(fd).await.unwrap();
    assert_eq!(fs.statfs().open_files, 0);
}

#[tokio::test]
async fn sparse_and_truncate() {
    let (fs, db) = mount_on(Arc::new(InMemory::new()), small_chunks()).await;
    let fd = fs
        .open_path("/sparse", O_RDWR | O_CREAT, 0o644)
        .await
        .unwrap();
    fs.write(fd, 100_000, Bytes::from_static(b"end"))
        .await
        .unwrap();
    fs.fsync(fd).await.unwrap();
    assert_eq!(fs.fstat(fd).await.unwrap().size, 100_003);
    assert_eq!(count_keys(&db, b'c').await, 1); // holes take no space
    let got = fs.read(fd, 99_990, 100).await.unwrap();
    assert_eq!(&got[..], b"\0\0\0\0\0\0\0\0\0\0end");
    assert!(fs.read(fd, 0, 5000).await.unwrap().iter().all(|&b| b == 0));

    // shrink into the middle of a chunk, then grow: the cut part reads as zeros
    fs.write(fd, 0, pattern(5000, 7)).await.unwrap();
    fs.ftruncate(fd, 1500).await.unwrap();
    assert_eq!(count_keys(&db, b'c').await, 2);
    fs.ftruncate(fd, 4000).await.unwrap();
    let got = fs.read(fd, 0, 4000).await.unwrap();
    assert_eq!(&got[..1500], &pattern(5000, 7)[..1500]);
    assert!(got[1500..].iter().all(|&b| b == 0));
    fs.close(fd).await.unwrap();

    // a file stored in its inode keeps its content when it grows far past it
    fs.write_file("/grow", Bytes::from_static(b"start"), 0o644)
        .await
        .unwrap();
    let fd = fs.open_path("/grow", O_RDWR, 0).await.unwrap();
    fs.write(fd, 5000, Bytes::from_static(b"far"))
        .await
        .unwrap();
    fs.close(fd).await.unwrap();
    let grown = fs.read_file("/grow").await.unwrap();
    assert_eq!((&grown[..5], &grown[5000..]), (&b"start"[..], &b"far"[..]));
    fs.unlink_path("/grow").await.unwrap();
    fs.sync().await.unwrap();

    // by path, down to an inline file and to nothing
    fs.truncate_path("/sparse", 50).await.unwrap();
    same(
        &fs.read_file("/sparse").await.unwrap(),
        &pattern(5000, 7)[..50],
        "truncated to inline",
    );
    assert_eq!(count_keys(&db, b'c').await, 0);
    fs.truncate_path("/sparse", 0).await.unwrap();
    assert_eq!(fs.read_file("/sparse").await.unwrap().len(), 0);
    fs.truncate_path("/sparse", 3000).await.unwrap();
    assert!(fs
        .read_file("/sparse")
        .await
        .unwrap()
        .iter()
        .all(|&b| b == 0));
    assert_eq!(fs.stat("/sparse").await.unwrap().size, 3000);
}

#[tokio::test]
async fn rename_link_symlink() {
    let (fs, _db) = mount().await;
    fs.mkdir_all("/a/sub", 0o755).await.unwrap();
    fs.mkdir_path("/b", 0o755).await.unwrap();
    fs.write_file("/a/one", Bytes::from_static(b"1"), 0o644)
        .await
        .unwrap();
    fs.write_file("/b/two", Bytes::from_static(b"22"), 0o644)
        .await
        .unwrap();

    fs.rename_path("/a/one", "/b/uno").await.unwrap();
    assert_eq!(fs.stat("/a/one").await, Err(FsError::NotFound));
    assert_eq!(&fs.read_file("/b/uno").await.unwrap()[..], b"1");
    // replaces an existing file
    fs.rename_path("/b/uno", "/b/two").await.unwrap();
    assert_eq!(&fs.read_file("/b/two").await.unwrap()[..], b"1");
    assert_eq!(names(&fs.readdir_path("/b").await.unwrap()), ["two"]);
    // directories: move, and the rules
    fs.rename_path("/a/sub", "/b/sub").await.unwrap();
    assert_eq!(fs.stat("/a").await.unwrap().nlink, 2);
    assert_eq!(fs.stat("/b").await.unwrap().nlink, 3);
    assert_eq!(
        fs.stat("/b/sub/..").await.unwrap().ino,
        fs.stat("/b").await.unwrap().ino
    );
    assert!(matches!(
        fs.rename_path("/b", "/b/sub/inside").await,
        Err(FsError::Invalid(_))
    ));
    assert_eq!(fs.rename_path("/b/two", "/a").await, Err(FsError::IsDir));
    assert_eq!(fs.rename_path("/a", "/b/two").await, Err(FsError::NotDir));
    assert_eq!(fs.rename_path("/a", "/b").await, Err(FsError::NotEmpty));
    fs.rename_path("/b/sub", "/a").await.unwrap(); // onto an empty directory
    assert_eq!(fs.stat("/b/sub").await, Err(FsError::NotFound));
    assert_eq!(fs.stat("/").await.unwrap().nlink, 4);

    // hard links share the inode
    fs.link_path("/b/two", "/a/dos").await.unwrap();
    assert_eq!(fs.stat("/a/dos").await.unwrap().nlink, 2);
    fs.write_file("/a/dos", Bytes::from_static(b"changed"), 0o644)
        .await
        .unwrap();
    assert_eq!(&fs.read_file("/b/two").await.unwrap()[..], b"changed");
    fs.unlink_path("/b/two").await.unwrap();
    assert_eq!(fs.stat("/a/dos").await.unwrap().nlink, 1);
    assert_eq!(&fs.read_file("/a/dos").await.unwrap()[..], b"changed");

    // symlinks: relative, absolute, in the middle of a path, dangling, loops
    fs.symlink_path("dos", "/a/rel").await.unwrap();
    fs.symlink_path("/a", "/abs").await.unwrap();
    assert_eq!(&fs.read_file("/a/rel").await.unwrap()[..], b"changed");
    assert_eq!(&fs.read_file("/abs/rel").await.unwrap()[..], b"changed");
    assert_eq!(fs.lstat("/a/rel").await.unwrap().kind, FileType::Symlink);
    assert_eq!(fs.stat("/a/rel").await.unwrap().kind, FileType::File);
    assert_eq!(&fs.readlink_path("/abs").await.unwrap()[..], b"/a");
    fs.symlink_path("missing", "/dangling").await.unwrap();
    assert_eq!(fs.stat("/dangling").await, Err(FsError::NotFound));
    fs.symlink_path("/loop2", "/loop1").await.unwrap();
    fs.symlink_path("/loop1", "/loop2").await.unwrap();
    assert_eq!(fs.stat("/loop1").await, Err(FsError::Loop));
    // writing through a symlink reaches its target
    fs.write_file("/a/rel", Bytes::from_static(b"via link"), 0o644)
        .await
        .unwrap();
    assert_eq!(&fs.read_file("/a/dos").await.unwrap()[..], b"via link");

    let st = fs
        .setattr_path(
            "/a/dos",
            SetAttr {
                mode: Some(0o600),
                mtime: Some(42),
                ..Default::default()
            },
        )
        .await
        .unwrap();
    assert_eq!((st.mode, st.mtime), (0o600, 42));
}

#[tokio::test]
async fn unlink_while_open() {
    let (fs, db) = mount_on(Arc::new(InMemory::new()), small_chunks()).await;
    fs.write_file("/tmp", pattern(10_000, 1), 0o644)
        .await
        .unwrap();
    let fd = fs.open_path("/tmp", O_RDWR, 0).await.unwrap();
    fs.unlink_path("/tmp").await.unwrap();
    assert_eq!(fs.stat("/tmp").await, Err(FsError::NotFound));
    // the handle still works
    same(
        &fs.read(fd, 0, 10_000).await.unwrap(),
        &pattern(10_000, 1),
        "unlinked",
    );
    fs.write(fd, 10_000, pattern(30_000, 2)).await.unwrap();
    same(
        &fs.read(fd, 10_000, 30_000).await.unwrap(),
        &pattern(30_000, 2),
        "unlinked, written",
    );
    assert_eq!(fs.fstat(fd).await.unwrap().nlink, 0);
    assert_eq!(count_keys(&db, b'o').await, 1);
    fs.close(fd).await.unwrap();
    fs.sync().await.unwrap();
    assert_eq!(count_keys(&db, b'c').await, 0);
    assert_eq!(count_keys(&db, b'o').await, 0);
    assert_eq!(count_keys(&db, b'i').await, 1);
    assert_eq!(fs.statfs().inodes, 1);
    assert_eq!(fs.statfs().bytes, 0);
}

/// Random writes, reads and truncates against a `Vec<u8>` that does the same.
#[tokio::test]
async fn random_io_matches_model() {
    random_io(None).await;
}

/// The same with a blob store and a low threshold: the file moves into a blob
/// when it grows and back into the database when it is emptied, many times.
#[tokio::test]
async fn random_io_matches_model_with_blobs() {
    random_io(Some(Arc::new(MemBlobs::new()))).await;
}

async fn random_io(blobs: Option<Arc<MemBlobs>>) {
    let remount = |store: Arc<dyn ObjectStore>| {
        let blobs = blobs.clone();
        async move {
            match blobs {
                Some(blobs) => {
                    let opts = Options {
                        blob_min: 10_000,
                        ..small_chunks()
                    };
                    mount_blobs(store, blobs, opts).await
                }
                None => mount_on(store, small_chunks()).await,
            }
        }
    };
    for seed in 0..12u64 {
        let store: Arc<dyn ObjectStore> = Arc::new(InMemory::new());
        let (mut fs, mut db) = remount(store.clone()).await;
        let mut was_blob = [0u32; 2];
        let mut rng = StdRng::seed_from_u64(seed);
        let mut model: Vec<u8> = Vec::new();
        let mut fd = fs.open_path("/f", O_RDWR | O_CREAT, 0o644).await.unwrap();
        for step in 0..800 {
            match rng.random_range(0..100) {
                0..=54 => {
                    let offset = rng.random_range(0..12_000usize);
                    let len = match rng.random_range(0..4) {
                        0 => rng.random_range(1..40),
                        1 => rng.random_range(1..1500),
                        2 => 1024 * rng.random_range(1..4),
                        _ => rng.random_range(1..6000),
                    };
                    let data: Vec<u8> = (0..len).map(|_| rng.random()).collect();
                    if model.len() < offset + len {
                        model.resize(offset + len, 0);
                    }
                    model[offset..offset + len].copy_from_slice(&data);
                    assert_eq!(
                        fs.write(fd, offset as u64, Bytes::from(data))
                            .await
                            .unwrap(),
                        len
                    );
                }
                55..=79 => {
                    let offset = rng.random_range(0..14_000usize);
                    let len = rng.random_range(0..5000usize);
                    let got = fs.read(fd, offset as u64, len).await.unwrap();
                    let end = model.len().min(offset + len);
                    let want = if offset < end {
                        &model[offset..end]
                    } else {
                        &[][..]
                    };
                    same(
                        &got,
                        want,
                        &format!("seed {seed} step {step}: read {offset}+{len}"),
                    );
                }
                80..=87 => {
                    let size = rng.random_range(0..14_000usize);
                    model.resize(size, 0);
                    fs.ftruncate(fd, size as u64).await.unwrap();
                }
                88..=92 => fs.fsync(fd).await.unwrap(),
                93..=96 => {
                    fs.close(fd).await.unwrap();
                    same(
                        &fs.read_file("/f").await.unwrap(),
                        &model,
                        &format!("seed {seed} step {step}"),
                    );
                    fd = fs.open_path("/f", O_RDWR, 0).await.unwrap();
                }
                _ => {
                    // unmount and mount again from the object store
                    fs.close(fd).await.unwrap();
                    fs.sync().await.unwrap();
                    db.close().await.unwrap();
                    (fs, db) = remount(store.clone()).await;
                    fd = fs.open_path("/f", O_RDWR, 0).await.unwrap();
                }
            }
            let stat = fs.fstat(fd).await.unwrap();
            assert_eq!(stat.size, model.len() as u64, "seed {seed} step {step}");
            was_blob[stat.blob as usize] += 1;
            if step % 20 == 0 {
                // truncate to nothing now and then, which empties a blob file back into its inode
                model.clear();
                fs.ftruncate(fd, 0).await.unwrap();
                assert!(!fs.fstat(fd).await.unwrap().blob);
            }
        }
        fs.close(fd).await.unwrap();
        same(&fs.read_file("/f").await.unwrap(), &model, "at the end");
        // no chunk is stored past the end of the file
        fs.sync().await.unwrap();
        let chunks = count_keys(&db, b'c').await;
        assert!(
            chunks <= model.len().div_ceil(1024),
            "seed {seed}: {chunks} chunks for {} bytes",
            model.len()
        );
        if let Some(blobs) = &blobs {
            // the file was in both forms, and is in exactly one of them now
            assert!(
                was_blob[0] > 100 && was_blob[1] > 100,
                "seed {seed}: {was_blob:?}"
            );
            let stat = fs.stat("/f").await.unwrap();
            assert_eq!(
                blobs.len_of(stat.ino),
                stat.blob.then_some(model.len() as u64),
                "seed {seed}"
            );
            assert!(
                !stat.blob || chunks == 0,
                "seed {seed}: a blob file with {chunks} chunks"
            );
            fs.unlink_path("/f").await.unwrap();
            assert_eq!(blobs.count(), 0, "seed {seed}");
        }
        db.close().await.unwrap();
    }
}

#[tokio::test]
async fn sequential_read_of_large_file() {
    let (fs, _db) = mount().await;
    let data = pattern(3 * 1024 * 1024 + 12345, 9);
    fs.write_file("/big", data.clone(), 0o644).await.unwrap();
    let fd = fs.open_path("/big", O_RDONLY, 0).await.unwrap();
    let mut got = Vec::new();
    loop {
        let piece = fs.read(fd, got.len() as u64, 100_000).await.unwrap();
        if piece.is_empty() {
            break;
        }
        got.extend_from_slice(&piece);
    }
    assert_eq!(got.len(), data.len());
    assert!(got == data[..]);
    // a random read after the sequential ones
    same(
        &fs.read(fd, 1_000_000, 70_000).await.unwrap(),
        &data[1_000_000..1_070_000],
        "random read",
    );
    fs.close(fd).await.unwrap();
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn concurrent_creates_and_remount() {
    let store: Arc<dyn ObjectStore> = Arc::new(InMemory::new());
    let (fs, db) = mount_on(store.clone(), Options::default()).await;
    let mut tasks = Vec::new();
    for t in 0..8 {
        let fs = fs.clone();
        tasks.push(tokio::spawn(async move {
            fs.mkdir_path(&format!("/d{t}"), 0o755).await.unwrap();
            for i in 0..200 {
                let data = pattern(if i % 10 == 0 { 100_000 } else { 200 }, (t * 31 + i) as u8);
                fs.write_file(&format!("/d{t}/f{i}"), data, 0o644)
                    .await
                    .unwrap();
            }
            for i in (0..200).step_by(3) {
                fs.unlink_path(&format!("/d{t}/f{i}")).await.unwrap();
            }
        }));
    }
    for task in tasks {
        task.await.unwrap();
    }
    let (inodes, bytes) = (fs.statfs().inodes, fs.statfs().bytes);
    assert_eq!(inodes, 1 + 8 + 8 * (200 - 67));
    fs.unmount().await.unwrap();
    db.close().await.unwrap();

    let (fs, _db) = mount_on(store, Options::default()).await;
    assert_eq!((fs.statfs().inodes, fs.statfs().bytes), (inodes, bytes));
    for t in 0..8 {
        let entries = fs.readdir_path(&format!("/d{t}")).await.unwrap();
        assert_eq!(entries.len(), 200 - 67);
        for i in [1usize, 10, 100, 199] {
            let want = pattern(if i % 10 == 0 { 100_000 } else { 200 }, (t * 31 + i) as u8);
            same(
                &fs.read_file(&format!("/d{t}/f{i}")).await.unwrap(),
                &want,
                "after remount",
            );
        }
        assert_eq!(fs.stat(&format!("/d{t}/f0")).await, Err(FsError::NotFound));
    }
    // new inode numbers do not collide with old ones
    fs.write_file("/new", Bytes::from_static(b"x"), 0o644)
        .await
        .unwrap();
    assert!(fs.stat("/new").await.unwrap().ino > inodes);
}

/// Small random writes to a large file while SlateDB flushes memtables and
/// compacts all the time: patches meet their chunks in every order.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn patches_survive_flushes_and_compactions() {
    use slatedb::config::{CompactorOptions, Settings};
    use std::time::Duration;
    let store: Arc<dyn ObjectStore> = Arc::new(InMemory::new());
    let open = |store: Arc<dyn ObjectStore>| async move {
        let settings = Settings {
            flush_interval: Some(Duration::from_millis(5)),
            l0_sst_size_bytes: 128 * 1024,
            compactor_options: Some(CompactorOptions {
                poll_interval: Duration::from_millis(20),
                ..CompactorOptions::default()
            }),
            ..Settings::default()
        };
        let db = Db::builder("db", store)
            .with_settings(settings)
            .with_merge_operator(Arc::new(ChunkMerge))
            .build()
            .await
            .unwrap();
        let opts = Options {
            chunk_size: 4096,
            inline_max: 256,
            write_buffer: 32 * 1024,
            ..Options::default()
        };
        let fs = Fs::mount(db.clone(), Arc::new(DefaultSystemClock::new()), opts)
            .await
            .unwrap();
        (fs, db)
    };
    let (mut fs, mut db) = open(store.clone()).await;
    let mut rng = StdRng::seed_from_u64(99);
    let size = 600_000usize;
    let mut model = vec![0u8; size];
    for (i, b) in model.iter_mut().enumerate() {
        *b = (i / 7) as u8;
    }
    fs.write_file("/db.bin", Bytes::from(model.clone()), 0o644)
        .await
        .unwrap();
    let mut fd = fs.open_path("/db.bin", O_RDWR, 0).await.unwrap();
    for step in 0..6000 {
        let offset = rng.random_range(0..size - 700);
        let len = rng.random_range(1..700);
        let data: Vec<u8> = (0..len).map(|_| rng.random()).collect();
        model[offset..offset + len].copy_from_slice(&data);
        fs.write(fd, offset as u64, Bytes::from(data))
            .await
            .unwrap();
        if step % 97 == 0 {
            let at = rng.random_range(0..size - 20_000);
            same(
                &fs.read(fd, at as u64, 20_000).await.unwrap(),
                &model[at..at + 20_000],
                &format!("step {step}"),
            );
        }
        if step % 1500 == 1499 {
            fs.close(fd).await.unwrap();
            fs.sync().await.unwrap();
            db.close().await.unwrap();
            (fs, db) = open(store.clone()).await;
            fd = fs.open_path("/db.bin", O_RDWR, 0).await.unwrap();
        }
    }
    fs.close(fd).await.unwrap();
    same(
        &fs.read_file("/db.bin").await.unwrap(),
        &model,
        "at the end",
    );
    // the tree did get compacted while this ran
    let manifest = db.manifest();
    assert!(
        !manifest.compacted().is_empty(),
        "no sorted run: nothing was compacted"
    );
    // give the compactor time to fold what is left, then read again
    tokio::time::sleep(Duration::from_millis(500)).await;
    same(
        &fs.read_file("/db.bin").await.unwrap(),
        &model,
        "after more compaction",
    );
}

/// What `mount` repairs: a truncate cut short by a crash, and a file that was
/// unlinked while open and never closed.
#[tokio::test]
async fn mount_finishes_interrupted_work() {
    let store: Arc<dyn ObjectStore> = Arc::new(InMemory::new());
    let (fs, db) = mount_on(store.clone(), small_chunks()).await;
    fs.write_file("/cut", pattern(10_000, 1), 0o644)
        .await
        .unwrap();
    fs.write_file("/gone", pattern(8_000, 2), 0o644)
        .await
        .unwrap();
    let ino = fs.stat("/cut").await.unwrap().ino;
    // As a crash would leave it: the inode says 3000 bytes, the record of the
    // chunks to delete is stored, the chunks are still there.
    fs.truncate_path("/cut", 3000).await.unwrap();
    let mut batch = slatedb::WriteBatch::new();
    for index in 3..10u64 {
        batch.put(keys::chunk(ino, index), chunk::encode_full(&[0xAA; 1024]));
    }
    batch.put(keys::gc(ino, 3), 10u64.to_le_bytes());
    db.write(batch).await.unwrap();
    let _fd = fs.open_path("/gone", O_RDONLY, 0).await.unwrap();
    fs.unlink_path("/gone").await.unwrap();
    assert_eq!(count_keys(&db, b'o').await, 1);
    db.flush().await.unwrap();
    drop(fs); // no close, no sync
    db.close().await.unwrap();

    let (fs, db) = mount_on(store, small_chunks()).await;
    assert_eq!(count_keys(&db, b'g').await, 0);
    assert_eq!(count_keys(&db, b'o').await, 0);
    assert_eq!(count_keys(&db, b'c').await, 3);
    assert_eq!(count_keys(&db, b'i').await, 2);
    // growing the truncated file shows zeros, not the stale chunks
    fs.truncate_path("/cut", 9000).await.unwrap();
    let data = fs.read_file("/cut").await.unwrap();
    same(&data[..3000], &pattern(10_000, 1)[..3000], "kept part");
    assert!(data[3000..].iter().all(|&b| b == 0));
    assert_eq!((fs.statfs().inodes, fs.statfs().bytes), (2, 9000));
}

#[tokio::test]
async fn large_files_live_in_blobs() {
    let store: Arc<dyn ObjectStore> = Arc::new(InMemory::new());
    let blobs = Arc::new(MemBlobs::new());
    let (fs, db) = mount_blobs(store.clone(), blobs.clone(), small_blobs()).await;

    // written whole: below the threshold in the database, at it in a blob
    fs.write_file("/small", pattern(2999, 1), 0o644)
        .await
        .unwrap();
    fs.write_file("/big", pattern(3000, 2), 0o644)
        .await
        .unwrap();
    let (small, big) = (
        fs.stat("/small").await.unwrap(),
        fs.stat("/big").await.unwrap(),
    );
    assert_eq!((small.blob, big.blob), (false, true));
    assert_eq!(
        (blobs.len_of(small.ino), blobs.len_of(big.ino)),
        (None, Some(3000))
    );
    assert_eq!(count_keys(&db, b'c').await, 3);
    same(
        &fs.read_file("/big").await.unwrap(),
        &pattern(3000, 2),
        "blob file",
    );

    // grown through a handle: inline -> chunks with patches and a hole -> blob
    let fd = fs
        .open_path("/grow", O_RDWR | O_CREAT, 0o644)
        .await
        .unwrap();
    let mut model = b"tiny".to_vec();
    fs.write(fd, 0, Bytes::from_static(b"tiny")).await.unwrap();
    fs.fsync(fd).await.unwrap();
    let mut put = |offset: usize, data: Bytes| {
        if model.len() < offset + data.len() {
            model.resize(offset + data.len(), 0);
        }
        model[offset..offset + data.len()].copy_from_slice(&data);
        (offset as u64, data)
    };
    for (offset, data) in [put(1500, pattern(700, 3)), put(100, pattern(50, 4))] {
        fs.write(fd, offset, data).await.unwrap();
    }
    fs.fsync(fd).await.unwrap(); // 2200 bytes: three chunks in the database
    assert!(!fs.fstat(fd).await.unwrap().blob);
    assert_eq!(count_keys(&db, b'c').await, 6);
    // patches on stored chunks, then a write far past the end
    for (offset, data) in [
        put(1100, pattern(30, 5)),
        put(2040, pattern(20, 6)),
        put(6000, pattern(10, 7)),
    ] {
        fs.write(fd, offset, data).await.unwrap();
    }
    let stat = fs.fstat(fd).await.unwrap();
    assert!(stat.blob, "6010 bytes is past the threshold");
    assert_eq!(blobs.len_of(stat.ino), Some(6010));
    let model_now = model.clone();
    same(
        &fs.read(fd, 0, 10_000).await.unwrap(),
        &model_now,
        "promoted file",
    );
    assert_eq!(count_keys(&db, b'c').await, 3, "its chunks are gone");
    assert_eq!(count_keys(&db, b'g').await, 0);

    // reads and writes go to the blob; truncate both ways
    let mut put = |offset: usize, data: Bytes| {
        if model.len() < offset + data.len() {
            model.resize(offset + data.len(), 0);
        }
        model[offset..offset + data.len()].copy_from_slice(&data);
        (offset as u64, data)
    };
    for (offset, data) in [
        put(5990, pattern(100, 8)),
        put(0, pattern(1, 9)),
        put(9000, pattern(5, 10)),
    ] {
        fs.write(fd, offset, data).await.unwrap();
    }
    same(
        &fs.read(fd, 5000, 5000).await.unwrap(),
        &model[5000..],
        "blob after writes",
    );
    model.truncate(4000);
    fs.ftruncate(fd, 4000).await.unwrap();
    model.resize(7000, 0);
    fs.ftruncate(fd, 7000).await.unwrap();
    same(
        &fs.read(fd, 0, 10_000).await.unwrap(),
        &model,
        "blob after truncates",
    );
    assert_eq!(blobs.len_of(stat.ino), Some(7000));
    fs.close(fd).await.unwrap();

    // survives a remount; a blob file below the threshold stays a blob until emptied
    fs.unmount().await.unwrap();
    db.close().await.unwrap();
    let (fs, db) = mount_blobs(store, blobs.clone(), small_blobs()).await;
    same(
        &fs.read_file("/grow").await.unwrap(),
        &model,
        "after remount",
    );
    fs.truncate_path("/grow", 10).await.unwrap();
    assert!(fs.stat("/grow").await.unwrap().blob);
    fs.write_file("/grow", Bytes::from_static(b"small again"), 0o644)
        .await
        .unwrap();
    assert!(!fs.stat("/grow").await.unwrap().blob);
    assert_eq!(blobs.len_of(stat.ino), None);
    assert_eq!(&fs.read_file("/grow").await.unwrap()[..], b"small again");

    // deleting: at once, through rename, and when the last handle closes
    fs.write_file("/victim", pattern(5000, 11), 0o644)
        .await
        .unwrap();
    assert_eq!(blobs.count(), 2);
    fs.rename_path("/small", "/victim").await.unwrap();
    assert_eq!(blobs.count(), 1);
    let fd = fs.open_path("/big", O_RDWR, 0).await.unwrap();
    fs.unlink_path("/big").await.unwrap();
    fs.write(fd, 3000, pattern(3000, 12)).await.unwrap();
    let both = [&pattern(3000, 2)[..], &pattern(3000, 12)[..]].concat();
    same(&fs.read(fd, 0, 6000).await.unwrap(), &both, "unlinked blob");
    assert_eq!(blobs.count(), 1);
    fs.close(fd).await.unwrap();
    assert_eq!(blobs.count(), 0);
    fs.sync().await.unwrap();
    assert_eq!(
        (count_keys(&db, b'c').await, count_keys(&db, b'o').await),
        (3, 0)
    );
    assert_eq!(fs.statfs().bytes, 2999 + 11);
}

/// What a crash can do to blobs, and what the next mount makes of it.
#[tokio::test]
async fn mount_repairs_blobs() {
    let store: Arc<dyn ObjectStore> = Arc::new(InMemory::new());
    let blobs = Arc::new(MemBlobs::new());
    let (fs, db) = mount_blobs(store.clone(), blobs.clone(), small_blobs()).await;
    fs.write_file("/kept", pattern(5000, 1), 0o644)
        .await
        .unwrap();
    fs.write_file("/chunked", pattern(2000, 2), 0o644)
        .await
        .unwrap();
    let kept = fs.stat("/kept").await.unwrap().ino;
    let chunked = fs.stat("/chunked").await.unwrap().ino;
    // appended data whose new size never reached the inode
    blobs.write(kept, 5000, pattern(900, 3)).await.unwrap();
    // a blob for a file that is still in the database (a promotion cut short),
    // and one for an inode that does not exist (a create cut short)
    blobs.create(chunked).await.unwrap();
    blobs.write(chunked, 0, pattern(4000, 4)).await.unwrap();
    blobs.create(999).await.unwrap();
    db.flush().await.unwrap();
    drop(fs); // no unmount
    db.close().await.unwrap();

    let (fs, _db) = mount_blobs(store, blobs.clone(), small_blobs()).await;
    assert_eq!(blobs.count(), 1);
    assert_eq!(blobs.len_of(kept), Some(5000));
    same(
        &fs.read_file("/kept").await.unwrap(),
        &pattern(5000, 1),
        "blob after repair",
    );
    same(
        &fs.read_file("/chunked").await.unwrap(),
        &pattern(2000, 2),
        "chunked file",
    );
    // growing the file shows zeros, not the lost append
    fs.truncate_path("/kept", 5500).await.unwrap();
    assert!(fs.read_file("/kept").await.unwrap()[5000..]
        .iter()
        .all(|&b| b == 0));
}

/// The tree of a volume as sorted lines: path, kind, size, link count.
async fn tree_of(fs: &Fs) -> Vec<String> {
    let mut out = Vec::new();
    let mut stack = vec![String::new()];
    while let Some(dir) = stack.pop() {
        let listed = fs
            .readdir_path(if dir.is_empty() { "/" } else { &dir })
            .await
            .unwrap();
        for (entry, stat) in listed {
            let path = format!("{dir}/{}", String::from_utf8(entry.name).unwrap());
            out.push(format!(
                "{path} {:?} {} {}",
                stat.kind, stat.size, stat.nlink
            ));
            if stat.kind == FileType::Dir {
                stack.push(path);
            }
        }
    }
    out.sort();
    out
}

/// Random creates, removes, renames and links on two volumes, one with the name
/// index and one without: every call must end the same way, and the trees must
/// be equal, also after both are mounted again (which loads the index).
#[tokio::test]
async fn name_index_changes_nothing() {
    let mount_one = |store: Arc<dyn ObjectStore>, name_index: bool| async move {
        mount_on(
            store,
            Options {
                name_index,
                ..small_chunks()
            },
        )
        .await
    };
    for seed in 0..3u64 {
        let stores: [Arc<dyn ObjectStore>; 2] =
            [Arc::new(InMemory::new()), Arc::new(InMemory::new())];
        let mut with = mount_one(stores[0].clone(), true).await;
        let mut without = mount_one(stores[1].clone(), false).await;
        assert!(!without.0.index_ready().await);
        assert!(matches!(without.0.search("x", 1), Err(FsError::Invalid(_))));
        // what the checks below expect of the index's last load, and what they saw
        let mut expect_snapshot = false;
        let (mut replayed, mut from_snapshot) = (0, 0);
        let mut rng = StdRng::seed_from_u64(seed);
        let path = |rng: &mut StdRng| {
            let depth = rng.random_range(1..4);
            (0..depth)
                .map(|_| format!("/n{}", rng.random_range(0..6)))
                .collect::<String>()
        };
        for step in 0..2500 {
            let (a, b) = (path(&mut rng), path(&mut rng));
            let op = rng.random_range(0..100);
            let size = rng.random_range(0..3000);
            let mut results = Vec::new();
            for fs in [&with.0, &without.0] {
                let result = match op {
                    0..=24 => fs.write_file(&a, pattern(size, step as u8), 0o644).await,
                    25..=39 => fs.mkdir_path(&a, 0o755).await.map(|_| ()),
                    40..=44 => fs.mkdir_all(&a, 0o755).await,
                    45..=59 => fs.unlink_path(&a).await,
                    60..=67 => fs.rmdir_path(&a).await,
                    68..=84 => fs.rename_path(&a, &b).await,
                    85..=90 => fs.link_path(&a, &b).await.map(|_| ()),
                    91..=94 => fs.symlink_path(&b, &a).await.map(|_| ()),
                    95..=97 => fs.remove_all(&a).await,
                    _ => fs.stat(&a).await.map(|_| ()),
                };
                results.push(result);
            }
            assert_eq!(
                results[0], results[1],
                "seed {seed} step {step}: op {op} on {a} {b}"
            );
            if step % 400 == 399 {
                let tree = tree_of(&with.0).await;
                assert_eq!(tree, tree_of(&without.0).await, "seed {seed} step {step}");
                // The index has loaded by now, in the background: from the snapshot
                // after a clean unmount, by a scan otherwise.
                assert!(with.0.index_ready().await);
                let stat = with.0.statfs();
                assert_eq!(
                    stat.index_from_snapshot, expect_snapshot,
                    "seed {seed} step {step}"
                );
                replayed += stat.index_replayed;
                from_snapshot += stat.index_from_snapshot as u32;
                // every entry is found by name, under its path
                let mut found: Vec<String> = with
                    .0
                    .search("", usize::MAX)
                    .unwrap()
                    .into_iter()
                    .map(|f| String::from_utf8(f.path).unwrap())
                    .collect();
                found.sort();
                let paths: Vec<String> = tree
                    .iter()
                    .map(|line| line.split(' ').next().unwrap().to_string())
                    .collect();
                assert_eq!(found, paths, "seed {seed} step {step}");
                assert_eq!(with.0.statfs().index_entries as usize, paths.len());
                // mount both again: one of them cleanly, one not
                for (fs, db) in [&with, &without] {
                    if step % 800 == 399 {
                        fs.unmount().await.unwrap();
                    } else {
                        fs.sync().await.unwrap();
                    }
                    db.close().await.unwrap();
                }
                with = mount_one(stores[0].clone(), true).await;
                without = mount_one(stores[1].clone(), false).await;
                expect_snapshot = step % 800 == 399;
                // Read at once, while the index loads; the steps that follow
                // change the tree during the load too.
                assert_eq!(
                    tree_of(&with.0).await,
                    tree,
                    "seed {seed} step {step}: after a mount"
                );
            }
        }
        let _ = replayed; // these trees load at once; the next test has a large one
        assert!(from_snapshot > 0, "seed {seed}: no load from a snapshot");
    }
}

/// A tree large enough that its index takes a while to load, changed while it
/// loads: the index must end up with exactly what the database has.
#[tokio::test]
async fn changes_during_an_index_load() {
    let store: Arc<dyn ObjectStore> = Arc::new(InMemory::new());
    let opts = |name_index| Options {
        name_index,
        ..small_chunks()
    };
    let (fs, db) = mount_on(store.clone(), opts(true)).await;
    for d in 0..20 {
        fs.mkdir_path(&format!("/d{d}"), 0o755).await.unwrap();
        for f in 0..300 {
            fs.write_file(&format!("/d{d}/f{f}"), Bytes::from_static(b"x"), 0o644)
                .await
                .unwrap();
        }
    }
    let (mut fs, mut db) = (fs, db);
    for round in 0..4 {
        let clean = round % 2 == 1;
        if clean {
            assert!(fs.index_ready().await);
            fs.unmount().await.unwrap();
        } else {
            fs.sync().await.unwrap();
        }
        db.close().await.unwrap();
        (fs, db) = mount_on(store.clone(), opts(true)).await;
        // at once, while the index loads
        let r = round;
        fs.write_file(&format!("/d3/new{r}"), Bytes::from_static(b"new"), 0o644)
            .await
            .unwrap();
        fs.unlink_path(&format!("/d4/f{r}")).await.unwrap();
        fs.rename_path(&format!("/d5/f{r}"), &format!("/d6/moved{r}"))
            .await
            .unwrap();
        fs.rename_path(&format!("/d{}", 10 + r), &format!("/dir-moved{r}"))
            .await
            .unwrap();
        fs.rename_path(&format!("/d7/f{}", 100 + r), &format!("/d7/f{}", 200 + r))
            .await
            .unwrap(); // replaces
        fs.mkdir_path(&format!("/dir-moved{r}/sub"), 0o755)
            .await
            .unwrap();
        fs.write_file(
            &format!("/dir-moved{r}/sub/deep"),
            Bytes::from_static(b"d"),
            0o644,
        )
        .await
        .unwrap();
        fs.unlink_path(&format!("/d3/new{r}")).await.unwrap();
        fs.write_file(&format!("/d3/new{r}"), Bytes::from_static(b"again"), 0o644)
            .await
            .unwrap();
        assert!(fs.index_ready().await);
        let stat = fs.statfs();
        // A scan of 6,000 entries takes many steps, and the changes above fall
        // among them. A snapshot of this size loads in one.
        assert!(
            clean || stat.index_replayed > 0,
            "round {round}: the index loaded before anything changed"
        );
        assert_eq!(stat.index_from_snapshot, clean, "round {round}");
        let with_index = tree_of(&fs).await;
        let mut found: Vec<String> = fs
            .search("", usize::MAX)
            .unwrap()
            .into_iter()
            .map(|f| String::from_utf8(f.path).unwrap())
            .collect();
        found.sort();
        // the truth: the same volume mounted without an index
        fs.sync().await.unwrap();
        db.close().await.unwrap();
        (fs, db) = mount_on(store.clone(), opts(false)).await;
        let truth = tree_of(&fs).await;
        assert_eq!(with_index.len(), truth.len(), "round {round}");
        assert!(with_index == truth, "round {round}: the trees differ");
        let paths: Vec<&str> = truth
            .iter()
            .map(|line| line.split(' ').next().unwrap())
            .collect();
        assert!(found == paths, "round {round}: search and the tree differ");
        assert_eq!(stat.index_entries as usize, truth.len(), "round {round}");
        // back to a mount with the index, for the next round
        fs.sync().await.unwrap();
        db.close().await.unwrap();
        (fs, db) = mount_on(store.clone(), opts(true)).await;
        assert!(fs.index_ready().await);
    }
}

/// The index is kept only up to `name_index_max` entries: dropped when the
/// volume grows past it, not loaded at a mount of a larger volume, and back at
/// a mount once the volume is small enough again.
#[tokio::test]
async fn name_index_size_cutoff() {
    let store: Arc<dyn ObjectStore> = Arc::new(InMemory::new());
    let opts = || Options {
        name_index_max: 50,
        ..small_chunks()
    };
    let (fs, db) = mount_on(store.clone(), opts()).await;
    fs.mkdir_path("/d", 0o755).await.unwrap();
    for i in 0..49 {
        fs.write_file(&format!("/d/f{i}"), Bytes::from_static(b"x"), 0o644)
            .await
            .unwrap();
    }
    assert!(fs.index_ready().await);
    assert_eq!(fs.search("f4*", 100).unwrap().len(), 10);
    assert_eq!(
        (fs.statfs().index_entries, fs.statfs().index_over_limit),
        (50, false)
    );

    // one entry more than the limit: the index goes, everything else stays
    fs.write_file("/d/one-more", Bytes::from_static(b"y"), 0o644)
        .await
        .unwrap();
    assert!(!fs.index_ready().await);
    assert_eq!(
        (fs.statfs().index_entries, fs.statfs().index_over_limit),
        (0, true)
    );
    assert!(matches!(fs.search("f4*", 100), Err(FsError::Invalid(why)) if why.contains("limit")));
    assert_eq!(fs.readdir_path("/d").await.unwrap().len(), 50);
    assert_eq!(&fs.read_file("/d/f7").await.unwrap()[..], b"x");
    assert_eq!(fs.stat("/d/nope").await, Err(FsError::NotFound));
    fs.rename_path("/d/f7", "/moved").await.unwrap();
    assert_eq!(fs.stat("/d/f7").await, Err(FsError::NotFound));
    assert_eq!(fs.rmdir_path("/d").await, Err(FsError::NotEmpty));
    let tree = tree_of(&fs).await;

    // mounted again while too large: no index, and no load
    fs.unmount().await.unwrap();
    db.close().await.unwrap();
    let (fs, db) = mount_on(store.clone(), opts()).await;
    assert!(!fs.index_ready().await);
    assert!(fs.statfs().index_over_limit);
    assert_eq!(tree_of(&fs).await, tree);

    // small enough again: the index is back at the next mount, by a scan
    fs.unlink_path("/moved").await.unwrap();
    fs.unlink_path("/d/one-more").await.unwrap();
    assert!(!fs.index_ready().await, "not within the same mount");
    fs.unmount().await.unwrap();
    db.close().await.unwrap();
    let (fs, db) = mount_on(store.clone(), opts()).await;
    assert!(fs.index_ready().await);
    let stat = fs.statfs();
    assert_eq!(
        (
            stat.index_entries,
            stat.index_over_limit,
            stat.index_from_snapshot
        ),
        (49, false, false)
    );
    assert_eq!(fs.search("f4*", 100).unwrap().len(), 10);

    // and from the snapshot the time after
    fs.unmount().await.unwrap();
    db.close().await.unwrap();
    let (fs, _db) = mount_on(store, opts()).await;
    assert!(fs.index_ready().await);
    assert!(fs.statfs().index_from_snapshot);
    assert_eq!(fs.readdir_path("/d").await.unwrap().len(), 48);
}
