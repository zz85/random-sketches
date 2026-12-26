// node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as C from './core.js';
import { judge } from './write.js';

const T = new Date(2026, 5, 10, 12).getTime(), DAY = 864e5;
const seeded = (s) => () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

test('data: the 33 letters in order, Georgian only, whole records', () => {
  assert.equal(C.ALPHABET, 'აბგდევზთიკლმნოპჟრსტუფქღყშჩცძწჭხჯჰ');
  assert.equal(C.ALL.filter((i) => i.type === 'l').length, 33);
  for (const it of C.ALL) {
    assert.match(it.ka, /^[ა-ჰ ,?!]+$/, it.id); assert.match(it.tr, /^[a-z' ,?!]+$/, it.id); assert.ok(it.en && it.say, it.id);
    if (it.type === 'l') { assert.ok(C.ITEMS.get('w:' + it.ex)?.ka.includes(it.ka), it.id); assert.ok(it.name.startsWith(it.ka), it.name); }
  }
  assert.ok(C.DISHES.every(Boolean));
});
test('romanisation is the national one', () => {
  for (const [a, b] of [['გამარჯობა', 'gamarjoba'], ['წყალი', "ts'q'ali"], ['ხაჭაპური', "khach'ap'uri"], ['თბილისი', 'tbilisi'], ['ჟურნალი', 'zhurnali'], ['ღვინო', 'ghvino']]) assert.equal(C.latin(a), b);
});
test('letter units: every word uses only letters met so far', () => {
  const met = new Set();
  for (const u of C.UNITS.filter((u) => u.id.startsWith('abc'))) {
    u.items.filter((i) => i.type === 'l').forEach((l) => met.add(l.ka));
    for (const w of u.items.filter((i) => i.type === 'w')) for (const c of w.ka) assert.ok(met.has(c), `${w.ka} needs ${c}`);
  }
  assert.equal(met.size, 33);
});
test('numbers count in twenties', () => {
  const say = (n) => C.sayNumber(n).ka;
  for (const [n, s] of [[0, 'ნული'], [8, 'რვა'], [20, 'ოცი'], [21, 'ოცდაერთი'], [30, 'ოცდაათი'], [40, 'ორმოცი'], [55, 'ორმოცდათხუთმეტი'], [75, 'სამოცდათხუთმეტი'], [80, 'ოთხმოცი'], [99, 'ოთხმოცდაცხრამეტი'], [100, 'ასი'], [101, 'ას ერთი'], [160, 'ას სამოცი'], [800, 'რვაასი'], [1000, 'ათასი'], [1991, 'ათას ცხრაას ოთხმოცდათერთმეტი'], [2000, 'ორი ათასი'], [2026, 'ორი ათას ოცდაექვსი'], [100000, 'ასი ათასი']]) assert.equal(say(n), s);
  assert.equal(C.grouped(1234567), '1,234,567');
  for (let n = 0; n < 100; n++) {                                             // the parts shown add up
    const sum = C.sayNumber(n).parts.filter((p) => p[1] !== 'and').reduce((s, p) => s + p[1].split(' × ').reduce((a, b) => a * b, 1), 0); assert.equal(sum, n);
  }
});
test('every clip the app can play is recorded, also slowly', () => {
  const idx = JSON.parse(fs.readFileSync(new URL('./audio.json', import.meta.url))), size = fs.statSync(new URL('./audio.bin', import.meta.url)).size;
  const need = new Set([...C.allClips(), 'ყოჩაღ!', 'კარგი', 'გმადლობთ', 'გაუმარჯოს!', 'გზა მშვიდობისა', 'ლარი']), r = seeded(3);
  for (let n = 0; n < 1000; n++) { const s = C.sayNumber(n); [...s.clips, ...s.parts.map((p) => p[2])].forEach((c) => need.add(c)); }
  for (let n = 1000; n < 1e6; n += 997) { const s = C.sayNumber(n); [...s.clips, ...s.parts.map((p) => p[2])].forEach((c) => need.add(c)); }
  for (let i = 0; i < 300; i++) C.sayOrder(C.supraRound(i % 8, r).order).clips.forEach((c) => need.add(c));
  assert.deepEqual([...need].filter((k) => !idx[k] || !idx['~' + k]), []);
  for (const [at, len] of Object.values(idx)) assert.ok(len > 200 && at + len <= size);
});
test('schedule: climbs when due, drops on a miss, early practice does not climb', () => {
  let c = C.grade(null, true, T); assert.equal(c.level, 1); assert.ok(c.due > T && c.due - T < DAY);
  assert.equal(C.grade(c, true, T + 1000).level, 1); assert.equal(C.grade(c, true, T + 1000).due, c.due);
  let t = T; for (const want of [2, 3, 4, 5, 6, 6]) { t = c.due + 1; c = C.grade(c, true, t); assert.equal(c.level, want); assert.ok(c.due > t); }
  assert.equal(C.grade(c, false, t).level, 4);
});
test('streak: today may still be open; the day turns at 4 am', () => {
  const k = (n) => C.dayKey(T - n * DAY);
  assert.equal(C.streak([k(0), k(1), k(2)], T), 3); assert.equal(C.streak([k(1), k(2)], T), 2); assert.equal(C.streak([k(2)], T), 0);
  assert.equal(C.dayKey(new Date(2026, 5, 11, 2).getTime()), C.dayKey(T));
});
test('choices: four, one right, none ambiguous', () => {
  const r = seeded(5);
  for (const it of C.ALL) for (let i = 0; i < 5; i++) { const o = C.choices(it, {}, 4, r); assert.equal(o.length, 4); assert.equal(o.filter((x) => x === it).length, 1); for (const f of ['en', 'tr', 'ka']) assert.equal(new Set(o.map((x) => x[f])).size, 4, `${it.id} ${f}`); }
});
test('sessions: new items are met before they are asked, and all reviews appear', () => {
  const cards = {}, rev = C.UNITS[0].items; for (const i of rev) cards[i.id] = C.grade(null, true, T - 3 * DAY);
  for (const u of C.UNITS.slice(1)) for (const sound of [true, false]) {
    const fresh = u.items.slice(0, 5), s = C.buildSession({ fresh, reviews: rev, cards, sound, r: seeded(9) });
    for (const f of fresh) { const mine = s.filter((x) => x.id === f.id); assert.equal(mine[0].kind, 'meet'); assert.equal(mine.length, 3); }
    for (const i of rev) assert.equal(s.filter((x) => x.id === i.id).length, 1);
    assert.ok(s.every((x) => x.kind && (sound || x.kind !== 'listen')));
  }
});
test('spelling tiles can spell the word and tempt with its twins', () => {
  for (const it of C.ALL.filter(C.canSpell)) { const { letters, tiles } = C.spellTiles(it), t = [...tiles]; for (const l of letters) { const i = t.indexOf(l); assert.ok(i >= 0); t.splice(i, 1); } assert.ok(t.length >= 2 && t.every((c) => !it.ka.includes(c))); }
  assert.ok(C.spellTiles(C.ITEMS.get('w:კარი')).tiles.some((c) => 'ქგ'.includes(c)));
});
test('supra: orders are on the menu and grow', () => {
  const r = seeded(7);
  for (let i = 0; i < 400; i++) { const k = i % 8, b = C.supraRound(k, r); assert.equal(new Set(b.menu).size, 6); assert.ok(b.order.every((o) => b.menu.includes(o.it) && o.n >= 1 && o.n <= 10)); assert.equal(b.order.length, k < 2 ? 1 : k < 5 ? 2 : 3); assert.ok(k < 2 ? b.price === null : b.price > 10 && b.price < 200); }
});
test('twins: sets differ in one letter of one family, and weak families come up more', () => {
  for (const f of C.TWINS) for (const set of f.sets) for (const w of set) {
    assert.ok([...f.title].includes(w.ka.match(/./)[0]) || [...w.ka].some((c) => f.title.includes(c)));
    const d = [...w.ka].filter((c, i) => c !== set[0].ka[i]); assert.equal(w.ka.length, set[0].ka.length); assert.ok(d.length === (w === set[0] ? 0 : 1) && d.every((c) => f.title.includes(c)), w.ka);
  }
  const r = seeded(2), ears = Object.fromEntries(C.TWINS.map((f) => [f.id, [50, 50]])); ears.q = [0, 50]; let q = 0, k = 0;
  for (let i = 0; i < 200; i++) for (const x of C.twinRounds(ears, null, r)) { if (x.family.id === 'q') q++; if (x.family.id === 'k') k++; } assert.ok(q > 2 * k);
  assert.ok(C.twinRounds({}, 'ts', r).every((x) => x.family.id === 'ts'));
});
test('marshrutka: three different signs, one right, faster each time but never too fast to read', () => {
  const r = seeded(4); let last = null, before = 99;
  for (let i = 0; i < 60; i++) { const b = C.busRound(i, last, r); assert.equal(new Set(b.signs).size, 3); assert.ok(b.signs.includes(b.town) && b.town !== last); assert.ok(b.seconds <= before && b.seconds >= 3.2); last = b.town; before = b.seconds; }
});
test('scenes: five turns, one right reply and two others, in Georgian', () => {
  assert.equal(new Set(C.SCENES.map((s) => s.id)).size, 6);
  for (const s of C.SCENES) { assert.equal(s.turns.length, 5); for (const t of s.turns) {
    assert.equal(t.length, 6); assert.ok(t.every(Boolean)); assert.equal(new Set(t.slice(3).map((r) => r[0])).size, 3);
    for (const ka of [t[0], ...t.slice(3).map((r) => r[0])]) assert.match(ka, /^[ა-ჰ ,.?!]+$/); for (const r of t.slice(3)) { assert.equal(r.length, 2); assert.doesNotMatch(r[1], /[ა-ჰ]/); }
  } }
});
test('handwriting: whole shape passes, half a shape and scribble do not', () => {
  const w = 60, h = 60, rect = (...rs) => { const m = new Uint8Array(w * h); for (const [x0, y0, x1, y1] of rs) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) m[y * w + x] = 1; return m; };
  const j = (ink, fat) => judge({ glyph: rect([10, 25, 50, 31]), glyphFat: rect([6, 21, 54, 35]), ink: rect(ink), inkFat: rect(fat), w, h });
  assert.equal(j([10, 27, 50, 29], [7, 22, 53, 34]).ok, true); assert.equal(j([10, 27, 25, 29], [7, 22, 28, 34]).why, 'short'); assert.equal(j([0, 0, 60, 60], [0, 0, 60, 60]).ok, false);
});
