// JS side of slatefs-web: the few things the wasm module cannot do itself.
//
//  - runtime hooks: one timer, and a macrotask yield so a long drive of the tokio
//    runtime lets queued messages in;
//  - an object store on the Origin Private File System (OPFS). Objects are files;
//    reads and writes go through FileSystemSyncAccessHandle, which only exists in
//    dedicated workers, straight into and out of wasm memory (no copies);
//  - blobs: files under blobs/ in the same directory that are read and written
//    in place through the same cache of handles (the data of large files).
//
// Everything here runs in the worker that owns the wasm instance.

// ---------- runtime hooks ----------

let onTimer = null;
let onYield = null;
let timer = 0;
const channel = new MessageChannel();
channel.port1.onmessage = () => { if (onYield) onYield(); };

export function rt_install(timerCb, yieldCb) { onTimer = timerCb; onYield = yieldCb; }
export function rt_arm_timer(ms) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { timer = 0; onTimer(); }, Math.max(0, ms));
}
export function rt_disarm_timer() { if (timer) { clearTimeout(timer); timer = 0; } }
// A macrotask, not a microtask: message events queued meanwhile run first.
export function rt_yield() { channel.port2.postMessage(0); }
export function rt_now() { return performance.now(); }

// ---------- OPFS object store ----------

let memory = null;             // WebAssembly.Memory of the wasm instance
const stores = new Map();      // id -> Store
let nextStore = 1;
let nextSlot = 1;
let nextToken = 1;
let tmpCounter = 0;

const MAX_OPEN = 96;           // open sync access handles kept per store

class Store {
  constructor(root) {
    this.root = root;
    this.dirs = new Map();     // 'a/b' -> FileSystemDirectoryHandle
    this.open = new Map();     // path -> { slot, handle, size, mtime } (insertion order = LRU)
    this.slots = new Map();    // slot -> entry
    this.opening = new Map();  // path -> Promise<entry>
    this.meta = new Map();     // path -> { size, mtime } for files seen so far
    // path -> how many times this session replaced or deleted it. Part of the ETag, since
    // lastModified has millisecond resolution: two writes of one size in one millisecond
    // would otherwise share an ETag, and a stale conditional put would pass.
    this.gens = new Map();
    this.puts = new Map();     // token -> pending put
    this.commits = Promise.resolve();  // serialises put commits
    this.stats = { reads: 0, readBytes: 0, writes: 0, writeBytes: 0, opens: 0, deletes: 0, lists: 0 };
  }
}

const notFound = (path) => Object.assign(new Error('not found: ' + path), { code: 'NotFound' });
const exists = (path) => Object.assign(new Error('already exists: ' + path), { code: 'AlreadyExists' });
const precondition = (path) => Object.assign(new Error('precondition failed: ' + path), { code: 'Precondition' });
const isNotFound = (e) => e && (e.name === 'NotFoundError' || e.code === 'NotFound');

function split(path) {
  const i = path.lastIndexOf('/');
  return i < 0 ? ['', path] : [path.slice(0, i), path.slice(i + 1)];
}

async function dirFor(store, dirPath, create) {
  if (dirPath === '') return store.root;
  const hit = store.dirs.get(dirPath);
  if (hit) return hit;
  const [parent, name] = split(dirPath);
  const p = await dirFor(store, parent, create);
  const d = await p.getDirectoryHandle(name, { create });
  store.dirs.set(dirPath, d);
  return d;
}

function closeEntry(store, path) {
  const e = store.open.get(path);
  if (!e) return;
  store.open.delete(path);
  store.slots.delete(e.slot);
  try { if (e.dirty) e.handle.flush(); } catch (_) { /* nothing to be done */ }
  try { e.handle.close(); } catch (_) { /* already closed */ }
}

async function openEntry(store, path, create = false) {
  const pending = store.opening.get(path);
  if (pending) return pending;
  const p = (async () => {
    const [dirPath, name] = split(path);
    let fh;
    try {
      const dir = await dirFor(store, dirPath, create);
      fh = await dir.getFileHandle(name, { create });
    } catch (e) {
      if (isNotFound(e)) throw notFound(path);
      throw e;
    }
    let mtime = store.meta.get(path)?.mtime;
    if (mtime === undefined) mtime = (await fh.getFile()).lastModified;
    const handle = await fh.createSyncAccessHandle();
    const entry = { slot: nextSlot++, handle, size: handle.getSize(), mtime, path, dirty: false };
    store.open.set(path, entry);
    store.slots.set(entry.slot, entry);
    store.meta.set(path, { size: entry.size, mtime });
    store.stats.opens++;
    while (store.open.size > MAX_OPEN) closeEntry(store, store.open.keys().next().value);
    return entry;
  })();
  store.opening.set(path, p);
  try { return await p; } finally { store.opening.delete(path); }
}

export function opfs_init(mem) { memory = mem; }

export async function opfs_open(name) {
  if (!globalThis.navigator?.storage?.getDirectory) throw new Error('this browser has no Origin Private File System');
  let dir = await navigator.storage.getDirectory();
  for (const part of name.split('/').filter(Boolean)) dir = await dir.getDirectoryHandle(part, { create: true });
  const id = nextStore++;
  stores.set(id, new Store(dir));
  return id;
}

export function opfs_close(id) {
  const store = stores.get(id);
  if (!store) return;
  for (const path of [...store.open.keys()]) closeEntry(store, path);
  stores.delete(id);
}

// Returns the slot of an open handle now, or 0 when it has to be opened first
// (then await opfs_acquire_async and call again).
export function opfs_acquire(id, path) {
  const store = stores.get(id);
  const e = store.open.get(path);
  if (!e) return 0;
  store.open.delete(path); store.open.set(path, e);   // most recently used
  return e.slot;
}
export async function opfs_acquire_async(id, path) {
  return (await openEntry(stores.get(id), path)).slot;
}
export function opfs_size(id, slot) { return stores.get(id).slots.get(slot)?.size ?? -1; }
export function opfs_mtime(id, slot) { return stores.get(id).slots.get(slot)?.mtime ?? 0; }
const etagOf = (store, path, mtime, size) => `${mtime}-${size}-${store.gens.get(path) || 0}`;
// The ETag of an object, from its mtime and size and this session's generation of it.
export function opfs_etag(id, path, mtime, size) { return etagOf(stores.get(id), path, mtime, size); }

// Reads len bytes at `at` into wasm memory at ptr. Returns bytes read, -1 if the slot is gone.
export function opfs_read(id, slot, ptr, len, at) {
  const store = stores.get(id);
  const e = store.slots.get(slot);
  if (!e) return -1;
  const n = e.handle.read(new Uint8Array(memory.buffer, ptr, len), { at });
  store.stats.reads++; store.stats.readBytes += n;
  return n;
}

// ---------- blobs: files changed in place ----------

export async function opfs_acquire_create(id, path) {
  return (await openEntry(stores.get(id), path, true)).slot;
}

// Writes len bytes of wasm memory at `at`; a gap past the end is zeros.
// Returns -1 if the slot is gone.
export function opfs_write(id, slot, ptr, len, at) {
  const store = stores.get(id);
  const e = store.slots.get(slot);
  if (!e) return -1;
  const n = e.handle.write(new Uint8Array(memory.buffer, ptr, len), { at });
  if (n !== len) throw new Error(`short write: ${n} of ${len} bytes (storage quota?)`);
  e.dirty = true;
  e.size = Math.max(e.size, at + len);
  store.stats.writes++; store.stats.writeBytes += len;
  return n;
}

export function opfs_truncate(id, slot, size) {
  const e = stores.get(id).slots.get(slot);
  if (!e) return -1;
  e.handle.truncate(size);
  e.dirty = true;
  e.size = size;
  return 0;
}

export function opfs_flush(id, slot) {
  const e = stores.get(id).slots.get(slot);
  if (!e) return -1;
  e.handle.flush();
  e.dirty = false;
  return 0;
}

// The files in directory `dir` with their sizes now: [name, size, name, size, ...]
export async function opfs_blob_list(id, dir) {
  const store = stores.get(id);
  const out = [];
  let d;
  try { d = await dirFor(store, dir, false); } catch (e) { if (isNotFound(e)) return out; throw e; }
  for await (const [name, h] of d.entries()) {
    if (h.kind !== 'file') continue;
    const open = store.open.get(`${dir}/${name}`);
    out.push(name, open ? open.handle.getSize() : (await h.getFile()).size);
  }
  return out;
}

// mode: 0 overwrite, 1 create (fails if the object exists), 2 update (etag must match)
export async function opfs_put_begin(id, path, mode, etag) {
  const store = stores.get(id);
  const [dirPath, name] = split(path);
  const dir = await dirFor(store, dirPath, true);
  if (mode === 1) {
    // fail early; the binding check is in the commit
    let there = true;
    try { await dir.getFileHandle(name); } catch (e) { if (isNotFound(e)) there = false; else throw e; }
    if (there) throw exists(path);
  }
  const tmp = `.tmp-${Date.now().toString(36)}-${(tmpCounter++).toString(36)}`;
  const fh = await dir.getFileHandle(tmp, { create: true });
  const handle = await fh.createSyncAccessHandle();
  const token = nextToken++;
  store.puts.set(token, { path, dir, name, tmp, fh, handle, mode, etag, size: 0 });
  return token;
}

export function opfs_put_write(id, token, ptr, len, at) {
  const store = stores.get(id);
  const put = store.puts.get(token);
  const n = put.handle.write(new Uint8Array(memory.buffer, ptr, len), { at });
  if (n !== len) throw new Error(`short write: ${n} of ${len} bytes (storage quota?)`);
  put.size = Math.max(put.size, at + len);
  store.stats.writes++; store.stats.writeBytes += len;
}

// Makes the object durable and visible under its name. Resolves to [mtime, ETag].
// The existence / etag check and the rename run one put at a time, so of two
// conditional puts of one object exactly one wins.
export function opfs_put_commit(id, token) {
  const store = stores.get(id);
  const run = store.commits.then(() => commit(store, token));
  store.commits = run.catch(() => {});
  return run;
}

async function commit(store, token) {
  const put = store.puts.get(token);
  store.puts.delete(token);
  try {
    put.handle.flush();
    put.handle.close();
    closeEntry(store, put.path);
    let current = null;
    try { current = await (await put.dir.getFileHandle(put.name)).getFile(); } catch (e) { if (!isNotFound(e)) throw e; }
    if (put.mode === 1 && current) throw exists(put.path);
    if (put.mode === 2 && (!current || etagOf(store, put.path, current.lastModified, current.size) !== put.etag)) throw precondition(put.path);
    if (current) await put.dir.removeEntry(put.name);
    await put.fh.move(put.name);
    store.gens.set(put.path, (store.gens.get(put.path) || 0) + 1);
  } catch (e) {
    try { await put.dir.removeEntry(put.tmp); } catch (_) { /* nothing to clean */ }
    throw e;
  }
  const mtime = (await put.fh.getFile()).lastModified;
  store.meta.set(put.path, { size: put.size, mtime });
  return [mtime, etagOf(store, put.path, mtime, put.size)];
}

export async function opfs_put_abort(id, token) {
  const store = stores.get(id);
  const put = store.puts.get(token);
  if (!put) return;
  store.puts.delete(token);
  try { put.handle.close(); } catch (_) { /* closed */ }
  try { await put.dir.removeEntry(put.tmp); } catch (_) { /* gone */ }
}

export async function opfs_delete(id, path) {
  const store = stores.get(id);
  closeEntry(store, path);
  store.meta.delete(path);
  store.gens.set(path, (store.gens.get(path) || 0) + 1);
  const [dirPath, name] = split(path);
  try {
    const dir = await dirFor(store, dirPath, false);
    await dir.removeEntry(name);
    store.stats.deletes++;
  } catch (e) {
    if (!isNotFound(e)) throw e;
  }
}

// Lists every object under a directory prefix: [path, size, mtime, path, size, mtime, ...]
export async function opfs_list(id, prefix) {
  const store = stores.get(id);
  store.stats.lists++;
  const out = [];
  let dir;
  try { dir = await dirFor(store, prefix, false); } catch (e) { if (isNotFound(e)) return out; throw e; }
  const walk = async (d, base) => {
    for await (const [name, h] of d.entries()) {
      const path = base ? `${base}/${name}` : name;
      if (h.kind === 'directory') { await walk(h, path); continue; }
      if (name.startsWith('.tmp-')) continue;
      const open = store.open.get(path);
      if (open?.dirty || path.startsWith('blobs/')) {
        // a file that changes in place: its size now, never a remembered one
        out.push(path, open ? open.handle.getSize() : (await h.getFile()).size, open ? open.mtime : Date.now());
        continue;
      }
      let m = store.meta.get(path);
      if (!m) {
        try {
          const f = await h.getFile();
          m = { size: f.size, mtime: f.lastModified };
          store.meta.set(path, m);
        } catch (e) { if (isNotFound(e)) continue; throw e; }
      }
      out.push(path, m.size, m.mtime);
    }
  };
  await walk(dir, prefix);
  return out;
}

// Removes leftovers of puts that never committed (a tab closed mid-write).
export async function opfs_sweep(id) {
  const store = stores.get(id);
  let removed = 0;
  const walk = async (d) => {
    const dead = [];
    for await (const [name, h] of d.entries()) {
      if (h.kind === 'directory') await walk(h);
      else if (name.startsWith('.tmp-')) dead.push(name);
    }
    for (const name of dead) { try { await d.removeEntry(name); removed++; } catch (_) { /* in use */ } }
  };
  await walk(store.root);
  return removed;
}

export function opfs_stats(id) {
  const store = stores.get(id);
  return store ? { ...store.stats, openHandles: store.open.size } : null;
}

// Deletes a whole store directory (the database must be closed).
export async function opfs_destroy(name) {
  const parts = name.split('/').filter(Boolean);
  let dir = await navigator.storage.getDirectory();
  for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part, { create: true });
  try { await dir.removeEntry(parts[parts.length - 1], { recursive: true }); } catch (e) { if (!isNotFound(e)) throw e; }
}
