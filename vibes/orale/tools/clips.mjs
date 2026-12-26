// The list of recordings, as JSON on stdout (or with "digits", how each number is said). Read by make_audio.py.
import { allClips, sayNumber } from '../core.js';
if (process.argv[2] === 'digits') console.log(JSON.stringify(Object.fromEntries(Array.from({ length: 1000 }, (_, n) => [n, sayNumber(n)]))));
else console.log(JSON.stringify([...allClips()].map(([es, voice]) => ({ es, voice }))));
