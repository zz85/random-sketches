/*
 * granite.js - Granite Speech 5.0 2B (IBM) on pieces of audio, shared by granite-worker.js
 * (WebGPU) and tools/check_node.mjs (CPU).
 *
 * Granite isn't a streaming model: it reads a whole clip and then writes. So the audio is cut
 * into pieces (Chunker): at a pause once a piece is MIN_S long, or at its quietest moment near
 * MAX_S when nobody pauses (a song). Each piece is read twice from the same audio, once with the
 * prompt that translates it to English and once with the one that transcribes the Spanish, so a
 * line shows a few seconds after it was said, translated by the speech model itself.
 */
import { SR, AudioBuffer16k } from './voxtral.js';
import { LangTracker } from './lang.js';

export const MIN_S = 2.5;     // a piece is at least this long before a pause ends it
export const MAX_S = 9;       // and at most this long
const FRAME = 320;            // 20 ms
const PAUSE_FRAMES = 15;      // 300 ms under the quiet level ends a piece
const SILENT = 0.004;         // a piece quieter than this throughout is skipped

const LANG = { es: 'Spanish', en: 'English' };
/** The two prompts for a direction, es-en or en-es (IBM's preferred wording for each task). */
export function prompts(dir = 'es-en') {
  if (dir === 'auto') return { transcribe: 'transcribe the speech with proper punctuation and capitalization.' };
  const [from, to] = dir.split('-').map((k) => LANG[k]);
  return {
    translate: `translate the speech to ${to} with proper punctuation and capitalization.`,
    transcribe: `The speech is in ${from}. Transcribe it exactly; do not translate. transcribe the speech with proper punctuation and capitalization.`,
  };
}
const withKeywords = (p, kw) => (kw ? `${p.replace(/\.$/, '')}. Keywords: ${kw}` : p);

/** Cuts a growing AudioBuffer16k into pieces [a, b) of absolute samples. */
export class Chunker {
  constructor(audio, { min = MIN_S, max = MAX_S } = {}) { this.audio = audio; this.min = min; this.max = max; this.at = 0; this.scan = 0; this.quiet = 0; this.level = 0.02; this.frames = []; }

  /** The next whole piece, or null until there is one. */
  next() {
    const a = this.audio, minN = this.min * SR, maxN = this.max * SR;
    while (this.scan + FRAME <= a.length) {
      const f = a.slice(this.scan, this.scan + FRAME);
      let s = 0; for (let i = 0; i < FRAME; i++) s += f[i] * f[i];
      const r = Math.sqrt(s / FRAME);
      this.frames.push(r);
      this.level = r > this.level ? this.level + 0.1 * (r - this.level) : this.level + 0.005 * (r - this.level);
      this.scan += FRAME;
      const len = this.scan - this.at;
      this.quiet = r < Math.max(SILENT, 0.25 * this.level) ? this.quiet + 1 : 0;
      if (len >= minN && this.quiet >= PAUSE_FRAMES) return this._cut(this.scan - Math.floor(PAUSE_FRAMES / 2) * FRAME);
      if (len >= maxN) {
        // no pause: cut at the quietest 100 ms of the last third
        const n = this.frames.length, from = Math.floor(n * 2 / 3);
        let best = n - 1, bestE = Infinity;
        for (let i = from; i + 5 <= n; i++) { let e = 0; for (let j = i; j < i + 5; j++) e += this.frames[j]; if (e < bestE) { bestE = e; best = i + 2; } }
        return this._cut(this.at + best * FRAME);
      }
    }
    if (a.ended && a.length > this.at) return this._cut(a.length);
    return null;
  }

  _cut(b) {
    const piece = { a: this.at, b, peak: Math.max(...this.frames.slice(0, Math.ceil((b - this.at) / FRAME))) };
    this.frames = this.frames.slice(Math.ceil((b - this.at) / FRAME));
    this.at = b;
    this.quiet = 0;
    return piece;
  }

  get done() { return this.audio.ended && this.at >= this.audio.length; }
}

/**
 * Reads pieces until shouldStop() or the audio has ended and been read.
 * onLine({ key, en, t, dur, ms }) as a piece's translation is ready, then again with its `es` (what was
 * said); in auto, `es` and its language `from` first, then again with `en`.
 */
export async function runGranite(o) {
  const { model, processor, audio } = o;
  const wait = o.wait || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const ch = new Chunker(audio);
  const tracker = new LangTracker();
  const tok = processor.tokenizer;
  const ask = async (prompt, samples) => {
    const text = tok.apply_chat_template([{ role: 'user', content: `<|audio|>${prompt}` }], { add_generation_prompt: true, tokenize: false });
    const inputs = await processor(text, samples);
    // at most ~10 tokens a second of audio, and no phrase of 5 tokens twice: over music Granite
    // can fall into repeating one word until the limit
    const max_new_tokens = Math.ceil((samples.length / SR) * 10) + 12;
    const ids = await model.generate({ ...inputs, max_new_tokens, do_sample: false, no_repeat_ngram_size: 5 });
    const n = inputs.input_ids.dims.at(-1);
    return processor.batch_decode(ids.slice(null, [n, null]), { skip_special_tokens: true })[0].trim();
  };
  for (;;) {
    if (o.shouldStop()) break;
    const p = ch.next();
    if (!p) { if (ch.done) break; await wait(50); continue; }
    if (p.peak < SILENT || p.b - p.a < SR * 0.3) { audio.drop(p.b); continue; }
    const samples = audio.slice(p.a, p.b);
    audio.drop(p.b);
    const t0 = Date.now();
    const kw = o.keywords?.() || '';
    const P = prompts(o.dir?.() || 'es-en');
    const key = p.a;
    const info = { key, t: p.a / SR, dur: (p.b - p.a) / SR };
    const has = (x) => /[\p{L}\p{N}]/u.test(x);
    if (o.dir?.() === 'auto') {
      // auto: what was said first, then its language picks the translation's
      const es = await ask(withKeywords(P.transcribe, kw), samples);
      if (has(es)) {
        const from = tracker.of(es), to = from === 'es' ? 'en' : 'es';
        o.onLine({ ...info, es, from, ms: Date.now() - t0 });
        const en = await ask(withKeywords(prompts(`${from}-${to}`).translate, kw), samples);
        o.onLine({ ...info, es, en, from, ms: Date.now() - t0 });
      }
    } else {
      // the translation first, so it shows as soon as it can; what was said fills in after
      const en = await ask(withKeywords(P.translate, kw), samples);
      const words = has(en);
      if (words) o.onLine({ ...info, en, ms: Date.now() - t0 });
      const es = await ask(withKeywords(P.transcribe, kw), samples);
      if (words || has(es)) o.onLine({ ...info, en, es, ms: Date.now() - t0 });
    }
    o.onStatus?.({ type: 'lag', lag: (audio.length - p.b) / SR });
  }
  o.onStatus?.({ type: 'done' });
}

export { AudioBuffer16k };
