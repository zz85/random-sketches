// Every profile against every other, headless, one process a pairing: node tools/league.mjs [games each] [ids]
//   node tools/league.mjs 6                       the eight professionals, six games a pairing
//   node tools/league.mjs 4 club,county,pro,farag
// Prints games won by the row player against the column player, each player's share of games won, the mean
// shots a rally, and the share of rallies that ended in a let, a stroke or a no let.
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import os from 'os';
import { Game } from '../game.js';
import { OPPONENTS, PLAYERS } from '../players.js';

if (process.argv[2] === '--pair') {
  const [a, b] = process.argv[3].split(','), n = +process.argv[4], out = { a, b, wins: [0, 0], rallies: 0, shots: 0, calls: 0, secs: 0 };
  for (let m = 0; m < n; m++) {
    const g = new Game({ bots: [true, true], players: [a, b], bestOf: 1, seed: 1000 + m * 7 + a.length * 31 + b.length });
    for (let i = 0; g.phase !== 'over' && i < 240 * 60 * 45; i++) { g.step(); for (const e of g.events) if (e.type === 'call') { out.rallies++; out.shots += e.shots; if (e.rule && e.rule[0] === '8') out.calls++; } g.events.length = 0; }
    if (g.match.winner != null) out.wins[g.match.winner]++;
    out.secs += g.t;
  }
  console.log(JSON.stringify(out));
} else {
  const n = +(process.argv[2] || 4), ids = process.argv[3] ? process.argv[3].split(',') : OPPONENTS.filter((id) => PLAYERS[id].nick);
  const pairs = []; for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) pairs.push([ids[i], ids[j]]);
  const run = ([a, b]) => new Promise((ok) => { let s = ''; const p = spawn(process.execPath, [fileURLToPath(import.meta.url), '--pair', `${a},${b}`, String(n)]); p.stdout.on('data', (d) => (s += d)); p.on('exit', () => ok(JSON.parse(s))); });
  const res = []; let k = 0;
  await Promise.all(Array.from({ length: Math.min(pairs.length, Math.max(2, os.cpus().length - 4)) }, async () => { while (k < pairs.length) res.push(await run(pairs[k++])); }));
  const W = Object.fromEntries(ids.map((id) => [id, { won: 0, played: 0, shots: 0, rallies: 0, calls: 0, v: {} }]));
  for (const r of res) for (const [me, you, w] of [[r.a, r.b, r.wins[0]], [r.b, r.a, r.wins[1]]]) { const o = W[me]; o.won += w; o.played += r.wins[0] + r.wins[1]; o.shots += r.shots; o.rallies += r.rallies; o.calls += r.calls; o.v[you] = w; }
  const pad = (s, w) => String(s).padStart(w);
  console.log(`${''.padEnd(10)}${ids.map((id) => pad(id.slice(0, 6), 7)).join('')}   won   shots  lets+strokes`);
  for (const id of ids) { const o = W[id]; console.log(`${id.padEnd(10)}${ids.map((x) => pad(x === id ? '-' : o.v[x], 7)).join('')}  ${pad(Math.round(100 * o.won / o.played) + '%', 4)}  ${pad((o.shots / o.rallies).toFixed(1), 6)}  ${pad(Math.round(100 * o.calls / o.rallies) + '%', 6)}`); }
}
