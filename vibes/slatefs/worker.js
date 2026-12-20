// The worker that owns the database. It loads the wasm module, opens the engine
// and answers requests from slatefs.js. One worker = one open database.
//
// Requests arrive in batches: [[id, op, args], ...]; replies leave in batches:
// [[id, ok, value], ...]. Typed arrays in replies are transferred, not copied.
import init, { Engine, destroy } from './pkg/slatefs.js';
import { runBench } from './bench.js';

let engine = null;
let releaseLock = null;
let ready = null;

const errorOf = (e) => ({
  code: e?.code || (globalThis.__slatefs_panic ? 'EPANIC' : 'EIO'),
  message: globalThis.__slatefs_panic ? String(globalThis.__slatefs_panic).split('\n').slice(0, 2).join(' ') : String(e?.message || e),
});

// Only one tab may write a database: SlateDB fences a second writer, and OPFS
// access handles are exclusive. A Web Lock makes that a clear error up front.
function lock(name) {
  if (!navigator.locks) return Promise.resolve();
  return new Promise((resolve, reject) => {
    navigator.locks.request('slatefs:' + name, { ifAvailable: true }, (held) => {
      if (!held) { reject(Object.assign(new Error(`"${name}" is open in another tab`), { code: 'EBUSY' })); return undefined; }
      resolve();
      return new Promise((release) => { releaseLock = release; });
    });
  });
}

const ops = {
  async open(config) {
    if (engine) throw Object.assign(new Error('already open'), { code: 'EBUSY' });
    ready ||= init();
    await ready;
    const name = config.name || 'slatefs/default';
    if (config.backend !== 'memory') await lock(name);
    try {
      engine = await Engine.open({ ...config, name });
    } catch (e) {
      if (releaseLock) { releaseLock(); releaseLock = null; }
      throw e;
    }
    return { backend: config.backend || 'opfs', name };
  },
  async close() {
    if (!engine) return;
    const e = engine; engine = null;
    try { await e.close(); } finally {
      e.free();
      if (releaseLock) { releaseLock(); releaseLock = null; }
    }
  },
  async destroy(name) {
    ready ||= init();
    await ready;
    await destroy(name);
  },
  bench(suite, options) {
    return runBench(engine, suite, options, (line) => self.postMessage({ progress: line }));
  },
};

async function handle(op, args) {
  if (ops[op]) return ops[op](...args);
  if (!engine) throw Object.assign(new Error('no database is open'), { code: 'EBADF' });
  const fn = engine[op];
  if (typeof fn !== 'function') throw Object.assign(new Error('unknown operation ' + op), { code: 'ENOSYS' });
  return fn.apply(engine, args);
}

let replies = [];
let transfers = [];
let scheduled = false;
function reply(id, ok, value) {
  replies.push([id, ok, value]);
  if (ok && value instanceof Uint8Array) transfers.push(value.buffer);
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    const batch = replies, list = transfers;
    replies = []; transfers = [];
    self.postMessage(batch, list);
  });
}

self.onmessage = (ev) => {
  for (const [id, op, args] of ev.data) {
    let result;
    try { result = handle(op, args); } catch (e) { reply(id, false, errorOf(e)); continue; }
    Promise.resolve(result).then((v) => reply(id, true, v), (e) => reply(id, false, errorOf(e)));
  }
};
