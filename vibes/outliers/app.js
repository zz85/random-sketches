/*
 * app.js - Outliers: a series in DuckDB, detectors as SQL over it, two of them fed by tables the
 * worker computes (Chronos-Bolt's forecast band, the matrix profile), all drawn on one chart and,
 * for the samples, scored against the anomalies put in them.
 */
import * as db from './db.js';
import { SAMPLES, sampleCsv } from './samples.js';
import { DETECTORS } from './detectors.js';
import { score, detections } from './score.js';
import { bandCsv, mpCsv, rcfCsv } from './tables.js';
import { guessPeriod } from './mp.js';
import { QUANTILES } from './chronos.js';

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const MP_MAX = 40000;   // points; the matrix profile is O(n^2)
const NQ = QUANTILES.length, Q10 = 0, Q50 = 4, Q90 = 8;

// --- the worker ----------------------------------------------------------------------------------
const worker = new Worker('./detect-worker.js', { type: 'module' });
let nextId = 1;
const pending = new Map();
worker.onmessage = ({ data }) => {
  const p = pending.get(data.id);
  if (!p) return;
  if (data.type === 'progress') { p.progress?.(data); return; }
  pending.delete(data.id);
  data.ok ? p.resolve(data) : p.reject(new Error(data.error));
};
function ask(msg, progress, transfer = []) {
  const id = nextId++;
  return new Promise((resolve, reject) => { pending.set(id, { resolve, reject, progress }); worker.postMessage({ id, ...msg }, transfer); });
}

// --- state ---------------------------------------------------------------------------------------
const state = {
  name: '', sample: null, events: [], values: new Float64Array(0), ts: null, timeAxis: false,
  band: null, mp: null, rcf: null, gen: 0,
  det: Object.fromEntries(DETECTORS.map((d) => [d.id, { sql: localStorage.getItem('outliers.sql.' + d.id) || d.sql, show: true, flags: [], dets: [], ms: 0, error: '', running: false }])),
  params: { m: 0, shingle: +(localStorage.getItem('outliers.shingle') || 16), treeSize: +(localStorage.getItem('outliers.treeSize') || 1024), context: +(localStorage.getItem('outliers.context') || 512), horizon: +(localStorage.getItem('outliers.horizon') || 16) },
  view: [0, 1], showBand: true, showTruth: true,
  model: 'idle',   // idle | loading | ready | error
};
window.outliers = { state, ask, db, ready: false };

const status = (t, err = false) => { const s = $('#status'); s.textContent = t; s.classList.toggle('err', err); };

// --- cards -----------------------------------------------------------------------------------------
function buildCards() {
  const box = $('#cards');
  box.innerHTML = '';
  for (const d of DETECTORS) {
    const st = state.det[d.id];
    const el = document.createElement('article');
    el.className = 'card'; el.id = 'card-' + d.id; el.style.setProperty('--c', d.color);
    el.innerHTML = `
      <header><input type="checkbox" class="show" checked title="Show on the chart"><h3>${d.name}</h3><span class="cost" title="Model weights to download">${d.cost}</span></header>
      <p class="what">${d.about}</p>
      ${d.id === 'mp' ? `<div class="params"><label title="Subsequence length in points; the series' period by default">Window <input type="number" class="m" min="4" max="2000" step="1"></label><span class="pinfo"></span></div>` : ''}
      ${d.id === 'rcf' ? `<div class="params"><label title="Points in each shingle, the vector the trees cut">Shingle <input type="number" class="sh" min="1" max="64" step="1"></label><label title="Shingles each tree holds: the recent past a point is compared with">Trees hold <input type="number" class="ts" min="64" max="4096" step="64"></label><span class="pinfo"></span></div>` : ''}
      ${d.id === 'chronos' ? `<div class="params"><label title="Points of history each forecast reads (up to 2048)">Context <input type="number" class="ctx" min="16" max="2048" step="16"></label><label title="Points forecast at a time from one context (up to 64). Fewer is closer to one step ahead, and slower.">Horizon <input type="number" class="hor" min="1" max="64" step="1"></label></div><div class="bar"><div></div></div>` : ''}
      <div class="stats"></div>
      <div class="events"></div>
      <details><summary>SQL</summary><textarea spellcheck="false" rows="9"></textarea><div class="row"><button class="run">Run</button><button class="reset">Default</button><span class="small">Ctrl+Enter runs it</span></div></details>
      <div class="err"></div>`;
    const ta = el.querySelector('textarea');
    ta.value = st.sql;
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); applySql(d, ta.value); } });
    el.querySelector('.run').onclick = () => applySql(d, ta.value);
    el.querySelector('.reset').onclick = () => { ta.value = d.sql; applySql(d, d.sql); };
    el.querySelector('.show').onchange = (e) => { st.show = e.target.checked; el.classList.toggle('off', !st.show); draw(); };
    if (d.id === 'mp') el.querySelector('.m').onchange = (e) => { state.params.m = Math.max(4, Math.min(2000, Math.round(+e.target.value) || 32)); computeMp(state.gen); };
    if (d.id === 'rcf') {
      el.querySelector('.sh').value = state.params.shingle; el.querySelector('.ts').value = state.params.treeSize;
      el.querySelector('.sh').onchange = (e) => { state.params.shingle = Math.max(1, Math.min(64, Math.round(+e.target.value) || 16)); localStorage.setItem('outliers.shingle', state.params.shingle); computeRcf(state.gen); };
      el.querySelector('.ts').onchange = (e) => { state.params.treeSize = Math.max(64, Math.min(4096, Math.round(+e.target.value) || 1024)); localStorage.setItem('outliers.treeSize', state.params.treeSize); computeRcf(state.gen); };
    }
    if (d.id === 'chronos') {
      el.querySelector('.ctx').value = state.params.context; el.querySelector('.hor').value = state.params.horizon;
      el.querySelector('.ctx').onchange = (e) => { state.params.context = Math.max(16, Math.min(2048, Math.round(+e.target.value) || 512)); localStorage.setItem('outliers.context', state.params.context); computeForecast(state.gen); };
      el.querySelector('.hor').onchange = (e) => { state.params.horizon = Math.max(1, Math.min(64, Math.round(+e.target.value) || 16)); localStorage.setItem('outliers.horizon', state.params.horizon); computeForecast(state.gen); };
    }
    box.appendChild(el);
  }
}

function applySql(d, sql) {
  state.det[d.id].sql = sql;
  if (sql === d.sql) localStorage.removeItem('outliers.sql.' + d.id); else localStorage.setItem('outliers.sql.' + d.id, sql);
  runDetector(d, state.gen);
}

function renderCard(d) {
  const st = state.det[d.id], el = $('#card-' + d.id);
  if (!el) return;
  const stats = el.querySelector('.stats'), evs = el.querySelector('.events');
  el.querySelector('.err').textContent = st.error;
  if (st.waiting) { stats.textContent = st.waiting; evs.innerHTML = ''; return; }
  if (st.error) { stats.textContent = ''; evs.innerHTML = ''; return; }
  let html = `${st.flags.length} flagged, ${st.dets.length} detection${st.dets.length === 1 ? '' : 's'} <span class="small">· ${st.ms.toFixed(0)} ms</span>`;
  evs.innerHTML = '';
  if (state.events.length) {
    const sc = score(st.flags, state.events);
    html += `<br>caught <span class="${sc.hits === state.events.length ? 'good' : ''}">${sc.hits} of ${state.events.length}</span>, <span class="${sc.falseAlarms ? 'warn' : 'good'}">${sc.falseAlarms} false alarm${sc.falseAlarms === 1 ? '' : 's'}</span>`;
    evs.innerHTML = state.events.map((e, k) => `<span class="${sc.caught[k] ? 'hit' : ''}" title="${sc.caught[k] ? 'caught' : 'missed'}">${e.kind}</span>`).join('');
    st.score = sc;
  }
  stats.innerHTML = html;
}

// --- loading a series ------------------------------------------------------------------------------
async function loadSource(sql, { sample = null, name = '' } = {}) {
  const gen = ++state.gen;
  $('#source').value = sql;
  $('#sourceMsg').textContent = '';
  status('Loading the series...');
  try {
    await db.exec(`CREATE OR REPLACE TABLE series AS
SELECT (row_number() OVER (ORDER BY ts) - 1)::INTEGER AS i, ts, TRY_CAST(value AS DOUBLE) AS value FROM (${sql}) src`);
    const c = await db.columns('SELECT ts, value FROM series ORDER BY i');
    if (gen !== state.gen) return;
    state.values = c.value || new Float64Array(0);
    state.ts = c.ts || null; state.timeAxis = !!(c.ts && c.ts.time);
    state.sample = sample; state.events = sample ? sample.events : []; state.name = name;
    state.band = null; state.mp = null; state.rcf = null;
    await db.exec('CREATE OR REPLACE TABLE forecast (i INTEGER, ' + QUANTILES.map((q) => `q${Math.round(q * 100)} DOUBLE`).join(', ') + ')');
    await db.exec('CREATE OR REPLACE TABLE mp (i INTEGER, len INTEGER, dist DOUBLE)');
    await db.exec('CREATE OR REPLACE TABLE rcf (i INTEGER, len INTEGER, score DOUBLE)');
    state.view = [0, Math.max(1, state.values.length - 1)];
    state.params.m = Math.max(4, Math.min(1000, guessPeriod(state.values) || 32));
    const mIn = $('#card-mp .m'); if (mIn) mIn.value = state.params.m;
    $('#sourceMsg').textContent = `${state.values.length.toLocaleString()} rows`;
    $('#about').textContent = sample ? sample.about : `${name}: ${state.values.length.toLocaleString()} points`;
    if (!state.values.length) throw new Error('the source returned no rows');
    status(`${state.values.length.toLocaleString()} points`);
    draw();
    await runAll(gen);
  } catch (e) {
    if (gen !== state.gen) return;
    $('#sourceMsg').innerHTML = `<span class="err">${escapeHtml(e.message)}</span>`;
    status('The source failed', true);
  }
}

async function loadSample(key) {
  const s = SAMPLES[key]();
  await db.putText(key + '.csv', sampleCsv(s));
  state.sampleSql = `SELECT ts, value FROM read_csv('${key}.csv', columns = {'ts': 'TIMESTAMP', 'value': 'DOUBLE'}, header = true)`;
  state.sampleOf = s;
  await loadSource(state.sampleSql, { sample: s, name: s.name });
}

async function openFile(file) {
  const name = file.name.replace(/[^\w.\-]+/g, '_');
  await db.putFile(name, file);
  try {
    const ext = name.split('.').pop().toLowerCase();
    const reader = ext === 'parquet' ? `read_parquet(${db.quoteStr(name)})` : /^(json|jsonl|ndjson)$/.test(ext) ? `read_json_auto(${db.quoteStr(name)})` : `read_csv(${db.quoteStr(name)})`;
    const cols = await db.rows(`DESCRIBE SELECT * FROM ${reader}`);
    const isNum = (t) => /^(DOUBLE|FLOAT|REAL|DECIMAL|BIGINT|INTEGER|SMALLINT|TINYINT|HUGEINT|UBIGINT|UINTEGER|USMALLINT|UTINYINT)/.test(t);
    const isTime = (t) => /^(TIMESTAMP|DATE)/.test(t);
    const tsCol = cols.find((c) => isTime(c.column_type)) || cols.find((c) => /^(ts|time|timestamp|date|datetime|t)$/i.test(c.column_name));
    const valCol = cols.find((c) => c !== tsCol && isNum(c.column_type) && !/(^|_)(id|index|idx)$/i.test(c.column_name)) || cols.find((c) => c !== tsCol && isNum(c.column_type));
    if (!valCol) throw new Error('no numeric column in ' + name);
    const ts = tsCol ? db.quoteIdent(tsCol.column_name) : 'row_number() OVER ()';
    const others = cols.filter((c) => c !== tsCol && c !== valCol).map((c) => c.column_name);
    const sql = `-- ${name}: ${cols.length} columns${others.length ? '; others: ' + others.slice(0, 8).join(', ') : ''}\nSELECT ${ts} AS ts, ${db.quoteIdent(valCol.column_name)} AS value\nFROM ${reader}`;
    addFileOption(name);
    $('#sourceBox').open = true;
    await loadSource(sql, { name });
  } catch (e) {
    status(e.message, true);
  }
}

function addFileOption(name) {
  const sel = $('#dataset');
  let opt = [...sel.options].find((o) => o.value === 'file:' + name);
  if (!opt) { opt = new Option(name, 'file:' + name); sel.add(opt); }
  sel.value = opt.value;
}

// --- running -------------------------------------------------------------------------------------
async function runAll(gen) {
  for (const d of DETECTORS) if (!d.needs) runDetector(d, gen);
  computeMp(gen);
  computeRcf(gen);
  computeForecast(gen);
}

async function runDetector(d, gen) {
  const st = state.det[d.id];
  if (d.needs === 'forecast' && !state.band) { st.waiting = state.model === 'error' ? 'The model did not load' : 'Waiting for the forecast...'; renderCard(d); return; }
  if (d.needs === 'rcf' && !state.rcf) { st.waiting = 'Growing the forest...'; renderCard(d); return; }
  if (d.needs === 'mp' && !state.mp) { st.waiting = state.mpSkip || 'Computing the matrix profile...'; renderCard(d); return; }
  st.waiting = ''; st.error = '';
  const t0 = performance.now();
  try {
    const r = await db.rows(st.sql);
    if (gen !== state.gen) return;
    if (r.length && !r.fields.some((f) => f.name === 'i')) throw new Error('the query must return a column named i (the point), and may return len and score');
    st.flags = r.map((x) => ({ i: Number(x.i), len: x.len == null ? 1 : Math.max(1, Number(x.len)), score: x.score == null ? null : Number(x.score) })).filter((f) => Number.isFinite(f.i));
    st.dets = detections(st.flags);
  } catch (e) {
    if (gen !== state.gen) return;
    st.flags = []; st.dets = []; st.error = e.message;
  }
  st.ms = performance.now() - t0;
  renderCard(d); draw(); doneCheck();
}

async function computeMp(gen) {
  const d = DETECTORS.find((x) => x.id === 'mp');
  state.mp = null; state.mpSkip = '';
  const n = state.values.length, m = state.params.m;
  if (n > MP_MAX) { state.mpSkip = `Off above ${MP_MAX.toLocaleString()} points (it grows with the square of the length)`; runDetector(d, gen); return; }
  if (n < 2 * m + 2) { state.mpSkip = 'The series is too short for this window'; runDetector(d, gen); return; }
  runDetector(d, gen);
  const r = await ask({ type: 'mp', values: state.values, m });
  if (gen !== state.gen || m !== state.params.m) return;
  state.mp = { dist: r.dist, m, ms: r.ms };
  $('#card-mp .pinfo').textContent = `profile in ${r.ms.toFixed(0)} ms`;
  await db.putText('mp.csv', mpCsv(r.dist, m));
  await db.exec(`CREATE OR REPLACE TABLE mp AS SELECT * FROM read_csv('mp.csv', header = true, columns = {'i': 'INTEGER', 'len': 'INTEGER', 'dist': 'DOUBLE'})`);
  if (gen === state.gen) runDetector(d, gen);
}

async function computeRcf(gen) {
  const d = DETECTORS.find((x) => x.id === 'rcf');
  state.rcf = null;
  runDetector(d, gen);
  const { shingle, treeSize } = state.params;
  const r = await ask({ type: 'rcf', values: state.values, shingle, treeSize, trees: 50 });
  if (gen !== state.gen || shingle !== state.params.shingle || treeSize !== state.params.treeSize) return;
  state.rcf = { score: r.score, ms: r.ms };
  $('#card-rcf .pinfo').textContent = `forest in ${(r.ms / 1000).toFixed(1)} s`;
  await db.putText('rcf.csv', rcfCsv(r.score, shingle));
  await db.exec(`CREATE OR REPLACE TABLE rcf AS SELECT * FROM read_csv('rcf.csv', header = true, columns = {'i': 'INTEGER', 'len': 'INTEGER', 'score': 'DOUBLE'})`);
  if (gen === state.gen) runDetector(d, gen);
}

async function loadModel() {
  if (state.model === 'ready' || state.model === 'loading') return state.modelReady;
  state.model = 'loading';
  const bar = () => $('#card-chronos .bar > div');
  state.modelReady = ask({ type: 'load' }, (p) => {
    if (p.step) return;
    bar().style.width = (100 * p.loaded / p.total).toFixed(1) + '%';
    const st = state.det.chronos; st.waiting = `Downloading Chronos-Bolt Tiny: ${(p.loaded / 1e6).toFixed(1)} of ${(p.total / 1e6).toFixed(1)} MB`; renderCard(DETECTORS.find((x) => x.id === 'chronos'));
  }).then((r) => { state.model = 'ready'; bar().style.width = '0'; return r; }, (e) => { state.model = 'error'; state.modelError = e.message; throw e; });
  return state.modelReady;
}

async function computeForecast(gen) {
  const d = DETECTORS.find((x) => x.id === 'chronos');
  state.band = null; draw();
  runDetector(d, gen);
  try {
    await loadModel();
    if (gen !== state.gen) return;
    const st = state.det.chronos;
    const { context, horizon } = state.params;
    const r = await ask({ type: 'forecast', values: state.values, context, horizon, warmup: Math.min(64, context) }, (p) => {
      if (p.step !== 'forecast' || gen !== state.gen) return;
      $('#card-chronos .bar > div').style.width = (100 * p.loaded / p.total).toFixed(1) + '%';
      st.waiting = `Forecasting: ${p.loaded} of ${p.total} blocks`; renderCard(d);
    });
    if (gen !== state.gen || context !== state.params.context || horizon !== state.params.horizon) return;
    $('#card-chronos .bar > div').style.width = '0';
    state.band = r.band; state.forecastMs = r.ms;
    await db.putText('forecast.csv', bandCsv(r.band));
    await db.exec(`CREATE OR REPLACE TABLE forecast AS SELECT * FROM read_csv('forecast.csv', header = true)`);
    if (gen !== state.gen) return;
    await runDetector(d, gen);
    $('#card-chronos .stats').insertAdjacentHTML('beforeend', `<br><span class="small">${r.windows} forecasts in ${(r.ms / 1000).toFixed(1)} s</span>`);
  } catch (e) {
    if (gen !== state.gen) return;
    const st = state.det.chronos; st.waiting = ''; st.error = 'Chronos-Bolt: ' + e.message; renderCard(d);
  }
}

function doneCheck() {
  const busy = DETECTORS.some((d) => state.det[d.id].waiting && !/^Off|too short|did not load/.test(state.det[d.id].waiting));
  window.outliers.ready = !busy;
  if (!busy) status(`${state.values.length.toLocaleString()} points · ${DETECTORS.reduce((a, d) => a + state.det[d.id].dets.length, 0)} detections`);
}

// --- chart -----------------------------------------------------------------------------------------
const cv = $('#chart');
const ctx2 = cv.getContext('2d');
let W = 0, H = 0, dpr = 1, hover = null;
const LANE = 13, PAD_L = 54, PAD_R = 12, PAD_T = 14;
const lanes = () => [...DETECTORS.filter((d) => state.det[d.id].show), ...(state.events.length && state.showTruth ? [{ id: 'truth', name: 'Put in', color: '#ff5d5d' }] : [])];
const geom = () => {
  const L = lanes().length, plotB = H - 22 - L * LANE - 6;
  return { x0: PAD_L, x1: W - PAD_R, y0: PAD_T, y1: plotB, laneTop: plotB + 6 };
};
const xOf = (i, g) => g.x0 + (i - state.view[0]) / (state.view[1] - state.view[0]) * (g.x1 - g.x0);
const iOf = (x, g) => state.view[0] + (x - g.x0) / (g.x1 - g.x0) * (state.view[1] - state.view[0]);

function resize() {
  dpr = window.devicePixelRatio || 1;
  W = cv.clientWidth; H = cv.clientHeight;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  draw();
}
new ResizeObserver(resize).observe(cv);

let drawQueued = false;
function draw() { if (!drawQueued) { drawQueued = true; requestAnimationFrame(() => { drawQueued = false; paint(); }); } }

function paint() {
  const c = ctx2, v = state.values, n = v.length, g = geom();
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, W, H);
  if (!n || g.x1 <= g.x0) return;
  const a = Math.max(0, Math.floor(state.view[0])), b = Math.min(n - 1, Math.ceil(state.view[1]));
  // y range over the visible values and band
  let lo = Infinity, hi = -Infinity;
  for (let i = a; i <= b; i++) {
    const x = v[i]; if (!Number.isNaN(x)) { if (x < lo) lo = x; if (x > hi) hi = x; }
    if (state.band && state.showBand) { const q1 = state.band[i * NQ + Q10], q9 = state.band[i * NQ + Q90]; if (!Number.isNaN(q1)) { lo = Math.min(lo, q1); hi = Math.max(hi, q9); } }
  }
  if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
  if (hi - lo < 1e-9) { hi += 0.5; lo -= 0.5; }
  const padY = (hi - lo) * 0.06; lo -= padY; hi += padY;
  const yOf = (y) => g.y1 - (y - lo) / (hi - lo) * (g.y1 - g.y0);
  state.yOf = yOf;
  // grid and y labels
  c.font = '11px system-ui, sans-serif'; c.fillStyle = '#7d8699'; c.strokeStyle = '#232834'; c.lineWidth = 1; c.textAlign = 'right'; c.textBaseline = 'middle';
  for (const t of ticks(lo, hi, 5)) { const y = Math.round(yOf(t)) + 0.5; c.beginPath(); c.moveTo(g.x0, y); c.lineTo(g.x1, y); c.stroke(); c.fillText(fmt(t), g.x0 - 6, y); }
  // x labels
  c.textAlign = 'center'; c.textBaseline = 'top';
  for (const t of xTicks(g)) { const x = xOf(t, g); c.fillText(xLabel(t), x, H - 16); c.beginPath(); c.moveTo(Math.round(x) + 0.5, g.y0); c.lineTo(Math.round(x) + 0.5, g.y1); c.stroke(); }
  c.save(); c.beginPath(); c.rect(g.x0, 0, g.x1 - g.x0, H); c.clip();
  // the anomalies put in
  if (state.events.length && state.showTruth) {
    c.fillStyle = '#ff5d5d1f';
    for (const e of state.events) { const xa = xOf(e.start - 0.5, g), xb = Math.max(xa + 2, xOf(e.end - 0.5, g)); c.fillRect(xa, g.y0, xb - xa, g.y1 - g.y0); }
  }
  const cols = Math.max(1, Math.round(g.x1 - g.x0));
  const per = (b - a + 1) / cols;
  // the band
  if (state.band && state.showBand) {
    c.fillStyle = '#4da3ff33';
    const Bd = state.band;
    if (per <= 1) {
      for (let i = a; i <= b; i++) { const q1 = Bd[i * NQ + Q10]; if (Number.isNaN(q1)) continue; const x = xOf(i - 0.5, g), w = xOf(i + 0.5, g) - x; c.fillRect(x, yOf(Bd[i * NQ + Q90]), w + 0.5, yOf(q1) - yOf(Bd[i * NQ + Q90])); }
    } else {
      for (let k = 0; k < cols; k++) {
        const s = Math.floor(a + k * per), e = Math.min(b, Math.floor(a + (k + 1) * per));
        let mn = Infinity, mx = -Infinity;
        for (let i = s; i <= e; i++) { const q1 = Bd[i * NQ + Q10]; if (Number.isNaN(q1)) continue; mn = Math.min(mn, q1); mx = Math.max(mx, Bd[i * NQ + Q90]); }
        if (mn < Infinity) c.fillRect(g.x0 + k, yOf(mx), 1, yOf(mn) - yOf(mx));
      }
    }
    if (per <= 3) {
      c.strokeStyle = '#4da3ffaa'; c.setLineDash([3, 3]); c.beginPath(); let on = false;
      for (let i = a; i <= b; i++) { const q = Bd[i * NQ + Q50]; if (Number.isNaN(q)) { on = false; continue; } const x = xOf(i, g), y = yOf(q); on ? c.lineTo(x, y) : c.moveTo(x, y); on = true; }
      c.stroke(); c.setLineDash([]);
    }
  }
  // the series
  c.strokeStyle = '#e6e8ee'; c.lineWidth = 1.2; c.beginPath();
  if (per <= 1.5) {
    let on = false;
    for (let i = a; i <= b; i++) { if (Number.isNaN(v[i])) { on = false; continue; } const x = xOf(i, g), y = yOf(v[i]); on ? c.lineTo(x, y) : c.moveTo(x, y); on = true; }
  } else {
    let prev = null;
    for (let k = 0; k < cols; k++) {
      const s = Math.floor(a + k * per), e = Math.min(b, Math.floor(a + (k + 1) * per));
      let mn = Infinity, mx = -Infinity;
      for (let i = s; i <= e; i++) { const x = v[i]; if (!Number.isNaN(x)) { if (x < mn) mn = x; if (x > mx) mx = x; } }
      if (mn === Infinity) { prev = null; continue; }
      const x = g.x0 + k + 0.5;
      if (prev) { c.moveTo(x - 1, prev); c.lineTo(x, (yOf(mn) + yOf(mx)) / 2); }
      c.moveTo(x, yOf(mx)); c.lineTo(x, yOf(mn) + 0.5);
      prev = (yOf(mn) + yOf(mx)) / 2;
    }
  }
  c.stroke();
  // flags on the series
  for (const d of DETECTORS) {
    const st = state.det[d.id]; if (!st.show || !st.flags.length) continue;
    c.fillStyle = d.color; c.strokeStyle = d.color; c.lineWidth = 2;
    for (const f of st.flags) {
      if (f.i + f.len < a || f.i > b) continue;
      if (f.len > 1) { const xa = xOf(f.i, g), xb = xOf(f.i + f.len - 1, g); c.globalAlpha = 0.6; c.beginPath(); c.moveTo(xa, g.y1 - 3); c.lineTo(xb, g.y1 - 3); c.stroke(); c.globalAlpha = 1; }
      else { const y = Number.isNaN(v[f.i]) ? g.y1 - 6 : yOf(v[f.i]); c.beginPath(); c.arc(xOf(f.i, g), y, 2.6, 0, 7); c.fill(); }
    }
  }
  // lanes
  lanes().forEach((d, k) => {
    const y = g.laneTop + k * LANE;
    c.fillStyle = '#1d212a'; c.fillRect(g.x0, y, g.x1 - g.x0, LANE - 3);
    c.fillStyle = d.color;
    const spans = d.id === 'truth' ? state.events.map((e) => [e.start, e.end]) : state.det[d.id].dets;
    for (const [s, e] of spans) { if (e < a || s > b) continue; const xa = xOf(s - 0.5, g), xb = Math.max(xa + 2, xOf(e - 0.5, g)); c.fillRect(xa, y, xb - xa, LANE - 3); }
  });
  // hover line
  if (hover != null) { c.strokeStyle = '#ffffff55'; c.lineWidth = 1; const x = Math.round(xOf(hover, g)) + 0.5; c.beginPath(); c.moveTo(x, g.y0); c.lineTo(x, g.laneTop + lanes().length * LANE); c.stroke(); }
  c.restore();
  // lane names
  c.textAlign = 'right'; c.textBaseline = 'middle'; c.font = '10px system-ui, sans-serif';
  lanes().forEach((d, k) => { c.fillStyle = d.color; c.fillText(d.id === 'truth' ? 'put in' : d.id === 'chronos' ? 'chronos' : d.id, g.x0 - 6, g.laneTop + k * LANE + (LANE - 3) / 2); });
}

function ticks(lo, hi, n) {
  const step0 = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(step0)), m = step0 / p;
  const step = (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
  const out = []; for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) out.push(+t.toPrecision(12));
  return out;
}
const fmt = (x) => (Math.abs(x) >= 1e5 || (Math.abs(x) < 1e-3 && x !== 0) ? x.toExponential(1) : +x.toPrecision(4) + '');
function xTicks(g) {
  const n = Math.max(2, Math.floor((g.x1 - g.x0) / 110));
  const span = state.view[1] - state.view[0];
  if (state.timeAxis) {
    const t0 = tsAt(state.view[0]), t1 = tsAt(state.view[1]), dt = (t1 - t0) / n;
    const steps = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800, 604800, 2592000, 31536000].map((s) => s * 1000);
    const st = steps.find((s) => s >= dt) || dt;
    const out = [];
    for (let t = Math.ceil(t0 / st) * st; t <= t1; t += st) out.push(indexAt(t));
    return out;
  }
  const raw = ticks(state.view[0], state.view[1], n); return span ? raw : [];
}
const tsAt = (i) => { const n = state.ts.length, k = Math.max(0, Math.min(n - 1, Math.round(i))); return state.ts[k] + (i - k) * (n > 1 ? (state.ts[n - 1] - state.ts[0]) / (n - 1) : 0); };
function indexAt(t) { const T = state.ts; let lo = 0, hi = T.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (T[m] < t) lo = m + 1; else hi = m; } return lo > 0 && T[lo] !== T[lo - 1] ? lo - 1 + (t - T[lo - 1]) / (T[lo] - T[lo - 1]) : lo; }
function xLabel(i) {
  if (!state.timeAxis) return fmt(state.ts ? (Array.isArray(state.ts) ? i : state.ts[Math.round(i)] ?? i) : i);
  const d = new Date(tsAt(i)), span = tsAt(state.view[1]) - tsAt(state.view[0]);
  const iso = d.toISOString();
  if (span < 120e3) return iso.slice(11, 23);
  if (span < 2 * 86400e3) return iso.slice(11, 16);
  if (span < 400 * 86400e3) return iso.slice(5, 10) + (span < 20 * 86400e3 ? ' ' + iso.slice(11, 16) : '');
  return iso.slice(0, 10);
}
function tsText(i) {
  if (!state.ts) return '#' + i;
  if (state.timeAxis) return new Date(state.ts[i]).toISOString().replace('T', ' ').replace(/(\.000)?Z$/, '');
  return String(state.ts[i]);
}

// zoom and pan
function zoomAt(x, f) {
  const g = geom(), n = state.values.length;
  const at = iOf(x, g), [a, b] = state.view;
  let na = at - (at - a) * f, nb = at + (b - at) * f;
  const minSpan = Math.min(n - 1, 20);
  if (nb - na < minSpan) { const m = (na + nb) / 2; na = m - minSpan / 2; nb = m + minSpan / 2; }
  setView(na, nb);
}
function setView(a, b) {
  const n = state.values.length - 1, span = Math.min(b - a, n);
  if (a < 0) { a = 0; b = span; } if (b > n) { b = n; a = n - span; }
  state.view = [Math.max(0, a), Math.min(n, b)]; draw();
}
cv.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) { const g = geom(), d = (e.deltaX || e.deltaY) / (g.x1 - g.x0) * (state.view[1] - state.view[0]); setView(state.view[0] + d, state.view[1] + d); return; }
  zoomAt(e.offsetX, Math.exp(e.deltaY * 0.0015));
}, { passive: false });
const ptrs = new Map();
let drag = null, moved = false;
cv.addEventListener('pointerdown', (e) => {
  cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
  drag = { x: e.offsetX, view: [...state.view], dist: null }; moved = false; cv.classList.add('dragging');
});
cv.addEventListener('pointermove', (e) => {
  const g = geom();
  if (ptrs.has(e.pointerId)) {
    ptrs.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    if (ptrs.size === 2) {
      const [p, q] = [...ptrs.values()], dist = Math.abs(p.x - q.x) + 1, mid = (p.x + q.x) / 2;
      if (drag.dist) zoomAt(mid, drag.dist / dist);
      drag.dist = dist; moved = true; return;
    }
    if (drag && Math.abs(e.offsetX - drag.x) > 3) moved = true;
    if (drag && moved) { const d = (drag.x - e.offsetX) / (g.x1 - g.x0) * (drag.view[1] - drag.view[0]); setView(drag.view[0] + d, drag.view[1] + d); }
  }
  showTip(e.offsetX, e.offsetY);
});
const endPtr = (e) => {
  ptrs.delete(e.pointerId);
  if (ptrs.size === 0) { cv.classList.remove('dragging'); if (!moved && e.type === 'pointerup') clickAt(e.offsetX, e.offsetY); drag = null; }
  else drag = { x: [...ptrs.values()][0].x, view: [...state.view], dist: null };
};
cv.addEventListener('pointerup', endPtr);
cv.addEventListener('pointercancel', endPtr);
cv.addEventListener('pointerleave', () => { hover = null; $('#tip').hidden = true; draw(); });
cv.addEventListener('dblclick', () => setView(0, state.values.length - 1));

function clickAt(x, y) {
  const g = geom(), L = lanes(), k = Math.floor((y - g.laneTop) / LANE);
  if (k < 0 || k >= L.length) return;
  const d = L[k], i = iOf(x, g), slack = 4 / (g.x1 - g.x0) * (state.view[1] - state.view[0]);
  const spans = d.id === 'truth' ? state.events.map((e) => [e.start, e.end]) : state.det[d.id].dets;
  const hit = spans.find(([s, e]) => i >= s - 0.5 - slack && i <= e - 0.5 + slack);
  if (hit) { const w = Math.max(80, (hit[1] - hit[0]) * 6); setView((hit[0] + hit[1]) / 2 - w / 2, (hit[0] + hit[1]) / 2 + w / 2); }
}

function showTip(x, y) {
  const g = geom(), n = state.values.length;
  if (!n || x < g.x0 || x > g.x1) { hover = null; $('#tip').hidden = true; draw(); return; }
  const i = Math.max(0, Math.min(n - 1, Math.round(iOf(x, g))));
  hover = i; draw();
  const v = state.values[i];
  let html = `<b>${tsText(i)}</b> <span class="k">#${i}</span><br>value <b>${Number.isNaN(v) ? 'missing' : fmt(v)}</b>${state.sample?.unit ? ' ' + state.sample.unit : ''}`;
  if (state.band && !Number.isNaN(state.band[i * NQ])) html += `<br><span class="k">forecast</span> ${fmt(state.band[i * NQ + Q10])} / <b>${fmt(state.band[i * NQ + Q50])}</b> / ${fmt(state.band[i * NQ + Q90])} <span class="k">q10/q50/q90</span>`;
  const by = DETECTORS.filter((d) => state.det[d.id].flags.some((f) => i >= f.i && i < f.i + f.len));
  if (by.length) html += '<br>' + by.map((d) => `<span style="color:${d.color}">● ${d.name}</span>`).join('<br>');
  const ev = state.events.find((e) => i >= e.start && i < e.end);
  if (ev) html += `<br><span style="color:#ff5d5d">put in: ${ev.kind}</span>`;
  const tip = $('#tip'); tip.innerHTML = html; tip.hidden = false;
  const box = cv.getBoundingClientRect(), pb = cv.parentElement.getBoundingClientRect();
  const left = box.left - pb.left + x + 14, w = tip.offsetWidth;
  tip.style.left = (left + w > pb.width - 4 ? left - w - 28 : left) + 'px';
  tip.style.top = (box.top - pb.top + Math.min(y, H - tip.offsetHeight - 10) + 8) + 'px';
}

function buildLegend() {
  const lg = $('#legend');
  lg.innerHTML = `<label><input type="checkbox" id="bandOpt" checked><i style="background:#4da3ff55;border-bottom:2px dashed #4da3ff"></i>Chronos 10-90% band and median</label><label><input type="checkbox" id="truthOpt" checked><i style="background:#ff5d5d44"></i>anomalies put in (samples)</label>`;
  $('#bandOpt').onchange = (e) => { state.showBand = e.target.checked; draw(); };
  $('#truthOpt').onchange = (e) => { state.showTruth = e.target.checked; draw(); };
}

// --- console ---------------------------------------------------------------------------------------
async function runConsole() {
  const msg = $('#consoleMsg'), out = $('#consoleOut');
  const t0 = performance.now();
  try {
    const r = await db.rows($('#console').value);
    msg.textContent = `${r.length} row${r.length === 1 ? '' : 's'} in ${(performance.now() - t0).toFixed(0)} ms${r.length > 500 ? ', the first 500 shown' : ''}`;
    const f = r.fields || [];
    out.innerHTML = `<table><thead><tr>${f.map((c) => `<th>${escapeHtml(c.name)}</th>`).join('')}</tr></thead><tbody>${r.slice(0, 500).map((row) => `<tr>${f.map((c) => `<td>${escapeHtml(cell(row[c.name]))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  } catch (e) { msg.innerHTML = `<span class="err">${escapeHtml(e.message)}</span>`; out.innerHTML = ''; }
}
const cell = (v) => (v == null ? 'NULL' : typeof v === 'number' ? (Number.isInteger(v) ? String(v) : +v.toPrecision(6) + '') : String(v));
const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// --- start -----------------------------------------------------------------------------------------
async function start() {
  buildLegend();
  buildCards();
  const sel = $('#dataset');
  for (const [k, f] of Object.entries(SAMPLES)) sel.add(new Option(f().name, k));
  sel.onchange = () => { if (SAMPLES[sel.value]) loadSample(sel.value); };
  $('#file').onchange = (e) => { const f = e.target.files[0]; if (f) openFile(f); e.target.value = ''; };
  $('#runBtn').onclick = () => runAll(state.gen);
  $('#sourceRun').onclick = () => loadSource($('#source').value, { sample: $('#source').value === state.sampleSql ? state.sampleOf : null, name: state.name });
  $('#source').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('#sourceRun').click(); } });
  $('#consoleRun').onclick = runConsole;
  $('#console').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); runConsole(); } });
  addEventListener('keydown', (e) => {
    if (e.target.closest('textarea, input, select')) return;
    if (e.key === 'r') runAll(state.gen);
    if (e.key === '0') setView(0, state.values.length - 1);
    if (e.key === '+' || e.key === '=') zoomAt((geom().x0 + geom().x1) / 2, 0.7);
    if (e.key === '-') zoomAt((geom().x0 + geom().x1) / 2, 1.4);
  });
  // drop a file anywhere
  let depth = 0;
  addEventListener('dragenter', (e) => { if ([...e.dataTransfer.types].includes('Files')) { depth++; $('#drop').hidden = false; e.preventDefault(); } });
  addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; $('#drop').hidden = true; } });
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', (e) => { e.preventDefault(); depth = 0; $('#drop').hidden = true; const f = e.dataTransfer.files[0]; if (f) openFile(f); });

  try {
    const info = await db.open();
    status(`DuckDB ${info.version} ready`);
    window.outliers.duckdb = info;
  } catch (e) { status('DuckDB did not start: ' + e.message, true); return; }
  const first = SAMPLES[params.get('sample')] ? params.get('sample') : 'cpu';
  sel.value = first;
  await loadSample(first);
}
start();
if ('serviceWorker' in navigator && !params.has('nosw')) navigator.serviceWorker.register('./sw.js');
