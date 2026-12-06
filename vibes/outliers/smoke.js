// Headless end-to-end check over CDP (zero deps), with everything real: DuckDB-WASM from jsDelivr,
// Chronos-Bolt Tiny's weights from Hugging Face on ONNX Runtime Web (WASM), the matrix profile
// worker, the page, and an offline reload through the service worker.
//   node smoke.js        (CHROME=/path/to/chrome to override)
// Writes smoke_*.png.
import http from 'http';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { fileURLToPath } from 'url';
import { launch, sleep, waitFor } from './cdp.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(DIR);
const PORT = 8827;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.css': 'text/css', '.onnx': 'application/octet-stream' };
let offline = false;
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(ROOT, u.endsWith('/') ? u + 'index.html' : u);
  if (offline || !f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(offline ? 503 : 404); res.end(); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${extra ? '  ' + extra : ''}`); if (!ok) failed++; };

// a CSV the way a real export looks: an id, a device column, a reading with a spike, a gap
const csv = path.join(os.tmpdir(), 'outliers-smoke.csv');
{
  const rows = ['id,device,reading_time,reading'];
  for (let i = 0; i < 1500; i++) {
    const t = new Date(Date.UTC(2026, 0, 1) + i * 60e3).toISOString().replace('T', ' ').slice(0, 19);
    let v = 50 + 10 * Math.sin(i / 60 * 2 * Math.PI) + Math.sin(i * 12.9898) * 0.8;
    if (i === 900) v += 40;
    rows.push(`${i},pump-3,${t},${i >= 400 && i < 405 ? '' : v.toFixed(3)}`);
  }
  fs.writeFileSync(csv, rows.join('\n'));
}

(async () => {
  await new Promise((r) => server.listen(PORT, r));
  const b = await launch({ port: 9383, width: 1300, height: 1000 });
  const errors = [];
  const collect = () => {
    for (const e of b.events.splice(0)) {
      if (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error') errors.push(e.params.args.map((a) => a.value || a.description).join(' '));
      if (e.method === 'Runtime.exceptionThrown') errors.push(e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text);
    }
  };
  const shot = async (name) => { const r = await b.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(DIR, `smoke_${name}.png`), Buffer.from(r.result.data, 'base64')); };
  const ev = (js) => b.evaluate(js);
  const card = (id) => ev(`(() => { const c = document.querySelector('#card-${id}'), s = window.outliers.state.det['${id}']; return { stats: c.querySelector('.stats').textContent, err: c.querySelector('.err').textContent, flags: s.flags.length, score: s.score || null }; })()`);
  const settled = (ms = 240000) => waitFor(() => ev(`window.outliers && window.outliers.ready && !!window.outliers.state.band && !!window.outliers.state.mp && !!window.outliers.state.rcf`), ms);
  try {
    const url = `http://127.0.0.1:${PORT}/outliers/`;
    await b.send('Page.navigate', { url });
    await waitFor(() => ev(`/DuckDB|points/.test(document.querySelector('#status').textContent)`), 60000);
    const t0 = Date.now();
    await settled();
    collect();
    const duck = await ev(`window.outliers.duckdb`);
    check('DuckDB-WASM starts', !!duck?.version, `${duck?.version} ${duck?.bundle}`);
    check('the sample is a 4,032-row series table', (await ev(`window.outliers.db.rows('SELECT count(*) AS n FROM series')`))[0].n === 4032);
    check('the model loads and forecasts', await ev(`window.outliers.state.model === 'ready' && window.outliers.state.band.length === 4032 * 9`), `${((Date.now() - t0) / 1000).toFixed(1)} s with the 35 MB download, forecast ${(await ev('window.outliers.state.forecastMs')).toFixed(0)} ms`);
    check('forecast table holds every point after the warm-up', (await ev(`window.outliers.db.rows('SELECT count(*) AS n, min(i) AS a FROM forecast')`))[0].n === 4032 - 64);
    await sleep(500);
    await shot('cpu');

    // the network in the browser against the official Chronos pipeline (tools/reference.json), at the
    // pipeline's own padding and padded to 128 patches as the rolling forecast pads short contexts
    const ref = await (await fetch(`http://127.0.0.1:${PORT}/outliers/tools/reference.json`)).json();
    const worst = await ev(`(async () => {
      const { prepare, patchesFor, HORIZON } = await import('./chronos.js');
      const ref = ${JSON.stringify(ref.cases)}; let worst = 0;
      for (const c of Object.values(ref)) {
        const ctx = c.context.map((v) => (v == null ? NaN : v));
        for (const np of [patchesFor(ctx.length), 128]) {
          const p = prepare(ctx, np);
          const { q } = await window.outliers.ask({ type: 'raw', patches: p.patches, mask: p.mask, B: 1, nPatches: np });
          let e = 0, m = 0;
          for (let k = 0; k < 9; k++) for (let h = 0; h < HORIZON; h++) { e = Math.max(e, Math.abs(q[k * HORIZON + h] * p.scale + p.loc - c.quantiles[k][h])); m = Math.max(m, Math.abs(c.quantiles[k][h])); }
          worst = Math.max(worst, e / m);
        }
      }
      return worst; })()`);
    check('ONNX Runtime Web matches the Chronos pipeline', worst < 1e-4, `worst relative error ${worst.toExponential(2)} over ${Object.keys(ref.cases).length} cases x 2 paddings`);

    // what each detector catches on the server CPU sample
    const z = await card('z'), fl = await card('flat'), ch = await card('chronos'), va = await card('var');
    check('z-score catches the spike', z.score?.caught[0], z.stats);
    check('flatline catches the hung agent and nothing else', fl.score?.caught[1] && fl.score.falseAlarms === 0, fl.stats);
    check('variance shift catches the noisy neighbour', va.score?.caught[4], va.stats);
    check('Chronos catches 4 of 5 with few false alarms', ch.score?.hits >= 4 && ch.score.falseAlarms <= 8, ch.stats);
    const rc = await card('rcf');
    check('Random Cut Forest runs and catches the level shift and the noisy neighbour', rc.score?.caught[2] && rc.score.caught[4] && !rc.err, rc.stats);
    check('Chronos catches the missing afternoon peak', ch.score?.caught[3]);

    // the heartbeat: the matrix profile finds both shape anomalies and nothing else
    await ev(`(() => { const s = document.querySelector('#dataset'); s.value = 'heartbeat'; s.dispatchEvent(new Event('change')); })()`);
    await waitFor(() => ev(`window.outliers.state.values.length === 6000`), 20000);
    await settled();
    const mp = await card('mp');
    check('matrix profile: both odd beats, no false alarm', mp.score?.hits === 2 && mp.score.falseAlarms === 0, `${mp.stats} (m=${await ev('window.outliers.state.params.m')})`);
    await sleep(300);
    await shot('heartbeat');

    // edit a detector's SQL: an error shows, the default comes back
    await ev(`(() => { const c = document.querySelector('#card-z'); c.querySelector('details').open = true; c.querySelector('textarea').value = 'SELECT nope FROM series'; c.querySelector('.run').click(); })()`);
    await waitFor(async () => (await card('z')).err.length > 0, 5000);
    check('a bad query shows DuckDB\'s error', /nope/i.test((await card('z')).err), (await card('z')).err.split('\n')[0]);
    await ev(`document.querySelector('#card-z .reset').click()`);
    await waitFor(async () => !(await card('z')).err && (await card('z')).flags > 0, 5000);
    check('Default restores the query', true, (await card('z')).stats);
    await ev(`(() => { const c = document.querySelector('#card-z'); c.querySelector('textarea').value = c.querySelector('textarea').value.replace('> 3.5', '> 2.5'); c.querySelector('.run').click(); })()`);
    await waitFor(async () => (await card('z')).flags > 181, 5000);
    check('an edited threshold reruns', true, (await card('z')).stats);
    await ev(`document.querySelector('#card-z .reset').click()`);

    // zoom: the wheel narrows the view, a lane click zooms to a detection, double-click shows all
    const box = await ev(`(() => { const r = document.querySelector('#chart').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
    await b.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: box.x + box.w / 2, y: box.y + 150, deltaX: 0, deltaY: -600 });
    await sleep(200);
    const v1 = await ev('window.outliers.state.view');
    check('the wheel zooms in', v1[1] - v1[0] < 3000, JSON.stringify(v1.map(Math.round)));
    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x + box.w * 0.45, y: box.y + 150 });
    await sleep(200);
    check('hover shows a tooltip with the forecast', await ev(`!document.querySelector('#tip').hidden && /forecast/.test(document.querySelector('#tip').textContent)`));
    await shot('zoom');
    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x + 20, y: box.y + 20 });

    // a file of your own: picked columns, missing readings, a spike
    const doc = await b.send('DOM.getDocument', {});
    const input = await b.send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#file' });
    await b.send('DOM.setFileInputFiles', { nodeId: input.result.nodeId, files: [csv] });
    await waitFor(() => ev(`window.outliers.state.values.length === 1500`), 20000);
    await settled();
    const src = await ev(`document.querySelector('#source').value`);
    check('a CSV picks its time and reading columns', /"reading_time" AS ts/.test(src) && /"reading" AS value/.test(src), src.split('\n').slice(1).join(' '));
    const gap = await ev(`window.outliers.state.det.gap.flags`), zf = await ev(`window.outliers.state.det.z.flags.map((f) => f.i)`);
    check('the file\'s missing readings and spike are found', gap.length === 1 && gap[0].i === 400 && gap[0].len === 5 && zf.includes(900), `gap ${JSON.stringify(gap)}, z ${JSON.stringify(zf)}`);
    check('the forecast runs on the file', await ev(`window.outliers.state.band.length === 1500 * 9 && window.outliers.state.det.chronos.flags.some((f) => f.i === 900)`));
    await shot('file');

    // the console
    await ev(`(() => { document.querySelector('#consoleBox').open = true; document.querySelector('#console').value = "SELECT count(*) AS n, count(value) AS observed, (SELECT count(*) FROM forecast) AS forecast FROM series"; document.querySelector('#consoleRun').click(); })()`);
    await waitFor(() => ev(`!!document.querySelector('#consoleOut td')`), 5000);
    check('the console queries the tables', await ev(`[...document.querySelectorAll('#consoleOut td')].map((t) => t.textContent).join(',')`) === '1500,1495,1436');

    // a phone
    await b.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await sleep(500);
    check('fits a phone', await ev(`document.documentElement.scrollWidth <= window.innerWidth + 1`));
    await shot('phone');
    await b.send('Emulation.clearDeviceMetricsOverride', {});

    // offline: once the service worker controls the page, load once to fill its cache, then with the server gone
    await waitFor(() => ev(`navigator.serviceWorker.ready.then(() => true)`), 20000);
    await b.send('Page.navigate', { url: url + '?sample=sensor' });
    await waitFor(() => ev(`!!navigator.serviceWorker.controller`), 20000);
    await settled();
    offline = true;
    await b.send('Network.enable');
    await b.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await b.send('Page.navigate', { url: url + '?sample=sensor' });
    await settled(60000).catch(() => {});
    const off = await ev(`({ n: window.outliers?.state.values.length, band: !!window.outliers?.state.band, status: document.querySelector('#status').textContent })`);
    check('offline: DuckDB, the model and the sample load from the cache', off.n === 1440 && off.band, JSON.stringify(off));
    const sc = await card('chronos');
    check('offline: the greenhouse sample is scored', !!sc.score, sc.stats);
    await shot('offline');
    collect();
    check('no errors on the page', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    check('smoke ran to the end', false, e.stack);
  } finally {
    b.kill(); server.close();
    console.log(failed ? `${failed} failed` : 'all passed');
    process.exit(failed ? 1 : 0);
  }
})();
