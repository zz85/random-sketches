// Finds how a body can hang on four places, and how much every hand and foot has to carry.
import { Pose, Q, NP, P, ARM } from './body.js';
import { rays, spot, facing, gravity } from './holds.js';

const MAXR = 24, WF = 160, WT = 420;
/** The least effort that keeps a body still: forces and moments add up to zero, every push is one its hold allows. */
export class Statics {
  constructor() { this.n = 0; this.R = new Float64Array(MAXR * 3); this.of = new Int8Array(MAXR); this.cost = new Float64Array(4); this.l = new Float64Array(MAXR); this.H = new Float64Array(MAXR * MAXR); this.b = new Float64Array(MAXR); this.F = new Float64Array(12); this.A = new Float64Array(MAXR * 3); this.fade = new Float64Array(4).fill(1); }
  /** C: four contacts {mode, h}. free: the limb that carries nothing. */
  setup(C, free) { this.n = 0; for (let k = 0; k < 4; k++) { if (k === free || C[k].load === 0) continue; const { R, cost } = rays(k, C[k].mode, C[k].h); this.cost[k] = cost; for (const r of R) { this.R.set(r, this.n * 3); this.of[this.n++] = k; } } this.l.fill(0); }
  solve(T, com, g, arm, sweeps) {
    const { n, R, of, l, H, b, A, F } = this;
    for (let i = 0; i < n; i++) { const p = T[of[i]].p, x = p[0] - com[0], y = p[1] - com[1], z = p[2] - com[2], a = R[3 * i], c = R[3 * i + 1], e = R[3 * i + 2]; A[3 * i] = y * e - z * c; A[3 * i + 1] = z * a - x * e; A[3 * i + 2] = x * c - y * a; b[i] = -WF * (a * g[0] + c * g[1] + e * g[2]); }
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
      const a = 3 * i, c = 3 * j, d = R[a] * R[c] + R[a + 1] * R[c + 1] + R[a + 2] * R[c + 2]; let h = WF * d + WT * (A[a] * A[c] + A[a + 1] * A[c + 1] + A[a + 2] * A[c + 2]);
      if (of[i] === of[j]) h += this.cost[of[i]] * arm[of[i]] * d; H[i * MAXR + j] = H[j * MAXR + i] = h;
    }
    for (let s = 0; s < sweeps; s++) { let most = 0; for (let i = 0; i < n; i++) { let v = b[i]; const o = i * MAXR; for (let j = 0; j < n; j++) v -= H[o + j] * l[j]; const t = Math.max(0, l[i] + v / (H[o + i] + 1e-4)), d = Math.abs(t - l[i]); if (d > most) most = d; l[i] = t; } if (most < 2e-4) break; }
    F.fill(0); let x = g[0], y = g[1], z = g[2], X = 0, Y = 0, Z = 0; for (let i = 0; i < n; i++) { const v = l[i], a = 3 * i, k = 3 * of[i]; F[k] += v * R[a]; F[k + 1] += v * R[a + 1]; F[k + 2] += v * R[a + 2]; x += v * R[a]; y += v * R[a + 1]; z += v * R[a + 2]; X += v * A[a]; Y += v * A[a + 1]; Z += v * A[a + 2]; }
    this.off = Math.sqrt(x * x + y * y + z * z); this.turn = Math.sqrt(X * X + Y * Y + Z * Z); this.turnV = [X, Y, Z]; let e = 0; for (let k = 0; k < 4; k++) e += this.cost[k] * arm[k] * (F[3 * k] ** 2 + F[3 * k + 1] ** 2 + F[3 * k + 2] ** 2);
    this.effort = e; return e + WF * this.off ** 2 + WT * this.turn ** 2;
  }
}

const over = (x, m) => (x > m ? (x - m) * (x - m) : 0);
const REST_X = [0, 0, 0, 0, 0, 0, 0, 0, .1, .7, .7, 0, 0];
/** Four places from a stance: hold numbers for hands and feet, -1 for a foot on nothing. */
export function contacts(route, s) {
  const by = route.map; const C = []; for (let k = 0; k < 4; k++) {
    const id = s[k], h = by.get(id), both = k < 2 && s[0] === s[1], pair = k > 1 && s[2] === s[3];
    if (!h) C.push({ mode: 'wall', h: null, free: true, p: [0, 0, .02], d: [0, 1, 0] }); else C.push({ mode: s.heel === k ? 'heel' : 'hold', h, p: spot(h, (both || pair) ? (k % 2 ? .055 : -.055) : 0), d: facing(h), heel: s.heel === k ? 1 : 0 });
  } return C;
}

export class Solver {
  constructor(angle = 0) { this.pose = new Pose(); this.stat = new Statics(); this.g = gravity(angle); this.angle = angle; this.arm = new Float64Array(4).fill(1); this.count = 0; }
  /** What is wrong with pose x: effort, what does not reach, what touches the wall, what no joint can do. */
  cost(x, C, hint, sweeps = 14) {
    this.count++; const p = this.pose, J = p.J, { Rp, Rc } = p; for (let k = 2; k < 4; k++) if (C[k].free) { const o = k === 2 ? P.freeL : P.freeR; C[k].p[0] = x[o]; C[k].p[1] = x[o + 1]; C[k].p[2] = x[o + 2]; this.stat.cost[k] = .35 * (1 + (Math.max(0, x[o + 2] - .02) / .02) ** 2 * 3); }
    p.set(x, C); let c = 0; const a = this.arm; for (let s = 0; s < 2; s++) { const b = 1 - Math.min(1, p.stretch[s]); a[s] = 1 + 5 * b; }
    c += this.stat.solve(C, [J[Q.com], J[Q.com + 1], J[Q.com + 2]], this.g, a, sweeps); this.hold = c;
    let e = 0; for (let k = 0; k < 4; k++) e += p.gap[k] * p.gap[k]; this.miss = Math.sqrt(e); c += 900 * e; if (this.free >= 0) c += 12000 * (e - p.gap[this.free] ** 2);      // what holds stays on its hold; the reaching limb is the one that falls short
    // the wall
    let w = over(Math.hypot(.165 * Rp[6], .12 * Rp[8], .1 * Rp[7]), J[2]) + over(Math.hypot(.17 * Rc[6], .125 * Rc[8], .1 * Rc[7]), (J[Q.chest + 2] * .5 + J[Q.neck + 2] * .5)) + over(.13, J[Q.head + 2]);
    for (let s = 0; s < 6; s += 3) w += over(.060, J[Q.kn + s + 2]) + over(.05, J[Q.el + s + 2]) + over(.05, J[Q.an + s + 2]); for (let k = 2; k < 4; k++) if (C[k].free) w += over(.012, x[(k === 2 ? P.freeL : P.freeR) + 2]); c += 500 * w;
    // joints
    let j = 0; for (let s = 0; s < 2; s++) {
      const g = s ? -1 : 1, H = Q.hj + 3 * s, K = Q.kn + 3 * s, tx = (J[K] - J[H]) / .428, ty = (J[K + 1] - J[H + 1]) / .428, tz = (J[K + 2] - J[H + 2]) / .428, out = g * (tx * Rp[0] + ty * Rp[3] + tz * Rp[6]), y = tx * Rp[1] + ty * Rp[4] + tz * Rp[7], fw = tx * Rp[2] + ty * Rp[5] + tz * Rp[8];
      j += over(out, .86) + over(-out, .22) + over(-fw, .30) + over(y, .50) * 2; const k = x[P.kneeL + s]; j += .5 * (over(k, 1.45) + over(-k, .75)); j += .12 * over(p.stretch[2 + s] < .42 ? .42 - p.stretch[2 + s] : 0, 0) * 8;
      const S = Q.sh + 3 * s, E = Q.el + 3 * s, ax = (J[E] - J[S]) / .257, ay = (J[E + 1] - J[S + 1]) / .257, az = (J[E + 2] - J[S + 2]) / .257; j += over(-(ax * Rc[2] + ay * Rc[5] + az * Rc[8]), .45) + over(-g * (ax * Rc[0] + ay * Rc[3] + az * Rc[6]), .55); j += .1 * over(Math.abs(x[P.elbowL + s]), .9);
    }
    // legs do not pass through each other, the face stays off the arms
    const seg = (A, B, i) => { const f = i / 3; return [J[A] + (J[B] - J[A]) * f, J[A + 1] + (J[B + 1] - J[A + 1]) * f, J[A + 2] + (J[B + 2] - J[A + 2]) * f]; }; let m = 0;
    for (let i = 1; i < 4; i++) for (let k = 1; k < 4; k++) { const q = seg(Q.kn, Q.an, i), r = seg(Q.kn + 3, Q.an + 3, k), d = Math.hypot(q[0] - r[0], q[1] - r[1], q[2] - r[2]); m += over(.115, d); }
    for (let i = 1; i < 4; i++) for (let k = 0; k < 2; k++) { const q = seg(k ? Q.hj + 3 : Q.hj, k ? Q.kn + 3 : Q.kn, i), r = seg(k ? Q.kn : Q.kn + 3, k ? Q.an : Q.an + 3, 2), d = Math.hypot(q[0] - r[0], q[1] - r[1], q[2] - r[2]); m += over(.135, d); }
    for (let s = 0; s < 2; s++) for (let i = 1; i < 3; i++) for (const [A, B] of [[Q.sh, Q.el], [Q.el, Q.wr]]) { if (A === Q.sh && i === 1) continue; const q = seg(A + 3 * s, B + 3 * s, i); m += over(.15, Math.hypot(q[0] - J[Q.head], q[1] - J[Q.head + 1], q[2] - J[Q.head + 2])); } c += 120 * m;
    j += over(Math.abs(x[6]), 1.0) + over(Math.abs(x[7]), .55) + over(x[8], .9) + over(-x[8], .45) + over(Math.abs(x[3]), 1.75) + over(Math.abs(x[5]), .6) + over(Math.abs(x[4]), .75); c += 40 * j; this.limit = j + w + m;
    // a relaxed body
    c += .012 * (x[3] * x[3] * 2.4 + x[6] * x[6] * 1.5 + x[7] * x[7] * 4 + (x[8] - .1) ** 2 * 3 + x[4] * x[4] * 2 + x[5] * x[5] * 4 + (x[9] - .7) ** 2 + (x[10] - .7) ** 2 + 1.5 * (x[11] * x[11] + x[12] * x[12]));
    for (let k = 2; k < 4; k++) if (C[k].free) { const o = k === 2 ? P.freeL : P.freeR, b = 1 - Math.min(1, p.stretch[k]); c += .06 * over(b, .12) + .4 * over(x[o + 2], .25); }
    if (hint) for (const [i, v, w2] of hint) c += (w2 ?? 1) * (x[i] - v) ** 2; return c;
  }

  /** Downhill from x (BFGS with differences). */
  down(x, C, free, hint, iters = 30) {
    this.free = free; this.stat.setup(C, free); const on = []; for (let i = 0; i < 13; i++) on.push(i); for (let k = 2; k < 4; k++) if (C[k].free) for (let i = 0; i < 3; i++) on.push((k === 2 ? P.freeL : P.freeR) + i);
    const n = on.length, B = new Float64Array(n * n), g = new Float64Array(n), g2 = new Float64Array(n), d = new Float64Array(n), y = new Float64Array(n), By = new Float64Array(n), z = Float64Array.from(x), eps = 1e-4, unit = on.map((i) => (i < 3 || i > 12 ? .12 : .5)); let f = this.cost(z, C, hint, 60);
    const grad = (o, f0) => { for (let i = 0; i < n; i++) { const k = on[i], s = z[k]; z[k] = s + eps; o[i] = (this.cost(z, C, hint) - f0) / eps; z[k] = s; } }, reset = () => { B.fill(0); for (let i = 0; i < n; i++) B[i * n + i] = unit[i] * unit[i] * .25; };
    reset(); grad(g, f); let still = 0;
    for (let it = 0; it < iters; it++) {
      let gd = 0, big = 0; for (let i = 0; i < n; i++) { let v = 0; for (let j = 0; j < n; j++) v -= B[i * n + j] * g[j]; d[i] = v; gd += v * g[i]; big = Math.max(big, Math.abs(v) / unit[i]); } if (gd >= 0) { reset(); if (still++ > 1) break; continue; }
      let t = big > 1 ? 1 / big : 1, ok = false, f1 = f; const from = on.map((k) => z[k]); for (let tr = 0; tr < 9; tr++) { for (let i = 0; i < n; i++) z[on[i]] = from[i] + t * d[i]; f1 = this.cost(z, C, hint, 30); if (f1 < f + 1e-4 * t * gd) { ok = true; break; } t *= .4; }
      if (!ok) { for (let i = 0; i < n; i++) z[on[i]] = from[i]; if (still++ > 1) break; reset(); f = this.cost(z, C, hint, 60); grad(g, f); continue; }
      const gain = f - f1; f = f1; grad(g2, f); let sy = 0; for (let i = 0; i < n; i++) { y[i] = g2[i] - g[i]; d[i] *= t; sy += y[i] * d[i]; g[i] = g2[i]; }
      if (sy > 1e-10) { let yBy = 0; for (let i = 0; i < n; i++) { let v = 0; for (let j = 0; j < n; j++) v += B[i * n + j] * y[j]; By[i] = v; yBy += v * y[i]; } const q = (1 + yBy / sy) / sy; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) B[i * n + j] += q * d[i] * d[j] - (By[i] * d[j] + d[i] * By[j]) / sy; }
      if (gain < 3e-4 * (1 + Math.abs(f))) { if (++still > 2) break; } else still = 0;
    }
    f = this.cost(z, C, hint, 200); return { x: z, f };
  }
  /** Where to begin: hips between hands and feet, turned by yaw. */
  guess(C, yaw = 0) {
    const x = new Float64Array(NP); REST_X.forEach((v, i) => { x[i] = v; }); const f = [2, 3].filter((k) => !C[k].free), hu = (C[0].p[0] + C[1].p[0]) / 2, hv = (C[0].p[1] + C[1].p[1]) / 2, fu = f.length ? f.reduce((a, k) => a + C[k].p[0], 0) / f.length : hu, fv = f.length ? f.reduce((a, k) => a + C[k].p[1], 0) / f.length : hv - 1.6;
    x[0] = fu * .6 + hu * .4; x[1] = Math.max(fv + .35, Math.min(fv + .85, hv - .75)); x[2] = .28; x[3] = yaw; for (const [o, s, k] of [[P.freeL, -1, 2], [P.freeR, 1, 3]]) { const other = C[k === 2 ? 3 : 2]; x[o] = Math.abs(yaw) > .3 && Math.sign(yaw) === s ? x[0] - s * .1 : x[0] + s * .45; if (!other.free && s * (x[o] - other.p[0]) < 0) x[o] = other.p[0] + s * .5; x[o + 1] = x[1] - .7; x[o + 2] = .03; } if (yaw > .3) { x[P.kneeR] = .1; } if (yaw < -.3) x[P.kneeL] = .1; return x;
  }
  /** The best pose for four contacts. from: poses to begin with; yaws: ways to turn the hips. */
  best(C, { free = -1, from = [], yaws = [0], hint = null, iters = 30 } = {}) {
    let b = null; for (const x0 of [...from, ...yaws.map((y) => this.guess(C, y))]) { const r = this.down(x0, C, free, hint, iters); if (!b || r.f < b.f) b = r; } return this.report(b.x, C, free, hint);
  }
  /** Everything worth knowing about a pose. */
  report(x, C, free = -1, hint = null) {
    this.free = free; this.stat.setup(C, free); const f = this.cost(x, C, hint, 300), s = this.stat, p = this.pose, load = [0, 1, 2, 3].map((k) => Math.hypot(s.F[3 * k], s.F[3 * k + 1], s.F[3 * k + 2]));
    return { x: Float64Array.from(x), f, load, force: [0, 1, 2, 3].map((k) => [...s.F.slice(3 * k, 3 * k + 3)]), effort: s.effort, arm: [Math.min(1, p.stretch[0]), Math.min(1, p.stretch[1])], off: s.off, turn: s.turn, turnV: s.turnV, miss: this.miss, limit: this.limit, com: p.at(Q.com), ok: this.miss < .03 && s.off < .09 && s.turn < .035 && this.limit < .012, T: C.map((c) => ({ p: [...c.p], d: [...c.d], heel: c.heel || 0, free: !!c.free, mode: c.mode })) };
  }
}
export { ARM };
