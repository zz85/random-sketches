// node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as C from './core.js';
import { GOODS, NUM } from './data.js';
import { judge, parts, fit } from './write.js';
import { phonemes } from './tools/clips.mjs';

const T = new Date(2026, 5, 10, 12).getTime(), DAY = 864e5;
const seeded = (s) => () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

test('data: 32 letters, Persian code points, whole records', () => {
  const L = C.ALL.filter((i) => i.type === 'l');
  assert.equal(L.map((l) => l.fa).sort().join(''), [...'ابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی'].sort().join(''));
  for (const it of C.ALL) {
    assert.doesNotMatch(it.fa, /[يكىة٠-٩]/, 'Arabic code point in ' + it.id);
    assert.ok(it.tr && it.en, it.id);
    assert.match(it.tr, /^[a-zâ' ?,-]+$/, it.id);
    if (it.type === 'l') assert.ok(C.ITEMS.get('w:' + it.ex).fa.replace('آ', 'ا').includes(it.fa), it.id);
  }
  assert.ok(GOODS.every(Boolean));
});
test('letter units: every word uses only letters met so far', () => {
  const met = new Set([...'آًئ']);
  for (const u of C.UNITS.filter((u) => u.id.startsWith('abc'))) {
    u.items.filter((i) => i.type === 'l').forEach((l) => met.add(l.fa));
    for (const w of u.items.filter((i) => i.type === 'w')) for (const c of w.fa) assert.ok(met.has(c), `${w.fa} needs ${c}`);
  }
});
test('numbers', () => {
  const say = (n) => C.sayNumber(n).tr;
  assert.equal(say(0), 'sefr'); assert.equal(say(25), 'bist o panj'); assert.equal(say(100), 'sad'); assert.equal(say(101), 'sad o yek');
  assert.equal(say(1000), 'hezâr'); assert.equal(say(1404), 'hezâr o chahârsad o chahâr'); assert.equal(say(250000), 'devist o panjâh hezâr');
  assert.equal(C.sayNumber(999999).fa, 'نهصد و نود و نه هزار و نهصد و نود و نه');
  assert.equal(C.grouped(1234567), '۱٬۲۳۴٬۵۶۷'); assert.equal(C.parseDigits('۱٬۲۳۴'), 1234); assert.equal(C.parseDigits(''), 0);
});
test('numbers: the joined recordings say exactly the number', () => {
  for (const n of [0, 7, 20, 21, 99, 100, 110, 345, 1000, 1001, 1100, 2000, 21000, 45500, 100000, 101000, 250000, 999999]) assert.equal(C.sayNumber(n).clips.join(' '), C.sayNumber(n).tr, String(n));
});
test('every clip the app can play is recorded', () => {
  const idx = JSON.parse(fs.readFileSync(new URL('./audio.json', import.meta.url))), size = fs.statSync(new URL('./audio.bin', import.meta.url)).size;
  const need = new Set(C.allClips().keys());
  for (let n = 0; n < 1000; n++) C.sayNumber(n).clips.forEach((c) => need.add(c));
  for (let n = 1000; n < 1e6; n += 997) C.sayNumber(n).clips.forEach((c) => need.add(c));
  const r = seeded(3); for (let i = 0; i < 300; i++) C.sayOrder(C.bazaarRound(i % 8, r).order).clips.forEach((c) => need.add(c));
  for (const p of ['tuman', 'mamnun', 'khaste na-bâshid', ...Object.values(NUM).map((x) => x[1])]) need.add(p);
  assert.deepEqual([...need].filter((k) => !idx[k]), []);
  for (const [at, len] of Object.values(idx)) assert.ok(len > 200 && at + len <= size);
});
test('phonemes follow the transliteration', () => {
  assert.equal(phonemes('khub-am', 'خوبم'), 'xˈuːbam'); assert.equal(phonemes('khâne', 'خانه'), 'xɑnˈeː'); assert.equal(phonemes('noh', 'نه'), 'nˈoh');
  assert.equal(phonemes('gol', 'گل'), 'ɡˈol'); assert.equal(phonemes('ne-mi-dunam', 'نمی‌دونم'), 'nˈemiduːnam'); assert.equal(phonemes('bist o se', 'بیست و سه'), 'bˈist o sˈeː');
});
test('schedule: climbs when due, drops on a miss, early practice does not climb', () => {
  let c = C.grade(null, true, T); assert.equal(c.level, 1);
  assert.ok(c.due > T && c.due - T < DAY, 'due when tomorrow starts');
  assert.equal(C.grade(c, true, T + 1000).level, 1); assert.equal(C.grade(c, true, T + 1000).due, c.due);
  let t = T; for (const want of [2, 3, 4, 5, 6, 6]) { t = c.due + 1; c = C.grade(c, true, t); assert.equal(c.level, want); assert.ok(c.due > t); }
  const m = C.grade(c, false, t); assert.equal(m.level, 4); assert.equal(m.missed, 1);
  const z = C.grade(C.grade(null, true, T), false, T); assert.equal(z.level, 0); assert.equal(z.due, T + 600e3);
});
test('streak: today may still be open; the day turns at 4 am', () => {
  const k = (n) => C.dayKey(T - n * DAY);
  assert.equal(C.streak([k(0), k(1), k(2)], T), 3); assert.equal(C.streak([k(1), k(2)], T), 2); assert.equal(C.streak([k(2)], T), 0); assert.equal(C.streak([], T), 0);
  assert.equal(C.dayKey(new Date(2026, 5, 11, 2).getTime()), C.dayKey(T));
});
test('choices: four, one right, none ambiguous', () => {
  const r = seeded(5);
  for (const it of C.ALL) for (let i = 0; i < 5; i++) {
    const o = C.choices(it, {}, 4, r); assert.equal(o.length, 4); assert.equal(o.filter((x) => x === it).length, 1);
    for (const f of ['en', 'tr', 'fa']) assert.equal(new Set(o.map((x) => x[f])).size, 4, `${it.id} ${f}`);
  }
});
test('sessions: new items are met before they are asked, and all reviews appear', () => {
  const cards = {}, rev = C.UNITS[0].items; for (const i of rev) cards[i.id] = C.grade(null, true, T - 3 * DAY);
  for (const u of C.UNITS.slice(1)) for (const sound of [true, false]) {
    const fresh = u.items.slice(0, 5), s = C.buildSession({ fresh, reviews: rev, cards, sound, r: seeded(9) });
    for (const f of fresh) { const mine = s.filter((x) => x.id === f.id); assert.equal(mine[0].kind, 'meet'); assert.equal(mine.length, 3); }
    for (const i of rev) assert.equal(s.filter((x) => x.id === i.id).length, 1);
    if (!sound) assert.ok(s.every((x) => x.kind !== 'listen'));
    assert.ok(s.every((x) => x.kind));
  }
});
test('spelling tiles can spell the word', () => {
  for (const it of C.ALL.filter(C.canSpell)) { const { letters, tiles } = C.spellTiles(it); const t = [...tiles]; for (const l of letters) { const i = t.indexOf(l); assert.ok(i >= 0); t.splice(i, 1); } }
});
test('bazaar: orders are on the shelves and grow', () => {
  const r = seeded(7);
  for (let i = 0; i < 200; i++) { const b = C.bazaarRound(i % 8, r); assert.equal(b.goods.length, 6); assert.ok(b.order.every((o) => b.goods.includes(o.it) && o.n >= 1 && o.n <= 10)); assert.equal(b.order.length, i % 8 < 2 ? 1 : i % 8 < 5 ? 2 : 3); assert.ok(b.price === null || (b.price % 5000 === 0 && b.price > 0 && b.price < 1e6)); }
  assert.equal(C.count(1), 'yek'); assert.equal(C.count(3), 'se tâ');
});
test('handwriting: whole shape passes; no dot, half a shape and scribble do not', () => {
  const w = 60, h = 60, rect = (...rs) => { const m = new Uint8Array(w * h); for (const [x0, y0, x1, y1] of rs) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) m[y * w + x] = 1; return m; };
  const glyph = rect([10, 25, 50, 31], [28, 40, 33, 45]), glyphFat = rect([6, 21, 54, 35], [24, 36, 37, 49]);
  const j = (ink, fat) => judge({ glyph, glyphFat, ink: rect(...ink), inkFat: rect(...fat), w, h });
  const body = [[10, 27, 50, 29], [7, 22, 53, 34]], dot = [[30, 42, 32, 44], [25, 37, 37, 49]];
  assert.equal(parts(glyph, w, h).length, 2);
  assert.equal(j([body[0], dot[0]], [body[1], dot[1]]).ok, true);
  assert.equal(j([body[0]], [body[1]]).why, 'dots');
  assert.equal(j([[10, 27, 25, 29], dot[0]], [[7, 22, 28, 34], dot[1]]).why, 'short');
  assert.equal(j([[0, 0, 60, 60]], [[0, 0, 60, 60]]).ok, false);
  assert.equal(j([body[0], dot[0], [2, 2, 5, 5]], [body[1], dot[1], [0, 0, 9, 9]]).why, 'extra');
  assert.equal(j([], []).why, 'empty');
  assert.deepEqual(fit([[[0, 0], [10, 0]]], { x: 100, y: 100, w: 20, h: 20 }), [[[100, 110], [120, 110]]]);
});
