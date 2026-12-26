"""人物：按站姿雕出头、手、头发和衣服，每个造型一个文件，带三级细节和骨骼权重。身高 1.78 米，面朝 +z，左手在 +x。"""
import numpy as np

import kit
from kit import Part, lathe, rbox, rounded, tube
from sdf import F, box, bump, cone, curve, ell, mesh, normals, project, smax, smin, step

SKIN, HAIR, TOP, PANT, SHOE, EYE, DARK, ACC, METAL, SOLE, GOLD, VEST, LASH = range(13)
HIP, CHEST, HEAD, LUA, LFA, RUA, RFA, LTH, LSH, LFT, RTH, RSH, RFT = range(13)
S0, E0, W0 = (.176, 1.380, -.010), (.235, 1.14, -.020), (.250, .925, .002)

# sex: 1 男 0 女；jaw/nose/brow/wide/fat/lips/eye/age/kind 控制脸型；hair 发型；top/legs/shoe 服装
LOOK = {
    'player': dict(sex=1, age=.28, jaw=1.03, nose=1.0, brow=1.1, hair='crop', top='bomber', legs='jeans', shoe='sneaker', stub=1),
    'cop': dict(sex=1, age=.45, wide=1.03, jaw=1.12, nose=1.1, brow=1.2, hair='policecap', top='uniform', legs='cargo', shoe='boot'),
    'gang': dict(sex=1, age=.35, lips=.9, jaw=1.0, nose=1.05, brow=1.15, hair='hood', top='hoodie', legs='jogger', shoe='sneaker', stub=1),
    'm1': dict(sex=1, age=.1, lips=1.25, wide=.98, jaw=.96, nose=.95, brow=1.0, hair='curly', top='tee', legs='jeans', shoe='sneaker'),
    'm2': dict(sex=1, age=.8, eye=.86, fat=.3, jaw=1.05, nose=1.12, brow=1.0, hair='part', top='shirt', legs='chino', shoe='derby', beard=1),
    'm3': dict(sex=1, age=.55, lips=.85, jaw=1.0, nose=1.0, brow=1.05, hair='slick', top='suit', legs='chino', shoe='derby'),
    'm4': dict(sex=1, age=.35, wide=1.04, fat=.6, jaw=1.08, nose=1.1, brow=1.0, hair='cap', top='tee', legs='shorts', shoe='sneaker', stub=1),
    'f1': dict(sex=0, age=.15, kind=.3, lips=1.45, jaw=.88, nose=.82, brow=.3, hair='long', top='tee', legs='jeans', shoe='sneaker'),
    'f2': dict(sex=0, age=.2, lips=1.4, wide=.98, jaw=.85, nose=.85, brow=.3, hair='bun', top='dress', legs='dress', shoe='flat'),
    'f3': dict(sex=0, age=.3, lips=1.15, jaw=.90, nose=.88, brow=.4, hair='bob', top='bomber', legs='jeans', shoe='boot'),
    'f4': dict(sex=0, age=.15, kind=.6, wide=1.01, jaw=.87, nose=.8, brow=.3, hair='tail', top='shirt', legs='skirt', shoe='flat'),
    # 剧情人物：莫姨、阿柴、白鹭、老鲸
    'mo': dict(sex=0, age=1.0, kind=1, eye=.92, lips=1.0, fat=.45, wide=1.02, jaw=.98, nose=1.0, brow=.5, hair='bun', top='shirt', legs='chino', shoe='flat', apron=1),
    'chai': dict(sex=1, age=.2, eye=1.04, lips=1.1, jaw=.93, nose=.92, brow=.95, hair='cap', top='tee', legs='cargo', shoe='boot'),
    'egret': dict(sex=0, age=.55, lips=1.1, wide=.97, jaw=.92, nose=.92, brow=.5, hair='bob', top='bomber', legs='cargo', shoe='boot'),
    'whale': dict(sex=1, age=1.0, eye=.84, fat=1.0, wide=1.06, jaw=1.2, nose=1.22, brow=1.25, hair='slick', top='suit', legs='chino', shoe='derby', stub=1),
}
NAMES = list(LOOK) + ['pistol', 'rifle']


def seg(x, y, z, a, b, ra, rb):
    return cone(x, y, z, a, b, ra, rb)


def folds(x, y, z, k=1.0):
    """布料褶皱的底纹，约 ±1"""
    w = np.sin(x * 17 + y * 9 + 1.3) * 1.1 + np.sin(z * 21 - y * 13) * .9
    a = np.sin(y * 62 * k + x * 26 + w * 1.6)
    b = np.sin(y * 41 * k - x * 48 + z * 20 + w * 1.3 + 2.1)
    return a * .55 + b * .45


class Body:
    def __init__(self, s):
        self.s, m = s, s['sex']
        self.m = m
        if m:
            self.w = curve([(.80, .160), (.90, .163), (.98, .155), (1.08, .147), (1.2, .160), (1.31, .174), (1.38, .166), (1.425, .140), (1.46, .096), (1.495, .062), (1.54, .045)])
            self.d = curve([(.80, .110), (.92, .116), (1.02, .105), (1.12, .104), (1.25, .116), (1.34, .118), (1.41, .097), (1.46, .074), (1.495, .058), (1.54, .045)])
        else:
            self.w = curve([(.80, .168), (.90, .172), (.98, .155), (1.09, .124), (1.2, .136), (1.31, .152), (1.38, .150), (1.425, .118), (1.46, .076), (1.495, .050), (1.54, .040)])
            self.d = curve([(.80, .115), (.92, .118), (1.02, .098), (1.12, .088), (1.25, .100), (1.34, .102), (1.41, .083), (1.46, .062), (1.495, .049), (1.54, .040)])
        self.c = curve([(.80, -.008), (.95, -.010), (1.1, .002), (1.25, .004), (1.36, -.006), (1.46, -.014), (1.52, -.012)])
        self.r = (.052, .045, .032) if m else (.041, .036, .026)

    def trunk(self, x, y, z, off=0.0):
        w, d = self.w(y) + off, self.d(y) + off
        q = 2.35
        u = np.abs(x) / w
        v = np.abs(z - self.c(y)) / d
        n = (u ** q + v ** q + 1e-6) ** (1 / q)
        o = (n - 1) * np.minimum(w, d) * .95
        ax = np.abs(x)
        if self.m:
            o = smin(o, ell(ax, y, z, (.074, 1.325, .070), (.078, .058, .050 + off)), .05)
        else:
            o = smin(o, ell(ax, y, z, (.067, 1.278, .076), (.060, .058, .056 + off)), .035)
        o = smin(o, ell(ax, y, z, (.078, 1.345, -.075), (.07, .08, .045 + off)), .05)  # 肩胛
        o = smin(o, ell(ax, y, z, (.062, .90, -.070), (.078, .085, .068 + off)), .05)  # 臀
        return o

    def arm(self, x, y, z, off=0.0, k=1.0):
        ax = np.abs(x)
        a, b, c = [r * k + off for r in self.r]
        d = smin(seg(ax, y, z, S0, E0, a, b), seg(ax, y, z, E0, W0, b, c), .03)
        d = smin(d, ell(ax, y, z, (.184, 1.352, -.010), (.056 * (1 if self.m else .82) + off * .8, .074 + off * .4, .058 * (1 if self.m else .85) + off * .8)), .03)  # 三角肌
        if self.m:
            d = smin(d, ell(ax, y, z, (.214, 1.255, .012), (.036 + off, .07, .036 + off)), .03)  # 肱二头肌
        return smin(d, ell(ax, y, z, (.240, 1.075, -.006), (.040 * (1 if self.m else .82) * k + off, .075, .042 * (1 if self.m else .82) * k + off)), .03)

    def leg(self, x, y, z, off=0.0, a=.088, k=.058, h=.050):
        ax = np.abs(x)
        d = smin(seg(ax, y, z, (.092, .90, -.004), (.100, .50, .010), a + off, k + off), seg(ax, y, z, (.100, .50, .010), (.100, .09, -.014), k + off, h + off), .03)
        return smin(d, ell(ax, y, z, (.100, .36, -.022), ((k + h) / 2 + .002 + off, .12, (k + h) / 2 + .006 + off)), .03)


# ---- 头 ----
def line(x, y, z, pts, r):  # 沿折线的细管，用来刻皮肤上的沟和耳朵上的棱
    d = seg(x, y, z, pts[0], pts[1], r, r)
    for a, b in zip(pts[1:-1], pts[2:]):
        d = np.minimum(d, seg(x, y, z, a, b, r, r))
    return d


def head(s):
    J, N, Bk, m = s['jaw'], s['nose'], s['brow'], s['sex']
    age, fat, W, lp, E = s.get('age', .25), s.get('fat', .0), s.get('wide', 1.0), s.get('lips', 1.0 if m else 1.25), s.get('eye', 1.0 if m else 1.12)

    def f(x, y, z):
        ax = np.abs(x)
        wx = ax / W
        # 颅骨和脸的大块面
        d = ell(x, y, z, (0, 1.690, -.014), (.0765 * W, .089, .098))
        d = smin(d, ell(x, y, z, (0, 1.634, .018), (.0605 * W, .085, .0745)), .03)
        d = smin(d, ell(x, y, z, (0, 1.708, .036), (.052 * W, .040, .049)), .03)  # 额头
        d = smax(d, -ell(wx, y, z, (.101, 1.690, .052), (.030, .036, .036)), .022)  # 太阳穴
        d = smin(d, cone(wx, y, z, (.0480 * J - (0 if m else .004), 1.5985, -.002), (.0165 * J, 1.5590, .055), .0125, .0140 if m else .0125), .030)  # 下颌线
        d = smin(d, ell(x, y, z, (0, 1.5612, .0655), (.0245 * J, .0150, .0190)), .024)  # 下巴
        d = smin(d, ell(wx, y, z, (.0415, 1.6350, .0490), (.0205, .0130, .0205)), .032)  # 颧骨
        d = smax(d, -ell(wx, y, z, (.0835 + .012 * fat + (0 if m else .007), 1.6000, .0560), (.0240, .0240, .0290)), .034)  # 颧骨下面凹进去
        d = smin(d, ell(ax, y, z, (.0245, 1.6765, .0780), (.0225, .0062 + .0012 * Bk, .0085 + .0032 * Bk)), .016)  # 眉弓
        d = smin(d, ell(x, y, z, (0, 1.6000, .0785), (.0290, .0245, .0165)), .024)  # 口轮
        d = smax(d, -ell(ax, y, z, (.0300, 1.6555, .1035), (.0185, .0125, .0140)), .012)  # 眼窝
        d = smax(d, -ell(ax, y, z, (.0145, 1.6600, .1010), (.0055, .0090, .0085)), .008)  # 内眼角到鼻梁的凹处
        # 鼻：鼻梁、鼻头、鼻翼、鼻小柱
        q = cone(x, y, z, (0, 1.6690, .0870), (0, 1.6330, .1035 + .004 * N), .0050 + .0010 * m, .0060 * N)
        q = smin(q, ell(ax, y, z, (.0022, 1.6272, .1062 + .004 * N), (.0086 * N, .0070, .0076)), .009)
        q = smin(q, ell(ax, y, z, (.0100 * N, 1.6228, .0975 + .001 * N), (.0058 * N, .0062, .0088)), .0075)
        q = smin(q, ell(x, y, z, (0, 1.6190, .1005), (.0042, .0036, .0100)), .006)
        d = smin(d, q, .0075)
        d = smax(d, -line(ax, y, z, [(.0118 * N, 1.6295, .1035), (.0172 * N, 1.6260, .0990), (.0175 * N, 1.6195, .0935)], .0006), .0042)  # 鼻翼沟
        d = smax(d, -ell(ax, y, z, (.0060 * N, 1.6158, .1010), (.0030, .0034, .0054)), .0026)  # 鼻孔
        # 法令纹：年纪越大越深
        d = smax(d, -line(ax, y, z, [(.0195 * N, 1.6225, .0935), (.0265, 1.6110, .0880), (.0310, 1.5960, .0800)], .0006 + .0011 * age), .0070)
        # 嘴：上唇有唇峰，下唇两瓣，嘴角收进去，下面一道颏唇沟
        up = ell(ax, y, z, (.0050, 1.60330, .0930), (.0105, .0042 * lp, .0078 * (.5 + .5 * lp)))
        up = smin(up, ell(ax, y, z, (.0130, 1.6010, .0885), (.0095, .0030 * lp, .0070)), .005)
        lo = smin(ell(ax, y, z, (.0052, 1.5937, .0920), (.0105, .0052 * lp, .0082 * (.5 + .5 * lp))), ell(ax, y, z, (.0135, 1.5958, .0875), (.0080, .0032 * lp, .0068)), .006)
        d = smin(d, smin(up, lo, .0012), .0034)
        d = smax(d, -ell(x, y, z, (0, 1.5990 + .0009 * np.cos(ax * 210), .1060), (.0240, .0009, .0112)), .0020)
        d = smax(d, -ell(ax, y, z, (.0244, 1.5987, .0900), (.0012, .0012, .0050)), .0070)  # 嘴角
        d = smax(d, -ell(x, y, z, (0, 1.6125, .1030), (.0030, .0062, .0036)), .0035)  # 人中
        d = smax(d, -ell(x, y, z, (0, 1.5815, .1010), (.0170, .0034, .0098)), .0075)  # 颏唇沟
        # 眼睑：包住眼球，留杏仁形开口；上面有双眼皮褶，下面有卧蚕
        lid = np.sqrt((ax - .0305) ** 2 + (y - 1.655) ** 2 + (z - .0800) ** 2) - .0137
        d = smin(d, lid, .0045)
        d = smin(d, ell(ax, y + (ax - .030) * .03 + .0012 * age, z, (.0305, 1.6686, .0842), (.0128, .0034, .0062)), .0065)  # 眶上的软肉
        d = smin(d, ell(ax, y, z, (.0300, 1.6448, .0862), (.0125, .0020 + .0010 * age, .0052)), .0042)
        u = ax - .0305
        op = ell(ax, y - u * .11, z, (.0305, 1.6546, .0960), (.0145, .0053 * E, .0230))
        op = smin(op, ell(ax, y, z, (.0172, 1.6530, .0905), (.0028, .0015, .0090)), .0020)  # 内眼角
        d = smax(d, -op, .0010)
        # 耳：耳廓、对耳轮、耳甲、耳屏、耳垂
        ry = y - 1.650
        ex, ez = ax + ry * .10 + z * .30, z + ry * .20
        ea = ell(ex, y, ez, (.0755 * W, 1.652, -.010), (.0070, .0300, .0178))
        ea = smin(ea, ell(ex, y, ez, (.0740 * W, 1.6300, -.0040), (.0046, .0068, .0068)), .008)
        ea = smax(ea, -ell(ex, y, ez, (.0835 * W, 1.6530, -.0095), (.0078, .0235, .0125)), .0030)
        ea = smin(ea, line(ex, y, ez, [(.0765 * W, 1.6720, -.0150), (.0785 * W, 1.6580, -.0165), (.0770 * W, 1.6400, -.0100)], .0026), .0035)
        ea = smin(ea, ell(ax, y, z, (.0745 * W, 1.6460, .0085), (.0044, .0056, .0036)), .004)
        d = smin(d, ea, .0055)
        # 脖子：斜方肌、胸锁乳突肌、喉结、锁骨窝
        r = .0505 if m else .0425
        nk = cone(x, y, z, (0, 1.40, -.024), (0, 1.58, -.016), r + .008, r)
        nk = smin(nk, cone(ax, y, z, (.022, 1.545, -.044), (.066, 1.440, -.040), .014 if m else .009, .009), .024)
        nk = smin(nk, cone(ax, y, z, (.054, 1.610, -.022), (.012, 1.446, .034), .0095, .0085), .014)
        if m:
            nk = smin(nk, ell(x, y, z, (0, 1.514, .0345), (.0085, .0120, .0110)), .012)
        nk = smax(nk, -ell(x, y, z, (0, 1.4420, .0560), (.0110, .0110, .0130)), .012)
        if not m:
            nk = smin(nk, ell(x, y, z, (0, 1.42, .0), (.10, .028, .055)), .04)
        if fat > 0:
            nk = smin(nk, ell(x, y, z, (0, 1.560, .022), (.050, .020 + .010 * fat, .040)), .03)
        return smin(d, nk, .016)

    def g(x, y, z):  # 胸口皮肤，领口里露出来的部分
        d = f(x, y, z)
        b = Body(s)
        c = smax(b.trunk(x, y, z, -.006), y - 1.475, .02)
        c = smin(c, cone(np.abs(x), y, z, (.012, 1.436, .040), (.085, 1.452, .016), .005, .005), .022)
        c = smax(c, np.sqrt(x * x + (z * .9) ** 2) - (.105 if s['top'] == 'dress' else .066), .01)
        return smin(d, c, .03)
    return f, g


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
        return smin(d, ell(x, y, z, (0, 1.625, -.048), (.060 + o * .8, .06, .052 + o * .8)), .04)

    def face(x, y, z, top=1.738, side=.070, low=1.50):  # 露出脸的范围
        ax = np.abs(x)
        q = box(x, y, z, (0, (top + low) / 2, .115), (side, (top - low) / 2, .085), .045)
        e = box(ax, y, z, (.085, 1.62, .012), (.030, .052, .026), .02)  # 耳边
        return smin(q, e, .02)

    def st(x, y, z, a, b, c, amp):  # 发丝
        return amp * np.sin(x * a + y * b + z * c + 2.2 * np.sin(x * 60 + z * 45 + y * 30) + 1.5 * np.sin(y * 95 - x * 40))
    if kind == 'crop':
        def f(x, y, z):
            t = step(1.66, 1.76, y)
            d = cap_(x, y, z, .004 + .016 * t) - .010 * bump(z, .075, .06) * t
            d = smax(d, -face(x, y, z, 1.742), .008)
            d = smax(d, 1.585 - y + np.maximum(z + .02, 0) * .7, .01)
            return d + st(x, y, z, 260, 60, 190, .0019) * (.35 + t) + .0025 * np.sin(x * 130 + z * 90) * t
    elif kind == 'part':
        def f(x, y, z):
            t = step(1.67, 1.76, y)
            d = cap_(x, y, z, .004 + .017 * t) - .012 * bump(x, -.015, .06) * t * step(-.06, .05, z) + .007 * bump(x, .042, .010) * t
            d = smax(d, -face(x, y, z, 1.744), .007)
            d = smax(d, 1.585 - y + np.maximum(z + .02, 0) * .7, .01)
            return d + st(x, y, z, 120, 40, 330, .0014)
    elif kind == 'slick':
        def f(x, y, z):
            t = step(1.67, 1.76, y)
            d = cap_(x, y, z, .004 + .010 * t)
            d = smax(d, -face(x, y, z, 1.748), .006)
            d = smax(d, 1.580 - y + np.maximum(z + .02, 0) * .7, .01)
            return d + .0020 * np.sin(x * 420 + 1.2 * np.sin(z * 40))
    elif kind == 'curly':
        def f(x, y, z):
            t = step(1.63, 1.74, y)
            d = cap_(x, y, z, .004 + .026 * t)
            d = smax(d, -face(x, y, z, 1.735, .074), .010)
            d = smax(d, 1.590 - y + np.maximum(z + .02, 0) * .7, .01)
            return d + .0050 * soft * (np.sin(x * 210 + 1.5 * np.sin(y * 90)) * np.sin(y * 230 + z * 50) * np.sin(z * 215 + 1.3 * np.sin(x * 80))) * (.3 + t) * 1.5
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
            return d + .0018 * np.sin(x * 230 + z * 160 + 2.4 * np.sin(y * 17 + x * 14)) + .002 * np.sin(x * 90 + y * 22)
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
            return d + .0015 * np.sin(x * 250 + z * 170 + 1.6 * np.sin(y * 24))
    elif kind in ('bun', 'tail'):
        def f(x, y, z):
            t = step(1.66, 1.76, y)
            d = cap_(x, y, z, .005 + .006 * t)
            d = smax(d, -face(x, y, z, 1.746, .068), .008)
            d = smax(d, 1.572 - y + np.maximum(z + .02, 0) * .7, .012)
            g = np.sin(np.arctan2(x, y - 1.70) * 26 + z * 60)
            d = d + .0010 * g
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


# ---- 权重 ----
def wt_trunk(p):
    return np.full(len(p), HIP), np.full(len(p), CHEST), step(1.00, 1.20, p[:, 1])


def wt_top(b):
    def g(p):
        x, y, z = p.T
        ax = np.abs(x)
        sel = step(-.010, .014, b.trunk(x, y, z) - b.arm(x, y, z))
        up = step(1.26, 1.36, y)
        w = sel * (1 - up) + step(.095, .205, ax) * up
        L = x > 0
        ua, fa = np.where(L, LUA, RUA), np.where(L, LFA, RFA)
        b0, b1, t = wt_trunk(p)
        lowarm = (sel > .5) & (y < 1.24)
        b0 = np.where(lowarm, ua, np.where(w > .001, CHEST, b0))
        b1 = np.where(lowarm, fa, np.where(w > .001, ua, b1))
        t = np.where(lowarm, step(1.195, 1.085, y), np.where(w > .001, w, t))
        return b0, b1, t
    return g


def wt_bare(p):  # 露出来的整条手臂连着手，只跟手臂走
    x, y, z = p.T
    ua, fa = np.where(x > 0, LUA, RUA), np.where(x > 0, LFA, RFA)
    low = y < 1.24
    return np.where(low, ua, CHEST), np.where(low, fa, ua), np.where(low, step(1.195, 1.085, y), np.maximum(step(1.36, 1.26, y), step(.095, .205, np.abs(x))))


def wt_leg(p):
    x, y, z = p.T
    L = x > 0
    th, sh = np.where(L, LTH, RTH), np.where(L, LSH, RSH)
    k = y > .70
    w = np.where(k, step(.985, .83, y) * step(.0, .045, np.abs(x) + np.maximum(.86 - y, 0) * .8), step(.565, .435, y))
    return np.where(k, HIP, th), np.where(k, th, sh), w


def wt_skirt(p):
    x, y, z = p.T
    w = step(.93, .70, y) * np.clip(np.abs(x) / .11, 0, 1) * .85
    return np.full(len(p), HIP), np.where(x > 0, LTH, RTH), w


def wt_dress(b):
    g, u = wt_top(b), wt_skirt

    def h(p):
        A, B = g(p), u(p)
        return tuple(np.where(p[:, 1] > .95, i, j) for i, j in zip(A, B))
    return h


def wt_head(p):
    return np.full(len(p), CHEST), np.full(len(p), HEAD), step(1.462, 1.575, p[:, 1])


def wt_hair(p):
    y = p[:, 1]
    return np.full(len(p), HEAD), np.full(len(p), CHEST), step(1.55, 1.36, y) * .75


def fix(b0, b1=None, w=0.0):
    return lambda p: (np.full(len(p), b0), np.full(len(p), b0 if b1 is None else b1), np.full(len(p), w))


def wt_side(l, r):
    return lambda p: (np.where(p[:, 0] > 0, l, r),) * 2 + (np.zeros(len(p)),)


def wt_shoe(p):
    L = p[:, 0] > 0
    return np.where(L, LFT, RFT), np.where(L, LSH, RSH), step(.095, .17, p[:, 1])


class Man:
    """三级细节一起收集。角的附加数据：b0 + 16·b1 与权重"""

    def __init__(self, lod):
        self.lod, self.P, self.B = lod, Part(), []

    def tri(self, p, n, k, wf):
        p = np.asarray(p, F).reshape(-1, 3)
        b0, b1, w = wf(p)
        self.P.add(p, n, k, np.zeros(len(p)))
        self.B.append(np.stack([b0 + 16 * b1, np.round(np.clip(w, 0, 1) * 255)], 1).astype(F))

    def surf(self, f, lo, hi, h, n, k, wf, mirror=False, sym=False, e=None, kf=None):
        l = self.lod
        if not n[l]:
            return
        h = h * [1, 1.4, 2.4][l]
        v, q = mesh(f, lo, hi, h, lip=2.6)
        v, t = kit.decimate(v, q, n[l], sym)
        if len(t) > n[l] * 1.4 + 60:
            print('   多面', lo, len(t), n[l], flush=True)
        if l == 0:
            v, t = kit.split_long(v, t, .026 if hi[1] > 1.6 and lo[1] > 1.3 else .065, 2)
        v = project(f, v, 2, .001, .004)
        N = normals(f, v, e or [.0012, .003, .008][l])
        p, m = v[t], N[t]
        g = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        gl = np.linalg.norm(g, axis=1, keepdims=True)
        ok = gl[:, 0] > 1e-12
        p, m, g = p[ok], m[ok], (g / np.maximum(gl, 1e-12))[ok]
        bad = (m * g[:, None]).sum(-1) < .2
        m = np.where(bad[..., None], g[:, None], m)
        K = np.full(len(p), k) if kf is None else kf(p.mean(1).astype(F), k)
        for s in (1, -1) if mirror else (1,):
            a, b = (p, m) if s > 0 else (p[:, ::-1] * (-1, 1, 1), m[:, ::-1] * (-1, 1, 1))
            self.tri(a.reshape(-1, 3), b.reshape(-1, 3), np.repeat(K, 3), wf)

    def part(self, fn, wf, both=False, upto=0):
        if self.lod > upto:
            return
        q = Part()
        fn(q)
        if both:
            q = q.mirror()
        p, n, k, _ = q.arrays()
        self.tri(p, n, k, wf)


def ribbon(q, f, pts, wid, k, lift=.0008, thick=0.0):
    """贴在曲面上的带子：眉毛、缝线、拉链"""
    P = project(f, np.asarray(pts, F), 5, .001, .02)
    N = normals(f, P, .002)
    T = np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-9
    B = np.cross(N, T)
    W = np.broadcast_to(wid, len(P))[:, None]
    A = project(f, P + B * W / 2, 3, .001, .01) + N * lift
    C = project(f, P - B * W / 2, 3, .001, .01) + N * lift
    M = P + N * (lift + thick)
    for i in range(len(P) - 1):
        j = i + 1
        if thick:
            na, nc = N - B * .0 + B * .5, N - B * .5
            for a, b, c, d, u, v in ((A[i], M[i], M[j], A[j], na, N), (M[i], C[i], C[j], M[j], N, nc)):
                q.add([a, b, c, a, c, d], [u[i], v[i], v[j], u[i], v[j], u[j]], k)
        else:
            q.add([A[i], C[i], C[j], A[i], C[j], A[j]], [N[i], N[i], N[j], N[i], N[j], N[j]], k)


def ring(f, y0, dy=lambda a: 0, n=40):
    """绕身体一圈的点（从外往里找到曲面）"""
    o = []
    for a in np.linspace(0, 2 * np.pi, n + 1):
        r = np.linspace(.34, .02, 160).astype(F)
        y = np.full(160, y0 + dy(a), F)
        d = f(np.sin(a).astype(F) * r, y, np.cos(a).astype(F) * r)
        i = int(np.argmax(d < 0)) if (d < 0).any() else 0
        o.append((np.sin(a) * r[i], y[0], np.cos(a) * r[i]))
    return np.array(o, F)


# ---- 服装 ----
def top_fn(b, kind):
    m = b.m
    loose = {'tee': .010, 'shirt': .011, 'bomber': .024, 'suit': .020, 'hoodie': .026, 'uniform': .011, 'dress': .005}[kind]
    hem = {'tee': .905, 'shirt': .985, 'bomber': .955, 'suit': .800, 'hoodie': .900, 'uniform': .985, 'dress': .52}[kind] + (0 if m else .015 if kind != 'dress' else 0)
    short = kind in ('tee', 'uniform', 'dress')
    amp = {'tee': .0042, 'shirt': .0042, 'bomber': .0060, 'suit': .0024, 'hoodie': .0066, 'uniform': .0032, 'dress': .0030}[kind]
    if not m:
        amp *= .8
    nk = {'tee': 1.470, 'shirt': 1.476, 'bomber': 1.478, 'suit': 1.474, 'hoodie': 1.500, 'uniform': 1.476, 'dress': 1.455}[kind]
    end = 1.235 if short else .932
    if kind == 'dress':
        end = 1.33

    def f(x, y, z):
        ax = np.abs(x)
        t = b.trunk(x, y, z, loose)
        if kind == 'dress':  # 裙摆外扩
            q = curve([(.50, .245), (.62, .222), (.78, .196), (.92, .178), (1.0, .158), (1.06, .134)])
            q2 = curve([(.50, .200), (.62, .178), (.78, .150), (.92, .128), (1.0, .108), (1.06, .096)])
            an = np.arctan2(x, z)
            pl = .010 * np.sin(an * 11 + .8 * np.sin(an * 3)) * step(1.02, .60, y)
            u, v = q(y) + pl, q2(y) + pl
            sk = (np.sqrt((x / u) ** 2 + ((z + .004) / v) ** 2 + 1e-6) - 1) * np.minimum(u, v)
            t = np.where(y < 1.05, smin(t, sk, .03), t)
        elif hem < .96:  # 盖住胯的衣摆不收腰
            t = smin(t, np.maximum(b.trunk(x, np.maximum(y, .96), z, loose + (.010 if kind == 'suit' else .006)), y - 1.0), .04)
        if kind in ('bomber', 'hoodie'):  # 上身蓬起，下摆收紧
            t = t - .012 * bump(y, 1.06, .10)
        sl = b.arm(x, y, z, loose * (.72 if not short else 1.15), 1.0)
        # 袖子外形再直一点
        if not short:
            sl = smin(sl, cone(ax, y, z, E0, (.250, .955, .0), b.r[1] + loose * .7, (.040 if m else .034) + loose * .35), .02)
        sl = smax(sl, end + ((ax - .22) * .25 if short else 0) - y, .004)
        kk = .010 + .070 * step(1.27, 1.38, y)
        d = smin(t, sl, kk)
        g = folds(x, y, z)
        arm = step(-.004, .012, t - sl)
        z1 = bump(y, 1.13, .13) * arm * 1.15 + bump(y, 1.29, .09) * bump(ax, .165, .07) * .9  # 肘、腋下
        z2 = (bump(y, hem + .10, .13) * .9 + .30) * (1 - arm)
        d = d + amp * g * np.clip(z1 + z2 + (.35 * arm), 0, 1.2) * step(hem - .001, hem + .03, y)
        if kind in ('bomber', 'hoodie'):  # 罗纹下摆和袖口
            rb = step(hem + .058, hem + .050, y) * (1 - arm) + step(.988, .982, y) * arm
            an = np.arctan2(x, z)
            d = d + rb * (.006 + .0012 * np.sin(np.where(arm > .5, np.arctan2(z - .0, ax - .25) * 14, an * 44)))
        d = smax(d, hem + (.012 * np.cos(np.arctan2(x, z) * 2) if kind in ('tee', 'suit') else 0) - y, .004)
        d = smax(d, y - (nk + .42 * (.0 - z)), .004)
        # 开襟
        if kind == 'bomber':
            op = ax - .030 - .035 * step(1.05, 1.42, y)
            d = smax(d, -np.maximum(op, -z), .004)
        elif kind == 'suit':
            op = ax - np.where(y > 1.10, (y - 1.10) * .24, np.maximum(1.05 - y, 0) * .20) - .002
            d = smax(d, -np.maximum(op, -z), .004)
        elif kind in ('shirt', 'uniform'):
            d = smax(d, -np.maximum(ax - np.maximum(y - 1.385, 0) * .55, -z), .003)
        elif kind == 'dress':  # V 领
            d = smax(d, -np.maximum(ax - np.maximum(y - 1.335, 0) * .75, -z), .004)
        return d
    return f, hem, end, short, loose


def dress_top(M, b, s):
    kind, m = s['top'], b.m
    f, hem, end, short, loose = top_fn(b, kind)
    W = wt_top(b) if kind != 'dress' else wt_dress(b)
    n = [4000, 1050, 330] if kind != 'dress' else [5200, 1300, 380]
    M.surf(f, (-.34, hem - .03, -.24), (.34, 1.53, .26), .0065 if kind != 'suit' else .006, n, TOP, W)
    T = wt_trunk
    if short:  # 露出的手臂
        hd_ = hand(1 if m else .91)
        fa = lambda x, y, z: smin(np.maximum(np.maximum(np.maximum(b.arm(x, y, z, -.001 - .005 * step(1.0, .93, y)), y - (end + .06)), .165 - np.abs(x)), .925 - y), hd_(x, y, z), .035)
        M.surf(fa, (.15, .72, -.09), (.34, end + .07, .10), .0036, [2300, 560, 110], SKIN, wt_bare, mirror=True)
    else:
        M.surf(hand(1 if m else .91), (.19, .74, -.06), (.30, .97, .10), .0034, [1500, 340, 60], SKIN, wt_side(LFA, RFA), mirror=True)
    # 内搭
    if kind in ('bomber', 'suit', 'hoodie'):
        g = lambda x, y, z: smax(smax(b.trunk(x, y, z, .007 + .007 * step(1.06, 1.0, y)) + .0025 * folds(x, y, z), .93 - y, .004), y - ((1.468 if kind != 'suit' else 1.480) - .42 * z), .004)
        M.surf(lambda x, y, z: np.maximum(g(x, y, z), .02 - z), (-.19, .92, .0), (.19, 1.50, .20), .006, [1000, 260, 60], ACC, T)
        if kind == 'suit':
            def tie(q):
                y = np.linspace(1.405, 1.03, 16)
                ribbon(q, g, [(0, v, .16) for v in y], np.interp(y, [1.03, 1.06, 1.35, 1.385, 1.405], [.004, .066, .040, .030, .036]), DARK, .003, .004)
            M.part(tie, T, upto=1)
    if s.get('apron'):  # 围裙：上窄下宽的一片布，贴着身体前面垂下来
        qa, qb = curve([(.56, .208), (.70, .196), (.92, .172), (1.06, .132), (1.32, .135)]), curve([(.56, .176), (.70, .164), (.92, .136), (1.06, .108), (1.32, .125)])

        def apron(x, y, z):
            up = b.trunk(x, y, z, loose + .012)
            u, v = qa(y) + .006 * np.sin(np.arctan2(x, z) * 7), qb(y) + .006 * np.sin(np.arctan2(x, z) * 7)
            sk = (np.sqrt((x / u) ** 2 + (z / v) ** 2 + 1e-6) - 1) * np.minimum(u, v)
            d = np.where(y < 1.04, smin(up, sk, .03), up)
            w = np.where(y > 1.06, .105 - (y - 1.06) * .10, .165)
            return smax(np.abs(d) - .0035, np.maximum(np.maximum(np.maximum(np.abs(x) - w, .02 - z), y - 1.315), .60 - y), .003)
        M.surf(apron, (-.20, .57, .0), (.20, 1.34, .24), .0052, [1500, 420, 130], ACC, wt_dress(b))
    # 领子
    if kind in ('shirt', 'uniform', 'suit'):
        r0 = .058 if m else .050

        def col(x, y, z):  # 翻领：绕脖子一圈、前面开口的斜板
            zz = z + .004
            r = np.sqrt(x * x + (zz * .95) ** 2)
            an = np.abs(np.arctan2(x, zz))
            up = 1.475 - .030 * np.cos(an) * step(1.7, .0, an)
            h = y - up
            sh_ = r - (r0 + .010 - h * .42)
            d = np.maximum(np.abs(sh_) - .0046, np.maximum(h - .012, -h - .030 - .026 * step(.9, .25, an)))
            st = np.maximum(np.maximum(np.abs(r - r0 - .003) - .0042, h - .012), -h - .035)
            d = smin(d, st, .003)
            return smax(d, (.20 - an + np.maximum(h, -.03) * 2.2) * .06, .002)
        M.surf(col, (-.11, 1.37, -.11), (.11, 1.51, .11), .0026, [1500, 300, 0], TOP if kind != 'suit' else ACC, fix(CHEST))
    if kind == 'bomber':
        def rib(x, y, z):
            zz = z + .010
            r = np.sqrt(x * x + (zz * .95) ** 2)
            an = np.abs(np.arctan2(x, zz))
            up = 1.472 - .034 * np.cos(an)
            d = np.maximum(np.abs(r - (.073 if m else .064) - (y - up) * -.14) - .0075, np.abs(y - up) - .028) - .002
            return smax(d, (.46 - an) * .06, .004) + .0007 * np.sin(np.arctan2(x, zz) * 34) * step(up - .024, up - .006, y)
        M.surf(rib, (-.11, 1.40, -.11), (.11, 1.53, .11), .0028, [1300, 260, 40], TOP, fix(CHEST))

        def zips(q):
            for sg in (1, -1):
                y = np.linspace(.965, 1.415, 26)
                ribbon(q, f, [(sg * (.036 + .035 * float(step(1.05, 1.42, np.float32(v)))), v, .17) for v in y], .009, METAL, .0012, .001)
                ribbon(q, f, [(sg * (.105 + .02 * t), 1.09 - .085 * t, .16) for t in np.linspace(0, 1, 8)], .010, DARK, .001)
            for a in (.97,):
                pass
        M.part(zips, T)
    if kind == 'hoodie':
        def hd(x, y, z):  # 垂在背后的兜帽，或戴起来
            if s['hair'] == 'hood':
                d = ell(x, y, z, (0, 1.665, -.020), (.108, .134, .128))
                d = smin(d, ell(x, y, z, (0, 1.480, -.022), (.112, .065, .098)), .06)
                inn = ell(x, y, z, (0, 1.660, -.010), (.092, .116, .114))
                op = box(x, y, z, (0, 1.628, .150), (.066, .108, .120), .06)
                d = smax(d, -smin(inn, op, .02), .008)
                d = smax(d, -np.maximum(np.sqrt(x * x + z * z) - .060, y - 1.60), .008)
                return d + .0035 * folds(x, y, z, 1.2) * step(.05, -.04, z)
            r = np.sqrt((x * .92) ** 2 + (z + .035) ** 2)
            ax = np.abs(x)
            d = np.sqrt((r - .092) ** 2 + ((y - 1.462 + .030 * step(-.02, .09, z)) * .85) ** 2) - .024
            d = smin(d, ell(x, y, z, (0, 1.415, -.118), (.092, .070, .040)), .03)
            return d + .003 * folds(x, y, z, 1.3)
        M.surf(hd, (-.15, 1.33, -.20), (.15, 1.83, .15), .0052, [2200, 520, 130], TOP, wt_head if s['hair'] == 'hood' else fix(CHEST))

        def cords(q):
            for sg in (1, -1):
                ribbon(q, f, [(sg * (.038 + .004 * np.sin(t * 5)), 1.415 - .15 * t, .2) for t in np.linspace(0, 1, 10)], .006, ACC, .002, .004)
            A = [(.115, .955), (.135, 1.02), (.085, 1.085), (-.085, 1.085), (-.135, 1.02), (-.115, .955)]
            ribbon(q, f, [(x, y, .2) for x, y in rounded(A, .02, 4)], .008, TOP, .003, .003)
        M.part(cords, T)
    if kind in ('shirt', 'uniform'):
        def btn(q):
            ribbon(q, f, [(.0, v, .18) for v in np.linspace(hem + .012, 1.385, 26)], .030, TOP, .0012, .0008)
            for v in np.linspace(hem + .05, 1.36, 7):
                p = project(f, np.array([[0, v, .16]], F), 6, .001, .03)[0]
                lathe(q, [(0, .0032), (.0045, .003), (.0055, .0012), (.0055, 0)], ACC, tuple(p), n=10, axis='z')
            for sg in ((1, -1) if kind == 'uniform' else (1,)):
                pk = rounded([(sg * .045, 1.335), (sg * .115, 1.335), (sg * .115, 1.255), (sg * .080, 1.242), (sg * .045, 1.255)], .008, 3)
                ribbon(q, f, [(x, y, .2) for x, y in pk + pk[:1]], .0035, DARK if kind == 'uniform' else TOP, .0010, .0012)
        M.part(btn, T)
        if not short:
            def cuff(x, y, z):
                ax = np.abs(x)
                r = np.sqrt((ax - .2495) ** 2 + (z * .92) ** 2)
                return np.maximum(r - (.044 if m else .037), np.abs(y - .962) - .030) - .0015
            M.surf(cuff, (.19, .92, -.06), (.31, 1.0, .06), .0030, [500, 120, 0], TOP, wt_side(LFA, RFA), mirror=True)
    if kind == 'suit':
        def lapel(q):
            for sg in (1, -1):
                y = np.linspace(1.115, 1.43, 14)
                ribbon(q, f, [(sg * ((v - 1.10) * .24 + .020 + .012 * np.sin((v - 1.1) * 9)), v, .2) for v in y], np.interp(y, [1.115, 1.34, 1.345, 1.43], [.006, .058, .036, .040]), TOP, .003, .003)
                ribbon(q, f, [(sg * (.085 + .055 * t), .985, .18) for t in np.linspace(0, 1, 7)], .016, TOP, .002, .003)
            for v in (1.085, 1.01):
                p = project(f, np.array([[.014, v, .16]], F), 6, .001, .03)[0]
                lathe(q, [(0, .004), (.007, .0035), (.0085, .001), (.0085, 0)], DARK, tuple(p), n=12, axis='z')
        M.part(lapel, T, upto=1)
    if kind == 'tee':
        def neck(q):
            g = lambda x, y, z: f(x, y, z)
            P = ring(f, (1.470 - .006), lambda a: -.42 * (.066 if m else .056) * np.cos(a), 36)
            tube(q, P, .0050, TOP, 6, cap=False)
        M.part(neck, fix(CHEST), upto=1)
    if kind == 'dress':
        def sash(q):
            ribbon(q, f, ring(f, 1.075), .034, ACC, .0025, .003)
        M.part(sash, T, upto=1)
    if kind == 'uniform':
        def vest(x, y, z):
            d = b.trunk(x, y, z, .034)
            ax = np.abs(x)
            d = smax(d, y - 1.415 + np.maximum(np.abs(ax - .078) - .030, 0) * 2.0, .010)
            d = smax(d, 1.045 - y, .012)
            d = smax(d, (np.maximum(y - 1.22, 0) * .55 + ax - .195) * .85, .012)
            d = smax(d, -np.maximum(b.trunk(x, y, z, .013), -1), .003)
            for yy in (1.10, 1.145, 1.19, 1.235):  # 织带
                d = d - .0022 * bump(y, yy, .012) * step(.5, .7, np.abs(z) / .12)
            return d
        M.surf(vest, (-.23, 1.02, -.18), (.23, 1.44, .19), .0055, [2300, 520, 120], VEST, T)

        def kitb(q):
            for x, w in ((-.115, .05), (-.06, .045), (.02, .06), (.095, .05)):
                p = project(vest, np.array([[x, 1.115, .18]], F), 6, .001, .03)[0]
                n_ = normals(vest, p[None], .003)[0]
                rbox(q, w, .082, .030, VEST, tuple(p + n_ * .013), (0, np.arctan2(n_[0], n_[2]), 0), .007, 2)
                rbox(q, w + .003, .024, .034, DARK, tuple(p + n_ * .014 + (0, .032, 0)), (0, np.arctan2(n_[0], n_[2]), 0), .005, 1)
            p = project(vest, np.array([[.085, 1.325, .18]], F), 6, .001, .03)[0]
            lathe(q, [(0, .006), (.012, .005), (.022, .003), (.024, 0)], GOLD, tuple(p), n=8, axis='z')
            p = project(vest, np.array([[-.085, 1.325, .18]], F), 6, .001, .03)[0]
            rbox(q, .040, .075, .026, DARK, tuple(p + (0, 0, .010)), (0, -.35, 0), .006, 2)  # 对讲机
            tube(q, [tuple(p + (-.012, .035, .010)), tuple(p + (-.014, .12, .0))], .004, DARK, 6)
            rbox(q, .20, .045, .004, ACC, (0, 1.30, -.158), (-.06, 0, 0), .002, 1)
        M.part(kitb, T, upto=1)


def dress_legs(M, b, s):
    kind, m = s['legs'], b.m
    if kind in ('dress', 'skirt', 'shorts'):  # 裸腿
        lo = {'dress': .62, 'skirt': .74, 'shorts': .58}[kind]
        k = (.066, .050, .034) if not m else (.078, .056, .040)

        def lg(x, y, z):
            ax = np.abs(x)
            d = smin(seg(ax, y, z, (.088, .90, -.002), (.098, .52, .006), k[0] + .012, k[1]), seg(ax, y, z, (.098, .50, .004), (.100, .10, -.016), k[1] - .002, k[2]), .03)
            d = smin(d, ell(ax, y, z, (.101, .375, -.026), (.046 if m else .041, .095, .046 if m else .042)), .035)  # 小腿肚
            d = smin(d, ell(ax, y, z, (.098, .505, .042), (.026, .032, .018)), .02)  # 膝盖
            return np.maximum(np.maximum(d, y - lo - .06), .06 - y)
        M.surf(lg, (.02, .05, -.10), (.19, lo + .07, .10), .0065, [1000, 280, 80], SKIN, wt_leg, mirror=True)
    if kind == 'dress':
        return
    off, kn, an, hem, amp = {'jeans': (.004, .062, .054, .052, .0046), 'chino': (.008, .066, .060, .048, .0040), 'cargo': (.010, .070, .062, .085, .0052), 'jogger': (.014, .072, .056, .075, .0060), 'shorts': (.014, .088, .080, .56, .0044), 'skirt': (.006, .07, .06, .56, .003)}[kind]
    a = .082
    if not m:
        off, kn, an = off - .001, kn - .008, an - .012
        a = .083
    top = 1.022 if m else 1.035

    def f(x, y, z):
        ax = np.abs(x)
        pel = np.maximum(b.trunk(x, y, z, .006 + off * .4) + .075 * step(.94, .80, y), .79 - y)
        if kind == 'skirt':
            q = curve([(.54, .196), (.7, .192), (.86, .186), (.95, .176), (1.02, .146)])
            q2 = curve([(.54, .158), (.7, .152), (.86, .142), (.95, .128), (1.02, .104)])
            u, v = q(y), q2(y)
            d = (np.sqrt((x / u) ** 2 + ((z + .008) / v) ** 2 + 1e-6) - 1) * np.minimum(u, v)
            d = smin(d, pel, .02) + .0022 * folds(x, y * .4, z)
            d = smax(d, .56 - y, .004)
        else:
            lg = b.leg(x, y, z, off, a, kn - off, an - off)
            d = smin(pel, lg, .045)
            # 两腿之间保持分开
            d = np.where(y < .80, np.maximum(d, .006 - ax), d)
            g = folds(x, y, z, .9)
            z1 = bump(y, .50, .13) * .95 + bump(y, hem + .05, .13) * 1.2 + bump(y, .86, .12) * .7 * step(-.03, .06, z) + .22
            d = d + amp * g * np.clip(z1, 0, 1.3) * step(hem - .002, hem + .02, y) * step(1.0, .95, y)
            if kind == 'chino':
                d = d - .0035 * bump(ax, .100, .012) * step(.02, .05, z) * step(.95, .8, y)  # 裤线
            if kind == 'jogger':
                rb = step(hem + .058, hem + .05, y)
                d = d + rb * (.012 + .0012 * np.sin(np.arctan2(z, ax - .1) * 30))
            if kind == 'cargo':
                d = smin(d, box(ax, y, z, (.158, .70, .0), (.022, .085, .062), .010), .006)
            d = smax(d, hem - y - (.012 * step(.0, .06, z) if kind != 'shorts' else 0), .004)
        return smax(d, y - top, .005)
    n = [2500, 700, 240] if kind not in ('shorts', 'skirt') else [1700, 480, 150]
    M.surf(f, (-.26, hem - .03 if kind != 'skirt' else .53, -.24), (.26, 1.06, .22), .0068, n, PANT, wt_leg if kind != 'skirt' else wt_skirt)

    if s['top'] in ('shirt', 'uniform') and kind != 'jogger':  # 皮带
        def belt(q):
            y0 = top - .020
            ribbon(q, f, ring(f, y0), .034 if s['top'] != 'uniform' else .046, DARK, .0030, .003)
            p = project(f, np.array([[0, y0, .14]], F), 6, .001, .03)[0]
            rbox(q, .042, .036, .007, METAL, (0, y0, p[2] + .007), r=.003, seg=2)
            if s['top'] == 'uniform':
                for x, z, w in ((.158, .03, .045), (.150, -.06, .05), (-.150, -.065, .05), (-.10, -.12, .055), (.08, -.128, .06)):
                    rbox(q, w * .72, .085, w, DARK, (x * 1.05, y0 - .012, z), (0, np.arctan2(x, z) + np.pi / 2, 0), .008, 2)
                rbox(q, .034, .17, .055, DARK, (-.188, y0 - .075, .02), (.05, 0, -.05), .010, 2)  # 枪套
        M.part(belt, fix(HIP))
    if kind in ('jeans', 'chino', 'cargo'):
        def seam(q):
            ribbon(q, f, [(0, y, .2) for y in np.linspace(.995, .875, 9)], .004, DARK, .0008)
            for sg in (1, -1):
                ribbon(q, f, [(sg * (.085 + .055 * t), .992 - .075 * t * t, .17) for t in np.linspace(0, 1, 8)], .0045, DARK, .0008)
                if kind == 'jeans':
                    pk = rounded([(sg * .040, .955), (sg * .118, .955), (sg * .112, .875), (sg * .079, .855), (sg * .046, .875)], .008, 3)
                    ribbon(q, f, [(x, y, -.2) for x, y in pk + pk[:1]], .0035, PANT, .0014, .0014)
        M.part(seam, fix(HIP))


def shoes(M, b, s):
    kind, k = s['shoe'], 1.0 if b.m else .90
    X = .102

    def T(x, y, z):
        return (np.abs(x) - X) / k, y / (k if kind != 'boot' else 1), (z - .01) / k

    def last(x, y, z):  # 鞋楦
        u = x - .006 * step(.0, .12, z)
        d = ell(u, y, z, (0, .050, -.062), (.037, .056, .046))
        d = smin(d, cone(u, y, z, (0, .064, -.045), (0, .038, .078), .040, .036), .03)
        t = {'sneaker': .036, 'boot': .040, 'derby': .031, 'flat': .025}[kind]
        d = smin(d, ell(u, y, z, (.002, t * .9, .105), (.044 if kind != 'flat' else .038, t, .062 if kind != 'derby' else .070)), .03)
        return d

    def up(x, y, z):
        x, y, z = T(x, y, z)
        d = last(x, y, z)
        if kind == 'flat':
            d = smax(d, y - (.050 + .02 * step(-.03, -.08, z) - .012 * step(-.03, .05, z)), .006)
        elif kind == 'boot':
            d = smin(d, cone(x, y, z, (0, .06, -.038), (0, .235, -.030), .049, .055, ), .03)
            d = smax(d, y - .225, .006)
            d = d + .0018 * np.sin(y * 180 + z * 30) * bump(y, .12, .05)
        else:
            d = smin(d, cone(x, y, z, (0, .055, -.036), (0, .098, -.034), .043, .041), .02)
            d = smax(d, y - (.098 if kind == 'sneaker' else .086) + .25 * np.maximum(z + .05, 0) * 0, .005)
            if kind == 'sneaker':  # 鞋头和后跟的拼片
                d = d - .0016 * step(.098, .092, np.hypot(z - .12, y * .6) + .035) - .0014 * step(-.060, -.066, z)
            d = d - .0030 * bump(z, .035, .045) * step(.024, .016, np.abs(x)) * step(.05, .06, y)  # 鞋舌
        return smax(d, .012 - y, .003) * k
    sh_ = {'sneaker': .026, 'boot': .028, 'derby': .016, 'flat': .010}[kind]

    def sole(x, y, z):
        x, y, z = T(x, y, z)
        g = last(x, np.full_like(y, .034), z) - (.0045 if kind in ('sneaker', 'boot') else .002)
        t = sh_ + .010 * step(.09, .17, z) * (kind == 'sneaker') + (.012 * step(-.028, -.034, z) if kind == 'derby' else 0)
        d = smax(g, y - t, .004)
        if kind in ('sneaker', 'boot'):
            d = d + .0012 * np.sin(z * 420) * step(.012, .004, y)
        return smax(d, -y + .0, .002) * k
    lo, hi = (.03, -.01, -.13), (.18, .27 if kind == 'boot' else .13, .21)
    M.surf(up, lo, hi, .0042, [1000, 230, 50], SHOE, wt_shoe, mirror=True)
    M.surf(sole, lo, (.18, .06, .21), .0040, [420, 110, 24], SOLE if kind == 'sneaker' else DARK, wt_side(LFT, RFT), mirror=True)
    if kind == 'flat':  # 露出的脚背
        ft = lambda x, y, z: smax(smin(last(*T(x, y, z)) + .002, cone(*T(x, y, z), (0, .06, -.036), (0, .13, -.034), .031, .029), .02), .03 - T(x, y, z)[1], .003) * k
        M.surf(ft, lo, (.18, .13, .21), .0044, [420, 120, 30], SKIN, wt_shoe, mirror=True)
    if kind in ('sneaker', 'boot', 'derby'):
        def lace(q):
            n = {'sneaker': 5, 'boot': 9, 'derby': 3}[kind]
            for i in range(n):
                t = i / max(1, n - 1)
                if kind == 'boot':
                    z, y = (.078 - .07 * min(1, t * 2.2), .075 + .15 * max(0, t - .35)) if 1 else 0
                else:
                    z, y = .072 - .062 * t, .09
                w = .017
                P = np.array([(X + u * w, y + .03, z + .01 + (.004 if i % 2 else -.004) * u) for u in np.linspace(-1, 1, 6)], F)
                for _ in range(6):
                    P = project(up, P, 1, .001, .03)
                tube(q, P + normals(up, P, .002) * .0012, .0024, ACC if kind == 'sneaker' else DARK, 5)
        M.part(lace, wt_shoe, both=True)


def head_parts(M, b, s):
    f, g = head(s)
    k = s['hair']
    deep = s['top'] in ('dress', 'tee', 'bomber', 'shirt', 'suit', 'uniform', 'hoodie')
    y0 = 1.335 if s['top'] == 'dress' else 1.385
    M.surf(lambda x, y, z: smax(g(x, y, z), y0 - y, .004), (-.16, y0 - .01, -.13), (.16, 1.80, .14), .00165, [11000, 1500, 240], SKIN, wt_head)
    for sg in (1, -1):
        def eye(q):
            n = [16, 10][M.lod]
            lathe(q, [(0, .0121), (.003, .0118), (.006, .0106), (.0092, .0078), (.0113, .0040), (.0120, -.001)], EYE, (0, 0, 0), n=n, axis='z', angle=180)
        if M.lod < 2:
            q = Part()
            eye(q)
            o = Part().merge(q, kit.mat((sg * .0305, 1.655, .0800)))
            p, n, kk, _ = o.arrays()
            M.tri(p, n, kk, fix(HEAD))

        def brow(q):
            t = np.linspace(0, 1, 12)
            zs = np.linspace(.125, .03, 400)

            def on(x, y):  # 从正前方看过去，这一点落在脸上的深度
                v = f(np.full(400, x), np.full(400, y), zs)
                return zs[int(np.argmax(v < 0))]
            w = np.interp(t, [0, .06, .25, .6, 1], [.0024, .0050, .0068, .0054, .0010]) * (1.0 if s['sex'] else .72)
            by = [(1.6715 + .0052 * u + .0046 * np.sin(u * 2.7)) if s['sex'] else (1.6735 + (.0048 - .006 * s.get('kind', 0)) * u + .0048 * np.sin(u * 2.7)) for u in t]
            ribbon(q, f, [(sg * (.0125 + .0375 * u), yy, on(sg * (.0125 + .0375 * u), yy)) for u, yy in zip(t, by)], w, HAIR, .0008, .0013)

        def lash(q):
            t = np.linspace(0, 1, 10)
            x = -.0135 + .0272 * t
            y = 1.6545 + x * .10 + (.0056 if s['sex'] else .0066) * np.sqrt(np.maximum(0, 1 - (x / .0142) ** 2))
            z = .0800 + np.sqrt(np.maximum(.0139 ** 2 - x ** 2 - (y - 1.655) ** 2, 0)) + .0004
            tube(q, np.stack([sg * (.0305 + x), y, z], 1), np.interp(t, [0, .3, 1], [.0004, .0009, .0012]) * (1 if s['sex'] else 1.35), LASH, 4)
        M.part(brow, fix(HEAD), upto=1)
        M.part(lash, fix(HEAD), upto=1)
    if k != 'hood':
        h = hair(k, s['sex'], (1, .55, 0)[M.lod])
        lo = (-.15, 1.33 if k == 'long' else 1.45 if k == 'tail' else 1.50, -.20)
        M.surf(h, lo, (.15, 1.86, .14), .0034 if k != 'curly' else .0038, [3400 if k != 'curly' else 4200, 700, 150], HAIR, wt_hair)
    if s.get('beard'):
        def bd(x, y, z):
            d = f(x, y, z) - .0036 - .0010 * np.sin(x * 420 + y * 260) * np.sin(z * 380 + y * 140)
            ax = np.abs(x)
            hi = 1.586 + np.maximum(ax - .030, 0) * 1.35 + .030 * step(.052, .062, ax)
            st = np.maximum(np.abs(y - 1.6125 + ax * .25) - .0050, ax - .030)  # 上唇胡
            d = smax(d, np.minimum(y - np.minimum(hi, 1.655), st), .006)
            d = smax(d, -.002 - z + np.maximum(1.60 - y, 0) * -.2, .006)
            return smax(d, 1.551 + .10 * np.maximum(.05 - z, 0) - y, .014)
        M.surf(bd, (-.10, 1.53, -.02), (.10, 1.67, .13), .0030, [1300, 300, 60], HAIR, fix(HEAD))
    if k == 'cap':
        def cp(x, y, z):
            d = ell(x, y, z, (0, 1.700, -.012), (.0905, .1000, .1110))
            d = smax(d, 1.700 + .010 * step(.0, .09, z) - y, .004)
            an = np.arctan2(x, z + .012)
            d = d + .0010 * bump(np.abs(np.sin(an * 3)), 0, .06)
            vz = z - .075
            br = np.maximum(np.maximum(np.abs(y - 1.716 + vz * .22 + x * x * 3.2) - (.0034, .0042, .0085)[M.lod], np.sqrt((x * 1.05) ** 2 + (z - .075) ** 2) - .098), .070 - z)
            return smin(d, br, .004)
        M.surf(cp, (-.12, 1.66, -.14), (.12, 1.83, .19), .0028, [2400, 480, 110], ACC, fix(HEAD))
        M.part(lambda q: lathe(q, [(0, .004), (.007, .003), (.008, -.002)], ACC, (0, 1.80, -.012), n=10), fix(HEAD))
    if k == 'policecap':
        def pc(x, y, z):
            band = np.maximum(np.maximum(ell(x, y, z, (0, 1.715, -.010), (.0900, .40, .1080)), y - 1.752), 1.706 - y + z * -.05)
            crown = ell(x, y - z * .16, z, (0, 1.770, -.006), (.1180, .0330, .1320))
            d = smin(band, crown, .012)
            return d

        def vis(x, y, z):
            return np.maximum(np.maximum(np.abs(y - 1.712 + (z - .085) * .55 + x * x * 3.6) - (.0036, .0042, .0085)[M.lod], np.sqrt((x * .98) ** 2 + (z - .065) ** 2) - .092), .080 - z)
        M.surf(pc, (-.14, 1.68, -.16), (.14, 1.85, .15), .0036, [2000, 440, 110], TOP, fix(HEAD))
        M.surf(vis, (-.11, 1.60, .06), (.11, 1.75, .18), .0026, [700, 140, 30], DARK, fix(HEAD))

        def bdg(q):
            lathe(q, [(0, .007), (.010, .005), (.017, .003), (.019, 0)], GOLD, (0, 1.772, .124), (-.15, 0, 0), n=8, axis='z')
            tube(q, [(np.sin(a) * .0915, 1.716, -.010 + np.cos(a) * .1095) for a in np.linspace(-1.1, 1.1, 14)], .0035, GOLD, 6)
        M.part(bdg, fix(HEAD), upto=1)


def gun(kind, lod):
    M = Man(lod)
    x = -.236
    at = fix(RFA)

    def fn(q):
        hi = lod == 0
        sg = 2 if hi else 1
        if kind == 'pistol':  # 枪管朝 -y
            rbox(q, .024, .175, .030, METAL, (x, .762, .064), r=.004, seg=sg)
            rbox(q, .022, .165, .016, DARK, (x, .766, .044), r=.003, seg=sg)
            rbox(q, .025, .038, .100, DARK, (x, .838, .010), (.20, 0, 0), .007, sg)
            rbox(q, .016, .046, .006, DARK, (x, .790, .018), r=.002, seg=1)
            rbox(q, .006, .020, .022, METAL, (x, .806, .026), (.4, 0, 0), .002, 1)
            rbox(q, .005, .008, .008, METAL, (x, .683, .082), r=.001, seg=1)
            rbox(q, .014, .010, .008, METAL, (x, .845, .082), r=.001, seg=1)
            if hi:
                for i in range(6):
                    rbox(q, .0255, .003, .022, DARK, (x, .842 - i * .006, .066), r=0, seg=1)
                lathe(q, [(.0045, -.01), (.0045, .001), (.007, .001), (.0075, -.004)], DARK, (x, .6745, .068), (0, 0, np.pi), n=12)
        else:
            rbox(q, .036, .235, .062, DARK, (x, .800, .052), r=.006, seg=sg)
            rbox(q, .030, .200, .020, METAL, (x, .800, .088), r=.004, seg=sg)
            rbox(q, .040, .220, .046, DARK, (x, .565, .064), r=.010, seg=sg)
            lathe(q, [(.0, 0), (.009, 0), (.009, .40), (0, .40)], METAL, (x, .300, .066), n=12 if hi else 7)
            lathe(q, [(.0, 0), (.0135, .002), (.0135, .06), (.010, .065)], METAL, (x, .290, .066), n=12 if hi else 7)
            rbox(q, .025, .040, .105, DARK, (x, .850, -.010), (.30, 0, 0), .008, sg)
            rbox(q, .024, .062, .150, METAL, (x, .725, -.030), (-.16, 0, 0), .006, sg)
            rbox(q, .030, .200, .040, DARK, (x, 1.030, .060), r=.010, seg=sg)
            rbox(q, .034, .055, .105, DARK, (x, 1.130, .038), r=.010, seg=sg)
            rbox(q, .012, .055, .010, DARK, (x, .800, .012), r=.002, seg=1)
            rbox(q, .034, .110, .030, DARK, (x, .815, .118), r=.008, seg=sg)
            lathe(q, [(0, .0), (.013, .001), (.015, .004), (.015, .02)], METAL, (x, .758, .118), n=12 if hi else 7)
            if hi:
                for i in range(7):
                    rbox(q, .0415, .012, .020, METAL, (x, .485 + i * .026, .070), r=.002, seg=1)
                rbox(q, .008, .010, .035, METAL, (x, .335, .088), r=.002, seg=1)
    M.part(fn, at, upto=2)
    return M


def build(name, lod):
    s = LOOK[name]
    b = Body(s)
    M = Man(lod)
    head_parts(M, b, s)
    dress_top(M, b, s)
    dress_legs(M, b, s)
    shoes(M, b, s)
    return M


def bake(name):
    kit.reset()
    P0, N0, K0, I0, SEG = [], [], [], [], []
    base = 0
    for lod in range(3):
        M = gun(name, lod) if name in ('pistol', 'rifle') else build(name, lod)
        P, N, K, _ = M.P.arrays()
        N = N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-9)
        idx, (p, n, k, w) = kit.weld(P, N, K, np.concatenate(M.B))
        ao = kit.occlusion(p, n, p, idx.reshape(-1, 3), [40, 24, 12][lod], .16) if lod < 2 else np.full(len(p), .9, F)
        SEG.append([int(sum(len(i) for i in I0)), len(idx), 0])
        I0.append(idx + base)
        P0.append(p), N0.append(n), K0.append(np.concatenate([k[:, None], np.round(ao * 255)[:, None], w], 1))
        base += len(p)
    p, n, k = map(np.concatenate, (P0, N0, K0))
    lim = float(np.abs(p).max()) * 1.0001
    size = kit.write('p_' + name, dict(scale=lim / 32767, seg=SEG), {
        'pos': np.concatenate([np.round(p / lim * 32767), np.zeros((len(p), 1))], 1).astype('i2'),
        'nor': np.concatenate([np.round(n * 127), np.zeros((len(n), 1))], 1).astype('i1'),
        'mat': k.astype('u1'), 'idx': np.concatenate(I0).astype('u4' if base > 65535 else 'u2')})
    print(f'p_{name:8s} 顶点 {base:6d}  三角形 {[s[1] // 3 for s in SEG]}  {size // 1024} KB', flush=True)
