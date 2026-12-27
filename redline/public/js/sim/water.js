// 路面积水：每条湿的赛道按固定种子放一批水洼，物理和画面读的是同一张深度表，所以看得见的水才会让车打滑。
// 表里每行是路的一小段（T.step 米），每列是横向一格；深度 0–1。
import { rng, wrap } from './track.js';
export const COLS = 24;
export function puddles(T) {
  const k = T.def.wet || 0, N = T.N, E = T.edge, list = [], depth = new Float32Array(N * COLS), W = { list, depth, k };
  if (k) {
    const r = rng([...T.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7)), L = T.length;
    for (let s = 60; s < L - 40; s += (24 + r() * 62) / k) {
      const i = T.idx(s), low = Math.sign(T.bank[i]) || (r() < 0.5 ? -1 : 1), kind = r(), straight = Math.abs(T.line.k[i]) < 0.004 && T.limit[T.idx(s + 90)] > 55;
      // 三种：贴着路边排水沟的长条、车辙里的小滩、直道上横过半条路的大片浅水。弯道和刹车区的水都避开赛车线，走对线就碰不到
      let q = kind < 0.5 ? { hl: 6 + r() * 9, hw: 1.1 + r() * 0.9, d: low * (T.half - 0.5 - r() * 0.8), dep: 0.75 + r() * 0.25 } : kind < 0.85 || !straight ? { hl: 3 + r() * 5, hw: 0.7 + r() * 0.6, d: (r() * 2 - 1) * (T.half - 2), dep: 0.6 + r() * 0.35 } : { hl: 5 + r() * 5, hw: 3 + r() * 1.4, d: low * (1.5 + r() * 2.5), dep: 0.5 + r() * 0.15 };
      let dry = true; for (let j = -10; j <= 10; j++) { const n = (i + j + N) % N; if (T.tunnel[n]) dry = false; else if (!straight && Math.abs(q.d - T.line.d[n]) < q.hw + 1.9) dry = false; }
      if (dry) list.push({ s, ...q });
    }
    for (const { s, d, hl, hw, dep } of list) { const n = Math.ceil(hl / T.step), c = Math.round(s / T.step); for (let a = -n; a <= n; a++) for (let j = 0; j < COLS; j++) { const u = ((c + a) * T.step - s) / hl, v = (((j + 0.5) * 2 * E) / COLS - E - d) / hw, x = 1 - u * u - v * v; if (x > 0) { const at = ((c + a + N) % N) * COLS + j; depth[at] = Math.max(depth[at], dep * Math.min(1, x * 2.2)); } } }
  }
  W.at = (s, d) => {
    if (!k) return 0; const v = ((d + E) * COLS) / (2 * E) - 0.5; if (v < 0 || v > COLS - 1) return 0;
    const f = wrap(s, T.length) / T.step, i = Math.floor(f) % N, j = Math.min(COLS - 2, Math.floor(v)), t = f - Math.floor(f), w = v - j, a = i * COLS + j, b = ((i + 1) % N) * COLS + j;
    return (depth[a] * (1 - w) + depth[a + 1] * w) * (1 - t) + (depth[b] * (1 - w) + depth[b + 1] * w) * t;
  };
  return W;
}
