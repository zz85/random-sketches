// Granny squares: a blanket of squares, crocheted together, with a border. Everything is double crochet, worked in the round from the middle.
// A round is as deep as a double crochet (T), and each side grows by twice that: one group of three and a chain, or four stitches of a solid square.
import { TALL, WORDS } from './pattern.js';
export const T = TALL.dc, HOLE = .45, SEAM = .55; const STEP = 2 * T, half = (k) => HOLE + k * T;
export const side = (d) => 2 * half(d.rounds), pitch = (d) => side(d) + SEAM, spread = (d) => [d.grid[0].length * pitch(d) - SEAM, d.grid.length * pitch(d) - SEAM];
/** Outer size in stitches, with the border. */
export const outer = (d) => spread(d).map((v) => v + 2 * T * d.border.length);

/** One side of round k, pointing up, middle at 0: stitches [base x, base y, top x, top y] and chains [x, y, x, y]. */
function edge(style, k) {
  const y0 = half(k - 1), y1 = half(k), st = [], ch = [];
  if (style === 'solid') { const n = 4 * k - 1, s = STEP / 4; for (let j = 0; j < n; j++) { const x = (j - (n - 1) / 2) * s, b = k === 1 ? x * .35 : Math.sign(x) * Math.min(Math.abs(x), y0 - .1 + .12 * (Math.abs(x) - y0)); st.push([b, y0, x, y1]); } }
  else for (let i = 0; i < k; i++) { const c = (i - (k - 1) / 2) * STEP; for (const j of [-1, 0, 1]) st.push([c + j * .3, y0 - (k > 1 ? .12 : 0), c + j * .98, y1]); if (i) ch.push([c - STEP + 1.4, y1 - .12, c - 1.4, y1 - .12]); }
  const x = st.at(-1)[2] + .42, q = y1 - .1; ch.push([x, q, q, q + .02], [q + .02, q, q, x]); return { st, ch };
}
const quarter = ([x, y, u, v], n) => { for (; n; n--) [x, y, u, v] = [y, -x, v, -u]; return [x, y, u, v]; };
/** All stitches of one square up to a round: { st: [[x, y, x, y], colour], ch }. */
export function square(sq, upto) { const st = [], ch = []; for (let k = 1; k <= upto; k++) { const e = edge(sq.style, k), c = sq.rings[k - 1]; for (let q = 0; q < 4; q++) { for (const s of e.st) st.push([quarter(s, q), c]); for (const s of e.ch) ch.push([quarter(s, q), c]); } } return { st, ch }; }
/** Stitches on one side of a border round, for m squares along it. */
export const along = (d, m, k) => m * (4 * d.rounds + 1) + 2 + 4 * k;
/** The whole blanket. only: { square, upto } for one square, { border: n } for a border that is not finished. */
export function lay(d, only) {
  if (only?.square != null) { const r = half(only.upto); return { ...square(d.squares[only.square], only.upto), sc: [], box: [[-r, -r, -.4], [r, r, .4]] }; }
  const [W, H] = spread(d), P = pitch(d), st = [], ch = [], sc = [], kinds = d.squares.map((s) => square(s, d.rounds)), x0 = -W / 2 + side(d) / 2, y0 = -H / 2 + side(d) / 2, move = (l, x, y, to) => { for (const [s, c] of l) to.push([[s[0] + x, s[1] + y, s[2] + x, s[3] + y], c]); };
  d.grid.forEach((row, r) => row.forEach((k, c) => { move(kinds[k].st, x0 + c * P, y0 + r * P, st); move(kinds[k].ch, x0 + c * P, y0 + r * P, ch); }));
  const seam = (L, put) => { const n = Math.round(L / .98); for (let i = 0; i < n; i++) sc.push([put(-L / 2 + L * i / n, -L / 2 + L * (i + 1) / n), d.join]); };
  for (let c = 1; c < d.grid[0].length; c++) { const x = -W / 2 + c * P - SEAM / 2; seam(H, (a, b) => [x, a, x, b]); } for (let r = 1; r < d.grid.length; r++) { const y = -H / 2 + r * P - SEAM / 2; seam(W, (a, b) => [a, y, b, y]); }
  const B = only?.border ?? d.border.length; for (let k = 0; k < B; k++) for (let q = 0; q < 4; q++) {
    const [w, h, m] = q % 2 ? [H, W, d.grid.length] : [W, H, d.grid[0].length], n = along(d, m, k), y1 = h / 2 + k * T, top = w / 2 + (k + 1) * T, low = w / 2 + k * T, c = d.border[k], s = 2 * (top - .75) / (n - 1), y2 = y1 + T; for (let j = 0; j < n; j++) { const x = (j - (n - 1) / 2) * s; st.push([quarter([Math.sign(x) * Math.min(Math.abs(x) * (low + .2) / (top - .75), low - .05), y1, x, y2], q), c]); }
    // the corner chains end on the next side, whose own middle is another one: both corners are the same point
    const e = y2 - .1; ch.push([quarter([top - .35, e, top - .1, e - .02], q), c], [quarter([top - .1, e, top - .1, y2 - .75], q), c]);
  }
  const [X, Y] = [W / 2 + B * T, H / 2 + B * T]; return { st, ch, sc, box: [[-X, -Y, -.4], [X, Y, .4]] };
}
/** What lies at a place of the blanket: { row, col, kind, k } for a round of a square, { border } or { join }. */
export function at(d, x, y) {
  const [W, H] = spread(d), P = pitch(d), out = Math.max(Math.abs(x) - W / 2, Math.abs(y) - H / 2); if (out > 0) { const k = Math.floor(out / T); return k < d.border.length ? { border: k } : null; }
  const u = x + W / 2, v = y + H / 2, col = Math.floor(u / P), row = Math.floor(v / P), a = u - col * P, b = v - row * P, S = side(d); if (a > S || b > S) return { join: true }; const r = Math.max(Math.abs(a - S / 2), Math.abs(b - S / 2)); return { row, col, kind: d.grid[row][col], k: Math.min(d.rounds - 1, Math.max(0, Math.floor((r - HOLE) / T))) };
}
/** Yarn by colour, in stitch widths, and how many of each square. */
export function use(d) {
  const made = d.squares.map((_, i) => d.grid.flat().filter((k) => k === i).length), yarn = d.colors.map(() => 0), add = (l, k, n = 1) => { for (const [, c] of l) yarn[c] += k * n; }; d.squares.forEach((s, i) => { const q = square(s, d.rounds); add(q.st, 13.5, made[i]); add(q.ch, 3.5, made[i]); }); const all = lay({ ...d, squares: d.squares.map((s) => ({ ...s, rings: [] })), rounds: d.rounds }); for (const [, c] of all.sc) yarn[c] += 7.5; for (const [k, c] of d.border.entries()) yarn[c] += 2 * (along(d, d.grid[0].length, k) + along(d, d.grid.length, k)) * 13.5 + 8 * 3.5; return { made, yarn };
}
export function steps(d, sq, terms) {
  const dc = WORDS[terms].dc; return sq.rings.slice(0, d.rounds).map((c, i) => { const k = i + 1, solid = sq.style === 'solid'; return { from: k, to: k, n: solid ? 16 * k - 4 : 12 * k, color: c === sq.rings[i - 1] ? null : c, multi: false, say: k === 1 ? `(3 ${dc}, ch 2) × 4 in a magic ring` : solid ? `(2 ${dc}, ch 2, 2 ${dc}) in each corner space, 1 ${dc} in each stitch between` : `(3 ${dc}, ch 2, 3 ${dc}) in each corner space, ${k > 2 ? `3 ${dc} in each ch-1 space, ` : ''}ch 1 between the groups` }; });
}
export function borderSteps(d, terms) { const dc = WORDS[terms].dc; return d.border.map((c, k) => ({ from: k + 1, to: k + 1, n: 2 * (along(d, d.grid[0].length, k) + along(d, d.grid.length, k)), color: c === d.border[k - 1] ? null : c, multi: false, say: k ? `1 ${dc} in each stitch, (2 ${dc}, ch 2, 2 ${dc}) in each corner space` : `1 ${dc} in each stitch, each ch-1 space and each corner space beside a seam, (2 ${dc}, ch 2, 2 ${dc}) in the four corners of the blanket` })); }
export const ORDERS = { checks: ['Checks', (r, c, n) => (r + c) % n], stripes: ['Stripes', (r, c, n) => r % n], frames: ['Frames', (r, c, n, R, C) => Math.min(r, c, R - 1 - r, C - 1 - c) % n] };
/** Mixed up, but the same two never side by side when there are three or more. */
export function mix(R, C, n, rnd = Math.random) { const g = []; for (let r = 0; r < R; r++) { g.push([]); for (let c = 0; c < C; c++) { const free = [...Array(n).keys()].filter((k) => k !== g[r][c - 1] && k !== g[r - 1]?.[c]), from = free.length ? free : [...Array(n).keys()]; g[r].push(from[Math.floor(rnd() * from.length)]); } } return g; }
