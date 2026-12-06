/*
 * assets.js - the pinned third-party files: DuckDB-WASM and ONNX Runtime Web from jsDelivr, and
 * Chronos-Bolt Tiny's weights from Amazon's Hugging Face repo, each at an exact version or commit,
 * so the service worker keeps them for good once fetched.
 */
export const DUCKDB_URL = 'https://cdn.jsdelivr.net/npm/@duckdb/duckdb-wasm@1.32.0/+esm';
export const DUCKDB_DIST = 'https://cdn.jsdelivr.net/npm/@duckdb/duckdb-wasm@1.32.0/dist/';
export const ORT_URL = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';

// Chronos-Bolt Tiny (Amazon, Apache 2.0), 9M parameters. model/chronos-bolt-tiny.onnx is its network
// with no weights in it: every initializer points at its bytes in this file (tools/export_onnx.py).
export const CHRONOS = {
  repo: 'amazon/chronos-bolt-tiny',
  revision: 'a0e552de83495b5c28c14c71c374f3e33280b340',
  file: 'model.safetensors',
  bytes: 34622352,
  sha256: '75068728d376d2bec670379eeef4bfb4d24c0cfe24d957451f8d19b447030a32',
  graph: './model/chronos-bolt-tiny.onnx',
  get url() { return `https://huggingface.co/${this.repo}/resolve/${this.revision}/${this.file}`; },
};
