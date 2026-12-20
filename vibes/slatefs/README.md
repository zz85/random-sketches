# SlateFS

[SlateDB](https://slatedb.io) is an LSM tree that keeps its data in an object store. This experiment
does two things with it:

1. **SlateDB as a WebAssembly web application.** SlateDB 0.18.1, compiled to `wasm32-unknown-unknown`,
   runs in a dedicated worker. Its object store is the browser's Origin Private File System (OPFS),
   so a database survives reloads; an in-memory store is the other choice.
2. **A file system on top of it.** `slatefs` is a POSIX-like file system whose every inode, directory
   entry and data chunk is a key in that database: directories, hard links, symlinks, sparse files,
   rename that replaces, unlink of open files, `fsync`.

The page has a file explorer, a shell, a view of the database (LSM shape, object store, every key
decoded, metrics) and benchmarks against plain OPFS files.

```
python3 -m http.server              # any static server, from vibes/slatefs/, then open /
node smoke.js                       # headless Chromium on a real OPFS: 9 tests of the client, 13 of the page
node smoke.js --bench               # the same, then the benchmarks below
cd rust && cargo test -p slatefs    # the file system natively: 14 tests, two of them model-based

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
  checked and renamed one at a time.
- **A block cache** (`slatefs/src/cache.rs`): SlateDB's own caches need threads and `Instant`.

Memtable flushes, compaction and garbage collection all run in the worker (the `compactionAndGc`
test waits for a sorted run and for the replaced SSTs to be deleted).

## Part 2: the file system

| key | value |
|---|---|
| `s` | superblock: chunk size, inode numbers reserved, counters |
| `i` ino | inode: type, mode, links, size, times; a file of at most 4 KiB is stored here whole |
| `d` parent-ino name | child ino and type |
| `c` ino chunk-index | file data, 64 KiB per chunk; a missing chunk is a hole |
| `g` ino first-chunk | a chunk range being deleted (finished at the next mount after a crash) |
| `o` ino | an inode unlinked while open |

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
- **Caches that cannot go stale.** One process writes the volume, so cached inodes and directory
  entries (also negative ones) are always right.
- **Range scans and read-ahead.** A read across chunks is one scan; a sequential reader's window
  doubles up to 32 chunks.

Durability is that of a file system without `fsync`: a write is safe once SlateDB's WAL flush has
run (every 100 ms); `fsync` and `sync` wait for it. The `killedWorker` test terminates the worker
without closing and finds everything written a moment earlier.

## Numbers

Headless Chromium 131 on an aarch64 Linux server, object store in OPFS, measured inside the worker
(`node smoke.js --bench`). Plain OPFS means one OPFS file per file through sync access handles.

| | SlateFS | plain OPFS |
|---|---|---|
| create 1 KiB files | 30,400 /s | 1,040 /s |
| stat | 62,800 /s | 10,600 /s |
| read 1 KiB files | 91,400 /s | 2,080 /s |
| list directories (entries) | 137,000 /s | 16,400 /s |
| delete | 64,900 /s | 3,780 /s |
| create 16 KiB files | 7,050 /s (110 MiB/s) | 1,200 /s (19 MiB/s) |
| write 64 MiB sequentially | 234 MiB/s | 2,430 MiB/s |
| read 64 MiB sequentially | 1,280 MiB/s | 3,900 MiB/s |
| read 4 KiB at random offsets | 19,100 /s | 196,000 /s |
| write 4 KiB at random offsets | 48,900 /s | 49,100 /s |
| SlateDB alone: put / get / scan | 58,500 / 48,100 / 145,000 per second | |

Many small files is where an LSM tree wins: a file is a few keys in a batch, where OPFS creates a
file and an access handle. One large file is where it loses: every byte passes through the WAL, an
L0 SST and compaction, with a checksum each time, on one thread. Chunk sizes of 16, 32 and 256 KiB
were tried (`benchLargeFile16k` and friends); 64 KiB was the best all-round.

## Limits

- One writer per volume: a second tab gets `EBUSY`. SlateDB would fence it anyway.
- Tested in Chromium 131 only. It needs OPFS sync access handles and `FileSystemFileHandle.move`.
- One thread. Compaction shares it with reads and writes, in 12 ms slices. wasm memory grows to a
  few hundred MiB under load and is never returned (32-bit wasm: 4 GiB at most).
- No permission checks, access times, extended attributes, file locks or mmap.
- Deleting a file writes a tombstone per chunk it could have, so a huge sparse file is slow to remove.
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
- a compaction filter that drops a deleted file's chunks, in place of tombstones.
