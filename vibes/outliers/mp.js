/*
 * mp.js - the matrix profile (Yeh et al. 2016) by STOMP (Zhu et al. 2016): for each subsequence of
 * length m, the z-normalised Euclidean distance to its nearest other subsequence, outside an
 * exclusion zone of m/4 around it. A large value is a discord: a shape seen nowhere else in the
 * series. O(n^2) time, O(n) memory, exact. Windows with a missing value get no distance (NaN).
 *
 * Constant windows: two flat windows are at distance 0; a flat window and one that isn't, sqrt(m),
 * as STUMPY treats them.
 */
export function matrixProfile(x, m) {
  const n = x.length, l = n - m + 1;
  if (m < 3 || l < 2) return { dist: new Float64Array(Math.max(l, 0)).fill(NaN), index: new Int32Array(Math.max(l, 0)).fill(-1) };
  const ok = new Uint8Array(l), mu = new Float64Array(l), sig = new Float64Array(l);
  // prefix sums for mean and std of every window; a window with a NaN is skipped
  const v = Float64Array.from(x, (a) => (a == null || Number.isNaN(a) ? 0 : a));
  const bad = new Int32Array(n + 1), s1 = new Float64Array(n + 1), s2 = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) { bad[i + 1] = bad[i] + (x[i] == null || Number.isNaN(x[i]) ? 1 : 0); s1[i + 1] = s1[i] + v[i]; s2[i + 1] = s2[i] + v[i] * v[i]; }
  let span = 0;
  for (let i = 0; i < n; i++) span = Math.max(span, Math.abs(v[i]));
  const flat = 1e-12 * Math.max(1, span * span);
  for (let i = 0; i < l; i++) {
    ok[i] = bad[i + m] - bad[i] === 0 ? 1 : 0;
    mu[i] = (s1[i + m] - s1[i]) / m;
    const varr = (s2[i + m] - s2[i]) / m - mu[i] * mu[i];
    sig[i] = varr > flat ? Math.sqrt(varr) : 0;
  }
  const excl = Math.ceil(m / 4);
  const dist = new Float64Array(l).fill(Infinity), index = new Int32Array(l).fill(-1);
  // first row of dot products QT[j] = x[0..m) . x[j..j+m), and the first column, by direct sums
  const qt = new Float64Array(l), first = new Float64Array(l);
  for (let j = 0; j < l; j++) { let s = 0; for (let k = 0; k < m; k++) s += v[k] * v[j + k]; qt[j] = s; first[j] = s; }
  const d2 = (i, j, dot) => {
    if (sig[i] === 0 || sig[j] === 0) return sig[i] === 0 && sig[j] === 0 ? 0 : m;
    const c = (dot - m * mu[i] * mu[j]) / (m * sig[i] * sig[j]);
    return Math.max(0, 2 * m * (1 - Math.min(1, c)));
  };
  for (let i = 0; i < l; i++) {
    if (i > 0) {
      // QT for row i from row i-1, right to left so qt[j-1] is still row i-1's
      for (let j = l - 1; j > 0; j--) qt[j] = qt[j - 1] - v[i - 1] * v[j - 1] + v[i + m - 1] * v[j + m - 1];
      qt[0] = first[i];
    }
    if (!ok[i]) continue;
    // the matrix is symmetric: visit j > i only and update both rows
    for (let j = i + excl + 1; j < l; j++) {
      if (!ok[j]) continue;
      const d = d2(i, j, qt[j]);
      if (d < dist[i]) { dist[i] = d; index[i] = j; }
      if (d < dist[j]) { dist[j] = d; index[j] = i; }
    }
  }
  for (let i = 0; i < l; i++) dist[i] = ok[i] && Number.isFinite(dist[i]) ? Math.sqrt(dist[i]) : NaN;
  return { dist, index };
}

/*
 * The series' dominant period, for a default window: the first autocorrelation peak, after it
 * first drops below zero, that comes within 80% of the highest one, among the first maxLag lags of
 * its first 8192 points. null where no peak reaches 0.2.
 */
export function guessPeriod(x, maxLag = 512) {
  const v = Array.from(x.slice(0, 8192)).filter((a) => a != null && !Number.isNaN(a));
  const n = v.length; if (n < 32) return null;
  const mu = v.reduce((a, b) => a + b, 0) / n;
  const d = v.map((a) => a - mu), e = d.reduce((a, b) => a + b * b, 0) || 1;
  const L = Math.min(maxLag, n >> 1), r = new Float64Array(L + 2);
  for (let lag = 1; lag <= L + 1; lag++) { let s = 0; for (let i = 0; i + lag < n; i++) s += d[i] * d[i + lag]; r[lag] = s / e; }
  let crossed = false; const peaks = [];
  for (let lag = 2; lag <= L; lag++) {
    if (r[lag] < 0) crossed = true;
    else if (crossed && r[lag] >= r[lag - 1] && r[lag] >= r[lag + 1] && r[lag] > 0.2) peaks.push(lag);
  }
  if (!peaks.length) return null;
  const top = Math.max(...peaks.map((p) => r[p]));
  return peaks.find((p) => r[p] >= 0.8 * top);
}
