"""Records every clip with Piper, keeps the take a speech recogniser understands best, and packs
them: audio.bin (MP3s end to end) + audio.json (Spanish text -> [offset, bytes]).

  python3 -m venv /tmp/tts && /tmp/tts/bin/pip install piper-tts faster-whisper   # and ffmpeg with libmp3lame
  # voices: huggingface.co/rhasspy/piper-voices  es/es_MX/claude/high and es/es_MX/ald/medium  (.onnx and .onnx.json)
  node tools/clips.mjs > /tmp/clips.json; node tools/clips.mjs digits > /tmp/digits.json
  PY="/tmp/tts/bin/python -I tools/make_audio.py"
  for i in 0 1 2 3 4 5 6 7; do $PY record a.onnx b.onnx /tmp/clips.json /tmp/takes $i 8 /tmp/digits.json & done; wait
  $PY pack /tmp/clips.json /tmp/takes .        # also lists the clips the recogniser is unsure of

Takes are named by voice and text, so after a change only the new clips are recorded.
"""
import difflib, hashlib, json, os, re, subprocess, sys, unicodedata, wave
from concurrent.futures import ThreadPoolExecutor
import numpy as np

RATE = 22050
TAKES = [(1.05, .5), (1.15, .3), (1.05, .15), (1.25, .5), (1.15, .667), (1.05, .3), (1.25, .15), (1.15, .5), (1.35, .3), (1.05, .667), (1.25, .667), (1.35, .5)]      # speed, noise


def name(c): return hashlib.sha1((c['voice'] + c['es']).encode()).hexdigest()[:16]


def norm(s):
    """Only what can be heard: no accents, h, or difference between b/v, s/z/c, ll/y."""
    s = unicodedata.normalize('NFD', s.lower().replace('ñ', 'ny'))
    s = re.sub(r'[^a-z0-9]', '', s)
    s = re.sub(r'c(?=[ei])|z', 's', s).replace('qu', 'k').replace('ch', 'C').replace('h', '')
    return s.replace('ll', 'y').replace('v', 'b').replace('c', 'k')


def record(va, vb, clips, out, shard, of):
    from piper_tts import PiperVoice, SynthesisConfig
    from faster_whisper import WhisperModel
    import onnxruntime as ort
    voices = {}
    for k, f in (('a', va), ('b', vb)):
        v = voices[k] = PiperVoice.load(f)
        few = ort.SessionOptions(); few.intra_op_num_threads = 4; few.add_session_config_entry('session.intra_op.allow_spinning', '0')
        v.session = ort.InferenceSession(f, few, providers=['CPUExecutionProvider'])    # Piper's own takes every core, per process
        assert v.config.sample_rate == RATE
    asr = WhisperModel('medium', device='cpu', compute_type='int8', cpu_threads=6)
    clips = json.load(open(clips)); os.makedirs(out, exist_ok=True)
    digits = json.load(open(sys.argv[8])) if len(sys.argv) > 8 else {}

    def say(c, speed, noise):
        text = c['es'] if c['es'][-1] in '.?!' else c['es'] + '.'
        a = np.concatenate([x.audio_float_array for x in voices[c['voice']].synthesize(text, SynthesisConfig(length_scale=speed, noise_scale=noise, noise_w_scale=0.4))])
        n = RATE // 100                                                       # trim to the sound, with short fades
        env = np.array([np.sqrt(np.mean(a[i:i + n] ** 2)) for i in range(0, max(1, len(a) - n), n)])
        loud = np.nonzero(env > env.max() * 0.015)[0]
        a = a[max(0, loud[0] * n - RATE * 4 // 100):(loud[-1] + 1) * n + RATE * 9 // 100].copy()
        f = min(RATE // 200, len(a) // 4)
        a[:f] *= np.linspace(0, 1, f); a[-f:] *= np.linspace(1, 0, f)
        return a * (0.85 / max(1e-4, np.abs(a).max()))

    for c in clips[shard::of]:
        base, best = f'{out}/{name(c)}', None
        if os.path.exists(base + '.json'): continue
        for t in TAKES:
            a = say(c, *t)
            x = np.concatenate([np.zeros(RATE // 2, np.float32), a, np.zeros(RATE // 2, np.float32)])
            x = np.interp(np.arange(0, len(x), RATE / 16000), np.arange(len(x)), x).astype(np.float32)
            heard = ' '.join(s.text for s in asr.transcribe(x, language='es', beam_size=1, without_timestamps=True, temperature=0, max_new_tokens=40)[0]).strip()
            spelled = re.sub(r'\d+', lambda m: digits.get(m[0], m[0]), heard.replace('$', ''))
            score = difflib.SequenceMatcher(None, norm(c['es']), norm(spelled)).ratio()
            if best is None or score > best[0]: best = (score, heard, (a * 32767).astype('<i2'), t)
            if score >= 0.95: break
        with wave.open(base + '.wav', 'wb') as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(best[2].tobytes())
        json.dump([round(best[0], 2), c['voice'], c['es'], best[1], best[3]], open(base + '.json', 'w'), ensure_ascii=False)


def pack(clips, takes, out):
    clips = json.load(open(clips))
    def mp3(c):
        return subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', f'{takes}/{name(c)}.wav', '-c:a', 'libmp3lame', '-b:a', '40k',
                               '-map_metadata', '-1', '-id3v2_version', '0', '-f', 'mp3', '-'], capture_output=True, check=True).stdout
    with ThreadPoolExecutor(8) as ex: data = list(ex.map(mp3, clips))
    index, at = {}, 0
    with open(os.path.join(out, 'audio.bin'), 'wb') as f:
        for c, d in zip(clips, data): f.write(d); index[c['es']] = [at, len(d)]; at += len(d)
    json.dump(index, open(os.path.join(out, 'audio.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    R = sorted(json.load(open(f'{takes}/{name(c)}.json')) for c in clips)
    print(len(index), 'clips', at // 1024, 'KiB; understood', sum(r[0] >= .95 for r in R), 'nearly', sum(.8 <= r[0] < .95 for r in R), 'unsure', sum(r[0] < .8 for r in R))
    for r in R:
        if r[0] < .9: print(*r, sep=' | ')


if sys.argv[1] == 'record': record(*sys.argv[2:6], int(sys.argv[6]), int(sys.argv[7]))
else: pack(*sys.argv[2:5])
