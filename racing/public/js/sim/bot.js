// 电脑车手，也负责托管掉线玩家和冲线后的车。只通过方向/油门/刹车开车，和人遵守同样的物理。
// 沿赛车线跑，按算好的刹车点减速，大弯会漂移；水平越低，走线越飘、刹车越早、漂移越少。
import { TOP, TURN, gap, hazardAt } from './track.js';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const P = {}, H = {};

export function drive(race, c, dt) {
  const T = race.track, L = T.length, half = T.half, line = T.line, v = Math.max(0, c.vf), look = 6 + v * (c.drift ? 0.3 : 0.36), sure = c.bot ? clamp((c.skill - 0.78) / 0.2, 0, 1) : 0.25; // sure：0 新手，1 高手；替掉线玩家代驾时只求稳，不占便宜
  T.at(c.s + look, P);
  let want = line.off(c.s + look) * (0.55 + 0.45 * sure) + c.ai.lane * half * (0.42 - 0.26 * sure) + Math.sin(race.t * 0.5 + c.ai.mood) * (1.3 - sure);
  // 跟车：先吃尾流，追近了再抽头超车
  for (const o of race.cars) if (o !== c && o.done === null) { const a = gap(o.s, c.s, L); if (a > 6 && a < 22 && Math.abs(o.d - c.d) < 4 && o.vf > 20 && c.tow < 0.9 && c.towOff <= 0) want += (o.d - want) * 0.55 * sure; }
  if (!c.item && c.rolling <= 0 && c.done === null) for (const b of race.boxes) { const a = gap(b.s, c.s, L); if (a > 4 && a < 45 && b.off <= 0 && Math.abs(b.d - c.d) < 5) { want = b.d; break; } }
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
  for (const q of T.patches) { const a = gap(q.s, c.s, L); if (q.kind === 'sand' && a > -q.len && a < 34) dodge(c.s + 2, q.d, q.hw + 1); }
  for (const o of race.cars) if (o !== c && o.vf < v - 3) { const a = gap(o.s, c.s, L); if (a > 1 && a < 14) dodge(o.s, o.d, 2.7); }
  for (const o of race.cars) if (o !== c && Math.abs(o.y - c.y) < 2 && Math.abs(gap(o.s, c.s, L)) < 5.5) { const side = c.d - o.d, room = 2.9; if (Math.abs(side) < room + 0.6 && (want - o.d) * side < room * Math.abs(side)) want = o.d + (side < 0 ? -room : room); } // 并排时留一个车位，不硬挤
  want = clamp(want, -half + 0.8, half - 0.8);

  // 瞄准点换算成需要的转向速度；滑动时车头和行进方向不一致，两者折中
  const aim = Math.atan2(P.x + P.nx * want - c.x, P.z + P.nz * want - c.z), turn = (a) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
  const go = v > 8 ? Math.atan2(c.vx, c.vz) : c.yaw, rel = turn(c.yaw - aim) * (c.drift ? 0.5 : 1) + (c.drift ? turn(go - aim) * 0.5 : 0);
  const most = TURN[0] - TURN[1] * Math.min(1, v / TOP);
  c.in.steer = c.drift ? clamp((rel * 3.4 - c.drift * 0.6) / (most * 1.05), -1, 1) : clamp(rel * 2.6, -1, 1);

  const safe = line.pace(c.s + 2 + v * 0.05) * (0.9 + 0.06 * sure) * (1 - Math.abs(c.d - want) * 0.006) * (c.bot ? 1 : 0.86);
  let turned = 0; for (let a = 4; a < 52; a += 6) turned += T.at(c.s + a, P).k * 6; // 前方这段路一共要转多少
  const bend = T.at(c.s + 7, P).k, out = T.at(c.s + v * 0.5, P).k, low = Math.min(line.pace(c.s + 4), line.pace(c.s + v * 0.4)), icy = c.road === 'ice' || c.road === 'water', hop = T.ramps.some((q) => { const a = gap(q.s, c.s, L); return a > -q.len && a < 45; }); // 起跳前把车摆正
  if (!c.drift) { const big = Math.abs(turned) > 0.95 && Math.abs(bend) > 0.022; if (!big) c.ai.dice = null; else if (c.ai.dice == null) c.ai.dice = race.rand() < 0.15 + 0.8 * sure; }
  const slide = hop ? false : c.drift ? Math.sign(turned) === c.drift && out * c.drift > 0.004 && v < low * 1.3 && Math.abs(c.d) < half - 0.3 && Math.abs(turn(c.yaw - go)) < 0.75 : c.ai.dice && !icy && !slow && v > 22 && v < low * 1.16 && out * turned > 0 && Math.sign(turned) === Math.sign(c.steer) && Math.abs(c.steer) > 0.3;
  if (slide && c.done === null) { c.in.gas = c.in.brake = true; }
  else { c.in.gas = v < safe && !(slow && v > 14); c.in.brake = v > safe + 3 || (slow && v > 18); if (c.in.brake) c.in.gas = false; }

  if (c.item && c.done === null && (c.ai.think -= dt) <= 0) {
    const near = (lo, hi) => race.cars.some((o) => { const a = gap(o.s, c.s, L); return o !== c && o.done === null && a > lo && a < hi; }), hunted = c.threat > race.t;
    const ok = { boost: Math.abs(bend) < 0.02 && !c.drift, shield: hunted || c.ai.wait > 5, oil: hunted || near(-30, -3), bomb: near(12, 70), rocket: near(8, 120), emp: c.rank > 2 }[c.item];
    c.ai.wait = (c.ai.wait || 0) + dt;
    if (ok || c.ai.wait > 9) { race.use(c); c.ai.think = 1 + race.rand() * 3; c.ai.wait = 0; }
  }
}
