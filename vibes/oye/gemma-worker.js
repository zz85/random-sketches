/*
 * gemma-worker.js - Persian to English with TranslateGemma 4B on WebGPU. It takes the messages
 * translate-worker.js does, so the page uses either.
 *
 * In:  { type: 'load' }                        -> progress..., { type: 'ready', pairs, dtype, ms }
 *      { type: 'translate', id, text }         -> { type: 'translation', id, en, ms }   en '' where it has none
 *      { type: 'clear' }                       drop the lines waiting
 * Lines are translated in order.
 */
import { TRANSFORMERS_URL, MODELS } from './assets.js';
import { gemmaMessages, gemmaTokens, cleanGemma } from './gemma.js';

let gen, lines = [], busy = false;

const run = async (text) => {
  const out = await gen(gemmaMessages(text), { max_new_tokens: gemmaTokens(text), do_sample: false });
  return cleanGemma(out[0].generated_text.at(-1).content);
};

async function load() {
  const t0 = performance.now();
  const T = await import(TRANSFORMERS_URL);
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) throw new Error('This browser has no WebGPU. Try Chrome or Edge on a desktop, or Safari 26.');
  const dtype = adapter.features.has('shader-f16') ? 'q4f16' : 'q4';
  const { id, revision } = MODELS.gemma;
  gen = await T.pipeline('text-generation', id, {
    revision, device: 'webgpu', dtype,
    progress_callback: (p) => { if (p.status === 'progress' && p.total) postMessage({ type: 'progress', file: p.file, loaded: p.loaded, total: p.total }); },
  });
  await run('سلام');   // compiles the shaders now, not on the first line
  postMessage({ type: 'ready', pairs: ['fa-en'], dtype, ms: performance.now() - t0 });
}

async function pump() {
  if (busy || !gen) return;
  busy = true;
  try {
    while (lines.length) {
      const job = lines.shift(), t0 = performance.now();
      const en = await run(job.text);
      postMessage({ type: 'translation', id: job.id, en, draft: false, ms: performance.now() - t0 });
    }
  } finally { busy = false; }
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'load') { if (!gen) await load(); pump(); }
    else if (m.type === 'translate') { lines.push(m); pump(); }
    else if (m.type === 'clear') lines = [];
  } catch (err) {
    postMessage({ type: 'error', message: String(err?.message || err) });
  }
};
