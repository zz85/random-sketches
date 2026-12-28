// worker.js - SigLIP2 off the main thread. Photos and words become vectors here; nothing leaves the device.
import { TRANSFORMERS_URL, MODEL, promptFor } from './assets.js';
import { dot, unit } from './core.js';

const THUMB = 200;
let T, processor, vision, visionOn, tokenizer, text;
const force = new URL(self.location).searchParams.get('ep');

async function lib() { T ||= await import(TRANSFORMERS_URL); T.env.allowLocalModels = false; return T; }
const progress = (what) => { const files = new Map(); return (p) => { if (p.status === 'progress' && p.total) { files.set(p.file, p); let a = 0, b = 0; for (const f of files.values()) { a += f.loaded; b += f.total; } postMessage({ type: 'load', what, loaded: a, total: b }); } }; };

async function loadVision(check) {
  await lib();
  processor = await T.AutoProcessor.from_pretrained(MODEL.id, { revision: MODEL.revision });
  const make = (device) => T.SiglipVisionModel.from_pretrained(MODEL.id, { device, dtype: MODEL.image, revision: MODEL.revision, progress_callback: progress('image') });
  const gpu = force ? force === 'webgpu' : !!(await navigator.gpu?.requestAdapter().catch(() => null));
  if (gpu) {
    try {
      vision = await make('webgpu'); visionOn = 'webgpu';
      // some GPU drivers give wrong numbers without an error: a known photo has to come out as its known vector
      const agree = dot(await embed(check.image), check.vec);
      if (!(agree > 0.8)) throw new Error(`GPU check failed (${agree.toFixed(2)})`);
      return;
    } catch (e) { console.warn('WebGPU not used:', e.message); try { await vision?.dispose(); } catch { /* already gone */ } }
  }
  vision = await make('wasm'); visionOn = 'wasm';
}
async function embed(bitmap) {
  const c = new OffscreenCanvas(224, 224), g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, 224, 224); g.drawImage(bitmap, 0, 0, 224, 224);
  const img = new T.RawImage(g.getImageData(0, 0, 224, 224).data, 224, 224, 4).rgb();
  return unit(Float32Array.from((await vision(await processor(img))).pooler_output.data));
}
async function word(w) {
  await lib();
  tokenizer ||= await T.AutoTokenizer.from_pretrained(MODEL.id, { revision: MODEL.revision });
  text ||= await T.SiglipTextModel.from_pretrained(MODEL.id, { device: 'wasm', dtype: MODEL.text, revision: MODEL.revision, progress_callback: progress('text') });
  return unit(Float32Array.from((await text(tokenizer([promptFor(w)], { padding: 'max_length', max_length: 64, truncation: true }))).pooler_output.data));
}
const jobs = {
  async ready({ check }) { if (!vision) await loadVision(check); return { on: visionOn }; },
  async photo({ file, known }) {
    const full = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const k = Math.min(1, THUMB / Math.max(full.width, full.height));
    const thumb = await createImageBitmap(full, { resizeWidth: Math.max(1, Math.round(full.width * k)), resizeHeight: Math.max(1, Math.round(full.height * k)), resizeQuality: 'medium' });
    const vec = known || await embed(full); full.close();
    return { vec, thumb };
  },
  async word({ word: w }) { return { vec: await word(w) }; },
};
let queue = Promise.resolve();
onmessage = ({ data }) => { queue = queue.then(async () => {
  try { const r = await jobs[data.job](data); postMessage({ type: 'done', id: data.id, ...r }, r.thumb ? [r.thumb] : []); }
  catch (e) { postMessage({ type: 'fail', id: data.id, error: String(e?.message || e) }); }
}); };
