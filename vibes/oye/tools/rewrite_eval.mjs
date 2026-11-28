// Tries the LLM second pass of translation (rewrite.js) on lines from real Oye runs, in Node on the
// CPU, against OPUS-MT's own translation, for each model given.
//   node tools/rewrite_eval.mjs [model ...]     e.g. onnx-community/LFM2.5-350M-ONNX
import { pathToFileURL } from 'url';
import { messages, clean } from '../rewrite.js';

const lib = process.env.TRANSFORMERS || '/tmp/oye-node/node_modules/@huggingface/transformers/dist/transformers.node.mjs';
const T = await import(pathToFileURL(lib).href);
T.env.cacheDir = process.env.HF_CACHE || '/tmp/oye-node/cache';

// talks, as Voxtral heard them; the checks are what a right translation of each line must hold
const TALKS = [
  { from: 'es', to: 'en', lines: [
    ['Conocida como Violeta Parra, fue una artista chilena y reconocida como una de las principales folcloristas en América del Sur', null],
    ['y divulgadora de la música popular en su país.', /\bher\b/i],
    ['Fue miembro de la prolífica familia Parra.', /\bshe\b/i],
    ['Su contribución al quehacer artístico chileno se considera de gran valor y trascendencia.', /\bher\b/i],
    ['Sus canciones han sido versionadas por diversos artistas,', /\bher\b/i],
  ] },
  { from: 'en', to: 'es', lines: [
    ['So in college, I was a government major, which means I had to write a lot of papers.', /(trabajos|ensayos)/i],
    ['Now, when a normal student writes a paper, they might spread the work out a little like this.', /(trabajo|ensayo)/i],
    ['And that would happen every single paper.', /(trabajo|ensayo)/i],
    ['But then came my 90-page senior thesis.', /tesis/i],
    ['I knew for a paper like that, my normal workflow was not an option.', /(trabajo|ensayo|tesis)/i],
  ] },
];

const pairs = { 'es-en': 'Xenova/opus-mt-es-en', 'en-es': 'Xenova/opus-mt-en-es' };
const opus = {};
for (const [k, id] of Object.entries(pairs)) opus[k] = await T.pipeline('translation', id, { dtype: 'q8', device: 'cpu' });

const models = process.argv.slice(2);
const score = { opus: 0, total: 0 };
const drafts = [];
for (const talk of TALKS) {
  const tr = opus[`${talk.from}-${talk.to}`];
  for (const [text, want] of talk.lines) {
    const [{ translation_text: d }] = await tr(text);
    drafts.push({ talk, text, want, draft: d });
    if (want) { score.total++; if (want.test(d)) score.opus++; }
  }
}
console.log(`OPUS-MT alone: ${score.opus}/${score.total}`);

for (const id of models) {
  const t0 = Date.now();
  const gen = await T.pipeline('text-generation', id, { dtype: 'q4', device: 'cpu' });
  console.log(`\n== ${id} (loaded in ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  let ok = 0, ms = 0;
  let ctx = [], talk = null;
  for (const d of drafts) {
    if (d.talk !== talk) { ctx = []; talk = d.talk; }
    const t1 = Date.now();
    const out = await gen(messages({ from: talk.from, to: talk.to, text: d.text, draft: process.env.DRAFT === '0' ? '' : d.draft, context: ctx }), { max_new_tokens: 80, do_sample: false, enable_thinking: false, tokenizer_encode_kwargs: { enable_thinking: false } });
    ms += Date.now() - t1;
    const reply = clean(out[0].generated_text.at(-1).content, d.draft, talk.from, ctx.at(-1)?.tr);
    const good = d.want ? d.want.test(reply) : null;
    if (good) ok++;
    console.log(`${good === null ? '  ' : good ? 'ok' : '--'} ${d.text}\n     opus: ${d.draft}\n     llm:  ${reply}`);
    ctx.push({ text: d.text, tr: reply });
  }
  console.log(`${id}: ${ok}/${score.total}, ${(ms / drafts.length).toFixed(0)} ms a line on the CPU`);
}
