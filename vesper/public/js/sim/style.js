// 驾驶技巧：擦身、漂移、飞跃、逆行、极速连成一串，倍数越滚越高；撞了就断。攒下的分变成钱和增压。
import { sampleEdge } from './world.js';
import { clamp } from './rng.js';

const P = {};
export class Style {
  constructor(game) { this.G = game; this.nitro = 0; this.zero(); this.best = 0; }
  zero() { this.score = 0; this.mult = 1; this.t = 0; this.n = 0; this.drift = 0; this.dp = 0; this.opp = 0; this.fast = 0; }
  add(k, pts, v) { this.score += Math.round(pts); this.n++; this.mult = Math.min(8, 1 + Math.floor(this.n / 3)); this.t = 3.6; this.nitro = Math.min(1, this.nitro + pts / 1100); this.G.emit('trick', { k, pts: Math.round(pts), v }); }
  crash(j) { if (j < 6.5 || !this.n) return; const had = this.score * this.mult; this.zero(); if (had > 150) this.G.emit('chain', { lost: true }); }
  bank() { const G = this.G, s = this.score * this.mult; if (s >= 120) { const pay = Math.round(s / 12); this.best = G.stats.style = Math.max(G.stats.style || 0, s); G.earn(pay); G.emit('chain', { score: s, pay }); } this.zero(); }
  update(dt) {
    const G = this.G, m = G.me, v = m.car; if (this.t > 0 && (this.t -= dt) <= 0) this.bank(); if (!v || v.kind || v.hp <= 0 || G.freeze) { if (this.n && !v) this.bank(); return; }
    const sp = v.speed; this.nitro = Math.min(1, this.nitro + dt * 0.012);
    if (!v.air && v.slip > 0.34 && sp > 9 && v.fwd() > 2) { this.drift += dt; this.dp += dt * sp * 4.2; if (this.drift > 0.7) this.t = Math.max(this.t, 1.5); this.dg = 0; } else if (this.drift > 0 && (this.dg = (this.dg || 0) + dt) > 0.28) { if (this.drift > 0.7) this.add('drift', this.dp, this.drift); this.drift = this.dp = 0; }
    if (v.air > 0.35) this.air = v.air; else if (this.air) { if (this.air > 0.75) { G.stats.jump = Math.max(G.stats.jump, this.air); this.add('air', this.air * 160, this.air); } this.air = 0; }
    if (sp > 48) { if ((this.fast += dt) > 1.6) { this.fast = 0; this.add('fast', 60, sp * 3.6); } } else this.fast = 0;
    if (sp > 13) for (const o of G.cars) { if (o === v || o.gone || o.sleep && !o.driver) continue; const dx = o.x - v.x, dz = o.z - v.z; if (dx * dx + dz * dz > 130 || Math.abs(o.y - v.y) > 2) continue; const u = dx * v.fx + dz * v.fz, c = Math.abs(o.fx * v.fx + o.fz * v.fz), gap = Math.abs(-dx * v.fz + dz * v.fx) - v.hw - (o.hw * c + o.hl * (1 - c)), rel = Math.hypot(v.vx - o.vx, v.vz - o.vz); if (Math.abs(u) < 1.6 && gap > -0.1 && gap < 1.05 && rel > 10 && !(o.nm > G.time)) { o.nm = G.time + 2.5; const q = o; G.later(0.35, () => { if (q.hit0 === undefined && v.speed > 8 && !(this.hurt > G.time)) this.add('near', 40 + clamp(1 - gap, 0, 1) * 40 + rel); }); } }
    this.ot = (this.ot || 0) - dt; if (this.ot < 0) { this.ot = 0.3; this.wrong = false; if (sp > 16 && !v.air) { const r = G.nav.nearest(v.x, v.z, (e) => e.type !== 'dirt' && Math.abs(e.x[e.n >> 1] - v.x) < 500 && Math.abs(e.z[e.n >> 1] - v.z) < 500); if (r && r.d < r.e.half) { sampleEdge(r.e, r.s, P); const side = (v.x - P.x) * -P.dz + (v.z - P.z) * P.dx, dir = v.fx * P.dx + v.fz * P.dz; this.wrong = side * dir < -1.2 && Math.abs(dir) > 0.8; } } } if (this.wrong) { if ((this.opp += dt) > 1.5) { this.opp = 0; this.add('wrong', 45 + sp); } } else this.opp = 0;
  }
}
