// node smoke.js [desk] [views] [round] [phone] [offline] [all]   the real page in headless Chromium. `all` takes a picture of every step into a folder ($SHOTS).
import http from 'http'; import fs from 'fs'; import path from 'path'; import os from 'os';
import { launch, waitFor, sleep } from './cdp.js';
const DIR = import.meta.dirname, parts = process.argv.slice(2).length ? process.argv.slice(2) : ['desk', 'views', 'round', 'phone', 'offline'], SHOTS = process.env.SHOTS || path.join(os.tmpdir(), 'tatame');
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', woff2: 'font/woff2', webmanifest: 'application/manifest+json', png: 'image/png', webp: 'image/webp' };
// Serves this folder as /tatame/, and ../pwa next to it, on this computer only.
const serve = (q, r) => {
  const p = path.normalize(decodeURIComponent(q.url.split('?')[0])).replace(/\/$/, '/index.html'), f = p.startsWith('/tatame/') ? path.join(DIR, p.slice(8)) : p === '/pwa/install.js' ? path.join(DIR, '..', p) : ''; if (!f || (f !== path.join(DIR, '../pwa/install.js') && !f.startsWith(DIR + path.sep)) || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; }
  r.writeHead(200, { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream' }); r.end(fs.readFileSync(f));
};
const server = http.createServer(serve).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
let bad = 0; const check = (ok, what, more = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what} ${more}`); if (!ok) bad++; };
async function page(size, port, hash, fn) {
  const c = await launch({ ...size, port, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    await c.send('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: size.dpr || 1, mobile: !!size.mobile }); await c.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/tatame/${hash}` });
    await waitFor(() => c.evaluate('!!window.__t'), 40000); await c.evaluate('__t.slowOk = __t.stage.nice, __t.stage.nice = (on) => on && __t.slowOk.call(__t.stage, on)');       // software rendering is slow; keep the full picture
    // Holds the picture at a part (0 to 1) of the step.
    const hold = async (p) => { await c.evaluate(`document.querySelector('#play').getAttribute('aria-label') === 'Pause' && document.querySelector('#play').click(); __t.S.clock.seek?.(${p}); __t.stage.first = true`); await c.evaluate('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))))'); await sleep(150); };
    const shot = async (n, dir = DIR) => fs.writeFileSync(path.join(dir, `${dir === DIR ? 'smoke_' : ''}${n}.png`), Buffer.from((await c.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); const click = (s) => c.evaluate(`document.querySelector(${JSON.stringify(s)}).click()`);
    await sleep(900); await fn({ ...c, hold, shot, click }); const errs = c.events.filter((e) => e.method === 'Runtime.exceptionThrown' || (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error')).map((e) => e.params.exceptionDetails?.exception?.description || e.params.args?.map((a) => a.value || a.description).join(' ')); check(!errs.length, 'no errors on the page', errs.slice(0, 2).join('\n').slice(0, 1500));
  } finally { c.kill(); }
}
const desk = { width: 1360, height: 860 }, text = 'document.querySelector("#text").textContent';
const run = {
  desk: () => page(desk, 9361, '#hipbump/2', async (p) => {
    check((await p.evaluate(text)).includes('Post and reach over'), 'a link opens its step'); await p.hold(1); await p.shot('desk'); const a = await p.evaluate('__t.stage.camera.position.toArray()'); const drag = (type, x, y) => p.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
    await drag('mousePressed', 700, 300); for (let i = 1; i < 6; i++) await drag('mouseMoved', 700 + i * 30, 300); await drag('mouseReleased', 850, 300); await sleep(700); const b = await p.evaluate('__t.stage.camera.position.toArray()'); check(Math.hypot(a[0] - b[0], a[2] - b[2]) > .4, 'dragging walks around them'); await p.click('#next'); check((await p.evaluate(text)).includes('Bump'), 'next step'); await p.click('#flow'); check(await p.evaluate('__t.S.flow && __t.S.step === 0'), 'all steps starts at the first'); check(await p.evaluate('__t.saved.seen.hipbump.length') === 2, 'steps you saw are kept');
  }),
  views: () => page(desk, 9362, '#choke/4', async (p) => { await p.hold(1); await p.shot('choke'); await p.click('[data-view=ghost]'); await p.hold(1); await p.shot('ghost'); await p.click('[data-view=ghost]'); await p.evaluate('location.hash = "#armbar/3"'); await sleep(300); await p.click('[data-view=eyes]'); await p.hold(1); await sleep(900); await p.shot('eyes'); await p.click('[data-view=eyes]'); await p.click('[data-view=mirror]'); await p.hold(1); check(await p.evaluate('__t.stage.world.scale.x') === -1, 'the other side'); await p.shot('mirror'); }),
  round: () => page(desk, 9363, '#round', async (p) => {
    const pick = (right) => p.evaluate(`(() => { const R = __t.S.round, q = import('./lessons.js').then(({ ROUND }) => { const a = ROUND.stops[R.i].answers, want = ${right} ? a[0][0] : a[1][0]; [...document.querySelectorAll('.answers button')].find((b) => b.firstChild.textContent === want).click(); return R.i; }); return q; })()`);
    await pick(false); check(await p.evaluate('__t.S.round.i === 0 && !!document.querySelector(".wrong small")'), 'a wrong answer says why and waits'); await p.shot('round');
    for (let i = 0; i < 12; i++) { await waitFor(() => p.evaluate(`__t.S.round.i === ${i} && !__t.S.round.go`), 60000); await pick(true); await p.evaluate('__t.S.speed = 12'); } await waitFor(() => p.evaluate('__t.S.round.over'), 60000); check(await p.evaluate('__t.saved.round') === 11, 'eleven of twelve after one mistake');
  }),
  phone: () => Promise.all([['phone', 390, 844], ['small', 320, 568], ['side', 844, 390]].map(([name, width, height], k) => page({ width, height, dpr: name === 'phone' ? 2 : 1, mobile: true }, 9380 + k, '#retain/4', async (p) => {
    // Every button is inside the screen, on top, and big enough for a thumb.
    const reach = `[...document.querySelectorAll('main button')].filter((b) => b.offsetParent).filter((b) => { const r = b.getBoundingClientRect(); return !(r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && r.height >= 40 && b.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2))); }).map((b) => b.textContent || b.id).join()`;
    await p.evaluate("location.hash = '#retain/1'"); await p.hold(1); const a = await p.evaluate(reach); await p.evaluate("location.hash = '#retain/4'"); await p.hold(1); await p.shot(name); const view = await p.evaluate('document.querySelector("#view").clientHeight / innerHeight');
    await p.click('#open'); await sleep(400); if (name === 'phone') await p.shot('phone_list'); await p.click('.round'); await waitFor(() => p.evaluate('getComputedStyle(document.querySelector("#menu")).visibility === "hidden"'), 8000); await sleep(200); const b = await p.evaluate(reach); check(!a && !b, `${name}: every button can be reached`, a + b); check(view > .4, `${name}: the athletes have room`, `${Math.round(view * 100)}% of the height`);
  }))),
  // Visit once, close the browser, throw away its ordinary cache, stop the server and cut the network: it has to open from what it stored.
  offline: async () => {
    const own = http.createServer(serve).listen(0, '127.0.0.1'); await new Promise((r) => own.once('listening', r)); const url = `http://127.0.0.1:${own.address().port}/tatame/`, keep = fs.mkdtempSync(path.join(os.tmpdir(), 'tatame-offline-')), gpu = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
    try {
      const a = await launch({ width: 390, height: 844, port: 9365, args: gpu, keep }); await a.send('Page.navigate', { url }); await waitFor(() => a.evaluate('/without a connection/.test(document.querySelector("#offline").textContent)'), 60000); a.send('Browser.close'); await sleep(2500); a.kill();
      own.closeAllConnections(); await new Promise((r) => own.close(r)); fs.rmSync(path.join(keep, 'Default/Cache'), { recursive: true, force: true });
      const b = await launch({ width: 390, height: 844, port: 9367, args: [...gpu, '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'], keep });
      try {
        await b.send('Network.enable'); await b.send('Page.navigate', { url: `${url}#standing/4` }); await waitFor(() => b.evaluate('!!window.__t'), 40000); await sleep(1500); check(await b.evaluate('document.querySelector("#title b").textContent === "Guard against a standing pass" && __t.stage.renderer.info.render.triangles > 0'), 'offline: opens and draws a lesson');
        check(await b.evaluate('document.fonts.ready.then(() => document.fonts.check("600 20px \\"Barlow Semi Condensed\\"") && [...document.fonts].some((f) => f.status === "loaded"))'), 'offline: with its own fonts'); check(await b.evaluate('fetch("https://unpkg.com/").then(() => false, () => true)'), 'offline: the network really was off'); fs.writeFileSync(path.join(DIR, 'smoke_offline.png'), Buffer.from((await b.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
      } finally { b.kill(); }
    } finally { await sleep(500); fs.rmSync(keep, { recursive: true, force: true }); }
  },
  face: () => page({ width: 1000, height: 600 }, 9366, '#hipbump/2', async (p) => { await p.hold(1); for (const k of [0, 1]) { await p.evaluate(`(() => { const s = __t.stage; s.mine = true; s.controls.enabled = false; const r = s.renderer, f = __t.motion.spot(${k}, 'head'), g = __t.motion.point(${k}, 'head', [.35, 1.68, .75]); s.camera.position.set(...g); s.camera.lookAt(...f); s.camera.clearViewOffset(); s.camera.updateMatrixWorld(); s.draw = () => s.composer.render(); s.controls.update = () => {}; })()`); await sleep(500); await p.shot('face' + k, os.tmpdir()); } }),
  all: async () => { fs.mkdirSync(SHOTS, { recursive: true }); const { LESSONS } = await import('./lessons.js'); await Promise.all([0, 1, 2, 3, 4, 5].map((k) => page({ width: 900, height: 700 }, 9370 + k, '', async (p) => { for (const l of LESSONS.filter((_, i) => i % 6 === k)) for (let i = 0; i < l.steps.length; i++) { await p.evaluate(`location.hash = '#${l.id}/${i + 1}'`); await sleep(120); for (const x of l.steps[i].at[0] === l.steps[i].at[1] ? [1] : [.5, 1]) { await p.hold(x); await p.shot(`${l.id}_${i + 1}_${x === 1 ? 'b' : 'a'}`, SHOTS); } } }))); },
};
try { await Promise.all(parts.map((x) => run[x]())); } catch (e) { console.log('FAIL', e.message); bad++; } server.close(); console.log(bad ? `${bad} failed` : 'all good'); setTimeout(() => process.exit(bad ? 1 : 0), 500);
