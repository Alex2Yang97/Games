"""python bake.py [cars|auto|people|props|all] [名字…]：生成 public/models/*.bin。每个模型一个进程。"""
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)


def pack(parts, name, meta, ground=None, rays=48, far=1.0, scale=1.0, ao_lods=2):
    """parts: 每级细节一个 Part。写成共享顶点、分段索引的文件"""
    import numpy as np
    import kit
    P0, N0, K0, A0, E0, I0, seg = [], [], [], [], [], [], []
    base = 0
    for lod, part in enumerate(parts):
        P, N, K, E = part.arrays()
        N = N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-9)
        clear = np.isin(K, [1, 16])  # 玻璃和灯罩不挡光、单独一段
        idx, (p, n, k, e) = kit.weld(P, N, K, E)
        ao = np.ones(len(p), 'f4')
        if lod < ao_lods:
            solid = ~clear.reshape(-1, 3).any(1)
            T = idx.reshape(-1, 3)[solid]
            ao = kit.occlusion(p, n, p, T, rays if lod == 0 else 24, far, ground)
        tr = clear.reshape(-1, 3).any(1)
        idx = idx.reshape(-1, 3)
        order = np.concatenate([idx[~tr], idx[tr]]).reshape(-1) + base
        seg.append([int(sum(len(i) for i in I0)), int((~tr).sum() * 3), int(tr.sum() * 3)])
        I0.append(order)
        P0.append(p), N0.append(n), K0.append(k), A0.append(ao), E0.append(e)
        base += len(p)
    p, n, k, ao = map(np.concatenate, (P0, N0, K0, A0))
    lim = float(np.abs(p).max()) * 1.0001
    I = np.concatenate(I0).astype('u4' if base > 65535 else 'u2')
    size = kit.write(name, dict(meta, scale=lim / 32767, seg=seg), {
        'pos': np.concatenate([np.round(p / lim * 32767), np.zeros((len(p), 1))], 1).astype('i2'),
        'nor': np.concatenate([np.round(n * 127), np.zeros((len(n), 1))], 1).astype('i1'),
        'mat': np.stack([k, np.round(ao * 255), np.zeros_like(k), np.zeros_like(k)], 1).astype('u1'), 'idx': I})
    print(f'{name:10s} 顶点 {base:6d}  三角形 {[s[1] // 3 + s[2] // 3 for s in seg]}  {size // 1024} KB', flush=True)


def car(key):
    import numpy as np
    import kit
    import cars
    kit.reset()
    C = cars.specs()
    if key.startswith('wheel'):
        L = [cars.wheel(int(key[5:]), i) for i in range(3)]
        w, R = L[0][1]
        parts = []
        for q, _ in L:
            o = kit.Part()
            parts.append(o.merge(q, np.diag([1 / w, 1 / R, 1 / R, 1])))
        # 遮蔽要在真实比例下算，这里直接用归一化尺寸近似
        return pack(parts, key, {}, None, 40, .6)
    c = C[key]
    parts = [cars.body(key if key in cars.S else c['like'], c, i)[0] for i in range(3)]
    pack(parts, key, {'wheel': cars.S[c.get('like') or key]['wheel']}, 0.0)


JOBS = {'cars': (car, ['bean', 'hauler', 'cube', 'tram'] + [f'wheel{i}' for i in (2, 4, 5)])}
try:
    import auto
    JOBS['auto'] = (auto.bake, auto.NAMES)
except ImportError:
    pass
try:
    import craft
    JOBS['craft'] = (craft.bake, craft.NAMES)
except ImportError:
    pass
try:
    import hero
    JOBS['hero'] = (hero.bake, hero.NAMES)
except ImportError:
    pass
try:
    import cast
    JOBS['people'] = (cast.bake, cast.NAMES)
except ImportError:
    pass
try:
    import props
    JOBS['props'] = (props.bake, props.NAMES)
except ImportError:
    pass

try:
    import furn
    JOBS['furn'] = (furn.bake, furn.NAMES)
except ImportError:
    pass

try:
    import scan
    JOBS['scan'] = (scan.job, scan.NAMES)
except ImportError:
    pass

try:
    import ride
    JOBS['ride'] = (ride.bake, ride.NAMES)
    import life
    JOBS['life'] = (life.bake, life.NAMES)
except ImportError:
    pass

if __name__ == '__main__':
    a = sys.argv[1:]
    if a and a[0] == '-1':
        t = time.time()
        JOBS[a[1]][0](a[2])
        print(f'  {a[2]} {time.time() - t:.0f}s', flush=True)
        sys.exit()
    kind = a[0] if a else 'all'
    todo = [(k, n) for k, (_, l) in JOBS.items() if kind in (k, 'all') for n in (a[1:] or l)]
    run, bad = [], []
    while todo or run:
        while todo and len(run) < max(2, (os.cpu_count() or 8) // 2):
            k, n = todo.pop(0)
            run.append((n, subprocess.Popen([sys.executable, __file__, '-1', k, n])))
        for r in run[:]:
            if r[1].poll() is not None:
                run.remove(r)
                if r[1].returncode:
                    bad.append(r[0])
        time.sleep(.1)
    if bad:
        sys.exit('失败：' + ' '.join(bad))
