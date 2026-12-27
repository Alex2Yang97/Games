"""python surf.py：把照片材质整理成 public/textures/s_<层号>_{a,b}.webp。

a：左半是颜色（开平方存），右半是高度；b：左上法线 x、右上法线 y、左下粗糙度、右下遮蔽。
颜色按原来手绘材质的平均色归一，所以各处着色器里的色调不用重新调。
"""
import os
import sys

import numpy as np
from PIL import Image

from fetch import ROOT, SURF

S = 1024
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'textures')
# 平均色（线性）、保留多少原色差、对比、去掉多少大块明暗、法线强度、平均粗糙度
LOOK = [((.105, .104, .104), .5, 1.0, .75, 2.4, .87), ((.300, .291, .276), .16, .8, .5, 2.0, .84), ((.098, .136, .044), .7, .9, .7, 1.1, .95), ((.232, .213, .189), .8, 1.0, .35, 1.2, .88),
        ((.600, .505, .350), .6, .7, .85, 1.8, .95), ((.205, .147, .090), .8, 1.0, .6, 2.0, .96), ((.760, .735, .715), .22, .62, .4, 1.2, .90), ((.880, .876, .868), .5, .85, .4, 2.6, .88),
        ((.275, .272, .265), .5, 1.0, .7, 1.8, .95), ((.560, .545, .535), .12, .8, .4, 1.0, .78), ((.740, .725, .705), .5, .7, .3, .8, .60), ((.215, .210, .202), .5, 1.0, .4, 1.8, .70),
        ((.170, .135, .105), .5, .9, .5, 1.2, .95), ((.330, .245, .175), .7, .9, .4, 1.6, .82),
        ((.700, .660, .640), .75, .85, .4, 1.8, .88), ((.730, .710, .680), .6, .75, .4, 1.8, .90), ((.700, .690, .680), .8, .7, .4, 1.6, .90), ((.740, .720, .705), .6, .75, .4, 1.8, .90),
        ((.740, .725, .700), .7, .85, .4, 2.0, .90), ((.620, .610, .600), .6, .9, .5, 1.0, .38), ((.760, .755, .740), .5, .9, .35, 1.4, .82), ((.720, .715, .710), .6, .9, .5, 1.6, .42),
        ((.860, .855, .845), .5, .9, .3, 1.6, .85), ((.800, .795, .785), .5, .9, .4, 1.4, .60), ((.740, .735, .725), .5, .85, .3, 1.2, .80), ((.300, .180, .105), .9, 1.0, .5, 1.0, .42), ((.560, .520, .470), .8, .9, .4, .6, .18),
        ((.150, .112, .052), .75, 1.0, .5, 2.0, .95), ((.120, .126, .056), .8, 1.0, .6, 1.8, .95), ((.105, .104, .104), .4, 1.15, .5, 2.2, .87), ((.190, .172, .140), .7, 1.0, .6, 2.0, .95)]


def blur(a, r):  # 首尾相接的高斯模糊
    f = np.fft.rfftfreq(a.shape[1])[None], np.fft.fftfreq(a.shape[0])[:, None]
    k = np.exp(-2 * (np.pi * r) ** 2 * (f[0] ** 2 + f[1] ** 2))
    return np.stack([np.fft.irfft2(np.fft.rfft2(a[..., i]) * k, a.shape[:2]) for i in range(a.shape[2])], -1)


def load(name, k, n, mode):
    im = Image.open(os.path.join(ROOT, 'ph', name, k + '.jpg'))
    a = np.asarray(im)
    if a.dtype == np.uint16:
        im = Image.fromarray((a >> 8).astype('u1'))
    a = np.asarray(im.convert(mode).resize((S // n, S // n), Image.LANCZOS), 'f4') / 255
    a = np.tile(a.reshape(S // n, S // n, -1), (n, n, 1))
    return a[::-1]  # 图片从上往下存，贴图从下往上


def bake(i):
    (name, n), (mean, sat, con, flat, nk, ro) = SURF[i], LOOK[i]
    c = load(name, 'col', n, 'RGB') ** 2.2
    lo = blur(c, S / 14)
    c = c * (c.mean((0, 1)) / np.maximum(lo, 1e-3)) ** flat  # 压掉大块明暗，重复起来不显眼
    c = c / c.mean((0, 1))
    g = c @ np.array([.3, .55, .15], 'f4')
    c = g[..., None] * (1 - sat) + c * sat
    c = np.maximum(c, 0) ** con * np.array(mean)
    c *= np.array(mean) / c.mean((0, 1))
    N = load(name, 'nor', n, 'RGB')[..., :2]
    N = (N - N.mean((0, 1))) * nk + .5
    r = load(name, 'rough', n, 'L')
    r = r - r.mean() + ro
    h = load(name, 'disp', n, 'L')
    p, q = np.percentile(h, [1, 99])
    h = (h - p) / max(q - p, .02)
    ao = load(name, 'ao', n, 'L')
    c = c * (.45 + .55 * ao / max(np.percentile(ao, 90), .1)).clip(0, 1.05)
    c *= np.array(mean) / c.mean((0, 1))
    b = lambda a: (a.clip(0, 1) * 255 + .5).astype('u1')
    rgb = lambda a: np.repeat(a, 3, 2)
    Image.fromarray(b(np.concatenate([np.sqrt(c.clip(0, 1)), rgb(h)], 1))).save(f'{OUT}/s_{i}_a.webp', quality=86, method=5)
    Image.fromarray(b(np.concatenate([np.concatenate([N[..., :1], N[..., 1:]], 1), np.concatenate([r, ao], 1)], 0)[..., 0])).convert('RGB').save(f'{OUT}/s_{i}_b.webp', quality=86, method=5)


if __name__ == '__main__':
    from multiprocessing import Pool
    with Pool(5) as p:
        p.map(bake, [int(a) for a in sys.argv[1:]] or range(len(SURF)))
