/*
 * fake-voxtral-worker.js - a stand-in for voxtral-worker.js in the smoke test, where headless
 * Chrome has no GPU to run the real model: it speaks the same messages, and "hears" one word of a
 * fixed Spanish text for every 0.35 s of audio it is sent, half a second late, so the page's audio
 * routing, line cutting, translation and layout run for real.
 */
const WORDS = ('Buenas tardes a todos. Hoy vamos a hablar de la música popular de Chile, ' +
  'y de una artista que la recogió por todo el país. Violeta Parra nació en el sur, en una familia ' +
  'de músicos. ¿Quién no conoce sus canciones? Gracias a la vida, que me ha dado tanto.').split(' ');
const ENGLISH = ('Good afternoon everyone. Today we are going to talk about the popular music of Chile, ' +
  'and about an artist who collected it all over the country. Violeta Parra was born in the south.').split(' ');
// two people: one asks in Spanish, the other answers in English
const MIXED = '¿Dónde está la estación de tren, por favor? It is just down the street, on the left. Muchas gracias, eres muy amable. You are welcome, have a nice day.'.split(' ');
let words = WORDS;
let heard = 0, said = 0, run = 0, ended = false;
const SR = 16000;

function speak(final) {
  const due = Math.floor(Math.max(0, heard / SR - 0.5) / 0.35);
  while (said < Math.min(due, words.length) || (final && said < words.length && said < due + 2)) {
    postMessage({ type: 'text', text: (said ? ' ' : '') + words[said], t: said * 0.35 });
    said++;
  }
}

self.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'load') {
    let loaded = 0;
    const total = 300e6;
    const tick = setInterval(() => {
      loaded = Math.min(total, loaded + 75e6);
      postMessage({ type: 'progress', loaded, total, files: 3 });
      if (loaded >= total) { clearInterval(tick); postMessage({ type: 'ready', dtype: 'fake', ms: 400 }); }
    }, 100);
  } else if (m.type === 'start') { heard = 0; said = 0; ended = false; run++; words = m.dir === 'en-es' ? ENGLISH : m.dir === 'auto' && self.mixed ? MIXED : WORDS; }
  else if (m.type === 'mixed') self.mixed = true;
  else if (m.type === 'audio') {
    heard += m.samples.length;
    speak(false);
    postMessage({ type: 'status', kind: 'lag', lag: 0.1 });
  } else if (m.type === 'end' || m.type === 'stop') {
    if (ended) return;
    ended = true;
    speak(true);
    const r = run;
    setTimeout(() => { if (r === run) postMessage({ type: 'done' }); }, 300);
  }
};
