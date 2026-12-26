// 晨屿的五个支线（和 jobs.test.js 分开，跑得快一些）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../public/js/sim/world.js';
import { Ground, buildJunctions } from '../public/js/sim/ground.js';
import { Nav } from '../public/js/sim/nav.js';
import { Game } from '../public/js/sim/game.js';
import { autoplay } from './bot.js';

const w = generate(); buildJunctions(w); const g = new Ground(w), nav = new Nav(w), make = (s = 11) => new Game(w, g, nav, s);
test('晨屿的五个支线都能做完，记进存档', () => {
  const bad = []; for (const m of make().missions.jobs.filter((q) => +q.id.slice(1) > 5)) { if (process.env.ONLY && !process.env.ONLY.split(',').includes(m.id)) continue; const G = make(); G.warm(); for (const q of G.missions.list) G.missions.done.add(q.id); const n = G.missions.done.size, j = G.missions.jobs.find((q) => q.id === m.id), r = autoplay(G, j); if (process.env.VERBOSE) console.log(m.id, r.result, r.t.toFixed(0) + 's', r.log.join(' ')); if (r.result !== 'pass') { bad.push(`${m.id} ${r.result}，停在 ${r.log.at(-1)}`); continue; } assert.ok(G.missions.jd.has(m.id)); assert.equal(G.missions.done.size, n); const B = make(); assert.ok(B.load(JSON.parse(JSON.stringify(G.dump())))); assert.ok(B.missions.jd.has(m.id)); assert.ok(!B.missions.marks().some((q) => q.m?.id === m.id)); }
  assert.deepEqual(bad, []);
});
