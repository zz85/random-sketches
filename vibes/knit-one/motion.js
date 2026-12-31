// The movements of the needles and the yarn. Each one is a few key positions; between them the yarn is moved on and then
// pushed out of the needles and out of itself (yarn.js, relax), so it never goes through anything.
import { needle, mixNeedle, along, round, spline, relax, add, sub, mix, smooth, clamp, dot, thick } from './yarn.js';
import { H, LIFT, DEPTH, seen, link, lying, standing, castLoop, knot, bound, edge, loop } from './fabric.js';

export const PER = 4;
export const LEFT = needle([.8, 0, 0], [1, .05, .02]), RIGHT = needle([.3, .5, 0], [-1, .07, .02]);
const HAND = { back: [2.9, 1.7, -1.7], front: [2.7, -.55, 2.3] }, FAR = [9, -1.5, -3];

/** A piece of work: finished rows (right side view) and the stitches made so far in this row (as the knitter sees them, in order). */
export const start = (rows) => ({ rows, now: [], hand: 'back' });
export const isBack = (w) => w.rows.length % 2 === 0;
export const left = (w) => w.rows.at(-1).length - w.now.reduce((n, l) => n + l.on.length, 0);
/** What the work is after a stitch: 'k', 'p', or a turn when the row is done. */
export function done(w, what) {
  const a = left(w) - 1;
  if (what === 'turn') { const row = [...w.now].reverse(); return { rows: [...w.rows, isBack(w) ? flip(row, w.rows.at(-1).length) : row.map(bare)], now: [], hand: w.hand }; }
  if (what === 'c') return { ...w, rows: [[...w.rows[0], loop(1, [])]] };
  if (what === 'b') { const now = w.now.map((l) => ({ ...l })); now.at(-2).over = true; return { ...w, now }; }
  return { ...w, now: [...w.now, loop(what === 'p' ? -1 : 1, [a])], hand: what === 'p' ? 'front' : 'back' };
}
const bare = ({ s, on, twist }) => ({ s, on, ...(twist ? { twist } : {}) }), flip = (row, n) => [...row].reverse().map((l) => ({ ...bare(l), s: -l.s, on: l.on.map((i) => n - 1 - i) }));

/** Bends the fabric with the needles: each needle takes the loops on it along, and the rows below follow less and less. */
function bender(LN, RN, top) {
  const at = (N, x) => { const s = Math.max(.55, (x - N.tip[0]) / -N.u[0]); return along(N, s); };
  const part = (p, N, axis, side) => {
    const c = at(N, p[0]), d = [p[0] - p[0], p[1] - axis, p[2]], near = smooth((p[1] - axis + LIFT) / (LIFT * .7)), fall = smooth(1 - (axis - LIFT - p[1]) / (H * 16));
    const q = [c[0] - p[0], c[1] - axis, c[2]], u = N.u.map((v) => v * side), turn = [N.f[0] * d[2] + N.n[0] * d[1], N.f[1] * d[2] + N.n[1] * d[1], N.f[2] * d[2] + N.n[2] * d[1]];
    return [add(q, sub(turn, d), near), fall, u];
  };
  // held: which needle has this loop (-1 left, 1 right, 0 none)
  return (p, held = 0) => {
    const w = smooth((p[0] - .1) / 1.2), high = (axis) => smooth((p[1] - axis + LIFT) / (LIFT * .55));
    const r = held > 0 ? Math.max(w, high(top + H)) : w, l = held < 0 ? Math.max(1 - w, high(top)) : 1 - w, k = r + l || 1;
    const [a, fa] = part(p, RN, top + H, -1), [b, fb] = part(p, LN, top, 1); return add(add(p, a, r / k * fa), b, l / k * fb);
  };
}

const IDLE = 14, line = (from, to) => Array.from({ length: IDLE }, (_, i) => { const k = i / (IDLE - 1), q = mix(from, to, k); q[1] -= .5 * Math.sin(k * Math.PI) * (1 - k * .4); return q; });
const wrap = (c, s, turns, gap = 0) => turns.map((a) => round(c.RN, s, a, gap));

// Every key: when, the right needle, the left needle, the old loop, the working yarn, how far the work has moved to the right.
const KNIT = [
  { at: 0, R: RIGHT, old: (c) => c.old0, yarn: (c) => line(c.p0, c.hand0) },
  { at: .03, R: needle([.5, .5, .2], [-1, .1, -.03]), old: (c) => c.old0, yarn: (c) => line(c.p0, c.hand0[2] > 0 ? [2.6, -1.8, 1] : c.hand0) }, // under the needle to the back
  { at: .06, R: needle([.75, .35, .55], [-1, .15, -.1]), old: (c) => c.old0, yarn: (c) => line(c.p0, c.hand0[2] > 0 ? [2.6, -1.9, -1.2] : HAND.back) },
  { at: .15, R: needle([.35, -.62, .75], [-.8, .3, -.5]), old: (c) => c.old0, yarn: (c) => line(c.p0, HAND.back) },
  { at: .3, R: needle([-1.5, .2, -.98], [-.775, .407, -.484]), old: (c) => c.wide, yarn: (c) => line(c.p0, HAND.back) },
  { at: .42, R: needle([-1.5, .2, -.98], [-.775, .407, -.484]), old: (c) => c.wide, yarn: (c) => { const h = [-2.3, .5, -2.1]; return [c.p0, [.1, -.75, -.95], ...wrap(c, -.35, [220, 235, 250, 262, 275, 290], .25), ...[.2, .4, .6, .8].map((k) => mix(round(c.RN, -.35, 290, .3), h, k)), mix(round(c.RN, -.35, 290, .3), h, .9), h]; } },
  { at: .52, R: needle([-1.5, .2, -.98], [-.775, .407, -.484]), old: (c) => c.wide, yarn: (c) => { const h = [-.6, 1.8, -.7]; return [c.p0, [.1, -.75, -.95], ...wrap(c, -.3, [225, 265, 320, 0, 50, 90], .12), ...[.2, .4, .6, .75, .87].map((k) => mix(round(c.RN, -.3, 90, .1), h, k)), h]; } },
  { at: .62, R: needle([-1.5, .2, -.98], [-.775, .407, -.484]), old: (c) => c.wide, yarn: (c) => [c.p0, [.1, -.75, -.95], ...wrap(c, .75, [235, 290, 0, 90, 170]), ...[.12, .27, .45, .6, .75, .88].map((k) => mix(round(c.RN, .8, 160, .1), HAND.back, k)), HAND.back] },
  { at: .72, R: needle([-.42, -.36, -.32], [-.775, .407, -.484]), old: (c) => c.wide, yarn: (c) => [c.p0, [.2, -.72, -.85], ...wrap(c, .5, [235, 290, 0, 90, 170]), round(c.RN, .3, 190, .1), [-.12, -.6, -.65], [-.12, -.45, -.95], ...[.25, .5, .75].map((k) => mix([-.12, -.45, -.95], HAND.back, k)), HAND.back] },
  { at: .8, R: needle([-.12, -.66, .34], [-.8, .3, -.42]), old: (c) => c.wide, yarn: (c) => [c.p0, [.17, -.66, -.55], [.1, -.56, -.05], ...wrap(c, .5, [300, 0, 90, 180]), [-.12, -.6, .12], [-.14, -.62, -.1], [-.17, -.62, -.42], ...[.2, .5, .75].map((k) => mix([-.17, -.55, -.5], HAND.back, k)), HAND.back] },
  { at: .87, R: needle([-.62, .1, .95], [-.95, .3, .12]), old: (c) => c.wide, yarn: (c) => [c.p0, [.17, -.62, -.42], [.14, -.5, .1], ...wrap(c, .75, [300, 0, 90, 180]), [-.14, -.45, .3], [-.14, -.5, .05], [-.17, -.6, -.42], ...[.2, .5, .75].map((k) => mix([-.17, -.55, -.5], HAND.back, k)), HAND.back] },
  { at: .935, off: .55, R: needle([-.1, .75, .62], [-1, .12, .06]), old: (c) => off(c, 1), yarn: (c) => rest(c, HAND.back) },
  { at: 1, off: 1, R: RIGHT, old: (c) => c.old1, yarn: (c) => rest(c, HAND.back) },
];
const PURL = [
  { at: 0, R: RIGHT, old: (c) => c.old0, yarn: (c) => line(c.p0, c.hand0) },
  { at: .035, R: needle([.6, .5, -.05], [-1, .06, .03]), old: (c) => c.old0, yarn: (c) => line(c.p0, c.hand0[2] < 0 ? [2.6, -1.7, -1.5] : c.hand0) }, // under the needle to the front
  { at: .07, R: needle([.95, .5, -.1], [-1, .05, .05]), old: (c) => c.old0, yarn: (c) => line(c.p0, c.hand0[2] < 0 ? [2.5, -1.9, .4] : c.hand0) },
  { at: .15, R: needle([.75, -.62, -.32], [-.8, .3, .4]), old: (c) => c.old0, yarn: (c) => line(c.p0, HAND.front) },
  { at: .3, R: needle([-1.35, .05, 1.06], [-.76, .35, .55]), old: (c) => c.wide, yarn: (c) => line(c.p0, HAND.front) },
  { at: .41, R: needle([-1.35, .05, 1.06], [-.76, .35, .55]), old: (c) => c.wide, yarn: (c) => { const h = [-.4, 2, 1.3]; return [c.p0, [.35, -.55, .95], ...wrap(c, -.3, [10, 40, 65, 90], .2), ...[.12, .25, .4, .55, .68, .8, .9].map((k) => mix(round(c.RN, -.3, 90, .2), h, k)), h]; } },
  { at: .52, R: needle([-1.35, .05, 1.06], [-.76, .35, .55]), old: (c) => c.wide, yarn: (c) => { const h = [-2.5, -.6, 1.6]; return [c.p0, [.35, -.55, .95], ...wrap(c, -.3, [0, 30, 60, 95, 150, 205, 250], .12), ...[.25, .5, .75].map((k) => mix(round(c.RN, -.35, 260, .1), h, k)), mix(round(c.RN, -.35, 260, .1), h, .9), h]; } },
  { at: .57, R: needle([-1.35, .05, 1.06], [-.76, .35, .55]), old: (c) => c.wide, yarn: (c) => { const h = [-.4, -1.5, 3.4], q = round(c.RN, .2, 290, .15); return [c.p0, [.35, -.55, .95], ...wrap(c, .15, [0, 30, 60, 95, 160, 220, 270]), ...[.2, .45, .7, .9].map((k) => mix(q, h, k)), h]; } },
  { at: .62, R: needle([-1.35, .05, 1.06], [-.76, .35, .55]), old: (c) => c.wide, yarn: (c) => [c.p0, [.35, -.55, .95], ...wrap(c, .75, [0, 30, 60, 100, 180, 250, 300]), ...[.12, .4, .65, .85].map((k) => mix(round(c.RN, .75, 310, .1), HAND.front, k)), HAND.front] },
  { at: .72, R: needle([-.36, -.42, .3], [-.76, .35, .55]), old: (c) => c.wide, yarn: (c) => [c.p0, [.25, -.65, .85], ...wrap(c, .5, [330, 0, 90, 180, 250]), round(c.RN, .3, 310, .1), [-.12, -.7, .65], ...[.12, .35, .6, .8].map((k) => mix([-.12, -.75, .75], HAND.front, k)), HAND.front] },
  { at: .8, R: needle([-.12, -.65, -.34], [-.82, .3, .38]), old: (c) => c.wide, yarn: (c) => [c.p0, [.17, -.6, .55], [.1, -.55, .05], round(c.RN, .4, 330), ...wrap(c, .5, [0, 90, 180, 260]), [-.12, -.62, -.1], [-.14, -.62, .1], [-.17, -.64, .42], ...[.25, .6].map((k) => mix([-.17, -.68, .55], HAND.front, k)), HAND.front] },
  { at: .87, R: needle([-.62, .12, -.92], [-.95, .3, -.12]), old: (c) => c.wide, yarn: (c) => [c.p0, [.17, -.62, .42], [.14, -.52, -.05], [.14, -.4, -.35], ...wrap(c, .75, [0, 90, 180]), [-.14, -.3, -.6], [-.14, -.45, -.25], [-.14, -.55, .1], [-.17, -.62, .42], ...[.25, .6].map((k) => mix([-.17, -.68, .55], HAND.front, k)), HAND.front] },
  { at: .935, off: .55, R: needle([-.1, .75, -.55], [-1, .12, -.06]), old: (c) => off(c, -1), yarn: (c) => rest(c, HAND.front) },
  { at: 1, off: 1, R: RIGHT, old: (c) => c.old1, yarn: (c) => rest(c, HAND.front) },
];
// Knitted cast-on: like a knit stitch, but the new loop goes back onto the left needle, tip to tip.
const CAST = [...KNIT.slice(0, 11),
  { at: .915, R: needle([.75, .12, .85], [-1, .08, .05]), old: (c) => c.old0, yarn: (c) => [c.p0, [.05, -.8, -.4], [.08, -.72, .1], [.5, -.6, .4], ...wrap(c, .6, [300, 0, 90, 180]), [.6, -.65, .35], [-.02, -.95, .25], [.03, -1.05, -.05], [.03, -1.1, -.36], mix([.03, -1, -.5], HAND.back, .5), HAND.back] },
  { at: .945, R: needle([.98, .06, .03], [-1, .03, 0]), old: (c) => c.old0, yarn: (c) => [...c.cast, HAND.back] },
  { at: .97, L: needle([1.8, .05, 0], [1, .05, .02]), R: needle([2, .12, .02], [-1, .03, 0]), old: (c) => c.old0, yarn: (c) => [...c.cast, HAND.back] },
  { at: 1, off: -1, R: RIGHT, old: (c) => c.old0, yarn: (c) => [...c.cast, HAND.back] }];
// Binding off: the left needle lifts the first of two stitches over the second one and off.
const ring = (c, x, rad) => { const p = [...c.first], y = c.RN.tip[1] - (x - c.RN.tip[0]) * .06; p[3] = mix(p[2], [x, y, -rad], .6); p[4] = [x, y, -rad]; p[5] = [x, y + rad, 0]; p[6] = [x, y, rad]; p[7] = mix(p[8], [x, y, rad], .6); return p; };
const BIND = [
  { at: 0, R: RIGHT, lift: (c) => c.first },
  { at: .15, R: RIGHT, L: needle([1.2, -.25, 1.25], [1, .02, -.2]), lift: (c) => c.first },
  { at: .35, R: RIGHT, L: needle([2.55, .05, .3], [1, .08, -.33]), lift: (c) => ring(c, 2, .55) },
  { at: .5, R: RIGHT, L: needle([2.0, 1.25, .5], [1, .1, -.2]), lift: (c) => ring(c, 1.6, .8) },
  { at: .68, R: RIGHT, L: needle([.55, 1.35, .45], [1, .12, -.15]), lift: (c) => ring(c, .75, .82) },
  { at: .8, R: needle([.42, .5, 0], [-1, .07, .02]), L: needle([.5, 1.1, .45], [1, .12, -.15]), lift: (c) => ring(c, -.08, .72) },
  { at: .9, R: RIGHT, L: needle([.55, .6, .8], [1, .1, -.1]), lift: (c) => c.over },
  { at: 1, R: RIGHT, lift: (c) => c.over }];
const rest = (c, hand) => { const l = line(c.new1[10], hand); return [...c.new1, l[4], l[9], hand]; };
/** The old loop just after it slid off the tip of the left needle. */
const off = (c) => c.old0.map((p, i) => (p[1] > c.y0 + .6 ? add(mix(p, c.old1[i], .35), [.12, .1, 0]) : mix(p, c.old1[i], .5)));

export const STEPS = { k: [['In', .3], ['Around', .62], ['Through', .87], ['Off', 1]], p: [['In', .3], ['Around', .62], ['Through', .87], ['Off', 1]], c: [['In', .3], ['Around', .62], ['Through', .87], ['Onto the left', 1]], b: [['Pick up', .35], ['Over', .8], ['Off', 1]] };
export const KEYS = { k: KNIT, p: PURL, c: CAST, b: BIND };

/** Everything there is to draw at time t (0 to 1) of a movement, or at rest when `what` is empty. */
export function frame(w, what, t = 0, opt = {}) {
  const keys = KEYS[what || 'k']; if (!what) t = 0;
  let i = keys.findIndex((k) => k.at > t) - 1; if (i < 0) i = keys.length - 2; const A = keys[i], B = keys[i + 1], k = smooth((t - A.at) / (B.at - A.at));
  const RN = opt.R || mixNeedle(A.R, B.R, k), LN = opt.L || mixNeedle(A.L || LEFT, B.L || LEFT, k), o = (A.off || 0) + ((B.off || 0) - (A.off || 0)) * k;
  const back = isBack(w), rows = seen(w.rows, back), r = rows.length, n = rows.at(-1).length, a = left(w) - 1, made = w.now.map((l) => ({ ...l, on: [...l.on] })), first = !made.length;
  const fresh = loop(what === 'p' ? -1 : 1, [a]), now = [...made, ...(a >= 0 && what && what !== 'b' && what !== 'c' ? [fresh] : [])].reverse(), at = (v) => v - a + o;
  link([...rows, now], (q, j) => at(q === r ? j + n - now.length : j + (rows[q].length - n) * -.5));
  const oy = -(r - 1) * H - LIFT, low = (p) => [p[0], p[1] + oy, p[2]], bend = bender(LN, RN, 0), put = (pts, held = 0) => pts.map((p) => bend(low(p), held));
  const lines = [], ends = [], cells = [], binding = what === 'b'; let lo = 0, hi = 0;
  const shape = (row, j, q, up) => (!q ? castLoop(row, j, q, up, LN.tip[0] - row[j].x) : up ? standing(row, j, q, LN.tip[0] - row[j].x) : lying(row, j, q));
  // the finished rows
  rows.forEach((row, q) => {
    const top = q === r - 1, keys2 = [];
    row.forEach((l, j) => {
      cells.push({ r: q, j, p: put([[l.x, q * H + .62, 0]])[0] });
      const up = top && j <= a && !l.bar, active = up && j === a && what && !binding; let p;
      if (active) { const c = lines.c = context(row[j], j, q), e = A.old(c), f = B.old(c); p = e.map((v, m) => mix(v, f[m], k)); } else p = put(shape(row, j, q, up), up ? -1 : 0);
      if (q && keys2.length) p = p.slice(1); if (active) lo = Math.max(0, keys2.length - 1) * PER; keys2.push(...p); if (active) hi = (keys2.length - 1) * PER;
    });
    const first = keys2[0], last = keys2.at(-1);
    if (q) { // the yarn comes up from the row below at the side where that row ended
      const side = (q % 2 === 1) !== back ? 1 : -1, e = edge(ends[q - 1][side > 0 ? 1 : 0], side > 0 ? last : first, side).slice(0, 3);
      if (side > 0) keys2.push(...e.reverse()); else { keys2.unshift(...e); if (top && hi) { lo += 3 * PER; hi += 3 * PER; } }
    }
    ends.push([first, last]); lines.push({ row: q, p: spline(keys2, PER) }); if (!q) { const f = row[0]; lines.push({ row: 0, p: put(knot(f.x, 0)) }); }
  });
  function context(s0, j, q) {
    const act = rows[q], child = s0.child; s0.child = null; const old0 = put(shape(act, j, q, true), -1); s0.child = child; const old1 = put(shape(act, j, q, false)), base = q * H + oy;
    const wide = old0.map((p) => { const u = (p[1] - base) / LIFT; return add(p, [u > .05 && u < 1.1 && Math.abs(p[0] - s0.x) < .3 ? .2 * Math.sin(clamp(u * 1.5) * Math.PI / 2) * clamp((1.1 - u) * 3) * Math.sign(p[0] - s0.x) : 0, 0, 0]); });
    const c = { LN, RN, old0, old1, wide, y0: base, new1: what === 'c' ? null : put(standing(now, 0, r, 9), 1).reverse(), p0: null, hand0: HAND[w.hand] };
    if (what === 'c') { const more = [...act.map((l) => ({ ...l, child: null })), { ...loop(1, []), x: s0.x + 1 }]; c.cast = null; c.next = put(castLoop(more, j + 1, 0, true, 9), -1); }
    return c;
  }
  // links from row to row, at the side where the yarn went up
  const link2 = (q, to) => { const side = (q % 2 === 1) !== back ? 1 : -1; return edge(ends[q - 1][side > 0 ? 1 : 0], to, side); };
  // the row that is being made, from the right to the left, and the yarn that comes from the ball
  let lo2 = 0; const lifted = (j) => { const c = { LN, RN, first: put(standing(now, j, r, 9), 1), over: put(bound(now, j, r), 1) }, e = A.lift(c), f = B.lift(c); return e.map((v, m) => mix(v, f[m], k)); };
  const K = []; for (let m = 0; m < made.length; m++) { const j = now.length - 1 - m, p = (now[j].over ? put(bound(now, j, r), 1) : binding && m === made.length - 2 ? lifted(j) : put(standing(now, j, r, 9), 1)).reverse(); if (binding && m === made.length - 2) lo2 = Math.max(0, K.length - 1) * PER; K.push(...(K.length ? p.slice(1) : p)); }
  const alone = made.length ? put([[at(a) + .5, r * H, -made.at(-1).s * DEPTH]], 1)[0] : put([[at(n - 1) + .5, r * H, 0]], 1)[0], c = lines.c || { LN, RN, hand0: opt.hand || HAND[w.hand] };
  let head; if (made.length) { c.p0 = mix(alone, K.at(-1), what ? smooth((t - .86) / .14) : 0); K.pop(); head = K.length; } else if (what === 'c') { c.p0 = ends[0][1]; c.cast = [c.p0, ...c.next]; head = 0; } else { c.p0 = alone; const e = link2(r, alone); K.push(...e.slice(0, 3)); head = 0; }
  const idle = () => line(c.p0, c.hand0), e = (A.yarn || idle)(c), f = (B.yarn || idle)(c), S = e.map((v, m) => mix(v, f[m], k)); K.push(...S);
  const yarn = spline(K, PER), pull = opt.far || [FAR[0], FAR[1], -4 + 8 * smooth((yarn.at(-1)[2] + 1.7) / 4)]; lines.push({ row: r, p: yarn, live: true });
  // what may move: the working yarn, the old loop, and a little of the fabric around them
  const from = binding ? lo2 : Math.max(0, head * PER - 2), near = lines.filter((l) => l.row >= r - 4), oldLine = lines.find((l) => l.row === r - 1), live = lines.at(-1);
  if (!opt.raw) relax(near.map((l) => l.p), (k, i) => { const l = near[k], x = l.p[i][0]; if (l === live && i >= from) return 1; if (what && l === oldLine && i > lo && i < hi) return 1; return x > -1.2 && x < 2.6 ? .06 : -1; }, [LN, RN], opt.rounds || 24);
  // the hand holds the yarn: a round bend there, then off to the ball
  const hand = yarn.at(-1), b0 = yarn.at(-5), dir = sub(pull, hand), far = [0, .35, .7, 1.2, 3, 6, 9].map((d) => { const l = Math.hypot(...dir); return [hand[0] + dir[0] / l * d, hand[1] + dir[1] / l * d - (d > 3 ? .2 : 0), hand[2] + dir[2] / l * d]; });
  const bend2 = spline([b0, ...far], 5).slice(5), tail = [...yarn.splice(-5), ...bend2.slice(1)]; for (let q = 0; q < 14; q++) for (let m = 1; m < 14; m++) tail[m] = mix(tail[m], mix(tail[m - 1], tail[m + 1], .5), .6);
  yarn.push(...tail); return { lines, LN, RN, hand, cells, zone: [yarn.slice(from), a >= 0 ? oldLine.p.slice(lo, hi + 1) : []], back, off: o };
}

/** Turning the work: the finished row goes to the left hand. The picture is turned by `spin` around x = 0.5. */
export function turning(w, t) {
  const next = done(w, 'turn'), k = smooth(t), spin = Math.PI * (1 - k), up = .5 * (1 - k), back = (p) => { const x = p[0] - .5, c = Math.cos(-spin), s = Math.sin(-spin); return [x * c + p[2] * s + .5, p[1] - up, -x * s + p[2] * c]; };
  const f = frame({ ...next, hand: w.hand }, null, 0, { L: mixNeedle(needle([.7, 0, 0], [1, .07, -.02]), LEFT, k), R: mixNeedle(needle([.2, -.5, 0], [-1, -.05, 0]), add2(RIGHT, k), k), hand: back(mix(HAND[w.hand], HAND.back, k)), far: back(FAR) });
  return { ...f, spin, up };
}
const add2 = (N, k) => needle(add(N.tip, [2.5 * Math.sin(k * Math.PI), 0, 0]), N.u);

// The slip knot, drawn on its own: the yarn is laid in a ring, a loop of it is pulled through, and the needle goes in.
const KNOT = [
  { at: 0, p: [[-4, -2.6, 0], [-1.6, -1.5, 0], [-1, -1.2, 0], [-.4, -.95, 0], [.1, -.8, 0], [.6, -.7, 0], [1, -.65, 0], [1.5, -.65, 0], [2, -.7, 0], [2.6, -.8, 0], [3.2, -.9, 0], [3.8, -1.1, 0], [4.4, -1.3, 0], [5, -1.6, 0], [7, -2.4, 0]] },
  { at: .22, p: [[-4, -2.6, 0], [-1.3, -1.35, 0], [-.3, -.8, 0], [.8, -.1, 0], [1, .8, 0], [.2, 1.5, 0], [-.8, 1.15, .05], [-1.05, .2, .15], [-.35, -.55, .4], [.7, -1.1, .3], [1.6, -1.3, .1], [2.4, -1.4, 0], [3.2, -1.5, 0], [4.2, -1.7, 0], [7, -2.6, 0]] },
  { at: .45, p: [[-4, -2.6, 0], [-1.3, -1.35, 0], [-.3, -.8, 0], [.8, -.1, 0], [1, .8, 0], [.2, 1.5, 0], [-.8, 1.15, .05], [-1.05, .2, .15], [-.35, -.6, .4], [.75, -1, .25], [1.5, -.45, -.3], [.8, .25, -.55], [0, .5, -.6], [-.9, .75, -.6], [-6, 2.2, -.6]] },
  { at: .7, p: [[-4, -2.6, 0], [-1.3, -1.35, 0], [-.3, -.8, 0], [.8, -.1, 0], [1, .8, 0], [.2, 1.5, 0], [-.8, 1.15, .05], [-1.05, .2, .15], [-.35, -.6, .4], [.75, -1, .25], [1.4, -.3, -.35], [.35, .45, -.1], [.1, 2.5, .6], [-.3, .5, -.1], [-6, 1.2, -.6]] },
  { at: .86, p: [[-4, -2.9, 0], [-1, -1.4, 0], [-.35, -.55, .15], [.33, -.35, .3], [.42, -.05, .1], [.12, .12, -.25], [-.32, .05, -.2], [-.42, -.25, .2], [-.1, -.5, .42], [.42, -.55, .25], [.42, -.45, -.25], [.14, -.05, .05], [.1, 2.3, .5], [-.14, -.05, -.02], [6, -1.1, -1]] },
];
export function knotting(t) {
  let i = KNOT.findIndex((q) => q.at > t) - 1; if (i < 0) i = KNOT.length - 2; const A = KNOT[i], B = KNOT[i + 1], k = smooth((t - A.at) / (B.at - A.at)), p = spline(A.p.map((v, m) => mix(v, B.p[m], k)), 9);
  const n = clamp((t - .86) / .14), LN = n > 0 ? needle([-3.2 + 4.4 * smooth(n), 1.35, .22], [1, .04, 0]) : null; if (LN) for (let q = 0; q < 1; q++) for (const v of p) if (v[1] > .3 && v[0] > -.6 && v[0] < .6) { const side = p.indexOf(v) < 12 * 9 ? 1 : -1; v[2] += side * .3 * smooth(n * 2) * clamp(1.9 - v[1]); v[0] -= .1 * side * 0; }
  relax([p], () => .5, LN ? [LN] : [], 30); return { lines: [{ row: 1, p }], LN, RN: null, zone: [p] };
}
STEPS.s = [['Ring', .22], ['Behind', .45], ['Pull through', .7], ['Tighten', .86], ['Needle in', 1]];
