/*
 * samples.js - example series with anomalies put in at known places, so each detector can be
 * scored on what it catches. Seeded, so the same series every time.
 * Each sample: { name, about, step (ms between points), start (ms), values: Float64Array, events:
 * [{ start, end, kind }] }, events as point indices, end exclusive.
 */
function rng(seed) {
  let s = seed >>> 0;
  const u = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const normal = () => Math.sqrt(-2 * Math.log(u() + 1e-12)) * Math.cos(2 * Math.PI * u());
  return { u, normal };
}
const T0 = Date.UTC(2026, 10, 2);   // 2 Nov 2026, a Monday

// 14 days of a web server's CPU, every 5 minutes: a daily and weekly cycle, and five faults
function serverCpu() {
  const r = rng(7), step = 5 * 60e3, per = 288, n = per * 14, x = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const day = Math.floor(i / per), h = (i % per) / 12, weekend = day % 7 >= 5;
    const daily = Math.exp(-((h - 14) ** 2) / 18) * (weekend ? 18 : 38) + Math.exp(-((h - 9.5) ** 2) / 3) * (weekend ? 4 : 12);
    x[i] = 12 + daily + r.normal() * 2.2;
  }
  const ev = [];
  const at = (day, hour) => day * per + Math.round(hour * 12);
  // a spike: a runaway job for 15 minutes
  let s = at(2, 3.5); for (let i = s; i < s + 3; i++) x[i] += 55; ev.push({ start: s, end: s + 3, kind: 'spike' });
  // the agent hangs: the same reading repeated for 2 hours
  s = at(5, 16); for (let i = s; i < s + 24; i++) x[i] = x[s - 1]; ev.push({ start: s, end: s + 24, kind: 'flatline' });
  // a deploy leaves a busy loop: +15% for 6 hours
  s = at(8, 1); for (let i = s; i < s + 72; i++) x[i] += 15; ev.push({ start: s, end: s + 72, kind: 'level shift' });
  // a holiday Thursday: the afternoon peak doesn't come
  s = at(10, 11); for (let i = s; i < s + 84; i++) { const h = (i % per) / 12; x[i] -= Math.exp(-((h - 14) ** 2) / 18) * 30; } ev.push({ start: s, end: s + 84, kind: 'missing peak' });
  // a noisy neighbour: the readings jitter for 8 hours
  s = at(12, 20); for (let i = s; i < s + 96 && i < n; i++) x[i] += r.normal() * 11; ev.push({ start: s, end: Math.min(s + 96, n), kind: 'variance' });
  for (let i = 0; i < n; i++) x[i] = Math.max(0, Math.min(100, x[i]));
  return { name: 'Server CPU', about: '14 days of a web server\'s CPU %, every 5 min: a spike, a hung agent, a busy loop after a deploy, a holiday afternoon, a noisy neighbour', step, start: T0, values: x, events: ev, unit: '%' };
}

// an ECG-like trace, 250 samples a second: one dropped beat and one premature wide beat
function heartbeat() {
  const r = rng(11), n = 6000, step = 4, x = new Float64Array(n);
  const beats = [];
  for (let t = 40; t < n; t += 190 + Math.round(r.normal() * 4)) beats.push(t);
  const ev = [];
  const drop = 13, wide = 24;
  const shape = (d, w) => 1.2 * Math.exp(-(d * d) / (2 * (2.2 * w) ** 2)) - 0.25 * Math.exp(-((d + 9 * w) ** 2) / (2 * (2.5 * w) ** 2)) - 0.3 * Math.exp(-((d - 7 * w) ** 2) / (2 * (2.5 * w) ** 2)) + 0.28 * Math.exp(-((d - 55 * w) ** 2) / (2 * (11 * w) ** 2)) + 0.12 * Math.exp(-((d + 40 * w) ** 2) / (2 * (7 * w) ** 2));
  beats.forEach((b, k) => {
    if (k === drop) { ev.push({ start: b - 40, end: b + 80, kind: 'dropped beat' }); return; }
    let c = b, w = 1;
    if (k === wide) { c = b - 60; w = 2.6; ev.push({ start: c - 50, end: c + 150, kind: 'wide early beat' }); }
    for (let i = Math.max(0, c - 120); i < Math.min(n, c + 200); i++) x[i] += (k === wide ? -0.6 : 1) * shape(i - c, w) * (k === wide ? 1.4 : 1);
  });
  for (let i = 0; i < n; i++) x[i] += 0.04 * Math.sin(i / 400) + r.normal() * 0.025;
  return { name: 'Heartbeat', about: 'An ECG-like trace at 250 Hz: one dropped beat and one premature wide beat, the shape anomalies the matrix profile is for', step, start: T0, values: x, events: ev, unit: 'mV' };
}

// 60 days of a greenhouse temperature sensor, hourly: a dropout, a stuck value, a failing sensor, a spike
function sensor() {
  const r = rng(23), n = 24 * 60, step = 3600e3, x = new Float64Array(n);
  let drift = 0;
  for (let i = 0; i < n; i++) {
    const h = i % 24, d = i / 24;
    drift += r.normal() * 0.05;
    x[i] = 18 + 0.06 * d + drift + 4.5 * Math.sin(((h - 9) / 24) * 2 * Math.PI) + r.normal() * 0.35;
  }
  const ev = [];
  let s = 24 * 9 + 6; for (let i = s; i < s + 10; i++) x[i] = NaN; ev.push({ start: s, end: s + 10, kind: 'dropout' });
  s = 24 * 21 + 13; for (let i = s; i < s + 14; i++) x[i] = x[s - 1]; ev.push({ start: s, end: s + 14, kind: 'stuck' });
  s = 24 * 34; for (let i = s; i < s + 48; i++) x[i] += r.normal() * 3; ev.push({ start: s, end: s + 48, kind: 'failing sensor' });
  s = 24 * 47 + 3; x[s] += 9; ev.push({ start: s, end: s + 1, kind: 'spike' });
  s = 24 * 52 + 10; for (let i = s; i < s + 30; i++) x[i] -= 4.5 * Math.sin(((i % 24 - 9) / 24) * 2 * Math.PI) * 1.6; ev.push({ start: s, end: s + 30, kind: 'inverted cycle' });
  return { name: 'Greenhouse sensor', about: '60 days of hourly temperature: a dropout, a stuck reading, a failing sensor, a spike, a day the cycle runs backwards', step, start: T0, values: x, events: ev, unit: '°C' };
}

export const SAMPLES = { cpu: serverCpu, heartbeat, sensor };
export const sampleCsv = (s) => 'ts,value\n' + Array.from(s.values, (v, i) => `${new Date(s.start + i * s.step).toISOString()},${Number.isNaN(v) ? '' : v.toFixed(4)}`).join('\n');
