// Computers against each other, headless: node tools/sim.mjs [players] [matches] [seed]
//   node tools/sim.mjs farag,coll 5        any two profiles from players.js (easy / medium / hard still work)
//   node tools/sim.mjs human,pro 5         `human` plays through swing() as a person would who times every ball:
//                                          lengths to the open side, a drop when the ball is short (EARLY=0.4: swings too soon)
// Prints the scores, how rallies end (lets and strokes among them), the strokes played, and how the players
// moved: speed of the body's centre averaged over 0.6 s, and time near the T, as tools/track_stats.mjs
// measures them from video.
import { Game, DT } from '../game.js';
import { T } from '../court.js';
const lv = (process.argv[2] || 'medium,medium').split(','), N = +(process.argv[3] || 3), seed = +(process.argv[4] || 100);
const tot = { rallies: 0, shots: 0, calls: {}, rules: {}, names: {}, wins: [0, 0], time: 0, cpu: 0, maxStep: 0 };
const move = [0, 1].map(() => ({ v: [], near: 0, n: 0, dT: 0, back: 0, dist: 0 }));
const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN; };
for (let m = 0; m < N; m++) {
  const human = lv[0] === 'human';
  const g = new Game({ bots: [!human, true], levels: lv, level: lv[1], bestOf: 3, seed: seed + m });
  const t0 = performance.now(), hist = [[], []];
  for (let steps = 0; g.phase !== 'over' && steps < 240 * 60 * 60; steps++) {
    if (human) {
      const p = g.players[0];
      if (g.phase === 'serve' && g.match.server === 0 && !p.queued) g.swing(0, { kind: 'serve-lob', pace: 0.5 });
      if (g.phase === 'rally' && g.rally.striker === 1 && p.plan && !p.queued && g.t > p.plan.t - (+process.env.EARLY || 0.1)) g.swing(0, p.plan.c.y < 4 ? { kind: 'drop', side: 'S', pace: 0.3 } : { kind: 'drive', side: g.players[1].x > 3.2 ? 'L' : 'R', pace: 0.7 });
    }
    const s0 = performance.now(); g.step(); tot.maxStep = Math.max(tot.maxStep, performance.now() - s0);
    if (g.phase === 'rally' && steps % 24 === 0) g.players.forEach((p, i) => {      // ten samples a second, in rallies
      const h = hist[i], M = move[i]; h.push([p.x, p.y]); if (h.length > 7) h.shift();
      if (h.length === 7) M.v.push(Math.hypot(h[6][0] - h[0][0], h[6][1] - h[0][1]) / 0.6);
      const d = Math.hypot(p.x - T.x, p.y - T.y); M.n++; M.dT += d; if (d < 1) M.near++;
      const sp = Math.hypot(p.vx, p.vy); M.dist += sp * 0.1; if (p.vy > 0.3 * sp) M.back += sp * 0.1;
    }); else if (g.phase !== 'rally') hist[0].length = hist[1].length = 0;
    for (const e of g.events) {
      if (e.type === 'call') { tot.rallies++; tot.shots += e.shots; const k = `${e.call}${e.nick ? ' (nick)' : ''}${e.rule ? '' : ' @' + (e.at ? e.at.s : '')}`; tot.calls[k] = (tot.calls[k] || 0) + 1; if (e.rule) tot.rules[`${e.rule} ${e.call}: ${e.why}`] = (tot.rules[`${e.rule} ${e.call}: ${e.why}`] || 0) + 1; }
      if (e.type === 'hit') tot.names[e.name] = (tot.names[e.name] || 0) + 1;
    }
    g.events.length = 0;
  }
  tot.cpu += performance.now() - t0; tot.time += g.t; tot.wins[g.match.winner]++;
  console.log(`match ${m}: ${g.match.history.map((h) => h.join('-')).join(' ')}  winner ${g.match.winner}  ${(g.t / 60).toFixed(1)} min  legs ${g.players.map((p) => p.legs.toFixed(2))}  ran ${g.players.map((p) => p.run.toFixed(0) + ' m')}  top ${g.stats.top.toFixed(0)} km/h  lets ${g.stats.lets} strokes ${g.stats.strokes} no lets ${g.stats.noLets}`);
}
console.log(`${lv.join(' v ')}: wins ${tot.wins}, ${tot.rallies} rallies, ${(tot.shots / tot.rallies).toFixed(1)} shots and ${(tot.time / tot.rallies).toFixed(1)} s a rally, cpu ${tot.cpu.toFixed(0)} ms, slowest step ${tot.maxStep.toFixed(1)} ms`);
move.forEach((M, i) => console.log(`  ${lv[i]}: speed median ${pct(M.v, 0.5).toFixed(2)} p90 ${pct(M.v, 0.9).toFixed(2)} p99 ${pct(M.v, 0.99).toFixed(2)} m/s; within 1 m of the T ${(100 * M.near / M.n).toFixed(0)} %, mean ${(M.dT / M.n).toFixed(2)} m from it; ${(100 * M.back / M.dist).toFixed(0)} % of the distance going backwards`));
console.log(tot.calls); if (Object.keys(tot.rules).length) console.log(tot.rules);
if (process.env.STROKES) console.log(Object.fromEntries(Object.entries(tot.names).sort((a, b) => b[1] - a[1])));
