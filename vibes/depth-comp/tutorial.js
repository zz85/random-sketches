// tutorial.js - the bot's dive as a lesson: the bot dives, and at each new thing it does the
// dive stops with a card that says what it is, why it matters and which button does it, and the
// button lights up each time the bot presses it.
//
//   const tut = new Tutorial(); every frame: const step = tut.check(dive, ctx) -> a step to show, or null
//   ctx: { botT, breatheUp, safety } (what the dive alone doesn't know)
const MONO_TXT = 'Kick (hold Z, let go): the dolphin kick. Hold for the downstroke, about a third of a second, let go for the upstroke, one kick about every second. Rhythm matters, not left and right.';
const BI_TXT = 'Kick: L, R, L, R (Z and X) on an even beat, about two kicks a second. Taking turns on the beat drives you; the same leg twice, or mashing, twists you and burns oxygen.';
const FIM_TXT = 'Pull (Z and X): hand over hand down the rope, one hand then the other, about one pull a second. Long smooth pulls; yanking burns oxygen.';

export const STEPS = [
  { id: 'breathe', keys: ['Space'], when: (d) => d.phase === 'breathe' && d.t > 0.6,
    text: (d) => `The breathe-up. Hold Breathe (Space) to breathe in for 2 to 3 s, let go to breathe out for twice as long. Slow breathing raises "relaxed", so you burn less oxygen down there. Fast, deep breathing feels good but washes out the CO2 that warns you, so you black out with no warning.` },
  { id: 'last', keys: ['Space', 'KeyP'], when: (d, c) => d.phase === 'breathe' && c.botT > c.breatheUp + 0.3,
    text: () => 'The last breath: breathe in to the top, then pack (P) a few gulps on top. Packing adds oxygen and lets you equalize deeper, but it also adds lift to kick against, makes you dizzy, and too much for too long can make you faint at the surface.' },
  { id: 'duck', keys: ['Enter'], when: (d) => d.phase === 'duck' && d.duckT > 0.4,
    text: () => 'Dive (Enter): the duck dive. A glide face down, a fold at the hips so the head goes down, the legs lifted straight up so their weight pushes you under, one arm pull, then a hand to the nose. The body turns to face the line.' },
  { id: 'kick', keys: ['KeyZ', 'KeyX'], when: (d) => d.phase === 'dive' && (d.kicks + d.pulls + d.dolphins) >= 2,
    text: (d) => (d.discipline === 'FIM' ? FIM_TXT : d.fins === 'mono' ? MONO_TXT : BI_TXT) + ' Near the surface your full lungs float you up, so these first metres are the hardest work.' },
  { id: 'ears', keys: ['KeyF'], when: (d) => d.phase === 'dive' && d.equalizes >= 2 && d.depth > 2.5,
    text: () => 'Equalize (F, Frenzel) every metre or two, as soon as the Ears bar rises. The water presses on your eardrums; behind by 2.5 m it hurts, the pain slows every kick, and pushing on bursts an eardrum.' },
  { id: 'balance', keys: ['PadLeft', 'PadRight'], when: (d) => d.phase === 'dive' && d.depth > 5,
    text: () => 'Balance: your body wanders off straight by itself. Small leans (left and right arrows) keep you head down along the line; watch Stream (how straight you are) and Line (how far off it). Tilted, you slip sideways and the lanyard snaps tight.' },
  { id: 'neutral', keys: ['PadDown'], when: (d) => d.phase === 'dive' && !d.turned && d.netKg < -0.8 && d.depth > 8,
    text: (d) => `Past neutral, about ${d.neutralDepth.toFixed(0)} m: the water has squeezed your lungs so much that you now sink. Stop kicking, arms by your sides (down arrow), chin in: the freefall. Doing nothing is the cheapest way down.` },
  { id: 'mouthfill', keys: ['KeyM'], when: (d) => d.phase === 'dive' && d.nm > 0,
    text: (d) => `Mouthfill (M) at ${d.depth.toFixed(0)} m. The lungs are nearly too small to push air into your mouth for Frenzel (the Frenzel limit, the mark on the lungs bar). A mouthful locked in the cheeks now lets you keep equalizing much deeper.` },
  { id: 'turn', keys: ['KeyT'], when: (d) => d.turnT !== null && d.turnT > 0.3,
    text: (d) => `The turn (T) at the plate: grab a tag and swing round on the line. ${d.target} m: now the long way up, against the weight that carried you down.` },
  { id: 'up', keys: ['KeyZ', 'KeyX'], when: (d) => d.phase === 'dive' && d.turned && d.depth < d.maxDepth - 3,
    text: () => 'Coming up: kick steadily the whole way to neutral. Deep down you are heavy, so this is where the work is. Contractions (the Urge bar) are CO2 talking, not empty lungs: stay calm.' },
  { id: 'safety', keys: [], when: (d, c) => c.safety && c.safety.state === 'escort',
    text: (d, c) => `Your safety diver met you at ${c.safety.meet} m and comes up beside you. Above here is where blackouts happen: as the pressure falls, the oxygen in your blood falls with it.` },
  { id: 'surface', keys: ['Space', 'KeyO'], when: (d) => d.phase === 'surface' && d.surfT > 0.3,
    text: () => 'Surface! Hook breaths (Space): in, a short hold, a push. Then the OK sign (O) within 15 s. Your brain gets the least oxygen a few seconds after you surface, so breathe first.' },
  { id: 'done', keys: [], when: (d) => d.phase === 'done' && d.result,
    text: (d) => `${d.result.card === 'white' ? 'A white card: a clean dive.' : 'That card shows what went wrong.'} Your turn: Easy does the equalizing and balance for you, Medium the equalizing, Full nothing. Press R, or Again.` },
];

export class Tutorial {
  constructor() { this.seen = new Set(); this.n = 0; }
  check(d, ctx) {
    for (const s of STEPS) {
      if (this.seen.has(s.id)) continue;
      if (s.when(d, ctx)) { this.seen.add(s.id); this.n++; return { ...s, text: s.text(d, ctx), n: this.n }; }
    }
    return null;
  }
}
