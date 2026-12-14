// Bot against bot, headless: node tools/sim.mjs [levels] [matches] [seed]   e.g.  node tools/sim.mjs medium,hard 5
// `human` as the first level plays through swing() the way a person would who times every ball: lengths to the
// open side, a drop when the ball is short.   node tools/sim.mjs human,hard 5
import { Game } from '../game.js';
const lv = (process.argv[2] || 'medium,medium').split(','), N = +(process.argv[3] || 3), seed = +(process.argv[4] || 100);
const tot = { rallies: 0, shots: 0, calls: {}, names: {}, wins: [0, 0], time: 0, cpu: 0, maxStep: 0 };
for (let m = 0; m < N; m++) {
  const human = lv[0] === 'human';
  const g = new Game({ bots: [!human, true], levels: lv, level: lv[1], bestOf: 3, seed: seed + m });
  const t0 = performance.now();
  for (let steps = 0; g.phase !== 'over' && steps < 240 * 60 * 60; steps++) {
    if (human) {
      const p = g.players[0];
      if (g.phase === 'serve' && g.match.server === 0 && !p.queued) g.swing(0, { kind: 'serve-lob', pace: 0.5 });
      if (g.phase === 'rally' && g.rally.striker === 1 && p.plan && !p.queued && g.t > p.plan.t - (+process.env.EARLY || 0.1)) g.swing(0, p.plan.c.y < 4 ? { kind: 'drop', side: 'S', pace: 0.3 } : { kind: 'drive', side: g.players[1].x > 3.2 ? 'L' : 'R', pace: 0.7 });
    }
    const s0 = performance.now(); g.step(); tot.maxStep = Math.max(tot.maxStep, performance.now() - s0);
    for (const e of g.events) {
      if (e.type === 'call') { tot.rallies++; tot.shots += e.shots; const k = `${e.call}${e.nick ? ' (nick)' : ''} @${e.at ? e.at.s : ''}`; tot.calls[k] = (tot.calls[k] || 0) + 1; }
      if (e.type === 'hit') tot.names[e.name] = (tot.names[e.name] || 0) + 1;
    }
    g.events.length = 0;
  }
  tot.cpu += performance.now() - t0; tot.time += g.t; tot.wins[g.match.winner]++;
  console.log(`match ${m}: ${g.match.history.map((h) => h.join('-')).join(' ')}  winner ${g.match.winner}  ${(g.t / 60).toFixed(1)} min  legs ${g.players.map((p) => p.legs.toFixed(2))}  ran ${g.players.map((p) => p.run.toFixed(0) + ' m')}  top ${g.stats.top.toFixed(0)} km/h`);
}
console.log(`${lv.join(' v ')}: wins ${tot.wins}, ${tot.rallies} rallies, ${(tot.shots / tot.rallies).toFixed(1)} shots and ${(tot.time / tot.rallies).toFixed(1)} s a rally, cpu ${tot.cpu.toFixed(0)} ms, slowest step ${tot.maxStep.toFixed(1)} ms`);
console.log(tot.calls); console.log(Object.fromEntries(Object.entries(tot.names).sort((a, b) => b[1] - a[1])));
