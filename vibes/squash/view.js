// Drawing: the court to the millimetre, two players, the ball and the markers. Game coordinates are
// (x across, y from the front wall, z up); three.js has Y up, so a game point (x, y, z) is drawn at (x, z, y)
// and the camera looks from behind the glass back wall towards the front wall.
import * as THREE from 'three';
import { W, L, LINE, FRONT_OUT, BACK_OUT, SERVICE, CEIL, BALL_R, floorLines } from './court.js';

const RED = 0xc5262c;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function rng(seed) { let a = seed; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// maple boards running the length of the court, with the lights' reflection towards the front
function floorTexture() {
  return canvasTexture(1024, 1560, (g, w, h) => {
    const r = rng(11), bw = w / (W / 0.057);
    for (let x = 0, i = 0; x < w; x += bw, i++) {
      let y = -r() * 300;
      while (y < h) {
        const len = 260 + r() * 420, v = r();
        g.fillStyle = `hsl(${33 + v * 6}, ${46 + v * 14}%, ${70 + (r() - 0.5) * 9}%)`;
        g.fillRect(x, y, bw + 0.5, len);
        g.fillStyle = 'rgba(90, 60, 30, 0.22)'; g.fillRect(x, y + len - 1, bw, 1);
        y += len;
      }
      g.fillStyle = 'rgba(90, 60, 30, 0.13)'; g.fillRect(x, 0, 0.8, h);
    }
    const sheen = g.createLinearGradient(0, 0, 0, h);
    sheen.addColorStop(0, 'rgba(255,255,255,0.34)'); sheen.addColorStop(0.3, 'rgba(255,255,255,0.1)'); sheen.addColorStop(1, 'rgba(60,35,10,0.1)');
    g.fillStyle = sheen; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) {   // ceiling lights, mirrored in the lacquer
      const cx = w * (0.2 + 0.2 * i), gr = g.createRadialGradient(cx, h * 0.2, 0, cx, h * 0.2, w * 0.16);
      gr.addColorStop(0, 'rgba(255,255,255,0.16)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.save(); g.scale(1, 2.6); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.restore();
    }
  });
}
// white plaster with the marks a few thousand rallies leave; `marks(r)` gives where the next one goes, 0..1
function wallTexture(w, h, seed, n, marks, shade) {
  return canvasTexture(w, h, (g) => {
    g.fillStyle = '#f0eee8'; g.fillRect(0, 0, w, h);
    const r = rng(seed);
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '120,116,108'},${0.03 + r() * 0.04})`; g.fillRect(r() * w, r() * h, 2 + r() * 5, 2 + r() * 5); }
    for (let i = 0; i < n; i++) {
      const [u, v, streak] = marks(r), x = u * w, y = (1 - v) * h, rad = 2.2 + r() * 2.6;
      g.fillStyle = `rgba(52, 52, 58, ${0.03 + r() * 0.07})`;
      g.beginPath(); g.ellipse(x, y, rad * (streak ? 2 + r() * 3 : 1), rad, 0, 0, 7); g.fill();
    }
    if (shade) shade(g, w, h);
    // the corners are a little darker than the middle of a wall
    const e = g.createLinearGradient(0, 0, w, 0);
    e.addColorStop(0, 'rgba(40,40,50,0.12)'); e.addColorStop(0.07, 'rgba(40,40,50,0)'); e.addColorStop(0.93, 'rgba(40,40,50,0)'); e.addColorStop(1, 'rgba(40,40,50,0.12)');
    g.fillStyle = e; g.fillRect(0, 0, w, h);
    const f = g.createLinearGradient(0, h, 0, h * 0.86);
    f.addColorStop(0, 'rgba(60,45,30,0.14)'); f.addColorStop(1, 'rgba(60,45,30,0)');
    g.fillStyle = f; g.fillRect(0, 0, w, h);
  });
}

const basic = (o) => new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, ...o });
function quad(pts, mat) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return new THREE.Mesh(g, mat);
}

function buildCourt(tin) {
  const g = new THREE.Group(), e = 0.004;
  const red = basic({ color: RED, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  // surfaces (wound to face into the court)
  g.add(quad([[0, 0, L], [W, 0, L], [W, 0, 0], [0, 0, 0]], basic({ map: floorTexture() })));
  const out = '#dcd9d1';
  const front = wallTexture(1024, 902, 3, 700, (r) => [0.04 + 0.92 * r(), (0.5 + 2.6 * r() * r()) / CEIL, false], (c, w, h) => { c.fillStyle = out; c.globalAlpha = 0.75; c.fillRect(0, 0, w, h * (1 - (FRONT_OUT + LINE) / CEIL)); c.globalAlpha = 1; });
  g.add(quad([[0, 0, 0], [W, 0, 0], [W, CEIL, 0], [0, CEIL, 0]], basic({ map: front })));
  const sideShade = (flip) => (c, w, h) => {
    const px = (y) => (flip ? 1 - y / L : y / L) * w, pz = (z) => (1 - z / CEIL) * h;
    c.fillStyle = out; c.globalAlpha = 0.75; c.beginPath(); c.moveTo(px(0), pz(FRONT_OUT + LINE)); c.lineTo(px(L), pz(BACK_OUT + LINE)); c.lineTo(px(L), 0); c.lineTo(px(0), 0); c.fill(); c.globalAlpha = 1;
  };
  const sideMarks = (r) => { const d = r(); return [d, (0.1 + 1.5 * r() * r()) / CEIL, r() < 0.6]; };
  g.add(quad([[0, 0, L], [0, 0, 0], [0, CEIL, 0], [0, CEIL, L]], basic({ map: wallTexture(1024, 592, 5, 220, sideMarks, sideShade(true)) })));
  g.add(quad([[W, 0, 0], [W, 0, L], [W, CEIL, L], [W, CEIL, 0]], basic({ map: wallTexture(1024, 592, 7, 220, sideMarks, sideShade(false)) })));
  // the tin: 480 mm (or 430) to its top, the top 50 mm a board, the metal leaning in a little at the foot
  g.add(quad([[0, 0, 0.045], [W, 0, 0.045], [W, tin - LINE, 0.012], [0, tin - LINE, 0.012]], basic({ color: 0xb9bcc0 })));
  g.add(quad([[0, tin - LINE, 0.012], [W, tin - LINE, 0.012], [W, tin, 0.012], [0, tin, 0.012]], red));
  g.add(quad([[0, tin, 0.012], [W, tin, 0.012], [W, tin, 0], [0, tin, 0]], basic({ color: 0x8c1b20 })));
  // lines, each 50 mm: front wall line, service line, side wall lines, back wall line
  const band = (z0) => quad([[0, z0, e], [W, z0, e], [W, z0 + LINE, e], [0, z0 + LINE, e]], red);
  g.add(band(FRONT_OUT), band(SERVICE));
  g.add(quad([[e, FRONT_OUT, 0], [e, FRONT_OUT + LINE, 0], [e, BACK_OUT + LINE, L], [e, BACK_OUT, L]], red));
  g.add(quad([[W - e, FRONT_OUT, 0], [W - e, BACK_OUT, L], [W - e, BACK_OUT + LINE, L], [W - e, FRONT_OUT + LINE, 0]], red));
  for (const [x0, y0, x1, y1] of floorLines()) g.add(quad([[x0, e, y1], [x1, e, y1], [x1, e, y0], [x0, e, y0]], red));
  // the glass back wall: a hint of glass, its line, the panel joints and the door
  const glass = basic({ color: 0xcfe6ee, transparent: true, opacity: 0.05, depthWrite: false, side: THREE.DoubleSide });
  g.add(quad([[0, 0, L], [W, 0, L], [W, BACK_OUT, L], [0, BACK_OUT, L]], glass));
  const faint = basic({ color: RED, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide });
  g.add(quad([[0, BACK_OUT, L], [W, BACK_OUT, L], [W, BACK_OUT + LINE, L], [0, BACK_OUT + LINE, L]], faint));
  const joint = basic({ color: 0xffffff, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
  for (const x of [W / 2 - 1.55, W / 2 - 0.46, W / 2 + 0.46, W / 2 + 1.55]) g.add(quad([[x - 0.006, 0, L], [x + 0.006, 0, L], [x + 0.006, BACK_OUT, L], [x - 0.006, BACK_OUT, L]], joint));
  return g;
}

const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
function capsule(r, len, m) { return new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 3, 10), m); }

// A player: about 1.78 m, right-handed, facing the front wall (-Z). Limbs hang from pivots so that a pose is a
// handful of angles.
function buildFigure(shirt, shorts, band) {
  const root = new THREE.Group(), rig = new THREE.Group(), body = new THREE.Group(), legs = new THREE.Group();
  root.add(rig); rig.add(body, legs);
  const skin = lam(0xd9a57e), shoe = lam(0xf4f4f4);
  const torso = capsule(0.155, 0.36, lam(shirt)); torso.position.y = 1.22; torso.scale.z = 0.7; body.add(torso);
  const hips = capsule(0.15, 0.08, lam(shorts)); hips.position.y = 0.95; hips.scale.z = 0.74; body.add(hips);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 10), skin); head.position.y = 1.64; body.add(head);
  const hb = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.02, 6, 16), lam(band)); hb.rotation.x = Math.PI / 2; hb.position.y = 1.68; body.add(hb);
  const limb = (parent, x, y, r, m1, m2, l1, l2) => {
    const a = new THREE.Group(); a.position.set(x, y, 0); parent.add(a);
    const u = capsule(r, l1 - 2 * r, m1); u.position.y = -l1 / 2; a.add(u);
    const b = new THREE.Group(); b.position.y = -l1; a.add(b);
    const f = capsule(r * 0.85, l2 - 1.7 * r, m2); f.position.y = -l2 / 2; b.add(f);
    return { a, b };
  };
  const leg = [-1, 1].map((s) => { const q = limb(legs, s * 0.1, 0.93, 0.066, lam(shorts), skin, 0.45, 0.44); const sh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.075, 0.26), shoe); sh.position.set(0, -0.45, -0.05); q.b.add(sh); return q; });
  const arm = [-1, 1].map((s) => limb(body, s * 0.215, 1.44, 0.047, lam(shirt), skin, 0.29, 0.27));
  // the racket: 686 mm, in the right hand
  const racket = new THREE.Group(); racket.position.y = -0.27; arm[1].b.add(racket);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.4, 6), lam(0x222428)); shaft.position.y = -0.2; racket.add(shaft);
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.009, 6, 20), lam(band)); hoop.scale.y = 1.5; hoop.position.y = -0.53; racket.add(hoop);
  const strings = new THREE.Mesh(new THREE.CircleGeometry(0.088, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false })); strings.scale.y = 1.5; strings.position.y = -0.53; racket.add(strings);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.36, 20), basic({ color: 0x1a1208, transparent: true, opacity: 0.26, depthWrite: false })); shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.006; root.add(shadow);
  return { root, rig, body, legs, leg, arm, racket, heading: 0, twist: 0, crouch: 0, low: 0, pose: [0.5, 0.25, 1.2] };
}

// arm poses as [shoulder forward, shoulder out, elbow] and the body's twist, by stroke side (1 forehand, -1 backhand)
const POSE = {
  ready: { arm: [0.55, 0.2, 1.25], twist: 0 },
  1: { back: { arm: [-0.7, 1.35, 1.5], twist: -0.95 }, hit: { arm: [0.45, 0.95, 0.15], twist: 0.1 }, through: { arm: [1.7, -0.45, 1.0], twist: 0.75 } },
  '-1': { back: { arm: [0.95, -1.0, 1.7], twist: 1.25 }, hit: { arm: [0.75, 0.25, 0.12], twist: 0.2 }, through: { arm: [0.7, 1.55, 0.3], twist: -0.45 } },
};
const mix = (p, q, t) => ({ arm: p.arm.map((v, i) => lerp(v, q.arm[i], t)), twist: lerp(p.twist, q.twist, t) });

export class View {
  constructor(canvas, { tin = 0.48 } = {}) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x0e1014);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.3, 120);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xb49a78, 2.4));
    const sun = new THREE.DirectionalLight(0xffffff, 1.5); sun.position.set(2, 8, 12); this.scene.add(sun);
    this.court = buildCourt(tin); this.scene.add(this.court); this.tin = tin;
    this.figures = [buildFigure(0x2f6fdb, 0x1d2333, 0x2f6fdb), buildFigure(0xd8452f, 0xf2f2f2, 0xd8452f)];
    for (const f of this.figures) this.scene.add(f.root);
    // ball, its halo, its shadow and a short trail
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 14, 10), basic({ color: 0x15171a })); this.scene.add(this.ball);
    this.halo = new THREE.Mesh(new THREE.RingGeometry(1.5, 2.1, 28), basic({ color: 0xffd84a, transparent: true, opacity: 0.55, depthTest: false, depthWrite: false })); this.halo.renderOrder = 5; this.scene.add(this.halo);
    this.ballShadow = new THREE.Mesh(new THREE.CircleGeometry(1, 16), basic({ color: 0x1a1208, transparent: true, opacity: 0.3, depthWrite: false })); this.ballShadow.rotation.x = -Math.PI / 2; this.scene.add(this.ballShadow);
    this.trail = Array.from({ length: 10 }, (_, i) => { const m = new THREE.Mesh(this.ball.geometry, basic({ color: 0x15171a, transparent: true, opacity: 0.3 * (1 - i / 10), depthWrite: false })); this.scene.add(m); return m; });
    this.hist = [];
    // markers: where the ball bounces next, where to stand, when to swing
    const ring = (c, r0, r1) => { const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 40), basic({ color: c, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide })); m.visible = false; this.scene.add(m); return m; };
    this.bounceRing = ring(0xff8a1f, 0.14, 0.2); this.bounceRing.rotation.x = -Math.PI / 2;
    this.standRing = ring(0x2f8cff, 0.3, 0.37); this.standRing.rotation.x = -Math.PI / 2;
    this.timeRing = ring(0xffffff, 0.92, 1); this.timeRing.material.depthTest = false; this.timeRing.renderOrder = 6;
    // marks the ball leaves on the front wall, fading
    this.marks = Array.from({ length: 24 }, () => { const m = new THREE.Mesh(new THREE.CircleGeometry(0.035, 12), basic({ color: 0x2a2c33, transparent: true, opacity: 0, depthWrite: false })); m.position.z = 0.006; this.scene.add(m); return m; });
    this.markI = 0;
    this.mode = 'behind';
    this.ray = new THREE.Raycaster(); this.v = new THREE.Vector3();
    this.resize();
  }
  setTin(tin) { if (tin === this.tin) return; this.scene.remove(this.court); this.court = buildCourt(tin); this.scene.add(this.court); this.tin = tin; }
  setCamera(mode) { this.mode = mode; this.fit(); }
  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.w = w; this.h = h; this.margins = h < 480 ? { top: 62, bottom: 8 } : { top: 76, bottom: 64 };
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setSize(w, h, false);
    this.fit();
  }
  // Pull the camera back along its line until the whole court is on screen, whatever the screen's shape.
  fit() {
    const cam = this.camera, { w, h } = this, v = this.v, a = w / h;
    cam.aspect = a;
    const high = this.mode === 'high', tall = clamp((1.15 - a) / 0.65, 0, 1);   // a phone held upright looks from higher up
    cam.fov = high ? 36 : lerp(40, 32, tall);
    const top = 1 - 2 * this.margins.top / h, bottom = -1 + 2 * this.margins.bottom / h;
    const pts = [[0, 0, L], [W, 0, L], [0, FRONT_OUT + 0.25, 0], [W, FRONT_OUT + 0.25, 0], [0, BACK_OUT, L], [W, BACK_OUT, L], [0, 0, 0], [W, 0, 0]];
    const aim = (d, up) => {
      const k = high ? 1.25 : lerp(0.3, 0.62, tall);
      cam.position.set(W / 2, (high ? 5 : 2.9) + k * d, L + d);
      cam.lookAt(W / 2, (high ? 0.8 : 1.6) + up, high ? 3.9 : 2.6);
      cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      let lo = 9, hi = -9, wide = 0;
      for (const p of pts) { v.set(p[0], p[1], p[2]).project(cam); lo = Math.min(lo, v.y); hi = Math.max(hi, v.y); wide = Math.max(wide, Math.abs(v.x)); }
      return { lo, hi, wide };
    };
    let d = 2;
    for (; d < 70; d += 0.25) { const r = aim(d, 0); if (r.wide < 0.975 && r.hi - r.lo < top - bottom) break; }
    // then tip the camera until the court sits midway between the scoreboard and the foot of the screen
    let a0 = -6, a1 = 6;
    for (let i = 0; i < 14; i++) { const m = (a0 + a1) / 2, r = aim(d, m); if ((r.lo + r.hi) / 2 > (top + bottom) / 2) a0 = m; else a1 = m; }
    aim(d, (a0 + a1) / 2);
    this.base = cam.position.clone();
  }
  // the point on the floor under a screen position, in game coordinates (null off the court)
  floorPoint(cx, cy) {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), this.camera);
    const o = this.ray.ray.origin, d = this.ray.ray.direction;
    if (d.y >= -1e-6) return null;
    const t = -o.y / d.y, x = o.x + d.x * t, y = o.z + d.z * t;
    return x < -0.5 || x > W + 0.5 || y < -0.5 || y > L + 0.5 ? null : { x, y };
  }
  // a game point in screen pixels
  screen(x, y, z = 0) { const r = this.canvas.getBoundingClientRect(), v = this.v.set(x, z, y).project(this.camera); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; }
  mark(x, z, strength) {
    const m = this.marks[this.markI++ % this.marks.length];
    m.position.set(x, z, 0.006); m.material.opacity = 0.12 + 0.28 * strength; m.scale.setScalar(0.7 + 0.5 * strength);
  }

  poseFigure(f, p, game, dt, myTurn) {
    const t = game.t, sp = Math.hypot(p.vx, p.vy), b = game.ball;
    f.root.position.set(p.x, 0, p.y);
    // the legs run where the player is going; going backwards they backpedal
    let th = Math.atan2(p.vx, -p.vy), dir = 1;
    if (Math.abs(th) > 1.75) { th += th > 0 ? -Math.PI : Math.PI; dir = -1; }
    if (sp > 0.6) f.heading = lerp(f.heading, th, 1 - Math.exp(-dt * 10)); else f.heading = lerp(f.heading, 0, 1 - Math.exp(-dt * 4));
    f.legs.rotation.y = -f.heading;
    const ph = p.run * 2.6 * dir, amp = Math.min(1, sp / 3.2);
    // swing: wind up as the ball arrives (or while a person holds a shot key), then through the ball
    const since = t - p.swingT, side = p.swingSide;
    let pose = POSE.ready, low = 0;
    if (since < 0.45) {
      const S = POSE[side];
      pose = since < 0.07 ? mix(S.back, S.hit, since / 0.07) : since < 0.24 ? mix(S.hit, S.through, ease((since - 0.07) / 0.17)) : mix(S.through, POSE.ready, ease((since - 0.24) / 0.21));
      low = (1 - since / 0.45) * f.low;
    } else {
      let w = 0, s = b.x >= p.x ? 1 : -1;
      if (game.phase === 'rally' && myTurn && p.plan) { w = clamp(1 - (p.plan.t - t) / 0.4, 0, 1); s = p.plan.c.x >= p.x ? 1 : -1; f.low = clamp((0.75 - p.plan.c.z) / 0.6, 0, 1); low = w * f.low; }
      if (p.windup) { w = Math.max(w, p.windup); }
      if (game.phase === 'serve' && game.match.server === p.id) { s = game.match.box === 'R' ? -1 : 1; w = Math.max(w, 0.25); f.low = 0; }
      pose = mix(POSE.ready, POSE[s].back, ease(w));
    }
    const k = 1 - Math.exp(-dt * 30);
    for (let i = 0; i < 3; i++) f.pose[i] = lerp(f.pose[i], pose.arm[i], k);
    f.twist = lerp(f.twist, pose.twist, k);
    f.crouch = lerp(f.crouch, Math.max(low, 0.12 + 0.2 * amp), 1 - Math.exp(-dt * 14));
    const c = f.crouch;
    f.body.rotation.set(0.1 + 0.25 * c + 0.12 * amp, f.twist, 0);
    f.arm[1].a.rotation.set(f.pose[0], 0, f.pose[1]); f.arm[1].b.rotation.x = f.pose[2];
    f.arm[0].a.rotation.set(-Math.sin(ph) * 0.5 * amp + 0.2, 0, -0.18 - 0.3 * c); f.arm[0].b.rotation.x = 0.7 + 0.4 * c;
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, sw = Math.sin(ph + (i ? Math.PI : 0)), lift = Math.max(0, Math.cos(ph + (i ? Math.PI : 0)));
      // a low ball is a lunge: the leading leg forward and bent, the other trailing
      const hip = 0.75 * amp * sw + (i ? 0.95 : -0.35) * c * (low > 0.2 ? 1 : 0.5) + 0.35 * c, knee = -(0.25 + 1.0 * lift) * amp - (i ? 1.0 : 0.5) * c;
      f.leg[i].a.rotation.set(hip, 0, s * 0.05); f.leg[i].b.rotation.x = knee;
    }
    f.rig.position.y = -0.9 * (1 - Math.cos(0.62 * c)) - 0.03 * amp * Math.abs(Math.sin(ph));
  }

  render(game, dt, o = {}) {
    const cam = this.camera, b = game.ball, t = game.t;
    // a little life in the camera: it leans after the ball
    if (this.base) { cam.position.x = lerp(cam.position.x, this.base.x + (b.x - W / 2) * 0.05, 1 - Math.exp(-dt * 2)); }
    const turn = game.phase === 'rally' ? 1 - game.rally.striker : -1;
    game.players.forEach((p, i) => this.poseFigure(this.figures[i], p, game, dt, i === turn));
    // the ball, drawn at least a few pixels wide however far away it is
    const dist = cam.position.distanceTo(this.v.set(b.x, b.z, b.y)), pxm = this.h / (2 * dist * Math.tan(cam.fov * Math.PI / 360));
    const s = Math.max(1.25, 3.4 / (BALL_R * pxm));
    this.ball.position.set(b.x, b.z, b.y); this.ball.scale.setScalar(s);
    this.halo.visible = o.halo !== false; this.halo.position.copy(this.ball.position); this.halo.quaternion.copy(cam.quaternion); this.halo.scale.setScalar(BALL_R * s);
    this.ballShadow.position.set(b.x, 0.007, b.y); this.ballShadow.scale.setScalar(BALL_R * s * (1 + 0.5 * b.z)); this.ballShadow.material.opacity = 0.34 / (1 + 0.9 * b.z);
    this.hist.unshift([b.x, b.z, b.y, t]); if (this.hist.length > 11) this.hist.pop();
    const fast = Math.hypot(b.vx, b.vy, b.vz) > 4 && game.phase === 'rally';
    this.trail.forEach((m, i) => { const h = this.hist[i + 1]; m.visible = !!h && fast && t - h[3] < 0.2; if (h) { m.position.set(h[0], h[1], h[2]); m.scale.setScalar(s * (1 - i * 0.06)); } });
    for (const m of this.marks) if (m.material.opacity > 0) m.material.opacity = Math.max(0, m.material.opacity - dt * 0.07);
    // markers, for the person playing
    const me = game.players[0], mine = turn === 0 && !me.bot && o.markers !== false && game.pred;
    let nb = null;
    if (mine) { const el = t - game.predT; nb = game.pred.bounces.find((q) => q.t > el); }
    this.bounceRing.visible = !!nb; if (nb) this.bounceRing.position.set(nb.x, 0.008, nb.y);
    const plan = mine && me.plan;
    this.standRing.visible = !!plan; if (plan) this.standRing.position.set(plan.stand.x, 0.009, plan.stand.y);
    const tt = plan ? plan.t - t : -1;
    this.timeRing.visible = !!plan && tt < 0.9 && tt > -0.15;
    if (this.timeRing.visible) {
      const tight = Math.min(plan.c.x, W - plan.c.x) < 0.22 || plan.c.y > L - 0.4;
      this.timeRing.position.copy(this.ball.position); this.timeRing.quaternion.copy(cam.quaternion);
      this.timeRing.scale.setScalar(BALL_R * s * 2.2 + Math.max(0, tt) * 0.9);
      this.timeRing.material.color.set(tt < 0.18 ? 0x35e06a : tight ? 0xff8a1f : 0xffffff);
    }
    this.renderer.render(this.scene, cam);
  }
}
