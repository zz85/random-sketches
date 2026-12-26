// pad.js - the writing pad: a letter or word to trace, or to write from memory.
import { judge, fit } from './write.js';
import { h } from './dom.js';

const FONT = (px) => `400 ${px}px "Noto Sans Georgian"`;
const RIVAL = { მ: 'ნ', ნ: 'მ' };                                            // letters alike enough to pass for each other
const WORK = 220;                                                            // the judging masks are this wide

export function writingPad(text, { onDone, onTry } = {}) {
  const canvas = h('canvas', { class: 'pad', 'aria-label': `Write ${text}` });
  const msg = h('p', { class: 'padmsg', 'aria-live': 'polite' });
  const g = canvas.getContext('2d');
  let W = 0, H = 0, px = 100, bx = 0, by = 0, box, strokes = [], pen = null, memory = false, result = null, anim = 0, tries = 0;

  const css = (v) => getComputedStyle(canvas).getPropertyValue(v).trim();
  const glyph = (c, k, fat = 0) => {
    c.save(); c.scale(k, k); c.font = FONT(px); c.textAlign = 'left'; c.lineJoin = 'round'; c.fillText(text, bx, by);
    if (fat) { c.lineWidth = fat * 2; c.strokeStyle = c.fillStyle; c.strokeText(text, bx, by); }
    c.restore();
  };
  const line = (c, ss, width, k = 1) => {
    c.save(); c.scale(k, k); c.lineWidth = width; c.lineCap = c.lineJoin = 'round';
    for (const s of ss) { c.beginPath(); c.moveTo(...s[0]); if (s.length === 1) c.lineTo(s[0][0] + 0.1, s[0][1]); for (const p of s.slice(1)) c.lineTo(...p); c.stroke(); }
    c.restore();
  };
  const tol = () => Math.max(9, Math.max(box.w, box.h) * 0.065);

  function layout() {
    const r = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    if (!r.width) return;
    if (W && Math.abs(r.width - W) > 1) strokes = [];
    W = r.width; H = r.height; canvas.width = W * dpr; canvas.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.font = FONT(100); g.textAlign = 'left';
    const m = g.measureText(text), mw = m.actualBoundingBoxLeft + m.actualBoundingBoxRight, mh = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    px = 100 * Math.min((W * 0.74) / mw, (H * 0.62) / mh, 3.4);
    const k = px / 100;
    box = { w: mw * k, h: mh * k }; box.x = (W - box.w) / 2; box.y = (H - box.h) / 2;
    bx = box.x + m.actualBoundingBoxLeft * k; by = box.y + m.actualBoundingBoxAscent * k;
    draw();
  }
  function draw(reveal = 1) {
    if (!W) return;
    g.clearRect(0, 0, W, H);
    g.strokeStyle = css('--line'); g.lineWidth = 1; g.setLineDash([4, 6]); g.beginPath(); g.moveTo(16, by); g.lineTo(W - 16, by); g.stroke(); g.setLineDash([]);
    if (!memory || result) { g.fillStyle = css('--guide'); glyph(g, 1); }
    if (reveal < 1) {                                                          // "watch": uncovered from left to right
      g.save(); g.beginPath(); g.rect(0, 0, box.x + box.w * reveal + 4, H); g.clip(); g.fillStyle = css('--blue'); glyph(g, 1); g.restore();
    }
    g.strokeStyle = result ? css(result.ok ? '--good' : '--bad') : css('--ink'); line(g, strokes, Math.max(7, px * 0.05));
  }
  // how badly the strokes fit another letter, laid out on the pad the way it would be itself
  function misfit(other, ink, inkFat, t) {
    g.font = FONT(100); const m = g.measureText(other), w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight, ht = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    const q = Math.min((W * 0.74) / w, (H * 0.62) / ht, 3.4), x = box.x + box.w / 2 - (w * q) / 2 + m.actualBoundingBoxLeft * q, y = box.y + box.h / 2 - (ht * q) / 2 + m.actualBoundingBoxAscent * q;
    const paint = (fat) => (c, k) => { c.scale(k, k); c.font = FONT(100 * q); c.lineJoin = 'round'; c.fillText(other, x, y); if (fat) { c.lineWidth = fat * 2; c.strokeText(other, x, y); } };
    const a = mask(paint(0)), r = judge({ glyph: a.m, glyphFat: mask(paint(t)).m, ink, inkFat, w: a.w, h: a.h });
    return r.gap + 1 - r.onLine;
  }
  const mask = (paint) => {
    const k = WORK / W, w = WORK, hh = Math.round(H * k), c = document.createElement('canvas'); c.width = w; c.height = hh;
    const x = c.getContext('2d', { willReadFrequently: true }); paint(x, k);
    const d = x.getImageData(0, 0, w, hh).data, m = new Uint8Array(w * hh);
    for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 100 ? 1 : 0;
    return { m, w, h: hh };
  };
  function check() {
    if (!strokes.length) { msg.textContent = 'Write it here first.'; return; }
    if (memory) strokes = fit(strokes, box);
    const t = tol() * (memory ? 1.5 : 1);
    const a = mask((c, k) => glyph(c, k)), b = mask((c, k) => glyph(c, k, t)), i = mask((c, k) => line(c, strokes, 3 / k, k)), f = mask((c, k) => line(c, strokes, t * 2 + px * 0.05, k));
    result = judge({ glyph: a.m, glyphFat: b.m, ink: i.m, inkFat: f.m, w: a.w, h: a.h });
    const rival = result.ok && RIVAL[text];
    if (rival && misfit(rival, i.m, f.m, t) + 0.03 < result.gap + 1 - result.onLine) result = { ...result, ok: false, why: 'rival' };
    tries++; draw();
    msg.textContent = result.ok ? (memory ? 'From memory, well written.' : 'Well written.')
      : { short: 'Part of it is missing. Follow the whole shape.', dots: `Nearly: ${result.missing === 1 ? 'one part is' : 'some parts are'} missing.`, extra: 'There is a mark that doesn’t belong to it.', rival: `That looks more like ${rival}.`, stray: 'The line wanders off. Try once more, slower.' }[result.why];
    onTry?.(result);
    if (result.ok) onDone?.({ tries, memory });
  }
  function clear() { cancelAnimationFrame(anim); strokes = []; result = null; msg.textContent = ''; draw(); }
  function watch() {
    clear(); const t0 = performance.now(), ms = 900 + 250 * [...text].length;
    const step = (t) => { const p = Math.min(1, (t - t0) / ms); draw(p < 1 ? Math.max(0, p) : 1); if (p < 1) anim = requestAnimationFrame(step); };
    anim = requestAnimationFrame(step); msg.textContent = 'Follow the shape in one line if you can.';
  }
  const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  canvas.addEventListener('pointerdown', (e) => { if (pen !== null) return; e.preventDefault(); if (result) clear(); cancelAnimationFrame(anim); pen = e.pointerId; try { canvas.setPointerCapture(pen); } catch { /* synthetic */ } strokes.push([at(e)]); draw(); });
  canvas.addEventListener('pointermove', (e) => { if (e.pointerId !== pen) return; const evs = e.getCoalescedEvents?.() || []; for (const x of evs.length ? evs : [e]) strokes.at(-1).push(at(x)); draw(); });
  for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, (e) => { if (e.pointerId === pen) pen = null; });

  const memBtn = h('button', { class: 'soft', 'aria-pressed': 'false', onclick: () => { memory = !memory; memBtn.setAttribute('aria-pressed', memory); clear(); } }, 'From memory');
  const el = h('div', { class: 'padwrap' }, canvas, msg,
    h('div', { class: 'padtools' }, h('button', { class: 'soft', onclick: watch }, 'Watch'), h('button', { class: 'soft', onclick: clear }, 'Clear'), memBtn, h('button', { class: 'primary', id: 'padCheck', onclick: check }, 'Check')));
  const ro = new ResizeObserver(layout); ro.observe(canvas);
  document.fonts.load(FONT(100), text).then(layout);
  return { el, clear, check, geometry: () => ({ box, W, H, px, bx, by }), destroy: () => { ro.disconnect(); cancelAnimationFrame(anim); } };
}
