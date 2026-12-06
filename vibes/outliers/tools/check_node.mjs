// Runs every detector on every sample in Node, with the real models: DuckDB (@duckdb/node-api) for
// the SQL, ONNX Runtime (onnxruntime-node) for Chronos-Bolt with the safetensors as external data,
// mp.js for the matrix profile. Prints what each detector catches, to tune the default queries.
// Also checks the rolling forecast against tools/reference.json.
//   cd /tmp/deps && npm i @duckdb/node-api onnxruntime-node
//   NODE_DEPS=/tmp/deps WEIGHTS=/path/to/model.safetensors node tools/check_node.mjs [sample] [--sql id=file.sql]
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { SAMPLES, sampleCsv } from '../samples.js';
import { DETECTORS } from '../detectors.js';
import { rollingPlan, packBatch, unpackBatch, prepare, patchesFor, QUANTILES, HORIZON } from '../chronos.js';
import { matrixProfile, guessPeriod } from '../mp.js';
import { score } from '../score.js';
import { bandCsv, mpCsv, rcfCsv } from '../tables.js';
import { randomCutForest } from '../rcf.js';

const DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const req = createRequire(path.join(process.env.NODE_DEPS || '/tmp/outliers-node', 'x.js'));
const ort = req('onnxruntime-node');
const { DuckDBInstance } = req('@duckdb/node-api');

const weights = fs.readFileSync(process.env.WEIGHTS || '/tmp/outliers-node/model.safetensors');
const session = await ort.InferenceSession.create(fs.readFileSync(path.join(DIR, 'model/chronos-bolt-tiny.onnx')), { externalData: [{ path: 'model.safetensors', data: weights }] });
const run = async (b) => (await session.run({ patches: new ort.Tensor('float32', b.patches, [b.B, b.nPatches, 32]), attention_mask: new ort.Tensor('float32', b.mask, [b.B, b.nPatches]) })).quantiles.data;

// the reference: the official pipeline's forecasts, at the pipeline's own padding and at a longer one
const ref = JSON.parse(fs.readFileSync(path.join(DIR, 'tools/reference.json')));
let worst = 0;
for (const [name, c] of Object.entries(ref.cases)) {
  const ctx = c.context.map((v) => (v == null ? NaN : v));
  for (const np of [patchesFor(ctx.length), 128]) {
    const { patches, mask, loc, scale } = prepare(ctx, np);
    const q = await run({ patches, mask, B: 1, nPatches: np });
    let e = 0, m = 0;
    for (let k = 0; k < 9; k++) for (let h = 0; h < HORIZON; h++) { e = Math.max(e, Math.abs(q[k * HORIZON + h] * scale + loc - c.quantiles[k][h])); m = Math.max(m, Math.abs(c.quantiles[k][h])); }
    worst = Math.max(worst, e / m);
  }
}
console.log(`reference: worst relative error ${worst.toExponential(2)} (${Object.keys(ref.cases).length} cases, natural and 128-patch padding)`);

const only = process.argv[2] && !process.argv[2].startsWith('--') ? [process.argv[2]] : Object.keys(SAMPLES);
const over = {};
let bands = null;   // --band name: forecast tables from tools/compare_forecasters.py in place of this model's
for (let k = 2; k < process.argv.length; k++) {
  if (process.argv[k] === '--sql') { const [id, f] = process.argv[++k].split('='); over[id] = fs.readFileSync(f, 'utf8'); }
  if (process.argv[k] === '--band') bands = process.argv[++k];
}
const RCF = { shingle: +(process.env.SHINGLE || 16), trees: +(process.env.TREES || 50), treeSize: +(process.env.TREE_SIZE || 1024), seed: +(process.env.SEED || 1) };
for (const key of only) {
  const s = SAMPLES[key]();
  const db = await DuckDBInstance.create(':memory:');
  const con = await db.connect();
  const tmp = (n, t) => { const f = `/tmp/outliers-${key}-${n}.csv`; fs.writeFileSync(f, t); return f; };
  await con.run(`CREATE TABLE series AS SELECT (row_number() OVER (ORDER BY ts) - 1)::INTEGER AS i, ts, value FROM read_csv('${tmp('s', sampleCsv(s))}', columns = {'ts': 'TIMESTAMP', 'value': 'DOUBLE'}, header = true)`);
  // the values as the page has them: read back from the table, so the 4 decimals of the CSV count
  s.values = Float64Array.from((await (await con.runAndReadAll('SELECT value FROM series ORDER BY i')).getRowObjectsJS()).map((r) => (r.value == null ? NaN : r.value)));
  let t0 = performance.now();
  const plan = rollingPlan(s.values.length, { context: +(process.env.CTX || 512), horizon: +(process.env.H || 16) });
  const band = new Float32Array(s.values.length * 9).fill(NaN);
  const per = Math.floor(65536 / plan.nPatches);
  for (let a = 0; a < plan.windows.length; a += per) { const b = Math.min(plan.windows.length, a + per); const batch = packBatch(s.values, plan, a, b); unpackBatch(band, await run(batch), plan, a, batch); }
  const fms = performance.now() - t0;
  const bandFile = bands ? path.join(process.env.BANDS || '/tmp/bands', `${bands}_${key}.csv`) : tmp('f', bandCsv(band));
  await con.run(`CREATE TABLE forecast AS SELECT * FROM read_csv('${bandFile}', header = true)`);
  // the band's calibration and sharpness on the points with no anomaly put in: an 80% band should
  // hold about 80% of them, and the narrower the better; the pinball loss scores all 9 quantiles
  const normal = s.events.map((e) => `(i >= ${e.start} AND i < ${e.end})`).join(' OR ') || 'false';
  const cal = (await (await con.runAndReadAll(`SELECT avg(CASE WHEN value BETWEEN q10 AND q90 THEN 1 ELSE 0 END) AS cover, median(q90 - q10) / (SELECT stddev(value) FROM series) AS width,
      avg(${[10, 20, 30, 40, 50, 60, 70, 80, 90].map((q) => `2 * (CASE WHEN value < q${q} THEN 1 - ${q / 100} ELSE ${q / 100} END) * abs(value - q${q})`).join(' + ')}) / 9 / (SELECT stddev(value) FROM series) AS pinball
      FROM series JOIN forecast USING (i) WHERE value IS NOT NULL AND NOT isnan(value) AND NOT (${normal})`)).getRowObjectsJS())[0];
  const m = guessPeriod(s.values) || 32;
  const sh = RCF.shingle;
  t0 = performance.now();
  const rs = randomCutForest(s.values, { ...RCF, shingle: sh });
  const rms = performance.now() - t0;
  await con.run(`CREATE TABLE rcf AS SELECT * FROM read_csv('${tmp('r', rcfCsv(rs, sh))}', header = true)`);
  t0 = performance.now();
  const mp = matrixProfile(s.values, m);
  const mms = performance.now() - t0;
  await con.run(`CREATE TABLE mp AS SELECT * FROM read_csv('${tmp('m', mpCsv(mp.dist, m))}', header = true)`);
  console.log(`\n${s.name}: ${s.values.length} points, forecast ${plan.windows.length} windows in ${fms.toFixed(0)} ms, matrix profile m=${m} in ${mms.toFixed(0)} ms, forest shingle ${sh} in ${rms.toFixed(0)} ms`);
  console.log(`  forecast band${bands ? ' (' + bands + ')' : ''}: 10-90% holds ${(100 * cal.cover).toFixed(1)}% of normal points, median width ${cal.width.toFixed(3)} sd, pinball ${cal.pinball.toFixed(4)} sd`);
  for (const d of DETECTORS) {
    t0 = performance.now();
    const rows = (await (await con.runAndReadAll(over[d.id] || d.sql)).getRowObjectsJS()).map((r) => ({ i: Number(r.i), len: r.len == null ? 1 : Number(r.len) }));
    const sc = score(rows, s.events);
    console.log(`  ${d.name.padEnd(26)} ${String(rows.length).padStart(5)} flags ${String(sc.detections).padStart(4)} detections  caught ${sc.hits}/${s.events.length} [${s.events.map((e, k) => (sc.caught[k] ? '+' : '-') + e.kind).join(', ')}]  false ${sc.falseAlarms}  ${(performance.now() - t0).toFixed(0)} ms`);
  }
}
