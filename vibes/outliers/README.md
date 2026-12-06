# Outliers

Find anomalies in a time series in the browser. [DuckDB-WASM](https://duckdb.org/docs/api/wasm/overview)
holds the series and runs each detector as SQL you can read and edit. Two detectors read tables
computed beside it: [Chronos-Bolt Tiny](https://huggingface.co/amazon/chronos-bolt-tiny) (Amazon, Apache 2.0,
9M parameters) forecasts every point from the history before it with no training, and a matrix
profile finds stretches of the series shaped like nothing else in it. One chart overlays what each
detector flags, and on the example series each is scored against the anomalies put in.

```
python3 -m http.server              # any static server, from vibes/, then open /outliers/
node --test                         # matrix profile against brute force, the forest, scaling and patching, the rolling plan, scoring (9 tests)
node smoke.js                       # headless Chromium, everything real: DuckDB-WASM, the model from Hugging Face,
                                    # the samples scored, SQL edits, a CSV file, the console, a phone, offline (25 checks)
```

## Detectors

Every detector is a query over `series(i, ts, value)` that returns the flagged points as `i`, with
an optional `len` (a span) and `score`. Edit one and Ctrl+Enter reruns it; Default puts it back. The
edits are kept in the browser.

| Detector | Weights | What it is | Catches |
|---|---|---|---|
| Rolling z-score | 0 | each value against the mean and spread of the 30 before it (the query from the brief) | point spikes; trips on every seasonal edge |
| Flatline | 0 | runs of 8 or more identical readings (gaps and islands) | a hung agent, a stuck sensor |
| Missing data | 0 | runs of NULL or NaN | dropouts |
| Variance shift | 0 | the spread of first differences over the next 24 points against the 96 before | noise bursts, a failing sensor |
| Random Cut Forest | 0 | `rcf(i, len, score)`: Robust Random Cut Forest (Guha et al. 2016), the detector in Kinesis Data Analytics and OpenSearch: 50 trees of the last 1024 shingles of 16 points, each new shingle scored by its collusive displacement; local peaks 3 standard deviations above the mean | a stretch unlike the recent past: level shifts, noise bursts |
| Matrix profile discords | 0 | `mp(i, len, dist)`: each window's z-normalised distance to its nearest match (STOMP, exact); local peaks 2 standard deviations above the mean | a dropped beat, a broken rhythm, a day that looks like no other |
| Chronos-Bolt forecast | 35 MB | `forecast(i, q10..q90)`: the forecast's quantiles at every point; values further outside the 10-90% band than the band is wide | anything the history didn't predict: level shifts, a missing daily peak, spikes |

The matrix profile's window starts at the series' period (the first strong autocorrelation peak),
and is off above 40,000 points because it costs n². Chronos forecasts in blocks of 16 points from the
512 before each block (both editable on its card, up to 64 and 2048): every point after the first 64
is forecast once, as if it were the future.

### On the example series

| | Server CPU (5 put in) | Heartbeat (2) | Greenhouse sensor (5) |
|---|---|---|---|
| Rolling z-score | 5 caught, 11 false alarms | 2, 75 false | 0, 1 false |
| Flatline | 1 (the hang), 0 false | 0 | 1 (stuck), 0 false |
| Missing data | 0 | 0 | 1 (dropout), 0 false |
| Variance shift | 2, 0 false | 1, 30 false | 2, 1 false |
| Matrix profile | 1 (the missing peak), 0 false | **2, 0 false** | 4, 0 false |
| Random Cut Forest | 2-3, 1-3 false | 1, 9-13 false | 1-2, 0-1 false |
| Chronos-Bolt Tiny | **4, 6 false** | 1, 37 false | **4, 2 false** |
| Chronos-2 (not in the page) | **5, 3 false** | 1, 40 false | **4, 1 false** |
| Chronos-3 Tiny (not in the page) | 4, 2 false | **2, 9 false** | **4, 1 false** |

No detector does it all. Chronos is the best general one on the seasonal series: it sees the
holiday afternoon with no peak, whose every point is a normal value for some time of day, with 6
false alarms where the z-score needs 11 to catch the same five. On the heartbeat it fails: sharp beats that come a few samples early or
late fall outside any band, while the matrix profile finds both odd beats and nothing else. Chronos-3
Tiny does better here than either older model: its tighter, well-calibrated band leaves both odd beats
outside it with 9 false alarms, not 37, the only forecaster here to catch the pair. A flat
reading at the last value stays inside Chronos' band, which the flatline query catches for free.
`tools/check_node.mjs` prints this table from Node with the same queries and model. The forest's
results move with its random seed: the ranges are over seeds 1 to 5. Its trees hold 1024 shingles of
16 points, the best of a sweep of shingles 4 to 32, 256 or 1024 per tree and thresholds of 2 to 4
standard deviations; the shorter memory of 256 (Kinesis' default sample size) sees each day's peak as
new. The `rcf.js` scores agree with the `rrcf` Python library as closely as two seeds of either agree
(rank correlation 0.82 against 0.81).

### Chronos-2 and Chronos-3 Tiny against Chronos-Bolt Tiny

Two larger Amazon models, both Apache 2.0, run through the official pipelines on the same rolling
plan and scored by the same queries (`tools/compare_forecasters.py`, then `check_node.mjs --band ...`),
on the points with no anomaly put in. [Chronos-2](https://huggingface.co/amazon/chronos-2) is 120M
parameters (478 MB); [Chronos-3 Tiny](https://huggingface.co/amazon/chronos-3-tiny) is 25M (47 MB),
barely more to download than Bolt Tiny's 35 MB. Each cell is *10-90% band holds / width in sd /
pinball in sd*; the band is meant to hold about 80% of normal points, and lower pinball is better:

| | Bolt Tiny (9M) | Chronos-2 (120M) | Chronos-3 Tiny (25M) |
|---|---|---|---|
| Server CPU | 78.5% / 0.55 / 0.147 | 79.4% / 0.51 / 0.141 | 85.5% / 0.59 / **0.134** |
| Heartbeat | 78.4% / 0.90 / 0.440 | 69.0% / 0.39 / 0.317 | 77.9% / 0.42 / **0.200** |
| Greenhouse | 83.0% / 0.32 / **0.078** | 74.5% / 0.26 / 0.087 | 89.9% / 0.37 / 0.080 |

Chronos-2's band is the narrowest, but on two of the three series it is narrower than its coverage
earns (69% and 75% inside a band meant to hold 80%), so it is overconfident there. Chronos-3 Tiny's
band is the best-calibrated of the three: coverage sits at or above 80% on every series, and it has
the lowest pinball on the CPU and heartbeat series. The heartbeat is the clear win: its band is tight
enough to put both odd beats outside it yet honest enough to leave only 9 normal points out, where
Bolt Tiny and Chronos-2 each caught one beat with about 40 false alarms. On a CPU, its 248 forecasts
take 2.7 s, against 1.7 s for Chronos-2 and 0.2 s for Bolt Tiny: slower per forecast than Chronos-2
despite being a fifth its size, because of Chronos-3's block-by-block decoding. With 12 planted
anomalies in all, these gaps are too small to rank the models with confidence. Neither is in the
page; at 47 MB, Chronos-3 Tiny is the first of the two that would be reasonable to add as an option.

## How it is built

**The model without Transformers.js.** Transformers.js has no Chronos-Bolt class: its forecasting
pipeline is a T5 encoder over 16-step patches plus a REG token, one decoder step, and a residual MLP
that emits 9 quantiles x 64 steps in one pass, with mean/RMS scaling around it. So the page runs
ONNX Runtime Web 1.31.1 (the engine under Transformers.js) on its own ONNX export of the network,
WASM, one thread (several where the page is cross-origin isolated):

- `tools/export_onnx.py` wraps everything between the scaling and the unscaling (patch embedding,
  encoder, decoder, output block) and exports it with dynamic batch and patch count. Then it points
  every one of the graph's 101 initializers at its bytes inside Amazon's `model.safetensors`, by
  offset, as ONNX external data. `model/chronos-bolt-tiny.onnx` holds no weights (300 KB).
- The worker downloads the official `model.safetensors` at a pinned commit from Hugging Face, checks
  its SHA-256, and hands it to ONNX Runtime as the graph's external data. There's no third-party
  ONNX conversion and no 35 MB file in this repo.
- `chronos.js` does the scaling, NaN masking, left padding and unscaling as `ChronosBoltModelForForecasting`
  does, and batches the rolling forecasts: every context is padded to the same patch count with
  masked patches, which the attention mask leaves out, so a batch is one call.
- Checked against the official `chronos-forecasting` pipeline on five series (gaps, short, longer than
  the context): largest relative difference 9e-7, in Python, Node and the browser, at the pipeline's
  own padding and padded to 128 patches (`tools/reference.json`).

Forecasting the 4,032-point CPU series (248 forecasts) takes 3.1 s on one WASM thread, 0.2 s in
Node on all cores.

**DuckDB-WASM** 1.32.0 (DuckDB 1.4.3, the exception-handling bundle) runs in its own worker. A
sample goes in as CSV text; an opened file is registered as a file handle, and the Source box shows
the query that makes `series` from it (CSV, TSV, Parquet or JSON, the first time column and the
first numeric column picked; change it to pick others, filter a device, resample). The forecast and
the matrix profile go in as CSV tables when they are done, and the detectors that need them run
then. The SQL console queries any of them.

**Offline.** The service worker precaches the page and keeps DuckDB, ONNX Runtime and the weights
(pinned versions and commit) once fetched: after one visit it all works with no network.

## Why not Timestral or the DuckDB extensions

The brief this came from suggested Mistral's Timestral as a DuckDB extension. Its licence (Mistral's
Modified MIT) withdraws every right from companies, or employees of companies, with more than $20M of
monthly revenue, whatever the use; and the extension, like Query.Farm's anomaly connector, isn't built
for DuckDB-WASM. Chronos-Bolt Tiny does the same thing (zero-shot quantile forecasts, flag what falls
outside) at a similar size under Apache 2.0, and the matrix profile is about 60 lines of JS.

## Files

`app.js` page and chart · `db.js` DuckDB-WASM · `detectors.js` the default queries · `detect-worker.js`
ONNX Runtime and the matrix profile · `chronos.js` scaling, patching, rolling plan · `mp.js` STOMP,
period guess · `rcf.js` Random Cut Forest · `score.js` detections and scoring · `samples.js` the example series · `tables.js` the
computed tables as CSV · `assets.js` pinned URLs and the weights' digest · `tools/export_onnx.py` the
graph and the reference · `tools/check_node.mjs` the detectors in Node · `tools/compare_forecasters.py` other Chronos models' bands
