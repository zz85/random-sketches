/*
 * separator.js - takes the singing (or talking) out of the music, as it streams, with Kim Vocal 2,
 * an MDX-Net model from Ultimate Vocal Remover (uddompang/kamvox-voice-separator, MIT). Shared by
 * separator-worker.js (ONNX Runtime Web) and tools/check_node.mjs (onnxruntime-node).
 *
 * The model works on a spectrogram of 44.1 kHz stereo: a torch.stft-style STFT (n_fft 7680, hop
 * 1024, periodic Hann, centred with reflect padding), bins 3..3071 as real and imaginary parts of
 * each channel, [1, 4, 3072, frames]. It predicts the vocals' spectrogram; the inverse STFT, times
 * 1.009, is the vocals.
 *
 * Streaming: windows of FRAMES frames ((FRAMES - 1) * 1024 samples, 1.46 s at 64) slide along the
 * audio; of each window only the middle is kept, MARGIN samples in from either end, where the model
 * has heard enough on both sides, and neighbouring middles are crossfaded over FADE samples. So a
 * sample comes out (window - MARGIN) after it went in, about 1.2 s, plus the time the model takes.
 * The vocals come out at 16 kHz mono, through a windowed-sinc low-pass.
 */

export const SR_IN = 44100;
export const SR_OUT = 16000;
export const N_FFT = 7680, HOP = 1024, DIM_F = 3072, COMPENSATE = 1.009;

// ---------- FFT of any length (Bluestein over a power-of-two FFT) ----------

function fft2(re, im, inverse) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (inverse ? 2 : -2) * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a), h = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < h; k++) {
        const p = i + k, q = p + h;
        const xr = re[q] * cr - im[q] * ci, xi = re[q] * ci + im[q] * cr;
        re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

/** Forward DFT of length n, in place on (re, im). */
export function makeDft(n) {
  let m = 1; while (m < 2 * n - 1) m <<= 1;
  const cr = new Float64Array(n), ci = new Float64Array(n);   // exp(-i pi k^2 / n)
  for (let k = 0; k < n; k++) { const a = -Math.PI * ((k * k) % (2 * n)) / n; cr[k] = Math.cos(a); ci[k] = Math.sin(a); }
  const br = new Float64Array(m), bi = new Float64Array(m);
  for (let k = 0; k < n; k++) { br[k] = cr[k]; bi[k] = -ci[k]; if (k) { br[m - k] = cr[k]; bi[m - k] = -ci[k]; } }
  fft2(br, bi, false);
  const ar = new Float64Array(m), ai = new Float64Array(m);
  return (re, im) => {
    ar.fill(0); ai.fill(0);
    for (let k = 0; k < n; k++) { ar[k] = re[k] * cr[k] - im[k] * ci[k]; ai[k] = re[k] * ci[k] + im[k] * cr[k]; }
    fft2(ar, ai, false);
    for (let k = 0; k < m; k++) { const r = ar[k] * br[k] - ai[k] * bi[k]; ai[k] = ar[k] * bi[k] + ai[k] * br[k]; ar[k] = r; }
    fft2(ar, ai, true);
    for (let k = 0; k < n; k++) {
      const r = ar[k] / m, i = ai[k] / m;
      re[k] = r * cr[k] - i * ci[k]; im[k] = r * ci[k] + i * cr[k];
    }
  };
}

// ---------- the model's STFT and its inverse, both channels at once (as L + iR) ----------

const HANN = Float64Array.from({ length: N_FFT }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N_FFT));
let dft = null;

/** [1, 4, DIM_F, frames] spectrogram of a window of L, R samples (length (frames - 1) * HOP). */
export function stft(l, r, frames) {
  dft ??= makeDft(N_FFT);
  const len = l.length, pad = N_FFT / 2;
  const at = (x, i) => { i -= pad; if (i < 0) i = -i; else if (i >= len) i = 2 * (len - 1) - i; return x[i]; };   // reflect
  const out = new Float32Array(4 * DIM_F * frames);
  const re = new Float64Array(N_FFT), im = new Float64Array(N_FFT);
  const plane = DIM_F * frames;
  for (let f = 0; f < frames; f++) {
    const s = f * HOP;
    for (let i = 0; i < N_FFT; i++) { re[i] = at(l, s + i) * HANN[i]; im[i] = at(r, s + i) * HANN[i]; }
    dft(re, im);
    for (let k = 3; k < DIM_F; k++) {
      const j = (N_FFT - k) % N_FFT;
      // L = (X_k + conj X_-k) / 2, R = (X_k - conj X_-k) / 2i
      const o = k * frames + f;
      out[o] = (re[k] + re[j]) / 2;
      out[plane + o] = (im[k] - im[j]) / 2;
      out[2 * plane + o] = (im[k] + im[j]) / 2;
      out[3 * plane + o] = -(re[k] - re[j]) / 2;
    }
  }
  return out;
}

/** The inverse of stft, times COMPENSATE: { l, r } of (frames - 1) * HOP samples. */
export function istft(spec, frames) {
  dft ??= makeDft(N_FFT);
  const len = (frames - 1) * HOP, pad = N_FFT / 2, total = len + N_FFT;
  const yl = new Float64Array(total), yr = new Float64Array(total), wsum = new Float64Array(total);
  const re = new Float64Array(N_FFT), im = new Float64Array(N_FFT);
  const plane = DIM_F * frames;
  for (let f = 0; f < frames; f++) {
    // X = L + iR for each bin, with the Hermitian halves filled in; the inverse DFT via conj(DFT(conj X)) / N
    re.fill(0); im.fill(0);
    for (let k = 3; k < DIM_F; k++) {
      const o = k * frames + f;
      const lr = spec[o], li = spec[plane + o], rr = spec[2 * plane + o], ri = spec[3 * plane + o];
      re[k] = lr - ri; im[k] = li + rr;                      // L + iR at k
      const j = N_FFT - k;
      re[j] = lr + ri; im[j] = -li + rr;                     // conj(L) + i conj(R) at -k
    }
    for (let i = 0; i < N_FFT; i++) im[i] = -im[i];
    dft(re, im);
    const s = f * HOP;
    for (let i = 0; i < N_FFT; i++) {
      const w = HANN[i];
      yl[s + i] += (re[i] / N_FFT) * w;
      yr[s + i] += (-im[i] / N_FFT) * w;
      wsum[s + i] += w * w;
    }
  }
  const l = new Float32Array(len), r = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const w = wsum[i + pad] > 1e-8 ? COMPENSATE / wsum[i + pad] : 0;
    l[i] = yl[i + pad] * w; r[i] = yr[i + pad] * w;
  }
  return { l, r };
}

// ---------- resampling: 44.1 kHz to 16 kHz, and the device's rate to 44.1 kHz ----------

const TAPS = 24;   // the filter's half-width in input samples
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
export class Resampler {
  constructor(from = SR_IN, to = SR_OUT) {
    // a Hann-windowed sinc low-pass at 92.5% of the lower rate's Nyquist (7.4 kHz for 16 kHz)
    const CUT = 0.4625 * Math.min(from, to) / from;   // in cycles per input sample
    this.ratio = from / to; this.buf = new Float32Array(0); this.base = 0; this.j = 0;
    // output sample j sits at input time j * from / to, so its taps repeat every to / gcd samples:
    // one row of normalised weights per phase, worked out once
    const g = gcd(from, to);
    this.num = from / g; this.phases = to / g;
    this.w = Array.from({ length: this.phases }, (_, j) => {
      const c = j * this.ratio, i0 = Math.floor(c), w = new Float32Array(2 * TAPS);
      let ws = 0;
      for (let k = 0; k < 2 * TAPS; k++) {
        const t = c - (i0 - TAPS + 1 + k);
        w[k] = (0.5 + 0.5 * Math.cos(Math.PI * t / TAPS)) * (t === 0 ? 2 * CUT : Math.sin(2 * Math.PI * CUT * t) / (Math.PI * t));
        ws += w[k];
      }
      for (let k = 0; k < 2 * TAPS; k++) w[k] /= ws;
      return w;
    });
  }
  /** Adds input samples; returns the output samples now computable. */
  push(x) {
    const b = new Float32Array(this.buf.length + x.length); b.set(this.buf); b.set(x, this.buf.length); this.buf = b;
    const out = [];
    for (;;) {
      const i0 = Math.floor(this.j * this.num / this.phases);   // exact in integers
      if (i0 + TAPS >= this.base + this.buf.length) break;
      const w = this.w[this.j % this.phases], o = i0 - TAPS + 1 - this.base;
      let s = 0;
      for (let k = 0; k < 2 * TAPS; k++) { const q = o + k; if (q >= 0) s += this.buf[q] * w[k]; }
      out.push(s);
      this.j++;
    }
    const keep = Math.floor(this.j * this.num / this.phases) - TAPS - this.base;
    if (keep > 0) { this.buf = this.buf.slice(keep); this.base += keep; }
    return Float32Array.from(out);
  }
}

// ---------- streaming separation ----------

/**
 * Feed it 44.1 kHz stereo with push(l, r); end() at the end of the audio. Each call of step() runs
 * the model on the next window if its audio is in, and returns the 16 kHz mono vocals that are now
 * finished (or null when it is waiting for audio).
 * `run(spec, frames)` runs the model: Float32Array [1, 4, DIM_F, frames] in, the same shape out.
 */
export class Separator {
  constructor(run, { frames = 64, margin = 0.3, fade = 0.03 } = {}) {
    this.run = run;
    this.frames = frames;
    this.len = (frames - 1) * HOP;
    this.margin = Math.round(margin * SR_IN);
    this.fade = 2 * Math.round(fade * SR_IN / 2);   // even, so half of it is a whole sample
    this.step_ = this.len - 2 * this.margin;
    this.l = new Float32Array(0); this.r = new Float32Array(0); this.base = 0;   // input, absolute index of l[0]
    this.p = -this.margin;       // the next window's first sample
    this.done = 0;               // the output is final before this sample
    this.tail = null;            // the last window's fade-out, overlapping the next window's fade-in
    this.ended = false;
    this.rs = new Resampler();
  }

  push(l, r) {
    const cat = (a, b) => { const c = new Float32Array(a.length + b.length); c.set(a); c.set(b, a.length); return c; };
    this.l = cat(this.l, l); this.r = cat(this.r, r ?? l);
  }
  end() { this.ended = true; }
  get available() { return this.base + this.l.length; }
  /** Seconds of input not yet separated. */
  get behind() { return (this.available - this.done) / SR_IN; }
  get finished() { return this.ended && this.done >= this.available; }

  read(x, a, b) {
    const out = new Float32Array(b - a);
    const lo = Math.max(a, this.base), hi = Math.min(b, this.available);
    if (hi > lo) out.set(x.subarray(lo - this.base, hi - this.base), lo - a);
    return out;
  }

  async step() {
    if (this.finished) return null;
    const p = this.p, end = p + this.len;
    if (end > this.available && !this.ended) return null;
    const l = this.read(this.l, p, end), r = this.read(this.r, p, end);
    const spec = await this.run(stft(l, r, this.frames), this.frames);
    const v = istft(spec, this.frames);
    // keep [margin - fade/2, len - margin + fade/2) of the window, fading in and out over `fade`
    const a = this.margin - this.fade / 2, b = this.len - this.margin + this.fade / 2;
    const mono = new Float32Array(b - a);
    for (let i = 0; i < mono.length; i++) mono[i] = 0.5 * (v.l[a + i] + v.r[a + i]);
    if (this.tail) for (let i = 0; i < this.fade; i++) { const g = (i + 0.5) / this.fade; mono[i] = mono[i] * g + this.tail[i] * (1 - g); }
    // the last window keeps its fade-out too: nothing comes after it
    const last = this.ended && end - this.margin >= this.available;
    const out = last ? mono : mono.subarray(0, mono.length - this.fade);
    this.tail = mono.slice(mono.length - this.fade);
    let start = p + a, keep = out;
    if (start < 0) { keep = out.subarray(-start); start = 0; }   // the first window starts before the audio
    if (last) keep = keep.subarray(0, Math.max(0, this.available - start));
    this.done = start + keep.length;
    this.p += this.step_;
    // forget input no window will read again
    const drop = Math.min(this.p - this.base, this.l.length);   // never past the input's end, which would move available
    if (drop > 0) { this.l = this.l.slice(drop); this.r = this.r.slice(drop); this.base += drop; }
    let out16 = this.rs.push(keep);
    if (last) {
      // the resampler's last samples, then exactly as many as the input's length makes
      this.done = this.available;
      out16 = cat16(out16, this.rs.push(new Float32Array(2 * TAPS + 2)));
      const want = Math.round(this.available * SR_OUT / SR_IN) - (this.rs.j - out16.length);
      out16 = out16.subarray(0, Math.max(0, want));
    }
    return out16;
  }
}

const cat16 = (a, b) => { const c = new Float32Array(a.length + b.length); c.set(a); c.set(b, a.length); return c; };
