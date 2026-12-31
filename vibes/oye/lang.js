/*
 * lang.js - Spanish or English, from the text of a line, with no model: the share of each
 * language's most common words, and the marks only Spanish writes (ñ, accents, ¿ ¡). On a whole
 * line this is reliable; a line too short or too mixed to tell takes the language of the line
 * before it, which `LangTracker` keeps.
 */

// the most frequent words of each language, leaving out the ones both write (a, no, me, son...)
const ES = new Set(('de la que el en y los se del las un por con una su para es al lo como más pero sus le ya o fue ' +
  'este ha si porque esta entre cuando muy sin sobre también hasta hay donde quien desde todo nos durante todos uno les ' +
  'ni contra otros ese eso ante ellos e esto mí antes algunos qué unos yo otro otras otra él tanto esa estos mucho quienes ' +
  'nada muchos cual poco ella estar estas algunas algo nosotros mi mis tú te ti tu tus ellas vosotros os mío mía tuyo ' +
  'libre estoy estás está estamos están soy eres somos tengo tiene tienen hoy ahora aquí así bien vamos voy va hacer puede ' +
  'quiero sí sabes entonces vida amor corazón noche nunca siempre gracias dónde cómo qué cuándo después').split(' '));
const EN = new Set(('the of and to in is you that it he was for on are as with his they at be this have from or one had by ' +
  'but not what all were we when your can said there use an each which she do how their if will up other about out many ' +
  'then them these so some her would make like him into time has look two more write go see number way could people my ' +
  'than first been call who its now find long down day did get come made may part i im dont just know really think ' +
  'going thats want because very our me us any well where why here got love baby yeah oh tonight never both free sad end').split(' '));

/**
 * The language of a text, or null where it can't tell: { lang: 'es' | 'en' | null, es, en }
 * where es and en are the evidence for each.
 */
export function detect(text) {
  const raw = String(text || '');
  let es = 0, en = 0;
  es += (raw.match(/[¿¡]/g) || []).length * 1.5;
  // ñ and accents count in ordinary words; in a capitalised one they may be a name an English line keeps
  for (const w of raw.match(/\p{L}+/gu) || []) {
    const marks = (w.match(/[ñáéíóúÑÁÉÍÓÚ]/g) || []).length;
    if (marks) es += /^\p{Lu}/u.test(w) ? 0.3 : 1;
  }
  const t = raw.toLowerCase();
  const words = t.replace(/['’]/g, '').match(/\p{L}+/gu) || [];
  for (const w of words) {
    if (ES.has(w)) es++;
    if (EN.has(w)) en++;
    // endings few English words have
    if (/(ción|ando|iendo|mente|ado|ido)$/.test(w) && w.length > 4) es += 0.5;
    else if (/(ing|tion|ed|ly)$/.test(w) && w.length > 4 && !/[áéíóúñ]/.test(w)) en += 0.5;
  }
  const lead = Math.abs(es - en), total = es + en;
  const lang = lead >= 1 && lead / total >= 0.3 ? (es > en ? 'es' : 'en') : null;
  return { lang, es, en };
}

/** Whether a text is written in the Arabic script, which here means Persian. */
export function isPersian(text) {
  const letters = String(text || '').match(/\p{L}/gu) || [];
  return letters.length > 0 && letters.filter((c) => /\p{Script=Arabic}/u.test(c)).length > letters.length / 2;
}

/** Keeps the last language heard, so a short or unclear line takes it. */
export class LangTracker {
  constructor(start = 'es') { this.last = start; }
  /** The language of `text`: its own where it can tell, else the last one. */
  of(text) {
    const { lang } = detect(text);
    if (lang) this.last = lang;
    return lang || this.last;
  }
}
