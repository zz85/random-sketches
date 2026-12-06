// node --test: the parts with no browser or model. smoke.js checks the rest in Chrome.
import test from 'node:test';
import assert from 'node:assert/strict';
import { matrixProfile, guessPeriod } from './mp.js';
import { prepare, rollingPlan, packBatch, unpackBatch, patchesFor, PATCH, HORIZON } from './chronos.js';
import { detections, score } from './score.js';
import { SAMPLES, sampleCsv } from './samples.js';
import { bandCsv, mpCsv, rcfCsv } from './tables.js';
import { randomCutForest } from './rcf.js';

function bruteMp(x, m) {
  const l = x.length - m + 1, ex = Math.ceil(m / 4), out = [];
  const z = (i) => { const w = x.slice(i, i + m), mu = w.reduce((a, b) => a + b) / m, sd = Math.sqrt(w.reduce((a, b) => a + (b - mu) ** 2, 0) / m); return w.map((v) => (v - mu) / sd); };
  for (let i = 0; i < l; i++) {
    let best = Infinity; const a = z(i);
    for (let j = 0; j < l; j++) { if (Math.abs(i - j) <= ex) continue; const b = z(j); best = Math.min(best, Math.sqrt(a.reduce((s, v, k) => s + (v - b[k]) ** 2, 0))); }
    out.push(best);
  }
  return out;
}

test('matrix profile matches brute force', () => {
  let s = 1; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const x = Array.from({ length: 300 }, (_, i) => Math.sin(i / 6) + r() * 0.3);
  for (const m of [8, 20, 37]) {
    const { dist, index } = matrixProfile(x, m), want = bruteMp(x, m);
    for (let i = 0; i < want.length; i++) assert.ok(Math.abs(dist[i] - want[i]) < 1e-6, `m=${m} i=${i}: ${dist[i]} vs ${want[i]}`);
    assert.ok(index.every((j, i) => Math.abs(j - i) > Math.ceil(m / 4)));
  }
});

test('matrix profile: a planted discord is the peak; NaN windows get no distance', () => {
  const x = Array.from({ length: 1000 }, (_, i) => Math.sin(i / 10 * Math.PI));
  for (let i = 600; i < 620; i++) x[i] = 0.2;
  x[100] = NaN;
  const { dist } = matrixProfile(x, 20);
  let best = 0; for (let i = 0; i < dist.length; i++) if (dist[i] > (dist[best] || 0)) best = i;
  assert.ok(best > 580 && best < 620, 'peak at ' + best);
  assert.ok(Number.isNaN(dist[90]) && Number.isNaN(dist[100]) && !Number.isNaN(dist[101]));
});

test('guessPeriod finds the cycle', () => {
  assert.equal(guessPeriod(Array.from({ length: 2000 }, (_, i) => Math.sin(i / 50 * 2 * Math.PI))), 50);
  assert.ok(Math.abs(guessPeriod(SAMPLES.cpu().values) - 288) <= 4);   // a day of 5-minute points
});

test('prepare scales, masks and left-pads as the pipeline does', () => {
  const ctx = [1, 2, NaN, 4, 5];
  const { patches, mask, loc, scale } = prepare(ctx, 2);
  assert.equal(loc, 3); assert.equal(scale, Math.sqrt(2.5));
  assert.deepEqual([...mask], [0, 1]);
  const vals = patches.slice(2 * PATCH, 3 * PATCH), obs = patches.slice(3 * PATCH, 4 * PATCH);
  assert.deepEqual([...obs.slice(11)], [1, 1, 0, 1, 1]);
  assert.ok(Math.abs(vals[11] - (1 - 3) / scale) < 1e-6 && vals[13] === 0);
  assert.equal(prepare([7, 7, 7], 1).scale, 1e-5);
  assert.equal(patchesFor(20), 2); assert.equal(patchesFor(5000), 128);
});

test('rolling plan forecasts every point after the warm-up once', () => {
  const plan = rollingPlan(1000, { context: 300, horizon: 16, warmup: 64 });
  const seen = new Uint8Array(1000);
  for (const w of plan.windows) for (let h = 0; h < w.len; h++) seen[w.t0 + h]++;
  assert.ok(seen.every((c, i) => c === (i >= 64 ? 1 : 0)));
  assert.ok(plan.windows.every((w) => w.t0 - w.from <= 300 && w.len <= 16));
  // pack and unpack round-trip with a fake model that forecasts its last scaled value
  const x = Float64Array.from({ length: 1000 }, (_, i) => i);
  const batch = packBatch(x, plan, 0, plan.windows.length);
  const q = new Float32Array(batch.B * 9 * HORIZON);
  for (let r = 0; r < batch.B; r++) { const last = batch.patches[(r * batch.nPatches + batch.nPatches - 1) * 2 * PATCH + PATCH - 1]; q.fill(last, r * 9 * HORIZON, (r + 1) * 9 * HORIZON); }
  const band = new Float32Array(9000).fill(NaN);
  unpackBatch(band, q, plan, 0, batch);
  for (const w of plan.windows) assert.ok(Math.abs(band[w.t0 * 9 + 4] - (w.t0 - 1)) < 1e-3);
});

test('detections and scoring', () => {
  assert.deepEqual(detections([{ i: 10 }, { i: 12 }, { i: 30, len: 5 }, { i: 36 }]), [[10, 13], [30, 37]]);
  const s = score([{ i: 10 }, { i: 100 }], [{ start: 8, end: 9 }, { start: 50, end: 60 }]);
  assert.deepEqual(s.caught, [true, false]); assert.equal(s.falseAlarms, 1);
});

test('samples are seeded, labelled and in range', () => {
  for (const f of Object.values(SAMPLES)) {
    const a = f(), b = f();
    assert.deepEqual([...a.values].map(String), [...b.values].map(String));
    assert.ok(a.events.length >= 2 && a.events.every((e) => e.start >= 0 && e.end <= a.values.length && e.end > e.start));
    assert.equal(sampleCsv(a).split('\n').length, a.values.length + 1);
  }
});

test('table CSVs leave out what was not computed', () => {
  const band = new Float32Array(27).fill(NaN); band.fill(1, 9, 18);
  assert.equal(bandCsv(band).split('\n').length, 2);
  assert.equal(mpCsv(Float64Array.from([1, NaN, 2]), 4), 'i,len,dist\n0,4,1.000000\n2,4,2.000000');
});

test('random cut forest: an outlier scores far above the rest; seeded; missing shingles unscored', () => {
  let u = 3; const r = () => ((u = (u * 16807) % 2147483647) / 2147483647 - 0.5);
  const x = Array.from({ length: 1500 }, (_, i) => Math.sin(i / 8) + r() * 0.1);
  x[1200] += 4; x[700] = NaN;
  const sc = randomCutForest(x, { shingle: 4, trees: 30, treeSize: 256 });
  const at = sc[1200], rest = [...sc].filter((v, i) => !Number.isNaN(v) && Math.abs(i - 1201) > 4);
  const mu = rest.reduce((a, b) => a + b) / rest.length, sd = Math.sqrt(rest.reduce((a, b) => a + (b - mu) ** 2, 0) / rest.length);
  assert.ok(at > mu + 5 * sd, `${at} vs ${mu} + 5 * ${sd}`);
  for (let i = 700; i < 704; i++) assert.ok(Number.isNaN(sc[i]));
  assert.ok(Number.isNaN(sc[2]) && Number.isNaN(sc[100]));   // before a full shingle, and in the warm-up
  assert.deepEqual([...randomCutForest(x, { shingle: 4, trees: 5, treeSize: 64 })].map(String), [...randomCutForest(x, { shingle: 4, trees: 5, treeSize: 64 })].map(String));
  // a flat run makes duplicate shingles, which share a leaf and must forget cleanly
  const flat = Array.from({ length: 600 }, (_, i) => (i > 200 && i < 400 ? 1 : Math.sin(i)));
  assert.ok(randomCutForest(flat, { shingle: 3, trees: 5, treeSize: 50 }).some((v) => v > 0));
  assert.equal(rcfCsv(Float64Array.from([NaN, NaN, 2.5]), 3), 'i,len,score\n0,3,2.500000');
});
