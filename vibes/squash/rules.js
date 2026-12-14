// The rules a marker applies (WSF singles): what makes a return good, what makes a serve good, and the score.
import { W, L, LINE, FRONT_OUT, BACK_OUT, SERVICE, SHORT, sideOut } from './court.js';

const EPS = 0.012;   // a ball whose centre is this close to a line's edge is touching the line

// One rally from one racket strike to the next. Feed it every surface the ball meets; it says when the
// rally is over and who won it. `striker` is whoever hit the ball last (0 or 1).
export class Rally {
  constructor(tin) { this.tin = tin; this.striker = 0; this.serve = null; this.front = false; this.floor = 0; this.walls = 0; this.over = null; this.shots = 0; }
  clone() { const r = new Rally(this.tin); r.striker = this.striker; r.serve = this.serve; r.front = this.front; r.floor = this.floor; r.walls = this.walls; r.over = this.over; r.shots = this.shots; return r; }
  // a racket strike; `serve` is 'L' or 'R' (the box served from) for a service
  hit(striker, serve = null) { this.striker = striker; this.serve = serve; this.front = false; this.floor = 0; this.walls = 0; this.over = null; this.shots++; }
  end(winner, call, at) { this.over = { winner, call, at }; }
  onEvent(ev) {
    if (this.over) return;
    const me = this.striker, other = 1 - me, at = { s: ev.s, x: ev.x, y: ev.y, z: ev.z, nick: !!ev.nick };
    if (ev.s === 'floor') {
      if (!this.front) return this.end(other, 'Down', at);
      this.floor++;
      if (this.floor === 1 && this.serve) {
        // the first bounce of a serve must be in the opposite back quarter; on a line is a fault
        const deep = ev.y > SHORT + EPS;
        const across = this.serve === 'R' ? ev.x < W / 2 - LINE / 2 - EPS : ev.x > W / 2 + LINE / 2 + EPS;
        if (!deep || !across) return this.end(other, 'Fault', at);
      }
      if (this.floor === 2 || ev.nick && this.floor >= 1) return this.end(me, 'Not up', at);
      return;
    }
    if (ev.s === 'ceil') return this.end(other, 'Out', at);
    if (ev.s === 'front') {
      if (ev.z > FRONT_OUT - EPS) return this.end(other, 'Out', at);
      if (this.floor === 0) {
        if (ev.z < this.tin + EPS) return this.end(other, 'Down', at);
        if (this.serve && !this.front && (this.walls > 0 || ev.z < SERVICE + LINE + EPS)) return this.end(other, 'Fault', at);
        this.front = true;
      }
    } else if (ev.s === 'back') {
      if (ev.z > BACK_OUT - EPS) return this.end(other, 'Out', at);
    } else if (ev.z > sideOut(ev.y) - EPS) return this.end(other, 'Out', at);
    this.walls++;
    if (ev.nick && this.front) { this.floor++; if (this.floor >= 1) return this.end(me, 'Not up', at); }
  }
}

// Point-a-rally scoring to 11, two clear at 10-all, best of `bestOf` games. The rally winner serves; the
// server alternates boxes while winning; at hand-out the new server chooses a box (the right, by default).
export class Match {
  constructor({ bestOf = 5, to = 11, server = 0 } = {}) {
    this.bestOf = bestOf; this.to = to; this.points = [0, 0]; this.games = [0, 0]; this.server = server; this.box = 'R';
    this.history = []; this.winner = null; this.choose = true;
  }
  gameBall(i) { const [a, b] = [this.points[i], this.points[1 - i]]; return a >= this.to - 1 && a > b; }
  // Award a rally. Returns { handOut, game: winner or null, match: winner or null, call }.
  point(w) {
    const handOut = w !== this.server;
    this.points[w]++;
    if (handOut) { this.server = w; this.box = 'R'; } else this.box = this.box === 'R' ? 'L' : 'R';
    const [a, b] = [this.points[w], this.points[1 - w]];
    let game = null, match = null;
    this.choose = handOut;
    if (a >= this.to && a - b >= 2) {
      game = w; this.games[w]++; this.history.push(this.points.slice());
      if (this.games[w] > this.bestOf / 2) { match = w; this.winner = w; } else { this.points = [0, 0]; this.server = w; this.box = 'R'; this.choose = true; }
    }
    return { handOut, game, match, call: this.call(handOut, game, match) };
  }
  // the marker's call: the server's score first
  call(handOut, game, match) {
    const say = (n) => (n === 0 ? 'love' : String(n));
    if (match !== null && match !== undefined) return 'Game and match';
    if (game !== null && game !== undefined) return 'Game';
    const s = this.points[this.server], r = this.points[1 - this.server];
    let c = (handOut ? 'Hand out, ' : '') + (s === r ? `${say(s)} all` : `${say(s)}, ${say(r)}`);
    if (s === r && s >= this.to - 1) c += ', player must win by two';
    else if (this.gameBall(this.server) || this.gameBall(1 - this.server)) {
      const who = this.gameBall(this.server) ? this.server : 1 - this.server;
      c += this.games[who] + 1 > this.bestOf / 2 ? ', match ball' : ', game ball';
    }
    return c;
  }
}
