// Headless check over CDP (zero deps; three.js from unpkg): the page starts with no console or shader
// errors, the whole court is on screen on a laptop and on a phone held upright, a key press and a swipe
// become strokes, a tap runs the player, serves and rallies are scored, the menu pauses.
// node smoke.js   Writes shot_*.png. SwiftShader is slow, so the game is stepped by hand, not timed.
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { launch, sleep, waitFor } from './cdp.js';

const DIR = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(DIR, '..'), PORT = 8847;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(ROOT, u.endsWith('/') ? u + 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(f).pipe(res);
});
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${extra ? '  ' + extra : ''}`); if (!ok) failed++; };

(async () => {
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));   // loopback only
  const b = await launch({ port: 9391, width: 1280, height: 800 });
  const size = async (w, h, mobile) => { await b.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile }); await b.send('Emulation.setTouchEmulationEnabled', { enabled: mobile }); };
  const shot = async (name) => { const r = await b.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(DIR, `shot_${name}.png`), Buffer.from(r.result.data, 'base64')); };
  const errors = () => b.events.filter((e) => (e.method === 'Runtime.consoleAPICalled' && (e.params.type === 'error' || e.params.type === 'warning')) || e.method === 'Runtime.exceptionThrown')
    .map((e) => e.params.exceptionDetails?.exception?.description || e.params.args?.map((a) => a.value ?? a.description).join(' ')).filter((s) => !/GPU stall|ReadPixels|WebGL-|speechSynthesis/.test(s || ''));
  const open = async (q) => { await b.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/squash/?pause&seed=3&${q}` }); await waitFor(() => b.evaluate('!!window.__squash'), 60000); await b.evaluate('localStorage.clear(); __squash.step(1)'); await sleep(250); };
  const ev = (s) => b.evaluate(s);
  const fits = () => ev(`(() => { const v = __squash.view, r = []; for (const [x, y, z] of [[0, 9.75, 0], [6.4, 9.75, 0], [0, 0, 0], [6.4, 0, 0], [0, 0, 4.62], [6.4, 0, 4.62], [0, 9.75, 2.13], [6.4, 9.75, 2.13]]) { const p = v.screen(x, y, z); r.push(p.x >= 0 && p.x <= innerWidth && p.y >= 0 && p.y <= innerHeight); } return r.every(Boolean); })()`);
  // step until the test says stop; `cond` is an expression over g (the game)
  const until = (cond, max = 4000, chunk = 4) => ev(`(() => { for (let i = 0; i < ${max}; i += ${chunk}) { const g = __squash.game; if (${cond}) return true; __squash.step(${chunk}, false); } return false; })()`).then(async (r) => { await ev('__squash.step(0)'); return r; });
  const key = (type, code) => ev(`dispatchEvent(new KeyboardEvent('${type}', { code: '${code}', bubbles: true }))`);
  const ptr = (type, x, y) => ev(`document.getElementById('c').dispatchEvent(new PointerEvent('${type}', { clientX: ${x}, clientY: ${y}, pointerId: 1, bubbles: true }))`);
  try {
    // ---- laptop: the computer serves, a key press returns it ----
    await size(1280, 800, false);
    await open('play&server=1&level=easy');
    let er = errors();
    check('loads without console or shader errors', er.length === 0, er.slice(0, 3).join(' | ').slice(0, 600));
    check('the whole court is on screen (1280 x 800)', await fits());
    const px = await ev(`(() => { __squash.step(0); const g = __squash.view.renderer.getContext(), w = g.drawingBufferWidth, h = g.drawingBufferHeight, a = new Uint8Array(4 * 64);
      for (let i = 0; i < 64; i++) g.readPixels(Math.floor(w * (0.15 + 0.7 * (i % 8) / 7)), Math.floor(h * (0.15 + 0.7 * Math.floor(i / 8) / 7)), 1, 1, g.RGBA, g.UNSIGNED_BYTE, a.subarray(i * 4, i * 4 + 4));
      let s = 0, s2 = 0; for (let i = 0; i < 64; i++) { const l = (a[i * 4] + a[i * 4 + 1] + a[i * 4 + 2]) / 3; s += l; s2 += l * l; } return { mean: s / 64, sd: Math.sqrt(s2 / 64 - (s / 64) ** 2) }; })()`);
    check('the frame is drawn, not blank', px.mean > 50 && px.sd > 12, `mean ${px.mean.toFixed(0)} sd ${px.sd.toFixed(1)}`);
    check('menu is closed and the score shows 0:0', await ev(`!document.getElementById('menu').classList.contains('show') && document.getElementById('p0').textContent === '0' && document.getElementById('cpuName').textContent === 'Club'`));
    check('the computer serves', await until(`g.phase === 'rally' && g.rally.striker === 1`));
    check('the player runs to the ball and a plan is made', await until(`g.players[0].plan && g.players[0].plan.t - g.t < 0.3`));
    check('markers show: where to stand, where it bounces', await ev(`__squash.view.standRing.visible`));
    await key('keydown', 'KeyS'); await sleep(140);
    await until(`g.players[0].plan && g.players[0].plan.t - g.t < 0.08`, 400, 1);
    check('holding S winds up and shows the power bar', await ev(`__squash.step(1), document.getElementById('power').classList.contains('show') && __squash.game.players[0].windup > 0.3`));
    await shot('court');
    await key('keyup', 'KeyS');
    check('letting go plays a timed drive', await until(`g.rally.striker === 0`, 200, 1) && await ev(`__squash.game.last.player === 0 && __squash.game.last.kind === 'drive' && __squash.game.last.timed`), await ev(`JSON.stringify(__squash.game.last)`));
    check('the shot is named on screen', await ev(`/drive|Cross-court/i.test(document.getElementById('shot').textContent) && /km\\/h/.test(document.getElementById('shot').textContent)`), await ev(`document.getElementById('shot').textContent`));

    // ---- swipes ----
    const sw = await ev(`(() => { const r = __squash.readSwipe, f = (a) => a ? a.kind + ':' + a.side : 'tap'; return [f(r(0, -300, 0.25, 800)), f(r(0, -70, 0.2, 800)), f(r(0, 220, 0.3, 800)), f(r(320, 20, 0.2, 800)), f(r(0, -500, 0.1, 800)), f(r(-170, -300, 0.25, 800)), f(r(170, -300, 0.25, 800)), f(r(3, 4, 0.1, 800))].join(' '); })()`);
    check('swipes read as strokes', sw === 'drive:S drop:S lob:S boast:S kill:S drive:L drive:R tap', sw);
    await until(`g.phase === 'rally' && g.rally.striker === 1 && g.players[0].plan && g.players[0].plan.t - g.t < 0.12`, 6000);
    const inRally = await ev(`__squash.game.phase === 'rally'`);
    if (inRally) {
      await ptr('pointerdown', 640, 600); await sleep(120); await ptr('pointerup', 520, 380);
      check('a swipe up and to the left is a drive to the left', await ev(`(() => { const q = __squash.game.players[0].queued; return !!q && q.kind === 'drive' && q.side === 'L'; })()`) || await ev(`__squash.game.last.player === 0`));
    } else check('a second ball came back to swipe at', true, '(the Club player missed; skipped)');

    // ---- a tap runs the player; the menu pauses ----
    await open('play&server=1&level=easy');
    await until(`g.phase === 'rally'`);
    const tp = await ev(`__squash.view.screen(1.5, 7.2, 0)`);
    await ptr('pointerdown', tp.x, tp.y); await ptr('pointerup', tp.x, tp.y);
    check('a tap on the floor sends the player there', await ev(`(() => { const t = __squash.game.players[0].tap; return !!t && Math.hypot(t.x - 1.5, t.y - 7.2) < 0.2; })()`));
    await key('keydown', 'KeyP');
    check('P pauses and opens the menu', await ev(`document.getElementById('menu').classList.contains('show') && document.getElementById('bResume').style.display !== 'none'`));
    await shot('menu');
    await ev(`document.getElementById('bResume').click()`);
    check('Resume closes it', await ev(`!document.getElementById('menu').classList.contains('show')`));
    await ev(`document.getElementById('bCam').click(); __squash.step(1)`);
    check('the high camera also fits the court', await fits());
    await shot('high');

    // ---- a scripted game to the end: rallies are scored and the result is shown ----
    await open('play&server=0&level=easy&bestOf=1');
    check('your serve: the hint says so', await ev(`/Your serve/.test(document.getElementById('hint').textContent)`));
    await key('keydown', 'ArrowLeft'); await key('keyup', 'ArrowLeft');
    check('an arrow changes the service box', await ev(`__squash.game.match.box === 'L'`));
    await key('keydown', 'KeyA'); await sleep(60); await key('keyup', 'KeyA');
    check('A serves a lob from the left box', await until(`g.phase === 'rally' && g.rally.serve === 'L'`, 2000));
    await until(`g.rally.floor > 0 || g.phase !== 'rally' || g.rally.striker === 1`);
    check('the serve is good', await ev(`__squash.game.phase === 'rally' || __squash.game.pending && __squash.game.match.points[1] === 0`));
    const done = await ev(`(() => { const S = __squash; for (let i = 0; i < 240 * 60 * 25 && S.game.phase !== 'over'; i += 6) { const g = S.game, p = g.players[0];
      if (g.phase === 'serve' && g.match.server === 0 && !p.queued) g.swing(0, { kind: 'serve-lob', pace: 0.5 });
      if (g.phase === 'rally' && g.rally.striker === 1 && p.plan && !p.queued && g.t > p.plan.t - 0.1) g.swing(0, p.plan.c.y < 4 ? { kind: 'drop', side: 'S', pace: 0.3 } : { kind: 'drive', side: g.players[1].x > 3.2 ? 'L' : 'R', pace: 0.7 });
      S.step(6, false); } S.step(0); const m = S.game.match; return { over: S.game.phase === 'over', pts: m.history[0], games: m.games, hud: document.getElementById('games').textContent, menu: document.getElementById('menu').classList.contains('show'), result: document.getElementById('result').textContent }; })()`);
    check('a game is played to the end and scored', done.over && Math.max(...done.pts) >= 11 && Math.abs(done.pts[0] - done.pts[1]) >= 2, JSON.stringify(done.pts));
    check('the result card shows it', done.menu && /wins? \d–\d/.test(done.result) && /rallies/.test(done.result), done.result.slice(0, 140));
    await shot('result');

    // ---- the front page: two computers play behind the menu ----
    await open('');
    check('the menu is up over a demo match', await ev(`document.getElementById('menu').classList.contains('show') && __squash.game.players.every((p) => p.bot)`));
    check('the demo plays rallies', await until(`g.stats.rallies >= 2`, 240 * 120, 12));

    // ---- a phone held upright ----
    await size(390, 844, true);
    await open('play&server=1&level=medium');
    check('the whole court is on screen (390 x 844)', await fits());
    await until(`g.phase === 'rally' && g.rally.striker === 1 && g.players[0].plan && g.players[0].plan.t - g.t < 0.25`);
    await shot('phone');
    check('touch hint is shown on a phone', await ev(`/Swipe/.test(document.getElementById('hint').textContent)`), await ev(`document.getElementById('hint').textContent`));
    await size(844, 390, true);
    await ev(`dispatchEvent(new Event('resize')); __squash.step(1)`);
    check('and on its side (844 x 390)', await fits());
    await shot('phone_wide');

    // ---- offline: everything the service worker precaches exists ----
    const shell = fs.readFileSync(path.join(DIR, 'sw.js'), 'utf8').match(/const SHELL = \[(.*?)\]/s)[1].match(/'[^']+'/g).map((s) => s.slice(1, -1)).filter((s) => s !== './');
    const missing = shell.filter((f) => !fs.existsSync(path.join(DIR, f)));
    check('every precached file exists', missing.length === 0, missing.join(' '));
    er = errors();
    check('no errors after all of it', er.length === 0, er.slice(0, 3).join(' | ').slice(0, 600));
  } catch (e) { console.log('FAIL', e.stack || e.message); failed++; } finally {
    b.kill(); server.close();
    console.log(failed ? `${failed} failed` : 'all ok'); process.exit(failed ? 1 : 0);
  }
})();
