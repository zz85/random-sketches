// SlateFS client: a file system (and the SlateDB key-value store under it) that
// lives in a worker. Usable from a page or from another worker.
//
//   import { SlateFS } from './slatefs.js';
//   const fs = await SlateFS.open({ backend: 'opfs', name: 'my-volume' });
//   await fs.mkdir('/notes', { recursive: true });
//   await fs.writeFile('/notes/hello.txt', 'hello');
//   console.log(await fs.readFile('/notes/hello.txt', 'utf8'));
//
// Requests made in the same turn of the event loop travel in one message, so
// `await Promise.all(names.map((n) => fs.stat(n)))` costs one round trip.

export const O_RDONLY = 0, O_WRONLY = 1, O_RDWR = 2, O_CREAT = 0o100, O_EXCL = 0o200, O_TRUNC = 0o1000, O_APPEND = 0o2000;

const FLAGS = {
  r: O_RDONLY, 'r+': O_RDWR,
  w: O_WRONLY | O_CREAT | O_TRUNC, 'w+': O_RDWR | O_CREAT | O_TRUNC,
  wx: O_WRONLY | O_CREAT | O_EXCL, 'wx+': O_RDWR | O_CREAT | O_EXCL,
  a: O_WRONLY | O_CREAT | O_APPEND, 'a+': O_RDWR | O_CREAT | O_APPEND,
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const bytesOf = (data) => {
  if (typeof data === 'string') return encoder.encode(data);
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  throw new TypeError('data must be a string, an ArrayBuffer or a typed array');
};

export class FsError extends Error {
  constructor({ code, message }) { super(message); this.name = 'FsError'; this.code = code; }
}

class Channel {
  constructor(url) {
    this.worker = new Worker(url, { type: 'module' });
    this.pending = new Map();
    this.nextId = 1;
    this.queue = [];
    this.onprogress = null;
    this.worker.onmessage = (ev) => {
      if (!Array.isArray(ev.data)) { if (ev.data?.progress && this.onprogress) this.onprogress(ev.data.progress); return; }
      for (const [id, ok, value] of ev.data) {
        const p = this.pending.get(id);
        if (!p) continue;
        this.pending.delete(id);
        if (ok) p.resolve(value); else p.reject(new FsError(value));
      }
    };
    this.worker.onerror = (ev) => {
      const error = new FsError({ code: 'EIO', message: 'worker failed: ' + (ev.message || 'unknown error') });
      for (const p of this.pending.values()) p.reject(error);
      this.pending.clear();
    };
  }

  call(op, ...args) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      if (this.queue.push([id, op, args]) === 1) queueMicrotask(() => { const q = this.queue; this.queue = []; this.worker.postMessage(q); });
    });
  }
}

export class FileHandle {
  constructor(fs, fd) { this.fs = fs; this.fd = fd; }
  /** Up to `length` bytes at `offset`; shorter only at the end of the file. */
  read(offset, length) { return this.fs.ch.call('read', this.fd, offset, length); }
  /** Writes at `offset`; a handle opened for appending writes at the end. Resolves to the byte count. */
  write(offset, data) { return this.fs.ch.call('write', this.fd, offset, bytesOf(data)); }
  truncate(size = 0) { return this.fs.ch.call('ftruncate', this.fd, size); }
  /** Waits until this file's data is in the object store. */
  sync() { return this.fs.ch.call('fsync', this.fd); }
  async stat() { return JSON.parse(await this.fs.ch.call('fstat', this.fd)); }
  close() { return this.fs.ch.call('close_file', this.fd); }
}

export class SlateFS {
  /**
   * Opens a volume. config: { backend: 'opfs' | 'memory', name, chunkSize, inlineMax,
   * writeBuffer, cacheBytes, flushIntervalMs, l0SstBytes, blobMin, nameIndex, nameIndexMax,
   * indexSnapshot, workerUrl }. The name index is kept only while the volume has at most
   * nameIndexMax entries (1,000,000 unless set).
   * Rejects with code EBUSY when another tab has the same OPFS volume open.
   */
  static async open(config = {}) {
    const { workerUrl = new URL('./worker.js', import.meta.url), ...rest } = config;
    const ch = new Channel(workerUrl);
    try {
      const info = await ch.call('open', { backend: 'opfs', ...rest });
      return new SlateFS(ch, info);
    } catch (e) {
      ch.worker.terminate();
      throw e;
    }
  }

  /** Deletes an OPFS volume that is not open. */
  static async destroy(name, workerUrl = new URL('./worker.js', import.meta.url)) {
    const ch = new Channel(workerUrl);
    try { await ch.call('destroy', name); } finally { ch.worker.terminate(); }
  }

  constructor(ch, info) { this.ch = ch; this.backend = info.backend; this.name = info.name; }

  // ---- files and directories
  async stat(path) { return JSON.parse(await this.ch.call('stat', path, true)); }
  async lstat(path) { return JSON.parse(await this.ch.call('stat', path, false)); }
  async exists(path) {
    try { await this.lstat(path); return true; } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return false; throw e; }
  }
  /** Entries with their stats: [{ name, kind: 'file' | 'dir' | 'symlink', size, mtimeMs, mode, ino, ... }] */
  async readdir(path) { return JSON.parse(await this.ch.call('readdir', path)); }
  mkdir(path, { recursive = false, mode = 0o755 } = {}) { return this.ch.call('mkdir', path, recursive, mode); }
  /** The whole file: a Uint8Array, or a string with encoding 'utf8'. */
  async readFile(path, encoding) {
    const data = await this.ch.call('read_file', path);
    return encoding ? decoder.decode(data) : data;
  }
  /** Creates or replaces a file. */
  writeFile(path, data, { mode = 0o644 } = {}) { return this.ch.call('write_file', path, bytesOf(data), mode); }
  async appendFile(path, data) {
    const f = await this.open(path, 'a');
    try { await f.write(0, data); } finally { await f.close(); }
  }
  unlink(path) { return this.ch.call('unlink', path); }
  rmdir(path) { return this.ch.call('rmdir', path); }
  /** Removes a file; with recursive, a directory and all under it. */
  rm(path, { recursive = false } = {}) { return this.ch.call(recursive ? 'remove_all' : 'unlink', path); }
  rename(from, to) { return this.ch.call('rename', from, to); }
  link(existing, path) { return this.ch.call('link', existing, path); }
  symlink(target, path) { return this.ch.call('symlink', target, path); }
  readlink(path) { return this.ch.call('readlink', path); }
  truncate(path, size = 0) { return this.ch.call('truncate', path, size); }
  async chmod(path, mode) { return JSON.parse(await this.ch.call('setattr', path, mode, NaN, NaN)); }
  async utimes(path, atimeMs, mtimeMs) { return JSON.parse(await this.ch.call('setattr', path, undefined, atimeMs, mtimeMs)); }
  /** flags: 'r', 'r+', 'w', 'w+', 'wx', 'a', 'a+', or O_* bits. */
  async open(path, flags = 'r', mode = 0o644) {
    const bits = typeof flags === 'number' ? flags : FLAGS[flags];
    if (bits === undefined) throw new TypeError('unknown open flags ' + flags);
    return new FileHandle(this, await this.ch.call('open_file', path, bits, mode));
  }
  /**
   * Entries anywhere in the volume whose name matches: a glob if the pattern has * or ?,
   * else a substring; letters in either case. [{ path, ino, kind }], at most `limit`.
   * Answered from memory; rejects with EINVAL on a volume opened with nameIndex: false.
   */
  async search(pattern, { limit = 1000 } = {}) { return JSON.parse(await this.ch.call('search', pattern, limit)); }
  /** Resolves once the name index has loaded (it loads in the background after open): true if the
   *  volume has one. False if it is off, or the volume has more than nameIndexMax entries. */
  indexReady() { return this.ch.call('index_ready'); }
  /** Stores every buffered write and waits until the object store has it. */
  sync() { return this.ch.call('sync'); }

  // ---- the key-value store underneath
  kvGet(key) { return this.ch.call('kv_get', bytesOf(key)); }
  kvPut(key, value) { return this.ch.call('kv_put', bytesOf(key), bytesOf(value)); }
  kvDelete(key) { return this.ch.call('kv_delete', bytesOf(key)); }
  /** [[key, value] | [key, valueHead, valueLength], ...] with start <= key < end. */
  kvScan(start, end = new Uint8Array(0), limit = 100, maxValue = 1 << 20) {
    return this.ch.call('kv_scan', bytesOf(start), bytesOf(end), limit, maxValue);
  }
  flush() { return this.ch.call('flush'); }

  // ---- introspection
  async stats() { return JSON.parse(await this.ch.call('stats')); }
  /** Objects in the object store: [[path, size, mtimeMs], ...] */
  listObjects(prefix = '') { return this.ch.call('list_objects', prefix); }
  bench(suite, options = {}, onprogress) {
    this.ch.onprogress = onprogress || null;
    return this.ch.call('bench', suite, options).finally(() => { this.ch.onprogress = null; });
  }

  async close() {
    try { await this.ch.call('close'); } finally { this.ch.worker.terminate(); }
  }
}
