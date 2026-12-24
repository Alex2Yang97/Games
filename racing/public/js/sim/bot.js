// 电脑车手，也负责托管掉线玩家和冲线后的车。只通过方向/油门/刹车开车，和人遵守同样的物理。
import { gap, hazardAt } from './track.js';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const P = {}, H = {};

export function drive(race, c, dt) {
  const T = race.track, L = T.length, half = T.half, v = Math.max(0, c.vf), look = 7 + v * 0.42;
  let k = 0; for (let a = 4; a < 14 + v * 0.9; a += 5) { const q = Math.abs(T.at(c.s + a, P).k); if (q > k) k = q; }
  T.at(c.s + look, P);
  // 走线：平时偏向自己的车道，弯里靠内侧
  let want = c.ai.lane * half * 0.55 + clamp(P.k * 22, -0.55, 0.55) * half + Math.sin(race.t * 0.5 + c.ai.mood) * 0.8;
  if (!c.item && c.done === null) for (const b of race.boxes) { const a = gap(b.s, c.s, L); if (a > 4 && a < 45 && b.off <= 0 && Math.abs(b.d - c.d) < 5) { want = b.d; break; } }
  for (const q of T.pads) { const a = gap(q.s, c.s, L); if (a > 3 && a < 40) want = q.d; }
  // 躲避：预测障碍在我到达时的位置，往空的一侧让
  const dodge = (s, d, r) => { const a = gap(s, c.s, L); if (a < 1 || a > 38 || Math.abs(want - d) > r) return; const right = d + r, left = d - r; want = right > half - 0.6 ? left : left < -half + 0.6 ? right : Math.abs(right - c.d) < Math.abs(left - c.d) ? right : left; };
  let slow = false;
  if (c.done === null) for (const h of T.hazards) {
    const a = gap(h.s, c.s, L); if (a < 0 || a > 38) continue;
    hazardAt(h, race.t + a / Math.max(v, 12), H);
    if (h.type === 'stomper') { if (H.y < 4.5) dodge(h.s, h.d, h.r + 1.6); }
    else dodge(h.s, H.d, h.type === 'gate' ? h.hw * half + 1.8 : h.r + 2.2);
    if (h.type === 'gate' && a < 14 && Math.abs(c.d - H.d) < h.hw * half + 0.6) slow = true;
  }
  for (const o of race.oils) dodge(o.s, o.d, 3);
  for (const o of race.cars) if (o !== c && o.vf < v - 3) { const a = gap(o.s, c.s, L); if (a > 1 && a < 14) dodge(o.s, o.d, 2.7); }
  want = clamp(want, -half + 0.8, half - 0.8);

  const tx = P.x + P.nx * want - c.x, tz = P.z + P.nz * want - c.z;
  let rel = c.yaw - Math.atan2(tx, tz); rel -= Math.round(rel / (Math.PI * 2)) * Math.PI * 2;
  c.in.steer = clamp(rel * 2.6, -1, 1);
  const safe = k > 0.004 ? 1.12 / k : 99; // 该弯道能跟得上的速度
  c.in.gas = v < safe && !(slow && v > 14); c.in.brake = v > safe + 5 || (slow && v > 18);
  if (c.in.brake) c.in.gas = false;

  if (c.item && c.done === null && (c.ai.think -= dt) <= 0) {
    const near = (lo, hi) => race.cars.some((o) => { const a = gap(o.s, c.s, L); return o !== c && o.done === null && a > lo && a < hi; });
    const ok = { boost: k < 0.02, shield: true, oil: near(-30, -3), bomb: near(12, 70), rocket: near(8, 120), emp: c.rank > 2 }[c.item];
    c.ai.wait = (c.ai.wait || 0) + dt;
    if (ok || c.ai.wait > 9) { race.use(c); c.ai.think = 1 + race.rand() * 3; c.ai.wait = 0; }
  }
}
