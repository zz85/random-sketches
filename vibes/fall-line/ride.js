// A snowboard on a slope, as a small simulation. The rider only does four things: tilts the board, moves weight between the
// feet, bends the legs and turns the upper body. Everything else (turning, speed, skidding, a caught edge) follows.
// Frame of the slope: x across, y out of the snow, z straight down the hill (the fall line).
export const G = 9.81, DT = 1 / 240, KEEP = 4;                 // every 4th step is stored: 60 a second
export const BOARD = { long: 1.56, half: .125, edge: 1.18, radius: 7.6, stance: .54 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), RAD = Math.PI / 180, turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** Direction of the nose, and of the toes, for a heading (0 = straight down). Regular stance: left foot in front. */
export const nose = (psi) => [Math.sin(psi), Math.cos(psi)], toes = (psi) => [-Math.cos(psi), Math.sin(psi)];
/** How hard an edge can push, as a part of the weight on it: a board tilted by t holds a push up to about t from the vertical. */
export const grip = (tilt, slip) => .035 + Math.tan(Math.min(Math.abs(tilt), 1.1)) * (.8 + .11 * Math.min(4, slip) + .5 * Math.exp(-slip / .3));
const LEG = .87, LEGMAX = 1.05;                                  // height of the centre of the body above the snow, riding and stretched

/** What the rider does. edge: tilt in rad, + toes, - heels. fore: weight, +1 all on the front foot. leg: bend (metres from the
 *  riding height). absorb: how much the legs follow the ground. stiff: spring of the legs. steer: the back foot pushes the tail
 *  out (rad/s). spin: turn in the air (rad/s, + = towards the toes). pitch: nose up. open: chest towards the nose. */
export const REST = { edge: 0, fore: 0, leg: 0, absorb: 0, stiff: 380, steer: 0, spin: 0, pitch: 0, open: .35, bow: 0, look: 0, arms: 0 };

/** Kickers: each { at: z of the lip, high, long }. Height and steepness at a place; behind the lip the snow drops away. */
export const KICK = 2.2;
export const kicker = (list, x, z) => { for (const k of list) { const s = 1 - (k.at - z) / k.long; if (s < 0 || s > 1) continue; const w = clamp((KICK + .5 - Math.abs(x)) / .5, 0, 1); return [w * k.high * s ** 1.6, w * k.high * 1.6 * s ** .6 / k.long]; } return [0, 0]; };

export class Ride {
  constructor({ slope = 12, ground = () => 0, speed = 0, deep = 0, ...at } = {}) {
    this.slope = slope * RAD; this.ground = ground; this.deep = deep; this.sink = deep * .3; this.dive = 0; this.ahead = 1;   // deep: metres of soft snow
    Object.assign(this, { t: 0, x: 0, z: 0, vx: 0, vz: 0, psi: 0, rate: 0, tilt: 0, fore: 0, pitch: 0, leg: LEG, vy: 0, air: false, airTime: 0, side: 0, load: 1, fell: 0, fallT: 0, risk: 0, tip: 0, ...at });
    if (speed) { const n = nose(this.psi); this.vx = n[0] * speed; this.vz = n[1] * speed; } this.y = ground(this.x, this.z); this.Y = this.y + LEG; this.cmd = { ...REST };
  }
  get speed() { return Math.hypot(this.vx, this.vz); }
  /** Speed along the board, and sideways towards the toes. */
  get along() { const n = nose(this.psi); return this.vx * n[0] + this.vz * n[1]; }
  get slip() { const t = toes(this.psi); return this.vx * t[0] + this.vz * t[1]; }

  step(c, dt = DT) {
    this.t += dt; this.cmd = c; const gn = G * Math.cos(this.slope), gs = G * Math.sin(this.slope), top = this.ground(this.x, this.z);
    if (this.deep) {   // speed carries the board up, weight in front pushes the nose under
      const v = this.speed, u = this.along; if (Math.abs(u) > .5) this.ahead += (Math.sign(u) - this.ahead) * Math.min(1, dt / .2);   // which end leads
      const front = Math.max(0, this.fore * this.ahead - .1) * 1.5 * Math.min(1, v / 2); this.dive += (front - this.dive) * Math.min(1, dt / .45); this.sink += (this.deep * clamp(1.05 - v / 11, .42, 1) + .05 * (Math.min(2, this.load) - 1) + .12 * this.dive - this.sink) * Math.min(1, dt / .35);
    }
    const h = top - this.sink;
    if (this.fell) return this.slide(dt, gs, gn, h);
    this.tilt += (c.edge - this.tilt) * Math.min(1, dt / .07); this.fore += (c.fore - this.fore) * Math.min(1, dt / .09); this.pitch += (c.pitch - this.pitch) * Math.min(1, dt / .06);
    // legs: a spring between board and body, which can only push
    const want = clamp(LEG + c.leg - c.absorb * top, .42, LEGMAX + .02), v0 = this.vb || 0;
    if (!this.air) {
      const y0 = this.y, drop = y0 - h > .06; let vb = (h - y0) / dt; if (drop) vb = v0; this.y = h; const rel = this.vy - vb - clamp((want - (this.want ?? want)) / dt, -3, 3), ext = this.Y - h, push = clamp(gn + c.stiff * (want - ext) - 2 * .8 * Math.sqrt(c.stiff) * rel, 0, 5.5 * G);
      this.vy += (push - gn) * dt; this.Y += this.vy * dt; this.load = push / gn; this.vb = vb; this.want = want; if (this.Y - h > LEGMAX) { this.air = true; this.airTime = 0; this.up = this.y; if (drop) { this.ext = Math.min(LEGMAX, this.Y - y0); this.y = this.Y - this.ext; this.vb = 0; this.pitch += Math.atan2(v0, Math.max(1, this.speed)) * Math.sign(this.along || 1); } }   // over a lip: the board keeps the tilt of the ramp
    } else {
      this.airTime += dt; this.vy -= gn * dt; this.Y += this.vy * dt; const tuck = clamp(LEG + c.leg, .5, LEGMAX); this.ext = (this.ext ?? LEGMAX) + (tuck - (this.ext ?? LEGMAX)) * Math.min(1, dt / .07); this.y = this.Y - this.ext; this.load = 0;
      if (this.y <= h && this.vy < (v0 || 0) + .5) { this.air = false; this.y = h; this.ext = undefined; this.landed = this.t; } else if (this.y < h) { this.y = h; this.ext = this.Y - h; }
    }
    // turning
    const s = Math.sign(this.tilt), a = Math.abs(this.tilt), on = Math.min(1, a / .19), u = this.along; let r;
    if (this.air) r = c.spin;
    else {
      const side = s * on * u / (BOARD.radius * Math.cos(Math.min(a, 1.05)));                                    // the curved edge runs on its circle
      const lead = this.fore + (this.deep ? .3 * this.ahead : 0), fall = 2.5 * lead * Math.sin(this.psi) * Math.sin(this.slope) / .21 / (1 + (a / .30) ** 2) * Math.min(1, .55 + .45 / (.3 + Math.abs(u) / 3));   // the weighted end drops down the hill
      const tail = s * on * Math.max(0, lead * Math.sign(u || 1)) * 1.7 * Math.max(0, Math.cos(this.psi) * Math.sign(u || 1)) * Math.sign(u || 1);   // weight in front: the light tail slides out
      r = side + fall + tail + s * on * c.steer + c.spin; if (this.deep) r *= Math.min(1, this.speed / 1.5);   // deep snow holds a board that does not move
    }
    this.rate += (r - this.rate) * Math.min(1, dt / (this.air ? .10 : .14)); this.psi = turnTo(this.psi - this.rate * dt);
    // sliding
    if (!this.air) {
      const N = this.load * gn; this.vz += gs * dt; const n = nose(this.psi), T = toes(this.psi); let al = this.vx * n[0] + this.vz * n[1], w = this.vx * T[0] + this.vz * T[1];
      const most = (this.deep ? .3 + Math.tan(Math.min(Math.abs(this.tilt), 1.1)) : grip(this.tilt, Math.abs(w))) * N * dt, f = -Math.sign(w) * Math.min(Math.abs(w), most); w += f; this.side += (f / dt - this.side) * Math.min(1, dt / .05);
      const drag = ((.03 + (this.deep ? .16 * this.sink / this.deep + .75 * this.dive : 0)) * N + .0052 * al * al + .10 * Math.abs(f / dt)) * dt; al -= Math.sign(al) * Math.min(Math.abs(al), drag); this.vx = n[0] * al + T[0] * w; this.vz = n[1] * al + T[1] * w;
      // the edge on the downhill side digs in
      const wrong = !this.deep && Math.abs(w) > Math.max(1, .2 * Math.abs(al)) && this.tilt * Math.sign(w) > (Math.abs(w) > 2 ? -.03 : .03); this.risk = wrong ? this.risk + dt : 0; 
      // hardly moving, on the edge that points down the hill: nothing holds the body, it tips over
      const over = !this.deep && this.tilt * T[1] > .1 && Math.abs(T[1]) > .5 && this.speed < 1.2; this.tip = over ? this.tip + dt : 0; if (this.risk > .05 || this.tip > .4) { this.fell = this.risk > .05 ? Math.sign(w) : Math.sign(this.tilt); this.fallT = 0; this.fallLean = Math.atan2(this.side, gn); }
    } else { this.side *= 1 - Math.min(1, dt / .12); this.vz += gs * dt; }
    this.x += this.vx * dt; this.z += this.vz * dt; return this;
  }
  /** After a caught edge: over it goes, and slides to a stop. */
  slide(dt, gs, gn, h) {
    this.fallT += dt; const v = this.speed, brake = this.fallT < .35 ? 1 : 6.5; if (v > 0) { const k = Math.max(0, v - brake * dt) / v; this.vx *= k; this.vz *= k; } this.x += this.vx * dt; this.z += this.vz * dt; this.y = h; this.vy = 0; this.air = false;
    this.Y += (h + LEG - this.Y) * Math.min(1, dt / .15); this.tilt += (this.fell * .75 - this.tilt) * Math.min(1, dt / .12); this.rate *= 1 - dt * 4; this.psi = turnTo(this.psi - this.rate * dt); this.side *= 1 - dt * 6; this.load = 1; this.fore *= 1 - dt * 3; return this;
  }
  /** Numbers of this moment, for the body, the camera and the track. */
  frame() {
    const c = this.cmd; return { t: this.t, x: this.x, y: this.y, z: this.z, vx: this.vx, vz: this.vz, psi: this.psi, tilt: this.tilt, fore: this.fore, pitch: this.pitch, leg: this.Y - this.y, side: this.side / (G * Math.cos(this.slope)), load: this.load, air: this.air ? 1 : 0, fell: this.fell, fallT: this.fallT, along: this.along, slip: this.slip, rate: this.rate, open: c.open, bow: c.bow, look: c.look, arms: c.arms, loose: c.loose || 0, sink: this.sink, trim: this.deep && !this.air ? this.ahead * clamp(.11 - .22 * this.fore * this.ahead - .42 * this.dive, -.38, .24) : 0, dive: this.dive };
  }
}

/** Rides a list of parts. Each part: { do: what the rider does (or a function of the ride), until(ride, seconds in this part), ease: seconds to get there }. */
export function pilot(setup, parts, { max = 40 } = {}) {
  const ride = new Ride(setup), frames = [], marks = []; let cmd = { ...REST, ...setup.start }, n = 0; ride.tilt = cmd.edge; ride.fore = cmd.fore; ride.cmd = cmd; if (cmd.edge) ride.side = -G * Math.sin(ride.slope) * toes(ride.psi)[1];
  let i = 0, t0 = 0;
  for (; ride.t < max; ) {
    const p = parts[i]; if (!p) break; const goal = { ...REST, ...(typeof p.do === 'function' ? p.do(ride, ride.t - t0) : p.do) }, k = Math.min(1, DT / ((p.ease ?? .3) / 2.2)), next = {}; for (const j in goal) next[j] = (cmd[j] ?? goal[j]) + (goal[j] - (cmd[j] ?? goal[j])) * k; cmd = next;
    ride.step(cmd); if (n++ % KEEP === 0) frames.push(ride.frame());
    if (ride.fell ? ride.fallT > 2.1 : p.until(ride, ride.t - t0)) { marks.push(ride.t); t0 = ride.t; i++; if (ride.fell) break; }
  }
  return { frames, marks, fell: ride.fell, slope: setup.slope, ground: setup.ground, end: ride };
}
/** The moment between two stored frames. */
export function at(run, time) {
  const F = run.frames, s = clamp((time - F[0].t) * 60, 0, F.length - 1), i = Math.min(F.length - 2, Math.floor(s)), k = s - i, a = F[i], b = F[i + 1], o = {}; for (const j in a) o[j] = a[j] + (b[j] - a[j]) * k; o.psi = a.psi + turnTo(b.psi - a.psi) * k; o.fell = b.fell; return o;
}
/** A body does not jump from lean to lean: it starts a turn before the board does. Averages over the moments around each one. */
export function smooth(run, width = 9) {
  const F = run.frames, keys = ['side', 'tilt', 'fore', 'leg', 'load']; const src = keys.map((k) => F.map((f) => f[k])); F.forEach((f, i) => keys.forEach((k, j) => { if (k !== 'side') return; let s = 0, w = 0; for (let d = -width; d <= width; d++) { const q = src[j][i + d]; if (q === undefined) continue; const g = Math.exp(-((d / width * 2) ** 2)); s += q * g; w += g; } f[k] = s / w; })); return run;
}
/** Angle between where the board points and where it goes: 0 is a carve. */
export const skid = (f) => { const v = Math.hypot(f.along, f.slip); return v < .3 ? 0 : Math.atan2(Math.abs(f.slip), Math.abs(f.along)); };
