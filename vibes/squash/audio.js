// Court sounds, synthesised: the racket, the thud off plaster, the tick off the floor, the clang of the tin,
// shoes on lacquer, and the marker calling the score (the browser's speech, as Jonah Barrington's Squash
// had Barrington call it in 1985).
export class Sound {
  constructor() { this.on = true; this.voice = true; this.ctx = null; }
  // call from a user gesture
  wake() {
    if (this.ctx || !(window.AudioContext || window.webkitAudioContext)) { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.out = c.createDynamicsCompressor(); this.out.connect(c.destination);
    const n = c.sampleRate, buf = this.noise = c.createBuffer(1, n, n), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    // the room: a short bright slap-back, a squash court being a hard box
    const len = Math.floor(n * 0.5), ir = c.createBuffer(2, len, n);
    for (let ch = 0; ch < 2; ch++) { const q = ir.getChannelData(ch); for (let i = 0; i < len; i++) q[i] = (Math.random() * 2 - 1) * Math.exp(-i / (n * 0.09)); }
    this.verb = c.createConvolver(); this.verb.buffer = ir;
    const wet = c.createGain(); wet.gain.value = 0.22; this.verb.connect(wet); wet.connect(this.out);
  }
  burst(freq, q, dur, gain, type = 'bandpass') {
    const c = this.ctx; if (!c || !this.on) return;
    const t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true; s.loopStart = Math.random() * 0.5;
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f); f.connect(g); g.connect(this.out); g.connect(this.verb);
    s.start(t, Math.random() * 0.4); s.stop(t + dur + 0.02);
  }
  tone(freq, dur, gain, type = 'sine', to = freq) {
    const c = this.ctx; if (!c || !this.on) return;
    const t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(this.out); g.connect(this.verb);
    o.start(t); o.stop(t + dur + 0.02);
  }
  racket(speed) { const v = Math.min(1, speed / 45); this.burst(1500 + 1400 * v, 1.2, 0.05 + 0.03 * v, 0.25 + 0.6 * v); this.tone(190 + 60 * v, 0.07, 0.2 + 0.3 * v, 'triangle', 110); }
  wall(vn, front) { const v = Math.min(1, vn / 35); if (v < 0.02) return; this.tone(front ? 150 : 185, 0.09 + 0.05 * v, 0.2 + 0.75 * v, 'sine', front ? 70 : 95); this.burst(front ? 700 : 950, 0.8, 0.05, 0.08 + 0.3 * v); }
  floor(vn) { const v = Math.min(1, vn / 10); if (v < 0.04) return; this.burst(2300, 2.5, 0.035, 0.1 + 0.35 * v); this.tone(240, 0.045, 0.1 + 0.25 * v, 'sine', 150); }
  tin() { for (const [f, g] of [[412, 0.28], [733, 0.2], [1107, 0.16], [1688, 0.1], [2451, 0.06]]) this.tone(f, 0.5, g, 'square', f * 0.995); this.burst(3200, 0.7, 0.12, 0.3); }
  swish() { this.burst(900, 0.5, 0.14, 0.18); }
  squeak() { const f = 2300 + Math.random() * 1500; this.tone(f, 0.06 + Math.random() * 0.05, 0.035, 'sawtooth', f * (1.1 + Math.random() * 0.25)); }
  say(text) {
    if (!this.on || !this.voice || !window.speechSynthesis) return;
    try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = 1.08; u.pitch = 0.9; u.volume = 0.9; u.lang = 'en-GB'; speechSynthesis.speak(u); } catch (e) { /* no voices */ }
  }
}
