// core.js - the parts with no DOM: numbers, the review schedule, lessons and exercises.
import { NUM, UNITS, ITEMS, ALL, GOODS, faDigits } from './data.js';

/* ---------- numbers ---------- */

// 0..999: the pieces that are said, joined by "o" (and)
function below1000(n) {
  if (NUM[n]) return [n];
  const parts = [];
  if (n >= 100) { parts.push(n - (n % 100)); n %= 100; }
  if (!n) return parts;
  if (NUM[n]) parts.push(n); else parts.push(n - (n % 10), n % 10);
  return parts;
}
// 0..999,999 -> { fa, tr, parts: [[value, fa, tr]], clips: keys into the audio }
export function sayNumber(n) {
  const th = Math.floor(n / 1000), rest = n % 1000;
  const lo = rest || !th ? below1000(rest) : [];
  const hi = th > 1 ? below1000(th) : [];
  const J = (xs, i) => xs.map((x) => NUM[x][i]).join(i ? ' o ' : ' و ');
  const side = (i) => (th ? [[J(hi, i), NUM[1000][i]].filter(Boolean).join(' ')] : []).concat(lo.length ? [J(lo, i)] : []).join(i ? ' o ' : ' و ');
  const clips = [];
  const push = (m, more) => {              // m < 1000: hundreds, then 0..99 as one recording
    const h = m - (m % 100), t = m % 100;
    if (h) clips.push(NUM[h][1] + (t || more ? ' o' : ''));
    if (t || !m) clips.push(J(below1000(t), 1) + (more ? ' o' : ''));
  };
  if (th > 1) push(th, false);
  if (th) clips.push('hezâr' + (rest ? ' o' : ''));
  if (rest || !th) push(rest, false);
  const parts = [...hi.map((x) => [x, NUM[x][0], NUM[x][1]]), ...(th ? [[1000, NUM[1000][0], NUM[1000][1]]] : []), ...lo.map((x) => [x, NUM[x][0], NUM[x][1]])];
  return { fa: side(0), tr: side(1), parts, clips };
}
export const grouped = (n) => faDigits(String(n).replace(/\B(?=(\d{3})+$)/g, '٬'));
export const parseDigits = (s) => Number(String(s).replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x6f0).replace(/\D/g, ''));

/* ---------- the review schedule ---------- */

// A ladder: a right answer when due climbs one step, a miss drops two. Days until the next look.
export const STEPS = [0, 1, 3, 7, 16, 35, 90];
const DAY = 864e5, RETRY = 10 * 60e3;
export function dayStart(t) { const d = new Date(t); if (d.getHours() < 4) d.setDate(d.getDate() - 1); d.setHours(4, 0, 0, 0); return d.getTime(); }   // the day turns at 4 am
export function dayKey(t) { const d = new Date(dayStart(t)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

export function grade(card, right, now) {
  if (!card) card = { level: 0, due: 0, seen: 0, missed: 0 };
  const due = card.due <= now;
  let level = card.level;
  if (right) { if (due) level = Math.min(level + 1, STEPS.length - 1); }
  else level = Math.max(0, level - 2);
  const next = right && !due ? card.due                                      // early practice doesn't move it
    : level === 0 ? now + RETRY : addDays(dayStart(now), STEPS[level]);
  return { level, due: next, seen: card.seen + 1, missed: card.missed + (right ? 0 : 1) };
}
function addDays(t, n) { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); }   // by calendar, so clock changes don't shift it

export const dueItems = (cards, now) => ALL.filter((it) => cards[it.id] && cards[it.id].due <= now).sort((a, b) => cards[a.id].due - cards[b.id].due);
export const newItems = (cards, unit) => unit.items.filter((it) => !cards[it.id]);
export const currentUnit = (cards) => UNITS.find((u) => newItems(cards, u).length) || null;

// how full a unit's tile is: half for having met a word, the rest as it reaches a week's memory
export const unitProgress = (cards, unit) => unit.items.reduce((s, it) => s + (cards[it.id] ? 0.5 + 0.5 * Math.min(cards[it.id].level, 3) / 3 : 0), 0) / unit.items.length;

// consecutive days up to today (or yesterday, if today hasn't been done yet)
export function streak(days, now) {
  const set = new Set(days); let t = dayStart(now), n = 0;
  if (!set.has(dayKey(t))) t = addDays(t, -1);
  while (set.has(dayKey(t))) { n++; t = addDays(t, -1); }
  return n;
}

/* ---------- exercises ---------- */

const rnd = (r, n) => Math.floor(r() * n);
export function shuffle(xs, r = Math.random) { xs = [...xs]; for (let i = xs.length - 1; i > 0; i--) { const j = rnd(r, i + 1); [xs[i], xs[j]] = [xs[j], xs[i]]; } return xs; }

export const canSpell = (it) => it.type === 'w' && !/[\s\u200c]/.test(it.fa) && [...it.fa.replace(/\u064b/g, '')].length > 1;
export const canArrange = (it) => it.type === 'p' && it.words.length > 1;

// exercise kinds from easy to hard. listen: hear and choose the meaning; read: see it and choose
// the meaning; recall: from English to Persian; spell: letter tiles; arrange: word tiles;
// trace: write it; key: type the number.
export function kindsFor(it, sound = true) {
  const k = { l: ['read', 'listen', 'trace'], w: ['read', 'listen', 'recall', 'spell'], p: ['listen', 'read', 'arrange', 'recall'], n: ['read', 'listen', 'recall', 'key'] }[it.type];
  return k.filter((x) => (sound || x !== 'listen') && (x !== 'spell' || canSpell(it)) && (x !== 'arrange' || canArrange(it)));
}
export function kindAt(it, level, sound, r = Math.random) {
  const k = kindsFor(it, sound);
  return k[Math.min(k.length - 1, Math.max(0, Math.min(level, k.length) - rnd(r, 2)))];
}

// wrong answers: the same type, nothing that could also be right, neighbours from the same unit first
export function choices(it, cards, n = 4, r = Math.random) {
  const clash = (a, b) => a.id === b.id || a.en === b.en || a.tr === b.tr || a.fa === b.fa;
  const near = (o) => (o.unit === it.unit ? 0 : cards[o.id] ? 1 : 3) + (it.type === 'n' ? Math.min(3, Math.abs(o.n - it.n) / 20) : 0) + r() * 1.5;
  const out = [];
  for (const [, o] of ALL.filter((o) => o.type === it.type).map((o) => [near(o), o]).sort((a, b) => a[0] - b[0])) {
    if (out.length === n - 1) break;
    if (!clash(o, it) && !out.some((x) => clash(x, o))) out.push(o);
  }
  return shuffle([it, ...out], r);
}

export function spellTiles(it, r = Math.random) {
  const letters = [...it.fa.replace(/\u064b/g, '')];
  const extra = shuffle([...'ابپتدرسشکگلمنوهیخزف'].filter((c) => !letters.includes(c)), r).slice(0, Math.max(2, 6 - letters.length));
  return { letters, tiles: shuffle([...letters, ...extra], r) };
}

// The steps of a session. New items are met two at a time, asked soon after, then asked again
// harder at the end; reviews are mixed in between.
export function buildSession({ fresh = [], reviews = [], cards = {}, sound = true, r = Math.random }) {
  const steps = [], later = [];
  const rev = shuffle(reviews, r).map((it) => ({ kind: kindAt(it, cards[it.id].level, sound, r), id: it.id }));
  for (let i = 0; i < fresh.length; i += 2) {
    const pair = fresh.slice(i, i + 2);
    for (const it of pair) steps.push({ kind: 'meet', id: it.id });
    for (const it of shuffle(pair, r)) steps.push({ kind: kindsFor(it, sound)[0], id: it.id });
    for (const it of pair) { const k = kindsFor(it, sound); later.push({ kind: k[Math.min(k.length - 1, 1 + rnd(r, k.length - 1))], id: it.id }); }
    steps.push(...rev.splice(0, 2));
  }
  return [...steps, ...shuffle([...later, ...rev], r)];
}

/* ---------- the bazaar ---------- */

// Customer number `i` (0-based). Orders grow from one thing to three, and later they name a price.
export function bazaarRound(i, r = Math.random) {
  const kinds = i < 2 ? 1 : i < 5 ? 2 : 3, max = i < 3 ? 5 : 10;
  const goods = shuffle(GOODS, r).slice(0, 6);
  const order = goods.slice(0, kinds).map((it) => ({ it, n: 1 + rnd(r, max) }));
  const step = i < 5 ? 10000 : 5000, top = i < 5 ? 9 : 60;
  return { goods: shuffle(goods, r), order, price: i < 2 ? null : step * (1 + rnd(r, top)) };
}
export const count = (n) => (n === 1 ? 'yek' : NUM[n][1] + ' tâ');         // "tâ" counts things
export function sayOrder(order) {
  const clips = [], tr = [], fa = [];
  order.forEach(({ it, n }, i) => {
    clips.push((i ? 'o ' : '') + count(n), it.tr);
    tr.push(`${count(n)} ${it.tr}`); fa.push(`${NUM[n][0]}${n > 1 ? ' تا' : ''} ${it.fa}`);
  });
  return { clips, tr: tr.join(' o '), fa: fa.join(' و ') };
}

/* ---------- every recording the app can ask for ---------- */
export function allClips() {
  const m = new Map();                                                       // tr -> fa (the final h/e needs the spelling)
  const add = (tr, fa) => { if (!m.has(tr)) m.set(tr, fa); };
  for (const it of ALL) { add(it.tr, it.fa); if (it.words) for (const w of it.words) add(w.tr, w.fa); }
  for (let n = 0; n < 100; n++) { const s = sayNumber(n); add(s.tr, s.fa); }
  for (let h = 100; h < 1000; h += 100) { add(NUM[h][1], NUM[h][0]); add(NUM[h][1] + ' o', NUM[h][0] + ' و'); }
  add('hezâr', 'هزار'); add('hezâr o', 'هزار و'); add('tuman', 'تومن');
  for (let n = 1; n <= 10; n++) { const f = NUM[n][0] + (n > 1 ? ' تا' : ''); add(count(n), f); add('o ' + count(n), 'و ' + f); }
  return m;
}
export { UNITS, ITEMS, ALL, faDigits };
