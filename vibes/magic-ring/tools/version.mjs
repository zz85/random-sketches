// node tools/version.mjs   writes the hash of the stored files into sw.js, so that browsers fetch the new set.
import fs from 'node:fs'; import crypto from 'node:crypto';
const root = new URL('../', import.meta.url), text = () => fs.readFileSync(new URL('sw.js', root), 'utf8');
export const shell = () => [...text().match(/const SHELL = \[([\s\S]*?)\];/)[1].matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]);
/** The hash of all stored files, and of the service worker without its version. */
export function version() {
  const h = crypto.createHash('sha256').update(text().replace(/magic-ring-[0-9a-f]{8}/, '')); for (const f of shell()) h.update(f).update(fs.readFileSync(new URL(f, root))); return `magic-ring-${h.digest('hex').slice(0, 8)}`;
}
export const current = () => text().match(/magic-ring-[0-9a-f]{8}/)[0];
if (process.argv[1] === new URL(import.meta.url).pathname) { const v = version(); fs.writeFileSync(new URL('sw.js', root), text().replace(/magic-ring-[0-9a-f]{8}/, v)); console.log(v); }
