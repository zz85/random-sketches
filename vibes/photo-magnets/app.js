// app.js - the board: magnets are buttons over a canvas of photos that spring to their piles.
import { WORDS } from './words.js';
import { MODEL, CAPTIONER } from './assets.js';
import { unpack, calibrate, pull, sortPhotos, pilePlace, freeSpot, hash, folderName, uniqueName, dot } from './core.js';

const $ = (s) => document.querySelector(s);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const board = $('#board'), canvas = $('#photos'), ctx = canvas.getContext('2d'), tray = $('#tray');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const params = new URLSearchParams(location.search);

let photos = [], magnets = [], piles = new Map(), W = 0, H = 0, size = 60, nextId = 1, own = false, threshold = 2;
let background, wordVecs, sampleInfo, atlas, sampleVecs;
const vocab = new Map();   // word -> { vec, cal }

/* ---------- photos and piles ---------- */
const makePhoto = (o) => ({ x: W * (0.2 + 0.6 * hash(o.id, 5)), y: -80 - 200 * hash(o.id, 6), vx: 0, vy: 0, a: 1, tilt: (hash(o.id, 3) - 0.5) * 0.22, stiff: 0.7 + 0.6 * hash(o.id, 4), ...o });

function resort() {
  const r = sortPhotos(photos, magnets, threshold); piles = r.piles;
  layout(); for (const m of magnets) label(m); wake();
}
function layout() {
  // smaller prints when there are many, so the piles have room
  size = Math.max(22, Math.min(110, Math.sqrt((W * H * 0.8) / Math.max(24, photos.length))));
  const n = photos.length, cols = Math.max(1, Math.round(Math.sqrt((n * W) / H))), rows = Math.ceil(n / cols), some = magnets.length > 0;
  photos.forEach((p, i) => {   // loose photos lie all over the board, faint, under the piles
    p.tx = ((i % cols) + 0.5 + (hash(p.id, 1) - 0.5) * 0.5) * (W / cols); p.ty = (Math.floor(i / cols) + 0.5 + (hash(p.id, 2) - 0.5) * 0.5) * (H / rows);
    p.ta = some ? 0.2 : 1; p.order = -1e6 + i;
  });
  const mx = size * 0.45, my = size * 0.4;
  for (const m of magnets) (piles.get(m.id) || []).forEach(({ photo }, i) => {
    const q = pilePlace(i, size);
    photo.tx = Math.max(mx, Math.min(W - mx, m.x * W + q.x)); photo.ty = Math.max(my, Math.min(H - my, m.y * H + q.y)); photo.ta = 1; photo.order = -i;
  });
}
let running = false, last = 0;
function wake() { if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); } }
function frame(now) {
  const dt = Math.min(0.034, (now - last) / 1000); last = now; let busy = false;
  for (const p of photos) {
    if (calm.matches) { p.x = p.tx; p.y = p.ty; p.a = p.ta; p.vx = p.vy = 0; continue; }
    const k = 70 * p.stiff, c = 2 * Math.sqrt(k) * 0.82;
    p.vx += (k * (p.tx - p.x) - c * p.vx) * dt; p.vy += (k * (p.ty - p.y) - c * p.vy) * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.a += (p.ta - p.a) * Math.min(1, dt * 7);
    if (Math.abs(p.tx - p.x) + Math.abs(p.ty - p.y) > 0.3 || Math.abs(p.vx) + Math.abs(p.vy) > 2 || Math.abs(p.ta - p.a) > 0.01) busy = true;
  }
  draw(); if (busy) requestAnimationFrame(frame); else running = false;
}
const box = (p) => { const r = p.sw / p.sh, w = size * Math.sqrt(r) * 0.92; return { w, h: w / r }; };
function draw() {
  const dpr = canvas.width / W; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  for (const p of [...photos].sort((a, b) => a.order - b.order)) {
    const { w, h } = box(p), edge = Math.max(1.5, size * 0.035), lean = Math.max(-0.35, Math.min(0.35, p.vx * 0.0004));
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.tilt + lean); ctx.globalAlpha = p.a;
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(-w / 2 - edge + 1, -h / 2 - edge + 2.5, w + 2 * edge, h + 2 * edge);
    ctx.fillStyle = '#fff'; ctx.fillRect(-w / 2 - edge, -h / 2 - edge, w + 2 * edge, h + 2 * edge);
    ctx.drawImage(p.src, p.sx, p.sy, p.sw, p.sh, -w / 2, -h / 2, w, h); ctx.restore();
  }
}
const photoAt = (x, y) => [...photos].sort((a, b) => b.order - a.order).find((p) => { const { w, h } = box(p); return Math.abs(p.x - x) < w / 2 + 3 && Math.abs(p.y - y) < h / 2 + 3; });
function paint(c, p, w = 208, h = 156) {   // a cropped-to-fit copy, for magnets and albums
  c.width = w; c.height = h; const k = Math.max(w / p.sw, h / p.sh), sw = w / k, sh = h / k;
  c.getContext('2d').drawImage(p.src, p.sx + (p.sw - sw) / 2, p.sy + (p.sh - sh) / 2, sw, sh, 0, 0, w, h); return c;
}
function resize() {
  W = board.clientWidth; H = board.clientHeight; const d = Math.min(2, devicePixelRatio || 1);
  canvas.width = W * d; canvas.height = H * d; layout(); magnets.forEach(place); running ? 0 : draw(); wake();
}

/* ---------- magnets ---------- */
function place(m) {
  const w = m.el.offsetWidth, h = m.el.offsetHeight, x = Math.max(w / 2 + 4, Math.min(W - w / 2 - 4, m.x * W)), y = Math.max(h / 2 + 4, Math.min(H - h / 2 - 4, m.y * H));
  m.el.style.transform = `translate(${x - w / 2}px, ${y - h / 2}px) rotate(${m.tilt}deg)`;
}
function label(m) {
  const n = piles.get(m.id)?.length || 0; m.count.textContent = n;
  m.el.setAttribute('aria-label', `${m.name}, ${n} photo${n === 1 ? '' : 's'}. Enter opens the album, arrow keys move it, Delete puts it away.`); place(m);
}
function addMagnet({ name, vec, cal, at, of }) {
  const have = magnets.find((m) => m.name === name && m.of === of); if (have) { have.el.focus(); return have; }
  const m = { id: nextId++, name, vec, cal: cal || calibrate(vec, background), of, tilt: (hash(nextId, 9) - 0.5) * 7, ...(at || freeSpot(magnets, W / H)) };
  m.el = el('button', 'tile'); m.count = el('small');
  if (of) m.el.append(paint(el('canvas'), photos.find((p) => p.id === of), 88, 68)); else m.el.append(el('b', '', name));
  m.el.append(m.count); $('#magnets').append(m.el); magnets.push(m); grab(m); pressed(); resort(); return m;
}
function removeMagnet(m) { magnets = magnets.filter((x) => x !== m); m.el.remove(); pressed(); resort(); }
function pressed() { for (const b of $('#words').children) b.setAttribute('aria-pressed', magnets.some((m) => m.name === b.textContent && !m.of)); }
const overTray = (e) => e.clientY > tray.getBoundingClientRect().top;
function grab(m) {
  let start = null;
  m.el.addEventListener('pointerdown', (e) => { if (e.button) return; m.el.setPointerCapture(e.pointerId); start = { x: e.clientX, y: e.clientY, mx: m.x, my: m.y, moved: false }; });
  m.el.addEventListener('pointermove', (e) => {
    if (!start) return; const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!start.moved && Math.hypot(dx, dy) < 5) return;
    if (!start.moved) { start.moved = true; m.el.classList.add('held'); tray.classList.add('putting'); $('#hint').classList.add('gone'); }
    m.x = Math.max(0, Math.min(1, start.mx + dx / W)); m.y = Math.max(0, Math.min(1, start.my + dy / H));
    $('.away').classList.toggle('over', overTray(e)); place(m); layout(); wake();
  });
  const end = (e) => { if (!start) return; const s = start; start = null; m.el.classList.remove('held'); tray.classList.remove('putting'); $('.away').classList.remove('over'); m.dragged = s.moved; if (s.moved && e.type === 'pointerup' && overTray(e)) removeMagnet(m); };
  m.el.addEventListener('pointerup', end); m.el.addEventListener('pointercancel', end);
  m.el.addEventListener('click', () => { if (m.dragged) { m.dragged = false; return; } openAlbum(m); });
  m.el.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (step) { e.preventDefault(); m.x = Math.max(0, Math.min(1, m.x + (step[0] * 24) / W)); m.y = Math.max(0, Math.min(1, m.y + (step[1] * 24) / H)); place(m); layout(); wake(); }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeMagnet(m); }
  });
}
function fillTray() {
  for (const w of WORDS) {
    const b = el('button', 'tile', w); let start = null, ghost = null, drop = false;
    b.setAttribute('aria-pressed', false);
    b.addEventListener('click', () => { if (drop) { drop = false; return; } const m = magnets.find((x) => x.name === w && !x.of); $('#hint').classList.add('gone'); if (m) removeMagnet(m); else addMagnet({ name: w, ...vocab.get(w) }); });
    b.addEventListener('pointerdown', (e) => { if (e.button) return; start = { x: e.clientX, y: e.clientY }; drop = false; if (e.pointerType === 'mouse') b.setPointerCapture(e.pointerId); });
    b.addEventListener('pointermove', (e) => {   // pull a word up out of the tray (sideways scrolls it)
      if (!start || (!ghost && (start.y - e.clientY < 10 || b.getAttribute('aria-pressed') === 'true'))) return;
      if (!ghost) { b.setPointerCapture(e.pointerId); ghost = el('div', 'tile ghost', w); document.body.append(ghost); }
      ghost.style.transform = `translate(${e.clientX - ghost.offsetWidth / 2}px, ${e.clientY - ghost.offsetHeight / 2}px)`;
    });
    const end = (e) => {
      start = null; if (!ghost) return; ghost.remove(); ghost = null; drop = true; setTimeout(() => (drop = false), 50);
      const r = board.getBoundingClientRect();
      if (e.type === 'pointerup' && !overTray(e)) addMagnet({ name: w, ...vocab.get(w), at: { x: Math.max(0, Math.min(1, (e.clientX - r.left) / W)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / H)) } });
    };
    b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end);
    $('#words').append(b);
  }
}

/* ---------- dialogs ---------- */
for (const d of document.querySelectorAll('dialog')) { d.querySelector('.close').onclick = () => d.close(); d.addEventListener('click', (e) => { if (e.target === d) d.close(); }); }
let shownUrl = null;
$('#photo').addEventListener('close', () => { if (shownUrl) URL.revokeObjectURL(shownUrl); shownUrl = null; });
function openPhoto(p) {
  const d = $('#photo'), img = d.querySelector('img');
  if (p.file) img.src = shownUrl = URL.createObjectURL(p.file); else img.src = paint(el('canvas'), p, p.sw, p.sh).toDataURL('image/jpeg', 0.9);
  const top = WORDS.map((w) => [w, pull(vocab.get(w).vec, vocab.get(w).cal, p.vec)]).sort((a, b) => b[1] - a[1]).slice(0, 5);
  d.querySelector('ol').replaceChildren(...top.map(([w]) => el('li', '', w))); img.alt = `Photo that looks like: ${top.map((t) => t[0]).join(', ')}`;
  d.querySelector('.main').onclick = () => { d.close(); $('#album').close(); addMagnet({ name: p.file ? p.file.name.replace(/\.[^.]+$/, '') : `like this ${top[0][0]}`, vec: p.vec, of: p.id }); };
  d.querySelector('.caption').textContent = p.note?.caption || '';
  d.querySelector('.tags').replaceChildren(...(p.note?.tags || []).map((t) => { const b = el('button', '', t); b.onclick = () => { d.close(); $('#album').close(); addWord(t); }; return b; }));
  const c = d.querySelector('.credit'); c.replaceChildren();
  if (p.by) { c.append(`Photo: ${p.by}, `); if (/^https:\/\/unsplash\.com\//.test(p.url)) { const a = el('a', '', 'Unsplash'); a.href = p.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; c.append(a); } } else c.append(p.file?.name || '');
  d.showModal();
}
function openAlbum(m) {
  const d = $('#album'), list = piles.get(m.id) || [];
  d.querySelector('h2').textContent = `${m.name}: ${list.length} photo${list.length === 1 ? '' : 's'}`;
  d.querySelector('.grid').replaceChildren(...(list.length ? list.map(({ photo }, i) => { const b = el('button'); b.setAttribute('aria-label', `Open photo ${i + 1}${photo.note ? `: ${photo.note.caption}` : ''}`); b.dataset.photo = photo.id; b.append(paint(el('canvas'), photo), el('span', '', photo.note?.caption || '')); b.onclick = () => openPhoto(photo); return b; }) : [el('p', '', 'Nothing matches yet. Slide towards Loose, or try another word.')]));
  d.querySelector('.plain').onclick = () => { d.close(); removeMagnet(m); }; writeButton(list.map((x) => x.photo)); d.showModal();
}
function ask(title, body, choices) {
  const d = $('#ask'); d.querySelector('h2').textContent = title; d.querySelector('p').textContent = body;
  d.querySelector('.choices').replaceChildren(...choices.map(([text, fn], i) => { const b = el('button', i ? 'plain' : 'main', text); b.onclick = () => { d.close(); fn?.(); }; return b; })); d.showModal();
}
function status(text, value) { const s = $('#status'); s.hidden = text == null; if (text == null) return; s.querySelector('span').textContent = text; const p = s.querySelector('progress'); p.hidden = value === false; if (typeof value === 'number') p.value = value; else p.removeAttribute('value'); }
let noteTimer; function note(text) { status(text, false); clearTimeout(noteTimer); noteTimer = setTimeout(() => status(null), 6000); }

/* ---------- the model ---------- */
// A tab has room for SigLIP2 or the captioner, not both (Chromium kills it), so each one ends the other's worker first.
let worker, seq = 0; const waiting = new Map();
function endSiglip() { worker?.terminate(); worker = null; }
function call(job, data = {}, transfer = []) {
  endScribe();
  if (!worker) {
    worker = new Worker(`worker.js${params.get('ep') ? `?ep=${encodeURIComponent(params.get('ep'))}` : ''}`, { type: 'module' });
    worker.onmessage = ({ data: m }) => {
      if (m.type === 'load') { status(`Getting the ${m.what === 'image' ? 'photo' : 'word'} model: ${Math.round(m.loaded / 1e6)} of ${Math.round(m.total / 1e6)} MB`, m.loaded / m.total); return; }
      const w = waiting.get(m.id); waiting.delete(m.id); if (m.type === 'fail') w.reject(new Error(m.error)); else w.resolve(m);
    };
    worker.onerror = (e) => { for (const w of waiting.values()) w.reject(new Error(e.message || 'The model could not start')); waiting.clear(); worker = null; };
  }
  return new Promise((resolve, reject) => { const id = ++seq; waiting.set(id, { resolve, reject }); worker.postMessage({ job, id, ...data }, transfer); });
}
let wordsReady = false;
async function addWord(raw) {
  const w = raw.trim().toLowerCase().replace(/\s+/g, ' '); if (!w) return;
  if (vocab.has(w)) { addMagnet({ name: w, ...vocab.get(w) }); return; }
  if (writing) { note('Captions are being written. Stop them, or wait, to add your own words.'); return; }
  const go = async () => {
    clearTimeout(noteTimer); status(wordsReady ? `Reading “${w}”` : 'Starting the word model');
    try { const { vec } = await call('word', { word: w }); wordsReady = true; vocab.set(w, { vec, cal: calibrate(vec, background) }); status(null); addMagnet({ name: w, ...vocab.get(w) }); }
    catch (e) { note(`That word didn't work: ${e.message}`); }
  };
  if (wordsReady || params.has('yes')) return go();
  ask(`Add “${w}”?`, `Words that aren't in the tray need the word model, a ${MODEL.textMB} MB download. It is kept for next time, and nothing you type leaves this device.`, [['Download and add', go], ['Not now']]);
}

/* ---------- captions ---------- */
let scribe, writing = null, restTimer;   // writing: { name, stop }
function writeButton(list) {
  const b = $('#write'), todo = list.filter((p) => p.file && !p.note);
  b.hidden = !todo.length && !writing; b.className = writing ? 'plain' : 'main';
  b.textContent = writing ? `Stop writing captions${writing.stop ? '…' : ''}` : todo.length === list.length ? 'Write captions' : `Write ${todo.length} more caption${todo.length === 1 ? '' : 's'}`;
  b.disabled = !!writing?.stop; $('.writing').hidden = !writing; b.onclick = () => (writing ? stopWriting() : askCaptions(todo));
}
const say = (text) => { $('.writing').textContent = text; if (!reading) status(text, false); };
async function askCaptions(todo) {
  if (reading || waiting.size) { $('.writing').hidden = false; $('.writing').textContent = 'Still busy with photos or words. Try again when that is done.'; return; }
  if (params.has('yes') || scribe) { writeCaptions(todo); return; }
  const gpu = params.get('ep') !== 'wasm' && !!(await navigator.gpu?.requestAdapter().catch(() => null));
  ask(`Write captions for ${todo.length} photo${todo.length === 1 ? '' : 's'}?`, `A small model on this device looks at each one and writes a sentence and a few tags. The first time it is a ${gpu ? CAPTIONER.gpuGB : CAPTIONER.cpuGB} GB download.${gpu ? '' : ' This browser can\'t use a graphics card here, so expect minutes for each photo.'}`, [['Download and write', () => writeCaptions(todo)], ['Not now']]);
}
function endScribe() { scribe?.worker.terminate(); scribe?.fail?.(new Error('stopped')); scribe = null; }
function stopWriting() { if (writing) { writing.stop = true; endScribe(); } }
function captionOf(file) {
  if (!scribe) {
    const worker = new Worker(`captioner.js${params.get('ep') ? `?ep=${encodeURIComponent(params.get('ep'))}` : ''}`, { type: 'module' }), s = scribe = { worker };
    worker.onmessage = ({ data: m }) => { if (m.type === 'load') say(`Getting the caption model: ${(m.loaded / 1e9).toFixed(2)} of ${(m.total / 1e9).toFixed(2)} GB`); else if (m.type === 'fail') s.fail(new Error(m.error)); else s.done(m); };
    worker.onerror = (e) => { s.fail?.(new Error(e.message || 'it could not start')); if (scribe === s) endScribe(); };
  }
  const s = scribe; return new Promise((done, fail) => { s.done = done; s.fail = fail; s.worker.postMessage({ file, id: ++seq }); });
}
async function writeCaptions(todo) {
  if (writing) return; endSiglip(); const job = writing = { stop: false }; clearTimeout(restTimer); clearTimeout(noteTimer); let n = 0, missed = 0, end = null;
  const shown = () => [...$('#album').querySelectorAll('.grid button')].map((b) => photos.find((p) => p.id === +b.dataset.photo)).filter(Boolean);
  say('Starting the caption model'); writeButton(shown());
  try {
    await captionOf(null); const t0 = performance.now();   // loads the model, so the time per photo is only the writing
    for (const p of todo) {
      if (job.stop) break; const each = n ? (performance.now() - t0) / n / 1000 : 0, left = each * (todo.length - n);
      say(`Writing caption ${n + 1} of ${todo.length}${left > 5 ? `, about ${left > 90 ? `${Math.round(left / 60)} min` : `${Math.round(left)} s`} left` : ''}`);
      let r = null; try { r = await captionOf(p.file); } catch (e) { if (job.stop || !scribe) throw e; console.warn(p.file.name, e.message); }
      n++; document.body.dataset.each = Math.round((performance.now() - t0) / n); if (!r?.note) { missed++; continue; }
      document.body.dataset.wrote = r.on; p.note = r.note; keep(p.key, r.note, 'note');
      const b = $(`#album .grid button[data-photo="${p.id}"]`); if (b) { b.querySelector('span').textContent = r.note.caption; b.setAttribute('aria-label', `Open photo: ${r.note.caption}`); }
    }
  } catch (e) { if (!job.stop) { end = `The captions stopped: ${e.message}`; endScribe(); } }
  writing = null; writeButton(shown()); if (end) { $('.writing').hidden = false; $('.writing').textContent = end; } if (!reading) { if (end) note(end); else if (missed) note(`${missed} photo${missed === 1 ? '' : 's'} got no caption.`); else status(null); }
  restTimer = setTimeout(() => { if (!writing) endScribe(); }, 60000);   // give the memory back when it is not being used
}

/* ---------- your photos ---------- */
const db = new Promise((res) => { try { const r = indexedDB.open('photo-magnets', 2); r.onupgradeneeded = () => { for (const s of ['vec', 'note']) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); }; r.onsuccess = () => res(r.result); r.onerror = () => res(null); } catch { res(null); } });
const keyOf = (f) => `${MODEL.revision.slice(0, 8)}|${f.name}|${f.size}|${f.lastModified}`;
const cached = async (k, store = 'vec') => { const d = await db; return d && new Promise((r) => { const q = d.transaction(store).objectStore(store).get(k); q.onsuccess = () => r(q.result); q.onerror = () => r(null); }); };
const keep = async (k, v, store = 'vec') => { const d = await db; try { d?.transaction(store, 'readwrite').objectStore(store).put(v, k); } catch { /* full or private: it will be read again */ } };
let reading = false;
async function usePhotos(files) {
  const list = [...files].filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|avif|gif|heic|heif)$/i.test(f.name));
  if (!list.length) { note('No photos in there.'); return; }
  if (reading) { note('Still reading the last ones.'); return; }
  if (writing) { note('Captions are being written. Stop them, or wait, to add photos.'); return; }
  reading = true; $('#mine').disabled = true; clearTimeout(noteTimer); $('#hint').classList.add('gone'); let bad = 0, done = 0;
  try {
    status('Starting the photo model');
    const s = sampleInfo, check = { image: await createImageBitmap(atlas, 0, 0, s.tw, s.th), vec: sampleVecs[0] };
    const { on } = await call('ready', { check }, [check.image]); document.body.dataset.on = on;
    if (!own) { own = true; photos = []; for (const m of magnets.filter((x) => x.of)) removeMagnet(m); }
    const t0 = performance.now(); let fresh = 0;
    for (const file of list) {
      const key = keyOf(file); if (photos.some((p) => p.key === key)) { done++; continue; }
      const known = await cached(key);
      try {
        const { vec, thumb } = await call('photo', { file, known }); if (!known) { keep(key, vec); fresh++; }
        photos.push(makePhoto({ id: nextId++, key, file, vec, note: await cached(key, 'note'), src: thumb, sx: 0, sy: 0, sw: thumb.width, sh: thumb.height }));
      } catch (e) { bad++; console.warn(file.name, e.message); }
      done++; const left = Math.round(((performance.now() - t0) / done) * (list.length - done) / 1000);
      status(`Reading photo ${done} of ${list.length}${done > 4 && left > 3 ? `, about ${left > 90 ? `${Math.round(left / 60)} min` : `${left} s`} left` : ''}`, done / list.length); resort();
    }
    document.body.dataset.ms = fresh ? Math.round((performance.now() - t0) / fresh) : 0;
    $('#save').hidden = !photos.length;
    if (bad) note(`${bad} photo${bad === 1 ? '' : 's'} could not be opened${list.some((f) => /\.hei[cf]$/i.test(f.name)) ? ' (this browser may not read HEIC)' : ''}.`); else status(null);
  } catch (e) { note(`The photo model didn't start: ${e.message}`); }
  reading = false; $('#mine').disabled = false;
}
async function saveFolders() {
  const albums = magnets.map((m) => ({ name: folderName(m.name), files: (piles.get(m.id) || []).map((x) => x.photo.file), notes: new Map((piles.get(m.id) || []).map((x) => [x.photo.file, x.photo.note])) })).filter((a) => a.files.length), n = albums.reduce((s, a) => s + a.files.length, 0);
  if (!n) { note('No photo is on a magnet yet.'); return; }
  if (!window.showDirectoryPicker) {
    const text = albums.map((a) => `${a.name}\n${a.files.map((f) => `  ${f.webkitRelativePath || f.name}`).join('\n')}`).join('\n\n');
    ask('This browser cannot write folders', 'Chrome and Edge on a computer can. Here you can download a list of which photo goes in which album.', [['Download the list', () => { const a = el('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' })); a.download = 'albums.txt'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }], ['Not now']]); return;
  }
  ask(`Copy ${n} photos into ${albums.length} folder${albums.length === 1 ? '' : 's'}?`, 'Choose where. Your originals stay where they are and nothing is overwritten.', [['Choose a place', async () => {
    let root; try { root = await showDirectoryPicker({ mode: 'readwrite', id: 'albums' }); } catch (e) { if (e.name !== 'AbortError') note(`Couldn't open that folder: ${e.message}`); return; }
    let done = 0;
    try {
      const used = new Set();
      for (const a of albums) {
        const dir = await root.getDirectoryHandle(uniqueName(a.name, used), { create: true }), taken = new Set(); for await (const name of dir.keys()) taken.add(name.toLowerCase());
        const put = async (name, data) => { const as = uniqueName(name, taken), out = await (await dir.getFileHandle(as, { create: true })).createWritable(); await out.write(data); await out.close(); return as; }, lines = [];
        for (const f of a.files) { const as = await put(f.name, f), c = a.notes.get(f); if (c) lines.push(`${as}\n  ${c.caption}\n  ${c.tags.join(', ')}`); status(`Copying ${++done} of ${n}`, done / n); }
        if (lines.length) await put('captions.txt', `${lines.join('\n\n')}\n`);
      }
      note(`Copied ${done} photos into ${albums.length} folder${albums.length === 1 ? '' : 's'}.`);
    } catch (e) { note(`Stopped after ${done} of ${n}: ${e.message}`); }
  }], ['Not now']]);
}

/* ---------- start ---------- */
$('#mine').onclick = () => ask('Use your own photos', `Pick them here, or drop photos or a folder on the board. They stay on this device. The first time, a ${MODEL.imageMB} MB model is downloaded to look at them.`, [['Choose photos', () => $('#files').click()], ...(matchMedia('(pointer: fine)').matches ? [['Choose a folder', () => $('#folder').click()]] : [])]);
for (const s of ['#files', '#folder']) $(s).onchange = (e) => { const f = [...e.target.files]; e.target.value = ''; usePhotos(f); };
$('#save').onclick = saveFolders;
$('#own').onsubmit = (e) => { e.preventDefault(); addWord($('#word').value); $('#word').value = ''; };
$('#picky').oninput = (e) => { threshold = +e.target.value; resort(); };
// photos and whole folders dropped anywhere on the page
async function inside(entry) {
  if (entry.isFile) return [await new Promise((r) => entry.file(r, () => r(null)))];
  const reader = entry.createReader(), all = [];   // a folder is handed over about 100 names at a time
  for (;;) { const some = await new Promise((r) => reader.readEntries(r, () => r([]))); if (!some.length) break; for (const e of some) all.push(...await inside(e)); }
  return all;
}
const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; for (const d of document.querySelectorAll('dialog[open]')) d.close(); document.body.classList.add('dropping'); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dropping'); });
addEventListener('drop', async (e) => {
  if (!hasFiles(e)) return; e.preventDefault(); document.body.classList.remove('dropping');
  const plain = [...e.dataTransfer.files], entries = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);   // both are gone after the first await
  usePhotos(entries.length ? (await Promise.all(entries.map(inside))).flat().filter(Boolean) : plain);
});
let tap = null;
canvas.addEventListener('pointerdown', (e) => (tap = { x: e.clientX, y: e.clientY }));
canvas.addEventListener('pointerup', (e) => { if (!tap || Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 8) return; const r = board.getBoundingClientRect(), p = photoAt(e.clientX - r.left, e.clientY - r.top); if (p) openPhoto(p); });

const bin = (f) => fetch(`samples/${f}`).then((r) => { if (!r.ok) throw new Error(f); return r.arrayBuffer(); });
try {
  const load = async () => { const i = new Image(); i.src = 'samples/photos.webp'; await i.decode(); return i; };
  let vecs, words, bg; [vecs, words, bg, sampleInfo, atlas] = await Promise.all([bin('photos.bin'), bin('words.bin'), bin('background.bin'), fetch('samples/photos.json').then((r) => r.json()), load()]);
  const notes = await fetch('samples/captions.json').then((r) => r.json()).catch(() => []);
  sampleVecs = unpack(vecs); background = unpack(bg); wordVecs = unpack(words);
  WORDS.forEach((w, i) => vocab.set(w, { vec: wordVecs[i], cal: calibrate(wordVecs[i], background) }));
  const { cols, tw, th } = sampleInfo; W = board.clientWidth; H = board.clientHeight;
  photos = sampleInfo.photos.map((p, i) => makePhoto({ id: nextId++, vec: sampleVecs[i], src: atlas, sx: (i % cols) * tw, sy: Math.floor(i / cols) * th, sw: tw, sh: th, by: p.by, url: p.url, note: notes[i] }));
  fillTray(); new ResizeObserver(resize).observe(board); resize();
  const wide = W > H, first = wide ? [['dog', 0.13, 0.27], ['coffee', 0.41, 0.24], ['snow', 0.7, 0.26], ['street at night', 0.25, 0.74], ['beach', 0.55, 0.72], ['forest', 0.86, 0.7]] : [['dog', 0.27, 0.17], ['snow', 0.72, 0.3], ['coffee', 0.26, 0.5], ['beach', 0.7, 0.68], ['street at night', 0.3, 0.84]];
  first.forEach(([w, x, y], i) => setTimeout(() => addMagnet({ name: w, ...vocab.get(w), at: { x, y } }), calm.matches ? 0 : 700 + i * 350));
  window.__pm = { get photos() { return photos; }, get magnets() { return magnets; }, get piles() { return piles; }, get busy() { return running; }, get reading() { return reading; }, dot };
} catch (e) { status(`The sample photos didn't load (${e.message}). Reload to try again.`, false); }
