// Shots. A player chooses where the ball should finish and how hard to hit it; the launch direction is found
// by shooting: trial flights through the real physics (drag, the dead bounce off the front wall, friction)
// until the first bounce lands on the target. Nothing is corrected after the ball leaves the racket.
import { W, L, FRONT_OUT, BACK_OUT, CEIL, sideOut, BALL_R } from './court.js';
import { stepBall, makeBall } from './physics.js';

export const DT = 1 / 240;
const D2R = Math.PI / 180;

// Launch state: azimuth a (0 = straight at the front wall, positive to the right), elevation b, speed, and
// cut (backspin, as a fraction of the ball's speed at its surface).
export function launch(p0, a, b, speed, cut = 0, out = makeBall()) {
  const cb = Math.cos(b), hx = Math.sin(a), hy = -Math.cos(a);
  out.x = p0.x; out.y = p0.y; out.z = p0.z; out.rolling = false;
  out.vx = speed * hx * cb; out.vy = speed * hy * cb; out.vz = speed * Math.sin(b);
  // backspin about the horizontal axis across the flight: w = -|w| (z x h)
  const w = cut * speed / BALL_R;
  out.wx = w * hy; out.wy = -w * hx; out.wz = 0;
  return out;
}

const _b = makeBall(), _ev = [];
// Fly a launched ball to the front wall and on to its first bounce. Returns
// { ok, wall: {x, z}, land: {x, y}, first: first surface met, side: side wall met before the front, bad: reason }.
export function trace(p0, a, b, speed, cut, tin, toLand = true) {
  launch(p0, a, b, speed, cut, _b);
  const r = { ok: false, wall: null, land: null, first: null, side: null, back: false, bad: null, t: 0, tWall: 0 };
  for (let i = 0; i < 1400; i++) {
    _ev.length = 0;
    stepBall(_b, DT, _ev);
    for (const e of _ev) {
      if (!r.first) r.first = e.s;
      if (e.s === 'floor') {
        if (!r.wall) { r.bad = 'floor'; r.land = { x: e.x, y: e.y }; return r; }
        r.land = { x: e.x, y: e.y }; r.t = i * DT; r.ok = true; return r;
      }
      if (e.s === 'ceil') { r.bad = 'out'; return r; }
      if (e.s === 'front') {
        if (!r.wall) {
          r.wall = { x: e.x, z: e.z }; r.tWall = i * DT;
          if (e.z < tin + 0.02) { r.bad = 'tin'; return r; }
          if (e.z > FRONT_OUT - 0.02) { r.bad = 'out'; return r; }
          if (!toLand) { r.ok = true; return r; }
        }
      } else if (e.s === 'back') { if (e.z > BACK_OUT - 0.02) { r.bad = 'out'; return r; } if (!r.wall) r.back = true; } else {
        if (e.z > sideOut(e.y) - 0.02) { r.bad = 'out'; return r; }
        if (!r.wall && !r.side) r.side = e.s;
      }
    }
  }
  r.bad = 'time';
  return r;
}

// Newton on (azimuth, elevation) for a residual that reads a trace; steps are halved while they make it worse.
function newton(p0, a, b, speed, cut, tin, toLand, resid, iters = 8) {
  let tr = trace(p0, a, b, speed, cut, tin, toLand), r = resid(tr);
  for (let k = 0; k < iters && r && Math.hypot(r[0], r[1]) > 0.02; k++) {
    const h = 0.003;
    const ra = resid(trace(p0, a + h, b, speed, cut, tin, toLand)), rb = resid(trace(p0, a, b + h, speed, cut, tin, toLand));
    if (!ra || !rb) break;
    const j00 = (ra[0] - r[0]) / h, j10 = (ra[1] - r[1]) / h, j01 = (rb[0] - r[0]) / h, j11 = (rb[1] - r[1]) / h;
    const det = j00 * j11 - j01 * j10;
    if (Math.abs(det) < 1e-9) break;
    let da = -(j11 * r[0] - j01 * r[1]) / det, db = -(-j10 * r[0] + j00 * r[1]) / det;
    const m = Math.max(Math.abs(da), Math.abs(db)) / 0.12;
    if (m > 1) { da /= m; db /= m; }
    let better = false;
    for (let s = 0; s < 5; s++, da /= 2, db /= 2) {
      const t2 = trace(p0, a + da, b + db, speed, cut, tin, toLand), r2 = resid(t2);
      if (r2 && Math.hypot(r2[0], r2[1]) < Math.hypot(r[0], r[1])) { a += da; b += db; tr = t2; r = r2; better = true; break; }
    }
    if (!better) break;
  }
  return { a, b, tr, err: r ? Math.hypot(r[0], r[1]) : Infinity };
}

// Find the launch for a shot.
//   spec = { speed, cut, arc: 'low' | 'high', land: {x, y} }           first bounce after the front wall
//        | { speed, cut, wall: {x, z}, via: 'left' | 'right' | null }   a point on the front wall, by a side wall or not
//   minWall: lowest height on the front wall the shot may be aimed at (tin plus a margin, or the service line)
// Returns { a, b, speed, cut, wall, land, ok, err }.
export function solveShot(p0, spec, tin, minWall = tin + 0.06) {
  if (spec.wall) return solveWall(p0, spec, tin);
  const { cut = 0 } = spec;
  const tx = spec.land.x, ty = spec.land.y;
  // the ball leaves the front wall squarer than it met it, so aim a little narrower than the mirror image
  const a0 = Math.atan2(tx - p0.x, p0.y + 1.6 * ty);
  // scan the elevation for where the landing depth crosses the target. A lob that cannot carry is given more
  // weight; a ball dug up close to the front wall, which has to go up steeply to clear the tin, is given less,
  // or it would carry to the back wall on the full
  const maxWall = FRONT_OUT - (spec.arc === 'high' ? 0.6 : 0.25);
  let speed = spec.speed, pick = null, best = null;
  for (let tries = 0; tries < 8; tries++) {
    let prev = null; best = null;
    for (let deg = -14; deg <= 58; deg += 2.4) {
      const b = deg * D2R, tr = trace(p0, a0, b, speed, cut, tin);
      if (!tr.ok || tr.wall.z < minWall || tr.wall.z > maxWall) { prev = null; continue; }
      const d = tr.land.y - ty, cur = { b, d };
      if (!best || Math.abs(d) < Math.abs(best.d)) best = cur;
      if (prev && prev.d * d <= 0 && (pick === null || spec.arc === 'high')) pick = prev.b + (b - prev.b) * (prev.d / (prev.d - d));
      prev = cur;
    }
    if (pick !== null) break;
    if (spec.arc === 'high' && (!best || best.d < 0) && tries < 6) speed += 2;
    else if (best && best.d > 0.3 && speed > 9) speed *= 0.86;
    else break;
  }
  if (pick === null && !best) {
    // nothing clears the tin and stays in from here: put it on the front wall and hope
    const s = solveWall(p0, { speed, cut, wall: { x: Math.min(W - 0.6, Math.max(0.6, tx)), z: Math.max(minWall + 0.2, 1.4) }, via: null }, tin);
    s.fallback = true; return s;
  }
  let res;
  if (pick !== null) {
    res = newton(p0, a0, pick, speed, cut, tin, true, (tr) => (tr.ok ? [tr.land.x - tx, tr.land.y - ty] : null));
    if (!res.tr.ok || res.tr.wall.z < minWall) pick = null;
  }
  if (pick === null) {
    // the depth cannot be had at this pace (too far for the weight, or it would need the tin): keep the
    // nearest elevation and solve the line only, holding the height on the wall
    const zw = Math.max(minWall, trace(p0, a0, best.b, speed, cut, tin).wall.z);
    res = newton(p0, a0, best.b, speed, cut, tin, true, (tr) => (tr.ok ? [tr.land.x - tx, tr.wall.z - zw] : null));
  }
  const tr = res.tr;
  return { a: res.a, b: res.b, speed, cut, wall: tr.wall, land: tr.land, ok: tr.ok, err: res.err };
}

function solveWall(p0, spec, tin) {
  const { speed, cut = 0, via } = spec;
  const tx = spec.wall.x, tz = spec.wall.z;
  let a0, d;
  if (via === 'back') {
    // a back-wall boast: struck backwards and up into the back wall, which sends it the length of the court to the
    // front. Scanned over both angles for the nearest arrival, then Newton
    const ok = (tr) => tr.wall && tr.back && tr.bad !== 'floor' && tr.bad !== 'out';
    let best = null;
    for (let da = -40; da <= 40; da += 5) for (let deg = 0; deg <= 60; deg += 4) {
      const a = Math.PI + da * D2R, b = deg * D2R, tr = trace(p0, a, b, speed, cut, tin, false);
      if (!ok(tr)) continue;
      const e = Math.hypot(tr.wall.x - tx, tr.wall.z - tz);
      if (!best || e < best.e) best = { a, b, e };
    }
    if (!best) return { a: Math.PI, b: 0.5, speed, cut, wall: null, land: null, ok: false, err: Infinity };
    const res = newton(p0, best.a, best.b, speed, cut, tin, false, (tr) => (ok(tr) ? [tr.wall.x - tx, tr.wall.z - tz] : null), 10);
    const full = trace(p0, res.a, res.b, speed, cut, tin, true);
    return { a: res.a, b: res.b, speed, cut, wall: full.wall, land: full.land, ok: full.ok && full.back, err: res.err };
  }
  if (via) {
    // a boast: scan the angle into the side wall for where the ball arrives on the front wall
    const sx = via === 'left' ? 0 : W, sgn = via === 'left' ? -1 : 1;
    const guessB = () => { const dd = Math.hypot(sx - p0.x, 1) + Math.hypot(tx - sx, p0.y) + 1; const t = dd / (speed * 0.6); return Math.asin(Math.max(-0.5, Math.min(0.8, ((tz - p0.z) + 0.5 * 9.81 * t * t) / (t * speed)))); };
    let prev = null; a0 = null;
    const b0 = guessB();
    for (let deg = 12; deg <= 88; deg += 3) {
      const a = sgn * deg * D2R, tr = trace(p0, a, b0, speed, cut, tin, false);
      if (!tr.wall || tr.side !== via) { prev = null; continue; }
      const dx = tr.wall.x - tx;
      if (prev && prev.dx * dx <= 0) { a0 = prev.a + (a - prev.a) * (prev.dx / (prev.dx - dx)); break; }
      prev = { a, dx };
    }
    if (a0 === null) a0 = sgn * Math.atan2(Math.abs(sx - p0.x) + Math.abs(tx - sx) * 0.5, p0.y * 0.75);
    const res = newton(p0, a0, b0, speed, cut, tin, false, (tr) => (tr.wall && tr.side === via && tr.bad !== 'floor' ? [tr.wall.x - tx, tr.wall.z - tz] : null), 10);
    const full = trace(p0, res.a, res.b, speed, cut, tin, true);
    return { a: res.a, b: res.b, speed, cut, wall: full.wall, land: full.land, ok: full.ok && full.side === via, err: res.err };
  }
  a0 = Math.atan2(tx - p0.x, p0.y);
  d = Math.hypot(tx - p0.x, p0.y);
  const t = (Math.exp(0.0148 * d) - 1) / (0.0148 * speed);
  const b0 = Math.asin(Math.max(-0.6, Math.min(0.9, ((tz - p0.z) + 0.5 * 9.81 * t * t) / (t * speed))));
  const res = newton(p0, a0, b0, speed, cut, tin, false, (tr) => (tr.wall && !tr.side && tr.bad !== 'floor' ? [tr.wall.x - tx, tr.wall.z - tz] : null));
  const full = trace(p0, res.a, res.b, speed, cut, tin, true);
  return { a: res.a, b: res.b, speed, cut, wall: full.wall, land: full.land, ok: full.ok, err: res.err };
}

// The strokes. `side` is the wall the ball should finish by ('L' or 'R'), `pace` 0 to 1 the weight of the hit.
// Returns a spec for solveShot plus a tin margin.
export function stroke(kind, side, pace, p0) {
  const sx = (m) => (side === 'L' ? m : W - m);
  const p = Math.min(1, Math.max(0, pace));
  switch (kind) {
    // a drop needs more weight the further it has to carry to the front wall
    case 'drop': return { kind, speed: 7.5 + 1.1 * p0.y + 3 * p, cut: 0.3, arc: 'low', land: { x: sx(0.3), y: 0.7 + 0.6 * p }, margin: 0.09 };
    case 'kill': return { kind, speed: 32 + 10 * p, cut: 0.2, arc: 'low', land: { x: sx(0.4), y: 2.4 + 1.0 * p }, margin: 0.07 };
    case 'lob': return { kind, speed: 15 + 3 * p, cut: 0, arc: 'high', land: { x: sx(0.45), y: 8.2 + 0.5 * p }, margin: 0.5 };
    case 'boast': {
      // into the side wall beside you, to die in the opposite front corner
      const far = side === 'L' ? W - 1.3 : 1.3;
      return { kind, speed: 19 + 9 * p, cut: 0.05, wall: { x: far, z: 0.78 + 0.25 * (1 - p) }, via: side === 'L' ? 'left' : 'right', margin: 0.2 };
    }
    // up into the back wall, which sends it the length of the court to the front wall, to die short on `side`
    case 'backwall': return { kind, speed: 28 + 12 * p, cut: 0, wall: { x: side === 'L' ? 2.0 : W - 2.0, z: 2.0 + 0.4 * (1 - p) }, via: 'back', margin: 0.3 };
    case 'serve-lob': return { kind, speed: 15 + 2.5 * p, cut: 0, arc: 'high', land: { x: sx(0.4), y: 8.0 + 0.5 * p }, margin: 0.5 };
    case 'serve-hard': return { kind, speed: 26 + 10 * p, cut: 0, arc: 'low', land: { x: sx(0.55), y: 7.0 + 0.8 * p }, margin: 0.5 };
    default: return { kind: 'drive', speed: 27 + 17 * p, cut: 0.03, arc: 'low', land: { x: sx(0.28), y: 6.5 + 1.1 * p }, margin: 0.3 };
  }
}

// How close to the side wall a player dares aim: the surer the racket, the tighter the line. The strokes above
// are set for a tour professional (err 0.95); a marksman takes 6 cm off that, a club player adds 25.
export function tighten(spec, err) {
  if (!spec.land) return spec;
  const wall = spec.land.x < W / 2 ? 0 : W, gap = Math.abs(spec.land.x - wall);
  if (gap < 0.6) { const g = Math.max(0.1, gap + 0.2 * (Math.min(err, 2.5) - 0.95)); spec.land.x = wall ? W - g : g; }
  return spec;
}

// Name a shot the way a commentator would.
export function shotName(kind, contact, land, volley, half = false, via = null) {
  const cross = land && (land.x - W / 2) * (contact.x - W / 2) < 0;
  const v = volley ? 'Volley ' : half ? 'Half volley ' : '';
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  if (kind === 'backwall') return 'Back-wall boast';
  // a boast off the far side wall, which crosses the court first, is a reverse boast
  if (kind === 'boast') { const rev = (via === 'left') === (contact.x > W / 2) && !!via; return `${volley ? 'Volley ' : ''}${rev ? 'reverse boast' : 'boast'}`.replace(/^./, (c) => c.toUpperCase()); }
  if (kind === 'serve-lob') return 'Lob serve';
  if (kind === 'serve-hard') return 'Hard serve';
  if (kind === 'drive') return cap(`${v}${cross ? 'cross-court' : volley || half ? 'drive' : 'straight drive'}`.toLowerCase());
  if (kind === 'kill') return volley && contact.z > 1.9 ? 'Smash' : cap(`${v}${cross ? 'cross-court kill' : 'kill'}`.toLowerCase());
  return cap(`${v}${cross ? 'cross-court ' : ''}${kind}`.toLowerCase());
}

