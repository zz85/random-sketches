// Draws the crochet: one modelled stitch, set down thousands of times where the pattern puts it. Nothing is drawn while nothing changes.
import * as THREE from 'three'; import { OrbitControls } from 'three/addons/controls/OrbitControls.js'; import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { surf, ring, angle, height, stitch, stitches, along } from './build.js'; import { H, TALL } from './pattern.js'; import { lay, at } from './granny.js';
const V = (a) => new THREE.Vector3(...a), TAU = Math.PI * 2, mat = (f, m = new THREE.Matrix4()) => m.set(f.x[0], f.y[0], f.z[0], f.p[0], f.x[1], f.y[1], f.z[1], f.p[1], f.x[2], f.y[2], f.z[2], f.p[2], 0, 0, 0, 1);

/** Strands of yarn as one shape. Each is { path, r }: points, and the thickness at each of them. */
function strands(list, long, round) {
  const pos = [], nor = [], uv = [], col = [], idx = [];
  for (const { path, r } of list) {
    const c = new THREE.CatmullRomCurve3(path.map(V)), base = pos.length / 3, n = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i = 0; i <= long; i++) {
      const u = i / long, p = c.getPoint(u), t = c.getTangent(u); b.crossVectors(t, new THREE.Vector3(0, 0, 1)).normalize(); n.crossVectors(b, t).normalize(); const k = u * (r.length - 1), a = Math.min(r.length - 2, Math.floor(k)), w = r[a] + (r[a + 1] - r[a]) * (k - a);
      for (let j = 0; j <= round; j++) { const q = j / round * TAU, x = Math.cos(q), y = Math.sin(q), d = [0, 1, 2].map((e) => b.getComponent(e) * x + n.getComponent(e) * y); pos.push(p.x + d[0] * w, p.y + d[1] * w, p.z + d[2] * w); nor.push(...d); uv.push(j / round, u); const z = p.z + d[2] * w, ao = Math.min(1, Math.max(.3, .62 + z * 1.1)); col.push(ao, ao, ao); }
    }
    for (let i = 0; i < long; i++) for (let j = 0; j < round; j++) { const a = base + i * (round + 1) + j, d = a + round + 1; idx.push(a, d, a + 1, a + 1, d, d + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g;
}
// The front of a single crochet is a V whose foot sits in the stitch below; its back is a bar over two short legs.
const FRONT = [{ path: [[-.03, -.62, -.04], [-.13, -.3, .15], [-.27, .16, .2], [-.33, .56, .02]], r: [.1, .2, .25, .15] }, { path: [[.03, -.62, -.04], [.13, -.3, .15], [.27, .16, .2], [.33, .56, .02]], r: [.1, .2, .25, .15] }];
const BACK = [{ path: [[-.56, .2, .02], [-.25, .3, .2], [.2, .24, .2], [.56, .12, .02]], r: [.15, .22, .22, .15] }, { path: [[-.36, -.5, .0], [-.2, -.25, .12], [-.08, .08, .1]], r: [.14, .19, .15] }, { path: [[.36, -.5, .0], [.22, -.25, .12], [.1, .08, .1]], r: [.14, .19, .15] }];

/** A taller stitch, h high: two legs side by side, the yarn-over lying across them, and the bar along the top. */
function tall(h, back) {
  const b = -h / 2, t = h / 2, y = h > 1.6 ? .02 : t - .5, m = back ? -1 : 1, z = back ? .8 : 1, leg = (s) => ({ path: [[.04 * s, b - .32, -.05], [.11 * s, b + .2, .12 * z], [.16 * s, 0, .17 * z], [.24 * s, t - .25, .16 * z], [.33 * s, t + .02, .02]], r: [.1, .17, .19, .21, .14] });
  return [leg(-1), leg(1), { path: [[-.34 * m, y - .2, .02], [-.05 * m, y - .03, .3], [.32 * m, y + .18, .04]], r: [.11, .18, .11] }, { path: [[-.56, t - .02, 0], [0, t + .05, back ? .24 : .12], [.56, t - .02, 0]], r: [.13, back ? .2 : .16, .13] }];
}
const LINK = [1, -1].map((s) => ({ path: [[-.56, 0, .02], [-.1, .17 * s, .12], [.38, .08 * s, .1], [.56, 0, .02]], r: [.1, .17, .17, .1] }));

function ply() { // three plies twisted together, with loose fibres
  const n = 128, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), d = g.createImageData(n, n); let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const k = Math.abs(Math.sin((x / n * 2 + y / n * 2) * Math.PI)), v = 170 + 80 * k ** .6 + (rnd() - .5) * 26, i = (y * n + x) * 4; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  g.putImageData(d, 0, 0); g.lineWidth = .7; for (let i = 0; i < 260; i++) { g.strokeStyle = `rgba(${rnd() > .5 ? '255,255,255' : '60,60,60'},.3)`; g.beginPath(); const x = rnd() * n, y = rnd() * n; g.moveTo(x, y); g.lineTo(x + 5 + rnd() * 9, y - 8 - rnd() * 10); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export class Stage {
  constructor(canvas) {
    this.canvas = canvas; const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); r.setPixelRatio(Math.min(2, devicePixelRatio)); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.shadowMap.autoUpdate = false; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene(); this.scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), .04).texture; this.scene.environmentIntensity = .42;
    this.camera = new THREE.PerspectiveCamera(28, 1, .5, 900); this.camera.position.set(18, 14, 70); const o = this.orbit = new OrbitControls(this.camera, canvas); o.enableDamping = false; o.maxDistance = 420; o.minDistance = 6; o.addEventListener('change', () => this.draw());
    const sun = this.sun = new THREE.DirectionalLight('#fff4e6', 2.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 6; sun.shadow.normalBias = .3; this.scene.add(sun, sun.target, new THREE.HemisphereLight('#fff', '#d9a7a0', .75));
    const tex = ply(); this.yarn = () => new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 1.6, vertexColors: true, roughness: .95, envMapIntensity: .9 }); this.mats = [this.yarn(), this.yarn()]; this.core = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }); this.bead = new THREE.MeshPhysicalMaterial({ color: '#17110f', roughness: .12, clearcoat: 1 });
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.ShadowMaterial({ color: '#7a2438', opacity: .24 })); this.floor.rotation.x = -Math.PI / 2; this.floor.receiveShadow = true; this.scene.add(this.floor);
    const lod = (l) => [strands(l, 8, 7), strands(l, 5, 5), strands(l, 4, 3)]; this.sts = { sc: { front: lod(FRONT), back: lod(BACK), y: H * 1.04 }, hdc: { front: lod(tall(TALL.hdc)), back: lod(tall(TALL.hdc, true)), y: 1.03 }, dc: { front: lod(tall(TALL.dc)), back: lod(tall(TALL.dc, true)), y: 1.02 } }; this.link = lod(LINK); for (const s of Object.values(this.sts)) s.inside = s.back[0].clone().rotateY(Math.PI).translate(0, 0, -.12); this.group = new THREE.Group(); this.scene.add(this.group); this.ray = new THREE.Raycaster(); this.cores = []; this.beads = []; this.frames = 0;
    new ResizeObserver(() => this.size()).observe(canvas.parentElement); this.size();
  }
  size() { const b = this.canvas.parentElement.getBoundingClientRect(); if (!b.width || !b.height) return; this.renderer.setSize(b.width, b.height, false); this.camera.aspect = b.width / b.height; this.camera.updateProjectionMatrix(); if (this.last) this.fit(); this.draw(); }
  draw() { if (!this.due) this.due = requestAnimationFrame(() => this.now()); }
  now() { if (this.due) cancelAnimationFrame(this.due); this.due = 0; if (this.stale) { this.renderer.shadowMap.needsUpdate = true; this.stale = false; } this.renderer.render(this.scene, this.camera); this.frames++; }
  clear() { this.group.traverse((o) => { if (o.isInstancedMesh) o.dispose(); if (o.userData.own) o.geometry.dispose(); }); this.group.clear(); this.cores = []; this.beads = []; }
  mesh(geo, m, count, matrix, color) { const o = new THREE.InstancedMesh(geo, m, 0); o.instanceMatrix = matrix; o.instanceColor = color; o.count = count; o.frustumCulled = false; o.receiveShadow = true; return o; }

  /** only: { id, upto } draws one piece, standing as it is worked, up to a round. */
  toy(doc, built, only) {
    this.clear(); const inks = doc.colors.map((c) => new THREE.Color(c.hex)), total = built.list.reduce((a, s) => a + stitches(s) * s.copies.length, 0), low = total > 6000 ? 1 : 0;
    for (const s of built.list) {
      if (only && s.piece.id !== only.id) continue; const kind = this.sts[s.piece.st], N = only ? only.upto : s.N, count = s.counts.slice(0, N).reduce((a, b) => a + b, 0), M = new Float32Array(count * 16), C = new Float32Array(count * 3), m = new THREE.Matrix4(); let q = 0, seed = 1; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647 - .5;
      for (let i = 0; i < N; i++) for (let j = 0; j < s.counts[i]; j++, q++) {
        const n = s.counts[i], t = height(s, i, j), f = (j + .5) / n, a = angle(s, f), w = surf(s, t, a), e = .5 / n, l = surf(s, t, angle(s, f - e)).p, r = surf(s, t, angle(s, f + e)).p, wide = Math.min(1.5, Math.max(.45, Math.hypot(l[0] - r[0], l[1] - r[1], l[2] - r[2]) * 1.03));
        const y = V(w.up), z = V(w.n), x = new THREE.Vector3().crossVectors(y, z).normalize(), tilt = rnd() * .13; x.addScaledVector(y, tilt); y.addScaledVector(x, -tilt); const puff = 1 + rnd() * .12;
        m.makeBasis(x.multiplyScalar(wide), y.multiplyScalar(kind.y * (i ? 1 : .8)), z.multiplyScalar(puff * Math.min(1.1, .5 + wide * .5))).setPosition(w.p[0] + w.n[0] * rnd() * .05, w.p[1], w.p[2] + w.n[2] * rnd() * .05); m.toArray(M, q * 16); const c = inks[s.colors[i][j]] || inks[0], sh = 1 + rnd() * .09; C[q * 3] = c.r * sh; C[q * 3 + 1] = c.g * sh; C[q * 3 + 2] = c.b * sh;
      }
      const matrix = new THREE.InstancedBufferAttribute(M, 16), color = new THREE.InstancedBufferAttribute(C, 3), g = this.skin(s, N, inks), stand = new THREE.Matrix4().makeTranslation(0, s.y0, 0);
      (only ? [null] : s.copies).forEach((copy, k) => {
        const h = new THREE.Group(); h.matrixAutoUpdate = false; h.matrix.copy(only ? stand : mat(copy).multiply(mat(s.frame))); const core = new THREE.Mesh(g, this.core); core.castShadow = true; core.userData = { own: true, id: s.piece.id, copy: k, s }; h.add(core, this.mesh(kind.front[low], this.mats[0], count, matrix, color)); if (only) h.add(this.mesh(kind.inside, this.mats[0], count, matrix, color)); this.group.add(h); this.cores.push(core);
      });
      if (only && N < s.N) { const w = surf(s, N, Math.PI), ringy = new THREE.Mesh(new THREE.TorusGeometry(.62, .12, 10, 28, 5.4), new THREE.MeshStandardMaterial({ color: '#1f9c8f', roughness: .35 })); ringy.userData.own = true; ringy.castShadow = true; ringy.position.set(w.p[0] + w.n[0] * .3, w.p[1] + s.y0 + .15, w.p[2] + w.n[2] * .3); this.group.add(ringy); }
    }
    if (!only) for (const [k, b] of built.marks.entries()) this.mark(b, k, doc, inks);
    let box = built.box; if (only) { const s = built.by.get(only.id), r = Math.max(4, ...s.rings.slice(0, only.upto + 1).map((x) => x[0])) * s.wide + .3; box = [[-r, 0, -r], [r, Math.max(2, s.rings[only.upto][1]), r]]; } this.floor.visible = true; this.done(box, only ? -1 : 1);
  }
  /** The cloth under the stitches. It closes the gaps, throws the shadow and is what a pointer hits. */
  skin(s, N, inks) {
    const pos = [], uv = [], col = [], idx = [], S = 60, put = (p, n, a, t, c) => { pos.push(p[0] - n[0] * .1, p[1] - n[1] * .1, p[2] - n[2] * .1); uv.push(a, t); col.push(c.r * .5, c.g * .5, c.b * .5); };
    for (let k = 0; k <= N; k++) for (let j = 0; j <= S; j++) { const f = j / S, a = Math.PI - TAU * f, w = surf(s, k, a), i = Math.max(0, k - 1), g = along(s, a === Math.PI ? a - 1e-6 : a); put(w.p, w.n, a, k, inks[s.colors[i][Math.min(s.counts[i] - 1, Math.floor(g * s.counts[i]))]] || inks[0]); }
    for (let k = 0; k < N; k++) for (let j = 0; j < S; j++) { const a = k * (S + 1) + j, b = a + S + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    if (N) for (const k of N === s.N ? [0, N] : [0]) { const at = pos.length / 3, y = ring(s, k)[1]; put([0, y, 0], [0, 0, 0], 0, k, inks[s.colors[Math.max(0, k - 1)][0]] || inks[0]); for (let j = 0; j < S; j++) idx.push(at, k * (S + 1) + j, k * (S + 1) + j + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }
  mark(b, k, doc, inks) {
    const { mark: m, s, spots } = b, R = m.size / 20 / doc.cm, one = m.kind === 'smile' ? [new THREE.TubeGeometry(new THREE.CatmullRomCurve3(spots.map((q) => V(q.p).addScaledVector(V(q.n), .42))), 40, .17, 8)] : [];
    for (const copy of s.copies) {
      const h = new THREE.Group(); h.matrixAutoUpdate = false; mat(copy, h.matrix); const own = (o) => { o.castShadow = true; o.userData = { own: true, mark: k }; h.add(o); this.beads.push(o); };
      if (one.length) own(new THREE.Mesh(one[0], new THREE.MeshStandardMaterial({ color: inks[m.color] || inks[0], roughness: .95 })));
      else for (const q of spots) { const g = new THREE.SphereGeometry(R, 32, 20); if (m.kind === 'nose') { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) / R; p.setX(i, p.getX(i) * (1 + .42 * y)); p.setY(i, p.getY(i) * .74); } g.computeVertexNormals(); } g.scale(1, 1, .62); const o = new THREE.Mesh(g, this.bead), z = V(q.n), x = new THREE.Vector3().crossVectors(V(q.up), z).normalize(), y = new THREE.Vector3().crossVectors(z, x); o.matrixAutoUpdate = false; o.matrix.makeBasis(x, y, z).setPosition(V(q.p).addScaledVector(z, .3)); own(o); }
      this.group.add(h);
    }
  }
  /** Many of one stitch from lines [x, y, x, y] in a plane, each with a colour. */
  lines(geo, list, inks, long, deep = 1) {
    const M = new Float32Array(list.length * 16), C = new Float32Array(list.length * 3), m = new THREE.Matrix4(), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(); let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647 - .5;
    list.forEach(([[a, b, c, d], k], i) => { const L = Math.hypot(c - a, d - b) || 1, u = (c - a) / L, v = (d - b) / L; if (long === 'x') { x.set(u, v, 0).multiplyScalar(L); y.set(-v, u, 0); } else { y.set(u, v, 0).multiplyScalar(L / long); x.set(v, -u, 0).multiplyScalar(.98); } m.makeBasis(x, y, z.set(0, 0, deep * (1 + rnd() * .12))).setPosition((a + c) / 2 + rnd() * .04, (b + d) / 2 + rnd() * .04, rnd() * .05).toArray(M, i * 16); const q = inks[k] || inks[0], sh = 1 + rnd() * .09; C.set([q.r * sh, q.g * sh, q.b * sh], i * 3); });
    this.group.add(this.mesh(geo, this.mats[0], list.length, new THREE.InstancedBufferAttribute(M, 16), new THREE.InstancedBufferAttribute(C, 3)));
  }
  granny(doc, only) {
    this.clear(); const l = lay(doc, only), inks = doc.colors.map((c) => new THREE.Color(c.hex)), n = l.st.length, low = n > 9000 ? 2 : n > 2500 ? 1 : 0; this.lines(this.sts.dc.front[low], l.st, inks, TALL.dc / 1.02); this.lines(this.link[low], l.ch, inks, 'x'); if (l.sc.length) this.lines(this.sts.sc.front[low], l.sc, inks, 1, 1.1);
    const [a, b] = l.box, plate = new THREE.Mesh(new THREE.PlaneGeometry(b[0] - a[0], b[1] - a[1]), this.core); plate.visible = false; plate.userData = { own: true, granny: doc }; this.group.add(plate); this.cores.push(plate); this.floor.visible = false; this.done(l.box);
  }
  flat(doc, upto = doc.cells.length) {
    this.clear(); const rows = doc.cells.length, cols = doc.cells[0].length, inks = doc.colors.map((c) => new THREE.Color(c.hex)), low = rows * cols > 5000 ? 1 : 0, kind = this.sts[doc.st], H = TALL[doc.st]; let seed = 3; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647 - .5;
    for (const side of [0, 1]) {
      const list = []; for (let y = side; y < upto; y += 2) for (let x = 0; x < cols; x++) list.push([x, y]); const M = new Float32Array(list.length * 16), C = new Float32Array(list.length * 3), m = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), p = new THREE.Vector3(), k = new THREE.Vector3();
      list.forEach(([x, y], i) => { m.compose(p.set(x + .5 - cols / 2 + rnd() * .05, (y + .5) * H, rnd() * .05), q.setFromEuler(e.set(0, 0, rnd() * .1)), k.set(1.02, kind.y, 1 + rnd() * .12)).toArray(M, i * 16); const c = inks[doc.cells[y][x]] || inks[0], sh = 1 + rnd() * .09; C.set([c.r * sh, c.g * sh, c.b * sh], i * 3); });
      this.group.add(this.mesh((side ? kind.back : kind.front)[low], this.mats[0], list.length, new THREE.InstancedBufferAttribute(M, 16), new THREE.InstancedBufferAttribute(C, 3)));
    }
    if (upto) { const data = new Uint8Array(cols * upto * 4); for (let y = 0; y < upto; y++) for (let x = 0; x < cols; x++) { const c = inks[doc.cells[y][x]] || inks[0]; data.set([c.r * 110, c.g * 110, c.b * 110, 255], (y * cols + x) * 4); } const t = new THREE.DataTexture(data, cols, upto); t.needsUpdate = true; const o = new THREE.Mesh(new THREE.BoxGeometry(cols, upto * H, .12), new THREE.MeshStandardMaterial({ map: t, roughness: 1 })); o.position.set(0, upto * H / 2, -.02); o.castShadow = true; o.userData = { own: true, cloth: H }; o.updateMatrixWorld(); this.group.add(o); this.cores.push(o); }
    this.floor.visible = false; this.done([[-cols / 2, 0, -.5], [cols / 2, rows * H, .5]]);
  }
  done(box, side = 1) {
    this.last = box; const c = box[0].map((v, i) => (v + box[1][i]) / 2), R = Math.hypot(...box[0].map((v, i) => box[1][i] - v)) / 2; this.floor.position.y = box[0][1] - .05; this.sun.position.set(c[0] - R * .9, c[1] + R * 1.7, c[2] + R * 1.35 * side); this.sun.target.position.set(...c); const s = this.sun.shadow.camera; s.left = s.bottom = -R * 1.25; s.right = s.top = R * 1.25; s.near = .1; s.far = R * 6; s.updateProjectionMatrix(); this.group.updateMatrixWorld(true); this.stale = true; this.draw();
  }
  /** Moves the camera so that everything is in view. from: a direction to look from; without it the direction stays. */
  fit(from) {
    const b = this.last, c = V(b[0].map((v, i) => (v + b[1][i]) / 2)), d = from ? V(from).normalize() : this.camera.position.clone().sub(this.orbit.target).normalize(), t = Math.tan(this.camera.fov * Math.PI / 360), a = this.camera.aspect, m = new THREE.Matrix4().lookAt(d, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(); m.extractBasis(x, y, z); let D = 8;
    for (let i = 0; i < 8; i++) { const p = V([b[i & 1][0], b[i >> 1 & 1][1], b[i >> 2][2]]).sub(c), lim = .86; D = Math.max(D, p.dot(z) + Math.abs(p.dot(x)) / (t * a * lim), p.dot(z) + Math.abs(p.dot(y)) / (t * lim)); }
    this.orbit.target.copy(c); this.camera.position.copy(c).addScaledVector(d, D); this.orbit.update(); this.draw();
  }
  aim(x, y) { const r = this.canvas.getBoundingClientRect(); this.ray.setFromCamera(new THREE.Vector2((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2), this.camera); }
  /** What is under a point of the window. on: only this piece. */
  hit(x, y, on) {
    this.aim(x, y); const h = this.ray.intersectObjects(on ? this.cores.filter((c) => c.userData.id === on) : [...this.cores, ...this.beads], false)[0]; if (!h) return null; const u = h.object.userData; if (u.mark != null) return { mark: u.mark };
    if (u.granny) { const q = at(u.granny, h.point.x, h.point.y); return q && { granny: true, ...q }; } if (u.cloth) { const p = h.point; return { cloth: true, i: Math.max(0, Math.floor(p.y / u.cloth)), j: Math.floor(p.x + h.object.geometry.parameters.width / 2) }; } const [a, t] = h.uv; return { id: u.id, copy: u.copy, a, t, s: u.s, ...stitch(u.s, t, a) };
  }
  screen(p) { const v = V(p).project(this.camera), r = this.canvas.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }
  picture(w, h, from) {
    const cam = [this.camera.position.clone(), this.orbit.target.clone(), this.camera.aspect], pr = this.renderer.getPixelRatio(), s = this.renderer.getSize(new THREE.Vector2()); this.renderer.setPixelRatio(1); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.fit(from); this.now(); const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(this.canvas, 0, 0);
    this.renderer.setPixelRatio(pr); this.renderer.setSize(s.x, s.y, false); this.camera.position.copy(cam[0]); this.orbit.target.copy(cam[1]); this.camera.aspect = cam[2]; this.camera.updateProjectionMatrix(); this.orbit.update(); this.now(); return c;
  }
}
