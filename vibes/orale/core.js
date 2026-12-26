// core.js - the parts with no DOM: numbers, the review schedule, judging answers, lessons, games.
import { UNITS, ITEMS, ALL, DECK, STARTS, ENDS, machine, SCENES, MEATS, TOPS, DRINKS } from './data.js';

/* ---------- numbers ---------- */
const LOW = 'cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete dieciocho diecinueve veinte veintiuno veintidós veintitrés veinticuatro veinticinco veintiséis veintisiete veintiocho veintinueve'.split(' ');
const TENS = ',,,treinta,cuarenta,cincuenta,sesenta,setenta,ochenta,noventa'.split(',');
const HUND = ',ciento,doscientos,trescientos,cuatrocientos,quinientos,seiscientos,setecientos,ochocientos,novecientos'.split(',');
export function sayNumber(n) {                                               // 0..999
  if (n < 30) return LOW[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ' y ' + LOW[n % 10] : '');
  return n === 100 ? 'cien' : HUND[Math.floor(n / 100)] + (n % 100 ? ' ' + sayNumber(n % 100) : '');
}
// before a noun the final uno shortens: veintiún pesos, treinta y un pesos
export const pesos = (n) => sayNumber(n).replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un') + (n === 1 ? ' peso' : ' pesos');
export const PRICES = Array.from({ length: 60 }, (_, i) => (i < 20 ? 105 + i * 5 : i < 40 ? 210 + (i - 20) * 15 : 520 + (i - 40) * 24));
export const NUMBER_LEVELS = [['0 to 20', Array.from({ length: 21 }, (_, i) => i)], ['20 to 100', Array.from({ length: 81 }, (_, i) => i + 20)], ['Prices to 999', PRICES]];

/* ---------- the review schedule ---------- */
// A ladder: a right answer when due climbs one step, a miss drops two. Days until the next look.
export const STEPS = [0, 1, 3, 7, 16, 35, 90];
export const KNOWN = 3;                                                      // where "I know this already" starts
const RETRY = 10 * 60e3;
const addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };   // by calendar, so clock changes don't shift it
export function dayStart(t) { const d = new Date(t); if (d.getHours() < 4) d.setDate(d.getDate() - 1); d.setHours(4, 0, 0, 0); return d.getTime(); }   // the day turns at 4 am
export function dayKey(t) { const d = new Date(dayStart(t)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
export const knownCard = (now) => ({ level: KNOWN, due: addDays(dayStart(now), STEPS[KNOWN]), seen: 1, missed: 0 });
export function grade(card, right, now) {
  card ||= { level: 0, due: 0, seen: 0, missed: 0 };
  const due = card.due <= now;
  const level = right ? (due ? Math.min(card.level + 1, STEPS.length - 1) : card.level) : Math.max(0, card.level - 2);
  const next = right && !due ? card.due                                      // early practice doesn't move it
    : level === 0 ? now + RETRY : addDays(dayStart(now), STEPS[level]);
  return { level, due: next, seen: card.seen + 1, missed: card.missed + (right ? 0 : 1) };
}
export const dueItems = (cards, now) => ALL.filter((it) => cards[it.id]?.due <= now).sort((a, b) => cards[a.id].due - cards[b.id].due);
export const newItems = (cards, unit) => unit.items.filter((it) => !cards[it.id]);
export const currentUnit = (cards) => UNITS.find((u) => newItems(cards, u).length) || null;
// how full a unit's flag is: half for having met a thing, the rest as it reaches a week's memory
export const unitProgress = (cards, unit) => unit.items.reduce((s, it) => s + (cards[it.id] ? 0.5 + 0.5 * Math.min(cards[it.id].level, 3) / 3 : 0), 0) / unit.items.length;
export function streak(days, now) {                                          // up to today, or yesterday if today isn't done yet
  const set = new Set(days); let t = dayStart(now), n = 0;
  if (!set.has(dayKey(t))) t = addDays(t, -1);
  while (set.has(dayKey(t))) { n++; t = addDays(t, -1); }
  return n;
}

/* ---------- judging a typed or spoken answer ---------- */
const words = (s) => s.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
export const plain = (s) => words(s).join(' ').replace(/ñ/g, '\u0001').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u0001/g, 'ñ');   // ñ is a letter, not an accent
function oneOff(a, b) {                                                      // one letter added, missing, changed or two swapped
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}
const VOCAB = new Set([...ALL.flatMap((i) => [i.es, ...i.alts]), ...SCENES.flatMap((s) => s.turns.flatMap((t) => [t[0], ...t.slice(3).map((o) => o[0])]))].flatMap((s) => plain(s).split(' ')));
// A slip is forgiven in a longer word, but never in the ending (quiero / quiere, chico / chica) or when it makes another word.
const slip = (got, want) => want.length >= 5 && oneOff(got, want) && got.slice(-2) === want.slice(-2) && !VOCAB.has(got);
// -> { ok, note } where note says what to watch
export function judge(it, text) {
  const got = plain(text); let near = null;
  if (!got) return { ok: false, note: '' };
  for (const ans of [it.es, ...it.alts]) {
    const want = plain(ans);
    if (got === want) return { ok: true, note: words(text).join(' ') === words(ans).join(' ') ? '' : 'Mind the accents.' };
    const g = got.split(' '), w = want.split(' ');
    if (g.length === w.length && g.every((x, i) => x === w[i] || slip(x, w[i]))) near ||= { ok: true, note: 'Nearly: check the spelling.' };
    if (it.type === 'w' && /^(el|la|los|las) /.test(want)) {
      const [art, ...rest] = w;
      if (got === rest.join(' ')) near ||= { ok: true, note: `Right. Learn it with its article: ${art}.` };
      else if (g.length === w.length && g.slice(1).join(' ') === rest.join(' ')) near ||= { ok: false, note: `The word is right, but it’s ${art}, not ${g[0]}.` };
    }
  }
  return near || { ok: false, note: '' };
}

/* ---------- exercises ---------- */
const rnd = (r, n) => Math.floor(r() * n);
export function shuffle(xs, r = Math.random) { xs = [...xs]; for (let i = xs.length - 1; i > 0; i--) { const j = rnd(r, i + 1); [xs[i], xs[j]] = [xs[j], xs[i]]; } return xs; }
const wordCount = (it) => it.es.split(' ').length;

// From easy to hard. listen: hear it, choose the meaning (read: the same without sound); recall: choose
// the Spanish; arrange: word tiles; say: out loud from the English; type: write it.
export function kindsFor(it, sound = true) {
  const first = sound ? 'listen' : 'read';
  return it.type === 'w' ? [first, 'recall', 'say', 'type'] : wordCount(it) > 2 ? [first, 'arrange', 'say', 'type'] : [first, 'recall', 'say', 'type'];
}
export function kindAt(it, level, sound, r = Math.random) {                  // mostly the hardest it's ready for, sometimes one easier
  const k = kindsFor(it, sound);
  return k[Math.max(0, Math.min(level, k.length - 1) - (r() < 0.3 ? 1 : 0))];
}
export const clash = (a, b) => a.id === b.id || a.en.replace(/ \(.*/, '') === b.en.replace(/ \(.*/, '') || [a.es, ...a.alts].some((x) => [b.es, ...b.alts].includes(x));
export function choices(it, cards, n = 4, r = Math.random) {                 // neighbours from the same unit first, never something also right
  const near = (o) => (o.unit === it.unit ? 0 : cards[o.id] ? 1 : 3) + r() * 1.5, out = [];
  for (const [, o] of ALL.filter((o) => o.type === it.type).map((o) => [near(o), o]).sort((a, b) => a[0] - b[0])) {
    if (out.length === n - 1) break;
    if (!clash(o, it) && !out.some((x) => clash(x, o))) out.push(o);
  }
  return shuffle([it, ...out], r);
}
const EXTRA = 'el la un una de a en con sin muy mi tu es está no que por para me te'.split(' ');
export function tilesFor(es, r = Math.random) {
  const right = es.split(' '), have = new Set(right.map(plain));
  return { right, tiles: shuffle([...right, ...shuffle(EXTRA.filter((x) => !have.has(plain(x))), r).slice(0, 2)], r) };
}
// New things are met two at a time, asked soon after, and again harder at the end, with reviews between.
export function buildSession({ fresh = [], reviews = [], cards = {}, sound = true, r = Math.random }) {
  const steps = [], later = [];
  const rev = shuffle(reviews, r).map((it) => ({ kind: kindAt(it, cards[it.id].level, sound, r), id: it.id }));
  for (let i = 0; i < fresh.length; i += 2) {
    const pair = fresh.slice(i, i + 2);
    for (const it of pair) steps.push({ kind: 'meet', id: it.id });
    for (const it of shuffle(pair, r)) steps.push({ kind: kindsFor(it, sound)[0], id: it.id });
    for (const it of pair) later.push({ kind: kindsFor(it, sound)[1 + rnd(r, 2)], id: it.id });
    steps.push(...rev.splice(0, 2));
  }
  return [...steps, ...shuffle([...later, ...rev], r)];
}

/* ---------- lotería ---------- */
export const LINES = [...[0, 1, 2, 3].flatMap((i) => [[0, 1, 2, 3].map((j) => i * 4 + j), [0, 1, 2, 3].map((j) => j * 4 + i)]), [0, 5, 10, 15], [3, 6, 9, 12]];
export const winningLine = (marks) => LINES.find((l) => l.every((i) => marks.has(i))) || null;
// 28 cards: what you've met first, then the earliest words. You and Doña Lupe hold 16 each.
export function loteriaDeal(cards, r = Math.random) {
  const deck = [...shuffle(DECK.filter((i) => cards[i.id]), r), ...DECK.filter((i) => !cards[i.id])].slice(0, 28);
  return { mine: shuffle(deck, r).slice(0, 16), hers: shuffle(deck, r).slice(0, 16), calls: shuffle(deck, r) };
}

/* ---------- the taco stand ---------- */
// The orders are recorded as whole sentences, so the list is fixed; it goes from short to long.
const seeded = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const ORDERS = (() => {
  const r = seeded(7), out = [], seen = new Set(), pick = (xs) => xs[rnd(r, xs.length)];
  while (out.length < 48) {
    const hard = Math.floor(out.length / 12), n = 1 + rnd(r, hard < 2 ? 4 : 6), meat = pick(MEATS)[0];
    const top = pick(hard ? ['todo', 'cebolla', 'cilantro', 'salsa', 'nada'] : ['todo', 'nada']);
    const drink = hard >= 2 ? rnd(r, DRINKS.length) : -1, togo = hard === 3;
    const es = `${pick(['Me da', 'Quiero', 'Deme'])} ${sayNumber(n)} de ${meat}, ${top === 'todo' ? 'con todo' : 'sin ' + top}${drink >= 0 ? ', y ' + DRINKS[drink][0] : ''}${togo ? ', para llevar' : ''}, por favor.`;
    if (seen.has(es)) continue; seen.add(es);
    const tops = top === 'todo' ? TOPS.map((t) => t[0]) : top === 'nada' ? [] : TOPS.map((t) => t[0]).filter((t) => t !== top);
    out.push({ es, hard, n, meat, tops, drink, togo, total: n * 22 + (drink >= 0 ? 25 : 0) });
  }
  return out;
})();
export const ordersFor = (r = Math.random) => [0, 0, 1, 1, 2, 2, 3, 3].reduce((got, hard) => { const left = ORDERS.filter((o) => o.hard === hard && !got.includes(o)); return [...got, left[rnd(r, left.length)]]; }, []);
export const sameOrder = (o, m) => o.n === m.n && o.meat === m.meat && o.drink === m.drink && o.togo === m.togo && o.tops.length === m.tops.length && o.tops.every((t) => m.tops.includes(t));
export function totalChoices(n, r = Math.random) {                           // near misses: one ten away, tens and units swapped
  const swap = Math.floor(n / 100) * 100 + (n % 10) * 10 + (Math.floor(n / 10) % 10);
  const o = [...new Set([swap, n + 10, n - 10, n + 1].filter((x) => x !== n && x > 0))].slice(0, 2);
  return shuffle([n, ...o], r);
}

/* ---------- the sentence machine ---------- */
export function machineRound(r = Math.random) {
  const a = rnd(r, STARTS.length), b = rnd(r, ENDS.length);
  const some = (xs, i) => shuffle([i, ...shuffle(xs.map((_, k) => k).filter((k) => k !== i), r).slice(0, 3)], r);
  return { a, b, starts: some(STARTS, a), ends: some(ENDS, b), ...machine(a, b) };
}

/* ---------- every recording: Spanish text -> voice (a: the lessons, b: the people you meet) ---------- */
export function allClips() {
  const m = new Map(), add = (es, v = 'a') => { if (!m.has(es)) m.set(es, v); };
  for (const it of ALL) add(it.es);
  STARTS.forEach((_, a) => ENDS.forEach((_, b) => add(machine(a, b).es, 'a')));
  for (const s of SCENES) for (const [npc, , , right] of s.turns) { add(npc, 'b'); add(right[0], 'a'); }
  for (const o of ORDERS) { add(o.es, 'b'); add(`Son ${pesos(o.total)}`, 'a'); }
  for (let n = 0; n <= 100; n++) add(sayNumber(n));                               // voice b mumbles words said alone
  PRICES.forEach((n, i) => add(`Son ${pesos(n)}`, i % 2 ? 'a' : 'b'));
  add('¡Lotería!', 'a');
  return m;
}
export { UNITS, ITEMS, ALL, DECK, STARTS, ENDS, SCENES, MEATS, TOPS, DRINKS };
