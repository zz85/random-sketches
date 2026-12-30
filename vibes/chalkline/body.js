// The climber's skeleton. Everything is in the frame of the wall: u to the right, v up along the wall, n out of it.
// A pose is 19 numbers (hips, trunk, which way knees and elbows point, where a free foot hangs) and four places to hold.
import REST from './rest.js';

export const NP = 19;
/** Names of the numbers of a pose. Lengths in metres, angles in radians. */
export const P = { u: 0, v: 1, n: 2, yaw: 3, lean: 4, roll: 5, twist: 6, side: 7, flex: 8, kneeL: 9, kneeR: 10, elbowL: 11, elbowR: 12, freeL: 13, freeR: 16 };
export const LIMBS = ['LH', 'RH', 'LF', 'RF'];
const r = REST, sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = (a) => Math.hypot(a[0], a[1], a[2]), mid = (a, b) => a.map((x, i) => (x + b[i]) / 2);
const HIP = mid(r.legL, r.legR), O1 = sub(r.spine1, HIP), O2 = sub(r.spine2, r.spine1), O3 = sub(r.chest, r.spine2), ON = sub(r.neck, r.chest);
const CL = [sub(r.clavL, r.chest), sub(r.clavR, r.chest)], CA = [sub(r.armL, r.clavL), sub(r.armR, r.clavR)], LEG = [sub(r.legL, HIP), sub(r.legR, HIP)];
export const UP = len(sub(r.foreL, r.armL)), FO = len(sub(r.handL, r.foreL)), TH = len(sub(r.shinL, r.legL)), SH = len(sub(r.footL, r.shinL)), ARM = UP + FO, LEGS = TH + SH;
const PALM = .125, DROP = .035;                                       // from the wrist to where the bent fingers hold: along the hand, and into the palm
const TOE = [sub([.192, .012, .200], r.footL), sub([-.192, .012, .200], r.footR)], HEEL = [sub([.2047, .035, -.045], r.footL), sub([-.2047, .035, -.045], r.footR)];

const mul = (A, B, o) => { for (let i = 0; i < 3; i++) { const a = A[3 * i], b = A[3 * i + 1], c = A[3 * i + 2]; for (let j = 0; j < 3; j++) o[3 * i + j] = a * B[j] + b * B[3 + j] + c * B[6 + j]; } return o; };
const add = (o, oi, a, ai, R, v) => { for (let i = 0; i < 3; i++) o[oi + i] = a[ai + i] + R[3 * i] * v[0] + R[3 * i + 1] * v[1] + R[3 * i + 2] * v[2]; };
/** Turn about y, then x, then z. */
function euler(y, x, z, o) { const a = Math.cos(y), b = Math.sin(y), c = Math.cos(x), d = Math.sin(x), e = Math.cos(z), f = Math.sin(z); o[0] = a * e + b * d * f; o[1] = -a * f + b * d * e; o[2] = b * c; o[3] = c * f; o[4] = c * e; o[5] = -d; o[6] = -b * e + a * d * f; o[7] = b * f + a * d * e; o[8] = a * c; return o; }

// joints of J, three numbers each
export const Q = { hip: 0, s1: 3, s2: 6, chest: 9, neck: 12, head: 15, sh: 18, el: 24, wr: 30, hj: 36, kn: 42, an: 48, tip: 54, com: 66 };
const MASS = { head: .081, trunkHi: .216, trunkLo: .281, up: .028, fo: .022, th: .1, sh: .0465, ft: .0145 };

export class Pose {
  constructor() { this.J = new Float64Array(72); this.Rp = new Float64Array(9); this.R1 = new Float64Array(9); this.R2 = new Float64Array(9); this.Rc = new Float64Array(9); this.S = new Float64Array(9); this.hand = [new Float64Array(9), new Float64Array(9)]; this.foot = [new Float64Array(9), new Float64Array(9)]; this.clav = [[0, 0], [0, 0]]; this.gap = new Float64Array(4); this.stretch = new Float64Array(4); this.tw = [0, 0]; }

  /** x: the pose. T: for every limb the place `p`, the way the hold faces `d` (in the wall), for feet `heel` 0..1. */
  set(x, T) {
    const J = this.J, { Rp, R1, R2, Rc, S } = this; euler(x[3], x[4], x[5], S);
    for (let i = 0; i < 3; i++) { Rp[3 * i] = -S[3 * i]; Rp[3 * i + 1] = S[3 * i + 1]; Rp[3 * i + 2] = -S[3 * i + 2]; }                         // the body looks at the wall
    J[0] = x[0]; J[1] = x[1]; J[2] = x[2]; euler(x[6] / 3, x[8] / 3, x[7] / 3, S); add(J, Q.s1, J, 0, Rp, O1); mul(Rp, S, R1); add(J, Q.s2, J, Q.s1, R1, O2); mul(R1, S, R2); add(J, Q.chest, J, Q.s2, R2, O3); mul(R2, S, Rc); add(J, Q.neck, J, Q.chest, Rc, ON);
    // the head keeps looking at the wall, a little up
    const hx = Rc[1] * .5, hy = Rc[4] * .5 + .5, hn = Rc[7] * .5 - .06, hl = .16 / Math.hypot(hx, hy, hn); J[Q.head] = J[Q.neck] + hx * hl; J[Q.head + 1] = J[Q.neck + 1] + hy * hl; J[Q.head + 2] = J[Q.neck + 2] + hn * hl;
    for (let s = 0; s < 2; s++) this.arm(s, x, T[s]); for (let s = 0; s < 2; s++) this.leg(s, x, T[2 + s]); this.mass(); return this;
  }

  arm(s, x, t) {
    const J = this.J, R = this.Rc, g = s ? -1 : 1, S = Q.sh + 3 * s, W = Q.wr + 3 * s, a = CL[s], b = CA[s];
    add(J, S, J, Q.chest, R, [a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
    // the shoulder blade follows the hand: up, forward
    let dx = t.p[0] - J[S], dy = t.p[1] - J[S + 1], dn = t.p[2] - J[S + 2], l = 1 / Math.hypot(dx, dy, dn), up = (dx * R[1] + dy * R[4] + dn * R[7]) * l, fw = (dx * R[2] + dy * R[5] + dn * R[8]) * l;
    const e = .40 * Math.max(0, up + .25) / 1.25, f = .30 * fw, ce = Math.cos(e), se = Math.sin(e), cf = Math.cos(f), sf = Math.sin(f), c = this.clav[s]; c[0] = e; c[1] = f; const bx = g * b[0], X = bx * ce - b[1] * se, Y = bx * se + b[1] * ce;
    add(J, S, J, Q.chest, R, [a[0] + g * (X * cf - b[2] * sf), a[1] + Y, a[2] + X * sf + b[2] * cf]);
    // the hand: fingers over the edge, turned a little towards the shoulder; from below for an undercling
    dx = t.p[0] - J[S]; dy = t.p[1] - J[S + 1]; l = Math.hypot(dx, dy) + 1e-6; dx /= l; dy /= l; let fx = t.d[0] + .55 * dx, fy = t.d[1] + .55 * dy; const under = Math.max(0, Math.min(1, -t.d[1] * 1.6 - .2)); l = Math.hypot(fx, fy); if (l < .3) { fx = t.d[0]; fy = t.d[1]; l = 1; } fx /= l; fy /= l;
    const H = this.hand[s], tilt = .42 + .75 * under, ct = Math.cos(tilt), st = Math.sin(tilt); if (under > .5) { fx = t.d[0]; fy = t.d[1]; }
    // columns: along the fingers, out of the back of the hand, across
    const A = [fx * ct, fy * ct, -st], B = [fx * st, fy * st, ct]; H[0] = A[0]; H[3] = A[1]; H[6] = A[2]; H[1] = B[0]; H[4] = B[1]; H[7] = B[2]; H[2] = A[1] * B[2] - A[2] * B[1]; H[5] = A[2] * B[0] - A[0] * B[2]; H[8] = A[0] * B[1] - A[1] * B[0];
    for (let i = 0; i < 3; i++) J[W + i] = t.p[i] - A[i] * PALM + B[i] * DROP;
    const o = x[P.elbowL + s] * g, px = -t.d[0] * .5 - g * .22, py = -Math.abs(t.d[1]) * .5 - .45, pn = .5; this.bend(s, S, W, Q.el + 3 * s, UP, FO, px, py, pn, o);
  }

  leg(s, x, t) {
    const J = this.J, R = this.Rp, g = s ? -1 : 1, H = Q.hj + 3 * s, A = Q.an + 3 * s, k = x[P.kneeL + s]; add(J, H, J, 0, R, LEG[s]);
    // which way the knee points when seen from above, the toes follow
    const c = Math.cos(k), q = Math.sin(k) * g, px = R[2] * c + R[0] * q, py = R[5] * c + R[3] * q, pn = R[8] * c + R[6] * q; let fx = px, fn = Math.min(pn, 0) - .12; let l = Math.hypot(fx, fn); fx /= l; fn /= l; if (fn > -.3) { fn = -.3; fx = Math.sign(fx) * .954; }
    const F = this.foot[s], h = t.heel || 0, away = -g; let f = [fx * .985, -.17 + .30 * (t.up ?? .35), fn * .985], y = [0, 1, 0];
    if (h) { const a = [away * .72, .62, .15], b = [away * -.25, .55, .8]; f = f.map((v, i) => v * (1 - h) + a[i] * h); y = y.map((v, i) => v * (1 - h) + b[i] * h); }
    l = len(f); f = f.map((v) => v / l); const dt = y[0] * f[0] + y[1] * f[1] + y[2] * f[2]; y = y.map((v, i) => v - dt * f[i]); l = len(y); y = y.map((v) => v / l); const X = [y[1] * f[2] - y[2] * f[1], y[2] * f[0] - y[0] * f[2], y[0] * f[1] - y[1] * f[0]];
    for (let i = 0; i < 3; i++) { F[3 * i] = X[i]; F[3 * i + 1] = y[i]; F[3 * i + 2] = f[i]; }
    const o = TOE[s], e = HEEL[s], v = [o[0] * (1 - h) + e[0] * h, o[1] * (1 - h) + e[1] * h, o[2] * (1 - h) + e[2] * h]; for (let i = 0; i < 3; i++) J[A + i] = t.p[i] - F[3 * i] * v[0] - F[3 * i + 1] * v[1] - F[3 * i + 2] * v[2];
    this.bend(2 + s, H, A, Q.kn + 3 * s, TH, SH, px, py, pn, 0);
  }

  /** Two bones from a to b; the middle joint goes towards (px, py, pn), turned by o about the line. */
  bend(k, a, b, m, l1, l2, px, py, pn, o) {
    const J = this.J; let x = J[b] - J[a], y = J[b + 1] - J[a + 1], z = J[b + 2] - J[a + 2]; const d = Math.hypot(x, y, z) + 1e-9, full = (l1 + l2) * .995, low = Math.abs(l1 - l2) + .13; x /= d; y /= d; z /= d; this.gap[k] = d > full ? d - full : d < low ? low - d : 0; this.stretch[k] = d / (l1 + l2);
    const D = Math.min(Math.max(d, low), full), t = (D * D + l1 * l1 - l2 * l2) / (2 * D), h = Math.sqrt(Math.max(0, l1 * l1 - t * t)), w = px * x + py * y + pn * z; px -= w * x; py -= w * y; pn -= w * z; const l = Math.hypot(px, py, pn) + 1e-9; px /= l; py /= l; pn /= l;
    if (o) { const c = Math.cos(o), q = Math.sin(o), cx = y * pn - z * py, cy = z * px - x * pn, cz = x * py - y * px; px = px * c + cx * q; py = py * c + cy * q; pn = pn * c + cz * q; }
    J[m] = J[a] + x * t + px * h; J[m + 1] = J[a + 1] + y * t + py * h; J[m + 2] = J[a + 2] + z * t + pn * h;
    if (this.gap[k]) { J[b] = J[a] + x * D; J[b + 1] = J[a + 1] + y * D; J[b + 2] = J[a + 2] + z * D; }
  }

  mass() {
    const J = this.J, M = MASS; for (let i = 0; i < 3; i++) {
      let c = M.head * J[Q.head + i] + M.trunkLo * (J[i] * .55 + J[Q.s2 + i] * .45) + M.trunkHi * (J[Q.chest + i] * .45 + J[Q.neck + i] * .55);
      for (let s = 0; s < 6; s += 3) c += M.up * (J[Q.sh + s + i] * .56 + J[Q.el + s + i] * .44) + M.fo * (J[Q.el + s + i] * .35 + J[Q.wr + s + i] * .65) + M.th * (J[Q.hj + s + i] * .57 + J[Q.kn + s + i] * .43) + M.sh * (J[Q.kn + s + i] * .56 + J[Q.an + s + i] * .44) + M.ft * J[Q.an + s + i];
      J[Q.com + i] = c / 1.0;
    }
  }
  at(k) { return [this.J[k], this.J[k + 1], this.J[k + 2]]; }
}
