// 矿区生成。所有内容在椭圆坐标里按船坞数量旋转复制，所以每座船坞面前的地形和矿石都一样
export const W = 128, H = 72;
export const MAPS = [
  { id: 'comb', name: '蜂窝岩' },
  { id: 'rings', name: '双环带' },
  { id: 'swirl', name: '漩涡谷' },
];

export function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// 椭圆坐标：q 为 0（中心）到 1（靠边），a 为角度
export const place = (q, a) => [W / 2 + Math.cos(a) * q * (W / 2 - 4), H / 2 + Math.sin(a) * q * (H / 2 - 4)];
const polar = (x, y) => { const u = (x - W / 2) / (W / 2 - 4), v = (y - H / 2) / (H / 2 - 4); return [Math.hypot(u, v), Math.atan2(v, u)]; };

export const START = { ffa: Math.PI, team: Math.PI, coop: 0 };
export function dockSpots(mode, n) {
  if (mode === 'coop') return [[W / 2, H / 2]];
  return Array.from({ length: n }, (_, i) => place(0.88, START[mode] + (i * Math.PI * 2) / n));
}

// 返回 { rock, hard }：rock 是格点上的岩石密度 0–1，hard 标记硬岩
export function terrain(id, mode, folds, rand) {
  const rock = new Float32Array((W + 1) * (H + 1)), hard = new Uint8Array(rock.length), docks = dockSpots(mode, folds);
  const base = START[mode], p1 = rand() * 6.28, p2 = rand() * 6.28, twist = rand() < 0.5 ? 1 : -1, holes = [];
  if (id === 'comb') {
    const each = Math.max(2, Math.round(26 / folds));
    for (let i = 0; i < each; i++) {
      const q = 0.12 + 0.82 * Math.sqrt(rand()), a = rand() * ((Math.PI * 2) / folds), r = 3 + rand() * 3.4;
      for (let k = 0; k < folds; k++) holes.push([...place(q, base + a + (k * Math.PI * 2) / folds), r]);
    }
  }
  for (let y = 0; y <= H; y++) for (let x = 0; x <= W; x++) {
    const [q, a0] = polar(x, y), a = a0 - base, i = y * (W + 1) + x, f = Math.max(folds, 2);
    const wob = 0.05 * Math.sin(a * f + p1) + 0.035 * Math.sin(a * f * 2 + q * 9 + p2);
    let d = 1; // 大于 0 是岩石
    if (id === 'comb') for (const h of holes) d = Math.min(d, (Math.hypot(x - h[0], y - h[1]) - h[2]) / 2);
    else if (id === 'rings') { const e = q + wob; d = Math.max(0.12 - Math.abs(e - 0.3), 0.13 - Math.abs(e - 0.68)) * 20; }
    else d = (Math.sin(a * f + twist * q * 7 + p1) + 0.25 + wob * 3) * 2.5;
    for (const [dx, dy] of docks) d = Math.min(d, (Math.hypot(x - dx, y - dy) - 9) / 1.5);
    if (mode !== 'coop') d = Math.min(d, (Math.hypot(x - W / 2, y - H / 2) - 5) / 1.5);
    rock[i] = Math.max(0, Math.min(1, d + 0.5));
    hard[i] = Math.sin(a * f + q * 11 + p2) + Math.sin(q * 17 - a * f * 2 + p1) > 1.15 ? 1 : 0;
  }
  return { rock, hard, docks };
}
