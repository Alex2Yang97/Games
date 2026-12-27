// 赛车线：在路宽以内找总弯曲程度最小的走法（外-内-外由此自然出现），再按轮胎极限算出每一点的最高车速。
// 做法参考公开的“最小曲率赛车线”方法：把弯曲能量写成横向偏移的二次函数，逐点求最优，由粗到细。
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const LAT = [9.5, 0.0034, 10.6]; // 实测方向打满能稳住的侧向加速度：基础 + 随速度平方增加的下压力，封顶
export const grip = (v) => LAT[0] + Math.min(LAT[2], v * v * LAT[1]);

export function racingLine(T, margin = 1.45) {
  const { N, x, z, tx, tz, step } = T, lim = T.half - margin; let d = null, m = 0;
  for (const stride of [16, 8, 4, 2]) { // 每级大约 32、16、8、4 米一个点
    const n = Math.floor(N / stride), at = Int32Array.from({ length: n }, (_, i) => Math.round((i * N) / n)), next = new Float64Array(n);
    if (d) for (let i = 0; i < n; i++) { const f = (i / n) * m, a = Math.floor(f), t = f - a; next[i] = d[a % m] * (1 - t) + d[(a + 1) % m] * t; } d = next; m = n;
    const nx = at.map ? Float64Array.from(at, (i) => -tz[i]) : null, nz = Float64Array.from(at, (i) => tx[i]), cx = Float64Array.from(at, (i) => x[i]), cz = Float64Array.from(at, (i) => z[i]), len = (N * step) / n, short = 0.004 * (len / 8) ** 2;
    for (let it = stride > 8 ? 500 : 260; it--;) for (let i = 0; i < n; i++) {
      const a = (i + n - 2) % n, b = (i + n - 1) % n, c = (i + 1) % n, e = (i + 2) % n, px = (q) => cx[q] + nx[q] * d[q], pz = (q) => cz[q] + nz[q] * d[q];
      // 固定邻点，令弯曲能量对 d[i] 的导数为零；再加一点点“走近路”的倾向
      const gx = (4 * (px(b) + px(c)) - px(a) - px(e)) / 6, gz = (4 * (pz(b) + pz(c)) - pz(a) - pz(e)) / 6, hx = (px(b) + px(c)) / 2, hz = (pz(b) + pz(c)) / 2, w = short;
      const want = ((gx + hx * w) / (1 + w) - cx[i]) * nx[i] + ((gz + hz * w) / (1 + w) - cz[i]) * nz[i]; d[i] = clamp(d[i] + (want - d[i]) * 1.35, -lim, lim);
    }
  }
  const out = new Float64Array(N), k = new Float64Array(N); for (let i = 0; i < N; i++) { const f = (i / N) * m, a = Math.floor(f), t = f - a, p = d[(a + m - 1) % m], q = d[a % m], r = d[(a + 1) % m], s = d[(a + 2) % m]; out[i] = clamp(0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t * t * t), -lim, lim); }
  const X = (i) => x[i] - tz[i] * out[i], Z = (i) => z[i] + tx[i] * out[i], R = 3; for (let i = 0; i < N; i++) { const a = (i + N - R) % N, b = (i + R) % N, ax = X(i) - X(a), az = Z(i) - Z(a), bx = X(b) - X(i), bz = Z(b) - Z(i), la = Math.hypot(ax, az), lb = Math.hypot(bx, bz); k[i] = (ax * bz - az * bx) / (la * lb * (la + lb) * 0.5); }
  return { d: out, k };
}
/** 沿赛车线的限速：弯心按抓地算，再倒推刹车点。share：用掉多少抓地；brake：刹车用掉几成抓地（车速越高下压力越大，刹得越狠，和 car.js 一致） */
export function lineSpeed(T, share = 0.97, brake = 0.72) {
  // a：坡顶变轻、坡底压重；g：横坡把车往弯里（正）或弯外（负）推；上坡刹得更短，下坡更长
  const { N, step, y } = T, k = T.line.k, v = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const c = Math.abs(k[i]) - share * LAT[0] * 0.7 * (T.vert[i] / 9.8), g = 9.8 * T.bank[i] * Math.sign(k[i]), free = c - share * LAT[1]; let q = free > 1e-5 ? Math.sqrt(Math.max(1, share * LAT[0] + g) / free) : 110;
    if (q * q * LAT[1] > LAT[2]) q = c > 1e-5 ? Math.sqrt((share * (LAT[0] + LAT[2]) + g) / c) : 110; v[i] = Math.min(110, q);
  }
  for (let r = 0; r < 2; r++) for (let i = N - 1; i >= 0; i--) { const j = (i + 1) % N, n = v[j]; v[i] = Math.min(v[i], Math.sqrt(n * n + 2 * (brake * (13.2 + Math.min(9, n * n * 0.0032)) + (9.8 * (y[j] - y[i])) / step) * step)); } return v;
}
