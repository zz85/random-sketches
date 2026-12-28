// Writes samples/captions.json with LFM3-VL-2B (1.5 GB). After make_samples.mjs: node tools/make_captions.mjs
// Slow on one process: SHARD=0/7 ... SHARD=6/7 each write a part, then JOIN=7 puts them together.
import fs from 'fs'; import path from 'path'; import sharp from 'sharp';
import { CAPTIONER as C } from '../assets.js'; import { readCaption } from '../core.js';
const DIR = path.join(import.meta.dirname, '../samples'), part = (i) => `/tmp/photo-magnets-captions-${i}.json`, out = path.join(DIR, 'captions.json');
const write = (o, f) => fs.writeFileSync(f, JSON.stringify(o));
if (process.env.JOIN) { const all = Object.assign({}, ...[...Array(+process.env.JOIN)].map((_, i) => JSON.parse(fs.readFileSync(part(i))))); write(Object.keys(all).sort((a, b) => a - b).map((k) => all[k]), out); process.exit(); }
const T = await import('@huggingface/transformers'), [s, k] = (process.env.SHARD || '0/1').split('/').map(Number), info = JSON.parse(fs.readFileSync(path.join(DIR, 'photos.json')));
const processor = await T.AutoProcessor.from_pretrained(C.id, { revision: C.revision });
const model = await T.AutoModelForImageTextToText.from_pretrained(C.id, { device: 'cpu', dtype: 'q4', revision: C.revision, session_options: k > 1 ? { intraOpNumThreads: 8 } : {} });
const prompt = processor.apply_chat_template([{ role: 'user', content: [{ type: 'image' }, { type: 'text', text: C.prompt }] }], { add_generation_prompt: true, enable_thinking: false }), res = {};
for (let i = s; i < info.photos.length; i += k) {
  const raw = await sharp(path.join(DIR, 'photos.webp')).extract({ left: (i % info.cols) * info.tw, top: Math.floor(i / info.cols) * info.th, width: info.tw, height: info.th }).removeAlpha().raw().toBuffer();
  const x = await processor(new T.RawImage(new Uint8ClampedArray(raw), info.tw, info.th, 3), prompt, { add_special_tokens: false }), y = await model.generate({ ...x, max_new_tokens: 110, do_sample: false });
  const text = processor.batch_decode(y.slice(null, [x.input_ids.dims.at(-1), null]), { skip_special_tokens: true })[0]; res[i] = readCaption(text); if (!res[i]) console.log(i, text);
}
if (k > 1) write(res, part(s)); else write(Object.values(res), out);
