/*
 * detect-worker.js - the work kept off the page: Chronos-Bolt Tiny on ONNX Runtime Web (WASM), and
 * the matrix profile. Messages in: {id, type: 'load'} | {id, type: 'forecast', values, context,
 * horizon, warmup} | {id, type: 'raw', patches, mask, B, nPatches} | {id, type: 'mp', values, m} |
 * {id, type: 'rcf', values, shingle, trees, treeSize}.
 * Out: {id, type: 'progress', loaded, total} while the weights download, then {id, ok, ...}.
 */
import * as ort from 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort.wasm.min.mjs';
import { CHRONOS, ORT_URL } from './assets.js';
import { rollingPlan, packBatch, unpackBatch, QUANTILES } from './chronos.js';
import { matrixProfile } from './mp.js';
import { randomCutForest } from './rcf.js';

ort.env.wasm.wasmPaths = ORT_URL;
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;

let session = null, loading = null;
const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

async function fetchWeights(id) {
  const res = await fetch(CHRONOS.url);
  if (!res.ok) throw new Error(`weights: HTTP ${res.status}`);
  const total = +res.headers.get('content-length') || CHRONOS.bytes;
  const buf = new Uint8Array(CHRONOS.bytes);
  let at = 0, last = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (at + value.length > buf.length) throw new Error('weights: larger than expected');
    buf.set(value, at); at += value.length;
    if (at - last > 1 << 20) { last = at; postMessage({ id, type: 'progress', loaded: at, total }); }
  }
  if (at !== CHRONOS.bytes) throw new Error(`weights: ${at} bytes, expected ${CHRONOS.bytes}`);
  const sum = hex(await crypto.subtle.digest('SHA-256', buf));
  if (sum !== CHRONOS.sha256) throw new Error(`weights: sha256 ${sum}, expected ${CHRONOS.sha256}`);
  return buf;
}

function load(id) {
  return (loading ||= (async () => {
    const t0 = performance.now();
    const [graph, weights] = await Promise.all([fetch(CHRONOS.graph).then((r) => { if (!r.ok) throw new Error('graph: HTTP ' + r.status); return r.arrayBuffer(); }), fetchWeights(id)]);
    session = await ort.InferenceSession.create(new Uint8Array(graph), { executionProviders: ['wasm'], externalData: [{ path: CHRONOS.file, data: weights }], graphOptimizationLevel: 'all' });
    return { ms: performance.now() - t0, threads: ort.env.wasm.numThreads };
  })().catch((e) => { loading = null; throw e; }));
}

async function run(patches, mask, B, nPatches) {
  const out = await session.run({ patches: new ort.Tensor('float32', patches, [B, nPatches, 32]), attention_mask: new ort.Tensor('float32', mask, [B, nPatches]) });
  return out.quantiles.data;
}

async function forecast(msg) {
  await load(msg.id);
  const values = Float64Array.from(msg.values, (v) => (v == null ? NaN : v));
  const plan = rollingPlan(values.length, msg);
  const band = new Float32Array(values.length * QUANTILES.length).fill(NaN);
  const t0 = performance.now();
  // batches of ~64k patches: big enough to keep the WASM kernels busy, small enough for memory
  const per = Math.max(1, Math.floor(65536 / plan.nPatches));
  for (let a = 0; a < plan.windows.length; a += per) {
    const b = Math.min(plan.windows.length, a + per);
    const batch = packBatch(values, plan, a, b);
    unpackBatch(band, await run(batch.patches, batch.mask, batch.B, batch.nPatches), plan, a, batch);
    postMessage({ id: msg.id, type: 'progress', step: 'forecast', loaded: b, total: plan.windows.length });
  }
  return { band, windows: plan.windows.length, ms: performance.now() - t0 };
}

self.onmessage = async ({ data: msg }) => {
  try {
    let r;
    if (msg.type === 'load') r = await load(msg.id);
    else if (msg.type === 'forecast') r = await forecast(msg);
    else if (msg.type === 'raw') { await load(msg.id); r = { q: await run(msg.patches, msg.mask, msg.B, msg.nPatches) }; }
    else if (msg.type === 'rcf') { const t0 = performance.now(); r = { score: randomCutForest(msg.values, msg) }; r.ms = performance.now() - t0; }
    else if (msg.type === 'mp') { const t0 = performance.now(); r = matrixProfile(msg.values, msg.m); r.ms = performance.now() - t0; }
    else throw new Error('unknown message ' + msg.type);
    postMessage({ id: msg.id, ok: true, ...r }, [r.band, r.dist, r.index, r.score].filter(Boolean).map((a) => a.buffer).filter((b) => b instanceof ArrayBuffer));
  } catch (e) {
    postMessage({ id: msg.id, ok: false, error: String(e && e.message || e) });
  }
};
