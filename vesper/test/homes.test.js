// 普通住宅：每间屋子都走得到，敲门、撬锁、翻东西、赶人、报警和买房。
import test from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../public/js/sim/world.js';
import { Ground, buildJunctions } from '../public/js/sim/ground.js';
import { Nav } from '../public/js/sim/nav.js';
import { Game, blankInput } from '../public/js/sim/game.js';

const w = generate(); buildJunctions(w); const g = new Ground(w), nav = new Nav(w), DT = 1 / 60, houses = w.rooms.filter((q) => q.t === 'house');
const make = (hour = 12) => { const G = new Game(w, g, nav, 5); G.hour = hour; G.seen = []; G.missions.done = new Set(G.missions.list.map((m) => m.id)); return G; };
const run = (G, sec, f) => { for (let i = 0; i < sec * 60; i++) { const I = blankInput(); f?.(I, i); G.step(DT, I); G.seen.push(...G.ev); G.ev.length = 0; } }, got = (G, t) => G.seen.filter((e) => e.t === t);
const visit = (G, q, at) => { const p = q[at]; G.teleport(p.x, p.z, q.y); G.me.y = at === 'out' ? G.me.y : q.y; }, plain = (G) => houses.filter((q) => !G.homes.forSale(q));
const people = (q) => (q.crew || []).filter((p) => !p.dead);

test('几百栋房子都能进，从大门走得到每个房间', () => {
  assert.ok(houses.length > 450, String(houses.length)); for (let n = 0; n < houses.length; n += 3) {
    const q = houses[n], S = 0.22, seen = new Set(), Q = [[0, Math.round((q.hd - 0.9) / S)]], at = (i, j) => { const x = i * S, z = j * S; return { x: q.x + x * q.c + z * q.s, z: q.z - x * q.s + z * q.c }; }, key = (i, j) => i * 1000 + j; seen.add(key(...Q[0])); const free = [];
    while (Q.length) { const [i, j] = Q.pop(), p = at(i, j), o = { ...p }; if (Math.abs(i * S) > q.hw || Math.abs(j * S) > q.hd || g.pushCircle(o, 0.3, q.y + 0.3, q.y + 1.75) && Math.hypot(o.x - p.x, o.z - p.z) > 0.05) continue; free.push(p); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!seen.has(key(i + a, j + b))) { seen.add(key(i + a, j + b)); Q.push([i + a, j + b]); } }
    for (const l of [...q.loot, q.till]) assert.ok(free.some((p) => Math.hypot(p.x - l.x, p.z - l.z) < 0.6), `房子 ${q.id} 走不到 ${l.k || '床边'}`);
  }
});
test('锁着的门推不开，撬开以后能走进去', () => {
  const G = make(1), q = plain(G)[10]; visit(G, q, 'out'); run(G, 0.6); assert.ok(q.locked); assert.ok(people(q).some((p) => p.sleep), '夜里应该有人在睡觉'); const yaw = Math.atan2(q.x - q.door.x, q.z - q.door.z), go = (I) => { I.my = 1; I.camYaw = yaw; }; run(G, 2, go); assert.ok(!G.me.room, '门应该挡得住');
  visit(G, q, 'out'); run(G, 4, (I, i) => { I.crouch = true; I.act = i === 60; }); assert.equal(got(G, 'picked').length, 1); assert.ok(!q.locked); run(G, 1.6, (I) => { go(I); I.crouch = true; }); assert.equal(G.me.room, q); assert.ok(people(q).every((p) => p.sleep), '蹲着走不会吵醒人');
});
test('翻抽屉要花时间，每处只有一次，记进存档', () => {
  const G = make(12); let q = plain(G).find((r) => { visit(G, r, 'in'); run(G, 0.6); return !people(r).length; }); assert.ok(q); const l = q.loot.find((o) => o.k === 'tv'), m = G.money; G.teleport(l.x, l.z, q.y); G.me.y = q.y; run(G, 0.3); run(G, 2.2, (I, i) => { I.act = i === 5; }); assert.equal(got(G, 'loot').length, 1); assert.ok(G.money > m); run(G, 2.2, (I, i) => { I.act = i === 5; }); assert.equal(got(G, 'loot').length, 1); const d = JSON.parse(JSON.stringify(G.dump())), B = make(); assert.ok(B.load(d)); assert.ok(B.homes.done.has(q.id + ':tv'));
});
test('赖着不走，住户会报警或者动手', () => { const G = make(19); G.god = true; const q = plain(G).find((r) => { visit(G, r, 'in'); run(G, 0.6); return people(r).length; }); assert.ok(q); run(G, 9); assert.ok(got(G, 'say').some((e) => e.lines[0][0] === '住户')); assert.ok(q.hot || people(q).some((p) => p.foe)); });
test('敲门：有人在家才会请你进去，客人不会被赶', () => { const G = make(19); let ok = false; for (const q of plain(G).slice(0, 60)) { visit(G, q, 'out'); run(G, 0.6); if (!q.nice || !people(q).some((p) => !p.sleep)) continue; run(G, 2.5, (I, i) => { I.act = i === 5; }); assert.ok(q.guest); visit(G, q, 'in'); run(G, 9); assert.ok(!q.hot); ok = true; break; } assert.ok(ok); });
test('买房：钱够才行，买了能在里面休息，读档还在', () => { const G = make(), P = G.free.props.filter((p) => p.t === 'house'); assert.ok(P.length >= 6); const p = P[0]; G.money = p.price - 1; assert.equal(G.free.buy(p.id), false); G.money = p.price; assert.ok(G.free.buy(p.id)); visit(G, p.q, 'till'); run(G, 0.3); run(G, 0.2, (I, i) => { I.act = i === 3; }); assert.equal(got(G, 'sleep').length, 1); const B = make(); B.load(JSON.parse(JSON.stringify(G.dump()))); assert.ok(B.free.own.has(p.id)); });
