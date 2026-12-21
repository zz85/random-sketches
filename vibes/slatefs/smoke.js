// Headless browser test: node smoke.js [--bench]
// Serves this directory, opens test.html in Chromium over CDP and runs the
// checks in test-page.js against a real OPFS.
import { launch, waitFor, sleep } from './cdp.js';
import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import os from 'os';

const here = path.dirname(fileURLToPath(import.meta.url));
const port = 8931;
const bench = process.argv.includes('--bench');
const shots = process.env.SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'slatefs-shots-'));
const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: here, stdio: 'ignore' });
await sleep(700);
const browser = await launch({ port: 9377 });
let failed = false;
try {
  await browser.send('Page.navigate', { url: `http://127.0.0.1:${port}/test.html` });
  await waitFor(() => browser.evaluate('window.ready === true'), 15000);
  const run = async (name, arg, timeout = 180000) => {
    const started = Date.now();
    const result = await Promise.race([
      browser.evaluate(`window.tests[${JSON.stringify(name)}](${JSON.stringify(arg ?? null)}).then((v) => ({ ok: true, v }), (e) => ({ ok: false, e: String(e && e.stack || e) }))`),
      sleep(timeout).then(() => ({ ok: false, e: 'timed out' })),
    ]);
    const ms = Date.now() - started;
    if (result.ok) console.log(`ok   ${name} (${ms} ms)${result.v ? '\n' + result.v : ''}`);
    else { failed = true; console.log(`FAIL ${name} (${ms} ms)\n${result.e}`); }
    return result.ok;
  };
  const names = await browser.evaluate('Object.keys(window.tests)');
  for (const name of names) {
    if (name.startsWith('bench') && !bench) continue;
    await run(name);
    if (name === 'persistWrite') {
      // a real reload between writing and reading back
      await browser.send('Page.reload', {});
      await sleep(300);
      await waitFor(() => browser.evaluate('window.ready === true'), 15000);
    }
  }
  // ---- the app itself
  const shot = async (name) => {
    const { result } = await browser.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(shots, name + '.png'), Buffer.from(result.data, 'base64'));
  };
  const ui = async (name, expr, timeout = 30000) => {
    try {
      await waitFor(() => browser.evaluate(expr), timeout);
      console.log(`ok   ui: ${name}`);
    } catch (e) {
      failed = true;
      console.log(`FAIL ui: ${name}\n     ${await browser.evaluate("document.getElementById('status').textContent").catch(() => '')}`);
    }
  };
  const click = (sel) => browser.evaluate(`document.querySelector(${JSON.stringify(sel)}).click()`);
  const type = (line) => browser.evaluate(`(() => { const i = document.getElementById('termIn'); i.value = ${JSON.stringify(line)}; document.getElementById('termForm').requestSubmit(); })()`);
  await browser.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html` });
  await ui('opens the OPFS volume', "window.slatefs && window.slatefs.opens === 1 && window.slatefs.fs.backend === 'opfs' && document.getElementById('status').textContent.includes('Stored')");
  await browser.evaluate("window.confirm = () => true");
  await click('#resetBtn');
  await ui('reset gives an empty volume', "window.slatefs.opens === 2 && !document.getElementById('empty').hidden");
  await click('#sample');
  await ui('sample data shows up', "document.querySelectorAll('#entries tbody tr').length === 1 && document.getElementById('status').textContent.includes('Sample tree')");
  await browser.evaluate("document.querySelector('#entries td.name').click()");
  await ui('folder opens', "document.querySelectorAll('#entries tbody tr').length === 5");
  await browser.evaluate("[...document.querySelectorAll('#entries td.name')].find((td) => td.textContent.includes('README.md')).click()");
  await ui('a text file opens in the editor', "document.querySelector('#view textarea')?.value.startsWith('# SlateFS sample')");
  await browser.evaluate("(() => { const a = document.querySelector('#view textarea'); a.value += 'edited\\n'; a.dispatchEvent(new Event('input')); document.querySelector('#view button').click(); })()");
  await ui('an edit is saved', "document.getElementById('status').textContent.includes('Saved README.md')");
  await shot('files');
  await click('[data-tab=shell]');
  await type('cd sample'); await type('ls -l'); await type('cat README.md'); await type('echo hello > new.txt'); await type('cp -r notes notes2'); await type('du'); await type('tree data'); await type('nope');
  await ui('the shell runs commands', "(() => { const t = document.getElementById('termOut').textContent; return t.includes('edited') && t.includes('notes2/') === false && /MiB in 8\\d files/.test(t) && t.includes('random-8MiB.bin') && t.includes('unknown command'); })()");
  await type('ls');
  await ui('the shell sees its own writes', "document.getElementById('termOut').textContent.includes('new.txt') && document.getElementById('termOut').textContent.includes('notes2/')");
  await type('locate NUMBERS'); await type('locate *.svg');
  await ui('locate finds names anywhere in the volume', "(() => { const t = document.getElementById('termOut').textContent; return t.includes('/sample/data/numbers.csv') && t.includes('/sample/images/slates.svg') && /1 found in/.test(t); })()");
  await shot('shell');
  await click('[data-tab=db]');
  await ui('the key browser decodes inodes', "[...document.querySelectorAll('#keys tbody tr')].some((tr) => tr.textContent.includes('inode 1') && tr.textContent.includes('dir'))");
  await browser.evaluate("[...document.querySelectorAll('#prefixes button')].find((b) => b.textContent.includes('chunks')).click()");
  await ui('and chunks', "[...document.querySelectorAll('#keys tbody tr')].some((tr) => /inode \\d+ chunk 0/.test(tr.textContent) && tr.textContent.includes('65536 bytes'))");
  await ui('the object store is listed', "/\\d+ objects/.test(document.getElementById('objNote').textContent) && document.getElementById('objects').textContent.includes('wal/')");
  await shot('database');
  await click('[data-tab=bench]');
  await browser.evaluate("document.getElementById('benchFiles').value = '1000'");
  await click('[data-bench=small]');
  await ui('the small-file benchmark runs against plain OPFS', "document.getElementById('status').textContent === 'Benchmark done' && /faster|slower/.test(document.getElementById('benchOut').textContent)", 120000);
  await shot('bench');
  await browser.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true });
  await click('[data-tab=files]');
  await sleep(300);
  await shot('phone');
  await browser.send('Emulation.clearDeviceMetricsOverride', {});
  // reload: the volume is still there
  await browser.send('Page.reload', {});
  await sleep(300);
  await ui('everything is still there after a reload', "window.slatefs && window.slatefs.opens === 1 && document.querySelectorAll('#entries tbody tr').length === 1");

  for (const e of browser.events) {
    if (e.method === 'Runtime.exceptionThrown') { failed = true; console.log('page exception:', JSON.stringify(e.params.exceptionDetails).slice(0, 500)); }
  }
} finally {
  browser.kill();
  server.kill();
}
process.exit(failed ? 1 : 0);
