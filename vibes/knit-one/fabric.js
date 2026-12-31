// A piece of knitting as loops, and the shape of every loop.
// Loops are stored as seen from the right side: rows[r][j], j from left to right. `s` is 1 when the loop came out towards
// the right side (a knit stitch seen from there) and -1 when it came out at the back (a purl).
// Row 0 is the cast-on. Odd rows are worked on the right side, even rows on the wrong side.
import { YARN, NEEDLE, thick, mix } from './yarn.js';
export const H = .788, TALL = 1.236, DEPTH = .26, LIFT = 1.32;   // row height, height of a loop, how far it swings front to back, needle above the feet of its loops
const R = NEEDLE + YARN;

export const loop = (s, on, more = {}) => ({ s, on, ...more });     // on: the loops of the row below that it was pulled through
export const castOn = (n) => [Array.from({ length: n }, () => loop(1, []))];
/** Rows from a chart: one string for each row, k and p as the right side shows them, bottom row first, left to right. */
export function fromChart(n, chart) {
  const rows = castOn(n); for (const line of chart) rows.push([...line].map((c, j) => loop(c === 'p' ? -1 : 1, [j], c === 't' ? { twist: true } : {}))); return rows;
}
/** The same loops as the knitter sees them. On the wrong side left and right change places, and front and back. */
export function seen(rows, back) {
  if (!back) return rows.map((row) => row.map((l) => ({ ...l })));
  return rows.map((row, r) => { const n = row.length, m = r ? rows[r - 1].length : 0; return row.map((_, j) => { const l = row[n - 1 - j]; return { ...l, s: -l.s, on: l.on.map((i) => m - 1 - i) }; }); });
}

/** Works out for each loop what holds it: child = [x, s] of the stitch that was pulled through it. */
export function link(rows, x = (r, j) => j) {
  rows.forEach((row, r) => row.forEach((l, j) => { l.x = x(r, j); l.child = null; }));
  rows.forEach((row, r) => { if (r) for (const l of row) !l.bar && l.on.forEach((i, k) => { const p = rows[r - 1][i]; if (p) p.child = { x: l.x + (k - (l.on.length - 1) / 2) * .27, s: l.s, k }; }); });
  return rows;
}
const sink = (a, b, y) => (a && b ? [(a.x + b.x) / 2, y, -(a.s + b.s) / 2 * DEPTH] : a ? [a.x + .5, y, -a.s * DEPTH] : [b.x - .5, y, -b.s * DEPTH]);
// angle along the loop, sideways, front to back: the lower half follows the loop's own stitch, the upper half the stitch above it
// Found by a search for the shape in which no two strands touch, in plain knitting, garter, ribs and seed stitch (knit-one.test.js measures it).
const SHAPE = [[.203, .12, -1.1, 0], [.4, .12, .99, -.27], [.602, .302, .04, 1.015], [.942, .326, 0, -.82], [1, 0, 0, -1.126]];

/** Eleven points for a loop in the fabric, left to right. A `bar` is what is left of a stitch that ran down: a straight piece of yarn. */
export function lying(row, j, r) {
  if (row[j].bar) { const l = row[j], y = r * H, a = sink(row[j - 1], l, y), b = sink(l, row[j + 1], y); return Array.from({ length: 11 }, (_, i) => { const p = mix(a, b, i / 10), k = Math.sin(i / 10 * Math.PI); return [p[0], p[1] + .22 * k, p[2] * (1 - k)]; }); }
  const l = row[j], y0 = r * H, c = l.child || { x: l.x, s: l.s }, w = l.twist ? -1 : 1, half = (side) => SHAPE.map(([q, dx, a, b]) => {
    const u = (1 - Math.cos(q * Math.PI)) / 2, turn = l.twist && q < .5 ? w : 1, z = (a * l.s + b * c.s) * DEPTH;
    return [l.x + (c.x - l.x) * u + side * (r && !l.on.length && q < .5 ? .36 : dx) * turn, y0 + TALL * u, z + (l.twist && q > .3 && q < .5 ? side * .06 : 0)];
  });
  const L = half(-1), Rt = half(1); return [sink(row[j - 1], l, y0), ...L, ...Rt.slice(0, 4).reverse(), sink(l, row[j + 1], y0)];
}
/** Eleven points for a loop on a needle: the right leg in front, the left leg behind. dist = distance from the needle's tip. */
export function standing(row, j, r, dist = 9) {
  const l = row[j], y0 = r * H, x = l.x, d = DEPTH * l.s, y = y0 + LIFT, q = Math.max(thick(dist), .16) + YARN;
  return [sink(row[j - 1], l, y0), [x - .13, y0 + .12, -d], [x - .14, y0 + .45, l.on.length ? d * .9 : -.05], [x - .15, y - .22, -q * .8], [x - .08, y + .03, -q], [x, y + q, 0], [x + .08, y + .03, q], [x + .15, y - .22, q * .8], [x + .14, y0 + .45, l.on.length ? d * .9 : .05], [x + .13, y0 + .12, -d], sink(l, row[j + 1], y0)];
}
/** A loop of the cast-on edge: twelve points in the order of the yarn. Each loop was pulled through the one to its left,
 *  so both its strands come out of that one. The first loop is the slip knot, with the tail. up = it is still on a needle. */
export function castLoop(row, j, r, up, dist = 9) {
  const l = row[j], x = l.x, y0 = r * H, [, , , a, b, t, d, e] = up ? standing(row, j, r, dist) : lying(row, j, r), z = up ? .24 : (l.child ? l.child.s : 1) * DEPTH * .9;
  if (!j) return [[x - .75, y0 - 1.9, .1], [x - .42, y0 - 1.2, .16], [x - .1, y0 - .55, .06], [x + .06, y0 + .1, .1], [x + .13, y0 + .5, z], e, d, t, b, a, [x - .1, y0 + .35, -.1], [x + .1, y0 - .02, -.24]];
  return [[x - .97, y0 + .5, -.34], [x - .97, y0 + .54, .02], [x - .5, y0 + .33, .34], [x + .13, y0 + .5, z], e, d, t, b, a, [x - .3, y0 + .3, .02], [x - .97, y0 + .22, .04], [x - .97, y0 + .1, -.36]];
}
/** The knot below the first loop. */
export const knot = (x, y) => Array.from({ length: 34 }, (_, i) => { const a = i / 33 * Math.PI * 4.2; return [x + .03 + Math.cos(a) * .25, y - .33 + i / 33 * .5 + Math.sin(a) * .07, .02 + Math.sin(a) * .27]; });
/** A bound-off loop: it lies on its side and holds the next one, one stitch further on (to the left). */
export function bound(row, j, r) {
  const l = row[j], y0 = r * H, x = l.x, d = DEPTH * l.s;
  return [sink(row[j - 1], l, y0), [x - .13, y0 + .12, -d], [x - .16, y0 + .5, d * .4], [x - .5, y0 + .86, -.27], [x - 1, y0 + .7, -.36], [x - 1.34, y0 + .62, .02], [x - 1, y0 + .7, .4], [x - .5, y0 + .88, .33], [x + .14, y0 + .52, d], [x + .13, y0 + .12, -d], sink(l, row[j + 1], y0)];
}
/** From the end of one row up to the start of the next, on the right (side 1) or the left (-1). */
export const edge = (from, to, side) => [from, [Math.max(from[0] * side, to[0] * side) * side + side * .1, from[1] + .16, mix(from, to, .3)[2]], [Math.max(from[0] * side, to[0] * side) * side + side * .12, to[1] - .2, mix(from, to, .7)[2]], to];
export { R };

/** Fabrics with one mistake in them, seen from the right side. Column m, row q. */
export function mistake(kind, n, rows, q, m) {
  const plain = Array.from({ length: rows }, () => 'k'.repeat(n)), put = (c) => { plain[q - 1] = 'k'.repeat(m) + c + 'k'.repeat(n - m - 1); return fromChart(n, plain); };
  if (kind === 'purl') return put('p'); if (kind === 'twist') return put('t');
  const R = fromChart(n, plain);
  if (kind === 'drop') for (let r = q; r <= rows; r++) R[r][m] = { ...loop(1, [m]), bar: true, on: [m] };
  if (kind === 'over') for (let r = q; r <= rows; r++) R[r] = Array.from({ length: n + 1 }, (_, j) => loop(1, r > q ? [j] : j === m ? [] : [j - (j > m)]));
  if (kind === 'two') for (let r = q; r <= rows; r++) R[r] = Array.from({ length: n - 1 }, (_, j) => loop(1, r > q ? [j] : j === m ? [j, j + 1] : [j + (j > m)]));
  return R;
}
