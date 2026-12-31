/*
 * speed.js - times the Persian engine on this device: the page's own workers (persian-worker.js and
 * gemma-worker.js), sharing the GPU as they do in Oye, fed a clip at normal speed.
 */
const SR = 16000, STEP = SR / 10, MAX_S = 90;
const params = new URLSearchParams(location.search);
const rate = Number(params.get('rate')) || 1;   // the smoke test feeds faster than real time
const $ = (s) => document.querySelector(s);
const state = (t, cls = '') => { $('#state').textContent = t; $('#state').className = cls; };
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : NaN; };
const sec = (ms) => (Number.isFinite(ms) ? `${(ms / 1000).toFixed(1)} s` : '–');

let speech, translator, loaded = null, results = null;

/** Starts a worker and loads its model; `onProgress(loaded, total)` in bytes. */
function boot(url, onProgress) {
  const w = new Worker(url, { type: 'module' });
  const files = new Map();
  const ready = new Promise((resolve, reject) => {
    w.onmessage = ({ data: m }) => {
      if (m.type === 'progress') {
        files.set(m.file || '', [m.loaded, m.total]);
        let l = 0, t = 0; for (const [a, b] of files.values()) { l += a; t += b; }
        onProgress(l, t);
      } else if (m.type === 'ready') resolve(m);
      else if (m.type === 'error') reject(new Error(m.message));
    };
    w.onerror = (e) => reject(new Error(e.message || `${url} did not start`));
  });
  w.postMessage({ type: 'load' });
  return { w, ready };
}

function load() {
  if (loaded) return loaded;
  const got = {};
  const show = (k) => (l, t) => { got[k] = `${k} ${(l / 1e9).toFixed(2)} of ${(t / 1e9).toFixed(2)} GB`; state(`Loading: ${Object.values(got).join(', ')}`); };
  const a = boot(params.get('persianWorker') || './persian-worker.js', show('speech'));
  const b = boot(params.get('gemmaWorker') || './gemma-worker.js', show('translator'));
  loaded = Promise.all([a.ready, b.ready]).then(([x, y]) => { speech = a.w; translator = b.w; return { speech: x, translator: y }; });
  loaded.catch(() => { a.w.terminate(); b.w.terminate(); loaded = null; });
  return loaded;
}

async function decode(bytes) {
  const buf = await new OfflineAudioContext(1, 1, SR).decodeAudioData(bytes);
  const n = Math.min(buf.length, MAX_S * SR), out = new Float32Array(n);
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) out[i] += d[i] / buf.numberOfChannels; }
  return out;
}

async function gpuName() {
  const a = await navigator.gpu?.requestAdapter();
  if (!a) return 'none';
  return [a.info?.vendor, a.info?.architecture, a.info?.description].filter(Boolean).join(' ') || 'unnamed';
}

/** Feeds the samples at normal speed; resolves to the pieces, lines and the furthest it fell behind. */
function measure(samples) {
  return new Promise((resolve, reject) => {
    const pieces = [], lines = [];
    let maxLag = 0, done = false, sentEnd = false, at = 0;
    const t0 = performance.now();
    const clock = () => (performance.now() - t0) * rate;   // ms of the clip's time
    const end = () => { if (done && lines.every((l) => l.en != null)) { clearInterval(timer); resolve({ pieces, lines, maxLag, seconds: samples.length / SR }); } };
    const fail = (m) => { clearInterval(timer); reject(new Error(m)); };
    speech.onmessage = ({ data: m }) => {
      if (m.type === 'piece') pieces.push(m);
      else if (m.type === 'said') {
        const l = { text: m.text, ended: (m.t + m.dur) * 1000, said: clock(), en: null };
        lines.push(l);
        translator.postMessage({ type: 'translate', id: lines.length - 1, text: m.text, draft: false, pair: 'fa-en' });
        draw(lines);
      } else if (m.type === 'status') { if (m.lag != null) maxLag = Math.max(maxLag, m.lag); }
      else if (m.type === 'done') { done = true; end(); }
      else if (m.type === 'error') fail(m.message);
    };
    translator.onmessage = ({ data: m }) => {
      if (m.type === 'error') { fail(m.message); return; }
      if (m.type !== 'translation') return;
      Object.assign(lines[m.id], { en: m.en, shown: clock(), ms: m.ms });
      draw(lines);
      end();
    };
    speech.postMessage({ type: 'start', dir: 'fa-en' });
    const timer = setInterval(() => {
      const due = Math.min(samples.length, Math.floor(clock() / 1000 * SR));
      while (at < due && (at + STEP <= due || due === samples.length)) {
        const s = samples.slice(at, Math.min(at + STEP, samples.length));
        at += s.length;
        speech.postMessage({ type: 'audio', samples: s }, [s.buffer]);
      }
      if (at >= samples.length && !sentEnd) { sentEnd = true; speech.postMessage({ type: 'end' }); }
      if (!done) state(at < samples.length ? `Listening: ${Math.round(at / SR)} of ${Math.round(samples.length / SR)} s` : 'Finishing the last lines…');
    }, 50);
  });
}

const cell = (tag, text, cls = '') => { const c = document.createElement(tag); c.textContent = text; c.className = cls; return c; };
function draw(lines) {
  const head = document.createElement('tr');
  head.append(cell('th', 'Line'), cell('th', 'Persian after'), cell('th', 'English after'));
  $('#lines').replaceChildren(head, ...lines.map((l) => {
    const tr = document.createElement('tr'), td = cell('td', l.en ?? '…');
    const fa = cell('span', l.text, 'fa'); fa.dir = 'auto'; td.append(fa);
    tr.append(td, cell('td', sec(l.said - l.ended), 'n'), cell('td', sec(l.shown - l.ended), 'n'));
    return tr;
  }));
}

function report(r, info, gpu) {
  const delay = median(r.lines.map((l) => l.shown - l.ended)), worst = Math.max(...r.lines.map((l) => l.shown - l.ended));
  const verdict = !r.lines.length ? 'It heard no speech in this recording.'
    : r.maxLag > 12 ? 'Too slow here: it falls behind the speech.'
      : delay <= 4000 ? 'Fast enough to follow live.' : delay <= 8000 ? 'Usable live, with a clear delay.' : 'It works, but too late to follow live.';
  $('#verdict').textContent = verdict;
  const rows = [
    ['English shows after the words end, typically', sec(delay)],
    ['at worst', r.lines.length ? sec(worst) : '–'],
    ['Persian shows after the words end, typically', sec(median(r.lines.map((l) => l.said - l.ended)))],
    ['Reading one piece of speech', sec(median(r.pieces.map((p) => p.ms)))],
    ['Translating one line', sec(median(r.lines.map((l) => l.ms)))],
    ['Furthest behind the sound', `${r.maxLag.toFixed(1)} s`],
    ['Loading, speech and translator', `${sec(info.speech.ms)}, ${sec(info.translator.ms)}`],
    ['GPU', gpu],
    ['Weights', `${info.speech.dtype}, ${info.translator.dtype}`],
  ];
  $('#summary').replaceChildren(...rows.map(([k, v]) => { const tr = document.createElement('tr'); tr.append(cell('th', k), cell('td', v)); return tr; }));
  results = { verdict, delayMs: delay, rows, lines: r.lines };
  $('#copy').hidden = false;
}

async function run(getBytes) {
  $('#run').disabled = $('#file').disabled = true;
  $('#verdict').textContent = ''; $('#summary').replaceChildren(); $('#lines').replaceChildren(); $('#copy').hidden = true;
  results = null;
  try {
    const samples = await decode(await getBytes());
    state('Loading the models…');
    const info = await load();
    const r = await measure(samples);
    report(r, info, await gpuName());
    state(document.hidden ? 'Done. This tab was in the background, which can slow the test: run it again in front.' : 'Done.');
  } catch (err) {
    state(String(err?.message || err), 'error');
    // a failed run leaves the workers in an unknown state: the next one starts afresh
    speech?.terminate(); translator?.terminate(); speech = translator = null; loaded = null;
  }
  $('#run').disabled = $('#file').disabled = false;
}

$('#run').addEventListener('click', () => run(async () => {
  const res = await fetch('./persian-sample.mp3');
  if (!res.ok) throw new Error(`The sample didn't load (HTTP ${res.status}).`);
  return res.arrayBuffer();
}));
$('#file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) run(() => f.arrayBuffer()); });
$('#copy').addEventListener('click', async () => {
  const text = [`Oye Persian speed test: ${results.verdict}`, ...results.rows.map(([k, v]) => `${k}: ${v}`), navigator.userAgent].join('\n');
  try { await navigator.clipboard.writeText(text); state('Copied.'); } catch { state('The browser refused to copy; select the table instead.', 'error'); }
});
if (!navigator.gpu && !params.has('nogpucheck')) { state('This browser has no WebGPU, which the models need. Use Chrome or Edge on a desktop, or Safari 26.', 'error'); $('#run').disabled = true; }
window.speed = { get results() { return results; } };
