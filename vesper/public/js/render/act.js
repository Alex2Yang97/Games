// 细微的表演：说话的口型、眨眼、目光、情绪，手指的姿势，衣摆和头发的惯性。只算数，不碰画面；结果写进人物贴图里那一行。
import * as THREE from 'three';
import { G } from './gfx.js';

// 表情组，顺序和 tools/people.py 的 UNITS 一致
export const FACE = { blink: 0, squint: 1, wide: 2, up: 3, worry: 4, angry: 5, smile: 6, grin: 7, frown: 8, press: 9, jaw: 10, ee: 11, oo: 12, sneer: 13 }, NE = 14;
const hash = (n) => { const v = Math.sin(n * 12.9898) * 43758.5453; return v - Math.floor(v); }, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, ease = (t) => t * t * (3 - 2 * t);
// 口型：张嘴、咧、圆、闭、撇
const VIS = [[0.78, 0.1, 0, 0, 0], [0.42, 0.55, 0, 0, 0.05], [0.4, 0, 0.85, 0, 0], [0.04, 0, 0, 0.85, 0], [0.3, 0.25, 0.15, 0, 0.12], [0.55, 0.3, 0.1, 0, 0], [0.18, 0.1, 0.55, 0.1, 0], [0.12, 0.4, 0, 0.15, 0.2]];
export const st = (a) => a.mime ||= { t: -9, f: new Float32Array(16), h: new Float32Array(20), n: 0, hem: new Float32Array(6), hair: new Float32Array(6), p: new Float32Array(6), ready: 0, tw: [null, null] };
const F = new Float32Array(16);
export function face(d, o, a) {
  const S = st(a), t = (a.time || 0) + (a.seed || 0) * 7.3, sd = (a.seed || 0) * 91.7 + 3, dt = clamp((a.time || 0) - (S.ft ?? -9), 0, 0.2), fresh = S.ft === undefined || (a.time || 0) - S.ft > 0.5; S.ft = a.time || 0; F.fill(0); const talk = a.talk || 0;
  if (a.dead || a.rag || a.sleep) { F[0] = a.dead || a.sleep ? 1 : 0.55; F[10] = 0.16; F[4] = a.sleep ? 0 : 0.3; } else {
    // 情绪：高兴、生气、害怕、难过、使劲
    const joy = Math.max(0, a.smile || 0), sad = Math.max(0, -(a.smile || 0)), up = a.brow === undefined ? (a.kind === 'gang' ? -0.7 : 0) : a.brow, fear = a.flee || a.hands ? 1 : a.scared > 0 ? 0.7 : 0, mad = Math.max(0, -up, a.foe && !fear ? 0.75 : 0, a.aim > 0.5 ? 0.45 : 0), eff = Math.max(a.punch > 0 ? 0.8 : 0, a.stag > 0 ? 1 : 0, a.run > 0.6 && a.move > 0.7 ? 0.35 : 0);
    // 没事的时候脸上也有一点点动静：抿嘴、挑眉、似笑非笑
    const m = Math.floor(t * 0.29 + sd), u = t * 0.29 + sd - m, w = ease(clamp(Math.min(u, 1 - u) * 5, 0, 1)) * (1 - Math.min(1, talk * 2 + fear + eff)), q = hash(m), k = 0.16 + 0.4 * hash(m + 0.5);
    if (q < 0.2) F[9] += w * k; else if (q < 0.36) F[3] += w * k; else if (q < 0.58) F[6] += w * k * 0.8; else if (q < 0.7) F[4] += w * k * 0.7; else if (q < 0.8) F[1] += w * k;
    { const c = 1 - Math.min(1, joy + sad + mad + fear + eff); F[4] += 0.14 * c; F[6] += 0.1 * c; } // 平静时眉头是松的
    F[6] += joy * 0.85; F[7] += joy * joy * 0.5; F[1] += joy * 0.22 + mad * 0.4 + eff * 0.45; F[8] += sad * 0.8 + mad * 0.22; F[4] += sad * 0.7 + fear * 0.9; F[3] += Math.max(0, up) * 0.75 + fear * 0.6; F[5] += mad * 0.95 + eff * 0.5; F[2] += fear * 0.85 + Math.max(0, up) * 0.2; F[10] += fear * 0.3 + (a.run > 0.6 && a.move > 0.7 ? 0.14 + Math.sin(t * 5) * 0.06 : 0) + (a.stag > 0 ? 0.35 : 0); F[13] += eff * 0.45 + mad * 0.2; F[11] += fear * 0.35 + eff * 0.4;
    if (talk > 0.02) { // 每秒七八个口型，前后相接；重音处抬眉
      const v = t * 7.4 + Math.sin(t * 1.9) * 0.8, n = Math.floor(v), b = ease(clamp((v - n) * 1.35, 0, 1)), A = VIS[Math.floor(hash(n + sd) * 8)], B = VIS[Math.floor(hash(n + 1 + sd) * 8)], g = clamp(talk * 1.35, 0, 1), f = (i) => lerp(A[i], B[i], b) * g; F[10] += f(0) * 0.62; F[11] += f(1) * 0.7; F[12] += f(2) * 0.85; F[9] += f(3) * 0.8; F[8] += f(4) * 0.6; const e = Math.floor(t * 0.9 + sd), x = t * 0.9 + sd - e, y = ease(clamp(Math.min(x, 1 - x) * 4, 0, 1)); if (hash(e + 0.3) > 0.45) F[3] += y * 0.45 * g; else F[1] += y * 0.25 * g; F[6] += 0.1 * g;
    }
    F[10] = Math.min(F[10], 0.85); F[9] *= 1 - Math.min(1, F[10] * 1.4);
    // 目光：停一会儿，跳一下；大幅转眼时顺便眨眼
    const n = Math.floor(t * 0.8 + Math.sin(t * 0.5) * 0.6), g = hash(n + sd); F[14] = a.eye ?? (g < 0.45 ? 0 : (g - 0.725) * 3) * (talk > 0.02 ? 0.5 : 1); F[15] = (hash(n + 0.7) - 0.6) * (a.eye === undefined ? 0.7 : 0.2) + (a.phone ? -0.8 : 0) + Math.sin(t * 9.1) * Math.sin(t * 3.7) * 0.03; if (g !== S.g) { if (Math.abs(g - (S.g ?? g)) > 0.4) S.bl = t; S.g = g; }
    const p = 2.6 + hash(sd) * 2.2, z = t % p, bl = Math.min(z, t - (S.bl ?? -9)), c = bl < 0.07 ? ease(bl / 0.07) : bl < 0.24 ? 1 - ease((bl - 0.07) / 0.17) : 0; F[0] = Math.max(a.shut || 0, c) * (1 - 0.12 * Math.min(1, F[1])) + Math.max(0, -F[15]) * 0.24 + Math.max(0, joy) * 0.06;
  }
  const s = S.f, r = fresh ? 1 : 1 - Math.exp(-dt * 9), fast = fresh ? 1 : 1 - Math.exp(-dt * 26); for (let i = 0; i < 16; i++) { s[i] += (F[i] - s[i]) * (i === 0 ? 1 : i > 8 && i < 13 || i > 13 ? fast : r); d[o + i] = s[i]; }
}
// 手势：四指弯曲、拇指收拢、拇指弯、张开、手腕屈、手腕侧偏、前臂旋转
export const HAND = {
  rest: [0, 0.08, 0.16, 0.24, 0.15, 0.1, 0, 0, 0, 0], open: [-0.24, -0.22, -0.18, -0.12, -0.2, -0.1, 0.8, -0.1, 0, -0.9], up: [-0.26, -0.24, -0.2, -0.14, -0.2, -0.1, 0.9, 0, 0, 1.0], palm: [-0.05, 0, 0.06, 0.16, -0.1, 0, 0.45, -0.15, 0, -1.35], flat: [-0.3, -0.3, -0.28, -0.26, 0.1, 0, 0, 0, 0, 0.9],
  fist: [1.02, 1.06, 1.08, 1.08, 0.75, 0.6, 0, -0.05, 0, 0.3], loose: [0.55, 0.62, 0.7, 0.76, 0.4, 0.3, 0, 0, 0, 0], point: [-0.24, 0.95, 1.0, 1.02, 0.7, 0.6, 0, 0, 0, -0.2], pinch: [0.55, 0.4, 0.22, 0.12, 0.6, 0.2, 0.3, -0.2, 0, -0.7],
  grip: [0.8, 0.84, 0.88, 0.92, 0.6, 0.4, 0, 0, 0, 0.3], hold: [0.4, 0.42, 0.46, 0.52, 0.2, 0.15, 0.2, 0, 0, -1.9], gun: [0.3, 0.8, 0.85, 0.88, 0.45, 0.3, 0, 0, 0, -0.41], fore: [0.55, 0.6, 0.62, 0.62, 0.1, 0.1, 0, 0, 0, -1.6], cup: [0.6, 0.66, 0.7, 0.72, 0.3, 0.3, 0, 0, 0, -0.5],
  clasp: [0.3, 0.34, 0.38, 0.42, 0.1, 0.1, 0, 0, 0, 0], thigh: [0.12, 0.14, 0.18, 0.24, 0.1, 0.05, 0.2, 0, 0, 0],
  film: [0.35, 0.5, 0.55, 0.6, 0.1, 0.1, 0.2, 0, 0, -0.5], limp: [0.18, 0.24, 0.3, 0.36, 0.1, 0.15, 0, 0.35, 0, 0], lap: [0.1, 0.12, 0.16, 0.22, 0, 0, 0.1, 0.1, 0, 0.9], tense: [0.35, 0.3, 0.32, 0.4, -0.1, 0.2, 0.7, -0.35, 0, 0.4] };
const H = HAND, TALK = ['open', 'palm', 'pinch', 'palm', 'point', 'rest', 'open', 'pinch'];
export function hands(d, o, a) {
  const S = st(a), t = (a.time || 0) + (a.seed || 0) * 5.1, sd = (a.seed || 0) * 37.1, dt = clamp((a.time || 0) - S.t, 0, 0.2), fresh = (a.time || 0) - S.t > 0.5 || S.t < 0; S.t = a.time || 0;
  for (let s = 0; s < 2; s++) { // 0 左 1 右
    let k = 'rest', mul = 1, fx = 0, dv = 0, tw = 0, sp = 9; const R = s === 1, sg = R ? -1 : 1, armed = a.gun && a.weapon !== 0, m = a.move || 0;
    if (a.dead || a.rag || a.fall > 0.5) k = 'limp'; else if (a.punch > 0 || a.foe && !a.gun) { k = 'fist'; sp = 22; } else if (a.aim > 0.3) k = R ? 'gun' : a.gun === 2 ? 'fore' : 'cup'; else if (a.gun === 2) k = R ? 'gun' : 'fore'; else if (a.gun === 1 && R) k = 'gun'; else if (a.hands) k = 'up'; else if (a.filming > 0) k = 'film'; else if (a.phone && R || a.umb && R || a.rod) { k = a.umb || a.rod ? 'grip' : 'hold'; } else if (a.hail > 0 && R || a.wave > 0 && R) { k = 'up'; fx = Math.sin(t * 11) * 0.3; } else if (a.base && a.ride !== undefined || a.base) k = 'grip'; else if (a.pat > 0 && R || a.swim) k = 'flat'; else if (a.dive > 0 || a.air > 0.5) k = 'tense'; else if (a.arms > 0.4) k = 'clasp'; else if (a.kneel || a.crouch) k = 'loose';
    else if (a.gest > 0.15) { const n = Math.floor(t * 0.75 + s * 0.43 + sd), u = t * 0.75 + s * 0.43 + sd - n; k = TALK[Math.floor(hash(n + s * 7.7) * 8)]; mul = Math.min(1, a.gest * 1.4); fx = Math.sin(t * 2.6 + s) * 0.18 * mul; dv = Math.sin(t * 1.9 + s * 2) * 0.12 * mul; if (u < 0.12) fx += 0.12; } else if (a.sit) k = a.bench ? 'thigh' : 'lap'; else if (a.dance) { k = hash(Math.floor(t * 0.9) + s) > 0.5 ? 'open' : 'loose'; fx = Math.sin(t * 7.2) * 0.25; }
    else { // 走路时手腕落后于手臂；站着时偶尔捻捻手指、握一下
      const c = Math.cos(a.phase || 0) * sg; fx = (-c * 0.2 + Math.sin(a.phase || 0) * sg * 0.12) * m; if (a.run > 0.5 && m > 0.5) { k = 'loose'; mul = Math.min(1, a.run * 1.2); } const n = Math.floor(t * 0.22 + s * 0.6 + sd), u = (t * 0.22 + s * 0.6 + sd - n) * 4; if (m < 0.2 && hash(n + s * 3.1) > 0.55 && u < 1) { k = hash(n + 1.7) > 0.5 ? 'loose' : 'open'; mul = Math.sin(u * Math.PI) * 0.8; }
    }
    const P = H[k], Z = H.rest, h = S.h, e = fresh ? 1 : 1 - Math.exp(-dt * sp), q = s * 10; for (let i = 0; i < 10; i++) { let v = lerp(Z[i], P[i], mul); if (i < 4) v += Math.sin(t * 0.9 + i * 1.1 + s * 2 + sd) * 0.05 + Math.sin(t * 2.3 + i * 2.1) * 0.02; if (i === 7) v += fx; if (i === 8) v += dv; if (i === 9) v = S.tw[s] !== null ? S.tw[s] : (v + tw) * -sg; h[q + i] += (v - h[q + i]) * e; d[o + q + i] = h[q + i]; }
  }
}
// 衣摆、头发：挂在胯上和头上的两个阻尼摆，跟着身体的加速度和风甩
const V = new THREE.Vector3();
export function sway(d, o, a, W, J) {
  const S = st(a), t = a.time || 0, dt = Math.min(0.05, t - (S.st ?? -9)), jump = t - (S.st ?? -9) > 0.3 || t < (S.st ?? 0), g = G.uWind.value, gust = 0.6 + 0.4 * Math.sin(t * 0.7 + (a.x || 0) * 0.05) + 0.3 * Math.sin(t * 1.9 + (a.z || 0) * 0.07), wk = (0.5 + 1.8 * G.uRain.value) * gust * (a.inside ? 0 : 1); S.st = t;
  for (let i = 0; i < 2; i++) {
    const s = i ? S.hair : S.hem, p = i * 3; V.copy(J[i ? 2 : 0]); V.applyMatrix4(W0.copy(W[i ? 2 : 0])); if (jump || S.ready < 2) { S.p[p] = V.x; S.p[p + 1] = V.y; S.p[p + 2] = V.z; s.fill(0); if (i) S.ready++; } else if (dt > 1e-4) {
      const vx = clamp((V.x - S.p[p]) / dt, -25, 25), vy = clamp((V.y - S.p[p + 1]) / dt, -12, 12), vz = clamp((V.z - S.p[p + 2]) / dt, -25, 25); S.p[p] = V.x; S.p[p + 1] = V.y; S.p[p + 2] = V.z;
      const drag = i ? 0.030 : 0.024, lim = i ? 0.17 : 0.15, K = i ? 90 : 70, D = i ? 7 : 6.5; const tx = (g.x * wk - vx) * drag, tz = (g.y * wk - vz) * drag, ty = -vy * 0.02; // 稳定时被风和前进的气流往后带
      for (const [j, T] of [[0, tx], [1, ty], [2, tz]]) { const T1 = clamp(T, -lim, lim); s[3 + j] += ((T1 - s[j]) * K - s[3 + j] * D) * dt; s[j] = clamp(s[j] + s[3 + j] * dt, -lim * 1.3, lim * 1.3); }
    }
    const q = o + (i ? 4 : 0); d[q] = s[0]; d[q + 1] = s[1]; d[q + 2] = s[2]; d[q + 3] = clamp((Math.hypot(s[0], s[2]) * 0.16 + 0.003 * wk) * (i ? 0.7 : 1), 0, 0.022);
  }
}
const W0 = new THREE.Matrix4();
