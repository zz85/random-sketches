/*
 * speak.js - reads the translations aloud. One queue of lines, spoken in order by a voice backend:
 *   system  the browser's own voices (Web Speech API): nothing to download, starts at once; how
 *           good they sound depends on the system (Apple's Premium / Enhanced voices, Edge's
 *           Natural ones and Chrome's Google voices are the good ones).
 * A backend has say(text, lang, opts) -> Promise (resolves when the line ends) and stop().
 * Live captions come faster than a voice reads, so the queue keeps the newest few lines and drops
 * the older ones: what is read stays close to what is being said.
 */

const MAX_WAITING = 2;

// macOS ships joke voices next to the real ones; never pick them by default
const NOVELTY = /^(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox)\b/i;

function voiceScore(v) {
  let s = 0;
  if (/premium/i.test(v.name)) s += 5;
  if (/enhanced|natural|neural/i.test(v.name)) s += 4;
  if (/google/i.test(v.name)) s += 2;
  if (v.localService) s += 1;   // works offline, and starts faster
  if (NOVELTY.test(v.name)) s -= 20;
  return s;
}

export const systemVoices = {
  name: 'Built-in voices',
  available: () => typeof speechSynthesis !== 'undefined',
  /** The voices for a language ('es' or 'en'), the best first. */
  voices(lang) {
    if (!this.available()) return [];
    return speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith(lang))
      .sort((a, b) => voiceScore(b) - voiceScore(a) || a.name.localeCompare(b.name));
  },
  say(text, lang, { voice = '', rate = 1 } = {}) {
    return new Promise((resolve) => {
      const list = this.voices(lang);
      const v = list.find((x) => x.voiceURI === voice) || list[0] || null;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = v?.lang || (lang === 'es' ? 'es-ES' : 'en-US');
      if (v) u.voice = v;
      u.rate = rate;
      // Chrome now and then never fires the end of an utterance: don't let one line hold the queue
      const guard = setTimeout(done, (2 + text.length * 0.1 / rate) * 1000 + 3000);
      function done() { clearTimeout(guard); resolve(); }
      u.onend = done; u.onerror = done;
      speechSynthesis.speak(u);
    });
  },
  stop() { if (this.available()) speechSynthesis.cancel(); },
};

export class Speaker {
  constructor(backend = systemVoices) {
    this.backend = backend;
    this.on = false;
    this.rate = 1;
    this.voice = { es: '', en: '' };   // chosen voice per language, '' for the best one
    this.queue = [];
    this.busy = false;
    this.onstart = null; this.onend = null;   // (item) => {} for the line being read
    this.token = 0;
  }

  /** Adds a line to read; `item` is passed back to onstart / onend. */
  say(text, lang, item = null) {
    if (!text?.trim()) return;
    this.queue.push({ text, lang, item });
    while (this.queue.length > MAX_WAITING) this.queue.shift();
    this.next();
  }

  async next() {
    if (this.busy || !this.queue.length) return;
    this.busy = true;
    const job = this.queue.shift();
    const token = this.token;
    this.onstart?.(job.item);
    try { await this.backend.say(job.text, job.lang, { voice: this.voice[job.lang], rate: this.rate }); } catch { /* the next line */ }
    if (token !== this.token) return;   // stopped meanwhile: stop() reset the queue
    this.onend?.(job.item);
    this.busy = false;
    this.next();
  }

  stop() {
    this.token++;
    const busy = this.busy;
    this.queue.length = 0;
    this.busy = false;
    this.backend.stop();
    if (busy) this.onend?.(null);
  }
}
