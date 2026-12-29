// How time runs: one step over and over, or all of them in a row. Counted in poses of the map.
const PACE = 1.5, ease = (x) => x * x * (3 - 2 * x);
/** Plays from a to b, stays there to be looked at, goes back quickly, and starts again. */
export class StepClock {
  constructor(a, b) { this.a = a; this.b = b; this.go = Math.max(.9, (b - a) / PACE); this.stay = 1.6; this.back = .55; this.rest = .35; this.at = -this.rest; this.t = a; }
  tick(dt) { if (this.a === this.b) return; this.at += dt; if (this.at > this.go + this.stay + this.back) this.at = -this.rest; this.set(); }
  set() { const x = this.at, k = x <= 0 ? 0 : x < this.go ? ease(x / this.go) : x < this.go + this.stay ? 1 : 1 - ease(Math.min(1, (x - this.go - this.stay) / this.back)); this.t = this.a + (this.b - this.a) * k; this.part = k; }
  part = 0;
  seek(p) { let lo = 0, hi = 1; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (ease(m) < p) lo = m; else hi = m; } this.at = lo * this.go; this.set(); }
}
/** Plays from a to b, a little slower around the ends of the steps. Starts again unless `once`. */
export class FlowClock {
  constructor(a, b, stops, once = false) { Object.assign(this, { a, b, stops, once, t: a, wait: 0, ended: false, part: 0 }); }
  tick(dt) {
    if (this.wait > 0) { this.wait -= dt; if (this.wait <= 0) { if (this.once) this.ended = true; else this.t = this.a; } } else {
      const near = Math.min(...[this.a, ...this.stops].map((s) => Math.abs(s - this.t))), v = PACE * 1.25 * (.35 + .65 * ease(Math.min(1, near / .7))); this.t = Math.min(this.b, this.t + v * dt); if (this.t >= this.b && !this.ended) this.wait = this.once ? .9 : 1.8;
    }
    this.part = this.b > this.a ? (this.t - this.a) / (this.b - this.a) : 1;
  }
  seek(p) { this.t = this.a + (this.b - this.a) * p; this.wait = 0; this.part = p; }
}
/** A white belt gets its stripes from lessons, and turns blue after a round without a wrong answer. */
export function belt(done, all, round, questions = 7) {
  const stripes = Math.min(4, Math.floor((done / all) * 4 + 1e-9)), blue = stripes === 4 && round >= questions, left = Math.ceil(((stripes + 1) / 4) * all) - done;
  return { stripes: blue ? 0 : stripes, blue, text: blue ? 'Blue belt. Now find a real mat.' : stripes === 4 ? 'Four stripes. A round without a mistake turns it blue.' : `White belt, ${stripes === 1 ? '1 stripe' : `${stripes} stripes`}. ${left} more ${left === 1 ? 'lesson' : 'lessons'} to the next.` };
}
