// 车辆物理：四轮独立悬挂 + 轮胎侧滑曲线 + 带冲量的碰撞。远处的车只做运动学，靠近或被撞才切到完整物理。
import { seaAt } from './waves.js';
import { CARS } from './cars.js';
import { SURF } from './ground.js';
import { clamp, lerp, angDiff, rng } from './rng.js';

const RND = rng(72); // 用固定种子，测试才能重现

const GRIP = [1, 0.95, 0.68, 0.6, 0.1, 1, 0.72], DRAG = [0, 0, 0.5, 1.3, 6, 0, 0.35];
let nid = 1;
export class Vehicle {
  constructor(type, x, y, z, yaw, color) {
    const c = this.c = CARS[type]; this.type = type; this.id = nid++; this.color = color || c.cols[0]; this.x = x; this.z = z; this.yaw = yaw; this.pitch = 0; this.roll = 0; this.vx = this.vy = this.vz = 0; this.wy = this.wp = this.wr = 0; this.y = y;
    this.steer = 0; this.in = { gas: 0, brake: 0, steer: 0, hand: 0 }; this.hp = 100; this.dents = [0, 0, 0, 0]; this.dm = new Float32Array(32); this.ty = [0, 0, 0, 0]; this.glass = 0; /* 撞痕：最多八处，每处记位置和深度；轮胎：1 爆胎 2 掉了 */ this.spin = [0, 0]; this.comp = [0, 0, 0, 0]; this.slip = 0; this.air = 0; this.head = 0; this.siren = 0; this.driver = null; this.rails = false; this.sleep = true; this.surf = 0; this.rpm = 0.2; this.gear = 1; this.fire = 0; this.r = Math.hypot(c.L, c.W) / 2; this.hw = c.W / 2; this.hl = c.L / 2; this.hits = []; this.sub = 0; this.born = 0; this.gone = false; this.wet = 0;
    this.I = c.mass * (c.L * c.L + c.W * c.W) / 12;
  }
  get fx() { return Math.sin(this.yaw); } get fz() { return Math.cos(this.yaw); }
  get speed() { return Math.hypot(this.vx, this.vz); }
  // 按脚下地面摆正姿态，用于刚生成的车
  place(g) { const c = this.c, s = this.fx, k = this.fz, y = this.y + 1; if (!c.wb) return this; const h = (lz, lx) => g.height(this.x + s * lz - k * lx, this.z + k * lz + s * lx, y), a = h(c.fz, -c.tr), b = h(c.fz, c.tr), d = h(c.rz, -c.tr), e = h(c.rz, c.tr); this.pitch = clamp(Math.asin(clamp((d + e - a - b) / 2 / c.wb, -0.5, 0.5)), -0.5, 0.5); this.roll = c.bike ? 0.16 : Math.asin(clamp((a + d - b - e) / 4 / c.tr, -0.4, 0.4)); this.y = (a + b + d + e) / 4 + c.sus * 0.708 + Math.sin(this.pitch) * (c.fz + c.rz) / 2; this.comp.fill(c.sus * 0.292); return this; }
  fwd() { return this.vx * Math.sin(this.yaw) + this.vz * Math.cos(this.yaw); }
  wake() { this.sleep = false; this.idle = 0; }
  // 一小步物理（dt ≤ 1/90 秒）
  step(dt, g) {
    const c = this.c, I = this.in, s = Math.sin(this.yaw), co = Math.cos(this.yaw), cp = Math.cos(this.pitch), dead = this.hp <= 0;
    if (this.sleep) { if (I.gas || I.brake || this.speed > 0.05) this.wake(); else return; }
    let vf = this.vx * s + this.vz * co, vl = -this.vx * co + this.vz * s; // vl 向右为正；右 = (-cos, sin)
    const sp = Math.abs(vf), gas = dead ? 0 : I.gas, max = lerp(0.62, 0.075, clamp(sp / 42, 0, 1) ** 0.62), want = I.steer * (max + clamp(Math.abs(vl) / 14, 0, 0.32) * (Math.sign(vl) === Math.sign(I.steer) ? 1 : 0)); this.steer += clamp(want - this.steer, -dt * 4.6, dt * 4.6);
    // 悬挂：每个轮子各自取地面高度
    let pull = 0, down = 0, ny = 0, tp = 0, tr = 0, gr = 0, dr = 0, minY = 1e9; const k = 9.81 * 4.2 / c.sus, dmp = 2 * Math.sqrt(k) * 0.52, sy = Math.sin(this.pitch), sr = Math.sin(this.roll);
    for (let i = 0; i < 4; i++) {
      const lz = i < 2 ? c.fz : c.rz, lx = i % 2 ? c.tr : -c.tr; // lx 向右为正
      const wx = this.x + s * lz * cp - co * lx, wz = this.z + co * lz * cp + s * lx, by = this.y - sy * lz - sr * lx, h = g.height(wx, wz, by + 0.9), sf = g.surf; if (i === 0 || sf > 1) this.surf = sf; const tk = this.ty[i], comp = c.sus - (by - h) - (tk ? tk === 1 ? 0.075 : c.wr * 0.6 : 0); // by：静止时车身底到地面的间隙被吸收后为 0
      if (h < minY) minY = h;
      if (comp > 0) { const cv = (comp - this.comp[i]) / dt, f = Math.max(0, k * comp + dmp * clamp(cv, -6, 6)) / 4; down++; ny += f; tp += -f * lz; tr += -f * lx; gr += GRIP[sf] * (tk ? tk === 1 ? 0.55 : 0.3 : 1); dr += DRAG[sf] + (tk ? tk === 1 ? 0.3 : 0.9 : 0); if (tk) pull += (lx > 0 ? -1 : 1) * tk; this.comp[i] = comp; } else this.comp[i] = 0;
    }
    const wet = 1 - this.wet * 0.22; gr = down ? gr / down * wet : 0; dr = down ? dr / down : 0; this.air = down ? 0 : this.air + dt;
    this.vy += (ny - 9.81 * 1.25) * dt; const Ip = c.bike ? 1.5 : (c.L * c.L) / 9, Ir = (c.W * c.W) / 5; this.wp += tp / Ip * dt; this.wr += tr / Ir * dt;
    const on = down / 4;
    if (down) {
      const tf = c.top, pw = c.acc * clamp(1.12 - (sp / tf) ** 2, 0, 1) * (this.boost ? 1.5 : 1) * (this.hp < 30 ? 0.75 : 1); let af = 0; const rev = I.brake > 0 && vf < 0.6, brk = I.brake > 0 && !rev;
      if (gas > 0) af += vf < -0.6 ? 11 * gas : pw * gas * Math.min(1, gr + 0.15); if (brk) af -= Math.sign(vf) * 12.5 * I.brake * gr; else if (rev && !dead) af -= vf > -11 ? c.acc * 0.75 * I.brake : 0; if (!gas && !I.brake) af -= clamp(vf, -1, 1) * (dead ? 3 : 0.75);
      af -= vf * sp * 0.00042 * c.acc / 7 * (52 / tf) + vf * dr * 0.32; if (I.hand) af -= clamp(vf, -1, 1) * 5.5 * gr; this.braking = brk || I.hand;
      // 前后轴侧向力
      const lat = c.grip * gr * 13.2, b = c.fz, r = -c.rz, wv = this.wy, dir = vf >= 0 ? 1 : -1; const sf = Math.atan2(vl - wv * b, Math.max(2.2, sp)) - this.steer * dir, sb = Math.atan2(vl + wv * r, Math.max(2.2, sp));
      const curve = (a, p) => { const x = Math.abs(a) / p; return Math.sign(a) * (x < 1 ? x * (2 - x) : Math.max(0.72, 1 - (x - 1) * 0.1)); }; const powSlide = gas > 0.7 && sp > 5 && Math.abs(this.steer) > 0.1 ? 0.1 * Math.min(1, c.acc / 10) : 0, rear = I.hand ? 0.4 : 1.06 - powSlide;
      const Ff = -curve(sf, 0.13) * lat, Fb = -curve(sb, 0.12) * lat * rear; const ctl = Math.min(1, sp / 3 + 0.25); let al = (Ff * Math.cos(this.steer) + Fb) * 0.5; if (sp < 1.5) al = -vl * 9 * gr;
      vf += (af * on - Math.abs(Ff * Math.sin(this.steer)) * 0.12 * Math.sign(vf)) * dt; vl += al * on * dt; if (dead && Math.abs(vf) < 0.4) vf = 0;
      const yawA = (-Ff * b + Fb * r) * 0.5 / (c.bike ? 0.95 : c.L * c.L / 11) * ctl; this.wy += yawA * on * dt; this.wy *= Math.exp(-dt * (I.hand ? 0.9 : 2.1) * on); if (sp < 4) this.wy += (-vf * Math.tan(this.steer) / c.wb - this.wy) * Math.min(1, dt * 14) * on;
      if (pull) this.wy += pull * clamp(vf, -18, 18) * 0.011 * on * dt * 6; this.vx = s * vf - co * vl; this.vz = co * vf + s * vl; this.slip = clamp((Math.abs(sb) - 0.13) * 3.4, 0, 1) * Math.min(1, sp / 6) + (I.hand && sp > 4 ? 0.35 : 0) + (gas > 0.9 && sp < 5 && c.acc > 8 ? 0.4 : 0);
      this.wr += (al * 0.115 * on) * dt * 7; this.wp += (-af * 0.05) * dt * 7;
    } else { this.slip = 0; this.wp *= 1 - dt * 0.5; this.wr *= 1 - dt * 0.5; if (I.steer) this.wr += I.steer * dt * 1.3; if (gas || I.brake) this.wp += (I.brake - gas * 0.6) * dt * 0.8; }
    if (minY < 0.2 && this.y < 0) { const d = clamp(-this.y, 0, 2.5); this.vy += d * 9 * dt; this.vx *= 1 - 1.3 * dt * d; this.vz *= 1 - 1.3 * dt * d; this.vy *= 1 - 2 * dt; if (d > 0.7) this.hp = Math.max(0, this.hp - dt * 22); this.sink = (this.sink || 0) + dt; }
    this.wp = clamp(this.wp, -7, 7); this.wr = clamp(this.wr, -7, 7); this.wp *= 1 - dt * 1.6 * on; this.wr *= 1 - dt * 1.6 * on;
    this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt; this.yaw += this.wy * dt; this.pitch += this.wp * dt; this.roll += this.wr * dt; this.pitch = angDiff(0, this.pitch); this.roll = angDiff(0, this.roll);
    if (c.bike) { /* 两个轮子：靠压弯保持平衡，停下来用脚撑 */ const lean = this.driver && !dead ? clamp(-this.wy * vf / 9.81, -0.62, 0.62) * (down ? 1 : 0.4) : 0.17; this.roll += (lean - this.roll) * Math.min(1, dt * 7); this.wr = 0; if (!down) { this.wp += (I.brake - gas) * dt * 1.6; this.wy += -I.steer * dt * 1.2; } else this.pitch = clamp(this.pitch, -0.75, 0.6); }
    this.spin[0] += vf / c.wr * dt; if (!I.hand) this.spin[1] += (vf / c.wr + (gas > 0.9 && sp < 6 && c.acc > 8 ? 26 : 0)) * dt;
    // 翻滚时车身四角、车顶触地
    if (Math.abs(this.roll) > 0.6 || Math.abs(this.pitch) > 0.6 || !down) { const up = Math.cos(this.roll) * Math.cos(this.pitch), ext = Math.abs(Math.sin(this.roll)) * this.hw + (up < 0 ? c.H * -up : 0) + Math.abs(Math.sin(this.pitch)) * this.hl * 0.8, h = g.height(this.x, this.z, this.y + 2) + ext - 0.05; if (this.y < h && ext > 0.35) { const v = -this.vy; if (v > 4) this.damage(v * 1.6, 0, 0); this.y = h; this.vy = Math.max(0, v * 0.22); const f = Math.exp(-dt * 2.6); this.vx *= f; this.vz *= f; this.wy *= f; const t = Math.abs(this.roll) > 1.9 ? Math.PI * Math.sign(this.roll) : Math.abs(this.roll) > 0.95 ? Math.PI / 2 * Math.sign(this.roll) : 0; this.wr += angDiff(this.roll, t) * 9 * dt; this.wr *= 1 - dt * 3; this.wp += -this.pitch * 9 * dt; this.wp *= 1 - dt * 3; } }
    const h0 = g.height(this.x, this.z, this.y + 0.8); if (this.y < h0 - 0.12) { const e = 0.12, vg = clamp((h0 - g.height(this.x - this.vx * e, this.z - this.vz * e, this.y + 2)) / e, -14, 14), hit = vg - this.vy; if (hit > 7) this.damage((hit - 6) * 1.6, 0, 0); this.y = h0 - 0.12; this.vy = Math.max(this.vy, vg); } // 相对坡面的撞击速度，快速下坡不算磕底
    this.flip = Math.abs(this.roll) > 1.1 && this.speed < 2.5 ? (this.flip || 0) + dt : 0;
    const wheel = sp / c.top * 5; this.gear = clamp(Math.ceil(wheel), 1, 5); this.rpm += ((vf < -0.5 ? 0.45 : clamp(0.24 + (wheel - this.gear + 1) * 0.72 + (gas && sp < 4 ? 0.25 : 0), 0.2, 1)) - this.rpm) * Math.min(1, dt * 12);
    if (this.speed < 0.12 && Math.abs(this.wy) < 0.05 && Math.abs(this.vy) < 0.08 && down === 4 && !gas && !I.brake) { this.idle = (this.idle || 0) + dt; this.vx *= 0.9; this.vz *= 0.9; if (this.idle > 0.6 && !this.driver) { this.sleep = true; this.vx = this.vz = this.wy = this.vy = 0; } } else this.idle = 0;
  }
  statics(g) { // 与建筑、护栏外墙、灯柱、树碰撞
    const c = this.c, up = this.y + 0.25, top = this.y + c.H; let hard = 0;
    g.near(this.x, this.z, this.r, (b) => {
      if (top < b.y0 || up > b.y1 - 0.3) return; const o = obbHit(this, b); if (!o) return; if (b.room && this.speed > 3.2 && g.onSmash) { /* 橱窗和家具撞得碎 */ g.onSmash(b, o.px, up, o.pz); const heavy = b.item ? 0.9 : 0.93; this.vx *= heavy; this.vz *= heavy; this.dentAt(o.px, o.pz, this.speed * 0.22); this.damage(this.speed * 0.1, o.px, o.pz); this.hits.push({ x: o.px, y: up + 0.4, z: o.pz, j: Math.min(8, this.speed * 0.4), k: 'prop' }); return; } this.x += o.nx * o.d; this.z += o.nz * o.d; const j = this.impulse(o.px, o.pz, o.nx, o.nz, null, 0.18); if (j > 1.5) { hard = Math.max(hard, j); this.dentAt(o.px, o.pz, j); this.damage(Math.max(0, j - 3) * 1.45, o.px, o.pz); this.hits.push({ x: o.px, y: this.y + 0.5, z: o.pz, j, k: 'wall' }); }
    });
    g.nearPosts(this.x, this.z, this.r, (p) => {
      if (top < p.y || up > p.y + p.h) return; const dx = p.x - this.x, dz = p.z - this.z, s = this.fx, co = this.fz, u = dx * s + dz * co, v = -dx * co + dz * s, cu = clamp(u, -this.hl, this.hl), cv = clamp(v, -this.hw, this.hw), d = Math.hypot(u - cu, v - cv); if (d > p.r) return;
      const sp = this.speed; if (p.mass < 1000 && sp * c.mass > p.mass * 22 && sp > 3) { p.hit = { vx: this.vx * 0.9, vy: 2 + sp * 0.13, vz: this.vz * 0.9 }; const f = clamp(1 - p.mass / c.mass * 1.1, 0.5, 0.99); this.vx *= f; this.vz *= f; this.dentAt(p.x, p.z, sp * 0.4, 0.5, 1); this.damage(p.mass / 90 * sp / 14, p.x, p.z); this.hits.push({ x: p.x, y: this.y + 0.6, z: p.z, j: sp * 0.5, k: 'prop', p }); return; }
      let nx, nz; if (d > 1e-4) { const a = (cu - u) / d, b = (cv - v) / d; nx = a * s - b * co; nz = a * co + b * s; } else { const q = Math.sign(u) || 1; nx = -s * q; nz = -co * q; } const pen = p.r - d + (d <= 1e-4 ? Math.min(this.hl - Math.abs(u), 0.4) : 0); this.x += nx * pen; this.z += nz * pen; const j = this.impulse(p.x, p.z, nx, nz, null, 0.12); if (j > 1.5) { hard = Math.max(hard, j); this.dentAt(p.x, p.z, j, 0.55, 1); this.damage(Math.max(0, j - 3) * 1.6, p.x, p.z); this.hits.push({ x: p.x, y: this.y + 0.6, z: p.z, j, k: 'wall' }); }
    });
    return hard;
  }
  impulse(px, pz, nx, nz, o, e) { // 法线指向自己；返回接近速度
    const rx = px - this.x, rz = pz - this.z, m = this.c.mass, va = [this.vx + this.wy * rz, this.vz - this.wy * rx], ox = o ? px - o.x : 0, oz = o ? pz - o.z : 0, vb = o ? [o.vx + o.wy * oz, o.vz - o.wy * ox] : [0, 0], rvx = va[0] - vb[0], rvz = va[1] - vb[1], vn = rvx * nx + rvz * nz; if (vn > 0) return 0;
    const ra = rz * nx - rx * nz, rb = oz * nx - ox * nz, im = 1 / m + ra * ra / this.I + (o ? 1 / o.c.mass + rb * rb / o.I : 0), j = -(1 + e) * vn / im, tx = -nz, tz = nx, vt = rvx * tx + rvz * tz, ta = rz * tx - rx * tz, tb = oz * tx - ox * tz, it = 1 / m + ta * ta / this.I + (o ? 1 / o.c.mass + tb * tb / o.I : 0), jt = clamp(-vt / it, -j * 0.32, j * 0.32), jx = nx * j + tx * jt, jz = nz * j + tz * jt;
    this.vx += jx / m; this.vz += jz / m; this.wy = clamp(this.wy + (rz * jx - rx * jz) / this.I, -5, 5); this.wake(); if (o) { o.vx -= jx / o.c.mass; o.vz -= jz / o.c.mass; o.wy = clamp(o.wy - (oz * jx - ox * jz) / o.I, -5, 5); o.wake(); } const q = Math.min(2.2, -vn * 0.09); this.wr += (RND() - 0.5) * q; this.wp += q * 0.4; return -vn;
  }
  // 记下一处撞痕：离旧痕近就加深，否则占掉最浅的那格
  dentAt(px, pz, j, py, pole) {
    if (this.c.wb && j > 2.2) { const dx = px - this.x, dz = pz - this.z, x = clamp(dx * this.fz - dz * this.fx, -this.hw, this.hw), z = clamp(dx * this.fx + dz * this.fz, -this.hl, this.hl), y = py ?? 0.42 + RND() * 0.3, d = clamp((j - 2.2) * 0.034, 0.01, 0.4), M = this.dm; let b = 0, bd = 9, near = -1; for (let i = 0; i < 8; i++) { const o = i * 4, q = Math.abs(M[o + 3]); if (q && Math.hypot(M[o] - x, (M[o + 1] - y) * 0.7, M[o + 2] - z) < 0.5) near = o; if (q < bd) { bd = q; b = o; } } if (near >= 0) M[near + 3] = Math.sign(M[near + 3]) * Math.min(0.55, Math.abs(M[near + 3]) + d * 0.7); else if (d > bd) { M[b] = x; M[b + 1] = y; M[b + 2] = z; M[b + 3] = pole ? -d : d; } if (j > 6.5) this.glass = Math.min(1, this.glass + (j - 5) * 0.09);
      if (j > 13 && this.hp < 55 && !this.god && Math.abs(Math.abs(x) - this.hw) < 0.5) for (let i = 0; i < 4; i++) if (this.ty[i] < 2 && (i % 2 ? -1 : 1) * x > 0 && Math.abs(z - (i < 2 ? this.c.fz : this.c.rz)) < 0.8) { this.ty[i] = 2; this.lost = i; break; } }
    this.crush(px, pz, j); }
  pop(i) { if (this.ty[i]) return false; this.ty[i] = 1; return true; }
  mend() { this.dents.fill(0); this.dm.fill(0); this.ty.fill(0); this.glass = 0; this.burnt = 0; }
  crush(px, pz, j) { const dx = px - this.x, dz = pz - this.z, u = (dx * this.fx + dz * this.fz) / this.hl, v = (dx * this.fz - dz * this.fx) / this.hw, a = clamp((j - 2.5) * 0.045, 0, 0.5), D = this.dents; if (Math.abs(u) > Math.abs(v) * 0.9) D[u > 0 ? 0 : 1] = Math.min(1, D[u > 0 ? 0 : 1] + a); else D[v > 0 ? 2 : 3] = Math.min(1, D[v > 0 ? 2 : 3] + a); }
  damage(a) { a /= this.tough || 1; if (this.god) a *= 0.35; this.hp = Math.max(0, this.hp - a * (this.c.cls === 'bus' ? 0.4 : this.c.off ? 0.8 : 1)); }
}
// 直升机和快艇：同样的字段，换一套受力
export class Craft extends Vehicle {
  constructor(type, x, y, z, yaw, color) { super(type, x, y, z, yaw, color); this.rotor = 0; this.power = 0; this.kind = this.c.cls; }
  place() { return this; }
  step(dt, g) {
    const c = this.c, I = this.in, s = Math.sin(this.yaw), co = Math.cos(this.yaw), dead = this.hp <= 0; let vf = this.vx * s + this.vz * co, vl = -this.vx * co + this.vz * s; this.slip = 0; this.braking = false;
    if (this.kind === 'heli') {
      if (this.sleep && !this.driver) { this.power = Math.max(0, this.power - dt * 0.3); this.rotor += this.power * 34 * dt; return; } this.sleep = false;
      this.power = clamp(this.power + (this.driver && !dead ? dt * 0.55 : -dt * 0.35), 0, 1); this.rotor += this.power * 34 * dt; const p = this.power > 0.7 ? 1 : 0, h = Math.max(0, g.height(this.x, this.z, this.y + 0.6)), alt = this.y - h, fly = alt > 0.12;
      const gas = p * (I.gas - I.brake), str = p * I.steer, up = p * ((I.up || 0) - (I.down || 0)); const ce = this.y > 420 ? Math.min(0, up) : up;
      this.vy += ((p ? ce * (ce > 0 ? 15 : 12) : -9) - this.vy * 2.1) * dt * (p ? 1.15 : 1); if (dead) { this.vy -= 5 * dt; this.wy += 3 * dt; }
      if (fly) { vf += (gas * c.acc - vf * c.acc / c.top) * dt; vl += -vl * 0.9 * dt; this.wy += (-str * 1.25 - this.wy) * Math.min(1, dt * 3.2); this.pitch += (clamp(gas * 0.24 + vf * 0.0022, -0.3, 0.38) - this.pitch) * dt * 2.6; this.roll += (clamp(str * (0.1 + Math.abs(vf) * 0.008), -0.5, 0.5) - this.roll) * dt * 2.8; if (Math.abs(vf) > 14) vl *= 1 - dt * 0.7; }
      else { vf *= 1 - dt * 5; vl *= 1 - dt * 5; this.wy *= 1 - dt * 6; this.pitch *= 1 - dt * 6; this.roll *= 1 - dt * 6; }
      this.vx = s * vf - co * vl; this.vz = co * vf + s * vl; this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt; this.yaw += this.wy * dt; const f = Math.max(0, g.height(this.x, this.z, this.y + 1.2)); this.alt = this.y - f;
      if (this.y < f + 0.04) { const v = -this.vy + Math.hypot(vf, vl) * 0.35; if (v > 6) { this.damage(v * 3.2); this.hits.push({ x: this.x, y: f + 0.3, z: this.z, j: v, k: 'wall' }); } this.y = f + 0.04; this.vy = Math.max(0, this.vy); this.rested = true; if (!this.driver && this.power <= 0.01 && this.speed < 0.1) this.sleep = true; if (f === 0) this.hp = Math.max(0, this.hp - dt * 30); }
      this.rpm = 0.3 + this.power * 0.5 + Math.abs(up) * 0.15; return;
    }
    if (this.kind === 'plane') { // 固定翼：油门是推杆，速度够了机翼才托得住；水面和平地都能起降
      this.power = clamp(this.power + (this.driver && !dead ? dt * 0.8 : -dt * 0.4), 0, 1); this.thr = clamp((this.thr || 0) + (this.driver && !dead ? I.gas * 0.75 - I.brake * 1.1 : -0.8) * dt, 0, 1); this.rotor += (this.power * 14 + this.thr * 26) * dt; const cp = Math.cos(this.pitch), sp = -Math.sin(this.pitch), gr = g.terrain(this.x, this.z), wl = gr < 0 ? seaAt(g, this.x, this.z) : -1e9, land = g.height(this.x, this.z, this.y + 1), floor = Math.max(land, wl - 0.15), wet = wl - 0.15 > land, on = this.y <= floor + 0.12; let va = this.av !== undefined && Math.hypot(this.vx - this.ax, this.vz - this.az) < 0.4 ? this.av : (this.vx * s + this.vz * co) / Math.max(0.4, cp), lift = clamp((va / 20) ** 2, 0, 1), pull = (I.up || 0) - (I.down || 0);
      if (this.sleep && !this.driver) { if (this.power <= 0) { if (wet) { this.y = floor; this.pitch = 0; } return; } } this.sleep = false; va += (this.thr * this.power * c.acc * (1 - clamp(va / c.top, 0, 1) ** 2) - (on ? 0 : 9.81 * sp * 0.8) - va * Math.abs(va) * 0.0005 - (on ? va * (wet ? 0.055 : 0.03) + clamp(va, -1, 1) * (I.brake * (wet ? 1.5 : 7) + (this.thr < 0.05 ? 0.8 : 0)) : I.brake * va * 0.1)) * dt;
      if (on) { const nose = va > 17 && pull > 0 ? -0.2 : 0; this.pitch += (nose - this.pitch) * Math.min(1, dt * 3); this.roll *= 1 - Math.min(1, dt * 5); this.wy += (-I.steer * clamp(va / 9, -1, 1) * 0.75 - this.wy) * Math.min(1, dt * 3); if (this.vy < -7.5) { this.damage((-this.vy - 5) * 9); this.hits.push({ x: this.x, y: floor + 0.4, z: this.z, j: -this.vy, k: 'wall' }); } if (wet && this.vy < -2) this.slap = -this.vy; }
      else { const auth = clamp(va / 26, 0.15, 1); this.roll += (I.steer * 1.05 - this.roll) * Math.min(1, dt * 1.9 * auth); this.pitch += (clamp(-pull * 0.62 + (1 - lift) * 0.4, -0.9, 1.1) - this.pitch) * Math.min(1, dt * 1.7 * auth); this.wy += (-Math.sin(this.roll) * 9.81 * 1.5 / Math.max(16, va) - this.wy) * Math.min(1, dt * 3); }
      const vy = va * sp - (1 - lift) * 11; this.vy += (on ? Math.max(0, pull > 0 || va > 34 ? vy : 0) - this.vy : (vy - this.vy) * Math.min(1, dt * (1 + lift * 3))) * 1; if (dead) this.vy -= 12 * dt; const hz = va * cp, old = Math.min(1, dt * (on ? 6 : 2.6)); { const l = (-this.vx * co + this.vz * s) * (1 - old); this.vx = s * hz - co * l; this.vz = co * hz + s * l; } /* 只磨掉侧滑，推力直接变成速度 */ this.av = va; this.ax = this.vx; this.az = this.vz; this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt; this.yaw += this.wy * dt; if (this.y > 700) this.vy = Math.min(this.vy, 0);
      const f = Math.max(g.height(this.x, this.z, this.y + 1.2), wet ? floor : -1e9), rise = (g.terrain(this.x + s * 3.6, this.z + co * 3.6) - this.y); if (rise > 1.6 && va > 9 || !on && this.y < f && Math.abs(this.roll) > 0.7) { this.damage(va * 2.6); this.hits.push({ x: this.x + s * 3, y: this.y + 1, z: this.z + co * 3, j: Math.min(14, va * 0.4), k: 'wall' }); this.vx *= 0.3; this.vz *= 0.3; this.vy = Math.max(this.vy, 2); } if (this.y < f) this.y = f; this.alt = this.y - f; if (on && !this.driver && this.speed < 0.3) this.sleep = true; this.braking = false; this.rpm = 0.25 + this.thr * 0.65; this.gear = 1; return;
    }
    const t = this.wt = (this.wt || 0) + dt, dep = -g.terrain(this.x, this.z), hl = this.hl * 0.8, hw = this.hw * 0.9, wb = seaAt(g, this.x + s * hl, this.z + co * hl), wa = seaAt(g, this.x - s * hl, this.z - co * hl), wR = seaAt(g, this.x - co * hw, this.z + s * hw), wL = seaAt(g, this.x + co * hw, this.z - s * hw), wl = (wb + wa + wR + wL) / 4, ground = dep < 0.55, sp = Math.abs(vf), gas = dead ? 0 : I.gas;
    if (gas && !ground) vf += c.acc * gas * clamp(1.15 - (sp / c.top) ** 2, 0, 1) * dt; if (I.brake && !dead && !ground) vf -= (vf > 0 ? 7 : vf > -5 ? 3.5 : 0) * I.brake * dt; vf *= 1 - dt * (ground ? 3.2 : 0.16); vl *= 1 - dt * (ground ? 5 : 1.9); this.wy += (-I.steer * clamp(vf / 7, -1, 1) * lerp(1.35, 0.85, clamp(sp / 27, 0, 1)) - this.wy) * Math.min(1, dt * 2.6);
    if (ground) { const e = 2, gx = g.terrain(this.x + e, this.z) - g.terrain(this.x - e, this.z), gz = g.terrain(this.x, this.z + e) - g.terrain(this.x, this.z - e), l = Math.hypot(gx, gz) || 1; this.vx = s * vf - co * vl - gx / l * 3.4 * dt; this.vz = co * vf + s * vl - gz / l * 3.4 * dt; } else { this.vx = s * vf - co * vl; this.vz = co * vf + s * vl; }
    this.x += this.vx * dt; this.z += this.vz * dt; this.yaw += this.wy * dt; const pl = clamp(sp / 20, 0, 1), y = (ground ? Math.max(0, -dep + 0.25) : 0) + wl + pl * 0.22 - (dead ? 0.8 : 0), sub = y - this.y; /* 浮力托着船，浪一退就腾空，落下来再拍出水花 */
    this.vy += (sub > -0.05 ? sub * 46 - this.vy * 7.5 : -9.8) * dt; if (sub > 0 && this.lift > 0.14 && this.vy < -1.6) { this.slap = -this.vy; this.vy *= 0.5; } this.lift = Math.max(0, -sub); this.y += this.vy * dt; if (this.y < y - 0.9) { this.y = y - 0.9; this.vy = Math.max(0, this.vy); } const fl = this.lift > 0.12 ? 0.25 : 1;
    this.pitch += (clamp(-(wb - wa) / (2 * hl), -0.4, 0.4) * (1 - pl * 0.35) - pl * 0.09 * (1.4 - pl) - (gas ? 0.05 * (1 - pl) : 0) - this.pitch) * Math.min(1, dt * 4.5 * fl); this.roll += (I.steer * 0.32 * clamp(sp / 16, 0, 1) - clamp((wR - wL) / (2 * hw), -0.4, 0.4) * (1 - pl * 0.5) - this.roll) * Math.min(1, dt * 3.8 * fl); this.rpm = 0.22 + (gas ? 0.35 : 0) + pl * 0.4; this.gear = 1; this.surf = SURF.WATER; this.alt = 0;
  }
}
export const makeVehicle = (type, x, y, z, yaw, color) => new (CARS[type].wb ? Vehicle : Craft)(type, x, y, z, yaw, color);
const AX = [[0, 0], [0, 0], [0, 0], [0, 0]];
export function obbHit(a, b) { // 车与矩形（建筑或另一辆车）的分离轴检测
  const afx = Math.sin(a.yaw), afz = Math.cos(a.yaw), bzx = b.c && b.s !== undefined ? b.s : Math.sin(b.yaw), bzz = b.s !== undefined ? b.c : Math.cos(b.yaw), bhw = b.hw, bhl = b.hd ?? b.hl, dx = a.x - b.x, dz = a.z - b.z; let best = 1e9, nx = 0, nz = 0, which = 0;
  AX[0][0] = afx; AX[0][1] = afz; AX[1][0] = -afz; AX[1][1] = afx; AX[2][0] = bzx; AX[2][1] = bzz; AX[3][0] = -bzz; AX[3][1] = bzx;
  for (let i = 0; i < 4; i++) { const [x, z] = AX[i], ra = a.hl * Math.abs(afx * x + afz * z) + a.hw * Math.abs(-afz * x + afx * z), rb = bhl * Math.abs(bzx * x + bzz * z) + bhw * Math.abs(-bzz * x + bzx * z), d = dx * x + dz * z, o = ra + rb - Math.abs(d); if (o <= 0) return null; if (o < best - 1e-4) { best = o; const s = d < 0 ? -1 : 1; nx = x * s; nz = z * s; which = i; } }
  // 接触点：取互相插入的角的平均
  let px = 0, pz = 0, n = 0; const inB = (x, z) => { const ex = x - b.x, ez = z - b.z; return Math.abs(ex * bzx + ez * bzz) <= bhl + 0.05 && Math.abs(-ex * bzz + ez * bzx) <= bhw + 0.05; }, inA = (x, z) => { const ex = x - a.x, ez = z - a.z; return Math.abs(ex * afx + ez * afz) <= a.hl + 0.05 && Math.abs(-ex * afz + ez * afx) <= a.hw + 0.05; };
  for (const i of [-1, 1]) for (const j of [-1, 1]) { let x = a.x + afx * a.hl * i - afz * a.hw * j, z = a.z + afz * a.hl * i + afx * a.hw * j; if (inB(x, z)) { px += x; pz += z; n++; } x = b.x + bzx * bhl * i - bzz * bhw * j; z = b.z + bzz * bhl * i + bzx * bhw * j; if (inA(x, z)) { px += x; pz += z; n++; } }
  if (n) { px /= n; pz /= n; } else { px = a.x - nx * a.hw; pz = a.z - nz * a.hw; } return { d: best, nx, nz, px, pz };
}
export function collideCars(a, b) {
  if (Math.abs(a.y - b.y) > 1.6) return 0; const o = obbHit(a, b); if (!o) return 0; const ma = a.c.mass, mb = b.c.mass, t = ma + mb; a.x += o.nx * o.d * mb / t; a.z += o.nz * o.d * mb / t; b.x -= o.nx * o.d * ma / t; b.z -= o.nz * o.d * ma / t;
  const j = a.impulse(o.px, o.pz, o.nx, o.nz, b, 0.22); if (j > 1.2) { a.dentAt(o.px, o.pz, j * mb / t * 1.5); b.dentAt(o.px, o.pz, j * ma / t * 1.5); a.damage(Math.max(0, j - 3) * 1.5 * mb / t); b.damage(Math.max(0, j - 3) * 1.5 * ma / t); a.hits.push({ x: o.px, y: a.y + 0.5, z: o.pz, j, k: 'car', o: b }); } return j;
}
