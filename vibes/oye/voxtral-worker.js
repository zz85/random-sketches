/*
 * voxtral-worker.js - Voxtral Mini 4B Realtime on WebGPU, off the main thread.
 *
 * In:  { type: 'load' }                     -> progress..., { type: 'ready', dtype, ms }
 *      { type: 'start', dir }               a new run on fresh audio (Voxtral hears either language; dir is unused)
 *      { type: 'audio', samples }           16 kHz mono
 *      { type: 'end' }                      the source ended: flush, then 'done'
 *      { type: 'stop' }                     stop now (flushes what it has)
 * Out: { type: 'progress', loaded, total }  bytes of the model files
 *      { type: 'text', text, t }            new transcript text, at audio time t (s)
 *      { type: 'status', ... }              session starts and ends, lag
 *      { type: 'done' } | { type: 'error', message }
 */
import { TRANSFORMERS_URL, MODELS } from './assets.js';
import { AudioBuffer16k, runVoxtral } from './voxtral.js';

let T, model, processor, audio, stopping = false, running = null;

async function hasF16() {
  try { const a = await navigator.gpu?.requestAdapter(); return !!a?.features.has('shader-f16'); } catch { return false; }
}

async function load() {
  const t0 = performance.now();
  T = await import(TRANSFORMERS_URL);
  if (!navigator.gpu) throw new Error('This browser has no WebGPU. Try Chrome or Edge on a desktop, or Safari 26.');
  // q4f16 where the GPU does fp16 maths (2.8 GB), else q4 with fp32 activations (3.2 GB)
  const dtype = (await hasF16()) ? 'q4f16' : 'q4';
  const { id, revision } = MODELS.voxtral;
  const files = new Map();
  const progress_callback = (p) => {
    if (p.status !== 'progress' || !p.total) return;
    files.set(p.file, [p.loaded, p.total]);
    let loaded = 0, total = 0;
    for (const [l, t] of files.values()) { loaded += l; total += t; }
    postMessage({ type: 'progress', loaded, total, files: files.size });
  };
  model = await T.VoxtralRealtimeForConditionalGeneration.from_pretrained(id, {
    revision, device: 'webgpu', progress_callback,
    dtype: { audio_encoder: dtype, embed_tokens: dtype, decoder_model_merged: dtype },
  });
  processor = await T.VoxtralRealtimeProcessor.from_pretrained(id, { revision });
  postMessage({ type: 'ready', dtype, ms: performance.now() - t0 });
}

function start() {
  audio = new AudioBuffer16k();
  stopping = false;
  running = runVoxtral({
    model, processor, audio, BaseStreamer: T.BaseStreamer,
    shouldStop: () => stopping,
    onText: (e) => postMessage({ type: 'text', text: e.text, t: e.t }),
    onStatus: (e) => postMessage({ ...e, kind: e.type, type: 'status' }),
  }).then(() => postMessage({ type: 'done' }), (e) => postMessage({ type: 'error', message: String(e?.message || e) }))
    .finally(() => { running = null; });
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'load') await load();
    else if (m.type === 'start') { if (running) { stopping = true; await running; } start(); }
    else if (m.type === 'audio') audio?.push(m.samples);
    else if (m.type === 'end') { if (audio) audio.ended = true; }
    else if (m.type === 'stop') stopping = true;
  } catch (err) {
    postMessage({ type: 'error', message: String(err?.message || err) });
  }
};
