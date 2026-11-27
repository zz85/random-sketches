/*
 * fake-granite-worker.js - a stand-in for granite-worker.js in the smoke test (no GPU there): it
 * speaks the same messages, one piece for every 4 s of audio it is sent, its English first and its
 * Spanish 200 ms later, and echoes the keywords it was given into the last piece.
 */
const PIECES = [
  ['Buenas tardes a todos.', 'Good afternoon, everyone.'],
  ['Hoy vamos a hablar de la música popular de Chile.', "Today we'll talk about Chile's popular music."],
  ['Violeta Parra nació en el sur.', 'Violeta Parra was born in the south.'],
];
const SR = 16000;
let heard = 0, done = 0, run = 0, keywords = '';

function piece(i) {
  const [es, en] = PIECES[i % PIECES.length];
  const tail = i === PIECES.length - 1 && keywords ? ` (${keywords})` : '';
  const key = i * 4 * SR, r = run;
  postMessage({ type: 'line', key, en: en + tail, t: i * 4, dur: 4, ms: 900 });
  setTimeout(() => { if (r === run) postMessage({ type: 'line', key, en: en + tail, es, t: i * 4, dur: 4, ms: 1100 }); }, 200);
}

self.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'load') setTimeout(() => postMessage({ type: 'ready', dtype: 'fake', ms: 300 }), 200);
  else if (m.type === 'start') { heard = 0; done = 0; run++; keywords = m.keywords || ''; self.dir = m.dir; }
  else if (m.type === 'keywords') keywords = m.keywords || '';
  else if (m.type === 'audio') {
    heard += m.samples.length;
    while (done < Math.floor(heard / (4 * SR))) piece(done++);
    postMessage({ type: 'status', kind: 'lag', lag: 4 });
  } else if (m.type === 'end' || m.type === 'stop') {
    if (heard > done * 4 * SR + SR) piece(done++);
    const r = run;
    setTimeout(() => { if (r === run) postMessage({ type: 'done' }); }, 500);
  }
};
