// Five problems, easiest first. Places in metres from the foot of the wall: u to the right, v up along it. dir: the way the good side faces.
const H = (id, u, v, kind, dir = 90, size = 1) => ({ id, u, v, kind, dir, size });
export const ROUTES = [
  { id: 'ladder', name: 'Warm up', grade: 'Easy', angle: 0, about: 'Big holds, no tricks. Hands and feet take turns.', height: 4, start: [1, 2], top: 9,
    holds: [H(1, -.22, 1.42, 'jug'), H(2, .22, 1.42, 'jug'), H(3, -.28, .38, 'foot', 90, 1.6), H(4, .26, .42, 'foot', 90, 1.6), H(5, .30, 1.95, 'jug'), H(6, -.24, 2.30, 'jug'), H(7, -.30, .92, 'foot', 90, 1.5), H(8, .28, 2.78, 'jug'), H(9, 0, 3.25, 'jug', 90, 1.4), H(10, .34, 1.12, 'foot', 90, 1.5), H(11, -.05, 1.62, 'foot', 90, 1.4)] },
  { id: 'slab', name: 'Quiet feet', grade: 'Easy', angle: -14, about: 'A slab. The hands only keep balance, all the work is in the feet.', height: 4, start: [1, 2], top: 8,
    holds: [H(1, -.20, 1.45, 'edge'), H(2, .18, 1.38, 'edge'), H(3, -.18, .36, 'foot'), H(4, .22, .30, 'foot'), H(5, .42, 1.90, 'sloper'), H(6, -.05, 2.25, 'edge'), H(7, .55, 2.55, 'edge', 120), H(8, .25, 3.15, 'jug', 90, 1.3), H(9, -.02, .82, 'foot'), H(10, .45, 1.02, 'foot'), H(11, .20, 1.50, 'foot')] },
  { id: 'door', name: 'Barn door', grade: 'Medium', angle: 6, about: 'The footholds are all on one side. Without a trick you swing open.', height: 4, start: [1, 2], top: 8,
    holds: [H(1, -.18, 1.50, 'jug'), H(2, .20, 1.45, 'jug'), H(3, .10, .40, 'foot', 90, 1.4), H(4, -.32, .48, 'foot', 90, 1.4), H(5, .62, 1.98, 'edge', 100, 1.4), H(6, .28, 2.35, 'jug', 110), H(7, .78, 2.72, 'jug', 120), H(8, .60, 3.25, 'jug', 90, 1.4), H(9, .22, .95, 'foot', 90, 1.4), H(10, .30, 1.42, 'foot', 90, 1.4)] },
  { id: 'twist', name: 'Hips in', grade: 'Medium', angle: 24, about: 'Leaning towards you, with far moves. Turn a hip to the wall and the arms get longer.', height: 4, start: [1, 2], top: 8,
    holds: [H(1, -.18, 1.40, 'jug'), H(2, .18, 1.40, 'jug'), H(3, -.32, .42, 'foot', 90, 1.5), H(4, .32, .42, 'foot', 90, 1.5), H(5, .30, 2.02, 'jug'), H(6, -.28, 2.50, 'jug'), H(7, .26, 2.98, 'jug'), H(8, 0, 3.42, 'jug', 90, 1.4), H(9, -.30, .98, 'foot', 90, 1.5), H(10, .36, 1.15, 'foot', 90, 1.5), H(11, -.10, 1.60, 'foot', 90, 1.5)] },
  { id: 'lean', name: 'Lean and pull', grade: 'Hard', angle: 10, about: 'Side pulls and an undercling. Look which way each hold faces, and lean the other way.', height: 4, start: [1, 2], top: 8,
    holds: [H(1, -.20, 1.42, 'jug'), H(2, .20, 1.42, 'jug'), H(3, -.28, .40, 'foot', 90, 1.5), H(4, .28, .40, 'foot', 90, 1.5), H(5, .38, 1.98, 'edge', 20, 1.7), H(6, -.38, 2.10, 'pinch', 160, 1.7), H(7, .10, 2.62, 'edge', 75, 1.7), H(8, .02, 3.22, 'jug', 90, 1.4), H(9, -.12, .88, 'foot', 90, 1.5), H(10, .36, 1.05, 'foot', 90, 1.5), H(11, -.26, 1.42, 'foot', 90, 1.4)] },
];
export const route = (id) => ROUTES.find((r) => r.id === id);
