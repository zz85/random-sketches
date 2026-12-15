// The match itself, with no drawing in it: two players, the ball, the marker, the referee and the score,
// advanced in fixed steps of 1/240 s. The page draws it and feeds it swings; `node --test` and the bots play
// it headless.
import { W, L, SHORT, LINE, SERVICE, TIN_WSF, FRONT_OUT, BALL_R } from './court.js';
import { stepBall, makeBall, speedOf } from './physics.js';
import { Rally, Match } from './rules.js';
import { DT, solveShot, stroke, launch, shotName, tighten } from './shots.js';
import { predict, planIntercept, planAt, stretchOf, travelTime, scatter, Thinker } from './ai.js';
import { PLAYERS, profile } from './players.js';
import { Recorder } from './stats.js';
import { BODY, CORRIDOR, HEAD, segDist, inFan, swingSpace, access, flightHits, decide, ballHit } from './interference.js';

export { DT };
// the three levels of the first version, by their old names
export const LEVELS = { easy: PLAYERS.club, medium: PLAYERS.county, hard: PLAYERS.pro };
export const HUMAN = PLAYERS.you;
// A dive: the last resort for a ball no lunge will reach. It reaches this much further (m), the ball comes back
// scrambled, it costs a sixth of the legs, and the player is on the floor for a second.
export const DIVE = 0.75, DIVE_DOWN = 1.0;
// Timing it yourself (o.timing): the swing is made the moment it is asked for. Its error against the ideal moment of
// contact grades it, in seconds: Perfect, Good and Loose within these; past the last it misses the ball.
export const TIMING = { mine: [0.04, 0.09, 0.15], strict: [0.025, 0.06, 0.10] };
// early contact, in front of the body, pulls the ball across the court; late pushes it to the side wall and up: rad/s of error
export const TIMING_TURN = 0.0873 / 0.05;
// after an air shot, the racket is back for another go after this long
export const WHIFF_RECOVER = 0.35;
// Assisted timing that still counts (o.pick): the release picks the contact, the first the legs reach from this
// long after it. In the air, a volley; just after the bounce, a half volley; too late, a last ditch lunge or dive;
// too soon, a swing at nothing, and another may be made.
export const PICK_LEAD = 0.12, HALF_VOLLEY = 0.12;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const serveSpot = (box) => ({ x: box === 'R' ? W - 0.8 : 0.8, y: SHORT + 0.8 });
const receiveSpot = (box) => ({ x: box === 'R' ? 1.6 : W - 1.6, y: 7.6 });
const inCourt = (x, y) => x > 0.35 && x < W - 0.35 && y > 0.5 && y < L - 0.4;

export class Game {
  // o.players: profile ids for the two players (see players.js). o.bots: which of them the computer plays.
  // o.assist: for a person, run to the ball, clear and ask for lets for them.
  constructor(o = {}) {
    this.o = { tin: TIN_WSF, bestOf: 3, level: 'medium', bots: [false, true], assist: true, seed: (Math.random() * 2 ** 31) | 0, ...o };
    this.rnd = mulberry32(this.o.seed);
    this.t = 0; this.tick = 0; this.events = [];
    this.ball = makeBall();
    this.players = [0, 1].map((id) => {
      const bot = this.o.bots[id];
      const st = profile((this.o.players && this.o.players[id]) || (bot ? (this.o.levels && this.o.levels[id]) || this.o.level : 'you'));
      return { id, bot, st, x: W / 2, y: 7, vx: 0, vy: 0, legs: 1, reserve: 1, goto: null, manual: null, tap: null, plan: null, planT: 0, reactUntil: 0,
        queued: null, queuedAt: 0, cooldown: 0, think: null, swingT: -9, swingSide: 1, swingKind: 'drive', hitAt: null, splitT: -9, run: 0,
        from: null, impeded: 0, lineBlocked: false, vcap: Infinity, letOffer: null, clearT: 0, clearTo: null, boxed: false, diveT: -9, downUntil: 0, diveAsk: 0, diveRoll: 1, diveOffer: false };
    });
    this.match = new Match({ bestOf: this.o.bestOf, server: this.o.server ?? (this.rnd() < 0.5 ? 0 : 1) });
    this.stats = { rallies: 0, longest: 0, top: 0, won: [{}, {}], lets: 0, strokes: 0, noLets: 0 };
    this.last = null;
    this.rec = new Recorder();
    this.toServe(true);
  }
  gauss() { return (this.rnd() + this.rnd() + this.rnd() + this.rnd() - 2) * 1.732; }
  emit(e) { e.t = this.t; this.rec.event(e, this); this.events.push(e); }

  toServe(snap = false) {
    this.phase = 'serve'; this.phaseT = 0; this.rally = new Rally(this.o.tin); this.pred = null; this.pending = null;
    this.serveAt = 1.5 + this.rnd() * 0.9;
    const s = this.match.server, box = this.match.box;
    for (const p of this.players) {
      p.goto = p.id === s ? serveSpot(box) : receiveSpot(box);
      p.plan = null; p.queued = null; p.think = null; p.tap = null; p.impeded = 0; p.letOffer = null; p.from = null; p.diveAsk = 0; p.diveOffer = false; p.ringT = null; p.pin = null;
      if (snap) { p.x = p.goto.x; p.y = p.goto.y; p.vx = p.vy = 0; }
    }
    const b = this.ball; b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0; b.rolling = false;
    this.holdBall();
    this.emit({ type: 'serve-ready', server: s, box, choose: this.match.choose });
  }
  holdBall() {
    const s = this.players[this.match.server], b = this.ball;
    b.x = s.x + (this.match.box === 'R' ? -0.42 : 0.42); b.y = s.y - 0.25; b.z = 1.0;
  }
  // the server may choose the box at the start of a game and after a hand-out
  setBox(box) {
    if (this.phase !== 'serve' || !this.match.choose || this.match.box === box) return false;
    this.match.box = box; this.phaseT = 0;
    for (const p of this.players) p.goto = p.id === this.match.server ? serveSpot(box) : receiveSpot(box);
    return true;
  }

  // ---- input ----
  // intent: { kind: 'drive' | 'drop' | 'kill' | 'lob' | 'boast' | 'serve-lob' | 'serve-hard', side: 'L' | 'R' | 'S' (straight),
  //           pace: 0..1, x: landing x (optional), depth: landing y (optional),
  //           wall: { x, z } a point on the front wall to hit (optional, in place of a landing point),
  //           untimed: true for a swing made for the player, not timed by them }
  swing(id, intent) {
    const p = this.players[id];
    if (this.phase === 'serve') { if (this.match.server === id) { p.queued = intent; return true; } return false; }
    if (this.phase !== 'rally' || this.rally.striker === id) return false;
    p.queued = intent; p.queuedAt = intent.untimed ? -9 : this.t;
    if (this.selfTimed(p, intent)) this.selfSwing(p);
    else if (this.picks(p, intent)) this.pickSwing(p);
    return true;
  }
  // (not a swipe made with the game held for the guide: the clock stood still, so there was no moment to pick)
  picks(p, intent) { return !p.bot && !!this.o.pick && !TIMING[this.o.timing] && !intent.untimed && !intent.bot && !intent.helped && !!this.pred; }
  // What letting go now would play, for the ring on the ball: 'soon' (a swing at nothing), 'volley', 'half'
  // (a half volley), 'ground' (off the bounce), 'stretch' (a last ditch lunge) or 'dive'; null when there is nothing to pick.
  // Worked out at most every 0.05 s.
  pickNow(p) {
    if (!this.o.pick || TIMING[this.o.timing] || !this.pred || this.phase !== 'rally' || this.rally.striker === p.id || p.queued) return null;
    if (p.pickAt && this.t - p.pickAt.t < 0.05) return p.pickAt.k;
    const el = this.t - this.predT, st = this.legsOf(p), after = el + Math.max(0, p.reactUntil - this.t), w = planAt(this.pred, p, st, after, el + PICK_LEAD);
    let k = null;
    if (w && w.early) k = 'soon';
    else if (w && !w.late) { const f = this.pred.bounces[0]; k = w.volley ? 'volley' : f && w.t - f.t < HALF_VOLLEY ? 'half' : 'ground'; }
    else if (w) { const d = this.mayDive(p) && planAt(this.pred, p, { ...st, lunge: st.lunge + DIVE }, after, el + PICK_LEAD); k = d && !d.early && !d.late ? 'dive' : 'stretch'; }
    p.pickAt = { t: this.t, k };
    return k;
  }
  // the release asks for the contact it is in time for
  pickSwing(p) {
    const el = this.t - this.predT, st = this.legsOf(p), after = el + Math.max(0, p.reactUntil - this.t), tc = el + PICK_LEAD;
    const plan = planAt(this.pred, p, st, after, tc);
    if (plan && plan.early) return this.airShot(p, tc - plan.first.t, tc - plan.first.t, true);
    p.pin = { tc }; p.planT = 0;              // planned again at once, and kept to this contact
  }
  // Is this swing the player's own to time? Not the computer's, not one made for the player, and not a dive's scoop.
  selfTimed(p, intent) { return !p.bot && !intent.untimed && !intent.bot && !!TIMING[this.o.timing] && !(p.plan && p.plan.dive); }
  // the moment the ball should be met: the plan's, held once the ring has started to close so it does not move under the swing
  idealT(p) { return p.ringT != null ? p.ringT : p.plan && !p.plan.late ? p.plan.t : null; }
  // A self-timed swing, made now: graded by its error, played as the ball arrives (or now, if it has), or missed.
  selfSwing(p) {
    const ideal = this.idealT(p);
    if (ideal == null) return;                       // no moment to time against (a ball reached late): played as it can be
    const raw = this.t - ideal, err = raw - (this.o.offset || 0);
    if (Math.abs(err) > TIMING[this.o.timing][2]) return this.airShot(p, err, raw);
    p.queued = { ...p.queued, self: { err, raw, due: Math.max(this.t, ideal) } };
  }
  // the racket goes through and meets nothing
  airShot(p, err, raw, assist = false) {
    const b = this.ball, c = p.plan ? p.plan.c : b;
    p.queued = null; p.ringT = null; p.pin = null; p.cooldown = assist ? 0.25 : WHIFF_RECOVER;
    p.swingT = this.t; p.swingSide = c.x >= p.x ? 1 : -1; p.swingKind = 'drive'; p.hitAt = { x: c.x, y: c.y, z: c.z };
    this.stats.whiffs = (this.stats.whiffs || 0) + 1;
    this.emit({ type: 'whiff', player: p.id, err, raw, assist });
  }
  move(id, x, y) { this.players[id].manual = x || y ? { x, y } : null; }
  goTo(id, x, y) { this.players[id].tap = { x: clamp(x, 0.3, W - 0.3), y: clamp(y, 0.4, L - 0.35) }; }

  canHit(p) {
    const r = this.rally, b = this.ball, st = p.plan && p.plan.dive ? { ...p.st, lunge: p.st.lunge + DIVE } : p.st;
    return this.phase === 'rally' && !r.over && r.striker !== p.id && r.front && r.floor <= 1 && !b.rolling && p.cooldown <= 0 && b.z <= 2.6 && this.t >= p.downUntil && stretchOf(p, b, st) <= 1.25;
  }
  // may this player dive now? The computer by its profile (decided once a shot); a person if dives are on, or just asked for
  mayDive(p) { return p.legs > 0.25 && this.t >= p.downUntil && (p.bot ? p.diveRoll < p.st.dive : (this.o.autoDive ?? this.o.assist) || this.t < p.diveAsk); }
  // Ask for a dive at the ball now in flight, if only a dive will reach it. With no swing made, the ball is
  // scooped back as a cross-court lob.
  dive(id) { const p = this.players[id]; p.diveAsk = this.t + 3; p.planT = 0; p.tap = null; }
  legsOf(p) { return { vmax: p.st.vmax * (0.62 + 0.38 * p.legs), accel: p.st.accel * (0.7 + 0.3 * p.legs), reach: p.st.reach, lunge: p.st.lunge, overrun: p.st.overrun }; }

  // ---- one step of 1/240 s ----
  step() {
    this.t += DT; this.phaseT += DT; this.tick++;
    if (this.phase === 'rally' && this.tick % 24 === 0) this.rec.sample(this, 24 * DT);
    if (this.phase === 'serve') {
      this.movePlayers(0.55);
      this.holdBall();
      const s = this.players[this.match.server];
      const ready = this.players.every((p) => Math.hypot(p.x - p.goto.x, p.y - p.goto.y) < 0.2) || this.phaseT > 5;
      if (ready && s.bot && this.phaseT > this.serveAt) this.serve(s, { kind: this.rnd() < 0.7 ? 'serve-lob' : 'serve-hard', pace: this.rnd() });
      else if (ready && !s.bot && s.queued) this.serve(s, s.queued);
    } else if (this.phase === 'rally') this.stepRally();
    else if (this.phase === 'point' || this.phase === 'break') {
      this.movePlayers(0.5);
      const ev = []; stepBall(this.ball, DT, ev);
      for (const e of ev) if (e.vn > 0.8) this.emit({ type: 'bounce', dead: true, ...e });
      if (this.phaseT > (this.phase === 'break' ? 3.2 : this.pending && this.pending.let ? 2.4 : 1.9)) this.next();
    }
  }

  stepRally() {
    const r = this.rally, b = this.ball, turn = 1 - r.striker, S = this.players[turn], N = this.players[1 - turn];
    this.control(S, true);
    if (this.phase !== 'rally') return;          // a let was asked for
    this.control(N, false);
    this.movePlayers(1);
    if (S.queued && S.queued.self) {
      if (this.t >= S.queued.self.due - DT / 2) {
        if (this.canHit(S)) { this.playShot(S); if (this.phase !== 'rally') return; } else this.airShot(S, S.queued.self.err, S.queued.self.raw);
      }
    } else if (S.queued && this.canHit(S) && (!S.plan || this.t >= S.plan.t - DT || S.plan.late)) { this.playShot(S); if (this.phase !== 'rally') return; }
    const ev = [];
    stepBall(b, DT, ev);
    for (const e of ev) { r.onEvent(e); if (e.s === 'floor') this.floorT = this.t; this.emit({ type: 'bounce', ...e }); }
    if (r.over) return this.finish(r.over.winner, r.over.call, r.over.at);
    this.ballOnPlayer();
  }

  // where a player wants to be, and (for the computer) what it means to play
  control(p, myTurn) {
    p.cooldown -= DT; p.letOffer = null; p.vcap = Infinity; if (!myTurn) p.diveOffer = false;
    const other = this.players[1 - p.id], auto = p.bot || this.o.assist;
    if (myTurn && this.pred) {
      if (this.t >= p.planT) {
        p.planT = this.t + 0.08; p.diveOffer = false;
        const el = this.t - this.predT, st = this.legsOf(p), old = p.plan;
        // a plan that can still be made is kept, so the player (and the ring on the ball) does not dither
        const keep = !p.pin && old && !old.late && old.t > this.t + 0.03
          && travelTime(Math.max(0, Math.hypot(old.stand.x - p.x, old.stand.y - p.y) - 0.3 - st.lunge - (old.dive ? DIVE : 0)), st.vmax, st.accel) <= old.t - this.t + 0.04;
        if (!keep) {
          const after = el + Math.max(0, p.reactUntil - this.t), at = p.pin && planAt(this.pred, p, st, after, p.pin.tc);
          const plan = p.pin ? (at && at.early ? at.first : at) : planIntercept(this.pred, p, st, after, p.st.aggression);
          if (plan) plan.t += this.predT;
          p.plan = plan;
          // out of reach of a lunge: would a dive get it? Taken if this player may dive; offered to a person who has not asked
          if ((!plan || plan.late) && p.legs > 0.25 && this.t >= p.downUntil && (!p.bot || this.mayDive(p))) {
            const dst = { ...st, lunge: st.lunge + DIVE }, da = p.pin && planAt(this.pred, p, dst, after, p.pin.tc), d = p.pin ? (da && da.early ? da.first : da) : planIntercept(this.pred, p, dst, after, 0);
            if (d && !d.late) { if (this.mayDive(p)) { d.t += this.predT; d.dive = true; p.plan = d; } else p.diveOffer = true; }
          }
        }
      }
      // the moment to time is held once the ring is closing, and let go once it has passed with no swing
      if (!p.bot && TIMING[this.o.timing]) {
        if (p.ringT != null && this.t > p.ringT + TIMING[this.o.timing][2] + 0.05 && !p.queued) p.ringT = null;
        if (p.ringT == null && p.plan && !p.plan.late && !p.plan.dive && p.plan.t - this.t < 0.3 && p.plan.t > this.t) p.ringT = p.plan.t;
      }
      if (!p.bot && p.plan && p.plan.dive && !p.queued && this.t < p.diveAsk) { p.queued = { kind: 'lob', side: p.plan.c.x < W / 2 ? 'R' : 'L', pace: 0.4 }; p.queuedAt = -9; }
      if (auto && this.t >= p.reactUntil) {
        p.goto = p.plan ? this.wayTo(p, p.plan.stand, other) : null;
        // no faster than it takes to be set a moment before the ball arrives: gliding, not sprinting, when there is time
        // Rule 9.2.3: not standing on the ball's way in
        const b = this.ball, sp = Math.hypot(b.vx, b.vy);
        if (p.plan && p.plan.t - this.t > 0.3 && this.rally.front && sp > 3 && b.z < HEAD + 0.3) {
          const hx = b.vx / sp, hy = b.vy / sp, ax = (p.x - b.x) * hx + (p.y - b.y) * hy, off = (p.y - b.y) * hx - (p.x - b.x) * hy;
          if (ax > 0 && ax < sp * 0.6 && Math.abs(off) < 0.5) { const side = Math.sign((p.plan.stand.y - b.y) * hx - (p.plan.stand.x - b.x) * hy) || Math.sign(off) || 1; p.goto = { x: clamp(p.x - hy * side * 0.8, 0.3, W - 0.3), y: clamp(p.y + hx * side * 0.8, 0.4, L - 0.35) }; }
        }
        if (p.plan) { const left = p.plan.t - this.t - 0.2, d = Math.hypot(p.plan.stand.x - p.x, p.plan.stand.y - p.y); p.vcap = left > 0.05 ? Math.max(1.8, 1.3 * d / left) : Infinity; }
      }
      if (p.bot && p.plan) {
        // leave a ball that is going out or down by itself
        const leave = this.pred.over && this.pred.over.winner === p.id && p.st.smart > 0.3;
        p.queued = leave ? null : { bot: true };
        if ((!p.think || Math.hypot(p.think.c.x - p.plan.c.x, p.think.c.y - p.plan.c.y) > 1.2) && this.t >= p.reactUntil) p.think = new Thinker(p, other, p.plan.c, this.o.tin, this.rnd, p.plan.volley, p.plan.t - this.t, p.plan.stand, this.t - other.swingT);
        if (p.think && (this.tick & 3) === 0) p.think.step(clamp(p.st.loose + (p.plan.late ? 0.6 : 0), 0, 1));
      }
      // Rule 8.1.2: is the way to the ball clear?
      if (p.plan && this.t >= p.reactUntil) {
        const to = p.plan.stand, a = access(p, to, other, null);
        if (p.from && segDist(other.x, other.y, p.from.x, p.from.y, to.x, to.y) < CORRIDOR) p.lineBlocked = true;
        // held up: up against them, with the ball beyond
        const d = Math.hypot(other.x - p.x, other.y - p.y), held = d < 2 * BODY + 0.07 && (other.x - p.x) * (to.x - p.x) + (other.y - p.y) * (to.y - p.y) > 0 && Math.hypot(to.x - p.x, to.y - p.y) > 0.4;
        if (held) p.impeded += DT;
        if (held || a.blocked) p.letOffer = 'access';
        // ask once the hold-up threatens the return; with time in hand it is minimal, and played through (8.6.4)
        if (held && auto && p.impeded > 0.12 && (p.plan.slack < 0.3 || p.impeded > 0.5)) { this.askLet(p.id, 'access'); return; }
        if (!p.bot && !p.letOffer) {
          const dt = p.plan.t - this.t, at = { x: other.x + other.vx * clamp(dt, 0, 0.5), y: other.y + other.vy * clamp(dt, 0, 0.5) };
          if (dt < 0.5 && (swingSpace(at, p.plan.c, p.plan.stand) || inFan(at, p.plan.c, BODY - 0.1))) p.letOffer = 'swing';
        }
      }
    } else if (auto) p.goto = this.clearGoal(p, other);
    else p.goto = null;
    if (p.tap) p.goto = p.tap;
    if (p.manual) p.goto = { x: clamp(p.x + p.manual.x * 1.5, 0.3, W - 0.3), y: clamp(p.y + p.manual.y * 1.5, 0.4, L - 0.35) };
  }

  // The striker's way to the ball is the straight line, and they are entitled to it. But a player still on
  // that line while there is time in hand is gone round, as players do, and no let is asked for (8.6.4).
  wayTo(p, to, other) {
    const dx = to.x - p.x, dy = to.y - p.y, d = Math.hypot(dx, dy);
    if (d < 0.6 || !p.plan || p.plan.slack < 0.12) return to;
    const ux = dx / d, uy = dy / d, ax = (other.x - p.x) * ux + (other.y - p.y) * uy, off = (other.y - p.y) * ux - (other.x - p.x) * uy;
    if (ax <= 0.1 || ax > Math.min(d + BODY, 2.4) || Math.abs(off) > 2 * BODY + 0.22) return to;
    // pass on the side they are leaving: against the way they are moving across the line, else the nearer side
    const vl = other.vy * ux - other.vx * uy, w = 2 * BODY + 0.32;
    let side = Math.abs(vl) > 0.5 ? -Math.sign(vl) : off > 0 ? -1 : 1;
    if (!inCourt(other.x - uy * side * w, other.y + ux * side * w)) side = -side;
    return { x: clamp(other.x - uy * side * w + ux * 0.9, 0.3, W - 0.3), y: clamp(other.y + ux * side * w + uy * 0.9, 0.4, L - 0.35) };
  }

  // Rule 8.1: after the follow-through, clear. Back towards the T, but never by way of the striker's line to
  // the ball, the room they need to swing, the front wall they are entitled to hit, or the ball itself. A
  // step is chosen twenty times a second from a ring of places a stride away: the least in the way, then the
  // nearest to where this player wants to end up.
  clearGoal(p, S) {
    if (this.t < p.clearT && p.clearTo) return p.clearTo;
    p.clearT = this.t + 0.05;
    let tx = W / 2, ty = SHORT + 0.4;
    const plan = S.plan, c = plan && plan.c, stand = plan && plan.stand;
    if (c) {
      // the T moves a little with the ball: up the court behind a short one, a step across towards a wide one
      ty -= p.st.read * Math.max(0, ty - 1 - c.y); tx += 0.6 * p.st.read * (c.x - tx);
      const d = Math.hypot(tx - c.x, ty - c.y);
      if (d < 1.7) { const ux = tx - c.x, uy = ty - c.y + 0.6, u = Math.hypot(ux, uy) || 1; tx = c.x + ux / u * 1.7; ty = c.y + uy / u * 1.7; }
      if (ty < c.y - 0.2) {
        // in front of the striker: stand outside the fan of lines from the ball to the two front corners
        const f = (c.y - ty) / c.y, xl = c.x - f * (c.x - 0.2) - 0.7, xr = c.x + f * (W - 0.2 - c.x) + 0.7;
        if (tx > xl && tx < xr) tx = (tx - xl < xr - tx ? xl : xr);
        if (tx < 0.4 || tx > W - 0.4) { tx = clamp(tx, 0.4, W - 0.4); ty = Math.min(L - 0.5, c.y + 1.2); }   // no room beside it: get behind
      }
    }
    // my own shot on its way back, as far as where it will be played (Rule 9.2.1)
    const path = [];
    if (this.pred && this.rally.striker === p.id) {
      const el = this.t - this.predT, until = plan ? plan.t - this.predT + 0.05 : el + 1.2;
      for (const q of this.pred.samples) {
        if (q.t < el) continue;
        if (q.t > until || q.floor > 1) break;
        if (q.front && q.z < HEAD + 0.3 && (!path.length || q.t - path[path.length - 1].t > 0.045)) path.push(q);
      }
    }
    const hazard = (x, y) => {
      if (!inCourt(x, y)) return 50;
      let h = 0;
      if (plan) {
        const d = segDist(x, y, S.x, S.y, stand.x, stand.y);
        if (d < CORRIDOR) h += 3 + 5 * (1 - d / CORRIDOR);                           // 8.1.2 access
        const q = { x, y }, sw = swingSpace(q, c, stand), dc = Math.hypot(x - c.x, y - c.y);
        h += sw === 2 ? 10 : sw === 1 ? 5 : 0;                                       // 8.1.3 swing
        if (dc < 1.5) h += 3 * (1 - dc / 1.5);
        if (inFan(q, c, 0.45)) h += 5;                                               // 8.1.4 front wall
      }
      const ds = Math.hypot(x - S.x, y - S.y);
      if (ds < 0.9) h += 4 * (1 - ds / 0.9);
      let db = 9; for (const q of path) db = Math.min(db, Math.hypot(x - q.x, y - q.y));
      if (db < 0.7) h += 2 + 8 * (1 - db / 0.7);
      return h;
    };
    let best = null, bestJ = Infinity;
    const tryAt = (x, y, bias) => {
      x = clamp(x, 0.36, W - 0.36); y = clamp(y, 0.52, L - 0.42);
      const J = Math.max(hazard(x, y), 0.7 * hazard((x + p.x) / 2, (y + p.y) / 2)) + Math.hypot(tx - x, ty - y) + bias;
      if (J < bestJ) { bestJ = J; best = { x, y }; }
    };
    const dT = Math.hypot(tx - p.x, ty - p.y), was = p.clearTo;
    if (was && Math.hypot(was.x - p.x, was.y - p.y) > 0.25) tryAt(was.x, was.y, -0.3);       // keep going where I was going, unless somewhere is clearly better
    tryAt(p.x, p.y, 0.05);
    if (dT > 0.05) tryAt(p.x + (tx - p.x) * Math.min(1, 1 / dT), p.y + (ty - p.y) * Math.min(1, 1 / dT), -0.1);
    for (let k = 0; k < 16; k++) tryAt(p.x + 0.9 * Math.cos(k * Math.PI / 8), p.y + 0.9 * Math.sin(k * Math.PI / 8), 0);
    // nowhere better to go, and still in the way: that is every effort made
    p.boxed = best.x === p.x && best.y === p.y && hazard(p.x, p.y) > 1;
    return (p.clearTo = best);
  }

  movePlayers(scale) {
    for (const p of this.players) {
      const vmax = Math.min(p.vcap ?? Infinity, p.st.vmax * (0.62 + 0.38 * p.legs) * scale), a = p.st.accel * (0.7 + 0.3 * p.legs);
      let wx = 0, wy = 0;
      if (p.goto && this.t >= p.downUntil) {      // a player on the floor slides to a stop
        const dx = p.goto.x - p.x, dy = p.goto.y - p.y, d = Math.hypot(dx, dy);
        // a player who overruns brakes late and arrives on top of the ball
        if (d > 0.02) { const sp = Math.min(vmax, Math.sqrt(1.6 * a * d * (1 + 2 * p.st.overrun))); wx = dx / d * sp; wy = dy / d * sp; }
      }
      const ax = wx - p.vx, ay = wy - p.vy, am = Math.hypot(ax, ay), lim = a * DT;
      if (am > lim) { p.vx += ax / am * lim; p.vy += ay / am * lim; } else { p.vx = wx; p.vy = wy; }
      p.x = clamp(p.x + p.vx * DT, 0.3, W - 0.3); p.y = clamp(p.y + p.vy * DT, 0.4, L - 0.35);
      // legs: running empties them, the faster the more and the longer the rally the more; standing gives a little
      // back; part of it is gone until the break
      const v = Math.hypot(p.vx, p.vy), use = p.st.stamina * v * DT * 0.0032 * (0.35 + (v / p.st.vmax) ** 2) * (this.phase === 'rally' ? 1 + this.rally.shots / 8 : 1);
      p.run += v * DT;
      p.reserve = Math.max(0.45, p.reserve - use * 0.04);
      p.legs = v < 1 ? Math.min(p.reserve, p.legs + 0.022 * DT) : Math.max(0.05, p.legs - use);
    }
    // two bodies cannot share a floor: they stop each other
    const [a, b] = this.players;
    for (let pass = 0; pass < 2; pass++) {
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d >= 2 * BODY) break;
      const ux = d > 1e-6 ? dx / d : 1, uy = d > 1e-6 ? dy / d : 0, push = (2 * BODY - d) / 2 + 1e-4;
      const ax0 = a.x, ay0 = a.y, bx0 = b.x, by0 = b.y;
      a.x = clamp(a.x - ux * push, 0.3, W - 0.3); a.y = clamp(a.y - uy * push, 0.4, L - 0.35);
      b.x = clamp(b.x + ux * push, 0.3, W - 0.3); b.y = clamp(b.y + uy * push, 0.4, L - 0.35);
      // against a wall, the other one gives all of it
      const left = 2 * BODY - Math.hypot(b.x - a.x, b.y - a.y);
      if (left > 1e-6) { if (Math.hypot(a.x - ax0, a.y - ay0) < push * 0.9) { b.x += ux * left; b.y += uy * left; } else if (Math.hypot(b.x - bx0, b.y - by0) < push * 0.9) { a.x -= ux * left; a.y -= uy * left; } }
      const va = a.vx * ux + a.vy * uy, vb = b.vx * ux + b.vy * uy;
      if (va > 0) { a.vx -= va * ux; a.vy -= va * uy; }
      if (vb < 0) { b.vx -= vb * ux; b.vy -= vb * uy; }
      this.touchT = this.t;
    }
  }

  serve(p, intent) {
    const box = this.match.box, side = box === 'R' ? 'L' : 'R', hard = intent.kind === 'serve-hard';
    p.queued = null;
    const p0 = { x: this.ball.x, y: this.ball.y, z: hard ? 1.75 : 1.0 };
    const spec = tighten(stroke(hard ? 'serve-hard' : 'serve-lob', side, intent.pace ?? 0.5, p0), p.st.err);
    if (intent.x != null) spec.land.x = side === 'L' ? clamp(intent.x, 0.25, W / 2 - 0.5) : clamp(intent.x, W / 2 + 0.5, W - 0.25);
    if (intent.depth != null) spec.land.y = clamp(intent.depth, SHORT + 0.6, L - 0.7);
    this.phase = 'rally'; this.phaseT = 0;
    const o = { serve: box, loose: 0.05 + p.st.loose * 0.5, minWall: SERVICE + LINE + 0.15 };
    this.strike(p, p0, spec, this.aim(p, p0, spec, o), o);
  }

  // a rally stroke, from wherever the ball is now
  playShot(p) {
    const b = this.ball, q = p.queued, N = this.players[1 - p.id];
    const c = { x: b.x, y: b.y, z: b.z };
    // Rule 8.9: is there room to swing?
    const sw = swingSpace(N, c, p);
    if (sw) return this.askLet(p.id, 'swing', { prevented: sw === 2, atBall: true });
    const { spec, o, shot, stretch, dive } = this.shape(p, q, c, p.queuedAt);
    // Rule 8.11: is the front wall open to this shot?
    const hit = flightHits(c, shot.sol, N, !!spec.via);
    if (hit) return this.askLet(p.id, 'front', { wouldHit: hit, atBall: true });
    p.legs = Math.max(0.05, p.legs - 0.006 - 0.02 * Math.min(1, stretch));
    this.strike(p, c, spec, shot, o);
    if (dive) {
      // thrown full length at the ball: sliding on, down for a second, and the legs pay for it
      const dx = c.x - p.x, dy = c.y - p.y, d = Math.hypot(dx, dy) || 1;
      p.vx = dx / d * 3.2; p.vy = dy / d * 3.2; p.diveT = this.t; p.downUntil = this.t + DIVE_DOWN;
      p.legs = Math.max(0.05, p.legs - 0.16 * p.st.stamina); p.reserve = Math.max(0.45, p.reserve - 0.04 * p.st.stamina);
      this.stats.dives = (this.stats.dives || 0) + 1; this.last.dive = true;
      this.emit({ type: 'dive', player: p.id });
    }
  }

  // A stroke as it will leave the racket: the spec for the intent, how loose the player's position makes it, and
  // the solved launch. Nothing is changed and no dice are thrown, so it serves the preview as well as the shot.
  // `ahead`: the ball is still on its way to c, and the player to it; they are judged as they will be when it gets there.
  shape(p, q, c, queuedAt, ahead = false) {
    const intent = q.bot ? (p.think && p.think.best) || { kind: 'drive', side: 'S', pace: 0.5 } : q;
    const b = this.ball, stretch = ahead ? (p.plan.dive ? 1.1 : p.plan.lunge) : stretchOf(p, c), dive = !!(p.plan && p.plan.dive) && stretch > 1, v = ahead ? 0 : Math.hypot(p.vx, p.vy), sideGap = Math.min(c.x, W - c.x), backGap = L - c.y;
    // how loose the reply comes out: stretched or cramped, on the run, on tired legs, dug off a wall, or hurried by pace
    let loose = p.st.lungeCost * stretch + 0.25 * (v / p.st.vmax) ** 2 + 0.5 * (1 - p.legs) ** 2 + p.st.loose + 0.2 * p.st.overrun + 0.01 * speedOf(b)
      + (sideGap < 0.3 ? 0.5 * (1 - sideGap / 0.3) : 0) + (backGap < 0.5 ? 0.35 * (1 - backGap / 0.5) : 0)
      // hurried: got there with nothing in hand, so the racket is late and the feet are not set
      + (p.plan ? 0.5 * clamp((0.3 - p.plan.slack) / 0.3, 0, 1) : 0.3);
    // timing: a swing started as the ball arrives is the player's own; one made early is played for them, never perfectly
    // a half volley, taken just off the floor, is harder to keep down
    const half = !ahead && this.rally.floor === 1 && this.t - (this.floorT ?? -9) < HALF_VOLLEY;
    if (half) loose += 0.1;
    if (dive) loose = Math.max(loose, 1);
    let timed = false, timing = null;
    if (q.self) {
      const e = Math.abs(q.self.err), w = TIMING[this.o.timing] || TIMING.mine, grade = e <= w[0] ? 'Perfect' : e <= w[1] ? 'Good' : 'Loose';
      loose += grade === 'Perfect' ? -0.12 : grade === 'Good' ? 0.04 : 0.3; timed = true;
      timing = { err: q.self.err, raw: q.self.raw, grade };
    } else if (!q.bot) { if ((ahead ? p.plan.t : this.t) - queuedAt <= 0.18) { loose -= 0.12; timed = true; } else loose += 0.1; }
    const near = c.x < W / 2 ? 'L' : 'R';
    const side = intent.side === 'L' || intent.side === 'R' ? intent.side : near;
    let kind = intent.kind;
    if (kind === 'kill' && c.z < 0.25) kind = 'drive';
    const spec = tighten(stroke(kind, side, intent.pace ?? 0.5, c), p.st.err);
    if (intent.wall && !spec.via) { spec.wall = { x: clamp(intent.wall.x, 0.15, W - 0.15), z: clamp(intent.wall.z, this.o.tin + 0.06, FRONT_OUT - 0.15) }; spec.via = null; spec.fixed = true; delete spec.land; }
    // a boast aimed by the height on the side wall: the higher it is struck there, the higher it meets the front
    if ((spec.via === 'left' || spec.via === 'right') && intent.boastZ != null) spec.wall.z = clamp(intent.boastZ, this.o.tin + 0.15, 2.6);
    if (spec.land) {
      if (intent.x != null) spec.land.x = clamp(intent.x, 0.2, W - 0.2);
      if (intent.depth != null) spec.land.y = clamp(intent.depth, 0.6, L - 0.6);
      // the nick: the first bounce right where the floor meets the side wall, so the ball rolls out
      if (intent.nick) spec.land.x = side === 'L' ? BALL_R + 0.004 : W - BALL_R - 0.004;
    }
    const o = { loose, volley: this.rally.floor === 0, half, timed, stretch, timing };
    const shot = this.aim(p, c, spec, o);
    return { spec, o, shot, stretch, dive };
  }

  // The flight an intent would have if it were played now, for drawing: pts [[x, y, z], ...] every 12 cm with
  // the corners exact, `wall` where it meets the front wall, `land` its first bounce after that, `good` whether it
  // is up and in, and its name. The racket's scatter is not in it.
  preview(id, intent, timed = true) {
    // a swing made early stops the game before the ball arrives: the shot is shown from where it will be played
    const p = this.players[id], b = this.ball, ahead = !!p.plan && p.plan.t > this.t + 0.02 && !this.canHit(p), c = ahead ? { ...p.plan.c } : { x: b.x, y: b.y, z: b.z };
    const { spec, shot } = this.shape(p, intent, c, timed ? this.t : -9, ahead), sol = shot.sol;
    const ball = launch(c, sol.a, sol.b, sol.speed, sol.cut), r = new Rally(this.o.tin), pts = [[c.x, c.y, c.z]], ev = [];
    r.hit(id);
    let wall = null, land = null, last = pts[0];
    for (let i = 0; i < 240 * 4 && !r.over && !ball.rolling; i++) {
      ev.length = 0; stepBall(ball, DT, ev);
      for (const e of ev) {
        r.onEvent(e); pts.push(last = [e.x, e.y, e.z]);
        if (e.s === 'front' && !wall) wall = { x: e.x, z: e.z }; else if (e.s === 'floor' && wall && !land) land = { x: e.x, y: e.y, n: pts.length };
      }
      if (Math.hypot(ball.x - last[0], ball.y - last[1], ball.z - last[2]) >= 0.12) pts.push(last = [ball.x, ball.y, ball.z]);
    }
    return { pts, wall, land, good: !(r.over && r.over.winner !== id), call: r.over ? r.over.call : null, kind: spec.kind, name: shotName(spec.kind, c, sol.land, ahead ? p.plan.volley : this.rally.floor === 0, false, spec.via), from: c };
  }

  // solve the launch for a stroke, spoiled by as much as the player was in trouble
  aim(p, p0, spec, { serve = null, loose = 0, minWall = null } = {}) {
    const tin = this.o.tin, lam = clamp(loose, 0, 1.3);
    if (spec.kind === 'drive' || spec.kind === 'kill' || spec.kind === 'serve-hard') spec.speed *= p.st.pace;
    // a loose shot sits up: off the side wall, higher over the tin, with less weight
    if (spec.land && !serve) {
      const off = W / 2 - spec.land.x;
      spec.land.x += Math.sign(off) * Math.min(Math.abs(off), lam * 0.9);
      if (spec.kind === 'drop' || spec.kind === 'kill') spec.land.y += lam * 1.0;
      else spec.land.y = Math.max(4.4, spec.land.y - 1.8 * lam);     // a loose length falls short, there to be volleyed
      if (spec.kind === 'drive' || spec.kind === 'kill') spec.speed *= 1 - 0.2 * Math.min(1, lam);
    }
    if (spec.wall) spec.wall.z += (spec.fixed ? 0 : tin - TIN_WSF) + 0.35 * lam;
    return { sol: solveShot(p0, spec, tin, minWall ?? tin + spec.margin + 0.25 * lam), lam };
  }

  // the racket meets the ball
  strike(p, p0, spec, { sol, lam }, { serve = null, volley = false, half = false, timed = false, stretch = 0, timing = null } = {}) {
    const sig = scatter(p.st.err, lam);
    // timed early, the ball is met in front and pulled across; late, it is pushed to the near side wall and up
    const side = Math.sign(p0.x - W / 2) || 1, te = timing && !serve ? timing.err : 0;
    const a = sol.a + sig * this.gauss() + side * TIMING_TURN * te, b = sol.b + 0.7 * sig * this.gauss() + (te > 0 ? 0.3 * TIMING_TURN * te : 0), v = sol.speed * (1 + 0.03 * (1 + 2 * lam) * this.gauss());
    launch(p0, a, b, v, sol.cut, this.ball);
    this.rally.hit(p.id, serve);
    this.pred = predict(this.ball, this.rally); this.predT = this.t;
    this.flightGood = !(this.pred.over && this.pred.over.winner !== p.id);
    p.swingT = this.t; p.swingSide = this.ball.x >= p.x ? 1 : -1; p.swingKind = spec.kind; p.hitAt = { x: p0.x, y: p0.y, z: p0.z };
    if (serve) p.swingSide = serve === 'R' ? -1 : 1;
    p.cooldown = 0.3; p.queued = null; p.ringT = null; p.pin = null; p.think = null; p.plan = null; p.tap = null; p.impeded = 0; p.diveAsk = 0; p.diveOffer = false;
    // the other player's turn: a split step as the ball is struck, and the first step is quicker from a settled one
    const o = this.players[1 - p.id];
    o.plan = null; o.think = null; o.planT = 0; o.queued = null; o.ringT = null; o.pin = null; o.impeded = 0; o.lineBlocked = false; o.from = { x: o.x, y: o.y }; o.splitT = this.t; o.clearTo = null;
    p.clearT = 0; p.clearTo = null; p.boxed = false;
    o.diveRoll = Math.abs(Math.sin(this.t * 91.7 + o.id * 13.3) * 43758.5453) % 1;
    o.reactUntil = this.t + o.st.react * (1 + 0.6 * Math.min(1, Math.hypot(o.vx, o.vy) / 2.5)) + (serve ? 0 : 0.09 * p.st.hold * (1 - Math.min(1, lam)));    // a ball held and disguised is read late; not when it is scrambled back
    const kmh = v * 3.6;
    if (kmh > this.stats.top) this.stats.top = kmh;
    const Q = ['Perfect', 'Good', 'Loose', 'Scrambled'];
    let quality = serve ? '' : lam < 0.12 ? 'Perfect' : lam < 0.4 ? 'Good' : lam < 0.8 ? 'Loose' : 'Scrambled';
    if (quality && timing) quality = Q[Math.max(Q.indexOf(quality), Q.indexOf(timing.grade))];      // the worse of the position and the timing
    this.last = { player: p.id, name: shotName(spec.kind, p0, sol.land, volley, half, spec.via), kmh, half, quality, loose: lam, timed, stretch, target: sol.land, kind: spec.kind, timing: serve ? null : timing };
    this.emit({ type: 'hit', serve: !!serve, speed: v, x: p0.x, y: p0.y, z: p0.z, ...this.last });
  }

  // ---- Rule 8: a request for a let ----
  // The player due to play the ball stops and asks. `kind` and `seen` come from the game when it stopped the
  // swing itself (no room, or the ball would have hit the opponent); a bare request is judged on what is there.
  askLet(id, kind = null, seen = {}) {
    const r = this.rally;
    if (this.phase !== 'rally' || r.over || r.striker === id) return false;
    const S = this.players[id], N = this.players[1 - id], plan = S.plan, b = this.ball;
    const c = kind && kind !== 'access' ? { x: b.x, y: b.y, z: b.z } : plan ? plan.c : null;
    // the opponent is given credit for where they would have been when the ball was played
    const dt = plan && kind !== 'swing' && kind !== 'front' ? clamp(plan.t - this.t, 0, 0.5) : 0, at = { x: N.x + N.vx * dt, y: N.y + N.vy * dt };
    const acc = plan ? access(S, plan.stand, N, null) : { blocked: false };
    const sw = c ? swingSpace(at, c, kind === 'swing' ? S : plan ? plan.stand : S) : 0, fan = c ? inFan(at, c, BODY - 0.1) : false;
    if (!kind) kind = acc.blocked ? 'access' : sw ? 'swing' : fan ? 'front' : 'access';
    const vN = Math.hypot(N.vx, N.vy), toBall = c && vN > 0.01 ? (N.vx * (c.x - N.x) + N.vy * (c.y - N.y)) / (vN * (Math.hypot(c.x - N.x, c.y - N.y) || 1)) : 0;
    const f = {
      kind,
      interference: kind === 'access' ? acc.blocked || S.impeded > 0.05 : kind === 'swing' ? !!(seen.prevented != null || sw) : !!(seen.wouldHit || fan),
      // could the ball have been got back? A swing stopped at the ball could have been; otherwise the time lost to
      // the interference is given back
      good: !!seen.atBall || (!!plan && r.floor < 2 && plan.slack + S.impeded > -0.08),
      // every effort to clear: still in the follow-through, on the move and not towards the ball, with nowhere to
      // go, or setting off away from it (a player brought up short by the other's body has not stopped trying)
      effort: this.t - N.swingT < 0.45 || (vN > 0.9 && toBall < 0.5) || N.boxed || this.leaving(N, c),
      minimal: kind === 'access' && !!plan && plan.slack > 0.6 && S.impeded < 0.1,
      ownPath: kind === 'access' && !S.lineBlocked,
      prevented: seen.prevented ?? sw === 2,
      wouldHit: seen.wouldHit ?? (kind === 'front' && fan && inFan(at, c, -0.15) ? 'direct' : null),
    };
    const d = decide(f);
    this.finish(d.call === 'Stroke' ? id : d.call === 'No let' ? 1 - id : null, d.call, { s: 'player', x: N.x, y: N.y, z: 1 }, { rule: d.rule, why: d.why, asked: id, kind });
    return true;
  }

  // is this player trying to get away from a ball at c?
  leaving(N, c) {
    const g = N.goto; if (!g || !c) return false;
    const dx = g.x - N.x, dy = g.y - N.y, d = Math.hypot(dx, dy);
    return d > 0.3 && (dx * (c.x - N.x) + dy * (c.y - N.y)) / (d * (Math.hypot(c.x - N.x, c.y - N.y) || 1)) < 0.5;
  }

  // ---- Rule 9: the ball hits a player ----
  ballOnPlayer() {
    const r = this.rally, b = this.ball;
    if (b.rolling || b.z > HEAD || (r.front && r.floor > 1)) return;
    for (const q of this.players) {
      const own = q.id === r.striker;
      if (own && (!r.front || this.t - q.swingT < 0.25)) continue;          // the ball is leaving their racket
      // the player about to play it stands side on, the racket between them and the ball
      if (Math.hypot(b.x - q.x, b.y - q.y) > (r.front && !own ? 0.17 : BODY) + BALL_R) continue;
      const d = ballHit({ front: r.front, own, good: this.flightGood, direct: r.walls === 0 });
      return this.finish(d.winner === 'striker' ? r.striker : d.winner === 'other' ? 1 - r.striker : null, d.call, { s: 'player', x: b.x, y: b.y, z: b.z }, { rule: d.rule, why: d.why, hit: q.id });
    }
  }

  finish(winner, call, at, extra = {}) {
    const r = this.rally;
    this.phase = 'point'; this.phaseT = 0;
    for (const p of this.players) { p.goto = null; p.queued = null; p.ringT = null; p.pin = null; p.plan = null; p.think = null; p.tap = null; p.letOffer = null; p.diveOffer = false; }
    this.stats.rallies++; this.stats.longest = Math.max(this.stats.longest, r.shots);
    if (call === 'Let') this.stats.lets++; else if (call === 'Stroke') this.stats.strokes++; else if (call === 'No let') this.stats.noLets++;
    if (winner === null) {
      // a let: the rally is played again, the same server from the same box
      this.pending = { let: true };
      this.emit({ type: 'call', call, text: 'Yes, let', winner: null, at, shots: r.shots, ...extra });
      return;
    }
    const nick = !!(at && at.nick && call === 'Not up');
    const won = this.stats.won[winner]; won[call] = (won[call] || 0) + 1;
    const res = this.match.point(winner);
    this.pending = res;
    this.emit({ type: 'call', call, winner, at, shots: r.shots, nick, text: nick ? 'Nick!' : call, score: res.call, handOut: res.handOut, game: res.game, match: res.match, ...extra });
  }

  next() {
    const res = this.pending;
    if (this.phase === 'point' && res && res.match !== null && res.match !== undefined) { this.phase = 'over'; this.emit({ type: 'match', winner: res.match }); return; }
    if (this.phase === 'point' && res && res.game !== null && res.game !== undefined) {
      this.phase = 'break'; this.phaseT = 0; this.pending = null;
      for (const p of this.players) { p.reserve = Math.min(1, p.reserve + 0.12); p.legs = p.reserve; }
      this.emit({ type: 'game', winner: res.game, games: this.match.games.slice() });
      return;
    }
    for (const p of this.players) p.legs = Math.min(p.reserve, p.legs + 0.4);
    this.toServe();
  }
}
