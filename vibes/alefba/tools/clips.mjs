// The list of recordings with the phonemes for Piper, as JSON on stdout. Read by make_audio.py.
// The phonemes come from the transliteration, not from the script: written Persian leaves out
// the short vowels, and a synthesiser that has to guess them teaches mistakes.
import { fileURLToPath } from 'url';
import { allClips, sayNumber } from '../core.js';

const MAP = [['ch', 'tʃ'], ['sh', 'ʃ'], ['kh', 'x'], ['gh', 'q1'], ['zh', 'ʒ'], ['ow', 'oː'], ['â', 'ɑ'], ['j', 'dʒ'], ['g', 'ɡ'], ['y', 'j'], ["'", 'ʔ'], ['u', 'uː']];
const VOWEL = /[aâeiou]/;
const FIRST = new Set(['bale', 'lotfan', 'masalan', 'yekam', 'kheyli']);              // stressed on the first syllable
const LIGHT = new Set(['o', 'ro']);                                           // never stressed

export function phonemes(tr, fa = '') {
  const faWords = fa.split(/\s+/);
  return tr.split(' ').map((word, wi, all) => {
    const tail = word.match(/[?,]$/)?.[0] || '';
    word = word.replace(/[?,]$/, '').toLowerCase();
    // the last syllable before the first hyphen carries the stress
    const head = word.split('-')[0], plain = word.replace(/-/g, '');
    let at = -1;
    if (!LIGHT.has(word)) {
      const vs = [...head].map((c, i) => (VOWEL.test(c) ? i : -1)).filter((i) => i >= 0);
      at = FIRST.has(word) ? vs[0] : vs[vs.length - 1];
    }
    const finalE = /* the ه at the end, not an ezafe after h */ plain.endsWith('e') && all.length === faWords.length && !head.endsWith('h') && /ه[؟،]?$/.test(faWords[wi]);
    let out = '';
    for (let i = 0; i < plain.length;) {
      if (i === at) out += 'ˈ';
      const m = MAP.find(([a]) => plain.startsWith(a, i));
      if (m) { out += m[1]; i += m[0].length; } else { out += plain[i++]; }
    }
    return out + (finalE ? 'ː' : '') + tail;
  }).join(' ');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const n = new Map(Array.from({ length: 100 }, (_, i) => [sayNumber(i).tr, i]));   // the recogniser may write 94 for navad o chahâr
  console.log(JSON.stringify([...allClips()].map(([tr, fa]) => ({ key: tr, fa, ph: phonemes(tr, fa), n: n.get(tr) }))));
}
