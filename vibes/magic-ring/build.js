// Puts the pieces together: where each one sits, and every copy of it. A frame is { x, y, z, p }: three axes and a place.
import { rounds, fit, YARN } from './pattern.js';
const TAU = Math.PI * 2;
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], mul = (a, k) => a.map((v) => v * k), len = (a) => Math.hypot(...a), unit = (a) => mul(a, 1 / (len(a) || 1));
export const turn = (v, axis, a) => { const c = Math.cos(a), s = Math.sin(a); return add(add(mul(v, c), cross(axis, v), s), axis, dot(axis, v) * (1 - c)); };
export const dir = (f, v) => add(add(mul(f.x, v[0]), f.y, v[1]), f.z, v[2]), put = (f, v) => add(dir(f, v), f.p);
export const inside = (f, w) => { const d = add(w, f.p, -1); return [dot(d, f.x), dot(d, f.y), dot(d, f.z)]; };
const chain = (f, g) => ({ x: dir(f, g.x), y: dir(f, g.y), z: dir(f, g.z), p: put(f, g.p) }), ONE = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], p: [0, 0, 0] };
const back = (f) => ({ x: [f.x[0], f.y[0], f.z[0]], y: [f.x[1], f.y[1], f.z[1]], z: [f.x[2], f.y[2], f.z[2]], p: [-dot(f.p, f.x), -dot(f.p, f.y), -dot(f.p, f.z)] });

/** One piece on its own: rounds, colours, its true shape. */
export function shape(piece) {
  const r = rounds(piece.pts, piece.open, piece.st), colors = fit(piece.paint, r.counts, piece.color), b = (1 - .88 * (piece.flat || 0)), a = Math.sqrt(2 - b * b);
  // where along the round each angle is: on a flattened piece the stitches still have one width
  const arc = [0]; for (let i = 1; i <= 96; i++) { const x = Math.PI - TAU * (i - .5) / 96; arc.push(arc[i - 1] + Math.hypot(a * Math.cos(x), b * Math.sin(x))); }
  return { arc: arc.map((v) => v / arc[96]), piece, ...r, colors, N: r.counts.length, wide: a, thin: b, y0: piece.on ? r.rings.at(-1)[1] : 0 };
}
/** The angle of a place on the round (0 to 1, from the centre back, the way a right-handed person works), and back. */
export function angle(s, f) { f -= Math.floor(f); let i = 1; while (i < 96 && s.arc[i] < f) i++; return Math.PI - TAU * (i - 1 + (f - s.arc[i - 1]) / (s.arc[i] - s.arc[i - 1])) / 96; }
export function along(s, a) { let x = (Math.PI - a) / TAU; x = (x - Math.floor(x)) * 96; const i = Math.min(95, Math.floor(x)); return s.arc[i] + (s.arc[i + 1] - s.arc[i]) * (x - i); }
/** The middle of stitch j of round i, in rounds from the start: the work climbs in a spiral, so there is no step where a round begins. Double crochet is closed round by round. */
export function height(s, i, j) { const k = s.piece.st === 'dc' ? 0 : Math.min(1, i / 3, s.piece.open ? 1 : (s.N - 1 - i) / 3); return i + .5 + k * ((j + .5) / s.counts[i] - .5); }
/** The stitch at a place { t, a }. */
export function stitch(s, t, a) { const f = along(s, a), at = (i) => { const j = Math.min(s.counts[i] - 1, Math.floor(f * s.counts[i])); return { i, j, d: Math.abs(height(s, i, j) - t) }; }, c = Math.min(s.N - 1, Math.floor(t)); return [c - 1, c, c + 1].filter((i) => i >= 0 && i < s.N).map(at).reduce((x, y) => (y.d < x.d ? y : x)); }
/** Radius and height at t rounds from the start. */
export function ring(s, t) { const k = Math.min(s.N - 1, Math.max(0, Math.floor(t))), u = Math.min(1.6, Math.max(0, t - k)), a = s.rings[k], b = s.rings[k + 1]; return [Math.max(.05, a[0] + (b[0] - a[0]) * u), a[1] + (b[1] - a[1]) * u - s.y0]; }
/** A place on the surface, and the way out of it. Angle 0 is the front; `up` is along the work. */
export function surf(s, t, a) {
  const [r, y] = ring(s, t), p = ring(s, Math.max(0, t - .8)), q = ring(s, Math.min(s.N, t + .8)), d = [q[0] - p[0], q[1] - p[1]], l = Math.hypot(...d) || 1, sn = Math.sin(a), cs = Math.cos(a);
  return { p: [r * s.wide * sn, y, r * s.thin * cs], n: unit([d[1] / l * sn / s.wide, -d[0] / l, d[1] / l * cs / s.thin]), up: unit([d[0] * s.wide * sn, d[1], d[0] * s.thin * cs]) };
}
/** The surface place nearest to a local point: { t, a }. */
export function nearest(s, v) {
  const a = Math.atan2(v[0] / s.wide, v[2] / s.thin), r = Math.hypot(v[0] / s.wide, v[2] / s.thin), y = v[1] + s.y0; let best = Infinity, t = 0;
  for (let k = 0; k < s.N; k++) { const A = s.rings[k], B = s.rings[k + 1], d = [B[0] - A[0], B[1] - A[1]], u = Math.min(1, Math.max(0, ((r - A[0]) * d[0] + (y - A[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2))), e = (A[0] + d[0] * u - r) ** 2 + (A[1] + d[1] * u - y) ** 2; if (e < best) { best = e; t = k + u; } }
  return { t, a };
}
const edge = (s) => s.rings.at(-1)[0];
function seat(s, on) {
  const { piece } = s, [f, a] = piece.at, top = f >= 1, low = f <= 0, wide = Math.max(...s.rings.map((r) => r[0])), t = f * on.N;
  const at = top ? { p: [0, on.rings.at(-1)[1] - on.y0, 0], n: [0, 1, 0] } : low ? { p: [0, -on.y0, 0], n: [0, -1, 0] } : surf(on, t, a), p = put(on.frame, at.p), n = unit(dir(on.frame, at.n));
  const R = (piece.open ? edge(s) : 1) * (piece.flat ? s.thin : 1), under = top && on.piece.open ? edge(on) : 0, rho = Math.max(ring(on, t)[0], 1), tall = s.rings.at(-1)[1], sink = under ? (under < wide ? wide - Math.sqrt(wide ** 2 - under ** 2) : wide * .5) + .3 : Math.min((top || low ? 0 : Math.min(R * R / (2 * rho), R) * .7) + (piece.open ? .25 : .5), tall - .5);
  // lean lifts it up or lets it hang, swing turns it to the front, spin turns it round itself
  const UP = [0, 1, 0]; let h = cross(n, UP); h = len(h) < .15 ? [1, 0, 0] : unit(h); let o = turn(n, h, piece.lean || 0); const side = unit([o[0], 0, o[2]]), way = Math.abs(o[1]) > .999 ? 0 : (cross(side, [0, 0, 1])[1] >= 0 ? 1 : -1); o = unit(turn(o, UP, way * (piece.swing || 0)));
  const ax = cross(UP, o), l = len(ax); let z = l < 1e-4 ? [0, 0, 1] : turn([0, 0, 1], unit(ax), Math.atan2(l, o[1])); z = turn(z, o, piece.spin || 0); const y = mul(o, -1), x = cross(y, z);
  return { x, y, z, p: add(p, n, -sink + (piece.sink || 0) * -1) };
}

/** The whole toy: every piece with its frame, its copies, the marks on it, and the box around it all. */
export function build(doc) {
  const by = new Map(), list = doc.pieces.map((p) => { const s = shape(p); by.set(p.id, s); return s; }), box = [[1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]];
  const place = (s) => {
    if (s.frame) return; const on = s.piece.on && by.get(s.piece.on); if (!on) { s.frame = s.piece.hang ? { x: [-1, 0, 0], y: [0, -1, 0], z: [0, 0, 1], p: ONE.p } : ONE; s.copies = [ONE]; return; } place(on); s.frame = seat(s, on); const F = on.frame, B = back(F), n = s.piece.copies;
    const own = n === 1 ? [ONE] : n === 2 ? [ONE, chain(chain(F, { ...ONE, x: [-1, 0, 0] }), B)] : Array.from({ length: n }, (_, k) => { const a = TAU * k / n; return chain(chain(F, { x: turn(ONE.x, ONE.y, a), y: ONE.y, z: turn(ONE.z, ONE.y, a), p: ONE.p }), B); });
    s.copies = on.copies.flatMap((c) => own.map((o) => chain(c, o)));
  };
  list.forEach(place);
  for (const s of list) for (const c of s.copies) for (let k = 0; k <= s.N; k++) for (let a = 0; a < 8; a++) { const w = put(c, put(s.frame, surf(s, k, a * TAU / 8).p)); for (let d = 0; d < 3; d++) { box[0][d] = Math.min(box[0][d], w[d] - .2); box[1][d] = Math.max(box[1][d], w[d] + .2); } }
  const marks = doc.marks.map((m) => { const s = by.get(m.on); return s && { mark: m, s, ...mark(m, s) }; }).filter(Boolean);
  return { kind: 'toy', list, by, marks, box };
}
/** Eyes, nose and smile: places on the surface, in world space. */
function mark(m, s) {
  const c = surf(s, m.at[0] * s.N, m.at[1]), n = dir(s.frame, c.n); let up = add([0, 1, 0], n, -n[1]); up = len(up) < .2 ? add([0, 0, 1], n, -n[2]) : up; up = unit(up); const right = cross(up, n), p = put(s.frame, c.p);
  const on = (u, v) => { const q = nearest(s, inside(s.frame, add(add(p, right, u), up, v))), r = surf(s, q.t, q.a); return { p: put(s.frame, r.p), n: dir(s.frame, r.n), up, t: q.t, a: q.a }; };
  if (m.kind === 'eyes') return { spots: [on(-m.gap / 2, 0), on(m.gap / 2, 0)] }; if (m.kind === 'nose') return { spots: [on(0, 0)] };
  return { spots: Array.from({ length: 13 }, (_, i) => { const u = i / 6 - 1; return on(u * m.gap / 2, m.gap * .28 * (u * u - .5)); }) };
}
export const stitches = (s) => s.counts.reduce((a, b) => a + b, 0);
/** Yarn by colour, over all copies, in stitch widths. */
export function tally(doc, built) { const n = doc.colors.map(() => 0); if (doc.kind === 'flat') doc.cells.forEach((r) => r.forEach((c) => n[c] += YARN[doc.st])); else for (const s of built.list) for (const r of s.colors) for (const c of r) n[c] += s.copies.length * YARN[s.piece.st]; return n; }
