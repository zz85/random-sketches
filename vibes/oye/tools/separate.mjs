// Separates the vocals out of a 44.1 kHz WAV with Kim Vocal 2 on the CPU in Node (onnxruntime-node),
// through the same streaming Separator the page runs, and writes them as a 16 kHz mono WAV.
//   npm i --prefix /tmp/oye-node onnxruntime-node
//   node tools/separate.mjs song44.wav [--out vocals.wav] [--frames 128] [--model fp16|fp32] [--threads 0]
// The model files are read from /tmp/oye-node/models (or MODELS_DIR), else downloaded there from
// Hugging Face at the pinned revision. It prints the real-time factor: seconds of audio separated
// per second of work, so above 1 keeps up with a live source.
import fs from 'fs';
import path from 'path';
import { pathToFileURL, fileURLToPath } from 'url';
import { Separator, SR_IN, SR_OUT } from '../separator.js';
import { SEPARATOR } from '../assets.js';
import { readWav, writeWav } from './wav.mjs';

const ORT = process.env.ORT || '/tmp/oye-node/node_modules/onnxruntime-node/dist/index.js';
const MODELS_DIR = process.env.MODELS_DIR || '/tmp/oye-node/models';

/** The model file on disk, downloaded first if it isn't there. */
async function modelFile(kind) {
  const name = SEPARATOR.files[kind];
  const f = path.join(MODELS_DIR, name);
  if (!fs.existsSync(f)) {
    const res = await fetch(SEPARATOR.url(name));
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    fs.mkdirSync(MODELS_DIR, { recursive: true });
    fs.writeFileSync(f, Buffer.from(await res.arrayBuffer()));
  }
  return f;
}

/** A Separator on onnxruntime-node, and the time spent in the model. */
export async function nodeSeparator({ frames = SEPARATOR.frames, model = 'fp16', threads = 0 } = {}) {
  const ort = (await import(pathToFileURL(ORT).href)).default;
  const session = await ort.InferenceSession.create(await modelFile(model), { intraOpNumThreads: threads, executionProviders: ['cpu'] });
  const timing = { model: 0 };
  const run = async (spec, n) => {
    const t0 = performance.now();
    const out = await session.run({ input: new ort.Tensor('float32', spec, [1, 4, 3072, n]) });
    timing.model += (performance.now() - t0) / 1000;
    return out.output.data;
  };
  return { sep: new Separator(run, { frames }), timing };
}

/** Separates a whole 44.1 kHz stereo (or mono) recording, fed in 100 ms pieces as a live source would be. */
export async function separate(l, r, opts) {
  const { sep, timing } = await nodeSeparator(opts);
  const parts = [];
  const t0 = performance.now();
  for (let i = 0; i < l.length; i += 4410) {
    sep.push(l.subarray(i, i + 4410), r.subarray(i, i + 4410));
    for (let v; (v = await sep.step());) parts.push(v);
  }
  sep.end();
  for (let v; (v = await sep.step());) parts.push(v);
  const took = (performance.now() - t0) / 1000;
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return { vocals: out, took, model: timing.model };
}

/** The 44.1 kHz channels of a WAV file, as the separator takes them. */
export function read44(file) {
  const { sr, channels } = readWav(file);
  if (sr !== SR_IN) throw new Error(`${file}: need 44.1 kHz (ffmpeg -i in -ar 44100 out.wav)`);
  return { l: channels[0], r: channels[1] ?? channels[0] };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
  const file = args.find((a) => a.endsWith('.wav') && args[args.indexOf(a) - 1] !== '--out');
  const out = opt('--out', path.join('/tmp', `${path.basename(file, '.wav')}-vocals.wav`));
  const frames = Number(opt('--frames', SEPARATOR.frames)), model = opt('--model', 'fp16'), threads = Number(opt('--threads', '0'));
  const { l, r } = read44(file);
  const secs = l.length / SR_IN;
  const { vocals, took, model: inModel } = await separate(l, r, { frames, model, threads });
  writeWav(out, vocals, SR_OUT);
  console.log(`${path.basename(file)}: ${secs.toFixed(1)} s, ${frames} frames a window, ${model}, ${threads || 'all'} threads`);
  console.log(`separated in ${took.toFixed(1)} s (${(secs / took).toFixed(2)}x real time; the model ${inModel.toFixed(1)} s, STFT and the rest ${(took - inModel).toFixed(1)} s) -> ${out}`);
}
