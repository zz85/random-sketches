/*
 * persian.js - Persian speech with Whisper large-v3-turbo, tuned for Persian, on pieces of audio;
 * shared by persian-worker.js (WebGPU) and tools/check_node.mjs (CPU).
 *
 * Whisper reads a whole clip and then writes, so the audio is cut into pieces as for Granite
 * (Chunker). A piece is often half a sentence, which a translator gets wrong or rambles about, so
 * the Joiner puts pieces together into fuller lines before they are translated. A fragment waits
 * at most HOLD_S for the piece after it, so a line is never held for long.
 */
import { SR } from './voxtral.js';
import { Chunker } from './granite.js';

// longer pieces than Granite's: a cut costs Whisper words, and it takes as long over 2 s as over 12
export const MIN_S = 4, MAX_S = 12;
export const HOLD_S = 6;        // a fragment waits this long, in seconds of audio, for what follows
const SENTENCE_WORDS = 4;       // a finished sentence this long is a line; a shorter one waits
const MAX_WORDS = 16;           // a line this long goes as it is
const MAX_LINE_S = 10;
const GAP_S = 1.5;              // pieces further apart than this don't belong together
const SILENT = 0.004;           // a piece quieter than this throughout is skipped

const NONSENSE = /^(میدیگر|میدیو|میشنگ)/;
const wordCount = (s) => s.split(/\s+/).filter(Boolean).length;

/**
 * What Whisper wrote, or '' where it only heard music: this model then writes variants of one
 * nonsense phrase ("میدیگر برمیدید", "میدیویی که برمیدید"), whose first word is no Persian word.
 */
export function cleanPiece(text) {
  const s = String(text || '').trim();
  if (NONSENSE.test(s) && wordCount(s) <= 5) return '';
  // after real words, only the nonsense word itself goes
  const out = s.split(/\s+/).filter((w) => !NONSENSE.test(w)).join(' ');
  return /[\p{L}\p{N}]/u.test(out) ? out : '';
}

/** Joins pieces { text, t, dur } into lines worth translating. */
export class Joiner {
  constructor() { this.held = null; }

  /** Adds a piece; returns the lines that are finished. */
  push(p) {
    const out = [];
    if (this.held && p.t - this._end() > GAP_S) out.push(...this.flush());
    const h = this.held;
    this.held = h ? { text: `${h.text} ${p.text}`, t: h.t, dur: p.t + p.dur - h.t } : { text: p.text, t: p.t, dur: p.dur };
    const n = wordCount(this.held.text), ended = /[.!?؟…]["»”)]*$/.test(this.held.text);
    if ((ended && n >= SENTENCE_WORDS) || n >= MAX_WORDS || this.held.dur >= MAX_LINE_S) out.push(...this.flush());
    return out;
  }

  /** The held fragment, once `t` (s of audio heard) is HOLD_S past it. */
  tick(t) { return this.held && t - this._end() >= HOLD_S ? this.flush() : []; }

  flush() { const h = this.held; this.held = null; return h ? [h] : []; }

  _end() { return this.held.t + this.held.dur; }
}

/** `read(samples) -> Promise<text>` with a loaded Whisper model. */
export function whisperReader({ model, processor, tokenizer }) {
  return async (samples) => {
    const inputs = await processor(samples);
    const ids = await model.generate({
      ...inputs, language: 'fa', task: 'transcribe',
      max_new_tokens: Math.ceil((samples.length / SR) * 12) + 16, no_repeat_ngram_size: 5,
    });
    return tokenizer.batch_decode(ids, { skip_special_tokens: true })[0];
  };
}

/**
 * Reads pieces until shouldStop() or the audio has ended and been read.
 * onLine({ text, t, dur }) is a finished line, onHeld(text) the fragment waiting for more ('' for none).
 */
export async function runPersian(o) {
  const { read, audio } = o;
  const wait = o.wait || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const ch = new Chunker(audio, { min: o.min ?? MIN_S, max: o.max ?? MAX_S }), join = new Joiner();
  const send = (lines) => { for (const l of lines) o.onLine(l); if (lines.length) o.onHeld?.(join.held?.text || ''); };
  while (!o.shouldStop()) {
    const p = ch.next();
    if (!p) {
      if (ch.done) break;
      send(join.tick(audio.length / SR));
      await wait(50);
      continue;
    }
    const spoken = p.peak >= SILENT && p.b - p.a >= SR * 0.3;
    const samples = spoken ? audio.slice(p.a, p.b) : null;
    audio.drop(p.b);
    if (!spoken) continue;
    const t0 = Date.now();
    const text = cleanPiece(await read(samples));
    const piece = { text, t: p.a / SR, dur: (p.b - p.a) / SR };
    o.onPiece?.({ ...piece, ms: Date.now() - t0 });
    if (text) { send(join.push(piece)); if (join.held) o.onHeld?.(join.held.text); }
    o.onStatus?.({ type: 'lag', lag: (audio.length - p.b) / SR });
  }
  send(join.flush());
}
