// The page: list of lessons, the card with the words, the board seen from above, and the loop.
import { LESSONS, lesson, ridden } from './lessons.js';
import { Ride, DT, KEEP, at } from './ride.js';
import { GOALS, START, Tally, danger, drive, why } from './goals.js';
import { Rig } from './rig.js';
import { Stage } from './stage.js';

const $ = (s) => document.querySelector(s), el = (tag, o = {}, ...kids) => { const { aria, data, ...rest } = o, e = Object.assign(document.createElement(tag), rest); for (const k in aria) e.setAttribute(`aria-${k}`, aria[k]); Object.assign(e.dataset, data); e.append(...kids.filter((k) => k !== null && k !== undefined && k !== false)); return e; }, btn = (text, onclick, o) => el('button', { textContent: text, onclick, ...o });
const saved = { done: {}, goals: {}, goofy: false }; try { Object.assign(saved, JSON.parse(localStorage.getItem('fall-line'))); } catch { /* nothing stored */ } const keep = () => { try { localStorage.setItem('fall-line', JSON.stringify(saved)); } catch { /* private window */ } };
const S = { mode: '', view: 'best', speed: .5, time: 0, playing: false, a: 0, b: 1, x: 0, y: 0 }; let stage, last = 0, slow = 0;
const pct = (f) => Math.round(50 + 36 * Math.max(-1, Math.min(1, f.fore)));

// ---- list
const row = (hash) => btn('', () => { if (location.hash === `#${hash}`) route(); else location.hash = hash; $('#menu').classList.remove('open'); }, { data: { hash } }), fill = (b, name, level, done) => { b.append(el('span', { className: `sign ${level}`, title: { green: 'Easy', blue: 'Middle', black: 'Hard', none: '' }[level] }), el('span', { textContent: name }), el('small', { textContent: done ? '✓' : '', aria: done ? { label: 'done' } : {} })); return b; };
function drawList() {
  const L = $('#list'); L.replaceChildren(); for (const g of [...new Set(LESSONS.map((l) => l.group))]) { L.append(el('h3', { textContent: g })); for (const l of LESSONS.filter((x) => x.group === g)) L.append(fill(row(l.id), l.name, l.level, saved.done[l.id])); }
  L.append(el('h3', { textContent: 'Your turn' }), fill(row('spot'), 'Spot the mistake', 'none')); for (const g of GOALS) L.append(fill(row(`ride-${g.id}`), g.name, g.level, saved.goals[g.id])); const now = location.hash.slice(1).split('/')[0] || LESSONS[0].id; for (const b of L.querySelectorAll('button')) b.setAttribute('aria-current', b.dataset.hash === now); document.querySelectorAll('#stance button').forEach((b) => b.setAttribute('aria-pressed', !!b.dataset.goofy === saved.goofy));
}
const card = (...kids) => { const c = $('#card'); c.className = S.mode === 'ride' ? 'riding' : ''; c.replaceChildren(...kids.filter(Boolean)); c.scrollTop = 0; }, title = (t) => { $('#title').textContent = t; document.title = `${t} · Fall Line`; };

// ---- the board from above
const NS = 'http://www.w3.org/2000/svg', svg = (tag, a = {}, ...k) => { const e = document.createElementNS(NS, tag); for (const n in a) e.setAttribute(n, a[n]); e.append(...k); return e; }, PX = 46, PY = 62; let P = {};
function drawPad() {
  const g = saved.goofy ? -1 : 1, live = S.mode === 'ride', shape = 'M-23 -64 Q-23 -92 0 -92 Q23 -92 23 -64 Q18 0 23 64 Q23 92 0 92 Q-23 92 -23 64 Q-18 0 -23 -64Z', edge = (s) => svg('path', { d: `M${s * 23} -64 Q${s * 18} 0 ${s * 23} 64`, fill: 'none', 'stroke-width': 6, 'stroke-linecap': 'round', stroke: s * g > 0 ? 'var(--toe)' : 'var(--heel)' }), foot = (y, a) => svg('rect', { x: -21, y: -9, width: 42, height: 18, rx: 8, transform: `translate(0 ${y}) rotate(${a * g})`, fill: 'var(--ink)' });
  P = { g, no: svg('rect', { y: -90, width: 62, height: 180, fill: 'url(#stripes)' }), toe: edge(g), heel: edge(-g), front: foot(-33, -18), back: foot(33, 9), dot: svg('circle', { r: 9, fill: 'var(--ink)', stroke: '#fff', 'stroke-width': 3 }), t1: el('p'), t2: el('p'), t3: el('p') };
  const stripes = svg('pattern', { id: 'stripes', width: 7, height: 7, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, svg('rect', { width: 3, height: 7, fill: '#d2440f', opacity: .55 })), text = (x, y, t) => { const e = svg('text', { x, y }); e.textContent = t; return e; }, pic = svg('svg', { viewBox: '-66 -112 132 224' }, svg('defs', {}, stripes), P.no, svg('path', { d: shape, fill: '#fff', stroke: '#9fb0c0', 'stroke-width': 1.5 }), P.front, P.back, P.heel, P.toe, text(0, -98, 'Nose'), text(g * 44, -98, 'Toes'), text(-g * 44, -98, 'Heels'), P.dot);
  const box = $('#pad'); box.className = live ? 'live' : ''; box.replaceChildren(pic, P.t1, P.t2, P.t3); if (live) { const put = (e) => { const r = pic.getBoundingClientRect(), k = 132 / r.width; S.x = Math.max(-1, Math.min(1, ((e.clientX - r.left) * k - 66) / PX)) * g; S.y = Math.max(-1, Math.min(1, -((e.clientY - r.top) * k - 112) / PY)); begin(); }; pic.onpointerdown = (e) => { pic.setPointerCapture(e.pointerId); put(e); }; pic.onpointermove = (e) => { if (e.buttons) put(e); }; }
}
const word = (p, t) => { if (p.textContent !== t) p.textContent = t; };
function showPad(f) {
  const tilt = Math.round(f.tilt * 57.3), x = S.mode === 'ride' ? S.x : Math.sign(f.tilt) * Math.max(0, (-20 + Math.sqrt(400 + 108 * Math.min(47, Math.abs(tilt)))) / 54), y = S.mode === 'ride' ? S.y : Math.max(-1, Math.min(1, f.fore)), d = f.fell ? f.fell : danger(f), w = pct(f) / 100, on = !f.air; P.dot.setAttribute('cx', (x * PX * P.g).toFixed(1)); P.dot.setAttribute('cy', (-y * PY).toFixed(1)); P.no.setAttribute('visibility', d ? 'visible' : 'hidden'); P.no.setAttribute('x', d * P.g > 0 ? 2 : -64); P.toe.setAttribute('opacity', on ? Math.max(.12, Math.min(1, tilt / 7)) : .12); P.heel.setAttribute('opacity', on ? Math.max(.12, Math.min(1, -tilt / 7)) : .12); P.front.setAttribute('opacity', (on ? .12 + .85 * w * w : .12).toFixed(2)); P.back.setAttribute('opacity', (on ? .12 + .85 * (1 - w) ** 2 : .12).toFixed(2));
  word(P.t1, f.air ? 'In the air' : f.fell ? `${f.fell > 0 ? 'Toe' : 'Heel'} edge caught` : Math.abs(tilt) < 3 ? 'Flat' : `${tilt > 0 ? 'Toe' : 'Heel'} edge ${Math.abs(tilt)}°`); P.t1.className = f.air || !f.fell && Math.abs(tilt) < 3 ? '' : (f.fell || tilt) > 0 ? 'toe' : 'heel'; word(P.t2, f.air || f.fell ? '–' : f.along < -.5 ? `Leading foot ${100 - pct(f)}%` : `Front foot ${pct(f)}%`); word(P.t3, `${Math.round(Math.hypot(f.vx, f.vz) * 3.6)} km/h`);
}

// ---- lessons
const transport = () => el('div', { className: 'play' }, btn('', () => { if (S.time >= S.b - .02) S.time = S.a; S.playing = !S.playing; }, { id: 'play' }), el('input', { type: 'range', id: 'time', min: 0, max: 1, step: .001, value: 0, aria: { label: 'Moment of the ride' }, oninput: (e) => { S.playing = false; S.time = S.a + e.target.value * (S.b - S.a); } }), btn(speedName(), (e) => { S.speed = { .5: .25, .25: 1, 1: .5 }[S.speed]; e.target.textContent = speedName(); }, { id: 'speed', title: 'Speed of the picture' })), speedName = () => ({ .25: '¼×', .5: '½×', 1: '1×' }[S.speed]);
const play = (run, a, b) => { Object.assign(S, { run, a, b, time: a, playing: true }); };
function openLesson(l, step = 0, way = 'good') {
  const fresh = S.lesson !== l || S.mode !== 'lesson' || S.way !== way; Object.assign(S, { mode: 'lesson', lesson: l, step, way }); title(l.name); drawList(); if (fresh) { S.home = l.view; const run = ridden(l, way); stage.setHill({ slope: l.slope, ground: l.ground, mirror: saved.goofy }); stage.setTrack(run.frames); drawPad(); view(S.view, true); }
  const run = ridden(l, way), good = way === 'good', s = l.steps[step], end = step === l.steps.length - 1, i = LESSONS.indexOf(l), next = LESSONS[i + 1], go = (n, w = 'good') => { const h = `${l.id}${w === 'wrong' ? '/mistake' : n ? `/${n + 1}` : ''}`; if (location.hash === `#${h}`) openLesson(l, n, w); else location.hash = h; }, [a, b] = good ? run.steps[step] : [0, run.length]; play(run, good ? Math.max(0, a - .25) : a, b); if (good && end && !saved.done[l.id]) { saved.done[l.id] = 1; keep(); drawList(); }
  card(el('p', { className: 'why', textContent: l.why }), el('div', { className: 'pick' }, el('div', { className: 'two', role: 'group', ariaLabel: 'Which run' }, btn('Good form', () => go(0), { aria: { pressed: good } }), btn('Usual mistake', () => go(0, 'wrong'), { aria: { pressed: !good, label: 'Usual mistake' }, data: { short: 'Mistake' } })), el('div', { className: 'steps' }, ...l.steps.map((x, n) => btn(String(n + 1), () => go(n), { aria: { pressed: good && n === step, label: `Step ${n + 1}: ${x.title}` } })), btn('All', () => { play(run, 0, run.length); }, { aria: { label: 'Play the whole run' } }))),
    good ? el('h3', { textContent: s.title }) : el('div', { className: 'bad' }, el('h3', { textContent: l.bad.title })), el('p', { textContent: good ? s.cue : l.bad.text }), good && el('p', { className: 'feel' }, el('b', { textContent: 'You feel: ' }), s.feel[0].toLowerCase() + s.feel.slice(1)),
    el('div', { className: 'foot' }, transport(), good ? (!end ? btn('Next step', () => go(step + 1), { className: 'main' }) : btn('See the mistake', () => go(0, 'wrong'), { className: 'main' })) : next ? btn('Next lesson', () => { location.hash = next.id; }, { className: 'main', title: next.name }) : btn('Ride it yourself', () => { location.hash = 'ride-link'; }, { className: 'main' })));
}

// ---- spot the mistake
function spot() {
  S.mode = 'spot'; S.lesson = null; title('Spot the mistake'); drawList(); const pool = LESSONS.filter((l) => l !== S.asked), l = S.asked = pool[Math.floor(Math.random() * pool.length)], others = LESSONS.filter((x) => x !== l).sort(() => Math.random() - .5).slice(0, 2), list = [l, ...others].sort(() => Math.random() - .5), run = ridden(l, 'wrong'); S.home = l.view; stage.setHill({ slope: l.slope, ground: l.ground, mirror: saved.goofy }); stage.setTrack(run.frames); drawPad(); view(S.view, true); play(run, 0, run.length); S.score ||= [0, 0];
  const out = el('div', { className: 'stack' }), box = el('div', { className: 'stack' }, ...list.map((x) => btn(x.bad.short, (e) => { S.score[1]++; const ok = x === l; if (ok) S.score[0]++; for (const [i, b] of [...box.children].entries()) { b.disabled = true; if (list[i] === l) b.className = 'right'; } if (!ok) e.target.className = 'miss'; out.replaceChildren(el('p', {}, el('b', { className: ok ? 'good' : 'oops', textContent: ok ? 'Yes. ' : 'Not quite. ' }), l.bad.text), el('div', { className: 'row' }, btn('Next one', spot, { className: 'main' }), btn(`Lesson: ${l.name}`, () => { location.hash = l.id; })), el('p', { className: 'why', textContent: `${S.score[0]} of ${S.score[1]} right` })); out.scrollIntoView({ block: 'nearest' }); })));
  card(el('h3', { textContent: 'What goes wrong here?' }), transport(), box, out);
}

// ---- your own ride
function openRide(g) {
  S.mode = 'ride'; S.lesson = null; S.goal = g; title(g.name); drawList(); drawPad(); S.home = [176, 24, 8]; stage.setHill({ slope: g.slope, mirror: saved.goofy }); view(S.view, true);
  const o = START[g.from]; [S.x, S.y] = o.start; S.ride = new Ride({ slope: g.slope, psi: o.psi, speed: o.speed }); S.ride.tilt = drive(S.x, S.y, S.ride).edge; S.frames = [S.ride.frame()]; S.drawn = 0; S.tally = new Tally(g.wide); S.over = null; S.going = false; S.rest = 0; S.count = 0; S.live = el('p', { className: 'good', id: 'live', textContent: 'Move the point to start.' });
  card(el('h3', { textContent: g.about }), S.live, el('div', { className: 'row' }, btn('Start again', () => openRide(g), { className: 'main', id: 'again' }), btn('Lesson for this', () => { location.hash = { free: 'leaf', stop: 'heelslip', link: 'link', slow: 'short', thin: 'carve' }[g.id]; })), el('p', { className: 'why', textContent: 'The black point is your weight. Move it to the toes or heels to tilt the board, to the nose or tail to load that foot. It stays where you leave it. Stripes mark the edge that would catch right now.' }), el('p', { className: 'why keys', textContent: 'Keys: left and right for the edges, up and down for the feet.' }));
}
const begin = () => { if (S.mode === 'ride') S.going = true; }, keys = new Set();
function rideOn(dt) {
  const k = 1.5 * dt, sx = (keys.has('ArrowRight') - keys.has('ArrowLeft')) * (saved.goofy ? -1 : 1), sy = keys.has('ArrowUp') - keys.has('ArrowDown'); if (sx || sy) begin(); S.x = Math.max(-1, Math.min(1, S.x + sx * k)); S.y = Math.max(-1, Math.min(1, S.y + sy * k)); const r = S.ride; if (!S.going) return;
  S.rest += Math.min(dt, .05); while (S.rest >= DT) { S.rest -= DT; if (r.fell && r.fallT > 2.2) break; r.step(drive(S.x, S.y, r)); if (++S.count % KEEP === 0) { const f = r.frame(); S.frames.push(f); if (!S.over) { S.tally.add(f); const [t, ok] = r.fell ? [why(f), false] : S.goal.tell(S.tally, f); word(S.live, t); if (ok !== null) { S.over = true; S.live.className = ok ? 'good' : 'oops'; if (ok) { saved.goals[S.goal.id] = 1; keep(); drawList(); } } } } }
  if (S.frames.length > 3100) { S.frames.splice(0, 900); S.drawn = 0; } stage.setTrack(S.frames, S.drawn); S.drawn = S.frames.length;
}

// ---- looking around
function view(v, cut) { if (v === 'lines') stage.lines = !stage.lines; else S.view = v; stage.eyes = S.view === 'eyes'; const H = S.home; if (S.view === 'best') stage.aim(H, cut); if (S.view === 'behind') stage.aim([180, 16, Math.max(5, H[2] * .85)], cut); if (S.view === 'above') stage.aim([180, 74, H[2] * 1.5], cut); document.querySelectorAll('#views button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === 'lines' ? stage.lines : b.dataset.view === S.view)); }
$('#views').onclick = (e) => { if (e.target.dataset.view) view(e.target.dataset.view); };
$('#open').onclick = () => { $('#menu').classList.add('open'); $('#shut').focus(); }; $('#shut').onclick = () => { $('#menu').classList.remove('open'); $('#open').focus(); }; $('#view').addEventListener('pointerdown', () => $('#menu').classList.remove('open'));
$('#stance').onclick = (e) => { if (e.target.dataset.goofy === undefined) return; saved.goofy = !!e.target.dataset.goofy; keep(); S.lesson = null; route(); };
addEventListener('keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey) return; if (e.key === 'Escape') $('#menu').classList.remove('open'); if (e.target.matches('input')) return; if (S.mode === 'ride' && e.key.startsWith('Arrow')) { e.preventDefault(); keys.add(e.key); } if (e.key === ' ' && !e.target.matches('button')) { e.preventDefault(); $('#play')?.click(); } }); addEventListener('keyup', (e) => keys.delete(e.key)); addEventListener('blur', () => keys.clear());
function route() { const [a, b] = location.hash.slice(1).split('/'); if (a === 'spot') return spot(); const g = a.startsWith('ride-') && GOALS.find((x) => x.id === a.slice(5)); if (g) return openRide(g); const l = lesson(a) || LESSONS[0]; return openLesson(l, Math.max(0, Math.min(l.steps.length - 1, (parseInt(b, 10) || 1) - 1)), b === 'mistake' ? 'wrong' : 'good'); }
addEventListener('hashchange', route);
const room = () => { if (!stage) return; const c = $('#card'), m = $('main'), sheet = c.offsetWidth > m.clientWidth * .7; stage.under = sheet ? c.offsetHeight : 0; stage.over = matchMedia('(max-width: 760px), (max-width: 1080px) and (max-height: 520px), (max-width: 1080px) and (orientation: portrait)').matches ? 104 : 0; stage.left = S.mode === 'ride' && stage.over ? 0 : $('#pad').offsetWidth * .9; m.style.setProperty('--card', `${c.offsetHeight}px`); };

function frame(t) {
  requestAnimationFrame(frame); const dt = Math.min(.1, (t - last) / 1000); last = t; if (document.hidden) return; slow = slow * .95 + (dt > .045 ? .05 : 0); if (slow > .8) stage.poor = true; let f;
  if (S.mode === 'ride') { rideOn(dt); f = S.frames.at(-1); stage.show(f, S.frames, f.t, S.frames.length); }
  else { if (S.playing) { S.time += dt * S.speed; if (S.time >= S.b) { S.time = S.b; S.playing = false; } } f = at(S.run, S.time); stage.show(f, S.run.frames, S.time); const p = $('#play'), i = $('#time'); if (p.dataset.on !== String(S.playing)) { p.dataset.on = S.playing; p.textContent = S.playing ? '❚❚' : '▶'; p.setAttribute('aria-label', S.playing ? 'Pause' : 'Play'); } if (S.playing || document.activeElement !== i) i.value = (S.time - S.a) / (S.b - S.a); }
  showPad(f); stage.draw(dt);
}
try {
  const get = (f, as) => fetch(`data/${f}`).then((r) => { if (!r.ok) throw new Error(`${f}: ${r.status}`); return r[as](); }), [body, bin, suit, suitBin] = await Promise.all([get('body.json', 'json'), get('body.bin', 'arrayBuffer'), get('suit.json', 'json'), get('suit.bin', 'arrayBuffer')]);
  stage = new Stage($('#view'), new Rig(body), { bin, suit, suitBin }); const seen = new ResizeObserver(room); seen.observe($('#card')); seen.observe($('#pad')); addEventListener('resize', room); window.__f = { S, stage, saved, rideOn }; route(); requestAnimationFrame((t) => { last = t; frame(t); $('#wait').classList.add('gone'); });
} catch (e) { console.error(e); $('#wait').textContent = /webgl/i.test(e.message) ? 'This needs WebGL, which is turned off here.' : 'The rider did not load. Check the connection and reload.'; }
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => { $('#offline').textContent = 'Stored on this device. It works on the lift without a connection.'; }).catch(() => { /* private window: still works online */ });
