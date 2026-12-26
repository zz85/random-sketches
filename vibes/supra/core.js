// core.js - the parts with no DOM: numbers, the review schedule, lessons, exercises and the games' rules.
import { NUM, UNITS, ITEMS, ALL, ALPHABET, DISHES, TWINS, TOWNS, SCENES, latin, clipOf } from './data.js';

/* ---------- numbers ---------- */

const stem = (w) => w.replace(/ი$/, '');                                     // the -i goes when something follows
// 0..99, counted in twenties: 55 is orm-ots-da-tkhutmet'i, two twenties and fifteen
export function twenties(n) {
  if (n <= 20) return NUM[n][0];
  const rest = n % 20, base = NUM[n - rest][0];
  return rest ? stem(base) + 'და' + NUM[rest][0] : base;
}
// 0..999,999 -> { ka, tr, parts: [[text, value or sum, recording]], clips: keys into the audio }
export function sayNumber(n) {
  const clips = [], parts = [];
  const push = (m, last) => {                                                // m < 1000
    const h = m - (m % 100), t = m % 100;
    if (h) { const w = t || !last ? stem(NUM[h][0]) : NUM[h][0]; clips.push(w); parts.push([w, String(h), w]); }
    if (!t && (h || !last)) return;
    clips.push(twenties(t));
    if (t > 20 && t % 20) { const b = NUM[t - (t % 20)][0]; parts.push([stem(b), t < 40 ? '20' : `${Math.floor(t / 20)} × 20`, b], ['და', 'and', 'და'], [NUM[t % 20][0], String(t % 20), NUM[t % 20][0]]); }
    else parts.push([twenties(t), t > 20 ? `${t / 20} × 20` : String(t), twenties(t)]);
  };
  const th = Math.floor(n / 1000), rest = n % 1000;
  if (th > 1) push(th, true);
  if (th) { const w = rest ? 'ათას' : 'ათასი'; clips.push(w); parts.push([w, '1000', w]); }
  if (rest || !th) push(rest, true);
  const ka = clips.join(' ');
  return { ka, tr: latin(ka), parts, clips };
}
export const grouped = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ',');
export const parseDigits = (s) => Number(String(s).replace(/\D/g, ''));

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

export const canSpell = (it) => it.type === 'w' && !/\s/.test(it.ka) && it.ka.length > 1;
export const canArrange = (it) => it.type === 'p' && it.words.length > 1;

// exercise kinds from easy to hard. listen: hear and choose the meaning; read: see it and choose
// the meaning; recall: from English to Georgian; spell: letter tiles; arrange: word tiles;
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
  const clash = (a, b) => a.id === b.id || a.en === b.en || a.tr === b.tr || a.ka === b.ka || a.say === b.say;
  const near = (o) => (o.unit === it.unit ? 0 : cards[o.id] ? 1 : 3) + (it.type === 'n' ? Math.min(3, Math.abs(o.n - it.n) / 20) : 0) + r() * 1.5;
  const out = [];
  for (const [, o] of ALL.filter((o) => o.type === it.type).map((o) => [near(o), o]).sort((a, b) => a[0] - b[0])) {
    if (out.length === n - 1) break;
    if (!clash(o, it) && !out.some((x) => clash(x, o))) out.push(o);
  }
  return shuffle([it, ...out], r);
}

// sounds that are easily taken for each other
export const FAMILIES = ['კქგ', 'ტთდ', 'პფბ', 'წცძ', 'ჭჩჯ', 'ყხღ', 'სშ', 'ზჟ', 'უო', 'ვმ'];
// letters to spell with: the word's own, the twins of its hard sounds, and a few others
export function spellTiles(it, r = Math.random) {
  const letters = [...it.ka], own = new Set(letters);
  const twins = shuffle(FAMILIES.filter((f) => [...f].some((c) => own.has(c))).flatMap((f) => [...f]).filter((c) => !own.has(c)), r);
  const extra = [...new Set([...twins.slice(0, 2), ...shuffle([...ALPHABET].filter((c) => !own.has(c)), r)])].slice(0, Math.max(2, 7 - letters.length));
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

/* ---------- the supra: guests order, then the bill ---------- */

// Guest number `i` (0-based). Orders grow from one dish to three, and later there is a bill in lari.
export function supraRound(i, r = Math.random) {
  const kinds = i < 2 ? 1 : i < 5 ? 2 : 3, max = i < 3 ? 5 : 10;
  const menu = shuffle(DISHES, r).slice(0, 6), order = menu.slice(0, kinds).map((it) => ({ it, n: 1 + rnd(r, max) }));
  return { menu: shuffle(menu, r), order, price: i < 2 ? null : i < 5 ? 11 + rnd(r, 50) : 21 + rnd(r, 179) };
}
export function sayOrder(order) {
  const clips = [], ka = [];
  order.forEach(({ it, n }, i) => { if (i && i === order.length - 1) { clips.push('და'); ka.push('და'); } clips.push(NUM[n][0], it.ka); ka.push(`${NUM[n][0]} ${it.ka}`); });
  clips.push('თუ შეიძლება');
  const text = order.length > 2 ? ka[0] + ', ' + ka.slice(1).join(' ') : ka.join(' ');
  return { clips, ka: text + ', თუ შეიძლება', tr: latin(text) + ', tu sheidzleba' };
}

/* ---------- twins: which of two or three near sounds was it? ---------- */

export const TWIN_ROUNDS = 12;
// Families missed most come up most. ears: { family: [right, asked] }
export function twinRounds(ears = {}, only = null, r = Math.random) {
  const fams = TWINS.filter((f) => !only || f.id === only), out = [];
  const weight = (f) => { const [a, b] = ears[f.id] || [0, 0]; return 1 + 3 * (1 - (a + 1) / (b + 2)); };
  while (out.length < TWIN_ROUNDS) {
    let x = r() * fams.reduce((s, f) => s + weight(f), 0), f = fams[0];
    for (const g of fams) { f = g; if ((x -= weight(g)) < 0) break; }
    const set = f.sets[rnd(r, f.sets.length)];
    out.push({ family: f, set, at: rnd(r, set.length) });
  }
  return out;
}

/* ---------- marshrutka: catch the minibus that was called ---------- */

// Bus round `i`: three signs, the one called, and how many seconds they take to pass.
export function busRound(i, last = null, r = Math.random) {
  const pool = TOWNS.filter((t) => t !== last), town = pool[rnd(r, pool.length)];
  const alike = (t) => { let n = 0; for (const c of new Set(t.ka)) if (town.ka.includes(c)) n++; return n / t.ka.length + (Math.abs(t.ka.length - town.ka.length) < 2 ? 0.5 : 0); };
  const rest = shuffle(TOWNS.filter((t) => t !== town), r); if (i >= 5) rest.sort((a, b) => alike(b) - alike(a));     // later the signs look alike
  return { town, signs: shuffle([town, ...rest.slice(0, i >= 5 ? 5 : 2).slice(0, 2)], r), seconds: Math.max(3.2, 9 * 0.93 ** i) };
}

/* ---------- every recording the app can ask for ---------- */
export function allClips() {
  const s = new Set(['და', 'თუ შეიძლება', 'ათას', 'ლარი', 'ყოჩაღ!', 'გმადლობთ', 'გაუმარჯოს!']);
  for (const it of ALL) { s.add(it.say); if (it.words) for (const w of it.words) s.add(w.say); }
  for (let n = 0; n < 100; n++) s.add(twenties(n));
  for (let h = 100; h < 1000; h += 100) { s.add(NUM[h][0]); s.add(stem(NUM[h][0])); }
  for (const f of TWINS) for (const set of f.sets) for (const w of set) s.add(w.ka);
  for (const t of TOWNS) s.add(t.ka);
  for (const c of SCENES) for (const [npc, , , right] of c.turns) { s.add(npc); s.add(right[0]); }
  return [...s];
}
export { UNITS, ITEMS, ALL, TWINS, TOWNS, SCENES, DISHES, ALPHABET, latin, clipOf };
