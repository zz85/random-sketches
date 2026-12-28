# Photo Magnets

Put words on the board and your photos fly to the ones they match. Each pile is an album: open
it, or save them all as folders. Everything runs in the browser and no photo leaves the device.

```
python3 -m http.server --bind 127.0.0.1   # from here, then open http://127.0.0.1:8000/
node --test                               # scoring, piles, file names, on the real sample vectors (8 tests)
node smoke.js [board] [phone] [mine] [captions]   # headless Chromium; `mine` downloads and runs SigLIP2 (350 MB),
                                          # `captions` LFM3-VL-2B (1.8 GB) as well, about two minutes
node tools/make_samples.mjs               # rebuild samples/ and tools/make_captions.mjs their captions
```

- **Words:** drag one out of the tray, or tap it. Drag it back to put it away. Tap a magnet for its album.
- **Any other phrase** ("a bridge in san francisco") needs the word model, 283 MB, asked for first.
- **Photos as magnets:** tap a photo, then *Find more like this*.
- **Your own photos:** choose them, or drop photos or whole folders anywhere on the page. The photo model is 63 MB. What it learns about each photo
  is kept in the browser, so the same photos load quickly next time; the photos themselves are not kept.
- **Captions:** open an album and press *Write captions*. LFM3-VL-2B writes a sentence and a few tags
  for each photo; tap a tag to make it a magnet. You can stop at any time, and what is written is kept.
  It is a 1.9 GB download with a GPU, 1.8 GB without.
- **Save as folders** adds a `captions.txt` when there are captions. It copies; it never moves, deletes or overwrites. It needs Chrome or Edge on a computer.
  Elsewhere you get a text list.
- Keyboard: arrows move a magnet, Enter opens it, Delete puts it away.

## How it works

SigLIP2 base (`q4` image encoder, `q8` text encoder, Transformers.js) turns photos and words into
vectors that can be compared. It was chosen by the measurements in [photo-models](../photo-models/).
The 140 sample photos and 72 tray words ship with theirs, so the board works with no model at all.

Raw similarities can't be compared between magnets: "lonely" is near every photo, "dog" near few.
So a magnet's pull is how far a photo is above that magnet's mean on 256 unrelated photos, divided
by its spread there (at least 0.02). Each photo goes to its strongest magnet, or stays loose if
none reaches the slider's value.

WebGPU is used when there is one, after a check: a known sample photo must give its known vector,
or the CPU is used instead. `?ep=wasm` or `?ep=webgpu` forces one.

A browser tab has no room for both models (Chromium kills it), so SigLIP2 is closed before the
captioner starts, and the other way round. On the CPU the captioner uses `fp16` word embeddings:
ONNX Runtime's WASM build cannot run the `q4` or `q8` ones, though Node can.

## Limits

- **Captions need a graphics card.** On the CPU one photo took 73 s in the browser (2 s in Node).
- Captions can be wrong: distant birds in the samples are "a group of airplanes flying in formation".

- **WebGPU has not been tested**; the build machine has no GPU. On its CPU a photo takes 0.5 s with
  threads and 1.9 s with one. GitHub Pages cannot turn threads on, so expect the slower one there without a GPU.
- It sorts by what a photo looks like. It does not recognise who is in it, or read dates and places.
- HEIC opens only where the browser can read it (Safari).

Sample photos are from Unsplash by way of [Lorem Picsum](https://picsum.photos), credited in the app
and in `samples/photos.json`. LFM3-VL-2B has its own license, free for commercial use under $10M a year in revenue.
