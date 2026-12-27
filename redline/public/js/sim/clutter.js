// 路肩上可以撞飞的东西：路锥、导流桶、油桶、木箱、垃圾桶、轮廓标。位置由赛道决定，每场都一样；撞飞后按三维刚体翻滚，没人看见时归位。
import { rng, wrap } from './track.js';
// 质量以轿车为 1；body 是接触点的形状
export const CLUTTER = {
  cone: { m: 0.004, hw: 0.2, hl: 0.2, H: 0.74, body: 'cone' }, drum: { m: 0.012, hw: 0.3, hl: 0.3, H: 1.02, body: 'round' }, barrel: { m: 0.035, hw: 0.3, hl: 0.3, H: 0.9, body: 'round' },
  crate: { m: 0.03, hw: 0.42, hl: 0.42, H: 0.8, body: 'box' }, bin: { m: 0.03, hw: 0.3, hl: 0.34, H: 1.08, body: 'box' }, post: { m: 0.004, hw: 0.07, hl: 0.04, H: 1.05, body: 'box' },
};
const GROUPS = { city: ['cones', 'bins', 'drums', 'cones', 'bins'], coast: ['posts', 'cones', 'posts', 'drums'], alpine: ['posts', 'crates', 'posts', 'cones'], canyon: ['drums', 'posts', 'barrels', 'cones'], harbor: ['barrels', 'crates', 'cones', 'drums', 'crates'] };
export function clutter(T) {
  const r = rng(T.def.id.length * 977 + Math.round(T.length)), L = T.length, out = [], P = {}, list = GROUPS[T.def.place] || GROUPS.city, w = T.edge - T.half;
  const add = (kind, s, side, k, yaw = 0) => { s = wrap(s, L); const d = side * (T.half + 0.35 + (w - 0.8) * k); T.at(s, P); const o = { kind, s, d, x: P.x + P.nx * d, y: P.y - d * P.bank, z: P.z + P.nz * d, yaw: Math.atan2(P.tx, P.tz) + yaw, vx: 0, vy: 0, vz: 0, hit: 0, rb: null }; o.home = [o.s, o.d, o.x, o.y, o.z, o.yaw]; reset(o); out.push(o); };
  for (let s = 70, n = Math.floor(r() * 9); s < L - 60; n++) {
    const g = list[n % list.length], side = r() < 0.5 ? 1 : -1; let len = 0;
    if (g === 'cones') { const m = 5 + Math.floor(r() * 4); for (let i = 0; i < m; i++) add('cone', s + i * 2.6, side, 0.95 - (i / m) * 0.8, r() * 6); len = m * 2.6; }
    else if (g === 'drums') { const m = 3 + Math.floor(r() * 3); for (let i = 0; i < m; i++) add('drum', s + i * 3.4, side, 0.7 + r() * 0.2, r() * 6); len = m * 3.4; }
    else if (g === 'posts') { for (let i = 0; i < 6; i++) for (const q of [-1, 1]) add('post', s + i * 11, q, 0.8); len = 66; }
    else if (g === 'bins') { add('bin', s, side, 0.85, side * Math.PI / 2); if (r() < 0.6) add('bin', s + 0.85, side, 0.85, side * Math.PI / 2 + 0.12); len = 1; }
    else if (g === 'barrels') { for (let i = 0; i < 4; i++) add('barrel', s + (i >> 1) * 0.72 + r() * 0.1, side, i & 1 ? 0.95 : 0.5, r() * 6); len = 2; }
    else { add('crate', s, side, 0.8, 0.1); add('crate', s + 1.02, side, 0.75, -0.2 + r() * 0.3); if (r() < 0.6) add('crate', s + 2.1, side, 0.85, 0.35); len = 3; }
    s += len + 22 + r() * 34;
  }
  return out.sort((a, b) => a.s - b.s);
}
export function reset(o) { [o.s, o.d, o.x, o.y, o.z, o.yaw] = o.home; o.px = o.x; o.py = o.y; o.pz = o.z; o.pyaw = o.yaw; o.vx = o.vy = o.vz = o.hit = 0; o.rb = null; }
