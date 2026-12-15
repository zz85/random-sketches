// node tools/aimtry.mjs: each Aim swipe played on every ball that comes, and what came of it
import { Game } from '../game.js';
import { readAim } from '../swipeaim.js';
// [where across the marker ends, as an offset from the ball (number) or a place on the court ('@x'), swipe up px, secs]
const SW = {
  'kill straight': [0, -60, 0.04], 'drop straight': [0, -60, 0.25], 'drive straight': [0, -150, 0.1], 'drive cross': ['cross', -150, 0.1],
  'lob cross': ['cross', -300, 0.4], 'nick L kill': ['@0.3', -50, 0.04], 'nick R kill': ['@6.1', -50, 0.04], 'nick R drop': ['@6.1', -50, 0.3],
  'boast near': ['near', -100, 0.12], 'reverse boast': ['far', -100, 0.12], 'back wall': [0, 120, 0.15],
};
const across = (a, x0) => (typeof a === 'number' ? a : a === 'cross' ? (x0 < 3.2 ? 4.9 : 1.5) - x0 : a === 'near' ? (x0 < 3.2 ? -0.6 : 7) - x0 : a === 'far' ? (x0 < 3.2 ? 7 : -0.6) - x0 : +a.slice(1) - x0) / 12 * 800;
for (const [name, [dx, dy, secs]] of Object.entries(SW)) {
  const r = { n: 0, good: 0, ends: {}, nicks: 0, kinds: {} };
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const g = new Game({ bots: [false, true], seed, server: 1, level: 'medium', autoDive: false });
    let mine = false;
    for (let i = 0; i < 240 * 60 && g.phase !== 'over'; i++) {
      const p = g.players[0];
      if (g.phase === 'serve' && g.match.server === 0 && !p.queued) g.swing(0, { kind: 'serve-lob', pace: 0.5 });
      if (g.phase === 'rally' && g.rally.striker === 1 && p.plan && !p.queued && !p.asked) {
        p.asked = true;
        const s = readAim(across(dx, p.plan.c.x), dy, secs, 800, p.plan.c.x, g.o.tin);
        const it = { kind: s.kind, side: s.side, pace: s.pace, ...s.intent, untimed: true };
        r.kinds[s.kind] = (r.kinds[s.kind] || 0) + 1;
        if (g.preview(0, it, false).good) r.good++;
        r.n++; g.swing(0, it); mine = true;
      }
      if (g.rally.striker === 0) p.asked = false;
      g.step();
      for (const e of g.events) {
        if (e.type === 'hit' && e.player === 1) mine = false;
        if (e.type === 'call' && mine) { const k = e.nick ? 'nick' : e.winner === 0 ? 'won' : e.call; r.ends[k] = (r.ends[k] || 0) + 1; mine = false; }
      }
      g.events.length = 0;
    }
  }
  console.log(name.padEnd(15), JSON.stringify(r.kinds), `previews good ${r.good}/${r.n}`, JSON.stringify(r.ends));
}
