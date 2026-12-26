"""python leaf.py [oak|fir|palm|bloom|grass]：把真实枝条渲染成树冠用的枝叶贴图 public/textures/leaf_*.webp。

枝条来自 Poly Haven 的扫描（CC0），棕榈叶和樱花是这里现做的几何体。
只打均匀天光，所以图里只有本色和叶片之间的遮蔽，方向光留给游戏里算。
"""
import os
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


def fir():
    reset()
    o = sorted(scan('fir_sapling'), key=lambda q: -q.dimensions[2])
    for q, a, s, y in ((o[0], 0, 1, 0), (o[0], 1.7, .97, .3), (o[1], .8, 1.32, .6), (o[1], 2.6, 1.25, .9)):
        put(q, Matrix.Translation((0, y, -.02)) @ Matrix.Scale(s, 4) @ Matrix.Rotation(a, 4, 'Z'))
    shoot('fir', 512, 512, (-.44, .44, 0, 1.31), (.95, 1.08, .92), 1.05, 1.25)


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


def bloom():
    reset()
    r = np.random.default_rng(7)
    b, pk, st, lf = mat('b', (.10, .055, .045)), mat('p', (.93, .70, .76), (.80, .28, .42)), mat('s', (.75, .45, .15)), mat('l', (.20, .20, .06))
    V, F, C = [], [], []
    for k in range(5):  # 一朵：五片带缺口的花瓣
        a0, B = k * 1.2566, len(V)
        for i in range(6):
            t = i / 5
            for j in range(5):
                u = j / 2 - 1
                w = .52 * np.sin(np.pi * min(1, .12 + t * .72)) ** .8
                R = t * (1 - .10 * (1 - abs(u)) * (t > .9))
                x, z = R, u * w * .75
                V.append((x * np.cos(a0) - z * np.sin(a0), x * np.sin(a0) + z * np.cos(a0), .30 * t * t - .10 * u * u * t + .02 * k))
                C.append(max(0, 1 - t * 2.6) + .10 * abs(u))
        F += [(B + i * 5 + j, B + i * 5 + j + 1, B + i * 5 + j + 6, B + i * 5 + j + 5) for i in range(5) for j in range(4)]
    fl = mesh(V, F, pk, C)
    a = np.arange(14) * 2.4
    dots = mesh([(np.cos(q) * .16 * (i % 3 + 1) / 2 + dx, np.sin(q) * .16 * (i % 3 + 1) / 2 + dy, .22) for i, q in enumerate(a) for dx, dy in ((0, 0), (.05, 0), (0, .05))], [(i * 3, i * 3 + 1, i * 3 + 2) for i in range(14)], st)
    leaf = mesh([(0, 0, 0), (.4, .16, .05), (1, 0, .1), (.4, -.16, .05)], [(0, 1, 2, 3)], lf)

    def blossom(p, s):
        m = at(p, (r.uniform(-.9, .9), 0, 0), s) @ Matrix.Rotation(1.57 + r.uniform(-.9, .9), 4, 'X') @ Matrix.Rotation(r.uniform(0, 6.3), 4, 'Z')
        put(fl, m), put(dots, m)

    def twig(p, a, L, d):
        q, n, pts = Vector(p), max(4, int(L / .05)), [Vector(p)]
        for i in range(n):
            a += r.uniform(-.16, .16)
            q = q + Vector((np.sin(a), r.uniform(-.1, .1), np.cos(a))) * L / n
            pts.append(q.copy())
            for _ in range(int(r.integers(5, 9)) if i or d else 0):
                blossom(q + Vector((r.normal(0, .034), r.uniform(-.08, .03), r.normal(0, .034))), r.uniform(.020, .030))
            if r.random() < .3:
                put(leaf, at(q, (r.uniform(-1, 1), 0, 0), r.uniform(.03, .05)))
        stem(pts, np.linspace(.009 if not d else .005, .002, len(pts)), b)
        return pts

    M = twig((0, 0, 0), 0, .88, 0)
    for i in range(13):
        t = .08 + i * .062
        twig(M[int(t / .88 * (len(M) - 1) + .5)], (1 if i % 2 else -1) * r.uniform(.65, 1.05), .46 * (1 - .4 * t), 1)
    shoot('bloom', 512, 512, (-.5, .5, 0, 1), sat=.95)


def grass():  # 一丛草：细长弯叶，根部暗、尖端黄
    reset()
    r = np.random.default_rng(9)
    g = mat('g', (.052, .095, .018), (.30, .30, .10))
    for i in range(150):
        x, h, a = r.normal(0, .17), r.uniform(.35, .97) ** 1.1, r.normal(0, .20)
        x, w, bend, hue = np.clip(x, -.38, .38), r.uniform(.0045, .0085), r.uniform(-.34, .34), r.uniform(0, .35) + .5 * (r.random() < .07)
        V, F, C, m = [], [], [], 9
        for j in range(m):
            t = j / (m - 1)
            c = Vector((np.clip(x + (np.sin(a) * t + bend * t * t) * h, -.49, .49), r.uniform(-.001, .001) + i * .002 + .2 * t * t, h * t * (1 - .12 * abs(bend) * t)))
            s = Vector((1, .5, -a - bend * 2 * t)).normalized() * w * (1 - t ** 2.2)
            V += [c - s, c + s]
            C += [hue + .45 * t ** 2] * 2
            if j:
                F.append((j * 2 - 2, j * 2 - 1, j * 2 + 1, j * 2))
        put(mesh(V, F, g, C), Matrix())
    shoot('grass', 512, 512, (-.5, .5, 0, 1), gain=1.1)


ALL = {'oak': oak, 'fir': fir, 'palm': palm, 'bloom': bloom, 'grass': grass}
if __name__ == '__main__':
    a = sys.argv[1:]
    if len(a) == 1 and a[0] in ALL:
        ALL[a[0]]()
    else:
        p = [subprocess.Popen([sys.executable, __file__, k]) for k in a or ALL]
        sys.exit(any([q.wait() for q in p]))
