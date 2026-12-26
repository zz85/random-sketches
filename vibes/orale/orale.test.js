import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { UNITS, ALL, ITEMS, DECK, SCENES, ORDERS, STARTS, ENDS, LINES, sayNumber, pesos, grade, knownCard, dayStart, streak, judge, plain, kindsFor, kindAt, choices, clash, tilesFor, buildSession, winningLine, loteriaDeal, ordersFor, sameOrder, totalChoices, machineRound, allClips, currentUnit, dueItems, STEPS } from './core.js';
const it = (es) => ALL.find((i) => i.es === es), DAY = 864e5, T = new Date(2026, 11, 26, 12).getTime();

test('data: ids are unique, nothing is empty, words have an article and their own picture', () => {
  assert.equal(ITEMS.size, ALL.length);
  for (const i of ALL) { assert.ok(i.es && i.en, i.id); assert.ok('wp'.includes(i.type)); assert.equal(i.es, i.es.normalize('NFC')); if (i.type === 'w') { assert.match(i.es, /^(el|la|los|las) /); assert.ok(i.emoji, i.id); } }
  assert.equal(new Set(DECK.map((i) => i.emoji)).size, DECK.length); assert.ok(UNITS.every((u) => u.tip && u.es && u.items.length >= 9));
  for (const i of ALL) for (const s of [i.es, ...i.alts]) assert.equal(s.includes('?'), s.includes('¿'), s);
});
test('scenes: five turns, one right reply and two others', () => { for (const s of SCENES) { assert.equal(s.turns.length, 5); for (const t of s.turns) { assert.equal(t.length, 6); for (const r of t.slice(3)) assert.equal(r.length, 2); assert.equal(new Set(t.slice(3).map((r) => r[0])).size, 3); } } });
test('numbers', () => {
  for (const [n, s] of [[0, 'cero'], [16, 'dieciséis'], [22, 'veintidós'], [31, 'treinta y uno'], [100, 'cien'], [101, 'ciento uno'], [555, 'quinientos cincuenta y cinco'], [999, 'novecientos noventa y nueve']]) assert.equal(sayNumber(n), s);
  assert.equal(pesos(1), 'un peso'); assert.equal(pesos(21), 'veintiún pesos'); assert.equal(pesos(131), 'ciento treinta y un pesos'); assert.equal(pesos(11), 'once pesos');
  assert.equal(new Set(Array.from({ length: 1000 }, (_, n) => sayNumber(n))).size, 1000);
});
test('schedule: climbs when due, not early; a miss drops two', () => {
  let c = grade(undefined, true, T); assert.equal(c.level, 1); assert.equal(c.due, dayStart(T) + DAY);
  assert.deepEqual([grade(c, true, T).level, grade(c, true, T).due], [1, c.due]);
  for (let k = 0; k < 9; k++) c = grade(c, true, c.due); assert.equal(c.level, STEPS.length - 1);
  assert.equal(grade(c, false, c.due).level, STEPS.length - 3); assert.equal(grade(undefined, false, T).due, T + 6e5); assert.ok(knownCard(T).due > T + 6 * DAY);
  assert.equal(streak(['2026-12-24', '2026-12-25'], T), 2); assert.equal(streak(['2026-12-24'], T), 0);
  assert.equal(currentUnit({}).id, 'hola'); assert.equal(dueItems({ [ALL[0].id]: { due: T - 1 }, [ALL[1].id]: { due: T + 1 } }, T).length, 1);
});
test('judging: accents and slips pass with a remark; endings, genders and other words do not', () => {
  const j = (es, s) => judge(it(es), s);
  for (const i of ALL) for (const s of [i.es, ...i.alts]) assert.deepEqual(judge(i, s), { ok: true, note: '' }, s);
  assert.ok(j('¿Cómo estás?', 'como estas').ok); assert.match(j('¿Cómo estás?', 'como estas').note, /accent/); assert.ok(j('Me da tres de pastor', 'deme tres de pastor').ok);
  assert.ok(j('Quiero comer', 'quirro comer').ok); assert.ok(!j('Quiero comer', 'quiere comer').ok); assert.ok(!j('Estoy cansado', 'estoy cansad').ok);
  assert.ok(j('la llave', 'llave').ok); assert.match(j('la llave', 'llave').note, /la\./); assert.ok(!j('la llave', 'el llave').ok); assert.ok(!j('el perro', 'el pero').ok);
  assert.match(j('Mañana', 'manana').note, /spelling/, 'ñ is a letter, not an accent'); assert.ok(!j('Hola', '').ok); assert.ok(!j('A la derecha', 'a la izquierda').ok);
});
test('exercises: get harder with level, choices never include another right answer', () => {
  for (const i of ALL) {
    assert.ok(!kindsFor(i, false).includes('listen')); assert.equal(kindAt(i, 6, true, () => 0.9), 'type');
    for (let k = 0; k < 5; k++) { const c = choices(i, {}); assert.equal(c.length, 4); assert.ok(c.includes(i)); for (const a of c) for (const b of c) assert.ok(a === b || !clash(a, b)); }
    const t = tilesFor(i.es); assert.deepEqual(t.right.filter((w) => !t.tiles.includes(w)), []); assert.equal(plain(t.right.join(' ')), plain(i.es));
  }
  assert.ok(clash(it('¿Cuánto cuesta?'), it('¿Cuánto es?')));
});
test('a session: every new thing is met before it is asked, and asked twice; reviews once', () => {
  const fresh = UNITS[0].items.slice(0, 7), reviews = UNITS[1].items, cards = Object.fromEntries(reviews.map((i) => [i.id, { level: 2, due: 0 }]));
  for (let k = 0; k < 30; k++) { const s = buildSession({ fresh, reviews, cards }), of = (i) => s.filter((x) => x.id === i.id).map((x) => x.kind); for (const i of fresh) { assert.equal(of(i)[0], 'meet'); assert.equal(of(i).length, 3); } for (const i of reviews) assert.equal(of(i).length, 1); }
});
test('lotería: ten lines, a full call always completes one, met words come first', () => {
  assert.equal(LINES.length, 10); assert.equal(winningLine(new Set([0, 1, 2])), null); assert.ok(winningLine(new Set([3, 6, 9, 12, 1])));
  const met = DECK.at(-1), d = loteriaDeal({ [met.id]: {} }); assert.equal(new Set(d.mine).size, 16); assert.equal(d.calls.length, 28); assert.ok(d.calls.includes(met)); assert.ok([...d.mine, ...d.hers].every((i) => d.calls.includes(i)));
});
test('the taco stand: orders say what they mean and grow; wrong plates are caught', () => {
  assert.equal(ORDERS.length, 48);
  for (const o of ORDERS) { assert.ok(o.es.includes(`${sayNumber(o.n)} de ${o.meat}`)); assert.equal(o.tops.length === 3, o.es.includes('con todo')); assert.equal(o.togo, o.es.includes('para llevar')); assert.ok(sameOrder(o, { ...o, tops: [...o.tops].reverse() })); assert.ok(!sameOrder(o, { ...o, n: o.n + 1 })); assert.ok(!sameOrder(o, { ...o, togo: !o.togo })); const c = totalChoices(o.total); assert.equal(new Set(c).size, 3); assert.ok(c.includes(o.total)); }
  const day = ordersFor(); assert.equal(new Set(day).size, 8); assert.deepEqual(day.map((o) => o.hard), [0, 0, 1, 1, 2, 2, 3, 3]);
});
test('the sentence machine: the answer is among the choices', () => { for (let k = 0; k < 200; k++) { const m = machineRound(); assert.ok(m.starts.includes(m.a) && m.ends.includes(m.b)); assert.equal(new Set(m.starts).size, 4); assert.equal(m.es.startsWith('¿'), m.es.endsWith('?')); } assert.equal(STARTS.length * ENDS.length, 120); });
test('every clip the app can ask for is recorded', () => {
  const index = JSON.parse(fs.readFileSync(new URL('./audio.json', import.meta.url))), size = fs.statSync(new URL('./audio.bin', import.meta.url)).size;
  for (const es of allClips().keys()) { assert.ok(index[es], es); assert.ok(index[es][1] > 1000 && index[es][0] + index[es][1] <= size, es); }
});
