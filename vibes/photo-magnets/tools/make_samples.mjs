// Rebuilds samples/: photos from Lorem Picsum (Unsplash), chosen to spread over the words, with SigLIP2 vectors.
//   npm i @huggingface/transformers@4.3.2   (anywhere above this folder), then: node tools/make_samples.mjs
import { AutoProcessor, AutoTokenizer, SiglipVisionModel, SiglipTextModel, RawImage } from '@huggingface/transformers';
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import { WORDS } from '../words.js';
import { MODEL, promptFor } from '../assets.js';

const OUT = path.join(import.meta.dirname, '../samples'), CACHE = process.env.CACHE || '/tmp/photo-magnets-picsum';
const COLS = 14, ROWS = 10, TW = 320, TH = 240;
const PICK = ['dog', 'cat', 'bird', 'wild animal', 'people', 'food', 'coffee', 'beach', 'ocean waves', 'mountains', 'snow', 'forest', 'flowers', 'street at night', 'architecture', 'bridge', 'car', 'boat', 'train', 'desk with a laptop', 'books', 'camera', 'sunset', 'abstract texture', 'old and rusty', 'lonely'];
fs.mkdirSync(CACHE, { recursive: true }); fs.mkdirSync(OUT, { recursive: true });
const opt = (dtype) => ({ device: 'cpu', dtype, revision: MODEL.revision });
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

const list = (await Promise.all([...Array(10)].map((_, i) => fetch(`https://picsum.photos/v2/list?page=${i + 1}&limit=100`).then((r) => r.json())))).flat();
const file = (id) => path.join(CACHE, `${id}.jpg`);
for (let i = 0; i < list.length; i += 16) await Promise.all(list.slice(i, i + 16).filter((p) => !fs.existsSync(file(p.id))).map(async (p) => fs.writeFileSync(file(p.id), Buffer.from(await (await fetch(`https://picsum.photos/id/${p.id}/${TW}/${TH}`)).arrayBuffer()))));

const processor = await AutoProcessor.from_pretrained(MODEL.id, { revision: MODEL.revision });
const tokenizer = await AutoTokenizer.from_pretrained(MODEL.id, { revision: MODEL.revision });
const vision = await SiglipVisionModel.from_pretrained(MODEL.id, opt(MODEL.image));
const text = await SiglipTextModel.from_pretrained(MODEL.id, opt(MODEL.text));
const vec = (t) => Float32Array.from(t.normalize(2, -1).data);
const V = new Map(), W = new Map();
for (const p of list) V.set(p.id, vec((await vision(await processor(await RawImage.read(file(p.id))))).pooler_output));
for (const w of WORDS) W.set(w, vec((await text(tokenizer([promptFor(w)], { padding: 'max_length', max_length: 64, truncation: true }))).pooler_output));

// take turns: each word picks its best photo that is left and is not a near copy of one already in
const chosen = [], left = new Set(list.map((p) => p.id));
const ranked = PICK.map((w) => [...V].map(([id, v]) => [id, dot(v, W.get(w))]).sort((a, b) => b[1] - a[1]).map((r) => r[0]));
while (chosen.length < COLS * ROWS) for (const r of ranked) {
  const id = r.find((x) => left.has(x) && !chosen.some((c) => dot(V.get(c), V.get(x)) > 0.93));
  if (id === undefined || chosen.length >= COLS * ROWS) continue;
  left.delete(id); chosen.push(id);
}
// unit vectors as int8, scaled to each one's largest number; the reader makes them unit length again
const pack = (vs) => Buffer.concat(vs.map((v) => { const m = v.reduce((a, x) => Math.max(a, Math.abs(x)), 0); return Buffer.from(Int8Array.from(v, (x) => Math.round((x / m) * 127)).buffer); }));
fs.writeFileSync(path.join(OUT, 'photos.bin'), pack(chosen.map((id) => V.get(id))));
fs.writeFileSync(path.join(OUT, 'words.bin'), pack(WORDS.map((w) => W.get(w))));
const rest = [...left].filter((_, i) => i % Math.floor(left.size / 256) === 0).slice(0, 256);
fs.writeFileSync(path.join(OUT, 'background.bin'), pack(rest.map((id) => V.get(id))));
const by = new Map(list.map((p) => [p.id, p]));
fs.writeFileSync(path.join(OUT, 'photos.json'), JSON.stringify({ cols: COLS, tw: TW, th: TH, photos: chosen.map((id) => ({ by: by.get(id).author, url: by.get(id).url })) }));
await sharp({ create: { width: COLS * TW, height: ROWS * TH, channels: 3, background: '#000' } })
  .composite(chosen.map((id, i) => ({ input: file(id), left: (i % COLS) * TW, top: Math.floor(i / COLS) * TH }))).webp({ quality: 74 }).toFile(path.join(OUT, 'photos.webp'));
