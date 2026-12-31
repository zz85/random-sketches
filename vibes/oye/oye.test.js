// node --test   (segment.js and the audio buffer of voxtral.js; no models)
import test from 'node:test';
import assert from 'node:assert/strict';
import { Segmenter } from './segment.js';
import { AudioBuffer16k } from './voxtral.js';
import { Joiner, cleanPiece, runPersian, HOLD_S } from './persian.js';
import { cleanGemma } from './gemma.js';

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

import { makeDft, stft, istft, Separator, Resampler, SR_IN, SR_OUT, HOP, COMPENSATE } from './separator.js';

test('the DFT of any length matches the definition', () => {
  for (const n of [7, 60, 7680]) {
    const re = Float64Array.from({ length: n }, (_, i) => Math.sin(i * 1.3) + (i % 5) * 0.1), im = Float64Array.from({ length: n }, (_, i) => Math.cos(i * 0.7));
    const r0 = re.slice(), i0 = im.slice();
    makeDft(n)(re, im);
    for (const k of [0, 1, Math.floor(n / 3), n - 1]) {
      let sr = 0, si = 0;
      for (let j = 0; j < n; j++) { const a = -2 * Math.PI * ((j * k) % n) / n; sr += r0[j] * Math.cos(a) - i0[j] * Math.sin(a); si += r0[j] * Math.sin(a) + i0[j] * Math.cos(a); }
      assert.ok(Math.abs(re[k] - sr) < 1e-6 * n && Math.abs(im[k] - si) < 1e-6 * n, `n ${n} k ${k}`);
    }
  }
});

test('the inverse STFT undoes the STFT (times the compensation) inside the model band', () => {
  const frames = 32, len = (frames - 1) * HOP;
  const l = Float32Array.from({ length: len }, (_, i) => 0.5 * Math.sin(2 * Math.PI * 440 * i / SR_IN));
  const r = Float32Array.from({ length: len }, (_, i) => 0.3 * Math.sin(2 * Math.PI * 1234 * i / SR_IN + 1));
  const y = istft(stft(l, r, frames), frames);
  let err = 0;
  for (let i = 8000; i < len - 8000; i++) err = Math.max(err, Math.abs(y.l[i] - COMPENSATE * l[i]), Math.abs(y.r[i] - COMPENSATE * r[i]));
  assert.ok(err < 1e-3, `max error ${err}`);
});

test('streaming separation is seamless across windows and ends with every sample', async () => {
  // with a model that changes nothing, the vocals are the input, resampled, times the compensation
  const n = Math.round(SR_IN * 4.3);
  const x = Float32Array.from({ length: n }, (_, i) => 0.4 * Math.sin(2 * Math.PI * 300 * i / SR_IN) + 0.2 * Math.sin(2 * Math.PI * 2100 * i / SR_IN));
  const sep = new Separator(async (spec) => spec, { frames: 32 });
  const out = [];
  for (let i = 0; i < n; i += 4410) {
    sep.push(x.subarray(i, i + 4410), x.subarray(i, i + 4410));
    for (let v; (v = await sep.step());) out.push(...v);
  }
  sep.end();
  for (let v; (v = await sep.step());) out.push(...v);
  assert.equal(out.length, Math.round(n * SR_OUT / SR_IN));
  const ref = new Resampler().push(Float32Array.from([...x, ...new Float32Array(100)]));
  let err = 0;
  for (let j = 1500; j < out.length - 1500; j++) err = Math.max(err, Math.abs(out[j] - COMPENSATE * ref[j]));
  assert.ok(err < 2e-3, `max error ${err}`);
});

test('the separator gives back exactly as many samples as went in, whatever the window', async () => {
  for (const [frames, secs] of [[128, 4.3], [128, 13.7], [64, 9]]) {
    const n = Math.round(SR_IN * secs);
    const sep = new Separator(async (spec) => spec, { frames });
    let out = 0;
    sep.push(new Float32Array(n), new Float32Array(n)); sep.end();
    for (let v; (v = await sep.step());) out += v.length;
    assert.equal(out, Math.round(n * SR_OUT / SR_IN), `${frames} frames, ${secs} s`);
  }
});

test('the resampler takes the device rate to 44.1 kHz: a tone stays the same tone', () => {
  const from = 48000, n = from * 2, f = 1000;
  const x = Float32Array.from({ length: n }, (_, i) => Math.sin(2 * Math.PI * f * i / from));
  const y = new Resampler(from, SR_IN).push(x);
  assert.ok(Math.abs(y.length - n * SR_IN / from) < 30, `${y.length}`);
  let err = 0;
  for (let j = 200; j < y.length - 200; j++) err = Math.max(err, Math.abs(y[j] - Math.sin(2 * Math.PI * f * j / SR_IN)));
  assert.ok(err < 1e-3, `max error ${err}`);
});

import { detect, isPersian, LangTracker } from './lang.js';

test('the language of a line, from its words and marks', () => {
  const es = ['Fue miembro de la prolífica familia Parra.', 'y divulgadora de la música popular en su país.', '¿Quién no conoce sus canciones?',
    'ya no estoy atado, me voy a divertir', 'tengo la camisa negra'];
  const en = ['And that would happen every single paper.', "So I'd start off light.", 'I knew for a paper like that, my normal workflow was not an option.',
    'This is how the year would go.', 'Baby, I love you tonight'];
  for (const t of es) assert.equal(detect(t).lang, 'es', t);
  for (const t of en) assert.equal(detect(t).lang, 'en', t);
  // a name with an accent in an English line is no Spanish
  assert.equal(detect('He grew up in San Fabián with his family.').lang, 'en');
  // too little to tell
  assert.equal(detect('OK').lang, null);
  assert.equal(detect('Violeta Parra').lang, null);
});

test('a line too short to tell takes the language of the one before', () => {
  const t = new LangTracker('es');
  assert.equal(t.of('I was a government major, which means I had to write a lot of papers.'), 'en');
  assert.equal(t.of('OK.'), 'en');
  assert.equal(t.of('Muchas gracias por todo, de verdad.'), 'es');
  assert.equal(t.of('Sí.'), 'es');
});

import { messages, clean } from './rewrite.js';

test('the LLM prompt holds the context and the line, and a bad reply keeps the draft', () => {
  const m = messages({ from: 'es', to: 'en', text: 'Fue miembro de la familia Parra.', context: [{ text: 'Violeta Parra fue una artista chilena.', tr: 'Violeta Parra was a Chilean artist.' }], keywords: 'Violeta Parra' });
  assert.match(m[0].content, /Spanish to English/);
  assert.match(m[1].content, /Earlier lines:\nVioleta Parra fue una artista chilena\.\n  = Violeta Parra was a Chilean artist\./);
  assert.match(m[1].content, /LINE: Fue miembro de la familia Parra\.$/);
  const d = 'He was a member of the Parra family.';
  assert.equal(clean('Translation: "She was a member of the Parra family."', d, 'es'), 'She was a member of the Parra family.');
  assert.equal(clean('<think>hm</think>She was a member.\nNote: ...', d, 'es'), 'She was a member.');
  assert.equal(clean('Fue miembro de la familia Parra.', d, 'es'), d);    // copied, not translated
  assert.equal(clean('', d, 'es'), d);
  assert.equal(clean('Violeta Parra was a Chilean artist, and she was a member of the Parra family.', d, 'es', 'Violeta Parra was a Chilean artist.'), d);   // ran the line before in
});

// ---------- Persian ----------

test('Persian pieces join into fuller lines: fragments with what follows, whole sentences alone', () => {
  const j = new Joiner();
  assert.deepEqual(j.push({ text: 'موسیقی را نردبان روح می‌دونه.', t: 0, dur: 3 }).map((l) => l.text), ['موسیقی را نردبان روح می‌دونه.']);
  assert.deepEqual(j.push({ text: 'هر جا پول باشه،', t: 3, dur: 2.5 }), []);
  assert.deepEqual(j.push({ text: 'خطر آلودگی هست.', t: 5.5, dur: 2.5 }), [{ text: 'هر جا پول باشه، خطر آلودگی هست.', t: 3, dur: 5 }]);
  // too far apart to belong together
  j.push({ text: 'تنها', t: 10, dur: 2 });
  assert.deepEqual(j.push({ text: 'رفته‌ام', t: 20, dur: 2 }).map((l) => l.text), ['تنها']);
  assert.deepEqual(j.tick(22 + HOLD_S - 0.1), []);
  assert.deepEqual(j.tick(22 + HOLD_S).map((l) => l.text), ['رفته‌ام']);
  assert.deepEqual(j.flush(), []);
});

test('what Whisper writes over music is dropped, real words that look like it are not', () => {
  for (const s of ['میدیگر برمیدید.', 'میدیو', 'میدیویی که برمیدید.', 'میشنگر', '...', '']) assert.equal(cleanPiece(s), '');
  assert.equal(cleanPiece('از جمله روانشناسی پذیرفته شد میشنگاه.'), 'از جمله روانشناسی پذیرفته شد');
  for (const s of ['میدید چی شد؟', 'میدیم به شما', 'مدیر رفت.', 'من مرد تنهای شبم']) assert.equal(cleanPiece(s), s);
});

test('a run reads every piece, holds a fragment no longer than HOLD_S, and ends with the last words', async () => {
  const audio = new AudioBuffer16k();
  const burst = (s) => Float32Array.from({ length: s * 16000 }, (_, i) => 0.2 * Math.sin(i / 5));
  audio.push(burst(3)); audio.push(new Float32Array(16000));
  const said = [], held = [], texts = ['سلام', 'خداحافظ'];
  let waits = 0;
  await runPersian({
    read: async () => texts.shift() ?? '', audio, shouldStop: () => false, onLine: (l) => said.push(l.text), onHeld: (t) => held.push(t),
    wait: async () => {
      waits++;
      if (waits === 1) assert.deepEqual([said, held], [[], ['سلام']]);
      if (waits <= 6) audio.push(new Float32Array(16000));
      else if (waits === 7) { assert.deepEqual(said, ['سلام']); audio.push(burst(3)); audio.ended = true; }
    },
  });
  assert.deepEqual(said, ['سلام', 'خداحافظ']);
});

test('a TranslateGemma reply is one line without quotes, and an essay is none', () => {
  assert.equal(cleanGemma('“Don\'t you take music classes?”\n'), 'Don\'t you take music classes?');
  assert.equal(cleanGemma('Okay.\n\nLet\'s consider the context. Here are a few translations:'), '');
  assert.equal(cleanGemma('Okay.'), 'Okay.');
  assert.equal(cleanGemma(''), '');
});

test('Persian is told by its script', () => {
  assert.ok(isPersian('سلام Oye'));
  assert.ok(!isPersian('hola, ¿qué tal?') && !isPersian('') && !isPersian('123'));
});
