// The gym: a wall at any angle, its holds, the climber, and what the forces do.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Q } from './body.js';
import { spot } from './holds.js';

// Bodies bend with dual quaternions (as in ../tatame): a plain blend of matrices would collapse knees and twisted forearms.
const C = THREE.ShaderChunk;
C.skinning_pars_vertex = `
#ifdef USE_SKINNING
  uniform mat4 bindMatrix, bindMatrixInverse; uniform highp sampler2D boneTexture;
  void addBone(float i, float w, inout vec4 r, inout vec4 d) { int x = int(i) * 2; vec4 q = texelFetch(boneTexture, ivec2(x, 0), 0); if (dot(q, r) < 0.) w = -w; r += w * q; d += w * texelFetch(boneTexture, ivec2(x + 1, 0), 0); }
  vec3 turnBy(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
#endif`;
C.skinbase_vertex = `
#ifdef USE_SKINNING
  vec4 dqR = vec4(0.), dqD = vec4(0.); addBone(skinIndex.x, skinWeight.x, dqR, dqD); addBone(skinIndex.y, skinWeight.y, dqR, dqD); addBone(skinIndex.z, skinWeight.z, dqR, dqD); addBone(skinIndex.w, skinWeight.w, dqR, dqD);
  { float l = 1. / length(dqR); dqR *= l; dqD *= l; }
#endif`;
C.skinnormal_vertex = `
#ifdef USE_SKINNING
  objectNormal = turnBy(dqR, objectNormal);
#endif`;
C.skinning_vertex = `
#ifdef USE_SKINNING
  transformed = turnBy(dqR, transformed) + 2. * (dqR.w * dqD.xyz - dqD.w * dqR.xyz + cross(dqR.xyz, dqD.xyz));
#endif`;
const NOISE = `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + 1.), f.x), f.y); }`;
export const COLOR = { L: '#37b6f0', R: '#ff8a3c', hold: '#f0bf2e', ok: '#8fd694', chalk: '#f5f2e8' };
const lin = (c) => { const k = new THREE.Color(c); return `vec3(${k.r.toFixed(4)}, ${k.g.toFixed(4)}, ${k.b.toFixed(4)})`; }, V3 = (a) => new THREE.Vector3(...a);

export class Stage {
  constructor(canvas, rig, bin) {
    this.canvas = canvas; this.rig = rig; const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NeutralToneMapping;
    const s = this.scene = new THREE.Scene(); s.background = new THREE.Color('#2b343c'); s.fog = new THREE.Fog('#2b343c', 9, 20); s.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), .04).texture; s.environmentIntensity = .42;
    const sun = this.sun = new THREE.DirectionalLight('#fff1dc', 2.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -2.4, right: 2.4, top: 2.8, bottom: -2.8, near: .5, far: 14 }); sun.shadow.bias = -.0004; sun.shadow.normalBias = .012; sun.shadow.radius = 5; s.add(sun, sun.target, new THREE.HemisphereLight('#dfe9f2', '#4b5a68', .7));
    this.wall = new THREE.Group(); s.add(this.wall); this.holds = new THREE.Group(); this.marks = new THREE.Group(); this.man = new THREE.Group(); this.wall.add(this.holds, this.marks, this.man); this.floor(); this.body(bin); this.signs();
    this.camera = new THREE.PerspectiveCamera(38, 1, .05, 60); const c = this.controls = new OrbitControls(this.camera, canvas); Object.assign(c, { enableDamping: true, dampingFactor: .08, minDistance: 1, maxDistance: 9, maxPolarAngle: 1.62, screenSpacePanning: true }); c.addEventListener('start', () => { this.mine = true; });
    this.look = { az: .5, el: .1, d: 4 }; this.goal = { ...this.look }; this.centre = new THREE.Vector3(0, 1.6, .2); this.focus = this.centre.clone(); this.first = true; this.ray = new THREE.Raycaster(); this.angle = 0; this.k = 1;
  }
  floor() {
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#3d5b78'; g.fillRect(0, 0, 512, 512); for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${Math.random() > .5 ? '255,255,255' : '0,10,20'},.03)`; g.fillRect(Math.random() * 512, Math.random() * 512, 3, 2); } g.fillStyle = 'rgba(10,20,30,.55)'; g.fillRect(0, 0, 512, 4); g.fillRect(0, 0, 4, 512);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(12, 12); t.anisotropy = 8; const m = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), new THREE.MeshStandardMaterial({ map: t, roughness: .8 })); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; this.scene.add(m);
  }
  /** Builds the wall for a problem. photo: a picture over the whole panel. */
  setRoute(route, { photo = null } = {}) {
    this.hints(null);
    this.route = route; this.angle = route.angle; this.wall.rotation.x = route.angle * Math.PI / 180; const w = this.w = route.width || 3, h = route.height || 4; if (this.panel) { this.wall.remove(this.panel); this.panel.geometry.dispose(); this.panel.material.forEach((m) => { m.map?.dispose(); m.dispose(); }); }
    let map; if (photo) { map = new THREE.Texture(photo); map.needsUpdate = true; } else {
      const c = document.createElement('canvas'), S = 256; c.width = w * S; c.height = h * S; const g = c.getContext('2d'); g.fillStyle = '#a9b3b8'; g.fillRect(0, 0, c.width, c.height); for (let i = 0; i < 26000; i++) { const d = Math.random(); g.fillStyle = `rgba(${d > .5 ? '255,255,250' : '30,40,50'},${.02 + .04 * Math.random()})`; g.fillRect(Math.random() * c.width, Math.random() * c.height, 1 + 3 * Math.random(), 1 + 2 * Math.random()); }
      g.fillStyle = 'rgba(30,38,46,.42)'; for (let y = .1; y < h; y += .2) for (let x = .1; x < w; x += .2) { g.beginPath(); g.arc(x * S, y * S, 2.4, 0, 7); g.fill(); } g.fillStyle = 'rgba(30,38,46,.35)'; for (let y = 0; y <= h; y += 1.25) g.fillRect(0, c.height - y * S, c.width, 2.5); g.fillRect(c.width / 2, 0, 2.5, c.height);
      g.fillStyle = 'rgba(30,38,46,.6)'; g.font = `600 ${S * .085}px "Barlow Semi Condensed", sans-serif`; for (let y = 1; y < h; y++) { g.fillRect(0, c.height - y * S, S * .1, 3); g.fillText(`${y} m`, S * .13, c.height - y * S + S * .03); } map = new THREE.CanvasTexture(c);
    } map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; const face = new THREE.MeshStandardMaterial({ map, roughness: .88 }), edge = new THREE.MeshStandardMaterial({ color: '#8a6d4b', roughness: .9 });
    this.panel = new THREE.Mesh(new THREE.BoxGeometry(w, h, .06), [edge, edge, edge, edge, face, edge]); this.panel.position.set(0, h / 2, -.03); this.panel.receiveShadow = this.panel.castShadow = true; this.wall.add(this.panel); this.setHolds(route, !!photo);
  }
  setHolds(route, flat = false) {
    this.route = route; this.flat = flat; for (const m of [...this.holds.children]) { m.traverse((o) => { o.geometry?.dispose(); if (o.material?.map) o.material.map.dispose(); }); this.holds.remove(m); }
    route.holds.forEach((h, i) => {
      const g = new THREE.Group(); g.position.set(h.u, h.v, 0); g.userData.id = h.id; const z = h.size || 1, top = h.id === route.top, start = route.start?.includes(h.id);
      if (!flat) { const m = new THREE.Mesh(shape(h.kind), this.resin ||= new THREE.MeshStandardMaterial({ color: COLOR.hold, roughness: .62, vertexColors: true })); m.scale.setScalar(z); m.rotation.z = ((h.dir ?? 90) - 90) * Math.PI / 180; m.castShadow = m.receiveShadow = true; g.add(m); }
      const rad = h.kind === 'foot' ? .055 : .10; if (flat || top || start) { const ring = new THREE.Mesh(new THREE.RingGeometry(rad * z + .012, rad * z + (flat ? .022 : .026), 40), new THREE.MeshBasicMaterial({ color: top ? COLOR.ok : start ? COLOR.chalk : COLOR.hold, side: THREE.DoubleSide, toneMapped: false })); ring.position.z = .004; g.add(ring); }
      if (h.kind !== 'foot' && Math.abs((h.dir ?? 90) - 90) > 12 || flat && h.kind !== 'foot') { const a = (h.dir ?? 90) * Math.PI / 180, t = new THREE.Mesh(new THREE.ConeGeometry(.018, .04, 3), new THREE.MeshBasicMaterial({ color: COLOR.chalk, toneMapped: false })); t.position.set(Math.cos(a) * (rad * z + .055), Math.sin(a) * (rad * z + .055), .008); t.rotation.z = a + Math.PI / 2; t.scale.z = .2; g.add(t); }       // points into the good side: this is where the fingers go
      const word = top ? 'TOP' : start ? 'START' : '', n = label(word ? `${i + 1}  ${word}` : `${i + 1}`); n.position.set(rad * z + .03, -rad * z * .6 - .03, .012); n.position.x += n.geometry.parameters.width / 2; g.add(n); const hit = new THREE.Mesh(new THREE.CircleGeometry(Math.max(.10, rad * z + .03), 20), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })); hit.position.z = .05; hit.userData.id = h.id; g.add(hit); this.holds.add(g);
    });
  }

  body(bin) {
    const { body, n } = this.rig, T = new THREE.TextureLoader(), load = (f) => { const t = T.load('data/' + f); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 8; return t; }, skinMap = load('you.webp'), i = this.rig.i, head = i.head, neck = i.neck;
    this.tex = new THREE.DataTexture(this.rig.dual, n * 2, 1, THREE.RGBAFormat, THREE.FloatType); const skeleton = { boneTexture: this.tex, bones: [], update() {}, computeBoneTexture() {}, dispose() {} }; this.U = { headless: { value: 0 }, skinMap: { value: skinMap } }; this.parts = [];
    const make = (part, o, code) => {
      const p = body.parts[part], g = new THREE.BufferGeometry(), at = (A, [a, l]) => new A(bin, a, l), count = p.pos[1] / 3, pos = at(Float32Array, p.pos).slice(), nor = at(Int8Array, p.nor), idx = at(Uint16Array, p.index), bi = at(Uint8Array, p.bone), bw = at(Uint8Array, p.weight), sd = at(Float32Array, p.sd), two = new Float32Array(count * 2);
      for (let v = 0; v < count; v++) { let h = 0; for (let j = 0; j < 4; j++) if (bi[4 * v + j] === head || bi[4 * v + j] === neck) h += bw[4 * v + j] / 255; two[2 * v] = sd[v]; two[2 * v + 1] = h; }
      g.setIndex(new THREE.BufferAttribute(idx, 1)); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); if (part === 'skin') { shoes(pos, idx, count); g.computeVertexNormals(); weld(g, pos); } else g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
      g.setAttribute('uv', new THREE.BufferAttribute(at(Uint16Array, p.uv), 2, true)); g.setAttribute('skinIndex', new THREE.BufferAttribute(bi, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(bw, 4, true)); g.setAttribute('extra', new THREE.BufferAttribute(two, 2));
      const m = new THREE.MeshPhysicalMaterial(o), cut = part === 'rash' || part === 'shorts' ? 'if (vExtra.x < 0.) discard;' : '', toes = part === 'skin' ? 'if (vExtra.x < 4. && vRest.y < .1 && vRest.z > .112) discard;' : ''; m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, this.U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 extra; varying vec2 vExtra, vSkin; varying vec3 vRest;').replace('#include <project_vertex>', 'vExtra = extra; vRest = position; vSkin = uv;\n#include <project_vertex>');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vExtra, vSkin; varying vec3 vRest; uniform float headless; uniform sampler2D skinMap; float rough = -1.;${NOISE}`).replace('void main() {', `void main() {\n${cut}${toes} if (headless > .5 && (vExtra.y > .3 || (abs(vRest.x) < .21 && vRest.y > .93))) discard;`).replace('#include <color_fragment>', `#include <color_fragment>\n${code || ''}`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (rough >= 0.) roughnessFactor = rough;');
      }; m.customProgramCacheKey = () => part; const mesh = new THREE.SkinnedMesh(g, m); Object.assign(mesh, { skeleton, frustumCulled: false, castShadow: true, receiveShadow: true }); mesh.bindMatrix.identity(); mesh.bindMatrixInverse.identity(); mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 9);
      if (cut) { const dm = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); dm.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 extra; varying vec2 vExtra;').replace('#include <project_vertex>', 'vExtra = extra;\n#include <project_vertex>'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vExtra;').replace('void main() {', `void main() {\n${cut}`); }; dm.customProgramCacheKey = () => 'depthcut'; mesh.customDepthMaterial = dm; } mesh.renderOrder = 1; this.man.add(mesh); this.parts.push(mesh); return mesh;
    };
    const hy = body.rest[head][1].toFixed(4), hz = body.rest[head][2].toFixed(4), chalk = `{ float c = smoothstep(.09, .02, distance(vec3(abs(vRest.x), vRest.yz), vec3(.565, 1.0, .33))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .85, .82), c * (.35 + .5 * vn(vRest.xz * 90.))); }`;
    const skin = make('skin', { map: skinMap, roughness: .55, sheen: .22, sheenColor: '#ff8a66', sheenRoughness: .45 }, `{ vec3 h = vRest - vec3(0., ${hy}, ${hz}); float z = h.z + .010 * (vn(vRest.xy * 60.) - .5), line = z < -.02 ? mix(.004, .030, smoothstep(-.09, -.02, z)) : z < .022 ? mix(.030, .088, smoothstep(-.02, .012, z)) : z < .045 ? .052 : mix(.090, .128, smoothstep(.045, .105, z)), k = smoothstep(-.004, .007, h.y + .008 * (vn(vRest.xz * 160.) - .5) - line) * step(0., h.y + .02) * step(.8, vExtra.y);
      diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#2a1d15')} * (.8 + .5 * vn(vRest.xz * 700. + vRest.y * 500.)), k * .84); if (k > .5) rough = .85; } ${chalk}
      { float top = .078 + .018 * smoothstep(.02, -.05, vRest.z) - .012 * smoothstep(.0, .08, vRest.z); if (vRest.y < top) { diffuseColor.rgb = vRest.y < .017 ? ${lin('#17191b')} : ${lin('#c8392b')}; if (vRest.y > top - .008) diffuseColor.rgb = ${lin('#17191b')}; float strap = step(.075, vRest.z) * step(vRest.z, .105); diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#17191b')}, strap * step(.017, vRest.y)); rough = .7; } if (vExtra.x > 4.) { diffuseColor.rgb = vRest.z > .192 || vRest.y < .018 ? ${lin('#24282b')} : ${lin('#c8392b')}; rough = .6; } }`);
    const cap = new THREE.SkinnedMesh(caps(i.footL, i.footR), skin.material); Object.assign(cap, { skeleton, frustumCulled: false, castShadow: true, receiveShadow: true, renderOrder: 1 }); cap.bindMatrix.identity(); cap.bindMatrixInverse.identity(); cap.boundingSphere = skin.boundingSphere; this.man.add(cap);
    const fold = `{ float f = vn(vRest.xy * vec2(9., 26.) + vRest.z * 11.) * .6 + vn(vRest.zy * vec2(21., 48.)) * .4; diffuseColor.rgb *= .88 + .2 * f; }`;
    // a vest: the arms of the shirt show the skin below
    make('rash', { color: '#e9e6dc', roughness: .75 }, `{ float x = abs(vRest.x), a = .184; if (x > a) { diffuseColor.rgb = texture2D(skinMap, vSkin).rgb; rough = .55; } else { ${fold} if (x > a - .009) diffuseColor.rgb = ${lin('#2f6d62')}; } }`);
    make('shorts', { color: '#2f6d62', roughness: .8, side: THREE.DoubleSide }, fold); make('eyes', { map: load('eye.webp'), roughness: .12 }); make('brows', { map: load('brow.webp'), color: '#3a2a1e', transparent: true, alphaTest: .2, roughness: .9, side: THREE.DoubleSide }).castShadow = false;
  }

  /** Arrows for the pull of each hand and foot, the centre of the body and the line where its weight falls. */
  signs() {
    this.fx = new THREE.Group(); this.wall.add(this.fx); const flat = (color, o = {}) => new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, fog: false, toneMapped: false, ...o }); this.arrows = [0, 1, 2, 3].map((k) => { const g = new THREE.Group(), m = flat(k % 2 ? COLOR.R : COLOR.L), a = new THREE.Mesh(new THREE.CylinderGeometry(.011, .011, 1, 10).translate(0, .5, 0), m), b = new THREE.Mesh(new THREE.ConeGeometry(.034, .075, 14), m); a.renderOrder = b.renderOrder = 12; g.add(a, b); this.fx.add(g); return g; });
    this.dot = new THREE.Mesh(new THREE.SphereGeometry(.032, 20, 14), flat(COLOR.chalk)); this.dot.renderOrder = 13; this.rim = new THREE.Mesh(new THREE.SphereGeometry(.041, 20, 14), flat('#20262b')); this.rim.renderOrder = 12; this.plumb = new THREE.Mesh(new THREE.CylinderGeometry(.005, .005, 1, 6).translate(0, -.5, 0), flat(COLOR.chalk, { opacity: .75 })); this.plumb.renderOrder = 11; this.fx.add(this.dot, this.rim, this.plumb);
    this.trail = new THREE.Group(); this.wall.add(this.trail);
  }
  /** Shows a moment of a climb (from Player.sample), or nobody. */
  show(m, { forces = true, grip = ['jug', 'jug'], look = null, ease = 1 } = {}) {
    this.man.visible = !!m; this.fx.visible = !!m && forces && !this.eyes; if (!m) { this.now = null; return; } this.now = m; this.gaze = look; const k = this.k; this.man.scale.setScalar(k); this.rig.set(m.pose, grip, look, ease); this.tex.needsUpdate = true; const J = m.pose.J;
    if (!this.fx.visible) return; const up = new THREE.Vector3(0, 1, 0);
    m.force.forEach((f, i) => { const l = Math.hypot(...f), g = this.arrows[i]; g.visible = l > .03; if (!g.visible) return; const d = V3(f).multiplyScalar(-1 / l), len = .10 + .55 * l; g.position.set(...m.T[i].p.map((v) => v * k)); g.quaternion.setFromUnitVectors(up, d); g.children[0].scale.set(.7 + l, len, .7 + l); g.children[1].position.y = len; g.children[1].scale.setScalar(.7 + l); });
    const c = V3([J[Q.com], J[Q.com + 1], J[Q.com + 2]]).multiplyScalar(k), a = this.angle * Math.PI / 180, down = new THREE.Vector3(0, -Math.cos(a), Math.sin(a)); this.dot.position.copy(c); this.rim.position.copy(c); this.plumb.position.copy(c); this.plumb.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), down); const y = this.wall.localToWorld(c.clone()).y; this.plumb.scale.y = Math.max(.01, y);
  }
  /** L and R on the holds of a stance, and the way the hands went. */
  mark(stance, list = []) {
    this.marks.traverse((o) => { o.geometry?.dispose(); if (o.material?.map) o.material.map.dispose(); }); this.marks.clear(); if (stance) for (let k = 0; k < 4; k++) { const h = this.route.holds.find((x) => x.id === stance[k]); if (!h) continue; const both = (k < 2 && stance[0] === stance[1]), n = label(k % 2 ? 'R' : 'L', k % 2 ? COLOR.R : COLOR.L, k > 1); n.position.set(h.u + (both ? (k % 2 ? .06 : -.06) : 0), h.v, .09); n.material.depthTest = false; n.renderOrder = 8; this.marks.add(n); }
    for (const k of [0, 1]) { const P = []; for (const s of list) { const h = this.route.holds.find((x) => x.id === s[k]); if (h && P.at(-1)?.id !== h.id) P.push(h); } for (let i = 1; i < P.length; i++) { const a = new THREE.Vector3(P[i - 1].u, P[i - 1].v, .012), b = new THREE.Vector3(P[i].u, P[i].v, .012), l = a.distanceTo(b), side = new THREE.Vector3(-(b.y - a.y), b.x - a.x, 0).multiplyScalar(k ? -.09 : .09), curve = new THREE.QuadraticBezierCurve3(a, a.clone().add(b).multiplyScalar(.5).add(side), b), m = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, .008, 6), new THREE.MeshBasicMaterial({ color: k ? COLOR.R : COLOR.L, toneMapped: false, transparent: true, opacity: .8 })); if (l > .02) this.marks.add(m); } }
  }
  /** Thin frames around what was found in the photo. */
  hints(list, colours) { if (this.hint) { this.wall.remove(this.hint); this.hint.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); this.hint = null; } if (!list?.length) return; this.hint = new THREE.Group(); for (const p of list) { const w = p.w * this.w / 2 + .012, h = p.h * (this.route.height || 4) / 2 + .012, pts = Array.from({ length: 40 }, (_, i) => { const a = i / 40 * 2 * Math.PI, f = (v) => Math.sign(v) * Math.abs(v) ** .6; return new THREE.Vector3(f(Math.cos(a)) * w, f(Math.sin(a)) * h, 0); }); for (const [r, c] of [[.007, '#14181b'], [.0038, colours[p.colour]]]) { const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 40, r, 5, true), new THREE.MeshBasicMaterial({ color: c, toneMapped: false })); m.scale.z = .2; m.position.set((p.x - .5) * this.w, (1 - p.y) * (this.route.height || 4), r < .005 ? .004 : .002); this.hint.add(m); } } this.wall.add(this.hint); }
  select(id) { if (this.sel) { this.wall.remove(this.sel); this.sel = null; } const h = this.route?.holds.find((x) => x.id === id); if (!h) return; this.sel = new THREE.Mesh(new THREE.RingGeometry(.125, .14, 40), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false, side: THREE.DoubleSide })); this.sel.position.set(h.u, h.v, .02); this.wall.add(this.sel); }

  /** What is under a point of the screen: a hold, or a place on the wall. */
  pick(x, y) {
    const r = this.canvas.getBoundingClientRect(), under = this.camera.view?.enabled ? this.camera.view.offsetY : 0; this.ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), this.camera); void under;
    const hits = this.ray.intersectObjects(this.holds.children, true).filter((h) => h.object.userData.id !== undefined || h.object.parent.userData.id !== undefined); let best = null; const p = this.panel && this.ray.intersectObject(this.panel)[0], q = p && this.wall.worldToLocal(p.point.clone()); for (const h of hits) { const id = h.object.userData.id ?? h.object.parent.userData.id, o = this.route.holds.find((z) => z.id === id), d = q ? Math.hypot(o.u - q.x, o.v - q.y) : 0; if (!best || d < best.d) best = { id, d }; } return { id: best?.id ?? null, at: q ? [q.x, q.y] : null };
  }
  /** Screen place of a point of the wall frame (body lengths). */
  screen(p) { const v = V3(p).multiplyScalar(this.k); this.wall.localToWorld(v); v.project(this.camera); const w = this.canvas.clientWidth, h = this.canvas.clientHeight; return [(v.x + 1) / 2 * w, (1 - v.y) / 2 * h, v.z]; }
  aim([az, el, d], cut) { this.goal = { az: az * Math.PI / 180, el: el * Math.PI / 180, d }; this.mine = false; if (cut) this.first = true; }

  draw(dt) {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!w || !h) return; const ratio = Math.min(devicePixelRatio, this.poor ? 1 : 2), key = `${w}x${h}x${ratio}`, cam = this.camera; if (key !== this.size) { this.size = key; this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); this.first = true; }
    const U = this.under || 0, O = this.over || 0; if (U || O) cam.setViewOffset(w, h, 0, (U - O) / 2, w, h); else if (cam.view?.enabled) cam.clearViewOffset(); const tall = Math.max(1, h / Math.max(1, h - .9 * U - O), .74 * h / w);
    // the climber stays in the middle, or the whole wall when nobody is on it
    this.wall.updateMatrixWorld(); const J = this.now?.pose.J, hgt = this.route?.height || 4, c = J && !this.wide ? this.wall.localToWorld(new THREE.Vector3((J[0] + J[Q.chest]) / 2, J[1] + .22, J[2] * .6).multiplyScalar(this.k)) : this.wall.localToWorld(new THREE.Vector3(0, Math.min(hgt / 2, 1.9), .1)), e = this.first ? 1 : 1 - Math.exp(-dt * 3), before = this.centre.clone(); this.centre.lerp(c, e);
    this.sun.target.position.copy(this.centre); this.sun.position.copy(this.centre).add(new THREE.Vector3(-1.6, 3.6, 5)); this.U.headless.value = this.eyes && J ? 1 : 0;
    if (this.eyes && J) {
      const r = this.rig, y = r.body.rest[r.i.head], W = (p) => this.wall.localToWorld(V3(p).multiplyScalar(this.k)), p = W(r.point('head', [0, y[1] + .078, y[2] + .10])), f = W(r.point('head', [0, y[1] + .05, y[2] + 1.1])).sub(p).normalize(), up = W(r.point('head', [0, y[1] + 1.078, y[2] + .10])).sub(p).normalize(); if (cam.fov !== 84) { cam.fov = 84; cam.near = .02; cam.updateProjectionMatrix(); } const e = this.wall.worldToLocal(p.clone()), back = Math.max(0, .46 * this.k - e.z); e.z += back; e.y -= back * .25; const to = this.wall.localToWorld(V3(this.gaze || [e.x, e.y, 0]).multiplyScalar(this.gaze ? this.k : 1).lerp(new THREE.Vector3(e.x, e.y - .15, 0), .5)); if (!this.eyeAt || this.first) this.eyeAt = to.clone(); this.eyeAt.lerp(to, 1 - Math.exp(-dt * 4)); void f; cam.position.copy(this.wall.localToWorld(e)); cam.up.set(0, 1, 0).lerp(up, .3).normalize(); cam.lookAt(this.eyeAt); this.controls.enabled = false;
    } else {
      if (cam.fov !== 38) { cam.fov = 38; cam.near = .05; cam.up.set(0, 1, 0); cam.updateProjectionMatrix(); this.first = true; } this.controls.enabled = true;
      if (this.mine) { const m = this.centre.clone().sub(before); if (!this.wide) { cam.position.add(m); this.controls.target.add(m); } this.controls.update(); const o = cam.position.clone().sub(this.controls.target), l = o.length(); this.look = { az: Math.atan2(o.x, o.z), el: Math.asin(o.y / l), d: l / tall }; } else {
        const L = this.look, G = this.goal, k = this.first ? 1 : 1 - Math.exp(-dt * 2.8); let da = (G.az - L.az) % (2 * Math.PI); if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI; L.az += da * k; L.el += (G.el - L.el) * k; L.d += (G.d - L.d) * k; cam.position.set(Math.sin(L.az) * Math.cos(L.el), Math.sin(L.el), Math.cos(L.az) * Math.cos(L.el)).multiplyScalar(L.d * tall).add(this.centre); cam.position.y = Math.max(.12, cam.position.y); this.controls.target.copy(this.centre); cam.lookAt(this.centre);
      }
    } this.first = false; const far = cam.position.distanceTo(this.centre); this.scene.fog.near = far + 4; this.scene.fog.far = far + 15; cam.updateMatrixWorld(); this.renderer.render(this.scene, cam);
  }
}

/** A number or a letter on the wall. disc: on a coloured disc. */
function label(text, disc, small) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), f = '600 60px "Barlow Semi Condensed", sans-serif'; g.font = f; const w = disc ? 96 : Math.ceil(g.measureText(text).width) + 30; c.width = w; c.height = disc ? 96 : 76; g.font = f; g.textAlign = 'center'; g.textBaseline = 'middle'; if (disc) { g.fillStyle = disc; g.beginPath(); g.arc(48, 48, 46, 0, 7); g.fill(); g.fillStyle = '#14181b'; } else { g.fillStyle = 'rgba(24,29,33,.82)'; g.beginPath(); g.roundRect(0, 0, w, 76, 14); g.fill(); g.fillStyle = '#f5f2e8'; } g.fillText(text, w / 2, c.height / 2 + 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const h = disc ? (small ? .085 : .115) : .088; return new THREE.Mesh(new THREE.PlaneGeometry(h * w / c.height, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false, depthWrite: false }));
}

/** Holds are balls of resin pushed into shape. x along the edge, y to the good side, z out of the wall. */
const SHAPES = {}; function shape(kind) {
  if (SHAPES[kind]) return SHAPES[kind].clone(); const g = new THREE.IcosahedronGeometry(1, 24), p = g.attributes.position, col = new Float32Array(p.count * 3), n = (x, y, z) => Math.sin(x * 61 + y * 23) * Math.sin(y * 57 + z * 31) * Math.sin(z * 67 + x * 19), sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, S = { jug: [.088, .060, .066], edge: [.085, .030, .031], pinch: [.036, .085, .062], sloper: [.115, .095, .062], foot: [.040, .024, .031] }[kind], pw = { jug: .72, edge: .5, pinch: .8, sloper: 1, foot: .7 }[kind];
  for (let i = 0; i < p.count; i++) { let [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.sign(v) * Math.abs(v) ** pw); x *= S[0]; y *= S[1]; z = Math.max(-.002, z * S[2]); let worn = 0; if (kind === 'jug' && y > 0) { const top = .030 - .030 * sm(.050, .028, z) * sm(.080, .055, Math.abs(x)); y = Math.min(y, top); worn = sm(.012, .03, y); } if (kind === 'edge' || kind === 'foot') { if (y > .011) { y = .011 + (y - .011) * .12; worn = 1; } } if (kind === 'sloper') worn = sm(.0, .06, y); if (kind === 'pinch') { x *= 1 - .22 * sm(.05, 0, Math.abs(y)); worn = sm(.02, .032, Math.abs(x)); } const q = 1 + .022 * n(x * 3, y * 3, z * 3); p.setXYZ(i, x * q, y * q, z * q); const w = worn * (.35 + .25 * n(x * 9, y * 9, z * 5)); col.set([1 - .02 * w, 1 - .02 * w + .12 * w, 1 + 1.6 * w], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); weld(g, p.array); SHAPES[kind] = g; return g.clone();
}
/** Same normal for vertices in the same place, so that no seam shows. */
function weld(g, pos) { const n = g.attributes.normal.array, m = new Map(); for (let i = 0; i < pos.length; i += 3) { const k = `${Math.round(pos[i] * 1e5)},${Math.round(pos[i + 1] * 1e5)},${Math.round(pos[i + 2] * 1e5)}`; let a = m.get(k); if (!a) m.set(k, a = [0, 0, 0, []]); a[0] += n[i]; a[1] += n[i + 1]; a[2] += n[i + 2]; a[3].push(i); } for (const [x, y, z, l] of m.values()) { const d = Math.hypot(x, y, z) || 1; for (const i of l) { n[i] = x / d; n[i + 1] = y / d; n[i + 2] = z / d; } } }
/** The rubber front of both shoes: ovals that narrow to the tip. The toes below are not drawn. */
function caps(footL, footR) {
  const N = 14, M = 24, pos = [], idx = [], bone = [], from = .098, long = .142; for (const g of [1, -1]) { const o = pos.length / 3; for (let a = 0; a <= N; a++) { const t = Math.sin(a / N * Math.PI / 2), f = Math.sqrt(Math.max(0, 1 - t ** 3.2)), top = .070 - .034 * t, low = .003 + .007 * t * t, mid = (top + low) / 2, cx = g * (.206 - .016 * t); for (let b = 0; b < M; b++) { const w = b / M * 2 * Math.PI, c = Math.cos(w), s = Math.sin(w); pos.push(cx + Math.sign(c) * Math.abs(c) ** .85 * .050 * f, mid + Math.sign(s) * Math.abs(s) ** .8 * (top - low) / 2 * f, from + long * t); bone.push(g > 0 ? footL : footR, 0, 0, 0); } } for (let a = 0; a < N; a++) for (let b = 0; b < M; b++) { const p = o + a * M + b, q = o + a * M + (b + 1) % M; idx.push(p, q, p + M, q, q + M, p + M); } }
  const n = pos.length / 3, g = new THREE.BufferGeometry(), two = new Float32Array(n * 2).map((_, i) => (i % 2 ? 0 : 5)), weight = new Float32Array(n * 4).map((_, i) => (i % 4 ? 0 : 1)); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(bone, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4)); g.setAttribute('extra', new THREE.BufferAttribute(two, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/** Bare feet become climbing shoes: smooth, without the shape of ankle bones and toes. */
function shoes(pos, idx, count) {
  const key = (i) => `${Math.round(pos[3 * i] * 1e5)},${Math.round(pos[3 * i + 1] * 1e5)},${Math.round(pos[3 * i + 2] * 1e5)}`, one = new Map(), rep = new Int32Array(count); for (let i = 0; i < count; i++) { const k = key(i); if (!one.has(k)) one.set(k, i); rep[i] = one.get(k); } const near = new Map(); for (let f = 0; f < idx.length; f += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const p = rep[idx[f + a]], q = rep[idx[f + b]]; if (pos[3 * p + 1] > .11 && pos[3 * q + 1] > .11) continue; if (!near.has(p)) near.set(p, new Set()); if (!near.has(q)) near.set(q, new Set()); near.get(p).add(q); near.get(q).add(p); }
  const w = new Map(); for (const i of near.keys()) { const y = pos[3 * i + 1], z = pos[3 * i + 2]; if (y < .1) w.set(i, .15 + .85 * Math.max(0, Math.min(1, (z - .08) / .06))); } for (let s = 0; s < 26; s++) { const out = new Map(); for (const [i, k] of w) { let x = 0, y = 0, z = 0, n = 0; for (const j of near.get(i)) { x += pos[3 * j]; y += pos[3 * j + 1]; z += pos[3 * j + 2]; n++; } out.set(i, [x / n, y / n, z / n, k * .7]); } for (const [i, [x, y, z, k]] of out) { pos[3 * i] += (x - pos[3 * i]) * k; pos[3 * i + 1] += (y - pos[3 * i + 1]) * k; pos[3 * i + 2] += (z - pos[3 * i + 2]) * k; } }
  for (let i = 0; i < count; i++) if (rep[i] !== i) for (let j = 0; j < 3; j++) pos[3 * i + j] = pos[3 * rep[i] + j];
}
export { spot };
