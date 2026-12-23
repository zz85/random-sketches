# Design: file data in immutable segments

Status: proposed. Nothing here is built or measured; sizes and costs are estimates.

## Why

SlateFS keeps file data in two places today:

- **Chunks in SlateDB** (64 KiB values) for files under 1 MiB. Every byte passes through SlateDB's
  WAL, an L0 SST and compaction: a 64 MiB file written into the database ran at 246 MiB/s, and
  held 214 MiB of wasm memory afterwards.
- **Mutable blob files** for files of 1 MiB or more, overwritten in place. That brought the same
  write to 1,590 MiB/s, but it needs a store that can overwrite part of an object. OPFS can; S3
  cannot. And a crash during an overwrite can leave a blob half old, half new.

The unikernel and server use cases need S3. This design keeps large data out of SlateDB as the
blobs do, but in a form S3 can hold and that cannot be torn: data goes into large **immutable
segment** objects, and SlateDB holds small pointers to it. It is the layout ZeroFS uses (32 KiB
extents packed into segment objects of up to 256 MiB, with an LSM tree of metadata and one 32-byte
pointer per extent).

Goals:

- Works on any object store with put, ranged get, list and delete: S3, OPFS, local disk.
- No torn writes: a pointer is only ever written to a segment that is complete.
- Partial writes stay blind (no read before a write), as they are today.
- Large sequential writes close to the store's throughput.

Not goals for a first version: SlateDB checkpoints and clones that include file data (see Open
questions), compression, encryption, more than one writer.

## Keys

The keys of today stay (`s`, `i`, `d`, `c`, `g`, `o`, `n`). Three are added:

| key | value | purpose |
|---|---|---|
| `e` ino, extent index (8 + 8 bytes, big-endian) | segment id, offset, length, CRC32 (about 24 bytes) | where a 64 KiB extent of a file lives |
| `S` segment id | state (open, sealed, dead), size, creation time | lets mount and the collector find every segment, including ones a crash left without pointers |
| `L` segment id | live bytes, as a counter merge operand | tells the collector which segments are mostly garbage |

An extent covers the same bytes as the chunk of the same index: extent *n* is bytes
`[n * 64 KiB, (n + 1) * 64 KiB)` of the file. Segment ids are a counter in the superblock,
allocated in batches as inode numbers are, so they never repeat.

A segment object is named `segments/<id as 16 hex digits>`. It holds extents back to back,
followed by a footer that lists each extent's inode, index, offset, length and CRC, so a segment can
be checked, or its pointers rebuilt, without the database.

## The rule that keeps it simple

**A chunk key, when present, overrides the extent pointer of the same index.**

- **Partial writes stay blind.** A 4 KiB write is still a merge operand on the `c` key. When no full
  chunk lies under it, SlateDB returns a patch (a chunk value tagged `PATCH`), and the reader
  applies that patch to the extent's bytes instead of to zeros. `ChunkMerge` never needs to read a
  segment, and it stays associative.
- **Recent and small writes stay in SlateDB**, durable through its WAL, exactly as now.
- **Moving data into a segment** is one batch: write the `e` pointer, delete the `c` key, update
  the `L` counter.

## Write path

1. Writes are buffered per file, as today.
2. At flush, whole 64 KiB extents (and the tail of a file being written front to back) go to the
   file system's open segment buffer. Partial extents go to SlateDB as patches.
3. The open segment is uploaded when it reaches its target size (64 MiB) or on `fsync`. Several
   segments may upload at once (see Membrain finding 5 below): a large sequential write fills one
   segment while the previous ones upload.
4. Only after an upload succeeds does one batch commit the `e` pointers, the inode's new size and
   the `L` counters, and mark the segment `sealed`.

Because of that order, a crash can leave a segment with no pointers, but never a pointer to a
segment that is missing or incomplete. Segments are written create-only (`PutMode::Create`), so a
retry after a lost reply cannot overwrite another segment.

`fsync` waits for the open segment's upload and then for SlateDB's flush. On S3 that is one PUT of
tens of milliseconds; on OPFS a flush of one file.

## Packer

A background task moves data from chunks into segments: chunks that have not changed for a while,
or all of a file's chunks once they pass a size. For each chunk it resolves the value, including
any patches, appends it to the open segment, uploads, then writes the pointer and deletes the chunk
in one batch.

It holds the file's buffer lock from its read of the chunk to its commit, so a write cannot land in
between. If the file was truncated or deleted meanwhile, the commit finds no inode or a shorter
size and drops the extent (its bytes are counted as dead in the segment).

## Read path

1. One range scan over `c` and one over `e` for the requested range of the file.
2. For each extent index: the chunk if there is one (a full chunk, or a patch applied onto the
   extent's bytes), else the extent, else zeros (a hole).
3. Neighbouring pointers into the same segment become one ranged get, so a file written
   sequentially reads back in a few requests.
4. Each extent read is checked against its CRC.

A **segment range cache** sits in front of the object store, keyed by (segment id, offset). Segment
ids never repeat, so its entries are valid across mounts and need no invalidation. On OPFS it can
stay small, since a read is one call on a cached handle; on S3 it needs a disk tier (finding 6).

Read-ahead keeps per-handle state (finding 7): two readers of one file must neither share a window
nor fetch the same range twice.

## Garbage collection

- Replacing or deleting a pointer lowers that segment's `L` counter in the same batch.
- A sealed segment below 50% live is **repacked**: its live extents are copied into the open
  segment, and each pointer is swapped only if it still points at the old segment, checked under
  the file's lock. Once its `L` reaches zero it is marked `dead`.
- A dead segment is deleted after a grace period (the longest read, plus a margin), so reads that
  began before a swap can finish.
- **At mount after an unclean shutdown**, segments still `open`, or `sealed` with no live bytes, are
  deleted, as `g` keys finish interrupted deletes today. A segment in the store with no `S` key
  (its upload finished, its commit did not) is deleted too.
- Deleting a large file walks its `e` range through the existing `g` mechanism, lowering `L` as it
  goes.

The collector and the packer are where bugs will hide, so both need the crash tests described under
Testing before they are trusted.

## How it relates to what exists

| Tier | Today | With segments |
|---|---|---|
| Small files (up to 4 KiB) | in the inode | unchanged |
| Chunks in SlateDB | all file data under 1 MiB | the hot tier: recent and partial writes |
| Mutable blobs | files of 1 MiB or more, OPFS only | optional on OPFS as a fast path, or retired |
| Segments | none | everything else, on any store |

## Applying the Membrain findings

The Membrain experiments of Dec 19-21 (`~/MembrainDev/investigations/2026-12-21-slatedb-on-membrain-and-slatefs.md`)
ran SlateDB and a SlateDB-backed DuckDB file system on Membrain. What carries over:

| Finding | What it means here |
|---|---|
| 2. SlateDB's garbage collector needs a correct conditional put (replace if the ETag matches) | Applied to the OPFS store now: its ETags were `mtime-size`, and two writes of one size in one millisecond shared an ETag, so a stale conditional put passed (a test reproduced it 20 times in 27 rounds). ETags now include a per-session generation of each object. Segments themselves only need create-only puts. |
| 4. A store that fetches a whole 4 MiB chunk for any ranged read caps small reads | Segment reads must be ranged gets of the extents wanted. On a store that reads whole chunks, the extent size and the segment cache must be chosen together, or a 4 KiB read costs 4 MiB. |
| 5. Uploading a large file as parallel 16 MiB pieces: 512 MiB in 0.53 s instead of 2.1 s | Several segments upload at once. A 64 MiB segment is itself a multipart upload of 16 MiB parts where the store supports it. |
| 6. SlateDB on a remote store needs a local cache (gets 20-30 times faster with one) | On S3, both SlateDB's block cache and the segment range cache need a disk tier. In the browser OPFS is local, so the in-memory caches suffice. |
| 7 (cache ids). Cache ids stable across reopens avoid re-reading SSTs | Segment ids never repeat, so the segment cache keys are stable by construction. |
| 7 (read-ahead overlap). Four readers of one file fetched about 15% more than the file | Read-ahead state per handle, not per file. SlateFS today keeps it per file, so interleaved readers of one file reset each other's window to nothing; fixing that is a separate small change. |
| 8. The last close should not wait on SlateDB | SlateFS's close waits for an in-flight compaction (one close took 840 ms). With segments it would also wait for an upload; `fsync` should, `close` need not. |
| 12. Rerun cache tests with the page cache dropped | Every SlateFS number so far is from a warm OS page cache. Benchmarks of this design should include a cold run. |

Findings 1 and 3 (DuckDB's remote-path check, the client's request signer) are about Membrain's
client and DuckDB, and do not apply here.

## Testing

- **Model tests**, as today: random writes, truncates and remounts against a `Vec<u8>`, now with
  the packer and the collector running during them.
- **Crash injection at every await point** of the write path, the packer and the collector, as
  ZeroFS does: a fault-injecting object store and clock, a seed per schedule, and after each crash
  a check of every file against the model and of every segment's `L` against its live pointers.
- **A fake store that fetches whole chunks** for ranged gets, to measure read amplification
  (finding 4).

## Open questions

- **Checkpoints and clones.** SlateDB's checkpoints keep old SSTs, so a checkpoint of the database
  would hold pointers to segments the collector may have deleted. Either the collector keeps every
  segment a live checkpoint references, or checkpoints are out of scope. The first is the hardest
  part of this design.
- **Write amplification.** Partial writes are written twice, once as a patch and once by the
  packer. Full sequential writes are written once. How long to wait before packing is a tuning
  question.
- **Many `fsync`s make many small segments**, which repacking must clean up. A floor on segment
  size, with small `fsync`s staying in SlateDB, may be better.
- **One writer.** Segment ids and `L` counters assume one writer per volume, as SlateDB does.

## Order of work

1. The segment store, `e` pointers and the two-source read path, with segments written directly at
   flush, and the fault-injecting store for tests.
2. The packer.
3. `L` counters, repacking, the grace period and the sweep at mount.
4. Crash-injection tests over all of it, then benchmarks on OPFS and on S3, warm and cold.

Several times the size of the blob tier, with step 3 the largest part.
