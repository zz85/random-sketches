// Headless end-to-end check over CDP (zero deps):
//   node smoke.js [part]     part: learn | games | scenes, or all three side by side (CHROME=/path/to/chrome to override). Writes smoke_*.png.
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { launch, sleep, waitFor } from './cdp.js';

const DIR = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.dirname(DIR);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.css': 'text/css', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
let failed = 0;
async function run(part, body) {
  const check = (name, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${part}: ${name}${extra !== '' ? '  ' + extra : ''}`); if (!ok) failed++; };
  let offline = false;
  const server = http.createServer((req, res) => {
    let u; try { u = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { u = '/\0'; }
    const f = path.join(ROOT, u.endsWith('/') ? u + 'index.html' : u);
    if (offline || u.includes('\0') || !f.startsWith(ROOT + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(offline ? 503 : 404); res.end(); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const b = await launch({ port: 9390 + ['learn', 'games', 'scenes'].indexOf(part), width: 390, height: 844 }), ev = b.evaluate, url = `http://127.0.0.1:${server.address().port}/orale/`;
  await b.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  const errors = () => b.events.splice(0).flatMap((e) => e.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(e.params.type) ? [e.params.args.map((a) => a.value || a.description).join(' ')] : e.method === 'Runtime.exceptionThrown' ? [e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text] : []);
  const t = { ev, check, sleep, b, url, offline: (v) => { offline = v; },
    shot: async (n) => { await sleep(350); const r = await b.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(DIR, `smoke_${n}.png`), Buffer.from(r.result.data, 'base64')); },
    tap: (s) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(s)}); if(!e||e.disabled||e.closest('[inert]')) return false; e.click(); return true})()`),
    text: (s) => ev(`document.querySelector(${JSON.stringify(s)})?.textContent||''`), data: () => ev('({...document.querySelector(".stage")?.dataset})'), store: () => ev('JSON.parse(localStorage["orale-v1"]||"{}")'),
    go: async () => { await b.send('Page.navigate', { url }); await waitFor(() => ev('!!document.querySelector("#view > *") && document.fonts.ready.then(()=>true)'), 10000); },
    fits: async (n) => { check(`${n}: no stray undefined or false`, !(await ev('/undefined|false|NaN|\\[object/.test(document.body.innerText)'))); check(`${n} fits the width`, await ev('[document.documentElement,...document.querySelectorAll(".stage,.sheet")].every(e=>e.scrollWidth<=e.clientWidth+1)')); } };
  try { await t.go(); await body(t); const e = errors().filter((x) => !/503/.test(x)); check('no errors in the console', !e.length, e.slice(0, 4).join(' | ')); }
  catch (e) { failed++; console.log('FAIL', part, e.stack); await t.shot('crash').catch(() => {}); console.log(errors().slice(0, 5)); }
  finally { b.kill(); server.close(); server.closeAllConnections(); }
}

// play a session through; wrong(kind) says when to answer wrongly
async function playSession(t, { wrong = () => false, seen = new Set() } = {}) {
  for (let i = 0; i < 90; i++) {
    const { kind, id } = await t.data(); if (kind === 'done') { await t.fits('session end'); return true; } if (kind === 'tip') { await t.shot('tip'); await t.tap('#continue'); continue; }
    const es = id.slice(2), bad = wrong(kind), first = !seen.has(kind); seen.add(kind); if (first) { await t.shot('ex_' + kind); await t.fits(kind); }
    if (kind === 'meet') { await t.tap('#continue'); continue; }
    if (['listen', 'read', 'recall'].includes(kind)) await t.ev(`import('./core.js').then(({ITEMS})=>{const it=ITEMS.get(${JSON.stringify(id)}), want=${kind === 'recall'}?it.es:it.en; [...document.querySelectorAll('.opt')].find(b=>(b.lastChild.textContent===want)!==${bad}).click()})`);
    else if (kind === 'arrange') { for (const w of bad ? es.split(' ').reverse() : es.split(' ')) await t.ev(`[...document.querySelectorAll('.bank .word')].find(b=>!b.disabled&&b.textContent===${JSON.stringify(w)}).click()`); await t.tap('#check'); }
    else if (kind === 'say') { await t.tap('#reveal'); if (first) await t.shot('say_shown'); await t.tap(bad ? '#no' : '#yes'); }
    else { await t.ev(`document.querySelector('input.type').value=${JSON.stringify(bad ? 'zzz' : es)}`); await t.tap('#check'); }
    const cls = await t.ev('document.querySelector(".foot").className'); if (cls !== (bad ? 'foot bad' : 'foot good')) { t.check(`${kind} judged`, false, `${id} ${cls}`); return false; }
    if (bad) await t.shot('wrong'); await t.tap('#continue');
  }
  return false;
}
const PARTS = {
  async learn(t) {
    const { check, tap, ev } = t, seen = new Set(); await t.shot('home'); await t.fits('home');
    await tap('#start'); let once = true; check('first session played, one answer wrong', await playSession(t, { seen, wrong: (k) => k === 'listen' && once && !(once = false) })); await t.shot('done'); await tap('#done');
    let s = await t.store(); check('eight met; one at the bottom, the rest up a step', Object.keys(s.cards).length === 8 && Object.values(s.cards).filter((c) => c.level === 1).length === 7);
    await tap('[data-unit=comida]'); await t.fits('unit sheet'); await t.shot('unit'); await tap('#learn'); await tap('#continue'); await tap('#known'); await playSession(t, { seen }); await tap('#done');
    s = await t.store(); check('“I know this already” skips ahead', s.cards['w:el agua']?.level === 3);
    await ev(`(async()=>{const [{S},c]=await Promise.all([import('./app.js'),import('./core.js')]); for(const i of c.UNITS[2].items) S.cards[i.id]=c.knownCard(Date.now())})()`);   // longer phrases, so there is something to arrange
    let before = 0; for (const level of [1, 2, 3]) { await ev(`(async()=>{const {S,save}=await import('./app.js'); for(const c of Object.values(S.cards)){c.level=${level};c.due=0} save()})()`); await tap('[data-tab=home]'); before = Object.keys((await t.store()).cards).length; await tap('#start'); check(`reviews at step ${level}`, await playSession(t, { seen })); await tap('#done'); }
    check('all exercise kinds seen', ['meet', 'listen', 'recall', 'arrange', 'say', 'type'].every((k) => seen.has(k)), [...seen].join(' '));
    check('a perfect round clears the 20 it asked', Math.max(0, before - 20) === (await ev('import("./core.js").then(async c=>c.dueItems((await import("./app.js")).S.cards,Date.now()).length)')));
    await tap('[data-tab=words]'); await ev('(()=>{const q=document.querySelector("input[type=search]");q.value="telefono movil";q.value="lentes";q.dispatchEvent(new Event("input"))})()'); check('search finds lentes', (await ev('document.querySelectorAll(".list button").length')) === 1); await tap('.list button'); await t.shot('word'); await tap('.close');
    await t.b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] }); await tap('[data-tab=home]'); await t.shot('dark');
    check('a recording plays to its end', await ev('import("./audio.js").then(a=>a.play("Muchas gracias"))')); check('and slowly', await ev('import("./audio.js").then(a=>a.play("Muchas gracias",{slow:true}))'));
    await ev('navigator.serviceWorker.ready.then(()=>true)'); await waitFor(() => ev('caches.open("orale-v1").then(c=>c.keys()).then(k=>k.length>=16)'), 15000);
    t.offline(true); await t.go(); check('offline: reloads and speaks', await ev('import("./audio.js").then(a=>a.play("Nos vemos"))'));
  },
  async games(t) {
    const { check, tap, ev, sleep } = t; await tap('[data-tab=games]'); await t.shot('games'); await t.fits('games');
    await tap('#g-loteria'); let last = '';
    for (let i = 0; i < 28 && (await t.data()).kind !== 'done'; i++) {
      await waitFor(async () => { const d = await t.data(); return d.kind === 'done' || (await ev('!document.querySelector("#none").disabled')); }, 6000); const { call, kind } = await t.data(); if (kind === 'done') break;
      if (!(await tap(`.card[data-id=${JSON.stringify(call)}]`))) await tap('#none'); if (i === 5) { await t.shot('loteria'); await t.fits('lotería'); } last = call;
    }
    await waitFor(async () => (await t.data()).kind === 'done', 6000); check('lotería: played to an end', /¡Lotería!|Lupe|No line/.test(await t.text('.shout')), await t.text('.shout')); await t.shot('loteria_end'); await tap('#done');
    await tap('#g-stand'); await t.fits('first customer');
    for (let i = 0; i < 8; i++) {
      const o = JSON.parse((await t.data()).order), pick = (g, v) => tap(`[data-v="${g}:${v}"]`); await pick('How many', i === 1 ? (o.n % 6) + 1 : o.n); await pick('Meat', o.meat); for (const x of o.tops) await pick('On top', x); if (o.drink >= 0) await pick('Drink', o.drink); if (o.togo) await pick('Bag', 1);
      if (i === 7) { await t.shot('stand'); await t.fits('taco stand'); } await tap('#give'); if (i !== 1) { const right = await ev(`import('./core.js').then(c=>[...document.querySelectorAll('.opt')].find(b=>b.lastChild.textContent==='Son '+c.pesos(${o.total})).click())`); if (i === 7) await t.shot('price'); }
      if (!(await tap('#continue'))) check('stand: continue', false, i);
    }
    check('stand: seven right, one wrong = $70', (await t.store()).best.stand === 70, (await t.store()).best.stand); await tap('#done');
    await tap('#g-machine'); await t.shot('machine'); await t.fits('machine'); for (let i = 0; i < 6; i++) { const { a, b } = await t.data(); await tap(`[data-k=a${a}]`); await tap(`[data-k=b${b}]`); if (i === 3) await t.shot('machine_right'); await tap('#continue'); } check('machine: six right', (await t.text('.count')) === '6');
    { const { a, b } = await t.data(); await tap(`[data-k=a${a}]`); await tap(`[data-k=b${b}]`); await sleep(200); await waitFor(async () => (await ev('!document.querySelector("#continue")')), 8000); check('machine: goes on by itself after a right one', true); } await tap('.full header .icon');
    await tap('#g-prices'); await tap('.opt:nth-child(3)'); for (let i = 0; i < 10; i++) { for (const d of (await t.data()).n) await tap(`[data-k="${d}"]`); if (i === 2) await t.shot('prices'); await tap('[data-k=OK]'); await tap('#continue'); } check('prices: ten of ten', /10 of 10/.test(await t.text('.stage'))); await tap('#done'); await t.shot('games_after');
  },
  async scenes(t) {
    const { check, tap, ev } = t; await tap('[data-tab=games]'); await tap('#s-taxi'); await tap('#choices'); const turns = await ev('import("./core.js").then(c=>c.SCENES[0].turns.map(x=>[x[3][0],x[4][0]]))');
    const click = (s) => ev(`[...document.querySelectorAll('.opt')].find(b=>b.lastChild.textContent===${JSON.stringify(s)})?.click()`);
    for (let i = 0; i < 5; i++) { await waitFor(() => ev('document.querySelectorAll(".opt").length===3'), 15000); if (i === 2) { await click(turns[i][1]); await t.shot('scene_wrong'); await t.fits('scene'); } await click(turns[i][0]); await waitFor(async () => (await ev('document.querySelectorAll(".opt").length')) === 0 || i === 4, 3000); }
    await waitFor(async () => t.tap('#again'), 15000); check('scene with choices recorded', (await t.store()).best['s-taxi'] === 1);
    await tap('#memory'); for (let i = 0; i < 5; i++) { await waitFor(() => tap('#reveal'), 15000); if (i === 1) await t.shot('scene_memory'); await tap('#yes'); } await waitFor(() => ev('!!document.querySelector("#done")'), 15000); await t.shot('scene_done'); check('scene from memory recorded', (await t.store()).best['s-taxi'] === 2); await tap('#done'); await t.fits('after a scene'); check('scene card says so', /From memory/.test(await t.text('#s-taxi')));
  },
};
const parts = process.argv[2] ? [process.argv[2]] : Object.keys(PARTS);
await Promise.all(parts.map((p) => run(p, PARTS[p])));
console.log(failed ? `${failed} failed` : 'all ok'); setTimeout(() => process.exit(failed ? 1 : 0), 500);
