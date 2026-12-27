"""超跑「彗尾」：改自 Khronos 示例库的 Car Concept（CC-BY 4.0，见 CREDITS.md）。
按部件对应到游戏的材质表，去掉所有商标和贴图，调整比例，分三级减面；轮子单独存成 wheel3。"""
import os

import bpy
import numpy as np

import kit
from cars import ALU, AMBER, BLACK, CHROME, DISC, GLASS, GLOSS, HEAD, INT, PAINT, PLATE, RED, SCREEN, SEAT, TAIL, TIRE, WELL
from kit import Part, rbox

F = np.float32
SRC = os.path.join(os.environ.get('VESPER_ASSETS', ''), 'carconcept', 'c.glb')
SX, SY = .93, .97  # 横向略收窄
FRONT, REAR = -1.4875, 1.3140  # 原模型两根轴的位置
FZ = 1.2115  # 前轴在游戏里的位置，与 sim/cars.js 一致
SKIP = ('License', 'Emblem', 'Engine')
BY = {'Mechanical': BLACK, 'Glass': GLASS, 'Material_2': BLACK, 'Interior 1': INT, 'Floormat': WELL, 'Hardware': ALU, 'Interior 3 Carmine': SEAT, 'Interior 2': INT, 'Dashboard': SCREEN,
      'Paint 2 Carmine': GLOSS, 'Paint 1 Carmine': PAINT, 'Signallight': AMBER, 'Brakelight': TAIL, 'Headlight': HEAD, 'Mirror': CHROME, 'Brake': RED, 'Disc': DISC, 'Tireside': TIRE, 'Tiretread': TIRE, 'Rim2': ALU, 'Rim1': GLOSS, 'Panel Sides': INT}
# 各级保留的面数比例：外壳、内饰、细碎零件
KEEP = [(1, .6, .12), (.13, .08, 0), (.028, 0, 0)]


def load():
    kit.reset()
    bpy.ops.import_scene.gltf(filepath=SRC)
    R = []
    for o in [o for o in bpy.data.objects if o.type == 'MESH']:
        m = o.matrix_world.copy()
        o.parent = None
        o.data = o.data.copy()
        o.data.transform(m)
        o.matrix_world.identity()
        R.append(o)
    return R


def part(o, ratio, to):
    """一个物体 → 三角形。ratio<1 时减面并重新算法线"""
    me = o.data
    if ratio < 1:
        o = kit.copy(o)
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        bm.to_mesh(o.data)
        bm.free()
        kit.apply(o, 'DECIMATE', ratio=ratio)
        me = o.data
        if ratio < .3:
            me.normals_split_custom_set([(0, 0, 0)] * len(me.loops))
            kit.smooth_obj(o, 42)
            me = o.data
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    L = np.empty(n * 3, np.int32)
    me.loop_triangles.foreach_get('loops', L)
    V = np.empty(n * 3, np.int32)
    me.loop_triangles.foreach_get('vertices', V)
    M = np.empty(n, np.int32)
    me.loop_triangles.foreach_get('material_index', M)
    co = np.empty(len(me.vertices) * 3, F)
    me.vertices.foreach_get('co', co)
    cn = np.empty(len(me.loops) * 3, F)
    me.corner_normals.foreach_get('vector', cn)
    P, N = co.reshape(-1, 3)[V], cn.reshape(-1, 3)[L]
    k = np.array([BY[m.name.split('.')[0]] for m in me.materials])[M]
    P, N = to(P[:, [0, 2, 1]] * (1, 1, -1)), N[:, [0, 2, 1]] * (1, 1, -1)
    q = Part().add(P, N, np.repeat(k, 3))
    if ratio < 1:
        kit.drop(o)
    return q


def body():
    O = load()
    zc = FZ + FRONT * SY  # 原 -y 朝前

    def to(P):
        return P * (SX, SY, SY) + (0, -.005, zc)
    out = []
    for lod, (a, b, c) in enumerate(KEEP):
        Q = Part()
        for o in O:
            n = o.name
            if any(s in n for s in SKIP) or 'Rim' in n or 'BrakeDisc' in n or any(m.name.startswith('Tire') or m.name.startswith('Rim') for m in o.data.materials):
                continue
            inside = n.startswith('Interior') or any(m.name in ('Interior 1', 'Interior 3 Carmine', 'Interior 2') for m in o.data.materials) and 'Body' not in n
            r = c if 'Wiper' in n or 'BrakePad' in n or 'Pedal' in n or 'Handle' in n and n.startswith('Interior') else b if inside else a
            if lod == 1 and 'BrakePad' not in n and r == 0:
                continue
            if r == 0 or lod == 2 and (n.startswith('BodyHoodInterior') or 'Gasket' in n or 'Handle' in n):
                continue
            t = sum(len(p.vertices) - 2 for p in o.data.polygons)
            if lod and t * r < 12:
                r = min(1, 12 / t)
            Q.merge(part(o, r, to))
        # 车牌：游戏自己的
        z = float(to(np.array([[0, 0, -1.905]]))[0, 2])
        rbox(Q, .40, .10, .012, PLATE, (0, .30, z - .012), (.22, 0, 0), .004, 1)
        out.append(Q)
    return out


def wheel():
    """归一化车轮：半径 1、宽 1，外侧朝 +x"""
    O = load()
    L = [o for o in O if o.name.startswith('WheelRearL') and 'Pad' not in o.name]
    ty = [o for o in O if any(m.name.startswith('Tire') for m in o.data.materials)]
    ce = [np.mean([o.data.vertices[i].co for i in range(len(o.data.vertices))], 0) for o in ty]
    i = [j for j, c in enumerate(ce) if c[0] > 0 and c[1] > 0][0]
    rim = [o for o in O if any(m.name.startswith('Rim') for m in o.data.materials) and np.mean([v.co for v in o.data.vertices], 0)[0] > 0 and np.mean([v.co for v in o.data.vertices], 0)[1] > 0]
    S = list({o.name: o for o in L + [ty[i]] + rim}.values())
    v = np.array([x.co for x in ty[i].data.vertices])
    lo, hi = v.min(0), v.max(0)
    c, R, w = (lo + hi) / 2, (hi[2] - lo[2]) / 2, hi[0] - lo[0]
    print('  轮子', [o.name for o in S], c.round(3), round(float(R), 3), round(float(w), 3), flush=True)

    def to(P):  # P 已是游戏坐标系
        return (P - (c[0], c[2], -c[1])) / (w, R, R)
    out = []
    for r in (1, .12, .035):
        Q = Part()
        for o in S:
            tire = o is ty[i]
            q = part(o, 1 if tire and r > .1 else min(1, r * (4 if tire or 'Disc' in o.name else 1)), to)
            q.n = [n * (w, R, R) for n in q.n]  # 归一化是非等比缩放，法线要反着乘
            Q.merge(q)
        out.append(Q)
    return out


NAMES = ['comet', 'wheel3']


def bake(name):
    from bake import pack
    if name == 'comet':
        return pack(body(), 'comet', {'wheel': 3}, 0.0, rays=40)
    return pack(wheel(), 'wheel3', {}, None, 32, .6)
