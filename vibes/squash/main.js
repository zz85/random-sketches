// The page: runs the match at 240 steps a second, turns keys and swipes into swings, and shows the score.
import { Game, DT, TIMING } from './game.js';
import { PLAYERS, OPPONENTS, SELVES, profile, bars } from './players.js';
import { View, PICK_COL } from './view.js';
import { Sound } from './audio.js';
import { W } from './court.js';
import { readAim } from './swipeaim.js';
import { drawWall, drawCoverage, drawEnds, SHOW, PRESETS } from './statsview.js';

const q = new URLSearchParams(location.search), $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const store = (() => { try { return JSON.parse(localStorage.getItem('squash') || '{}'); } catch (e) { return {}; } })();
const opts = { opp: 'county', self: 'you', bestOf: 3, tin: 0.43, assist: true, markers: true, sound: true, cam: 'behind', swipe: 'classic', racket: 'modern', control: 'live', trail: 'label', aimBy: 'point', pull: 'long', input: 'swipe', dive: true, endShow: PRESETS.strike.show, ...store };
if (!Array.isArray(opts.endShow)) opts.endShow = PRESETS.strike.show;
if (q.has('level')) opts.opp = q.get('level');
for (const k of ['opp', 'self', 'cam']) if (q.has(k)) opts[k] = q.get(k);
opts.opp = profile(opts.opp).id; opts.self = SELVES.includes(opts.self) ? opts.self : 'you';
if (q.has('assist')) opts.assist = q.get('assist') !== '0';
if (q.has('swipe')) opts.swipe = q.get('swipe');
if (q.has('snap')) opts.snap = q.get('snap') !== '0';
opts.snap = opts.snap !== false;
if (q.has('stick')) opts.stick = q.get('stick') !== '0';
opts.stick = opts.stick === true;
// Stick: a joystick ring round the touch. The finger's movement is held inside it, and its edge is the furthest
// a swipe reads (STICK_REACH of the screen's short side), so every action is the same short length to reach.
const STICK_REACH = 0.46;
const stickR = () => clamp(0.15 * Math.min(innerWidth, innerHeight), 64, 120);
function stickHold(dx, dy) { const d = Math.hypot(dx, dy), R = stickR(), f = d > R ? R / d : 1; return [dx * f, dy * f]; }
if (q.has('racket')) opts.racket = q.get('racket');
if (q.has('control')) opts.control = q.get('control');
if (q.has('input')) opts.input = q.get('input');
opts.input = opts.input === 'keys' ? 'keys' : 'swipe';      // what the hints and the help teach: swipes (touch or mouse) or the keyboard. Both work either way
if (q.has('dive')) opts.dive = q.get('dive') !== '0';
opts.control = ['turn', 'pause'].includes(opts.control) ? opts.control : 'live';
// Pause to aim: live play, but the game stops for this long as the ball arrives, for you to aim; then the shot shown is played
export const AIM_TIMES = [0.6, 1, 1.5, 2.5];
if (q.has('aimTime')) opts.aimTime = +q.get('aimTime');
opts.aimTime = AIM_TIMES.includes(+opts.aimTime) ? +opts.aimTime : 1;       // Options › Aim time, 1 s unless chosen
// Aim with › Slow motion: the game runs on slowly while you aim, from this long (game time) before the ball arrives,
// slowed so that this takes the aim time; the shot shown is played if the ball gets there first
if (q.has('aimSlow')) opts.aimSlow = q.get('aimSlow') !== '0';
opts.aimSlow = opts.aimSlow !== false; const SLOW_LEAD = 0.35;      // slow motion unless a stop was chosen
const slowAim = () => opts.control === 'pause' && opts.aimSlow;
if (q.has('trail')) opts.trail = q.get('trail');
opts.trail = ['label', 'line', 'off'].includes(opts.trail) ? opts.trail : 'label';
if (q.has('guide')) opts.guide = q.get('guide');
opts.guide = ['learn', 'on', 'off'].includes(opts.guide) ? opts.guide : 'learn'; opts.guideN = +opts.guideN || 0;
// Tutorial is on for a new player (nothing saved yet), and stays as they leave it
// Words on the court: Hints On or Off; the referee's call alone or with its reason; the spoken score
for (const k of ['hints', 'reasons', 'voice']) if (q.has(k)) opts[k] = q.get(k) !== '0';
opts.hints = opts.hints !== false; opts.reasons = opts.reasons === true; opts.voice = opts.voice !== false;
if (q.has('tutorial')) opts.tutorial = q.get('tutorial') !== '0'; else if (!('tutorial' in store)) opts.tutorial = Object.keys(store).length === 0;
opts.tutorial = opts.tutorial === true;
if (q.has('aimBy')) opts.aimBy = q.get('aimBy');
if (q.has('timing')) opts.timing = q.get('timing');
opts.timing = TIMING[opts.timing] || opts.timing === 'easy' ? opts.timing : 'assist'; opts.offset = clamp(Math.round(+opts.offset || 0), -150, 150);   // ms
opts.aimBy = opts.aimBy === 'sling' ? 'sling' : 'point'; opts.pull = opts.pull === 'short' ? 'short' : 'long';
// Touch profiles: what each swipe plays. Sideways is the boast in all of them.
const TOUCH = {
  classic: { label: 'Classic', drive: 'Swipe up', drop: 'Short swipe up', kill: 'Very fast swipe up', lob: 'Swipe down', note: 'Up: drive · down: lob.' },
  reverse: { label: 'Reverse', drive: 'Swipe down', drop: 'Short swipe down', kill: 'Very fast swipe down', lob: 'Swipe up', note: 'Down: drive · up: lob.' },
  aim: { label: 'Aim', drive: 'Swipe up', drop: 'Short slow swipe up', kill: 'Short quick flick up', lob: 'Long swipe up', note: 'The swipe moves a marker: up the front wall (just over the tin a drop, or quick a kill; then drive, then lob), low into a corner for the nick, past it for a boast, down for the back wall. Faster is harder.' },
  highlow: { label: 'High-low', drive: 'Fast swipe up', drop: 'Short swipe up', kill: 'Swipe down', lob: 'Slow swipe up', note: 'Up: fast drive, slow lob · down: kill.' },
};
opts.swipe = { lob: 'reverse', drive: 'classic' }[opts.swipe] || (TOUCH[opts.swipe] ? opts.swipe : 'classic');
opts.racket = opts.racket === 'classic' ? 'classic' : 'modern';
for (const k of ['bestOf', 'tin']) if (q.has(k)) opts[k] = +q.get(k);
const save = () => { try { localStorage.setItem('squash', JSON.stringify(opts)); } catch (e) { /* private mode */ } };
const seed = q.has('seed') ? +q.get('seed') : undefined;
const held = q.has('pause');          // the smoke test steps the game by hand

const view = new View($('c'), { tin: opts.tin });
const sound = new Sound(); sound.on = opts.sound; sound.voice = opts.voice;
let game, demo = true, paused = false, hintT = 0, callT = 0, shotT = 0, firstRally = true;
const coarse = matchMedia('(pointer: coarse)').matches;
// timing it yourself is for Live play: turn by turn stops for the shot, so there is nothing to time
// Easy: a swing let go early waits for the ball, as Assisted did before the release picked the contact
const timingNow = () => (opts.control !== 'live' ? 'assist' : opts.timing), mineT = () => !demo && !!TIMING[timingNow()];
const picksNow = () => opts.control === 'live' && opts.timing === 'assist';
const sw = () => opts.input === 'swipe', mouse = coarse ? '' : ' with the mouse';

let shownCard = 'opp', letHinted = false, diveHinted = false;
const PROS = OPPONENTS.filter((id) => PLAYERS[id].nick);
function start(human) {
  demo = !human; paused = false; aim = null; firstRally = true; letHinted = false; diveHinted = false;
  // behind the menu two of the professionals play each other
  const a = PROS[Math.floor(Math.random() * PROS.length)], b = PROS.filter((id) => id !== a)[Math.floor(Math.random() * (PROS.length - 1))];
  game = new Game({ bots: [!human, true], players: human ? [opts.self, opts.opp] : q.has('demo') ? q.get('demo').split(',') : [a, b], bestOf: human ? opts.bestOf : 1, tin: opts.tin, assist: opts.assist, autoDive: opts.dive, timing: timingNow(), pick: picksNow(), offset: opts.offset / 1000, ...(seed !== undefined ? { seed } : {}), ...(q.has('server') ? { server: +q.get('server') } : {}) });
  view.setTin(opts.tin); view.setCamera(opts.cam); view.racket = opts.racket;
  $('cpuName').textContent = game.players[1].st.short;
  $('pl0').querySelector('span:last-child').textContent = human ? 'You' : game.players[0].st.short;
  for (const i of [0, 1]) document.documentElement.style.setProperty(i ? '--cpu' : '--you', tint(game.players[i].st.kit));
  $('menu').classList.toggle('show', !human);
  $('bResume').style.display = 'none'; $('bPlay').textContent = 'Play'; $('bStats').style.display = 'none'; $('stats').classList.remove('show');
  if (human) $('result').textContent = 'First to 11, a point every rally.';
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
function hint(text, secs = 4) { if (text && !opts.hints) text = ''; const h = $('hint'); h.textContent = text; h.classList.toggle('show', !!text); hintT = secs; }
const QCOL = { Perfect: '#35e06a', Good: '#bfe86a', Loose: '#ffb347', Scrambled: '#ff6a52' };
const msOf = (err) => { const ms = Math.round(err * 1000); return Math.abs(ms) < 5 ? 'on time' : `${Math.abs(ms)} ms ${ms < 0 ? 'early' : 'late'}`; };
function shot(e) {
  const s = $('shot'), tm = e.timing && e.timing.err != null ? ` · ${msOf(e.timing.err)}` : !e.timed && !e.serve ? ', early' : '';
  s.innerHTML = `<i style="background:${e.player ? 'var(--cpu)' : 'var(--you)'}"></i>${e.name} · ${Math.round(e.kmh)} km/h${e.player === 0 && !demo && e.quality ? `<em style="color:${QCOL[e.quality]}">${e.quality}${tm}</em>` : ''}`;
  s.classList.add('show'); shotT = 2.2;
}
function whiff(e) {
  const s = $('shot');
  s.innerHTML = e.assist ? `<i style="background:var(--you)"></i>Swung too soon<em style="color:${QCOL.Loose}">swing again</em>` : `<i style="background:var(--you)"></i>Air shot<em style="color:${QCOL.Scrambled}">${msOf(e.err)}</em>`;
  s.classList.add('show'); shotT = 2.2;
}
const who = (i) => (i === 0 && !demo ? 'You' : game.players[i].st.short);
const whom = (i) => (i === 0 && !demo ? 'you' : game.players[i].st.short);

function handle() {
  for (const e of game.events) {
    if (e.type === 'dive') { sound.floor(9); sound.squeak(); } else if (e.type === 'whiff') { sound.swish(); if (!demo && e.player === 0) { whiff(e); hint('', 0); } } else if (e.type === 'hit') { sound.racket(e.speed); shot(e); if (!demo && e.player === 0) hint('', 0); } else if (e.type === 'bounce') {
      if (e.s === 'floor') sound.floor(e.vn); else sound.wall(e.vn, e.s === 'front');
      if (e.s === 'front' && !e.dead) view.mark(e.x, e.z, clamp(e.vn / 35, 0, 1));
    } else if (e.type === 'call') {
      if (e.call === 'Down' && e.at && e.at.s === 'front') sound.tin();
      score();
      const mine = e.winner === 0, pts = e.score ? e.score.replace(/\blove\b/g, '0').replace(/(\d+), (\d+)/, '$1–$2') : '';
      if (e.rule) {
        // the referee: the decision, and why
        const big = e.call === 'Let' ? 'Yes, let' : e.call === 'Stroke' ? `Stroke to ${whom(e.winner)}` : e.call === 'No let' ? 'No let' : e.call === 'Down' ? 'Down' : `${who(e.hit)} hit by the ball`;
        call(big, opts.reasons ? `${e.why[0].toUpperCase()}${e.why.slice(1)} (Rule ${e.rule})${pts ? ' · ' + pts : ''}` : pts, opts.reasons ? 2.6 : 1.9);
        if (!demo) sound.say(`${e.call === 'Let' ? 'Yes, let' : e.call === 'Stroke' ? `Stroke to ${whom(e.winner)}` : e.call === 'No let' ? 'No let' : ''}. ${e.score || ''}`);
      } else {
        const text = e.text === 'Not up' ? (demo ? 'Winner' : mine ? 'Your point' : 'Not up') : e.text;
        call(text, pts, 1.7);
        if (!demo) sound.say(['Down', 'Out', 'Fault'].includes(e.call) ? `${e.call}. ${e.score || ''}` : e.score || '');
      }
    } else if (e.type === 'game') { score(); call(`Game to ${who(e.winner)}`, `Games ${e.games[0]} – ${e.games[1]}`, 3); } else if (e.type === 'serve-ready') {
      score();
      const G = TOUCH[opts.swipe], lc = (t) => t[0].toLowerCase() + t.slice(1);
      if (!demo && e.server === 0) hint(sw() ? `Serve: ${opts.swipe === 'aim' ? 'a short swipe up hard, a long one lob' : `${lc(G.drive)} hard, ${lc(G.lob)} lob`}${guideOn() ? ' · hold for help' : ''}` : `Serve: S hard, A lob${e.choose ? ' · ← → box' : ''}`, 60);
      else if (!demo && firstRally && e.server === 1) hint(sw() ? (opts.swipe === 'aim' ? 'Swipe to move the marker where you want the ball, and let go' : `${G.drive} to drive, ${lc(G.lob)} to lob`) : 'Hold S, let go on the ring', 8);
      firstRally = false;
    } else if (e.type === 'match') {
      if (demo) { start(false); return; }
      const m = game.match, st = game.stats, won = e.winner === 0;
      $('result').innerHTML = `<b>${won ? 'You win' : `${who(1)} wins`} ${m.games[0]}–${m.games[1]}</b> (${m.history.map((h) => h.join('–')).join(', ')}) · longest rally ${st.longest} · ${Math.round(st.top)} km/h`;
      sound.say(`Game and match to ${whom(e.winner)}`);
      $('bPlay').textContent = 'Play again'; $('bResume').style.display = 'none'; $('bStats').style.display = ''; $('menu').classList.add('show');
    }
  }
  game.events.length = 0;
}

// ---- input ----
// what a swipe serves: with Aim, high on the wall a lob serve; otherwise drives and kills hard, the rest lobs
const serveOf = (sw) => (sw.zone ? (sw.zone === 'high' ? 'serve-lob' : 'serve-hard') : sw.kind === 'drive' || sw.kind === 'kill' ? 'serve-hard' : 'serve-lob');
const SHOTS = { KeyS: 'drive', Space: 'drive', KeyD: 'drop', KeyA: 'lob', KeyW: 'boast', KeyE: 'kill' };
const keys = new Set();
let charge = null;
const playing = () => !demo && !paused && game.phase !== 'over';
function fire(kind, side, pace, helped = false, extra = {}, zone = null) {
  if (!playing()) return;
  if (game.phase === 'serve') { if (game.match.server === 0) { game.swing(0, { kind: serveOf({ kind, zone }), pace }); hint('', 0); } return; }
  if (opts.control === 'turn' && game.rally.striker === 1) return beginAim(true);
  game.swing(0, { kind, side, pace, helped, ...extra });
}

// ---- turn by turn: the game stops at the swing (or, with none, as the ball arrives) and waits for a target ----
let aim = null;
function beginAim(timed) {
  if (aim) return;
  aim = { timed, key: '' }; charge = null; down = null;
  if (opts.control === 'pause') { aim.until = performance.now() + opts.aimTime * 1000; aim.span = opts.aimTime; aim.slow = slowAim() ? Math.min(1, SLOW_LEAD / opts.aimTime) : 0; }
  aim.def = sight();
  if (opts.aimBy === 'sling') return showAim(-1, -1);
  hint(`${coarse ? 'Touch' : 'Point at'} a wall or the floor · hold for power`, 600);
  if (!coarse && aimAt && opts.aimBy === 'point') showAim(aimAt.x, aimAt.y); else showAim(-1, -1);      // the sights show at once, on the default shot
}
// Slingshot aiming (Angry Birds). The sights start on a straight drive at medium weight; a pull from anywhere moves
// them the other way from the pull, SLING times as far, and the pull's length is the weight, longer harder (or, with Pull › Short, shorter harder).
const SLING = 2;
// the shot the sights start on: a straight drive on the ball's side, half weight
function sight(id = 0) {
  const pl = game.players[id].plan, b = game.ball, x = (pl ? pl.c.x : b ? b.x : game.players[id].x) < W / 2 ? 1.3 : W - 1.3, k = { s: 'front', x, y: 0, z: 1.9 };
  return { k, pace: 0.5, scr: view.screen(k.x, 0, k.z) };
}
function sling(x, y) {
  const a = live || aim;
  if (!down || !a || !a.def) return null;
  const dx = down.x - x, dy = down.y - y, len = Math.hypot(dx, dy) / Math.min(innerWidth, innerHeight);
  if (len < 0.03) return null;
  const f = clamp((len - 0.03) / 0.17, 0, 1);
  return { x: a.def.scr.x + dx * SLING, y: a.def.scr.y + dy * SLING, pace: 0.15 + 0.85 * (opts.pull === 'long' ? f : 1 - f), from: down };
}
function slingAim(x, y) { const t = sling(x, y); if (!t) return null; const k = view.pick(t.x, t.y); return k ? { k, pace: t.pace } : null; }
// while aiming, the shot under the pointer is flown ahead and drawn
let aimAt = null;
// Pointing: a quick tap or click plays at medium weight; held, the weight builds from soft to full over a second
function holdPace() {
  if (!down || !aim || opts.aimBy !== 'point') return null;
  const t = (performance.now() - (down.at ?? down.t)) / 1000;
  return t < 0.2 ? null : 0.15 + 0.85 * Math.min(1, (t - 0.2) / 1);
}
function showAim(x, y) {
  if (x >= 0) aimAt = { x, y };
  if (live) return showLive(x, y);
  if (!aim) return;
  const sl = opts.aimBy === 'sling' ? slingAim(x, y) || aim.def : null, k = opts.aimBy === 'sling' ? sl && sl.k : x >= 0 ? view.pick(x, y) : aim.def && aim.def.k, pace = sl ? sl.pace : holdPace() ?? undefined;
  aim.pull = sl ? sl.pace : pace ?? null;
  const key = k ? `${k.s}:${Math.round(k.x * 25)}:${Math.round(k.y * 25)}:${Math.round(k.z * 25)}:${pace === undefined ? '' : Math.round(pace * 20)}` : '';
  if (key === aim.key) return;
  aim.key = key;
  if (!k) return view.setPath(null);
  aim.last = { k, pace };
  const pv = aim.pv = game.preview(0, targetIntent(k, pace), aim.timed);
  view.setPath(pv);
  if (x < 0 && opts.aimBy === 'point') return;      // the default sights: the hint still says how to aim
  hint(`${pv.name}${pv.good ? '' : ` · ${pv.call.toLowerCase()}!`}${pace === undefined ? '' : ` · ${Math.round(pace * 100)} %`}`, 600);
}
// Live slingshot: the sights come up as the ball comes to you, without stopping the game, and follow where it will
// be played; pull back to change them and let go to swing, so the release is the swing's timing.
let live = null, liveT = 0;
const liveDue = () => {
  if (demo || opts.control !== 'live' || opts.aimBy !== 'sling' || aim || !playing() || game.phase !== 'rally' || game.rally.striker !== 1) return false;
  const p = game.players[0];
  return !!p.plan && !p.queued;
};
function showLive(x, y) {
  const sl = slingAim(x, y) || live.def, intent = targetIntent(sl.k, sl.pace);
  live.pull = sl.pace;
  const key = `${sl.k.s}:${Math.round(sl.k.x * 25)}:${Math.round(sl.k.y * 25)}:${Math.round(sl.k.z * 25)}:${Math.round(sl.pace * 20)}:${live.n}`;
  if (key === live.key) return;
  live.key = key; live.intent = intent;
  const pv = live.pv = game.preview(0, intent, true);
  view.setPath(pv);
  hint(`${pv.name}${pv.good ? '' : ` · ${pv.call.toLowerCase()}!`} · ${Math.round(sl.pace * 100)} %`, 600);
}
// once a frame: start, follow and end the live sights
function updateLive(dt) {
  const due = liveDue();
  if (!due) { if (live) { live = null; view.setPath(null); if (!aim) hint('', 0); } return; }
  if (!live) { live = { key: '', n: 0, def: sight() }; liveT = 0; showLive(-1, -1); return; }
  if ((liveT += dt) < 0.12) return;
  liveT = 0; live.n++;                                      // the ball, the player and the camera move: draw it again
  if (!down) live.def = sight();
  showLive(aimAt && down ? aimAt.x : -1, aimAt && down ? aimAt.y : -1);
}
function finishAim(intent) {
  if (!aim.timed) intent.untimed = true;
  aim = null; hint('', 0); view.setPath(null);
  game.swing(0, intent);
}
// a picked point as a stroke: a spot on the front wall (high a lob, just over the tin a kill), where the ball
// should first bounce (near the front a drop), or a side wall for a boast
function targetIntent(k, pace) {
  const pw = (d) => pace ?? d;
  // a side wall: a boast off it (off the far one, a reverse boast), meeting the front wall higher the higher it is picked
  if (k.s === 'left' || k.s === 'right') return { kind: 'boast', side: k.s === 'left' ? 'L' : 'R', pace: pw(0.5), boastZ: 0.55 + 0.45 * k.z };
  // the floor behind where the ball will be played: a back-wall boast, to die short on that side
  const pl = game.players[0].plan, cy = pl ? pl.c.y : game.ball.y;
  if (k.s === 'floor' && k.y > Math.max(6.4, cy + 0.4)) return { kind: 'backwall', side: k.x < W / 2 ? 'L' : 'R', pace: pw(0.5) };
  if (k.s === 'front') return { kind: k.z > 2.7 ? 'lob' : k.z < opts.tin + 0.5 ? 'kill' : 'drive', side: k.x < W / 2 ? 'L' : 'R', pace: pw(0.6), wall: { x: k.x, z: k.z } };
  return { kind: k.y < 3.2 ? 'drop' : 'drive', side: k.x < W / 2 ? 'L' : 'R', pace: pw(0.6), x: k.x, depth: k.y };
}
// is it time to stop for a target nobody swung for?
function turnDue() {
  if (demo || opts.control === 'live' || game.phase !== 'rally' || game.rally.striker !== 1) return false;
  const p = game.players[0];
  if (slowAim()) return !p.queued && !!p.plan && !p.plan.late && game.t >= p.plan.t - SLOW_LEAD && game.t < p.plan.t - 0.03;
  return !p.queued && !!p.plan && (game.t >= p.plan.t - 0.03 || p.plan.late) && game.canHit(p);
}
// in slow motion the ball reaches you while you aim: play the sights, or wait for a finger still pulling
function slowArrived() {
  const p = game.players[0];
  if (!aim || !aim.slow || !(game.canHit(p) && (!p.plan || game.t >= p.plan.t - 0.03))) return false;
  if (down) return true;
  const t = aim.last || aim.def || sight(); finishAim(targetIntent(t.k, t.pace)); return false;
}
// the slow sights follow the ball, the player and the camera; a held point builds its weight
let slowT = 0;
function followSlow(dt) {
  if (aim && !aim.slow && down && opts.aimBy === 'point' && aimAt) showAim(aimAt.x, aimAt.y);
  if (!aim || !aim.slow || (slowT += dt) < 0.1) return;
  slowT = 0;
  if (opts.aimBy === 'sling') { if (!down) aim.def = sight(); aim.key = ''; showAim(aimAt && down ? aimAt.x : -1, aimAt && down ? aimAt.y : -1); } else if (aimAt && (down || !coarse)) { aim.key = ''; showAim(aimAt.x, aimAt.y); } else { aim.def = sight(); aim.key = ''; showAim(-1, -1); }
}
// one step of the game, unless it is waiting for a target
// Live, pause to aim: once the time is up (and no finger is pulling), the shot the sights show is played
function aimTimeUp() {
  if (!aim || !aim.until || down || paused || performance.now() < aim.until) return false;
  const t = aim.last || aim.def || sight();
  finishAim(targetIntent(t.k, t.pace));
  return true;
}
function tick() {
  aimTimeUp();
  if (slowArrived()) return false;
  if ((aim && !aim.slow) || tutorialHeld()) return false;
  if (!aim && turnDue()) { beginAim(false); return false; }
  input(); game.step(); if (game.events.length) handle();
  updateLive(1 / 240);
  return true;
}
const paceOf = (c) => clamp((performance.now() - c.t0) / 1000 / 0.55, 0, 1);
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  sound.wake();
  const menu = $('menu').classList.contains('show');
  if (e.code === 'Enter' && menu) { ($('bResume').style.display === 'none' ? $('bPlay') : $('bResume')).click(); e.preventDefault(); return; }
  if ($('stats').classList.contains('show')) { if (e.code === 'Escape' || e.code === 'Enter') $('bStatsBack').click(); return; }
  if (e.code === 'KeyP' || e.code === 'Escape') { if (!demo) pause(!paused); return; }
  if (e.code === 'KeyC') return $('bCam').click();
  if (e.code === 'KeyM') return $('bSnd').click();
  if (e.code === 'KeyG') return $('bTut').click();
  if (e.code === 'KeyQ') return $('bAim').click();
  if (e.code === 'KeyT') { opts.markers = !opts.markers; save(); syncMenu(); return; }
  if (menu) return;
  if (e.code === 'KeyF') { if (playing()) game.askLet(0); return; }
  if (e.code === 'KeyX') { if (playing()) game.dive(0); return; }
  if (aim && SHOTS[e.code]) { e.preventDefault(); finishAim({ kind: SHOTS[e.code], side: keys.has('ArrowLeft') ? 'L' : keys.has('ArrowRight') ? 'R' : 'S', pace: 0.6 }); return; }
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
// `profile` is one of TOUCH: reverse is classic upside down; high-low gives the kill its own direction and
// tells a lob from a drive by how fast the swipe up is.
export function readSwipe(dx, dy, secs, size, profile = 'classic') {
  if (profile === 'reverse') dy = -dy;
  const len = Math.hypot(dx, dy) / size, speed = len / Math.max(0.04, secs);
  if (len < 0.035) return null;                                           // a tap
  if (Math.abs(dx) > 1.6 * Math.abs(dy)) return { kind: 'boast', side: 'S', pace: clamp(speed / 3, 0, 1) };
  const ang = Math.atan2(dx, Math.abs(dy)), side = ang < -0.21 ? 'L' : ang > 0.21 ? 'R' : 'S';
  if (profile === 'highlow') {
    if (dy > 0) return { kind: 'kill', side, pace: clamp(speed / 3.5, 0, 1) };
    if (len < 0.15) return { kind: 'drop', side, pace: clamp(len / 0.15, 0, 1) };
    if (speed < 1.1) return { kind: 'lob', side, pace: clamp(len / 0.4, 0, 1) };
    return { kind: 'drive', side, pace: clamp((speed - 1.1) / 2.4, 0, 1) };
  }
  if (dy > 0) return { kind: 'lob', side, pace: clamp(len / 0.4, 0, 1) };
  if (len < 0.15) return { kind: 'drop', side, pace: clamp(len / 0.15, 0, 1) };
  if (speed > 3.3) return { kind: 'kill', side, pace: clamp((speed - 3.3) / 2, 0, 1) };
  return { kind: 'drive', side, pace: clamp((speed - 0.5) / 2.6, 0, 1) };
}
let down = null;
const cv = $('c');
// ---- the swipe trail: the finger's path, and what the swipe was read as ----
// A soft blob along the finger's path, faint. While the finger is down it is drawn with what it would play if let go now; on release it stays a moment
// with what it played (or why nothing: a tap, too soon, not your shot), then fades.
const trailCv = $('trail'), tg = trailCv.getContext('2d'), blobCv = document.createElement('canvas'), bg = blobCv.getContext('2d');
const KIND_COL = { drive: '#ffd84a', drop: '#7fe0a8', lob: '#8ab8ff', boast: '#ff9f6b', backwall: '#c99bff', kill: '#ff5d6c', 'serve-hard': '#ffd84a', 'serve-lob': '#8ab8ff' };
const SIDE_NAME = { L: ' ◀', R: ' ▶', S: '' };   // the side of the court, so from the left half a drive to the left is a straight one
let trail = null;          // { pts: [[x, y, t]], label, col, fade }
function trailRead(x, y) {
  if (!down) return null;
  return readNow(x - down.x, y - down.y, (performance.now() - swipeT0()) / 1000);
}
// where across the court your ball will be played, which an Aim swipe's marker starts in front of
function aimFrom() { const p = game.players[0]; return p.plan ? p.plan.c.x : game.phase !== 'serve' && game.ball ? game.ball.x : p.x; }
// a swipe as the profile reads it
function readNow(dx, dy, secs) {
  const size = Math.min(innerWidth, innerHeight);
  if (opts.stick) {        // the ring's edge reads as the full reach; time is stretched alike, so speed is the finger's own
    [dx, dy] = stickHold(dx, dy); const k = STICK_REACH * size / stickR(); dx *= k; dy *= k; secs *= k;
  }
  return opts.swipe === 'aim' ? readAim(dx, dy, secs, size, aimFrom(), opts.tin, opts.snap) : readSwipe(dx, dy, secs, size, opts.swipe);
}
// an Aim swipe's shot as a commentator would name it, from where it will be played
function aimName(sw) {
  const x0 = aimFrom(), left = x0 < W / 2;
  if (sw.kind === 'backwall') return 'Back-wall boast';
  if (sw.kind === 'boast') return (sw.side === 'L') === left ? 'Boast' : 'Reverse boast';
  const name = { drop: 'Drop', kill: 'Kill', drive: 'Drive', lob: 'Lob' }[sw.kind];
  if (sw.zone === 'nick') return `${name} · nick`;
  if (sw.intent.x == null) return name;
  return `${(sw.intent.x < W / 2) === left ? 'Straight' : 'Cross-court'} ${name.toLowerCase()}`;
}
function trailLabel(sw, serve) {
  if (!sw) return { text: 'Tap', col: '#ffffff' };
  const kind = serve ? serveOf(sw) : sw.kind;
  const name = { 'serve-hard': 'Hard serve', 'serve-lob': 'Lob serve' }[kind] || (sw.zone ? aimName(sw) : kind[0].toUpperCase() + kind.slice(1));
  const side = serve || kind === 'boast' || sw.zone ? '' : SIDE_NAME[sw.side];
  return { text: `${name}${side} · ${Math.round(sw.pace * 100)} %`, col: KIND_COL[kind] };
}
// beside the ball, what letting go now plays (Assisted, as the ring's colour says it)
const PICK_TEXT = { soon: 'Too soon', volley: 'Volley', half: 'Half volley', ground: 'Off the bounce', stretch: 'Stretch', dive: 'Dive' };
function drawPick() {
  if (demo || !opts.markers || !opts.hints || !playing()) return;
  const k = game.pickNow(game.players[0]);
  if (!k) return;
  const b = game.ball, at = view.screen(b.x, b.y, b.z), txt = PICK_TEXT[k], col = `#${PICK_COL[k].toString(16).padStart(6, '0')}`;
  tg.font = '700 12px system-ui, sans-serif'; const tw = tg.measureText(txt).width, x = Math.min(innerWidth - tw - 14, at.x + 16), y = Math.max(16, at.y - 14);
  tg.fillStyle = 'rgba(10,12,16,0.65)'; tg.beginPath(); tg.roundRect(x - 6, y - 13, tw + 12, 19, 9); tg.fill();
  tg.fillStyle = col; tg.textAlign = 'left'; tg.textBaseline = 'alphabetic'; tg.fillText(txt, x, y + 1);
}
// the time left to aim, in Live, pause to aim
function drawAimClock() {
  if (!aim || !aim.until) return;
  const left = Math.max(0, (aim.until - performance.now()) / 1000), msg = `Aim · ${left.toFixed(1)} s`;
  tg.font = '700 14px system-ui, sans-serif'; tg.textAlign = 'center'; tg.textBaseline = 'alphabetic';
  const tw = tg.measureText(msg).width, x = innerWidth / 2, y = Math.min(innerHeight * 0.2, 150);
  tg.fillStyle = 'rgba(10,12,16,0.75)'; tg.beginPath(); tg.roundRect(x - tw / 2 - 12, y - 18, tw + 24, 28, 14); tg.fill();
  tg.fillStyle = 'rgba(255,255,255,0.18)'; tg.fillRect(x - tw / 2 - 2, y + 4, tw + 4, 3);
  tg.fillStyle = '#ffd84a'; tg.fillRect(x - tw / 2 - 2, y + 4, (tw + 4) * Math.min(1, left / aim.span), 3);
  tg.fillText(msg, x, y + 1);
}
function drawTrail(dt) {
  const dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
  if (trailCv.width !== w || trailCv.height !== h) { trailCv.width = w; trailCv.height = h; }
  tg.setTransform(dpr, 0, 0, dpr, 0, 0); tg.clearRect(0, 0, innerWidth, innerHeight);
  drawPick(); drawGuide(); drawAimMark(dt); drawAimClock();
  if (!trail || opts.trail === 'off') return;
  if (!down && (trail.fade -= dt) <= 0) { trail = null; return; }
  // A soft blob along the finger's path, a narrow tail swelling to a round head where it is (or came up),
  // drawn solid on its own layer and laid over the court faint, so it guides without covering anything
  const o = trail.pts[0], pts = opts.stick ? trail.pts.map(([x, y]) => { const [hx, hy] = stickHold(x - o[0], y - o[1]); return [o[0] + hx, o[1] + hy]; }) : trail.pts;
  const a = down ? 1 : Math.min(1, trail.fade / 0.4), [x1, y1] = pts[pts.length - 1];
  if (opts.stick) { tg.save(); tg.globalAlpha = 0.5 * a; tg.strokeStyle = 'rgba(255,255,255,0.8)'; tg.lineWidth = 2; tg.beginPath(); tg.arc(o[0], o[1], stickR(), 0, 7); tg.stroke(); tg.fillStyle = 'rgba(10,12,16,0.25)'; tg.fill(); tg.restore(); }
  if (blobCv.width !== trailCv.width || blobCv.height !== trailCv.height) { blobCv.width = trailCv.width; blobCv.height = trailCv.height; }
  bg.setTransform(dpr, 0, 0, dpr, 0, 0); bg.clearRect(0, 0, innerWidth, innerHeight);
  // the path walked in steps of 3 px, so the discs overlap into one smooth shape
  const path = [pts[0]];
  for (let k = 1; k < pts.length; k++) {
    const [ax, ay] = path[path.length - 1], [bx, by] = pts[k], d = Math.hypot(bx - ax, by - ay), n = Math.ceil(d / 3);
    for (let m = 1; m <= n; m++) path.push([ax + (bx - ax) * m / n, ay + (by - ay) * m / n]);
  }
  const pop = down ? 1 : 1 + 0.25 * Math.max(0, trail.fade - 0.85) / 0.25;     // the head swells a little as it lets go
  bg.fillStyle = trail.col;
  path.forEach(([x, y], k) => { const f = path.length > 1 ? k / (path.length - 1) : 1; bg.beginPath(); bg.arc(x, y, (3 + 13 * Math.pow(f, 0.7)) * (f > 0.97 ? pop : 1), 0, 7); bg.fill(); });
  bg.globalCompositeOperation = 'source-atop';                                    // a soft shine on top, inside the shape
  const sh = bg.createRadialGradient(x1 - 5, y1 - 6, 1, x1, y1, 22); sh.addColorStop(0, 'rgba(255,255,255,0.75)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
  bg.fillStyle = sh; bg.fillRect(x1 - 30, y1 - 30, 60, 60); bg.globalCompositeOperation = 'source-over';
  tg.setTransform(1, 0, 0, 1, 0, 0); tg.globalAlpha = 0.42 * a; tg.drawImage(blobCv, 0, 0); tg.setTransform(dpr, 0, 0, dpr, 0, 0);
  // the label is a helper: kept clear
  tg.globalAlpha = a;
  if (opts.trail === 'label' && trail.label) {
    tg.font = '600 14px system-ui, sans-serif'; const tw = tg.measureText(trail.label).width, lx = Math.min(innerWidth - tw - 10, Math.max(8, x1 + 22)), ly = Math.min(innerHeight - 10, Math.max(22, y1 - 16));
    tg.fillStyle = 'rgba(10,12,16,0.7)'; tg.beginPath(); tg.roundRect(lx - 8, ly - 17, tw + 16, 25, 12); tg.fill();
    tg.fillStyle = trail.col; tg.fillText(trail.label, lx, ly);
  }
  tg.globalAlpha = 1;
}
const swipeMode = () => !aim && !live && !demo;
const swipeDrawn = () => swipeMode() && opts.control !== 'pause';      // with Pause to aim the sights are the guide: no swipe trail or menu

// ---- Aim swipes: the marker on the court, the flight it would play drawn ahead, and the court labelled as a guide ----
let aimPath = null;        // { key, t } while an Aim swipe draws its flight
function clearAimPath() { if (aimPath) { aimPath = null; view.setPath(null); } }
// a marker's place on screen: on the front or a side wall, or for the back wall (behind the camera) a tag at the screen's foot
function markAt(m) {
  if (m.s === 'back') return { x: clamp(view.screen(m.x, 9, 0).x, 60, innerWidth - 60), y: innerHeight - 46, back: true };
  if (m.s === 'front') return view.screen(m.x, 0, m.z);
  const p = game.players[0], y = clamp((p.plan ? p.plan.c.y : p.y) - 1.2, 1, 8);
  return view.screen(m.x, y, m.z);
}
function drawAimMark(dt) {
  if (!down || opts.swipe !== 'aim' || !swipeDrawn() || !swipeDue()) return clearAimPath();
  const s = trailRead(down.lx ?? down.x, down.ly ?? down.y);
  if (!s) return clearAimPath();
  const serve = game.phase === 'serve', col = KIND_COL[serve ? serveOf(s) : s.kind] || '#fff', at = markAt(s.mark), l = trailLabel(s, serve);
  // the flight, flown again as the shot changes and as the ball and the players move
  if (!serve && game.players[0].plan && opts.markers) {
    const key = `${s.kind}:${s.zone}:${Math.round(s.mark.x * 10)}:${Math.round(s.mark.z * 10)}:${Math.round(s.pace * 10)}`;
    if (!aimPath || aimPath.key !== key || (aimPath.t += dt) > 0.12) {
      const pv = game.preview(0, { kind: s.kind, side: s.side, pace: s.pace, ...s.intent }, true);
      view.setPath(pv); aimPath = { key, t: 0, good: pv.good, call: pv.call };
    }
  }
  tg.save();
  tg.strokeStyle = col; tg.fillStyle = col; tg.lineWidth = 3;
  if (at.back) {
    const msg = `▼ ${l.text}`; tg.font = '700 14px system-ui, sans-serif'; const tw = tg.measureText(msg).width;
    tg.fillStyle = 'rgba(10,12,16,0.75)'; tg.beginPath(); tg.roundRect(at.x - tw / 2 - 12, at.y - 18, tw + 24, 28, 14); tg.fill();
    tg.strokeStyle = col; tg.lineWidth = 2; tg.stroke(); tg.fillStyle = col; tg.textAlign = 'center'; tg.fillText(msg, at.x, at.y + 1);
  } else {
    // a sight: a ring with a dot, and the shot beside it
    tg.globalAlpha = 0.9; tg.beginPath(); tg.arc(at.x, at.y, 11, 0, 7); tg.stroke();
    tg.beginPath(); tg.arc(at.x, at.y, 3, 0, 7); tg.fill();
    for (const [a, b] of [[[-17, 0], [-13, 0]], [[13, 0], [17, 0]], [[0, -17], [0, -13]], [[0, 13], [0, 17]]]) { tg.beginPath(); tg.moveTo(at.x + a[0], at.y + a[1]); tg.lineTo(at.x + b[0], at.y + b[1]); tg.stroke(); }
    const bad = aimPath && !aimPath.good, msg = `${l.text}${bad && aimPath.call ? ` · ${aimPath.call.toLowerCase()}!` : ''}`;
    tg.font = '700 13px system-ui, sans-serif'; const tw = tg.measureText(msg).width, x = clamp(at.x - tw / 2, 6, innerWidth - tw - 6), y = at.y < 60 ? at.y + 36 : at.y - 22;
    tg.globalAlpha = 1; tg.fillStyle = 'rgba(10,12,16,0.72)'; tg.beginPath(); tg.roundRect(x - 8, y - 15, tw + 16, 22, 11); tg.fill();
    tg.fillStyle = bad ? '#ff8a7a' : col; tg.textAlign = 'left'; tg.fillText(msg, x, y + 1);
  }
  tg.restore();
}
// The guide for Aim: the court itself labelled, each place lit as the marker reaches it, and the ways to swipe round the finger
function drawAimGuide(a) {
  const serve = game.phase === 'serve', s = trailRead(down.lx ?? down.x, down.ly ?? down.y), zone = s ? s.zone : null, tin = opts.tin;
  const tags = serve ? [[W / 2, 0, tin + 0.4, 'Low: hard serve', ['tin', 'mid']], [W / 2, 0, 3.2, 'High: lob serve', ['high']]]
    : [[W / 2, 0, 3.4, 'Lob', ['high']], [W / 2, 0, 1.7, 'Drive', ['mid']], [W / 2, 0, tin + 0.2, 'Over the tin: slow drop · quick kill', ['tin']],
      [0.45, 0, tin + 0.15, 'Nick', ['nick'], 'L'], [W - 0.45, 0, tin + 0.15, 'Nick', ['nick'], 'R'], [0, 5.5, 1.4, 'Boast', ['side'], 'L'], [W, 5.5, 1.4, 'Boast', ['side'], 'R']];
  tg.save(); tg.globalAlpha = a; tg.textAlign = 'center'; tg.textBaseline = 'middle';
  for (const [x, y, z, text, zones, side] of tags) {
    const p = view.screen(x, y, z), on = zones.includes(zone) && (!side || (s && s.side === side));
    tg.font = `${on ? 700 : 600} 13px system-ui, sans-serif`; const tw = tg.measureText(text).width;
    tg.fillStyle = on ? 'rgba(255,216,74,0.9)' : 'rgba(10,12,16,0.6)'; tg.beginPath(); tg.roundRect(p.x - tw / 2 - 8, p.y - 11, tw + 16, 22, 11); tg.fill();
    tg.fillStyle = on ? '#111' : '#fff'; tg.fillText(text, p.x, p.y + 1);
  }
  // round the finger: which way moves the marker where
  const cx = down.x, cy = down.y, r = opts.stick ? stickR() : coarse ? 62 : 72;
  tg.font = '600 12px system-ui, sans-serif'; tg.fillStyle = 'rgba(255,255,255,0.9)';
  const ring = serve ? [[0, -r, '▲ up the wall']] : [[0, -r, '▲ up the wall'], [-r - 12, 0, '◀ across'], [r + 12, 0, 'across ▶'], [0, r, '▼ back wall']];
  tg.fillStyle = 'rgba(10,12,16,0.5)'; tg.beginPath(); tg.arc(cx, cy, r + 26, 0, 7); tg.fill();
  for (const [dx, dy, t] of ring) { tg.fillStyle = (t.includes('back') && zone === 'back') ? '#c99bff' : 'rgba(255,255,255,0.9)'; tg.fillText(t, cx + dx, cy + dy); }
  if (opts.hints) { tg.fillStyle = 'rgba(255,255,255,0.8)'; tg.font = '500 12px system-ui, sans-serif'; tg.fillText('Faster is harder', cx, Math.min(innerHeight - 10, cy + r + 40)); }
  { tg.font = '700 13px system-ui, sans-serif'; const msg = down.moved ? 'Let go to play' : 'Paused · swipe to aim', tw = tg.measureText(msg).width, ty = Math.max(20, cy - r - 44);
    tg.fillStyle = 'rgba(10,12,16,0.75)'; tg.beginPath(); tg.roundRect(cx - tw / 2 - 10, ty - 12, tw + 20, 24, 12); tg.fill();
    tg.fillStyle = '#ffd84a'; tg.fillText(msg, cx, ty + 1); }
  tg.restore();
}

// ---- the swipe guide: a radial menu round the finger as it goes down, of what each way of swiping plays ----
// It is read off readSwipe itself, so it is right for every profile: each direction sampled at a short length
// (the inner disc) and a long one (the ring), at a middling speed, and again slow and fast where speed changes the shot.
export const GUIDE_LEARN = 40;
// Tutorial: the guide comes up at once on a press, and the game waits for this long while the finger is down
// (the guide and its pause last until the finger comes up)
const guideMap = new Map();
function swipeGuide(profile, serve) {
  const key = `${profile}:${serve}`;
  if (guideMap.has(key)) return guideMap.get(key);
  const size = 1, as = (sw, side = true) => sw && (serve ? serveOf(sw) : sw.kind) + (serve || sw.kind === 'boast' || !side ? '' : sw.side);
  const read = (deg, len, speed, side) => { const a = deg * Math.PI / 180; return as(readSwipe(Math.sin(a) * len, -Math.cos(a) * len, len / speed, size, profile), side); };
  const ring = (len, alt, side = true) => {   // the inner disc is too small to split by side: it is named by stroke alone
    const out = [];
    for (let d = 0; d < 360; d += 2) {
      const k = read(d, len, 2, side), slow = alt ? read(d, len, 0.8, side) : k, fast = alt ? read(d, len, 5, side) : k, id = `${k}|${slow}|${fast}`, last = out[out.length - 1];
      if (last && last.id === id) last.a1 = d + 2; else out.push({ id, k, slow, fast, a0: d, a1: d + 2 });
    }
    if (out.length > 1 && out[0].id === out[out.length - 1].id) { const l = out.pop(); out[0].a0 = l.a0 - 360; }
    return out;
  };
  const g = { inner: ring(0.09, false, false), outer: ring(0.3, true) };
  guideMap.set(key, g);
  return g;
}
const GNAME = { drive: 'Drive', drop: 'Drop', lob: 'Lob', boast: 'Boast', kill: 'Kill', 'serve-hard': 'Hard serve', 'serve-lob': 'Lob serve' };
const ARROW = { L: '◀ ', R: ' ▶', S: '' };
const kindOf = (k) => k.replace(/[LRS]$/, ''), sideOf = (k) => (/[LRS]$/.test(k) ? k.slice(-1) : '');
const gLabel = (k) => { const kd = kindOf(k), sd = sideOf(k); return sd === 'L' ? `${ARROW.L}${GNAME[kd]}` : sd === 'R' ? `${GNAME[kd]}${ARROW.R}` : GNAME[kd]; };
const guideOn = () => opts.tutorial || opts.guide === 'on' || (opts.guide === 'learn' && opts.guideN < GUIDE_LEARN);
// The game waits while the guide is up and being read: the finger down on a shot and still, from the moment the
// guide shows (at once in Tutorial, after 0.04 s otherwise, which a flick never reaches) until it comes up: the
// swipe is read and the game plays on as the finger is lifted, however long it was down
const tutorialHeld = () => !!(down && down.guide && (down.hold || (performance.now() - down.t) / 1000 > 0.04));
// a swipe's speed is timed from when the finger starts moving, so a pause to read the guide does not make it slow
const swipeT0 = () => (down.mt ?? down.t);
// is a swipe now one that plays a shot? Your serve, or the ball on its way to you, in Live
const swipeDue = () => playing() && opts.control !== 'turn' && opts.input === 'swipe' && (game.phase === 'serve' ? game.match.server === 0 : game.phase === 'rally' && game.rally.striker === 1);
function drawGuide() {
  if (!down || !down.guide || !swipeDrawn()) return;
  const since = (performance.now() - down.t) / 1000, a = down.hold ? 1 : Math.min(1, Math.max(0, (since - 0.04) / 0.12));      // a quick flick is over before it shows
  if (a <= 0) return;
  if (opts.swipe === 'aim') return drawAimGuide(a);
  const serve = game.phase === 'serve', G = swipeGuide(opts.swipe, serve), size = Math.min(innerWidth, innerHeight);
  const k = coarse ? 0.85 : 1, cx = down.x, cy = down.y;        // a little smaller on a phone
  const r1 = opts.stick ? stickR() : 0.15 * size * k + Math.max(70, 0.24 * size * k), r0 = opts.stick ? r1 * 0.15 / STICK_REACH : 0.15 * size * k;      // with Stick, the ring and its short-swipe middle
  const now = trailRead(down.lx ?? cx, down.ly ?? cy), cur = now && (serve ? serveOf(now) : now.kind + (now.kind === 'boast' ? '' : now.side));
  const lenNow = opts.stick ? Math.hypot(...stickHold((down.lx ?? cx) - cx, (down.ly ?? cy) - cy)) / stickR() * STICK_REACH : Math.hypot((down.lx ?? cx) - cx, (down.ly ?? cy) - cy) / size;
  const rad = (d) => (d - 90) * Math.PI / 180;               // 0 degrees is up the screen
  tg.save(); tg.globalAlpha = a;
  tg.fillStyle = 'rgba(10,12,16,0.5)'; tg.beginPath(); tg.arc(cx, cy, r1 + 4, 0, 7); tg.fill();
  const sector = (s, ri, ro, inner) => {
    const kd = kindOf(s.k), col = KIND_COL[kd] || '#fff', c = cur && inner && !cur.startsWith('serve') ? cur.replace(/[LRS]$/, '') : cur, on = c && ((inner && lenNow < 0.15) || (!inner && lenNow >= 0.15)) && (c === s.k || c === s.fast || c === s.slow);
    tg.beginPath();
    if (s.a1 - s.a0 >= 360) { tg.arc(cx, cy, ro, 0, 7); tg.moveTo(cx + ri, cy); tg.arc(cx, cy, ri, 0, 7, true); } else { tg.arc(cx, cy, ro, rad(s.a0), rad(s.a1)); tg.arc(cx, cy, ri, rad(s.a1), rad(s.a0), true); tg.closePath(); }
    tg.fillStyle = col; tg.globalAlpha = a * (on ? 0.55 : 0.18); tg.fill();
    tg.globalAlpha = a * 0.9; tg.strokeStyle = 'rgba(10,12,16,0.8)'; tg.lineWidth = 2; tg.stroke();
    const span = s.a1 - s.a0, m = rad((s.a0 + s.a1) / 2), rm = (ri + ro) / 2, x = cx + Math.cos(m) * rm, y = cy + Math.sin(m) * rm;
    if (span * Math.PI / 180 * rm < 34) return;               // no room for a label
    tg.globalAlpha = a; tg.textAlign = 'center'; tg.textBaseline = 'middle';
    tg.font = `${on ? 700 : 600} ${inner ? 12 : 14}px system-ui, sans-serif`; tg.fillStyle = on ? '#fff' : col;
    const extra = [s.slow !== s.k && `slow: ${gLabel(s.slow).replace(/[◀▶] ?| ?[◀▶]/g, '')}`, s.fast !== s.k && `fast: ${gLabel(s.fast).replace(/[◀▶] ?| ?[◀▶]/g, '')}`].filter(Boolean);
    tg.fillText(gLabel(s.k), x, y - (extra.length ? 8 : 0));
    tg.font = '500 11px system-ui, sans-serif'; tg.fillStyle = on ? '#fff' : 'rgba(255,255,255,0.75)';
    extra.forEach((t, i) => tg.fillText(t, x, y + 8 + 13 * i));
  };
  for (const s of G.outer) sector(s, r0, r1, false);
  for (const s of G.inner) sector(s, 10, r0, true);
  tg.globalAlpha = a; tg.textAlign = 'center'; tg.textBaseline = 'alphabetic'; tg.font = '500 12px system-ui, sans-serif'; tg.fillStyle = 'rgba(255,255,255,0.8)';
  if (opts.hints) tg.fillText(serve ? 'Swipe to serve' : 'Short: middle · long: ring · fast: hard', cx, Math.min(innerHeight - 8, cy + r1 + 22));
  { tg.font = '700 13px system-ui, sans-serif'; const msg = down.moved ? 'Let go to play' : 'Paused · swipe', tw = tg.measureText(msg).width, ty = Math.max(20, cy - r1 - 14);
    tg.fillStyle = 'rgba(10,12,16,0.75)'; tg.beginPath(); tg.roundRect(cx - tw / 2 - 10, ty - 16, tw + 20, 24, 12); tg.fill();
    tg.fillStyle = '#ffd84a'; tg.fillText(msg, cx, ty + 1); }
  tg.restore();
}
cv.addEventListener('pointermove', (e) => {
  if (down && e.pointerId === down.id) {
    down.lx = e.clientX; down.ly = e.clientY;
    if (down.guide && down.mt == null && Math.hypot(e.clientX - down.x, e.clientY - down.y) > Math.max(12, 0.03 * Math.min(innerWidth, innerHeight))) { down.mt = performance.now(); down.moved = true; }     // a finger settling is not a swipe
  }
  if (down && trail && e.pointerId === down.id) {
    trail.pts.push([e.clientX, e.clientY]);
    const l = trailLabel(trailRead(e.clientX, e.clientY), game.phase === 'serve'); trail.label = l.text === 'Tap' || opts.swipe === 'aim' ? '' : l.text; trail.col = l.col;      // with Aim the marker carries the label
  }
  showAim(e.clientX, e.clientY);
});
cv.addEventListener('pointerdown', (e) => { sound.wake(); showAim(e.clientX, e.clientY); down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, guide: swipeDrawn() && guideOn() && swipeDue() }; down.hold = down.guide && opts.tutorial; trail = swipeDrawn() ? { pts: [[e.clientX, e.clientY]], label: '', col: '#ffffff', fade: 0 } : null; try { cv.setPointerCapture(e.pointerId); } catch (err) { /* synthetic */ } });
cv.addEventListener('pointerup', (e) => {
  if (!down || e.pointerId !== down.id) return;
  const s = readNow(e.clientX - down.x, e.clientY - down.y, (performance.now() - swipeT0()) / 1000);
  const sl = (aim || live) && opts.aimBy === 'sling' ? slingAim(e.clientX, e.clientY) : null;
  const holdPace0 = holdPace();
  const helped = tutorialHeld();        // swiped with the game held for the guide: the contact is chosen for you
  down = null; clearAimPath();
  if (live) { const t = sl || live.def; live = null; view.setPath(null); hint('', 0); if (t && playing()) game.swing(0, targetIntent(t.k, t.pace)); return; }
  if (aim && opts.aimBy === 'sling') { if (aim) aim.pull = null; const t = sl || aim.def; if (t && playing()) finishAim(targetIntent(t.k, t.pace)); return; }
  if (!playing()) return;
  if (aim) { const k = view.pick(e.clientX, e.clientY); if (k) finishAim(targetIntent(k, holdPace0 ?? undefined)); return; }
  if (trail) {                                       // what the swipe did, left on the trail for a moment
    trail.pts.push([e.clientX, e.clientY]);
    const serve = game.phase === 'serve', l = trailLabel(s, serve);
    const why = !s ? '' : serve && game.match.server !== 0 ? ' · not yet' : !serve && game.rally.striker === 0 ? ' · not yet' : '';
    trail.label = s ? l.text + why : ''; trail.col = why ? '#9aa0aa' : l.col; trail.fade = s ? 1.1 : 0.25;
  }
  if (s && trail && swipeDue() && opts.guide === 'learn' && opts.guideN < GUIDE_LEARN) { opts.guideN++; save(); }
  if (s) return fire(s.kind, s.side, s.pace, helped, s.intent, s.zone);
  // two taps close together: dive
  const now = performance.now(), twice = !!lastTap && now - lastTap.t < 330 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 70;
  lastTap = twice ? null : { t: now, x: e.clientX, y: e.clientY };
  if (twice && game.phase === 'rally') { game.dive(0); hint('', 0); return; }
  const f = view.floorPoint(e.clientX, e.clientY);
  if (!f) return;
  if (game.phase === 'serve') { if (game.match.server === 0) game.setBox(f.x < W / 2 ? 'L' : 'R'); } else game.goTo(0, f.x, f.y);
});
cv.addEventListener('pointercancel', () => { down = null; trail = null; clearAimPath(); });

let lastTap = null;
$('bLet').addEventListener('click', () => { if (playing()) game.askLet(0); });
$('bDive').addEventListener('click', () => { if (playing()) game.dive(0); });

// ---- menu ----
const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;
const PICKS = { opp: OPPONENTS, self: SELVES };
// a face for a profile: skin, the shirt and the headband of their kit, on the colour of the floor
const face = (p) => `<svg viewBox="0 0 44 44" aria-hidden="true"><rect width="44" height="44" fill="#d6b47e"/><path d="M5 46c0-10 7.5-15.5 17-15.5S39 36 39 46z" fill="${hex(p.kit[0])}" stroke="rgba(0,0,0,0.35)"/><circle cx="22" cy="18.5" r="9" fill="#d9a57e"/><rect x="14.4" y="12.6" width="15.2" height="3.4" rx="1.4" fill="${hex(p.kit[2])}" stroke="rgba(0,0,0,0.3)" stroke-width="0.6"/></svg>`;
const tag = (p) => (p.nick ? `“${p.nick}” · ${p.from}` : p.id === 'you' ? 'Your own game' : `Level ${OPPONENTS.indexOf(p.id) + 1} of 3`);
function syncMenu() {
  for (const seg of document.querySelectorAll('.seg')) for (const b of seg.children) b.classList.toggle('on', String(opts[seg.dataset.k]) === b.dataset.v);
  $('bSnd').classList.toggle('off', !opts.sound); $('bTut').classList.toggle('off', !opts.tutorial); $('bTut').setAttribute('aria-pressed', opts.tutorial);
  for (const el of document.querySelectorAll('.pick')) {
    const k = el.dataset.k, ids = PICKS[k], p = PLAYERS[opts[k]];
    el.classList.toggle('on', shownCard === k);
    el.querySelector('.face').innerHTML = face(p);
    el.querySelector('small').textContent = `${k === 'opp' ? 'Opponent' : 'You play as'} · ${ids.indexOf(p.id) + 1} of ${ids.length}`;
    el.querySelector('b').textContent = p.id === 'you' ? 'Yourself' : p.name;
    el.querySelector('em').textContent = tag(p);
    el.querySelector('select').value = p.id;
  }
  // the card under the pickers is for whichever was touched last
  const p = PLAYERS[opts[shownCard]], card = $('pcard');
  card.querySelector('p').textContent = p.blurb;
  card.querySelector('.bars').innerHTML = Object.entries(bars(p)).map(([k, v]) => `<div>${k}<span><u style="width:${Math.round(v * 100)}%"></u></span></div>`).join('');
  $('rowOffset').hidden = !TIMING[opts.timing]; $('offV').textContent = `${opts.offset > 0 ? '+' : ''}${opts.offset} ms`;
  { const t = game && game.rec.summary(0).timing; $('offMine').disabled = !t || t.n < 8; $('offMine').title = t && t.n >= 8 ? `Your average over ${t.n} swings: ${Math.round(t.raw * 1000)} ms` : 'Needs 8 self-timed swings in this match'; }
  $('rowAimTime').hidden = opts.control !== 'pause'; $('rowAimSlow').hidden = opts.control !== 'pause';
  $('bAim').classList.toggle('off', opts.control !== 'pause'); $('bAim').setAttribute('aria-pressed', opts.control === 'pause');
  $('rowSwipe').hidden = !sw(); $('rowGuide').hidden = !sw(); $('rowTutorial').hidden = !sw(); $('rowPull').hidden = opts.aimBy !== 'sling'; $('helpSwipe').hidden = !sw(); $('helpKeys').hidden = sw();
  const G = TOUCH[opts.swipe];
  $('swipeNote').textContent = G.note;
  $('rowSnap').hidden = !sw() || opts.swipe !== 'aim';
  $('rowStick').hidden = !sw();
  $('touchHelp').innerHTML = (opts.swipe === 'aim'
    ? [['Swipe up a little', 'Marker just over the tin: slow a drop, quick a kill'], ['Further up', 'Drive, then lob · lean to aim it'], ['Low into a front corner', 'Nick'], ['Sideways past the corner', 'Boast (the far wall: reverse boast)'], ['Swipe down', 'Back-wall boast'], ['Faster', 'Harder']]
    : [[G.drive, 'Drive · lean for a side'], [G.drop, 'Drop'], [G.kill, 'Kill'], [G.lob, 'Lob'], ['Sideways', 'Boast']]).concat([['Tap the floor', 'Run there'], ['Double-tap', 'Dive']]).map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('');
}
for (const el of document.querySelectorAll('.pick')) {
  const k = el.dataset.k, ids = PICKS[k], sel = el.querySelector('select');
  sel.innerHTML = ids.map((id) => `<option value="${id}">${id === 'you' ? 'Yourself' : PLAYERS[id].name}</option>`).join('');
  const set = (id) => { opts[k] = id; shownCard = k; save(); syncMenu(); };
  sel.addEventListener('change', () => set(sel.value));
  el.addEventListener('click', (e) => { const b = e.target.closest('.nav'); if (b) set(ids[(ids.indexOf(opts[k]) + +b.dataset.d + ids.length) % ids.length]); });
  el.addEventListener('focusin', () => { if (shownCard !== k) { shownCard = k; syncMenu(); } });
}
for (const seg of document.querySelectorAll('.seg')) seg.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const k = seg.dataset.k, v = b.dataset.v; if (!k) return;
  opts[k] = v === 'true' ? true : v === 'false' ? false : isNaN(+v) ? v : +v;
  if (!demo && (k === 'assist' || k === 'markers')) game.o.assist = opts.assist;   // these apply at once, as does the swipe; the rest at the next match
  if (k === 'swipe' || k === 'input') hint('', 0);
  if (k === 'trail') trail = null;
  if (k === 'guide' && v === 'learn') opts.guideN = 0;       // learning again: the guide comes back
  if (k === 'racket') view.racket = opts.racket;
  if (k === 'dive' && !demo) game.o.autoDive = opts.dive;
  if (k === 'voice') { sound.voice = opts.voice; if (!opts.voice && window.speechSynthesis) speechSynthesis.cancel(); }
  if (k === 'hints' && !opts.hints) hint('', 0);
  if ((k === 'timing' || k === 'control') && !demo) { game.o.timing = timingNow(); game.o.pick = picksNow(); }
  if ((k === 'control' || k === 'aimBy') && live) { live = null; view.setPath(null); }
  if ((k === 'control' || k === 'aimBy') && aim) { aim = null; hint('', 0); view.setPath(null); }
  if (k === 'aimBy' || k === 'control') { $('rowPull').hidden = opts.aimBy !== 'sling'; }
  save(); syncMenu();
});
// the timing offset: what to take off each swing's error for the delay between a finger and the screen
const setOffset = (ms) => { opts.offset = clamp(Math.round(ms), -150, 150); if (!demo) game.o.offset = opts.offset / 1000; save(); syncMenu(); };
$('offDn').addEventListener('click', () => setOffset(opts.offset - 10));
$('offUp').addEventListener('click', () => setOffset(opts.offset + 10));
$('offMine').addEventListener('click', () => { const t = game.rec.summary(0).timing; if (t.n >= 8) setOffset(t.raw * 1000); });
function pause(on) {
  if (demo || game.phase === 'over') return;
  paused = on; charge = null; keys.clear();
  if (aim && aim.until) { if (on) aim.left = aim.until - performance.now(); else if (aim.left != null) { aim.until = performance.now() + aim.left; aim.left = null; } }   // the aiming clock stops with the menu
  $('menu').classList.toggle('show', on);
  $('bResume').style.display = on ? '' : 'none'; $('bStats').style.display = on ? '' : 'none'; $('bPlay').textContent = 'New match';
}
$('bPlay').addEventListener('click', () => { sound.wake(); start(true); });

// ---- the stats page: the match so far, from game.rec ----
function drawStats() {
  const rec = game.rec, cols = [0, 1].map((i) => tint(game.players[i].st.kit)), S = [rec.summary(0), rec.summary(1)], names = [who(0), who(1)];
  const pc = (v) => `${Math.round(v * 100)} %`, row = (label, f) => `<tr><td>${label}</td><td>${f(S[0], 0)}</td><td>${f(S[1], 1)}</td></tr>`;
  $('stNums').innerHTML = `<tr><td>${S[0].rallies} rallies${S[0].lets ? `, ${S[0].lets} lets` : ''}</td><th style="color:${cols[0]}">${names[0]}</th><th style="color:${cols[1]}">${names[1]}</th></tr>`
    + row('Rallies won', (s) => s.won) + row('Winners', (s) => s.winners) + row('Errors: down, out, fault', (s) => s.errors) + row('Strokes and decisions won', (s) => s.strokesWon)
    + row('Shots played', (s) => s.shots) + row('Volleys · half volleys', (s) => `${s.volleys} · ${s.halfVolleys}`) + row('Drive · drop · lob · boast · kill', (s) => ['drive', 'drop', 'lob', 'boast', 'kill'].map((k) => s.kinds[k] || 0).join(' · '))
    + (S[0].timing.n ? row('Timing: average · spread', (s) => (s.timing.n ? `${msOf(s.timing.mean)} · ±${Math.round(s.timing.sd * 1000)} ms` : '-'))
      + row('Timing: perfect · early · air shots', (s) => (s.timing.n ? `${s.timing.perfect} · ${pc(s.timing.early)} · ${s.timing.miss}` : '-')) : '')
    + row('Front wall: average height', (s) => (s.wallN ? `${s.wallHeight.toFixed(2)} m` : '-')) + row('Front wall: below the service line', (s) => (s.wallN ? pc(s.wallLow) : '-'))
    + row('Time within 1 m of the T', (s) => pc(s.onT)) + row('Distance run in rallies', (s) => `${Math.round(s.ran)} m`)
    + row('When beaten: metres from the second bounce', (s) => (s.beatenBy ? s.beatenBy.toFixed(1) : '-'));
  $('stKey').innerHTML = `<i style="background:${cols[0]};margin-left:0"></i>${names[0]}<i style="background:${cols[1]}"></i>${names[1]} · a ring is a serve, a cross a ball that was down or out`;
  $('stN0').textContent = names[0]; $('stN1').textContent = names[1];
  $('stFour').classList.toggle('wide', $('stats').querySelector('.card').clientWidth > 600);
  drawWall($('stWall'), rec, game.o.tin, cols);
  drawCoverage($('stCov0'), rec, 0, cols[0]); drawCoverage($('stCov1'), rec, 1, cols[1]);
  for (const id of [0, 1]) {
    const list = drawEnds($(`stEnd${id}`), rec, id, cols[id], endPick[id], opts.endShow, cols[1 - id]), e = list[endPick[id]], mine = id === 0 ? 'your' : `${names[id]}'s`, theirs = id === 0 ? `${names[1]}'s` : 'your';
    $(`stE${id}`).textContent = !list.length ? '· none' : !e ? `· all ${list.length}` : `· ${endPick[id] + 1} of ${list.length}: ` + (e.rule ? `${e.call.toLowerCase()} (Rule ${e.rule})` : e.call === 'Not up' ? `beaten by ${theirs} ${e.last.name.toLowerCase()}, shot ${e.shots}` : `${mine} ${e.last.name.toLowerCase()} was ${e.call === 'Fault' ? 'a fault' : e.call.toLowerCase()}`);
  }
}
// what the floors of lost rallies draw: a preset, or any mix of the chips; remembered
function syncShow() {
  const cur = opts.endShow.slice().sort().join(), match = Object.keys(PRESETS).find((k) => PRESETS[k].show.slice().sort().join() === cur);
  $('stPreset').innerHTML = Object.entries(PRESETS).map(([k, p]) => `<option value="${k}">${p.label}</option>`).join('') + (match ? '' : '<option value="" selected>Custom</option>');
  if (match) $('stPreset').value = match;
  $('stChips').innerHTML = SHOW.map(([k, label]) => `<button type="button" data-k="${k}" aria-pressed="${opts.endShow.includes(k)}" class="${opts.endShow.includes(k) ? 'on' : ''}">${label}</button>`).join('');
}
$('stPreset').addEventListener('change', (e) => { if (PRESETS[e.target.value]) { opts.endShow = PRESETS[e.target.value].show.slice(); save(); syncShow(); drawStats(); } });
$('stChips').addEventListener('click', (e) => { const k = e.target.dataset && e.target.dataset.k; if (!k) return; opts.endShow = opts.endShow.includes(k) ? opts.endShow.filter((x) => x !== k) : [...opts.endShow, k]; save(); syncShow(); drawStats(); });
// a tap on a floor of lost rallies steps through them: all, the first, the second ... and round to all
const endPick = [-1, -1];
for (const id of [0, 1]) $(`stEnd${id}`).addEventListener('click', () => { const n = game.rec.ends.filter((e) => e.winner === 1 - id).length; endPick[id] = endPick[id] + 1 >= n ? -1 : endPick[id] + 1; drawStats(); });
$('bStats').addEventListener('click', () => { endPick[0] = endPick[1] = -1; syncShow(); $('stats').classList.add('show'); drawStats(); });
$('bStatsBack').addEventListener('click', () => $('stats').classList.remove('show'));
addEventListener('resize', () => { if ($('stats').classList.contains('show')) drawStats(); });
$('bResume').addEventListener('click', () => pause(false));
$('bMenu').addEventListener('click', () => { if (demo) $('menu').classList.toggle('show'); else pause(!paused); });
$('bCam').addEventListener('click', () => { opts.cam = opts.cam === 'behind' ? 'high' : 'behind'; view.setCamera(opts.cam); save(); });
// Pause to aim on and off from the corner, back to the control it came from
$('bAim').addEventListener('click', () => {
  const to = opts.control === 'pause' ? (opts.controlBack && opts.controlBack !== 'pause' ? opts.controlBack : 'live') : 'pause';
  if (to === 'pause') opts.controlBack = opts.control;
  document.querySelector(`.seg[data-k="control"] button[data-v="${to}"]`).click();
  hint(to === 'pause' ? 'Aim mode on' : 'Aim mode off', 1.5);
});
// the tutorial on and off from the corner, mid-rally too
$('bTut').addEventListener('click', () => { opts.tutorial = !opts.tutorial; save(); syncMenu(); hint(opts.tutorial ? 'Tutorial on · hold for help' : 'Tutorial off', 1.5); });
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
  for (let n = 0; acc >= DT && n < 16; n++, acc -= DT) { if (!tick()) break; }
  if (acc > DT) acc = 0;
  // shoes: a hard stop or turn squeaks
  game.players.forEach((p, i) => { const a = Math.hypot(p.vx - prevV[i][0], p.vy - prevV[i][1]) / dt; prevV[i] = [p.vx, p.vy]; if (a > 11 && Math.hypot(p.vx, p.vy) > 1.2 && Math.random() < dt * 9) sound.squeak(); });
}
function hud(dt) {
  drawTrail(dt);
  if ((callT -= dt) <= 0) $('call').classList.remove('show');
  if ((shotT -= dt) <= 0) $('shot').classList.remove('show');
  if (hintT > 0 && (hintT -= dt) <= 0) $('hint').classList.remove('show');
  game.players.forEach((p, i) => { const el = $(`pl${i}`).querySelector('.legs'); el.firstElementChild.style.width = `${Math.round(p.legs * 100)}%`; el.lastElementChild.style.width = `${Math.round((1 - p.reserve) * 100)}%`; });
  const offer = playing() && game.phase === 'rally' && !!game.players[0].letOffer;
  $('bLet').classList.toggle('show', offer);
  const dv = playing() && game.phase === 'rally' && !aim && !!game.players[0].diveOffer;
  $('bDive').classList.toggle('show', dv);
  if (dv && !diveHinted) { diveHinted = true; hint(sw() ? `Double-${coarse ? 'tap' : 'click'} to dive` : 'X to dive', 3); }
  if (offer && !letHinted) { letHinted = true; hint(sw() ? 'Blocked? Let' : 'Blocked? F for a let', 3); }
  document.body.classList.toggle('aiming', !!aim);
  if (!aim && !live && view.pathOn) view.setPath(null);
  const am = aim || live, pull = am && am.pull != null ? am.pull : null;
  $('power').classList.toggle('show', (!!charge || pull != null) && playing());
  if (charge) $('power').firstElementChild.style.width = `${Math.round(paceOf(charge) * 100)}%`; else if (pull != null) $('power').firstElementChild.style.width = `${Math.round(pull * 100)}%`;
}
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!paused && !held && game.phase !== 'over') advance(aim && aim.slow ? dt * aim.slow : dt);
  followSlow(dt);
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
  get game() { return game; }, get aim() { return aim; }, get live() { return live; }, get trail() { return trail; }, get guide() { return !!(down && down.guide); }, get held() { return tutorialHeld(); }, swipeGuide, view, opts, sound, start, readSwipe, readNow, readAim, TOUCH, targetIntent, get aimPath() { return aimPath; },
  step(n = 1, draw = true) { for (let i = 0; i < n && game.phase !== 'over'; i++) { if (!tick()) break; } if (draw) { view.render(game, n * DT, { markers: opts.markers && !demo }); hud(n * DT); } return game.t; },
};
