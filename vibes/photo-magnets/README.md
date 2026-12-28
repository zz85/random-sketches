# Photo Magnets

Put words on the board and your photos fly to the ones they match. Each pile is an album: open
it, or save them all as folders. Everything runs in the browser and no photo leaves the device.

```
python3 -m http.server --bind 127.0.0.1   # from here, then open http://127.0.0.1:8000/
node --test                               # scoring, piles, file names, on the real sample vectors (7 tests)
node smoke.js [board] [phone] [mine]      # headless Chromium; `mine` downloads SigLIP2 (350 MB) and runs it
node tools/make_samples.mjs               # rebuild samples/ (see the top of the file)
```

- **Words:** drag one out of the tray, or tap it. Drag it back to put it away. Tap a magnet for its album.
- **Any other phrase** ("a bridge in san francisco") needs the word model, 283 MB, asked for first.
- **Photos as magnets:** tap a photo, then *Find more like this*.
- **Your own photos:** choose or drop them. The photo model is 63 MB. What it learns about each photo
  is kept in the browser, so the same photos load quickly next time; the photos themselves are not kept.
- **Save as folders** copies; it never moves, deletes or overwrites. It needs Chrome or Edge on a computer.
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

## Limits

- **WebGPU has not been tested**; the build machine has no GPU. On its CPU a photo takes 0.5 s with
  threads and 1.9 s with one. GitHub Pages cannot turn threads on, so expect the slower one there without a GPU.
- It sorts by what a photo looks like. It does not recognise who is in it, or read dates and places.
- HEIC opens only where the browser can read it (Safari).

Sample photos are from Unsplash by way of [Lorem Picsum](https://picsum.photos), credited in the app
and in `samples/photos.json`.
