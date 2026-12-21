//! The file system: inode-level operations over SlateDB.
//!
//! ## What is stored
//!
//! See [`crate::keys`]. A file's data lives in fixed-size chunks keyed by
//! `(ino, chunk index)`; a file no larger than `inline_max` lives in its inode
//! instead, so a small file is one key. A missing chunk reads as zeros (sparse
//! files), and so does the part of a chunk past its stored length.
//!
//! ## Why it is fast
//!
//! - Every namespace change (create, unlink, rename, ...) is one `WriteBatch`:
//!   atomic, and acknowledged once it is in SlateDB's memtable. Durability
//!   follows within SlateDB's WAL flush interval, or at once with `fsync`.
//! - Writes land in per-file chunk buffers and are flushed as one batch, so a
//!   run of small writes costs one database write.
//! - A write never reads. A write that covers part of a stored chunk is stored
//!   as a patch, which SlateDB folds into the chunk later (see [`crate::chunk`]).
//! - Inodes and directory entries (also absent ones) are cached; only this
//!   process writes the database, so the caches never go stale.
//! - A read that spans chunks is one range scan, and sequential reads fetch
//!   ahead with a window that doubles.
//!
//! - The namespace is in memory. Every directory entry is also held in a flat
//!   arena (see [`crate::index`]), so resolving a path, listing a directory or
//!   finding out that a name is free reads nothing from the database. It loads
//!   in the background after a mount, from a snapshot stored at `unmount` if
//!   there is one.
//! - Large files bypass the database. With a blob store mounted, a file of
//!   `blob_min` bytes or more keeps its data in one blob and only its inode in
//!   SlateDB (see [`crate::blob`]); reads and writes go straight to the blob.
//!
//! ## Locking
//!
//! `ns` (a read-write lock) guards the namespace: every operation that reads or
//! changes inodes or directory entries holds it, shared or exclusive. Each open
//! file has its own lock for its buffers. A task may take `ns` while holding a
//! file lock (to store the inode at flush) but never the other way round.
//! Functions ending in `_nl` expect the caller to hold `ns`.

use crate::blob::BlobStore;
use crate::chunk::{self, Patch};
use crate::error::{FsError, Result};
use crate::index::{self, Found, NameIndex};
use crate::inode::{decode_dirent, encode_dirent, DirEntry, FileType, Inode, Stat};
use crate::{keys, Ino};
use bytes::{Buf, BufMut, Bytes, BytesMut};
use lru::LruCache;
use slatedb::config::ScanOptions;
use slatedb::{Db, WriteBatch};
use slatedb_common::clock::SystemClock;
use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};
use std::sync::atomic::{AtomicBool, AtomicI64, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use tokio::sync::{Mutex as AsyncMutex, RwLock};

pub const ROOT: Ino = 1;
pub const MAX_NAME: usize = 255;
pub const MAX_FILE_SIZE: u64 = 1 << 40;
const MAX_SYMLINKS: u32 = 40;
const INO_BATCH: u64 = 1024;
const GC_BATCH: u64 = 1024;
const MAGIC: &[u8; 4] = b"SLFS";
const FORMAT: u32 = 1;

pub const O_RDONLY: u32 = 0;
pub const O_WRONLY: u32 = 1;
pub const O_RDWR: u32 = 2;
pub const O_ACCMODE: u32 = 3;
pub const O_CREAT: u32 = 0o100;
pub const O_EXCL: u32 = 0o200;
pub const O_TRUNC: u32 = 0o1000;
pub const O_APPEND: u32 = 0o2000;

#[derive(Debug, Clone)]
pub struct Options {
    /// Bytes per data chunk. Fixed when the file system is first created.
    pub chunk_size: u32,
    /// Files up to this size are stored in their inode. Must be below `chunk_size`.
    pub inline_max: u32,
    /// Buffered bytes per open file before its chunks are written to the database.
    pub write_buffer: usize,
    /// Inodes kept in memory.
    pub inode_cache: usize,
    /// Directory entries (present and absent) kept in memory.
    pub dentry_cache: usize,
    /// Most chunks fetched ahead of a sequential reader.
    pub readahead_chunks: u64,
    /// A file of at least this size is stored as a blob, outside the database,
    /// when the file system is mounted with a blob store.
    pub blob_min: u64,
    /// Keep every directory entry in memory (see [`crate::index`]): name
    /// lookups and listings then read no key, and names can be searched. Costs
    /// a scan of all entries at mount and about 60 bytes of memory per entry.
    pub name_index: bool,
    /// Store the name index in the database at `unmount`, and load it from
    /// there at the next mount, in place of a scan of every entry.
    pub index_snapshot: bool,
    /// The name index is kept only while the volume has at most this many
    /// entries (48 bytes of memory each, or so). A larger volume is mounted
    /// without it, and an index that grows past the limit is dropped; lookups
    /// then go to the database, behind a bounded cache.
    pub name_index_max: usize,
}

impl Default for Options {
    fn default() -> Self {
        Options {
            chunk_size: 64 * 1024,
            inline_max: 4096,
            write_buffer: 4 * 1024 * 1024,
            inode_cache: 16_384,
            dentry_cache: 32_768,
            readahead_chunks: 32,
            blob_min: 1024 * 1024,
            name_index: true,
            index_snapshot: true,
            name_index_max: 1_000_000,
        }
    }
}

/// Attribute changes for [`Fs::setattr`]. `None` leaves a field alone.
#[derive(Debug, Clone, Default)]
pub struct SetAttr {
    pub mode: Option<u32>,
    pub uid: Option<u32>,
    pub gid: Option<u32>,
    pub atime: Option<i64>,
    pub mtime: Option<i64>,
    pub size: Option<u64>,
}

#[derive(Debug, Clone, Default)]
pub struct StatFs {
    pub chunk_size: u32,
    pub inodes: u64,
    /// Sum of file sizes.
    pub bytes: u64,
    pub open_files: u64,
    pub open_handles: u64,
    pub dirty_bytes: u64,
    /// Chunk ranges of deleted files still to be removed.
    pub pending_gc: u64,
    pub cached_inodes: u64,
    pub cached_dentries: u64,
    /// Entries in the name index, the memory it takes and how long the mount
    /// took to load it; all zero when the index is off.
    pub index_entries: u64,
    pub index_bytes: u64,
    pub index_load_ms: u64,
    /// The index came from the snapshot of the last `unmount`, not from a scan.
    pub index_from_snapshot: bool,
    /// Changes made while the index was loading, applied to it afterwards.
    pub index_replayed: u64,
    /// The name index is off because the volume has more than
    /// `name_index_max` entries.
    pub index_over_limit: bool,
}

struct Super {
    chunk_size: u32,
    next_ino: Ino,
    inodes: u64,
    bytes: u64,
    /// Written by `unmount`. Without it the counters above may be behind, and
    /// the next mount counts again.
    clean: bool,
}

impl Super {
    fn encode(&self) -> Bytes {
        let mut b = BytesMut::with_capacity(37);
        b.put_slice(MAGIC);
        b.put_u32_le(FORMAT);
        b.put_u32_le(self.chunk_size);
        b.put_u64_le(self.next_ino);
        b.put_u64_le(self.inodes);
        b.put_u64_le(self.bytes);
        b.put_u8(self.clean as u8);
        b.freeze()
    }

    fn decode(mut v: Bytes) -> Result<Super> {
        if v.len() < 37 || &v[..4] != MAGIC {
            return Err(FsError::Corrupt("superblock".into()));
        }
        v.advance(4);
        let format = v.get_u32_le();
        if format != FORMAT {
            return Err(FsError::Corrupt(format!("superblock format {format}")));
        }
        Ok(Super {
            chunk_size: v.get_u32_le(),
            next_ino: v.get_u64_le(),
            inodes: v.get_u64_le(),
            bytes: v.get_u64_le(),
            clean: v.get_u8() == 1,
        })
    }
}

/// One buffered chunk. A whole chunk handed to `write` is kept as the caller's
/// `Bytes` without copying; a partly written one is an owned buffer.
enum Chunk {
    Shared(Bytes),
    Owned(Vec<u8>),
}

impl Chunk {
    fn len(&self) -> usize {
        match self {
            Chunk::Shared(b) => b.len(),
            Chunk::Owned(v) => v.len(),
        }
    }

    fn as_slice(&self) -> &[u8] {
        match self {
            Chunk::Shared(b) => b,
            Chunk::Owned(v) => v,
        }
    }

    /// The content as `Bytes`, without copying (an owned buffer is frozen in place).
    fn share(&mut self) -> Bytes {
        if let Chunk::Owned(v) = self {
            *self = Chunk::Shared(Bytes::from(std::mem::take(v)));
        }
        match self {
            Chunk::Shared(b) => b.clone(),
            Chunk::Owned(_) => unreachable!(),
        }
    }

    fn owned(&mut self) -> &mut Vec<u8> {
        if let Chunk::Shared(b) = self {
            *self = Chunk::Owned(b.to_vec());
        }
        match self {
            Chunk::Owned(v) => v,
            Chunk::Shared(_) => unreachable!(),
        }
    }
}

/// A buffered change to one chunk.
enum Dirty {
    /// The chunk's whole content.
    Full(Chunk),
    /// Changes to a stored chunk that was not read.
    Patch(Patch),
}

impl Dirty {
    fn len(&self) -> usize {
        match self {
            Dirty::Full(chunk) => chunk.len(),
            Dirty::Patch(patch) => patch.len(),
        }
    }
}

#[derive(Default)]
struct ReadAhead {
    /// Where a sequential reader would read next.
    next_off: u64,
    /// Chunks to fetch beyond the ones asked for.
    window: u64,
    /// Fetched chunks; `None` is a hole.
    cache: BTreeMap<u64, Option<Bytes>>,
}

/// The buffered state of an open file, behind the file's lock.
struct FileBuf {
    /// Current size, including buffered writes.
    size: u64,
    /// Size in the stored inode. No chunk exists at or past it.
    db_size: u64,
    /// The stored inode's inline data. `Some` means no chunk exists at all.
    db_inline: Option<Bytes>,
    /// The file's data is in a blob: reads and writes go straight to it, and
    /// nothing below about chunks applies.
    db_blob: bool,
    /// The blob was written since it was last made durable.
    blob_dirty: bool,
    dirty: BTreeMap<u64, Dirty>,
    dirty_bytes: usize,
    /// Size or times changed since the last flush.
    meta_dirty: bool,
    mtime: Option<i64>,
    /// Stored chunks `[lo, hi)` cut off by a truncate, to delete at the next flush.
    pending_gc: Option<(u64, u64)>,
    ra: ReadAhead,
}

struct OpenFile {
    ino: Ino,
    /// Handles on this file. Changed only under the state lock.
    refs: AtomicU64,
    /// Mirrors of the buffer's size and mtime, readable without the file lock.
    size: AtomicU64,
    mtime: AtomicI64,
    dirty: AtomicBool,
    dirty_bytes: AtomicU64,
    /// Unlinked while open: its inode and data go when the last handle closes.
    orphan: AtomicBool,
    buf: AsyncMutex<FileBuf>,
}

struct Handle {
    file: Arc<OpenFile>,
    flags: u32,
}

#[derive(Clone, Copy)]
struct GcJob {
    ino: Ino,
    lo: u64,
    hi: u64,
}

type DentryKey = (Ino, Box<[u8]>);

struct State {
    inodes: LruCache<Ino, Inode>,
    dentries: LruCache<DentryKey, Option<(Ino, FileType)>>,
    open: HashMap<Ino, Arc<OpenFile>>,
    handles: HashMap<u64, Handle>,
    next_fd: u64,
    next_ino: Ino,
    /// Inos below this are reserved in the superblock.
    ino_limit: Ino,
    inode_count: u64,
    used_bytes: u64,
    super_dirty: bool,
    gc: VecDeque<GcJob>,
    orphans: HashSet<Ino>,
    /// Blobs of deleted files, to delete.
    dead_blobs: Vec<Ino>,
    /// Every directory entry, if the name index is on. The LRU `dentries` is
    /// then unused.
    index: Option<NameIndex>,
    /// While the index loads: the entries changed since the load began.
    index_log: Option<Vec<EntryChange>>,
    index_load_ms: u64,
    index_from_snapshot: bool,
    index_replayed: u64,
    /// Pieces of the index snapshot in the database, valid or not.
    snapshot_pieces: u32,
    /// Most entries the index may hold, and whether it is off for having more.
    index_max: usize,
    index_over_limit: bool,
}

/// A change to one directory entry while the index loads: its new value.
type EntryChange = (Ino, Box<[u8]>, Option<(Ino, FileType)>);

/// The last change to each name of one directory.
type ChangedNames = HashMap<Box<[u8]>, Option<(Ino, FileType)>>;

impl State {
    /// Records a change of entry `name` in `dir`: in the index if it is ready,
    /// else in the entry cache and, while the index loads, in its log.
    fn entry_set(&mut self, dir: Ino, name: &[u8], value: Option<(Ino, FileType)>) {
        if let Some(index) = &mut self.index {
            match value {
                Some((ino, kind)) => {
                    index.insert(dir, name, ino, kind);
                    if index.len() > self.index_max {
                        // Too large to keep in memory: back to the cache and
                        // the database, which have been right all along.
                        self.index = None;
                        self.index_over_limit = true;
                    }
                }
                None => {
                    index.remove(dir, name);
                }
            }
            return;
        }
        self.dentries.put((dir, name.into()), value);
        if let Some(log) = &mut self.index_log {
            log.push((dir, name.into(), value));
        }
    }

    fn entry_added(&mut self, dir: Ino, name: &[u8], ino: Ino, kind: FileType) {
        self.entry_set(dir, name, Some((ino, kind)));
    }

    fn entry_removed(&mut self, dir: Ino, name: &[u8]) {
        self.entry_set(dir, name, None);
    }

    /// The entry moved, replacing whatever `new_name` was in `new_dir`.
    fn entry_moved(
        &mut self,
        dir: Ino,
        name: &[u8],
        new_dir: Ino,
        new_name: &[u8],
        ino: Ino,
        kind: FileType,
    ) {
        match &mut self.index {
            // A directory keeps its node this way, and with it its entries.
            Some(index) => {
                index.rename(dir, name, new_dir, new_name);
            }
            None => {
                self.entry_set(dir, name, None);
                self.entry_set(new_dir, new_name, Some((ino, kind)));
            }
        }
    }
}

/// Where the name index stands.
#[derive(Clone, Copy, PartialEq)]
enum IndexState {
    Off,
    Loading,
    Ready,
}

struct Inner {
    db: Db,
    clock: Arc<dyn SystemClock>,
    opts: Options,
    blobs: Option<Arc<dyn BlobStore>>,
    chunk: u64,
    ns: RwLock<()>,
    st: Mutex<State>,
    index_state: tokio::sync::watch::Sender<IndexState>,
}

/// A mounted file system. Cheap to clone; all clones share one mount.
#[derive(Clone)]
pub struct Fs {
    inner: Arc<Inner>,
}

fn check_name(name: &[u8]) -> Result<()> {
    if name.is_empty() || name == b"." || name == b".." {
        return Err(FsError::Invalid("bad file name"));
    }
    if name.len() > MAX_NAME {
        return Err(FsError::NameTooLong);
    }
    if name.iter().any(|&b| b == b'/' || b == 0) {
        return Err(FsError::Invalid("file name holds '/' or NUL"));
    }
    Ok(())
}

fn snapshot_head(valid: bool, pieces: u32, len: u64) -> Bytes {
    let mut b = BytesMut::with_capacity(14);
    b.put_u8(1);
    b.put_u8(valid as u8);
    b.put_u32_le(pieces);
    b.put_u64_le(len);
    b.freeze()
}

fn gc_value(hi: u64) -> Bytes {
    Bytes::copy_from_slice(&hi.to_le_bytes())
}

impl Fs {
    /// Mounts the file system stored in `db`, creating it if the database is empty.
    /// Every file's data is stored in the database.
    pub async fn mount(db: Db, clock: Arc<dyn SystemClock>, opts: Options) -> Result<Fs> {
        Self::mount_inner(db, clock, opts, None).await
    }

    /// Like [`mount`](Self::mount), with files of at least `opts.blob_min` bytes
    /// stored in `blobs`. A volume that holds blobs must always be mounted with
    /// the store that has them.
    pub async fn mount_with_blobs(
        db: Db,
        clock: Arc<dyn SystemClock>,
        opts: Options,
        blobs: Arc<dyn BlobStore>,
    ) -> Result<Fs> {
        Self::mount_inner(db, clock, opts, Some(blobs)).await
    }

    async fn mount_inner(
        db: Db,
        clock: Arc<dyn SystemClock>,
        opts: Options,
        blobs: Option<Arc<dyn BlobStore>>,
    ) -> Result<Fs> {
        if opts.inline_max >= opts.chunk_size {
            return Err(FsError::Invalid("inline_max must be below chunk_size"));
        }
        let now = clock.now().timestamp_nanos_opt().unwrap_or(0);
        let (sb, fresh) = match db.get(keys::SUPER).await? {
            Some(v) => (Super::decode(v)?, false),
            None => (
                Super {
                    chunk_size: opts.chunk_size,
                    next_ino: ROOT + 1,
                    inodes: 1,
                    bytes: 0,
                    clean: false,
                },
                true,
            ),
        };
        if fresh {
            let root = Inode {
                ino: ROOT,
                kind: FileType::Dir,
                mode: 0o755,
                nlink: 2,
                uid: 0,
                gid: 0,
                size: 0,
                atime: now,
                mtime: now,
                ctime: now,
                btime: now,
                parent: ROOT,
                inline: None,
                blob: false,
            };
            let mut batch = WriteBatch::new();
            batch.put_bytes(Bytes::from_static(keys::SUPER), sb.encode());
            batch.put_bytes(Bytes::copy_from_slice(&keys::inode(ROOT)), root.encode());
            db.write(batch).await?;
        }
        let cap = |n: usize| std::num::NonZeroUsize::new(n.max(16)).unwrap();
        let fs = Fs {
            inner: Arc::new(Inner {
                chunk: sb.chunk_size as u64,
                st: Mutex::new(State {
                    inodes: LruCache::new(cap(opts.inode_cache)),
                    dentries: LruCache::new(cap(opts.dentry_cache)),
                    open: HashMap::new(),
                    handles: HashMap::new(),
                    next_fd: 3,
                    next_ino: sb.next_ino,
                    ino_limit: sb.next_ino,
                    inode_count: sb.inodes,
                    used_bytes: sb.bytes,
                    super_dirty: false,
                    gc: VecDeque::new(),
                    orphans: HashSet::new(),
                    dead_blobs: Vec::new(),
                    index: None,
                    index_log: None,
                    index_load_ms: 0,
                    index_from_snapshot: false,
                    index_replayed: 0,
                    snapshot_pieces: 0,
                    index_max: opts.name_index_max,
                    index_over_limit: false,
                }),
                db,
                clock,
                opts,
                blobs,
                ns: RwLock::new(()),
                index_state: tokio::sync::watch::channel(IndexState::Off).0,
            }),
        };
        // The snapshot of the name index is good for one mount after a clean
        // unmount: whatever happens next, it is marked as used first.
        let snapshot = if fresh {
            None
        } else {
            fs.take_snapshot(sb.clean).await?
        };
        if !fresh {
            fs.recover().await?;
            if !sb.clean {
                fs.recount().await?;
                fs.sweep_blobs().await?;
            }
            // From here on the stored counters may fall behind.
            fs.state().super_dirty = true;
            fs.store_super(false).await?;
        }
        // Entries are at least the inodes less the root (hard links add some).
        let over_limit =
            fs.state().inode_count.saturating_sub(1) > fs.inner.opts.name_index_max as u64;
        if fs.inner.opts.name_index && over_limit {
            fs.state().index_over_limit = true;
        } else if fs.inner.opts.name_index {
            // The index loads in the background; until it is ready, lookups go
            // to the database, and changes are logged for it.
            fs.state().index_log = Some(Vec::new());
            fs.inner.index_state.send_replace(IndexState::Loading);
            let loader = fs.clone();
            tokio::spawn(async move {
                let started = loader.now();
                let loaded = loader.load_entries(snapshot).await;
                loader.finish_index(loaded, started);
            });
        }
        Ok(fs)
    }

    /// Reads the snapshot header and marks the snapshot as used. Returns its
    /// piece count and length if it may be loaded.
    async fn take_snapshot(&self, clean: bool) -> Result<Option<(u32, u64)>> {
        let Some(head) = self.inner.db.get(keys::INDEX_HEAD).await? else {
            return Ok(None);
        };
        if head.len() < 14 || head[0] != 1 {
            return Ok(None);
        }
        let valid = head[1] == 1;
        let pieces = u32::from_le_bytes(head[2..6].try_into().unwrap());
        let len = u64::from_le_bytes(head[6..14].try_into().unwrap());
        self.state().snapshot_pieces = pieces;
        if valid {
            self.inner
                .db
                .put_bytes(
                    Bytes::from_static(keys::INDEX_HEAD),
                    snapshot_head(false, pieces, len),
                )
                .await?;
        }
        let usable = valid && clean && self.inner.opts.name_index && self.inner.opts.index_snapshot;
        Ok(usable.then_some((pieces, len)))
    }

    /// Every directory entry: from the snapshot if there is a good one, else
    /// from a scan of the entries. True if they came from the snapshot.
    async fn load_entries(
        &self,
        snapshot: Option<(u32, u64)>,
    ) -> Result<(Vec<index::Entry>, bool)> {
        let options = ScanOptions {
            read_ahead_bytes: 1 << 20,
            ..ScanOptions::default()
        };
        if let Some((pieces, len)) = snapshot {
            let (start, end) = (keys::index_piece(0), keys::index_piece(pieces));
            let mut it = self
                .inner
                .db
                .scan_with_options(&start[..]..&end[..], &options)
                .await?;
            let mut data = Vec::with_capacity(len as usize);
            while let Some(kv) = it.next().await? {
                data.extend_from_slice(&kv.value);
            }
            if data.len() as u64 == len {
                if let Some(entries) = index::decode_entries(&Bytes::from(data)) {
                    return Ok((entries, true));
                }
            }
        }
        let mut entries = Vec::new();
        let mut it = self
            .inner
            .db
            .scan_with_options(&b"d"[..]..&b"e"[..], &options)
            .await?;
        while let Some(kv) = it.next().await? {
            if kv.key.len() <= 9 {
                continue;
            }
            let dir = keys::key_ino(&kv.key).unwrap_or(0);
            let (ino, kind) = decode_dirent(kv.value)?;
            entries.push((dir, kv.key.slice(9..), ino, kind));
        }
        Ok((entries, false))
    }

    /// Builds the index from the loaded entries and the changes made since the
    /// load began. For an entry that changed, the change is what holds: the
    /// load may or may not have seen it.
    fn finish_index(&self, loaded: Result<(Vec<index::Entry>, bool)>, started: i64) {
        let mut st = self.state();
        let log = st.index_log.take().unwrap_or_default();
        let Ok((entries, from_snapshot)) = loaded else {
            drop(st);
            self.inner.index_state.send_replace(IndexState::Off);
            return;
        };
        let mut changed: HashMap<Ino, ChangedNames> = HashMap::new();
        let replayed = log.len() as u64;
        for (dir, name, value) in log {
            changed.entry(dir).or_default().insert(name, value);
        }
        let mut index = NameIndex::with_capacity(ROOT, entries.len());
        for (dir, name, ino, kind) in &entries {
            let stale = changed
                .get(dir)
                .is_some_and(|names| names.contains_key(&name[..]));
            if !stale {
                index.insert(*dir, name, *ino, *kind);
            }
        }
        for (dir, names) in &changed {
            for (name, value) in names {
                if let Some((ino, kind)) = value {
                    index.insert(*dir, name, *ino, *kind);
                }
            }
        }
        if index.len() > st.index_max {
            st.index_over_limit = true;
            drop(st);
            self.inner.index_state.send_replace(IndexState::Off);
            return;
        }
        st.index = Some(index);
        st.index_from_snapshot = from_snapshot;
        st.index_replayed = replayed;
        st.index_load_ms = ((self.now() - started) / 1_000_000).max(0) as u64;
        st.dentries.clear(); // the index has them all now
        drop(st);
        self.inner.index_state.send_replace(IndexState::Ready);
    }

    /// Waits until the name index is loaded. False if the volume has none.
    pub async fn index_ready(&self) -> bool {
        let mut state = self.inner.index_state.subscribe();
        let _ = state.wait_for(|s| *s != IndexState::Loading).await;
        // loaded, and not dropped since for growing past the limit
        self.state().index.is_some()
    }

    /// Stores the name index in the database, for the next mount.
    async fn store_snapshot(&self) -> Result<()> {
        const PIECE: usize = 512 * 1024;
        let (data, old_pieces) = {
            let st = self.state();
            match &st.index {
                Some(index) if self.inner.opts.index_snapshot => {
                    (index.encode(), st.snapshot_pieces)
                }
                _ => return Ok(()),
            }
        };
        let len = data.len() as u64;
        let data = Bytes::from(data);
        let pieces = data.len().div_ceil(PIECE) as u32;
        let mut batch = WriteBatch::new();
        for i in 0..pieces {
            let at = i as usize * PIECE;
            let piece = data.slice(at..data.len().min(at + PIECE));
            batch.put_bytes(Bytes::copy_from_slice(&keys::index_piece(i)), piece);
            if i % 8 == 7 {
                self.inner.db.write(std::mem::take(&mut batch)).await?;
            }
        }
        for i in pieces..old_pieces {
            batch.delete(keys::index_piece(i));
        }
        // The header last: it is what makes the pieces count.
        batch.put_bytes(
            Bytes::from_static(keys::INDEX_HEAD),
            snapshot_head(true, pieces, len),
        );
        self.inner.db.write(batch).await?;
        self.state().snapshot_pieces = pieces;
        Ok(())
    }

    /// Entries anywhere in the volume whose name matches `pattern`, at most
    /// `limit`: a glob if it has `*` or `?`, else a substring, letters in either
    /// case. Needs the name index; see [`index_ready`](Self::index_ready).
    pub fn search(&self, pattern: &str, limit: usize) -> Result<Vec<Found>> {
        let st = self.state(); // locked once: the lock is not reentrant
        match &st.index {
            Some(index) => Ok(index.search(pattern.as_bytes(), limit)),
            None if st.index_over_limit => Err(FsError::Invalid(
                "the name index is off: the volume has more entries than its limit",
            )),
            None => Err(FsError::Invalid("the name index is off, or still loading")),
        }
    }

    fn blobs(&self) -> Result<&Arc<dyn BlobStore>> {
        self.inner.blobs.as_ref().ok_or_else(|| {
            FsError::Io("the volume has blob files, but was mounted without a blob store".into())
        })
    }

    /// After an unclean shutdown: deletes blobs no inode owns, and cuts blobs
    /// that are longer than their inode says (see [`crate::blob`]).
    async fn sweep_blobs(&self) -> Result<()> {
        let Some(blobs) = &self.inner.blobs else {
            return Ok(());
        };
        for (id, len) in blobs.list().await? {
            match self.inode_opt_nl(id).await? {
                Some(inode) if inode.blob => {
                    if len > inode.size {
                        blobs.truncate(id, inode.size).await?;
                    }
                }
                _ => blobs.delete(id).await?,
            }
        }
        Ok(())
    }

    /// Deletes the blobs of files that are gone.
    async fn drop_dead_blobs(&self) -> Result<()> {
        let dead = std::mem::take(&mut self.state().dead_blobs);
        if let Some(blobs) = &self.inner.blobs {
            for ino in dead {
                blobs.delete(ino).await?;
            }
        }
        Ok(())
    }

    /// Counts inodes and bytes from the inodes themselves, after a mount that
    /// was not preceded by an `unmount`.
    async fn recount(&self) -> Result<()> {
        let (mut inodes, mut bytes) = (0u64, 0u64);
        let mut it = self.inner.db.scan(&b"i"[..]..&b"j"[..]).await?;
        while let Some(kv) = it.next().await? {
            let Some(ino) = keys::key_ino(&kv.key) else {
                continue;
            };
            let inode = Inode::decode(ino, kv.value)?;
            inodes += 1;
            bytes += inode.size;
        }
        let mut st = self.state();
        st.inode_count = inodes;
        st.used_bytes = bytes;
        st.super_dirty = true;
        Ok(())
    }

    /// Finishes what a crash interrupted: half-done truncates, and files that
    /// were unlinked while open.
    async fn recover(&self) -> Result<()> {
        let mut jobs = Vec::new();
        let mut it = self.inner.db.scan(&b"g"[..]..&b"h"[..]).await?;
        while let Some(kv) = it.next().await? {
            if kv.key.len() == 17 && kv.value.len() >= 8 {
                let ino = keys::key_ino(&kv.key).unwrap();
                let lo = u64::from_be_bytes(kv.key[9..17].try_into().unwrap());
                let hi = u64::from_le_bytes(kv.value[..8].try_into().unwrap());
                jobs.push(GcJob { ino, lo, hi });
            }
        }
        drop(it);
        for job in jobs {
            // A range cut off by truncate must be gone before its file is written
            // again; one of a deleted file is only garbage, but deleting now is simplest.
            self.gc_range(job.ino, job.lo, job.hi).await?;
        }
        let mut orphans = Vec::new();
        let mut it = self.inner.db.scan(&b"o"[..]..&b"p"[..]).await?;
        while let Some(kv) = it.next().await? {
            if let Some(ino) = keys::key_ino(&kv.key) {
                orphans.push(ino);
            }
        }
        drop(it);
        for ino in orphans {
            self.reap_orphan(ino).await?;
        }
        loop {
            let Some(job) = self.state().gc.pop_front() else {
                break;
            };
            self.gc_range(job.ino, job.lo, job.hi).await?;
        }
        Ok(())
    }

    pub fn db(&self) -> &Db {
        &self.inner.db
    }

    pub fn chunk_size(&self) -> u32 {
        self.inner.chunk as u32
    }

    fn now(&self) -> i64 {
        self.inner.clock.now().timestamp_nanos_opt().unwrap_or(0)
    }

    fn state(&self) -> std::sync::MutexGuard<'_, State> {
        self.inner.st.lock().unwrap()
    }

    // ---------------------------------------------------------------- inodes

    async fn inode_opt_nl(&self, ino: Ino) -> Result<Option<Inode>> {
        if let Some(inode) = self.state().inodes.get(&ino) {
            return Ok(Some(inode.clone()));
        }
        match self.inner.db.get(keys::inode(ino)).await? {
            Some(v) => {
                let inode = Inode::decode(ino, v)?;
                self.state().inodes.put(ino, inode.clone());
                Ok(Some(inode))
            }
            None => Ok(None),
        }
    }

    async fn inode_nl(&self, ino: Ino) -> Result<Inode> {
        self.inode_opt_nl(ino).await?.ok_or(FsError::NotFound)
    }

    async fn dir_nl(&self, ino: Ino) -> Result<Inode> {
        let inode = self.inode_nl(ino).await?;
        if inode.kind != FileType::Dir {
            return Err(FsError::NotDir);
        }
        Ok(inode)
    }

    async fn lookup_nl(&self, parent: Ino, name: &[u8]) -> Result<Option<(Ino, FileType)>> {
        // The index has every entry: what it lacks does not exist.
        if let Some(found) = self.state().index.as_ref().map(|i| i.lookup(parent, name)) {
            return Ok(found);
        }
        let key: DentryKey = (parent, name.into());
        if let Some(hit) = self.state().dentries.get(&key) {
            return Ok(*hit);
        }
        let found = match self.inner.db.get(keys::dirent(parent, name)).await? {
            Some(v) => Some(decode_dirent(v)?),
            None => None,
        };
        self.state().dentries.put(key, found);
        Ok(found)
    }

    /// The stat of an inode, with the size and mtime of buffered writes.
    fn stat_of(&self, inode: &Inode) -> Stat {
        let mut stat = Stat::from(inode);
        if inode.kind == FileType::File {
            if let Some(file) = self.state().open.get(&inode.ino) {
                if file.dirty.load(Ordering::Relaxed) {
                    stat.size = file.size.load(Ordering::Relaxed);
                    let mtime = file.mtime.load(Ordering::Relaxed);
                    if mtime != 0 {
                        stat.mtime = mtime;
                        stat.ctime = mtime;
                    }
                }
            }
        }
        stat
    }

    /// Reserves inode numbers in the superblock in batches, so creating a file
    /// does not rewrite it. Numbers are never reused.
    async fn alloc_ino_nl(&self) -> Result<Ino> {
        let reserve = {
            let st = self.state();
            (st.next_ino >= st.ino_limit)
                .then(|| (st.ino_limit + INO_BATCH, st.inode_count, st.used_bytes))
        };
        if let Some((limit, inodes, bytes)) = reserve {
            let sb = Super {
                chunk_size: self.inner.chunk as u32,
                next_ino: limit,
                inodes,
                bytes,
                clean: false,
            };
            self.inner
                .db
                .put_bytes(Bytes::from_static(keys::SUPER), sb.encode())
                .await?;
            self.state().ino_limit = limit;
        }
        let mut st = self.state();
        let ino = st.next_ino;
        st.next_ino += 1;
        Ok(ino)
    }

    // ------------------------------------------------------------- namespace

    pub async fn lookup(&self, parent: Ino, name: &[u8]) -> Result<Stat> {
        let _ns = self.inner.ns.read().await;
        self.dir_nl(parent).await?;
        let (ino, _) = self
            .lookup_nl(parent, name)
            .await?
            .ok_or(FsError::NotFound)?;
        let inode = self.inode_nl(ino).await?;
        Ok(self.stat_of(&inode))
    }

    pub async fn getattr(&self, ino: Ino) -> Result<Stat> {
        let _ns = self.inner.ns.read().await;
        let inode = self.inode_nl(ino).await?;
        Ok(self.stat_of(&inode))
    }

    #[allow(clippy::too_many_arguments)]
    async fn create_nl(
        &self,
        parent: Ino,
        name: &[u8],
        kind: FileType,
        mode: u32,
        inline: Option<Bytes>,
        size: u64,
        batch: WriteBatch,
    ) -> Result<Inode> {
        self.create_full_nl(parent, name, kind, mode, inline, false, size, batch)
            .await
    }

    #[allow(clippy::too_many_arguments)]
    async fn create_full_nl(
        &self,
        parent: Ino,
        name: &[u8],
        kind: FileType,
        mode: u32,
        inline: Option<Bytes>,
        blob: bool,
        size: u64,
        mut batch: WriteBatch,
    ) -> Result<Inode> {
        check_name(name)?;
        let mut dir = self.dir_nl(parent).await?;
        if self.lookup_nl(parent, name).await?.is_some() {
            return Err(FsError::Exists);
        }
        let ino = self.alloc_ino_nl().await?;
        let now = self.now();
        let inode = Inode {
            ino,
            kind,
            mode: mode & 0o7777,
            nlink: if kind == FileType::Dir { 2 } else { 1 },
            uid: 0,
            gid: 0,
            size,
            atime: now,
            mtime: now,
            ctime: now,
            btime: now,
            parent: if kind == FileType::Dir { parent } else { 0 },
            inline,
            blob,
        };
        dir.mtime = now;
        dir.ctime = now;
        if kind == FileType::Dir {
            dir.nlink += 1;
        }
        batch.put_bytes(Bytes::copy_from_slice(&keys::inode(ino)), inode.encode());
        batch.put_bytes(
            Bytes::from(keys::dirent(parent, name)),
            encode_dirent(ino, kind),
        );
        batch.put_bytes(Bytes::copy_from_slice(&keys::inode(parent)), dir.encode());
        self.inner.db.write(batch).await?;
        let mut st = self.state();
        st.inodes.put(ino, inode.clone());
        st.inodes.put(parent, dir);
        st.entry_added(parent, name, ino, kind);
        st.inode_count += 1;
        st.used_bytes += size;
        st.super_dirty = true;
        Ok(inode)
    }

    pub async fn mkdir(&self, parent: Ino, name: &[u8], mode: u32) -> Result<Stat> {
        let _ns = self.inner.ns.write().await;
        let inode = self
            .create_nl(
                parent,
                name,
                FileType::Dir,
                mode,
                None,
                0,
                WriteBatch::new(),
            )
            .await?;
        Ok(Stat::from(&inode))
    }

    /// Creates an empty regular file.
    pub async fn mknod(&self, parent: Ino, name: &[u8], mode: u32) -> Result<Stat> {
        let _ns = self.inner.ns.write().await;
        let inode = self
            .create_nl(
                parent,
                name,
                FileType::File,
                mode,
                Some(Bytes::new()),
                0,
                WriteBatch::new(),
            )
            .await?;
        Ok(Stat::from(&inode))
    }

    pub async fn symlink(&self, parent: Ino, name: &[u8], target: &[u8]) -> Result<Stat> {
        if target.is_empty() || target.len() > 4096 {
            return Err(FsError::Invalid("bad symlink target"));
        }
        let _ns = self.inner.ns.write().await;
        let target = Bytes::copy_from_slice(target);
        let size = target.len() as u64;
        let inode = self
            .create_nl(
                parent,
                name,
                FileType::Symlink,
                0o777,
                Some(target),
                size,
                WriteBatch::new(),
            )
            .await?;
        Ok(Stat::from(&inode))
    }

    pub async fn readlink(&self, ino: Ino) -> Result<Bytes> {
        let _ns = self.inner.ns.read().await;
        let inode = self.inode_nl(ino).await?;
        if inode.kind != FileType::Symlink {
            return Err(FsError::Invalid("not a symlink"));
        }
        Ok(inode.inline.unwrap_or_default())
    }

    /// Chunks a file of `size` bytes occupies in the database.
    fn chunks_of(&self, inode: &Inode) -> u64 {
        if inode.inline.is_some() || inode.blob {
            0
        } else {
            inode.size.div_ceil(self.inner.chunk)
        }
    }

    /// Adds the removal of one link to `inode` to `batch`. Returns what to do to
    /// the in-memory state once the batch is written.
    fn drop_link_nl(&self, inode: &mut Inode, now: i64, batch: &mut WriteBatch) -> AfterUnlink {
        inode.nlink = inode.nlink.saturating_sub(1);
        inode.ctime = now;
        let key = Bytes::copy_from_slice(&keys::inode(inode.ino));
        if inode.nlink > 0 {
            batch.put_bytes(key, inode.encode());
            return AfterUnlink::Linked;
        }
        let open = self
            .state()
            .open
            .get(&inode.ino)
            .filter(|f| f.refs.load(Ordering::Relaxed) > 0)
            .cloned();
        if let Some(file) = open {
            // Still open: keep the inode until the last handle closes.
            batch.put_bytes(key, inode.encode());
            batch.put_bytes(
                Bytes::copy_from_slice(&keys::orphan(inode.ino)),
                Bytes::new(),
            );
            return AfterUnlink::Orphan(file);
        }
        batch.delete(key);
        let chunks = self.chunks_of(inode);
        if chunks > 0 {
            batch.put_bytes(
                Bytes::copy_from_slice(&keys::gc(inode.ino, 0)),
                gc_value(chunks),
            );
        }
        AfterUnlink::Gone {
            chunks,
            size: inode.size,
        }
    }

    fn after_unlink(&self, st: &mut State, inode: Inode, after: AfterUnlink) {
        match after {
            AfterUnlink::Linked => {
                st.inodes.put(inode.ino, inode);
            }
            AfterUnlink::Orphan(file) => {
                file.orphan.store(true, Ordering::Relaxed);
                st.orphans.insert(inode.ino);
                st.inodes.put(inode.ino, inode);
            }
            AfterUnlink::Gone { chunks, size } => {
                if inode.blob {
                    st.dead_blobs.push(inode.ino);
                }
                st.inodes.pop(&inode.ino);
                st.inode_count = st.inode_count.saturating_sub(1);
                st.used_bytes = st.used_bytes.saturating_sub(size);
                st.super_dirty = true;
                if chunks > 0 {
                    st.gc.push_back(GcJob {
                        ino: inode.ino,
                        lo: 0,
                        hi: chunks,
                    });
                }
            }
        }
    }

    pub async fn unlink(&self, parent: Ino, name: &[u8]) -> Result<()> {
        let _ns = self.inner.ns.write().await;
        let mut dir = self.dir_nl(parent).await?;
        let (ino, kind) = self
            .lookup_nl(parent, name)
            .await?
            .ok_or(FsError::NotFound)?;
        if kind == FileType::Dir {
            return Err(FsError::IsDir);
        }
        let mut inode = self.inode_nl(ino).await?;
        let now = self.now();
        let mut batch = WriteBatch::new();
        batch.delete(keys::dirent(parent, name));
        dir.mtime = now;
        dir.ctime = now;
        batch.put_bytes(Bytes::copy_from_slice(&keys::inode(parent)), dir.encode());
        let after = self.drop_link_nl(&mut inode, now, &mut batch);
        self.inner.db.write(batch).await?;
        {
            let mut st = self.state();
            st.entry_removed(parent, name);
            st.inodes.put(parent, dir);
            self.after_unlink(&mut st, inode, after);
        }
        self.drop_dead_blobs().await
    }

    async fn is_empty_nl(&self, dir: Ino) -> Result<bool> {
        if let Some(empty) = self
            .state()
            .index
            .as_ref()
            .and_then(|i| i.dir_is_empty(dir))
        {
            return Ok(empty);
        }
        let lo = keys::dirent_prefix(dir);
        let hi = keys::dirent_prefix(dir + 1);
        let mut it = self.inner.db.scan(&lo[..]..&hi[..]).await?;
        Ok(it.next().await?.is_none())
    }

    pub async fn rmdir(&self, parent: Ino, name: &[u8]) -> Result<()> {
        let _ns = self.inner.ns.write().await;
        let mut dir = self.dir_nl(parent).await?;
        let (ino, kind) = self
            .lookup_nl(parent, name)
            .await?
            .ok_or(FsError::NotFound)?;
        if kind != FileType::Dir {
            return Err(FsError::NotDir);
        }
        if !self.is_empty_nl(ino).await? {
            return Err(FsError::NotEmpty);
        }
        let now = self.now();
        dir.nlink = dir.nlink.saturating_sub(1);
        dir.mtime = now;
        dir.ctime = now;
        let mut batch = WriteBatch::new();
        batch.delete(keys::dirent(parent, name));
        batch.delete(keys::inode(ino));
        batch.put_bytes(Bytes::copy_from_slice(&keys::inode(parent)), dir.encode());
        self.inner.db.write(batch).await?;
        let mut st = self.state();
        st.entry_removed(parent, name);
        st.inodes.pop(&ino);
        st.inodes.put(parent, dir);
        st.inode_count = st.inode_count.saturating_sub(1);
        st.super_dirty = true;
        Ok(())
    }

    pub async fn link(&self, ino: Ino, parent: Ino, name: &[u8]) -> Result<Stat> {
        check_name(name)?;
        let _ns = self.inner.ns.write().await;
        let mut dir = self.dir_nl(parent).await?;
        let mut inode = self.inode_nl(ino).await?;
        if inode.kind == FileType::Dir {
            return Err(FsError::IsDir);
        }
        if inode.nlink == 0 {
            return Err(FsError::NotFound);
        }
        if self.lookup_nl(parent, name).await?.is_some() {
            return Err(FsError::Exists);
        }
        let now = self.now();
        inode.nlink += 1;
        inode.ctime = now;
        dir.mtime = now;
        dir.ctime = now;
        let mut batch = WriteBatch::new();
        batch.put_bytes(
            Bytes::from(keys::dirent(parent, name)),
            encode_dirent(ino, inode.kind),
        );
        batch.put_bytes(Bytes::copy_from_slice(&keys::inode(ino)), inode.encode());
        batch.put_bytes(Bytes::copy_from_slice(&keys::inode(parent)), dir.encode());
        self.inner.db.write(batch).await?;
        let mut st = self.state();
        st.entry_added(parent, name, ino, inode.kind);
        st.inodes.put(parent, dir);
        st.inodes.put(ino, inode.clone());
        drop(st);
        Ok(self.stat_of(&inode))
    }

    /// POSIX rename: replaces an existing target (a file, or an empty directory
    /// when the source is a directory), all in one atomic batch.
    pub async fn rename(
        &self,
        parent: Ino,
        name: &[u8],
        new_parent: Ino,
        new_name: &[u8],
    ) -> Result<()> {
        check_name(new_name)?;
        let _ns = self.inner.ns.write().await;
        let mut from_dir = self.dir_nl(parent).await?;
        let (ino, kind) = self
            .lookup_nl(parent, name)
            .await?
            .ok_or(FsError::NotFound)?;
        if parent == new_parent && name == new_name {
            return Ok(());
        }
        let same_dir = parent == new_parent;
        let mut to_dir = if same_dir {
            None
        } else {
            Some(self.dir_nl(new_parent).await?)
        };
        if kind == FileType::Dir && !same_dir {
            // A directory cannot move into itself or its own subtree.
            let mut up = new_parent;
            loop {
                if up == ino {
                    return Err(FsError::Invalid("cannot move a directory into itself"));
                }
                if up == ROOT {
                    break;
                }
                up = self.inode_nl(up).await?.parent;
            }
        }
        let now = self.now();
        let mut batch = WriteBatch::new();
        let mut replaced = None;
        if let Some((target, target_kind)) = self.lookup_nl(new_parent, new_name).await? {
            if target == ino {
                return Ok(()); // two names of one file: nothing to do
            }
            match (kind, target_kind) {
                (FileType::Dir, FileType::Dir) => {
                    if !self.is_empty_nl(target).await? {
                        return Err(FsError::NotEmpty);
                    }
                    batch.delete(keys::inode(target));
                    let d = to_dir.as_mut().unwrap_or(&mut from_dir);
                    d.nlink = d.nlink.saturating_sub(1);
                    replaced = Some((target, None));
                }
                (FileType::Dir, _) => return Err(FsError::NotDir),
                (_, FileType::Dir) => return Err(FsError::IsDir),
                _ => {
                    let mut victim = self.inode_nl(target).await?;
                    let after = self.drop_link_nl(&mut victim, now, &mut batch);
                    replaced = Some((target, Some((victim, after))));
                }
            }
        }
        let mut moved = self.inode_nl(ino).await?;
        moved.ctime = now;
        if kind == FileType::Dir && !same_dir {
            moved.parent = new_parent;
            from_dir.nlink = from_dir.nlink.saturating_sub(1);
            if let Some(d) = to_dir.as_mut() {
                d.nlink += 1;
            }
        }
        from_dir.mtime = now;
        from_dir.ctime = now;
        if let Some(d) = to_dir.as_mut() {
            d.mtime = now;
            d.ctime = now;
        }
        batch.delete(keys::dirent(parent, name));
        batch.put_bytes(
            Bytes::from(keys::dirent(new_parent, new_name)),
            encode_dirent(ino, kind),
        );
        batch.put_bytes(Bytes::copy_from_slice(&keys::inode(ino)), moved.encode());
        batch.put_bytes(
            Bytes::copy_from_slice(&keys::inode(parent)),
            from_dir.encode(),
        );
        if let Some(d) = &to_dir {
            batch.put_bytes(Bytes::copy_from_slice(&keys::inode(new_parent)), d.encode());
        }
        self.inner.db.write(batch).await?;
        {
            let mut st = self.state();
            st.entry_moved(parent, name, new_parent, new_name, ino, kind);
            st.inodes.put(ino, moved);
            st.inodes.put(parent, from_dir);
            if let Some(d) = to_dir {
                st.inodes.put(new_parent, d);
            }
            match replaced {
                Some((target, None)) => {
                    st.inodes.pop(&target);
                    st.inode_count = st.inode_count.saturating_sub(1);
                    st.super_dirty = true;
                }
                Some((_, Some((victim, after)))) => self.after_unlink(&mut st, victim, after),
                None => {}
            }
        }
        self.drop_dead_blobs().await
    }

    /// Changes attributes. A size change truncates or extends the file.
    pub async fn setattr(&self, ino: Ino, attr: SetAttr) -> Result<Stat> {
        if let Some(size) = attr.size {
            let file = {
                let _ns = self.inner.ns.read().await;
                let inode = self.inode_nl(ino).await?;
                match inode.kind {
                    FileType::File => self.acquire(&inode),
                    FileType::Dir => return Err(FsError::IsDir),
                    FileType::Symlink => return Err(FsError::Invalid("cannot truncate a symlink")),
                }
            };
            let result = async {
                let mut buf = file.buf.lock().await;
                self.truncate_locked(&file, &mut buf, size).await?;
                self.flush_locked(&file, &mut buf).await
            }
            .await;
            self.release(file).await?;
            result?;
        }
        let _ns = self.inner.ns.write().await;
        let mut inode = self.inode_nl(ino).await?;
        let mut changed = false;
        if let Some(mode) = attr.mode {
            inode.mode = mode & 0o7777;
            changed = true;
        }
        if let Some(uid) = attr.uid {
            inode.uid = uid;
            changed = true;
        }
        if let Some(gid) = attr.gid {
            inode.gid = gid;
            changed = true;
        }
        if let Some(atime) = attr.atime {
            inode.atime = atime;
            changed = true;
        }
        if let Some(mtime) = attr.mtime {
            inode.mtime = mtime;
            changed = true;
        }
        if changed {
            inode.ctime = self.now();
            self.inner
                .db
                .put_bytes(Bytes::copy_from_slice(&keys::inode(ino)), inode.encode())
                .await?;
            self.state().inodes.put(ino, inode.clone());
        }
        Ok(self.stat_of(&inode))
    }

    async fn readdir_nl(&self, dir: Ino) -> Result<Vec<DirEntry>> {
        self.dir_nl(dir).await?;
        if let Some(entries) = self.state().index.as_ref().and_then(|i| i.children(dir)) {
            return Ok(entries);
        }
        let lo = keys::dirent_prefix(dir);
        let hi = keys::dirent_prefix(dir + 1);
        let mut it = self.inner.db.scan(&lo[..]..&hi[..]).await?;
        let mut out = Vec::new();
        while let Some(kv) = it.next().await? {
            let (ino, kind) = decode_dirent(kv.value)?;
            out.push(DirEntry {
                name: kv.key[9..].to_vec(),
                ino,
                kind,
            });
        }
        let mut st = self.state();
        for e in &out {
            st.dentries
                .put((dir, e.name.as_slice().into()), Some((e.ino, e.kind)));
        }
        Ok(out)
    }

    /// The entries of a directory, in byte order of their names.
    pub async fn readdir(&self, dir: Ino) -> Result<Vec<DirEntry>> {
        let _ns = self.inner.ns.read().await;
        self.readdir_nl(dir).await
    }

    /// The entries of a directory with their stats.
    pub async fn readdir_plus(&self, dir: Ino) -> Result<Vec<(DirEntry, Stat)>> {
        let _ns = self.inner.ns.read().await;
        let entries = self.readdir_nl(dir).await?;
        let mut out = Vec::with_capacity(entries.len());
        for entry in entries {
            if let Some(inode) = self.inode_opt_nl(entry.ino).await? {
                let stat = self.stat_of(&inode);
                out.push((entry, stat));
            }
        }
        Ok(out)
    }

    // ----------------------------------------------------------------- files

    /// The shared open state of a file, with one more reference. The caller holds `ns`.
    fn acquire(&self, inode: &Inode) -> Arc<OpenFile> {
        let mut st = self.state();
        let file = st
            .open
            .entry(inode.ino)
            .or_insert_with(|| {
                Arc::new(OpenFile {
                    ino: inode.ino,
                    refs: AtomicU64::new(0),
                    size: AtomicU64::new(inode.size),
                    mtime: AtomicI64::new(0),
                    dirty: AtomicBool::new(false),
                    dirty_bytes: AtomicU64::new(0),
                    orphan: AtomicBool::new(false),
                    buf: AsyncMutex::new(FileBuf {
                        size: inode.size,
                        db_size: inode.size,
                        db_inline: inode.inline.clone(),
                        db_blob: inode.blob,
                        blob_dirty: false,
                        dirty: BTreeMap::new(),
                        dirty_bytes: 0,
                        meta_dirty: false,
                        mtime: None,
                        pending_gc: None,
                        ra: ReadAhead::default(),
                    }),
                })
            })
            .clone();
        file.refs.fetch_add(1, Ordering::Relaxed);
        file
    }

    /// Drops a reference. The last one flushes the file and forgets its buffers.
    async fn release(&self, file: Arc<OpenFile>) -> Result<()> {
        let last = {
            let _st = self.state();
            file.refs.fetch_sub(1, Ordering::Relaxed) == 1
        };
        if !last {
            return Ok(());
        }
        let mut buf = file.buf.lock().await;
        let flushed = if file.orphan.load(Ordering::Relaxed) {
            Ok(()) // its data is about to be deleted
        } else {
            self.flush_locked(&file, &mut buf).await
        };
        let gone = {
            let mut st = self.state();
            if file.refs.load(Ordering::Relaxed) == 0 {
                st.open.remove(&file.ino);
                true
            } else {
                false
            }
        };
        drop(buf);
        if gone && file.orphan.load(Ordering::Relaxed) {
            self.reap_orphan(file.ino).await?;
        }
        flushed
    }

    /// Deletes an inode that was unlinked while open, and queues its chunks.
    async fn reap_orphan(&self, ino: Ino) -> Result<()> {
        let _ns = self.inner.ns.write().await;
        let mut batch = WriteBatch::new();
        batch.delete(keys::orphan(ino));
        let inode = self.inode_opt_nl(ino).await?;
        let mut job = None;
        if let Some(inode) = &inode {
            if inode.nlink == 0 {
                batch.delete(keys::inode(ino));
                let chunks = self.chunks_of(inode);
                if chunks > 0 {
                    batch.put_bytes(Bytes::copy_from_slice(&keys::gc(ino, 0)), gc_value(chunks));
                    job = Some(GcJob {
                        ino,
                        lo: 0,
                        hi: chunks,
                    });
                }
            }
        }
        self.inner.db.write(batch).await?;
        {
            let mut st = self.state();
            st.orphans.remove(&ino);
            if let Some(inode) = inode {
                if inode.nlink == 0 {
                    if inode.blob {
                        st.dead_blobs.push(ino);
                    }
                    st.inodes.pop(&ino);
                    st.inode_count = st.inode_count.saturating_sub(1);
                    st.used_bytes = st.used_bytes.saturating_sub(inode.size);
                    st.super_dirty = true;
                }
            }
            if let Some(job) = job {
                st.gc.push_back(job);
            }
        }
        self.drop_dead_blobs().await
    }

    fn new_handle(&self, file: Arc<OpenFile>, flags: u32) -> u64 {
        let mut st = self.state();
        let fd = st.next_fd;
        st.next_fd += 1;
        st.handles.insert(fd, Handle { file, flags });
        fd
    }

    /// Opens the file `ino`. Returns a handle for `read`, `write` and `close`.
    pub async fn open(&self, ino: Ino, flags: u32) -> Result<u64> {
        let file = {
            let _ns = self.inner.ns.read().await;
            let inode = self.inode_nl(ino).await?;
            match inode.kind {
                FileType::File => self.acquire(&inode),
                FileType::Dir => return Err(FsError::IsDir),
                FileType::Symlink => return Err(FsError::Loop),
            }
        };
        self.finish_open(file, flags).await
    }

    async fn finish_open(&self, file: Arc<OpenFile>, flags: u32) -> Result<u64> {
        if flags & O_TRUNC != 0 && flags & O_ACCMODE != O_RDONLY {
            let truncated = async {
                let mut buf = file.buf.lock().await;
                self.truncate_locked(&file, &mut buf, 0).await
            }
            .await;
            if let Err(e) = truncated {
                self.release(file).await?;
                return Err(e);
            }
        }
        Ok(self.new_handle(file, flags))
    }

    /// Creates the file `name` in `parent` if it is absent, and opens it.
    pub async fn create(
        &self,
        parent: Ino,
        name: &[u8],
        mode: u32,
        flags: u32,
    ) -> Result<(Stat, u64)> {
        let (inode, file) = {
            let _ns = self.inner.ns.write().await;
            let inode = match self.lookup_nl(parent, name).await? {
                Some((ino, kind)) => {
                    if flags & O_EXCL != 0 {
                        return Err(FsError::Exists);
                    }
                    match kind {
                        FileType::File => self.inode_nl(ino).await?,
                        FileType::Dir => return Err(FsError::IsDir),
                        FileType::Symlink => return Err(FsError::Loop),
                    }
                }
                None => {
                    self.create_nl(
                        parent,
                        name,
                        FileType::File,
                        mode,
                        Some(Bytes::new()),
                        0,
                        WriteBatch::new(),
                    )
                    .await?
                }
            };
            let file = self.acquire(&inode);
            (inode, file)
        };
        let fd = self.finish_open(file, flags).await?;
        let mut stat = self.stat_of(&inode);
        if flags & O_TRUNC != 0 {
            stat.size = 0;
        }
        Ok((stat, fd))
    }

    fn handle(&self, fd: u64) -> Result<(Arc<OpenFile>, u32)> {
        let st = self.state();
        let h = st.handles.get(&fd).ok_or(FsError::BadFd)?;
        Ok((h.file.clone(), h.flags))
    }

    pub async fn close(&self, fd: u64) -> Result<()> {
        let handle = self.state().handles.remove(&fd).ok_or(FsError::BadFd)?;
        self.release(handle.file).await
    }

    /// The stat of an open file.
    pub async fn fstat(&self, fd: u64) -> Result<Stat> {
        let (file, _) = self.handle(fd)?;
        self.getattr(file.ino).await
    }

    /// Reads up to `len` bytes at `offset`. Short only at the end of the file.
    pub async fn read(&self, fd: u64, offset: u64, len: usize) -> Result<Bytes> {
        let (file, flags) = self.handle(fd)?;
        if flags & O_ACCMODE == O_WRONLY {
            return Err(FsError::BadFd);
        }
        let mut buf = file.buf.lock().await;
        self.read_locked(file.ino, &mut buf, offset, len).await
    }

    /// Writes `data` at `offset` (at the end, for a handle opened with `O_APPEND`).
    /// The data is buffered; it reaches the database when the buffer fills, on
    /// `fsync`, on `close`, or at the next housekeeping tick.
    pub async fn write(&self, fd: u64, offset: u64, data: Bytes) -> Result<usize> {
        let (file, flags) = self.handle(fd)?;
        if flags & O_ACCMODE == O_RDONLY {
            return Err(FsError::BadFd);
        }
        let mut buf = file.buf.lock().await;
        let offset = if flags & O_APPEND != 0 {
            buf.size
        } else {
            offset
        };
        self.write_locked(&file, &mut buf, offset, data).await
    }

    pub async fn ftruncate(&self, fd: u64, size: u64) -> Result<()> {
        let (file, flags) = self.handle(fd)?;
        if flags & O_ACCMODE == O_RDONLY {
            return Err(FsError::BadFd);
        }
        let mut buf = file.buf.lock().await;
        self.truncate_locked(&file, &mut buf, size).await
    }

    /// Writes the file's buffers to the database and waits until they are durable.
    pub async fn fsync(&self, fd: u64) -> Result<()> {
        let (file, _) = self.handle(fd)?;
        {
            let mut buf = file.buf.lock().await;
            self.flush_locked(&file, &mut buf).await?;
        }
        self.inner.db.flush().await?;
        Ok(())
    }

    /// The stored chunks `lo..=hi` of a file: one point read, or one range scan.
    async fn fetch_chunks(&self, ino: Ino, lo: u64, hi: u64) -> Result<BTreeMap<u64, Bytes>> {
        let content = |v: Bytes| chunk::decode(v).map_err(|e| FsError::Corrupt(e.to_string()));
        let mut out = BTreeMap::new();
        if lo == hi {
            if let Some(v) = self.inner.db.get(keys::chunk(ino, lo)).await? {
                out.insert(lo, content(v)?);
            }
            return Ok(out);
        }
        let start = keys::chunk(ino, lo);
        let end = keys::chunk(ino, hi + 1);
        let options = ScanOptions {
            read_ahead_bytes: 1 << 20,
            ..ScanOptions::default()
        };
        let mut it = self
            .inner
            .db
            .scan_with_options(&start[..]..&end[..], &options)
            .await?;
        while let Some(kv) = it.next().await? {
            if let Some(index) = keys::chunk_index(&kv.key) {
                out.insert(index, content(kv.value)?);
            }
        }
        Ok(out)
    }

    async fn read_locked(
        &self,
        ino: Ino,
        buf: &mut FileBuf,
        offset: u64,
        len: usize,
    ) -> Result<Bytes> {
        let end = buf.size.min(offset.saturating_add(len as u64));
        if offset >= end {
            return Ok(Bytes::new());
        }
        if buf.db_blob {
            let total = (end - offset) as usize;
            let mut data = self.blobs()?.read(ino, offset, total).await?;
            data.resize(total, 0); // a blob shorter than its file reads as zeros there
            return Ok(Bytes::from(data));
        }
        let c = self.inner.chunk;
        let (first, last) = (offset / c, (end - 1) / c);

        // Stored chunks this read needs that are not at hand: all but the ones
        // buffered whole, known to be absent, or fetched ahead earlier.
        let mut need: Option<(u64, u64)> = None;
        if buf.db_inline.is_none() {
            for index in first..=last {
                if index * c >= buf.db_size {
                    break;
                }
                let whole = matches!(buf.dirty.get(&index), Some(Dirty::Full(_)));
                if !whole && !buf.ra.cache.contains_key(&index) {
                    need = Some((need.map_or(index, |(lo, _)| lo), index));
                }
            }
        }
        if let Some((lo, hi)) = need {
            buf.ra.window = if offset == buf.ra.next_off {
                (buf.ra.window * 2).clamp(2, self.inner.opts.readahead_chunks.max(2))
            } else {
                0
            };
            let stored_last = (buf.db_size - 1) / c;
            let hi = (hi + buf.ra.window).min(stored_last);
            let mut fetched = self.fetch_chunks(ino, lo, hi).await?;
            // Keep what this read still needs of the old window, drop the rest.
            let mut cache = BTreeMap::new();
            for index in first..=last {
                if let Some(old) = buf.ra.cache.remove(&index) {
                    cache.insert(index, old);
                }
            }
            for index in lo..=hi {
                cache.insert(index, fetched.remove(&index));
            }
            buf.ra.cache = cache;
        }
        buf.ra.next_off = end;

        let stored = |index: u64| -> Option<&Bytes> {
            match &buf.db_inline {
                Some(inline) => (index == 0).then_some(inline),
                None => buf.ra.cache.get(&index).and_then(|c| c.as_ref()),
            }
        };
        // Chunks with buffered patches: the stored content with the patches applied.
        let mut patched: BTreeMap<u64, Vec<u8>> = BTreeMap::new();
        for (index, dirty) in buf.dirty.range(first..=last) {
            if let Dirty::Patch(patch) = dirty {
                patched.insert(
                    *index,
                    patch.apply_to(stored(*index).map_or(&[][..], |b| &b[..])),
                );
            }
        }
        let source = |index: u64| -> Option<SourceRef<'_>> {
            match buf.dirty.get(&index) {
                Some(Dirty::Full(Chunk::Shared(b))) => Some(SourceRef::Bytes(b)),
                Some(Dirty::Full(Chunk::Owned(v))) => Some(SourceRef::Slice(v)),
                Some(Dirty::Patch(_)) => patched.get(&index).map(|v| SourceRef::Slice(v)),
                None => stored(index).map(SourceRef::Bytes),
            }
        };

        let total = (end - offset) as usize;
        if first == last {
            // Within one chunk: hand out a slice of it when that covers the read.
            let at = (offset % c) as usize;
            match source(first) {
                Some(SourceRef::Bytes(b)) if b.len() >= at + total => {
                    return Ok(b.slice(at..at + total))
                }
                None => return Ok(Bytes::from(vec![0u8; total])),
                _ => {}
            }
        }
        let mut out = vec![0u8; total];
        for index in first..=last {
            let chunk_start = index * c;
            let from = offset.max(chunk_start);
            let to = end.min(chunk_start + c);
            let Some(src) = source(index) else { continue };
            let src = src.as_slice();
            let at = (from - chunk_start) as usize;
            if at < src.len() {
                let n = ((to - from) as usize).min(src.len() - at);
                let dst = (from - offset) as usize;
                out[dst..dst + n].copy_from_slice(&src[at..at + n]);
            }
        }
        Ok(Bytes::from(out))
    }

    /// Makes chunk `index` a buffered copy of its whole current content, reading
    /// the stored chunk if it has to.
    async fn load_chunk(&self, ino: Ino, buf: &mut FileBuf, index: u64) -> Result<()> {
        if matches!(buf.dirty.get(&index), Some(Dirty::Full(_))) {
            return Ok(());
        }
        let stored = if let Some(inline) = &buf.db_inline {
            (index == 0).then(|| inline.clone())
        } else if index * self.inner.chunk >= buf.db_size {
            None
        } else if let Some(cached) = buf.ra.cache.get(&index) {
            cached.clone()
        } else {
            self.fetch_chunks(ino, index, index).await?.remove(&index)
        };
        let stored = stored.as_deref().unwrap_or(&[]);
        let content = match buf.dirty.remove(&index) {
            Some(Dirty::Patch(patch)) => {
                buf.dirty_bytes -= patch.len();
                patch.apply_to(stored)
            }
            _ => stored.to_vec(),
        };
        buf.dirty_bytes += content.len();
        buf.dirty.insert(index, Dirty::Full(Chunk::Owned(content)));
        Ok(())
    }

    /// Buffers a write that covers only part of chunk `index`. Nothing is read:
    /// if the chunk is stored and not buffered, the write becomes a patch.
    fn write_part(&self, buf: &mut FileBuf, index: u64, at: usize, piece: &[u8]) {
        let before;
        let after;
        match buf.dirty.get_mut(&index) {
            Some(Dirty::Full(chunk)) => {
                let data = chunk.owned();
                before = data.len();
                chunk::write_at(data, at, piece);
                after = data.len();
            }
            Some(Dirty::Patch(patch)) => {
                before = patch.len();
                patch.write(at as u32, piece);
                after = patch.len();
            }
            None => {
                before = 0;
                let under = match &buf.db_inline {
                    Some(inline) => Some(if index == 0 {
                        inline.to_vec()
                    } else {
                        Vec::new()
                    }),
                    None => (index * self.inner.chunk >= buf.db_size).then(Vec::new),
                };
                match under {
                    // What is under the write is known (or nothing): buffer the result.
                    Some(mut data) => {
                        chunk::write_at(&mut data, at, piece);
                        after = data.len();
                        buf.dirty.insert(index, Dirty::Full(Chunk::Owned(data)));
                    }
                    None => {
                        let mut patch = Patch::new();
                        patch.write(at as u32, piece);
                        after = patch.len();
                        buf.dirty.insert(index, Dirty::Patch(patch));
                    }
                }
            }
        }
        buf.dirty_bytes = buf.dirty_bytes + after - before;
    }

    async fn write_locked(
        &self,
        file: &OpenFile,
        buf: &mut FileBuf,
        offset: u64,
        mut data: Bytes,
    ) -> Result<usize> {
        let len = data.len();
        if len == 0 {
            return Ok(0);
        }
        let end = offset
            .checked_add(len as u64)
            .filter(|&e| e <= MAX_FILE_SIZE)
            .ok_or(FsError::TooLarge)?;
        if buf.db_blob {
            self.blobs()?.write(file.ino, offset, data).await?;
            buf.blob_dirty = true;
            buf.size = buf.size.max(end);
            self.touch(file, buf);
            return Ok(len);
        }
        let c = self.inner.chunk;
        buf.ra.cache.clear();
        let mut pos = offset;
        while pos < end {
            let index = pos / c;
            let at = (pos % c) as usize;
            let n = ((c - at as u64).min(end - pos)) as usize;
            let piece = data.split_to(n);
            let chunk_start = index * c;
            // Nothing of the old chunk survives if the write starts at its first
            // byte and runs to its end or past the end of the file.
            let replaces = at == 0 && (n as u64 == c || chunk_start + n as u64 >= buf.size);
            if replaces {
                let old = buf.dirty.insert(index, Dirty::Full(Chunk::Shared(piece)));
                buf.dirty_bytes = buf.dirty_bytes + n - old.map_or(0, |o| o.len());
            } else {
                self.write_part(buf, index, at, &piece);
            }
            pos += n as u64;
        }
        buf.size = buf.size.max(end);
        buf.meta_dirty = true;
        let now = self.now();
        buf.mtime = Some(now);
        file.size.store(buf.size, Ordering::Relaxed);
        file.mtime.store(now, Ordering::Relaxed);
        file.dirty.store(true, Ordering::Relaxed);
        file.dirty_bytes
            .store(buf.dirty_bytes as u64, Ordering::Relaxed);
        // A full buffer is stored; a file that has grown large moves to a blob.
        if buf.dirty_bytes >= self.inner.opts.write_buffer || self.wants_blob(buf) {
            self.flush_locked(file, buf).await?;
        }
        Ok(len)
    }

    /// Marks an open file as changed now.
    fn touch(&self, file: &OpenFile, buf: &mut FileBuf) {
        let now = self.now();
        buf.meta_dirty = true;
        buf.mtime = Some(now);
        file.size.store(buf.size, Ordering::Relaxed);
        file.mtime.store(now, Ordering::Relaxed);
        file.dirty.store(true, Ordering::Relaxed);
        file.dirty_bytes
            .store(buf.dirty_bytes as u64, Ordering::Relaxed);
    }

    /// True for a file that is stored in the database and is large enough for a blob.
    fn wants_blob(&self, buf: &FileBuf) -> bool {
        !buf.db_blob && self.inner.blobs.is_some() && buf.size >= self.inner.opts.blob_min
    }

    async fn truncate_locked(&self, file: &OpenFile, buf: &mut FileBuf, size: u64) -> Result<()> {
        if size > MAX_FILE_SIZE {
            return Err(FsError::TooLarge);
        }
        if size == buf.size {
            return Ok(());
        }
        if buf.db_blob {
            if size == 0 {
                return self.demote_locked(file, buf).await;
            }
            let shrink = size < buf.size;
            if !shrink {
                self.blobs()?.truncate(file.ino, size).await?;
                buf.blob_dirty = true;
            }
            buf.size = size;
            self.touch(file, buf);
            if shrink {
                // The inode first: if a crash comes between the two, the next
                // mount cuts the blob to the size the inode has.
                self.flush_locked(file, buf).await?;
                self.blobs()?.truncate(file.ino, size).await?;
            }
            return Ok(());
        }
        let c = self.inner.chunk;
        buf.ra.cache.clear();
        let now = self.now();
        if size < buf.size {
            let keep = size.div_ceil(c); // chunks 0..keep survive
            let cut = buf.dirty.split_off(&keep);
            buf.dirty_bytes -= cut.values().map(Dirty::len).sum::<usize>();
            let tail = (size % c) as usize;
            if tail != 0 {
                // Cut the last chunk short, so growing the file later reads zeros.
                let index = size / c;
                let (before, after) = match buf.dirty.get_mut(&index) {
                    Some(Dirty::Full(chunk)) => {
                        let before = chunk.len();
                        if before > tail {
                            chunk.owned().truncate(tail);
                        }
                        (before, before.min(tail))
                    }
                    Some(Dirty::Patch(patch)) => {
                        let before = patch.len();
                        patch.cut(tail as u32);
                        (before, patch.len())
                    }
                    None => {
                        if let Some(inline) = &buf.db_inline {
                            if index == 0 && inline.len() > tail {
                                let short = inline.slice(..tail);
                                buf.dirty.insert(0, Dirty::Full(Chunk::Shared(short)));
                                (0, tail)
                            } else {
                                (0, 0)
                            }
                        } else {
                            if index * c < buf.db_size {
                                let mut patch = Patch::new();
                                patch.cut(tail as u32);
                                buf.dirty.insert(index, Dirty::Patch(patch));
                            }
                            (0, 0)
                        }
                    }
                };
                buf.dirty_bytes = buf.dirty_bytes + after - before;
                if size <= self.inner.opts.inline_max as u64 {
                    // Small enough for the inode again: bring its content in whole.
                    self.load_chunk(file.ino, buf, 0).await?;
                }
            }
            let stored = if buf.db_inline.is_some() {
                0
            } else {
                buf.db_size.div_ceil(c)
            };
            if stored > keep {
                let (lo, hi) = buf.pending_gc.unwrap_or((keep, stored));
                buf.pending_gc = Some((lo.min(keep), hi.max(stored)));
            }
        }
        buf.size = size;
        buf.meta_dirty = true;
        buf.mtime = Some(now);
        file.size.store(size, Ordering::Relaxed);
        file.mtime.store(now, Ordering::Relaxed);
        file.dirty.store(true, Ordering::Relaxed);
        file.dirty_bytes
            .store(buf.dirty_bytes as u64, Ordering::Relaxed);
        if buf.pending_gc.is_some() {
            // Stored chunks past the new end must be gone before anything is
            // written there again, so this cannot wait for a later flush.
            self.flush_locked(file, buf).await?;
        }
        Ok(())
    }

    /// Writes the file's buffered chunks and its inode in one batch.
    async fn flush_locked(&self, file: &OpenFile, buf: &mut FileBuf) -> Result<()> {
        if buf.dirty.is_empty() && !buf.meta_dirty && buf.pending_gc.is_none() {
            file.dirty.store(false, Ordering::Relaxed);
            return Ok(());
        }
        if buf.db_blob {
            return self.flush_blob_locked(file, buf).await;
        }
        if self.wants_blob(buf) {
            return self.promote_locked(file, buf).await;
        }
        let ino = file.ino;
        let mut batch = WriteBatch::new();
        // A file this small goes into its inode, when its whole content is at hand.
        let whole = match buf.dirty.get(&0) {
            Some(Dirty::Full(_)) => true,
            Some(Dirty::Patch(_)) => false,
            None => buf.size == 0 || buf.db_inline.is_some(),
        };
        let inline = (buf.size <= self.inner.opts.inline_max as u64 && whole).then(|| {
            let size = buf.size as usize;
            let content: &[u8] = match buf.dirty.get(&0) {
                Some(Dirty::Full(chunk)) => chunk.as_slice(),
                _ => buf.db_inline.as_deref().unwrap_or(&[]),
            };
            if content.len() == size {
                match buf.dirty.get_mut(&0) {
                    Some(Dirty::Full(chunk)) => chunk.share(),
                    _ => buf.db_inline.clone().unwrap_or_default(),
                }
            } else {
                let mut data = vec![0u8; size];
                let n = content.len().min(size);
                data[..n].copy_from_slice(&content[..n]);
                Bytes::from(data)
            }
        });
        if inline.is_some() {
            if buf.db_inline.is_none() && buf.db_size > 0 {
                batch.delete(keys::chunk(ino, 0)); // it was a chunked file
            }
        } else {
            if let Some(data) = buf.db_inline.as_ref().filter(|d| !d.is_empty()) {
                // The file outgrew its inode: what was inline becomes chunk 0.
                if !buf.dirty.contains_key(&0) {
                    batch.put_bytes(
                        Bytes::copy_from_slice(&keys::chunk(ino, 0)),
                        chunk::encode_full(data),
                    );
                }
            }
            for (index, dirty) in buf.dirty.iter() {
                let key = Bytes::copy_from_slice(&keys::chunk(ino, *index));
                match dirty {
                    Dirty::Full(chunk) => {
                        batch.put_bytes(key, chunk::encode_full(chunk.as_slice()))
                    }
                    Dirty::Patch(patch) if patch.is_full() => {
                        batch.put_bytes(key, chunk::encode_full(patch.content()))
                    }
                    // A partial write of a stored chunk: a merge operand, folded
                    // into the chunk by SlateDB when it reads or compacts it.
                    Dirty::Patch(patch) => batch.merge(key, patch.encode()),
                }
            }
        }
        if let Some((lo, hi)) = buf.pending_gc {
            batch.put_bytes(Bytes::copy_from_slice(&keys::gc(ino, lo)), gc_value(hi));
        }
        {
            let _ns = self.inner.ns.write().await;
            match self.inode_opt_nl(ino).await? {
                Some(mut inode) => {
                    let old_size = inode.size;
                    inode.size = buf.size;
                    if let Some(mtime) = buf.mtime {
                        inode.mtime = mtime;
                        inode.ctime = mtime;
                    }
                    inode.inline = inline.clone();
                    batch.put_bytes(Bytes::copy_from_slice(&keys::inode(ino)), inode.encode());
                    self.inner.db.write(batch).await?;
                    let mut st = self.state();
                    st.used_bytes = (st.used_bytes + buf.size).saturating_sub(old_size);
                    st.super_dirty = true;
                    st.inodes.put(ino, inode);
                }
                None => {
                    // The inode is gone (deleted while this file was being released).
                    buf.pending_gc = None;
                }
            }
        }
        buf.mtime = None;
        buf.ra.cache.clear(); // it may hold what the database had before this flush
        buf.db_size = buf.size;
        buf.db_inline = inline;
        buf.dirty.clear();
        buf.dirty_bytes = 0;
        buf.meta_dirty = false;
        file.dirty.store(false, Ordering::Relaxed);
        file.dirty_bytes.store(0, Ordering::Relaxed);
        if let Some((lo, hi)) = buf.pending_gc.take() {
            self.gc_range(ino, lo, hi).await?;
        }
        Ok(())
    }

    /// Stores a blob file's state: the blob is made durable, then its inode.
    async fn flush_blob_locked(&self, file: &OpenFile, buf: &mut FileBuf) -> Result<()> {
        let ino = file.ino;
        if buf.blob_dirty {
            self.blobs()?.sync(ino).await?;
            buf.blob_dirty = false;
        }
        if buf.meta_dirty {
            let _ns = self.inner.ns.write().await;
            if let Some(mut inode) = self.inode_opt_nl(ino).await? {
                let old_size = inode.size;
                inode.size = buf.size;
                if let Some(mtime) = buf.mtime {
                    inode.mtime = mtime;
                    inode.ctime = mtime;
                }
                self.inner
                    .db
                    .put_bytes(Bytes::copy_from_slice(&keys::inode(ino)), inode.encode())
                    .await?;
                let mut st = self.state();
                st.used_bytes = (st.used_bytes + buf.size).saturating_sub(old_size);
                st.super_dirty = true;
                st.inodes.put(ino, inode);
            }
        }
        buf.meta_dirty = false;
        buf.mtime = None;
        buf.db_size = buf.size;
        file.dirty.store(false, Ordering::Relaxed);
        file.dirty_bytes.store(0, Ordering::Relaxed);
        Ok(())
    }

    /// Moves a file that has grown to `blob_min` bytes out of the database: its
    /// stored chunks and buffered writes are copied to a new blob, the blob is
    /// made durable, and one batch then switches the inode over and records the
    /// chunks for deletion.
    async fn promote_locked(&self, file: &OpenFile, buf: &mut FileBuf) -> Result<()> {
        let ino = file.ino;
        let c = self.inner.chunk;
        let blobs = self.blobs()?.clone();
        blobs.create(ino).await?;
        let stored = if buf.db_inline.is_some() {
            0
        } else {
            buf.db_size.div_ceil(c)
        };
        // What the database has, with buffered patches applied. Chunks that are
        // buffered whole are written below; chunks past the end are dropped.
        let mut patched = HashSet::new();
        if let Some(inline) = buf.db_inline.as_ref().filter(|d| !d.is_empty()) {
            if !buf.dirty.contains_key(&0) {
                blobs.write(ino, 0, inline.clone()).await?;
            }
        } else if stored > 0 {
            let live = stored.min(buf.size.div_ceil(c));
            let (start, end) = (keys::chunk(ino, 0), keys::chunk(ino, live));
            let options = ScanOptions {
                read_ahead_bytes: 1 << 20,
                ..ScanOptions::default()
            };
            let mut it = self
                .inner
                .db
                .scan_with_options(&start[..]..&end[..], &options)
                .await?;
            while let Some(kv) = it.next().await? {
                let Some(index) = keys::chunk_index(&kv.key) else {
                    continue;
                };
                let content =
                    chunk::decode(kv.value).map_err(|e| FsError::Corrupt(e.to_string()))?;
                let data = match buf.dirty.get(&index) {
                    Some(Dirty::Full(_)) => continue,
                    Some(Dirty::Patch(patch)) => {
                        patched.insert(index);
                        Bytes::from(patch.apply_to(&content))
                    }
                    None => content,
                };
                blobs.write(ino, index * c, data).await?;
            }
        }
        for (index, dirty) in buf.dirty.iter_mut() {
            let data = match dirty {
                Dirty::Full(chunk) => chunk.share(),
                Dirty::Patch(_) if patched.contains(index) => continue,
                Dirty::Patch(patch) => Bytes::from(patch.apply_to(&[])), // a patch on a hole
            };
            blobs.write(ino, *index * c, data).await?;
        }
        blobs.truncate(ino, buf.size).await?;
        blobs.sync(ino).await?;

        let gc_hi = stored.max(buf.pending_gc.map_or(0, |(_, hi)| hi));
        let mut batch = WriteBatch::new();
        if gc_hi > 0 {
            batch.put_bytes(Bytes::copy_from_slice(&keys::gc(ino, 0)), gc_value(gc_hi));
        }
        let moved = {
            let _ns = self.inner.ns.write().await;
            match self.inode_opt_nl(ino).await? {
                Some(mut inode) => {
                    let old_size = inode.size;
                    inode.size = buf.size;
                    if let Some(mtime) = buf.mtime {
                        inode.mtime = mtime;
                        inode.ctime = mtime;
                    }
                    inode.inline = None;
                    inode.blob = true;
                    batch.put_bytes(Bytes::copy_from_slice(&keys::inode(ino)), inode.encode());
                    self.inner.db.write(batch).await?;
                    let mut st = self.state();
                    st.used_bytes = (st.used_bytes + buf.size).saturating_sub(old_size);
                    st.super_dirty = true;
                    st.inodes.put(ino, inode);
                    true
                }
                None => false, // deleted while this file was being released
            }
        };
        buf.mtime = None;
        buf.ra.cache.clear();
        buf.db_size = buf.size;
        buf.db_inline = None;
        buf.dirty.clear();
        buf.dirty_bytes = 0;
        buf.meta_dirty = false;
        buf.pending_gc = None;
        buf.blob_dirty = false;
        file.dirty.store(false, Ordering::Relaxed);
        file.dirty_bytes.store(0, Ordering::Relaxed);
        if !moved {
            return blobs.delete(ino).await;
        }
        buf.db_blob = true;
        if gc_hi > 0 {
            self.gc_range(ino, 0, gc_hi).await?;
        }
        Ok(())
    }

    /// Truncates a blob file to nothing: it becomes an empty file in its inode
    /// again, and the blob is deleted.
    async fn demote_locked(&self, file: &OpenFile, buf: &mut FileBuf) -> Result<()> {
        let ino = file.ino;
        let now = self.now();
        {
            let _ns = self.inner.ns.write().await;
            if let Some(mut inode) = self.inode_opt_nl(ino).await? {
                let old_size = inode.size;
                inode.size = 0;
                inode.blob = false;
                inode.inline = Some(Bytes::new());
                inode.mtime = now;
                inode.ctime = now;
                self.inner
                    .db
                    .put_bytes(Bytes::copy_from_slice(&keys::inode(ino)), inode.encode())
                    .await?;
                let mut st = self.state();
                st.used_bytes = st.used_bytes.saturating_sub(old_size);
                st.super_dirty = true;
                st.inodes.put(ino, inode);
            }
        }
        buf.size = 0;
        buf.db_size = 0;
        buf.db_inline = Some(Bytes::new());
        buf.db_blob = false;
        buf.blob_dirty = false;
        buf.meta_dirty = false;
        buf.mtime = None;
        file.size.store(0, Ordering::Relaxed);
        file.mtime.store(now, Ordering::Relaxed);
        file.dirty.store(false, Ordering::Relaxed);
        self.blobs()?.delete(ino).await
    }

    /// Deletes the chunks `lo..hi` of `ino`, then the record that asked for it.
    async fn gc_range(&self, ino: Ino, lo: u64, hi: u64) -> Result<()> {
        let mut next = lo;
        loop {
            let upto = hi.min(next + GC_BATCH);
            let mut batch = WriteBatch::new();
            for index in next..upto {
                batch.delete(keys::chunk(ino, index));
            }
            if upto >= hi {
                batch.delete(keys::gc(ino, lo));
            }
            self.inner.db.write(batch).await?;
            if upto >= hi {
                return Ok(());
            }
            next = upto;
            tokio::task::yield_now().await;
        }
    }

    // ---------------------------------------------------------- housekeeping

    /// Background work, to call a few times a second: stores buffered writes of
    /// idle files, deletes the chunks of removed files, and saves the counters.
    pub async fn tick(&self) -> Result<()> {
        let dirty: Vec<Arc<OpenFile>> = self
            .state()
            .open
            .values()
            .filter(|f| f.dirty.load(Ordering::Relaxed))
            .cloned()
            .collect();
        for file in dirty {
            if file.orphan.load(Ordering::Relaxed) {
                continue;
            }
            if let Ok(mut buf) = file.buf.try_lock() {
                self.flush_locked(&file, &mut buf).await?;
            }
        }
        self.drop_dead_blobs().await?;
        let mut budget = 8 * GC_BATCH;
        while budget > 0 {
            let Some(job) = self.state().gc.pop_front() else {
                break;
            };
            self.gc_range(job.ino, job.lo, job.hi).await?;
            budget = budget.saturating_sub(job.hi - job.lo);
        }
        self.store_super(false).await
    }

    async fn store_super(&self, clean: bool) -> Result<()> {
        let sb = {
            let mut st = self.state();
            if !st.super_dirty && !clean {
                return Ok(());
            }
            st.super_dirty = false;
            Super {
                chunk_size: self.inner.chunk as u32,
                next_ino: st.ino_limit,
                inodes: st.inode_count,
                bytes: st.used_bytes,
                clean,
            }
        };
        self.inner
            .db
            .put_bytes(Bytes::from_static(keys::SUPER), sb.encode())
            .await?;
        Ok(())
    }

    /// Stores every buffered write and waits until the database is durable.
    pub async fn sync(&self) -> Result<()> {
        let open: Vec<Arc<OpenFile>> = self.state().open.values().cloned().collect();
        for file in open {
            if file.orphan.load(Ordering::Relaxed) {
                continue;
            }
            let mut buf = file.buf.lock().await;
            self.flush_locked(&file, &mut buf).await?;
        }
        loop {
            let Some(job) = self.state().gc.pop_front() else {
                break;
            };
            self.gc_range(job.ino, job.lo, job.hi).await?;
        }
        self.store_super(false).await?;
        self.inner.db.flush().await?;
        Ok(())
    }

    /// `sync`, and marks the file system as cleanly closed. Call it last: any
    /// later change is stored, but the next mount will not know its counters.
    pub async fn unmount(&self) -> Result<()> {
        self.sync().await?;
        let _ns = self.inner.ns.write().await;
        self.store_snapshot().await?;
        self.store_super(true).await?;
        self.inner.db.flush().await?;
        Ok(())
    }

    pub fn statfs(&self) -> StatFs {
        let st = self.state();
        StatFs {
            chunk_size: self.inner.chunk as u32,
            inodes: st.inode_count,
            bytes: st.used_bytes,
            open_files: st.open.len() as u64,
            open_handles: st.handles.len() as u64,
            dirty_bytes: st
                .open
                .values()
                .map(|f| f.dirty_bytes.load(Ordering::Relaxed))
                .sum(),
            pending_gc: st.gc.iter().map(|j| j.hi - j.lo).sum(),
            cached_inodes: st.inodes.len() as u64,
            cached_dentries: st.dentries.len() as u64,
            index_entries: st.index.as_ref().map_or(0, |i| i.len() as u64),
            index_bytes: st.index.as_ref().map_or(0, |i| i.memory_bytes() as u64),
            index_load_ms: st.index_load_ms,
            index_from_snapshot: st.index_from_snapshot,
            index_replayed: st.index_replayed,
            index_over_limit: st.index_over_limit,
        }
    }

    // ----------------------------------------------------------------- paths

    /// Resolves `path` from the root. Follows symlinks, except a final one when
    /// `follow` is false. The caller holds `ns`.
    async fn resolve_nl(&self, path: &str, follow: bool) -> Result<Inode> {
        let mut parts: VecDeque<Vec<u8>> = path.split('/').map(|p| p.as_bytes().to_vec()).collect();
        let mut cur = self.inode_nl(ROOT).await?;
        let mut links = 0;
        while let Some(part) = parts.pop_front() {
            if part.is_empty() || part == b"." {
                continue;
            }
            if cur.kind != FileType::Dir {
                return Err(FsError::NotDir);
            }
            if part == b".." {
                cur = self.inode_nl(cur.parent).await?;
                continue;
            }
            if part.len() > MAX_NAME {
                return Err(FsError::NameTooLong);
            }
            let (ino, kind) = self
                .lookup_nl(cur.ino, &part)
                .await?
                .ok_or(FsError::NotFound)?;
            let last = parts.iter().all(|p| p.is_empty() || p == b".");
            if kind == FileType::Symlink && (follow || !last) {
                links += 1;
                if links > MAX_SYMLINKS {
                    return Err(FsError::Loop);
                }
                let target = self.inode_nl(ino).await?.inline.unwrap_or_default();
                if target.first() == Some(&b'/') {
                    cur = self.inode_nl(ROOT).await?;
                }
                for piece in target.split(|&b| b == b'/').rev() {
                    parts.push_front(piece.to_vec());
                }
                continue;
            }
            cur = self.inode_nl(ino).await?;
        }
        Ok(cur)
    }

    /// Splits `path` into its directory (resolved) and its last name.
    async fn resolve_parent_nl<'a>(&self, path: &'a str) -> Result<(Ino, &'a [u8])> {
        let trimmed = path.trim_end_matches('/');
        let (dir, name) = match trimmed.rfind('/') {
            Some(i) => (&trimmed[..i], &trimmed[i + 1..]),
            None => ("", trimmed),
        };
        check_name(name.as_bytes())?;
        let parent = self.resolve_nl(dir, true).await?;
        if parent.kind != FileType::Dir {
            return Err(FsError::NotDir);
        }
        Ok((parent.ino, name.as_bytes()))
    }

    /// The parent and name of `path`, resolved under a shared lock. The entry
    /// operation that follows validates them again under its own lock.
    async fn parent_of<'a>(&self, path: &'a str) -> Result<(Ino, &'a [u8])> {
        let _ns = self.inner.ns.read().await;
        self.resolve_parent_nl(path).await
    }

    pub async fn stat(&self, path: &str) -> Result<Stat> {
        let _ns = self.inner.ns.read().await;
        let inode = self.resolve_nl(path, true).await?;
        Ok(self.stat_of(&inode))
    }

    pub async fn lstat(&self, path: &str) -> Result<Stat> {
        let _ns = self.inner.ns.read().await;
        let inode = self.resolve_nl(path, false).await?;
        Ok(self.stat_of(&inode))
    }

    pub async fn exists(&self, path: &str) -> Result<bool> {
        match self.lstat(path).await {
            Ok(_) => Ok(true),
            Err(FsError::NotFound) | Err(FsError::NotDir) => Ok(false),
            Err(e) => Err(e),
        }
    }

    pub async fn mkdir_path(&self, path: &str, mode: u32) -> Result<Stat> {
        let (parent, name) = self.parent_of(path).await?;
        self.mkdir(parent, name, mode).await
    }

    /// Creates `path` and every missing directory above it.
    pub async fn mkdir_all(&self, path: &str, mode: u32) -> Result<()> {
        let _ns = self.inner.ns.write().await;
        let mut cur = self.inode_nl(ROOT).await?;
        for part in path.split('/') {
            if part.is_empty() || part == "." {
                continue;
            }
            if part == ".." {
                cur = self.inode_nl(cur.parent).await?;
                continue;
            }
            cur = match self.lookup_nl(cur.ino, part.as_bytes()).await? {
                Some((ino, FileType::Dir)) => self.inode_nl(ino).await?,
                Some((_, FileType::Symlink)) => {
                    return Err(FsError::Invalid("mkdir_all does not follow symlinks"))
                }
                Some(_) => return Err(FsError::NotDir),
                None => {
                    self.create_nl(
                        cur.ino,
                        part.as_bytes(),
                        FileType::Dir,
                        mode,
                        None,
                        0,
                        WriteBatch::new(),
                    )
                    .await?
                }
            };
        }
        Ok(())
    }

    pub async fn readdir_path(&self, path: &str) -> Result<Vec<(DirEntry, Stat)>> {
        let _ns = self.inner.ns.read().await;
        let dir = self.resolve_nl(path, true).await?;
        let entries = self.readdir_nl(dir.ino).await?;
        let mut out = Vec::with_capacity(entries.len());
        for entry in entries {
            if let Some(inode) = self.inode_opt_nl(entry.ino).await? {
                let stat = self.stat_of(&inode);
                out.push((entry, stat));
            }
        }
        Ok(out)
    }

    pub async fn unlink_path(&self, path: &str) -> Result<()> {
        let (parent, name) = self.parent_of(path).await?;
        self.unlink(parent, name).await
    }

    pub async fn rmdir_path(&self, path: &str) -> Result<()> {
        let (parent, name) = self.parent_of(path).await?;
        self.rmdir(parent, name).await
    }

    /// Removes a file, or a directory with everything in it.
    pub async fn remove_all(&self, path: &str) -> Result<()> {
        let (parent, name) = self.parent_of(path).await?;
        let (ino, kind) = {
            let _ns = self.inner.ns.read().await;
            self.lookup_nl(parent, name)
                .await?
                .ok_or(FsError::NotFound)?
        };
        if kind != FileType::Dir {
            return self.unlink(parent, name).await;
        }
        // Depth first, without recursion: (directory, parent, name, entries listed?)
        let mut stack = vec![(ino, parent, name.to_vec(), false)];
        while let Some((dir, dir_parent, dir_name, listed)) = stack.pop() {
            if listed {
                self.rmdir(dir_parent, &dir_name).await?;
                continue;
            }
            stack.push((dir, dir_parent, dir_name, true));
            for entry in self.readdir(dir).await? {
                if entry.kind == FileType::Dir {
                    stack.push((entry.ino, dir, entry.name, false));
                } else {
                    match self.unlink(dir, &entry.name).await {
                        Ok(()) | Err(FsError::NotFound) => {}
                        Err(e) => return Err(e),
                    }
                }
            }
        }
        Ok(())
    }

    pub async fn rename_path(&self, from: &str, to: &str) -> Result<()> {
        let (parent, name) = self.parent_of(from).await?;
        let (new_parent, new_name) = self.parent_of(to).await?;
        self.rename(parent, name, new_parent, new_name).await
    }

    pub async fn link_path(&self, existing: &str, new: &str) -> Result<Stat> {
        let ino = self.lstat(existing).await?.ino;
        let (parent, name) = self.parent_of(new).await?;
        self.link(ino, parent, name).await
    }

    pub async fn symlink_path(&self, target: &str, path: &str) -> Result<Stat> {
        let (parent, name) = self.parent_of(path).await?;
        self.symlink(parent, name, target.as_bytes()).await
    }

    pub async fn readlink_path(&self, path: &str) -> Result<Bytes> {
        let ino = self.lstat(path).await?.ino;
        self.readlink(ino).await
    }

    pub async fn setattr_path(&self, path: &str, attr: SetAttr) -> Result<Stat> {
        let ino = self.stat(path).await?.ino;
        self.setattr(ino, attr).await
    }

    pub async fn truncate_path(&self, path: &str, size: u64) -> Result<()> {
        self.setattr_path(
            path,
            SetAttr {
                size: Some(size),
                ..SetAttr::default()
            },
        )
        .await
        .map(|_| ())
    }

    /// Opens `path`. With `O_CREAT` the file is created if absent.
    pub async fn open_path(&self, path: &str, flags: u32, mode: u32) -> Result<u64> {
        if flags & O_CREAT != 0 {
            let (parent, name) = self.parent_of(path).await?;
            // A symlink in the last position is followed to the file it names.
            let target = {
                let _ns = self.inner.ns.read().await;
                match self.lookup_nl(parent, name).await? {
                    Some((_, FileType::Symlink)) if flags & O_EXCL == 0 => {
                        Some(self.resolve_nl(path, true).await?.ino)
                    }
                    _ => None,
                }
            };
            return match target {
                Some(ino) => self.open(ino, flags).await,
                None => self
                    .create(parent, name, mode, flags)
                    .await
                    .map(|(_, fd)| fd),
            };
        }
        let ino = self.stat(path).await?.ino;
        self.open(ino, flags).await
    }

    /// The whole content of a file.
    pub async fn read_file(&self, path: &str) -> Result<Bytes> {
        let file = {
            let _ns = self.inner.ns.read().await;
            let inode = self.resolve_nl(path, true).await?;
            match inode.kind {
                FileType::File => {}
                FileType::Dir => return Err(FsError::IsDir),
                FileType::Symlink => return Err(FsError::Loop),
            }
            // An unopened small file is in its inode: no file state needed.
            if let Some(data) = &inode.inline {
                if !self.state().open.contains_key(&inode.ino) {
                    return Ok(data.clone());
                }
            }
            self.acquire(&inode)
        };
        let result = async {
            let mut buf = file.buf.lock().await;
            let size = buf.size;
            if size > usize::MAX as u64 / 2 {
                return Err(FsError::TooLarge);
            }
            self.read_locked(file.ino, &mut buf, 0, size as usize).await
        }
        .await;
        self.release(file).await?;
        result
    }

    /// Creates or replaces a file with `data`. A new file is written in a single
    /// batch with its directory entry.
    pub async fn write_file(&self, path: &str, data: Bytes, mode: u32) -> Result<()> {
        let (parent, name) = self.parent_of(path).await?;
        {
            let _ns = self.inner.ns.write().await;
            if self.lookup_nl(parent, name).await?.is_none() {
                let size = data.len() as u64;
                if size > MAX_FILE_SIZE {
                    return Err(FsError::TooLarge);
                }
                if size <= self.inner.opts.inline_max as u64 {
                    self.create_nl(
                        parent,
                        name,
                        FileType::File,
                        mode,
                        Some(data),
                        size,
                        WriteBatch::new(),
                    )
                    .await?;
                    return Ok(());
                }
                if self.inner.blobs.is_some() && size >= self.inner.opts.blob_min {
                    return self.create_blob_file_nl(parent, name, mode, data).await;
                }
                return self.create_with_data_nl(parent, name, mode, data).await;
            }
        }
        let fd = self
            .open_path(path, O_WRONLY | O_CREAT | O_TRUNC, mode)
            .await?;
        let written = self.write(fd, 0, data).await;
        let closed = self.close(fd).await;
        written?;
        closed
    }

    /// Creates a file whose data does not fit in the inode: chunks, inode and
    /// directory entry in one batch.
    async fn create_with_data_nl(
        &self,
        parent: Ino,
        name: &[u8],
        mode: u32,
        data: Bytes,
    ) -> Result<()> {
        check_name(name)?;
        self.dir_nl(parent).await?;
        let mut batch = WriteBatch::new();
        let ino = self.peek_ino_nl().await?;
        let c = self.inner.chunk as usize;
        let size = data.len() as u64;
        let mut index = 0u64;
        let mut rest = data;
        while !rest.is_empty() {
            let piece = rest.split_to(c.min(rest.len()));
            batch.put_bytes(
                Bytes::copy_from_slice(&keys::chunk(ino, index)),
                chunk::encode_full(&piece),
            );
            index += 1;
        }
        let inode = self
            .create_nl(parent, name, FileType::File, mode, None, size, batch)
            .await?;
        debug_assert_eq!(inode.ino, ino);
        Ok(())
    }

    /// The inode number the next create will take, so that data can be stored
    /// under it before the inode exists.
    async fn peek_ino_nl(&self) -> Result<Ino> {
        let ino = {
            let st = self.state();
            (st.next_ino < st.ino_limit).then_some(st.next_ino)
        };
        match ino {
            Some(ino) => Ok(ino),
            None => {
                // Refill the reservation, then hand the number back.
                let ino = self.alloc_ino_nl().await?;
                self.state().next_ino = ino;
                Ok(ino)
            }
        }
    }

    /// Creates a file large enough for a blob: the blob is written and made
    /// durable, then one batch adds the inode and the directory entry.
    async fn create_blob_file_nl(
        &self,
        parent: Ino,
        name: &[u8],
        mode: u32,
        data: Bytes,
    ) -> Result<()> {
        check_name(name)?;
        self.dir_nl(parent).await?;
        let ino = self.peek_ino_nl().await?;
        let blobs = self.blobs()?;
        let size = data.len() as u64;
        let created = async {
            blobs.create(ino).await?;
            blobs.write(ino, 0, data).await?;
            blobs.sync(ino).await?;
            let batch = WriteBatch::new();
            let inode = self
                .create_full_nl(parent, name, FileType::File, mode, None, true, size, batch)
                .await?;
            debug_assert_eq!(inode.ino, ino);
            Ok(())
        }
        .await;
        if created.is_err() {
            let _ = blobs.delete(ino).await;
        }
        created
    }
}

enum AfterUnlink {
    Linked,
    Orphan(Arc<OpenFile>),
    Gone { chunks: u64, size: u64 },
}

enum SourceRef<'a> {
    Bytes(&'a Bytes),
    Slice(&'a [u8]),
}

impl SourceRef<'_> {
    fn as_slice(&self) -> &[u8] {
        match self {
            SourceRef::Bytes(b) => b,
            SourceRef::Slice(s) => s,
        }
    }
}
