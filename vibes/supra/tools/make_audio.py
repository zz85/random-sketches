"""Records every clip with Piper, keeps the take a Georgian speech recogniser understands best, and
packs them: audio.bin (MP3s end to end) + audio.json (Georgian text -> [offset, bytes]; "~" + it is
the same take slowed down).

  python3 -m venv /tmp/tts && /tmp/tts/bin/pip install piper-tts torch transformers   # and ffmpeg with libmp3lame
  # voice: huggingface.co/rhasspy/piper-voices  ka/ka_GE/natia/medium  (.onnx and .onnx.json)
  node tools/clips.mjs > /tmp/clips.json
  PY="/tmp/tts/bin/python -I tools/make_audio.py"
  for i in 0 1 2 3 4 5 6 7; do $PY record natia.onnx /tmp/clips.json /tmp/takes $i 8 & done; wait
  $PY pack /tmp/clips.json /tmp/takes .        # also lists the clips the recognisers are unsure of

The recognisers write down letters by sound, without a dictionary (CTC). For the words of the Twins
game, a take must also be likelier to be that word than its twin, by both recognisers together.
Takes are named by their text, so after a change only the new clips are recorded.
"""
import difflib, hashlib, json, os, re, subprocess, sys, wave
from concurrent.futures import ThreadPoolExecutor
import numpy as np

RATE = 22050
TAKES = [(1.1, .4), (1.25, .3), (1.1, .15), (1.25, .5), (1.4, .3), (1.0, .4), (1.1, .667), (1.4, .5),
         (1.2, .45), (1.35, .4), (1.5, .2), (1.0, .6), (1.2, .8), (1.3, .6), (.9, .4), (1.5, .6)]      # speed, noise
ASR = ['m3hrdadfi/wav2vec2-large-xlsr-georgian', 'xsway/wav2vec2-large-xlsr-georgian']


def name(ka): return hashlib.sha1(ka.encode()).hexdigest()[:16]
def norm(s): return re.sub(r'[^ა-ჰ]', '', s)


def record(model, clips, out, shard, of):
    import onnxruntime as ort, torch
    from piper_tts import PiperVoice, SynthesisConfig
    from transformers import Wav2Vec2ForCTC, Wav2Vec2Processor
    torch.set_num_threads(5)
    voice = PiperVoice.load(model)
    few = ort.SessionOptions(); few.intra_op_num_threads = 4; few.add_session_config_entry('session.intra_op.allow_spinning', '0')
    voice.session = ort.InferenceSession(model, few, providers=['CPUExecutionProvider'])    # Piper's own takes every core, per process
    assert voice.config.sample_rate == RATE
    ears = [(Wav2Vec2Processor.from_pretrained(m), Wav2Vec2ForCTC.from_pretrained(m).eval()) for m in ASR]
    os.makedirs(out, exist_ok=True)

    def say(ka, speed, noise):
        a = np.concatenate([x.audio_float_array for x in voice.synthesize(ka if ka[-1] in '.?!' else ka + '.', SynthesisConfig(length_scale=speed, noise_scale=noise, noise_w_scale=0.3))])
        n = RATE // 100                                                       # trim to the sound, with short fades
        env = np.array([np.sqrt(np.mean(a[i:i + n] ** 2)) for i in range(0, max(1, len(a) - n), n)])
        loud = np.nonzero(env > env.max() * 0.015)[0]
        a = a[max(0, loud[0] * n - RATE * 4 // 100):(loud[-1] + 1) * n + RATE * 9 // 100].copy()
        f = min(RATE // 200, len(a) // 4)
        a[:f] *= np.linspace(0, 1, f); a[-f:] *= np.linspace(1, 0, f)
        return a * (0.85 / max(1e-4, np.abs(a).max()))

    def listen(a, ka, twins):
        z = np.zeros(RATE // 2, np.float32); x = np.concatenate([z, a, z])
        x = np.interp(np.arange(0, len(x), RATE / 16000), np.arange(len(x)), x).astype(np.float32)
        best, heard, margin = 0, '', 0
        for P, M in ears:
            with torch.no_grad(): lp = M(P(x, sampling_rate=16000, return_tensors='pt').input_values).logits.log_softmax(-1)[0]
            text = P.batch_decode(lp.argmax(-1)[None])[0]
            s = difflib.SequenceMatcher(None, norm(ka), norm(text), autojunk=False).ratio()
            if s >= best: best, heard = s, text
            def likely(w):
                ids = torch.tensor(P.tokenizer.convert_tokens_to_ids(list(w)))
                return -torch.nn.functional.ctc_loss(lp[:, None], ids[None], torch.tensor([len(lp)]), torch.tensor([len(ids)]), blank=P.tokenizer.pad_token_id, reduction='sum').item()
            if twins: margin += likely(ka) - max(likely(t) for t in twins)
        return best, heard, margin

    for c in json.load(open(clips))[shard::of]:
        ka, twins, base, best = c['ka'], c['twins'], f"{out}/{name(c['ka'])}", None
        if os.path.exists(base + '.json'): continue
        for t in TAKES:
            a = say(ka, *t); score, heard, margin = listen(a, ka, twins)
            rank = (min(margin, 12) / 12 + score) if twins else score
            if best is None or rank > best[0]: best = (rank, score, heard, margin, (a * 32767).astype('<i2'), t)
            if not twins and score >= 0.95: break
        with wave.open(base + '.wav', 'wb') as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(best[4].tobytes())
        json.dump([round(best[1], 2), ka, best[2], round(best[3], 1) if twins else None, best[5]], open(base + '.json', 'w'), ensure_ascii=False)


def pack(clips, takes, out):
    keys = [c['ka'] for c in json.load(open(clips))]
    def mp3(job):
        ka, slow = job
        return subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', f'{takes}/{name(ka)}.wav', *(['-af', 'atempo=0.68'] if slow else []), '-c:a', 'libmp3lame', '-b:a', '40k',
                               '-map_metadata', '-1', '-id3v2_version', '0', '-f', 'mp3', '-'], capture_output=True, check=True).stdout
    jobs = [(k, s) for s in (False, True) for k in keys]
    with ThreadPoolExecutor(16) as ex: data = list(ex.map(mp3, jobs))
    index, at = {}, 0
    with open(os.path.join(out, 'audio.bin'), 'wb') as f:
        for (k, slow), d in zip(jobs, data): f.write(d); index[('~' if slow else '') + k] = [at, len(d)]; at += len(d)
    json.dump(index, open(os.path.join(out, 'audio.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    R = sorted((json.load(open(f'{takes}/{name(k)}.json')) for k in keys), key=lambda r: r[0])
    print(len(keys), 'clips', at // 1024, 'KiB; understood', sum(r[0] >= .95 for r in R), 'nearly', sum(.75 <= r[0] < .95 for r in R), 'unsure', sum(r[0] < .75 for r in R))
    for r in R:
        if r[0] < .75: print(*r[:3], sep=' | ')
    print('twins:', *(f'{r[1]} {r[3]:+}' for r in R if r[3] is not None), sep='  ')


if sys.argv[1] == 'record': record(*sys.argv[2:5], int(sys.argv[5]), int(sys.argv[6]))
else: pack(*sys.argv[2:5])
