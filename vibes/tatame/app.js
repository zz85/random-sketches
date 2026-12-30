import { Motion } from './motion.js';
import { Stage } from './stage.js';
import { GROUPS, LESSONS, ROUND, lesson } from './lessons.js';
import { StepClock, FlowClock, belt } from './clock.js';

const $ = (s) => document.querySelector(s), el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const store = { get: () => { try { return JSON.parse(localStorage.getItem('tatame')) || {}; } catch { return {}; } }, set: (v) => { try { localStorage.setItem('tatame', JSON.stringify(v)); } catch { /* private window */ } } };
const saved = { seen: {}, round: null, ...store.get() }, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const S = { lesson: null, step: 0, clock: null, playing: true, speed: 1, flow: false, round: null, eyes: false, voice: false }; let motion, stage, last = 0, slow = 0;

const done = (l) => (saved.seen[l.id]?.length || 0) >= l.steps.length;
const say = (t) => { if (!('speechSynthesis' in window)) return; speechSynthesis.cancel(); if (S.voice && t) { const u = new SpeechSynthesisUtterance(t); u.lang = 'en'; u.rate = .95; speechSynthesis.speak(u); } };

function drawBelt() {
  const b = belt(LESSONS.filter(done).length, LESSONS.length, saved.round, ROUND.stops.length), c = b.blue ? '#1f4fc4' : '#fffdf6';
  $('#belt').innerHTML = `<svg viewBox="0 0 240 26" aria-hidden="true"><rect x=".5" y="3.5" width="239" height="19" rx="2" fill="${c}" stroke="#b9b5a5"/><path d="M1 8.5h238M1 13h238M1 17.500h238" stroke="${b.blue ? '#1a43a6' : '#e6e2d3'}"/><rect x="168" y="3" width="56" height="20" fill="#15171c"/>${Array.from({ length: b.stripes }, (_, i) => `<rect x="${176 + i * 11}" y="3" width="5" height="20" fill="#fffdf6"/>`).join('')}</svg>`;
  $('#belt').append(el('p', { textContent: b.text })); $('#belt').setAttribute('aria-label', b.text);
}
function drawList() {
  const box = $('#list'); box.replaceChildren(); GROUPS.forEach((g, i) => { box.append(el('h2', { textContent: g })); for (const l of LESSONS.filter((x) => x.group === i)) { const b = el('button', { onclick: () => go(l.id) }, l.name, el('i', { textContent: done(l) ? 'done' : saved.seen[l.id]?.length ? `${saved.seen[l.id].length} of ${l.steps.length}` : '' })); b.setAttribute('aria-current', S.lesson === l); box.append(b); } });
  const r = el('button', { className: 'round', onclick: () => round() }, 'Roll one round', el('i', { textContent: saved.round === null ? 'what comes next?' : `best ${saved.round} of ${ROUND.stops.length}` })); r.setAttribute('aria-current', !!S.round); box.append(r); drawBelt();
}
const title = (a, b) => { $('#title b').textContent = a; $('#title span').textContent = b; document.title = `${a} · Tatame`; };
const press = (id, on) => $(id).setAttribute('aria-pressed', on);
function playing(on) { S.playing = on; $('#play').innerHTML = on ? '<svg viewBox="0 0 16 16"><path d="M3 2h4v12H3zM9 2h4v12H9z"/></svg>' : '<svg viewBox="0 0 16 16"><path d="M3 1.500l11 6.500-11 6.500z"/></svg>'; $('#play').setAttribute('aria-label', on ? 'Pause' : 'Play'); }

function go(id, step = 0, cut = true) { S.round = null; S.lesson = lesson(id) || LESSONS[0]; S.flow = false; $('#menu').classList.remove('open'); title(S.lesson.name, `${S.lesson.from} → ${S.lesson.to}`); show(step, cut); }
function show(i, cut) {
  const l = S.lesson, s = l.steps[i]; S.step = i; S.clock = S.flow ? new FlowClock(l.steps[0].at[0], l.steps.at(-1).at[1], l.steps.map((x) => x.at[1])) : new StepClock(...s.at); playing(true); stage.path(l.chain, S.flow ? null : s); face(s, cut);
  const seen = new Set(saved.seen[l.id] || []); if (!S.flow) seen.add(i); saved.seen[l.id] = [...seen]; store.set(saved); drawList(); write(); if (!S.flow) say(`${s.name}. ${s.say}`); history.replaceState(null, '', `#${l.id}/${i + 1}`);
}
const face = (s, cut) => { stage.touch(s.touch); stage.aim(s.look, cut); };
function write() {
  const l = S.lesson, s = l.steps[S.step], end = S.step === l.steps.length - 1; $('#steps').hidden = false; $('#steps').replaceChildren(...l.steps.map((x, i) => { const b = el('button', { textContent: x.name, title: x.name, className: saved.seen[l.id]?.includes(i) ? 'seen' : '', onclick: () => { S.flow = false; show(i); } }); b.setAttribute('aria-current', i === S.step); return b; }));
  $('#text').replaceChildren(el('h3', { textContent: s.name }), el('p', { textContent: s.say }), el('p', { className: 'not' }, el('b', { textContent: 'Not this: ' }), s.not)); if (S.step === 0 && !S.flow) $('#text').prepend(el('p', { textContent: l.why, style: 'color:var(--soft);font-size:15px;margin-bottom:6px' }));
  $('#bar').hidden = false; for (const x of ['#flow', '#speed', '#time', '#play', '#next']) $(x).hidden = false; press('#flow', S.flow); $('#next').textContent = end ? 'Next lesson' : 'Next';
}
function next() {
  if (S.round) return S.round.over ? round() : null; const l = S.lesson; if (S.step < l.steps.length - 1) { S.flow = false; return show(S.step + 1); }
  const n = LESSONS[LESSONS.indexOf(l) + 1]; if (n) go(n.id); else round();
}

// --- the round: the roll stops, you say what comes next
function round() {
  S.lesson = null; S.flow = false; S.round = { i: 0, right: 0, tried: false, over: false }; $('#menu').classList.remove('open'); title('One round', 'You are in blue. Say what comes next.'); stage.path(null); drawList(); history.replaceState(null, '', '#round'); ask(true);
}
function ask(cut) {
  const R = S.round, q = ROUND.stops[R.i]; R.tried = false; R.go = false; S.clock = new StepClock(q.at, q.at); playing(true); stage.touch([]); stage.aim(q.look, cut); $('#steps').hidden = true; $('#bar').hidden = true;
  const order = q.answers.map((_, i) => i); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  $('#text').replaceChildren(el('h3', { textContent: `${R.i + 1} of ${ROUND.stops.length}. ${q.ask}` }), el('div', { className: 'answers' }, ...order.map((i) => el('button', { onclick: (e) => answer(i, e.currentTarget) }, q.answers[i][0])))); say(q.ask);
}
function answer(i, b) {
  const R = S.round, q = ROUND.stops[R.i]; if (R.go || b.disabled) return; b.append(el('small', { textContent: q.answers[i][1] })); say(q.answers[i][1]); if (i) { b.className = 'wrong'; b.disabled = true; R.tried = true; return; }
  b.className = 'right'; if (!R.tried) R.right++; R.go = true; document.querySelectorAll('.answers button').forEach((x) => { x.disabled = true; }); S.clock = new FlowClock(q.at, q.to, [q.to], true);
}
function roundStep() {
  const R = S.round; if (!R.go || R.over || !S.clock.ended) return; R.i++; if (R.i < ROUND.stops.length) return ask();
  R.over = true; saved.round = Math.max(saved.round ?? 0, R.right); store.set(saved); drawList(); const n = ROUND.stops.length; S.clock = new StepClock(ROUND.last, ROUND.last);
  $('#text').replaceChildren(el('h3', { textContent: 'He taps. You let go.' }), el('p', { textContent: R.right === n ? `All ${n} right the first time. From underneath him to the finish, without a wrong turn.` : `${R.right} of ${n} right the first time. Go again, or look at the lesson you missed.` })); $('#bar').hidden = false; for (const x of ['#flow', '#speed', '#time', '#play']) $(x).hidden = true; $('#next').textContent = 'Roll again';
}

function frame(now) {
  const dt = Math.min(.1, (now - last) / 1000); last = now; requestAnimationFrame(frame); if (!S.clock || document.hidden) return; if (S.playing) S.clock.tick(dt * S.speed); const t = S.clock.t, chain = S.round ? ROUND.chain : S.lesson.chain;
  if (S.flow && S.lesson) { const i = Math.max(0, S.lesson.steps.findIndex((s) => t < s.at[1] - 1e-3 || s === S.lesson.steps.at(-1))); if (i !== S.step) { S.step = i; face(S.lesson.steps[i]); write(); } }
  if (S.round) roundStep(); if (document.activeElement !== $('#time') || S.playing) $('#time').value = S.clock.part; motion.sample(chain, t, still ? 0 : .012 * Math.sin(now / 1000 * 1.9)); stage.draw(dt, now / 1000, { eyes: S.eyes });
  if (dt > .034 && dt < .1 && !document.hidden) { if (stage.isNice && ++slow > 45) stage.nice(false); } else slow = Math.max(0, slow - 1);
}

$('#open').onclick = () => { $('#menu').classList.add('open'); $('#shut').focus(); }; $('#shut').onclick = () => { $('#menu').classList.remove('open'); $('#open').focus(); }; $('#next').onclick = next; $('#play').onclick = () => playing(!S.playing);
$('#time').oninput = (e) => { playing(false); S.clock.seek(+e.target.value); }; $('#speed').onclick = () => { S.speed = { 1: .5, .5: .25, .25: 1 }[S.speed]; $('#speed').textContent = { 1: '1×', .5: '½×', .25: '¼×' }[S.speed]; };
$('#flow').onclick = () => { S.flow = !S.flow; show(S.flow ? 0 : S.step); };
$('#views').onclick = (e) => {
  const b = e.target.closest('button'); if (!b) return; const on = b.getAttribute('aria-pressed') !== 'true', v = b.dataset.view; b.setAttribute('aria-pressed', on);
  if (v === 'eyes') { S.eyes = on; stage.first = true; } if (v === 'ghost') stage.ghost(on); if (v === 'mirror') { stage.mirror(on); const s = S.round ? ROUND.stops[Math.min(S.round.i, ROUND.stops.length - 1)] : S.lesson.steps[S.step]; stage.aim(s.look, true); } if (v === 'voice') { S.voice = on; const s = S.lesson?.steps[S.step]; say(on && s ? `${s.name}. ${s.say}` : ''); }
};
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return; if (e.key === 'Escape') return $('#menu').classList.remove('open'); if (e.target.matches('input')) return; if (e.key === ' ' && !e.target.matches('button')) { e.preventDefault(); if (S.lesson) playing(!S.playing); }
  if (S.lesson && e.key === 'ArrowRight') next(); if (S.lesson && e.key === 'ArrowLeft' && S.step > 0) { S.flow = false; show(S.step - 1); }
});
const route = () => { const [id, n] = location.hash.slice(1).split('/'); if (id === 'round') return round(); const l = lesson(id) || LESSONS.find((x) => !done(x)) || LESSONS[0]; go(l.id, Math.max(0, Math.min(l.steps.length - 1, (parseInt(n, 10) || 1) - 1))); };
addEventListener('hashchange', route); const room = () => { const c = $('#card'); if (stage) stage.under = getComputedStyle(c).position === 'absolute' ? c.offsetHeight + 20 : 0; };

try { motion = await Motion.load(); stage = new Stage($('#view'), motion); new ResizeObserver(room).observe($('#card')); addEventListener('resize', room); route(); room(); requestAnimationFrame((t) => { last = t; frame(t); $('#wait').classList.add('gone'); }); window.__t = { S, stage, motion, saved }; } catch (e) { console.error(e); $('#wait').textContent = /webgl/i.test(e.message) ? 'This needs WebGL, which is turned off here.' : 'The athletes did not load. Check the connection and reload.'; }

// Everything is stored on the first visit; after that it opens without a connection.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => { $('#offline').textContent = 'Stored on this device. It works without a connection.'; }).catch(() => { /* a private window, or no room: it still works online */ });
