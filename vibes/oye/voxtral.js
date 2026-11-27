/*
 * voxtral.js - streaming transcription with Voxtral Mini 4B Realtime (Transformers.js), shared by
 * voxtral-worker.js (WebGPU in the browser) and tools/check_node.mjs (CPU in Node).
 *
 * Audio arrives in an AudioBuffer16k (16 kHz mono). Transcription runs in sessions: each session is
 * one model.generate() over a stream of mel chunks, as in Mistral's WebGPU demo. A session ends after
 * MIN_SESSION_S at the next quiet chunk, or at MAX_SESSION_S: the encoder and decoder caches in
 * Transformers.js grow with every token, so a session can't run for ever. At its end the session is
 * fed FLUSH_TOKENS tokens of silence, so the words still inside the model's 480 ms delay come out,
 * and the next session starts at the first sample the last one didn't read. No audio is read twice
 * or skipped.
 *
 * Text comes back through onText({ text, t, session }) as it is decoded: `text` is the new part of
 * the transcript, `t` the audio time (seconds from the first sample) it belongs to.
 */

export const SR = 16000;
export const TOKEN_S = 0.08;           // one text token per 80 ms of audio
export const FLUSH_TOKENS = 17;        // delay (6) + 1 + Transformers.js' offline buffer (10)
export const MIN_SESSION_S = 20;
export const MAX_SESSION_S = 45;
const MAX_BATCH_TOKENS = 25;           // at most 2 s of audio in one chunk when catching up

/** A growing 16 kHz buffer addressed by absolute sample index; old samples can be dropped. */
export class AudioBuffer16k {
  constructor() { this.buf = new Float32Array(SR * 30); this.base = 0; this.n = 0; this.ended = false; }
  /** Absolute index one past the last sample. */
  get length() { return this.base + this.n; }
  push(samples) {
    if (this.n + samples.length > this.buf.length) {
      const next = new Float32Array(Math.max(this.buf.length * 2, this.n + samples.length));
      next.set(this.buf.subarray(0, this.n));
      this.buf = next;
    }
    this.buf.set(samples, this.n);
    this.n += samples.length;
  }
  /** Samples [a, b) as a new array; samples before `base` or after the end read as silence. */
  slice(a, b) {
    const out = new Float32Array(Math.max(0, b - a));
    const lo = Math.max(a, this.base), hi = Math.min(b, this.length);
    if (hi > lo) out.set(this.buf.subarray(lo - this.base, hi - this.base), lo - a);
    return out;
  }
  /** Forget the samples before absolute index `at`. */
  drop(at) {
    const k = Math.min(Math.max(0, at - this.base), this.n);
    if (k === 0) return;
    this.buf.copyWithin(0, k, this.n);
    this.n -= k; this.base += k;
  }
}

const rms = (a) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * a[i]; return Math.sqrt(s / Math.max(1, a.length)); };

/**
 * Runs sessions until shouldStop() is true or the audio has ended and been read.
 * @param {object} o
 * @param {any} o.model VoxtralRealtimeForConditionalGeneration
 * @param {any} o.processor VoxtralRealtimeProcessor
 * @param {any} o.BaseStreamer Transformers.js BaseStreamer
 * @param {AudioBuffer16k} o.audio
 * @param {() => boolean} o.shouldStop  stop now: the current session is flushed, then the run ends
 * @param {(e: {text: string, t: number, session: number}) => void} o.onText
 * @param {(e: object) => void} [o.onStatus] session start / end, lag
 * @param {(ms: number) => Promise<void>} [o.wait]
 */
export async function runVoxtral(o) {
  const { model, processor, audio } = o;
  const wait = o.wait || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const fe = processor.feature_extractor;
  const { hop_length, n_fft } = fe.config;
  const winHalf = Math.floor(n_fft / 2);
  const samplesPerTok = processor.audio_length_per_tok * hop_length;
  const firstLen = processor.num_samples_first_audio_chunk;
  const chunkLen = processor.num_samples_per_audio_chunk;
  const tokenizer = processor.tokenizer;
  const special = new Set(tokenizer.all_special_ids.map(BigInt));

  let from = 0;   // absolute sample where the next session starts
  let session = 0;
  let level = 0.02;   // running loudness, for "quiet" relative to what this source is like
  const stopNow = () => o.shouldStop() || (audio.ended && audio.length <= from);

  while (!stopNow()) {
    // wait for the first chunk (or the end of the audio, padded with silence)
    while (audio.length < from + firstLen && !o.shouldStop() && !audio.ended) await wait(40);
    if (stopNow()) break;
    const s = from;
    session++;
    let realEnd = Infinity;   // session-relative sample after which the session reads silence
    const read = (a, b) => {
      const out = audio.slice(s + a, s + Math.min(b, realEnd));
      if (out.length < b - a) { const pad = new Float32Array(b - a); pad.set(out); return pad; }
      return out;
    };
    const first = await processor(read(0, firstLen), { is_streaming: true, is_first_audio_chunk: true });
    o.onStatus?.({ type: 'session', session, t: s / SR });

    async function* features() {
      yield first.input_features;
      let mel = processor.num_mel_frames_first_audio_chunk;
      let start = mel * hop_length - winHalf;
      for (;;) {
        const covered = mel * hop_length;   // samples the mel frames so far stand for
        const age = covered / SR;
        if (o.shouldStop() || age >= MAX_SESSION_S) realEnd = covered;
        // the audio has ended short of another whole chunk: the rest goes in with the flush
        else if (audio.ended && s + start + chunkLen > audio.length) realEnd = Math.max(covered, audio.length - s);
        if (realEnd !== Infinity) {
          // the flush: silence for the words still in the delay, then the stream ends
          const f = await processor(read(start, start + chunkLen + (FLUSH_TOKENS - 1) * samplesPerTok), { is_streaming: true, is_first_audio_chunk: false });
          yield f.input_features;
          return;
        }
        const need = s + start + chunkLen;
        while (audio.length < need && !o.shouldStop() && !audio.ended) await wait(20);
        if (o.shouldStop() || audio.length < need) continue;   // ends on the next pass
        let end = start + chunkLen;   // read every whole token available, to catch up after a slow step
        const cap = Math.min(start + chunkLen + MAX_BATCH_TOKENS * samplesPerTok, MAX_SESSION_S * SR + chunkLen);
        while (s + end + samplesPerTok <= audio.length && end + samplesPerTok <= cap) end += samplesPerTok;
        const samples = read(start, end);
        const r = rms(samples.subarray(winHalf));
        level = r > level ? level + 0.2 * (r - level) : level + 0.02 * (r - level);
        const f = await processor(samples, { is_streaming: true, is_first_audio_chunk: false });
        yield f.input_features;
        mel += f.input_features.dims[2];
        start = mel * hop_length - winHalf;
        o.onStatus?.({ type: 'lag', lag: (audio.length - (s + mel * hop_length)) / SR });
        // a quiet chunk after MIN_SESSION_S is a good place to end the session
        if (age >= MIN_SESSION_S && r < Math.max(0.004, 0.3 * level)) realEnd = mel * hop_length;
      }
    }

    let tokens = [];
    let printed = 0;
    let prompt = true;
    let k = 0;   // generated tokens so far
    const emit = () => {
      if (!tokens.length) return;
      // a character split across tokens decodes as U+FFFD until its last byte comes
      const text = tokenizer.decode(tokens, { skip_special_tokens: true }).replace(/\uFFFD+$/, '');
      if (text.length > printed) {
        o.onText({ text: text.slice(printed), t: s / SR + (k + 1) * TOKEN_S, session });
        printed = text.length;
      }
    };
    const streamer = new (class extends o.BaseStreamer {
      put(value) {
        if (prompt) { prompt = false; return; }
        const ids = value[0];
        k += ids.length;
        if (ids.length === 1 && special.has(ids[0])) return;
        tokens = tokens.concat(ids);
        emit();
      }
      end() { emit(); }
    })();

    await model.generate({ input_ids: first.input_ids, input_features: features(), max_new_tokens: Math.ceil(MAX_SESSION_S / TOKEN_S) + 64, streamer });
    from = s + (realEnd === Infinity ? Math.floor(k * samplesPerTok) : realEnd);
    o.onStatus?.({ type: 'session-end', session, t: from / SR });
    audio.drop(from - SR);   // keep a second before the next start
  }
  o.onStatus?.({ type: 'done' });
}
