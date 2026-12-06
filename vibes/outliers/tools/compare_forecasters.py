"""
Rolling forecasts of the example series by other Chronos models, through the official
chronos-forecasting pipelines, for tools/check_node.mjs to score with the page's own SQL:
the same plan as chronos.js' rollingPlan (blocks of 16 points from the 512 before each, from
point 64 on), written as forecast(i, q10..q90) CSVs, one per model and sample.

  node -e '...samples to /tmp/bands/samples.json'   (check_node.mjs --dump-samples does it)
  .venv/bin/python tools/compare_forecasters.py [model ...]
"""
import json, os, sys, time
import numpy as np, torch
from chronos import BaseChronosPipeline

MODELS = {
    'bolt-tiny': ('amazon/chronos-bolt-tiny', 'a0e552de83495b5c28c14c71c374f3e33280b340'),
    'chronos-2': ('amazon/chronos-2', '29ec3766d36d6f73f0696f85560a422f50e8498c'),
    'chronos-3-tiny': ('amazon/chronos-3-tiny', '2e83f1493447bff4ff28c9e810298afca3d52273'),
}
OUT = os.environ.get('BANDS', '/tmp/bands')
CTX, H, WARM = int(os.environ.get('CTX', 512)), int(os.environ.get('H', 16)), 64
Q = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]
torch.set_num_threads(os.cpu_count())
samples = json.load(open(os.path.join(OUT, 'samples.json')))
stats = {}
for name in (sys.argv[1:] or MODELS):
    repo, rev = MODELS[name]
    pipe = BaseChronosPipeline.from_pretrained(repo, revision=rev, device_map='cpu', dtype=torch.float32)
    nparams = sum(p.numel() for p in pipe.model.parameters())
    for key, vals in samples.items():
        x = np.array([np.nan if v is None else v for v in vals], dtype=np.float32)
        n = len(x)
        wins = [(t0, max(0, t0 - CTX), min(H, n - t0)) for t0 in range(WARM, n, H)]
        band = np.full((n, 9), np.nan, np.float32)
        t = time.time()
        for a in range(0, len(wins), 256):
            chunk = wins[a:a + 256]
            ctxs = [torch.tensor(x[f:t0]) for t0, f, _ in chunk]
            q, _ = pipe.predict_quantiles(ctxs, prediction_length=H, quantile_levels=Q)
            q = q.numpy() if hasattr(q, 'numpy') else np.stack([np.asarray(v) for v in q])
            for (t0, _, ln), qq in zip(chunk, q):
                qq = np.asarray(qq).reshape(-1, H, 9)[0]   # (H, 9); Chronos-2 adds a variate axis
                band[t0:t0 + ln] = qq[:ln]
        ms = (time.time() - t) * 1000
        with open(os.path.join(OUT, f'{name}_{key}.csv'), 'w') as f:
            f.write('i,' + ','.join(f'q{round(v * 100)}' for v in Q) + '\n')
            for i in range(n):
                if not np.isnan(band[i, 0]): f.write(f'{i},' + ','.join(f'{v:.7g}' for v in band[i]) + '\n')
        # pinball loss of the forecast where the value is observed and isn't a planted anomaly is
        # left to check_node; here the wall time
        stats[f'{name}/{key}'] = {'params': nparams, 'windows': len(wins), 'ms': round(ms)}
        print(name, key, nparams, len(wins), f'{ms:.0f} ms', flush=True)
json.dump(stats, open(os.path.join(OUT, 'stats.json'), 'w'), indent=1)
