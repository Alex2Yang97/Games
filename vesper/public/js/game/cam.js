// 镜头：步行越肩、瞄准、三种车内外视角，遇墙自动拉近。
import { clamp, lerp, angDiff } from '../sim/rng.js';
export class Cam {
  constructor(cam, G) { this.c = cam; this.G = G; this.yaw = 0; this.pitch = -0.08; this.dist = 3.6; this.mode = 0; this.shake = 0; this.fov = 62; this.py = null; this.side = 0.5; this.kick = 0; this.hide = false; this.dip = 0; this.t = 0; this.minD = 2; }
  look(inp) { this.yaw += inp.lx; this.pitch = clamp(this.pitch + inp.ly, this.G.me.car ? -1.0 : -1.2, this.G.me.car ? 0.6 : 1.1); }
  aim(I) { const c = this.c.position, cp = Math.cos(this.pitch); I.camYaw = this.yaw; I.camPitch = this.pitch; I.ox = c.x; I.oy = c.y; I.oz = c.z; I.dx = Math.sin(this.yaw) * cp; I.dy = Math.sin(this.pitch); I.dz = Math.cos(this.yaw) * cp; I.min = this.minD + 0.5; }
  update(dt, inp) {
    const G = this.G, m = G.me, v = m.car, c = this.c; this.t += dt; if (inp.view && v) this.mode = (this.mode + 1) % 3; let yaw = this.yaw, pitch = this.pitch, roll = 0, fov = 62; this.shake *= Math.exp(-dt * 6); this.kick *= Math.exp(-dt * 11);
    if (v) {
      const sp = v.speed, hd = v.yaw, slip = sp > 5 && !v.kind ? angDiff(hd, Math.atan2(v.vx, v.vz)) : 0, rev = v.fwd() < -3 && !v.kind, tgt = hd + (Math.abs(slip) < 1.2 ? slip * 0.45 : 0) + (rev && this.mode < 2 ? Math.PI : 0); const free = inp.lookT < 1.3 || G.fading; if (!free && sp > 1.5) { const k = 1 - Math.exp(-dt * (2.2 + Math.min(4, sp * 0.12))); this.yaw += angDiff(this.yaw, tgt) * k; this.pitch += ((v.kind === 'heli' ? -0.2 : -0.13) - v.pitch * 0.55 - this.pitch) * k * 0.6; } yaw = this.yaw + (inp.back ? Math.PI : 0); pitch = this.pitch; fov = 62 + clamp(sp / 60, 0, 1) * 17;
      if (this.mode === 2 && v.c.wb) { const L = v.c, fy = v.y + L.H * 0.8, hz = L.cls === 'bus' ? L.L * 0.5 : L.cls === 'van' ? L.L * 0.36 : 0.35; c.position.set(v.x + v.fx * hz, fy + 0.12 - Math.sin(v.pitch) * hz, v.z + v.fz * hz); if (!free) yaw = this.yaw = hd + (inp.back ? Math.PI : 0) - (inp.back ? Math.PI : 0); if (inp.back) yaw = hd + Math.PI; pitch = this.pitch * (free ? 1 : 0) - (free ? 0 : v.pitch * 0.85 + 0.03); roll = -v.roll * 0.6; this.minD = 1.5; fov += 6; }
      else { const big = v.c.L, far = this.mode === 1 ? 1.65 : 1, want = (big * 0.82 + 2.5 + Math.min(1.6, sp * 0.03) + (v.kind === 'heli' ? 4 : 0)) * far * (inp.aim ? 0.75 : 1); this.dist += (want - this.dist) * Math.min(1, dt * 5); const px = v.x, py = v.y + v.c.H * 0.72 + 0.55, pz = v.z; this.place(px, py, pz, yaw, pitch, this.dist, 0, 0.25); this.minD = this.dist + big * 0.3; }
      this.py = null; this.hide = false;
    } else {
      const aim = m.aiming && m.weapon > 0, want = m.swimming ? 4.2 : aim ? (inp.aim ? 1.55 : 2.3) : m.down ? 4.6 : 3.3 + m.run * 0.5; this.dist += (want - this.dist) * Math.min(1, dt * (aim ? 12 : 6)); this.side += ((aim ? 0.55 : 0.34) - this.side) * Math.min(1, dt * 9); const ty = m.y + 1.6 - m.crouch * 0.38 - m.fall * 0.75 + (m.swimming ? 0.35 : 0); if (this.py === null || Math.abs(this.py - ty) > 2.5) this.py = ty; else this.py += (ty - this.py) * Math.min(1, dt * (m.on ? 16 : 28)); if (inp.back) yaw += Math.PI; fov = aim && inp.aim ? 47 : 62 + m.run * 5; this.place(m.x, this.py, m.z, yaw, pitch, this.dist, this.side, 0.2); this.minD = this.d + 0.2; this.hide = this.d < 0.75;
    }
    this.fov += (fov - this.fov) * Math.min(1, dt * 9); c.fov = this.fov; const s = this.shake * 0.02, q = this.t * 31; c.rotation.set(pitch + this.kick + Math.sin(q) * s, yaw + Math.PI + Math.cos(q * 0.83) * s, roll + Math.sin(q * 0.61) * s * 0.7, 'YXZ');
  }
  place(px, py, pz, yaw, pitch, dist, side, pad) {
    const g = this.G.g, c = this.c.position, cp = Math.cos(pitch), dx = Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = Math.cos(yaw) * cp; let sx = -Math.cos(yaw) * side, sz = Math.sin(yaw) * side; if (side > 0.05) { const h = g.ray(px, py, pz, sx / side, 0, sz / side, side + 0.25); if (h < side + 0.25) { const k = Math.max(0, h - 0.25) / side; sx *= k; sz *= k; } } px += sx; pz += sz; const t = g.ray(px, py, pz, -dx, -dy, -dz, dist + pad), d = t < dist + pad ? Math.max(0.3, t - pad) : dist; this.d = this.d === undefined || d < this.d ? d : this.d + (d - this.d) * 0.16; c.set(px - dx * this.d, py - dy * this.d, pz - dz * this.d); const h = g.height(c.x, c.z, c.y + 0.4) + 0.28; if (c.y < h) c.y = h; if (c.y < 0.35 && g.terrain(c.x, c.z) < 0) c.y = 0.35;
  }
  hit(k) { this.shake = Math.min(7, this.shake + k); }
}
