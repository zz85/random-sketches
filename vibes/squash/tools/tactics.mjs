// How the computer places the ball and how often it volleys: node tools/tactics.mjs [players] [matches] [seed]
//   node tools/tactics.mjs pro,pro 4
// For each player: the share of rally shots volleyed (of those where a volley was on: the ball reached the
// player's reach before its first bounce), and with the opponent off centre at the strike (more than 0.8 m to a
// side, or behind 7.6 m / in front of 4.8 m), the share sent to the other half (side) or the other end (length),
// and how far the opponent had to run to the ball.
import { Game } from '../game.js';
import { W } from '../court.js';
const lv = (process.argv[2] || 'pro,pro').split(','), N = +(process.argv[3] || 3), seed = +(process.argv[4] || 100);
const S = [0, 1].map(() => ({ shots: 0, volleys: 0, wide: 0, away: 0, deep: 0, short: 0, front: 0, long: 0, ran: [], hits: 0 }));
for (let m = 0; m < N; m++) {
  const g = new Game({ bots: [true, true], levels: lv, bestOf: 3, seed: seed + m });
  let open = null;           // the last stroke: who, where the opponent stood, where it should land
  for (let i = 0; g.phase !== 'over' && i < 240 * 3600; i++) {
    g.step();
    for (const e of g.events) {
      if (e.type !== 'hit') continue;
      if (open && e.player !== open.p && !e.serve) S[open.p].ran.push(Math.hypot(e.x - open.o.x, e.y - open.o.y));
      open = null;
      if (e.serve) continue;
      const s = S[e.player], o = g.players[1 - e.player];
      s.shots++; if (/volley/i.test(e.name)) s.volleys++;
      const land = e.target;
      if (!land) continue;
      const dx = o.x - W / 2;
      if (Math.abs(dx) > 0.8) { s.wide++; if (Math.sign(land.x - W / 2) === -Math.sign(dx)) s.away++; }
      if (o.y > 7.6) { s.deep++; if (land.y < 5) s.short++; }
      if (o.y < 4.8) { s.front++; if (land.y > 6.5) s.long++; }
      open = { p: e.player, o: { x: o.x, y: o.y } };
    }
    g.events.length = 0;
  }
}
const pc = (a, b) => (b ? `${Math.round(100 * a / b)} %` : '-'), med = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1].toFixed(2) : '-'; };
S.forEach((s, i) => console.log(`${lv[i].padEnd(10)} shots ${s.shots}  volleyed ${pc(s.volleys, s.shots)}  opp wide: to the other half ${pc(s.away, s.wide)} (${s.wide})  opp deep: short ${pc(s.short, s.deep)} (${s.deep})  opp in front: long ${pc(s.long, s.front)} (${s.front})  opp ran median ${med(s.ran)} m`));
