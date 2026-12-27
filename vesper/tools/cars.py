"""车辆：曲面函数定义车身，Blender 切窗、灯和格栅，再装内饰和零件。"""
import json
import os
import subprocess

import numpy as np

import kit
from kit import Part, boolean, copy, drop, lathe, prism, rbox, rounded, tris, tube
from sdf import F, box as sbox, bump, curve, ell, grad, mesh, normals, poly2, project, smax, smin, step

HERE = os.path.dirname(os.path.abspath(__file__))
PAINT, GLASS, BLACK, CHROME, HEAD, TAIL, REV, TIRE, PLATE, BLUE, RED, SIGN, WHITE, WELL, INT, SEAT, LENS, GLOSS, GAP, ALU, AMBER, DISC, SCREEN, WOOD = range(24)


def specs():
    js = "import('%s/../public/js/sim/cars.js').then(m=>console.log(JSON.stringify(m.CARS)))" % HERE
    return json.loads(subprocess.check_output(['node', '-e', js]))


# 每款车的造型。deck 引擎盖到尾箱的高度，roof 车顶线，nose/rump 车头车尾的侧面轮廓（高度 → 后退量）
S = {
    'bean': dict(y0=.17, deck=[(1.85, .66), (1.72, .74), (1.45, .84), (1.05, .925), (.9, .945), (0, .95), (-1.2, .985), (-1.85, .99)],
                 roof=[(1.08, .92), (.42, 1.37), (.05, 1.475), (-.45, 1.5), (-1.05, 1.465), (-1.5, 1.36), (-1.78, 1.0)],
                 nose=[(.12, .13), (.28, .03), (.42, 0), (.56, .02), (.68, .08), (.8, .22)], rump=[(.15, .15), (.3, .03), (.45, 0), (.62, .03), (1.0, .05)],
                 plan=(.13, .11), wrap=(.34, .26), lean=.2, inset=.05, shoulder=.09, crease=(.62, .010), dlo=(.86, -1.42, .3, .25), pil=[-.3], doors=(.74, -.34, None),
                 head='round', tail='round', grille='smile', wheel=2, seat=(.05, -.8)),
    'adagio': dict(y0=.18, deck=[(2.35, .66), (2.2, .745), (1.9, .83), (1.4, .905), (1.08, .94), (0, .955), (-1.2, .985), (-1.8, 1.03), (-2.2, 1.035), (-2.35, 1.0)],
                   roof=[(1.2, .92), (.38, 1.335), (-.05, 1.43), (-.4, 1.44), (-.95, 1.39), (-1.35, 1.27), (-1.98, 1.02)],
                   nose=[(.12, .16), (.27, .04), (.42, 0), (.55, .012), (.67, .06), (.8, .2)], rump=[(.15, .2), (.32, .04), (.48, 0), (.7, .025), (.95, .045), (1.05, .09)],
                   plan=(.12, .10), wrap=(.36, .28), lean=.27, inset=.055, shoulder=.075, crease=(.70, .012), dlo=(.98, -1.6, .34, .42), pil=[-.24], doors=(.84, -.28, -1.14),
                   head='sharp', tail='bar', grille='wide', wheel=0, seat=(.1, -.78)),
    'swallow': dict(y0=.14, deck=[(2.25, .57), (2.1, .655), (1.75, .745), (1.3, .81), (.92, .85), (0, .875), (-.9, .93), (-1.5, .965), (-2.0, .96), (-2.25, .92)],
                    roof=[(.98, .83), (.12, 1.17), (-.25, 1.25), (-.55, 1.26), (-1.1, 1.185), (-1.95, .955)],
                    nose=[(.1, .16), (.22, .03), (.36, 0), (.5, .02), (.6, .08), (.7, .2)], rump=[(.14, .22), (.3, .05), (.45, .01), (.7, 0), (.9, .015), (.98, .06)],
                    plan=(.13, .07), wrap=(.4, .3), lean=.36, inset=.075, shoulder=.085, crease=(.60, .016), dlo=(.74, -1.3, .42, .75), pil=[-.72], doors=(.62, -.72, None),
                    head='slit', tail='line', grille='low', wheel=1, seat=(-.12, None), hip=.035, spoiler=.1),
    'comet': dict(y0=.11, deck=[(2.22, .43), (2.05, .53), (1.7, .635), (1.25, .72), (1.0, .75), (0, .80), (-.8, .875), (-1.5, .90), (-2.0, .90), (-2.22, .87)],
                  roof=[(1.3, .70), (.35, 1.045), (0, 1.125), (-.3, 1.14), (-.8, 1.09), (-1.9, .885)],
                  nose=[(.08, .14), (.18, .02), (.28, 0), (.4, .035), (.5, .12), (.6, .3)], rump=[(.12, .3), (.3, .07), (.5, .01), (.72, 0), (.86, .015), (.92, .06)],
                  plan=(.12, .05), wrap=(.45, .3), lean=.42, inset=.11, shoulder=.08, crease=(.48, .02), dlo=(.92, -.62, .46, .55), pil=[], doors=(.78, -.6, None),
                  head='slit', tail='line', grille='fangs', wheel=3, seat=(.02, None), hip=.055, spoiler=.26, intake=1, fender=.17),
    'rhino': dict(y0=.36, deck=[(2.4, .98), (2.3, 1.06), (2.0, 1.12), (1.5, 1.155), (1.25, 1.17), (0, 1.18), (-1.9, 1.2), (-2.4, 1.2)],
                  roof=[(1.32, 1.15), (.82, 1.62), (.55, 1.755), (.1, 1.815), (-.9, 1.82), (-1.9, 1.78), (-2.18, 1.7), (-2.34, 1.2)],
                  nose=[(.3, .1), (.45, .02), (.6, 0), (.8, .02), (.95, .035), (1.1, .09)], rump=[(.3, .1), (.5, .01), (.7, 0), (1.2, .02)],
                  plan=(.07, .05), wrap=(.2, .1), lean=.15, inset=.055, shoulder=.055, crease=(.86, .01), dlo=(1.12, -2.1, .12, .1), pil=[-.12, -1.12], doors=(1.0, -.16, -1.16),
                  head='box', tail='tall', grille='bars', wheel=4, seat=(.2, -.75), clad=.52, rack=1),
    'hauler': dict(y0=.38, deck=[(2.65, .96), (2.55, 1.04), (2.2, 1.1), (1.75, 1.135), (1.5, 1.145), (0, 1.15), (-.7, 1.15), (-2.65, 1.14)],
                   roof=[(1.6, 1.12), (1.08, 1.56), (.8, 1.7), (.4, 1.77), (0, 1.775), (-.35, 1.74), (-.52, 1.66), (-.66, 1.15)],
                   nose=[(.3, .08), (.45, .01), (.6, 0), (.85, .015), (.98, .04), (1.1, .1)], rump=[(.3, .06), (.5, 0), (1.16, .01)],
                   plan=(.06, .03), wrap=(.2, .06), lean=.16, inset=.06, shoulder=.05, crease=(.84, .01), dlo=(1.4, -.47, .14, .06), pil=[.34], doors=(1.3, .32, -.54),
                   head='box', tail='tall', grille='block', wheel=4, seat=(.6, -.2), bed=(-.82, -2.52), clad=.5),
    'cube': dict(y0=.2, deck=[(2.55, .92), (2.45, 1.02), (2.25, 1.09), (2.0, 1.13), (0, 1.14), (-2.55, 1.14)],
                 roof=[(2.16, 1.1), (1.6, 1.82), (1.35, 2.04), (.95, 2.14), (0, 2.17), (-2.2, 2.17), (-2.42, 2.1), (-2.5, 1.15)],
                 nose=[(.15, .08), (.3, .01), (.45, 0), (.7, .015), (.9, .05), (1.02, .13)], rump=[(.15, .06), (.35, 0), (1.2, .01)],
                 plan=(.08, .03), wrap=(.24, .05), lean=.09, inset=.02, shoulder=.035, crease=(.8, .008), dlo=(1.93, .72, .16, 0), pil=[], doors=(1.72, .66, -.9),
                 head='tall', tail='tall', grille='bar', wheel=2, seat=(.95, None), blind=1),
    'tram': dict(y0=.3, deck=[(4.8, 1.12), (4.7, 1.16), (0, 1.17), (-4.8, 1.17)],
                 roof=[(4.79, 1.1), (4.66, 2.5), (4.5, 2.76), (4.2, 2.87), (0, 2.88), (-4.45, 2.88), (-4.68, 2.78), (-4.78, 1.15)],
                 nose=[(.25, .06), (.4, .01), (.6, 0), (1.2, .01)], rump=[(.25, .04), (.5, 0), (1.2, 0)],
                 plan=(.02, .01), wrap=(.13, .04), lean=.02, inset=.0, shoulder=.02, crease=(.72, .006), dlo=(4.45, -4.4, .03, 0), pil=[2.95, 1.2, -.5, -2.2, -3.6], doors=(4.25, 3.05, None),
                 head='bus', tail='tall', grille='none', wheel=5, seat=None, bus=1),
}


class Shape:
    def __init__(self, c, s):
        self.c, self.s = c, s
        self.hl, self.W = c['L'] / 2, c['W'] / 2
        self.deck, self.roof = curve(s['deck']), curve(s['roof'])
        self.nose, self.rump = curve(s['nose']), curve(s['rump'])
        self.ra = c['wr'] + (.075 if c.get('off') else .05)
        self.plate_y = .52 if not c.get('off') else .66
        self.bump_y = {'sedan': .655, 'coupe': .655}.get(c['cls'], .43 if not c.get('off') else .56)
        self.box = bool(s.get('bus') or c['cls'] == 'van')
        rz = [p[0] for p in s['roof']]
        self.r0, self.r1 = max(rz), min(rz)
        self.mid = 0.5 * (self.r0 + self.r1)
        # 侧面截面：从门槛到肩线的宽度比例
        b = .96
        self.sec = curve([(0, .925), (.1, .965), (.25, .985), (.5, 1), (.75, .992), (.92, .975), (1.1, b), (1.6, b)]) if not self.box else curve([(0, .96), (.12, .985), (.3, 1), (1, 1), (1.6, 1)])

    def half(self, z):
        a, b = self.s['plan']
        t = np.clip((z - .9) / (self.hl - .9), 0, 1) if not self.box else np.clip((z - self.hl + .8) / .8, 0, 1)
        u = np.clip((-z - .9) / (self.hl - .9), 0, 1) if not self.box else np.clip((-z - self.hl + .8) / .8, 0, 1)
        w = self.W * (1 - a * t ** 2.4 - b * u ** 2.4)
        if self.s.get('hip'):
            w = w + self.s['hip'] * (bump(z, self.c['rz'], .85) - .45) + self.s['hip'] * .4 * bump(z, self.c['fz'], .7) - .012
        return w

    def lower(self, x, y, z):
        c, s = self.c, self.s
        ax = np.abs(x)
        w = self.half(z)
        dk = self.deck(z)
        y0 = s['y0']
        t = (y - y0) / (dk - y0)
        cy, ca = s['crease']
        cy = cy + .025 * z / self.hl * -1
        side = w * self.sec(np.clip(t, 0, 1.5))
        side = side + ca * np.maximum(0, 1.25 - np.hypot((y - cy) / .11, .25)) * (1 - .6 * step(self.hl * .55, self.hl * .95, np.abs(z)))
        for a in (c['fz'], c['rz']):  # 轮眉
            r = np.sqrt((z - a) ** 2 + (y - c['wr']) ** 2)
            side = side + (.03 if c.get('off') else .016) * step(self.ra + .16, self.ra + .015, r)
            side = side + (.012 if c.get('off') else .009) * step(self.ra + .052, self.ra + .034, r)  # 轮眉翻边
        if not s.get('bus'):  # 车门下半内凹，裙边再鼓出来
            k = step(c['fz'] - self.ra - .02, c['fz'] - self.ra - .3, z) * step(c['rz'] + self.ra + .02, c['rz'] + self.ra + .3, z)
            side = side - (.020 if not self.box else .010) * k * bump(y, s['y0'] + .27, .15) + (.012 if not s.get('clad') else 0) * k * step(s['y0'] + .125, s['y0'] + .10, y)
        u = np.clip(ax / self.W, 0, 1.2)
        top = dk - s['shoulder'] * u ** 4 * (.6 if self.box else 1)
        fr = z > self.r0 - .25
        if not self.box:  # 引擎盖两道筋
            rid = .012 * bump(ax, .52 * self.W * (1 - .25 * np.clip((z - .9) / 1.4, 0, 1)), .16)
            top = top + np.where(fr, rid * step(self.hl - .05, self.hl - .5, z), 0)
            if s.get('hip'):  # 前翼子板隆起
                top = top + s.get('fender', .045) * bump(ax, (.78 if 'fender' not in s else .84) * self.W, .3 if 'fender' not in s else .36) * bump(z, c['fz'], .62 if 'fender' not in s else .72) + .03 * bump(ax, .8 * self.W, .28) * bump(z, c['rz'], .6)
        dT = (y - top) / np.sqrt(1 + np.minimum(self.deck.d(z), 2) ** 2)
        dS = ax - side
        pl = .3 if not self.box else .16
        if s.get('bus'):
            pl = .1
        dF = z - (self.hl - self.nose(y) - pl * u ** 3.2)
        dR = -z - (self.hl - self.rump(y) - pl * .75 * u ** 3.4)
        if not s.get('bus'):  # 保险杠比上面的面板略凸，后牌照陷在一个凹槽里
            yb = self.bump_y
            dR = dR - .014 * step(yb + .028, yb - .016, y)
            py = self.plate_y
            q = np.maximum(ax - .29, np.abs(y - py) - .085)
            dR = dR + .028 * step(.022, -.006, q)
            dF = dF + .010 * step(.02, -.004, np.maximum(np.maximum(ax - self.W * .62, s['y0'] + .07 - y), y - s['y0'] - .12))
        d = smax(dT, dS, .10 if not self.box else .05)
        d = smax(d, dF, .09)
        d = smax(d, dR, .08)
        return smax(d, y0 - y + .03 * np.clip(np.abs(z) - self.hl + .7, 0, 1), .05)

    def cabin(self, x, y, z):
        s = self.s
        ax = np.abs(x)
        w = self.half(z) - s['inset']
        wf, wr = s['wrap']
        u2 = np.clip(ax / self.W, 0, 1.1) ** 2
        ze = z + np.where(z > self.mid, wf, -wr) * u2 * step(0, .4, np.abs(z - self.mid))
        H = self.roof(ze) - .035 * u2
        g = np.clip(self.roof.d(ze), -12, 12)
        dR = (y - H) / np.sqrt(1 + g * g)
        dR = np.where((ze > self.r0) | (ze < self.r1), np.maximum(dR, np.maximum(ze - self.r0, self.r1 - ze)), dR)
        h = y - self.deck(z)
        dS = (ax - (w - s['lean'] * h - .16 * np.clip(h, 0, 1) ** 2 * (0 if self.box else 1))) / np.sqrt(1 + s['lean'] ** 2)
        d = smax(dR, dS, .10 if not self.box else .07)
        return np.maximum(d, self.deck(z) - .22 - y)

    def outer(self, x, y, z):
        c, s = self.c, self.s
        d = smin(self.lower(x, y, z), self.cabin(x, y, z), .035)
        if s.get('bed'):
            a, b = s['bed']
            q = np.maximum(np.maximum(np.abs(x) - self.W * .80, np.abs(z - (a + b) / 2) - (a - b) / 2), .70 - y)
            d = smax(d, -q, .02)
        if s.get('spoiler', 1) < .2:  # 鸭尾：尾箱后沿顺势翘起
            ax = np.abs(x)
            e = step(-self.hl + .34, -self.hl + .05, z)
            lip = np.maximum(np.maximum(y - self.deck(np.maximum(z, -self.hl + .05)) - .042 * e ** 1.6 * (1 - .75 * (ax / self.W) ** 4), self.deck(z) - .06 - y), np.maximum(ax - self.W * .84, np.maximum(z + self.hl - .36, -self.hl + .035 - z)))
            d = smin(d, lip, .045)
        if s.get('intake'):  # 车门后的进气口
            q = ell(np.abs(x), y, z, (self.W + .02, .60, -.60), (.13, .11, .24))
            d = smax(d, -q, .03)
        return d

    def arched(self, x, y, z):  # 远景用：轮拱直接挖在曲面里
        d, ax = self.outer(x, y, z), np.abs(x)
        for a in (self.c['fz'], self.c['rz']):
            r = np.sqrt((z - a) ** 2 + (y - self.c['wr']) ** 2) - self.ra
            d = smax(d, -np.maximum(r, self.W - .34 - ax), .012)
        return d

    def shell(self, x, y, z):
        d = self.outer(x, y, z)
        s = self.s
        fw = self.r0 - (.12 if not self.box else .1)
        rw = (s['seat'][1] - .55 if s['seat'] and s['seat'][1] is not None else (s['seat'][0] - .6 if s['seat'] else -self.hl + .3))
        rw = max(rw, self.r1 + .25)
        fl = s['y0'] + (.16 if not s.get('bus') else .1)
        tub = np.maximum(np.maximum(fl - y, z - fw), rw - z)
        # 轮拱上方不能挖穿
        for a in (self.c['fz'], self.c['rz']):
            r = self.ra + .05 - np.sqrt((z - a) ** 2 + (y - self.c['wr']) ** 2)
            tub = np.maximum(tub, np.minimum(r, np.abs(x) - self.W + .39))
        return np.maximum(d, -smax(d + (.045 if not s.get('bus') else .08), tub, .03))


def cast(f, uv, axis, start, stop):
    """从 start 往 stop 找第一次碰到曲面的位置"""
    uv = np.asarray(uv, F)
    n = 90
    T = np.linspace(start, stop, n, dtype=F)

    def at(t):
        a = {'x': (t, uv[:, 1], uv[:, 0]), 'z': (uv[:, 0], uv[:, 1], t), 'y': (uv[:, 0], t, uv[:, 1])}[axis]
        return [np.broadcast_to(q, len(uv)).astype(F) for q in a]
    D = np.stack([f(*at(np.full(len(uv), t, F))) for t in T], 1)
    hit = np.argmax(D < 0, 1)
    ok = (D < 0).any(1) & (hit > 0)
    a, b = T[np.maximum(hit - 1, 0)], T[hit]
    for _ in range(16):
        m = (a + b) / 2
        i = f(*at(m)) < 0
        a, b = np.where(i, a, m), np.where(i, m, b)
    return np.stack(at(b), 1), ok


def dense(pts, h=.03, closed=False):
    P = [np.array(p, float) for p in pts]
    if closed:
        P = P + [P[0]]
    o = [P[0]]
    for a, b in zip(P, P[1:]):
        n = max(1, int(np.ceil(np.linalg.norm(b - a) / h)))
        o += [a + (b - a) * i / n for i in range(1, n + 1)]
    return np.array(o[:-1] if closed else o)


COARSE = 1


def strip(part, f, uv, axis, start, stop, w, k, lift=.0015, closed=False, h=.03, raise_=0.0):
    """贴着曲面的窄条：门缝、密封条、饰条。raise_>0 时做成有厚度的饰条"""
    uv = dense(uv, h * COARSE, closed)
    P, ok = cast(f, uv, axis, start, stop)
    if ok.sum() < 2:
        return
    if not ok.all():
        if closed:
            closed = False
        P = P[ok]
    N = normals(f, P, .004)
    T = (np.roll(P, -1, 0) - np.roll(P, 1, 0)) if closed else np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-9
    B = np.cross(N, T)
    B /= np.linalg.norm(B, axis=1, keepdims=True) + 1e-9
    A, C = project(f, P + B * w / 2, 2) + N * lift, project(f, P - B * w / 2, 2) + N * lift
    m = len(P)
    prs = [(i, (i + 1) % m) for i in range(m if closed else m - 1)]

    def q(a, b, c, d, na, nb, nc, nd):
        part.add([a, b, c, a, c, d], [na, nb, nc, na, nc, nd], k)
    if k == GAP and COARSE == 1:  # 缝两边的钣金往里卷，边缘会亮一线
        ys = f.__self__.s.get('clad', f.__self__.s['y0'] + .085)
        for E, sg in ((A, 1), (C, -1)):
            O2 = project(f, E + B * sg * .008, 1) + N * .0012
            nt = N - B * sg * .75
            nt /= np.linalg.norm(nt, axis=1, keepdims=True)
            for i, j in prs:
                if np.linalg.norm(P[i] - P[j]) > .25:
                    continue
                t = [E[i], O2[i], O2[j], E[i], O2[j], E[j]]
                n3 = [nt[i], N[i], N[j], nt[i], N[j], nt[j]]
                if np.dot(np.cross(t[1] - t[0], t[2] - t[0]), N[i]) < 0:
                    t, n3 = t[::-1], n3[::-1]
                part.add(t, n3, PAINT if P[i][1] > ys else BLACK)
    for i, j in prs:
        if np.linalg.norm(P[i] - P[j]) > .25 * COARSE:
            continue
        if raise_:
            t = N * raise_
            q(A[i] + t[i], C[i] + t[i], C[j] + t[j], A[j] + t[j], N[i] + B[i] * .5, N[i] - B[i] * .5, N[j] - B[j] * .5, N[j] + B[j] * .5)
            q(A[i], A[i] + t[i], A[j] + t[j], A[j], B[i], B[i], B[j], B[j])
            q(C[i] + t[i], C[i], C[j], C[j] + t[j], -B[i], -B[i], -B[j], -B[j])
        else:
            q(A[i], C[i], C[j], A[j], N[i], N[i], N[j], N[j])


def lamps(sh):
    """大灯、尾灯、格栅轮廓。返回 [(种类, 多边形, 轴, 深度, 前后)]，只写右半边（x>0）"""
    s, W, hl = sh.s, sh.W, sh.hl
    n = float(sh.deck(hl))
    t = float(sh.deck(-hl))
    o = []
    kind = s['head']
    if kind == 'sharp':
        o.append(('head', rounded([(W * .46, n - .035), (W * 1.02, n + .055), (W * 1.02, n - .03), (W * .92, n - .085), (W * .50, n - .105)], .025), .13))
    elif kind == 'slit':
        y = n - (.02 if s.get('hip', 0) < .05 else .0)
        o.append(('head', rounded([(W * .50, y - .015), (W * 1.02, y + .10), (W * 1.02, y + .045), (W * .80, y - .035), (W * .54, y - .055)], .015), .15))
    elif kind == 'round':
        a = np.arange(20) / 20 * 2 * np.pi
        o.append(('head', [(W * .72 + .125 * np.cos(q), n - .02 + .115 * np.sin(q)) for q in a], .12))
    elif kind == 'box':
        o.append(('head', rounded([(W * .62, n - .03), (W * 1.02, n - .02), (W * 1.02, n - .19), (W * .62, n - .2)], .03), .11))
    elif kind == 'tall':
        o.append(('head', rounded([(W * .66, n - .0), (W * 1.02, n + .06), (W * 1.02, n - .16), (W * .74, n - .19), (W * .62, n - .12)], .03), .12))
    elif kind == 'bus':
        o.append(('head', rounded([(W * .60, .80), (W * .95, .82), (W * .95, .62), (W * .60, .62)], .05), .1))
    kind = s['tail']
    if kind == 'bar':
        o.append(('tail', rounded([(W * .34, t - .06), (W * 1.02, t - .035), (W * 1.02, t - .19), (W * .60, t - .2), (W * .34, t - .15)], .025), .07))
    elif kind == 'line':
        o.append(('tail', rounded([(-.001, t - .085), (W * .6, t - .075), (W * 1.02, t - .05), (W * 1.02, t - .125), (W * .6, t - .14), (-.001, t - .135)], .012), .06))
    elif kind == 'round':
        a = np.arange(18) / 18 * 2 * np.pi
        o.append(('tail', [(W * .78 + .085 * np.cos(q), t - .16 + .13 * np.sin(q)) for q in a], .06))
    elif kind == 'tall':
        y = t - (.03 if not s.get('bus') else .12)
        o.append(('tail', rounded([(W * .80, y), (W * 1.02, y), (W * 1.02, y - .36), (W * .80, y - .36)], .025), .06))
    g = s['grille']
    if g == 'wide':
        o += [('grille', rounded([(-.001, n - .045), (W * .40, n - .045), (W * .36, n - .2), (-.001, n - .22)], .02), .06), ('mesh', rounded([(-.001, .36), (W * .66, .36), (W * .74, .25), (-.001, .24)], .02), .06)]
    elif g == 'smile':
        o += [('mesh', rounded([(-.001, .40), (W * .5, .43), (W * .56, .36), (W * .44, .27), (-.001, .25)], .03), .06), ('grille', rounded([(-.001, n - .075), (W * .3, n - .07), (W * .3, n - .115), (-.001, n - .125)], .015), .04)]
    elif g == 'low':
        o += [('mesh', rounded([(-.001, .42), (W * .52, .42), (W * .62, .25), (-.001, .2)], .03), .08), ('mesh', rounded([(W * .74, .42), (W * .9, .46), (W * .9, .27), (W * .72, .24)], .02), .07)]
    elif g == 'fangs':
        o += [('mesh', rounded([(-.001, .22), (W * .4, .22), (W * .46, .14), (-.001, .13)], .015), .07), ('mesh', rounded([(W * .50, .30), (W * .88, .37), (W * .86, .16), (W * .54, .14)], .03), .1)]
    elif g == 'bars':
        o += [('grille', rounded([(-.001, n - .03), (W * .55, n - .03), (W * .55, n - .2), (-.001, n - .2)], .02), .06), ('mesh', rounded([(-.001, .68), (W * .6, .68), (W * .66, .54), (-.001, .54)], .02), .06)]
    elif g == 'block':
        o += [('grille', rounded([(-.001, n - .01), (W * .56, n - .01), (W * .56, n - .28), (-.001, n - .28)], .03), .07), ('mesh', rounded([(-.001, .6), (W * .5, .6), (W * .5, .5), (-.001, .5)], .02), .05)]
    elif g == 'bar':
        o += [('grille', rounded([(-.001, n - .06), (W * .58, n - .06), (W * .56, n - .13), (-.001, n - .13)], .015), .04), ('mesh', rounded([(-.001, .5), (W * .7, .5), (W * .74, .33), (-.001, .33)], .03), .06)]
    return o


def dlo(sh):
    """侧窗轮廓 (z, y)"""
    s = sh.s
    a, b, sf, sr = s['dlo']
    zz = np.linspace(a, b, 40)
    mt = .075 if not sh.box else .16
    if s.get('bus'):
        mt = .42
    lo = sh.deck(zz) + (.012 if not s.get('bus') else .06)
    # 顶边跟着实际车顶外沿走
    x = sh.half(zz) - s['inset'] - s['lean'] * .32
    u2 = np.clip(x / sh.W, 0, 1) ** 2
    ze = zz + np.where(zz > sh.mid, s['wrap'][0], -s['wrap'][1]) * u2 * step(0, .4, np.abs(zz - sh.mid))
    hi = sh.roof(ze) - .035 * u2 - mt
    k = hi - lo > .035
    zz, lo, hi = zz[k], lo[k], hi[k]
    top = list(zip(zz, hi))
    bot = list(zip(zz, lo))
    P = [tuple(p) for p in bot[::3] + [bot[-1]]] + [tuple(p) for p in top[::-1][::2] + [top[0]]]
    q = [P[0]]
    for p in P[1:]:
        if np.hypot(p[0] - q[-1][0], p[1] - q[-1][1]) > .015:
            q.append(p)
    return rounded(q, [.03 if i in (0, len(q) - 1) else .02 for i in range(len(q))], 3)


def screen(sh, front):
    """风挡轮廓 (x, y)，只写整条（左右对称）"""
    s = sh.s
    pts = s['roof'] if front else s['roof'][::-1]
    z0, y0 = pts[0]
    H = max(p[1] for p in s['roof'])
    base = float(sh.deck(z0)) + (.035 if front else .05)
    top = H - (.085 if not sh.box else .13)
    if s.get('bus'):
        base, top = (1.25, 2.42) if front else (1.5, 2.3)
    if s.get('blind') and not front:
        return None
    ys = np.linspace(base, top, 9)
    zs = np.linspace(z0, sh.mid, 200)
    R = []
    for y in ys:
        i = np.argmax(sh.roof(zs) > y + .0)
        z = zs[i] - (s['wrap'][0 if front else 1] * .55 * (1 if front else -1))
        h = y - float(sh.deck(z))
        R.append(max(.1, float(sh.half(z)) - s['inset'] - s['lean'] * max(h, 0) - .16 * max(h, 0) ** 2 * (0 if sh.box else 1) - (.075 if front else .10)))
    P = [(r, y) for r, y in zip(R, ys)]
    q = P + [(-r, y) for r, y in P[::-1]]
    return rounded(q, [.05 if i in (0, len(P) - 1, len(P), len(q) - 1) else 0 for i in range(len(q))], 4)


def cut(o, cutters):
    return boolean(o, cutters)


def seat(part, x, y, z, w=.5, k=1.0):
    if k < 1:  # 矮车的座椅整体压低
        q = Part()
        seat(q, 0, 0, 0, w)
        m = np.diag([1, k, 1, 1]).astype(float)
        m[:3, 3] = x, y, z
        part.merge(q, m)
        return
    rbox(part, w, .16, .5, SEAT, (x, y + .1, z), (-.12, 0, 0), .05, 3)
    for s in (1, -1):
        rbox(part, .09, .14, .46, SEAT, (x + s * (w / 2 - .035), y + .15, z), (-.1, 0, 0), .04, 3)
        rbox(part, .09, .46, .13, SEAT, (x + s * (w / 2 - .035), y + .47, z - .25), (-.24, 0, 0), .04, 3)
    rbox(part, w, .60, .13, SEAT, (x, y + .46, z - .30), (-.24, 0, 0), .05, 3)
    rbox(part, .27, .17, .09, SEAT, (x, y + .84, z - .40), (-.18, 0, 0), .04, 3)
    for s in (1, -1):
        tube(part, [(x + s * .05, y + .7, z - .36), (x + s * .05, y + .8, z - .385)], .008, CHROME, 5)


def interior(part, sh):
    s, W = sh.s, sh.W
    fl = s['y0'] + .16
    if s.get('bus'):
        for i in range(11):
            z = 3.0 - i * .62
            for q in (1, -1):
                if q < 0 and 0 < i < 3:
                    continue
                rbox(part, .86, .09, .42, SEAT, (q * .7, .95, z), r=.03)
                rbox(part, .86, .55, .08, SEAT, (q * .7, 1.22, z - .22), (-.15, 0, 0), .03)
        for z in np.arange(3.2, -4, -1.3):
            for q in (1, -1):
                tube(part, [(q * .3, .5, z), (q * .3, 2.65, z)], .018, AMBER, 6)
        for q in (1, -1):
            tube(part, [(q * .3, 2.5, 3.3), (q * .3, 2.5, -4.2)], .016, CHROME, 6)
        rbox(part, 2.1, .3, .4, INT, (0, 1.12, 4.3), r=.06)
        _wheel(part, .55, 1.38, 3.95, .22, .7)
        seat(part, .55, .85, 3.4, .5)
        return
    zs, zr = s['seat']
    y = fl + (.02 if not sh.c.get('off') else .12)
    if sh.box:
        y = fl + .28
    sx = min(.38, W * .42)
    for q in (1, -1):
        seat(part, q * sx, y, zs, .5 if W > .85 else .46, min(1, (sh.c['H'] - .13 - y) / .95))
    if zr is not None:
        rbox(part, W * 1.35, .17, .5, SEAT, (0, y + .12, zr), (-.1, 0, 0), .05, 3)
        rbox(part, W * 1.35, .58, .14, SEAT, (0, y + .46, zr - .3), (-.28, 0, 0), .05, 3)
        for q in (1, -1):
            rbox(part, .25, .14, .08, SEAT, (q * sx, y + .8, zr - .42), (-.2, 0, 0), .035, 3)
    zd = sh.r0 - (.52 if not sh.box else .42)
    dk = float(sh.deck(sh.r0 - .3))
    rbox(part, W * 1.5, .2, .42, INT, (0, dk - .06, zd), (.08, 0, 0), .06, 3)
    rbox(part, W * 1.5, .3, .28, INT, (0, dk - .25, zd - .04), (.2, 0, 0), .05, 2)
    rbox(part, .34, .09, .2, INT, (sx, dk + .05, zd - .12), (.1, 0, 0), .035, 3)  # 仪表罩
    rbox(part, .28, .16, .012, SCREEN, (0, dk + .035, zd - .24), (-.2, 0, 0), .01)
    rbox(part, .26, .06, .012, SCREEN, (sx, dk + .045, zd - .222), (-.2, 0, 0), .01)
    rbox(part, .2, .24, .9, INT, (0, y + .08, zs + .18), r=.04, seg=2)
    tube(part, [(0, y + .2, zs + .38), (0, y + .3, zs + .36)], .012, CHROME, 6)
    rbox(part, .05, .06, .05, GLOSS, (0, y + .32, zs + .355), r=.018)
    _wheel(part, sx, dk - .015, zd - .36, .185, .42)
    tube(part, [(sx, dk - .02, zd - .34), (sx, dk - .08, zd - .1)], .03, INT, 7)
    H = max(p[1] for p in s['roof'])
    rbox(part, .22, .06, .02, GLOSS, (0, H - .19, min(sh.r0 - .72, .55) if not sh.box else sh.r0 - .65), (-.15, 0, 0), .015)


def _wheel(part, x, y, z, r, tilt):
    a = np.arange(28) / 28 * 2 * np.pi
    c, s = np.cos(tilt), np.sin(tilt)
    # 盘面朝向驾驶员（-z 并略向上）
    P = [(x + r * np.cos(q), y + r * np.sin(q) * c, z + r * np.sin(q) * s) for q in a]
    tube(part, P, .0155, GLOSS, 7, closed=True)
    rbox(part, .13, .1, .04, INT, (x, y, z + .012), (tilt, 0, 0), .02)
    for q in (0, np.pi, -np.pi / 2):
        tube(part, [(x + .05 * np.cos(q), y + .05 * np.sin(q) * c, z + .05 * np.sin(q) * s + .01), (x + r * np.cos(q), y + r * np.sin(q) * c, z + r * np.sin(q) * s)], [.018, .012], ALU, 5)


def body(key, c, lod):
    s = S[c.get('like') or key]
    sh = Shape(c, s)
    W, hl = sh.W, sh.hl
    f = sh.outer
    P = Part()
    hi = lod == 0
    global COARSE
    COARSE = 1 if hi else 3.5
    lo, hiB = (-W - .12, s['y0'] - .06, -hl - .06), (W + .12, c['H'] + .06, hl + .06)
    h = .0125 if not s.get('bus') else .024
    if lod == 2:
        h *= 2
    shell = sh.shell if lod < 2 else sh.arched
    v, q = mesh(shell, lo, hiB, h)
    n = [34000, 5600, 1100][lod] * (1.3 if s.get('bus') and lod == 0 else 1)
    v, t = kit.decimate(v, q, int(n))
    v = project(shell, v, 2, .002, .01)
    side, ws, rw = dlo(sh), screen(sh, True), screen(sh, False)
    L = lamps(sh)
    zf = hl + .15
    if lod == 2:
        far(P, sh, v, t, side, ws, rw, L)
        return P, sh
    o = kit.obj(v, t, 'shell')
    glassy = kit.obj(v, t, 'gl')
    # 车窗
    cs = [prism(side, 'x', W * .28, W + .2), prism(side, 'x', -W - .2, -W * .28), prism(ws, 'z', sh.mid + .1, zf)]
    if rw:
        cs.append(prism(rw, 'z', -zf, sh.mid - .1))
    glass = []
    for q in cs:
        g = copy(glassy)
        boolean(g, [q], 'INTERSECT')
        gv, gt, gn = tris(g)
        k = np.abs(f(*gv[gt].reshape(-1, 3).T)).reshape(-1, 3).max(1) < .02
        if q is cs[2] or (rw and q is cs[-1]):
            k &= np.abs(gn[:, 0]) < .8
        p = gv[gt[k]].reshape(-1, 3)
        if len(p):
            p = project(f, p, 2)
            N = normals(f, p, .003)
            glass.append((p - N * .006, N))
        drop(g)
    boolean(o, cs)
    # 灯和格栅
    pieces, holes = [], []
    for kind, poly, depth in L:
        fr = kind != 'tail'
        sg = 1 if fr else -1
        mid = kind in ('grille', 'mesh') and poly[0][0] < .01 or kind == 'tail' and min(p[0] for p in poly) < .01
        polys = [[(x, y) for x, y in poly] + [(-x, y) for x, y in poly[::-1] if x > .001]] if mid else [poly, [(-x, y) for x, y in poly[::-1]]]
        for pg in polys:
            pg = [p for i, p in enumerate(pg) if np.hypot(p[0] - pg[i - 1][0], p[1] - pg[i - 1][1]) > 1e-3]
            xy = np.array([(np.clip(x, -W * .955, W * .955), y) for x, y in pg])
            hit, ok = cast(f, xy, 'z', sg * (hl + .1), sg * (hl - .75))
            z = np.where(ok, hit[:, 2], sg * (hl - .3))
            back = z - sg * depth
            pr = prism(pg, 'z', back, sg * (hl + .12))
            g = kit.obj(v, t, 'l')
            boolean(g, [pr], 'INTERSECT')
            gv, gt, gn = tris(g)
            k = (np.abs(f(*gv[gt].reshape(-1, 3).T)).reshape(-1, 3).max(1) < .02) & (gn[:, 2] * sg > -.2)
            p = project(f, gv[gt[k]].reshape(-1, 3), 2) if k.any() else np.zeros((0, 3), F)
            pieces.append((kind, pg, z, p, sg, depth))
            drop(g)
            holes.append(pr)
    wells = []
    for a in (c['fz'], c['rz']):
        an = np.arange(48 if hi else 20) / (48 if hi else 20) * 2 * np.pi
        ring = [(a + sh.ra * np.cos(q), c['wr'] + sh.ra * np.sin(q)) for q in an]
        wells += [prism(ring, 'x', W - .34, W + .25), prism(ring, 'x', -W - .25, -W + .34)]
    boolean(o, holes + wells)
    holes += wells
    # 深色下护板：沿水平线切开，边界才整齐
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(o.data)
    ysill = s.get('clad', s['y0'] + .085)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, ysill, 0), plane_no=(0, 1, 0), dist=1e-5)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(o.data)
    bm.free()
    gv, gt, gn = tris(o)
    m = gv[gt].mean(1).astype(F)
    x, y, z = m.T
    ghost = (poly2(z, y, side) < -.02) & (np.abs(x) > W * .5)
    ghost |= (poly2(x, y, ws) < -.02) & (z > sh.mid + .3) & (y > float(sh.deck(sh.r0)) - .05)
    if rw:
        ghost |= (poly2(x, y, rw) < -.02) & (z < sh.mid - .3)
    gt, gn = gt[~ghost], gn[~ghost]
    p = gv[gt]
    d = np.abs(f(*p.reshape(-1, 3).T)).reshape(-1, 3).max(1)
    cen = p.mean(1)
    skin = d < .010
    N = np.repeat(gn, 3, 0).reshape(-1, 3, 3)
    ps = project(f, p[skin].reshape(-1, 3), 2)
    ns = normals(f, ps, .0025).reshape(-1, 3, 3)
    bad = (ns * gn[skin][:, None]).sum(-1) < .55  # 棱边上的角用面法线
    ns = np.where(bad[..., None], gn[skin][:, None], ns)
    N[skin] = ns
    k = np.full(len(gt), PAINT)
    k[skin & (cen[:, 1] < ysill)] = BLACK
    if s.get('bed'):
        a, b = s['bed']
        k[(np.abs(cen[:, 0]) < W * .805) & (cen[:, 2] < a + .005) & (cen[:, 2] > b - .005) & (cen[:, 1] > .69)] = BLACK
    # 内表面和切口
    ins = ~skin
    arch = np.zeros(len(gt), bool)
    for a in (c['fz'], c['rz']):
        arch |= (np.hypot(cen[:, 2] - a, cen[:, 1] - c['wr']) < sh.ra + .012) & (np.abs(cen[:, 0]) > W - .35)
    k[skin & (gn[:, 1] < -.6) & (cen[:, 1] < ysill)] = WELL
    k[ins] = INT
    k[ins & arch] = WELL
    lampz = np.zeros(len(gt), bool)
    for kind, pg, z, _, sg, depth in pieces:
        A = np.array(pg)
        lampz |= ins & (cen[:, 2] * sg > hl - .95) & (cen[:, 0] > A[:, 0].min() - .01) & (cen[:, 0] < A[:, 0].max() + .01) & (cen[:, 1] > A[:, 1].min() - .01) & (cen[:, 1] < A[:, 1].max() + .01)
    k[lampz] = GLOSS
    # 窗框切口：漆面颜色只留外沿
    P.add(p.reshape(-1, 3), N.reshape(-1, 3), np.repeat(k, 3))
    drop(o)
    drop(glassy)
    for q in cs + holes:
        drop(q)
    for p, N in glass:
        P.add(p, N, GLASS)
    details(P, sh, pieces, side, ws, rw, hi)
    if hi:
        interior(P, sh)
    return P, sh


def far(P, sh, v, t, side, ws, rw, L):
    """最远一级：不切割，按位置分材质"""
    f, W, hl = sh.outer, sh.W, sh.hl
    # 细分一次让边界更准
    p = v[t]
    N = normals(f, p.reshape(-1, 3), .01).reshape(-1, 3, 3)
    cen = p.mean(1)
    n = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
    k = np.full(len(t), PAINT)
    k[cen[:, 1] < sh.s.get('clad', sh.s['y0'] + .085)] = BLACK
    x, y, z = cen.T.astype(F)
    k[(poly2(z, y, side) < .01) & (np.abs(n[:, 0]) > .5)] = GLASS
    k[(poly2(x, y, ws) < .02) & (z > sh.mid + .1) & (np.abs(n[:, 0]) < .75)] = GLASS
    if rw:
        k[(poly2(x, y, rw) < .02) & (z < sh.mid - .1) & (np.abs(n[:, 0]) < .75)] = GLASS
    for a in (sh.c['fz'], sh.c['rz']):
        k[(np.hypot(z - a, y - sh.c['wr']) < sh.ra + .03) & (np.abs(n[:, 0]) < .8)] = WELL
    P.add(p.reshape(-1, 3), N.reshape(-1, 3), np.repeat(k, 3))
    for kind, poly, depth in L:
        A = np.array(poly)
        a, b = A.min(0), A.max(0)
        sg = -1 if kind == 'tail' else 1
        b[0] = min(b[0], W * .93)
        mt = {'head': HEAD, 'tail': TAIL}.get(kind, BLACK)
        xs = np.linspace(a[0], b[0], 3)
        for q in (1, -1):
            for i in range(2):
                C, ok = cast(f, [(q * xs[i], a[1]), (q * xs[i + 1], a[1]), (q * xs[i + 1], b[1]), (q * xs[i], b[1])], 'z', sg * (hl + .1), sg * (hl - .7))
                if ok.all():
                    C[:, 2] += sg * .012
                    n4 = normals(f, C, .01)
                    if q * sg < 0:
                        C, n4 = C[::-1], n4[::-1]
                    P.add(C[[0, 1, 2, 0, 2, 3]], n4[[0, 1, 2, 0, 2, 3]], mt)


def details(P, sh, pieces, side, ws, rw, hi):
    c, s, f, W, hl = sh.c, sh.s, sh.outer, sh.W, sh.hl
    X = (W + .15, .2)

    def both(fn):
        q = Part()
        fn(q)
        if q.p:
            P.merge(q.mirror())
    for kind, pg, z, p, sg, depth in pieces:
        A = np.array(pg)
        x0, x1, y0, y1 = A[:, 0].min(), A[:, 0].max(), A[:, 1].min(), A[:, 1].max()
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        w, h = x1 - x0, y1 - y0
        out = 1 if cx > 0 else -1
        zc = lambda x: float(np.interp(x, *[a[np.argsort(A[:, 0])] for a in (A[:, 0], z)]))
        if kind in ('head', 'tail') and len(p):
            N = normals(f, p, .003)
            P.add(p + N * .001, N, LENS if kind == 'head' else TAIL)
        if kind == 'head':
            r = min(h * .36, .062)
            if s['head'] == 'round':
                lathe(P, [(0, .02), (.055, .015), (.062, 0), (.06, -.02)], HEAD, (cx, cy, zc(cx) - .06), n=18, axis='z')
                lathe(P, [(.066, .0), (.112, .03), (.118, .028), (.118, -.03)], CHROME, (cx, cy, zc(cx) - .055), n=22, axis='z')
            else:
                m = 3 if s['head'] in ('sharp', 'box') else 2
                for i in range(m):
                    a = (i + .5) / m
                    x = x0 + w * (.12 + .62 * a) if out > 0 else x1 - w * (.12 + .62 * a)
                    k = np.abs(A[:, 0] - x) < w * .3
                    yy = float(np.interp(x, [x0, x1], [cy, cy])) if s['head'] in ('box', 'bus') else float((A[k][:, 1].max() + A[k][:, 1].min()) / 2) if k.any() else cy
                    rr = r * (.9 if s['head'] != 'slit' else .62)
                    zz = zc(np.clip(x, -W * .9, W * .9)) - depth * .62
                    lathe(P, [(0, .018), (rr * .5, .014), (rr * .82, 0), (rr * .82, -.03)], HEAD, (x, yy, zz), n=14 if hi else 8, axis='z')
                    lathe(P, [(rr * .84, -.01), (rr * .9, .02), (rr * 1.08, .02), (rr * 1.1, -.03)], CHROME, (x, yy, zz), n=14 if hi else 8, axis='z')
                # 日行灯条，沿灯罩下沿
                e = [(x, y) for x, y in pg if y < cy]
                e = sorted(e)
                if len(e) > 1 and hi:
                    q = [(np.clip(x, -W * .93, W * .93) * .985 + cx * .015, y + .012) for x, y in e]
                    C, ok = cast(f, dense(q, .04), 'z', hl + .1, hl - .7)
                    if ok.sum() > 2:
                        C = C[ok]
                        C[:, 2] -= .02
                        tube(P, C, .0055, HEAD, 5)
            # 内罩
            rbox(P, w * .5, .012, .05, ALU, (cx - out * w * .06, y0 + h * .22, zc(cx - out * w * .06) - depth * .7), (0, -out * .25, 0), .004, 1)
        elif kind == 'tail':
            xs = dense([(x0 + (.02 if x0 > -.5 or s['tail'] != 'line' else .06), cy), (x1 - .02, cy)], .05)
        elif kind == 'grille':
            n = max(2, int(h / .033)) if hi else 2
            for i in range(n):
                y = y0 + h * (i + .5) / n
                hw = [a[0] for a in pg if abs(a[1] - y) < h * .5]
                xx = np.linspace(x0 + .02, x1 - .02, 9 if hi else 5)
                zz = np.interp(xx, *[a[np.argsort(A[:, 0])] for a in (A[:, 0], z)])
                tube(P, [(a, y, b - depth * .42) for a, b in zip(xx, zz)], .0075, CHROME if s['grille'] in ('wide', 'block') else GLOSS, 4)
            if s['grille'] == 'bars':
                for x in np.linspace(x0 + .06, x1 - .06, 7):
                    rbox(P, .035, h * .98, .04, PAINT, (x, cy, zc(x) - .03), r=.01, seg=1)
            strip(P, f, pg, 'z', hl + .1, hl - .6, .016, CHROME if s['grille'] in ('wide', 'block', 'smile', 'bar') else GLOSS, 0, True, .03, .006)
            lathe(P, [(0, .012), (.034, .01), (.04, 0), (.04, -.02)], CHROME, (0, cy if s['grille'] != 'smile' else cy + .09, zc(0) + (.004 if s['grille'] != 'smile' else .0)), n=20, axis='z')
        elif kind == 'mesh' and hi:
            nx = max(3, int(w / .05))
            for i in range(nx + 1):
                x = x0 + w * i / nx
                for d in (1, -1):
                    t = np.linspace(-1, 2, 60)
                    ins = poly2((x + d * h * t).astype(F), (y0 + h * t).astype(F), pg) < .004
                    if ins.sum() < 3:
                        continue
                    t = t[ins]
                    a, b, ya, yb = x + d * h * t[0], x + d * h * t[-1], y0 + h * t[0], y0 + h * t[-1]
                    tube(P, [(a, ya, zc(a) - depth * .6), ((a + b) / 2, (ya + yb) / 2, zc((a + b) / 2) - depth * .6), (b, yb, zc(b) - depth * .6)], .0045, GLOSS, 3, cap=False)
    # 密封条、饰条
    both(lambda q: strip(q, f, side, 'x', *X, .022, GLOSS, .001, True))
    if not s.get('bus') and not s.get('blind') and hi:
        both(lambda q: strip(q, f, [p for p in _belt(side)], 'x', *X, .014, CHROME, .002, False, .03, .006))
    for sc, a, b in ((ws, hl + .1, sh.mid), (rw, -hl - .1, sh.mid)):
        if sc:
            strip(P, f, sc, 'z', a, b, .045, GLOSS, -.002, True, .04)
    zz = lambda z, y: z
    for z in s['pil']:  # 窗柱
        yb, yt = float(sh.deck(z)) - .01, max(p[1] for p in side if abs(p[0] - z) < .2) + .01
        both(lambda q: strip(q, f, [(z + .02, yb), (z - .03, yt)], 'x', *X, .075 if not s.get('bus') else .06, GLOSS, .001))
    d = s['doors']
    sill = s['y0'] + .13
    G = .0075 if hi else .011
    if s.get('bus'):
        ys = [(d[0], .42), (d[0], 2.42), (d[1], 2.42), (d[1], .42)]
        for sg in (1, -1):
            q = Part()
            strip(q, f, ys, 'x', *X, .03, GLOSS, .002)
            strip(q, f, [((d[0] + d[1]) / 2, .42), ((d[0] + d[1]) / 2, 2.42)], 'x', *X, .03, GLOSS, .002)
            if sg < 0:
                P.merge(q, np.diag([-1, 1, 1, 1]))
        both(lambda q: [strip(q, f, [(4.6, y), (-4.7, y)], 'x', *X, w, k, .002) for y, w, k in ((1.12, .05, WHITE), (.55, .02, CHROME))])
        both(lambda q: [strip(q, f, [(z, .4), (z, 1.1)], 'x', *X, .01, GAP) for z in (-1.2, -2.0, -3.9, 1.6)])
    else:
        yb = lambda z: float(sh.deck(z)) - .015

        def seams(q):
            e = [d[0], d[1]] + ([d[2]] if d[2] is not None else [])
            for a, b in zip(e, e[1:]):
                ra = sh.ra + .07
                lo = []
                # 后门下角绕开轮拱
                for z in np.linspace(a, b, 14):
                    y = sill
                    for m in (c['rz'], c['fz']):
                        dz = abs(z - m)
                        if dz < ra:
                            y = max(y, c['wr'] + np.sqrt(ra * ra - dz * dz))
                    lo.append((z, y))
                strip(q, f, rounded([(a - .02, yb(a)), (a, .55 * yb(a) + .45 * lo[0][1])] + lo + [(b, .5 * yb(b) + .5 * lo[-1][1]), (b - (.03 if b != e[-1] or len(e) < 3 else .1), yb(b))], .04, 3), 'x', *X, G, GAP)
                zc = b + .16 if b < a else b
                hy = yb(zc) - .115
                x = cast(f, [(zc, hy)], 'x', *X)[0][0][0]
                rbox(q, .016, .026, .20, PAINT if not s.get('clad') else GLOSS, (x + .019, hy + .004, zc), (0, .02, 0), .008, 3)
                for e2 in (.085, -.085):  # 两端的支座
                    rbox(q, .026, .02, .022, PAINT if not s.get('clad') else GLOSS, (x + .008, hy + .004, zc + e2), r=.006, seg=2)
                strip(q, f, [(zc + .075 * np.cos(t), hy - .004 + .026 * np.sin(t)) for t in np.arange(14) / 14 * 2 * np.pi], 'x', *X, .026, GLOSS, .001, True, .02)
                if hi:
                    lathe(q, [(0, .004), (.007, .003), (.008, 0)], CHROME, (x + .001, hy - .035, zc - .06), (0, np.pi / 2, 0), n=10, axis='z')
        both(seams)
        if hi:  # 保险杠和翼子板的分缝、侧示廓灯、门把手后的凹窝、翼子板饰条
            def fender(q):
                yb = sh.bump_y
                a = c['rz'] - np.sqrt(max(.01, (sh.ra + .05) ** 2 - (yb - c['wr']) ** 2)) if abs(yb - c['wr']) < sh.ra else c['rz'] - .1
                strip(q, f, [(a, yb), (-hl + .14, yb + .005)], 'x', *X, G, GAP)
                yf = c['wr'] + sh.ra * .62
                a = c['fz'] + np.sqrt((sh.ra + .05) ** 2 - (yf - c['wr']) ** 2)
                strip(q, f, [(a, yf), (min(a + .22, hl - .2), yf + .035)], 'x', *X, G, GAP)
                for z, k in ((hl - .36, AMBER), (-hl + .3, TAIL)):
                    y = (yf if k == AMBER else yb) - .085
                    x, ok = cast(f, [(z, y)], 'x', *X)
                    if ok[0]:
                        n = normals(f, x, .004)[0]
                        rbox(q, .008, .022, .11, k, (x[0][0], y, z), (0, float(np.arctan2(n[0], n[2]) - np.pi / 2), 0), .004, 1)
            both(fender)
        # 引擎盖、尾箱
        nz = hl - .24
        w = lambda z: (float(sh.half(z)) - .11) * (.93 if not sh.box else 1)
        zc = sh.r0 + .02
        long_ = hl - zc > .7
        hood = [(w(zc) * .97, zc - .2), (w(zc) * .985, zc + .1), (w(nz) * .84, nz - .12), (w(nz) * .45, nz + .06), (0, nz + .09)] if long_ else [(w(zc) * .97, zc), (w(nz) * .8, nz + .08), (0, nz + .12)]
        if s['head'] == 'round':
            hood = [(w(zc) * .97, zc - .2), (w(zc) * .97, zc + .1), (w(nz) * .60, nz - .16), (w(nz) * .3, nz - .03), (0, nz)]
        H2 = [(x, z) for x, z in hood] + [(-x, z) for x, z in hood[-2::-1]]
        strip(P, f, rounded(H2, .22, 8), 'y', c['H'] + .1, .4, G, GAP)
        if c['cls'] in ('sedan', 'coupe', 'super'):
            zt = sh.r1 + .02
            tw = W * .74
            both(lambda q: (strip(q, f, [(tw * .97, zt + .1), (tw, -hl + .16)], 'y', c['H'] + .1, .5, G, GAP), strip(q, f, [(tw, float(sh.deck(-hl)) - .02), (tw * .97, .72), (tw * .5, .66), (0, .66)], 'z', -hl - .1, -hl + .5, G, GAP)))
        else:
            tw = W * (.80 if s['tail'] != 'round' else .66)
            top = c['H'] - .07 if not s.get('bed') else 1.1
            both(lambda q: strip(q, f, rounded([(0, top), (tw * (.82 if not sh.box else .95), top), (tw, float(sh.deck(-hl)) + .02), (tw * .98, s['y0'] + .28), (0, s['y0'] + .26)], .05, 3), 'z', -hl - .1, -hl + .75, G, GAP))
            if sh.box:
                strip(P, f, [(0, top), (0, s['y0'] + .26)], 'z', -hl - .1, -hl + .5, G, GAP)
        if hi:
            a = np.arange(16) / 16 * 2 * np.pi
            q = Part()
            strip(q, f, [(c['rz'] - .05 + .075 * np.cos(t), float(sh.deck(c['rz'])) - .13 + .065 * np.sin(t)) for t in a], 'x', *X, .006, GAP, closed=True)
            P.merge(q)
    # 车牌
    if not s.get('bus'):
        for sg in (1, -1):
            y = (.40 if sg > 0 else sh.plate_y) if not c.get('off') else (.62 if sg > 0 else sh.plate_y)
            if c['cls'] == 'super':
                y = .33 if sg > 0 else .5
            z = float(cast(f, [(0.0, y)], 'z', sg * (hl + .1), sg * (hl - .5))[0][0][2])
            tl = -.12 if sg > 0 else .1
            rbox(P, .46, .135, .014, GLOSS, (0, y, z + sg * .006), (tl * sg, 0, 0), .006, 1)
            rbox(P, .43, .11, .01, PLATE, (0, y, z + sg * .013), (tl * sg, 0, 0), .004, 1)
    else:
        for sg in (1, -1):
            rbox(P, .5, .14, .02, PLATE, (0, .5, sg * (hl + .0)), r=.004, seg=1)
    # 后视镜
    zm = (s['dlo'][0] - .02) if not s.get('bus') else hl - .1
    ym = float(sh.deck(zm)) + (.09 if not sh.box else .3)
    xm = float(sh.half(zm)) - s['inset'] * (1 if not sh.box else 0)

    def mirror(q):
        if s.get('bus'):
            tube(q, [(W - .05, 2.55, hl - .1), (W + .12, 2.55, hl + .12), (W + .14, 2.3, hl + .16)], .018, GLOSS, 6)
            rbox(q, .22, .42, .09, GLOSS, (W + .14, 2.1, hl + .16), r=.03)
            rbox(q, .18, .37, .01, CHROME, (W + .14, 2.1, hl + .11), r=.004, seg=1)
            return
        k = 1.35 if c.get('off') or sh.box else 1
        X0 = xm + .07
        fm = lambda x, y, z: smax(smax(sbox(x, y, z, (X0 + .035, ym + .035, zm + .02), (.115 * k ** .4, .066 * k, .075), .045), (zm - .03) - z, .01), ell(x, y, z, (X0 + .02, ym + .035, zm - .04), (.17 * k ** .4, .1 * k, .13)), .03)
        a = .22 * k
        mv, mq = mesh(fm, (X0 - a, ym - a, zm - .16), (X0 + a, ym + a, zm + .16), .009 if hi else .02)
        mv, mt = kit.decimate(mv, mq, 500 if hi else 110, False)
        mn = normals(fm, mv, .002)
        q.add(mv[mt].reshape(-1, 3), mn[mt].reshape(-1, 3), PAINT if not s.get('clad') else GLOSS)
        rbox(q, .17 * k ** .5, .105 * k, .006, CHROME, (X0 + .035, ym + .035, zm - .032), r=.003, seg=1)
        tube(q, [(xm - .16, ym - .062, zm + .012), (xm - .03, ym - .040, zm + .012), (xm + .1, ym - .005, zm + .012)], [.032, .030, .022], GLOSS, 7)
    both(mirror)
    if hi:
        # 雨刷
        for x, l in ((.12, .56), (-.42, .5)) if not s.get('bus') else ((.5, .8), (-.5, .8)):
            y0 = min(p[1] for p in ws)
            q = [(x + l * t, y0 + .008 + .035 * np.sin(t * 3.1)) for t in np.linspace(0, 1, 7)]
            C, ok = cast(f, q, 'z', hl + .1, sh.mid)
            if ok.all():
                C += normals(f, C, .004) * .014
                tube(P, C, .007, GLOSS, 4)
                tube(P, [C[0] + (0, -.02, .02), C[3] + (0, .006, .012)], .008, GLOSS, 4)
        if not s.get('bus'):  # 天线鳍
            zz = s['roof'][-3][0] + .1
            y = float(sh.roof(zz))
            rbox(P, .035, .06, .16, GLOSS if s.get('clad') else PAINT, (0, y + .015, zz), (.12, 0, 0), .015, 2, taper=(.4, .35))
    # 车标、牌照灯、掀背车的后雨刷
    if hi and not s.get('bus'):
        yy = sh.plate_y + (.17 if c['cls'] in ('sedan', 'coupe') else .28)
        z = cast(f, [(0.0, yy)], 'z', -hl - .1, -hl + .8)
        if z[1][0]:
            n = normals(f, z[0], .004)[0]
            lathe(P, [(0, .006), (.026, .005), (.034, 0), (.034, -.01)], CHROME, tuple(z[0][0]), (float(np.arcsin(np.clip(n[1], -1, 1))), np.pi, 0), n=20, axis='z')
        for x in (.12, -.12):
            z = float(cast(f, [(x, sh.plate_y + .083)], 'z', -hl - .1, -hl + .8)[0][0][2])
            rbox(P, .05, .012, .02, WHITE, (x, sh.plate_y + .083, z - .004), r=.003, seg=1)
        if rw and c['cls'] not in ('sedan', 'coupe', 'super') and not s.get('bed'):
            a0 = min(p[1] for p in rw)
            C, ok = cast(f, [(.02 + .36 * t, a0 + .02 + .05 * np.sin(t * 2.6)) for t in np.linspace(0, 1, 7)], 'z', -hl - .1, sh.mid)
            if ok.all():
                C += normals(f, C, .004) * .012
                tube(P, C, .006, GLOSS, 4)
                lathe(P, [(0, .02), (.018, .016), (.022, 0)], GLOSS, tuple(C[0]), (0, np.pi, 0), n=12, axis='z')
    # 排气管、扩散器
    if not s.get('bus'):
        y = s['y0'] + (.115 if not s.get('clad') else .03)
        ez = float(cast(f, [(.5 * W, max(y, s['y0'] + .08))], 'z', -hl - .1, -hl + .8)[0][0][2])
        xs = {'super': (.1,), 'coupe': (.52, .64)}.get(c['cls'], (.55,))
        for x in xs:
            for sg in ((1, -1) if c['cls'] in ('coupe', 'super', 'sedan') else (-1,)):
                r = .045 if c['cls'] in ('coupe', 'super') else .034
                lathe(P, [(r * .8, -.12), (r * .82, .0), (r, .005), (r, -.12)], CHROME, (sg * x * W, y, ez - .012), (0, np.pi, 0), n=14, axis='z')
                lathe(P, [(0, -.05), (r * .8, -.05)], WELL, (sg * x * W, y, ez - .012), (0, np.pi, 0), n=10, axis='z')
        if c['cls'] in ('coupe', 'super'):
            for x in np.linspace(-.42, .42, 5):
                rbox(P, .014, .08, .3, GLOSS, (x, s['y0'] + .085, ez + .14), (-.12, 0, 0), .004, 1)
            strip(P, f, [(x, s['y0'] + .06) for x in np.linspace(-W * .86, W * .86, 19)], 'z', hl + .1, hl - .6, .05, GLOSS, 0, False, .06, .02)  # 前唇
            both(lambda q: strip(q, f, [(c['fz'] - sh.ra - .03, s['y0'] + .06), (c['rz'] + sh.ra + .03, s['y0'] + .06)], 'x', *X, .05, GLOSS, 0, False, .1, .018))
    for x in (.55 * W, -.55 * W):  # 后雾灯、倒车灯
        if not s.get('bus'):
            z = float(cast(f, [(x, s['y0'] + .2)], 'z', -hl - .1, -hl + .5)[0][0][2])
            rbox(P, .16, .03, .012, REV, (x, s['y0'] + .2, z - .002), r=.004, seg=1)
    if s.get('spoiler'):
        k = s['spoiler']
        z = -hl + .17
        y = float(sh.deck(z))
        if k < .2:
            pass
        elif k < 0:
            ff = lambda x, yy, zz: smax(smax(np.abs(x) - W * .78, np.abs(yy - y - .035 - .05 * (z + .05 - zz) - .02 * (1 - (x / W) ** 2)) - .014, .01), np.abs(zz - z + .02) - .11, .02)
            mv, mq = mesh(ff, (-W, y - .06, z - .2), (W, y + .14, z + .16), .012)
            mv, mt = kit.decimate(mv, mq, 700 if hi else 160)
            mn = normals(ff, mv, .002)
            P.add(mv[mt].reshape(-1, 3), mn[mt].reshape(-1, 3), PAINT)
        else:
            for i in range(12):
                a, b = -1 + i / 6, -1 + (i + 1) / 6
                yy = lambda t: y + k + .03 * (1 - t * t)
                rbox(P, W * 1.75 / 12 * 1.02, .022, .24, GLOSS, ((a + b) / 2 * W * .875, yy((a + b) / 2), z - .02), (-.1, 0, -(b * b - a * a) * -.03), .006, 1)
            both(lambda q: (rbox(q, .012, .13, .27, GLOSS, (W * .88, y + k + .01, z - .02), r=.004, seg=1), rbox(q, .022, k + .02, .1, GLOSS, (W * .5, y + k / 2, z), (.2, 0, 0), .006, 1)))
    if s.get('rack'):
        H = c['H']
        both(lambda q: (tube(q, [(W * .62, H - .02, .35), (W * .62, H + .045, .25), (W * .62, H + .05, -1.75), (W * .62, H - .02, -1.88)], .017, GLOSS, 7)))
        for z in (0, -.75, -1.5):
            rbox(P, W * 1.24, .022, .05, GLOSS, (0, H + .055, z), r=.008, seg=1)
        # 备胎
        lathe(P, [(.0, .10), (.2, .10), (.215, .085), (.34, .085), (.365, .05), (.37, -.05), (.34, -.09), (0, -.09)], TIRE, (.12, 1.02, -hl - .07), (0, np.pi, 0), n=28 if hi else 12, axis='z')
        lathe(P, [(0, .115), (.17, .112), (.2, .098)], PAINT, (.12, 1.02, -hl - .07), (0, np.pi, 0), n=24 if hi else 10, axis='z')
    if s.get('clad'):  # 越野车：前后护杠、踏板、拖钩
        both(lambda q: rbox(q, .13, .05, c['wb'] - 2 * sh.ra - .1, BLACK, (W - .02, s['y0'] + .05, (c['fz'] + c['rz']) / 2), r=.02, seg=2))
        for sg in (1, -1):
            for x in (.42, -.42):
                tube(P, [(x - .03, .5, sg * (hl - .02)), (x - .03, .5, sg * (hl + .05)), (x + .03, .5, sg * (hl + .05)), (x + .03, .5, sg * (hl - .02))], .012, RED if 0 else CHROME, 6)
        for x in (W * .72, -W * .72):
            z = float(cast(f, [(x, .62)], 'z', hl + .1, hl - .5)[0][0][2])
            lathe(P, [(0, .02), (.045, .015), (.055, 0), (.055, -.03)], HEAD, (x, .62, z), n=16, axis='z')
    if s.get('bed'):
        both(lambda q: tube(q, [(W * .7, 1.13, -.86), (W * .66, 1.62, -.8), (0, 1.64, -.8)], .028, GLOSS, 8))
        rbox(P, W * 1.8, .17, .2, CHROME, (0, .52, -hl + .045), r=.035, seg=2)
        for i in range(9):
            rbox(P, .06, .012, 1.68, GLOSS, (-.64 + i * .16, .708, -1.67), r=.004, seg=1)
    if s.get('bus'):
        rbox(P, 1.9, .34, .05, GLOSS, (0, 2.63, hl - .115), (-.12, 0, 0), .02)
        rbox(P, 1.7, .24, .02, SIGN, (0, 2.63, hl - .085), (-.12, 0, 0), .006, 1)
        rbox(P, 1.7, .2, 2.4, WHITE, (0, 2.96, -1.2), r=.07, seg=3)
        rbox(P, 1.4, .16, 1.4, WHITE, (0, 2.95, 2.2), r=.06, seg=3)
        for i in range(6):
            rbox(P, 1.5, .02, .03, GLOSS, (0, .62 + i * .05, -hl - .004), r=.004, seg=1)
        for x in (1, -1):
            rbox(P, .5, .04, .015, AMBER, (x * .75, .56, hl + .003), r=.004, seg=1)
    # 警灯、出租顶灯
    if c.get('police'):
        y, z = c['H'], -.3
        rbox(P, 1.2, .03, .24, GLOSS, (0, y + .02, z), r=.01)
        for q in (1, -1):
            for i in range(3):
                rbox(P, .16, .075, .2, BLUE if q > 0 else RED, (q * (.16 + i * .175), y + .07, z), r=.022, seg=2, e=0)
        rbox(P, .12, .06, .18, WHITE, (0, y + .065, z), r=.015)
        zf = hl + .07
        for q in (1, -1):
            tube(P, [(q * .34, .34, hl - .03), (q * .34, .4, zf), (q * .34, .7, zf + .01)], .024, GLOSS, 7)
        for yy in (.45, .6):
            tube(P, [(-.55, yy, zf - .06), (-.4, yy, zf), (.4, yy, zf), (.55, yy, zf - .06)], .02, GLOSS, 7)
        tube(P, [(.45, y - .02, -1.25), (.45, y + .55, -1.4)], .004, GLOSS, 4)
    if c.get('taxi'):
        rbox(P, .56, .03, .2, GLOSS, (0, c['H'] + .015, -.35), r=.01)
        rbox(P, .5, .14, .16, SIGN, (0, c['H'] + .095, -.35), r=.03, seg=3, taper=(.86, .7))


def _belt(side):
    """侧窗下沿的点，按 z 排序"""
    P = np.array(side)
    zs = np.unique(np.round(P[:, 0], 2))
    o = []
    for z in np.linspace(P[:, 0].max() - .02, P[:, 0].min() + .02, 24):
        o.append((z, float(np.interp(z, *[a for a in _low(P)]))))
    return o


def _low(P):
    i = np.argsort(P[:, 0])
    Q = P[i]
    zs, ys = [], []
    for z in np.linspace(Q[0, 0], Q[-1, 0], 30):
        k = np.abs(Q[:, 0] - z) < .12
        if k.any():
            zs.append(z)
            ys.append(Q[k, 1].min())
    return np.array(zs), np.array(ys)


def wheel(style, lod):
    """归一化车轮：半径 1、宽 1（画面里再缩放），外侧朝 +x"""
    P = Part()
    R, w = .345, .24
    hw = w / 2
    n = [44, 22, 12][lod]
    off = style in (4, 5)
    rim = {0: .70, 1: .75, 2: .66, 3: .78, 4: .60, 5: .60}[style] * R
    # 轮胎：胎面有沟槽，胎侧有弧度
    pr = [(rim * .97, hw * .72), (rim, hw * .86), (rim + (R - rim) * .35, hw * 1.0), (R * .93, hw * .98), (R * .978, hw * .88), (R * .995, hw * .7)]
    if lod == 0:
        for g in (.45, 0, -.45):
            pr += [(R, hw * (g + .1)), (R * .972, hw * (g + .085)), (R * .972, hw * (g - .085)), (R, hw * (g - .1))]
    pr += [(R * .995, -hw * .7), (R * .978, -hw * .88), (R * .93, -hw * .98), (rim, -hw * .9), (rim * .96, -hw * .7)]
    lathe(P, pr[::-1], TIRE, n=n, axis='x', angle=40)
    if lod == 0:  # 胎面花纹块
        m = 36 if off else 60
        for i in range(m):
            a = i / m * 2 * np.pi
            for sg in (1, -1):
                rbox(P, hw * .3, .012 if off else .005, R * 2 * np.pi / m * (.55 if off else .7), TIRE, (sg * hw * .8, np.cos(a) * R * .985, np.sin(a) * R * .985), (a, 0, -sg * .25), 0, 1)
    MT = {0: ALU, 1: GLOSS, 2: ALU, 3: ALU, 4: GLOSS, 5: ALU}[style]
    lathe(P, [(rim * .99, hw * .74), (rim * 1.01, hw * .84), (rim * .965, hw * .86), (rim * .93, hw * .76), (rim * .90, hw * .2), (rim * .88, -hw * .8)][::-1], CHROME if style in (1, 3) else ALU, n=n, axis='x', angle=30)
    lathe(P, [(0, -hw * .35), (rim * .9, -hw * .35)][::-1], WELL, n=n, axis='x')
    if lod < 2:  # 刹车盘和卡钳
        lathe(P, [(rim * .28, -hw * .02), (rim * .74, -hw * .02), (rim * .74, -hw * .12), (rim * .3, -hw * .12)][::-1], DISC, n=n, axis='x')
        if style in (0, 1, 3):
            for a in (.5, .8, 1.1):
                rbox(P, .06, .075, .06, RED if style in (1, 3) else BLACK, (-hw * .02, np.cos(a) * rim * .68, np.sin(a) * rim * .68), (a, 0, 0), .012, 2)
    ns = {0: 5, 1: 10, 2: 8, 3: 5, 4: 6, 5: 8}[style]
    x0 = hw * (.55 if style != 5 else .3)
    for i in range(ns):
        a = i / ns * 2 * np.pi

        def spoke(a0, a1, r0, r1, wa, wb, th=.024, dx=.02):
            """由内到外的一根辐条，带中脊"""
            pts = []
            N = 6 if lod == 0 else 2
            for j in range(N + 1):
                t = j / N
                an, r = a0 + (a1 - a0) * t, r0 + (r1 - r0) * t
                w2 = (wa + (wb - wa) * t) / 2
                x = x0 + dx * np.sin(t * np.pi * .6) + .012 * t
                c, s = np.cos(an), np.sin(an)
                rad, tan = np.array([0, c, s]), np.array([0, -s, c])
                C = rad * r + np.array([x, 0, 0])
                pts.append([C - tan * w2 - np.array([th, 0, 0]), C - tan * w2 * .82, C + np.array([.007, 0, 0]), C + tan * w2 * .82, C + tan * w2 - np.array([th, 0, 0])])
            for A, B in zip(pts, pts[1:]):
                for u in range(4):
                    q = [A[u], A[u + 1], B[u + 1], B[u]]
                    nn = np.cross(q[1] - q[0], q[3] - q[0])
                    nn /= np.linalg.norm(nn) + 1e-9
                    if nn[0] < 0 and 0 < u < 3 or (u in (0, 3) and np.dot(nn, q[0] - np.mean(A, 0)) < 0):
                        q, nn = q[::-1], -nn
                    P.add([q[0], q[1], q[2], q[0], q[2], q[3]], [nn] * 6, MT)
        if style == 0:
            for sg in (1, -1):
                spoke(a + sg * .10, a + sg * .24, rim * .2, rim * .95, .034, .03)
        elif style == 1:
            spoke(a, a + .12, rim * .18, rim * .95, .026, .032)
        elif style == 2:
            spoke(a, a, rim * .3, rim * .95, .06, .075, dx=.008)
        elif style == 3:
            spoke(a, a + .35, rim * .18, rim * .66, .05, .04)
            for sg in (1, -1):
                spoke(a + .33, a + .35 + sg * .26, rim * .6, rim * .95, .036, .03, dx=.0)
        elif style == 4:
            spoke(a, a, rim * .2, rim * .95, .07, .085, .035, .012)
        else:
            spoke(a, a, rim * .4, rim * .92, .06, .07, .02, 0)
    r = rim * (.27 if style != 5 else .5)
    lathe(P, [(0, x0 + .016), (r * .55, x0 + .016), (r * .62, x0 + .008), (r, x0 + .004), (r * 1.05, x0 - .025)][::-1], MT, n=20 if lod == 0 else 10, axis='x')
    if lod == 0:
        lathe(P, [(0, x0 + .022), (r * .42, x0 + .02), (r * .46, x0 + .012)][::-1], CHROME, n=16, axis='x')
        for i in range(5 if style != 5 else 10):
            a = (i + .5) / (5 if style != 5 else 10) * 2 * np.pi
            lathe(P, [(0, .012), (.008, .011), (.0095, 0)][::-1], CHROME, (x0 + .003, np.cos(a) * r * .8, np.sin(a) * r * .8), n=6, axis='x')
    if off and style == 4 and lod < 2:  # 防脱圈
        for i in range(16 if lod == 0 else 0):
            a = i / 16 * 2 * np.pi
            lathe(P, [(0, .01), (.007, .009), (.008, 0)][::-1], CHROME, (hw * .85, np.cos(a) * rim * .985, np.sin(a) * rim * .985), n=6, axis='x')
    return P, (w, R)
