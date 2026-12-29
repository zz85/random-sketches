// The mat, the light and the two athletes.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// Bodies bend with dual quaternions: a plain blend of matrices would collapse elbows, knees and twisted forearms.
// Two texels per bone in place of three.js's matrices; every material, also those of shadows and occlusion, gets it this way.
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

const LOOKS = [
  { skin: 'you.webp', tint: '#ffffff', hair: 1, top: '#1f4fc4', trim: '#eef0ea', band: '#0f2f86', bottom: '#15171c', bottomTrim: '#1f4fc4', stubble: '#2a1d15' },
  { skin: 'partner.webp', tint: '#ffffff', hair: 0, top: '#cbc8be', trim: '#8e2f22', band: '#bdb8ab', bottom: '#7a2a20', bottomTrim: '#e4e1d8', stubble: '#0c0908' },
];
const NOISE = `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + 1.), f.x), f.y); }`;

export class Stage {
  constructor(canvas, motion) {
    this.motion = motion; this.canvas = canvas;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = .92;
    const s = this.scene = new THREE.Scene(); s.background = new THREE.Color('#cfd2cb'); s.fog = new THREE.Fog('#cfd2cb', 6, 15); const pm = new THREE.PMREMGenerator(r); s.environment = pm.fromScene(new RoomEnvironment(), .04).texture; s.environmentIntensity = .4;
    const sun = this.sun = new THREE.DirectionalLight('#fff0d8', 2.7); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -1.7, right: 1.7, top: 1.7, bottom: -1.7, near: .5, far: 9 }); sun.shadow.bias = -.0004; sun.shadow.normalBias = .012; sun.shadow.radius = 4; s.add(sun, sun.target, new THREE.HemisphereLight('#e6eef6', '#59655a', .55));
    const fill = new THREE.DirectionalLight('#bcd2ff', .5); fill.position.set(-3, 2.2, -3); s.add(fill);
    this.world = new THREE.Group(); s.add(this.world); this.mat();
    this.camera = new THREE.PerspectiveCamera(36, 1, .05, 40); this.controls = new OrbitControls(this.camera, canvas); Object.assign(this.controls, { enableDamping: true, dampingFactor: .08, enablePan: false, minDistance: 1.3, maxDistance: 6, maxPolarAngle: 1.52, minPolarAngle: .08 });
    this.controls.addEventListener('start', () => { this.mine = true; }); this.look = { az: .5, el: .4, d: 2.8 }; this.goal = { ...this.look }; this.centre = new THREE.Vector3(0, .4, 0); this.first = true;
    this.bodies = [0, 1].map((k) => this.body(k)); this.trail(); this.nice(true);
  }

  mat() {
    const n = 1024, c = document.createElement('canvas'), h = document.createElement('canvas'); c.width = c.height = h.width = h.height = n; const g = c.getContext('2d'), b = h.getContext('2d'); g.fillStyle = '#6f8880'; g.fillRect(0, 0, n, n); b.fillStyle = '#808080'; b.fillRect(0, 0, n, n);
    // The weave of a judo mat, and the seams between four of them.
    for (let y = 0; y < n; y += 8) for (let x = 0; x < n; x += 16) { const o = (y / 8) % 2 * 8, v = Math.random(); g.fillStyle = `rgba(${v > .5 ? '255,255,250' : '10,30,26'},${.02 + .03 * Math.random()})`; g.fillRect(x + o, y, 15, 7); b.fillStyle = `rgb(${150 + 30 * v},${150 + 30 * v},${150 + 30 * v})`; b.fillRect(x + o + 1, y + 1, 13, 5); }
    for (const p of [0, n / 2]) for (const [x, y, w, l] of [[p, 0, 5, n], [0, p, n, 5]]) { g.fillStyle = 'rgba(14,28,25,.6)'; g.fillRect(x, y, w, l); b.fillStyle = '#101010'; b.fillRect(x, y, w + 2, l + 2); }
    const tex = (x, srgb) => { const t = new THREE.CanvasTexture(x); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(12, 12); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
    const m = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), new THREE.MeshStandardMaterial({ map: tex(c, true), bumpMap: tex(h), bumpScale: .6, roughness: .72 })); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; this.scene.add(m);
    const ring = new THREE.Mesh(new THREE.RingGeometry(3.4, 3.52, 96), new THREE.MeshStandardMaterial({ color: '#d9d3bd', roughness: .7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); ring.rotation.x = -Math.PI / 2; ring.position.y = .002; ring.receiveShadow = true; this.scene.add(ring);
  }

  body(who) {
    const { body, skin, n, dual } = this.motion, look = LOOKS[who], T = new THREE.TextureLoader(), load = (f) => { const t = T.load('data/' + f, () => { this.dirty = true; }); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 8; return t; };
    const tex = new THREE.DataTexture(dual[who], n * 2, 1, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true; const skeleton = { boneTexture: tex, bones: [], update() {}, computeBoneTexture() {}, dispose() {} };
    const U = { touch: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, -9, 0, .1)) }, pulse: { value: 0 }, headless: { value: 0 } }, meshes = [];
    const head = this.motion.index.head, neck = this.motion.index.neck;
    const make = (part, o, code) => {
      const p = body.parts[part], g = new THREE.BufferGeometry(), at = (T, [i, l]) => new T(skin, i, l); const count = p.pos[1] / 3;
      g.setAttribute('position', new THREE.BufferAttribute(at(Float32Array, p.pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(at(Int8Array, p.nor), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(at(Uint16Array, p.uv), 2, true)); g.setAttribute('skinIndex', new THREE.BufferAttribute(at(Uint8Array, p.bone), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(at(Uint8Array, p.weight), 4, true));
      const sd = at(Float32Array, p.sd), bi = at(Uint8Array, p.bone), bw = at(Uint8Array, p.weight), two = new Float32Array(count * 2); for (let i = 0; i < count; i++) { let h = 0; for (let j = 0; j < 4; j++) if (bi[4 * i + j] === head || bi[4 * i + j] === neck) h += bw[4 * i + j] / 255; two[2 * i] = sd[i]; two[2 * i + 1] = h; } g.setAttribute('extra', new THREE.BufferAttribute(two, 2)); g.setIndex(new THREE.BufferAttribute(at(Uint16Array, p.index), 1));
      const m = new THREE.MeshPhysicalMaterial(o), cut = part === 'rash' || part === 'shorts' ? 'if (vExtra.x < 0.) discard;' : '';
      const patch = (s, colour) => {
        Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 extra; varying vec2 vExtra, vCloth; varying vec3 vRest;').replace('#include <project_vertex>', 'vExtra = extra; vRest = position; vCloth = uv;\n#include <project_vertex>');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vExtra, vCloth; varying vec3 vRest; uniform vec4 touch[4]; uniform float pulse, headless; float hairy = 0.;${NOISE}`).replace('void main() {', `void main() {\n${cut} if (headless > .5 && vExtra.y > .3) discard;`);
        if (colour) s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${code || ''}`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .85, hairy);').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\nfor (int i = 0; i < 4; i++) { float d = distance(vRest, touch[i].xyz) / touch[i].w, k = 1. - smoothstep(.45, 1., d); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., .62, .05), k * .75); totalEmissiveRadiance += vec3(1., .42, .02) * k * (.16 + .30 * pulse); }`);
      };
      m.onBeforeCompile = (s) => patch(s, true); m.customProgramCacheKey = () => part + who; const mesh = new THREE.SkinnedMesh(g, m); mesh.skeleton = skeleton; mesh.bindMatrix.identity(); mesh.bindMatrixInverse.identity(); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;
      const dm = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); dm.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 extra; varying vec2 vExtra;').replace('#include <project_vertex>', 'vExtra = extra;\n#include <project_vertex>'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vExtra;').replace('void main() {', `void main() {\n${cut}`); }; dm.customProgramCacheKey = () => 'depth' + (cut ? 1 : 0); mesh.customDepthMaterial = dm;
      const veil = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial({ colorWrite: false })); veil.material.onBeforeCompile = (s) => patch(s, false); veil.material.customProgramCacheKey = () => 'veil' + (cut ? 1 : 0); Object.assign(veil, { skeleton, frustumCulled: false, renderOrder: 1, visible: false }); veil.bindMatrix.identity(); mesh.userData.veil = veil; mesh.userData.part = part; mesh.boundingSphere = veil.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 9); this.world.add(mesh, veil); meshes.push(mesh); return mesh;
    };
    const hex = (c) => { const k = new THREE.Color(c); return `vec3(${k.r.toFixed(4)}, ${k.g.toFixed(4)}, ${k.b.toFixed(4)})`; };
    make('skin', { map: load(look.skin), color: look.tint, roughness: .55, sheen: .22, sheenColor: who ? '#7a4028' : '#ff8a66', sheenRoughness: .45,  },
      look.hair ? `{ vec3 h = vRest - vec3(0., ${body.rest[head][1].toFixed(4)}, ${body.rest[head][2].toFixed(4)}); float z = h.z + .010 * (vn(vRest.xy * 60.) - .5);      // the hairline: nape, round the ear, temple, forehead
        float line = z < -.02 ? mix(.004, .030, smoothstep(-.09, -.02, z)) : z < .022 ? mix(.030, .088, smoothstep(-.02, .012, z)) : z < .045 ? .052 : mix(.090, .128, smoothstep(.045, .105, z)); hairy = smoothstep(-.004, .007, h.y + .008 * (vn(vRest.xz * 160.) - .5) - line) * step(0., h.y + .02) * step(.8, vExtra.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, ${hex(look.stubble)} * (.8 + .5 * vn(vRest.xz * 700. + vRest.y * 500.)), hairy * .84); }` : 'hairy = smoothstep(.08, .13, vRest.y - 1.583) * .7;');
    const fold = `{ float f = vn(vRest.xy * vec2(9., 26.) + vRest.z * 11.) * .6 + vn(vRest.zy * vec2(21., 48.)) * .4; diffuseColor.rgb *= .90 + .18 * f; }`;
    make('rash', { color: look.top, roughness: .58, sheen: .18, sheenColor: who ? '#ffffff' : '#7ea2ff', sheenRoughness: .5 }, `{ float x = abs(vRest.x), side = smoothstep(.0, .004, x - (.118 + .10 * smoothstep(1.02, 1.42, vRest.y))) * (1. - smoothstep(.0, .004, x - .175 - .02 * smoothstep(1.1, 1.3, vRest.y))) * (1. - smoothstep(1.33, 1.335, vRest.y)); diffuseColor.rgb = mix(diffuseColor.rgb, ${hex(look.band)}, side);
      float arm = smoothstep(.27, .275, x); float ring = arm * smoothstep(.040, .042, vExtra.x) * (1. - smoothstep(.060, .062, vExtra.x)); diffuseColor.rgb = mix(diffuseColor.rgb, ${hex(look.trim)}, max(ring, 1. - smoothstep(.006, .0075, vExtra.x))); } ${fold}`);
    make('shorts', { color: look.bottom, roughness: .78, sheen: .12, sheenColor: '#8890a0', sheenRoughness: .6, side: THREE.DoubleSide }, `{ float hem = smoothstep(.022, .0235, vExtra.x) * (1. - smoothstep(.034, .0355, vExtra.x)); diffuseColor.rgb = mix(diffuseColor.rgb, ${hex(look.bottomTrim)}, hem); } ${fold}`);
    make('eyes', { map: load('eye.webp'), roughness: .12 }); make('brows', { map: load('brow.webp'), color: who ? '#1a100b' : '#3a2a1e', transparent: true, alphaTest: .2, roughness: .9, side: THREE.DoubleSide }).castShadow = false;
    return { meshes, tex, U };
  }

  /** The way a part takes, as an arrow over everything. */
  trail() {
    this.arrow = new THREE.Group(); this.world.add(this.arrow); this.arrowMat = new THREE.MeshBasicMaterial({ color: '#ffb01f', transparent: true, opacity: .85, depthTest: false, fog: false, toneMapped: false });
  }
  path(chain, step) {
    this.arrow.children.forEach((m) => m.geometry.dispose()); this.arrow.clear(); if (!step?.path) return;
    const [w, part] = step.path.split('.'), [a, b] = step.at, P = []; for (let i = 0; i <= 28; i++) { this.motion.sample(chain, a + ((b - a) * i) / 28); P.push(new THREE.Vector3(...this.motion.spot(w === 'w' ? 0 : 1, part))); }
    const line = new THREE.CatmullRomCurve3(P); if (line.getLength() < .15) return;
    const tube = new THREE.TubeGeometry(line, 48, .008, 8), tip = new THREE.ConeGeometry(.028, .075, 16), end = P.at(-1), dir = end.clone().sub(line.getPointAt(Math.max(0, 1 - .06 / line.getLength()))).normalize(); tip.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)); tip.translate(...end);
    for (const g of [tube, tip]) { const m = new THREE.Mesh(g, this.arrowMat); m.renderOrder = 9; this.arrow.add(m); }
  }

  /** Occlusion where bodies meet, and full resolution. Turned off when the device is too slow for it. */
  nice(on) {
    this.isNice = on; this.composer?.dispose(); this.composer = null; if (on) { const t = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); const c = this.composer = new EffectComposer(this.renderer, t); c.addPass(new RenderPass(this.scene, this.camera)); const ao = this.ao = new GTAOPass(this.scene, this.camera, 4, 4); ao.updateGtaoMaterial({ radius: .16, distanceExponent: 1.4, thickness: .5, scale: 1.25, samples: 12 }); ao.blendIntensity = .95; c.addPass(ao); c.addPass(new OutputPass()); }
    this.size = null;
  }
  ghost(on) {
    this.isGhost = on; for (const m of this.bodies[1].meshes) { const t = m.material; if (m.userData.part === 'brows' || m.userData.part === 'eyes') { m.visible = !on; continue; } t.transparent = on; t.opacity = on ? .3 : 1; t.depthWrite = !on; m.renderOrder = on ? 2 : 0; m.userData.veil.visible = on; m.castShadow = !on; t.needsUpdate = true; }
    if (this.ao) this.ao.enabled = !on;
  }
  mirror(on) { this.world.scale.x = on ? -1 : 1; this.first = true; }
  aim([az, el, d], cut) { const m = this.world.scale.x; this.goal = { az: THREE.MathUtils.degToRad(az) * m, el: THREE.MathUtils.degToRad(el), d: d * .9 }; this.mine = false; if (cut) this.first = true; }
  touch(list) { this.touches = list || []; }

  draw(dt, time, { eyes = false } = {}) {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, ratio = Math.min(devicePixelRatio, this.isNice ? 2 : 1.5), key = `${w}x${h}x${ratio}`, cam = this.camera; if (!w || !h) return;
    if (key !== this.size) { this.size = key; this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false); this.composer?.setPixelRatio(ratio); this.composer?.setSize(w, h); }
    const M = this.motion, mx = this.world.scale.x, V = (a) => new THREE.Vector3(a[0] * mx, a[1], a[2]);
    this.bodies.forEach((b, who) => { b.tex.needsUpdate = true; b.U.pulse.value = .5 + .5 * Math.sin(time * 4); b.U.headless.value = eyes && who === 0 ? 1 : 0; const mine = this.touches.filter((t) => t.startsWith(who ? 'p' : 'w')); b.U.touch.value.forEach((v, i) => { const t = mine[i]; if (t) { v.set(...M.spotRest(t.slice(2)), /hand|foot/.test(t) ? .12 : .14); } else v.set(0, -9, 0, .1); }); });
    this.arrow.visible = !eyes; this.arrowMat.opacity = .6 + .25 * Math.sin(time * 4);
    // The card covers the lower part of the picture: move the middle up.
    const under = this.under || 0; if (under) cam.setViewOffset(w, h, 0, under / 2, w, h); else if (cam.view) cam.clearViewOffset();
    // Both bodies in the middle of the picture.
    const box = new THREE.Box3(); for (const who of [0, 1]) for (const b of ['head', 'hips', 'chest', 'shinL', 'shinR']) box.expandByPoint(V(M.point(who, b))); const c = box.getCenter(new THREE.Vector3()); c.y = Math.max(.24, c.y * .85); const ease = this.first ? 1 : 1 - Math.exp(-dt * 3.2), before = this.centre.clone(); this.centre.lerp(c, ease);
    this.sun.target.position.copy(this.centre).setY(0); this.sun.position.copy(this.centre).add(new THREE.Vector3(2.2, 4.4, 1.9));
    const tall = Math.max(1, 1.25 / cam.aspect) * h / Math.max(1, h - .8 * under); if (cam.aspect !== w / h) { cam.aspect = w / h; cam.updateProjectionMatrix(); this.first = true; }
    if (eyes) {
      const e = M.body.extra, r = M.body.rest[M.index.head], eye = [0, r[1] + .075, r[2] + .10], p = V(M.point(0, 'head', eye)), f = V(M.point(0, 'head', [0, eye[1], eye[2] + 1])).sub(p), t = V(M.spot(1, 'chest')).sub(p).normalize(), up = V(M.point(0, 'head', [0, eye[1] + 1, eye[2]])).sub(p); f.normalize().multiplyScalar(.55).addScaledVector(t, .45).normalize();
      if (cam.fov !== 82) { cam.fov = 82; cam.near = .02; cam.updateProjectionMatrix(); this.gaze = f.clone(); this.top = up.clone(); } const k = 1 - Math.exp(-dt * 6); this.gaze.lerp(f, k).normalize(); this.top.lerp(up, k).normalize(); cam.position.copy(p); cam.up.copy(this.top); cam.lookAt(p.clone().add(this.gaze)); cam.updateMatrixWorld(); this.controls.enabled = false;
    } else {
      if (cam.fov !== 36) { cam.fov = 36; cam.near = .05; cam.updateProjectionMatrix(); cam.up.set(0, 1, 0); this.first = true; } this.controls.enabled = true;
      if (this.mine) { cam.position.add(this.centre.clone().sub(before)); this.controls.target.copy(this.centre); this.controls.update(); const o = cam.position.clone().sub(this.centre), l = o.length(); this.look = { az: Math.atan2(o.x, o.z), el: Math.asin(o.y / l), d: l / tall }; } else {
        const L = this.look, G = this.goal, k = this.first ? 1 : 1 - Math.exp(-dt * 2.6); let da = (G.az - L.az) % (2 * Math.PI); if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI; L.az += da * k; L.el += (G.el - L.el) * k; L.d += (G.d - L.d) * k; const d = L.d * tall;
        cam.position.set(Math.sin(L.az) * Math.cos(L.el), Math.sin(L.el), Math.cos(L.az) * Math.cos(L.el)).multiplyScalar(d).add(this.centre); this.controls.target.copy(this.centre); cam.lookAt(this.centre); cam.updateMatrixWorld();
      }
    }
    this.first = false; if (this.composer) this.composer.render(dt); else this.renderer.render(this.scene, cam);
  }
}
