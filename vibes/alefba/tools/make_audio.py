"""Records every clip with Piper, keeps the take a speech recogniser understands best, and packs
them: audio.bin (MP3s end to end) + audio.json (transliteration -> [offset, bytes]; "~" + it is
the same take slowed down).

  python3 -m venv /tmp/tts && /tmp/tts/bin/pip install piper-tts faster-whisper   # and ffmpeg with libmp3lame
  # voice: huggingface.co/rhasspy/piper-voices  fa/fa_IR/ganji/medium  (.onnx and .onnx.json, CC0)
  node tools/clips.mjs > /tmp/clips.json
  PY="/tmp/tts/bin/python -I tools/make_audio.py"
  for i in 0 1 2 3 4 5; do $PY record ganji.onnx /tmp/clips.json /tmp/takes $i 6 & done; wait
  $PY pack /tmp/clips.json /tmp/takes .        # also lists the clips the recogniser is unsure of
"""
import difflib, glob, json, os, re, subprocess, sys, unicodedata, wave
from concurrent.futures import ThreadPoolExecutor
import numpy as np

RATE = 22050
# speed, noise, text before the word. Later takes are made only if the ones before are not understood.
TAKES = [(1.0, .4, ''), (1.15, .4, ''), (1.15, .1, ''), (1.3, .3, ''), (1.15, .3, ', '), (1.0, .667, ''), (1.3, .6, ''), (1.1, .2, '')]
LETTER = dict(zip('ابپتنمدریسلوهکگخجچحشزفقغعصطثذضظژ', 'الف به په ته نون میم دال ره یه سین لام واو هه کاف گاف خه جیم چه هه شین زه فه قاف قین این ساد تا سه زال زاد زا ژه'.split()))
DIGITS = {}


def norm(s):
    """Only what can be heard: letters with one sound are one letter, spacing and marks are gone."""
    s = re.sub(r'\d+', lambda m: DIGITS.get(int(m[0]), m[0]), s)
    s = s.translate(str.maketrans('يكآصثطذضظحغأئ', 'یکاسستزززهقای'))
    return re.sub(r'[^\w]|[ًٌٍَُِّع]', '', s)


def record(model, clips, out, shard, of):
    from piper_tts import PiperVoice, SynthesisConfig
    from faster_whisper import WhisperModel
    import onnxruntime as ort
    voice = PiperVoice.load(model)
    few = ort.SessionOptions(); few.intra_op_num_threads = 4; few.add_session_config_entry('session.intra_op.allow_spinning', '0')
    voice.session = ort.InferenceSession(model, few, providers=['CPUExecutionProvider'])    # Piper's own takes every core, per process
    assert voice.config.sample_rate == RATE
    asr = WhisperModel('medium', device='cpu', compute_type='int8', cpu_threads=6)
    clips = json.load(open(clips)); os.makedirs(out, exist_ok=True)
    DIGITS.update({c['n']: c['fa'] for c in clips if c.get('n') is not None})

    def say(ph, speed, noise, lead):
        text = lead + (ph if ph[-1] in '?,' else ph + '.')
        a = voice.phoneme_ids_to_audio(voice.phonemes_to_ids(list(unicodedata.normalize('NFD', text))), SynthesisConfig(length_scale=speed, noise_scale=noise, noise_w_scale=0.3))
        a = np.asarray(a[0] if isinstance(a, tuple) else a, dtype=np.float32).squeeze()
        # trim to the sound, 40 ms before and 90 ms after, with short fades
        n = RATE // 100
        env = np.array([np.sqrt(np.mean(a[i:i + n] ** 2)) for i in range(0, max(1, len(a) - n), n)])
        loud = np.nonzero(env > env.max() * 0.015)[0]
        a = a[max(0, loud[0] * n - RATE * 4 // 100):(loud[-1] + 1) * n + RATE * 9 // 100].copy()
        f = min(RATE // 200, len(a) // 4)
        a[:f] *= np.linspace(0, 1, f); a[-f:] *= np.linspace(1, 0, f)
        return a * (0.85 / max(1e-4, np.abs(a).max()))

    for i in range(shard, len(clips), of):
        c, best = clips[i], None
        if os.path.exists(f'{out}/{i:03d}.json'): continue                   # carries on where it stopped
        want = norm(LETTER.get(c['fa'], c['fa']))
        for t in TAKES:
            a = say(c['ph'], *t)
            pcm = (a * 32767).astype('<i2')
            quiet = np.zeros(RATE // 2, dtype=np.float32)
            x = np.concatenate([quiet, a, quiet]); x = np.interp(np.arange(0, len(x), RATE / 16000), np.arange(len(x)), x).astype(np.float32)
            heard = ' '.join(s.text for s in asr.transcribe(x, language='fa', beam_size=1, without_timestamps=True, temperature=0, max_new_tokens=24)[0]).strip()
            score = difflib.SequenceMatcher(None, want, norm(heard)).ratio()
            if best is None or score > best[0]: best = (score, heard, pcm, t)
            if score >= 0.9: break
        with wave.open(f'{out}/{i:03d}.wav', 'wb') as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(best[2].tobytes())
        json.dump([round(best[0], 2), c['key'], c['fa'], best[1], best[3]], open(f'{out}/{i:03d}.json', 'w'), ensure_ascii=False)


def pack(clips, takes, out):
    clips = json.load(open(clips))
    def mp3(job):
        i, slow = job
        return subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', f'{takes}/{i:03d}.wav', *(['-af', 'atempo=0.68'] if slow else []), '-c:a', 'libmp3lame', '-b:a', '40k',
                               '-map_metadata', '-1', '-id3v2_version', '0', '-f', 'mp3', '-'], capture_output=True, check=True).stdout
    # the "... o" pieces only occur inside joined numbers and orders, which have no slow take
    jobs = [(i, False) for i in range(len(clips))] + [(i, True) for i, c in enumerate(clips) if not c['key'].endswith(' o') and not c['key'].startswith('o ')]
    with ThreadPoolExecutor(8) as ex: data = list(ex.map(mp3, jobs))
    index, at = {}, 0
    with open(os.path.join(out, 'audio.bin'), 'wb') as f:
        for (i, slow), d in zip(jobs, data): f.write(d); index[('~' if slow else '') + clips[i]['key']] = [at, len(d)]; at += len(d)
    json.dump(index, open(os.path.join(out, 'audio.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    R = sorted(json.load(open(f)) for f in glob.glob(f'{takes}/*.json'))
    print(len(index), 'clips', at // 1024, 'KiB; understood', sum(r[0] >= .9 for r in R), 'nearly', sum(.6 <= r[0] < .9 for r in R), 'unsure', sum(r[0] < .6 for r in R))
    for r in R:
        if r[0] < .75: print(*r, sep=' | ')


if sys.argv[1] == 'record': record(*sys.argv[2:5], int(sys.argv[5]), int(sys.argv[6]))
else: pack(*sys.argv[2:5])
