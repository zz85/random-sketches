import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DIM, unpack, dot, unit, calibrate, pull, sortPhotos, pilePlace, freeSpot, folderName, uniqueName, readCaption } from './core.js';
import { WORDS } from './words.js';
const bin = (f) => { const b = fs.readFileSync(new URL(`samples/${f}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const photos = unpack(bin('photos.bin')).map((vec, i) => ({ id: i, vec })), words = unpack(bin('words.bin')), bg = unpack(bin('background.bin'));
const info = JSON.parse(fs.readFileSync(new URL('samples/photos.json', import.meta.url)));
const magnet = (w) => { const vec = words[WORDS.indexOf(w)]; return { id: w, vec, cal: calibrate(vec, bg) }; };

test('sample files agree in length and hold unit vectors', () => {
  assert.equal(photos.length, info.photos.length); assert.equal(words.length, WORDS.length); assert.equal(new Set(WORDS).size, WORDS.length); assert.equal(bg.length, 256);
  assert.equal(words[0].length, DIM); assert.ok(Math.abs(dot(words[3], words[3]) - 1) < 1e-5);
});
test('real photos go to the right words', () => {   // checked by eye on the contact sheet
  const { piles, loose } = sortPhotos(photos, ['dog', 'coffee', 'snow', 'forest', 'car'].map(magnet), 2), ids = (w) => piles.get(w).map((x) => x.photo.id);
  for (const i of [0, 26, 52, 78]) assert.ok(ids('dog').includes(i), `dog ${i}`);
  for (const i of [6, 58, 110]) assert.ok(ids('coffee').includes(i), `coffee ${i}`);
  for (const i of [42, 68, 76]) assert.ok(ids('car').includes(i), `car ${i}`);
  assert.ok(ids('snow').includes(36)); assert.ok(ids('forest').includes(63)); assert.ok(loose.includes(photos[8]), 'waves stay loose');
});
test('every photo is in one place, strongest first, and picky means fewer', () => {
  const m = ['dog', 'snow', 'lonely'].map(magnet), a = sortPhotos(photos, m, 1.5), b = sortPhotos(photos, m, 3), n = (r) => [...r.piles.values()].reduce((s, l) => s + l.length, 0);
  assert.equal(n(a) + a.loose.length, photos.length); assert.ok(n(b) < n(a));
  for (const l of a.piles.values()) for (let i = 1; i < l.length; i++) assert.ok(l[i - 1].z >= l[i].z);
});
test('a photo used as a magnet holds itself and pulls on the same scale as words', () => {
  const m = { id: 'x', of: 0, vec: photos[0].vec, cal: calibrate(photos[0].vec, bg) }, { piles } = sortPhotos(photos, [m, magnet('beach')], 2), l = piles.get('x').map((x) => x.photo.id);
  assert.equal(l[0], 0); assert.ok(l.includes(26) || l.includes(78), 'another dog'); assert.ok(l.length < 40); assert.ok(piles.get('beach').length > 4);
});
test('piles grow outwards; a new magnet keeps its distance', () => {
  const r = (i) => { const p = pilePlace(i, 50); return Math.hypot(p.x, p.y); }; assert.ok(r(60) > r(20) && r(20) > r(2));
  const t = [{ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.8 }], s = freeSpot(t); assert.ok(t.every((q) => Math.hypot(q.x - s.x, q.y - s.y) > 0.4));
});
test('folder and file names are safe and never collide', () => {
  assert.equal(folderName('../a/b:c'), 'a b c'); assert.equal(folderName('..'), 'album'); assert.equal(folderName('CON'), 'album CON'); assert.equal(folderName('海 beach '), '海 beach');
  const t = new Set(['img.jpg']); assert.equal(uniqueName('IMG.jpg', t), 'IMG (2).jpg'); assert.equal(uniqueName('img.jpg', t), 'img (3).jpg'); assert.equal(uniqueName('raw', t), 'raw');
});
test('captions are read from clean, fenced, cut-off and useless answers', () => {
  assert.deepEqual(readCaption('{"caption": "two dogs  in snow.", "tags": ["Dog", "dog", "snow_day", 5]}'), { caption: 'Two dogs in snow', tags: ['dog', 'snow day'] });
  assert.equal(readCaption('```json\n{"caption": "A \\"big\\" cat", "tags": []}\n```').caption, 'A "big" cat');
  assert.deepEqual(readCaption('{"caption": "A boy", "tags": ["box", "up", "up", "u'), { caption: 'A boy', tags: ['box', 'up'] });
  for (const t of ['', 'I cannot help', '{"tags": ["a"]}', '{"caption": ""}', '{"caption": 4}']) assert.equal(readCaption(t), null);
  const notes = JSON.parse(fs.readFileSync(new URL('samples/captions.json', import.meta.url))); assert.equal(notes.length, photos.length); assert.ok(notes.every((n) => n.caption && n.tags.length));
});
test('unit copes with zeros', () => assert.ok(unit(new Float32Array(4)).every((x) => x === 0)));
