"""人物：以 MakeHuman 的 CC0 人体、皮肤、衣服和头发为底，混出每个角色自己的体型和长相，
摆成游戏的站姿，合成图集，带骨骼权重、表情位移和三级细节。身高 1.78 米，面朝 +z，左手在 +x。"""
import glob
import os

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image, ImageFilter

import kit
import mh
from kit import Part, lathe, rbox, tube
from sdf import F, ell, mesh, normals, project, smax, smin, step

SKIN, HAIR, TOP, PANT, SHOE, EYE, DARK, ACC, METAL, SOLE, GOLD, VEST, LASH, TOOTH, GUM = range(15)
HIP, CHEST, HEAD, LUA, LFA, RUA, RFA, LTH, LSH, LFT, RTH, RSH, RFT = range(13)
AW, AH = 1024, 1536  # 每个角色两张图集：皮肤和头发、衣服
AS, CA, AF = {'asian': 1}, {'caucasian': 1}, {'african': 1}
MIX = {'asian': 1, 'caucasian': .55}
JACKET = [('male_casualsuit05', 'jacket')]

# skin 皮肤照片；body 体型；face 五官滑杆；wear 衣服（素材名, 上色方式）；hair/brow/lash 头发、眉、睫毛
LOOK = {
    'player': dict(sex=1, race=MIX, muscle=.45, weight=-.1, height=.2, ideal=.7, skin='young_asian_male', hair='short01', brow='eyebrow012', wear=JACKET + [('shoes06', 'shoe')],
                   face={'chin/chin-width': .15, 'chin/chin-jaw-drop': .2, 'nose/nose-hump': .15, 'cheek/cheek-bones': .3, 'eyes/eye-height2': -.1, 'mouth/mouth-scale-horiz': .1, 'head/head-age': .12}),
    'cop': dict(sex=1, race={'caucasian': 1, 'asian': .3}, muscle=.7, weight=.25, age=.25, skin='middleage_caucasian_male', hair='short02', brow='eyebrow009', cap='police', vest=1, wear=[('male_casualsuit01', 'shirt'), ('shoes03', 'shoe')],
                face={'chin/chin-width': .5, 'chin/chin-cleft': .5, 'head/head-square': .4, 'nose/nose-scale-vert': .3, 'nose/nose-width2': .3, 'mouth/mouth-scale-horiz': .3}),
    'gang': dict(sex=1, race={'african': .5, 'asian': .5}, muscle=.35, weight=-.2, skin='young_asian_male', hair='short01', brow='eyebrow004', wear=[('toigo_fisherman_sweater', 'top'), ('cortu_cargo_pants', 'pants'), ('shoes05', 'shoe')],
                 face={'nose/nose-hump': .5, 'cheek/cheek-volume': -.4, 'chin/chin-triangle': .3, 'nose/nose-width3': .4, 'eyes/eye-height2': -.3}),
    'm1': dict(sex=1, race={'african': 1, 'caucasian': .25}, muscle=.25, weight=-.35, height=.3, skin='young_african_male', hair='afro01', brow='eyebrow002', wear=[('male_casualsuit04', 'suit2'), ('shoes06', 'shoe')],
               face={'head/head-oval': .5, 'mouth/mouth-scale-horiz': .2, 'cheek/cheek-bones': .3}),
    'm2': dict(sex=1, race=CA, age=.75, weight=.35, muscle=-.1, skin='old_caucasian_male', hair='short02', brow='eyebrow009', beard='rehmanpolanski_beard_viking', wear=[('male_casualsuit03', 'suit2'), ('shoes01', 'shoe')],
               face={'nose/nose-scale-vert': .4, 'nose/nose-hump': .3, 'eyes/eye-bag': .4}),
    'm3': dict(sex=1, race=AS, age=.35, muscle=.1, weight=-.1, height=.2, skin='middleage_asian_male', hair='short04', brow='eyebrow001', wear=[('male_elegantsuit01', 'formal'), ('shoes03', 'shoe')],
               face={'head/head-rectangular': .5, 'nose/nose-scale-horiz': -.2, 'mouth/mouth-lowerlip-volume': -.3}),
    'm4': dict(sex=1, race={'caucasian': 1, 'asian': .5}, age=.3, weight=.75, muscle=.1, skin='middleage_caucasian_male', hair='short04', brow='eyebrow008', cap='ball', wear=[('namuhekam_male_polo_shirt', 'top'), ('cortu_cargo_pants', 'pants'), ('shoes05', 'shoe')],
               face={'head/head-round': .6, 'nose/nose-volume': .5, 'neck/neck-double': .6, 'cheek/cheek-volume': .4}),
    'f1': dict(sex=0, race={'african': 1, 'caucasian': .5}, ideal=.7, muscle=.05, weight=-.2, cup=-.1, skin='young_african_female', hair='long01', brow='eyebrow001', wear=[('female_casualsuit01', 'suit2'), ('shoes05', 'shoe')],
               face={'mouth/mouth-lowerlip-volume': .3, 'nose/nose-point': .3, 'eyes/eye-scale': .25, 'head/head-oval': .4}),
    'f2': dict(sex=0, race=AS, ideal=.6, weight=-.3, cup=-.3, skin='young_asian_female', hair='bob02', brow='eyebrow005', wear=[('toigo_shift_dress', 'dress'), ('toigo_ballet_flats', 'shoe')],
               face={'head/head-oval': .4, 'eyes/eye-scale': .2, 'nose/nose-scale-horiz': -.25}),
    'f3': dict(sex=0, race=AS, ideal=.5, age=.15, weight=-.15, muscle=.15, cup=-.2, skin='middleage_asian_female', hair='braid01', brow='eyebrow007', wear=JACKET + [('shoes01', 'shoe')],
               face={'chin/chin-triangle': .3, 'nose/nose-hump': .15, 'cheek/cheek-bones': .35}),
    'f4': dict(sex=0, race={'caucasian': 1, 'asian': .5}, ideal=.7, weight=-.2, cup=-.1, skin='young_caucasian_female', hair='ponytail01', brow='eyebrow001', wear=[('female_elegantsuit01', 'suit2'), ('toigo_ballet_flats', 'shoe')],
               face={'mouth/mouth-scale-horiz': .1, 'eyes/eye-scale': .2, 'cheek/cheek-bones': .3}),
    # 剧情人物：莫姨、阿柴、白鹭、老鲸
    'mo': dict(sex=0, race=AS, age=.85, weight=.4, cup=.2, skin='old_asian_female', hair='short04', brow='eyebrow010', apron=1, wear=[('male_casualsuit03', 'suit2'), ('shoes04', 'shoe')],
               face={'head/head-round': .5, 'cheek/cheek-volume': .3, 'mouth/mouth-angles': .5, 'eyes/eye-bag': .3}),
    'chai': dict(sex=1, race=MIX, muscle=.1, weight=-.45, skin='young_caucasian_male', hair='short02', brow='eyebrow002', cap='ball', wear=[('male_worksuit01', 'overall'), ('shoes02', 'shoe')],
                 face={'head/head-oval': .4, 'ears/ear-scale': .4, 'nose/nose-point': .3, 'eyes/eye-scale': .15, 'mouth/mouth-scale-horiz': .2}),
    'egret': dict(sex=0, race={'caucasian': 1, 'asian': .6}, age=.45, ideal=.6, weight=-.45, muscle=.2, cup=-.4, skin='middleage_caucasian_female', hair='ponytail01', brow='eyebrow007', wear=JACKET + [('shoes03', 'shoe')],
                  face={'cheek/cheek-bones': .6, 'chin/chin-prominent': .3, 'nose/nose-hump': .3, 'nose/nose-scale-horiz': -.3, 'mouth/mouth-scale-vert': -.2}),
    'whale': dict(sex=1, race=CA, age=1, weight=.95, muscle=.1, skin='old_caucasian_male', hair='short04', brow='eyebrow009', cap='fedora01', beard='rehmanpolanski_moustache_viking', wear=[('male_elegantsuit01', 'formal'), ('shoes01', 'shoe')],
                  face={'head/head-square': .4, 'nose/nose-volume': .7, 'neck/neck-double': .8, 'chin/chin-width': .4, 'eyes/eye-bag': .6}),
}
NAMES = list(LOOK) + ['pistol', 'rifle']


# ---- 图集 ----
def img(path, mode='RGB'):
    return Image.open(path).convert(mode)


def picks(folder, *keys, no=()):
    f = sorted(glob.glob(os.path.join(folder, '*.png')) + glob.glob(os.path.join(folder, '*.jpg')))
    g = [p for p in f if any(k in os.path.basename(p).lower() for k in keys) and not any(k in os.path.basename(p).lower() for k in no)]
    return g[0] if g else None


class Atlas:
    def __init__(self):
        self.skin = np.zeros((AH, AW, 4), F)
        self.skin[..., :3], self.skin[..., 3] = .632, 1
        self.cloth = np.full((AH, AW, 4), .5, F)
        self.cloth[..., 2], self.cloth[..., 3] = .632, 1

    @staticmethod
    def crop(im, uv, size, pad=.006):
        """只取 UV 用到的那一块，缩放到图集里的一格。返回 (图, 坐标换算)"""
        a, b = np.clip(uv.min(0) - pad, 0, 1), np.clip(uv.max(0) + pad, 0, 1)
        W, H = im.size
        box = (a[0] * W, (1 - b[1]) * H, b[0] * W, (1 - a[1]) * H)
        q = im.resize(size, Image.LANCZOS, box=box)
        return q, lambda t: np.stack([(t[:, 0] - a[0]) / (b[0] - a[0]), (b[1] - t[:, 1]) / (b[1] - a[1])], 1)

    @staticmethod
    def to(rect, f):
        x, y, w, h = rect
        return lambda t: np.stack([(x + 1 + np.clip(f(t)[:, 0], 0, 1) * (w - 2)) / AW, (y + 1 + np.clip(f(t)[:, 1], 0, 1) * (h - 2)) / AH], 1)


def lin(a):
    return (np.asarray(a, F) / 255) ** 2.2


def blur(a, r):
    return np.asarray(Image.fromarray(np.uint8(np.clip(a, 0, 1) * 255)).filter(ImageFilter.GaussianBlur(r)), F) / 255


# ---- 部件 ----
class Bit:
    """一块网格：顶点、三角形、逐角 UV、13 根骨头的权重、4 组表情位移、逐面材质"""

    def __init__(self, P, t, uv, W, K, E=None, N=None, n=(None, None, None), both=False, scalp=None):
        self.P, self.t, self.uv, self.W, self.both = P.astype(F), t.astype(np.int32), uv.astype(F), W.astype(F), both
        self.K = np.full(len(t), K, np.int32) if np.isscalar(K) else K
        self.E = np.zeros((len(P), NE, 3), F) if E is None else E
        self.H = np.zeros((len(P), 16), F)  # 手指
        self.sw = np.zeros(len(P), F)  # 飘动：正数是衣摆，负数是头发
        self.N = mh.vnormals(self.P, self.t) if N is None else N
        self.n, self.S = n, np.zeros(len(P), F) if scalp is None else scalp

    def cut(self, keep):
        self.t, self.uv, self.K = self.t[keep], self.uv[keep], self.K[keep]
        return self

    def lod(self, target):
        """减面，保留 UV 和权重"""
        if target is None or len(self.t) <= target:
            return self
        me = bpy.data.meshes.new('b')
        me.from_pydata(self.P.tolist(), [], self.t.tolist())
        o = bpy.data.objects.new('b', me)
        bpy.context.collection.objects.link(o)
        if len(me.polygons) != len(self.t):
            raise RuntimeError('面数对不上')
        me.uv_layers.new(name='u').data.foreach_set('uv', self.uv.reshape(-1))
        me.polygons.foreach_set('material_index', self.K)
        for k in range(15):
            me.materials.append(None)
        o.modifiers.new('w', 'WELD').merge_threshold = 1e-6
        m = o.modifiers.new('d', 'DECIMATE')
        m.ratio = target / len(self.t)
        m.use_collapse_triangulate = True
        dg = bpy.context.evaluated_depsgraph_get()
        e = o.evaluated_get(dg).to_mesh()
        e.calc_loop_triangles()
        P = np.empty(len(e.vertices) * 3, F)
        e.vertices.foreach_get('co', P)
        t, L, K = (np.empty(len(e.loop_triangles) * q, np.int32) for q in (3, 3, 1))
        e.loop_triangles.foreach_get('vertices', t)
        e.loop_triangles.foreach_get('loops', L)
        e.loop_triangles.foreach_get('material_index', K)
        uv = np.empty(len(e.loops) * 2, F)
        e.uv_layers[0].data.foreach_get('uv', uv)
        P, t, uv = P.reshape(-1, 3), t.reshape(-1, 3), uv.reshape(-1, 2)[L].reshape(-1, 3, 2)
        o.to_mesh_clear()
        bpy.data.objects.remove(o)
        bpy.data.meshes.remove(me)
        from scipy.spatial import cKDTree
        d, i = cKDTree(self.P).query(P, 3)
        w = 1 / (d + 1e-5)
        w = (w / w.sum(1, keepdims=True)).astype(F)
        mix = lambda A: (A[i] * w.reshape(w.shape + (1,) * (A.ndim - 1))).sum(1)
        N = mix(self.N)
        b = Bit(P, t, uv, mix(self.W), K, mix(self.E), N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9), both=self.both, scalp=mix(self.S))
        b.H, b.sw = self.H[i[:, 0]], mix(self.sw)
        return b


def islands(t, n):
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    e = np.concatenate([t[:, :2], t[:, 1:]])
    return connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)))[1]


def tree(P, t):
    return BVHTree.FromPolygons(P.tolist(), t.tolist(), epsilon=0)


def cover(P, N, tr, far, back=.004):
    """从皮肤往外看，会不会马上碰到布料或头发"""
    return np.array([tr.ray_cast(Vector((p - n * back).tolist()), Vector(n.tolist()), far)[0] is not None for p, n in zip(P, N)])


# 表情：每组由几个面部动作单元合成。顺序和 render/people.js 的 FACE 一致
UNITS = [
    {'eye-*-closure': 1}, {'eye-*-slit': .9, 'nose-compression': .25}, {'eye-*-opened-up': 1}, {'eyebrows-*-up': 1},
    {'eyebrows-*-inner-up': 1.1, 'eyebrows-*-extern-up': -.15}, {'eyebrows-*-down': 1.1, 'nose-compression': .35},
    {'mouth-corner-puller': 1, 'eye-*-slit': .25}, {'mouth-corner-puller': .5, 'mouth-upward-retraction': .7, 'eye-*-slit': .3}, {'mouth-depression': 1, 'neck-platysma': .3},
    {'mouth-compression': 1}, {'mouth-open': 1}, {'mouth-retraction': .8, 'mouth-part-later': .5}, {'mouth-protusion': .8, 'mouth-pursing': .6}, {'nose-*-elevation': 1, 'mouth-upward-retraction': .5, 'nose-*-dilatation': .5}]
NE = len(UNITS)
NEUTRAL = np.array([4 / AW, 4 / AH], F)
G13 = None


class Man:
    def __init__(self, name):
        global G13
        s = self.s = LOOK[name]
        self.name, self.bits, self.A = name, [], Atlas()
        V, T, t, tt, g = mh.base()
        self.V = mh.shape(s)
        self.pose = mh.Pose(self.V)
        self.G = mh.group13()
        self.P = self.pose.p(self.V)
        W = mh.rig()[2]
        self.W13 = W @ self.G
        U = [{k.replace('*', a): w for k, w in u.items() for a in (('left', 'right') if '*' in k else ('',))} for u in UNITS]
        rc = max(s['race'], key=s['race'].get)
        self.D = [mh.express(u, rc) for u in U]
        self.E = np.stack([self.pose.d(d) for d in self.D], 1).astype(F)
        self.H = W @ mh.fingers()
        self.wear()
        self.body(V, T, t, tt, g)
        self.head()
        self.extras()

    # 把一件素材摆到身上
    def fit(self, folder, name=None):
        f = mh.Fit(folder, name)
        P = f.place(self.V)
        W = f.blend(mh.rig()[2])
        W = np.maximum(W, 0)
        W /= np.maximum(W.sum(1, keepdims=True), 1e-6)
        self.fitH = W @ mh.fingers()
        return f, self.pose.p(P, W), W @ self.G, np.stack([self.pose.d(f.blend(d), W) for d in self.D], 1).astype(F)

    def garment(self, name, kind, rect, n):
        d = mh.find(name)
        f, P, W, E = self.fit(d)
        if kind == 'cap':
            P = self.hat(f)
        N = mh.vnormals(P, f.t)
        c = f.uv[f.tt].mean(1)
        plain = name == 'toigo_maga_hat'  # 帽子只借网格，不用它的贴图
        dp = None if plain else picks(d, 'diff', 'base_color', 'color') or picks(d, '', no=('norm', '_ao', 'rough', 'height', 'spec', 'bump'))
        S = rect[2:]
        rgb = lin(img(dp)) if dp else np.full((64, 64, 3), .4, F)
        if name in ('male_casualsuit04', 'female_casualsuit01', 'female_casualsuit02'):
            self.unlogo(rgb)
        H, Wd = rgb.shape[:2]
        tone = rgb[np.clip(((1 - c[:, 1]) * H).astype(int), 0, H - 1), np.clip((c[:, 0] * Wd).astype(int), 0, Wd - 1)]
        lum = tone @ np.array([.3, .55, .15], F)
        isl, y = islands(f.t, len(P))[f.t[:, 0]], P[f.t].mean(1)[:, 1]
        K = np.full(len(f.t), {'shoe': SHOE, 'pants': PANT, 'cap': ACC, 'dress': TOP}.get(kind, TOP), np.int32)
        top = {k: P[f.t[isl == k]].reshape(-1, 3) for k in np.unique(isl)}
        if kind in ('suit2', 'jacket', 'formal'):
            for k, q in top.items():
                if q[:, 1].min() < .84 and q[:, 1].max() < 1.12:
                    K[isl == k] = PANT
        if kind == 'jacket':  # 里面的衬衫
            red = tone[:, 0] > tone[:, 1] * 1.25
            for k in top:
                m = isl == k
                if K[m][0] == TOP and red[m].mean() > .5:
                    K[m] = ACC
        if kind == 'formal':
            K[(lum > .12) & (K == TOP)] = ACC
            K[(K == TOP) & (y > 1.2) & (np.abs(P[f.t].mean(1)[:, 0]) < .045) & (tone[:, 2] > tone[:, 0] * 1.18)] = DARK
        if kind == 'shirt':  # 连体的衬衫、皮带、裤子：按高度分
            self.waist = self.belt(P, f.t, lum) - .012
            K[(y < self.waist) & (W[f.t][:, :, [LFA, RFA, LUA, RUA]].sum((1, 2)) < .6)] = PANT
        if kind == 'overall':
            for k, q in top.items():
                K[isl == k] = ACC if lum[isl == k].mean() > .6 else TOP if len(q) > 900 else METAL
        if kind == 'shoe':
            for k, q in top.items():
                if q[:, 1].max() > .16:
                    K[isl == k] = DARK if lum[isl == k].mean() < .15 else ACC
        # 贴图：亮度按材质归一，颜色在游戏里再乘上去
        L = rgb @ np.array([.3, .55, .15], F)
        flat = np.maximum(blur(np.sqrt(np.clip(L, 0, 1)), max(H, Wd) / 40) ** 2, .004)
        det = L / flat
        gain = np.ones_like(L)
        big = Image.new('L', (Wd, H), 0)
        from PIL import ImageDraw
        dr = ImageDraw.Draw(big)
        ks = sorted(set(K.tolist()))
        for q, k in zip(f.uv[f.tt], K):
            dr.polygon([(float(u) * Wd, float(1 - v) * H) for u, v in q], fill=ks.index(k) + 1, outline=ks.index(k) + 1)
        big = np.asarray(big.filter(ImageFilter.MaxFilter(5)))
        out = np.full_like(L, .4)
        for i, k in enumerate(ks):
            m = big == i + 1
            if m.any():
                p_ = .45 if kind == 'jacket' and k == ACC else 1
                mean = max(float(np.exp(np.log(np.maximum(L[m], .002)).mean())), .004)
                out[m] = np.clip((L[m] / mean) ** p_, .12, 2.4) * .4
        ao = picks(d, '_ao', '-ao')
        nm = picks(d, 'norm')
        im = lambda a: Image.fromarray(np.uint8(np.clip(a, 0, 1) * 255))
        a, to = Atlas.crop(im(np.sqrt(out)), f.uv[f.tt].reshape(-1, 2), S)
        x, yy, w, h = rect
        C = self.A.cloth[yy:yy + h, x:x + w]
        C[..., 2] = np.asarray(a, F) / 255
        if ao:
            C[..., 3] = np.asarray(Atlas.crop(img(ao, 'L'), f.uv[f.tt].reshape(-1, 2), S)[0], F) / 255
        if nm:
            q = np.asarray(Atlas.crop(img(nm), f.uv[f.tt].reshape(-1, 2), S)[0], F) / 255
            C[..., 0], C[..., 1] = q[..., 0], q[..., 1]
        else:
            g = np.sqrt(np.clip(det, 0, 3))
            r = np.asarray(Atlas.crop(im(g / 2), f.uv[f.tt].reshape(-1, 2), S)[0], F) / 255 * 2
            C[..., 0], C[..., 1] = .5 - np.gradient(r, axis=1) * .9, .5 + np.gradient(r, axis=0) * .9
        uv = Atlas.to(rect, to)(f.uv[f.tt].reshape(-1, 2)).reshape(-1, 3, 2)
        b = Bit(P, f.t, uv, W, K, E, N, n, both=True)
        b.H = self.fitH
        self.bits.append(b)
        return f, b

    def hat(self, f):
        """帽子不跟五官变形：先戴在标准头上，再按头骨大小整体缩放"""
        V0 = mh.base()[0]
        P = f.place(V0)
        i = np.unique(mh.base()[2][mh.base()[4] == 'body'])
        up = i[V0[i, 1] > 7.9]
        up = up[(np.abs(V0[up, 0]) < .62) | (V0[up, 1] > 8.1)]
        a0, a1, b0, b1 = V0[up].min(0), V0[up].max(0), self.P[up].min(0), self.P[up].max(0)
        k = (b1 - b0) / (a1 - a0)
        return ((P - a0) * k + b0).astype(F)

    @staticmethod
    def unlogo(a):  # 胸前的标志盖成普通布料
        H, W = a.shape[:2]
        g = a[..., 0] / np.maximum(a[..., 2], 1e-3)
        L = a.mean(-1)
        m = (g > .55) & (L > .02)
        m = np.asarray(Image.fromarray(np.uint8(m * 255)).filter(ImageFilter.MaxFilter(9)))[..., None] > 0
        q = np.stack([blur(np.sqrt(a[..., i]), 24) ** 2 for i in range(3)], -1)
        yy, xx = np.mgrid[:H, :W]
        # 只处理上半张里的衣身
        box = (yy < H * .42)[..., None]
        base = np.median(a[int(H * .22):int(H * .34), int(W * .1):int(W * .3)].reshape(-1, 3), 0)
        n = a[(yy + int(H * .13)) % H, xx]
        ok = (np.abs(n - base).sum(-1) < base.sum() * .5)[..., None]
        a[:] = np.where(m & box, np.where(ok, n, base), a)

    @staticmethod
    def belt(P, t, lum):
        """皮带上沿的高度：腰部前面最暗的一圈"""
        c = P[t].mean(1)
        ys = np.arange(.90, 1.10, .008)
        v = [lum[(np.abs(c[:, 1] - y) < .008) & (c[:, 2] > .04) & (np.abs(c[:, 0]) < .1)].mean() if ((np.abs(c[:, 1] - y) < .008) & (c[:, 2] > .04)).any() else 9 for y in ys]
        return float(ys[int(np.nanargmin(v))]) + .022

    def wear(self):
        w = self.s['wear']
        cl = [x for x in w if x[1] != 'shoe']
        self.fits = []
        self.hide = set()
        for i, (n, kind) in enumerate(cl):
            r = (0, 16, 1024, 1008) if len(cl) == 1 else [(0, 16, 1024, 560), (0, 576, 1024, 448)][i]
            tri = [None, 2600, 620] if len(cl) == 1 else [None, 1400, 330]
            f, b = self.garment(n, kind, r, tri)
            self.fits.append(b)
            self.hide.update(f.hide.tolist())
        if len(self.fits) > 1:
            t, p = self.fits
            up = step(.90, .95, p.P[:, 1])
            p.P = (p.P - p.N * (.012 * up)[:, None]).astype(F)
            hem = np.quantile(t.P[:, 1], .01)
            drop = .055 if self.name == 'gang' else .02
            low = step(1.12, hem, t.P[:, 1]) * (t.W[:, [LFA, RFA, LUA, RUA]].sum(1) < .3)
            t.P[:, 1] -= (drop * low).astype(F)  # 下摆放长，再套到裤腰外面
            q0 = mh.base()
            bt = q0[2][q0[4] == 'body']
            tr = tree(np.concatenate([p.P, self.P]), np.concatenate([p.t, bt[(self.P[bt][:, :, 1].max(1) < 1.12) & (self.W13[bt][:, :, [LFA, RFA, LUA, RUA]].sum((1, 2)) < .3)] + len(p.P)]))
            lo = np.where(low > .05)[0]
            D = t.P[lo] * (1, 0, 1) + (0, 0, .01)
            D /= np.linalg.norm(D, axis=1, keepdims=True)
            g = np.zeros(len(t.P), F)
            for i, d in zip(lo, D):
                for dy in (-.012, 0, .012):
                    h = tr.ray_cast(Vector((t.P[i] + d * .10 + (0, dy, 0)).tolist()), Vector((-d).tolist()), .16)
                    if h[0] is not None:
                        g[i] = max(g[i], .10 - h[3] + .011)
            base = g.copy()
            for _ in range(8):  # 撑开的量在相邻顶点间抹匀
                a, c = np.zeros_like(g), np.zeros_like(g)
                for k in range(3):
                    np.add.at(a, t.t[:, k], g[t.t].mean(1))
                    np.add.at(c, t.t[:, k], 1)
                g = np.maximum(a / np.maximum(c, 1), base)
            t.P[lo] += (D * g[lo][:, None]).astype(F)
            hem -= drop
            p.cut(~(p.P[p.t][:, :, 1].min(1) > hem + .07))
        for n, kind in w:
            if kind == 'shoe':
                f, b = self.garment(n, kind, (0, 1024, 512, 512), [None, 700, 160])
                self.hide.update(f.hide.tolist())
                if self.fits[0].P[:, 1].min() < .2 or len(self.fits) > 1:
                    b.cut(~(np.isin(b.K, [ACC, DARK]) & (b.P[b.t][:, :, 1].min(1) > .105)))
                self.fits.append(b)

    def body(self, V, T, t, tt, g):
        s, P = self.s, self.P
        m = (g == 'body')
        t, tt = t[m], tt[m]
        N = mh.vnormals(P, t)
        isl = islands(tt, len(T))[tt[:, 0]]
        nose = np.argmin(np.abs(P[t].mean(1) - (0, 1.63, .2)).sum(1))
        head = isl == isl[nose]
        hand = np.abs(P[t].mean(1)[:, 1] - .82) < .115
        hand &= self.W13[t[:, 0]][:, [LFA, RFA]].sum(1) > .9
        uvc = T[tt]
        hand &= uvc[:, :, 1].max(1) < .24
        # 藏在衣服下面的皮肤不画
        gone = np.zeros(len(P), bool)
        gone[[i for i in self.hide if i < len(P)]] = True
        tr = tree(np.concatenate([b.P for b in self.fits]), np.concatenate([b.t + o for b, o in zip(self.fits, np.cumsum([0] + [len(b.P) for b in self.fits]))]))
        used = np.unique(t)
        cv = np.zeros(len(P), bool)
        cv[used] = cover(P[used], N[used], tr, .07)
        ring = np.zeros(len(P), F)  # 边上留一圈
        np.maximum.at(ring, t.reshape(-1), np.repeat((~cv[t]).any(1).astype(F), 3))
        ring2 = np.zeros(len(P), F)
        np.maximum.at(ring2, t.reshape(-1), np.repeat((ring[t] > 0).any(1).astype(F), 3))
        inner = ring2 == 0
        kill = (gone[t].all(1)) | (inner[t].all(1) & (P[t].mean(1)[:, 1] < 1.5))
        inside = np.isin(isl, [k for k in np.unique(isl) if (isl == k).sum() < 700 and self.P[t[isl == k]].mean((0, 1))[1] > 1.5])  # 口腔
        keep = ~kill
        # 皮肤照片：按平均肤色归一
        im = img(picks(mh.find(s['skin']), 'diff'))
        A = lin(im)
        H, W = A.shape[:2]
        face = A[int(H * .42):int(H * .66), int(W * .80):int(W * .93)].reshape(-1, 3)
        mean = np.median(face, 0)
        q = np.clip(A / mean * .4, 0, 1)
        L = A.mean(-1)
        hp = np.clip(.5 + (np.sqrt(L) / np.maximum(blur(np.sqrt(np.clip(L, 0, 1)), 5), .02) - 1) * 2.2, 0, 1)
        rgba = Image.fromarray(np.uint8(np.concatenate([np.sqrt(q), hp[..., None]], -1) * 255), 'RGBA')
        uv = np.zeros((len(t), 3, 2), F)
        rest = ~head & ~hand
        for sel, rect in ((head, (0, 0, 592, 1112)), (hand, (592, 824, 432, 288)), (rest, (424, 1112, 600, 424))):
            if not (sel & keep).any():
                continue
            z = uvc[sel & keep].reshape(-1, 2)
            a, to = Atlas.crop(rgba, z, rect[2:])
            x, y, w, h = rect
            self.A.skin[y:y + h, x:x + w] = np.asarray(a, F) / 255
            uv[sel] = Atlas.to(rect, to)(uvc[sel].reshape(-1, 2)).reshape(-1, 3, 2)
        K = np.where(inside, GUM, SKIN)
        b = self.skinbit = Bit(P, t, uv, self.W13, K, self.E, N, [None, 2600, 420]).cut(keep)
        b.H = self.H
        self.bits.append(b)
        self.N = N

    def card(self, folder, name, rect, k, n, both=True):
        """带透明边的发片、眉毛、睫毛、胡子"""
        f, P, W, E = self.fit(folder, name)
        im = img(picks(folder, 'diff') or picks(folder, '', no=('norm', 'spec', 'bump')), 'RGBA')
        a, to = Atlas.crop(im, f.uv[f.tt].reshape(-1, 2), rect[2:])
        q = np.asarray(a, F) / 255
        L, al = (q[..., :3] ** 2.2) @ np.array([.3, .55, .15], F), q[..., 3]
        mean = max(float((L * al).sum() / max(al.sum(), 1)), .002)
        L = np.sqrt(np.clip((L / mean) ** .78, .12, 2.4) * .4)
        x, y, w, h = rect
        self.A.skin[y:y + h, x:x + w] = np.stack([L, L, L, al], -1)
        uv = Atlas.to(rect, to)(f.uv[f.tt].reshape(-1, 2)).reshape(-1, 3, 2)
        b = Bit(P, f.t, uv, W, k, E, None, n, both)
        self.bits.append(b)
        return b

    def head(self):
        s, P = self.s, self.P
        W = np.zeros((1, 13), F)
        W[0, HEAD] = 1
        cap = s.get('cap')
        if s.get('hair'):
            h = self.card(mh.find(s['hair']), None, (592, 0, 432, 700), HAIR, [None, 1500, 320])
            # 法线朝外鼓起来，发片之间才不会一块亮一块暗
            c = np.array([0, 1.66, .01], F)
            o = h.P - c
            o[:, 1] *= .6
            o /= np.maximum(np.linalg.norm(o, axis=1, keepdims=True), 1e-6)
            fl = np.sign((h.N * o).sum(1, keepdims=True))
            n = h.N * np.where(fl == 0, 1, fl) * .45 + o * .55
            h.N = n / np.linalg.norm(n, axis=1, keepdims=True)
            tr = tree(h.P, h.t)
            i = np.unique(self.skinbit.t)
            i = i[P[i, 1] > 1.55]
            S = np.zeros(len(P), F)
            S[i] = cover(P[i], self.N[i], tr, .05, .002)
            S[(P[:, 2] > .075) & (P[:, 1] < 1.70)] = 0
            for _ in range(1):  # 抹匀
                q, c = np.zeros(len(P), F), np.zeros(len(P), F)
                for a in range(3):
                    np.add.at(q, self.skinbit.t[:, a], S[self.skinbit.t].mean(1))
                    np.add.at(c, self.skinbit.t[:, a], 1)
                S = np.where(c > 0, q / np.maximum(c, 1), S)
            self.skinbit.S = S
            # 头发的飘动：离头皮越远、越往下越活
            hd = P[i][P[i, 1] > 1.60]
            dy = np.clip((1.62 - h.P[:, 1]) / .22, 0, 1)
            back = np.clip((-h.P[:, 2] - .115) / .10, 0, 1) if 'ponytail' in s['hair'] or 'braid' in s['hair'] else 0
            free = .12 if s['hair'].startswith(('short', 'afro')) else 1
            h.sw = -(np.clip(np.maximum(dy, back) * free + .03, 0, 1)).astype(F)
            self.hairbit = h
        self.card(mh.find(s.get('brow', 'eyebrow001')), None, (592, 700, 432, 62), HAIR, [None, 60, 0])
        self.card(mh.find('eyelashes01' if s['sex'] else 'eyelashes02'), None, (592, 762, 432, 62), LASH, [None, 90, 0])
        if s.get('beard'):
            self.card(mh.find(s['beard']), None, (0, 1112, 424, 424), HAIR, [2600, 500, 90])
            if 'beard' in s['beard']:  # 修短：下巴以下的部分压到四分之一，贴回下颌
                b = self.bits[-1]
                chin = float(self.P[:18722][(np.abs(self.P[:18722, 0]) < .012) & (self.P[:18722, 1] > 1.42) & (self.P[:18722, 2] > .07), 1].min()) - .004
                low = np.minimum(b.P[:, 1] - chin, 0)
                b.P[:, 1] -= (low * .78).astype(F)
        # 眼球：前半个球加一点角膜，UV 里放离光轴的距离
        V, _, t, _, g = mh.base()
        for nm in ('helper-l-eye', 'helper-r-eye'):
            q = P[np.unique(t[g == nm])]
            c = (q.min(0) + q.max(0)) / 2
            r = float((q.max(0) - q.min(0))[:2].mean() / 2)
            th = np.concatenate([np.linspace(0, .55, 7), np.linspace(.70, 1.75, 7)])
            ph = np.linspace(0, 2 * np.pi, 21)[:-1]
            X = [(np.sin(a) * np.cos(b), np.sin(a) * np.sin(b), np.cos(a) + .055 * max(0, 1 - (a / .5) ** 2)) for a in th for b in ph]
            X = np.array(X, F)
            T = [(i * 20 + j, i * 20 + (j + 1) % 20, (i + 1) * 20 + j) for i in range(13) for j in range(20)] + [(i * 20 + (j + 1) % 20, (i + 1) * 20 + (j + 1) % 20, (i + 1) * 20 + j) for i in range(13) for j in range(20)]
            T = np.array(T)[:, ::-1]
            Q = c + X * r
            n_ = X / np.linalg.norm(X, axis=1, keepdims=True)
            if ((np.cross(Q[T[:, 1]] - Q[T[:, 0]], Q[T[:, 2]] - Q[T[:, 0]]) * n_[T[:, 0]]).sum(1)).mean() < 0:
                T = T[:, ::-1]
            uv = np.clip(.5 + X[T][..., :2] * .0121 / .04, 0, 1)
            self.eyes = getattr(self, 'eyes', []) + [(c, r)]
            self.bits.append(Bit(Q, T, uv, np.repeat(W, len(Q), 0), EYE, None, n_, [None, 120, 0]))
        d = mh.find('teeth_base')
        f, P2, W2, E2 = self.fit(d)
        big = islands(f.t, len(P2))[f.t[:, 0]]
        K = np.where(np.bincount(big)[big] > 1000, GUM, TOOTH)
        self.bits.append(Bit(P2, f.t, np.broadcast_to(NEUTRAL, (len(f.t), 3, 2)), W2, K, E2, None, [1500, 0, 0]))

    # ---- 帽子、背心、围裙 ----
    def plain(self, P, t, W, K, n, N=None, both=False):
        self.bits.append(Bit(np.asarray(P, F), np.asarray(t), np.broadcast_to(NEUTRAL, (len(t), 3, 2)), W, K, None, N, n, both))

    def wrap(self, lo, hi, off, thick, K, n, rows=30, cols=112, soft=2.2):
        """绕着躯干裹一圈：先量出衣服的外廓，抹平褶皱，再按上下边线铺网格；边线是光滑曲线，不会有锯齿"""
        from scipy.ndimage import gaussian_filter, maximum_filter
        f = self.fits[0]
        arm = f.W[f.t][:, :, [LFA, RFA, LUA, RUA]].sum((1, 2)) > 1.6
        tr = tree(f.P, f.t[~arm])
        an, Y = np.linspace(-np.pi, np.pi, cols, endpoint=False), np.arange(.86, 1.50, .012)
        R = np.full((len(Y), cols), np.nan, F)
        for a, y in enumerate(Y):
            for b, t in enumerate(an):
                h = tr.ray_cast(Vector((0, float(y), -.01)), Vector((float(np.sin(t)), 0, float(np.cos(t)))), .24)
                if h[0] is not None:
                    R[a, b] = h[3]
        for a in range(len(Y)):
            m = np.isnan(R[a])
            R[a] = np.interp(an, an[~m], R[a][~m], period=2 * np.pi) if (~m).sum() > 8 else R[a - 1]
        mode = ('nearest', 'wrap')
        R = np.maximum(gaussian_filter(maximum_filter(R, (3, 5), mode=mode), (soft, soft), mode=mode), R - .004) + off
        lo, hi = lo(an), hi(an)
        v = np.linspace(0, 1, rows)[:, None]
        yy = lo * (1 - v) + hi * v
        from scipy.ndimage import map_coordinates
        r = map_coordinates(R, [(yy - Y[0]) / .012, np.repeat(np.arange(cols)[None], rows, 0)], order=1, mode='nearest')
        r = r - .006 * np.clip(1 - np.minimum(v, 1 - v) * rows / 2, 0, 1)  # 边缘收一点，像包了边
        A = np.stack([np.sin(an) * r, yy, np.cos(an) * r - .01], -1).reshape(-1, 3).astype(F)
        i = np.arange(rows * cols).reshape(rows, cols)
        i2 = np.roll(i, -1, 1)
        q = np.stack([i[:-1], i2[:-1], i2[1:], i[1:]], -1).reshape(-1, 4)
        T = np.concatenate([q[:, :3], q[:, [0, 2, 3]]])
        m = rows * cols
        B = A - mh.vnormals(A, T) * thick
        side = [np.stack([e[:, [1, 0]], e[:, [0, 1]] + m], 1).reshape(-1, 4) if False else np.concatenate([np.stack([e[:, 1], e[:, 0], e[:, 0] + m], 1), np.stack([e[:, 1], e[:, 0] + m, e[:, 1] + m], 1)]) for e in (np.stack([i[0], i2[0]], 1), np.stack([i2[-1], i[-1]], 1))]
        from scipy.spatial import cKDTree
        keep = np.unique(f.t[~arm])
        d, k = cKDTree(f.P[keep]).query(A, 6)
        W = f.W[keep][k].mean(1)
        W[:, [LFA, RFA, LUA, RUA]] = 0
        W /= np.maximum(W.sum(1, keepdims=True), 1e-6)
        self.plain(np.concatenate([A, B]), np.concatenate([T, T[:, ::-1] + m, *side]), np.concatenate([W, W]), K, n)
        return A, T, W

    def loose(self, fn, W, n=(None, 500, 0)):
        q = Part()
        fn(q)
        p, nn, k, _ = q.arrays()
        t = np.arange(len(p)).reshape(-1, 3)
        self.bits.append(Bit(p, t, np.broadcast_to(NEUTRAL, (len(t), 3, 2)), np.repeat(W[None], len(p), 0), k.reshape(-1, 3)[:, 0].astype(np.int32), None, nn, n))

    def extras(self):
        s, P = self.s, self.P
        one = lambda b: np.eye(13, dtype=F)[b]
        cap = s.get('cap')
        sk = P[np.unique(self.skinbit.t)]
        crown = sk[sk[:, 1] > 1.70]
        if cap in ('ball', 'fedora01'):
            f, b = self.garment('toigo_maga_hat' if cap == 'ball' else cap, 'cap', (512, 1024, 512, 512), [3600, 700, 140])
            b.W[:] = one(HEAD)
            c = np.array([0, 1.70, .01], F)
            b.P = ((b.P - c) * (1.05, 1.04, 1.04) + c).astype(F)
            if cap == 'fedora01':
                b.K[:] = TOP
            # 压住帽子下面的头发
            tr = tree(b.P, b.t)
            h = self.hairbit
            lo = float(np.quantile(b.P[:, 1], .02)) + .012
            up = h.P[:, 1] > lo
            q = h.P.copy()
            for i in np.nonzero(up)[0]:
                o = Vector((0, float(min(h.P[i, 1], 1.74)), .01))
                d = Vector(h.P[i].tolist()) - o
                if d.length > 1e-5:
                    z = tr.ray_cast(o, d.normalized(), .3)
                    if z[0] is not None and z[3] < d.length + .006:
                        q[i] = np.array(o + d.normalized() * max(z[3] - .008, .02))
            h.P = q
            h.cut(~(q[h.t][:, :, 1].min(1) > lo + .012))
        if cap == 'police':
            c, wx, wz = np.array([0, 1.725, (crown[:, 2].max() + crown[:, 2].min()) / 2]), np.abs(crown[:, 0]).max() + .012, (crown[:, 2].max() - crown[:, 2].min()) / 2 + .012
            sx, sz = wx / .090, wz / .108

            def loc(x, y, z):
                return x / sx, y - .012, (z - c[2]) / sz - .010

            def pc(x, y, z):
                x, y, z = loc(x, y, z)
                band = np.maximum(np.maximum(ell(x, y, z, (0, 1.715, -.010), (.0900, .40, .1080)), y - 1.752), 1.706 - y + z * -.05)
                return smin(band, ell(x, y - z * .16, z, (0, 1.770, -.006), (.1180, .0330, .1320)), .012)

            def vis(x, y, z):
                x, y, z = loc(x, y, z)
                return np.maximum(np.maximum(np.abs(y - 1.712 + (z - .085) * .55 + x * x * 3.6) - .0036, np.sqrt((x * .98) ** 2 + (z - .065) ** 2) - .092), .080 - z)
            for fn, lo, hi, h, k, n in ((pc, (-.16, 1.68, -.18), (.16, 1.88, .19), .0045, TOP, (2600, 460, 110)), (vis, (-.13, 1.60, .05), (.13, 1.78, .24), .003, DARK, (800, 140, 30))):
                v, q = mesh(fn, lo, hi, h, lip=2.6)
                v, tt = kit.decimate(v, q, n[0], False)
                v = project(fn, v, 2, .001, .004)
                self.plain(v, tt, np.repeat(one(HEAD)[None], len(v), 0), k, (None,) + n[1:], normals(fn, v, .0015))

            def bdg(q):
                lathe(q, [(0, .007), (.010, .005), (.017, .003), (.019, 0)], GOLD, (0, 1.782, c[2] + .134 * sz), (-.15, 0, 0), n=10, axis='z')
                tube(q, [(np.sin(a) * .0915 * sx, 1.728, c[2] + np.cos(a) * .1115 * sz) for a in np.linspace(-1.1, 1.1, 16)], .0035, GOLD, 6)
            self.loose(bdg, one(HEAD))
            h = self.hairbit
            h.cut(~(h.P[h.t][:, :, 1].min(1) > 1.722))
        if s.get('vest'):
            def top(a):  # 领口、袖窿和后背的上沿
                q = np.abs(a)
                f, b = step(np.radians(66), np.radians(36), q), step(np.radians(116), np.radians(146), q)
                return 1.215 + f * .135 + b * .195 - .035 * step(np.radians(24), 0, q)
            A, T, W = self.wrap(lambda a: np.full(len(a), 1.065), top, .013, .012, VEST, [None, 900, 180], 34)
            tr = tree(A, T)

            def on(x, y, z):  # 从前或从后投到背心上
                h = tr.ray_cast(Vector((x, y, .5 * z)), Vector((0, 0, -z)), 1)
                return (np.array(h[0]), np.array(h[1]) * np.sign(h[1][2] * z)) if h[0] is not None else (np.array([x, y, .15 * z]), np.array([0, 0, z]))

            def kitb(q):
                for x, w in ((-.115, .05), (-.06, .045), (.0, .055), (.065, .05), (.12, .045)):
                    p, n_ = on(x, 1.125, 1)
                    r = (0, np.arctan2(n_[0], n_[2]), 0)
                    rbox(q, w, .085, .030, VEST, tuple(p + n_ * .012), r, .007, 2)
                    rbox(q, w + .003, .026, .034, DARK, tuple(p + n_ * .013 + (0, .032, 0)), r, .005, 1)
                for y in (1.20, 1.235, 1.27):
                    for sd in (1, -1):
                        pts = [on(x, y, sd) for x in np.linspace(-.125, .125, 12)]
                        tube(q, [tuple(p + n_ * .001) for p, n_ in pts], .0055, DARK, 5)
                p, n_ = on(.080, 1.325, 1)
                lathe(q, [(0, .006), (.012, .005), (.022, .003), (.024, 0)], GOLD, tuple(p + n_ * .012), n=10, axis='z')
                p, n_ = on(-.080, 1.32, 1)
                rbox(q, .042, .078, .026, DARK, tuple(p + n_ * .010), (0, -.2, 0), .006, 2)
                tube(q, [tuple(p + (-.012, .035, .012)), tuple(p + (-.014, .12, .0))], .004, DARK, 6)
                p, n_ = on(0, 1.30, -1)
                rbox(q, .19, .05, .012, ACC, tuple(p + n_ * .009), (float(np.arctan2(n_[1], -n_[2])), 0, 0), .002, 1)
            self.loose(kitb, one(CHEST), (None, 900, 0))
            sh = tree(self.fits[0].P, self.fits[0].t)

            def straps(q):  # 肩带
                for sg in (1, -1):
                    pts = []
                    for u in np.linspace(0, 1, 15):
                        z = .10 - .185 * u
                        x = sg * (.088 + .012 * np.sin(u * np.pi))
                        h = sh.ray_cast(Vector((x, 1.60, z)), Vector((0, -1, 0)), .34)
                        y = h[0][1] if h[0] is not None else 1.34
                        pts.append((x, y + .008, z))
                    f, b = on(sg * .088, 1.325, 1), on(sg * .088, 1.375, -1)
                    pts = np.array([tuple(f[0] + f[1] * .004)] + pts + [tuple(b[0] + b[1] * .004)])
                    for _ in range(3):
                        pts[1:-1] = np.maximum(pts[1:-1], (pts[:-2] + pts[2:]) / 2)
                    for a, b in zip(pts[:-1], pts[1:]):
                        d = b - a
                        rbox(q, .046, .012, float(np.linalg.norm(d)) + .006, VEST, tuple((a + b) / 2), (float(np.arctan2(-d[1], -d[2])) if False else float(np.arctan2(d[1], -d[2])), 0, 0), .004, 1)
            self.loose(straps, one(CHEST), (None, 400, 60))
            w0 = self.waist + .012
            B, BT, _ = self.wrap(lambda a: np.full(len(a), w0 - .030), lambda a: np.full(len(a), w0 + .024), .007, .006, DARK, [None, 400, 80], 5, soft=1.6)
            bt = tree(B, BT)

            def duty(q):  # 执勤腰带：扣、手铐包、弹匣包、手电
                def at(deg):
                    a = np.radians(deg)
                    d = Vector((float(np.sin(a)), 0, float(np.cos(a))))
                    h = bt.ray_cast(Vector((0, w0 - .003, -.01)) + d * .4, -d, .4)
                    return np.array(h[0]) if h[0] is not None else np.array(d) * .15 + (0, w0, 0), a
                p, a = at(0)
                rbox(q, .062, .046, .010, METAL, tuple(p + (0, 0, .004)), (0, 0, 0), .005, 2)
                for deg, w, h_, dz in ((38, .042, .075, .030), (56, .042, .075, .030), (-42, .060, .062, .034), (150, .066, .070, .034), (-148, .040, .110, .036)):
                    p, a = at(deg)
                    rbox(q, w, h_, dz, DARK, tuple(p + np.array([np.sin(a), 0, np.cos(a)]) * dz * .4 + (0, -.008, 0)), (0, float(a), 0), .007, 2)
                    rbox(q, w + .003, .024, dz + .004, DARK, tuple(p + np.array([np.sin(a), 0, np.cos(a)]) * dz * .4 + (0, h_ * .5 - .022, 0)), (0, float(a), 0), .005, 1)
                p, a = at(-84)
                rbox(q, .046, .150, .040, DARK, tuple(p + np.array([np.sin(a), 0, np.cos(a)]) * .020 + (0, -.050, 0)), (0, float(a), 0), .012, 2)
                rbox(q, .032, .060, .028, DARK, tuple(p + np.array([np.sin(a), 0, np.cos(a)]) * .024 + (0, .045, .010)), (.25, float(a), 0), .008, 2)
            self.loose(duty, one(HIP), (None, 700, 0))
        if s.get('apron'):
            tr = tree(self.fits[0].P, self.fits[0].t)
            X, Y = np.linspace(-1, 1, 33), np.linspace(.50, 1.33, 46)
            R = np.zeros((len(Y), len(X)), F)
            wide = np.array([(1.02 - max(0, y - 1.07) * 1.6) if y > 1.07 else 1.25 for y in Y])
            for i, y in enumerate(Y):
                for j, u in enumerate(X):
                    d = Vector((float(np.sin(u * wide[i])), 0, float(np.cos(u * wide[i]))))
                    r = 0
                    for yy in ([float(y)] if y > .9 else [.90, .86, float(max(y, .60))]):
                        o = Vector((0, yy, -.01))
                        h = tr.ray_cast(o + d * .34, -d, .33)
                        r = max(r, .34 - h[3] if h[0] is not None and h[3] > .06 else 0)
                    R[i, j] = r
            R = np.where(R < .05, np.median(R), R) + .012
            base = R.copy()
            for _ in range(14):  # 布料绷直：只往外不往里
                a = R.copy()
                R[1:-1] = (a[:-2] + a[2:]) / 2
                R[:, 1:-1] = R[:, 1:-1] * .5 + (a[:, :-2] + a[:, 2:]) / 4
                R = np.maximum(R, base)
            fall = np.clip((.90 - Y) / .40, 0, 1)[:, None]
            R = R + fall * (.018 + .010 * np.sin(X * 9)[None])
            an = X[None] * wide[:, None]
            R = np.stack([np.sin(an) * R, np.repeat(Y[:, None], len(X), 1), np.cos(an) * R - .01], -1).astype(F)
            i = np.arange(len(Y) * len(X)).reshape(len(Y), len(X))
            q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
            T = np.concatenate([q[:, :3], q[:, [0, 2, 3]]])
            Q = R.reshape(-1, 3)
            from scipy.spatial import cKDTree
            W = self.W13[cKDTree(P[:18722]).query(Q)[1]]
            y, x = Q[:, 1], Q[:, 0]
            m = np.zeros((len(Q), 13), F)
            w = np.clip((.93 - y) / .25, 0, 1) * np.clip(np.abs(x) / .11, 0, 1) * .85
            m[np.arange(len(Q)), np.where(x > 0, LTH, RTH)] = w
            m[:, HIP] = 1 - w
            W = np.where((y < .98)[:, None], m, W)
            self.plain(Q, T, W, ACC, [None, 500, 90], both=True)

            def ties(q):
                for sg in (1, -1):
                    tube(q, [tuple(R[-1, -4 if sg > 0 else 3]), tuple(R[-1, -4 if sg > 0 else 3] * (.98, 1, 1) + (0, .07, -.030)), (sg * .078, 1.470, .012), (sg * .052, 1.490, -.050), (0, 1.485, -.075)], .006, ACC, 6)
            self.loose(ties, one(CHEST), (None, None, 0))

    def sway(self):
        """衣服的飘动：裙子、外套下摆、裤脚和袖口，越靠近松开的边越活"""
        for b in self.fits:
            y, arm, leg = b.P[:, 1], b.W[:, [LFA, RFA, LUA, RUA]].sum(1), b.W[:, [LTH, RTH, LSH, RSH, LFT, RFT]].sum(1)
            isl = islands(b.t, len(b.P))
            K = np.zeros(len(b.P), np.int32)
            K[b.t.reshape(-1)] = np.repeat(b.K, 3)
            for k in np.unique(isl):
                m = isl == k
                if (K[m] == SHOE).mean() > .5 or m.sum() < 60:
                    continue
                lo, hi = float(np.quantile(y[m], .005)), float(y[m].max())
                w = np.zeros(m.sum(), F)
                pants = (K[m] == PANT).mean() > .5
                if hi > 1.2 and lo < 1.05 and not pants:  # 上衣、裙子：腰以下
                    top = .98 if lo < .75 else lo + .17
                    w = np.clip((top - y[m]) / max(top - lo, .05), 0, 1) ** 1.3 * (1 if lo < .75 else .62) * np.where(K[m] == PANT, .1, 1)
                if lo < .35:  # 裤脚
                    w = np.maximum(w, np.clip((.42 - y[m]) / .3, 0, 1) * .28)
                w = np.where(arm[m] > .5, np.clip((1.02 - y[m]) / .12, 0, 1) * .16 + .04 * (y[m] < 1.35), w)
                b.sw[m] = w
        for b in self.bits:
            if (b.K == ACC).all() and b.P[:, 1].min() < .6 and b.P[:, 1].max() > 1.2 and b not in self.fits:  # 围裙
                b.sw = np.clip((.92 - b.P[:, 1]) / .42, 0, 1).astype(F)

    def leg(self):
        """大腿、膝盖、小腿有多粗（穿着裤子量）：裙摆和围裙靠它躲开腿"""
        P = [self.P[np.unique(mh.base()[2][mh.base()[4] == 'body'])]]
        for b in self.fits:
            i = np.unique(b.t[b.K == PANT])
            if len(i):
                P.append(b.P[i])
        P = np.concatenate(P)
        P = P[(P[:, 0] > .012) & (P[:, 0] < .26)]
        r = []
        for y0, y1, a, b in ((.62, .78, (.092, .9, 0), (.1, .5, .01)), (.46, .56, (.092, .9, 0), (.1, .5, .01)), (.24, .36, (.1, .5, .01), (.1, .085, -.02))):
            a, b = np.array(a), np.array(b)
            q = P[(P[:, 1] > y0) & (P[:, 1] < y1)]
            h = (q - a) @ (b - a) / ((b - a) @ (b - a))
            r.append(float(np.quantile(np.linalg.norm(q - a - h[:, None] * (b - a), axis=1), .9)))
        return [round(v, 4) for v in r]

    # ---- 输出 ----
    def level(self, lod):
        P, N, U, K, W, E, S, H, M, X = ([] for _ in range(10))
        for b in self.bits:
            n = b.n[lod]
            if n == 0:
                continue
            q = b.lod(n)
            i = q.t.reshape(-1)
            P.append(q.P[i]), N.append(q.N[i]), U.append(q.uv.reshape(-1, 2)), K.append(np.repeat(q.K, 3)), W.append(q.W[i]), E.append(q.E[i]), S.append(q.S[i]), H.append(q.H[i]), M.append(q.sw[i])
            if lod == 0:  # 表情下的法线变化：笑起来脸颊才有起伏
                dn = np.zeros((len(q.P), NE, 3), F)
                if np.abs(q.E).max() > 1e-4:
                    n0 = mh.vnormals(q.P, q.t)
                    for k in range(NE):
                        if np.abs(q.E[:, k]).max() > 1e-4:
                            dn[:, k] = mh.vnormals(q.P + q.E[:, k], q.t) - n0
                X.append(dn[i])
        return [np.concatenate(a) for a in (P, N, U, K, W, E, S, H, M)] + [np.concatenate(X) if X else None]

    def save(self):
        self.sway()
        base, SEG, out = 0, [], [[] for _ in range(9)]
        MD = None
        for lod in range(3):
            P, N, U, K, W, E, S, H, M, X = self.level(lod)
            i3 = np.argsort(-W, 1)[:, :3]
            w3 = np.take_along_axis(W, i3, 1)
            w3 /= np.maximum(w3.sum(1, keepdims=True), 1e-6)
            # 手指：属于哪根、三节各跟多少、手腕跟多少；左手 1–5，右手 6–10
            c1 = H[:, [0, 3, 6, 9, 12]]
            fi = c1.argmax(1)
            C = np.stack([H[np.arange(len(H)), fi * 3 + j] for j in range(3)], 1)
            hand = H[:, 15] > .004
            fid = np.where(hand, 1 + fi + np.where(P[:, 0] > 0, 0, 5), 0)
            hd = np.concatenate([fid[:, None], np.round(np.clip(C, 0, 1) * 255) * hand[:, None]], 1).astype(F)
            hw = np.round(np.clip(H[:, 15], 0, 1) * 255) * hand
            sw = np.where(M >= 0, np.round(np.clip(M, 0, 1) * 127), 128 + np.round(np.clip(-M, 0, 1) * 127))
            e = E.reshape(len(P), -1) if lod == 0 else np.zeros((len(P), 1), F)
            idx, (p, n, u, k, b, w, s, hd, hw, sw, _) = kit.weld(P, N, U * 60, K.astype(F), i3.astype(F), np.round(w3 * 255), np.round(S * 32) / 32, hd / 1e3, hw / 1e3, sw / 1e3, np.round(e * 2e4) / 1e3)
            first = np.unique(idx, return_index=True)[1]
            u = u / 60
            tri = idx.reshape(-1, 3)
            solid = tri[~np.isin(k[tri[:, 0]], [LASH])]
            if lod < 2:  # 手臂会动：身上不留手臂的影子，手臂上也不留身体的影子
                am = np.zeros(len(p))
                for q in range(3):
                    am += np.where(np.isin(b[:, q], [LUA, LFA, RUA, RFA]), w[:, q] / 255, 0)
                lim_, r_ = am > .5, [36, 20][lod]
                ta = lim_[solid].sum(1) >= 2
                full = kit.occlusion(p, n, p, solid, r_, .15)
                own = np.where(lim_, kit.occlusion(p, n, p, solid[ta], r_, .15), kit.occlusion(p, n, p, solid[~ta], r_, .15))
                ao = np.maximum(full, full * .15 + own * .85)
            else:
                ao = np.full(len(p), .85, F)
            ao = np.where(np.isin(k, [HAIR, LASH]), .35 + .65 * ao, ao)
            ao = ao + (1 - ao) * .72 * np.clip(hw * 1e3 / 255, 0, 1)  # 手会动，静止姿势下手指互相挡住的阴影不能烘死
            SEG.append([int(sum(len(i) for i in out[0])), len(idx), 0])
            nz = np.zeros(0, np.int64)
            if lod == 0:
                E0, X0 = E[first], X[first]
                nz = np.nonzero(np.abs(E0).max((1, 2)) > 2e-4)[0]
                MD = np.stack([E0[nz] / .05, X0[nz]], 2)  # (点, 组, 位移/法线, xyz)
            for a, v in zip(out, (idx + base, p, n, u, np.stack([k, ao * 255, b[:, 0] + 16 * b[:, 1], w[:, 1]], 1), np.stack([b[:, 2], w[:, 2], s * 255, sw * 1e3], 1), nz + base, hd * 1e3, hw * 1e3)):
                a.append(v)
            base += len(p)
        I, p, n, u, m, w, mi, hd, hw = [np.concatenate(a) for a in out]
        lim = float(np.abs(p).max()) * 1.0001
        eye = np.mean([np.abs(c) for c, _ in self.eyes], 0)
        size = kit.write('p_' + self.name, dict(scale=lim / 32767, seg=SEG, eye=[round(float(v), 4) for v in eye], ne=NE, leg=self.leg(), hand=[[[round(float(v), 4) for v in a] for a in ((q[0], q[1]) if q[2] is None else q)] for s in ('.L', '.R') for q in self.pose.hand[s]]), {
            'pos': np.concatenate([np.round(p / lim * 32767), np.zeros((len(p), 1))], 1).astype('i2'),
            'nor': np.concatenate([np.round(n * 127), np.zeros((len(n), 1))], 1).astype('i1'),
            'uv': np.round(np.clip(u, 0, 1) * 65535).astype('u2'),
            'mat': np.round(m).astype('u1'), 'wt': np.round(w).astype('u1'), 'idx': I.astype('u4' if base > 65535 else 'u2'),
            'hd': np.round(hd).astype('u1'), 'hw': np.round(hw).astype('u1'), 'mi': mi.astype('u4'), 'md': np.round(np.clip(MD, -1, 1) * 32767).reshape(len(MD), -1).astype('i2')})
        self.paint()
        print(f'p_{self.name:8s} 顶点 {base:6d}  三角形 {[s[1] // 3 for s in SEG]}  {size // 1024} KB', flush=True)

    def paint(self):
        A, C = self.A.skin, self.A.cloth
        C[:16] = (.5, .5, .632, 1)
        C[..., :2] = (C[..., :2] - .5) * 1 + .5
        a = np.concatenate([A[..., :3], np.repeat(A[..., 3:], 3, -1)], 1)
        c = np.concatenate([np.concatenate([C[..., 0], C[..., 1]], 1), np.concatenate([C[..., 2], C[..., 3]], 1)], 0)
        d = os.path.join(kit.OUT, '..', 'textures')
        os.makedirs(d, exist_ok=True)
        Image.fromarray(np.uint8(np.clip(a, 0, 1) * 255)).save(os.path.join(d, f'p_{self.name}_a.webp'), quality=84, method=6)
        Image.fromarray(np.uint8(np.clip(c, 0, 1) * 255)).convert('RGB').save(os.path.join(d, f'p_{self.name}_b.webp'), quality=84, method=6)


def gun(kind, lod):
    M = Part()
    x = -.219  # 贴着掌心

    def fn(q):
        hi = lod == 0
        sg = 2 if hi else 1
        if kind == 'pistol':  # 枪管朝 -y
            rbox(q, .024, .175, .030, METAL, (x, .762, .064), r=.004, seg=sg)
            rbox(q, .022, .165, .016, DARK, (x, .766, .044), r=.003, seg=sg)
            rbox(q, .025, .038, .100, DARK, (x, .838, .010), (.20, 0, 0), .007, sg)
            rbox(q, .010, .044, .004, DARK, (x, .792, .031), r=.001, seg=1)
            rbox(q, .006, .020, .022, METAL, (x, .806, .037), (.4, 0, 0), .002, 1)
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
    fn(M)
    return M


def bake(name):
    kit.reset()
    if name not in ('pistol', 'rifle'):
        return Man(name).save()
    P0, N0, K0, I0, SEG, base = [], [], [], [], [], 0
    for lod in range(3):
        P, N, K, _ = gun(name, lod).arrays()
        N = N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-9)
        idx, (p, n, k) = kit.weld(P, N, K)
        ao = kit.occlusion(p, n, p, idx.reshape(-1, 3), [40, 24, 12][lod], .16) if lod < 2 else np.full(len(p), .9, F)
        SEG.append([int(sum(len(i) for i in I0)), len(idx), 0])
        I0.append(idx + base)
        P0.append(p), N0.append(n), K0.append(np.stack([k, np.round(ao * 255), np.full(len(p), RFA), np.zeros(len(p))], 1))
        base += len(p)
    p, n, k = map(np.concatenate, (P0, N0, K0))
    lim = float(np.abs(p).max()) * 1.0001
    kit.write('p_' + name, dict(scale=lim / 32767, seg=SEG), {
        'pos': np.concatenate([np.round(p / lim * 32767), np.zeros((len(p), 1))], 1).astype('i2'),
        'nor': np.concatenate([np.round(n * 127), np.zeros((len(n), 1))], 1).astype('i1'),
        'mat': k.astype('u1'), 'idx': np.concatenate(I0).astype('u2')})
