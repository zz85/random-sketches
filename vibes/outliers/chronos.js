/*
 * chronos.js - what Chronos-Bolt does around its network, in JS: the scaling, NaN masking, 16-step
 * patching and unscaling of ChronosBoltModelForForecasting.encode() / forward(), and the rolling
 * plan that turns one series into a batch of forecasts for anomaly scoring. No model here; the
 * worker runs model/chronos-bolt-tiny.onnx on what prepare() builds.
 */
export const PATCH = 16;
export const MAX_CONTEXT = 2048;
export const HORIZON = 64;                       // steps the model forecasts in one pass
export const QUANTILES = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
const NQ = QUANTILES.length;

/*
 * One context (numbers, NaN or null for missing) into the graph's inputs, left-padded with masked
 * patches to nPatches (a masked patch is ignored by attention, so the padding changes nothing).
 * The scale is the context's own mean and RMS deviation, over its last MAX_CONTEXT values.
 */
export function prepare(ctx, nPatches, patches, mask, offset = 0) {
  const len = Math.min(ctx.length, MAX_CONTEXT, nPatches * PATCH);
  const start = ctx.length - len;
  let n = 0, sum = 0;
  for (let k = start; k < ctx.length; k++) { const v = ctx[k]; if (v != null && !Number.isNaN(v)) { n++; sum += v; } }
  const loc = n ? sum / n : 0;
  let ss = 0;
  for (let k = start; k < ctx.length; k++) { const v = ctx[k]; if (v != null && !Number.isNaN(v)) ss += (v - loc) ** 2; }
  let scale = n ? Math.sqrt(ss / n) : 1;
  if (scale === 0) scale = 1e-5;
  patches = patches || new Float32Array(nPatches * 2 * PATCH);
  mask = mask || new Float32Array(nPatches);
  const p0 = offset * nPatches;
  patches.fill(0, p0 * 2 * PATCH, (p0 + nPatches) * 2 * PATCH);
  mask.fill(0, p0, p0 + nPatches);
  const lead = nPatches * PATCH - len;           // padded steps before the context
  for (let k = 0; k < len; k++) {
    const v = ctx[start + k];
    if (v == null || Number.isNaN(v)) continue;
    const t = lead + k, p = (t / PATCH) | 0, j = t % PATCH;
    const base = (p0 + p) * 2 * PATCH;
    patches[base + j] = (v - loc) / scale;
    patches[base + PATCH + j] = 1;
    mask[p0 + p] = 1;
  }
  return { patches, mask, loc, scale };
}

// The patch count the pipeline itself would use for this context: its length rounded up to 16.
export const patchesFor = (len) => Math.max(1, Math.ceil(Math.min(len, MAX_CONTEXT) / PATCH));

/*
 * The rolling plan: forecast the series in blocks of `horizon` steps, each from the `context`
 * steps before it, starting once `warmup` steps of history exist. Every point from warmup on is
 * forecast exactly once, as if it were the future.
 */
export function rollingPlan(n, { context = 512, horizon = 16, warmup = 64 } = {}) {
  context = Math.max(PATCH, Math.min(context, MAX_CONTEXT)); horizon = Math.max(1, Math.min(horizon, HORIZON));
  const windows = [];
  for (let t0 = Math.min(Math.max(warmup, 1), n); t0 < n; t0 += horizon) windows.push({ t0, from: Math.max(0, t0 - context), len: Math.min(horizon, n - t0) });
  return { context, horizon, nPatches: patchesFor(context), windows };
}

/*
 * Pack windows[a, b) of a plan into one batch: returns the graph's inputs and each row's scaling.
 */
export function packBatch(values, plan, a, b) {
  const B = b - a, np = plan.nPatches;
  const patches = new Float32Array(B * np * 2 * PATCH), mask = new Float32Array(B * np), locs = new Float64Array(B), scales = new Float64Array(B);
  for (let r = 0; r < B; r++) {
    const w = plan.windows[a + r];
    const { loc, scale } = prepare(values.subarray ? values.subarray(w.from, w.t0) : values.slice(w.from, w.t0), np, patches, mask, r);
    locs[r] = loc; scales[r] = scale;
  }
  return { patches, mask, locs, scales, B, nPatches: np };
}

/*
 * Write a batch's scaled quantiles (B x 9 x 64) back into the series' band, out (n x 9), unscaled.
 */
export function unpackBatch(out, q, plan, a, batch) {
  for (let r = 0; r < batch.B; r++) {
    const w = plan.windows[a + r];
    for (let h = 0; h < w.len; h++) for (let k = 0; k < NQ; k++) out[(w.t0 + h) * NQ + k] = q[(r * NQ + k) * HORIZON + h] * batch.scales[r] + batch.locs[r];
  }
}
