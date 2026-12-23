// Browser-side checks, driven by smoke.js. Each test resolves to a short report
// or rejects.
import { SlateFS } from './slatefs.js';

const assert = (cond, what) => { if (!cond) throw new Error('assertion failed: ' + what); };
const eq = (got, want, what) => { if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); };
const rejects = async (promise, code, what) => {
  try { await promise; } catch (e) { if (e.code === code) return; throw new Error(`${what}: got ${e.code} (${e.message}), want ${code}`); }
  throw new Error(`${what}: did not fail with ${code}`);
};
const pattern = (len, seed) => { const b = new Uint8Array(len); for (let i = 0; i < len; i++) b[i] = (i * 31 + seed) & 255; return b; };
const same = (a, b, what) => {
  if (a.length !== b.length) throw new Error(`${what}: ${a.length} bytes, want ${b.length}`);
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) throw new Error(`${what}: differs at byte ${i}`);
};
const table = (rows) => rows.map((r) => {
  const rate = r.bytes ? `${(r.bytes / 1048576 / (r.ms / 1000)).toFixed(1)} MiB/s` : '';
  const ops = r.count ? `${Math.round(r.count / (r.ms / 1000)).toLocaleString('en-US')} /s` : '';
  return `     ${r.label.padEnd(36)} ${r.ms.toFixed(1).padStart(9)} ms  ${ops.padStart(14)}  ${rate.padStart(14)}`;
}).join('\n');

async function exercise(fs) {
  await fs.mkdir('/docs');
  await fs.mkdir('/a/b/c', { recursive: true });
  await fs.writeFile('/docs/hello.txt', 'hello, slate');
  eq(await fs.readFile('/docs/hello.txt', 'utf8'), 'hello, slate', 'read back');
  const st = await fs.stat('/docs/hello.txt');
  eq([st.kind, st.size, st.nlink], ['file', 12, 1], 'stat');
  assert(Math.abs(st.mtimeMs - Date.now()) < 60000, 'mtime is now');
  eq((await fs.readdir('/')).map((e) => e.name), ['a', 'docs'], 'readdir /');
  await rejects(fs.stat('/nope'), 'ENOENT', 'stat missing');
  await rejects(fs.mkdir('/docs'), 'EEXIST', 'mkdir existing');
  await rejects(fs.rmdir('/a'), 'ENOTEMPTY', 'rmdir non-empty');
  await rejects(fs.readFile('/docs'), 'EISDIR', 'read a directory');

  // a file larger than a chunk, through a handle, in uneven pieces
  const big = pattern(5 * 1024 * 1024 + 321, 7);
  const f = await fs.open('/a/big.bin', 'w+');
  for (let at = 0; at < big.length; at += 300000) await f.write(at, big.subarray(at, Math.min(big.length, at + 300000)));
  eq((await f.stat()).size, big.length, 'size before close');
  same(await f.read(4 * 1024 * 1024 - 5, 4096), big.subarray(4 * 1024 * 1024 - 5, 4 * 1024 * 1024 - 5 + 4096), 'read across chunks');
  await f.sync();
  await f.close();
  same(await fs.readFile('/a/big.bin'), big, 'big file');

  const log = await fs.open('/docs/log', 'a');
  for (let i = 0; i < 100; i++) await log.write(0, `line ${i}\n`);
  await log.close();
  eq((await fs.readFile('/docs/log', 'utf8')).split('\n').length, 101, 'appended lines');

  await fs.rename('/docs/hello.txt', '/a/b/c/moved.txt');
  await fs.symlink('/a/b/c/moved.txt', '/link');
  eq(await fs.readFile('/link', 'utf8'), 'hello, slate', 'through a symlink');
  eq(await fs.readlink('/link'), '/a/b/c/moved.txt', 'readlink');
  eq((await fs.lstat('/link')).kind, 'symlink', 'lstat');
  await fs.link('/a/b/c/moved.txt', '/hard');
  eq((await fs.stat('/hard')).nlink, 2, 'hard link count');
  await fs.truncate('/hard', 5);
  eq(await fs.readFile('/link', 'utf8'), 'hello', 'truncate through a link');
  eq((await fs.chmod('/hard', 0o600)).mode, 0o600, 'chmod');

  // many requests in one turn travel together
  await Promise.all(Array.from({ length: 300 }, (_, i) => fs.writeFile(`/a/b/f${i}`, `file ${i}`)));
  const listed = await fs.readdir('/a/b');
  eq(listed.length, 301, 'entries after a burst of creates');
  const texts = await Promise.all([3, 30, 299].map((i) => fs.readFile(`/a/b/f${i}`, 'utf8')));
  eq(texts, ['file 3', 'file 30', 'file 299'], 'burst read');
  await fs.rm('/a/b', { recursive: true });
  eq(await fs.exists('/a/b'), false, 'removed tree');
  eq(await fs.exists('/hard'), true, 'hard link survives its other name');
}

async function fresh(name, config = {}) {
  await SlateFS.destroy(name);
  return SlateFS.open({ backend: 'opfs', name, ...config });
}

async function bench(backend, run, config) {
  const fs = backend === 'opfs' ? await fresh('test/bench', config) : await SlateFS.open({ backend });
  try {
    const rows = await run(fs);
    const stats = await fs.stats();
    return table(rows) + `\n     wasm memory ${(stats.wasmMemory / 1048576).toFixed(0)} MiB, block cache ${(stats.cache.bytes / 1048576).toFixed(0)} MiB`;
  } finally {
    await fs.close();
  }
}

window.tests = {
  async memory() {
    const fs = await SlateFS.open({ backend: 'memory' });
    await exercise(fs);
    const stats = await fs.stats();
    await fs.close();
    return `     ${stats.fs.inodes} inodes, ${stats.fs.bytes} bytes, wasm memory ${(stats.wasmMemory / 1048576).toFixed(0)} MiB`;
  },

  async opfs() {
    const fs = await fresh('test/opfs');
    await exercise(fs);
    await fs.sync();
    const objects = await fs.listObjects();
    const stats = await fs.stats();
    assert(objects.some(([p]) => p.startsWith('db/manifest/')), 'manifest objects exist');
    assert(objects.some(([p]) => p.startsWith('db/wal/') || p.startsWith('db/compacted/')), 'data objects exist');
    await fs.close();
    const bytes = objects.reduce((n, o) => n + o[1], 0);
    return `     ${objects.length} objects, ${(bytes / 1048576).toFixed(1)} MiB in OPFS; L0 ${stats.lsm.l0.length} SSTs, ${stats.lsm.sortedRuns.length} sorted runs; store ${JSON.stringify(stats.store)}`;
  },

  async kv() {
    const fs = await fresh('test/kv');
    await Promise.all(Array.from({ length: 1000 }, (_, i) => fs.kvPut('x:' + String(i).padStart(4, '0'), 'v' + i)));
    eq(new TextDecoder().decode(await fs.kvGet('x:0042')), 'v42', 'kv get');
    eq(await fs.kvGet('x:nope'), undefined, 'kv get missing');
    const rows = await fs.kvScan('x:0990', 'x:0995', 100);
    eq(rows.map(([k, v]) => new TextDecoder().decode(k) + '=' + new TextDecoder().decode(v)), ['x:0990=v990', 'x:0991=v991', 'x:0992=v992', 'x:0993=v993', 'x:0994=v994'], 'kv scan');
    await fs.kvDelete('x:0991');
    eq((await fs.kvScan('x:0990', 'x:0995', 100)).length, 4, 'kv scan after delete');
    // the file system's own keys are in the same database
    const superblock = await fs.kvGet('s');
    eq(new TextDecoder().decode(superblock.subarray(0, 4)), 'SLFS', 'superblock magic');
    await fs.close();
  },

  async secondTabIsRefused() {
    const fs = await fresh('test/lock');
    await rejects(SlateFS.open({ backend: 'opfs', name: 'test/lock' }), 'EBUSY', 'second open');
    await fs.close();
    const again = await SlateFS.open({ backend: 'opfs', name: 'test/lock' });
    await again.close();
  },

  // Name search over the whole volume, answered from the in-memory index; and a
  // volume without the index behaves the same otherwise.
  async nameIndex() {
    const fs = await fresh('test/index');
    await fs.mkdir('/src/config', { recursive: true });
    await Promise.all(['/src/Main.rs', '/src/lib.rs', '/Cargo.toml', '/src/config/app.config.json'].map((p) => fs.writeFile(p, p)));
    const paths = async (pattern, on = fs) => (await on.search(pattern)).map((f) => f.path).sort();
    eq(await paths('config'), ['/src/config', '/src/config/app.config.json'], 'substring');
    eq(await paths('*.RS'), ['/src/Main.rs', '/src/lib.rs'], 'glob, either case');
    await fs.rename('/src', '/source');
    await fs.rm('/source/lib.rs');
    await fs.link('/Cargo.toml', '/source/Cargo.link');
    eq(await paths('*.rs'), ['/source/Main.rs'], 'after a rename and a delete');
    eq(await paths('cargo'), ['/Cargo.toml', '/source/Cargo.link'], 'both names of a file');
    await rejects(fs.stat('/src/Main.rs'), 'ENOENT', 'the old path');
    const stats = await fs.stats();
    eq(stats.fs.indexEntries, 6, 'entries in the index');
    await fs.close();
    // loaded again from the database at the next open
    const again = await SlateFS.open({ backend: 'opfs', name: 'test/index' });
    eq(await paths('*.rs', again), ['/source/Main.rs'], 'after reopening');
    eq((await again.readdir('/source')).map((e) => e.name), ['Cargo.link', 'Main.rs', 'config'], 'listing from the index');
    await again.close();
    const plain = await SlateFS.open({ backend: 'opfs', name: 'test/index', nameIndex: false });
    eq((await plain.readdir('/source')).map((e) => e.name), ['Cargo.link', 'Main.rs', 'config'], 'listing without the index');
    await rejects(plain.search('x'), 'EINVAL', 'search without the index');
    await plain.close();
    return `     index: ${stats.fs.indexEntries} entries, ${stats.fs.indexBytes} bytes`;
  },

  // Conditional puts must hold when two writes land in the same millisecond.
  async etagRace() {
    const r = await new Promise((resolve) => {
      const w = new Worker('./test-etag-worker.js', { type: 'module' });
      w.onmessage = (ev) => { resolve(ev.data); w.terminate(); };
      w.onerror = (ev) => { resolve({ ok: false, error: 'worker error: ' + ev.message }); w.terminate(); };
      w.postMessage(null);
    });
    if (!r.ok) throw new Error(r.error);
    return '     ' + r.report;
  },

  // The index is kept only up to nameIndexMax entries.
  async nameIndexCutoff() {
    const fs = await fresh('test/cutoff', { nameIndexMax: 20 });
    await fs.mkdir('/d');
    await Promise.all(Array.from({ length: 19 }, (_, i) => fs.writeFile(`/d/f${i}`, 'x')));
    eq([await fs.indexReady(), (await fs.search('f1*')).length], [true, 10], 'at the limit');
    await fs.writeFile('/d/one-more', 'y');
    eq(await fs.indexReady(), false, 'past the limit');
    await rejects(fs.search('f1*'), 'EINVAL', 'search past the limit');
    eq([(await fs.readdir('/d')).length, await fs.readFile('/d/f3', 'utf8'), await fs.exists('/d/nope')], [20, 'x', false], 'the volume without its index');
    eq((await fs.stats()).fs.indexOverLimit, true, 'stats say why');
    await fs.close();
    const big = await SlateFS.open({ backend: 'opfs', name: 'test/cutoff', nameIndexMax: 20 });
    eq(await big.indexReady(), false, 'a volume over the limit opens without the index');
    await big.rm('/d/one-more');
    await big.close();
    const small = await SlateFS.open({ backend: 'opfs', name: 'test/cutoff', nameIndexMax: 20 });
    eq([await small.indexReady(), (await small.search('f1*')).length], [true, 10], 'under the limit again');
    await small.close();
  },

  // Files of 1 MiB or more keep their data in plain OPFS files, not in SlateDB.
  async blobs() {
    const MiB = 1 << 20;
    const fs = await fresh('test/blobs');
    const blobFiles = async () => (await fs.listObjects()).filter(([p]) => p.startsWith('blobs/')).map((o) => o[1]).sort((a, b) => a - b);
    const big = pattern(3 * MiB + 5, 1);
    await fs.writeFile('/whole.bin', big);
    await fs.writeFile('/small.bin', pattern(MiB - 1, 2));
    eq([(await fs.stat('/whole.bin')).blob, (await fs.stat('/small.bin')).blob], [true, false], 'which files are blobs');
    // growing through a handle moves the file into a blob on the way
    const f = await fs.open('/grown.bin', 'w+');
    for (let at = 0; at < big.length; at += 200000) await f.write(at, big.subarray(at, Math.min(big.length, at + 200000)));
    eq((await f.stat()).blob, true, 'a grown file is a blob');
    same(await f.read(0, big.length + 10), big, 'grown file');
    // a write past the end leaves a hole of zeros; overwrite in the middle
    await f.write(big.length + 500000, 'tail');
    await f.write(MiB, pattern(4096, 9));
    const expect = new Uint8Array(big.length + 500004);
    expect.set(big); expect.set(new TextEncoder().encode('tail'), big.length + 500000); expect.set(pattern(4096, 9), MiB);
    same(await f.read(0, expect.length), expect, 'blob with a hole');
    await f.truncate(2 * MiB);
    await f.truncate(2 * MiB + 1000);
    const cut = expect.slice(0, 2 * MiB + 1000);
    cut.fill(0, 2 * MiB);
    same(await f.read(0, 4 * MiB), cut, 'blob after truncates');
    await f.sync();
    await f.close();
    eq(await blobFiles(), [2 * MiB + 1000, 3 * MiB + 5], 'blob files in OPFS');
    const stats = await fs.stats();
    eq(stats.fs.bytes, 2 * MiB + 1000 + 3 * MiB + 5 + MiB - 1, 'bytes accounted');
    await fs.close();

    const again = await SlateFS.open({ backend: 'opfs', name: 'test/blobs' });
    same(await again.readFile('/whole.bin'), big, 'blob file after reopen');
    same(await again.readFile('/grown.bin'), cut, 'grown blob after reopen');
    // replaced by something small, it goes back into the database
    await again.writeFile('/whole.bin', 'now small');
    eq((await again.stat('/whole.bin')).blob, false, 'emptied blob file');
    eq(await again.readFile('/whole.bin', 'utf8'), 'now small', 'content after shrinking');
    await again.rm('/grown.bin');
    const left = (await again.listObjects()).filter(([p]) => p.startsWith('blobs/'));
    eq(left, [], 'no blob file is left');
    await again.close();
    return `     1 MiB threshold; blob files held ${((5 * MiB + 1005) / MiB).toFixed(1)} MiB outside the database`;
  },

  async persistWrite() {
    const fs = await fresh('test/persist');
    await fs.mkdir('/keep/deep', { recursive: true });
    await fs.writeFile('/keep/small.txt', 'still here');
    await fs.writeFile('/keep/deep/big.bin', pattern(3 * 1024 * 1024 + 17, 3));
    await fs.sync();
    await fs.close();
  },

  async persistRead() {
    const fs = await SlateFS.open({ backend: 'opfs', name: 'test/persist' });
    eq(await fs.readFile('/keep/small.txt', 'utf8'), 'still here', 'small file after reload');
    same(await fs.readFile('/keep/deep/big.bin'), pattern(3 * 1024 * 1024 + 17, 3), 'big file after reload');
    eq((await fs.readdir('/keep')).map((e) => e.name), ['deep', 'small.txt'], 'tree after reload');
    await fs.close();
  },

  // A tab that dies without closing: what was written a moment before survives.
  async killedWorker() {
    const fs = await fresh('test/killed');
    await fs.mkdir('/d');
    await Promise.all(Array.from({ length: 200 }, (_, i) => fs.writeFile(`/d/f${i}`, pattern(2000, i))));
    const f = await fs.open('/d/open.bin', 'w');
    await f.write(0, pattern(700000, 9));
    const g = await fs.open('/d/open-blob.bin', 'w');
    for (let at = 0; at < 3000000; at += 500000) await g.write(at, pattern(3000000, 8).subarray(at, at + 500000));
    await new Promise((r) => setTimeout(r, 900)); // WAL flush interval and a housekeeping tick
    fs.ch.worker.terminate();
    const again = await SlateFS.open({ backend: 'opfs', name: 'test/killed' });
    eq((await again.readdir('/d')).length, 202, 'entries after a kill');
    same(await again.readFile('/d/open-blob.bin'), pattern(3000000, 8), 'blob file that was open at the kill');
    same(await again.readFile('/d/f150'), pattern(2000, 150), 'small file after a kill');
    same(await again.readFile('/d/open.bin'), pattern(700000, 9), 'file that was open at the kill');
    await again.close();
  },

  // Small memtables and an eager collector: SSTs get flushed, compacted into
  // sorted runs and the files they replace deleted, all inside the worker.
  async compactionAndGc() {
    const fs = await fresh('test/compact', { l0SstBytes: 1 << 20, gcIntervalSecs: 1, gcMinAgeSecs: 2, compactorCheckpointSecs: 2 });
    const files = 24;
    for (let i = 0; i < files; i++) await fs.writeFile(`/f${i}`, pattern(700000, i));
    const f = await fs.open('/f3', 'r+');
    for (let i = 0; i < 300; i++) await f.write((i * 2311) % 690000, pattern(500, i)); // patches
    await f.close();
    await fs.sync();
    const until = async (what, cond) => {
      for (let i = 0; i < 150; i++) {
        const stats = await fs.stats();
        const objects = await fs.listObjects();
        if (cond(stats, objects)) return [stats, objects];
        await new Promise((r) => setTimeout(r, 200));
      }
      const objects = await fs.listObjects(), stats = await fs.stats();
      const groups = {};
      for (const [p, n] of objects) { const k = p.split('/')[1]; groups[k] = groups[k] || [0, 0]; groups[k][0]++; groups[k][1] += n; }
      const gc = Object.fromEntries(Object.entries(stats.metrics).filter(([k]) => /gc|garbage|checkpoint/i.test(k)));
      throw new Error(`timed out waiting for ${what}: ${JSON.stringify(groups)} lsm ${JSON.stringify(stats.lsm)} ${JSON.stringify(gc)} store ${JSON.stringify(stats.store)}`);
    };
    const [stats, peak] = await until('a sorted run', (s) => s.lsm.sortedRuns.length > 0 && s.lsm.l0.length < 4);
    const live = (objects) => objects.filter(([p]) => p.startsWith('db/compacted/') || p.startsWith('db/wal/'));
    const [, after] = await until('garbage collection', (s, objects) => s.metrics['slatedb.gc.deleted_count{resource=compacted}'] > 0 && live(objects).reduce((n, o) => n + o[1], 0) < 1.3 * files * 700000);
    const expect = pattern(700000, 3);
    for (let i = 0; i < 300; i++) expect.set(pattern(500, i), (i * 2311) % 690000);
    same(await fs.readFile('/f3'), expect, 'patched file after compaction');
    for (const i of [0, 11, 23]) same(await fs.readFile(`/f${i}`), pattern(700000, i), `file ${i} after compaction`);
    await fs.close();
    const mib = (objects) => (objects.reduce((n, o) => n + o[1], 0) / 1048576).toFixed(1);
    return `     ${stats.lsm.sortedRuns.length} sorted run(s), L0 ${stats.lsm.l0.length}; object store ${peak.length} objects / ${mib(peak)} MiB, then ${after.length} / ${mib(after)} MiB after collection`;
  },

  // An open volume that nobody uses should cost next to nothing.
  async idle() {
    const fs = await fresh('test/idle');
    await fs.writeFile('/f', 'x');
    await fs.sync();
    await new Promise((r) => setTimeout(r, 1500));
    const before = (await fs.stats()).store;
    await new Promise((r) => setTimeout(r, 4000));
    const after = (await fs.stats()).store;
    await fs.close();
    const per = (k) => ((after[k] - before[k]) / 4).toFixed(1);
    assert(after.writes - before.writes <= 4, `idle writes: ${after.writes - before.writes} in 4 s`);
    return `     per second while idle: ${per('reads')} reads, ${per('writes')} writes, ${per('lists')} listings, ${per('opens')} opens`;
  },

  // 100,000 files, more than the caches hold: the same volume opened with and
  // without the name index.
  async benchTree() {
    const files = 100000, dirs = 1000;
    const build = await fresh('test/tree');
    const built = await build.bench('tree-build', { files, dirs });
    await build.close();
    const out = [table(built)];
    // the build's close stored a snapshot of the index; each run below closes cleanly too
    for (const [label, config] of [['from the snapshot', {}], ['by a scan', { indexSnapshot: false }], ['off', { nameIndex: false }]]) {
      const t0 = performance.now();
      const fs = await SlateFS.open({ backend: 'opfs', name: 'test/tree', ...config });
      const openMs = performance.now() - t0;
      const has = await fs.indexReady();
      const readyMs = performance.now() - t0;
      const before = await fs.stats();
      const rows = await fs.bench('tree-read', { files, dirs });
      const after = await fs.stats();
      await fs.rm('/.bench-tree/new', { recursive: true });
      const t1 = performance.now();
      await fs.close();
      const closeMs = performance.now() - t1;
      out.push(`     --- name index ${label}: open ${openMs.toFixed(0)} ms` +
        (has ? `, index ready after ${readyMs.toFixed(0)} ms (load ${before.fs.indexLoadMs} ms, ${before.fs.indexFromSnapshot ? 'snapshot' : 'scan'}; ${before.fs.indexEntries} entries, ${(before.fs.indexBytes / 1048576).toFixed(1)} MiB)` : '') +
        `, close ${closeMs.toFixed(0)} ms, wasm memory ${(after.wasmMemory / 1048576).toFixed(0)} MiB at the end`, table(rows));
    }
    return out.join('\n');
  },
  async benchSmallFilesNoIndex() {
    return bench('opfs', async (fs) => [
      ...await fs.bench('small', { files: 5000, size: 1024 }),
      ...await fs.bench('small', { files: 2000, size: 16384 }),
    ], { nameIndex: false });
  },
  async benchKv() {
    return bench('opfs', (fs) => fs.bench('kv', { n: 50000 }));
  },
  async benchSmallFiles() {
    return bench('opfs', async (fs) => [
      ...await fs.bench('small', { files: 5000, size: 1024 }),
      ...await fs.bench('small', { files: 2000, size: 16384 }),
    ]);
  },
  async benchSmallFilesOpfs() {
    return bench('memory', async (fs) => [
      ...await fs.bench('opfs-small', { files: 500, size: 1024 }),
      ...await fs.bench('opfs-small', { files: 500, size: 16384 }),
    ]);
  },
  async benchLargeFile() {
    return bench('opfs', (fs) => fs.bench('large', { mb: 64, io: 2000 }));
  },
  async benchLargeFileInDatabase() {
    return bench('opfs', (fs) => fs.bench('large', { mb: 64, io: 2000 }), { blobMin: 0 });
  },
  // Where should the threshold be? The same files as blobs and as chunks.
  async benchThreshold() {
    const out = [];
    for (const [size, files] of [[65536, 400], [262144, 200], [1 << 20, 100], [4 << 20, 40]]) {
      for (const [label, blobMin] of [['blobs ', 1], ['chunks', 0]]) {
        const fs = await fresh('test/bench', { blobMin });
        const rows = await fs.bench('small', { files, size, dirs: 4 });
        await fs.close();
        const rate = (i) => `${(rows[i].bytes / 1048576 / (rows[i].ms / 1000)).toFixed(0)} MiB/s (${Math.round(rows[i].count / (rows[i].ms / 1000))} /s)`;
        out.push(`     ${String(size / 1024).padStart(5)} KiB files as ${label}: create+sync ${((rows[0].bytes / 1048576) / ((rows[0].ms + rows[1].ms) / 1000)).toFixed(0).padStart(5)} MiB/s   read ${rate(3).padStart(22)}   delete ${Math.round(rows[5].count / (rows[5].ms / 1000)).toString().padStart(6)} /s`);
      }
    }
    return out.join('\n');
  },
  async benchLargeFile16k() {
    return bench('opfs', (fs) => fs.bench('large', { mb: 64, io: 2000 }), { chunkSize: 16384, blobMin: 0 });
  },
  async benchLargeFile32k() {
    return bench('opfs', (fs) => fs.bench('large', { mb: 64, io: 2000 }), { chunkSize: 32768, blobMin: 0 });
  },
  async benchLargeFile256k() {
    return bench('opfs', (fs) => fs.bench('large', { mb: 64, io: 2000 }), { chunkSize: 262144, blobMin: 0 });
  },
  async benchLargeFileOpfs() {
    return bench('memory', (fs) => fs.bench('opfs-large', { mb: 64, io: 2000 }));
  },
};
window.ready = true;
