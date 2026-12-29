// Reads the athlete and the solved motion, and works out where every bone is at a moment. No three.js, so tests can use it.

const mul = (a, ai, b, bi, o, oi) => {
  const ax = a[ai], ay = a[ai + 1], az = a[ai + 2], aw = a[ai + 3], bx = b[bi], by = b[bi + 1], bz = b[bi + 2], bw = b[bi + 3];
  o[oi] = ax * bw + aw * bx + ay * bz - az * by; o[oi + 1] = ay * bw + aw * by + az * bx - ax * bz; o[oi + 2] = az * bw + aw * bz + ax * by - ay * bx; o[oi + 3] = aw * bw - ax * bx - ay * by - az * bz;
};
/** Turns v by the quaternion at q[i]. */
export function turn(q, i, v) {
  const x = q[i], y = q[i + 1], z = q[i + 2], w = q[i + 3], a = 2 * (y * v[2] - z * v[1]), b = 2 * (z * v[0] - x * v[2]), c = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * a + y * c - z * b, v[1] + w * b + z * a - x * c, v[2] + w * c + x * b - y * a];
}

export class Motion {
  constructor(body, info, data) {
    Object.assign(this, { body, info, data }); this.bones = body.bones; this.n = this.bones.length; this.index = Object.fromEntries(this.bones.map((b, i) => [b, i]));
    this.offset = body.rest.map((r, i) => (body.parent[i] < 0 ? r : r.map((x, k) => x - body.rest[body.parent[i]][k])));
    // Two athletes (0 is you): turn and place of every bone, and the same as dual quaternions for the graphics card.
    this.turn = [0, 1].map(() => new Float32Array(this.n * 4)); this.place = [0, 1].map(() => new Float32Array(this.n * 3)); this.dual = [0, 1].map(() => new Float32Array(this.n * 8));
    this.chains = Object.fromEntries(Object.entries(info).map(([k, c]) => [k, { ...c, last: (c.frames - 1) / c.sub, root: new Float32Array(data, c.at, c.frames * 6), quats: new Int16Array(data, c.at + c.frames * 24, c.frames * 2 * this.n * 4) }]));
  }
  static async load(url = 'data/') {
    const get = (f, as) => fetch(url + f).then((r) => { if (!r.ok) throw new Error(`${f}: ${r.status}`); return r[as](); });
    const [body, skin, info, data] = await Promise.all([get('body.json', 'json'), get('body.bin', 'arrayBuffer'), get('motion.json', 'json'), get('motion.bin', 'arrayBuffer')]);
    return Object.assign(new Motion(body, info, data), { skin });
  }

  /** Poses both athletes at `t`, counted in poses of the map. `breath` is a small bend of the chest, in radians. */
  sample(chain, t, breath = 0) {
    const c = this.chains[chain], n = this.n, f = Math.max(0, Math.min(c.frames - 1, t * c.sub)), i1 = Math.min(Math.floor(f), Math.max(0, c.frames - 2)), s = f - i1, at = (k) => Math.max(0, Math.min(c.frames - 1, k));
    const k = [at(i1 - 1), i1, at(i1 + 1), at(i1 + 2)], s2 = s * s, s3 = s2 * s, w = [(-s + 2 * s2 - s3) / 2, (2 - 5 * s2 + 3 * s3) / 2, (s + 4 * s2 - 3 * s3) / 2, (s3 - s2) / 2];      // a smooth curve through the solved poses
    for (let who = 0; who < 2; who++) {
      const q = this.turn[who], p = this.place[who], o = c.quats;
      for (let b = 0; b < n; b++) {
        let l = 0;
        for (let e = 0; e < 4; e++) { let v = 0; for (let j = 0; j < 4; j++) v += w[j] * o[((k[j] * 2 + who) * n + b) * 4 + e]; q[b * 4 + e] = v; l += v * v; }
        l = 1 / Math.sqrt(l); for (let e = 0; e < 4; e++) q[b * 4 + e] *= l;
      }
      for (let e = 0; e < 3; e++) { let v = 0; for (let j = 0; j < 4; j++) v += w[j] * c.root[(k[j] * 2 + who) * 3 + e]; p[e] = v; }
      if (breath) { const h = Math.sin(breath * (who ? .8 : 1)) / 2, d = [-h, 0, 0, Math.sqrt(1 - h * h)], b = this.index.chest * 4, u = [0, 0, 0, 0]; mul(q, b, d, 0, u, 0); q.set(u, b); }
      for (let b = 0; b < n; b++) {
        const a = this.body.parent[b]; if (a >= 0) { const v = turn(q, a * 4, this.offset[b]); for (let e = 0; e < 3; e++) p[b * 3 + e] = p[a * 3 + e] + v[e]; }
        const r = turn(q, b * 4, this.body.rest[b]), x = p[b * 3] - r[0], y = p[b * 3 + 1] - r[1], z = p[b * 3 + 2] - r[2], qx = q[b * 4], qy = q[b * 4 + 1], qz = q[b * 4 + 2], qw = q[b * 4 + 3];
        this.dual[who].set([qx, qy, qz, qw, .5 * (x * qw + y * qz - z * qy), .5 * (y * qw + z * qx - x * qz), .5 * (z * qw + x * qy - y * qx), -.5 * (x * qx + y * qy + z * qz)], b * 8);
      }
    }
  }
  /** Where a point given at rest is now. Without a point: the joint itself. */
  point(who, bone, rest) {
    const b = this.index[bone], p = this.place[who]; if (!rest) return [p[b * 3], p[b * 3 + 1], p[b * 3 + 2]];
    const v = turn(this.turn[who], b * 4, rest.map((x, i) => x - this.body.rest[b][i])); return v.map((x, i) => x + p[b * 3 + i]);
  }
  /** The middle of a hand, foot, knee ... at rest: "handL", "footR", "shinL" (the knee), "head", "chest", "hips". */
  spotRest(name) {
    const s = name.slice(-1), e = this.body.extra, r = this.body.rest[this.index[name]], mid = (b) => r.map((x, i) => (x + b[i]) / 2);
    if (name.startsWith('hand')) return mid(e['knuckle' + s]); if (name.startsWith('foot')) return mid(e['toe' + s]); if (name === 'head') return [0, r[1] + .09, r[2] + .02]; if (name === 'chest') return [0, r[1] + .12, r[2] + .12]; return r;
  }
  /** The same place on an athlete now. */
  spot(who, name) { return this.point(who, name, this.spotRest(name)); }
}
