// 观众席演员：骨骼始终是刚体、动作连续、不陷进地里；进球时两边球迷反应不同
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Fans, ROWS_N, SEATED, STANDING } from '../public/js/host/fans.js';

const buf = fs.readFileSync(new URL('../public/models/crowd.bin', import.meta.url)), { joints: J, lods } = JSON.parse(buf.subarray(4, 4 + buf.readUInt32LE(0)).toString()), N = SEATED + STANDING;
const at = (f, row, b, p = J[b]) => { const o = row * 64 * 4 + b * 12, D = f.data; return [0, 1, 2].map((r) => D[o + r * 4] * p[0] + D[o + r * 4 + 1] * p[1] + D[o + r * 4 + 2] * p[2] + D[o + r * 4 + 3]); };
const run = (f, secs, each, dt = 1 / 60) => { for (let t = 0; t < secs; t += dt) { f.update(dt, 0.3); each?.(t); } };

test('骨骼不变形，动作不突跳，脚不陷进看台', () => {
  const f = new Fans(J); run(f, 2); let last = null, worst = 0, low = 9; f.react('goal', 0);
  run(f, 12, () => {
    const now = []; for (let r = 0; r < ROWS_N; r++) { for (const b of [4, 7, 8, 11, 12, 15, 19]) now.push(...at(f, r, b)); low = Math.min(low, at(f, r, 15)[1], at(f, r, 19)[1]);
      for (const b of [0, 2, 4, 6, 7, 10, 11, 13, 14]) { const o = r * 256 + b * 12, D = f.data; for (let k = 0; k < 3; k++) { const l = Math.hypot(D[o + k * 4], D[o + k * 4 + 1], D[o + k * 4 + 2]); assert.ok(Math.abs(l - 1) < 1e-3, `第 ${r} 人骨头 ${b} 变形 ${l}`); } } }
    assert.ok(now.every(Number.isFinite)); if (last) for (let i = 0; i < now.length; i++) worst = Math.max(worst, Math.abs(now[i] - last[i])); last = now;
  });
  assert.ok(worst < 0.16, `一帧里最多动了 ${worst.toFixed(3)} 米`); assert.ok(low > -0.02, `脚踝最低 ${low.toFixed(3)}`);
});

test('进球：得分一方跳起来，失球一方不跳，工作人员不动声色', () => {
  const f = new Fans(J); run(f, 1); f.react('goal', 1); const top = new Float64Array(ROWS_N); run(f, 3, () => { for (let r = 0; r < ROWS_N; r++) top[r] = Math.max(top[r], at(f, r, 15)[1]); });
  const jump = (side) => { let n = 0; for (let i = 0; i < N; i++) if (top[side * N + i] > J[15][1] + 0.06) n++; return n / N; };
  assert.ok(jump(1) > 0.9, `得分方只有 ${jump(1)} 跳起来`); assert.ok(jump(0) < 0.1, `失球方有 ${jump(0)} 在跳`); for (let r = 3 * N; r < ROWS_N; r++) assert.ok(top[r] < J[15][1] + 0.06);
  run(f, 40); assert.ok(f.cast.slice(0, 3 * N).filter((a) => !a.tall && a.cur[0] < -0.3).length > 3 * SEATED * 0.7, '欢呼过后应该坐回去');
});

test('观众模型：三档细节，越远越省', () => { for (const l of lods) { const t = l.map((g) => g.i[1] / 3); assert.ok(t[0] < 950 && t[1] < 520 && t[2] < 200, t.join()); } });
