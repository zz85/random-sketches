// Benchmarks, run inside the worker next to the engine, so they measure the
// engine and not the message channel. `opfs-*` suites do the same work with
// plain OPFS files (one file per file) as a baseline.
//
// Each suite resolves to rows: { label, ms, count?, bytes? }.

const enc = new TextEncoder();
const MB = 1024 * 1024;

function block(size, seed = 1) {
  const b = new Uint8Array(size);
  let x = (0x9e3779b9 ^ seed) >>> 0;
  for (let i = 0; i < size; i++) { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; b[i] = x; }
  return b;
}

// Runs fn(i) for i in 0..n with at most `width` calls in flight.
async function each(n, width, fn) {
  let next = 0;
  const lane = async () => { while (next < n) await fn(next++); };
  await Promise.all(Array.from({ length: Math.min(width, n) }, lane));
}

function recorder(log) {
  const rows = [];
  return {
    rows,
    async time(label, extra, fn) {
      const t0 = performance.now();
      await fn();
      const row = { label, ms: performance.now() - t0, ...extra };
      rows.push(row);
      log(row);
    },
  };
}

async function kv(engine, { n = 50000 }, log) {
  const r = recorder(log);
  const key = (i) => enc.encode('x:bench:' + String(i).padStart(8, '0'));
  const value = block(100, 7);
  await r.time('put (100 B values)', { count: n }, () => each(n, 256, (i) => engine.kv_put(key(i), value)));
  await r.time('flush to the object store', {}, () => engine.flush());
  await r.time('get, random keys', { count: n }, () => each(n, 256, (i) => engine.kv_get(key((i * 7919) % n))));
  await r.time('scan all', { count: n }, async () => {
    let start = enc.encode('x:bench:'), seen = 0;
    const end = enc.encode('x:bench;');
    for (;;) {
      const rows = await engine.kv_scan(start, end, 5000, 1024);
      seen += rows.length;
      if (rows.length < 5000) break;
      const last = rows[rows.length - 1][0];
      start = new Uint8Array(last.length + 1); start.set(last);
    }
    if (seen !== n) throw new Error(`scan saw ${seen} of ${n} keys`);
  });
  await r.time('delete', { count: n }, () => each(n, 256, (i) => engine.kv_delete(key(i))));
  return r.rows;
}

async function small(engine, { files = 5000, size = 1024, dirs = 20 }, log) {
  const r = recorder(log);
  const root = '/.bench-small';
  const data = block(size, 3);
  const path = (i) => `${root}/d${i % dirs}/f${i}`;
  await engine.remove_all(root).catch(() => {});
  await engine.mkdir(root, true, 0o755);
  await each(dirs, 8, (d) => engine.mkdir(`${root}/d${d}`, false, 0o755));
  const bytes = files * size;
  await r.time(`create ${files} files of ${size} B`, { count: files, bytes }, () => each(files, 64, (i) => engine.write_file(path(i), data, 0o644)));
  await r.time('sync (durable)', {}, () => engine.sync());
  await r.time('stat each', { count: files }, () => each(files, 64, (i) => engine.stat(path(i), true)));
  await r.time('read each', { count: files, bytes }, () => each(files, 64, async (i) => {
    const got = await engine.read_file(path(i));
    if (got.length !== size) throw new Error(`read ${got.length} of ${size} bytes`);
  }));
  await r.time('list the directories', { count: files }, async () => {
    let seen = 0;
    await each(dirs, 8, async (d) => { const entries = JSON.parse(await engine.readdir(`${root}/d${d}`)); seen += entries.length; });
    if (seen !== files) throw new Error(`listed ${seen} of ${files} files`);
  });
  await r.time('delete all', { count: files }, () => engine.remove_all(root));
  await r.time('sync (durable)', {}, () => engine.sync());
  return r.rows;
}

async function large(engine, { mb = 64, io = 2000 }, log) {
  const r = recorder(log);
  const path = '/.bench-large';
  const data = block(MB, 5);
  const page = block(4096, 9);
  const size = mb * MB;
  await engine.unlink(path).catch(() => {});
  const O_RDWR = 2, O_CREAT = 0o100;
  const fd = await engine.open_file(path, O_RDWR | O_CREAT, 0o644);
  try {
    await r.time(`write ${mb} MiB, 1 MiB at a time`, { bytes: size }, async () => {
      for (let i = 0; i < mb; i++) await engine.write(fd, i * MB, data);
    });
    await r.time('fsync', {}, () => engine.fsync(fd));
    await r.time(`read ${mb} MiB, 1 MiB at a time`, { bytes: size }, async () => {
      for (let i = 0; i < mb; i++) {
        const got = await engine.read(fd, i * MB, MB);
        if (got.length !== MB || got[12345] !== data[12345]) throw new Error('read back differs');
      }
    });
    const at = (i) => (Math.imul(i, 2654435761) >>> 0) % (size - 4096);
    await r.time('read 4 KiB at random offsets', { count: io, bytes: io * 4096 }, () => each(io, 16, (i) => engine.read(fd, at(i), 4096)));
    await r.time('write 4 KiB at random offsets', { count: io, bytes: io * 4096 }, () => each(io, 16, (i) => engine.write(fd, at(i + io), page)));
    await r.time('fsync', {}, () => engine.fsync(fd));
  } finally {
    await engine.close_file(fd);
  }
  await r.time('delete', {}, async () => { await engine.unlink(path); await engine.sync(); });
  return r.rows;
}

// A tree too large for the inode and entry caches: files in two levels of folders.
const treePath = (i, dirs) => `/.bench-tree/a${Math.floor((i % dirs) / 100)}/b${i % dirs}/f${i}.dat`;

async function treeBuild(engine, { files = 100000, dirs = 1000 }, log) {
  const r = recorder(log);
  const data = block(64, 2);
  await engine.remove_all('/.bench-tree').catch(() => {});
  await each(dirs, 16, (d) => engine.mkdir(`/.bench-tree/a${Math.floor(d / 100)}/b${d}`, true, 0o755));
  await r.time(`create ${files} files in ${dirs} folders`, { count: files }, () => each(files, 64, (i) => engine.write_file(treePath(i, dirs), data, 0o644)));
  await r.time('sync (durable)', {}, () => engine.sync());
  return r.rows;
}

// Run on a volume that was just opened, so nothing is cached yet.
async function treeRead(engine, { files = 100000, dirs = 1000, sample = 20000 }, log) {
  const r = recorder(log);
  const pick = (i) => (Math.imul(i, 2654435761) >>> 0) % files;
  const missing = async (i) => {
    try { await engine.stat(treePath(pick(i), dirs) + '.nope', true); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
    throw new Error('a missing file was found');
  };
  await r.time('names that do not exist', { count: sample }, () => each(sample, 64, missing));
  await r.time('stat files, first time', { count: sample }, () => each(sample, 64, (i) => engine.stat(treePath(pick(i), dirs), true)));
  await r.time('stat the same files again', { count: sample }, () => each(sample, 64, (i) => engine.stat(treePath(pick(i), dirs), true)));
  await r.time('list every folder, with stats', { count: files }, async () => {
    let seen = 0;
    await each(dirs, 8, async (d) => { const entries = JSON.parse(await engine.readdir(`/.bench-tree/a${Math.floor(d / 100)}/b${d}`)); seen += entries.length; });
    if (seen !== files) throw new Error(`listed ${seen} of ${files} files`);
  });
  const data = block(64, 3);
  await r.time('create files in a new folder', { count: 5000 }, async () => {
    await engine.mkdir('/.bench-tree/new', true, 0o755);
    await each(5000, 64, (i) => engine.write_file(`/.bench-tree/new/n${i}`, data, 0o644));
  });
  await r.time('find f1234*.dat by name', { count: files }, async () => {
    let found;
    try { found = JSON.parse(await engine.search('f1234*.dat', 100000)); } catch (e) {
      if (e.code !== 'EINVAL') throw e;
      // no index: walk the tree, as find does
      found = [];
      const walk = async (dir) => {
        for (const e of JSON.parse(await engine.readdir(dir))) {
          if (e.kind === 'dir') await walk(`${dir}/${e.name}`);
          else if (/^f1234.*\.dat$/.test(e.name)) found.push(e);
        }
      };
      await walk('/.bench-tree');
    }
    const want = Array.from({ length: files }, (_, i) => i).filter((i) => String(i).startsWith('1234')).length;
    if (found.length !== want) throw new Error(`found ${found.length} of ${want}`);
  });
  return r.rows;
}

// ---- the same work on plain OPFS files

async function rawDir(name) {
  const root = await navigator.storage.getDirectory();
  await root.removeEntry(name, { recursive: true }).catch(() => {});
  return root.getDirectoryHandle(name, { create: true });
}

async function opfsSmall(_engine, { files = 5000, size = 1024, dirs = 20 }, log) {
  const r = recorder(log);
  const root = await rawDir('slatefs-bench-raw');
  const data = block(size, 3);
  const handles = [];
  for (let d = 0; d < dirs; d++) handles.push(await root.getDirectoryHandle('d' + d, { create: true }));
  const bytes = files * size;
  const into = new Uint8Array(size);
  await r.time(`create ${files} files of ${size} B`, { count: files, bytes }, () => each(files, 64, async (i) => {
    const fh = await handles[i % dirs].getFileHandle('f' + i, { create: true });
    const h = await fh.createSyncAccessHandle();
    h.write(data, { at: 0 }); h.flush(); h.close();
  }));
  await r.time('stat each', { count: files }, () => each(files, 64, async (i) => {
    const fh = await handles[i % dirs].getFileHandle('f' + i);
    return (await fh.getFile()).size;
  }));
  await r.time('read each', { count: files, bytes }, () => each(files, 64, async (i) => {
    const fh = await handles[i % dirs].getFileHandle('f' + i);
    const h = await fh.createSyncAccessHandle();
    const n = h.read(into, { at: 0 }); h.close();
    if (n !== size) throw new Error(`read ${n} of ${size} bytes`);
  }));
  await r.time('list the directories', { count: files }, async () => {
    let seen = 0;
    for (const dir of handles) for await (const _name of dir.keys()) seen++;
    if (seen !== files) throw new Error(`listed ${seen} of ${files} files`);
  });
  await r.time('delete all', { count: files }, async () => {
    const top = await navigator.storage.getDirectory();
    await top.removeEntry('slatefs-bench-raw', { recursive: true });
  });
  return r.rows;
}

async function opfsLarge(_engine, { mb = 64, io = 2000 }, log) {
  const r = recorder(log);
  const root = await rawDir('slatefs-bench-raw');
  const data = block(MB, 5);
  const page = block(4096, 9);
  const size = mb * MB;
  const fh = await root.getFileHandle('large', { create: true });
  const h = await fh.createSyncAccessHandle();
  try {
    await r.time(`write ${mb} MiB, 1 MiB at a time`, { bytes: size }, async () => { for (let i = 0; i < mb; i++) h.write(data, { at: i * MB }); });
    await r.time('fsync', {}, async () => h.flush());
    const into = new Uint8Array(MB);
    await r.time(`read ${mb} MiB, 1 MiB at a time`, { bytes: size }, async () => { for (let i = 0; i < mb; i++) h.read(into, { at: i * MB }); });
    const at = (i) => (Math.imul(i, 2654435761) >>> 0) % (size - 4096);
    const small = new Uint8Array(4096);
    await r.time('read 4 KiB at random offsets', { count: io, bytes: io * 4096 }, async () => { for (let i = 0; i < io; i++) h.read(small, { at: at(i) }); });
    await r.time('write 4 KiB at random offsets', { count: io, bytes: io * 4096 }, async () => { for (let i = 0; i < io; i++) h.write(page, { at: at(i + io) }); });
    await r.time('fsync', {}, async () => h.flush());
  } finally {
    h.close();
  }
  await r.time('delete', {}, async () => {
    const top = await navigator.storage.getDirectory();
    await top.removeEntry('slatefs-bench-raw', { recursive: true });
  });
  return r.rows;
}

const suites = { 'tree-build': treeBuild, 'tree-read': treeRead, kv, small, large, 'opfs-small': opfsSmall, 'opfs-large': opfsLarge };

export function runBench(engine, suite, options, log) {
  const fn = suites[suite];
  if (!fn) throw Object.assign(new Error('unknown benchmark ' + suite), { code: 'EINVAL' });
  if (!engine && !suite.startsWith('opfs-')) throw Object.assign(new Error('no database is open'), { code: 'EBADF' });
  return fn(engine, options || {}, log);
}
