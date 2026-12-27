// 车辆动力学：两轮简化模型 + 饱和轮胎 + 摩擦圆。单位米/秒/弧度，质量归一，所以力就是加速度。
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), PI2 = Math.PI * 2;
export const turnTo = (a) => a - Math.round(a / PI2) * PI2;
// 编号与 shared.js 的 CARS 一致。power/pull：极速与起步；grip 抓地；slide 漂移幅度；mass 质量（跑车为 1）
// hw/hl/H/cz：车身的半宽、半长、高、中心前后偏移（碰撞按这个轮廓算）；r 是给电脑车手和擦身判定用的宽度；tough：一次撞击让车速突变多少 m/s 会翻车；wet 雨天保住的抓地；gain 漂移攒氮气倍率；fall 摩托多重的撞击会摔车
const car = (o) => ({ mass: 1, r: 1, off: 1.15, hw: 0.98, hl: 2.12, H: 1.16, cz: 0.2, wet: 0, gain: 1, flat: 5, tough: 26, sway: 1, ...o });
export const SPECS = [
  car({ id: 'balance', power: 545, pull: 11.2, grip: 1, slide: 1 }),
  car({ id: 'speed', power: 632, pull: 10.6, grip: 0.97, slide: 1.06 }),
  car({ id: 'grip', power: 500, pull: 12.2, grip: 1.045, slide: 0.94 }),
  car({ id: 'muscle', power: 585, pull: 13, grip: 0.95, slide: 1.18, mass: 1.15, off: 1.3, hw: 0.95, hl: 2.34, H: 1.36, cz: 0.05, sway: 1.35, gain: 1.35 }),
  car({ id: 'rally', power: 512, pull: 12.4, grip: 1.01, slide: 1.1, mass: 0.92, r: 0.97, off: 1.05, hw: 0.92, hl: 2.05, H: 1.46, cz: 0.03, sway: 1.3, wet: 1, gain: 1.2 }),
  car({ id: 'offroad', power: 556, pull: 11.4, grip: 0.955, slide: 0.95, mass: 1.5, r: 1.02, off: 1.15, hw: 0.97, hl: 2.24, H: 1.9, cz: 0, sway: 2, tough: 33, flat: 1.8 }),
  car({ id: 'sport', bike: true, power: 590, pull: 14, grip: 1, slide: 0.35, mass: 0.35, r: 0.42, off: 0.62, hw: 0.36, hl: 1.0, H: 1.3, cz: 0, fall: 13 }),
  car({ id: 'cruiser', bike: true, power: 540, pull: 12.6, grip: 0.99, slide: 0.4, mass: 0.5, r: 0.48, off: 0.72, hw: 0.42, hl: 1.14, H: 1.35, cz: 0, fall: 18 }),
];
const A = 1.35, B = 1.3, WB = A + B, IZ = 1.9, G = 9.8, DRAG = 0.00152, LIN = 0.012;
export const TOP = 71; // 不用氮气时大约的极速 (m/s)，表上约 255 km/h

const tire = (a) => Math.sin(1.32 * Math.atan(9.5 * a)); // 约 9° 达到峰值，之后缓慢下降

// 在一个物理步里推进一辆车。env: { mu 路面附着, assist 是否辅助反打, power 动力倍率 }
export function drive(c, dt, env) {
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), rx = -fz, rz = fx, vf = c.vx * fx + c.vz * fz, vr = c.vx * rx + c.vz * rz, sp = Math.abs(vf), S = c.spec, inp = c.in;
  const mu = (env.mu + (1 - env.mu) * S.wet) * S.grip * (c.flat > 0 ? 0.62 : 1), daze = c.daze, lat = mu * (13.2 + Math.min(9, sp * sp * 0.0032)) * (1 - 0.42 * daze); // 速度越高下压力越大
  // 方向：打满时刚好用到前轮极限，所以手机打多少都不会“突然失控”
  const want = clamp(inp.steer, -1, 1);
  c.wheel += clamp(want - c.wheel, -dt * 7, dt * 7);
  const beta = sp > 4 ? Math.atan2(vr, sp) : 0; // 车身侧滑角：正值表示车往右滑
  const slide = clamp((Math.abs(beta) - 0.09) * 6, 0, 1);
  const pull = Math.min(0.97, Math.abs(c.wheel)), need = Math.min(0.5, Math.atan((WB * lat * pull) / Math.max(30, sp * sp)) + Math.tan(Math.asin(pull) / 1.32) / 9.5 * 0.45) * Math.sign(c.wheel); // 反解轮胎曲线：打一半方向 = 用一半抓地
  const delta = clamp(need + c.wheel * slide * 0.2 + beta * slide * 0.72, -0.72, 0.72); c.delta = delta;
  if (c.air > 0) { c.yaw -= c.w * dt; return; }

  // 纵向：恒功率 + 起步牵引力上限
  let fxl = 0, burn = 0; const rev = vf < -0.5;
  if (c.nitro > 0 && inp.nos && c.hold <= 0 && vf > 5) { burn = 1; c.nitro = Math.max(0, c.nitro - dt / 3.6); }
  c.burn += (burn - c.burn) * Math.min(1, dt * 9);
  const gas = inp.gas || inp.nos ? 1 : 0, brake = inp.brake ? 1 : 0, shift = c.shift > 0 ? 0.25 : 1;
  if (gas && c.hold <= 0) fxl += Math.min(S.pull, (S.power * env.power) / Math.max(sp, 1)) * shift * (c.flat > 0 ? 0.6 : 1) * (c.spin > 0 ? 0.72 : 1) + (c.kick > 0 ? 4.5 : 0) + c.burn * 8.5;
  else if (sp > 1) fxl -= 1.6 * Math.sign(vf);
  if (brake) { if (vf > 1.2) fxl -= 17 * mu; else if (!gas) fxl -= vf > -9 ? 6 : 0; }
  if (inp.hand && sp > 1) fxl -= 5.5 * Math.sign(vf);
  fxl -= vf * sp * DRAG + vf * LIN; if (c.hold > 0) fxl -= clamp(vf * 4, -14, 14);
  // 漂移：手刹，或踩着油门点一下刹车，会让车尾松开一小会儿；松开油门再刹车是正常的带刹车入弯
  const kick = inp.hand || (brake && gas) ? 1 : 0;
  if (brake && gas && !S.bike && !c.wasBrake && Math.abs(want) > 0.3 && sp > 17) c.loose = 0.34; c.wasBrake = brake; c.loose = Math.max(0, c.loose - dt);
  const trail = brake && !gas && !inp.hand ? 0.94 : 1; // 循迹刹车：车尾略松，帮着车头转进弯心
  const rear = (inp.hand ? 0.5 : c.loose > 0 ? 0.6 : trail) * (kick && !inp.hand ? 0.82 : 1) * (1 - slide * (gas ? 0.13 : 0) * S.slide);
  // 轮胎侧向力
  const v0 = Math.max(sp, 3.5), aF = Math.atan2(vr + A * c.w, v0) - delta * (rev ? -1 : 1), aR = Math.atan2(vr - B * c.w, v0);
  const load = clamp(fxl * 0.004, -0.035, 0.05), nF = (B / WB - load), nR = (A / WB + load), circle = Math.sqrt(Math.max(0.35, 1 - (Math.min(1, Math.abs(gas ? Math.min(S.pull, fxl) : brake ? 9 : 0) / lat) ** 2) * 0.28));
  const fF = -lat * nF * tire(aF), fR = -lat * nR * tire(aR) * rear * circle, cd = Math.cos(delta);
  // 漂移状态：侧滑角由方向盘控制——往弯里打滑得更开，回正或反打就收住
  if (!c.slideDir && sp > 14 && Math.abs(want) > 0.3 && !rev && (inp.hand || c.loose > 0)) { c.slideDir = Math.sign(want); c.slideT = 0; c.slideOff = 0; }
  if (c.slideDir) {
    const dir = c.slideDir, into = want * dir, tgt = -dir * (0.16 + 0.42 * Math.max(0, into) * S.slide + (inp.hand ? 0.12 : 0)), v = Math.hypot(c.vx, c.vz) || 1, ux = c.vx / v, uz = c.vz / v; c.slideT += dt; c.slideOff = into < -0.3 ? c.slideOff + dt * 2.4 : into < 0.12 ? c.slideOff + dt : Math.max(0, c.slideOff - dt * 2);
    const turn = dir * lat * 0.97 * clamp(0.3 + 0.7 * into, -0.35, 1), slow = -Math.abs(beta) * 13 + fxl * (gas ? 0.96 : 1) + (gas ? 1.2 : -2);
    c.vx += (ux * slow - uz * turn) * dt; c.vz += (uz * slow + ux * turn) * dt; const wd = turn / Math.max(v, 8) - 5.2 * (tgt - beta); c.w += (clamp(wd, -2.6, 2.6) - c.w) * Math.min(1, dt * 9); c.yaw -= c.w * dt;
    c.delta = clamp(beta * 0.9 + want * 0.12, -0.6, 0.6); if (c.slideOff > 0.3 || sp < 11 || rev || c.hold > 0) c.slideDir = 0;
    c.slipR = Math.abs(beta) * 1.6; c.slipF = 0; c.gx += (slow - c.gx) * Math.min(1, dt * 9); c.gy += (turn - c.gy) * Math.min(1, dt * 9); return finish(c, dt, beta, vf, vr, sp);
  }
  const low = clamp(sp / 6, 0, 1); // 低速时轮胎模型会抖，改用纯几何转向
  let dw = ((A * fF * cd - B * fR) / IZ) * low - c.w * (1.1 + (1 - slide) * 1.7) * (1 - 0.72 * daze); // 刚被撞过：轮胎抓不住，车会真的甩出去一下
  c.w += dw * dt; if (low < 1) c.w += ((vf * Math.tan(delta)) / WB - c.w) * (1 - low) * Math.min(1, dt * 14);
  c.w = clamp(c.w, -3.2 - 2.6 * daze, 3.2 + 2.6 * daze); c.daze = Math.max(0, daze - dt * 1.5);
  const side = (fF * cd + fR) * low - (1 - low) * vr * 9, fwd = fxl - fF * Math.sin(delta) * 0.55 * low;
  c.vx += (fx * fwd + rx * side) * dt; c.vz += (fz * fwd + rz * side) * dt; c.yaw -= c.w * dt;
  if (sp < 0.4 && !gas && !brake) { c.vx *= 1 - 5 * dt; c.vz *= 1 - 5 * dt; }
  // 给画面用的量：前后/左右加速度、滑移
  c.gx += (fwd - c.gx) * Math.min(1, dt * 9); c.gy += (side - c.gy) * Math.min(1, dt * 9);
  c.slipR = Math.max(0, Math.abs(aR) - 0.13) * Math.min(1, sp / 8) + (inp.hand && sp > 3 ? 0.4 : 0) + (c.spin > 0 && gas ? 0.5 : c.kick > 0.5 && gas ? 0.16 : 0); c.slipF = brake && sp > 6 ? 0.22 : Math.max(0, Math.abs(aF) - 0.2);
  finish(c, dt, beta, vf, vr, sp);
}
function finish(c, dt, beta, vf, vr, sp) {
  c.beta = beta; c.vf = vf; c.vr = vr;
  // 变速箱：只影响声音、转速表和换挡顿挫
  const R = [0, 15, 26, 38, 50, 62, 200], g = c.gear, lo = R[g - 1] || 0, hi = R[g] || 80; c.shift = Math.max(0, c.shift - dt);
  if (sp > hi && g < 6) { c.gear++; c.shift = 0.13; } else if (g > 1 && sp < lo - 3) c.gear--;
  const l2 = R[c.gear - 1] || 0, h2 = c.gear === 6 ? 84 : R[c.gear]; c.rpm += (clamp(0.34 + 0.62 * ((sp - l2 * 0.55) / (h2 - l2 * 0.55)), 0.16, 1) - c.rpm) * Math.min(1, dt * 14);
}
// ---- 车身悬架：俯仰、侧倾、上下三个弹簧。加减速、过弯、撞击、落地、压路肩都会推动它 ----
export function ride(c, dt) {
  const b = c.sus, S = c.spec; if (S.bike) return; const v = Math.abs(c.vf), air = c.air > 0, sw = S.sway, k = 118 / Math.sqrt(sw), d = 9.5;
  // 路面起伏按里程算，所以左右轮、快慢都有差别；路肩上大得多
  const a = Math.min(1, v / 45) * (0.5 + (c.rough || 0) * 5), n1 = Math.sin(c.s * 2.1 + c.i) + Math.sin(c.s * 5.3), n2 = Math.sin(c.s * 1.37 + c.i * 2) + Math.sin(c.s * 4.1 + 1);
  const tp = air ? 0.02 : clamp(-c.gx * 0.0026 * sw, -0.05, 0.05), tr = air ? 0 : clamp(c.gy * -0.0029 * sw, -0.1, 0.1), th = air ? 0.05 : 0;
  b.vp += ((tp - b.p) * k - b.vp * d + n1 * a * 0.34) * dt; b.vr += ((tr - b.r) * k - b.vr * d + n2 * a * 0.5) * dt; b.vh += ((th - b.h) * 210 - b.vh * 13 + n1 * a * 0.45) * dt;
  b.p = clamp(b.p + b.vp * dt, -0.16, 0.16); b.r = clamp(b.r + b.vr * dt, -0.2, 0.2); b.h = clamp(b.h + b.vh * dt, -0.085, 0.07);
}
// 撞击推动车身：(x, z) 是车速被改变的量，所以重心晃动的方向和撞击一致
export function jolt(c, x, z) { const b = c.sus, s = Math.sin(c.yaw), k = Math.cos(c.yaw), f = clamp(x * s + z * k, -22, 22), r = clamp(-x * k + z * s, -22, 22); b.vp -= f * 0.1; b.vr -= r * 0.13; b.vh += Math.min(1.1, Math.hypot(f, r) * 0.055); }
export const newState = (spec) => ({ spec, daze: 0, rb: null, sus: { p: 0, vp: 0, r: 0, vr: 0, h: 0, vh: 0 }, dents: [], dentN: 0, x: 0, y: 0, z: 0, yaw: 0, px: 0, py: 0, pz: 0, pyaw: 0, vx: 0, vy: 0, vz: 0, w: 0, wheel: 0, delta: 0, vf: 0, vr: 0, beta: 0, gx: 0, gy: 0, slipR: 0, slipF: 0, air: 0, nitro: 0, burn: 0, flat: 0, loose: 0, slideDir: 0, slideT: 0, slideOff: 0, wasBrake: 0, hold: 0, gear: 1, rpm: 0.2, shift: 0, down: 0, s: 0, d: 0, in: { steer: 0, gas: false, brake: false, nos: false, hand: false } });
