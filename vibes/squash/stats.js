// What a match leaves behind, for the stats page: where every shot met the front wall, where each player spent
// the rallies, and how each rally ended, with where both players stood and where the ball died. The game feeds
// it every event and a position sample ten times a second; nothing here changes the game.
import { W, L, T, SERVICE } from './court.js';

export const CELL = 0.4, NX = Math.round(W / CELL), NY = Math.ceil(L / CELL);

export class Recorder {
  constructor() {
    this.wall = [];            // { p, x, z, kind, serve, bad: 'Down' | 'Out' | undefined }: first contact with the front wall of each shot
    this.ends = [];            // one a rally, see event()
    this.heat = [new Float32Array(NX * NY), new Float32Array(NX * NY)];      // seconds in each 40 cm cell, in rallies
    this.timing = [[], []];     // { err, raw, grade | 'Miss' }: each self-timed swing, error in seconds, - early
    this.volleys = [0, 0]; this.halves = [0, 0];
    this.secs = 0; this.nearT = [0, 0]; this.dist = [0, 0]; this.shots = [{}, {}];
    this.last = null; this.waiting = false; this.first = null; this.prev = null;
  }
  // positions, every dt seconds of a rally
  sample(g, dt) {
    this.secs += dt;
    g.players.forEach((p, i) => {
      this.heat[i][Math.min(NY - 1, Math.floor(p.y / CELL)) * NX + Math.min(NX - 1, Math.floor(p.x / CELL))] += dt;
      if (Math.hypot(p.x - T.x, p.y - T.y) < 1) this.nearT[i] += dt;
      if (this.prev) this.dist[i] += Math.hypot(p.x - this.prev[i][0], p.y - this.prev[i][1]);
    });
    this.prev = g.players.map((p) => [p.x, p.y]);
  }
  event(e, g) {
    if (e.type === 'whiff' && !e.assist) this.timing[e.player].push({ err: e.err, raw: e.raw, grade: 'Miss' });
    if (e.type === 'hit' && e.timing && e.timing.err != null) this.timing[e.player].push({ err: e.timing.err, raw: e.timing.raw, grade: e.timing.grade });
    if (e.type === 'hit') {
      this.last = { player: e.player, kind: e.kind, name: e.name, x: e.x, y: e.y, z: e.z, serve: e.serve, pos: g.players.map((p) => [p.x, p.y]) };
      this.shots[e.player][e.kind] = (this.shots[e.player][e.kind] || 0) + 1;
      if (!e.serve) { if (/^Volley/.test(e.name)) this.volleys[e.player]++; else if (e.half) this.halves[e.player]++; }
      this.waiting = true; this.first = null;
      if (e.serve) this.prev = null;
    } else if (e.type === 'bounce' && !e.dead && this.last) {
      if (e.s === 'front' && this.waiting) { this.wall.push({ p: this.last.player, x: e.x, z: e.z, kind: this.last.kind, serve: this.last.serve }); this.waiting = false; } else if (e.s === 'floor' && !this.waiting && !this.first) this.first = { x: e.x, y: e.y, pos: g.players.map((p) => [p.x, p.y]) };
    } else if (e.type === 'call') {
      const w = this.wall[this.wall.length - 1];
      if (w && e.at && e.at.s === 'front' && (e.call === 'Down' || e.call === 'Out') && this.last && w.p === this.last.player) w.bad = e.call;
      // winner: null for a let. at: where the ball was when the rally ended (for Not up, its second bounce).
      // pos: where the two players stood then. last: the last stroke played, with where both stood as it was struck.
      // first: that stroke's first bounce, with where both stood then.
      this.ends.push({ winner: e.winner ?? null, call: e.call, rule: e.rule || null, shots: e.shots, nick: !!e.nick, t: g.t,
        at: e.at ? { s: e.at.s, x: e.at.x, y: e.at.y, z: e.at.z } : null, pos: g.players.map((p) => [p.x, p.y]), last: this.last, first: this.first });
    }
  }
  // the numbers for one player
  summary(id) {
    const mine = this.ends.filter((e) => e.winner === id), theirs = this.ends.filter((e) => e.winner === 1 - id), n = (a, f) => a.filter(f).length;
    const err = (e) => ['Down', 'Out', 'Fault'].includes(e.call), ref = (e) => !!e.rule;
    const wall = this.wall.filter((q) => q.p === id && !q.serve), lostUp = theirs.filter((e) => e.call === 'Not up' && e.at && e.at.s !== 'player');
    const strokes = Object.values(this.shots[id]).reduce((a, b) => a + b, 0);
    return {
      rallies: mine.length + theirs.length, lets: n(this.ends, (e) => e.winner === null), shots: strokes, kinds: { ...this.shots[id] },
      won: mine.length, winners: n(mine, (e) => !err(e) && !ref(e)), gifts: n(mine, err), strokesWon: n(mine, ref),
      lost: theirs.length, beaten: n(theirs, (e) => !err(e) && !ref(e)), errors: n(theirs, err), strokesLost: n(theirs, ref),
      onT: this.secs ? this.nearT[id] / this.secs : 0, ran: this.dist[id], secs: this.secs,
      wallN: wall.length, wallHeight: wall.length ? wall.reduce((a, q) => a + q.z, 0) / wall.length : 0, wallLow: wall.length ? n(wall, (q) => q.z < SERVICE) / wall.length : 0,
      // when beaten by a ball that bounced twice: how far away the player was from where it died
      volleys: this.volleys[id], halfVolleys: this.halves[id],
      timing: timingOf(this.timing[id]),
      beatenBy: lostUp.length ? lostUp.reduce((a, e) => a + Math.hypot(e.pos[id][0] - e.at.x, e.pos[id][1] - e.at.y), 0) / lostUp.length : 0,
    };
  }
}

// a player's self-timed swings: how many, the mean error and its spread (s, - early), the share early, and the misses.
// `raw` is before the timing offset, which is what an offset should be set from.
export function timingOf(list) {
  const n = list.length, m = (k) => list.reduce((a, q) => a + q[k], 0) / n;
  if (!n) return { n: 0 };
  const mean = m('err'), sd = Math.sqrt(list.reduce((a, q) => a + (q.err - mean) ** 2, 0) / n);
  return { n, mean, raw: m('raw'), sd, early: list.filter((q) => q.err < 0).length / n, miss: list.filter((q) => q.grade === 'Miss').length, perfect: list.filter((q) => q.grade === 'Perfect').length };
}
