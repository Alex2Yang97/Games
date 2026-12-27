// 路上普通车的驾驶员和车身。车沿自己的车道开，但横向、前后都有真实的加速度上限；车身架在弹簧上，刹车点头、过弯侧倾。
// 公平规则：躲闪只会离赛车更远；赛车快到跟前时不换道，已经在往那边挪的也会停住。
import { gap } from './track.js';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), P = {}, { abs, sign, sqrt, max, min } = Math;
// vd 横向速度；p / r 车身点头与侧倾（弧度，点头、往右倒为正）；steer 前轮转角；sig 转向灯（1 左 -1 右 2 双闪）；next 准备换去的车道；dodge 躲闪量
export const driver = (r) => ({ vd: 0, p: 0, vp: 0, r: 0, vr: 0, steer: 0, sig: 0, sigT: 0, next: null, think: 3 + r() * 9, dodge: 0, dodgeT: 0, flash: 0, honk: -9, seen: null });
const room = (race, o, d) => { const L = race.track.length, no = (s, x, back, front) => { const a = gap(s, o.s, L) * o.dir; return a > -back && a < front && abs(x - d) < 2.2; }; return !race.traffic.some((q) => q !== o && q.on && (no(q.s, q.d, 16, 30) || no(q.s, q.lane, 16, 30) || (q.next !== null && no(q.s, q.next, 16, 30)))) && !race.props.some((q) => !q.hit && no(q.s, q.d, 10, 90)); };
// 赛车是不是还远：5 秒内追不上、也不在 40 米以内
const clear = (race, o) => { const L = race.track.length; return race.cars.every((c) => { if (c.out) return true; const a = gap(c.s, o.s, L) * o.dir, close = a < 0 ? c.vf * o.dir - o.v : o.v - c.vf * o.dir; return abs(a) > 40 && (close <= 0 || abs(a) / close > 5); }); };

export function driveTraffic(race, o, dt) {
  const T = race.track, L = T.length, big = o.kind === 'truck', v = o.v; let want = o.v0, hard = false, blocked = false, pull = 0, lo = -T.half - 0.6, hi = T.half + 0.6;
  // 前面有慢车、残骸或路障：按距离减速
  const see = (s, d, u, us) => { const a = gap(s, o.s, L) * o.dir; if (a <= 0 || abs(d - o.d) > 2) return; const close = v - u * o.dir; if (a > 34 + max(0, close) * 1.2) return; const w = max(0, u * o.dir + (a - 11) * 0.7); if (w < want) { want = w; hard = hard || w < v - 3; if (!us) blocked = true; } };
  for (const q of race.traffic) if (q !== o && q.on) see(q.s, q.d, q.loose ? 0 : q.v * q.dir); for (const q of race.props) if (!q.hit) see(q.s, q.d, 0);
  for (const c of race.cars) {
    if (c.out) continue; const a = gap(c.s, o.s, L) * o.dir, e = c.d - o.d, u = c.vf * o.dir, close = v - u, near = abs(e); see(c.s, c.d, c.vf, true);
    if (c.cop && c.mode === 'chase' && abs(a) < 110) pull = 1; // 听到警笛就靠边、放慢
    const was = o.seen?.[c.i]; (o.seen ??= [])[c.i] = a;
    // 迎面冲过来：闪大灯、按喇叭、重刹，并往赛车不在的那一侧让
    if (a > 0 && u < -8 && a / close < 1.7 && near < (o.flash > 0 ? 3.6 : 2.4)) { want = min(want, o.v0 * 0.35); hard = true; o.flash = 0.7; if (o.dodgeT <= 0 && near > 0.2) { o.dodge = -sign(e) * (big ? 0.5 : 0.95); o.dodgeT = 1.4; } if (race.t - o.honk > 4) { o.honk = race.t; race.emit({ type: 'honk', car: -1, x: o.x, z: o.z, big }); } }
    // 被赛车从旁边高速超过：吓一跳，往外躲一点
    else if (was < 0 && a >= 0 && a < 8 && u - v > 12 && near < 2.9 && o.dodgeT <= 0) { o.dodge = -sign(e) * (big ? 0.2 : 0.42); o.dodgeT = 0.9; if (near < 2.4 && race.t - o.honk > 6) { o.honk = race.t; race.emit({ type: 'honk', car: -1, x: o.x, z: o.z, big }); } }
    // 赛车一秒内就到、或者正并排：不许往它那边挪
    if (near > 0.2 && near < 5 && abs(a) < 9 + max(0, a < 0 ? -close : close)) { if (e > 0) hi = min(hi, max(o.d, c.d - 3.4)); else lo = max(lo, min(o.d, c.d + 3.4)); }
  }
  // 弯里自己会慢下来
  T.at(o.s + o.dir * v * 1.3, P); want = min(want, sqrt(5.5 / max(1e-4, abs(P.k)))); if (pull) want = min(want, o.v0 * 0.8);
  // 换道：先打灯一秒多，再慢慢过去；赛车在附近时不换
  o.think -= dt * (blocked ? 2.5 : 1);
  if (o.next === null && o.think <= 0) { o.think = 5 + race.rand() * 9; const pick = race.rand(); if (race.phase === 'race' && v > 8 && !pull && abs(P.k) < 0.006 && (blocked || pick < 0.4)) { const c = T.lanes.filter(([d, dir]) => dir === o.dir && abs(d - o.lane) > 1 && abs(d - o.lane) < 4.5 && room(race, o, d)); if (c.length && clear(race, o)) { o.next = c[Math.floor(pick * 97) % c.length][0]; o.sigT = 1.3; } } }
  if (o.next !== null) { o.sigT -= dt; if (o.sigT <= 0) { if (o.lane !== o.next && clear(race, o) && room(race, o, o.next)) o.lane = o.next; else if (o.lane !== o.next || abs(o.d - o.lane) < 0.35) o.next = null; } }
  const outer = sign(o.lane) || 1; o.sig = o.next !== null ? -sign((o.next === o.lane ? o.lane - o.d : o.next - o.lane) * o.dir) : pull && abs(o.lane) > 3 ? -outer * o.dir : 0;
  if (o.dodgeT > 0) o.dodgeT -= dt; else o.dodge *= 1 - dt * 1.6; o.flash = max(0, o.flash - dt);
  // 前后：平时缓，遇险才重刹
  const acc = clamp((want - v) * (hard ? 5 : 1.4), hard ? (big ? -7 : -9.5) : -3.2, big ? 1.4 : 2.6); o.v = max(0, v + acc * dt); o.braking = acc < -1.3 ? 0.25 : max(0, o.braking - dt);
  // 左右：目标是车道中心加躲闪量，横向加速度有上限
  const goal = clamp(o.lane + o.dodge + (pull ? outer * (abs(o.lane) > 3 ? 0.9 : 0.3) : 0) + Math.sin(o.s * 0.021 + o.i * 2.1) * 0.1, lo, hi), urgent = o.dodgeT > 0, roll = min(1, o.v / 9), top = (urgent ? 2.8 : 1.5) * roll, cap = urgent ? 6.5 : 2, vd = o.vd; o.vd += clamp(clamp((goal - o.d) * (urgent ? 3.2 : 1.5), -top, top) - o.vd, -cap * dt, cap * dt);
  const side = (o.vd - vd) / dt; o.d += o.vd * dt; o.s = ((o.s + o.v * o.dir * dt) % L + L) % L; o.spin = (o.spin + o.v * dt * 2.7) % 6.2832; T.at(o.s, P);
  o.x = P.x + P.nx * o.d; o.z = P.z + P.nz * o.d; o.y = P.y - o.d * P.bank; const f = max(o.v, 5) * o.dir; o.yaw = Math.atan2(P.tx * f + P.nx * o.vd, P.tz * f + P.nz * o.vd); o.vx = P.tx * o.v * o.dir + P.nx * o.vd; o.vz = P.tz * o.v * o.dir + P.nz * o.vd;
  const lat = (o.v * o.v * P.k + side) * o.dir; o.steer += (clamp((lat / max(20, o.v * o.v)) * (big ? 4.2 : 2.75), -0.45, 0.45) - o.steer) * min(1, dt * 7); sway(o, dt, acc, lat);
}
// 车身弹簧：acc 前后加速度，lat 往右的加速度。货车重心高，晃得慢、晃得多
export function sway(o, dt, acc, lat) { const big = o.kind === 'truck', w = big ? 38 : 80, c = big ? 3.6 : 5.6; o.vp += ((-acc * (big ? 0.0034 : 0.0046) - o.p) * w - o.vp * c) * dt; o.vr += ((-lat * (big ? 0.011 : 0.0095) - o.r) * w - o.vr * c) * dt; o.p = clamp(o.p + o.vp * dt, -0.07, 0.07); o.r = clamp(o.r + o.vr * dt, -0.09, 0.09); }
