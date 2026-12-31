/*
 * persian-worker.js - Whisper large-v3-turbo, tuned for Persian, on WebGPU, off the main thread
 * (persian.js).
 *
 * In:  { type: 'load' }               -> progress..., { type: 'ready', dtype, ms }
 *      { type: 'start' }              a new run on fresh audio
 *      { type: 'audio', samples } | { type: 'end' } | { type: 'stop' }   as voxtral-worker.js
 * Out: { type: 'said', text, t, dur } a line to translate
 *      { type: 'held', text }         the fragment waiting for the words after it
 *      { type: 'piece', text, t, dur, ms } each piece as it is read (speed.html)
 *      { type: 'progress' | 'status' | 'done' | 'error', ... }
 */
import { TRANSFORMERS_URL, MODELS } from './assets.js';
import { AudioBuffer16k, SR } from './voxtral.js';
import { runPersian, whisperReader } from './persian.js';

let read, audio, stopping = false, running = null;

async function load() {
  const t0 = performance.now();
  const T = await import(TRANSFORMERS_URL);
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) throw new Error('This browser has no WebGPU. Try Chrome or Edge on a desktop, or Safari 26.');
  const dtype = adapter.features.has('shader-f16') ? 'q4f16' : 'q4';
  const { id, revision } = MODELS.persian;
  const files = new Map();
  const progress_callback = (p) => {
    if (p.status !== 'progress' || !p.total) return;
    files.set(p.file, [p.loaded, p.total]);
    let loaded = 0, total = 0;
    for (const [l, t] of files.values()) { loaded += l; total += t; }
    postMessage({ type: 'progress', loaded, total });
  };
  const model = await T.WhisperForConditionalGeneration.from_pretrained(id, {
    revision, device: 'webgpu', progress_callback, dtype: { encoder_model: dtype, decoder_model_merged: dtype },
  });
  const [processor, tokenizer] = await Promise.all([T.AutoProcessor.from_pretrained(id, { revision }), T.AutoTokenizer.from_pretrained(id, { revision })]);
  read = whisperReader({ model, processor, tokenizer });
  await read(new Float32Array(SR));   // compiles the shaders now, not on the first words
  postMessage({ type: 'ready', dtype, ms: performance.now() - t0 });
}

function start() {
  audio = new AudioBuffer16k();
  stopping = false;
  running = runPersian({
    read, audio, shouldStop: () => stopping,
    onLine: (l) => postMessage({ type: 'said', ...l }),
    onHeld: (text) => postMessage({ type: 'held', text }),
    onPiece: (p) => postMessage({ type: 'piece', ...p }),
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
