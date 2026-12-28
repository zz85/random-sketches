# Photo models: which one should sort a photo gallery?

An experiment, not an app. December 2026, Transformers.js 4.3.2. The app built on it is
[Photo Magnets](../photo-magnets/).

**Index every photo with SigLIP2 base-224 (`q4`), and caption selected ones with LFM3-VL-2B.**
EmbeddingGemma 2 is among the most accurate indexers, but 7 to 30 times slower here.

## Finding a photo from its caption

500 Flickr8k test photos, one caption each: does the caption rank its own photo first, or in
the top five? Milliseconds are the median for one photo on 8 cores of a 64-core ARM server.
**No GPU was available, so WebGPU is not measured and could change the speed order.**

| Model | First | Top 5 | ms | License |
|---|---|---|---|---|
| EmbeddingGemma 2 `q4`, 140 image tokens | 84.0% | 96.0% | 1509 | Apache 2.0 |
| EmbeddingGemma 2 `q4`, 280 tokens (default) | 83.0% | 96.2% | 3259 | Apache 2.0 |
| SigLIP2 so400m-384 `q4` | 82.6% | 96.8% | 1724 | Apache 2.0 |
| SigLIP2 base-224 `fp32` | 79.6% | 95.8% | 99 | Apache 2.0 |
| EmbeddingGemma 2 `q4`, 70 tokens | 79.6% | 95.4% | 751 | Apache 2.0 |
| SigLIP2 base-384 `q4` | 78.8% | 95.8% | 417* | Apache 2.0 |
| **SigLIP2 base-224 `q4`** | 78.6% | 95.6% | 102 | Apache 2.0 |
| MobileCLIP2-B `fp32` | 77.8% | 95.8% | 128* | Apple, research only |
| MobileCLIP2-S2 `fp32` | 77.6% | 95.6% | 83 | Apple, research only |
| MobileCLIP2-S0 `fp32` | 70.8% | 93.8% | 40 | Apple, research only |
| CLIP B/16 `fp32` | 66.6% | 89.8% | 126* | |
| SigLIP2 so400m-384 `q8` | 64.0% | 82.6% | 588* | |
| CLIP B/16 `q8` | 51.4% | 78.0% | 32 | |
| SigLIP2 base-384 `q8` | 49.0% | 74.6% | 108 | |
| SigLIP2 base-224 `q8` | 43.8% | 67.6% | 38 | |

\* timed while other models ran on other cores, so somewhat high. The standard error is about
1.8 points at this sample size: do not read much into gaps smaller than 4 or 5. SigLIP2 rows
all use the `q8` text encoder; the letters are the image encoder's.

## What we learned

- **`q8` image encoders are broken here.** They lose 15 to 36 points against `q4` or `fp32`.
  Only seen on an ARM CPU, so check before blaming the weights. The `q8` *text* encoder is fine.
- MobileCLIP2's text must be padded with **zeros** after the end token. The CLIP tokenizer in
  Transformers.js pads with the end token, and that scores at chance (0.2%) without an error.
- Only EmbeddingGemma 2 keeps its accuracy when its vectors are cut to 256 numbers (84.0 to
  80.4%). SigLIP2 base falls to 51.8%.
- EmbeddingGemma 2 must not run in `fp16` (its model card: NaN or silently worse vectors).

## Captions and tags

Eight photos, `q4`, 8 cores, asked for JSON: a quick look, not a benchmark. Raw output in
[captions.txt](captions.txt); each photo's own caption comes from `fetch.sh`.

| Model | s per photo | |
|---|---|---|
| **LFM3-VL-2B** | 2.2 | valid JSON 8 of 8, mostly good tags; 1.5 GB; free commercial use only under $10M revenue |
| LFM2.5-VL-450M | 2.9 | fair captions, tags echo the prompt |
| Qwen3.5-0.8B | 7 | one endless loop, some wrong captions |

## Run it

```
npm i && ./fetch.sh                       # Transformers.js, then the photos (needs jq)
./run.sh siglip:base-patch16-224:q4       # one model over 56 cores, about 15 s
TOK=140 ./run.sh eg2:q4                   # EmbeddingGemma 2 with 140 image tokens
node caption.mjs onnx-community/LFM3-VL-2B-ONNX
```

Other names: `clip:clip:fp32`, `mc2:s0:fp32`, `siglip:so400m-patch14-384:q4`. The photos are not
in the repo: Flickr8k's owners keep their rights.
