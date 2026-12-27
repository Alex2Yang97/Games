"""python3 player.py：雕出球员的身体、门将和各种头，减面后写成 public/models/*.bin。只需要 numpy 和 node。
身高 1.78 米，面朝 +z，左手在 +x，手臂斜向下张开（方便抬手时不走形）。每个顶点最多受四根骨头影响。"""
import json
import os
import struct
import subprocess
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor

import numpy as np

import heads
from sdf import F, box, bump, cone, curve, ell, mesh, normals, project, smax, smin, step

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'public', 'models')
SKIN, HAIR, SHIRT, SHORT, SOCK, BOOT, EYE, LASH, GLOVE, SOLE, TRIM, STUD, MOUTH = range(13)
HIPS, SPINE, CHEST, NECK, HEAD, LCL, LUA, LFA, LHA, RCL, RUA, RFA, RHA, LTH, LSH, LFT, LTO, RTH, RSH, RFT, RTO = range(21)
A = np.deg2rad(42)
S = (.170, 1.378, -.012)  # 肩
D, NV = (np.sin(A), -np.cos(A)), (np.cos(A), np.sin(A))
UP, FO = .285, .255  # 上臂、前臂
JOINTS = [[0, .95, 0], [0, 1.06, 0], [0, 1.22, -.005], [0, 1.475, -.012], [0, 1.555, -.002]]
for sg in (1, -1):
    e = (S[0] + D[0] * UP, S[1] + D[1] * UP)
    w = (S[0] + D[0] * (UP + FO), S[1] + D[1] * (UP + FO))
    JOINTS += [[sg * .035, 1.415, .005], [sg * S[0], S[1], S[2]], [sg * e[0], e[1], S[2]], [sg * w[0], w[1], S[2]]]
for sg in (1, -1):
    JOINTS += [[sg * .092, .925, 0], [sg * .098, .505, .004], [sg * .101, .088, -.020], [sg * .104, .028, .098]]
PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 7, 2, 9, 10, 11, 0, 13, 14, 15, 0, 17, 18, 19]


def arm_uvw(x, y, z):
    ax = np.abs(x) - S[0]
    return ax * D[0] + (y - S[1]) * D[1], ax * NV[0] + (y - S[1]) * NV[1], z - S[2]


def folds(x, y, z, k=1.0):
    w = np.sin(x * 17 + y * 9 + 1.3) * 1.1 + np.sin(z * 21 - y * 13) * .9
    a = np.sin(y * 62 * k + x * 26 + w * 1.6)
    b = np.sin(y * 41 * k - x * 48 + z * 20 + w * 1.3 + 2.1)
    return a * .55 + b * .45


class Body:
    def __init__(self, m):
        self.m = m
        if m:
            self.w = curve([(.80, .158), (.90, .163), (.98, .152), (1.08, .141), (1.2, .157), (1.31, .174), (1.38, .168), (1.425, .142), (1.46, .098), (1.495, .063), (1.54, .046)])
            self.d = curve([(.80, .108), (.92, .114), (1.02, .100), (1.12, .098), (1.25, .114), (1.34, .118), (1.41, .098), (1.46, .075), (1.495, .058), (1.54, .045)])
        else:
            self.w = curve([(.80, .165), (.90, .169), (.98, .152), (1.09, .127), (1.2, .139), (1.31, .156), (1.38, .152), (1.425, .124), (1.46, .080), (1.495, .052), (1.54, .040)])
            self.d = curve([(.80, .112), (.92, .115), (1.02, .096), (1.12, .088), (1.25, .100), (1.34, .102), (1.41, .085), (1.46, .064), (1.495, .050), (1.54, .040)])
        self.c = curve([(.80, -.008), (.95, -.010), (1.1, .002), (1.25, .004), (1.36, -.006), (1.46, -.014), (1.52, -.012)])

    def trunk(self, x, y, z, off=0.0):
        w, d, q, ax = self.w(y) + off, self.d(y) + off, 2.35, np.abs(x)
        n = ((ax / w) ** q + (np.abs(z - self.c(y)) / d) ** q + 1e-6) ** (1 / q)
        o = (n - 1) * np.minimum(w, d) * .95
        if self.m:
            o = smin(o, ell(ax, y, z, (.074, 1.325, .070), (.080, .058, .052 + off)), .045)
        else:
            o = smin(o, ell(ax, y, z, (.064, 1.285, .072), (.060, .058, .050 + off)), .04)
        o = smin(o, ell(ax, y, z, (.080, 1.335, -.078), (.07, .085, .045 + off)), .05)
        o = smin(o, ell(ax, y, z, (.066, .905, -.070), (.082, .088, .074 + off)), .05)
        return smax(o, -ell(x, y, z, (0, 1.22, -.140 - off), (.016, .22, .018)), .03)  # 脊沟

    def arm(self, x, y, z, off=0.0):
        u, v, w = arm_uvw(x, y, z)
        k = 1 if self.m else .84
        r = np.interp(u, [-.05, .02, .12, .22, UP, .33, .40, .48, UP + FO, .60], np.array([.050, .054, .049, .042, .0375, .041, 0.038, .031, .0262, .0255]) * k).astype(F) + off
        q = np.sqrt((v * np.interp(u, [.42, UP + FO], [1, 1.22]).astype(F)) ** 2 + (w * np.interp(u, [.42, UP + FO], [1, .98]).astype(F)) ** 2) - r
        d = np.maximum(q, np.maximum(-.06 - u, u - UP - FO - .03))
        e = lambda c, rr, kk: ell(u, v, w, c, tuple(np.array(rr) * (1, k, k) + off))
        d = smin(d, e((.030, .010, .000), (.095, .056, .060), 0), .03)
        d = smin(d, e((.150, .000, .017), (.075, .035, .037), 0), .025)
        d = smin(d, e((.125, .004, -.020), (.090, .036, .036), 0), .03)
        d = smin(d, e((.345, .008, .008), (.080, .034, .036), 0), .03)
        d = smin(d, e((.335, -.010, -.008), (.080, .032, .034), 0), .03)
        return smin(d, e((UP, .000, -.026), (.030, .022, .016), 0), .02)  # 肘

    def leg(self, x, y, z, off=0.0):
        ax = np.abs(x)
        k = 1 if self.m else .95
        cx = np.interp(y, [.085, .50, .93], [.101, .098, .092]).astype(F)
        cz = np.interp(y, [.085, .30, .50, .70, .93], [-.020, -.012, .004, .004, -.002]).astype(F)
        r = np.interp(y, [.05, .09, .14, .22, .32, .40, .455, .50, .56, .66, .78, .90], np.array([.036, .0345, .0345, .040, .049, .050, .048, .050, .056, .069, .080, .086]) * k).astype(F) + off
        d = np.sqrt((ax - cx) ** 2 + (z - cz) ** 2) - r
        e = lambda c, rr: ell(ax, y, z, c, tuple(np.array(rr) * (k, 1, k) + off))
        d = smin(d, e((.083, .345, -.036), (.034, .100, .036)), .028)  # 腓肠肌内侧
        d = smin(d, e((.117, .360, -.034), (.032, .092, .034)), .028)
        d = smin(d, e((.099, .30, .018), (.024, .16, .026)), .03)  # 胫骨
        d = smin(d, e((.098, .508, .042), (.027, .032, .018)), .016)  # 髌骨
        d = smin(d, e((.071, .585, .030), (.030, .060, .032)), .024)  # 股内侧肌
        d = smin(d, e((.126, .620, .026), (.030, .090, .034)), .028)
        d = smin(d, e((.098, .690, .034), (.045, .140, .044)), .03)
        return smin(d, e((.098, .665, -.036), (.044, .130, .042)), .035)


# ---- 权重：返回 (n,4) 骨头编号与权重 ----
def mix(*pairs):
    """pairs: (骨头编号数组或整数, 权重数组)，自动取最大的四个并归一"""
    n = max(len(np.atleast_1d(w)) for _, w in pairs)
    B = np.stack([np.broadcast_to(b, n) for b, _ in pairs], 1)
    W = np.stack([np.broadcast_to(np.asarray(w, 'f8'), n) for _, w in pairs], 1)
    o = np.argsort(-W, 1)[:, :4]
    B, W = np.take_along_axis(B, o, 1), np.take_along_axis(W, o, 1)
    if B.shape[1] < 4:
        p = 4 - B.shape[1]
        B, W = np.pad(B, ((0, 0), (0, p))), np.pad(W, ((0, 0), (0, p)))
    return B, W / W.sum(1, keepdims=True)


def spine(y):
    a, b, c = step(.99, 1.12, y), step(1.13, 1.28, y), step(1.44, 1.515, y)
    d = step(1.515, 1.59, y)
    return [(HIPS, 1 - a), (SPINE, a * (1 - b)), (CHEST, b * (1 - c)), (NECK, c * (1 - d)), (HEAD, d)]


def thighs(x, y):  # 腰胯处的布：越往下越跟着大腿走，正中间左右各半
    h = np.interp(y, [.775, .86], [.003, .075])
    return .92 * step(.985, .80, y), step(-1, 1, x / h)


def armw(p, cloth):
    x, y, z = p.T
    u, v, w = arm_uvw(x, y, z)
    L = x > 0
    sel = lambda l: np.where(L, l, l + 4)
    ax = np.abs(x)
    # 从躯干过渡到上臂：腋下窄、肩头宽
    t = step(-.055, .075, u - np.maximum(-v - .02, 0) * .35)
    hi = step(1.24, 1.36, y)
    t = t * np.maximum(hi, step(.0, .03, ax - .17)) * step(-.150, -.085, v)
    cl = step(.05, .15, ax) * step(1.30, 1.40, y) * (1 - t) * .75
    el, wr = step(UP - .05, UP + .05, u), step(UP + FO - .03, UP + FO + .025, u)
    tr = spine(y)
    if cloth:  # 衣摆搭在大腿上，抬腿时跟着掀起来
        k, s = thighs(x, y)
        tr = [(HIPS, tr[0][1] * (1 - k)), (LTH, tr[0][1] * k * s), (RTH, tr[0][1] * k * (1 - s))] + tr[1:]
    return mix(*[(b, wt * (1 - t) * (1 - cl)) for b, wt in tr], (sel(LCL), cl), (sel(LUA), t * (1 - el)), (sel(LFA), t * el * (1 - wr)), (sel(LHA), t * wr))


def legw(p, cloth):
    x, y, z = p.T
    L = x > 0
    sel = lambda l: np.where(L, l, l + 4)
    ax = np.abs(x)
    if cloth and y.max() > .7:  # 短裤：裤腿跟着大腿，裆部两边平分
        t, s = thighs(x, y)
        return mix((HIPS, 1 - t), (LTH, t * s), (RTH, t * (1 - s)))
    else:
        t = step(.98, .84, y)
    k, a = step(.565, .445, y), step(.125, .070, y)
    return mix((HIPS, 1 - t), (sel(LTH), t * (1 - k)), (sel(LSH), t * k * (1 - a)), (sel(LFT), t * k * a))


def bootw(p, cloth=0):
    x, y, z = p.T
    L = x > 0
    sel = lambda l: np.where(L, l, l + 4)
    s, t = step(.075, .125, y), step(.070, .115, z)
    return mix((sel(LSH), s), (sel(LFT), (1 - s) * (1 - t)), (sel(LTO), (1 - s) * t))


def headw(p, cloth=0):
    return mix(*spine(p[:, 1]))


def hairw(p, cloth=0):
    t = step(1.55, 1.40, p[:, 1]) * .6
    return mix((HEAD, 1 - t), (CHEST, t))


only = lambda b: lambda p, c=0: mix((b, np.ones(len(p))))


# ---- 收集与减面 ----
def sit(p):  # 把脖子压短、加粗一点：头整体下移 3 厘米（着色器里用 vRest 还原）
    p = np.array(p, F)
    k = 1 + .13 * np.exp(-((p[:, 1] - 1.522) / .030) ** 2) * (np.hypot(p[:, 0], p[:, 2]) < .10)
    p[:, 0] *= k
    p[:, 2] *= k
    p[:, 1] -= .030 * step(1.47, 1.56, p[:, 1])
    return p


class Kit:
    def __init__(self):
        self.parts = []

    def surf(self, f, lo, hi, h, n, k, wf, mirror=False, kf=None, cloth=0, w=.35, fix=True):
        v, q = mesh(f, lo, hi, h, lip=2.6, fix=fix)
        t = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
        N = normals(f, v, .0011)
        self.raw(v, t, N, n, k, wf, mirror, kf, cloth, w)

    def cloth(self, f, cut, lo, hi, h, n, k, wf, mirror=False, w=.35):
        """有开口的布：先按实心雕，再去掉开口处的盖子，边缘收到切口线上"""
        v, q = mesh(lambda x, y, z: smax(f(x, y, z), cut(x, y, z), .0012), lo, hi, h, lip=2.6)
        t = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
        d = f(*v.T)
        t = t[~(d[t] < -.0022).all(1)]
        u, i = np.unique(t, return_inverse=True)
        v, t = v[u], i.reshape(-1, 3)
        e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
        key = np.sort(e, 1)
        _, inv, c = np.unique(key, axis=0, return_inverse=True, return_counts=True)
        rim = np.unique(e[c[inv.reshape(-1)] == 1])
        r = v[rim]
        for _ in range(4):
            r = project(f, r, 2, .001, .01)
            r = project(cut, r, 2, .001, .01)
        v[rim] = r
        self.raw(v, t, normals(f, v, .0015), n, k, wf, mirror, None, 1, w)

    def raw(self, v, t, N, n, k, wf, mirror=False, kf=None, cloth=0, w=.35):
        # 统一朝向：面法线与曲面法线同向
        g = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
        bad = (g * N[t].mean(1)).sum(1) < 0
        t = t.copy()
        t[bad] = t[bad][:, ::-1]
        for s in (1, -1) if mirror else (1,):
            V = v * np.array([s, 1, 1], F)
            K = np.full(len(V), k) if kf is None else kf(v)
            B, W = wf(V, cloth)
            self.parts.append(dict(p=V.astype(F), n=(N * np.array([s, 1, 1], F)).astype(F), t=(t if s > 0 else t[:, ::-1]).astype('u4'), k=K, b=B, w=W, num=n, aw=w))

    def write(self, name, field, meta):
        tmp = tempfile.mkdtemp()
        jobs = []
        for i, q in enumerate(self.parts):
            q['p'].tofile(f'{tmp}/{i}.p')
            q['n'].tofile(f'{tmp}/{i}.n')
            q['t'].tofile(f'{tmp}/{i}.i')
            jobs.append(dict(name=str(i), out=q['num'], w=q['aw']))
        json.dump(jobs, open(tmp + '/jobs.json', 'w'))
        subprocess.run(['node', os.path.join(HERE, 'simplify.mjs'), tmp], check=True)
        P, N, K, B, W, I, Q, seg, base, off = [], [], [], [], [], [], [], [], 0, 0
        for l in range(3):
            c = 0
            for i, q in enumerate(self.parts):
                t = np.fromfile(f'{tmp}/{i}.o{l}', 'u4')
                if not len(t):
                    continue
                u, inv = np.unique(t, return_inverse=True)
                P.append(q['p'][u]), N.append(q['n'][u]), K.append(q['k'][u]), B.append(q['b'][u]), W.append(q['w'][u]), Q.append(q.get('r', q['p'])[u])
                I.append(inv.reshape(-1).astype('u4') + base)
                base += len(u)
                c += len(t)
            seg.append([off, c])
            off += c
        P, N, K, B, W, Q = map(np.concatenate, (P, N, K, B, W, Q))
        # 遮蔽：沿法线几步远处离整个身体有多近
        ao, d0 = np.zeros(len(P)), field(*Q.T)
        for h, g in ((.012, .9), (.03, .75), (.07, .6), (.13, .45)):
            e = Q + N * h
            ao += g * np.clip((h - (field(*e.T) - np.clip(d0, -.012, .012))) / h, 0, 1)
        ao = np.clip(1 - ao * .62, .12, 1)
        if name[0] == 'h':
            P = sit(P)
        lim = float(np.abs(P).max()) * 1.0001
        wq = np.round(W * 255).astype(int)
        wq[:, 0] += 255 - wq.sum(1)
        arr = {'pos': np.concatenate([np.round(P / lim * 32767), np.zeros((len(P), 1))], 1).astype('i2'),
               'nor': np.concatenate([np.round(N * 127), np.zeros((len(P), 1))], 1).astype('i1'),
               'mat': np.stack([K, np.round(ao * 255)], 1).astype('u1'), 'bone': B.astype('u1'), 'wt': wq.astype('u1'),
               'idx': np.concatenate(I).astype('u4' if base > 65535 else 'u2')}
        if name[0] == 'h':
            arr['rest'] = np.concatenate([np.round(Q / 2 * 32767), np.zeros((len(Q), 1))], 1).astype('i2')
        head, blob, o = {}, [], 0
        for k, a in arr.items():
            b = a.tobytes()
            b += b'\0' * (-len(b) % 4)
            head[k] = [a.dtype.str[1:], o, int(a.size), a.shape[1] if a.ndim > 1 else 1]
            blob.append(b)
            o += len(b)
        j = json.dumps({'meta': dict(meta, scale=lim / 32767, seg=seg), 'arr': head}).encode()
        j += b' ' * (-(len(j) + 4) % 4)
        os.makedirs(OUT, exist_ok=True)
        with open(os.path.join(OUT, name + '.bin'), 'wb') as f:
            f.write(struct.pack('<I', len(j)) + j + b''.join(blob))
        print(f'{name:8s} 顶点 {base:6d} 三角形 {[s[1] // 3 for s in seg]} {(o + len(j)) // 1024} KB', flush=True)


# ---- 身体与球衣 ----
def body(name, m=1, gk=0):
    b, M = Body(m), Kit()
    end = UP + FO - .012 if gk else .205
    hem = .835

    cw = curve([(.80, .214), (.90, .201), (1.0, .178), (1.10, .166), (1.2, .172), (1.31, .184), (1.38, .176), (1.425, .150), (1.46, .094), (1.495, .067), (1.54, .055)] if m else [(.80, .214), (.90, .200), (1.0, .172), (1.09, .152), (1.2, .154), (1.31, .167), (1.38, .160), (1.425, .133), (1.46, .090), (1.495, .061), (1.54, .049)])
    cd = curve([(.80, .160), (.90, .145), (1.0, .124), (1.12, .116), (1.25, .127), (1.34, .129), (1.41, .107), (1.46, .083), (1.495, .066), (1.54, .053)] if m else [(.80, .160), (.90, .145), (1.0, .120), (1.12, .106), (1.25, .114), (1.34, .113), (1.41, .094), (1.46, .072), (1.495, .058), (1.54, .048)])

    def shirt_at(x, y, z):
        ax, q = np.abs(x), 2.4
        w, d = cw(y), cd(y)
        t = (((ax / w) ** q + (np.abs(z - b.c(y)) / d) ** q + 1e-6) ** (1 / q) - 1) * np.minimum(w, d) * .95
        t = smin(t, ell(ax, y, z, (.074, 1.325, .072) if m else (.064, 1.285, .074), (.084, .062, .060) if m else (.066, .064, .060)), .05)
        t = smin(t, ell(ax, y, z, (.080, 1.335, -.078), (.075, .09, .054)), .05)
        t = smin(t, ell(ax, y, z, (.066, .91, -.066), (.088, .095, .086)), .06)
        u, v, wz = arm_uvw(x, y, z)
        if gk:
            sl = np.where(u < 0, np.sqrt(u * u + v * v + wz * wz) - .062, b.arm(x, y, z, .009))
        else:
            r = np.interp(u, [0, .06, .12, .21], np.array([.0615, .0660, .0640, .0575]) * (1 if m else .88)).astype(F)
            sl = np.sqrt((v + .003) ** 2 + (wz * .95) ** 2 + np.minimum(u, 0) ** 2) - r
        return smin(t, smax(sl, u - end - .01, .003), .014 + .062 * step(1.25, 1.36, y)), t, sl, u

    def shirt(x, y, z):
        ax = np.abs(x)
        d, t, sl, u = shirt_at(x, y, z)
        arm = step(-.004, .012, t - sl)
        an = np.arctan2(x, z)
        # 大褶：腋下斜着拉向胸口，腰间横着堆，衣摆竖着垂
        a1 = np.sin((ax * 40 + (y - 1.33) * 52) + 1.6 * np.sin(z * 24 + ax * 9 + x * 5)) * bump(y, 1.24, .13) * bump(ax, .150, .10)
        a2 = np.sin(y * 74 + 1.7 * np.sin(an * 2 + 1 + x * 4) + 1.2 * np.sin(an * 5 + y * 12)) * bump(y, 1.03, .10) * (.45 + .55 * np.sin(an * 3 + .7) ** 2)
        a3 = np.sin(an * 9 + 1.4 * np.sin(y * 16) + x * 7) * step(1.0, .86, y)
        d = d + (.0042 * a1 + .0036 * a2 + .0036 * a3) * (1 - arm)
        d = d + arm * (.0034 * np.sin(u * 62 + 1.5 * np.sin(np.arctan2(z, y - 1.3) * 2)) * bump(u, .10, .09) if not gk else .0040 * np.sin(u * 105 + 1.5 * np.sin(z * 60)) * bump(u, UP, .10) + .0022 * np.sin(u * 60 + z * 40))
        hemy = hem + .010 * np.cos(an * 2)
        return d - .0011 * step(hemy + .017, hemy + .015, y) - .0011 * step(end - .017, end - .015, u) * arm

    def shirt_cut(x, y, z):
        u, v, _ = arm_uvw(x, y, z)
        c = np.maximum(hem + .010 * np.cos(np.arctan2(x, z) * 2) - y, np.where((np.abs(x) > .17) & (v > -.13 + .02 * gk), u - end, -1))
        return np.maximum(c, (y - (1.488 if m else 1.484) + .34 * (z + .012)) * .947)

    def skirtless(x, y, z, off=0.0):
        ax = np.abs(x)
        pel = np.maximum(b.trunk(x, y, z, .009 + off) + .10 * step(.92, .78, y), .775 - y)
        cx = np.interp(y, [.60, .88], [.114, .090]).astype(F)
        r = np.interp(y, [.58, .66, .80, .90], [.101, .099, .092, .085]).astype(F) * (1 if m else .98) + off
        lg = np.maximum(np.sqrt((ax - cx) ** 2 + ((z + .002) * .92) ** 2) - r, y - .96)
        d = smin(pel, lg, .04)
        return np.where(y < .80, np.maximum(d, .0035 - ax), d)

    sh = .600

    def short(x, y, z):
        an = np.arctan2(z, np.abs(x) - .105)
        d = skirtless(x, y, z)
        rip = np.sin(an * 6 + 1.6 * np.sin(y * 20) + x * 9) * step(.82, .62, y)
        a = np.sin(y * 60 + 1.6 * np.sin(x * 22) + z * 18) * bump(y, .84, .10) * step(-.02, .06, np.abs(z))
        d = d + .016 * step(.80, .90, y)
        return d + .0050 * rip + .0036 * a - .0011 * step(sh + .017, sh + .015, y)

    def short_cut(x, y, z):
        return np.maximum(sh + .010 - .12 * (np.abs(x) - .1) - y, y - .905)
    hd_ = heads.hand(1 if m else .91)
    Lw = UP + FO

    def hand(x, y, z):
        u, v, w = arm_uvw(x, y, z)
        return hd_(.2505 + v, .955 - (u - Lw), w)

    def armskin(x, y, z):
        u, v, w = arm_uvw(x, y, z)
        a = np.maximum(b.arm(x, y, z) + .010 * step(Lw - .075, Lw + .010, u), np.maximum(u - Lw - .025, .10 - u))
        return smin(a, hand(x, y, z), .034)

    def legskin(x, y, z):
        return np.maximum(np.maximum(b.leg(x, y, z) + .007 * step(.63, .70, y), y - .72), .40 - y)

    def sock(x, y, z):
        an = np.arctan2(z, np.abs(x) - .1)
        d = b.leg(x, y, z) - .0032 - .0020 * bump(y, .447, .014) - .0060 * step(.0, .03, z) * bump(y, .27, .13)
        return np.maximum(d + .0016 * np.sin(y * 260 + an) * bump(y, .125, .05) + .0006 * np.sin(an * 34), .058 - y)
    XB, k = .1025, 1.0 if m else .92

    def T(x, y, z):
        return (np.abs(x) - XB) / k, y / k, (z - .004) / k

    def last(x, y, z):
        u = x - .007 * step(.0, .12, z)
        d = ell(u, y, z, (0, .052, -.062), (.0335, .050, .041))
        d = smin(d, cone(u, y, z, (0, .062, -.040), (0, .038, .072), .0355, .0335), .03)
        return smin(d, ell(u, y, z, (.003, .036, .105), (.0425, .0275, .064)), .03)

    def upper(x, y, z):
        x, y, z = T(x, y, z)
        d = smin(last(x, y, z), cone(x, y, z, (0, .055, -.034), (0, .112, -.030), .0395, .0385), .02)
        d = smax(d, y - (.112 - .020 * step(-.01, .03, z) + .010 * step(-.045, -.07, z)), .004)
        d = d - .0022 * bump(z, .035, .050) * step(.024, .014, np.abs(x)) * step(.05, .06, y)  # 鞋舌
        d = d + .0009 * np.sin((np.abs(x) * .6 + z) * 210) * bump(z, .095, .035) * step(.03, .045, y)  # 前脚的触球纹
        return smax(d, .017 - y, .003) * k

    def sole(x, y, z):
        x, y, z = T(x, y, z)
        return smax(smax(last(x, np.full_like(y, .036), z) - .0022, y - .0215 - .005 * step(-.03, -.07, z), .003), .0125 - y, .002) * k

    def studs(x, y, z):
        x, y, z = T(x, y, z)
        d = None
        for sx, sz in ((.026, .118), (-.022, .120), (.034, .078), (-.026, .080), (.004, .098), (.022, -.050), (-.020, -.050), (.018, -.084), (-.016, -.084)):
            q = np.sqrt((x - sx) ** 2 + (z - sz) ** 2) - (.0045 + .20 * np.maximum(y - .001, 0))
            d = q if d is None else np.minimum(d, q)
        return np.maximum(np.maximum(d, y - .015), .0005 - y) * k

    def laces(q=None):
        P, T_ = [], []
        base = 0
        for i in range(5):
            z = .076 - .066 * i / 4
            pts = np.array([(XB + s * .019, .13, z + (.004 if i % 2 else -.004) * s) for s in np.linspace(-1, 1, 7)], F)
            for _ in range(8):
                pts = project(upper, pts, 1, .001, .03)
            nn = normals(upper, pts, .002)
            tan = np.gradient(pts, axis=0)
            tan /= np.linalg.norm(tan, axis=1, keepdims=True)
            bn = np.cross(nn, tan)
            for a in range(5):
                an = 2 * np.pi * a / 5
                P.append((pts + nn * (.0008 + .0020 * np.cos(an)) + bn * .0026 * np.sin(an), nn * np.cos(an) + bn * np.sin(an)))
            for s in range(6):
                for a in range(5):
                    c = (a + 1) % 5
                    T_ += [(base + a * 7 + s, base + c * 7 + s, base + c * 7 + s + 1), (base + a * 7 + s, base + c * 7 + s + 1, base + a * 7 + s + 1)]
            base += 35
        return np.concatenate([p for p, _ in P]).astype(F), np.array(T_), np.concatenate([n for _, n in P]).astype(F)

    M.cloth(shirt, shirt_cut, (-.62, hem - .03, -.24), (.62, 1.53, .24), .0052, [7600 if not gk else 9000, 2300 if not gk else 2700, 420], SHIRT, armw)
    def collar(x, y, z):  # 罗纹领：有厚度的一圈，盖住领口裁边和胸口皮肤的接缝
        d, c = shirt_at(x, y, z)[0], (y - (1.488 if m else 1.484) + .34 * (z + .012)) * .947
        return smax(smax(d - .0024, -(d + .0075), .003), smax(c - .0030, -(c + .0155), .003), .0025)
    M.surf(collar, (-.13, 1.40, -.13), (.13, 1.53, .13), .0021, [3000, 800, 130], TRIM, armw)
    M.cloth(short, short_cut, (-.27, sh - .03, -.24), (.27, 1.03, .24), .0055, [3600, 1100, 220], SHORT, legw)
    if gk:
        def glove(x, y, z):
            u, v, w = arm_uvw(x, y, z)
            g = hand(x, y, z) - .0062
            cuff = np.maximum(np.sqrt(v ** 2 + (w * 1.05) ** 2) - .0375, np.abs(u - Lw + .012) - .034)
            return smin(g, cuff, .010) + .0012 * np.sin(u * 420) * step(Lw + .07, Lw + .08, u) * step(0, .004, -v)
        M.surf(glove, (.40, .74, -.09), (.72, 1.10, .11), .0034, [2600, 620, 90], GLOVE, armw, mirror=True)
    else:
        M.surf(armskin, (.20, .72, -.09), (.72, 1.36, .11), .0036, [3000, 720, 110], SKIN, armw, mirror=True, w=.3)
    M.surf(legskin, (.02, .38, -.12), (.20, .76, .12), .0048, [1300, 380, 70], SKIN, legw, mirror=True, w=.3)
    M.cloth(sock, lambda x, y, z: y - .460, (.03, .04, -.12), (.18, .48, .10), .0044, [1300, 380, 110], SOCK, legw, mirror=True, w=.3)
    M.surf(upper, (.03, 0, -.13), (.18, .14, .20), .0034, [1500, 380, 70], BOOT, bootw, mirror=True)
    M.surf(sole, (.03, 0, -.13), (.18, .05, .20), .0034, [520, 130, 24], SOLE, bootw, mirror=True)
    M.surf(studs, (.05, -.004, -.12), (.16, .024, .15), .0020, [560, 0, 0], STUD, bootw, mirror=True)
    v, t, n = laces()
    M.raw(v, t, n, [len(t), 0, 0], TRIM, bootw, mirror=True)

    def whole(x, y, z):
        d = np.minimum(shirt_at(x, y, z)[0], np.maximum(skirtless(x, y, z), sh - y))
        d = np.minimum(np.maximum(d, hem - .24 - y), b.leg(x, y, z))
        d = np.minimum(np.minimum(d, upper(x, y, z)), np.minimum(b.arm(x, y, z), hand(x, y, z)))
        return np.minimum(d, ell(x, y, z, (0, 1.66, 0), (.08, .12, .10)))
    M.write(name, whole, dict(joints=[[round(float(c), 5) for c in j] for j in JOINTS[:3] + sit(JOINTS[3:5]).tolist() + JOINTS[5:]], parent=PARENT))


# ---- 头 ----
HEADS = {
    'h0': dict(sex=1, jaw=1.03, nose=1.0, brow=1.1, lips=1.0, hair='crop'),
    'h1': dict(sex=1, jaw=.96, nose=.95, brow=1.0, lips=1.32, hair='curly'),
    'h2': dict(sex=1, jaw=1.06, nose=1.12, brow=1.05, lips=.95, hair='part', beard=1),
    'h3': dict(sex=1, jaw=1.0, nose=1.04, brow=1.1, lips=.92, hair='slick'),
    'h4': dict(sex=1, jaw=1.12, nose=1.1, brow=1.2, lips=1.22, hair='fade', beard=1),
    'h5': dict(sex=1, jaw=.99, nose=1.08, brow=1.0, lips=1.1, hair='fade'),
    'h6': dict(sex=0, jaw=.88, nose=.90, brow=.3, hair='tail'),
    'h7': dict(sex=0, jaw=.90, nose=.95, brow=.4, hair='bun'),
}


def fade(x, y, z):  # 两侧推短、顶上留一层
    t = step(1.690, 1.770, y)
    fd = smin(box(x, y, z, (0, 1.62, .115), (.070, .122, .085), .045), box(np.abs(x), y, z, (.085, 1.62, .012), (.030, .052, .026), .02), .02)
    o = .0012 + (.0013 + .014 * t) * step(.002, .034, fd + .03 * step(.02, -.03, z)) * step(1.575, 1.655, y)
    d = smin(ell(x, y, z, (0, 1.690, -.014), (.0775 + o, .092 + o, .0985 + o)), ell(x, y, z, (0, 1.628, -.036), (.056 + o * .5, .056, .045 + o * .4)), .035)
    q = box(x, y, z, (0, 1.62, .115), (.070, .122, .085), .045)
    e = box(np.abs(x), y, z, (.085, 1.62, .012), (.030, .052, .026), .02)
    d = smax(d, -smin(q, e, .02), .006)
    d = smax(d, 1.598 - y + np.maximum(z + .02, 0) * .7, .01)
    return d + .0010 * t * np.sin(x * 240 + 1.5 * np.sin(y * 70)) * np.sin(z * 230 + y * 90)


def smoothn(v, t):  # 顶点法线（按面积加权；重合的点合并计算）
    _, i = np.unique(np.round(v, 6), axis=0, return_inverse=True)
    i = i.reshape(-1)
    g = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]).astype(float)
    n = np.zeros((i.max() + 1, 3))
    for k in range(3):
        np.add.at(n, i[t[:, k]], g)
    n = n[i]
    return (n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)).astype(F)


def slit(v, t, Y=1.599, hw=.0246):
    """沿唇线把网格切开，上下唇各有自己的边，张嘴时露出后面的口腔"""
    v = v.copy()
    near = (np.abs(v[:, 1] - Y) < .0004) & (np.abs(v[:, 0]) < hw) & (v[:, 2] > .07)  # 离唇线太近的点先归到上唇或下唇
    v[near, 1] = Y + np.where(v[near, 1] >= Y, .00012, -.00012)
    a = v[t]
    hit = (np.abs(a[..., 0]) < hw).all(1) & (a[..., 2] > .07).all(1) & (a[..., 1].min(1) < Y) & (a[..., 1].max(1) > Y)
    V, T, n = [v], [t[~hit]], len(v)
    out = []
    for tri in t[hit]:
        for sg in (1, -1):  # 分别留下上半和下半
            P, I = v[tri], []
            for i in range(3):
                p, q, j = P[i], P[(i + 1) % 3], tri[i]
                if (p[1] - Y) * sg >= 0:
                    I.append(int(j))
                if (p[1] - Y) * (q[1] - Y) < 0:
                    c = p + (q - p) * (Y - p[1]) / (q[1] - p[1])
                    c[1] = Y + sg * .00012
                    out.append(c)
                    I.append(n + len(out) - 1)
            T += [np.array([[I[0], I[k], I[k + 1]]]) for k in range(1, len(I) - 1)]
    V = np.r_[v, np.array(out).reshape(-1, 3)]
    T = np.concatenate(T)
    _, u, inv = np.unique(np.round(V, 7), axis=0, return_index=True, return_inverse=True)
    return V[u], inv.reshape(-1)[T]


def head(name):
    """头按“标准坐标”雕（五官位置固定，着色器和贴图都认它），写文件时再换成这张脸的真实形状；标准坐标另存一份 rest"""
    s = dict(HEADS[name])
    b, M = Body(s['sex']), Kit()
    f = heads.blank(s)
    D = np.load(os.path.join(HERE, 'faces.npz'))
    X = heads.Face(D, name, f)

    def g(x, y, z):  # 连上领口里露出来的胸口
        c = smax(b.trunk(x, y, z, -.006), y - 1.475, .02)
        c = smin(c, cone(np.abs(x), y, z, (.012, 1.436, .040), (.085, 1.452, .016), .005, .005), .022)
        c = smax(c, np.sqrt(x * x + (z * .9) ** 2) - .092, .01)
        return smin(f(x, y, z), c, .03)

    def add(rest, t, n, k, wf, w=.35, aw=None, nrm=None):
        p = X.shape(rest)
        N = smoothn(p, t) if nrm is None else nrm
        i = len(M.parts)
        M.raw(p, t, N, n, k, wf, w=w)
        M.parts[i]['r'] = rest.astype(F)
        return p
    v, q = mesh(lambda x, y, z: smax(g(x, y, z), 1.385 - y, .004), (-.16, 1.37, -.13), (.16, 1.80, .12), .0013, lip=2.6)
    t = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    n0 = normals(g, v, .0011)
    c = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    t = np.where(((c * n0[t[:, 0]]).sum(1) < 0)[:, None], t[:, ::-1], t)
    rest, t = slit(X.push(v), t)
    add(rest, t, [11000, 4200, 260], SKIN, headw, w=.5)
    # 口腔：嘴唇后面一片内凹的面，牙和舌头由着色器画
    A, L = np.meshgrid(np.linspace(-1, 1, 13), np.linspace(1.616, 1.584, 9))
    e = np.c_[(A * .027).reshape(-1), L.reshape(-1), np.full(A.size, .09)]
    e = X.push(e)
    mid = X.push(np.array([[0, 1.599, .09]]))[0, 2]
    e = np.c_[(A * .0265).reshape(-1), L.reshape(-1), mid - .0135 - .021 * (A.reshape(-1) ** 2) - .15 * np.maximum(1.597 - L.reshape(-1), 0)]
    i = np.arange(8 * 13).reshape(8, 13)[:, :-1].reshape(-1)
    et = np.r_[np.c_[i, i + 13, i + 1], np.c_[i + 1, i + 13, i + 14]]
    add(e, et, [len(et), len(et), 0], MOUTH, only(HEAD))
    for sd, sg in (('L', 1), ('R', -1)):  # 耳朵：边缘埋进头侧
        e, et, ed = D['ear_p' + sd].astype(float), D['ear_t' + sd], D['ear_e' + sd]
        rim = ed < .22
        y, z = e[rim, 1].astype(F), e[rim, 2].astype(F)
        x = np.full(len(y), sg * .065, F)
        for _ in range(12):
            x = x - sg * np.clip(f(x, y, z), -.01, .01)
        e[:, 0] += np.median(x - e[rim, 0]) + sg * .0012
        e[:, 0] -= sg * .0085 * np.clip(1 - ed / .26, 0, 1)
        add(e, et, [len(et), 460, 60], SKIN, only(HEAD), w=.3)
        # 眼球露出来的那一片
        A, L = np.meshgrid(np.linspace(9.6, 30.0, 15), np.linspace(1, -1, 9))
        tt = np.clip((A - 10.5) / 18.6, 0, 1)
        L = 18.1 + .8 * tt + np.where(L > 0, L * (2.5 * np.sin(np.pi * tt) ** .7 + 1.1), L * (3.6 * np.sin(np.pi * tt) ** .8 + 1.1))
        e = X.eye(sg * A.reshape(-1), L.reshape(-1))
        i = np.arange(8 * 15).reshape(8, 15)[:, :-1].reshape(-1)
        et = np.r_[np.c_[i, i + 15, i + 1], np.c_[i + 1, i + 15, i + 16]]
        et = et if sg > 0 else et[:, ::-1]
        p = X.shape(e)
        o = X.eye(np.array([sg * 19.6]), np.array([18.45]))
        o = X.shape(o)[0] - np.array([0, 0, .0125])
        N = (p - o) / np.linalg.norm(p - o, axis=1, keepdims=True)
        r = np.c_[p[:, 0] - o[0] + sg * .0305, p[:, 1] - o[1] + 1.655, p[:, 2] - o[2] + .08]  # 眼珠按真实大小画
        i = len(M.parts)
        M.raw(p, et, N.astype(F), [len(et), 60, 0], EYE, only(HEAD))
        M.parts[i]['r'] = r.astype(F)
    h = heads.deep(fade if s['hair'] == 'fade' else heads.hair(s['hair'], s['sex']))
    hr = h
    h = lambda x, y, z: smax(hr(x, y, z), -ell(np.abs(x), y, z, (.082, 1.655, -.006), (.017, .031, .022)), .004)  # 给耳朵让开
    v, q = mesh(h, (-.15, 1.45 if s['hair'] == 'tail' else 1.50, -.20), (.15, 1.86, .15), .0030, lip=2.6)
    t = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    add(v, t, [5200, 1200, 330], HAIR, hairw, w=.4, nrm=normals(h, v, .0011))
    M.write(name, lambda x, y, z: np.minimum(np.minimum(g(x, y, z), h(x, y, z)), b.trunk(x, y, z, .010)), dict(sex=s['sex'], beard=s.get('beard', 0)))


JOBS = {'body': lambda: body('body'), 'bodyf': lambda: body('bodyf', 0), 'keeper': lambda: body('keeper', 1, 1), **{k: (lambda k=k: head(k)) for k in HEADS}}


def run(k):
    JOBS[k]()


if __name__ == '__main__':
    with ProcessPoolExecutor(min(6, os.cpu_count() or 4)) as ex:
        list(ex.map(run, sys.argv[1:] or list(JOBS)))
