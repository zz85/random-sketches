// Yarn and needles as geometry: a yarn is a line of points with a thickness, a needle a thin cone on a rod.
// One stitch is 1 wide. x to the right, y up, z towards the knitter.
export const YARN = .125, NEEDLE = .27, LENGTH = 13;     // radius of the yarn, radius and length of a needle
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => add(a, b, -1), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a) => Math.hypot(a[0], a[1], a[2]), unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k], clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), smooth = (v) => { v = clamp(v); return v * v * (3 - 2 * v); };

/** Radius of a needle at distance s from its tip. */
export const thick = (s) => NEEDLE * (.22 + .78 * smooth(s / 1.5));
/** A needle: tip and the direction it points in. n is its upper side, f the side that faces the knitter. */
export function needle(tip, dir) {
  const u = unit(dir), n = unit(sub([0, 1, 0], u.map((v) => v * u[1]))); let f = cross(u, n); if (f[2] < 0) f = f.map((v) => -v);
  return { tip, u, n, f };
}
export const along = (N, s) => add(N.tip, N.u, -s);
/** A point on the yarn around a needle: s from the tip, angle 0 = front, 90 = top, 180 = back, 270 = under. */
export const round = (N, s, deg, gap = 0) => { const a = deg * Math.PI / 180, r = thick(Math.max(0, s)) + YARN + gap, c = along(N, s); return add(add(c, N.f, Math.cos(a) * r), N.n, Math.sin(a) * r); };
export const mixNeedle = (a, b, k) => needle(mix(a.tip, b.tip, k), mix(a.u, b.u, k));

/** Smooth line through points, `per` points for each piece (centripetal Catmull-Rom). */
export function spline(p, per = 4) {
  const out = [], n = p.length;
  for (let i = 0; i < n - 1; i++) {
    const b = p[i], c = p[i + 1], a = p[i - 1] || add(b, sub(c, b), -1), d = p[i + 2] || add(c, sub(c, b));
    const k = (x, y) => Math.max(.05, Math.sqrt(len(sub(x, y)))), t1 = k(a, b), t2 = t1 + k(b, c), t3 = t2 + k(c, d);
    for (let s = 0; s < per; s++) {
      const t = t1 + (t2 - t1) * s / per, q = [0, 0, 0];
      for (let j = 0; j < 3; j++) {
        const A1 = ((t1 - t) * a[j] + t * b[j]) / t1, A2 = ((t2 - t) * b[j] + (t - t1) * c[j]) / (t2 - t1), A3 = ((t3 - t) * c[j] + (t - t2) * d[j]) / (t3 - t2);
        const B1 = ((t2 - t) * A1 + t * A2) / t2, B2 = ((t3 - t) * A2 + (t - t1) * A3) / (t3 - t1); q[j] = ((t2 - t) * B1 + (t - t1) * B2) / (t2 - t1);
      }
      out.push(q);
    }
  }
  out.push([...p[n - 1]]); return out;
}

/** Nearest point of a needle: [distance to its axis, direction away from it, radius there]. */
export function near(N, p) {
  const d = sub(p, N.tip), s = -dot(d, N.u), c = clamp(s, 0, LENGTH), q = add(d, N.u, c), l = len(q);
  return [l, l > 1e-6 ? q.map((v) => v / l) : N.n, thick(c)];
}

/** Moves yarn out of the needles and out of other yarn. `lines` are arrays of points, changed in place. pull(line, i) says how
 *  strongly point i is drawn straight (0 to 1), or -1 when it stays where it is. */
export function relax(lines, pull, needles, rounds = 24) {
  const P = [], K = [], I = [], S = [], D = 2 * YARN, near2 = (D + .3) ** 2; lines.forEach((l, k) => l.forEach((p, i) => { P.push(p); K.push(k); I.push(i); S.push(i && i < l.length - 1 ? pull(k, i) : -1); }));
  // pairs that could touch: found once with a grid, since nothing moves far
  const cell = new Map(), size = .55, key = (x, y, z) => (x + 100) * 65536 + (y + 100) * 256 + z + 100, at = P.map((p) => p.map((v) => Math.floor(v / size))); P.forEach((_, i) => { const k = key(...at[i]); if (cell.has(k)) cell.get(k).push(i); else cell.set(k, [i]); });
  const A = [], B = []; P.forEach((p, i) => { if (S[i] < 0) return; const [x, y, z] = at[i]; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (const j of cell.get(key(x + a, y + b, z + c)) || []) { if ((S[j] >= 0 && j <= i) || (K[i] === K[j] && Math.abs(I[i] - I[j]) < 7)) continue; const q = P[j]; if ((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2 < near2) { A.push(i); B.push(j); } } });
  for (let it = 0; it < rounds; it++) {
    for (let i = 1; i < P.length - 1; i++) if (S[i] > 0) { const a = P[i - 1], b = P[i + 1], p = P[i], w = S[i] * .22; for (let j = 0; j < 3; j++) p[j] += w * ((a[j] + b[j]) / 2 - p[j]); }
    for (let n = 0; n < A.length; n++) {
      const i = A[n], j = B[n], p = P[i], q = P[j], x = p[0] - q[0], y = p[1] - q[1], z = p[2] - q[2], d = x * x + y * y + z * z; if (d > D * D || d < 1e-9) continue;
      const l = Math.sqrt(d), m = (D - l) / l * (S[j] >= 0 ? .4 : .75); p[0] += x * m; p[1] += y * m; p[2] += z * m; if (S[j] >= 0) { q[0] -= x * m; q[1] -= y * m; q[2] -= z * m; }
    }
    for (let i = 0; i < P.length; i++) if (S[i] >= 0) for (const N of needles) { const [l, d, r] = near(N, P[i]), m = r + YARN - l; if (m > 0) for (let j = 0; j < 3; j++) P[i][j] += d[j] * m; }
  }
}

/** Shortest distance between two pieces of line, a-b and c-d. */
export function gap(a, b, c, d) {
  const u = sub(b, a), v = sub(d, c), w = sub(a, c), A = dot(u, u), B = dot(u, v), C = dot(v, v), D = dot(u, w), E = dot(v, w), F = A * C - B * B;
  let s = F > 1e-9 ? clamp((B * E - C * D) / F) : 0, t = C > 1e-9 ? clamp((B * s + E) / C) : 0; s = A > 1e-9 ? clamp((B * t - D) / A) : 0;
  return len(sub(add(a, u, s), add(c, v, t)));
}
