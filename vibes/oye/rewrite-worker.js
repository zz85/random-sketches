/*
 * rewrite-worker.js - the second pass of translation: Qwen3.5 (2B, or 0.8B) translates each finished line
 * again with the lines before it in view (rewrite.js), on WebGPU where there is one, else WASM.
 *
 * In:  { type: 'load', model }                                       -> progress..., { type: 'ready', device, ms }
 *      { type: 'rewrite', id, from, to, text, draft, context, keywords }
 *                                                             -> { type: 'rewritten', id, tr, ms }
 *      { type: 'clear' }                                      drop the lines waiting
 * Lines wait in order, but only the newest MAX_WAITING: a slow device skips old lines (they keep
 * OPUS-MT's translation) rather than fall further and further behind.
 */
import { TRANSFORMERS_URL, MODELS } from './assets.js';
import { messages, clean } from './rewrite.js';

const MAX_WAITING = 3;
let gen, queue = [], busy = false;

async function load(key = '2b') {
  const t0 = performance.now();
  const T = await import(TRANSFORMERS_URL);
  const gpu = !!(await navigator.gpu?.requestAdapter().catch(() => null));
  const { id, revision } = MODELS.rewrite[key] || MODELS.rewrite['2b'];
  gen = await T.pipeline('text-generation', id, {
    revision, device: gpu ? 'webgpu' : 'wasm', dtype: gpu ? 'q4f16' : 'q4',
    progress_callback: (p) => { if (p.status === 'progress' && p.total) postMessage({ type: 'progress', file: p.file, loaded: p.loaded, total: p.total }); },
  });
  postMessage({ type: 'ready', device: gpu ? 'webgpu' : 'wasm', ms: performance.now() - t0 });
}

async function pump() {
  if (busy || !gen) return;
  busy = true;
  try {
    while (queue.length) {
      const job = queue.shift();
      const t0 = performance.now();
      const out = await gen(messages(job), { max_new_tokens: 96, do_sample: false, tokenizer_encode_kwargs: { enable_thinking: false } });
      const tr = clean(out[0].generated_text.at(-1).content, job.draft, job.from, job.context?.at(-1)?.tr);
      postMessage({ type: 'rewritten', id: job.id, tr, ms: performance.now() - t0 });
    }
  } finally { busy = false; }
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'load') { await load(m.model); pump(); }
    else if (m.type === 'rewrite') {
      queue.push(m);
      while (queue.length > MAX_WAITING) postMessage({ type: 'skipped', id: queue.shift().id });
      pump();
    } else if (m.type === 'clear') queue = [];
  } catch (err) {
    postMessage({ type: 'error', message: String(err?.message || err) });
  }
};
