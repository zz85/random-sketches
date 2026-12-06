/*
 * db.js - DuckDB-WASM in its own worker, from jsDelivr at a pinned version. The series and the
 * computed tables go in as CSV text files registered with DuckDB; a dropped file is registered as
 * a browser file handle, so DuckDB reads CSV, Parquet or JSON from it directly.
 */
import { DUCKDB_URL } from './assets.js';

let duckdb, db, conn;

export async function open() {
  duckdb = await import(DUCKDB_URL);
  const bundle = await duckdb.selectBundle(duckdb.getJsDelivrBundles());
  const url = URL.createObjectURL(new Blob([`importScripts(${JSON.stringify(bundle.mainWorker)});`], { type: 'text/javascript' }));
  db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), new Worker(url));
  await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
  URL.revokeObjectURL(url);
  conn = await db.connect();
  const v = await rows('SELECT version() AS v');
  return { version: v[0].v, bundle: bundle.mainModule.split('/').pop() };
}

// rows as plain objects; BIGINTs as numbers, timestamps as ISO text
export async function rows(sql) {
  const t = await conn.query(sql);
  const fields = t.schema.fields.map((f) => ({ name: f.name, type: String(f.type) }));
  const out = t.toArray().map((r) => {
    const o = {};
    for (const f of fields) {
      let v = r[f.name];
      if (typeof v === 'bigint') v = Number(v);
      else if (f.type.startsWith('Timestamp') && v != null) v = new Date(Number(v)).toISOString().replace('.000Z', 'Z');
      else if (f.type.startsWith('Date') && v != null) v = new Date(Number(v)).toISOString().slice(0, 10);
      else if (v != null && typeof v === 'object' && !(v instanceof Date)) v = String(v);
      o[f.name] = v;
    }
    return o;
  });
  out.fields = fields;
  return out;
}

// column vectors of a query, as typed arrays where numeric (for the chart)
export async function columns(sql) {
  const t = await conn.query(sql);
  const out = {};
  for (const f of t.schema.fields) {
    const col = t.getChild(f.name);
    const type = String(f.type);
    if (/^(Float|Int|Uint|Decimal)/.test(type)) { const a = new Float64Array(t.numRows); let k = 0; for (const v of col) a[k++] = v == null ? NaN : Number(v); out[f.name] = a; }
    else if (type.startsWith('Timestamp') || type.startsWith('Date')) { const a = new Float64Array(t.numRows); let k = 0; for (const v of col) a[k++] = v == null ? NaN : Number(v); out[f.name] = a; out[f.name].time = true; }
    else out[f.name] = Array.from(col, (v) => (v == null ? null : String(v)));
  }
  return out;
}

export const exec = (sql) => conn.query(sql);
export const putText = (name, text) => db.registerFileText(name, text);
export const putFile = (name, file) => db.registerFileHandle(name, file, duckdb.DuckDBDataProtocol.BROWSER_FILEREADER, true);
export const quoteIdent = (s) => '"' + String(s).replace(/"/g, '""') + '"';
export const quoteStr = (s) => "'" + String(s).replace(/'/g, "''") + "'";
