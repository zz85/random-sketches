// From a drawn outline to a crochet pattern, and from the pattern to the shape it really makes.
// All lengths are in stitches (the width of one single crochet = 1), so a thicker yarn makes a bigger toy with the same pattern.
/** Height of a round. At these heights a flat circle grows by 6, 8 or 12 stitches a round, as every pattern book says. */
export const TALL = { sc: .96, hdc: 1.3, dc: 1.91 }, H = TALL.sc, GROW = { sc: 6, hdc: 8, dc: 12 };
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** A smooth line through the outline's points [r, z], z never falling. Ends on the axis are rounded off. */
export function curve(pts, per = 14) {
  const a = pts[0], z = pts.at(-1), p = [a[0] < .01 ? [-pts[1][0], pts[1][1]] : [2 * a[0] - pts[1][0], 2 * a[1] - pts[1][1]], ...pts, z[0] < .01 ? [-pts.at(-2)[0], pts.at(-2)[1]] : [2 * z[0] - pts.at(-2)[0], 2 * z[1] - pts.at(-2)[1]]];
  const out = [[...a]]; let top = a[1];
  for (let i = 1; i < p.length - 2; i++) {
    const q = p.slice(i - 1, i + 3), t = [0]; for (let k = 1; k < 4; k++) t[k] = t[k - 1] + Math.max(.03, Math.hypot(q[k][0] - q[k - 1][0], q[k][1] - q[k - 1][1])) ** .5;
    for (let s = 1; s <= per; s++) {
      const x = t[1] + (t[2] - t[1]) * s / per, mix = (A, B, u, v) => [0, 1].map((d) => (A[d] * (v - x) + B[d] * (x - u)) / (v - u));
      const A1 = mix(q[0], q[1], t[0], t[1]), A2 = mix(q[1], q[2], t[1], t[2]), A3 = mix(q[2], q[3], t[2], t[3]), c = mix(mix(A1, A2, t[0], t[2]), mix(A2, A3, t[1], t[3]), t[1], t[2]);
      top = Math.max(top, c[1]); out.push([Math.max(0, c[0]), top]);
    }
  }
  return out;
}

const LISTS = Object.fromEntries([6, 8, 12].map((b) => { const l = new Set([4, 6, 8, 9, 10, 12, 14, 15, 16, 18, 20, 21]); if (b === 6) l.delete(20); for (let n = 24; n <= 240; n++) if (n % (b === 8 ? 8 : 6) === 0) l.add(n); return [b, [...l].sort((x, y) => x - y)]; }));
/** Stitch counts near the wanted ones that a person would like to crochet: mostly sixes (eights and twelves for taller stitches), few changes, never more than double or less than half. */
export function tidy(want, base = 6) {
  const COUNTS = LISTS[base], odd = (c) => (c % base === 0 ? 0 : c <= (base === 6 ? 12 : base) ? .5 : c <= 2 * base && base === 8 ? 1.5 : base === 12 && c % 6 === 0 ? 1 : 3);
  let last = new Map(); const back = [];
  want.forEach((w, i) => {
    const now = new Map(), from = new Map(), near = COUNTS.filter((c) => Math.abs(c - w) <= 7 + w * .1 || (i === 0 && c <= base * 4 / 3));
    for (const c of near.length ? near : [COUNTS.at(-1)]) {
      const own = (c - w) ** 2 / (1 + w / 14) + odd(c) + (!i && c > base ? 1 : 0); if (!i) { if (c <= base * 1.5) now.set(c, own); continue; }
      let best = Infinity, b = 0; for (const [p, v] of last) { if (c > 2 * p || c < p / 2) continue; const s = v + (c === p ? 0 : .35); if (s < best) { best = s; b = p; } }
      if (best < Infinity) { now.set(c, best + own); from.set(c, b); }
    }
    if (!now.size) for (const [p, v] of last) { const c = COUNTS.filter((x) => x <= 2 * p && x >= p / 2).reduce((a, x) => (Math.abs(x - w) < Math.abs(a - w) ? x : a)), s = v + (c - w) ** 2; if (s < (now.get(c) ?? Infinity)) { now.set(c, s); from.set(c, p); } }
    back.push(from); last = now;
  });
  let c = [...last].reduce((a, b) => (b[1] < a[1] ? b : a))[0]; const out = [c]; for (let i = want.length - 1; i > 0; i--) out.unshift(c = back[i].get(c)); return out;
}

/** The rounds of an outline: counts, and rings [r, z] of the shape these counts really give (ring 0 is the magic ring's hole). */
export function rounds(pts, open, st = 'sc') {
  const H = TALL[st];
  const line = curve(pts), len = [0]; for (let i = 1; i < line.length; i++) len.push(len[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const L = len.at(-1), N = clamp(Math.round(L / H) - (open ? 0 : 1), 2, 120), step = L / (N + (open ? 0 : 1)); let k = 0;
  const want = Array.from({ length: N }, (_, i) => { const s = Math.min(L, (i + 1) * step); while (k < len.length - 2 && len[k + 1] < s) k++; const u = (s - len[k]) / Math.max(1e-6, len[k + 1] - len[k]); return TAU * (line[k][0] + (line[k + 1][0] - line[k][0]) * u); });
  // Stuffed fabric evens out what neighbouring rounds do: the radius is the count's, blended with its neighbours (over the same length of fabric, so over fewer rounds when they are tall). Along the work a round keeps its height.
  const counts = tidy(want, GROW[st]), n = counts.length, end = open ? n : n + 1, own = [0, ...counts.map((c) => c / TAU), ...(open ? [] : [0])], at = (r, i) => (i < 0 ? -r[-i] : i > end ? (open ? 2 * r[end] - r[2 * end - i] : -r[2 * end - i]) : r[i]);
  let r = own; const [near, wide, passes] = { sc: [2 / 9, 1 / 9, 2], hdc: [2 / 9, 1 / 9, 1], dc: [.2, 0, 1] }[st]; for (let pass = 0; pass < passes; pass++) { const q = r; r = q.map((_, i) => at(q, i) * (1 - 2 * near - 2 * wide) + (at(q, i - 1) + at(q, i + 1)) * near + (at(q, i - 2) + at(q, i + 2)) * wide); }
  const rings = [[.12, 0]]; for (let i = 1; i <= n; i++) { const [r0, z0] = rings[i - 1], ri = Math.max(.3, r[i]); rings.push([ri, z0 + Math.sqrt(Math.max(.004, H * H - (ri - (i > 1 ? r0 : 0)) ** 2))]); }
  return { counts, rings, line };
}

/** What to do in each stitch of a round that takes `from` stitches to `to`. */
export function ops(from, to, shift = 0) {
  if (from === to) return Array(to).fill('sc'); const k = Math.abs(to - from), n = Math.min(from, to), out = Array(n).fill('sc');
  for (let m = 0; m < k; m++) out[Math.floor((m + 1) * n / k) - 1] = to > from ? 'inc' : 'dec';
  const s = shift ? Math.floor(n / k / 2) : 0; return s ? [...out.slice(s), ...out.slice(0, s)] : out;
}

/** Colours spread over other counts: same place on the shape, nearest stitch. */
export function fit(paint, counts, base) {
  return counts.map((n, i) => { const row = paint?.length ? paint[Math.min(paint.length - 1, Math.floor((i + .5) / counts.length * paint.length))] : null; return row == null ? Array(n).fill(base) : Array.isArray(row) ? Array.from({ length: n }, (_, j) => row[Math.min(row.length - 1, Math.floor((j + .5) / n * row.length))] ?? base) : Array(n).fill(row); });
}

/** Stitches as short groups: [{ rep, items: [{ op, n, c }] }], the way patterns are written. */
export function group(list) {
  const t = []; for (const s of list) { const l = t.at(-1); if (l && l.op === s.op && l.c === s.c && l.c2 === s.c2) l.n++; else t.push({ ...s, n: 1 }); }
  const key = t.map((x) => `${x.op}${x.n}/${x.c}/${x.c2 ?? ''}`); let best = { cost: t.length, s: 0, p: 0, r: 0 };
  for (let p = 1; p <= Math.min(16, t.length >> 1); p++) for (let s = 0; s + 2 * p <= t.length; s++) { let e = s + p; while (e < t.length && key[e] === key[e - p]) e++; const r = Math.floor((e - s) / p); if (r > 1) { const cost = t.length - r * p + p + .5; if (cost < best.cost) best = { cost, s, p, r }; } }
  if (!best.r) return [{ rep: 1, items: t }]; const { s, p, r } = best; return [{ rep: 1, items: t.slice(0, s) }, { rep: r, items: t.slice(s, s + p) }, { rep: 1, items: t.slice(s + r * p) }].filter((g) => g.items.length);
}

export const WORDS = { us: { sc: 'sc', hdc: 'hdc', dc: 'dc', full: { sc: 'single crochet', hdc: 'half double crochet', dc: 'double crochet' } }, uk: { sc: 'dc', hdc: 'htr', dc: 'tr', full: { sc: 'double crochet', hdc: 'half treble', dc: 'treble' } } };
// 'sc' as an op means the plain stitch of the piece, whichever that is
const say = (it, w) => { const o = it.op === 'sc' ? w : it.op; return it.op === 'sc' ? `${o} ${it.n}` : it.n > 1 ? `${it.n} ${o}` : o; };
/** Groups as text. names: colour names, given only where a round has more than one colour. */
export function text(groups, terms = 'us', names, st = 'sc') {
  const w = WORDS[terms][st]; let c = null;
  return groups.map((g) => { if (g.rep > 1) c = null; const s = g.items.map((it) => { let head = ''; if (names && it.c !== c) head = `${names[it.c]}: `; c = it.c2 ?? it.c; return head + say(it, w) + (names && it.c2 != null ? ` (second stitch ${names[it.c2]})` : ''); }).join(', '); if (g.rep > 1) c = null; return g.rep > 1 ? `(${s}) × ${g.rep}` : s; }).join(', ');
}

/** The rounds of a piece as steps { from, to, n, say, color, multi }. Rounds that repeat are joined. colors[i][j] is the colour of a stitch. */
export function write(counts, colors, { terms = 'us', left = false, shift = false, names = [], join = true, st = 'sc' } = {}) {
  const w = WORDS[terms][st], out = []; let ink = colors[0]?.[0], turn = false;
  counts.forEach((n, i) => {
    const row = left ? [...colors[i]].reverse() : colors[i], multi = row.some((c) => c !== row[0]), changed = n !== counts[i - 1]; let j = 0, line;
    if (changed) turn = !turn; const todo = i ? ops(counts[i - 1], n, shift && changed && turn ? 1 : 0) : Array(n).fill('sc');
    const list = todo.map((op) => { const c = row[j++], c2 = op === 'inc' ? row[j++] : null; return { op, c, ...(c2 != null && c2 !== c ? { c2 } : {}) }; });
    if (!i) line = `${n} ${w} in a magic ring`; else if (!multi && !changed) line = `${w} in each stitch`; else if (!multi && n === 2 * counts[i - 1]) line = 'inc in each stitch'; else if (!multi && 2 * n === counts[i - 1]) line = 'dec all around'; else line = text(group(list), terms, multi ? names : null, st);
    if (!i && multi) line += `: ${text(group(list), terms, names, st)}`;
    const color = !multi && (row[0] !== ink || !i) ? row[0] : null, l = out.at(-1); ink = row.at(-1);
    if (join && l && i > 1 && color == null && l.n === n && l.say === line && !multi && !changed) l.to = i + 1; else out.push({ from: i + 1, to: i + 1, n, say: line, color, multi });
  });
  return out;
}

/** The rows of a flat piece. cells[row][col], row 0 is the bottom, col 0 the left edge. Odd rows are worked with the right side to you. */
export function writeRows(cells, { terms = 'us', left = false, names = [], st = 'sc' } = {}) {
  let ink = null; return cells.map((row, i) => { const back = (i % 2 === 0) !== left, r = back ? [...row].reverse() : row, multi = r.some((c) => c !== r[0]), color = !multi && r[0] !== ink ? r[0] : null; ink = r.at(-1); return { from: i + 1, to: i + 1, n: r.length, dir: back ? '←' : '→', multi, color, say: multi ? text(group(r.map((c) => ({ op: 'sc', c }))), terms, names, st) : `${WORDS[terms][st]} in each stitch` }; });
}

/** Yarn in one stitch, about, in stitch widths. */
export const YARN = { sc: 7.5, hdc: 10.5, dc: 13.5 };
/** Metres of yarn from stitch widths, with a tenth more for tails and sewing. */
export const metres = (widths, cm) => widths * cm * 1.1 / 100;
