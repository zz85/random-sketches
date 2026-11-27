// node --test   (segment.js and the audio buffer of voxtral.js; no models)
import test from 'node:test';
import assert from 'node:assert/strict';
import { Segmenter } from './segment.js';
import { AudioBuffer16k } from './voxtral.js';

const feed = (seg, text, step = 3, t = 0) => {
  const out = [];
  for (let i = 0; i < text.length; i += step) out.push(...seg.push(text.slice(i, i + step), t + i / 100, 0));
  return out;
};

test('commits at the end of each sentence, keeping the time it began', () => {
  const seg = new Segmenter();
  const out = feed(seg, ' Hola, ¿cómo estás? Muy bien. Y tú');
  assert.deepEqual(out.map((l) => l.text), ['Hola, ¿cómo estás?', 'Muy bien.']);
  assert.equal(out[0].t, 0);
  assert.ok(out[1].t > 0.15);
  assert.equal(seg.tail, 'Y tú');
  assert.deepEqual(seg.flush().map((l) => l.text), ['Y tú']);
});

test('a sentence end waits for what follows it (an abbreviation, a number)', () => {
  const seg = new Segmenter();
  assert.deepEqual(feed(seg, 'Nació el 4.'), []);
  assert.deepEqual(feed(seg, '10 de 1917'), []);
  assert.equal(seg.tail, 'Nació el 4.10 de 1917');
});

test('long lyrics with no punctuation are cut after the hard limit, the last word held back', () => {
  const seg = new Segmenter({ soft: 10, hard: 16 });
  const words = 'tengo la camisa negra hoy mi amor está de luto hoy tengo en el alma una pena y es por culpa de tu embrujo';
  const out = feed(seg, words, 2);
  assert.equal(out.length, 1);
  assert.equal(out[0].text.split(' ').length, 16);
  assert.ok(seg.tail.startsWith('pena'));
});

test('a long clause is cut at a comma past half the soft limit', () => {
  const seg = new Segmenter({ soft: 6, hard: 20 });
  const out = feed(seg, 'Fue una artista chilena muy conocida, y divulgadora de la música popular en su país');
  assert.deepEqual(out.map((l) => l.text), ['Fue una artista chilena muy conocida,']);
});

test('a pause commits the tail', () => {
  const seg = new Segmenter({ pause: 1 });
  seg.push('Gracias', 5, 10);
  assert.deepEqual(seg.tick(10.5), []);
  assert.deepEqual(seg.tick(11.2), [{ text: 'Gracias', t: 5 }]);
  assert.equal(seg.tail, '');
});

test('the audio buffer reads by absolute index, with silence outside it, across growth and drops', () => {
  const a = new AudioBuffer16k();
  const n = 16000 * 70;
  for (let i = 0; i < n; i += 1600) a.push(Float32Array.from({ length: 1600 }, (_, j) => (i + j) % 997));
  assert.equal(a.length, n);
  a.drop(16000 * 40);
  assert.equal(a.length, n);
  const s = a.slice(16000 * 40 - 2, 16000 * 40 + 3);
  assert.deepEqual([...s], [0, 0, 640000 % 997, 640001 % 997, 640002 % 997]);
  const end = a.slice(n - 1, n + 2);
  assert.deepEqual([...end], [(n - 1) % 997, 0, 0]);
});

test('punctuation alone is no line', () => {
  const seg = new Segmenter();
  assert.deepEqual(feed(seg, '. ... '), []);
  assert.deepEqual(seg.flush(), []);
});
