"""扫描模型：Poly Haven 的 CC0 模型减面、拼装、统一尺寸，贴图合并成几张 1024 的图集。

每个部件的贴图占图集里的一格；模型文件比手工建的多一组 uv，mat 的第三、四个字节是图集层号 + 1 和用法
（0 普通，1 镂空的叶子，2 布料可以染色）。台灯、书本这类小东西仍用 furn.py 里的几何体，和扫描件并在一个文件里。
"""
import json
import os
import re

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image

import kit
import props
from fetch import ROOT

F, S = np.float32, 1024
OUT = os.path.join(kit.OUT, '..', 'textures')
X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)


def T(at=(0, 0, 0), yaw=0, s=1, tilt=0):
    return np.array(kit.mat(at, (tilt, np.radians(yaw), 0), (s, s, s) if np.isscalar(s) else s))


def bench():  # 原素材是拆开的零件，按座板的宽度拼拢
    q = 'modular_street_seating'
    return [(q, '^(crossbar|suspended_support_01|back_support_[lr]|seat|seat_back)$', T((1.16, 0, 0)))] + [(q, n, T((x, 0, 0))) for n, x in (('^legs_single$', 1.38), ('^legs_single$', 3.26), ('^arm_rest_01$', 1.38), ('^arm_rest_01$', 3.26))]


# 第四项为真：先把部件自己居中、落地，再摆放
BUSH = [('shrub_04', '', T((x, .38, z), a, k), True) for x, z, a, k in ((-.12, -.12, 4, 2.0), (.10, .12, 176, 2.1), (-.42, .03, 60, 1.9), (.40, 0, 110, 2.0), (-.05, .02, 40, 2.4), (.22, -.06, 200, 2.2))]
# 名字: (部件 [(素材, 部件名过滤, 摆放)], 目标尺寸 (宽, 高, 深) 或 None, 三级面数, 额外几何体)
ITEMS = {
    's_hydrant': ([('fire_hydrant', '^(?!.*aged)', T())], (None, .85, None), (6500, 1500, 300)),
    's_bench': ([(m, n, T(yaw=180) @ t) for m, n, t in bench()], (1.86, None, None), (3600, 2700, 1300)),
    's_planter': ([('planter_box_02', '', T(s=(1.25, 1.05, 1.5)))] + BUSH + [('calathea_orbifolia_01', '_a$', T((-.42, .40, .10), 0, .85), True), ('calathea_orbifolia_01', '_b$', T((.42, .40, .12), 90, 1.0), True)], None, (17000, 3600, 620), 'soil'),
    's_boulder': ([('namaqualand_boulder_04', '', T((0, -.62, 0), s=1.35))], None, (5000, 1100, 220)),
    's_barrel': ([('Barrel_01', '', T())], (.60, .92, .60), (2400, 700, 160)),
    's_ubox': ([('utility_box_01', '', T())], None, (3000, 700, 120)),
    's_ubox2': ([('utility_box_02', '', T())], None, (3600, 800, 130)),
    's_trash': ([('metal_trash_can', '^metal_trash_can(?!_rust)', T((-.5, 0, 0))), ('trashbag', '', T((.52, 0, .05), 40))], None, (5200, 1300, 260)),
    's_bags': ([('trashbag', '', T()), ('trashbag', '', T((.50, 0, .12), 130, .88)), ('trashbag', '', T((.20, .36, -.06), 250, .74, .3)), ('cardboard_box_01', '', T((-.58, 0, .02), 25)), ('cardboard_box_01', '', T((-.55, .35, 0), 74, .82))], None, (9000, 2200, 380)),
    's_barrier': ([('concrete_road_barrier', '', T())], (1.9, .9, None), (3000, 700, 120)),
    's_cases': ([('wooden_crate_02', '', T((0, 0, 0), 90)), ('wooden_crate_02', '', T((.05, .45, .02), 97, .96)), ('old_tyre', '', T((-.98, .08, .1), 0, 1, -1.5708)), ('old_tyre', '', T((-.94, .24, .06), 30, 1, -1.5708))], None, (7000, 1700, 300)),
    'w_ac': ([('exterior_aircon_unit', 'unit$', T(), True)], None, (4200, 1100, 160)),  # 挂在外墙上的
    'w_box': ([('power_box_01', '', T(), True)], None, (1600, 500, 60)),
    'w_lamp': ([('industrial_wall_sconce', '', T(), True)], None, (1800, 500, 80)),
    'w_cam': ([('security_camera_01', '', T(), True)], None, (1800, 500, 70)),
    'i_sofa': ([('Sofa_01', '', T())], (1.98, .94, .88), (4101, 1200, 320)),
    'i_chair': ([('outdoor_table_chair_set_01', '_chair_01', T(np.zeros(3)))], (.46, .90, None), (3752, 1100, 320)),
    'i_table': ([('outdoor_table_chair_set_01', '_table$', T())], (.80, .76, .80), (2324, 800, 220)),
    'i_ctable': ([('modern_coffee_table_01', '', T(yaw=90))], (1.12, .42, .58), (3600, 1000, 180)),
    'i_nstand': ([('painted_wooden_nightstand', '', T())], (.46, .50, .42), (470, 470, 200), 'lamp'),
    'i_desk': ([('metal_office_desk', '', T())], (1.42, .75, .66), (5200, 1500, 300), 'work'),
    'i_wardrobe': ([('vintage_cabinet_01', '_(body|door_\\d+)$', T())], (1.54, 2.26, .60), (11000, 2800, 500)),
    'i_plant': ([('potted_plant_02', '', T(s=1.3))], None, (9000, 2600, 600)),
}
SIZE = {'power_box_01': 256, 'industrial_wall_sconce_bulb': 256, 'security_camera_01': 256, 'boulder_04': 1024, 'modular_street_seating_supports': 256, 'modular_street_seating_armrests': 256}  # 图集里的格子，默认 512
TINT = {'Sofa_01'}
SAT = {'namaqualand_boulder_04': .42}  # 地衣太艳，压一压
CT = {5120: 'i1', 5121: 'u1', 5122: 'i2', 5123: 'u2', 5125: 'u4', 5126: 'f4'}
GAIN = {'vintage_cabinet_01': 2.0, 'metal_office_desk': 1.25}


class Gltf:
    def __init__(self, name):
        self.d = os.path.join(ROOT, 'ph', name)
        self.g = json.load(open(os.path.join(self.d, 'model.gltf')))
        self.b = [self.open(b['uri']) for b in self.g['buffers']]

    def path(self, uri):
        p = os.path.normpath(os.path.join(self.d, uri))
        if not p.startswith(self.d + os.sep):
            raise ValueError('素材路径越界：' + uri)
        return p

    def open(self, uri):
        with open(self.path(uri), 'rb') as f:
            return f.read()

    def acc(self, i):
        a = self.g['accessors'][i]
        v = self.g['bufferViews'][a['bufferView']]
        n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        t = np.dtype(CT[a['componentType']])
        st = v.get('byteStride') or t.itemsize * n
        raw = np.frombuffer(self.b[v['buffer']], 'u1', offset=v.get('byteOffset', 0) + a.get('byteOffset', 0), count=st * (a['count'] - 1) + t.itemsize * n)
        q = np.lib.stride_tricks.as_strided(raw, (a['count'], t.itemsize * n), (st, 1))
        return np.ascontiguousarray(q).view(t).reshape(-1, n)

    def meshes(self, pat):
        for n in self.g['nodes']:
            if 'mesh' not in n or not re.search(pat, n['name']):
                continue
            x, y, z, w = n.get('rotation', (0, 0, 0, 1))
            M = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
            M = M * np.array(n.get('scale', (1, 1, 1)))
            for p in self.g['meshes'][n['mesh']]['primitives']:
                m = self.g['materials'][p['material']]
                if m.get('alphaMode') == 'BLEND' and 'glass' in m['name'] or m['name'] == 'exterior_aircon_unit_rusted_02':
                    continue
                a = p['attributes']
                P, N = self.acc(a['POSITION']).astype(F), self.acc(a['NORMAL']).astype(F)
                yield P @ M.T.astype(F) + np.array(n.get('translation', (0, 0, 0)), F), N @ np.linalg.inv(M).astype(F), self.acc(a['TEXCOORD_0']).astype(F), self.acc(p['indices']).reshape(-1, 3).astype(np.int64), m

    def image(self, t, mode):
        i = self.g['images'][self.g['textures'][t['index']]['source']]
        return Image.open(self.path(i['uri'])).convert(mode)


def plan():
    """给每种材质分一格：大的先放，按 256 的格点找空位"""
    use = {}
    for it in ITEMS.values():
        for src, pat, *_ in it[0]:
            g = Gltf(src)
            for *_, m in g.meshes(pat):
                use.setdefault(m['name'], (src, m))
    grid, out = [], {}
    for n in sorted(use, key=lambda n: (-SIZE.get(re.sub(r'\.\d+$', '', n), 512), n)):
        k = SIZE.get(re.sub(r'\.\d+$', '', n), 512) // 256
        for l in range(99):
            if l == len(grid):
                grid.append(np.zeros((4, 4), bool))
            hit = [(i, j) for j in range(0, 5 - k, k) for i in range(0, 5 - k, k) if not grid[l][j:j + k, i:i + k].any()]
            if hit:
                i, j = hit[0]
                grid[l][j:j + k, i:i + k] = True
                out[n] = (l, i * 256, j * 256, k * 256) + use[n]
                break
    return out, len(grid)


def atlas(P, L):
    A, B = np.zeros((L, S, S, 4), F), np.zeros((L, S, S, 4), F)
    B[..., :3] = (.5, .5, .8)
    for n, (l, x, y, k, src, m) in P.items():
        g, p = Gltf(src), m['pbrMetallicRoughness']
        def px(t, mode, flat):  # 没有贴图的通道用固定值
            return np.asarray(g.image(t, mode).resize((k, k), Image.LANCZOS), F) / 255 if t else np.broadcast_to(np.array(flat, F), (k, k, len(flat)))
        c = px(p.get('baseColorTexture'), 'RGBA', (.9, .85, .7, 1))
        arm = px(p.get('metallicRoughnessTexture'), 'RGB', (1, .4, 0))
        nor = px(m.get('normalTexture'), 'RGB', (.5, .5, 1))
        ao = arm[..., :1] if m.get('occlusionTexture') else 1
        rgb, a = c[..., :3] ** 2.2 * (.35 + .65 * ao), c[..., 3:]
        rgb = rgb * GAIN.get(src, 1)
        if src in SAT:
            u = (rgb @ np.array([.3, .55, .15], F))[..., None]
            rgb = u + (rgb - u) * SAT[src]
        if m.get('alphaMode') == 'MASK':  # 镂空边缘填上叶色
            q, w = rgb * (a > .5), (a > .5).astype(F)
            for r in (1, 2, 4, 8, 16, 32):
                for ax in (0, 1):
                    q, w = sum(np.roll(q, d, ax) for d in (-r, 0, r)), sum(np.roll(w, d, ax) for d in (-r, 0, r))
                rgb = np.where((a <= .5) & (w > 0), q / np.maximum(w, 1e-6), rgb) if r == 32 else rgb
        if src in TINT:  # 浅色布面可以染色，木框不染
            u = rgb @ np.array([.3, .55, .15], F)
            a = np.clip((u - .10) / .12, 0, 1)[..., None]
            rgb = np.where(a > 0, rgb * (1 - a) + a * u[..., None] / u[u > .2].mean() * .82, rgb)
        A[l, y:y + k, x:x + k] = np.concatenate([np.sqrt(rgb.clip(0, 1)), a], 2)
        B[l, y:y + k, x:x + k] = np.stack([nor[..., 0], nor[..., 1], arm[..., 1], arm[..., 2]], 2)
    b = lambda a: (a.clip(0, 1) * 255 + .5).astype('u1')
    for l in range(L):
        r3 = lambda a: np.repeat(a[..., None], 3, 2)
        Image.fromarray(b(np.concatenate([A[l, ..., :3], r3(A[l, ..., 3])], 1))).save(f'{OUT}/x_{l}_a.webp', quality=88, method=5)
        Image.fromarray(b(np.concatenate([np.concatenate([B[l, ..., 0], B[l, ..., 1]], 1), np.concatenate([B[l, ..., 2], B[l, ..., 3]], 1)], 0))).convert('RGB').save(f'{OUT}/x_{l}_b.webp', quality=86, method=5)


class Soup:  # 顶点、逐角法线和 uv、逐面材质
    def __init__(self, P, t, N, uv, K):
        self.P, self.t, self.N, self.uv, self.K = P, t, N, uv, K

    def pick(self, k):
        return Soup(self.P, self.t[k], self.N[k], self.uv[k], self.K[k])

    def thin(self, n):  # 叶子减到底了还嫌多：随机少留几片，剩下的放大补上
        from scipy.sparse import coo_matrix
        from scipy.sparse.csgraph import connected_components
        _, v = np.unique(np.round(self.P / 2e-5), axis=0, return_inverse=True)
        t = v.reshape(-1)[self.t]
        e = np.concatenate([t[:, :2], t[:, 1:]])
        c = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (t.max() + 1,) * 2))[1][t[:, 0]]
        o = np.random.default_rng(1).permutation(c.max() + 1)
        size = np.bincount(c, minlength=c.max() + 1)[o]
        keep = np.zeros(c.max() + 1, bool)
        keep[o[np.cumsum(size) <= n]] = True
        k, s = keep[c], min(2.0, (len(t) / n) ** .5)
        P, C = self.P[self.t], np.zeros((c.max() + 1, 3))
        for a in range(3):
            C[:, a] = np.bincount(c, P[..., a].mean(1)) / np.maximum(np.bincount(c), 1)
        P = (C[c][:, None] + (P - C[c][:, None]) * s)[k].astype(F)
        return Soup(P.reshape(-1, 3), np.arange(k.sum() * 3, dtype=np.int32).reshape(-1, 3), self.N[k], self.uv[k], self.K[k])

    def lod(self, n):
        if len(self.t) <= n:
            return self
        leaf = self.K % 4 == 1
        if leaf.any() and not leaf.all():
            h = int(n * (.35 if n > 900 else .25))  # 花盆占的份额
            a, b = self.pick(~leaf).lod(h), self.pick(leaf).lod(n - h)
            return Soup(np.concatenate([a.P, b.P]), np.concatenate([a.t, b.t + len(a.P)]), np.concatenate([a.N, b.N]), np.concatenate([a.uv, b.uv]), np.concatenate([a.K, b.K]))
        if leaf.all() and len(self.t) > n * 4:
            return self.thin(n * 3).lod(n)
        me = bpy.data.meshes.new('b')
        me.from_pydata(self.P.tolist(), [], self.t.tolist())
        o = bpy.data.objects.new('b', me)
        bpy.context.collection.objects.link(o)
        me.uv_layers.new(name='u').data.foreach_set('uv', self.uv.reshape(-1))
        for k in range(int(self.K.max()) + 1):
            me.materials.append(None)
        me.polygons.foreach_set('material_index', self.K)
        o.modifiers.new('w', 'WELD').merge_threshold = 2e-5
        m = o.modifiers.new('d', 'DECIMATE')
        m.ratio, m.use_collapse_triangulate = n / len(self.t), True
        e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        e.calc_loop_triangles()
        q = len(e.loop_triangles)
        P, t, L, K, uv = np.empty(len(e.vertices) * 3, F), np.empty(q * 3, np.int32), np.empty(q * 3, np.int32), np.empty(q, np.int32), np.empty(len(e.loops) * 2, F)
        e.vertices.foreach_get('co', P)
        for a, k in ((t, 'vertices'), (L, 'loops'), (K, 'material_index')):
            e.loop_triangles.foreach_get(k, a)
        e.uv_layers[0].data.foreach_get('uv', uv)
        P, t, uv = P.reshape(-1, 3), t.reshape(-1, 3), uv.reshape(-1, 2)[L].reshape(-1, 3, 2)
        o.to_mesh_clear()
        bpy.data.objects.remove(o)
        bpy.data.meshes.remove(me)
        # 法线取自原模型上最近的几个角，只认朝向差不多的，硬边才不会糊
        from scipy.spatial import cKDTree
        f = np.cross(P[t[:, 1]] - P[t[:, 0]], P[t[:, 2]] - P[t[:, 0]])
        f /= np.maximum(np.linalg.norm(f, axis=1, keepdims=True), 1e-12)
        sP, sN = self.P[self.t].reshape(-1, 3), self.N.reshape(-1, 3)
        d, i = cKDTree(sP).query(P[t].reshape(-1, 3), 12)
        g = np.repeat(f, 3, 0)
        w = np.maximum((sN[i] * g[:, None]).sum(2), 0) ** 4 / (d + 1e-3)
        N = (sN[i] * w[..., None]).sum(1) + g * 1e-3
        q = Soup(P, t, (N / np.linalg.norm(N, axis=1, keepdims=True)).reshape(-1, 3, 3).astype(F), uv, K)
        return q.thin(n) if leaf.all() and len(t) > n * 1.3 else q


def gather(parts, fit, names):
    A = [[] for _ in range(5)]
    base = 0
    for src, pat, M, *mid in parts:
        got, L = 0, list(Gltf(src).meshes(pat))
        q = np.concatenate([m[0] for m in L]) if L else np.zeros((1, 3), F)
        at = [(q[:, 0].min() + q[:, 0].max()) / 2, q[:, 1].min(), (q[:, 2].min() + q[:, 2].max()) / 2] if mid else [0, 0, 0]
        for P, N, uv, t, m in L:
            P = P - np.array(at, F)
            P = (P @ M[:3, :3].T + M[:3, 3]).astype(F)
            N = N @ np.linalg.inv(M[:3, :3])
            u = uv[t]
            u = u - np.floor(u.mean(1, keepdims=True))
            over = ((u < -.02) | (u > 1.02)).any((1, 2)).mean()
            if over > .02:
                print(f'  注意：{src} 有 {over:.0%} 的面跨过贴图边界', flush=True)
            l, x, y, k, *_ = names[m['name']]
            pad = 1.5 / k
            u = (np.array([x, y], F) + (u.clip(pad, 1 - pad)) * k) / S
            mode = 1 if m.get('alphaMode') == 'MASK' else 2 if src in TINT else 0
            for a, v in zip(A, (P, t + base, N[t], u, np.full(len(t), l * 4 + mode))):
                a.append(v)
            base += len(P)
            got += 1
        if not got:
            raise ValueError(f'{src} 里没有 {pat}')
    P, t, N, uv, K = map(np.concatenate, A)
    lo, hi = P.min(0), P.max(0)
    if fit:
        s = np.array([f / d if f else np.nan for f, d in zip(fit, hi - lo)])
        s = np.where(np.isnan(s), np.nanmean(s), s)
        P = (P - [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]) * s
        N = N / s
    N = N / np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
    return Soup(P.astype(F), t.astype(np.int32), N.astype(F), uv.astype(F), K.astype(np.int32))


def bake(key):
    names, _ = plan()
    kit.reset()
    parts, fit, lods, *ex = ITEMS[key]
    full = gather(parts, fit, names)
    leaf = full.K % 4 == 1
    props.TAB.clear()
    G = [[] for _ in range(5)]
    seg, base, off = [], 0, 0
    for l, n in enumerate(lods):
        s = full.lod(n)
        P, N, U, K = s.P[s.t].reshape(-1, 3), s.N.reshape(-1, 3), s.uv.reshape(-1, 2), np.repeat(s.K, 3)
        M = np.stack([np.full(len(P), 255), K // 4 + 1, K % 4], 1)
        two = K % 4 == 1  # 叶子正反都要看得见
        r = lambda a: a[two].reshape(-1, 3, *a.shape[1:])[:, ::-1].reshape(-1, *a.shape[1:])
        P, N, U, M = np.concatenate([P, r(P)]), np.concatenate([N, r(N)]), np.concatenate([U, r(U)]), np.concatenate([M, r(M)])
        if ex:
            import furn
            q = getattr(furn, ex[0] + '_kit')(l).arrays()
            P, N, U = np.concatenate([P, q[0]]), np.concatenate([N, q[1]]), np.concatenate([U, np.zeros((len(q[0]), 2), F)])
            M = np.concatenate([M, np.stack([q[2], 0 * q[2], 0 * q[2]], 1)])
        I, (p, nn, u, m) = kit.weld(P, N, U.astype(F), M.astype(F))
        ao = np.ones(len(p), F)
        if l < 2:
            ao = kit.occlusion(p, nn, p, I.reshape(-1, 3), 32 if l == 0 else 20, .6, None if key == 's_boulder' else 0.0)
        for a, v in zip(G, (p, nn, u, np.concatenate([m[:, :1], ao[:, None] * 255, m[:, 1:]], 1), I + base)):
            a.append(v)
        seg.append([off, len(I), 0])
        base, off = base + len(p), off + len(I)
    p, nn, u, m, I = map(np.concatenate, G)
    lim = float(np.abs(p).max()) * 1.0001
    if props.TAB:
        for t in props.TAB:
            if t[5] and not t[6]:
                t[6] = 8
    size = kit.write(key, {'tab': props.TAB, 'scale': lim / 32767, 'seg': seg}, {
        'pos': np.concatenate([np.round(p / lim * 32767), np.zeros((len(p), 1))], 1).astype('i2'), 'nor': np.concatenate([np.round(nn * 127), np.zeros((len(p), 1))], 1).astype('i1'),
        'mat': np.round(m).astype('u1'), 'uv': np.round(u * 65535).astype('u2'), 'idx': I.astype('u4' if base > 65535 else 'u2')})
    print(f'{key:10s} 顶点 {base:6d}  三角形 {[s[1] // 3 for s in seg]}  尺寸 {np.round(p.max(0) - p.min(0), 2)}  {size // 1024} KB', flush=True)


NAMES = list(ITEMS) + ['atlas']


def job(key):
    if key == 'atlas':
        P, L = plan()
        atlas(P, L)
        print('图集', L, '层', {n: v[:4] for n, v in P.items()}, flush=True)
    else:
        bake(key)
