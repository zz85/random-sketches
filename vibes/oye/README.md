# Oye

Live English captions for Spanish speech and songs (or Spanish captions for English), from the microphone, a browser tab (a video or a
song playing elsewhere) or a file. Everything runs in the browser with
[Transformers.js](https://huggingface.co/docs/transformers.js) 4.3.2 on WebGPU, and two engines can
run side by side on the same sound so you can compare them.

| Engine | How it works | Download | Delay |
|---|---|---|---|
| **Voxtral Realtime + OPUS-MT** | [Voxtral Mini 4B Realtime](https://huggingface.co/onnx-community/Voxtral-Mini-4B-Realtime-2602-ONNX) streams the Spanish word by word; `segment.js` cuts it into lines (sentence ends, commas, 16 words, a 1.1 s pause) and [OPUS-MT es-en](https://huggingface.co/Xenova/opus-mt-es-en) translates each on WASM, plus a draft of the line still being heard | 2.8 GB + 110 MB | Spanish ~0.5 s, English about 1 s after a line ends |
| **Granite Speech 5.0** | [Granite Speech 5.0 2B](https://huggingface.co/ibm-granite/granite-speech-5.0-2b-ONNX) reads pieces of 2.5 to 9 s (cut at a pause, or at the quietest moment in a song) and translates each to English itself, then transcribes it | 1.7 GB | 3 to 10 s |

Voxtral loads as the page opens. Granite is in the ⋯ menu: tick it to load it in a second column and
compare the two on the same sound. It takes keywords (a box in the bar): names, or words of the lyrics
you know, which it listens for.

**Vocals only** (in the bar, off by default) takes the singing or talking out of the music before
the engines hear it, with [Kim Vocal 2](https://huggingface.co/uddompang/kamvox-voice-separator), an
MDX-Net model by Kimberley Jensen from [Ultimate Vocal Remover](https://github.com/Anjok07/ultimatevocalremovergui)
(MIT). It downloads 33 MB the first time you tick it (67 MB on a GPU without `shader-f16`), and the
captions come about 2.6 s later. Over a song it helps a lot (see Checks); on plain speech it only adds
the delay. The waveform then shows the vocals, as the engines hear them.

**Typing**: the box at the bottom translates what you type, in either language, into the other (its
language read as a heard line's is; English where it can't tell in automatic). The line joins the first
column, marked ✎, is read aloud if read-aloud is on, and goes through the context-aware pass like any
other. Tap a line's translation to hear it, or what was said under it to hear that in its own language.

**Context-aware translation** (the ⋯ menu, off by default) runs a second pass with a small LLM:
each finished line is translated again with the four lines before it and any keywords in view
(`rewrite.js`), and the line updates in place a moment later (hover it for OPUS-MT's first
translation). Replies that copy the line, run the line before into it, or come back far longer than
OPUS-MT's are dropped. A slow device skips lines (they keep OPUS-MT's) rather than fall behind.

The model is [Qwen3.5 2B](https://huggingface.co/onnx-community/Qwen3.5-2B-ONNX) (1.4 GB at 4 bits) by
default, or [Qwen3.5 0.8B](https://huggingface.co/onnx-community/Qwen3.5-0.8B-Text-ONNX) (470 MB) from the
select beside the option. `tools/rewrite_eval.mjs` scores models on nine lines that need context:
OPUS-MT alone 3, Qwen3.5 0.8B 7 to 8, Qwen3.5 2B 8, LFM2.5 350M 2, LFM3 1.7B 0 (it copied the line);
giving the model OPUS-MT's translation as a draft made every model copy it. The difference shows on whole
talks (`check_node.mjs --dir auto --rewrite`):

- **Violeta Parra (Spanish)**: 2B gets every pronoun for her right ("Her work served as inspiration",
  "In commemoration of her birthday"; 0.8B still had "His songs") and keeps the lines that were fine
  ("In South America" stays; 0.8B made it "In the southern hemisphere").
- **TED talk (English)**: both turn "paper" into "trabajo" where it means an essay; 2B keeps "Eso sería el
  plan" where 0.8B wrote "Es la planificación que se proponía". 2B's slips are small: "papers" became
  "tesis", a word order ("Era demasiado grande un proyecto"), and "de repente" added to two lines.

2B takes about 2.2 s a line on this machine's CPU (0.8B about 1 s) and needs about 1.4 GB more of GPU
memory beside Voxtral's.

The direction button by the name (or `d`) goes round **español ⇄ English** (automatic, the default),
**español → English** and **English → español**. Automatic reads each line's language from its text
(`lang.js`: the share of each language's most common words, word endings, and ñ, accents, ¿ ¡, with a
capitalised name's accents counting less) and translates it into the other, so a conversation in both
languages works without touching anything; each line shows an ES or EN tag. A line too short to tell
("OK", "Sí") takes the language of the one before. On the 428 lines of our test transcripts (Voxtral and
Granite, Spanish and English, speech and songs) it was wrong on 3, two of them a bare name, and unsure
on 17, which took the line before's. Voxtral hears either language as it is; OPUS-MT keeps both
[es-en](https://huggingface.co/Xenova/opus-mt-es-en) and [en-es](https://huggingface.co/Xenova/opus-mt-en-es)
loaded in automatic. Granite, in automatic, transcribes a piece first and then asks for its
translation into the other language, so its lines show what was said before the translation.

## Persian

**Persian → English** is a language in the ⋯ menu (or `?dir=fa-en`). Neither Voxtral nor Granite knows Persian, so
it has its own pair, 3.7 GB the first time, which takes the place of the Spanish engines on the GPU:

- [Whisper large-v3-turbo Persian](https://huggingface.co/mehrshadjavid/whisper-large-v3-turbo-persian-ONNX) (CC-BY-4.0,
  after [givia's fine-tune](https://huggingface.co/givia/whisper-large-v3-turbo-persian)) reads pieces of 4 to 12 s, cut
  at pauses (`persian.js`).
- [TranslateGemma 4B](https://huggingface.co/onnx-community/translategemma-text-4b-it-ONNX) (Gemma licence) translates
  each line (`gemma.js`).

A piece is often half a sentence, which the translator gets wrong or writes an essay about, so pieces are joined into
fuller lines first; a fragment waits at most 6 s for the rest. Over music without words this Whisper writes a nonsense
phrase ("میدیگر برمیدید"), which is dropped. There is no English → Persian, no context-aware pass, and no Persian voice of our own.

`speed.html` plays a minute of Persian through both models at normal speed and times how late each line shows on this device.

Measured in Node on the CPU:

| Words wrong | Persian Whisper | stock turbo |
|---|---|---|
| 58 read sentences (FLEURS) | 11.3% | 24.1% |
| 60 casual lines (Neyshekar, which the fine-tune saw other clips of) | 7.3% | 30.2% |

Piece length matters, since a cut costs Whisper the words around it. Characters wrong on a minute of read sentences and
on 20 casual lines: 10.5% and 4.2% with pieces of 2.5 to 9 s, 7.1% and 3.8% with 4 to 12 s, 5.0% and 3.0% with 6 to 14 s, which is later still.
Of 30 casual lines, by eye, TranslateGemma got about 5 wrong, NLLB 600M (non-commercial) about 9, Qwen3.5 2B about 12 and 0.8B most.
A solo song's main lines came through; a choir's didn't, with Vocals only or without.

## Use

Open `index.html` from a server (`npx serve ..` from `vibes/`). Then pick a source:

- **Mic**: the microphone, with the browser's echo cancelling, noise suppression and gain riding off (they eat music).
- **Tab audio**: share a tab and turn on "Also share tab audio" (Chrome, Edge). Best for a song or a video on another site.
- **File**: a song or a recording; it plays, and you can pause and seek.

**Gain** (0 to +36 dB) amplifies what the models hear, for a quiet microphone, before the vocal
separator; it doesn't change what you hear from a file. The waveform next to it shows the last few seconds as the models hear them: grey is
under the quiet line (the dashed one), amber is speech, red is clipping (turn the gain down). Hover it for
the peak in dBFS. The gain is kept between visits.

Space stops, `m` / `t` / `f` start a source. Aa steps the text size, ES hides the Spanish.
⇩ downloads the captions: a transcript (each line's time, what was said and its translation, a
section per engine when two are loaded, `----` between listening sessions), or SubRip subtitles
(`.srt`) of the translation, or of both languages, from the first column. Subtitles keep the audio's
own times, so a file's line up with it in a video player; each shows until the next line starts, at
most as long as it takes to say. Later sessions follow on 2 s after the one before; typed lines are
left out.

Needs WebGPU: Chrome or Edge on a desktop, or Safari 26. Voxtral uses `q4f16` where the GPU has
`shader-f16`, otherwise `q4` (3.2 GB). Granite's ONNX build only ships fp16 weights, so it needs
`shader-f16`. Both together want about 5 GB of GPU memory.

**Read aloud**: the speaker button (or `r`) reads each translation once it is finished, from the first
column; tap any line to hear it again. Lines come faster than a voice reads, so only the newest two
wait their turn. The voices, chosen in the ⋯ menu with a voice per language and a speed:
- **Built-in**: the browser's own voices, nothing to download. They are as good as the system's: Apple's
  Premium and Enhanced voices (System Settings > Accessibility > Spoken Content), Edge's Natural ones
  and Chrome's Google ones (online) are good; the rest are flat.
- **Supertonic 2**, on this device: 260 MB once, then offline, ten voices that read Spanish and English
  alike everywhere. It runs on WASM next to the speech model and makes a line in about half the time
  it takes to say, starting on the next line while one is read.
With the microphone, the engines hear silence while a line is read and 0.4 s after (the option "Pause the
microphone", on by default; the waveform dims and says *paused*), so the reading isn't captioned again.
Turn it off to caption someone talking over the reading, and use headphones.

## How it is built

- `audio.js`: the sources, through an AudioWorklet at the device's rate that resamples to 16 kHz mono in 100 ms pieces. (A 16 kHz AudioContext would play files back muffled, and Firefox refuses to connect a microphone to one.) With Vocals only it sends 100 ms stereo pieces at the device's rate instead.
- `separator.js`, `separator-worker.js`: Vocals only. The model takes a `torch.stft`-style spectrogram of 44.1 kHz stereo (n_fft 7680, hop 1024, periodic Hann, centred with reflect padding) as `[1, 4, 3072, frames]`: left real, left imaginary, right real, right imaginary, rows the bins 0 to 3071 with 0 to 2 zeroed; the inverse STFT of its output, times 1.009, is the vocals. One FFT does both channels (L + iR, Bluestein for the length 7680). Windows of 128 frames (2.95 s) slide along the audio and only their middles are kept, 0.3 s in from either end, crossfaded over 30 ms, then resampled to 16 kHz. The worker resamples the device's rate to 44.1 kHz and lets the vocals out in step with the source (a burst per window would look like a pause to the line cutter), so every sample comes out 2.65 s after it went in, plus any lag, which shows by the toggle as a pane shows its own. It runs on WebGPU with the fp16 copy, the fp32 file where the GPU lacks `shader-f16`, else on WASM (one thread without cross-origin isolation, about 7x slower than real time).
  - Why 128 frames: the model was trained on 256. On a test mix (spoken Spanish over the song's 9 s instrumental intro), the vocals' SI-SDR was 17.5 dB at 64 frames, 18.1 at 128, 18.3 at 256; on CPU the separator ran at 1.70x, 2.36x and 2.70x real time; and the delay is 1.2 s, 2.65 s and 5.6 s. 256 is too late for captions, and 64 costs 40% more work for 1.4 s less delay. The same check confirms the channel layout: swapping the middle two channels gives 14.6 dB, conjugating gives 13.0, and the bins upside down -4.8 (the mix itself is -6.1).
- `voxtral.js`: streaming sessions, after Mistral's [WebGPU demo](https://huggingface.co/spaces/mistralai/Voxtral-Mini-4B-Realtime-WebGPU). Transformers.js keeps every token in the encoder and decoder caches, so a session ends at a quiet chunk after 20 s, or at 45 s, and is fed 17 tokens of silence so the words still inside the model's 480 ms delay come out; the next session starts on the next sample. A character split over two tokens is held back until it decodes. If the GPU falls behind, chunks of up to 2 s are read at once to catch up.
- `granite.js`: the piece cutter and the two prompts (IBM's "translate the speech to English with proper punctuation and capitalization." and "The speech is in Spanish. Transcribe it exactly; do not translate. ..."), with at most ~10 tokens per second of audio and no repeated 5-gram, since over music Granite can repeat one word until the limit.
- `persian.js`, `gemma.js`: Persian (above): the run over the pieces with the `Joiner`, and TranslateGemma's request and reply. `gemma-worker.js` takes the messages of `translate-worker.js`.
- `voxtral-worker.js`, `granite-worker.js`, `translate-worker.js`, `persian-worker.js`, `gemma-worker.js`: one worker each. The page sends every audio piece to each running engine.
- `sw.js`: the shell is precached, Transformers.js and ONNX Runtime Web (1.31.1, for the separator) from jsDelivr are kept cache-first at their pinned versions, and so is the separator's model from Hugging Face at its pinned revision; Transformers.js keeps the speech models (pinned to commits in `assets.js`) in its own cache. It works offline after the first run.

## Checks

- `node --test oye.test.js` (20): the line cutter, the audio buffer, and the separator's DFT, STFT round trip, seamless streaming with an identity model, exact output length, and resampling; the Persian joiner, run and reply tidying.
- `node smoke_persian.js`: the language switch, Persian captions and `speed.html` in headless Chrome (20 checks), with stand-ins for both models.
- `node smoke.js`: the page in headless Chrome over CDP (37 checks). There is no GPU there, so the speech models are `tools/fake-*-worker.js`, which send the real workers' messages; the worklet, line cutting, the real OPUS-MT translator, both columns, keywords, the phone layout, the real vocal separator on WASM (a file played through it still gets every word) and the offline reload are all real.
- `node tools/check_node.mjs file.wav [--engine voxtral|granite|persian] [--speed 0.4] [--keywords "a, b"] [--separate [--source file44.wav]]`: the real models on the CPU in Node, through the same `voxtral.js` / `granite.js`, after `npm i --prefix /tmp/oye-node @huggingface/transformers@4.3.2 onnxruntime-node`. `--speed` feeds the file at that multiple of real time, as a live source would; `--separate` puts the separator in front, from the 44.1 kHz stereo source of the same audio (`file44.wav` unless `--source` names it). `THREADS=20` limits each model's threads, for runs side by side (each Voxtral run peaks at 22 GB).
- `node tools/separate.mjs song44.wav [--frames 128] [--model fp16|fp32] [--threads 4]`: the separator alone in Node (onnxruntime-node), through the streaming `Separator`, to a 16 kHz vocals WAV, with its real-time factor. On a 64-core CPU, 128 frames, fp16: 2.36x real time (the model 70%, the JavaScript STFT and resampling 30%), 1.38x on 4 threads; fp32 is no faster. On the song, the 9 s instrumental intro comes out 57 dB below the mix (-75 dBFS), the singing 7 to 9 dB below it.

On a 64-core CPU, Voxtral `q4` ran at 0.6x real time and Granite at 1.1 to 1.7x. On three 90 s clips
(a spoken Wikipedia article, a Spanish pop song, a 1923 Gardel tango recording):

- **Speech**: Voxtral's Spanish was nearly word perfect (names, dates, "Ñuble"); Granite's had more slips ("para Sandoval", "1927"), but its English read better ("her country", "promoter of popular music").
- **Pop song**: both followed the verses. Voxtral wrote nothing for the second half, where Granite still caught most lines, loosely.
- **Old tango recording**: Voxtral got four lines out of 90 s; Granite wrote something for every piece, mostly wrong.

Singing over music is far harder than speech for both engines.

With Vocals only, on the same clips (`--separate`):

- **Pop song**: Voxtral now follows the whole song: 20 lines for 9, through the second half where it wrote nothing before ("La vida para mí, tío, hoy ha empezado, voy a gozar al fin con todo lo que he soñado", "Verás cómo se rinde cuando me ven con el disfraz", "me ligaré hasta tu tía", "si no con cloroformo y listo, no me jodas"); it wrote one chorus line in Portuguese ("Vem, vem aqui, vem beber e levar"). On the second half alone, 10 lines for none. Granite no longer invents lines over the intro ("Se encuentra en el sur de China", "El album fue producido por Steve Hoffman" are gone) and starts at the first sung line; the rest is about as loose as before.
- **Tango**: Voxtral 11 lines for 4, the first verse closer ("tiene el alma destrozada, cuando baila de alegría y se ríe sin querer", "recordando con tristeza las desdichas del pasado", "Triste fin de una pasión", "baila, baila, milonguera"). Granite drops its made-up opening lines ("El álbum fue producido por Chris DeGraw") but is still mostly wrong.
