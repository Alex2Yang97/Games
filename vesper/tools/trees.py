"""python trees.py [oak|ash|elm|fir|bloom]：把 Poly Haven 的整棵扫描树（CC0，几百万面）变成游戏用的树。

枝干：保留主干和粗枝，减面。树叶：按真实位置聚成几百簇，每簇放一两张卡片；
卡片上的图是从同一棵树上剪下来的 16 簇枝叶，连颜色和法线一起渲染成一张图集。
输出 models/t_<名字>.bin 和 textures/t_<名字>_{c,n}.webp。
"""
import os
import subprocess
import sys

import bpy
import numpy as np
from mathutils import Matrix
from PIL import Image
from scipy.cluster.vq import kmeans2
from scipy.spatial import cKDTree

import kit
from fetch import ROOT

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'textures')
# 素材、部件名、树高（米）、水平方向缩放、叶片放大、簇数 (近, 中)、枝干面数 (近, 中)、每格像素、开花
TREES = {
    'oak': dict(src='jacaranda_tree', part='', h=10.4, wide=.80, leaf=1.0, k=(1500, 420), wood=(9000, 1100), cell=512, thin=.006),
    'ash': dict(src='tree_small_02', part='', h=9.2, wide=1.0, leaf=1.0, k=(1100, 340), wood=(7000, 1000), cell=512),
    'elm': dict(src='island_tree_01', part='', h=8.8, wide=.86, leaf=1.0, k=(1200, 360), wood=(8000, 1100), cell=512),
    'fir': dict(src='fir_sapling_medium', part='_a_', h=12.0, wide=1.0, leaf=1.12, k=(2300, 620), more=3, wood=(5000, 700), cell=512),
    'pine': dict(src='fir_tree_01', part='_a_', h=16.0, wide=1.0, leaf=1.12, k=(2300, 620), more=2, wood=(6000, 900), cell=512),
    'bloom': dict(src='tree_small_02', part='', h=6.6, wide=1.12, leaf=1.0, k=(900, 300), wood=(7000, 1000), cell=512, bloom=True),
}
N = 4


def load(src, part):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'ph', src, 'model.gltf'))
    o = [q for q in bpy.data.objects if q.type == 'MESH' and part in q.name][0]
    me = o.data
    P = np.zeros(len(me.vertices) * 3, 'f4')
    me.vertices.foreach_get('co', P)
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    T, L, M = np.zeros(n * 3, 'i4'), np.zeros(n * 3, 'i4'), np.zeros(n, 'i4')
    me.loop_triangles.foreach_get('vertices', T)
    me.loop_triangles.foreach_get('loops', L)
    me.loop_triangles.foreach_get('material_index', M)
    U = np.zeros(len(me.loops) * 2, 'f4')
    me.uv_layers[0].data.foreach_get('uv', U)
    for m in me.materials:  # 接上叶片的透明图
        f = os.path.join(ROOT, 'ph', src, f'alpha_{m.name}.png')
        if os.path.exists(f):
            i = m.node_tree.nodes.new('ShaderNodeTexImage')
            i.image = bpy.data.images.load(f)
            i.image.colorspace_settings.name = 'Non-Color'
            m.node_tree.links.new(i.outputs[0], next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Alpha'])
    mesh.uv = me.uv_layers[0].name  # 法线贴图按名字找 uv
    leaf = np.array([any(k in m.name for k in ('leaves', 'twig')) for m in me.materials])
    return P.reshape(-1, 3), T.reshape(-1, 3), U.reshape(-1, 2)[L].reshape(-1, 3, 2), M, leaf, list(me.materials)


def islands(P, T):  # 每个三角形属于哪一块
    _, inv = np.unique(np.round(P, 5), axis=0, return_inverse=True)
    t = inv.ravel()[T]
    L = np.arange(t.max() + 1)
    while True:
        q = L.copy()
        np.minimum.at(q, t.ravel(), np.repeat(L[t].min(1), 3))
        q = q[q]
        if (q == L).all():
            return np.unique(L[t[:, 0]], return_inverse=True)[1].ravel()
        L = q


def area(P, T):
    c = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    return np.linalg.norm(c, axis=1) / 2


def mesh(P, T, mats=(), M=None, U=None):
    u, inv = np.unique(T, return_inverse=True)
    me = bpy.data.meshes.new('m')
    me.vertices.add(len(u))
    me.vertices.foreach_set('co', P[u].astype('f4').ravel())
    me.loops.add(len(T) * 3)
    me.loops.foreach_set('vertex_index', inv.ravel().astype('i4'))
    me.polygons.add(len(T))
    me.polygons.foreach_set('loop_start', np.arange(len(T)) * 3)
    for m in mats:
        me.materials.append(m)
    if M is not None:
        me.polygons.foreach_set('material_index', M)
    if U is not None:
        me.uv_layers.new(name=mesh.uv).data.foreach_set('uv', U.astype('f4').ravel())
    me.update()
    me.validate()
    o = bpy.data.objects.new('m', me)
    bpy.context.scene.collection.objects.link(o)
    return o


def reduce(P, T, n):  # 焊好顶点、去掉正反两层里重复的面再减面，返回 (顶点, 法线, 面)
    u, inv = np.unique(np.round(P[T].reshape(-1, 3), 4), axis=0, return_inverse=True)
    t = inv.ravel().reshape(-1, 3)
    t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
    t = t[np.unique(np.sort(t, 1), axis=0, return_index=True)[1]]
    o = mesh(u.astype('f4'), t)
    for f in o.data.polygons:
        f.use_smooth = True
    if len(t) > n:
        d = o.modifiers.new('d', 'DECIMATE')
        d.ratio = n / len(t)
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    e.calc_loop_triangles()
    V, Q, I = np.zeros(len(e.vertices) * 3, 'f4'), np.zeros(len(e.vertices) * 3, 'f4'), np.zeros(len(e.loop_triangles) * 3, 'i4')
    e.vertices.foreach_get('co', V)
    e.vertices.foreach_get('normal', Q)
    e.loop_triangles.foreach_get('vertices', I)
    V, Q, I = V.reshape(-1, 3).copy(), Q.reshape(-1, 3).copy(), I.reshape(-1, 3).copy()
    bpy.data.objects.remove(o)
    return V, Q, I


def frame(X, w):  # 一簇叶子的主方向：沿枝条、横向、最薄的方向
    c = (X * w[:, None]).sum(0) / w.sum()
    e, v = np.linalg.eigh(((X - c) * w[:, None]).T @ (X - c))
    return c, v[:, ::-1].T


def emit(kind, m):  # 把素材材质换成只出本色或只出法线的材质
    q = m.copy()
    t = q.node_tree
    b = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED')
    out = next(n for n in t.nodes if n.type == 'OUTPUT_MATERIAL')
    al = b.inputs['Alpha'].links[0].from_socket if b.inputs['Alpha'].links else None
    if kind == 'c':
        im = [n for n in t.nodes if n.type == 'TEX_IMAGE' and '_diff' in n.image.name]
        if im:  # 有的素材在颜色上乘了顶点色，全是黑的
            t.links.new(im[0].outputs[0], b.inputs['Base Color'])
        b.inputs['Specular IOR Level'].default_value = 0
        return q
    e, g, tr = t.nodes.new('ShaderNodeEmission'), t.nodes.new('ShaderNodeNewGeometry'), t.nodes.new('ShaderNodeVectorMath')
    # 相机从 -Y 往 +Y 看：图的右 = X，图的上 = Z，朝向镜头 = -Y
    s, c = t.nodes.new('ShaderNodeSeparateXYZ'), t.nodes.new('ShaderNodeCombineXYZ')
    tr.operation, tr.inputs[1].default_value, tr.inputs[2].default_value = 'MULTIPLY_ADD', (.5, -.5, .5), (.5, .5, .5)
    t.links.new(g.outputs['Normal'], tr.inputs[0])
    t.links.new(tr.outputs[0], s.inputs[0])
    for a, i in ((0, 0), (2, 1), (1, 2)):
        t.links.new(s.outputs[a], c.inputs[i])
    t.links.new(c.outputs[0], e.inputs[0])
    if al:
        x, z = t.nodes.new('ShaderNodeMixShader'), t.nodes.new('ShaderNodeBsdfTransparent')
        t.links.new(al, x.inputs[0])
        t.links.new(z.outputs[0], x.inputs[1])
        t.links.new(e.outputs[0], x.inputs[2])
        t.links.new(x.outputs[0], out.inputs[0])
    else:
        t.links.new(e.outputs[0], out.inputs[0])
    return q


def shoot(size, raw):
    s = bpy.context.scene
    if not s.camera:
        w = s.world = bpy.data.worlds.new('w')
        w.use_nodes = True
        w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
        c = bpy.data.cameras.new('c')
        c.type, c.ortho_scale, c.clip_end = 'ORTHO', N, 100
        s.camera = bpy.data.objects.new('c', c)
        s.collection.objects.link(s.camera)
        s.camera.location, s.camera.rotation_euler = (N / 2, -20, N / 2), (np.pi / 2, 0, 0)
    s.render.engine, s.cycles.device, s.cycles.samples, s.cycles.use_denoising = 'CYCLES', 'CPU', 12 if raw else 40, False
    s.cycles.transparent_max_bounces = 24
    s.render.film_transparent, s.render.resolution_x, s.render.resolution_y, s.render.threads_mode, s.render.threads = True, size, size, 'FIXED', 5
    s.view_settings.view_transform = 'Raw' if raw else 'Standard'
    f = s.render.filepath = os.path.join(bpy.app.tempdir, 'r.png')
    bpy.ops.render.render(write_still=True)
    a = np.asarray(Image.open(f).convert('RGBA'), 'f4') / 255
    return a[..., :3], a[..., 3:]


def bleed(c, k):  # 透明处填上附近的颜色，缩小时边缘不发黑
    q, wt = c * (k > .5), (k > .5).astype('f4')
    fill, got = q.copy(), wt.copy()
    for r in (1, 2, 4, 8, 16, 32):
        for ax in (0, 1):
            q, wt = sum(np.roll(q, d, ax) for d in (-r, 0, r)), sum(np.roll(wt, d, ax) for d in (-r, 0, r))
        m = (got == 0) & (wt > 0)
        fill, got = np.where(m, q / np.maximum(wt, 1e-6), fill), np.where(m, 1, got)
    return np.where(k > .5, c, fill)


def petals(r, X, s, size):  # 一簇樱花：沿枝条撒花朵，每朵五瓣
    V, F, C = [], [], []
    for p in X:
        a0, m = r.uniform(0, 6.3), np.linalg.qr(r.normal(size=(3, 3)))[0] * size * r.uniform(.8, 1.2)
        for k in range(5):
            a, b = a0 + k * 1.2566, len(V)
            q = np.array([(0, 0, 0), (.55, .36, .10), (1, .20, .28), (.90, 0, .22), (1, -.20, .28), (.55, -.36, .10)])
            q = np.stack([q[:, 0] * np.cos(a) - q[:, 1] * np.sin(a), q[:, 0] * np.sin(a) + q[:, 1] * np.cos(a), q[:, 2]], 1)
            V += list(p + q @ m)
            F += [(b, b + 1, b + 5), (b + 1, b + 2, b + 3), (b + 1, b + 3, b + 5), (b + 5, b + 3, b + 4)]
            C += [1] + [.12, 0, .05, 0, .12]
    return np.array(V, 'f4'), np.array(F), np.array(C, 'f4')


def build(name):
    c = TREES[name]
    r = np.random.default_rng(3)
    P, T, U, M, leaf, mats = load(c['src'], c['part'])
    for m in mats:  # 贴图路径在清场前就要打包好
        m.use_fake_user = True
    P -= [np.median(P[P[:, 2] < P[:, 2].min() + .02 * np.ptp(P[:, 2])][:, 0]), np.median(P[P[:, 2] < P[:, 2].min() + .02 * np.ptp(P[:, 2])][:, 1]), 0]
    s = c['h'] / P[:, 2].max()
    P = P * np.array([s * c['wide'], s * c['wide'], s], 'f4')
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    A = leaf[M]
    for q in range(1, c.get('more', 1)):  # 针叶树太稀：把同一批枝叶绕树干转个角度、错开高度再放一份
        t = leaf[M[:len(A)]].nonzero()[0]
        u, inv = np.unique(T[t], return_inverse=True)
        a, k = q * 2.39996, 1 - .035 * q
        X = P[u] @ np.array([(np.cos(a), np.sin(a), 0), (-np.sin(a), np.cos(a), 0), (0, 0, 1)], 'f4') * np.array([1.04, 1.04, k], 'f4')
        P, T, U, M = np.r_[P, X.astype('f4')], np.r_[T, inv.reshape(-1, 3) + len(P)], np.r_[U, U[t]], np.r_[M, M[t]]
    A, isl = leaf[M], islands(P, T)
    ar = area(P, T)
    cen = P[T].mean(1)
    # 枝干：按每块的长度和粗细排队，细枝交给卡片
    W = np.flatnonzero(~A)
    fine = np.zeros(0, int)
    if c.get('thin'):  # 粗枝细枝连成一块的：细枝的三角形边很短，先摘出去
        e = np.min([np.linalg.norm(P[T[W][:, i]] - P[T[W][:, i - 1]], axis=1) for i in range(3)], 0)
        fine, W = W[e < c['thin']], W[e >= c['thin']]
        isl[W] = islands(P, T[W])
        print('细枝', len(fine), '粗枝', len(W), flush=True)
    k = np.unique(isl[W], return_inverse=True)[1].ravel()
    lo, hi = np.full((k.max() + 1, 3), 1e9), np.full((k.max() + 1, 3), -1e9)
    np.minimum.at(lo, k, P[T[W]].min(1))
    np.maximum.at(hi, k, P[T[W]].max(1))
    ln, sa = np.linalg.norm(hi - lo, axis=1), np.bincount(k, ar[W])
    rank = np.argsort(-sa * ln)
    print(name, '枝干块', len(rank), '叶三角', int(A.sum()), '尺寸', np.round(np.ptp(P, 0), 1), flush=True)
    wood = []
    for lod, n in enumerate(c['wood']):
        big = rank[:(260 if len(rank) > 400 else 200) if lod == 0 else 46]
        big = big[ln[big] > c['h'] * (.045 if lod == 0 else .1)]
        trunk = rank[0]
        a, b = W[k == trunk], W[np.isin(k, big) & (k != trunk)]
        x = [reduce(P, T[a], int(n * (.42 if len(b) else 1)))]
        if len(b):
            x.append(reduce(P, T[b], int(n * .58)))
        wood.append(x)
        if lod == 0:
            thin = np.concatenate([W[~np.isin(k, big)], fine])
    # 树叶：按整片叶子分簇，叶片不会被剪断
    F = np.flatnonzero(A)
    li = np.unique(isl[F], return_inverse=True)[1].ravel()
    lw = np.bincount(li, ar[F])
    lc = np.stack([np.bincount(li, cen[F][:, i] * ar[F]) for i in range(3)], 1) / np.maximum(lw, 1e-12)[:, None]
    if len(lc) < 4000:  # 针叶树的小枝是一整块，按面分
        li, lw, lc = np.arange(len(F)), ar[F], cen[F]
    lib = []
    for kk in c['k']:
        sub = r.choice(len(lc), min(len(lc), 60000), False)
        cc, _ = kmeans2(lc[sub], lc[r.choice(sub, kk, False)], iter=12, minit='matrix')
        lab = cKDTree(cc).query(lc)[1]
        fr = []
        for i in range(kk):
            q = np.flatnonzero(lab == i)
            if len(q) < 4:
                continue
            m, ax = frame(lc[q], lw[q])
            d = (lc[q] - m) @ ax.T
            fr.append((m, ax, np.percentile(np.abs(d), 92, 0) + 1e-3, lw[q].sum(), i))
        lib.append((fr, lab))
    fr, lab = lib[0]
    # 树冠的疏密：在体素里累加叶面积，每簇往四面八方看能不能见到天
    g0, g1 = lc.min(0) - .01, lc.max(0) + .01
    G = 28
    vx = np.minimum(((lc - g0) / (g1 - g0) * G).astype(int), G - 1)
    D = np.zeros((G, G, G))
    np.add.at(D, tuple(vx.T), lw)
    D /= np.prod((g1 - g0) / G)  # 每立方米的叶面积
    di = np.arange(40) + .5
    ph, el = di * 2.39996, np.arcsin(1 - di / 40 * 1.35)
    dirs = np.stack([np.cos(ph) * np.cos(el), np.sin(ph) * np.cos(el), np.sin(el)], 1)

    def sky(X):
        o, open_ = np.zeros(len(X)), np.zeros((len(X), 3))
        for d in dirs:
            t = np.zeros(len(X))
            for j in range(1, 13):
                q = X + d * j * .32
                v = ((q - g0) / (g1 - g0) * G).astype(int)
                ok = ((v >= 0) & (v < G)).all(1)
                t[ok] += D[tuple(v[ok].T)] * .32
            a = np.exp(-t * .5)
            o += a
            open_ += a[:, None] * d
        return o / len(dirs), open_ / np.maximum(np.linalg.norm(open_, axis=1), 1e-6)[:, None]
    # 图集：挑 16 簇叶子多、又各不相同的
    den = np.array([f[3] for f in fr])
    ok = np.flatnonzero(den > np.percentile(den, 55))
    pick = [int(ok[r.integers(len(ok))])]
    X = np.array([f[0] for f in fr])
    sz = np.array([f[2] for f in fr])
    while len(pick) < N * N:
        d = np.min([np.linalg.norm((X[ok] - X[p]) / 2, axis=1) + np.linalg.norm(sz[ok] / sz[p] - 1, axis=1) for p in pick], 0)
        pick.append(int(ok[d.argmax()]))
    tw = cKDTree(cen[thin]) if len(thin) else None
    half, objs = [], []
    for i, p in enumerate(pick):
        m, ax, e, _, cid = fr[p]
        if np.linalg.det(ax) < 0:
            ax = ax * [[1], [1], [-1]]
        # 上 = 枝条方向（离树心越远越靠上）
        if (m - [0, 0, c['h'] * .45]) @ ax[0] < 0:
            ax = ax * [[-1], [-1], [1]]
        q = F[lab[li] == cid]
        d = np.abs((P[T[q]] - m) @ ax.T).reshape(-1, 3)
        h = max(np.percentile(d[:, 0], 98), np.percentile(d[:, 1], 98)) * 1.06
        half.append(h)
        if tw:
            q = np.concatenate([q, thin[tw.query_ball_point(m, h)]])
        L = (P[T[q]].reshape(-1, 3) - m) @ ax.T / h / 2 * .94
        L = np.stack([L[:, 1], -L[:, 2], L[:, 0]], 1) + [i % N + .5, 0, i // N + .5]
        keep = (np.abs(L[:, [0, 2]] - [i % N + .5, i // N + .5]) < .485).all(1).reshape(-1, 3).all(1)
        L, q = L.reshape(-1, 3, 3)[keep].reshape(-1, 3), q[keep]
        I = np.arange(len(L)).reshape(-1, 3)
        if c.get('bloom'):  # 叶子换成花
            le = A[q]
            n = min(int(le.sum() / 14), 330)
            B = L.reshape(-1, 3, 3)[le].mean(1)[r.choice(int(le.sum()), n, False)]
            V, Q, C = petals(r, B, r, .030)
            pk = bpy.data.materials.get('petal')
            if not pk:
                pk = bpy.data.materials.new('petal')
                pk.use_nodes = True
                t = pk.node_tree
                b, a, x = t.nodes['Principled BSDF'], t.nodes.new('ShaderNodeVertexColor'), t.nodes.new('ShaderNodeMix')
                a.layer_name, x.data_type = 'c', 'RGBA'
                x.inputs[6].default_value, x.inputs[7].default_value = (.92, .66, .74, 1), (.62, .16, .30, 1)
                t.links.new(a.outputs[0], x.inputs[0])
                t.links.new(x.outputs[2], b.inputs['Base Color'])
            o = mesh(V, Q, [pk])
            # np.unique 不改变顺序：每个顶点都用到了
            o.data.color_attributes.new('c', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.repeat(C[:, None], 4, 1).ravel())
            objs.append(o)
            I, q, uv = I[~le], q[~le], U[q[~le]]
            if not len(I):
                continue
            objs.append(mesh(L, I, mats, M[q], uv))
        else:
            objs.append(mesh(L, I, mats, M[q], U[q]))
    half = np.array(half)
    img = {}
    base = {m.name: m for m in mats + [m for m in bpy.data.materials if m.name == 'petal']}
    for kind in 'cn':
        v = {n: emit(kind, m) for n, m in base.items()}
        for o in objs:
            for sl in o.material_slots:
                sl.material = v[sl.material.name.rsplit('.', 1)[0] if sl.material.name not in v else sl.material.name]
        img[kind] = shoot(N * c['cell'], kind == 'n')
        for o in objs:
            for sl in o.material_slots:
                sl.material = next(base[n] for n, m in v.items() if m == sl.material)
    a = img['c'][1]
    al = img['c'][0] ** 2.2
    mean = al[a[..., 0] > .5].mean(0)
    al = bleed(al, a)
    nn = bleed(img['n'][0], img['n'][1])
    Image.fromarray((np.concatenate([al.clip(0, 1) ** (1 / 2.2), a], 2)[::-1] * 255 + .5).astype('u1'), 'RGBA').save(f'{OUT}/t_{name}_c.webp', quality=90, alpha_quality=95, exact=True, method=5)
    Image.fromarray((nn[::-1] * 255 + .5).astype('u1'), 'RGB').save(f'{OUT}/t_{name}_n.webp', quality=88, method=5)
    # 卡片：每簇一张顺着最扁的面，近处再加一张绕枝条转开的
    out, meta = {}, dict(h=c['h'], mean=[round(float(v), 4) for v in mean], cov=round(float((a > .5).mean()), 3))
    rat = sz[pick][:, 1] / sz[pick][:, 0]
    box = []  # 卡片裁到真有枝叶的范围：空白处也要花显卡时间
    for j in range(N * N):
        g = c['cell']
        q = a[::-1][j // N * g:(j // N + 1) * g, j % N * g:(j % N + 1) * g, 0] > .3
        y, x = (np.flatnonzero(q.sum(1 - k) > 2) for k in (0, 1))
        box.append([np.clip(((e + d) / g - .5) / .485, -1, 1) for e, d in ((x[0], -9), (x[-1], 9), (y[0], -9), (y[-1], 9))])
    for lod, (fr, _) in enumerate(lib):
        X, S = np.array([f[0] for f in fr]), np.array([f[2] for f in fr])
        ao, op = sky(X)
        ctr = np.average(X, 0, [f[3] for f in fr])
        V, Q, UV, C, I = [], [], [], [], []
        for i, (m, ax, e, w, _) in enumerate(fr):
            up = ax[0] * (1 if (m - [0, 0, c['h'] * .45]) @ ax[0] >= 0 else -1)
            for z in range(2 if lod == 0 and not c.get('more') else 1):
                j = int(np.argsort(np.abs(rat - S[i][1] / S[i][0]) + r.uniform(0, .5, len(rat)))[0])
                h = np.clip(max(e[0], e[1] * .9) * 1.28 / half[j], .7, 1.5 if lod == 0 else 2.6) * half[j] * c['leaf']
                sd = ax[1] * (1 if r.random() < .5 else -1)
                if z:
                    th = r.uniform(1.0, 2.1)
                    sd = sd * np.cos(th) + np.cross(up, sd) * np.sin(th)
                nr = np.cross(sd, up)
                b = len(V)
                o = .72 * op[i] + .5 * (m - ctr) / np.linalg.norm(m - ctr) + [0, 0, .12]
                x0, x1, y0, y1 = box[j]
                for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1)):
                    p = m + (sd * x + up * y) * h - nr * (.12 * h if z == 0 else -.12 * h) * (y == y1)
                    V.append(p)
                    d = o + .35 * (p - m) / h
                    Q.append(d / np.linalg.norm(d))
                    UV.append(((j % N + .5 + x * .485) / N, (j // N + .5 + y * .485) / N))
                    C.append(ao[i])
                I += [(b, b + 1, b + 2), (b, b + 2, b + 3)]
        V, Q, UV, C = np.array(V, 'f4'), np.array(Q, 'f4'), np.array(UV, 'f4'), np.array(C, 'f4')
        zup = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)
        lohi = np.percentile(C, [2, 98])
        C = ((C - lohi[0]) / (lohi[1] - lohi[0])).clip(0, 1)
        out |= {f'lp{lod}': zup(V).astype('f4'), f'ln{lod}': (np.c_[zup(Q), np.zeros(len(Q))] * 127).astype('i1'), f'lu{lod}': (UV.clip(0, 1) * 65535).astype('u2'), f'lc{lod}': (np.c_[C, C, C, C] * 255).astype('u1'), f'li{lod}': np.array(I, 'u2').ravel()}
        wv, wq, wi, b = [], [], [], 0
        for v, q, i in wood[lod]:
            wv.append(v)
            wq.append(q)
            wi.append(i + b)
            b += len(v)
        wv, wq, wi = np.concatenate(wv), np.concatenate(wq), np.concatenate(wi)
        a, _ = sky(wv)
        a = ((a - lohi[0]) / (lohi[1] - lohi[0])).clip(0, 1)
        assert len(V) < 65536 and len(wv) < 65536
        out |= {f'wp{lod}': zup(wv).astype('f4'), f'wn{lod}': (np.c_[zup(wq), np.zeros(len(wq))] * 127).astype('i1'), f'wc{lod}': (np.c_[a, a, a, a] * 255).astype('u1'), f'wi{lod}': wi.astype('u2').ravel()}
        meta[f'tri{lod}'] = [len(I), len(wi)]
        if lod == 0:
            meta['r'] = round(float(np.percentile(np.hypot(V[:, 0], V[:, 1]), 99.5)), 2)
    print(name, meta, kit.write('t_' + name, meta, out) // 1024, 'KB', flush=True)


if __name__ == '__main__':
    a = sys.argv[1:]
    if len(a) == 1:
        build(a[0])
    else:
        p = [subprocess.Popen([sys.executable, __file__, k]) for k in a or TREES]
        sys.exit(any([q.wait() for q in p]))
