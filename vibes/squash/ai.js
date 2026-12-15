// Reading the ball and choosing shots. The same prediction serves the computer, the player's own feet
// (auto-run) and the markers on the floor: fly the ball ahead through the real physics and rules, then look
// for the best moment on that flight that the legs can reach.
import { W, L, T } from './court.js';
import { stepBall, copyBall } from './physics.js';
import { Rally } from './rules.js';
import { DT, solveShot, stroke, launch, tighten } from './shots.js';
import { BODY, CORRIDOR, segDist, inFan, swingSpace } from './interference.js';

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

// How awkward a contact is for a player standing at p: 0 is an arm and a racket to one side at a comfortable
// height, 1 is a full lunge, beyond about 1.25 is out of reach. Too close counts as well: a ball played from
// under the body is cramped.
export function stretchOf(p, b, st = p.st) {
  const r = Math.hypot(b.x - p.x, b.y - p.y);
  const far = Math.max(0, r - st.reach - 0.25) / st.lunge, near = Math.max(0, st.reach - 0.2 - r) / 0.35;
  const h = b.z < 0.3 ? (0.3 - b.z) / 0.3 * 0.6 : b.z > 1.5 ? (b.z - 1.5) / 1.0 : 0;
  return far + near + h;
}

// Where to stand to play a ball at c: side on to it, on the side nearer the middle, an arm and a racket away
// and a short lunge more, so that the last step goes in to the ball and comes straight back out. A player who
// overruns stops closer than that.
export function standFor(c, p, st = p.st) {
  let dx = T.x - c.x, dy = (T.y + 0.4 - c.y) * 0.5, d = Math.hypot(dx, dy);
  if (d < 0.5) { dx = p.x - c.x; dy = p.y - c.y; d = Math.hypot(dx, dy); if (d < 0.01) { dx = 0; dy = 1; d = 1; } }
  dx /= d; dy /= d;
  // never on the line the ball is coming down: beside it
  const sp = c.vx == null ? 0 : Math.hypot(c.vx, c.vy);
  if (sp > 1) {
    const hx = c.vx / sp, hy = c.vy / sp, along = dx * hx + dy * hy;
    if (Math.abs(along) > 0.6) {
      let px = dx - along * hx, py = dy - along * hy, m = Math.hypot(px, py);
      if (m < 0.2) { px = -hy * (T.x >= c.x ? Math.sign(-hy) || 1 : -(Math.sign(-hy) || 1)); py = hx * (px * -hy >= 0 ? 1 : -1); m = Math.hypot(px, py) || 1; }
      const k = 0.55 * Math.sign(along);
      dx = px / m + k * hx; dy = py / m + k * hy; d = Math.hypot(dx, dy); dx /= d; dy /= d;
    }
  }
  const r = (st.reach + 0.2) * (1 - 0.5 * st.overrun);
  return { x: Math.min(W - 0.35, Math.max(0.35, c.x + r * dx)), y: Math.min(L - 0.4, Math.max(0.6, c.y + r * dy)) };
}

// One sample of a flight as a contact for a player at p, whose legs are `st`: where to stand, the time in hand, and how comfortable it is
function candidate(s, p, st, after) {
    const stand = standFor(s, p, st);
    // a full lunge reaches further than a comfortable stance, and the reply is looser for it
    const d = Math.max(0, Math.hypot(stand.x - p.x, stand.y - p.y) - 0.3);
    const time = s.t - after;
    const slack = time - travelTime(Math.max(0, d - st.lunge), st.vmax, st.accel);
    const easy = time - travelTime(d, st.vmax, st.accel);
    const lunge = easy >= 0 ? 0 : Math.min(1, -easy * st.vmax / st.lunge);
    const speed = Math.hypot(s.vx, s.vy, s.vz);
    const side = Math.min(s.x, W - s.x), back = L - s.y;
    const ch = 1 - Math.min(1, Math.abs(s.z - 0.7) / 1.3);
    const comfort = 1.1 * ch + 0.9 * (1 - Math.min(1, speed / 20)) + 1.4 * Math.min(1, side / 0.5) * Math.min(1, back / 0.8) + 0.4 * (1 - Math.min(1, Math.abs(s.vz) / 4)) - 1.6 * lunge;
    const volley = s.floor === 0;
    return { cand: { t: s.t, c: { x: s.x, y: s.y, z: s.z }, stand, slack, late: slack < 0, volley, comfort, lunge }, easy };
}
const playable = (s, after) => s.front && s.floor <= 1 && s.t >= after && s.z >= 0.1 && s.z <= 2.3;
// The best contact on a predicted flight for a player at p, whose legs are `st` (vmax, accel, reach, lunge,
// overrun). `after` skips samples before that time (reaction).
// Returns { t, c: {x, y, z}, stand, slack, late, volley, comfort, lunge } or null if the flight is never playable.
export function planIntercept(pred, p, st, after = 0, aggression = 0.5) {
  let best = null, bestScore = -Infinity, fb = null;
  for (const s of pred.samples) {
    if (!playable(s, after)) continue;
    const { cand, easy } = candidate(s, p, st, after), { slack, comfort, volley } = cand;
    if (slack >= 0) {
      const score = comfort + (volley ? (s.z > 0.45 ? 1.3 * aggression - 0.45 : -1) : 0) - 0.25 * s.t + 0.6 * Math.min(easy, 0.35);
      if (score > bestScore) { bestScore = score; best = cand; }
    } else if (!fb || slack > fb.slack) fb = cand;
  }
  return best || fb;
}

// The contact a swing made at `tc` (flight time) asks for, in place of the best one: the first the legs reach
// from tc - 0.05 on. A volley while the ball is in the air, a half volley just after it lands, and so on.
// Returns the plan; { early, first } where nothing is in reach until well after tc (the racket goes through
// air); or the most nearly reached contact after tc, `late`, where none is in reach any more (a last ditch lunge).
export function planAt(pred, p, st, after, tc, win = 0.3) {
  let near = null;
  for (const s of pred.samples) {
    if (!playable(s, after) || s.t < tc - 0.05) continue;
    const { cand } = candidate(s, p, st, after);
    if (cand.slack >= 0) return cand.t <= tc + win ? cand : { early: true, first: cand };
    if (!near || cand.slack > near.slack) near = cand;
  }
  return near;
}

// one standard deviation of a stroke's direction, in radians: the player's own, more the looser the shot
export const scatter = (err, lam) => 0.012 * err * (1 + 3.5 * lam);
const sigmoid = (x) => 1 / (1 + Math.exp(-x));
// where a player who has just played from `from` will be `secs` later, on the way back to the T
function recovering(from, st, secs) {
  const dx = T.x - from.x, dy = T.y + 0.4 - from.y, d = Math.hypot(dx, dy), go = Math.min(d, 0.75 * st.vmax * Math.max(0, secs - 0.3));
  return d > 0.01 ? { x: from.x + dx / d * go, y: from.y + dy / d * go } : { x: from.x, y: from.y };
}

// Where a player who has just played will be `wait` s from now, `since` s after their swing, and how they are moving:
// the follow-through takes 0.35 s, then they come back towards `to` (where they are clearing to, else the T) at the
// pace they do in the game: about 1.9 m/s for a professional, 37 % of their top speed, measured over 1400 recoveries.
export const RECOVER = { pause: 0.35, pace: 0.37 };
// the stop and turn of a wrong-footed player, as a multiple of the time it takes to stop; and what a metre
// of running the opponent has to do is worth to a player who thinks about it (tired legs, a stretched reply)
const TURN = 1.2, RUN = 0.06;
// `naive` (0..1) is how far the reader takes it for granted that the opponent is already back: a club player does
// not watch them, and judges every shot as though they were on the T.
export function towardsT(o, wait, since = 9, to = null, naive = 0) {
  const dx = (to ? to.x : T.x) - o.x, dy = (to ? to.y : T.y + 0.4) - o.y, d = Math.hypot(dx, dy), v = (RECOVER.pace + 1.2 * naive) * o.st.vmax;
  const go = Math.min(d, v * Math.max(0, wait - Math.max(0, RECOVER.pause - since)));
  const ux = d > 0.01 ? dx / d : 0, uy = d > 0.01 ? dy / d : 0, still = go < d - 0.05;
  return { x: o.x + ux * go, y: o.y + uy * go, vx: still ? ux * v : 0, vy: still ? uy * v : 0, v: still ? v : 0, st: o.st };
}

// The computer's shot choice, one candidate a call so that it never costs a frame. Each candidate is solved
// from the planned contact, flown, and scored by how little time it leaves the opponent against how likely
// it is to go wrong, and against whether the striker can get out of its way afterwards.
export class Thinker {
  constructor(me, opp, contact, tin, rnd, volley, wait = 0, stand = null, oppSince = 9) {
    this.me = me; this.c = contact; this.tin = tin; this.rnd = rnd; this.best = null; this.bestScore = -Infinity; this.i = 0;
    this.from = stand || { x: me.x, y: me.y };
    // where the opponent will be when the ball is struck: out of the follow-through, then on the way back to the T at
    // a recovering pace, not a sprint, so a player pulled wide or deep is still some way out, and still moving.
    // The better the player, the better they see it: a club player takes the opponent to be back on the T
    this.opp = towardsT(opp, wait, oppSince, opp.clearTo, 1 - Math.min(1, me.st.smart));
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
    const cand = this.cands[this.i++], { me, opp, c, tin } = this, st = me.st;
    const spec = tighten(stroke(cand.kind, cand.side, cand.pace, c), st.err);
    if (spec.kind === 'drive' || spec.kind === 'kill') spec.speed *= st.pace;
    const sol = solveShot(c, spec, tin, tin + spec.margin + 0.2 * loose);
    if (!sol.ok || !sol.wall) return;
    const r = new Rally(tin); r.hit(me.id);
    const pred = predict(launch(c, sol.a, sol.b, sol.speed, sol.cut), r);
    if (pred.over && pred.over.winner !== me.id) return;
    const plan = planIntercept(pred, opp, opp.st, opp.st.react);
    // a ball played back the way they are moving costs them the stop and the turn first: wrong-footed
    if (plan && opp.v > 0.2) {
      const tx = plan.stand.x - opp.x, ty = plan.stand.y - opp.y, td = Math.hypot(tx, ty) || 1, back = -(tx * opp.vx + ty * opp.vy) / (td * opp.v);
      if (back > 0) { plan.slack -= back * opp.v / opp.st.accel * TURN * st.smart; plan.late = plan.slack < 0; }
    }
    // pressure: 1 when the opponent cannot get there, about 0 when they have half a second in hand
    const pressure = !plan ? 1.2 : plan.late ? 1 + Math.min(0.4, -plan.slack) : 0.55 * plan.lunge + 0.6 * sigmoid((0.2 - plan.slack) * 6) - 0.1 * plan.comfort;
    // risk: the margin over the tin (or under the out line) against this player's scatter at that range,
    // in angle and in weight (a soft shot that is hit 4 % too soft drops well short of where it was aimed)
    const lam = Math.min(1.3, loose), sig = scatter(st.err, lam), dist = Math.hypot(c.y, sol.wall.x - c.x);
    const fall = 9.81 * (dist / sol.speed) ** 2;
    const sigma = Math.hypot(0.7 * sig * dist, fall * 0.03 * (1 + 2 * lam)) + 0.01;
    const risk = sigmoid(-1.7 * (sol.wall.z - tin) / sigma) + (spec.arc === 'high' ? sigmoid(-1.7 * (4.57 - sol.wall.z) / sigma) : 0);
    // habits a coach would teach: length from the back, short only from in front; and this player's own
    const deep = Math.max(0, c.y - 3.5);
    let habit = { drive: 0.2, lob: -0.05 + 0.4 * loose, drop: -0.05 - 0.06 * deep - 0.9 * loose, kill: -0.08 - 0.06 * deep - 0.9 * loose, boast: -0.12 - 0.5 * loose }[cand.kind] + (st.habits[cand.kind] || 0);
    // a ball they can take at their ease up the court, with me behind them, is an invitation to drop it dead
    if (plan && !plan.late) habit -= 0.9 * (1 - plan.lunge) * Math.min(1, Math.max(0, (5.2 - plan.c.y) / 2.5)) * Math.min(1, Math.max(0, (c.y - 4) / 3));
    // clearing (Rule 8): a ball that comes back through me, or that they will play from where I cannot get
    // out of the way, is a stroke against me or my own shot hitting me
    let clear = 0;
    for (const q of pred.samples) {
      if (!q.front || q.floor > 1 || q.z > 1.8 || (plan && q.t > plan.t)) continue;
      const at = recovering(this.from, st, q.t);
      if (Math.hypot(q.x - at.x, q.y - at.y) < BODY + 0.25) { clear = 1; break; }
    }
    if (plan && !plan.late && clear < 1) {
      const at = recovering(this.from, st, plan.t);
      if (swingSpace(at, plan.c, plan.stand) || inFan(at, plan.c)) clear = Math.max(clear, 0.8);
      else if (segDist(at.x, at.y, opp.x, opp.y, plan.stand.x, plan.stand.y) < CORRIDOR - 0.2) clear = Math.max(clear, 0.25);
    }
    // make them run: the open court, away from where they will be
    const run = plan ? Math.hypot(plan.stand.x - opp.x, plan.stand.y - opp.y) : 4;
    const noise = (0.14 + (1 - st.smart) * 1.0) * (this.rnd() + this.rnd() - 1);
    const score = pressure * (1 - risk) - st.nerve * risk + habit - 1.3 * clear * st.smart + RUN * st.smart * Math.min(run, 4.5) * (1 - risk) + noise;
    if (this.log) this.log.push({ k: cand.kind + cand.side, pressure: +pressure.toFixed(2), run: +run.toFixed(2), risk: +risk.toFixed(2), habit: +habit.toFixed(2), clear, slack: plan && +plan.slack.toFixed(2), score: +score.toFixed(2) });
    if (score > this.bestScore) { this.bestScore = score; this.best = cand; }
  }
}
