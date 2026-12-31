import { test } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { YARN, gap, near, spline } from './yarn.js'; import { fromChart, link, lying, mistake } from './fabric.js'; import { frame, start, done, left, isBack, knotting, turning } from './motion.js';
import { LESSONS, PATTERNS, MISTAKES, plan, words, scarf } from './lessons.js'; import { shell, version, current } from './tools/version.mjs';

/** Closest two strands come to each other, in thicknesses of the yarn: 1 = they touch, 0 = they cross. Neighbours along the yarn do not count. */
function strands(f, low = -2.2) {
  const S = []; f.lines.forEach((l) => l.p.forEach((p, i) => { if (l.p[i + 1] && p[0] > -1.2 && p[0] < 2.4 && p[1] > low) S.push([p, l.p[i + 1], l, i]); })); let m = 9;
  const end = ([, , l, i], n) => i < n || i > l.p.length - n;
  for (let a = 0; a < S.length; a++) for (let b = a + 1; b < S.length; b++) {
    const A = S[a], B = S[b]; if (Math.abs(A[0][0] - B[0][0]) > .6 || Math.abs(A[0][1] - B[0][1]) > .6 || Math.abs(A[0][2] - B[0][2]) > .6) continue;
    if (A[2] === B[2] ? Math.abs(A[3] - B[3]) < 7 : Math.abs(A[2].row - B[2].row) < 2 && end(A, 13) && end(B, 13)) continue; m = Math.min(m, gap(A[0], A[1], B[0], B[1]) / (2 * YARN));
  } return m;
}
const wood = (f) => { let m = 9; for (const l of f.zone) for (const p of l) for (const N of [f.LN, f.RN]) if (N) { const [d, , r] = near(N, p); m = Math.min(m, (d - r) / YARN); } return m; };
const base = (n = 6, r = 4) => start(fromChart(n, Array(r).fill('k'.repeat(n)))), after = (w, s) => [...s].reduce((v, c) => done(v, c === '/' ? 'turn' : c), w);

test('no two strands touch in any fabric of the app', () => {
  for (const [k, v] of Object.entries(PATTERNS)) { if (!v.chart) continue; const R = link(fromChart(4, v.chart.slice(0, 4).concat(v.chart).slice(0, 4).map((l) => l.slice(2, 6)))), L = []; R.forEach((row, r) => r && row.forEach((l, j) => L.push({ r, j, p: spline(lying(row, j, r), 3) }))); let m = 9;
    for (const A of L) for (const B of L) if (B.r > A.r && B.r - A.r < 3 && Math.abs(A.j - B.j) < 2) for (let i = 1; i < A.p.length; i++) for (let q = 1; q < B.p.length; q++) m = Math.min(m, gap(A.p[i - 1], A.p[i], B.p[q - 1], B.p[q])); assert.ok(m > 2 * YARN, `${k} ${m}`); }
});
for (const [what, pre] of [['k', ''], ['k', 'k'], ['p', ''], ['p', 'p'], ['b', 'kk'], ['b', 'kkbk']]) test(`the yarn goes round the needles and round itself: ${what} after "${pre}"`, () => {
  const w = after(base(), pre); let tight = 0; for (let i = 0; i <= 40; i++) { const f = frame(w, what, i / 40), s = strands(f); assert.ok(wood(f) > .6, `needle ${i / 40}`); if (what === 'k') assert.ok(s > .35, `yarn ${i / 40}: ${s}`); else if (s < .2) tight++; } assert.ok(tight <= 2, `squeezed in ${tight} of 41`);
});
test('casting on, the first row, and changing between knit and purl keep clear of the needles', () => { for (const [w, m] of [[start(fromChart(1, [])), 'c'], [start(fromChart(4, [])), 'c'], [start(fromChart(5, [])), 'k'], [after(base(), 'p'), 'k'], [after(base(), 'k'), 'p']]) for (let i = 0; i <= 40; i++) assert.ok(wood(frame(w, m, i / 40)) > .6, `${m} ${i / 40}`); });
test('each stitch remembers which loop it was pulled through, and to which side', () => {
  for (const [what, s] of [['k', 1], ['p', -1]]) { const w = done(base(), what), l = w.now[0]; assert.equal(l.s, s); assert.deepEqual(l.on, [5]); }
});
test('the end of one stitch is the start of the next', () => { for (const [a, b] of ['kk', 'pp', 'cc']) { const w = a === 'c' ? start(fromChart(3, [])) : base(), e = frame(w, a, 1), n = frame(done(w, a), b, 0), P = n.lines.flatMap((l) => l.p); let far = 0; for (const l of e.lines) for (const p of l.p) if (p[0] < 1.7 && p[0] > -4) far = Math.max(far, Math.min(...P.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])))); assert.ok(far < .35, `${a}: ${far}`); } });
test('rows, turning and what the right side shows', () => {
  let w = start(fromChart(4, [])); assert.equal(isBack(w), false); w = after(w, 'kkkk'); assert.equal(left(w), 0); w = done(w, 'turn'); assert.equal(isBack(w), true); w = after(w, 'kkkk/'); assert.equal(w.rows[1].map((l) => l.s).join(), '1,1,1,1'); assert.equal(w.rows[2].map((l) => l.s).join(), '-1,-1,-1,-1', 'knit on the back is purl from the front');
  for (const [k, v] of Object.entries(PATTERNS)) { if (!v.chart) continue; w = start(fromChart(8, [])); for (let r = 1; r <= 8; r++) w = done(after(w, plan(v.chart, r)), 'turn'); assert.equal(w.rows.slice(1).map((r) => r.map((l) => (l.s > 0 ? 'k' : 'p')).join('')).join(), Array.from({ length: 8 }, (_, r) => v.chart[r % v.chart.length]).join(), k); }
  const t = turning(after(base(4, 2), 'kkkk'), .5); assert.ok(t.lines.length && Math.abs(t.spin - Math.PI / 2) < 1e-6);
});
test('binding off leaves one stitch and a chain', () => { const w = after(base(), 'kkbkbkb'); assert.deepEqual(w.now.map((l) => !!l.over), [true, true, true, false]); });
test('the slip knot is tied without going through itself', () => { let tight = 0; for (let i = 0; i <= 60; i++) { const s = strands({ lines: knotting(i / 60).lines }, -9); if (s < .2) tight++; } assert.ok(tight <= 3, tight); });
test('instructions in words', () => { assert.equal(words(plan(['kkppkkpp'], 1)), 'Purl 2, knit 2, and repeat'); assert.equal(words(plan(['kkkkkkkk'], 2)), 'Purl every stitch'); assert.equal(words(plan(['kkkkpppp'], 1)), 'Purl 4, knit 4'); assert.equal(words(plan(['kkkkkkkk', 'pppppppp'], 2)), 'Knit every stitch'); });
test('each mistake changes one place, and every one can be drawn', () => { for (const k of Object.keys(MISTAKES)) for (let q = 3; q < 6; q++) for (let m = 2; m < 6; m++) { const R = mistake(k, 8, 8, q, m); assert.equal(R.length, 9); assert.equal(R.at(-1).length, { over: 9, two: 7 }[k] || 8); const f = frame(start(R), null, 0); assert.ok(f.cells.some((c) => c.r === q && c.j === m) && f.lines.every((l) => l.p.every((p) => p.every(Number.isFinite))), k); } });
test('every lesson can be shown', () => { for (const l of LESSONS) for (const s of l.steps) { assert.ok(s.text.length < 230 && !/\bleft hand needle\b/.test(s.text)); if (l.work) frame(l.work(), l.what, .5); if (s.scene?.work && s.scene.what !== 'turn') frame(s.scene.work(), s.scene.what || null, .5); } });
test('the sum for a scarf', () => { assert.deepEqual(scarf({ width: 20, length: 120, stitches: 16, rows: 30 }), { cast: 32, rows: 360 }); assert.equal(scarf({ width: 18, length: 101, stitches: 17, rows: 31 }).rows % 2, 0); });
test('the stored set of files is complete and up to date', () => { for (const f of shell()) assert.ok(fs.existsSync(new URL(f, import.meta.url)), f); assert.equal(current(), version(), 'run node tools/version.mjs'); });
