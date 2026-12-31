/*
 * speak.js - reads the translations aloud. One queue of lines, spoken in order by a voice backend:
 *   system      the browser's own voices (Web Speech API): nothing to download, starts at once; how
 *               good they sound depends on the system (Apple's Premium / Enhanced voices, Edge's
 *               Natural ones and Chrome's Google voices are the good ones).
 *   supertonic  Supertonic 2 on this device (tts-worker.js), the same voices everywhere.
 * A backend has say(text, lang, opts) -> Promise (resolves when the line ends), stop() and
 * `speaking`, true while its sound plays; one that
 * makes its own sound also has prepare(text, lang, opts), which starts it as the line is queued.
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
      u.lang = v?.lang || ({ es: 'es-ES', fa: 'fa-IR' }[lang] || 'en-US');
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
  /** Whether a line is being said now (not waiting, not being made). */
  get speaking() { return this.available() && speechSynthesis.speaking; },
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
    const opts = { voice: this.voice[lang], rate: this.rate };
    // a backend that makes the sound itself starts on it now, so it is ready when its turn comes
    const prepared = this.backend.prepare?.(text, lang, opts);
    this.queue.push({ text, lang, item, opts, prepared });
    while (this.queue.length > MAX_WAITING) this.queue.shift();
    this.next();
  }

  async next() {
    if (this.busy || !this.queue.length) return;
    this.busy = true;
    const job = this.queue.shift();
    const token = this.token;
    this.onstart?.(job.item);
    try { await this.backend.say(job.text, job.lang, { ...job.opts, prepared: job.prepared }); } catch { /* the next line */ }
    if (token !== this.token) return;   // stopped meanwhile: stop() reset the queue
    this.onend?.(job.item);
    this.busy = false;
    this.next();
  }

  /** Whether the voice is sounding now: a line being made or waiting doesn't count. */
  get speaking() { return !!this.backend.speaking; }

  stop() {
    this.token++;
    const busy = this.busy;
    this.queue.length = 0;
    this.busy = false;
    this.backend.stop();
    if (busy) this.onend?.(null);
  }
}

/**
 * Supertonic 2 on this device (tts-worker.js): the same voice on every system, Spanish that sounds
 * like Spanish where the system's voices don't, and offline once downloaded (TTS.size).
 * `onstate(text)` hears how its download and loading go.
 */
export function supertonicVoices({ worker: url = './tts-worker.js', voices: names = [], size = '', onstate = null } = {}) {
  let w = null, ready = null, ctx = null, id = 0, gen = 0, playing = null;
  const jobs = new Map();
  return {
    name: 'Supertonic 2',
    available: () => true,
    loaded: false,
    voices(lang) {
      return names.map((v) => ({ voiceURI: v, name: `${v[0] === 'F' ? 'Female' : 'Male'} ${v.slice(1)}`, lang, localService: true }));
    },
    /** Starts the download and load; call it from a click, so its AudioContext may play. */
    load() {
      ctx ??= new AudioContext();
      ctx.resume().catch(() => {});
      if (ready) return ready;
      w = new Worker(url, { type: 'module' });
      const files = new Map();
      ready = new Promise((resolve, reject) => {
        w.onmessage = (e) => {
          const m = e.data;
          if (m.type === 'progress') {
            files.set(m.file, [m.loaded, m.total]);
            let l = 0, t = 0; for (const [a, b] of files.values()) { l += a; t += b; }
            onstate?.(`${Math.round(l / 1e6)} of ${Math.round(t / 1e6)} MB`);
          } else if (m.type === 'ready') { this.loaded = true; onstate?.('ready'); resolve(); }
          else if (m.type === 'audio') { const cb = jobs.get(m.id); jobs.delete(m.id); cb?.(m); }
          else if (m.type === 'error') { onstate?.(`error: ${m.message}`); ready = null; w.terminate(); w = null; reject(new Error(m.message)); }
        };
      });
      onstate?.(`loading · ${size}`);
      w.postMessage({ type: 'load' });
      return ready;
    },
    /** Makes a line's sound: resolves to { samples, rate } (samples null where it was cancelled). */
    async prepare(text, lang, { voice = '', rate = 1 } = {}) {
      await this.load();
      return new Promise((resolve) => { const i = ++id; jobs.set(i, resolve); w.postMessage({ type: 'say', id: i, text, lang, voice, speed: Math.min(1.6, Math.max(0.7, 1.05 * rate)) }); });
    },
    async say(text, lang, { voice = '', rate = 1, prepared = null } = {}) {
      const g = gen;
      const out = await (prepared || this.prepare(text, lang, { voice, rate }));
      if (g !== gen || !out?.samples?.length) return;
      this.last = { text, lang, voice, seconds: out.samples.length / out.rate, ms: out.ms };
      await ctx.resume().catch(() => {});
      const buf = ctx.createBuffer(1, out.samples.length, out.rate);
      buf.copyToChannel(out.samples, 0);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      await new Promise((resolve) => {
        playing = { src, resolve };
        src.onended = () => { if (playing?.src === src) playing = null; resolve(); };
        src.start();
      });
    },
    get speaking() { return !!playing; },
    stop() {
      gen++;
      w?.postMessage({ type: 'cancel' });
      if (playing) { const p = playing; playing = null; try { p.src.stop(); } catch { /* not started */ } p.resolve(); }
    },
  };
}
