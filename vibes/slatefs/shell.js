// A small shell over a SlateFS volume: enough of ls, cat, cp, mv, dd and friends
// to poke at the file system by hand. No pipes; `>` and `>>` redirect output.
//
//   const sh = new Shell(fs);
//   const text = await sh.run('ls -l /');   // rejects with an Error on failure

const KiB = 1024, MiB = KiB * 1024, GiB = MiB * 1024;

export function size(n) {
  if (n < KiB) return n + ' B';
  if (n < MiB) return (n / KiB).toFixed(n < 10 * KiB ? 1 : 0) + ' KiB';
  if (n < GiB) return (n / MiB).toFixed(n < 10 * MiB ? 1 : 0) + ' MiB';
  return (n / GiB).toFixed(2) + ' GiB';
}

export function when(ms) {
  const d = new Date(ms), p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function modeString(st) {
  const type = st.kind === 'dir' ? 'd' : st.kind === 'symlink' ? 'l' : '-';
  let s = '';
  for (let i = 8; i >= 0; i--) s += (st.mode >> i) & 1 ? 'rwx'[(8 - i) % 3] : '-';
  return type + s;
}

/** Lexically normalises `path` against `cwd`: no '.', '..' or doubled slashes. */
export function resolve(cwd, path) {
  const parts = [];
  for (const part of ((path.startsWith('/') ? '' : cwd + '/') + path).split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') parts.pop(); else parts.push(part);
  }
  return '/' + parts.join('/');
}

export const basename = (path) => path.slice(path.lastIndexOf('/') + 1);
export const join = (dir, name) => (dir === '/' ? '/' : dir + '/') + name;

function tokenize(line) {
  const out = [];
  const re = /"((?:[^"\\]|\\.)*)"|'([^']*)'|(>>|>)|([^\s>]+)/g;
  let m;
  while ((m = re.exec(line))) {
    if (m[1] !== undefined) out.push({ text: m[1].replace(/\\(.)/g, '$1') });
    else if (m[2] !== undefined) out.push({ text: m[2] });
    else if (m[3]) out.push({ redirect: m[3] });
    else out.push({ text: m[4] });
  }
  return out;
}

function parseSize(text) {
  const m = /^(\d+(?:\.\d+)?)([kmg]?)(?:i?b)?$/i.exec(text);
  if (!m) throw new Error(`bad size "${text}"`);
  return Math.round(Number(m[1]) * { '': 1, k: KiB, m: MiB, g: GiB }[m[2].toLowerCase()]);
}

const HELP = `files      ls [-l] [path]   tree [path]   stat path   find [path] [-name glob]   du [path]   df
           locate PATTERN                       (name search over the whole volume: glob or substring)
read       cat file...   head [-n N] file   hexdump file   wc file...
write      echo text > file   echo text >> file   touch file   truncate -s SIZE file
           dd of=file [bs=1M] [count=16]        (pseudo-random data)
change     mkdir [-p] dir   rm [-r] path...   rmdir dir   mv from to   cp [-r] from to
           ln [-s] target name   readlink name   chmod MODE path
other      cd [dir]   pwd   sync   stats   help   clear`;

export class Shell {
  constructor(fs) { this.fs = fs; this.cwd = '/'; }

  path(p) { return resolve(this.cwd, p); }

  async walk(path, visit, depth = 0) {
    const entries = await this.fs.readdir(path);
    for (const e of entries) {
      const child = join(path, e.name);
      await visit(child, e, depth);
      if (e.kind === 'dir') await this.walk(child, visit, depth + 1);
    }
  }

  async copy(from, to, recursive) {
    const st = await this.fs.stat(from);
    if (st.kind === 'dir') {
      if (!recursive) throw new Error(`${from} is a directory (use cp -r)`);
      await this.fs.mkdir(to, { recursive: true });
      for (const e of await this.fs.readdir(from)) await this.copy(join(from, e.name), join(to, e.name), true);
      return;
    }
    if (st.size <= 32 * MiB) { await this.fs.writeFile(to, await this.fs.readFile(from)); return; }
    const src = await this.fs.open(from, 'r'), dst = await this.fs.open(to, 'w');
    try {
      for (let at = 0; at < st.size; at += 4 * MiB) await dst.write(at, await src.read(at, 4 * MiB));
    } finally { await src.close(); await dst.close(); }
  }

  /** Runs one command line. Resolves to its output. */
  async run(line) {
    const tokens = tokenize(line);
    let redirect = null;
    const words = [];
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i].redirect) {
        if (!tokens[i + 1]?.text) throw new Error('redirect needs a file name');
        redirect = { append: tokens[i].redirect === '>>', path: this.path(tokens[++i].text) };
      } else words.push(tokens[i].text);
    }
    if (!words.length) return '';
    const [name, ...rest] = words;
    const flags = new Set(rest.filter((a) => /^-[a-zA-Z]+$/.test(a)).flatMap((a) => [...a.slice(1)]));
    const args = rest.filter((a) => !/^-[a-zA-Z]+$/.test(a));
    const fn = this.commands[name];
    if (!fn) throw new Error(`${name}: unknown command (try help)`);
    const out = await fn.call(this, args, flags, rest);
    if (redirect) {
      const text = out.endsWith('\n') || out === '' ? out : out + '\n';
      if (redirect.append) await this.fs.appendFile(redirect.path, text); else await this.fs.writeFile(redirect.path, text);
      return '';
    }
    return out;
  }

  commands = {
    help: async () => HELP,
    pwd: async () => this.cwd,
    async cd([dir = '/']) {
      const path = this.path(dir);
      if ((await this.fs.stat(path)).kind !== 'dir') throw new Error(`${dir}: not a directory`);
      this.cwd = path;
      return '';
    },
    async ls(args, flags) {
      const out = [];
      for (const arg of args.length ? args : ['.']) {
        const path = this.path(arg);
        const st = await this.fs.lstat(path);
        const entries = st.kind === 'dir' ? await this.fs.readdir(path) : [{ ...st, name: arg }];
        if (args.length > 1) out.push(`${arg}:`);
        if (!flags.has('l')) { out.push(entries.map((e) => e.name + (e.kind === 'dir' ? '/' : '')).join('  ')); continue; }
        for (const e of entries) {
          const link = e.kind === 'symlink' ? ' -> ' + await this.fs.readlink(st.kind === 'dir' ? join(path, e.name) : path) : '';
          out.push(`${modeString(e)} ${String(e.nlink).padStart(3)} ${size(e.size).padStart(9)}  ${when(e.mtimeMs)}  ${e.name}${e.kind === 'dir' ? '/' : ''}${link}`);
        }
      }
      return out.join('\n');
    },
    async tree([dir = '.']) {
      const root = this.path(dir);
      const out = [root];
      let files = 0, dirs = 0;
      await this.walk(root, (_p, e, depth) => {
        if (e.kind === 'dir') dirs++; else files++;
        if (out.length < 400) out.push('  '.repeat(depth + 1) + e.name + (e.kind === 'dir' ? '/' : ''));
      });
      if (files + dirs >= 400) out.push('  ...');
      out.push(`${dirs} directories, ${files} files`);
      return out.join('\n');
    },
    async stat(args) {
      const out = [];
      for (const arg of args) {
        const st = await this.fs.lstat(this.path(arg));
        out.push(`${arg}: ${st.kind}, ${st.size} bytes, inode ${st.ino}, links ${st.nlink}, mode ${st.mode.toString(8)}`,
          `  modified ${new Date(st.mtimeMs).toISOString()}, changed ${new Date(st.ctimeMs).toISOString()}, born ${new Date(st.btimeMs).toISOString()}`);
      }
      return out.join('\n');
    },
    async find(args, _flags, raw) {
      const at = raw.indexOf('-name');
      const pattern = at >= 0 ? raw[at + 1] : null;
      const dir = raw[0] && !raw[0].startsWith('-') ? raw[0] : '.';
      const re = pattern && new RegExp('^' + pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$');
      const out = [];
      await this.walk(this.path(dir), (p, e) => { if (!re || re.test(e.name)) out.push(p); });
      return out.join('\n');
    },
    async locate([pattern]) {
      if (pattern === undefined) throw new Error('usage: locate PATTERN');
      const t0 = performance.now();
      const found = await this.fs.search(pattern, { limit: 500 });
      const lines = found.map((f) => f.path + (f.kind === 'dir' ? '/' : '')).sort();
      lines.push(`${found.length}${found.length === 500 ? ' or more' : ''} found in ${(performance.now() - t0).toFixed(1)} ms`);
      return lines.join('\n');
    },
    async du([dir = '.']) {
      let bytes = 0, files = 0;
      await this.walk(this.path(dir), (_p, e) => { if (e.kind !== 'dir') { bytes += e.size; files++; } });
      return `${size(bytes)} in ${files} files`;
    },
    async df() {
      const s = await this.fs.stats();
      const est = await navigator.storage?.estimate?.().catch(() => null);
      const lines = [`${s.fs.inodes} inodes, ${size(s.fs.bytes)} of file data, ${size(s.fs.chunkSize)} chunks`];
      if (est) lines.push(`origin storage: ${size(est.usage || 0)} used of ${size(est.quota || 0)}`);
      return lines.join('\n');
    },
    async cat(args) {
      const parts = [];
      for (const arg of args) parts.push(await this.fs.readFile(this.path(arg), 'utf8'));
      return parts.join('');
    },
    async head(args, _flags, raw) {
      const n = raw.includes('-n') ? Number(raw[raw.indexOf('-n') + 1]) : 10;
      const file = args.filter((a) => a !== String(n)).pop();
      if (!file) throw new Error('head: which file?');
      const f = await this.fs.open(this.path(file), 'r');
      try { return new TextDecoder().decode(await f.read(0, 64 * KiB)).split('\n').slice(0, n).join('\n'); } finally { await f.close(); }
    },
    async hexdump([file]) {
      if (!file) throw new Error('hexdump: which file?');
      const f = await this.fs.open(this.path(file), 'r');
      let bytes;
      try { bytes = await f.read(0, 256); } finally { await f.close(); }
      const out = [];
      for (let i = 0; i < bytes.length; i += 16) {
        const row = [...bytes.subarray(i, i + 16)];
        out.push(i.toString(16).padStart(8, '0') + '  ' + row.map((b) => b.toString(16).padStart(2, '0')).join(' ').padEnd(48) + ' ' +
          row.map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join(''));
      }
      return out.join('\n');
    },
    async wc(args) {
      const out = [];
      for (const arg of args) {
        const text = await this.fs.readFile(this.path(arg), 'utf8');
        out.push(`${String(text.split('\n').length - 1).padStart(7)} ${String(text.split(/\s+/).filter(Boolean).length).padStart(7)} ${String(new TextEncoder().encode(text).length).padStart(8)} ${arg}`);
      }
      return out.join('\n');
    },
    echo: async (_args, _flags, raw) => raw.join(' '),
    async touch(args) {
      for (const arg of args) {
        const path = this.path(arg);
        if (await this.fs.exists(path)) await this.fs.utimes(path, Date.now(), Date.now());
        else await this.fs.writeFile(path, '');
      }
      return '';
    },
    async truncate(args, _flags, raw) {
      const at = raw.indexOf('-s');
      if (at < 0 || raw.length < at + 3) throw new Error('usage: truncate -s SIZE file');
      await this.fs.truncate(this.path(raw[at + 2]), parseSize(raw[at + 1]));
      return '';
    },
    async dd(args) {
      const opt = Object.fromEntries(args.map((a) => a.split('=')));
      if (!opt.of) throw new Error('usage: dd of=file [bs=1M] [count=16]');
      const bs = parseSize(opt.bs || '1M'), count = Number(opt.count || 16);
      const block = new Uint8Array(bs);
      let x = 0x2545f491;
      for (let i = 0; i < bs; i++) { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; block[i] = x; }
      const t0 = performance.now();
      const f = await this.fs.open(this.path(opt.of), 'w');
      try {
        for (let i = 0; i < count; i++) await f.write(i * bs, block);
        await f.sync();
      } finally { await f.close(); }
      const s = (performance.now() - t0) / 1000;
      return `${size(bs * count)} written and synced in ${s.toFixed(2)} s (${size(bs * count / s)}/s)`;
    },
    async mkdir(args, flags) {
      for (const arg of args) await this.fs.mkdir(this.path(arg), { recursive: flags.has('p') });
      return '';
    },
    async rm(args, flags) {
      for (const arg of args) await this.fs.rm(this.path(arg), { recursive: flags.has('r') || flags.has('R') });
      return '';
    },
    async rmdir(args) {
      for (const arg of args) await this.fs.rmdir(this.path(arg));
      return '';
    },
    async mv([from, to]) {
      if (!from || !to) throw new Error('usage: mv from to');
      let target = this.path(to);
      const st = await this.fs.stat(target).catch(() => null);
      if (st?.kind === 'dir') target = join(target, basename(this.path(from)));
      await this.fs.rename(this.path(from), target);
      return '';
    },
    async cp([from, to], flags) {
      if (!from || !to) throw new Error('usage: cp [-r] from to');
      let target = this.path(to);
      const st = await this.fs.stat(target).catch(() => null);
      if (st?.kind === 'dir') target = join(target, basename(this.path(from)));
      await this.copy(this.path(from), target, flags.has('r') || flags.has('R'));
      return '';
    },
    async ln([target, name], flags) {
      if (!target || !name) throw new Error('usage: ln [-s] target name');
      if (flags.has('s')) await this.fs.symlink(target, this.path(name));
      else await this.fs.link(this.path(target), this.path(name));
      return '';
    },
    async readlink([name]) { return this.fs.readlink(this.path(name)); },
    async chmod([mode, path]) {
      if (!/^[0-7]{3,4}$/.test(mode || '') || !path) throw new Error('usage: chmod MODE path (octal)');
      await this.fs.chmod(this.path(path), parseInt(mode, 8));
      return '';
    },
    async sync() {
      const t0 = performance.now();
      await this.fs.sync();
      return `synced in ${(performance.now() - t0).toFixed(1)} ms`;
    },
    async stats() {
      const s = await this.fs.stats();
      return JSON.stringify({ fs: s.fs, lsm: s.lsm, cache: s.cache, store: s.store }, null, 2);
    },
  };
}
