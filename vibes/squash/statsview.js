// The stats page's drawings, on 2D canvases in metres: the front wall with every contact, the floor with where a
// player spent the rallies, and the floor with where they stood when rallies ended and where the ball died.
import { W, L, SHORT, BOX, LINE, FRONT_OUT, SERVICE } from './court.js';
import { NX, NY, CELL } from './stats.js';

const RED = '#c5262c';
// size a canvas to its width on the page for a drawing wm x hm metres; returns a context scaled to metres
function fit(cv, wm, hm) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), cw = cv.clientWidth || 300;
  cv.style.height = `${Math.round(cw * hm / wm)}px`; cv.width = Math.round(cw * dpr); cv.height = Math.round(cw * dpr * hm / wm);
  const g = cv.getContext('2d'); g.setTransform(cv.width / wm, 0, 0, cv.height / hm, 0, 0); g.lineCap = 'round';
  return g;
}
const dot = (g, x, y, r, fill, stroke, lw = 0.03) => { g.beginPath(); g.arc(x, y, r, 0, 7); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); } };
const cross = (g, x, y, r, col, lw = 0.05) => { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(x - r, y - r); g.lineTo(x + r, y + r); g.moveTo(x + r, y - r); g.lineTo(x - r, y + r); g.stroke(); };

// the front wall, 6.4 m wide, drawn to just above the out line. cols: a colour for each player
export function drawWall(cv, rec, tin, cols) {
  const H = FRONT_OUT + 0.25, g = fit(cv, W, H), Y = (z) => H - z;
  g.fillStyle = '#dcd9d1'; g.fillRect(0, 0, W, H); g.fillStyle = '#f0eee8'; g.fillRect(0, Y(FRONT_OUT), W, FRONT_OUT);
  g.fillStyle = '#b9bcc0'; g.fillRect(0, Y(tin), W, tin);
  g.fillStyle = RED; for (const z of [FRONT_OUT + LINE, SERVICE + LINE, tin]) g.fillRect(0, Y(z), W, LINE);
  for (const q of rec.wall) {
    if (q.bad) cross(g, q.x, Y(q.z), 0.07, cols[q.p]); else dot(g, q.x, Y(q.z), q.serve ? 0.05 : 0.065, q.serve ? null : cols[q.p], q.serve ? cols[q.p] : 'rgba(0,0,0,0.35)', q.serve ? 0.03 : 0.012);
  }
}
// the floor, front wall at the top
function floor(g) {
  g.fillStyle = '#e2c492'; g.fillRect(0, 0, W, L);
  g.fillStyle = RED; g.fillRect(0, SHORT - LINE, W, LINE); g.fillRect(W / 2 - LINE / 2, SHORT, LINE, L - SHORT);
  for (const x of [BOX, W - BOX - LINE]) g.fillRect(x, SHORT, LINE, BOX + LINE);
  g.fillRect(0, SHORT + BOX, BOX + LINE, LINE); g.fillRect(W - BOX - LINE, SHORT + BOX, BOX + LINE, LINE);
  g.fillStyle = '#8a8d92'; g.fillRect(0, 0, W, 0.06);
}
// where player `id` was during rallies: the darker the cell, the longer
export function drawCoverage(cv, rec, id, col) {
  const g = fit(cv, W, L), h = rec.heat[id]; let max = 0;
  for (const v of h) max = Math.max(max, v);
  floor(g); g.fillStyle = col;
  if (max > 0) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const v = h[j * NX + i]; if (v > 0) { g.globalAlpha = 0.12 + 0.83 * Math.pow(v / max, 0.55); g.fillRect(i * CELL, j * CELL, CELL, Math.min(CELL, L - j * CELL)); } }
  g.globalAlpha = 1;
}
// What a floor of lost rallies draws, by key: the loser (l) and the winner (w) at the strike (s), the first
// bounce (b) and the second (e), where the winning ball was struck (bs), the ball's two bounces, and the gap the loser left. PRESETS name some sets.
export const SHOW = [['ls', 'Loser at strike'], ['lb', 'Loser at 1st bounce'], ['le', 'Loser at 2nd bounce'], ['ws', 'Winner at strike'], ['wb', 'Winner at 1st bounce'], ['we', 'Winner at 2nd bounce'], ['bs', 'Ball at strike'], ['ball', 'Ball bounces'], ['gap', 'Gap left']];
export const PRESETS = {
  all: { label: 'Everything', show: SHOW.map(([k]) => k) },
  strike: { label: 'Strike and bounces', show: ['ls', 'lb', 'le', 'ws', 'bs', 'ball', 'gap'] },
  bounce: { label: 'Bounce and end', show: ['lb', 'le', 'ball', 'gap'] },
  end: { label: 'End only', show: ['le', 'ball'] },
};
// Rallies player `id` lost. For one lost to a second bounce, up to three moments of each player: the loser as
// filled dots, the winner as rings, small to large for the strike, the first bounce and the second, each joined
// by its run; the ball's first bounce (a ring) and second (a cross), and a line for the gap the loser left. `show`
// picks which (see SHOW). A rally lost to the tin or out is a white dot where it was played from; a referee's
// decision is a square. `pick` draws one rally alone. Returns the rallies drawn from.
export function drawEnds(cv, rec, id, col, pick = -1, show = PRESETS.strike.show, other = '#555', ball = '#15171a') {
  const g = fit(cv, W, L), list = rec.ends.filter((e) => e.winner === 1 - id), on = new Set(show);
  floor(g);
  // one player's moments: dots (or rings) small to large, joined by their run
  const moments = (pts, c, ring) => {
    const shown = pts.filter((q) => q.p && on.has(q.k));
    if (shown.length > 1) { g.strokeStyle = c; g.lineWidth = ring ? 0.03 : 0.05; g.globalAlpha = 0.75; if (ring) g.setLineDash([0.1, 0.07]); g.beginPath(); shown.forEach((q, n) => (n ? g.lineTo(q.p[0], q.p[1]) : g.moveTo(q.p[0], q.p[1]))); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; }
    for (const q of shown) ring ? dot(g, q.p[0], q.p[1], q.r, 'rgba(255,255,255,0.85)', c, 0.04) : dot(g, q.p[0], q.p[1], q.r, c, 'rgba(0,0,0,0.4)', q.r > 0.1 ? 0.02 : 0.015);
  };
  list.forEach((e, k) => {
    if (pick >= 0 && k !== pick) return;
    const [x, y] = e.pos[id];
    if (e.call === 'Not up' && e.at && e.at.s !== 'player') {
      const at = (o, i) => (o && o.pos ? o.pos[i] : null);
      if (on.has('gap')) { g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 0.025; g.beginPath(); g.moveTo(x, y); g.lineTo(e.at.x, e.at.y); g.stroke(); }
      if (on.has('ball') && e.first) { g.strokeStyle = ball; g.lineWidth = 0.02; g.setLineDash([0.08, 0.08]); g.beginPath(); g.moveTo(e.first.x, e.first.y); g.lineTo(e.at.x, e.at.y); g.stroke(); g.setLineDash([]); dot(g, e.first.x, e.first.y, 0.075, null, ball, 0.035); }
      if (on.has('bs') && e.last) {      // where the winning ball was struck: a small solid ball, dashed on to its first bounce
        const to = e.first || e.at; g.strokeStyle = ball; g.lineWidth = 0.02; g.setLineDash([0.04, 0.08]); g.beginPath(); g.moveTo(e.last.x, e.last.y); g.lineTo(to.x, to.y); g.stroke(); g.setLineDash([]);
        dot(g, e.last.x, e.last.y, 0.055, ball, '#fff', 0.02);
      }
      moments([{ k: 'ws', p: at(e.last, 1 - id), r: 0.06 }, { k: 'wb', p: at(e.first, 1 - id), r: 0.085 }, { k: 'we', p: e.pos[1 - id], r: 0.11 }], other, true);
      moments([{ k: 'ls', p: at(e.last, id), r: 0.06 }, { k: 'lb', p: at(e.first, id), r: 0.09 }, { k: 'le', p: [x, y], r: 0.13 }], col, false);
      if (on.has('ball')) cross(g, e.at.x, e.at.y, 0.1, ball);
    } else if (e.rule) { g.strokeStyle = col; g.lineWidth = 0.05; g.strokeRect(x - 0.12, y - 0.12, 0.24, 0.24); } else if (e.last && e.last.player === id) dot(g, e.last.x, e.last.y, 0.11, '#fff', col, 0.05);
  });
  return list;
}
