/*
 * segment.js - cuts a stream of transcript text into lines worth translating.
 *
 * Text arrives a few characters at a time. A line is committed at the end of a sentence, at a
 * comma once it has SOFT_WORDS words, after HARD_WORDS words (sung lyrics often have no
 * punctuation at all), or after a pause of PAUSE_S with no new text. The last word stays in the
 * tail until something follows it, since it may still be growing.
 */

export const SOFT_WORDS = 10;
export const HARD_WORDS = 16;
export const PAUSE_S = 1.1;

const WORDLESS = /^[^\p{L}\p{N}]*$/u;   // a lone "." or "..." is no line
const line = (text, t) => (text && !WORDLESS.test(text) ? [{ text, t }] : []);

const SENTENCE_END = /[.?!…]+["'»”)\]]*\s+/g;
const CLAUSE_END = /[,;:—–]\s+/g;

export class Segmenter {
  constructor(opts = {}) {
    this.soft = opts.soft ?? SOFT_WORDS;
    this.hard = opts.hard ?? HARD_WORDS;
    this.pause = opts.pause ?? PAUSE_S;
    this.tail = '';
    this.t0 = null;     // audio time of the tail's first text
    this.lastAt = 0;    // wall time (s) of the last text
  }

  /** Adds text heard at audio time `t`, received at wall time `now` (s). Returns the lines committed. */
  push(text, t, now) {
    if (!text) return [];
    if (!this.tail.trim()) {
      this.tail = '';
      text = text.replace(/^\s+/, '');
      if (!text) return [];
      this.t0 = t;
    }
    this.tail += text;
    this.lastAt = now;
    return this._cut(t);
  }

  /** Commits the tail after a pause. */
  tick(now) {
    if (this.tail.trim() && now - this.lastAt >= this.pause) return this.flush();
    return [];
  }

  /** Commits whatever is left. */
  flush() {
    const text = this.tail.trim();
    const out = line(text, this.t0 ?? 0);
    this.tail = ''; this.t0 = null;
    return out;
  }

  _commit(at, t) {
    const text = this.tail.slice(0, at).trim();
    const out = line(text, this.t0 ?? t);
    this.tail = this.tail.slice(at).replace(/^\s+/, '');
    this.t0 = this.tail ? t : null;
    return out;
  }

  _cut(t) {
    const out = [];
    for (;;) {
      // the end of the last whole sentence
      let at = -1;
      for (const m of this.tail.matchAll(SENTENCE_END)) at = m.index + m[0].length;
      if (at > 0) { out.push(...this._commit(at, t)); continue; }
      const words = this.tail.trim().split(/\s+/).filter(Boolean);
      if (words.length - 1 >= this.soft) {
        // a clause break with at least half the soft count before it
        let best = -1;
        for (const m of this.tail.matchAll(CLAUSE_END)) {
          const before = this.tail.slice(0, m.index).trim().split(/\s+/).length;
          if (before >= this.soft / 2) best = m.index + m[0].length;
        }
        if (best > 0) { out.push(...this._commit(best, t)); continue; }
      }
      if (words.length - 1 >= this.hard) {
        // the whole words but the last, which may still be growing
        const keep = this.tail.search(/\S+\s*$/);
        out.push(...this._commit(keep, t));
        continue;
      }
      return out;
    }
  }
}
