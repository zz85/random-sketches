/*
 * fake-persian-worker.js - a stand-in for persian-worker.js in the smoke test (no GPU there): it
 * speaks the same messages, one piece for every 3 s of audio, the first of each pair held.
 */
const PIECES = ['موسیقی نردبان روح است.', 'هر جا پول باشه،', 'خطر آلودگی هست.', 'من صبح‌ها از خانه بیرون می‌زنم.'];
const S = 3, SR = 16000;
let heard = 0, done = 0, run = 0, held = null;
function piece() {
  const i = done++, text = PIECES[i % PIECES.length], t = i * S;
  postMessage({ type: 'piece', text, t, dur: S, ms: 400 });
  if (text.endsWith('،')) { held = { text, t }; postMessage({ type: 'held', text }); return; }
  postMessage({ type: 'said', text: held ? `${held.text} ${text}` : text, t: held ? held.t : t, dur: held ? t + S - held.t : S });
  held = null;
  postMessage({ type: 'held', text: '' });
  postMessage({ type: 'status', kind: 'lag', lag: 0.5 });
}
self.onmessage = ({ data: m }) => {
  if (m.type === 'load') setTimeout(() => postMessage({ type: 'ready', dtype: 'fake', ms: 300 }), 200);
  else if (m.type === 'start') { heard = 0; done = 0; held = null; run++; }
  else if (m.type === 'audio') { heard += m.samples.length; while (done < Math.floor(heard / (S * SR))) piece(); }
  else if (m.type === 'end' || m.type === 'stop') {
    const r = run;
    if (held) { postMessage({ type: 'said', text: held.text, t: held.t, dur: S }); held = null; }
    setTimeout(() => { if (r === run) postMessage({ type: 'done' }); }, 300);
  }
};
