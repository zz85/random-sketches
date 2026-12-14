// Reading the ball and choosing shots. The same prediction serves the computer, the player's own feet
// (auto-run) and the markers on the floor: fly the ball ahead through the real physics and rules, then look
// for the best moment on that flight that the legs can reach.
import { W, L, T } from './court.js';
import { stepBall, copyBall } from './physics.js';
import { Rally } from './rules.js';
import { DT, solveShot, stroke, launch } from './shots.js';

// The flight from now until the rally would end if nobody touched the ball.
// samples: { t (seconds from now), x, y, z, vx, vy, vz, front, floor }; bounces: floor contacts { t, x, y }.
export function predict(ball, rally, maxT = 6) {
  const b = copyBall(ball), r = rally.clone(), ev = [], samples = [], bounces = [];
  const n = Math.round(maxT / DT);
  for (let i = 1; i <= n; i++) {
    ev.length = 0;
    stepBall(b, DT, ev);
    for (const e of ev) { r.onEvent(e); if (e.s === 'floor') bounces.push({ t: i * DT, x: e.x, y: e.y }); }
    if (i % 4 === 0) samples.push({ t: i * DT, x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, front: r.front, floor: r.floor });
    if (r.over || b.rolling) break;
  }
  return { samples, bounces, over: r.over };
}

// time to cover d metres from rest, accelerating at a up to v
export const travelTime = (d, v, a) => (d <= v * v / (2 * a) ? Math.sqrt(2 * d / a) : d / v + v / (2 * a));

// How awkward a contact is for a player standing at p: 0 is an arm and a racket to one side at a
// comfortable height, 1 is full stretch, beyond about 1.25 is out of reach.
export function stretchOf(p, b) {
  const r = Math.hypot(b.x - p.x, b.y - p.y);
  const reach = Math.max(0, Math.abs(r - 0.85) - 0.25) / 0.6;
  const h = b.z < 0.3 ? (0.3 - b.z) / 0.3 * 0.6 : b.z > 1.5 ? (b.z - 1.5) / 1.0 : 0;
  return reach + h;
}

// Where to stand to play a ball at c: an arm and a racket away, on the side nearer the middle.
export function standFor(c, p) {
  let dx = T.x - c.x, dy = (T.y + 0.4 - c.y) * 0.5, d = Math.hypot(dx, dy);
  if (d < 0.5) { dx = p.x - c.x; dy = p.y - c.y; d = Math.hypot(dx, dy); if (d < 0.01) { dx = 0; dy = 1; d = 1; } }
  return { x: Math.min(W - 0.35, Math.max(0.35, c.x + 0.85 * dx / d)), y: Math.min(L - 0.4, Math.max(0.6, c.y + 0.85 * dy / d)) };
}

// The best contact on a predicted flight for a player at p. `after` skips samples before that time (reaction).
// Returns { t, c: {x, y, z}, stand, slack, late, volley, comfort } or null if the flight is never playable.
export function planIntercept(pred, p, st, after = 0, aggression = 0.5) {
  let best = null, bestScore = -Infinity, fb = null;
  for (const s of pred.samples) {
    if (!s.front || s.floor > 1 || s.t < after) continue;
    if (s.z < 0.1 || s.z > 2.3) continue;
    const stand = standFor(s, p);
    // a lunge reaches up to 0.75 m further than a comfortable stance, and the reply is looser for it
    const d = Math.max(0, Math.hypot(stand.x - p.x, stand.y - p.y) - 0.3);
    const time = s.t - after;
    const slack = time - travelTime(Math.max(0, d - LUNGE), st.vmax, st.accel);
    const easy = time - travelTime(d, st.vmax, st.accel);
    const lunge = easy >= 0 ? 0 : Math.min(1, -easy * st.vmax / LUNGE);
    const speed = Math.hypot(s.vx, s.vy, s.vz);
    const side = Math.min(s.x, W - s.x), back = L - s.y;
    const ch = 1 - Math.min(1, Math.abs(s.z - 0.7) / 1.3);
    const comfort = 1.1 * ch + 0.9 * (1 - Math.min(1, speed / 20)) + 1.4 * Math.min(1, side / 0.5) * Math.min(1, back / 0.8) + 0.4 * (1 - Math.min(1, Math.abs(s.vz) / 4)) - 1.6 * lunge;
    const volley = s.floor === 0;
    const cand = { t: s.t, c: { x: s.x, y: s.y, z: s.z }, stand, slack, late: slack < 0, volley, comfort, lunge };
    if (slack >= 0) {
      const score = comfort + (volley ? (s.z > 0.45 ? 0.9 * aggression - 0.35 : -1) : 0) - 0.25 * s.t + 0.6 * Math.min(easy, 0.35);
      if (score > bestScore) { bestScore = score; best = cand; }
    } else if (!fb || slack > fb.slack) fb = cand;
  }
  return best || fb;
}

export const LUNGE = 0.75;
// one standard deviation of a stroke's direction, in radians: the player's own, more the looser the shot
export const scatter = (err, lam) => 0.012 * err * (1 + 3.5 * lam);
const sigmoid = (x) => 1 / (1 + Math.exp(-x));

// The computer's shot choice, one candidate a call so that it never costs a frame. Each candidate is solved
// from the planned contact, flown, and scored by how little time it leaves the opponent against how likely
// it is to go wrong.
export class Thinker {
  constructor(me, opp, contact, tin, rnd, volley, wait = 0) {
    this.me = me; this.c = contact; this.tin = tin; this.rnd = rnd; this.best = null; this.bestScore = -Infinity; this.i = 0;
    // by the time the ball is struck the opponent will be most of the way back to the T: judge shots from there
    const dx = T.x - opp.x, dy = T.y + 0.4 - opp.y, d = Math.hypot(dx, dy), k = d > 0.01 ? Math.min(1, 0.8 * opp.st.vmax * wait / d) : 0;
    this.opp = { x: opp.x + dx * k, y: opp.y + dy * k, st: opp.st };
    const near = contact.x < W / 2 ? 'L' : 'R', far = near === 'L' ? 'R' : 'L';
    const c = [
      { kind: 'drive', side: near, pace: 0.55 }, { kind: 'drive', side: far, pace: 0.65 },
      { kind: 'lob', side: far, pace: 0.4 }, { kind: 'drop', side: near, pace: 0.3 },
    ];
    if (me.st.smart > 0.4) {
      c.push({ kind: 'drop', side: far, pace: 0.5 }, { kind: 'lob', side: near, pace: 0.4 });
      if (Math.min(contact.x, W - contact.x) < 2.3 && contact.y > 3.0) c.push({ kind: 'boast', side: near, pace: 0.5 });
      if (contact.y < 6.2 && contact.z > 0.45) c.push({ kind: 'kill', side: near, pace: 0.6 }, { kind: 'kill', side: far, pace: 0.6 });
      if (volley) c.push({ kind: 'drive', side: near, pace: 0.9 });
    }
    this.cands = c;
  }
  get done() { return this.i >= this.cands.length; }
  step(loose = 0) {
    if (this.done) return;
    const cand = this.cands[this.i++], { me, opp, c, tin } = this;
    const spec = stroke(cand.kind, cand.side, cand.pace, c);
    const sol = solveShot(c, spec, tin, tin + spec.margin + 0.2 * loose);
    if (!sol.ok || !sol.wall) return;
    // would it hit the opponent on its way to the front wall?
    if (!spec.via && segDist(opp.x, opp.y, c.x, c.y, sol.wall.x, 0) < 0.55 && opp.y < c.y + 0.3) return;
    const r = new Rally(tin); r.hit(me.id);
    const pred = predict(launch(c, sol.a, sol.b, sol.speed, sol.cut), r);
    if (pred.over && pred.over.winner !== me.id) return;
    const plan = planIntercept(pred, opp, opp.st, opp.st.react);
    // pressure: 1 when the opponent cannot get there, about 0 when they have half a second in hand
    const pressure = !plan ? 1.2 : plan.late ? 1 + Math.min(0.4, -plan.slack) : 0.55 * plan.lunge + 0.6 * sigmoid((0.2 - plan.slack) * 6) - 0.1 * plan.comfort;
    // risk: the margin over the tin (or under the out line) against this player's scatter at that range,
    // in angle and in weight (a soft shot that is hit 4 % too soft drops well short of where it was aimed)
    const lam = Math.min(1.3, loose), sig = scatter(me.st.err, lam), dist = Math.hypot(c.y, sol.wall.x - c.x);
    const fall = 9.81 * (dist / sol.speed) ** 2;
    const sigma = Math.hypot(0.7 * sig * dist, fall * 0.03 * (1 + 2 * lam)) + 0.01;
    const risk = sigmoid(-1.7 * (sol.wall.z - tin) / sigma) + (spec.arc === 'high' ? sigmoid(-1.7 * (4.57 - sol.wall.z) / sigma) : 0);
    // habits a coach would teach: length from the back, short only from in front, and never the same thing all night
    const deep = Math.max(0, c.y - 3.5);
    let habit = { drive: 0.2, lob: -0.05 + 0.4 * loose, drop: -0.05 - 0.06 * deep - 0.9 * loose, kill: -0.08 - 0.06 * deep - 0.9 * loose, boast: -0.12 - 0.5 * loose }[cand.kind];
    // a ball they can take at their ease up the court, with me behind them, is an invitation to drop it dead
    if (plan && !plan.late) habit -= 0.9 * (1 - plan.lunge) * Math.min(1, Math.max(0, (5.2 - plan.c.y) / 2.5)) * Math.min(1, Math.max(0, (c.y - 4) / 3));
    const noise = (0.14 + (1 - me.st.smart) * 1.0) * (this.rnd() + this.rnd() - 1);
    const score = pressure * (1 - risk) - 1.4 * risk + habit + noise;
    if (score > this.bestScore) { this.bestScore = score; this.best = cand; }
  }
}

// distance from point (px, py) to the segment a-b
export function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
