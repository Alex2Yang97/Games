"""读 MakeHuman 的 CC0 底模：混合体型和五官，套上衣服和头发，再摆成游戏的站姿。素材用 fetch.py 下载。"""
import glob
import json
import os
from functools import lru_cache

import numpy as np

ROOT = os.environ.get('VESPER_ASSETS') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '.assets')
DATA = os.path.join(ROOT, 'makehuman', 'data')
F = np.float32
HIP, CHEST, HEAD, LUA, LFA, RUA, RFA, LTH, LSH, LFT, RTH, RSH, RFT = range(13)


def find(name):
    """按文件夹名找一件素材（衣服、头发、皮肤……）"""
    g = [d for d in glob.glob(os.path.join(ROOT, 'packs', '*', '*', name)) if os.path.isdir(d)]
    if not g:
        raise FileNotFoundError(f'没有素材 {name}，先运行 python tools/fetch.py')
    return sorted(g)[0]


def read_obj(path):
    V, T, q, qt, g, grp = [], [], [], [], '', []
    with open(path, encoding='utf-8', errors='ignore') as f:
        for l in f:
            if l.startswith('v '):
                V.append([float(x) for x in l.split()[1:4]])
            elif l.startswith('vt '):
                T.append([float(x) for x in l.split()[1:3]])
            elif l.startswith('g '):
                g = l.split()[1] if len(l.split()) > 1 else ''
            elif l.startswith('f '):
                a = [t.split('/') for t in l.split()[1:]]
                for i in range(1, len(a) - 1):  # 切成三角形
                    t = (a[0], a[i], a[i + 1])
                    q.append([int(x[0]) - 1 for x in t])
                    qt.append([int(x[1]) - 1 if len(x) > 1 and x[1] else 0 for x in t])
                    grp.append(g)
    return np.array(V, F), np.array(T or [[0, 0]], F), np.array(q, np.int32), np.array(qt, np.int32), np.array(grp)


@lru_cache(None)
def base():
    return read_obj(os.path.join(DATA, '3dobjs', 'base.obj'))


@lru_cache(None)
def rig():
    with open(os.path.join(DATA, 'rigs', 'default.mhskel')) as f:
        s = json.load(f)
    with open(os.path.join(DATA, 'rigs', 'default_weights.mhw')) as f:
        w = json.load(f)['weights']
    names = list(s['bones'])
    W = np.zeros((len(base()[0]), len(names)), F)
    for k, l in w.items():
        a = np.array(l)
        W[a[:, 0].astype(int), names.index(k)] = a[:, 1]
    W /= np.maximum(W.sum(1, keepdims=True), 1e-6)
    return names, s, W


@lru_cache(None)
def target(path):
    with open(os.path.join(DATA, 'targets', path + '.target')) as f:
        a = np.array([l.split()[:4] for l in f if l.strip() and l[0] != '#'], np.float64).reshape(-1, 4)
    return a[:, 0].astype(int), a[:, 1:4].astype(F)


def has(path):
    return os.path.exists(os.path.join(DATA, 'targets', path + '.target'))


def tri(v, lo, mid, hi):
    """-1..1 的滑杆拆成三档权重"""
    return {lo: max(0, -v), mid: 1 - abs(v), hi: max(0, v)}


PAIR = [('decr', 'incr'), ('down', 'up'), ('in', 'out'), ('backward', 'forward'), ('concave', 'convex'), ('compress', 'uncompress')]


def shape(s):
    """s: sex 1 男 0 女，age 0 年轻 1 年老，muscle/weight/height/ideal -1..1，race {caucasian, asian, african}，face {滑杆: -1..1}"""
    V = base()[0].copy()

    def add(path, w):
        if abs(w) > 1e-4 and has(path):
            i, d = target(path)
            V[i] += d * w
    sex = {'male': s['sex'], 'female': 1 - s['sex']}
    age = {'young': 1 - s.get('age', 0), 'old': s.get('age', 0)}
    mu = tri(s.get('muscle', 0), 'minmuscle', 'averagemuscle', 'maxmuscle')
    we = tri(s.get('weight', 0), 'minweight', 'averageweight', 'maxweight')
    race = s.get('race', {'caucasian': 1})
    tot = sum(race.values())
    for g, a in sex.items():
        for y, b in age.items():
            for r, c in race.items():
                add(f'macrodetails/{r}-{g}-{y}', a * b * c / tot)
            for m, c in mu.items():
                for w, d in we.items():
                    k = a * b * c * d
                    add(f'macrodetails/universal-{g}-{y}-{m}-{w}', k)
                    h, p = s.get('height', 0), s.get('ideal', .4)
                    add(f'macrodetails/height/{g}-{y}-{m}-{w}-' + ('maxheight' if h > 0 else 'minheight'), k * abs(h))
                    add(f'macrodetails/proportions/{g}-{y}-{m}-{w}-' + ('idealproportions' if p > 0 else 'uncommonproportions'), k * abs(p))
                    if g == 'female':
                        cup, firm = s.get('cup', 0), .5
                        add(f'breast/{g}-{y}-{m}-{w}-' + ('maxcup' if cup > 0 else 'mincup') + '-averagefirmness', k * abs(cup))
    for name, v in s.get('face', {}).items():
        d, n = name.split('/')
        done = False
        for pre in ('', 'l-', 'r-'):
            if has(f'{d}/{pre}{n}'):
                add(f'{d}/{pre}{n}', v)
                done = True
                continue
            for lo, hi in PAIR:
                if has(f'{d}/{pre}{n}-{hi}') or has(f'{d}/{pre}{n}-{lo}'):
                    add(f'{d}/{pre}{n}-{hi if v > 0 else lo}', abs(v))
                    done = True
        if not done:
            raise KeyError(name)
    return V


def express(names, race='caucasian'):
    """几个表情单元合成一个顶点位移场（分米）"""
    D = np.zeros((len(base()[0]), 3), F)
    for n, w in names.items():
        i, d = target(f'expression/units/{race}/{n}')
        D[i] += d * w
    return D


class Fit:
    """一件按 .mhclo 贴合到身体上的东西"""

    def __init__(self, folder, name=None):
        f = sorted(glob.glob(os.path.join(folder, (name or '*') + '.mhclo')))[0]
        self.dir, sc, rows, dele, mode = folder, {}, [], set(), ''
        with open(f, encoding='utf-8', errors='ignore') as h:
            for l in h:
                a = l.split()
                if not a or a[0].startswith('#'):
                    continue
                if a[0] == 'obj_file':
                    o = a[1]
                elif a[0] in ('x_scale', 'y_scale', 'z_scale'):
                    sc['xyz'.index(a[0][0])] = (int(a[1]), int(a[2]), float(a[3]))
                elif a[0] == 'verts':
                    mode = 'v'
                elif a[0] == 'delete_verts':
                    mode = 'd'
                elif mode == 'v' and (a[0].lstrip('-').isdigit()):
                    if len(a) == 1:
                        rows.append([int(a[0])] * 3 + [1, 0, 0, 0, 0, 0])
                    elif len(a) >= 9:
                        rows.append([float(x) for x in a[:9]])
                    elif len(a) >= 6:
                        rows.append([float(x) for x in a[:6]] + [0, 0, 0])
                elif mode == 'd':
                    i = 0
                    while i < len(a):
                        if i + 2 < len(a) and a[i + 1] == '-':
                            dele.update(range(int(a[i]), int(a[i + 2]) + 1))
                            i += 3
                        else:
                            dele.add(int(a[i]))
                            i += 1
        R = np.array(rows, np.float64)
        self.i, self.w, self.d, self.sc = R[:, :3].astype(int), R[:, 3:6].astype(F), R[:, 6:9].astype(F), sc
        self.hide = np.array(sorted(dele), int)
        p = os.path.join(folder, o)
        self.V0, self.uv, self.t, self.tt, _ = read_obj(p if os.path.exists(p) else glob.glob(os.path.join(folder, '*.obj'))[0])
        n = len(self.V0)
        self.i, self.w, self.d = self.i[:n], self.w[:n], self.d[:n]

    def blend(self, A):
        return (A[self.i] * self.w.reshape(-1, 3, *[1] * (A.ndim - 1))).sum(1)

    def place(self, V):
        k = np.array([abs(V[self.sc[a][0], a] - V[self.sc[a][1], a]) / self.sc[a][2] if a in self.sc else 1 for a in range(3)], F)
        return self.blend(V) + self.d * k


# ---- 摆姿势 ----
def arc(a, b):
    """把方向 a 转到 b 的最小旋转"""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    v, c = np.cross(a, b), float(a @ b)
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)


def spin(ax, t):
    ax = ax / np.linalg.norm(ax)
    K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]])
    return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K


def stretch(d, k):
    d = d / np.linalg.norm(d)
    return np.eye(3) + (k - 1) * np.outer(d, d)


def at(R, p, q):  # 绕 p 做线性变换，再把 p 挪到 q
    M = np.eye(4)
    M[:3, :3], M[:3, 3] = R, q - R @ p
    return M


TO = {  # 游戏骨架的关节（身高 1.78，左手在 +x）
    'S': np.array([.180, 1.390, -.010]), 'E': np.array([.235, 1.140, -.020]), 'W': np.array([.252, .905, .004]),
    'H': np.array([.092, .920, .0]), 'K': np.array([.100, .500, .010]), 'A': np.array([.100, .088, -.020])}


class Pose:
    """从分米制的 A 字站姿到游戏站姿。p(V, W) 对任何带骨骼权重的顶点都能用"""

    def __init__(self, V, sole=.014, curl=.30):
        names, sk, W = rig()
        self.W, body = W, V[:13380]
        J = {k: V[i].mean(0).astype(np.float64) for k, i in sk['joints'].items()}
        b = sk['bones']
        hd, tl = {k: J[b[k]['head']] for k in names}, {k: J[b[k]['tail']] for k in names}
        lo, hi = float(body[:, 1].min()), float(body[:, 1].max())
        k = (1.78 - sole) / (hi - lo)
        self.k = k
        ys = [lo, hd['foot.L'][1], hd['lowerleg01.L'][1], hd['upperleg01.L'][1], hd['upperarm01.L'][1], hi]
        yt = [sole, TO['A'][1], TO['K'][1], TO['H'][1], TO['S'][1], 1.78]
        # 头部不拉伸：肩以上只平移，剩下的差别留给脖子
        head = hd['head'][1]
        ys[5:] = [head, hi]
        yt[5:] = [1.78 - (hi - head) * k, 1.78]
        from scipy.interpolate import PchipInterpolator
        c = PchipInterpolator(np.array(ys), np.array(yt), extrapolate=True)
        lowk, z0 = float(c.derivative()(lo)), float(hd['upperleg01.L'][2]) * k

        def warp(P):  # 上身略往后收，头正好在脊柱上方
            y = np.where(P[:, 1] < lo, sole + (P[:, 1] - lo) * lowk, c(np.maximum(P[:, 1], lo)))
            return np.stack([P[:, 0] * k, y, P[:, 2] * k - z0 - np.interp(y, [.95, 1.2, 1.4, 1.6], [0, .010, .026, .046])], 1)
        self.warp = warp
        self.info = [round((y - lo) * k + sole, 3) for y in ys]
        w = lambda n, d=hd: self.warp(d[n][None])[0]
        T = {n: np.eye(4) for n in names}
        self.hand = {}  # 每只手：腕、五指各三节的转轴位置和方向，游戏里弯手指用
        for sg, s in ((1, '.L'), (-1, '.R')):
            m = np.array([sg, 1, 1])
            S, E_, H = w('upperarm01' + s), w('lowerarm01' + s), w('wrist' + s)
            S1 = S * .4 + TO['S'] * m * .6
            E1, W1 = TO['E'] * m, TO['W'] * m
            Ru = arc(E_ - S, E1 - S1) @ stretch(E_ - S, np.linalg.norm(E1 - S1) / np.linalg.norm(E_ - S))
            Ru0, Rf0 = arc(E_ - S, E1 - S1), arc(H - E_, W1 - E1)
            Rf = Rf0 @ stretch(H - E_, np.linalg.norm(W1 - E1) / np.linalg.norm(H - E_))
            for n in ('upperarm01', 'upperarm02'):
                T[n + s] = at(Ru, S, S1)
            for n in ('lowerarm01', 'lowerarm02'):
                T[n + s] = at(Rf, E_, E1)
            half = spin(np.array([0, 0, 1.]), -sg * .16)
            T['shoulder01' + s] = at(half, S, S * .3 + S1 * .7)
            cl = w('clavicle' + s)
            T['clavicle' + s] = at(spin(np.array([0, 0, 1.]), -sg * .04), cl, cl)
            Rh = spin(np.array([0, 1., 0]), sg * -.12) @ Rf0
            Mh = at(Rh, H, W1)
            T['wrist' + s] = Mh
            # 手指放松弯曲：转轴是手背法线和手指方向的叉积
            g = lambda n, d=hd: self.warp(d[n + s][None])[0]
            across, inward = g('finger5-1') - g('finger2-1'), Rh.T @ np.array([-sg, 0, 0.])  # 掌心朝大腿
            for f in range(1, 5):
                T[f'metacarpal{f}' + s] = Mh
            hx = [(W1, (Rh @ across), Rh @ (np.array([-sg, 0, 0.]) @ Rh))]
            for f in range(1, 6):
                M = Mh
                for q in range(1, 4):
                    n = f'finger{f}-{q}'
                    p, d = g(n), g(n, tl) - g(n)
                    t = [.06, .12, .30][q - 1] if f == 1 else curl * [1, 1.35, .8][q - 1] * (1 + .16 * (f - 2))
                    a = across if np.cross(across, d) @ inward > 0 else -across
                    B = spin(a, t)
                    if q == 1 and f > 1:  # 手指自然并拢
                        mid = g('finger3-1', tl) - g('finger3-1')
                        B = B @ (np.eye(3) * .35 + arc(d, mid) * .65)
                        U, _, Vt = np.linalg.svd(B)
                        B = U @ Vt
                    pw = (M @ np.append(p, 1))[:3]
                    if f == 1:  # 拇指往掌心收，轴垂直于拇指和掌心方向
                        dw = M[:3, :3] @ d
                        ax = np.cross(dw, np.array([-sg, 0, 0.]))
                    else:
                        ax = M[:3, :3] @ a
                    hx.append((pw, ax / np.linalg.norm(ax), None))
                    M = M @ at(B, p, p)
                    T[n + s] = M
            f3 = g('finger3-3', tl)
            fd = (T['finger3-3' + s] @ np.append(f3, 1))[:3] - W1
            a = Rh @ (across if np.cross(across, g('finger3-1', tl) - g('finger3-1')) @ inward > 0 else -across)
            hx[0] = (W1, a / np.linalg.norm(a), np.cross(a, fd) / np.linalg.norm(np.cross(a, fd)))
            # 拇指：转轴垂直于它自己和“它到掌心”的方向，弯起来才会合到手指上
            up = np.cross(hx[8][1], hx[8][0] - hx[7][0])
            palm = hx[7][0] * .7 + hx[10][0] * .3 + up / np.linalg.norm(up) * .038
            for j in range(3):
                d_ = (hx[2][0] - hx[1][0]) if j == 0 else hx[3][0] - hx[2][0]
                ax = np.cross(d_, palm - hx[1 + j][0])
                hx[1 + j] = (hx[1 + j][0], ax / np.linalg.norm(ax), None)
            self.hand[s] = hx
            H0, K0, A0 = w('upperleg01' + s), w('lowerleg01' + s), w('foot' + s)
            H1, K1, A1 = TO['H'] * m, TO['K'] * m, TO['A'] * m
            for ns, p, q, p1, q1 in ((('upperleg01', 'upperleg02'), H0, K0, H1, K1), (('lowerleg01', 'lowerleg02'), K0, A0, K1, A1)):
                R = arc(q - p, q1 - p1) @ stretch(q - p, np.linalg.norm(q1 - p1) / np.linalg.norm(q - p))
                for n in ns:
                    T[n + s] = at(R, p, p1)
            ft = at(np.eye(3), A0, A1)
            for n in names:
                if n.endswith(s) and (n.startswith('foot') or n.startswith('toe')):
                    T[n] = ft
            pv = np.eye(4)
            pv[:3, 3] = (H1 - H0) * .5
            T['pelvis' + s] = pv
        self.M = np.stack([T[n] for n in names]).astype(F)
        self.eye = {s: self.warp(hd['eye' + s][None])[0] for s in ('.L', '.R')}

    def p(self, V, W=None):
        P = self.warp(V).astype(F)
        W = self.W if W is None else W
        M = np.einsum('vb,bij->vij', W, self.M)
        return np.einsum('vij,vj->vi', M[:, :3, :3], P) + M[:, :3, 3]

    def d(self, D, W=None):  # 位移（表情）
        W = self.W if W is None else W
        M = np.einsum('vb,bij->vij', W, self.M)
        return np.einsum('vij,vj->vi', M[:, :3, :3], D * self.k)


@lru_cache(None)
def group13():
    """139 根细骨头并成游戏的 13 根"""
    names = rig()[0]
    G = np.zeros((len(names), 13), F)
    for i, n in enumerate(names):
        L = n.endswith('.L')
        k = n.split('.')[0]
        if k in ('root', 'pelvis', 'spine05'):
            G[i, HIP] = 1
        elif k == 'spine04':
            G[i, HIP], G[i, CHEST] = .5, .5
        elif k in ('spine03', 'spine02', 'spine01', 'breast', 'clavicle', 'neck01'):
            G[i, CHEST] = 1
        elif k == 'shoulder01':
            G[i, CHEST], G[i, LUA if L else RUA] = .72, .28
        elif k == 'neck02':
            G[i, CHEST], G[i, HEAD] = .55, .45
        elif k.startswith('upperarm'):
            G[i, LUA if L else RUA] = 1
        elif k.startswith('lowerarm') or k.startswith('wrist') or k.startswith('finger') or k.startswith('metacarpal'):
            G[i, LFA if L else RFA] = 1
        elif k.startswith('upperleg'):
            G[i, LTH if L else RTH] = 1
        elif k.startswith('lowerleg'):
            G[i, LSH if L else RSH] = 1
        elif k.startswith('foot') or k.startswith('toe'):
            G[i, LFT if L else RFT] = 1
        else:
            G[i, HEAD] = 1
    return G


@lru_cache(None)
def fingers():
    """每根细骨头 → 16 列：五根手指各三节的累计权重（弯第一节时后两节跟着走），最后一列是整只手"""
    names = rig()[0]
    G = np.zeros((len(names), 16), F)
    for i, n in enumerate(names):
        k = n.split('.')[0]
        if k.startswith('finger'):
            f, q = int(k[6]) - 1, int(k[8])
            G[i, f * 3:f * 3 + q] = 1
        if k.startswith(('finger', 'metacarpal', 'wrist')):
            G[i, 15] = 1
    return G


def vnormals(P, t):
    a, b, c = P[t[:, 0]], P[t[:, 1]], P[t[:, 2]]
    n = np.cross(b - a, c - a)
    N = np.zeros_like(P)
    for i in range(3):
        np.add.at(N, t[:, i], n)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
