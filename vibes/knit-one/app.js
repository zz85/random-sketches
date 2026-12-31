// The page: lessons, doing it yourself, the free swatch, the mistakes and the scarf.
import { Stage, rgb } from './stage.js';
import { frame, turning, knotting, start, done, left, isBack, STEPS } from './motion.js';
import { fromChart, mistake } from './fabric.js';
import { LESSONS, PATTERNS, MISTAKES, plan, words, scarf } from './lessons.js';

const $ = (q) => document.querySelector(q), KEY = 'knit-one', WOOLS = [['#c8235a', '#f2b632'], ['#0f7f86', '#f58f6c'], ['#3b4aa8', '#efe6d2']];
const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
const P = { done: {}, wool: 0, two: true, lefty: false, voice: false, slow: false, swatch: null, scarf: { width: 20, length: 120, stitches: 16, rows: 30, count: 0 }, ...saved };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch { /* private window: nothing is kept */ } };
const stage = new Stage($('#view')), S = { mode: '', t: 0, playing: false, dirty: true };
const say = (s) => s.replace(/\{(left|right)\}/g, (_, w) => (P.lefty ? { left: 'right', right: 'left' }[w] : w));
const ICON = { play: '<svg viewBox="0 0 18 18"><path d="M4 2l12 7-12 7z"/></svg>', stop: '<svg viewBox="0 0 18 18"><path d="M3 2h4v14H3zM11 2h4v14h-4z"/></svg>' };
const V = '<svg viewBox="0 0 22 18" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round"><path d="M4 3l6 12M18 3l-6 12"/></svg>';

// ---- the picture
const VIEWS = { front: [.08, .13], top: [.05, 1.05], side: [.95, .2], back: [Math.PI, .13] };
const BOX = { close: { x: .35, y: -.65, w: 6.6, h: 4.9 }, knot: { x: 0, y: .1, w: 7, h: 5.4 }, wide: { x: -2, y: -2.4, w: 11, h: 8.6 }, turn: { x: .5, y: -1.4, w: 14, h: 7.6 }, cast: { x: 0, y: -.8, w: 6.6, h: 4.9 } };
function look(box = S.box, view = S.view || 'front', jump) { S.box = box; S.view = view; const [az, el] = VIEWS[view], b = typeof box === 'string' ? BOX[box] : box; stage.fit({ ...b, x: P.lefty ? -b.x : b.x, az: P.lefty ? -az : az, el }, jump); document.querySelectorAll('#views button').forEach((q) => q.setAttribute('aria-pressed', q.dataset.view === view)); }
/** Shows a movement at time t. */
function pose(work, what, t) { Object.assign(S, { work, what, t, dirty: true }); }
function paint() {
  const { work, what, t } = S; if (!work && what !== 's') return; const f = S.f = what === 's' ? knotting(t) : what === 'turn' ? turning(work, t) : frame(work, what || null, t), [A, B] = WOOLS[P.wool].map(rgb), c = (row) => (P.two && row % 2 ? B : A);
  stage.group.position.y = f.up || 0; const fade = what === 'c' ? Math.min(1, Math.max(0, (t - .93) / .07)) : 0, mix = c(1).map((v, i) => v + (c(0)[i] - v) * fade);
  stage.show(f, (l) => (l.live && what === 'c' ? mix : what === 's' ? A : c(l.row)), { spin: f.spin || 0, mirror: P.lefty });
}
function size() {
  const m = $('main').getBoundingClientRect(), c = $('#card').getBoundingClientRect(), phone = innerWidth <= 900, flat = phone && innerHeight <= 500 && innerWidth > innerHeight, top = flat ? 50 : phone ? 112 : 76;
  stage.size(m.width, m.height, flat ? { r: c.width, t: top, b: 54 } : { t: top, b: Math.max(0, m.bottom - c.top + (phone ? 4 : 14)) }); if (S.box) look(S.box, S.view, true);
}

// ---- moving on
let last = 0;
function tick(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now; S.play?.(dt); if (S.dirty) { S.dirty = false; paint(); } guide(); stage.draw(dt); requestAnimationFrame(tick);
}
const DUR = { s: 9, c: 9, k: 9, p: 9, b: 7, turn: 3.2 };

// ---- the list
function list() {
  const item = (id, name, does, ok) => `<button data-go="${id}" aria-current="${S.mode === id}">${name}<span>${does}</span>${ok ? `<i title="Done">${V}</i>` : ''}</button>`;
  $('#list').innerHTML = `<h3>Learn</h3>${LESSONS.map((l) => item(l.id, l.name, l.does, P.done[l.id])).join('')}<h3>Practise</h3>${item('swatch', 'Your swatch', 'Knit and purl what you like')}${item('mistakes', 'Find the mistake', 'And how to put it right', P.done.mistakes)}<h3>For real</h3>${item('scarf', 'Your first scarf', 'How many stitches, and a row counter')}`;
}
function go(id) { if (location.hash.slice(1) !== id) location.hash = id; else open(id); }
function open(id) {
  const l = LESSONS.find((x) => x.id === id); if (!l && !['swatch', 'mistakes', 'scarf'].includes(id)) return open('slip');
  Object.assign(S, { mode: id, play: null, seg: null, view: 'front', pick: null, mark: null, step: 0 }); document.body.classList.remove('menu'); $('#grip').hidden = true; $('#view').classList.remove('pick'); window.speechSynthesis?.cancel(); list();
  const names = { swatch: ['Your swatch', ''], mistakes: ['Find the mistake', 'One stitch went wrong. Tap it.'], scarf: ['Your first scarf', 'Garter stitch: knit every row'] }; $('#name').textContent = l ? l.name : names[id][0]; $('#does').textContent = l ? l.does : names[id][1];
  if (l) step(l, 0, true); else ({ swatch, mistakes, scarf: counter })[id]();
}
const card = (html) => { const c = $('#card'), h = c.offsetHeight; c.innerHTML = html; if (c.offsetHeight !== h) size(); };
const on = (q, fn) => $(`#card ${q}`)?.addEventListener('click', fn);

// ---- lessons
function step(l, i, fresh) {
  const s = l.steps[i], parts = l.what && STEPS[l.what], names = l.steps.map((x, k) => x.name || parts[k][0]), lastOne = i === l.steps.length - 1; S.step = i; S.seg = null; $('#grip').hidden = true;
  const sc = l.fabric ? { work: () => start(fromChart(8, Array.from({ length: 8 }, (_, r) => s.chart[r % s.chart.length]))), wide: true } : s.scene || { what: l.what, work: l.work, from: i ? parts[i - 1][1] : 0, to: parts[i][1] }, from = sc.from || 0, to = sc.to ?? 1, work = sc.work?.();
  const moves = !!sc.what, box = sc.what === 's' ? 'knot' : sc.what === 'turn' ? 'turn' : sc.wide ? { x: -(work.rows.at(-1).length - 1) / 2, y: -2.8, w: 10.5, h: 8.6 } : l.what === 'c' ? 'cast' : 'close';
  card(`<div class="tabs" role="tablist">${names.map((n, k) => `<button role="tab" data-step="${k}" aria-current="${k === i}">${n}</button>`).join('')}</div><div class="say"><p>${say(s.text)}</p>${s.not ? `<p class="not"><b>Watch out:</b> ${say(s.not)}</p>` : ''}</div>
    <div class="row">${moves ? `<button class="icon" id="play" aria-label="Pause">${ICON.stop}</button><input type="range" id="bar" min="0" max="1000" aria-label="Position in this step"><button id="slow" aria-pressed="${P.slow}">Slow</button>` : '<span class="fill"></span>'}${l.practise ? `<button id="self" ${lastOne ? 'class="go"' : ''}>Do it yourself</button>` : ''}<button id="next" ${lastOne && l.practise ? '' : 'class="go"'}>${lastOne ? 'Next lesson' : 'Next'}</button></div>`);
  if (lastOne && !l.practise && !P.done[l.id]) { P.done[l.id] = 1; save(); list(); }
  let hold = .5, t = from; pose(work, sc.what, t); look(box, fresh ? 'front' : S.view, fresh && !S.box);
  const set = (v) => { t = v; pose(work, sc.what, t); const b = $('#bar'); if (b) b.value = 1000 * (t - from) / (to - from); }, play = (yes) => { S.playing = yes; const b = $('#play'); if (b) { b.innerHTML = yes ? ICON.stop : ICON.play; b.setAttribute('aria-label', yes ? 'Pause' : 'Play'); } };
  if (moves) { play(!matchMedia('(prefers-reduced-motion: reduce)').matches); if (!S.playing) set(to); }
  S.play = !moves ? null : (dt) => { if (!S.playing) return; if (hold > 0) { hold -= dt; if (hold <= 0 && t >= to) set(from), hold = .4; return; } const v = Math.min(to, t + dt / DUR[sc.what] * (P.slow ? .45 : 1)); set(v); if (v >= to) hold = 1.1; };
  document.querySelectorAll('#card [data-step]').forEach((b) => b.addEventListener('click', () => step(l, +b.dataset.step))); on('#play', () => { if (!S.playing && t >= to) { set(from); hold = .2; } play(!S.playing); }); on('#slow', () => { P.slow = !P.slow; save(); $('#slow').setAttribute('aria-pressed', P.slow); });
  $('#bar')?.addEventListener('input', (e) => { play(false); set(from + (to - from) * e.target.value / 1000); }); on('#self', () => practise(l));
  on('#next', () => { if (!lastOne) return step(l, i + 1); const k = LESSONS.indexOf(l) + 1; go(LESSONS[k]?.id || 'swatch'); }); speak(say(s.text)); S.set = set; S.hold = () => play(false);
}
function speak(text) { const q = window.speechSynthesis; if (!q) return; q.cancel(); if (P.voice) { const u = new SpeechSynthesisUtterance(text); u.lang = 'en'; u.rate = .95; q.speak(u); } }

// ---- doing it yourself: drag the needle, or the yarn, along its way
const HINT = { k: ['Push the {right} tip through the loop, to the back.', 'Now the yarn: round the {right} tip.', 'Draw the {right} needle back and bring the new loop to the front.', 'Slide the old loop off.'], p: ['Yarn in front. Push the {right} tip through the loop, in front of the {left} needle.', 'The yarn goes over the tip, down behind it and back to the front.', 'Push the new loop through, to the back.', 'Slide the old loop off.'], c: ['Push the {right} tip through the last loop.', 'The yarn goes round the {right} tip.', 'Bring the new loop out to the front.', 'Carry it over to the {left} needle.'], b: ['Put the {left} tip into the first of the two stitches.', 'Lift it over the second stitch and the tip.', 'Let it go.'] };
function practise(l) {
  const { work: make, count, pair } = l.practise; let n = 0, work = make(), what = pair ? 'k' : l.what, seg = 0; S.play = null; look(l.what === 'c' ? 'cast' : 'close');
  const next = () => {
    if (seg === STEPS[what].length) { work = done(work, what); seg = 0; if (pair) { if (what === 'b') n++; what = what === 'b' ? 'k' : 'b'; } else n++; }
    if (n === count) { P.done[l.id] = 1; save(); list(); S.seg = null; $('#grip').hidden = true; pose(work, null, 0); const k = LESSONS[LESSONS.indexOf(l) + 1]; card(`<div class="say"><h3>${count} stitches, all yours</h3><p>Now take real needles and do the same ${count === 5 ? 'five' : 'four'}. Slow and loose is right. When you lose the thread, this is where you left it.</p></div><div class="row"><span class="fill"></span><button id="again">Once more</button><button id="next" class="go">${k ? k.name : 'Your swatch'}</button></div>`); on('#again', () => practise(l)); on('#next', () => go(k?.id || 'swatch')); return; }
    const S1 = STEPS[what], from = seg ? S1[seg - 1][1] : 0, to = S1[seg][1], hint = say(HINT[what][seg]); segment(work, what, from, to, seg === 1 && what !== 'b' ? 'hand' : what === 'b' ? 'LN' : 'RN', () => { seg++; next(); });
    card(`<div class="tabs" aria-hidden="true">${S1.map((x, k) => `<button tabindex="-1" aria-current="${k === seg}">${x[0]}</button>`).join('')}</div><div class="say"><p>${hint}</p></div><div class="row"><span class="dots" aria-label="${n} of ${count} stitches">${Array.from({ length: count }, (_, k) => `<i class="${k < n ? 'done' : k === n ? 'now' : ''}"></i>`).join('')}</span><span class="fill"></span><button id="show">Show me</button><button id="back">Back to the steps</button></div>`);
    on('#show', () => { S.auto = true; }); on('#back', () => { S.seg = null; $('#grip').hidden = true; step(l, 0); }); if (!seg) speak(hint);
  };
  S.auto = false; next();
}
function segment(work, what, from, to, who, end) {
  const N = 40, way = Array.from({ length: N + 1 }, (_, i) => { const f = frame(work, what, from + (to - from) * i / N, { rounds: 1 }); return who === 'hand' ? f.hand : f[who].tip; });
  S.seg = { way, i: 0, N, from, to, at: (v) => { const g = S.seg; g.i = Math.max(0, Math.min(N, v)); pose(work, what, from + (to - from) * g.i / N); if (g.i >= N - .6) { S.auto = false; S.drag = false; end(); } } }; pose(work, what, from); $('#grip').hidden = false; S.play = (dt) => { if (S.auto && S.seg) S.seg.at(S.seg.i + dt * N / 2.2); };
}
const grip = $('#grip');
function guide() {
  const g = S.seg, svg = $('#guide'), m = S.mark; svg.classList.toggle('off', !g && !m); if (!g) { grip.hidden = true; $('#trail').setAttribute('d', ''); $('#gone').setAttribute('d', ''); if (m && S.f) { const c = S.f.cells.find((q) => q.r === m[0] && q.j === m[1]); if (c) { const [x, y] = stage.screen(c.p), a = $('#goal'); a.setAttribute('cx', x); a.setAttribute('cy', y); a.setAttribute('r', 46); } } return; }
  const q = g.way.map((p) => stage.screen(p)), d = (a) => (a.length > 1 ? 'M' + a.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L') : ''), k = Math.floor(g.i), e = q.at(-1), a = q[k], b = q[Math.min(g.N, k + 1)], h = g.i - k; g.px = q;
  $('#trail').setAttribute('d', d(q.slice(k))); $('#gone').setAttribute('d', d(q.slice(0, k + 1))); const o = $('#goal'); o.setAttribute('cx', e[0]); o.setAttribute('cy', e[1]); o.setAttribute('r', 9); grip.style.left = `${a[0] + (b[0] - a[0]) * h}px`; grip.style.top = `${a[1] + (b[1] - a[1]) * h}px`;
}
grip.addEventListener('pointerdown', (e) => { S.drag = true; S.auto = false; grip.setPointerCapture(e.pointerId); e.preventDefault(); grip.focus({ preventScroll: true }); });
grip.addEventListener('pointermove', (e) => {
  const g = S.seg; if (!S.drag || !g?.px) return; const m = $('main').getBoundingClientRect(), x = e.clientX - m.left, y = e.clientY - m.top; let best = g.i, d = Infinity; // only a little ahead, so that the way round the needle is not cut short
  for (let i = Math.max(0, Math.floor(g.i) - 5); i <= Math.min(g.N, g.i + 6); i++) { const l = Math.hypot(g.px[i][0] - x, g.px[i][1] - y) - (i - g.i) * .8; if (l < d) { d = l; best = i; } } if (d < 90) g.at(g.i + (best - g.i) * .6 + (best > g.i ? .15 : 0));
});
for (const n of ['pointerup', 'pointercancel']) grip.addEventListener(n, () => { S.drag = false; });
addEventListener('keydown', (e) => { if (e.target.matches('input, select')) return; if (S.seg && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { S.seg.at(S.seg.i + (e.key === 'ArrowRight' ? 1.5 : -1.5)); e.preventDefault(); } else if (e.key === ' ' && $('#play') && !e.target.matches('button')) { $('#play').click(); e.preventDefault(); } else if (S.mode === 'swatch' && /^[kp]$/i.test(e.key) && !e.metaKey && !e.ctrlKey) S.key?.(e.key.toLowerCase()); else if (e.key === 'Escape') document.body.classList.remove('menu'); });

// ---- the swatch
const ROWS = 16;
function swatch() {
  const fresh = () => ({ work: start(fromChart(8, [])), pattern: P.swatch?.pattern || 'stock' }), W = P.swatch?.work?.rows?.[0]?.length === 8 && PATTERNS[P.swatch.pattern] ? P.swatch : (P.swatch = fresh()); let queue = [], cur = null, t = 0, undo = [];
  const want = () => { const c = PATTERNS[W.pattern].chart; return c ? plan(c, W.work.rows.length) : null; }, full = () => W.work.rows.length > ROWS;
  const box = () => ({ x: -.3, y: -1.9, w: 8.6, h: 7 }), idle = () => pose(W.work, null, 0);
  const render = () => {
    const r = W.work.rows.length, n = W.work.now.length, p = want(), end = left(W.work) === 0, side = isBack(W.work) ? 'wrong side' : 'right side'; $('#does').textContent = full() ? '' : `Row ${r}, ${side}`;
    const got = W.work.now.map((l) => (l.s === 1 ? 'k' : 'p')), off = p && got.findIndex((c, i) => c !== p[i]), odd = p && off >= 0;
    const text = full() ? 'That is a fine swatch. Real ones are for measuring: count the stitches in 10 cm and you know how wide your scarf will be.' : end ? 'The row is done. Turn the work.' : odd ? `Stitch ${off + 1} is a ${got[off] === 'k' ? 'knit' : 'purl'}, the pattern has a ${p[off] === 'k' ? 'knit' : 'purl'} there. Undo, or keep it and see what it looks like.` : p ? `${words(p)}.` : 'Mix knit and purl as you like and watch what the fabric does.';
    card(`<div class="row" style="margin-top:0"><label>Pattern <select id="pat">${Object.entries(PATTERNS).map(([k, v]) => `<option value="${k}" ${k === W.pattern ? 'selected' : ''}>${v.name}</option>`).join('')}</select></label><span class="fill"></span><span class="dots" aria-label="${n} of 8 stitches">${Array.from({ length: 8 }, (_, i) => `<i class="${i < n ? (p && got[i] !== p[i] ? 'odd' : 'done') : i === n && !full() ? 'now' : ''}">${i < n ? got[i] : p && !full() ? p[i] : ''}</i>`).join('')}</span></div>
      <p style="margin-top:10px;min-height:50px">${text}</p><div class="row">${full() ? '' : end ? '<button id="turn" class="go">Turn</button>' : `<button data-k="k" ${p?.[n] === 'k' ? 'class="go"' : ''}>Knit</button><button data-k="p" ${p?.[n] === 'p' ? 'class="go"' : ''}>Purl</button>${p ? '<button id="rest">Finish the row</button>' : ''}`}<span class="fill"></span><button id="undo" ${undo.length ? '' : 'disabled'}>Undo</button><button id="new">New swatch</button></div>`);
    $('#pat').addEventListener('change', (e) => { W.pattern = e.target.value; save(); render(); }); document.querySelectorAll('#card [data-k]').forEach((b) => b.addEventListener('click', () => push(b.dataset.k))); on('#turn', () => push('turn')); on('#rest', () => push(...want().slice(W.work.now.length), 'turn')); on('#undo', () => { if (cur) return; queue = []; W.work = undo.pop(); save(); idle(); render(); });
    on('#new', () => { const pattern = W.pattern; undo.push(W.work); Object.assign(W, { work: start(fromChart(8, [])), pattern }); queue = []; cur = null; save(); idle(); render(); });
  };
  const push = (...m) => { if (full() || queue.length > 12) return; queue.push(...m); };
  S.key = (k) => { if (left(W.work) - queue.length - (cur ? 1 : 0) > 0) push(k); };
  S.play = (dt) => {
    if (!cur) { if (!queue.length) return; cur = queue.shift(); if (cur !== 'turn' && left(W.work) === 0) { cur = null; return; } t = 0; }
    t += dt / (cur === 'turn' ? 1.3 : queue.length ? .55 : 1.5); if (t < 1) return pose(W.work, cur, t); undo.push(W.work); if (undo.length > 200) undo.shift(); W.work = done(W.work, cur); cur = null; save(); idle(); render();
  };
  idle(); render(); look(box(), 'front', !S.box);
}

// ---- find the mistake
function mistakes(prev) {
  const kinds = Object.keys(MISTAKES), seen = S.round ||= [], open_ = kinds.filter((k) => !seen.includes(k)), pool = (open_.length ? open_ : kinds).filter((k) => k !== prev), kind = pool[Math.floor(Math.random() * pool.length)], q = 3 + Math.floor(Math.random() * 3), m = 2 + Math.floor(Math.random() * 4), work = start(mistake(kind, 8, 8, q, m)), M = MISTAKES[kind]; let tries = 0;
  S.mark = null; S.right = [kind, q, m]; pose(work, null, 0); look({ x: -3.4, y: -2.9, w: 10.5, h: 8.4 }, 'front', !S.box); $('#view').classList.add('pick');
  const show = (hit) => { S.pick = null; $('#view').classList.remove('pick'); S.mark = [q, m]; if (!seen.includes(kind)) seen.push(kind); if (seen.length === kinds.length) { P.done.mistakes = 1; save(); list(); } card(`<h3>${hit ? '' : 'Here: '}${M.name}</h3><p>${M.saw} ${M.why}</p><p style="margin-top:6px"><b>To put it right:</b> ${say(M.fix)}</p><div class="row"><span class="fill"></span><button id="next" class="go">Another one</button></div>`); on('#next', () => mistakes(kind)); };
  const ask = (text) => { card(`<p>${text}</p><div class="row"><span class="fill"></span><button id="tell">Show me</button></div>`); on('#tell', () => show(false)); };
  S.pick = (x, y) => { let best, d = Infinity; for (const c of S.f.cells) { const [a, b] = stage.screen(c.p), l = Math.hypot(a - x, b - y); if (l < d) { d = l; best = c; } } if (d > 70) return; const ok = Math.abs(best.j - m) <= 1 && (kind === 'drop' ? best.r >= q - 1 : Math.abs(best.r - q) <= 1); if (ok) return show(true); tries++; ask(tries === 1 ? 'That stitch is fine. Follow one column of Vs from the bottom up, then the next.' : `Not there. ${tries === 2 ? 'Look for this:' : 'Once more:'} ${M.saw.toLowerCase()}`); };
  ask('Every stitch should be a V, in straight columns. One is not. Tap it.');
}
let down = null; $('#view').addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; }); $('#view').addEventListener('pointerup', (e) => { if (S.pick && down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 8) { const m = $('main').getBoundingClientRect(); S.pick(e.clientX - m.left, e.clientY - m.top); } down = null; });

// ---- the scarf
let lock = null;
async function awake(yes) { try { if (yes && !lock) { lock = await navigator.wakeLock?.request('screen'); lock?.addEventListener('release', () => { lock = null; }); } else if (!yes) await lock?.release(); } catch { /* not allowed: the screen may go dark */ } }
function counter() {
  const C = P.scarf; let edit = !C.count; look({ x: -3.5, y: -2.6, w: 11, h: 8.6 }, 'front', !S.box);
  const show = () => { const r = Math.min(C.count, 12); pose(start(fromChart(8, Array.from({ length: r }, (_, i) => (i % 2 ? 'p' : 'k').repeat(8)))), null, 0); };
  const render = () => {
    const { cast, rows } = scarf(C), left_ = Math.max(0, rows - C.count); show();
    if (edit) {
      card(`<p>Take medium yarn and the needles its label names, about 5 to 6 mm. The label also says how many stitches and rows make 10 cm; your own swatch says it better.</p><div class="fields" style="margin-top:12px">${[['width', 'Width', 'cm', 5, 60], ['length', 'Length', 'cm', 20, 250], ['stitches', 'Stitches in 10 cm', '', 6, 40], ['rows', 'Rows in 10 cm', '', 8, 80]].map(([k, n, u, a, b]) => `<label>${n} <input type="number" inputmode="numeric" data-f="${k}" min="${a}" max="${b}" value="${C[k]}"> ${u}</label>`).join('')}</div><div class="row"><p class="fill" id="sum"></p><button id="ok" class="go">${C.count ? 'Back to counting' : 'Start counting'}</button></div>`);
      const sum = () => { const s = scarf(C); $('#sum').innerHTML = `Cast on <b>${s.cast}</b> stitches and knit <b>${s.rows}</b> rows.`; }; sum(); document.querySelectorAll('[data-f]').forEach((i) => i.addEventListener('input', () => { const v = +i.value; if (v >= +i.min && v <= +i.max) { C[i.dataset.f] = v; save(); sum(); } })); on('#ok', () => { edit = false; awake(true); render(); }); return;
    }
    const tip = !left_ ? 'Long enough. Bind off loosely, cut the yarn and pull the end through the last loop. Then weave in both ends.' : C.count === 0 ? `Cast on ${cast} stitches. Knit the first row, then tap.` : C.count % 10 === 0 ? `Count your stitches: ${cast}?` : `${Math.ceil(C.count / 2)} ridge${C.count > 2 ? 's' : ''}, ${left_} rows to go.`;
    card(`<div class="count"><div><span class="big">${C.count}</span> of ${rows} rows</div><span class="fill"></span><button id="more" class="go">Row done</button></div><progress max="${rows}" value="${C.count}" aria-label="Rows done"></progress><p style="margin-top:10px">${tip}</p><div class="row"><button id="less" ${C.count ? '' : 'disabled'}>One back</button><span class="fill"></span><button id="edit">Change the size</button><button id="zero" ${C.count ? '' : 'disabled'}>Start again</button></div>`);
    on('#more', () => { C.count++; save(); awake(true); render(); $('#more').focus(); }); on('#less', () => { C.count--; save(); render(); }); on('#edit', () => { edit = true; render(); });
    on('#zero', (e) => { const b = e.currentTarget; if (b.dataset.sure) { C.count = 0; save(); render(); } else { b.dataset.sure = 1; b.textContent = `Forget ${C.count} rows?`; } });
  };
  render(); if (!edit) awake(true);
}

// ---- settings
$('#wools').innerHTML = WOOLS.map(([a, b], i) => `<button data-w="${i}" aria-label="Yarn colours ${i + 1}" style="background:linear-gradient(115deg, ${a} 50%, ${b} 50%)"></button>`).join('');
const settings = () => { document.querySelectorAll('#wools button').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.w === P.wool)); for (const k of ['two', 'lefty', 'voice']) $(`#${k}`).checked = P[k]; };
$('#wools').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { P.wool = +b.dataset.w; save(); settings(); S.dirty = true; } });
$('#two').addEventListener('change', (e) => { P.two = e.target.checked; save(); S.dirty = true; }); $('#voice').addEventListener('change', (e) => { P.voice = e.target.checked; save(); if (P.voice) { const p = $('#card p'); if (p) speak(p.textContent); } else window.speechSynthesis?.cancel(); });
$('#lefty').addEventListener('change', (e) => { P.lefty = e.target.checked; save(); S.box = null; open(S.mode); });
$('#list').addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); }); $('#open').addEventListener('click', () => { document.body.classList.add('menu'); $('#shut').focus(); }); $('#shut').addEventListener('click', () => { document.body.classList.remove('menu'); $('#open').focus(); });
$('#views').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) look(S.box, b.dataset.view); }); addEventListener('hashchange', () => open(location.hash.slice(1))); addEventListener('resize', size); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.mode === 'scarf') awake(true); });

settings(); size(); open(location.hash.slice(1) || LESSONS.find((l) => !P.done[l.id])?.id || 'swatch'); requestAnimationFrame((t) => { last = t; tick(t); $('#wait').hidden = true; }); window.__k = { S, P, stage, pose, size };
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => { $('#offline').textContent = 'Stored on this device: works without a connection.'; }).catch(() => { /* works online only */ });
