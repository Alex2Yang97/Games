"""摆姿势用的小工具：旋转、拉伸，和游戏骨架的关节位置"""
import numpy as np


def arc(a, b):
    """把方向 a 转到 b 的最小旋转"""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    v, c = np.cross(a, b), float(a @ b)
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)


def spin(ax, t):
    ax = ax / np.linalg.norm(ax)
    K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]])
    return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K


def stretch(d, k):
    d = d / np.linalg.norm(d)
    return np.eye(3) + (k - 1) * np.outer(d, d)


def at(R, p, q):  # 绕 p 做线性变换，再把 p 挪到 q
    M = np.eye(4)
    M[:3, :3], M[:3, 3] = R, q - R @ p
    return M


TO = {  # 游戏骨架的关节（身高 1.78，左手在 +x）
    'S': np.array([.180, 1.390, -.010]), 'E': np.array([.235, 1.140, -.020]), 'W': np.array([.252, .905, .004]),
    'H': np.array([.092, .920, .0]), 'K': np.array([.100, .500, .010]), 'A': np.array([.100, .088, -.020])}
