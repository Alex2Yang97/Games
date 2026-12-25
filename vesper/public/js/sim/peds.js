// 行人：沿人行道散步，遇到车会躲，听到枪声会跑，也有人举手或还手。
import { ROAD, sampleEdge } from './world.js';
import { Actor } from './actor.js';
import { makeLook } from '../render/looks.js';
import { clamp, angDiff } from './rng.js';

const P = {};
export class Peds {
  constructor(game) { this.G = game; this.density = 1; this.tick = 0; }
  spawn(all) {
    const G = this.G, f = G.focus, h = G.hour; let n = 0; for (const p of G.people) if (p.kind === 'ped' && !p.dead) n++; const want = Math.round(38 * this.density * (h > 7 && h < 23 ? 1 : 0.4) * (G.rain > 0.3 ? 0.6 : 1)); if (n >= want) return;
    for (let q = 0; q < (all ? 200 : 4) && n < want; q++) { const a = G.R() * 6.283, d = all ? 10 + G.R() * 110 : 55 + G.R() * 75, x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d, r = G.nav.nearest(x, z, (e) => ROAD[e.type].curb && Math.abs(e.x[e.n >> 1] - x) < 300 && Math.abs(e.z[e.n >> 1] - z) < 300); if (!r || r.d > 26) continue; const e = r.e; if (r.s < e.trimA + 2 || r.s > e.len - e.trimB - 2 || (e.zone !== 'city' && e.zone !== 'beach' && G.R() < 0.55)) continue; const side = G.R() < 0.5 ? 1 : -1, l = side * (e.half + e.sw * (0.35 + G.R() * 0.4)); sampleEdge(e, r.s, P); const px = P.x - P.dz * l, pz = P.z + P.dx * l; if (!all && !G.traffic.hidden(px, pz, 48)) continue; const p = new Actor(px, G.g.height(px, pz, P.y + 1), pz, G.R() * 6, makeLook(G.R, '')); p.walk = { e, side, dir: G.R() < 0.5 ? 1 : -1, s: r.s, l: Math.abs(l) - e.half, pts: [] }; p.pace = 1.15 + G.R() * 0.55; p.nerve = G.R(); if (G.R() < 0.14) { p.idle = 8 + G.R() * 30; p.phone = G.R() < 0.6; } G.people.push(p); n++; }
  }
  plan(p) { // 一段人行道，加上到下一段的转角
    const w = p.walk, G = this.G; let e = w.e; const [ta, tb] = [e.trimA, e.len - e.trimB], end = w.dir > 0 ? tb : ta, L = (e.half + w.l) * w.side; for (let s = w.s + w.dir * 9; w.dir > 0 ? s < end : s > end; s += w.dir * 9) { sampleEdge(e, s, P); w.pts.push([P.x - P.dz * L, P.z + P.dx * L]); }
    sampleEdge(e, end, P); w.pts.push([P.x - P.dz * L, P.z + P.dx * L]); const node = G.w.nodes[w.dir > 0 ? e.b : e.a], N = node.edges, i = N.findIndex((r) => G.w.edges[r.e] === e), r = N[i], sg = r.out ? 1 : -1;
    if (N.length < 2 || G.R() < 0.12) { w.s = end; w.dir *= -1; return; }
    const right = w.side === sg, j = right ? (i + 1) % N.length : (i + N.length - 1) % N.length, c = node.corners[right ? i : j], nr = N[j], e2 = G.w.edges[nr.e]; if (!ROAD[e2.type].curb || !c?.walk) { w.s = end; w.dir *= -1; return; }
    const m = Math.min(0.65, w.l / e.sw); const pts = c.inn.map((q, k) => [q[0] + (c.out[k][0] - q[0]) * m, q[1] + (c.out[k][1] - q[1]) * m]); if (!right) pts.reverse(); w.pts.push(pts[1], pts[3], pts[5]); w.e = e2; w.dir = nr.out ? 1 : -1; w.side = right ? -w.dir : w.dir; w.s = nr.out ? e2.trimA : e2.len - e2.trimB; w.l = m * e2.sw;
  }
  scare(x, z, r, by) { for (const p of this.G.people) { if (p.kind !== 'ped' || p.dead || p.car) continue; const d = Math.hypot(p.x - x, p.z - z); if (d > r) continue; if (p.brave) { p.foe = by; continue; } if (d < 9 && p.nerve < 0.25 && by) { p.cower = 6; p.flee = null; } else { p.flee = { x, z, t: 9 + this.G.R() * 6 }; p.cower = 0; } p.idle = 0; p.phone = false; } }
  update(dt) {
    const G = this.G, f = G.focus, me = G.me; if (++this.tick % 7 === 0) this.spawn();
    for (const p of G.people) {
      if (p.kind !== 'ped' || p.car) continue; const d = Math.hypot(p.x - f.x, p.z - f.z); if (d > 150 || (p.dead && (p.age = (p.age || 0) + dt) > 18 && G.traffic.hidden(p.x, p.z, 25))) { if (!p.pin) p.gone = true; continue; } if (p.dead || p.down) { p.wx = p.wz = 0; continue; }
      if (p.foe) { G.brawl(p, p.foe, dt); if (p.foe.dead || d > 45) p.foe = null; continue; }
      let tx = 0, tz = 0, sp = 0; p.hands += ((p.cower > 0 ? 1 : 0) - p.hands) * Math.min(1, dt * 7);
      if (p.cower > 0) { p.cower -= dt; p.face(Math.atan2(me.x - p.x, me.z - p.z), dt, 6); if (p.cower <= 0) p.flee = { x: me.x, z: me.z, t: 8 }; }
      else if (p.flee) { p.flee.t -= dt; const dx = p.x - p.flee.x, dz = p.z - p.flee.z, l = Math.hypot(dx, dz) || 1; let a = Math.atan2(dx / l, dz / l); if (p.wall > 0) p.veer = (p.veer || (G.R() < 0.5 ? 1 : -1)) * 1; else if (p.veer) p.veer *= 1 - dt * 0.4; a += (p.veer || 0) * 1.25; tx = Math.sin(a); tz = Math.cos(a); sp = 4.4 + p.nerve * 1.4; if (p.flee.t <= 0) { p.flee = null; const r = G.nav.nearest(p.x, p.z, (e) => ROAD[e.type].curb); if (r && r.d < 60) { sampleEdge(r.e, r.s, P); const side = (p.x - P.x) * -P.dz + (p.z - P.z) * P.dx > 0 ? 1 : -1; p.walk = { e: r.e, side, dir: p.walk?.dir || 1, s: clamp(r.s, r.e.trimA + 1, r.e.len - r.e.trimB - 1), l: r.e.sw * 0.5, pts: [] }; } } }
      else if (p.idle > 0) { p.idle -= dt; p.gaze = Math.sin(p.time * 0.5 + p.seed) * 0.5; if (p.idle <= 0) p.phone = false; }
      else if (p.walk) { const w = p.walk; if (!w.pts.length) this.plan(p); const t = w.pts[0]; if (t) { const dx = t[0] - p.x, dz = t[1] - p.z, l = Math.hypot(dx, dz); if (l < 0.9 || (p.late = (p.late || 0) + dt) > 16) { w.pts.shift(); p.late = 0; if (G.R() < 0.015) { p.idle = 5 + G.R() * 9; p.phone = G.R() < 0.5; } } else { tx = dx / l; tz = dz / l; sp = p.pace; if (p.wall > 0) { const q = tx; tx += -tz * 0.9; tz += q * 0.9; } } } }
      // 躲车
      if (this.tick % 2 === p.id % 2) { p.dodge = Math.max(0, (p.dodge || 0) - dt * 2); for (const v of G.cars) { const s = v.speed; if (s < 5) continue; const dx = p.x - v.x, dz = p.z - v.z; if (dx * dx + dz * dz > 700) continue; const vx = v.vx / s, vz = v.vz / s, u = dx * vx + dz * vz, l = -dx * vz + dz * vx; if (u > 0 && u < s * 1.05 + v.hl && Math.abs(l) < v.hw + 0.9 && Math.abs(p.y - v.y) < 2) { p.dodge = 0.5; p.dx = -vz * Math.sign(l || 1); p.dz = vx * Math.sign(l || 1); p.idle = 0; p.phone = false; if (s > 14) p.flee = { x: v.x, z: v.z, t: 4 }; } } }
      if (p.dodge > 0) { tx = p.dx; tz = p.dz; sp = 5.6; } p.wx = tx * sp; p.wz = tz * sp; if (sp) p.face(Math.atan2(tx, tz), dt, sp > 3 ? 12 : 7);
    }
  }
}
