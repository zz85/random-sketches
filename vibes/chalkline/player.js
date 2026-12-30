// Plays key poses as one flowing climb. Hands and feet stay exactly where they hold, the body moves between them.
import { NP, Pose } from './body.js';
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), ease = (t) => t * t * (3 - 2 * t);
export class Player {
  constructor(keys) {
    this.keys = keys; this.pose = new Pose(); this.t = [0]; for (let i = 1; i < keys.length; i++) { const a = keys[i - 1].r, b = keys[i].r, far = Math.hypot(b.x[0] - a.x[0], b.x[1] - a.x[1], b.x[2] - a.x[2]) + .25 * Math.abs(b.x[3] - a.x[3]); let d = .45 + 1.3 * far; if (keys[i].at === 'reach') { const k = keys[i].free, l = Math.hypot(...b.T[k].p.map((v, j) => v - a.T[k].p[j])); d = Math.max(d, .55 + .7 * l); } this.t.push(this.t[i - 1] + d); }
    this.length = this.t.at(-1); this.slope = keys.map((k, i) => { const m = new Float64Array(NP); if (i && i < keys.length - 1) for (let j = 0; j < NP; j++) { const h0 = this.t[i] - this.t[i - 1], h1 = this.t[i + 1] - this.t[i], a = (k.r.x[j] - keys[i - 1].r.x[j]) / h0, b = (keys[i + 1].r.x[j] - k.r.x[j]) / h1; if (a * b > 0) m[j] = 3 * (h0 + h1) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b); } return m; });
  }
  /** Times at which move i (from 1) begins and has arrived. */
  span(i) { return [this.t[2 * i - 2] ?? 0, this.t[2 * i] ?? this.length]; }
  sample(time) {
    const { keys, t } = this; let i = 0; while (i < keys.length - 2 && time > t[i + 1]) i++; const a = keys[i], b = keys[i + 1] || a, h = (t[i + 1] ?? t[i]) - t[i] || 1, s = Math.max(0, Math.min(1, (time - t[i]) / h)), s2 = s * s, s3 = s2 * s, x = new Float64Array(NP);
    for (let j = 0; j < NP; j++) x[j] = (2 * s3 - 3 * s2 + 1) * a.r.x[j] + (s3 - 2 * s2 + s) * h * this.slope[i][j] + (3 * s2 - 2 * s3) * b.r.x[j] + (s3 - s2) * h * (this.slope[i + 1] || this.slope[i])[j];
    const e = ease(s), T = a.r.T.map((p, k) => { const q = b.r.T[k], o = { p: mix(p.p, q.p, e), d: mix(p.d, q.d, e), heel: p.heel + (q.heel - p.heel) * e, free: p.free && q.free }; const l = Math.hypot(...o.d) || 1; o.d = o.d.map((v) => v / l); if (b.at === 'reach' && b.free === k) { const far = Math.hypot(p.p[0] - q.p[0], p.p[1] - q.p[1]), bow = Math.sin(Math.PI * s); o.p[2] += Math.min(.16, .06 + .16 * far) * bow; o.air = bow; } return o; });
    this.pose.set(x, T); const f = (k) => a.r.force[k].map((v, j) => v + (b.r.force[k][j] - v) * e); return { pose: this.pose, x, T, i, s, a, b, force: [0, 1, 2, 3].map(f), moving: b.at === 'reach' ? b.free : -1, move: b.move, next: b };
  }
}
