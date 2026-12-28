// 电脑车手（也托管掉线玩家）与警车。只通过方向/油门/刹车开车，和人遵守同样的物理。
import { gap, wrap } from './track.js';
import { hold, turnTo } from './car.js';
import { grip } from './line.js';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), P = {}, Q = {};

function aim(c, x, z, gain = 3.0) { // 让车头指向目标点，漂出去时会反打
  const v = Math.hypot(c.vx, c.vz), course = v > 8 ? Math.atan2(c.vx, c.vz) : c.yaw, head = c.yaw + turnTo(course - c.yaw) * 0.55;
  c.in.steer = clamp(turnTo(head - Math.atan2(x - c.x, z - c.z)) * gain, -1, 1);
}
// 循线：按弯道曲率预先给方向（前馈），再修正朝向和横向偏差。这样过弯不会总往外漂
function follow(race, c, want, v, dt) {
  const T = race.track, i = T.idx(c.s + v * 0.01), j = T.idx(c.s + v * 0.045), n = T.N, dl = (T.line.d[(j + 2) % n] - T.line.d[(j + n - 2) % n]) / (4 * T.step), f = T.at(c.s + v * 0.045, Q);
  c.aimD ??= c.d; const rate = 3.5 + v * 0.13; c.aimD += clamp(want - c.aimD, -rate * dt, rate * dt); if (Math.abs(c.aimD - c.d) > 3.2) c.aimD = c.d + clamp(c.aimD - c.d, -3.2, 3.2);
  const dodge = clamp(Math.abs(c.aimD - T.line.d[j]) / 1.6, 0, 1), dir = Math.atan2(f.tx, f.tz) - Math.atan(dl * (1 - dodge)) - Math.atan(((c.aimD - c.d) * (0.5 + 1.1 * dodge)) / (v * 0.55 + 5)), course = v > 8 ? Math.atan2(c.vx, c.vz) : c.yaw, head = c.yaw + turnTo(course - c.yaw) * 0.8;
  const mu = (race.mu + (1 - race.mu) * c.spec.wet) * c.spec.grip * hold(c.spec, v) * (c.flat > 0 ? 0.62 : 1), need = (T.line.k[i] * v * v) / (grip(v) * mu), ff = Math.sign(need) * (1 - (1 - Math.min(1, Math.abs(need))) ** 0.53);
  c.in.steer = clamp(ff + turnTo(head - dir) * 18 - (c.w - v * T.line.k[j]) * 0.35, -1, 1);
}
// 在整条路宽上挑一条最空、又离赛车线最近的缝。算的是“开到那里时”前车会在哪，所以能提前变道
function thread(race, c, want, v) {
  const L = race.track.length, bike = c.spec.bike, lim = race.track.half + (bike ? 0.8 : -1.1), wide = c.spec.r + (bike ? 0.6 : 0.35), near = []; let slow = false;
  const put = (s, d, ov, r, hl) => { const a = gap(s, c.s, L), close = v - ov; if (a < -hl - 2 || a > 280) return; if (a > hl + 2.4 && close < 1) return; const t = Math.max(0, a - hl - 2.2) / Math.max(1, close); if (t < 3.8) near.push([d, r + wide, t]); };
  for (const o of race.traffic) if (o.on) { put(o.s, o.d, o.loose ? 0 : o.v * o.dir, o.long ? 1.2 : 1, o.hl); if (o.next != null && !o.loose) put(o.s, o.next, o.v * o.dir, o.long ? 1.2 : 1, o.hl); }
  for (const o of race.props) if (!o.hit) put(o.s, o.d, 0, o.kind === 'police' ? 2.1 : o.r, 0.5);
  for (const o of race.cars) if (o !== c && !o.out) put(o.s, o.d, o.vf, o.spec.r + 0.1, o.spec.off + o.spec.r);
  if (!near.length) { c.pick = undefined; return [clamp(want, -lim, lim), false]; }
  let best = want, low = 1e9; const room = 3.2 + v * 0.055; // 横移一米大约要多少时间：离得越近，越不该横穿
  for (let d = -lim; d <= lim + 1e-6; d += 0.45) { let k = Math.abs(d - want) * 0.16 + Math.abs(d - c.d) * 0.06 + (c.pick === undefined ? 0 : Math.min(1.2, Math.abs(d - c.pick)) * 0.55); for (const [x, r, t] of near) { const over = r - Math.abs(d - x); if (over > 0) k += (Math.min(over, 1.2) + 1.3) * (4.4 - t); if ((x - c.d) * (x - d) < 0 && t * room < Math.abs(d - c.d) + 0.6) k += 9; } if (k < low) { low = k; best = d; } }
  for (const [x, r, t] of near) if (Math.abs(c.d - x) < r - 0.35 && t < Math.max(0.55, (Math.abs(best - c.d) + 0.5) / room) && t > 0) slow = true;
  c.pick = best; return [best, slow];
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
  // 沿赛车线开；每人的习惯线略有不同，弯里收拢到同一条线
  const i = T.idx(c.s + 5 + v * 0.3), bend = clamp(Math.abs(T.line.k[i]) * 160, 0, 1);
  let want = clamp(T.line.d[i] + c.lane * 1.5 * (1 - bend * 0.75), 1.25 - T.half, T.half - 1.25);
  let slow; [want, slow] = thread(race, c, want, v);
  follow(race, c, want, v, dt);
  // 偶尔犯错：刹车晚了一点，水平越低越常见
  if (c.err > 0) c.err -= dt; else if (race.rand() < dt * 0.016 * clamp((1.02 - sk) * 9, 0.05, 1.3)) c.err = 1.6;
  // 偏离赛车线时弯会变急，相应收一点速度
  const off = Math.abs(c.d - T.line.d[T.idx(c.s)]), base = T.limit[T.idx(c.s + v * 0.12)], lim = base * Math.sqrt(hold(c.spec, base)) * sk * (c.spec.bike ? c.spec.grip * 0.985 : Math.sqrt(c.spec.grip)) * Math.sqrt(race.mu + (1 - race.mu) * c.spec.wet) * (1 - bend * Math.min(0.09, off * 0.022)) * (c.err > 0 ? 1.07 : 1), hot = v > lim;
  c.in.brake = v > lim + 1.6 || (slow && v > 14); c.in.gas = !hot && !c.in.brake; c.in.hand = false;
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
