/*
 * tables.js - the computed tables as CSV for DuckDB: Chronos' band as forecast(i, q10..q90), only
 * the points it forecast, and the matrix profile as mp(i, len, dist), only the windows it scored.
 */
import { QUANTILES } from './chronos.js';

export const Q_COLS = QUANTILES.map((q) => 'q' + Math.round(q * 100));

export function bandCsv(band) {
  const nq = Q_COLS.length, rows = ['i,' + Q_COLS.join(',')];
  for (let i = 0; i * nq < band.length; i++) {
    if (Number.isNaN(band[i * nq])) continue;
    let r = String(i); for (let k = 0; k < nq; k++) r += ',' + band[i * nq + k].toPrecision(7);
    rows.push(r);
  }
  return rows.join('\n');
}

export function mpCsv(dist, m) {
  const rows = ['i,len,dist'];
  for (let i = 0; i < dist.length; i++) if (!Number.isNaN(dist[i])) rows.push(`${i},${m},${dist[i].toPrecision(7)}`);
  return rows.join('\n');
}

// the forest scores each shingle at its last point; the table puts it at the shingle's first
export function rcfCsv(score, shingle) {
  const rows = ['i,len,score'];
  for (let i = 0; i < score.length; i++) if (!Number.isNaN(score[i])) rows.push(`${i - shingle + 1},${shingle},${score[i].toPrecision(7)}`);
  return rows.join('\n');
}
