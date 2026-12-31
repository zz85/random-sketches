// Runs the real models in Node on the CPU over a WAV file, through the same code the browser runs
// (voxtral.js, segment.js), with the audio fed at `--speed` times real time (0 = as fast as it can).
//   npm i --prefix /tmp/oye-node @huggingface/transformers@4.3.2
//   node tools/check_node.mjs file.wav [--speed 0] [--engine voxtral|granite|persian] [--dir auto|es-en|en-es] [--separate [--source file44.wav]] [--rewrite [--rewrite-model 2b|0.8b]]
// --separate takes the vocals out of the music first (separator.js, as the page's "Vocals only"),
// from the 44.1 kHz stereo source of the same audio: --source, else file44.wav beside file.wav.
// That needs onnxruntime-node too (npm i --prefix /tmp/oye-node onnxruntime-node); see tools/separate.mjs.
// TRANSFORMERS=/path/to/@huggingface/transformers overrides where the library is loaded from;
// THREADS=n limits each model to n threads, for several runs side by side.
// The WAV must be 16 kHz mono 16-bit (ffmpeg -i in -ac 1 -ar 16000 out.wav).
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { AudioBuffer16k, runVoxtral, SR } from '../voxtral.js';
import { Segmenter } from '../segment.js';
import { LangTracker } from '../lang.js';
import { messages, clean } from '../rewrite.js';
import { runGranite } from '../granite.js';
import { runPersian, whisperReader } from '../persian.js';
import { gemmaMessages, gemmaTokens, cleanGemma } from '../gemma.js';
import { MODELS } from '../assets.js';
import { readWav } from './wav.mjs';

const DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const file = args.find((a) => a.endsWith('.wav'));
const speed = Number(opt('--speed', '0'));
const engine = opt('--engine', 'voxtral');
const dir = opt('--dir', 'es-en');   // auto, es-en or en-es
const lib = process.env.TRANSFORMERS || '/tmp/oye-node/node_modules/@huggingface/transformers/dist/transformers.node.mjs';
const T = await import(pathToFileURL(lib).href);
T.env.cacheDir = process.env.HF_CACHE || '/tmp/oye-node/cache';
const threads = Number(process.env.THREADS || 0);
const session_options = threads ? { intraOpNumThreads: threads, interOpNumThreads: 1 } : undefined;

const wav = readWav(file);
if (wav.sr !== SR || wav.channels.length !== 1) throw new Error('need 16 kHz mono WAV');
let samples = wav.channels[0];
const separated = args.includes('--separate');
if (separated) {
  // the whole file is separated before it is fed, through the same streaming Separator
  const { separate, read44 } = await import('./separate.mjs');
  const src = opt('--source', file.replace(/\.wav$/, '44.wav'));
  const { l, r } = read44(src);
  const { vocals, took } = await separate(l, r, { threads });
  console.log(`separated ${path.basename(src)} in ${took.toFixed(1)} s (${(l.length / 44100 / took).toFixed(2)}x real time)`);
  if (Math.abs(vocals.length - samples.length) > SR / 10) throw new Error(`${src} is ${(vocals.length / SR).toFixed(1)} s, ${file} ${(samples.length / SR).toFixed(1)} s: not the same audio`);
  samples = vocals;
}
console.log(`${path.basename(file)}: ${(samples.length / SR).toFixed(1)} s, engine ${engine}, speed ${speed || 'max'}${separated ? ', vocals only' : ''}`);

const t0 = Date.now();
const now = () => (Date.now() - t0) / 1000;
const translators = {};
if (engine === 'voxtral') for (const pair of dir === 'auto' ? ['es-en', 'en-es'] : [dir]) translators[pair] = await T.pipeline('translation', MODELS.marian[pair].id, { revision: MODELS.marian[pair].revision, dtype: 'q8', device: 'cpu', session_options });
const tracker = new LangTracker();
// --rewrite: the context-aware second pass (rewrite.js) after OPUS-MT, as the page's option runs it
const rewriter = args.includes('--rewrite') && await T.pipeline('text-generation', MODELS.rewrite[opt('--rewrite-model', '2b')].id, { revision: MODELS.rewrite[opt('--rewrite-model', '2b')].revision, dtype: 'q4', device: 'cpu', session_options });
const lines = [];
const seg = new Segmenter();
async function commit(list) {
  for (const l of list) {
    const from = dir === 'auto' ? tracker.of(l.text) : dir.split('-')[0];
    const [{ translation_text: en }] = await translators[`${from}-${from === 'es' ? 'en' : 'es'}`](l.text);
    l.from = from;
    if (rewriter) {
      const to = from === 'es' ? 'en' : 'es';
      const context = lines.slice(-4).map((x) => ({ text: x.text, tr: x.en }));
      const out = await rewriter(messages({ from, to, text: l.text, context, keywords: opt('--keywords', '') }), { max_new_tokens: 96, do_sample: false, tokenizer_encode_kwargs: { enable_thinking: false } });
      const tr = clean(out[0].generated_text.at(-1).content, en, from, context.at(-1)?.tr);
      if (tr !== en) { console.log(`          (OPUS-MT: ${en})`); lines.push({ ...l, en: tr, opus: en }); console.log(`[${l.t.toFixed(1).padStart(5)}s] ${l.text}\n          ${tr}`); continue; }
    }
    lines.push({ ...l, en });
    console.log(`[${l.t.toFixed(1).padStart(5)}s @${now().toFixed(1)}s] ${l.text}\n          ${en}`);
  }
}

if (engine === 'voxtral') {
  const m = MODELS.voxtral;
  const model = await T.VoxtralRealtimeForConditionalGeneration.from_pretrained(m.id, { revision: m.revision, dtype: { audio_encoder: 'q4', embed_tokens: 'q4', decoder_model_merged: 'q4' }, device: 'cpu', session_options });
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
  const model = await T.GraniteSpeechForConditionalGeneration.from_pretrained(m.id, { revision: m.revision, dtype: { audio_encoder: 'q4', embed_tokens: 'q4f16', decoder_model_merged: 'q4f16' }, device: 'cpu', session_options });
  const processor = await T.AutoProcessor.from_pretrained(m.id, { revision: m.revision });
  console.log(`loaded in ${now().toFixed(1)} s`);
  const audio = new AudioBuffer16k();
  const feedStart = feed(audio);
  let maxLag = 0;
  await runGranite({
    model, processor, audio, shouldStop: () => false, keywords: () => opt('--keywords', ''), dir: () => dir,
    onLine: (l) => {
      if (l.es == null || l.en == null) return;
      lines.push({ text: l.es, en: l.en, t: l.t });
      console.log(`[${l.t.toFixed(1).padStart(5)}s +${l.dur.toFixed(1)}s, ${(l.ms / 1000).toFixed(1)} s to read @${now().toFixed(1)}s] ${l.es}\n          ${l.en}`);
    },
    onStatus: (e) => { if (e.type === 'lag') maxLag = Math.max(maxLag, e.lag); },
  });
  const took = (Date.now() - feedStart) / 1000;
  console.log(`\ntranscribed ${(samples.length / SR).toFixed(1)} s of audio in ${took.toFixed(1)} s (${((samples.length / SR) / took).toFixed(2)}x real time), max lag ${maxLag.toFixed(2)} s`);
}

if (engine === 'persian') {
  const m = MODELS.persian, o = { revision: m.revision }, cpu = { device: 'cpu', session_options };
  const model = await T.WhisperForConditionalGeneration.from_pretrained(m.id, { ...o, ...cpu, dtype: { encoder_model: 'q4', decoder_model_merged: 'q4' } });
  const read = whisperReader({ model, processor: await T.AutoProcessor.from_pretrained(m.id, o), tokenizer: await T.AutoTokenizer.from_pretrained(m.id, o) });
  const gemma = await T.pipeline('text-generation', MODELS.gemma.id, { revision: MODELS.gemma.revision, dtype: 'q4', ...cpu });
  console.log(`loaded in ${now().toFixed(1)} s`);
  const audio = new AudioBuffer16k(), feedStart = feed(audio);
  await runPersian({ read, audio, shouldStop: () => false, onLine: (l) => lines.push(l), onPiece: (p) => { if (!p.text) console.log(`-- ${p.t.toFixed(1)} s: no words`); } });
  for (const l of lines) {
    const out = await gemma(gemmaMessages(l.text), { max_new_tokens: gemmaTokens(l.text), do_sample: false });
    l.en = cleanGemma(out[0].generated_text.at(-1).content);
    console.log(`[${l.t.toFixed(1).padStart(5)}s +${l.dur.toFixed(1)}s] ${l.text}\n          ${l.en || '–'}`);
  }
  console.log(`\n${(samples.length / SR).toFixed(1)} s of audio in ${((Date.now() - feedStart) / 1000).toFixed(1)} s`);
}

fs.writeFileSync(path.join('/tmp', `oye-${engine}-${path.basename(file, '.wav')}${separated ? '-sep' : ''}.json`), JSON.stringify(lines, null, 1));
