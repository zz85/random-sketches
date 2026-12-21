// SlateFS, the app: a file explorer, a shell, a look inside the database and
// benchmarks, all over one volume opened through slatefs.js.
import { SlateFS } from './slatefs.js';
import { Shell, size, when, join, basename } from './shell.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  for (const kid of kids) node.append(kid);
  return node;
};
const VOLUME = 'slatefs/default';
const dec = new TextDecoder(), enc = new TextEncoder();

const state = { fs: null, shell: null, cwd: '/', selected: null, tab: 'files', prefix: 'i', opens: 0 };

function status(text, bad = false) {
  $('status').textContent = text;
  $('status').classList.toggle('err', bad);
}

async function guard(what, fn) {
  try { return await fn(); } catch (e) {
    status(`${what}: ${e.message}`, true);
    console.error(e);
    return undefined;
  }
}

// ------------------------------------------------------------------- volume

async function openVolume(kind) {
  if (state.fs) { const old = state.fs; state.fs = null; await old.close().catch(() => {}); }
  status('Opening...');
  let fs, note = '';
  if (kind === 'opfs') {
    try {
      fs = await SlateFS.open({ backend: 'opfs', name: VOLUME });
    } catch (e) {
      note = e.code === 'EBUSY' ? 'This volume is open in another tab; using a volume in memory here.' : `No OPFS here (${e.message}); using a volume in memory.`;
      kind = 'memory';
    }
  }
  if (!fs) fs = await SlateFS.open({ backend: 'memory' });
  state.fs = fs;
  state.shell = new Shell(fs);
  state.cwd = '/';
  state.selected = null;
  $('volume').value = kind;
  status(note || (kind === 'opfs' ? 'Stored in this browser' : 'In memory: gone on reload'), !!note);
  $('termOut').textContent = '';
  termPrint('SlateFS shell. Type help.\n');
  showFile(null);
  await refreshFiles();
  refreshFoot();
  if (state.tab === 'db') refreshDb();
  state.opens++;
}

$('volume').onchange = () => guard('open', () => openVolume($('volume').value));
$('syncBtn').onclick = () => guard('sync', async () => {
  const t0 = performance.now();
  await state.fs.sync();
  status(`Synced in ${(performance.now() - t0).toFixed(0)} ms`);
});
$('resetBtn').onclick = () => guard('reset', async () => {
  if (!confirm('Delete everything in this volume?')) return;
  const kind = state.fs.backend;
  await state.fs.close();
  state.fs = null;
  if (kind === 'opfs') await SlateFS.destroy(VOLUME);
  await openVolume(kind);
});

for (const button of $('tabs').children) {
  button.onclick = () => {
    state.tab = button.dataset.tab;
    for (const b of $('tabs').children) b.classList.toggle('on', b === button);
    for (const tab of document.querySelectorAll('.tab')) tab.hidden = tab.id !== 'tab-' + state.tab;
    if (state.tab === 'files') refreshFiles();
    if (state.tab === 'db') refreshDb();
    if (state.tab === 'shell') $('termIn').focus();
  };
}

// -------------------------------------------------------------------- files

const TEXT = /\.(txt|md|json|js|mjs|ts|css|html|htm|xml|csv|tsv|toml|yaml|yml|rs|py|sh|c|h|cpp|go|java|log|ini|conf|svg)$/i;
const IMAGE = /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i;
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', svg: 'image/svg+xml' };
const glyph = { dir: '▸', file: '·', symlink: '↪' };

function renderCrumbs() {
  const box = $('crumbs');
  box.replaceChildren();
  const go = (path) => () => { state.cwd = path; refreshFiles(); };
  box.append(el('button', { textContent: 'root', onclick: go('/') }));
  let path = '';
  for (const part of state.cwd.split('/').filter(Boolean)) {
    path += '/' + part;
    box.append(el('span', { textContent: '/' }), el('button', { textContent: part, onclick: go(path) }));
  }
}

async function refreshFiles() {
  if (!state.fs) return;
  renderCrumbs();
  const entries = await guard('list', () => state.fs.readdir(state.cwd));
  if (!entries) return;
  entries.sort((a, b) => (a.kind === 'dir') === (b.kind === 'dir') ? (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) : a.kind === 'dir' ? -1 : 1);
  const body = $('entries').tBodies[0];
  body.replaceChildren();
  $('empty').hidden = entries.length > 0;
  for (const e of entries) {
    const path = join(state.cwd, e.name);
    const open = () => {
      if (e.kind === 'dir') { state.cwd = path; refreshFiles(); } else showFile(path);
    };
    const act = (label, title, fn) => el('button', { textContent: label, title, onclick: (ev) => { ev.stopPropagation(); guard(title, fn); } });
    const row = el('tr', { className: path === state.selected ? 'sel' : '' },
      el('td', { className: 'name', onclick: open }, el('span', { className: 'kind', textContent: glyph[e.kind] }), el('b', { textContent: e.name + (e.kind === 'dir' ? '/' : '') })),
      el('td', { className: 'num', textContent: e.kind === 'dir' ? '' : size(e.size) }),
      el('td', { className: 'small', textContent: when(e.mtimeMs) }),
      el('td', { className: 'acts' },
        e.kind === 'file' ? act('Download', 'download', () => download(path)) : '',
        act('Rename', 'rename', async () => {
          const name = prompt('New name', e.name);
          if (!name || name === e.name) return;
          await state.fs.rename(path, name.startsWith('/') ? name : join(state.cwd, name));
          if (state.selected === path) showFile(null);
          await refreshFiles();
        }),
        act('Delete', 'delete', async () => {
          if (e.kind === 'dir' && !confirm(`Delete ${e.name} and everything in it?`)) return;
          await state.fs.rm(path, { recursive: true });
          if (state.selected && (state.selected === path || state.selected.startsWith(path + '/'))) showFile(null);
          await refreshFiles();
        })));
    row.dataset.path = path;
    body.append(row);
  }
  refreshFoot();
}

async function download(path) {
  const data = await state.fs.readFile(path);
  const url = URL.createObjectURL(new Blob([data]));
  el('a', { href: url, download: basename(path) }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function hexdump(bytes) {
  const out = [];
  for (let i = 0; i < bytes.length; i += 16) {
    const row = [...bytes.subarray(i, i + 16)];
    out.push(i.toString(16).padStart(6, '0') + '  ' + row.map((b) => b.toString(16).padStart(2, '0')).join(' ').padEnd(48) + ' ' + row.map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join(''));
  }
  return out.join('\n');
}

let viewUrl = null;
async function showFile(path) {
  state.selected = path;
  const view = $('view');
  if (viewUrl) { URL.revokeObjectURL(viewUrl); viewUrl = null; }
  for (const row of $('entries').tBodies[0].rows) row.classList.toggle('sel', row.dataset.path === path);
  if (!path) { view.replaceChildren(el('p', { className: 'small pad', textContent: 'Pick a file to see it here.' })); return; }
  const st = await guard('stat', () => state.fs.stat(path));
  if (!st) return;
  const head = el('h4', { textContent: path });
  const describe = (st) => `${size(st.size)} (${st.size.toLocaleString()} bytes) · inode ${st.ino} · mode ${st.mode.toString(8)} · ${st.blob ? 'one blob file, outside the database' : st.size <= 4096 ? 'stored in its inode' : Math.ceil(st.size / 65536) + ' chunks in the database'}`;
  const meta = el('div', { className: 'small', textContent: describe(st) });
  view.replaceChildren(head, meta);
  if (IMAGE.test(path) && st.size <= 32 << 20) {
    const data = await state.fs.readFile(path);
    viewUrl = URL.createObjectURL(new Blob([data], { type: MIME[path.split('.').pop().toLowerCase()] }));
    view.append(el('img', { src: viewUrl, alt: basename(path) }));
    if (!/\.svg$/i.test(path)) return;
  }
  if ((TEXT.test(path) || st.size === 0 || !/\.[a-z0-9]+$/i.test(path)) && st.size <= 1 << 20) {
    const text = await state.fs.readFile(path, 'utf8');
    if (!text.includes('\u0000')) {
      const area = el('textarea', { value: text, spellcheck: false });
      const save = el('button', { textContent: 'Save', disabled: true });
      area.oninput = () => { save.disabled = false; };
      save.onclick = () => guard('save', async () => {
        await state.fs.writeFile(path, area.value);
        save.disabled = true;
        meta.textContent = describe(await state.fs.stat(path));
        status(`Saved ${basename(path)}`);
        await refreshFiles();
      });
      view.append(area, el('div', { className: 'toolbar' }, save, el('span', { className: 'small', textContent: 'Ctrl+S saves' })));
      area.onkeydown = (ev) => { if ((ev.ctrlKey || ev.metaKey) && ev.key === 's') { ev.preventDefault(); save.click(); } };
      return;
    }
  }
  const f = await state.fs.open(path, 'r');
  let bytes;
  try { bytes = await f.read(0, 1024); } finally { await f.close(); }
  view.append(el('pre', { textContent: hexdump(bytes) + (st.size > 1024 ? '\n...' : '') }));
}

$('newDir').onclick = () => guard('new folder', async () => {
  const name = prompt('Folder name');
  if (!name) return;
  await state.fs.mkdir(join(state.cwd, name), { recursive: true });
  await refreshFiles();
});
$('newFile').onclick = () => guard('new file', async () => {
  const name = prompt('File name', 'notes.txt');
  if (!name) return;
  const path = join(state.cwd, name);
  if (!(await state.fs.exists(path))) await state.fs.writeFile(path, '');
  await refreshFiles();
  await showFile(path);
});

// Writes [{ path, file }] under the current folder. Big files go through a
// handle a few MiB at a time, so the page never holds one whole.
async function upload(items) {
  if (!items.length) return;
  const t0 = performance.now();
  const made = new Set();
  let bytes = 0, done = 0;
  for (const { path, file } of items) {
    const target = join(state.cwd, path);
    const dir = target.slice(0, target.lastIndexOf('/')) || '/';
    if (dir !== '/' && !made.has(dir)) { await state.fs.mkdir(dir, { recursive: true }); made.add(dir); }
    if (file.size <= 16 << 20) {
      await state.fs.writeFile(target, new Uint8Array(await file.arrayBuffer()));
    } else {
      const f = await state.fs.open(target, 'w');
      try {
        for (let at = 0; at < file.size; at += 4 << 20) await f.write(at, new Uint8Array(await file.slice(at, at + (4 << 20)).arrayBuffer()));
      } finally { await f.close(); }
    }
    bytes += file.size;
    if (++done % 20 === 0) status(`Uploading ${done} of ${items.length}...`);
  }
  const s = (performance.now() - t0) / 1000;
  status(`Stored ${items.length} file${items.length === 1 ? '' : 's'}, ${size(bytes)}, in ${s.toFixed(2)} s`);
  await refreshFiles();
}

const fromInput = (input) => [...input.files].map((file) => ({ path: file.webkitRelativePath || file.name, file }));
$('upFiles').onchange = (ev) => guard('upload', () => upload(fromInput(ev.target))).then(() => { ev.target.value = ''; });
$('upDir').onchange = (ev) => guard('upload', () => upload(fromInput(ev.target))).then(() => { ev.target.value = ''; });

async function entryFiles(entry, prefix, out) {
  if (entry.isFile) {
    out.push({ path: prefix + entry.name, file: await new Promise((res, rej) => entry.file(res, rej)) });
  } else if (entry.isDirectory) {
    const reader = entry.createReader();
    for (;;) {
      const batch = await new Promise((res, rej) => reader.readEntries(res, rej));
      if (!batch.length) break;
      for (const child of batch) await entryFiles(child, prefix + entry.name + '/', out);
    }
  }
}
const drop = $('drop');
drop.ondragover = (ev) => { ev.preventDefault(); drop.classList.add('over'); };
drop.ondragleave = () => drop.classList.remove('over');
drop.ondrop = (ev) => {
  ev.preventDefault();
  drop.classList.remove('over');
  const entries = [...ev.dataTransfer.items].map((item) => item.webkitGetAsEntry?.()).filter(Boolean);
  const plain = [...ev.dataTransfer.files];
  guard('upload', async () => {
    const out = [];
    if (entries.length) for (const entry of entries) await entryFiles(entry, '', out);
    else for (const file of plain) out.push({ path: file.name, file });
    await upload(out);
  });
};

$('sample').onclick = () => guard('sample data', async () => {
  const fs = state.fs, t0 = performance.now();
  const base = join(state.cwd, 'sample');
  await fs.mkdir(base + '/notes', { recursive: true });
  await fs.mkdir(base + '/data', { recursive: true });
  await fs.mkdir(base + '/images', { recursive: true });
  await fs.writeFile(base + '/README.md', `# SlateFS sample\n\nThese files live in SlateDB, an LSM tree, whose SST files live in this\nbrowser's Origin Private File System.\n\n- Files of at most 4 KiB are stored inside their inode: one key each.\n- Larger files are cut into 64 KiB chunks, one key per chunk.\n- Files of 1 MiB or more keep their data in a blob file next to the database.\n- Open the Database tab to see the keys, and the Shell to poke around.\n`);
  const notes = [];
  for (let i = 1; i <= 40; i++) notes.push(fs.writeFile(`${base}/notes/note-${String(i).padStart(2, '0')}.txt`, `Note ${i}\n${'All work and no play makes an LSM tree compact. '.repeat(i)}\n`));
  await Promise.all(notes);
  let csv = 'n,square,sqrt\n';
  for (let i = 1; i <= 20000; i++) csv += `${i},${i * i},${Math.sqrt(i).toFixed(6)}\n`;
  await fs.writeFile(base + '/data/numbers.csv', csv);
  let rects = '';
  for (let i = 0; i < 64; i++) rects += `<rect x="${(i % 8) * 40}" y="${(i >> 3) * 40}" width="40" height="40" fill="hsl(${i * 5.6 + 200} 60% ${30 + (i % 8) * 4}%)"/>`;
  await fs.writeFile(base + '/images/slates.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 320">${rects}</svg>\n`);
  const blob = new Uint8Array(8 << 20);
  let x = 0x1234567;
  for (let i = 0; i < blob.length; i++) { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; blob[i] = x; }
  await fs.writeFile(base + '/data/random-8MiB.bin', blob);
  await fs.symlink('README.md', base + '/readme-link');
  status(`Sample tree written in ${(performance.now() - t0).toFixed(0)} ms`);
  await refreshFiles();
});

// -------------------------------------------------------------------- shell

function termPrint(text, cls) {
  const out = $('termOut');
  out.append(cls ? el('span', { className: cls, textContent: text }) : text);
  out.scrollTop = out.scrollHeight;
}
const history = [];
let historyAt = 0;
let termQueue = Promise.resolve(); // one command at a time, in the order entered
$('termForm').onsubmit = (ev) => {
  ev.preventDefault();
  const line = $('termIn').value.trim();
  $('termIn').value = '';
  if (!line) return;
  history.push(line);
  historyAt = history.length;
  termQueue = termQueue.then(async () => {
    termPrint(`${state.shell.cwd} $ ${line}\n`, 'cmd');
    if (line === 'clear') { $('termOut').textContent = ''; return; }
    try {
      const out = await state.shell.run(line);
      if (out) termPrint(out.endsWith('\n') ? out : out + '\n');
    } catch (e) {
      termPrint(`${e.message}\n`, 'err');
    }
    $('prompt').textContent = state.shell.cwd + ' $';
    refreshFoot();
  });
};
$('termIn').onkeydown = (ev) => {
  if (ev.key === 'ArrowUp' && historyAt > 0) { $('termIn').value = history[--historyAt]; ev.preventDefault(); }
  if (ev.key === 'ArrowDown') { historyAt = Math.min(history.length, historyAt + 1); $('termIn').value = history[historyAt] || ''; ev.preventDefault(); }
};

// ----------------------------------------------------------------- database

const PREFIXES = [['s', 'superblock'], ['i', 'inodes'], ['d', 'directory entries'], ['c', 'chunks'], ['g', 'pending deletes'], ['o', 'orphans'], ['x:', 'scratch']];
const u64be = (bytes, at) => Number(new DataView(bytes.buffer, bytes.byteOffset + at, 8).getBigUint64(0, false));
const u64le = (bytes, at) => Number(new DataView(bytes.buffer, bytes.byteOffset + at, 8).getBigUint64(0, true));
const u32le = (bytes, at) => new DataView(bytes.buffer, bytes.byteOffset + at, 4).getUint32(0, true);
const text = (bytes) => { const s = dec.decode(bytes); return /^[\x20-\x7e\u00a0-\uffff]*$/.test(s) ? s : [...bytes.subarray(0, 48)].map((b) => b.toString(16).padStart(2, '0')).join(' ') + (bytes.length > 48 ? ' ...' : ''); };
const KINDS = { 1: 'file', 2: 'dir', 3: 'symlink' };

// Decodes a key and its value into words; mirrors rust/slatefs/src/keys.rs.
function describe(key, value, length) {
  const tag = String.fromCharCode(key[0]);
  if (tag === 's' && key.length === 1) {
    return ['superblock', `chunk size ${u32le(value, 8)}, next inode ${u64le(value, 12)}, ${u64le(value, 20)} inodes, ${size(u64le(value, 28))}${value[36] ? ', cleanly unmounted' : ''}`];
  }
  if (tag === 'i' && key.length === 9) {
    const inline = value[66] === 1 ? value.subarray(67) : null;
    const kind = KINDS[value[1]];
    return [`inode ${u64be(key, 1)}`, `${kind}, mode ${u32le(value, 2).toString(8)}, links ${u32le(value, 6)}, ${u64le(value, 18)} bytes` +
      (kind === 'dir' ? `, parent ${u64le(value, 58)}` : '') + (value[66] === 2 ? ', data in a blob file' : '') + (inline ? (kind === 'symlink' ? ` -> ${dec.decode(inline)}` : `, inline: ${JSON.stringify(dec.decode(inline.subarray(0, 60)))}${inline.length > 60 ? '...' : ''}`) : '')];
  }
  if (tag === 'd' && key.length > 9) return [`dir ${u64be(key, 1)} / ${dec.decode(key.subarray(9))}`, `inode ${u64le(value, 0)} (${KINDS[value[8]]})`];
  if (tag === 'c' && key.length === 17) {
    return [`inode ${u64be(key, 1)} chunk ${u64be(key, 9)}`, value[0] === 0 ? `${(length ?? value.length) - 1} bytes` : `patch, ${(length ?? value.length) - 1} bytes of ops`];
  }
  if (tag === 'g' && key.length === 17) return [`inode ${u64be(key, 1)} from chunk ${u64be(key, 9)}`, `delete chunks up to ${u64le(value, 0)}`];
  if (tag === 'o' && key.length === 9) return [`inode ${u64be(key, 1)}`, 'unlinked while open'];
  return [text(key), text(value) + (length ? ` (${length} bytes)` : '')];
}

async function refreshKeys() {
  const start = enc.encode(state.prefix);
  const end = start.slice();
  end[end.length - 1]++;
  const rows = await guard('scan', () => state.fs.kvScan(start, end, Number($('scanLimit').value), 96));
  if (!rows) return;
  const body = $('keys').tBodies[0];
  body.replaceChildren();
  for (const [key, value, length] of rows) {
    const [k, v] = describe(key, value, length);
    body.append(el('tr', {}, el('td', { textContent: k }), el('td', { textContent: v })));
  }
  if (!rows.length) body.append(el('tr', {}, el('td', { colSpan: 2, className: 'small', textContent: 'No keys with this prefix.' })));
}

function level(tag, sizes, cls, note) {
  const max = Math.max(1, ...sizes);
  return el('div', { className: 'level' }, el('span', { className: 'tag', textContent: tag }),
    el('div', { className: 'bars' }, ...sizes.map((n) => el('div', { className: 'sst ' + cls, title: size(n), style: `width:${Math.max(6, Math.round(160 * n / max))}px` }))),
    el('span', { className: 'n', textContent: note }));
}

async function refreshDb() {
  if (!state.fs) return;
  const chips = $('prefixes');
  chips.replaceChildren(...PREFIXES.map(([p, label]) => el('button', { textContent: `${p}  ${label}`, className: p === state.prefix ? 'on' : '', onclick: () => { state.prefix = p; refreshDb(); } })));
  const s = await guard('stats', () => state.fs.stats());
  if (!s) return;
  const sum = (a) => a.reduce((n, v) => n + v, 0);
  $('lsmNote').textContent = `manifest ${s.lsm.manifest}, writer epoch ${s.lsm.writerEpoch}`;
  $('lsm').replaceChildren(
    level('L0', s.lsm.l0, 'l0', `${s.lsm.l0.length} SSTs, ${size(sum(s.lsm.l0))}`),
    ...s.lsm.sortedRuns.map((r) => level(`sorted run ${r.id}`, [r.bytes], '', `${r.ssts} SST${r.ssts === 1 ? '' : 's'}, ${size(r.bytes)}`)),
    el('p', { className: 'small', textContent: s.lsm.l0.length + s.lsm.sortedRuns.length ? 'Newest on top. Writes land in the memtable and the WAL; a full memtable becomes an L0 SST; the compactor merges L0 SSTs into sorted runs.' : 'Nothing has left the memtable yet: the data is in the WAL.' }));
  const objects = await guard('objects', () => state.fs.listObjects());
  if (objects) {
    const groups = new Map();
    for (const [path, bytes] of objects) {
      const kind = path.startsWith('db/') ? path.split('/')[1] : path.split('/')[0];
      const g = groups.get(kind) || { n: 0, bytes: 0 };
      g.n++; g.bytes += bytes;
      groups.set(kind, g);
    }
    $('objNote').textContent = `${objects.length} objects, ${size(sum(objects.map((o) => o[1])))}`;
    const grid = el('div', { className: 'kv2' });
    for (const [kind, g] of [...groups].sort()) grid.append(el('span', { textContent: kind + '/' }), el('span', { textContent: `${g.n} object${g.n === 1 ? '' : 's'}, ${size(g.bytes)}` }));
    const est = await navigator.storage?.estimate?.().catch(() => null);
    if (est && state.fs.backend === 'opfs') grid.append(el('span', { textContent: 'origin quota' }), el('span', { textContent: `${size(est.usage || 0)} used of ${size(est.quota || 0)}` }));
    $('objects').replaceChildren(grid, el('p', { className: 'small', textContent: state.fs.backend === 'opfs' ? 'Each object is a file in the Origin Private File System. SlateDB never changes one: it adds SSTs and deletes old ones. Files under blobs/ are the data of files of 1 MiB or more, read and written in place.' : 'Objects are held in memory.' }));
  }
  const metrics = $('metrics').tBodies[0];
  metrics.replaceChildren();
  const add = (name, value) => metrics.append(el('tr', {}, el('td', { textContent: name }), el('td', { textContent: typeof value === 'object' ? JSON.stringify(value) : value.toLocaleString() })));
  add('block cache', `${size(s.cache.bytes)}, ${s.cache.entries} entries, ${s.cache.hits + s.cache.misses ? Math.round(100 * s.cache.hits / (s.cache.hits + s.cache.misses)) : 0}% hits`);
  add('wasm memory', size(s.wasmMemory));
  if (s.store) for (const [k, v] of Object.entries(s.store)) add('object store ' + k, v);
  for (const [k, v] of Object.entries(s.fs)) add('fs ' + k, v);
  for (const [k, v] of Object.entries(s.metrics).sort()) add(k, v);
  await refreshKeys();
}
$('scanLimit').onchange = refreshKeys;
$('kvForm').onsubmit = (ev) => {
  ev.preventDefault();
  const action = ev.submitter?.name, key = 'x:' + $('kvKey').value;
  guard('kv', async () => {
    if (action === 'put') { await state.fs.kvPut(key, $('kvValue').value); $('kvOut').textContent = `put ${key}`; }
    if (action === 'get') { const v = await state.fs.kvGet(key); $('kvOut').textContent = v ? `${key} = ${dec.decode(v)}` : `${key} is not set`; }
    if (action === 'del') { await state.fs.kvDelete(key); $('kvOut').textContent = `deleted ${key}`; }
    state.prefix = 'x:';
    await refreshDb();
  });
};

// --------------------------------------------------------------- benchmarks

const rate = (row) => row.bytes && !row.count ? `${(row.bytes / 1048576 / (row.ms / 1000)).toFixed(0)} MiB/s` : row.count ? `${Math.round(row.count / (row.ms / 1000)).toLocaleString()} /s` : '';
const ms = (n) => n >= 100 ? n.toFixed(0) + ' ms' : n.toFixed(1) + ' ms';

async function runBench(suite) {
  const options = suite === 'small' ? { files: Number($('benchFiles').value), size: Number($('benchSize').value) }
    : suite === 'large' ? { mb: Number($('benchMb').value) } : { n: 50000 };
  const body = $('benchOut').tBodies[0];
  const title = { small: `${options.files} files of ${size(options.size)} in 20 folders`, large: `One ${options.mb} MiB file`, kv: 'SlateDB alone: 50,000 keys with 100 B values' }[suite];
  body.append(el('tr', { className: 'head' }, el('td', { colSpan: 6, textContent: `${title} · ${state.fs.backend === 'opfs' ? 'object store in OPFS' : 'object store in memory'}` })));
  const rows = [];
  status(`Benchmark: ${title}...`);
  const mine = await state.fs.bench(suite, options, (row) => {
    const tr = el('tr', {}, el('td', { textContent: row.label }), el('td', { className: 'num', textContent: ms(row.ms) }), el('td', { className: 'num', textContent: rate(row) }), el('td', { className: 'num' }), el('td', { className: 'num' }), el('td', { className: 'num' }));
    rows.push(tr);
    body.append(tr);
  });
  if ($('benchRaw').checked && suite !== 'kv' && navigator.storage?.getDirectory) {
    status('Benchmark: the same with plain OPFS files...');
    // creating a file through OPFS takes about a millisecond: keep the wait short
    const rawOptions = suite === 'small' ? { ...options, files: Math.min(options.files, 1000) } : options;
    const theirs = await state.fs.bench('opfs-' + suite, rawOptions);
    const byLabel = new Map(theirs.map((r) => [r.label.replace(/\d+ files/, 'N files'), r]));
    mine.forEach((row, i) => {
      const other = byLabel.get(row.label.replace(/\d+ files/, 'N files'));
      if (!other || row.label.startsWith('sync')) return;
      const cells = rows[i].cells;
      // compare per operation, as the two may have run different counts
      const per = (r) => r.ms / (r.count || 1);
      cells[3].textContent = ms(other.ms) + (other.count && other.count !== row.count ? ` for ${other.count}` : '');
      cells[4].textContent = rate(other);
      const ratio = per(other) / per(row);
      cells[5].textContent = ratio >= 1 ? `${ratio.toFixed(ratio >= 10 ? 0 : 1)}x faster` : `${(1 / ratio).toFixed(1 / ratio >= 10 ? 0 : 1)}x slower`;
      cells[5].className = 'num ' + (ratio >= 1 ? 'win' : 'lose');
    });
  }
  status('Benchmark done');
  refreshFoot();
}
for (const button of document.querySelectorAll('[data-bench]')) {
  button.onclick = async () => {
    for (const b of document.querySelectorAll('[data-bench]')) b.disabled = true;
    await guard('benchmark', () => runBench(button.dataset.bench));
    for (const b of document.querySelectorAll('[data-bench]')) b.disabled = false;
  };
}

// ------------------------------------------------------------------- footer

async function refreshFoot() {
  if (!state.fs || document.hidden) return;
  const fs = state.fs;
  const s = await fs.stats().catch(() => null);
  if (!s || fs !== state.fs) return;
  const lookups = s.cache.hits + s.cache.misses;
  $('foot').textContent = [
    `${s.fs.inodes.toLocaleString()} inodes`, `${size(s.fs.bytes)} of files`,
    `L0 ${s.lsm.l0.length} SSTs`, `${s.lsm.sortedRuns.length} sorted runs`,
    s.fs.dirtyBytes ? `${size(s.fs.dirtyBytes)} buffered` : null,
    s.fs.pendingGc ? `${s.fs.pendingGc} chunks to delete` : null,
    s.fs.indexEntries ? `name index ${s.fs.indexEntries.toLocaleString()} entries, ${size(s.fs.indexBytes)}` : null,
    `block cache ${size(s.cache.bytes)}${lookups ? `, ${Math.round(100 * s.cache.hits / lookups)}% hits` : ''}`,
    `wasm memory ${size(s.wasmMemory)}`,
  ].filter(Boolean).join('  ·  ');
}
setInterval(refreshFoot, 2000);

// Close cleanly when the page goes away, so the next open has nothing to replay.
addEventListener('pagehide', () => { state.fs?.close().catch(() => {}); });

window.slatefs = state; // for the console, and for smoke.js
guard('open', () => openVolume('opfs'));
