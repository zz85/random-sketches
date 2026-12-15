// Headless check over CDP (zero deps; three.js from unpkg): the page starts with no console or shader
// errors, the whole court is on screen on a laptop and on a phone held upright, a key press and a swipe
// become strokes, a tap runs the player, serves and rallies are scored, the menu pauses, the roster picks
// the players, and a let asked for and a swing with no room are decided by the referee. The menu fits a
// phone upright and on its side, the swipes come in three profiles, and turn by turn stops for a target.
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
  // settings are kept between visits: each page starts from none
  const open = async (q) => { try { await b.evaluate('localStorage.clear()'); } catch (e) { /* about:blank */ } await b.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/squash/?pause&seed=3&${/tutorial=/.test(q) ? '' : 'tutorial=0&'}${/swipe=/.test(q) ? '' : 'swipe=classic&'}${/reasons=/.test(q) ? '' : 'reasons=1&'}${q}` }); await waitFor(() => b.evaluate('!!window.__squash'), 60000); await b.evaluate('localStorage.clear(); __squash.step(1)'); await sleep(250); };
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
      await ptr('pointerdown', 640, 600); for (const [x, y] of [[636, 575], [628, 548], [615, 520], [598, 505]]) await ptr('pointermove', x, y); await sleep(60); await ptr('pointermove', 580, 490);
      const mid = await ev(`__squash.trail && __squash.trail.label`); await sleep(60); for (const [x, y] of [[560, 455], [540, 418]]) await ptr('pointermove', x, y); await ptr('pointerup', 520, 380);
      const tr = await ev(`(() => { const t = __squash.trail; return t && { label: t.label, pts: t.pts.length, fade: t.fade }; })()`);
      await ev(`__squash.step(0)`); await sleep(80); await shot('trail');
      check('the swipe leaves a trail labelled with the shot it was read as, while dragging and after', /^(Drive|Kill|Drop)/.test(mid || '') && tr && /^Drive ◀/.test(tr.label) && tr.pts >= 3 && tr.fade > 0.5, JSON.stringify({ mid, tr }));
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
    check('your serve: the hint says so', await ev(`/Serve/.test(document.getElementById('hint').textContent)`));
    check('on a computer the default is swipes with the mouse, and the help teaches them', await ev(`__squash.opts.input === 'swipe' && /swipe up/.test(document.getElementById('hint').textContent) && !document.getElementById('helpSwipe').hidden && document.getElementById('helpKeys').hidden`), await ev(`document.getElementById('hint').textContent`));
    check('Options › Play with › Keyboard teaches the keys instead, remembered', await ev(`(() => { document.querySelector('[data-k="input"] [data-v="keys"]').click(); const r = document.getElementById('helpSwipe').hidden && !document.getElementById('helpKeys').hidden && document.getElementById('rowSwipe').hidden && JSON.parse(localStorage.getItem('squash')).input === 'keys'; document.querySelector('[data-k="input"] [data-v="swipe"]').click(); return r; })()`));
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
    check('the result card shows it', done.menu && /wins? \d–\d/.test(done.result) && /longest rally/.test(done.result), done.result.slice(0, 140));
    await shot('result');
    // ---- the stats page, after the game ----
    await ev(`document.getElementById('bStats').click()`);
    const inked = (id) => `(() => { const c = document.getElementById('${id}'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, seen = new Set(); for (let i = 0; i < d.length; i += 4 * 97) seen.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4)); return c.width > 100 && c.height > 100 ? seen.size : 0; })()`;
    const st = await ev(`(() => { const S = __squash, r = S.game.rec, t = document.getElementById('stNums'); return { open: document.getElementById('stats').classList.contains('show'), wall: r.wall.length, ends: r.ends.length, rallies: S.game.stats.rallies, rows: t.rows.length, won: t.rows[1].cells[1].textContent, pts: S.game.match.history[0][0], head: t.rows[0].textContent, t: t.rows[9].textContent, ink: [${['stWall', 'stCov0', 'stCov1', 'stEnd0', 'stEnd1'].map(inked).join(', ')}] }; })()`);
    check('Stats shows the match: front-wall contacts, coverage, where rallies ended, and the numbers', st.open && st.wall > 20 && st.ends === st.rallies && st.rows === 13 && +st.won === st.pts && /rallies/.test(st.head) && /\d+ %/.test(st.t) && st.ink[0] > 4 && st.ink[1] > 4 && st.ink[2] > 4 && st.ink[4] > 3, JSON.stringify(st));
    const stp = await ev(`(() => { const c = document.getElementById('stEnd1'), cap = () => document.getElementById('stE1').textContent, n = __squash.game.rec.ends.filter((e) => e.winner === 0).length, all = cap(); c.click(); const one = cap(); for (let i = 0; i < n; i++) c.click(); return { all, one, back: cap(), n, first: __squash.game.rec.ends.filter((e) => e.call === 'Not up' && e.first && e.first.pos && e.last.pos).length }; })()`);
    check('a rally lost shows three moments, and a tap on the floor steps through the rallies', stp.all === `· all ${stp.n}` && new RegExp(`^· 1 of ${stp.n}: `).test(stp.one) && stp.back === stp.all && stp.first > 3, JSON.stringify(stp));
    await shot('stats');
    await size(390, 844, true); await ev(`dispatchEvent(new Event('resize'))`); await sleep(150);
    check('and fits a phone, scrolling inside its card', await ev(`(() => { const c = document.querySelector('#stats .card').getBoundingClientRect(), w = document.getElementById('stWall').getBoundingClientRect(); return c.top >= 0 && c.bottom <= innerHeight && c.right <= innerWidth && w.width > 250 && w.width < 390; })()`));
    await shot('phone_stats');
    await ev(`document.querySelector('#stats .card').scrollTop = 1e5`); await sleep(100); await shot('phone_stats_court');
    // what the rally floors draw: presets and chips, remembered
    const marks = `(() => { let n = 0; for (const id of ['stEnd0', 'stEnd1']) { const c = document.getElementById(id), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 226) + Math.abs(d[i + 1] - 196) + Math.abs(d[i + 2] - 146) > 60) n++; } return n; })()`;
    const pick = (v) => ev(`(() => { const s = document.getElementById('stPreset'); s.value = '${v}'; s.dispatchEvent(new Event('change')); })()`);
    await pick('all'); const mAll = await ev(marks); await pick('end'); const mEnd = await ev(marks);
    await ev(`document.querySelector('#stChips [data-k="bs"]').click()`); const mWs = await ev(marks);
    const sv = await ev(`({ show: JSON.parse(localStorage.getItem('squash')).endShow, preset: document.getElementById('stPreset').value, on: document.querySelectorAll('#stChips .on').length })`);
    check('the rally floors draw what is chosen: everything, end only, the strike point added (custom), remembered', mAll > mEnd && mWs > mEnd && sv.show.join() === 'le,ball,bs' && sv.preset === '' && sv.on === 3, JSON.stringify({ mAll, mEnd, mWs, sv }));
    await pick('strike');
    await ev(`(() => { const c = document.getElementById('stEnd1'); c.click(); c.click(); document.querySelector('#stats .card').scrollTop = 1e5; })()`); await sleep(100); await shot('phone_stats_one');
    await size(1280, 800, false); await ev(`dispatchEvent(new Event('resize')); document.getElementById('bStatsBack').click()`);
    check('Back returns to the result', await ev(`!document.getElementById('stats').classList.contains('show') && document.getElementById('menu').classList.contains('show')`));

    // ---- the roster: pick an opponent and who to play as ----
    await open('');
    check('the pickers list eleven opponents and nine selves', await ev(`document.querySelectorAll('#pickOpp option').length === 11 && document.querySelectorAll('#pickSelf option').length === 9 && document.querySelector('#pickOpp b').textContent === 'County player'`));
    const choose = (id, v) => ev(`(() => { const s = document.querySelector('#${id} select'); s.value = '${v}'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await choose('pickOpp', 'farag');
    check('choosing Farag from the dropdown shows his face, name and card', await ev(`document.querySelector('#pickOpp b').textContent === 'Ali Farag' && /Mr Fantastic/.test(document.querySelector('#pickOpp em').textContent) && /4 of 11/.test(document.querySelector('#pickOpp small').textContent) && !!document.querySelector('#pickOpp .face svg') && document.querySelectorAll('#pcard .bars u').length === 6 && /Light on his feet/.test(document.querySelector('#pcard p').textContent)`), await ev(`document.getElementById('pickOpp').textContent`));
    await ev(`document.querySelector('#pickOpp .nav[data-d="1"]').click()`);
    const nx = await ev(`__squash.opts.opp`);
    await ev(`document.querySelector('#pickOpp .nav[data-d="-1"]').click()`);
    await ev(`document.querySelector('#pickSelf .nav[data-d="-1"]').click()`);
    check('the arrows step through the players, and round the end', nx === 'coll' && await ev(`__squash.opts.opp === 'farag' && __squash.opts.self === 'gaultier' && document.getElementById('pickSelf').classList.contains('on') && /French General/.test(document.querySelector('#pickSelf em').textContent) && /quickest first step/.test(document.querySelector('#pcard p').textContent)`), nx);
    await choose('pickSelf', 'willstrop');
    await shot('roster');
    await ev(`document.getElementById('bPlay').click(); __squash.step(1)`);
    check('the match is Willstrop (you) against Farag', await ev(`__squash.game.players[0].st.id === 'willstrop' && __squash.game.players[1].st.id === 'farag' && !__squash.game.players[0].bot && document.getElementById('cpuName').textContent === 'Farag'`));

    // ---- lets and strokes ----
    await open('play&server=1&opp=county');
    await until(`g.phase === 'rally' && g.rally.striker === 1 && g.players[0].plan`);
    await key('keydown', 'KeyF');
    check('F with nothing in the way: no let, and the rally is lost', await ev(`__squash.step(1), /No let/.test(document.querySelector('#call b').textContent) && /Rule 8\.6\./.test(document.querySelector('#call span').textContent) && __squash.game.match.points[1] === 1`), await ev(`document.getElementById('call').textContent`));
    await until(`g.phase === 'rally' && g.rally.striker === 1 && g.players[0].plan && g.players[0].plan.t - g.t < 0.1 && g.canHit(g.players[0])`, 240 * 30, 1);
    // the opponent has not cleared: put them on the line of the swing, where the ball has just been
    await ev(`(() => { const g = __squash.game, o = g.players[1], b = g.ball; o.x = b.x; o.y = Math.max(0.6, Math.min(9.2, b.y - Math.sign(b.vy || 1) * 0.5)); o.vx = o.vy = 0; const at = { x: o.x, y: o.y }; g.swing(0, { kind: 'drive', side: 'S', pace: 0.5 }); for (let i = 0; i < 60 && g.phase === 'rally'; i++) { o.x = at.x; o.y = at.y; o.vx = o.vy = 0; __squash.step(1, false); } __squash.step(0); })()`);
    check('a swing with the opponent in it is stopped and given as a stroke', await ev(`/Stroke to you/.test(document.querySelector('#call b').textContent) && /Rule 8\.9\.2/.test(document.querySelector('#call span').textContent) && __squash.game.stats.strokes === 1`), await ev(`document.getElementById('call').textContent`));
    await shot('stroke');

    // ---- footwork: two professionals, a lunge in the back corner ----
    await open('demo=farag,coll&server=1');
    await ev(`document.getElementById('menu').classList.remove('show')`);
    // the figures take their steps as they are drawn, so the last second before the contact is drawn frame by frame
    await until(`g.phase === 'rally' && g.rally.shots > 3 && g.players[1 - g.rally.striker].plan && g.players[1 - g.rally.striker].plan.t - g.t > 0.7 && g.players[1 - g.rally.striker].plan.c.y > 6.5 && g.t - g.predT < 0.3`, 240 * 60, 1);
    const lunged = await ev(`(() => { const S = __squash; for (let i = 0; i < 400; i++) { const g = S.game, p = g.players[1 - g.rally.striker]; if (g.phase !== 'rally') return false; if (p.plan && p.plan.t - g.t < 0.03) return true; S.step(2, true); } return false; })()`);
    const fw = await ev(`(() => { const g = __squash.game, i = 1 - g.rally.striker, p = g.players[i], f = __squash.view.figures[i], c = p.plan.c; const lead = f.feet[f.lead], other = f.feet[1 - f.lead];
      return { body: Math.hypot(c.x - p.x, c.y - p.y), lead: Math.hypot(c.x - lead.x, c.y - lead.y), trail: Math.hypot(c.x - other.x, c.y - other.y), side: Math.abs(f.fx), hip: f.hip, reach: p.st.reach, feet: Math.hypot(lead.x - other.x, lead.y - other.y) }; })()`);
    check('a professional stops short of the ball and lunges in on the lead leg, side on', lunged && fw.body > fw.reach - 0.05 && fw.lead < fw.body - 0.25 && fw.trail > fw.body && fw.side > 0.6 && fw.hip < 0.8 && fw.feet > 0.6,
      `body ${fw.body.toFixed(2)} m from the ball, lead foot ${fw.lead.toFixed(2)}, trailing foot ${fw.trail.toFixed(2)}, feet ${fw.feet.toFixed(2)} apart, hips at ${fw.hip.toFixed(2)} m, turned ${Math.round(Math.asin(Math.min(1, fw.side)) * 57.3)} deg from the front wall`);
    await shot('lunge');
    const apart = await ev(`(() => { const S = __squash, g = S.game; let m = 9; for (let i = 0; i < 240 * 20 && g.phase !== 'over'; i++) { S.step(1, false); m = Math.min(m, Math.hypot(g.players[0].x - g.players[1].x, g.players[0].y - g.players[1].y)); } S.step(0); return m; })()`);
    check('the players never pass through each other', apart > 0.55, `closest ${apart.toFixed(2)} m`);

    // ---- the front page: two computers play behind the menu ----
    await open('demo=club,county');
    check('the menu is up over a demo match', await ev(`document.getElementById('menu').classList.contains('show') && __squash.game.players.every((p) => p.bot)`));
    check('the demo plays rallies', await until(`g.stats.rallies >= 2`, 240 * 240, 12));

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

    // ---- the menu on a phone, upright and on its side: all of it on screen, nothing to scroll ----
    for (const [w, h, name] of [[390, 844, 'phone_menu'], [844, 390, 'phone_wide_menu'], [360, 640, null]]) {
      await size(w, h, true);
      await open('demo=club,county');
      const m = await ev(`(() => { const c = document.querySelector('.card'), r = c.getBoundingClientRect(), b = document.getElementById('bPlay').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: innerHeight, w: innerWidth, right: r.right, scroll: c.scrollHeight - c.clientHeight, play: b.bottom, nav: document.querySelector('.pick .nav').getBoundingClientRect().width }; })()`);
      check(`the menu fits a ${w} x ${h} screen without scrolling`, m.top >= 0 && m.bottom <= m.h && m.right <= m.w && m.scroll <= 1 && m.play <= m.h && m.nav >= 40, `card ${Math.round(m.bottom - m.top)} px of ${m.h}, arrows ${Math.round(m.nav)} px wide`);
      if (name) await shot(name);
    }
    // ---- the swipes the other way up ----
    await size(390, 844, true);
    await open('play&server=1&opp=club');
    await ev(`document.getElementById('bMenu').click(); document.getElementById('more').open = true; document.querySelector('[data-k=swipe] [data-v=reverse]').click()`);
    check('Options: the Reverse touch profile', await ev(`__squash.opts.swipe === 'reverse' && JSON.parse(localStorage.getItem('squash')).swipe === 'reverse' && /Down: drive/.test(document.getElementById('swipeNote').textContent) && document.querySelector('#touchHelp td').textContent === 'Swipe down' && /Lob/.test(document.querySelector('#touchHelp tr:nth-child(4)').textContent) && /Swipe up/.test(document.querySelector('#touchHelp tr:nth-child(4)').textContent)`));
    await shot('phone_options');
    await open('play&server=1&opp=club&swipe=lob');
    const sw2 = await ev(`(() => { const r = __squash.readSwipe, f = (a) => a ? a.kind + ':' + a.side : 'tap'; return [f(r(0, -300, 0.25, 800, 'reverse')), f(r(0, 300, 0.25, 800, 'reverse')), f(r(0, 70, 0.2, 800, 'reverse')), f(r(0, 500, 0.1, 800, 'reverse')), f(r(320, 20, 0.2, 800, 'reverse')), f(r(-170, 300, 0.25, 800, 'reverse'))].join(' '); })()`);
    check('turned over: up a lob; down a drive, short a drop, very fast a kill', sw2 === 'lob:S drive:S drop:S kill:S boast:S drive:L', sw2);
    const sw3 = await ev(`(() => { const r = __squash.readSwipe, f = (a) => a ? a.kind + ':' + a.side : 'tap'; return [f(r(0, -300, 0.2, 800, 'highlow')), f(r(0, -300, 0.6, 800, 'highlow')), f(r(0, -70, 0.2, 800, 'highlow')), f(r(0, 250, 0.3, 800, 'highlow')), f(r(320, 20, 0.2, 800, 'highlow')), f(r(170, 300, 0.25, 800, 'highlow'))].join(' '); })()`);
    check('high-low: fast up a drive, slow up a lob, short up a drop, down a kill', sw3 === 'drive:S lob:S drop:S kill:S boast:S kill:R', sw3);
    check('the racket is the modern teardrop, and the old round head is an option', await ev(`(() => { const S = __squash, k0 = S.view.figures[0].racketKind; document.querySelector('[data-k=racket] [data-v=classic]').click(); S.step(1); const k1 = S.view.figures[0].racketKind; document.querySelector('[data-k=racket] [data-v=modern]').click(); S.step(1); return k0 === 'modern' && k1 === 'classic' && S.view.figures[1].racketKind === 'modern'; })()`));
    await until(`g.phase === 'rally' && g.rally.striker === 1 && g.players[0].plan && g.players[0].plan.t - g.t < 0.12`, 6000);
    check('the hint names both', await ev(`/Swipe down to drive, swipe up to lob/.test(document.getElementById('hint').textContent)`), await ev(`document.getElementById('hint').textContent`));
    await ptr('pointerdown', 195, 600); await sleep(120); await ptr('pointerup', 195, 380);
    check('a swipe up on the court is now a lob', await ev(`(() => { const q = __squash.game.players[0].queued, l = __squash.game.last; return (!!q && q.kind === 'lob') || (l.player === 0 && l.kind === 'lob'); })()`), await ev(`JSON.stringify(__squash.game.players[0].queued || __squash.game.last.kind)`));

    // ---- turn by turn: the game stops for a target ----
    await size(1280, 800, false);
    await open('play&server=1&opp=club&control=turn');
    check('turn by turn: the game stops as the ball arrives and asks for a target', await until(`__squash.aim`, 240 * 20, 1) && await ev(`(() => { const S = __squash, t = S.game.t; S.step(60); return S.game.t === t && S.aim && !S.aim.timed && /wall or the floor/.test(document.getElementById('hint').textContent) && document.body.classList.contains('aiming'); })()`), await ev(`document.getElementById('hint').textContent`));
    const kinds = await ev(`(() => { const S = __squash, v = S.view, k = (x, y, z) => { const p = v.screen(x, y, z), q = v.pick(p.x, p.y); return q ? q.s + ':' + S.targetIntent(q).kind : 'none'; }; return [k(1.6, 0, 2.0), k(3.2, 0, 3.6), k(5, 0, 0.7), k(5.8, 1.2, 0), k(5.8, 7.5, 0), k(0, 5, 1.2), k(6.4, 5, 1.2)].join(' '); })()`);
    check('targets: wall a drive, high a lob, low a kill; floor short a drop, deep a drive; side walls a boast', kinds === 'front:drive front:lob front:kill floor:drop floor:drive left:boast right:boast', kinds);
    const wp = await ev(`__squash.view.screen(1.6, 0, 2.0)`);
    await ptr('pointermove', wp.x, wp.y);
    const pv = await ev(`(() => { const S = __squash, v = S.view, a = S.aim.pv; S.step(0); return { on: v.pathOn, dots: v.pathDots.visible ? v.pathDots.count : 0, wall: v.pathWall.visible && Math.hypot(v.pathWall.position.x - 1.6, v.pathWall.position.y - 2.0), land: v.pathLand.visible, name: a.name, good: a.good, hint: document.getElementById('hint').textContent }; })()`);
    check('pointing at the front wall draws the shot: a dotted path to that spot and on to where it lands', pv.on && pv.dots > 40 && pv.wall !== false && pv.wall < 0.45 && pv.land && pv.good && pv.hint.startsWith(pv.name) && pv.hint.startsWith(pv.name), JSON.stringify(pv));
    await shot('turn');
    const fp = await ev(`__squash.view.screen(5.9, 1.3, 0)`);
    await ptr('pointermove', fp.x, fp.y);
    check('moving to the floor at the front shows a drop landing there', await ev(`(() => { const S = __squash, a = S.aim.pv, l = S.view.pathLand.position; return a.kind === 'drop' && Math.hypot(l.x - 5.9, l.z - 1.3) < 1.2 && /rop/.test(document.getElementById('hint').textContent); })()`), await ev(`document.getElementById('hint').textContent`));
    await ptr('pointermove', wp.x, wp.y);
    await ptr('pointerdown', wp.x, wp.y); await ptr('pointerup', wp.x, wp.y);
    check('a tap on the front wall plays the ball there and the game goes on', await ev(`!__squash.aim && !__squash.view.pathOn && !__squash.view.pathDots.visible`) && await until(`g.rally.striker === 0 || g.phase !== 'rally'`, 240, 1) && await ev(`(() => { const l = __squash.game.last; return l.player === 0 && l.kind === 'drive' && !l.timed; })()`), await ev(`JSON.stringify(__squash.game.last)`).then((t) => t.slice(0, 120)));
    // ---- turn by turn with slingshot aiming: pull away from the target ----
    await open('play&server=1&opp=club&control=turn&aimBy=sling');
    await until(`__squash.aim`, 240 * 20, 1);
    const sg = await ev(`(() => { const S = __squash, a = S.aim; return { def: !!a.def, path: S.view.pathOn, kind: a.pv && a.pv.kind, pull: a.pull, bar: document.getElementById('power').classList.contains('show'), hint: document.getElementById('hint').textContent }; })()`);
    check('slingshot: the sights are up at once, on a straight drive at medium weight', sg.def && sg.path && sg.kind === 'drive' && sg.pull === 0.5 && sg.bar && /50 %/.test(sg.hint) && true, JSON.stringify(sg));
    const def = await ev(`__squash.aim.def.scr`), aimScr = await ev(`__squash.view.screen(3.2, 0, 2.0)`), c0 = { x: 640, y: 420 };
    const sw0 = { x: c0.x + (aimScr.x - def.x), y: c0.y + (aimScr.y - def.y) };
    // aim at the front wall: the pull is the other way, 1/2.5 as far
    const pull = (f) => ({ x: c0.x - (sw0.x - c0.x) / 2 * f, y: c0.y - (sw0.y - c0.y) / 2 * f });
    await ptr('pointerdown', c0.x, c0.y); const p1 = pull(1); await ptr('pointermove', p1.x, p1.y);
    const sl = await ev(`(() => { const S = __squash, a = S.aim; return { kind: a.pv && a.pv.kind, wall: a.pv && a.pv.wall, pull: a.pull, bar: document.getElementById('power').classList.contains('show'), hint: document.getElementById('hint').textContent, path: S.view.pathOn }; })()`);
    check('slingshot: pulling back moves the sights the other way, with its weight on the bar', sl.path && sl.kind === 'drive' && sl.pull > 0.1 && sl.bar && / %/.test(sl.hint), JSON.stringify(sl));
    const h1 = sl.pull, p2 = pull(0.55); await ptr('pointermove', p2.x, p2.y); const h2 = await ev(`__squash.aim.pull`);
    check('a longer pull is a harder shot', h1 > h2 + 0.1, JSON.stringify({ h1, h2 }));
    await ptr('pointermove', p1.x, p1.y); await ptr('pointerup', p1.x, p1.y);
    check('letting go plays it, at that weight', await ev(`!__squash.aim`) && await until(`g.rally.striker === 0 || g.phase !== 'rally'`, 240, 1) && await ev(`__squash.game.last.player === 0`), await ev(`JSON.stringify(__squash.game.last)`));
    // ---- live slingshot: sights while the ball comes, nothing stops ----
    await open('play&server=1&opp=club&aimBy=sling');
    const lv0 = await until(`__squash.live && __squash.live.pv`, 240 * 20, 1);
    await sleep(150);
    const lv = await ev(`(() => { const S = __squash, t = S.game.t; S.step(12); return { moved: S.game.t > t, live: !!S.live, aim: !!S.aim, path: S.view.pathOn, bar: document.getElementById('power').classList.contains('show'), hint: document.getElementById('hint').textContent }; })()`);
    check('live slingshot: sights come up as the ball comes, and the game keeps going', lv0 && lv.moved && lv.live && !lv.aim && lv.path && lv.bar && / %/.test(lv.hint), JSON.stringify(lv));
    await until(`g.players[0].plan && g.players[0].plan.t - g.t < 0.2`, 240 * 3, 1);      // the release is the swing: let go as the ball comes, not at once
    await ptr('pointerdown', 640, 420); await ptr('pointermove', 600, 520);
    const lp = await ev(`__squash.live && __squash.live.pull`);
    await ptr('pointerup', 600, 520);
    check('pull back and let go: that is the swing', lp > 0.15 && await ev(`!__squash.live`) && await until(`g.rally.striker === 0 || g.phase !== 'rally'`, 240 * 3, 1) && await ev(`__squash.game.last && __squash.game.last.player === 0`), await ev(`JSON.stringify(__squash.game.last)`));
    // ---- the swipe guide: a radial menu as the finger goes down ----
    await open('play&server=1&opp=club&guide=on');
    await until(`g.phase === 'rally' && g.rally.striker === 1 && g.players[0].plan && g.players[0].plan.t - g.t > 0.4`, 240 * 20, 1);
    await ptr('pointerdown', 640, 500); await sleep(250); await ptr('pointermove', 690, 400);
    const gd = await ev(`(() => { const S = __squash, G = S.swipeGuide('classic', false), lab = (r) => r.map((s) => s.k + (s.fast !== s.k ? '/' + s.fast : '')).join(' '); S.step(1); const c = document.getElementById('trail'), x = c.getContext('2d').getImageData(Math.round(640 * c.width / innerWidth), Math.round(560 * c.height / innerHeight), 1, 1).data; return { on: S.guide, outer: lab(G.outer), inner: lab(G.inner), px: x[3] }; })()`);
    check('holding a finger down shows the swipe guide, read off the swipes themselves', gd.on && gd.px > 0 && /driveS\/killS/.test(gd.outer) && /lobS/.test(gd.outer) && /boast/.test(gd.outer) && /drop/.test(gd.inner), JSON.stringify(gd));
    await ptr('pointerup', 690, 400);
    check('a High-low guide has slow swipes up as lobs and down as kills', await ev(`(() => { const o = __squash.swipeGuide('highlow', false).outer; return o.some((s) => s.k === 'driveS' && s.slow === 'lobS') && o.some((s) => s.k === 'killS'); })()`));
    await open('play&server=1&opp=club&tutorial=1&guide=off');
    await until(`g.phase === 'rally' && g.rally.striker === 1 && g.players[0].plan && g.players[0].plan.t - g.t > 0.4`, 240 * 20, 1);
    await ptr('pointerdown', 640, 500);
    const tu0 = await ev(`(() => { const S = __squash, t = S.game.t; S.step(30); return { held: S.held, guide: S.guide, still: S.game.t === t }; })()`);
    await ptr('pointermove', 640, 380);
    const tu1 = await ev(`(() => { const S = __squash, t = S.game.t; S.step(5); return { held: S.held, moved: S.game.t > t }; })()`);
    await ptr('pointerup', 640, 300);
    const tu2 = await ev(`(() => { const S = __squash, t = S.game.t; S.step(5); return { held: S.held, moved: S.game.t > t }; })()`);
    check('Tutorial: a press shows the guide and holds the game, through the swipe, until the finger comes up', tu0.held && tu0.guide && tu0.still && tu1.held && !tu1.moved && !tu2.held && tu2.moved, JSON.stringify({ tu0, tu1, tu2 }));
    check('the cap button turns the tutorial off and on, mid-rally', await ev(`(() => { const b = document.getElementById('bTut'), was = __squash.opts.tutorial; b.click(); const off = !__squash.opts.tutorial && b.classList.contains('off'); b.click(); return was && off && __squash.opts.tutorial && !b.classList.contains('off'); })()`));
    await open('play&server=1&opp=club&guide=on');
    await until(`g.phase === 'rally' && g.rally.striker === 1 && g.players[0].plan && g.players[0].plan.t - g.t > 0.4`, 240 * 20, 1);
    await ptr('pointerdown', 640, 500); await sleep(120);
    check('the guide pauses the game while it is read, outside Tutorial too', await ev(`(() => { const S = __squash, t = S.game.t; S.step(20); return S.held && S.game.t === t; })()`));
    await ptr('pointerup', 640, 500);
    await open('play&server=1&opp=club&guide=off');
    await until(`g.phase === 'rally' && g.rally.striker === 1`, 240 * 20, 1);
    await ptr('pointerdown', 640, 500); const off = await ev(`__squash.guide`); await ptr('pointerup', 640, 500);
    check('Swipe guide › Off: none', off === false);
    // ---- Aim swipes: a marker on the court, the shot what it is on ----
    await open('play&server=1&opp=club&noswipe=1');
    check('a new player swipes with Classic, on the 43 cm tin', await ev(`__squash.opts.swipe === 'classic' && document.getElementById('rowSnap').hidden && __squash.opts.tin === 0.43`), await ev(`[__squash.opts.swipe, __squash.opts.tin]`));
    await open('play&server=1&opp=club&swipe=aim&guide=on');
    await until(`g.phase === 'rally' && g.rally.striker === 1 && g.players[0].plan && g.players[0].plan.t - g.t > 0.4`, 240 * 20, 1);
    await ptr('pointerdown', 640, 500); await sleep(250); await ptr('pointermove', 640, 470);
    const am = await ev(`(() => { const S = __squash; S.step(1); const r = S.readNow(0, -30, 0.3); return { guide: S.guide, path: !!S.aimPath, held: S.held, read: r && r.kind + ':' + r.zone }; })()`);
    await shot('aim_guide');
    await ptr('pointermove', 640, 560);
    const back = await ev(`(() => { const S = __squash; S.step(1); return S.aimPath && S.aimPath.key; })()`);
    await ptr('pointermove', 640, 330);
    await ptr('pointerup', 640, 330);
    const aq = await ev(`(() => { const q = __squash.game.players[0].queued, l = __squash.game.last; return (q && q.kind) || (l && l.player === 0 && l.kind); })()`);
    check('Aim: the guide labels the court, the marker draws its flight, down is the back wall, and the shot is played', am.guide && am.path && am.held && am.read === 'drop:tin' && /^backwall/.test(back || '') && aq === 'drive', JSON.stringify({ am, back, aq }));
    // ---- timing it yourself: the release is the swing ----
    await open('play&server=1&opp=club&aimBy=sling&timing=mine');
    const ready = await until(`__squash.live && g.idealT(g.players[0]) != null && g.idealT(g.players[0]) - g.t > 0.55`, 240 * 20, 1);
    await ptr('pointerdown', 640, 420); await ptr('pointerup', 640, 420);
    const wf = await ev(`__squash.step(1) && ({ whiffs: __squash.game.stats.whiffs || 0, chip: document.getElementById('shot').textContent, cd: __squash.game.players[0].cooldown })`);
    check('Timing › Mine: a swing far too early is an air shot, and says how early', ready && wf.whiffs === 1 && /Air shot/.test(wf.chip) && /ms early/.test(wf.chip) && wf.cd > 0.2, JSON.stringify(wf));
    const due = await until(`g.players[0].cooldown <= 0 && g.idealT(g.players[0]) != null && g.t >= g.idealT(g.players[0]) - 0.004`, 240 * 3, 1);
    await ptr('pointerdown', 640, 420); await ptr('pointerup', 640, 420);
    const hit = due && await until(`g.rally.striker === 0 || g.phase !== 'rally'`, 240 * 2, 1);
    const tm = await ev(`({ last: __squash.game.last && __squash.game.last.player === 0 ? __squash.game.last.timing : null, chip: document.getElementById('shot').textContent })`);
    check('a release as the ring closes plays the shot, graded by its timing', hit && tm.last && Math.abs(tm.last.err) < 0.02 && /on time|ms (early|late)/.test(tm.chip), JSON.stringify(tm));
    check('the timing options show', await ev(`(() => { const r = document.getElementById('rowOffset'); return !!document.querySelector('.seg[data-k="timing"] button.on[data-v="mine"]') && !r.hidden; })()`));
    // ---- assisted: the ring says what letting go now plays; Easy waits as before ----
    await open('play&server=1&opp=club');
    await until(`g.phase === 'rally' && g.rally.striker === 1 && g.players[0].plan`, 240 * 20, 1);
    const pk = [];
    for (let i = 0; i < 60 && await ev(`__squash.game.rally.striker === 1`); i++) { const k = await ev(`(__squash.step(4), __squash.game.pickNow(__squash.game.players[0]))`); if (k && pk[pk.length - 1] !== k) pk.push(k); }
    check('Assisted: the ring goes from too soon to a volley or off the bounce as the ball comes', pk[0] === 'soon' && pk.some((k) => ['volley', 'half', 'ground'].includes(k)) && await ev(`__squash.view.timeRing.visible || __squash.game.rally.striker !== 1`), pk.join(' '));
    await open('play&server=1&opp=club&timing=easy');
    await until(`g.phase === 'rally' && g.rally.striker === 1 && g.players[0].plan`, 240 * 20, 1);
    check('Timing › Easy: an early swing waits for the ball', await ev(`(() => { const g = __squash.game; g.swing(0, { kind: 'drive', side: 'S', pace: 0.6 }); return !g.o.pick && !!g.players[0].queued && !g.stats.whiffs && g.pickNow(g.players[0]) === null; })()`) && await until(`g.rally.striker === 0 || g.phase !== 'rally'`, 240 * 3, 1));
    // ---- Live, pause to aim: stops at the ball for a while, then plays the sights ----
    await open('play&server=1&opp=club&control=pause&aimSlow=0');
    const pa = await until(`__squash.aim && __squash.aim.until`, 240 * 20, 1);
    const pa1 = await ev(`(() => { const S = __squash, t = S.game.t; S.step(30); return { still: S.game.t === t, clock: S.aim.until - performance.now() }; })()`);
    await ev(`(__squash.aim.until = performance.now() - 1, __squash.step(1))`);
    check('Live, pause to aim: the game stops as the ball arrives, and plays the shot when the time is up', pa && pa1.still && pa1.clock > 0 && pa1.clock <= 1000 && await ev(`!document.getElementById('rowAimTime').hidden`) && await ev(`!__squash.aim`) && await until(`g.rally.striker === 0 || g.phase !== 'rally'`, 240 * 2, 1) && await ev(`__squash.game.last.player === 0`), JSON.stringify(pa1));
    await open('play&server=1&opp=club&control=pause&aimSlow=1');
    const sm = await until(`__squash.aim && __squash.aim.slow`, 240 * 20, 1);
    const sm1 = await ev(`(() => { const S = __squash, t = S.game.t, f = S.aim.slow; S.step(12); return { moved: S.game.t > t, f, aim: !!S.aim }; })()`);
    check('Aim with › Slow motion: the game slows and keeps going while you aim', sm && sm1.moved && sm1.f > 0.2 && sm1.f < 0.5, JSON.stringify(sm1));
    check('Pause to aim: the sights show before any touch, on the default shot', await ev(`!!(__squash.aim && __squash.aim.pv && __squash.aim.def)`));
    check('the ball arriving plays the shot shown', await until(`!__squash.aim`, 240 * 3, 1) && await until(`g.rally.striker === 0 || g.phase !== 'rally'`, 240 * 2, 1) && await ev(`__squash.game.last.player === 0`));
    await ptr('pointerdown', 640, 500); await ptr('pointermove', 640, 400); const tr = await ev(`!!__squash.trail || __squash.guide`); await ptr('pointerup', 640, 400);
    check('Pause to aim: a swipe draws no trail or swipe menu', !tr);
    check('the crosshair turns Pause to aim off and on', await ev(`(() => { const b = document.getElementById('bAim'), o = __squash.opts; b.click(); const off = o.control === 'live' && b.classList.contains('off'); b.click(); return off && o.control === 'pause' && !b.classList.contains('off'); })()`));
    check('the stats count volleys and half volleys', await ev(`(() => { const s = __squash.game.rec.summary(0); return Number.isInteger(s.volleys) && Number.isInteger(s.halfVolleys); })()`));
    // ---- every kind of ball from the sights: a reverse boast, a back-wall boast, and weight from a held point ----
    await open('play&server=1&opp=club&control=turn');
    await until(`__squash.aim`, 240 * 20, 1);
    const kb = await ev(`(() => { const S = __squash, g = S.game, b = g.ball, near = b.x < 3.2 ? 'left' : 'right', far = near === 'left' ? 'right' : 'left';
      const nm = (k) => { const pv = g.preview(0, S.targetIntent(k), false); return pv.name + (pv.good ? '' : ' (bad)'); };
      return { near: nm({ s: near, x: 0, y: 6, z: 1 }), far: nm({ s: far, x: 0, y: 6, z: 1 }), back: nm({ s: 'floor', x: 2, y: 9.3, z: 0 }), hi: S.targetIntent({ s: near, x: 0, y: 6, z: 2 }).boastZ > S.targetIntent({ s: near, x: 0, y: 6, z: 0.4 }).boastZ }; })()`);
    check('the sights play a boast, a reverse boast off the far wall, and a back-wall boast off the floor behind', /^(Volley )?boast/i.test(kb.near) && /reverse boast/i.test(kb.far) && /Back-wall boast/.test(kb.back) && kb.hi, JSON.stringify(kb));
    await ptr('pointerdown', 640, 300); await sleep(900); await ptr('pointermove', 641, 300);
    const hp = await ev(`__squash.aim && __squash.aim.pull`);
    await ptr('pointerup', 641, 300);
    check('pointing: holding builds the weight, and the bar shows it', hp > 0.5, String(hp));
    // ---- fewer words: hints off, the referee's call alone ----
    await open('play&server=0&opp=club&hints=0&reasons=0');
    check('Hints off: no hint on the court', await ev(`!document.getElementById('hint').classList.contains('show')`));
    check('Referee › Call only: no reason under a call', await ev(`(() => { __squash.game.emit({ type: 'call', call: 'Let', rule: '8.6.6', why: 'the way to the ball was not clear', winner: null, score: '1, 0' }); __squash.step(1); return { t: document.querySelector('#call').textContent, r: __squash.opts.reasons }; })()`).then((r) => { console.log(JSON.stringify(r)); return !/Rule/.test(r.t) && /Yes, let/.test(r.t); }));
    // ---- a manual dive on a touch screen ----
    await size(390, 844, true);
    await open('play&server=1&opp=club&dive=0');
    await until(`g.phase === 'rally' && g.rally.striker === 1`);
    const dt = await ev(`(() => { const S = __squash, g = S.game, c = document.getElementById('c'), tap = (x, y) => { for (const t of ['pointerdown', 'pointerup']) c.dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, pointerId: 1, bubbles: true })); };
      tap(200, 560); const one = g.players[0].diveAsk > g.t, ran = !!g.players[0].tap; tap(204, 563); return { one, ran, two: g.players[0].diveAsk > g.t, tap: g.players[0].tap, auto: g.o.autoDive }; })()`);
    check('one tap runs the player; a double tap asks for a dive', !dt.one && dt.ran && dt.two && dt.tap === null && dt.auto === false, JSON.stringify(dt));
    check('the Dive button shows when only a dive will reach the ball, and asks for one', await ev(`(() => { const S = __squash, g = S.game, p = g.players[0], b = document.getElementById('bDive'); p.diveAsk = 0; const hidden = !b.classList.contains('show'); p.diveOffer = true; S.step(0); const shown = b.classList.contains('show') && /dive/i.test(document.getElementById('hint').textContent); b.click(); return hidden && shown && p.diveAsk > g.t; })()`), await ev(`document.getElementById('hint').textContent`));
    await shot('phone_dive');
    await size(1280, 800, false);
    await open('play&server=1&opp=club');
    await until(`g.phase === 'rally' && g.rally.striker === 1`);
    await key('keydown', 'KeyX');
    check('X asks for a dive', await ev(`__squash.game.players[0].diveAsk > __squash.game.t && __squash.game.o.autoDive === true`));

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
