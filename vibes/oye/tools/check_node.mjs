// Runs the real models in Node on the CPU over a WAV file, through the same code the browser runs
// (voxtral.js, segment.js), with the audio fed at `--speed` times real time (0 = as fast as it can).
//   npm i --prefix /tmp/oye-node @huggingface/transformers@4.3.2
//   node tools/check_node.mjs file.wav [--speed 0] [--engine voxtral|granite] [--dir es-en|en-es]
// TRANSFORMERS=/path/to/@huggingface/transformers overrides where the library is loaded from.
// The WAV must be 16 kHz mono 16-bit (ffmpeg -i in -ac 1 -ar 16000 out.wav).
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { AudioBuffer16k, runVoxtral, SR } from '../voxtral.js';
import { Segmenter } from '../segment.js';
import { runGranite } from '../granite.js';
import { MODELS } from '../assets.js';

const DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const file = args.find((a) => a.endsWith('.wav'));
const speed = Number(opt('--speed', '0'));
const engine = opt('--engine', 'voxtral');
const dir = opt('--dir', 'es-en');   // es-en or en-es
const lib = process.env.TRANSFORMERS || '/tmp/oye-node/node_modules/@huggingface/transformers/dist/transformers.node.mjs';
const T = await import(pathToFileURL(lib).href);
T.env.cacheDir = process.env.HF_CACHE || '/tmp/oye-node/cache';

function readWav(f) {
  const b = fs.readFileSync(f);
  let p = 12, data = null, fmt = null;
  while (p < b.length) {
    const id = b.toString('ascii', p, p + 4), n = b.readUInt32LE(p + 4);
    if (id === 'fmt ') fmt = { ch: b.readUInt16LE(p + 10), sr: b.readUInt32LE(p + 12), bits: b.readUInt16LE(p + 22) };
    if (id === 'data') data = b.subarray(p + 8, p + 8 + n);
    p += 8 + n + (n & 1);
  }
  if (!fmt || fmt.ch !== 1 || fmt.sr !== SR || fmt.bits !== 16) throw new Error('need 16 kHz mono 16-bit WAV');
  const out = new Float32Array(data.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = data.readInt16LE(i * 2) / 32768;
  return out;
}

const samples = readWav(file);
console.log(`${path.basename(file)}: ${(samples.length / SR).toFixed(1)} s, engine ${engine}, speed ${speed || 'max'}`);

const t0 = Date.now();
const now = () => (Date.now() - t0) / 1000;
const translator = engine === 'voxtral' && await T.pipeline('translation', MODELS.marian[dir].id, { revision: MODELS.marian[dir].revision, dtype: 'q8', device: 'cpu' });
const lines = [];
const seg = new Segmenter();
async function commit(list) {
  for (const l of list) {
    const [{ translation_text: en }] = await translator(l.text);
    lines.push({ ...l, en });
    console.log(`[${l.t.toFixed(1).padStart(5)}s @${now().toFixed(1)}s] ${l.text}\n          ${en}`);
  }
}

if (engine === 'voxtral') {
  const m = MODELS.voxtral;
  const model = await T.VoxtralRealtimeForConditionalGeneration.from_pretrained(m.id, { revision: m.revision, dtype: { audio_encoder: 'q4', embed_tokens: 'q4', decoder_model_merged: 'q4' }, device: 'cpu' });
  const processor = await T.VoxtralRealtimeProcessor.from_pretrained(m.id, { revision: m.revision });
  console.log(`loaded in ${now().toFixed(1)} s`);
  const audio = new AudioBuffer16k();
  // feed the file: all at once, or in 100 ms pieces at `speed` x real time
  const feedStart = Date.now();
  if (!speed) { audio.push(samples); audio.ended = true; }
  else {
    let i = 0;
    const timer = setInterval(() => {
      const due = Math.min(samples.length, Math.floor(((Date.now() - feedStart) / 1000) * speed * SR));
      if (due > i) { audio.push(samples.subarray(i, due)); i = due; }
      if (i >= samples.length) { audio.ended = true; clearInterval(timer); }
    }, 100);
  }
  const pending = [];
  let maxLag = 0;
  await runVoxtral({
    model, processor, audio, BaseStreamer: T.BaseStreamer, shouldStop: () => false,
    onText: ({ text, t }) => { process.stdout.write(''); pending.push(...seg.push(text, t, now())); },
    onStatus: (e) => { if (e.type === 'lag') maxLag = Math.max(maxLag, e.lag); if (e.type.startsWith('session')) console.log(`-- ${e.type} ${e.session} at ${e.t.toFixed(2)} s`); },
  });
  pending.push(...seg.flush());
  await commit(pending);
  const took = (Date.now() - feedStart) / 1000;
  console.log(`\ntranscribed ${(samples.length / SR).toFixed(1)} s of audio in ${took.toFixed(1)} s (${((samples.length / SR) / took).toFixed(2)}x real time), max lag ${maxLag.toFixed(2)} s`);
}

// feeds the WAV into an AudioBuffer16k: all at once, or in 100 ms pieces at `speed` x real time
function feed(audio) {
  const start = Date.now();
  if (!speed) { audio.push(samples); audio.ended = true; return start; }
  let i = 0;
  const timer = setInterval(() => {
    const due = Math.min(samples.length, Math.floor(((Date.now() - start) / 1000) * speed * SR));
    if (due > i) { audio.push(samples.subarray(i, due)); i = due; }
    if (i >= samples.length) { audio.ended = true; clearInterval(timer); }
  }, 100);
  return start;
}

if (engine === 'granite') {
  const m = MODELS.granite;
  const model = await T.GraniteSpeechForConditionalGeneration.from_pretrained(m.id, { revision: m.revision, dtype: { audio_encoder: 'q4', embed_tokens: 'q4f16', decoder_model_merged: 'q4f16' }, device: 'cpu' });
  const processor = await T.AutoProcessor.from_pretrained(m.id, { revision: m.revision });
  console.log(`loaded in ${now().toFixed(1)} s`);
  const audio = new AudioBuffer16k();
  const feedStart = feed(audio);
  let maxLag = 0;
  await runGranite({
    model, processor, audio, shouldStop: () => false, keywords: () => opt('--keywords', ''), dir: () => dir,
    onLine: (l) => {
      if (l.es == null) return;
      lines.push({ text: l.es, en: l.en, t: l.t });
      console.log(`[${l.t.toFixed(1).padStart(5)}s +${l.dur.toFixed(1)}s, ${(l.ms / 1000).toFixed(1)} s to read @${now().toFixed(1)}s] ${l.es}\n          ${l.en}`);
    },
    onStatus: (e) => { if (e.type === 'lag') maxLag = Math.max(maxLag, e.lag); },
  });
  const took = (Date.now() - feedStart) / 1000;
  console.log(`\ntranscribed ${(samples.length / SR).toFixed(1)} s of audio in ${took.toFixed(1)} s (${((samples.length / SR) / took).toFixed(2)}x real time), max lag ${maxLag.toFixed(2)} s`);
}

fs.writeFileSync(path.join('/tmp', `oye-${engine}-${path.basename(file, '.wav')}.json`), JSON.stringify(lines, null, 1));
