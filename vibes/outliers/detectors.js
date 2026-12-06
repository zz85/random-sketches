/*
 * detectors.js - the detectors, each a DuckDB query over
 *   series(i INTEGER, ts, value DOUBLE)                 the series, i counting from 0
 *   forecast(i, q10, q20, ..., q90)                     Chronos-Bolt's band for each point it forecast
 *   mp(i, len, dist)                                    the matrix profile: window i..i+len, distance to its nearest match
 *   rcf(i, len, score)                                  Random Cut Forest: the shingle i..i+len's collusive displacement
 * that returns one row per flag: `i`, and optionally `len` (a span of points) and `score`.
 * Edit them in the page; these are the defaults.
 */
export const DETECTORS = [
  {
    id: 'z', name: 'Rolling z-score', color: '#f5a524', cost: '0 MB',
    about: 'Each value against the mean and spread of the 30 before it. Catches point spikes; seasonal edges trip it.',
    sql: `-- how many standard deviations each value is from the 30 before it
SELECT i, z AS score
FROM (
  SELECT i, (value - AVG(value) OVER w) / NULLIF(STDDEV(value) OVER w, 0) AS z
  FROM series
  WINDOW w AS (ORDER BY i ROWS BETWEEN 30 PRECEDING AND 1 PRECEDING)
)
WHERE ABS(z) > 3.5`,
  },
  {
    id: 'flat', name: 'Flatline', color: '#9b8cff', cost: '0 MB',
    about: 'The same reading repeated, as a hung agent or stuck sensor reports it.',
    sql: `-- runs of 8 or more identical readings
WITH runs AS (
  SELECT i, value,
         SUM(CASE WHEN value IS NOT DISTINCT FROM prev THEN 0 ELSE 1 END) OVER (ORDER BY i) AS run
  FROM (SELECT i, value, LAG(value) OVER (ORDER BY i) AS prev FROM series)
)
SELECT MIN(i) AS i, COUNT(*) AS len, COUNT(*) AS score
FROM runs
WHERE value IS NOT NULL
GROUP BY run
HAVING COUNT(*) >= 8`,
  },
  {
    id: 'gap', name: 'Missing data', color: '#8a93a6', cost: '0 MB',
    about: 'Runs of missing values.',
    sql: `-- runs of missing values
WITH runs AS (
  SELECT i, value, i - ROW_NUMBER() OVER (ORDER BY i) AS run
  FROM series WHERE value IS NULL OR isnan(value)
)
SELECT MIN(i) AS i, COUNT(*) AS len, COUNT(*) AS score FROM runs GROUP BY run`,
  },
  {
    id: 'var', name: 'Variance shift', color: '#2ec4b6', cost: '0 MB',
    about: 'The step-to-step jitter of the next 24 points against the 96 before them. Catches noise bursts and failing sensors.',
    sql: `-- spread of the first differences ahead against behind
WITH d AS (SELECT i, value - LAG(value) OVER (ORDER BY i) AS d FROM series)
SELECT i, ratio AS score
FROM (
  SELECT i, STDDEV(d) OVER (ORDER BY i ROWS BETWEEN CURRENT ROW AND 23 FOLLOWING)
          / NULLIF(STDDEV(d) OVER (ORDER BY i ROWS BETWEEN 96 PRECEDING AND 1 PRECEDING), 0) AS ratio
  FROM d
)
WHERE ratio > 2.5`,
  },
  {
    id: 'mp', name: 'Matrix profile discords', color: '#ff6b9a', cost: '0 MB', needs: 'mp',
    about: 'Each window of the series against its nearest match elsewhere (STOMP, z-normalised). A window with no near match is a shape seen nowhere else: a missing beat, a broken rhythm.',
    sql: `-- windows far from every other window: local peaks of the profile
-- at least 2 standard deviations above its mean
WITH s AS (SELECT AVG(dist) AS mu, STDDEV(dist) AS sd FROM mp)
SELECT a.i, a.len, a.dist AS score
FROM mp a, s
WHERE a.dist > s.mu + 2 * s.sd
  AND NOT EXISTS (SELECT 1 FROM mp b
                  WHERE b.i BETWEEN a.i - a.len AND a.i + a.len AND b.dist > a.dist)
ORDER BY score DESC`,
  },
  {
    id: 'rcf', name: 'Random Cut Forest', color: '#c3e88d', cost: '0 MB', needs: 'rcf',
    about: 'Amazon\'s streaming detector (Kinesis, OpenSearch): 50 random trees of the last 1024 shingles (16 points each). A shingle cut off alone near the roots displaces many others: a stretch unlike the recent ones.',
    sql: `-- shingles whose displacement score is a local peak
-- at least 3 standard deviations above the mean
WITH s AS (SELECT AVG(score) AS mu, STDDEV(score) AS sd FROM rcf)
SELECT a.i, a.len, a.score
FROM rcf a, s
WHERE a.score > s.mu + 3 * s.sd
  AND NOT EXISTS (SELECT 1 FROM rcf b
                  WHERE b.i BETWEEN a.i - a.len AND a.i + a.len AND b.score > a.score)
ORDER BY score DESC`,
  },
  {
    id: 'chronos', name: 'Chronos-Bolt forecast', color: '#4da3ff', cost: '35 MB', needs: 'forecast',
    about: 'Chronos-Bolt Tiny (Amazon, 9M parameters) forecasts each block of the series from the history before it, with no training. A value far outside its 10-90% band is flagged.',
    sql: `-- values further outside the forecast's 10-90% band than the band is wide
SELECT i, (value - q50) / NULLIF(q90 - q10, 0) AS score
FROM series JOIN forecast USING (i)
WHERE value > q90 + 1.0 * (q90 - q10)
   OR value < q10 - 1.0 * (q90 - q10)`,
  },
];
