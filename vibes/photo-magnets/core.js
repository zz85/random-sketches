// core.js - the parts without a screen: vectors, who sticks to which magnet, piles, file names.
export const DIM = 768;

/** int8 rows back to unit vectors */
export function unpack(buf) {
  const a = new Int8Array(buf), out = [];
  for (let o = 0; o + DIM <= a.length; o += DIM) out.push(unit(Float32Array.from(a.subarray(o, o + DIM))));
  return out;
}
export function unit(v) { const n = Math.hypot(...v) || 1; return v.map((x) => x / n); }
export function dot(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }

/**
 * Raw similarities can't be compared between magnets: "lonely" is close to every photo, "dog" to few,
 * and a photo used as a magnet is far closer to other photos than any word is. So a magnet's pull
 * is measured above its mean on a fixed set of 256 unrelated photos, in units of its spread there.
 * The spread has a floor: hardly any of the 256 look like a dog, so theirs is tiny for "dog", and
 * without a floor anything furry or merely dark would count as a strong match.
 */
const FLOOR = 0.02;
export function calibrate(vec, background) {
  const s = background.map((b) => dot(vec, b)), mean = s.reduce((a, x) => a + x, 0) / s.length;
  return { mean, sd: Math.sqrt(s.reduce((a, x) => a + (x - mean) ** 2, 0) / s.length) };
}
export const pull = (vec, cal, photo) => (dot(vec, photo) - cal.mean) / Math.max(FLOOR, cal.sd);

/** Each photo goes to its strongest magnet, or stays loose under `threshold`. Piles are strongest first. */
export function sortPhotos(photos, magnets, threshold) {
  const piles = new Map(magnets.map((m) => [m.id, []])), loose = [];
  for (const p of photos) {
    let best = null, z = threshold;
    for (const m of magnets) { const s = m.of === p.id ? Infinity : pull(m.vec, m.cal, p.vec); if (s >= z) { z = s; best = m; } }
    if (best) piles.get(best.id).push({ photo: p, z }); else loose.push(p);
  }
  for (const l of piles.values()) l.sort((a, b) => b.z - a.z);
  return { piles, loose };
}

const GOLDEN = Math.PI * (3 - Math.sqrt(5));
/** Place i of a pile: a sunflower spiral, so it stays round at any size and the best are nearest. */
export function pilePlace(i, size) {
  const r = size * 0.56 * Math.sqrt(i + 1.4), a = i * GOLDEN + 0.6;
  return { x: Math.cos(a) * r * 1.12, y: Math.sin(a) * r * 0.92 };
}
/** The emptiest place on the board (fractions) for a new magnet. */
export function freeSpot(taken, aspect = 1) {
  let best = { x: 0.5, y: 0.45 }, far = -1;
  for (let y = 0.18; y <= 0.84; y += 0.06) for (let x = 0.16; x <= 0.86; x += 0.07) {
    const d = Math.min(0.9, ...taken.map((t) => Math.hypot((t.x - x) * aspect, t.y - y))) - Math.hypot(x - 0.5, y - 0.5) * 0.05;
    if (d > far) { far = d; best = { x, y }; }
  }
  return best;
}
/** Same number for the same photo every time, 0..1 */
export function hash(i, salt = 0) { const s = Math.sin((i + 1) * 127.1 + salt * 311.7) * 43758.5453; return s - Math.floor(s); }

/** What the captioner wrote, as { caption, tags }, or null. It is asked for JSON; a cut-off or fenced answer is still read. */
export function readCaption(text) {
  let o = null; const m = /\{[\s\S]*\}/.exec(text); try { o = m && JSON.parse(m[0]); } catch { /* try by hand */ }
  if (!o) { const c = /"caption"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(text); if (!c) return null; try { o = { caption: JSON.parse(`"${c[1]}"`), tags: [...(text.split(/"tags"\s*:/)[1] || '').matchAll(/"([^"]+)"/g)].map((t) => t[1]) }; } catch { return null; } }
  if (typeof o.caption !== 'string' || !o.caption.trim()) return null;
  const c = o.caption.replace(/\s+/g, ' ').trim().slice(0, 240), tags = (Array.isArray(o.tags) ? o.tags : []).filter((t) => typeof t === 'string').map((t) => t.toLowerCase().replace(/[_\s]+/g, ' ').trim()).filter((t) => t && t.length <= 40);
  return { caption: c[0].toUpperCase() + c.slice(1).replace(/\.$/, ''), tags: [...new Set(tags)].slice(0, 6) };
}

export function folderName(label) {
  const s = label.normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 60).trim();
  return !s || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(s) ? `album ${s}`.trim() : s;
}
/** name.jpg, then name (2).jpg, ... `taken` holds lower-case names */
export function uniqueName(name, taken) {
  const dot = name.lastIndexOf('.'), stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
  let out = name; for (let n = 2; taken.has(out.toLowerCase()); n++) out = `${stem} (${n})${ext}`;
  taken.add(out.toLowerCase()); return out;
}
