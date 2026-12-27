"""python3 -I takes.py <存放动作文件的文件夹>：把几段真人动作（倒地起身、铲球后蹬起、后空翻）换算到游戏骨架上，写成 public/js/host/takes.js。只需要 numpy。
起身来自俄亥俄州立大学 ACCAD 的 Open Motion Project（CC BY 3.0，https://accad.osu.edu/research/motion-lab/mocap-system-and-data ，Female1_bvh.zip 里的 A10 与 C27、Male2_bvh.zip 里的 C27），改动：截取、拼接、重定向、重新采样。
后空翻来自卡内基梅隆大学动作捕捉库 http://mocap.cs.cmu.edu（资助：NSF EIA-0196217）的 87_04（文件把时间标快了一倍，按重力还原成 2 倍时长），FBX 版见 https://huggingface.co/datasets/gbionics/cmu-fbx 。原始文件不随项目分发。"""
import base64
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from strides import load  # noqa: E402

# 游戏骨架的 21 根骨头与两套数据里的名字；父骨编号；手臂在模型里斜张着，数据里是平举
BVH = 'Hips Spine Spine1 Neck Head LeftShoulder LeftArm LeftForeArm LeftHand RightShoulder RightArm RightForeArm RightHand LeftUpLeg LeftLeg LeftFoot LeftToeBase RightUpLeg RightLeg RightFoot RightToeBase'.split()
CMU = 'hip abdomen chest neck head lCollar lShldr lForeArm lHand rCollar rShldr rForeArm rHand lThigh lShin lFoot lFoot rThigh rShin rFoot rFoot'.split()
PAR = [-1, 0, 1, 2, 3, 2, 5, 6, 7, 2, 9, 10, 11, 0, 13, 14, 15, 0, 17, 18, 19]
LEG, ANKLE, HIP = .837, .088, .025
TILT = np.degrees(np.arctan2(.212, .191))


def rot(ax, a):
    a = np.radians(np.asarray(a, float)); c, s, o, z = np.cos(a), np.sin(a), np.ones_like(a), np.zeros_like(a)
    m = {'X': [[o, z, z], [z, c, -s], [z, s, c]], 'Y': [[c, z, s], [z, o, z], [-s, z, c]], 'Z': [[c, -s, z], [s, c, z], [z, z, o]]}[ax]
    return np.stack([np.stack(r, -1) for r in m], -2)


def bvh(path):
    """每根骨头的世界旋转和位置"""
    T = open(path).read().split(); i = 0; name, par, off, chs, stack, cur = [], [], [], [], [], None
    while T[i] != 'MOTION':
        w = T[i]
        if w in ('ROOT', 'JOINT'): name.append(T[i + 1]); par.append(stack[-1] if stack else -1); chs.append([]); off.append(None); cur = len(name) - 1; i += 2; continue
        if w == 'End': cur = None; i += 2; continue
        if w == '{': stack.append(cur)
        elif w == '}': stack.pop()
        elif w == 'OFFSET':
            if cur is not None: off[cur] = [float(x) for x in T[i + 1:i + 4]]
            i += 4; continue
        elif w == 'CHANNELS': n = int(T[i + 1]); chs[cur] = T[i + 2:i + 2 + n]; i += 2 + n; continue
        i += 1
    n = int(T[i + 2]); dt = float(T[i + 5]); D = np.array(T[i + 6:], float).reshape(n, -1); W, P, k = {}, {}, 0
    for j, nm in enumerate(name):
        R = np.tile(np.eye(3), (n, 1, 1)); t = np.tile(np.array(off[j], float), (n, 1))
        for c in chs[j]:
            v = D[:, k]; k += 1
            if c.endswith('position'): t[:, 'XYZ'.index(c[0])] = v
            else: R = R @ rot(c[0], v)
        if par[j] < 0: W[nm], P[nm] = R, t
        else: a = name[par[j]]; W[nm] = W[a] @ R; P[nm] = P[a] + np.einsum('nij,nj->ni', W[a], t)
    return dt, W, P


def quat(R):
    """旋转矩阵 → 四元数 xyzw，相邻帧取同一半球"""
    m = lambda i, j: R[:, i, j]; q = np.stack([1 + m(0, 0) - m(1, 1) - m(2, 2), 1 - m(0, 0) + m(1, 1) - m(2, 2), 1 - m(0, 0) - m(1, 1) + m(2, 2), 1 + m(0, 0) + m(1, 1) + m(2, 2)], 1); k = q.argmax(1); out = np.zeros((len(R), 4)); r = np.arange(len(R))
    A = np.stack([np.stack([q[:, 0], m(0, 1) + m(1, 0), m(0, 2) + m(2, 0), m(2, 1) - m(1, 2)], 1), np.stack([m(0, 1) + m(1, 0), q[:, 1], m(1, 2) + m(2, 1), m(0, 2) - m(2, 0)], 1), np.stack([m(0, 2) + m(2, 0), m(1, 2) + m(2, 1), q[:, 2], m(1, 0) - m(0, 1)], 1), np.stack([m(2, 1) - m(1, 2), m(0, 2) - m(2, 0), m(1, 0) - m(0, 1), q[:, 3]], 1)], 1)
    out = A[r, k]; out /= np.linalg.norm(out, axis=1, keepdims=True)
    for i in range(1, len(out)):
        if out[i] @ out[i - 1] < 0: out[i] *= -1
    return out


def axes(W, P, run):
    """有的骨架静止姿势不是正对前方的 T 字：按关节位置和手肘的弯曲方向，求出每根骨头自己的左、上、前"""
    unit = lambda v: v / np.linalg.norm(v); loc = lambda a, b: unit(np.einsum('nji,nj->ni', W[a], P[b] - P[a]).mean(0)); X, Y, Z = np.eye(3); out = {}
    def frame(left, up, keep):  # keep：以哪根轴为准
        if keep == 'up': left = unit(left - up * (left @ up))
        else: up = unit(up - left * (up @ left))
        return np.stack([left, up, np.cross(left, up)], 1)
    v = P['Hips'][run[1]] - P['Hips'][run[0]]; v[1] = 0; v = unit(v); R = slice(*run); near = lambda nm, w: unit(np.einsum('nji,j->i', W[nm][R], w)); tilt = np.radians(12); out[0] = frame(unit(np.einsum('nji,nj->i', W['Hips'], P['LeftUpLeg'] - P['RightUpLeg'])), near('Hips', Y * np.cos(tilt) + v * np.sin(tilt)), 'left')  # 跑步时骨盆平均前倾约 12 度。run：正在往前跑的帧，头、脊柱平均朝着前进方向
    out[1] = frame(np.cross(loc('Spine', 'Spine1'), near('Spine', v)), loc('Spine', 'Spine1'), 'up'); out[2] = frame(unit(np.einsum('nji,nj->i', W['Spine1'], P['LeftArm'] - P['RightArm'])), loc('Spine1', 'Neck'), 'up')
    out[3] = frame(np.cross(loc('Neck', 'Head'), near('Neck', v)), loc('Neck', 'Head'), 'up'); up = near('Head', Y); out[4] = frame(np.cross(up, near('Head', v)), up, 'up')
    for o, side, g in ((0, 'Left', 1), (4, 'Right', -1)):
        u, _, w = np.linalg.svd(np.einsum('nji,njk->ik', W[side + 'Shoulder'][R], W['Spine1'][R]) @ out[2]); out[5 + o] = u @ np.diag([1, 1, np.linalg.det(u @ w)]) @ w; E = np.swapaxes(W[side + 'Arm'], 1, 2) @ W[side + 'ForeArm']; n = unit(np.stack([E[:, 2, 1] - E[:, 1, 2], E[:, 0, 2] - E[:, 2, 0], E[:, 1, 0] - E[:, 0, 1]], 1).mean(0)); out[6 + o] = frame(g * loc(side + 'Arm', side + 'ForeArm'), -g * n, 'left')
        out[7 + o] = frame(g * loc(side + 'ForeArm', side + 'Hand'), -g * n, 'left'); out[8 + o] = out[7 + o]
        b = 13 + o; out[b] = frame(X, -loc(side + 'UpLeg', side + 'Leg'), 'up'); out[b + 1] = frame(X, -loc(side + 'Leg', side + 'Foot'), 'up'); out[b + 2] = out[b + 3] = np.eye(3)
    return out


def piece(W, P, names, dt, t0, t1, fps=60, rest=None, ahead=None):
    """截一段：局部四元数、髋部位置（换成游戏的身高），朝向以最后一帧为正前方"""
    n = len(P[names[0]]); t = np.arange(t0, t1 + 1e-6, 1 / fps); src = np.arange(n) * dt; G = []
    for b, nm in enumerate(names):
        R = W[nm] if rest is None else W[nm] @ rest[b]
        if b in (6, 7, 8): R = R @ rot('Z', TILT)
        if b in (10, 11, 12): R = R @ rot('Z', -TILT)
        G.append(R)
    th, kn, an = names[13], names[14], names[15]; leg = np.median(np.linalg.norm(P[kn] - P[th], axis=1) + np.linalg.norm(P[an] - P[kn], axis=1)); k = LEG / leg
    mid = (P[names[13]] + P[names[17]]) / 2 * k + G[0][:, :, 1] * HIP; foot = np.stack([P[names[15]], P[names[19]]], 1) * k; mid[:, 1] += ANKLE - np.percentile(foot[5:, :, 1], 2)
    e = min(n - 1, int(round(t1 / dt))); x = P[names[13]][e] - P[names[17]][e]; yaw = np.degrees(np.arctan2(-x[2], x[0]))
    if ahead: v = P[names[0]][int(ahead[1] / dt)] - P[names[0]][int(ahead[0] / dt)]; yaw = np.degrees(np.arctan2(v[0], v[2]))  # 以跑动方向为正前方
    back = rot('Y', -yaw)
    mid = mid @ back.T; foot = foot @ back.T; G[0] = back @ G[0]
    for b in range(1, 21): G[b] = back @ G[b]
    q = np.stack([quat(G[b] if PAR[b] < 0 else np.swapaxes(G[PAR[b]], 1, 2) @ G[b]) for b in range(21)], 1); pick = lambda a: np.stack([np.interp(t, src, a[:, j]) for j in range(a.shape[1])], 1)
    Q = pick(q.reshape(n, -1)).reshape(-1, 21, 4); return Q / np.linalg.norm(Q, axis=2, keepdims=True), pick(mid), pick(foot.reshape(n, -1)).reshape(-1, 2, 3)


def join(a, b, over):
    """两段首尾交叠相接：脚的位置对齐，姿势在交叠处平滑过渡"""
    (qa, ha, fa), (qb, hb, fb) = a, b; m = int(over * 60); d = fa[-m // 2].mean(0) - fb[m // 2].mean(0); d[1] = 0; hb, fb = hb + d, fb + d; w = np.linspace(0, 1, m + 2)[1:-1]; w = w * w * (3 - 2 * w)
    s = np.sign((qa[-m:] * qb[:m]).sum(2, keepdims=True)); s[s == 0] = 1; q = qa[-m:] * (1 - w)[:, None, None] + qb[:m] * s * w[:, None, None]; q /= np.linalg.norm(q, axis=2, keepdims=True); mix = lambda x, y, u: x * (1 - u) + y * u
    return np.concatenate([qa[:-m], q, qb[m:]]), np.concatenate([ha[:-m], mix(ha[-m:], hb[:m], w[:, None]), hb[m:]]), np.concatenate([fa[:-m], mix(fa[-m:], fb[:m], w[:, None, None]), fb[m:]])


if __name__ == '__main__':
    D = sys.argv[1]; T = {}
    dt, W, P = bvh(f'{D}/Female1_A10_LieToCrouch.bvh'); a = piece(W, P, BVH, dt, 1.0, 2.14)
    dt, W, P = bvh(f'{D}/Female1_C27_CrouchToRun1.bvh'); b = piece(W, P, BVH, dt, .70, 1.12)
    q, h, _ = join(a, b, .16); h[:, [0, 2]] -= h[-1, [0, 2]]; T['getup'] = q, h, .85
    dt, W, P = bvh(f'{D}/Male2_C27_CrouchToRun.bvh'); q, h, _ = piece(W, P, BVH, dt, .6, 1.02, rest=axes(W, P, (30, 57)), ahead=(.6, 1.6)); h[:, [0, 2]] -= h[-1, [0, 2]]; T['rise'] = q, h, .4
    t, J, _ = load(f'{D}/87_04.fbx'); W = {k: v[0] @ np.linalg.inv(v[0][0]) for k, v in J.items()}; P = {k: v[1] for k, v in J.items()}; W = {k: v[3:] for k, v in W.items()}; P = {k: v[3:] for k, v in P.items()}
    q, h, f = piece(W, P, CMU, 1 / 60, 1.70, 2.75); air = f[:, :, 1].min(1) > f[:, :, 1].min() + .07; top = int(h[:, 1].argmax()); up = [top - int(np.argmin(air[top::-1])), top + int(np.argmin(air[top:]))]; s = np.clip((np.arange(len(h)) - up[0]) / (up[-1] - up[0]), 0, 1); drift = h[-1] - h[0]; h[:, [0, 2]] -= h[0, [0, 2]] + s[:, None] * drift[[0, 2]]  # 原地起落：腾空时匀速抵掉水平位移，髋部首尾回到同一点
    print('腾空', up[0] / 60, up[-1] / 60, '位移', drift); T['flip'] = q, h, (len(h) - 1) / 60
    out = []
    for k, (q, h, n) in T.items():
        print(k, len(q), '帧，原长 %.2f 秒，游戏里 %.2f 秒' % ((len(q) - 1) / 60, n), '髋', np.round(h[::8], 2).tolist()); i = np.arange(0, len(q), 2); i[-1] = len(q) - 1; enc = lambda a, s: base64.b64encode(np.round(a * s).astype('<i2').tobytes()).decode()
        out.append(f"  {k}: take({len(i)}, {n:.3f}, '{enc(q[i], 32767)}', '{enc(h[i], 10000)}'),")
    open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../public/js/host/takes.js'), 'w').write('''// 真人动作片段，由 tools/takes.py 生成。getup 趴着撑起来接起跑，rise 单膝跪地蹬起来，都改自俄亥俄州立大学 ACCAD 的 Open Motion Project（CC BY 3.0，accad.osu.edu）；flip：后空翻，来自卡内基梅隆大学动作捕捉库（mocap.cs.cmu.edu，资助 NSF EIA-0196217），可随游戏使用，但不能单独出售
// 每帧：21 根骨头的局部旋转（四元数）和髋部位置（米，相对站稳时的位置）。len 是在游戏里播完要几秒
const ints = (s) => { const b = Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); return new Int16Array(b.buffer); }, take = (n, len, q, h) => ({ n, len, q: ints(q), h: ints(h) });
export const TAKES = {
''' + '\n'.join(out) + '\n};\n')
