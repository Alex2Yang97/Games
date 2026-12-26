import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack, gap, SHOULDER } from '../public/js/sim/track.js';
import { TRACKS, mirror } from '../public/js/sim/tracks.js';
import { Race, ITEMS } from '../public/js/sim/race.js';

const bots = (n) => Array.from({ length: n }, (_, i) => ({ id: 'b' + i, name: 'b' + i, bot: true, skill: 0.94 + 0.01 * i }));
const run = (r, sec, each) => { for (let i = 0; i < sec * 120 && r.phase !== 'done'; i++) { each?.(r); r.step(); } };

for (const def of TRACKS) {
  test(`${def.name}：几何没有打折或自交`, () => {
    const T = buildTrack(def);
    assert.ok(Math.max(...T.k.map(Math.abs)) < 1 / (T.half + SHOULDER + 1.5), '弯角过急');
    // 除了路口和立交附近，两段路之间必须留出护栏的空间
    const near = (s, c) => Math.abs(gap(s, c, T.length)) < 48;
    for (let i = 0; i < T.N; i++) for (let j = i + 1; j < T.N; j++) if (Math.min(j - i, T.N - j + i) * T.step > 65 && !T.crossings.some((c) => (near(i * T.step, c.a) && near(j * T.step, c.b)) || (near(i * T.step, c.b) && near(j * T.step, c.a)))) assert.ok(Math.hypot(T.x[i] - T.x[j], T.z[i] - T.z[j]) > 2 * (T.half + SHOULDER) + 3, '赛道两段靠得太近');
    for (const c of T.crossings) { const dy = Math.abs(T.at(c.a).y - T.at(c.b).y); assert.ok(dy < 0.2 || dy > 6.5, `交叉处高差 ${dy.toFixed(1)}m 不上不下`); if (!c.level) assert.ok(T.over[Math.round((c.up ? c.b : c.a) / T.step) % T.N], '立交上层没有标成桥'); for (const q of [...T.boxes, ...T.hazards, ...T.ramps]) assert.ok(!c.level || !T.inCrossing(q.s, 15), '路口里有东西'); }
    assert.ok(T.length > 450 && T.length < 720, `长度 ${T.length | 0}m`);
    for (let i = 0; i < T.N; i++) assert.ok(Math.abs(T.y[(i + 1) % T.N] - T.y[i]) / T.step < 0.2, '坡太陡');
    for (const r of T.ramps) for (let a = 0; a < 36; a += 3) assert.ok(Math.abs(T.at(r.s + a).k) < 0.04, `坡道后面 ${a}m 弯太急`);
    for (const q of [...T.ramps, ...T.hazards, ...T.patches]) { const b = gap(q.s + (q.len || 0), 0, T.length); assert.ok(b < -48 || b > 8, '发车区里有障碍'); }
    const o = T.locate(T.at(100).x + T.at(100).nx * 3, T.at(100).z + T.at(100).nz * 3, 98);
    assert.ok(Math.abs(o.s - 100) < 1 && Math.abs(o.d - 3) < 0.2);
  });
  test(`${def.name}：8 辆车多组随机种子都能跑完，状态始终正常`, () => {
    for (let seed = 1; seed <= 3; seed++) {
      const T = buildTrack(def), r = new Race(T, bots(8), { laps: 5, seed }), n = {};
      let met = 0, ticks = 0; run(r, 420, () => { if (ticks++ % 24 === 0) for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) if ((r.cars[i].x - r.cars[j].x) ** 2 + (r.cars[i].z - r.cars[j].z) ** 2 < 225) met++;  for (const e of r.events.splice(0)) n[e.type] = (n[e.type] || 0) + 1; for (const c of r.cars) if (!Number.isFinite(c.x + c.y + c.z + c.vf + c.total) || Math.abs(c.d) > T.half + SHOULDER) throw new Error('车跑飞了'); });
      const res = r.results();
      if (seed === 1) console.log(def.id, `近身 ${(met / (ticks / 24)).toFixed(1)}`, res.map((x) => x.time?.toFixed(1) ?? 'DNF').join(' '), JSON.stringify(n));
      assert.equal(r.phase, 'done');
      assert.ok(res.filter((x) => x.time !== null).length >= 7, '太多车没完赛');
      assert.equal(new Set(res.map((x) => x.id)).size, 8);
      assert.equal(res.filter((x) => x.fastest).length, 1);
    }
  });
}
// 在曼哈顿的长直道上发车，专测操控手感
const solo = (n = 1) => { const T = buildTrack(TRACKS.find((x) => x.id === 'manhattan')), r = new Race(T, Array.from({ length: n }, (_, i) => ({ id: 'p' + i })), {}); r.phase = 'race'; r.cars.forEach((c, i) => { const s = T.length * 0.2 - i * 5, p = T.at(s); Object.assign(c, { s, d: 0, x: p.x, y: p.y, z: p.z, px: p.x, pz: p.z, yaw: Math.atan2(p.tx, p.tz), total: s }); }); return r; };

for (const def of TRACKS) test(`${def.name}：镜像赛道同样能跑完`, () => { const r = new Race(buildTrack(mirror(def)), bots(6), { laps: 2, seed: 3 }); run(r, 300, () => { r.events.length = 0; }); assert.ok(r.results().filter((x) => x.time !== null).length >= 5); });

test('左右转方向正确，右打方向 d 变大', () => { const r = solo(), c = r.cars[0]; c.in.gas = true; run(r, 1.5); const d = c.d; c.in.steer = 1; run(r, 0.7); assert.ok(c.d > d + 0.5); });
test('刹车能停住，再按就倒车', () => { const r = solo(), c = r.cars[0]; c.in.gas = true; run(r, 1.5); assert.ok(c.vf > 20); c.in.gas = false; c.in.brake = true; run(r, 1); assert.ok(c.vf < 1); run(r, 1); assert.ok(c.vf < -4); });
test('漂移后松开刹车会喷射', () => { const r = solo(), c = r.cars[0]; c.in.gas = true; run(r, 1.8); c.in.steer = 1; c.in.brake = true; run(r, 0.8); assert.ok(c.drift === 1); c.in.brake = false; r.step(); assert.ok(c.boost > 0.5); });
test('漂移按转过的角度蓄力：直线上晃方向攒不出喷射，绕大弯能到三级', () => {
  const r = solo(), c = r.cars[0]; c.in.gas = true; run(r, 1.8); c.in.brake = true; let n = 0; run(r, 0.9, () => { c.in.steer = n++ < 6 ? 1 : -0.57; }); c.in.brake = false; r.events.length = 0; r.step(); assert.ok(!r.events.some((e) => e.type === 'driftboost'));
  const T = buildTrack(TRACKS.find((x) => x.id === 'sandiego')), q = new Race(T, [{ id: 'a', bot: true, skill: 1 }], { laps: 3 }); let top = 0; run(q, 60, () => { for (const e of q.events.splice(0)) if (e.type === 'charge') top = Math.max(top, e.tier); }); assert.ok(top >= 2, '最高只到 ' + top);
});
test('跟在正后方有尾流，跟满弹弓；并排或对向没有', () => {
  for (const [side, back, want] of [[0, 9, true], [4, 9, false], [0, -9, false]]) {
    const r = solo(2), [a, b] = r.cars, T = r.track; let hit = false;
    for (let i = 0; i < 120 * 2.2; i++) { for (const [c, s, d] of [[a, 60 + i * 0.28, 0], [b, 60 - back + i * 0.28, side]]) Object.assign(c, { s, d, y: 0, vf: 34, air: false, spin: 0 }); r.draft(1 / 120); if (r.events.splice(0).some((e) => e.type === 'sling' && e.car === 1)) hit = true; }
    assert.equal(hit, want, `偏移 ${side}，距离 ${back}`);
  }
});
test('被导弹锁定会收到警告，身后的油渍能拦下导弹', () => {
  const r = solo(2), [a, b] = r.cars; a.in.gas = b.in.gas = true; run(r, 1.2); r.ranking.sort((x, y) => y.total - x.total); const [f, g] = r.ranking; g.item = 'rocket'; r.use(g); r.step(); assert.ok(f.threat > r.t); f.item = 'oil'; r.use(f); r.events.length = 0; run(r, 1.5); assert.ok(r.events.some((e) => e.type === 'boom') && !r.events.some((e) => e.type === 'hit' && e.car === f.i));
});
test('和自己的最快圈实时比较', () => { const r = new Race(buildTrack(TRACKS[0]), bots(1), { laps: 3 }); let seen = 0; run(r, 80, () => { if (r.cars[0].lap === 1 && r.cars[0].delta !== null) seen++; }); assert.ok(seen > 200); assert.equal(r.cars[0].bestMarks.length, 24); });
test('踩点起步有奖励，一直按着没有', () => { const r = new Race(buildTrack(TRACKS[0]), [{ id: 'a' }, { id: 'b' }]); r.cars[0].in.gas = true; run(r, 3.3); r.cars[1].in.gas = true; run(r, 0.4); assert.ok(r.cars[1].boost > 0 && r.cars[0].boost <= 0); });
test('炸弹炸到前车，护盾能挡', () => {
  for (const shield of [0, 5]) {
    const r = solo(2), [lead, back] = r.cars; lead.in.gas = back.in.gas = true; run(r, 1.5);
    r.ranking.sort((a, b) => b.total - a.total); const [f, g] = r.ranking; f.shield = shield; f.boost = 0.6; run(r, 0.8); g.item = 'bomb'; assert.ok(r.use(g)); r.events.length = 0; run(r, 1.1);
    assert.ok(r.events.some((e) => e.type === (shield ? 'block' : 'hit') && e.car === f.i), JSON.stringify(r.events));
  }
});
test('每种道具都能使用且只用一次', () => { for (const k of ITEMS) { const r = solo(3), c = r.cars[2]; c.item = k; assert.ok(r.use(c)); assert.equal(c.item, null); assert.ok(!r.use(c)); run(r, 2); } });
test('中途退出的车排在最后、不得分，其他人名次递补', () => { const r = new Race(buildTrack(TRACKS[0]), bots(4).map((b, i) => ({ ...b, bot: i > 0 })), { laps: 2 }); r.retire(r.cars[0]); run(r, 200, () => { r.events.length = 0; }); const res = r.results(); assert.equal(res[3].id, 'b0'); assert.equal(res[3].points, 0); assert.ok(res[0].points >= 12); });
test('平交路口横向相撞两车都会打转，立交上下层互不相碰', () => {
  for (const def of TRACKS) { const T = buildTrack(def); for (const x of T.crossings) { const r = new Race(T, [{ id: 'a' }, { id: 'b' }]); r.phase = 'race'; [[x.a, 0], [x.b, 1]].forEach(([s, i]) => { const c = r.cars[i], p = T.at(s - 9); Object.assign(c, { x: p.x, y: p.y, z: p.z, s: s - 9, d: 0, yaw: Math.atan2(p.tx, p.tz), vx: p.tx * 30, vz: p.tz * 30 }); }); run(r, 0.5); assert.equal(r.events.filter((e) => e.kind === 'crash').length, x.level ? 2 : 0, def.id); } }
});
test('掉头逆行会被自动扶正', () => { const r = solo(), c = r.cars[0]; c.yaw += Math.PI; c.in.gas = true; let ok = false; run(r, 4, () => { if (r.events.some((e) => e.type === 'respawn')) ok = true; }); assert.ok(ok); });
