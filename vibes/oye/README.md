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

The direction button by the name (or `d`) switches to **English → español**: Voxtral hears either
language as it is, OPUS-MT swaps to [en-es](https://huggingface.co/Xenova/opus-mt-en-es), and Granite
gets the English prompts (it translates English to Spanish itself).

## Use

Open `index.html` from a server (`npx serve ..` from `vibes/`). Then pick a source:

- **Mic**: the microphone, with the browser's echo cancelling, noise suppression and gain riding off (they eat music).
- **Tab audio**: share a tab and turn on "Also share tab audio" (Chrome, Edge). Best for a song or a video on another site.
- **File**: a song or a recording; it plays, and you can pause and seek.

**Gain** (0 to +36 dB) amplifies what the models hear, for a quiet microphone; it doesn't change what
you hear from a file. The waveform next to it shows the last few seconds as the models hear them: grey is
under the quiet line (the dashed one), amber is speech, red is clipping (turn the gain down). Hover it for
the peak in dBFS. The gain is kept between visits.

Space stops, `m` / `t` / `f` start a source. Aa steps the text size, ES hides the Spanish.
⇩ downloads the captions as a text file: each line's time, what was said and its translation, a
section per engine when two are loaded, `----` between listening sessions.

Needs WebGPU: Chrome or Edge on a desktop, or Safari 26. Voxtral uses `q4f16` where the GPU has
`shader-f16`, otherwise `q4` (3.2 GB). Granite's ONNX build only ships fp16 weights, so it needs
`shader-f16`. Both together want about 5 GB of GPU memory.

## How it is built

- `audio.js`: the sources, through an AudioWorklet at the device's rate that resamples to 16 kHz mono in 100 ms pieces. (A 16 kHz AudioContext would play files back muffled, and Firefox refuses to connect a microphone to one.)
- `voxtral.js`: streaming sessions, after Mistral's [WebGPU demo](https://huggingface.co/spaces/mistralai/Voxtral-Mini-4B-Realtime-WebGPU). Transformers.js keeps every token in the encoder and decoder caches, so a session ends at a quiet chunk after 20 s, or at 45 s, and is fed 17 tokens of silence so the words still inside the model's 480 ms delay come out; the next session starts on the next sample. A character split over two tokens is held back until it decodes. If the GPU falls behind, chunks of up to 2 s are read at once to catch up.
- `granite.js`: the piece cutter and the two prompts (IBM's "translate the speech to English with proper punctuation and capitalization." and "The speech is in Spanish. Transcribe it exactly; do not translate. ..."), with at most ~10 tokens per second of audio and no repeated 5-gram, since over music Granite can repeat one word until the limit.
- `voxtral-worker.js`, `granite-worker.js`, `translate-worker.js`: one worker each. The page sends every audio piece to each running engine.
- `sw.js`: the shell is precached, Transformers.js and ONNX Runtime from jsDelivr are kept cache-first at their pinned versions, and Transformers.js keeps the models (pinned to commits in `assets.js`) in its own cache, so it works offline after the first run.

## Checks

- `node --test oye.test.js`: the line cutter and the audio buffer.
- `node smoke.js`: the page in headless Chrome over CDP (29 checks). There is no GPU there, so the speech models are `tools/fake-*-worker.js`, which send the real workers' messages; the worklet, line cutting, the real OPUS-MT translator, both columns, keywords, the phone layout and the offline reload are all real.
- `node tools/check_node.mjs file.wav [--engine voxtral|granite] [--speed 0.4] [--keywords "a, b"]`: the real models on the CPU in Node, through the same `voxtral.js` / `granite.js`, after `npm i --prefix /tmp/oye-node @huggingface/transformers@4.3.2`. `--speed` feeds the file at that multiple of real time, as a live source would.

On a 64-core CPU, Voxtral `q4` ran at 0.6x real time and Granite at 1.1 to 1.7x. On three 90 s clips
(a spoken Wikipedia article, a Spanish pop song, a 1923 Gardel tango recording):

- **Speech**: Voxtral's Spanish was nearly word perfect (names, dates, "Ñuble"); Granite's had more slips ("para Sandoval", "1927"), but its English read better ("her country", "promoter of popular music").
- **Pop song**: both followed the verses. Voxtral wrote nothing for the second half, where Granite still caught most lines, loosely.
- **Old tango recording**: Voxtral got four lines out of 90 s; Granite wrote something for every piece, mostly wrong.

Singing over music is far harder than speech for both engines.
