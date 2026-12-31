// Riding yourself: how the point on the board becomes what the rider does, and the exercises that watch you do it.
import { REST, skid } from './ride.js';
const D = Math.PI / 180, kmh = (v) => v * 3.6;
export const START = { heel: { psi: 90 * D, start: [-.5, 0] }, run: { psi: 62 * D, speed: 4, start: [-.45, 0] } };
/** x: -1 heels .. 1 toes, y: -1 back foot .. 1 front foot. */
export const drive = (x, y, ride) => { const edge = Math.sign(x) * (Math.abs(x) * 20 + x * x * 27) * D, back = ride.along < -.5; return { ...REST, edge, fore: y, steer: back ? -.3 : .3, leg: .06 - Math.abs(edge) * .24, open: back ? -.4 : .45 }; };
/** The side of the board that would catch now: 1 toes, -1 heels, 0 neither. */
export const danger = (f) => (f.air || f.sink || Math.abs(f.slip) < .75 ? 0 : Math.sign(f.slip));

/** Counts turns: from pointing across the hill, through straight down, to across on the other side. */
export class Tally {
  constructor(wide = 38) { this.wide = wide; this.turns = 0; this.top = 0; this.side = 0; this.clean = 0; this.dist = 0; this.slid = 0; this.n = 0; this.last = null; }
  add(f) { const v = Math.hypot(f.vx, f.vz), away = Math.abs(f.psi) > Math.PI / 2 ? Math.PI - Math.abs(f.psi) : Math.abs(f.psi), s = Math.sign(f.vx); this.top = Math.max(this.top, v); this.dist = f.z; if (v > 1) { this.slid += skid(f); this.n++; } if (away > this.wide * D && v > .5 && s) { if (this.side && s !== this.side) { this.turns++; this.last = this.slid / Math.max(1, this.n) / D; this.clean = this.last < 9 ? this.clean + 1 : 0; this.slid = this.n = 0; } this.side = s; } return this; }
}
export const GOALS = [
  { id: 'free', name: 'Free ride', level: 'none', slope: 12, from: 'heel', about: 'No task. Play with the point and see what the board does.', tell: (t) => [`${t.turns} turns`, null] },
  { id: 'stop', name: 'Slip and stop', level: 'green', slope: 13, from: 'heel', about: 'Slip 12 metres down the hill on your heels, never faster than 9 km/h, then stop.', tell: (t, f) => (kmh(t.top) > 9 ? ['Faster than 9 km/h. Start again and lift the toes sooner.', false] : t.dist < 12 ? [`${Math.max(0, 12 - t.dist).toFixed(0)} m to go`, null] : Math.hypot(f.vx, f.vz) > .15 ? ['Now stop: more heel edge', null] : ['Stopped, and in control all the way.', true]) },
  { id: 'link', name: 'Six linked turns', level: 'green', slope: 12, from: 'heel', about: 'Weight forward, wait until the nose points down, change edge, come round. Six times, without a fall.', tell: (t) => (t.turns >= 6 ? ['Six turns in a row.', true] : [`${t.turns} of 6 turns`, null]) },
  { id: 'slow', name: 'Steep and slow', level: 'black', slope: 21, from: 'heel', about: 'Get 60 metres down a steep run with at least four turns, never faster than 28 km/h.', tell: (t) => (kmh(t.top) > 28 ? ['Faster than 28 km/h. Finish each turn further across the hill.', false] : t.dist > 60 && t.turns >= 4 ? ['Sixty metres of steep hill, under control.', true] : [`${Math.max(0, 60 - t.dist).toFixed(0)} m to go, ${t.turns} turns`, null]) },
  { id: 'thin', name: 'Three carved turns', level: 'blue', slope: 8, from: 'run', wide: 16, about: 'Tilt the board far and leave the weight in the middle. Three turns in a row with a thin track.', tell: (t) => (t.clean >= 3 ? ['Three carves in a row.', true] : [t.last === null ? 'Make the first turn' : t.clean ? `${t.clean} of 3 carved` : `That turn slid ${t.last.toFixed(0)}° sideways. More tilt, less push.`, null]) },
];
/** Why you fell, in words. */
export const why = (f) => (f.fell > 0 ? 'The toe edge caught. The board was sliding towards your toes, so the toe edge was the downhill edge. Stay on the heels until the nose points down.' : 'The heel edge caught. The board was sliding towards your heels, so the heel edge was the downhill edge. Stay on the toes until the nose points down.');
