"""窗户后面的房间：用扫描家具和现做的货架布景，光线追踪渲染成“颜色 + 深度”，游戏里按视线求交，走动时有真实视差。
坐标：x 向右、y 往屋里、z 向上，窗玻璃在 y=0。每个店面渲染两层：屋里，和贴着橱窗的陈列（y < 2）。
blender 的 python 运行：python rooms.py [房间名…]"""
import json
import math
import os
import random
import struct
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fetch import ROOT

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'public', 'textures')
MODELS = os.path.join(HERE, '..', 'public', 'models')
TMP = os.environ.get('VESPER_TMP') or os.path.join(ROOT, 'rooms')
SHOP, FLAT = (8, 3.5, 6), (3.4, 2.9, 4.6)
R = random.Random(1)
C = bpy.context


# ---- 材质 ----
def node(nt, t, **k):
    n = nt.nodes.new(t)
    for a, v in k.items():
        if a[0] == 'i':
            n.inputs[int(a[1:])].default_value = v
        else:
            setattr(n, a, v)
    return n


MATS = {}


def mat(col, rough=.6, metal=0., emit=0., glass=False, coat=0., bump=0.):
    k = (tuple(col), rough, metal, emit, glass, coat, bump)
    if k in MATS:
        return MATS[k]
    m = bpy.data.materials.new('m')
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    if emit:
        b.inputs['Emission Color'].default_value = (*col, 1)
        b.inputs['Emission Strength'].default_value = emit
    if glass:
        b.inputs['Transmission Weight'].default_value = .92
        b.inputs['IOR'].default_value = 1.12
    if bump:
        nt = m.node_tree
        n = node(nt, 'ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = 14
        u = node(nt, 'ShaderNodeBump')
        u.inputs['Strength'].default_value = bump
        nt.links.new(n.outputs[0], u.inputs['Height'])
        nt.links.new(u.outputs[0], b.inputs['Normal'])
    MATS[k] = m
    return m


def photo(name, size=1., tint=(1, 1, 1), rough=None, sat=1.):  # 照片材质，按米铺
    k = (name, size, tint, rough, sat)
    if k in MATS:
        return MATS[k]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    g, mp = node(nt, 'ShaderNodeNewGeometry'), node(nt, 'ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1 / size,) * 3
    nt.links.new(g.outputs['Position'], mp.inputs[0])
    d = os.path.join(ROOT, 'ph', name)

    def img(f, data):
        t = node(nt, 'ShaderNodeTexImage', projection='BOX', projection_blend=.1)
        t.image = bpy.data.images.load(os.path.join(d, f + '.jpg'), check_existing=True)
        if data:
            t.image.colorspace_settings.name = 'Non-Color'
        nt.links.new(mp.outputs[0], t.inputs[0])
        return t
    x = node(nt, 'ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY')
    x.inputs[0].default_value = 1
    x.inputs[7].default_value = (*tint, 1)
    hs = node(nt, 'ShaderNodeHueSaturation')
    hs.inputs['Saturation'].default_value = sat
    nt.links.new(img('col', 0).outputs[0], hs.inputs['Color'])
    nt.links.new(hs.outputs[0], x.inputs[6])
    nt.links.new(x.outputs[2], b.inputs['Base Color'])
    if rough is None:
        nt.links.new(img('rough', 1).outputs[0], b.inputs['Roughness'])
    else:
        b.inputs['Roughness'].default_value = rough
    if os.path.exists(os.path.join(d, 'disp.jpg')):
        u = node(nt, 'ShaderNodeBump')
        u.inputs['Strength'].default_value = .35
        u.inputs['Distance'].default_value = .02
        nt.links.new(img('disp', 1).outputs[0], u.inputs['Height'])
        nt.links.new(u.outputs[0], b.inputs['Normal'])
    MATS[k] = m
    return m


def picture(name, im, rough=.5, emit=0., coat=0.):  # 现画的图当材质，用 UV
    if name in MATS:
        return MATS[name]
    p = os.path.join(TMP, name + '.png')
    im.save(p)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    t = node(nt, 'ShaderNodeTexImage')
    t.image = bpy.data.images.load(p, check_existing=False)
    nt.links.new(t.outputs[0], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough
    b.inputs['Coat Weight'].default_value = coat
    if emit:
        nt.links.new(t.outputs[0], b.inputs['Emission Color'])
        b.inputs['Emission Strength'].default_value = emit
    MATS[name] = m
    return m


def font(s):
    for f in ('/System/Library/Fonts/STHeiti Medium.ttc', '/System/Library/Fonts/Hiragino Sans GB.ttc', '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'):
        if os.path.exists(f):
            return ImageFont.truetype(f, s)
    return ImageFont.load_default(s)


HUES = ['#b3261e', '#e08a1e', '#f0c23b', '#1f6f54', '#1d4e89', '#5b2a86', '#e9e2d0', '#20262b', '#c8553d', '#2a9d8f', '#d9a679', '#7a1f3d', '#f3f3ee', '#3d5a80', '#8ab17d', '#e76f51']


def labels(kind, n=8, s=256):
    """n×n 格各不相同的包装：0 食品 1 书脊 2 唱片海报 3 药盒 4 印花布"""
    r = random.Random(40 + kind)
    im = Image.new('RGB', (n * s, n * s))
    d = ImageDraw.Draw(im)
    w0 = '米茶面油盐糖醋酱奶鱼虾椒豆麦果香鲜脆甜辣'
    w1 = '海夜潮灯巷雾岛鲸帆雨月城渡山河梦旧年花影'
    w3 = '感冒灵止咳胃舒清热维生素钙片'
    for i in range(n * n):
        x, y = i % n * s, i // n * s
        a, b, c = r.sample(HUES, 3)
        if kind == 3:
            a = r.choice(['#f3f3ee', '#f7f7f4', '#e8f0f2'])
        d.rectangle([x, y, x + s, y + s], fill=a)
        if kind == 1:
            for k in range(4):  # 一格四条书脊
                q = x + k * s // 4
                a, b = r.sample(HUES, 2)
                d.rectangle([q, y, q + s // 4 - 3, y + s], fill=a)
                d.rectangle([q, y + 18, q + s // 4 - 3, y + 26], fill=b)
                d.rectangle([q, y + s - 40, q + s // 4 - 3, y + s - 30], fill=b)
                for j in range(r.randint(2, 4)):
                    d.text((q + 12, y + 44 + j * 42), r.choice(w1), font=font(38), fill=b)
        elif kind == 2:
            t = r.randrange(4)
            if t == 0:
                for k in range(7, 0, -1):
                    d.ellipse([x + s / 2 - k * 16, y + s / 2 - k * 16, x + s / 2 + k * 16, y + s / 2 + k * 16], fill=[b, c][k % 2])
            elif t == 1:
                d.polygon([(x, y + s), (x + s * .4, y + s * r.uniform(.2, .5)), (x + s * .7, y + s * .75), (x + s, y + s * .4), (x + s, y + s)], fill=b)
                d.ellipse([x + s * .6, y + 24, x + s * .82, y + 24 + s * .22], fill=c)
            elif t == 2:
                for k in range(9):
                    d.rectangle([x + k * s // 9, y + r.randint(20, 160), x + k * s // 9 + s // 14, y + s - 30], fill=r.choice([b, c]))
            else:
                for k in range(16):
                    q = (x + r.randint(0, s - 60), y + r.randint(0, s - 60))
                    d.ellipse([*q, q[0] + 60, q[1] + 60], fill=r.choice([b, c]))
            d.text((x + 14, y + s - 52), ''.join(r.sample(w1, 3)), font=font(40), fill='#f7f3e8')
        elif kind == 4:
            for k in range(12):
                q = r.randint(0, s)
                (d.line([x, y + q, x + s, y + q], fill=b, width=r.randint(2, 14)) if i % 2 else d.line([x + q, y, x + q, y + s], fill=c, width=r.randint(2, 14)))
        else:
            d.rectangle([x, y + s * r.uniform(.1, .3), x + s, y + s * r.uniform(.55, .8)], fill=b if kind == 0 else r.choice(['#1d8a6b', '#2a6fb0', '#c43b3b', '#e08a1e']))
            if kind == 0 and r.random() < .6:
                q = r.randint(40, 70)
                d.ellipse([x + s * .66 - q, y + s * .66 - q, x + s * .66 + q, y + s * .66 + q], fill=c)
            d.text((x + 16, y + s * .3), ''.join(r.sample(w0 if kind == 0 else w3, 2)), font=font(92 if kind == 0 else 70), fill='#fffaf0' if kind == 0 else '#ffffff')
            for k in range(4):
                d.rectangle([x + 18, y + s - 58 + k * 12, x + r.randint(80, s - 30), y + s - 53 + k * 12], fill=c)
    return im


LAB = lambda k: picture(f'lab{k}', labels(k), [.35, .7, .4, .5, .9][k])


def board(name, lines, bg='#1d2420', fg='#efe9d8', w=1024, h=512, emit=0.):
    im = Image.new('RGB', (w, h), bg)
    d = ImageDraw.Draw(im)
    for x, y, s, t in lines:
        d.text((x, y), t, font=font(s), fill=fg)
    return picture(name, im, .8, emit)


# ---- 几何 ----
STACK = [Matrix.Identity(4)]
FRONT = [False]
OBJ = []
BUF = {}


class at:
    def __init__(self, x, y, rot=0, z=0):
        self.m = Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(rot), 4, 'Z')

    def __enter__(self):
        STACK.append(STACK[-1] @ self.m)

    def __exit__(self, *a):
        STACK.pop()


class front:
    def __enter__(self):
        FRONT[0] = True

    def __exit__(self, *a):
        FRONT[0] = False


def link(me, M, mats=None):
    o = bpy.data.objects.new('o', me)
    o.matrix_world = M  # 最后才放进场景，不然每次导入都要重算一遍
    o['front'] = FRONT[0]
    OBJ.append(o)
    return o


def mesh(V, F, m, uv=None, smooth=False, M=None):
    me = bpy.data.meshes.new('q')
    me.from_pydata([tuple(map(float, v)) for v in V], [], [tuple(map(int, f)) for f in F])
    me.materials.append(m)
    if uv is not None:
        l = me.uv_layers.new()
        l.data.foreach_set('uv', np.asarray(uv, 'f4').ravel())
    if smooth:
        me.shade_smooth()
    return link(me, STACK[-1] @ (M or Matrix.Identity(4)))


BOX = [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7), (3, 2, 1, 0)]


def box(x, y, z, w, d, h, m, rot=0, r=.006):  # 中心 x、y，底面 z
    a, b = w / 2, d / 2
    V = [(-a, -b, 0), (a, -b, 0), (a, b, 0), (-a, b, 0), (-a, -b, h), (a, -b, h), (a, b, h), (-a, b, h)]
    o = mesh(V, BOX, m, None, False, Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(rot), 4, 'Z'))
    if r and min(w, d, h) > r * 3:
        q = o.modifiers.new('b', 'BEVEL')
        q.width, q.segments = r, 2
    return o


def lathe(x, y, z, prof, m, n=24, axis=None):  # prof: [(半径, 高)…]
    V, F, U = [], [], []
    k = len(prof)
    for i in range(n):
        t = 2 * math.pi * i / n
        V += [(r * math.cos(t), r * math.sin(t), h) for r, h in prof]
        for j in range(k - 1):
            a, b = i * k + j, (i + 1) % n * k + j
            F.append((a, b, b + 1, a + 1))
            U += [(i / n * 2, j / (k - 1)), ((i + 1) / n * 2, j / (k - 1)), ((i + 1) / n * 2, (j + 1) / (k - 1)), (i / n * 2, (j + 1) / (k - 1))]
    M = Matrix.Translation((x, y, z))
    if axis:
        M = M @ Matrix.Rotation(math.radians(90), 4, axis)
    o = mesh(V, F, m, U, True, M)
    o.data.set_sharp_from_angle(angle=.7)
    return o


def cyl(x, y, z, r, h, m, n=24, axis=None):
    return lathe(x, y, z, [(0, 0), (r, 0), (r, h), (0, h)], m, n, axis)


def quad(x, y, z, w, h, m, rot=0, uv=(0, 0, 1, 1)):  # 竖着的画、招贴，朝 -y
    a, b, c, d = uv
    return mesh([(-w / 2, 0, 0), (w / 2, 0, 0), (w / 2, 0, h), (-w / 2, 0, h)], [(0, 1, 2, 3)], m, [(a, b), (c, b), (c, d), (a, d)], False, Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(rot), 4, 'Z'))


def cell(n=8):
    i, j = R.randrange(n), R.randrange(n)
    return i / n, j / n, (i + 1) / n, (j + 1) / n


def pack(x, y, z, w, d, h, kind, uv=None, rot=0):  # 一个包装盒 / 一本书，攒着一起建
    M = STACK[-1] @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(rot), 4, 'Z')
    a, b = w / 2, d / 2
    V = [M @ Vector(v) for v in [(-a, -b, 0), (a, -b, 0), (a, b, 0), (-a, b, 0), (-a, -b, h), (a, -b, h), (a, b, h), (-a, b, h)]]
    B = BUF.setdefault((kind, FRONT[0]), ([], [], []))
    k = len(B[0])
    B[0].extend(V)
    u = uv or cell()
    for f in BOX:
        B[1].append(tuple(k + i for i in f))
        B[2].extend([(u[0], u[1]), (u[2], u[1]), (u[2], u[3]), (u[0], u[3])])


def flush():
    keep = STACK[:], FRONT[0]
    STACK[:] = [Matrix.Identity(4)]
    for (k, f), (V, F, U) in BUF.items():
        FRONT[0] = f
        mesh(V, F, LAB(k) if isinstance(k, int) else k, U)
    BUF.clear()
    STACK[:], FRONT[0] = keep


# ---- 扫描模型 ----
LIB = {}
SETS = 'fern_02 anthurium_botany_01 pachira_aquatica_01 bananas food_pears_asian_01 football throw_pillows_01 wine_bottles_01 wooden_barrels_01 wooden_crate_01 spray_paint_bottles hamburger_buns vintage_suitcase'.split()  # 一组里是几件不同的东西；别的多件模型是同一件的零件


def scan(name):
    if name in LIB:
        return LIB[name]
    old = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'ph', name, 'model.gltf'))
    new = [o for o in bpy.data.objects if o not in old]
    C.view_layer.update()
    roots = {}
    for o in new:
        if o.type == 'MESH':
            p = o
            while p.parent:
                p = p.parent
            roots.setdefault(p.name, []).append(o)
    out = []
    for k in sorted(roots):
        parts = []
        for o in roots[k]:
            me = o.data.copy()
            me.transform(o.matrix_world)
            parts.append(me)
        Q = []
        for me in parts:
            q = np.empty(len(me.vertices) * 3, 'f4')
            me.vertices.foreach_get('co', q)
            Q.append(q.reshape(-1, 3))
        Q = np.concatenate(Q)
        out.append((parts, Vector(Q.min(0).tolist()), Vector(Q.max(0).tolist())))
    for o in new:
        bpy.data.objects.remove(o)
    LIB[name] = out
    return out


def put(name, x, y, z=0, rot=0, s=1., v=None, h=None, tilt=0):
    """v：一组里的第几件；h：缩放到这个高度"""
    L = scan(name)
    if v is not None and name in SETS:
        t = max(a[2].z - a[1].z for a in L)
        L = [a for a in L if a[2].z - a[1].z > t * .45]
        L = [L[v % len(L)]]
    lo = Vector(min(a[1][i] for a in L) for i in range(3))
    hi = Vector(max(a[2][i] for a in L) for i in range(3))
    k = h / (hi.z - lo.z) if h else s
    M = STACK[-1] @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(rot), 4, 'Z') @ Matrix.Rotation(math.radians(tilt), 4, 'X') @ Matrix.Scale(k, 4) @ Matrix.Translation((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z))
    for parts, _, _ in L:
        for me in parts:
            link(me, M)
    return (hi - lo) * k


def person(key, x, y, rot=0, z=0, cloth=None, ghost=True):
    """游戏里的人物模型当橱窗假人：皮肤换成白漆"""
    b = open(os.path.join(MODELS, f'p_{key}.bin'), 'rb').read()
    n = struct.unpack('<I', b[:4])[0]
    H = json.loads(b[4:4 + n])
    T = {'f4': 'f4', 'i2': 'i2', 'u2': 'u2', 'i1': 'i1', 'u1': 'u1', 'u4': 'u4'}
    A = {k: np.frombuffer(b, T[t], c, 4 + n + o).reshape(-1, s) for k, (t, o, c, s) in H['arr'].items()}
    sg = H['meta']['seg'][0]
    I = A['idx'].reshape(-1)[sg[0]:sg[0] + sg[1]].reshape(-1, 3)
    P, K = A['pos'][:, :3] * H['meta']['scale'], A['mat'][:, 0]
    I = I[~np.isin(K[I[:, 0]], [1, 12, 5])]  # 不要头发、眼睛
    used, J = np.unique(I, return_inverse=True)
    J = J.reshape(-1, 3)
    me = bpy.data.meshes.new('p')
    me.from_pydata([(float(p[0]), float(-p[2]), float(p[1])) for p in P[used]], [], J.tolist())
    cl = cloth or R.sample(HUES, 4)
    lin = lambda c: tuple((int(c[i:i + 2], 16) / 255) ** 2.2 for i in (1, 3, 5))
    ms = {0: mat((.78, .76, .72), .28, coat=.4)}
    idx = []
    for t in J:
        k = int(K[used[t[0]]])
        if k not in ms:
            ms[k] = mat(lin(cl[k % 4]), .85, bump=.15)
        idx.append(list(ms).index(k))
    for m in ms.values():
        me.materials.append(m)
    me.polygons.foreach_set('material_index', idx)
    me.shade_smooth()
    link(me, STACK[-1] @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(rot), 4, 'Z'))


# ---- 现做的店面家具 ----
WOOD = lambda: photo('wood_floor', 1.6, (.75, .62, .5), .5)
PALE = lambda: mat((.52, .37, .22), .5)
WHITE = lambda: mat((.78, .77, .74), .45)
BLACK = lambda: mat((.02, .02, .022), .4)
STEEL = lambda: mat((.6, .6, .6), .3, 1.)
BRASS = lambda: mat((.72, .48, .18), .25, 1.)


def row(x0, x1, y, z, dep, hmax, kind):  # 层板上的一排货
    x = x0
    while x < x1 - .04:
        if kind == 'book':
            w, h = R.uniform(.018, .05), R.uniform(.19, min(.29, hmax))
            u = cell()
            q = R.randrange(4) / 4 / 8
            pack(x + w / 2, y + R.uniform(0, .02), z, w * .96, min(dep, .2), h, 1, (u[0] + q, u[1], u[0] + q + 1 / 32 - .001, u[3]), R.uniform(-1, 1))
            x += w + (.12 if R.random() < .03 else 0)
            continue
        n = R.randint(2, 5)
        if kind in ('can', 'jar'):
            r, h = R.uniform(.035, .05), min(hmax - .02, R.uniform(.1, .17))
            u = cell()
            for _ in range(n):
                if x + 2 * r > x1:
                    break
                drum(x + r, y, z, r, h, 0, u, kind == 'jar')
                if h * 2 + .02 < hmax and R.random() < .7:
                    drum(x + r, y, z + h, r, h, 0, u, kind == 'jar')
                x += r * 2.06
        elif kind == 'bottle':
            r, h = R.uniform(.032, .042), min(hmax - .02, R.uniform(.24, .33))
            g = R.choice([(.03, .09, .03), (.12, .04, .01), (.02, .02, .02), (.45, .5, .45), (.4, .16, .02)])
            u = cell()
            for _ in range(n):
                if x + 2 * r > x1:
                    break
                bottle(x + r, y, z, r, h, mat(g, .08, coat=.5), u)
                x += r * 2.12
        else:
            w, h, u = R.uniform(.07, .2), min(hmax - .03, R.uniform(.12, .32)), cell()
            for _ in range(n):
                if x + w > x1:
                    break
                pack(x + w / 2, y + R.uniform(0, .015), z, w * .97, min(dep, .16), h, 3 if kind == 'pill' else 0, u, R.uniform(-2, 2))
                x += w
        x += .015


CACHE = {}


def drum(x, y, z, r, h, kind, u, lid=False):
    k = ('drum', round(r, 2), round(h, 2), kind, u)
    if k not in CACHE:
        n = 16
        V = [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n), q) for q in (0, h) for i in range(n)] + [(0, 0, h)]
        F = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [(n + i, n + (i + 1) % n, 2 * n) for i in range(n)]
        U = []
        for i in range(n):
            a, b = u[0] + (u[2] - u[0]) * ((i * 2) % n) / n, u[0] + (u[2] - u[0]) * (((i * 2) % n) + 2) / n
            U += [(a, u[1]), (b, u[1]), (b, u[3]), (a, u[3])]
        U += [(0, 0)] * (3 * n)
        me = bpy.data.meshes.new('d')
        me.from_pydata(V, [], F)
        me.materials.append(LAB(kind))
        me.materials.append(mat((.65, .63, .6), .3, .9))
        me.uv_layers.new().data.foreach_set('uv', np.array(U, 'f4').ravel())
        me.polygons.foreach_set('material_index', [0] * n + [1] * n)
        CACHE[k] = me
    link(CACHE[k], STACK[-1] @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(R.uniform(3.8, 4.6), 4, 'Z'))


def bottle(x, y, z, r, h, m, u):
    k = ('bot', round(r, 2), round(h, 2), m.name, u)
    if k not in CACHE:
        n, pr = 14, [(r * .9, 0), (r, .01), (r, h * .16), (r, h * .5), (r, h * .58), (r * .36, h * .74), (r * .34, h * .97), (r * .4, h), (0, h)]
        V, F, U, I = [], [], [], []
        for i in range(n):
            t = 2 * math.pi * i / n
            V += [(a * math.cos(t), a * math.sin(t), b) for a, b in pr]
            for j in range(len(pr) - 1):
                a, b = i * len(pr) + j, (i + 1) % n * len(pr) + j
                F.append((a, b, b + 1, a + 1))
                p, q = u[0] + (u[2] - u[0]) * ((i * 2) % n) / n, u[0] + (u[2] - u[0]) * ((i * 2) % n + 2) / n
                U += [(p, u[1]), (q, u[1]), (q, u[3]), (p, u[3])]
                I.append(1 if j == 2 else 2 if j > 5 else 0)
        me = bpy.data.meshes.new('b')
        me.from_pydata(V, [], F)
        for q in (m, LAB(0), mat((.5, .08, .05), .4)):
            me.materials.append(q)
        me.uv_layers.new().data.foreach_set('uv', np.array(U, 'f4').ravel())
        me.polygons.foreach_set('material_index', I)
        me.shade_smooth()
        CACHE[k] = me
    link(CACHE[k], STACK[-1] @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(R.uniform(3.8, 4.6), 4, 'Z'))


def shelf(w, h, d, levels, kinds, m, back=True, z0=.1, top=True):
    """靠墙货架，正面朝 -y，背面在 y=0"""
    for x in np.linspace(-w / 2, w / 2, max(2, round(w / 1.1) + 1)):
        box(x, -d / 2, 0, .03, d, h, m)
    if back:
        box(0, -.01, 0, w, .02, h, m, r=0)
    dz = (h - z0) / levels
    for i in range(levels):
        z = z0 + i * dz
        box(0, -d / 2, z - .025, w, d - .01, .025, m, r=.003)
        k = kinds[i % len(kinds)]
        for y in ([-d + .1] if d < .32 or k == 'book' else [-d + .1, -d + .28]):
            row(-w / 2 + .03, w / 2 - .03, y, z, d * .6, dz - .04, k)
    if top:
        box(0, -d / 2, h, w + .04, d + .03, .04, m)


def gondola(w, h=1.5, kinds=('box', 'can'), m=None):  # 双面矮货架，长边沿 y
    m = m or WHITE()
    for s in (90, -90):
        with at(0, 0, s):
            shelf(w, h, .36, 4, kinds, m)


def counter(w, d=.6, h=1., body=None, top=None):
    body, top = body or WOOD(), top or mat((.05, .05, .055), .2, coat=.4)
    box(0, 0, .08, w, d, h - .12, body)
    box(0, .02, 0, w - .06, d - .1, .08, BLACK(), r=0)
    box(0, -.02, h - .04, w + .06, d + .08, .045, top)


def till(x, y, z):
    box(x, y, z, .36, .36, .1, BLACK())
    with at(x, y + .08, 0, z + .1):
        box(0, 0, 0, .05, .05, .12, BLACK())
        o = box(0, 0, .1, .36, .02, .26, BLACK())
        quad(0, .012, .12, .32, .22, mat((.25, .6, .9), .3, emit=1.6), 180)


def lamp(x, y, z, r=.16, col=(1, .72, .42), e=14, shade=None):  # 吊灯
    top = ROOM[1]
    cyl(x, y, z, .006, top - z, BLACK(), 6)
    lathe(x, y, z - r * .8, [(r, 0), (r * .86, r * .5), (r * .3, r * .95), (0, r)], shade or mat((.03, .035, .035), .35, .3))
    lathe(x, y, z - r * .8, [(0, 0), (r * .3, .02), (r * .34, .07), (0, .11)], mat(col, .5, emit=e), 12)
    light(x, y, z - r, .1, col, 22)


def light(x, y, z, r, col, w, size=None, down=True):
    l = bpy.data.lights.new('l', 'AREA' if size else 'POINT')
    l.color, l.energy = col, w
    if size:
        l.shape = 'RECTANGLE'
        l.size, l.size_y = size
    else:
        l.shadow_soft_size = r
    o = bpy.data.objects.new('l', l)
    C.scene.collection.objects.link(o)
    o.matrix_world = STACK[-1] @ Matrix.Translation((x, y, z)) @ (Matrix.Identity(4) if down is True else Matrix.Rotation(math.radians(90), 4, 'X') @ Matrix.Rotation(math.pi, 4, 'Y'))
    o.visible_camera = False
    o.visible_glossy = False
    return o


def panel(x, y, w, d, col=(1, .95, .86), e=9, watt=70):  # 吸顶灯盘
    z = ROOM[1]
    box(x, y, z - .05, w + .05, d + .05, .05, WHITE())
    quadz(x, y, z - .052, w, d, mat(col, .5, emit=e))
    light(x, y, z - .08, 0, col, watt, (w, d))


def quadz(x, y, z, w, d, m):
    return mesh([(x - w / 2, y - d / 2, z), (x - w / 2, y + d / 2, z), (x + w / 2, y + d / 2, z), (x + w / 2, y - d / 2, z)], [(0, 1, 2, 3)], m)


def spots(y, n, col=(1, .84, .64), watt=26):  # 轨道射灯
    W, H, _ = ROOM
    box(0, y, H - .06, W * .9, .035, .03, BLACK(), r=0)
    for i in range(n):
        x = (i + .5) / n * W * .9 - W * .45
        cyl(x, y + .05, H - .24, .045, .16, BLACK(), 14)
        quadz(x, y + .05, H - .242, .06, .06, mat(col, .5, emit=30))
        light(x, y + .05, H - .27, .04, col, watt)


ROOM = SHOP


def shell(floor, wall, ceil=None, base=None, sides=None):
    W, H, D = ROOM
    a = W / 2
    ceil = ceil or mat((.78, .77, .75), .9)
    mesh([(-a, 0, 0), (a, 0, 0), (a, D, 0), (-a, D, 0)], [(0, 1, 2, 3)], floor)
    mesh([(-a, 0, H), (a, 0, H), (a, D, H), (-a, D, H)], [(3, 2, 1, 0)], ceil)
    mesh([(-a, D, 0), (a, D, 0), (a, D, H), (-a, D, H)], [(0, 1, 2, 3)], wall)
    for s in (-1, 1):
        mesh([(s * a, 0, 0), (s * a, D, 0), (s * a, D, H), (s * a, 0, H)], [(0, 1, 2, 3) if s < 0 else (3, 2, 1, 0)], sides or wall)
    if base:
        box(0, D - .01, 0, W, .025, .11, base)
        for s in (-1, 1):
            box(s * (a - .01), D / 2, 0, .025, D, .11, base)


def door(x, w=.9, h=2.1, m=None):  # 后墙上的门
    D = ROOM[2]
    m = m or WOOD()
    box(x, D - .02, 0, w + .16, .05, h + .08, WHITE())
    box(x, D - .04, 0, w, .05, h, m)
    cyl(x + w * .4, D - .11, 1.02, .02, .05, BRASS(), 12, 'X')


def frame(x, y, z, w, h, rot=0, kind=2, col=None):  # 带框的画
    with at(x, y, rot):
        box(0, -.015, z, w + .06, .03, h + .06, col or BLACK())
        quad(0, -.032, z + .03, w, h, LAB(kind), 0, cell())


def curtain(x, w, h, col, y=.12, n=9):  # 窗帘
    m = mat(col, .95, bump=.1)
    V, F = [], []
    k = n * 8
    for i in range(k + 1):
        t = i / k
        for z in (0.02, h):
            V.append((x + (t - .5) * w, y + .05 * math.sin(t * n * 6.283) * (1.2 - .4 * z / h), z))
    F = [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(k)]
    mesh(V, F, m, None, True)


GAR = {}


def garment(col, kind=0):  # 挂着的上衣 / 裙子：平面在 yz
    k = (col, kind)
    if k in GAR:
        return GAR[k]
    m = mat(tuple((int(col[i:i + 2], 16) / 255) ** 2.2 for i in (1, 3, 5)), .9, bump=.2)
    nx, nz, L = 14, 18, [.72, 1.05, .95][kind]
    V, F = [], []
    ph = R.random() * 6
    for s in (-1, 1):
        for j in range(nz + 1):
            v = j / nz
            z = -.05 - v * L
            w = np.interp(v, [0, .06, .14, .3, 1], [[.07, .2, .27, .25, .26], [.07, .18, .2, .17, .36], [.07, .21, .28, .27, .29]][kind])
            for i in range(nx + 1):
                u = i / nx * 2 - 1
                th = .035 * math.sqrt(max(0, 1 - u * u)) * (.5 + v) + .012 * math.sin(u * 9 + ph + v * 2) * v
                V.append((s * th, u * w, z - .05 * abs(u) * (v < .1) - .08 * abs(u) * (1 - v) * .5))
    k0 = (nx + 1) * (nz + 1)
    for s in range(2):
        for j in range(nz):
            for i in range(nx):
                a = s * k0 + j * (nx + 1) + i
                F.append((a, a + 1, a + nx + 2, a + nx + 1))
    me = bpy.data.meshes.new('g')
    me.from_pydata(V, [], F)
    me.materials.append(m)
    me.shade_smooth()
    GAR[k] = me
    return me


def rack(w, h=1.45, cols=None, kinds=(0,), legs=True):  # 衣杆沿 x
    m = BLACK()
    cyl(-w / 2, 0, h, .012, w, m, 10, 'Y')
    if legs:
        for s in (-1, 1):
            cyl(s * w / 2, 0, 0, .014, h, m, 10)
            box(s * w / 2, 0, 0, .03, .5, .03, m)
    x = -w / 2 + .06
    while x < w / 2 - .05:
        c = R.choice(cols or HUES)
        for _ in range(R.randint(1, 3)):
            if x > w / 2 - .05:
                break
            link(garment(c, R.choice(kinds)), STACK[-1] @ Matrix.Translation((x, 0, h)) @ Matrix.Rotation(R.uniform(-.12, .12), 4, 'Z'))
            x += R.uniform(.05, .085)


def folded(x, y, z, n, col=None):
    for i in range(n):
        c = col or R.choice(HUES)
        box(x + R.uniform(-.01, .01), y, z + i * .035, .28, .24, .034, mat(tuple((int(c[k:k + 2], 16) / 255) ** 2.2 for k in (1, 3, 5)), .95), R.uniform(-4, 4), .012)


def crate(x, y, z, fruit, rot=0, n=26, w=.5, d=.34, tilt=12):  # 斜放的水果箱
    with at(x, y, rot, z):
        m = PALE()
        T = Matrix.Rotation(math.radians(tilt), 4, 'X')
        STACK.append(STACK[-1] @ T)
        for a, b, c, e in ((0, -d / 2, w, .015), (0, d / 2, w, .015), (-w / 2, 0, .015, d), (w / 2, 0, .015, d)):
            box(a, b, 0, c, e, .13, m, r=.002)
        box(0, 0, 0, w, d, .012, m, r=0)
        s = scan(fruit)
        q = s[0]
        g = max(q[2][0] - q[1][0], q[2][1] - q[1][1]) if len(s) == 1 else .1
        nx, ny = max(1, int(w / g)), max(1, int(d / g))
        for i in range(nx):
            for j in range(ny):
                put(fruit, -w / 2 + (i + .5) * w / nx + R.uniform(-.008, .008), -d / 2 + (j + .5) * d / ny, .06 + R.uniform(0, .05), R.uniform(0, 360), v=R.randrange(len(s)))
        STACK.pop()


def washer(x, y, z=0, on=False):
    box(x, y, z, .68, .7, 1.0, WHITE(), r=.02)
    lathe(x, y - .352, z + .5, [(.0, -.02), (.2, -.02), (.2, .03), (.245, .03), (.25, 0)], STEEL(), 36, 'X')
    cyl(x, y - .34, z + .5, .19, .02, mat((.03, .04, .05), .05, coat=1), 32, 'X')
    box(x, y - .352, z + .84, .6, .01, .12, mat((.08, .16, .24), .3), r=0)
    box(x + .18, y - .36, z + .87, .14, .008, .05, mat((.2, .9, .6), .3, emit=2.5 if on else .6), r=0)


def cabinet_arcade(x, y, rot, u, col):
    with at(x, y, rot):
        m = mat(col, .35, coat=.3)
        for s in (-1, 1):
            box(s * .33, 0, 0, .025, .75, 1.75, m)
        box(0, .05, 0, .64, .6, .85, BLACK())
        box(0, -.24, .85, .64, .3, .06, m)
        box(0, .2, .9, .64, .35, .85, BLACK())
        quad(0, .02, 1.0, .54, .42, picture('scr' + str(u), labels(2).crop((u * 256, 256, u * 256 + 256, 512)), .3, 2.4))
        quad(0, -.3, 1.55, .62, .19, picture('mar' + str(u), labels(0).crop((u * 256, 60, u * 256 + 256, 140)), .4, 3.))
        for i, c in enumerate(((.8, .05, .04), (.9, .7, .05), (.05, .3, .8))):
            cyl(.05 + i * .08, -.27, .905, .02, .015, mat(c, .3, emit=.6), 12)
        cyl(-.17, -.27, .905, .008, .09, BLACK(), 8)
        lathe(-.17, -.27, .985, [(0, 0), (.022, .02), (0, .044)], mat((.7, .04, .03), .2), 12)


def chair(name, x, y, rot, s=1.):
    put(name, x, y, 0, rot, s)


def table(x, y, chairs='dining_chair_02', n=2, rot=0, top='round_wooden_table_02', things=('ceramic_vase_03', 'pot_enamel_01')):
    with at(x, y, rot):
        s = put(top, 0, 0)
        q = max(s.x, s.y) * .5 + .12
        for i in range(n):
            a = 90 + 360 * i / n
            put(chairs, q * math.cos(math.radians(a)), q * math.sin(math.radians(a)), 0, a - 90 + R.uniform(-14, 14))
        for i, t in enumerate(things):
            put(t, -.15 + .3 * i, R.uniform(-.1, .1), s.z, R.uniform(0, 360), h=[.24, .1][i % 2])


def plinth(w=7.4, d=1.1, h=.42, m=None, y=.75):  # 橱窗里的展台
    box(0, y, 0, w, d, h, m or WHITE())


# ---- 店面 ----
def grocery():
    shell(photo('grey_tiles', 1.6), mat((.72, .74, .66), .8), base=BLACK())
    for x in (-2.4, 0, 2.4):
        for y in (1.6, 3.8):
            panel(x, y, 1.3, .3, (1, .97, .9), 10, 60)
    with at(0, 5.98):
        shelf(7.6, 2.3, .42, 6, ['bottle', 'can', 'box', 'can', 'box', 'jar'], WHITE())
    for s in (-1, 1):
        with at(s * 3.98, 3.7, -90 * s):
            shelf(4, 2.1, .4, 5, ['box', 'can', 'bottle', 'box'], WHITE())
    for x in (-1.5, 0.2):
        with at(x, 3.9):
            gondola(2.6)
    with at(2.3, 2.6, 90):
        counter(1.8, .6, 1.)
        till(0, .05, 1.)
        put('CashRegister_01', -.6, 0, 1., 180, h=.34)
    for i in range(9):
        frame(-3.4 + i * .85, 5.97, 2.55, .7, .5, 0, 0)
    with front():
        F = ['food_apple_01', 'lemon', 'food_pomegranate_01', 'food_lime_01', 'food_pears_asian_01', 'food_avocado_01', 'food_kiwi_01', 'sweet_potato', 'yellow_onion', 'food_lychee_01']
        for i in range(12):
            x = -3.3 + i * .6
            for j in range(2):
                crate(x, .55 + j * .42, .5 + j * .2, F[(i + j * 5) % len(F)], n=20, w=.54, d=.38, tilt=14)
        box(0, .5, 0, 7.4, .5, .48, WOOD())
        box(0, .95, 0, 7.4, .45, .68, WOOD())
        for i in range(5):
            put('bananas', -2.8 + i * 1.4, 1.02, 1.0, 20 * i, v=i)
        for i in range(4):
            put('wicker_basket_02', -3 + i * 2., 1.35, .68, 0, h=.24)


def noodle():
    shell(photo('floor_tiles_06', 2.), photo('painted_plaster_wall', 3., (1, .82, .6)), sides=photo('brick_wall_10', 2.))
    box(0, 5.9, 0, 8, .2, 1.1, photo('square_tiled_wall', 1.4, (.9, .5, .4)) if os.path.exists(os.path.join(ROOT, 'ph', 'square_tiled_wall')) else WOOD())
    with at(0, 4.5):
        counter(5.4, .55, 1.08, PALE(), mat((.35, .2, .1), .35))
    for i in range(6):
        put('bar_chair_round_01', -2.3 + i * .92, 3.95, 0, R.uniform(0, 90))
        lamp(-2.3 + i * .92, 4.45, 2.35, .15)
    with at(0, 5.95):
        shelf(4.4, 1.9, .3, 4, ['jar', 'bottle', 'jar'], PALE(), z0=1.15)
    for i in range(5):
        put(['brass_pot_01', 'jug_01', 'pot_enamel_01', 'tea_set_01', 'wooden_bowl_01'][i], -2 + i, 4.5, 1.08, 30 * i)
    for i in range(3):
        quad(-2.6 + i * 2.6, 4.2, 2.9, 1.9, .42, board(f'menu{i}', [(20, 30, 150, ['牛肉面 云吞面', '海鲜粥 葱油饼', '卤味 小菜 汤'][i]), (20, 260, 100, ['二十八 / 二十六', '三十 / 十二', '十五 / 八 / 十'][i])], '#5a1712', '#ffe2a8', 1024, 420, .6))
    for x, y in ((-2.6, 2.6), (0, 2.7), (2.6, 2.6)):
        table(x, y, 'wooden_stool_01', 4, 45, things=('jar', 'wooden_bowl_01')[1:])
        lamp(x, y, 2.3, .2, (1, .6, .3))
    with front():
        for x in (-2.7, -.2, 2.3):
            with at(x, 1.05):
                put('wooden_table_02', 0, 0)
                for s in (-1, 1):
                    put('dining_chair_02', s * .85, 0, 0, 90 * s + 180)
                put('wooden_bowl_01', -.25, 0, .8, 0)
                put('wooden_bowl_01', .3, .08, .8, 0)
                put('ceramic_vase_04', 0, .1, .8, 0, h=.2)
        for i in range(4):
            lathe(-3 + i * 2, .6, 2.45, [(0, 0), (.1, .02), (.2, .12), (.22, .22), (.2, .32), (.1, .42), (0, .44)], mat((.85, .07, .03), .6, emit=1.2))
            cyl(-3 + i * 2, .6, 2.9, .005, .6, BLACK(), 6)


def tea():
    shell(photo('herringbone_parquet', 2.2, (.7, .55, .42)), photo('beige_wall_001', 2.5, (.8, .74, .62)), base=WOOD())
    for x in (-2.5, 2.5):
        put('chinese_cabinet', x, 5.6)
    put('chinese_commode', 0, 5.45, 0, 0, .6)
    for i, n in enumerate(('ceramic_vase_01', 'antique_ceramic_vase_01', 'ceramic_vase_02')):
        put(n, -.6 + i * .6, 5.4, 1.21)
    frame(0, 5.97, 1.9, 1.5, .8, 0, 2, WOOD())
    for x in (-2, 2):
        put('chinese_chandelier', x, 3., 2.6)
        light(x, 3., 2.5, .15, (1, .68, .4), 90)
    put('chinese_sofa', -2.6, 3.9, 0, 20)
    put('chinese_tea_table', -2.2, 2.8, 0, 10)
    put('tea_set_01', -2.2, 2.8, .5, 30)
    for i, (x, y, r) in enumerate(((1.4, 3.6, 30), (3, 3.5, -30), (2.2, 4.3, 0))):
        put('chinese_armchair', x, y, 0, r)
    put('chinese_tea_table', 2.2, 3.2)
    put('tea_set_01', 2.2, 3.2, .5, -20)
    put('potted_plant_01', 0, 4.4, 0, 0, v=0)
    with at(-3.96, 4, 90):
        shelf(2.4, 2.2, .3, 5, ['jar', 'can'], WOOD())
    with at(3.96, 4, -90):
        shelf(2.4, 2.2, .3, 5, ['jar', 'can'], WOOD())
    with front():
        for x in (-3, 3):
            put('chinese_screen_panels', x, 1.5, 0, 12 * (1 if x < 0 else -1))
        for x in (-1.6, 1.4):
            put('chinese_console_table', x, .75, 0)
            for i in range(4):
                put(['ceramic_vase_01', 'ceramic_vase_03', 'antique_ceramic_vase_01', 'ceramic_vase_04'][i], x - .6 + i * .4, .75, .66, 40 * i)
        put('chinese_stool', 0, 1.1)
        put('potted_plant_02', 0, .8, .0, 0, v=1)
        light(0, .8, 3.1, .1, (1, .75, .5), 60)


def books():
    shell(photo('wood_floor', 2.4, (.85, .75, .65)), mat((.42, .5, .46), .85), base=WOOD())
    m = PALE()
    with at(0, 5.98):
        shelf(7.7, 2.9, .3, 8, ['book'], m)
    for s in (-1, 1):
        with at(s * 3.98, 3.8, -90 * s):
            shelf(4.2, 2.6, .3, 7, ['book'], m)
    for x in (-1.9, 1.9):
        with at(x, 4.3):
            gondola(1.8, 1.5, ('book',), m)
    for x, y in ((0, 3), (0, 4.4)):
        box(x, y, .7, 1.5, .9, .04, WOOD())
        for i in (-1, 1):
            for j in (-1, 1):
                box(x + i * .68, y + j * .38, 0, .06, .06, .7, WOOD())
        for i in range(5):
            for j in range(3):
                for k in range(R.randint(1, 5)):
                    pack(x - .58 + i * .29, y - .28 + j * .28, .74 + k * .025, .17, .24, .024, 2, None, R.uniform(-5, 5))
        lamp(x, y, 2.3, .22, (1, .75, .48))
    spots(2.2, 7)
    spots(4.6, 7)
    with front():
        plinth(7.4, .9, .5, WOOD(), .8)
        for i in range(13):
            x = -3.3 + i * .55
            z = .5 + .14 * (i % 3)
            box(x, .85, .5, .24, .2, z - .5 + .01, WHITE())
            pack(x, .8, z, .18, .03, .26, 2, None, R.uniform(-8, 8))
            if i % 2:
                for k in range(4):
                    pack(x + .25, .55, .5 + k * .03, .17, .23, .029, 2, None, R.uniform(-9, 9))
        put('book_encyclopedia_set_01', -1.2, .6, .5)
        put('potted_plant_04', 3.4, .65, .5, 0, v=0)
        put('potted_plant_04', -3.5, .65, .5, 0, v=2)
        for x in (-2, 0, 2):
            light(x, .6, 3.1, .06, (1, .82, .6), 26)


def cafe():
    shell(photo('concrete_floor_02', 2.5), mat((.8, .76, .68), .85), sides=photo('brick_wall_10', 1.8, (1.7, 1.6, 1.5)), base=WOOD())
    with at(.8, 4.7):
        counter(5.2, .7, 1.05, photo('wood_floor', 1.5, (.95, .85, .7)), photo('marble_01', 1.4, rough=.15))
        till(1.9, 0, 1.05)
        for i in range(3):  # 蛋糕柜
            x = -1.6 + i * .75
            box(x, 0, 1.05, .74, .5, .03, STEEL())
            box(x, 0, 1.42, .74, .5, .015, STEEL())
            box(x, -.25, 1.05, .74, .008, .38, mat((.9, .95, .95), .02, glass=True), r=0)
            put(['carrot_cake', 'strawberry_chocolate_cake', 'croissant'][i], x - .17, 0, 1.09)
            put(['croissant', 'carrot_cake', 'hamburger_buns'][i], x + .17, 0, 1.09, 40)
        box(.75, 0, 1.05, .6, .5, .42, STEEL())
        box(.75, -.2, 1.12, .5, .2, .2, BLACK())
        for i in range(6):
            cyl(.55 + i * .08, 0, 1.47, .035, .09, WHITE(), 12)
    with at(.8, 5.97):
        shelf(5, 1.2, .25, 2, ['jar', 'can'], PALE(), False, 1.5, False) if False else None
    for z in (1.55, 2.0):
        box(.8, 5.85, z, 5, .26, .035, PALE())
        for i in range(24):
            cyl(-1.55 + i * .2, 5.84, z + .035, .04, .1, [WHITE(), mat((.1, .25, .28), .3), mat((.7, .4, .2), .4)][i % 3], 12)
    quad(-.4, 5.94, 2.5, 2.2, .75, board('cafe1', [(40, 20, 90, '手冲  三十二'), (40, 140, 90, '拿铁  二十八'), (40, 260, 90, '可颂  十八')], w=1100, h=380))
    quad(2.1, 5.94, 2.5, 2.2, .75, board('cafe2', [(40, 20, 90, '柠檬挞  二十六'), (40, 140, 90, '胡萝卜蛋糕'), (40, 260, 90, '今日豆子：深海')], w=1100, h=380))
    for i in range(5):
        lamp(-1.2 + i, 4.6, 2.3, .16)
    table(-2.6, 3.9, 'GreenChair_01', 2, 20)
    table(-.6, 3., 'GreenChair_01', 2, 100)
    table(2.2, 2.9, 'GreenChair_01', 2, 60)
    put('sofa_02', -3.3, 5.2, 0, 60)
    put('pachira_aquatica_01', 3.6, 5.4, 0, 0, v=0)
    for i in range(3):
        frame(-3.97, 2.8 + i, 1.5, .6, .8, 90, 2)
    with front():
        box(0, .5, .98, 7.4, .42, .045, WOOD())
        for i in range(7):
            put('bar_chair_round_01', -3.1 + i * 1.03, 1.05, 0, R.uniform(0, 90))
        for x in (-3.4, -1.1, 1.1, 3.4):
            box(x, .5, 0, .05, .3, .98, BLACK())
        put('classic_laptop', -2, .55, 1.03, 170, .62, v=0)
        for i in range(5):
            cyl(-3 + i * 1.5, .52, 1.026, .04, .09, WHITE(), 14)
        put('potted_plant_04', .4, .5, 1.03, v=1)
        put('CoffeeCart_01', 2.9, 1.4, 0, 10, .8, v=0) if False else None
        for i in range(4):
            lamp(-2.8 + i * 1.9, .75, 2.45, .2)


def bar():
    shell(photo('wood_floor', 2.2, (.42, .3, .24)), mat((.07, .1, .1), .7), mat((.05, .05, .055), .9), sides=photo('brick_wall_10', 1.8, (.5, .4, .38)))
    with at(0, 4.6):
        counter(6.2, .6, 1.12, WOOD(), photo('wood_floor', 1.2, (.5, .32, .2), .2))
    with at(0, 5.97):
        shelf(6, 2.6, .3, 5, ['bottle'], WOOD(), z0=1.1)
    for i in range(6):
        light(-2.6 + i * 1.05, 5.7, 1.25, .05, (1, .55, .2), 14)
    for i in range(7):
        put('metal_stool_01', -2.7 + i * .9, 4., 0, 20 * i)
        lamp(-2.7 + i * .9, 4.5, 2.25, .13, (1, .55, .22), 20)
    for i in range(8):
        cyl(-2.4 + i * .3, 4.7, 1.12, .012, .3, BRASS(), 10)
    for x, r in ((-2.8, 0), (0, 40), (2.8, 80)):
        table(x, 2.7, 'WoodenChair_01' if False else 'dining_chair_02', 3, r, things=('brass_vase_03',))
        lamp(x, 2.7, 2.2, .18, (1, .5, .2), 18)
    put('dartboard', -3.95, 3.6, 1.5, 90) if os.path.isdir(os.path.join(ROOT, 'ph', 'dartboard')) else None
    quad(0, 5.9, 2.85, 2.2, .5, board('neon', [(60, 10, 200, '夜  航')], '#050507', '#ff4d6d', 700, 230, 6.))
    light(0, 5.5, 2.95, .2, (1, .2, .32), 45)
    with front():
        for x in (-2.7, 0, 2.7):
            put('wine_barrel_01', x, .95, 0, 0, v=0)
            for s in (-1, 1):
                put('metal_stool_01', x + s * .68, 1.05, 0, 40)
            put('wine_bottles_01', x, .95, .88, 0, v=int(x) + 3)
            cyl(x + .2, .85, .88, .035, .13, mat((.8, .5, .12), .1, coat=1), 14)
            lamp(x, .95, 2.35, .16, (1, .55, .22), 20)
        put('wooden_lantern_01', -1.4, .6, 0, 0, v=0)
        put('wooden_barrels_01', 3.7, 1.7, 0, 0, .8, v=0)


def clothes():
    shell(photo('concrete_floor_02', 2.5, (1.1, 1.08, 1.05)), mat((.8, .78, .74), .85), base=WHITE())
    for y in (2.3, 4.4):
        spots(y, 8, watt=30)
    P = ['#e9e2d0', '#20262b', '#3d5a80', '#b9a789', '#7a1f3d', '#8ab17d', '#f3f3ee', '#c8553d']
    for s in (-1, 1):
        for y in (3.1, 4.9):
            with at(s * 3.65, y, 90 * s):
                rack(1.6, 1.75, P, (0, 2), False)
                rack(1.6, .95, P, (0,), False)
        box(s * 3.97, 4, 2.2, .3, 3.8, .04, PALE())
        for i in range(8):
            folded(s * 3.85, 2.4 + i * .45, 2.24, 4)
    with at(0, 5.6):
        rack(4.6, 1.8, P, (1, 2), False)
    for i in range(5):
        frame(-2 + i, 5.97, 2.3, .7, .9, 0, 4, PALE())
    for x in (-1.3, 1.3):
        box(x, 3.6, 0, 1.4, .8, .78, PALE())
        for i in range(4):
            for j in range(2):
                folded(x - .5 + i * .33, 3.42 + j * .36, .78, R.randint(3, 7))
    with at(0, 4.9):
        counter(1.8, .55, 1., PALE(), WHITE())
        till(.3, 0, 1.)
    with front():
        plinth(7.4, 1.2, .3, PALE(), .8)
        for i, k in enumerate(('f1', 'm2', 'f3', 'm4', 'f2')):
            person(k, -2.8 + i * 1.4, .8, [15, -10, 5, -15, 20][i], .3, P[i:] + P[:i])
        for i in range(4):
            box(-2.1 + i * 1.4, .7, .3, .35, .35, .25 + .2 * (i % 2), WHITE())
            folded(-2.1 + i * 1.4, .7, .55 + .2 * (i % 2), 3)
        for i in range(5):
            light(-2.8 + i * 1.4, .5, 3.2, .05, (1, .86, .7), 34)


def pharmacy():
    shell(photo('floor_tiles_02', 1.8), mat((.82, .86, .84), .7), base=WHITE())
    for x in (-2.6, 0, 2.6):
        for y in (1.4, 3.2, 4.8):
            panel(x, y, 1.2, .55, (.94, .98, 1), 9, 55)
    with at(0, 5.98):
        shelf(7.6, 2.5, .34, 7, ['pill'], WHITE())
    for s in (-1, 1):
        with at(s * 3.98, 3.6, -90 * s):
            shelf(4.2, 2.1, .34, 6, ['pill', 'pill', 'bottle'], WHITE())
    with at(0, 4.5):
        counter(4.6, .6, 1., WHITE(), mat((.75, .8, .8), .2))
        till(1.4, 0, 1.)
        till(-1.4, 0, 1.)
        for i in range(8):
            pack(-.9 + i * .22, -.12, 1., .14, .1, .16, 3)
    quad(0, 5.6, 2.75, 3, .42, board('rx', [(120, 14, 120, '处方  配药  咨询')], '#0f7a5a', '#ffffff', 1100, 154, 1.6))
    for x in (-1.6, 1.6):
        with at(x, 2.9):
            gondola(1.6, 1.35, ('pill', 'pill', 'jar'))
    with front():
        for i in range(4):
            x = -2.8 + i * 1.86
            box(x, .85, 0, 1.4, .5, .5, WHITE())
            for l in range(3):
                for k in range(7 - l * 2):
                    pack(x - .57 + l * .19 + k * .19, .8, .5 + l * .22, .17, .14, .21, 3)
        g = mat((.05, .8, .4), .4, emit=5)
        for w, h in ((.62, .2), (.2, .62)):
            box(3.55, .5, 2.6 - h / 2, w, .06, h, g)
        light(3.4, .7, 2.5, .1, (.2, 1, .5), 14)


def barber():
    shell(photo('floor_tiles_06', 1.6), mat((.2, .32, .32), .7), mat((.72, .72, .7), .8), base=WHITE())
    for i in range(4):
        y = 2.6 + i * .9
    for i in range(4):
        x = -2.7 + i * 1.8
        put('BarberShopChair_01', x, 4.5, 0, 180 + R.uniform(-20, 20))
        box(x, 5.75, .85, 1.3, .4, .05, photo('marble_01', 1.2, rough=.2))
        box(x, 5.8, .2, 1.1, .3, .65, WOOD())
        box(x, 5.97, 1.15, 1.0, .04, 1.3, BLACK())
        box(x, 5.95, 1.19, .92, .02, 1.22, mat((.9, .9, .9), .02, 1.))
        for s in (-1, 1):
            cyl(x + s * .56, 5.9, 1.4, .025, .8, mat((1, .85, .62), .5, emit=9), 12)
        light(x, 5.6, 1.9, .2, (1, .85, .65), 26)
        for k in range(5):
            bottle(x - .45 + k * .1, 5.75, .9, .03, .2, mat([(.1, .3, .4), (.5, .2, .05), (.6, .6, .55)][k % 3], .1, coat=.5), cell())
    for i in range(3):
        panel(-2.5 + i * 2.5, 2.8, 1.2, .3)
    put('Sofa_01', -3.35, 2.9, 0, 90)
    put('potted_plant_01', 3.5, 3., 0, 0, v=1)
    for i in range(3):
        frame(3.97, 3 + i * .9, 1.4, .6, .8, -90, 2)
        frame(-3.97, 2.6 + i * .9, 1.4, .6, .8, 90, 2)
    with front():
        for i in range(4):
            put('modern_arm_chair_01' if i % 3 else 'mid_century_lounge_chair', -2.9 + i * 1.95, 1.1, 0, R.uniform(150, 210))
        put('side_table_01', -1.9, 1.1)
        put('coffee_table_round_01', 1., .8, 0, 0, .55) if False else None
        put('side_table_tall_01', 1.95, .8)
        put('potted_plant_04', 1.95, .8, .76, 0, v=3)
        cyl(3.65, .5, 1.3, .1, .9, picture('pole', pole(), .3, 1.2), 24)
        for z in (1.2, 2.2):
            cyl(3.65, .5, z, .12, .1, STEEL(), 24)


def pole():
    im = Image.new('RGB', (256, 256), '#f4f4f0')
    d = ImageDraw.Draw(im)
    for i in range(-4, 8):
        d.polygon([(0, i * 64), (256, i * 64 - 128), (256, i * 64 - 106), (0, i * 64 + 22)], fill=['#c02020', '#204a9a'][i % 2])
    return im


def records():
    shell(photo('wood_floor', 2.2, (.55, .42, .34)), mat((.26, .1, .09), .8), mat((.08, .08, .085), .9))
    for y in (2.4, 4.4):
        spots(y, 7, (1, .78, .55), 26)
    for i in range(9):
        for j in range(3):
            quad(-3.5 + i * .87, 5.96, 1.1 + j * .7, .6, .6, LAB(2), 0, cell())
    for s in (-1, 1):
        for i in range(5):
            for j in range(3):
                quad(s * 3.96, 2.4 + i * .75, 1.1 + j * .7, .58, .58, LAB(2), -90 * s, cell())
    for x in (-2.6, 0, 2.6):
        for y in (3.1, 4.7):
            box(x, y, .15, 1.7, .75, .55, PALE())
            for i in range(5):
                u = cell()
                for k in range(14):
                    if k % 5 == 0:
                        u = cell()
                    pack(x - .66 + i * .33, y - .3 + k * .043, .55, .3, .006, .31, 2, u, R.uniform(-1.5, 1.5))
    with front():
        plinth(7.4, .9, .55, BLACK(), .8)
        for i, (n, h) in enumerate((('boombox', .42), ('cassette_player', .3), ('Television_01', .5), ('ClassicConsole_01', None), ('portable_cassette_player', .2), ('vintage_video_camera', .25), ('Ukulele_01', .6))):
            if h:
                put(n, -3.3 + i * 1.05, .8, .55, R.uniform(-20, 20), h=h)
        for i in range(8):
            pack(-3.2 + i * .9, 1.12, .55 + (i % 2) * .1, .32, .02, .32, 2, None, R.uniform(-10, 10))
        quad(.0, 1.3, 1.9, 2.6, .55, board('neon2', [(40, 10, 170, 'RECORDS')], '#060608', '#38e1ff', 860, 230, 6.))
        light(0, 1., 2.2, .2, (.25, .8, 1), 35)


def lobby():
    shell(photo('marble_01', 2.6, rough=.12), photo('wood_floor', 2.5, (.8, .62, .45)), mat((.7, .69, .66), .8), sides=mat((.75, .72, .66), .8))
    for x in (-2.4, 0, 2.4):
        for y in (1.8, 4):
            panel(x, y, 1., 1., (1, .86, .68), 6, 70)
    with at(0, 4.6):
        counter(3.2, .7, 1.1, photo('marble_01', 1.5, (.35, .32, .3), .2), BRASS())
        till(-.8, .1, 1.1)
        put('desk_lamp_arm_01', 1.2, 0, 1.1, 180, .6)
        put('ceramic_vase_01', .4, 0, 1.1)
    for i in range(5):
        for j in range(4):
            box(-1. + i * .5, 5.95, 1.35 + j * .32, .46, .08, .28, WOOD())
            cyl(-1. + i * .5, 5.9, 1.5 + j * .32, .015, .03, BRASS(), 10, 'X')
    put('vintage_grandfather_clock_01', -2.4, 5.65, v=0)
    put('vintage_suitcase', 2.5, 4.4, 0, 20, v=0)
    put('sofa_03', -2.7, 3.2, 0, 60)
    put('CoffeeTable_01', -1.7, 2.7, 0, 60, .8)
    put('pachira_aquatica_01', 3.4, 5.3, 0, v=1)
    for s in (-1, 1):
        for i in range(2):
            frame(s * 3.97, 2.8 + i * 1.6, 1.3, 1.1, .8, -90 * s, 2, BRASS())
    put('Chandelier_02', 0, 3, 2.62)
    light(0, 3, 2.5, .2, (1, .75, .5), 80)
    with front():
        put('ArmChair_01', -2.9, 1.3, 0, 200)
        put('ArmChair_01', 2.9, 1.3, 0, 160)
        put('side_table_01', -2., 1.4)
        put('fancy_picture_frame_01', -2, 1.35, .55, v=0, h=.3)
        put('potted_plant_01', 3.6, .7, 0, v=2)
        put('potted_plant_01', -3.6, .7, 0, v=0)
        put('modern_coffee_table_01', 1.5, 1.2, 0, 90)
        put('anthurium_botany_01', 1.5, 1.2, .39, v=0, h=.42)


def florist():
    shell(photo('concrete_floor_02', 2.2, (.9, .95, .9)), mat((.62, .74, .64), .85), base=WOOD())
    for y in (2.2, 4.3):
        spots(y, 7)
    P = [('fern_02', 4), ('anthurium_botany_01', 6), ('potted_plant_01', 4), ('potted_plant_02', 3), ('potted_plant_04', 4), ('pachira_aquatica_01', 8)]
    for l in range(4):
        box(0, 5.75, .5 + l * .62, 7.4, .42, .035, PALE())
        for i in range(13):
            n, k = P[(i * 3 + l) % 5]
            put(n, -3.4 + i * .57, 5.72, .535 + l * .62, R.uniform(0, 360), v=i % k, h=R.uniform(.35, .55))
            if n in ('fern_02', 'anthurium_botany_01'):
                put('planter_pot_clay', -3.4 + i * .57, 5.72, .535 + l * .62, h=.2)
    for s in (-1, 1):
        for i in range(4):
            put('pachira_aquatica_01', s * 3.5, 2.6 + i * .8, 0, 60 * i, v=i + (s > 0) * 4)
    box(0, 4.2, 0, 2.6, .8, .9, WOOD())
    for i in range(6):
        k = R.choice([(.9, .2, .3), (1, .8, .2), (.9, .9, .85), (.7, .3, .8), (1, .45, .2)])
        bunch(-1.1 + i * .44, 4.2, .9, k)
    put('watering_can_metal_01', .9, 3.8, .9)
    with front():
        for t, (y, z) in enumerate(((.5, 0), (.95, .32), (1.4, .64))):
            if z:
                box(0, y, 0, 7.2, .44, z, PALE())
            for i in range(14):
                x = -3.35 + i * .515
                if (i + t) % 3:
                    k = [(.85, .08, .15), (1, .75, .12), (.92, .9, .86), (.55, .2, .75), (1, .4, .15), (.95, .5, .6)][(i * 5 + t) % 6]
                    bunch(x, y, z, k)
                else:
                    put(P[(i + t) % 5][0], x, y, z, 50 * i, v=i % P[(i + t) % 5][1], h=.5)
        for i in range(4):
            put('fern_02', -3 + i * 2, .9, 2.5, 0, v=i, h=.4)
            cyl(-3 + i * 2, .9, 2.75, .004, .75, BLACK(), 5)


def bunch(x, y, z, col):  # 一桶切花
    lathe(x, y, z, [(0, 0), (.09, 0), (.125, .28), (.115, .28), (.1, .05)], mat((.5, .52, .52), .4, .8), 18)
    m, g = mat(col, .6), mat((.07, .2, .04), .7)
    for i in range(22):
        a, r = R.uniform(0, 6.28), math.sqrt(R.random()) * .17
        px, py, pz = x + r * math.cos(a), y + r * math.sin(a), z + .5 + R.uniform(0, .14) - r * .5
        petal(px, py, pz, R.uniform(.03, .045), m)
        q = Vector((px, py, pz)) - Vector((x, y, z + .2))
        M = Matrix.Translation((x, y, z + .2)) @ q.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        if 'stem' not in CACHE:
            k = 5
            V = [(.004 * math.cos(t * 6.283 / k), .004 * math.sin(t * 6.283 / k), h) for h in (0, 1) for t in range(k)]
            V += [(0, 0, .55), (.05, .02, .72), (.01, .0, .86), (0, 0, .4), (-.05, .02, .6), (-.01, 0, .72)]
            me = bpy.data.meshes.new('s')
            me.from_pydata(V, [], [(t, (t + 1) % k, k + (t + 1) % k, k + t) for t in range(k)] + [(10, 11, 12), (13, 14, 15)])
            me.materials.append(g)
            CACHE['stem'] = me
        link(CACHE['stem'], STACK[-1] @ M @ Matrix.Diagonal((1.6, 1.6, q.length, 1)))


def petal(x, y, z, r, m):
    k = 'pet' + m.name
    if k not in CACHE:
        V, F = [], []
        for l, (n, a, b) in enumerate(((5, .35, .9), (7, .75, .7), (8, 1.05, .35))):
            for i in range(n):
                t = 6.283 * (i + l * .5) / n
                d, e = Vector((math.cos(t), math.sin(t), 0)), Vector((-math.sin(t), math.cos(t), 0))
                q = len(V)
                V += [Vector((0, 0, 0)), d * a * .7 - e * .38 + Vector((0, 0, b * .7)), d * a * 1.1 + Vector((0, 0, b)), d * a * .7 + e * .38 + Vector((0, 0, b * .7))]
                F.append((q, q + 1, q + 2, q + 3))
        me = bpy.data.meshes.new('f')
        me.from_pydata(V, [], F)
        me.materials.append(m)
        me.shade_smooth()
        CACHE[k] = me
    link(CACHE[k], STACK[-1] @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(R.uniform(0, 6), 4, 'Z') @ Matrix.Rotation(R.uniform(-.4, .5), 4, 'X') @ Matrix.Scale(r, 4))


def hardware():
    shell(photo('concrete_floor_02', 2.4), mat((.62, .6, .54), .85))
    for x in (-2.4, 0, 2.4):
        for y in (1.8, 4):
            panel(x, y, 1.3, .3, (.98, .98, 1), 10, 60)
    m = mat((.18, .24, .3), .5, .3)
    with at(0, 5.98):
        shelf(7.6, 2.6, .42, 6, ['box', 'can', 'jar'], m)
    for i, x in enumerate((-3.2, -1.9, 1.9, 3.2)):
        put('steel_frame_shelves_03', 0, 0, v=0) if False else None
    for s in (-1, 1):
        with at(s * 3.98, 3.7, -90 * s):
            shelf(4, 2.2, .4, 5, ['can', 'box'], m)
    put('metal_tool_chest', -1.5, 4.2, 0, 10)
    put('tool_cart', .1, 3.6, 0, 80)
    put('industrial_storage_cart', 1.8, 4, 0, 0, .8)
    put('ladder_sectioned_01', 2.9, 5.3, 0, 0, v=0, tilt=-10)
    put('hand_truck', -2.8, 4.6, 0, 40)
    with at(-2.2, 2.7):
        counter(1.8, .6, 1., m, WOOD())
        till(0, 0, 1.)
    with front():
        plinth(7.4, .8, .5, WOOD(), .75)
        for i, (n, h) in enumerate((('metal_toolbox', .3), ('Drill_01', .2), ('oil_tin', .24), ('spray_paint_bottles', .23), ('multi_cleaner_5_litre', .32), ('rubber_boots', .37), ('watering_can_metal_01', .3), ('cleaner_tin_01', .14), ('all_purpose_cleaner', .32), ('metal_toolbox', .3), ('spray_paint_bottles', .23), ('Drill_01', .2))):
            put(n, -3.3 + i * .6, .7 + (i % 2) * .18, .5, R.uniform(-25, 25), h=h, v=i % 2)
        for i in range(3):
            put('plastic_crate_02' if i % 2 else 'wooden_crate_01', -2.4 + i * 2.3, 1.45, 0, 10 * i, v=0)
        for i in range(9):
            for k in range(R.randint(1, 3)):
                drum(-3.4 + i * .8, .98, .5 + k * .18, .085, .18, 0, cell())


def antiques():
    shell(photo('herringbone_parquet', 2.2, (.6, .45, .35)), mat((.12, .2, .17), .8), base=WOOD())
    put('vintage_cabinet_01', -2.4, 5.6, v=None)
    put('GothicCabinet_01', 1.2, 5.4)
    put('vintage_grandfather_clock_01', 3.2, 5.7, v=0)
    put('ClassicConsole_01', -.6, 5.65)
    for i in range(7):
        put(['hanging_picture_frame_01', 'hanging_picture_frame_02', 'fancy_picture_frame_01', 'ornate_mirror_01', 'hanging_picture_frame_03', 'fancy_picture_frame_02', 'hanging_picture_frame_01'][i], -3.4 + i * 1.1, 5.95, 2.45 + .1 * (i % 2), v=0)
    for s in (-1, 1):
        for i in range(4):
            put(['hanging_picture_frame_02', 'ornate_mirror_01', 'hanging_picture_frame_01', 'fancy_picture_frame_02'][i], s * 3.95, 2.4 + i * .9, 1.5, -90 * s, v=0)
    put('chinese_commode', -3.2, 3.6, 0, 90, .55)
    put('Rockingchair_01', 1, 3.8, 0, 20) if os.path.isdir(os.path.join(ROOT, 'ph', 'Rockingchair_01')) else put('ArmChair_01', 1, 3.8, 0, 20)
    put('round_wooden_table_01', -.8, 3.6, 0, 0, .8, v=0)
    put('marble_bust_01', -.8, 3.6, .8)
    put('treasure_chest', 2.8, 3.4, 0, -40)
    for x in (-2, 2):
        put('Chandelier_02', x, 3.4, 2.65)
        light(x, 3.4, 2.55, .2, (1, .7, .42), 85)
    with front():
        for i, (n, x, r) in enumerate((('WoodenTable_03', -2.8, 0), ('CoffeeTable_01', 0, 0), ('side_table_tall_01', 1.5, 0), ('painted_wooden_cabinet', 2.8, 0))):
            s = put(n, x, .95, 0, r, v=0 if n == 'WoodenTable_03' else None)
            for k, t in enumerate([('brass_vase_01', 'Camera_01', 'vintage_electric_kettle'), ('concrete_cat_statue', 'marble_bust_01', 'brass_pot_01'), ('ceramic_vase_01',), ('Television_01', 'vintage_telephone_wall_clock')][i]):
                put(t, x + (k - .5 * (3 if i < 2 else i - 2)) * .42 + .2, .9, s.z, 20 * k)
        put('GreenChair_01', -1.4, 1.1, 0, 160)
        put('vintage_suitcase', 1.7, 1.6, 0, v=0)
        for x in (-2, 0.6, 3):
            light(x, .7, 3.1, .06, (1, .78, .5), 34)


def laundry():
    shell(photo('floor_tiles_02', 1.5), mat((.55, .74, .78), .7), base=WHITE())
    for x in (-2.6, 0, 2.6):
        for y in (1.6, 3.9):
            panel(x, y, 1.4, .4, (.95, .98, 1), 10, 62)
    for i in range(10):
        washer(-3.4 + i * .76, 5.6, 0, i % 3 == 0)
        washer(-3.4 + i * .76, 5.6, 1.02, i % 4 == 1)
    for s in (-1, 1):
        for i in range(4):
            with at(s * 3.62, 2.7 + i * .75, -90 * s):
                washer(0, 0, 0, i == 2)
                box(0, 0, 1.02, .7, .72, .05, WHITE())
    for x in (-1.2, 1.2):
        box(x, 3.7, .8, 1.9, .8, .05, WHITE())
        for s in (-1, 1):
            box(x + s * .8, 3.7, 0, .06, .6, .8, STEEL())
        for i in range(4):
            folded(x - .7 + i * .42, 3.7, .85, R.randint(2, 6))
        put('wicker_basket_01', x, 4.2, 0)
    quad(0, 5.2, 2.7, 4, .5, board('wash', [(60, 16, 130, '自助洗衣  二十四小时')], '#1d5c8f', '#ffffff', 1500, 190, 1.6))
    with front():
        for i in range(7):
            put('plastic_monobloc_chair_01', -3.1 + i * 1.03, 1.1, 0, 180 + R.uniform(-8, 8))
        put('potted_plant_01', 3.7, .6, 0, v=0)
        put('wicker_basket_02', -3.7, .6, 0, v=0, h=.4)
        for i in range(6):
            folded(-3.7, .6, .3, 4)


def arcade():
    shell(photo('dirty_carpet', 1.6, (.35, .25, .6)), mat((.05, .03, .1), .7), mat((.03, .03, .04), .9))
    cs = [(.5, .04, .06), (.04, .12, .5), (.4, .3, .02), (.03, .35, .3), (.3, .03, .4), (.02, .02, .03)]
    for i in range(9):
        cabinet_arcade(-3.4 + i * .85, 5.5, 0, i % 8, cs[i % 6])
    for s in (-1, 1):
        for i in range(4):
            cabinet_arcade(s * 3.55, 2.5 + i * .85, 90 * -s, (i * 3 + 2) % 8, cs[(i + 2) % 6])
    for s in (0, 180):
        for i in range(4):
            cabinet_arcade(-1.3 + i * .85, 3.6 + (.32 if s else -.32) * -1, s, (i * 5 + s) % 8, cs[(i + 4) % 6])
    for i in range(5):
        put('metal_stool_01', -1.3 + i * .85, 2.55, 0, 0, .8)
    for i, c in enumerate(((1, .1, .5), (.1, .8, 1), (.7, .2, 1))):
        box(0, 5.97, 2.5 + i * .12, 7.8, .03, .03, mat(c, .5, emit=12), r=0)
        light(-2.5 + i * 2.5, 4, 3.1, .3, c, 130)
        light(-2.5 + i * 2.5, 1.8, 3.1, .3, (.6, .5, 1), 60)
    with front():
        for i in range(3):  # 抓娃娃机
            x = -2.6 + i * 2.6
            c = [(1, .35, .6), (.3, .75, 1), (1, .8, .25)][i]
            box(x, 1., 0, 1, .9, .85, mat(c, .4, coat=.3))
            box(x, 1., 1.9, 1, .9, .28, mat(c, .4, emit=2.2))
            for a in (-1, 1):
                for b in (-1, 1):
                    box(x + a * .48, 1 + b * .43, .85, .04, .04, 1.05, WHITE())
            box(x, 1.42, .85, .92, .02, 1.05, mat((.9, .9, .95), .4))
            for k in range(26):
                n = ['rubber_duck_toy', 'football', 'throw_pillows_01'][k % 3]
                put(n, x + R.uniform(-.36, .36), 1 + R.uniform(-.3, .3), .86 + .12 * (k // 13), R.uniform(0, 360), v=0, h=.17)
            cyl(x, 1., 1.45, .02, .45, STEEL(), 8)
            light(x, .95, 1.84, .1, (1, .95, .9), 12)


SHOPS = [grocery, noodle, tea, books, cafe, bar, clothes, pharmacy, barber, records, lobby, florist, hardware, antiques, laundry, arcade]


# ---- 楼上的房间 ----
def flat(floor=None, wall=None):
    shell(floor or photo('wood_floor', 2.2, (.9, .8, .7)), mat(wall or (.72, .68, .6), .9), base=WHITE())


def bulb(x=0, y=2.2, name='modern_ceiling_lamp_01', col=(1, .74, .46), w=95, z=2.0):
    put(name, x, y, z)
    light(x, y, z + .12, .14, col, w)


def living1():
    flat()
    bulb()
    put('sofa_03', -.1, 4.0, 0, 0, .9)
    frame(-.1, 4.58, 1.55, 1.2, .8)
    put('CoffeeTable_01', -.1, 2.7)
    put('potted_plant_01', 1.35, 3.9, 0, v=0)
    put('vintage_grandfather_clock_01', -1.5, 3.2, 0, 90, v=0)
    put('television_02', 1.4, 2.2, .55, -90)
    put('side_table_01', 1.4, 2.2, 0, -90)
    curtain(-1.4, .55, 2.7, (.5, .3, .2))
    curtain(1.4, .55, 2.7, (.5, .3, .2))


def living2():
    flat(photo('herringbone_parquet', 2), (.3, .4, .42))
    bulb(name='hanging_industrial_lamp', z=1.55)
    put('sofa_02', .2, 3.9, 0, 0, 1.1)
    put('throw_pillows_01', .2, 3.8, .42, v=0)
    for i in range(3):
        frame(-.6 + i * .75, 4.58, 1.45, .55, .75)
    put('modern_coffee_table_02', .1, 2.6, 0, 0, .8)
    put('mid_century_lounge_chair', -1., 2.1, 0, 120, .9)
    with at(1.69, 3, -90):
        shelf(1.8, 2.1, .28, 6, ['book', 'book', 'jar'], PALE())
    put('pachira_aquatica_01', -1.35, 4, 0, v=0)


def living3():
    flat(photo('laminate_floor_02', 2), (.78, .7, .56))
    bulb(name='lantern_chandelier_01', z=1.95)
    put('Sofa_01', -1.2, 2.9, 0, 90)
    put('modern_wooden_cabinet', .2, 4.3, 0, 0, .9)
    put('Television_01', .2, 4.25, .6)
    for i in range(5):
        put(['ceramic_vase_01', 'brass_vase_01', 'ceramic_vase_03', 'mantel', 'potted_plant_04'][i], -.75 + i * .5, 4.3, .61, v=0) if i != 3 else None
    frame(-.6, 4.58, 1.7, .5, .7)
    frame(.9, 4.58, 1.6, .8, .6)
    put('ArmChair_01', 1.15, 2.6, 0, -100)
    curtain(-1.45, .4, 2.7, (.72, .68, .58))
    curtain(1.45, .4, 2.7, (.72, .68, .58))


def living4():
    flat(photo('diagonal_parquet', 2), (.62, .36, .28))
    bulb(name='Chandelier_02', z=1.98)
    put('chinese_sofa', 0, 4.05, 0, 0, .95)
    put('chinese_tea_table', 0, 2.9)
    put('tea_set_01', 0, 2.9, .5)
    put('chinese_cabinet', -1.4, 3., 0, 90, .85)
    for i in range(2):
        frame(-.55 + i * 1.1, 4.58, 1.3, .7, 1.1, 0, 2, WOOD())
    put('potted_plant_02', 1.35, 3.7, 0, v=0)


def bed1():
    flat(None, (.52, .56, .6))
    bulb(w=60)
    put('GothicBed_01', .1, 3.5, 0, 180)
    put('ClassicNightstand_01', 1.3, 4.3) if os.path.isdir(os.path.join(ROOT, 'ph', 'ClassicNightstand_01')) else put('side_table_01', 1.35, 4.3)
    put('desk_lamp_arm_01', 1.35, 4.3, .55, 180, .5)
    light(1.3, 4.1, 1.05, .08, (1, .6, .3), 14)
    put('GothicCabinet_01', -1.35, 3., 0, 90, .75)
    frame(.1, 4.58, 1.85, .9, .5)
    curtain(-1.4, .6, 2.7, (.25, .3, .42))
    curtain(1.4, .6, 2.7, (.25, .3, .42))


def bed2():
    flat(photo('dirty_carpet', 1.6, (1.1, .9, .8)), (.76, .6, .55))
    bulb(name='lantern_chandelier_01', w=60, z=1.98)
    box(.2, 3.55, .0, 1.6, 2.0, .34, WOOD())
    box(.2, 3.55, .34, 1.54, 1.96, .2, mat((.8, .78, .74), .95), 0, .05)
    box(.2, 3.25, .5, 1.62, 1.4, .1, mat((.3, .12, .14), .95, bump=.4), 0, .05)
    for s in (-1, 1):
        box(.2 + s * .4, 4.3, .54, .62, .38, .15, mat((.82, .8, .76), .95, bump=.3), 0, .07)
    box(.2, 4.55, 0, 1.7, .08, 1.15, WOOD(), 0, .02)
    put('drawer_cabinet', -1.4, 3., 0, 90, .8, v=0)
    for i in range(6):
        frame(-.5 + (i % 3) * .55, 4.58, 1.45 + (i // 3) * .6, .4, .45)
    put('potted_plant_04', 1.4, 2., 0, v=1, h=.8)


def kitchen1():
    flat(photo('floor_tiles_02', 1.2), (.8, .78, .7))
    panel(0, 2.4, 1.1, .3, (1, .92, .78), 9, 80)
    for x, w in ((-1.15, 1.), (1.15, 1.)):
        box(x, 4.28, .08, w, .6, .82, mat((.12, .22, .2), .5))
        box(x, 4.26, .9, w + .04, .64, .04, photo('marble_01', 1, rough=.2))
    put('electric_stove', 0, 4.25, 0, 0, 1.12)
    box(0, 4.55, .94, 3.4, .03, .6, photo('floor_tiles_06', .8))
    for x in (-1.15, 1.15):
        box(x, 4.42, 1.6, 1.05, .34, .72, mat((.12, .22, .2), .5))
    for i, n in enumerate(('vintage_electric_kettle', 'vintage_microwave', 'brass_pot_01', 'jug_01')):
        put(n, [-1.4, -.85, .8, 1.3][i], 4.2, .94, 10 * i, h=[.3, .32, .25, .2][i])
    table(0, 2.5, 'painted_wooden_chair_01', 3, 20, things=('ceramic_vase_04', 'wooden_bowl_01'))


def kitchen2():
    flat(photo('laminate_floor_02', 2), (.85, .84, .8))
    for i in range(3):
        lamp(-.8 + i * .8, 2.4, 2.0, .14)
    box(0, 2.4, 0, 2.2, .8, .9, WHITE())
    box(0, 2.4, .9, 2.3, .9, .04, photo('marble_01', 1, rough=.2))
    for i in range(3):
        put('bar_chair_round_01', -.7 + i * .7, 1.6, 0, 0)
    box(0, 4.3, .08, 3.3, .56, .84, PALE())
    box(0, 4.28, .92, 3.36, .6, .04, WHITE())
    for z in (1.5, 1.95):
        box(0, 4.45, z, 3, .24, .03, PALE())
        for i in range(14):
            cyl(-1.35 + i * .2, 4.45, z + .03, .045, R.uniform(.08, .16), R.choice([WHITE(), mat((.1, .25, .28), .3), BRASS(), mat((.6, .3, .15), .4)]), 14)
    put('food_apple_01', 0, 2.4, .94)
    put('wooden_bowl_01', .3, 2.4, .94)
    put('potted_plant_04', -.7, 2.4, .94, v=0)
    light(0, 3.6, 2.7, .2, (1, .82, .6), 45)


def study():
    flat(None, (.2, .28, .24))
    bulb(w=60)
    with at(0, 4.58):
        shelf(3.2, 2.6, .3, 7, ['book'], WOOD())
    put('metal_office_desk', 0, 2.7, 0, 0, .8, v=0)
    put('desk_lamp_arm_01', .55, 2.7, .63, 0, .7)
    light(.4, 2.5, 1.2, .06, (1, .7, .4), 12)
    put('classic_laptop', 0, 2.7, .63, 0, .6, v=0)
    put('ArmChair_01', 0, 3.5, 0, 0, .95)


def dining():
    flat(photo('herringbone_parquet', 2), (.66, .7, .66))
    lamp(0, 2.8, 1.9, .3, (1, .72, .45), 14)
    light(0, 2.8, 1.6, .15, (1, .72, .45), 55)
    box(0, 2.8, .72, 1.7, .9, .05, WOOD())
    for i in (-1, 1):
        for j in (-1, 1):
            box(i * .75, 2.8 + j * .36, 0, .07, .07, .72, WOOD())
        for k in (-.4, .4):
            put('dining_chair_02', k, 2.8 + i * .75, 0, 180 if i < 0 else 0)
    put('ceramic_vase_02', 0, 2.8, .77)
    for k in (-.5, .5):
        put('wooden_bowl_01', k, 2.6, .77)
    put('painted_wooden_cabinet_02', -.9, 4.25, 0, 0, .85)
    frame(.7, 4.58, 1.3, .9, 1.1)
    put('potted_plant_01', 1.35, 4.1, 0, v=2)


def empty():  # 正在装修
    flat(photo('concrete_floor_02', 2), (.8, .79, .76))
    light(0, 2.4, 2.6, .05, (1, .85, .65), 90)
    cyl(0, 2.4, 2.6, .004, .3, BLACK(), 5)
    lathe(0, 2.4, 2.5, [(0, 0), (.03, .03), (.02, .1)], mat((1, .85, .65), .5, emit=20), 12)
    put('ladder_sectioned_01', .6, 3.9, 0, 20, v=0, tilt=-8)
    for i in range(5):
        put('wooden_crate_01' if i % 2 else 'plastic_crate_01', -1.2 + (i % 3) * .55, 4.1 - .4 * (i // 3), 0, 10 * i, v=0)
    for i in range(4):
        drum(-.3 + i * .22, 3.2, 0, .1, .2, 0, cell())


def desk(x, y, rot, seed):
    with at(x, y, rot):
        box(0, 0, .72, 1.4, .7, .03, WHITE())
        for s in (-1, 1):
            box(s * .66, 0, 0, .04, .6, .72, STEEL())
        box(0, .34, .75, 1.4, .02, .4, mat((.25, .33, .38), .95))
        for s in ((-.3, .3) if seed % 2 else (0,)):
            box(s, .16, .75, .2, .14, .015, BLACK())
            box(s, .2, .76, .04, .03, .14, BLACK())
            box(s, .18, .88, .54, .02, .32, BLACK())
            quad(s, .168, .895, .51, .29, picture(f'pc{seed % 4}', screen(seed % 4), .3, 1.6))
        box(0, -.12, .75, .4, .13, .02, BLACK())
        for k in range(3):
            pack(-.55, -.05 + .02 * k, .75 + k * .02, .21, .29, .02, 3)
        with at(R.uniform(-.1, .1), -.6, 180 + R.uniform(-30, 30)):
            box(0, 0, .45, .48, .46, .08, BLACK(), 0, .03)
            box(0, .22, .55, .44, .06, .52, BLACK(), 0, .025)
            cyl(0, 0, .1, .03, .35, STEEL(), 10)
            for k in range(5):
                box(.14 * math.cos(k * 1.256), .14 * math.sin(k * 1.256), .06, .28, .035, .03, STEEL(), k * 72)


def screen(i):
    r = random.Random(i)
    im = Image.new('RGB', (320, 180), ['#f4f6f8', '#10151c', '#f4f6f8', '#1a2740'][i])
    d = ImageDraw.Draw(im)
    for k in range(12):
        d.rectangle([12, 14 + k * 13, r.randint(60, 300), 20 + k * 13], fill=['#7a8894', '#5fb58a', '#3d6fb0', '#c8a14a'][(k // 3 + i) % 4])
    return im


def tiles():  # 办公室：格栅灯和方块吊顶
    W, H, D = ROOM
    for i in range(1, 6):
        box(0, i * D / 6, H - .012, W, .02, .012, mat((.5, .5, .5), .6), r=0)
    for i in range(-2, 3):
        box(i * W / 5, D / 2, H - .012, .02, D, .012, mat((.5, .5, .5), .6), r=0)


def office1():
    shell(photo('dirty_carpet', 2, (.55, .6, .68)), mat((.78, .78, .77), .9))
    tiles()
    for y in (1.2, 2.7, 4.1):
        for x in (-.95, .95):
            panel(x, y, 1.1, .5, (.92, .96, 1), 8, 40)
    for i, (x, y) in enumerate(((-.85, 1.5), (.85, 1.5), (-.85, 3.1), (.85, 3.1))):
        desk(x, y, 0 if i % 2 else 180, i)
    with at(0, 4.58):
        shelf(2.6, 1.9, .34, 5, ['book', 'pill'], WHITE())
    put('potted_plant_01', 1.45, 4.2, 0, v=0)


def office2():  # 会议室
    shell(photo('dirty_carpet', 2, (.4, .42, .46)), mat((.6, .64, .66), .9), sides=photo('wood_floor', 2, (.8, .65, .5)))
    tiles()
    for y in (1.4, 3.):
        panel(0, y, 1.8, .5, (1, .95, .88), 8, 65)
    box(0, 2.6, .72, 1.3, 2.4, .05, WOOD())
    box(0, 2.6, 0, .5, 1.6, .72, BLACK())
    for s in (-1, 1):
        for i in range(3):
            with at(s * .95, 1.8 + i * .8, 90 * s + 180):
                box(0, 0, .42, .48, .46, .06, BLACK(), 0, .03)
                box(0, .22, .5, .44, .05, .5, BLACK(), 0, .025)
                cyl(0, 0, .05, .03, .4, STEEL(), 10)
    box(0, 4.56, 1.1, 1.9, .04, 1.1, BLACK())
    quad(0, 4.53, 1.14, 1.82, 1.02, picture('pc3', screen(3), .3, 1.6))
    put('potted_plant_02', 1.35, 4.1, 0, v=1)


def office3():
    shell(photo('laminate_floor_02', 2), mat((.8, .8, .79), .9))
    for i in range(3):
        lamp(-1.1 + i * 1.1, 2.6, 2.3, .22, (1, .86, .68), 10)
        light(-1.1 + i * 1.1, 2.4, 2.7, .3, (1, .9, .76), 45)
    for i in range(3):
        desk(-.9 + (i % 2) * 1.7, 1.6 + i * .95, 90 if i % 2 else -90, i + 1)
    for i in range(6):
        frame(-1.2 + i * .48, 4.58, 1.3 + .3 * (i % 2), .38, .5)
    put('pachira_aquatica_01', -1.35, 4.1, 0, v=2)
    put('sofa_02', .5, 4.1, 0, 0, .9)


def office4():
    shell(photo('concrete_floor_02', 2), mat((.75, .77, .79), .9))
    tiles()
    for y in (1.3, 3.1):
        for x in (-.9, .9):
            panel(x, y, .55, 1.1, (.9, .95, 1), 8, 45)
    for i in range(5):
        with at(-1.69 if i < 3 else 1.69, 1.2 + (i % 3) * 1.15, 90 if i < 3 else -90):
            shelf(1.1, 2.1, .36, 5, ['pill', 'book'], mat((.4, .43, .45), .5, .3))
    desk(0, 3.6, 0, 1)
    desk(0, 1.9, 180, 2)


FLATS = [living1, living2, living3, living4, bed1, bed2, kitchen1, kitchen2, study, dining, empty, office1, office2, office3, office4, office1]
FLATS = FLATS[:15]


# ---- 渲染 ----
def setup():
    global ROOM
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for d in (LIB, CACHE, GAR, MATS, BUF):
        d.clear()
    OBJ.clear()
    s = C.scene
    import warnings
    warnings.simplefilter('ignore')
    if 'cycles' not in C.preferences.addons:
        bpy.ops.preferences.addon_enable(module='cycles')
    s.render.engine = 'CYCLES'
    p = C.preferences.addons['cycles'].preferences
    try:
        p.compute_device_type = 'METAL'
        p.get_devices()
        for d in p.devices:
            d.use = d.type != 'CPU'
        s.cycles.device = 'GPU'
    except TypeError:
        s.cycles.device = 'CPU'
    s.cycles.use_denoising = True
    s.cycles.max_bounces, s.cycles.diffuse_bounces, s.cycles.transparent_max_bounces = 8, 4, 12
    s.cycles.sample_clamp_indirect = 6
    s.render.film_transparent = True
    s.cycles.use_auto_tile, s.cycles.tile_size = True, 1024
    s.view_settings.view_transform = 'Raw'
    s.render.image_settings.file_format = 'OPEN_EXR'
    s.render.image_settings.color_mode = 'RGBA'
    s.render.image_settings.color_depth = '16'
    s.world = bpy.data.worlds.new('w')
    s.world.use_nodes = True
    s.world.node_tree.nodes['Background'].inputs[0].default_value = (.5, .6, .75, 1)
    s.world.node_tree.nodes['Background'].inputs[1].default_value = .12
    return s


def read(path):
    im = bpy.data.images.load(path)
    w, h = im.size
    a = np.empty(w * h * 4, 'f4')
    im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    return a.reshape(h, w, 4)[::-1]


def shoot(s, path, spp):
    s.cycles.samples = spp
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return read(path)


def bake(name, fn, dim, res, spp):
    global ROOM
    s = setup()
    ROOM = dim
    W, H, D = dim
    R.seed(name)
    fn()
    flush()
    for q in OBJ:
        s.collection.objects.link(q)
    cam = bpy.data.cameras.new('c')
    cam.sensor_fit, cam.sensor_width = 'HORIZONTAL', 32
    cam.lens = 32 * D / W  # 相机离玻璃 D 米，窗口正好填满画面
    cam.clip_start = D
    o = bpy.data.objects.new('c', cam)
    s.collection.objects.link(o)
    o.matrix_world = Matrix.Translation((0, -D, H / 2)) @ Matrix.Rotation(math.radians(90), 4, 'X')
    s.camera = o
    s.render.resolution_x, s.render.resolution_y = res
    s.render.pixel_aspect_x, s.render.pixel_aspect_y = 1, (H / res[1]) / (W / res[0])
    light(0, .02, H / 2, 0, (.75, .87, 1), W * H * 9, (W, H), False)  # 天光从窗户进来
    fr = [q for q in OBJ if q.get('front')]
    bk = [q for q in OBJ if not q.get('front')]
    ov = bpy.data.materials.new('z')
    ov.use_nodes = True
    nt = ov.node_tree
    nt.nodes.clear()
    g, sp, dv, em, ot = (node(nt, t) for t in ('ShaderNodeNewGeometry', 'ShaderNodeSeparateXYZ', 'ShaderNodeMath', 'ShaderNodeEmission', 'ShaderNodeOutputMaterial'))
    dv.operation = 'DIVIDE'
    dv.inputs[1].default_value = D
    nt.links.new(g.outputs['Position'], sp.inputs[0])
    nt.links.new(sp.outputs['Y'], dv.inputs[0])
    nt.links.new(dv.outputs[0], em.inputs['Color'])
    nt.links.new(em.outputs[0], ot.inputs['Surface'])
    out = []
    for i, (see, hide) in enumerate(((bk, fr), (fr, bk)) if fr else ((bk, fr),)):
        for q in see:
            q.visible_camera = True
        for q in hide:
            q.visible_camera = False
        s.view_layers[0].material_override = None
        s.cycles.use_denoising = True
        a = shoot(s, os.path.join(TMP, f'{name}_{i}c.exr'), spp)
        s.view_layers[0].material_override = ov
        s.cycles.use_denoising = False
        z = shoot(s, os.path.join(TMP, f'{name}_{i}z.exr'), 1)
        out.append((a, z))
    write(name, out, res)


def spread(c, m, n=10):  # 把颜色往透明处扩开，边缘不发黑
    c, m = c.copy(), m.copy()
    for _ in range(n):
        S, w = np.zeros_like(c), np.zeros(m.shape, 'f4')
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            k = np.roll(m, (dy, dx), (0, 1)).astype('f4')
            S += np.roll(c, (dy, dx), (0, 1)) * k[..., None]
            w += k
        g = ~m & (w > 0)
        c[g] = S[g] / w[g][:, None]
        m |= g
    return c


def write(name, out, res):
    """_a 颜色（线性值的一半再开方），_d 深度；近处陈列那层：0 表示空，0.25–1 是深度"""
    w, h = res
    a, z = out[0]
    b = a[..., :3]
    if len(out) > 1:
        k = out[1][0][..., 3:]
        b = b * (1 - k) + out[1][0][..., :3]
    g = b @ np.array([.3, .55, .15], 'f4')
    ex = np.clip(.30 / np.exp(np.log(g + .02).mean()), .6, 4) ** .85  # 每个房间调到差不多亮
    for i, (a, z) in enumerate(out):
        c, al, d = a[..., :3] * ex, a[..., 3], z[..., 0].clip(0, 1)
        if i:
            m = (al > .5) & (z[..., 3] > .5)
            c = c / np.maximum(al, .05)[..., None]
            c = spread(np.where(m[..., None], c, 0), m)
            d = np.where(m, .25 + .75 * d, 0)
        k = f'{OUT}/{name}{"bf"[i] if len(out) > 1 else ""}'
        Image.fromarray((np.sqrt((c * .5).clip(0, 1)) * 255 + .5).astype('u1')).save(k + '_a.webp', quality=94, method=5)
        Image.fromarray((np.repeat(d[..., None], 3, 2) * 255 + .5).astype('u1')).save(k + '_d.webp', lossless=True, method=5)  # 深度不能有损压缩


if __name__ == '__main__':
    os.makedirs(TMP, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    q = float(os.environ.get('Q', 1))
    J = [(f'r_{i}', f, SHOP, (int(2048 * q), int(896 * q)), int(220 * q)) for i, f in enumerate(SHOPS)] + [(f'h_{i}', f, FLAT, (int(1024 * q), int(896 * q)), int(200 * q)) for i, f in enumerate(FLATS)]
    want = sys.argv[1:]
    if want[:1] == ['pack']:  # 只把渲染好的 EXR 重新存成贴图
        for n, f, dim, res, spp in J:
            if want[1:] and n not in want:
                continue
            L = [i for i in (0, 1) if os.path.exists(os.path.join(TMP, f'{n}_{i}c.exr'))]
            write(n, [(read(os.path.join(TMP, f'{n}_{i}c.exr')), read(os.path.join(TMP, f'{n}_{i}z.exr'))) for i in L], res)
        sys.exit()
    import time
    for n, f, dim, res, spp in J:
        if not want or n in want or f.__name__ in want:
            t = time.time()
            bake(n, f, dim, res, spp)
            print(n, f.__name__, len(OBJ), '件', round(time.time() - t, 1), '秒', flush=True)
