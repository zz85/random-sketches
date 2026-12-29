"""Builds the athlete from MakeHuman's CC0 data: one body, a reduced skeleton, a rash guard and shorts cut from the
skin, and the spheres that stand in for the body when two of them touch.

    python make_body.py <makehuman checkout> <unpacked system assets> <work folder>

Writes ../data/body.{json,bin}, ../data/{you,partner,eye}.webp and <work>/body.npz (for make_motion.py). Needs numpy, scipy, pillow.
"""
import json, sys
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree
from scipy.spatial.distance import cdist
from scipy import sparse
from PIL import Image, ImageFilter

MH, PACK, WORK = Path(sys.argv[1]) / 'makehuman/data', Path(sys.argv[2]), Path(sys.argv[3])
OUT = Path(__file__).resolve().parents[1] / 'data'; OUT.mkdir(exist_ok=True)
HEIGHT = 1.77

def obj(path):
    v, t, f, ft, groups, g = [], [], [], [], [], ''
    for l in open(path):
        p = l.split()
        if not p: continue
        if p[0] == 'v': v.append([float(x) for x in p[1:4]])
        elif p[0] == 'vt': t.append([float(x) for x in p[1:3]])
        elif p[0] == 'g': g = p[1]
        elif p[0] == 'f':
            q = [x.split('/') for x in p[1:]]; f.append([int(x[0]) - 1 for x in q]); ft.append([int(x[1]) - 1 for x in q]); groups.append(g)
    return np.array(v), np.array(t), f, ft, groups

V, VT, F, FT, G = obj(MH / '3dobjs/base.obj')
def target(name, w):
    for l in open(MH / 'targets' / (name + '.target')):
        if l[0] == '#' or not l.strip(): continue
        i, x, y, z = l.split(); V[int(i)] += w * np.array([float(x), float(y), float(z)])
M = .62        # between average and most muscle
target('macrodetails/caucasian-male-young', .45); target('macrodetails/african-male-young', .4); target('macrodetails/asian-male-young', .15)
for m, w in (('averagemuscle', 1 - M), ('maxmuscle', M)):
    target(f'macrodetails/universal-male-young-{m}-averageweight', w)
    target(f'macrodetails/proportions/male-young-{m}-averageweight-idealproportions', .55 * w)

body = [i for i, g in enumerate(G) if g == 'body']
used = np.unique([v for i in body for v in F[i]])
scale = HEIGHT / np.ptp(V[used][:, 1]); floor = V[used][:, 1].min(); V = (V - [0, floor, 0]) * scale
skel = json.load(open(MH / 'rigs/default.mhskel')); J = {k: V[v].mean(0) for k, v in skel['joints'].items()}

# name, parent, where it turns (a joint of the MakeHuman skeleton), the bones of MakeHuman whose skin it moves.
# "half" bones turn part of the way between two others, so that shoulder and hip stay round.
BONES = [('hips', None, 'root____head', ['root']), ('spine1', 'hips', 'spine05____head', ['spine05', 'spine04']), ('spine2', 'spine1', 'spine03____head', ['spine03']),
         ('chest', 'spine2', 'spine02____head', ['spine02', 'breast.L', 'breast.R', 'spine01']), ('neck', 'chest', 'neck01____head', ['neck01', 'neck02']), ('head', 'neck', 'neck03____head', ['neck03', 'head'])]
for s in 'LR':
    BONES += [('clav' + s, 'chest', f'clavicle.{s}____head', [f'clavicle.{s}']), ('delt' + s, 'clav' + s, f'upperarm01.{s}____head', [f'shoulder01.{s}']),
              ('arm' + s, 'clav' + s, f'upperarm01.{s}____head', [f'upperarm01.{s}']), ('armt' + s, 'arm' + s, f'upperarm01.{s}____head', [f'upperarm02.{s}']),
              ('fore' + s, 'armt' + s, f'lowerarm01.{s}____head', [f'lowerarm01.{s}']), ('foret' + s, 'fore' + s, f'lowerarm01.{s}____head', [f'lowerarm02.{s}']),
              ('hand' + s, 'foret' + s, f'wrist.{s}____head', [f'wrist.{s}'] + [f'metacarpal{i}.{s}' for i in range(1, 5)])]
    for i in range(1, 6):
        for j in range(1, 4): BONES.append((f'f{i}{j}{s}', f'f{i}{j - 1}{s}' if j > 1 else 'hand' + s, f'finger{i}-{j}.{s}____head', [f'finger{i}-{j}.{s}']))
    BONES += [('glut' + s, 'hips', f'upperleg01.{s}____head', [f'pelvis.{s}']), ('leg' + s, 'hips', f'upperleg01.{s}____head', [f'upperleg01.{s}']), ('legt' + s, 'leg' + s, f'upperleg01.{s}____head', [f'upperleg02.{s}']),
              ('shin' + s, 'legt' + s, f'lowerleg01.{s}____head', [f'lowerleg01.{s}', f'lowerleg02.{s}']), ('foot' + s, 'shin' + s, f'foot.{s}____head', [f'foot.{s}']), ('toes' + s, 'foot' + s, f'toe2-1.{s}____head', [])]
names = [b[0] for b in BONES]; index = {n: i for i, n in enumerate(names)}; parent = np.array([-1 if b[1] is None else index[b[1]] for b in BONES])
at = np.array([J[b[2]] for b in BONES])
owner = {m: index[b[0]] for b in BONES for m in b[3]}
for m, b in skel['bones'].items():       # what is left belongs to the head (face, tongue, eyes) or the toes
    if m not in owner:
        p = m
        while p not in owner: p = skel['bones'][p]['parent']
        owner[m] = index['toes' + m[-1]] if m.startswith('toe') else owner[p]
W = np.zeros((len(V), len(names)))
for m, l in json.load(open(MH / 'rigs/default_weights.mhw'))['weights'].items():
    for i, w in l: W[int(i), owner[m]] += w
extra = dict(crown=V[used][V[used][:, 1].argmax()])
for s in 'LR':
    tip = lambda i: J[f'finger{i}-3.{s}____tail']
    extra.update({'tip' + s: tip(3), 'knuckle' + s: J[f'finger3-1.{s}____head'], 'toe' + s: J[f'toe1-2.{s}____tail'], 'thumb' + s: tip(1), 'pinky' + s: J[f'finger5-1.{s}____head'], 'index' + s: J[f'finger2-1.{s}____head']})
    foot = [v for v in used if W[v, index['foot' + s]] > .5]; h = V[foot]; extra['heel' + s] = h[h[:, 2] < h[:, 2].min() + .02].mean(0)

# --- the skin: body faces with the seams of the texture split
tris, uvs = [], []
for i in body:
    for a, b, c in ((0, 1, 2), (0, 2, 3)) if len(F[i]) == 4 else ((0, 1, 2),): tris.append([F[i][a], F[i][b], F[i][c]]); uvs.append([FT[i][a], FT[i][b], FT[i][c]])
tris, uvs = np.array(tris), np.array(uvs)
def normals(P, T):
    n = np.zeros_like(P); c = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    for k in range(3): np.add.at(n, T[:, k], c)
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)
W = W / np.maximum(W.sum(1, keepdims=True), 1e-9)
n = len(V); e = np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]]); A = sparse.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr(); A = ((A + A.T) > 0).astype(float)
L = sparse.diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A
def smooth(x, k, a=.5):
    for _ in range(k): x = (1 - a) * x + a * (L @ x)
    return x
W[used] = smooth(W, 3)[used]           # softer bends at deeply folded knees and hips
N = normals(V, tris)

# --- signed distance to the hems, positive under the cloth
along = lambda P, a, b: ((P - a) @ (b - a)) / np.linalg.norm(b - a)
dom = W.argmax(1); arm = np.isin(dom, [index[x + s] for s in 'LR' for x in ('arm', 'armt', 'fore', 'foret', 'hand')] + [i for i, x in enumerate(names) if x[0] == 'f' and x[1].isdigit()])
rash = np.full(n, 1.)
for s in 'LR':
    a, b = at[index['fore' + s]], at[index['hand' + s]]; side = V[:, 0] * np.sign(b[0]) > .2
    m = arm & side; rash[m] = np.minimum(rash[m], np.linalg.norm(b - a) - .035 - along(V, a, b)[m])
neck = at[index['neck']]; collar = -((V - neck - [0, .045, .0]) @ np.array([0, .88, .47])); m = ~arm; rash[m] = np.minimum(rash[m], collar[m])
waist = at[index['spine1']][1] - .035; rash[~arm] = np.minimum(rash[~arm], (V[:, 1] - waist)[~arm])
shorts = np.where(arm, -1, waist + .075 - V[:, 1])
for s in 'LR':
    a, b = at[index['leg' + s]], at[index['shin' + s]]; m = (V[:, 0] * np.sign(a[0]) > 0) & ~arm; shorts[m] = np.minimum(shorts[m], .72 * np.linalg.norm(b - a) - along(V, a, b)[m])
def cloth(sd, k, thick):
    """Stretched over the hollows of the skin. It only moves out, never along, so that a hem stays where it was drawn."""
    d = np.where(sd > -.05, np.maximum(0, ((smooth(V, k) - V) * N).sum(1)), 0)
    return V + N * (smooth(d, 2) + thick)[:, None]
rashP = cloth(rash, 6, .0035)
down = np.clip(1 - shorts / .30, 0, 1); shortsP = cloth(shorts, 14, .008 + .012 * down ** 1.5)

def mesh(P, keep, sd=None):
    """Splits the vertices at texture seams and drops the faces nobody sees."""
    f = keep[tris].any(1); T, U = tris[f], uvs[f]; key = T.astype(np.int64) * 100000 + U; u, inv = np.unique(key, return_inverse=True); vi, ti = u // 100000, u % 100000
    nn = normals(P, tris)[vi]; w = W[vi]; o = np.argsort(-w, 1)[:, :4]; q = np.take_along_axis(w, o, 1); q /= q.sum(1, keepdims=True)
    return dict(pos=P[vi], nor=nn, uv=VT[ti] * [1, -1] + [0, 1], bone=o, weight=q, index=inv.reshape(-1, 3), sd=(sd[vi] if sd is not None else np.zeros(len(vi))), src=vi)
cover = np.maximum(rash, shorts)
P = {'skin': mesh(V, cover < .022), 'rash': mesh(rashP, rash > -.004, rash), 'shorts': mesh(shortsP, shorts > -.004, shorts)}

# --- eyes and eyebrows are MakeHuman "proxies": every vertex hangs on a triangle of the body
def proxy(folder, name):
    v, t, f, ft, _ = obj(PACK / folder / f'{name}.obj'); lines = open(PACK / folder / f'{name}.mhclo').read().split('\n'); s = [1, 1, 1]; pts = []; on = False
    for l in lines:
        p = l.split()
        if not p or p[0][0] == '#': continue
        if p[0] in ('x_scale', 'y_scale', 'z_scale'): k = 'xyz'.index(p[0][0]); s[k] = abs(V[int(p[1])][k] - V[int(p[2])][k]) / float(p[3])
        elif p[0] == 'verts': on = True
        elif on and p[0][0].isdigit():
            if len(p) == 1: pts.append(V[int(p[0])])
            else: i = [int(x) for x in p[:3]]; w = [float(x) for x in p[3:6]]; o = np.array([float(x) for x in p[6:9]]) * s; pts.append(sum(V[a] * b for a, b in zip(i, w)) + o)
        elif on: break
    pts = np.array(pts); T, U = [], []
    for q, r in zip(f, ft):
        for a, b, c in ((0, 1, 2), (0, 2, 3)) if len(q) == 4 else ((0, 1, 2),): T.append([q[a], q[b], q[c]]); U.append([r[a], r[b], r[c]])
    T, U = np.array(T), np.array(U); u, inv = np.unique(T.astype(np.int64) * 100000 + U, return_inverse=True); vi, ti = u // 100000, u % 100000; b = np.zeros((len(vi), 4), int); b[:, 0] = index['head']; w = np.zeros((len(vi), 4)); w[:, 0] = 1
    return dict(pos=pts[vi], nor=normals(pts, T)[vi], uv=t[ti] * [1, -1] + [0, 1], bone=b, weight=w, index=inv.reshape(-1, 3), sd=np.zeros(len(vi)), src=None)
P['eyes'] = proxy('eyes/low-poly', 'low-poly'); P['brows'] = proxy('eyebrows/eyebrow010', 'eyebrow010')

# --- spheres inside the body
rng = np.random.default_rng(3); S = V[used]; tree = cKDTree(np.concatenate([V[tris].mean(1), S])); sn = np.concatenate([normals(V, tris)[tris].mean(1), N[used]]); st = np.concatenate([V[tris].mean(1), S])
base = tris[rng.integers(0, len(tris), 90000)]; w = rng.dirichlet((1, 1, 1), 90000); q = (V[base] * w[..., None]).sum(1) - (N[base] * w[..., None]).sum(1) * rng.uniform(.004, .13, 90000)[:, None]
r, i = tree.query(q); inside = ((q - st[i]) * sn[i]).sum(1) < 0; q, r = q[inside], r[inside]; ok = r > .0055; q, r = q[ok], r[ok]
sw = W[used][cKDTree(S).query(q, 6)[1]].mean(1); sb = sw.argmax(1); fine = np.array([.006 if x[0] == 'f' and x[1].isdigit() else .010 if x[:4] in ('toes', 'hand') else .016 if x[:4] in ('foot', 'head', 'neck', 'fore', 'shin') else .03 for x in names])
ok = r > fine[sb]; q, r, sw, sb = q[ok], r[ok], sw[ok], sb[ok]; pick = rng.permutation(len(q))[:9000]; q, r, sw, sb = q[pick], r[pick], sw[pick], sb[pick]
# Cover the skin with as few as possible: always take the sphere that comes near most of what is left.
probe = S[rng.permutation(len(S))[:5000]]; pw = np.where(np.isin(W[used].argmax(1)[cKDTree(S).query(probe)[1]], [i for i, x in enumerate(names) if x in ('head', 'neck')]), .35, 1.)
near = np.abs(cdist(q, probe) - r[:, None]) < np.minimum(.013, .5 * r)[:, None]; left = np.ones(len(probe)); B = []
while len(B) < 280:
    g = near @ (left * pw); k = g.argmax()
    if g[k] < 1.5: break
    B.append(k); left[near[k]] = 0
C, R, SW = q[B], r[B], sw[B]; print('spheres', len(C), 'skin not covered', left.mean().round(3))

# --- files
def tex(src, name, size, fix=None):
    im = Image.open(PACK / src).convert('RGB').resize((size, size), Image.LANCZOS); im = fix(im) if fix else im; im.save(OUT / name, quality=86, method=6)
tex('skins/young_caucasian_male/young_lightskinned_male_diffuse.png', 'you.webp', 2048); tex('skins/young_african_male/young_darkskinned_male_diffuse.png', 'partner.webp', 2048)
tex('eyes/materials/brown_eye.png', 'eye.webp', 512)
Image.open(PACK / 'eyebrows/eyebrow010/eyebrow010.png').convert('RGBA').resize((512, 512)).save(OUT / 'brow.webp', quality=85)
blob = bytearray(); head = dict(bones=names, parent=parent.tolist(), rest=at.round(5).tolist(), extra={k: v.round(5).tolist() for k, v in extra.items()}, parts={})
def put(a):
    while len(blob) % 4: blob.append(0)
    o = len(blob); blob.extend(a.tobytes()); return [o, a.size]
for k, m in P.items():
    w = np.round(m['weight'] * 255).astype(int); w[:, 0] += 255 - w.sum(1)
    head['parts'][k] = dict(pos=put(m['pos'].astype(np.float32)), nor=put(np.round(np.c_[m['nor'], np.zeros(len(m['nor']))] * 127).astype(np.int8)), uv=put(np.round(np.clip(m['uv'], 0, 1) * 65535).astype(np.uint16)),
                            bone=put(m['bone'].astype(np.uint8)), weight=put(w.astype(np.uint8)), sd=put(m['sd'].astype(np.float32)), index=put(m['index'].astype(np.uint16)))
    print(k, len(m['pos']), 'vertices', len(m['index']), 'triangles')
(OUT / 'body.json').write_text(json.dumps(head, separators=(',', ':'))); (OUT / 'body.bin').write_bytes(blob)
np.savez(WORK / 'body.npz', names=np.array(names), parent=parent, at=at, sphere=C, radius=R, sphereW=SW, V=V[used], VW=W[used], extraN=np.array(list(extra)), extraP=np.array(list(extra.values())),
         tris=np.searchsorted(used, tris), **{f'{k}_{q}': m[q] for k, m in P.items() for q in ('pos', 'bone', 'weight', 'index', 'sd')})
l = lambda a, b: np.linalg.norm(at[index[a]] - at[index[b]]).round(3)
print('thigh', l('legL', 'shinL'), 'shin', l('shinL', 'footL'), 'upper', l('armL', 'foreL'), 'fore', l('foreL', 'handL'), 'hips', l('legL', 'legR'), 'shoulders', l('armL', 'armR'), len(blob))
print({k: at[index[k]].round(3).tolist() for k in ('hips', 'chest', 'neck', 'head', 'armL', 'foreL', 'handL', 'legL', 'shinL', 'footL')}, {k: v.round(3).tolist() for k, v in extra.items()})
