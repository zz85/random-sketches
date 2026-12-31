// The whole pattern in words: what you need, every piece, and how it goes together.
import { write, writeRows, metres, WORDS, H } from './pattern.js'; import { tally, put, along } from './build.js'; import { YARNS } from './model.js';
const cm = (v) => `${v < 10 ? v.toFixed(1).replace(/\.0$/, '') : Math.round(v)} cm`, s = (n, w) => `${n} ${w}${n === 1 ? '' : w === 'stitch' ? 'es' : 's'}`;
export const size = (doc, built) => (doc.kind === 'flat' ? [doc.cells[0].length * doc.cm, doc.cells.length * H * doc.cm] : [0, 1].map((d) => (built.box[1][d] - built.box[0][d]) * doc.cm)).map(cm);

function seat(p, built) {
  const o = built.by.get(p.piece.on), [f, a] = p.piece.at, on = o.piece.name, n = p.piece.copies; if (f >= 1) return `${o.piece.open ? `over the open end of the ${on}` : `on the last round of the ${on}`}`; if (f <= 0) return `over the magic ring of the ${on}`;
  const i = Math.min(o.N - 1, Math.floor(f * o.N)), off = Math.round(Math.abs(along(o, a) - .5) * o.counts[i]), half = o.counts[i] / 2, back = half - off < off, k = Math.round(back ? half - off : off), at = `with the middle on round ${i + 1} of the ${on}`, side = k < 1 ? `at the centre ${back ? 'back' : 'front'}` : `${s(k, 'stitch')} from the centre ${back ? 'back' : 'front'}`;
  if (n > 2) return `${at}, evenly spaced all around`; if (n === 2) return `${at}, one on each side, ${side}`; if (k < 1) return `${at}, ${side}`; return `${at}, ${side}, on the ${put(p.frame, [0, 0, 0])[0] < 0 ? 'left' : 'right'} as you look at it`;
}
/** { need, note, parts: [{ id, title, make, steps, finish }], sew } */
export function pattern(doc, built, prefs = {}) {
  const names = doc.colors.map((c) => c.name), w = WORDS[prefs.terms || 'us'], count = tally(doc, built), yarn = YARNS.find((y) => y.id === doc.yarn), o = { ...prefs, names }, need = [];
  doc.colors.forEach((c, i) => { if (count[i]) need.push({ color: i, text: `${c.name}: ${yarn.name} yarn, about ${Math.max(1, Math.ceil(metres(count[i], doc.cm)))} m` }); }); need.push({ text: `${yarn.hook} mm hook, or the one that gives you 10 stitches in ${cm(doc.cm * 10)}` }, { text: 'Yarn needle' });
  const [W, T] = size(doc, built), about = `${W} wide and ${T} tall`;
  if (doc.kind === 'flat') { const n = doc.cells[0].length; return { need, about, terms: `${w.sc}: ${w.full}${prefs.terms === 'uk' ? ' (UK terms)' : ''}. Change colour on the last pull through of the stitch before.`, sew: [], parts: [{ id: 'cloth', title: doc.name, make: 1, start: `Chain ${n + 1}. Start in the second chain from the hook. After each row, chain 1 and turn.`, steps: writeRows(doc.cells, o), finish: 'Fasten off and weave in the ends.' }] }; }
  need.push({ text: 'Stuffing' }, { text: 'Stitch marker' }); for (const { mark: m, s: p } of built.marks) if (m.kind !== 'smile') need.push({ text: m.kind === 'eyes' ? `${2 * p.copies.length} safety eyes, ${Math.round(m.size)} mm` : `${p.copies.length > 1 ? `${p.copies.length} safety noses` : 'Safety nose'}, ${Math.round(m.size)} mm` });
  for (const c of new Set(built.marks.filter((b) => b.mark.kind === 'smile' && !count[b.mark.color]).map((b) => b.mark.color))) need.push({ color: c, text: `${names[c]}: half a metre for the smile` });
  const parts = built.list.map((p) => {
    const steps = write(p.counts, p.colors, o), flat = p.piece.flat > .45, end = p.piece.open ? `${p.piece.on ? 'Fasten off and leave a long tail for sewing.' : 'Fasten off.'} ${flat ? 'Do not stuff it, press it flat.' : p.piece.hang || p.rings.at(-1)[1] < 1.2 ? '' : 'Stuff it.'}` : `Stuff it before the hole gets small. Fasten off, thread the tail through the last ${p.counts.at(-1)} stitches and pull it closed.`;
    const face = built.marks.filter((m) => m.s === p).map(({ mark: m, spots }) => { const t = m.at[0] * p.N, a = Math.max(1, Math.floor(t)), k = Math.max(1, Math.round(m.gap)); return m.kind === 'eyes' ? `Eyes: between rounds ${a} and ${a + 1}, ${s(k, 'stitch')} apart at the front. Put them in before you close the piece.` : m.kind === 'nose' ? `Nose: between rounds ${Math.max(1, Math.floor(spots[0].t))} and ${Math.max(1, Math.floor(spots[0].t)) + 1}.` : `Smile: sew it with ${names[m.color]}, ${s(k, 'stitch')} wide, with the middle near round ${Math.max(1, Math.round(spots[6].t))}.`; });
    return { id: p.piece.id, title: p.piece.name, make: p.copies.length, steps, face, finish: end.trim() };
  });
  return { need, about, parts, terms: `${w.sc}: ${w.full}. inc: 2 ${w.sc} in one stitch. dec: ${w.sc} 2 stitches together.${prefs.terms === 'uk' ? ' UK terms.' : ''} Work in a spiral and mark the first stitch of each round. Rounds begin at the centre back.`, sew: built.list.filter((p) => p.piece.on).map((p) => ({ id: p.piece.id, text: `Sew the ${p.piece.name}${p.piece.copies > 1 ? ` pieces (${p.copies.length})` : ''} ${seat(p, built)}.` })) };
}
export const label = (st, flat) => `${flat ? 'Row' : 'Round'}${st.to > st.from ? `s ${st.from} to ${st.to}` : ` ${st.from}`}`;
export function line(st, names, flat) { return `${label(st, flat)}${st.dir ? ` ${st.dir}` : ''}: ${st.color != null ? `${names[st.color]}, ` : ''}${st.say} (${st.n})`; }
export function plain(doc, p) {
  const names = doc.colors.map((c) => c.name), flat = doc.kind === 'flat', out = [doc.name, p.about, '', 'You need', ...p.need.map((n) => `- ${n.text}`), '', p.terms];
  for (const x of p.parts) out.push('', `${x.title}${x.make > 1 ? ` (make ${x.make})` : ''}`, ...(x.start ? [x.start] : []), ...x.steps.map((st) => line(st, names, flat)), ...(x.face || []), x.finish); if (p.sew.length) out.push('', 'Put it together', ...p.sew.map((x) => `- ${x.text}`)); return `${out.join('\n')}\n`;
}
/** Every single thing to do, in order: for crocheting along. */
export function walk(doc, built, prefs) {
  const p = pattern(doc, built, prefs), names = doc.colors.map((c) => c.name), out = [];
  for (const x of p.parts) { const s = built?.by.get(x.id), rows = s ? write(s.counts, s.colors, { ...prefs, names, join: false }) : x.steps; for (let k = 0; k < x.make; k++) rows.forEach((st, i) => out.push({ ...st, part: x, copy: k, i, last: i === rows.length - 1, note: i === rows.length - 1 ? [...(x.face || []), x.finish].join(' ') : i === 0 ? x.start : '' })); } for (const x of p.sew) out.push({ sew: x.text, id: x.id }); return out;
}
