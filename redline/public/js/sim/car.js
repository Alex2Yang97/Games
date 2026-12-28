// 车辆动力学：两轮简化模型 + 饱和轮胎 + 摩擦圆。单位米/秒/弧度，质量归一，所以力就是加速度。
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), PI2 = Math.PI * 2;
export const turnTo = (a) => a - Math.round(a / PI2) * PI2;
// 编号与 shared.js 的 CARS 一致。power/pull：极速与起步；grip 抓地；slide 漂移幅度；mass 质量（跑车为 1）
// hw/hl/H/cz：车身的半宽、半长、高、中心前后偏移（碰撞按这个轮廓算）；r 是给电脑车手和擦身判定用的宽度；tough：一次撞击让车速突变多少 m/s 会翻车；wet 雨天保住的抓地；gain 漂移攒氮气倍率；fall 摩托多重的撞击会摔车
// fd：动力分到前轮的比例（0 后驱，0.5 四驱）；esc：车尾滑开多少弧度后稳定系统才介入；shove：油门对后轮抓地的影响，越大越容易油门甩尾；iz：车头转动的惯性；dirt：路肩和沙地上保住的抓地
// cg（只有摩托）：[重心到前后轮的距离, 重心高]，决定大脚油门会不会抬前轮、重刹会不会翘后轮
// aero：车速带来的下压力有多大（1 是普通跑车）。扁平带大尾翼的车高速更稳、刹得更短；方正的车慢弯不差，快弯就得早收油。换算时让大家在 130 km/h 左右的弯里差不多快，差别只在更慢和更快的地方
// bite：刹车力，越重的车刹得越长
// tq：[低转时少掉的动力, 动力最大的转速位置]；gears：每个挡位拉满时的车速；shift：换挡断开动力的时间
const car = (o) => ({ mass: 1, r: 1, off: 1.15, hw: 0.98, hl: 2.12, H: 1.16, cz: 0.2, wet: 0, gain: 1, flat: 5, tough: 26, sway: 1, fd: 0.15, esc: 0.105, shove: 0.82, iz: 1, dirt: 0, aero: 1, bite: 1, tq: [0.42, 0.85], gears: [15, 26, 38, 50, 62, 82], shift: 0.11, ...o });
export const SPECS = [
  car({ id: 'balance', power: 556, pull: 11.6, grip: 1.005, slide: 1, hl: 2.16, H: 1.22, cz: 0.06 }),
  car({ id: 'speed', aero: 0.9, power: 640, pull: 10.9, grip: 0.988, slide: 1.06, hl: 2.28, H: 1.1, cz: 0.12, esc: 0.14, shove: 1.25, tq: [0.5, 0.92], gears: [18, 30, 42, 54, 67, 88], shift: 0.1 }),
  car({ id: 'grip', aero: 1.35, bite: 1.03, power: 496, pull: 12.2, grip: 1.045, slide: 0.94, hw: 0.96, hl: 2.06, H: 1.28, cz: 0.02, fd: 0.4, esc: 0.085, gears: [14, 23, 32, 42, 53, 65, 82], shift: 0.06 }),
  car({ id: 'muscle', aero: 0.6, bite: 0.95, power: 596, pull: 13, grip: 0.957, slide: 1.18, mass: 1.15, off: 1.3, hw: 0.95, hl: 2.34, H: 1.36, cz: 0.05, sway: 1.35, gain: 1.35, fd: 0, esc: 0.2, shove: 1.5, iz: 1.05, tq: [0.14, 0.62], gears: [19, 33, 48, 64, 84], shift: 0.19 }),
  car({ id: 'rally', aero: 0.85, power: 512, pull: 12.4, grip: 1.01, slide: 1.1, mass: 0.92, r: 0.97, off: 1.05, hw: 0.92, hl: 2.05, H: 1.46, cz: 0.03, sway: 1.3, wet: 1, gain: 1.2, fd: 0.5, esc: 0.15, dirt: 0.75, tq: [0.3, 0.75], gears: [13, 22, 32, 43, 55, 78], shift: 0.07 }),
  car({ id: 'offroad', aero: 0.4, bite: 0.88, power: 596, pull: 11.8, grip: 0.982, slide: 0.95, mass: 1.5, r: 1.02, off: 1.15, hw: 1.05, hl: 2.2, H: 1.9, cz: 0, sway: 2, tough: 33, flat: 1.8, fd: 0.5, iz: 1.1, dirt: 1, tq: [0.16, 0.6], gears: [16, 28, 42, 59, 82], shift: 0.17 }),
  car({ id: 'sport', aero: 0.7, bike: true, power: 556, pull: 12.9, grip: 0.985, slide: 0.35, mass: 0.35, r: 0.42, off: 0.62, hw: 0.38, hl: 1.05, H: 1.35, cz: 0, cg: [0.7, 0.62], fall: 13, fd: 0, shove: 0.6, tq: [0.62, 0.95], gears: [22, 34, 45, 56, 66, 82], shift: 0.06 }),
  car({ id: 'cruiser', aero: 0.6, bite: 0.95, bike: true, power: 536, pull: 12.4, grip: 0.99, slide: 0.4, mass: 0.5, r: 0.48, off: 0.72, hw: 0.42, hl: 1.14, H: 1.35, cz: 0, cg: [0.85, 0.5], fall: 18, fd: 0, shove: 0.6, tq: [0.12, 0.55], gears: [20, 32, 46, 61, 82], shift: 0.18 }),
  car({ id: 'hyper', aero: 1.25, bite: 1.03, power: 602, pull: 11.7, grip: 0.995, slide: 0.98, mass: 0.88, off: 1.35, hw: 0.99, hl: 2.27, H: 1.16, cz: 0, tough: 20, flat: 6, gain: 0.75, fd: 0.3, iz: 0.95, tq: [0.6, 0.96], gears: [16, 26, 36, 47, 58, 70, 86], shift: 0.05 }),
];
// 轮胎能给的侧向力（未乘抓地系数）：机械抓地 + 随车速平方增加、封顶的下压力。load 是坡底、坡顶的压重倍率
const GRIP = 13.2, wing = (v) => Math.min(9, v * v * 0.0032), W36 = wing(36);
export const force = (S, v, load = 1) => ((GRIP + W36) / (GRIP + W36 * S.aero)) * (GRIP * (1 + (load - 1) * 0.7) + wing(v) * S.aero);
// 和普通跑车比，这辆车在这个车速下多出或少掉几成抓地。电脑车手靠它决定弯前收多少
export const hold = (S, v) => force(S, v) / (GRIP + wing(v));
const TC = 0.75, A = 1.35, B = 1.3, WB = A + B, IZ = 1.9, G = 9.8, DRAG = 0.00152, LIN = 0.012;
// 这个转速下发动机能给出几成动力：低转爬升，过了峰值略降
const engine = (S, sp, g) => { const x = clamp(sp / S.gears[g - 1], 0.3, 1.1), [a, p] = S.tq, u = x < p ? (p - x) / (p - 0.3) : 0; return (1.0 - a * u * u - (x > p ? (x - p) * 0.35 : 0)) * S.norm; };
// 动力曲线按常用车速的平均值归一：形状只影响手感，不改变这款车的快慢
for (const S of SPECS) { S.norm = 1; let q = 0, n = 0; for (let v = 14; v < 68; v += 0.5) { const g = S.gears.findIndex((t) => v <= t * 0.985) + 1 || S.gears.length; q += engine(S, v, g); n++; } S.norm = n / q; }
export const TOP = 71; // 不用氮气时大约的极速 (m/s)，表上约 255 km/h

const KF = 9.5, KB = 15; // 前后轮的侧偏刚度：后轮更宽更硬，车尾跟得紧，高速才稳
const tire = (a, k) => Math.sin(1.32 * Math.atan(k * a)); // 前轮约 14°、后轮约 9° 达到峰值，之后缓慢下降

const slipFor = (u, k) => Math.tan(Math.asin(Math.min(0.985, u)) / 1.32) / k; // 反过来：要用掉几成抓地，轮胎得斜多少

// 在一个物理步里推进一辆车。env: { mu 路面附着, power 动力倍率, load 路面起伏带来的压重倍率（坡底 > 1，坡顶 < 1） }
export function drive(c, dt, env) {
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), rx = -fz, rz = fx, vf = c.vx * fx + c.vz * fz, vr = c.vx * rx + c.vz * rz, sp = Math.abs(vf), S = c.spec, inp = c.in;
  const mu = (env.mu + (1 - env.mu) * S.wet) * S.grip * (c.flat > 0 ? 0.62 : 1), daze = c.daze, lat = mu * force(S, sp, env.load ?? 1) * (1 - 0.42 * daze); // 速度越高下压力越大
  // 方向：打满时刚好用到前轮极限，所以手机打多少都不会“突然失控”
  const want = clamp(inp.steer, -1, 1);
  c.wheel += clamp(clamp(want + c.aid + (env.bent || 0) * Math.min(1, sp / 20), -1, 1) - c.wheel, -dt * 7, dt * 7);
  const beta = sp > 4 ? Math.atan2(vr, sp) : 0; // 车身侧滑角：正值表示车往右滑
  const slide = clamp((Math.abs(beta) - 0.09) * 6, 0, 1);
  const pull = Math.min(0.97, Math.abs(c.wheel)), yv = 1 / Math.max(9, sp), need = clamp(Math.atan((WB * lat * pull) / Math.max(30, sp * sp)) + slipFor(pull * (1 + (IZ * 2.8 * yv) / B), KF) - slipFor(pull * (1 - (IZ * 2.8 * yv) / A), KB), 0, 0.5) * Math.sign(c.wheel); // 打一半方向 = 用一半抓地，什么车速都一样：弯道半径需要的转角，加上前后轮侧滑角之差（后轮也在滑，不能只算前轮）
  const delta = clamp(need + c.wheel * slide * 0.2 + beta * slide * 0.72 * (1 - Math.min(1, c.tail * 1.5)), -0.72, 0.72); c.delta = delta;
  // 离地：轮子推不动车，也拐不动弯；油门没了阻力，转速会冲上去
  if (c.air > 0) { const g = inp.gas || inp.nos; c.yaw -= c.w * dt; c.gx *= 1 - 7 * dt; c.gy *= 1 - 7 * dt; c.slipR = c.slipF = 0; c.wsR += ((g ? 9 : 0) - c.wsR) * Math.min(1, dt * 5); c.rpm += ((g ? 1 : 0.3) - c.rpm) * Math.min(1, dt * 5); c.brk *= 1 - 10 * dt; return; }

  // 纵向：恒功率 + 起步牵引力上限
  let fxl = 0, burn = 0; const rev = vf < -0.5;
  if (c.nitro > 0 && inp.nos && c.hold <= 0 && vf > 5) { burn = 1; c.nitro = Math.max(0, c.nitro - dt / 3.6); }
  c.burn += (burn - c.burn) * Math.min(1, dt * 9);
  const gas = inp.gas || inp.nos ? 1 : 0, brake = inp.brake ? 1 : 0, shift = c.shift > 0 ? 0.25 : 1;
  // 油门能推多少，也要看轮胎抓不抓得住：湿路、水洼、路肩和坡顶上推力变小，用不掉的动力让后轮空转；四驱四个轮子一起使劲，滑的地方少吃亏。车很慢时不限制，撞停在路肩上也能马上开走
  const hook = 1 - Math.max(0, 1 - (env.mu + (1 - env.mu) * S.wet) * c.sus.surf * clamp(0.3 + 0.7 * (env.load ?? 1), 0.4, 1)) * clamp((sp - 3) / 11, 0, 1), tract = S.pull * (hook + (1 - hook) * S.fd * 0.7), motor = Math.min(S.pull, (S.power * engine(S, sp, c.gear) * env.power) / Math.max(sp, 1)); c.lost += ((gas && c.hold <= 0 ? Math.max(0, motor - tract) / S.pull : 0) - c.lost) * Math.min(1, dt * 14);
  if (gas && c.hold <= 0) fxl += Math.min(motor, tract) * shift * (c.flat > 0 ? 0.6 : 1) * (c.spin > 0 ? 0.72 : 1) + (c.kick > 0 ? 4.5 : 0) + c.burn * 8.5;
  else if (sp > 1) fxl -= (0.9 + 1.2 * Math.min(1, sp / S.gears[c.gear - 1])) * Math.sign(vf); // 收油时靠发动机拖慢，转速越高拖得越狠
  // 刹车：能用多少由轮胎抓地定（车速高、下压力大时刹得更狠），踩下后约 0.1 秒刹满；正在转弯时防抱死会让出一部分给转向
  c.brk += ((brake && vf > 1.2 ? 1 : 0) - c.brk) * Math.min(1, dt * (brake ? 16 : 30)); const stop = c.brk * lat * c.sus.surf * 0.92 * S.bite * Math.sqrt(1 - 0.5 * Math.min(1, Math.abs(c.gy) / lat) ** 2);
  if (brake) { if (vf > 1.2) fxl -= stop; else if (!gas) fxl -= vf > -9 ? 6 : 0; }
  if (inp.hand && sp > 1) fxl -= 5.5 * Math.sign(vf);
  fxl -= vf * sp * DRAG + vf * LIN; if (c.hold > 0) fxl -= clamp(vf * 4, -14, 14);
  // 漂移：手刹，或踩着油门点一下刹车，会让车尾松开一小会儿；松开油门再刹车是正常的带刹车入弯
  const kick = inp.hand || (brake && gas) ? 1 : 0;
  if (brake && gas && !S.bike && !c.wasBrake && Math.abs(want) > 0.3 && sp > 17) c.loose = 0.34; c.wasBrake = brake; c.loose = Math.max(0, c.loose - dt);
  const trail = brake && !gas && !inp.hand ? 0.94 : 1; // 循迹刹车：车尾略松，帮着车头转进弯心
  // tail：车尾被别的车从侧面顶开，后轮短暂抓不住地，车尾甩出去；反打方向或等它自己恢复
  c.tail = Math.max(0, c.tail - dt * 1.1);
  const rear = (1 - 0.62 * Math.min(1, c.tail * 1.6)) * (inp.hand ? 0.5 : c.loose > 0 ? 0.6 : trail) * (kick && !inp.hand ? 0.82 : 1) * (1 - slide * (gas ? 0.13 : 0) * S.slide);
  // 低速特技：后轮已经完全打滑，两轮简化模型在这种车速下算不准，所以直接按“车绕着哪一点转”来算，力仍然受轮胎抓地限制
  // 1 烧胎：油门加刹车，前轮咬住、后轮空转冒烟，打方向就绕着前轮画圈；油门加手刹画得大一点。2 手刹掉头：后轮抱死，车尾甩过去。3 倒车甩头：倒着跑时拉手刹打方向，车顺着原来的方向滑，车头转到前面来
  const V = Math.hypot(c.vx, c.vz), hard = Math.abs(want), was = c.whirl; let m = 0;
  if (c.hold <= 0 && c.daze < 0.1 && c.tail < 0.05 && !c.slideDir) {
    if (gas && vf > -2 && (brake && V < (was === 1 ? 9 : 5) || inp.hand && V < 14 && !S.bike)) m = 1;
    else if (S.bike) m = 0;
    else if (was === 3 && V > 2 && vf < V * 0.86) m = 3;
    else if (inp.hand && vf < -4.5 && hard > 0.4) { m = 3; c.whirlDir = -Math.sign(want); }
    else if (inp.hand && hard > 0.3 && V > 2.5 && V <= 14 && vf > -V * 0.9) m = 2;
  }
  c.whirl = m; if (was === 1 && !m && gas) c.spin = Math.max(c.spin, 0.45);
  if (m) {
    const top = lat * c.sus.surf, hit = 1 / Math.max(V, 0.5), ux = c.vx * hit, uz = c.vz * hit; let W, ax, ay;
    if (m === 1) { const tight = brake && !inp.hand || S.bike, h = S.bike ? 0 : want; W = h * (tight ? 2.7 : 1.9) * (1.08 - 0.35 * S.fd) / S.iz; const uf = tight ? 0 : 5.5 * hard, ur = tight ? -A * c.w : -4 * h; ax = (uf - vf) * 5 - c.w * ur; ay = (ur - vr) * 5 + c.w * uf; }
    else { const drag = m === 3 ? 3.4 : top * (0.38 + 0.4 * Math.abs(vr) * hit), bite = m === 3 ? 0 : top * 0.22 * want; W = m === 3 ? c.whirlDir * 3.1 : want * 2.5 * Math.min(1, V / 4); const wx = -ux * drag - uz * bite, wz = -uz * drag + ux * bite; ax = wx * fx + wz * fz; ay = wx * rx + wz * rz; }
    const q = Math.min(1, top / Math.max(0.1, Math.hypot(ax, ay))); ax *= q; ay *= q; c.vx += (fx * ax + rx * ay) * dt; c.vz += (fz * ax + rz * ay) * dt; c.w += clamp((W - c.w) * 7, -15, 15) * dt; c.yaw -= c.w * dt;
    c.delta = want * 0.5; c.slipR = m === 1 ? 0.95 : 0.75; c.slipF = m === 3 ? 0.4 : 0; c.gx += (ax - c.gx) * Math.min(1, dt * 9); c.gy += (ay - c.gy) * Math.min(1, dt * 9); return finish(c, dt, V > 4 ? Math.atan2(vr, Math.abs(vf)) : 0, vf, vr, sp);
  }
  // 轮胎侧向力
  const v0 = Math.max(sp, 3.5), aF = Math.atan2(vr + A * c.w, v0) - delta * (rev ? -1 : 1), aR = Math.atan2(vr - B * c.w, v0);
  const load = clamp(fxl * 0.004, -0.035, 0.05), nF = (B / WB - load), nR = (A / WB + load), use = (f) => Math.sqrt(Math.max(0.35, 1 - Math.min(1, Math.abs(f) / lat) ** 2 * 0.62)), eng = gas ? clamp(fxl, 0, S.pull + 3) : 0; // 摩擦圆：轮胎拿去加速的那部分抓地不能再拿来拐弯，所以后驱大脚油门会甩尾，四驱往外推
  // 牵引力控制：手机油门只有全开全关，所以方向打得不多时由它收住后轮；方向打满并按住一会儿，才放手让后驱车甩尾
  c.push += ((Math.abs(c.wheel) > 0.85 || inp.hand || c.loose > 0 ? 1 : 0) - c.push) * Math.min(1, dt * (Math.abs(c.wheel) > 0.85 ? 2.2 : 9)); const shove = S.shove > TC ? TC + (S.shove - TC) * c.push : S.shove;
  const cirF = gas ? use(eng * S.fd * 0.8) : 1 - 0.06 * c.brk, cirR = gas ? use(eng * (1 - S.fd) * shove) : 1 - 0.09 * c.brk;
  const fF = -lat * nF * c.sus.gF * tire(aF, KF) * cirF, fR = -lat * nR * c.sus.gR * tire(aR, KB) * rear * cirR, cd = Math.cos(delta);
  // 横着走的轮胎一直在刮地：滑得越开掉速越多，后轮打滑时三成动力变成了胎烟，所以长漂会慢慢掉速，要靠氮气顶住
  // 漂移状态：侧滑角由方向盘控制——往弯里打滑得更开，回正或反打就收住
  if (!c.slideDir && sp > 14 && Math.abs(want) > 0.3 && !rev && (inp.hand || c.loose > 0)) { c.slideDir = Math.sign(want); c.slideT = 0; c.slideOff = 0; }
  // 换向：漂移中把方向一口气打到反方向最底并按住，车尾借着回摆的劲甩到另一边，接着往那边漂。方向从一边打到另一边要三四成秒，所以记住“刚才还在往哪边漂”（swing，正负是方向，大小是还剩多久）；只是反打收车、随即回正不会误触
  if (c.slideDir && c.slideT > 0.3 && Math.abs(beta) > 0.2) c.swing = 0.95 * c.slideDir; else c.swing -= clamp(c.swing, -dt, dt);
  c.flick = !S.bike && gas && !brake && sp > 17 && c.daze < 0.05 && Math.abs(want) > 0.75 && want * c.swing < 0 ? c.flick + dt : 0;
  if (c.flick > 0.16 && beta * Math.sign(want) < 0.12) { c.slideDir = Math.sign(want); c.slideT = c.slideOff = c.flick = c.swing = 0; c.linked = 1; }
  if (c.slideDir) {
    const dir = c.slideDir, into = want * dir, tgt = -dir * (0.16 + 0.42 * Math.max(0, into) * S.slide + (inp.hand ? 0.12 : 0)), v = Math.hypot(c.vx, c.vz) || 1, ux = c.vx / v, uz = c.vz / v; c.slideT += dt; c.slideOff = into < -0.3 ? c.slideOff + dt * 2.4 : into < 0.12 ? c.slideOff + dt : Math.max(0, c.slideOff - dt * 2);
    const turn = dir * lat * c.sus.surf * 0.97 * clamp(0.3 + 0.7 * into, -0.35, 1), jet = c.burn * 8.5, slow = -lat * c.sus.surf * Math.sin(Math.abs(beta)) * (0.96 - 0.12 * S.fd) + Math.min((fxl - jet) * (gas ? 0.68 : 1), lat * 0.5) + jet - (gas ? 0 : 2);
    c.vx += (ux * slow - uz * turn) * dt; c.vz += (uz * slow + ux * turn) * dt; const wd = turn / Math.max(v, 8) - 5.2 * (tgt - beta); c.w += (clamp(wd, -2.6, 2.6) - c.w) * Math.min(1, dt * 9); c.yaw -= c.w * dt;
    c.delta = clamp(beta * 0.9 + want * 0.12, -0.6, 0.6); if (c.slideOff > 0.3 || sp < 11 || rev || c.hold > 0) c.slideDir = 0;
    c.slipR = Math.abs(beta) * 1.6; c.slipF = 0; c.gx += (slow - c.gx) * Math.min(1, dt * 9); c.gy += (turn - c.gy) * Math.min(1, dt * 9); return finish(c, dt, beta, vf, vr, sp);
  }
  const low = clamp(sp / 6, 0, 1); // 低速时轮胎模型会抖，改用纯几何转向
  let dw = ((A * fF * cd - B * fR) / (IZ * S.iz)) * low - c.w * (1.1 + (1 - slide) * 1.7) * (1 - 0.72 * Math.max(daze, Math.min(1, c.tail * 1.4))); // 刚被撞过：轮胎抓不住，车会真的甩出去一下
  if (stop) dw -= c.sus.split * stop * 0.21 * low; // 左右轮抓地不一样时踩刹车，车头会被拉向抓得住的那边（防抱死帮忙抵掉一半）
  // 车身稳定系统：没有故意甩尾时，车头转得比轮胎能拐的弯还快，就刹住外侧车轮把它拉回来。边刹边转不会打转，手刹和点刹漂移不受影响
  if (!inp.hand && c.loose <= 0 && daze < 0.05 && c.tail < 0.05 && sp > 5) { const lim = (lat * 1.04) / sp, over = Math.abs(c.w) - lim; const hold = gas ? S.esc : Math.min(S.esc, 0.11); if (over > 0 && Math.abs(beta) > hold) dw -= Math.sign(c.w) * over * Math.min(1, (Math.abs(beta) - hold) * 9) * 13; if (Math.abs(beta) > hold + 0.08 && beta * c.w < 0) dw += (Math.abs(beta) - hold - 0.08) * Math.sign(beta) * (S.bike ? 26 : 20); }
  c.w += dw * dt; if (low < 1) c.w += clamp(((vf * Math.tan(delta)) / WB - c.w) * (1 - low) * 14, -12, 12) * dt;
  c.w = clamp(c.w, -3.2 - 2.6 * daze, 3.2 + 2.6 * daze); c.daze = Math.max(0, daze - dt * 1.5);
  const side = (fF * cd + fR) * low - (1 - low) * clamp(vr * 9, -lat, lat), fwd = fxl - fF * Math.sin(delta) * 0.55 * low;
  c.vx += (fx * fwd + rx * side) * dt; c.vz += (fz * fwd + rz * side) * dt; c.yaw -= c.w * dt;
  if (sp < 0.4 && !gas && !brake) { c.vx *= 1 - 5 * dt; c.vz *= 1 - 5 * dt; }
  // 给画面用的量：前后/左右加速度、滑移
  c.gx += (fwd - c.gx) * Math.min(1, dt * 9); c.gy += (side - c.gy) * Math.min(1, dt * 9);
  c.slipR = Math.max(0, Math.abs(aR) - 0.13) * Math.min(1, sp / 8) + (inp.hand && sp > 3 ? 0.4 : 0) + (c.spin > 0 && gas ? 0.5 : c.kick > 0.5 && gas ? 0.16 : 0) + (gas && !S.bike ? clamp((Math.abs(aR) - 0.08) * 12, 0, 1) * (1 - cirR) * 0.9 : 0) + Math.max(0, c.lost - 0.06) * 1.2; c.slipF = brake && sp > 6 ? 0.22 : Math.max(0, Math.abs(aF) - 0.2);
  finish(c, dt, beta, vf, vr, sp);
}
function finish(c, dt, beta, vf, vr, sp) {
  // 车轮转速和车速的差（m/s）：起步打滑时后轮空转，漂移时后轮更快，手刹抱死，重刹时前轮接近抱死
  const S = c.spec, I = c.in, gas = (I.gas || I.nos) && c.hold <= 0, launch = gas && !c.spec.bike ? (c.spin > 0 ? 16 : Math.max(0, 1 - sp / 16) * (c.spec.pull - 9) * 1.5) : 0, wr = c.whirl === 1 ? 17 : I.hand && sp > 2 ? -vf : gas ? launch + Math.min(14, Math.abs(beta) * 26) + (c.sus.wat[2] + c.sus.wat[3]) * Math.min(1, sp / 30) * 3.5 + c.lost * 24 : 0, wf = I.brake && !gas && sp > 3 ? -vf * 0.16 : launch * S.fd * 1.4 + c.lost * 30 * S.fd;
  c.wsR += (wr - c.wsR) * Math.min(1, dt * 12); c.wsF += (wf - c.wsF) * Math.min(1, dt * 14);
  c.beta = beta; c.vf = vf; c.vr = vr;
  // 变速箱：只影响声音、转速表和换挡顿挫
  const R = S.gears, g = c.gear, hi = R[g - 1], lo = R[g - 2] || 0; c.shift = Math.max(0, c.shift - dt);
  if (sp > hi * 0.985 && g < R.length) { c.gear++; c.shift = S.shift; } else if (g > 1 && sp < lo * 0.985 - 3) { c.gear--; if (!gas) c.rpm = Math.min(1, c.rpm + 0.06); } // 降挡补一脚油
  const x = (sp + (gas ? clamp(c.wsR, 0, 12) * 0.6 : 0)) / R[c.gear - 1]; c.rpm += (clamp(1.12 * x - 0.13, c.whirl === 1 ? 0.86 : gas && c.gear === 1 ? 0.4 : 0.14, 1) - c.rpm) * Math.min(1, dt * (c.shift > 0 ? 22 : 14)); // 后轮空转时转速会先冲上去
}
// ---- 四轮独立悬架：每个轮子一套弹簧、阻尼、限位块，左右轮之间有防倾杆。车身的俯仰 p、侧倾 r、上下 h 由四个轮子的力算出来 ----
// 轮序：0 左前 1 右前 2 左后 3 右后。N 是各轮载荷（静止时为 1），g 是各轮下路面的起伏，gF / gR 是前后轴此刻的抓地系数
const WX = [0.8, -0.8, 0.8, -0.8], WZ = [A, A, -B, -B], KP = 1.5, KR = 0.42; // KP、KR：俯仰与侧倾的惯量（单位质量）
export const suspension = () => ({ tip: 0, vt: 0, lift: 0, vl: 0, wob: 0, vw: 0, p: 0, vp: 0, r: 0, vr: 0, h: 0, vh: 0, g: [0, 0, 0, 0], N: [1, 1, 1, 1], off: [0, 0, 0, 0], wat: [0, 0, 0, 0], gF: 1, gR: 1, surf: 1, split: 0, pull: 0, drag: 0, soak: 0, dip: 0 });
export function rest(b) { b.tip = b.vt = b.lift = b.vl = b.wob = b.vw = b.p = b.vp = b.r = b.vr = b.h = b.vh = b.dip = b.split = b.pull = b.drag = b.soak = 0; b.gF = b.gR = b.surf = 1; b.wat.fill(0); b.g.fill(0); b.N.fill(1); b.off.fill(0); }
// road：{ half 路面半宽, joint 桥面伸缩缝, load 压重倍率, water 积水表, cs / sn 车头相对路的方向 }
// 每个轮子单独看自己压在什么上面：沥青、路肩还是水。wat 是水深；surf 是四个轮子平均还剩几成抓地，split 是左右之差，pull 是单侧阻力拽动车头的角加速度，drag 是水的阻力
// 水膜在 45 km/h 以上才开始把轮胎托起来，越快越滑（水漂）；雨天胎（wet）好一些
const float = (v) => clamp((v - 12.5) / 27, 0, 1);
export function ride(c, dt, road) {
  const b = c.sus, S = c.spec, v = Math.abs(c.vf), fl = float(v), slick = fl * (0.62 - 0.27 * S.wet), push = Math.min(1.9, v * v * 0.00042), cs = road?.cs ?? 1, sn = road?.sn ?? 0;
  if (S.bike) return ride2(c, dt, road, fl, slick, push, cs, sn, v);
  let N0 = 0, MU = 0, ML = 0, MR = 0, FR = 0, NF = 0, RR = 0, NR = 0; b.pull = b.drag = b.soak = 0; const air = c.air > 0, W2 = 210 / S.sway, C2 = 2 * 0.36 * Math.sqrt(W2), k = W2 / 4, d = C2 / 4, arb = 26 / S.sway, amp = Math.min(1, v / 30);
  let F = 0, tp = 0, tr = 0; const side = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) {
    const s = c.s + WZ[i] * cs + WX[i] * sn, e = c.d + WZ[i] * sn - WX[i] * cs, wat = air || !road?.water ? 0 : road.water.at(s, e); b.wat[i] = wat; // 右边是 +d，左轮在 -d 一侧
    b.off[i] += ((!air && road && Math.abs(e) > road.half + 0.15 ? 1 : 0) - b.off[i]) * Math.min(1, dt * 25);
    let g = air ? 0 : (Math.sin(s * 1.1 + i * 2.1) * 0.0030 + Math.sin(s * 2.9 + (i & 1) * 1.7) * 0.0022 + b.off[i] * (Math.sin(s * 2.3 + (i & 1)) * 0.012 + Math.sin(s * 3.7) * 0.006)) * amp; if (!air && road?.joint) { const q = s % 14; if (q > 0 && q < 0.8) g += Math.sin(q * 3.927) * 0.014; }
    const gv = clamp((g - b.g[i]) / dt, -1.6, 1.6); b.g[i] = g;
    const y = b.h + WX[i] * b.r - WZ[i] * b.p, yv = b.vh + WX[i] * b.vr - WZ[i] * b.vp, x = g - y, u = gv - yv; // x > 0 压缩
    let f = k * x + d * u * (u > 0 ? 0.8 : 1.25); if (x > 0.065) f += (x - 0.065) * 1500; side[i] = x; // 压到底会顶上限位块
    if (air) f = k * (0.05 - y) - d * yv; b.N[i] = air ? 0 : Math.max(0, 1 + f / (G / 4));
    { const n = b.N[i] + 0.02, o = c.cop ? 0 : b.off[i], m = (1 - 0.14 * o * (1 - S.dirt)) * (1 - wat * slick), dr = wat * push, L = WX[i] > 0 ? 1 : -1; if (i < 2) { FR += m * n; NF += n; } else { RR += m * n; NR += n; } if (L > 0) ML += m * n; else MR += m * n; b.drag += dr; b.soak += (wat * fl) / 4; b.pull += L * (o * 0.16 + dr * 0.6); }
    if (!air && f < -G / 4) f = -G / 4;
    F += f; tr += f * WX[i]; tp -= f * WZ[i];
  }
  const aF = (side[0] - side[1]) * arb, aR = (side[2] - side[3]) * arb; tr += (aF + aR) * 0.8;
  const hc = 0.46 * (0.7 + 0.3 * S.sway); tr -= (air ? 0 : c.gy) * hc; tp -= (air ? 0 : c.gx) * hc * 0.8; // 惯性力作用在重心上，重心比轮子高
  if (!air && road?.load) F -= (road.load - 1) * G; // 坡底把车身压下去，坡顶让它浮起来
  b.vh += F * dt; b.vp += (tp / KP) * dt; b.vr += (tr / KR) * dt;
  b.h = clamp(b.h + b.vh * dt, -0.1, 0.09); b.p = clamp(b.p + b.vp * dt, -0.15, 0.15); b.r = clamp(b.r + b.vr * dt, -0.2, 0.2);
  // 载荷越不均匀，一根轴的总抓地越小；颠起来的轮子抓不住
  const grip = (l, r) => (l * (1 - 0.07 * (l - 1)) + r * (1 - 0.07 * (r - 1))) / 2, q = Math.min(1, dt * 18), tot = Math.max(0.3, (b.N[0] + b.N[1] + b.N[2] + b.N[3]) / 4), nf = (b.N[0] + b.N[1]) / 2, nr = (b.N[2] + b.N[3]) / 2;
  const mF = FR / NF, mR = RR / NR; b.surf = (FR + RR) / (NF + NR); b.split = (ML - MR) / (ML + MR) - (b.N[0] + b.N[2] - b.N[1] - b.N[3]) / (NF + NR);
  b.gF += (clamp(grip(b.N[0], b.N[1]) / Math.max(0.3, nf) * (0.75 + 0.25 * tot), 0.8, 1.04) * mF - b.gF) * q; b.gR += (clamp(grip(b.N[2], b.N[3]) / Math.max(0.3, nr) * (0.75 + 0.25 * tot), 0.8, 1.04) * mR - b.gR) * q;
}
// 摩托的底盘：前叉和后减震各一套弹簧阻尼，加上整车绕着地的那个轮子抬起来的角度 lift（正：前轮离地；负：后轮离地）
// 过坡顶时车变轻，更容易抬头；加减速时重心在前后轮之间搬，力矩超过轮子上的载荷，轮子就离地；车手松油门、收前刹把它按住。离地的轮子没有抓地
function ride2(c, dt, road, fl, slick, push, cs, sn, v) {
  const b = c.sus, [a, hc] = c.spec.cg, air = c.air > 0, off = c.rough || 0, amp = Math.min(1, v / 30), k = 95, d = 4.9, cap = (G * (road?.load || 1) + Math.min(5, v * v * 0.0018)) * a, M = air ? 0 : c.gx * hc * (1 - 0.35 * Math.abs(c.wheel)); // 压着弯时油门和刹车都给得轻
  let F = 0, tp = clamp(-M, -G * a * 0.92, G * a * 0.92); const w = [0, 0], n = [0, 0];
  for (let i = 0; i < 2; i++) {
    const z = i ? -a : a, s = c.s + z * cs; w[i] = air || !road?.water ? 0 : road.water.at(s, c.d + z * sn);
    let g = air ? 0 : (Math.sin(s * 1.1) * 0.0034 + Math.sin(s * 2.9) * 0.0026 + off * (Math.sin(s * 2.3) * 0.011 + Math.sin(s * 3.7) * 0.007)) * amp; if (!air && road?.joint) { const q = s % 14; if (q > 0 && q < 0.8) g += Math.sin(q * 3.927) * 0.014; }
    const gv = clamp((g - b.g[i * 2]) / dt, -1.6, 1.6), y = b.h - z * b.p, yv = b.vh - z * b.vp, x = g - y, u = gv - yv; b.g[i * 2] = b.g[i * 2 + 1] = g;
    let f = air ? k * (0.05 - y) - d * yv : k * x + d * u * (u > 0 ? 0.8 : 1.25); if (x > 0.07) f += (x - 0.07) * 1500; if (!air && f < -G / 2) f = -G / 2;
    n[i] = air ? 0 : Math.max(0, 1 + f / (G / 2)); F += f; tp -= f * z;
  }
  if (!air && road?.load) F -= (road.load - 1) * G;
  b.vh += F * dt; b.vp += (tp / 0.35) * dt; b.h = clamp(b.h + b.vh * dt, -0.09, 0.08); b.p = clamp(b.p + b.vp * dt, -0.12, 0.12); b.r = b.vr = 0;
  // 轮子离地
  const L0 = b.lift, up = L0 > 0 || (L0 === 0 && M > 0) ? 1 : -1, ease = up > 0 ? 0.17 + 0.09 * c.burn : 0.05; let al = air ? -L0 * 6 - b.vl * 3 : up * (up * M - cap) / 1.1; const over = Math.abs(L0) - ease; if (over > 0) al -= up * over * (up > 0 ? 75 : 130); al -= b.vl * (Math.abs(L0) > 0 ? 4.5 : 0);
  b.vl += al * dt; b.lift += b.vl * dt;
  if (L0 === 0 ? b.lift * up < 0 : b.lift * L0 < 0) { if (L0 > 0.03) { b.vp += Math.min(0.9, -b.vl * 0.55); b.vw += Math.sign(c.wheel || 1) * Math.min(5, -b.vl * 3.2) * (0.4 + Math.abs(c.wheel)); } else if (L0 < -0.02) b.vh -= Math.min(0.5, b.vl * 0.3); b.lift = b.vl = 0; } b.lift = clamp(b.lift, -0.16, 0.42);
  // 前轮重新落地时车把会甩几下，方向打着的时候甩得更厉害；路肩的颠簸也会让它抖
  b.vw += (-1500 * b.wob - 9 * b.vw + off * amp * Math.sin(c.s * 5.3) * 26) * dt; b.wob = clamp(b.wob + b.vw * dt, -0.14, 0.14);
  const fu = clamp(b.lift / 0.08, 0, 1), ru = clamp(-b.lift / 0.06, 0, 1); b.N[0] = b.N[1] = n[0] * (1 - fu); b.N[2] = b.N[3] = n[1] * (1 - ru);
  const q = Math.min(1, dt * 18), W = (w[0] + w[1]) / 2; b.wat[0] = b.wat[1] = w[0]; b.wat[2] = b.wat[3] = w[1]; b.soak = W * fl; b.surf = 1 - W * slick * 0.6; b.drag = W * push * 1.6;
  b.gF += ((1 - w[0] * slick * 0.6) * (1 - 0.5 * fu) - b.gF) * q; b.gR += ((1 - w[1] * slick * 0.6) * (1 - 0.22 * ru) - b.gR) * q;
}
// 撞击推动车身：(x, z) 是车速被改变的量，所以重心晃动的方向和撞击一致
export function jolt(c, x, z) { const b = c.sus, s = Math.sin(c.yaw), k = Math.cos(c.yaw), f = clamp(x * s + z * k, -22, 22), r = clamp(-x * k + z * s, -22, 22); b.vp -= f * 0.1; b.vr -= r * 0.13; b.vh += Math.min(1.1, Math.hypot(f, r) * 0.055); }
export const newState = (spec) => ({ spec, brk: 0, lost: 0, daze: 0, tail: 0, push: 0, aid: 0, rb: null, sus: suspension(), wsF: 0, wsR: 0, dents: [], dentN: 0, blows: null, blowN: 0, x: 0, y: 0, z: 0, yaw: 0, px: 0, py: 0, pz: 0, pyaw: 0, vx: 0, vy: 0, vz: 0, w: 0, wheel: 0, delta: 0, vf: 0, vr: 0, beta: 0, gx: 0, gy: 0, slipR: 0, slipF: 0, air: 0, nitro: 0, burn: 0, flat: 0, loose: 0, flick: 0, swing: 0, linked: 0, link: 0, slideDir: 0, whirl: 0, whirlDir: 0, slideT: 0, slideOff: 0, wasBrake: 0, fly: 0, hold: 0, gear: 1, rpm: 0.2, shift: 0, down: 0, s: 0, d: 0, in: { steer: 0, gas: false, brake: false, nos: false, hand: false, aid: false } });
