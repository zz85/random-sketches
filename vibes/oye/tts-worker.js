/*
 * tts-worker.js - speech for "Read aloud" with Supertonic 2 (Supertone, 5 languages, Spanish and
 * English among them, about 260 MB), on WASM so it doesn't compete with the speech model for the GPU.
 * It reads a line about ten times faster than it is spoken, on a laptop's CPU.
 *
 * In:  { type: 'load' }                                  -> progress..., { type: 'ready', ms }
 *      { type: 'say', id, text, lang, voice, speed }     -> { type: 'audio', id, samples, rate, ms }
 *      { type: 'cancel' }                                drop the lines waiting
 * Lines are read in order, one at a time.
 */
import { TRANSFORMERS_URL, TTS } from './assets.js';

let tts = null, queue = [], busy = false;
const voices = new Map();   // name -> Float32Array style vector

async function load() {
  const t0 = performance.now();
  const T = await import(TRANSFORMERS_URL);
  tts = await T.pipeline('text-to-speech', TTS.id, {
    revision: TTS.revision, device: 'wasm', dtype: 'fp32',
    progress_callback: (p) => { if (p.status === 'progress' && p.total) postMessage({ type: 'progress', file: p.file, loaded: p.loaded, total: p.total }); },
  });
  postMessage({ type: 'ready', ms: performance.now() - t0 });
}

async function voice(name) {
  if (!TTS.voices.includes(name)) name = TTS.voices[0];
  if (!voices.has(name)) {
    const res = await fetch(`https://huggingface.co/${TTS.id}/resolve/${TTS.revision}/voices/${name}.bin`);
    if (!res.ok) throw new Error(`voice ${name}: HTTP ${res.status}`);
    voices.set(name, new Float32Array(await res.arrayBuffer()));
  }
  return voices.get(name);
}

async function pump() {
  if (busy || !tts) return;
  busy = true;
  while (queue.length) {
    const job = queue.shift();
    const t0 = performance.now();
    try {
      const lang = TTS.langs.includes(job.lang) ? job.lang : 'en';
      const out = await tts(`<${lang}>${job.text}</${lang}>`, {
        speaker_embeddings: await voice(job.voice), num_inference_steps: TTS.steps, speed: job.speed ?? 1.05,
      });
      postMessage({ type: 'audio', id: job.id, samples: out.audio, rate: out.sampling_rate, ms: performance.now() - t0 }, [out.audio.buffer]);
    } catch (err) {
      postMessage({ type: 'audio', id: job.id, samples: null, error: String(err?.message || err) });
    }
  }
  busy = false;
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'load') { await load(); pump(); }
    else if (m.type === 'say') { queue.push(m); pump(); }
    else if (m.type === 'cancel') { for (const j of queue.splice(0)) postMessage({ type: 'audio', id: j.id, samples: null }); }
  } catch (err) {
    postMessage({ type: 'error', message: String(err?.message || err) });
  }
};
