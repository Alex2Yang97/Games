// 走路的人：主角、行人、警察、帮派都是同一个类。
import { clamp, lerp, angDiff, rng } from './rng.js';
import { SURF } from './ground.js';

const RND = rng(71); // 用固定种子，测试才能重现

export const GUNS = [
  { k: 'fist', zh: '拳头', en: 'Fists', cls: 0, dmg: 16, rate: 0.42 },
  { k: 'magpie', zh: '喜鹊手枪', en: 'Magpie Pistol', cls: 1, dmg: 26, rate: 0.19, mag: 14, spread: 0.009, range: 130, kick: 0.014, price: 0, box: 42, boxPrice: 40, reload: 1.1 },
  { k: 'swift', zh: '雨燕冲锋枪', en: 'Swift SMG', cls: 1, dmg: 15, rate: 0.075, mag: 32, spread: 0.024, range: 100, kick: 0.008, auto: true, price: 900, box: 96, boxPrice: 90, reload: 1.5 },
  { k: 'oak', zh: '老橡霰弹枪', en: 'Old Oak Shotgun', cls: 2, dmg: 15, pellets: 8, rate: 0.72, mag: 7, spread: 0.055, range: 45, kick: 0.045, price: 1400, box: 21, boxPrice: 90, reload: 2 },
  { k: 'shore', zh: '远岸步枪', en: 'Far Shore Rifle', cls: 2, dmg: 32, rate: 0.105, mag: 30, spread: 0.007, range: 260, kick: 0.012, auto: true, price: 2600, box: 90, boxPrice: 160, reload: 1.8 },
];
let nid = 1;
export class Actor {
  constructor(x, y, z, yaw, look, kind = 'ped') {
    this.id = nid++; this.kind = kind; this.x = x; this.y = y; this.z = z; this.yaw = yaw; this.look = look; this.vx = this.vy = this.vz = 0; this.on = true; this.hp = 100; this.phase = RND() * 6; this.move = 0; this.run = 0; this.aim = 0; this.pitch = 0; this.sit = 0; this.fall = 0; this.down = 0; this.back = false; this.air = 0; this.swim = 0; this.punch = 0; this.crouch = 0; this.kick = 0; this.car = null; this.weapon = 0; this.cool = 0; this.seed = RND() * 10; this.hands = 0; this.stepT = 0; this.surf = 0; this.tumble = 0; this.flail = 0; this.dead = false; this.time = 0; this.gaze = 0; this.h = kind === 'player' ? 1 : (0.95 + RND() * 0.08) * (look && look.male === 0 ? 0.955 : 1); this.phone = false; this.wx = this.wz = 0; this.climb = null;
  }
  get gun() { return GUNS[this.weapon].cls; }
  knock(vx, vy, vz, dmg, h = 1.2, car = false) { this.hurt(dmg); if (this.dead) this.down = 1e9; else this.down = Math.max(this.down, 1.6 + RND() + dmg * 0.012); this.vx = vx; this.vy = vy; this.vz = vz; this.on = false; this.back = Math.sin(this.yaw) * vx + Math.cos(this.yaw) * vz < 0; this.climb = null; if (this.rag) this.rag.push(vx - this.rag.vx, vy, vz - this.rag.vz); else this.kn = { vx, vy, vz, h, car }; }
  hurt(d) { if (this.dead) return; this.sleep = 0; this.hp -= d * (this.armor || 1); if (this.hp <= 0) { this.hp = 0; this.dead = true; this.down = 1e9; if (!this.rag) this.kn ||= { vx: this.vx, vy: 0.4, vz: this.vz, h: 1.3 }; } }
  // 期望速度 (wx, wz)；water 返回该处水面高度，没有水则为 -Infinity
  step(dt, g, water, top) {
    this.time += dt; const sp0 = Math.hypot(this.vx, this.vz);
    if (this.rag) { // 布娃娃接管：身体怎么滚，人就在哪
      const r = this.rag, p = r.p; this.down = Math.max(0, this.down - dt); r.step(dt, g, water, this.near || []); if (r.bad) { this.rag = null; return; } this.vx = clamp((p[0] - this.x) / dt, -30, 30); this.vz = clamp((p[2] - this.z) / dt, -30, 30); r.vx = this.vx; r.vz = this.vz; this.x = p[0]; this.z = p[2]; const h = g.height(p[0], p[2], p[1] + 0.6); this.surf = g.surf; this.y = Math.max(h, p[1] - 0.16); this.vy = 0; this.on = p[1] - h < 0.5; this.air = 0; this.fall = Math.min(1, this.fall + dt * 6); this.move = this.run = 0; this.speed = r.v || 0; this.flail = 0; this.tumble = 0; this.swimming = false; if (r.slam > 6) { this.hurt((r.slam - 5) * 1.4); r.slam = 0; }
      if (!this.dead && this.down <= 0 && (r.v < 1.2 || r.t > 7)) { const l = r.lie(); this.back = l.back; this.yaw = l.yaw; this.fall = 1; this.wasRag = r; this.ragT = 0.35; this.rag = null; this.on = true; this.vx = this.vz = 0; } return;
    }
    if (this.ragT > 0) this.ragT = Math.max(0, this.ragT - dt);
    if (this.climb) { const c = this.climb; c.t += dt / 0.55; const t = clamp(c.t, 0, 1), a = Math.min(1, t * 1.6), b = clamp((t - 0.45) / 0.55, 0, 1); this.x = lerp(c.x0, c.x1, b); this.z = lerp(c.z0, c.z1, b); this.y = lerp(c.y0, c.y1, a); this.air = 0.6 * (1 - t); this.vx = this.vz = this.vy = 0; if (t >= 1) { this.climb = null; this.on = true; } return; }
    const isDown = this.down > 0; if (isDown) { this.down -= dt; if (this.down <= 0) { this.down = 0; this.wake = 0.6; } }
    this.fall += ((isDown || this.sleep ? 1 : 0) - this.fall) * Math.min(1, dt * (isDown ? 9 : 4)); if (!isDown && !this.sleep && this.fall < 0.01) this.fall = 0; const wl = water(this.x, this.z, this.y);
    const swim = !isDown && this.y < wl - 1.05 && g.terrain(this.x, this.z) < wl - 1.15 && this.y > wl - 40; this.swim += ((swim ? 1 : 0) - this.swim) * Math.min(1, dt * 6); if (!swim && this.swim < 0.5) this.swim = 0; this.swimming = swim; if (!swim) this.under = false;
    const wx = isDown || this.fall > 0.45 ? 0 : this.wx, wz = isDown || this.fall > 0.45 ? 0 : this.wz, k = swim ? 0.38 : 1, ac = isDown ? (this.on ? 7 : 0.2) : this.on || swim ? (wx || wz ? 13 : 16) : 2.6; this.vx += (wx * k - this.vx) * Math.min(1, dt * ac); this.vz += (wz * k - this.vz) * Math.min(1, dt * ac);
    this.x += this.vx * dt; this.z += this.vz * dt; const ox = this.x, oz = this.z, hit = g.pushCircle(this, isDown ? 0.28 : 0.34, this.y + 0.3, this.y + 1.75); if (hit) { const dx = this.x - ox, dz = this.z - oz, l = Math.hypot(dx, dz); if (l > 1e-4) { const n = (this.vx * dx + this.vz * dz) / l / l; if (n < 0) { if (isDown && -n * l > 6) this.hurt(-n * l * 0.8); this.vx -= dx * n; this.vz -= dz * n; } } this.wall = 0.2; } else this.wall = Math.max(0, (this.wall || 0) - dt);
    let h = g.height(this.x, this.z, this.y); this.surf = g.surf; const t = top ? top(this) : -1e9; if (t > h) { h = t; this.surf = SURF.ROOF; }
    if (swim) { const ty = wl - 1.12; if (this.under || this.dv < -0.1) { /* 潜水：上浮下潜由玩家控制，不动时慢慢往上漂 */ this.vy += ((this.dv || 0) * 2.7 + (this.dv ? 0 : 0.12) - this.vy) * Math.min(1, dt * 3.5); this.y += this.vy * dt; if (this.y >= ty - 0.05 && this.vy >= 0) { this.under = false; this.vy = 0; } else this.under = this.y < ty - 0.25 || this.under; if (this.y < h + 0.15) { this.y = h + 0.15; this.vy = Math.max(0, this.vy); } } else { this.vy *= 1 - dt * 5; this.y += (ty - this.y) * Math.min(1, dt * 3.5); } this.on = false; this.air = 0; if (this.y < h) this.y = h; if (this.wake === undefined) this.wake = 0; }
    else {
      if (this.on && this.vy <= 0 && this.y - h < 0.55 && this.y > h - 1.2) { this.y += (h - this.y) * Math.min(1, dt * 22); this.vy = 0; }
      else { if (this.chute) this.vy += (-4.4 - this.vy) * Math.min(1, dt * 2.6); else this.vy = Math.max(-52, this.vy - 17 * dt); this.y += this.vy * dt; if (this.y < wl - 0.5 && this.vy < -4) { this.splash = -this.vy; this.vy *= 0.2; } if (this.y <= h) { const v = -this.vy; this.y = h; this.vy = 0; if (!this.on) { this.landed = v; if (v > 11.5) { this.hurt((v - 11) * (v > 20 ? 11 : 7)); this.down = Math.max(this.down, 1.2); this.back = false; } } this.on = true; } else if (this.y - h > 0.6) this.on = false; }
      this.air += ((this.on || isDown ? 0 : 1) - this.air) * Math.min(1, dt * 9);
    }
    if (this.chute && (this.on || swim || isDown)) this.chute = 0; this.dive = !this.on && !this.chute && !swim && !isDown && this.vy < -13 ? Math.min(1, (this.dive || 0) + dt * 2) : Math.max(0, (this.dive || 0) - dt * 4);
    this.flail = isDown && !this.on ? 1 : Math.max(0, this.flail - dt * 3); if (isDown && !this.on) this.tumble += dt * clamp(sp0 * 0.6, 0, 7) * (this.back ? -1 : 1); else { this.tumble = angDiff(0, this.tumble); this.tumble *= 1 - Math.min(1, dt * 10); }
    const sp = Math.hypot(this.vx, this.vz); this.speed = sp; this.move += (clamp(sp / 1.2, 0, 1) - this.move) * Math.min(1, dt * 12); this.run += (clamp((sp - 2.2) / 3.4, 0, 1) - this.run) * Math.min(1, dt * 9); const ph = this.phase; this.phase += dt * (sp < 0.2 ? 0 : lerp(3.75, 2.05, this.run) * sp + 1.2) * (this.speedDir || 1); if (this.on && sp > 0.8 && !isDown && Math.floor(ph / Math.PI) !== Math.floor(this.phase / Math.PI)) this.foot = true;
    this.kick = Math.max(0, this.kick - dt * 8); this.cool = Math.max(0, this.cool - dt); if (this.punch > 0) { this.punch += dt / 0.34; if (this.punch >= 1) this.punch = 0; }
  }
  tryClimb(g) { if (this.climb || this.down) return false; const s = Math.sin(this.yaw), c = Math.cos(this.yaw); let x1, z1, h, ok = false; for (const d of [0.95, 0.55, 0.42]) { /* 先够远处，矮墙很窄就踩在墙头上 */ x1 = this.x + s * d; z1 = this.z + c * d; h = g.height(x1, z1, this.y + 2.1); if (g.surf === SURF.ROOF && h - this.y >= 0.55 && h - this.y <= 2.8) { ok = true; break; } } if (!ok) return false; this.climb = { t: 0, x0: this.x, y0: this.y, z0: this.z, x1, y1: h, z1 }; return true; }
  face(yaw, dt, k = 12) { this.yaw += angDiff(this.yaw, yaw) * Math.min(1, dt * k); }
}
