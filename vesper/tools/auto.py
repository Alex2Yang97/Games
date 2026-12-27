"""四款轿车、跑车和越野车：改自 Sketchfab 作者公开的原创车型（CC-BY，见 CREDITS.md）。
按材质对应到游戏的材质表，去掉商标、牌照和人物，按游戏里的轴距、车长、车高分段缩放，补上内饰、底板和车牌，分三级减面；轮子单独存成 wheel7–10。
原文件由 fetch_cast.py 下载到 tools/.assets/cars/<编号>.glb"""
import os

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import cars
import kit
from cars import ALU, AMBER, BLACK, BLUE, CHROME, DISC, GLASS, GLOSS, HEAD, INT, LENS, PAINT, PLATE, RED, SEAT, SIGN, TAIL, TIRE, WELL, WHITE
from kit import Part, rbox, tube

F = np.float32
DIR = os.path.join(os.environ.get('VESPER_ASSETS') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '.assets'), 'cars')
NO = -1
# file 文件；fwd 原模型里车头的方向；tire 轮胎的材质；by 材质 → 游戏材质；skip 名字里带这些字的物体不要；box 只取这个范围；
# cabin 要不要补程序生成的内饰；hub 半宽（车身在腰线以下最宽处，留空自动量）；plate 前后车牌的高度
M = {
    'adagio': dict(file='95f32d', wheel=7, fwd=(-1, 0), tire='Material.002', cabin=1, shelf=1, trim='Material.020', plate=(.40, .74), by={
        'Material.018': PAINT, 'Material.019': GLASS, 'Material.020': GLOSS, 'Material.021': GLOSS, 'Material.022': BLACK, 'Material.038': BLACK, 'Material.059': GLOSS, 'Material.060': GLOSS, 'Material.061': LENS, 'Material.062': CHROME,
        'Material.063': GLOSS, 'Material.064': GLOSS, 'Material.065': HEAD, 'Material.066': HEAD, 'Material.067': TAIL, 'Material.068': AMBER, 'Material.073': ALU, 'Material': CHROME, 'material_0': TAIL, 'Material.057': TAIL, 'Material.052': GLOSS, 'Material.056': BLACK,
        'Material.058': GLOSS, 'Material.069': CHROME, 'Material.070': CHROME, 'Material.071': NO, 'Material.072': NO, 'Material.001': ALU, 'Material.002': TIRE, 'Material.003': GLOSS, 'Material.004': CHROME, 'Material.005': DISC}),
    'cab': dict(file='bf29ac', wheel=8, fwd=(0, 1), tire='Tire', cabin=1, plate=(.36, .56), by={
        'Paint': PAINT, 'Mesh': BLACK, 'MatteBlack': BLACK, 'LightGlass': LENS, 'Chrome': CHROME, 'material': HEAD, 'Glass': GLASS, 'RearLightInner': TAIL, 'RearLED': TAIL, 'IndicatorLED': AMBER, 'GlossBlack': GLOSS, 'Tire': TIRE, 'BrakeDisc': DISC,
        'SilverWheel': ALU, 'BlackWheel': GLOSS, 'Caliper': RED, 'Logo': NO, 'NumberPlateF': NO, 'NumberPlateR': NO, 'Background': NO, 'FloorTiles': NO, 'FloorChrome': NO, 'FloorColour': NO}),
    'swallow': dict(file='28f4c2', wheel=9, fwd=(0, -1), tire='pasted__blinn1', cabin=0, plate=(.30, .57), by={
        'phong1': PAINT, 'phong2': GLOSS, 'phong5': BLACK, 'phong15': BLACK, 'phong19': TAIL, 'phong4': GLASS, 'phong14': ALU, 'phong6': INT, 'phong8': GLOSS, 'phong18': GLOSS, 'phong13': GLOSS, 'phong9': PAINT, 'phong25': GLASS, 'phong3': BLACK, 'phong10': CHROME,
        'phong7': BLACK, 'phong12': NO, 'phong17': CHROME, 'phong16': WELL, 'phong21': INT, 'phong23': GLOSS, 'phong22': HEAD, 'phong24': BLACK, 'phong29': ALU, 'phong26': INT, 'phong28': SEAT, 'phong30': GLOSS, 'pasted__phong19': CHROME, 'pasted__blinn1': TIRE,
        'pasted__phong16': GLOSS, 'pasted__phong13': GLOSS, 'pasted__phong12': ALU, 'pasted__phong14': RED, 'pasted__phongE3': GLOSS, 'pasted__phong28': GLOSS}),
    'rhino': dict(file='80fa8e', wheel=10, fwd=(-1, 0), tire='X_UCR_TIRES', cabin=0, plate=(.62, 1.10), box=(-8.6, -3.6), skip=('_020', '_DMG_'), spare=1, by={
        'X_UCR_PLASTIC_BLACK': BLACK, 'X_UCR_PLASTIC_GREY': INT, 'X_UCR_CARPAINT': PAINT, 'X_UCR_CHROME': ALU, 'X_UCR_LEATHER': SEAT, 'X_UCR_GLASS': GLASS, 'X_UCR_GREY': INT, 'X_UCR_TIRES': TIRE, 'X_UCR_LIGHT': HEAD, 'X_UCR_GLASS_RED': TAIL, 'X_UCR_WHITE': ALU,
        'G_SNOW': NO, 'X_MAN_SUIT': NO, 'X_MAN_HAIR': NO, 'X_MAN_SKIN': NO, 'X_MAN_EYE': NO}),
}
_k = lambda k, t: {q: k for q in t.split()}
M['wasp'] = dict(file='0897a9', wheel=11, fwd=(0, 1), tire='Tires', cabin=0, bike=1, by={
    **_k(ALU, 'outer_link_surface__0 Aluminum Shiny_Metal Dull_Metal Dark_Metal Engine_Bolt Headers Chain_Rollers Chain_Outer_Plates Chain_Inner_Plates Banjo_Bolt Brake_Pads Caliper_Spring'),
    **_k(BLACK, 'Black_Plastic Electrical Throttle_Cables Black_Rubber Dark_Shiny Clutch_Cable Coolant_Bottle Engine_Gray_Rough Engine_Gray_Smooth Engine_Bronze Black_Powder_Coating Black_Dull_Metal Seat'),
    **_k(GLOSS, 'Flat_Black_Paint Black_Paint Black_Plastic_Shiny Headlight_Casing'), **_k(AMBER, 'Brake_Fluid'), **_k(DISC, 'Anodized Forks Shock_Coil Brass'),
    'Glass': LENS, 'Milky_Plastic': LENS, 'Paint': PAINT, 'Chrome': CHROME, 'Material.004': WHITE, 'Tires': TIRE, 'Wheels': GLOSS, 'Red_Plastic_Shiny': TAIL, 'Projector_Source': HEAD, 'White_PCB': HEAD, 'SMD_LED': HEAD, 'SMD_LED_Center': HEAD})
M['patrol'] = dict(M['cab'], police=1)
M['cab'] = dict(M['cab'], taxi=1)
MIRROR = .62  # 比这个高（占车高的比例）的侧面突出算后视镜，不参与量车宽
# 各级的三角形预算：车身、玻璃、其他外装、内饰
KEEP = [(60000, 6000, 30000, 14000), (11000, 1000, 3600, 1400), (2100, 130, 330, 0)]


class Mesh:
    """整车读成一锅三角形：位置、法线、材质、连通块。坐标已转成游戏的 x 左 y 上 z 前"""

    def __init__(self, s):
        kit.reset()
        bpy.ops.import_scene.gltf(filepath=os.path.join(DIR, s['file'] + '.glb'))
        bpy.context.view_layer.update()
        fx, fy = s['fwd']
        R = np.array([(-fy, fx, 0), (0, 0, 1), (fx, fy, 0)], float)  # 上 × 前 = 左
        P, N, K, C, base = [], [], [], [], 0
        self.mats = list(s['by'])
        for o in [o for o in bpy.data.objects if o.type == 'MESH' and not any(q in o.name for q in s.get('skip', ()))]:
            me, mw = o.data, np.array(o.matrix_world)
            if not me.polygons:
                continue
            me.calc_loop_triangles()
            n = len(me.loop_triangles)
            L, V, m = np.empty(n * 3, np.int32), np.empty(n * 3, np.int32), np.empty(n, np.int32)
            me.loop_triangles.foreach_get('loops', L)
            me.loop_triangles.foreach_get('vertices', V)
            me.loop_triangles.foreach_get('material_index', m)
            co, cn = np.empty(len(me.vertices) * 3, F), np.empty(len(me.loops) * 3, F)
            me.vertices.foreach_get('co', co)
            me.corner_normals.foreach_get('vector', cn)
            p = co.reshape(-1, 3) @ mw[:3, :3].T + mw[:3, 3]
            if 'box' in s and not (s['box'][0] < p[:, 0].mean() < s['box'][1]):
                continue
            nn = cn.reshape(-1, 3) @ np.linalg.inv(mw[:3, :3])
            nm = [q.name if q else '' for q in me.materials]
            nm = [q if q in s['by'] else q.rsplit('.', 1)[0] for q in nm]
            k = np.array([self.mats.index(q) for q in nm])[m]
            f = V.reshape(-1, 3)
            if np.linalg.det(mw[:3, :3]) < 0:
                f, L = f[:, ::-1], L.reshape(-1, 3)[:, ::-1].reshape(-1)
            _, w = np.unique(np.round(p * 1e4).astype(np.int64), axis=0, return_inverse=True)
            c = comps(w.reshape(-1)[f])
            P.append(p[f.reshape(-1)] @ R.T)
            N.append(nn[L] @ R.T)
            K.append(k)
            C.append(c + base)
            base += c.max() + 1
        self.P, self.N, self.K, self.C = np.concatenate(P).reshape(-1, 3, 3), np.concatenate(N).reshape(-1, 3, 3), np.concatenate(K), np.concatenate(C)
        self.N /= np.linalg.norm(self.N, axis=2, keepdims=True) + 1e-12
        self.G = np.array([s['by'][q] for q in self.mats])[self.K]
        self.face()
        self.wheels(s)

    def face(self):
        """有些面正反颠倒：两边都看一眼，哪边更敞亮就朝哪边"""
        f = np.where(self.G != NO)[0]
        P = self.P[f] - self.P[f].reshape(-1, 3).mean(0)
        k = 4.6 / np.ptp(P[..., 2])
        P = (P * k).astype(F)
        g = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
        a = np.linalg.norm(g, axis=1, keepdims=True)
        g = (g / np.maximum(a, 1e-12)).astype(F)
        # 先让绕向和自带的法线一致
        bad = (g * self.N[f].mean(1)).sum(1) < 0
        solid = self.G[f] != GLASS
        T = np.arange(solid.sum() * 3).reshape(-1, 3)
        V = P[solid].reshape(-1, 3)
        c = P.mean(1)
        up, dn = kit.occlusion(c + g * 2e-3, g, V, T, 20, 2.5), kit.occlusion(c - g * 2e-3, -g, V, T, 20, 2.5)
        # 同一块连着、绕向一致的面一起表决，零星误判就不会留下花斑
        d = (up - dn) * np.where(bad, -1, 1) * a[:, 0]
        n = self.C.max() + 1
        vote, area = np.zeros(n), np.zeros(n)
        np.add.at(vote, self.C[f], d)
        np.add.at(area, self.C[f], a[:, 0])
        own = (up - dn) * np.where(bad, -1, 1)
        v = np.where(np.abs(own) > .30, own, (vote / np.maximum(area, 1e-12))[self.C[f]])
        turn = v < 0  # 自带的法线朝里
        self.N[f[turn]] *= -1
        w = turn != bad
        self.P[f[w]], self.N[f[w]] = self.P[f[w]][:, ::-1], self.N[f[w]][:, ::-1]
        print('  翻面', int(turn.sum()), '/', len(f), flush=True)

    def wheels(self, s):
        """按轮胎找四个轮子；整块都落在轮胎圆柱里的零件跟着轮子转（卡钳除外）"""
        t = self.K == self.mats.index(s['tire'])
        p = self.P[t].reshape(-1, 3)
        zm = (p[:, 2].min() + p[:, 2].max()) / 2
        self.hub, self.w = [], np.full(len(self.P), -1)
        n = self.C.max() + 1
        lo, hi = np.full((n, 3), 1e9), np.full((n, 3), -1e9)
        for a in range(3):
            np.minimum.at(lo[:, a], np.repeat(self.C, 3), self.P[..., a].reshape(-1))
            np.maximum.at(hi[:, a], np.repeat(self.C, 3), self.P[..., a].reshape(-1))
        e = hi - lo  # 只留圆的大块：别处也有用橡胶材质的
        rd = (np.abs(e[:, 1] - e[:, 2]) < e[:, 1] * .06) & (e[:, 1] > e[:, 0] * 1.4) & (e[:, 1] > .12 * np.ptp(self.P[..., 2])) & (e[:, 1] < .5 * np.ptp(self.P[..., 1]))
        p = self.P[t & (rd[self.C] if s.get('spare') else True)].reshape(-1, 3)
        zm = (p[:, 2].min() + p[:, 2].max()) / 2
        chain = np.isin(self.K, [i for i, q in enumerate(self.mats) if 'Chain' in q])
        xm = (p[:, 0].min() + p[:, 0].max()) / 2
        for i, (sx, sz) in enumerate(((1, 1), (-1, 1), (1, -1), (-1, -1))):
            q = p[((p[:, 0] - xm) * sx > (-1e9 if s.get('bike') else 0)) & ((p[:, 2] - zm) * sz > 0)]
            a, b = q.min(0), q.max(0)
            c, r, w = (a + b) / 2, (b[1] - a[1]) / 2, b[0] - a[0]
            d = np.hypot(self.P[..., 1] - c[1], self.P[..., 2] - c[2]).max(1)
            far = np.zeros(n)
            np.maximum.at(far, self.C, d)
            ok = (far < r * 1.012) & (lo[:, 0] > c[0] - w * .62) & (hi[:, 0] < c[0] + w * .62)
            self.w[ok[self.C] & (self.G != RED) & ~chain] = i
            self.hub.append((c, r, w))
        self.xm = xm


def comps(t):
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    n = t.max() + 1
    e = np.concatenate([t[:, :2], t[:, 1:]])
    l = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)))[1][t[:, 0]]
    return np.unique(l, return_inverse=True)[1].reshape(-1)


def thin(P, N, n, angle=40):
    """减面到 n 个三角形并重算法线；不需要减就原样返回。P、N 形状 (m,3,3)"""
    if len(P) <= n or not len(P):
        return P, N
    if n < 4:
        return P[:0], N[:0]
    v, i = np.unique(np.round(P.reshape(-1, 3) * 1e4).astype(np.int64), axis=0, return_inverse=True)
    f = i.reshape(-1, 3)
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 2] != f[:, 0])]
    o = kit.obj(v / 1e4, f)
    kit.apply(o, 'DECIMATE', ratio=n / max(len(f), 1))
    kit.smooth_obj(o, angle)
    me = o.data
    me.calc_loop_triangles()
    m = len(me.loop_triangles)
    L, V = np.empty(m * 3, np.int32), np.empty(m * 3, np.int32)
    me.loop_triangles.foreach_get('loops', L)
    me.loop_triangles.foreach_get('vertices', V)
    co, cn = np.empty(len(me.vertices) * 3, F), np.empty(len(me.loops) * 3, F)
    me.vertices.foreach_get('co', co)
    me.corner_normals.foreach_get('vector', cn)
    kit.drop(o)
    return co.reshape(-1, 3)[V].reshape(-1, 3, 3), cn.reshape(-1, 3)[L].reshape(-1, 3, 3)


def fit(m, s, c):
    """原尺寸 → 游戏尺寸：前悬、轴距、后悬各自缩放；高度以轮心为界；宽度量腰线以下的车身"""
    b = (m.w < 0) & (m.G != NO)
    p = m.P[b].reshape(-1, 3)
    zf, zr = (m.hub[0][0][2] + m.hub[1][0][2]) / 2, (m.hub[2][0][2] + m.hub[3][0][2]) / 2
    y0, yh = m.hub[2][0][1] - m.hub[2][1], m.hub[2][0][1]
    paint = m.P[b & (m.G == PAINT)].reshape(-1, 3)
    top = m.P[b & np.isin(m.G, [PAINT, GLASS, GLOSS])].reshape(-1, 3)[:, 1].max()
    low = paint[paint[:, 1] < y0 + (top - y0) * MIRROR]
    hw = np.abs(low[:, 0] - m.xm).max()
    if s.get('bike'):
        k = (c['fz'] - c['rz']) / (zf - zr)
        return lambda P, N: ((P - (m.xm, y0 + (yh - y0) - c['wr'] / k, zr)) * k + (0, 0, c['rz']), N)
    zs = [p[:, 2].min(), zr, zf, p[:, 2].max()], [-c['L'] / 2, c['rz'], c['fz'], c['L'] / 2]
    ys = [y0, yh, top], [0, c['wr'], c['H']]
    kx = c['W'] / 2 / hw
    print(f"  {c['key']} 宽 ×{kx:.3f} 长 {[round((zs[1][i+1]-zs[1][i])/(zs[0][i+1]-zs[0][i]), 3) for i in range(3)]} 高 {[round((ys[1][i+1]-ys[1][i])/(ys[0][i+1]-ys[0][i]), 3) for i in range(2)]}", flush=True)

    def line(v, a, b):
        o = np.interp(v, a, b)
        k0, k1 = (b[1] - b[0]) / (a[1] - a[0]), (b[-1] - b[-2]) / (a[-1] - a[-2])
        g = np.interp(v, [(a[i] + a[i + 1]) / 2 for i in range(len(a) - 1)], [(b[i + 1] - b[i]) / (a[i + 1] - a[i]) for i in range(len(a) - 1)])
        return np.where(v < a[0], b[0] + (v - a[0]) * k0, np.where(v > a[-1], b[-1] + (v - a[-1]) * k1, o)), g

    def to(P, N):
        x, (y, gy), (z, gz) = (P[..., 0] - m.xm) * kx, line(P[..., 1], *ys), line(P[..., 2], *zs)
        n = N / np.stack([np.full_like(gy, kx), gy, gz], -1)
        return np.stack([x, y, z], -1), n / (np.linalg.norm(n, axis=-1, keepdims=True) + 1e-12)
    return to


def body(key):
    s, c = M[key], cars.specs()[key]
    c.setdefault('rz', -.72), c.setdefault('fz', .72)
    m = Mesh(s)
    to = fit(m, s, c)
    P, N = to(m.P, m.N)
    b = (m.w < 0) & (m.G != NO)
    G = m.G.copy()
    cz = P[..., 2].mean(1)
    G[(G == TAIL) & (cz > -c['L'] * .3)] = AMBER  # 车头和后视镜上的是转向灯
    G[(G == RED)] = GLOSS if key == 'patrol' else RED  # 警车的红色会跟着警灯闪
    if key == 'adagio':
        G[(m.K == m.mats.index('Material.063')) & (cz > 1.5)] = HEAD
    if key == 'wasp':
        G[np.isin(G, [CHROME, WHITE]) & (cz < -.70)] = TAIL
    lo, hi = np.full((m.C.max() + 1, 3), 9.), np.full((m.C.max() + 1, 3), -9.)
    for q in range(3):
        np.minimum.at(lo[:, q], np.repeat(m.C, 3), P[..., q].reshape(-1))
        np.maximum.at(hi[:, q], np.repeat(m.C, 3), P[..., q].reshape(-1))
    word = (hi[:, 2] < -c['L'] * .36) & ((hi - lo)[:, 1] < .045) & ((hi - lo).max(1) < .08) & (hi[:, 1] > .7)  # 车尾的字母
    b &= ~(word[m.C] & np.isin(G, [CHROME, ALU]))
    G[(G == GLASS) & (P[..., 1].max(1) < c['H'] * .60) & (np.abs(P[..., 2]).min(1) > c['L'] * .30)] = LENS  # 灯罩
    if s.get('trim'):  # 不透明的假内胆只留挨着车框的一圈，正好是玻璃的黑边
        T = P[b & (G == PAINT)]
        tree = BVHTree.FromPolygons([tuple(map(float, q)) for q in T.reshape(-1, 3)], [(i * 3, i * 3 + 1, i * 3 + 2) for i in range(len(T))])
        for i in np.where(b & (m.K == m.mats.index(s['trim'])))[0]:
            b[i] = tree.find_nearest(Vector(P[i].mean(0).tolist()), .055)[0] is not None
    f = b & np.isin(G, [PAINT, GLASS, GLOSS])
    roof = BVHTree.FromPolygons([tuple(map(float, q)) for q in P[f].reshape(-1, 3)], [(i * 3, i * 3 + 1, i * 3 + 2) for i in range(f.sum())])
    hl = c['L'] / 2
    out = []
    for lod, (a, gl, ot, inn) in enumerate(KEEP):
        Q = Part()
        groups = [([PAINT], a), ([GLASS, LENS], gl), ([INT, SEAT, WELL], inn), ([k for k in range(24) if k not in (PAINT, GLASS, LENS, INT, SEAT, WELL)], ot)]
        for ks, n in groups:
            f = b & np.isin(G, ks)
            for k in ks:
                g = f & (G == k)
                if not g.any():
                    continue
                want = n * g.sum() / f.sum()
                if lod and g.sum() > 60:  # 细碎零件在中远处整块丢掉，省下的面留给大件
                    L = np.linalg.norm(P[g].reshape(-1, 3).max(0) - P[g].reshape(-1, 3).min(0))
                    cid, inv = np.unique(m.C[g], return_inverse=True)
                    lo, hi = np.full((len(cid), 3), 9.), np.full((len(cid), 3), -9.)
                    for q in range(3):
                        np.minimum.at(lo[:, q], np.repeat(inv, 3), P[g][..., q].reshape(-1))
                        np.maximum.at(hi[:, q], np.repeat(inv, 3), P[g][..., q].reshape(-1))
                    big = np.linalg.norm(hi - lo, axis=1) > min((.10, .32)[lod - 1], L * .4)
                    g[np.where(g)[0][~big[inv.reshape(-1)]]] = False
                p, nn = thin(P[g], N[g], int(want), 40 if lod < 2 else 55)
                lim = int(want * 2.6) + 40
                if lod == 2 and len(p) > lim:  # 碎片并不到一起，减不动：只留大的
                    o = np.argsort(-np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1))[:lim]
                    p, nn = p[o], nn[o]
                Q.add(p.reshape(-1, 3), nn.reshape(-1, 3), k)
        if lod < 2 and s['cabin']:
            q = Part()
            cars.interior(q, cars.Shape(c, cars.S['adagio']))
            ip, nn, k, e = q.arrays()  # 露到车外的零件不要：头顶上没有东西就是在外面
            w = np.unique(np.round(ip * 1e4).astype(np.int64), axis=0, return_inverse=True)[1].reshape(-1, 3)
            cid = comps(w)
            up = np.array([roof.ray_cast(Vector(v.tolist()), Vector((0, 1, 0)), 3)[0] is not None for v in ip.reshape(-1, 3, 3).mean(1)])
            good = np.bincount(cid, up) > np.bincount(cid) * .9
            g = np.repeat(good[cid], 3)
            Q.add(ip[g], nn[g], k[g])
            if s.get('shelf'):  # 原车只有一块不透明的假内胆：补后窗台板、门板和前围
                rbox(Q, 1.12, .04, .55, INT, (0, .94, -1.46), (.06, 0, 0), .015, 1)
                rbox(Q, 1.30, .60, .04, INT, (0, .66, -1.24), r=.01, seg=1)
                rbox(Q, 1.40, .05, .55, WELL, (0, .90, 1.02), (-.05, 0, 0), .015, 1)
                for q in (1, -1):
                    rbox(Q, .05, .42, 2.3, INT, (q * .74, .74, -.15), r=.02, seg=1)
        if s.get('bike'):
            rbox(Q, .16, .1, .008, PLATE, (0, .72, -.905), (.35, 0, 0), .003, 1)
            tube(Q, [(0, .72, -.90), (0, .84, -.76)], .012, BLACK, 5)
            out.append(Q)
            continue
        # 底板和轮拱里的暗面，免得从侧面看穿
        rbox(Q, c['W'] * .80, .05, c['L'] * .82, WELL, (0, c['wr'] * .62, 0), r=.02, seg=1)
        for z in (c['fz'], c['rz']):
            rbox(Q, c['W'] * .52, c['wr'] * 1.5, c['wr'] * 2.3, WELL, (0, c['wr'] * 1.32, z), r=.05, seg=1)
        for i, sg in enumerate((1, -1)):  # 车牌贴着车头车尾最外面的那一层
            y = s['plate'][i]
            f = b & (np.abs(P[..., 1] - y).min(1) < .06) & (np.abs(P[..., 0]).min(1) < .2)
            z = (P[f][..., 2] * sg).max() if f.any() else hl
            rbox(Q, .44, .12, .012, GLOSS, (0, y, sg * (z + .006)), r=.004, seg=1)
            rbox(Q, .40, .10, .012, PLATE, (0, y, sg * (z + .012)), r=.004, seg=1)
        if s.get('police'):
            y, z = c['H'], -.3
            rbox(Q, 1.2, .03, .24, GLOSS, (0, y + .02, z), r=.01)
            for q in (1, -1):
                for i in range(3):
                    rbox(Q, .16, .075, .2, BLUE if q > 0 else RED, (q * (.16 + i * .175), y + .07, z), r=.022, seg=2)
                if lod < 2:
                    tube(Q, [(q * .34, .34, hl - .03), (q * .34, .4, hl + .07), (q * .34, .7, hl + .08)], .024, GLOSS, 7)
            rbox(Q, .12, .06, .18, WHITE, (0, y + .065, z), r=.015)
            if lod < 2:
                for yy in (.45, .6):
                    tube(Q, [(-.55, yy, hl + .01), (-.4, yy, hl + .07), (.4, yy, hl + .07), (.55, yy, hl + .01)], .02, GLOSS, 7)
        if s.get('taxi'):
            rbox(Q, .56, .03, .2, GLOSS, (0, c['H'] + .015, -.35), r=.01)
            rbox(Q, .5, .14, .16, SIGN, (0, c['H'] + .095, -.35), r=.03, seg=3, taper=(.86, .7))
        out.append(Q)
    return out


def wheel(key):
    """归一化车轮：半径 1、宽 1，外侧朝 +x。取左后轮"""
    m = Mesh(M[key])
    c, r, w = m.hub[2]
    f = (np.isin(m.w, (2, 3)) if M[key].get('bike') else m.w == 2) & (m.G != NO)
    P, N = (m.P[f] - c) / (w, r, r), m.N[f] * (w, r, r)
    N /= np.linalg.norm(N, axis=2, keepdims=True) + 1e-12
    G, C = m.G[f], np.unique(m.C[f], return_inverse=True)[1].reshape(-1)
    out = []
    for lod, n in enumerate((14000, 2200, 560)):
        Q = Part()
        for k in np.unique(G):
            g = G == k
            if lod:  # 小螺丝之类远了就看不见
                e = np.array([np.ptp(P[C == q].reshape(-1, 3), 0)[1:].max() for q in range(C.max() + 1)])
                g &= (e > (.18, .5)[lod - 1])[C]
                if not g.any():
                    continue
            p, nn = thin(P[g] * (.65, 1, 1), N[g] / (.65, 1, 1), int(n * max(g.mean(), .12 if g.sum() > 60 else 0)), 35)
            nn = nn * (.65, 1, 1)
            Q.add((p / (.65, 1, 1)).reshape(-1, 3), (nn / (np.linalg.norm(nn, axis=2, keepdims=True) + 1e-12)).reshape(-1, 3), int(k))
        out.append(Q)
    return out


NAMES = ['adagio', 'cab', 'patrol', 'swallow', 'rhino', 'wheel7', 'wheel8', 'wheel9', 'wheel10', 'wasp', 'wheel11']


def bake(name):
    from bake import pack
    if name.startswith('wheel'):
        n = int(name[5:])
        return pack(wheel(next(k for k, v in M.items() if v['wheel'] == n)), name, {}, None, 32, .6)
    return pack(body(name), name, {'wheel': M[name]['wheel']}, 0.0, rays=40)
