// 电脑互踢，看比分、节奏和水平差距：node test/balance.mjs [场数]
import os from 'node:os';
import { Worker, isMainThread, workerData } from 'node:worker_threads';
import { Match } from '../public/js/sim/match.js';
const N = Number(process.argv[2] || 20), people = (n, lv) => Array.from({ length: n * 2 }, (_, i) => ({ id: 'b' + i, name: 'b' + i, color: i % 8, team: i % 2, bot: true, level: lv[i % 2] }));
function run(o, label) {
  const sum = { goals: 0, own: 0, win: [0, 0, 0], golden: 0, ev: {}, saves: 0, shots: 0, ms: 0, stuck: 0 };
  for (let s = 0; s < N; s++) {
    const w = new Match({ ...o, seed: s + 1 }), t0 = performance.now(); let n = 0; while (w.phase !== 'done' && n++ < 120 * 500) { w.step(); for (const e of w.events) { sum.ev[e.t] = (sum.ev[e.t] || 0) + 1; if (e.t === 'goal' && e.own) sum.own++; } w.events.length = 0; }
    if (w.phase !== 'done') sum.stuck++; sum.ms += ((performance.now() - t0) / n) * 1000; sum.golden += w.golden; sum.win[w.winner < 0 ? 2 : Math.min(1, w.winner)]++; for (const m of w.men) { sum.shots += m.shots; sum.saves += m.saves; sum.goals += m.goals; }
  }
  const e = sum.ev, p = (k) => ((e[k] || 0) / N).toFixed(1); console.log(`${label.padEnd(16)} 进球 ${(sum.goals / N).toFixed(1)} 乌龙 ${(sum.own / N).toFixed(1)} 射门 ${(sum.shots / N).toFixed(1)} 扑救 ${(sum.saves / N).toFixed(1)} 传球 ${p('pass')} 断球 ${p('steal')} 铲 ${p('slide')} 犯规 ${p('foul')} 撞 ${p('bump')} 门柱 ${p('post')} 重置 ${p('drop')} 胜 ${sum.win.join('/')} 金球 ${sum.golden} 未结束 ${sum.stuck} 每步 ${(sum.ms / N).toFixed(0)}µs`);
}
const jobs = [
  ...[2, 3, 4, 5, 8].map((n) => [{ mode: 'team', players: people(n, [1, 1]) }, `${n} 对 ${n}`]), ...['rain', 'roof', 'sand'].map((f) => [{ mode: 'team', field: f, players: people(3, [1, 1]) }, '3 对 3 ' + f]),
  [{ mode: 'team', players: people(3, [0, 1]) }, '轻松 对 普通'], [{ mode: 'team', players: people(3, [1, 2]) }, '普通 对 高手'], ...[3, 4, 6, 8].map((n) => [{ mode: 'ffa', players: people(n, [1, 1]).slice(0, n) }, `各守一门 ${n}`]),
];
if (isMainThread) { let next = 0; const go = () => { if (next < jobs.length) new Worker(new URL(import.meta.url), { workerData: next++, argv: process.argv.slice(2) }).on('exit', go); }; for (let i = 0; i < Math.max(1, Math.min(6, os.cpus().length - 2)); i++) go(); } else run(...jobs[workerData]); // 每种情况一个线程
