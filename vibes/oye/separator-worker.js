/*
 * separator-worker.js - "Vocals only": Kim Vocal 2 (separator.js) on ONNX Runtime Web, off the main
 * thread, so the engines hear the singing or talking without the music.
 *
 * On WebGPU with the fp16 copy (33 MB, float32 in and out) where the GPU has 16-bit float shaders,
 * or the fp32 file (67 MB) where it hasn't; without WebGPU, the fp16 copy on WASM, which is
 * several times slower than real time on one thread (the page shows how far behind it is). The
 * files are fetched at a pinned revision, so the service worker keeps them.
 *
 * In:  { type: 'load', device? }           -> progress..., { type: 'ready', device, ms }   device: 'webgpu' | 'wasm' to force one
 *      { type: 'start', run, rate }        a new run; the audio comes at `rate` (the AudioContext's)
 *      { type: 'audio', l, r }             stereo pieces at that rate
 *      { type: 'end' }                     the source ended: separate the rest, then 'done'
 *      { type: 'stop' }                    drop the run
 * Out: { type: 'progress', loaded, total } bytes of the model file
 *      { type: 'vocals', run, samples }    16 kHz mono vocals, in order, in step with the source
 *      { type: 'lag', run, lag }           seconds behind real time beyond the separator's own delay
 *      { type: 'done', run } | { type: 'error', message }
 */
import { ORT_URL, SEPARATOR } from './assets.js';
import { Separator, Resampler, SR_IN, SR_OUT, HOP } from './separator.js';

let ort, session, device, pumping = false;

async function hasF16() {
  try { const a = await navigator.gpu?.requestAdapter(); return !!a?.features.has('shader-f16'); } catch { return false; }
}

/** The model file's bytes, with progress; the service worker answers from its cache after the first time. */
async function fetchModel(kind) {
  const res = await fetch(SEPARATOR.url(SEPARATOR.files[kind]));
  if (!res.ok) throw new Error(`the separator model: HTTP ${res.status}`);
  const total = Number(res.headers.get('content-length')) || SEPARATOR.bytes[kind];
  const reader = res.body.getReader(), parts = [];
  let loaded = 0, last = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); loaded += value.length;
    if (performance.now() - last > 100) { last = performance.now(); postMessage({ type: 'progress', loaded, total }); }
  }
  postMessage({ type: 'progress', loaded, total: loaded });
  const bytes = new Uint8Array(loaded);
  let o = 0; for (const p of parts) { bytes.set(p, o); o += p.length; }
  return bytes;
}

async function load(want) {
  const t0 = performance.now();
  ort = await import(`${ORT_URL}ort.webgpu.min.mjs`);
  ort.env.wasm.wasmPaths = ORT_URL;
  // threads need cross-origin isolation, which a plain static server doesn't give
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(8, navigator.hardwareConcurrency || 4) : 1;
  const gpu = want !== 'wasm' && !!(await navigator.gpu?.requestAdapter().catch(() => null));
  const kind = gpu && !(await hasF16()) ? 'fp32' : 'fp16';
  const bytes = await fetchModel(kind);
  const opts = { graphOptimizationLevel: 'all' };
  if (gpu) {
    try { session = await ort.InferenceSession.create(bytes, { ...opts, executionProviders: ['webgpu'] }); device = 'webgpu'; } catch (e) {
      if (want === 'webgpu') throw e;
    }
  }
  // the CPU takes either file
  if (!session) { session = await ort.InferenceSession.create(bytes, { ...opts, executionProviders: ['wasm'] }); device = 'wasm'; }
  postMessage({ type: 'ready', device, kind, ms: performance.now() - t0 });
}

async function infer(spec, frames) {
  const out = await session.run({ input: new ort.Tensor('float32', spec, [1, 4, 3072, frames]) });
  return out.output.data;
}

// One run's state. The model finishes the vocals a window step at a time (2.4 s at 128 frames);
// sent in such bursts, the engines would see a pause in the speech after each, and the line cutter
// would end a line there. So the vocals are let out in step with the source instead: up to the
// source's clock less the separator's own delay (a window less its margin), at every piece of
// audio that comes in. Every sample then comes out the same 2.6 s after it went in, plus any lag.
let cur = null;

function start(m) {
  const sep = new Separator(infer, { frames: SEPARATOR.frames });
  cur = {
    run: m.run, sep, queue: [], sent: 0, made: 0,
    delay: sep.len - sep.margin,   // in input samples
    // the AudioContext runs at the device's rate; the model wants 44.1 kHz
    rs: m.rate === SR_IN ? null : [new Resampler(m.rate, SR_IN), new Resampler(m.rate, SR_IN)],
  };
}

/** Sends the vocals that are due (all of them once the source has ended), as one piece. */
function release(c) {
  const due = c.sep.ended ? Infinity : Math.floor((c.sep.available - c.delay) * SR_OUT / SR_IN);
  let n = Math.min(c.made, due) - c.sent;
  if (n <= 0) return;
  const out = new Float32Array(n);
  let o = 0;
  while (n > 0) {
    const q = c.queue[0], k = Math.min(n, q.length);
    out.set(q.subarray(0, k), o); o += k; n -= k;
    if (k === q.length) c.queue.shift(); else c.queue[0] = q.subarray(k);
  }
  c.sent += out.length;
  postMessage({ type: 'vocals', run: c.run, samples: out }, [out.buffer]);
}

/** Runs the model on each window that is in, one at a time. */
async function pump() {
  if (pumping) return;
  pumping = true;
  try {
    while (cur) {
      const c = cur;
      const v = await c.sep.step();
      if (c !== cur) continue;   // stopped or restarted meanwhile
      if (v?.length) { c.queue.push(v); c.made += v.length; }
      release(c);
      // behind: input not yet separated, beyond the window that is still coming in
      postMessage({ type: 'lag', run: c.run, lag: Math.max(0, c.sep.behind - c.delay / SR_IN - HOP / SR_IN) });
      if (c.sep.finished) { release(c); postMessage({ type: 'done', run: c.run }); cur = null; break; }
      if (!v) break;
    }
  } catch (err) {
    cur = null;
    postMessage({ type: 'error', message: String(err?.message || err) });
  } finally { pumping = false; }
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'load') await load(m.device);
    else if (m.type === 'start') start(m);
    else if (m.type === 'audio' && cur) {
      let { l, r } = m;
      if (cur.rs) { l = cur.rs[0].push(l); r = cur.rs[1].push(r); }
      cur.sep.push(l, r);
      release(cur);
      pump();
    } else if (m.type === 'end' && cur) { cur.sep.end(); pump(); }
    else if (m.type === 'stop') cur = null;
  } catch (err) {
    postMessage({ type: 'error', message: String(err?.message || err) });
  }
};
