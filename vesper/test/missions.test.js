// 用机器人把整条主线从头打到尾，保证每一步都能触发、都能完成。
import test from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../public/js/sim/world.js';
import { Ground, buildJunctions } from '../public/js/sim/ground.js';
import { Nav } from '../public/js/sim/nav.js';
import { Game, blankInput } from '../public/js/sim/game.js';

const w = generate(); buildJunctions(w); const g = new Ground(w), nav = new Nav(w), DT = 1 / 60;
export function autoplay(G, m, limit = 900) {
  const I = blankInput(), me = G.me, log = []; G.god = true; if (m.at) G.teleport(m.at.x, m.at.z, m.at.y + 0.5); G.missions.start(m); G.missions.retry = null; let t = 0, stuck = 0, last = -1, st = 0, result = null; let px = 0, pz = 0;
  const aimAt = (o, y) => { I.ox = me.x; I.oy = me.y + 1.6; I.oz = me.z; const dx = o.x - I.ox, dy = o.y + y - I.oy, dz = o.z - I.oz, l = Math.hypot(dx, dy, dz); I.dx = dx / l; I.dy = dy / l; I.dz = dz / l; I.camYaw = Math.atan2(dx, dz); I.camPitch = Math.asin(dy / l); I.min = 0.8; };
  while (G.missions.cur && t < limit) {
    const c = G.missions.cur, s = c.m.steps[c.i], T = G.target; if (c.i !== last) { last = c.i; st = 0; stuck = 0; log.push(Object.keys(s)[0]); } st += DT; t += DT; I.gas = I.brake = I.steer = I.hand = I.up = I.down = 0; I.fire = I.fireHit = I.aim = false;
    if (G.cine.on) { I.skip = st > 0.6; G.step(DT, I); I.skip = false; for (const e of G.ev) if (e.t === 'pass') result = 'pass'; G.ev.length = 0; continue; }
    if (s.take) { if (st > 0.5) { const v = c.data.v; me.x = v.x + v.fz * (v.hw + 0.6); me.z = v.z - v.fx * (v.hw + 0.6); me.y = v.y; I.enter = !me.enter; } }
    else if (s.go && typeof s.car === 'string' && me.car !== c.car) { if (me.car) G.leave(); G.seat(me, c.car); }
    else if ((s.go || s.drops || s.race !== undefined) && T) {
      if (G.police.stars && st > 1) G.police.clear(); if (!me.car) { const p = G.road(me.x, me.z), v = G.missions.spawnCar('swallow', p); G.seat(me, v); } const v = me.car; v.hp = 100; if (s.race !== undefined) { if (!v.ai?.race) v.ai = { race: true, path: c.data.r.line, i: 2, off: 0 }; } else if (!v.ai || v.goal !== T) { v.goal = T; v.ai = { path: nav.polyline(nav.route({ x: v.x, z: v.z }, T), 9), i: 0, off: 2.5 }; } const d = Math.hypot(T.x - v.x, T.z - v.z); if (!G.traffic.follow(v, DT, s.race !== undefined ? 33 : 24)) G.traffic.drive(v, T.x, T.z, d < 22 ? 6 : 14, DT); if (d < 16 && s.race === undefined) { G.traffic.drive(v, T.x, T.z, 5, DT); } Object.assign(I, { gas: v.in.gas, brake: v.in.brake, steer: v.in.steer, hand: v.in.hand });
      if (!G.freeze) stuck += DT; if (Math.hypot(v.x - px, v.z - pz) > 25) { px = v.x; pz = v.z; stuck = 0; } if (stuck > 7) { stuck = 0; const q = v.ai.path[Math.min(v.ai.path.length - 1, v.ai.i + 3)]; v.x = q[0]; v.z = q[1]; v.y = q[2] + 0.4; v.vx = v.vz = v.vy = 0; v.pitch = v.roll = 0; }
    } else if (s.fight || s.hold) { if (st < 0.1) { const q = s.fight || s.hold; G.teleport(q.x + 14, q.z + 10, g.height(q.x + 14, q.z + 10, 60)); } if (!me.guns[4]) G.give(4, 999); I.weapon = 4; const foe = G.foes?.[0]; if (foe) { const f = foe; if (st % 0.5 < DT) { /* 绕着目标找一个能打到的位置 */ for (let k = 0; k < 12; k++) { const a = k * 0.52 + st, x = f.x + Math.cos(a) * 4, z = f.z + Math.sin(a) * 4, o = { x, z }; if (g.pushCircle(o, 0.4, f.y + 0.3, f.y + 1.7)) continue; const y = g.height(x, z, f.y + 1), l = Math.hypot(x - f.x, z - f.z); if (Math.abs(y - f.y) < 1.5 && g.ray(x, y + 1.6, z, (f.x - x) / l, -0.1, (f.z - z) / l, l) > l - 0.6) { me.x = x; me.z = z; me.y = y; me.vx = me.vz = me.vy = 0; break; } } } aimAt(f, 1.2); I.aim = I.fire = I.fireHit = true; } }
    else if (s.chase) { if (!me.car) { const p = G.road(me.x, me.z); G.seat(me, G.missions.spawnCar('swallow', p)); } if (st > 6) for (const v of c.data.cars) v.hp = 0; }
    else if (s.act && T) { me.x = T.x + 1.4; me.z = T.z; me.y = g.height(me.x, me.z, T.y + 1); if (me.car) G.leave(true); I.act = st > 0.4; }
    else if (s.fate) { const b = c.data.b; if (b) { me.x = b.x + 1.5; me.z = b.z; me.y = b.y; } I.act = st > 0.5; }
    else if (s.grab) { me.x = T.x; me.z = T.z; me.y = T.y + 0.2; }
    else if (s.lose) { if (st > 1 && st < 1.1) G.teleport(-1200, 900); }
    else if (s.hunt) { const v = c.data.v; if (st > 3) { if (me.car) G.leave(); me.x = v.x + v.fz * 9 - v.fx * 6; me.z = v.z - v.fx * 9 - v.fz * 6; me.y = g.height(me.x, me.z, v.y + 2); me.vy = 0; aimAt(v, 0.9); if (!me.guns[4]) G.give(4, 999); I.weapon = 4; I.aim = I.fire = I.fireHit = true; me.guns[4].ammo = 999; } }
    else if (s.fly || s.land) { const v = me.car; if (!v) { result = '掉出飞机'; break; } const p = s.fly ? { x: T.x, y: T.y, z: T.z } : { x: s.land.x, y: g.height(s.land.x, s.land.z) + 3, z: s.land.z }; const dx = p.x - v.x, dy = p.y - v.y, dz = p.z - v.z, l = Math.hypot(dx, dy, dz) || 1, k = Math.min(1, 40 * DT / l); if (v.power > 0.9) { if (l > 5) { v.x += dx * k; v.y += dy * k; v.z += dz * k; v.vx = v.vz = v.vy = 0; } else I.down = 0.4; } }
    G.step(DT, I); for (const e of G.ev) if (e.t === 'pass' || e.t === 'fail') result = e.t === 'pass' ? 'pass' : e.why; G.ev.length = 0; I.enter = I.act = false;
  }
  return { result: result || '超时', t, log };
}
test('主线十个任务都能完成', () => {
  const G = new Game(w, g, nav, 11), bad = []; G.warm();
  for (const m of G.missions.list) { if (process.env.ONLY && !process.env.ONLY.split(',').includes(m.id)) continue; const r = autoplay(G, m); if (process.env.VERBOSE) console.log(m.id, r.result, r.t.toFixed(0) + 's', r.log.join(' ')); if (r.result !== 'pass') { bad.push(`${m.id} ${r.result}，停在 ${r.log.at(-1)}`); if (G.missions.cur) G.missions.fail('测试中止'); } if (G.me.car) G.leave(); G.police.clear(); for (let i = 0; i < 600 && (G.me.dead || G.fading); i++) G.step(DT, blankInput()); G.ev.length = 0; }
  assert.deepEqual(bad, []); if (!process.env.ONLY) assert.equal(G.missions.done.size, G.missions.list.length);
});
