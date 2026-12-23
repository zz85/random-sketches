# SlateFS

[SlateDB](https://slatedb.io) is an LSM tree that keeps its data in an object store. This experiment
does two things with it:

1. **SlateDB as a WebAssembly web application.** SlateDB 0.18.1, compiled to `wasm32-unknown-unknown`,
   runs in a dedicated worker. Its object store is the browser's Origin Private File System (OPFS),
   so a database survives reloads; an in-memory store is the other choice.
2. **A file system on top of it.** `slatefs` is a POSIX-like file system whose every inode, directory
   entry and data chunk is a key in that database: directories, hard links, symlinks, sparse files,
   rename that replaces, unlink of open files, `fsync`. Files of 1 MiB or more keep their data in a
   plain OPFS file beside the database (a blob), and only their inode in SlateDB.

The page has a file explorer, a shell, a view of the database (LSM shape, object store, every key
decoded, metrics) and benchmarks against plain OPFS files.

```
python3 -m http.server              # any static server, from vibes/slatefs/, then open /
node smoke.js                       # headless Chromium on a real OPFS: 13 tests of the client, 14 of the page
node smoke.js --bench               # the same, then the benchmarks below
cd rust && cargo test -p slatefs    # the file system natively: 24 tests, six of them against a model

cd rust && ./build.sh               # rebuild pkg/ (needs the wasm32-unknown-unknown target and wasm-bindgen-cli 0.2.130)
```

`pkg/` holds the built module, so the page runs without a Rust toolchain.

## Layers

```
page            app.js, shell.js            explorer, shell, key browser, benchmarks
client          slatefs.js                  SlateFS class; requests of one event-loop turn share a message
----------------------------------------------------------------------- postMessage
worker          worker.js, bench.js         one worker = one open volume; a Web Lock keeps it to one tab
wasm            rust/slatefs-web            exports, tokio driver, clock, OPFS object store
                rust/slatefs                the file system (plain async Rust, also builds natively)
                SlateDB 0.18.1 (patched)    memtable, WAL, SSTs, compaction, garbage collection
object store    OPFS sync access handles    each SST / WAL / manifest object is one file
```

```js
import { SlateFS } from './slatefs.js';
const fs = await SlateFS.open({ backend: 'opfs', name: 'my-volume' });   // or backend: 'memory'
await fs.mkdir('/notes', { recursive: true });
await fs.writeFile('/notes/hello.txt', 'hello');
const f = await fs.open('/notes/log', 'a');
await f.write(0, 'a line\n'); await f.sync(); await f.close();
console.log(await fs.readFile('/notes/hello.txt', 'utf8'), await fs.readdir('/notes'));
await fs.kvPut('x:answer', '42');                                         // the database underneath
await fs.close();
```

## Part 1: SlateDB in the browser

SlateDB has no wasm support (upstream issue #179 is a placeholder). What it took:

- **A 183-line patch** (`rust/patches/wasm32.patch`, applied by `rust/vendor.sh` to the crates from
  crates.io): drop tokio's `signal` feature (it needs mio), give the default clock a wasm32 variant,
  use `web-time` for one `Instant`, stub two local-file helpers, and drop `test-util` from the
  `fail-parallel` dependency, whose paused clock reads `std::time::Instant` when a runtime is built.
  With `--cfg tokio_unstable` the rest compiles as is, file-backed modules included (they are never
  called).
- **A tokio runtime that never blocks** (`rt.rs`). SlateDB spawns background tasks on a tokio
  `Handle`. A browser thread cannot park, so `drive()` runs the current-thread runtime until tokio's
  own `on_thread_park` hook says nothing is runnable, then returns to JS. Every source of new work
  calls `drive()`: an exported call, the timer, a settled promise. A drive that is still busy after
  12 ms stops and continues after a macrotask, so queued messages get a turn during a compaction.
- **A clock** (`clock.rs`): wall time from `Date`, and all sleeps in one ordered map behind a single
  `setTimeout`. An idle volume does no I/O at all (the `idle` test measures it).
- **An object store on OPFS** (`opfs.rs`, `js/glue.js`). Reads go through cached
  `FileSystemSyncAccessHandle`s straight into wasm memory: a range read of an open SST is one
  synchronous call. A put writes a temporary file, flushes it and renames it, so an object is
  complete or absent after a crash; conditional puts (create-if-absent, compare-and-swap) are
  checked and renamed one at a time. An ETag is the object's mtime, its size and how many times
  this session replaced it: `lastModified` has millisecond resolution, and two writes of one size
  in one millisecond used to share an ETag, so a stale compare-and-swap could pass (`etagRace`).
- **A block cache** (`slatefs/src/cache.rs`): SlateDB's own caches need threads and `Instant`.

Memtable flushes, compaction and garbage collection all run in the worker (the `compactionAndGc`
test waits for a sorted run and for the replaced SSTs to be deleted).

## Part 2: the file system

| key | value |
|---|---|
| `s` | superblock: chunk size, inode numbers reserved, counters |
| `i` ino | inode: type, mode, links, size, times; a file of at most 4 KiB is stored here whole; a flag says the data is in a blob |
| `d` parent-ino name | child ino and type |
| `c` ino chunk-index | file data, 64 KiB per chunk; a missing chunk is a hole |
| `g` ino first-chunk | a chunk range being deleted (finished at the next mount after a crash) |
| `o` ino | an inode unlinked while open |
| `n`, `n` piece | a snapshot of the name index, written at unmount: its header and its 512 KiB pieces |

Integers are big-endian, so a file's chunks and a directory's entries are each one key range.

What makes it fast:

- **One batch per operation.** Create, unlink, rename and the rest are each one atomic `WriteBatch`,
  acknowledged from the memtable. A new small file is one batch of three puts.
- **Writes never read.** A write that covers part of a stored chunk is stored as a patch, a SlateDB
  merge operand, and `ChunkMerge` folds patches into the chunk when SlateDB reads or compacts it
  (`chunk.rs`; the operator is associative, which a property test checks). A 4 KiB overwrite costs
  4 KiB, not a 64 KiB read and rewrite. This took random 4 KiB writes from 345 to 48,000 per second.
- **Write buffering.** Writes collect in per-file chunk buffers and go to the database as one batch
  when 4 MiB are buffered, on `fsync`, on close, or within a quarter second.
- **The namespace in memory.** Every directory entry is also held in a flat arena (next section),
  so resolving a path, listing a directory and finding that a name is free read no key.
- **Caches that cannot go stale.** One process writes the volume, so cached inodes are always right.
- **Range scans and read-ahead.** A read across chunks is one scan; a sequential reader's window
  doubles up to 32 chunks.

### The name index

SlateDB stays the source of truth for the namespace (the `d` keys). `index.rs` keeps a copy of all
of them in memory, loaded after a mount and changed with every create, unlink and rename:

- **Nodes in one array, linked by position.** A node is one directory entry, 32 bytes: inode
  number, `parent`, `first_child`, the `next` and `prev` entry of the same directory, and where its
  name is. Links are `u32` positions, not pointers. `prev` makes removing an entry O(1).
- **Names in one buffer**, back to back; the bytes of removed and renamed entries are reclaimed
  when they make up half of it.
- **A hash table of positions** answers `(directory, name)`. It stores no keys: a candidate is
  checked against its node and the name buffer.

A node is an entry, not an inode, so a file with two hard links has two nodes; attributes (size,
times, mode) stay in the inode, in SlateDB, behind the inode cache. What the index answers alone:
does this name exist, what is in this directory, is it empty, and which entries have a name like
this (`fs.search('*.rs')`, `locate` in the shell: a scan of the name buffer, a glob or a substring).

Loading it does not hold up a mount:

- **It loads in the background.** Until it is ready, lookups go to the database as they do without
  an index, and every change to an entry is also logged. When the load is done the index is built
  from what was loaded and the log; for a name in the log, the log is what holds, since the load may
  or may not have seen that change. `fs.indexReady()` waits for it, and `search` does so itself.
- **It loads from a snapshot when it can.** A clean unmount stores the entries in the database
  (`n` keys, 2.8 MiB for 101,000 entries). The next mount marks the snapshot as used before
  anything else, then loads it: 23 ms, against 286 ms for a scan of the `d` keys. After an unclean
  shutdown, or a mount that did not use the index, there is no valid snapshot and the scan runs.

It costs memory that grows with the number of entries: 4.8 MiB for 101,000, about 48 bytes each.
So it is kept only up to `nameIndexMax` entries (1,000,000, about 48 MiB). A volume with more is
mounted without it, and an index that grows past the limit is dropped on the spot; lookups then go
through the bounded cache and the database, and `search` is refused. It comes back at the first
mount after the volume has shrunk below the limit.
`nameIndex: false` turns it off; lookups then go through an LRU cache and the database as before.
One test runs random namespace operations on two volumes, one each way, and requires the same
outcome of every call; another changes a 6,000-entry tree while its index loads and compares the
index with the database.

### Large files: blobs

SlateDB earns its keep on small values, which it packs into a few objects. A large file gains
nothing from that and pays for it: every byte goes through the WAL, an L0 SST and compaction. So a
file that reaches `blobMin` (1 MiB) moves out of the database into one mutable file, `blobs/<ino>`
in the same OPFS directory, read and written in place (`blob.rs`, `OpfsBlobs`). The three tiers:

| file size | where the data is | why |
|---|---|---|
| up to 4 KiB | in the inode | one key, one read |
| up to 1 MiB | 64 KiB chunks in SlateDB | creating an OPFS file costs about a millisecond; a batch of keys does not |
| 1 MiB and more | a blob file | OPFS speed, no write amplification, nothing in wasm memory |

- A file moves to a blob when it grows past the threshold (its chunks and buffered writes are copied
  over, then one batch switches the inode and queues the chunks for deletion), and back into its
  inode when it is truncated to nothing. In between it stays a blob, whatever its size.
- Order keeps it consistent: the blob is flushed before an inode that covers the new bytes is
  stored. After an unclean shutdown, mount deletes blobs no inode owns and cuts blobs that are
  longer than their inode says (appended data whose size never reached the database).
- It is not atomic with the metadata the way chunks are: an overwrite of old data that a crash
  interrupts can be half done, as on any ordinary file system.

Durability is that of a file system without `fsync`: a write is safe once SlateDB's WAL flush has
run (every 100 ms); `fsync` and `sync` wait for it. The `killedWorker` test terminates the worker
without closing and finds everything written a moment earlier.

## Numbers

Headless Chromium 131 on an aarch64 Linux server, object store in OPFS, measured inside the worker
(`node smoke.js --bench`). Plain OPFS means one OPFS file per file through sync access handles.
Every number is from a warm OS page cache: no run dropped it, so reads from OPFS are best cases.

| | SlateFS | plain OPFS |
|---|---|---|
| create 1 KiB files | 43,600 /s | 1,040 /s |
| stat | 62,800 /s | 10,600 /s |
| read 1 KiB files | 90,100 /s | 2,080 /s |
| list directories (entries) | 211,000 /s | 16,400 /s |
| delete | 91,200 /s | 3,780 /s |
| create 16 KiB files | 7,510 /s (117 MiB/s) | 1,200 /s (19 MiB/s) |
| SlateDB alone: put / get / scan | 58,500 / 48,100 / 145,000 per second | |

The name index, on a tree of 100,000 files in 1,000 folders, opened afresh each way (`benchTree`):

| | index on | index off |
|---|---|---|
| open the volume | 173 ms | 169 ms |
| index ready, from the snapshot / by a scan | 173 ms / 451 ms after the open began | |
| look up names that do not exist | 28,100 /s | 15,500 /s |
| stat files, first time | 17,800 /s | 12,700 /s |
| stat the same files again | 31,200 /s | 30,800 /s |
| list every folder, with stats (entries) | 49,300 /s | 38,700 /s |
| create 5,000 files in a new folder | 55,500 /s | 28,200 /s |
| find `f1234*.dat` among all names | 12 ms | 2,720 ms (a walk of the tree) |

In the 5,000-file run above, the index is what took creates from 34,600 to 43,600 a second, deletes
from 66,900 to 91,200 and listing from 151,000 to 211,000. A create no longer asks the database
whether the name is taken, and a listing no longer scans.

What it does not help: `stat` of a cached file is unchanged, since the entry was already cached and
the time goes into the call itself. A `stat` of a file whose inode is not cached still reads the
inode from the database, which is why the first pass over 20,000 files gains 1.4 times and not
more, and why listing with stats gains only 1.3 times (100,000 inodes against a cache of 16,384).

One 64 MiB file, as a blob (the default), in the database (`blobMin: 0`), and on plain OPFS:

| | blob | in the database | plain OPFS |
|---|---|---|---|
| write sequentially, 1 MiB at a time | 1,590 MiB/s | 246 MiB/s | 2,580 MiB/s |
| read sequentially, 1 MiB at a time | 1,340 MiB/s | 1,540 MiB/s | 4,710 MiB/s |
| read 4 KiB at random offsets | 33,700 /s | 21,500 /s | 213,000 /s |
| write 4 KiB at random offsets | 22,400 /s | 50,500 /s | 48,100 /s |
| wasm memory afterwards | 4 MiB | 214 MiB | |

Where the threshold belongs (`benchThreshold`: the same files forced into blobs and into chunks):

| file size | create and sync, blob / chunks | read, blob / chunks |
|---|---|---|
| 64 KiB | 28 / 175 MiB/s | 99 / 706 MiB/s |
| 256 KiB | 109 / 181 MiB/s | 327 / 935 MiB/s |
| 1 MiB | 405 / 189 MiB/s | 1,450 / 805 MiB/s |
| 4 MiB | 761 / 231 MiB/s | 1,930 / 892 MiB/s |

Many small files is where an LSM tree wins: a file is a few keys in a batch, where OPFS creates a
file and an access handle. One large file is where it loses, which is what the blob tier is for:
the crossover sits between 256 KiB and 1 MiB.

What blobs did not fix, and why:

- Sequential reads cost about 0.55 ms per MiB in both forms, whatever the read size (64 KiB to
  4 MiB pieces were tried). That points at what both paths share, copying each read out of wasm
  memory into a new buffer, and not at SlateDB; it was not profiled further.
- Random 4 KiB writes are slower in a blob (22,400 /s against 50,500). A blob write goes to OPFS at
  once, about 20 µs; a chunk write is buffered and stored later as one batch of patches. The cost
  of the database path comes afterwards, as compaction.
- Every call costs 20 to 25 µs in the worker (a promise, a task, a turn of the runtime), which is
  what separates 33,700 random reads a second from plain OPFS's 213,000.
- Overwriting a blob that already has its size is faster than the first write: 3,560 MiB/s in
  1 MiB pieces. The 1,590 MiB/s above includes growing the file and moving it out of the database.

For chunks, sizes of 16, 32 and 256 KiB were tried (`benchLargeFile16k` and friends); 64 KiB was
the best all-round.

## Limits

- One writer per volume: a second tab gets `EBUSY`. SlateDB would fence it anyway.
- Tested in Chromium 131 only. It needs OPFS sync access handles and `FileSystemFileHandle.move`.
- One thread. Compaction shares it with reads and writes, in 12 ms slices. wasm memory grows to a
  few hundred MiB under load and is never returned (32-bit wasm: 4 GiB at most).
- The name index holds every entry in memory: 4.8 MiB per 100,000 entries here. After an unclean
  shutdown it is rebuilt by a scan (0.29 s per 100,000, in the background). Search reads every
  name (12 ms per 100,000); there is no trigram index.
- Read-ahead state belongs to the open file, not to a handle, so two handles reading one file
  sequentially at once reset each other's window and get no read-ahead.
- `close` waits for an in-flight compaction (seen once at 840 ms against 70-85 ms otherwise).
- No permission checks, access times, extended attributes, file locks or mmap.
- Blobs need a store that overwrites in place: OPFS here. They do not fit S3. A memory volume has
  no blob tier. SlateDB checkpoints and clones do not cover blob data.
- Deleting a chunked file writes a tombstone per chunk it could have.
- Garbage collection runs every minute and leaves SSTs younger than 5 minutes (WAL files: 1 minute)
  alone, so storage use trails deletions by several minutes.
- No service worker yet; the page needs its server.

## Where this could go

The `slatefs` crate is plain async Rust over `slatedb::Db` with an inode-level interface (`lookup`,
`create`, `read`, `write`, `rename`, ... by inode number and handle), the shape a VFS layer wants.
It builds and passes its tests natively. Next steps toward a unikernel or WASI guest using it:

- an object store over HTTP (S3 and friends from `fetch`), so the same volume opens anywhere;
- a synchronous front end (SharedArrayBuffer and `Atomics.wait` from a second worker) for callers
  that cannot await;
- file data in immutable segments with pointers in SlateDB, the form of the blob tier that works on
  S3 and cannot be torn: designed in [DESIGN-segments.md](DESIGN-segments.md), not built;
- inode attributes in the arena too (or a larger inode cache), so that `stat` and listings of a
  large tree read nothing either;
- a compaction filter that drops a deleted file's chunks, in place of tombstones.
