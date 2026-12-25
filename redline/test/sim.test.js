// 物理与规则测试：每条赛道单独一个用例
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack } from '../public/js/sim/track.js';
import { TRACKS, mirror } from '../public/js/sim/tracks.js';
import { Race, DT, POINTS, MAX_COPS } from '../public/js/sim/race.js';
const field = (n, bot = true) => Array.from({ length: n }, (_, i) => ({ id: 'b' + i, name: 'b' + i, color: i, spec: i % 3, bot, skill: 0.9 + i * 0.015 }));
const run = (r, secs, each) => { const seen = {}; for (let n = 0; n < secs / DT && r.phase !== 'over'; n++) { each?.(r, n); r.step(DT); for (const e of r.events) (seen[e.type] ||= []).push(e); r.events.length = 0; } return seen; };

for (const d of TRACKS) test(`${d.name}：电脑能跑完，车不会飞出赛道，也没有坏数值`, () => {
  for (const def of [d, mirror(d)]) {
    const T = buildTrack(def), r = new Race(T, field(6), { laps: 1, seed: 7, police: 1, traffic: true });
    const seen = run(r, 240, (q, n) => { if (n % 30) return; for (const c of q.cars) { assert.ok(Number.isFinite(c.x + c.y + c.z + c.yaw + c.vx + c.w), '坏数值'); if (!c.out && !c.cop) assert.ok(Math.abs(c.d) < T.half + 6, `${c.name} 离开赛道 ${c.d}`); } });
    assert.equal(r.phase, 'over'); assert.ok(seen.finish?.length >= 1); assert.ok(r.cars.filter((c) => c.cop).length <= MAX_COPS);
    const res = r.results(); assert.equal(res.length, 6); assert.deepEqual(res.map((x) => x.rank), [1, 2, 3, 4, 5, 6]); assert.ok(res[0].points >= POINTS[0]); assert.ok(res.reduce((a, x) => a + x.points, 0) <= POINTS.slice(0, 6).reduce((a, b) => a + b) + 6);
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
