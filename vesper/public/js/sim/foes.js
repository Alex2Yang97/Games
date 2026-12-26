// 鲸帮：会找掩体、探头射击、被打中会踉跄的枪手，还有追车和增援车。
import { Actor, GUNS } from './actor.js';
import { makeVehicle } from './vehicle.js';
import { makeLook, castLook } from '../render/looks.js';
import { sampleEdge } from './world.js';
import { clamp, angDiff } from './rng.js';

const P = {}, DARK = ['#26282d', '#2b2433', '#1f2a2e'];
export class Foes {
  constructor(game) { this.G = game; }
  man(x, z, y, w, ents) { const G = this.G, o = { x, z }; G.g.pushCircle(o, 0.5, y + 0.3, y + 1.7); const c = new Actor(o.x, G.g.height(o.x, o.z, y + 1.2), o.z, G.R() * 6, makeLook(G.R, 'gang'), 'gang'); c.weapon = w; c.hp = 85; c.pin = true; G.people.push(c); ents?.push(c); return c; }
  // 站位优先放在掩体旁边；mad 表示一出场就知道你在哪
  squad(p, n, guns, boss, ents, far = 0, mad) {
    const G = this.G, out = [], S = this.spots(p, 26).filter((q) => Math.hypot(q.x - p.x, q.z - p.z) > 4); for (let i = 0; i < n; i++) {
      let x, z; if (S.length && !far) { const k = Math.floor(G.R() * S.length), q = S.splice(k, 1)[0]; x = q.x; z = q.z; for (let j = S.length - 1; j >= 0; j--) if (Math.hypot(S[j].x - x, S[j].z - z) < 3) S.splice(j, 1); } else { const a = i / n * 6.283 + G.R() * 0.5, r = far || 6 + (i % 3) * 5; x = p.x + Math.cos(a) * r; z = p.z + Math.sin(a) * r; }
      const c = this.man(x, z, p.y, guns[i % guns.length], ents); if (mad) c.mad = c.told = true; if (boss && !i) { c.hp = 420; c.boss = true; c.weapon = 4; c.look = castLook('老鲸') || c.look; c.name = '老鲸'; c.h = 1.1; } out.push(c); }
    return out;
  }
  // 掩体点：每个盒子和停着的车，四个角各给两个藏身处，外加一个探头位置
  spots(p, r) {
    const G = this.G, L = [], add = (b, hw, hd, c, s, low, car) => { for (const sx of [1, -1]) for (const sz of [1, -1]) for (const k of [0, 1]) { const lx = k ? sx * (hw + 0.62) : sx * Math.max(0.3, hw - 0.5), lz = k ? sz * Math.max(0.3, hd - 0.5) : sz * (hd + 0.62), px = k ? sx * (hw + 0.62) : sx * (hw + 0.75), pz = k ? sz * (hd + 0.75) : sz * (hd + 0.62), W = (a, d) => [b.x + a * c + d * s, b.z - a * s + d * c], [x, z] = W(lx, lz), [ex, ez] = W(px, pz); if (Math.hypot(x - p.x, z - p.z) > r) continue; const o = { x, z }; if (G.g.pushCircle(o, 0.34, p.y + 0.3, p.y + 1.7)) continue; L.push({ x, z, ex, ez, low, car, cx: b.x, cz: b.z }); } };
    G.g.near(p.x, p.z, r, (b) => { const h = b.y1 - p.y; if (h < 0.8 || b.y0 > p.y + 0.6 || Math.min(b.hw, b.hd) < 0.25) return; add(b, b.hw, b.hd, b.c, b.s, h < 1.7); }); for (const v of G.cars) if (v.c.wb && v.speed < 0.6 && !v.driver && Math.hypot(v.x - p.x, v.z - p.z) < r) add(v, v.hw, v.hl, Math.cos(v.yaw), Math.sin(v.yaw), true, true); return L;
  }
  shield(q, m, y) { const dx = m.x - q.x, dz = m.z - q.z, l = Math.hypot(dx, dz) || 1; if (q.car) return ((q.cx - q.x) * dx + (q.cz - q.z) * dz) / l > 0.45; return this.G.g.ray(q.x, y + (q.low ? 0.7 : 1.3), q.z, dx / l, 0, dz / l, l) < Math.min(4, l - 1); }
  pick(c, m) {
    const G = this.G, L = this.spots({ x: c.x, y: c.y, z: c.z }, 17), want = c.weapon === 3 ? 9 : 17, C = []; for (const q of L) { const d = Math.hypot(q.x - m.x, q.z - m.z); if (d < 5 || d > 46) continue; let busy = false; for (const o of G.people) if (o !== c && o.cover && !o.dead && Math.hypot(o.cover.x - q.x, o.cover.z - q.z) < 1.6) { busy = true; break; } if (!busy) C.push([Math.hypot(q.x - c.x, q.z - c.z) + Math.abs(d - want) * 0.55 + G.R() * 3, q]); }
    C.sort((a, b) => a[0] - b[0]); for (let i = 0; i < Math.min(9, C.length); i++) if (this.shield(C[i][1], m, c.y)) return C[i][1]; return null;
  }
  sight(c, m) { const G = this.G, dx = m.x - c.x, dz = m.z - c.z, d = Math.hypot(dx, dz), h = 1.6 - (c.crouch || 0) * 0.45, l = Math.hypot(dx, m.y + 1.1 - c.y - h, dz) || 1; return d < 78 && G.g.ray(c.x, c.y + h, c.z, dx / l, (m.y + 1.1 - c.y - h) / l, dz / l, l, true) > l - 1; }
  update(dt) { const G = this.G; for (const c of G.people) if (c.kind === 'gang') { this.foot(c, dt); if (c.mad && !c.cover && !c.dead && !c.down && !G.me.dead) { const w = G.indoor.way(c, G.me.x, G.me.z, G.me.y); if (w && (!c.see || Math.hypot(c.x - G.me.x, c.z - G.me.z) > 14)) { const a = Math.atan2(w.x - c.x, w.z - c.z); c.wx = Math.sin(a) * 4; c.wz = Math.cos(a) * 4; } } } for (const v of G.cars) if (v.foe) this.drive(v, dt); }
  foot(c, dt) {
    const G = this.G, m = G.me; c.stag = Math.max(0, (c.stag || 0) - dt); if (c.dead) { c.wx = c.wz = 0; c.cover = null; c.age = (c.age || 0) + dt; if (c.age > 40) c.gone = true; return; } if (c.down) { c.wx = c.wz = 0; return; }
    if (c.yield) { c.wx = c.wz = 0; c.aim *= 1 - dt * 5; c.kneel = Math.min(1, (c.kneel || 0) + dt * 2.5); c.hands = 1; c.crouch = 0; c.face(Math.atan2(m.x - c.x, m.z - c.z), dt, 3); return; }
    const dx = m.x - c.x, dz = m.z - c.z, d = Math.hypot(dx, dz), to = Math.atan2(dx, dz); if ((c.eye = (c.eye || G.R() * 0.3) - dt) < 0) { c.eye = 0.3; c.see = this.sight(c, m); if (c.see && d < 44 || c.hp < 85) c.mad = true; } c.wx = c.wz = 0;
    if (!c.mad || m.dead || G.cine.on) { c.aim *= 1 - dt * 3; c.crouch *= 1 - dt * 4; if (!c.mad && !m.dead) { c.post = (c.post || G.R() * 6) - dt; if (c.post < 0) { c.post = 4 + G.R() * 6; c.hd = c.yaw + (G.R() - 0.5) * 3; } if (c.hd !== undefined) c.face(c.hd, dt, 2); } return; }
    if (!c.told) { c.told = true; G.emit('yell', { x: c.x, y: c.y, z: c.z }); for (const q of G.people) if (q.kind === 'gang' && Math.hypot(q.x - c.x, q.z - c.z) < 34) q.mad = true; }
    c.pitch = clamp(Math.atan2(m.y - c.y, d), -0.8, 0.8); if (c.stag > 0) { c.aim *= 1 - dt * 6; return; }
    // 决策：先找掩体；藏一会儿、探头打几枪、再缩回去。被绕后就换地方
    c.think = (c.think ?? G.R() * 0.4) - dt; const q = c.cover; if (c.think < 0) { c.think = 0.5 + G.R() * 0.3; if (!q || c.held > 9 || (c.mode === 'hide' && !this.shield(q, m, c.y)) || Math.hypot(q.x - m.x, q.z - m.z) < 4.5) { const n = this.pick(c, m); if (n !== q) { c.cover = n; c.mode = 'run'; c.held = 0; c.mt = 0; } } }
    let sp = 0, a = to, face = to, aim = 0; c.held = (c.held || 0) + dt; c.mt = (c.mt || 0) + dt;
    if (c.cover) {
      const k = c.cover, gx = c.mode === 'peek' && !k.low ? k.ex : k.x, gz = c.mode === 'peek' && !k.low ? k.ez : k.z, ux = gx - c.x, uz = gz - c.z, u = Math.hypot(ux, uz); if (u > 0.35) { a = Math.atan2(ux, uz); sp = c.mode === 'run' ? 5 : 2.6; if (c.mode === 'run' && u > 3) { face = a; if (c.mt > 5 || c.wall > 0 && c.mt > 2.5) { c.cover = null; } } } else if (c.mode === 'run') { c.mode = 'hide'; c.mt = 0; c.wait = 0.4 + G.R() * 1.1; }
      if (c.mode === 'hide') { c.crouch += (1 - c.crouch) * Math.min(1, dt * 8); if (c.mt > c.wait) { c.mode = 'peek'; c.mt = 0; c.wait = 1.4 + G.R() * 1.4; } } else c.crouch += ((c.mode === 'peek' && k.low ? 0 : 0) - c.crouch) * Math.min(1, dt * 8); if (c.mode === 'peek') { aim = 1; if (c.mt > c.wait) { c.mode = 'hide'; c.mt = 0; c.wait = 0.8 + G.R() * 1.5; } }
      if (c.mode === 'run' && u < 9) aim = 0.5;
    } else { c.crouch *= 1 - dt * 5; const want = c.weapon === 3 ? 8 : 13 + c.id % 3 * 4; aim = c.see ? 1 : 0; if (d > want || !c.see) { a = to + (c.wall > 0 ? (c.id % 2 ? 1.2 : -1.2) : 0); sp = c.see ? 2.8 : 4.8; } else { const s = Math.sin(c.time * 0.6 + c.seed) > 0 ? 1 : -1; a = to + 1.57 * s; sp = 1.5; } }
    c.wx = Math.sin(a) * sp; c.wz = Math.cos(a) * sp; c.face(face, dt, 9); c.aim += ((c.see || aim === 1 ? aim : 0) - c.aim) * Math.min(1, dt * 7);
    if (c.see && c.aim > 0.75 && c.cool <= 0 && d < 72 && Math.abs(angDiff(c.yaw, to)) < 0.4) { c.n = (c.n || 0) + 1; const w = GUNS[c.weapon]; c.cool = w.auto && c.n % 5 ? 0.12 : 0.6 + G.R() * 0.7; c.kick = 1; G.npcShot(c, c.x + Math.sin(c.yaw) * 0.7, c.y + 1.42 - c.crouch * 0.35, c.z + Math.cos(c.yaw) * 0.7, m, 0.34, c.weapon === 3 ? 12 : c.boss ? 8 : 5, c.weapon); }
  }
  // ---- 车 ----
  car(type, min = 95, max = 190, at = this.G.me) { // 在看不见的路上放一辆朝目标开的车
    const G = this.G, m = G.me; for (let q = 0; q < 26; q++) { const a = G.R() * 6.283, d = min + G.R() * (max - min), x = at.x + Math.cos(a) * d + m.vx * (at === m ? 2 : 0), z = at.z + Math.sin(a) * d + m.vz * (at === m ? 2 : 0), r = G.nav.nearest(x, z, (e) => Math.abs(e.x[e.n >> 1] - x) < 500 && Math.abs(e.z[e.n >> 1] - z) < 500); if (!r || r.d > 70) continue; sampleEdge(r.e, r.s, P); if (Math.hypot(P.x - at.x, P.z - at.z) > max + 60 || (!G.traffic.hidden(P.x, P.z, 80) && q < 20) || G.cars.some((c) => Math.hypot(c.x - P.x, c.z - P.z) < 8)) continue; const to = Math.atan2(at.x - P.x, at.z - P.z), h = Math.atan2(P.dx, P.dz), yaw = Math.abs(angDiff(h, to)) < 1.57 ? h : h + Math.PI, v = makeVehicle(type, P.x - Math.cos(yaw) * 2, P.y + 0.2, P.z + Math.sin(yaw) * 2, yaw, G.R.pick(DARK)); v.place(G.g); v.driver = { npc: true, gang: true }; v.ai = { off: 2, t: 0 }; v.vx = Math.sin(yaw) * 13; v.vz = Math.cos(yaw) * 13; v.pin = 1; v.foe = { t: 0, shoot: 2 + G.R() * 2 }; G.cars.push(v); return v; }
    return null;
  }
  van(p, n, guns, ents, out) { // 增援开车来，停下后跳下来找掩体
    let left = n, k = 0; while (left > 0 && k < 3) { const v = this.car(k % 2 ? 'adagio' : 'rhino', 70, 170, p); if (!v) break; const crew = Math.min(4, left); v.foe = { t: 0, drop: p, crew, guns: guns.slice(k), ents, out }; v.mine = true; ents.push(v); left -= crew; k++; } if (left > 0) { if (!k) return null; out.push(...this.squad(p, left, guns, 0, ents, 34, true)); } return true;
  }
  pending() { return this.G.cars.some((v) => v.foe?.drop && !v.gone); }
  drive(v, dt) {
    const G = this.G, m = G.me, f = v.foe; if (v.hp <= 8 && !f.drop || v.gone) { v.in.gas = 0; return; } f.t += dt; f.path = (f.path || 0) - dt;
    if (f.drop) { // 开到附近下车
      const p = f.drop, d = Math.hypot(v.x - p.x, v.z - p.z); if (f.t > 0.5 && (d < 21 || f.t > 17 || v.hp <= 8 || (d < 48 && v.speed < 1 && f.t > 5))) { v.in.gas = 0; v.in.steer = 0; v.in.brake = v.fwd() > 0.5 ? 1 : 0; v.in.hand = 1; if (v.speed < 2.5 || f.t > 20) { const near = d < 62; for (let i = 0; i < f.crew; i++) { const s = i % 2 ? -1 : 1, x = near ? v.x + v.fz * s * (v.hw + 0.7) - v.fx * (i > 1 ? 1.2 : -0.4) : p.x + Math.cos(i * 1.7) * 33, z = near ? v.z - v.fx * s * (v.hw + 0.7) - v.fz * (i > 1 ? 1.2 : -0.4) : p.z + Math.sin(i * 1.7) * 33, c = this.man(x, z, near ? v.y : p.y, f.guns[i % f.guns.length], f.ents); c.yaw = v.yaw; c.mad = c.told = true; c.think = i * 0.12; f.out.push(c); } v.driver = null; v.ai = null; v.foe = null; v.in.brake = 0; G.emit('door', { x: v.x, y: v.y, z: v.z }); } return; }
      if (d > 45 && (f.path < 0 || !v.ai.path)) { f.path = 5; v.ai.path = G.nav.polyline(G.nav.route({ x: v.x, z: v.z }, p), 9); v.ai.i = 0; } if (d <= 45 || !G.traffic.follow(v, dt, 21)) G.traffic.drive(v, p.x, p.z, d < 34 ? 8 : 14, dt); return;
    }
    const d = Math.hypot(m.x - v.x, m.z - v.z), ms = Math.hypot(m.vx, m.vz); if (d > 270) { v.gone = true; return; }
    if (d > 48 || Math.abs(m.y - v.y) > 6) { if (f.path < 0 || !v.ai.path) { f.path = 1.6 + G.R(); v.ai.path = G.nav.polyline(G.nav.route({ x: v.x, z: v.z }, { x: m.x + m.vx * 1.2, z: m.z + m.vz * 1.2 }), 9); v.ai.i = 0; } if (!G.traffic.follow(v, dt, Math.min(v.c.top, Math.max(24, ms + 7)))) G.traffic.drive(v, m.x, m.z, 16, dt); }
    else { const k = clamp(d / 34, 0.1, 1), j = ((v.id % 3) - 1) * 2.6; G.traffic.drive(v, m.x + m.vx * k - m.fz2 * j, m.z + m.vz * k + m.fx2 * j, clamp(ms + 5 + d * 0.13, 8, v.c.top), dt); }
    if (d < 38 && (f.shoot -= dt) < 0) { f.n = (f.n || 0) + 1; f.shoot = f.n % 4 ? 0.14 : 1.5 + G.R(); G.npcShot(v, v.x, v.y + 1.1, v.z, m, 0.26, 5, 2); }
  }
}
