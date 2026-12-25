// 电脑互打统计：node test/balance.mjs [局数]。每张地图一个线程，同时进行
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { Battle } from '../public/js/sim/battle.js';
import { think } from '../public/js/sim/bot.js';
import { MAPS } from '../public/js/sim/maps.js';

const CASES = [['team', 0], ['team', 1], ['coop', 0], ['coop', 2], ['coop', 5]]; // 对抗：第二项为 1 时交换先后手；守基地：第几关
if (isMainThread) {
  const N = Number(process.argv[2] || 10), sum = {};
  await Promise.all(MAPS.map((m, i) => new Promise((ok, no) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: [i, N] });
    w.on('error', no); w.on('exit', ok);
    w.on('message', (rows) => { console.log(m.name); for (const r of rows) { console.log('  ', r.k, JSON.stringify(r.wins), `平均 ${r.secs} 秒，每分钟击毁 ${r.rate}`); const s = (sum[r.k] ||= {}); for (const [a, b] of Object.entries(r.wins)) s[a] = (s[a] || 0) + b; } });
  })));
  console.log('合计', sum);
} else {
  const [mi, N] = workerData;
  parentPort.postMessage(CASES.map(([mode, opt]) => {
    const wins = {}; let secs = 0, kills = 0;
    for (let seed = 1; seed <= N; seed++) {
      const players = Array.from({ length: mode === 'coop' ? 4 : 8 }, (_, i) => ({ id: 'b' + i, team: (i + opt) % 2, color: i, bot: true, level: 1 }));
      const w = new Battle(MAPS[mi], { mode, time: 180, seed: seed * 977, stage: mode === 'coop' ? opt : 0, players });
      let n = 0; while (w.phase !== 'done' && n++ < 60 * 400) { for (const t of w.tanks) think(w, t); w.step(); kills += w.events.filter((e) => e.t === 'boom').length; w.events.length = 0; }
      const k = w.phase !== 'done' ? '没打完' : mode === 'team' ? ['红', '蓝'][w.winner] || '平' : w.winner === 0 ? '守住' : w.bases[0].hp <= 0 ? '基地被毁' : '命用完'; wins[k] = (wins[k] || 0) + 1; secs += w.t;
    }
    return { k: `${mode}-${opt}`, wins, secs: Math.round(secs / N), rate: (kills / secs * 60).toFixed(0) };
  }));
}
