// Headless end-to-end check over CDP (zero deps):
//   node smoke.js [lessons|pad|games|scenes]   (all four side by side, about a minute; CHROME=/path/to/chrome to override). Writes smoke_*.png.
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';
import { launch, sleep, waitFor } from './cdp.js';

const PART = process.argv[2], PARTS = ['lessons', 'pad', 'games', 'scenes'];
if (!PART) {
  const codes = await Promise.all(PARTS.map((p) => new Promise((r) => spawn(process.execPath, [fileURLToPath(import.meta.url), p], { stdio: 'inherit' }).on('exit', r))));
  process.exit(codes.some(Boolean) ? 1 : 0);
}

const DIR = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.dirname(DIR), PORT = 8833 + PARTS.indexOf(PART);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.css': 'text/css', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const VERSION = fs.readFileSync(path.join(DIR, 'sw.js'), 'utf8').match(/VERSION = '(.*?)'/)[1];
let offline = false;
const server = http.createServer((req, res) => {
  let u; try { u = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { u = '/\0'; }
  const f = path.join(ROOT, u.endsWith('/') ? u + 'index.html' : u);
  if (offline || u.includes('\0') || !f.startsWith(ROOT + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(offline ? 503 : 404); res.end(); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${extra ? '  ' + extra : ''}`); if (!ok) failed++; };

(async () => {
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const b = await launch({ port: 9385 + PARTS.indexOf(PART), width: 390, height: 844, args: ['--autoplay-policy=no-user-gesture-required'] });
  const errors = [], collect = () => { for (const e of b.events.splice(0)) {
    if (e.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(e.params.type)) errors.push(e.params.args.map((a) => a.value || a.description).join(' '));
    if (e.method === 'Runtime.exceptionThrown') errors.push(e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text); } };
  const ev = b.evaluate, url = `http://127.0.0.1:${PORT}/supra/`;
  const shot = async (n) => { await sleep(250); const r = await b.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(DIR, `smoke_${n}.png`), Buffer.from(r.result.data, 'base64')); };
  const tap = (s) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(s)}); if(!e||e.disabled) return false; e.click(); return true})()`);
  const mouse = (type, x, y) => b.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
  const stroke = async (pts) => { await mouse('mousePressed', ...pts[0]); for (const p of pts.slice(1)) await mouse('mouseMoved', ...p); await mouse('mouseReleased', ...pts.at(-1)); };
  const go = async (u = url) => { await b.send('Page.navigate', { url: u }); await waitFor(() => ev('!!document.querySelector("#view > *") && document.fonts.ready.then(()=>true)'), 10000); };
  // pen strokes for the letter on the pad: along the middle of its body, and one per dot or slanted bar
  const penFor = () => ev(`(async()=>{
    const {parts}=await import('./write.js'); const c=document.querySelector('.pad'), r=c.getBoundingClientRect(), k=c.width/r.width, d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    const g=getComputedStyle(c).getPropertyValue('--guide').trim(), rgb=[1,3,5].map(i=>parseInt(g.slice(i,i+2),16)), W=c.width, H=c.height, m=new Uint8Array(W*H);
    for(let i=0;i<m.length;i++) m[i]=d[i*4+3]>200&&Math.abs(d[i*4]-rgb[0])+Math.abs(d[i*4+1]-rgb[1])+Math.abs(d[i*4+2]-rgb[2])<12?1:0;
    const at=(x,y)=>[r.left+x/k,r.top+y/k];
    const dots=parts(m,W,H,400).slice(1).map(px=>{ const o=px.map(p=>[p%W,p/W|0]).sort((a,b)=>b[0]-a[0]), n=o.length/12|0, mid=(v)=>at(v.reduce((s,q)=>s+q[0],0)/v.length,v.reduce((s,q)=>s+q[1],0)/v.length); return o[0][0]-o.at(-1)[0]>px.length**.5*1.6?[mid(o.slice(0,n)),mid(o),mid(o.slice(-n))]:[mid(o)]; }), body=parts(m,W,H,400)[0]; m.fill(0); for(const p of body) m[p]=1;
    // thin the body to its centreline (Zhang-Suen) on a coarse grid, then walk it without lifting the pen
    const q=6, w=Math.ceil(W/q), h=Math.ceil(H/q), t=new Uint8Array(w*h); for(let y=0;y<h;y++) for(let x=0;x<w;x++) t[y*w+x]=m[Math.min(H-1,y*q+3)*W+Math.min(W-1,x*q+3)];
    const nb=(p)=>[p-w,p-w+1,p+1,p+w+1,p+w,p+w-1,p-1,p-w-1];
    for(let go=true;go;){ go=false; for(const odd of [0,1]){ const kill=[]; for(let p=w;p<w*(h-1);p++){ if(!t[p]) continue; const n=nb(p).map(i=>t[i]), sum=n.reduce((a,b)=>a+b), turns=n.filter((v,i)=>!v&&n[(i+1)%8]).length;
      if(sum>1&&sum<7&&turns===1&&(odd?!(n[0]&&n[2]&&n[6])&&!(n[0]&&n[4]&&n[6]):!(n[0]&&n[2]&&n[4])&&!(n[2]&&n[4]&&n[6]))) kill.push(p); } for(const p of kill){t[p]=0;go=true;} } }
    return parts(t,w,h,1).slice(0,1).map((px)=>{ const pt=(p)=>at((p%w)*q+3,(p/w|0)*q+3), left=new Set(px), out=[]; const walk=(p)=>{ left.delete(p); out.push(pt(p)); for(const n of nb(p)) if(left.has(n)){ walk(n); out.push(pt(p)); } }; walk(px.reduce((a,b)=>b%w>a%w?b:a)); return out; }).concat(dots);
  })()`);
  try {
    await b.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: false });
    await go();
    if (PART === 'lessons') {
    await shot('home');
    check('home: a jar for every unit', await ev('import("./core.js").then(m=>document.querySelectorAll(".tile").length===m.UNITS.length)'));
    check('home: no sideways scroll', await ev('document.documentElement.scrollWidth<=innerWidth'));
    check('audio: a word plays to the end', await ev('import("./audio.js").then(a=>a.play("გამარჯობა"))'));
    check('audio: a joined number plays to the end', await ev('Promise.all([import("./audio.js"),import("./core.js")]).then(([a,c])=>a.play(c.sayNumber(45555).clips))'));
    check('audio: every recording decodes and has sound', await ev(`(async()=>{const i=await (await fetch('audio.json')).json(), p=await (await fetch('audio.bin')).arrayBuffer(), c=new OfflineAudioContext(1,1,22050); const bad=[];
      await Promise.all(Object.entries(i).map(async([k,[a,n]])=>{try{const b=await c.decodeAudioData(p.slice(a,a+n)); if(b.duration<0.12||b.duration>9||!b.getChannelData(0).some(v=>Math.abs(v)>.3)) bad.push(k+' '+b.duration)}catch(e){bad.push(k)}})); return bad.join()})()`) === '');

    // sessions, answered from the data; the first answer of each session is wrong on purpose
    const kinds = {}, runSession = async (missFirst) => {
      let missed = !missFirst, n = 0;
      for (; n < 80; n++) {
        const st = await ev('({kind:document.querySelector(".stage")?.dataset.kind, id:document.querySelector(".stage")?.dataset.id})');
        if (st.kind === 'done') break;
        if (!kinds[st.kind]) { kinds[st.kind] = 1; await shot('ex_' + st.kind); }
        if (['read', 'listen', 'recall'].includes(st.kind)) {
          await ev(`[...document.querySelectorAll('.opt')].find(o=>(o.dataset.id===${JSON.stringify(st.id)})===${missed}).click()`);
          if (!missed) { missed = true; await shot('wrong'); }
        } else if (st.kind === 'spell' || st.kind === 'arrange') {
          await ev(`import('./core.js').then(m=>{const it=m.ITEMS.get(${JSON.stringify(st.id)}); const w=it.words?it.words.map(x=>x.ka):[...it.ka]; for(const t of w) [...document.querySelectorAll('.lt')].find(b=>!b.disabled&&b.dataset.t===t).click(); document.querySelector('#check').click()})`);
        } else if (st.kind === 'key') { for (const d of st.id.slice(2)) await tap(`[data-k="${d}"]`); await tap('[data-k="ok"]'); }
        else if (st.kind === 'trace') { await sleep(200); for (const s of await penFor()) await stroke(s); await tap('#padCheck'); if (!(await ev('!!document.querySelector("#continue")'))) { await shot('trace_fail'); await ev('for(let i=0;i<4;i++) document.querySelector("#padCheck").click()'); kinds.traceFail = (kinds.traceFail || '') + st.id; } }
        if (!(await tap('#continue'))) return { stuck: st };
      }
      await shot('done'); await tap('#done'); return { steps: n };
    };
    await tap('#start'); let r = await runSession(true); check('session: the first five, one answer missed', !r.stuck, JSON.stringify(r));
    const st1 = await ev('JSON.parse(localStorage["supra-v1"])');
    check('session: five items saved, due tomorrow', Object.keys(st1.cards).length === 5 && Object.values(st1.cards).every((c) => c.level === 1 && c.due > Date.now()), JSON.stringify(Object.values(st1.cards)[0]));
    for (const u of ['abc1', 'num1', 'abc2', 'me']) { await tap(`[data-unit="${u}"]`); await tap('#learn'); r = await runSession(false); check(`session: ${u}`, !r.stuck, JSON.stringify(r)); }
    // days later: reviews come due, at levels where every kind of question is asked
    await ev(`import('./core.js').then(m=>{const s=JSON.parse(localStorage['supra-v1']); m.ALL.slice(0,130).forEach((it,i)=>{s.cards[it.id]={level:1+i%5,due:i%4?Date.now()+864e5*3:Date.now()-1000,seen:3,missed:0}}); localStorage['supra-v1']=JSON.stringify(s)})`);
    await go(); await shot('home_later'); await tap('#start'); r = await runSession(true); check('session: reviews', !r.stuck, JSON.stringify(r));
    for (const u of ['num1', 'food', 'cafe']) { await tap(`[data-unit="${u}"]`); await ev('[...document.querySelectorAll(".sheet .row button")].find(b=>b.textContent==="Practise")?.click()'); if (await ev('!!document.querySelector("#session")')) { r = await runSession(false); check(`practice: ${u}`, !r.stuck, JSON.stringify(r)); } else await tap('.close'); }
    check('every kind of exercise came up', ['meet', 'read', 'listen', 'recall', 'spell', 'arrange', 'trace', 'key'].every((k) => kinds[k]), Object.keys(kinds).join(' '));
    check('tracing down the middle of each letter passes', !kinds.traceFail, kinds.traceFail || '');

    }
    if (PART === 'pad') {
    // letters and the pad
    await tap('[data-tab=letters]'); await shot('letters');
    await ev('[...document.querySelectorAll(".grid button")].find(b=>b.textContent.startsWith("კ")).click()'); await sleep(400);
    const pen = await penFor(); await stroke(pen[0].slice(0, pen[0].length / 5 | 0)); await tap('#padCheck'); const msg = () => ev('document.querySelector(".padmsg").textContent');
    check('pad: a fifth of the letter is sent back', /missing/.test(await msg()), await msg());
    for (const p of pen) await stroke(p); await tap('#padCheck'); await shot('pad'); check('pad: the whole letter passes', (await msg()) === 'Well written.', await msg());
    await ev('[...document.querySelectorAll(".padtools button")].find(b=>b.textContent==="From memory").click()');
    const c = pen[0][0]; for (const p of pen) await stroke(p.map(([x, y]) => [c[0] + (x - c[0]) * 0.6 - 10, c[1] + (y - c[1]) * 0.6 - 10])); await tap('#padCheck');
    check('pad: from memory, smaller and off centre, passes', /memory/.test(await msg()), await msg()); await tap('.close');

    // all 33: each letter's own centreline passes, a hand that shakes too, and another letter's does not
    const drawAll = (ss) => ev(`(()=>{const c=document.querySelector('.pad'); const f=(t,p)=>c.dispatchEvent(new PointerEvent(t,{pointerId:9,clientX:p[0],clientY:p[1],bubbles:true,cancelable:true})); for(const s of ${JSON.stringify(ss)}){f('pointerdown',s[0]); for(const p of s.slice(1)) f('pointermove',p); f('pointerup',s.at(-1));} document.querySelector('#padCheck').click(); return document.querySelector('.padmsg').textContent})()`);
    const no = [], shaky = [], fooled = []; let before = null;
    for (let i = 0; i < 33; i++) {
      await ev(`document.querySelectorAll(".grid button")[${i}].click()`); await sleep(120); const L = await ev('document.querySelector(".sheet .huge").textContent'), me = await penFor();
      if ((await drawAll(me)) !== 'Well written.') no.push(L);
      let k = 0; if ((await drawAll(me.map((s) => s.map(([x, y]) => { k += 0.35; return [x + 5 * Math.sin(k), y + 5 * Math.cos(k * 0.8)]; })))) !== 'Well written.') shaky.push(L);
      if (before && (await drawAll(before.me)) === 'Well written.') fooled.push(before.L + '→' + L);
      before = { me, L }; await tap('.close');
    }
    check('pad: all 33 letters can be traced', !no.length, no.join(' ')); check('pad: a shaky hand passes', !shaky.length, shaky.join(' ')); check('pad: the letter before it in the alphabet does not pass', !fooled.length, fooled.join(' '));

    }
    if (PART === 'games') {
    await tap('[data-tab=words]'); await ev('const q=document.querySelector("#search"); q.value="khachapuri"; q.dispatchEvent(new Event("input"))');
    check('words: "khachapuri" is found without apostrophes', (await ev('document.querySelector(".list .ka").textContent')) === 'ხაჭაპური'); await ev('{const q=document.querySelector("#search"); q.value=""; q.dispatchEvent(new Event("input"))}'); await shot('words');
    await tap('[data-tab=numbers]'); check('numbers: 75 is three twenties and fifteen', /3 × 20.*and.*15/.test(await ev('document.querySelector("#view .words").textContent')) && (await ev('document.querySelectorAll(".bunch").length')) === 4); await shot('numbers');
    await tap('[data-max="99"]'); for (let i = 0; i < 10; i++) { for (const d of await ev('document.querySelector(".stage").dataset.n')) await tap(`[data-k="${d}"]`); await tap('[data-k=ok]'); await tap('#continue'); }
    check('numbers: ten heard and typed', /10 of 10/.test(await ev('document.querySelector(".stage").textContent'))); await tap('#done');

    // the supra: eight guests, the second served wrongly
    await tap('[data-tab=home]'); await tap('#play-supra');
    for (let i = 0; i < 8; i++) {
      const order = JSON.parse(await ev('document.querySelector(".stage").dataset.order')), price = await ev('document.querySelector(".stage").dataset.price');
      for (const [id, n] of order) for (let k = 0; k < n + (i === 1 ? 1 : 0); k++) await tap(`.crate[data-id="${id}"]`);
      if (i === 5) await shot('supra'); await tap('#give'); if (i === 1) await shot('supra_wrong');
      if (price) { if (i === 5) await shot('bill'); for (const d of price) await tap(`[data-k="${d}"]`); await tap('[data-k=ok]'); }
      await tap('#continue');
    }
    const saved = () => ev('JSON.parse(localStorage["supra-v1"])');
    check('supra: seven served right = 47 grapes', (await saved()).best.supra === 47, String((await saved()).best.supra)); await shot('supra_end'); await tap('#done');

    await tap('#play-twins'); await shot('twins'); await tap('#mixed');
    for (let i = 0; i < 12; i++) { const w = await ev('document.querySelector(".stage").dataset.ka'); await ev(`[...document.querySelectorAll('.twin')].find(b=>(b.dataset.ka===${JSON.stringify(w)})===${i !== 3}).click()`); if (i === 3) await shot('twins_wrong'); await tap('#continue'); }
    const ears = Object.values((await saved()).ears).reduce(([a, b], [x, y]) => [a + x, b + y], [0, 0]); check('twins: 11 of 12 right, kept by family', ears.join() === '11,12', ears.join()); await tap('#done');

    await tap('#play-bus'); await tap('#go');
    for (let i = 0; i < 7; i++) { const w = await ev('document.querySelector(".stage").dataset.ka'); if (i === 1) { await sleep(3500); await shot('bus'); } await ev(`[...document.querySelectorAll('.bus')].find(b=>(b.dataset.ka===${JSON.stringify(w)})===${i !== 2}).click()`); if (i === 2) await shot('bus_wrong'); await tap('#continue'); }
    await waitFor(() => ev('/gone/.test(document.querySelector(".foot").textContent)'), 12000); check('marshrutka: a bus not caught is gone', true); await tap('#continue');
    await ev('{const w=document.querySelector(".stage").dataset.ka; [...document.querySelectorAll(".bus")].find(b=>b.dataset.ka!==w).click()}'); await tap('#continue');
    check('marshrutka: over after three misses, six caught', (await saved()).best.bus === 6 && /6 buses/.test(await ev('document.querySelector(".stage").textContent')), String((await saved()).best.bus)); await shot('bus_end'); await tap('#done');

    await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] }); await shot('dark');
    await ev('navigator.serviceWorker.ready.then(()=>true)'); await waitFor(() => ev('caches.open("' + VERSION + '").then(c=>c.keys()).then(k=>k.length>=21)'), 15000);
    offline = true; await go(); check('offline: reloads and speaks', await ev('import("./audio.js").then(a=>a.play("მადლობა"))'));
    }
    if (PART === 'scenes') {
      const saved = () => ev('JSON.parse(localStorage["supra-v1"]).best'), fits = () => ev('[document.documentElement,...document.querySelectorAll(".stage,.sheet")].every(e=>e.scrollWidth<=e.clientWidth)');
      const turn = async (i) => { await waitFor(() => ev(`document.querySelector(".stage").dataset.turn==="${i}" && !!document.querySelector(".replies,#reveal")`), 15000); };
      await ev(`import('./audio.js').then(()=>{const s=AudioBufferSourceNode.prototype.start; window.fast=()=>{AudioBufferSourceNode.prototype.start=function(t,a){return s.call(this,t,a,.05)}; const T=window.setTimeout; window.setTimeout=(f,ms,...x)=>T(f,ms>400?60:ms,...x)}})`);
      await tap('#play-scenes'); await shot('scenes'); check('scenes: the sheet fits', await fits()); await tap('.close');
      const list = await ev('import("./core.js").then(c=>c.SCENES.map(s=>[s.id,s.turns.map(t=>t.slice(3).map(r=>r[0]))]))');
      const pick = (w) => ev(`[...document.querySelectorAll('.opt')].find(b=>b.dataset.ka===${JSON.stringify(w)}).click()`);
      let ok = true, wide = [];
      for (const [id, turns] of list) {
        await tap('#play-scenes'); await tap('#s-' + id); await tap('#choices');
        for (let i = 0; i < 5; i++) { await turn(i); if (i === 1) { await pick(turns[i][1]); await shot('scene_' + id); } if (!(await fits())) wide.push(id + i); if (id !== 'taxi' && i === 0) await ev('fast()'); await pick(turns[i][0]); }
        await waitFor(() => ev('!!document.querySelector("#done")'), 15000); if (!/4 of 5/.test(await ev('document.querySelector(".stage").textContent'))) ok = false; await tap('#done');
        if ((await saved())['s-' + id] !== 1) ok = false;
      }
      check('scenes: all six played with choices, one slip each', ok); check('scenes: nothing sticks out sideways', !wide.length, wide.join(' '));
      await tap('#play-scenes'); await tap('#s-feast'); await tap('#memory');
      for (let i = 0; i < 5; i++) { await turn(i); await tap('#reveal'); if (i === 3) await shot('scene_memory'); await tap('#yes'); }
      await waitFor(() => ev('!!document.querySelector("#done")'), 15000); await shot('scene_done'); await tap('#done'); check('scenes: from memory, kept', (await saved())['s-feast'] === 2);
      await tap('#play-scenes'); check('scenes: the card says so', /From memory/.test(await ev('document.querySelector("#s-feast").textContent'))); await tap('#s-taxi'); await tap('#choices'); await turn(0); await tap('.full header .icon'); await sleep(500);
      check('scenes: closing one stops it', await ev('!document.querySelector(".full") && !document.body.classList.contains("busy")')); await go(); check('home: scenes counted', /6 of 6/.test(await ev('document.querySelector("#play-scenes").textContent')));
    }
    collect(); const real = errors.filter((e) => !/503/.test(e)); check('no errors in the console', !real.length, real.slice(0, 4).join(' | '));
  } catch (e) { failed++; console.log('FAIL', e.stack); await shot('crash_' + PART).catch(() => {}); collect(); console.log(errors.slice(0, 5)); } finally { b.kill(); server.close(); server.closeAllConnections(); }
  console.log(`${PART}: ${failed ? `${failed} failed` : 'all ok'}`); setTimeout(() => process.exit(failed ? 1 : 0), 500);
})();
