/*
 * granite-worker.js - Granite Speech 5.0 2B on WebGPU, off the main thread: pieces of a few seconds,
 * each transcribed and translated to English by the speech model itself (granite.js).
 *
 * In:  { type: 'load' }               -> progress..., { type: 'ready', dtype, ms }
 *      { type: 'start', keywords, dir }  a new run on fresh audio; dir es-en or en-es
 *      { type: 'keywords', keywords } names and words to listen for, comma-separated
 *      { type: 'audio', samples } | { type: 'end' } | { type: 'stop' }   as voxtral-worker.js
 * Out: { type: 'line', key, en, es?, t, dur, ms }  a piece's English, then again with its Spanish
 *      { type: 'progress' | 'status' | 'done' | 'error', ... }
 */
import { TRANSFORMERS_URL, MODELS } from './assets.js';
import { AudioBuffer16k } from './voxtral.js';
import { runGranite } from './granite.js';

let T, model, processor, audio, stopping = false, running = null, keywords = '', dir = 'es-en';

async function load() {
  const t0 = performance.now();
  T = await import(TRANSFORMERS_URL);
  if (!navigator.gpu) throw new Error('This browser has no WebGPU. Try Chrome or Edge on a desktop, or Safari 26.');
  const adapter = await navigator.gpu.requestAdapter();
  // the ONNX build ships only fp16 language-model weights
  if (!adapter?.features.has('shader-f16')) throw new Error('Granite needs a GPU with 16-bit float shaders (shader-f16), which this one lacks.');
  const { id, revision } = MODELS.granite;
  const files = new Map();
  const progress_callback = (p) => {
    if (p.status !== 'progress' || !p.total) return;
    files.set(p.file, [p.loaded, p.total]);
    let loaded = 0, total = 0;
    for (const [l, t] of files.values()) { loaded += l; total += t; }
    postMessage({ type: 'progress', loaded, total });
  };
  model = await T.GraniteSpeechForConditionalGeneration.from_pretrained(id, {
    revision, device: 'webgpu', progress_callback,
    dtype: { audio_encoder: 'q4', embed_tokens: 'q4f16', decoder_model_merged: 'q4f16' },
  });
  processor = await T.AutoProcessor.from_pretrained(id, { revision });
  postMessage({ type: 'ready', dtype: 'q4f16', ms: performance.now() - t0 });
}

function start() {
  audio = new AudioBuffer16k();
  stopping = false;
  running = runGranite({
    model, processor, audio, shouldStop: () => stopping, keywords: () => keywords, dir: () => dir,
    onLine: (l) => postMessage({ type: 'line', ...l }),
    onStatus: (e) => postMessage({ ...e, kind: e.type, type: 'status' }),
  }).then(() => postMessage({ type: 'done' }), (e) => postMessage({ type: 'error', message: String(e?.message || e) }))
    .finally(() => { running = null; });
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'load') await load();
    else if (m.type === 'start') { keywords = m.keywords || ''; dir = m.dir || 'es-en'; if (running) { stopping = true; await running; } start(); }
    else if (m.type === 'keywords') keywords = m.keywords || '';
    else if (m.type === 'audio') audio?.push(m.samples);
    else if (m.type === 'end') { if (audio) audio.ended = true; }
    else if (m.type === 'stop') stopping = true;
  } catch (err) {
    postMessage({ type: 'error', message: String(err?.message || err) });
  }
};
