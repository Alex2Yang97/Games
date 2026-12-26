// 电脑车手（也托管掉线玩家）与警车。只通过方向/油门/刹车开车，和人遵守同样的物理。
import { gap, wrap } from './track.js';
import { turnTo } from './car.js';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), P = {}, Q = {};

function aim(c, x, z, gain = 3.0) { // 让车头指向目标点，漂出去时会反打
  const v = Math.hypot(c.vx, c.vz), course = v > 8 ? Math.atan2(c.vx, c.vz) : c.yaw, head = c.yaw + turnTo(course - c.yaw) * 0.55;
  c.in.steer = clamp(turnTo(head - Math.atan2(x - c.x, z - c.z)) * gain, -1, 1);
}
function thread(race, c, want, v) { // 摩托：在整条路宽上挑一条最空的缝
  const L = race.track.length, lim = race.track.half + 0.8, near = [], put = (s, d, ov, r) => { const a = gap(s, c.s, L), close = v - ov; if (a < -3 || a > 150 || close < 1) return; const t = Math.max(0, a - 4) / close; if (t < 3.6) near.push([d, r, t]); };
  for (const o of race.traffic) if (o.on) put(o.s, o.d, o.loose ? 0 : o.v * o.dir, o.long ? 2.3 : 2);
  for (const o of race.props) if (!o.hit) put(o.s, o.d, 0, o.r + 0.9);
  for (const o of race.cars) if (o !== c && !o.out) put(o.s, o.d, o.vf, 1.8);
  let best = want, low = 1e9, slow = false; for (let d = -lim; d <= lim; d += 0.55) { let k = Math.abs(d - want) * 0.12 + Math.abs(d - c.d) * 0.1; for (const [x, r, t] of near) { const over = r - Math.abs(d - x); if (over > 0) k += (over + 1.5) * (4.2 - t); if (t < 1.1 && (x - c.d) * (x - d) < 0) k += 5; } if (k < low) { low = k; best = d; } }
  for (const [x, r, t] of near) if (Math.abs(c.d - x) < r - 0.3 && t < 0.8) slow = true; return [best, slow];
}
function avoid(race, c, want, v) { // 前方有慢车或路障就往空的一侧让
  const L = race.track.length, lim = race.track.half - 1.2; let slow = false;
  const see = (o, s, d, ov, r) => { const a = gap(s, c.s, L); if (a < 1 || a > 12 + v * 1.6) return; const close = v - ov; if (close < 1.5) return; r += (c.spec.r - 1) * 0.35; if (Math.abs(want - d) > r) return; if (a / close > (c.spec.bike ? 4 : 3.2)) return;
    const R = d + r, Lf = d - r; want = R > lim ? Lf : Lf < -lim ? R : Math.abs(R - c.d) < Math.abs(Lf - c.d) ? R : Lf; if (Math.abs(c.d - d) < 1.9 && a < close * 0.75) slow = true; };
  for (const o of race.traffic) if (o.on) see(o, o.s, o.d, o.loose ? 0 : o.v * o.dir, o.long ? 3.1 : 2.7);
  for (const o of race.props) if (!o.hit) see(o, o.s, o.d, 0, o.r + 1.5);
  for (const o of race.cars) if (o !== c && !o.out) see(o, o.s, o.d, o.vf, 2.5);
  return [clamp(want, -lim, lim), slow];
}
export function racer(race, c, dt) {
  const T = race.track, L = T.length, v = Math.max(0, c.vf), sk = c.skill;
  T.at(c.s + 9 + v * 0.62, P); T.at(c.s + 24 + v * 1.25, Q);
  let want = c.lane * T.half * 0.4 + clamp(P.k * 170, -0.6, 0.6) * T.half - clamp(Q.k * 60, -0.3, 0.3) * T.half; // 外-内-外
  let slow; [want, slow] = (c.spec.bike ? thread : avoid)(race, c, want, v);
  aim(c, P.x + P.nx * want, P.z + P.nz * want);
  const lim = T.limit[T.idx(c.s + v * 0.16)] * sk * (c.spec.bike ? c.spec.grip * 0.985 : Math.sqrt(c.spec.grip)), hot = v > lim;
  c.in.brake = v > lim + 2.5 || (slow && v > 14); c.in.gas = !hot && !c.in.brake; c.in.hand = false;
  const straight = Math.min(T.limit[T.idx(c.s + 60)], T.limit[T.idx(c.s + 130)]);
  c.think -= dt; if (c.nosOn > 0) c.nosOn -= dt; else if (c.nitro > 0.55 && straight > 66 && c.think <= 0 && race.t > 4) { c.nosOn = 1.2 + race.rand() * 1.4; c.think = 3 + race.rand() * 6; }
  c.in.nos = c.nosOn > 0 && !c.in.brake && straight > 58;
}
export function cop(race, c, dt) {
  const T = race.track, L = T.length, t = c.target, v = Math.max(0, c.vf);
  if (c.mode === 'park') { c.in.gas = c.in.nos = c.in.hand = false; c.in.brake = false; c.in.steer = 0; c.hold = 0.2; if (t && gap(t.s, c.s, L) > -46) { c.mode = 'chase'; c.hold = 0; race.emit({ type: 'siren', car: c.i }); } return; }
  if (!t) { c.in.gas = v < 30; c.in.brake = false; T.at(c.s + 20 + v * 0.5, P); aim(c, P.x + P.nx * 3, P.z + P.nz * 3); return; }
  const a = gap(t.s, c.s, L); let want, slow = false, lim = T.limit[T.idx(c.s + v * 0.16)] * 1.03;
  if (a > 26 || a < -30) { T.at(c.s + 9 + v * 0.6, P); [want, slow] = avoid(race, c, clamp(t.d * 0.5 + P.k * 120 * T.half, -T.half + 1.5, T.half - 1.5), v); aim(c, P.x + P.nx * want, P.z + P.nz * want); if (a < -30) lim = Math.min(lim, Math.max(8, t.vf * 0.72)); }
  else if (a > 3.2) { // 贴上去：瞄准后轮侧面做 PIT 撞击
    const side = c.d >= t.d ? 1 : -1, close = clamp(a / 26, 0, 1), d = clamp(t.d + side * (0.5 + close * 1.4), -T.half - 0.8, T.half + 0.8), ahead = Math.min(a, 8 + v * 0.22); T.at(c.s + ahead + v * 0.16, P); aim(c, P.x + P.nx * d, P.z + P.nz * d, 2.7); lim = Math.min(lim + 4, t.vf + 9 + a * 0.4); }
  else { // 并排：往玩家身上靠，把人逼停
    const side = c.d >= t.d ? 1 : -1; T.at(c.s + 7 + v * 0.35, P); const push = Math.sin(race.t * 1.7 + c.i * 2) > -0.2 ? 0.2 : 2.6, d = clamp(t.d + side * push, -T.half - 0.8, T.half + 0.8); aim(c, P.x + P.nx * d, P.z + P.nz * d, 2.7); lim = Math.min(lim + 3, a < -2 ? t.vf - 3 : t.vf + 4); }
  c.in.brake = v > lim + 3 || (slow && v > 16); c.in.gas = v < lim && !c.in.brake; c.in.nos = a > 60 && v < lim - 6 && lim > 45; if (c.in.nos) c.nitro = 1; c.in.hand = false;
}
