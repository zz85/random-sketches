// Made by tools/build.mjs from controller.html: change that, not this.
#pragma once
static const char PAGE[] = R"PAGE(<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#14181d">
<link rel="icon" href="data:,">
<title>Car</title>
<style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0;min-height:100vh;padding:max(14px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) 20px max(14px,env(safe-area-inset-left));background:#14181d;color:#e9edf1;font:16px/1.35 system-ui,sans-serif;-webkit-user-select:none;user-select:none}
main{max-width:920px;margin:auto;display:grid;gap:14px;grid-template-columns:minmax(0,1fr)}
header{display:flex;justify-content:space-between;align-items:center;max-width:920px;margin:0 auto 12px}
h1{font-size:20px;margin:0}
#link{font-size:14px;color:#ff9d8a}#link.on{color:#8fe3b0}
.pad{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;max-width:420px;width:100%;margin:auto}
button{font:inherit;color:inherit;background:#28303a;border:0;border-radius:12px;min-height:48px;padding:0 12px;cursor:pointer}
.pad button{min-height:0;height:clamp(64px,13vh,96px);touch-action:none;font-size:26px}
.pad button.minor{background:#1e242c;color:#9fabb8;font-size:20px}
.pad .stop{background:#b3392c;font-size:17px;font-weight:600}
button:active,button.on{background:#f2b632;color:#14181d}
.pad .stop:active{background:#ff6a58}
button:focus-visible,input:focus-visible{outline:3px solid #7cc4ff;outline-offset:2px}
.side{display:grid;gap:16px;align-content:start}
.row{display:grid;grid-template-columns:repeat(auto-fit,minmax(74px,1fr));gap:8px}
label{display:grid;grid-template-columns:1fr auto;gap:4px;font-size:15px}
input{grid-column:1/3;width:100%;height:32px;margin:0;accent-color:#f2b632}
.bar{height:10px;border-radius:5px;background:#28303a;overflow:hidden}
.bar i{display:block;height:100%;width:0;background:#7cc4ff}
.bar.near i{background:#ff6a58}
.line{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;font-size:13px;color:#9fabb8}
b{font-weight:600;font-variant-numeric:tabular-nums;color:#e9edf1}
.keys{font-size:13px;color:#9fabb8;margin:0;display:none}
@media(min-width:680px){main{grid-template-columns:1.1fr 1fr;align-items:center}}
@media(hover:hover){.keys{display:block}}
@media(max-height:480px){header{margin-bottom:6px}.pad button{height:18vh}.side{gap:8px}}
</style>
<header><h1>Car</h1><span id="link" role="status">Connecting</span></header>
<main>
<div class="pad">
<button class="minor" data-go="-1,1,0" aria-label="Forward and left">&#8598;</button>
<button data-go="0,1,0" aria-label="Forward">&#8593;</button>
<button class="minor" data-go="1,1,0" aria-label="Forward and right">&#8599;</button>
<button data-go="-1,0,0" aria-label="Slide left">&#8592;</button>
<button class="stop" id="stop">Stop</button>
<button data-go="1,0,0" aria-label="Slide right">&#8594;</button>
<button class="minor" data-go="-1,-1,0" aria-label="Back and left">&#8601;</button>
<button data-go="0,-1,0" aria-label="Back">&#8595;</button>
<button class="minor" data-go="1,-1,0" aria-label="Back and right">&#8600;</button>
<button data-go="0,0,-1" aria-label="Turn left">&#8634;</button>
<button id="horn" style="font-size:17px">Horn</button>
<button data-go="0,0,1" aria-label="Turn right">&#8635;</button>
</div>
<div class="side">
<label>Speed <b id="speedv">50%</b><input id="speed" type="range" min="10" max="100" step="10" value="50"></label>
<div><label>Distance ahead <b id="cm">-</b></label><div class="bar" id="bar"><i></i></div></div>
<label>Head <b id="servov">90&deg;</b><input id="servo" type="range" min="0" max="180" step="5" value="90"></label>
<div class="row"><button id="led" aria-pressed="false">Lights</button><button data-tune="1">Tune 1</button><button data-tune="2">Tune 2</button><button data-tune="3">Tune 3</button></div>
<div class="line"><span>Line left <b>-</b></span><span>Middle <b>-</b></span><span>Right <b>-</b></span></div>
<p class="keys">Keys: W A S D or arrows to drive, Q and E to turn, Space to stop, L lights, H horn</p>
</div>
</main>
<script>
const $ = (s) => document.querySelector(s), held = new Map(), queue = [];
let sent = false, halt = false, wake = () => {}, led = 0, servoBusy = false;
const KEYS = { KeyW: [0,1,0], ArrowUp: [0,1,0], KeyS: [0,-1,0], ArrowDown: [0,-1,0], KeyA: [-1,0,0], ArrowLeft: [-1,0,0], KeyD: [1,0,0], ArrowRight: [1,0,0], KeyQ: [0,0,-1], KeyE: [0,0,1] };
const want = () => { const v = [0,0,0]; for (const h of held.values()) h.forEach((n, i) => v[i] += n); return v.map((n) => Math.max(-1, Math.min(1, n)) * 100); };
const hold = (id, v) => { held.set(id, v); halt = false; wake(); }, release = (id) => { if (held.delete(id)) wake(); };
const stop = () => { held.clear(); halt = true; document.querySelectorAll('.pad .on').forEach((b) => b.classList.remove('on')); wake(); };
const set = (q) => { queue.push(q); wake(); };
async function ask(path, post) {
const c = new AbortController(), t = setTimeout(() => c.abort(), 1500);
try { const r = await fetch(path, { method: post ? 'POST' : 'GET', headers: post ? { 'X-Car': '1' } : {}, signal: c.signal, cache: 'no-store' }); if (!r.ok) throw Error(r.status); show(await r.json()); return true; }
catch (e) { $('#link').textContent = 'No answer from the car'; $('#link').className = ''; return false; }
finally { clearTimeout(t); }
}
function show(s) {
$('#link').textContent = s.by === 'ir' ? 'Driven by the remote' : 'Connected'; $('#link').className = 'on';
$('#cm').textContent = s.cm === null ? 'nothing near' : s.cm + ' cm';
$('#bar i').style.width = (s.cm === null ? 0 : Math.max(4, 100 - s.cm / 2)) + '%'; $('#bar').classList.toggle('near', s.cm !== null && s.cm < 25);
document.querySelectorAll('.line b').forEach((b, i) => b.textContent = s.line[i]);
led = s.led; $('#led').classList.toggle('on', !!led); $('#led').setAttribute('aria-pressed', !!led);
if (!servoBusy) { $('#servo').value = s.servo; $('#servov').textContent = s.servo + String.fromCharCode(176); }
}
// One request at a time. While a button is held the order is repeated; the car stops by itself when the orders end.
(async () => {
for (;;) {
const v = want(), go = v.some(Boolean); let ok = true, pause = 500;
if (go) { sent = true; ok = await ask(`/drive?x=${v[0]}&y=${v[1]}&r=${v[2]}&s=${$('#speed').value}`, true); pause = 120; }
else if (sent || halt) { ok = await ask('/drive?x=0&y=0&r=0&s=0' + (halt ? '&all=1' : ''), true); if (ok) sent = halt = false; pause = 60; }
else if (queue.length) { ok = await ask('/set?' + queue.shift(), true); pause = 30; }
else if (!document.hidden) ok = await ask('/state');
if (queue.length && ok) pause = Math.min(pause, 30);
if (go && queue.length) await ask('/set?' + queue.shift(), true);
if (String(want()) !== String(v) || halt) continue;
await new Promise((r) => { const t = setTimeout(r, pause); wake = () => { clearTimeout(t); r(); }; }); wake = () => {};
}
})();
document.querySelectorAll('[data-go]').forEach((b) => {
const v = b.dataset.go.split(',').map(Number);
b.onpointerdown = (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('on'); hold(e.pointerId, v); };
b.onpointerup = b.onpointercancel = b.onlostpointercapture = (e) => { b.classList.remove('on'); release(e.pointerId); };
b.onkeydown = (e) => { if (e.code === 'Enter' && !e.repeat) hold('enter', v); }; b.onkeyup = (e) => { if (e.code === 'Enter') release('enter'); };
b.onblur = () => release('enter');
});
addEventListener('keydown', (e) => {
if (e.ctrlKey || e.metaKey || e.altKey) return;
const arrow = e.code.startsWith('Arrow') && e.target.tagName === 'INPUT';
if (KEYS[e.code] && !arrow) { e.preventDefault(); if (!e.repeat) hold(e.code, KEYS[e.code]); }
else if (e.code === 'Space') { e.preventDefault(); stop(); }
else if (e.code === 'KeyL' && !e.repeat) $('#led').click(); else if (e.code === 'KeyH' && !e.repeat) $('#horn').click();
});
addEventListener('keyup', (e) => release(e.code));
addEventListener('blur', () => held.size && stop()); addEventListener('visibilitychange', () => document.hidden && held.size && stop()); addEventListener('contextmenu', (e) => e.target.closest('.pad') && e.preventDefault());
$('#stop').onpointerdown = stop; $('#stop').onclick = stop;
$('#horn').onclick = () => set('horn=1'); $('#led').onclick = () => set('led=' + (led ? 0 : 1));
document.querySelectorAll('[data-tune]').forEach((b) => b.onclick = () => set('tune=' + b.dataset.tune));
$('#speed').oninput = (e) => $('#speedv').textContent = e.target.value + '%';
$('#servo').oninput = (e) => { servoBusy = true; $('#servov').textContent = e.target.value + String.fromCharCode(176); };
$('#servo').onchange = (e) => { set('servo=' + e.target.value); setTimeout(() => servoBusy = false, 800); };
</script>
</html>
)PAGE";
