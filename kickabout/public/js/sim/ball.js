// 足球：带旋转的刚体。空中有重力、空气阻力和马格努斯力（弧线球），碰撞时旋转与速度通过摩擦互相转换。
import { BOARD, depth } from './pitch.js';
export const R = 0.17, G = 9.81; // 半径比真球大一点，共用一块屏幕时看得清；空气动力按真球（直径 22 厘米、430 克）算
const SUB = 3, POST = 0.06, AIR = 0.053; // AIR：½ρA/m
// 数值取自公开的风洞与轨迹研究：雷诺数过了 2.2×10⁵（约 15 米/秒）阻力系数从 0.47 骤降到 0.2；自旋让阻力变大；升力系数随自旋增大但会饱和
const dragK = (v, S = 0) => AIR * (0.2 + 0.27 / (1 + Math.exp((v - 14.5) * 0.75)) + 0.22 * Math.min(0.6, S));
const liftK = (w, v) => { const S = (0.11 * w) / Math.max(v, 0.5); return (AIR * 0.42 * Math.tanh(S / 0.38) * v) / Math.max(w, 1e-6); };

export class Ball {
  constructor() { this.q = [0, 0, 0, 1]; this.place(0, 0); }
  place(x, y, z = R) { Object.assign(this, { x, y, z, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, goal: null, kn: x * 3.1 + y * 5.7 }); }
  get speed() { return Math.hypot(this.vx, this.vy, this.vz); }
  rolling() { this.wx = -this.vy / R; this.wy = this.vx / R; } // 让旋转与滚动一致
  // 与一个面碰撞：n 法线，e 弹性，mu 摩擦。返回撞击速度
  hit(nx, ny, nz, e, mu, sx = 0, sy = 0, sz = 0) { // sx、sy、sz 是对方的速度
    const vx = this.vx - sx, vy = this.vy - sy, vz = this.vz - sz, vn = vx * nx + vy * ny + vz * nz; if (vn >= 0) return 0;
    const jn = -(1 + e) * vn;
    const ux = vx - vn * nx - R * (this.wy * nz - this.wz * ny), uy = vy - vn * ny - R * (this.wz * nx - this.wx * nz), uz = vz - vn * nz - R * (this.wx * ny - this.wy * nx), u = Math.hypot(ux, uy, uz);
    const jt = u > 1e-6 ? Math.min(mu * jn, u * 0.4) / u : 0, dx = -ux * jt, dy = -uy * jt, dz = -uz * jt, k = -1.5 / R; // 空心球：打滑到不打滑正好是 0.4
    this.vx += nx * jn + dx; this.vy += ny * jn + dy; this.vz += nz * jn + dz;
    this.wx += k * (ny * dz - nz * dy); this.wy += k * (nz * dx - nx * dz); this.wz += k * (nx * dy - ny * dx);
    return -vn;
  }
  step(dt, pitch, turf, emit) {
    const h = dt / SUB;
    for (let i = 0; i < SUB; i++) { this.#move(h, turf, emit); this.#walls(pitch, emit); }
    const [x, y, z, w] = this.q, a = this.wx * dt * 0.5, b = this.wy * dt * 0.5, c = this.wz * dt * 0.5;
    const q = [x + a * w + b * z - c * y, y + b * w + c * x - a * z, z + c * w + a * y - b * x, w - a * x - b * y - c * z], l = Math.hypot(...q); this.q = q.map((v) => v / l);
  }
  #move(h, turf, emit) {
    if (this.z > R + 0.002 || this.vz > 0.05) {
      const v = this.speed, { wx, wy, wz, vx, vy, vz } = this, w = Math.hypot(wx, wy, wz), k = dragK(v, (0.11 * w) / Math.max(v, 0.5)) * v, M = liftK(w, v);
      this.vx += (M * (wy * vz - wz * vy) - k * vx) * h; this.vy += (M * (wz * vx - wx * vz) - k * vy) * h; this.vz += (M * (wx * vy - wy * vx) - k * vz - G) * h;
      const still = 1 - Math.hypot(wx, wy, wz) / 14; if (v > 17 && still > 0) { const a = Math.min(1, (v - 17) / 6) * still * 1.8 * h / v; this.kn += h * 9; const p = Math.sin(this.kn) + 0.6 * Math.sin(this.kn * 1.7 + 1); this.vx -= vy * p * a; this.vy += vx * p * a; this.vz += v * Math.sin(this.kn * 1.3 + 2) * a * 0.5; } // 几乎不转的重炮：气流左右摇摆，球会飘
      const s = 1 - 0.25 * h; this.wx *= s; this.wy *= s; this.wz *= s;
    } else { // 贴地：先打滑，再纯滚动
      const ux = this.vx - R * this.wy, uy = this.vy + R * this.wx, u = Math.hypot(ux, uy), v = Math.hypot(this.vx, this.vy);
      if (u > 0.08) { const j = Math.min(turf.mu * G * h, u * 0.4) / u; this.vx -= ux * j; this.vy -= uy * j; this.wy += (1.5 / R) * ux * j; this.wx -= (1.5 / R) * uy * j; }
      const slow = v > 0 ? Math.max(0, 1 - ((turf.roll + dragK(v) * v * v) * h) / v) : 0; this.vx *= slow; this.vy *= slow; if (u <= 0.08) this.rolling(); this.wz *= 1 - 2 * h;
    }
    this.x += this.vx * h; this.y += this.vy * h; this.z += this.vz * h;
    if (this.z < R) {
      this.z = R;
      if (this.vz < -0.55) { const v = this.hit(0, 0, 1, turf.bounce, turf.bite); if (v > 1.2) emit({ t: 'bounce', v, x: this.x, y: this.y }); if (this.vz < 0.35) this.vz = 0; } else this.vz = 0;
    }
  }
  #walls(pitch, emit) {
    for (const e of pitch.edges) {
      const d = depth(e, this.x, this.y); if (d > R + POST * 2) continue; const g = e.goal;
      if (g) {
        const t = (this.x - g.x) * g.tx + (this.y - g.y) * g.ty;
        if (this.goal === g || d < -R) { this.goal = g; this.#net(g, t, d, emit); continue; }
        for (const s of [-1, 1]) this.#bar(g.x + g.tx * g.w * s, g.y + g.ty * g.w * s, Math.min(this.z, g.h), emit);
        const c = Math.max(-g.w, Math.min(g.w, t)); this.#bar(g.x + g.tx * c, g.y + g.ty * c, g.h, emit);
        if (Math.abs(t) < g.w && this.z < g.h) continue; // 门框里面：放行
      }
      if (d < R) {
        const low = this.z < BOARD, v = this.hit(e.nx, e.ny, 0, low ? 0.72 : 0.18, low ? 0.3 : 0.5); this.x += e.nx * (R - d); this.y += e.ny * (R - d);
        if (v > 1) emit({ t: low ? 'board' : 'cage', v, x: this.x, y: this.y, z: this.z });
      }
    }
  }
  #bar(px, py, pz, emit) { // 门柱和横梁：细圆柱，按最近点碰撞
    const dx = this.x - px, dy = this.y - py, dz = this.z - pz, l = Math.hypot(dx, dy, dz); if (l >= R + POST || l < 1e-6) return;
    const v = this.hit(dx / l, dy / l, dz / l, 0.7, 0.25), k = (R + POST) / l; this.x = px + dx * k; this.y = py + dy * k; this.z = Math.max(R, pz + dz * k);
    if (v > 1) emit({ t: 'post', v, x: this.x, y: this.y, z: this.z });
  }
  #net(g, t, d, emit) { // 球门里：网会吃掉大部分速度，球不会再弹出来
    const soft = (nx, ny, nz, over) => { this.x += nx * over; this.y += ny * over; this.z += nz * over; const v = this.hit(nx, ny, nz, 0.06, 0.6); this.vx *= 0.8; this.vy *= 0.8; if (v > 1.5) emit({ t: 'net', v }); };
    if (d < -g.d + R) soft(g.nx, g.ny, 0, -g.d + R - d); if (d > -R) soft(-g.nx, -g.ny, 0, d + R);
    if (Math.abs(t) > g.w - R) { const s = Math.sign(t); soft(-g.tx * s, -g.ty * s, 0, Math.abs(t) - g.w + R); } if (this.z > g.h - R) soft(0, 0, -1, this.z - g.h + R);
  }
}
