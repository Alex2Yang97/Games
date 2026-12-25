// 平衡性模拟：node test/balance.mjs [场数]。让电脑互打，统计胜率、击飞百分比和时长
import { Brawl } from '../public/js/sim/brawl.js'; import { think } from '../public/js/sim/bot.js'; import { CHARS } from '../public/js/sim/fighters.js'; import { STAGES } from '../public/js/sim/stages.js';
const N = Number(process.argv[2] || 40), st = Object.fromEntries(CHARS.map((c) => [c.id, { n: 0, win: 0, rank: 0, kos: 0, dealt: 0, falls: 0 }])), koPct = [], solo = [0, 0]; let secs = 0, timeouts = 0, slow = 0; const pctNow = {};
for (let g = 0; g < N; g++) {
  const w = new Brawl(STAGES[g % 4], CHARS.map((_, i) => CHARS[(i + g) % 8]).map((c, i) => ({ id: 'b' + i, name: c.name, color: i, char: c.id, bot: true, level: 2 })).slice(0, g % 2 ? 4 : 8), { stocks: 3, time: 300, seed: g + 1 }), t0 = performance.now();
  while (w.phase !== 'done') { for (const f of w.fighters) { think(w, f); pctNow[f.i] = f.pct; } w.step(); for (const e of w.events) if (e.type === 'ko') { koPct.push(pctNow[e.i]); solo[e.by < 0 ? 0 : 1]++; } w.events.length = 0; for (const f of w.fighters) if (!Number.isFinite(f.x + f.y + f.vx + f.vy + f.pct)) throw new Error('NaN ' + f.char); }
  slow += (performance.now() - t0) / w.tick; secs += w.tick / 60; if (w.time <= 0) timeouts++; for (const f of w.fighters) { const s = st[f.char]; s.n++; s.win += f.rank === 1; s.rank += f.rank / w.fighters.length; s.kos += f.kos; s.dealt += f.dealt; s.falls += f.falls; }
}
koPct.sort((a, b) => a - b); console.log(`平均 ${(secs / N).toFixed(0)} 秒，超时 ${timeouts}/${N}，击飞时中位 ${koPct[koPct.length >> 1] | 0}%（10–90 分位 ${koPct[(koPct.length * 0.1) | 0] | 0}–${koPct[(koPct.length * 0.9) | 0] | 0}），自己掉下去 ${solo[0]}，被打出去 ${solo[1]}，每步 ${(slow / N).toFixed(3)}ms`);
console.table(Object.fromEntries(Object.entries(st).map(([k, s]) => [k, { 胜率: +(s.win / s.n).toFixed(2), 平均名次: +(s.rank / s.n).toFixed(2), 击杀: +(s.kos / s.n).toFixed(1), 伤害: Math.round(s.dealt / s.n), 坠落: +(s.falls / s.n).toFixed(1) }])));
