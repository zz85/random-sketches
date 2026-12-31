/*
 * gemma.js - the request to TranslateGemma for one line and the tidying of its reply, shared by
 * gemma-worker.js and tools/check_node.mjs.
 */

/** Generation input for one line: TranslateGemma takes the languages as fields, not as a prompt. */
export const gemmaMessages = (text, from = 'fa', to = 'en') => [{ role: 'user', content: [{ type: 'text', source_lang_code: from, target_lang_code: to, text }] }];

/** Room for a translation, and little for the essay it can write about a lone word. */
export const gemmaTokens = (text) => 24 + text.split(/\s+/).length * 6;

/**
 * The translation in a reply: its first line without quotes round it. For a word it can't place the
 * model discusses the options instead ("Okay. Let's consider the context..."): that gives ''.
 */
export function cleanGemma(reply) {
  const rows = String(reply || '').trim().split(/\n+/).map((s) => s.trim()).filter(Boolean);
  if (!rows.length || (rows.length > 1 && /^(okay|ok|sure|here|let's|the (word|phrase|text))\b/i.test(rows[0]))) return '';
  return rows[0].replace(/^["“](.*)["”]$/, '$1').trim();
}
