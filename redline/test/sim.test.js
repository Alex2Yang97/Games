// 物理与规则测试：每条赛道单独一个用例
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack } from '../public/js/sim/track.js';
import { TRACKS, mirror } from '../public/js/sim/tracks.js';
import { SPECS } from '../public/js/sim/car.js';
import { racingLine, lineSpeed } from '../public/js/sim/line.js';
import { CARS } from '../public/js/shared.js';
import { Race, DT, REV, POINTS, MAX_COPS } from '../public/js/sim/race.js';
const field = (n, bot = true, first = 0) => Array.from({ length: n }, (_, i) => ({ id: 'b' + i, name: 'b' + i, color: i, spec: (i + first) % SPECS.length, bot, skill: 0.9 + i * 0.015 }));
const run = (r, secs, each) => { const seen = {}; for (let n = 0; n < secs / DT && r.phase !== 'over'; n++) { each?.(r, n); r.step(DT); for (const e of r.events) (seen[e.type] ||= []).push(e); r.events.length = 0; } return seen; };

for (const d of TRACKS) test(`${d.name}：电脑能跑完，车不会飞出赛道，也没有坏数值`, () => {
  for (const def of [d, mirror(d)]) {
    const T = buildTrack(def), r = new Race(T, field(6, true, d === def ? 0 : 2), { laps: 1, seed: 7, police: 1, traffic: true });
    const seen = run(r, 240, (q, n) => { if (n % 30) return; for (const c of q.cars) { assert.ok(Number.isFinite(c.x + c.y + c.z + c.yaw + c.vx + c.w), '坏数值'); if (!c.out && !c.cop) assert.ok(Math.abs(c.d) < T.half + 6, `${c.name} 离开赛道 ${c.d}`); } });
    assert.equal(r.phase, 'over'); assert.ok(seen.finish?.length >= 1); assert.ok(r.cars.filter((c) => c.cop).length <= MAX_COPS);
    const res = r.results(); assert.equal(res.length, 6); assert.deepEqual(res.map((x) => x.rank), [1, 2, 3, 4, 5, 6]); assert.ok(res[0].points >= POINTS[0]); assert.ok(res.reduce((a, x) => a + x.points, 0) <= POINTS.slice(0, 6).reduce((a, b) => a + b) + 8);
  }
});
test('同样的种子和输入，结果完全一样', () => {
  const go = () => { const r = new Race(buildTrack(TRACKS[0]), field(4), { laps: 1, seed: 11, police: 2, traffic: true }); run(r, 40); return r.cars.map((c) => [c.x, c.z, c.yaw, c.nitro]); }; assert.deepEqual(go(), go());
});
test('停在警车旁边会被捕：定住几秒，然后放行且短时间内不再被抓', () => {
  const r = new Race(buildTrack(TRACKS[3]), field(2, false), { laps: 2, seed: 2, police: 2, traffic: false }), c = r.racers[0]; let held = 0;
  const seen = run(r, 150, (q) => { for (const o of q.racers) { o.auto = false; o.in.gas = o.vf < 14 && !o.busts; o.in.steer = 0; } if (c.hold > 0) held += DT; });
  assert.ok(seen.busted?.length >= 1, '没有人被捕'); assert.ok(r.racers.some((o) => o.busts > 0)); if (c.busts) assert.ok(held > 1.5);
});
test('关掉警察和车流后，路上只有车手', () => { const r = new Race(buildTrack(TRACKS[1]), field(3), { laps: 1, seed: 1, police: 0, traffic: false }); const seen = run(r, 60); assert.equal(r.cars.length, 3); assert.equal(r.traffic.length, 0); assert.ok(!seen.cop && !seen.roadblock); });
test('氮气会用完，不踩油门不会自己加速', () => {
  const r = new Race(buildTrack(TRACKS[3]), field(1, false), { laps: 1, seed: 1, police: 0, traffic: false }), c = r.racers[0]; run(r, 5); const still = Math.hypot(c.vx, c.vz); assert.ok(still < 1, `没踩油门却有速度 ${still}`);
  c.nitro = 1; run(r, 9, (q) => { c.in.gas = c.in.nos = true; }); assert.ok(c.nitro < 0.5 && c.vf > 40);
});
test('中途退出：车由电脑开完，排名里标记为已退出', () => { const r = new Race(buildTrack(TRACKS[4]), field(3, false), { laps: 1, seed: 5, police: 0, traffic: false }); run(r, 8, (q) => { for (const c of q.racers) c.in.gas = true; }); r.retire(r.racers[1]); run(r, 10, (q) => { q.racers[0].in.gas = true; }); assert.ok(r.racers[1].vf > 5); assert.ok(r.results().find((x) => x.id === 'b1').quit); });

test('车型表和物理参数一一对应，每款都能起步并跑到高速', () => {
  assert.equal(CARS.length, SPECS.length); CARS.forEach((c, i) => assert.equal(!!c.bike, !!SPECS[i].bike, c.name));
  SPECS.forEach((_, i) => { const r = new Race(buildTrack(TRACKS[3]), [{ id: 'a', name: 'a', color: 0, spec: i, bot: true, skill: 1 }], { laps: 1, seed: 3, police: 0, traffic: false }); let top = 0; run(r, 40, () => { top = Math.max(top, r.racers[0].vf); }); assert.ok(top > 50, `${CARS[i].name} 只跑到 ${(top * 3.6) | 0} km/h`); });
});
test('摩托车摔倒后会自己扶起来继续跑，汽车不会摔倒', () => {
  const T = buildTrack(TRACKS[3]), bike = SPECS.findIndex((s) => s.bike), r = new Race(T, [bike, 0].map((spec, i) => ({ id: 'p' + i, name: 'p' + i, color: i, spec, bot: true, skill: 0.95 })), { laps: 2, seed: 4, police: 0, traffic: false }), [b, c] = r.racers;
  run(r, 14); assert.ok(b.vf > 20); b.safe = c.safe = 0; r.spill(b, 1); r.spill(c, 1); assert.ok(b.down > 0); assert.ok(!(c.down > 0));
  const s0 = b.prog ?? b.s; run(r, 6, () => assert.ok(Math.abs(b.d) < T.half + 6 && Number.isFinite(b.x + b.z + b.yaw))); assert.ok(!(b.down > 0), '没有扶起来'); assert.ok(b.vf > 15, '扶起来后没有继续跑'); assert.ok((b.prog ?? b.s) > s0);
});

test('赛车线留在路面内，比沿路中间更直；弯前限速提前降下来', () => {
  for (const d of TRACKS) { const T = buildTrack(d); T.line = racingLine(T); const v = lineSpeed(T); let a = 0, b = 0; for (let i = 0; i < T.N; i++) { assert.ok(Math.abs(T.line.d[i]) < T.half, d.name); a += T.line.k[i] ** 2; b += T.k[i] ** 2; const n = v[(i + 1) % T.N]; assert.ok(v[i] ** 2 <= n ** 2 + 2 * 30 * T.step, `${d.name} 限速突降`); } assert.ok(a < b, d.name); }
});
test('电脑车手单独跑不擦墙', () => { for (const d of TRACKS) { const r = new Race(buildTrack(d), [{ id: 'a', name: 'a', color: 0, spec: 0, bot: true, skill: 1 }], { laps: 2, seed: 5, police: 0, traffic: false }), seen = run(r, 220); assert.ok(r.racers[0].done, d.name); assert.ok((seen.wall?.length || 0) <= 1, `${d.name} 擦墙 ${seen.wall?.length}`); } });
test('起步：转速在绿区得到推力，过高会打滑', () => {
  const go = (hold) => { const r = new Race(buildTrack(TRACKS[3]), field(1, false), { laps: 1, seed: 1, police: 0, traffic: false }), c = r.racers[0], seen = {}; for (let n = 0; n < 9 / DT; n++) { c.in.gas = r.phase !== 'countdown' || r.count < hold; r.step(DT); for (const e of r.events) (seen[e.type] ||= []).push(e); r.events.length = 0; if (r.phase === 'race' && r.t > 2) break; } return [seen.launch[0].good, c.vf]; };
  const [good, v1] = go(((REV[0] + REV[1]) / 2 - 0.2) / 0.62), [late, v2] = go(0), [over, v3] = go(3); assert.equal(good, true); assert.equal(late, false); assert.equal(over, false); assert.ok(v1 > v2 + 1 && v2 > v3, `${v1} ${v2} ${v3}`);
});
test('计时赛：没有警车和车流，车互不相撞，按最快圈排名，轨迹可供幽灵车使用', () => {
  const r = new Race(buildTrack(TRACKS[0]), field(3, false), { laps: 2, seed: 3, police: 2, traffic: true, mode: 'time' }); assert.equal(r.traffic.length, 0); const seen = run(r, 400, (q) => { for (const c of q.racers) c.auto = true; });
  assert.equal(r.phase, 'over'); assert.ok(!(seen.crash || []).some((e) => e.other >= 0)); assert.ok(r.cars.every((c) => !c.cop)); const res = r.results(), laps = res.map((x) => x.lap); assert.deepEqual(laps, [...laps].sort((a, b) => a - b));
  for (const c of r.racers) { assert.equal(c.laps.length, 2); assert.equal(c.bestLap, Math.min(...c.laps)); assert.ok(Math.abs(c.bestRec.length / 40 - c.bestLap) < 0.3, '轨迹长度与圈速对不上'); assert.ok(c.bestLog.every((v, i, a) => !i || v >= a[i - 1])); }
});
// ---- 碰撞 ----
const solo = (seed = 3, track = 1) => { const r = new Race(buildTrack(TRACKS[track]), field(2, false), { laps: 3, seed, police: 0, traffic: false }); r.count = 0.01; run(r, 0.1); r.put(r.cars[1], 2000, 0, 0); r.cars[1].safe = 0; return r; };
const aim = (r, c, s, d, v, deg) => { r.put(c, s, d, 0); c.safe = 0; const o = r.track.at(s), y = Math.atan2(o.tx, o.tz) - (deg * Math.PI) / 180; c.yaw = c.pyaw = y; c.vx = Math.sin(y) * v; c.vz = Math.cos(y) * v; };
test('撞护栏：小角度是擦过去，正面撞会损失大半速度或翻车', () => {
  const speed = (deg) => { const r = solo(), c = r.cars[0]; c.spec = SPECS[0]; aim(r, c, 300, r.track.edge - 4, 45, deg); const seen = run(r, 1.2), dents = c.dents.length; assert.ok(seen.wall?.length, `${deg}° 没有撞上`); assert.ok(Math.abs(c.d) < r.track.half + 6); return { v: Math.hypot(c.vx, c.vz), wreck: !!seen.wreck, dents }; };
  const glance = speed(10), square = speed(75); assert.ok(glance.v > 34 && !glance.wreck, `擦墙后只剩 ${glance.v}`); assert.ok(square.wreck || square.v < 20, `正面撞墙后还有 ${square.v}`); assert.ok(square.dents > 0, '撞墙没有留下凹痕');
});
test('高速追尾：车流会被撞飞、翻滚，最后停下来；车壳留下凹痕', () => {
  const r = solo(5), c = r.cars[0]; aim(r, c, 312, 2.2, 58, 0); const q = r.newTraffic({ i: 0, s: 330, d: 2, dir: 1 }); Object.assign(q, { kind: 'sedan', v: 12, v0: 12 }); r.traffic.push(q);
  let high = 0, still = 0; run(r, 7, () => { if (!q.rb) return; high = Math.max(high, q.y - r.ground(q.s, q.d)); if (Math.hypot(...q.rb.v) < 0.3) still++; }); assert.ok(q.loose > 0, '没有被撞飞'); assert.ok(q.ding?.[4] > 0.1, '没有凹痕'); assert.ok(still > 60, '一直停不下来'); assert.ok(high < 6, `飞得太高 ${high}`);
});
test('翻车后会回到赛道继续开', () => {
  const r = solo(8), c = r.cars[0]; aim(r, c, 300, 0, 60, 0); r.wreck(c, 0, 1, 30, r.cars[1]); assert.ok(c.rb && c.down > 0); const seen = run(r, 4); assert.ok(!c.rb && !(c.down > 0), '没有回到赛道'); assert.ok(Math.abs(c.d) < r.track.half); assert.ok(seen.respawn?.length || c.vf > 5); assert.ok(Number.isFinite(c.x + c.y + c.z + c.w));
});
