// 用机器人把整条主线从头打到尾，保证每一步都能触发、都能完成。
import test from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../public/js/sim/world.js';
import { Ground, buildJunctions } from '../public/js/sim/ground.js';
import { Nav } from '../public/js/sim/nav.js';
import { Game, blankInput } from '../public/js/sim/game.js';
import { autoplay } from './bot.js';

const w = generate(); buildJunctions(w); const g = new Ground(w), nav = new Nav(w), DT = 1 / 60;
test('主线十个任务都能完成', () => {
  const G = new Game(w, g, nav, 11), bad = []; G.warm();
  for (const m of G.missions.list) { if (process.env.ONLY && !process.env.ONLY.split(',').includes(m.id)) continue; const r = autoplay(G, m); if (process.env.VERBOSE) console.log(m.id, r.result, r.t.toFixed(0) + 's', r.log.join(' ')); if (r.result !== 'pass') { bad.push(`${m.id} ${r.result}，停在 ${r.log.at(-1)}`); if (G.missions.cur) G.missions.fail('测试中止'); } if (G.me.car) G.leave(); G.police.clear(); for (let i = 0; i < 600 && (G.me.dead || G.fading); i++) G.step(DT, blankInput()); G.ev.length = 0; }
  assert.deepEqual(bad, []); if (!process.env.ONLY) assert.equal(G.missions.done.size, G.missions.list.length);
});
