// node smoke.js [board] [phone] [mine] [captions]   the real page in headless Chromium; `mine` downloads SigLIP2 (350 MB) and runs it, `captions` LFM3-VL (1.5 GB) too
import http from 'http'; import fs from 'fs'; import path from 'path'; import os from 'os';
import { launch, waitFor, sleep } from './cdp.js';
const DIR = import.meta.dirname, parts = process.argv.slice(2).length ? process.argv.slice(2) : ['board', 'phone', 'mine', 'captions'];
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', webp: 'image/webp' };
const server = http.createServer((q, r) => {
  const f = path.join(DIR, path.normalize(decodeURIComponent(q.url.split('?')[0])).replace(/\/$/, '/index.html'));
  if (!f.startsWith(DIR + path.sep) || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; }
  r.writeHead(200, { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream', ...(process.env.ONE_THREAD ? {} : { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'credentialless' }) }); r.end(fs.readFileSync(f));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const URL_ = `http://127.0.0.1:${server.address().port}/`;
let bad = 0; const check = (ok, what, more = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what} ${more}`); if (!ok) bad++; };

async function page(size, port, fn, query = '') {
  const c = await launch({ ...size, port });
  try {
    await c.send('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: size.dpr || 1, mobile: !!size.mobile });
    await c.send('Page.navigate', { url: URL_ + query });
    const settle = () => waitFor(() => c.evaluate('!!window.__pm && __pm.magnets.length > 0 && !__pm.busy'), 30000);
    const shot = async (n) => fs.writeFileSync(path.join(DIR, `smoke_${n}.png`), Buffer.from((await c.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
    const mouse = (type, x, y) => c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
    const drag = async (a, b) => { await mouse('mousePressed', ...a); for (let i = 1; i <= 8; i++) await mouse('mouseMoved', a[0] + ((b[0] - a[0]) * i) / 8, a[1] + ((b[1] - a[1]) * i) / 8); await mouse('mouseReleased', ...b); };
    const mid = (js) => c.evaluate(`(() => { const r = (${js}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    await c.send('Inspector.enable'); const crash = setInterval(() => { if (c.events.some((e) => e.method === 'Inspector.targetCrashed')) { console.log('FAIL the tab crashed'); process.exit(1); } }, 500); crash.unref();
    await sleep(3200); await settle(); await fn({ ...c, settle, shot, drag, mid, mouse });
    const errs = c.events.filter((e) => e.method === 'Runtime.exceptionThrown').map((e) => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text); check(!errs.length, 'no errors on the page', errs.join('\n'));
  } finally { c.kill(); }
}
const tile = (w) => `[...document.querySelectorAll('#words .tile')].find((b) => b.textContent === ${JSON.stringify(w)})`;
const mag = (w) => `__pm.magnets.find((m) => m.name === ${JSON.stringify(w)}).el`;
const run = {
  board: () => page({ width: 1280, height: 860 }, 9351, async (p) => {
    check(await p.evaluate('__pm.photos.length') === 140 && await p.evaluate('__pm.magnets.length') === 6, '140 photos, 6 magnets'); await p.shot('board');
    const [x, y] = await p.mid(mag('dog')); await p.drag([x, y], [x + 60, y + 190]); await p.settle();
    check(await p.evaluate(`(() => { const m = __pm.magnets.find((m) => m.name === 'dog'), q = __pm.piles.get(m.id)[0].photo; return Math.hypot(q.x - ${x + 60}, q.y - (${y + 190} - document.querySelector('#board').getBoundingClientRect().top)) < 120; })()`), 'the pile follows its magnet');
    check(!(await p.evaluate(`document.querySelector('#album').open`)), 'a drag does not open the album');
    await p.drag(await p.mid(tile('bird')), [640, 330]); await p.settle(); check(await p.evaluate(`__pm.magnets.some((m) => m.name === 'bird' && Math.abs(m.x - .5) < .02)`), 'a word dragged out of the tray lands where it is dropped');
    await p.drag(await p.mid(mag('bird')), [640, 820]); await p.settle(); check(!(await p.evaluate(`__pm.magnets.some((m) => m.name === 'bird')`)), 'dropped on the tray, it is put away');
    await p.evaluate(`${mag('coffee')}.click()`); await sleep(200); check(await p.evaluate(`document.querySelector('#album').open && document.querySelectorAll('#album .grid canvas').length > 3 && [...document.querySelectorAll('#album .grid span')].every((s) => s.textContent)`), 'album opens, with captions'); await p.shot('album');
    await p.evaluate(`document.querySelector('#album .close').click()`); const [bx, by] = await p.evaluate(`(() => { const m = __pm.magnets.find((m) => m.name === 'dog'), q = __pm.piles.get(m.id).at(-1).photo, r = document.querySelector('#photos').getBoundingClientRect(); return [q.x + r.x, q.y + r.y]; })()`);
    await p.mouse('mousePressed', bx, by); await p.mouse('mouseReleased', bx, by); await sleep(300); check(await p.evaluate(`document.querySelector('#photo').open && document.querySelectorAll('#photo li').length === 5`), 'a tapped photo says what it looks like', await p.evaluate(`document.querySelector('#photo ol').innerText.replace(/\\n/g, ', ')`)); await p.shot('photo');
    await p.evaluate(`document.querySelector('#photo .main').click()`); await p.settle(); check(await p.evaluate(`(() => { const m = __pm.magnets.at(-1); return m.of && __pm.piles.get(m.id)[0].photo.id === m.of; })()`), 'a photo becomes a magnet', await p.evaluate(`__pm.piles.get(__pm.magnets.at(-1).id).length + ' photos on it'`)); await p.shot('photo_magnet');
  }),
  phone: () => page({ width: 390, height: 780, dpr: 2, mobile: true }, 9352, async (p) => {
    check(await p.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'nothing wider than the phone'); await p.shot('phone');
    await p.evaluate(`${tile('mountains')}.click()`); await p.settle(); check(await p.evaluate(`__pm.magnets.length`) === 6, 'a tapped word goes on the board');
    await p.evaluate(`document.querySelector('#mine').click()`); await sleep(200); await p.shot('phone_ask');
  }),
  captions: async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-')), sub = path.join(dir, 'trip/day one'); fs.mkdirSync(sub, { recursive: true });
    await page({ width: 1280, height: 860 }, 9354, async (p) => {
      const urls = await p.evaluate(`(async () => { const i = new Image(); i.src = 'samples/photos.webp'; await i.decode(); return [0, 15, 6].map((n) => { const c = document.createElement('canvas'); c.width = 320; c.height = 240; c.getContext('2d').drawImage(i, -(n % 14) * 320, -Math.floor(n / 14) * 240); return c.toDataURL('image/jpeg', .92); }); })()`);
      const put = (f, u) => { fs.writeFileSync(f, Buffer.from(u.split(',')[1], 'base64')); return f; }; const loose = put(path.join(dir, 'loose.jpg'), urls[2]); put(path.join(sub, 'a.jpg'), urls[0]); put(path.join(sub, 'b.jpg'), urls[1]); fs.writeFileSync(path.join(sub, 'notes.txt'), 'x');
      const data = { items: [], files: [loose, path.join(dir, 'trip')], dragOperationsMask: 1 }, drop = (type) => p.send('Input.dispatchDragEvent', { type, x: 640, y: 400, data });
      await drop('dragEnter'); await drop('dragOver'); await sleep(150); check(await p.evaluate(`getComputedStyle(document.querySelector('#drop')).display === 'grid'`), 'the board shows where to drop'); await p.shot('drop'); await drop('drop');
      await waitFor(() => p.evaluate('__pm.photos.length === 3 && !__pm.reading'), 200000); await p.settle(); check(!(await p.evaluate(`document.body.classList.contains('dropping')`)), 'a photo and a folder inside a folder, dropped together', await p.evaluate(`__pm.photos.map((x) => x.file.name).join(' ')`));
      await p.evaluate(`${mag('dog')}.click(); document.querySelector('#write').click()`); await waitFor(() => p.evaluate(`[...document.querySelectorAll('#album .grid span')].every((s) => s.textContent) && document.querySelector('.writing').hidden`), 400000);
      const said = await p.evaluate(`[...document.querySelectorAll('#album .grid span')].map((s) => s.textContent)`); check(said.length === 1 && said.every((s) => /dog|puppy/i.test(s)), 'captions are written in the album', said.join(' / ')); console.log('     ', await p.evaluate(`document.body.dataset.wrote + ', ' + document.body.dataset.each + ' ms a photo'`)); await p.shot('captions');
      check(await p.evaluate(`document.querySelector('#write').hidden`), 'nothing left to write'); await p.evaluate(`document.querySelector('#album .grid button').click()`); await sleep(200); check(await p.evaluate(`document.querySelectorAll('#photo .tags button').length > 1`), 'the photo shows its tags'); await p.shot('tags'); await p.evaluate(`document.querySelector('#photo .close').click(); document.querySelector('#album .close').click()`);
      await p.evaluate(`${mag('coffee')}.click(); document.querySelector('#write').click()`); await sleep(400); await p.evaluate(`document.querySelector('#write').click()`); await waitFor(() => p.evaluate(`document.querySelector('.writing').hidden`), 5000); check(await p.evaluate(`!__pm.photos.find((x) => x.file.name === 'loose.jpg').note && !document.querySelector('#write').disabled`), 'stopping stops, and it can be started again');
      await p.evaluate(`window.showDirectoryPicker = () => navigator.storage.getDirectory(); document.querySelector('#album .close').click(); document.querySelector('#save').click(); document.querySelector('#ask .main').click()`); await waitFor(() => p.evaluate(`/^Copied/.test(document.querySelector('#status').innerText)`), 10000);
      const text = await p.evaluate(`(async () => (await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('dog')).getFileHandle('captions.txt')).getFile()).text())()`); check(text.includes(said[0]) && text.includes('a.jpg'), 'saved folders carry captions.txt');
      // the same photos after a reload: read from the browser's store
      await p.send('Page.navigate', { url: `${URL_}?yes&ep=wasm&again` }); await sleep(3500); await p.settle(); await drop('dragEnter'); await drop('dragOver'); await drop('drop'); await waitFor(() => p.evaluate('__pm.photos.length === 3 && !__pm.reading'), 60000); check(await p.evaluate(`__pm.photos.filter((x) => x.note).length === 1 && document.body.dataset.ms === '0'`), 'vectors and captions are remembered');
    }, '?yes&ep=wasm'); fs.rmSync(dir, { recursive: true, force: true });
  },
  mine: async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-'));
    await page({ width: 1280, height: 860 }, 9353, async (p) => {
      // eight sample photos, cut from the sheet and given back as files, so the browser's vectors can be held against the shipped ones
      const ids = [0, 1, 6, 15, 36, 42, 63, 130], urls = await p.evaluate(`(async () => { const i = new Image(); i.src = 'samples/photos.webp'; await i.decode(); return [${ids}].map((n) => { const c = document.createElement('canvas'); c.width = 320; c.height = 240; c.getContext('2d').drawImage(i, -(n % 14) * 320, -Math.floor(n / 14) * 240); return c.toDataURL('image/jpeg', .92); }); })()`);
      const files = urls.map((u, i) => { const f = path.join(dir, `p${i}.jpg`); fs.writeFileSync(f, Buffer.from(u.split(',')[1], 'base64')); return f; }); files.push(path.join(dir, 'broken.jpg')); fs.writeFileSync(files.at(-1), 'not a photo');
      await p.evaluate(`window.__s = __pm.photos.map((x) => x.vec)`);
      const give = async () => { const { result } = await p.send('Runtime.evaluate', { expression: `document.querySelector('#files')` }); await p.send('DOM.setFileInputFiles', { files, objectId: result.result.objectId }); await sleep(300); };
      await give(); await waitFor(() => p.evaluate('__pm.photos.length === 8 && !__pm.reading'), 240000); await p.settle();
      const cos = await p.evaluate(`[${ids}].map((n, i) => +__pm.dot(__s[n], __pm.photos[i].vec).toFixed(3))`); check(Math.min(...cos) > 0.85, 'the browser sees the photos as the build did', cos.join(' '));
      check(/1 photo could not/.test(await p.evaluate(`document.querySelector('#status').innerText`)), 'a broken file is reported, not fatal'); console.log('     ', await p.evaluate(`document.body.dataset.on + ', ' + document.body.dataset.ms + ' ms a photo'`));
      await p.evaluate(`document.querySelector('#word').value = 'A Bridge in San Francisco'; document.querySelector('#own').requestSubmit()`); await waitFor(() => p.evaluate(`__pm.magnets.some((m) => m.name === 'a bridge in san francisco')`), 240000); await p.settle();
      check(await p.evaluate(`(() => { const m = __pm.magnets.at(-1); return __pm.piles.get(m.id)[0]?.photo === __pm.photos[3]; })()`), 'a typed phrase finds the Golden Gate'); await p.shot('mine');
      // saving, into the browser's own private folder instead of one picked by hand; twice, so names collide
      const ls = `(async () => { const o = {}, root = await navigator.storage.getDirectory(); for await (const [n, d] of root) { o[n] = []; for await (const [f, h] of d) o[n].push(f + ':' + (await h.getFile()).size); o[n].sort(); } return o; })()`;
      await p.evaluate(`window.showDirectoryPicker = () => navigator.storage.getDirectory()`); const save = async () => { await p.evaluate(`document.querySelector('#save').click(); document.querySelector('#ask .main').click()`); await waitFor(() => p.evaluate(`/^Copied/.test(document.querySelector('#status').innerText)`), 10000); await p.evaluate(`document.querySelector('#status span').textContent = ''`); };
      await save(); const one = await p.evaluate(ls); await save(); const two = await p.evaluate(ls);
      check(one.coffee?.length === 1 && one.coffee[0] === `p2.jpg:${fs.statSync(files[2]).size}`, 'photos are copied whole into their folders', JSON.stringify(Object.keys(one)));
      check(two.coffee.length === 2 && two.coffee.includes(one.coffee[0]), 'saving again overwrites nothing', two.coffee.join(' '));
    }, '?yes&ep=wasm'); fs.rmSync(dir, { recursive: true, force: true });
  },
};
await Promise.all(parts.map((n) => run[n]().catch((e) => check(false, n, e.stack)))); server.close(); console.log(bad ? `${bad} FAILED` : 'all good'); process.exit(bad ? 1 : 0);
