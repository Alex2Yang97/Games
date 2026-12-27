"""手枪和长枪：握把正好贴在右手掌心"""
import numpy as np

import kit
from kit import Part, lathe, rbox

F = np.float32
RFA, DARK, METAL = 6, 6, 8


def gun(kind, lod):
    M = Part()
    x = -.219  # 贴着掌心

    def fn(q):
        hi = lod == 0
        sg = 2 if hi else 1
        if kind == 'pistol':  # 枪管朝 -y
            rbox(q, .024, .175, .030, METAL, (x, .762, .064), r=.004, seg=sg)
            rbox(q, .022, .165, .016, DARK, (x, .766, .044), r=.003, seg=sg)
            rbox(q, .025, .038, .100, DARK, (x, .838, .010), (.20, 0, 0), .007, sg)
            rbox(q, .010, .044, .004, DARK, (x, .792, .031), r=.001, seg=1)
            rbox(q, .006, .020, .022, METAL, (x, .806, .037), (.4, 0, 0), .002, 1)
            rbox(q, .005, .008, .008, METAL, (x, .683, .082), r=.001, seg=1)
            rbox(q, .014, .010, .008, METAL, (x, .845, .082), r=.001, seg=1)
            if hi:
                for i in range(6):
                    rbox(q, .0255, .003, .022, DARK, (x, .842 - i * .006, .066), r=0, seg=1)
                lathe(q, [(.0045, -.01), (.0045, .001), (.007, .001), (.0075, -.004)], DARK, (x, .6745, .068), (0, 0, np.pi), n=12)
        else:
            rbox(q, .036, .235, .062, DARK, (x, .800, .052), r=.006, seg=sg)
            rbox(q, .030, .200, .020, METAL, (x, .800, .088), r=.004, seg=sg)
            rbox(q, .040, .220, .046, DARK, (x, .565, .064), r=.010, seg=sg)
            lathe(q, [(.0, 0), (.009, 0), (.009, .40), (0, .40)], METAL, (x, .300, .066), n=12 if hi else 7)
            lathe(q, [(.0, 0), (.0135, .002), (.0135, .06), (.010, .065)], METAL, (x, .290, .066), n=12 if hi else 7)
            rbox(q, .025, .040, .105, DARK, (x, .850, -.010), (.30, 0, 0), .008, sg)
            rbox(q, .024, .062, .150, METAL, (x, .725, -.030), (-.16, 0, 0), .006, sg)
            rbox(q, .030, .200, .040, DARK, (x, 1.030, .060), r=.010, seg=sg)
            rbox(q, .034, .055, .105, DARK, (x, 1.130, .038), r=.010, seg=sg)
            rbox(q, .012, .055, .010, DARK, (x, .800, .012), r=.002, seg=1)
            rbox(q, .034, .110, .030, DARK, (x, .815, .118), r=.008, seg=sg)
            lathe(q, [(0, .0), (.013, .001), (.015, .004), (.015, .02)], METAL, (x, .758, .118), n=12 if hi else 7)
            if hi:
                for i in range(7):
                    rbox(q, .0415, .012, .020, METAL, (x, .485 + i * .026, .070), r=.002, seg=1)
                rbox(q, .008, .010, .035, METAL, (x, .335, .088), r=.002, seg=1)
    fn(M)
    return M


def bake(name):
    P0, N0, K0, I0, SEG, base = [], [], [], [], [], 0
    for lod in range(3):
        P, N, K, _ = gun(name, lod).arrays()
        N = N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-9)
        idx, (p, n, k) = kit.weld(P, N, K)
        ao = kit.occlusion(p, n, p, idx.reshape(-1, 3), [40, 24, 12][lod], .16) if lod < 2 else np.full(len(p), .9, F)
        SEG.append([int(sum(len(i) for i in I0)), len(idx), 0])
        I0.append(idx + base)
        P0.append(p), N0.append(n), K0.append(np.stack([k, np.round(ao * 255), np.full(len(p), RFA), np.zeros(len(p))], 1))
        base += len(p)
    p, n, k = map(np.concatenate, (P0, N0, K0))
    lim = float(np.abs(p).max()) * 1.0001
    kit.write('p_' + name, dict(scale=lim / 32767, seg=SEG), {
        'pos': np.concatenate([np.round(p / lim * 32767), np.zeros((len(p), 1))], 1).astype('i2'),
        'nor': np.concatenate([np.round(n * 127), np.zeros((len(n), 1))], 1).astype('i1'),
        'mat': k.astype('u1'), 'idx': np.concatenate(I0).astype('u2')})
