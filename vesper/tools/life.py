"""动物和海底：海鸥、鸽子、狗、猫、鹿、海豚、鱼、鳐鱼；珊瑚、海带、礁石、沉船、宝箱。头朝 +Z，动作由着色器做。"""
import numpy as np

import kit
from kit import Part, lathe, rbox, tube
from props import TAB, M, leaf
from ride import both
from sdf import F, box, cone, ell, mesh, normals, smax, smin, step

NAMES = ['gull', 'pigeon', 'dog', 'cat', 'deer', 'dolphin', 'fish', 'ray', 'coral', 'fan', 'kelp', 'reef', 'wreck', 'chest', 'umbrella', 'rod', 'line', 'bob', 'phone']


def blob(P, f, lo, hi, h, n, col, cf=None):
    """隐函数外形；花色按顶点分，交界处自然过渡"""
    v, t = mesh(f, lo, hi, h)
    v, t = kit.decimate(v, t, n, False)
    N = normals(f, v, .003)
    k = np.full(len(v), col)
    if cf:
        k = cf(v, N, k)
    P.add(v[t].reshape(-1, 3), N[t].reshape(-1, 3), k[t].reshape(-1))


def bird(lod, gull):
    P = Part()
    n = [3200, 700, 160][lod]
    h = .006 if lod < 2 else .012
    W, G, D, B, K = M([.86, .86, .84], 0, .7), M([.46, .49, .53] if gull else [.33, .36, .42], 0, .65), M([.05, .05, .06], 0, .6), M([.9, .55, .1] if gull else [.2, .2, .2], 0, .5), M([.16, .24, .24], .2, .45)
    s = 1 if gull else .8

    def f(x, y, z):
        d = ell(x, y, z, (0, 0, 0), (.062, .06, .155))
        d = smin(d, ell(x, y, z, (0, .045, .15), (.038, .038, .046)), .05)
        d = smin(d, np.maximum(ell(x, y, z, (0, .005, -.19), (.055 + .03 * np.clip(-z - .15, 0, .1) * 5, .012, .09)), -z - .27), .03)
        w = np.abs(x)
        c = .11 * (1 - (w / .60) ** 2.2 * .75)  # 翅膀：前缘略弯、尖端收细
        z0 = .05 - .10 * np.clip(w - .25, 0, 1) ** 1.0 + .05 * np.sin(np.clip(w / .3, 0, 1) * np.pi)
        wing = smax(np.maximum(np.abs(z - z0 + c * .45) - c * .55, w - .58), np.abs(y - .028) - .009, .008)
        return smin(d, wing, .018)

    def cf(c, g, k):
        x, y, z = c.T
        w = np.abs(x)
        if gull:
            k[(w > .06) & (g[:, 1] > .2) | (y > .035) & (z < .06) & (z > -.14)] = G
            k[w > .5] = D
        else:
            k[:] = G
            k[(z > .09)] = K
            k[(w > .07) & (np.abs(z + .02) < .018)] = D
            k[z < -.235] = D
        return k
    blob(P, f, (-.62, -.1, -.3), (.62, .12, .22), h, n, W, cf)
    lathe(P, [(0, .075), (.007, .05), (.013, .0)], B, (0, .04, .185), n=8 if lod < 2 else 4, axis='z')
    if lod < 2:
        both(P, lambda q: lathe(q, [(0, .004), (.006, .002), (.007, 0)], D, (.034, .055, .165), (0, np.pi / 2, 0), n=8, axis='z'))
    both(P, lambda q: [tube(q, [(.022, -.05, -.01), (.024, -.13, .0)], .0045, B, 4), rbox(q, .022, .005, .04, B, (.024, -.131, .012), r=0)])
    return P


def beast(lod, kind):
    P = Part()
    n = [9000, 1700, 350][lod]
    fur = M([1, 1, 1], 0, .92, 0, 21)  # 21 起：跟实例染色
    pale = M([.80, .74, .66], 0, .92)
    dark = M([.03, .025, .025], 0, .45)
    L = dict(dog=(.30, .52, .115, .50), cat=(.15, .30, .062, .30), deer=(.50, 1.0, .16, .98))[kind]  # 半长、背高、半宽、肩高
    hl, bh, w, sh = L
    leg = dict(dog=.034, cat=.018, deer=.030)[kind]
    hd = dict(dog=(0, .70, .47), cat=(0, .33, .235), deer=(0, 1.52, .82))[kind]
    hr = dict(dog=.098, cat=.062, deer=.095)[kind]
    sn = dict(dog=.10, cat=.006, deer=.15)[kind]

    def f(x, y, z):
        ax = np.abs(x)
        r = w * 1.12
        d = cone(x, y, z, (0, sh - r * .75, hl * .62), (0, sh - r * .55, -hl * .72), r, r * .86)
        d = smax(d, -ell(x, y, z, (0, sh - r * 2.35, -hl * .35), (w * 2, r * .75, hl * .5)), r * .5)  # 收腹
        d = smin(d, cone(x, y, z, (0, sh - r * .35, hl * .75), (0, hd[1] - hr * .25, hd[2] - hr * .35), r * .72, hr * .62), r * .5)
        d = smin(d, ell(x, y, z, hd, (hr * .82, hr * .84, hr * 1.02)), hr * .4)
        d = smin(d, cone(x, y, z, (0, hd[1] - hr * .2, hd[2] + hr * .5), (0, hd[1] - hr * .42, hd[2] + hr * .5 + sn), hr * .58, hr * (.36 if kind != 'cat' else .30)), hr * .35)
        if kind == 'dog':  # 垂耳
            d = smin(d, ell(ax, y, z, (hr * .86, hd[1] + hr * .12, hd[2] - hr * .15), (hr * .16, hr * .62, hr * .36)), hr * .12)
        else:
            e = (hr * .62, hd[1] + hr * 1.05, hd[2] - hr * .25)
            d = smin(d, np.maximum(cone(ax, y, z, (hr * .5, hd[1] + hr * .5, hd[2] - hr * .15), (hr * (.72 if kind == 'cat' else 1.35), hd[1] + hr * 1.35, hd[2] - hr * .4), hr * .3, hr * .05), 0 * x - 1), hr * .12)
        for z0, k in ((hl * .70, 1), (-hl * .78, -1)):  # 腿：大腿粗，膝、踝有折
            kn = (w * .72, sh * .46, z0 + (.0 if k > 0 else hl * .16))
            an = (w * .72, sh * .20, z0 + (.0 if k > 0 else -hl * .20))
            d = smin(d, cone(ax, y, z, (w * .62, sh - r * 1.0, z0 + (0 if k > 0 else hl * .06)), kn, leg * (2.1 if k > 0 else 2.7), leg * 1.25), r * .35)
            d = smin(d, cone(ax, y, z, kn, an, leg * 1.2, leg * .82), leg)
            d = smin(d, cone(ax, y, z, an, (w * .72, leg * .8, z0 + (.0 if k > 0 else -hl * .14)), leg * .82, leg * .8), leg * .6)
            d = smin(d, ell(ax, y, z, (w * .72, leg * .7, z0 + leg * .7 + (.0 if k > 0 else -hl * .14)), (leg * 1.05, leg * .72, leg * 1.7)), leg * .4)
        T = dict(dog=((0, sh - r * .3, -hl * .95), (0, sh + r * 1.1, -hl * 1.75), .026, .012), cat=((0, sh - r * .3, -hl * .95), (0, sh + r * 2.4, -hl * 1.9), .013, .010), deer=((0, sh - r * .3, -hl * 1.0), (0, sh - r * .75, -hl * 1.26), .05, .025))[kind]
        return smin(d, cone(x, y, z, *T), r * .3)

    def cf(c, g, k):
        x, y, z = c.T
        k[(y < sh - w * 1.7) & (np.abs(x) < w * .7) & (np.abs(z) < hl * .6)] = pale
        if kind == 'deer':
            k[(z < -hl * 1.0) & (y < sh - w * .3)] = pale
            k[(y < .07)] = dark
        else:
            k[(y < sh * .12)] = pale
            k[(z > hl * .8) & (y < hd[1] - hr * .35)] = pale
        return k
    H = hd[1] + hr * 2
    blob(P, f, (-w * 2.6, -.02, -hl * 2.3), (w * 2.6, H, hd[2] + hr + sn + .05), H / [110, 60, 30][lod], n, fur, cf)
    nz = hd[2] + hr * .5 + sn + hr * .22
    rbox(P, hr * .34, hr * .24, hr * .2, dark, (0, hd[1] - hr * .30, nz), r=hr * .08, seg=2 if lod == 0 else 1)
    if lod < 2:
        both(P, lambda q: lathe(q, [(0, hr * .13), (hr * .12, hr * .08), (hr * .16, -hr * .03)], dark, (hr * .50, hd[1] + hr * .20, hd[2] + hr * .74), (0, .5, 0), n=8, axis='z'))
    if kind == 'dog':
        lathe(P, [(hr * .80, -.012), (hr * .86, 0), (hr * .80, .012)], M([.7, .08, .06], 0, .5), (0, hd[1] - hr * 1.05, hd[2] - hr * .95), (-.75, 0, 0), n=14 if lod < 2 else 6)
    if kind == 'deer':
        a = M([.42, .33, .22], 0, .8)
        both(P, lambda q: [tube(q, [(.035, 1.58, .78), (.10, 1.74, .68), (.20, 1.92, .72), (.20, 2.06, .84)], [.016, .013, .010, .004], a, 5), tube(q, [(.10, 1.74, .68), (.09, 1.84, .82)], [.011, .004], a, 4), tube(q, [(.19, 1.90, .71), (.26, 2.02, .62)], [.010, .004], a, 4)])
    return P


def dolphin(lod):
    P = Part()
    g, w = M([.20, .26, .32], 0, .22), M([.72, .75, .76], 0, .25)

    def f(x, y, z):
        d = cone(x, y, z, (0, 0, .35), (0, .02, -1.05), .23, .05)
        d = smin(d, ell(x, y, z, (0, 0, .4), (.22, .235, .55)), .12)
        d = smin(d, cone(x, y, z, (0, -.05, .85), (0, -.06, 1.12), .06, .035), .09)
        t = np.clip((y - .15) / .3, 0, 1)
        d = smin(d, np.maximum(np.maximum(np.abs(x) - .018 * (1.3 - t), np.abs(z + .1 + t * .22) - .17 * (1 - t) - .01), np.abs(y - .28) - .17), .04)
        ax = np.abs(x)
        u = np.clip((ax - .15) / .32, 0, 1)
        d = smin(d, np.maximum(np.maximum(np.abs(y + .12 + u * .14) - .016, np.abs(z - .33 + u * .25) - .10 * (1 - u * .8)), np.abs(ax - .3) - .17), .04)
        v = np.clip(ax / .3, 0, 1)
        return smin(d, np.maximum(np.maximum(np.abs(y - .02) - .016, np.abs(z + 1.12 + v * .14) - .10 * (1 - v * .75)), ax - .31), .035)
    blob(P, f, (-.5, -.4, -1.4), (.5, .5, 1.25), .02 if lod < 2 else .04, [4500, 1100, 260][lod], g, lambda c, n, k: np.where((c[:, 1] < -.06) & (n[:, 1] < -.1) & (c[:, 2] > -.6), w, k))
    return P


def fish(lod):
    P = Part()
    a, b, e = M([1, 1, 1], .25, .3, 0, 21), M([.9, .88, .8], .2, .35), M([.02, .02, .02], 0, .2)

    def f(x, y, z):
        d = ell(x, y, z, (0, 0, .02), (.028, .065, .13))
        d = smin(d, np.maximum(np.maximum(np.abs(x) - .004, np.abs(z + .15) - .05), np.abs(y) - .018 - np.clip(-z - .11, 0, 1) * .75), .012)
        return smin(d, np.maximum(np.maximum(np.abs(x) - .004, np.abs(z + .01) - .075), np.abs(np.abs(y) - .07 + np.clip(-z, -.05, .1) * .1) - .02), .01)
    blob(P, f, (-.05, -.12, -.22), (.05, .12, .17), .006, [900, 260, 80][lod], a, lambda c, n, k: np.where((np.abs(c[:, 2] - .055) < .012) | (np.abs(c[:, 2] + .02) < .012), b, k))
    if lod < 2:
        both(P, lambda q: lathe(q, [(0, .003), (.008, .002), (.009, 0)], e, (.018, .014, .105), (0, 1.2, 0), n=7, axis='z'))
    return P


def ray(lod):
    P = Part()
    a, b = M([.16, .15, .14], 0, .6), M([.75, .73, .7], 0, .6)

    def f(x, y, z):
        ax = np.abs(x)
        t = .10 * np.clip(1 - ax / .85, 0, 1) ** 1.4 + .008
        d = np.maximum(np.abs(y) - t, (ax + np.abs(z - .1 + ax * .25) * 1.35 - .85) * .6)
        return smin(d, cone(x, y, z, (0, 0, -.4), (0, .02, -1.5), .03, .006), .05)
    blob(P, f, (-.95, -.2, -1.6), (.95, .2, .85), .02 if lod < 2 else .04, [2600, 700, 200][lod], a, lambda c, n, k: np.where(n[:, 1] < -.3, b, k))
    return P


def coral(lod):  # 鹿角珊瑚
    P = Part()
    r = np.random.default_rng(4)
    c, t = M([1, 1, 1], 0, .8, 0, 21), M([.95, .9, .8], 0, .8)
    s = [6, 4, 3][lod]

    def grow(p, d, l, w, k):
        q = p + d * l
        tube(P, [p, (p + q) / 2 + r.normal(0, .02, 3), q], [w, w * .85, w * .7], c if k else t, s)
        if k:
            for _ in range(3 if k > 1 else 2):
                e = d + r.normal(0, .55, 3)
                e[1] = abs(e[1]) * .8 + .25
                grow(q, e / np.linalg.norm(e), l * .72, w * .7, k - 1)
    for i in range([5, 4, 3][lod]):
        a = i * 1.256
        d = np.array([np.sin(a) * .7, .8, np.cos(a) * .7])
        grow(np.array([np.sin(a) * .06, -.05, np.cos(a) * .06]), d / np.linalg.norm(d), .3, .045, [3, 2, 1][lod])
    return P


def fan(lod):  # 桌面珊瑚和脑珊瑚
    P = Part()
    c, b = M([1, 1, 1], 0, .85, 0, 21), M([.55, .5, .36], 0, .9)

    def f(x, y, z):
        d = 9 * np.ones_like(x)
        for (cx, cy, cz), r in (((0, .5, 0), .55), ((.32, .32, .35), .38), ((-.38, .24, .2), .34)):
            q = np.hypot(x - cx, z - cz)
            d = smin(d, smax(q - r * (1 + .08 * np.sin(np.arctan2(z - cz, x - cx) * 7)), np.abs(y - cy - q * q * .16) - .035, .03), .03)
            d = smin(d, cone(x, y, z, (cx * .6, -.05, cz * .6), (cx, cy, cz), .09, .07), .06)
        return d

    def g(x, y, z):
        q = ell(x, y, z, (.45, .08, -.42), (.36, .30, .34))
        return q + .012 * np.sin(x * 46 + np.sin(z * 30) * 1.8) * np.cos(z * 40 + np.sin(x * 22) * 2)
    blob(P, f, (-.9, -.1, -.75), (.9, .75, .9), .028 if lod < 2 else .06, [4200, 900, 220][lod], c)
    blob(P, g, (.0, -.1, -.85), (.9, .45, 0), .016 if lod == 0 else .04, [5200, 700, 120][lod], b)
    return P


def kelp(lod):
    P = Part()
    r = np.random.default_rng(3)
    a = M([.17, .24, .05], 0, .6)
    for i in range([6, 5, 3][lod]):
        an, h = i * 1.1 + r.uniform(0, .5), r.uniform(2.4, 4.2)
        bx, bz = np.sin(an) * r.uniform(.05, .3), np.cos(an) * r.uniform(.05, .3)
        n = [9, 5, 3][lod]
        pts = [(bx + .12 * np.sin(j * .9 + i), j / n * h, bz + .12 * np.cos(j * .8 + i)) for j in range(n + 1)]
        tube(P, pts, .014, a, 3)
        for j in range(1, n + 1):
            for sd in (0, np.pi) if lod < 2 else (0,):
                t = j * 1.3 + i + sd
                leaf(P, pts[j], (np.sin(t) * .8, .5, np.cos(t) * .8), (0, 1, 0), .55 if lod < 2 else .9, .06 if lod < 2 else .14, a)
    return P


def reef(lod):
    P = Part()
    s, m = M([.30, .29, .26], 0, .95), M([.16, .22, .10], 0, .95)

    def f(x, y, z):
        d = 9 * np.ones_like(x)
        for c, r in (((0, .3, 0), (1.3, .9, 1.0)), ((1.1, .1, .5), (.8, .6, .7)), ((-1.0, .2, -.4), (.9, .75, .8)), ((.2, .9, -.3), (.6, .5, .6))):
            d = smin(d, ell(x, y, z, c, r), .25)
        return d + .07 * np.sin(x * 5.3 + z * 2) * np.sin(y * 6.1) * np.cos(z * 4.7) + .025 * np.sin(x * 15) * np.sin(y * 13 + 1) * np.sin(z * 17)
    blob(P, f, (-2.1, -.4, -1.5), (2.1, 1.6, 1.6), .05 if lod < 2 else .1, [4200, 900, 220][lod], s, lambda c, n, k: np.where((n[:, 1] > .55), m, k))
    return P


def wreck(lod):
    """断成两截的旧货船，长 34 米，中间裂口宽 6 米"""
    P = Part()
    rust, deck, dk, gr = M([.20, .10, .055], .3, .9), M([.17, .15, .11], 0, .95), M([.05, .05, .05], .3, .8), M([.13, .19, .09], 0, .95)

    def f(x, y, z):
        ax = np.abs(x)
        t = np.clip((z - 5) / 12, 0, 1)
        w = 3.4 * (1 - t ** 2.2) * (1 - .25 * np.clip((-z - 12) / 6, 0, 1) ** 2) + .05
        dkh = 4.0 + 1.3 * t ** 2
        d = np.maximum(ax - w * (.55 + .45 * step(0, 2.0, y)), np.maximum(-.3 + t * 1.5 - y, y - dkh)) * .8
        d = np.maximum(d, np.maximum(z - 17.2, -17 - z))
        inn = np.maximum(ax - w * .92 + .12, np.maximum(.35 + t * 1.5 - y, np.maximum(z - 15.5, -15.8 - z)))
        hatch = np.maximum(np.maximum(ax - 1.7, np.abs(np.abs(z) - 8.2) - 3.0), 3 - y)
        d = np.maximum(d, -np.maximum(inn, y - dkh + .18))
        d = np.maximum(d, -hatch)
        jag = 2.6 + .5 * np.sin(y * 3.1) + .35 * np.sin(x * 4.3 + y * 2) + .2 * np.sin(x * 11)
        d = np.maximum(d, jag - np.abs(z - .3))
        for c, r in (((3.2, 1.6, 9), 1.1), ((-3.2, 2.0, -7), 1.4), ((3.3, 2.4, -12), .7)):
            d = np.maximum(d, r + .2 * np.sin(y * 7 + z * 5) - np.sqrt((x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2))
        house = np.maximum(np.maximum(ax - 2.4, np.abs(z + 13.2) - 2.2), np.abs(y - 6.2) - 2.3)
        hin = np.maximum(np.maximum(ax - 2.2, np.abs(z + 13.2) - 2.0), np.abs(y - 6.2) - 2.1)
        win = np.maximum(np.abs(y - 7.2) - .42, np.maximum(np.abs((x + 5) % 1.2 - .6) - .42, -hin))
        wn2 = np.maximum(np.abs(y - 7.2) - .42, np.abs((z + 20) % 1.2 - .6) - .42)
        door = np.maximum(np.maximum(np.abs(x) - .6, np.abs(y - 5) - 1.0), -11.8 - z)
        house = np.maximum(np.maximum(house, -hin), -np.minimum(np.minimum(win, wn2), door))
        return np.minimum(d, house)

    def cf(c, n, k):
        k[(n[:, 1] > .75)] = deck
        q = np.sin(c[:, 0] * 1.7 + c[:, 2] * .9) + np.sin(c[:, 1] * 2.3 - c[:, 2] * 1.3)
        k[q > 1.1] = gr
        k[q < -1.45] = dk
        return k
    blob(P, f, (-3.8, -.6, -17.4), (3.8, 8.8, 17.6), [.11, .16, .3][lod], [42000, 11000, 2500][lod], rust, cf)
    s = [8, 5, 4][lod]
    tube(P, [(0, 4.2, 9), (.6, 11.5, 8.2)], [.16, .1], dk, s)
    tube(P, [(.3, 8, 8.5), (2.6, 9.5, 5)], [.09, .06], dk, s)
    lathe(P, [(.62, 0), (.62, 2.4), (.7, 2.4), (.7, 0)][::-1], rust, (0, 8.4, -13.8), (-.12, 0, .1), n=[18, 10, 6][lod])
    if lod < 2:
        for x in (1, -1):
            for z in np.r_[np.linspace(-16, -4, 9), np.linspace(4, 9, 5)]:
                tube(P, [(x * 3.2, 4, z), (x * 3.2, 4.9, z)], .03, dk, 4)
            tube(P, [(x * 3.2, 4.9, -16), (x * 3.2, 4.9, -4)], .03, dk, 4)
    return P


def chest(lod):
    P = Part()
    w, m, g = M([.16, .085, .04], 0, .75), M([.45, .33, .12], .9, .4), M([1, .72, .2], .9, .25, .35, 8)
    sg = [3, 1, 1][lod]
    rbox(P, .86, .40, .52, w, (0, .2, 0), r=.02, seg=sg)
    a = np.linspace(0, np.pi, [12, 7, 4][lod])
    q = Part()
    pr = [(.27 * np.cos(t), .24 * np.sin(t)) for t in a]
    for (z0, y0), (z1, y1) in zip(pr, pr[1:]):
        n = np.array([0, (y0 + y1), (z0 + z1)])
        n = n / np.linalg.norm(n)
        q.add([(-.43, y0, z0), (.43, y0, z0), (.43, y1, z1), (-.43, y0, z0), (.43, y1, z1), (-.43, y1, z1)], [n] * 6, w)
    for x in (-.43, .43):
        for (z0, y0), (z1, y1) in zip(pr, pr[1:]):
            T = [(x, 0, 0), (x, y0, z0), (x, y1, z1)]
            q.add(T if x < 0 else T[::-1], [(np.sign(x), 0, 0)] * 3, w)
    P.merge(q, kit.mat((0, .44, -.24), (-.75, 0, 0)) if False else kit.mat((0, .46, 0), (-.0, 0, 0)))
    for x in (-.3, .3):
        rbox(P, .06, .42, .55, m, (x, .2, 0), r=.008, seg=1)
        tube(P, [(x, .46 + .255 * np.sin(t), .285 * np.cos(t)) for t in a], .022, m, 5)
    rbox(P, .14, .16, .04, m, (0, .42, .28), r=.01, seg=1)
    r = np.random.default_rng(1)
    for i in range([16, 8, 3][lod]):
        t, d = r.uniform(0, 6.28), r.uniform(.5, .85)
        lathe(P, [(0, .012), (.045, .012), (.05, 0)], g, (np.sin(t) * d, .012, np.cos(t) * d * .8), (r.uniform(-.3, .3), 0, r.uniform(-.3, .3)), n=8 if lod == 0 else 5)
    return P



def umbrella(lod):  # 原点在握把上
    P = Part()
    c, d, g = M([1, 1, 1], 0, .6, 0, 21), M([.05, .05, .055], .5, .4), M([.2, .1, .05], 0, .5)
    n, m = 8, [6, 3, 2][lod]
    for i in range(n):
        for j in range(m):
            def at(a, t, sag):
                r = .56 * np.sin(t * 1.25) / np.sin(1.25)
                return np.array([np.sin(a) * r, .98 - .27 * t ** 2.2 - sag * .035 * t, np.cos(a) * r])
            for h in range(2):  # 每片伞布中间微微下垂
                a0, a1 = (i + h * .5) * np.pi / 4, (i + h * .5 + .5) * np.pi / 4
                s0, s1 = (0, 1) if h == 0 else (1, 0)
                q = [at(a0, j / m, s0), at(a1, j / m, s1), at(a1, (j + 1) / m, s1), at(a0, (j + 1) / m, s0)]
                N = np.cross(q[2] - q[0], q[3] - q[1])
                N /= np.linalg.norm(N) + 1e-9
                N = N if N[1] > 0 else -N
                w = np.dot(np.cross(q[1] - q[0], q[2] - q[0]) + np.cross(q[2] - q[0], q[3] - q[0]), N) > 0
                T = [q[0], q[1], q[2], q[0], q[2], q[3]]
                B = [q[0], q[2], q[1], q[0], q[3], q[2]]
                P.add(T if w else B, [N] * 6, c)
                P.add(B if w else T, [-N] * 6, c)
    tube(P, [(0, 0, 0), (0, 1.06, 0)], .008, d, 5)
    tube(P, [(0, .03, 0), (0, -.12, 0), (0, -.15, .025), (0, -.13, .05)], .013, g, 6)
    if lod == 0:
        for i in range(n):
            a = i * np.pi / 4
            tube(P, [(0, .68, 0), (np.sin(a) * .3, .86, np.cos(a) * .3)], .003, d, 3)
    return P


def rod(lod):  # 沿 +Z 伸出去
    P = Part()
    d, c, h = M([.03, .04, .05], .1, .35), M([.6, .6, .62], .9, .3), M([.25, .13, .06], 0, .8)
    tube(P, [(0, 0, -.25), (0, 0, .15)], .016, h, 7)
    tube(P, [(0, 0, .15), (0, .01, 1.2), (0, -.03, 2.3)], [.009, .006, .002], d, 5)
    lathe(P, [(0, .03), (.035, .03), (.035, -.03), (0, -.03)], c, (0, -.05, .1), n=10, axis='x')
    return P


def line(lod):
    P = Part()
    tube(P, [(0, 0, 0), (0, 0, 1)], .003, M([.8, .85, .9], 0, .4), 3)
    return P


def bob(lod):
    P = Part()
    r, w = M([.8, .06, .04], 0, .3), M([.9, .9, .88], 0, .3)
    lathe(P, [(0, .09), (.012, .085), (.014, .05), (.04, .035), (.05, 0)], r, n=12)
    lathe(P, [(.05, 0), (.04, -.035), (0, -.05)], w, n=12)
    return P


def phone(lod):  # 屏幕朝 -Z，对着拿它的人
    P = Part()
    rbox(P, .074, .152, .009, M([1, 1, 1], .3, .35, 0, 21), r=.004)
    rbox(P, .066, .142, .001, M([.55, .72, .9], 0, .2, .9), (0, 0, -.0046), r=0)
    return P


FN = dict(phone=phone, umbrella=umbrella, rod=rod, line=line, bob=bob, gull=lambda i: bird(i, True), pigeon=lambda i: bird(i, False), dog=lambda i: beast(i, 'dog'), cat=lambda i: beast(i, 'cat'), deer=lambda i: beast(i, 'deer'), dolphin=dolphin, fish=fish, ray=ray, coral=coral, fan=fan, kelp=kelp, reef=reef, wreck=wreck, chest=chest)


def bake(key):
    from bake import pack
    kit.reset()
    TAB.clear()
    parts = [FN[key](i) for i in range(3)]
    pack(parts, 'a_' + key, {'tab': TAB}, 0.0 if key in ('wreck', 'reef', 'chest', 'fan') else None, 32, 1.2 if key == 'wreck' else .4)
