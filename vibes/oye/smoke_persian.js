// Headless check of Persian in the page and of speed.html, over CDP (zero deps). There is no GPU
// here, so both models are stand-ins (tools/fake-persian-worker.js, tools/fake-gemma-worker.js);
// the page, the language switch, the audio path and the layout are real.
//   node smoke_persian.js        (CHROME=/path/to/chrome to override)
// Writes smoke_persian.png and smoke_speed.png.
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { launch, waitFor } from './cdp.js';

const DIR = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.dirname(DIR), PORT = 8819;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(ROOT, u.endsWith('/') ? `${u}index.html` : u);
  if (!f.startsWith(ROOT + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${extra ? `  ${extra}` : ''}`); if (!ok) failed++; };

await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const b = await launch({ port: 9373, width: 1100, height: 760 });
const ev = (js) => b.evaluate(js);
const shot = async (name) => { const r = await b.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(DIR, `smoke_${name}.png`), Buffer.from(r.result.data, 'base64')); };
const ready = () => waitFor(() => ev(`document.querySelector('#status').textContent.startsWith('Ready')`), 60000);
const setFile = async (file) => {
  const doc = await b.send('DOM.getDocument', {});
  const input = await b.send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#file' });
  await b.send('DOM.setFileInputFiles', { nodeId: input.result.nodeId, files: [file] });
};
const rows = () => ev(`[...document.querySelectorAll('.line')].map((l) => ({ en: l.querySelector('.en').textContent, fa: l.querySelector('.es span').textContent, from: l.dataset.from, dur: l.dataset.dur, dir: getComputedStyle(l.querySelector('.es span')).direction }))`);
const type = (t) => ev(`window.oye.translateTyped(${JSON.stringify(t)})`);
const status = () => ev(`document.querySelector('#status').textContent`);
const base = `http://127.0.0.1:${PORT}/oye/`;
const fakes = 'nogpucheck&nosw&persianWorker=./tools/fake-persian-worker.js&gemmaWorker=./tools/fake-gemma-worker.js';
try {
  // the translator is a stand-in here too: smoke.js runs the real OPUS-MT
  await b.send('Page.navigate', { url: `${base}?${fakes}&voxtralWorker=./tools/fake-voxtral-worker.js&translator=./tools/fake-gemma-worker.js` });
  await ready();
  check('Spanish is still the language it starts with', await ev(`window.oye.dir === 'auto' && [...window.oye.panes.keys()].join() === 'voxtral' && document.querySelector('#langSel').value === 'es'`));
  check('the engines menu leaves Persian out', await ev(`document.querySelectorAll('#engines input').length === 2`));
  await ev(`document.querySelector('#dirBtn').click()`); await ev(`document.querySelector('#dirBtn').click()`); await ev(`document.querySelector('#dirBtn').click()`);
  check('the direction button goes round without reaching Persian', await ev(`window.oye.dir === 'auto'`));
  await type('سلام');
  check('typed Persian points to the language menu', /⋯ menu/.test(await status()));

  const pick = (v) => ev(`(() => { const s = document.querySelector('#langSel'); s.value = '${v}'; s.dispatchEvent(new Event('change')); })()`);
  await pick('fa');
  await waitFor(() => ev(`window.oye.panes.get('persian')?.ready`), 10000); await ready();
  check('picking Persian swaps the engine', await ev(`window.oye.dir === 'fa-en' && [...window.oye.panes.keys()].join() === 'persian' && document.querySelector('#dirBtn').textContent === 'فارسی → English' && localStorage.getItem('oye-dir') === 'fa-en'`));
  await ev(`document.querySelector('#dirBtn').click()`);
  check('the direction button then opens the menu', await ev(`!document.querySelector('#moreMenu').hidden && window.oye.dir === 'fa-en'`));
  await ev(`document.body.click()`);

  await setFile(path.join(DIR, 'persian-sample.mp3'));
  await waitFor(() => ev(`window.oye.source?.kind === 'file'`), 10000);
  check('the language is locked while it listens', await ev(`document.querySelector('#langSel').disabled`));
  await waitFor(() => ev(`document.querySelector('.live .es').textContent.includes('پول')`), 15000);
  check('a held fragment shows as the line being heard', true);
  await waitFor(async () => (await rows()).filter((r) => r.en !== '…').length >= 3, 20000);
  await shot('persian');
  await ev(`window.oye.stop()`);
  await waitFor(() => ev(`![...window.oye.panes.values()].some((p) => p.running)`), 10000);
  const R = await rows();
  check('Persian lines are translated, right to left', R[0].en === 'Music is the ladder of the soul.' && R[0].from === 'fa' && R[0].dir === 'rtl', JSON.stringify(R[0]));
  check('a fragment is translated with what follows it', R[1].fa === 'هر جا پول باشه، خطر آلودگی هست.' && R[1].dur === '6', R[1].fa);
  check('the language unlocks', await ev(`!document.querySelector('#langSel').disabled`));
  check('subtitles and transcript take it', await ev(`window.oye.subtitlesText(true).includes('پول') && window.oye.transcriptText().includes('FA: موسیقی')`));
  await type('من صبح‌ها می‌روم');
  await waitFor(async () => (await rows()).at(-1).en.startsWith('I leave'), 5000);
  check('a typed Persian line is translated', true);
  await type('بله'); await waitFor(async () => (await rows()).at(-1).en === '–', 5000);
  check('a line with no translation says so', true);
  const n = (await rows()).length; await type('hello');
  check('typed English is refused with a reason', /type in Persian/.test(await status()) && (await rows()).length === n);

  await ev(`window.confirm = () => false`); await pick('es');
  check('declining to clear the captions keeps Persian', await ev(`window.oye.dir === 'fa-en' && document.querySelector('#langSel').value === 'fa'`) && (await rows()).length === n);
  await ev(`window.confirm = () => true`); await pick('es');
  await waitFor(() => ev(`window.oye.panes.get('voxtral')?.ready`), 10000);
  check('and back to Spanish', await ev(`window.oye.dir === 'auto' && [...window.oye.panes.keys()].join() === 'voxtral' && document.querySelectorAll('#engines input').length === 2`));
  await b.send('Page.navigate', { url: `${base}?${fakes}&dir=fa-en` });
  await ready();
  check('?dir=fa-en opens in Persian', await ev(`[...window.oye.panes.keys()].join() === 'persian'`));

  // the speed test, fed six times faster than real time
  await b.send('Page.navigate', { url: `${base}speed.html?${fakes}&rate=6` });
  await waitFor(() => ev(`!!window.speed`), 10000);
  await ev(`document.querySelector('#run').click()`);
  await waitFor(() => ev(`!!window.speed.results || document.querySelector('#state').className === 'error'`), 40000);
  const s = await ev(`window.speed.results && { v: window.speed.results.verdict, d: window.speed.results.delayMs, n: window.speed.results.lines.length }`);
  check('the speed test times each line', s && s.n >= 12 && s.d > 0 && s.d < 6000, JSON.stringify(s) || await ev(`document.querySelector('#state').textContent`));
  await shot('speed');
  await ev(`window.scrollTo(0, 0)`);
  const errors = b.events.filter((e) => e.method === 'Runtime.exceptionThrown').map((e) => e.params.exceptionDetails.exception?.description);
  check('no errors in the console', !errors.length, errors.slice(0, 3).join(' | '));
} catch (e) {
  check(`run: ${e.message}`, false, await status().catch(() => ''));
  await shot('crash').catch(() => {});
}
b.kill(); server.close();
console.log(failed ? `${failed} failed` : 'all passed');
setTimeout(() => process.exit(failed ? 1 : 0), 500);
