// A player, drawn from the game state. The game moves a point; this turns it into footwork as professionals
// do it: a split step as the opponent strikes, feet that plant and stay planted while the body moves over
// them, the body turned side on to the ball before the hit, a last long step in on the lead leg (the right,
// for a right-hander, about three times in four) with the trailing foot anchored, and the push back out.
// Joints are placed in the world each frame (two-bone IK for legs and arms) and the limbs laid between them.
import * as THREE from 'three';

const V = () => new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
const hash = (x) => { const s = Math.sin(x * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

// The racket, 686 mm, built along -Y from the hand. 'modern' is the teardrop: an open throat, the frame running
// straight out of the handle and the strings down into it. 'classic' is the small round head on a long shaft.
let gutTex = null;
function buildRacket(kind, m) {
  const g = new THREE.Group(), gut = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false });
  if (kind === 'classic') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.4, 6), m.dark); shaft.position.y = -0.2;
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.009, 6, 20), m.band); hoop.scale.y = 1.5; hoop.position.y = -0.53;
    const strings = new THREE.Mesh(new THREE.CircleGeometry(0.088, 16), gut); strings.scale.y = 1.5; strings.position.y = -0.53;
    g.add(shaft, hoop, strings); return g;
  }
  if (!gutTex) {      // the string bed: a grid 11 mm square
    const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d');
    x.fillStyle = 'rgba(255,255,255,0.22)'; x.fillRect(0, 0, 32, 32); x.fillStyle = '#fff'; x.fillRect(0, 0, 32, 4); x.fillRect(0, 0, 4, 32);
    gutTex = new THREE.CanvasTexture(c); gutTex.wrapS = gutTex.wrapT = THREE.RepeatWrapping; gutTex.repeat.set(90, 90);
  }
  gut.map = gutTex; gut.opacity = 0.8;
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.0155, 0.0175, 0.2, 8), m.shoe); grip.position.y = -0.07;
  const half = [[0.012, -0.17], [0.036, -0.28], [0.068, -0.4], [0.09, -0.515], [0.086, -0.61], [0.052, -0.668]];
  const pts = [...half.map(([x, y]) => new THREE.Vector3(x, y, 0)), new THREE.Vector3(0, -0.686, 0), ...half.slice().reverse().map(([x, y]) => new THREE.Vector3(-x, y, 0))];
  const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5);
  const frame = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.0085, 6, false), m.band);
  const bed = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(curve.getPoints(48).map((q) => new THREE.Vector2(q.x, q.y)))), gut);
  g.add(grip, frame, bed); return g;
}

export function buildFigure(st, racket = 'modern') {
  const [shirt, shorts, band] = st.kit;
  const root = new THREE.Group(), k = 1 + (st.reach - 0.9) * 0.7;          // a longer reach is a taller player
  const m = { shirt: lam(shirt), shorts: lam(shorts), band: lam(band), skin: lam(0xd9a57e), shoe: lam(0xf6f6f6), dark: lam(0x222428) };
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 10), ball = new THREE.SphereGeometry(1, 10, 8);
  const limb = (r, mat) => { const a = new THREE.Mesh(cyl, mat); a.scale.set(r, 1, r); a.userData.r = r; root.add(a); return a; };
  const taper = (r0, r1, mat) => { const a = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, 1, 12), mat); root.add(a); return a; };      // r0 at the near joint, r1 at the far
  const knob = (r, mat) => { const a = new THREE.Mesh(ball, mat); a.scale.setScalar(r); root.add(a); return a; };
  const f = { root, st, k, m,
    torso: new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.3 * k, 3, 12), m.shirt), hips: new THREE.Mesh(new THREE.CapsuleGeometry(0.158, 0.07, 3, 12), m.shorts),
    head: knob(0.105, m.skin), bandRing: new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.02, 6, 16), m.band),
    thigh: [taper(0.076, 0.06, m.skin), taper(0.076, 0.06, m.skin)], short: [taper(0.094, 0.086, m.shorts), taper(0.094, 0.086, m.shorts)], hipBall: [knob(0.094, m.shorts), knob(0.094, m.shorts)],
    shin: [taper(0.062, 0.043, m.skin), taper(0.062, 0.043, m.skin)], sock: [taper(0.049, 0.046, m.shoe), taper(0.049, 0.046, m.shoe)], knee: [knob(0.061, m.skin), knob(0.061, m.skin)],
    shoe: [0, 1].map(() => { const s = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.075, 0.27), m.shoe); root.add(s); return s; }),
    upper: [limb(0.048, m.shirt), limb(0.048, m.shirt)], fore: [limb(0.04, m.skin), limb(0.04, m.skin)], elbow: [knob(0.045, m.skin), knob(0.045, m.skin)], hand: [knob(0.045, m.skin), knob(0.045, m.skin)],
    racket: new THREE.Group(), shadow: new THREE.Mesh(new THREE.CircleGeometry(0.36, 20), new THREE.MeshBasicMaterial({ color: 0x1a1208, transparent: true, opacity: 0.26, depthWrite: false })),
    // state
    yaw: 0, fx: 0, fy: -1, feet: null, lead: 1, lunge: 0, low: 0, hip: 0.93, handP: V(), rackD: V().set(0, 1, 0), started: false, planKey: 0,
  };
  f.torso.scale.z = 0.7; f.hips.scale.z = 0.75; root.add(f.torso, f.hips, f.bandRing, f.racket, f.shadow);
  f.shadow.rotation.x = -Math.PI / 2;
  f.racket.add(buildRacket(racket, m)); f.racketKind = racket;
  return f;
}
export function disposeFigure(f) { f.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }

const _a = V(), _b = V(), _c = V(), _d = V(), _mx = new THREE.Matrix4(), TMP = [V(), V(), V(), V(), V()];
function lay(mesh, a, b) { _a.subVectors(b, a); const len = _a.length() || 1e-4; mesh.position.addVectors(a, b).multiplyScalar(0.5); mesh.scale.y = len; mesh.quaternion.setFromUnitVectors(UP, _a.divideScalar(len)); }
// two-bone IK: the middle joint of a chain from a to b with bones l1, l2, bent towards `pole`
function bend(out, a, b, l1, l2, pole) {
  _a.subVectors(b, a); let d = _a.length(); const max = l1 + l2 - 1e-3;
  if (d > max) { b.copy(a).addScaledVector(_a, max / d); d = max; }                    // out of reach: the limb is straight and the end stops short
  _a.divideScalar(d || 1);
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  _b.copy(pole).addScaledVector(_a, -pole.dot(_a)); if (_b.lengthSq() < 1e-6) _b.set(0, 1, 0).addScaledVector(_a, -_a.y); _b.normalize();
  return out.copy(a).addScaledVector(_a, x).addScaledVector(_b, h);
}

const J = { pel: V(), chest: V(), neck: V(), sh: [V(), V()], el: [V(), V()], ha: [V(), V()], hip: [V(), V()], kn: [V(), V()], an: [V(), V()], F: V(), R: V(), S: V(), W: V(), FW: V(), ball: V(), pole: V(), t: V() };

// Pose a figure. p: the game's player, myTurn: is the ball theirs to play.
export function poseFigure(f, p, game, dt, myTurn) {
  const t = game.t, k = f.k, st = f.st, b = game.ball, plan = myTurn && game.phase === 'rally' ? p.plan : null;
  const since = t - p.swingT, sp = Math.hypot(p.vx, p.vy), serving = game.phase === 'serve' && game.match.server === p.id;
  // ---- which way the body faces (game x, y) ----
  let tx, ty;
  const dbx = b.x - p.x, dby = b.y - p.y, db = Math.hypot(dbx, dby) || 1;
  // watching: towards the front wall, turned to keep the ball in sight, half round when it is behind
  tx = clamp(dbx / db, -0.9, 0.9) * (dby > 0 ? 1 : 0.6); ty = -1 + (dby > 0 ? 0.75 * dby / db : 0);
  // the contact this player is shaping for, or has just played
  const hitAt = since < 0.4 && p.hitAt ? p.hitAt : plan ? plan.c : null;
  let side = 0, w = 0;
  if (hitAt) {
    const from = since < 0.4 ? p : plan.stand, hx = hitAt.x - from.x, hy = hitAt.y - from.y, hd = Math.hypot(hx, hy) || 1;
    w = since < 0.4 ? 1 - ease(clamp((since - 0.18) / 0.22, 0, 1)) : ease(clamp(1 - (plan.t - t - 0.12) / 0.55, 0, 1));
    side = Math.abs(hx) > 0.12 ? Math.sign(hx) : Math.sign(hitAt.x - 3.2) || 1;
    // side on: chest to the side wall the ball is on, a little towards the ball. A player who overruns stays square to the front
    const sq = 0.75 * st.overrun, sx = side * (0.9 - 0.5 * sq) + 0.35 * hx / hd, sy = 0.35 * hy / hd - sq;
    tx = lerp(tx, sx, w); ty = lerp(ty, sy, w);
  }
  if (serving) { tx = game.match.box === 'R' ? -0.5 : 0.5; ty = -1; }
  const tn = Math.hypot(tx, ty) || 1; tx /= tn; ty /= tn;
  let dy = Math.atan2(-tx, -ty) - f.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
  f.yaw += dy * (1 - Math.exp(-dt * (w > 0.3 ? 14 : 8)));
  const fx = -Math.sin(f.yaw), fy = -Math.cos(f.yaw);                     // facing, in game x, y
  const rx = -fy, ry = fx;                                               // the player's right
  J.F.set(fx, 0, fy); J.R.set(rx, 0, ry); f.fx = fx; f.fy = fy;

  // ---- feet: planted in the world, stepping one at a time ----
  if (!f.feet || !f.started || Math.hypot(f.feet[0].x - p.x, f.feet[0].y - p.y) > 2.5) { f.feet = [-1, 1].map((s) => ({ x: p.x + rx * 0.14 * s, y: p.y + ry * 0.14 * s, lift: 0, u: 1, sx: 0, sy: 0, tx: 0, ty: 0, dur: 0.2, h: 0.06 })); f.started = true; }
  // the split step: a small hop as the opponent strikes, landing wide and low, ready to push off either way
  const split = t - p.splitT, splitOn = split >= 0 && split < 0.4 && since > 0.4, wide = splitOn ? 1.9 : hitAt && w > 0.5 ? 1.5 : sp < 0.5 ? 1.25 : 1;
  // the last step in: the lead foot goes to the ball and stays there through the hit
  const toHit = plan ? plan.t - t : 9, lunging = hitAt && ((plan && toHit < 0.34) || (since >= 0 && since < 0.16));
  if (plan && plan.t !== f.planKey && toHit < 0.5) {
    f.planKey = plan.t;
    const fore = hitAt.x > p.x, r = hash(plan.t);                           // forehand side for a right-hander
    f.lead = fore ? (r < Math.min(0.9, 2 * st.leftLeg) ? 0 : 1) : (st.leftLeg > 0.28 && r < 0.2 ? 0 : 1);
    f.low = clamp((0.8 - hitAt.z) / 0.6, 0, 1);
  }
  let lungeAmt = 0;
  f.feet.forEach((ft, i) => {
    const s = i ? 1 : -1;
    let hx = p.x + rx * 0.13 * wide * s + p.vx * 0.1, hy = p.y + ry * 0.13 * wide * s + p.vy * 0.1, force = false;
    if (lunging && i === f.lead) {
      const lx = hitAt.x - p.x, ly = hitAt.y - p.y, ld = Math.hypot(lx, ly) || 1, reach = clamp(ld - 0.5, 0.3, 0.78 * k);
      hx = p.x + lx / ld * reach - rx * 0.05 * s; hy = p.y + ly / ld * reach - ry * 0.05 * s; force = true; lungeAmt = clamp((reach - 0.3) / 0.45, 0, 1);
    } else if (lunging) { hx = p.x - (hitAt.x - p.x) * 0.22 + rx * 0.1 * s; hy = p.y - (hitAt.y - p.y) * 0.22 + ry * 0.1 * s; }
    ft.hx = hx; ft.hy = hy; ft.force = force;
  });
  f.lunge = lerp(f.lunge, lungeAmt, 1 - Math.exp(-dt * 16));
  const swinging = f.feet.some((ft) => ft.u < 1);
  if (!swinging) {
    // step with the foot furthest from where it should be
    let pick = -1, worst = 0.13 + 0.03 * sp;
    f.feet.forEach((ft, i) => { const e = Math.hypot(ft.x - ft.hx, ft.y - ft.hy) * (ft.force ? 3 : 1); if (e > worst && !(lunging && i !== f.lead && e < 0.6)) { worst = e; pick = i; } });
    if (splitOn && split < 0.1) pick = hash(p.splitT) < 0.5 ? 0 : 1;
    if (pick >= 0) { const ft = f.feet[pick]; ft.u = 0; ft.sx = ft.x; ft.sy = ft.y; ft.dur = ft.force ? 0.19 : clamp(0.3 - 0.036 * sp, 0.12, 0.27); ft.h = ft.force ? 0.1 : 0.05 + 0.02 * sp; }
  }
  // in a dive the feet leave the floor and trail out behind
  if ((f.dk || 0) > 0.3 && f.dv) f.feet.forEach((ft, i) => { const s = i ? 1 : -1, q = 1 - Math.exp(-dt * 14); ft.x = lerp(ft.x, p.x - f.dv.x * 0.85 + rx * 0.12 * s, q); ft.y = lerp(ft.y, p.y - f.dv.z * 0.85 + ry * 0.12 * s, q); ft.u = 1; });
  for (const ft of f.feet) {
    if (ft.u >= 1) { ft.lift = 0; continue; }
    ft.u = Math.min(1, ft.u + dt / ft.dur);
    const lead = ft.force ? 0 : ft.dur * 0.55, e = ease(ft.u);
    ft.x = lerp(ft.sx, ft.hx + p.vx * lead, e); ft.y = lerp(ft.sy, ft.hy + p.vy * lead, e); ft.lift = Math.sin(Math.PI * ft.u) * ft.h;
  }

  // ---- pelvis: low enough for both feet to reach, lower in a lunge and on landing from the split step ----
  const thigh = 0.45 * k, shin = 0.45 * k, leg = thigh + shin - 0.02;
  // in a lunge the weight goes over the lead leg: the hips move towards that foot and drop, so the lead knee bends
  // over the foot and the trailing leg straightens out behind
  const lf = f.feet[f.lead], over = 0.42 * f.lunge * (1 - (f.dk || 0)), cx = p.x + over * (lf.x - p.x), cy = p.y + over * (lf.y - p.y);      // not in a dive: the feet are behind
  let hipH = 0.93 * k - 0.05 - 0.05 * Math.min(1, sp / 3) - 0.24 * f.lunge * (0.55 + 0.45 * f.low) - (splitOn && split > 0.08 ? 0.07 * Math.sin(Math.PI * (split - 0.08) / 0.32) : 0) - (w > 0.4 ? 0.06 * f.low * w : 0);
  f.feet.forEach((ft, i) => { const s = i ? 1 : -1, d = Math.hypot(ft.x - (cx + rx * 0.1 * s), ft.y - (cy + ry * 0.1 * s)); hipH = Math.min(hipH, Math.sqrt(Math.max(0.2, leg * leg - d * d)) + 0.08 + ft.lift); });
  f.hip = lerp(f.hip, Math.max(0.5 * k, hipH), 1 - Math.exp(-dt * 22));
  // a dive: thrown flat at the ball over the last fifth of a second, down for most of a second, then up
  const dvT = t - (p.diveT ?? -9), dkT = dvT >= 0 && dvT < 1 ? (dvT < 0.6 ? 1 : 1 - ease((dvT - 0.6) / 0.4)) : plan && plan.dive && toHit < 0.22 ? 0.8 * ease(1 - Math.max(0, toHit) / 0.22) : 0;
  f.dk = lerp(f.dk || 0, dkT, 1 - Math.exp(-dt * 18));
  J.pel.set(cx, lerp(f.hip, 0.2, f.dk), cy);

  // ---- spine: leaning into the lunge and into a run ----
  if (hitAt && (w > 0 || lunging)) { J.W.set(hitAt.x - p.x, 0, hitAt.y - p.y); if (J.W.lengthSq() < 1e-4) J.W.copy(J.F); J.W.normalize(); } else J.W.copy(J.F);
  // the line of a dive is set as the player takes off and kept while they slide
  if (f.dk > 0.1) { if (hitAt && !(dvT > 0.03 && dvT < 1) || !f.dv) (f.dv ||= V()).copy(J.W); else J.W.copy(f.dv); }
  const lean = lerp(0.1 + 0.34 * f.lunge + 0.1 * Math.min(1, sp / 4) + 0.1 * w * f.low, 1.48, f.dk);
  J.S.copy(UP).multiplyScalar(Math.cos(lean)).addScaledVector(f.lunge > 0.1 || w > 0.3 || f.dk > 0.1 ? J.W : J.F, Math.sin(lean)).normalize();
  if (sp > 0.8 && f.lunge < 0.1) { J.S.x += 0.06 * p.vx / sp; J.S.z += 0.06 * p.vy / sp; J.S.normalize(); }
  J.chest.copy(J.pel).addScaledVector(J.S, 0.48 * k);
  J.neck.copy(J.chest).addScaledVector(J.S, 0.12 * k);

  // ---- the racket hand: ready, taken back, through the ball, and round ----
  // the swing runs across the line to the ball, from the back-wall side to the front-wall side
  J.FW.set(0, 0, -1).addScaledVector(J.W, J.W.z); if (J.FW.lengthSq() < 0.05) J.FW.copy(J.R).multiplyScalar(side || 1); J.FW.normalize();
  const C = J.chest, Fv = J.F, Rv = J.R, Wv = J.W, FW = J.FW;
  const ready = (o, d) => { o.copy(C).addScaledVector(Fv, 0.3).addScaledVector(Rv, 0.13).addScaledVector(UP, -0.16); d.copy(UP).multiplyScalar(0.8).addScaledVector(Fv, 0.45).addScaledVector(Rv, -0.2).normalize(); };
  const back = (o, d) => { o.copy(C).addScaledVector(FW, -0.3).addScaledVector(UP, 0.3 - 0.1 * f.low).addScaledVector(Wv, 0.14); d.copy(UP).multiplyScalar(0.9).addScaledVector(FW, -0.4).addScaledVector(Wv, 0.12).normalize(); };
  const through = (o, d) => { o.copy(C).addScaledVector(FW, 0.36).addScaledVector(UP, 0.3).addScaledVector(Wv, 0.1); d.copy(UP).multiplyScalar(0.75).addScaledVector(FW, 0.65).normalize(); };
  const meet = (o, d, at) => { J.ball.set(at.x, at.z, at.y); _c.copy(C).addScaledVector(Wv, 0.16).addScaledVector(UP, 0.05); _d.subVectors(J.ball, _c); const L = _d.length() || 1; o.copy(_c).addScaledVector(_d, clamp(L - 0.6, 0.12, 0.56 * k) / L); d.subVectors(J.ball, o).normalize(); };
  const hp = J.t, hd = TMP[4], A = TMP[0], Ad = TMP[1], B = TMP[2], Bd = TMP[3];
  let mixT = 0;
  if (since >= 0 && since < 0.42 && p.hitAt) {
    if (since < 0.2) { meet(A, Ad, p.hitAt); through(B, Bd); mixT = ease(since / 0.2); } else { through(A, Ad); ready(B, Bd); mixT = ease((since - 0.2) / 0.22); }
  } else if (plan) {
    // taken back as the ball arrives; down and through over the last tenth of a second if a swing is coming
    const wind = Math.max(ease(clamp(1 - (toHit - 0.1) / 0.45, 0, 1)), p.windup || 0), coming = !!p.queued && toHit < 0.1;
    if (coming) { back(A, Ad); meet(B, Bd, plan.c); mixT = ease(clamp(1 - toHit / 0.1, 0, 1)); } else { ready(A, Ad); back(B, Bd); mixT = wind; }
  } else if (serving) { ready(A, Ad); J.W.set(game.match.box === 'R' ? -1 : 1, 0, 0); back(B, Bd); mixT = Math.max(0.2, p.windup || 0); } else { ready(A, Ad); B.copy(A); Bd.copy(Ad); if (p.windup) { back(B, Bd); mixT = p.windup; } }
  hp.lerpVectors(A, B, mixT); hd.lerpVectors(Ad, Bd, mixT).normalize();
  const kq = 1 - Math.exp(-dt * 45);
  if (!f.handInit) { f.handP.copy(hp); f.rackD.copy(hd); f.handInit = true; }
  f.handP.lerp(hp, kq); f.rackD.lerp(hd, kq).normalize();

  // ---- shoulders turn with the swing ----
  const reachR = _c.subVectors(f.handP, C); const tw = clamp(reachR.dot(Fv) * 0.9 - 0.2, -0.7, 0.9);
  _d.copy(Rv).multiplyScalar(Math.cos(tw)).addScaledVector(Fv, Math.sin(tw));            // the shoulder line, right shoulder leading as the hand goes forward
  J.sh[1].copy(C).addScaledVector(_d, 0.2 * k); J.sh[0].copy(C).addScaledVector(_d, -0.2 * k);
  // right arm to the hand; left arm out for balance, further in a lunge
  J.ha[1].copy(f.handP);
  J.pole.copy(DOWN).addScaledVector(Fv, -0.4).addScaledVector(Rv, 0.5); bend(J.el[1], J.sh[1], J.ha[1], 0.29 * k, 0.27 * k, J.pole);
  const run = Math.min(1, sp / 3.5), ph = p.run * 2.4;
  J.ha[0].copy(J.sh[0]).addScaledVector(UP, -0.34 + 0.12 * f.lunge).addScaledVector(Fv, 0.16 + 0.12 * run * Math.sin(ph)).addScaledVector(_d, -0.1 - 0.28 * f.lunge - 0.1 * w);
  J.pole.copy(DOWN).addScaledVector(Fv, -0.5).addScaledVector(Rv, -0.5); bend(J.el[0], J.sh[0], J.ha[0], 0.29 * k, 0.27 * k, J.pole);

  // ---- legs ----
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1, ft = f.feet[i];
    J.hip[i].copy(J.pel).addScaledVector(Rv, 0.1 * s);
    J.an[i].set(ft.x, 0.08 + ft.lift, ft.y);
    // a foot points where the body faces, toes a little out; the lead foot of a lunge points at the ball. A knee
    // bends the way its foot points, never backwards
    let ax = fx + rx * 0.22 * s, ay = fy + ry * 0.22 * s;
    if (lunging && i === f.lead) { ax = hitAt.x - p.x; ay = hitAt.y - p.y; }
    const al = Math.hypot(ax, ay) || 1, kd = 1 - Math.exp(-dt * 12);
    ft.dx = lerp(ft.dx ?? fx, ax / al, kd); ft.dy = lerp(ft.dy ?? fy, ay / al, kd);
    const dn = Math.hypot(ft.dx, ft.dy) || 1, tx2 = ft.dx / dn, ty2 = ft.dy / dn;
    J.pole.set(tx2, 0.12, ty2).addScaledVector(Rv, 0.1 * s);
    bend(J.kn[i], J.hip[i], J.an[i], thigh, shin, J.pole);
    // shorts to just past mid-thigh, rounded off at the hip; the bare thigh starts inside them, so no two ends share a plane
    _c.lerpVectors(J.hip[i], J.kn[i], 0.58); lay(f.short[i], J.hip[i], _c); f.hipBall[i].position.copy(J.hip[i]);
    _c.lerpVectors(J.hip[i], J.kn[i], 0.35); lay(f.thigh[i], _c, J.kn[i]);
    lay(f.shin[i], J.kn[i], J.an[i]); f.knee[i].position.copy(J.kn[i]);
    _c.lerpVectors(J.kn[i], J.an[i], 0.7); lay(f.sock[i], _c, J.an[i]);
    f.shoe[i].position.set(J.an[i].x + tx2 * 0.05, J.an[i].y - 0.04, J.an[i].z + ty2 * 0.05); f.shoe[i].rotation.set(0, Math.atan2(-tx2, -ty2), 0);
    lay(f.upper[i], J.sh[i], J.el[i]); lay(f.fore[i], J.el[i], J.ha[i]); f.elbow[i].position.copy(J.el[i]); f.hand[i].position.copy(J.ha[i]);
  }
  // ---- trunk, head, racket, shadow ----
  _a.copy(_d); _b.copy(J.S); _c.crossVectors(_a, _b).normalize(); _a.crossVectors(_b, _c).normalize();
  _mx.makeBasis(_a, _b, _c); f.torso.quaternion.setFromRotationMatrix(_mx); f.torso.position.copy(J.pel).lerp(J.chest, 0.62);
  _a.copy(Rv); _b.copy(UP).lerp(J.S, 0.5).normalize(); _c.crossVectors(_a, _b).normalize(); _a.crossVectors(_b, _c).normalize();
  _mx.makeBasis(_a, _b, _c); f.hips.quaternion.setFromRotationMatrix(_mx); f.hips.position.copy(J.pel).addScaledVector(UP, 0.03);
  f.head.position.copy(J.neck).addScaledVector(J.S, 0.13); f.bandRing.position.copy(f.head.position).addScaledVector(UP, 0.035); f.bandRing.rotation.set(Math.PI / 2, 0, 0);
  f.racket.position.copy(f.handP); f.racket.quaternion.setFromUnitVectors(DOWN, f.rackD);
  f.shadow.position.set(p.x, 0.006, p.y);
}
