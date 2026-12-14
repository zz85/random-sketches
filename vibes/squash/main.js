// The page: runs the match at 240 steps a second, turns keys and swipes into swings, and shows the score.
import { Game, DT } from './game.js';
import { PLAYERS, OPPONENTS, SELVES, profile, bars } from './players.js';
import { View } from './view.js';
import { Sound } from './audio.js';
import { W } from './court.js';

const q = new URLSearchParams(location.search), $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const store = (() => { try { return JSON.parse(localStorage.getItem('squash') || '{}'); } catch (e) { return {}; } })();
const opts = { opp: 'county', self: 'you', bestOf: 3, tin: 0.48, assist: true, markers: true, sound: true, cam: 'behind', ...store };
if (q.has('level')) opts.opp = q.get('level');
for (const k of ['opp', 'self', 'cam']) if (q.has(k)) opts[k] = q.get(k);
opts.opp = profile(opts.opp).id; opts.self = SELVES.includes(opts.self) ? opts.self : 'you';
if (q.has('assist')) opts.assist = q.get('assist') !== '0';
for (const k of ['bestOf', 'tin']) if (q.has(k)) opts[k] = +q.get(k);
const save = () => { try { localStorage.setItem('squash', JSON.stringify(opts)); } catch (e) { /* private mode */ } };
const seed = q.has('seed') ? +q.get('seed') : undefined;
const held = q.has('pause');          // the smoke test steps the game by hand

const view = new View($('c'), { tin: opts.tin });
const sound = new Sound(); sound.on = opts.sound;
let game, demo = true, paused = false, hintT = 0, callT = 0, shotT = 0, firstRally = true;
const coarse = matchMedia('(pointer: coarse)').matches;

let shownCard = 'opp', letHinted = false;
const PROS = OPPONENTS.filter((id) => PLAYERS[id].nick);
function start(human) {
  demo = !human; paused = false; firstRally = true; letHinted = false;
  // behind the menu two of the professionals play each other
  const a = PROS[Math.floor(Math.random() * PROS.length)], b = PROS.filter((id) => id !== a)[Math.floor(Math.random() * (PROS.length - 1))];
  game = new Game({ bots: [!human, true], players: human ? [opts.self, opts.opp] : q.has('demo') ? q.get('demo').split(',') : [a, b], bestOf: human ? opts.bestOf : 1, tin: opts.tin, assist: opts.assist, ...(seed !== undefined ? { seed } : {}), ...(q.has('server') ? { server: +q.get('server') } : {}) });
  view.setTin(opts.tin); view.setCamera(opts.cam);
  $('cpuName').textContent = game.players[1].st.short;
  $('pl0').querySelector('span:last-child').textContent = human ? 'You' : game.players[0].st.short;
  for (const i of [0, 1]) document.documentElement.style.setProperty(i ? '--cpu' : '--you', tint(game.players[i].st.kit));
  $('menu').classList.toggle('show', !human);
  $('bResume').style.display = 'none'; $('bPlay').textContent = 'Play';
  if (human) $('result').textContent = 'A full-size court: 9.75 m by 6.4 m, a point every rally, first to 11.';
  handle(); score();
}
// a colour for a player on the dark scoreboard: the shirt, or the headband if the shirt is black or white
function tint(kit) {
  const ok = (c) => { const r = c >> 16, g = (c >> 8) & 255, b = c & 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx > 90 && mx - mn > 50; };
  const c = ok(kit[0]) ? kit[0] : ok(kit[2]) ? kit[2] : 0xcfd3da, r = c >> 16, g = (c >> 8) & 255, b = c & 255, lift = (v) => Math.round(v + (255 - v) * 0.3);
  return `rgb(${lift(r)}, ${lift(g)}, ${lift(b)})`;
}

// ---- HUD ----
function score() {
  const m = game.match;
  $('p0').textContent = m.points[0]; $('p1').textContent = m.points[1];
  $('games').textContent = `Games ${m.games[0]} – ${m.games[1]}`;
  $('pl0').classList.toggle('serving', m.server === 0); $('pl1').classList.toggle('serving', m.server === 1);
}
function call(big, small, secs = 1.8) { const c = $('call'); c.firstElementChild.textContent = big; c.lastElementChild.textContent = small || ''; c.classList.add('show'); callT = secs; }
function hint(text, secs = 4) { const h = $('hint'); h.textContent = text; h.classList.toggle('show', !!text); hintT = secs; }
const QCOL = { Perfect: '#35e06a', Good: '#bfe86a', Loose: '#ffb347', Scrambled: '#ff6a52' };
function shot(e) {
  const s = $('shot');
  s.innerHTML = `<i style="background:${e.player ? 'var(--cpu)' : 'var(--you)'}"></i>${e.name} · ${Math.round(e.kmh)} km/h${e.player === 0 && !demo && e.quality ? `<em style="color:${QCOL[e.quality]}">${e.quality}${!e.timed && !e.serve ? ', early' : ''}</em>` : ''}`;
  s.classList.add('show'); shotT = 2.2;
}
const who = (i) => (i === 0 && !demo ? 'You' : game.players[i].st.short);
const whom = (i) => (i === 0 && !demo ? 'you' : game.players[i].st.short);

function handle() {
  for (const e of game.events) {
    if (e.type === 'hit') { sound.racket(e.speed); shot(e); if (!demo && e.player === 0) hint('', 0); } else if (e.type === 'bounce') {
      if (e.s === 'floor') sound.floor(e.vn); else sound.wall(e.vn, e.s === 'front');
      if (e.s === 'front' && !e.dead) view.mark(e.x, e.z, clamp(e.vn / 35, 0, 1));
    } else if (e.type === 'call') {
      if (e.call === 'Down' && e.at && e.at.s === 'front') sound.tin();
      score();
      const mine = e.winner === 0, pts = e.score ? e.score.replace(/\blove\b/g, '0').replace(/(\d+), (\d+)/, '$1–$2') : '';
      if (e.rule) {
        // the referee: the decision, and why
        const big = e.call === 'Let' ? 'Yes, let' : e.call === 'Stroke' ? `Stroke to ${whom(e.winner)}` : e.call === 'No let' ? 'No let' : e.call === 'Down' ? 'Down' : `${who(e.hit)} hit by the ball`;
        call(big, `${e.why[0].toUpperCase()}${e.why.slice(1)} (Rule ${e.rule})${pts ? ' · ' + pts : ''}`, 2.6);
        if (!demo) sound.say(`${e.call === 'Let' ? 'Yes, let' : e.call === 'Stroke' ? `Stroke to ${whom(e.winner)}` : e.call === 'No let' ? 'No let' : ''}. ${e.score || ''}`);
      } else {
        const text = e.text === 'Not up' ? (demo ? 'Winner' : mine ? 'Your point' : 'Not up') : e.text;
        call(text, pts, 1.7);
        if (!demo) sound.say(['Down', 'Out', 'Fault'].includes(e.call) ? `${e.call}. ${e.score || ''}` : e.score || '');
      }
    } else if (e.type === 'game') { score(); call(`Game to ${who(e.winner)}`, `Games ${e.games[0]} – ${e.games[1]}`, 3); } else if (e.type === 'serve-ready') {
      score();
      if (!demo && e.server === 0) hint(coarse ? `Your serve: swipe up${e.choose ? ' · tap the other box to serve from it' : ''}` : `Your serve: S hard, A lob${e.choose ? ' · ← → to change box' : ''}`, 60);
      else if (!demo && firstRally && e.server === 1) hint(coarse ? 'Swipe up as the ring on the ball turns green' : 'Hold S, let go as the ring on the ball turns green', 12);
      firstRally = false;
    } else if (e.type === 'match') {
      if (demo) { start(false); return; }
      const m = game.match, st = game.stats, won = e.winner === 0;
      $('result').innerHTML = `<b>${won ? 'You win' : `${who(1)} wins`} ${m.games[0]}–${m.games[1]}</b> (${m.history.map((h) => h.join('–')).join(', ')}). ${st.rallies} rallies, the longest ${st.longest} shots; ${st.lets} lets, ${st.strokes} strokes; fastest ball ${Math.round(st.top)} km/h; you ran ${Math.round(game.players[0].run)} m.`;
      sound.say(`Game and match to ${whom(e.winner)}`);
      $('bPlay').textContent = 'Play again'; $('bResume').style.display = 'none'; $('menu').classList.add('show');
    }
  }
  game.events.length = 0;
}

// ---- input ----
const SHOTS = { KeyS: 'drive', Space: 'drive', KeyD: 'drop', KeyA: 'lob', KeyW: 'boast', KeyE: 'kill' };
const keys = new Set();
let charge = null;
const playing = () => !demo && !paused && game.phase !== 'over';
function fire(kind, side, pace) {
  if (!playing()) return;
  if (game.phase === 'serve') { if (game.match.server === 0) { game.swing(0, { kind: kind === 'drive' || kind === 'kill' ? 'serve-hard' : 'serve-lob', pace }); hint('', 0); } return; }
  game.swing(0, { kind, side, pace });
}
const paceOf = (c) => clamp((performance.now() - c.t0) / 1000 / 0.55, 0, 1);
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  sound.wake();
  const menu = $('menu').classList.contains('show');
  if (e.code === 'Enter' && menu) { ($('bResume').style.display === 'none' ? $('bPlay') : $('bResume')).click(); e.preventDefault(); return; }
  if (e.code === 'KeyP' || e.code === 'Escape') { if (!demo) pause(!paused); return; }
  if (e.code === 'KeyC') return $('bCam').click();
  if (e.code === 'KeyM') return $('bSnd').click();
  if (e.code === 'KeyT') { opts.markers = !opts.markers; save(); syncMenu(); return; }
  if (menu) return;
  if (e.code === 'KeyF') { if (playing()) game.askLet(0); return; }
  if (e.code.startsWith('Arrow')) {
    e.preventDefault(); keys.add(e.code);
    if (playing() && game.phase === 'serve' && game.match.server === 0 && !charge && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) game.setBox(e.code === 'ArrowLeft' ? 'L' : 'R');
  }
  if (SHOTS[e.code]) { e.preventDefault(); if (!charge && !e.repeat && playing()) charge = { code: e.code, kind: SHOTS[e.code], t0: performance.now() }; }
});
addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (charge && e.code === charge.code) { fire(charge.kind, keys.has('ArrowLeft') ? 'L' : keys.has('ArrowRight') ? 'R' : 'S', paceOf(charge)); charge = null; }
});
addEventListener('blur', () => { keys.clear(); charge = null; });

// A swipe is a stroke (Tennis Clash's idea): its direction is the stroke and the side, its speed the weight.
export function readSwipe(dx, dy, secs, size) {
  const len = Math.hypot(dx, dy) / size, speed = len / Math.max(0.04, secs);
  if (len < 0.035) return null;                                           // a tap
  if (Math.abs(dx) > 1.6 * Math.abs(dy)) return { kind: 'boast', side: 'S', pace: clamp(speed / 3, 0, 1) };
  const ang = Math.atan2(dx, Math.abs(dy)), side = ang < -0.21 ? 'L' : ang > 0.21 ? 'R' : 'S';
  if (dy > 0) return { kind: 'lob', side, pace: clamp(len / 0.4, 0, 1) };
  if (len < 0.15) return { kind: 'drop', side, pace: clamp(len / 0.15, 0, 1) };
  if (speed > 3.3) return { kind: 'kill', side, pace: clamp((speed - 3.3) / 2, 0, 1) };
  return { kind: 'drive', side, pace: clamp((speed - 0.5) / 2.6, 0, 1) };
}
let down = null;
const cv = $('c');
cv.addEventListener('pointerdown', (e) => { sound.wake(); down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }; try { cv.setPointerCapture(e.pointerId); } catch (err) { /* synthetic */ } });
cv.addEventListener('pointerup', (e) => {
  if (!down || e.pointerId !== down.id) return;
  const s = readSwipe(e.clientX - down.x, e.clientY - down.y, (performance.now() - down.t) / 1000, Math.min(innerWidth, innerHeight));
  down = null;
  if (!playing()) return;
  if (s) return fire(s.kind, s.side, s.pace);
  const f = view.floorPoint(e.clientX, e.clientY);
  if (!f) return;
  if (game.phase === 'serve') { if (game.match.server === 0) game.setBox(f.x < W / 2 ? 'L' : 'R'); } else game.goTo(0, f.x, f.y);
});
cv.addEventListener('pointercancel', () => { down = null; });

$('bLet').addEventListener('click', () => { if (playing()) game.askLet(0); });

// ---- menu ----
const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;
for (const [el, ids] of [[$('rosterOpp'), OPPONENTS], [$('rosterSelf'), SELVES]]) el.innerHTML = ids.map((id) => `<button type="button" data-v="${id}"><i style="background:${hex(PLAYERS[id].kit[0])}"></i>${PLAYERS[id].short}</button>`).join('');
function syncMenu() {
  for (const seg of document.querySelectorAll('.seg, .roster')) for (const b of seg.children) b.classList.toggle('on', String(opts[seg.dataset.k]) === b.dataset.v);
  $('bSnd').classList.toggle('off', !opts.sound);
  $('oppName').textContent = PLAYERS[opts.opp].name; $('selfName').textContent = opts.self === 'you' ? 'Yourself' : PLAYERS[opts.self].name;
  const p = PLAYERS[opts[shownCard]], card = $('pcard');
  card.querySelector('h2').innerHTML = `${p.name}${p.nick ? `<small>“${p.nick}” · ${p.from}</small>` : ''}`;
  card.querySelector('p').textContent = p.blurb;
  card.querySelector('.bars').innerHTML = Object.entries(bars(p)).map(([k, v]) => `<div>${k}<span><u style="width:${Math.round(v * 100)}%"></u></span></div>`).join('');
}
for (const seg of document.querySelectorAll('.seg, .roster')) seg.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const k = seg.dataset.k, v = b.dataset.v;
  opts[k] = v === 'true' ? true : v === 'false' ? false : isNaN(+v) ? v : +v;
  if (k === 'opp' || k === 'self') shownCard = k;
  if (!demo && (k === 'assist' || k === 'markers')) game.o.assist = opts.assist;   // these apply at once; the rest at the next match
  save(); syncMenu();
});
function pause(on) {
  if (demo || game.phase === 'over') return;
  paused = on; charge = null; keys.clear();
  $('menu').classList.toggle('show', on);
  $('bResume').style.display = on ? '' : 'none'; $('bPlay').textContent = 'New match';
}
$('bPlay').addEventListener('click', () => { sound.wake(); start(true); });
$('bResume').addEventListener('click', () => pause(false));
$('bMenu').addEventListener('click', () => { if (demo) $('menu').classList.toggle('show'); else pause(!paused); });
$('bCam').addEventListener('click', () => { opts.cam = opts.cam === 'behind' ? 'high' : 'behind'; view.setCamera(opts.cam); save(); });
$('bSnd').addEventListener('click', () => { opts.sound = !opts.sound; sound.on = opts.sound; if (!opts.sound && window.speechSynthesis) speechSynthesis.cancel(); sound.wake(); save(); syncMenu(); });
addEventListener('resize', () => view.resize());
document.addEventListener('visibilitychange', () => { if (document.hidden && !demo) pause(true); });

// ---- the loop ----
function input() {
  const p = game.players[0];
  if (demo) return;
  const x = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0), y = (keys.has('ArrowDown') ? 1 : 0) - (keys.has('ArrowUp') ? 1 : 0);
  if (charge) game.move(0, 0, 0); else game.move(0, x, y);
  p.windup = charge ? 0.35 + 0.65 * paceOf(charge) : down ? 0.5 : 0;
}
const prevV = [[0, 0], [0, 0]];
let acc = 0;
function advance(dt) {
  acc += dt;
  for (let n = 0; acc >= DT && n < 16; n++, acc -= DT) { input(); game.step(); if (game.events.length) handle(); }
  if (acc > DT) acc = 0;
  // shoes: a hard stop or turn squeaks
  game.players.forEach((p, i) => { const a = Math.hypot(p.vx - prevV[i][0], p.vy - prevV[i][1]) / dt; prevV[i] = [p.vx, p.vy]; if (a > 11 && Math.hypot(p.vx, p.vy) > 1.2 && Math.random() < dt * 9) sound.squeak(); });
}
function hud(dt) {
  if ((callT -= dt) <= 0) $('call').classList.remove('show');
  if ((shotT -= dt) <= 0) $('shot').classList.remove('show');
  if (hintT > 0 && (hintT -= dt) <= 0) $('hint').classList.remove('show');
  game.players.forEach((p, i) => { const el = $(`pl${i}`).querySelector('.legs'); el.firstElementChild.style.width = `${Math.round(p.legs * 100)}%`; el.lastElementChild.style.width = `${Math.round((1 - p.reserve) * 100)}%`; });
  const offer = playing() && game.phase === 'rally' && !!game.players[0].letOffer;
  $('bLet').classList.toggle('show', offer);
  if (offer && !letHinted) { letHinted = true; hint(coarse ? 'Held up? Tap Let, please' : 'Held up? Press F to ask for a let', 5); }
  $('power').classList.toggle('show', !!charge && playing());
  if (charge) $('power').firstElementChild.style.width = `${Math.round(paceOf(charge) * 100)}%`;
}
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!paused && !held && game.phase !== 'over') advance(dt);
  view.render(game, dt, { markers: opts.markers && !demo });
  hud(dt);
}

syncMenu();
start(q.has('play'));
if (q.has('play')) $('menu').classList.remove('show');
requestAnimationFrame(frame);
if ('serviceWorker' in navigator && !held && !q.has('nosw')) navigator.serviceWorker.register('sw.js').catch(() => {});

// for the smoke test and the console
window.__squash = {
  get game() { return game; }, view, opts, sound, start, readSwipe,
  step(n = 1, draw = true) { for (let i = 0; i < n && game.phase !== 'over'; i++) { input(); game.step(); if (game.events.length) handle(); } if (draw) { view.render(game, n * DT, { markers: opts.markers && !demo }); hud(n * DT); } return game.t; },
};
