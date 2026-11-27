/*
 * audio.js - the three sources (microphone, a tab's or the screen's sound, a local file), each
 * turned into 16 kHz mono Float32 pieces of about 100 ms by an AudioWorklet; or, for the vocal
 * separator, into stereo pieces of about 100 ms at the context's own rate, which the separator
 * worker resamples to the 44.1 kHz its model wants.
 *
 * The AudioContext runs at the device's own rate and the worklet resamples (a box filter over each
 * output sample's span of input, then decimation): a 16 kHz context would play a file back with
 * nothing above 8 kHz, and Firefox refuses to connect a microphone to a context at another rate.
 */

const WORKLET = `
class To16k extends AudioWorkletProcessor {
  constructor(opts) {
    super();
    this.r = sampleRate / 16000; this.acc = 0; this.w = 0; this.pos = 0;
    this.out = new Float32Array(1600); this.n = 0; this.peak = 0;
    this.stereo = !!opts.processorOptions?.stereo;
    this.size = Math.round(sampleRate / 10);
    this.l = new Float32Array(this.size); this.rr = new Float32Array(this.size); this.m = 0;
  }
  // stereo pieces as they are, clipped like the mono ones
  processStereo(ch) {
    const a = ch[0], b = ch[1] || ch[0];
    for (let i = 0; i < a.length; i++) {
      this.l[this.m] = Math.max(-1, Math.min(1, a[i])); this.rr[this.m] = Math.max(-1, Math.min(1, b[i]));
      if (++this.m === this.size) {
        this.port.postMessage({ l: this.l, r: this.rr }, [this.l.buffer, this.rr.buffer]);
        this.l = new Float32Array(this.size); this.rr = new Float32Array(this.size); this.m = 0;
      }
    }
  }
  process(inputs) {
    const ch = inputs[0];
    if (!ch || !ch.length || !ch[0].length) return true;
    if (this.stereo) { this.processStereo(ch); return true; }
    const len = ch[0].length, k = ch.length;
    for (let i = 0; i < len; i++) {
      let x = 0;
      for (let c = 0; c < k; c++) x += ch[c][i];
      x /= k;
      if (x > 1) x = 1; else if (x < -1) x = -1;   // the input gain can push past full scale
      // this input sample spans [pos, pos + 1) in input time; output samples are r inputs long
      let left = 1;
      while (left > 0) {
        const room = this.r - this.w, take = Math.min(room, left);
        this.acc += x * take; this.w += take; left -= take;
        if (this.w >= this.r - 1e-9) {
          const y = this.acc / this.r;
          this.out[this.n++] = y;
          if (Math.abs(y) > this.peak) this.peak = Math.abs(y);
          this.acc = 0; this.w = 0;
          if (this.n === this.out.length) {
            this.port.postMessage({ samples: this.out, peak: this.peak }, [this.out.buffer]);
            this.out = new Float32Array(1600); this.n = 0; this.peak = 0;
          }
        }
      }
    }
    return true;
  }
}
registerProcessor('to-16k', To16k);
`;

/** The voice processing a microphone track still applies, which filters out sound from speakers. */
function processingOn(track) {
  const st = track.getSettings?.() || {};
  const names = { echoCancellation: 'echo cancelling', noiseSuppression: 'noise suppression', autoGainControl: 'auto gain', voiceIsolation: 'voice isolation' };
  return Object.keys(names).filter((k) => st[k] === true).map((k) => names[k]);
}

/**
 * Starts a source. `onSamples(Float32Array, peak)` gets 16 kHz audio; or, with `onStereo(l, r)`,
 * the stereo at the context's rate (`rate` in the result) goes there instead, for the separator.
 * `onEnd()` is called when the source ends by itself (a file played to its end, a tab share stopped
 * from the browser's bar). `gain` (a linear factor) amplifies what the models hear, not what you
 * hear from a file, and comes before the separator.
 * Returns { stop, setGain, analyser, rate, element? }: the analyser sees the amplified signal.
 */
export async function startSource(kind, { file, onSamples, onStereo, onEnd, mediaEl, gain = 1 } = {}) {
  const ctx = new AudioContext({ latencyHint: 'interactive' });
  const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
  await ctx.audioWorklet.addModule(url);
  URL.revokeObjectURL(url);
  const node = new AudioWorkletNode(ctx, 'to-16k', { channelCountMode: 'explicit', channelCount: 2, processorOptions: { stereo: !!onStereo } });
  node.port.onmessage = onStereo ? (e) => onStereo(e.data.l, e.data.r) : (e) => onSamples(e.data.samples, e.data.peak);
  // the worklet only runs while connected onwards: into a muted gain
  const mute = ctx.createGain(); mute.gain.value = 0;
  node.connect(mute).connect(ctx.destination);

  let stream = null, el = null, src, mic = null;
  if (kind === 'mic') {
    // no echo cancelling, noise suppression or gain riding: they eat music and change the voice
    const raw = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, voiceIsolation: false };
    stream = await navigator.mediaDevices.getUserMedia({ audio: raw });
    const track = stream.getAudioTracks()[0];
    // the request above is only a preference: check what the browser kept on, and ask again firmly
    if (processingOn(track).length) { try { await track.applyConstraints(raw); } catch { /* keep what we have */ } }
    mic = { label: track.label, processing: processingOn(track) };
    src = ctx.createMediaStreamSource(stream);
  } else if (kind === 'tab') {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      systemAudio: 'include', selfBrowserSurface: 'exclude', surfaceSwitching: 'include',
    });
    if (!stream.getAudioTracks().length) {
      stream.getTracks().forEach((t) => t.stop());
      await ctx.close();
      throw new Error('No sound in that share: pick a tab and turn on "Also share tab audio".');
    }
    stream.getAudioTracks()[0].addEventListener('ended', () => onEnd?.());
    src = ctx.createMediaStreamSource(new MediaStream(stream.getAudioTracks()));
  } else if (kind === 'file') {
    el = mediaEl;
    el.src = URL.createObjectURL(file);
    src = ctx.createMediaElementSource(el);
    src.connect(ctx.destination);   // you hear the file
    el.addEventListener('ended', () => onEnd?.(), { once: true });
    await el.play();
  } else throw new Error(`unknown source ${kind}`);
  const amp = ctx.createGain();
  amp.gain.value = gain;
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  src.connect(amp);
  amp.connect(node);
  amp.connect(analyser);
  await ctx.resume();

  return {
    element: el,
    analyser,
    rate: ctx.sampleRate,
    mic,
    setGain(g) { amp.gain.setTargetAtTime(g, ctx.currentTime, 0.02); },
    stop() {
      stream?.getTracks().forEach((t) => t.stop());
      if (el) { el.pause(); URL.revokeObjectURL(el.src); el.removeAttribute('src'); el.load(); }
      node.port.onmessage = null;
      ctx.close();
    },
  };
}
