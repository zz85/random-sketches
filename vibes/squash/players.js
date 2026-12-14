// Who is on court. A profile is how a player moves and what they like to hit; the game reads nothing else
// about them. The eight professionals are sketches of well-known styles, all right-handed. The numbers are a
// reading of how each is described and seen to play, not measurements, with one exception: `leftLeg`, the
// share of lunges made onto the left leg, which for Matthew and Ashour comes from a count by their former
// conditioning coach (Squash Magazine, March 2011: 2.3 to 1 and 3.4 to 1, right leg to left). None of these
// players is connected with this game.
//
//   vmax, accel   top speed (m/s) and acceleration (m/s2) of the body's centre
//   react         seconds from the opponent's strike to the first step, from a settled split step
//   reach         how far from the ball the body likes to be at contact: an arm and a racket (m)
//   lunge         how much further a full lunge reaches (m), and lungeCost, how loose a full lunge leaves the shot
//   overrun       0 stops short and lunges in; towards 1 runs on to the ball and plays it cramped, as club players do
//   err, loose    scatter of the racket, and how loose every ball is before anything else goes wrong
//   smart         how well strokes are chosen; aggression, how readily the ball is volleyed; read, anticipation
//   nerve         how much the tin weighs when choosing: low goes for it, high plays the percentages
//   pace          weight of the hard strokes; stamina, how fast the legs go (lower lasts longer)
//   hold          disguise: how long the ball is held on the racket, which is how much later the opponent can set off
//   habits        strokes this player leans on (added to each candidate's score)
//   leftLeg       share of lunges onto the left leg
const BASE = { reach: 0.85, lunge: 0.55, lungeCost: 0.9, overrun: 0, loose: 0, nerve: 1.4, pace: 1, stamina: 1, hold: 0, habits: {}, leftLeg: 0.25 };
const P = (o) => ({ ...BASE, ...o });

export const PLAYERS = {
  you: P({ name: 'You', short: 'You', kit: [0x2f6fdb, 0x1d2333, 0x2f6fdb], blurb: 'A good club player with sound basics.',
    vmax: 4.7, accel: 6.5, react: 0.2, err: 1.15, loose: 0.04, smart: 0.8, aggression: 0.45, read: 0.38, lunge: 0.52 }),
  club: P({ name: 'Club player', short: 'Club', kit: [0x4f9d69, 0x2a2d33, 0xf2f2f2], blurb: 'Runs on to the ball, faces the front wall and plays it cramped. Leaves loose balls.',
    vmax: 4.2, accel: 5.2, react: 0.3, reach: 0.8, lunge: 0.4, lungeCost: 1.1, overrun: 0.6, err: 2.2, loose: 0.28, smart: 0.2, aggression: 0.15, read: 0.2 }),
  county: P({ name: 'County player', short: 'County', kit: [0xd8452f, 0xf2f2f2, 0xd8452f], blurb: 'Tidy length, gets back to the T, punishes what is short.',
    vmax: 4.6, accel: 6.3, react: 0.22, lunge: 0.5, overrun: 0.1, err: 1.4, loose: 0.1, smart: 0.7, aggression: 0.5, read: 0.38 }),
  pro: P({ name: 'Tour professional', short: 'Pro', kit: [0x8a4fd8, 0x1d2333, 0xf2f2f2], blurb: 'Everything back, tight, and early.',
    vmax: 5.1, accel: 7.3, react: 0.16, lunge: 0.62, lungeCost: 0.7, hold: 0.3, reach: 0.88, err: 0.95, smart: 0.97, aggression: 0.8, read: 0.45 }),

  farag: P({ name: 'Ali Farag', short: 'Farag', nick: 'Mr Fantastic', from: 'Egypt', kit: [0xf4f4f0, 0x16181d, 0xd8452f],
    blurb: 'Light on his feet and seems to flow to the ball. Long reach, everything comes back, then a held drop or a flick the other way.',
    vmax: 5.2, accel: 7.6, react: 0.15, reach: 0.93, lunge: 0.7, lungeCost: 0.65, hold: 0.6, err: 0.88, smart: 0.97, aggression: 0.7, read: 0.48, stamina: 0.9, pace: 0.97,
    habits: { drop: 0.08, boast: 0.06, lob: 0.04 } }),
  coll: P({ name: 'Paul Coll', short: 'Coll', nick: 'Superman', from: 'New Zealand', kit: [0x15171a, 0x15171a, 0xf2f2f2],
    blurb: 'The fittest man on tour. Lunges and dives for balls that are gone, and grinds length down the wall until you crack.',
    vmax: 5.15, accel: 7.5, react: 0.15, reach: 0.9, lunge: 0.72, lungeCost: 0.55, hold: 0.2, err: 0.95, smart: 0.95, aggression: 0.6, read: 0.45, stamina: 0.8, nerve: 1.6,
    habits: { drive: 0.12, lob: 0.06, drop: -0.03, kill: -0.05 } }),
  ashour: P({ name: 'Ramy Ashour', short: 'Ashour', nick: 'The Artist', from: 'Egypt', kit: [0xe0b53c, 0x16181d, 0x16181d],
    blurb: 'Attacks from anywhere, at a pace nobody else plays at. Volleys everything and goes for the nick. The legs do not always last.',
    vmax: 5.2, accel: 7.7, react: 0.15, reach: 0.92, lunge: 0.64, lungeCost: 0.75, hold: 0.6, err: 0.87, smart: 0.95, aggression: 0.97, read: 0.48, stamina: 1.15, pace: 1.06, nerve: 0.9,
    habits: { kill: 0.15, drop: 0.08, drive: -0.04 }, leftLeg: 1 / 4.4 }),
  gawad: P({ name: 'Karim Abdel Gawad', short: 'Gawad', nick: 'The Baby-Faced Assassin', from: 'Egypt', kit: [0x3aa7c9, 0xf2f2f2, 0x16181d],
    blurb: 'Looks relaxed, almost casual. Soft hands, the ball held until you have gone, and a loose ball is the end of the rally.',
    vmax: 5.15, accel: 7.4, react: 0.145, reach: 0.94, lunge: 0.66, lungeCost: 0.75, hold: 1.0, err: 0.72, smart: 0.97, aggression: 0.7, read: 0.48, stamina: 1.0, pace: 0.98, nerve: 1.2,
    habits: { drop: 0.1, kill: 0.05, boast: 0.04 } }),
  matthew: P({ name: 'Nick Matthew', short: 'Matthew', nick: 'The Wolf', from: 'England', kit: [0xf4f4f0, 0xb3202a, 0xb3202a],
    blurb: 'Hunts the volley from high on the T and never lets the pace drop. Steps out on either leg, which few can.',
    vmax: 5.1, accel: 7.5, react: 0.15, reach: 0.9, lunge: 0.66, lungeCost: 0.65, hold: 0.3, err: 0.88, smart: 0.97, aggression: 0.95, read: 0.48, stamina: 0.88, pace: 1.03,
    habits: { drive: 0.1, drop: 0.05 }, leftLeg: 1 / 3.3 }),
  willstrop: P({ name: 'James Willstrop', short: 'Willstrop', nick: 'The Marksman', from: 'England', kit: [0x1f3f8f, 0xf2f2f2, 0xf2f2f2],
    blurb: 'Tall, unhurried and exact. Length that dies in the corner, the ball held on the racket, and hardly an error.',
    vmax: 5.05, accel: 7.3, react: 0.145, reach: 0.98, lunge: 0.64, lungeCost: 0.7, hold: 0.9, err: 0.64, smart: 0.99, aggression: 0.7, read: 0.48, stamina: 1.0, pace: 0.98, nerve: 1.7,
    habits: { drive: 0.12, lob: 0.05, drop: 0.06 } }),
  elias: P({ name: 'Diego Elias', short: 'Elias', nick: 'The Peruvian Puma', from: 'Peru', kit: [0xc8102e, 0xf2f2f2, 0xf2f2f2],
    blurb: 'Tall and smooth, never seems to rush. Covers the court in few steps and takes the ball in short off both sides.',
    vmax: 5.15, accel: 7.4, react: 0.155, reach: 0.96, lunge: 0.66, lungeCost: 0.65, hold: 0.6, err: 0.84, smart: 0.97, aggression: 0.75, read: 0.48, stamina: 0.95,
    habits: { drop: 0.1, kill: 0.06 } }),
  gaultier: P({ name: 'Grégory Gaultier', short: 'Gaultier', nick: 'The French General', from: 'France', kit: [0x1b3a8a, 0x1b3a8a, 0xe03a3a],
    blurb: 'Explosive off the T, the quickest first step of them all, and he takes the ball early to rush you.',
    vmax: 5.2, accel: 7.8, react: 0.145, reach: 0.89, lunge: 0.68, lungeCost: 0.65, hold: 0.3, err: 0.92, smart: 0.96, aggression: 0.85, read: 0.48, stamina: 0.92, pace: 1.05,
    habits: { kill: 0.08, boast: 0.05, drive: 0.05 } }),
};
// how readily each dives for a ball that is past a lunge (Coll is known for it)
const DIVES = { club: 0.05, county: 0.12, pro: 0.3, farag: 0.4, coll: 0.9, ashour: 0.35, gawad: 0.2, matthew: 0.3, willstrop: 0.1, elias: 0.25, gaultier: 0.5 };
for (const [id, p] of Object.entries(PLAYERS)) { p.id = id; p.label = p.short; p.dive = DIVES[id] ?? 0.2; }

export const OPPONENTS = ['club', 'county', 'pro', 'farag', 'coll', 'ashour', 'gawad', 'matthew', 'willstrop', 'elias', 'gaultier'];
export const SELVES = ['you', 'farag', 'coll', 'ashour', 'gawad', 'matthew', 'willstrop', 'elias', 'gaultier'];
// the names the first version used for its three levels
const ALIAS = { easy: 'club', medium: 'county', hard: 'pro' };
// a profile by id; an object is taken as a profile itself (for tests and experiments)
export const profile = (id) => (id && typeof id === 'object' ? id : PLAYERS[ALIAS[id] || id] || PLAYERS.county);

// six bars for a profile card, 0 to 1
export function bars(p) {
  const n = (v, lo, hi) => Math.min(1, Math.max(0.05, (v - lo) / (hi - lo)));
  return {
    Speed: n(p.vmax + p.accel * 0.25, 5.3, 7.5), Reach: n(p.reach + p.lunge, 1.15, 1.8), Accuracy: n(2.4 - p.err, 0.2, 1.7),
    Attack: n(p.aggression + (p.habits.kill || 0) + (p.habits.drop || 0), 0.1, 1.3), Power: n(p.pace, 0.9, 1.08), Stamina: n(1.5 - p.stamina, 0.3, 0.75),
  };
}
