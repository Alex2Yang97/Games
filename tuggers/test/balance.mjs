// 电脑互打统计：node test/balance.mjs [局数]。每张地图一个线程，同时进行
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { Mine } from '../public/js/sim/mine.js';
import { think } from '../public/js/sim/bot.js';
import { MAPS } from '../public/js/sim/maps.js';

const N = isMainThread ? Number(process.argv[2] || 10) : workerData[1];
function play(map, opt) { const w = new Mine(map, opt), n = {}; let i = 0; while (w.phase !== 'done' && i++ < 60 * 400) { for (const p of w.pods) think(w, p); w.step(); for (const e of w.events) n[e.t] = (n[e.t] || 0) + 1; w.events.length = 0; } return [w, n]; }
const bots = (n, level = () => 1) => Array.from({ length: n }, (_, i) => ({ id: 'b' + i, color: i, team: i % 2, bot: true, level: level(i) }));
function report(m) {
  const out = [m.name], log = (...a) => out.push(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '));
  for (const n of [2, 4, 8]) {
    const wins = Array(n).fill(0), sum = {}; let top = 0, all = 0;
    for (let s = 1; s <= N; s++) { const [w, c] = play(m.id, { mode: 'ffa', seed: s * 977, players: bots(n) }); if (w.winner >= 0) wins[w.winner]++; top += w.ranking[0].total; all += w.docks.reduce((a, d) => a + d.score, 0); for (const k in c) sum[k] = (sum[k] || 0) + c[k]; }
    log(`  混战 ${n} 人 各船坞胜场 ${wins} 冠军均分 ${(top / N).toFixed(0)} 人均 ${(all / N / n).toFixed(0)}`, Object.fromEntries(['bank', 'stun', 'cut', 'blast', 'raid', 'miss'].map((k) => [k, +((sum[k] || 0) / N).toFixed(1)])));
  }
  const t = [0, 0, 0]; for (let s = 1; s <= N; s++) t[play(m.id, { mode: 'team', seed: s * 31, players: bots(8) })[0].winner + 1]++; log(`  对抗 平/红/蓝 ${t}`);
  const lv = [0, 0, 0]; for (let s = 1; s <= N; s++) { const [w] = play(m.id, { mode: 'ffa', seed: s * 53, players: bots(3, (i) => (i + s) % 3) }); lv[w.ranking[0].level]++; } log(`  水平 轻松/普通/高手 胜场 ${lv}`);
  for (const n of [1, 2, 4, 8]) log(`  赶工 ${n} 人 各关达标`, [0, 1, 2, 3, 4].map((stage) => { let ok = 0, r = 0; for (let s = 1; s <= N; s++) { const [w] = play(m.id, { mode: 'coop', seed: s * 71, stage, players: bots(n) }); ok += w.winner === 0; r += w.time; } return `${ok}/${N}(剩${(r / N).toFixed(0)}秒)`; }).join(' '));
  return out.join('\n');
}
if (isMainThread) await Promise.all(MAPS.map((_, i) => new Promise((ok, no) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: [i, N] }); w.on('message', (t) => console.log(t)); w.on('error', no); w.on('exit', ok); })));
else parentPort.postMessage(report(MAPS[workerData[0]]));
