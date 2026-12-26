"""直升机、快艇和旋翼。"""
import numpy as np

import kit
from kit import Part, boolean, copy, drop, lathe, prism, rbox, rounded, tris, tube
from sdf import F, box, bump, cone, curve, ell, mesh, normals, project, smax, smin, step
import cars
from cars import ALU, AMBER, BLACK, CHROME, GAP, GLASS, GLOSS, HEAD, INT, LENS, PAINT, RED, SCREEN, WHITE, WOOD, strip


def skin(P, f, shell, lo, hi, h, n, cuts, kf, col=INT, glass=True, split=None):
    """外壳挖出窗洞，洞里放玻璃。kf(中心, 法线) 给外表面分材质"""
    v, q = mesh(shell, lo, hi, h)
    v, t = kit.decimate(v, q, n)
    v = project(shell, v, 2, .002, .01)
    o = kit.obj(v, t)
    G = []
    for c in cuts if glass else []:
        g = kit.obj(v, t)
        boolean(g, [c], 'INTERSECT')
        gv, gt, gn = tris(g)
        k = np.abs(f(*gv[gt].reshape(-1, 3).T)).reshape(-1, 3).max(1) < .02
        p = project(f, gv[gt[k]].reshape(-1, 3), 2)
        N = normals(f, p, .003)
        G.append((p - N * .006, N))
        drop(g)
    boolean(o, cuts)
    if split:  # 沿分色线把网格切成两半，两种颜色的边界才整齐
        o2 = copy(o)
        boolean(o2, [split], 'INTERSECT')
        boolean(o, [split])
        A, B = tris(o), tris(o2)
        gv = np.concatenate([A[0], B[0]])
        gt = np.concatenate([A[1], B[1] + len(A[0])])
        gn = np.concatenate([A[2], B[2]])
        keep = np.abs(shell(*gv[gt].mean(1).astype(F).T)) < .012
        gt, gn = gt[keep], gn[keep]
        drop(o2)
        cuts = cuts + [split]
    else:
        gv, gt, gn = tris(o)
    p = gv[gt].copy()
    s = np.abs(f(*p.reshape(-1, 3).T)).reshape(-1, 3).max(1) < .012
    N = np.repeat(gn, 3, 0).reshape(-1, 3, 3)
    ps = project(f, p[s].reshape(-1, 3), 2)
    ns = normals(f, ps, .0025).reshape(-1, 3, 3)
    bad = (ns * gn[s][:, None]).sum(-1) < .55
    N[s] = np.where(bad[..., None], gn[s][:, None], ns)
    k = np.full(len(gt), col)
    k[s] = kf(p.mean(1)[s], gn[s])
    P.add(p.reshape(-1, 3), N.reshape(-1, 3), np.repeat(k, 3))
    for a, b in G:
        P.add(a, b, GLASS)
    drop(o)
    for c in cuts:
        drop(c)


def both(P, fn):
    q = Part()
    fn(q)
    P.merge(q.mirror())


def heli(hawk, lod):
    hi = lod == 0
    P = Part()
    cars.COARSE = 1 if hi else 3

    def f(x, y, z):
        c = ell(x, y, z, (0, 1.42, .95), (1.02, 1.03, 2.05))
        c = smin(c, ell(x, y, z, (0, 1.55, -.7), (.92, .92, 1.55)), .5)
        c = smin(c, box(x, y, z, (0, 2.42, -.55), (.42, .26, 1.05), .22), .22)
        c = smin(c, cone(x, y, z, (0, 1.72, -1.6), (0, 2.02, -5.7), .42, .13), .45)
        c = smax(c, .52 - y, .16)
        fin = np.maximum(np.maximum(np.abs(x) - .045, np.abs(z + 5.75 + (y - 2.1) * .55) - .34 + np.abs(y - 2.4) * .12), np.abs(y - 2.5) - .85)
        c = smin(c, fin, .06)
        st = np.maximum(np.maximum(np.abs(y - 1.96) - .03, np.abs(z + 4.6) - .2 + np.abs(x) * .06), np.abs(x) - .95)
        return smin(c, st, .05)

    def shell(x, y, z):
        d = f(x, y, z)
        return np.maximum(d, -smax(smax(d + .05, .68 - y, .03), np.maximum(-1.15 - z, y - 2.2), .03)) if lod < 2 else d
    nose = rounded([(2.96, 1.05), (3.2, 1.3), (3.0, 2.0), (1.6, 2.44), (1.02, 2.28), (1.32, 1.3), (1.9, 1.02)], .1)
    door = rounded([(1.02, 1.18), (.93, 2.1), (.1, 2.14), (.06, 1.18)], .1)
    back = rounded([(-.06, 1.2), (-.02, 2.12), (-.72, 2.04), (-.86, 1.32)], .12)
    chin = rounded([(1.75, .62), (2.62, .8), (2.72, .92), (1.7, .92)], .05)
    cut = [prism(nose, 'x', -1.6, 1.6)] + [prism(g, 'x', *r) for g in (door, back) for r in ((.35, 1.6), (-1.6, -.35))] if lod < 2 else []
    if lod == 0:
        cut += [prism(chin, 'x', .12, 1.6), prism(chin, 'x', -1.6, -.12)]

    def kf(c, n):
        k = np.full(len(c), PAINT)
        k[c[:, 1] < .66] = BLACK
        k[(np.abs(c[:, 0]) < .3) & (c[:, 1] > 2.3) & (c[:, 2] > .1) & (n[:, 2] > .5)] = GLOSS
        k[(c[:, 2] < -5.2) & (c[:, 1] > 3.0)] = WHITE
        if lod == 2:
            for g in (nose, door, back):
                k[(cars.poly2(c[:, 2].astype(F), c[:, 1].astype(F), g) < 0)] = GLASS
        return k
    skin(P, f, shell, (-1.15, .4, -6.5), (1.15, 3.5, 3.15), .02 if lod < 2 else .05, [15000, 3400, 800][lod], cut, kf)
    # 起落橇
    seg = [10, 6, 4][lod]
    both(P, lambda q: tube(q, [(1.08, .06, -1.6), (1.08, .05, 1.9), (1.08, .09, 2.3), (1.08, .22, 2.6), (1.08, .4, 2.75)], .042, GLOSS, seg))
    for z in (1.25, -.75):
        both(P, lambda q: tube(q, [(0, .56, z), (.5, .54, z), (.85, .38, z), (1.08, .07, z)], .036, GLOSS, seg))
    lathe(P, [(0, .62), (.05, .6), (.07, .35), (.11, .2), (.16, .0), (.17, -.25)], CHROME, (0, 2.62, -.2), n=[20, 12, 6][lod])
    if lod < 2:
        lathe(P, [(.09, .0), (.13, -.02), (.14, -.1), (.12, -.4)], CHROME, (.24, 2.5, -1.62), (-.35, np.pi, 0), n=14, axis='z')
        lathe(P, [(.09, .0), (.13, -.02), (.14, -.1), (.12, -.4)], CHROME, (-.24, 2.5, -1.62), (-.35, np.pi, 0), n=14, axis='z')
        both(P, lambda q: [strip(q, f, g, 'x', 1.6, .2, .035, GLOSS, .001, True) for g in (door, back)])
        strip(P, f, nose, 'x', 1.6, 0, .04, GLOSS, .001, True)
        strip(P, f, nose, 'x', -1.6, 0, .04, GLOSS, .001, True)
        strip(P, f, [(0, y) for y in np.linspace(1.06, 2.3, 16)], 'z', 3.4, .6, .05, GLOSS, .001, False, .06, .012)
        both(P, lambda q: [strip(q, f, rounded([(1.12, .74), (.98, 2.22), (.02, 2.26), (-.02, .74)], .12), 'x', 1.6, .1, .012, GAP, .002, True), strip(q, f, rounded([(-.03, .74), (.0, 2.24), (-.82, 2.16), (-.98, .8)], .14), 'x', 1.6, .1, .012, GAP, .002, True),
                                   strip(q, f, [(2.4, 1.02), (-3.4, 1.5)], 'x', 1.6, 0, .05, WHITE, .002)])
        both(P, lambda q: rbox(q, .025, .03, .14, CHROME, (1.005, 1.12, .18), r=.01, seg=1))
        # 舱内
        for x in (.42, -.42):
            for z in (.6, -.3):
                cars.seat(P, x * (1 if z > 0 else .85), .80 if z > 0 else .92, z, .46, .9)
        rbox(P, 1.1, .34, .3, INT, (0, 1.05, 1.85), (-.3, 0, 0), .08, 3, taper=(.8, .7))
        for x in (-.32, 0, .32):
            rbox(P, .26, .17, .01, SCREEN, (x, 1.13, 1.69), (-.3, 0, 0), .01, 1)
        for x in (.42, -.42):
            tube(P, [(x, .72, 1.05), (x, .98, 1.12), (x, 1.12, 1.06)], [.016, .016, .024], GLOSS, 6)
        rbox(P, .2, .3, 1.2, INT, (0, .85, .75), r=.04)
    lathe(P, [(0, .03), (.1, .02), (.12, 0), (.12, -.1)], HEAD, (0, .6, 2.25), (.5, 0, 0), n=14, axis='z')
    rbox(P, .08, .08, .1, RED, (0, 3.36, -6.4), r=.03)
    if hawk:
        lathe(P, [(0, .02), (.13, .01), (.15, -.02), (.16, -.2), (.1, -.26)], GLOSS, (0, .4, 1.75), n=18, axis='z')
        lathe(P, [(0, .03), (.12, .024)], HEAD, (0, .4, 1.75), n=18, axis='z')
        tube(P, [(0, .62, 1.6), (0, .45, 1.62)], .05, BLACK, 8)
    return P


def boat(lod):
    P = Part()
    cars.COARSE = 1 if lod == 0 else 3
    W = 1.15
    hw = curve([(3.32, .03), (3.15, .30), (2.8, .56), (2.2, .84), (1.4, 1.05), (.5, 1.13), (-.6, 1.15), (-2, 1.13), (-3.05, 1.08)])
    sheer = curve([(3.32, 1.06), (2.6, .93), (1.6, .80), (.4, .70), (-1, .66), (-3.05, .66)])
    keel = curve([(3.32, .72), (3.1, .40), (2.7, .08), (2.0, -.2), (1.0, -.37), (0, -.42), (-3.05, -.42)])

    def f(x, y, z):
        ax = np.abs(x)
        w, s, k = hw(z), sheer(z), keel(z)
        t = np.clip((y - k) / (s - k), 0, 1.1)
        ch = .46  # 折角线
        side = w * np.where(t < ch, (t / ch) ** .9 * .86, .86 + .02 * step(ch, ch + .03, t) + .12 * step(ch, 1, t))
        d = (ax - side) * .75
        d = smax(d, (y - s - .05 * (1 - (ax / (w + .01)) ** 2)) * .95, .05)
        d = smax(d, -3.05 - z - .08 * (y - .3), .04)
        d = np.maximum(d, z - 3.33)
        return d + .008 * bump(t, .72, .03)

    def pit(x, y, z):  # 敞开的座舱
        w = hw(z) - .2
        d = np.maximum(np.maximum(np.abs(x) - w, .28 - y), np.maximum(z - 1.15, -2.72 - z))
        return d

    def shell(x, y, z):
        return smax(f(x, y, z), -pit(x, y, z), .05)

    def kf(c, n):
        k = np.full(len(c), PAINT)
        x, y, z = c.T
        s, b = sheer(z), keel(z)
        t = (y - b) / (s - b)
        k[(t < .44) & (n[:, 1] < .5)] = WHITE
        k[(n[:, 1] > .75) & (y > .5)] = WOOD if lod < 2 else WHITE
        return k
    skin(P, f, shell, (-1.25, -.5, -3.2), (1.25, 1.2, 3.4), .02 if lod < 2 else .05, [12000, 3200, 700][lod], [], kf, WHITE, split=prism([(z, float(keel(z)) + .44 * float(sheer(z) - keel(z))) for z in np.linspace(3.45, -3.3, 40)] + [(-3.3, -1), (3.45, -1)], 'x', -1.6, 1.6))
    both(P, lambda q: strip(q, f, [(z, float(keel(z)) + .46 * float(sheer(z) - keel(z))) for z in np.linspace(3.1, -3.0, 40)], 'x', 1.5, 0, .05, GLOSS, .002))
    seg = [8, 6, 4][lod]
    rail = [(z, float(hw(z)) - .05) for z in np.linspace(3.2, -2.9, 24 if lod == 0 else 10)]
    both(P, lambda q: tube(q, [(x + .035, float(sheer(z)) - .015, z) for z, x in rail], .022, CHROME, seg))
    if lod < 2:
        bow = [(z, max(.05, float(hw(z)) - .1)) for z in np.linspace(3.18, 1.7, 10)]
        both(P, lambda q: [tube(q, [(x, float(sheer(z)) + .22 - .1 * step(2, 1.7, z), z) for z, x in bow] + [(bow[-1][1], float(sheer(1.65)), 1.65)], .013, CHROME, 6)] + [tube(q, [(x, float(sheer(z)), z), (x, float(sheer(z)) + .21, z)], .011, CHROME, 5) for z, x in bow[2:9:3]])
        for z in np.linspace(1.5, 2.6, 3):
            strip(P, lambda x, y, zz: f(x, y, zz), [(x, z) for x in np.linspace(-.3, .3, 9)], 'y', 1.4, .2, .01, GAP)
        rbox(P, .5, .02, .5, GLOSS, (0, float(sheer(2)) + .045, 2.0), (-.1, 0, 0), .008, 2)
        for x in (.4, -.4):
            cars.seat(P, x, .27, -.35, .5, .85)
        rbox(P, 1.55, .3, .55, WHITE, (0, .42, -2.05), r=.06, seg=3)
        rbox(P, 1.55, .42, .16, WHITE, (0, .72, -2.36), (-.15, 0, 0), .06, 3)
        rbox(P, 1.6, .4, .3, INT, (0, .62, .95), (-.25, 0, 0), .08, 3)
        cars._wheel(P, .4, .8, .72, .17, .5)
        rbox(P, .3, .16, .012, SCREEN, (.4, .86, .85), (-.5, 0, 0), .01, 1)
        for x in (-.55, -.3):
            lathe(P, [(0, .012), (.05, .01), (.055, 0)], CHROME, (x, .84, .82), (-.5, np.pi, 0), n=14, axis='z')
        both(P, lambda q: [lathe(q, [(0, .06), (.03, .055), (.018, .03), (.03, 0)], CHROME, (.72 if z > 2 else 1.02, float(sheer(z)) + .02, z), n=10) for z in (2.2, -2.8)])
    # 弧形风挡
    n = [16, 8, 4][lod]
    a = np.linspace(-1, 1, n + 1)

    def ws(h, o):
        return np.stack([.93 * a * (1 - .06 * h), .78 + .42 * h * (1 - .25 * a ** 4), 1.28 - .75 * np.abs(a) ** 2.6 - .34 * h + o], 1)
    A, B = ws(0, 0), ws(1, 0)
    N = np.cross(np.gradient(A, axis=0), B - A)
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    N *= np.sign(N[n // 2, 2])
    q = Part()
    for i in range(n):
        j = i + 1
        for s in (1, -1):
            T = [A[i], A[j], B[j], A[i], B[j], B[i]]
            M = [N[i], N[j], N[j], N[i], N[j], N[i]]
            q.add(T if s > 0 else T[::-1], np.array(M if s > 0 else M[::-1]) * s, GLASS)
    P.merge(q)
    tube(P, B, .014, CHROME, 6)
    tube(P, A, .016, GLOSS, 6)
    # 船外机
    fm = lambda x, y, z: smin(smin(box(x, y, z, (0, .92, -3.42), (.2, .27, .3), .15), box(x, y, z, (0, .3, -3.42), (.075, .5, .15), .06), .12), box(x, y, z, (0, -.2, -3.55), (.16, .02, .26), .02), .06)
    v, t = mesh(fm, (-.35, -.4, -3.95), (.35, 1.35, -3.0), .02)
    v, t = kit.decimate(v, t, [1600, 500, 120][lod], False)
    P.add(v[t].reshape(-1, 3), normals(fm, v, .003)[t].reshape(-1, 3), GLOSS)
    rbox(P, .3, .2, .16, BLACK, (0, .5, -3.14), r=.03)
    lathe(P, [(0, -.16), (.055, -.1), (.07, 0), (.06, .2), (0, .3)][::-1], GLOSS, (0, -.42, -3.5), n=12, axis='z')
    tube(P, [(0, -.1, -3.5), (0, -.44, -3.5)], .05, GLOSS, 8)
    for i in range(3):
        rbox(P, .09, .2, .012, ALU, (.13 * np.sin(i * 2.094), -.42 + .13 * np.cos(i * 2.094), -3.66), (0, 0, -i * 2.094), .004, 1)
    both(P, lambda q: lathe(q, [(0, .01), (.05, .008), (.055, -.04)], HEAD, (.36, .82, 2.9), (0, .5, 0), n=12, axis='z'))
    return P


def rotor(lod):
    P = Part()
    n = 9 if lod == 0 else 3
    for i in range(4):
        q = Part()
        X = np.linspace(.35, 4.65, n)
        prof = [(.13, 0), (.1, .022), (0, .03), (-.13, .008), (-.13, .002), (0, -.012), (.1, -.012)]
        R = [np.array([(c * (1 if x < 4.4 else .75), y + .10 * (x / 4.6) ** 2 * .6 - c * .10 * (1 - x / 6), x) for c, y in prof]) for x in X]
        for u, v in zip(R, R[1:]):
            for j in range(len(prof)):
                a, b, c, d = u[j], v[j], v[(j + 1) % len(prof)], u[(j + 1) % len(prof)]
                m = np.cross(b - a, d - a)
                m /= np.linalg.norm(m)
                if m[1] * (1 if j < 4 else -1) < 0 and j not in (3, 6):
                    m = -m
                    q.add([a, c, b, a, d, c], [m] * 6, GLOSS)
                else:
                    q.add([a, b, c, a, c, d], [m] * 6, GLOSS)
        q.add([R[-1][j] for j in (0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6)], np.tile((0, 0, 1), (15, 1)), AMBER)
        rbox(q, .12, .06, .5, ALU, (0, 0, .3), r=.015, seg=1)
        if lod == 0:
            tube(q, [(.12, -.12, .1), (.13, -.02, .38)], .014, CHROME, 6)
        P.merge(q, kit.mat(rot=(0, i * np.pi / 2, 0)))
    lathe(P, [(0, .1), (.08, .09), (.13, .04), (.15, -.04), (.12, -.1), (.1, -.14)], CHROME, n=20 if lod == 0 else 10)
    return P


NAMES = ['heron', 'hawk', 'ripple', 'rotor']


def bake(key):
    from bake import pack
    kit.reset()
    if key == 'rotor':
        return pack([rotor(i) for i in range(3)], key, {}, None, 24, .5)
    pack([boat(i) if key == 'ripple' else heli(key == 'hawk', i) for i in range(3)], key, {}, 0.0 if key != 'ripple' else None)
