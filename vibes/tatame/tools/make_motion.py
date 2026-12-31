"""Fits two athletes to stick-figure sequences from GrappleMap (public domain).

    python make_motion.py <GrappleMap.txt> <work folder> [chain ...]      then: python make_motion.py <...> <work> pack

A chain is a walk through the map: edges that meet in the same position, turned and mirrored so that they join up.
Every pose of a chain is solved at once: both skeletons follow the joints of the stick figures and keep the places where
they touch, within the limits of real joints, with the bodies outside of each other and above the mat, moving smoothly.
Needs numpy, scipy, torch.
"""
import json, sys, time
from pathlib import Path
import numpy as np
import torch
from scipy.interpolate import PchipInterpolator
import grapplemap as gm

SUB = 4          # solved poses from one pose of the map to the next
# name: edges, by their line in GrappleMap.txt. `you` is the player (0 top, 1 bottom in the first edge) the lesson is about.
# `like`: [chain, i, j] turns and moves the whole chain so that its pose i lies on pose j of the other one.
CHAINS = json.loads((Path(__file__).parent / 'chains.json').read_text())
torch.set_default_dtype(torch.float32)
T = lambda a: torch.as_tensor(np.asarray(a), dtype=torch.float32)

# ------------------------------------------------------------------ the map
def chain(edges, lines, you):
    by = {e['line']: e for e in edges}; out = None; marks = [0]; swap = False
    for l in lines:
        rev = l < 0; P = by[abs(l)]['pos'][::-1] if rev else by[abs(l)]['pos']
        if out is None: out = P.copy(); continue
        best = None
        for k in ((0, 0), (1, 0), (0, 1), (1, 1)):
            Q = np.array([gm.variants(p)[k] for p in P]); e, R, t = gm.fit(Q[0], out[-1])
            if best is None or e < best[0]: best = (e, Q, R, t)
        e, Q, R, t = best; marks.append(len(out) - 1)
        if e > .06: print(f'  line {l} does not join: {e:.2f} m')
        out = np.concatenate([out, (Q @ R.T + t)[1:]])
    marks.append(len(out) - 1)
    return (out if you == 0 else out[:, ::-1]).copy(), marks

# ------------------------------------------------------------------ the skeleton
def rodrigues(w):
    th = torch.sqrt((w * w).sum(-1, keepdim=True) + 1e-12); k = w / th; K = torch.zeros(w.shape[:-1] + (3, 3)); x, y, z = k.unbind(-1)
    K = torch.stack([torch.zeros_like(x), -z, y, z, torch.zeros_like(x), -x, -y, x, torch.zeros_like(x)], -1).reshape(w.shape[:-1] + (3, 3)); th = th[..., None]
    return torch.eye(3) + torch.sin(th) * K + (1 - torch.cos(th)) * (K @ K)
def rot(axis, deg): return rodrigues(T(axis) / np.linalg.norm(axis) * np.radians(deg)).numpy()
def between(a, b): a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); c = np.cross(a, b); return rot(c, np.degrees(np.arctan2(np.linalg.norm(c), a @ b)))
unit = lambda v: v / np.linalg.norm(v)
def log(R):
    """Rotation vectors, differentiable away from 180 degrees."""
    c = ((R[..., 0, 0] + R[..., 1, 1] + R[..., 2, 2] - 1) / 2).clamp(-.9999, .9999); th = torch.acos(c); v = torch.stack([R[..., 2, 1] - R[..., 1, 2], R[..., 0, 2] - R[..., 2, 0], R[..., 1, 0] - R[..., 0, 1]], -1)
    return v * (th / (2 * torch.sin(th).clamp(min=1e-4)))[..., None]

class Body:
    def __init__(self, f):
        d = np.load(f); self.d = d; self.names = [str(x) for x in d['names']]; self.i = i = {n: k for k, n in enumerate(self.names)}; self.par = d['parent']; at = self.at = d['at']; ex = self.ex = dict(zip([str(x) for x in d['extraN']], d['extraP']))
        # joints that move: name, kind, centre pose, axes and limits (degrees)
        self.J = J = {}
        def ball(n, C, main, lims, soft=.02): J[n] = dict(kind='ball', C=T(C), axes=T(np.stack(main)), lo=T(np.radians([l[0] for l in lims])), hi=T(np.radians([l[1] for l in lims])), soft=soft)
        X, Y, Z, I = np.eye(3)[0], np.eye(3)[1], np.eye(3)[2], np.eye(3)
        for n, f in (('spine1', 24), ('spine2', 22), ('chest', 22)): ball(n, I, (X, Y, Z), ((-13, f), (-13, 13), (-13, 13)), .12)
        ball('neck', I, (X, Y, Z), ((-25, 30), (-32, 32), (-22, 22)), .06); ball('head', I, (X, Y, Z), ((-25, 25), (-40, 40), (-20, 20)), .10)
        for s, sg in (('L', 1), ('R', -1)):
            ball('clav' + s, I, (X, Y, Z), ((-14, 14), (-24, 24), (-12, 34) if sg > 0 else (-34, 12)), .10)
            u = at[i['fore' + s]] - at[i['arm' + s]]; c = unit(np.array([.35 * sg, -.35, .87])); C = between(u, c); side = unit(np.cross(c, Y)); ball('arm' + s, C, (side, np.cross(side, c), c), ((-100, 85), (-85, 95) if sg > 0 else (-95, 85), (-80, 80)), .01)
            f = at[i['hand' + s]] - at[i['fore' + s]]; h = unit(np.cross(u, f)); b = np.degrees(np.arccos(unit(u) @ unit(f))); J['fore' + s] = dict(kind='hinge', axis=T(h), lo=np.radians(-b + 2), hi=np.radians(148 - b), soft=0)
            J['foret' + s] = dict(kind='hinge', axis=T(unit(f)), lo=np.radians(-85), hi=np.radians(85), soft=.02)
            k = unit(ex['index' + s] - ex['pinky' + s]); d_ = unit(ex['tip' + s] - ex['knuckle' + s]); nrm = np.cross(d_, k); nrm *= np.sign(nrm @ (ex['thumb' + s] - ex['knuckle' + s])); a = unit(np.cross(d_, nrm)); ball('hand' + s, I, (a, nrm, np.cross(a, nrm)), ((-60, 65), (-24, 24), (-8, 8)), .05)
            self.palm = getattr(self, 'palm', {}); self.palm[s] = T(unit(nrm))
            J['curl' + s] = dict(kind='curl', axis=T(a), thumb=T(unit(.45 * a + .9 * unit(f))), lo=np.radians(-6), hi=np.radians(80), soft=0)
            C = rot(X, -52); t = C @ unit(at[i['shin' + s]] - at[i['leg' + s]]); lat = np.cross(X, t); ball('leg' + s, C, (X, lat, t), ((-82, 74), (-62, 38) if sg > 0 else (-38, 62), (-48, 48)), .01)
            J['shin' + s] = dict(kind='knee', axis=T(X), tw=T(unit(at[i['shin' + s]] - at[i['foot' + s]])), lo=np.radians(-4), hi=np.radians(150), soft=0)
            ball('foot' + s, I, (X, Y, Z), ((-28, 52), (-20, 20), (-24, 24)), .05); J['toes' + s] = dict(kind='hinge', axis=T(X), lo=np.radians(-55), hi=np.radians(25), soft=.1)
        self.slots = {}; k = 0
        for n, j in J.items(): m = {'ball': 3, 'hinge': 1, 'curl': 1, 'knee': 2}[j['kind']]; self.slots[n] = slice(k, k + m); k += m
        self.dof = k; self.rest = T(at); self.off = [T(at[k] - at[p]) if p >= 0 else None for k, p in enumerate(self.par)]
        self.sb = d['sphereW'].argmax(1); self.sc = T(d['sphere'] - at[self.sb]); self.sr = T(d['radius'])
        # points that follow the stick figure: (joint of the map, bone, place at rest, weight)
        P = []
        for s, S in (('L', 'Left'), ('R', 'Right')):
            P += [(S + 'Hip', 'leg' + s, at[i['leg' + s]], 2.), (S + 'Knee', 'shin' + s, at[i['shin' + s]], 2.), (S + 'Ankle', 'foot' + s, at[i['foot' + s]], 1.6), (S + 'Heel', 'foot' + s, ex['heel' + s], .8), (S + 'Toe', 'toes' + s, ex['toe' + s], .8),
                  (S + 'Shoulder', 'arm' + s, at[i['arm' + s]], 1.2), (S + 'Elbow', 'fore' + s, at[i['fore' + s]], 1.6), (S + 'Wrist', 'hand' + s, at[i['hand' + s]], 1.8), (S + 'Hand', 'hand' + s, ex['knuckle' + s], 1.), (S + 'Fingers', 'f33' + s, ex['tip' + s], .5)]
        P += [('Core', 'spine2', at[i['spine2']] + [0, 0, .03], .5), ('Neck', 'neck', at[i['neck']] - [0, .03, .02], 1.2), ('Head', 'head', at[i['head']] + [0, .075, .03], 1.4)]
        self.pj = [gm.J.index(p[0]) for p in P]; self.pb = [i[p[1]] for p in P]; self.pc = T(np.array([p[2] for p in P]) - at[self.pb]); self.pw = T([p[3] for p in P])
        # pairs of spheres of one body that may not meet: not neighbours in the skeleton and apart at rest
        g = self.group = np.array([self.region(self.names[b]) for b in self.sb]); D = np.linalg.norm(d['sphere'][:, None] - d['sphere'][None], axis=2) - d['radius'][:, None] - d['radius'][None]
        near = {('trunk', 'armL'), ('trunk', 'armR'), ('armL', 'foreL'), ('armR', 'foreR'), ('trunk', 'legL'), ('trunk', 'legR'), ('legL', 'shinL'), ('legR', 'shinR'), ('trunk', 'head')}
        a, b = np.triu_indices(len(g), 1); ok = np.array([g[x] != g[y] and (D[x, y] > (.09 if (g[x], g[y]) in near or (g[y], g[x]) in near else .0)) for x, y in zip(a, b)]); self.sa, self.sb2 = torch.as_tensor(a[ok]), torch.as_tensor(b[ok])
    @staticmethod
    def region(n):
        s = n[-1]
        if n in ('neck', 'head'): return 'head'
        if n[:3] in ('arm', 'del'): return 'arm' + s
        if n[:4] in ('fore', 'hand') or (n[0] == 'f' and n[1].isdigit()): return 'fore' + s
        if n[:3] == 'leg': return 'leg' + s
        if n[:4] in ('shin', 'foot', 'toes'): return 'shin' + s
        return 'trunk'
    def pose(self, root, turn, q):
        """World rotations and places of every bone. root (..., 3), turn (..., 3, 3), q (..., dof)."""
        n, i, R, P = self.names, self.i, [None] * len(self.names), [None] * len(self.names); I = torch.eye(3); half = {}
        def local(name):
            j = self.J.get(name)
            if j is None: return None
            v = q[..., self.slots[name]]
            if j['kind'] == 'ball': return rodrigues(v @ j['axes']) @ j['C']
            if j['kind'] == 'hinge': return rodrigues(v * j['axis'])
            if j['kind'] == 'knee': return rodrigues(v[..., :1] * j['axis']) @ rodrigues(v[..., 1:] * j['tw'])
        for k, name in enumerate(n):
            p = self.par[k]
            if p < 0: R[k], P[k] = turn, root; continue
            pr = R[p]; s = name[-1]; base = name[:-1]
            if base in ('arm', 'leg'):              # the upper half of the limb takes only part of the turn about its own length
                L = local(name); ax = unit(self.at[i[('fore' if base == 'arm' else 'shin') + s]] - self.at[k]); a = T(ax); d = L @ a; w = torch.linalg.cross(a.expand_as(d), d); c = (d @ a)[..., None, None]
                K = torch.zeros(d.shape[:-1] + (3, 3)); x, y, z = w.unbind(-1); O = torch.zeros_like(x); K = torch.stack([O, -z, y, z, O, -x, -y, x, O], -1).reshape(d.shape[:-1] + (3, 3)); swing = I + K + K @ K / (1 + c).clamp(min=.05); twist = log(swing.transpose(-1, -2) @ L)
                part = .35 if base == 'arm' else .5; full = pr @ L; R[k] = pr @ swing @ rodrigues(part * twist); half[name] = full
                g = 'delt' if base == 'arm' else 'glut'; R[i[g + s]] = pr @ rodrigues((.42 if base == 'arm' else .3) * log(pr.transpose(-1, -2) @ R[k])); P[k] = P[p] + (pr @ self.off[k]); P[i[g + s]] = P[k]; continue
            if base in ('armt', 'legt'): R[k] = half[name[:3] + s]; P[k] = P[p]; continue
            if base in ('delt', 'glut'): continue
            P[k] = P[p] + pr @ self.off[k]
            if base == 'fore':
                h = pr @ local(name); tw = q[..., self.slots['foret' + s]]; ax = self.J['foret' + s]['axis']; R[k] = h @ rodrigues(.2 * tw * ax); R[i['foret' + s]] = h @ rodrigues(.75 * tw * ax); half[name] = h @ rodrigues(tw * ax); P[i['foret' + s]] = P[k]; continue
            if base == 'foret': continue
            if base == 'hand': R[k] = half['fore' + s] @ local(name); P[k] = P[i['fore' + s]] + R[i['foret' + s]] @ (T(self.at[k] - self.at[i['fore' + s]])); continue
            if name[0] == 'f' and name[1].isdigit():
                c = q[..., self.slots['curl' + s]]; j = self.J['curl' + s]; f, l = int(name[1]), int(name[2]); R[k] = pr @ rodrigues(c * j['thumb'] * (.35, .4, .5)[l - 1] if f == 1 else c * j['axis'] * (.8, 1.05, .7)[l - 1] * (.9 + .05 * f)); continue
            L = local(name); R[k] = pr @ L if L is not None else pr
        return torch.stack(R, -3), torch.stack(P, -2)

def solve(b, X, iters=900, log_=True, w_hit=60.):
    """X: (frames, 2, 23, 3) joints of the stick figures."""
    F = len(X); J = gm.J.index; Y = T(X[:, :, b.pj]); up = X[:, :, J('Neck')] - (X[:, :, J('LeftHip')] + X[:, :, J('RightHip')]) / 2; x = X[:, :, J('LeftHip')] - X[:, :, J('RightHip')]; x2 = X[:, :, J('LeftShoulder')] - X[:, :, J('RightShoulder')]; x = x + .5 * x2
    y = up / np.linalg.norm(up, axis=-1, keepdims=True); x = x - y * (x * y).sum(-1, keepdims=True); x /= np.linalg.norm(x, axis=-1, keepdims=True); R0 = T(np.stack([x, y, np.cross(x, y)], -1))
    hips = T((X[:, :, J('LeftHip')] + X[:, :, J('RightHip')]) / 2); mid = T((b.at[b.i['legL']] + b.at[b.i['legR']]) / 2 - b.at[b.i['hips']])
    root = (hips - R0 @ mid).clone().requires_grad_(); turn = torch.zeros(F, 2, 3, requires_grad=True); q = torch.zeros(F, 2, b.dof)
    for n, s in b.slots.items():
        j = b.J[n]
        if j['kind'] in ('hinge', 'knee') and n[:4] in ('fore', 'shin') and n[:5] != 'foret': q[..., s.start] = .9
        if j['kind'] == 'curl': q[..., s.start] = .5
    q.requires_grad_(); lo, hi, soft = torch.zeros(b.dof), torch.zeros(b.dof), torch.zeros(b.dof)
    for n, s in b.slots.items():
        j = b.J[n]; soft[s] = j['soft']
        if j['kind'] == 'ball': lo[s], hi[s] = j['lo'], j['hi']
        else:
            lo[s.start], hi[s.start] = j['lo'], j['hi']
            if j['kind'] == 'knee': lo[s.start + 1], hi[s.start + 1] = -.22, .22; soft[s.start + 1] = .05
    # Where the stick figures touch, or a hand holds, the distance between the two joints counts too.
    A = Y.reshape(F, -1, 3); n = A.shape[1]; ia, ib = np.triu_indices(n, 1); half = n // 2; name = [gm.J[k] for k in b.pj] * 2; limb = lambda k: name[k].replace('Left', '').replace('Right', '')
    far = lambda a, c: (a < half) != (c < half) or (limb(a) in ('Wrist', 'Hand', 'Fingers', 'Ankle', 'Elbow') and limb(c) not in ('Wrist', 'Hand', 'Fingers', 'Elbow', 'Shoulder', 'Heel', 'Toe', 'Ankle')) or (name[a][:4] != name[c][:4] and limb(a) in ('Wrist', 'Hand', 'Ankle', 'Elbow') and limb(c) in ('Wrist', 'Hand', 'Elbow', 'Ankle', 'Shoulder'))
    ok = np.array([far(a, c) for a, c in zip(ia, ib)]); ia, ib = torch.as_tensor(ia[ok]), torch.as_tensor(ib[ok]); D = A[:, ia] - A[:, ib]; cw = torch.exp(-(D.norm(dim=-1) / .17) ** 2); cw[cw < .05] = 0; use = cw.max(0).values > 0; ia, ib, D, cw = ia[use], ib[use], D[:, use], cw[:, use]
    sr = b.sr[:, None] + b.sr[None] - .008; ss = b.sr[b.sa] + b.sr[b.sb2] - .012
    # A hand on the mat lies flat.
    post = {s: T(np.clip(1.6 - np.maximum(X[:, :, J(S + 'Hand'), 1], X[:, :, J(S + 'Wrist'), 1] - .03) / .07, 0, 1)) for s, S in (('L', 'Left'), ('R', 'Right'))}
    opt = torch.optim.Adam([root, turn, q], lr=.04, betas=(.9, .98)); t0 = time.time()
    for it in range(iters):
        a = it / iters; lr = .045 * (1 - a) ** 1.5 + .0012
        for g in opt.param_groups: g['lr'] = lr
        hit = w_hit * min(1, max(0, a - .12) / .4) ** 2
        R, P = b.pose(root, R0 @ rodrigues(turn), q); pts = P[..., b.pb, :] + (R[..., b.pb, :, :] @ b.pc[..., None])[..., 0]
        e = pts - Y; loss = ((e * e).sum(-1) * b.pw).sum() * (1 if a < .5 else .6)
        flat = pts.reshape(F, -1, 3); loss = loss + .5 * (((flat[:, ia] - flat[:, ib] - D) ** 2).sum(-1) * cw).sum()
        loss = loss + 12 * (torch.relu(q - hi) ** 2 + torch.relu(lo - q) ** 2).sum() + (.05 * soft * q * q).sum()
        for s, w in post.items(): loss = loss + .25 * (w * (1 + (R[..., b.i['hand' + s], :, :] @ b.palm[s])[..., 1])).sum() + .25 * (w * (q[..., b.slots['curl' + s].start] - .08) ** 2).sum()
        C = P[..., b.sb, :] + (R[..., b.sb, :, :] @ b.sc[..., None])[..., 0]; loss = loss + (hit + 6) * (torch.relu(b.sr - .004 - C[..., 1]) ** 2).sum()
        if hit > 0:
            d = torch.cdist(C[:, 0], C[:, 1]); pen = torch.relu(sr - d); loss = loss + hit * (pen ** 2).sum()
            if it % 2 == 0 or a > .8: d = (C[:, :, b.sa] - C[:, :, b.sb2]).norm(dim=-1); loss = loss + hit * (torch.relu(ss - d) ** 2).sum() * (1 if a > .8 else 2)
        if F > 2:
            acc = pts[2:] - 2 * pts[1:-1] + pts[:-2]; loss = loss + 14 * (acc ** 2).sum(); aq = q[2:] - 2 * q[1:-1] + q[:-2]; loss = loss + .7 * (aq ** 2).sum() + .02 * ((q[1:] - q[:-1]) ** 2).sum(); at_ = turn[2:] - 2 * turn[1:-1] + turn[:-2]; loss = loss + 2 * (at_ ** 2).sum()
        opt.zero_grad(); loss.backward(); torch.nn.utils.clip_grad_value_([root, turn, q], 5.); opt.step()
        if log_ and (it % 300 == 0 or it == iters - 1): print(f'  {it:4d} loss {loss.item():8.2f}  off {e.norm(dim=-1).mean().item() * 100:.1f} cm  deepest {(pen.max().item() if hit > 0 else 0) * 100:.1f} cm  {time.time() - t0:.0f} s', flush=True)
    with torch.no_grad(): R, P = b.pose(root, R0 @ rodrigues(turn), q); C = P[..., b.sb, :] + (R[..., b.sb, :, :] @ b.sc[..., None])[..., 0]; pen = torch.relu(sr + .008 - torch.cdist(C[:, 0], C[:, 1])).amax((1, 2))
    return R.numpy(), P.numpy(), dict(off=float((pts - Y).norm(dim=-1).mean()), pen=pen.numpy(), limits=float((torch.relu(q - hi) + torch.relu(lo - q)).max()))

def quat(R):
    from scipy.spatial.transform import Rotation
    q = Rotation.from_matrix(R.reshape(-1, 3, 3)).as_quat().reshape(R.shape[:-2] + (4,))
    for f in range(1, len(q)): q[f] *= np.where((q[f] * q[f - 1]).sum(-1, keepdims=True) < 0, -1, 1)
    return q

def pack(work, out):
    blob = bytearray(); head = {}
    for name in CHAINS:
        d = np.load(work / f'motion_{name}.npz'); o = len(blob); q = np.round(d['q'] * 32767).astype(np.int16); r = d['p'][:, :, 0].astype(np.float32); blob += r.tobytes(); head[name] = dict(frames=len(q), sub=SUB, at=o); blob += q.tobytes(); blob += b'\0' * (-len(blob) % 4)
    (out / 'motion.json').write_text(json.dumps(head)); (out / 'motion.bin').write_bytes(blob); print({k: v['frames'] for k, v in head.items()}, len(blob), 'bytes')

if __name__ == '__main__':
    if sys.argv[3:] == ['pack']: pack(Path(sys.argv[2]), Path(__file__).resolve().parents[1] / 'data'); sys.exit()
    src, work, todo = sys.argv[1], Path(sys.argv[2]), sys.argv[3:] or list(CHAINS); torch.set_num_threads(int(__import__('os').environ.get('THREADS', 10))); b = Body(work / 'body.npz')
    edges = [s for s in gm.load(src) if len(s['pos']) > 1]
    for name in todo:
        c = CHAINS[name]; X, marks = chain(edges, c['edges'], c['you'])
        if c.get('mirror'): X = np.array([gm.variants(p)[0, 1] for p in X])
        if 'like' in c: other, i, j = c['like']; o = CHAINS[other]; e, R, t = gm.fit(X[i], chain(edges, o['edges'], o['you'])[0][j]); assert e < .06, e; X = X @ R.T + t
        t = np.arange(len(X)); fine = np.linspace(0, len(X) - 1, (len(X) - 1) * SUB + 1); Y = PchipInterpolator(t, X, axis=0)(fine); print(name, len(X), 'poses of the map,', len(Y), 'solved; edges start at', marks, flush=True)
        R, P, info = solve(b, Y, int(__import__('os').environ.get('ITERS', c.get('iters', 900)))); np.savez(work / f'motion_{name}.npz', q=quat(R).astype(np.float32), p=P.astype(np.float32), R=R.astype(np.float32), Y=Y, marks=np.array(marks) * SUB, pen=info['pen']); print(name, 'off', round(info['off'] * 100, 1), 'cm, deepest', (info['pen'].max() * 100).round(1), 'cm, limits', round(np.degrees(info['limits']), 1), flush=True)
