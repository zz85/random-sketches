# Outliers

Find anomalies in a time series in the browser. [DuckDB-WASM](https://duckdb.org/docs/api/wasm/overview)
holds the series and runs each detector as SQL you can read and edit. Two detectors read tables
computed beside it: [Chronos-Bolt Tiny](https://huggingface.co/amazon/chronos-bolt-tiny) (Amazon, Apache 2.0,
9M parameters) forecasts every point from the history before it with no training, and a matrix
profile finds stretches of the series shaped like nothing else in it. One chart overlays what each
detector flags, and on the example series each is scored against the anomalies put in.

```
python3 -m http.server              # any static server, from vibes/, then open /outliers/
node --test                         # matrix profile against brute force, scaling and patching, the rolling plan, scoring (8 tests)
node smoke.js                       # headless Chromium, everything real: DuckDB-WASM, the model from Hugging Face,
                                    # the samples scored, SQL edits, a CSV file, the console, a phone, offline (24 checks)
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
| Chronos-Bolt | **4, 6 false** | 1, 37 false | **4, 2 false** |

No detector does it all. Chronos is the best general one on the seasonal series: it sees the
holiday afternoon with no peak, whose every point is a normal value for some time of day, with 6
false alarms where the z-score needs 11 to catch the same five. On the heartbeat it fails: sharp beats that come a few samples early or
late fall outside any band, while the matrix profile finds both odd beats and nothing else. A flat
reading at the last value stays inside Chronos' band, which the flatline query catches for free.
`tools/check_node.mjs` prints this table from Node with the same queries and model.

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
period guess · `score.js` detections and scoring · `samples.js` the example series · `tables.js` the
computed tables as CSV · `assets.js` pinned URLs and the weights' digest · `tools/export_onnx.py` the
graph and the reference · `tools/check_node.mjs` the detectors in Node
