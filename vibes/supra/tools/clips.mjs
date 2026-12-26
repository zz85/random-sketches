// The list of recordings, as JSON on stdout. `twins`: words that must not be taken for this one. Read by make_audio.py.
import { allClips, TWINS } from '../core.js';
const twins = {};
for (const f of TWINS) for (const set of f.sets) for (const w of set) twins[w.ka] = set.map((x) => x.ka).filter((x) => x !== w.ka);
console.log(JSON.stringify(allClips().map((ka) => ({ ka, twins: twins[ka] || [] }))));
