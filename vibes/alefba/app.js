// app.js - screens: the tile wall, a session, letters, words, numbers, the bazaar.
import { h, svg, $, fa } from './dom.js';
import { UNITS, ITEMS, ALL, sayNumber, grouped, parseDigits, faDigits, grade, dueItems, newItems, currentUnit, unitProgress, streak, dayKey, buildSession, choices, spellTiles, bazaarRound, sayOrder, shuffle, STEPS } from './core.js';
import { play, stop, unlock } from './audio.js';
import { writingPad } from './pad.js';

/* ---------- saved on the device ---------- */
const KEY = 'alefba-v1';
const S = { cards: {}, days: [], sound: true, translit: 'auto', bazaarBest: 0 };
try { Object.assign(S, JSON.parse(localStorage.getItem(KEY)) || {}); } catch { /* start fresh */ }
let saveFailed = false;
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { if (!saveFailed) toast('Progress can’t be saved in this browser.'); saveFailed = true; } }
const now = () => Date.now();
function record(it, right) {
  S.cards[it.id] = grade(S.cards[it.id], right, now());
  const d = dayKey(now()); if (!S.days.includes(d)) S.days.push(d);
  save();
}

/* ---------- small parts ---------- */
function toast(t) { const e = h('div', { class: 'toast', role: 'status' }, t); document.body.append(e); setTimeout(() => e.remove(), 3200); }
const speaker = () => svg('svg', { viewBox: '0 0 24 24', width: 24, height: 24, 'aria-hidden': 'true', class: 'spk' }, svg('path', { d: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z', fill: 'currentColor' }), svg('path', { d: 'M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' }));
const speakBtn = (keys, big) => h('span', { class: 'say' + (big ? ' big' : '') },
  h('button', { class: 'icon', 'aria-label': 'Listen', title: 'Listen (space)', onclick: () => play(keys) }, speaker()),
  h('button', { class: 'icon', 'aria-label': 'Listen slowly', title: 'Slowly', onclick: () => play(keys, { slow: true }) }, 'slow'));
const showTr = (it) => S.translit === 'always' || (S.translit === 'auto' && (S.cards[it.id]?.level || 0) < 2);
const glyphForms = (l) => [['alone', l.fa], ['start', l.joins ? l.fa + 'ـ' : l.fa], ['middle', 'ـ' + l.fa + (l.joins ? 'ـ' : '')], ['end', 'ـ' + l.fa]];
const strength = (it) => { const c = S.cards[it.id]; return h('span', { class: 'str', title: c ? `Step ${c.level} of ${STEPS.length - 1}` : 'Not met yet' }, Array.from({ length: 5 }, (_, i) => h('i', { class: c && i < Math.max(1, Math.min(5, c.level)) ? 'on' : '' }))); };

function star(progress, label, title, cls) {
  const pts = Array.from({ length: 16 }, (_, k) => { const r = k % 2 ? 38.3 : 50, a = (k * Math.PI) / 8; return `${(50 + r * Math.cos(a)).toFixed(2)},${(50 + r * Math.sin(a)).toFixed(2)}`; }).join(' ');
  const id = 'c' + Math.random().toString(36).slice(2);
  const t = svg('text', { x: 50, y: 53, class: 'glyph', direction: 'rtl', lang: 'fa' }, label), u = svg('text', { x: 50, y: 70, class: 'name' }, title);
  return svg('svg', { viewBox: '0 0 100 100', class: 'star ' + cls, 'aria-hidden': 'true' },
    svg('clipPath', { id }, svg('rect', { x: 0, y: 100 - 100 * progress, width: 100, height: 100 })),
    svg('polygon', { points: pts, class: 'base' }), svg('polygon', { points: pts, class: 'glaze', 'clip-path': `url(#${id})` }), svg('polygon', { points: pts, class: 'edge' }), t, u);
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
  const kids = [h('div', { class: 'hero' }, it.emoji && h('div', { class: 'emoji' }, it.emoji), fa(it.type === 'n' ? it.digits : it.fa, 'huge'), it.type === 'n' && fa(it.fa, 'mid'), h('div', { class: 'tr' }, it.tr), h('div', { class: 'en' }, it.en), speakBtn(it.tr, true))];
  if (it.note) kids.push(h('p', { class: 'note' }, it.note));
  if (it.words) kids.push(breakdown(it));
  if (it.type === 'l') kids.push(...letterDetails(it));
  if (it.type === 'l' || it.type === 'w') {
    padNow = null; const slot = h('div');
    const open = () => { padNow = writingPad(it.fa); slot.replaceChildren(padNow.el); };
    if (it.type === 'l') { kids.push(slot); sheet(...kids); open(); play(it.tr); return; }
    slot.append(h('button', { class: 'soft wide', onclick: open }, 'Write it')); kids.push(slot);
  }
  sheet(...kids); play(it.tr);
}
const letterDetails = (l) => {
  const ex = ITEMS.get('w:' + l.ex);
  return [h('div', { class: 'forms' }, glyphForms(l).map(([n, g]) => h('div', {}, fa(g, 'form'), h('small', {}, n)))),
    !l.joins && h('p', { class: 'note' }, 'Never joins the letter after it, so the next one starts afresh.'),
    ex && h('button', { class: 'soft wide ex', onclick: () => play(ex.tr) }, h('span', {}, 'as in '), fa(ex.fa, 'mid'), h('span', {}, ` ${ex.tr}, ${ex.en} `), speaker())];
};
const breakdown = (it) => h('div', { class: 'words', dir: 'rtl' }, it.words.map((w) => h('button', { onclick: () => play(w.tr) }, fa(w.fa), h('span', { dir: 'ltr', class: 'tr' }, w.tr), h('small', { dir: 'ltr' }, w.gloss))));

/* ---------- home ---------- */
function home() {
  const due = dueItems(S.cards, now()), unit = currentUnit(S.cards), fresh = unit ? newItems(S.cards, unit).slice(0, 5) : [];
  const n = streak(S.days, now()), known = Object.keys(S.cards).length;
  const plan = [due.length && `${Math.min(due.length, 15)} to review`, fresh.length && `${fresh.length} new from ${unit.title}`].filter(Boolean).join(' · ');
  const doneToday = S.days.includes(dayKey(now()));
  return h('div', {},
    h('section', { class: 'today' },
      h('div', {}, h('h2', {}, doneToday ? 'Keep going' : known ? 'Today’s practice' : 'Start here'), h('p', {}, plan || 'Nothing is due. Come back tomorrow, or run the bazaar.')),
      plan && h('button', { class: 'primary', id: 'start', onclick: () => session({ fresh, reviews: due.slice(0, 15) }) }, 'Start'),
      h('p', { class: 'stats' }, h('span', {}, h('b', {}, String(known)), ` of ${ALL.length} met`), h('span', {}, h('b', {}, String(n)), n === 1 ? ' day in a row' : ' days in a row'))),
    h('div', { class: 'wall' }, UNITS.map((u) => {
      const p = unitProgress(S.cards, u);
      return h('button', { class: 'tile', 'data-unit': u.id, 'aria-label': `${u.title}, ${Math.round(p * 100)}% learnt`, onclick: () => unitSheet(u) }, star(p, u.fa, u.title, (u === unit ? 'here ' : '') + (p > 0.62 ? 'lit' : '')));
    })),
    h('button', { class: 'soft wide stall', onclick: () => bazaar() }, h('span', { class: 'emoji' }, '🧺'), h('span', {}, h('b', {}, 'The bazaar'), h('small', {}, S.bazaarBest ? `Best day: ${S.bazaarBest} coins` : 'Run a fruit stall: listen, count, take the money'))),
    settings());
}
function unitSheet(u) {
  const fresh = newItems(S.cards, u), met = u.items.filter((i) => S.cards[i.id]);
  const go = (o) => { closeSheet(); session(o); };
  sheet(h('h2', {}, u.title, ' ', fa(u.fa)),
    h('div', { class: 'row' }, fresh.length > 0 && h('button', { class: 'primary', id: 'learn', onclick: () => go({ fresh: fresh.slice(0, 5), reviews: [] }) }, `Learn ${Math.min(5, fresh.length)} new`),
      met.length > 0 && h('button', { class: fresh.length ? 'soft' : 'primary', onclick: () => go({ fresh: [], reviews: shuffle(met).slice(0, 12) }) }, 'Practise')),
    itemList(u.items));
}
const itemList = (items) => h('div', { class: 'list' }, items.map((it) => h('button', { onclick: () => itemSheet(it) },
  h('span', { class: 'emoji' }, it.type === 'l' ? '' : it.emoji || (it.type === 'p' ? '💬' : it.digits || '')), h('span', { class: 'grow' }, h('b', {}, it.en), h('small', {}, it.tr)), strength(it), fa(it.fa))));
function settings() {
  const sound = h('input', { type: 'checkbox', checked: S.sound, onchange: () => { S.sound = sound.checked; save(); } });
  const tr = h('select', { onchange: () => { S.translit = tr.value; save(); } }, [['auto', 'until I know the word'], ['always', 'always'], ['never', 'never']].map(([v, t]) => h('option', { value: v, selected: S.translit === v }, t)));
  return h('section', { class: 'settings' },
    h('label', {}, sound, ' Listening exercises'), h('label', {}, 'Show Latin spelling ', tr),
    h('button', { class: 'link', onclick: exportSave }, 'Back up progress'), h('label', { class: 'link' }, 'Restore', h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: importSave })));
}
function exportSave() {
  const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(S)], { type: 'application/json' })), download: `alefba-${dayKey(now())}.json` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function importSave(e) {
  try {
    const d = JSON.parse(await e.target.files[0].text());
    const ok = d && typeof d.cards === 'object' && d.cards && Array.isArray(d.days) && Object.values(d.cards).every((c) => c && [c.level, c.due, c.seen, c.missed].every(Number.isFinite) && c.level >= 0 && c.level < STEPS.length);
    if (!ok) throw new Error('not a backup');
    const have = Object.keys(S.cards).length;
    if (have && !confirm(`Replace the progress on this device (${have} met) with the backup (${Object.keys(d.cards).length} met)?`)) return;
    S.cards = Object.fromEntries(Object.entries(d.cards).filter(([id]) => ITEMS.has(id))); S.days = d.days.filter((x) => /^\d{4}-\d\d-\d\d$/.test(x)); S.bazaarBest = Number(d.bazaarBest) || 0; save(); show('home'); toast('Progress restored.');
  } catch { toast('That file isn’t an Alefba backup.'); }
}

/* ---------- a session ---------- */
let keys = null;                                                             // the keyboard handler of the open full-screen view
function full(name) {
  stop(); const bar = h('i'), body = h('main', { class: 'stage' }), foot = h('footer', { class: 'foot' });
  const close = () => { stop(); padNow?.destroy(); padNow = null; el.remove(); keys = null; document.body.classList.remove('busy'); show(tab); };
  const el = h('div', { class: 'full', id: name }, h('header', {}, h('button', { class: 'icon', 'aria-label': 'Close', onclick: close }, '✕'), h('div', { class: 'bar' }, bar), h('span', { class: 'count' })), body, foot);
  document.body.append(el); document.body.classList.add('busy');
  return { el, body, foot, close, progress: (p) => { bar.style.width = `${p * 100}%`; }, count: $('.count', el) };
}

function session({ fresh, reviews }) {
  unlock();
  const v = full('session'), queue = buildSession({ fresh, reviews, cards: S.cards, sound: S.sound });
  const isNew = new Set(fresh.map((i) => i.id)), saved = new Set();
  let done = 0, right = 0, asked = 0;
  if (!S.askedPersist) { S.askedPersist = true; navigator.storage?.persist?.(); save(); }

  const next = () => {
    padNow?.destroy(); padNow = null; stop(); keys = null; v.progress(done / (done + queue.length)); v.foot.replaceChildren(); v.foot.className = 'foot';
    const st = queue.shift(); if (!st) return finish();
    const it = ITEMS.get(st.id); v.body.scrollTop = 0; v.body.dataset.kind = st.kind; v.body.dataset.id = st.id;
    (st.kind === 'meet' ? meet : EX[st.kind])(it, (ok) => answered(st, it, ok));
  };
  const cont = (label = 'Continue', kind = '') => {
    const b = h('button', { class: 'primary wide', id: 'continue', onclick: next }, label); v.foot.append(b); v.foot.className = 'foot ' + kind; b.focus({ preventScroll: true });
    keys = (e) => { if (e.key === ' ') { e.preventDefault(); play(ITEMS.get(v.body.dataset.id).tr); } };
  };
  function answered(st, it, ok) {
    asked++; done++; if (ok) right++;
    // a review counts on its first answer; something new counts once its last question is right
    const fresh1 = isNew.has(it.id);
    if (!saved.has(it.id) && (!fresh1 || (ok && !queue.some((q) => q.id === it.id)))) { record(it, ok); saved.add(it.id); }
    if (!ok) queue.splice(Math.min(queue.length, 3), 0, { kind: st.kind === 'trace' ? 'read' : st.kind, id: it.id });
    if (st.kind !== 'trace') play(it.tr);
    v.foot.append(h('div', { class: 'verdict', role: 'status' }, h('b', {}, ok ? 'Right' : 'Not quite'), h('span', {}, fa(it.type === 'n' ? it.digits : it.fa), ` ${it.tr}`, h('small', {}, it.en))));
    cont('Continue', ok ? 'good' : 'bad');
  }
  function meet(it) {
    done++;
    v.body.replaceChildren(h('p', { class: 'ask' }, { l: 'A new letter', w: 'A new word', p: 'A new phrase', n: 'A new number' }[it.type]),
      h('div', { class: 'hero' }, it.emoji && h('div', { class: 'emoji' }, it.emoji), fa(it.type === 'n' ? it.digits : it.fa, 'huge' + (it.type === 'p' ? ' phrase' : '')), it.type === 'n' && fa(it.fa, 'mid'), h('div', { class: 'tr' }, it.tr), h('div', { class: 'en' }, it.en), speakBtn(it.tr, true)),
      it.words && it.words.length > 1 ? breakdown(it) : '', ...(it.type === 'l' ? letterDetails(it).filter(Boolean) : []), it.note ? h('p', { class: 'note' }, it.note) : '');
    play(it.tr); cont('Got it');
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
    if (hear) play(it.tr);
    keys = (e) => { if (/^[1-4]$/.test(e.key)) choose(e.key - 1); if (hear && e.key === ' ') { e.preventDefault(); play(it.tr); } };
  };
  const enFace = (o) => (o.type === 'l' ? h('span', {}, h('b', {}, o.tr), h('small', {}, o.en)) : h('span', {}, o.emoji ? h('span', { class: 'emoji' }, o.emoji) : '', o.type === 'n' ? h('b', {}, o.n, h('small', {}, showTr(o) ? o.tr : '')) : o.en));
  const faFace = (o) => h('span', {}, fa(o.type === 'n' ? o.digits : o.fa, 'mid'), o.type !== 'l' && showTr(o) ? h('small', { class: 'tr' }, o.tr) : '');
  const EX = {
    read: pick('What does this say?', (it) => h('div', { class: 'hero' }, fa(it.type === 'n' ? it.digits : it.fa, 'huge' + (it.type === 'p' ? ' phrase' : '')), it.type !== 'l' && it.type !== 'n' && showTr(it) && h('div', { class: 'tr' }, it.tr)), enFace),
    listen: (it, a) => pick(it.type === 'l' ? 'Which letter is this?' : 'What do you hear?', (x) => h('div', { class: 'hero' }, speakBtn(x.tr, true), h('button', { class: 'link', onclick: () => { queue.unshift({ kind: 'read', id: x.id }); S.sound = false; for (const q of queue) if (q.kind === 'listen') q.kind = 'read'; save(); toast('Listening is off. Turn it back on under Learn.'); next(); } }, 'Can’t listen now')), it.type === 'l' ? faFace : enFace, true)(it, a),
    recall: pick('How do you say it?', (it) => h('div', { class: 'hero' }, it.emoji && h('div', { class: 'emoji' }, it.emoji), h('div', { class: 'en big' }, it.en)), (o) => (o.type === 'n' ? h('span', {}, fa(o.fa, 'mid'), showTr(o) ? h('small', { class: 'tr' }, o.tr) : '') : faFace(o))),
    spell: (it, a) => { const { letters, tiles } = spellTiles(it); tileGame(it, a, 'Spell it', letters, tiles, ''); },
    arrange: (it, a) => {
      const own = it.words.map((w) => w.fa), other = shuffle(ALL.filter((o) => o.words && o.id !== it.id).flatMap((o) => o.words.map((w) => w.fa)).filter((w) => !own.includes(w)));
      tileGame(it, a, 'Put it together, from the right', own, shuffle([...own, ...new Set(other)].slice(0, own.length + 2)), ' ');
    },
    trace: (it, a) => {
      let tries = 0, over = false; const end = (ok) => { if (over) return; over = true; a(ok); };
      const pad = padNow = writingPad(it.fa, { onDone: () => end(true), onTry: (r) => { if (!r.ok && ++tries >= 4) end(false); } });
      v.body.replaceChildren(h('p', { class: 'ask' }, 'Write ', h('b', {}, it.tr)), pad.el); play(it.tr);
    },
    key: (it, a) => { v.body.replaceChildren(h('p', { class: 'ask' }, S.sound ? 'Type the number you hear' : 'Type this number'), h('div', { class: 'hero' }, S.sound ? speakBtn(it.tr, true) : h('div', {}, fa(it.fa, 'huge'))), keypad((n) => a(n === it.n))); if (S.sound) play(it.tr); },
  };
  function tileGame(it, answer, ask, want, tiles, glue) {
    const chosen = []; let over = false;
    const out = fa('', 'built' + (glue ? ' phrase' : '')), check = h('button', { class: 'primary wide', id: 'check', disabled: true, onclick: () => submit() }, 'Check');
    const btns = tiles.map((t, i) => h('button', { class: 'lt', 'data-t': t, onclick: () => { if (over) return; chosen.push(i); btns[i].disabled = true; draw(); } }, fa(t)));
    const undo = () => { if (over || !chosen.length) return; btns[chosen.pop()].disabled = false; draw(); };
    const draw = () => { out.textContent = chosen.map((i) => tiles[i]).join(glue) || '\u00a0'; check.disabled = !chosen.length; };
    const submit = () => { if (over || !chosen.length) return; over = true; btns.forEach((b) => (b.disabled = true)); check.remove(); const ok = chosen.map((i) => tiles[i]).join(glue) === want.join(glue); out.classList.add(ok ? 'good' : 'bad'); answer(ok); };
    v.body.replaceChildren(h('p', { class: 'ask' }, ask), h('div', { class: 'hero small' }, it.emoji && h('div', { class: 'emoji' }, it.emoji), h('div', { class: 'en big' }, it.en), h('div', { class: 'tr' }, it.tr), speakBtn(it.tr)),
      h('div', { class: 'build' }, out, h('button', { class: 'icon', 'aria-label': 'Take back the last one', onclick: undo }, '⌫')), h('div', { class: 'tiles', dir: 'rtl' }, btns));
    v.foot.append(check); draw(); keys = (e) => { if (e.key === 'Backspace') undo(); if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') { e.preventDefault(); submit(); } };
  }
  function finish() {
    v.progress(1); v.body.dataset.kind = 'done'; const met = [...isNew].map((id) => ITEMS.get(id));
    v.body.replaceChildren(h('div', { class: 'hero' }, fa('آفرین!', 'huge'), h('div', { class: 'tr' }, 'âfarin'), h('div', { class: 'en' }, 'Well done')),
      h('p', { class: 'ask' }, `${right} of ${asked} right.`, met.length ? ` ${met.length} new, back for review tomorrow.` : ''), met.length ? itemListPlain(met) : '');
    v.foot.append(h('button', { class: 'primary wide', id: 'done', onclick: v.close }, 'Done'));
  }
  const itemListPlain = (xs) => h('div', { class: 'list' }, xs.map((it) => h('button', { onclick: () => play(it.tr) }, h('span', { class: 'grow' }, h('b', {}, it.en), h('small', {}, it.tr)), fa(it.fa))));
  next();
}

function keypad(onEnter, max = 7) {
  let s = ''; let over = false; const out = fa('', 'typed');
  const draw = () => { out.textContent = s ? grouped(parseDigits(s)) : '\u00a0'; };
  const press = (k) => { if (over) return; if (k === 'ok') { if (!s) return; over = true; onEnter(Number(s)); return; } s = k === 'del' ? s.slice(0, -1) : (s + k).slice(0, max); draw(); };
  const b = (k, t, cls = '') => h('button', { class: cls, 'data-k': k, 'aria-label': k === 'del' ? 'Delete' : k === 'ok' ? 'Enter' : k, onclick: () => press(k) }, t);
  keys = (e) => { const d = e.key.replace(/[۰-۹]/, (c) => c.charCodeAt(0) - 0x6f0); if (/^\d$/.test(d)) press(d); if (e.key === 'Backspace') press('del'); if (e.key === 'Enter' && s) { e.preventDefault(); press('ok'); } };
  draw();
  return h('div', { class: 'keypad' }, out, h('div', { class: 'keys' }, [...'123456789'].map((d) => b(d, fa(faDigits(d)))), b('del', '⌫', 'soft'), b('0', fa('۰')), b('ok', '✓', 'primary')));
}

/* ---------- letters ---------- */
function letters() {
  const all = ALL.filter((i) => i.type === 'l'), order = 'ابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی';
  return h('div', {}, h('p', { class: 'intro' }, 'Persian runs right to left, and letters join like handwriting, so most have a different shape at the start, middle and end. Tap one to hear it and write it.'),
    h('div', { class: 'grid', dir: 'rtl' }, [...order].map((c) => all.find((l) => l.fa === c)).map((l) => h('button', { class: S.cards[l.id] ? 'met' : '', onclick: () => itemSheet(l) }, fa(l.fa, 'mid'), h('small', { dir: 'ltr' }, l.tr)))));
}

/* ---------- words and phrases ---------- */
const fold = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’-]/g, '').replace(/[\u200c؟،]/g, '').replace(/ي/g, 'ی').replace(/ك/g, 'ک');
function words() {
  const box = h('input', { type: 'search', placeholder: 'Search in English, Persian or Latin', 'aria-label': 'Search', id: 'search', oninput: () => draw() }), out = h('div');
  const draw = () => {
    const q = fold(box.value.trim()), hit = (i) => (i.type === 'w' || i.type === 'p') && (!q || [i.en, i.tr, i.fa].some((s) => fold(s).includes(q)));
    out.replaceChildren(...UNITS.map((u) => [u, u.items.filter(hit)]).filter(([, xs]) => xs.length).map(([u, xs]) => h('section', {}, h('h3', {}, u.title), itemList(xs))));
    if (!out.children.length) out.append(h('p', { class: 'intro' }, 'Nothing here by that name.'));
  };
  draw(); return h('div', {}, box, out);
}

/* ---------- numbers ---------- */
function numbers() {
  const out = h('div', { class: 'hero' }), inp = h('input', { type: 'text', inputmode: 'numeric', value: '1404', maxlength: 7, 'aria-label': 'A number up to 999,999', id: 'num', oninput: () => draw() });
  const draw = () => {
    const n = Math.min(999999, parseDigits(inp.value)), s = sayNumber(n);
    out.replaceChildren(fa(grouped(n), 'huge'), h('div', { class: 'tr' }, s.tr), fa(s.fa), speakBtn(s.clips, true), h('div', { class: 'words', dir: 'rtl' }, s.parts.map(([v, f, t]) => h('button', { onclick: () => play(t) }, fa(f), h('span', { class: 'tr', dir: 'ltr' }, t), h('small', {}, faDigits(v))))));
  };
  draw();
  const drill = (t, max, step = 1) => h('button', { class: 'soft', 'data-max': max, onclick: () => numberDrill(max, step) }, t);
  return h('div', {}, h('p', { class: 'intro' }, 'Digits read left to right, as in English. Everything is joined with o, "and": 25 is bist o panj. Type any number to hear it.'), inp, out,
    h('h3', {}, 'Listen and type'), h('div', { class: 'row' }, drill('0–10', 10), drill('0–20', 20), drill('0–99', 99), drill('0–999', 999), drill('Prices', 900000, 5000)));
}
function numberDrill(max, step) {
  unlock(); const v = full('drill'), N = 10; let i = 0, right = 0, last = -1;
  const next = () => {
    stop(); keys = null; v.progress(i / N); v.foot.replaceChildren(); v.foot.className = 'foot';
    if (i === N) { v.body.replaceChildren(h('div', { class: 'hero' }, fa(`${faDigits(right)} از ${faDigits(N)}`, 'huge'), h('div', { class: 'en' }, `${right} of ${N} right`))); v.foot.append(h('button', { class: 'primary wide', onclick: v.close }, 'Done')); return; }
    let n; do n = step * (Math.floor(Math.random() * (max / step + (step > 1 ? 0 : 1))) + (step > 1 ? 1 : 0)); while (n === last); last = n;
    const s = sayNumber(n), clips = step > 1 ? [...s.clips, 'tuman'] : s.clips; v.body.dataset.n = n;
    v.body.replaceChildren(h('p', { class: 'ask' }, step > 1 ? 'What’s the price?' : 'Which number?'), h('div', { class: 'hero small' }, speakBtn(clips, true)), keypad((x) => {
      const ok = x === n; if (ok) right++; i++; play(clips);
      v.foot.className = 'foot ' + (ok ? 'good' : 'bad'); const b = h('button', { class: 'primary wide', id: 'continue', onclick: next }, 'Continue');
      v.foot.append(h('div', { class: 'verdict', role: 'status' }, h('b', {}, ok ? 'Right' : 'Not quite'), h('span', {}, fa(grouped(n)), ` ${s.tr}`)), b); b.focus({ preventScroll: true });
    }));
    play(clips);
  };
  next();
}

/* ---------- the bazaar ---------- */
function bazaar() {
  unlock(); const v = full('bazaar'), N = 8, FACES = ['👵', '👨‍🌾', '🧕', '🧔', '👩‍🎓', '👴', '👷', '👩‍🍳']; let i = 0, coins = 0;
  const faces = shuffle(FACES);
  const next = () => {
    stop(); keys = null; v.progress(i / N); v.count.textContent = `🪙 ${coins}`; v.foot.replaceChildren(); v.foot.className = 'foot';
    if (i === N) return finish();
    const R = bazaarRound(i), said = sayOrder(R.order), basket = new Map(); let pay = 5, helped = 0;
    v.body.dataset.order = JSON.stringify(R.order.map((o) => [o.it.id, o.n])); v.body.dataset.price = R.price || '';
    const help = h('div', { class: 'helptext' }), worth = h('span', { class: 'worth' });
    const cost = () => { worth.textContent = `pays ${pay}`; };
    const hint = h('button', { class: 'link', onclick: () => { helped++; pay = Math.max(1, pay - 2); cost(); help.replaceChildren(helped === 1 ? h('div', { class: 'tr' }, said.tr) : fa(said.fa)); if (helped > 1) { help.prepend(h('div', { class: 'tr' }, said.tr)); hint.remove(); } } }, 'Help');
    const customer = (keysToPlay, extra, help) => h('div', { class: 'customer' }, h('div', { class: 'face' }, faces[i % faces.length]), h('div', { class: 'bubble' }, speakBtn(keysToPlay), extra, h('div', { class: 'row' }, worth, help)));
    const goods = R.goods.map((it) => {
      const n = h('b', { class: 'n' }), less = h('button', { class: 'less', hidden: true, 'aria-label': `One ${it.en} less`, onclick: () => add(-1) }, '−');
      const add = (d) => { const c = Math.max(0, Math.min(12, (basket.get(it.id) || 0) + d)); if (c) basket.set(it.id, c); else basket.delete(it.id); n.textContent = c ? faDigits(c) : ''; less.hidden = !c; give.disabled = !basket.size; };
      return h('div', { class: 'good1' }, h('button', { class: 'crate', 'data-id': it.id, 'aria-label': it.en, onclick: () => add(1) }, h('span', { class: 'emoji' }, it.emoji), fa(it.fa), n), less);
    });
    const give = h('button', { class: 'primary wide', id: 'give', disabled: true, onclick: () => {
      const ok = R.order.length === basket.size && R.order.every((o) => basket.get(o.it.id) === o.n);
      if (!ok) { pay = 0; result(false, said.clips, h('span', {}, R.order.map((o) => `${o.n} × ${o.it.emoji} `), h('small', {}, said.tr))); return; }
      if (R.price) money(); else result(true, null, h('span', {}, said.tr));
    } }, 'be-farmâyid (here you are)');
    v.body.replaceChildren(customer(said.clips, help, hint), h('div', { class: 'crates' }, goods)); v.foot.append(give); cost(); play(said.clips);
    keys = (e) => { if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); play(said.clips); } };
    function money() {
      const p = sayNumber(R.price), clips = [...p.clips, 'tuman']; pay += 2; v.foot.replaceChildren(); v.body.dataset.stage = 'money';
      v.body.replaceChildren(h('p', { class: 'ask' }, 'They name the price. Ring it up, in toman.'), customer(clips, ''), keypad((x) => { delete v.body.dataset.stage; const ok = x === R.price; if (!ok) pay = 1; result(ok, clips, h('span', {}, fa(grouped(R.price)), h('small', {}, `${p.tr} tuman`))); })); cost(); play(clips);
    }
    function result(ok, again, detail) {
      coins += pay; i++; v.count.textContent = `🪙 ${coins}`; v.foot.replaceChildren(h('div', { class: 'verdict', role: 'status' }, h('b', {}, ok ? `mamnun! +${pay}` : pay ? `Not quite. +${pay}` : 'Not what they asked for'), detail)); v.foot.className = 'foot ' + (ok ? 'good' : 'bad');
      v.body.querySelectorAll('.crates button, .keypad button').forEach((b) => (b.disabled = true)); const b = h('button', { class: 'primary wide', id: 'continue', onclick: next }, 'Next customer'); v.foot.append(b); b.focus({ preventScroll: true }); play(ok ? 'mamnun' : again || said.clips);
    }
  };
  function finish() {
    const best = coins > S.bazaarBest; if (best) { S.bazaarBest = coins; save(); }
    v.body.replaceChildren(h('div', { class: 'hero' }, h('div', { class: 'emoji' }, '🧺'), fa('خسته نباشید', 'huge phrase'), h('div', { class: 'tr' }, 'khaste na-bâshid'), h('div', { class: 'en' }, `Shop’s closed: ${coins} coins${best ? ', your best day' : `. Best: ${S.bazaarBest}`}`)));
    play('khaste na-bâshid'); v.foot.append(h('button', { class: 'soft wide', onclick: () => { v.close(); bazaar(); } }, 'Open again'), h('button', { class: 'primary wide', id: 'done', onclick: v.close }, 'Done'));
  }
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
