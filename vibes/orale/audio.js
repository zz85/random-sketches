// audio.js - the recordings: one packed file, played through one <audio> element, because that can
// slow speech down without lowering its pitch.
let index, pack, url = '', ticket = 0;
const el = new Audio(); el.preservesPitch = true;
const loading = Promise.all([fetch('audio.json').then((r) => r.json()), fetch('audio.bin').then((r) => r.arrayBuffer())]).then(([i, b]) => { index = i; pack = b; });
loading.catch(() => {});

// iOS lets an element play later only if it was first started inside a tap
let open = false;
export function unlock() {
  if (open) return; open = true;
  el.src = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQIAAACAgA==';
  el.play().catch(() => {});
}
export function stop() { ticket++; el.pause(); }

// Resolves true when it has been heard to the end, false if it was cut short or can't be played.
export async function play(es, { slow = false } = {}) {
  stop(); const mine = ticket;
  try {
    unlock(); await loading; if (mine !== ticket) return false;
    const at = index[es]; if (!at) throw new Error('no recording: ' + es);
    if (url) URL.revokeObjectURL(url);
    el.src = url = URL.createObjectURL(new Blob([pack.slice(at[0], at[0] + at[1])], { type: 'audio/mpeg' }));
    el.playbackRate = slow ? 0.65 : 1;
    const ended = new Promise((res) => { el.onended = () => res(true); el.onpause = () => res(el.ended); el.onerror = () => res(false); });
    await el.play();
    return (await ended) && mine === ticket;
  } catch (e) { if (e.name !== 'AbortError') console.warn('audio', e.message); return false; }
}
