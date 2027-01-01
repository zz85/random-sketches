// Filet crochet: a net of open and filled squares. A design is rows of 0 (open) and 1, 2, 3... (filled, with that yarn), the top row first, as you see it.
// Every square is three stitches wide and shares its side posts with its neighbours, so a row has 3 x squares + 1 stitches.
import { group } from './pattern.js'; import { called } from './photo.js';
export const MIN = 5, MAX = 100, blank = (w, h) => Array.from({ length: h }, () => Array(w).fill(0)), copy = (g) => g.map((r) => [...r]), flip = (g) => g.map((r) => [...r].reverse()), turn = (g) => g[0].map((_, x) => g.map((r) => r[x]).reverse());
const half = (t) => t.trim().split('\n').map((l) => { const a = [...l.trim()].map((c) => +(c === '#')); return [...a, ...a.slice(0, -1).reverse()]; }), full = (t) => t.trim().split('\n').map((l) => [...l.trim()].map((c) => +(c === '#')));
/** Eight-fold, from one slice: the pairs [x, y] with 0 <= x <= y, measured from the middle. */
const star = (r, p) => { const g = blank(2 * r + 1, 2 * r + 1); for (const [x, y] of p) for (const [a, b] of [[x, y], [y, x]]) for (const s of [1, -1]) for (const t of [1, -1]) g[r + a * s][r + b * t] = 1; return g; };
export const MOTIFS = {
  Heart: half(`
..##...
.####..
######.
#######
#######
.######
..#####
...####
....###
.....##
......#`), Rose: full(`
......#####......
....##.....##....
...#..#####..#...
..#.##.....##.#..
..##..#####..##..
.#.#.#.....#.#.#.
.#.#.#.###.#.#.#.
.#.#.#.#.#.#.#.#.
.#.##..##..#.##..
..#..##...##..#..
..##...###...##..
...###.....###...
.....#######.....
.###....#........
#####...#...###..
.#####..#..#####.
..####..#.#####..
....##..#.###....
......#.##.......
.......##........
........#........`), Butterfly: half(`
.......#.
........#
.###....#
#####...#
##.###..#
#...###.#
##.######
.########
..#######
.....####
..#######
.####.###
.##.###.#
.######.#
..####..#
...##....`), Tulip: half(`
#...#
##.##
#####
#####
#####
.####
..###
....#
#...#
##..#
###.#
.####
..###
....#`), Cat: full(`
#...#........
##.##........
#####........
#.#.#........
#####.....##.
.###.......##
.####.......#
.######.....#
.#######....#
.########..##
.########.##.
.##.######...
.##.##.###...
.##.##.####..`), Bird: full(`
.....####......
....######.....
....##.###.....
..########.....
....######....#
....#######.###
...###########.
...##########..
...#########...
....#######....
.....#####.....
......#.#......
......#.#......
.....##.##.....`), Leaf: half(`
......#
.....##
....#.#
...##.#
..#.#.#
.##.#.#
.#.##.#
##.#.##
#.##.#.
##.#.##
.##.##.
..##.##
...####
......#
......#`), Tree: half(`
......#
.....##
....###
...####
.....##
....###
...####
..#####
....###
...####
..#####
.######
#######
......#
......#`), Snowflake: star(8, [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [0, 6], [0, 7], [0, 8], [1, 2], [1, 5], [2, 6], [1, 7], [2, 2], [3, 3], [4, 4], [5, 5], [3, 5], [1, 1]]), Star: half(`
......#
......#
.....##
.....##
#######
.######
..#####
...####
..#####
..###.#
.###...
.#.....`), Flower: star(5, [[0, 0], [1, 2], [0, 3], [1, 3], [2, 3], [0, 4], [1, 4], [2, 4], [0, 5], [1, 5], [3, 3]]), Diamond: star(4, [[0, 4], [1, 3], [2, 2], [0, 2], [1, 1], [0, 0]]), Bow: half(`
##.....
####...
#####.#
#######
#######
#####.#
####.##
##..##.
...##..`),
};
// Letters, 5 x 7, one number a column, the lowest bit at the top.
const FONT = { A: '7e1111117e', B: '7f49494936', C: '3e41414122', D: '7f4141221c', E: '7f49494941', F: '7f09090901', G: '3e41415132', H: '7f0808087f', I: '417f41', J: '2040413f01', K: '7f08142241', L: '7f40404040', M: '7f0204027f', N: '7f0408107f', O: '3e4141413e', P: '7f09090906', Q: '3e4151215e', R: '7f09192946', S: '4649494931', T: '01017f0101', U: '3f4040403f', V: '1f2040201f', W: '7f2018207f', X: '6314081463', Y: '0304780403', Z: '6151494543', 0: '3e5149453e', 1: '427f40', 2: '4261514946', 3: '2141454b31', 4: '1814127f10', 5: '2745454539', 6: '3c4a494930', 7: '0171090503', 8: '3649494936', 9: '064949291e', '&': '3649552250', '-': '080808', '!': '5f', '+': '08083e0808', '.': '60', "'": '03', ' ': '0000' };
export const LETTERS = Object.keys(FONT);
/** A word as squares, or null when none of it can be written. Accents are dropped. */
export function word(t) { const cols = []; for (const c of t.normalize('NFD').toUpperCase()) if (FONT[c]) { if (cols.length) cols.push(0); for (const h of FONT[c].match(/../g)) cols.push(parseInt(h, 16)); } return cols.some(Boolean) ? Array.from({ length: 7 }, (_, y) => cols.map((v) => v >> y & 1)) : null; }

/** A motif on a grid, its corner at x, y. What is filled there stays filled. */
export function stamp(g, m, x, y) { const out = copy(g); m.forEach((r, j) => r.forEach((v, i) => { if (v && out[y + j]?.[x + i] !== undefined) out[y + j][x + i] = v; })); return out; }
/** A motif all over the grid, whole ones only, in the middle. */
export function repeat(g, m, gap = 2) { const W = g[0].length, H = g.length, w = m[0].length, h = m.length, nx = Math.floor((W - 2 + gap) / (w + gap)), ny = Math.floor((H - 2 + gap) / (h + gap)), x0 = Math.floor((W - nx * (w + gap) + gap) / 2), y0 = Math.floor((H - ny * (h + gap) + gap) / 2); let out = g; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) out = stamp(out, m, x0 + i * (w + gap), y0 + j * (h + gap)); return nx > 0 && ny > 0 ? out : null; }
export function resize(g, w, h) { const x = Math.floor((w - g[0].length) / 2), y = Math.floor((h - g.length) / 2); return stamp(blank(w, h), g, x, y); }
/** Only the part with filled squares. */
export function trim(g) { const ys = g.flatMap((r, y) => (r.some(Boolean) ? [y] : [])), xs = g[0].flatMap((_, x) => (g.some((r) => r[x]) ? [x] : [])); return ys.length ? g.slice(ys[0], ys.at(-1) + 1).map((r) => r.slice(xs[0], xs.at(-1) + 1)) : null; }

export const COLORS = ['#cf2f3c', '#e79aa6', '#e0ac34', '#4c7a45', '#1f9c8f', '#2f62b5', '#5a2a4d', '#f5ead8'], MOST = 12;
export const names = (colors) => colors.reduce((a, h) => [...a, called(h, a)], []);
/** The yarn of the open squares, as an index: the chosen one, or the one that fills most squares. */
export function net(d) { if (d.net != null) return d.net; const n = d.colors.map((_, i) => d.rows.flat().filter((v) => v === i + 1).length), m = Math.max(...n); return m ? n.indexOf(m) : 0; }
/** All yarns a design needs. */
export const yarns = (d) => { const s = new Set(d.rows.flat().filter(Boolean).map((v) => v - 1)); if (!s.size || d.rows.flat().includes(0)) s.add(net(d)); return [...s].sort((a, b) => a - b); };
export const chain = (g) => { const r = g.at(-1); return (left) => 3 * r.length + (r[left ? 0 : r.length - 1] ? 3 : 5); };
/** The rows to crochet, from the bottom: { n, dir, runs: [[filled, count]], squares, stitches }. */
export function rows(g, { left = false, terms = 'us', names, open } = {}) {
  const [dc, skip] = terms === 'uk' ? ['tr', 'miss'] : ['dc', 'skip'], mesh = (k) => (k > 1 ? `(ch 2, ${skip} 2, 1 ${dc}) × ${k}` : `ch 2, ${skip} 2, 1 ${dc}`);
  return [...g].reverse().map((row, i) => {
    const back = (i % 2 === 0) !== left, r = back ? [...row].reverse() : row, runs = []; for (const v of r) { if (runs.at(-1)?.[0] === v) runs.at(-1)[1]++; else runs.push([v, 1]); }
    // with more than one yarn every run says which
    const yarn = (v, t) => (names ? `${names[v ? v - 1 : open]}: ${t}` : t), [[f, k], ...rest] = runs, out = f ? (i ? [`ch 3, ${3 * k} ${dc}`] : [`1 ${dc} in the 4th ch from the hook, ${3 * k - 1} ${dc}`]) : [i ? `ch 5, ${skip} 2, 1 ${dc}` : `1 ${dc} in the 8th ch from the hook`, ...(k > 1 ? [mesh(k - 1)] : [])]; out[0] = yarn(f, out[0]); for (const [v, n] of rest) out.push(yarn(v, v ? `${3 * n} ${dc}` : mesh(n)));
    return { n: i + 1, dir: back ? '←' : '→', runs, squares: group(r.map((v) => ({ op: v ? (names ? names[v - 1] : 'filled') : 'open', c: 0 }))).map((q) => { const t = q.items.map((x) => `${x.n} ${x.op}`).join(', '); return q.rep > 1 ? `(${t}) × ${q.rep}` : t; }).join(', '), stitches: out.join(', ') };
  });
}
export const THREADS = [{ id: 'lace', name: 'Crochet thread no. 10', hook: '1.5', cm: .8 }, { id: 'sport', name: 'Sport yarn', hook: '3.5', cm: 1.4 }, { id: 'dk', name: 'DK yarn', hook: '4', cm: 1.6 }, { id: 'worsted', name: 'Worsted / aran yarn', hook: '5', cm: 2 }];
/** Metres of each yarn, about: a tall stitch takes some 16 times the width of a stitch, a chain 3.5. */
export const metres = (d, cm) => { const w = d.colors.map(() => 0), o = net(d); for (const r of d.rows) { for (const v of r) if (v) w[v - 1] += 48; else w[o] += 23; w[(r.at(-1) || o + 1) - 1] += 16; } return w.map((v) => v * cm / 3 * 1.1 / 100); };
export function key(g, { left = false, terms = 'us', names, open } = {}) { const [dc, name, skip] = terms === 'uk' ? ['tr', 'treble', 'miss'] : ['dc', 'double crochet', 'skip']; return [`Chain ${chain(g)(left)} to start.`, `Open square: chain 2, ${skip} 2 stitches, 1 ${dc} (${name}).`, `Filled square: 3 ${dc}. Over an open square, the first two go into its space.`, `Turn after each row. Chain 3 counts as the first ${dc} of a row, chain 5 as a ${dc} and the first open space. The last ${dc} of a row goes into the top of that chain.`, ...(names ? [`Work the open squares with ${names[open]}. A colour name means filled squares of that colour. Change colour on the last pull through of the stitch before, and carry the other yarn along inside the filled squares.`] : [])]; }

const clampInt = (v, a, b, d) => (Number.isFinite(v) ? Math.min(b, Math.max(a, Math.round(v))) : d);
/** Any data into a design, or an error. */
export function clean(d) { const r = Array.isArray(d?.rows) ? d.rows.slice(0, MAX).filter((x) => typeof x === 'string') : [], w = clampInt(r[0]?.length, MIN, MAX, 0); if (!w || r.length < MIN) throw new Error('This is not a filet design.'); const hex = (Array.isArray(d.colors) ? d.colors : []).slice(0, MOST).filter((c) => /^#[0-9a-f]{6}$/i.test(c)), colors = hex.length ? hex : [...COLORS]; return { name: typeof d.name === 'string' && d.name.trim() ? d.name.slice(0, 60) : 'Filet', rows: r.map((x) => Array.from({ length: w }, (_, i) => { const v = parseInt(x[i], 36); return v <= colors.length ? v : 0; })), colors, net: Number.isInteger(d.net) && d.net >= 0 && d.net < colors.length ? d.net : null, thread: THREADS.some((t) => t.id === d.thread) ? d.thread : 'lace', at: clampInt(d.at, 0, r.length, 0) }; }
export const plainData = (d) => ({ ...d, rows: d.rows.map((r) => r.map((v) => v.toString(36)).join('')) });
export function sample() { let g = blank(29, 29); g = stamp(g, MOTIFS.Rose.map((r, y) => r.map((v) => (v && y > 12 ? 4 : v))), 6, 4); g.forEach((r, y) => r.forEach((_, x) => { const e = Math.min(x, y, 28 - x, 28 - y); if (e === 0 || (e === 1 && (x + y) % 2 === 0)) g[y][x] = 1; })); return { name: 'Rose', rows: g, colors: [...COLORS], net: 7, thread: 'lace', at: 0 }; }
