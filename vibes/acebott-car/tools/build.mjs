// node tools/build.mjs   puts controller.html into micropython/car.py and arduino/acebott_car/page.h
import fs from 'fs'; import path from 'path';
const DIR = path.join(import.meta.dirname, '..'), read = (f) => fs.readFileSync(path.join(DIR, f), 'utf8');
export function make() {
  const page = read('controller.html').replace(/^[ \t]+/gm, '').replace(/\\u00b0/g, '&deg;').replace(/'&deg;'/g, 'String.fromCharCode(176)').trim() + '\n';
  if (/[^\x00-\x7f]|\\|"""|\)PAGE"/.test(page)) throw Error('controller.html: only ASCII, no backslash, no triple quotes');
  return { 'micropython/car.py': read('micropython/car.src.py').replace('@PAGE@', () => page), 'arduino/acebott_car/page.h': `// Made by tools/build.mjs from controller.html: change that, not this.\n#pragma once\nstatic const char PAGE[] = R"PAGE(${page})PAGE";\n` };
}
if (process.argv[1] === import.meta.filename) for (const [f, s] of Object.entries(make())) { fs.writeFileSync(path.join(DIR, f), s); console.log(f, s.length); }
