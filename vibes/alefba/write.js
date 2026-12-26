// write.js - judging handwriting against the letter's own shape in the font. No DOM: masks in,
// a score out. A mask is a Uint8Array of w*h, non-zero where there is ink.

// connected parts of a mask, largest first: the body of a letter and each of its dots
export function parts(mask, w, h, min = 6) {
  const seen = new Uint8Array(mask.length), out = [];
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || seen[s]) continue;
    const px = [s]; seen[s] = 1;
    for (let i = 0; i < px.length; i++) {
      const p = px[i], x = p % w, y = (p / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy, q = Y * w + X;
        if (X >= 0 && Y >= 0 && X < w && Y < h && mask[q] && !seen[q]) { seen[q] = 1; px.push(q); }
      }
    }
    if (px.length >= min) out.push(px);
  }
  return out.sort((a, b) => b.length - a.length);
}

// glyph: the letter; glyphFat: the letter grown by the tolerance; ink: the thin pen line;
// inkFat: the pen line grown by the tolerance.
//   covered: how much of each part of the letter the pen passed near
//   onLine:  how much of the pen line lies near the letter
//   gap:     the largest piece of the letter left out, such as the second stroke of گ
//   extra:   marks that belong to no part of it, such as a dot too many
export function judge({ glyph, glyphFat, ink, inkFat, w, h }) {
  let total = 0, on = 0;
  for (let i = 0; i < ink.length; i++) if (ink[i]) { total++; if (glyphFat[i]) on++; }
  if (!total) return { ok: false, score: 0, why: 'empty' };
  const covered = parts(glyph, w, h).map((px) => px.reduce((s, p) => s + (inkFat[p] ? 1 : 0), 0) / px.length);
  const onLine = on / total, body = covered[0] ?? 0, missing = covered.slice(1).filter((c) => c < 0.6).length;
  const area = glyph.reduce((s, v) => s + (v ? 1 : 0), 0), left = glyph.map((v, i) => (v && !inkFat[i] ? 1 : 0));
  const gap = (parts(left, w, h)[0]?.length || 0) / area;
  const extra = parts(ink, w, h, 1).filter((px) => px.reduce((s, p) => s + (glyphFat[p] ? 1 : 0), 0) < px.length * 0.4).length;
  const score = Math.round(100 * Math.min(body, onLine) * (1 - missing / Math.max(1, covered.length)));
  const why = body < 0.8 ? 'short' : missing ? 'dots' : gap > 0.05 ? 'short' : extra ? 'extra' : onLine < 0.75 ? 'stray' : '';
  return { ok: !why, score, why, covered, onLine, missing, gap, extra };
}

// move and scale strokes ([[x,y],...]) so their box matches `box` {x,y,w,h}: for writing from memory
export function fit(strokes, box) {
  const xs = strokes.flat().map((p) => p[0]), ys = strokes.flat().map((p) => p[1]);
  if (!xs.length) return strokes;
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = Math.max(box.w, box.h) / Math.max(x1 - x0, y1 - y0, 1);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, CX = box.x + box.w / 2, CY = box.y + box.h / 2;
  return strokes.map((s) => s.map(([x, y]) => [CX + (x - cx) * k, CY + (y - cy) * k]));
}
