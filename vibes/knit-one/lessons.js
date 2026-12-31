// What is taught. {left} and {right} change places for left-handed knitters. `scene` says what to show (app.js).
import { fromChart } from './fabric.js';
import { start, done } from './motion.js';

const after = (w, moves) => [...moves].reduce((v, m) => done(v, m === '/' ? 'turn' : m), w), plain = (n, rows, c = 'k') => fromChart(n, Array(rows).fill(c.repeat(n)));
const garter = (n, rows) => fromChart(n, Array.from({ length: rows }, (_, i) => (i % 2 ? 'p' : 'k').repeat(n)));

export const LESSONS = [
  { id: 'slip', name: 'Slip knot', does: 'The first loop on your needle', what: 's', steps: [
    { text: 'Lay the yarn in a ring. The side that goes to the ball crosses over the tail.', not: 'A short tail. Leave about 15 cm to weave in later.' },
    { text: 'Take the ball side round behind the ring.' },
    { text: 'Reach through the ring and pull a loop of that yarn to the front.', not: 'Pulling the tail through. It must be the side that goes to the ball.' },
    { text: 'Hold the tail and pull the loop. The ring closes to a knot.' },
    { text: 'Put the loop on the {left} needle. Pull the ball side until the loop fits.', not: 'A loop that grips. It should slide along the needle.' }] },
  { id: 'cast', name: 'Cast on', does: 'As many loops as your scarf is wide', what: 'c', work: () => start(plain(3, 0)), practise: { work: () => start(plain(1, 0)), count: 5 }, steps: [
    { text: 'Push the {right} needle into the last loop, from the front to the back, under the {left} needle.' },
    { text: 'Bring the yarn round the tip of the {right} needle: behind it, then forward between the needles.', not: 'Using the short tail. Work with the yarn from the ball.' },
    { text: 'Draw the {right} needle back and bring its tip out to the front. It carries a new loop with it.' },
    { text: 'Put the new loop on the {left} needle, next to the old one. The old loop stays where it is.', not: 'Pulling it tight. You have to get into this loop again in a moment.' }] },
  { id: 'knit', name: 'Knit stitch', does: 'In, around, through, off', what: 'k', work: () => after(start(plain(6, 4)), 'kk'), practise: { work: () => start(plain(5, 2)), count: 5 }, steps: [
    { text: 'In through the front door. The {right} needle goes into the first loop from the front and comes out behind the {left} needle.', not: 'Splitting the yarn. The tip goes through the loop, not through the strand.' },
    { text: 'Once around the back. The yarn goes behind the {right} tip and comes forward between the needles.', not: 'The yarn hanging in front. For a knit stitch it waits at the back.' },
    { text: 'Out through the window. Slide the {right} needle down until its tip can come to the front with the new loop on it.', not: 'Losing the wrap. Keep the yarn a little tight with your finger.' },
    { text: 'And off jumps Jack. Slide the old loop off the {left} needle. The new one holds it.' }] },
  { id: 'turn', name: 'Turn, knit back', does: 'Garter stitch, enough for a scarf', steps: [
    { name: 'Row done', scene: { work: () => after(start(garter(6, 4)), 'kkkkkk') }, text: 'All loops are on the {right} needle and the {left} one is empty. Count them now and then: the number must not change.' },
    { name: 'Turn', scene: { what: 'turn', work: () => after(start(garter(6, 4)), 'kkkkkk'), wide: true }, text: 'Turn the work round, so that the full needle is in your {left} hand and the yarn is at the tip.', not: 'Stopping in the middle of a row and turning there. When you pick it up again, the yarn hangs from the {right} needle.' },
    { name: 'First stitch', scene: { what: 'k', work: () => after(start(garter(6, 4)), 'kkkkkk/') }, text: 'Knit the first stitch. Let the yarn hang straight down before you start.', not: 'Yarn pulled up over the needle. The first loop then looks like two, and you gain a stitch.' },
    { name: 'Look at it', scene: { work: () => start(garter(6, 8)), wide: true }, text: 'Knit every row and you get garter stitch: ridges on both sides, soft, and it lies flat. Two rows make one ridge.' }] },
  { id: 'purl', name: 'Purl stitch', does: 'A knit stitch from behind', what: 'p', work: () => after(start(plain(6, 3)), 'pp'), practise: { work: () => start(plain(5, 3)), count: 5 }, steps: [
    { text: 'Yarn to the front. The {right} needle goes into the first loop from the {right}, in front of the {left} needle.', not: 'Leaving the yarn at the back. It has to be in front before the needle goes in.' },
    { text: 'Bring the yarn over the {right} tip, down behind it, and back to the front.' },
    { text: 'Slide the {right} needle back until its tip can go through the loop, away from you, with the new loop on it.', not: 'Hurrying. This is where the loop likes to fall off: press the yarn lightly.' },
    { text: 'Slide the old loop off the {left} needle. It lies in front as a small bump.' }] },
  { id: 'read', name: 'Read your knitting', does: 'Bumps, Vs and what comes next', fabric: true, steps: [
    { name: 'Stockinette', chart: ['kkkkkkkk'], text: 'Knit on the right side, purl on the wrong side. Vs in front, bumps behind. The edges roll in, so it is a poor first scarf.' },
    { name: 'Garter', chart: ['kkkkkkkk', 'pppppppp'], text: 'Knit every row. A knit stitch is a V on the side you made it from and a bump on the other side, so ridges appear on both.' },
    { name: 'Rib 1 × 1', chart: ['kpkpkpkp'], text: 'Knit one, purl one. On the way back do what you see: knit the Vs, purl the bumps. It stretches, which makes it good for cuffs.', not: 'Forgetting to move the yarn. To the front before a purl, to the back before a knit.' },
    { name: 'Rib 2 × 2', chart: ['kkppkkpp'], text: 'Knit two, purl two. The columns stand up, and the fabric looks the same on both sides.' },
    { name: 'Seed', chart: ['kpkpkpkp', 'pkpkpkpk'], text: 'Knit one, purl one, but on the way back do the opposite of what you see: purl the Vs, knit the bumps. It lies flat.' }] },
  { id: 'bind', name: 'Bind off', does: 'Close the last row', what: 'b', work: () => after(start(garter(6, 4)), 'kkbkbk'), practise: { work: () => after(start(garter(5, 4)), 'k'), count: 4, pair: true }, steps: [
    { text: 'Knit two stitches. Then put the {left} tip into the first one, the one further from the tip.' },
    { text: 'Lift it over the second stitch and over the tip of the {right} needle.', not: 'Lifting the second one along. Hold it with a finger.' },
    { text: 'Let it go. One stitch is left on the {right} needle. Knit one more and do the same again. With the last loop, cut the yarn and pull the end through.', not: 'Binding off tightly. The edge should stretch like the rest; a thicker needle helps.' }] },
];

/** Patterns for the free swatch: chart rows as the right side shows them, bottom row first, repeated. */
export const PATTERNS = {
  free: { name: 'No pattern' }, garter: { name: 'Garter', chart: ['kkkkkkkk', 'pppppppp'] }, stock: { name: 'Stockinette', chart: ['kkkkkkkk'] },
  rib1: { name: 'Rib 1 × 1', chart: ['kpkpkpkp'] }, rib2: { name: 'Rib 2 × 2', chart: ['kkppkkpp'] }, seed: { name: 'Seed', chart: ['kpkpkpkp', 'pkpkpkpk'] },
  box: { name: 'Box', chart: ['kkkkpppp', 'kkkkpppp', 'kkkkpppp', 'kkkkpppp', 'ppppkkkk', 'ppppkkkk', 'ppppkkkk', 'ppppkkkk'] },
};
/** What to do for each stitch of a row, in the order it is worked. Row 1 is the first after the cast-on. */
export function plan(chart, row) {
  const line = [...chart[(row - 1) % chart.length]]; return row % 2 ? line.reverse() : line.map((c) => (c === 'k' ? 'p' : 'k'));
}
/** The same in words: "k2, p2" and so on. */
export function words(p) {
  const runs = []; for (const c of p) if (runs.at(-1)?.[0] === c) runs.at(-1)[1]++; else runs.push([c, 1]);
  const say = ([c, n]) => `${c === 'k' ? 'knit' : 'purl'} ${n}`; if (runs.length === 1) return `${runs[0][0] === 'k' ? 'Knit' : 'Purl'} every stitch`;
  for (let u = 2; u <= runs.length / 2; u += 2) if (runs.length % u === 0 && runs.every((r, i) => r + '' === runs[i % u] + '')) return `${say(runs[0])[0].toUpperCase()}${runs.slice(0, u).map(say).join(', ').slice(1)}, and repeat`;
  const s = runs.map(say).join(', '); return s[0].toUpperCase() + s.slice(1);
}

export const MISTAKES = {
  purl: { name: 'A purl among knits', saw: 'One bump where all the others are Vs.', why: 'The yarn was in front, or the needle went in from the wrong side.', fix: 'Knit to just above it. Drop that one stitch off the needle, let it run down to the bump, and bring it up again with a crochet hook from the front. Or leave it: it does no harm.' },
  twist: { name: 'A twisted stitch', saw: 'The legs of this V cross at the bottom.', why: 'The needle went into the back leg of the loop, or the loop was put back on the needle the wrong way round.', fix: 'It holds, it is only a little tighter. If it bothers you, drop the stitch down to it and bring it up again. To avoid it, check that the {right} leg of each loop is in front.' },
  drop: { name: 'A dropped stitch', saw: 'A ladder: loose bars, and a free loop at the bottom.', why: 'A loop slipped off the needle and ran down.', fix: 'Stop, and hold the free loop with a safety pin. Put a crochet hook through it from the front, catch the lowest bar and pull it through. Repeat for each bar, then put the loop back on the needle.' },
  over: { name: 'A yarn over by accident', saw: 'A small hole, and one stitch more from there on.', why: 'The yarn was laid over the needle once too often, often when it was in front before a knit stitch.', fix: 'If you see it in the next row, just let that extra strand fall off the needle. Later, knit two stitches together to get the number back. Lace is made of these holes on purpose.' },
  two: { name: 'Two stitches knitted together', saw: 'Two Vs lean into one, and the fabric gets narrower.', why: 'The needle went into two loops at once.', fix: 'Undo the row back to it, stitch by stitch: put the {left} needle into the loop below and pull the yarn out. Or make one new stitch in the next row.' },
};

/** Stitches and rows for a scarf. Garter stitch by default: one ridge is two rows. */
export function scarf({ width, length, stitches, rows }) { const cast = Math.max(4, Math.round(width * stitches / 10)); return { cast, rows: Math.max(2, 2 * Math.round(length * rows / 20)) }; }
