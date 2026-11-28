/*
 * rewrite.js - the prompt for the second pass of translation: a small LLM translates each finished
 * line again, with the lines before it and OPUS-MT's translation of it in view, so a word takes its
 * sense from the talk ("paper" an essay, not a newspaper) and a dropped Spanish subject gets the
 * right pronoun ("Fue miembro de la familia" of a woman is "She was a member"). Shared by
 * rewrite-worker.js and tools/rewrite_eval.mjs.
 */

import { detect } from './lang.js';

const NAME = { es: 'Spanish', en: 'English' };
export const CONTEXT_LINES = 4;

/**
 * The chat messages for one line.
 * @param {object} o
 * @param {string} o.from  'es' | 'en'
 * @param {string} o.to    'es' | 'en'
 * @param {string} o.text  the line, as heard
 * @param {string} [o.draft] OPUS-MT's translation of it, shown to the model where given
 * @param {{text: string, tr: string}[]} [o.context] the lines before it, oldest first, with their translations
 * @param {string} [o.keywords] names and words the listener gave, comma-separated
 */
export function messages({ from, to, text, draft, context = [], keywords = '' }) {
  const system = `You translate live captions from ${NAME[from]} to ${NAME[to]}. ` +
    `Translate only the line marked LINE, faithfully and naturally, as a subtitle would. ` +
    `Use the earlier lines to choose the right meaning of each word and the right pronouns and gender. ` +
    (draft ? `The rough translation was made without that context: keep what it gets right. ` : '') +
    `Reply with the ${NAME[to]} translation of the line and nothing else.`;
  const parts = [];
  const ctx = context.slice(-CONTEXT_LINES);
  if (ctx.length) parts.push('Earlier lines:\n' + ctx.map((c) => `${c.text}\n  = ${c.tr}`).join('\n'));
  if (keywords.trim()) parts.push(`Names and words to expect: ${keywords.trim()}`);
  parts.push(`LINE: ${text}`);
  if (draft) parts.push(`Rough translation: ${draft}`);
  return [{ role: 'system', content: system }, { role: 'user', content: parts.join('\n\n') }];
}

/**
 * The model's reply, cleaned: the first line, without a label or quotes it added. It falls back to
 * OPUS-MT's `draft` where the reply is no translation: empty, still in the language it came from
 * (a small model sometimes copies the line), or far longer than the draft (it ran an earlier line
 * into this one).
 */
export function clean(reply, draft, from, prev = '') {
  let s = String(reply || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim().split(/\n/)[0].trim();
  s = s.replace(/^(translation|traducción|line|línea)\s*:\s*/i, '').replace(/^["“«](.*)["”»]$/, '$1').trim();
  // an empty or runaway reply keeps the draft
  if (!s) return draft;
  if (from && detect(s).lang === from && detect(draft).lang !== from) return draft;
  if (draft && s.length > draft.length * 1.4 + 12) return draft;
  // the line before's translation run into this one
  const head = prev.trim().slice(0, 24);
  if (head.length >= 12 && s.includes(head)) return draft;
  return s;
}
