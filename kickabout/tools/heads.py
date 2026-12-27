"""头、手和头发的形状函数（沿用 Vesper Bay 的雕刻），身高 1.78 米，面朝 +z，左手在 +x。"""
import numpy as np

from sdf import F, box, bump, cone, ell, smax, smin, step


# ---- 头 ----
def head(s):
    J, N, Bk, m, L = s['jaw'], s['nose'], s['brow'], s['sex'], s.get('lips', 1.0)

    def f(x, y, z):
        ax = np.abs(x)
        d = ell(x, y, z, (0, 1.688, -.012), (.0765, .090, .097))
        d = smin(d, ell(x, y, z, (0, 1.632, .020), (.0580, .085, .074)), .03)
        d = smin(d, ell(ax, y, z, (.0350 * J, 1.600, .000), (.0175, .029, .032)), .028)  # 下颌角
        d = smin(d, cone(ax, y, z, (.0375 * J, 1.588, .006), (.0125 * J, 1.5655, .0620), .0135, .0150), .026)  # 下颌骨：从耳下连到下巴
        d = smin(d, ell(ax, y, z, (0, 1.5645, .0690), (.0190 * J, .0150, .0170)), .030)  # 下巴
        d = smin(d, ell(ax, y, z, (.040, 1.633, .052), (.021, .015, .021)), .036)  # 颧骨
        d = smin(d, ell(ax, y, z, (.023, 1.675, .076), (.024, .008, .0105 + .003 * Bk)), .024)  # 眉弓
        d = smin(d, ell(x, y, z, (0, 1.602, .0740), (.031, .025, .0165)), .026)  # 口轮
        d = smax(d, -ell(ax, y, z, (.030, 1.655, .103), (.0175, .0115, .0125)), .016)  # 眼窝
        # 鼻
        q = cone(x, y, z, (0, 1.668, .087), (0, 1.6290, .1030 + .004 * N), .0070, .0092 * N)
        q = smin(q, ell(x, y, z, (0, 1.6275, .1040 + .004 * N), (.0092 * N, .0080, .0078)), .006)  # 鼻头
        q = smin(q, ell(ax, y, z, (.0095 * N, 1.6235, .0975), (.0064 * N, .0056, .0086)), .009)
        d = smin(d, q, .015)
        d = smax(d, -ell(ax, y, z, (.0056 * N, 1.6170, .1020), (.0030, .0042, .0048)), .003)
        # 嘴唇
        lp = (1 if m else 1.18) * L
        d = smax(d, -cone(ax, y, z, (.0225, 1.626, .1005), (.0340, 1.598, .0860), .0016, .0010), .010)  # 法令纹
        d = smax(d, -ell(x, y, z, (0, 1.5795, .0985), (.0150, .0038, .0060)), .008)  # 唇下的凹
        up = ell(ax, y, z, (.0060, 1.6038, .0892), (.0182, .0054 * lp, .0082 * (.5 + .5 * lp)))
        lo = ell(x, y, z, (0, 1.5928, .0882), (.0190, .0066 * lp, .0085 * (.5 + .5 * lp)))
        d = smin(d, smin(up, lo, .0015), .0045)
        d = smax(d, -ell(x, y, z, (0, 1.5990 + .0009 * np.cos(ax * 160), .1015), (.0256, .0009, .0120)), .0026)
        d = smax(d, -ell(x, y, z, (0, 1.613, .1025), (.0035, .007, .0035)), .005)  # 人中
        # 眼睑：包住眼球的一层，留杏仁形开口
        ey = .0545
        lid = np.sqrt((ax - .0305) ** 2 + (y - 1.655) ** 2 + (z - .0800) ** 2) - .0138
        d = smin(d, lid, .006)
        slope = (ax - .0305) * .10
        op = ell(ax, y - slope, z, (.0305, 1.6540, .0960), (.0140, .0047 if m else .0060, .0230))
        d = smax(d, -op, .0014)
        # 耳
        ry = y - 1.648
        ea = ell(ax + ry * .06 + z * .15, y, z + ry * .18, (.0752, 1.646, -.008), (.0080, .0295, .0180))
        ea = smax(ea, -ell(ax + ry * .06 + z * .15, y, z + ry * .18, (.0837, 1.647, -.004), (.0085, .0210, .0110)), .004)
        ea = smin(ea, ell(ax, y, z, (.0772, 1.645, .0075), (.0050, .0065, .0042)), .004)
        d = smin(d, ea, .006)
        # 脖子
        r = .0465 if m else .0400
        nk = cone(x, y, z, (0, 1.40, -.020), (0, 1.58, -.012), r + .006, r)
        nk = smin(nk, cone(ax, y, z, (.052, 1.605, -.020), (.014, 1.452, .032), .009, .0075), .022)
        if m:
            nk = smin(nk, ell(x, y, z, (0, 1.514, .032), (.009, .013, .009)), .020)
        else:
            nk = smin(nk, ell(x, y, z, (0, 1.42, .0), (.10, .028, .055)), .04)
        return smin(d, nk, .012)

    def g(x, y, z):  # 胸口皮肤，领口里露出来的部分
        d = f(x, y, z)
        c = smax(s['trunk'](x, y, z, -.006), y - 1.475, .02)
        c = smin(c, cone(np.abs(x), y, z, (.012, 1.436, .040), (.085, 1.452, .016), .005, .005), .022)
        c = smax(c, np.sqrt(x * x + (z * .9) ** 2) - .092, .01)
        return smin(d, c, .03)
    return f, g


def deep(f):
    """头骨前后拉到真实比例：额头往前、后脑略收。着色器的 brow() 里有同样的换算"""
    def g(x, y, z):
        k, q = step(1.530, 1.585, y), z + .012
        return f(x, y, z * (1 - k) + k * (np.where(q > 0, q / 1.175, q / .94) - .012))
    return g


def blank(s):
    """没有五官的头：脸的正面随后按扫描合成的半径图推出来，耳朵单独贴"""
    J, m = s['jaw'], s['sex']

    def f(x, y, z):
        ax = np.abs(x)
        d = ell(x, y, z, (0, 1.688, -.012), (.0750, .090, .097))
        d = smin(d, ell(x, y, z, (0, 1.632, .018), (.0580, .085, .074)), .03)
        d = smin(d, ell(ax, y, z, (.0400 * J, 1.600, .000), (.0190, .031, .034)), .028)
        d = smin(d, cone(ax, y, z, (.0400 * J, 1.590, .004), (.0150 * J, 1.5655, .0560), .0145, .0150), .026)
        d = smin(d, ell(ax, y, z, (0, 1.5650, .0600), (.0190 * J, .0150, .0170)), .030)
        r = .0480 if m else .0400
        nk = cone(x, y, z, (0, 1.40, -.020), (0, 1.58, -.012), r + .006, r)
        nk = smin(nk, cone(ax, y, z, (.052, 1.605, -.020), (.014, 1.452, .032), .009, .0075), .022)
        nk = smin(nk, ell(x, y, z, (0, 1.514, .032), (.009, .013, .009)), .020) if m else smin(nk, ell(x, y, z, (0, 1.42, .0), (.10, .028, .055)), .04)
        return smin(d, nk, .014)
    return deep(f)


class Face:
    """tools/faces.npz：由五个真人扫描混合出来的脸。标准坐标 → 实际形状"""
    C = np.array([0, 1.625, 0.])
    YA = np.array([-.180, -.150, -.119, -.105, -.070, 0, .022, .060, .122])
    YB = np.array([1.480, 1.508, 1.5445, 1.561, 1.599, 1.655, 1.6745, 1.709, 1.778])

    def __init__(self, D, h, f):
        self.R, self.V, self.E, self.M = D[h + '_R'].astype(float), D[h + '_V'] / 255, D[h + '_E'].astype(float), D['M'].astype(float)
        self.D = D
        # 光头在每个方向上的半径；扫描比它多出来的部分往外平滑地延伸，免得额头、下颌出台阶
        n = 256
        v, u = np.mgrid[0:n, 0:n]
        az, el = np.radians(((u + .5) / n * 2 - 1) * 125).ravel(), np.radians(65 - (v + .5) / n * 140).ravel()
        d = np.stack([np.cos(el) * np.sin(az), np.sin(el), np.cos(el) * np.cos(az)], 1)
        r = np.full(len(d), .13)
        for _ in range(60):
            q = (self.C + d * r[:, None]).astype(F)
            r = np.clip(r - np.clip(f(*q.T), -.004, .004) * .8, .03, .2)
        r = r.reshape(n, n)
        V = self.V.reshape(n, 2, n, 2).mean((1, 3))
        R = (self.R * self.V).reshape(n, 2, n, 2).mean((1, 3)) / np.maximum(V, 1e-4)
        dl = np.where(V > .02, R - r, 0)

        def blur(a, s):
            k = np.exp(-.5 * (np.arange(-3 * s, 3 * s + 1) / s) ** 2)
            for ax in (0, 1):
                a = np.apply_along_axis(lambda x: np.convolve(np.pad(x, 3 * s, mode='edge'), k, 'valid'), ax, a)
            return a
        w0 = np.clip(V * 1.5 - .5, 0, 1)
        ex = blur(dl * w0, 9) / (blur(w0, 9) + .35 * 9)
        self.X = np.repeat(np.repeat(ex, 2, 0), 2, 1)
        # 相对光头鼓出多少：五官处照扫描，额头、太阳穴、脸颊和下颌把扫描的碎面和接缝的棱磨平，不然斜光一照像伤疤
        N = 512
        v, u = np.mgrid[0:N, 0:N]
        A, L = ((u + .5) / N * 2 - 1) * 125, 65 - (v + .5) / N * 140
        g = np.clip((np.arange(N) + .5) / 2 - .5, 0, n - 1)
        i = np.minimum(g.astype(int), n - 2)
        t = g - i
        up = lambda T: (lambda q: q[:, i] * (1 - t) + q[:, i + 1] * t)(T[i] * (1 - t)[:, None] + T[i + 1] * t[:, None])
        r5 = up(r)
        G = np.where(self.V > 0, (self.R - r5) * self.V, 0) + up(ex) * step(100, 78, np.abs(A)) * step(-66, -52, L) * (1 - self.V)
        wd = 31 + 10 * step(-6, 8, L)
        keep = step(1.0, .72, np.sqrt((A / wd) ** 2 + np.where(L > 2, (L - 2) / 36, (L - 2) / 47) ** 2))
        self.G = G * keep + blur(G, 20) / (np.exp(-.5 * (np.arange(-60, 61) / 20) ** 2).sum() ** 2) * (1 - keep)
        a, e = np.degrees(az).reshape(n, n), np.degrees(el).reshape(n, n)
        self.dbg = (r, R, V, ex)
        an = np.array([(0, .13, -.02), (0, .06, -.14), (0, -.06, -.12), (.085, .05, -.09), (-.085, .05, -.09), (.078, -.01, -.085), (-.078, -.01, -.085), (.05, -.155, -.06), (-.05, -.155, -.06), (0, -.16, -.03), (0, -.16, -.15)])
        A, B = np.r_[self.M, an], np.r_[D[h + '_L'].astype(float), an]
        n = len(A)
        P = np.c_[np.ones(n), A]
        self.A, self.W = A, np.linalg.solve(np.block([[np.linalg.norm(A[:, None] - A[None], axis=2) + np.eye(n) * 1e-4, P], [P.T, np.zeros((4, 4))]]), np.r_[B - A, np.zeros((4, 3))])

    @staticmethod
    def angles(p):
        d = p - Face.C
        r = np.linalg.norm(d, axis=1) + 1e-9
        return np.degrees(np.arctan2(d[:, 0], d[:, 2])), np.degrees(np.arcsin(np.clip(d[:, 1] / r, -1, 1))), r, d / r[:, None]

    def push(self, p):  # 沿着从头中心出发的方向，把光头推成脸
        az, el, r, d = self.angles(p.astype(float))
        u, v = (az / 125 + 1) * 256 - .5, (65 - el) / 140 * 512 - .5
        ok = (u > 1) & (u < 510) & (v > 1) & (v < 510)
        u, v = np.clip(u, 1, 509), np.clip(v, 1, 509)
        i, j = u.astype(int), v.astype(int)
        a, b = u - i, v - j

        def tap(T):
            return (T[j, i] * (1 - a) + T[j, i + 1] * a) * (1 - b) + (T[j + 1, i] * (1 - a) + T[j + 1, i + 1] * a) * b
        return self.C + d * (r + tap(self.G) * ok)[:, None]

    def eye(self, az, el):  # 眼球表面
        t = np.clip((np.abs(az) - 10.5) / 18.6, 0, 1)
        m = 18.1 + .8 * t
        up, lo = m + 2.5 * np.sin(np.pi * t ** .92).clip(0) ** .72, m - 3.65 * np.sin(np.pi * t ** 1.08).clip(0) ** .80
        out = np.maximum(np.maximum(el - up, lo - el), 0) + np.maximum(np.abs(np.abs(az) - 19.8) - 9.3, 0)
        a, b = (np.clip(np.abs(az), 11, 28.6) - 19.8) / 10, (np.clip(el, lo, up) - 18) / 5
        r = np.stack([np.ones_like(a), a, b, a * a, b * b, a * b], -1) @ self.E - .0007 - .0034 * np.minimum(out, 1.2)  # 眼睑外的部分往里收，减面以后也不会从眼皮里戳出来
        A, L = np.radians(az), np.radians(el)
        return self.C + np.stack([np.cos(L) * np.sin(A) * r, np.sin(L) * r, np.cos(L) * np.cos(A) * r], -1)

    def shape(self, p):  # 标准坐标 → 真实比例，再按这张脸的五官位置微调；脖子以下不动
        p = p.astype(float)
        kx = 1 + .047 * step(1.500, 1.560, p[:, 1])
        X, Y, x = self.YB, self.YA, p[:, 1]
        h = np.diff(X)
        d = np.diff(Y) / h
        m = np.r_[d[0], 2 * d[:-1] * d[1:] / (d[:-1] + d[1:]), d[-1]]
        i = np.clip(np.searchsorted(X, x) - 1, 0, len(h) - 1)
        t = (x - X[i]) / h[i]
        y = Y[i] * (2 * t ** 3 - 3 * t * t + 1) + m[i] * h[i] * (t ** 3 - 2 * t * t + t) + Y[i + 1] * (3 * t * t - 2 * t ** 3) + m[i + 1] * h[i] * (t ** 3 - t * t)
        y = np.where(x < X[0], Y[0] + (x - X[0]) * d[0], np.where(x > X[-1], Y[-1] + (x - X[-1]), y))
        q = np.stack([p[:, 0] * kx, y, p[:, 2] - .083], 1)
        o = np.empty_like(q)
        for a in range(0, len(q), 40000):
            z = q[a:a + 40000]
            n = len(self.A)
            o[a:a + 40000] = z + np.linalg.norm(z[:, None] - self.A[None], axis=2) @ self.W[:n] + np.c_[np.ones(len(z)), z] @ self.W[n:]
        o += [0, 1.655 + .008, .083]
        w = step(1.485, 1.540, x)[:, None]
        return (p * (1 - w) + o * w).astype(F)


# ---- 手 ----
def hand(k=1.0):
    P = (.2515, .872, .008)

    def f(x, y, z):
        x, y, z = (x - P[0]) / k + P[0], (y - .93) / k + .93, (z - P[2]) / k + P[2]
        d = cone(x, y, z, (.2505, .955, .001), (.2520, .905, .004), .0255, .0235, .78, (1, 0, 0))
        d = smin(d, box(x, y, z, (.2520, .868, .008), (.0135, .036, .0385), .0125), .02)
        d = smin(d, ell(x, y, z, (.2450, .885, .030), (.014, .026, .016)), .012)  # 拇指根
        fing = [(-.0245, .0078, .048, .0), (-.0065, .0088, .060, .004), (.0135, .0090, .066, .005), (.0330, .0086, .058, .002)]
        o = None
        for zo, r, l, dn in fing:
            z0 = P[2] + zo - .004
            a = (.2525, .838 - dn, z0)
            b = (.2480, .838 - dn - l * .52, z0 + zo * .04)
            c = (.2330, .838 - dn - l * .95, z0 + zo * .02)
            e = (.2170, .838 - dn - l * 1.16, z0)
            q = smin(cone(x, y, z, a, b, r * 1.04, r * .96), smin(cone(x, y, z, b, c, r * .96, r * .84), cone(x, y, z, c, e, r * .84, r * .70), .003), .003)
            o = q if o is None else smin(o, q, .0022)
        d = smin(d, o, .008)
        th = smin(cone(x, y, z, (.2440, .892, .036), (.2360, .858, .0585), .0115, .0100), cone(x, y, z, (.2360, .858, .0585), (.2270, .832, .0620), .0100, .0080), .004)
        return smin(d, th, .010) * k
    return f


# ---- 头发 ----
def hair(kind, m, soft=1.0):
    def cap_(x, y, z, o):
        d = ell(x, y, z, (0, 1.690, -.014), (.0775 + o, .092 + o * 1.1, .0985 + o))
        return smin(d, ell(x, y, z, (0, 1.628, -.036), (.056 + o * .5, .056, .045 + o * .4)), .035)  # 后颈处贴着头皮收窄

    def face(x, y, z, top=1.738, side=.070, low=1.50):  # 露出脸的范围
        ax = np.abs(x)
        q = box(x, y, z, (0, (top + low) / 2, .115), (side, (top - low) / 2, .085), .045)
        e = box(ax, y, z, (.085, 1.62, .012), (.030, .052, .026), .02)  # 耳边
        return smin(q, e, .02)

    def thin(x, y, z, o, top, side=.070):  # 越靠近发际线越薄，免得像戴着头盔
        return .0012 + (o - .0012) * step(.002, .034, face(x, y, z, top, side) + .03 * step(.02, -.03, z)) * step(1.575, 1.655, y)

    def st(x, y, z, a, b, c, amp):  # 发丝
        return amp * np.sin(x * a + y * b + z * c + 2.2 * np.sin(x * 60 + z * 45 + y * 30) + 1.5 * np.sin(y * 95 - x * 40))
    if kind == 'crop':
        def f(x, y, z):
            t = step(1.66, 1.76, y)
            d = cap_(x, y, z, thin(x, y, z, .004 + .016 * t, 1.742)) - .010 * bump(z, .075, .06) * t
            d = smax(d, -face(x, y, z, 1.742), .008)
            d = smax(d, 1.585 - y + np.maximum(z + .02, 0) * .7, .01)
            return d + st(x, y, z, 260, 60, 190, .0011) * (.35 + t) + .0016 * np.sin(x * 130 + z * 90) * t
    elif kind == 'part':
        def f(x, y, z):
            t = step(1.67, 1.76, y)
            d = cap_(x, y, z, thin(x, y, z, .004 + .017 * t, 1.744)) - .012 * bump(x, -.015, .06) * t * step(-.06, .05, z) + .007 * bump(x, .042, .010) * t
            d = smax(d, -face(x, y, z, 1.744), .007)
            d = smax(d, 1.585 - y + np.maximum(z + .02, 0) * .7, .01)
            return d + st(x, y, z, 120, 40, 330, .0008)
    elif kind == 'slick':
        def f(x, y, z):
            t = step(1.67, 1.76, y)
            d = cap_(x, y, z, thin(x, y, z, .004 + .010 * t, 1.748))
            d = smax(d, -face(x, y, z, 1.748), .006)
            d = smax(d, 1.580 - y + np.maximum(z + .02, 0) * .7, .01)
            return d + .0006 * np.sin(x * 420 + 1.2 * np.sin(z * 40))
    elif kind == 'curly':
        def f(x, y, z):
            t = step(1.63, 1.74, y)
            d = cap_(x, y, z, thin(x, y, z, .004 + .026 * t, 1.735, .074))
            d = smax(d, -face(x, y, z, 1.735, .074), .010)
            d = smax(d, 1.590 - y + np.maximum(z + .02, 0) * .7, .01)
            return d + .0030 * soft * (np.sin(x * 210 + 1.5 * np.sin(y * 90)) * np.sin(y * 230 + z * 50) * np.sin(z * 215 + 1.3 * np.sin(x * 80))) * (.3 + t) * 1.5
    elif kind == 'long':
        def f(x, y, z):
            t = step(1.62, 1.75, y)
            d = cap_(x, y, z, .010 + .010 * t) + .008 * bump(x, .02, .012) * step(1.72, 1.76, y)
            ax = np.abs(x)
            w = .082 + .010 * np.sin((y - 1.4) * 22)
            fall = box(x, y, z, (0, 1.52, -.052 + (1.6 - y) * -.10), (w, .155, .034), .032)
            side = cone(ax, y, z, (.076, 1.700, .018), (.094, 1.40, .034), .023, .014)
            d = smin(d, fall, .03)
            d = smin(smax(d, -face(x, y, z, 1.742, .066), .010), smax(side, -box(x, y, z, (0, 1.62, .13), (.069, .12, .085), .04), .01), .015)
            return d + .0032 * np.sin(x * 230 + z * 160 + 2.4 * np.sin(y * 17 + x * 14)) + .002 * np.sin(x * 90 + y * 22)
    elif kind == 'bob':
        def f(x, y, z):
            t = step(1.62, 1.75, y)
            d = cap_(x, y, z, .012 + .010 * t)
            ax = np.abs(x)
            q = box(x, y, z, (0, 1.605, -.030), (.092, .075, .072), .05)
            side = ell(ax, y, z, (.078, 1.600, .030), (.024, .080, .034))
            d = smin(d, smin(q, side, .03), .03)
            d = smax(d, -face(x, y, z, 1.722, .064), .010)  # 刘海
            d = smax(d, 1.535 + .10 * np.maximum(-z, 0) - y, .012)
            return d + .0028 * np.sin(x * 250 + z * 170 + 1.6 * np.sin(y * 24))
    elif kind in ('bun', 'tail'):
        def f(x, y, z):
            t = step(1.66, 1.76, y)
            d = cap_(x, y, z, thin(x, y, z, .005 + .006 * t, 1.746, .068))
            d = smax(d, -face(x, y, z, 1.746, .068), .008)
            d = smax(d, 1.572 - y + np.maximum(z + .02, 0) * .7, .012)
            g = np.sin(np.arctan2(x, y - 1.70) * 26 + z * 60)
            d = d + .0007 * g
            if kind == 'bun':
                b = ell(x, y, z, (0, 1.735, -.118), (.040, .038, .034)) + .0035 * np.sin(np.arctan2(y - 1.735, x) * 5 + np.hypot(x, y - 1.735) * 260)
                return smin(d, b, .012)
            a = smin(cone(x, y, z, (0, 1.735, -.105), (0, 1.700, -.150), .020, .026), cone(x, y, z, (0, 1.700, -.150), (0, 1.50, -.150), .028, .012), .02) + .0030 * np.sin(x * 330 + z * 200 + 1.6 * np.sin(y * 30))
            return smin(d, a, .010)
    else:  # 帽子下面露出的鬓角和后脑
        def f(x, y, z):
            d = cap_(x, y, z, .004)
            d = smax(d, -face(x, y, z, 1.76), .006)
            d = smax(d, y - 1.70, .004)
            return smax(d, 1.590 - y + np.maximum(z + .02, 0) * .7, .01) + st(x, y, z, 260, 60, 190, .0016)
    return f
