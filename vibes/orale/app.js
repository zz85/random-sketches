// app.js - what is saved, the three tabs, and the daily session. The games are in games.js.
import { h, svg, put, $ } from './dom.js';
import { UNITS, ITEMS, ALL, SCENES, grade, knownCard, dueItems, newItems, currentUnit, unitProgress, streak, dayKey, buildSession, choices, tilesFor, judge, plain, shuffle, STEPS } from './core.js';
import { play, stop, unlock } from './audio.js';
import { GAMES } from './games.js';

/* ---------- saved on the device ---------- */
const KEY = 'orale-v1';
export const S = { cards: {}, days: [], sound: true, mic: false, pace: 8, best: {} };
try { Object.assign(S, JSON.parse(localStorage.getItem(KEY)) || {}); } catch { /* start fresh */ }
let saveFailed = false;
export function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { if (!saveFailed) toast('Progress can’t be saved in this browser.'); saveFailed = true; } }
const now = () => Date.now();
export function practised() { const d = dayKey(now()); if (!S.days.includes(d)) S.days.push(d); save(); }
export function record(it, right) { S.cards[it.id] = grade(S.cards[it.id], right, now()); practised(); }
export function best(id, score) { const was = S.best[id] || 0; if (score > was) { S.best[id] = score; save(); } return score > was && was > 0; }

/* ---------- small parts ---------- */
export function toast(t) { const e = h('div', { class: 'toast', role: 'status' }, t); document.body.append(e); setTimeout(() => e.remove(), 3200); }
const spk = () => svg('svg', { viewBox: '0 0 24 24', width: 26, height: 26, 'aria-hidden': 'true' }, svg('path', { d: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z', fill: 'currentColor' }), svg('path', { d: 'M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' }));
export const speakBtn = (es) => h('span', { class: 'say' },
  h('button', { class: 'icon round', 'aria-label': 'Listen', title: 'Listen (space)', onclick: () => play(es) }, spk()),
  h('button', { class: 'link', 'aria-label': 'Listen slowly', onclick: () => play(es, { slow: true }) }, 'slowly'));
export const es = (text, cls = '') => h('span', { lang: 'es-MX', class: 'es ' + cls }, text);
const strength = (it) => { const c = S.cards[it.id]; return h('span', { class: 'str', title: c ? `Step ${c.level} of ${STEPS.length - 1}` : 'Not met yet' }, Array.from({ length: 5 }, (_, i) => h('i', { class: c && i < Math.max(1, Math.min(5, c.level)) ? 'on' : '' }))); };

// A unit is a flag of papel picado: it fills with colour as you learn it.
const PAPER = ['#d61f69', '#e07b00', '#0b8f8c', '#2f55c8', '#7a3fb0'];
function flag(i, p) {
  const id = 'f' + i, c = PAPER[i % PAPER.length], holes = [], hole = (x, y, r, t = 0) => holes.push(t ? svg('path', { d: `M${x} ${y - r}L${x + r * 0.62} ${y}L${x} ${y + r}L${x - r * 0.62} ${y}Z` }) : svg('circle', { cx: x, cy: y, r }));
  const petals = 5 + (i % 4);
  for (let k = 0; k < petals; k++) holes.push(svg('ellipse', { cx: 50, cy: 28.5, rx: 4.6, ry: 9, transform: `rotate(${(k * 360) / petals} 50 42)` }));
  hole(50, 42, 3.4);
  for (const x of [14, 86]) for (const y of [20, 42, 64]) hole(x, y, i % 2 ? 4 : 6.5, i % 2 ? 0 : 1);
  for (const x of [30, 70]) { hole(x, 17, 3); hole(x, 67, 3); } for (let x = 8; x < 100; x += 12) hole(x, 80, 2.2);
  const shape = 'M2 4H98V84' + Array.from({ length: 6 }, (_, k) => `a8 8 0 0 1 -16 0`).join('') + 'V4Z';
  return svg('svg', { viewBox: '0 0 100 94', class: 'flag', 'aria-hidden': 'true' },
    svg('mask', { id: id + 'm' }, svg('rect', { width: 100, height: 94, fill: '#fff' }), svg('g', { fill: '#000' }, ...holes)), svg('clipPath', { id: id + 'c' }, svg('rect', { x: 0, y: 0, width: 100, height: 94 * p })),
    svg('g', { mask: `url(#${id}m)` }, svg('path', { d: shape, fill: c, opacity: 0.22 }), svg('path', { d: shape, fill: c, 'clip-path': `url(#${id}c)` })));
}

/* ---------- sheets and full-screen views ---------- */
let sheetClean = null;
export function closeSheet() { stop(); sheetClean?.(); sheetClean = null; }
export function sheet(...kids) {
  closeSheet(); const back = document.activeElement;
  const el = h('div', { class: 'sheetwrap', onclick: (e) => { if (e.target === el) closeSheet(); } },
    h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', tabindex: '-1' }, h('button', { class: 'icon close', 'aria-label': 'Close', onclick: closeSheet }, '✕'), ...kids));
  document.body.append(el); $('.sheet', el).focus(); sheetClean = () => { el.remove(); back?.focus?.(); };
}
let view = null;                                                             // the open full-screen view; view.keys handles its keyboard
export function full(name, onclose) {
  unlock(); stop(); const bar = h('i'), body = h('main', { class: 'stage' }), foot = h('footer', { class: 'foot' }), count = h('span', { class: 'count' });
  const v = { body, foot, count, keys: null, open: true, progress: (p) => { bar.style.width = `${p * 100}%`; },
    close: () => { v.open = false; stop(); onclose?.(); el.remove(); view = null; document.body.classList.remove('busy'); show(tab); },
    say: (kind, ...kids) => { foot.className = 'foot ' + kind; foot.replaceChildren(...kids.filter(Boolean)); },
    button: (label, fn, id = 'continue') => { const b = h('button', { class: 'primary wide', id, onclick: fn }, label); foot.append(b); b.focus({ preventScroll: true }); return b; },
    clear: () => { stop(); v.keys = null; foot.className = 'foot'; foot.replaceChildren(); body.scrollTop = 0; } };
  const el = h('div', { class: 'full', id: name }, h('header', {}, h('button', { class: 'icon', 'aria-label': 'Close', onclick: v.close }, '✕'), h('div', { class: 'bar' }, bar), count), body, foot);
  document.body.append(el); document.body.classList.add('busy'); return (view = v);
}
// options as buttons, also on keys 1-4
export function options(v, list, pick) {
  const bs = list.map((kids, i) => h('button', { class: 'opt', onclick: () => pick(i, bs) }, h('kbd', {}, String(i + 1)), h('span', {}, kids)));
  v.keys = (e) => { const b = bs[Number(e.key) - 1]; if (b && !b.disabled) b.click(); };
  return h('div', { class: 'opts' }, bs);
}

/* ---------- the exercises ---------- */
// Speaking: with the microphone on, the browser's own speech service listens; without, you compare yourself.
const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
export function sayIt(v, it, done) {                                         // it: { es, alts, type }. done(right)
  const out = h('div', { class: 'heard', role: 'status' }), row = h('div', { class: 'row mid' }); let rec = null;
  const reveal = () => {
    rec?.abort(); row.replaceChildren(); out.replaceChildren(es(it.es, 'big'), speakBtn(it.es)); play(it.es);
    v.say('', h('p', {}, 'Did you say that, more or less?'), h('div', { class: 'row two' }, h('button', { class: 'soft', id: 'no', onclick: () => done(false) }, 'Not quite'), h('button', { class: 'primary', id: 'yes', onclick: () => done(true) }, 'I said it')));
    v.keys = (e) => { if (e.key === '1') $('#no', v.foot)?.click(); if (e.key === '2') $('#yes', v.foot)?.click(); };
  };
  const listen = () => {
    stop(); rec?.abort(); const mine = (rec = new Rec()); mine.lang = 'es-MX'; mine.maxAlternatives = 5; mic.disabled = true; out.textContent = 'Listening…'; let got = false;
    mine.onresult = (e) => { got = true; const said = [...e.results[0]].map((a) => a.transcript), ok = said.some((t) => judge(it, t).ok); if (rec !== mine || !v.open) return; if (ok) { rec = null; row.replaceChildren(); out.replaceChildren(h('p', {}, 'I heard it: '), es(it.es, 'big')); done(true); } else out.replaceChildren('I heard: ', es(said[0]), '. Try again, or see the answer.'); };
    mine.onerror = (e) => { got = true; if (rec === mine) out.textContent = e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'The microphone is blocked. Say it aloud and compare.' : e.error === 'aborted' ? '' : 'I couldn’t hear that. Try again, or see the answer.'; };
    mine.onend = () => { mic.disabled = false; if (!got && rec === mine) out.textContent = 'I didn’t catch anything.'; };
    mine.start();
  };
  const mic = S.mic && Rec ? h('button', { class: 'primary', id: 'mic', onclick: listen }, '🎙️ Speak') : null;
  row.append(...[mic, h('button', { class: mic ? 'soft' : 'primary', id: 'reveal', onclick: reveal }, 'I’ve said it. Show me')].filter(Boolean));
  v.keys = (e) => { if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') reveal(); };
  return h('div', {}, row, out);
}
// Word tiles. done(right, given)
export function tiles(answer, list, done) {
  const line = h('div', { class: 'line', lang: 'es-MX', 'aria-label': 'Your sentence' }), bank = h('div', { class: 'bank', lang: 'es-MX' }), placed = [];
  const check = h('button', { class: 'primary wide', id: 'check', disabled: true, onclick: () => { check.remove(); el.inert = true; const said = placed.map((b) => b.textContent).join(' '); done(plain(said) === plain(answer), said); } }, 'Check');
  const draw = () => { line.replaceChildren(...placed.map((b) => h('button', { class: 'word', onclick: () => { placed.splice(placed.indexOf(b), 1); b.disabled = false; draw(); } }, b.textContent))); check.disabled = !placed.length; };
  bank.append(...list.map((w) => { const b = h('button', { class: 'word', onclick: () => { placed.push(b); b.disabled = true; draw(); } }, w); return b; }));
  const el = h('div', {}, line, bank, check); return el;
}
const prompt = (what, it) => [h('p', { class: 'ask' }, what), it && h('div', { class: 'en' }, it.emoji && h('span', { class: 'emoji' }, it.emoji), it.en)];
const EX = {
  meet: (v, it, done) => {
    put(v.body, ...prompt(it.type === 'w' ? 'A new word' : 'A new phrase'), h('div', { class: 'hero' }, it.emoji && h('div', { class: 'emoji' }, it.emoji), es(it.es, 'big'), h('div', { class: 'en' }, it.en), speakBtn(it.es)), it.note && h('p', { class: 'note' }, it.note), h('p', { class: 'dim' }, 'Say it out loud with the recording.'));
    play(it.es); v.button('Got it', () => done(null)); v.foot.append(h('button', { class: 'link wide', id: 'known', onclick: () => done('known') }, 'I know this already'));
  },
  choose: (v, it, done, kind) => {
    const list = choices(it, S.cards), spanish = kind === 'recall';
    put(v.body, ...(kind === 'listen' ? [h('p', { class: 'ask' }, 'What did you hear?'), h('div', { class: 'hero' }, speakBtn(it.es))] : kind === 'read' ? [h('p', { class: 'ask' }, 'What does it mean?'), h('div', { class: 'hero' }, es(it.es, 'big'))] : prompt('How do you say it?', it)),
      options(v, list.map((o) => (spanish ? es(o.es) : o.en)), (i, bs) => { bs.forEach((b, j) => { b.disabled = true; if (list[j] === it) b.classList.add('good'); else if (j === i) b.classList.add('bad'); }); done(list[i] === it, list[i] === it ? '' : `You chose ${spanish ? list[i].en : list[i].es}.`); }));
    if (kind === 'listen') play(it.es);
  },
  arrange: (v, it, done) => { put(v.body, ...prompt('Build it in Spanish', it), tiles(it.es, tilesFor(it.es).tiles, (ok, said) => done(ok, ok ? '' : `You wrote: ${said}`))); },
  say: (v, it, done) => { put(v.body, ...prompt('Say it out loud in Spanish', it), sayIt(v, it, done)); },
  type: (v, it, done) => {
    const input = h('input', { class: 'type', lang: 'es-MX', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', 'aria-label': 'Your answer in Spanish', placeholder: it.type === 'w' ? 'with el or la' : 'in Spanish' });
    const form = h('form', { onsubmit: (e) => { e.preventDefault(); if (!input.value.trim() || input.disabled) return; input.disabled = true; $('.keys', form).remove(); $('#check', form).remove(); const j = judge(it, input.value); done(j.ok, j.note); } }, input,
      h('div', { class: 'keys' }, [...'áéíóúñ¿'].map((c) => h('button', { type: 'button', class: 'word', onclick: () => { input.setRangeText(c, input.selectionStart, input.selectionEnd, 'end'); input.focus(); } }, c))), h('button', { class: 'primary wide', id: 'check' }, 'Check'));
    put(v.body, ...prompt('Write it in Spanish', it), form); input.focus();
  },
};
EX.listen = EX.read = EX.recall = EX.choose;

export function session({ fresh = [], reviews = [] }) {
  const v = full('session'), queue = buildSession({ fresh, reviews, cards: S.cards, sound: S.sound }), saved = new Set(), missed = new Set();
  let done = 0, right = 0, asked = 0;
  navigator.storage?.persist?.();
  const next = () => {
    v.clear(); v.progress(done / Math.max(1, done + queue.length)); v.body.replaceChildren();
    const st = queue.shift(); if (!st) return finish();
    const it = ITEMS.get(st.id); Object.assign(v.body.dataset, { kind: st.kind, id: st.id });
    let over = false;
    EX[st.kind](v, it, (ok, extra) => {
      if (over) return; over = true; done++;
      if (st.kind === 'meet') {
        if (ok === 'known') { S.cards[it.id] = knownCard(now()); practised(); for (let i = queue.length - 1; i >= 0; i--) if (queue[i].id === it.id) queue.splice(i, 1); }
        return next();
      }
      asked++; if (ok) right++; else { missed.add(it); queue.splice(Math.min(3, queue.length), 0, { ...st }); }
      if (!saved.has(it.id)) { saved.add(it.id); record(it, ok); }              // the first answer of the session is the one that counts
      if (st.kind !== 'say') play(it.es);
      v.say(ok ? 'good' : 'bad', h('p', {}, h('b', {}, ok ? shuffle(['¡Eso!', '¡Órale!', '¡Muy bien!', '¡Así es!'])[0] : 'Not yet.'), ' ', es(it.es), ' ', h('span', { class: 'dim' }, it.en)), extra && h('p', {}, extra), !ok && it.note && h('p', { class: 'dim' }, it.note));
      v.button('Continue', next); v.keys = (e) => { if (e.key === ' ') { e.preventDefault(); play(it.es); } };
    }, st.kind);
  };
  const finish = () => {
    v.progress(1); v.body.dataset.kind = 'done'; const u = currentUnit(S.cards), due = dueItems(S.cards, now()), more = u ? newItems(S.cards, u).slice(0, S.pace) : [];
    put(v.body, h('div', { class: 'hero' }, h('h2', { class: 'shout' }, right === asked ? '¡Perfecto!' : '¡Ya estuvo!'), h('p', {}, asked ? `${right} of ${asked} right.` : 'Nothing left to ask.', ` ${streak(S.days, now())} day streak.`)),
      missed.size > 0 && h('h3', {}, 'Worth another look'), missed.size > 0 && itemList([...missed]));
    v.button('Done', v.close, 'done');
    if (more.length || due.length) v.foot.append(h('button', { class: 'link wide', id: 'more', onclick: () => { v.close(); session({ fresh: more, reviews: due.slice(0, 20) }); } }, 'Another round'));
  };
  const u = fresh.length && UNITS.find((x) => x.id === fresh[0].unit);
  if (u && newItems(S.cards, u).length === u.items.length) { v.body.dataset.kind = 'tip'; put(v.body, h('p', { class: 'ask' }, u.title), h('h2', { class: 'shout', lang: 'es-MX' }, u.es), h('p', { class: 'tip' }, u.tip)); v.button('Vamos', next); } else next();
}

/* ---------- the three tabs ---------- */
function itemSheet(it) { sheet(h('div', { class: 'hero' }, it.emoji && h('div', { class: 'emoji' }, it.emoji), es(it.es, 'big'), h('div', { class: 'en' }, it.en), speakBtn(it.es)), it.note && h('p', { class: 'note' }, it.note), it.alts.length > 0 && h('p', {}, 'Also: ', it.alts.map((a, i) => [i ? ' / ' : '', es(a)]))); play(it.es); }
const itemList = (items) => h('div', { class: 'list' }, items.map((it) => h('button', { onclick: () => itemSheet(it) }, h('span', { class: 'emoji' }, it.emoji || '💬'), h('span', { class: 'grow' }, es(it.es), h('small', {}, it.en)), strength(it))));
function unitSheet(u) {
  const fresh = newItems(S.cards, u), met = u.items.filter((i) => S.cards[i.id]), go = (o) => { closeSheet(); session(o); };
  sheet(h('h2', {}, u.title), h('p', { class: 'note' }, u.tip), h('div', { class: 'row' },
    fresh.length > 0 && h('button', { class: 'primary', id: 'learn', onclick: () => go({ fresh: fresh.slice(0, S.pace) }) }, `Learn ${Math.min(S.pace, fresh.length)} new`),
    met.length > 0 && h('button', { class: fresh.length ? 'soft' : 'primary', id: 'practise', onclick: () => go({ reviews: shuffle(met).slice(0, 12) }) }, 'Practise')), itemList(u.items));
}
function home() {
  const all = dueItems(S.cards, now()), due = all.slice(0, 20), unit = currentUnit(S.cards), fresh = unit && all.length <= 30 ? newItems(S.cards, unit).slice(0, S.pace) : [];   // clear a backlog before adding to it
  const plan = [due.length && `${due.length} to review`, fresh.length && `${fresh.length} new from “${unit.title}”`].filter(Boolean).join(' and '), known = Object.keys(S.cards).length, n = streak(S.days, now());
  return h('div', {}, h('section', { class: 'today' }, h('h2', {}, S.days.includes(dayKey(now())) ? 'Sigue así, keep going' : known ? '¡Qué bueno verte!' : 'Your first words'), h('p', {}, plan || 'Nothing is due. Come back tomorrow, or play a game.'),
    plan && h('button', { class: 'primary', id: 'start', onclick: () => session({ fresh, reviews: due }) }, 'Start'), h('p', { class: 'stats' }, h('b', {}, String(known)), ` of ${ALL.length} met`, h('span', {}, h('b', {}, String(n)), n === 1 ? ' day in a row' : ' days in a row'))),
  h('div', { class: 'flags' }, UNITS.map((u, i) => { const p = unitProgress(S.cards, u); return h('button', { class: u === unit ? 'here' : '', 'data-unit': u.id, 'aria-label': `${u.title}, ${Math.round(p * 100)}% learnt`, onclick: () => unitSheet(u) }, flag(i, p), h('span', {}, u.title)); })), settings());
}
function games() {
  return h('div', {}, h('h2', {}, 'Games'), h('div', { class: 'games' }, GAMES.map((g) => h('button', { id: 'g-' + g.id, onclick: () => g.play() }, h('span', { class: 'emoji' }, g.emoji), h('span', {}, h('b', {}, g.title), h('small', {}, g.what), S.best[g.id] > 0 && h('small', { class: 'best' }, `Best: ${S.best[g.id]} ${g.unit}`))))),
    h('h2', {}, 'Scenes'), h('p', { class: 'dim' }, 'Pick what to say. Then play it again from memory, out loud.'),
    h('div', { class: 'scenes' }, SCENES.map((s) => h('button', { id: 's-' + s.id, onclick: () => GAMES.scene(s) }, h('span', { class: 'emoji' }, s.emoji), h('b', {}, s.title), h('small', {}, ['Not played', 'Played', 'From memory'][S.best['s-' + s.id] || 0])))));
}
function wordsTab() {
  const out = h('div'), q = h('input', { class: 'type', type: 'search', placeholder: 'Search in Spanish or English', 'aria-label': 'Search', oninput: () => draw() });
  const draw = () => { const t = plain(q.value), hit = (i) => plain(`${i.es} ${i.alts.join(' ')} ${i.en} ${i.note}`).includes(t); out.replaceChildren(...UNITS.map((u) => [u, u.items.filter((i) => !t || hit(i))]).filter(([, x]) => x.length).flatMap(([u, x]) => [h('h3', {}, u.title), itemList(x)])); if (!out.children.length) out.append(h('p', { class: 'dim' }, 'Nothing here with that in it.')); };
  draw(); return h('div', {}, q, out);
}
function settings() {
  const box = (k, label) => { const b = h('input', { type: 'checkbox', checked: S[k], onchange: () => { S[k] = b.checked; save(); } }); return h('label', {}, b, label); };
  const pace = h('select', { onchange: () => { S.pace = Number(pace.value); save(); show('home'); } }, [[4, '4, gentle'], [8, '8'], [14, '14, fast']].map(([v, t]) => h('option', { value: v, selected: S.pace === v }, t)));
  return h('section', { class: 'settings' }, h('label', {}, 'New per session ', pace), box('sound', 'Listening exercises'), Rec && box('mic', 'Check my speech with the microphone'), Rec && h('small', {}, 'The browser may send what you say to its maker’s speech service, and that needs a connection. Off, you compare yourself.'),
    h('button', { class: 'link', onclick: exportSave }, 'Back up progress'), h('label', { class: 'link' }, 'Restore', h('input', { type: 'file', accept: 'application/json,.json', class: 'hide', onchange: importSave })));
}
function exportSave() { const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(S)], { type: 'application/json' })), download: `orale-${dayKey(now())}.json` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
async function importSave(e) {
  try {
    const d = JSON.parse(await e.target.files[0].text());
    if (!d || !d.cards || typeof d.cards !== 'object' || !Array.isArray(d.days) || !Object.values(d.cards).every((c) => c && [c.level, c.due, c.seen, c.missed].every(Number.isFinite) && Number.isInteger(c.level) && c.level >= 0 && c.level < STEPS.length)) throw new Error('not a backup');
    const have = Object.keys(S.cards).length;
    if (have && !confirm(`Replace the progress on this device (${have} met) with the backup (${Object.keys(d.cards).length} met)?`)) return;
    S.cards = Object.fromEntries(Object.entries(d.cards).filter(([id]) => ITEMS.has(id))); S.days = d.days.filter((x) => /^\d{4}-\d\d-\d\d$/.test(x)); S.best = Object.fromEntries(Object.entries(d.best || {}).filter(([, v]) => Number.isFinite(v)));
    save(); show('home'); toast('Progress restored.');
  } catch { toast('That file isn’t an Órale backup.'); }
}

let tab = 'home';
function show(t) { tab = t; $('#view').replaceChildren({ home, games, words: wordsTab }[t]()); for (const b of document.querySelectorAll('nav button')) b.toggleAttribute('aria-current', b.dataset.tab === t); }
for (const b of document.querySelectorAll('nav button')) b.addEventListener('click', () => { show(b.dataset.tab); scrollTo(0, 0); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (sheetClean) closeSheet(); else view?.close(); return; } if (sheetClean || e.ctrlKey || e.metaKey || e.altKey || e.target.tagName === 'INPUT') return; view?.keys?.(e); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !view && !sheetClean && tab === 'home') show('home'); });   // a new day may have begun
queueMicrotask(() => show('home'));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
