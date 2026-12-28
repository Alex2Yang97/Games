// 物理与规则测试：每条赛道单独一个用例
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack } from '../public/js/sim/track.js';
import { TRACKS, mirror } from '../public/js/sim/tracks.js';
import { SPECS, drive, ride, newState } from '../public/js/sim/car.js';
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
test('摩托：大脚油门抬前轮、重刹翘后轮，都收得住；压着弯和巡航摩托不会', () => {
  const go = (id, v, input) => { const S = SPECS.find((s) => s.id === id), c = newState(S); Object.assign(c, { kick: 0, spin: 0, rough: 0, vz: v, vf: v, nitro: 1, gear: S.gears.findIndex((t) => v <= t) + 1 }); Object.assign(c.in, input); let hi = 0, lo = 0; for (let n = 0; n < 3 / DT; n++) { drive(c, DT, { mu: 1, power: 1, load: 1 }); c.s += c.vf * DT; ride(c, DT, { half: 99, cs: 1, sn: 0 }); hi = Math.max(hi, c.sus.lift); lo = Math.min(lo, c.sus.lift); assert.ok(Number.isFinite(c.sus.lift + c.sus.p + c.sus.wob)); } return [hi, lo]; };
  const [a] = go('sport', 0, { gas: true }), [, b] = go('sport', 45, { brake: true }), [n] = go('sport', 25, { gas: true, nos: true }); assert.ok(a > 0.05 && a < 0.35, `起步抬头 ${a}`); assert.ok(b < -0.03 && b > -0.15, `重刹翘尾 ${b}`); assert.ok(n > a && n < 0.4, `氮气抬头 ${n}`);
  assert.ok(go('sport', 0, { gas: true, steer: 1 })[0] < 0.03); assert.ok(go('cruiser', 0, { gas: true })[0] < 0.03); assert.ok(go('cruiser', 45, { brake: true })[1] > -0.03);
});
test('坡顶：全速冲过去会离地，空中拐不动，落地后回到路面；慢慢开不会', () => {
  const T = buildTrack(TRACKS[3]), u = T.def.crest[0][0] * T.length, go = (v) => { const r = new Race(T, [{ id: 'a', name: 'a', color: 0, spec: 0, bot: false }], { laps: 2, seed: 2, police: 0, traffic: false }), c = r.racers[0]; run(r, 6); r.put(c, u - 60, 0, v); let air = 0, up = 0, tip = 0, land = 0; for (let n = 0; n < 2.4 / DT; n++) { c.in.gas = c.vf < v; c.in.steer = c.air > 0 ? 1 : 0; const w = c.w, flying = c.air > 0; r.step(DT); if (flying && c.air > 0) { assert.ok(Math.abs(c.w - w) < 1e-9, '空中不该拐弯'); air = Math.max(air, c.air); up = Math.max(up, c.y - r.ground(c.s, c.d)); } tip = Math.max(tip, Math.abs(c.sus.tip)); for (const e of r.events) if (e.type === 'land') land++; r.events.length = 0; } return { air, up, tip, land, gap: c.y - r.ground(c.s, c.d) }; };
  const f = go(66), s = go(30); assert.ok(f.air > 0.3 && f.air < 1.1 && f.up < 1.6, `腾空 ${f.air} 秒 ${f.up} 米`); assert.ok(f.land >= 1 && Math.abs(f.gap) < 0.05 && f.tip < 0.24); assert.equal(s.air, 0);
});
test('长时间漂移会掉速，不会越漂越快', () => {
  SPECS.forEach((S) => { if (S.bike) return; const c = newState(S); Object.assign(c, { kick: 0, spin: 0, vz: 44, vf: 44, gear: 4 }); let v0 = 0, b = 0; for (let n = 0; n < 3 / DT; n++) { Object.assign(c.in, { gas: true, steer: 0.9, hand: n > 20 && n < 50 }); drive(c, DT, { mu: 1, power: 1, load: 1 }); ride(c, DT, { half: 99 }); if (n === 90) v0 = Math.hypot(c.vx, c.vz); b = Math.abs(c.beta); } const v = Math.hypot(c.vx, c.vz); assert.ok(b > 0.35, `${S.id} 漂移角 ${b}`); assert.ok(v < v0 && v > v0 * 0.65, `${S.id} ${v0} → ${v}`); });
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
  const glance = speed(10), square = speed(75); assert.ok(glance.v > 33 && !glance.wreck, `擦墙后只剩 ${glance.v}`); assert.ok(square.wreck || square.v < 20, `正面撞墙后还有 ${square.v}`); assert.ok(square.dents > 0, '撞墙没有留下凹痕');
});
test('高速追尾：车流会被撞飞、翻滚，最后停下来；车壳留下凹痕', () => {
  const r = solo(5), c = r.cars[0]; aim(r, c, 312, 2.2, 58, 0); const q = r.newTraffic({ i: 0, s: 330, d: 2, dir: 1 }); Object.assign(q, { kind: 'sedan', v: 12, v0: 12 }); r.traffic.push(q);
  let high = 0, still = 0; run(r, 7, () => { if (!q.rb) return; high = Math.max(high, q.y - r.ground(q.s, q.d)); if (Math.hypot(...q.rb.v) < 0.3) still++; }); assert.ok(q.loose > 0, '没有被撞飞'); assert.ok(q.ding?.[4] > 0.1, '没有凹痕'); assert.ok(still > 60, '一直停不下来'); assert.ok(high < 6, `飞得太高 ${high}`);
});
test('翻车后会回到赛道继续开', () => {
  const r = solo(8), c = r.cars[0]; aim(r, c, 300, 0, 60, 0); r.wreck(c, 0, 1, 30, r.cars[1]); assert.ok(c.rb && c.down > 0); const seen = run(r, 4); assert.ok(!c.rb && !(c.down > 0), '没有回到赛道'); assert.ok(Math.abs(c.d) < r.track.half); assert.ok(seen.respawn?.length || c.vf > 5); assert.ok(Number.isFinite(c.x + c.y + c.z + c.w));
});
test('四轮悬架：刹车点头、转弯外倾、单侧压路肩只颠那一侧，车轮载荷跟着变', () => {
  const T = buildTrack(TRACKS[3]), r = new Race(T, [{ id: 'a', name: 'a', color: 0, spec: 0, bot: false, skill: 1 }], { laps: 9, police: 0, traffic: false }), c = r.cars[0]; r.phase = 'race'; r.t = 10;
  const go = (v, d, input, secs) => { r.put(c, 60, d, v); Object.assign(c.in, { gas: false, brake: false, steer: 0, nos: false, hand: false }, input); run(r, secs); return c.sus; };
  let b = go(55, 0, { brake: true }, 0.8); assert.ok(b.p > 0.01, '刹车时车头应下沉'); assert.ok(b.N[0] + b.N[1] > b.N[2] + b.N[3], '刹车时前轮载荷更大');
  b = go(35, 0, { gas: true, steer: 1 }, 0.4); assert.ok(b.N[0] + b.N[2] > b.N[1] + b.N[3], '右转时左侧（外侧）车轮载荷更大');
  b = go(40, T.half + 0.2, { gas: true }, 0.25); assert.ok(b.off[1] > 0.5 && b.off[0] < 0.1, '只有右侧车轮压上路肩');
});
test('路肩上的物件：撞得飞、会停下、没人时归位，车几乎不减速', () => {
  for (const d of TRACKS) {
    const T = buildTrack(d), r = new Race(T, [{ id: 'a', name: 'a', color: 0, spec: 0, bot: false, skill: 1 }], { laps: 9, police: 0, traffic: false }), c = r.cars[0]; r.phase = 'race'; r.t = 10; assert.ok(r.clutter.length > 100);
    for (const o of r.clutter) assert.ok(Math.abs(o.d) > T.half && Math.abs(o.d) < T.edge, '物件只摆在路肩上');
    const o = r.clutter.find((q) => Math.abs(T.k[T.idx(q.s)]) < 0.004); r.put(c, o.s - 6, o.d, 40); const seen = run(r, 0.3); assert.ok(seen.smash?.length, '应该撞到'); assert.ok(o.rb); assert.ok(c.vf > 32, `车速只该掉一点：${c.vf}`);
    r.put(c, o.home[0] + 40, 0, 0); run(r, 7); assert.ok(o.rb && Math.hypot(...o.rb.v) < 0.5, '几秒内应停下'); assert.ok(Math.hypot(o.x - o.home[2], o.z - o.home[4]) < 90); assert.ok(Math.abs(o.d) < T.edge + 1);
    r.put(c, o.home[0] + T.length / 2, 0, 0); run(r, 4); assert.ok(!o.rb && o.x === o.home[2], '离开后归位');
  }
  assert.equal(new Race(buildTrack(TRACKS[0]), field(2), { mode: 'time' }).clutter.length, 0, '计时赛不放');
});
test('整车变形的依据：正面撞墙记在车头、受力朝车内；修好后清空；轻擦不记', () => {
  const r = solo(4), c = r.cars[0]; c.spec = SPECS[0]; aim(r, c, 300, r.track.edge - 5, 30, 80); run(r, 0.4); assert.ok(c.blows?.length, '撞击没有记录'); const [, , z, , , nz, hit] = c.blows[0];
  assert.ok(z > 1, `接触点应在车头：${z}`); assert.ok(nz < 0, '受力方向应把车头往后推'); assert.ok(hit > 4.5); for (let i = 0; i < 20; i++) r.blow(c, 0, 0.5, 2, 0, 0, -1, 10); assert.ok(c.blows.length <= 6, '记录有上限'); r.repair(c); assert.equal(c.blows, null); assert.equal(c.dents.length, 0);
  aim(r, c, 300, r.track.edge - 2.2, 30, 2); run(r, 0.6); assert.ok(!c.blows, '轻擦不该让车身变形');
});
test('车损影响驾驶：车头坏了变慢，侧面撞歪往那边跑偏，轻伤和关掉时不变', () => {
  const go = (dmg, harm = true) => { const r = new Race(buildTrack(TRACKS[1]), field(1, false), { laps: 9, seed: 1, police: 0, traffic: false, assist: false, harm }), c = r.cars[0]; r.phase = 'race'; r.t = 5; let i = 0; for (let k = 0, n = 0; k < r.track.N; k++) { n = Math.abs(r.track.k[k]) < 0.0012 ? n + 1 : 0; if (n * r.track.step > 130) { i = k - n + 1; break; } } r.put(c, i * r.track.step, 0, 45); c.dmg.splice(0, 4, ...dmg); c.in.gas = true; c.in.aid = false; for (let n = 0; n < 150; n++) r.step(1 / 120); return [c.vf, c.d]; };
  const ok = go([0, 0, 0, 0]), nose = go([1, 0, 0, 0]), right = go([0, 0, 0, 1]), left = go([0, 0, 1, 0]); assert.ok(nose[0] < ok[0] - 0.5 && nose[0] > ok[0] - 4, `${nose[0]} ${ok[0]}`); assert.ok(right[1] > ok[1] + 0.3 && left[1] < ok[1] - 0.3, `${left[1]} ${ok[1]} ${right[1]}`);
  assert.deepEqual(go([0.2, 0, 0.2, 0]), ok, '轻伤不影响'); assert.deepEqual(go([1, 0, 1, 0], false), ok, '关掉后只影响外观');
});
test('弯中一直重刹不会打转；手刹仍能把车尾甩开', () => {
  for (const [i, spec] of SPECS.entries()) {
    const go = (hand) => { const c = newState(spec); Object.assign(c, { kick: 0, spin: 0, shift: 0, vz: 60, vf: 60, gear: 5 }); let most = 0; for (let k = 1; k <= 300; k++) { const v = Math.hypot(c.vx, c.vz); if (v < 12) break; Object.assign(c.in, { steer: 0.7, gas: hand, brake: !hand && k > 60, hand: hand && k > 60 && k < 110 }); drive(c, 1 / 120, { mu: 1, power: 1 }); ride(c, 1 / 120, { half: 50 }); most = Math.max(most, Math.abs(c.beta)); } return most; };
    assert.ok(go(false) < 0.3, `车型 ${i} 弯中刹车侧滑 ${go(false).toFixed(2)}`); if (!spec.bike) assert.ok(go(true) > 0.35, `车型 ${i} 手刹漂移 ${go(true).toFixed(2)}`);
  }
});
test('坡道：上坡比下坡慢，坡顶载荷小于坡底', () => {
  const T = buildTrack(TRACKS[0]), pick = (f) => { let b = 0; for (let i = 1; i < T.N; i++) if (f(i) > f(b)) b = i; return b; }, grade = (i) => (T.y[(i + 20) % T.N] - T.y[i]) / (20 * T.step), up = pick(grade), down = pick((i) => -grade(i));
  const roll = (i) => { const r = new Race(T, field(1, false), { laps: 1, seed: 1, police: 0, traffic: false }), c = r.cars[0]; r.phase = 'race'; r.t = 5; r.put(c, i * T.step, 0, 20); for (let n = 0; n < 120; n++) r.step(1 / 120); return Math.hypot(c.vx, c.vz); };
  assert.ok(roll(down) > roll(up) + 0.4, `${roll(down)} ${roll(up)}`); const top = pick((i) => -T.vert[i]), dip = pick((i) => T.vert[i]); assert.ok(T.vert[top] < 0 && T.vert[dip] > 0);
});
test('刹车由轮胎抓地决定：湿路更长，高速减速更狠，边刹边转刹不满', () => {
  const S = SPECS[0], at = (v, mu = 1, steer = 0, brake = true) => { const c = newState(S); Object.assign(c, { kick: 0, spin: 0, vz: v, vf: v }); Object.assign(c.in, { steer, brake }); for (let k = 0; k < 60; k++) { drive(c, 1 / 120, { mu, power: 1 }); ride(c, 1 / 120, { half: 50 }); } return (v - Math.hypot(c.vx, c.vz)) / 0.5; };
  const far = (mu) => { const c = newState(S); let d = 0; Object.assign(c, { kick: 0, spin: 0, vz: 27.8, vf: 27.8 }); c.in.brake = true; for (let k = 0; k < 1200 && c.vf > 0.5; k++) { drive(c, 1 / 120, { mu, power: 1 }); d += Math.hypot(c.vx, c.vz) / 120; } return d; };
  assert.ok(far(1) > 23 && far(1) < 30, `100 km/h 刹停 ${far(1).toFixed(1)} 米`); assert.ok(far(0.8) > far(1) * 1.12, '湿路刹车距离更长'); assert.ok(at(60) > at(20) * 1.2, `${at(60)} ${at(20)}`); const own = (steer) => at(40, 1, steer) - at(40, 1, steer, false); assert.ok(own(1) < own(0) * 0.95, `弯中刹车力变小 ${own(1)} ${own(0)}`); // 扣掉转弯本身的减速
 
});
test('车有各自的脾气：后驱肌肉车给油会甩尾但不打转，四驱不会；越野车不怕路肩；每款挡位拉满才换挡', () => {
  const out = (id, mu) => { const S = SPECS.find((q) => q.id === id), c = newState(S); let most = 0; Object.assign(c, { kick: 0, spin: 0, vz: 17, vf: 17, gear: S.gears.findIndex((t) => t > 17) + 1 }); for (let k = 0; k < 360; k++) { Object.assign(c.in, { steer: 0.9, gas: k > 40 }); drive(c, 1 / 120, { mu, power: 1 }); ride(c, 1 / 120, { half: 50 }); most = Math.max(most, Math.abs(c.beta)); } return most; };
  assert.ok(out('muscle', 1) > 0.085 && out('muscle', 1) > out('rally', 1) * 1.6, `肌肉车 ${out('muscle', 1).toFixed(3)} 拉力车 ${out('rally', 1).toFixed(3)}`); assert.ok(out('muscle', 0.8) < 0.5, '湿滑路面也不打转');
  for (const S of SPECS) { const c = newState(S), up = []; Object.assign(c, { kick: 0, spin: 0 }); for (let k = 0; k < 120 * 40; k++) { const g = c.gear; c.in.gas = true; drive(c, 1 / 120, { mu: 1, power: 1 }); if (c.gear !== g) { assert.equal(c.gear, g + 1, `${S.id} 全油门不该来回跳挡`); up.push(c.vf / S.gears[g - 1]); } } assert.ok(up.length >= 3 && up.every((x) => x > 0.97), `${S.id} 换挡点 ${up.map((x) => x.toFixed(2))}`); }
  const r = new Race(buildTrack(TRACKS[1]), [0, 5].map((s, i) => ({ id: 'q' + i, name: '', color: 0, spec: s, bot: true, skill: 1 })), { laps: 1, seed: 1, police: 0, traffic: false }); assert.equal(r.cars[1].spec.dirt, 1); assert.equal(r.cars[0].spec.dirt, 0);
});

test('转向辅助：压住来回修正的摇摆，不妨碍变道和漂移；肌肉车小幅打方向时车尾稳', () => {
  const T = buildTrack(TRACKS[0]); new Race(T, [{ id: 'x', name: '', color: 0, spec: 0, bot: true, skill: 1 }], { laps: 1, seed: 1 }); // 先建一场，赛车线才算好
  const at = (() => { let best = 0, len = 0, n = 0; for (let i = 0; i < T.N; i++) { n = Math.abs(T.line.k[i]) < 0.0006 ? n + 1 : 0; if (n > len) { len = n; best = i - n + 1; } } return (best + 4) * T.step; })();
  const go = (aid, spec, sec, f) => { const r = new Race(T, [{ id: 'p', name: '', color: 0, spec, bot: false, skill: 1 }], { laps: 9, seed: 1, police: 0, traffic: false }); r.phase = 'race'; r.count = 0; const c = r.cars[0], q = T.at(at, {}); Object.assign(c, { s: at, d: 0, x: q.x, y: q.y, z: q.z, yaw: Math.atan2(q.tx, q.tz), vx: q.tx * 38, vz: q.tz * 38, vf: 38, gear: 4 }); c.groundY = q.y; let w = 0, b = 0; for (let k = 0; k < sec * 120; k++) { c.in.aid = aid; f(c, k / 120, r); r.step(1 / 120); w += c.w * c.w; b = Math.max(b, Math.abs(c.beta)); } return { d: c.d, w, b, c }; };
  // 反应慢 0.3 秒、动作又大的新手
  const weave = (aid) => { const lag = []; return go(aid, 0, 5, (c) => { const q = T.at(c.s + c.vf * 0.85, {}), e = Math.atan2(q.x - c.x, q.z - c.z) - c.yaw, u = Math.atan2(Math.sin(e), Math.cos(e)); lag.push(u + (c.s - at < 20 ? 0.05 : 0)); c.in.gas = true; c.in.steer = Math.max(-1, Math.min(1, -7 * (lag[lag.length - 37] ?? 0))); }); };
  assert.ok(weave(true).w < weave(false).w * 0.6, `摇摆 ${weave(true).w.toFixed(1)} / ${weave(false).w.toFixed(1)}`);
  const lane = (aid) => go(aid, 0, 1.3, (c, t) => { c.in.gas = true; c.in.steer = t < 0.6 ? 0.6 : 0; }).d; assert.ok(lane(true) > 2.5 && lane(true) > lane(false) * 0.45, `变道 ${lane(true).toFixed(1)} / ${lane(false).toFixed(1)}`);
  assert.ok(go(true, 0, 1.2, (c, t) => { c.in.gas = true; c.in.steer = 1; c.in.hand = t < 0.5; }).b > 0.35, '手刹照样能漂');
  const tail = go(false, 3, 1, (c) => { c.in.gas = true; c.in.steer = 0.45; }).b; assert.ok(tail < 0.075, `肌肉车侧滑 ${tail.toFixed(3)}`);
});

test('撞停后能很快重新跑起来：顶着护栏、来回倒车、警察放行；无敌保护会按时结束', () => {
  const T = buildTrack(TRACKS[1]), start = (deg, d = -7) => { const r = new Race(T, [{ id: 'p', name: '', color: 0, spec: 0, bot: false, skill: 1 }], { laps: 9, seed: 1, police: 0, traffic: false }); r.phase = 'race'; r.count = 0; r.t = 20; const c = r.cars[0], q = T.at(300, {}); Object.assign(c, { s: 300, d, x: q.x - q.tz * d, y: q.y, z: q.z + q.tx * d, yaw: Math.atan2(q.tx, q.tz) + deg / 57.3, vx: 0, vz: 0, vf: 0 }); c.groundY = q.y; return { r, c }; };
  const away = (deg, f) => { const { r, c } = start(deg); for (let k = 0; k < 120 * 8; k++) { f(c, k / 120); r.step(1 / 120); const q = T.at(c.s, {}); if (c.vx * q.tx + c.vz * q.tz > 12) return k / 120; } return 99; };
  for (const deg of [60, 90, 120]) { const t = away(deg, (c) => { c.in.gas = true; }); assert.ok(t < 3.5, `顶着护栏 ${deg}° 用了 ${t.toFixed(1)} 秒`); }
  const t = away(90, (c, k) => { const back = k % 1.6 > 0.8; c.in.gas = !back; c.in.brake = back; c.in.steer = back ? -1 : 1; }); assert.ok(t < 5, `来回倒车 ${t.toFixed(1)} 秒`);
  { const { r, c } = start(100, 0); c.hold = 0.5; c.safe = 3; for (let k = 0; k < 90; k++) r.step(1 / 120); const q = T.at(c.s, {}), off = Math.atan2(q.tx, q.tz) - c.yaw; assert.ok(Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < 0.3, '放行后车头朝前'); for (let k = 0; k < 360; k++) r.step(1 / 120); assert.equal(c.safe, 0, '无敌保护要按时结束'); }
  { const { r, c } = start(0, 0); for (let k = 0; k < 600; k++) r.step(1 / 120); assert.ok(Math.hypot(c.vx, c.vz) < 1, '没踩油门停着休息，不该被挪走'); }
});

test('同一次接触只报一次撞击：重撞之后贴着分开的小推力不再重复上报', () => {
  let n = 0, again = 0, hard = 0; for (let seed = 1; seed <= 3; seed++) {
    const r = new Race(buildTrack(TRACKS[0]), Array.from({ length: 8 }, (_, i) => ({ id: 'b' + i, name: '', color: i, spec: i, bot: true, skill: 0.95 })), { laps: 1, seed, police: 2 }), last = new Map();
    for (let k = 0; k < 120 * 80 && r.phase !== 'over'; k++) { r.step(1 / 120); for (const e of r.events) if (e.type === 'crash' && e.car >= 0 && e.other >= 0) { const id = Math.min(e.car, e.other) + '-' + Math.max(e.car, e.other), q = last.get(id); n++; if (e.power > 12) hard++; if (q && r.t - q.t < 0.25 && e.power <= q.p) again++; last.set(id, { t: r.t, p: e.power }); } r.events.length = 0; }
  }
  assert.ok(n > 10 && hard > 0, `撞击 ${n} 次，重撞 ${hard} 次`); assert.equal(again, 0, '弱的不该紧跟着再报');
});

test('钢护栏会被撞弯并吃掉一部分冲击，混凝土不会；凹得有限，越撞越深，车能从凹陷里开出来', () => {
  const hit = (id, v, deg, before) => { const T = buildTrack(TRACKS.find((t) => t.id === id)), r = new Race(T, [{ id: 'p', name: '', color: 0, spec: 0, bot: false, skill: 1 }], { laps: 9, seed: 1, police: 0, traffic: false }); r.phase = 'race'; r.count = 0; r.t = 20; const c = r.cars[0]; before?.(r); aim(r, c, 300, T.edge - 4, v, deg); let far = 0, jolts = 0, was = v, walls = 0; for (let k = 0; k < 120; k++) { r.step(1 / 120); far = Math.max(far, c.d); const n = Math.hypot(c.vx, c.vz); jolts = Math.max(jolts, was - n); was = n; walls += r.events.filter((e) => e.type === 'wall').length; r.events.length = 0; } return { r, c, T, far, jolts, walls }; };
  const steel = hit('canyon', 45, 25), stone = hit('harbor', 45, 25); assert.ok(steel.r.bends.length > 0 && steel.r.bends[0].dep > 0.15, '钢护栏没弯'); assert.equal(stone.r.bends.length, 0, '混凝土不该弯');
  assert.ok(steel.far > stone.far + 0.05, `车没有陷进去 ${steel.far - steel.T.edge} / ${stone.far - stone.T.edge}`); assert.ok(steel.jolts < stone.jolts, `钢护栏应该更柔 ${steel.jolts} / ${stone.jolts}`); assert.ok(steel.walls <= 5, `一次撞击报了 ${steel.walls} 次`);
  assert.equal(hit('canyon', 30, 4).r.bends.length, 0, '轻擦不该弯');
  const deep = hit('canyon', 45, 60, (r) => { r.bend(306, 1, 0.5); r.bend(303, 1, 0.5); }); for (const b of deep.r.bends) assert.ok(b.dep <= 0.55, `太深 ${b.dep}`);
  const out = hit('canyon', 20, 3, (r) => { r.bend(304, 1, 0.55); }); assert.ok(Math.hypot(out.c.vx, out.c.vz) > 14, '蹭过旧凹陷时不该被卡住');
});

test('从侧面顶车尾会让对方甩尾：越重的车越难甩开，轻碰几乎没感觉，反打方向能救回来', () => {
  const T = buildTrack(TRACKS.find((t) => t.id === 'canyon')), turn = (a) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
  const hit = (sa, sb, lv, save) => { const r = new Race(T, [sa, sb].map((spec, i) => ({ id: 'p' + i, name: '', color: i, spec, bot: false, skill: 1 })), { laps: 9, seed: 3, police: 0, traffic: false, assist: false }); r.phase = 'race'; r.count = 0; r.t = 20; const [a, b] = r.racers; r.put(b, 140, 1, 30); r.put(a, 140 + b.spec.cz - b.spec.hl + 0.9 - (a.spec.cz + a.spec.hl), -1.4, 30); a.safe = b.safe = 0; const P = T.at(a.s, {}); a.vx += P.nx * lv; a.vz += P.nz * lv; a.yaw = Math.atan2(P.tx, P.tz) - Math.atan2(lv, 30);
    let most = 0, end = 0, on = false; const lag = []; for (let k = 0; k < 360; k++) { const Q = T.at(b.s, {}), e = turn(Math.atan2(Q.tx, Q.tz) - b.yaw); lag.push(e); b.in.gas = true; a.in.brake = on; b.in.aid = save; b.in.steer = save && k > 40 ? Math.max(-1, Math.min(1, -2.2 * lag[k - 30])) : 0; r.step(DT); if (r.events.some((q) => q.type === 'crash')) on = true; r.events.length = 0; most = Math.max(most, Math.abs(b.beta)); end = Math.abs(e); } assert.ok(on, '没撞上'); return { most, end }; };
  const car = hit(0, 0, 8, false).most, heavy = hit(0, 5, 8, false).most; assert.ok(car > 0.4 && car < 1.2, `车尾甩开 ${car.toFixed(2)}`); assert.ok(heavy < car * 0.7, `越野车 ${heavy.toFixed(2)} / 跑车 ${car.toFixed(2)}`);
  assert.ok(hit(0, 0, 3, false).most < 0.1, '轻碰不该甩尾'); const s = hit(0, 0, 8, true); assert.ok(s.end < 0.1 && s.most < car, `没救回来 ${s.end.toFixed(2)}`);
});

test('车头顶着残骸或停住的车，踩住油门几秒内就能拨开它跑起来', () => {
  for (const kind of ['police', 'sedan']) { const T = buildTrack(TRACKS.find((t) => t.id === 'harbor')), r = new Race(T, [{ id: 'p', name: '', color: 0, spec: 0, bot: false, skill: 1 }], { laps: 9, seed: 3, police: 1, traffic: true }), c = r.racers[0]; r.phase = 'race'; r.count = 0; r.t = 20; r.put(c, 300, 0, 2); r.roadblock(1200);
    const list = kind === 'police' ? r.props : r.traffic, o = list.find((q) => q.kind === 'police' || kind !== 'police'), P = T.at(305.2, {}); r.props = kind === 'police' ? [o] : []; r.traffic = kind === 'police' ? [] : [o]; Object.assign(o, { s: 305.2, d: 0, x: P.x, z: P.z, y: P.y, yaw: Math.atan2(P.tx, P.tz) + Math.PI, hit: 0, rb: null, loose: 0, lane: 0, dir: -1, v: 0, v0: 0, vx: 0, vz: 0 }); if (kind !== 'police') Object.assign(o, { on: true, kind });
    let t = 99, back = 0; for (let k = 0; k < 120 * 8 && t === 99; k++) { for (const q of r.cars) if (q.cop) q.out = true; c.in.gas = true; c.safe = 0; r.step(DT); back += r.events.filter((e) => e.type === 'respawn').length; r.events.length = 0; if (c.vf > 25) t = k * DT; } assert.ok(t < 5.5, `${kind} 用了 ${t} 秒`); assert.equal(back, 0, '不该靠复位'); }
});
test('路面积水：只有压到水的轮子受影响；水在哪边车头就往哪边拽；弯道里走赛车线碰不到水', () => {
  for (const d of TRACKS) {
    const T = buildTrack(d); new Race(T, field(1), { laps: 1, seed: 1 }); const W = T.water, again = buildTrack(d); new Race(again, field(1), { laps: 1, seed: 9 }); assert.deepEqual(again.water.depth, W.depth, '每次都在同样的位置');
    assert.equal(W.list.length > 0, !!d.wet, d.id); for (const q of W.list) { assert.ok(W.at(q.s, q.d) > 0.3, `${d.id} ${q.s} 深度表里没有水`); assert.equal(T.tunnel[T.idx(q.s)], 0, '隧道里是干的'); }
    for (let i = 0; i < T.N; i++) if (T.limit[i] < 40) assert.ok(W.at(i * T.step, T.line.d[i]) < 0.05, `${d.id} 急弯的赛车线上有水`);
  }
  const go = (depth, input = {}, v = 50, spec = 0) => { const T = buildTrack({ ...TRACKS[3] }), r = new Race(T, [{ id: 'a', name: 'a', color: 0, spec, bot: false, skill: 1 }], { laps: 9, police: 0, traffic: false }), c = r.cars[0]; r.phase = 'race'; r.t = 10; T.water = { at: (s, d) => (s > 110 && s < 130 ? depth(d) : 0) }; r.put(c, 100, 0, v); c.gear = 5; Object.assign(c.in, { gas: true, steer: 0, ...input }); run(r, 1); return c; };
  const dry = go(() => 0), right = go((d) => (d > 0 ? 0.9 : 0)), left = go((d) => (d < 0 ? 0.9 : 0)); assert.ok(Math.abs(dry.d) < 0.1); assert.ok(right.d > 0.3 && right.d < 2, `右边压水应往右偏一点：${right.d.toFixed(2)}`); assert.ok(left.d < -0.3 && left.d > -2, `${left.d.toFixed(2)}`); assert.ok(right.vf < dry.vf);
  assert.ok(go(() => 0.9, { steer: 1 }).d < go(() => 0, { steer: 1 }).d - 0.5, '整片水上转向变钝'); assert.ok(Math.abs(go((d) => (d > 0 ? 0.9 : 0), {}, 9).d) < 0.15, '慢慢开过去没事');
});

test('车流会打灯换道，车身会点头和侧倾', () => {
  let changes = 0, dive = 0, lean = 0, honks = 0; for (const track of [0, 1]) {
    const r = new Race(buildTrack(TRACKS[track]), field(6), { laps: 2, seed: 9, police: 1, traffic: true }), was = new Map();
    for (let n = 0; n < 70 / DT; n++) { r.step(DT); for (const e of r.events) if (e.type === 'honk') honks++; r.events.length = 0; for (const o of r.traffic) { if (!o.on || o.loose) { was.delete(o); continue; } if (was.has(o) && was.get(o) !== o.lane) { changes++; assert.ok(o.sig, '没打灯就换道'); } was.set(o, o.lane); dive = Math.max(dive, Math.abs(o.p)); lean = Math.max(lean, Math.abs(o.r)); } } }
  assert.ok(changes > 10, `只换道 ${changes} 次`); assert.ok(honks > 0); assert.ok(dive > 0.02 && dive <= 0.07, `点头 ${dive}`); assert.ok(lean > 0.02 && lean <= 0.09, `侧倾 ${lean}`);
});
test('赛车并排时，车流不往赛车那边挪；迎面冲来时往另一侧让', () => {
  const flow = (track, d, dir) => { const r = solo(5, track), q = r.newTraffic({ i: 0, s: 600, d, dir }); Object.assign(q, { kind: 'sedan', long: false, v: 18, v0: 18 }); r.traffic.push(q); return [r, q, r.cars[0]]; };
  for (const at of [4.4, -0.4]) { const [r, q, c] = flow(1, 1.9, 1); r.step(DT); q.lane = at > 1.9 ? 5.4 : -1.9; q.next = q.lane; q.sigT = 0; let moved = 0; for (let n = 0; n < 1.5 / DT; n++) { r.put(c, q.s, at, q.v); r.step(DT); moved = Math.max(moved, (q.d - 1.9) * Math.sign(at - 1.9)); } assert.ok(!q.loose && moved < 0.35, `往赛车那边挪了 ${moved.toFixed(2)} 米`); }
  for (const e of [1, -1]) { const [r, q, c] = flow(1, -1.9, -1); r.step(DT); r.put(c, q.s - 90, -1.9 + e * 1.4, 45); let honk = 0; for (let n = 0; n < 1.2 / DT; n++) { c.in.gas = true; r.step(DT); honk += r.events.filter((x) => x.type === 'honk').length; r.events.length = 0; } assert.equal(honk, 1); assert.ok((q.d + 1.9) * e < -0.25, `没有让开：${(q.d + 1.9).toFixed(2)}`); assert.ok(q.v < 14, `没有减速 ${q.v}`); }
});

test('方向盘什么车速都一样准：打一半给一半抓地，高速 0.4 秒内跟上，左右急打不失控', () => {
  const hold = (S, v, steer) => { const c = newState(S), out = []; Object.assign(c, { vz: v, vf: v, gear: 4 }); for (let n = 0; n < 300; n++) { c.in.steer = steer; const x = c.vx, z = c.vz; drive(c, 1 / 120, { mu: 1, power: 1, load: 1 }); ride(c, 1 / 120, { half: 99 }); const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw); out.push((-(c.vx - x) * fz + (c.vz - z) * fx) * 120); const k = v - (c.vx * fx + c.vz * fz); c.vx += fx * k; c.vz += fz * k; } return out; };
  for (const S of SPECS) for (const v of [15, 35, 55, 65]) { const L = hold(S, v, 0.5), y = L.at(-1), part = y / (S.grip * (13.2 + Math.min(9, v * v * 0.0032))), t = L.findIndex((q) => q > 0.9 * y) / 120; assert.ok(part > 0.45 && part < 0.64, `${S.id} ${v} m/s 半舵用掉 ${part.toFixed(2)}`); assert.ok(t < 0.4, `${S.id} ${v} m/s 响应 ${t.toFixed(2)} 秒`); }
  for (const S of SPECS) { const c = newState(S); Object.assign(c, { vz: 65, vf: 65, gear: 5 }); for (let n = 0; n < 840; n++) { c.in.gas = true; c.in.steer = n < 480 ? (Math.floor(n / 84) % 2 ? 1 : -1) : 0; drive(c, 1 / 120, { mu: 0.8, power: 1, load: 1 }); ride(c, 1 / 120, { half: 99 }); assert.ok(Math.abs(c.beta) < 0.35, `${S.id} 急打侧滑 ${c.beta.toFixed(2)}`); } assert.ok(Math.abs(c.beta) < 0.03, `${S.id} 回正后没稳住`); }
});

test('普通车之间也是实心的：后车顶上前车会把它推走，不会叠在一起', () => {
  const r = new Race(buildTrack(TRACKS[1]), [{ id: 'a', name: '', color: 0, spec: 0, bot: false, skill: 1 }], { laps: 1, seed: 2, police: 0 }), [a, b] = r.traffic, far = r.cars[0]; r.traffic.length = 2; r.phase = 'race'; r.count = 0;
  const lane = r.track.lanes[0], put = (o, s, v) => Object.assign(o, { on: true, loose: 0, s, d: lane[0], lane: lane[0], dir: lane[1], v, v0: v, vd: 0, next: null, think: 99 }); far.s = 0; put(a, 1500, 2); put(b, 1500 - 5.5 * lane[1], 16); for (let n = 0; n < 240; n++) { r.moveTraffic(1 / 120); if (n > 60) assert.ok(Math.abs(a.s - b.s) > 3.5, `叠在一起 ${Math.abs(a.s - b.s).toFixed(1)}`); } assert.ok((a.s - b.s) * lane[1] > 0, '后车不该穿过前车');
});
// 空旷平地上单独开一辆车：secs 秒内每一步先改输入再推进
const plain = (id, v, secs, each) => { const S = SPECS.find((q) => q.id === id), c = newState(S), road = { half: 60, load: 1, water: null, cs: 1, sn: 0 }; c.vz = c.vf = v; c.gear = S.gears.findIndex((t) => v <= t) + 1; for (let n = 0; n < secs / DT; n++) { each(c, n * DT); ride(c, DT, road); drive(c, DT, { mu: 1, power: 1, load: 1 }); c.x += c.vx * DT; c.z += c.vz * DT; c.s = c.z; } return c; };
test('连续漂移：漂着的时候一把打到反方向，车尾甩到另一边接着漂；只是反打收车、松油门或骑摩托都不会', () => {
  // 真人打方向是渐变的：手机约 0.35 秒从一边打到另一边（slow 为假），键盘更慢（slow 为真，和 main.js 里一样）
  const go = (id, back, gas = true, slow = false) => { const seen = []; let st = 0; const c = plain(id, 38, 3.6, (c, t) => { const to = t < 1.4 ? 0.95 : back(t - 1.4), d = to - st; st += slow ? d * Math.min(1, DT * (to ? 5.5 : 11)) : Math.max(-DT * 5.5, Math.min(DT * 5.5, d)); c.in.gas = t < 1.4 || gas; c.in.brake = t > 0.25 && t < 0.35; c.in.steer = st; if (t > 1.3) seen.push(c.beta); }); return { c, from: seen[0], to: Math.max(...seen), end: c.beta, linked: c.linked }; };
  for (const id of ['balance', 'speed', 'grip', 'muscle', 'rally', 'offroad', 'hyper']) {
    for (const slow of [false, true]) { const a = go(id, () => -1, true, slow); assert.ok(a.from < -0.35 && a.to > 0.35 && a.to < 0.85 && a.linked === 1, `${id}${slow ? '键盘' : '手机'}：左 ${a.from.toFixed(2)} 右 ${a.to.toFixed(2)}`); }
    const b = go(id, (t) => (t < 0.4 ? -0.9 : 0)); assert.ok(Math.abs(b.end) < 0.05 && !b.linked, `${id} 收车后还在滑 ${b.end.toFixed(2)}`); assert.ok(!go(id, () => -1, false).linked);
  } assert.ok(!go('sport', () => -1).linked);
});
test('每款车的下压力和刹车不同：扁平的车快弯更稳、刹得更短，方正的重车相反；慢弯里差不多', () => {
  const g = (id, v) => { let a = 0, n = 0; plain(id, v, 3, (c, t) => { c.in.steer = 1; const q = v / Math.hypot(c.vx, c.vz); c.vx *= q; c.vz *= q; if (t > 2) { a += Math.abs(c.w) * v; n++; } }); return a / n; }, stop = (id) => { const c = plain(id, 55, 8, (c) => { c.in.brake = c.vf > 1; if (c.vf <= 1) c.vz = c.vx = 0; }); return Math.hypot(c.x, c.z); };
  assert.ok(g('grip', 61) > g('offroad', 61) * 1.2); assert.ok(Math.abs(g('grip', 17) / g('offroad', 17) - 1) < 0.12); assert.ok(stop('offroad') > stop('grip') * 1.12);
});
test('低速特技：原地烧胎不往前蹭，画圈不会被当成卡住，手刹能掉头，倒车能甩头；开得快时踩刹车不会误触发', () => {
  const go = (v, plan) => { const r = new Race(buildTrack(TRACKS[3]), field(1, false), { laps: 1, seed: 1, police: 0, traffic: false }), c = r.racers[0]; r.phase = 'race'; r.t = 5; r.put(c, 300, 0, v); c.vf = v; let turn = 0, y = c.yaw, back = 0; const s0 = c.s; for (const [t, i] of plan) { const seen = run(r, t, () => { c.auto = c.bot = false; Object.assign(c.in, { steer: 0, gas: false, brake: false, nos: false, hand: false }, i); turn += Math.atan2(Math.sin(c.yaw - y), Math.cos(c.yaw - y)); y = c.yaw; }); back += seen.respawn?.length || 0; } return { c, turn: Math.abs(turn) * 57.3, moved: Math.abs(c.s - s0), back }; };
  const burn = go(0, [[4, { gas: true, brake: true }]]); assert.ok(burn.moved < 0.5 && burn.c.wsR > 10 && !burn.back, '烧胎');
  const ring = go(0, [[7, { gas: true, brake: true, steer: 1 }]]); assert.ok(ring.turn > 720 && ring.moved < 6 && !ring.back, '画圈 ' + ring.turn);
  const u = go(12, [[1.2, { hand: true, steer: 1 }]]); assert.ok(u.turn > 110 && u.turn < 200, '手刹掉头 ' + u.turn);
  const j = go(-9, [[0.2, { hand: true, steer: 1 }], [1.6, { gas: true }]]); assert.ok(j.turn > 150 && j.turn < 200 && j.c.vf > 8, '倒车甩头 ' + j.turn);
  const fast = go(24, [[0.8, { gas: true, brake: true, steer: 0.6 }]]); assert.ok(!fast.c.whirl, '重刹时误触发');
});
test('加速也要看路面：水洼和路肩上推力变小、后轮空转，干地不变；四驱吃亏少', () => {
  const go = (id, d, wat) => { const c = newState(SPECS.find((s) => s.id === id)), road = { half: 7, joint: false, load: 1, water: wat ? { at: () => wat } : null, cs: 1, sn: 0 }; c.vz = c.vf = 28; c.gear = 3; c.d = d; c.in.gas = true; let t = 0, ws = 0; for (; t < 9 && c.vf < 44; t += DT) { ride(c, DT, road); drive(c, DT, { mu: 1, power: 1, load: 1 }); c.s += c.vf * DT; ws = Math.max(ws, c.wsR); } return [t, ws]; };
  const [dry, still] = go('muscle', 0, 0), [dirt] = go('muscle', 9.5, 0), [pool, spun] = go('muscle', 0, 0.6), four = go('rally', 0, 0.6)[0] / go('rally', 0, 0)[0];
  assert.ok(still < 1 && dirt > dry * 1.08 && pool > dry * 1.3 && spun > 6, [dry, dirt, pool, spun].join()); assert.ok(four < (pool / dry) * 0.85, '四驱 ' + four);
});
