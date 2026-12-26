// 过场和剧情人物。这里只管站位、台词、表情和镜头位置，画面由 cam.js 和 view.js 去拍。
import { Actor } from './actor.js';
import { castLook } from '../render/looks.js';
import { clamp, angDiff } from './rng.js';

export const speakTime = (s) => 1.5 + s.length * 0.135;
const FEEL = { smile: [1, 0.45], warm: [0.6, 0.75], sad: [-0.4, 1.1], mad: [-0.3, -0.9], calm: [0.08, 0.3] }; // 嘴角、眉毛
export class Cast { // 剧情人物：平时站在任务起点等玩家，过场时听导演安排
  constructor(game) { this.G = game; this.npc = {}; }
  put(name, x, z, y, yaw) {
    const G = this.G; let a = this.npc[name]; if (!a || a.gone) { const look = castLook(name); if (!look) return null; a = this.npc[name] = new Actor(x, 0, z, yaw, look, 'cast'); a.name = name; a.pin = true; a.h = name === '老鲸' ? 1.1 : name === '莫姨' ? 0.93 : name === '阿柴' ? 0.98 : 0.97; G.people.push(a); }
    a.x = x; a.z = z; a.y = G.g.height(x, z, y + 1.5); a.yaw = a.home = yaw; a.vx = a.vz = a.wx = a.wz = 0; a.on = true; a.kneel = a.hands = 0; return a;
  }
  drop(name) { const a = this.npc[name]; if (a) a.gone = true; delete this.npc[name]; }
  clear() { for (const k of Object.keys(this.npc)) this.drop(k); }
  update(dt) {
    const G = this.G, m = G.me, n = G.missions.nextStory, on = G.missions.cur || G.missions.taxi || G.cine.on; if (n && !on && n.at && !n.at.far && !this.npc[n.who] && Math.hypot(n.at.x - m.x, n.at.z - m.z) < 130) { const a = n.at, s = Math.sin(a.h || 0), c = Math.cos(a.h || 0); this.put(n.who, a.x - s * 0.95, a.z - c * 0.95, a.y, a.h || 0); }
    for (const k in this.npc) { const a = this.npc[k], d = Math.hypot(a.x - m.x, a.z - m.z); if (d > 170 && !a.keep) { this.drop(k); continue; } if (G.cine.on) continue; a.talk = 0; { const w = d < 9 && k !== '老鲸' ? 0.55 : 0; a.smile = (a.smile || 0) + (w - (a.smile || 0)) * Math.min(1, dt * 2); } a.gest = (a.gest || 0) * (1 - dt * 3); a.wx = a.wz = 0; const to = d < 7 ? Math.atan2(m.x - a.x, m.z - a.z) : a.home; if (!a.kneel) a.face(to, dt, 3); a.arms = (a.arms || 0) + ((d > 7 && !a.kneel && k !== '莫姨' ? 1 : 0) - (a.arms || 0)) * Math.min(1, dt * 3); }
  }
}
export class Cine {
  constructor(game) { this.G = game; this.on = null; }
  // 前右坐标换成世界坐标
  local(at, f, r) { const s = Math.sin(at.h), c = Math.cos(at.h); return [at.x + s * f - c * r, at.z + c * f + s * r]; }
  start(s, lines) {
    const G = this.G, m = G.me; if (m.car) G.leave(true); const at = s.at === 'me' ? { x: m.x, z: m.z, y: m.y, h: m.yaw } : { ...s.at }; if (at.y === undefined) at.y = G.g.height(at.x, at.z);
    G.police.clear(); const put = (o, f, r) => { const [x, z] = this.local(at, f, r); const y = G.g.height(x, z, at.y + 1.5); return { x, z, y }; };
    const p = put(m, ...s.me); m.enter = null; m.climb = null; m.down = m.fall = m.tumble = 0; m.vx = m.vy = m.vz = 0; m.x = p.x; m.z = p.z; m.y = p.y; m.on = true; m.aim = m.crouch = 0; m.aiming = false; const cast = {}; for (const k in s.cast) { const q = put(null, ...s.cast[k]); cast[k] = G.cast.put(k, q.x, q.z, q.y, 0); }
    const L = Object.values(cast); for (const a of [m, ...L]) { const o = a === m ? L[0] : m; a.yaw = a.home = s.turn !== undefined && (a === m || s.turn === 0) ? at.h + s.turn : o ? Math.atan2(o.x - a.x, o.z - a.z) : at.h; a.gaze = 0; }
    for (const q of G.people) if (q.kind === 'ped' && Math.hypot(q.x - at.x, q.z - at.z) < 7) q.gone = true; for (const v of G.cars) if (Math.hypot(v.x - at.x, v.z - at.z) < 6 && !v.pin && !v.driver) { v.gone = true; if (v.spot) { v.spot.v = null; v.spot.until = G.time + 200; } }
    if (this.gun === undefined) this.gun = m.weapon; m.weapon = 0; this.on = { s, at, lines, cast, i: -1, t: 0, dur: 0, side: 0 }; G.focus.x = m.x; G.focus.y = m.y; G.focus.z = m.z; if (s.hour !== undefined) G.emit('hour', { h: s.hour }); if (s.lit) { G.lit = true; G.emit('lit'); } G.emit('cut'); G.mood = s.mood || 'home'; this.pick(); this.line();
  }
  who(n) { return n === '岑舟' ? this.G.me : this.on.cast[n]; }
  // 机位在哪一侧更开阔，就一直待在那一侧，不越轴
  pick() { const c = this.on, G = this.G, a = c.at, y = a.y + 1.5; let best = 0, bd = -1; for (const s of [1, -1]) { const x = -Math.cos(a.h) * s, z = Math.sin(a.h) * s, d = G.g.ray(a.x, y, a.z, x, 0, z, 6); if (d > bd + 0.3) { bd = d; best = s; } } c.side = best || 1; }
  line() {
    const c = this.on, G = this.G; c.i++; c.t = 0; if (c.i >= c.lines.length) { this.end(); return; } const [who, text, o = {}] = c.lines[c.i]; c.dur = o.hold || speakTime(text) + (o.slow ? 1.8 : 0); c.sp = this.who(who); c.o = o; G.emit('cap', { who, text: o.mute ? '' : text }); c.shot = this.frame(c, who, o);
  }
  frame(c, who, o) {
    const G = this.G, at = c.at, q = o.cam || c.s.shots?.[c.i], W = (p) => (q.abs ? p : (() => { const [x, z] = this.local(at, p[0], p[1]); return [x, at.y + p[2], z]; })()); if (q) return { p: W(q.a), q: W(q.b || q.a), t: W(q.ta), u: W(q.tb || q.ta), fov: q.fov || 40 };
    const L = Object.values(c.cast), S = this.who(o.on || who) || G.me, O = S === G.me ? L[0] || G.me : G.me; let dx = O.x - S.x, dz = O.z - S.z; const l = Math.hypot(dx, dz) || 1; if (O === S) { dx = Math.sin(S.yaw); dz = Math.cos(S.yaw); } else { dx /= l; dz /= l; } const k = c.side * (S === G.me ? 1 : -1), base = Math.sin(at.h) * dx + Math.cos(at.h) * dz > 0 ? 1 : -1, nx = -Math.cos(at.h) * c.side, nz = Math.sin(at.h) * c.side, mx = (S.x + O.x) / 2, mz = (S.z + O.z) / 2, y = S.y; let r;
    const hs = 1.56 * (S.h || 1) - (S.kneel ? 0.45 : 0); if (c.i === 0 && l > 0.5 && O !== S) r = { p: [mx + nx * 4.6 + dx * 0.9, y + 1.75, mz + nz * 4.6 + dz * 0.9], q: [mx + nx * 3.5 + dx * 0.5, y + 1.6, mz + nz * 3.5 + dz * 0.5], t: [mx, y + 1.22, mz], u: [mx, y + 1.3, mz], fov: 38 };
    else if (c.i % 3 === 1 && O !== S && !o.slow && !o.mute) r = { p: [O.x + dx * 0.95 + nx * 0.62, y + 1.72, O.z + dz * 0.95 + nz * 0.62], q: [O.x + dx * 0.8 + nx * 0.58, y + 1.68, O.z + dz * 0.8 + nz * 0.58], t: [S.x, y + hs - 0.05, S.z], u: [S.x, y + hs, S.z], fov: 33 };
    else { const g = o.slow ? 0.5 : 0.18; r = { p: [S.x + dx * 1.5 + nx * 0.62, y + hs + 0.05, S.z + dz * 1.5 + nz * 0.62], q: [S.x + dx * (1.5 - g) + nx * (0.62 - g * 0.4), y + hs + 0.03, S.z + dz * (1.5 - g) + nz * (0.62 - g * 0.4)], t: [S.x, y + hs - 0.03, S.z], u: [S.x, y + hs, S.z], fov: 30 }; }
    for (const [a, b] of [['p', 't'], ['q', 'u']]) { const P = r[a], T = r[b], X = P[0] - T[0], Y = P[1] - T[1], Z = P[2] - T[2], d = Math.hypot(X, Y, Z), h = G.g.ray(T[0], T[1], T[2], X / d, Y / d, Z / d, d + 0.3); if (h < d + 0.3) { const f = Math.max(0.6, h - 0.3) / d; P[0] = T[0] + X * f; P[1] = T[1] + Y * f; P[2] = T[2] + Z * f; } } return r;
  }
  update(dt, I) {
    const c = this.on, G = this.G, m = G.me; if (!c) return; c.t += dt; m.wx = m.wz = 0; const all = [m, ...Object.values(c.cast)]; for (const a of all) { const on = a === c.sp && c.t < c.dur - 0.9 && !c.o.mute, q = c.t * 9.5; a.talk = on ? clamp(Math.abs(Math.sin(q) * 0.55 + Math.sin(q * 1.73 + 1) * 0.5) * (Math.sin(q * 0.31) > -0.75 ? 1 : 0.1), 0, 1) : (a.talk || 0) * (1 - Math.min(1, dt * 12)); a.gest = (a.gest || 0) + ((on ? 0.75 : 0) - (a.gest || 0)) * Math.min(1, dt * 3); a.arms = (a.arms || 0) * (1 - Math.min(1, dt * 4)); { const f = FEEL[c.o.f || 'calm'], me = a === c.sp || a === c.cast[c.o.on] || c.o.on === '岑舟' && a === m, k = Math.min(1, dt * 2.6); a.smile = (a.smile || 0) + (f[0] * (me ? 1 : 0.45) - (a.smile || 0)) * k; a.brow = (a.brow || 0) + ((me ? f[1] : Math.max(0.3, f[1] * 0.7)) - (a.brow || 0)) * k; } a.nod = c.s.lit && c.i > 0 ? Math.max(-0.75, (a.nod || 0) - dt * 0.5) : c.o.mute && a === m ? Math.min(1, (a.nod || 0) + dt * 0.7) : (a.nod || 0) * (1 - Math.min(1, dt * 3)); }
    if (c.t > 0.3 && (I.enter || I.skip)) { this.end(); return; } if (c.t > c.dur || c.t > 0.3 && (I.act || I.jump || I.fireHit)) this.line();
  }
  end() { const c = this.on, G = this.G; if (!c) return; for (const a of [G.me, ...Object.values(c.cast)]) { a.talk = 0; if (a === G.me) { a.smile = 0; a.brow = undefined; } } if (G.me.guns[this.gun]) G.me.weapon = this.gun; this.gun = undefined; this.on = null; G.mood = null; G.emit('cap', { text: '' }); G.emit('cut', { end: 1 }); }
}
