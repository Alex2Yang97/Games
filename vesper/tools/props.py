"""街道设施：路灯、红绿灯、消防栓、长椅……尺寸和朝向与 js/sim/world.js 的摆放一致（正面朝 -Z）。"""
import numpy as np
import kit
from kit import Part, rbox, lathe, tube, prism, rounded

F = np.float32
TAB = []


def M(c, metal=0.0, rough=.7, glow=0.0, id=0):
    """登记一种材质，返回编号。1 和 16 号在打包时代表玻璃，这里跳过"""
    k = [*[round(float(x), 4) for x in c], metal, rough, glow, id]
    if k in TAB:
        return TAB.index(k)
    while len(TAB) in (1, 16):
        TAB.append([0, 0, 0, 0, 1, 0, 0])
    TAB.append(k)
    return len(TAB) - 1


IRON = ([.06, .068, .072], .65, .5)
STEEL = ([.42, .43, .44], .8, .35)
DARK = ([.018, .018, .02], .1, .7)


def ringpts(n, r, y=0.0, a0=0.0):
    return [(r * np.cos(a0 + i / n * 2 * np.pi), y, r * np.sin(a0 + i / n * 2 * np.pi)) for i in range(n)]


def bolt(p, at, r=.014, k=None, axis='y', h=.014):
    lathe(p, [(0, h), (r * .8, h), (r, h * .7), (r, 0)], k, at, n=6, axis=axis)


def leaf(p, c, d, up, l, w, k):
    """一片菱形叶子，正反两面"""
    c, d, up = np.asarray(c, F), np.asarray(d, F), np.asarray(up, F)
    s = np.cross(d, up)
    s /= np.linalg.norm(s) + 1e-9
    n = np.cross(s, d)
    a, b, e, f = c, c + d * l * .5 + s * w, c + d * l - n * l * .15, c + d * l * .5 - s * w
    m = n * .5 + np.array([0, .6, 0], F)
    p.add([a, b, e, a, e, f], [m] * 6, k)
    p.add([a, e, b, a, f, e], [m] * 6, k)


def lamp(l):
    p, g = Part(), M([.115, .13, .135], .6, .45)
    n = [18, 10, 6][l]
    if l == 0:
        rbox(p, .46, .035, .46, M(*STEEL), (0, .02, 0), r=.01)
        for x in (1, -1):
            for z in (1, -1):
                bolt(p, (x * .18, .037, z * .18), .022, M(*STEEL), h=.03)
    lathe(p, [(.205, 0), (.205, .05), (.17, .09), (.165, .46), (.15, .52), (.135, .55), (.135, .6), (.1, .66), (.088, .9), (.083, 2.5), (.076, 4.6), (.062, 6.86), (0, 6.9)][:: 1][::-1], g, n=n)
    if l == 0:
        for y in (1.0, 6.5):
            lathe(p, [(.07, y + .06), (.1, y + .05), (.1, y - .02), (.07, y - .03)], g, n=n)
        rbox(p, .12, .26, .02, g, (0, .29, -.168), r=.006)
        bolt(p, (0, .37, -.178), .01, M(*STEEL), 'z', -.01)
    t = np.linspace(0, 1, [14, 8, 5][l]) * np.pi / 2
    tube(p, [(0, 6.6, 0)] + [(0, 6.85 + np.sin(a) * .82, -(1 - np.cos(a)) * 1.5) for a in t] + [(0, 7.675, -1.62)], .048, g, [10, 7, 5][l])
    # 灯头
    if l < 2:
        rbox(p, .15, .1, .22, g, (0, 7.675, -1.6), r=.03)
        rbox(p, .34, .085, .82, g, (0, 7.675, -2.02), r=.038, seg=[3, 1][l], taper=(.72, .9))
        if l == 0:
            for i in range(5):
                rbox(p, .2, .02, .012, g, (0, 7.725, -1.86 - i * .075), r=.003, seg=1)
            lathe(p, [(0, .06), (.028, .055), (.032, 0)], M([.05, .06, .08], 0, .2), (0, 7.715, -2.3), n=10)
    else:
        rbox(p, .3, .1, .9, g, (0, 7.67, -1.98), r=0)
    rbox(p, .24, .03, .62, M([1, .7, .42], 0, .3, 9), (0, 7.624, -2.04), r=.012 if l == 0 else 0, seg=2)
    return p


def lantern(l):
    p, w, gd = Part(), M([.1, .075, .06], .2, .55), M([.55, .37, .1], .8, .3)
    n = [16, 10, 6][l]
    lathe(p, [(0, 3.9), (.05, 3.87), (.075, 3.8), (.045, 3.74), (.052, 3.7), (.058, .7), (.09, .62), (.075, .55), (.1, .45), (.13, .12), (.17, .08), (.17, 0)], w, n=n)
    if l < 2:
        a = np.linspace(0, 1, 14 - 6 * l)
        tube(p, [(0, 3.66, 0)] + [(0, 3.62 + .1 * np.sin(t * np.pi), -.05 - .72 * t) for t in a], .024, w, 7 - l * 2)
        s = np.linspace(0, 1.6 * np.pi, 14 - 6 * l)
        tube(p, [(0, 3.42 + .1 * np.sin(q) * (1 - q / 8), -.16 - .1 * np.cos(q) * (1 - q / 8)) for q in s], .012, w, 5)
        tube(p, [(0, 3.6, -.68), (0, 3.5, -.68)], .006, gd, 5)
    red = M([1, .24, .1], 0, .6, 3.2)
    # 灯笼：竹骨一格一格鼓出来
    m = [32, 16, 8][l]
    hs = [15, 9, 6][l]
    P = []
    for j in range(hs):
        v = j / (hs - 1) * 2 - 1
        P.append([(.30 * (1 - abs(v) ** 2.6 * .62) * (1 + (.018 if i % 2 == 0 and l < 2 else 0)), v * .25, i / m * 2 * np.pi) for i in range(m)])
    P = np.array(P)
    X = np.stack([P[..., 0] * np.cos(P[..., 2]), P[..., 1] + 3.19, P[..., 0] * np.sin(P[..., 2]) - .68], -1).astype(F)
    N = np.stack([np.cos(P[..., 2]), P[..., 1] * 3.2, np.sin(P[..., 2])], -1).astype(F)
    for j in range(hs - 1):
        for i in range(m):
            q = [(j, i), (j + 1, i), (j + 1, (i + 1) % m), (j, (i + 1) % m)]
            for t in ((0, 1, 2), (0, 2, 3)):
                p.add([X[q[k]] for k in t], [N[q[k]] for k in t], red)
    for y, d in ((3.44, 1), (2.94, -1)):
        lathe(p, [(0, .035), (.11, .035), (.135, .02), (.135, -.03), (.12, -.04)] if d > 0 else [(.12, .04), (.135, .03), (.135, -.02), (.11, -.035), (0, -.035)], gd, (0, y, -.68), n=n)
    if l == 0:
        lathe(p, [(0, .02), (.022, 0), (.014, -.025), (.02, -.04)], gd, (0, 2.87, -.68), n=10)
        for i in range(10):
            a = i * .63
            tube(p, [(.012 * np.cos(a), 2.84, -.68 + .012 * np.sin(a)), (.026 * np.cos(a), 2.6, -.68 + .026 * np.sin(a))], .004, M([.75, .12, .05], 0, .8), 4)
    else:
        lathe(p, [(.012, 2.9), (.028, 2.6), (0, 2.6)], M([.75, .12, .05], 0, .8), (0, 0, -.68), n=5)
    return p


def hydrant(l):
    p, r, s = Part(), M([.62, .15, .04], .15, .4), M([.72, .68, .6], .3, .4)
    n = [24, 12, 7][l]
    lathe(p, [(0, .80), (.03, .80), (.036, .785), (.036, .755), (.06, .75), (.11, .725), (.135, .68), (.142, .64), (.165, .632), (.165, .605), (.128, .598), (.122, .56), (.118, .18), (.128, .15), (.175, .142), (.175, .112), (.135, .105), (.135, .05), (.19, .042), (.19, 0)], r, n=n, angle=40)
    if l < 2:
        lathe(p, [(0, .845), (.018, .845), (.026, .83), (.026, .80)], s, n=5)
        for sx in (1, -1):
            lathe(p, [(0, .235), (.02, .235), (.024, .225), (.024, .205), (.062, .20), (.07, .19), (.07, .15), (.052, .145), (.052, .08)], s if l == 0 else r, (0, .47, 0), (0, 0, -np.pi / 2 * sx), n=n)
        lathe(p, [(0, .235), (.024, .235), (.028, .225), (.028, .205), (.082, .20), (.09, .19), (.09, .15), (.068, .145), (.068, .08)], s, (0, .40, 0), (-np.pi / 2, 0, 0), n=n)
    if l == 0:
        for x, y, z in ringpts(8, .152, .632):
            bolt(p, (x, y, z), .012, r)
        for x, y, z in ringpts(8, .158, .142):
            bolt(p, (x, y, z), .012, r)
        for i in range(8):
            a = i / 8 * 2 * np.pi
            tube(p, [(np.cos(a) * q, h, np.sin(a) * q) for q, h in ((.05, .757), (.095, .738), (.125, .70), (.14, .65))], .008, r, 5)
        for sx in (1, -1):
            tube(p, [(sx * .2, .43, -.03), (sx * .185, .36, -.07), (sx * .14, .34, -.1), (sx * .11, .38, -.09)], .006, M(*STEEL), 5)
    return p


def bin_(l):
    p, g = Part(), M([.045, .12, .10], .35, .45)
    n = [28, 14, 8][l]
    if l < 2:
        lathe(p, [(.23, .9), (.225, .1), (0, .1)], M(*DARK), n=n)
        for i in range(n):
            a = i / n * 2 * np.pi
            q = [(.262, .07), (.275, .3), (.285, .62), (.30, .93)]
            t = np.array([-np.sin(a), 0, np.cos(a)])
            o = np.array([np.cos(a), 0, np.sin(a)])
            w = .021 if l == 0 else .045
            for (r0, y0), (r1, y1) in zip(q, q[1:]):
                A, B = o * r0 + (0, y0, 0), o * r1 + (0, y1, 0)
                p.add([A - t * w, B - t * w, B + t * w, A - t * w, B + t * w, A + t * w], [o] * 6, g)
        for r, y in ((.285, .07), (.292, .62), (.312, .93)):
            tube(p, ringpts(n, r, y), .016 if l == 0 else .02, g, [7, 4][l], closed=True)
    else:
        lathe(p, [(.31, .94), (.27, .05), (0, .05)], g, n=n)
    lathe(p, [(.13, 1.045), (.16, 1.05), (.25, 1.025), (.318, .975), (.322, .95), (.30, .945)], M(*STEEL), n=n)
    lathe(p, [(0, .9), (.132, .92), (.132, 1.045)], M(*DARK), n=n)
    if l == 0:
        lathe(p, [(.27, .07), (.29, .04), (.29, 0)], g, n=n)
        rbox(p, .16, .11, .01, M([.8, .78, .72], 0, .5), (0, .76, -.305), (.06, 0, 0), .004)
    return p


def bench(l):
    p, w, i = Part(), M([.34, .185, .09], 0, .5), M(*IRON)
    sg, r = [2, 1, 1][l], [.012, .01, 0][l]
    seat = [(-.22, .455), (-.12, .462), (-.02, .458), (.08, .448), (.17, .44)]
    back = [(.24, .56, .2), (.265, .665, .22), (.29, .77, .24), (.315, .875, .26)]
    for z, y in seat:
        rbox(p, 1.84, .034, .084, w, (0, y, z), r=r, seg=sg)
    for z, y, a in back:
        rbox(p, 1.84, .086, .03, w, (0, y, z), (a, 0, 0), r, sg)
    for x in (-.76, 0, .76) if l == 0 else (-.76, .76):
        if l == 2:
            rbox(p, .05, .44, .44, i, (x, .22, 0), r=0)
            continue
        n = [8, 5][l]
        tube(p, [(x, 0, -.27), (x, .12, -.235), (x, .30, -.235), (x, .41, -.25), (x, .435, -.18), (x, .43, 0), (x, .415, .17), (x, .47, .222), (x, .66, .285), (x, .93, .35)], .022, i, n)
        tube(p, [(x, .42, .15), (x, .25, .19), (x, .1, .25), (x, 0, .30)], .022, i, n)
        if x:
            tube(p, [(x, .42, -.24), (x, .56, -.26), (x, .655, -.24), (x, .68, -.15), (x, .675, .05), (x, .66, .22), (x, .64, .28)], .02, i, n)
            if l == 0:
                a = np.linspace(0, 1.7 * np.pi, 16)
                tube(p, [(x, .55 + .055 * np.sin(q), -.06 + .055 * np.cos(q)) for q in a], .01, i, 5)
        for z in (-.27, .30):
            rbox(p, .07, .018, .09, i, (x, .009, z), r=.004, seg=1)
        if l == 0:
            for z, y in seat:
                bolt(p, (x, y + .017, z), .009, M(*STEEL), h=.004)
    return p


def mailbox(l):
    p, g, s = Part(), M([.045, .19, .21], .25, .35), M(*STEEL)
    n = [16, 8, 4][l]
    a = np.linspace(0, np.pi, n + 1)
    sh = [(-.225, .30)] + [(-.225 * np.cos(q), .98 + .225 * np.sin(q)) for q in a] + [(.225, .30)]  # (z, y)
    pts = np.array([[z, y] for z, y in sh])
    # 圆顶箱体
    P3 = lambda x: [(x, y, z) for z, y in sh]
    A, B = np.array(P3(-.25), F), np.array(P3(.25), F)
    m = len(sh)
    c = np.array([0, .8, 0], F)
    for i in range(m):
        j = (i + 1) % m
        nn = np.array([0, pts[j][0] - pts[i][0], -(pts[j][1] - pts[i][1])], F)
        nn = -nn if np.dot(nn, (A[i] + A[j]) / 2 - c) < 0 else nn
        q = [A[i], A[j], B[j], B[i]]
        if np.dot(np.cross(q[1] - q[0], q[2] - q[0]), nn) < 0:
            q = q[::-1]
        def nr(v):
            return np.array([0, max(0, v[1] - .98), v[2]], F) if v[1] > .98 else nn
        p.add([q[0], q[1], q[2], q[0], q[2], q[3]], [nr(v) if 0 < i < m - 1 else nn for v in (q[0], q[1], q[2], q[0], q[2], q[3])], g)
    for S, d in ((A, -1), (B, 1)):
        for i in range(1, m - 1):
            t = [S[0], S[i], S[i + 1]]
            if np.cross(t[1] - t[0], t[2] - t[0])[0] * d < 0:
                t = t[::-1]
            p.add(t, [(d, 0, 0)] * 3, g)
    if l < 2:
        for x in (-.25, .25):
            tube(p, [(x, y, z) for z, y in sh], .011, g, [6, 4][l], closed=True)
        for x in (-.2, .2):
            for z in (-.18, .18):
                rbox(p, .05, .31, .05, M(*IRON), (x, .155, z), r=.006, seg=1)
                rbox(p, .085, .016, .085, M(*IRON), (x, .008, z), r=.004, seg=1)
        q = 1.08
        rbox(p, .40, .20, .02, g, (0, q - .02, -.212), (.24, 0, 0), .008)
        rbox(p, .34, .024, .035, s, (0, q + .055, -.215), (.24, 0, 0), .009)
        rbox(p, .30, .16, .008, M([.85, .82, .72], 0, .45), (0, .72, -.228), r=.003)
        if l == 0:
            for i, w in enumerate((.2, .24, .15)):
                rbox(p, w, .014, .004, M([.05, .19, .21], 0, .5), (-.12 + w / 2, .765 - i * .035, -.234), r=.001, seg=1)
            rbox(p, .42, .42, .006, g, (0, .55, .228), r=.003)
            lathe(p, [(0, .02), (.018, .018), (.02, 0)], s, (.14, .6, .232), n=10, axis='z')
            for x in (-.2, .2):
                for y in (.36, .92):
                    bolt(p, (x, y, -.227), .01, s, 'z', -.008)
    else:
        rbox(p, .4, .3, .3, M(*IRON), (0, .15, 0), r=0)
    return p


def busstop(l):
    p, f, g = Part(), M([.1, .11, .12], .7, .35), M([.09, .15, .16], .3, .05)
    r, sg = [.012, .01, 0][l], [2, 1, 1][l]
    for x in (-1.7, 1.7):
        for z in (-.45, .7):
            rbox(p, .075, 2.5, .075, f, (x, 1.25, z), r=r, seg=sg)
            if l == 0:
                rbox(p, .16, .02, .16, M(*STEEL), (x, .01, z), r=.005, seg=1)
    # 弧形顶棚
    n = [12, 6, 2][l]
    zs = np.linspace(-.95, .92, n + 1)
    ys = 2.62 - .11 * ((zs + .1) / 1.0) ** 2
    for i in range(n):
        a = np.arctan2(ys[i + 1] - ys[i], zs[i + 1] - zs[i])
        c, L = ((ys[i] + ys[i + 1]) / 2, (zs[i] + zs[i + 1]) / 2), np.hypot(ys[i + 1] - ys[i], zs[i + 1] - zs[i])
        rbox(p, 3.95, .05, L + .004, f, (0, c[0], c[1]), (-a, 0, 0), 0)
    if l < 2:
        for x in (-1.95, -.65, .65, 1.95):
            tube(p, [(x, y - .02, z) for z, y in zip(zs, ys)], .03, f, [6, 4][l])
        for z, y in ((zs[0], ys[0]), (zs[-1], ys[-1])):
            rbox(p, 4.0, .09, .04, f, (0, y, z), r=r, seg=sg)
    rbox(p, 3.2, .035, .12, M([1, .9, .75], 0, .5, 2.4), (0, 2.475, .1), r=0)
    # 玻璃背板
    for i in range(3):
        x = (i - 1) * 1.11
        rbox(p, 1.06, 1.85, .016, g, (x, 1.32, .7), r=0)
        if l == 0:
            for q in (-.44, .44):
                for y in (.6, 2.04):
                    lathe(p, [(0, .012), (.022, .01), (.024, 0)], M(*STEEL), (x + q, y, .69), n=8, axis='z', rot=(0, np.pi, 0))
            rbox(p, 1.0, .05, .004, M([.55, .58, .58], 0, .5), (x, 1.5, .69), r=0)
    for y in (.37, 2.28):
        rbox(p, 3.4, .05, .05, f, (0, y, .7), r=r, seg=sg)
    # 座椅
    for i in range(4 if l < 2 else 1):
        rbox(p, 2.3, .03, .085 if l < 2 else .38, M([.34, .2, .1], 0, .5), (0, .47, .24 + i * .1 if l < 2 else .4), r=r, seg=sg)
    for x in (-.9, .9):
        tube(p, [(x, 0, .42), (x, .43, .42), (x, .445, .2)], .025, f, 6 - l)
    # 广告灯箱
    rbox(p, .13, 1.95, 1.18, f, (-1.72, 1.3, .12), r=.02 if l < 2 else 0, seg=sg)
    for q in (1, -1):
        X = -1.72 + q * .068
        rbox(p, .008, 1.72, 1.0, M([1, .62, .4], 0, .4, 1.5), (X, 1.32, .12), r=0)
        if l < 2:
            for c, w, h, y, z in (([.08, .3, .42], 1.0, .62, .77, 0), ([1, .86, .5], .34, .34, 1.72, .18), ([.03, .1, .16], .8, .16, .98, 0), ([.95, .9, .8], .62, .07, 1.36, -.1), ([.95, .9, .8], .4, .045, 1.25, -.21)):
                rbox(p, .004, h, w, M(c, 0, .4, 1.1), (X + q * .006, y, .12 + z), r=0)
    # 站牌
    if l < 2:
        tube(p, [(1.98, 0, -.7), (1.98, 2.75, -.7)], .03, f, 10 - 4 * l)
        lathe(p, [(0, .02), (.27, .02), (.29, .01), (.29, -.01), (.27, -.02), (0, -.02)], M([.06, .33, .36], .1, .4), (1.98, 2.7, -.7), n=[28, 14][l], axis='z')
        lathe(p, [(0, .0), (.2, .0)][::1] and [(0, .026), (.19, .026), (.19, .018)], M([.9, .87, .78], 0, .5), (1.98, 2.7, -.7), n=[28, 14][l], axis='z')
        rbox(p, .3, .5, .02, M([.88, .86, .8], 0, .5), (1.98, 1.55, -.735), r=.006, seg=1)
        for i in range(6 if l == 0 else 0):
            rbox(p, .22, .016, .004, M([.1, .3, .33] if i == 0 else [.35, .35, .35], 0, .5), (1.98, 1.72 - i * .062, -.747), r=0)
    return p


def planter(l):
    p, c = Part(), M([.37, .35, .32], 0, .85)
    rbox(p, 1.5, .5, .72, c, (0, .25, 0), r=[.02, .015, 0][l], seg=2)
    for s in (1, -1):
        rbox(p, 1.6, .08, .09, c, (0, .52, s * .365), r=[.018, .012, 0][l])
        rbox(p, .09, .08, .66, c, (s * .755, .52, 0), r=[.018, .012, 0][l])
    rbox(p, 1.42, .04, .64, M([.05, .035, .025], 0, .95), (0, .5, 0), r=0)
    if l == 0:
        for i in range(3):
            rbox(p, .4, .3, .02, M([.33, .31, .28], 0, .9), ((i - 1) * .48, .25, -.36), r=.008)
    R = np.random.default_rng(5)
    G = [M(q, 0, .8) for q in ([.045, .1, .022], [.07, .15, .03], [.1, .19, .045], [.035, .075, .02])]
    for i in range([620, 170, 48][l]):
        b = np.array([R.uniform(-.66, .66), .52, R.uniform(-.25, .25)])
        h = .08 + .36 * (1 - (b[0] / .8) ** 4 * .6) * (1 - (b[2] / .34) ** 2 * .6)
        a = R.uniform(0, 6.283)
        o = np.array([np.cos(a) * .1 * R.uniform(0, 1), h * R.uniform(.05, 1) ** .7, np.sin(a) * .06])
        d = np.array([np.cos(a), R.uniform(.1, .9), np.sin(a)])
        d /= np.linalg.norm(d)
        leaf(p, b + o, d, (0, 1, 0), R.uniform(.09, .15) * [1, 1.7, 2.8][l], .026 * [1, 1.7, 2.8][l], G[i % 4])
    C = [M(q, 0, .7) for q in ([.8, .16, .22], [.9, .55, .12], [.85, .75, .7])]
    for i in range([30, 14, 6][l]):
        x, z = R.uniform(-.62, .62), R.uniform(-.24, .24)
        y = .60 + .38 * (1 - (x / .8) ** 4 * .6) * (1 - (z / .34) ** 2 * .6)
        k = C[int(R.integers(3))]
        for j in range([5, 3, 2][l]):
            a = j / [5, 3, 2][l] * 6.283 + i
            leaf(p, (x, y, z), (np.cos(a) * .9, .35, np.sin(a) * .9), (0, 1, 0), [.05, .075, .12][l], [.02, .03, .05][l], k)
        if l == 0:
            lathe(p, [(0, .014), (.012, .008), (.012, 0)], M([.75, .5, .08], 0, .7), (x, y + .004, z), n=6)
    return p


def vending(l):
    p, b, d = Part(), M([.05, .17, .3], .25, .3), M(*DARK)
    s, lt = M(*STEEL), M([.75, .92, 1], 0, .3, 1.6)
    r, sg = [.03, .02, 0][l], [3, 1, 1][l]
    # 机身留出玻璃窗的凹槽
    rbox(p, 1.0, 1.86, .58, b, (0, .97, .08), r=r, seg=sg)
    x0, x1, y0, y1 = -.44, .22, .72, 1.68
    rbox(p, 1.0, .20, .17, b, (0, 1.80, -.285), r=r * .7, seg=sg)
    rbox(p, 1.0, .68, .17, b, (0, .38, -.285), r=r * .7, seg=sg)
    rbox(p, .06, 1.0, .17, b, (-.47, 1.2, -.285), r=0)
    rbox(p, .28, 1.0, .17, b, (.36, 1.2, -.285), r=0)
    rbox(p, .66, .96, .01, lt, (-.11, 1.2, -.206), r=0)
    if l < 2:
        C = [M(q, .3, .3, .35) for q in ([.8, .1, .06], [.9, .58, .06], [.08, .46, .22], [.1, .3, .7], [.85, .82, .75])]
        for j in range(4):
            y = .735 + j * .235
            rbox(p, .66, .012, .13, s, (-.11, y - .006, -.28), r=0)
            for i in range(6):
                x = -.38 + i * .108
                k = C[(i // 2 + j * 2) % 5]
                if j % 2:
                    lathe(p, [(0, .15), (.02, .15), (.024, .145), (.032, .135), (.032, .01), (.026, 0)], k, (x, y, -.29), n=[12, 6][l])
                else:
                    lathe(p, [(0, .19), (.012, .19), (.013, .165), (.018, .15), (.032, .115), (.033, .01), (.028, 0)], k, (x, y, -.29), n=[12, 6][l])
                if l == 0:
                    rbox(p, .05, .018, .006, M([.95, .9, .8], 0, .5, .5), (x, y - .006, -.348), r=0)
        rbox(p, .2, .13, .012, d, (.36, 1.52, -.372), r=.004, seg=1)
        rbox(p, .15, .05, .006, M([.3, 1, .6], 0, .4, 2), (.36, 1.535, -.38), r=0)
        for j in range(4 if l == 0 else 0):
            for i in range(3):
                rbox(p, .035, .035, .012, s, (.31 + i * .05, 1.38 - j * .05, -.373), r=.005, seg=1)
        rbox(p, .1, .02, .014, d, (.36, 1.1, -.373), r=.003, seg=1)
        lathe(p, [(0, .012), (.025, .01), (.028, 0)], s, (.36, 1.02, -.37), (0, np.pi, 0), n=12, axis='z')
    rbox(p, .62, .2, .02, d, (-.1, .32, -.372), r=.01 if l < 2 else 0, seg=1)
    if l == 0:
        rbox(p, .56, .15, .012, M([.06, .07, .08], .2, .25), (-.1, .325, -.386), (.12, 0, 0), .006)
    rbox(p, .94, .13, .012, M([.95, .8, .55], 0, .4, 1.5), (0, 1.80, -.372), r=0)
    if l == 0:
        for i, w in enumerate((.1, .05, .12, .07, .1)):
            rbox(p, w, .05, .006, M([.7, .12, .06], 0, .5, .4), (-.27 + i * .14, 1.8, -.38), r=.002, seg=1)
        for i in range(7):
            rbox(p, .8, .012, .01, d, (0, 1.62 - i * .05, .372), r=0)
    for x in (-.42, .42):
        for z in (-.26, .28):
            rbox(p, .07, .06, .07, d, (x, .03, z), r=0)
    return p


def rail(l):
    p, s = Part(), M([.5, .51, .52], .8, .42)
    # 波形梁截面 (y, z)
    q = [(.155, .012), (.145, -.018), (.11, -.028), (.075, -.018), (.045, .012), (.02, .028), (-.02, .028), (-.045, .012), (-.075, -.018), (-.11, -.028), (-.145, -.018), (-.155, .012)]
    if l:
        q = [(.155, .012), (.11, -.028), (.03, .024), (-.03, .024), (-.11, -.028), (-.155, .012)]
    q = np.array(q)
    t = np.gradient(q, axis=0)
    nn = np.stack([t[:, 1], -t[:, 0]], 1)
    nn /= np.linalg.norm(nn, axis=1, keepdims=True)
    nn = np.where((nn[:, 1:] > 0), -nn, nn)
    for i in range(len(q) - 1):
        a, b = q[i], q[i + 1]
        A = [(-2.03, .62 + a[0], a[1]), (2.03, .62 + a[0], a[1]), (2.03, .62 + b[0], b[1]), (-2.03, .62 + b[0], b[1])]
        na, nb = (0, *nn[i]), (0, *nn[i + 1])
        P, N = [A[0], A[1], A[2], A[0], A[2], A[3]], [na, na, nb, na, nb, nb]
        g = np.cross(np.subtract(P[1], P[0]), np.subtract(P[2], P[0]))
        if np.dot(g, na) < 0:
            P, N = P[::-1], N[::-1]
        p.add(P, N, s)
        p.add(np.array(P[::-1]) + (0, 0, .004), -np.array(N[::-1]), s)
    for x in (-1, 1):
        rbox(p, .1, .95, .012, M([.34, .34, .34], .6, .6), (x, .3, .10), r=0)
        rbox(p, .012, .95, .13, M([.34, .34, .34], .6, .6), (x, .3, .165), r=0)
        rbox(p, .1, .95, .012, M([.34, .34, .34], .6, .6), (x, .3, .225), r=0)
        rbox(p, .12, .3, .07, M([.3, .3, .3], .5, .6), (x, .62, .06), r=0)
        if l == 0:
            for d in (-.045, .045):
                bolt(p, (x + d, .62, .026), .014, s, 'z', -.012)
    rbox(p, .07, .08, .012, M([1, .4, .05], 0, .3, .5), (-1, .62, -.012), r=.004 if l == 0 else 0, seg=1)
    if l == 0:
        for x in (-1.95, 1.95):
            for y in (.51, .73):
                bolt(p, (x, y, -.027), .013, s, 'z', -.01)
    return p


def signal(l):
    p, g, h = Part(), M([.09, .1, .1], .6, .45), M([.022, .022, .026], .1, .55)
    n = [16, 9, 6][l]
    lathe(p, [(0, 5.86), (.05, 5.85), (.075, 5.8), (.08, 5.6), (.098, 1.0), (.105, .62), (.15, .55), (.16, .45), (.17, .12), (.22, .08), (.22, 0)], g, n=n)
    if l == 0:
        for x, y, z in ringpts(6, .19, .08):
            bolt(p, (x, y, z), .018, M(*STEEL), h=.03)
    x = np.linspace(0, 1, [10, 5, 2][l])
    tube(p, [(.05 + 4.85 * t, 5.62 + .16 * np.sin(t * np.pi / 2), 0) for t in x], np.linspace(.07, .042, len(x)), g, [10, 6, 5][l])
    if l < 2:
        lathe(p, [(.085, 5.75), (.11, 5.73), (.11, 5.5), (.085, 5.48)], g, n=n)
        tube(p, [(.05, 5.1, 0), (.5, 5.55, 0)], .025, g, 6)
    for X, Y in ((4.4, 5.5), (.3, 3.0)):
        if X > 1:
            rbox(p, .62, 1.24, .016, h, (X, Y, -.02), r=.05 if l == 0 else 0, seg=3)
            rbox(p, .07, .3, .08, g, (X, Y + .1, -.07), r=0)
        else:
            for y in (-.35, .35):
                rbox(p, .3, .05, .05, g, (.15, Y + y, 0), r=0)
        for j, (c, i) in enumerate((([1, .1, .05], 12), ([1, .6, .05], 11), ([.1, 1, .5], 10))):
            y = Y + .34 - j * .34
            rbox(p, .33, .325, .2, h, (X, y, .08), r=[.025, .015, 0][l], seg=2)
            lathe(p, [(0, .035), (.05, .031), (.09, .017), (.115, 0)] if l == 0 else [(0, .02), (.115, 0)], M(c, 0, .3, 1, i), (X, y, .182), n=[20, 10, 6][l], axis='z')
            if l < 2:  # 遮光罩
                m = [14, 6][l]
                a = np.linspace(-.25, np.pi + .25, m)
                for u, v in zip(a, a[1:]):
                    q = lambda t, z, r=.132: np.array([X + np.cos(t) * r, y + np.sin(t) * r, z])
                    ln = lambda t: .19 + .17 * (.35 + .65 * max(0, np.sin(t)))
                    P = [q(u, .18), q(u, .18 + ln(u) - .0), q(v, .18 + ln(v)), q(u, .18), q(v, .18 + ln(v)), q(v, .18)]
                    N = [(np.cos(t), np.sin(t), 0) for t in (u, u, v, u, v, v)]
                    if np.dot(np.cross(P[1] - P[0], P[2] - P[0]), N[0]) < 0:
                        P, N = P[::-1], N[::-1]
                    p.add(P, N, h)
                    p.add(P[::-1], -np.array(N[::-1]), h)
    if l < 2:  # 行人灯和按钮
        rbox(p, .3, .34, .16, h, (-.26, 2.55, .02), r=.02, seg=1)
        rbox(p, .1, .05, .05, g, (-.1, 2.55, 0), r=0)
        rbox(p, .22, .25, .008, M([.9, .85, .7], 0, .4, .8), (-.26, 2.55, .104), r=0)
        rbox(p, .11, .2, .06, M([.75, .55, .08], .1, .5), (0, 1.12, .13), r=.012, seg=1)
        lathe(p, [(0, .012), (.02, .01), (.022, 0)], M(*STEEL), (0, 1.1, .16), n=10, axis='z')
        rbox(p, 1.5, .27, .02, M([.03, .17, .16], .1, .4), (1.45, 5.98, 0), r=.02, seg=1)
        for i, w in enumerate((.16, .1, .2, .12, .16) if l == 0 else ()):
            for q in (1, -1):
                rbox(p, w, .1, .004, M([.88, .86, .8], 0, .5), (.98 + i * .23, 5.98, q * .011), r=0)
    return p


def crate(l):
    p = Part()
    c, d = M([1, 1, 1], .3, .5, 0, 21), M([.72, .72, .72], .3, .55, 0, 21)
    s = M(*STEEL)
    hx, y0, y1, hz = 1.2, .16, 2.52, 6.0
    if l == 2:
        rbox(p, 2.44, 2.56, 12.1, c, (0, 1.3, 0), r=0)
        return p
    # 梯形瓦楞
    def wall(o, u, n, L, y0, y1, pitch, dep):
        o, u, n = [np.array(v, float) for v in (o, u, n)]
        m = int(round(L / pitch))
        w = L / m
        pr = []
        for i in range(m):
            pr += [(i * w, 0), ((i + .3) * w, 0), ((i + .5) * w, -dep), ((i + .8) * w, -dep)]
        pr.append((L, 0))
        for (a, e), (b, f) in zip(pr, pr[1:]):
            A, B = o + u * a + n * e, o + u * b + n * f
            t = B - A
            nn = np.cross((0, 1, 0), t)
            nn = nn / np.linalg.norm(nn)
            nn = nn if np.dot(nn, n) > 0 else -nn
            P = [A + (0, y0, 0), B + (0, y0, 0), B + (0, y1, 0), A + (0, y0, 0), B + (0, y1, 0), A + (0, y1, 0)]
            if np.dot(np.cross(P[1] - P[0], P[2] - P[0]), nn) < 0:
                P = P[::-1]
            p.add(P, [nn] * 6, c)
    pt = [.28, .6][l]
    wall((hx, 0, -hz + .1), (0, 0, 1), (1, 0, 0), 2 * hz - .2, y0, y1, pt, .036)
    wall((-hx, 0, -hz + .1), (0, 0, 1), (-1, 0, 0), 2 * hz - .2, y0, y1, pt, .036)
    wall((-hx + .1, 0, -hz), (1, 0, 0), (0, 0, -1), 2 * hx - .2, y0, y1, pt, .04)
    rbox(p, 2.38, .02, 11.96, c, (0, 2.555, 0), r=0)
    for i in range(12 if l == 0 else 0):
        rbox(p, 2.2, .02, .5, c, (0, 2.565, -5.5 + i), r=.009, seg=1)
    for x in (1, -1):
        for y in (.09, 2.52):
            rbox(p, .1, .15, 12.0, d, (x * 1.18, y, 0), r=0)
        for z in (1, -1):
            rbox(p, .12, 2.5, .12, d, (x * 1.17, 1.3, z * 5.98), r=.01 if l == 0 else 0, seg=1)
            for y in (.08, 2.53):
                rbox(p, .18, .13, .2, d, (x * 1.145, y, z * 5.96), r=.012 if l == 0 else 0, seg=1)
    for z in (1, -1):
        for y in (.09, 2.52):
            rbox(p, 2.3, .14, .1, d, (0, y, z * 5.99), r=0)
    # 箱门：锁杆、把手、铰链
    for x in (-.575, .575):
        rbox(p, 1.12, 2.28, .05, c, (x, 1.31, 5.985), r=.008 if l == 0 else 0, seg=1)
        for q in (-.3, .3):
            tube(p, [(x + q, .12, 6.045), (x + q, 2.5, 6.045)], .02, s, [8, 4][l])
            if l == 0:
                for y in (.3, .9, 1.8, 2.35):
                    rbox(p, .1, .06, .05, s, (x + q, y, 6.03), r=.006, seg=1)
                rbox(p, .34, .03, .025, s, (x + q * .45, 1.12 + q * .3, 6.075), r=.006, seg=1)
        for y in (.4, .95, 1.6, 2.2) if l == 0 else ():
            rbox(p, .1, .12, .05, d, (np.sign(x) * 1.1, y, 6.03), r=.006, seg=1)
    if l == 0:
        rbox(p, .5, .28, .006, M([.85, .83, .78], 0, .5), (.62, 1.95, 6.013), r=0)
        for i in range(4):
            rbox(p, .4 - i * .06, .02, .004, M([.1, .1, .1], 0, .5), (.6, 2.03 - i * .05, 6.018), r=0)
    return p


def _hash(i, j, k):
    h = np.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453
    return h - np.floor(h)


def _noise(P):
    """三维值噪声，-1 到 1"""
    f = np.floor(P)
    t = P - f
    t = t * t * (3 - 2 * t)
    o = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = (t[:, 0] if a else 1 - t[:, 0]) * (t[:, 1] if b else 1 - t[:, 1]) * (t[:, 2] if c else 1 - t[:, 2])
                o = o + w * _hash(f[:, 0] + a, f[:, 1] + b, f[:, 2] + c)
    return o * 2 - 1


def boulder(l):
    """红砂岩：上下一层层的水平纹理，棱角被风磨圆"""
    ks = [M(c, 0, .95) for c in ([.36, .15, .085], [.44, .2, .11], [.29, .115, .07], [.5, .26, .15])]
    p = Part()
    nu, nv = [(44, 26), (22, 13), (11, 7)][l]
    u, v = np.meshgrid(np.arange(nu + 1) / nu * 2 * np.pi, np.linspace(-.5, 1, nv + 1) * np.pi / 2)
    d = np.stack([np.cos(v) * np.cos(u), np.sin(v), np.cos(v) * np.sin(u)], -1).reshape(-1, 3)
    box = 1 / np.maximum(np.abs(d).max(1), .62)
    r = (.66 + .34 * box) * (1 + .2 * _noise(d * 1.7 + 4) + .07 * _noise(d * 4.4 + 9))
    P = d * r[:, None] * np.array([1.55, 1.15, 1.2])
    lay = P[:, 1] * 5.2 + .9 * _noise(P * .9)
    P[:, [0, 2]] *= (1 + .035 * np.sin(lay * 2.2) + .014 * _noise(P * 9))[:, None]
    P = P.reshape(nv + 1, nu + 1, 3)
    P[:, -1] = P[:, 0]
    N = np.zeros_like(P)
    du = np.roll(P[:, :-1], -1, 1) - np.roll(P[:, :-1], 1, 1)
    dv = np.gradient(P[:, :-1], axis=0)
    n = np.cross(dv, du)
    N[:, :-1] = n / (np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9)
    N[:, -1] = N[:, 0]
    for j in range(nv):
        for i in range(nu):
            q = [(j, i), (j + 1, i), (j + 1, i + 1), (j, i), (j + 1, i + 1), (j, i + 1)]
            k = ks[int(abs(np.floor(lay.reshape(nv + 1, nu + 1)[j, i] * .7))) % 4]
            p.add([P[a] for a in q], [N[a] for a in q], k)
    return p


def _ribbed(p, pts, R, k, n, ribs):
    """带棱的茎：沿折线扫一圈起伏的截面"""
    pts, rows = np.asarray(pts, F), []
    for i, c in enumerate(pts):
        d = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
        d /= np.linalg.norm(d)
        s = np.cross([0, .05, 1], d)
        s /= np.linalg.norm(s)
        t = np.cross(d, s)
        a = np.arange(n + 1) / n * 2 * np.pi
        w = 1 + (.13 * np.cos(a * ribs) if ribs else 0 * a)
        o = np.cos(a)[:, None] * s + np.sin(a)[:, None] * t
        rows.append((c + o * (R[i] * w)[:, None], o * .8 + d * (.6 if i == len(pts) - 1 else .05)))
    for i in range(len(rows) - 1):
        for j in range(n):
            q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j), (i + 1, j + 1), (i, j + 1)]
            p.add([rows[a][0][b] for a, b in q], [rows[a][1][b] for a, b in q], k)


def cactus(l):
    p, g = Part(), M([.075, .15, .06], 0, .75)
    n, r = [(48, 12), (12, 0), (6, 0)][l]
    m = [14, 8, 5][l]
    def cap(P, r0):
        t = np.linspace(0, 1, m)
        return [r0 * (1 - .12 * x) * (np.sqrt(max(0, 1 - ((x - .9) / .1) ** 2)) if x > .9 else 1) + .004 for x in t]
    y = np.linspace(-.3, 4.1, m)
    _ribbed(p, [(.03 * np.sin(q), q, 0) for q in y], cap(y, .25), g, n, r)
    for sx, y0, h, o in ((1, 1.7, 1.55, .62), (-1, 2.15, 1.15, .55)):
        t = np.linspace(0, 1, m)
        arm = []
        for q in t:
            a = min(1, q / .4) * np.pi / 2
            arm.append((sx * (.12 + o * np.sin(a)), y0 + .28 * (1 - np.cos(a)) + max(0, q - .4) / .6 * h, .02 * sx))
        _ribbed(p, arm, cap(t, .165), g, n * 3 // 4 if l == 0 else n, 9 if l == 0 else 0)
    if l == 0:
        f, w = M([.78, .7, .52], 0, .6), M([.62, .12, .16], 0, .5)
        for i in range(9):
            a = i * 2.4
            lathe(p, [(.05, .07), (.03, .02), (.02, 0)], w if i % 3 else f, (np.cos(a) * .15, 4.02 + .03 * (i % 2), np.sin(a) * .15), n=7, both=True)
        q = M([.6, .55, .4], 0, .6)
        for i in range(130):
            a, h = i * 2.39996, .4 + (i / 130) * 3.4
            d = np.array([np.cos(a), .15, np.sin(a)])
            leaf(p, d * .27 + [0, h, 0], d, [0, 1, 0], .07, .004, q)
    return p


def reed(l):
    p = Part()
    ks = [M([.12, .2, .05], 0, .75), M([.2, .24, .07], 0, .75), M([.3, .27, .12], 0, .8)]
    br = M([.13, .065, .03], 0, .9)
    n = [46, 20, 9][l]
    for i in range(n):
        a, d = i * 2.39996, .62 * np.sqrt((i + .5) / n)
        b = np.array([np.cos(a) * d, -.1, np.sin(a) * d])
        h = 1.35 + .8 * _hash(i, 1, 2)
        o = np.array([np.cos(a * 1.7), 0, np.sin(a * 1.7)]) * (.12 + .3 * _hash(i, 5, 1))
        w = [.017, .03, .055][l]
        s = np.cross(o, [0, 1, 0])
        s = s / np.linalg.norm(s) * w
        k = ks[i % 3]
        m = [4, 2, 1][l]
        prev = (b - s, b + s)
        for j in range(1, m + 1):
            t = j / m
            c = b + np.array([0, h * t, 0]) + o * t * t * 1.4
            e = s * (1 - t * .92)
            cur = (c - e, c + e)
            nn = [np.array([0, .75, 0]) + o] * 6
            p.add([prev[0], prev[1], cur[1], prev[0], cur[1], cur[0]], nn, k)
            p.add([prev[0], cur[1], prev[1], prev[0], cur[0], cur[1]], nn, k)
            prev = cur
        if i % 6 == 2 and l < 2:
            c = b + np.array([0, h * .97, 0]) + o * 1.3
            tube(p, [b, b + [0, h * .5, 0] + o * .35, c], .008, k, 4)
            lathe(p, [(0, .26), (.02, .24), (.024, .04), (0, 0)][::1], br, c, n=[7, 4][l])
    return p


def stand(l):
    """看台：九排座椅，钢架顶棚。正面朝 -Z"""
    p = Part()
    c, s, d = M([.42, .41, .39], 0, .85), M(*STEEL), M(*DARK)
    seat = [M(q, 0, .5) for q in ([.6, .09, .05], [.62, .6, .56], [.05, .2, .33])]
    W, rows = 26.0, 9
    for i in range(rows):
        z, y = -4 + i * .85, .9 + i * .46
        rbox(p, W, y, .86, c, (0, y / 2, z), r=0)
        if l < 2:
            for j in range(47):
                x = (j - 23) * .55
                if abs(x) < .8 or abs(abs(x) - 8.4) < .55:
                    continue
                k = seat[(abs(j - 23) // 6 + i // 3) % 3]
                rbox(p, .46, .05, .4, k, (x, y + .4, z - .02), r=0)
                rbox(p, .46, .4, .05, k, (x, y + .62, z + .2), (-.16, 0, 0), r=0)
        else:
            rbox(p, W - 1, .4, .3, seat[(i // 3) % 3], (0, y + .45, z + .1), r=0)
    y = .9 + (rows - 1) * .46
    rbox(p, W, y + 1.2, .2, c, (0, (y + 1.2) / 2, 3.35), r=0)
    for x in np.linspace(-12.6, 12.6, 5):
        tube(p, [(x, 0, 3.6), (x, 8.3, 3.6)], .14, s, [10, 6, 4][l])
        tube(p, [(x, 8.2, 3.6), (x, 9.0, -4.6)], .1, s, [8, 5, 4][l])
        if l < 2:
            tube(p, [(x, 6.2, 3.6), (x, 8.55, -.2)], .06, s, 5)
    rbox(p, W + 1.4, .12, 9.6, M([.55, .56, .56], .4, .5), (0, 8.95, -.6), (.096, 0, 0), r=.02 if l == 0 else 0)
    rbox(p, W + 1.4, .7, .12, seat[0], (0, 9.35, -5.4), r=.02 if l == 0 else 0)
    for z, y0 in ((-4.5, 0), ):
        for q in (.45, .95):
            tube(p, [(-W / 2, y0 + .9 + q * .9, z), (W / 2, y0 + .9 + q * .9, z)], .025, s, [6, 4, 3][l])
        for x in np.linspace(-W / 2, W / 2, [14, 8, 3][l]):
            tube(p, [(x, y0 + .4, z), (x, y0 + 1.75, z)], .025, s, [6, 4, 3][l])
    return p


def gantry(l):
    """起跑线门架，跨度 17 米"""
    p = Part()
    s, d, w, r = M([.5, .5, .5], .7, .4), M(*DARK), M([.78, .77, .74], 0, .5), M([.6, .06, .04], 0, .45)
    n = [8, 5, 4][l]
    for x in (-8.7, 8.7):
        for a in (-.35, .35):
            for b in (-.35, .35):
                tube(p, [(x + a, 0, b), (x + a, 7.3, b)], .06, s, n)
        rbox(p, 1.3, .35, 1.3, M([.4, .39, .37], 0, .9), (x, .17, 0), r=.03 if l == 0 else 0)
        if l < 2:
            for i in range(9):
                y, q = .5 + i * .75, 1 if i % 2 else -1
                for b in (-.35, .35):
                    tube(p, [(x - .35 * q, y, b), (x + .35 * q, y + .75, b)], .03, s, 5)
                    tube(p, [(x + b, y, -.35 * q), (x + b, y + .75, .35 * q)], .03, s, 5)
    for y in (6.1, 7.3):
        for b in (-.35, .35):
            tube(p, [(-9, y, b), (9, y, b)], .06, s, n)
    if l < 2:
        for i in range(24):
            x, q = -9 + i * .75, 1 if i % 2 else -1
            for b in (-.35, .35):
                tube(p, [(x, 6.7 - .6 * q, b), (x + .75, 6.7 + .6 * q, b)], .028, s, 5)
    rbox(p, 13, 1.5, .16, d, (0, 6.7, -.5), r=.03 if l == 0 else 0)
    c = .25 if l < 2 else .5
    m = int(1.5 / c)
    for side in (-1, 1):
        for i in range(int(2.0 / c)):
            for j in range(m):
                rbox(p, c, c, .02, w if (i + j) % 2 else d, (side * (4.4 + i * c), 6.7 - .75 + (j + .5) * c, -.59), r=0)
    lt = M([1, .06, .03], 0, .4, 5)
    for i in range(5):
        lathe(p, [(0, .05), (.17, .03), (.19, 0)], lt, (-1.6 + i * .8, 6.7, -.6), n=[18, 10, 6][l], axis='z')
    for z in (-.42, .42) if l < 2 else ():
        rbox(p, 17.4, .3, .05, r, (0, 7.55, z), r=0)
    return p


FN = {'lamp': lamp, 'lantern': lantern, 'hydrant': hydrant, 'bin': bin_, 'bench': bench, 'mailbox': mailbox, 'busstop': busstop, 'planter': planter, 'vending': vending, 'rail': rail, 'signal': signal, 'crate': crate, 'cactus': cactus, 'boulder': boulder, 'reed': reed, 'stand': stand, 'gantry': gantry}
NAMES = list(FN)


def bake(key):
    from bake import pack
    kit.reset()
    TAB.clear()
    parts = [FN[key](i) for i in range(3)]
    pack(parts, 's_' + key, {'tab': TAB}, 0.0, 40, .7)
