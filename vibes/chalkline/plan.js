// Finds a way up a problem, and tries out a way you thought of. A stance is four numbers: the holds of left hand,
// right hand, left foot, right foot (-1: that foot is on nothing).
import { P } from './body.js';
import { KINDS, facing } from './holds.js';
import { Solver, contacts } from './solve.js';

export const prepare = (route) => ({ ...route, map: new Map(route.holds.map((h) => [h.id, h])) });
const YAWS = [0, 1.05, -1.05], TOO_HARD = 3.2, key = (s) => `${s[0]},${s[1]},${s[2]},${s[3]}`;
const canHand = (h) => h && h.kind !== 'foot', canFoot = (h) => h && facing(h)[1] > .3;
/** Quick look: could anybody stand like this? */
function possible(m, s) {
  const [a, b, c, d] = s.map((i) => m.get(i)), f = [c, d].filter(Boolean); if (!a || !b || !f.length) return false; if (Math.hypot(a.u - b.u, a.v - b.v) > 1.6 || a.u - b.u > .5) return false;
  if (c && d && (c === d || c.u - d.u > .3 || Math.hypot(c.u - d.u, c.v - d.v) > 1.35)) return false; if (f.some((x) => x === a || x === b)) return false;
  for (const h of [a, b]) for (const x of f) { if (Math.hypot(h.u - x.u, h.v - x.v) > 2.22) return false; if (h.v - x.v < .28) return false; } return Math.max(a.v, b.v) - Math.min(...f.map((x) => x.v)) > .75;
}
/** One bad moment weighs more than a few easy ones. */
const price = (r) => (r.ok ? r.f : 4 + Math.min(r.f, 30));

export class Planner {
  constructor(route) { this.route = prepare(route); this.S = new Solver(route.angle); this.seen = new Map(); }
  /** The best pose for stance s while limb `free` carries nothing. */
  look(s, free, iters = 16) { const k = `${key(s)}|${free}`; let r = this.seen.get(k); if (!r) { const C = contacts(this.route, s); for (const y of YAWS) { const q = this.S.best(C, { free, yaws: [y], iters }); if (!r || q.f < r.f) r = q; if (r.ok && r.f < .16) break; } this.seen.set(k, r); } return r; }

  starts() {
    const { map, start, holds } = this.route, L = start[0], R = start[1] ?? start[0], low = Math.min(map.get(L).v, map.get(R).v), out = []; const feet = [-1, ...holds.filter((h) => canFoot(h) && h.v < low - .28 && h.v < low * .5 + .35).map((h) => h.id)];
    for (const a of feet) for (const b of feet) { const s = [L, R, a, b]; if (possible(map, s)) out.push(s); } return out;
  }
  next(s) {
    const { map, holds, top } = this.route, out = [];
    for (let k = 0; k < 2; k++) { const now = map.get(s[k]); if (now.id === top) continue; for (const h of holds) if (canHand(h) && h.id !== s[k] && h.v > now.v - .12) { const n = [...s]; n[k] = h.id; if (possible(map, n)) out.push([n, k]); } }
    for (let k = 2; k < 4; k++) { const now = map.get(s[k]); for (const h of holds) if (canFoot(h) && h.id !== s[k] && (!now || h.v > now.v - .12)) { const n = [...s]; n[k] = h.id; if (possible(map, n)) out.push([n, k]); } if (now) { const n = [...s]; n[k] = -1; if (possible(map, n)) out.push([n, k]); } } return out;
  }
  /** What a move costs before looking at the pose: a little for every move, more for a long or crossed one. */
  step(s, n, limb) {
    const m = this.route.map, a = m.get(s[limb]), b = m.get(n[limb]); if (!b) return .10; if (limb > 1) return .08 + (a ? .5 * Math.max(0, Math.hypot(a.u - b.u, a.v - b.v) - .6) : 0);
    return .10 + 1.6 * Math.max(0, Math.hypot(a.u - b.u, a.v - b.v) - .62) + (m.get(n[0]).u > m.get(n[1]).u + .05 ? .5 : 0);
  }
  /** Cheapest way from the start holds to both hands on the top (A*, looking at a pose only when it matters). */
  search({ limit = 9000, tell } = {}) {
    const { map, top } = this.route, end = map.get(top), t0 = Date.now(), H = (s) => [0, 1].reduce((a, k) => a + (s[k] === top ? 0 : .26 + .62 * Math.max(0, end.v - map.get(s[k]).v)), 0), heap = new Heap(), done = new Map(); let looked = 0, closest = null;
    for (const s of this.starts()) heap.push({ s, g: 0, f: H(s), path: null, limb: -1, sure: false });
    while (heap.size) {
      const c = heap.pop(), id = key(c.s); if (done.has(id)) continue;
      if (!c.sure) { let w; if (c.limb < 0) w = .5 * price(this.look(c.s, -1)); else { const a = price(this.look(c.path.s, c.limb)); w = a >= 4 ? a : a + price(this.look(c.s, c.limb)); } if (w >= 4 || w > TOO_HARD * 2) continue; heap.push({ ...c, g: c.g + w, f: c.f + w, sure: true }); if (++looked % 12 === 0) tell?.(c.s, looked); if (Date.now() - t0 > limit) break; continue; }
      done.set(id, 1); if (!closest || H(c.s) < H(closest.s)) closest = c; if (c.s[0] === top && c.s[1] === top) return { stances: this.unroll(c), looked, ms: Date.now() - t0 };
      for (const [n, limb] of this.next(c.s)) if (!done.has(key(n))) { const g = c.g + this.step(c.s, n, limb); heap.push({ s: n, g, f: g + H(n), path: c, limb, sure: false }); }
    }
    return { stances: null, stuck: closest && this.unroll(closest), looked, ms: Date.now() - t0 };
  }
  unroll(c) { const o = []; for (; c; c = c.path) o.unshift(c.s); return o; }

  /** Key poses for a list of stances: before every move the weight is off that limb, after it the limb arrives. */
  act(stances, hints = []) {
    const keys = [{ s: stances[0], free: -1, move: -1, at: 'start' }]; for (let i = 1; i < stances.length; i++) { const k = [0, 1, 2, 3].find((j) => stances[i][j] !== stances[i - 1][j]); keys.push({ s: stances[i - 1], free: k, move: i, at: 'ready' }, { s: stances[i], free: k, move: i, at: 'reach' }); } keys.push({ s: stances.at(-1), free: -1, move: stances.length, at: 'end' });
    let last = null; for (const k of keys) {
      const C = contacts(this.route, k.s), hint = hints[k.move]?.[k.at] || hints[k.move]?.all; k.C = []; const from = (last || []).map((c) => c.x);
      for (const [x, it] of [...from.map((x) => [x, 40]), ...YAWS.map((y) => [this.S.guess(C, y), 45]), ...(hint ? [0, .25, -.25].map((d) => { const x = this.S.guess(C, 0); for (const [i, v] of hint) x[i] = v; x[P.v] += d * .6; x[P.twist] += d; return [x, 90]; }) : [])]) { const r = this.S.down(x, C, k.free, hint, it), q = this.S.report(r.x, C, k.free, hint); if (!k.C.some((o) => near(o.x, q.x) < .02)) k.C.push(q); } k.C.sort((a, b) => a.f - b.f); k.C.length = Math.min(k.C.length, 3); last = k.C.slice(0, 2);
    }
    // of all good poses take those that follow from each other
    let row = keys[0].C.map((c) => ({ c, w: c.f, prev: null })); for (const k of keys.slice(1)) row = k.C.map((c) => { let b = null; for (const p of row) { const w = p.w + price(c) + .22 * near(p.c.x, c.x); if (!b || w < b.w) b = { c, w, prev: p }; } return b; });
    let b = row.reduce((a, c) => (c.w < a.w ? c : a)); for (let i = keys.length - 1; i >= 0; i--, b = b.prev) { delete keys[i].C; keys[i].r = b.c; } return keys;
  }
}
const near = (a, b) => { let d = 0; for (let i = 0; i < 13; i++) d += (i < 3 ? 4 : i < 9 ? .8 : .15) * (a[i] - b[i]) ** 2; return d; };

/** How close the harder working hand is to letting go: 1 is all a regular climber has, a bent arm costs extra. */
export function strain(r, s, map) { return Math.max(...[0, 1].map((i) => { const h = map.get(s[i]); return r.load[i] / (KINDS[h.kind].cap * Math.sqrt(h.size || 1)) * Math.sqrt(1 + 5 * (1 - r.arm[i])); })); }

/** Can you hold this? Why not? */
export function judge(k, route) {
  const r = k.r, m = route.map, side = ['left', 'right'], hand = [0, 1].map((i) => { const h = m.get(k.s[i]); return h && r.load[i] / (KINDS[h.kind].cap * Math.sqrt(h.size || 1)); }), worst = hand[0] > hand[1] ? 0 : 1, pct = Math.round(r.load[worst] * 100);
  if (r.miss > .03) return { ok: false, why: 'reach', text: `Out of reach by about ${Math.max(5, Math.round(r.miss * 100))} cm. Bring a foot higher or the hips closer first.` };
  if (r.turn > .035 || r.off > .09) return { ok: false, why: 'swing', text: k.s[2] === -1 || k.s[3] === -1 ? 'Nothing stops the swing here. Put the free foot on the other side, or on a hold.' : 'The body swings off like an open door. Put your weight between the holds that are left, or flag.' };
  if (r.limit > .012) return { ok: false, why: 'joint', text: 'No body bends that way. Move a foot first.' };
  if (hand[worst] > 1.18) return { ok: false, why: 'grip', text: `The ${side[worst]} hand would have to hold ${pct}% of your weight on ${KINDS[m.get(k.s[worst]).kind].name === 'Edge' ? 'an edge' : 'a ' + KINDS[m.get(k.s[worst]).kind].name.toLowerCase()}. Get more weight on a foot first.` };
  return { ok: true, load: hand[worst], pct, worst };
}

/** The move in words a climber uses. */
export function describe(keys, i, route) {
  const a = keys[2 * i - 1], b = keys[2 * i], k = a.free, before = keys[2 * i - 2], m = route.map, to = b.s[k], h = m.get(to), old = m.get(a.s[k]), side = k % 2 ? 'Right' : 'Left', o = k ^ 1, tips = [], x = b.r.x, tags = [];
  const n = (id) => route.holds.findIndex((q) => q.id === id) + 1; let title;
  if (k < 2) { const cross = k ? h.u < m.get(b.s[0]).u - .05 : h.u > m.get(b.s[1]).u + .05; title = b.s[0] === b.s[1] ? `${side} hand joins on ${n(to)}` : `${side} hand to ${n(to)}`; if (cross) tags.push('Cross over'); }
  else title = to === -1 ? `${side} foot off` : `${side} foot to ${n(to)}`;
  const c0 = before.r.com, c1 = a.r.com, dx = c1[0] - c0[0], dy = c1[1] - c0[1], cm = Math.round(Math.hypot(dx, dy) * 100); if (cm > 9) tips.push(`First move your hips ${Math.abs(dx) > Math.abs(dy) * 2 ? (dx > 0 ? 'right' : 'left') : Math.abs(dy) > Math.abs(dx) * 2 ? (dy > 0 ? 'up' : 'down') : (dy > 0 ? 'up and ' : 'down and ') + (dx > 0 ? 'right' : 'left')}, about ${cm} cm.`);
  if (Math.abs(x[P.yaw] + x[P.twist] * .3) > .62) { const s = x[P.yaw] > 0 ? 'right' : 'left'; tips.push(`Turn your ${s} hip to the wall.`); tags.push(`${s === 'right' ? 'Right' : 'Left'} hip in`); if (b.r.x[s === 'right' ? P.kneeR : P.kneeL] < -.30 && b.s[s === 'right' ? 3 : 2] !== -1) tags.push('Drop knee'); }
  if (k < 2) for (const f of [2, 3]) if (b.s[f] === -1) { const on = m.get(b.s[f ^ 1]), fu = b.r.T[f].p[0], out = f === 3 ? fu > on.u : fu < on.u; tips.push(out ? `Leave the ${f === 3 ? 'right' : 'left'} foot out to the side as a counterweight.` : `Cross the ${f === 3 ? 'right' : 'left'} leg behind the other: it stops the swing.`); tags.push(out ? 'Flag' : 'Back flag'); }
  if (k > 1 && h && b.r.x[1] - h.v < .22) { tips.push('Lean away to make room, then bring the foot up high.'); tags.push('High foot'); }
  if (k > 1 && to === -1) tips.push(`It is only in the way now: stand on the ${k === 3 ? 'left' : 'right'} foot.`);
  if (k > 1 && h && old && !tips.length) tips.push('Look at the foot until it is placed, then put weight on it.'); if (!tips.length) tips.push(k < 2 ? 'Push with the legs. The other arm stays long.' : 'Place it quietly, then stand on it.');
  return { title, tips, tags, limb: k };
}

class Heap {
  constructor() { this.a = []; } get size() { return this.a.length; }
  push(x) { const a = this.a; let i = a.length; a.push(x); while (i) { const p = (i - 1) >> 1; if (a[p].f <= x.f) break; a[i] = a[p]; i = p; } a[i] = x; }
  pop() { const a = this.a, r = a[0], x = a.pop(); if (a.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= a.length) break; if (c + 1 < a.length && a[c + 1].f < a[c].f) c++; if (a[c].f >= x.f) break; a[i] = a[c]; i = c; } a[i] = x; } return r; }
}
