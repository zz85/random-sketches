// A design as plain data: the examples, the checks for anything that comes from outside, and links.
export const YARNS = [
  { id: 'fine', name: 'Fingering', cm: .36, hook: 2 }, { id: 'sport', name: 'Sport', cm: .43, hook: 2.5 }, { id: 'dk', name: 'DK', cm: .5, hook: 3 },
  { id: 'worsted', name: 'Worsted / aran', cm: .58, hook: 3.5 }, { id: 'bulky', name: 'Bulky', cm: .82, hook: 5 }, { id: 'chenille', name: 'Chenille, super bulky', cm: 1.2, hook: 6 }];
export const FORMS = {
  ball: { name: 'Ball', open: false, pts: [[0, 0], [3.4, 1.4], [4.8, 4.8], [3.4, 8.2], [0, 9.6]] },
  egg: { name: 'Egg', open: false, pts: [[0, 0], [4, 1.4], [5.4, 5], [3.4, 10], [0, 12.4]] },
  tube: { name: 'Tube', open: true, pts: [[0, 0], [1.75, .7], [1.95, 3], [1.9, 10]] },
  cone: { name: 'Cone', open: true, pts: [[0, 0], [1.5, 3], [3.8, 9]] },
  cup: { name: 'Half ball', open: true, pts: [[0, 0], [2.7, .8], [3.8, 3.6]] },
  disc: { name: 'Flat circle', open: true, pts: [[0, 0], [3, .3], [5.7, .6]] },
};
const P = (id, name, pts, color, more = {}) => ({ id, name, pts, open: true, color, paint: null, flat: 0, on: null, at: [1, 0], lean: 0, swing: 0, spin: 0, sink: 0, copies: 1, st: 'sc', ...more });
const M = (kind, on, at, more = {}) => ({ kind, on, at, gap: 8, size: 9, color: 0, ...more });
const inks = (...a) => a.map((x) => { const [hex, ...n] = x.split(' '); return { hex, name: n.join(' ') }; });
const toy = (name, colors, pieces, marks, yarn = 'worsted') => ({ v: 1, kind: 'toy', name, yarn, cm: YARNS.find((y) => y.id === yarn).cm, colors, pieces, marks });
const HEAD = [[0, 0], [4.6, 1.3], [7.4, 5.4], [6.9, 9.6], [3.8, 12.6], [0, 13.4]], BODY = [[0, 0], [4.3, .7], [6.3, 4.6], [5.2, 9.4], [3.3, 12.6]], LIMB = [[0, 0], [2.1, .8], [2.35, 3], [1.75, 6], [1.6, 10]];

export const SAMPLES = {
  bear: () => toy('Bear', inks('#a8693c Cinnamon', '#f1dcbc Oat', '#2f2426 Black', '#d8473a Poppy'), [
    P('head', 'Head', HEAD, 0, { on: 'body', open: false }),
    P('muzzle', 'Muzzle', [[0, 0], [2.3, .5], [3.1, 2.2]], 1, { on: 'head', at: [.66, 0], sink: -.35 }),
    P('ear', 'Ear', [[0, 0], [1.8, .6], [2.4, 2.6]], 0, { on: 'head', at: [.23, .95], copies: 2, flat: .62, lean: .25 }),
    P('body', 'Body', BODY, 0, { paint: [0, 0, 0, 0, 0, 3, 3, 3, 1, 3, 3, 1, 3, 3, 3, 3, 3, 3] }),
    P('arm', 'Arm', LIMB, 0, { on: 'body', at: [.86, 1.5], copies: 2, lean: -.75, swing: .35, paint: [1, 1, 0, 0, 0, 1, 3, 3, 3, 3, 3, 3] }),
    P('leg', 'Leg', [[0, 0], [2.4, .7], [2.8, 3], [2.1, 5.6], [2, 9]], 0, { on: 'body', at: [.36, .62], copies: 2, lean: .12, paint: [1, 1, 1, 0, 0, 0, 0, 0, 0, 0] }),
  ], [M('eyes', 'head', [.52, 0], { gap: 7.4, size: 10 }), M('nose', 'muzzle', [.38, 3.14], { size: 12 }), M('smile', 'muzzle', [.42, 0], { gap: 2.6, color: 2 })]),
  rabbit: () => toy('Rabbit', inks('#c9c6cf Dove', '#fbf3ea Milk', '#e79aa6 Rose', '#33283a Plum'), [
    P('head', 'Head', [[0, 0], [4.2, 1.3], [6.6, 5.2], [6.4, 8.8], [3.6, 11.6], [0, 12.3]], 0, { on: 'body', open: false }),
    P('ear', 'Ear', [[0, 0], [1.6, 1.8], [2.5, 6], [2, 11], [1.4, 14]], 0, { on: 'head', at: [.13, 1.35], copies: 2, flat: .7, lean: .1 }),
    P('muzzle', 'Muzzle', [[0, 0], [1.7, .5], [2.4, 1.6]], 1, { on: 'head', at: [.64, 0], sink: -.3 }),
    P('body', 'Body', [[0, 0], [4.6, .8], [6.4, 4.8], [4.8, 10], [2.9, 13]], 0),
    P('arm', 'Arm', [[0, 0], [1.7, .8], [1.8, 3], [1.4, 9]], 0, { on: 'body', at: [.87, 1.45], copies: 2, lean: -.95, swing: .3 }),
    P('leg', 'Leg', [[0, 0], [2, .7], [2.3, 3], [1.8, 6], [1.7, 10]], 0, { on: 'body', at: [.35, .6], copies: 2, lean: .12, paint: [1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0] }),
    P('tail', 'Tail', [[0, 0], [1.6, .6], [2.3, 2.3], [1.6, 3.8]], 1, { on: 'body', at: [.42, 3.1416] }),
  ], [M('eyes', 'head', [.5, 0], { gap: 7.6, size: 9 }), M('nose', 'muzzle', [.4, 3.14], { size: 8 }), M('smile', 'muzzle', [.45, 0], { gap: 1.8, color: 3 })], 'dk'),
  octopus: () => toy('Octopus', inks('#e8685a Coral', '#ffd9b8 Peach', '#2b2030 Ink'), [
    P('head', 'Head', [[0, 0], [5.6, .5], [7.3, 4], [7.6, 8], [5.4, 12.4], [0, 14.6]], 0, { open: false }),
    P('arm', 'Arm', [[0, 0], [1.5, .9], [1.7, 3], [1.9, 12]], 0, { on: 'head', at: [.33, .39], copies: 8, lean: -.35, paint: [1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0] }),
  ], [M('eyes', 'head', [.56, 0], { gap: 6.4, size: 12 }), M('smile', 'head', [.47, 0], { gap: 3.4, color: 2 })]),
  mushroom: () => { const cap = P('cap', 'Cap', [[0, 0], [5.4, 1.9], [9.2, 6.6], [7.6, 9.2], [2.9, 9.6]], 1, { on: 'stem' }); return toy('Mushroom', inks('#f4e6cf Oat', '#cf3b32 Poppy', '#fffaf2 White', '#2f2426 Black', '#6f9150 Moss'), [cap, P('stem', 'Stem', [[0, 0], [4, .5], [4.4, 3.4], [3.4, 7], [3, 10]], 0), P('spot', 'Spot', [[0, 0], [1.9, .5]], 2, { on: 'cap', at: [.47, .5], copies: 5, sink: -.1 }), P('dot', 'Top spot', [[0, 0], [1.9, .5]], 2, { on: 'cap', at: [0, 0], sink: .1 }), P('grass', 'Grass', [[0, 0], [4, .3], [6.6, .5]], 4, { on: 'stem', at: [0, 0], sink: .3 })], [M('eyes', 'stem', [.62, 0], { gap: 3.6, size: 7 }), M('smile', 'stem', [.53, 0], { gap: 1.8, color: 3 })], 'dk'); },
  strawberry: () => { // two leaves, a red berry and its seeds, on a mustard cloth
    const w = 31, h = 34, cells = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => { const u = Math.abs(x - 15), v = y - 4, half = v < 0 || v > 20 ? -1 : 11.5 * Math.sin(Math.min(1, (v + 2.2) / 17) * Math.PI / 2) * (v > 17 ? 1 - (v - 17) * .13 : 1); if (y < 2 || y > h - 3 || x < 2 || x > w - 3) return 4; if ((v >= 18 && v <= 22 && u <= 10 - Math.abs(v - 20) * 2.2 && (u % 5 < 3.4 || v > 19)) || (u < 1 && v > 20 && v < 26)) return 2; if (u <= half) return (v % 5 === 2 && (x + (v % 10 === 2 ? 0 : 3)) % 6 === 3) ? 3 : 1; return 0; }));
    return { v: 1, kind: 'flat', st: 'sc', name: 'Strawberry square', yarn: 'worsted', cm: .58, colors: inks('#f2c14e Mustard', '#d1332e Berry', '#4c7a45 Leaf', '#fbe9c6 Seed', '#fff6e6 Cream'), cells };
  },
};
SAMPLES.hat = () => toy('Striped hat', inks('#24596b Lagoon', '#f2c14e Mustard', '#f5ead8 Cream'), [P('hat', 'Hat', [[0, 0], [8, 1.4], [13.4, 7], [15.3, 14.5], [15.3, 26]], 0, { hang: true, st: 'hdc', paint: [0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 1, 1, 2, 0, 0, 0, 1, 0, 0, 0, 2, 1, 1, 2, 0, 0, 0] })], []);
SAMPLES.granny = () => ({ v: 1, kind: 'granny', name: 'Granny blanket', yarn: 'dk', cm: .5, colors: inks('#fbf0dc Cream', '#e0ac34 Mustard', '#e8685a Coral', '#1f9c8f Teal', '#e79aa6 Rose', '#5a2a4d Plum'), rounds: 4, join: 0, border: [0, 5, 2],
  squares: [{ name: 'Sunny', style: 'classic', rings: [1, 2, 4, 0] }, { name: 'Sea', style: 'classic', rings: [4, 3, 1, 0] }, { name: 'Plum', style: 'classic', rings: [1, 4, 5, 0] }, { name: 'Tile', style: 'solid', rings: [2, 1, 3, 0] }],
  grid: [[0, 1, 2, 3], [2, 3, 0, 1], [1, 0, 3, 2], [3, 2, 1, 0], [0, 1, 2, 3]] });
export const quilt = () => ({ ...SAMPLES.granny(), name: 'New blanket', squares: [{ name: 'Square A', style: 'classic', rings: [1, 2, 3, 0] }], grid: Array.from({ length: 3 }, () => [0, 0, 0]), border: [0] });
export const blank = () => toy('New toy', inks('#e8685a Coral', '#f5ead8 Cream', '#2f2426 Black'), [P('p1', 'Body', FORMS.ball.pts.map((p) => p.map((v) => v * 1.4)), 0, { open: false })], []);
export const cloth = (cols = 30, rows = 30) => ({ v: 1, kind: 'flat', st: 'sc', name: 'New square', yarn: 'worsted', cm: .58, colors: inks('#f5ead8 Cream', '#24596b Lagoon', '#e8685a Coral', '#f2c14e Mustard'), cells: Array.from({ length: rows }, () => Array(cols).fill(0)) });

const num = (v, a, b, d) => (Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d), str = (v, d, n = 40) => (typeof v === 'string' && v.trim() ? v.slice(0, n) : d), arr = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
/** Any data into a design that is safe to use: numbers in range, no loops, known kinds only. Throws when there is nothing to use. */
export function clean(d) {
  if (!d || typeof d !== 'object' || !['toy', 'flat', 'granny'].includes(d.kind)) throw new Error('This is not a Magic Ring design.');
  const colors = arr(d.colors, 16).map((c, i) => ({ hex: /^#[0-9a-f]{6}$/i.test(c?.hex) ? c.hex : '#cccccc', name: str(c?.name, `Colour ${i + 1}`, 24) })); if (!colors.length) colors.push({ hex: '#e8685a', name: 'Coral' });
  const ink = (v) => (Number.isInteger(v) && v >= 0 && v < colors.length ? v : 0), out = { v: 1, kind: d.kind, name: str(d.name, 'Untitled', 60), yarn: YARNS.some((y) => y.id === d.yarn) ? d.yarn : 'worsted', cm: num(d.cm, .15, 3, .58), colors };
  const tall = (v) => (['sc', 'hdc', 'dc'].includes(v) ? v : 'sc');
  if (d.kind === 'granny') {
    out.rounds = Math.round(num(d.rounds, 2, 8, 4)); out.join = ink(d.join); out.border = arr(d.border, 8).map(ink); out.squares = arr(d.squares, 8).map((s, i) => ({ name: str(s?.name, `Square ${i + 1}`, 24), style: s?.style === 'solid' ? 'solid' : 'classic', rings: Array.from({ length: Math.max(out.rounds, Math.min(8, arr(s?.rings, 8).length)) }, (_, k) => ink(s?.rings?.[k])) })); if (!out.squares.length) throw new Error('This blanket has no squares.');
    const rows = arr(d.grid, 12), n = num(rows[0]?.length, 1, 12, 0); if (!n) throw new Error('This blanket has no squares.'); out.grid = rows.map((r) => Array.from({ length: n }, (_, c) => (Number.isInteger(r?.[c]) && r[c] >= 0 && r[c] < out.squares.length ? r[c] : 0))); return out;
  }
  if (d.kind === 'flat') { out.st = tall(d.st); const rows = arr(d.cells, 120), n = num(rows[0]?.length, 2, 120, 0); if (!n || rows.length < 2) throw new Error('This design has no stitches.'); out.cells = rows.map((r) => Array.from({ length: n }, (_, i) => ink(r?.[i]))); return out; }
  const ids = new Set(); out.pieces = arr(d.pieces, 24).filter((p) => p && typeof p === 'object').map((p, i) => {
    let id = str(p.id, `p${i}`, 20); while (ids.has(id)) id += '_'; ids.add(id); let z = 0; const pts = arr(p.pts, 16).filter(Array.isArray).map(([r, y]) => [num(r, 0, 38, 1), (z = Math.max(z, num(y, 0, 110, z)))]); if (pts.length < 2 || z < .1) pts.splice(0, 99, ...FORMS.ball.pts.map((q) => [...q])); pts[0] = [0, 0];
    return { id, name: str(p.name, 'Piece', 30), st: tall(p.st), pts, open: !!p.open, color: ink(p.color), paint: Array.isArray(p.paint) ? arr(p.paint, 120).map((r) => (Array.isArray(r) ? r.slice(0, 240).map(ink) : r == null ? null : ink(r))) : null, flat: num(p.flat, 0, 1, 0), on: typeof p.on === 'string' ? p.on : null, at: [num(p.at?.[0], 0, 1, 1), num(p.at?.[1], -7, 7, 0)], lean: num(p.lean, -3, 3, 0), swing: num(p.swing, -3, 3, 0), spin: num(p.spin, -3.2, 3.2, 0), sink: num(p.sink, -8, 8, 0), copies: Math.round(num(p.copies, 1, 10, 1)), ...(p.hang ? { hang: true } : {}) };
  });
  if (!out.pieces.length) throw new Error('This design has no pieces.');
  const by = new Map(out.pieces.map((p) => [p.id, p])); for (const p of out.pieces) { const seen = new Set([p.id]); let q = p; while (q.on) { if (!by.has(q.on) || seen.has(q.on)) { q.on = null; break; } seen.add(q.on); q = by.get(q.on); } }
  const root = out.pieces.find((p) => !p.on); for (const p of out.pieces) { if (!p.on && p !== root) p.on = root.id; if (!p.on) p.copies = 1; }
  let total = 0; const many = (p) => p.copies * (p.on ? many(by.get(p.on)) : 1); for (const p of out.pieces) total += many(p); if (total > 80) for (const p of out.pieces) p.copies = Math.min(p.copies, 2);
  out.marks = arr(d.marks, 12).filter((m) => m && ['eyes', 'nose', 'smile'].includes(m.kind) && by.has(m.on)).map((m) => ({ kind: m.kind, on: m.on, at: [num(m.at?.[0], 0, 1, .5), num(m.at?.[1], -7, 7, 0)], gap: num(m.gap, .5, 40, 8), size: num(m.size, 3, 40, 9), color: ink(m.color) }));
  return out;
}

const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
/** A design as text for the part of a link after #, which is never sent to a server. */
export async function pack(d) { const b = await pipe(new TextEncoder().encode(JSON.stringify(d, (k, v) => (typeof v === 'number' ? +v.toFixed(3) : v))), new CompressionStream('deflate-raw')); let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
/** What a link holds, not checked yet. */
export async function inflate(t) {
  if (t.length > 200000) throw new Error('This link is too long.'); const b = Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const r = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), dec = new TextDecoder(); let s = ''; for (;;) { const { done, value } = await r.read(); if (done) break; s += dec.decode(value, { stream: true }); if (s.length > 2e6) { r.cancel(); throw new Error('This link is too big.'); } } return JSON.parse(s);
}
export const unpack = async (t) => clean(await inflate(t));
