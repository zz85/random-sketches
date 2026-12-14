// The match itself, with no drawing in it: two players, the ball, the marker and the score, advanced in
// fixed steps of 1/240 s. The page draws it and feeds it swings; `node --test` and the bots play it headless.
import { W, L, SHORT, LINE, SERVICE, TIN_WSF } from './court.js';
import { stepBall, makeBall, speedOf } from './physics.js';
import { Rally, Match } from './rules.js';
import { DT, solveShot, stroke, launch, shotName } from './shots.js';
import { predict, planIntercept, stretchOf, travelTime, scatter, Thinker, LUNGE } from './ai.js';

export { DT };

// How the players move: top speed and acceleration (a first step off a split step is about 6 m/s2), how long
// they take to read a shot, how far their shots scatter, and how far up the court they wait behind a short ball.
export const LEVELS = {
  easy: { label: 'Club', vmax: 4.2, accel: 5.2, react: 0.3, err: 2.2, loose: 0.28, smart: 0.2, aggression: 0.15, read: 0.2 },
  medium: { label: 'County', vmax: 4.6, accel: 6.3, react: 0.22, err: 1.4, loose: 0.1, smart: 0.7, aggression: 0.5, read: 0.38 },
  hard: { label: 'Pro', vmax: 5.1, accel: 7.3, react: 0.17, err: 0.95, loose: 0, smart: 0.97, aggression: 0.8, read: 0.45 },
};
export const HUMAN = { label: 'You', vmax: 4.7, accel: 6.5, react: 0.2, err: 1.15, loose: 0.04, smart: 0.8, aggression: 0.45, read: 0.38 };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const serveSpot = (box) => ({ x: box === 'R' ? W - 0.8 : 0.8, y: SHORT + 0.8 });
const receiveSpot = (box) => ({ x: box === 'R' ? 1.6 : W - 1.6, y: 7.6 });

export class Game {
  constructor(o = {}) {
    this.o = { tin: TIN_WSF, bestOf: 3, level: 'medium', bots: [false, true], assist: true, seed: (Math.random() * 2 ** 31) | 0, ...o };
    this.rnd = mulberry32(this.o.seed);
    this.t = 0; this.tick = 0; this.events = [];
    this.ball = makeBall();
    this.players = [0, 1].map((id) => {
      const bot = this.o.bots[id];
      return { id, bot, st: bot ? LEVELS[(this.o.levels && this.o.levels[id]) || this.o.level] : HUMAN, x: W / 2, y: 7, vx: 0, vy: 0, legs: 1, reserve: 1,
        goto: null, manual: null, tap: null, plan: null, planT: 0, reactUntil: 0, queued: null, queuedAt: 0, cooldown: 0, think: null, swingT: -9, swingSide: 1, swingKind: 'drive', run: 0 };
    });
    this.match = new Match({ bestOf: this.o.bestOf, server: this.o.server ?? (this.rnd() < 0.5 ? 0 : 1) });
    this.stats = { rallies: 0, longest: 0, top: 0, won: [{}, {}] };
    this.last = null;
    this.toServe(true);
  }
  gauss() { return (this.rnd() + this.rnd() + this.rnd() + this.rnd() - 2) * 1.732; }
  emit(e) { e.t = this.t; this.events.push(e); }

  toServe(snap = false) {
    this.phase = 'serve'; this.phaseT = 0; this.rally = new Rally(this.o.tin); this.pred = null; this.pending = null;
    this.serveAt = 1.5 + this.rnd() * 0.9;
    const s = this.match.server, box = this.match.box;
    for (const p of this.players) {
      p.goto = p.id === s ? serveSpot(box) : receiveSpot(box);
      p.plan = null; p.queued = null; p.think = null; p.tap = null;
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
  //           pace: 0..1, x: landing x (optional), depth: landing y (optional) }
  swing(id, intent) {
    const p = this.players[id];
    if (this.phase === 'serve') { if (this.match.server === id) { p.queued = intent; return true; } return false; }
    if (this.phase !== 'rally' || this.rally.striker === id) return false;
    p.queued = intent; p.queuedAt = this.t;
    return true;
  }
  move(id, x, y) { this.players[id].manual = x || y ? { x, y } : null; }
  goTo(id, x, y) { this.players[id].tap = { x: clamp(x, 0.3, W - 0.3), y: clamp(y, 0.4, L - 0.35) }; }

  canHit(p) {
    const r = this.rally, b = this.ball;
    return this.phase === 'rally' && !r.over && r.striker !== p.id && r.front && r.floor <= 1 && !b.rolling && p.cooldown <= 0 && b.z <= 2.6 && stretchOf(p, b) <= 1.25;
  }

  // ---- one step of 1/240 s ----
  step() {
    this.t += DT; this.phaseT += DT; this.tick++;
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
      if (this.phaseT > (this.phase === 'break' ? 3.2 : 1.9)) this.next();
    }
  }

  stepRally() {
    const r = this.rally, b = this.ball, turn = 1 - r.striker;
    for (const p of this.players) this.control(p, p.id === turn);
    this.movePlayers(1);
    // players do not stand in each other: whoever is not about to play gives way
    const [me, other] = [this.players[turn], this.players[1 - turn]];
    const dx = other.x - me.x, dy = other.y - me.y, d = Math.hypot(dx, dy);
    if (d < 0.75) { const k = (0.75 - d) / (d || 1); other.x = clamp(other.x + (d ? dx : 0.1) * k, 0.3, W - 0.3); other.y = clamp(other.y + (d ? dy : 0.1) * k, 0.4, L - 0.35); }
    if (me.queued && this.canHit(me) && (!me.plan || this.t >= me.plan.t - DT || me.plan.late)) this.playShot(me);
    const ev = [];
    stepBall(b, DT, ev);
    for (const e of ev) { r.onEvent(e); this.emit({ type: 'bounce', ...e }); }
    if (r.over) this.finish(r.over.winner, r.over.call, r.over.at);
  }

  // where a player wants to be, and (for the computer) what it means to play
  control(p, myTurn) {
    p.cooldown -= DT;
    const other = this.players[1 - p.id];
    if (myTurn && this.pred) {
      if (this.t >= p.planT) {
        p.planT = this.t + 0.08;
        const el = this.t - this.predT, vmax = p.st.vmax * (0.62 + 0.38 * p.legs), accel = p.st.accel * (0.7 + 0.3 * p.legs), old = p.plan;
        // a plan that can still be made is kept, so the player (and the ring on the ball) does not dither
        const keep = old && !old.late && old.t > this.t + 0.03
          && travelTime(Math.max(0, Math.hypot(old.stand.x - p.x, old.stand.y - p.y) - 0.3 - LUNGE), vmax, accel) <= old.t - this.t + 0.04;
        if (!keep) {
          const plan = planIntercept(this.pred, p, { vmax, accel }, el + Math.max(0, p.reactUntil - this.t), p.st.aggression);
          if (plan) plan.t += this.predT;
          p.plan = plan;
        }
      }
      const auto = p.bot || this.o.assist;
      if (auto && this.t >= p.reactUntil) p.goto = p.plan ? p.plan.stand : null;
      if (p.bot && p.plan) {
        // leave a ball that is going out or down by itself
        const leave = this.pred.over && this.pred.over.winner === p.id && p.st.smart > 0.3;
        p.queued = leave ? null : { bot: true };
        if ((!p.think || Math.hypot(p.think.c.x - p.plan.c.x, p.think.c.y - p.plan.c.y) > 1.2) && this.t >= p.reactUntil) p.think = new Thinker(p, other, p.plan.c, this.o.tin, this.rnd, p.plan.volley, p.plan.t - this.t);
        if (p.think && (this.tick & 3) === 0) p.think.step(clamp(p.st.loose + (p.plan.late ? 0.6 : 0), 0, 1));
      }
    } else if (p.bot || this.o.assist) {
      // back to the T, leaving the striker room to swing and the whole front wall to hit
      let x = W / 2, y = SHORT + 0.4;
      const c = other.plan && other.plan.c;
      if (c) {
        // the T moves a little with the ball: up the court behind a short one, a step across towards a wide one
        y -= p.st.read * Math.max(0, y - 1 - c.y); x += 0.6 * p.st.read * (c.x - x);
        const d = Math.hypot(x - c.x, y - c.y);
        if (d < 1.7) { const ux = x - c.x, uy = y - c.y + 0.6, u = Math.hypot(ux, uy) || 1; x = c.x + ux / u * 1.7; y = c.y + uy / u * 1.7; }
        if (y < c.y - 0.2) {
          // in front of the striker: stand outside the fan of lines from the ball to the two front corners
          const f = (c.y - y) / c.y, xl = c.x - f * (c.x - 0.2) - 0.7, xr = c.x + f * (W - 0.2 - c.x) + 0.7;
          if (x > xl && x < xr) x = (x - xl < xr - x ? xl : xr);
          if (x < 0.4 || x > W - 0.4) { x = clamp(x, 0.4, W - 0.4); y = Math.min(L - 0.5, c.y + 1.2); }   // no room beside it: get behind
        }
      }
      p.goto = { x: clamp(x, 0.4, W - 0.4), y: clamp(y, 0.6, L - 0.5) };
    } else p.goto = null;
    if (p.tap) p.goto = p.tap;
    if (p.manual) p.goto = { x: clamp(p.x + p.manual.x * 1.5, 0.3, W - 0.3), y: clamp(p.y + p.manual.y * 1.5, 0.4, L - 0.35) };
  }

  movePlayers(scale) {
    for (const p of this.players) {
      const vmax = p.st.vmax * (0.62 + 0.38 * p.legs) * scale, a = p.st.accel * (0.7 + 0.3 * p.legs);
      let wx = 0, wy = 0;
      if (p.goto) {
        const dx = p.goto.x - p.x, dy = p.goto.y - p.y, d = Math.hypot(dx, dy);
        if (d > 0.02) { const sp = Math.min(vmax, Math.sqrt(1.6 * a * d)); wx = dx / d * sp; wy = dy / d * sp; }
      }
      const ax = wx - p.vx, ay = wy - p.vy, am = Math.hypot(ax, ay), lim = a * DT;
      if (am > lim) { p.vx += ax / am * lim; p.vy += ay / am * lim; } else { p.vx = wx; p.vy = wy; }
      p.x = clamp(p.x + p.vx * DT, 0.3, W - 0.3); p.y = clamp(p.y + p.vy * DT, 0.4, L - 0.35);
      // legs: running empties them, the faster the more and the longer the rally the more; standing gives a little
      // back; part of it is gone until the break
      const v = Math.hypot(p.vx, p.vy), use = v * DT * 0.0032 * (0.35 + (v / p.st.vmax) ** 2) * (this.phase === 'rally' ? 1 + this.rally.shots / 8 : 1);
      p.run += v * DT;
      p.reserve = Math.max(0.45, p.reserve - use * 0.04);
      p.legs = v < 1 ? Math.min(p.reserve, p.legs + 0.022 * DT) : Math.max(0.05, p.legs - use);
    }
  }

  serve(p, intent) {
    const box = this.match.box, side = box === 'R' ? 'L' : 'R', hard = intent.kind === 'serve-hard';
    p.queued = null;
    const p0 = { x: this.ball.x, y: this.ball.y, z: hard ? 1.75 : 1.0 };
    const spec = stroke(hard ? 'serve-hard' : 'serve-lob', side, intent.pace ?? 0.5, p0);
    if (intent.x != null) spec.land.x = side === 'L' ? clamp(intent.x, 0.25, W / 2 - 0.5) : clamp(intent.x, W / 2 + 0.5, W - 0.25);
    if (intent.depth != null) spec.land.y = clamp(intent.depth, SHORT + 0.6, L - 0.7);
    this.phase = 'rally'; this.phaseT = 0;
    this.strike(p, p0, spec, { serve: box, loose: 0.05 + p.st.loose * 0.5, minWall: SERVICE + LINE + 0.15 });
  }

  // a rally stroke, from wherever the ball is now
  playShot(p) {
    const b = this.ball, q = p.queued;
    const intent = q.bot ? (p.think && p.think.best) || { kind: 'drive', side: 'S', pace: 0.5 } : q;
    const c = { x: b.x, y: b.y, z: b.z };
    const stretch = stretchOf(p, b), v = Math.hypot(p.vx, p.vy), sideGap = Math.min(b.x, W - b.x), backGap = L - b.y;
    // how loose the reply comes out: stretched, on the run, on tired legs, dug off a wall, or hurried by pace
    let loose = 0.9 * stretch + 0.25 * (v / p.st.vmax) ** 2 + 0.5 * (1 - p.legs) ** 2 + p.st.loose + 0.01 * speedOf(b)
      + (sideGap < 0.25 ? 0.35 * (1 - sideGap / 0.25) : 0) + (backGap < 0.5 ? 0.3 * (1 - backGap / 0.5) : 0);
    // timing: a swing started as the ball arrives is the player's own; one made early is played for them, never perfectly
    let timed = false;
    if (!q.bot) { if (this.t - p.queuedAt <= 0.18) { loose -= 0.12; timed = true; } else loose += 0.1; }
    const near = c.x < W / 2 ? 'L' : 'R';
    const side = intent.side === 'L' || intent.side === 'R' ? intent.side : near;
    let kind = intent.kind;
    if (kind === 'kill' && c.z < 0.25) kind = 'drive';
    const spec = stroke(kind, side, intent.pace ?? 0.5, c);
    if (spec.land) {
      if (intent.x != null) spec.land.x = clamp(intent.x, 0.2, W - 0.2);
      if (intent.depth != null) spec.land.y = clamp(intent.depth, 0.6, L - 0.6);
    }
    p.legs = Math.max(0.05, p.legs - 0.006 - 0.02 * Math.min(1, stretch));
    this.strike(p, c, spec, { loose, volley: this.rally.floor === 0, timed, stretch });
  }

  // the racket meets the ball: solve the launch for the stroke, then spoil it by as much as the player was in trouble
  strike(p, p0, spec, { serve = null, loose = 0, minWall = null, volley = false, timed = false, stretch = 0 } = {}) {
    const tin = this.o.tin, lam = clamp(loose, 0, 1.3);
    // a loose shot sits up: off the side wall, higher over the tin, with less weight
    if (spec.land && !serve) {
      const off = W / 2 - spec.land.x;
      spec.land.x += Math.sign(off) * Math.min(Math.abs(off), lam * 0.9);
      if (spec.kind === 'drop' || spec.kind === 'kill') spec.land.y += lam * 1.0;
      else spec.land.y = Math.max(4.4, spec.land.y - 1.8 * lam);     // a loose length falls short, there to be volleyed
      if (spec.kind === 'drive' || spec.kind === 'kill') spec.speed *= 1 - 0.2 * Math.min(1, lam);
    }
    if (spec.wall) spec.wall.z += tin - TIN_WSF + 0.35 * lam;
    const sol = solveShot(p0, spec, tin, minWall ?? tin + spec.margin + 0.25 * lam);
    const sig = scatter(p.st.err, lam);
    const a = sol.a + sig * this.gauss(), b = sol.b + 0.7 * sig * this.gauss(), v = sol.speed * (1 + 0.03 * (1 + 2 * lam) * this.gauss());
    launch(p0, a, b, v, sol.cut, this.ball);
    this.rally.hit(p.id, serve);
    this.pred = predict(this.ball, this.rally); this.predT = this.t;
    p.swingT = this.t; p.swingSide = this.ball.x >= p.x ? 1 : -1; p.swingKind = spec.kind;
    if (serve) p.swingSide = serve === 'R' ? -1 : 1;
    p.cooldown = 0.3; p.queued = null; p.think = null; p.plan = null; p.tap = null;
    const o = this.players[1 - p.id];
    o.plan = null; o.think = null; o.planT = 0; o.reactUntil = this.t + o.st.react; o.queued = null;
    const kmh = v * 3.6;
    if (kmh > this.stats.top) this.stats.top = kmh;
    const quality = serve ? '' : lam < 0.12 ? 'Perfect' : lam < 0.4 ? 'Good' : lam < 0.8 ? 'Loose' : 'Scrambled';
    this.last = { player: p.id, name: shotName(spec.kind, p0, sol.land, volley), kmh, quality, loose: lam, timed, stretch, target: sol.land, kind: spec.kind };
    this.emit({ type: 'hit', serve: !!serve, speed: v, x: p0.x, y: p0.y, z: p0.z, ...this.last });
  }

  finish(winner, call, at) {
    const r = this.rally;
    this.phase = 'point'; this.phaseT = 0;
    for (const p of this.players) { p.goto = null; p.queued = null; p.plan = null; p.think = null; p.tap = null; }
    this.stats.rallies++; this.stats.longest = Math.max(this.stats.longest, r.shots);
    const nick = !!(at && at.nick && call === 'Not up');
    const won = this.stats.won[winner]; won[call] = (won[call] || 0) + 1;
    const res = this.match.point(winner);
    this.pending = res;
    this.emit({ type: 'call', call, winner, at, shots: r.shots, nick, text: nick ? 'Nick!' : call, score: res.call, handOut: res.handOut, game: res.game, match: res.match });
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
