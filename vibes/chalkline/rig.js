// Turns a solved pose into the turn and place of all 71 bones of the athlete, as dual quaternions for the graphics card. No three.js.
import { Q } from './body.js';
const X = [1, 0, 0], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
export const qmul = (a, b) => [a[0] * b[3] + a[3] * b[0] + a[1] * b[2] - a[2] * b[1], a[1] * b[3] + a[3] * b[1] + a[2] * b[0] - a[0] * b[2], a[2] * b[3] + a[3] * b[2] + a[0] * b[1] - a[1] * b[0], a[3] * b[3] - dot(a, b)];
export const turn = (q, v) => { const t = cross(q, v).map((x) => 2 * x), c = cross(q, t); return [v[0] + q[3] * t[0] + c[0], v[1] + q[3] * t[1] + c[1], v[2] + q[3] * t[2] + c[2]]; };
const inv = (q) => [-q[0], -q[1], -q[2], q[3]], about = (a, t) => { const s = Math.sin(t / 2); return [a[0] * s, a[1] * s, a[2] * s, Math.cos(t / 2)]; };
const slerp = (a, b, t) => { let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; const g = d < 0 ? -1 : 1; d *= g; if (d > .9995) return unit(a.map((v, i) => v + (g * b[i] - v) * t)); const h = Math.acos(d), s = Math.sin(h), p = Math.sin((1 - t) * h) / s, q = g * Math.sin(t * h) / s; return a.map((v, i) => p * v + q * b[i]); };
const between = (a, b) => { const c = cross(a, b), w = 1 + dot(a, b); return w < 1e-5 ? [1, 0, 0, 0] : unit([...c, w]); };
/** Quaternion of a matrix (rows first). */
export function quat(m) { const t = m[0] + m[4] + m[8]; if (t > 0) { const s = Math.sqrt(t + 1) * 2; return [(m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s, s / 4]; } if (m[0] > m[4] && m[0] > m[8]) { const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; return [s / 4, (m[1] + m[3]) / s, (m[2] + m[6]) / s, (m[7] - m[5]) / s]; } if (m[4] > m[8]) { const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; return [(m[1] + m[3]) / s, s / 4, (m[5] + m[7]) / s, (m[2] - m[6]) / s]; } const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2; return [(m[2] + m[6]) / s, (m[5] + m[7]) / s, s / 4, (m[3] - m[1]) / s]; }
/** The turn that brings direction a and side h (at rest) to b and k. */
const frame = (a, h) => { a = unit(a); const s = unit(sub(h, a.map((v) => v * dot(a, h)))), c = cross(a, s); return quat([a[0], s[0], c[0], a[1], s[1], c[1], a[2], s[2], c[2]]); };
const bring = (a, h, b, k) => qmul(frame(b, k), inv(frame(a, h)));
/** Splits q into a turn about axis a and the rest; gives the angle about a. */
const twist = (q, a) => { let t = 2 * Math.atan2(dot(q, a), q[3]); if (t > Math.PI) t -= 2 * Math.PI; if (t < -Math.PI) t += 2 * Math.PI; return t; };

// how far fingers bend: first, middle, last joint; thumb
const GRIP = { jug: [.55, 1.25, .85, .5], edge: [.35, 1.35, .35, .7], pinch: [.55, .85, .5, .15], sloper: [.15, .35, .3, .1], foot: [.35, 1.3, .4, .6], none: [.3, .4, .3, .3] };

export class Rig {
  constructor(body) {
    Object.assign(this, { body, n: body.bones.length, i: Object.fromEntries(body.bones.map((b, k) => [b, k])) }); const r = (n) => body.rest[this.i[n]], e = body.extra; this.q = body.bones.map(() => [0, 0, 0, 1]); this.p = body.bones.map(() => [0, 0, 0]); this.dual = new Float32Array(this.n * 8);
    this.off = body.rest.map((v, k) => (body.parent[k] < 0 ? v : sub(v, body.rest[body.parent[k]]))); this.side = ['L', 'R'].map((s) => {
      const u = sub(r('fore' + s), r('arm' + s)), f = sub(r('hand' + s), r('fore' + s)), d = unit(sub(e['knuckle' + s], r('hand' + s))), k = unit(sub(e['index' + s], e['pinky' + s])); let palm = unit(cross(d, k)); if (dot(palm, sub(e['thumb' + s], e['knuckle' + s])) < 0) palm = palm.map((v) => -v); const tip = unit(sub(e['tip' + s], e['knuckle' + s]));
      return { s, u: unit(u), f: unit(f), h: unit(cross(u, f)), d, palm, curl: unit(cross(tip, palm)), t: unit(sub(r('shin' + s), r('leg' + s))), c: unit(sub(r('foot' + s), r('shin' + s))) }; });
    this.hands = ['none', 'none']; this.bend = [GRIP.none.slice(), GRIP.none.slice()]; this.gaze = null;
  }
  /** pose: a solved Pose. grip: what the hands hold. look: a point the eyes go to. */
  set(pose, grip = ['none', 'none'], look = null, ease = 1) {
    const { q, p, i, off, body } = this, J = pose.J, at = (k) => [J[k], J[k + 1], J[k + 2]], S = (n, v) => { q[i[n]] = v; }, G = (n) => q[i[n]]; S('hips', quat(pose.Rp)); S('spine1', quat(pose.R1)); S('spine2', quat(pose.R2)); const chest = quat(pose.Rc); S('chest', chest);
    // the head turns to what the climber looks at, as far as a neck goes
    let head = chest; if (look) { const f = unit(sub(look, at(Q.head))), local = turn(inv(chest), f), yaw = Math.max(-1.15, Math.min(1.15, Math.atan2(local[0], Math.max(.05, local[2])))), pit = Math.max(-.7, Math.min(.75, -Math.atan2(local[1], Math.hypot(local[0], local[2])))); head = qmul(chest, qmul(about([0, 1, 0], yaw), about(X, pit))); } this.gaze = this.gaze && ease < 1 ? slerp(this.gaze, qmul(inv(chest), head), ease) : qmul(inv(chest), head); head = qmul(chest, this.gaze); S('neck', slerp(chest, head, .45)); S('head', head);
    for (let s = 0; s < 2; s++) {
      const k = this.side[s], n = k.s, g = s ? -1 : 1, [e, f] = pose.clav[s], ce = Math.cos(e), se = Math.sin(e), cf = Math.cos(f), sf = Math.sin(f), M = [cf * ce, -cf * se, -sf, se, ce, 0, sf * ce, -sf * se, cf], clav = qmul(chest, quat(M.map((v, j) => v * ((j % 3 === 0 ? g : 1) * (j < 3 ? g : 1))))); S('clav' + n, clav);
      const sh = at(Q.sh + 3 * s), el = at(Q.el + 3 * s), wr = at(Q.wr + 3 * s), U = unit(sub(el, sh)), F = unit(sub(wr, el)), H = unit(cross(U, F)), full = bring(k.u, k.h, U, H), L = qmul(inv(clav), full), swing = between(k.u, turn(L, k.u)), tw = twist(qmul(inv(swing), L), k.u), arm = qmul(clav, qmul(swing, about(k.u, tw * .35)));
      S('arm' + n, arm); S('armt' + n, qmul(clav, qmul(swing, about(k.u, tw * .8)))); S('delt' + n, slerp(clav, arm, .45)); const fore = bring(k.f, k.h, F, H), m = pose.hand[s], hand = bring(k.d, k.palm, [m[0], m[3], m[6]], [-m[1], -m[4], -m[7]]), t2 = twist(qmul(inv(fore), hand), k.f); S('fore' + n, qmul(fore, about(k.f, t2 * .2))); S('foret' + n, qmul(fore, about(k.f, t2 * .72))); S('hand' + n, hand);
      const want = GRIP[grip[s]] || GRIP.none, b = this.bend[s]; for (let j = 0; j < 4; j++) b[j] += (want[j] - b[j]) * ease; for (let a = 1; a < 6; a++) for (let j = 1; j < 4; j++) { const up = j > 1 ? `f${a}${j - 1}${n}` : 'hand' + n; S(`f${a}${j}${n}`, qmul(G(up), a === 1 ? about(unit(k.curl.map((v, x) => .45 * v + .9 * k.f[x])), b[3] * (.35 + .15 * j)) : about(k.curl, b[j - 1] * (.94 + .03 * a)))); }
      const hj = at(Q.hj + 3 * s), kn = at(Q.kn + 3 * s), an = at(Q.an + 3 * s), T = unit(sub(kn, hj)), C = unit(sub(an, kn)), K = unit(cross(T, C)), hips = quat(pose.Rp), leg = bring(k.t, X, T, K), L2 = qmul(inv(hips), leg), sw = between(k.t, turn(L2, k.t)), t3 = twist(qmul(inv(sw), L2), k.t), half = qmul(hips, qmul(sw, about(k.t, t3 * .5)));
      S('leg' + n, half); S('legt' + n, leg); S('glut' + n, slerp(hips, half, .35)); S('shin' + n, bring(k.c, X, C, K)); S('foot' + n, quat(pose.foot[s])); S('toes' + n, G('foot' + n));
    }
    p[0] = sub(at(0), turn(q[0], sub(body.rest[i.legL].map((v, j) => (v + body.rest[i.legR][j]) / 2), body.rest[0])));
    for (let b = 0; b < this.n; b++) { const a = body.parent[b]; if (a >= 0) { const v = turn(q[a], off[b]); p[b] = [p[a][0] + v[0], p[a][1] + v[1], p[a][2] + v[2]]; } }
    for (let b = 0; b < this.n; b++) { const [qx, qy, qz, qw] = q[b], v = turn(q[b], body.rest[b]), x = p[b][0] - v[0], y = p[b][1] - v[1], z = p[b][2] - v[2]; this.dual.set([qx, qy, qz, qw, .5 * (x * qw + y * qz - z * qy), .5 * (y * qw + z * qx - x * qz), .5 * (z * qw + x * qy - y * qx), -.5 * (x * qx + y * qy + z * qz)], b * 8); }
  }
  /** Where a point given at rest is now. */
  point(bone, rest) { const b = this.i[bone]; if (!rest) return p3(this.p[b]); const v = turn(this.q[b], sub(rest, this.body.rest[b])); return [v[0] + this.p[b][0], v[1] + this.p[b][1], v[2] + this.p[b][2]]; }
}
const p3 = (a) => [a[0], a[1], a[2]];
