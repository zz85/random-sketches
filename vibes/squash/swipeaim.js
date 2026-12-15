// The Aim swipe profile: the swipe moves a marker over the court, and the shot is what the marker is on.
// The court is laid out flat around the front wall: the side walls folded out to either side of it and the back
// wall below it (it is behind the camera). The marker starts at the foot of the front wall, straight ahead of where
// the ball will be played; up raises it, sideways runs it across (faster than up, so the height is easier to set) and
// on past the corner to a side wall, and down takes it to the back wall. The swipe's speed is the weight, and just
// over the tin it is the stroke as well: slow a drop, fast a kill.
import { W, FRONT_OUT } from './court.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// metres of court per screen (the short side) of swipe, across; and the swipe lengths up that end each band
export const AIM = { across: 12, low: 0.12, mid: 0.3, high: 0.46, killSpeed: 1.1, tap: 0.035 };

// dx, dy: the swipe in px (down the screen is +dy); secs its duration; size the screen's short side in px;
// x0 where across the court the ball will be played; tin its height; snap: pull the marker to the nicks and walls.
// Returns null for a tap, or { kind, side, pace, zone, intent, mark }: `intent` the extra fields of the swing
// (a point on the front wall, a boast's height, a nick), `mark` where to draw the marker: { s, x, z } with s
// one of front, left, right, back.
export function readAim(dx, dy, secs, size, x0 = W / 2, tin = 0.48, snap = true) {
  const len = Math.hypot(dx, dy) / size, speed = len / Math.max(0.04, secs), up = -dy / size;
  if (len < AIM.tap) return null;
  const u = x0 + (dx / size) * AIM.across;
  // down, more down than across: the back wall, to come back off it on the side the marker is on
  if (dy / size > 0.05 && dy > 0.8 * Math.abs(dx)) {
    const side = u < W / 2 ? 'L' : 'R';
    return { kind: 'backwall', side, pace: clamp(speed / 3, 0, 1), zone: 'back', intent: {}, mark: { s: 'back', x: clamp(u, 0.3, W - 0.3), z: 1.6 } };
  }
  // the height on the wall: just over the tin for the first stretch, drive height, then lob height
  const t = Math.max(0, up), z = t <= AIM.low ? tin + 0.08 + 0.42 * (t / AIM.low)
    : t <= AIM.mid ? tin + 0.5 + (2.7 - tin - 0.5) * ((t - AIM.low) / (AIM.mid - AIM.low))
      : Math.min(FRONT_OUT - 0.25, 2.7 + 1.6 * ((t - AIM.mid) / (AIM.high - AIM.mid)));
  const band = t <= AIM.low ? 'low' : t <= AIM.mid ? 'mid' : 'high';
  // past the corner: a side wall, for a boast (off the far one, a reverse boast), higher on the front the higher on the side
  const past = snap ? 0.15 : 0;
  if (u < -past || u > W + past) {
    const wall = u < 0 ? 'left' : 'right';
    return { kind: 'boast', side: wall === 'left' ? 'L' : 'R', pace: clamp(speed / 3, 0, 1), zone: 'side', intent: { boastZ: 0.55 + 0.45 * z }, mark: { s: wall, x: wall === 'left' ? 0 : W, z } };
  }
  const x = clamp(u, 0.05, W - 0.05), side = x < W / 2 ? 'L' : 'R';
  // low in a front corner: the nick, the ball's first bounce where the floor meets that side wall
  const nickW = snap ? 0.55 : 0.25;
  if (band === 'low' && (x < nickW || x > W - nickW)) {
    const kill = speed > AIM.killSpeed;
    return { kind: kill ? 'kill' : 'drop', side, pace: kill ? clamp((speed - AIM.killSpeed) / 2, 0, 1) : clamp(speed / AIM.killSpeed, 0, 1), zone: 'nick',
      intent: { nick: true, depth: kill ? 2.2 : 1.1 }, mark: { s: 'front', x: side === 'L' ? 0 : W, z: tin } };
  }
  const wall = { x, z }, mark = { s: 'front', x, z };
  if (band === 'low') {
    const kill = speed > AIM.killSpeed;
    return { kind: kill ? 'kill' : 'drop', side, pace: kill ? clamp((speed - AIM.killSpeed) / 2, 0, 1) : clamp(speed / AIM.killSpeed, 0, 1), zone: 'tin', intent: { wall }, mark };
  }
  // a drive or a lob is aimed by where it meets the front wall, and carries on the same line to its length, the
  // stroke's own height and weight deciding how deep: the wall point mirrored about the line of the ball
  const land = clamp(2 * x - x0, 0.25, W - 0.25);
  if (band === 'mid') return { kind: 'drive', side: land < W / 2 ? 'L' : 'R', pace: clamp((speed - 0.5) / 2.6, 0, 1), zone: 'mid', intent: { x: land }, mark };
  return { kind: 'lob', side: land < W / 2 ? 'L' : 'R', pace: clamp(speed / 2.5, 0, 1), zone: 'high', intent: { x: land }, mark };
}
