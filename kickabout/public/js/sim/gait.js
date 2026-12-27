// 步态：速度对应的步频与支撑占比（参照人走路、慢跑、冲刺的实测数据）。规则用它决定脚什么时候能碰到球，画面用它决定脚什么时候落地
const V = [0, 1.4, 3, 4.5, 6.2, 8.4], F = [0.8, 0.98, 1.36, 1.54, 1.74, 2.12], D = [0.66, 0.6, 0.36, 0.3, 0.25, 0.22];
const at = (T, v) => { let i = 1; while (i < V.length - 1 && v > V[i]) i++; const k = Math.min(1, Math.max(0, (v - V[i - 1]) / (V[i] - V[i - 1]))); return T[i - 1] + (T[i] - T[i - 1]) * k; };
export const cadence = (v) => at(F, v), duty = (v) => at(D, v); // 每秒几个完整步伐；一只脚着地的时间占比
// 起脚到触球要多久：先有摆腿，脚碰到球的那一刻球才走
// 守门员手里的球在哪：[前, 右, 高]。抛球先往后摆再向前送，到 OUT 那一刻离手；鱼跃时跟着伸出去的手
export const OUT = { throw: 0.3, roll: 0.32 };
const PATH = { throw: [[0, 0.36, 0, 1.12], [0.15, -0.22, 0.32, 1.7], [0.3, 0.42, 0.22, 1.95]], roll: [[0, 0.36, 0, 1.12], [0.17, -0.2, 0.3, 0.86], [0.32, 0.6, 0.2, 0.3]] }, soft = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const flight = (lift) => Math.sqrt(2 * 9.8 * (0.05 + 0.17 * Math.min(1.8, Math.max(0, lift)))); // 鱼跃离地速度
export function carried(act, at, lift = 0) {
  const P = PATH[act]; if (P) { let i = 0; while (i < P.length - 2 && at > P[i + 1][0]) i++; const a = P[i], b = P[i + 1], k = soft(a[0], b[0], at); return [1, 2, 3].map((j) => a[j] + (b[j] - a[j]) * k); }
  if (act === 'dive') { const u = Math.max(0, at - 0.1), up = soft(0.95, 1.5, at), mid = soft(0.86, 1.18, at), tuck = soft(0.6, 0.86, at), z = Math.max(0.24, 0.95 + flight(lift) * u - 4.9 * u * u); return [0.2 + 0.16 * Math.max(up, tuck), (1.08 * soft(0.02, 0.32, at) - 0.42 * tuck) * (1 - mid), /* 落地后抱进怀里 */ z + (1.12 - z) * up]; }
  return [0.36, 0, 1.12];
}
export const HIT = { kick: 0.11, pass: 0.09, head: 0.13 };
