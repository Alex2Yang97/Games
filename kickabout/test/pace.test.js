// 自动画质：慢了要降，别的程序抢完显卡以后要升回来，真带不动的机器不能反复横跳
import test from 'node:test'; import assert from 'node:assert/strict'; import { View } from '../public/js/host/view.js';
const play = (cost, sec) => { const v = { scale: 1, cap: 1, times: [], good: 0, calm: 0, resize() {} }, log = []; let now = 1000, lite = 0; while (now < sec * 1000) { const ms = Math.max(16.7, cost(now / 1000, v)); now += ms; const was = !!v.lite; View.prototype.pace.call(v, ms, now); if (was !== !!v.lite) lite++; log.push([now / 1000, v.scale, !!v.lite, ms]); } return { v, log, lite }; };
test('别的程序抢一阵显卡之后，画质会完全恢复', () => {
  const { v, log } = play((t, v) => (t > 20 && t < 50 ? 34 : 12), 400); assert.ok(log.some((x) => x[1] < 0.9 || x[2]), '抢的时候降过'); assert.ok(v.scale > 0.97, `分辨率 ${v.scale.toFixed(2)}`); assert.ok(!v.lite, '精简模式已取消');
});
test('真带不动的机器：大部分时间流畅，不会反复切换', () => {
  const { log, lite } = play((t, v) => (v.lite ? 5 : 14) + 9 * v.scale ** 2, 1200), late = log.filter((x) => x[0] > 60), slow = late.filter((x) => x[3] > 19).length / late.length; assert.ok(slow < 0.05, `慢帧占 ${(slow * 100).toFixed(1)}%`); assert.ok(lite < 14, `切换 ${lite} 次`);
});
