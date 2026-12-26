"""摩托、水上摩托、水上飞机、降落伞。y=0 是地面（或静水面），车头朝 +Z。"""
import numpy as np

import cars
import kit
from cars import ALU, AMBER, BLACK, CHROME, GLASS, GLOSS, HEAD, INT, PAINT, PLATE, RED, SCREEN, SEAT, TAIL, TIRE, WHITE, DISC
from kit import Part, lathe, rbox, tube
from sdf import F, box, cone, ell, mesh, normals, smax, smin, step

NAMES = ['wasp', 'mule', 'skim', 'gull', 'screw', 'chute', 'wheel6']


def blob(P, f, lo, hi, h, n, col, cf=None):
    """隐函数外形 → 平滑网格；cf(中心, 法线) 可以分材质"""
    v, t = mesh(f, lo, hi, h)
    v, t = kit.decimate(v, t, n, False)
    p, N = v[t], normals(f, v, .003)[t]
    k = np.full(len(t), col)
    if cf:
        g = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        k = cf(p.mean(1), g / (np.linalg.norm(g, axis=1, keepdims=True) + 1e-9), k)
    P.add(p.reshape(-1, 3), N.reshape(-1, 3), np.repeat(k, 3))


def both(P, fn):
    q = Part()
    fn(q)
    P.merge(q.mirror())


def bike(sport, lod):
    P = Part()
    s, n = [8, 6, 4][lod], [22, 12, 7][lod]
    zf, zr, r = .72, -.72, .31
    D = [9000, 2000, 500][lod]
    h = .014 if lod < 2 else .035
    head = (0, .86, .40)
    # 前叉、车把
    top = (0, 1.0, .30) if not sport else (0, .93, .34)
    for x in (.095, -.095):
        tube(P, [(x, r, zf), (x, .62, .53 if sport else .5)], .028, ALU, s)
        tube(P, [(x, .6, .54 if sport else .51), (x, top[1], top[2])], .021, CHROME, s)
        rbox(P, .035, .1, .06, BLACK, (x * 1.02, r + .12, zf + .045), r=.008, seg=1)
    rbox(P, .25, .035, .07, BLACK, (0, top[1] - .02, top[2] + .01), r=.012, seg=1)
    for x in (1, -1):
        if sport:
            tube(P, [(x * .1, .92, .36), (x * .22, .93, .34), (x * .33, .9, .25)], .013, BLACK, s)
            tube(P, [(x * .22, .93, .34), (x * .345, .895, .235)], .019, BLACK, s)
        else:
            tube(P, [(x * .05, 1.0, .3), (x * .14, 1.1, .26), (x * .28, 1.14, .16), (x * .38, 1.1, .05)], .014, CHROME, s)
            tube(P, [(x * .29, 1.135, .15), (x * .4, 1.09, .03)], .02, BLACK, s)
        if lod < 2:
            tube(P, [(x * .24, .94 if sport else 1.13, .37 if sport else .2), (x * .34, .915 if sport else 1.11, .3 if sport else .1)], .006, CHROME, 5)
            m = (x * .3, 1.06 if sport else 1.27, .47 if sport else .24)
            tube(P, [(x * .18, .98 if sport else 1.12, .4 if sport else .22), m], .007, BLACK, 5)
            lathe(P, [(0, .02), (.045, .018), (.055, 0), (.045, -.02), (0, -.025)], BLACK, m, (0, np.pi, 0), n=14, axis='z')
            lathe(P, [(0, .001), (.046, 0)], CHROME, (m[0], m[1], m[2] - .021), (0, np.pi, 0), n=14, axis='z')
    # 发动机和车架
    rbox(P, .3, .26, .36, ALU, (0, .4, .02), r=.05, seg=[3, 2, 1][lod])
    for i, a in enumerate((.5, -.35) if not sport else (.35,)):
        for j in range([9, 5, 1][lod]):
            w = .2 if lod < 2 else .2
            y = .1 + j * (.026 if lod == 0 else .05)
            rbox(P, w, .012 if lod < 2 else .22, .17, ALU if sport else CHROME, (0, .42 + y * np.cos(a), .04 + (.08 if i == 0 else -.1) + y * np.sin(a)), (a, 0, 0), r=.003 if lod < 2 else .02, seg=1)
    both(P, lambda q: [tube(q, [(.12, .84, .3), (.14, .66, .02), (.13, .42, -.3)], .026, GLOSS, s), tube(q, [(.12, .8, .3), (.13, .42, .24), (.12, .28, 0), (.12, .32, -.3)], .019, GLOSS, s),
                       tube(q, [(.12, .42, -.28), (.13, r, zr)], [.034, .026], ALU if sport else CHROME, s), tube(q, [(.11, .72, -.42), (.12, r + .05, zr + .06)], .022, CHROME, s)])
    lathe(P, [(0, .06), (.08, .055), (.105, .03), (.11, 0)], CHROME if not sport else BLACK, (.15, .38, .02), (0, np.pi / 2, 0), n=n, axis='z')
    lathe(P, [(0, .06), (.08, .055), (.105, .03), (.11, 0)], CHROME if not sport else BLACK, (-.15, .38, .02), (0, -np.pi / 2, 0), n=n, axis='z')
    # 排气
    if sport:
        tube(P, [(-.08, .5, .22), (-.12, .28, .2), (-.12, .2, -.1), (-.15, .3, -.42), (-.17, .42, -.62)], .026, CHROME, s)
        tube(P, [(-.17, .4, -.55), (-.19, .5, -.86)], [.05, .055], ALU, n // 2 + 3)
    else:
        for y in (.34, .24):
            tube(P, [(-.12, .52, .16), (-.17, y + .05, .18), (-.18, y, -.05), (-.19, y + .01, -.45)], .024, CHROME, s)
            tube(P, [(-.19, y + .01, -.4), (-.2, y + .04, -1.0)], [.036, .048], CHROME, n // 2 + 3)
    if sport:
        def tank(x, y, z):  # 油箱
            return smax(ell(x, y, z, (0, .84, .02), (.165, .165, .30)), .7 - y, .05)

        def cowl(x, y, z):  # 头罩向两侧往下裹住发动机，下沿收成一条斜线
            ax = np.abs(x)
            d = ell(x, y, z, (0, .85, .46), (.185, .155, .27))
            r = np.sqrt(((y - .58) / .36) ** 2 + ((z - .20 + (y - .58) * .25) / .36) ** 2)
            w = .135 + .085 * np.sqrt(np.clip(1 - r * r, 0, 1))
            pan = smax(np.abs(ax - w) - .013, (r - 1) * .3, .012)
            cut = ell(x, y, z, (0, .40, .74), (1, .36, .30))  # 给前轮让位
            pan = smax(pan, -cut * .6, .02)
            low = (.27 - y) + (.05 - z) * .55  # 下沿
            pan = smax(pan, low * .8, .015)
            return smin(d, pan, .035)

        def tail(x, y, z):
            t = np.clip((-.45 - z) / .5, 0, 1)
            return smax(box(x, y, z, (0, .80 + .13 * t, -.66), (.095 - .055 * t, .035 - .012 * t, .24), .03), z + .4, .02)

        def f(x, y, z):
            return smin(smin(tank(x, y, z), cowl(x, y, z), .03), tail(x, y, z), .06)
        blob(P, f, (-.35, .2, -1.0), (.35, 1.1, .85), .011 if lod == 0 else h, D, PAINT)
        for sx in (1, -1):  # 细长的头灯、侧面条纹和散热口
            tube(P, [(sx * .035, .815, .722), (sx * .085, .83, .695), (sx * .135, .855, .62)], [.013, .017, .008], HEAD, max(5, s))
            if lod < 2:
                strip = cars.strip
                strip(P, cowl, [(z, .60 + .10 * (z + .1)) for z in np.linspace(-.02, .40, 14)], 'x', .5 * sx, 0, .03, WHITE, .002)
                for k in range(3):
                    strip(P, cowl, [(z, .50 - k * .045) for z in np.linspace(.12 + k * .02, .30, 6)], 'x', .5 * sx, 0, .018, BLACK, .002)
        rbox(P, .14, .025, .012, TAIL, (0, .925, -.905), (-.3, 0, 0), .005, 1)
        rbox(P, .2, .2, .3, BLACK, (0, .33, .1), r=.04, seg=2)
        # 风挡
        A = [(.15 * np.sin(a), .93 + .01 * np.cos(a), .43 + .16 * np.cos(a)) for a in np.linspace(-1.5, 1.5, [13, 7, 4][lod])]
        B = [(x * .8, 1.1, z - .15) for x, y, z in A]
        q = Part()
        for i in range(len(A) - 1):
            a, b, c, d = map(np.array, (A[i], A[i + 1], B[i + 1], B[i]))
            m = np.cross(b - a, d - a)
            m /= np.linalg.norm(m)
            q.add([a, b, c, a, c, d], [m] * 6, GLASS)
            q.add([a, c, b, a, d, c], [-m] * 6, GLASS)
        P.merge(q)
        rbox(P, .2, .05, .34, SEAT, (0, .81, -.32), r=.022, seg=[3, 2, 1][lod])
        rbox(P, .15, .04, .2, SEAT, (0, .885, -.66), (-.12, 0, 0), .018, [3, 2, 1][lod])
        rbox(P, .12, .07, .02, SCREEN, (0, .965, .36), (-.7, 0, 0), .006, 1)
    else:
        blob(P, lambda x, y, z: smax(ell(x, y, z, (0, .80, .1), (.155, .145, .31)), .7 - y, .05), (-.25, .6, -.3), (.25, 1.0, .5), h, D // 3, PAINT)
        both(P, lambda q: tube(q, [(.0, .945, .28), (.0, .945, -.1)], .008, CHROME, 5))
        blob(P, lambda x, y, z: smin(box(x, y, z, (0, .68, -.28), (.15, .03, .2), .04), box(x, y, z, (0, .76, -.62), (.1, .035, .16), .035), .09), (-.3, .5, -.95), (.3, .95, 0), h, D // 5, SEAT)
        lathe(P, [(0, .1), (.07, .098), (.085, .085), (.09, .04), (.06, -.04), (0, -.06)], CHROME, (0, .9, .42), n=n, axis='z')
        lathe(P, [(0, .112), (.05, .108), (.072, .098)], HEAD, (0, .9, .42), n=n, axis='z')
        both(P, lambda q: rbox(q, .13, .26, .42, INT, (.23, .52, -.66), r=.04, seg=[3, 2, 1][lod]))
        lathe(P, [(0, .02), (.05, .018), (.055, 0)], CHROME, (0, 1.03, .34), (-.9, np.pi, 0), n=n, axis='z')
    # 挡泥板
    for z0, w, a0, a1 in ((zf, .075, .5, 2.3), (zr, .1, .6 if sport else .35, 1.9 if sport else 3.0)):
        A = np.linspace(a0, a1, [12, 7, 4][lod])
        q, R = Part(), r + .045
        pr = [(-w, -.03), (-w * .8, .0), (0, .014), (w * .8, .0), (w, -.03)]
        g = np.array([[(x, r + (R + y) * np.sin(a), z0 + (R + y) * np.cos(a)) for x, y in pr] for a in A])
        for i in range(len(A) - 1):
            for j in range(4):
                a, b, c, d = g[i, j], g[i, j + 1], g[i + 1, j + 1], g[i + 1, j]
                m = np.cross(b - a, d - a)
                m /= np.linalg.norm(m)
                o = a - np.array([0, r, z0])
                m = m if np.dot(m, [0, o[1], o[2]]) > 0 else -m
                f0 = np.dot(np.cross(b - a, c - a), m) > 0
                q.add([a, b, c, a, c, d] if f0 else [a, c, b, a, d, c], [m] * 6, PAINT)
                q.add([a, c, b, a, d, c] if f0 else [a, b, c, a, c, d], [-m] * 6, BLACK)
        P.merge(q)
    both(P, lambda q: tube(q, [(.1, .34, -.22 if sport else .3), (.24, .34, -.24 if sport else .3)], .016, BLACK, s))
    rbox(P, .16, .1, .008, PLATE, (0, .6, -.93 if sport else -1.09), (.35, 0, 0), .003, 1)
    if not sport:
        rbox(P, .1, .05, .03, TAIL, (0, .72, -1.05), r=.012, seg=1)
    both(P, lambda q: rbox(q, .03, .03, .04, AMBER, (.13, .74 if sport else .7, -.84 if sport else -1.0), r=.01, seg=1))
    tube(P, [(.1, .28, -.12), (.2, .04, -.2)], .011, BLACK, 5)
    return P


def wheel(lod):
    """半径 1、宽 1（绘制时再缩放），两面一样"""
    P = Part()
    n = [40, 20, 11][lod]
    lathe(P, [(.8, .36), (.86, .46), (.93, .44), (.975, .3), (1, .0), (.975, -.3), (.93, -.44), (.86, -.46), (.8, -.36)], TIRE, n=n, axis='x')
    lathe(P, [(.81, .36), (.77, .34), (.74, .2), (.74, -.2), (.77, -.34), (.81, -.36)][::1], ALU, n=n, axis='x')
    lathe(P, [(.81, -.36), (.76, -.3), (.73, 0), (.76, .3), (.81, .36)], ALU, n=n, axis='x')
    lathe(P, [(0, .5), (.1, .5), (.13, .4), (.13, -.4), (.1, -.5), (0, -.5)], GLOSS, n=max(8, n // 3), axis='x')
    for i in range(5):
        a = i * np.pi * .4
        for d in (-.13, .13):
            tube(P, [(0, .1 * np.cos(a), .1 * np.sin(a)), (0, .77 * np.cos(a + d), .77 * np.sin(a + d))], [.05, .035], ALU, [7, 5, 4][lod])
    for x in (.52, -.52):
        lathe(P, [(.5, x + .03 * np.sign(x)), (.5, x)] if x > 0 else [(.5, x), (.5, x + .03 * np.sign(x))], DISC, n=n, axis='x')
        q = [(.28, x), (.5, x)]
        lathe(P, q if x < 0 else q[::-1], DISC, n=n, axis='x')
        lathe(P, (q if x > 0 else q[::-1]), DISC, n=n, axis='x')
    return P


def skim(lod):
    P = Part()
    s = [8, 6, 4][lod]

    def f(x, y, z):  # 尖船头、折角船底，上面一层低矮的甲板和车头
        ax = np.abs(x)
        t = np.clip((z + .1) / 1.72, 0, 1)
        w = .55 * (1 - t ** 2.4) + .012
        k = -.20 + .50 * t ** 2.6
        top = .30 + .10 * t
        side = w * (.70 + .30 * step(k, k + .30, y))
        d = np.maximum(ax - side, np.maximum(k + ax * .30 - y, y - top + ax * .12)) * .8
        d = smax(d, np.maximum(-1.38 - z, z - 1.62), .03)
        u = np.clip((z - .1) / 1.35, 0, 1)
        hood = np.maximum(ax - (.27 * (1 - u ** 2) + .05), np.maximum(y - (.74 - .40 * u ** 1.5), np.maximum(.2 - y, np.maximum(.02 - z, z - 1.46))))
        d = smin(d, smax(hood, -.0 - 1 * (y + 9), .001) * .8, .07)
        return smin(d, box(x, y, z, (0, .46, -.50), (.11, .17, .60), .07), .10)

    def cf(c, g, k):
        x, y, z = c.T
        k[(y > .22) & (g[:, 1] > .8) & (np.abs(x) > .2) & (z < .2)] = BLACK
        return k
    blob(P, f, (-.62, -.3, -1.5), (.62, .95, 1.7), .015 if lod < 2 else .045, [12000, 2600, 600][lod], PAINT, cf)
    if lod < 2:
        strip = cars.strip
        both(P, lambda q: [strip(q, f, [(z, .20 + .10 * np.clip((z + .1) / 1.72, 0, 1)) for z in np.linspace(-1.34, 1.52, 34)], 'x', 1.2, 0, .05, BLACK, .008),
                           strip(q, f, [(z, .06 + .16 * np.clip((z + .1) / 1.72, 0, 1) ** 2) for z in np.linspace(-1.3, 1.2, 28)], 'x', 1.2, 0, .035, WHITE, .003),
                           strip(q, f, [(z, .60 - .22 * np.clip((z - .1) / 1.35, 0, 1) ** 1.5) for z in np.linspace(.2, 1.1, 14)], 'x', 1.2, 0, .04, GLOSS, .003)])
    rbox(P, .3, .1, .62, SEAT, (0, .69, -.22), r=.045, seg=[3, 2, 1][lod])
    rbox(P, .27, .1, .42, SEAT, (0, .73, -.76), r=.045, seg=[3, 2, 1][lod])
    tube(P, [(0, .7, .45), (0, .95, .3)], .045, BLACK, s)
    tube(P, [(-.34, .98, .17), (-.15, 1.0, .28), (.15, 1.0, .28), (.34, .98, .17)], .016, BLACK, s)
    rbox(P, .2, .07, .14, BLACK, (0, 1.0, .29), (-.4, 0, 0), .025, [3, 2, 1][lod])
    rbox(P, .13, .008, .08, SCREEN, (0, 1.04, .27), (-.4, 0, 0), .002, 1)
    both(P, lambda q: [lathe(q, [(0, .02), (.05, .015), (.06, -.02)], HEAD, (.13, .535, 1.0), (-.95, .25, 0), n=12, axis='z'), rbox(q, .02, .09, .13, BLACK, (.33, .82, .62), (0, .3, 0), .01, 1)])
    lathe(P, [(0, 0), (.09, 0), (.1, -.06), (.08, -.1)], BLACK, (0, 0, -1.45), (0, np.pi, 0), n=14, axis='z')
    return P


def gull(lod):
    P = Part()
    s = [8, 6, 4][lod]
    cars.COARSE = 1 if lod == 0 else 3

    def f(x, y, z):
        d = cone(x, y, z, (0, 1.98, 1.2), (0, 2.12, -4.1), .66, .17)
        d = smin(d, ell(x, y, z, (0, 1.86, 1.7), (.62, .6, 1.35)), .35)
        d = smin(d, ell(x, y, z, (0, 2.35, .55), (.52, .5, 1.1)), .25)
        fin = np.maximum(np.maximum(np.abs(x) - .05, np.abs(z + 3.95 + (y - 2.4) * .45) - .52 + (y - 2.2) * .13), np.abs(y - 2.75) - .75)
        d = smin(d, fin, .07)
        st = np.maximum(np.maximum(np.abs(y - 2.2) - .035, np.abs(z + 4.05) - .36 + np.abs(x) * .06), np.abs(x) - 1.6)
        return smin(d, st, .05)
    import craft
    from kit import prism, rounded
    ws = rounded([(1.72, 2.36), (1.2, 2.78), (.92, 2.78), (.98, 2.34)], .06)
    w1 = rounded([(.86, 2.02), (.82, 2.68), (.12, 2.7), (.1, 2.06)], .08)
    w2 = rounded([(-.04, 2.1), (-.02, 2.66), (-.62, 2.5), (-.74, 2.2)], .1)

    def shell(x, y, z):
        d = f(x, y, z)
        return np.maximum(d, -smax(smax(d + .05, 1.45 - y, .03), np.maximum(-.95 - z, z - 1.75), .03)) if lod < 2 else d

    def kf(c, n):
        k = np.full(len(c), PAINT)
        k[(c[:, 1] < 1.72 + .04 * c[:, 2]) & (c[:, 2] < 2.9)] = WHITE
        k[(c[:, 2] > 1.75) & (c[:, 1] > 2.2) & (n[:, 1] > .3)] = GLOSS
        k[(c[:, 1] > 3.1) & (c[:, 2] < -3)] = WHITE
        if lod == 2:
            for g in (ws, w1, w2):
                k[cars.poly2(c[:, 2].astype(F), c[:, 1].astype(F), g) < 0] = GLASS
        return k
    cut = [prism(ws, 'x', -1, 1)] + [prism(g, 'x', *r) for g in (w1, w2) for r in ((.2, 1), (-1, -.2))] if lod < 2 else []
    craft.skin(P, f, shell, (-1.8, 1.1, -5.0), (1.8, 3.7, 3.2), .025 if lod < 2 else .06, [11000, 3000, 800][lod], cut, kf)
    # 机翼：真翼型，翼尖收一点、微微上反
    X = np.linspace(0, 1, [9, 5, 3][lod])
    A = np.linspace(0, 1, [12, 7, 4][lod])
    th = lambda t: .6 * (.2969 * np.sqrt(t) - .126 * t - .3516 * t ** 2 + .2843 * t ** 3 - .1036 * t ** 4) * 1.0
    prof = [(t, th(t) + .03 * np.sin(np.pi * t)) for t in A] + [(t, -th(t) * .55 + .03 * np.sin(np.pi * t)) for t in A[::-1][1:-1]]
    for sg in (1, -1):
        g = np.array([[(sg * u * 5.4, 2.86 + .16 * u + y * (1.62 - .3 * u ** 3), .98 - t * (1.62 - .3 * u ** 3) - .1 * u ** 3) for t, y in prof] for u in X])
        m = len(prof)
        N = np.zeros_like(g)
        for i in range(len(X)):
            for j in range(m):
                a = g[min(i + 1, len(X) - 1), j] - g[max(i - 1, 0), j]
                b = g[i, (j + 1) % m] - g[i, j - 1]
                c = np.cross(a, b) * sg
                N[i, j] = c / np.linalg.norm(c)
        if N[0, 2, 1] < 0:
            N = -N
        for i in range(len(X) - 1):
            for j in range(m):
                q = (j + 1) % m
                I = [(i, j), (i + 1, j), (i + 1, q), (i, j), (i + 1, q), (i, q)]
                T = [g[k] for k in I]
                if np.dot(np.cross(T[1] - T[0], T[2] - T[0]), N[i, j]) < 0:
                    I = [I[0], I[2], I[1], I[3], I[5], I[4]]
                mk = PAINT if X[i] < .82 else WHITE
                P.add([g[k] for k in I], [N[k] for k in I], mk)
        tip = g[-1]
        for j in range(1, m - 1):
            T = [tip[0], tip[j], tip[j + 1]]
            c = np.cross(T[1] - T[0], T[2] - T[0])
            P.add(T if c[0] * sg > 0 else T[::-1], [(sg, 0, 0)] * 3, WHITE)
        tube(P, [(sg * .5, 1.62, .55), (sg * 2.7, 2.88, .5)], .045, WHITE, s)
        tube(P, [(sg * .5, 1.62, -.1), (sg * 2.7, 2.9, 0)], .035, WHITE, s)
        rbox(P, .08, .05, .1, RED if sg > 0 else [k for k in (cars.BLUE,)][0], (sg * 5.42, 3.03, .3), r=.02, seg=1)
        # 浮筒

        def fl(x, y, z, sg=sg):
            ax = np.abs(x - sg * 1.18)
            t = step(1.2, 2.7, z)
            k = .0 + .42 * t ** 2 + .1 * step(-.6, -.62, z) + .26 * step(-.6, -2.7, z)
            return smax(np.maximum(ax - .36 * (1 - .75 * t ** 2) * (1 - .4 * step(-1, -2.8, z)), np.maximum(k + ax * .35 - y, y - .62 + ax * .15)), np.maximum(z - 2.7, -2.75 - z), .06) * .85
        blob(P, fl, (sg * 1.18 - .5, -.05, -2.9), (sg * 1.18 + .5, .75, 2.85), .022 if lod < 2 else .05, [2600, 800, 220][lod], WHITE, lambda c, n, k: np.where((c[:, 1] > .5) & (n[:, 1] > .7), GLOSS, k))
        for z in (1.2, -.7):
            tube(P, [(sg * 1.18, .58, z), (sg * .42, 1.5, z * .75)], .04, WHITE, s)
        tube(P, [(sg * 1.18, .58, 1.2), (sg * .42, 1.45, -.5)], .025, WHITE, s)
    for z in (1.2, -.7):
        tube(P, [(-1.18, .55, z), (1.18, .55, z)], .035, WHITE, s)
    lathe(P, [(0, .0), (.3, .0), (.42, -.12), (.46, -.4)], GLOSS, (0, 1.86, 3.0), n=[24, 12, 7][lod], axis='z')
    both(P, lambda q: tube(q, [(.3, 1.5, 2.5), (.34, 1.38, 2.3), (.35, 1.34, 2.0)], .05, CHROME, s))
    lathe(P, [(0, .03), (.09, .02), (.1, -.02)], HEAD, (0, 1.48, 2.78), n=12, axis='z')
    if lod < 2:
        for x in (.27, -.27):
            cars.seat(P, x, 1.5, .55, .42, .8)
            cars.seat(P, x, 1.5, -.35, .42, .8)
            tube(P, [(x, 1.75, 1.35), (x, 2.0, 1.2), (x, 2.05, 1.12)], .018, GLOSS, 6)
            tube(P, [(x - .1, 2.12, 1.12), (x - .1, 2.02, 1.12), (x + .1, 2.02, 1.12), (x + .1, 2.12, 1.12)], .014, GLOSS, 6)
        rbox(P, 1.0, .35, .25, INT, (0, 2.12, 1.52), (-.2, 0, 0), .06, 2)
        for x in (-.28, 0, .28):
            rbox(P, .2, .14, .01, SCREEN, (x, 2.16, 1.385), (-.2, 0, 0), .008, 1)
    return P


def screw(lod):  # 螺旋桨，绕 Z 转
    P = Part()
    lathe(P, [(0, .3), (.08, .24), (.14, .1), (.15, -.02), (.1, -.05)], WHITE, n=[20, 10, 6][lod], axis='z')
    for i in range(3):
        q = Part()
        for u, v in zip(np.linspace(.1, 1.0, 7 if lod == 0 else 3)[:-1], np.linspace(.1, 1.0, 7 if lod == 0 else 3)[1:]):
            def e(t):
                w, a = .1 * (1.1 - .55 * t ** 3) * (.5 + .5 * min(1, t * 4)), 1.0 - .65 * t
                c, s = np.cos(a), np.sin(a)
                return [np.array([w * c, t * 1.12, w * s]), np.array([-w * c, t * 1.12, -w * s])]
            (a, b), (c, d) = e(u), e(v)
            m = np.cross(b - a, c - a)
            m /= np.linalg.norm(m)
            k = AMBER if v > .95 else GLOSS
            q.add([a, b, d, a, d, c], [m] * 6, k)
            q.add([a, d, b, a, c, d], [-m] * 6, k)
        P.merge(q, kit.mat(rot=(0, 0, i * 2.094)))
    return P


def chute(lod):  # 冲压翼伞：原点在人的肩上
    P = Part()
    nu, nv = [(28, 9), (14, 5), (9, 4)][lod]
    U, V = np.linspace(-1, 1, nu * 1 + 1), np.linspace(0, 1, nv)

    def at(u, t, low):
        a = u * 1.0
        r = 6.2 + (0 if low else .42 * np.sin(np.pi * t ** .6) + .06 * np.abs(np.cos(u * nu / 4 * np.pi)))
        return np.array([np.sin(a) * r * .78, np.cos(a) * r - .2, .95 - t * 2.3])
    for low in (0, 1):
        for i in range(len(U) - 1):
            for j in range(nv - 1):
                a, b, c, d = at(U[i], V[j], low), at(U[i + 1], V[j], low), at(U[i + 1], V[j + 1], low), at(U[i], V[j + 1], low)
                m = np.cross(b - a, d - a)
                m /= np.linalg.norm(m) + 1e-9
                k = [PAINT, WHITE][(i * 7 // (len(U) - 1)) % 2]
                o = -1 if (m[1] < 0) != bool(low) else 1
                q = [a, b, c, a, c, d]
                P.add(q if np.dot(np.cross(b - a, c - a), m * o) > 0 else [a, c, b, a, d, c], [m * o] * 6, k)
    for u in np.linspace(-.95, .95, 7):
        for t in (.1, .75):
            tube(P, [at(u, t, 1), (.2 * np.sign(u + .01), .15, 0)], .009, BLACK, 3)
    return P


def bake(key):
    from bake import pack
    kit.reset()
    f = {'wasp': lambda i: bike(True, i), 'mule': lambda i: bike(False, i), 'skim': skim, 'gull': gull, 'screw': screw, 'chute': chute, 'wheel6': wheel}[key]
    pack([f(i) for i in range(3)], key, {'wheel': 6} if key in ('wasp', 'mule') else {}, 0.0 if key in ('wasp', 'mule', 'gull') else None, 40, .5)
