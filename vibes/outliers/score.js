/*
 * score.js - turning a detector's flagged rows into events, and scoring them against the known
 * anomalies of a sample. A flag is a point i, or a span [i, i + len). Flags closer than `gap`
 * points join into one detection. An anomaly is caught when a detection overlaps it, give or take
 * `tol` points; a detection that overlaps no anomaly is a false alarm.
 */
export function detections(flags, { gap = 3 } = {}) {
  const spans = flags.map((f) => [f.i, f.i + Math.max(1, f.len || 1)]).sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const [a, b] of spans) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + gap) last[1] = Math.max(last[1], b); else out.push([a, b]);
  }
  return out;
}

export function score(flags, events, { gap = 3, tol = 3 } = {}) {
  const det = detections(flags, { gap });
  const caught = events.map((e) => det.some(([a, b]) => a < e.end + tol && b > e.start - tol));
  const falseAlarms = det.filter(([a, b]) => !events.some((e) => a < e.end + tol && b > e.start - tol)).length;
  return { detections: det.length, caught, hits: caught.filter(Boolean).length, falseAlarms };
}
