/*
 * app.js - Oye: the page. Voxtral loads as the page opens; Granite can be added from the ⋯ menu
 * to compare. One source (microphone, a tab's sound, a file) feeds every engine that is
 * loaded, each in its own worker and its own column of captions, so engines can be compared on the
 * same audio as it plays.
 *
 * Engines:
 *   voxtral  Voxtral Mini 4B Realtime streams Spanish text; segment.js cuts it into lines and
 *            OPUS-MT (translate-worker.js) translates each line, and the line still being heard
 *            as a draft.
 *   granite  Granite Speech 5.0 2B reads pieces of a few seconds (cut at pauses) and translates
 *            each to English itself, then writes its Spanish; slower to show, but one model, and
 *            it takes keywords (names, words of the lyrics) to listen for.
 *
 *   persian  Whisper tuned for Persian reads pieces of a few seconds (persian.js), joined into
 *            fuller lines that TranslateGemma (gemma-worker.js) translates. Picked by the language
 *            in the ⋯ menu, which swaps the Spanish engines for it.
 *
 * "Vocals only" puts the vocal separator (separator-worker.js) between the source and the engines:
 * the source then sends stereo at its own rate, and the engines get the separated 16 kHz vocals.
 */
import { startSource } from './audio.js';
import { Segmenter } from './segment.js';
import { detect, isPersian, LangTracker } from './lang.js';
import { SEPARATOR, MODELS } from './assets.js';
import { Speaker, systemVoices, supertonicVoices } from './speak.js';
import { TTS } from './assets.js';

const ENGINES = {
  voxtral: {
    name: 'Voxtral Realtime + OPUS-MT', what: 'The default. Streams words as they are spoken, about half a second behind; a small translator translates each line.',
    size: '2.9 GB', worker: './voxtral-worker.js', translates: true,
  },
  granite: {
    name: 'Granite Speech 5.0', what: 'For comparison. Reads a few seconds at a time and translates each piece itself: lines show 3 to 10 s after they are said. Takes keywords to listen for.',
    size: '1.7 GB', worker: './granite-worker.js',
  },
  persian: {
    name: 'Whisper Persian + TranslateGemma', what: 'Reads a few seconds at a time, joins them into fuller lines and translates each. Better on speech than on songs.',
    size: '3.7 GB', worker: './persian-worker.js', translates: true, lang: 'fa',
  },
};

const $ = (s) => document.querySelector(s);
const statusEl = $('#status');
const say = (msg, cls = '') => { statusEl.textContent = msg; statusEl.className = cls; };
const fmtTime = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const fmtBytes = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : `${Math.round(b / 1e6)} MB`);
const now = () => performance.now() / 1000;
const params = new URLSearchParams(location.search);

// auto: each line's language is read from its text (lang.js) and it is translated into the other;
// es-en: Spanish heard, English shown; en-es the other way
const LANGS = { es: { name: 'español', code: 'ES' }, en: { name: 'English', code: 'EN' }, fa: { name: 'فارسی', code: 'FA' } };
const DIRS = ['auto', 'es-en', 'en-es', 'fa-en'];
const persian = (d = dir) => d === 'fa-en';
const other = (l) => (l === 'en' ? 'es' : 'en');
let dir = DIRS.includes(params.get('dir')) ? params.get('dir') : (DIRS.includes(localStorage.getItem('oye-dir')) ? localStorage.getItem('oye-dir') : 'auto');
const pairsFor = (d) => (d === 'auto' ? ['es-en', 'en-es'] : [d]);
/** The language a line is in: read from it in auto, else the fixed one. */
function lineLang(pane, text, peek = false) {
  if (dir !== 'auto') return dir.split('-')[0];
  if (peek) return detect(text).lang || pane.lang.last;
  return pane.lang.of(text);
}

let translator = null, translatorReady = null;
const loadedPairs = new Set();   // the OPUS-MT pairs the translator holds
const translations = new Map();   // job id -> callback
let jobId = 0;
let source = null;   // { kind, stop, element? }
const panes = new Map();   // engine key -> pane

// ---------- translator (shared by the streaming engines) ----------

function loadTranslator() {
  if (translatorReady) return translatorReady;
  const fa = persian(), files = new Map();
  translator = new Worker(fa ? params.get('gemmaWorker') || './gemma-worker.js' : params.get('translator') || './translate-worker.js', { type: 'module' });
  translatorReady = new Promise((resolve, reject) => {
    translator.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'progress' && fa) {
        files.set(m.file, [m.loaded, m.total]);
        let l = 0, t = 0; for (const [a, b] of files.values()) { l += a; t += b; }
        say(`Loading TranslateGemma: ${fmtBytes(l)} of ${fmtBytes(t)}. It is kept on this device.`);
      } else if (m.type === 'ready') { for (const k of m.pairs || []) loadedPairs.add(k); resolve(); }
      else if (m.type === 'error') { reject(new Error(m.message)); say(`Translator: ${m.message}`, 'error'); }
      else if (m.type === 'translation') { const cb = translations.get(m.id); translations.delete(m.id); cb?.(m.en, m); }
    };
  });
  translator.postMessage({ type: 'load', pairs: pairsFor(dir) });
  return translatorReady;
}

/** Loads the translators the direction needs, beside those loaded already. */
function addPairs(pairs = pairsFor(dir)) {
  if (!translator) return Promise.resolve();
  translatorReady = new Promise((resolve, reject) => {
    const on = translator.onmessage;
    translator.onmessage = (e) => {
      on(e);
      if (e.data.type === 'ready') { translator.onmessage = on; resolve(); }
      if (e.data.type === 'error') { translator.onmessage = on; reject(new Error(e.data.message)); }
    };
  });
  translator.postMessage({ type: 'load', pairs });
  return translatorReady;
}

// ---------- context-aware second pass (rewrite-worker.js) ----------

let rewriter = null, rewriterReady = false;
const rewriteModel = () => (MODELS.rewrite[$('#rewriteModel').value] ? $('#rewriteModel').value : '2b');
const showRewriteSize = () => { $('#rewriteRow .size').textContent = MODELS.rewrite[rewriteModel()].size; };
const rewrites = new Map();   // job id -> callback
function loadRewriter() {
  if (rewriter || persian()) return;   // TranslateGemma does better on Persian than Qwen does
  rewriter = new Worker(params.get('rewriteWorker') || './rewrite-worker.js', { type: 'module' });
  const files = new Map();
  rewriter.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'progress') {
      files.set(m.file, [m.loaded, m.total]);
      let l = 0, t = 0; for (const [a, b] of files.values()) { l += a; t += b; }
      $('#rewriteRow .size').textContent = `${fmtBytes(l)} of ${fmtBytes(t)}`;
    } else if (m.type === 'ready') { rewriterReady = true; $('#rewriteRow .size').textContent = `ready · ${m.device}`; }
    else if (m.type === 'rewritten' || m.type === 'skipped') { const cb = rewrites.get(m.id); rewrites.delete(m.id); cb?.(m.type === 'rewritten' ? m.tr : null); }
    else if (m.type === 'error') { say(`Context-aware translation: ${m.message}`, 'error'); dropRewriter(); $('#rewriteOpt').checked = false; }
  };
  rewriter.postMessage({ type: 'load', model: rewriteModel() });
}
function dropRewriter() {
  rewriter?.terminate(); rewriter = null; rewriterReady = false;
  for (const cb of rewrites.values()) cb(null);
  rewrites.clear();
  showRewriteSize();
}

/**
 * Sends a finished line to the second pass, with the lines before it in its pane as context.
 * `done()` is called once the line's translation is final; false where there is no second pass.
 */
function refine(row, text, draft, from, done) {
  if (!rewriterReady || from === 'fa') return false;
  const context = [];
  for (let r = row.previousElementSibling; r && context.length < 4; r = r.previousElementSibling) {
    if (!r.classList.contains('line')) break;   // a divider: another run, another talk
    const en = r.querySelector('.en');
    if (en.classList.contains('pending')) continue;
    context.unshift({ text: r.querySelector('.es span').textContent, tr: en.textContent });
  }
  const id = ++jobId;
  const enEl = row.querySelector('.en');
  rewrites.set(id, (tr) => {
    if (tr && tr !== enEl.textContent) {
      enEl.title = `First translation: ${enEl.textContent}`;
      enEl.textContent = tr;
      enEl.classList.add('refined');
    }
    done?.();
  });
  rewriter.postMessage({ type: 'rewrite', id, from, to: other(from), text, draft, context, keywords: $('#keywords').value });
  return true;
}

function translate(text, draft, cb, from) {
  const id = ++jobId;
  translations.set(id, cb);
  translator.postMessage({ type: 'translate', id, text, draft, pair: `${from}-${other(from)}` });
  return id;
}

// ---------- read aloud ----------

// the voices: the system's (nothing to download) or Supertonic 2 on this device (TTS.size, once)
const VOICES = {
  system: systemVoices,
  supertonic: supertonicVoices({ worker: params.get('ttsWorker') || './tts-worker.js', voices: TTS.voices, size: TTS.size, onstate: (t) => { $('#speakState').textContent = t; fillVoices(); } }),
};
const voiceKey = (engine, lang) => (engine === 'system' ? `oye-voice-${lang}` : `oye-voice-${engine}-${lang}`);
let speakEngine = VOICES[localStorage.getItem('oye-speak-engine')] ? localStorage.getItem('oye-speak-engine') : 'system';
const speaker = new Speaker(VOICES[speakEngine]);
speaker.rate = Number(localStorage.getItem('oye-speak-rate')) || 1;
const loadVoicePrefs = () => { speaker.voice = { es: localStorage.getItem(voiceKey(speakEngine, 'es')) || '', en: localStorage.getItem(voiceKey(speakEngine, 'en')) || '' }; };
loadVoicePrefs();

function setSpeakEngine(engine) {
  speaker.stop();
  speakEngine = engine;
  speaker.backend = VOICES[engine];
  localStorage.setItem('oye-speak-engine', engine);
  $('#speakEngine').value = engine;
  loadVoicePrefs();
  $('#speakState').textContent = engine === 'system' ? 'nothing to download' : VOICES[engine].loaded ? 'ready' : TTS.size;
  fillVoices();
  if (engine !== 'system') VOICES[engine].load().catch((err) => say(`Supertonic: ${err.message}`, 'error'));
}
// a spoken item is { row, part }: part 'tr' the translation, 'said' what was said
speaker.onstart = (it) => it?.row?.classList.add(it.part === 'said' ? 'speaking-said' : 'speaking');
speaker.onend = (it) => {
  for (const r of document.querySelectorAll('.line.speaking, .line.speaking-said')) if (!it?.row || r === it.row) r.classList.remove('speaking', 'speaking-said');
};

/** A line's translation is final: read it aloud, from the first column only (one voice at a time). */
function finished(pane, row) {
  if (row.dataset.spoken || pane !== panes.values().next().value) return;
  row.dataset.spoken = '1';
  if (speaker.on) speaker.say(row.querySelector('.en').textContent, row.dataset.to, { row, part: 'tr' });
}

function setSpeak(on) {
  speaker.on = on;
  $('#speakBtn').setAttribute('aria-pressed', String(on));
  $('#speakBtn').title = on ? 'Reading the translations aloud: click to stop (r)' : 'Read the translations aloud (r)';
  localStorage.setItem('oye-speak', on ? '1' : '0');
  if (!on) speaker.stop();
  else {
    if (!speaker.backend.available()) { say('This browser has no voices to read aloud with.', 'error'); return; }
    if (source?.kind === 'mic') micEchoHint();
  }
}

// with the microphone, the voice from the speakers is heard and captioned again: by default the
// engines hear silence while a line is read, and a moment after for the room's echo
const MIC_TAIL = 0.4;   // s
let pauseMic = localStorage.getItem('oye-pause-mic') !== '0';
let spokeUntil = 0, hushedSamples = 0;
function hushed() {
  if (source?.kind !== 'mic' || !pauseMic) return false;
  if (speaker.speaking) spokeUntil = now() + MIC_TAIL;
  return now() < spokeUntil;
}
const micEchoText = () => (pauseMic ? 'Reading aloud: the microphone pauses while a line is read.' : 'Reading aloud: use headphones, or the microphone hears the reading and captions it again.');
function micEchoHint() { say(micEchoText()); }

/** The voice pickers in the menu, one per language. */
function fillVoices() {
  for (const lang of ['es', 'en']) {
    const sel = $(`#voice-${lang}`);
    const list = speaker.backend.voices(lang);
    sel.replaceChildren(new Option(list.length ? `Best (${list[0].name})` : 'None on this device', ''));
    for (const v of list) sel.append(new Option(`${v.name} · ${v.lang}${v.localService ? '' : ' · online'}`, v.voiceURI));
    sel.value = list.some((v) => v.voiceURI === speaker.voice[lang]) ? speaker.voice[lang] : '';
    sel.disabled = !list.length;
  }
}

// ---------- panes ----------

function makePane(key) {
  const def = ENGINES[key];
  const el = document.createElement('section');
  el.className = 'pane';
  el.innerHTML = `<h2><span class="name"></span><span class="meta"></span></h2><div class="lines"></div><div class="live"><div class="en"></div><div class="es" dir="auto"></div></div>`;
  el.querySelector('.name').textContent = def.name;
  $('#panes').append(el);
  const pane = {
    key, def, el, worker: null, ready: false, lines: el.querySelector('.lines'), live: el.querySelector('.live'),
    meta: el.querySelector('.meta'), seg: new Segmenter(), lang: new LangTracker(), lastDraft: 0, draftFor: '', count: 0, lag: 0,
  };
  panes.set(key, pane);
  updateLayout();
  return pane;
}

function updateLayout() { $('#panes').dataset.n = String(panes.size); }

/** Adds a caption line; returns its element so its English can be filled in later. */
function addLine(pane, es, t, en = null, from = lineLang(pane, es, true)) {
  const atBottom = isAtBottom(pane);
  const row = document.createElement('div');
  row.className = 'line';
  row.dataset.from = from; row.dataset.to = other(from);
  row.innerHTML = `<div class="en"></div><div class="es"><time></time><b class="tag"></b><span dir="auto"></span></div>`;
  row.querySelector('.tag').textContent = LANGS[from].code;
  row.querySelector('time').textContent = fmtTime(t);
  row.dataset.t = String(t);
  row.querySelector('.es span').textContent = es;
  const enEl = row.querySelector('.en');
  if (en == null) { enEl.textContent = '…'; enEl.classList.add('pending'); } else enEl.textContent = en;
  pane.lines.append(row);
  pane.count++;
  if (atBottom) scrollDown(pane);
  return enEl;
}

const isAtBottom = (pane) => pane.lines.scrollHeight - pane.lines.scrollTop - pane.lines.clientHeight < 80;
const scrollDown = (pane) => { pane.lines.scrollTop = pane.lines.scrollHeight; };

function setLive(pane, es, en) {
  pane.live.querySelector('.es').textContent = es;
  if (en !== undefined) pane.live.querySelector('.en').textContent = en;
  pane.live.classList.toggle('empty', !es);
}

function commitLines(pane, list) {
  for (const l of list) {
    const from = lineLang(pane, l.text);
    const enEl = addLine(pane, l.text, l.t, null, from);
    if (l.dur) enEl.parentElement.dataset.dur = String(l.dur);
    translate(l.text, false, (en) => {
      enEl.textContent = en || '–'; enEl.classList.remove('pending');
      const row = enEl.parentElement;
      if (!en) return;   // a fragment the translator could make nothing of
      if (!refine(row, l.text, en, from, () => finished(pane, row))) finished(pane, row);
    }, from);
  }
  if (list.length) { pane.draftFor = ''; setLive(pane, pane.seg.tail, ''); }
}

// the line still being heard, translated at most every 0.7 s while the translator has time
function maybeDraft(pane) {
  const tail = pane.seg.tail.trim();
  if (!tail) { setLive(pane, '', ''); return; }
  setLive(pane, tail);
  if (tail.split(/\s+/).length < 3 || tail === pane.draftFor || now() - pane.lastDraft < 0.7) return;
  pane.lastDraft = now();
  pane.draftFor = tail;
  translate(tail, true, (en) => { if (pane.draftFor === tail) setLive(pane, pane.seg.tail.trim(), en); }, lineLang(pane, tail, true));
}

// ---------- engines ----------

function loadEngine(key) {
  const pane = panes.get(key) || makePane(key);
  const w = new Worker(params.get(`${key}Worker`) || pane.def.worker, { type: 'module' });
  pane.worker = w;
  pane.meta.textContent = 'loading…';
  return new Promise((resolve, reject) => {
    w.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'progress') {
        const f = m.total ? m.loaded / m.total : 0;
        pane.meta.textContent = `downloading ${fmtBytes(m.loaded)} of ${fmtBytes(m.total)}`;
        pane.el.style.setProperty('--progress', f.toFixed(3));
      } else if (m.type === 'ready') {
        pane.ready = true;
        pane.el.style.removeProperty('--progress');
        pane.meta.textContent = `ready${m.dtype ? ` · ${m.dtype}` : ''} · ${(m.ms / 1000).toFixed(0)} s to load`;
        resolve();
      } else if (m.type === 'text') {
        commitLines(pane, pane.seg.push(m.text, m.t, now()));
        maybeDraft(pane);
      } else if (m.type === 'said') commitLines(pane, [m]);
      else if (m.type === 'held') setLive(pane, m.text, '');
      else if (m.type === 'line') {
        // Granite: a piece's English, then the same piece again with its Spanish
        let row = pane.byKey?.get(m.key);
        if (!row) {
          pane.byKey ??= new Map();
          const enEl = addLine(pane, m.es ?? '', m.t, m.en, m.from || lineLang(pane, m.es || '', true));
          row = enEl.parentElement;
          if (m.dur) row.dataset.dur = String(m.dur);
          pane.byKey.set(m.key, row);
          if (m.es == null) row.querySelector('.es span').textContent = '…';
          if (m.from) { row.dataset.from = m.from; row.dataset.to = other(m.from); row.querySelector('.tag').textContent = LANGS[m.from].code; }
          if (m.en != null) finished(pane, row);
        } else {
          if (m.es != null) row.querySelector('.es span').textContent = m.es;
          const enEl = row.querySelector('.en');
          if (m.en != null) { enEl.textContent = m.en; enEl.classList.remove('pending'); finished(pane, row); }
        }
      } else if (m.type === 'status') {
        if (m.lag != null) { pane.lag = m.lag; showLag(pane); }
      } else if (m.type === 'done') {
        commitLines(pane, pane.seg.flush());
        setLive(pane, '', '');
        pane.meta.textContent = `done · ${pane.count} lines`;
        pane.el.classList.remove('behind', 'running');
        pane.running = false;
        maybeAllDone();
      } else if (m.type === 'error') {
        pane.meta.textContent = 'error';
        pane.el.classList.remove('running');
        say(`${pane.def.name}: ${m.message}`, 'error');
        pane.running = false;
        if (!pane.ready) reject(new Error(m.message));
        maybeAllDone();
      }
    };
    w.postMessage({ type: 'load' });
  });
}

function showLag(pane) {
  if (!pane.running) return;
  pane.meta.textContent = pane.lag > 1.5 ? `listening · ${pane.lag.toFixed(1)} s behind` : 'listening';
  pane.el.classList.toggle('behind', pane.lag > 3);
}

// ---------- sources ----------

/** Sends a 16 kHz piece to every running engine. */
function toEngines(samples) {
  if (hushed() && !source?.separating) { samples.fill(0); hushedSamples += samples.length; }
  const list = [...panes.values()].filter((p) => p.running);
  list.forEach((p, i) => {
    const copy = i === list.length - 1 ? samples : samples.slice();
    p.worker.postMessage({ type: 'audio', samples: copy }, [copy.buffer]);
  });
}

async function start(kind, file) {
  if (source) stop();
  if (vocalsOnly) { try { await loadSeparator(); } catch { return; } }
  const ready = [...panes.values()].filter((p) => p.ready);
  if (!ready.length) return;
  for (const p of ready) {
    p.seg = new Segmenter();
    p.lang = new LangTracker();
    p.running = true;
    p.el.classList.add('running');
    p.lag = 0;
    p.meta.textContent = 'listening';
    p.byKey = new Map();
    p.worker.postMessage({ type: 'start', keywords: $('#keywords').value, dir });
    if (p.count) addDivider(p);
  }
  let el = null;
  if (kind === 'file') {
    el = document.createElement('audio');
    el.controls = true;
    $('#player').replaceChildren(el);
    $('#player').hidden = false;
  }
  // with the separator, the source's stereo goes to it, and its vocals to the engines (sep.onmessage)
  const separating = vocalsOnly && sep.ready;
  const r = separating ? ++sep.run : 0;
  try {
    const s = await startSource(kind, {
      file, mediaEl: el, gain: gainFactor(),
      onSamples: toEngines,
      onStereo: separating ? (l, rr) => {
        if (hushed()) { l.fill(0); rr.fill(0); hushedSamples += l.length; }
        sep.worker.postMessage({ type: 'audio', l, r: rr }, [l.buffer, rr.buffer]);
      } : null,
      onEnd: () => endSource(),
    });
    if (separating) {
      sep.worker.postMessage({ type: 'start', run: r, rate: s.rate });
      sep.running = r; sep.lag = 0; vocalQueue.length = 0;
      showSepLag();
    }
    source = { kind, separating, ...s };
    setRunning(true);
    const m = s.mic;
    if (m?.processing.length) say(`Listening to ${m.label || 'the microphone'}, but the browser kept ${m.processing.join(', ')} on, which filters out sound from speakers. For audio on this device use Tab; otherwise try another microphone or turn off the system's voice mode.`, 'error');
    else if (kind === 'mic' && speaker.on) say(`Listening to ${m?.label || 'the microphone'}. ${micEchoText()}`);
    else say(kind === 'mic' ? `Listening to ${m?.label || 'the microphone'}.` : kind === 'tab' ? 'Listening to the shared tab.' : `Playing ${file.name}.`);
  } catch (err) {
    for (const p of ready) { p.worker.postMessage({ type: 'stop' }); }
    if (separating) { sep.worker.postMessage({ type: 'stop' }); sep.running = 0; }
    $('#player').hidden = true;
    say(err?.name === 'NotAllowedError' ? 'Permission was refused.' : String(err?.message || err), 'error');
  }
}

/** The source ended by itself, or Stop: the engines finish what they heard. */
function endSource() {
  if (!source) return;
  source.stop();
  const separating = source.separating;
  source = null;
  // the separator still holds the last seconds: the engines end once it sends them ('done')
  if (separating) sep.worker.postMessage({ type: 'end' });
  else for (const p of panes.values()) if (p.running) p.worker.postMessage({ type: 'end' });
  setRunning(false);
  $('#player').hidden = true;
  say('Finishing the last words…');
}

function stop() { endSource(); }

function maybeAllDone() {
  if (![...panes.values()].some((p) => p.running) && !source) { say(''); setRunning(false); }
}

function addDivider(pane) {
  const d = document.createElement('div');
  d.className = 'divider';
  pane.lines.append(d);
}

/** The captions as plain text: each line's time, what was said, and its translation, column by column. */
function transcriptText() {
  const now = new Date();
  const out = [`Oye transcript, ${now.toLocaleString()}`];
  for (const p of panes.values()) {
    const rows = [...p.lines.children];
    if (!rows.some((r) => r.classList.contains('line'))) continue;
    if (panes.size > 1) out.push('', `== ${p.def.name} ==`);
    out.push('');
    for (const r of rows) {
      if (r.classList.contains('divider')) { out.push('----', ''); continue; }
      const t = r.querySelector('time').textContent;
      const said = r.querySelector('.es span').textContent;
      const en = r.querySelector('.en');
      const tr = en.classList.contains('pending') ? '(not translated yet)' : en.textContent;
      const pad = ' '.repeat(t.length + 3);
      out.push(`[${t}] ${LANGS[r.dataset.from]?.code ?? ''}: ${said}`, `${pad}${LANGS[r.dataset.to]?.code ?? ''}: ${tr}`, '');
    }
  }
  return out.length > 1 ? out.join('\n').replace(/\n----\n\n$/, '\n') : '';
}

const srtTime = (s) => {
  const ms = Math.max(0, Math.round(s * 1000));
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};

/**
 * The captions as SubRip subtitles, from the first column with lines: the translation, and with
 * `both` what was said under it. A line shows from its start until the next one starts, at most as
 * long as it takes to say (Granite's pieces carry their length). Times are the audio's own: a file's
 * subtitles line up with the file. Later listening sessions follow on after the one before, 2 s on;
 * typed lines have no time and are left out.
 */
function subtitlesText(both = false) {
  const p = [...panes.values()].find((q) => q.lines.querySelector('.line:not(.typed)'));
  if (!p) return '';
  const sessions = [[]];
  for (const r of p.lines.children) {
    if (r.classList.contains('divider')) { if (sessions.at(-1).length) sessions.push([]); continue; }
    if (!r.classList.contains('line') || r.classList.contains('typed')) continue;
    const en = r.querySelector('.en');
    sessions.at(-1).push({
      t: Number(r.dataset.t) || 0, dur: Number(r.dataset.dur) || 0,
      tr: en.classList.contains('pending') ? '' : en.textContent.trim(), said: r.querySelector('.es span').textContent.trim(),
    });
  }
  const out = [];
  let offset = 0, n = 0;
  for (const lines of sessions) {
    let end = offset;
    let prev = -Infinity;
    lines.forEach((l, i) => {
      // lines cut close together keep at least 0.3 s each, pushing the next one on a little
      const start = Math.max(offset + l.t, prev + 0.05);
      const words = (l.said || l.tr).split(/\s+/).length;
      const say = l.dur || Math.min(8, Math.max(1.5, 0.8 + words * 0.4));
      const next = lines[i + 1] ? offset + lines[i + 1].t : Infinity;
      const stop = Math.max(start + 0.3, Math.min(start + say, next - 0.05));
      prev = stop;
      end = Math.max(end, stop);
      const text = [l.tr || l.said, both && l.tr && l.said ? l.said : ''].filter(Boolean).join('\n');
      if (text) out.push(`${++n}\n${srtTime(start)} --> ${srtTime(stop)}\n${text}\n`);
    });
    offset = end + 2;
  }
  return out.join('\n');
}

function downloadTranscript(kind = 'txt') {
  const text = kind === 'txt' ? transcriptText() : subtitlesText(kind === 'srt-both');
  if (!text) { say('Nothing to download yet.'); return; }
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 16).replace('T', '-').replace(':', '');
  a.href = URL.createObjectURL(new Blob([text], { type: kind === 'txt' ? 'text/plain;charset=utf-8' : 'application/x-subrip;charset=utf-8' }));
  a.download = kind === 'txt' ? `oye-transcript-${stamp}.txt` : `oye-subtitles-${stamp}${kind === 'srt-both' ? '-both' : ''}.srt`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

function showDir() {
  const [a, b] = dir.split('-');
  $('#dirBtn').textContent = dir === 'auto' ? 'español ⇄ English' : `${LANGS[a].name} → ${LANGS[b].name}`;
  $('#dirBtn').title = dir === 'auto'
    ? 'Each line is translated into the other language, from what it is in (d to change)'
    : 'Which way to translate (d to change)';
  $('#srcLabel').textContent = dir === 'auto' ? 'Said' : LANGS[a].code;
  document.documentElement.dataset.dir = dir;
  $('#langSel').value = persian() ? 'fa' : 'es';
  $('#rewriteOpt').disabled = persian();
  $('#typeBox').placeholder = persian() ? 'Type in Persian to translate it' : 'Type in English or Spanish to translate it';
}

/** Changes the direction: automatic, es-en or en-es. The translator loads any pair it lacks; Granite takes it at its next start. */
async function setDir(d) {
  if (d === dir || source || !DIRS.includes(d)) return;
  if (persian() !== persian(d)) return setLanguage(d);
  dir = d;
  localStorage.setItem('oye-dir', dir);
  showDir();
  if (translator) {
    say('Loading the translator…');
    try { await addPairs(); say(''); } catch { /* said already */ }
  }
}
// Persian goes one way, and its models are a big download: the button opens the menu instead
const ES_DIRS = DIRS.filter((d) => !persian(d));
const turnDir = (e) => { if (persian()) { e?.stopPropagation?.(); setMenuOpen(true); } else setDir(ES_DIRS[(ES_DIRS.indexOf(dir) + 1) % ES_DIRS.length]); };

/** Between Spanish and Persian: each has its own engines and translator, and a GPU has no room for both. */
function setLanguage(d) {
  const busy = source || [...panes.values()].some((p) => p.running);
  const lines = [...panes.values()].some((p) => p.count);
  if (busy || (lines && !confirm('Changing the language clears the captions. Go on?'))) { showDir(); return; }
  speaker.stop();
  for (const k of [...panes.keys()]) dropEngine(k);
  dropRewriter();
  dir = d;
  localStorage.setItem('oye-dir', dir);
  showDir();
  buildMenu();
  if ($('#rewriteOpt').checked) loadRewriter();
  for (const k of active()) bringUp(k);
}

function setRunning(on) {
  $('#dirBtn').disabled = on;
  $('#langSel').disabled = on || [...panes.values()].some((p) => p.running);
  // the separator is in or out for a whole run: locked until every engine has finished
  $('#vocals').disabled = on || [...panes.values()].some((p) => p.running) || !!sep.running;
  setEngineToggles();
  for (const b of ['#micBtn', '#tabBtn']) $(b).hidden = on;
  $('#fileBtn').hidden = on;
  $('#stopBtn').hidden = !on;
}

function enableSources() {
  $('#keywords').hidden = !panes.get('granite')?.ready;
  const any = [...panes.values()].some((p) => p.ready);
  for (const b of ['#micBtn', '#tabBtn']) $(b).disabled = !any;
  $('#file').disabled = !any;
  $('#fileBtn').classList.toggle('disabled', !any);
  if (!navigator.mediaDevices?.getDisplayMedia) $('#tabBtn').hidden = true;
}

// ---------- input gain and level ----------

const gainDb = () => Number($('#gain').value);
const gainFactor = () => 10 ** (gainDb() / 20);
function showGain() { $('#gainOut').textContent = `${gainDb() > 0 ? '+' : ''}${gainDb()} dB`; }
$('#gain').value = localStorage.getItem('oye-gain') || '0';
showGain();
$('#gain').addEventListener('input', () => {
  showGain();
  localStorage.setItem('oye-gain', String(gainDb()));
  source?.setGain(gainFactor());
});

// a scrolling waveform of the last few seconds: each column the peak of one frame, the dashed
// line the level the line cutter calls quiet, red where the signal clips
const scope = $('#scope'), sctx = scope.getContext('2d');
const peaks = new Float32Array(160);
let wave = null, peakHold = 0, lastDraw = 0;
// with the separator the engines hear its vocals, which come a window at a time: they are played
// out of this queue at real time, so the waveform shows what the engines hear, seconds late
const vocalQueue = [];
function vocalPeak(n) {
  let p = 0;
  while (n > 0 && vocalQueue.length) {
    const q = vocalQueue[0], k = Math.min(n, q.length);
    for (let i = 0; i < k; i++) p = Math.max(p, Math.abs(q[i]));
    if (k === q.length) vocalQueue.shift(); else vocalQueue[0] = q.subarray(k);
    n -= k;
  }
  return p;
}
function drawScope(t) {
  $('.level').classList.toggle('hushed', hushed());
  const dpr = devicePixelRatio || 1, w = scope.clientWidth, h = scope.clientHeight;
  if (scope.width !== Math.round(w * dpr)) { scope.width = Math.round(w * dpr); scope.height = Math.round(h * dpr); }
  const W = scope.width, H = scope.height, cols = peaks.length;
  const dt = Math.min(0.1, Math.max(0, (t - lastDraw) / 1000)); lastDraw = t;
  if (sep.running && (source?.separating || vocalQueue.length)) {
    const p = vocalPeak(Math.round(dt * 16000));
    peaks.copyWithin(0, 1); peaks[cols - 1] = p;
    peakHold = Math.max(p, peakHold * 0.97);
  } else if (source?.analyser) {
    wave ??= new Float32Array(source.analyser.fftSize);
    source.analyser.getFloatTimeDomainData(wave);
    let p = 0; for (let i = 0; i < wave.length; i++) p = Math.max(p, Math.abs(wave[i]));
    peaks.copyWithin(0, 1); peaks[cols - 1] = p;
    peakHold = Math.max(p, peakHold * 0.97);
  } else { peaks.fill(0); peakHold = 0; }
  sctx.clearRect(0, 0, W, H);
  const cw = W / cols, mid = H / 2;
  for (let i = 0; i < cols; i++) {
    // a square-root scale, so quiet speech still shows
    const v = Math.sqrt(Math.min(1, peaks[i]));
    sctx.fillStyle = peaks[i] >= 0.99 ? '#ff6b5e' : peaks[i] < 0.01 ? '#4a505c' : '#ffb547';
    const hh = Math.max(1, v * (H - 2) / 2);
    sctx.fillRect(i * cw, mid - hh, Math.max(1, cw - 0.5 * dpr), hh * 2);
  }
  const q = Math.sqrt(0.01) * (H - 2) / 2;
  sctx.strokeStyle = 'rgba(255,255,255,0.18)'; sctx.setLineDash([3 * dpr, 3 * dpr]); sctx.lineWidth = dpr;
  sctx.beginPath(); sctx.moveTo(0, mid - q); sctx.lineTo(W, mid - q); sctx.moveTo(0, mid + q); sctx.lineTo(W, mid + q); sctx.stroke();
  sctx.setLineDash([]);
  scope.title = source ? `${source.separating ? 'Vocals' : 'Input'} peak ${peakHold > 0 ? (20 * Math.log10(peakHold)).toFixed(0) : '-inf'} dBFS${peakHold < 0.03 ? ' (very quiet: raise the gain)' : peakHold >= 0.99 ? ' (clipping: lower the gain)' : ''}` : 'Input level, as the models hear it';
  requestAnimationFrame(drawScope);
}
requestAnimationFrame(drawScope);

// ---------- vocals only: the separator ----------

const sep = { worker: null, ready: false, loading: null, run: 0, running: 0, lag: 0 };
let vocalsOnly = localStorage.getItem('oye-vocals') === '1';

/** Loads the separator once; resolves when it is ready. */
function loadSeparator() {
  if (sep.loading) return sep.loading;
  sep.worker = new Worker(params.get('separatorWorker') || './separator-worker.js', { type: 'module' });
  say('Loading the vocal separator…');
  sep.loading = new Promise((resolve, reject) => {
    sep.worker.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'progress') say(`Loading the vocal separator: ${fmtBytes(m.loaded)} of ${fmtBytes(m.total)}`);
      else if (m.type === 'ready') {
        sep.ready = true; sep.device = m.device;
        $('#vocalsBox').title = `Vocals only: the singing or talking is taken out of the music before the engines hear it, with Kim Vocal 2 on ${m.device === 'webgpu' ? 'the GPU' : 'the CPU (WASM), which may not keep up'}. The captions come about 3 s later.`;
        if (!source) say(`Vocals only: the engines hear the voice without the music (on ${m.device === 'webgpu' ? 'WebGPU' : 'WASM'}), about 3 s late.`);
        resolve();
      } else if (m.type === 'vocals') {
        if (m.run !== sep.running) return;
        vocalQueue.push(m.samples.slice());
        if (vocalQueue.length > 50) vocalQueue.shift();   // a hidden tab draws nothing
        toEngines(m.samples);
      } else if (m.type === 'lag') { if (m.run === sep.running) { sep.lag = m.lag; showSepLag(); } }
      else if (m.type === 'done') {
        if (m.run !== sep.running) return;
        sep.running = 0;
        for (const p of panes.values()) if (p.running) p.worker.postMessage({ type: 'end' });
        showSepLag();
        setRunning(!!source);
      } else if (m.type === 'error') {
        say(`Vocal separator: ${m.message}`, 'error');
        if (!sep.ready) {
          sep.worker.terminate(); sep.worker = null; sep.loading = null;
          setVocals(false);
          reject(new Error(m.message));
        } else if (sep.running) {
          // the run can't go on without it: the engines finish what they heard
          sep.running = 0;
          if (source) { source.stop(); source = null; $('#player').hidden = true; }
          for (const p of panes.values()) if (p.running) p.worker.postMessage({ type: 'end' });
          setRunning(false);
        }
      }
    };
  });
  sep.worker.postMessage({ type: 'load', device: params.get('separatorDevice') || undefined });
  return sep.loading;
}

// how far the separator is behind, beyond its own delay, as a pane shows its lag
function showSepLag() {
  const behind = sep.running ? sep.lag : 0;
  $('#vocalsLabel').textContent = behind > 1.5 ? `Vocals only · ${behind.toFixed(1)} s behind` : 'Vocals only';
  $('#vocalsBox').classList.toggle('behind', behind > 3);
}

function setVocals(on) {
  vocalsOnly = on;
  $('#vocals').checked = on;
  localStorage.setItem('oye-vocals', on ? '1' : '0');
  if (on) loadSeparator().catch(() => {});
  else if (!source) say('');
}
$('#vocals').checked = vocalsOnly;
$('#vocals').addEventListener('change', (e) => setVocals(e.target.checked));
if (vocalsOnly) loadSeparator().catch(() => {});

// ---------- engines menu ----------

let wanted = new Set((params.get('engines') || localStorage.getItem('oye-engines') || 'voxtral').split(',').filter((k) => ENGINES[k] && !ENGINES[k].lang));
/** The engines in use: Persian has one, Spanish those ticked in the menu. */
const active = () => (persian() ? ['persian'] : [...wanted]);
function saveWanted() { localStorage.setItem('oye-engines', [...wanted].join(',')); }

function buildMenu() {
  const box = $('#engines');
  box.replaceChildren();
  for (const [key, def] of Object.entries(ENGINES)) {
    if (!!def.lang !== persian()) continue;
    const row = document.createElement('label');
    row.className = 'engine';
    row.innerHTML = '<input type="checkbox"><span class="name"></span><span class="size"></span><span class="what"></span>';
    const cb = row.querySelector('input');
    cb.value = key;
    cb.checked = active().includes(key);
    cb.hidden = persian();   // the only one: nothing to choose
    row.querySelector('.name').textContent = def.name;
    row.querySelector('.size').textContent = def.size;
    row.querySelector('.what').textContent = def.what;
    cb.addEventListener('change', () => {
      if (cb.checked) { wanted.add(key); bringUp(key); } else { wanted.delete(key); dropEngine(key); }
      saveWanted();
    });
    box.append(row);
  }
}

// keep a popover on screen where the toolbar wraps and its button sits near the left edge
function onScreen(m) {
  m.style.transform = '';
  const r = m.getBoundingClientRect();
  if (r.left < 8) m.style.transform = `translateX(${8 - r.left}px)`;
}
function setMenuOpen(open) {
  const m = $('#moreMenu');
  m.hidden = !open;
  $('#moreBtn').setAttribute('aria-expanded', String(open));
  if (open) onScreen(m);
}
$('#moreBtn').addEventListener('click', (e) => { e.stopPropagation(); setSaveOpen(false); setMenuOpen($('#moreMenu').hidden); });
addEventListener('click', (e) => { if (!e.target.closest('.menu')) setMenuOpen(false); });

async function bringUp(key) {
  const jobs = [loadEngine(key).then(enableSources)];
  if (ENGINES[key].translates) jobs.push(loadTranslator());
  say(`Loading ${ENGINES[key].name}. The first time downloads ${ENGINES[key].size}; after that it loads from this device.`);
  const res = await Promise.allSettled(jobs);
  // 'Ready' once every engine asked for is up, so a comparison starts with both
  const all = active().every((k) => panes.get(k)?.ready) && (!translator || await translatorReady.then(() => true, () => false));
  if (res.every((r) => r.status === 'fulfilled') && all && !source) say('Ready. Pick a source: the microphone, a tab playing a video or song, or a file.');
}

function dropEngine(key) {
  const p = panes.get(key);
  if (!p) return;
  p.worker?.terminate();
  p.el.remove();
  panes.delete(key);
  updateLayout();
  enableSources();
  if (![...panes.values()].some((q) => ENGINES[q.key].translates) && translator) {
    translator.terminate(); translator = null; translatorReady = null;
    loadedPairs.clear(); translations.clear();
  }
}

$('#rewriteModel').value = localStorage.getItem('oye-rewrite-model') || '2b';
showRewriteSize();
// the select sits inside the option's label: a click on it mustn't tick the box
$('#rewriteModel').addEventListener('click', (e) => e.preventDefault(), true);
$('#rewriteModel').addEventListener('mousedown', (e) => e.stopPropagation());
$('#rewriteModel').addEventListener('change', () => {
  localStorage.setItem('oye-rewrite-model', rewriteModel());
  showRewriteSize();
  if (rewriter) { dropRewriter(); loadRewriter(); }
});
$('#rewriteOpt').checked = localStorage.getItem('oye-rewrite') === '1' || params.get('rewrite') === '1';
$('#rewriteOpt').addEventListener('change', (e) => {
  localStorage.setItem('oye-rewrite', e.target.checked ? '1' : '0');
  if (e.target.checked) loadRewriter(); else dropRewriter();
});
if ($('#rewriteOpt').checked && (navigator.gpu || params.has('nogpucheck'))) loadRewriter();

function setEngineToggles() { for (const cb of document.querySelectorAll('#engines input')) cb.disabled = !!source; }

// ---------- controls ----------

$('#micBtn').addEventListener('click', () => start('mic'));
$('#tabBtn').addEventListener('click', () => start('tab'));
$('#file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) start('file', f); });
$('#stopBtn').addEventListener('click', stop);
$('#dirBtn').addEventListener('click', turnDir);
$('#langSel').addEventListener('change', (e) => setDir(e.target.value === 'fa' ? 'fa-en' : 'auto'));
$('#keywords').addEventListener('change', (e) => { for (const p of panes.values()) if (p.key === 'granite' && p.ready) p.worker.postMessage({ type: 'keywords', keywords: e.target.value }); });
function setSaveOpen(open) { $('#saveMenu').hidden = !open; $('#saveBtn').setAttribute('aria-expanded', String(open)); if (open) onScreen($('#saveMenu')); }
$('#saveBtn').addEventListener('click', (e) => { e.stopPropagation(); setMenuOpen(false); setSaveOpen($('#saveMenu').hidden); });
for (const b of document.querySelectorAll('#saveMenu [data-kind]')) b.addEventListener('click', () => { setSaveOpen(false); downloadTranscript(b.dataset.kind); });
addEventListener('click', (e) => { if (!e.target.closest('#saveWrap')) setSaveOpen(false); });
$('#speakBtn').addEventListener('click', () => setSpeak(!speaker.on));
for (const lang of ['es', 'en']) {
  $(`#voice-${lang}`).addEventListener('change', (e) => { speaker.voice[lang] = e.target.value; localStorage.setItem(voiceKey(speakEngine, lang), e.target.value); });
}
$('#speakRate').value = String(speaker.rate);
$('#speakRateOut').textContent = `${speaker.rate.toFixed(1)}×`;
$('#speakRate').addEventListener('input', (e) => {
  speaker.rate = Number(e.target.value);
  $('#speakRateOut').textContent = `${speaker.rate.toFixed(1)}×`;
  localStorage.setItem('oye-speak-rate', e.target.value);
});
// tap a translation to hear it, read aloud on or off
// tap a line's translation to hear it, or what was said under it to hear that, in its own language
$('#panes').addEventListener('click', (e) => {
  if (getSelection().toString()) return;
  const en = e.target.closest('.line .en'), said = e.target.closest('.line .es span');
  const el = en || said;
  if (!el || el.classList.contains('pending') || !el.textContent.trim() || el.textContent === '…') return;
  const row = el.closest('.line');
  if (said && row.dataset.from === 'fa' && (speakEngine !== 'system' || !systemVoices.voices('fa').length)) { say('There is no Persian voice to read this with.'); return; }
  speaker.stop();
  speaker.say(el.textContent, en ? row.dataset.to : row.dataset.from, { row, part: en ? 'tr' : 'said' });
});

// ---------- typed lines: type in either language, it is translated into the other ----------

async function translateTyped(text) {
  text = text.trim();
  const pane = panes.values().next().value;
  if (!text || !pane) { if (!pane) say('Load an engine first: its column holds the lines.'); return false; }
  // a typed line is in whatever language it is written in; where that can't be told, the
  // listener's language (the one translations are shown in), English in automatic
  if (persian() !== isPersian(text)) { say(persian() ? 'Persian is translated to English only: type in Persian.' : 'To translate Persian, pick it as the language in the ⋯ menu.'); return false; }
  const from = persian() ? 'fa' : detect(text).lang || (dir === 'auto' ? 'en' : dir.split('-')[1]);
  const pair = `${from}-${other(from)}`;
  try {
    await loadTranslator();
    if (!loadedPairs.has(pair)) { say('Loading the translator…'); await addPairs([pair]); say(''); }
  } catch { return false; }
  const enEl = addLine(pane, text, 0, null, from);
  const row = enEl.parentElement;
  row.classList.add('typed');
  row.querySelector('time').textContent = '✎';
  scrollDown(pane);
  translate(text, false, (tr) => {
    enEl.textContent = tr || '–'; enEl.classList.remove('pending');
    if (!tr) return;
    if (!refine(row, text, tr, from, () => finished(pane, row))) finished(pane, row);
  }, from);
  return true;
}
$('#typeForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const box = $('#typeBox');
  if (await translateTyped(box.value)) box.value = '';
  box.focus();
});
$('#pauseMic').checked = pauseMic;
$('#pauseMic').addEventListener('change', (e) => { pauseMic = e.target.checked; localStorage.setItem('oye-pause-mic', pauseMic ? '1' : '0'); });
$('#speakEngine').addEventListener('change', (e) => setSpeakEngine(e.target.value));
if (systemVoices.available()) speechSynthesis.addEventListener?.('voiceschanged', fillVoices);
// a saved Supertonic loads with the page; its sound starts on the first click (autoplay rules)
setSpeakEngine(speakEngine);
addEventListener('pointerdown', () => { if (speakEngine !== 'system' && VOICES[speakEngine].loaded) VOICES[speakEngine].load(); }, { once: true });
setSpeak(localStorage.getItem('oye-speak') === '1' && speaker.backend.available());
$('#clearBtn').addEventListener('click', () => { speaker.stop(); for (const p of panes.values()) { p.lines.replaceChildren(); p.count = 0; } });
$('#showEs').addEventListener('change', (e) => document.body.classList.toggle('no-es', !e.target.checked));
// captions centred (the default, as subtitles are) or left-aligned (easier to read a long transcript)
const ALIGN_ICON = {
  center: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M7 10h10M4 14h16M8 18h8"/></svg>',
  left: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 10h10M4 14h16M4 18h8"/></svg>',
};
function setAlign(a) {
  document.body.dataset.align = a;
  $('#alignBtn').innerHTML = ALIGN_ICON[a];
  $('#alignBtn').title = a === 'center' ? 'Captions centred: click to left-align' : 'Captions left-aligned: click to centre';
  localStorage.setItem('oye-align', a);
}
setAlign(params.get('align') || localStorage.getItem('oye-align') || 'center');
$('#alignBtn').addEventListener('click', () => setAlign(document.body.dataset.align === 'center' ? 'left' : 'center'));
const SIZES = ['s', 'm', 'l', 'xl'];
let size = Math.max(0, SIZES.indexOf(localStorage.getItem('oye-size') || 'm'));
document.body.dataset.size = SIZES[size];
$('#sizeBtn').addEventListener('click', () => { size = (size + 1) % SIZES.length; document.body.dataset.size = SIZES[size]; localStorage.setItem('oye-size', SIZES[size]); });
addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea') && e.target.type !== 'checkbox') return;
  if (e.key === ' ' && source) { e.preventDefault(); stop(); }
  else if (e.key === 'm' && !$('#micBtn').disabled && !source) start('mic');
  else if (e.key === 't' && !$('#tabBtn').disabled && !source) start('tab');
  else if (e.key === 'f' && !$('#file').disabled && !source) $('#file').click();
  else if (e.key === 'd' && !source) { e.preventDefault(); turnDir(); }
  else if (e.key === 'r') setSpeak(!speaker.on);
  else if (e.key === 'Escape') { setMenuOpen(false); setSaveOpen(false); }
});

// commit a line after a pause in the speech
setInterval(() => {
  for (const p of panes.values()) {
    if (!p.running) continue;
    const list = p.seg.tick(now());
    if (list.length) { commitLines(p, list); setLive(p, '', ''); }
  }
}, 200);

showDir();
buildMenu();
if (!navigator.gpu && !params.has('nogpucheck')) say('This browser has no WebGPU, which the speech models need. Use Chrome or Edge on a desktop, or Safari 26.', 'error');
else for (const k of active()) bringUp(k);
if ('serviceWorker' in navigator && !params.has('nosw')) navigator.serviceWorker.register('./sw.js');

// for the smoke test
window.oye = { subtitlesText, translateTyped, get hushedSamples() { return hushedSamples; }, speaker, voices: VOICES, setSpeakEngine, get rewriterReady() { return rewriterReady; }, panes, transcriptText, start, stop, peaks, setDir, sep, get dir() { return dir; }, get source() { return source; } };
