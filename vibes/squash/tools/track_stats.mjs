// Movement measured from match video, to set the simulation against: node tools/track_stats.mjs <dir> [label] ...
// Each <dir> holds the match.json that ../squash-court/tools/match.mjs writes for a video (its court tracker
// places both players on the floor about five times a second):
//   node ../squash-court/tools/squashai_fetch.mjs            the SquashAI dataset's eight PSA clips (kept out of the repo)
//   node ../squash-court/tools/match.mjs <video> <dir> [--from s --to s]
// Prints, per player: speed of the body's centre over 0.6 s (median, 90th and 99th percentile, top), and the
// share of time within 1 m of the T. tools/sim.mjs prints the same for the simulation.
import fs from 'fs';
const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN; };
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i += 2) {
  const dir = args[i], label = args[i + 1] || dir;
  if (!fs.existsSync(`${dir}/match.json`)) { console.log(label, ': no match.json'); continue; }
  const m = JSON.parse(fs.readFileSync(`${dir}/match.json`, 'utf8'));
  console.log(`${label}: court in view ${m.courtSeconds.toFixed(0)} s`);
  for (const p of m.players) {
    const v = p.speed.map((s) => s[1]).filter((x) => x != null);
    // accelerations from consecutive speed samples no more than 0.5 s apart
    const acc = []; for (let i = 1; i < p.speed.length; i++) { const [t0, v0] = p.speed[i - 1], [t1, v1] = p.speed[i]; if (v0 != null && v1 != null && t1 - t0 > 0.05 && t1 - t0 < 0.5) acc.push((v1 - v0) / (t1 - t0)); }
    const tc = p.tControl || {};
    console.log(`  P${p.id} rgb(${p.colour}) seen ${p.seconds.toFixed(0)} s, ${p.distance.toFixed(0)} m (${(p.distance / p.seconds).toFixed(2)} m/s mean); speed n=${v.length} median ${pct(v, 0.5).toFixed(2)} p90 ${pct(v, 0.9).toFixed(2)} p99 ${pct(v, 0.99).toFixed(2)} top ${p.topSpeed.toFixed(2)}; accel p90 ${pct(acc.filter((a) => a > 0), 0.9).toFixed(1)} p99 ${pct(acc.filter((a) => a > 0), 0.99).toFixed(1)} decel p90 ${pct(acc.filter((a) => a < 0).map((a) => -a), 0.9).toFixed(1)}; within 1 m of T ${(100 * (tc.zoneShare ?? NaN)).toFixed(0)} %, mean ${tc.meanDistance?.toFixed(2)} m from T`);
  }
  const c = m.coach?.players; if (c) for (const id of Object.keys(c)) console.log(`  P${id} at opponent's hit: n=${c[id].tAtOppHit?.n} on T ${c[id].tAtOppHit?.onT} median ${c[id].tAtOppHit?.medianDistance} m from T`);
}
