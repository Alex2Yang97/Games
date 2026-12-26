"""曲面函数工具：用带符号距离描述形状，再转成网格。坐标和游戏一致：x 左右、y 向上、z 向前，单位米。"""
import numpy as np

F = np.float32


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * h * k * (1 / 6)


def smax(a, b, k):
    return -smin(-a, -b, k)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bump(x, c, w):
    """以 c 为中心、宽 w 的平滑鼓包，0 到 1"""
    t = np.clip(1 - np.abs(x - c) / w, 0, 1)
    return t * t * (3 - 2 * t)


def ell(x, y, z, c, r):
    """椭球（近似距离）"""
    px, py, pz = (x - c[0]) / r[0], (y - c[1]) / r[1], (z - c[2]) / r[2]
    k0 = np.sqrt(px * px + py * py + pz * pz)
    k1 = np.sqrt((px / r[0]) ** 2 + (py / r[1]) ** 2 + (pz / r[2]) ** 2) + 1e-9
    return k0 * (k0 - 1) / k1


def cone(x, y, z, a, b, ra, rb, flat=1.0, side=None):
    """两端半径不同的胶囊；flat<1 时沿 side 方向压扁"""
    a, b = np.asarray(a, F), np.asarray(b, F)
    d = b - a
    l2 = float(d @ d)
    px, py, pz = x - a[0], y - a[1], z - a[2]
    t = np.clip((px * d[0] + py * d[1] + pz * d[2]) / l2, 0, 1)
    qx, qy, qz = px - d[0] * t, py - d[1] * t, pz - d[2] * t
    if side is not None:
        s = np.asarray(side, F)
        s = s / np.linalg.norm(s)
        k = (qx * s[0] + qy * s[1] + qz * s[2]) * (1 / flat - 1)
        qx, qy, qz = qx + k * s[0], qy + k * s[1], qz + k * s[2]
    r = ra + (rb - ra) * t
    return (np.sqrt(qx * qx + qy * qy + qz * qz) - r) * (flat if side is not None else 1)


def box(x, y, z, c, h, r=0.0):
    qx, qy, qz = np.abs(x - c[0]) - h[0] + r, np.abs(y - c[1]) - h[1] + r, np.abs(z - c[2]) - h[2] + r
    o = np.sqrt(np.maximum(qx, 0) ** 2 + np.maximum(qy, 0) ** 2 + np.maximum(qz, 0) ** 2)
    return o + np.minimum(np.maximum(qx, np.maximum(qy, qz)), 0) - r


def curve(pts):
    """过点的单调平滑曲线（Fritsch–Carlson）。pts: [(x, y)…]"""
    p = np.array(sorted(pts), dtype=np.float64)
    X, Y = p[:, 0], p[:, 1]
    h = np.diff(X)
    d = np.diff(Y) / h
    m = np.zeros(len(X))
    m[0], m[-1] = d[0], d[-1]
    for i in range(1, len(X) - 1):
        if d[i - 1] * d[i] > 0:
            w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])

    def f(x):
        x = np.asarray(x, np.float64)
        q = np.clip(x, X[0], X[-1])
        i = np.clip(np.searchsorted(X, q, side='right') - 1, 0, len(h) - 1)
        t = (q - X[i]) / h[i]
        t2, t3 = t * t, t * t * t
        v = Y[i] * (2 * t3 - 3 * t2 + 1) + m[i] * h[i] * (t3 - 2 * t2 + t) + Y[i + 1] * (3 * t2 - 2 * t3) + m[i + 1] * h[i] * (t3 - t2)
        return v.astype(F)

    def g(x):
        return ((f(np.asarray(x) + 0.004) - f(np.asarray(x) - 0.004)) / 0.008).astype(F)

    f.d = g
    return f


def poly2(px, py, P):
    """二维多边形距离，内部为负"""
    P = np.asarray(P, F)
    d = np.full(px.shape, 1e9, F)
    s = np.ones(px.shape, F)
    n = len(P)
    for i in range(n):
        a, b = P[i], P[i - 1]
        ex, ey = b[0] - a[0], b[1] - a[1]
        wx, wy = px - a[0], py - a[1]
        t = np.clip((wx * ex + wy * ey) / (ex * ex + ey * ey + 1e-12), 0, 1)
        d = np.minimum(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2)
        c1, c2, c3 = py >= a[1], py < b[1], ex * wy > ey * wx
        s = np.where((c1 & c2 & c3) | (~c1 & ~c2 & ~c3), -s, s)
    return s * np.sqrt(d)


def grad(f, p, e=0.0015):
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    g = np.stack([f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)], 1) / (2 * e)
    return g.astype(F)


def normals(f, p, e=0.0015):
    g = grad(f, p, e)
    return g / (np.linalg.norm(g, axis=1, keepdims=True) + 1e-9)


def project(f, p, n=4, e=0.0015, lim=0.02):
    """把点拉回曲面"""
    p = p.astype(F).copy()
    for _ in range(n):
        g = grad(f, p, e)
        l2 = (g * g).sum(1) + 1e-6
        s = np.clip(f(p[:, 0], p[:, 1], p[:, 2]) / l2, -lim, lim)
        p -= g * s[:, None]
    return p


def mesh(f, lo, hi, h, lip=1.6, fix=True):
    """稀疏求值 + surface nets。返回 (顶点, 四边形)"""
    lo, hi = np.asarray(lo, F), np.asarray(hi, F)
    B = 8
    nb = np.ceil((hi - lo) / h / B).astype(int)
    N = nb * B + 1
    ax = [lo[i] + np.arange(N[i], dtype=F) * h for i in range(3)]
    c = [lo[i] + (np.arange(nb[i], dtype=F) + 0.5) * B * h for i in range(3)]
    C = np.stack(np.meshgrid(*c, indexing='ij'), -1).reshape(-1, 3)
    fc = f(C[:, 0], C[:, 1], C[:, 2])
    act = np.abs(fc) < h * B * 0.87 * lip
    D = np.where(np.repeat(np.repeat(np.repeat(fc.reshape(nb), B, 0), B, 1), B, 2) < 0, F(-1), F(1))
    D = np.pad(D, ((0, 1),) * 3, mode='edge')
    mask = np.repeat(np.repeat(np.repeat(act.reshape(nb), B, 0), B, 1), B, 2)
    mask = np.pad(mask, ((0, 1),) * 3, mode='edge')
    for a in range(3):  # 块的边界两侧都要算
        mask |= np.roll(mask, 1, a)
    idx = np.argwhere(mask)
    for i in range(0, len(idx), 2_000_000):
        q = idx[i:i + 2_000_000]
        D[q[:, 0], q[:, 1], q[:, 2]] = f(ax[0][q[:, 0]], ax[1][q[:, 1]], ax[2][q[:, 2]])
    S = D < 0
    s = S.astype(np.int8)
    cnt = sum(s[i:N[0] - 1 + i, j:N[1] - 1 + j, k:N[2] - 1 + k] for i in (0, 1) for j in (0, 1) for k in (0, 1))
    cell = np.argwhere((cnt > 0) & (cnt < 8))
    vid = np.full(tuple(N - 1), -1, np.int32)
    vid[cell[:, 0], cell[:, 1], cell[:, 2]] = np.arange(len(cell))
    acc, w = np.zeros((len(cell), 3), F), np.zeros(len(cell), F)
    for a in range(3):
        o1, o2 = [i for i in range(3) if i != a]
        for u in (0, 1):
            for v in (0, 1):
                p = cell.copy()
                p[:, o1] += u
                p[:, o2] += v
                q = p.copy()
                q[:, a] += 1
                d0, d1 = D[tuple(p.T)], D[tuple(q.T)]
                m = (d0 < 0) != (d1 < 0)
                t = np.where(m, d0 / np.where(m, d0 - d1, 1), 0)
                pt = p.astype(F)
                pt[:, a] += t
                acc += pt * m[:, None]
                w += m
    V = lo + acc / w[:, None] * h
    Q = []
    for a in range(3):
        o1, o2 = (a + 1) % 3, (a + 2) % 3
        sl0, sl1 = [slice(None)] * 3, [slice(None)] * 3
        sl0[a], sl1[a] = slice(0, -1), slice(1, None)
        ch = np.argwhere(S[tuple(sl0)] != S[tuple(sl1)])
        ch = ch[(ch[:, o1] > 0) & (ch[:, o2] > 0) & (ch[:, o1] < N[o1] - 1) & (ch[:, o2] < N[o2] - 1)]
        inside = S[tuple(ch.T)]
        r = []
        for u, v in ((1, 1), (0, 1), (0, 0), (1, 0)):
            t = ch.copy()
            t[:, o1] -= u
            t[:, o2] -= v
            r.append(vid[tuple(t.T)])
        q = np.stack(r, 1)
        q[~inside] = q[~inside][:, ::-1]
        Q.append(q)
    Q = np.concatenate(Q)
    return (project(f, V, 3, h * 0.25, h) if fix else V), Q[(Q >= 0).all(1)]
