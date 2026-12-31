// Finds climbing holds in a photo of a wall, and their colours. A hold is a patch of one colour that differs from the wall around it.
// Plain arithmetic on pixels: nothing to download, nothing leaves the device.
const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }), cube = (t) => (t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
export function lab(r, g, b) { r = LIN[r]; g = LIN[g]; b = LIN[b]; const x = cube((.4124 * r + .3576 * g + .1805 * b) / .9505), y = cube(.2126 * r + .7152 * g + .0722 * b), z = cube((.0193 * r + .1192 * g + .9505 * b) / 1.089); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; }

/** The word a climber would use. */
export function colourName([L, a, b]) {
  const c = Math.hypot(a, b), h = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360; if (L < 24 && c >= 6 && h > 300 && h < 350) return 'purple'; /* dark purple holds lose nearly all their colour in a photo */ if (c < 13 || (L < 22 && c < 20)) return L < 38 ? 'black' : L > 76 ? 'white' : 'grey';
  if (h < 8 || h >= 335) return L > 48 ? 'pink' : 'red'; if (h < 47) return L > 66 && c < 45 ? 'pink' : 'red'; if (h < 70) return L < 48 ? 'brown' : 'orange'; if (h < 104) return L < 45 ? 'brown' : 'yellow'; if (h < 195) return 'green'; if (h < 302) return 'blue'; return 'purple';
}
export const SWATCH = { black: '#2a2c30', white: '#f2f0ea', grey: '#8d9296', pink: '#f06fa8', red: '#d8322f', orange: '#f0802a', brown: '#8a5a34', yellow: '#f2c62e', green: '#36a058', blue: '#2f7fd6', purple: '#8450c0' };

const median = (a) => { a.sort((x, y) => x - y); return a[a.length >> 1]; };
/** The wall itself on a coarse grid: the middle colour of a wide window, taken twice so that holds and people drop out. */
function wallColour(P, w, h, cell) {
  const gw = Math.ceil(w / cell), gh = Math.ceil(h / cell), wide = Math.max(w, h) * .14, m = [0, 0, 0], B = new Float32Array(gw * gh * 3), N = new Float32Array(gw * gh), side = 21, V = [0, 1, 2].map(() => new Float32Array(side * side)), D = new Float32Array(side * side), mid = (a, n) => { const t = a.slice(0, n).sort(); return t[n >> 1]; };
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    let n = 0; for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) { const px = Math.round((x + .5) * cell + ((i + .5 * (j & 1)) / (side - 1) * 2 - 1) * wide), py = Math.round((y + .5) * cell + (j / (side - 1) * 2 - 1) * wide); if (px < 0 || py < 0 || px >= w || py >= h) continue; const o = 3 * (py * w + px); V[0][n] = P[o]; V[1][n] = P[o + 1]; V[2][n++] = P[o + 2]; }
    for (let k = 0; k < 3; k++) m[k] = mid(V[k], n); let c = 0; for (let i = 0; i < n; i++) if (Math.hypot(V[0][i] - m[0], 1.5 * (V[1][i] - m[1]), 1.5 * (V[2][i] - m[2])) < 26) { for (let k = 0; k < 3; k++) V[k][c] = V[k][i]; c++; }
    if (c > 20) for (let k = 0; k < 3; k++) m[k] = mid(V[k], c); for (let i = 0; i < c; i++) D[i] = Math.hypot(.5 * (V[0][i] - m[0]), V[1][i] - m[1], V[2][i] - m[2]); N[y * gw + x] = (c && mid(D, c)) || 1; B.set(m, 3 * (y * gw + x));
  }
  return { B, N, gw, gh };
}

/** data: RGBA of w × h pixels (about 900 on the long side). Gives patches with place, size (pixels), colour and shape. */
export function detect(data, w, h) {
  const n = w * h, P = new Float32Array(n * 3); { const raw = new Float32Array(n * 3); for (let i = 0; i < n; i++) raw.set(lab(data[4 * i], data[4 * i + 1], data[4 * i + 2]), 3 * i); blur(raw, P, w, h); }
  const cell = Math.max(8, Math.round(Math.max(w, h) / 36)), { B, N, gw, gh } = wallColour(P, w, h, cell), on = new Uint8Array(n);
  for (let y = 0; y < h; y++) { const fy = Math.max(0, Math.min(gh - 1.001, y / cell - .5)), y0 = fy | 0, ty = fy - y0, y1 = Math.min(gh - 1, y0 + 1); for (let x = 0; x < w; x++) {
    const fx = Math.max(0, Math.min(gw - 1.001, x / cell - .5)), x0 = fx | 0, tx = fx - x0, x1 = Math.min(gw - 1, x0 + 1), a = y0 * gw + x0, b = y0 * gw + x1, c = y1 * gw + x0, d = y1 * gw + x1, ta = (1 - ty) * (1 - tx), tb = (1 - ty) * tx, tc = ty * (1 - tx), td = ty * tx, mix = (A, k, s) => ta * A[s * a + k] + tb * A[s * b + k] + tc * A[s * c + k] + td * A[s * d + k], noise = mix(N, 0, 1);
    const o = 3 * (y * w + x), dL = P[o] - mix(B, 0, 3), da = P[o + 1] - mix(B, 1, 3), db = P[o + 2] - mix(B, 2, 3), dc = Math.hypot(da, db), lim = Math.max(11, 3.2 * noise);
    // a shadow on the wall is darker and a little greyer; a hold has a colour of its own, or is much darker or lighter
    if (dc > lim || dL < -Math.max(27, 6 * noise) || dL > Math.max(20, 5 * noise)) on[y * w + x] = 1;
  } }
  open(on, w, h); const seen = new Uint8Array(n), out = [], stack = new Int32Array(n), least = Math.max(28, n * .00009), most = n * .05;
  for (let s = 0; s < n; s++) {
    if (!on[s] || seen[s]) continue; let top = 0, c = 0, sx = 0, sy = 0, sL = 0, sa = 0, sb = 0, x0 = w, x1 = 0, y0 = h, y1 = 0, xx = 0, yy = 0, xy = 0; stack[top++] = s; seen[s] = 1; const px = [];
    while (top) {
      const i = stack[--top], x = i % w, y = (i / w) | 0, o = 3 * i; c++; px.push(i); sx += x; sy += y; sL += P[o]; sa += P[o + 1]; sb += P[o + 2]; xx += x * x; yy += y * y; xy += x * y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      const ma = sa / c, mb = sb / c; for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) { if (j < 0 || seen[j] || !on[j]) continue; const q = 3 * j; if (Math.hypot(P[q + 1] - ma, P[q + 2] - mb) > (c < 40 ? 40 : 24) || Math.abs(P[q] - P[o]) > 16) continue; seen[j] = 1; stack[top++] = j; }
    }
    if (c < least || c > most) continue; const bw = x1 - x0 + 1, bh = y1 - y0 + 1; if (bw > w * .3 || bh > h * .3 || c / (bw * bh) < .32) continue; if ((x0 < 2 || x1 > w - 3 || y0 < 2 || y1 > h - 3)) continue;
    const mx = sx / c, my = sy / c, vx = xx / c - mx * mx, vy = yy / c - my * my, vxy = xy / c - mx * my, d = Math.hypot((vx - vy) / 2, vxy), l1 = (vx + vy) / 2 + d, l2 = Math.max(.3, (vx + vy) / 2 - d); if (l1 / l2 > 22) continue;       // ropes, tape, edges of panels
    const full = c / (4 * Math.PI * Math.sqrt(l1 * l2)); if (full < .72) continue;                                    // legs, letters: not a filled oval
    const col = [0, 1, 2].map((k) => { const v = []; for (let i = 0; i < px.length; i += 1 + (px.length >> 8)) v.push(P[3 * px[i] + k]); return median(v); }); out.push({ x: mx, y: my, w: bw, h: bh, area: c, lab: col, colour: colourName(col), long: Math.sqrt(l1 / l2), tilt: Math.atan2(2 * vxy, vx - vy) / 2 * -180 / Math.PI });
  }
  return merge(out);
}
/** Light and dark sides of one hold can fall apart: join patches of like colour whose boxes overlap. */
function merge(L) {
  L.sort((a, b) => b.area - a.area); const out = []; for (const p of L) { const q = out.find((o) => Math.abs(o.x - p.x) < (o.w + p.w) * .42 && Math.abs(o.y - p.y) < (o.h + p.h) * .42); if (!q) { out.push(p); continue; } if (Math.hypot(q.lab[1] - p.lab[1], q.lab[2] - p.lab[2]) > 30) { continue; } const x0 = Math.min(q.x - q.w / 2, p.x - p.w / 2), x1 = Math.max(q.x + q.w / 2, p.x + p.w / 2), y0 = Math.min(q.y - q.h / 2, p.y - p.h / 2), y1 = Math.max(q.y + q.h / 2, p.y + p.h / 2), a = q.area + p.area; q.x = (q.x * q.area + p.x * p.area) / a; q.y = (q.y * q.area + p.y * p.area) / a; q.w = x1 - x0; q.h = y1 - y0; q.area = a; } return out;
}
function blur(A, O, w, h) { const T = new Float32Array(A.length), K = [.25, .5, .25]; for (const [S, D, dx] of [[A, T, 1], [T, O, 0]]) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) { let v = 0; for (let k = -1; k < 2; k++) { const X = dx ? Math.max(0, Math.min(w - 1, x + k)) : x, Y = dx ? y : Math.max(0, Math.min(h - 1, y + k)); v += K[k + 1] * S[3 * (Y * w + X) + c]; } D[3 * (y * w + x) + c] = v; } }
/** Takes away specks and hairlines, then closes small gaps. */
function open(M, w, h) { const pass = (grow) => { const S = M.slice(); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, s = S[i - 1] + S[i + 1] + S[i - w] + S[i + w]; if (grow) { if (!S[i] && s > 0) M[i] = 1; } else if (S[i] && s < 4) M[i] = 0; } }; pass(false); pass(true); pass(true); pass(false); }

/** Patches in parts of the picture (0 to 1) become holds of a wall that is so many metres wide and high. */
export function toHold(p, wall, id) {
  const w = p.w * wall.width, h = p.h * wall.height, big = Math.max(w, h), upright = p.long > 1.6 && Math.abs(p.tilt) > 55; return { id, u: +((p.x - .5) * wall.width).toFixed(3), v: +((1 - p.y) * wall.height).toFixed(3), kind: big < .075 ? 'foot' : upright ? 'pinch' : 'jug', dir: 90, size: +Math.max(.6, Math.min(2, big / (big < .075 ? .07 : .17))).toFixed(1), colour: p.colour };
}
/** A first guess for start and top: the highest hold, and the lowest one or two for the hands that leave room for the feet. */
export function ends(holds) {
  const hand = holds.filter((h) => h.kind !== 'foot').sort((a, b) => a.v - b.v); if (hand.length < 2) return { start: [], top: null }; const top = hand.at(-1), room = (h) => holds.some((x) => x !== h && h.v - x.v > .75 && Math.hypot(h.u - x.u, h.v - x.v) < 1.6), first = hand.find((h) => h !== top && h.v > .9 && room(h)) || hand.find((h) => h !== top && h.v > .9) || hand[0], mate = hand.filter((h) => h !== first && h !== top && Math.abs(h.v - first.v) < .3 && Math.abs(h.u - first.u) < .9).sort((a, b) => Math.abs(a.v - first.v) - Math.abs(b.v - first.v))[0];
  return { start: [first, mate].filter(Boolean).sort((a, b) => a.u - b.u).map((h) => h.id), top: top.id };
}
