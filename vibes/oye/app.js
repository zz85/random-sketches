/*
 * app.js - Oye: the page. One source (microphone, a tab's sound, a file) feeds every engine that is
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
 */
import { startSource } from './audio.js';
import { Segmenter } from './segment.js';

const ENGINES = {
  voxtral: {
    name: 'Voxtral Realtime + OPUS-MT', what: 'Streams words as they are spoken, about half a second behind; a small translator turns each line into English.',
    size: '2.9 GB', worker: './voxtral-worker.js', stream: true,
  },
  granite: {
    name: 'Granite Speech 5.0', what: 'Reads a few seconds at a time and translates each piece itself: lines show 3 to 10 s after they are said. Takes keywords to listen for.',
    size: '1.7 GB', worker: './granite-worker.js', stream: false,
  },
};

const $ = (s) => document.querySelector(s);
const statusEl = $('#status');
const say = (msg, cls = '') => { statusEl.textContent = msg; statusEl.className = cls; };
const fmtTime = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const fmtBytes = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : `${Math.round(b / 1e6)} MB`);
const now = () => performance.now() / 1000;
const params = new URLSearchParams(location.search);

let translator = null, translatorReady = null;
const translations = new Map();   // job id -> callback
let jobId = 0;
let source = null;   // { kind, stop, element? }
const panes = new Map();   // engine key -> pane

// ---------- translator (shared by the streaming engines) ----------

function loadTranslator() {
  if (translatorReady) return translatorReady;
  translator = new Worker(params.get('translator') || './translate-worker.js', { type: 'module' });
  translatorReady = new Promise((resolve, reject) => {
    translator.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'ready') resolve();
      else if (m.type === 'error') { reject(new Error(m.message)); say(`Translator: ${m.message}`, 'error'); }
      else if (m.type === 'translation') { const cb = translations.get(m.id); translations.delete(m.id); cb?.(m.en, m); }
    };
  });
  translator.postMessage({ type: 'load' });
  return translatorReady;
}

function translate(text, draft, cb) {
  const id = ++jobId;
  translations.set(id, cb);
  translator.postMessage({ type: 'translate', id, text, draft });
  return id;
}

// ---------- panes ----------

function makePane(key) {
  const def = ENGINES[key];
  const el = document.createElement('section');
  el.className = 'pane';
  el.innerHTML = `<h2><span class="name"></span><span class="meta"></span></h2><div class="lines"></div><div class="live"><div class="en"></div><div class="es"></div></div>`;
  el.querySelector('.name').textContent = def.name;
  $('#panes').append(el);
  const pane = {
    key, def, el, worker: null, ready: false, lines: el.querySelector('.lines'), live: el.querySelector('.live'),
    meta: el.querySelector('.meta'), seg: new Segmenter(), lastDraft: 0, draftFor: '', count: 0, lag: 0,
  };
  panes.set(key, pane);
  updateLayout();
  return pane;
}

function updateLayout() { $('#panes').dataset.n = String(panes.size); }

/** Adds a caption line; returns its element so its English can be filled in later. */
function addLine(pane, es, t, en = null) {
  const atBottom = isAtBottom(pane);
  const row = document.createElement('div');
  row.className = 'line';
  row.innerHTML = `<div class="en"></div><div class="es"><time></time><span></span></div>`;
  row.querySelector('time').textContent = fmtTime(t);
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
    const enEl = addLine(pane, l.text, l.t);
    translate(l.text, false, (en) => { enEl.textContent = en; enEl.classList.remove('pending'); });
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
  translate(tail, true, (en) => { if (pane.draftFor === tail) setLive(pane, pane.seg.tail.trim(), en); });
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
      } else if (m.type === 'line') {
        // Granite: a piece's English, then the same piece again with its Spanish
        let row = pane.byKey?.get(m.key);
        if (!row) {
          pane.byKey ??= new Map();
          const enEl = addLine(pane, m.es ?? '', m.t, m.en);
          row = enEl.parentElement;
          pane.byKey.set(m.key, row);
          if (m.es == null) row.querySelector('.es span').textContent = '…';
        } else if (m.es != null) row.querySelector('.es span').textContent = m.es;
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

async function start(kind, file) {
  if (source) stop();
  const ready = [...panes.values()].filter((p) => p.ready);
  if (!ready.length) return;
  for (const p of ready) {
    p.seg = new Segmenter();
    p.running = true;
    p.el.classList.add('running');
    p.lag = 0;
    p.meta.textContent = 'listening';
    p.byKey = new Map();
    p.worker.postMessage({ type: 'start', keywords: $('#keywords').value });
    if (p.count) addDivider(p);
  }
  let el = null;
  if (kind === 'file') {
    el = document.createElement('audio');
    el.controls = true;
    $('#player').replaceChildren(el);
    $('#player').hidden = false;
  }
  try {
    const s = await startSource(kind, {
      file, mediaEl: el, gain: gainFactor(),
      onSamples: (samples) => {
        const list = [...panes.values()].filter((p) => p.running);
        list.forEach((p, i) => {
          const copy = i === list.length - 1 ? samples : samples.slice();
          p.worker.postMessage({ type: 'audio', samples: copy }, [copy.buffer]);
        });
      },
      onEnd: () => endSource(),
    });
    source = { kind, ...s };
    setRunning(true);
    say(kind === 'mic' ? 'Listening to the microphone.' : kind === 'tab' ? 'Listening to the shared tab.' : `Playing ${file.name}.`);
  } catch (err) {
    for (const p of ready) { p.worker.postMessage({ type: 'stop' }); }
    $('#player').hidden = true;
    say(err?.name === 'NotAllowedError' ? 'Permission was refused.' : String(err?.message || err), 'error');
  }
}

/** The source ended by itself, or Stop: the engines finish what they heard. */
function endSource() {
  if (!source) return;
  source.stop();
  source = null;
  for (const p of panes.values()) if (p.running) p.worker.postMessage({ type: 'end' });
  setRunning(false);
  $('#player').hidden = true;
  say('Finishing the last words…');
}

function stop() { endSource(); }

function maybeAllDone() {
  if (![...panes.values()].some((p) => p.running) && !source) say('');
}

function addDivider(pane) {
  const d = document.createElement('div');
  d.className = 'divider';
  pane.lines.append(d);
}

function setRunning(on) {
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
let wave = null, peakHold = 0;
function drawScope() {
  const dpr = devicePixelRatio || 1, w = scope.clientWidth, h = scope.clientHeight;
  if (scope.width !== Math.round(w * dpr)) { scope.width = Math.round(w * dpr); scope.height = Math.round(h * dpr); }
  const W = scope.width, H = scope.height, cols = peaks.length;
  if (source?.analyser) {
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
  scope.title = source ? `Input peak ${peakHold > 0 ? (20 * Math.log10(peakHold)).toFixed(0) : '-inf'} dBFS${peakHold < 0.03 ? ' (very quiet: raise the gain)' : peakHold >= 0.99 ? ' (clipping: lower the gain)' : ''}` : 'Input level, as the models hear it';
  requestAnimationFrame(drawScope);
}
requestAnimationFrame(drawScope);

// ---------- start screen ----------

function buildStart() {
  const box = $('#engines');
  const keys = Object.keys(ENGINES);
  for (const key of keys) {
    const def = ENGINES[key];
    const row = $('#engineTpl').content.firstElementChild.cloneNode(true);
    const cb = row.querySelector('input');
    cb.value = key;
    cb.checked = (params.get('engines') || localStorage.getItem('oye-engines') || keys[0]).split(',').includes(key);
    row.querySelector('.name').textContent = def.name;
    row.querySelector('.what').textContent = def.what;
    row.querySelector('.size').textContent = def.size;
    if (keys.length === 1) cb.hidden = true;
    box.append(row);
  }
  const go = document.createElement('button');
  go.className = 'primary';
  go.textContent = 'Load';
  box.append(go);
  const noGpu = !navigator.gpu && !params.has('nogpucheck');
  if (noGpu) { $('#noGpu').hidden = false; go.disabled = true; }
  go.addEventListener('click', async () => {
    const chosen = [...box.querySelectorAll('input:checked')].map((c) => c.value);
    if (!chosen.length) return;
    $('#start').hidden = true;
    say('Downloading the models. The first time takes a while; after that they load from this device.');
    const jobs = chosen.map((k) => loadEngine(k).then(enableSources));
    if (chosen.some((k) => ENGINES[k].stream)) jobs.push(loadTranslator());
    localStorage.setItem('oye-engines', chosen.join(','));
    const res = await Promise.allSettled(jobs);
    const failed = res.filter((r) => r.status === 'rejected');
    if (failed.length < res.length) say(failed.length ? 'Some engines failed to load.' : 'Ready. Pick a source: the microphone, a tab playing a video or song, or a file.', failed.length ? 'error' : '');
  });
}

// ---------- controls ----------

$('#micBtn').addEventListener('click', () => start('mic'));
$('#tabBtn').addEventListener('click', () => start('tab'));
$('#file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) start('file', f); });
$('#stopBtn').addEventListener('click', stop);
$('#keywords').addEventListener('change', (e) => { for (const p of panes.values()) if (p.key === 'granite' && p.ready) p.worker.postMessage({ type: 'keywords', keywords: e.target.value }); });
$('#clearBtn').addEventListener('click', () => { for (const p of panes.values()) { p.lines.replaceChildren(); p.count = 0; } });
$('#showEs').addEventListener('change', (e) => document.body.classList.toggle('no-es', !e.target.checked));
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
});

// commit a line after a pause in the speech
setInterval(() => {
  for (const p of panes.values()) {
    if (!p.running) continue;
    const list = p.seg.tick(now());
    if (list.length) { commitLines(p, list); setLive(p, '', ''); }
  }
}, 200);

buildStart();
if ('serviceWorker' in navigator && !params.has('nosw')) navigator.serviceWorker.register('./sw.js');

// for the smoke test
window.oye = { panes, start, stop, peaks, get source() { return source; } };
