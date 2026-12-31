// The rider's body for a moment of a ride. Nothing is posed by hand: the push of the snow says where the centre of the body has
// to be, the bindings hold the feet, and hips, knees and back follow from that. Gives the joints that rig.js needs. No three.js.
import r from './rest.js';
import { BOARD } from './ride.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (...v) => v.reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]), mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a) => Math.hypot(a[0], a[1], a[2]), unit = (a) => mul(a, 1 / (len(a) || 1)), mid = (a, b) => mul(add(a, b), .5), D = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const HIP = mid(r.legL, r.legR), O1 = sub(r.spine1, HIP), O2 = sub(r.spine2, r.spine1), O3 = sub(r.chest, r.spine2), ON = sub(r.neck, r.chest), OH = sub(r.head, r.neck), CL = [sub(r.clavL, r.chest), sub(r.clavR, r.chest)], CA = [sub(r.armL, r.clavL), sub(r.armR, r.clavR)], LEG = [sub(r.legL, HIP), sub(r.legR, HIP)];
export const UP = len(sub(r.foreL, r.armL)), FO = len(sub(r.handL, r.foreL)), TH = len(sub(r.shinL, r.legL)), SH = len(sub(r.footL, r.shinL));
export const SOLE = .060, DECK = .012;                          // ankles stand this much higher than on bare feet; thickness of the board
export const ANGLE = [18 * D, -9 * D];                          // bindings: front foot, back foot, away from straight across
const MASS = { head: .081, hi: .216, lo: .281, up: .028, fo: .022, th: .1, sh: .0465, ft: .0145 };
export const Q = { hip: 0, s1: 3, s2: 6, chest: 9, neck: 12, head: 15, sh: 18, el: 24, wr: 30, hj: 36, kn: 42, an: 48, tip: 54, com: 66 };
const mm = (A, B) => { const o = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[3 * i + j] = A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j]; return o; }, mv = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]], cols = (x, y, z) => [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
const spin = (a, t, v) => { const c = Math.cos(t), s = Math.sin(t), k = dot(a, v) * (1 - c), w = cross(a, v); return v.map((x, i) => x * c + w[i] * s + a[i] * k); };
/** Turn about y (towards the left), then x (bend forward). */
const bend = (y, x) => { const a = Math.cos(y), b = Math.sin(y), c = Math.cos(x), d = Math.sin(x); return [a, b * d, b * c, 0, c, -d, -b, a * d, a * c]; };
/** Axes with y along `up` and z as near as possible to `front`. */
const axes = (up, front) => { const y = unit(up), z = unit(sub(front, mul(y, dot(front, y)))); return cols(cross(y, z), y, z); };

/** Where the board is: middle, nose, toes, up. */
export function board(f) {
  let n = [Math.sin(f.psi), 0, Math.cos(f.psi)]; const t0 = [-Math.cos(f.psi), 0, Math.sin(f.psi)], y = [0, 1, 0]; const p = f.pitch + (f.rise || 0) + (f.trim || 0); n = add(mul(n, Math.cos(p)), mul(y, Math.sin(p))); const u0 = unit(cross(t0, n)), up0 = u0[1] < 0 ? mul(u0, -1) : u0;
  const roll = f.tilt - (f.bank || 0), c = Math.cos(roll), s = Math.sin(roll), t = add(mul(t0, c), mul(up0, -s)), up = add(mul(up0, c), mul(t0, s));   // bank: the snow itself leans
  return { p: [f.x, f.y + BOARD.half * Math.abs(Math.sin(f.tilt)) + DECK + Math.max(0, Math.sin(f.pitch)) * .62, f.z], n, t, up, flatN: [Math.sin(f.psi), 0, Math.cos(f.psi)], flatT: t0 };
}

export class Rider {
  constructor() { this.J = new Float64Array(72); this.foot = [null, null]; this.hand = [null, null]; this.clav = [[0, 0], [0, 0]]; this.stretch = [0, 0]; }
  set(f) {
    const J = this.J, B = this.b = board(f), put = (k, v) => { J[k] = v[0]; J[k + 1] = v[1]; J[k + 2] = v[2]; }, fallen = f.fell ? clamp(f.fallT / .62, 0, 1) : 0, down = fallen * fallen * (3 - 2 * fallen), way = f.fell || 1;
    // feet in the bindings
    const an = [0, 1].map((s) => { const a = ANGLE[s], z = add(mul(B.t, Math.cos(a)), mul(B.n, Math.sin(a))), F = this.foot[s] = cols(cross(B.up, z), B.up, z), base = add(B.p, mul(B.n, (s ? -.5 : .5) * BOARD.stance), mul(B.up, .5 * DECK + SOLE + r.footL[1])), loose = s && f.loose ? mul(B.n, .045) : [0, 0, 0]; const p = add(base, mul(z, -.075), loose); put(Q.an + 3 * s, p); put(Q.tip + 3 * s, add(p, mul(z, .2), mul(B.up, -.06))); return { p, z }; });
    // the line the snow pushes along: the body balances on it
    let lean = Math.atan(clamp(f.side, -1.5, 1.5)); lean = lean * (1 - down) + down * way * (way > 0 ? 66 : 62) * D; const axis = add(mul([0, 1, 0], Math.cos(lean)), mul(B.flatT, Math.sin(lean))), side = add(mul(B.flatT, Math.cos(lean)), mul([0, 1, 0], -Math.sin(lean)));
    const e = clamp(f.tilt / .16, -1, 1), sole = add(B.p, mul(B.t, e * BOARD.half * .92), mul(B.n, f.fore * .15)); this.sole = sole; this.axis = axis;
    // back and hips: on the heels you sit and bend forward to stay over the edge, on the toes the hips go forward
    const low = clamp((.93 - f.leg) / .3, 0, 1), heel = clamp(-f.tilt / .4, 0, 1), toe = clamp(f.tilt / .4, 0, 1), bow = f.bow + down * (way > 0 ? -.35 : .7), open = f.open * (1 - down * .7);
    const tip = .20 + .42 * low + .26 * heel - .20 * toe + .45 * bow, back = .16 + .26 * low + .12 * heel - .05 * toe + .60 * bow, ang = clamp((Math.abs(f.tilt) - Math.abs(lean)) * .5, -.1, .5) * Math.sign(f.tilt || 1) + .22 * lean * (1 - down);   // the trunk stays more upright than the legs
    const upper = spin(unit(cross(axis, side)), ang, axis), hips = mm(axes(upper, side), bend(open * .42, tip)); const twist = open * .58, third = bend(twist / 3, back / 3), R1 = mm(hips, third), R2 = mm(R1, third), Rc = mm(R2, third); this.Rp = hips; this.R1 = R1; this.R2 = R2; this.Rc = Rc;
    const s1 = mv(hips, O1), s2 = add(s1, mv(R1, O2)), ch = add(s2, mv(R2, O3)), nk = add(ch, mv(Rc, ON)), hd = add(nk, mv(Rc, OH));
    // the arms balance, low over the nose and the tail
    const wave = f.arms || 0, lift = f.air * .10 + wave * .30, sh = [], wr = [], el = [];
    for (let s = 0; s < 2; s++) {
      const g = s ? -1 : 1, a = CL[s], b = CA[s]; let S = add(ch, mv(Rc, add(a, b)));
      let W = add(S, mv(Rc, [g * (.33 + .06 * wave), -.30 + lift + .05 * low, .20 - .10 * wave])); if (down) W = mix(W, add(S, mv(Rc, way > 0 ? [g * .16, .20, .36] : [g * .30, -.28, -.18])), down);
      const d = unit(sub(W, S)), l = mv([Rc[0], Rc[3], Rc[6], Rc[1], Rc[4], Rc[7], Rc[2], Rc[5], Rc[8]], d), E = .40 * Math.max(0, l[1] + .25) / 1.25, F = .30 * l[2], ce = Math.cos(E), se = Math.sin(E), cf = Math.cos(F), sf = Math.sin(F); this.clav[s] = [E, F]; const X = g * b[0] * ce - b[1] * se, Y = g * b[0] * se + b[1] * ce; S = add(ch, mv(Rc, [a[0] + g * (X * cf - b[2] * sf), a[1] + Y, a[2] + X * sf + b[2] * cf])); sh.push(S); wr.push(W);
    }
    // the middle of the hips goes where it brings the centre of the body over the edge
    const want = add(sole, mul(axis, f.leg + .035 - down * .33)); let hip = add(want, mul(axis, -.05)), com, kn = []; const lens = TH + SH;
    for (let it = 0; it < 7; it++) {
      kn = [0, 1].map((s) => { const H = add(hip, mv(hips, LEG[s])), out = add(an[s].z, mul(B.n, (s ? -1 : 1) * .30), mul(B.up, .15)); return joint(H, an[s].p, TH, SH, out); });
      for (let s = 0; s < 2; s++) el[s] = joint(sh[s], wr[s], UP, FO, mv(Rc, [(s ? -1 : 1) * .5, -.75, -.55]));
      const h = (v) => add(hip, v); com = mul(h(hd), MASS.head); const more = (v, k) => { com = add(com, mul(v, k)); }; more(hip, MASS.lo * .55); more(h(s2), MASS.lo * .45); more(h(ch), MASS.hi * .45); more(h(nk), MASS.hi * .55);
      for (let s = 0; s < 2; s++) { const H = add(hip, mv(hips, LEG[s])); more(mix(h(sh[s]), h(el[s]), .44), MASS.up); more(mix(h(el[s]), h(wr[s]), .65), MASS.fo); more(mix(H, kn[s], .43), MASS.th); more(mix(kn[s], an[s].p, .44), MASS.sh); more(an[s].p, MASS.ft); }
      if (it < 6) { hip = add(hip, mul(sub(want, com), 1.15)); for (let pass = 0; pass < 3; pass++) for (let s = 0; s < 2; s++) { const v = sub(add(hip, mv(hips, LEG[s])), an[s].p), l = len(v), most = lens * .985; if (l > most) hip = add(hip, mul(v, (most - l) / l)); if (l < .30) hip = add(hip, mul(v, (.30 - l) / l)); } }
    }
    // nobody lies in the snow, only on it
    const h = (v) => add(hip, v), lowest = down ? Math.min(...[hip[1] - .13, h(ch)[1] - .15, h(nk)[1] - .12, h(hd)[1] - .12, h(wr[0])[1] - .05, h(wr[1])[1] - .05, h(el[0])[1] - .05, h(el[1])[1] - .05].map((v) => v - f.y)) : 1; if (lowest < 0) { hip = add(hip, [0, -lowest * down, 0]); kn = [0, 1].map((s) => joint(add(hip, mv(hips, LEG[s])), an[s].p, TH, SH, add(an[s].z, mul(B.n, (s ? -1 : 1) * .3)))); }
    put(0, hip); put(Q.s1, h(s1)); put(Q.s2, h(s2)); put(Q.chest, h(ch)); put(Q.neck, h(nk)); put(Q.head, h(hd)); put(Q.com, com); this.com = com; this.want = want;
    for (let s = 0; s < 2; s++) {
      put(Q.sh + 3 * s, h(sh[s])); put(Q.el + 3 * s, h(el[s])); put(Q.wr + 3 * s, h(wr[s])); const H = add(hip, mv(hips, LEG[s])); put(Q.hj + 3 * s, H); put(Q.kn + 3 * s, kn[s]); this.stretch[s] = len(sub(H, an[s].p)) / lens;
      const a = unit(add(unit(sub(wr[s], el[s])), mv(Rc, [0, -.10 + .25 * down, .12]))), up = mv(Rc, [(s ? -1 : 1) * .35, 1, .15]), b = unit(sub(up, mul(a, dot(up, a)))), c = cross(a, b); this.hand[s] = cols(a, b, c);
    }
    return this;
  }
  at(k) { return [this.J[k], this.J[k + 1], this.J[k + 2]]; }
  /** Angle at the knee: 0 is straight. And how far the shin leans over the toes. */
  knee(s) { const a = unit(sub(this.at(Q.hj + 3 * s), this.at(Q.kn + 3 * s))), b = unit(sub(this.at(Q.an + 3 * s), this.at(Q.kn + 3 * s))); return Math.PI - Math.acos(clamp(dot(a, b), -1, 1)); }
  ankle(s) { const v = unit(sub(this.at(Q.kn + 3 * s), this.at(Q.an + 3 * s))), F = this.foot[s]; return Math.atan2(dot(v, [F[2], F[5], F[8]]), dot(v, [F[1], F[4], F[7]])); }
}
/** The middle joint of two bones from a to b, bent towards `out`. */
function joint(a, b, l1, l2, out) { const v = sub(b, a), d = clamp(len(v), Math.abs(l1 - l2) + .02, (l1 + l2) * .9995), x = unit(v), t = (d * d + l1 * l1 - l2 * l2) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - t * t)), o = unit(sub(out, mul(x, dot(out, x)))); return add(a, mul(x, t), mul(o, h)); }
