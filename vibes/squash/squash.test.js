// node --test squash.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { W, L, SHORT, BOX, FRONT_OUT, BACK_OUT, SERVICE, TIN_WSF, CEIL, BALL_R, sideOut, floorLines } from './court.js';
import { stepBall, makeBall, cor, DRAG } from './physics.js';
import { Rally, Match } from './rules.js';
import { DT, solveShot, stroke, launch } from './shots.js';
import { predict, planIntercept } from './ai.js';
import { Game, LEVELS } from './game.js';

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} ${a} vs ${b}`);
const ev = (s, x, y, z, nick = false) => ({ s, x, y, z, vn: 5, nick });

test('the court is the WSF singles court', () => {
  assert.equal(W, 6.4); assert.equal(L, 9.75);
  near(Math.hypot(W, L), 11.665, 0.003, 'diagonal (the specification gives 11665 mm)');
  near(SHORT, 5.49, 1e-9, 'back edge of the short line from the front wall');
  near(L - SHORT, 4.26, 1e-9, 'short line to back wall');
  assert.equal(FRONT_OUT, 4.57); assert.equal(BACK_OUT, 2.13); assert.equal(SERVICE, 1.78); assert.equal(TIN_WSF, 0.48); assert.equal(BOX, 1.6);
  near(sideOut(0), 4.57, 1e-9); near(sideOut(L), 2.13, 1e-9); near(sideOut(L / 2), 3.35, 1e-9);
  assert.equal(floorLines().length, 6);
});

test('the ball: WSF bounce test and a dead bounce at pace', () => {
  // dropped from 254 cm at match temperature a double yellow dot rebounds between a quarter and a third
  const b = makeBall(); b.z = 2.54; const e = []; let top = 0;
  for (let i = 0; i < 3000 && e.length < 2; i++) { stepBall(b, DT, e); if (e.length === 1) top = Math.max(top, b.z); }
  assert.ok(top / 2.54 > 0.26 && top / 2.54 < 0.30, `rebound ${(top / 2.54 * 100).toFixed(1)} %`);
  near(cor(25), 0.35, 0.02, 'restitution at 25 m/s');
  assert.ok(cor(40) < cor(10), 'the harder it is hit the less it gives back');
  near(DRAG, 0.0148, 0.0005, 'drag constant');
});

test('the ball stays in the court and comes to rest', () => {
  const b = launch({ x: 1, y: 8, z: 1 }, 0.5, 0.3, 45, 0.1), e = [];
  for (let i = 0; i < 240 * 20; i++) {
    stepBall(b, DT, e);
    assert.ok(b.x >= BALL_R - 1e-6 && b.x <= W - BALL_R + 1e-6 && b.y >= BALL_R - 1e-6 && b.y <= L - BALL_R + 1e-6 && b.z >= BALL_R - 1e-6 && b.z <= CEIL, `inside at step ${i}`);
    assert.ok(Number.isFinite(b.x + b.y + b.z + b.vx + b.vy + b.vz + b.wx + b.wy + b.wz));
  }
  assert.ok(b.rolling && Math.hypot(b.vx, b.vy) < 0.05, 'at rest on the floor');
});

test('backspin makes the ball die off the front wall', () => {
  const land = (cut) => { const b = launch({ x: 3.2, y: 5, z: 0.6 }, 0, 0.12, 20, cut), e = []; for (let i = 0; i < 2000; i++) { stepBall(b, DT, e); const f = e.find((q) => q.s === 'floor'); if (f) return f.y; } return NaN; };
  assert.ok(land(0.4) < land(0) - 0.05, `${land(0.4)} < ${land(0)}`);
});

test('shots land where they are aimed', () => {
  const tin = TIN_WSF;
  for (const [p0, kind, side] of [[{ x: 5.6, y: 7.5, z: 0.6 }, 'drive', 'R'], [{ x: 5.6, y: 7.5, z: 0.6 }, 'drive', 'L'], [{ x: 4.5, y: 4, z: 0.5 }, 'drop', 'R'], [{ x: 5, y: 2, z: 0.3 }, 'lob', 'L'], [{ x: 1.5, y: 6.5, z: 0.5 }, 'kill', 'L']]) {
    const spec = stroke(kind, side, 0.5, p0), s = solveShot(p0, spec, tin, tin + spec.margin);
    assert.ok(s.ok, `${kind} ${side} solves`);
    assert.ok(s.wall.z > tin && s.wall.z < FRONT_OUT, `${kind} is up and in`);
    near(s.land.x, spec.land.x, 0.06, `${kind} ${side} line`);
    if (kind === 'drive' || kind === 'lob') near(s.land.y, spec.land.y, 0.1, `${kind} ${side} length`);   // a drop or kill is as short as the tin allows
  }
  const d = solveShot({ x: 5.6, y: 7.5, z: 0.6 }, stroke('drive', 'R', 0.5), tin);
  assert.ok(d.land.y > SHORT + 1, 'a drive is a length');
  const dr = solveShot({ x: 4.5, y: 4, z: 0.5 }, stroke('drop', 'R', 0.3, { y: 4 }), tin);
  assert.ok(dr.land.y < 1.6 && dr.wall.z < tin + 0.4, 'a drop is short and low');
});

test('a boast goes by the side wall to the front', () => {
  const p0 = { x: 5.6, y: 8, z: 0.5 }, spec = stroke('boast', 'R', 0.5, p0), s = solveShot(p0, spec, TIN_WSF);
  assert.ok(s.ok);
  const b = launch(p0, s.a, s.b, s.speed, s.cut), e = [];
  for (let i = 0; i < 800 && e.length < 3; i++) stepBall(b, DT, e);
  assert.equal(e[0].s, 'right'); assert.equal(e[1].s, 'front');
  assert.ok(e[1].z > TIN_WSF && e[1].x < W / 2, 'up, in the far half of the front wall');
});

test('marker: down, out, not up', () => {
  let r = new Rally(0.48); r.hit(0); r.onEvent(ev('front', 3, 0, 0.47)); assert.deepEqual([r.over.call, r.over.winner], ['Down', 1]);
  r = new Rally(0.43); r.hit(0); r.onEvent(ev('front', 3, 0, 0.47)); assert.equal(r.over, null, 'good over the 17 inch tin');
  r = new Rally(0.48); r.hit(0); r.onEvent(ev('floor', 3, 2, 0.02)); assert.equal(r.over.call, 'Down', 'floor before the front wall');
  r = new Rally(0.48); r.hit(1); r.onEvent(ev('front', 3, 0, 4.57)); assert.deepEqual([r.over.call, r.over.winner], ['Out', 0], 'the line is out');
  r = new Rally(0.48); r.hit(0); r.onEvent(ev('right', W, 4.875, 3.36)); assert.equal(r.over.call, 'Out', 'above the side line');
  r = new Rally(0.48); r.hit(0); r.onEvent(ev('right', W, 4.875, 3.3)); assert.equal(r.over, null, 'below the side line');
  r = new Rally(0.48); r.hit(0); r.onEvent(ev('front', 3, 0, 1)); r.onEvent(ev('back', 3, L, 2.2)); assert.equal(r.over.call, 'Out', 'above the back line');
  r = new Rally(0.48); r.hit(0); r.onEvent(ev('ceil', 3, 3, CEIL)); assert.equal(r.over.call, 'Out');
  r = new Rally(0.48); r.hit(0); r.onEvent(ev('left', 0, 3, 1)); r.onEvent(ev('front', 3, 0, 1)); r.onEvent(ev('floor', 3, 4, 0.02)); assert.equal(r.over, null, 'a boast and one bounce is good');
  r.onEvent(ev('floor', 3, 6, 0.02)); assert.deepEqual([r.over.call, r.over.winner], ['Not up', 0], 'second bounce');
  r = new Rally(0.48); r.hit(0); r.onEvent(ev('front', 3, 0, 1)); r.onEvent(ev('floor', 3, 4, 0.02)); r.onEvent(ev('front', 3, 0, 0.2)); assert.equal(r.over, null, 'the tin does not count after the bounce');
});

test('marker: the serve', () => {
  const serve = (events, box = 'R') => { const r = new Rally(0.48); r.hit(0, box); for (const e of events) r.onEvent(e); return r.over; };
  assert.equal(serve([ev('front', 3, 0, 1.7)]).call, 'Fault', 'under the service line');
  assert.equal(serve([ev('front', 3, 0, 1.83)]).call, 'Fault', 'on the service line');
  assert.equal(serve([ev('front', 3, 0, 2.5), ev('floor', 1, 7, 0.02)]), null, 'good serve from the right box');
  assert.equal(serve([ev('front', 3, 0, 2.5), ev('left', 0, 6, 1), ev('floor', 1, 7, 0.02)]), null, 'side wall after the front is good');
  assert.equal(serve([ev('left', 0, 2, 2.5), ev('front', 3, 0, 2.5)]).call, 'Fault', 'side wall first');
  assert.equal(serve([ev('front', 3, 0, 2.5), ev('floor', 1, 5.0, 0.02)]).call, 'Fault', 'short');
  assert.equal(serve([ev('front', 3, 0, 2.5), ev('floor', 1, SHORT, 0.02)]).call, 'Fault', 'on the short line');
  assert.equal(serve([ev('front', 3, 0, 2.5), ev('floor', 4, 7, 0.02)]).call, 'Fault', 'own side');
  assert.equal(serve([ev('front', 3, 0, 2.5), ev('floor', W / 2, 7, 0.02)]).call, 'Fault', 'on the half-court line');
  assert.equal(serve([ev('front', 3, 0, 2.5), ev('floor', 5, 7, 0.02)], 'L'), null, 'good serve from the left box');
});

test('scoring: a point a rally to 11, two clear, the winner serves', () => {
  const m = new Match({ bestOf: 3, server: 0 });
  assert.equal(m.box, 'R');
  let r = m.point(0); assert.equal(r.handOut, false); assert.equal(m.box, 'L'); assert.equal(r.call, '1, love');
  r = m.point(1); assert.equal(r.handOut, true); assert.equal(m.server, 1); assert.equal(m.box, 'R'); assert.equal(r.call, 'Hand out, 1 all');
  for (let i = 0; i < 9; i++) m.point(0);   // 10-1 to player 0
  assert.ok(/game ball/.test(m.call()));
  for (let i = 0; i < 9; i++) r = m.point(1); // 10-10
  assert.deepEqual(m.points, [10, 10]); assert.ok(/must win by two/.test(r.call));
  r = m.point(1); assert.equal(r.game, null, '11-10 is not a game');
  r = m.point(1); assert.equal(r.game, 1); assert.deepEqual(m.games, [0, 1]); assert.deepEqual(m.points, [0, 0]); assert.equal(m.server, 1);
  for (let i = 0; i < 10; i++) m.point(1);
  assert.ok(/match ball/.test(m.call()));
  r = m.point(1); assert.equal(r.match, 1); assert.equal(m.winner, 1); assert.deepEqual(m.history, [[10, 12], [0, 11]]);
});

test('reading the ball: a good length is reachable, a dying drop from the back is not', () => {
  const st = LEVELS.medium, tin = TIN_WSF;
  const fly = (p0, kind, side) => { const spec = stroke(kind, side, 0.5, p0), s = solveShot(p0, spec, tin, tin + spec.margin), r = new Rally(tin); r.hit(0); return predict(launch(p0, s.a, s.b, s.speed, s.cut), r); };
  const drive = fly({ x: 5.6, y: 7.5, z: 0.6 }, 'drive', 'R');
  assert.equal(drive.over.call, 'Not up'); assert.equal(drive.over.winner, 0);
  const plan = planIntercept(drive, { x: 3.2, y: 5.9 }, st, st.react);
  assert.ok(plan && !plan.late, 'from the T the drive can be had');
  const drop = fly({ x: 5, y: 2.5, z: 0.5 }, 'drop', 'R');
  const far = planIntercept(drop, { x: 0.8, y: 9 }, st, st.react);
  assert.ok(!far || far.late, 'from the far back corner the drop cannot');
});

const play = (o, onStep) => {
  const g = new Game(o), log = { rallies: 0, shots: 0, calls: {}, hits: [0, 0] };
  for (let i = 0; g.phase !== 'over' && i < 240 * 60 * 90; i++) {
    if (onStep) onStep(g);
    g.step();
    for (const e of g.events) {
      if (e.type === 'call') { log.rallies++; log.shots += e.shots; log.calls[e.call] = (log.calls[e.call] || 0) + 1; }
      if (e.type === 'hit') { log.hits[e.player]++; assert.ok(Number.isFinite(e.speed) && e.speed > 3 && e.speed < 75, `speed ${e.speed}`); }
    }
    g.events.length = 0;
    const b = g.ball;
    if (i % 60 === 0) assert.ok(Number.isFinite(b.x + b.y + b.z) && b.x > 0 && b.x < W && b.y > 0 && b.y < L && g.players.every((p) => p.x > 0.2 && p.x < W - 0.2 && p.y > 0.3 && p.y < L - 0.3), 'everything stays on court');
  }
  return { g, log };
};

test('a whole match between two computers', () => {
  const { g, log } = play({ bots: [true, true], level: 'medium', bestOf: 3, seed: 7 });
  assert.equal(g.phase, 'over');
  assert.ok(g.match.games[g.match.winner] === 2);
  for (const h of g.match.history) assert.ok(Math.max(...h) >= 11 && Math.abs(h[0] - h[1]) >= 2, `game ${h}`);
  const per = log.shots / log.rallies;
  assert.ok(per > 4 && per < 40, `${per.toFixed(1)} shots a rally`);
  assert.ok(log.calls['Not up'] > 0, 'rallies are won as well as lost');
  assert.ok(g.stats.top > 110 && g.stats.top < 250, `top speed ${g.stats.top.toFixed(0)} km/h`);
});

test('the better computer wins', () => {
  let wins = 0;
  for (let s = 0; s < 3; s++) { const { g } = play({ bots: [true, true], levels: ['easy', 'hard'], bestOf: 1, seed: 20 + s }); if (g.match.winner === 1) wins++; }
  assert.equal(wins, 3);
});

test('a person, through swing(), can rally with and beat the Club player', () => {
  // swings in the last tenth of a second, drives to a length and drops when the ball is short
  const { g, log } = play({ bots: [false, true], level: 'easy', bestOf: 1, seed: 5, assist: true }, (g) => {
    const p = g.players[0];
    if (g.phase === 'serve' && g.match.server === 0 && !p.queued) g.swing(0, { kind: 'serve-lob', pace: 0.5 });
    if (g.phase === 'rally' && g.rally.striker === 1 && p.plan && !p.queued && g.t > p.plan.t - 0.1) g.swing(0, p.plan.c.y < 4 ? { kind: 'drop', side: 'S', pace: 0.3 } : { kind: 'drive', side: g.players[1].x > W / 2 ? 'L' : 'R', pace: 0.7 });
  });
  assert.equal(g.phase, 'over');
  assert.ok(log.hits[0] > 20, `${log.hits[0]} shots played`);
  assert.equal(g.match.winner, 0, `score ${g.match.history}`);
});

test('a person who never swings loses every rally; without auto-run they stand still', () => {
  const g = new Game({ bots: [false, true], level: 'easy', bestOf: 1, seed: 3, assist: false, server: 1 });
  let calls = 0, moved = 0, at = null;
  for (let i = 0; i < 240 * 30 && calls < 2; i++) {
    g.step();
    const p = g.players[0];
    if (g.phase === 'rally') { at = at || { x: p.x, y: p.y }; moved = Math.max(moved, Math.hypot(p.x - at.x, p.y - at.y)); } else at = null;
    for (const e of g.events) if (e.type === 'call') { calls++; assert.equal(e.winner, 1); }
    g.events.length = 0;
  }
  assert.equal(calls, 2);
  assert.ok(moved < 0.8, `moved ${moved.toFixed(2)} m in the rallies`);
});

// Timing it yourself: play a human (player 0) against the computer, swinging `off` seconds from the ideal moment
// of contact on each ball that comes, and collect what came of the swings.
function selfTimed(timing, off, seconds = 90, seed = 7) {
  const g = new Game({ bots: [false, true], seed, timing, server: 1, autoDive: false }), out = { hits: [], whiffs: [] };
  for (let i = 0; i < 240 * seconds && g.phase !== 'over'; i++) {
    const p = g.players[0];
    if (g.phase === 'serve' && g.match.server === 0 && !p.queued) g.swing(0, { kind: 'serve-lob', pace: 0.5 });
    const ideal = g.idealT(p);
    if (g.phase === 'rally' && g.rally.striker === 1 && ideal != null && !p.queued && p.cooldown <= 0 && !p.tried && !(p.plan && p.plan.dive) && g.t >= ideal + off) { p.tried = ideal; g.swing(0, { kind: 'drive', side: 'S', pace: 0.6 }); }
    if (p.tried && g.rally.striker === 0) p.tried = 0;
    g.step();
    for (const e of g.events) { if (e.type === 'hit' && e.player === 0 && !e.serve) out.hits.push(e); if (e.type === 'whiff') out.whiffs.push(e); }
    g.events.length = 0;
  }
  return out;
}

test('timing it yourself: on time is Perfect, a little off is graded, far off misses', () => {
  const on = selfTimed('mine', 0);
  assert.ok(on.hits.length >= 8, `hits ${on.hits.length}`);
  assert.ok(on.hits.every((e) => e.timing && Math.abs(e.timing.err) < 0.01 && e.timing.grade === 'Perfect'), JSON.stringify(on.hits.map((e) => e.timing)));
  const late = selfTimed('mine', 0.07);
  assert.ok(late.hits.length >= 5 && late.hits.every((e) => e.timing.grade === 'Good' && e.timing.err > 0.06), JSON.stringify(late.hits.map((e) => e.timing)));
  assert.ok(late.hits.every((e) => e.quality !== 'Perfect'), 'the worse of position and timing');
  const strict = selfTimed('strict', 0.07);
  assert.ok(strict.hits.length >= 3 && strict.hits.every((e) => e.timing.grade === 'Loose'), JSON.stringify(strict.hits.map((e) => e.timing)));
  const early = selfTimed('mine', -0.3, 30);
  assert.ok(early.whiffs.length >= 3 && early.hits.length === 0, `whiffs ${early.whiffs.length}, hits ${early.hits.length}`);
  assert.ok(early.whiffs.every((e) => e.err < -0.15));
});

test('timing it yourself: early pulls the ball across, late pushes it down the near wall', () => {
  // the same ball, struck with a timing error and without, from the right of the court
  const side = (err) => {
    const g = new Game({ bots: [false, true], seed: 3, timing: 'mine' }), p = g.players[0], p0 = { x: 4.6, y: 7.5, z: 0.6 };
    g.phase = 'rally'; g.gauss = () => 0;
    const spec = stroke('drive', 'R', 0.6, p0), shot = g.aim(p, p0, spec, { loose: 0 });
    g.strike(p, p0, spec, shot, { timing: err == null ? null : { err, grade: 'Good' } });
    return Math.atan2(g.ball.vx, -g.ball.vy);
  };
  const a0 = side(null);
  assert.ok(side(-0.05) < a0 - 0.08, 'early: further to the left, across the court');
  assert.ok(side(0.05) > a0 + 0.08, 'late: further to the right, the near wall');
});

test('assisted timing is unchanged: an early swing waits for the ball', () => {
  const r = selfTimed('assist', -0.3, 40);
  assert.ok(r.whiffs.length === 0 && r.hits.length >= 3 && r.hits.every((e) => !e.timing));
});

// Assisted, with the release picking the contact: swing `d` s after each of the opponent's strokes
function picked(d, seconds = 150) {
  const g = new Game({ bots: [false, true], seed: 11, pick: true, server: 1 }), c = { soon: 0, volley: 0, half: 0, ground: 0 };
  let hitT = null, tried = false;
  for (let i = 0; i < 240 * seconds && g.phase !== 'over'; i++) {
    const p = g.players[0];
    if (g.phase === 'serve' && g.match.server === 0 && !p.queued) g.swing(0, { kind: 'serve-lob', pace: 0.5 });
    if (g.phase === 'rally' && g.rally.striker === 1 && hitT != null && !tried && g.t >= hitT + d && p.cooldown <= 0) { tried = true; g.swing(0, { kind: 'drive', side: 'S', pace: 0.6 }); }
    g.step();
    for (const e of g.events) {
      if (e.type === 'hit' && e.player === 1) { hitT = g.t; tried = false; } else if (e.type === 'hit' && !e.serve) c[/^Volley/.test(e.name) ? 'volley' : e.half ? 'half' : 'ground']++;
      if (e.type === 'whiff' && e.assist) { c.soon++; tried = false; hitT = g.t - d + 0.4; }
    }
    g.events.length = 0;
  }
  return c;
}

test('assisted: the release picks the contact: too soon swings at nothing, in the air a volley, later off the floor', () => {
  const soon = picked(0.1), air = picked(0.7), late = picked(1.9);
  assert.ok(soon.soon >= 10, JSON.stringify(soon));
  assert.ok(air.volley + air.half > 0 && air.volley / (air.volley + air.half + air.ground) > 0.25, JSON.stringify(air));
  assert.ok(late.volley === 0 && late.ground >= 5 && late.soon <= 1, JSON.stringify(late));
  assert.ok(air.half > 0, 'a half volley among them');
});

test('Aim swipes: the marker on the court picks the shot, the speed its weight', async () => {
  const { readAim } = await import('./swipeaim.js');
  const r = (dx, dy, secs, x0 = 1.5) => { const s = readAim(dx, dy, secs, 800, x0, 0.48, true); return s && `${s.kind}:${s.zone}`; };
  assert.equal(r(2, 3, 0.1), null, 'a tap');
  assert.equal(r(0, -60, 0.04), 'kill:tin', 'a short quick flick up: just over the tin, a kill');
  assert.equal(r(0, -60, 0.3), 'drop:tin', 'the same, slow: a drop');
  assert.equal(r(0, -160, 0.12), 'drive:mid');
  assert.equal(r(0, -320, 0.3), 'lob:high');
  assert.equal(r(-80, -50, 0.04), 'kill:nick', 'low into the near front corner');
  assert.equal(r(-80, -50, 0.3), 'drop:nick');
  assert.equal(r(-200, -100, 0.12), 'boast:side', 'past the corner: the side wall');
  assert.equal(r(500, -100, 0.12), 'boast:side', 'all the way across: the far wall');
  assert.equal(r(10, 120, 0.15), 'backwall:back', 'down: the back wall');
  // a drive goes on the line it is aimed on: straight ahead lands down the near wall, aimed across lands across
  assert.ok(readAim(0, -160, 0.12, 800, 1.2).intent.x < 1.5 && readAim(260, -160, 0.12, 800, 1.2).intent.x > 4);
  // snap off: a narrower nick, and a lean over the wall's foot is a boast at once
  assert.equal(readAim(-70, -50, 0.04, 800, 1.5, 0.48, false).zone, 'tin');
  assert.equal(readAim(-70, -50, 0.04, 800, 1.5, 0.48, true).zone, 'nick');
});

test('a kill aimed into the nick lands where the floor meets the side wall', () => {
  // struck clean (aim() takes the spec as shape() makes it, before any looseness moves it off the wall)
  const g = new Game({ bots: [false, true], seed: 3 }), p = g.players[0], c = { x: 4.5, y: 5, z: 0.6 };
  g.phase = 'rally'; g.aim = (pl, p0, spec) => ({ spec });
  const land = (it) => g.shape(p, { kind: 'kill', side: 'L', pace: 0.6, untimed: true, ...it }, c, 0).spec.land.x;
  near(land({ nick: true, depth: 2.2 }), BALL_R, 0.01, 'the nick');
  assert.ok(land({}) > 0.2, 'a kill not aimed at the nick keeps off the wall');
});
