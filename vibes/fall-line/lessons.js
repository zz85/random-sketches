// What is taught, and how it is ridden. A lesson has a good run and the usual mistake: both are commands to the simulation
// in ride.js, the outcome is its own. Every part of a run belongs to a step of the lesson.
import { pilot, smooth } from './ride.js';
const D = Math.PI / 180, wait = (s) => (_, t) => t > s, abs = Math.abs;
export const TOE = 1, HEEL = -1;

/** Slip straight down at a chosen speed: more edge when it gets faster, less when slower. */
const slip = (side, v, o = {}) => (r) => ({ edge: side * Math.max(5 * D, Math.min(30 * D, r.slope + (abs(r.slip) - v) * 9 * D + 1 * D)), fore: 0, leg: -.03, ...o });
/** Drift across the hill at a heading, on the heel edge. */
const drift = (deg) => (r) => ({ ...slip(HEEL, .8)(r), edge: -Math.max(9 * D, Math.min(22 * D, r.slope + (r.speed - 1.3) * 5 * D)), fore: Math.max(-.6, Math.min(.6, (r.psi - deg * D) * 1.5)), open: deg > 90 ? -.35 : .45 });
/** The old edge lets go while the nose drops. */
const fade = (side, deg = 6) => (r) => -side * deg * D * Math.max(0, Math.min(1, (side * r.psi / D - 22) / 45));
/** A turn onto `side`: flatten and put weight on the front foot, change edge when the nose points down, then come round. */
const turn = (side, s, { edge = 24, fore = .75, last = 78, down = 26, steer = .25, ease = .35, rise = .07, sink = -.08, hold = .5, open = .45 } = {}) => [
  { step: s, ease, do: (r) => ({ edge: fade(side)(r), fore, leg: rise, open }), until: (r, t) => side * r.psi < down * D || t > 5 },
  { step: s + 1, ease: ease + .1, do: { edge: side * edge * D, fore: fore * .75, leg: 0, steer, open }, until: (r, t) => -side * r.psi > 42 * D || t > 4 },
  { step: s + 2, ease: ease + .1, do: { edge: side * (edge + 3) * D, fore: .1, leg: sink, steer, open }, until: (r, t) => -side * r.psi > last * D || t > 3 },
  ...(hold ? [{ step: s + 2, ease: .3, do: { edge: side * edge * D, fore: 0, leg: -.05, open }, until: wait(hold) }] : [])];
const same = (parts, step) => parts.map((p) => ({ ...p, step })), flat = (o = {}) => ({ edge: 0, fore: .15, leg: -.04, ...o });
/** Rolls of snow across the slope. */
export const ROLLS = (x, z) => { const s = z - 7; if (s < 0 || s > 27) return 0; return .19 * (1 - Math.cos(s / 5.4 * 2 * Math.PI)); };

/** Moguls: rows of bumps, every second row shifted, so that a turn fits round each one. */
export const MOGUL = { wide: 2, long: 4.8, high: .46, from: 5 };
const rise = (k) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
export const MOGULS = (x, z) => { const m = MOGUL, s = z - m.from; return rise(s / 2.5 + 1) * rise((11 - abs(x)) / 2) * m.high * .5 * (1 + Math.cos(Math.PI * (x + m.wide / 2) / m.wide) * Math.cos(Math.PI * s / m.long)); };

const across = (side) => -side * 90 * D;                        // the heading with the board across and this edge up the hill

export const LESSONS = [
  { id: 'lift', name: 'Off the lift', level: 'green', group: 'Find your feet', slope: 3.2, view: [38, 13, 5.2],
    why: 'The first metres of the day, with only the front foot strapped in.',
    steps: [
      { title: 'Nose straight, foot on the pad', cue: 'Point the nose where the ramp goes. Stand up from the chair with your back foot on the pad, pressed against the back binding.', feel: 'Inside of the back boot touches the binding.' },
      { title: 'Weight on the front foot', cue: 'Lean gently over the strapped foot. Knees soft, both hands low over the board.', feel: 'The front shin rests on the tongue of the boot.' },
      { title: 'Look out, stay flat, let it run', cue: 'Look at the far end of the run-out and keep the base flat. The ground levels out and stops you, so you need no turn.', feel: 'Both soles flat, nothing pulls left or right.' }],
    bad: { title: 'Leaning back, away from the speed', text: 'With the weight on the loose back foot the front end is light. It wanders, the board swings round and the edge takes you with it.', short: 'Weight on the back foot' },
    good: { set: { speed: 1.9 }, parts: [{ step: 0, do: flat({ loose: 1, fore: .1 }), until: wait(1.8) }, { step: 1, do: flat({ loose: 1, fore: .55, leg: -.07 }), until: wait(2.2) }, { step: 2, do: flat({ loose: 1, fore: .4, leg: -.05 }), until: wait(3.4) }] },
    wrong: { set: { speed: 1.9, psi: .16 }, parts: [{ step: 0, do: flat({ loose: 1, fore: -.3, leg: .06 }), until: wait(1) }, { step: 0, do: flat({ loose: 1, fore: -1, leg: .09, look: 1 }), until: wait(4.5) }] } },

  { id: 'stance', name: 'Stance and straight glide', level: 'green', group: 'Find your feet', slope: 5.5, view: [62, 8, 4.4],
    why: 'Everything else starts from here. If a turn feels wrong later, come back to this.',
    steps: [
      { title: 'Stand square to the snow', cue: 'Your body is at a right angle to the slope, not upright like a tree. On a hill that feels like leaning forward.', feel: 'Even pressure under both feet, heel to toe.' },
      { title: 'Bend ankles and knees, not the waist', cue: 'Sink a little. The back stays long and the knees go out over the toes.', feel: 'Both shins press the boots.' },
      { title: 'Shoulders along the board, eyes ahead', cue: 'Hands low, one over the nose and one over the tail. Look 10 metres ahead, never at your feet.', feel: 'You could bounce at any time.' }],
    bad: { title: 'Stiff legs, bent waist, weight at the back', text: 'It feels safer to sit away from the hill. But the light nose no longer leads: the heavy tail wants to go first, so the board turns by itself.', short: 'Leaning back with stiff legs' },
    good: { set: { speed: 1.5 }, parts: [{ step: 0, do: flat({ leg: .05 }), until: wait(2) }, { step: 1, do: flat({ leg: -.13 }), until: wait(2.2) }, { step: 2, do: flat({ leg: -.08, open: .4 }), until: wait(2.6) }] },
    wrong: { set: { speed: 1.8, psi: .12 }, parts: [{ step: 0, do: flat({ fore: -.35, leg: .10, bow: .75, look: 1 }), until: wait(1.2) }, { step: 0, do: flat({ fore: -.9, leg: .10, bow: .85, look: 1 }), until: wait(3.4) }] } },

  { id: 'heelslip', name: 'Heel side slip', level: 'green', group: 'Find your feet', slope: 14, view: [28, 12, 4.8],
    why: 'Your brake, and the way down anything that is too steep.',
    steps: [
      { title: 'Board across, toes up', cue: 'Face down the hill and lift your toes. Only the heel edge touches the snow, and you stand still.', feel: 'Calves against the high backs, as if on the edge of a chair.' },
      { title: 'Lower the toes a little', cue: 'Let the toes sink by a few centimetres, no more. The board starts to slide. Your weight stays over the heel edge.', feel: 'The snow scrapes evenly under both heels.' },
      { title: 'Toes up again to stop', cue: 'Slow is always there: lift the toes. Practise start and stop until you choose the speed.', feel: 'Pressure grows under the heels.' }],
    bad: { title: 'Toes dropped too far', text: 'The board goes flat, the toe edge is on the downhill side, and it digs in. This is a caught edge: you are thrown forward down the hill. The uphill edge is the only one that may touch.', short: 'The downhill edge touched the snow' },
    good: { set: { psi: across(HEEL), start: { edge: -22 * D } }, parts: [{ step: 0, do: { edge: -23 * D, leg: -.08 }, until: wait(1.8) }, { step: 1, ease: .5, do: slip(HEEL, 1.6, { leg: -.09 }), until: wait(3.6) }, { step: 2, ease: .5, do: { edge: -25 * D, leg: -.12 }, until: (r, t) => r.speed < .05 && t > 1.6 }] },
    wrong: { set: { psi: across(HEEL), start: { edge: -22 * D } }, parts: [{ step: 0, do: { edge: -22 * D }, until: wait(1) }, { step: 1, ease: .5, do: slip(HEEL, 1.9), until: wait(1.7) }, { step: 1, ease: .5, do: { edge: 5 * D, leg: .06, look: 1 }, until: wait(3) }] } },

  { id: 'toeslip', name: 'Toe side slip', level: 'green', group: 'Find your feet', slope: 14, view: [152, 10, 4.8],
    why: 'The same brake with your back to the valley. Most people avoid it, which is why their toe turns are weak.',
    steps: [
      { title: 'Face up the hill, heels up', cue: 'Stand on the toe edge with the ankles bent. Push the hips forward over the edge, not the chest down.', feel: 'Shins press hard into the tongues.' },
      { title: 'Lower the heels a little', cue: 'The heels sink by a few centimetres and the board slides down behind you. Keep looking up the hill or over the front shoulder.', feel: 'Balls of both feet equally heavy.' },
      { title: 'Heels up to stop', cue: 'Press the knees towards the snow. The edge bites and you stop.', feel: 'Like kneeling into the hill.' }],
    bad: { title: 'Heels dropped too far', text: 'The heel edge is on the downhill side now. As soon as it touches you fall backwards, the hardest fall there is. A helmet is for this one.', short: 'The heels dropped too far' },
    good: { set: { psi: across(TOE), start: { edge: 22 * D } }, parts: [{ step: 0, do: { edge: 23 * D, leg: -.05 }, until: wait(1.8) }, { step: 1, ease: .5, do: slip(TOE, 1.5, { leg: -.05 }), until: wait(3.6) }, { step: 2, ease: .5, do: { edge: 25 * D, leg: -.09 }, until: (r, t) => r.speed < .05 && t > 1.6 }] },
    wrong: { set: { psi: across(TOE), start: { edge: 22 * D } }, parts: [{ step: 0, do: { edge: 22 * D }, until: wait(1) }, { step: 1, ease: .5, do: slip(TOE, 1.9), until: wait(1.7) }, { step: 1, ease: .5, do: { edge: -5 * D, leg: .08, bow: .4, look: 1 }, until: wait(3) }] } },

  { id: 'leaf', name: 'Falling leaf', level: 'green', group: 'Find your feet', slope: 13, view: [18, 20, 6.4],
    why: 'Weight between the feet is the steering wheel. This is where you learn it.',
    steps: [
      { title: 'Slip, then weight to the front', cue: 'From a heel side slip, move the hips over the front foot. The nose drops and you drift that way.', feel: 'Front heel heavier than the back heel.' },
      { title: 'Back to the middle', cue: 'Even out both feet. The board comes level and slows down.', feel: 'Both heels the same.' },
      { title: 'Weight to the other foot', cue: 'Now the tail drops and you drift back, riding switch without noticing. Look where you are going.', feel: 'Back heel heavier.' },
      { title: 'And settle', cue: 'Middle again, toes up, stop. Then do it all on the toe edge.', feel: 'You drew a leaf falling from a tree.' }],
    bad: { title: 'Turning the shoulders and nothing else', text: 'The arms point across the hill, but the weight stays in the middle, so the board just slips straight down. The board follows your weight, not your arms.', short: 'Arms steer, the weight does not move' },
    good: { set: { psi: across(HEEL), start: { edge: -18 * D } }, parts: [{ step: 0, ease: .5, do: slip(HEEL, 1.2), until: wait(1.2) }, { step: 0, ease: .5, do: drift(66), until: (r, t) => r.x > 2.6 || t > 5 }, { step: 1, ease: .5, do: (r) => ({ ...slip(HEEL, .4)(r), edge: -24 * D, fore: Math.max(-.6, Math.min(.6, (r.psi - 90 * D) * 1.4)) }), until: (r, t) => abs(r.along) < .35 && t > 1.2 || t > 5 }, { step: 2, ease: .5, do: drift(114), until: (r, t) => r.x < 1.2 && t > 2.4 || t > 7 }, { step: 3, ease: .5, do: (r) => ({ edge: -26 * D, leg: -.08, fore: Math.max(-.6, Math.min(.6, (r.psi - 90 * D) * 1.4)) }), until: (r, t) => r.speed < .1 && t > 1.4 || t > 5 }] },
    wrong: { set: { psi: across(HEEL), start: { edge: -18 * D } }, parts: [{ step: 0, ease: .5, do: slip(HEEL, 1.2), until: wait(1.2) }, { step: 0, ease: .5, do: slip(HEEL, 1.4, { open: 1.0, arms: 1 }), until: wait(3) }, { step: 0, ease: .5, do: slip(HEEL, 1.4, { open: -.8, arms: 1 }), until: wait(3) }] } },

  { id: 'toeturn', name: 'Turn onto the toes', level: 'green', group: 'Join the turns', slope: 12, view: [24, 22, 7],
    why: 'From the heel edge, through straight down, to the toe edge. The moment in the middle needs trust, not strength.',
    steps: [
      { title: 'Weight forward, board flat', cue: 'From a slow heel side ride across, move over the front foot and let the board go nearly flat. Wait: the nose turns down the hill by itself.', feel: 'Standing tall over the front foot.' },
      { title: 'Nose down: now the toes', cue: 'Only when the board points straight down, roll onto the front toes, then the back ones.', feel: 'Front shin presses first, back shin follows.' },
      { title: 'Come round and sink', cue: 'Look across the hill to where you want to go. Bend the knees, stay on the toe edge until you have slowed down.', feel: 'Hips over the edge, facing up the hill.' }],
    bad: { title: 'Leaning back at the start', text: 'Pointing downhill is scary, so the weight goes to the back foot. Then the nose cannot drop: the tail slides down first, and you go backwards on your heels.', short: 'Leaning back, so the nose never drops' },
    good: { set: { psi: 74 * D, speed: 1.6, start: { edge: -15 * D } }, parts: [{ step: 0, do: { edge: -15 * D, leg: -.05 }, until: wait(.8) }, ...turn(TOE, 0, { last: 82, hold: 1.0, steer: .35 })] },
    wrong: { set: { psi: 74 * D, speed: 1.6, start: { edge: -15 * D } }, parts: [{ step: 0, do: { edge: -15 * D, leg: -.05 }, until: wait(.8) }, { step: 0, ease: .6, do: slip(HEEL, 1.6, { fore: -.6, leg: .05, bow: .3, look: 1 }), until: wait(4.2) }] } },

  { id: 'heelturn', name: 'Turn onto the heels', level: 'green', group: 'Join the turns', slope: 12, view: [-24, 22, 7],
    why: 'From the toe edge to the heel edge. You see less at the start, so the head goes first.',
    steps: [
      { title: 'Look over the front shoulder, flatten', cue: 'From a toe side ride across, turn the head downhill, stand up over the front foot and let the board go nearly flat.', feel: 'Front foot heavy, shins let go of the boots.' },
      { title: 'Nose down: now the heels', cue: 'When the board points straight down, sit back over the heel edge as on a high stool, front heel first.', feel: 'Front calf touches the high back.' },
      { title: 'Come round and sink', cue: 'Open the front knee and the chest to where you are going. Keep the back upright, bend the knees.', feel: 'Both heels heavy, toes light.' }],
    bad: { title: 'Changing edge too early', text: 'The board still points across the hill when the heels go down. The heel edge is the downhill edge at that moment, and it catches. First the nose points down, then the edge changes.', short: 'Edge changed before the nose pointed down' },
    good: { set: { psi: -74 * D, speed: 1.6, start: { edge: 15 * D } }, parts: [{ step: 0, do: { edge: 15 * D, leg: -.05 }, until: wait(.8) }, ...turn(HEEL, 0, { last: 82, hold: 1.0, steer: .35 })] },
    wrong: { set: { psi: -74 * D, speed: 1.8, start: { edge: 15 * D } }, parts: [{ step: 0, do: { edge: 15 * D, leg: -.05 }, until: wait(.8) }, { step: 0, ease: .3, do: { edge: 5 * D, fore: .12, leg: .04 }, until: (r, t) => abs(r.slip) > 1.45 || t > 5 }, { step: 1, ease: .3, do: { edge: -16 * D, leg: -.02 }, until: wait(3) }] } },

  { id: 'link', name: 'Linked turns', level: 'blue', group: 'Join the turns', slope: 13, view: [10, 30, 9.5],
    why: 'One turn is a trick, six in a row is snowboarding. The end of each turn is the start of the next.',
    steps: [
      { title: 'Finish the turn', cue: 'Ride each turn until the board points across the hill. That is where the speed goes, not in a brake at the end.', feel: 'You could stop now if you wanted.' },
      { title: 'Stand up to change edge', cue: 'Rise over the front foot. The board gets light and flat, and the nose drops.', feel: 'Tall and light between the turns.' },
      { title: 'Sink through the turn', cue: 'Roll onto the new edge and bend the knees slowly all the way round. Up between the turns, down inside them.', feel: 'Pressure builds, then lets go.' },
      { title: 'Keep the rhythm', cue: 'Say it aloud: up, and round. Up, and round. Every turn has the same size and the same speed.', feel: 'The next turn starts by itself.' }],
    bad: { title: 'Turns that are never finished', text: 'The board only swings a little left and right, so it points down the hill nearly all the time. Every turn is faster than the last, until you no longer dare to change edge.', short: 'Turns not finished, so the speed grows' },
    good: { set: { psi: -72 * D, speed: 2, start: { edge: 15 * D } }, parts: [{ step: 0, do: { edge: 16 * D, leg: -.06 }, until: wait(.7) }, ...(() => { const [a, b, c, d] = turn(HEEL, 0, { hold: .25 }), [e, f, g, h] = turn(TOE, 0, { hold: .25 }), all = (l, s) => l.map((p) => ({ ...p, step: s })); return [...all([a, b, c, d], 0), ...all([e], 1), ...all([f, g, h], 2), ...all([...turn(HEEL, 0, { hold: .1 }), ...turn(TOE, 0, { hold: .1 }), ...turn(HEEL, 0, { hold: .6 })], 3)]; })()] },
    wrong: { set: { psi: -50 * D, speed: 2.5, start: { edge: 12 * D } }, parts: [0, 1, 2, 3, 4, 5].flatMap((i) => same(turn(i % 2 ? TOE : HEEL, 0, { last: 24, down: 12, hold: 0, edge: 17, fore: .95, steer: .1, rise: .06, sink: .02 }).map((p, j) => (j === 1 ? { ...p, until: (r, t) => -(i % 2 ? 1 : -1) * r.psi > 24 * D || t > 3 } : p)).slice(0, 2), 0)) } },

  { id: 'carve', name: 'Carved turns', level: 'blue', group: 'Level up', slope: 10, view: [160, 12, 7.5],
    why: 'The board has a curve cut into its side. Tilt it, wait, and it turns by itself, with no skid and no brake.',
    steps: [
      { title: 'Tilt and wait', cue: 'Ride with some speed, roll the board on its edge and do nothing else. No push with the back foot.', feel: 'The board pulls you round.' },
      { title: 'Change edge early', cue: 'Roll across to the other edge while the board still runs across the hill, before it turns down. In a carve this is safe, because the board runs along its edge and does not slip sideways.', feel: 'A short moment of falling into the new turn.' },
      { title: 'Knees and hips in, chest up', cue: 'More speed allows more tilt. Get it from ankles, knees and hips while the shoulders stay level with the snow.', feel: 'Heavy legs, quiet upper body.' },
      { title: 'Read your track', cue: 'Look back: a carve leaves a line as thin as a pencil. A wide smear shows where the tail slipped.', feel: 'Silence. A skid is loud, a carve is not.' }],
    bad: { title: 'Pushing the tail round', text: 'The back leg kicks the tail out to force the turn. The edge breaks loose and the track is as wide as the board. It brakes well, but it is not a carve.', short: 'The back foot kicks the tail out' },
    good: { set: { psi: -48 * D, speed: 5.2, start: { edge: 28 * D } }, parts: [{ step: 0, ease: .3, do: { edge: 30 * D, leg: -.10 }, until: wait(.9) }, ...[0, 1, 2, 3, 4].map((i) => { const s = i % 2 ? TOE : HEEL; return [{ step: [0, 1, 2, 2, 3][i], ease: .38, do: { edge: s * (i > 1 ? 45 : 40) * D, fore: .12, leg: -.02 }, until: wait(.35) }, { step: [0, 1, 2, 2, 3][i], ease: .5, do: { edge: s * (i > 1 ? 47 : 42) * D, fore: .02, leg: -.15 }, until: (r, t) => -s * r.psi > 20 * D || t > 4 }]; }).flat()] },
    wrong: { set: { psi: -48 * D, speed: 5.2, start: { edge: 20 * D } }, parts: [{ step: 0, ease: .3, do: { edge: 22 * D, leg: -.04 }, until: wait(.5) }, ...[0, 1, 2, 3].flatMap((i) => { const s = i % 2 ? TOE : HEEL; return same([{ ease: .35, do: (r) => ({ edge: fade(s)(r), fore: .8, leg: .08 }), until: (r, t) => s * r.psi < 26 * D || t > 3 }, { ease: .25, do: { edge: s * 26 * D, fore: -.1, steer: 1.9, leg: -.04, open: .1 }, until: (r, t) => -s * r.psi > 72 * D || t > 3 }], 0); })] } },

  { id: 'short', name: 'Short turns on a steep run', level: 'black', group: 'Level up', slope: 24, view: [6, 18, 7.5],
    why: 'In a narrow or steep place you need the brake in every turn. The legs turn, the chest does not.',
    steps: [
      { title: 'Edge set', cue: 'Bend low and press both feet for a moment with the board across the hill. This is your brake and your springboard.', feel: 'A firm platform, one heartbeat long.' },
      { title: 'Come up and turn the legs', cue: 'The rebound makes the board light. Swing it through straight down at once, with the weight still over the front foot.', feel: 'The feet turn under a quiet chest.' },
      { title: 'Chest down the hill', cue: 'Shoulders and hands keep pointing to the valley. That winds you up like a spring, and the spring starts the next turn.', feel: 'A twist in the waist at the end of each turn.' },
      { title: 'One line, one speed', cue: 'Stay in a corridor as wide as a groomer. When it gets faster, finish the turn further, do not lean back.', feel: 'Steady beat.' }],
    bad: { title: 'Leaning into the hill', text: 'The steeper it is, the more the hill seems the safe side. But the weight goes to the back foot, the nose never comes round. The tail drops instead, and you slide off backwards.', short: 'Leaning to the hill, away from the valley' },
    good: { set: { psi: -70 * D, speed: 2.4, start: { edge: 28 * D } }, parts: [{ step: 0, do: { edge: 32 * D, leg: -.16, open: .8 }, until: wait(.6) }, ...[0, 1, 2, 3, 4, 5].flatMap((i) => same(turn(i % 2 ? TOE : HEEL, 0, { edge: 35, fore: .95, down: 30, last: 74, steer: 1.7, ease: .2, rise: .12, sink: -.17, hold: .12, open: .85 }), [0, 1, 2, 2, 3, 3][i]))] },
    wrong: { set: { psi: -70 * D, speed: 2.4, start: { edge: 28 * D } }, parts: [{ step: 0, do: { edge: 27 * D, leg: -.08 }, until: wait(.5) }, { step: 0, ease: .5, do: { edge: 23 * D, fore: -.12, leg: .03, bow: .3 }, until: wait(3.6) }] } },

  { id: 'bumps', name: 'Rollers and bumps', level: 'blue', group: 'Level up', slope: 7, ground: ROLLS, view: [80, 7, 6.6],
    why: 'The head travels in a straight line, the legs do the up and down.',
    steps: [
      { title: 'Come in low and loose', cue: 'Flat base, knees soft, weight in the middle. Choose a speed you like, because you will not brake in here.', feel: 'Legs half bent, room both ways.' },
      { title: 'Swallow the bump', cue: 'As the bump lifts the board, let the knees come up to the chest. Do not wait to be pushed.', feel: 'The same light pressure on top as before.' },
      { title: 'Push down behind it', cue: 'Stretch the legs into the hollow, so that the base never leaves the snow.', feel: 'Reaching for the ground with the feet.' }],
    bad: { title: 'Stiff legs', text: 'Straight legs pass every bump on to the body. The hill throws you up, the board loses the snow, and in the air you can neither turn nor brake.', short: 'Stiff legs, so the bump throws you' },
    good: { set: { speed: 4.6 }, parts: [{ step: 0, do: flat({ leg: -.02, fore: .1 }), until: (r) => r.z > 7 }, { step: 1, ease: .1, do: flat({ leg: .13, absorb: .92, fore: .05 }), until: (r) => r.z > 18.2 }, { step: 2, ease: .1, do: flat({ leg: .13, absorb: .92, fore: .05 }), until: (r) => r.z > 33 }, { step: 2, do: flat({ leg: -.02 }), until: wait(.7) }] },
    wrong: { set: { speed: 4.6 }, parts: [{ step: 0, do: flat({ leg: .1, fore: 0 }), until: (r) => r.z > 7 }, { step: 1, ease: .1, do: flat({ leg: .12, fore: -.1, stiff: 1500, arms: .6 }), until: (r) => r.z > 34 }] } },

  { id: 'powder', name: 'Powder', level: 'blue', group: 'Level up', slope: 16, deep: .34, view: [36, 15, 6],
    why: 'Deep snow has no hard ground to put an edge on. The whole base carries you, like a boat that starts to plane.',
    steps: [
      { title: 'Speed keeps you up', cue: 'Point the board down and let it run before the first turn. Slow means sinking. Stay on open, patrolled runs: beyond the ropes deep snow can slide, and there are holes around trees.', feel: 'The board rises and goes quiet.' },
      { title: 'Nose up, weight a touch back', cue: 'Press a little more on the back foot, just until the nose shows. Stay over the board, do not sit on the tail.', feel: 'Back thigh working, front foot light.' },
      { title: 'Both feet tilt together', cue: 'Roll the whole board slowly from side to side and wait for it. Wide, round turns down the hill, no kick with the back foot.', feel: 'Pushing against a pillow, not a rail.' },
      { title: 'Bounce from turn to turn', cue: 'Sink into the snow in the turn. It pushes back, and as you float up you roll over to the other side.', feel: 'Slow trampoline: heavy, light, heavy, light.' }],
    bad: { title: 'Weight in front, as on a groomer', text: 'On hard snow a loaded front foot starts the turn. Here it pushes the nose under. The board dives, the snow piles up in front of you, and you stop up to the knees.', short: 'Weight in front, so the nose dives' },
    good: { set: { speed: 4, start: { fore: -.3 } }, parts: [{ step: 0, do: { fore: -.28, leg: -.04 }, until: wait(1.5) }, { step: 1, ease: .5, do: { fore: -.42, leg: -.02 }, until: wait(1.3) }, ...[0, 1, 2, 3, 4].flatMap((i) => { const s = i % 2 ? TOE : HEEL, st = i < 2 ? 2 : 3, b = i < 2 ? 1 : 1.5; return [{ step: st, ease: .6, do: { edge: s * 26 * D, fore: -.26, leg: .07 * b }, until: wait(.5) }, { step: st, ease: .6, do: { edge: s * 33 * D, fore: -.3, leg: -.12 * b }, until: (r, t) => -s * r.psi > 30 * D || t > 3 }]; })] },
    wrong: { set: { speed: 5, start: { fore: -.2 } }, parts: [{ step: 0, do: { fore: -.2, leg: -.03 }, until: wait(1) }, { step: 0, ease: .5, do: { edge: -12 * D, fore: .6, leg: .02, bow: .25 }, until: (r, t) => r.speed < .15 || t > 5 }, { step: 0, ease: .5, do: { edge: 0, fore: .35, leg: .04, bow: .4, look: 1 }, until: wait(1.3) }] } },

  { id: 'moguls', name: 'Moguls', level: 'black', group: 'Level up', slope: 15, ground: MOGULS, fine: .4, view: [22, 22, 7],
    why: 'The bumps are where others turned. Use them: each one lifts you, and that is the moment to turn. Do the rollers and the short turns first.',
    steps: [
      { title: 'Look two bumps ahead', cue: 'Slow down before the first one and pick a line. Plan the next turn while you still make this one.', feel: 'Eyes far, knees ready.' },
      { title: 'Turn on the top', cue: 'On the crest only the middle of the board touches the snow. Let the knees come up, weight over the front foot, and turn the legs.', feel: 'The board swings round as if on a pin.' },
      { title: 'Slip down the back of it', cue: 'Stretch the legs and scrape down the far side with the new edge. This is where you brake.', feel: 'Steady scraping, feet reaching for the hollow.' },
      { title: 'Absorb and turn again', cue: 'As the next bump comes, bend before it hits you. One bump, one turn, hands always in front.', feel: 'Head level, legs like springs.' }],
    bad: { title: 'Stiff legs, straight over the tops', text: 'Without turns nothing brakes, and without bent knees the bump kicks you into the air. You come down crooked on the next one, and the edge catches.', short: 'Stiff and straight, thrown off the bump' },
    good: { set: { psi: -84 * D, x: 1, z: 1, start: { edge: 20 * D } }, parts: [] }, wrong: { set: { psi: 0, speed: 4.5, x: -1 }, parts: [] } },

  { id: 'switch', name: 'Riding switch', level: 'blue', group: 'Level up', slope: 11, view: [16, 22, 7.5],
    why: 'Backwards is a second first day, but a short one. It evens out your legs, and you need it to land a 180.',
    steps: [
      { title: 'Turn the head first', cue: 'The tail is the nose now. Look over the other shoulder and let the hips follow a little.', feel: 'Chin over the new front shoulder.' },
      { title: 'Weight on the new front foot', cue: 'Everything you know still holds, with the other foot. Move over it, go nearly flat, and wait for the tail to drop.', feel: 'Your usual back foot is heavy. It feels wrong, and it is right.' },
      { title: 'Change edge, come round', cue: 'Pointing down, roll on to the toes, front foot first. Small tilt, slow speed, big turns.', feel: 'Learning again, but faster.' }],
    bad: { title: 'Weight on the old front foot', text: 'Habit puts you on your usual front foot, which is now at the back. The nose wants to lead again, so the board swings round and you ride forwards.', short: 'Weight on the wrong foot for this direction' },
    good: { set: { psi: 100 * D, speed: -1.6, start: { edge: -14 * D, open: -.4 } }, parts: [{ step: 0, do: { edge: -14 * D, open: -.45, leg: -.05 }, until: wait(1.5) }, { step: 1, ease: .4, do: { edge: -3 * D, fore: -.85, leg: .06, open: -.45 }, until: (r, t) => abs(r.psi) > 154 * D || t > 5 }, { step: 2, ease: .45, do: { edge: 23 * D, fore: -.55, open: -.45, steer: -.35 }, until: (r, t) => (r.psi < 0 && r.psi > -138 * D) || t > 4 }, { step: 2, ease: .45, do: { edge: 26 * D, fore: -.08, leg: -.08, open: -.45, steer: -.35 }, until: (r, t) => (r.psi < 0 && r.psi > -102 * D) || t > 3 }, { step: 2, do: { edge: 24 * D, leg: -.06, open: -.4 }, until: wait(.9) }] },
    wrong: { set: { psi: 100 * D, speed: -1.6, start: { edge: -14 * D, open: -.4 } }, parts: [{ step: 0, do: { edge: -14 * D, open: -.45, leg: -.05 }, until: wait(1) }, { step: 1, ease: .5, do: slip(HEEL, 1.2, { fore: .5, open: .2, look: .6 }), until: wait(4) }] } },

  { id: 'ollie', name: 'Ollie', level: 'blue', group: 'Off the snow', slope: 8, view: [70, 5, 5],
    why: 'A jump without a jump. The board is the spring, and the tail is where you load it.',
    steps: [
      { title: 'Glide flat and sink', cue: 'Straight, slow and flat. Bend the knees as if you were going to sit.', feel: 'Even weight, still shoulders.' },
      { title: 'Load the tail', cue: 'Move the hips to the back foot and pull the front knee up. The nose lifts and the tail bends.', feel: 'All your weight on a springy back foot.' },
      { title: 'Spring, then level out', cue: 'Jump off the back foot, then pull the back knee up too, so that the board is level in the air.', feel: 'Front knee, back knee, one after the other.' },
      { title: 'Land on both feet, soft', cue: 'Reach for the snow, touch down flat with both feet together and let the knees take it.', feel: 'A quiet landing.' }],
    bad: { title: 'Hopping with both feet', text: 'Without the tail the board is only a weight you have to lift. The hop is half as high, and stiff legs land hard.', short: 'Both feet hop, the tail does nothing' },
    good: { set: { speed: 3.2 }, parts: [{ step: 0, do: flat({ leg: -.03 }), until: wait(.9) }, { step: 0, ease: .4, do: flat({ leg: -.24, fore: 0 }), until: wait(.7) }, { step: 1, ease: .28, do: flat({ leg: -.27, fore: -.75, pitch: .30 }), until: wait(.42) }, { step: 2, ease: .3, do: { leg: .2, fore: -.8, pitch: .50, stiff: 330 }, until: (r, t) => r.air || t > .7 }, { step: 2, ease: .22, do: { leg: -.24, pitch: .02, fore: 0 }, until: (r, t) => r.air && r.vy < -.6 || t > .8 }, { step: 3, ease: .2, do: { leg: 0, pitch: 0, stiff: 160 }, until: (r, t) => !r.air || t > .8 }, { step: 3, ease: .2, do: flat({ leg: -.2, stiff: 160 }), until: wait(.4) }, { step: 3, ease: .5, do: flat({ leg: -.05 }), until: wait(1) }] },
    wrong: { set: { speed: 3.2 }, parts: [{ step: 0, do: flat({ leg: .02 }), until: wait(1.1) }, { step: 0, ease: .3, do: flat({ leg: -.10, fore: 0 }), until: wait(.45) }, { step: 2, ease: .35, do: { leg: .2, stiff: 330 }, until: (r, t) => r.air || t > .6 }, { step: 2, ease: .2, do: { leg: -.02, arms: .7 }, until: (r, t) => !r.air || t > .8 }, { step: 3, ease: .2, do: flat({ leg: .05, stiff: 500 }), until: wait(1.2) }] } },

  { id: 'spin', name: 'Frontside 180', level: 'black', group: 'Off the snow', slope: 9, view: [40, 9, 6],
    why: 'Half a turn with the chest to the valley, landed switch. Learn the ollie and riding switch first.',
    steps: [
      { title: 'Wind up', cue: 'Glide slowly on a nearly flat board, a little on the heels. Sink and turn the shoulders the other way, towards your toes.', feel: 'A twist in the waist, ready to let go.' },
      { title: 'Unwind and jump', cue: 'Open the front shoulder to the valley, then jump. The shoulders start the spin, the board follows once it is off the snow.', feel: 'The front arm leads.' },
      { title: 'Knees up, eyes on the landing', cue: 'Pull the knees up and let the legs finish the half turn. Look at the snow below you, not at the sky.', feel: 'The board swings under you.' },
      { title: 'Land switch', cue: 'Touch down with the tail pointing straight down the hill, flat and soft, weight in the middle. Ride away backwards.', feel: 'Both feet together, knees bent.' }],
    bad: { title: 'Jumping without the shoulders', text: 'Only the legs try to turn the board, so it stops halfway. You land with the board across the hill and flat, and the downhill edge catches.', short: 'Shoulders did not turn, landed sideways' },
    good: { set: { speed: 3.2 }, parts: [{ step: 0, do: flat({ leg: -.05, edge: -2 * D }), until: wait(.9) }, { step: 0, ease: .4, do: { edge: -4 * D, leg: -.26, open: -.35, bow: .1 }, until: wait(.75) }, { step: 1, ease: .3, do: { leg: .2, open: 1.05, stiff: 330, spin: -1.8, edge: -3 * D, fore: -.3, pitch: .12 }, until: (r, t) => r.air || t > .7 }, { step: 2, ease: .1, do: { leg: -.22, open: .7, spin: -9.2 }, until: (r, t) => abs(r.psi) > 116 * D || !r.air }, { step: 2, ease: .1, do: { leg: -.08, open: 0, spin: 0 }, until: (r, t) => !r.air || t > .6 }, { step: 3, ease: .2, do: { leg: -.22, stiff: 160, open: -.35 }, until: wait(.45) }, { step: 3, ease: .4, do: (r) => ({ edge: 0, fore: -.35, leg: -.06, open: -.4 }), until: wait(1.5) }] },
    wrong: { set: { speed: 3.2 }, parts: [{ step: 0, do: flat({ leg: -.03 }), until: wait(.9) }, { step: 0, ease: .4, do: { leg: -.22, open: .1 }, until: wait(.6) }, { step: 1, ease: .32, do: { leg: .2, open: -.1, stiff: 300 }, until: (r, t) => r.air || t > .7 }, { step: 2, ease: .1, do: { leg: -.12, open: -.5, spin: -3.6 }, until: (r, t) => !r.air || t > .9 }, { step: 3, ease: .3, do: { leg: -.1, open: -.3 }, until: wait(1.5) }] } },

  { id: 'backspin', name: 'Backside 180', level: 'black', group: 'Off the snow', slope: 9, view: [-36, 10, 6],
    why: 'The other way round: your back turns to the valley, and you land switch without seeing much of it. The frontside 180 comes first.',
    steps: [
      { title: 'Wind up on the toes', cue: 'Glide slowly with a little pressure on the toes. Sink, and open the shoulders towards the nose and the valley.', feel: 'Balls of the feet, and a twist in the waist.' },
      { title: 'Unwind and jump', cue: 'Swing the front arm and shoulder across, back up the hill, and jump off the toes. The head goes along.', feel: 'Front hand passes your knees.' },
      { title: 'Knees up, eyes on the snow', cue: 'Pull the knees up and look at the snow under you. You do not see the landing first, so trust half a turn and no more.', feel: 'Compact, turning slowly.' },
      { title: 'Land switch, stay low', cue: 'Touch down with the tail pointing straight down the hill, flat and soft. Only then look over the new front shoulder.', feel: 'Both feet together, chest still facing sideways.' }],
    bad: { title: 'Looking back at the take-off', text: 'The head stays behind to see what happens, and the body stops with it. The board lands across the hill, the heel edge is on the downhill side, and you fall on your back.', short: 'Head stayed behind, landed with the back downhill' },
    good: { set: { speed: 3.2 }, parts: [{ step: 0, do: flat({ leg: -.05, edge: 2 * D }), until: wait(.9) }, { step: 0, ease: .4, do: { edge: 4 * D, leg: -.26, open: .95, bow: .1 }, until: wait(.75) }, { step: 1, ease: .3, do: { leg: .2, open: -.45, stiff: 330, spin: 1.8, edge: 3 * D, fore: -.3, pitch: .12 }, until: (r, t) => r.air || t > .7 }, { step: 2, ease: .1, do: { leg: -.22, open: -.3, spin: 9.2, look: .8 }, until: (r, t) => abs(r.psi) > 116 * D || !r.air }, { step: 2, ease: .1, do: { leg: -.08, open: 0, spin: 0, look: .8 }, until: (r, t) => !r.air || t > .6 }, { step: 3, ease: .2, do: { leg: -.22, stiff: 160, open: -.2, look: .5 }, until: wait(.45) }, { step: 3, ease: .4, do: { edge: 0, fore: -.35, leg: -.06, open: -.4 }, until: wait(1.5) }] },
    wrong: { set: { speed: 3.2 }, parts: [{ step: 0, do: flat({ leg: -.03 }), until: wait(.9) }, { step: 0, ease: .4, do: { leg: -.22, open: .5 }, until: wait(.6) }, { step: 1, ease: .32, do: { leg: .2, open: .6, stiff: 300 }, until: (r, t) => r.air || t > .7 }, { step: 2, ease: .1, do: { leg: -.12, open: .9, spin: 3.6 }, until: (r, t) => !r.air || t > .9 }, { step: 3, ease: .3, do: { leg: -.1, open: .3 }, until: wait(1.5) }] } },
];
// Moguls are ridden bump by bump: a turn starts when its crest comes.
{ const m = LESSONS.find((l) => l.id === 'moguls'), soft = { absorb: .88, leg: .08, stiff: 420 }, crest = (n) => MOGUL.from + n * MOGUL.long;
  // on the way to the next crest: far enough across to meet it
  const reach = (s, n) => (r) => { const need = (MOGUL.wide / 2 * (n % 2 ? 1 : -1) - .4 - r.x) * -s, want = Math.max(44, Math.min(80, 66 - 26 * need)); return { ...soft, edge: s * Math.max(9, Math.min(32, 17 + 5 * Math.max(0, Math.min(1.5, need)) + (r.speed - 2.8) * 9)) * D, fore: .1, spin: s * Math.max(-1.6, Math.min(1.2, (s * r.psi / D + want) * .05)), open: .75 }; };
  m.good.parts = [{ step: 0, do: slip(TOE, 1.2, { open: .75, leg: -.05 }), until: wait(1.4) }, { step: 0, do: reach(TOE, 0), until: (r, t) => r.z > crest(0) - .9 || t > 9 }, ...[0, 1, 2, 3, 4, 5].flatMap((n) => { const s = n % 2 ? TOE : HEEL; return [
    { step: n ? 3 : 1, ease: .16, do: (r) => ({ ...soft, edge: fade(s)(r), fore: 1, spin: s * 2.2, open: .75 }), until: (r, t) => s * r.psi < 26 * D || t > 2.5 },
    { step: n ? 3 : 1, ease: .18, do: { ...soft, edge: s * 30 * D, fore: .6, spin: s * 2.2, open: .75 }, until: (r, t) => -s * r.psi > 34 * D || t > 2 },
    { step: n ? 3 : 2, ease: .22, do: reach(s, n + 1), until: (r, t) => r.z > crest(n + 1) - .9 || t > 5 }]; })];
  m.wrong.parts = [{ step: 0, do: flat({ leg: .08, stiff: 900 }), until: (r) => r.z > crest(0) - 1 }, { step: 0, ease: .3, do: (r) => ({ leg: .13, stiff: 1500, fore: -.25, arms: .7, open: .2, edge: -2 * D, spin: r.air ? 2.6 : 0 }), until: (r) => r.z > 60 }]; }
export const lesson = (id) => LESSONS.find((l) => l.id === id);
/** Runs both ways of a lesson. steps: [from, to] of every step in seconds. */
const done = new Map();
export function ridden(l, way = 'good') {
  const key = l.id + way; if (done.has(key)) return done.get(key); const { set, parts } = l[way], run = smooth(pilot({ slope: l.slope, ground: l.ground, deep: l.deep, ...set }, parts)), xs = run.frames.map((f) => f.x), mid = (Math.min(...xs) + Math.max(...xs)) / 2; run.steps = []; if (!l.ground) for (const f of run.frames) f.x -= mid;   // in the middle of the run
  let from = run.frames[0].t; run.marks.forEach((m, i) => { const s = parts[i].step, n = parts[i + 1]?.step; if (n !== s || i === run.marks.length - 1) { run.steps[s] = [from, m]; from = m; } }); run.length = run.frames.at(-1).t; done.set(key, run); return run;
}
