// 世界和物理：路面不能有看不见的台阶，路网要连通，车和模拟要稳定、够快。
import test from 'node:test';
import assert from 'node:assert/strict';
import { generate, sampleEdge } from '../public/js/sim/world.js';
import { Ground, buildJunctions } from '../public/js/sim/ground.js';
import { Nav } from '../public/js/sim/nav.js';
import { CARS } from '../public/js/sim/cars.js';
import { makeVehicle } from '../public/js/sim/vehicle.js';
import { Game, blankInput } from '../public/js/sim/game.js';

const w = generate(); buildJunctions(w); const g = new Ground(w), nav = new Nav(w), DT = 1 / 60;
test('每条路的路面都平顺', () => {
  const bad = []; for (const e of w.edges) for (const k of [-0.8, -0.4, 0, 0.4, 0.8]) { let py = null, ry = 0; for (let s = 0; s <= e.len; s += 0.5) { const p = sampleEdge(e, s), y = g.height(p.x - p.dz * e.half * k, p.z + p.dx * e.half * k, p.y + 0.9); if (py !== null && Math.abs(y - py - (p.y - ry)) > 0.35) bad.push(`${e.type} ${e.id} s=${s}`); py = y; ry = p.y; } }
  assert.deepEqual(bad, []);
});
test('世界可以重现，任意两个路口都开得到', () => {
  const b = generate(); assert.equal(b.buildings.length, w.buildings.length); assert.deepEqual([...b.H.slice(5e5, 5e5 + 50)], [...w.H.slice(5e5, 5e5 + 50)]);
  const seen = new Set([0]), q = [0]; while (q.length) for (const r of w.nodes[q.pop()].edges) { const e = w.edges[r.e]; for (const k of [e.a, e.b]) if (!seen.has(k)) { seen.add(k); q.push(k); } } assert.equal(seen.size, w.nodes.length);
});
test('每款车：能加速、能刹住、不会自己翻', () => {
  for (const [k, c] of Object.entries(CARS)) { if (!c.wb) continue; const e = w.edges.find((q) => q.type === 'highway' && q.len > 500), p = sampleEdge(e, 60), v = makeVehicle(k, p.x, p.y + 0.3, p.z, Math.atan2(p.dx, p.dz)); v.place(g); v.in.gas = 1; for (let i = 0; i < 360; i++) v.step(1 / 120, g); assert.ok(v.speed > 8, `${k} 只有 ${v.speed}`); v.in.gas = 0; v.in.brake = 1; for (let i = 0; i < 120 * 8 && v.fwd() > 0.8; i++) v.step(1 / 120, g); assert.ok(v.fwd() <= 0.8, k); assert.ok(Math.abs(v.roll) < 0.3 && Number.isFinite(v.x + v.y + v.z), k); }
});
test('一分钟街头模拟：没有坏数值，没有自己出轨的车，平均每帧不到 2 毫秒', () => {
  const G = new Game(w, g, nav, 3), I = blankInput(); G.warm(); let t = 0; for (let i = 0; i < 3600; i++) { const a = performance.now(); G.step(DT, I); t += performance.now() - a; G.ev.length = 0; } assert.ok(t / 3600 < 2, `平均 ${(t / 3600).toFixed(2)} 毫秒`);
  assert.ok(G.cars.length > 30 && G.people.length > 15); for (const v of [...G.cars, ...G.people]) assert.ok(Number.isFinite(v.x + v.y + v.z)); assert.ok(G.cars.filter((v) => v.ai?.cruise && !v.rails).length <= 2);
});
test('通缉：犯事加星，警察会赶来，甩掉后清零', () => {
  const G = new Game(w, g, nav, 4), I = blankInput(); G.warm(); G.god = true; G.police.set(3); let units = 0; for (let i = 0; i < 1500; i++) { G.step(DT, I); units = Math.max(units, G.police.units.length); G.ev.length = 0; } assert.ok(units >= 2); assert.ok(G.police.see, '25 秒内警察应该到场'); G.teleport(-1200, 900); for (let i = 0; i < 60 * 150 && G.police.stars; i++) { G.step(DT, I); G.ev.length = 0; } assert.equal(G.police.stars, 0);
});
test('存档能原样读回', () => { const G = new Game(w, g, nav, 5); G.earn(1234); G.give(2, 90); G.missions.done.add('m1'); const s = JSON.parse(JSON.stringify(G.dump())), H = new Game(w, g, nav, 5); H.load(s); assert.equal(H.money, G.money); assert.ok(H.missions.done.has('m1')); assert.ok(H.me.guns[2]); });
test('下过水再上岸，姿态会恢复成站立', () => { const G = new Game(w, g, nav, 6), I = blankInput(), run = (n) => { for (let i = 0; i < n; i++) { G.step(DT, I); G.ev.length = 0; } }; G.god = true; G.teleport(640, 980); run(120); assert.ok(G.me.swimming && G.me.swim > 0.9); const p = G.road(-300, 300); G.teleport(p.x, p.z); run(60); assert.equal(G.me.swim, 0); assert.ok(Math.abs(G.me.y - g.height(G.me.x, G.me.z)) < 0.05); });
test('子弹打光会换到还有子弹的枪，全打光就收枪', () => { const G = new Game(w, g, nav, 6); G.me.guns = {}; G.give(1, 20); G.give(2, 1); G.me.guns[2] = { clip: 0, ammo: 0 }; G.dry(); assert.equal(G.me.weapon, 1); G.me.guns[1] = { clip: 0, ammo: 0 }; G.dry(); assert.equal(G.me.weapon, 0); });
test('任务车的车头前面不会停着别的车', () => { const G = new Game(w, g, nav, 6), I = blankInput(), p = { ...G.road(-300, 300), h: 0 }; const o = G.missions.spawnCar('swallow', { ...p, z: p.z + 9 }); o.pin = 0; o.mine = false; const v = G.missions.spawnCar('bean', p); assert.ok(o.gone && !v.gone); });
