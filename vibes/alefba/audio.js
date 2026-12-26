// audio.js - the recordings: one packed file, decoded a clip at a time, joined without gaps.
let ctx, index, pack, playing = [], ticket = 0;
const cache = new Map();

const loading = Promise.all([fetch('audio.json').then((r) => r.json()), fetch('audio.bin').then((r) => r.arrayBuffer())])
  .then(([i, b]) => { index = i; pack = b; });
loading.catch(() => {});

// iOS starts an AudioContext only inside a tap
export function unlock() {
  ctx ||= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state !== 'running') ctx.resume();
}

async function clip(key) {
  if (cache.has(key)) return cache.get(key);
  const at = index[key];
  if (!at) throw new Error('no recording: ' + key);
  const buf = await ctx.decodeAudioData(pack.slice(at[0], at[0] + at[1]));
  const d = buf.getChannelData(0); let a = 0, b = d.length;                   // MP3 pads both ends with silence
  while (a < b && Math.abs(d[a]) < 0.004) a++;
  while (b > a && Math.abs(d[b - 1]) < 0.004) b--;
  const c = { buf, from: a / buf.sampleRate, len: Math.max(0.05, (b - a) / buf.sampleRate) };
  cache.set(key, c); return c;
}

export function stop() { ticket++; for (const s of playing.splice(0)) try { s.stop(); } catch { /* already ended */ } }

// play one key or several joined. Resolves true when it has been heard to the end, false if it
// was cut short or can't be played.
export async function play(keys, { slow = false } = {}) {
  keys = [].concat(keys);
  stop(); const mine = ticket;
  try {
    unlock(); await loading;
    const joined = keys.length > 1;
    const clips = await Promise.all(keys.map((k) => clip(slow && index['~' + k] ? '~' + k : k)));
    if (mine !== ticket || ctx.state !== 'running') return false;
    let t = ctx.currentTime + 0.03; const gap = slow && joined ? 0.25 : 0.03;
    for (const c of clips) {
      const s = ctx.createBufferSource(); s.buffer = c.buf; s.connect(ctx.destination);
      s.start(t, c.from, c.len); t += c.len + gap; playing.push(s);
    }
    await new Promise((r) => setTimeout(r, (t - ctx.currentTime) * 1000));
    return mine === ticket;
  } catch (e) { console.warn('audio', e.message); return false; }
}
export const hasClip = async (k) => { await loading; return k in index; };
