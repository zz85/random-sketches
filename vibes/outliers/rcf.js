/*
 * rcf.js - Robust Random Cut Forest (Guha, Mishra, Roy, Schrijvers, ICML 2016), the streaming
 * anomaly detector behind Amazon Kinesis Data Analytics' RANDOM_CUT_FOREST and OpenSearch's
 * anomaly detection. The series is cut into shingles (each point with the `shingle - 1` before
 * it, a point in `shingle` dimensions); each tree holds the last `treeSize` shingles. A new
 * shingle is inserted into every tree, scored by its collusive displacement (CoDisp: how many
 * points would move up the tree if it were taken out, against how many go with it, the most over
 * its ancestors), averaged over the trees, and the oldest shingle is forgotten. A point unlike
 * the recent ones is cut off near the root, alone, and displaces many: a high score.
 *
 * Insert, forget and CoDisp follow the rrcf library (Bartos et al., JOSS 2019), including its
 * handling of duplicate points: a shingle equal to a leaf's joins that leaf.
 */
function makeRng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

class Tree {
  constructor(d, rng) { this.d = d; this.rng = rng; this.root = null; this.leaves = new Map(); }

  // a leaf: { x, n, ids: Set, u }; a branch: { q, p, l, r, n, lo, hi, u }
  static isLeaf(node) { return node.x !== undefined; }
  lo(node) { return Tree.isLeaf(node) ? node.x : node.lo; }
  hi(node) { return Tree.isLeaf(node) ? node.x : node.hi; }

  insert(x, id) {
    const d = this.d;
    if (!this.root) { const leaf = { x, n: 1, ids: new Set([id]), u: null }; this.root = leaf; this.leaves.set(id, leaf); return leaf; }
    // a duplicate of a point the tree holds joins its leaf
    const dup = this.query(x);
    if (equal(dup.x, x, d)) {
      dup.ids.add(id); this.leaves.set(id, dup);
      for (let a = dup; a; a = a.u) a.n++;
      return dup;
    }
    let node = this.root, parent = null, side = null, branch = null, leaf = null;
    for (;;) {
      const lo = this.lo(node), hi = this.hi(node);
      // a cut drawn uniformly over the span of the node's box grown to hold x, each dimension
      // chosen in proportion to its span
      let range = 0;
      for (let k = 0; k < d; k++) range += Math.max(hi[k], x[k]) - Math.min(lo[k], x[k]);
      const r = this.rng() * range;
      let acc = 0, q = d - 1;
      for (let k = 0; k < d; k++) { acc += Math.max(hi[k], x[k]) - Math.min(lo[k], x[k]); if (acc >= r) { q = k; break; } }
      const p = Math.min(lo[q], x[q]) + acc - r;
      if (p <= lo[q] || p >= hi[q]) {
        // the cut separates x from everything under node: a new branch takes node's place
        leaf = { x, n: 1, ids: new Set([id]), u: null };
        branch = p <= lo[q] ? { q, p, l: leaf, r: node, n: 0, lo: null, hi: null, u: parent } : { q, p, l: node, r: leaf, n: 0, lo: null, hi: null, u: parent };
        branch.n = node.n + 1;
        branch.lo = new Float64Array(d); branch.hi = new Float64Array(d);
        for (let k = 0; k < d; k++) { branch.lo[k] = Math.min(lo[k], x[k]); branch.hi[k] = Math.max(hi[k], x[k]); }
        break;
      }
      parent = node;
      if (x[node.q] <= node.p) { side = 'l'; node = node.l; } else { side = 'r'; node = node.r; }
    }
    node.u = branch; leaf.u = branch;
    if (parent) parent[side] = branch; else this.root = branch;
    for (let a = parent; a; a = a.u) { a.n++; for (let k = 0; k < d; k++) { if (x[k] < a.lo[k]) a.lo[k] = x[k]; if (x[k] > a.hi[k]) a.hi[k] = x[k]; } }
    this.leaves.set(id, leaf);
    return leaf;
  }

  query(x) { let node = this.root; while (!Tree.isLeaf(node)) node = x[node.q] <= node.p ? node.l : node.r; return node; }

  forget(id) {
    const leaf = this.leaves.get(id);
    if (!leaf) return;
    this.leaves.delete(id);
    if (leaf.n > 1) { leaf.ids.delete(id); for (let a = leaf; a; a = a.u) a.n--; return; }
    const parent = leaf.u;
    if (!parent) { this.root = null; return; }
    const sib = parent.l === leaf ? parent.r : parent.l, gp = parent.u;
    sib.u = gp;
    if (!gp) { this.root = sib; return; }
    if (gp.l === parent) gp.l = sib; else gp.r = sib;
    // counts down, boxes shrunk to their children's, up to the root
    for (let a = gp; a; a = a.u) {
      a.n--;
      const L = this.lo(a.l), Lh = this.hi(a.l), R = this.lo(a.r), Rh = this.hi(a.r);
      for (let k = 0; k < this.d; k++) { a.lo[k] = Math.min(L[k], R[k]); a.hi[k] = Math.max(Lh[k], Rh[k]); }
    }
  }

  codisp(id) {
    let node = this.leaves.get(id), best = 0;
    while (node && node.u) {
      const parent = node.u, sib = parent.l === node ? parent.r : parent.l;
      best = Math.max(best, sib.n / node.n);
      node = parent;
    }
    return best;
  }
}

function equal(a, b, d) { for (let k = 0; k < d; k++) if (a[k] !== b[k]) return false; return true; }

/*
 * Score every point of x: score[i] is the forest's mean CoDisp of the shingle that ends at i,
 * NaN for the first shingle - 1 points, shingles with a missing value, and the first `warmup`
 * scored (the trees hold too few points to mean much). Each dimension is scaled by the series'
 * spread so no unit dominates the cuts.
 */
export function randomCutForest(x, { shingle = 16, trees = 50, treeSize = 1024, warmup = null, seed = 1 } = {}) {
  const n = x.length, d = Math.max(1, shingle), out = new Float64Array(n).fill(NaN);
  if (warmup == null) warmup = Math.min(treeSize, Math.floor(n / 4));
  let sum = 0, ss = 0, m = 0;
  for (const v of x) if (v != null && !Number.isNaN(v)) { sum += v; ss += v * v; m++; }
  const mu = m ? sum / m : 0, sd = m ? Math.sqrt(Math.max(ss / m - mu * mu, 0)) || 1 : 1;
  const rng = makeRng(seed);
  const forest = Array.from({ length: trees }, () => new Tree(d, rng));
  const held = [];   // ids in insertion order
  let seen = 0;
  for (let i = d - 1; i < n; i++) {
    let ok = true;
    const s = new Float64Array(d);
    for (let k = 0; k < d; k++) { const v = x[i - d + 1 + k]; if (v == null || Number.isNaN(v)) { ok = false; break; } s[k] = (v - mu) / sd; }
    if (!ok) continue;
    if (held.length >= treeSize) { const old = held.shift(); for (const t of forest) t.forget(old); }
    let c = 0;
    for (const t of forest) { t.insert(s, i); c += t.codisp(i); }
    held.push(i);
    if (seen++ >= warmup) out[i] = c / trees;
  }
  return out;
}
