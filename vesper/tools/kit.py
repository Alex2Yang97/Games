"""Blender 部分：减面、布尔切割、倒角零件、遮蔽烘焙、导出。"""
import json
import os
import struct

import bpy  # 要先于 bmesh 导入
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

F = np.float32
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'models')


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def obj(v, faces, name='o'):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, p)) for p in v], [], [tuple(map(int, q)) for q in faces])
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def apply(o, kind, **kw):
    m = o.modifiers.new('m', kind)
    for k, v in kw.items():
        setattr(m, k, v)
    bpy.context.view_layer.objects.active = o
    with bpy.context.temp_override(object=o, active_object=o, selected_objects=[o]):
        bpy.ops.object.modifier_apply(modifier=m.name)
    return o


def drop(o):
    me = o.data
    bpy.data.objects.remove(o)
    bpy.data.meshes.remove(me)


def tris(o, keep=False):
    """(顶点, 三角形, 面法线)。keep 时保留退化三角形，网格才是闭合的"""
    me = o.data
    me.calc_loop_triangles()
    v = np.empty(len(me.vertices) * 3, F)
    me.vertices.foreach_get('co', v)
    t = np.empty(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get('vertices', t)
    v, t = v.reshape(-1, 3), t.reshape(-1, 3)
    a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]
    n = np.cross(b - a, c - a)
    l = np.linalg.norm(n, axis=1)
    k = l > (-1 if keep else 1e-10)
    l = np.maximum(l, 1e-20)
    return v, t[k], n[k] / l[k][:, None]


def decimate(v, q, target, sym=True):
    """二次误差减面，返回 (顶点, 三角形)"""
    o = obj(v, q)
    n = len(o.data.polygons) * 2
    if target < n:
        kw = dict(ratio=target / n)
        if sym:
            kw.update(use_symmetry=True, symmetry_axis='X')
        apply(o, 'DECIMATE', **kw)
    V, T, _ = tris(o, True)
    V = V.copy()
    drop(o)
    return V, T


def split_long(v, t, L, rounds=3):
    """把超过 L 的边对半切开，相邻三角形共用切点，不留缝。避免细长三角形上的明暗条纹"""
    v, t = np.asarray(v, F), np.asarray(t, np.int64)
    for _ in range(rounds):
        e = np.sort(np.stack([t, np.roll(t, -1, 1)], -1), -1).reshape(-1, 2)
        u, inv = np.unique(e, axis=0, return_inverse=True)
        long = np.linalg.norm(v[u[:, 0]] - v[u[:, 1]], axis=1) > L
        if not long.any():
            break
        mid = np.full(len(u), -1, np.int64)
        mid[long] = len(v) + np.arange(long.sum())
        v = np.concatenate([v, (v[u[long, 0]] + v[u[long, 1]]) / 2])
        m = mid[inv.reshape(-1)].reshape(-1, 3)
        out = [t[(m < 0).all(1)]]
        n = (m >= 0).sum(1)
        for k in range(3):
            a, b, c = t[:, k], t[:, (k + 1) % 3], t[:, (k + 2) % 3]
            x, y, z = m[:, k], m[:, (k + 1) % 3], m[:, (k + 2) % 3]
            q = (n == 1) & (x >= 0)
            out += [np.stack([a, x, c], 1)[q], np.stack([x, b, c], 1)[q]]
            q = (n == 2) & (z < 0)
            out += [np.stack([a, x, y], 1)[q], np.stack([x, b, y], 1)[q], np.stack([a, y, c], 1)[q]]
            if k == 0:
                q = n == 3
                out += [np.stack([a, x, z], 1)[q], np.stack([x, b, y], 1)[q], np.stack([z, y, c], 1)[q], np.stack([x, y, z], 1)[q]]
        t = np.concatenate(out)
    return v, t


def prism(pts, axis, a, b):
    """多边形沿 axis 拉伸成柱体。a、b 是两端位置，可以每个点不同"""
    n = len(pts)
    a = np.broadcast_to(a, n)
    b = np.broadcast_to(b, n)
    V = []
    for d in (a, b):
        for (u, w), t in zip(pts, d):
            V.append({'x': (t, w, u), 'y': (u, t, w), 'z': (u, w, t)}[axis])
    f = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
    o = obj(V, f, 'cut')
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    return o


def rounded(pts, r, n=5):
    """多边形倒圆角。r 可以是每个角一个半径"""
    P = [np.array(p, float) for p in pts]
    R = np.broadcast_to(r, len(P))
    o = []
    for i, p in enumerate(P):
        a, b = P[i - 1] - p, P[(i + 1) % len(P)] - p
        la, lb = np.linalg.norm(a), np.linalg.norm(b)
        k = min(R[i], la * 0.48, lb * 0.48)
        if k < 1e-4:
            o.append(tuple(p))
            continue
        s, e = p + a / la * k, p + b / lb * k
        for j in range(n + 1):
            t = j / n
            o.append(tuple(s * (1 - t) ** 2 + p * 2 * t * (1 - t) + e * t * t))
    return o


def volume(o):
    v, t, _ = tris(o, True)
    return float(np.einsum('ij,ij->i', v[t[:, 0]], np.cross(v[t[:, 1]], v[t[:, 2]])).sum() / 6) if len(t) else 0.0


def boolean(o, cutters, op='DIFFERENCE'):
    """逐个切割。用体积检查结果：差集与交集之和必须等于原来的体积，不对就换算法"""
    for c in cutters:
        v0, src, best = volume(o), o.data, None
        for solver in ('MANIFOLD', 'EXACT', 'FLOAT'):
            R = {}
            for k in ('DIFFERENCE', 'INTERSECT'):
                t = bpy.data.objects.new('t', src.copy())
                bpy.context.scene.collection.objects.link(t)
                apply(t, 'BOOLEAN', object=c, operation=k, solver=solver)
                R[k] = t
            err = abs(volume(R['DIFFERENCE']) + volume(R['INTERSECT']) - v0) + (1 if volume(R['DIFFERENCE']) < v0 * .3 else 0)
            keep = R.pop(op)
            drop(R.popitem()[1])
            if best is None or err < best[0]:
                if best:
                    drop(best[1])
                best = (err, keep)
            else:
                drop(keep)
            if err < v0 * .002:
                break
        if best[0] > v0 * .01:
            print(f'  布尔误差 {best[0]:.4f} / {v0:.4f}', flush=True)
        o.data = best[1].data.copy()
        drop(best[1])
        bpy.data.meshes.remove(src)
    return o


def copy(o):
    c = o.copy()
    c.data = o.data.copy()
    bpy.context.scene.collection.objects.link(c)
    return c


class Part:
    """收集三角形：每个角的位置、法线、材质编号"""

    def __init__(self):
        self.p, self.n, self.k, self.e = [], [], [], []

    def add(self, P, N, k, e=0.0):
        P = np.asarray(P, F).reshape(-1, 3)
        N = np.asarray(N, F).reshape(-1, 3)
        self.p.append(P)
        self.n.append(N)
        self.k.append(np.full(len(P), k, F) if np.isscalar(k) else np.asarray(k, F))
        self.e.append(np.full(len(P), e, F) if np.isscalar(e) else np.asarray(e, F))
        return self

    def merge(self, q, m=None):
        P, N, K, E = q.arrays()
        if m is not None:
            m = np.asarray(m, float)
            P = (P @ m[:3, :3].T + m[:3, 3]).astype(F)
            N = N @ np.linalg.inv(m[:3, :3])
            N = (N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-9)).astype(F)
            if np.linalg.det(m[:3, :3]) < 0:
                P, N, K, E = [a.reshape(-1, 3, *a.shape[1:])[:, ::-1].reshape(a.shape) for a in (P, N, K, E)]
        return self.add(P, N, K, E)

    def arrays(self):
        return np.concatenate(self.p), np.concatenate(self.n), np.concatenate(self.k), np.concatenate(self.e)

    def mirror(self):
        q = Part()
        q.merge(self)
        return q.merge(self, np.diag([-1, 1, 1, 1]))

    def count(self):
        return sum(len(p) for p in self.p) // 3


def smooth_obj(o, angle=35, weighted=True):
    """按角度分硬边，取每个角的法线"""
    me = o.data
    me.shade_smooth()
    with bpy.context.temp_override(object=o, active_object=o, selected_objects=[o], selected_editable_objects=[o]):
        bpy.context.view_layer.objects.active = o
        me.set_sharp_from_angle(angle=np.radians(angle))
    if weighted:
        apply(o, 'WEIGHTED_NORMAL', keep_sharp=True, weight=60)
    me = o.data
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    L = np.empty(n * 3, np.int32)
    me.loop_triangles.foreach_get('loops', L)
    CN = np.empty(len(me.loops) * 3, F)
    me.corner_normals.foreach_get('vector', CN)
    LV = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get('vertex_index', LV)
    v = np.empty(len(me.vertices) * 3, F)
    me.vertices.foreach_get('co', v)
    return v.reshape(-1, 3)[LV[L]], CN.reshape(-1, 3)[L]


def mat(at=(0, 0, 0), rot=(0, 0, 0), s=(1, 1, 1)):
    s = (s, s, s) if np.isscalar(s) else s
    m = Matrix.Translation(at) @ Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[0], 4, 'X') @ Matrix.Rotation(rot[2], 4, 'Z') @ Matrix.Diagonal((*s, 1))
    return np.array(m)


def rbox(part, w, h, d, k, at=(0, 0, 0), rot=(0, 0, 0), r=0.01, seg=2, both=False, taper=None, e=0.0):
    """圆角盒子。taper=(顶面 x 缩放, 顶面 z 缩放)"""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        t = taper if taper and v.co.y > 0 else (1, 1)
        v.co = Vector((v.co.x * w * t[0], v.co.y * h, v.co.z * d * t[1]))
    r = min(r, min(w, h, d) * 0.45)
    if r > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=r, segments=seg, profile=0.5, affect='EDGES')
    return _emit(part, bm, k, at, rot, both, e=e)


def lathe(part, prof, k, at=(0, 0, 0), rot=(0, 0, 0), n=24, both=False, angle=35, axis='y', e=0.0, closed=False):
    """旋转体。prof: [(半径, 沿轴位置)…]"""
    if axis != 'x':  # 轮廓统一从正面中心写到背面；x 轴的调用已经自己反过来了
        prof = prof[::-1]
    bm = bmesh.new()
    rings = []
    for r, y in prof:
        if r < 1e-5:
            rings.append([bm.verts.new((0, y, 0))] * n)
        else:
            rings.append([bm.verts.new((r * np.cos(i / n * 2 * np.pi), y, r * np.sin(i / n * 2 * np.pi))) for i in range(n)])
    pr = list(zip(rings, rings[1:])) + ([(rings[-1], rings[0])] if closed else [])
    for a, b in pr:
        for i in range(n):
            j = (i + 1) % n
            f = [a[i], b[i], b[j], a[j]]
            u = []
            for q in f:
                if q not in u:
                    u.append(q)
            if len(u) > 2:
                try:
                    bm.faces.new(u)
                except ValueError:
                    pass
    if axis == 'x':
        bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(-np.pi / 2, 3, 'Z'))
    if axis == 'z':
        bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(np.pi / 2, 3, 'X'))
    return _emit(part, bm, k, at, rot, both, angle, e=e, recalc=False)


def tube(part, pts, r, k, n=8, both=False, e=0.0, cap=True, closed=False):
    """沿折线的圆管。r 可以每点不同"""
    P = [Vector(p) for p in pts]
    R = np.broadcast_to(r, len(P))
    bm = bmesh.new()
    rings = []
    up = Vector((0, 1, 0))
    m = len(P)
    for i, p in enumerate(P):
        d = ((P[(i + 1) % m] - P[i - 1]) if closed else (P[min(i + 1, m - 1)] - P[max(i - 1, 0)])).normalized()
        if abs(d.dot(up)) > 0.95:
            up = Vector((1, 0, 0))
        s = d.cross(up).normalized()
        u = s.cross(d).normalized()
        up = u
        rings.append([bm.verts.new(p + (s * np.cos(a) + u * np.sin(a)) * float(R[i])) for a in np.arange(n) / n * 2 * np.pi])
    for a, b in list(zip(rings, rings[1:])) + ([(rings[-1], rings[0])] if closed else []):
        for i in range(n):
            bm.faces.new([a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]])
    if cap and not closed:
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
    return _emit(part, bm, k, (0, 0, 0), (0, 0, 0), both, 50, e=e)


def _emit(part, bm, k, at, rot, both, angle=35, e=0.0, recalc=True):
    if recalc:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('t')
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new('t', me)
    bpy.context.scene.collection.objects.link(o)
    P, N = smooth_obj(o, angle)
    drop(o)
    q = Part().add(P, N, k, e)
    m = mat(at, rot)
    part.merge(q, m)
    if both:
        part.merge(q, np.diag([-1, 1, 1, 1]) @ m)
    return part


# ---- 遮蔽 ----
def _dirs(n):
    i = np.arange(n) + 0.5
    ph = np.arccos(1 - i / n)  # 半球，余弦加权
    ph = np.arcsin(np.sqrt(i / n))
    th = np.pi * (1 + 5 ** 0.5) * i
    return np.stack([np.cos(th) * np.sin(ph), np.sin(th) * np.sin(ph), np.cos(ph)], 1)


def occlusion(P, N, V, T, rays=48, far=1.2, ground=None, skip=None):
    """每个顶点往半球打光线，返回 0（全遮）到 1（全开）"""
    tree = BVHTree.FromPolygons([tuple(map(float, p)) for p in V], [tuple(map(int, t)) for t in T], epsilon=0)
    D = _dirs(rays)
    out = np.ones(len(P), F)
    for i in range(len(P)):
        n = N[i]
        t = np.cross(n, (0, 1, 0) if abs(n[1]) < 0.9 else (1, 0, 0))
        t = t / np.linalg.norm(t)
        b = np.cross(n, t)
        W = D[:, :1] * t + D[:, 1:2] * b + D[:, 2:] * n
        o = Vector((P[i] + n * 0.004).tolist())
        s = 0.0
        for d in W:
            h = tree.ray_cast(o, Vector(d.tolist()), far)
            q = h[3] if h[0] is not None else None
            if ground is not None and d[1] < -1e-3:
                g = (o.y - ground) / -d[1]
                q = g if q is None else min(q, g)
            if q is not None and q < far:
                s += 1 - q / far
        out[i] = 1 - s / rays
    return out


# ---- 导出 ----
def weld(P, N, *extra, q=1e4):
    """合并完全相同的顶点。返回 (索引, 各属性)"""
    key = np.concatenate([np.round(P * q), np.round(N * 100)] + [np.round(e.reshape(len(P), -1) * 1000) for e in extra], 1).astype(np.int32)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    order = np.argsort(first)
    rank = np.empty_like(order)
    rank[order] = np.arange(len(order))
    f = first[order]
    return rank[inv.reshape(-1)].astype(np.uint32), [a[f] for a in (P, N) + extra]


def write(name, meta, arrays):
    """arrays: {名字: 数组}。文件 = 头长度 + JSON 头 + 4 字节对齐的数据"""
    head, blob = {}, b''
    TY = {'float32': 'f4', 'int16': 'i2', 'uint16': 'u2', 'int8': 'i1', 'uint8': 'u1', 'uint32': 'u4'}
    for k, a in arrays.items():
        a = np.ascontiguousarray(a)
        head[k] = [TY[a.dtype.name], len(blob), int(a.size), int(a.shape[1]) if a.ndim > 1 else 1]
        blob += a.tobytes()
        blob += b'\0' * (-len(blob) % 4)
    j = json.dumps({'meta': meta, 'arr': head}, ensure_ascii=False, separators=(',', ':')).encode()
    j += b' ' * (-(len(j) + 4) % 4)
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, name + '.bin'), 'wb') as f:
        f.write(struct.pack('<I', len(j)) + j + blob)
    return len(blob) + len(j)
