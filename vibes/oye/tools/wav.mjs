// WAV files for the Node tools: 16-bit PCM or 32-bit float in, any rate and channel count; 16-bit mono out.
import fs from 'fs';

/** { sr, channels: [Float32Array, ...] } of a WAV file. */
export function readWav(file) {
  const b = fs.readFileSync(file);
  let p = 12, data = null, fmt = null;
  while (p + 8 <= b.length) {
    const id = b.toString('ascii', p, p + 4), n = b.readUInt32LE(p + 4);
    if (id === 'fmt ') fmt = { tag: b.readUInt16LE(p + 8), ch: b.readUInt16LE(p + 10), sr: b.readUInt32LE(p + 12), bits: b.readUInt16LE(p + 22) };
    if (id === 'data') data = b.subarray(p + 8, Math.min(b.length, p + 8 + n));
    p += 8 + n + (n & 1);
  }
  if (!fmt || !data) throw new Error(`${file}: not a WAV file`);
  const float = fmt.bits === 32 && (fmt.tag === 3 || fmt.tag === 0xfffe);
  if (fmt.bits !== 16 && !float) throw new Error(`${file}: need 16-bit PCM or 32-bit float`);
  const step = fmt.bits / 8, n = Math.floor(data.length / (step * fmt.ch));
  const channels = Array.from({ length: fmt.ch }, () => new Float32Array(n));
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < fmt.ch; c++) {
      const o = (i * fmt.ch + c) * step;
      channels[c][i] = float ? data.readFloatLE(o) : data.readInt16LE(o) / 32768;
    }
  }
  return { sr: fmt.sr, channels };
}

/** Writes mono Float32 samples as a 16-bit PCM WAV. */
export function writeWav(file, samples, sr) {
  const n = samples.length, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32768))), 44 + i * 2);
  fs.writeFileSync(file, b);
}
