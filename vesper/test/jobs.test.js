// 十个支线：都能触发、都能做完，记进存档，不影响主线。
import test from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../public/js/sim/world.js';
import { Ground, buildJunctions } from '../public/js/sim/ground.js';
import { Nav } from '../public/js/sim/nav.js';
import { Game, blankInput } from '../public/js/sim/game.js';
import { castLook } from '../public/js/render/looks.js';
import { autoplay } from './bot.js';

const w = generate(); buildJunctions(w); const g = new Ground(w), nav = new Nav(w), DT = 1 / 60, make = (s = 11) => new Game(w, g, nav, s), step = (G, sec, f) => { for (let i = 0; i < sec * 60; i++) { const I = blankInput(); f?.(I, i); G.step(DT, I); } };
test('暮湾的五个支线都能做完，记进存档', () => {
  const bad = []; for (const m of make().missions.jobs.filter((q) => +q.id.slice(1) < 6)) { if (process.env.ONLY && !process.env.ONLY.split(',').includes(m.id)) continue; const G = make(); G.warm(); for (const q of G.missions.list) G.missions.done.add(q.id); const n = G.missions.done.size, j = G.missions.jobs.find((q) => q.id === m.id), r = autoplay(G, j); if (process.env.VERBOSE) console.log(m.id, r.result, r.t.toFixed(0) + 's', r.log.join(' ')); if (r.result !== 'pass') { bad.push(`${m.id} ${r.result}，停在 ${r.log.at(-1)}`); continue; } assert.ok(G.missions.jd.has(m.id)); assert.equal(G.missions.done.size, n); const B = make(); assert.ok(B.load(JSON.parse(JSON.stringify(G.dump())))); assert.ok(B.missions.jd.has(m.id)); assert.ok(!B.missions.marks().some((q) => q.m?.id === m.id)); }
  assert.deepEqual(bad, []);
});
test('支线按主线进度开放，委托人站得住、有自己的长相', () => {
  const G = make(), M = G.missions; assert.equal(M.jobs.length, 10); const open = () => M.marks().filter((q) => q.k === 'job').length, a = open(); assert.ok(a >= 4 && a < 10); for (const m of M.list) M.done.add(m.id); assert.equal(open(), 10);
  for (const j of M.jobs) { assert.ok(castLook(j.who), j.who); assert.ok(!j.need || M.list.some((m) => m.id === j.need)); const o = { x: j.at.x, z: j.at.z }, y = g.height(o.x, o.z, j.at.y + 1); assert.ok(y > 0.3 && Math.abs(y - j.at.y) < 0.6, j.id + ' 高度不对'); g.pushCircle(o, 0.35, y + 0.3, y + 1.7); assert.ok(Math.hypot(o.x - j.at.x, o.z - j.at.z) < 1.2, j.id + ' 站在墙里'); }
});
test('跟车太近会被发现，跟丢了也算失败，都能重试', () => {
  for (const near of [1, 0]) { const G = make(), j = G.missions.jobs.find((m) => m.id === 'j3'); G.god = true; G.warm(); G.missions.start(j); step(G, 3, (I) => { I.skip = true; }); const s = G.missions.step; assert.ok(s.tail); const v = G.missions.cur.data.v, o = G.missions.spawnCar('bean', G.road(v.x + 30, v.z + 30)); G.seat(G.me, o); G.ev.length = 0; let why = null; for (let k = 0; k < 50 && !why; k++) step(G, 1, () => { if (near) { o.x = v.x - v.fx * 11; o.z = v.z - v.fz * 11; o.y = v.y + 0.2; o.vx = v.vx; o.vz = v.vz; } for (const e of G.ev) if (e.t === 'fail') why = e.why; G.ev.length = 0; }); assert.equal(why, near ? '你被发现了' : '跟丢了'); assert.ok(G.missions.retry); G.retry(); assert.ok(G.missions.step.tail); }
});
