// Ball flight and bounces. A squash ball is a hollow 24 g rubber shell that loses most of its speed at every
// wall: gravity, quadratic air drag, and an impact model with a speed-dependent coefficient of restitution,
// Coulomb friction and spin (a thin shell, I = 2/3 m r^2), so cut makes a ball die off the front wall and a
// ball that grips comes off a wall squarer than it went in.
import { W, L, CEIL, BALL_R as R } from './court.js';

export const G = 9.81;
// drag deceleration = DRAG * v^2:  1/2 rho Cd A / m, with rho 1.2, Cd 0.47, A = pi r^2, m 24 g
export const DRAG = 0.5 * 1.2 * 0.47 * Math.PI * R * R / 0.024;
export const MU = 0.45;          // rubber on plaster or sealed maple
const KI = 1.5;                  // m r^2 / I for a thin shell

// Restitution against normal impact speed, for a ball at match temperature (about 45 C). Two anchors: dropped
// from 254 cm (7.06 m/s) it rebounds about 28 %, inside what the WSF ball specification allows a double yellow
// dot at 45 C (e = 0.53); and near 25 m/s it gives back about 0.35. The harder it is hit, the less it returns.
export const cor = (vn) => Math.min(0.58, Math.max(0.26, 0.829 - 0.150 * Math.log(Math.max(vn, 0.5))));

export const makeBall = () => ({ x: W / 2, y: L / 2, z: 1, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, rolling: false });
export const copyBall = (b, o = {}) => { o.x = b.x; o.y = b.y; o.z = b.z; o.vx = b.vx; o.vy = b.vy; o.vz = b.vz; o.wx = b.wx; o.wy = b.wy; o.wz = b.wz; o.rolling = b.rolling; return o; };
export const speedOf = (b) => Math.hypot(b.vx, b.vy, b.vz);

// Impact on a surface with inward unit normal n. Returns the normal speed it came in at.
function impact(b, nx, ny, nz) {
  const vn = b.vx * nx + b.vy * ny + b.vz * nz;
  if (vn >= 0) return 0;
  const e = cor(-vn), jn = -(1 + e) * vn;
  // velocity of the contact point along the surface: v_t + w x (-R n)
  const ux = b.vx - vn * nx - R * (b.wy * nz - b.wz * ny);
  const uy = b.vy - vn * ny - R * (b.wz * nx - b.wx * nz);
  const uz = b.vz - vn * nz - R * (b.wx * ny - b.wy * nx);
  const u = Math.hypot(ux, uy, uz);
  b.vx += jn * nx; b.vy += jn * ny; b.vz += jn * nz;
  if (u > 1e-9) {
    const j = Math.min(u / (1 + KI), MU * jn);      // grip if friction can stop the slip, else slide
    const tx = ux / u, ty = uy / u, tz = uz / u;
    b.vx -= j * tx; b.vy -= j * ty; b.vz -= j * tz;
    const k = j * KI / R;                           // spin picked up: (R j m / I) (n x t)
    b.wx += k * (ny * tz - nz * ty); b.wy += k * (nz * tx - nx * tz); b.wz += k * (nx * ty - ny * tx);
  }
  return -vn;
}

// Advance the ball by dt. Every surface it meets is pushed onto `events` as
// { s: 'front' | 'back' | 'left' | 'right' | 'floor' | 'ceil', x, y, z, vn, nick }.
export function stepBall(b, dt, events) {
  if (b.rolling) {
    const sp = Math.hypot(b.vx, b.vy);
    if (sp < 0.02) { b.vx = b.vy = 0; return; }
    const d = Math.min(sp, 1.2 * dt);
    b.vx -= d * b.vx / sp; b.vy -= d * b.vy / sp;
    b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.x < R) { b.x = R; b.vx = Math.abs(b.vx) * 0.4; } else if (b.x > W - R) { b.x = W - R; b.vx = -Math.abs(b.vx) * 0.4; }
    if (b.y < R) { b.y = R; b.vy = Math.abs(b.vy) * 0.4; } else if (b.y > L - R) { b.y = L - R; b.vy = -Math.abs(b.vy) * 0.4; }
    return;
  }
  let left = dt;
  for (let pass = 0; pass < 4 && left > 1e-9; pass++) {
    const k = DRAG * Math.hypot(b.vx, b.vy, b.vz) * left;
    b.vx -= k * b.vx; b.vy -= k * b.vy; b.vz -= k * b.vz + G * left;
    // earliest surface crossed in this step
    let f = 1, s = null;
    const nx = b.x + b.vx * left, ny = b.y + b.vy * left, nz = b.z + b.vz * left;
    if (ny < R && b.vy < 0) { const g = (R - b.y) / (ny - b.y); if (g < f) { f = g; s = 'front'; } }
    if (ny > L - R && b.vy > 0) { const g = (L - R - b.y) / (ny - b.y); if (g < f) { f = g; s = 'back'; } }
    if (nx < R && b.vx < 0) { const g = (R - b.x) / (nx - b.x); if (g < f) { f = g; s = 'left'; } }
    if (nx > W - R && b.vx > 0) { const g = (W - R - b.x) / (nx - b.x); if (g < f) { f = g; s = 'right'; } }
    if (nz < R && b.vz < 0) { const g = (R - b.z) / (nz - b.z); if (g < f) { f = g; s = 'floor'; } }
    if (nz > CEIL - R && b.vz > 0) { const g = (CEIL - R - b.z) / (nz - b.z); if (g < f) { f = g; s = 'ceil'; } }
    f = Math.max(0, f);
    b.x += b.vx * left * f; b.y += b.vy * left * f; b.z += b.vz * left * f;
    left *= 1 - f;
    if (!s) break;
    const ev = { s, x: b.x, y: b.y, z: b.z, vn: 0, nick: false };
    if (s === 'floor') {
      // the nick: floor and wall at once, and the ball rolls out
      const nick = b.x < R + 0.012 || b.x > W - R - 0.012 || b.y < R + 0.012 || b.y > L - R - 0.012;
      ev.vn = impact(b, 0, 0, 1);
      if (nick || b.vz < 0.35) { b.rolling = true; b.z = R; b.vz = 0; if (nick) { b.vx *= 0.5; b.vy *= 0.5; ev.nick = true; } }
    } else {
      const nick = b.z < R + 0.03 && s !== 'ceil';
      if (s === 'front') ev.vn = impact(b, 0, 1, 0);
      else if (s === 'back') ev.vn = impact(b, 0, -1, 0);
      else if (s === 'left') ev.vn = impact(b, 1, 0, 0);
      else if (s === 'right') ev.vn = impact(b, -1, 0, 0);
      else ev.vn = impact(b, 0, 0, -1);
      if (nick) { ev.nick = true; b.rolling = true; b.z = R; b.vz = 0; b.vx *= 0.5; b.vy *= 0.5; events.push(ev); events.push({ s: 'floor', x: b.x, y: b.y, z: R, vn: 0, nick: true }); return; }
    }
    events.push(ev);
    if (b.rolling) return;
  }
}
