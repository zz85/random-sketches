// node --test interference.test.js
// Rules 8 and 9 (World Squash Rules of Singles Squash 2025): the geometry, the Referee's decisions, bodies that
// cannot pass through each other, and the profiles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { W, L } from './court.js';
import { predict } from './ai.js';
import { solveShot, stroke } from './shots.js';
import { BODY, inFan, swingSpace, access, flightHits, decide, ballHit } from './interference.js';
import { PLAYERS, OPPONENTS, SELVES, profile, bars } from './players.js';
import { Game, DIVE_DOWN } from './game.js';
import { NX, NY, CELL } from './stats.js';
import { FRONT_OUT, CEIL } from './court.js';

test('8.1.4 the front wall: who is in the fan', () => {
  const c = { x: 5.9, y: 8.0 };                                       // a ball in the back right corner
  assert.equal(inFan({ x: 3.2, y: 5.5 }, c), false, 'a player on the T is clear of it');
  assert.equal(inFan({ x: 5.0, y: 5.5 }, c), true, 'a player in front of the striker is in it');
  assert.equal(inFan({ x: 3.2, y: 8.5 }, c), false, 'a player behind the ball is not');
  assert.equal(inFan({ x: 3.2, y: 5.0 }, { x: 3.2, y: 6.5 }), true, 'in front of a ball in the middle there is nowhere to stand');
});

test('8.1.3 room to swing', () => {
  const c = { x: 6.0, y: 7.5 }, s = { x: 5.0, y: 7.3 };
  assert.equal(swingSpace({ x: 3.2, y: 5.9 }, c, s), 0, 'the T is clear');
  assert.equal(swingSpace({ x: 5.9, y: 8.2 }, c, s), 2, 'behind the ball on the wall: the backswing is prevented');
  assert.equal(swingSpace({ x: 5.45, y: 8.4 }, c, s), 1, 'near the line of the swing: affected');
  assert.equal(swingSpace({ x: 4.4, y: 7.3 }, c, s), 0, 'close behind the striker, away from the ball, is no interference');
  assert.equal(swingSpace({ x: 5.5, y: 7.2 }, c, s), 2, 'between the striker and the ball');
});

test('8.1.2 access: a player ahead on the line holds the striker up', () => {
  const s = { x: 3.2, y: 5.9 }, to = { x: 5.2, y: 7.9 };
  assert.equal(access(s, to, { x: 3.8, y: 6.5 }).blocked, true);
  assert.equal(access(s, to, { x: 2.4, y: 6.6 }).blocked, false, 'beside the line');
  assert.equal(access(s, to, { x: 2.8, y: 5.4 }).blocked, false, 'behind the striker');
  assert.equal(access({ x: 5.0, y: 7.7 }, to, { x: 5.3, y: 8.0 }).blocked, false, 'already there');
});

test('8.11 would the ball have hit them', () => {
  const c = { x: 3.2, y: 6.5, z: 0.6 }, sol = solveShot(c, stroke('drive', 'R', 0.5, c), 0.48);
  assert.equal(flightHits(c, sol, { x: 5.9, y: 8.5 }), null, 'a player behind is safe');
  const b = solveShot(c, stroke('boast', 'R', 0.5, c), 0.48);
  // somebody standing where the drive passes one metre out
  const dir = { x: Math.sin(sol.a), y: -Math.cos(sol.a) };
  assert.equal(flightHits(c, sol, { x: c.x + dir.x, y: c.y + dir.y }), 'direct');
  assert.equal(flightHits(c, b, { x: c.x + Math.sin(b.a), y: c.y - Math.cos(b.a) }, true), 'side', 'in the way of a boast is a let, not a stroke');
});

test('the Referee: Rule 8 line by line', () => {
  const d = (f) => { const r = decide({ kind: 'access', interference: true, good: true, effort: true, ...f }); return `${r.call} ${r.rule}`; };
  assert.equal(d({ interference: false }), 'No let 8.6.1');
  assert.equal(d({ good: false }), 'No let 8.6.2');
  assert.equal(d({ minimal: true }), 'No let 8.6.4');
  assert.equal(d({ ownPath: true }), 'No let 8.8.2');
  assert.equal(d({ effort: false }), 'Stroke 8.6.5');
  assert.equal(d({}), 'Let 8.6.6');
  assert.equal(d({ kind: 'swing', prevented: false }), 'Let 8.9.1');
  assert.equal(d({ kind: 'swing', prevented: true }), 'Stroke 8.9.2', 'even with every effort made');
  assert.equal(d({ kind: 'swing', prevented: false, effort: false }), 'Stroke 8.6.5');
  assert.equal(d({ kind: 'front', wouldHit: 'direct' }), 'Stroke 8.11.1');
  assert.equal(d({ kind: 'front', wouldHit: 'side' }), 'Let 8.11.2');
  assert.equal(d({ kind: 'front', wouldHit: null }), 'Let 8.6.6', '8.11.4: back to the general rule');
  assert.equal(d({ kind: 'front', wouldHit: 'direct', good: false }), 'No let 8.6.2');
});

test('the Referee: Rule 9, the ball hits a player', () => {
  const h = (f) => { const r = ballHit(f); return `${r.rule} ${r.winner}`; };
  assert.equal(h({ front: false, good: false, direct: true }), '9.1.1 other', 'it was going down anyway');
  assert.equal(h({ front: false, good: true, direct: true }), '9.1.2 striker', 'straight to the front wall: a stroke');
  assert.equal(h({ front: false, good: true, direct: false }), '9.1.3 null', 'by a side wall: a let');
  assert.equal(h({ front: true, own: true }), '9.2.1 other', 'your own shot coming back on to you');
  assert.equal(h({ front: true, own: false }), '9.2.3 striker', 'the ball hits the player due to play it');
});

// a rally in which player 1 has just played and the ball has come off the front wall to `ball`
function stage(ball, me, them, o = {}) {
  const g = new Game({ bots: [false, false], assist: false, players: ['pro', 'pro'], seed: 1, server: 1, ...o });
  g.phase = 'rally'; g.rally.hit(1); g.rally.onEvent({ s: 'front', x: 3.2, y: 0, z: 1.2, vn: 5, nick: false });
  Object.assign(g.ball, { vx: 0, vy: 0.5, vz: 0, wx: 0, wy: 0, wz: 0, rolling: false }, ball);
  g.pred = predict(g.ball, g.rally); g.predT = g.t; g.flightGood = true;
  for (const [p, at] of [[g.players[0], me], [g.players[1], them]]) Object.assign(p, { vx: 0, vy: 0, reactUntil: 0, planT: 0, swingT: -9, from: { x: at.x, y: at.y } }, at);
  g.events.length = 0;
  return g;
}
const call = (g) => g.events.find((e) => e.type === 'call');

test('a loose ball down the middle with the opponent in front: stroke', () => {
  const g = stage({ x: 3.2, y: 6.6, z: 0.6 }, { x: 4.2, y: 6.9 }, { x: 3.3, y: 4.6 });
  g.swing(0, { kind: 'drive', side: 'S', pace: 0.5 }); g.playShot(g.players[0]);
  const e = call(g);
  assert.equal(e.call, 'Stroke'); assert.equal(e.rule, '8.11.1'); assert.equal(e.winner, 0);
  assert.deepEqual(g.match.points, [1, 0]); assert.equal(g.ball.vy, 0.5, 'and the ball was never struck');
});

test('no room to swing: stroke, whatever the opponent was doing', () => {
  const g = stage({ x: 5.9, y: 7.4, z: 0.5 }, { x: 4.9, y: 7.2 }, { x: 5.8, y: 8.0, vx: -3, vy: -2 });
  g.swing(0, { kind: 'drive', side: 'S', pace: 0.5 }); g.playShot(g.players[0]);
  assert.equal(call(g).rule, '8.9.2'); assert.equal(call(g).winner, 0);
});

test('a swing that is only crowded: a let if they are clearing, a stroke if they are standing there', () => {
  const at = { x: 5.38, y: 8.45 };
  let g = stage({ x: 5.9, y: 7.4, z: 0.5 }, { x: 4.9, y: 7.2 }, { ...at, vx: -2.5, vy: -1 });
  g.swing(0, { kind: 'drive', side: 'S', pace: 0.5 }); g.playShot(g.players[0]);
  assert.equal(call(g).call, 'Let'); assert.equal(call(g).rule, '8.9.1'); assert.equal(call(g).winner, null);
  assert.deepEqual(g.match.points, [0, 0]);
  // a let is played again: same server, same box, same score
  const box = g.match.box; for (let i = 0; i < 240 * 4 && g.phase !== 'serve'; i++) g.step();
  assert.equal(g.phase, 'serve'); assert.equal(g.match.server, 1); assert.equal(g.match.box, box); assert.deepEqual(g.match.points, [0, 0]);
  g = stage({ x: 5.9, y: 7.4, z: 0.5 }, { x: 4.9, y: 7.2 }, at);
  g.swing(0, { kind: 'drive', side: 'S', pace: 0.5 }); g.playShot(g.players[0]);
  assert.equal(call(g).call, 'Stroke'); assert.equal(call(g).rule, '8.6.5');
});

test('asking with nothing in the way, or with the ball already gone: no let', () => {
  let g = stage({ x: 5.9, y: 7.4, z: 0.5 }, { x: 4.9, y: 7.2 }, { x: 2.0, y: 5.5 });
  g.control(g.players[0], true); assert.ok(g.askLet(0));
  assert.equal(call(g).call, 'No let'); assert.equal(call(g).rule, '8.6.1'); assert.equal(call(g).winner, 1);
  g = stage({ x: 6.0, y: 1.2, z: 0.15, vy: 0.2 }, { x: 1.0, y: 9.0 }, { x: 1.5, y: 8.4 });    // a dead drop, and the striker in the far back corner
  g.control(g.players[0], true); g.askLet(0);
  assert.equal(call(g).rule, '8.6.2');
  g = stage({ x: 5.9, y: 7.4, z: 0.5 }, { x: 4.9, y: 7.2 }, { x: 2.0, y: 5.5 });
  assert.equal(g.askLet(1), false, 'only the player due to play the ball may ask');
});

test('held up on the way to the ball: a let, and the computer asks for itself', () => {
  // the ball dropping in the back right corner, the striker on the T, the other player standing on the line between
  const g = stage({ x: 6.0, y: 6.0, z: 1.2, vy: 4, vz: 1 }, { x: 3.2, y: 5.9 }, { x: 3.85, y: 6.5 }, { bots: [true, false] });
  g.players[1].manual = { x: 0.3, y: -1 };                                          // they are trying to get out, slowly
  g.players[1].st = { ...g.players[1].st, vmax: 0.6 };
  let e = null; for (let i = 0; i < 240 * 2 && !e; i++) { g.step(); e = call(g); }
  assert.ok(e, 'a decision was made'); assert.equal(e.asked, 0); assert.equal(e.kind, 'access');
  assert.equal(e.call, 'Let'); assert.equal(e.rule, '8.6.6');
});

test('Rule 9: a ball going straight to the front wall hits the opponent: stroke', () => {
  const g = stage({ x: 3.2, y: 6.5, z: 0.6 }, { x: 4.2, y: 6.8 }, { x: 1.0, y: 5.0 });
  g.swing(0, { kind: 'drive', side: 'R', pace: 0.5 }); g.playShot(g.players[0]);
  assert.equal(g.rally.striker, 0, 'the shot was played');
  // the opponent walks on to its line
  const b = g.ball, sp = Math.hypot(b.vx, b.vy); Object.assign(g.players[1], { x: b.x + b.vx / sp * 1.5, y: b.y + b.vy / sp * 1.5 });
  let e = null; for (let i = 0; i < 120 && !e; i++) { g.step(); e = call(g); }
  assert.equal(e.rule, '9.1.2'); assert.equal(e.call, 'Stroke'); assert.equal(e.winner, 0); assert.equal(e.hit, 1);
});

test('two players never share a piece of floor, and lets stay the exception', () => {
  const g = new Game({ bots: [true, true], players: ['county', 'county'], bestOf: 1, seed: 4 });
  let min = 9, rallies = 0, calls = 0;
  for (let i = 0; g.phase !== 'over' && i < 240 * 60 * 40; i++) {
    g.step();
    min = Math.min(min, Math.hypot(g.players[0].x - g.players[1].x, g.players[0].y - g.players[1].y));
    for (const e of g.events) if (e.type === 'call') { rallies++; if (e.rule && e.rule[0] === '8') calls++; }
    g.events.length = 0;
  }
  assert.equal(g.phase, 'over');
  assert.ok(min > 2 * BODY - 1e-3, `closest ${min.toFixed(3)} m`);
  assert.ok(calls / rallies < 0.4, `${calls} decisions in ${rallies} rallies`);
  assert.equal(g.stats.lets + g.stats.strokes + g.stats.noLets, calls);
});

test('profiles: complete, and the professionals beat the club player', () => {
  for (const id of [...OPPONENTS, ...SELVES]) {
    const p = PLAYERS[id]; assert.ok(p, id);
    for (const k of ['vmax', 'accel', 'react', 'reach', 'lunge', 'lungeCost', 'overrun', 'err', 'loose', 'smart', 'aggression', 'read', 'nerve', 'pace', 'stamina', 'hold', 'leftLeg']) assert.ok(Number.isFinite(p[k]), `${id}.${k}`);
    assert.equal(p.kit.length, 3); assert.ok(p.name && p.short && p.blurb);
    for (const v of Object.values(bars(p))) assert.ok(v >= 0 && v <= 1);
  }
  assert.equal(profile('easy'), PLAYERS.club); assert.equal(profile('hard'), PLAYERS.pro); assert.equal(profile('nobody'), PLAYERS.county);
  assert.equal(OPPONENTS.filter((id) => PLAYERS[id].nick).length, 8);
  // lunges onto the left leg, from the count in Squash Magazine: Matthew 1 in 3.3, Ashour 1 in 4.4
  assert.ok(Math.abs(PLAYERS.matthew.leftLeg - 1 / 3.3) < 1e-9 && Math.abs(PLAYERS.ashour.leftLeg - 1 / 4.4) < 1e-9);
  for (const id of ['farag', 'willstrop', 'gaultier']) {
    const g = new Game({ bots: [true, true], players: ['club', id], bestOf: 1, seed: 9 });
    for (let i = 0; g.phase !== 'over' && i < 240 * 60 * 30; i++) { g.step(); g.events.length = 0; }
    assert.equal(g.match.winner, 1, `${id} ${g.match.history}`);
  }
});

test('dives: for the ball past a lunge; scrambled, costly, and a second on the floor', () => {
  const run = (players) => {
    const g = new Game({ bots: [true, true], players, bestOf: 1, seed: 3 }), legs = [1, 1]; let n = 0;
    for (let i = 0; g.phase !== 'over' && i < 240 * 60 * 40; i++) {
      g.players.forEach((p, k) => { legs[k] = p.legs; });
      g.step();
      for (const e of g.events) if (e.type === 'dive') {
        const p = g.players[e.player]; n++;
        assert.ok(g.last.player === e.player && g.last.dive && g.last.loose >= 1, 'the ball comes back scrambled');
        assert.ok(legs[e.player] - p.legs >= 0.1 || p.legs <= 0.06, `legs ${legs[e.player].toFixed(2)} -> ${p.legs.toFixed(2)}`);
        assert.ok(Math.abs(p.downUntil - g.t - DIVE_DOWN) < 1e-6 && !g.canHit(p), 'down for a second');
        assert.ok(Math.hypot(p.vx, p.vy) > 3, 'sliding on');
      }
      g.events.length = 0;
    }
    return n;
  };
  assert.ok(run(['coll', 'farag']) >= 3, 'Coll and Farag dive');
  assert.equal(run([{ ...PLAYERS.coll, dive: 0 }, { ...PLAYERS.farag, dive: 0 }]), 0, 'and not when they will not');
});

test('a target on the front wall is where the ball goes; a swing made for the player is not timed', () => {
  const g = stage({ x: 3.2, y: 6.5, z: 0.6 }, { x: 4.2, y: 6.8 }, { x: 1.0, y: 8.6 });
  g.swing(0, { kind: 'drive', side: 'S', pace: 0.6, wall: { x: 1.5, z: 2.0 }, untimed: true }); g.playShot(g.players[0]);
  assert.equal(g.rally.striker, 0); assert.equal(g.last.timed, false);
  let hit = null; for (let i = 0; i < 240 && !hit; i++) { g.step(); hit = g.events.find((e) => e.type === 'bounce'); }
  assert.equal(hit.s, 'front'); assert.ok(Math.abs(hit.x - 1.5) < 0.6 && Math.abs(hit.z - 2.0) < 0.6, `hit the wall at ${hit.x.toFixed(2)}, ${hit.z.toFixed(2)}`);
});

test('preview: the flight of a shot before it is played, and nothing is touched', () => {
  const g = stage({ x: 3.2, y: 6.5, z: 0.6 }, { x: 4.2, y: 6.8 }, { x: 1.0, y: 8.6 });
  const before = JSON.stringify([g.ball, g.rally, g.players[0].legs, g.t, g.events.length]), r0 = g.rnd(); g.rnd = (() => { let a = 0; return () => (a += 0.37) % 1; })();
  const pv = g.preview(0, { kind: 'drive', side: 'S', pace: 0.6, wall: { x: 1.5, z: 2.0 } }, false);
  assert.equal(JSON.stringify([g.ball, g.rally, g.players[0].legs, g.t, g.events.length]), before, 'the game is as it was');
  assert.ok(Number.isFinite(r0) && Math.abs(g.rnd() - 0.37) < 1e-9, 'and no dice were thrown');
  assert.deepEqual(pv.pts[0], [3.2, 6.5, 0.6]); assert.ok(pv.pts.length > 40 && pv.pts.every((q) => q.every(Number.isFinite)));
  assert.ok(Math.abs(pv.wall.x - 1.5) < 0.1 && Math.abs(pv.wall.z - 2.0) < 0.35, `front wall at ${pv.wall.x.toFixed(2)}, ${pv.wall.z.toFixed(2)}`);
  assert.ok(pv.good && pv.land && pv.land.y > 3 && pv.kind === 'drive' && /ross-court|rive/.test(pv.name), pv.name);
  for (let i = 1; i < pv.pts.length; i++) assert.ok(Math.hypot(...pv.pts[i].map((v, k) => v - pv.pts[i - 1][k])) < 0.3, 'no gaps in the line');
  // a floor target lands there; a side wall is a boast, by that wall
  const fl = g.preview(0, { kind: 'drive', side: 'R', pace: 0.6, x: 5.9, depth: 7.5 });
  assert.ok(Math.hypot(fl.land.x - 5.9, fl.land.y - 7.5) < 0.9, `landed ${fl.land.x.toFixed(2)}, ${fl.land.y.toFixed(2)}`);
  const bo = g.preview(0, { kind: 'boast', side: 'R', pace: 0.5 });
  assert.equal(bo.kind, 'boast'); assert.ok(bo.pts.some((q) => q[0] > 6.37) && bo.wall, 'by the right wall to the front');
  // and the shot then played goes where the preview said, give or take the racket's scatter
  g.swing(0, { kind: 'drive', side: 'S', pace: 0.6, wall: { x: 1.5, z: 2.0 }, untimed: true }); g.playShot(g.players[0]);
  let hit = null; for (let i = 0; i < 240 && !hit; i++) { g.step(); hit = g.events.find((e) => e.type === 'bounce'); }
  assert.ok(Math.hypot(hit.x - pv.wall.x, hit.z - pv.wall.z) < 0.6);
});

test('preview: a swing made early is shown from where the ball will be played', () => {
  const g = stage({ x: 5.6, y: 1.5, z: 1.3, vx: 0.2, vy: 11, vz: 1.5 }, { x: 4.6, y: 7.2 }, { x: 2.5, y: 5.0 });
  g.control(g.players[0], true);
  const plan = g.players[0].plan;
  assert.ok(plan && plan.t - g.t > 0.2, 'the ball is still on its way');
  const pv = g.preview(0, { kind: 'drive', side: 'S', pace: 0.6 });
  assert.deepEqual(pv.pts[0], [plan.c.x, plan.c.y, plan.c.z]); assert.ok(pv.good && pv.wall);
});

test('a manual dive: offered when only a dive will reach the ball, taken when asked for, and it lobs', () => {
  // a ball dying short in the front right corner; find a start from which a lunge is too late and a dive is not
  const ball = { x: 5.9, y: 1.0, z: 0.9, vx: 0, vy: 2.5, vz: 0 }, them = { x: 0.6, y: 9.0 }, o = { assist: true, autoDive: false };
  let at = null;
  for (let y = 4; y <= 9 && !at; y += 0.25) { const g = stage(ball, { x: 3.2, y }, them, o); g.control(g.players[0], true); if (g.players[0].diveOffer) at = { x: 3.2, y }; }
  assert.ok(at, 'a start where the dive is offered');
  const run = (ask) => {
    const g = stage(ball, at, them, o), p = g.players[0];
    g.control(p, true);
    assert.ok(p.diveOffer && p.plan.late && !p.plan.dive, 'offered, not taken');
    if (ask) { g.dive(0); g.control(p, true); assert.ok(p.plan.dive && !p.plan.late && !p.diveOffer && p.queued.kind === 'lob' && p.queued.side === 'L', 'the dive is on, with a cross-court lob to play'); }
    let hit = null, call = null;
    for (let i = 0; i < 240 * 6 && !call; i++) { g.step(); hit = hit || g.events.find((e) => e.type === 'hit' && e.player === 0); call = g.events.find((e) => e.type === 'call'); if (hit) break; }
    return { g, hit, call };
  };
  const yes = run(true);
  assert.ok(yes.hit && yes.g.last.dive && yes.hit.kind === 'lob' && yes.hit.quality === 'Scrambled' && yes.g.stats.dives === 1 && yes.g.players[0].diveAsk === 0, 'dived, and scooped it back as a lob');
  const no = run(false);
  assert.ok(!no.hit && !no.g.stats.dives && no.call.winner === 1, 'not asked for: no dive, and the rally is lost');
});

test('stats: front-wall contacts, coverage and how every rally ended', () => {
  const g = new Game({ bots: [true, true], players: ['county', 'pro'], bestOf: 1, seed: 6 }); let hits = 0, calls = 0, fronts = 0, fresh = false;
  for (let i = 0; g.phase !== 'over' && i < 240 * 60 * 40; i++) {
    g.step();
    for (const e of g.events) { if (e.type === 'hit') { hits++; fresh = true; } if (e.type === 'call') calls++; if (e.type === 'bounce' && e.s === 'front' && !e.dead && fresh) { fronts++; fresh = false; } }
    g.events.length = 0;
  }
  const r = g.rec, S = [r.summary(0), r.summary(1)];
  // the front wall: one contact for each shot that got there, each on the wall, tagged with who played it
  assert.equal(r.wall.length, fronts); assert.ok(fronts > hits * 0.8 && fronts <= hits);
  for (const q of r.wall) assert.ok(q.x > 0 && q.x < W && q.z > 0 && q.z < CEIL && (q.p === 0 || q.p === 1) && q.kind, JSON.stringify(q));
  assert.ok(r.wall.filter((q) => q.bad).every((q) => (q.bad === 'Down' ? q.z < 0.6 : q.z > FRONT_OUT - 0.1)), 'a ball marked down hit the tin, one marked out the line');
  // coverage: every sampled second is in a cell, for both players; the T share and the distance are sane
  assert.equal(NX, 16); assert.equal(NY, 25); assert.ok(Math.abs(CELL * NX - W) < 1e-9);
  for (const i of [0, 1]) { const sum = r.heat[i].reduce((a, b) => a + b, 0); assert.ok(Math.abs(sum - r.secs) < 0.5 && r.secs > 30, `${sum} of ${r.secs}`); assert.ok(S[i].onT > 0.1 && S[i].onT < 0.7 && S[i].ran > 50 && S[i].ran < r.secs * 5.5); }
  // endings: one a rally, with both positions; a ball that bounced twice died on the floor, away from the loser
  assert.equal(r.ends.length, calls); assert.equal(r.ends.length, g.stats.rallies);
  for (const e of r.ends) { assert.ok(e.pos.length === 2 && e.pos.every((q) => q[0] > 0.2 && q[0] < W - 0.2 && q[1] > 0.3 && q[1] < L) && e.last && e.shots >= 1); if (e.call === 'Not up' && !e.rule) assert.ok(e.at.s !== 'ceil' && e.at.z < 0.1 && e.winner === e.last.player, JSON.stringify(e.at)); }
  // the three moments of a rally lost to a second bounce: both players placed at the strike and at the first bounce
  const up = r.ends.filter((e) => e.call === 'Not up' && !e.rule && !e.nick);
  assert.ok(up.length > 3);
  for (const e of up) {
    assert.ok(e.last.pos.length === 2 && e.first && e.first.pos.length === 2 && e.first.y > 0 && e.first.y < L, 'placed at the strike and at the first bounce');
    const loser = 1 - e.winner, run = Math.hypot(e.pos[loser][0] - e.last.pos[loser][0], e.pos[loser][1] - e.last.pos[loser][1]);
    assert.ok(run < 9 && Math.hypot(e.last.pos[e.winner][0] - e.last.x, e.last.pos[e.winner][1] - e.last.y) < 2.6, 'the striker was at the ball; the loser ran a sane distance');
  }
  assert.equal(S[0].won, S[1].lost); assert.equal(S[0].won + S[0].lost + S[0].lets, r.ends.length); assert.equal(S[0].won, g.match.history[0][0]);
  assert.equal(S[0].winners + S[0].gifts + S[0].strokesWon, S[0].won); assert.equal(S[0].gifts, S[1].errors);
  assert.equal(S[0].shots + S[1].shots, hits); assert.ok(S[1].beatenBy === 0 || S[1].beatenBy > 0.3);
});
