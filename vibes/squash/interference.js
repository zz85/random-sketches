// Interference (World Squash Rules of Singles Squash 2025, Rules 8 and 9). After a reasonable follow-through
// a player must make every effort to clear, so that the opponent has access to the ball, the space for a
// reasonable swing, and the freedom to strike the ball to any part of the front wall (8.1). This file holds the
// geometry of those three things as seen from above, and the Referee's decision once a let is asked for.
// Fair view (8.7), further attempts (8.12) and turning (8.13) are not modelled.
import { W, BALL_R } from './court.js';
import { stepBall } from './physics.js';
import { DT, launch } from './shots.js';

export const BODY = 0.28;        // a player seen from above: a circle of this radius (m)
export const CORRIDOR = 0.8;     // the direct line to the ball is kept clear this far to each side of it
export const HEAD = 1.85;        // a ball above this passes over a player

// distance from point (px, py) to the segment a-b
export function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
// least distance between segments a-b and c-d (sampled: exact enough for bodies half a metre wide)
export function segSegDist(ax, ay, bx, by, cx, cy, dx, dy) {
  let m = Infinity;
  for (let i = 0; i <= 8; i++) { const t = i / 8; m = Math.min(m, segDist(ax + (bx - ax) * t, ay + (by - ay) * t, cx, cy, dx, dy), segDist(cx + (dx - cx) * t, cy + (dy - cy) * t, ax, ay, bx, by)); }
  return m;
}

// 8.1.4: is a player at n inside the fan of straight lines from a ball at c to the front wall? `margin` is how
// much room is wanted round them; the outer 15 cm of the front wall are not a target anyone is owed.
export function inFan(n, c, margin = BODY + 0.04) {
  if (n.y >= c.y) return Math.hypot(n.x - c.x, n.y - c.y) < margin;
  const f = (c.y - n.y) / c.y;
  return n.x > c.x + (0.15 - c.x) * f - margin && n.x < c.x + (W - 0.15 - c.x) * f + margin;
}

// 8.1.3: the space for a reasonable swing. The racket travels along the wall through the ball, back about a
// metre and through about a metre, and the striker stands beside it. Returns 0 clear, 1 affected (the swing
// could be made but not freely), 2 prevented.
export function swingSpace(n, c, s) {
  if (segDist(n.x, n.y, c.x, c.y - 0.8, c.x, c.y + 0.8) < BODY + 0.2) return 2;
  // a body beside the striker matters on the ball's side of them, where the racket goes
  const body = Math.hypot(n.x - s.x, n.y - s.y), reach = Math.hypot(c.x - s.x, c.y - s.y) || 1;
  const toBall = ((n.x - s.x) * (c.x - s.x) + (n.y - s.y) * (c.y - s.y)) / reach;
  if (toBall > 0.1 && body < 2 * BODY + 0.02) return 2;
  return segDist(n.x, n.y, c.x, c.y - 1.1, c.x, c.y + 1.1) < BODY + 0.32 || (toBall > 0.1 && body < 2 * BODY + 0.14) ? 1 : 0;
}

// 8.1.2: access. A striker at s on the way to stand at `to` is held up by a player at n who is ahead on that
// line and close. `from` is where the striker set off: a player met off the line from there to the ball was
// found by taking another path to it (8.8.2).
export function access(s, to, n, from) {
  const dx = to.x - s.x, dy = to.y - s.y, d = Math.hypot(dx, dy);
  if (d < 0.45) return { blocked: false };
  const ax = (n.x - s.x) * dx / d + (n.y - s.y) * dy / d, off = Math.abs((n.x - s.x) * dy / d - (n.y - s.y) * dx / d);
  const blocked = ax > 0.15 && ax < Math.min(d + BODY, 1.05) && off < 2 * BODY + 0.08;
  return { blocked, ownPath: blocked && !!from && segDist(n.x, n.y, from.x, from.y, to.x, to.y) > CORRIDOR + 0.35 };
}

// 8.11: would a ball launched from c by `sol` reach a player at n before it reaches the front wall? Returns
// null, 'direct' (on its way straight to the front wall), or 'side' (by way of a side wall, before or after).
const _b = {}, _ev = [];
export function flightHits(c, sol, n, via = false) {
  launch(c, sol.a, sol.b, sol.speed, sol.cut, _b);
  let walls = 0;
  for (let i = 0; i < 480; i++) {
    _ev.length = 0; stepBall(_b, DT, _ev);
    for (const e of _ev) { if (e.s === 'front' || e.s === 'floor') return null; walls++; }
    if (_b.z < HEAD && Math.hypot(_b.x - n.x, _b.y - n.y) < BODY + BALL_R + 0.03) return walls || via ? 'side' : 'direct';
  }
  return null;
}

// The Referee's decision on a request for a let. `f` holds what was seen:
//   kind          'access' | 'swing' | 'front'
//   interference  was the opponent in the way at all
//   good          could the striker have made a good return
//   effort        was the opponent making every effort to clear
//   minimal       (access) could the striker still see and get to the ball
//   ownPath       (access) did the striker take a path that caused it
//   prevented     (swing) was the swing prevented, not just affected
//   wouldHit      (front) null | 'direct' | 'side': would the ball have hit the opponent
// Returns { call: 'No let' | 'Let' | 'Stroke', rule, why }.
export function decide(f) {
  const no = (rule, why) => ({ call: 'No let', rule, why }), let_ = (rule, why) => ({ call: 'Let', rule, why }), stroke = (rule, why) => ({ call: 'Stroke', rule, why });
  if (!f.interference) return no('8.6.1', 'there was no interference');
  if (!f.good) return no('8.6.2', 'the ball could not have been returned');
  if (f.kind === 'access') {
    if (f.ownPath) return no('8.8.2', 'the direct line to the ball was clear');
    if (f.minimal) return no('8.6.4', 'the interference was minimal');
  }
  if (f.kind === 'swing' && f.prevented) return stroke('8.9.2', 'the swing was prevented');
  if (f.kind === 'front' && f.wouldHit === 'direct') return stroke('8.11.1', 'the ball would have hit the opponent on its way to the front wall');
  if (f.kind === 'front' && f.wouldHit === 'side') return let_('8.11.2', 'the ball would have hit the opponent by way of a side wall');
  if (!f.effort) return stroke('8.6.5', 'the opponent was not making every effort to clear');
  return let_(f.kind === 'swing' ? '8.9.1' : '8.6.6', f.kind === 'swing' ? 'the swing was affected' : f.kind === 'front' ? 'the front wall was not all open' : 'the way to the ball was not clear');
}

// Rule 9: the ball has hit a player. `f` holds:
//   front    had the ball reached the front wall (9.2) or was it on its way there (9.1)
//   own      was the player hit the one who struck it
//   good     (9.1) was the return going to be good
//   direct   (9.1) was it going straight to the front wall
// Returns { call, winner: 'striker' | 'other' | null (a let), rule, why }; the striker is whoever hit the ball last.
export function ballHit(f) {
  if (!f.front) {
    if (!f.good) return { call: 'Down', winner: 'other', rule: '9.1.1', why: 'the ball hit the opponent, and was not going up' };
    if (f.direct) return { call: 'Stroke', winner: 'striker', rule: '9.1.2', why: 'the ball hit the opponent on its way to the front wall' };
    return { call: 'Let', winner: null, rule: '9.1.3', why: 'the ball hit the opponent on its way to a side wall' };
  }
  if (f.own) return { call: 'Hit by the ball', winner: 'other', rule: '9.2.1', why: 'the ball came back on to the player who struck it' };
  return { call: 'Hit by the ball', winner: 'striker', rule: '9.2.3', why: 'the ball hit the player due to play it' };
}
