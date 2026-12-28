// captioner.js - LFM3-VL-2B in its own worker, so that ending the worker gives its memory back.
import { TRANSFORMERS_URL, CAPTIONER as C } from './assets.js';
import { readCaption } from './core.js';
let T, processor, model, prompt, on;
const force = new URL(self.location).searchParams.get('ep');

async function load() {
  T = await import(TRANSFORMERS_URL); T.env.allowLocalModels = false;
  const adapter = force === 'wasm' ? null : await navigator.gpu?.requestAdapter().catch(() => null), half = !!adapter?.features.has('shader-f16'), files = new Map();
  on = adapter ? 'webgpu' : 'wasm';
  const progress_callback = (p) => { if (p.status === 'progress' && p.total) { files.set(p.file, p); let a = 0, b = 0; for (const f of files.values()) { a += f.loaded; b += f.total; } postMessage({ type: 'load', loaded: a, total: b }); } };
  processor = await T.AutoProcessor.from_pretrained(C.id, { revision: C.revision });
  model = await T.AutoModelForImageTextToText.from_pretrained(C.id, { device: on, dtype: half ? C.gpu : C.cpu, revision: C.revision, progress_callback });
  prompt = processor.apply_chat_template([{ role: 'user', content: [{ type: 'image' }, { type: 'text', text: C.prompt }] }], { add_generation_prompt: true, enable_thinking: false });
}
async function caption(file) {
  const full = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, C.side / Math.max(full.width, full.height));
  const w = Math.max(32, Math.round(full.width * k)), h = Math.max(32, Math.round(full.height * k)), g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(full, 0, 0, w, h); full.close();
  const x = await processor(new T.RawImage(g.getImageData(0, 0, w, h).data, w, h, 4).rgb(), prompt, { add_special_tokens: false });
  const y = await model.generate({ ...x, max_new_tokens: 110, do_sample: false });
  return readCaption(processor.batch_decode(y.slice(null, [x.input_ids.dims.at(-1), null]), { skip_special_tokens: true })[0]);
}
let queue = Promise.resolve();
onmessage = ({ data }) => { queue = queue.then(async () => {
  try { if (!model) await load(); postMessage({ type: 'done', id: data.id, on, note: data.file ? await caption(data.file) : null }); }
  catch (e) { postMessage({ type: 'fail', id: data.id, error: String(e?.message || e) }); }
}); };
