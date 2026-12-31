// Draws the yarn and the needles with three.js.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { YARN, LENGTH, thick } from './yarn.js';

const SIDES = 9;
/** A normal map and a colour map of three plies twisted together, with loose fibres. */
function plies() {
  const w = 128, h = 128, H = new Float32Array(w * h), C = new Uint8ClampedArray(w * h * 4), N = new Uint8ClampedArray(w * h * 4); let s = 5; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = ((x / w + y / h * 3) % 1); H[y * w + x] = Math.sqrt(Math.max(0, 1 - (2 * q - 1) ** 2)); }
  for (let k = 0; k < 900; k++) { let x = rnd() * w, y = rnd() * h; const a = -1.1 + (rnd() - .5) * 1.5, d = (rnd() - .4) * .22; for (let i = 0; i < 26; i++) { const o = (Math.floor(y + h) % h) * w + Math.floor(x + w) % w; H[o] += d; x += Math.cos(a) * .9; y += Math.sin(a) * .9; } }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = y * w + x, dx = H[y * w + (x + 1) % w] - H[y * w + (x + w - 1) % w], dy = H[((y + 1) % h) * w + x] - H[((y + h - 1) % h) * w + x], k = 1.7, l = Math.hypot(dx * k, dy * k, 1);
    N.set([127 - dx * k / l * 127, 127 - dy * k / l * 127, 127 + 127 / l, 255], o * 4); const v = 185 + 70 * Math.min(1, Math.max(0, H[o])); C.set([v, v, v, 255], o * 4);
  }
  const tex = (D, srgb) => { const t = new THREE.DataTexture(new Uint8Array(D.buffer), w, h); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  // loose fibres for the halo around the yarn
  const F = new Uint8ClampedArray(w * h * 4); for (let k = 0; k < w * h; k++) F.set([255, 255, 255, 0], k * 4);
  for (let k = 0; k < 170; k++) { let x = rnd() * w, y = rnd() * h, a = rnd() * 6.28; const b = (rnd() - .5) * .16; for (let i = 0; i < 30; i++) { F[((Math.floor(y + 2 * h) % h) * w + Math.floor(x + 2 * w) % w) * 4 + 3] = 150; x += Math.cos(a); y += Math.sin(a); a += b; } }
  return { map: tex(C, true), normal: tex(N), fibre: tex(F, true) };
}

/** Tubes along many lines in one mesh. */
class Yarns {
  constructor(tex) {
    this.geo = new THREE.BufferGeometry(); this.cap = 0;
    this.mat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .95, map: tex.map, normalMap: tex.normal, sheen: .25, sheenRoughness: .6, sheenColor: new THREE.Color('#ffffff'), side: THREE.DoubleSide });
    this.halo = new THREE.MeshBasicMaterial({ vertexColors: true, map: tex.fibre, opacity: .55, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.halo.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normal * .03;'); };
    this.mesh = new THREE.Mesh(this.geo, this.mat); this.fuzz = new THREE.Mesh(this.geo, this.halo); this.mesh.castShadow = this.mesh.receiveShadow = true; for (const m of [this.mesh, this.fuzz]) m.frustumCulled = false; this.fuzz.renderOrder = 2;
  }
  grow(n) {
    if (n <= this.cap) return; this.cap = Math.ceil(n * 1.4); const v = this.cap * (SIDES + 1);
    for (const [k, c] of [['position', 3], ['normal', 3], ['color', 3], ['uv', 2]]) this.geo.setAttribute(k, new THREE.BufferAttribute(new Float32Array(v * c), c).setUsage(THREE.DynamicDrawUsage));
    this.geo.setIndex(new THREE.BufferAttribute(new Uint32Array(this.cap * SIDES * 6), 1).setUsage(THREE.DynamicDrawUsage));
  }
  set(lines) { // [{ p: points, c: [r, g, b] }]
    let n = 0; for (const l of lines) n += l.p.length; this.grow(n);
    const P = this.geo.attributes.position.array, N = this.geo.attributes.normal.array, C = this.geo.attributes.color.array, U = this.geo.attributes.uv.array, I = this.geo.index.array; let v = 0, i = 0;
    for (const { p, c } of lines) {
      let nx = 0, ny = 0, nz = 1, d = 0; const m = p.length;
      for (let k = 0; k < m; k++) {
        const a = p[Math.max(0, k - 1)], b = p[Math.min(m - 1, k + 1)], q = p[k]; let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const L = Math.hypot(tx, ty, tz) || 1; tx /= L; ty /= L; tz /= L;
        let e = nx * tx + ny * ty + nz * tz; nx -= tx * e; ny -= ty * e; nz -= tz * e; let l = Math.hypot(nx, ny, nz); if (l < .05) { nx = ty; ny = tz; nz = tx; e = nx * tx + ny * ty + nz * tz; nx -= tx * e; ny -= ty * e; nz -= tz * e; l = Math.hypot(nx, ny, nz) || 1; } nx /= l; ny /= l; nz /= l;
        const bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx; if (k) d += Math.hypot(q[0] - p[k - 1][0], q[1] - p[k - 1][1], q[2] - p[k - 1][2]);
        for (let s = 0; s <= SIDES; s++) {
          const A = s / SIDES * Math.PI * 2, x = Math.cos(A), y = Math.sin(A), X = nx * x + bx * y, Y = ny * x + by * y, Z = nz * x + bz * y, o = v * 3;
          P[o] = q[0] + X * YARN; P[o + 1] = q[1] + Y * YARN; P[o + 2] = q[2] + Z * YARN; N[o] = X; N[o + 1] = Y; N[o + 2] = Z; C[o] = c[0]; C[o + 1] = c[1]; C[o + 2] = c[2]; U[v * 2] = s / SIDES * 3; U[v * 2 + 1] = d / 1.5;
          if (k < m - 1 && s < SIDES) { const w = v + SIDES + 1; I[i++] = v; I[i++] = v + 1; I[i++] = w; I[i++] = v + 1; I[i++] = w + 1; I[i++] = w; }
          v++;
        }
      }
    }
    for (const k of ['position', 'normal', 'color', 'uv']) { const a = this.geo.attributes[k]; a.clearUpdateRanges(); a.addUpdateRange(0, v * a.itemSize); a.needsUpdate = true; } this.geo.index.clearUpdateRanges(); this.geo.index.addUpdateRange(0, i); this.geo.index.needsUpdate = true; this.geo.setDrawRange(0, i);
  }
}

function wood() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 1024; const g = c.getContext('2d'); g.fillStyle = '#e2bd86'; g.fillRect(0, 0, 64, 1024); let s = 9; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 260; k++) { g.fillStyle = `rgba(${rnd() < .5 ? '140,88,38' : '250,222,170'},${.05 + rnd() * .16})`; g.fillRect(rnd() * 64, rnd() * 1024 - 200, .6 + rnd() * 1.6, 120 + rnd() * 700); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
function stick(map, cap) {
  const pts = [[0, .015]]; for (let k = 0; k <= 26; k++) { const s = (k / 26) ** 1.6 * 2; pts.push([thick(s) * Math.min(1, .55 + k * .2), s]); } pts.push([thick(9), LENGTH]);
  const g = new THREE.Group(), m = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, -y)).reverse(), 28), new THREE.MeshPhysicalMaterial({ map, roughness: .42, clearcoat: .35, clearcoatRoughness: .3 }));
  const k = new THREE.Mesh(new THREE.SphereGeometry(.52, 24, 16), new THREE.MeshPhysicalMaterial({ color: cap, roughness: .3, clearcoat: .6 })); k.position.y = -LENGTH; g.add(m, k); g.traverse((o) => { o.castShadow = o.receiveShadow = true; }); return g;
}

export class Stage {
  constructor(canvas) {
    this.canvas = canvas; const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true }); r.setPixelRatio(Math.min(2, devicePixelRatio)); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = .92;
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color('#aebfd9'); this.cam = new THREE.PerspectiveCamera(28, 1, .5, 120); this.cam.position.set(0, 2.5, 17);
    this.ctl = new OrbitControls(this.cam, canvas); Object.assign(this.ctl, { enableDamping: true, dampingFactor: .12, enablePan: false, minDistance: 6, maxDistance: 45 });
    const sun = new THREE.DirectionalLight('#fff4e2', 3.1); sun.position.set(-6, 11, 10); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 9, bottom: -11, near: 1, far: 40 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .02; sun.shadow.radius = 3;
    const fill = new THREE.DirectionalLight('#c3d4ff', .9); fill.position.set(8, 2, 6); const rim = new THREE.DirectionalLight('#ffffff', 1.1); rim.position.set(2, 6, -9); this.scene.add(sun, fill, rim, new THREE.HemisphereLight('#eef3ff', '#8b86a8', 1.5));
    // a table behind the work, so that shadows show how far things are away
    this.table = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ opacity: .16, color: '#1f2a55' })); this.table.position.z = -3.6; this.table.receiveShadow = true; this.scene.add(this.table);
    const tex = plies(), map = wood(); this.group = new THREE.Group(); this.work = new THREE.Group(); this.yarn = new Yarns(tex); this.L = stick(map, '#22356f'); this.R = stick(map, '#22356f'); this.work.add(this.yarn.mesh, this.yarn.fuzz, this.L, this.R); this.group.add(this.work); this.scene.add(this.group);
    this.look = { at: new THREE.Vector3(0, -.8, 0), from: null };
  }
  /** Which part of the canvas is free: the view is centred there. */
  size(w, h, pad = {}) { this.w = w; this.h = h; this.r.setSize(w, h, false); this.cam.aspect = w / h; const { l = 0, r = 0, t = 0, b = 0 } = pad; this.cam.setViewOffset(w, h, (r - l) / 2, (b - t) / 2, w, h); this.free = [w - l - r, h - t - b]; this.cam.updateProjectionMatrix(); }
  /** Fits a box of w by h stitches around (x, y) into the free part. */
  fit({ x = 0, y = 0, w = 9, h = 7, az = 0, el = .12 }, jump) {
    const f = Math.tan(this.cam.fov * Math.PI / 360) * 2, d = Math.max(h * this.h / this.free[1] / f, w * this.w / this.free[0] / (f * this.cam.aspect)) + .6, at = new THREE.Vector3(x, y, 0), pos = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(d).add(at);
    if (jump) { this.cam.position.copy(pos); this.ctl.target.copy(at); this.ctl.update(); this.go = null; } else this.go = { pos, at, p0: this.cam.position.clone(), a0: this.ctl.target.clone(), t: 0 };
  }
  needle(o, N) { o.visible = !!N; if (!N) return; o.position.set(...N.tip); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...N.u)); }
  /** A frame from motion.js, with a colour for each line. */
  show(f, colour, { spin = 0, about = .5, mirror = false } = {}) {
    this.yarn.set(f.lines.map((l) => ({ p: l.p, c: colour(l) }))); this.needle(this.L, f.LN); this.needle(this.R, f.RN);
    this.work.position.x = -about; this.group.position.x = about * (mirror ? -1 : 1); this.group.rotation.y = mirror ? -spin : spin; this.group.scale.x = mirror ? -1 : 1;
  }
  /** Where a point of the work is on the screen. */
  screen(p) { const v = this.work.localToWorld(new THREE.Vector3(...p)).project(this.cam); return [(v.x + 1) / 2 * this.w, (1 - v.y) / 2 * this.h]; }
  draw(dt = .016) {
    if (this.go) { const g = this.go; g.t = Math.min(1, g.t + dt / .7); const k = g.t * g.t * (3 - 2 * g.t); this.cam.position.lerpVectors(g.p0, g.pos, k); this.ctl.target.lerpVectors(g.a0, g.at, k); if (g.t === 1) this.go = null; }
    this.ctl.update(); this.r.render(this.scene, this.cam);
  }
}
export const rgb = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
