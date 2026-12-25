import test from 'node:test';
import assert from 'node:assert/strict';
import { Battle, DIRS, FIRE, DASH, POOLS } from '../public/js/sim/battle.js';
import { think } from '../public/js/sim/bot.js';
import { MAPS, W, H, EMPTY, BRICK, STEEL } from '../public/js/sim/maps.js';

const bots = (n, level = 1) => Array.from({ length: n }, (_, i) => ({ id: 'b' + i, name: 'B' + i, color: i, team: i % 2, bot: true, level }));
const run = (w, n, f) => { for (let i = 0; i < n; i++) { f?.(i); w.step(); } };
const arena = (mode = 'ffa', opt = {}) => { // 空场地上的两辆坦克
  const w = new Battle(MAPS[0], { mode, items: false, players: [{ id: 'a', color: 0, team: 0 }, { id: 'b', color: 1, team: 1 }], ...opt });
  w.phase = 'fight'; w.grid.fill(EMPTY); w.version++; w.foesLeft = opt.foes ?? 1; w.foeTimer = 1e9;
  const [a, b] = w.tanks; Object.assign(a, { x: 20, y: 26, dir: 1, inv: 0 }); Object.assign(b, { x: 40, y: 26, dir: 3, inv: 0 }); return [w, a, b];
};

for (const m of MAPS) test(`${m.name}：尺寸正确，所有出生点互相连通`, () => {
  assert.equal(m.rows.length, 13); for (const r of m.rows) assert.match(r, /^[.#@~%\-udlr]{12}$/);
  for (const mode of ['ffa', 'team', 'coop']) { const w = new Battle(m, { mode, players: bots(8) }), spots = new Set(w.spots.map(String)); assert.equal(w.tanks.length, 8); for (const t of w.tanks) assert.ok(spots.has([t.x, t.y].join()), `${mode} ${t.x},${t.y}`); }
});
for (const mode of ['ffa', 'team', 'coop']) for (const m of MAPS) test(`${m.name} ${mode}：电脑对战能打完，坦克不会穿墙`, () => {
  const w = new Battle(m, { mode, players: bots(mode === 'coop' ? 4 : 8, 2), time: 60, seed: 7, stage: 2 }); let n = 0, kills = 0;
  while (w.phase !== 'done' && n++ < 60 * 400) {
    for (const t of w.tanks) if (t.bot) think(w, t); w.step();
    for (const t of w.tanks) if (t.alive) assert.ok(w.fits(t.x, t.y), `${t.id} 在 ${t.x},${t.y}`);
    kills += w.events.filter((e) => e.t === 'boom').length; w.events.length = 0;
  }
  assert.equal(w.phase, 'done'); assert.ok(kills > 4, `只有 ${kills} 次击毁`); assert.equal(w.ranking.length, mode === 'coop' ? 4 : 8);
});
test('移动：撞墙停下、转弯自动对齐、不能互相穿过', () => {
  const [w, a, b] = arena(); a.want = 1; run(w, 200); assert.ok(b.x - a.x >= 3.9 && b.x - a.x < 4.3, `${b.x - a.x}`);
  Object.assign(a, { x: 20.7, y: 26, want: 0 }); run(w, 30); assert.equal(a.x, 20); run(w, 400); assert.equal(a.y, 2);
});
test('开炮：击毁对手，得分并重生；无敌时不受伤；装甲多挨一炮', () => {
  const [w, a, b] = arena(); a.held = FIRE; run(w, 40); assert.ok(!b.alive); assert.equal(a.kills, 1); a.held = 0; run(w, 130); assert.ok(b.alive && b.inv > 0);
  Object.assign(b, { x: 40, y: 26, appear: 0, inv: 5 }); a.held = FIRE; run(w, 60); assert.ok(b.alive); b.inv = 0; b.hp = 2; w.bullets.length = 0; a.reload = 0; a.held = 0; a.edge = FIRE; run(w, 40); assert.ok(b.alive && b.hp === 1);
});
test('砖墙一炮半格；钢墙只有满级火力能打穿；炮弹互相抵消', () => {
  const [w, a, b] = arena(); b.y = 40; for (let y = 24; y < 28; y++) for (let x = 28; x < 32; x++) w.grid[y * W + x] = BRICK;
  const left = (k) => w.grid.filter((c) => c === k).length; a.edge = FIRE; run(w, 40); assert.equal(left(BRICK), 8); a.edge = FIRE; run(w, 40); assert.equal(left(BRICK), 0);
  for (let y = 24; y < 28; y++) for (let x = 28; x < 32; x++) w.grid[y * W + x] = STEEL; a.edge = FIRE; run(w, 40); assert.equal(left(STEEL), 16); a.star = 3; a.edge = FIRE; run(w, 40); assert.equal(left(STEEL), 8);
  const [v, c, d] = arena(); c.edge = d.edge = FIRE; run(v, 60); assert.ok(c.alive && d.alive && !v.bullets.length);
});
test('冲刺有冷却；冰冻时动不了', () => { const [w, a, b] = arena(); b.y = 40; a.want = 1; a.edge = DASH; run(w, 15); assert.ok(a.x > 26); a.edge = DASH; run(w, 5); assert.ok(a.dashCd > 3); a.frozen = 1; const x = a.x; run(w, 30); assert.equal(a.x, x); });
test('每种道具都能捡，效果正确', () => {
  const get = (kind, mode) => { const [w, a, b] = arena(mode); w.bases.forEach((q) => { q.hp = 1; }); if (mode === 'coop') Object.assign(b, { kind: 'basic', team: 1, hp: 1 }); w.items.push({ id: 1, kind, x: a.x, y: a.y, life: 9 }); w.step(); assert.ok(!w.items.length); return [w, a, b]; };
  for (const [m, pool] of Object.entries(POOLS)) for (const k of new Set(pool)) get(k, m);
  assert.equal(get('star', 'ffa')[1].star, 1); assert.equal(get('armor', 'ffa')[1].hp, 2); assert.ok(get('freeze', 'ffa')[2].frozen > 1); assert.equal(get('life', 'coop')[1].lives, 6); assert.ok(!get('bomb', 'coop')[2].alive); const [w] = get('shovel', 'team'); assert.equal(w.bases[0].hp, 2); assert.ok(w.grid.includes(STEEL));
});
test('队友之间不误伤；打掉对方基地就赢；不能误伤自己的基地', () => {
  const [w, a, b] = arena('team', { players: [{ id: 'a', team: 0 }, { id: 'b', team: 0 }, { id: 'c', team: 1 }] }); w.tanks[2].y = 46; a.held = FIRE; run(w, 60); assert.ok(b.alive); b.y = 40; Object.assign(a, { x: 10, dir: 3 }); run(w, 60); assert.equal(w.bases[0].hp, 10);
  Object.assign(a, { x: 84, dir: 1 }); run(w, 60 * 20); assert.equal(w.bases[1].hp, 0); assert.equal(w.winner, 0); assert.equal(w.phase, 'done');
});
test('守卫基地：命用完失败，消灭所有敌人过关，进度带到下一关', () => {
  const [w, a, b] = arena('coop'); for (const t of [a, b]) for (let i = 0; i < 5; i++) { t.alive = true; w.kill(t, null); } run(w, 200); assert.equal(w.winner, 1);
  const [v, c] = arena('coop', { foes: 0 }); c.star = 2; c.lives = 2; run(v, 200); assert.equal(v.winner, 0); const n = new Battle(MAPS[1], { mode: 'coop', stage: 1, players: [{ id: 'a' }], carry: v.carry() }); assert.equal(n.tanks[0].star, 2); assert.equal(n.tanks[0].lives, 3);
});
test('混战：时间到按击毁数排名，平手算平局；有人离开不影响', () => {
  const [w, a, b] = arena(); w.time = 0.5; b.kills = 3; run(w, 240); assert.equal(w.phase, 'done'); assert.equal(w.ranking[0], b); assert.equal(w.winner, b.team); const [v] = arena(); v.time = 0.1; run(v, 240); assert.equal(v.winner, -1); assert.deepEqual(v.ranking.map((t) => t.rank), [1, 1]);
  const [u] = arena(); u.leave('b'); run(u, 200); assert.equal(u.phase, 'done');
});
test('大厅试玩：可以随时加入离开，不会结束', () => { const w = new Battle(MAPS[0], { mode: 'coop', practice: true, players: [] }); w.add({ id: 'a', color: 1 }); run(w, 300); w.tanks[0].want = 0; w.leave('a'); run(w, 300); assert.equal(w.phase, 'fight'); assert.ok(DIRS.length === 4 && H === 52); });
