"""python leaf.py [oak|palm|meadow]：把真实枝条渲染成树冠用的枝叶贴图 public/textures/leaf_*.webp。

枝条来自 Poly Haven 的扫描（CC0），棕榈叶是这里现做的几何体。
只打均匀天光，所以图里只有本色和叶片之间的遮蔽，方向光留给游戏里算。
"""
import os
import re
import subprocess
import sys

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector
from PIL import Image

from fetch import ROOT

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'textures')


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    w = s.world = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
    return s


def scan(name):  # 扫描模型，藏起来只当模子
    old = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'ph', name, 'model.gltf'))
    o = [q for q in bpy.data.objects if q not in old and q.type == 'MESH']
    for q in o:
        q.matrix_world = Matrix()
        q.hide_render = True
        for m in q.data.materials:
            for n in m.node_tree.nodes:
                if n.type == 'BSDF_PRINCIPLED':
                    n.inputs['Specular IOR Level'].default_value = 0
    return o


def put(o, m):
    q = bpy.data.objects.new('i', o if isinstance(o, bpy.types.Mesh) else o.data)
    q.matrix_world = m
    bpy.context.scene.collection.objects.link(q)
    return q


def parts(o):  # 一个模型里放了好几根枝条：按连通块的 x 位置拆开
    me = o.data
    P = np.zeros(len(me.vertices) * 3, 'f4')
    me.vertices.foreach_get('co', P)
    P = P.reshape(-1, 3)
    h = np.histogram(P[:, 0], 400)
    gap, cut, a = h[0] == 0, [], None
    for i, g in enumerate(gap):
        if g and a is None:
            a = i
        if not g and a is not None:
            if i - a > 6:
                cut.append((h[1][a] + h[1][i]) / 2)
            a = None
    out = []
    for lo, hi in zip([-9] + cut, cut + [9]):
        c = me.copy()
        import bmesh
        b = bmesh.new()
        b.from_mesh(c)
        bmesh.ops.delete(b, geom=[v for v in b.verts if not lo < v.co.x < hi], context='VERTS')
        q = np.array([v.co for v in b.verts])
        r = q[q[:, 2] < np.percentile(q[:, 2], 1)].mean(0)
        b.transform(Matrix.Scale(1 / (q[:, 2].max() - r[2]), 4) @ Matrix.Translation(Vector(-r)))
        b.to_mesh(c)
        b.free()
        out.append(c)
    return out


def mat(name, rgb, rgb2=None, trans=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    b = t.nodes['Principled BSDF']
    b.inputs['Specular IOR Level'].default_value = 0
    b.inputs['Base Color'].default_value = (*rgb, 1)
    if rgb2:  # 顶点色当混合系数
        a, x = t.nodes.new('ShaderNodeVertexColor'), t.nodes.new('ShaderNodeMix')
        a.layer_name, x.data_type = 'c', 'RGBA'
        x.inputs[6].default_value, x.inputs[7].default_value = (*rgb, 1), (*rgb2, 1)
        t.links.new(a.outputs[0], x.inputs[0])
        t.links.new(x.outputs[2], b.inputs['Base Color'])
    return m


def mesh(V, F, m, c=None):
    me = bpy.data.meshes.new('m')
    me.from_pydata([tuple(map(float, v)) for v in V], [], F)
    me.materials.append(m)
    if c is not None:
        a = me.color_attributes.new('c', 'FLOAT_COLOR', 'POINT')
        a.data.foreach_set('color', np.repeat(np.asarray(c, 'f4')[:, None], 4, 1).ravel())
    me.shade_smooth()
    return me


def stem(P, R, m):  # 沿折线的细枝
    V, F, n = [], [], 7
    P = [Vector(p) for p in P]
    for i, p in enumerate(P):
        d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        s = d.orthogonal().normalized()
        u = d.cross(s)
        V += [p + (s * np.cos(a) + u * np.sin(a)) * R[i] for a in np.arange(n) / n * 6.2832]
    for i in range(len(P) - 1):
        F += [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for j in range(n)]
    return put(mesh(V, F, m), Matrix())


def shoot(name, w, h, box, tint=(1, 1, 1), sat=1, gain=1, samples=96):
    """box = (x0, x1, z0, z1)；画完把透明处填上附近的叶色，缩小时边缘不发黑"""
    s = bpy.context.scene
    c = bpy.data.cameras.new('c')
    c.type, c.sensor_fit, c.ortho_scale = 'ORTHO', 'HORIZONTAL', box[1] - box[0]
    o = bpy.data.objects.new('c', c)
    s.collection.objects.link(o)
    o.location, o.rotation_euler = ((box[0] + box[1]) / 2, -20, (box[2] + box[3]) / 2), (np.pi / 2, 0, 0)
    s.camera = o
    s.render.engine, s.cycles.samples, s.cycles.device, s.cycles.use_denoising = 'CYCLES', samples, 'CPU', False
    s.render.film_transparent, s.render.resolution_x, s.render.resolution_y = True, w, h
    s.render.pixel_aspect_y = ((box[3] - box[2]) / h) / ((box[1] - box[0]) / w)
    s.view_settings.view_transform = 'Standard'
    f = os.path.join(bpy.app.tempdir, name + '.png')
    s.render.filepath = f
    bpy.ops.render.render(write_still=True)
    a = np.asarray(Image.open(f).convert('RGBA'), 'f4') / 255
    c, k = a[..., :3] ** 2.2, a[..., 3:]
    g = c @ np.array([.3, .55, .15], 'f4')
    c = (g[..., None] * (1 - sat) + c * sat) * np.array(tint) * gain
    q, wt = c * (k > .5), (k > .5).astype('f4')
    fill, got = q.copy(), wt.copy()
    for r in (1, 2, 4, 8, 16, 32, 64, 128):  # 由近及远往外扩色
        for ax in (0, 1):
            q, wt = sum(np.roll(q, d, ax) for d in (-r, 0, r)), sum(np.roll(wt, d, ax) for d in (-r, 0, r))
        m = (got == 0) & (wt > 0)
        fill, got = np.where(m, q / np.maximum(wt, 1e-6), fill), np.where(m, 1, got)
    c = np.where(k > .5, c, fill)
    out = np.concatenate([c.clip(0, 1) ** (1 / 2.2), k], 2)[::-1]  # 第一行是 v=0
    Image.fromarray((out * 255 + .5).astype('u1'), 'RGBA').save(f'{OUT}/leaf_{name}.webp', quality=88, alpha_quality=95, exact=True, method=5)
    print(name, '覆盖', round(float((k > .5).mean()), 2), '平均色', np.round(c[k[..., 0] > .5].mean(0), 3), flush=True)


def at(p, rot, s):
    return Matrix.Translation(Vector(p)) @ Euler(rot, 'YXZ').to_matrix().to_4x4() @ Matrix.Diagonal((*([s] * 3 if np.isscalar(s) else s), 1))


def oak():
    reset()
    r, T = np.random.default_rng(4), parts(scan('shrub_04')[0])
    bark = mat('b', (.12, .075, .045))
    bend = lambda t: .02 * np.sin(t * 5)
    stem([(bend(t), 0, t) for t in np.linspace(0, .80, 9)], np.linspace(.010, .003, 9), bark)
    for i in range(20):
        t, k = .05 + i * .038, 1 if i % 2 else -1
        a, L = k * r.uniform(.80, 1.35), r.uniform(.42, .54) * (1 - .35 * t)
        put(T[r.integers(len(T))], at((bend(t), .05 * r.normal(), t), (a, r.uniform(-.4, .4), 0), L) @ Matrix.Rotation(r.uniform(0, 6.28), 4, 'Z'))
    for a, s in ((0, .27), (.55, .30), (-.6, .30)):
        put(T[r.integers(len(T))], at((bend(.7), 0, .70), (a, 0, 0), s) @ Matrix.Rotation(r.uniform(0, 6.28), 4, 'Z'))
    shoot('oak', 512, 512, (-.52, .52, -.02, 1.02), (.80, 1.16, .55), .95, 1.12)


def palm():
    reset()
    r = np.random.default_rng(2)
    g, y = mat('g', (.055, .115, .020), (.21, .25, .055)), mat('y', (.30, .27, .10))
    stem([(t, 0, .035 * np.sin(t * 2.6)) for t in np.linspace(0, .86, 14)], np.linspace(.011, .002, 14), y)
    n = 74
    for i in range(n):  # 羽片：对折的窄条，尖端下垂
        t = .06 + .80 * (i / (n - 1)) ** .95
        L = .50 * np.sin(np.pi * min(1, t * .88 + .17)) ** .75 * r.uniform(.90, 1.04)
        for k in (1, -1):
            a = np.radians(64 - 46 * t + r.uniform(-5, 5))
            d, hue = Vector((np.cos(a), 0, k * np.sin(a))), r.uniform(0, .45) + .25 * (r.random() < .1)
            V, F, C, m, w = [], [], [], 9, .0088 * (1.1 - .4 * t)
            for j in range(m):
                q = j / (m - 1)
                c = Vector((t, 0, .035 * np.sin(t * 2.6))) + d * (L * q) + Vector((.05 * q * q * L, .10 * q * q, 0))
                s = Vector((-d.z, 0, d.x)) * w * (np.sin(np.pi * min(1, q * .75 + .22)) ** .8)
                V += [c + s + Vector((0, .006, 0)), c, c - s + Vector((0, .006, 0))]
                C += [hue + .3 * q ** 4, hue + .45, hue + .3 * q ** 4]
                if j:
                    b = j * 3
                    F += [(b - 3, b - 2, b + 1, b), (b - 2, b - 1, b + 2, b + 1)]
            put(mesh(V, F, g, C), Matrix())
    shoot('palm', 1024, 512, (0, 1, -.5, .5), gain=1.15)


# 草和野花：每格 0.6 米宽，(高度, [(素材, 部件, 几株, 缩放)])。高度和 terrain.js 里的一致
MEADOW = [(.30, [('grass_medium_01', 'large|mid', 13, 1.35)]), (.30, [('grass_medium_01', 'mid|small', 20, 1.45)]), (.46, [('grass_medium_01', 'tall', 16, 1.3), ('grass_medium_01', 'mid', 8, 1.2)]), (.14, [('grass_bermuda_01', 'medium|small|flat', 120, 1.15), ('grass_medium_01', 'tiny', 40, .9)]),
          (.46, [('grass_medium_02', '_[bcde]$', 9, 1.05)]), (.24, [('dandelion_01', '_[abc]_', 5, 1.15), ('grass_medium_01', 'small', 12, 1.1)]), (.24, [('celandine_01', '', 7, 1.1), ('grass_medium_01', 'small', 7, 1.2)]), (.46, [('periwinkle_plant', '_0[1-4]', 6, 1.0), ('shrub_03', '', 4, 1.0), ('grass_medium_01', 'mid', 10, 1.4)])]


def meadow():
    reset()
    r, lib = np.random.default_rng(5), {}
    for q in sorted({k for _, l in MEADOW for k, *_ in l}):
        lib[q] = scan(q)
        for m in {m for o in lib[q] for m in o.data.materials}:  # 有的素材在颜色上乘了顶点色，穗子会全黑
            im = [n for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and '_diff' in n.image.name]
            m.node_tree.links.new(im[0].outputs[0], next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color'])
        f = os.path.join(ROOT, 'ph', q, f'alpha_{q}.png')
        for m in {m for o in lib[q] for m in o.data.materials} if os.path.exists(f) else ():
            t = m.node_tree
            i = t.nodes.new('ShaderNodeTexImage')
            i.image = bpy.data.images.load(f)
            i.image.colorspace_settings.name = 'Non-Color'
            t.links.new(i.outputs[0], next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Alpha'])
    for i, (h, l) in enumerate(MEADOW):
        n = sum(k for _, _, k, _ in l)
        xs = iter(r.permutation((np.arange(n) + .5) / n * 2 - 1))
        for q, part, k, s in l:
            o = [x for x in lib[q] if re.search(part, x.name)]
            for _ in range(k):
                x = next(xs) * .19 + r.normal(0, .012)
                m = Matrix.Translation(Vector((x, r.uniform(-.12, .12), -.004))) @ Matrix.Rotation(r.uniform(0, 6.283), 4, 'Z') @ Matrix.Scale(s * r.uniform(.75, 1.08) * (1 - .35 * (abs(x) / .2) ** 3), 4)
                put(o[r.integers(len(o))], Matrix.Translation(Vector((i % 4 + .5, 0, i // 4))) @ Matrix.Diagonal((1 / .6, 1, 1 / h, 1)) @ m)
    shoot('meadow', 2048, 1024, (0, 4, 0, 2), samples=48)


ALL = {'oak': oak, 'palm': palm, 'meadow': meadow}
if __name__ == '__main__':
    a = sys.argv[1:]
    if len(a) == 1 and a[0] in ALL:
        ALL[a[0]]()
    else:
        p = [subprocess.Popen([sys.executable, __file__, k]) for k in a or ALL]
        sys.exit(any([q.wait() for q in p]))
