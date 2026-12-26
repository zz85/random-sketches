// app.js - screens: the wine cellar of units, a session, letters, words, numbers. The games are in games.js.
import { h, svg, $, ka } from './dom.js';
import { UNITS, ITEMS, ALL, ALPHABET, sayNumber, grouped, parseDigits, grade, dueItems, newItems, currentUnit, unitProgress, streak, dayKey, latin, buildSession, choices, spellTiles, shuffle, STEPS, SCENES } from './core.js';
import { play, stop, unlock } from './audio.js';
import { writingPad } from './pad.js';
import { supra, twins, marshrutka, scene } from './games.js';

/* ---------- saved on the device ---------- */
const KEY = 'supra-v1';
export const S = { cards: {}, days: [], sound: true, translit: 'auto', best: {}, ears: {} };
try { Object.assign(S, JSON.parse(localStorage.getItem(KEY)) || {}); } catch { /* start fresh */ }
let saveFailed = false;
export function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { if (!saveFailed) toast('Progress can’t be saved in this browser.'); saveFailed = true; } }
const now = () => Date.now();
function record(it, right) {
  S.cards[it.id] = grade(S.cards[it.id], right, now());
  const d = dayKey(now()); if (!S.days.includes(d)) S.days.push(d);
  save();
}
export function practised() { const d = dayKey(now()); if (!S.days.includes(d)) S.days.push(d); save(); }

/* ---------- small parts ---------- */
function toast(t) { const e = h('div', { class: 'toast', role: 'status' }, t); document.body.append(e); setTimeout(() => e.remove(), 3200); }
const speaker = () => svg('svg', { viewBox: '0 0 24 24', width: 24, height: 24, 'aria-hidden': 'true', class: 'spk' }, svg('path', { d: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z', fill: 'currentColor' }), svg('path', { d: 'M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' }));
export const speakBtn = (keys, big) => h('span', { class: 'say' + (big ? ' big' : '') },
  h('button', { class: 'icon', 'aria-label': 'Listen', title: 'Listen (space)', onclick: () => play(keys) }, speaker()),
  h('button', { class: 'icon', 'aria-label': 'Listen slowly', title: 'Slowly', onclick: () => play(keys, { slow: true }) }, 'slow'));
const showTr = (it) => S.translit === 'always' || (S.translit === 'auto' && (S.cards[it.id]?.level || 0) < 2);
const big = (it) => (it.ka.length > 16 || Math.max(...it.ka.split(' ').map((w) => w.length)) > 12 ? 'huge long' : it.ka.length > 8 ? 'huge phrase' : 'huge');
const strength = (it) => { const c = S.cards[it.id]; return h('span', { class: 'str', title: c ? `Step ${c.level} of ${STEPS.length - 1}` : 'Not met yet' }, Array.from({ length: 5 }, (_, i) => h('i', { class: c && i < Math.max(1, Math.min(5, c.level)) ? 'on' : '' }))); };

// a qvevri, the clay jar wine is made in, filled as far as the unit is learnt; letters make amber wine, words red
const JAR = 'M38 9h24v5q0 4 6 8c12 8 19 20 19 33 0 21-16 37-32 41a5 5 0 0 1-10 0C29 92 13 76 13 55c0-13 7-25 19-33q6-4 6-8Z';
let jarN = 0;
function jar(progress, u, cls) {
  const id = 'jar' + jarN++, y = 96 - 76 * progress, amber = u.items[0].type === 'l', size = Math.min(17, 92 / u.ka.length);
  return svg('svg', { viewBox: '0 0 100 118', class: `jar ${cls}${amber ? ' amber' : ''}`, 'aria-hidden': 'true' },
    svg('clipPath', { id }, svg('path', { d: JAR })), svg('path', { d: JAR, class: 'clay' }),
    progress > 0 ? svg('path', { d: `M0 ${y}q12.5-3 25 0t25 0 25 0 25 0V120H0Z`, class: 'wine', 'clip-path': `url(#${id})` }) : '',
    svg('path', { d: JAR, class: 'edge' }), svg('path', { d: 'M34 9h32', class: 'lip' }),
    svg('text', { x: 50, y: 57 + size / 3, class: 'glyph', 'font-size': size, lang: 'ka' }, u.ka), svg('text', { x: 50, y: 114, class: 'name' }, u.title));
}

/* ---------- sheets ---------- */
let sheetClean = null;
function sheet(...kids) {
  closeSheet();
  const back = document.activeElement;
  const el = h('div', { class: 'sheetwrap', onclick: (e) => { if (e.target === el) closeSheet(); } },
    h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', tabindex: '-1' }, h('button', { class: 'icon close', 'aria-label': 'Close', onclick: closeSheet }, '✕'), ...kids));
  document.body.append(el); $('.sheet', el).focus(); sheetClean = () => { el.remove(); back?.focus?.(); };
}
let padNow = null;
function closeSheet() { stop(); padNow?.destroy(); padNow = null; sheetClean?.(); sheetClean = null; }

function itemSheet(it) {
  const kids = [h('div', { class: 'hero' }, it.emoji && h('div', { class: 'emoji' }, it.emoji), it.type === 'n' && h('div', { class: 'numeral' }, it.en), ka(it.ka, big(it)), h('div', { class: 'tr' }, it.type === 'l' ? `${it.tr} · called ${latin(it.name)}` : it.tr), it.type !== 'n' && h('div', { class: 'en' }, it.en), speakBtn(it.say, true))];
  if (it.note) kids.push(h('p', { class: 'note' }, it.note));
  if (it.words) kids.push(breakdown(it));
  if (it.type === 'l') kids.push(...letterDetails(it));
  if (it.type === 'l' || it.type === 'w') {
    padNow = null; const slot = h('div');
    const open = () => { padNow = writingPad(it.ka); slot.replaceChildren(padNow.el); };
    if (it.type === 'l') { kids.push(slot); sheet(...kids); open(); play(it.say); return; }
    slot.append(h('button', { class: 'soft wide', onclick: open }, 'Write it')); kids.push(slot);
  }
  sheet(...kids); play(it.say);
}
const letterDetails = (l) => {
  const ex = ITEMS.get('w:' + l.ex);
  return [h('button', { class: 'soft wide ex', onclick: () => play(ex.say) }, h('span', {}, 'as in '), ka(ex.ka, 'mid'), h('span', {}, ` ${ex.tr}, ${ex.en} `), speaker())];
};
const breakdown = (it) => h('div', { class: 'words' }, it.words.map((w) => h('button', { onclick: () => play(w.say) }, ka(w.ka), h('span', { class: 'tr' }, w.tr), h('small', {}, w.gloss))));

/* ---------- home ---------- */
function home() {
  const due = dueItems(S.cards, now()), unit = currentUnit(S.cards), fresh = unit ? newItems(S.cards, unit).slice(0, 5) : [];
  const n = streak(S.days, now()), known = Object.keys(S.cards).length;
  const plan = [due.length && `${Math.min(due.length, 15)} to review`, fresh.length && `${fresh.length} new from ${unit.title}`].filter(Boolean).join(' · ');
  const doneToday = S.days.includes(dayKey(now()));
  return h('div', {},
    h('section', { class: 'today' },
      h('div', {}, h('h2', {}, doneToday ? 'Keep going' : known ? 'Today’s practice' : 'Start here'), h('p', {}, plan || 'Nothing is due. Come back tomorrow, or play a game.')),
      plan && h('button', { class: 'primary', id: 'start', onclick: () => session({ fresh, reviews: due.slice(0, 15) }) }, 'Start'),
      h('p', { class: 'stats' }, h('span', {}, h('b', {}, String(known)), ` of ${ALL.length} met`), h('span', {}, h('b', {}, String(n)), n === 1 ? ' day in a row' : ' days in a row'))),
    h('div', { class: 'games' }, GAMES.map(([id, icon, title, text, run, best]) => h('button', { class: 'game', id: 'play-' + id, onclick: () => run() }, h('span', { class: 'emoji' }, icon), h('span', {}, h('b', {}, title), h('small', {}, best() || text))))),
    h('div', { class: 'cellar' }, UNITS.map((u) => {
      const p = unitProgress(S.cards, u);
      return h('button', { class: 'tile', 'data-unit': u.id, 'aria-label': `${u.title}, ${Math.round(p * 100)}% learnt`, onclick: () => unitSheet(u) }, jar(p, u, (u === unit ? 'here' : '') + (p > 0.55 ? ' lit' : '')));
    })),
    settings());
}
const earsText = () => { const [a, b] = Object.values(S.ears).reduce(([x, y], [r, n]) => [x + r, y + n], [0, 0]); return b ? `${Math.round((100 * a) / b)} % heard right so far` : ''; };
const GAMES = [
  ['supra', '🍷', 'The supra', 'Guests order by voice. Bring the dishes, ring up the bill.', supra, () => S.best.supra && `Best evening: ${S.best.supra} grapes`],
  ['twins', '👂', 'Twins', 'კარი or ქარი? Train your ear on the sounds English lacks.', twins, earsText],
  ['bus', '🚐', 'Marshrutka', 'A town is called. Catch its minibus by the sign.', marshrutka, () => S.best.bus && `Best run: ${S.best.bus} buses`],
  ['scenes', '💬', 'Scenes', 'Six conversations, from the taxi to the morning after.', scenesSheet, () => { const n = SCENES.filter((s) => S.best['s-' + s.id]).length; return n && `${n} of ${SCENES.length} played`; }]];
function scenesSheet() {
  sheet(h('h2', {}, 'Scenes'), h('p', {}, 'Choose what to say, then play it again from memory, out loud.'), h('div', { class: 'scenes' }, SCENES.map((s) => h('button', { id: 's-' + s.id, onclick: () => { closeSheet(); scene(s); } }, h('span', { class: 'emoji' }, s.emoji), h('b', {}, s.title), h('small', {}, ['Not played', 'Played', 'From memory'][S.best['s-' + s.id] || 0])))));
}
function unitSheet(u) {
  const fresh = newItems(S.cards, u), met = u.items.filter((i) => S.cards[i.id]);
  const go = (o) => { closeSheet(); session(o); };
  sheet(h('h2', {}, u.title, ' ', ka(u.ka)), u.tip && h('p', { class: 'note' }, u.tip),
    h('div', { class: 'row' }, fresh.length > 0 && h('button', { class: 'primary', id: 'learn', onclick: () => go({ fresh: fresh.slice(0, 5), reviews: [] }) }, `Learn ${Math.min(5, fresh.length)} new`),
      met.length > 0 && h('button', { class: fresh.length ? 'soft' : 'primary', onclick: () => go({ fresh: [], reviews: shuffle(met).slice(0, 12) }) }, 'Practise')),
    itemList(u.items));
}
const itemList = (items) => h('div', { class: 'list' }, items.map((it) => h('button', { onclick: () => itemSheet(it) },
  h('span', { class: 'emoji' }, it.type === 'l' ? '' : it.emoji || (it.type === 'p' ? '💬' : '')), h('span', { class: 'grow' }, h('b', {}, it.en), h('small', {}, it.tr)), strength(it), ka(it.ka))));
function settings() {
  const sound = h('input', { type: 'checkbox', checked: S.sound, onchange: () => { S.sound = sound.checked; save(); } });
  const tr = h('select', { onchange: () => { S.translit = tr.value; save(); } }, [['auto', 'until I know the word'], ['always', 'always'], ['never', 'never']].map(([v, t]) => h('option', { value: v, selected: S.translit === v }, t)));
  return h('section', { class: 'settings' },
    h('label', {}, sound, ' Listening exercises'), h('label', {}, 'Show Latin spelling ', tr),
    h('button', { class: 'link', onclick: exportSave }, 'Back up progress'), h('label', { class: 'link' }, 'Restore', h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: importSave })));
}
function exportSave() {
  const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(S)], { type: 'application/json' })), download: `supra-${dayKey(now())}.json` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function importSave(e) {
  try {
    const d = JSON.parse(await e.target.files[0].text());
    const ok = d && typeof d.cards === 'object' && d.cards && Array.isArray(d.days) && Object.values(d.cards).every((c) => c && [c.level, c.due, c.seen, c.missed].every(Number.isFinite) && c.level >= 0 && c.level < STEPS.length);
    if (!ok) throw new Error('not a backup');
    const have = Object.keys(S.cards).length;
    if (have && !confirm(`Replace the progress on this device (${have} met) with the backup (${Object.keys(d.cards).length} met)?`)) return;
    S.cards = Object.fromEntries(Object.entries(d.cards).filter(([id]) => ITEMS.has(id))); S.days = d.days.filter((x) => /^\d{4}-\d\d-\d\d$/.test(x)); S.best = {}; for (const k of ['supra', 'bus', ...SCENES.map((s) => 's-' + s.id)]) if (Number.isFinite(d.best?.[k])) S.best[k] = d.best[k]; S.ears = {}; for (const [k, v] of Object.entries(d.ears || {})) if (Array.isArray(v) && v.length === 2 && v.every(Number.isFinite)) S.ears[k] = v; save(); show('home'); toast('Progress restored.');
  } catch { toast('That file isn’t a Supra backup.'); }
}

/* ---------- a session ---------- */
let keys = null; export const setKeys = (f) => { keys = f; };                                                             // the keyboard handler of the open full-screen view
export function full(name) {
  stop(); const bar = h('i'), body = h('main', { class: 'stage' }), foot = h('footer', { class: 'foot' });
  const close = () => { onClose.forEach((f) => f()); stop(); padNow?.destroy(); padNow = null; el.remove(); keys = null; document.body.classList.remove('busy'); show(tab); };
  const onClose = []; const el = h('div', { class: 'full', id: name }, h('header', {}, h('button', { class: 'icon', 'aria-label': 'Close', onclick: close }, '✕'), h('div', { class: 'bar' }, bar), h('span', { class: 'count' })), body, foot);
  document.body.append(el); document.body.classList.add('busy');
  return { el, body, foot, close, onClose, progress: (p) => { bar.style.width = `${p * 100}%`; }, count: $('.count', el) };
}

function session({ fresh, reviews }) {
  unlock();
  const v = full('session'), queue = buildSession({ fresh, reviews, cards: S.cards, sound: S.sound });
  const isNew = new Set(fresh.map((i) => i.id)), saved = new Set();
  if (fresh.length) { const u = UNITS.find((x) => x.id === fresh[0].unit); if (u.tip && u.items.every((i) => !S.cards[i.id])) queue.unshift({ kind: 'tip', id: fresh[0].id }); }
  let done = 0, right = 0, asked = 0;
  if (!S.askedPersist) { S.askedPersist = true; navigator.storage?.persist?.(); save(); }

  const next = () => {
    padNow?.destroy(); padNow = null; stop(); keys = null; v.progress(done / (done + queue.length)); v.foot.replaceChildren(); v.foot.className = 'foot';
    const st = queue.shift(); if (!st) return finish();
    const it = ITEMS.get(st.id); v.body.scrollTop = 0; v.body.dataset.kind = st.kind; v.body.dataset.id = st.id;
    (st.kind === 'meet' ? meet : st.kind === 'tip' ? tip : EX[st.kind])(it, (ok) => answered(st, it, ok));
  };
  const cont = (label = 'Continue', kind = '') => {
    const b = h('button', { class: 'primary wide', id: 'continue', onclick: next }, label); v.foot.append(b); v.foot.className = 'foot ' + kind; b.focus({ preventScroll: true });
    keys = (e) => { if (e.key === ' ') { e.preventDefault(); play(ITEMS.get(v.body.dataset.id).say); } };
  };
  function answered(st, it, ok) {
    asked++; done++; if (ok) right++;
    // a review counts on its first answer; something new counts once its last question is right
    const fresh1 = isNew.has(it.id);
    if (!saved.has(it.id) && (!fresh1 || (ok && !queue.some((q) => q.id === it.id)))) { record(it, ok); saved.add(it.id); }
    if (!ok) queue.splice(Math.min(queue.length, 3), 0, { kind: st.kind === 'trace' ? 'read' : st.kind, id: it.id });
    if (st.kind !== 'trace') play(it.say);
    v.foot.append(h('div', { class: 'verdict', role: 'status' }, h('b', {}, ok ? 'Right' : 'Not quite'), h('span', {}, ka(it.ka), ` ${it.tr}`, h('small', {}, it.en))));
    cont('Continue', ok ? 'good' : 'bad');
  }
  function tip(it) {
    done++; const u = UNITS.find((x) => x.id === it.unit);
    v.body.replaceChildren(h('div', { class: 'hero' }, svg('svg', { viewBox: '0 0 100 104', class: 'tipjar', 'aria-hidden': 'true' }, svg('path', { d: JAR, class: 'clay' }), svg('path', { d: 'M34 9h32', class: 'lip' })), h('h2', {}, u.title), ka(u.ka, 'mid')), h('p', { class: 'tip' }, u.tip)); cont('Go on');
  }
  function meet(it) {
    done++;
    v.body.replaceChildren(h('p', { class: 'ask' }, { l: 'A new letter', w: 'A new word', p: 'A new phrase', n: 'A new number' }[it.type]),
      h('div', { class: 'hero' }, it.emoji && h('div', { class: 'emoji' }, it.emoji), it.type === 'n' && h('div', { class: 'numeral' }, it.en), ka(it.ka, big(it)), h('div', { class: 'tr' }, it.type === 'l' ? `${it.tr} · called ${latin(it.name)}` : it.tr), it.type !== 'n' && h('div', { class: 'en' }, it.en), speakBtn(it.say, true)),
      it.words && it.words.length > 1 ? breakdown(it) : '', ...(it.type === 'l' ? letterDetails(it).filter(Boolean) : []), it.note ? h('p', { class: 'note' }, it.note) : '');
    play(it.say); cont('Got it');
  }

  // four answers. `face` draws an answer, `prompt` the question
  const pick = (ask, prompt, face, hear) => (it, answer) => {
    const opts = choices(it, S.cards); let over = false;
    const btns = opts.map((o, i) => h('button', { class: 'opt', 'data-id': o.id, onclick: () => choose(i) }, h('kbd', {}, String(i + 1)), face(o)));
    const choose = (i) => {
      if (over || !opts[i]) return; over = true;
      const ok = opts[i].id === it.id; btns[i].classList.add(ok ? 'good' : 'bad'); btns[opts.indexOf(it)].classList.add('good'); btns.forEach((b) => (b.disabled = true)); answer(ok);
    };
    v.body.replaceChildren(h('p', { class: 'ask' }, ask), prompt(it), h('div', { class: 'opts' + (it.type === 'p' || it.type === 'l' ? ' one' : '') }, btns));
    if (hear) play(it.say);
    keys = (e) => { if (/^[1-4]$/.test(e.key)) choose(e.key - 1); if (hear && e.key === ' ') { e.preventDefault(); play(it.say); } };
  };
  const enFace = (o) => (o.type === 'l' ? h('span', {}, h('b', {}, o.tr), h('small', {}, o.en)) : h('span', {}, o.emoji ? h('span', { class: 'emoji' }, o.emoji) : '', o.type === 'n' ? h('b', { class: 'numeral' }, o.en) : o.en));
  const kaFace = (o) => h('span', {}, ka(o.ka, 'mid'), o.type !== 'l' && showTr(o) ? h('small', { class: 'tr' }, o.tr) : '');
  const EX = {
    read: pick('What does this say?', (it) => h('div', { class: 'hero' }, ka(it.ka, big(it)), it.type !== 'l' && showTr(it) && h('div', { class: 'tr' }, it.tr)), enFace),
    listen: (it, a) => pick(it.type === 'l' ? 'Which letter is this?' : 'What do you hear?', (x) => h('div', { class: 'hero' }, speakBtn(x.say, true), h('button', { class: 'link', onclick: () => { queue.unshift({ kind: 'read', id: x.id }); S.sound = false; for (const q of queue) if (q.kind === 'listen') q.kind = 'read'; save(); toast('Listening is off. Turn it back on under Learn.'); next(); } }, 'Can’t listen now')), it.type === 'l' ? kaFace : enFace, true)(it, a),
    recall: pick('How do you say it?', (it) => h('div', { class: 'hero' }, it.emoji && h('div', { class: 'emoji' }, it.emoji), h('div', { class: 'en big' }, it.en)), kaFace),
    spell: (it, a) => { const { letters, tiles } = spellTiles(it); tileGame(it, a, 'Spell it', letters, tiles, ''); },
    arrange: (it, a) => {
      const own = it.words.map((w) => w.ka), other = shuffle(ALL.filter((o) => o.words && o.id !== it.id).flatMap((o) => o.words.map((w) => w.ka)).filter((w) => !own.includes(w)));
      tileGame(it, a, 'Put it together', own, shuffle([...own, ...new Set(other)].slice(0, own.length + 2)), ' ');
    },
    trace: (it, a) => {
      let tries = 0, over = false; const end = (ok) => { if (over) return; over = true; a(ok); };
      const pad = padNow = writingPad(it.ka, { onDone: () => end(true), onTry: (r) => { if (!r.ok && ++tries >= 4) end(false); } });
      v.body.replaceChildren(h('p', { class: 'ask' }, 'Write ', h('b', {}, it.tr), ` (${latin(it.name)})`), pad.el); play(it.say);
    },
    key: (it, a) => { v.body.replaceChildren(h('p', { class: 'ask' }, S.sound ? 'Type the number you hear' : 'Type this number'), h('div', { class: 'hero' }, S.sound ? speakBtn(it.say, true) : ka(it.ka, 'huge phrase')), keypad((n) => a(n === it.n))); if (S.sound) play(it.say); },
  };
  function tileGame(it, answer, ask, want, tiles, glue) {
    const chosen = []; let over = false;
    const out = ka('', 'built' + (glue ? ' phrase' : '')), check = h('button', { class: 'primary wide', id: 'check', disabled: true, onclick: () => submit() }, 'Check');
    const btns = tiles.map((t, i) => h('button', { class: 'lt', 'data-t': t, onclick: () => { if (over) return; chosen.push(i); btns[i].disabled = true; draw(); } }, ka(t)));
    const undo = () => { if (over || !chosen.length) return; btns[chosen.pop()].disabled = false; draw(); };
    const draw = () => { out.textContent = chosen.map((i) => tiles[i]).join(glue) || '\u00a0'; check.disabled = !chosen.length; };
    const submit = () => { if (over || !chosen.length) return; over = true; btns.forEach((b) => (b.disabled = true)); check.remove(); const ok = chosen.map((i) => tiles[i]).join(glue) === want.join(glue); out.classList.add(ok ? 'good' : 'bad'); answer(ok); };
    v.body.replaceChildren(h('p', { class: 'ask' }, ask), h('div', { class: 'hero small' }, it.emoji && h('div', { class: 'emoji' }, it.emoji), h('div', { class: 'en big' }, it.en), showTr(it) && h('div', { class: 'tr' }, it.tr), speakBtn(it.say)),
      h('div', { class: 'build' }, out, h('button', { class: 'icon', 'aria-label': 'Take back the last one', onclick: undo }, '⌫')), h('div', { class: 'tiles' }, btns));
    v.foot.append(check); draw(); keys = (e) => { if (e.key === 'Backspace') undo(); if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') { e.preventDefault(); submit(); } };
  }
  function finish() {
    v.progress(1); v.body.dataset.kind = 'done'; const met = [...isNew].map((id) => ITEMS.get(id));
    v.body.replaceChildren(h('div', { class: 'hero' }, ka('ყოჩაღ!', 'huge'), h('div', { class: 'tr' }, 'q’ochagh!'), h('div', { class: 'en' }, 'Bravo')),
      h('p', { class: 'ask' }, `${right} of ${asked} right.`, met.length ? ` ${met.length} new, back for review tomorrow.` : ''), met.length ? itemListPlain(met) : '');
    play('ყოჩაღ!'); v.foot.append(h('button', { class: 'primary wide', id: 'done', onclick: v.close }, 'Done'));
  }
  const itemListPlain = (xs) => h('div', { class: 'list' }, xs.map((it) => h('button', { onclick: () => play(it.say) }, h('span', { class: 'grow' }, h('b', {}, it.en), h('small', {}, it.tr)), ka(it.ka))));
  next();
}

export function keypad(onEnter, max = 6) {
  let s = ''; let over = false; const out = h('span', { class: 'typed' });
  const draw = () => { out.textContent = s ? grouped(parseDigits(s)) : '\u00a0'; };
  const press = (k) => { if (over) return; if (k === 'ok') { if (!s) return; over = true; onEnter(Number(s)); return; } s = k === 'del' ? s.slice(0, -1) : (s + k).slice(0, max); draw(); };
  const b = (k, t, cls = '') => h('button', { class: cls, 'data-k': k, 'aria-label': k === 'del' ? 'Delete' : k === 'ok' ? 'Enter' : k, onclick: () => press(k) }, t);
  keys = (e) => { const d = e.key; if (/^\d$/.test(d)) press(d); if (e.key === 'Backspace') press('del'); if (e.key === 'Enter' && s) { e.preventDefault(); press('ok'); } };
  draw();
  return h('div', { class: 'keypad' }, out, h('div', { class: 'keys' }, [...'123456789'].map((d) => b(d, d)), b('del', '⌫', 'soft'), b('0', '0'), b('ok', '✓', 'primary')));
}

/* ---------- letters ---------- */
function letters() {
  return h('div', {}, h('p', { class: 'intro' }, 'Thirty-three letters, one sound each, no capitals, written left to right. Tap one to hear its name and write it.'),
    h('div', { class: 'grid' }, [...ALPHABET].map((c) => ITEMS.get('l:' + c)).map((l) => h('button', { class: S.cards[l.id] ? 'met' : '', onclick: () => itemSheet(l) }, ka(l.ka, 'mid'), h('small', {}, l.tr)))));
}

/* ---------- words and phrases ---------- */
const fold = (s) => s.toLowerCase().replace(/['’?!,]/g, '');
function words() {
  const box = h('input', { type: 'search', placeholder: 'Search in English, Georgian or Latin', 'aria-label': 'Search', id: 'search', oninput: () => draw() }), out = h('div');
  const draw = () => {
    const q = fold(box.value.trim()), hit = (i) => (i.type === 'w' || i.type === 'p') && (!q || [i.en, i.tr, i.ka].some((s) => fold(s).includes(q)));
    out.replaceChildren(...UNITS.map((u) => [u, u.items.filter(hit)]).filter(([, xs]) => xs.length).map(([u, xs]) => h('section', {}, h('h3', {}, u.title), itemList(xs))));
    if (!out.children.length) out.append(h('p', { class: 'intro' }, 'Nothing here by that name.'));
  };
  draw(); return h('div', {}, box, out);
}

/* ---------- numbers ---------- */
function numbers() {
  const out = h('div', { class: 'hero' }), inp = h('input', { type: 'text', inputmode: 'numeric', value: '75', maxlength: 7, 'aria-label': 'A number up to 999,999', id: 'num', oninput: () => draw() });
  const draw = () => {
    const n = Math.min(999999, parseDigits(inp.value)), s = sayNumber(n);
    out.replaceChildren(h('div', { class: 'numeral' }, grouped(n)), ka(s.ka, big(s)), h('div', { class: 'tr' }, s.tr), speakBtn(s.clips, true), bunches(n % 100), h('div', { class: 'words' }, s.parts.map(([t, v, clip]) => h('button', { onclick: () => play(clip) }, ka(t), h('span', { class: 'tr' }, latin(t)), h('small', {}, v)))));
  };
  draw();
  const drill = (t, max, step = 1) => h('button', { class: 'soft', 'data-max': max, onclick: () => numberDrill(max, step) }, t);
  return h('div', {}, h('p', { class: 'intro' }, 'Up to a hundred, Georgian counts in twenties: 75 is three twenties and fifteen. Type any number to see it taken apart.'), inp, out,
    h('h3', {}, 'Listen and type'), h('div', { class: 'row' }, drill('0–10', 10), drill('0–20', 20), drill('0–99', 99), drill('0–999', 999), drill('Prices', 500, 5)));
}
// 0..99 as bunches of twenty grapes and the loose ones
function bunches(n) {
  if (n < 21) return '';
  const bunch = (k) => svg('svg', { viewBox: '0 0 60 62', class: 'bunch', 'aria-hidden': 'true' }, svg('path', { d: 'M30 10V1M30 5q8-6 14 0-7 4-14 0', class: 'stalk' }),
    ...[6, 5, 4, 3, 2].flatMap((c, row) => Array.from({ length: c }, (_, i) => [30 + (i - (c - 1) / 2) * 9.4, 15 + row * 9.4])).slice(0, k).map(([cx, cy]) => svg('circle', { cx, cy, r: 4.7 })));
  return h('div', { class: 'bunches', role: 'img', 'aria-label': `${Math.floor(n / 20)} bunches of twenty and ${n % 20}` }, Array.from({ length: Math.floor(n / 20) }, () => bunch(20)), n % 20 ? h('span', { class: 'plus' }, '+') : '', n % 20 ? bunch(n % 20) : '');
}
function numberDrill(max, step) {
  unlock(); const v = full('drill'), N = 10; let i = 0, right = 0, last = -1;
  const next = () => {
    stop(); keys = null; v.progress(i / N); v.foot.replaceChildren(); v.foot.className = 'foot';
    if (i === N) { practised(); v.body.replaceChildren(h('div', { class: 'hero' }, h('div', { class: 'numeral' }, `${right} of ${N}`), ka(right > 7 ? 'ყოჩაღ!' : 'კარგი', 'huge phrase'), h('div', { class: 'en' }, right > 7 ? 'Bravo' : 'Good. Once more?'))); v.foot.append(h('button', { class: 'soft wide', onclick: () => { v.close(); numberDrill(max, step); } }, 'Again'), h('button', { class: 'primary wide', id: 'done', onclick: v.close }, 'Done')); return; }
    let n; do n = step > 1 ? step * (1 + Math.floor(Math.random() * (max / step))) : Math.floor(Math.random() * (max + 1)); while (n === last); last = n;
    const s = sayNumber(n), clips = step > 1 ? [...s.clips, 'ლარი'] : s.clips; v.body.dataset.n = n;
    v.body.replaceChildren(h('p', { class: 'ask' }, step > 1 ? 'How many lari?' : 'Which number?'), h('div', { class: 'hero small' }, speakBtn(clips, true)), keypad((x) => {
      const ok = x === n; if (ok) right++; i++; play(clips);
      v.foot.className = 'foot ' + (ok ? 'good' : 'bad'); const b = h('button', { class: 'primary wide', id: 'continue', onclick: next }, 'Continue');
      v.foot.append(h('div', { class: 'verdict', role: 'status' }, h('b', {}, ok ? 'Right' : 'Not quite'), h('span', {}, h('b', {}, grouped(n)), ' ', ka(s.ka), h('small', {}, s.parts.map((p) => p[1]).join(' ')))), b); b.focus({ preventScroll: true });
    }));
    keys = ((k) => (e) => { if (e.key === ' ') { e.preventDefault(); play(clips); } else k(e); })(keys); play(clips);
  };
  next();
}

/* ---------- tabs and keys ---------- */
const VIEWS = { home, letters, words, numbers };
let tab = 'home';
function show(name) {
  tab = name; $('#view').replaceChildren(VIEWS[name]()); window.scrollTo(0, 0);
  for (const b of document.querySelectorAll('nav button')) b.setAttribute('aria-current', b.dataset.tab === name ? 'page' : 'false');
}
for (const b of document.querySelectorAll('nav button')) b.addEventListener('click', () => { stop(); show(b.dataset.tab); });
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape' && sheetClean) { closeSheet(); return; }
  if (keys && !e.target.matches('input,select')) keys(e);
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && !document.body.classList.contains('busy') && !sheetClean && tab === 'home') show('home'); });
show(VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'home');
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
