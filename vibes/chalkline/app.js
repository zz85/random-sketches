import { Rig } from './rig.js';
import { Stage } from './stage.js';
import { Player } from './player.js';
import { MOVES, move } from './moves.js';
import { ROUTES, route as routeOf } from './routes.js';
import { KINDS } from './holds.js';
import { prepare, judge, describe, strain } from './plan.js';

const $ = (s) => document.querySelector(s), el = (tag, props = {}, ...kids) => { const { data, aria, ...p } = props, e = Object.assign(document.createElement(tag), p); for (const k in aria) e.setAttribute(`aria-${k}`, aria[k]); Object.assign(e.dataset, data); e.append(...kids.filter((k) => k !== null && k !== undefined && k !== false)); return e; };
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(`chalkline-${k}`)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(`chalkline-${k}`, JSON.stringify(v)); return true; } catch { return false; } } };
const saved = { height: 175, seen: {}, top: {}, ...store.get('you', {}) }, keep = () => store.set('you', saved), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const LIMB = ['Left hand', 'Right hand', 'Left foot', 'Right foot'], SIDE = ['l', 'r', 'l', 'r'];
const S = { mode: null, item: null, player: null, time: 0, stop: null, playing: false, speed: 1, view: 'back', forces: true }; let stage, rig, last = 0, slow = 0, turnNo = 0;

// ---- the solver runs next to the page: one worker for quick things, one for the long search
const jobs = new Map(); let jobId = 0; const W = [0, 1].map(() => { const w = new Worker('worker.js', { type: 'module' }); w.onmessage = ({ data }) => { const j = jobs.get(data.id); if (!j) return; if (data.tell) return j.tell?.(data.tell, data.looked); jobs.delete(data.id); data.error ? j.no(new Error(data.error)) : j.yes(data.out); }; w.onerror = (e) => { for (const j of jobs.values()) j.no(new Error(e.message || 'The solver did not load')); jobs.clear(); }; return w; });
const run = (type, route, more = {}, tell) => new Promise((yes, no) => { const id = ++jobId; jobs.set(id, { yes, no, tell }); W[type === 'search' ? 1 : 0].postMessage({ id, type, route, ...more }); });
const cache = new Map(), once = (key, make) => { if (!cache.has(key)) cache.set(key, make().catch((e) => { cache.delete(key); throw e; })); return cache.get(key); };
/** The body is always 1.77 m in the solver; for other people the wall is made smaller or larger. */
const scaled = (r) => { const k = saved.height / 177; return { id: r.id, angle: r.angle, start: r.start, top: r.top, holds: r.holds.map((h) => ({ ...h, u: h.u / k, v: h.v / k })) }; };
const hardest = (keys, pr) => Math.max(...keys.filter((k) => k.at === 'ready' || k.at === 'reach').map((k) => strain(k.r, k.s, pr.map)));
const pct = (x) => `${Math.round(x * 100)}%`;

// ---- the list
function drawList() {
  const item = (id, name, more) => el('button', { onclick: () => { location.hash = id; $('#menu').classList.remove('open'); }, aria: { current: S.item?.hash === id } }, el('span', { textContent: name }), more && el('small', { textContent: more }));
  const L = [el('h2', { textContent: 'Techniques' })]; let g = ''; for (const m of MOVES) { if (m.group !== g) L.push(el('h3', { textContent: g = m.group })); L.push(item(`move/${m.id}`, m.name, saved.seen[m.id] ? 'seen' : '')); }
  L.push(el('h2', { textContent: 'Read a problem' })); for (const r of ROUTES) L.push(item(`route/${r.id}`, r.name, saved.top[r.id] ? 'topped' : r.grade)); L.push(el('h2', { textContent: 'Your own wall' }), item('mine', 'From a photo')); $('#list').replaceChildren(...L);
}
const title = (a, b) => { $('#title b').textContent = a; $('#title span').textContent = b; document.title = `${a} · Chalkline`; };
const card = (...kids) => { $('#card').replaceChildren(...kids.filter(Boolean)); room(); };
const btn = (text, onclick, o = {}) => el('button', { textContent: text, onclick, ...o });
const see = (b, t) => el('p', { className: 'see' }, el('b', { textContent: `${b} ` }), t);
function play(keys, { from = 0, to = null, run: go = !still } = {}) { S.player = new Player(keys); S.time = from; S.stop = to; S.playing = go; if (!go) S.time = to ?? S.player.length; }
const transport = () => el('div', { className: 'row' }, el('button', { id: 'play', className: 'icon', onclick: () => { if (!S.playing && S.time >= (S.stop ?? S.player.length) - .01) S.time = S.from || 0; S.playing = !S.playing; } }), el('input', { id: 'time', className: 'grow', type: 'range', min: 0, max: 1, step: .001, value: 0, aria: { label: 'Position in the movement' }, oninput: (e) => { S.playing = false; const a = S.from || 0; S.time = a + e.target.value * ((S.stop ?? S.player.length) - a); } }), el('button', { id: 'speed', textContent: `${S.speed}×`, aria: { label: 'Speed' }, onclick: (e) => { S.speed = S.speed === 1 ? .5 : S.speed === .5 ? .25 : 1; e.target.textContent = `${S.speed}×`; } }));

// ---- techniques
async function openMove(m, way = 'good') {
  const me = ++turnNo; S.mode = 'move'; S.item = { hash: `move/${m.id}`, m, way }; S.from = 0; S.gripOf = m.holds; stage.now = null; stage.wide = false; const k = saved.height / 177; stage.setRoute({ ...m, height: 3.4, holds: m.holds.map((h) => ({ ...h, u: h.u * k, v: h.v * k })) });
  /* in the techniques the holds are set for your height */  stage.mark(null); stage.select(null); title(m.name, m.line); drawList(); S.home = m.view; view(S.view === 'eyes' ? 'eyes' : 'back', true);
  const r = { id: m.id, angle: m.angle, holds: m.holds }, pr = prepare(r), get = (w) => once(`${m.id}/${w}`, () => run('act', r, { stances: m[w].stances, ask: m[w].ask })); const [bad, good] = await Promise.all([get('bad'), get('good')]); if (me !== turnNo) return; saved.seen[m.id] = 1; keep(); S.pr = pr;
  const fail = bad.keys.find((k) => !judge(k, pr).ok), a = hardest(bad.keys, pr), b = hardest(good.keys, pr), keys = { bad: bad.keys, good: good.keys }, i = MOVES.indexOf(m);
  const show = (w) => {
    S.item.way = w; play(keys[w].slice(0, -1)); S.loop = true; const bar = (n, v, c, t) => [el('span', { textContent: n }), el('span', { className: 'bar' }, el('i', { className: c, style: `width:${Math.min(100, v * 100)}%` })), el('output', { textContent: t || pct(v) })];
    card(el('div', { className: 'seg', role: 'group' }, btn('Usual way', () => show('bad'), { aria: { pressed: w === 'bad' } }), btn('Easier way', () => show('good'), { aria: { pressed: w === 'good' } })), el('p', { textContent: m[w].text }), transport(),
      el('div', { className: 'meter' }, el('span', { className: 't', textContent: 'Effort of the harder working hand and arm, at the worst moment. 100% is about to let go.' }), ...bar('Usual', fail ? 1 : a, 'b', fail ? (judge(fail, pr).why === 'reach' ? 'too far' : 'falls') : null), ...bar('Easier', b, 'g')), see('From the ground:', m.see), see('When:', m.use), el('div', { className: 'row' }, btn('Next technique', () => { location.hash = `move/${MOVES[(i + 1) % MOVES.length].id}`; }, { className: 'main' })));
  }; show(way);
}

// ---- problems: look, plan, climb
async function openRoute(r, hash, { photo = null } = {}) {
  const me = ++turnNo; S.mode = 'route'; S.item = { hash, r }; S.player = null; S.loop = false; S.wideOk = true; S.gripOf = r.holds; stage.show(null); stage.wide = true; stage.setRoute(r, { photo }); stage.select(null); title(r.name, r.about); drawList(); S.home = [24, 4, 6.6]; S.view = 'back'; view('back', true);
  const sr = scaled(r), pr = prepare(sr); S.pr = pr; card(el('p', { textContent: 'Finding a place for the feet…' })); const start = await once(`start/${JSON.stringify(sr)}`, () => run('start', sr)); if (me !== turnNo) return;
  if (!start) return card(el('h2', { textContent: 'Nobody can start here' }), el('p', { textContent: 'The start holds need at least one hold for a foot below them, 80 cm or more lower and within reach.' }), hash === 'mine' && el('div', { className: 'row' }, btn('Back to the holds', editWall)));
  // the answer is worked out while you look
  const best = once(`best/${JSON.stringify(sr)}`, () => run('search', sr, { limit: 14000 }, (s, n) => S.tell?.(s, n))); best.catch(() => {}); const D = S.plan = { list: [start.stances[0]], limb: 0, body: false, best }; const current = () => D.list.at(-1);
  const plan = () => {
    S.mode = 'plan'; S.player = null; S.playing = false; stage.wide = true; view('back'); stage.mark(current(), D.list); if (!D.body) stage.show(null); const s = current(), n = (id) => (id === -1 ? 'off' : r.holds.findIndex((h) => h.id === id) + 1), done = s[0] === r.top && s[1] === r.top;
    card(el('h2', { textContent: done ? 'Both hands on the top. Try it.' : D.list.length === 1 ? 'Climb it in your head first' : `${D.list.length - 1} ${D.list.length === 2 ? 'move' : 'moves'} planned` }), D.list.length === 1 && el('p', { textContent: 'You start on the marked holds. Choose a hand or a foot, then tap the hold it goes to. Get both hands to the top.' }),
      el('div', { className: 'limb', role: 'group', aria: { label: 'What moves next' } }, ...[0, 1, 2, 3].map((k) => btn(`${LIMB[k]}: ${n(s[k])}`, () => { D.limb = k; plan(); }, { className: SIDE[k], aria: { pressed: D.limb === k } }))),
      el('div', { className: 'row' }, btn('Climb it', climb, { className: 'main', disabled: D.list.length < 2 }), btn('Undo', () => { D.list.pop(); D.body && body(); plan(); }, { disabled: D.list.length < 2 }), btn('Foot off', () => put(-1), { disabled: D.limb < 2 || s[D.limb] === -1 || s[D.limb ^ 1] === -1 }), btn('Show the body', () => { D.body = !D.body; if (D.body) body(); plan(); }, { aria: { pressed: D.body } }), btn('Show me a way', showBest), hash === 'mine' && btn('Change the holds', editWall)));
  };
  const body = async () => { const list = D.list.slice(-2), out = await run('act', sr, { stances: list }); if (me !== turnNo || S.mode !== 'plan' || !D.body) return; S.still = out.keys.at(-1); const p = new Player([out.keys.at(-1)]); stage.show(p.sample(0), { grip: grips(out.keys.at(-1).s) }); };
  const put = (id) => { const s = current(), k = D.limb; if (S.mode !== 'plan' || s[k] === id) return; if (k > 1 && s[k ^ 1] === id && id !== -1) return note('That hold has the other foot on it already.'); if (k < 2 && r.holds.find((h) => h.id === id)?.kind === 'foot') return note('That one is only for feet: too small for a hand.'); const q = [...s]; q[k] = id; D.list.push(q); const v = (i) => r.holds.find((h) => h.id === i).v; if (k < 2) { const other = k ^ 1; if (q[other] !== r.top || q[k] === r.top) D.limb = v(q[0]) <= v(q[1]) ? 0 : 1; if (q[D.limb] === r.top) D.limb ^= 1; } if (D.body) body(); plan(); };
  D.put = put; const note = (t) => { $('#card h2').textContent = t; };
  const climb = async () => { card(el('p', { textContent: 'Chalking up…' })); const out = await run('act', sr, { stances: D.list }); if (me !== turnNo) return; watch(out.keys, D.list, true); };
  const showBest = async () => {
    card(el('h2', { textContent: 'Trying ways up…' }), el('p', { id: 'tell', textContent: 'The marks show what is being tried.' }), el('div', { className: 'row' }, btn('Back to my plan', () => { S.tell = null; plan(); }))); S.mode = 'search'; S.tell = (s, n) => { if (me !== turnNo || S.mode !== 'search') return; stage.mark(s); const t = $('#tell'); if (t) t.textContent = `${n} positions tried. The marks show what is being tried.`; }; let out; try { out = await best; } catch (e) { out = {}; console.error(e); } if (me !== turnNo || S.mode !== 'search') return; S.tell = null;
    if (!out.stances) { const s = out.stuck?.at(-1); if (s) stage.mark(s, out.stuck); return card(el('h2', { textContent: 'No way found' }), el('p', { textContent: s ? 'The marks show the highest place it got to. From there every next hold is too far or too hard to hold. This solver never jumps, so it may take a dynamic move, or a hold is missing or set too small.' : 'It could not leave the start holds.' }), el('div', { className: 'row' }, btn('Plan it myself', plan), hash === 'mine' && btn('Change the holds', editWall))); } watch(out.keys, out.stances, false);
  };
  /** Shows a climb move by move; one of yours ends where it would fail. */
  const watch = (all, stances, mine) => {
    S.mode = 'watch'; stage.wide = false; const bad = all.findIndex((k, i) => i > 0 && !judge(k, pr).ok), fall = bad > 0 ? all[bad] : null, keys = fall ? all.slice(0, bad + 1) : all, moves = fall ? Math.max(1, fall.at === 'end' ? all.length / 2 - 1 : fall.move) : stances.length - 1, P1 = new Player(keys), words = []; for (let i = 1; i <= moves; i++) words.push(describe(all, i, pr)); const topped = !fall && stances.at(-1)[0] === r.top && stances.at(-1)[1] === r.top; view(S.view === 'side' || S.view === 'eyes' ? S.view : 'back');
    if (mine && topped && hash !== 'mine') { saved.top[r.id] = 1; keep(); drawList(); }
    const go = (i, auto) => {
      S.now = i; S.auto = auto; const [a, b] = P1.span(i), end = Math.min(b, P1.length), w = words[i - 1], isFall = fall && i === moves, m = isFall ? null : strain(all[2 * i].r, all[2 * i].s, pr.map), m2 = isFall ? null : Math.max(m, strain(all[2 * i - 1].r, all[2 * i - 1].s, pr.map)); play(keys, { from: a, to: i === moves && !fall ? P1.length : end }); S.from = a; stage.mark(null, stances.slice(0, i + 1)); S.next = auto && i < moves ? () => go(i + 1, true) : null; const lastOne = i === moves;
      card(el('div', { className: 'moves' }, ...words.map((x, j) => btn(x.title, () => go(j + 1), { className: SIDE[x.limb], aria: { current: j + 1 === i } }))), el('h2', { textContent: `${i}. ${w.title}${w.tags.length ? ` · ${w.tags.join(', ')}` : ''}` }), isFall ? el('p', { className: 'bad', textContent: `You come off here. ${judge(fall, pr).text}` }) : el('p', { textContent: w.tips.join(' ') }), !isFall && el('p', { className: 'see', textContent: `The harder working hand is at ${pct(m2)} of what it can hold.` }), lastOne && !fall && end_(), transport(),
        el('div', { className: 'row' }, btn('Back', () => go(i - 1), { disabled: i === 1 }), isFall ? btn('Change this move', () => { D.list = stances.slice(0, i); D.limb = w.limb; plan(); }, { className: 'main' }) : i < moves ? btn('Next move', () => go(i + 1), { className: 'main' }) : null, btn('All in one go', () => go(1, true)), btn(mine ? 'Change my plan' : 'Plan it myself', () => { plan(); }), mine && btn('Show me a way', showBest))); $('.moves [aria-current=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    };
    const end_ = () => { const h = pct(hardest(all, pr)), p = el('p', { className: topped ? 'good' : '', textContent: topped ? `${mine ? 'Your plan works' : 'Top'}: ${moves} moves, ${h} at the hardest one.` : `Good so far: ${h} at the hardest move. Both hands have to get to the top.` }); if (mine && topped) best.then((o) => { if (o.keys && S.mode === 'watch') p.textContent += ` The way found by the solver: ${o.stances.length - 1} moves, ${pct(hardest(o.keys, pr))}.`; }).catch(() => {}); return p; };
    go(mine ? moves > 1 && fall ? 1 : 1 : 1, mine);
  }; D.redo = plan; plan();
}

// ---- your own wall
const EMPTY = { name: 'Your wall', about: 'Tap where the holds are, then ask for a way or plan one.', angle: 5, height: 3.6, width: 3, holds: [], start: [], top: null, id: 'mine' }; let wall = { ...EMPTY, ...store.get('wall', {}) }, picture = null, picked = null;
const saveWall = () => { const ok = store.set('wall', wall); const w = $('#saved'); if (w && !ok) w.textContent = 'The photo is too large to keep. It stays until you close the page.'; };
const loadPicture = () => new Promise((yes) => { if (!wall.photo) return yes(null); const i = new Image(); i.onload = () => yes(i); i.onerror = () => yes(null); i.src = wall.photo; });
async function editWall() {
  const me = ++turnNo; S.mode = 'edit'; S.item = { hash: 'mine' }; S.player = null; S.tell = null; stage.show(null); stage.mark(null); picture ||= await loadPicture(); if (me !== turnNo) return; stage.wide = true; stage.setRoute(wall, { photo: picture }); stage.select(picked); title(wall.name, wall.about); drawList(); S.home = [0, 2, Math.max(5.4, wall.height * 1.75)]; view('back', true);
  const redraw = () => { stage.setHolds(wall, !!picture); stage.select(picked); saveWall(); panel(); }, rebuild = () => { stage.setRoute(wall, { photo: picture }); stage.select(picked); saveWall(); };
  const range = (name, unit, o, get, set, big) => { const out = el('output', { textContent: get() + unit }); return el('label', { className: 'field' }, name, out, el('input', { type: 'range', ...o, value: get(), oninput: (e) => { set(+e.target.value); out.textContent = get() + unit; big ? rebuild() : (stage.setHolds(wall, !!picture), stage.select(picked), saveWall()); } })); };
  const panel = () => {
    const h = wall.holds.find((x) => x.id === picked), ready = wall.start.length && wall.top !== null, file = el('input', { type: 'file', accept: 'image/*', onchange: async (e) => { const f = e.target.files[0]; if (!f) return; try { await takePhoto(f); picked = null; rebuild(); panel(); } catch { $('#saved').textContent = 'That file could not be read as a picture.'; } } });
    card(h ? el('h2', { textContent: `Hold ${wall.holds.indexOf(h) + 1}` }) : el('h2', { textContent: !wall.holds.length ? 'Tap the wall to add holds' : !wall.start.length ? 'Tap a hold and make it a start' : wall.top === null ? 'Now choose the top hold' : `${wall.holds.length} holds, ready` }),
      h ? el('div', { className: 'edit' }, el('label', { className: 'field' }, 'Kind', el('select', { onchange: (e) => { h.kind = e.target.value; if (h.kind === 'foot') { wall.start = wall.start.filter((x) => x !== h.id); if (wall.top === h.id) wall.top = null; } redraw(); } }, ...Object.entries(KINDS).map(([k, v]) => el('option', { value: k, textContent: v.name, selected: k === h.kind })))),
        range('Good side faces', '°', { min: 0, max: 345, step: 15 }, () => h.dir ?? 90, (v) => { h.dir = v; }), range('Size', '', { min: .6, max: 2, step: .1 }, () => h.size || 1, (v) => { h.size = v; }))
        : el('div', { className: 'edit' }, range('Wall leans over you', '°', { min: -30, max: 50, step: 1 }, () => wall.angle, (v) => { wall.angle = v; }, true), range('Height of the picture', ' m', { min: 2, max: 5, step: .1 }, () => wall.height, (v) => { const k = v / wall.height; wall.height = v; wall.width = +(wall.width * k).toFixed(3); for (const o of wall.holds) { o.u *= k; o.v *= k; } }, true)),
      h && el('p', { className: 'see', textContent: '90° faces up, 0° right, 180° left, 270° down. The small arrow on the wall shows it.' }),
      h ? el('div', { className: 'row' }, h.kind !== 'foot' && btn('Start', () => { wall.start = wall.start.includes(h.id) ? wall.start.filter((x) => x !== h.id) : [...wall.start, h.id].slice(-2); redraw(); }, { aria: { pressed: wall.start.includes(h.id) } }), h.kind !== 'foot' && btn('Top', () => { wall.top = wall.top === h.id ? null : h.id; redraw(); }, { aria: { pressed: wall.top === h.id } }), btn('Remove', () => { wall.holds = wall.holds.filter((x) => x !== h); wall.start = wall.start.filter((x) => x !== h.id); if (wall.top === h.id) wall.top = null; picked = null; redraw(); }), btn('Done', () => { picked = null; stage.select(null); panel(); }, { className: 'main' }))
        : el('div', { className: 'row' }, btn('Climb this', () => { const by = (id) => wall.holds.find((x) => x.id === id).u; wall.start.sort((a, b) => by(a) - by(b)); saveWall(); openRoute({ ...wall, about: 'Plan it, or let the solver find a way.' }, 'mine', { photo: picture }); }, { className: 'main', disabled: !ready }), el('label', { className: 'file' }, picture ? 'Other photo' : 'Use a photo', file), wall.holds.length > 0 && btn('Remove all holds', () => { wall = { ...wall, holds: [], start: [], top: null }; redraw(); })),
      !h && el('p', { className: 'see', id: 'saved', textContent: 'Take the photo straight on, from the height of the middle. It never leaves this device.' }));
  };
  S.tapWall = ({ id, at }) => { if (id !== null) picked = id; else if (at) { const n = wall.holds.reduce((a, h) => Math.max(a, h.id), 0) + 1; wall.holds.push({ id: n, u: +at[0].toFixed(3), v: +at[1].toFixed(3), kind: at[1] < 1.1 ? 'foot' : 'jug', dir: 90, size: 1 }); picked = n; } else return; redraw(); }; panel();
}
/** Makes the photo small enough to keep and to draw. */
async function takePhoto(file) { const url = URL.createObjectURL(file); try { const i = new Image(); i.src = url; await i.decode(); const k = Math.min(1, 1500 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); wall = { ...wall, photo: c.toDataURL('image/jpeg', .82), width: +(wall.height * c.width / c.height).toFixed(3), holds: [], start: [], top: null }; picture = await loadPicture(); } finally { URL.revokeObjectURL(url); } }

// ---- looking around
const grips = (s) => [0, 1].map((k) => S.gripOf?.find((h) => h.id === s[k])?.kind || 'none');
function view(v, cut) { if (v !== 'forces') S.view = v; stage.eyes = S.view === 'eyes'; const H = S.home || [30, 5, 4]; if (S.view === 'back') stage.aim(H, cut); if (S.view === 'side') stage.aim([Math.sign(H[0] || 1) * 86, 2, Math.min(H[2], 4.2)], cut); document.querySelectorAll('#views button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === 'forces' ? S.forces : b.dataset.view === S.view)); }
$('#views').onclick = (e) => { const v = e.target.dataset.view; if (!v) return; if (v === 'forces') S.forces = !S.forces; view(v); };
let down = null; $('#view').addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; }); $('#view').addEventListener('pointerup', (e) => { if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 7) return; const p = stage.pick(e.clientX, e.clientY); if (S.mode === 'plan' && p.id !== null) S.plan.put(p.id); if (S.mode === 'edit') S.tapWall?.(p); });
$('#open').onclick = () => { $('#menu').classList.add('open'); $('#shut').focus(); }; $('#shut').onclick = () => $('#menu').classList.remove('open');
$('#height').value = saved.height; $('#tall').textContent = `${saved.height} cm`; $('#height').oninput = (e) => { $('#tall').textContent = `${e.target.value} cm`; }; $('#height').onchange = (e) => { saved.height = +e.target.value; keep(); stage.k = saved.height / 177; route(); };
addEventListener('keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input, select')) return; if (e.key === 'Escape') $('#menu').classList.remove('open'); if (e.key === ' ' && !e.target.matches('button') && S.player) { e.preventDefault(); $('#play')?.click(); } });
function route() { S.tell = null; const [a, b] = location.hash.slice(1).split('/'); const fail = (e) => { console.error(e); card(el('p', { className: 'bad', textContent: 'The solver stopped. Reload the page to try again.' })); }; if (a === 'mine') return editWall().catch(fail); if (a === 'route' && routeOf(b)) return openRoute(routeOf(b), `route/${b}`).catch(fail); return openMove(move(b) || MOVES[0]).catch(fail); }
addEventListener('hashchange', route); const room = () => { const c = $('#card'), m = $('main'); if (stage) stage.under = c.offsetWidth > m.clientWidth * .6 && c.offsetHeight < m.clientHeight ? c.offsetHeight + 8 : 0; if (stage) stage.over = matchMedia('(max-width: 980px)').matches ? 96 : 0; };

const tags = [0, 1, 2, 3].map((k) => { const s = el('span', { className: SIDE[k], hidden: true }); $('#tags').append(s); return s; });
function frame(t) {
  requestAnimationFrame(frame); const dt = Math.min(.1, (t - last) / 1000); last = t; if (document.hidden) return; slow = slow * .95 + (dt > .045 ? .05 : 0); if (slow > .8) stage.poor = true;
  if (S.player) {
    const end = S.stop ?? S.player.length; if (S.playing) { S.time += dt * S.speed; if (S.time >= end) { if (S.next) { const n = S.next; S.next = null; n(); } else if (S.loop && S.time > end + 1.3) S.time = 0; else if (!S.loop) { S.time = end; S.playing = false; } } }
    const m = S.player.sample(Math.min(S.time, end)), k = m.next.free, look = k >= 0 ? m.next.r.T[k].p : m.T[1].p, g = grips(m.next.s); if (m.moving >= 0 && m.moving < 2 && m.s < .7) g[m.moving] = 'none'; stage.show(m, { forces: S.forces, grip: g, look, ease: S.playing ? 1 - Math.exp(-dt * 7) : 1 });
    const p = $('#play'), i = $('#time'), a = S.from || 0; if (p) { const on = S.playing; if (p.dataset.on !== String(on)) { p.dataset.on = on; p.textContent = on ? '❚❚' : '▶'; p.setAttribute('aria-label', on ? 'Pause' : 'Play'); } if (i && document.activeElement !== i || S.playing) i.value = (Math.min(S.time, end) - a) / Math.max(.01, end - a); }
  }
  stage.draw(dt); const n = stage.now; tags.forEach((s, k) => { const l = n && S.forces && !stage.eyes ? Math.hypot(...n.force[k]) : 0; s.hidden = l < .045; if (s.hidden) return; const [x, y] = stage.screen(n.T[k].p), left = k % 2 === 0; s.textContent = pct(l); s.style.transform = `translate(${(x + (left ? -14 : 14)).toFixed(1)}px, ${(y - 14).toFixed(1)}px) translateX(${left ? '-100%' : '0'})`; });
}
try {
  const get = (f, as) => fetch(`data/${f}`).then((r) => { if (!r.ok) throw new Error(`${f}: ${r.status}`); return r[as](); }), [body, bin] = await Promise.all([get('body.json', 'json'), get('body.bin', 'arrayBuffer'), document.fonts.load('600 60px "Barlow Semi Condensed"').catch(() => {})]);
  rig = new Rig(body); stage = new Stage($('#view'), rig, bin); stage.k = saved.height / 177; new ResizeObserver(room).observe($('#card')); addEventListener('resize', room); window.__c = { S, stage, saved, cache, get wall() { return wall; } }; route(); requestAnimationFrame((t) => { last = t; frame(t); $('#wait').classList.add('gone'); });
} catch (e) { console.error(e); $('#wait').textContent = /webgl/i.test(e.message) ? 'This needs WebGL, which is turned off here.' : 'The climber did not load. Check the connection and reload.'; }
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => { $('#offline').textContent = 'Stored on this device. It works at the gym without a connection.'; }).catch(() => { /* private window: still works online */ });
