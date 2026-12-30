// What a hold can do. Forces are in body weights: `cap` is what a hand of a regular climber can just hold,
// `into` how much it can pull you towards the wall for every part it carries, `rub` the same sideways.
export const KINDS = {
  jug:    { name: 'Jug',    cap: 1.00, into: 1.20, rub: .50, h: .028, n: .050, toe: .40 },
  edge:   { name: 'Edge',   cap: .58, into: .75, rub: .40, h: .012, n: .024, toe: .22 },
  pinch:  { name: 'Pinch',  cap: .58, into: .55, rub: .55, h: .020, n: .055, toe: .15 },
  sloper: { name: 'Sloper', cap: .52, into: .16, rub: .38, h: .045, n: .055, toe: .08 },
  foot:   { name: 'Foothold', cap: .16, into: .30, rub: .30, h: .012, n: .026, toe: .18 },
};
const rad = (a) => a * Math.PI / 180;
/** Direction the good side of a hold faces: 90 is up, 0 right, 180 left, 270 down. You pull the other way. */
export const facing = (h) => { const a = rad(h.dir ?? 90); return [Math.cos(a), Math.sin(a), 0]; };
/** Where a hand or a toe goes on hold h. `side` moves it along the edge, to make room for the other hand. */
export function spot(h, side = 0) { const k = KINDS[h.kind], d = facing(h), z = h.size || 1; return [h.u + d[0] * k.h * z + d[1] * side, h.v + d[1] * k.h * z - d[0] * side, k.n * z]; }
/** Down, seen from a wall that leans over you by `angle` degrees (negative: a slab). */
export const gravity = (angle) => [0, -Math.cos(rad(angle)), Math.sin(rad(angle))];

/**
 * The directions in which a contact can push the climber; any mix of them is possible.
 * limb 0, 1: hands. 2, 3: feet. mode: 'hold', 'heel', 'wall' (nothing there but the wall), 'off'.
 */
export function rays(limb, mode, h) {
  if (mode === 'off') return { R: [], cost: 1 };
  if (mode === 'wall') return { R: [[0, .62, 1], [0, -.62, 1], [.62, 0, 1], [-.62, 0, 1]], cost: .35 };
  const k = KINDS[h.kind], d = facing(h), t = [d[1], -d[0], 0], mix = (a, b, c) => [d[0] * a + t[0] * b, d[1] * a + t[1] * b, c], z = h.size || 1;
  if (limb < 2) return { R: [mix(1, 0, 0), mix(1, 0, -k.into), mix(1, k.rub, -k.into * .4), mix(1, -k.rub, -k.into * .4), mix(1, 0, .6)], cost: 1 / (k.cap * k.cap * z) };
  if (mode === 'heel') return { R: [mix(1, 0, 0), mix(1, 0, -.9), mix(1, .6, -.4), mix(1, -.6, -.4), mix(1, 0, .5)], cost: .35 };
  return { R: [mix(1, 0, 0), mix(1, 0, -k.toe), mix(1, .45, 0), mix(1, -.45, 0), mix(1, 0, .9)], cost: h.kind === 'sloper' ? .12 : .06 };
}
