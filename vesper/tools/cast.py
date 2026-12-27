"""人物：读 Microsoft Rocketbox（MIT）的带骨骼人物，摆成游戏的站姿，拆成“头”和“身体”两套可以互相搭配的模型。
同一性别的骨架完全一样，脖子又来自同一个母模，所以任何头都能接任何身体。素材用 fetch_cast.py 下载。
输出：public/models/p_h_*.bin（头）、p_b_*.bin（身体），public/cast/*.bin（ASTC 压缩贴图，带多级缩小图）和 public/cast/lo/*.webp（不支持 ASTC 的显卡用）"""
import json
import os
import shutil
import struct
import subprocess
import tempfile
from functools import lru_cache

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, maximum_filter, uniform_filter

import kit
from pose import arc, at, spin, stretch, TO

F = np.float32
ROOT = os.path.join(os.environ.get('VESPER_ASSETS') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '.assets'), 'cast')
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'public', 'cast')
HIP, CHEST, HEAD, LUA, LFA, RUA, RFA, LTH, LSH, LFT, RTH, RSH, RFT = range(13)
SKIN, HAIR, TOP, PANT, SHOE, EYE, DARK, GEAR, METAL = range(9)
LASH, MOUTH = 12, 13
M, W = 1, 0
# 代号: (文件夹, 性别, 要哪几部分)。x = 头和身体只能配自己
CAST = {f'bm{i}': (f'Business_Male_0{i}', M, 'hb') for i in range(1, 8)}
CAST |= {f'ma{i:02}': (f'Male_Adult_{i:02}', M, 'hb') for i in (*range(1, 15), 16, 17, 18, 20)}
CAST |= {'gard': ('Gardener_Male_01', M, 'b'), 'deli': ('Delivery_Male_01', M, 'hb'), 'wood': ('Wood_Male_01', M, 'hb'), 'cm3': ('Construction_Male_03', M, 'hb'), 'cm5': ('Construction_Male_05', M, 'hb'), 'doc': ('Medical_Male_03', M, 'hb'),
         'pm3': ('Police_Male_03', M, 'hb'), 'pm6': ('Police_Male_06', M, 'hb'), 'pm7': ('Police_Male_07', M, 'hb'), 'run': ('Sports_Male_04', M, 'hb')}
CAST |= {f'bf{i}': (f'Business_Female_0{i}', W, 'hb') for i in range(1, 5)}
CAST |= {f'fa{i:02}': (f'Female_Adult_{i:02}', W, 'hb') for i in (1, 2, 3, 4, 5, 7, 8, 9, 11, 12, 13, 14, 15, 17)}
CAST |= {'fp1': ('Female_Party_01', W, 'hb'), 'fp2': ('Female_Party_02', W, 'hb'), 'gym': ('Sports_Female_02', W, 'hb'), 'nurse': ('Medical_Female_01', W, 'b'), 'medic': ('Medical_Female_02', W, 'b'), 'cf1': ('Construction_Female_01', W, 'hb')}
# 哪些衣服露胳膊、露腿：找皮肤时只在这些地方找，免得把卡其布认成皮肤
ARMS = {'ma01', 'ma06', 'ma08', 'ma09', 'ma11', 'ma16', 'ma20', 'run', 'pm6', 'fa01', 'fa03', 'fa08', 'fa13', 'fa17', 'fp1', 'fp2', 'gym', 'nurse'}
LEGS = {'ma01', 'run', 'bf3', 'fa02', 'fa11', 'fa12', 'fa15', 'fp1', 'fp2'}
SKIRT = {'bf3', 'fa02', 'fa11', 'fa15', 'fp2'}
DONOR = {M: 'Sports_Male_04', W: 'Sports_Female_02'}
GEARS = ['cm3_helmet', 'cm3_tools', 'cm5_helmet', 'cf1_helmet', 'pm3_equpiment', 'doc_stetoskop', 'medic_stetoskop', 'bf2_glasses']  # 随身物件共用一层贴图，4 × 4 格
NAMES = list(CAST) + ['gear', 'pistol', 'rifle']
# 表情组 → Rocketbox 的变形键（顺序和 act.js 的 FACE 一致）
UNITS = [{'AK_09': 1, 'AK_10': 1}, {'AK_19': 1, 'AK_20': 1}, {'AK_21': 1, 'AK_22': 1}, {'AK_03': .7, 'AK_04': 1, 'AK_05': 1}, {'AU_01': 1}, {'AK_01': 1, 'AK_02': 1, 'AK_50': .2, 'AK_51': .2}, {'AK_44': 1, 'AK_45': 1, 'AK_07': .35, 'AK_08': .35},
         {'AK_44': .5, 'AK_45': .5, 'AK_48': .7, 'AK_49': .7, 'AK_34': .4, 'AK_35': .4, 'AK_25': .12}, {'AK_30': 1, 'AK_31': 1}, {'AK_36': 1, 'AK_37': 1, 'AK_40': .3, 'AK_41': .3}, {'AK_25': 1}, {'AK_46': 1, 'AK_47': 1, 'AK_34': .3, 'AK_35': .3}, {'AK_38': .75, 'AK_32': .5}, {'AK_50': 1, 'AK_51': 1, 'AK_48': .4, 'AK_49': .4}]
NE = len(UNITS)


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Src:
    """一个原始人物：顶点（米，y 朝上，脸朝 +z，左手在 +x）、三角形、展开、材质、骨骼权重、表情"""

    def __init__(self, folder, morph=True):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        self.dir = os.path.join(ROOT, folder)
        self.files = os.listdir(self.dir)
        bpy.ops.import_scene.fbx(filepath=os.path.join(self.dir, next(f for f in self.files if f.endswith('.fbx'))))
        arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
        o = next(o for o in bpy.data.objects if o.type == 'MESH')
        me, A, B = o.data, np.array(o.matrix_world), np.array(arm.matrix_world)
        ax = lambda P: (P[:, [0, 2, 1]] * (1, 1, -1)).astype(np.float64)
        tf = lambda P, T: ax(P @ T[:3, :3].T + T[:3, 3])
        self.names = [b.name.replace('Bip01', '').strip() or 'Root' for b in arm.data.bones]
        self.J = dict(zip(self.names, tf(np.array([b.head_local for b in arm.data.bones]), B)))
        self.tail = dict(zip(self.names, tf(np.array([b.tail_local for b in arm.data.bones]), B)))
        n = len(me.vertices)
        co = np.empty(n * 3)
        me.vertices.foreach_get('co', co)
        self.V = tf(co.reshape(-1, 3), A)
        me.calc_loop_triangles()
        lt = me.loop_triangles
        t, l, m = np.empty(len(lt) * 3, int), np.empty(len(lt) * 3, int), np.empty(len(lt), int)
        lt.foreach_get('vertices', t), lt.foreach_get('loops', l), lt.foreach_get('material_index', m)
        uv = np.empty(len(me.loops) * 2)
        me.uv_layers[0].data.foreach_get('uv', uv)
        uv = uv.reshape(-1, 2)
        uv[:, 1] = 1 - uv[:, 1]
        self.t, self.uv = t.reshape(-1, 3), uv[l].reshape(-1, 3, 2)
        self.mats = [x.name.split('.')[0] for x in me.materials]
        self.m = np.array([x.split('_', 1)[1] for x in self.mats])[m]
        self.tag = {x.split('_', 1)[1]: x for x in self.mats}
        # 发片正反各有一层，完全重叠；材质本来就是双面的，只留一层
        at_ = np.unique(np.round(self.V * 2e4).astype(np.int64), axis=0, return_inverse=True)[1].reshape(-1)
        q = np.sort(at_[self.t], 1) @ np.array([n * n, n, 1])
        keep = np.sort(np.unique(q, return_index=True)[1])
        self.t, self.uv, self.m = self.t[keep], self.uv[keep], self.m[keep]
        idx = {g.index: self.names.index(g.name.replace('Bip01', '').strip()) for g in o.vertex_groups if g.name.replace('Bip01', '').strip() in self.names}
        self.W = np.zeros((n, len(self.names)))
        for v in me.vertices:
            for g in v.groups:
                if g.group in idx:
                    self.W[v.index, idx[g.group]] += g.weight
        self.W /= np.maximum(self.W.sum(1, keepdims=True), 1e-9)
        self.N = normals(self.V, self.t)
        self.E = np.zeros((n, NE, 3))
        if morph:
            K = {k.name[:5]: k for k in me.shape_keys.key_blocks}
            base = np.empty(n * 3)
            me.shape_keys.key_blocks[0].data.foreach_get('co', base)
            for i, u in enumerate(UNITS):
                for k, w in u.items():
                    d = np.empty(n * 3)
                    K[k].data.foreach_get('co', d)
                    self.E[:, i] += ax((d - base).reshape(-1, 3) @ A[:3, :3].T) * w

    def tex(self, part, kind, size=None):
        tag = self.tag.get(part, part)
        g = [f for f in self.files if f.startswith(f'{tag}_{kind}') and not f.endswith('.tga')]
        if not g and part in ('equpiment',):
            g = [f for f in self.files if f.startswith(tag.replace('equpiment', 'equipment') + f'_{kind}') and not f.endswith('.tga')]
        if not g:
            g = [f for f in self.files if f.startswith(f'{tag}_opacity_{kind}')]
        if not g:
            return None
        im = Image.open(os.path.join(self.dir, sorted(g)[0]))
        im = im.convert('RGBA' if kind == 'color' and part == 'opacity' else 'RGB')
        return im if size is None or im.size == (size, size) else im.resize((size, size), Image.LANCZOS)


def normals(P, t):
    a, b, c = P[t[:, 0]], P[t[:, 1]], P[t[:, 2]]
    n = np.cross(b - a, c - a)
    N = np.zeros_like(P)
    for i in range(3):
        np.add.at(N, t[:, i], n)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-15)


class Pose:
    """从 A 字站姿到游戏站姿（身高 1.78 的骨架，女性在画的时候再按身高缩小）"""

    def __init__(self, s, sex):
        J, N = s.J, s.names
        top, sole = {M: 1.806, W: 1.735}[sex], 0.0
        k = self.k = 1.78 / top
        ys = [sole, J['L Foot'][1], J['L Calf'][1], J['L Thigh'][1], J['L UpperArm'][1], J['Head'][1], top]
        yt = [0, TO['A'][1], TO['K'][1], TO['H'][1], TO['S'][1], 1.78 - (top - J['Head'][1]) * k, 1.78]
        from scipy.interpolate import PchipInterpolator
        c = PchipInterpolator(np.array(ys), np.array(yt), extrapolate=False)
        up, lo = 1.78 - top * k, k
        z0, z1 = J['L Thigh'][2] * k, .008 - J['Head'][2] * k

        def warp(P):
            P = np.atleast_2d(P)
            y = np.where(P[:, 1] <= 0, P[:, 1] * lo, np.where(P[:, 1] >= top, P[:, 1] * k + up, np.nan_to_num(c(np.clip(P[:, 1], 0, top)))))
            return np.stack([P[:, 0] * k, y, P[:, 2] * k - z0 * ss(1.5, .95, y) + z1 * ss(.95, 1.5, y)], 1)
        self.warp = warp
        w = lambda n, d=J: warp(d[n])[0]
        T = {n: np.eye(4) for n in N}
        self.hand, self.tw = {}, {}
        for sg, q in ((1, 'L '), (-1, 'R ')):
            m = np.array([sg, 1, 1])
            S, E, H, C = w(q + 'UpperArm'), w(q + 'Forearm'), w(q + 'Hand'), w(q + 'Clavicle')
            S1, E1, W1 = S * .35 + TO['S'] * m * .65, TO['E'] * m, TO['W'] * m
            ln = lambda v: np.linalg.norm(v)
            T[q + 'Clavicle'] = at(arc(S - C, S1 - C) @ stretch(S - C, ln(S1 - C) / ln(S - C)), C, C)
            T[q + 'UpperArm'] = at(arc(E - S, E1 - S1) @ stretch(E - S, ln(E1 - S1) / ln(E - S)), S, S1)
            R0, d1 = arc(H - E, W1 - E1), (W1 - E1) / ln(W1 - E1)
            # 手掌原来朝哪：食指根到小指根，叉乘手指的方向
            g = lambda n, d=J: w(q + n, d)
            across = g('Finger4') - g('Finger1')
            pn = np.cross(across, g('Finger21') - g('Finger2'))
            pn = pn if pn[1] < 0 else -pn  # A 字站姿时掌心朝下
            want, a = np.array([-sg * .93, 0, -.37]), R0 @ pn
            a, b = a - d1 * (a @ d1), want - d1 * (want @ d1)
            tw = np.arctan2(np.cross(a, b) @ d1, a @ b)
            self.tw[q] = float(np.degrees(tw))
            for i, f in enumerate((0, .5, 1)):  # 前臂分三段，越靠近手腕转得越多
                T[f'{q}Forearm{i}'] = at(spin(d1, tw * f) @ R0 @ stretch(H - E, ln(W1 - E1) / ln(H - E)), E, E1)
            self.fore = getattr(self, 'fore', {}) | {q: (E, H)}
            Rh = spin(d1, tw) @ R0
            Mh = T[q + 'Hand'] = at(Rh, H, W1)
            inward = Rh.T @ want
            hx = [None]
            for f in range(5):
                Mx = Mh
                for j in range(3):
                    n = f'Finger{f}' + ('' if j == 0 else str(j))
                    p = g(n)
                    nx = g(f'Finger{f}{j + 1}') if j < 2 else p + (p - g(f'Finger{f}1' if j == 2 else f'Finger{f}')) * .8
                    d = nx - p
                    t = [.04, .08, .16][j] if f == 0 else .20 * [1, 1.25, .8][j] * (1 + .16 * (f - 1))
                    ax = across / ln(across)
                    ax = ax if np.cross(ax, d) @ inward > 0 else -ax
                    B = spin(ax, t)
                    if j == 0 and f > 0:  # 手指自然并拢
                        B = B @ (np.eye(3) * .45 + arc(d, g('Finger21') - g('Finger2')) * .55)
                        U, _, Vt = np.linalg.svd(B)
                        B = U @ Vt
                    pw = (Mx @ np.append(p, 1))[:3]
                    aw = np.cross(Mx[:3, :3] @ d, want) if f == 0 else Mx[:3, :3] @ ax
                    hx.append((pw, aw / ln(aw), None))
                    Mx = Mx @ at(B, p, p)
                    T[q + n] = Mx
            fd = (T[q + 'Finger22'] @ np.append(g('Finger22'), 1))[:3] - W1
            a = Rh @ (across if np.cross(across, g('Finger21') - g('Finger2')) @ inward > 0 else -across)
            sd = np.cross(a, fd)
            hx[0] = (W1, a / ln(a), sd / ln(sd))
            nr = np.cross(hx[8 - 4 + 3][1], hx[8][0] - hx[7][0])  # 拇指弯起来要合到手指上：转轴垂直于它自己和“它到掌心”的方向
            palm = hx[7][0] * .7 + hx[10][0] * .3 + nr / ln(nr) * .038
            for j in range(3):
                d_ = (hx[2][0] - hx[1][0]) if j == 0 else hx[3][0] - hx[2][0]
                ax = np.cross(d_, palm - hx[1 + j][0])
                hx[1 + j] = (hx[1 + j][0], ax / ln(ax), None)
            self.hand[q] = hx
            H0, K0, A0 = w(q + 'Thigh'), w(q + 'Calf'), w(q + 'Foot')
            H1, K1, A1 = TO['H'] * m, TO['K'] * m, TO['A'] * m
            for n, p, r, p1, r1 in (('Thigh', H0, K0, H1, K1), ('Calf', K0, A0, K1, A1)):
                T[q + n] = at(arc(r - p, r1 - p1) @ stretch(r - p, ln(r1 - p1) / ln(r - p)), p, p1)
            T[q + 'Foot'] = T[q + 'Toe0'] = at(np.eye(3), A0, A1)
        self.names = N + [f'{q}Forearm{i}' for q in ('L ', 'R ') for i in range(3)]
        self.M = np.stack([T[n] for n in self.names])
        self.eye = w('LEye')
        self.neck = J['Head']

    def split(self, V, W0):
        """把前臂的权重按离手腕的远近分到三段上"""
        X = np.zeros((len(V), len(self.names)))
        X[:, :W0.shape[1]] = W0
        P = self.warp(V)
        for q in ('L ', 'R '):
            E, H = self.fore[q]
            u = np.clip((P - E) @ (H - E) / ((H - E) @ (H - E)), 0, 1) * 2
            i, a = self.names.index(q + 'Forearm'), X[:, self.names.index(q + 'Forearm')].copy()
            X[:, i] = 0
            for k in range(3):
                X[:, self.names.index(f'{q}Forearm{k}')] = a * np.clip(1 - np.abs(u - k), 0, 1)
        return X

    def mats(self, X):
        return np.einsum('vb,bij->vij', X, self.M)


def group(names):
    """80 根细骨头 → 游戏的 13 根，外加手指 16 列"""
    G, H = np.zeros((len(names), 13)), np.zeros((len(names), 16))
    for i, n in enumerate(names):
        L, k = n.startswith('L '), n[2:] if n[:2] in ('L ', 'R ') else n
        if k in ('Root', 'Pelvis'):
            G[i, HIP] = 1
        elif k == 'Spine':
            G[i, HIP], G[i, CHEST] = .55, .45
        elif k in ('Spine1', 'Spine2'):
            G[i, CHEST] = 1
        elif k == 'Clavicle':
            G[i, CHEST], G[i, LUA if L else RUA] = .8, .2
        elif k == 'UpperArm':
            G[i, LUA if L else RUA] = 1
        elif k.startswith(('Forearm', 'Hand', 'Finger')):
            G[i, LFA if L else RFA] = 1
            H[i, 15] = 0 if k.startswith('Forearm') else 1
            if k.startswith('Finger'):
                f, q = int(k[6]), int(k[7]) if len(k) > 7 else 0
                H[i, f * 3:f * 3 + q + 1] = 1
        elif k == 'Thigh':
            G[i, LTH if L else RTH] = 1
        elif k == 'Calf':
            G[i, LSH if L else RSH] = 1
        elif k in ('Foot', 'Toe0'):
            G[i, LFT if L else RFT] = 1
        else:
            G[i, HEAD] = 1  # 脖子、头、五官
    return G, H


class Bit:
    """一块网格：顶点上有位置、法线、权重、表情、手指、飘动量；三角形的角上有展开；三角形上有材质"""

    def __init__(self, P, N, t, uv, K, W, E, H, S):
        self.P, self.N, self.t, self.uv, self.K, self.W, self.E, self.H, self.S = P.astype(F), N.astype(F), t.astype(np.int32), uv.astype(F), K.astype(np.int32), W.astype(F), E.astype(F), H.astype(F), S.astype(F)

    def fine(self):
        """每个三角形分成四个，新顶点按两端的法线鼓出来（PN 曲面）；边界和发片保持直的，接缝才对得上"""
        t, n = self.t, len(self.P)
        e = np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1)
        u, inv, cnt = np.unique(e, axis=0, return_inverse=True, return_counts=True)
        inv = inv.reshape(-1)
        a, b = u[:, 0], u[:, 1]
        Pa, Pb, Na, Nb = self.P[a], self.P[b], self.N[a], self.N[b]
        d = Pb - Pa
        flat = np.zeros(len(u), bool)
        np.logical_or.at(flat, inv, np.tile(np.isin(self.K, [HAIR, LASH, GEAR]), 3))
        k = np.where(flat | (cnt != 2), 0, ss(.2, .75, (Na * Nb).sum(1)))[:, None]
        mid = (Pa + Pb) / 2 - k * ((d * Na).sum(1, keepdims=True) * Na - (d * Nb).sum(1, keepdims=True) * Nb) / 8
        nm = Na + Nb
        nm -= k * 2 * (d * nm).sum(1, keepdims=True) / np.maximum((d * d).sum(1, keepdims=True), 1e-12) * d * .5
        nm /= np.maximum(np.linalg.norm(nm, axis=1, keepdims=True), 1e-9)
        av = lambda A: np.concatenate([A, (A[a] + A[b]) / 2])
        m = len(t)
        x, y, z = n + inv[:m], n + inv[m:2 * m], n + inv[2 * m:]
        ua, ub, uc = self.uv[:, 0], self.uv[:, 1], self.uv[:, 2]
        ux, uy, uz = (ua + ub) / 2, (ub + uc) / 2, (uc + ua) / 2
        T = np.concatenate([np.stack(q, 1) for q in ((t[:, 0], x, z), (x, t[:, 1], y), (z, y, t[:, 2]), (x, y, z))])
        U = np.concatenate([np.stack(q, 1) for q in ((ua, ux, uz), (ux, ub, uy), (uz, uy, uc), (ux, uy, uz))])
        return Bit(np.concatenate([self.P, mid]), np.concatenate([self.N, nm]), T, U, np.tile(self.K, 4), av(self.W), av(self.E), av(self.H), av(self.S))

    def cut(self, target):
        """减面，保留展开和权重"""
        if len(self.t) <= target:
            return self
        kit.reset()
        me = bpy.data.meshes.new('b')
        me.from_pydata(self.P.tolist(), [], self.t.tolist())
        o = bpy.data.objects.new('b', me)
        bpy.context.collection.objects.link(o)
        if len(me.polygons) != len(self.t):
            raise RuntimeError('面数对不上')
        me.uv_layers.new(name='u').data.foreach_set('uv', self.uv.reshape(-1))
        for _ in range(15):
            me.materials.append(None)
        me.polygons.foreach_set('material_index', self.K)
        d = o.modifiers.new('d', 'DECIMATE')
        d.ratio, d.use_collapse_triangulate = target / len(self.t), True
        e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        e.calc_loop_triangles()
        P, q = np.empty(len(e.vertices) * 3, F), len(e.loop_triangles)
        e.vertices.foreach_get('co', P)
        t, L, K = np.empty(q * 3, np.int32), np.empty(q * 3, np.int32), np.empty(q, np.int32)
        e.loop_triangles.foreach_get('vertices', t), e.loop_triangles.foreach_get('loops', L), e.loop_triangles.foreach_get('material_index', K)
        uv = np.empty(len(e.loops) * 2, F)
        e.uv_layers[0].data.foreach_get('uv', uv)
        P, t, uv = P.reshape(-1, 3), t.reshape(-1, 3), uv.reshape(-1, 2)[L].reshape(-1, 3, 2)
        from scipy.spatial import cKDTree
        dd, i = cKDTree(self.P).query(P, 3)
        w = 1 / (dd + 1e-5)
        w /= w.sum(1, keepdims=True)
        mix = lambda A: (A[i] * w.reshape(w.shape + (1,) * (A.ndim - 1))).sum(1)
        N = mix(self.N)
        return Bit(P, N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9), t, uv, K, mix(self.W), mix(self.E), self.H[i[:, 0]], mix(self.S))


def save(name, lods, meta, ao):
    """三级细节写进一个文件。ao: 前两级每个顶点的遮蔽"""
    out, SEG, base, MD = [[] for _ in range(9)], [], 0, None
    for l, b in enumerate(lods):
        c = b.t.reshape(-1)
        P, N, U, K, Wt, H, S, A = b.P[c], b.N[c], b.uv.reshape(-1, 2), np.repeat(b.K, 3), b.W[c], b.H[c], b.S[c], ao[l][c]
        i3 = np.argsort(-Wt, 1, kind='stable')[:, :3]
        w3 = np.take_along_axis(Wt, i3, 1)
        w3 /= np.maximum(w3.sum(1, keepdims=True), 1e-6)
        fi = H[:, [0, 3, 6, 9, 12]].argmax(1)
        C = np.stack([H[np.arange(len(H)), fi * 3 + j] for j in range(3)], 1)
        hand = H[:, 15] > .004
        hd = np.concatenate([np.where(hand, 1 + fi + np.where(P[:, 0] > 0, 0, 5), 0)[:, None], np.round(np.clip(C, 0, 1) * 255) * hand[:, None]], 1).astype(F)
        hw = np.round(np.clip(H[:, 15], 0, 1) * 255) * hand
        sw = np.where(S >= 0, np.round(np.clip(S, 0, 1) * 127), 128 + np.round(np.clip(-S, 0, 1) * 127))
        A = A + (1 - A) * .72 * np.clip(H[:, 15], 0, 1)  # 手会动，手指互相挡住的阴影不能烘死
        idx, (p, n, u, k, b3, w, a, hd, hw, sw, src) = kit.weld(P, N, U * 60, K.astype(F), i3.astype(F), np.round(w3 * 255), np.round(A * 64) / 64, hd / 1e3, hw / 1e3, sw / 1e3, c.astype(F) * 0)
        first = np.unique(idx, return_index=True)[1]
        SEG.append([int(sum(len(i) for i in out[0])), len(idx), 0])
        mi = np.zeros(0, np.int64)
        if l == 0 and b.E.shape[1]:
            v = c[first]
            mi = np.nonzero(np.abs(b.E[v]).max((1, 2)) > 2e-4)[0]
            D = np.zeros((len(mi), NE, 2, 4))
            for g in range(NE):
                D[:, g, 0, :3] = b.E[v[mi], g] / .05
                D[:, g, 1, :3] = (normals((b.P + b.E[:, g]).astype(np.float64), b.t) - normals(b.P.astype(np.float64), b.t))[v[mi]]
            MD = D
        for q, x in zip(out, (idx + base, p, n, u / 60, np.stack([k, a * 255, b3[:, 0] + 16 * b3[:, 1], w[:, 1]], 1), np.stack([b3[:, 2], w[:, 2], np.zeros(len(p)), sw * 1e3], 1), mi + base, hd * 1e3, hw * 1e3)):
            q.append(x)
        base += len(p)
    I, p, n, u, m, w, mi, hd, hw = [np.concatenate(a) for a in out]
    lim = float(np.abs(p).max()) * 1.0001
    arr = {'pos': np.concatenate([np.round(p / lim * 32767), np.zeros((len(p), 1))], 1).astype('i2'), 'nor': np.concatenate([np.round(n * 127), np.zeros((len(n), 1))], 1).astype('i1'), 'uv': np.round(np.clip(u, 0, 1) * 65535).astype('u2'),
           'mat': np.round(m).astype('u1'), 'wt': np.round(w).astype('u1'), 'idx': I.astype('u4' if base > 65535 else 'u2')}
    if len(mi):
        arr |= {'mi': mi.astype('u4'), 'md': np.round(np.clip(MD, -1, 1) * 32767).reshape(len(MD), -1).astype('i2')}
    else:
        arr |= {'hd': np.round(hd).astype('u1'), 'hw': np.round(hw).astype('u1')}
    size = kit.write(name, dict(scale=lim / 32767, seg=SEG, **meta), arr)
    print(f'{name:10s} 顶点 {base:6d}  三角形 {[s[1] // 3 for s in SEG]}  表情点 {len(mi)}  {size // 1024} KB', flush=True)


# ---- 贴图 ----
lin = lambda a: (np.asarray(a, np.float64) / 255) ** 2.2


def spread(a, mask, r=6):
    """把有内容的颜色往空白处扩一圈，缩小图才不会渗进黑边"""
    a, m = a.astype(np.float64) * mask[..., None], mask.astype(np.float64)
    out, done = a.copy(), m > 0
    for q in (2, 6, 18, 54):
        b = lambda x: uniform_filter(x.astype(F), 2 * q + 1)
        w = b(m)
        ok = ~done & (w > 1e-4)
        for c in range(a.shape[2]):
            out[..., c][ok] = (b(a[..., c]) / np.maximum(w, 1e-6))[ok]
        done |= ok
    return out


def raster(uv, val, size, base=0.0):
    im = Image.new('F', (size, size), base)
    d = ImageDraw.Draw(im)
    for q, v in zip(uv * size, val):
        d.polygon([tuple(x) for x in q], fill=float(v), outline=float(v))
    return np.asarray(im)


def tool():
    p = os.environ.get('ASTCENC') or shutil.which('astcenc')
    if not p:
        raise RuntimeError('需要 astcenc（https://github.com/ARM-software/astc-encoder），或用环境变量 ASTCENC 指出它在哪')
    return p


def astc(im, block, srgb, lo=8):
    """逐级缩小并压缩。返回 [(宽, 高, 数据)]。颜色在线性空间里缩小"""
    a = np.asarray(im, np.float64) / 255
    a = np.dstack([a, np.ones(a.shape[:2])]) if a.shape[2] == 3 else a
    if srgb:
        a[..., :3] **= 2.2
    lv = []
    with tempfile.TemporaryDirectory() as d:
        while True:
            q = a.copy()
            if srgb:
                q[..., :3] = np.clip(q[..., :3], 0, 1) ** (1 / 2.2)
            f = os.path.join(d, 'a.png')
            Image.fromarray(np.round(np.clip(q, 0, 1) * 255).astype('u1')).save(f, compress_level=1)
            subprocess.run([tool(), '-cs' if srgb else '-cl', f, f + '.astc', block, '-medium', '-silent', '-j', '3'], check=True)
            with open(f + '.astc', 'rb') as h:
                lv.append((q.shape[1], q.shape[0], h.read()[16:]))
            if min(q.shape[:2]) <= lo:
                return lv
            a = (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4


def pack(name, maps):
    """maps: {名字: (图, 块大小, 是否 sRGB)} → 一个 .bin 文件，外加小号 webp"""
    os.makedirs(os.path.join(OUT, 'lo'), exist_ok=True)
    head, blob = {}, b''
    for k, (im, block, srgb) in maps.items():
        head[k] = {'b': block, 'm': []}
        for w, h, d in astc(im, block, srgb):
            head[k]['m'].append([w, h, len(blob), len(d)])
            blob += d
        s = 1024 if k == 'c' else 512
        im = Image.merge(im.mode, [q.resize((s, s), Image.LANCZOS) for q in im.split()])  # 透明通道存的是别的数据，要各缩各的
        im.save(os.path.join(OUT, 'lo', f'{name}_{k}.webp'), quality=82, method=4, exact=True)
    j = json.dumps(head, separators=(',', ':')).encode()
    j += b' ' * (-(len(j) + 4) % 16)
    with open(os.path.join(OUT, name + '.bin'), 'wb') as f:
        f.write(struct.pack('<I', len(j)) + j + blob)


def bumps(s, part, size=1024):
    """法线的 xy 放红绿，高光强弱放蓝"""
    n, g = s.tex(part, 'normal', size), s.tex(part, 'specular', size)
    n = np.asarray(n) if n else np.full((size, size, 3), 128, 'u1')
    g = np.asarray(g.convert('L')) if g else np.zeros((size, size), 'u1')
    return Image.fromarray(np.dstack([n[..., 0], n[..., 1], g]))


def comps(t, n):
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    e = np.concatenate([t[:, :2], t[:, 1:]])
    return connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)))[1]


def uvcomps(t, uv):
    """按展开图上的连通块给三角形编号"""
    k = np.concatenate([t.reshape(-1, 1), np.round(uv.reshape(-1, 2) * 4096)], 1).astype(np.int64)
    i = np.unique(k, axis=0, return_inverse=True)[1].reshape(-1, 3)
    return comps(i, i.max() + 1)[i[:, 0]]


@lru_cache(None)
def donor(sex):
    s = Src(DONOR[sex], False)
    k = np.isin(s.m, ['head', 'body'])
    c = comps(s.t[k], len(s.V))
    t = s.t[k]
    big = np.bincount(c[t[:, 0]]).argmax()
    t = t[c[t[:, 0]] == big]
    return BVHTree.FromPolygons(s.V.tolist(), t.tolist())


class Man:
    def __init__(self, key):
        self.key = key
        folder, self.sex, self.parts = CAST[key]
        self.nape = donor(self.sex)
        s = self.s = Src(folder)
        self.pose = Pose(s, self.sex)
        self.G, self.HG = group(self.pose.names)

    def headw(self, V, hair=False):
        """脖子跟着头转多少，只由位置决定，这样头和别人的身体才接得上"""
        q = V - self.pose.neck
        return ss(-.28, -.04, q[:, 1]) if hair else ss(-.073, .027, q[:, 1] + .4 * q[:, 2])

    def part(self, names):
        """取出一部分面，压缩顶点编号"""
        s, f = self.s, np.isin(self.s.m, names)
        u, i = np.unique(s.t[f], return_inverse=True)
        return u, i.reshape(-1, 3), s.uv[f].copy(), s.m[f]

    def finish(self, V, N, W0, E):
        X = self.pose.split(V, W0)
        Mx = self.pose.mats(X)
        P = np.einsum('vij,vj->vi', Mx[:, :3, :3], self.pose.warp(V)) + Mx[:, :3, 3]
        n = np.einsum('vij,vj->vi', Mx[:, :3, :3], N)
        e = np.einsum('vij,vgj->vgi', Mx[:, :3, :3], E) * self.pose.k
        ln = np.linalg.norm(n, axis=1, keepdims=True)
        n = np.where(ln < 1e-6, (0, 0, 1.), n / np.maximum(ln, 1e-9))
        return P, n, X @ self.G, X @ self.HG, e

    def gear(self, uv, m):
        for q in np.unique(m):
            k = f'{self.key}_{q}'
            if k in GEARS:
                i, f = GEARS.index(k), m == q
                uv[f] = (np.array([i % 4, i // 4]) + .012 + .976 * np.clip(uv[f], 0, 1)) / 4
        return uv

    # ---- 头 ----
    def head(self):
        s = self.s
        parts = ['head', 'opacity'] + [k.split('_')[1] for k in GEARS if k.startswith(self.key + '_') and k.split('_')[1] in ('helmet', 'glasses', 'hat')]
        u, t, uv, m = self.part(parts)
        V, N, W0, E = s.V[u].copy(), s.N[u].copy(), s.W[u], s.E[u]
        eyes = [s.J['LEye'], s.J['REye']]
        iE = [s.names.index('LEye'), s.names.index('REye')]
        cen, K = V[t].mean(1), np.zeros(len(t), int)
        K[m == 'opacity'] = HAIR
        near = np.min([np.linalg.norm(cen - e, axis=1) for e in eyes], 0)
        size = np.ptp(V[t], axis=1).max(1)
        cc = comps(t, len(V))[t[:, 0]]
        for c in np.unique(cc[m == 'opacity']):  # 睫毛：贴着眼睛的小片
            f = (cc == c) & (m == 'opacity')
            if near[f].max() < .034:
                K[f] = LASH
        K[W0[:, iE].sum(1)[t].min(1) > .5] = EYE
        K[(m == 'head') & (uv[..., 0].max(1) < .2) & (uv[..., 1].min(1) > .6) & (K != EYE) & (near < .16)] = MOUTH
        K[~np.isin(m, ['head', 'opacity'])] = GEAR
        uv = self.gear(uv, m)
        main = np.bincount(cc[(K == SKIN)]).argmax()
        loose = np.zeros(len(V), bool)  # 单独的发束、发髻、耳环：跟着头走，垂下来的部分搭在肩上
        loose[t[(cc != main) & np.isin(K, [SKIN, HAIR])]] = True
        rigid = np.zeros(len(V), bool)
        rigid[t[np.isin(K, [GEAR, EYE, MOUTH, LASH])]] = True
        # 往下续一截脖子，塞进别人的领口里
        body = np.unique(s.t[s.m == 'body'])
        ring = np.isin(u, body)
        e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
        eu = np.concatenate([uv[:, [0, 1]], uv[:, [1, 2]], uv[:, [2, 0]]])
        sk = np.tile(K == SKIN, 3)
        key = np.sort(e, 1) @ np.array([1 << 20, 1])
        q, inv, cnt = np.unique(key, return_inverse=True, return_counts=True)
        edge = (cnt[inv.reshape(-1)] == 1) & ring[e].all(1) & sk
        own = self.key == 'ma18'
        # 领口以下的皮肤往里缩一点点，免得和别人身上的皮肤打架
        d = self.pose.neck
        hi = d[1] - .087 - .54 * (V[:, 2] - d[2] - .05)
        main_v = ~loose & ~rigid
        if not own:
            V -= N * (np.clip((hi - V[:, 1]) * .15, 0, .0025) * main_v)[:, None]
        ext = []
        if edge.any() and not own:
            ev, uu = e[edge], eu[edge]
            rv = np.unique(ev)
            cur, cu = V[rv].copy(), {v: i for i, v in enumerate(rv)}
            a = np.array([[cu[x] for x in y] for y in ev])
            rows, pn = [rv], N[rv].copy()
            nV, nN = [], []
            for step, inn in ((.014, .0015), (.018, .003), (.022, .005), (.022, .007)):
                dn = np.array([0, -1., 0]) + np.stack([cur[:, 0], np.zeros(len(cur)), cur[:, 2] - d[2]], 1) * 4
                dn -= pn * (dn * pn).sum(1, keepdims=True)
                dn /= np.maximum(np.linalg.norm(dn, axis=1, keepdims=True), 1e-9)
                nx = []
                for x, y in zip(cur + dn * step, pn):
                    h = self.nape.find_nearest(Vector(x.tolist()), .05)
                    nx.append((h[0], h[1]) if h[0] is not None and h[1].dot(Vector(y.tolist())) > .1 else (x, y))
                cur, pn = np.array([list(x[0]) for x in nx]), np.array([list(x[1]) for x in nx])
                rows.append(len(V) + sum(len(x) for x in nV) + np.arange(len(rv)))
                nV.append(cur - pn * inn), nN.append(pn.copy())
            for r in range(4):
                A, B = rows[r][a], rows[r + 1][a]
                ext += [(np.stack([A[:, 1], A[:, 0], B[:, 0]], 1), np.stack([uu[:, 1], uu[:, 0], uu[:, 0]], 1)), (np.stack([A[:, 1], B[:, 0], B[:, 1]], 1), np.stack([uu[:, 1], uu[:, 0], uu[:, 1]], 1))]
            n1, src = sum(len(x) for x in nV), np.tile(rv, 4)
            V, N = np.concatenate([V, *nV]), np.concatenate([N, *nN])
            W0, E = np.concatenate([W0, W0[src]]), np.concatenate([E, np.zeros((n1, NE, 3))])
            loose, rigid = np.concatenate([loose, np.zeros(n1, bool)]), np.concatenate([rigid, np.zeros(n1, bool)])
            for x, y in ext:
                t, uv, K = np.concatenate([t, x]), np.concatenate([uv, y]), np.concatenate([K, np.zeros(len(x), int)])
        hv = np.unique(t[np.isin(K, [HAIR])])  # 发片的法线朝头外面，明暗才和头皮上的头发连成一片
        o = V[hv] - (d + (0, .09, .01))
        o /= np.linalg.norm(o, axis=1, keepdims=True)
        g = N[hv] * np.where((N[hv] * o).sum(1, keepdims=True) < 0, -1, 1) * .6 + o * .7
        N[hv] = g / np.linalg.norm(g, axis=1, keepdims=True)
        P, n, W13, H, e = self.finish(V, N, W0 * 0 + np.eye(W0.shape[1])[s.names.index('Head')], E)
        hw = np.where(rigid, 1, np.where(loose, self.headw(V, True), self.headw(V)))
        if own:
            hw = np.ones(len(V))
        W13 = np.zeros((len(V), 13))
        W13[:, HEAD], W13[:, CHEST] = hw, 1 - hw
        S = np.where(loose & ~rigid, -ss(.02, .30, d[1] + .03 - V[:, 1]) * .75, 0)
        b = Bit(P, n, t, uv, K, W13, e, np.zeros((len(P), 16)), S)
        self.paint_head(V, t, uv, K, m, loose)
        lods = [b.fine(), b, b.cut(620)]
        save('p_h_' + self.key, lods, dict(ne=NE, sex=self.sex, **self.tone), self.ao(b, lods))

    def paint_head(self, V, t, uv, K, m, loose):
        s, R = self.s, 2048
        c = np.asarray(s.tex('head', 'color', R)).astype(F)
        k = np.isin(K, [SKIN, EYE, MOUTH])
        full = raster(uv[k], np.ones(k.sum()), R) > 0
        d, q = self.pose.neck, V[t].mean(1)
        cheek = (K == SKIN) & (np.abs(q[:, 0]) > .02) & (np.abs(q[:, 1] - d[1] - .055) < .022) & (q[:, 2] > d[2] + .05)
        neck = (K == SKIN) & (q[:, 1] < d[1] - .02) & ~loose[t].any(1)
        px = lambda f: c[raster(uv[f], np.ones(f.sum()), R) > 0]
        skin = np.median(px(cheek), 0) if cheek.any() else np.array([190, 150, 125.])
        ring = np.median(px(neck), 0) if neck.sum() > 8 else skin
        scalp = (K == SKIN) & (q[:, 1] > d[1] + .13) | (K == SKIN) & (np.abs(q[:, 0]) > .056) & (q[:, 1] > d[1] + .06) & (q[:, 2] < d[2] + .075) | (K == SKIN) & (q[:, 2] < d[2] - .03) & (q[:, 1] > d[1] + .03) | (K == SKIN) & loose[t].all(1)
        up = (K == SKIN) & (q[:, 2] < d[2] - .02) & (q[:, 1] > d[1] + .07)
        hair = np.median(px(up), 0) if up.any() else skin
        gap, mask = hair - skin, np.zeros((R, R), F)
        if np.linalg.norm(gap) > 45 and 'helmet' not in ' '.join(np.unique(m)):
            r = ((c - skin) @ gap) / (gap @ gap)
            zone = gaussian_filter(raster(uv[scalp], np.ones(scalp.sum()), R), 10)
            sat = lambda x: np.ptp(x, axis=-1) / np.maximum(x.max(-1), 1)
            mask = ss(.45, .8, r) * ss(.15, .7, zone) * (np.abs(sat(c) - sat(hair)) < .5)
        L = lambda v: float(lin(v) @ (.3, .5, .2))
        self.tone = dict(skin=[round(float(x), 4) for x in lin(skin)], ring=[round(float(x), 4) for x in lin(ring)], hair=round(L(hair), 4), bald=int(np.linalg.norm(gap) <= 45), eye=[round(float(x), 4) for x in self.pose.eye])
        c = spread(c, full & (c.max(-1) > 0))
        maps = {'c': (Image.fromarray(np.dstack([np.clip(c, 0, 255), np.maximum(mask, 1 / 255) * 255]).round().astype('u1')), '6x6', True), 'n': (bumps(s, 'head'), '6x6', False)}
        o = s.tex('opacity', 'color', 1024) if (K == HAIR).any() or (K == LASH).any() else None
        if o:
            a = np.asarray(o).astype(F)
            rgb = spread(a[..., :3], a[..., 3] > 90)
            maps['o'] = (Image.fromarray(np.dstack([np.clip(rgb, 0, 255), a[..., 3]]).round().astype('u1')), '5x5', True)
        pack('h_' + self.key, maps)

    # ---- 身体 ----
    def body(self):
        s, p = self.s, self.pose
        parts = ['body'] + [k.split('_')[1] for k in GEARS if k.startswith(self.key + '_') and k.split('_')[1] in ('tools', 'equipment', 'equpiment', 'stetoskop')]
        u, t, uv, m = self.part(parts)
        V, N, W0 = s.V[u].copy(), s.N[u].copy(), s.W[u]
        P, n, W13, H, _ = self.finish(V, N, W0, np.zeros((len(V), 1, 3)))
        if self.key in SKIRT:
            P, n, W13, H, W0, V, t, uv, m = self.skirt(P, n, W13, H, W0, V, t, uv, m)
        # 每块布归上衣、裤子还是鞋：看这块布主要跟着哪些骨头
        K, area = np.zeros(len(t), int), np.linalg.norm(np.cross(V[t[:, 1]] - V[t[:, 0]], V[t[:, 2]] - V[t[:, 0]]), axis=1)
        isl, w = uvcomps(t, uv), W13[t].mean(1) * area[:, None]
        for i in np.unique(isl):
            f = isl == i
            a = w[f].sum(0) / max(w[f].sum(), 1e-12)
            foot, leg, up = a[[LFT, RFT]].sum(), a[[LTH, LSH, RTH, RSH]].sum(), a[[CHEST, LUA, LFA, RUA, RFA]].sum()
            K[f] = SHOE if foot > .35 else PANT if leg > .3 and up < .25 else TOP if up > .2 else PANT if V[t[f]][..., 1].mean() < .98 else TOP
        K[m != 'body'] = GEAR
        uv = self.gear(uv, m)
        nk = s.names.index('Neck'), s.names.index('Head')
        on = W0[:, nk[0]:].copy()
        tot = W13[:, HEAD].copy()
        hw = np.minimum(self.headw(V), 1) * (tot > 0)
        if self.key == 'ma18':
            hw = tot
        W13[:, CHEST] += tot - np.minimum(tot, hw)
        W13[:, HEAD] = np.minimum(tot, hw)
        y, arm = P[:, 1], W13[:, [LUA, LFA, RUA, RFA]].sum(1)
        kv = np.zeros((len(V), 9), bool)
        kv[t.reshape(-1), np.repeat(K, 3)] = True
        S = np.where(kv[:, TOP] & (arm < .3), ss(1.02, .80, y) * .16 + ss(.80, .55, y) * .4, 0)
        if self.key in SKIRT:
            S = np.where(~self.legs & kv[:, [PANT, TOP]].any(1) & (arm < .3), ss(.95, .5, y) * .3, 0)
        self.paint_body(V, t, uv, K, W13, H)
        # 腿的粗细：衣摆被腿顶开时用
        leg = []
        for yy, x, z in ((.78, .094, .003), (.5, .1, .01), (.16, .1, -.014)):
            f = (np.abs(y - yy) < .03) & (kv[:, PANT] | kv[:, SHOE]) & (P[:, 0] > 0)
            leg.append(round(float(np.percentile(np.hypot(P[f, 0] - x, P[f, 2] - z), 60)) - .014 if f.sum() > 6 and self.key not in SKIRT else (.074, .05, .04)[len(leg)], 4))
        b = Bit(P, n, t, uv, K, W13, np.zeros((len(P), 0, 3)), H, S)
        hand = [[[round(float(v), 4) for v in a] for a in ((q[0], q[1]) if q[2] is None else q)] for sd in ('L ', 'R ') for q in p.hand[sd]]
        lods = [b.fine(), b, b.cut(1050)]
        save('p_b_' + self.key, lods, dict(sex=self.sex, leg=leg, hand=hand, **self.cloth), self.ao(b, lods))

    def skirt(self, P, n, W, H, W0, V, t, uv, m):
        """原模型的腿只到裙子里面，还被一块平板连在一起：拆掉平板，两条腿各自续到髋部；裙子按左右平滑地跟着两条大腿。"""
        isl = uvcomps(t, uv)
        q = P[t]
        fn = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])
        fn /= np.linalg.norm(fn, axis=1, keepdims=True) + 1e-12
        lo = np.array([q[isl == i][..., 1].min() for i in range(isl.max() + 1)])[isl]
        one = np.array([min(q[isl == i][..., 0].max(), -q[isl == i][..., 0].min()) for i in range(isl.max() + 1)])[isl]
        leg = (lo < .42) & (one < .01) & (m == 'body')
        cap = (q[..., 1].min(1) > .585) & (q[..., 1].max(1) < .665) & (np.abs(fn[:, 1]) > .5) & (np.abs(q[..., 0]).max(1) < .17)
        t, uv, m, leg = t[~cap], uv[~cap], m[~cap], leg[~cap]
        # 裙子和腿共用的点分开，权重才各管各的
        cl = ~leg & (m == 'body')
        both = np.intersect1d(np.unique(t[leg]), np.unique(t[cl]))
        re = np.arange(len(P))
        re[both] = len(P) + np.arange(len(both))
        P, n, W, H, W0, V = [np.concatenate([a, a[both]]) for a in (P, n, W, H, W0, V)]
        t = t.copy()
        t[cl] = re[t[cl]]
        c = np.unique(t[cl])
        arm = W[c][:, [LUA, LFA, RUA, RFA]].sum(1)
        a = ss(.97, .80, P[c, 1]) * (arm < .3) * (P[c, 1] > .3) * (np.abs(P[c, 0]) < .23) * (H[c].max(1) < .1 if H.shape[1] < 16 else 1)
        lr = ss(-.08, .08, P[c, 0])
        w = np.zeros((len(c), W.shape[1]))
        w[:, LTH], w[:, RTH] = lr, 1 - lr
        W[c] = W[c] * (1 - a[:, None]) + w * a[:, None]
        # 腿顶上的开口往上续
        at = np.unique(np.round(P * 5e3).astype(np.int64), axis=0, return_inverse=True)[1].reshape(-1)
        cnt = {}
        for f in np.where(leg)[0]:
            for i in range(3):
                e = t[f, i], t[f, (i + 1) % 3]
                cnt.setdefault(tuple(sorted((at[e[0]], at[e[1]]))), []).append((f, i, e))
        nt, nuv, new = [], [], [[] for _ in range(6)]
        for es in cnt.values():
            if len(es) > 1:
                continue
            f, i, e = es[0]
            if P[list(e), 1].min() < .55 or P[list(e), 1].max() > .70:
                continue
            row = [list(e)]
            for y in (.70, .79, .88):
                ids = []
                for v in e:
                    sg = 1 if P[v, 0] > 0 else -1
                    d = P[v, [0, 2]] - (sg * .098, .006)
                    d *= min(1, .074 / max(np.hypot(*d), 1e-6)) * (1 if y < .85 else .85)
                    ids.append(len(P) + len(new[0]))
                    ww = np.zeros(W.shape[1])
                    ww[LTH if sg > 0 else RTH] = 1
                    for l, x in zip(new, ((sg * .096 + d[0], y, .004 + d[1]), np.array((d[0], 0, d[1])) / max(np.hypot(*d), 1e-6), ww, H[v] * 0, W0[v], V[v])):
                        l.append(x)
                row.append(ids)
            a_, b_ = uv[f, i], uv[f, (i + 1) % 3]
            for (p0, p1), (q0, q1) in zip(row, row[1:]):
                nt += [(p1, p0, q0), (p1, q0, q1)]
                nuv += [(b_, a_, a_), (b_, a_, b_)]
        print('  裙装', self.key, '拆掉', int(cap.sum()), '续上', len(nt))
        if nt:
            P, n, W, H, W0, V = [np.concatenate([a, np.array(b).reshape(-1, *a.shape[1:])]) for a, b in zip((P, n, W, H, W0, V), new)]
            leg = np.concatenate([leg, np.ones(len(nt), bool)])
            t, uv, m = np.concatenate([t, np.array(nt)]), np.concatenate([uv, np.array(nuv)]), np.concatenate([m, np.repeat(np.array(['body'], m.dtype), len(nt))])
        self.legs = np.zeros(len(P), bool)
        self.legs[t[leg]] = True
        self.legs[len(P) - len(new[0]):] = True
        return P, n, W, H, W0, V, t, uv, m

    def paint_body(self, V, t, uv, K, W13, H):
        s, R = self.s, 2048
        c = np.asarray(s.tex('body', 'color', R)).astype(F)
        q, w, h = V[t].mean(1), W13[t].mean(1), H[t].mean(1)[:, 15]
        g = K != GEAR
        full = raster(uv[g], np.ones(g.sum()), R) > 0
        px = lambda f, a=c: a[raster(uv[f], np.ones(f.sum()), R) > 0]
        hand = g & (h > .6)
        hc = np.median(px(hand), 0)
        face = np.asarray(s.tex('head', 'color', 512)).astype(F)[150:230, 200:312].reshape(-1, 3)
        fc = np.median(face, 0)
        chroma = lambda a: np.log(np.maximum(a, 4)) - np.log(np.maximum(a, 4)).mean(-1, keepdims=True)
        glove = np.abs(chroma(hc) - chroma(fc)).max() > .30
        arms, legs = w[:, [LUA, LFA, RUA, RFA]].sum(1), w[:, [LTH, LSH, RTH, RSH, LFT, RFT]].sum(1)
        d = self.pose.neck
        zone = (h > .25) & (not glove) | (arms > .4) & (self.key in ARMS) | (legs > .4) & (self.key in LEGS) | (arms < .5) & (q[:, 1] > d[1] - .30) & (np.abs(q[:, 0]) < (.2 if self.key in ARMS else .1))
        zone &= g
        z = maximum_filter(raster(uv[zone], np.ones(zone.sum()), R), 5)
        ref = hc if not glove else fc
        dist = np.abs(chroma(c) - chroma(ref)).max(-1) + .5 * np.abs(np.log(np.maximum(c.mean(-1), 4) / ref.mean()))
        dist = gaussian_filter(dist.astype(F), 5)
        mask = ss(.36, .22, dist) * z
        if not glove:  # 手整只都是皮肤
            mask = np.maximum(mask, gaussian_filter(raster(uv[hand], np.ones(hand.sum()), R), 3) * ss(.75, .5, dist))
        mask = gaussian_filter(mask, 1.5)
        sk = mask > .6
        r4 = lambda v: [round(float(x), 4) for x in v]

        def mean(k):
            a = (raster(uv[K == k], np.ones((K == k).sum()), R) > 0) & (mask < .3) if (K == k).any() else np.zeros((R, R), bool)
            return r4(lin(c[a]).mean(0)) + [round(float(np.std(np.log(np.maximum(c[a].mean(-1), 4)))), 3)] if a.sum() > 200 else None
        self.cloth = dict(skin=r4(lin(np.median(c[sk], 0))) if sk.sum() > 500 else r4(lin(fc)), bare=round(float(sk[full].mean()), 3), top=mean(TOP), pant=mean(PANT), shoe=mean(SHOE))
        c = spread(c, full & (c.max(-1) > 0))
        a = Image.fromarray(np.dstack([np.clip(c, 0, 255), np.maximum(mask * 255, 1)]).round().astype('u1'))
        pack('b_' + self.key, {'c': (a, '8x8', True), 'n': (bumps(s, 'body'), '6x6', False)})

    def ao(self, b, lods):
        """遮蔽只在原来的顶点上算，细分出来的点取平均；手臂和身体互不留影子"""
        solid = b.t[~np.isin(b.K, [LASH, HAIR])]
        arm = b.W[:, [LUA, LFA, RUA, RFA]].sum(1) > .5
        ta = arm[solid].sum(1) >= 2
        full = kit.occlusion(b.P, b.N, b.P, solid, 28, .14)
        own = np.where(arm, kit.occlusion(b.P, b.N, b.P, solid[ta], 20, .14), kit.occlusion(b.P, b.N, b.P, solid[~ta], 20, .14)) if ta.any() else full
        a = np.maximum(full, full * .2 + own * .8)
        t = b.t
        e = np.unique(np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1), axis=0)
        return [np.concatenate([a, a[e].mean(1)]), a, np.full(len(lods[2].P), .85)]


def gears():
    R = 512
    c, n = np.zeros((2048, 2048, 4), 'u1'), np.zeros((2048, 2048, 3), 'u1')
    c[..., 3], n[..., :2] = 1, 128
    for i, k in enumerate(GEARS):
        key, part = k.split('_')
        s = Src(CAST[key][0], False)
        x, y = i % 4 * R, i // 4 * R
        im = s.tex(part, 'color', 488)
        if im is None:
            print('没有贴图', k, s.files)
            continue
        c[y + 12:y + 500, x + 12:x + 500, :3] = np.asarray(im.convert('RGB'))
        n[y + 12:y + 500, x + 12:x + 500] = np.asarray(bumps(s, part, 488))
        for a in (c, n):  # 四周留边
            a[y:y + 12, x:x + R], a[y + 500:y + R, x:x + R] = a[y + 12, x:x + R], a[y + 499, x:x + R]
            a[y:y + R, x:x + 12], a[y:y + R, x + 500:x + R] = a[y:y + R, x + 12:x + 13], a[y:y + R, x + 499:x + 500]
    pack('gear', {'c': (Image.fromarray(c), '6x6', True), 'n': (Image.fromarray(n).resize((1024, 1024), Image.LANCZOS), '6x6', False)})


def bake(name):
    kit.reset()
    if name == 'gear':
        return gears()
    if name in ('pistol', 'rifle'):
        import guns
        return guns.bake(name)
    m = Man(name)
    if 'h' in m.parts:
        m.head()
    if 'b' in m.parts:
        m.body()
