/*
 * translate-worker.js - Spanish to English, or English to Spanish, with OPUS-MT (MarianMT, about 110 MB at 8 bits) on WASM,
 * so it doesn't compete with the speech model for the GPU.
 *
 * In:  { type: 'load', pair }                   -> { type: 'ready', pair, ms }   pair: es-en or en-es
 *      { type: 'translate', id, text, draft }   -> { type: 'translation', id, en, draft, ms }
 * Lines (draft false) are translated in order. A draft is the line still being heard: only the
 * newest is kept, and it waits behind every line.
 */
import { TRANSFORMERS_URL, MODELS } from './assets.js';

let translator, lines = [], draft = null, busy = false;

async function load(pair = 'es-en') {
  const t0 = performance.now();
  const T = await import(TRANSFORMERS_URL);
  const { id, revision } = MODELS.marian[pair];
  translator = await T.pipeline('translation', id, {
    revision, device: 'wasm', dtype: 'q8',
    progress_callback: (p) => { if (p.status === 'progress' && p.total) postMessage({ type: 'progress', file: p.file, loaded: p.loaded, total: p.total }); },
  });
  postMessage({ type: 'ready', pair, ms: performance.now() - t0 });
}

async function pump() {
  if (busy || !translator) return;
  busy = true;
  try {
    for (;;) {
      const job = lines.shift() || draft;
      if (!job) break;
      if (job === draft) draft = null;
      const t0 = performance.now();
      const [{ translation_text: en }] = await translator(job.text, { max_new_tokens: 160 });
      postMessage({ type: 'translation', id: job.id, en, draft: job.draft, ms: performance.now() - t0 });
    }
  } finally { busy = false; }
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'load') { await load(m.pair); pump(); }
    else if (m.type === 'translate') {
      if (m.draft) draft = m; else lines.push(m);
      pump();
    } else if (m.type === 'clear') { lines = []; draft = null; }
  } catch (err) {
    postMessage({ type: 'error', message: String(err?.message || err) });
  }
};
