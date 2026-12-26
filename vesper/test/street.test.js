// 街头玩法：复灯、改装、座驾、收车、技巧连击、测速、随机事件、过场和存档。
import test from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../public/js/sim/world.js';
import { Ground, buildJunctions } from '../public/js/sim/ground.js';
import { Nav } from '../public/js/sim/nav.js';
import { Game, blankInput } from '../public/js/sim/game.js';
import { DISTRICTS, WANTED } from '../public/js/sim/street.js';
import { NOTES } from '../public/js/sim/story.js';

const w = generate(); buildJunctions(w); const g = new Ground(w), nav = new Nav(w), DT = 1 / 60;
const make = (seed = 9) => { const G = new Game(w, g, nav, seed); G.god = true; G.seen = []; return G; };
const run = (G, sec, I = blankInput(), f) => { for (let i = 0; i < sec * 60; i++) { f?.(I, i); G.step(DT, I); G.seen.push(...G.ev); G.ev.length = 0; } };
const drive = (G, type = 'swallow', x = -640, z = 330) => { const p = G.road(x, z), v = G.missions.spawnCar(type, p); G.teleport(p.x, p.z, p.y); G.seat(G.me, v); return v; };
const got = (G, t) => G.seen.filter((e) => e.t === t);

test('点亮街区：扣钱、放镜头、之后每天有灯油钱', () => {
  const G = make(), f = G.street.funds[0]; G.money = f.cost - 1; assert.equal(G.street.fund(f), false); G.money = f.cost + 10; G.teleport(f.x, f.z, f.y); assert.ok(G.street.fund(f)); assert.equal(G.money, 10); assert.ok(G.cine.on); assert.equal(G.street.fund(f), false);
  run(G, 10); assert.equal(G.cine.on, null, '镜头应该自己结束'); assert.equal(got(G, 'relit').length, 1); assert.equal(G.street.marks().length, DISTRICTS.length - 1); G.hour = (G.hour + 3) % 24; run(G, 0.1); assert.ok(G.street.kitty > 0 && G.street.kitty <= G.street.income * 3);
});
test('五个街区的捐灯点都站得到，不在墙里也不在水里', () => { const G = make(); for (const f of G.street.funds) { const o = { x: f.x, z: f.z }; assert.ok(!g.pushCircle(o, 0.35, f.y + 0.3, f.y + 1.7), f.name); assert.ok(f.y > 0.3, f.name); } });
test('改装：一级级加价，性能变好，满级后不再卖', () => {
  const G = make(), v = drive(G), top = v.c.top, acc = v.c.acc; G.money = 1e6; let last = 0; for (let i = 0; i < 3; i++) { const c = G.street.cost(v.type, 'eng'); assert.ok(c > last); last = c; assert.ok(G.street.upgrade('eng')); } assert.equal(G.street.cost(v.type, 'eng'), null); assert.equal(G.street.upgrade('eng'), false); assert.ok(v.c.top > top * 1.1 && v.c.acc > acc * 1.2); assert.equal(v.base.top, top, '原车参数不能被改坏');
});
test('座驾和阿柴的收车清单', () => {
  const G = make(), v = drive(G); G.street.own(v); assert.equal(G.street.ride.type, 'swallow'); assert.equal(G.street.sell(v), false, '完成第五章前不收车'); G.missions.done.add('s5'); const m = G.money; assert.ok(G.street.sell(v)); assert.equal(G.money, m + WANTED.find(([t]) => t === 'swallow')[1]); assert.equal(G.me.car, null); assert.ok(!G.street.garage.some(([t]) => t === 'swallow'));
});
test('技巧连击：倍数会涨，时间到变成钱，撞车清零', () => {
  const G = make(); drive(G); const s = G.style; for (let i = 0; i < 6; i++) s.add('near', 60); assert.equal(s.mult, 3); assert.ok(s.nitro > 0.2); const m = G.money; run(G, 4.2); assert.ok(G.money > m); assert.ok(got(G, 'chain').some((e) => e.pay > 0)); for (let i = 0; i < 6; i++) s.add('drift', 90); s.crash(12); assert.equal(s.score, 0); run(G, 0.1); assert.ok(got(G, 'chain').some((e) => e.lost));
});
test('增压：解锁以后才有用，用了更快、会耗气', () => {
  const go = (on) => { const G = make(), v = drive(G, 'swallow', -1380, 60), I = blankInput(); G.unlock.nitro = on; G.style.nitro = 1; run(G, 2.2, I, (I) => { I.gas = 1; I.boost = true; }); return [v.speed, G.style.nitro]; }; const [a, n] = go(false), [b, k] = go(true); assert.ok(b > a * 1.08, `${a.toFixed(1)} → ${b.toFixed(1)}`); assert.ok(n > 0.9 && k < 0.8);
});
test('测速点按成绩给星，只奖励新拿到的星', () => { const G = make(), q = G.street.traps[0], m = G.money; G.street.rate(q, q.best[1]); assert.equal(G.street.medals, 2); assert.equal(G.money, m + 500); G.street.rate(q, q.best[0]); assert.equal(G.money, m + 500); G.street.rate(q, q.best[2]); assert.equal(G.street.medals, 3); });
test('街头事件：三种都会出现，走远了会收场', () => {
  const G = make(), p = G.road(-640, 330); G.teleport(p.x, p.z, p.y); G.warm(); const seen = new Set(); for (let i = 0; i < 40 && seen.size < 3; i++) { G.street.spawn(); const e = G.street.ev; if (!e) { run(G, 0.3); continue; } seen.add(e.k); run(G, 0.5); G.street.drop(); } assert.equal(seen.size, 3); for (let i = 0; i < 20 && !G.street.ev; i++) G.street.spawn(); assert.ok(G.street.ev); G.teleport(1100, -500); run(G, 0.5); assert.equal(G.street.ev, null);
});
test('过场：能逐句推进也能跳过，枪和操作会还给玩家', () => {
  const G = make(), m = G.missions.list.find((q) => q.id === 's1'); G.give(1, 20); G.me.weapon = 1; G.teleport(m.at.x, m.at.z, m.at.y); G.missions.start(m); assert.ok(G.cine.on); assert.equal(G.me.weapon, 0); const I = blankInput(), i0 = G.cine.on.i; run(G, 0.6); I.act = true; G.step(DT, I); I.act = false; assert.equal(G.cine.on.i, i0 + 1); run(G, 0.6); I.skip = true; G.step(DT, I); assert.equal(G.cine.on, null); assert.equal(G.me.weapon, 1);
});
test('灯笼和纸条一一对应；新进度能存能读', () => {
  assert.equal(NOTES.length, w.lanterns.length); const G = make(), v = drive(G); G.money = 1e6; G.street.upgrade('grip'); G.street.own(v); G.street.lit.add('old'); G.street.rate(G.street.traps[1], 400); G.unlock.nitro = true; const H = make(); H.load(JSON.parse(JSON.stringify(G.dump()))); assert.equal(H.street.tune.swallow.grip, 1); assert.equal(H.street.ride.type, 'swallow'); assert.ok(H.street.lit.has('old')); assert.equal(H.street.medals, 3); assert.ok(H.unlock.nitro);
});
test('旧存档照样能读：钱和灯笼留着，旧任务编号会丢掉', () => { const G = make(), d = JSON.parse(JSON.stringify(G.dump())); for (const k of ['unlock', 'ended', 'choice', 'nitro', 'street']) delete d[k]; d.done = ['m1', 'm2']; d.money = 777; d.found = [1, 2]; const H = make(); H.load(d); assert.equal(H.money, 777); assert.equal(H.found.size, 2); assert.equal(H.missions.done.size, 0); run(H, 0.2); });
test('坐标失效时会自动恢复，不会让游戏停住', () => { const G = make(); G.warm(); run(G, 0.5); const x = G.me.x; G.me.x = NaN; G.people.find((p) => p !== G.me).z = NaN; run(G, 0.5); assert.ok(Math.abs(G.me.x - x) < 5); const v = drive(G); run(G, 0.5); v.y = NaN; v.yaw = NaN; run(G, 0.5); for (const o of [...G.cars, ...G.people]) assert.ok(Number.isFinite(o.x + o.y + o.z)); assert.ok(Number.isFinite(v.yaw)); });
test('任务车掉进水里会被捞回公路', () => { const G = make(), v = drive(G); G.missions.start(G.missions.list[1]); G.cine.end(); G.missions.cur.car = v; G.me.car || G.seat(G.me, v); Object.assign(v, { x: 640, z: 980, y: -0.8, sink: 1.4, rails: null }); run(G, 0.3); assert.ok(got(G, 'refloat').length); assert.ok(v.y > 0.5 && v.sink === 0); });
