import test from 'node:test';
import assert from 'node:assert/strict';
import { Mine, HOOK, BOOST, DOCK, FUSE, quota } from '../public/js/sim/mine.js';
import { think } from '../public/js/sim/bot.js';
import { MAPS, W, H, place } from '../public/js/sim/maps.js';

const bots = (n, level = 1) => Array.from({ length: n }, (_, i) => ({ id: 'b' + i, name: 'B' + i, color: i, team: i % 2, bot: true, level }));
const run = (w, n, f) => { for (let i = 0; i < n; i++) { f?.(i); w.step(); } };
const arena = (mode = 'ffa', opt = {}) => { // 没有岩石和矿石的空场地
  const w = new Mine('comb', { mode, events: false, players: [{ id: 'a', color: 0, team: 0 }, { id: 'b', color: 1, team: 1 }], ...opt }); w.phase = 'play'; w.rock.fill(0); w.hard.fill(0); w.ores = []; w.grubs = []; w.stock = 0;
  const [a, b] = w.pods; Object.assign(a, { x: 50, y: 20, a: 0 }); Object.assign(b, { x: 90, y: 55, a: 0 }); return [w, a, b];
};
const has = (w, t) => w.events.some((e) => e.t === t);

for (const m of MAPS) for (const [mode, n] of [['ffa', 2], ['ffa', 5], ['ffa', 8], ['team', 8], ['coop', 3]]) test(`${m.name} ${mode} ${n} 人：公平布置，能打完，数值正常`, () => {
  const w = new Mine(m.id, { mode, players: bots(n, 2), time: 60, seed: 11, stage: 1 }); assert.ok(w.ores.length > 15, `${w.ores.length} 块矿石`);
  if (mode !== 'coop') for (const kind of ['prism', 'sand', 'ember']) { const near = w.docks.map((d) => w.ores.filter((o) => o.kind === kind && Math.hypot(o.x - d.x, o.y - d.y) < 24).length); assert.ok(Math.max(...near) - Math.min(...near) <= 3, `${kind} ${near}`); }
  let i = 0; while (w.phase !== 'done' && i++ < 60 * 120) { for (const p of w.pods) think(w, p); w.step(); for (const o of [...w.pods, ...w.ores]) assert.ok(Number.isFinite(o.x + o.y + o.vx + o.vy) && (o.wild || (o.x >= 0 && o.x <= W && o.y >= 0 && o.y <= H)), `${o.id} ${o.x},${o.y}`); }
  assert.equal(w.phase, 'done'); assert.equal(w.ranking.length, n); assert.ok(w.docks.some((d) => d.score > 10));
});
test('可以朝任意方向钻穿岩层，硬岩更慢，挖开的矿道会留下', () => {
  const speed = (hard) => { const out = []; for (let k = 0; k < 8; k++) { const [w, a] = arena(); w.rock.fill(1); w.hard.fill(hard); Object.assign(a, { x: 64, y: 36 }); const t = (k * Math.PI) / 4; run(w, 60, () => { a.ix = Math.cos(t); a.iy = Math.sin(t); }); out.push(Math.hypot(a.x - 64, a.y - 36)); assert.equal(w.density(64, 36), 0); } return out; };
  const soft = speed(0), hard = speed(1); assert.ok(Math.min(...soft) > 5, `${soft}`); assert.ok(Math.max(...hard) < Math.min(...soft) * 0.75, `${hard}`); assert.ok(Math.min(...hard) > 1);
});
test('放绳钩住矿石拖回船坞得分；越重越慢，浮泡石几乎不拖累', () => {
  const pull = (kind) => { const [w, a] = arena(); const o = w.spawn(kind, 60, 20); a.edge = HOOK; run(w, 30); assert.equal(a.line?.ore, o, kind); const x = a.x; run(w, 90, () => { a.ix = -1; }); return x - a.x; };
  const d = ['bubble', 'prism', 'ember', 'core'].map(pull); assert.deepEqual([...d].sort((x, y) => y - x), d); assert.ok(d[3] > 2);
  const [w, a] = arena(), k = w.docks[0]; Object.assign(a, { x: k.x, y: k.y, a: 0 }); w.spawn('ember', k.x + 12, k.y); a.edge = HOOK; run(w, 20); run(w, 240, () => { a.ix = a.x > k.x ? -0.5 : 0; }); assert.equal(k.score, 7); assert.equal(a.hauls, 1); assert.equal(a.line, null);
});
test('两人合拖星核更快；对手反向拉就是拔河', () => {
  const go = (team, dir) => { const [w, a, b] = arena('team', { players: [{ id: 'a', team: 0 }, { id: 'b', team }] }); const o = w.spawn('core', 70, 30); Object.assign(a, { x: 62, y: 28, a: 0 }); Object.assign(b, { x: 62, y: 32, a: 0 }); a.edge = b.edge = HOOK; run(w, 25); assert.ok(a.line.ore === o && b.line.ore === o); run(w, 120, () => { a.ix = -1; b.ix = dir; }); return 70 - o.x; };
  const both = go(0, -1), alone = go(0, 0), tug = go(1, 1); assert.ok(both > alone && alone > tug, `${both} ${alone} ${tug}`); assert.ok(Math.abs(tug) < 3);
  const [w, a, b] = arena(); w.spawn('core', 70, 30); Object.assign(a, { x: 62, y: 30, a: 0 }); Object.assign(b, { x: 78, y: 30, a: Math.PI }); a.edge = b.edge = HOOK; run(w, 60 * 4); assert.ok(a.line && b.line); run(w, 90); assert.ok(!a.line || !b.line, '僵持太久绳子会断');
});
test('钩住对手或冲刺撞上都会让对方松手；冲刺能切断绳子；队友不受影响', () => {
  const [w, a, b] = arena(); w.spawn('prism', 70, 20); Object.assign(b, { x: 62, y: 20, a: 0 }); b.edge = HOOK; run(w, 20); assert.ok(b.line.ore); a.edge = HOOK; a.a = 0; run(w, 20); assert.ok(b.stun > 0 && !b.line);
  const [v, c, d] = arena(); Object.assign(d, { x: 58, y: 20 }); c.edge = BOOST; run(v, 15); assert.ok(d.stun > 0); assert.ok(c.cd > 2);
  const [u, e, f] = arena(); u.spawn('prism', 60, 35); Object.assign(f, { x: 60, y: 25, a: Math.PI / 2 }); f.edge = HOOK; run(u, 50); assert.ok(f.line.ore); Object.assign(e, { x: 54, y: f.y + 4.4, a: 0 }); e.edge = BOOST; run(u, 15); assert.ok(!f.line && !f.stun && has(u, 'cut'));
  const [z, g, i] = arena('team', { players: [{ id: 'a', team: 0 }, { id: 'b', team: 0 }] }); Object.assign(i, { x: 58, y: 20 }); g.edge = BOOST; run(z, 15); assert.equal(i.stun, 0);
});
test('雷果：钩住后点燃，到时爆炸；进了船坞扣分但不会扣成负数', () => {
  const [w, a] = arena(); w.spawn('boom', 58, 20); a.edge = HOOK; run(w, 20); assert.ok(a.line.ore.fuse > 3); run(w, FUSE * 60); assert.ok(has(w, 'blast') && a.stun > 0 && !w.ores.length);
  for (const [have, left] of [[20, 14], [2, 0]]) { const [v] = arena(), d = v.docks[1]; d.score = have; v.spawn('boom', d.x, d.y); v.step(); assert.equal(d.score, left); }
});
test('盲盒岩 1–12 分；最后 30 秒翻倍；陨石补充矿石和岩层', () => {
  const [w] = arena(); for (let i = 0; i < 60; i++) { const o = w.spawn('geode', 30, 30); assert.ok(o.v >= 1 && o.v <= 12); } w.ores = []; w.time = 29; w.step(); assert.ok(w.rush); const d = w.docks[0]; w.spawn('prism', d.x, d.y); w.step(); assert.equal(d.score, 6);
  w.shower(); const n = w.ores.length; assert.ok(n > 0); run(w, 100); assert.ok(has(w, 'land')); assert.ok(w.rock.some((x) => x > 0.5));
});
test('彗星横穿矿区，钩住后就能拖走', () => { const [w, a] = arena(); w.spawn('comet', 1, 20, { vx: 17, vy: 0, wild: true }); run(w, 60 * 9); assert.equal(w.ores.length, 0); const o = w.spawn('comet', 60, 20, { vx: 0, vy: 0, wild: true }); a.edge = HOOK; run(w, 20); assert.equal(a.line.ore, o); assert.equal(o.wild, false); });
test('合力赶工：达标过关，超时失败；噬矿虫会吃矿，撞一下就松口', () => {
  const [w, a] = arena('coop'); assert.ok(quota(1, 2) > quota(0, 2)); w.docks[0].score = w.quota; run(w, 200); assert.equal(w.winner, 0); const [v] = arena('coop'); v.time = 0.1; run(v, 200); assert.equal(v.winner, 1); assert.equal(v.phase, 'done');
  const g = () => ({ id: 'g', x: 30, y: 20, vx: 0, vy: 0, a: 0, stun: 0, rest: 0, eat: 0, prey: null }); const [u] = arena('coop'); u.grubs = [g()]; u.spawn('prism', 34, 20); run(u, 60 * 6); assert.ok(has(u, 'eaten'));
  const [z, c] = arena('coop'); z.grubs = [g()]; z.spawn('prism', 34, 20); run(z, 90); assert.ok(z.grubs[0].eat > 0); Object.assign(c, { x: 24, y: 20, a: 0 }); c.edge = BOOST; run(z, 12); assert.ok(z.grubs[0].stun > 3); assert.equal(a.stun, 0);
});
test('平局并列；有人中途离开不出错；大厅试玩不会结束', () => {
  const [w, a, b] = arena(); w.docks[0].score = w.docks[1].score = 5; w.time = 0.05; run(w, 200); assert.equal(w.winner, -1); assert.deepEqual(w.ranking.map((p) => p.rank), [1, 1]);
  const [v, c, d] = arena(); v.spawn('prism', 60, 20); c.edge = HOOK; run(v, 20); v.leave('a'); run(v, 60); assert.deepEqual(v.pods, [d]); const p = new Mine('rings', { practice: true, players: [] }); p.add({ id: 'x', color: 1 }); run(p, 600); assert.equal(p.phase, 'play'); assert.ok(a && b && DOCK && place(0, 0)[0] === W / 2);
});
