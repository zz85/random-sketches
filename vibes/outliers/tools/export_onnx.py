"""
Export Chronos-Bolt Tiny's network as an ONNX graph that holds no weights of its own.

Every weight stays in Amazon's model.safetensors on Hugging Face (amazon/chronos-bolt-tiny, at the
pinned revision below): each initializer of the graph is an external-data reference to its bytes
in that file (offset = 8 + header length + the tensor's own offset), so the browser fetches the
official file and hands it to ONNX Runtime Web as the graph's external data. The repo keeps only
the graph (model/chronos-bolt-tiny.onnx, a few hundred KB).

The graph is the part between the scaling and the unscaling:
  inputs  patches         float32 (batch, n_patches, 32)  scaled values of each 16-step patch, then its mask
          attention_mask  float32 (batch, n_patches)      1 where a patch holds an observed value
  output  quantiles       float32 (batch, 9, 64)          scaled forecasts at q0.1 ... q0.9
chronos.js does the scaling, NaN handling, patching and unscaling, as ChronosBoltModelForForecasting
.encode() and .forward() do.

It checks the graph against the PyTorch model through onnxruntime, and against the Chronos pipeline
end to end, and writes tools/reference.json for the JS tests.

  uv venv && uv pip install --index-url https://download.pytorch.org/whl/cpu torch && \
    uv pip install chronos-forecasting onnx onnxruntime safetensors
  .venv/bin/python tools/export_onnx.py
"""
import hashlib, json, os, struct, sys
import numpy as np
import torch, onnx, onnxruntime as ort
from huggingface_hub import hf_hub_download
from chronos import BaseChronosPipeline

REPO = 'amazon/chronos-bolt-tiny'
REVISION = 'a0e552de83495b5c28c14c71c374f3e33280b340'
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'model', 'chronos-bolt-tiny.onnx')
WEIGHTS_NAME = 'model.safetensors'   # the external-data location the graph names

st_path = hf_hub_download(REPO, 'model.safetensors', revision=REVISION)
pipe = BaseChronosPipeline.from_pretrained(REPO, revision=REVISION, dtype=torch.float32)
model = pipe.model.eval()


class Core(torch.nn.Module):
    def __init__(self, m):
        super().__init__()
        self.m = m

    def forward(self, patches, attention_mask):
        m = self.m
        b = patches.shape[0]
        emb = m.input_patch_embedding(patches)
        reg = m.shared.weight[1].view(1, 1, -1).expand(b, 1, -1)
        emb = torch.cat([emb, reg], dim=1)
        mask = torch.cat([attention_mask, torch.ones_like(attention_mask[:, :1])], dim=1)
        hidden = m.encoder(attention_mask=mask, inputs_embeds=emb)[0]
        start = m.shared.weight[0].view(1, 1, -1).expand(b, 1, -1)
        dec = m.decoder(inputs_embeds=start, encoder_hidden_states=hidden, encoder_attention_mask=mask, return_dict=True).last_hidden_state
        return m.output_patch_embedding(dec).view(b, 9, 64)


def prepare(ctx):
    """chronos.js' prepare(), in numpy: scale, patch, mask."""
    x = np.asarray(ctx, dtype=np.float32)[-2048:]
    obs = ~np.isnan(x)
    loc = np.float32(np.nanmean(x)) if obs.any() else np.float32(0)
    scale = np.float32(np.sqrt(np.nanmean((x - loc) ** 2))) if obs.any() else np.float32(1)
    if scale == 0: scale = np.float32(1e-5)
    s = (x - loc) / scale
    pad = (-len(s)) % 16
    s = np.concatenate([np.full(pad, np.nan, np.float32), s])
    m = np.concatenate([np.zeros(pad, np.float32), obs.astype(np.float32)])
    s = np.where(m > 0, s, 0).reshape(-1, 16)
    m = m.reshape(-1, 16)
    return np.concatenate([s, m], -1)[None].astype(np.float32), (m.sum(-1) > 0).astype(np.float32)[None], loc, scale


core = Core(model).eval()
p0, a0, _, _ = prepare(np.sin(np.arange(300) / 7.0))
torch.onnx.export(core, (torch.from_numpy(p0), torch.from_numpy(a0)), OUT + '.tmp', dynamo=False,
                  input_names=['patches', 'attention_mask'], output_names=['quantiles'],
                  dynamic_axes={'patches': {0: 'batch', 1: 'n_patches'}, 'attention_mask': {0: 'batch', 1: 'n_patches'}, 'quantiles': {0: 'batch'}},
                  opset_version=17, do_constant_folding=False)

# --- point every initializer at its bytes in model.safetensors ---------------------------------
raw = open(st_path, 'rb').read()
hlen = struct.unpack('<Q', raw[:8])[0]
header = json.loads(raw[8:8 + hlen])
by_bytes = {}
for name, t in header.items():
    if name == '__metadata__': continue
    s, e = t['data_offsets']
    by_bytes.setdefault(raw[8 + hlen + s: 8 + hlen + e], (name, 8 + hlen + s, e - s))

g = onnx.load(OUT + '.tmp')
os.remove(OUT + '.tmp')
from onnx import numpy_helper
kept_inline, linked = [], 0
for init in g.graph.initializer:
    arr = numpy_helper.to_array(init)
    hit = by_bytes.get(np.ascontiguousarray(arr).tobytes()) if arr.dtype == np.float32 else None
    if hit is None or arr.nbytes < 64:
        kept_inline.append((init.name, arr.shape, arr.dtype)); continue
    del init.external_data[:]
    init.ClearField('raw_data'); init.ClearField('float_data')
    init.data_location = onnx.TensorProto.EXTERNAL
    for k, v in (('location', WEIGHTS_NAME), ('offset', str(hit[1])), ('length', str(hit[2]))):
        init.external_data.add(key=k, value=v)
    linked += 1
onnx.save(g, OUT)
print(f'graph {os.path.getsize(OUT)} bytes, {linked} initializers in model.safetensors, inline: {kept_inline}')
assert sum(int(np.prod(s)) for _, s, _ in kept_inline) < 4096, 'large weights left inline'

# --- check it: onnxruntime with the safetensors as external data, against torch -----------------
link = os.path.join(os.path.dirname(OUT), WEIGHTS_NAME)
if os.path.lexists(link): os.remove(link)
import shutil; shutil.copyfile(st_path, link)
try:
    sess = ort.InferenceSession(OUT, providers=['CPUExecutionProvider'])
finally:
    os.remove(link)

rng = np.random.default_rng(1)
cases = {
    'sine_300': np.sin(np.arange(300) / 7.0) * 3 + 10,
    'trend_noise_1000': np.arange(1000) * 0.05 + rng.normal(0, 1, 1000),
    'gaps_200': np.where(rng.random(200) < 0.1, np.nan, np.cos(np.arange(200) / 5.0)),
    'long_3000': np.sin(np.arange(3000) / 24 * 2 * np.pi) * 5 + rng.normal(0, 0.3, 3000),
    'short_20': np.arange(20, dtype=float),
}
ref = {'repo': REPO, 'revision': REVISION, 'sha256': hashlib.sha256(raw).hexdigest(), 'bytes': len(raw), 'cases': {}}
worst = 0
for name, ctx in cases.items():
    p, a, loc, scale = prepare(ctx)
    with torch.no_grad():
        want_core = core(torch.from_numpy(p), torch.from_numpy(a)).numpy()
        want = pipe.predict(torch.tensor(ctx, dtype=torch.float32)[None])[0].numpy()   # (9, 64), the official pipeline
    got_core = sess.run(None, {'patches': p, 'attention_mask': a})[0]
    got = got_core[0] * scale + loc
    d1 = float(np.abs(got_core - want_core).max()); d2 = float(np.abs(got - want).max() / (np.abs(want).max() + 1e-9))
    worst = max(worst, d1, d2)
    print(f'{name:18s} onnx-vs-torch {d1:.2e}  onnx+scaling-vs-pipeline (relative) {d2:.2e}')
    ref['cases'][name] = {'context': [None if np.isnan(v) else float(v) for v in ctx], 'quantiles': want.round(6).tolist()}
assert worst < 1e-4, worst
json.dump(ref, open(os.path.join(HERE, 'reference.json'), 'w'))
print('sha256', ref['sha256'], ref['bytes'])
