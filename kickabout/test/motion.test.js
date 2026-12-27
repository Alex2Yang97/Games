// 动作的硬指标：落地的脚不滑、姿势不跳变、身体不陷进地里
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Rig, GAITS, LFT, RFT, LTO, RTO, LSH, RSH, HIPS, HEAD, LFA, RFA, LHA, RHA } from '../public/js/host/motion.js';
import { ACTS, ACT_TIME } from '../public/js/sim/match.js';
import { cadence, carried, OUT } from '../public/js/sim/gait.js';

const buf = fs.readFileSync(new URL('../public/models/body.bin', import.meta.url)), { joints, parent } = JSON.parse(buf.subarray(4, 4 + buf.readUInt32LE(0)).toString()).meta;
// 按 60 帧推进：drive(t) 返回这一刻想要的速度、朝向和动作
export function walk(drive, secs, dt = 1 / 60, seed = 1.3) {
  const r = new Rig(joints, parent, 1, seed), o = { x: 0, z: 0, phase: 0, act: 0, at: 0, vx: 0, vz: 0 }, out = []; let act = 'run', yaw = 0;
  for (let t = 0; t < secs; t += dt) {
    const d = drive(t), v = Math.hypot(d.vx, d.vz); o.vx = d.vx; o.vz = d.vz; o.x += d.vx * dt; o.z += d.vz * dt; o.phase += cadence(v) * Math.min(1, v / 0.4) * dt; if ((d.act || 'run') !== act) { act = d.act || 'run'; o.at = 0; } else o.at += dt; yaw = d.yaw ?? yaw;
    r.update(dt, { ...o, yaw, act: ACTS.indexOf(act), left: (ACT_TIME[act] || 0) - o.at, chg: -1, lift: 1, side: 1, ball: { x: o.x + (act === 'kick' || act === 'pass' ? -0.12 : 0), y: act === 'head' ? 1.75 : 0.17, z: o.z + (act === 'kick' || act === 'pass' ? 0.5 + Math.max(0, o.at - (act === 'kick' ? 0.11 : 0.09)) * 9 : act === 'head' ? 0.25 : 5) }, owner: false, gk: false, calling: false, tired: 0, sad: false, time: t });
    out.push({ t, act, on: r.feet.map((f) => f.on), toe: [LTO, RTO].map((b) => r.p[b].clone()), foot: [LFT, RFT].map((b) => r.p[b].clone()), q: r.w.map((q) => q.clone()), hip: r.p[HIPS].clone(), hw: r.p.map((p) => p.clone()), low: Math.min(...[HEAD, HIPS, LSH, RSH, LFA, RFA].map((b) => r.p[b].y)), n: r.p.every((p) => Number.isFinite(p.x + p.y + p.z)) });
  } return out;
}
const R0 = joints[LTO][1], SOLE = joints[LFT][1];
// 贴着地的那一端（脚跟或前脚掌）才算接触点；它在地面上移动的速度就是滑步
const slips = (f, dt = 1 / 60) => f.slice(1).flatMap((b, i) => [0, 1].filter((s) => f[i].on[s] && b.on[s] && b.t > 0.5 && b.act === 'run').map((s) => { const a = f[i], v = []; for (const [k, r] of [['toe', R0], ['foot', SOLE]]) if (b[k][s].y < r + 0.03 && a[k][s].y < r + 0.03) v.push(Math.hypot(b[k][s].x - a[k][s].x, b[k][s].z - a[k][s].z) / dt); return v.length ? Math.min(...v) : -1; }).filter((v) => v >= 0));
const spin = (f, dt = 1 / 60) => { let m = 0, at = ''; for (let i = 1; i < f.length; i++) if (f[i].t > 0.3) f[i].q.forEach((q, b) => { const w = q.angleTo(f[i - 1].q[b]) / dt; if (w > m) { m = w; at = `骨 ${b} t=${f[i].t.toFixed(2)} ${f[i].act}`; } }); return [m, at]; };

for (const [name, drive] of Object.entries({
  走: () => ({ vx: 0, vz: 1.4 }), 慢跑: () => ({ vx: 0, vz: 3.4 }), 快跑: () => ({ vx: 0, vz: 6.1 }), 冲刺: () => ({ vx: 0, vz: 8.3 }), 横移: () => ({ vx: 3, vz: 0, yaw: 0 }), 后退: () => ({ vx: 0, vz: -3, yaw: 0 }),
  急停: (t) => ({ vx: 0, vz: Math.max(0, Math.min(6, 6 - (t - 1) * 23)) }), 急转: (t) => { const a = Math.max(0, Math.min(1.6, (t - 1) * 5)); return { vx: 6 * Math.sin(a), vz: 6 * Math.cos(a), yaw: a }; },
})) test('步态 ' + name + '：落地的脚不滑，关节转速不超过人的极限', () => {
  const f = walk(drive, 3), s = slips(f).sort((a, b) => a - b), [w, at] = spin(f); assert.ok(f.every((x) => x.n)); assert.ok(s.length > 20); assert.ok(s[Math.floor(s.length * 0.97)] < 0.5, `滑步 ${s.slice(-6).map((x) => x.toFixed(2))}`); assert.ok(w < 62, `转速 ${w.toFixed(1)} rad/s ${at}`); assert.ok(f.every((x) => x.t < 0.1 || Math.min(x.foot[0].y, x.foot[1].y) > 0.06), '脚陷进地里');
});
for (const a of ACTS) if (a !== 'run') test('动作切换：' + a + ' 接得上、不跳变、不陷地', () => {
  const f = walk((t) => ({ vx: 0, vz: a === 'hold' || a === 'throw' || a === 'roll' ? 0 : 4, act: t > 1 && t < 1 + Math.min(1.2, ACT_TIME[a] || 0.5) ? a : 'run' }), 2.8), [w, at] = spin(f); assert.ok(f.every((x) => x.n), a); assert.ok(w < (75), `${a} 转速 ${w.toFixed(1)} ${at}`); assert.ok(Math.min(...f.map((x) => x.low)) > 0.0, `${a} 陷地 ${Math.min(...f.map((x) => x.low))}`);
});
for (const gap of [0.7, 3, 15]) test(`重新站位 ${gap} 米：脚跟着人走，不留在原地`, () => {
  for (const v of [0, 5]) {
    const r = new Rig(joints, parent, 1, 1.3), step = (x, z, vz, t) => r.update(1 / 60, { x, z, yaw: 0, vx: 0, vz, act: 0, at: t, left: 0, phase: t * 2, chg: -1, lift: 0, side: 1, ball: { x: 9, y: 0.2, z: 9 }, owner: false, gk: false, calling: false, tired: 0, sad: false, time: t });
    let z = 0, t = 0; for (; t < 1.5; t += 1 / 60) step(0, (z += v / 60), v, t); for (let k = 0; k < 12; k++) { step(gap, z, 0, (t += 1 / 60)); for (const b of [LFT, RFT]) assert.ok(Math.hypot(r.p[b].x - gap, r.p[b].z - z) < 0.45, `第 ${k} 帧脚离身体 ${Math.hypot(r.p[b].x - gap, r.p[b].z - z).toFixed(2)}`); assert.ok(r.p[HIPS].y > 0.8, `第 ${k} 帧骨盆 ${r.p[HIPS].y.toFixed(2)}`); }
  }
});
test('对抗、欢呼、抱头、横移、踩球：来去都平滑，踩球时脚在球顶上', () => {
  const r = new Rig(joints, parent, 1, 1.3), f = []; let x = 0, z = 0, ph = 0, top = 0;
  for (let t = 0; t < 12; t += 1 / 60) {
    const k = Math.floor(t / 2), on = t % 2 > 0.5 && t % 2 < 1.4, ramp = Math.min(1, (t % 2) * 2.5, (2 - (t % 2)) * 2.5), vx = k === 1 ? 3 * ramp : 0, vz = k === 0 ? 5 * ramp : 0, still = k === 5; x += vx / 60; z += vz / 60; ph += (cadence(Math.hypot(vx, vz)) * Math.min(1, Math.hypot(vx, vz) / 0.4)) / 60;
    const ball = still ? { x, y: 0.17, z: z + 0.5 } : { x: x + 1, y: 0.17, z: z + 3 }; r.update(1 / 60, { x, z, yaw: 0, vx, vz, act: 0, at: t, left: 0, phase: ph, chg: -1, lift: 0, side: 1, ball, owner: still, gk: false, calling: false, tired: 0, sad: false, time: t, duel: k === 0 && on ? { side: 1, w: 1 } : null, cheer: k === 2 && on ? 1 : 0, grief: k === 3 && on ? 1 : 0, speed: 0 });
    f.push({ t, act: 'run', q: r.w.map((q) => q.clone()) }); if (t > 11.5) top = Math.max(r.p[LTO].y, r.p[RTO].y);
  } const [w, at] = spin(f); assert.ok(w < 62, `转速 ${w.toFixed(1)} ${at}`); assert.ok(top > 0.33 && top < 0.46, `踩球的脚高 ${top.toFixed(2)}`);
});

// 跑姿对照公开的跑步研究：屈膝、抬腿、触地时间、身体起伏都要落在真人的范围里
for (const [v, k, th, st, ms, up] of [[3.5, [80, 105], [32, 50], [30, 60], [210, 280], [4, 9]], [5.2, [92, 118], [42, 62], [30, 60], [150, 205], [4, 9]], [8.2, [105, 132], [55, 80], [30, 60], [90, 135], [3.5, 8]]]) test(`跑姿像真人：${v} 米每秒`, () => {
  const f = walk(() => ({ vx: 0, vz: v }), 4, 1 / 240).filter((x) => x.t > 2), deg = 180 / Math.PI, thigh = f.map((x) => Math.atan2(x.hw[LSH].z - x.hw[LSH - 1].z, x.hw[LSH - 1].y - x.hw[LSH].y) * deg), knee = f.map((x, i) => thigh[i] - Math.atan2(x.hw[LFT].z - x.hw[LSH].z, x.hw[LSH].y - x.hw[LFT].y) * deg), hip = f.map((x) => x.hip.y);
  const within = (n, x, [a, b]) => assert.ok(x >= a && x <= b, `${n} ${x.toFixed(1)}，应在 ${a}–${b}`); within('摆动屈膝', Math.max(...knee), k); within('抬大腿', Math.max(...thigh), th); within('支撑屈膝', Math.max(...knee.filter((_, i) => f[i].on[0])), st); within('触地毫秒', (f.filter((x) => x.on[0]).length / f.length / cadence(v)) * 1000, ms); within('起伏厘米', (Math.max(...hip) - Math.min(...hip)) * 100, up);
});

test('膝盖和小腿永远朝前，不会前后装反，也不会反折', () => {
  const Z = (q) => 1 - 2 * (q.x * q.x + q.y * q.y); // 骨头正面朝身体前方的分量
  for (const vz of [0, 1.4, 5, 8]) for (const x of walk(() => ({ vx: 0, vz }), 2)) for (const L of [LSH, RSH]) { const hip = x.q[HIPS].clone().invert(), th = hip.multiply(x.q[L - 1]), k = x.q[L - 1].clone().invert().multiply(x.q[L]); assert.ok(1 - 2 * (th.y * th.y + th.z * th.z) > 0.6, '大腿拧反了'); assert.ok(2 * Math.atan2(k.x, k.w) > -0.1, '膝盖反折'); assert.ok(Z(x.q[L - 1]) > -0.2); }
});
test('射门：脚在触球那一刻全速穿过，支撑脚已经踩在球旁', () => {
  for (const vz of [2, 5]) for (const wait of [1, 1.1, 1.2, 1.3]) {
    const f = walk((t) => ({ vx: 0, vz, act: t > wait && t < wait + ACT_TIME.kick ? 'kick' : 'run' }), wait + 0.4, 1 / 120), a = f.findIndex((x) => x.act === 'kick'), h = a + Math.round(0.11 * 120), dt = 1 / 120, sp = f[h].toe[1].distanceTo(f[h - 1].toe[1]) / dt, bz = f[h].hip.z + 0.45;
    assert.ok(sp > 10 && sp < 30, `触球脚速 ${sp.toFixed(1)}`); assert.ok(Math.abs(f[h].toe[0].z - bz) < 0.5, `支撑脚离球 ${(f[h].toe[0].z - bz).toFixed(2)}`); assert.ok(f[h].foot[0].y < 0.2, '支撑脚没落地');
  }
});

test('六种真人跑姿都稳：脚不滑、关节不跳、膝盖不反折，手肘弯着跑', () => {
  const seen = new Set(); for (let seed = 0.3; seen.size < GAITS.length && seed < 60; seed += 0.7) {
    const g = new Rig(joints, parent, 1, seed).gait; if (seen.has(g)) continue; seen.add(g);
    for (const vz of [3.4, 5.5, 8]) { const f = walk(() => ({ vx: 0, vz }), 2.5, 1 / 60, seed), s = slips(f).sort((a, b) => a - b), [w, at] = spin(f), el = f.filter((x) => x.t > 1).map((x) => { const u = x.hw[LFA].clone().sub(x.hw[LFA - 1]), d = x.hw[LFA + 1].clone().sub(x.hw[LFA]); return (u.angleTo(d) * 180) / Math.PI; }); assert.ok(s[Math.floor(s.length * 0.95)] < 0.5, '滑步'); assert.ok(w < 62, `转速 ${w.toFixed(1)} ${at}`); assert.ok(Math.min(...el) > 40 && Math.max(...el) < 155, `屈肘 ${Math.min(...el).toFixed(0)}–${Math.max(...el).toFixed(0)}`); }
  } assert.equal(seen.size, GAITS.length);
});

test('急转时两只脚都踩到弯外侧，和真人一样', () => {
  for (const lat of [3, 5.5, 9]) for (const dir of [1, -1]) {
    const v = 3.6, yaw = (t) => dir * Math.max(0, t - 1) * (lat / v), f = walk((t) => ({ vx: v * Math.sin(yaw(t)), vz: v * Math.cos(yaw(t)), yaw: yaw(t) }), 3.2, 1 / 120), off = [[], []];
    for (let i = 1; i < f.length; i++) for (const s of [0, 1]) if (f[i].t > 1.4 && f[i].on[s] && !f[i - 1].on[s]) { const y = yaw(f[i].t), dx = f[i].foot[s].x - f[i].hip.x, dz = f[i].foot[s].z - f[i].hip.z; off[s].push(-dir * (dx * Math.cos(y) - dz * Math.sin(y)) * 100); }
    const mean = off.map((a) => a.reduce((x, y) => x + y, 0) / a.length), [inner, outer] = dir > 0 ? mean : [mean[1], mean[0]]; // 左转时左脚在内侧
    assert.ok(outer > 12 && outer < 36, `外侧脚 ${outer.toFixed(0)} 厘米`); assert.ok(inner > 5 && inner < 26, `内侧脚 ${inner.toFixed(0)} 厘米`);
  }
});

test('铲球时髋部贴着草皮滑，折叠的腿平放，伸出的脚离地很低', () => {
  const f = walk((t) => ({ vx: 0, vz: t < 1 ? 5 : 6.5, act: t > 1 && t < 1 + ACT_TIME.slide ? 'slide' : 'run' }), 1.5, 1 / 120).filter((x) => x.act === 'slide' && x.t > 1.28);
  for (const x of f) { assert.ok(x.hip.y < 0.3, `髋 ${x.hip.y.toFixed(2)}`); assert.ok(x.hw[LSH].y < 0.26, `折叠的膝盖 ${x.hw[LSH].y.toFixed(2)}`); assert.ok(x.foot[1].y < 0.3 && x.foot[1].z - x.hip.z > 0.6, '伸出的腿'); }
});
test('铲球全程身体都在动，鞋和手不陷进草里', () => {
  for (const seed of [1.3, 4.4, 7.7]) { const f = walk((t) => ({ vx: 0, vz: t < 1 ? 6 : 6 * Math.exp(-2.5 * (t - 1)), act: t > 1 && t < 1 + ACT_TIME.slide ? 'slide' : 'run' }), 1.54, 1 / 120, seed).filter((x) => x.act === 'slide'), at = (t) => f.find((x) => x.t >= 1 + t);
    for (const t of [0.12, 0.22, 0.32, 0.42]) { const a = at(t), b = at(t + 0.1), d = Math.max(...[HEAD, LHA, RHA].map((j) => Math.hypot(...['x', 'y', 'z'].map((c) => (b.hw[j][c] - b.hip[c]) - (a.hw[j][c] - a.hip[c]))))); assert.ok(d > 0.05, `${t} 秒起定格了，只动了 ${d.toFixed(3)} 米`); }
    const low = Math.min(...f.map((x) => Math.min(x.toe[0].y, x.toe[1].y, x.hw[LHA].y, x.hw[RHA].y))); assert.ok(low > -0.02, `陷地 ${low.toFixed(2)}`); }
});
// 全身重心：各段肢体按质量加权（人体测量的常用比例）
const mass = [[HIPS, 2, 0.3], [2, 3, 0.22], [3, HEAD, 0.09], ...[0, 4].flatMap((o) => [[6 + o, 7 + o, 0.028], [7 + o, 8 + o, 0.022]]), ...[0, 4].flatMap((o) => [[13 + o, 14 + o, 0.1], [14 + o, 15 + o, 0.061]])], com = (x) => mass.reduce((a, [p, q, w]) => a + (w * (x.hw[p].y + x.hw[q].y)) / 2, 0) / mass.reduce((a, m) => a + m[2], 0);
test('后空翻在空中重心按重力走：升高约半米，落地才站稳', () => {
  const f = walk((t) => ({ vx: 0, vz: 0, act: t > 1 && t < 1 + ACT_TIME.flip ? 'flip' : 'run' }), 2.5, 1 / 120), h = (at) => com(f[Math.round((1 + at) * 120)]), g = (h(0.36) - 2 * h(0.58) + h(0.8)) / 0.0484;
  assert.ok(g < -7 && g > -13, `重心加速度 ${g.toFixed(1)}`); const top = Math.max(...f.map(com)) - com(f[60]); assert.ok(top > 0.25 && top < 0.65, `升高 ${top.toFixed(2)}`); assert.ok(f.at(-1).hip.y > 0.85, '没站稳');
});
test('铲球后蹬起：从坐滑接到单膝跪地再起跑，髋部不瞬移，一路升高', () => {
  for (const seed of [1.3, 4.4]) { const S = ACT_TIME.slide, f = walk((t) => ({ vx: 0, vz: t < 1 ? 6 : t < 1 + S + 0.4 ? 6 * Math.exp(-4 * (t - 1)) : 4, act: t < 1 ? 'run' : t < 1 + S ? 'slide' : t < 1 + S + ACT_TIME.rise ? 'rise' : 'run' }), 2.8, 1 / 60, seed), up = f.filter((x) => x.t > 1 + S - 0.05 && x.t < 1 + S + 0.5);
    for (let i = 1; i < up.length; i++) { const d = Math.hypot(up[i].hip.x - up[i - 1].hip.x, up[i].hip.z - up[i - 1].hip.z); assert.ok(d < 0.13, `髋部跳了 ${d.toFixed(2)} 米`); assert.ok(up[i].hip.y > up[i - 1].hip.y - 0.02, `${(up[i].t - 1).toFixed(2)} 秒髋部往下掉`); }
    assert.ok(up[0].hip.y < 0.35 && up.at(-1).hip.y > 0.7, `髋高 ${up[0].hip.y.toFixed(2)} → ${up.at(-1).hip.y.toFixed(2)}`); }
});
test('仰面倒地：先坐实再单膝蹬起，手不插进地里，髋部不跳', () => {
  for (const seed of [0.3, 1.3, 3, 8.4]) { const F = ACT_TIME.fall, f = walk((t) => ({ vx: 0, vz: t < 1 ? -4 : t < 1 + F ? -4 * Math.exp(-5 * (t - 1)) : 0, yaw: 0, act: t > 1 && t < 1 + F ? 'fall' : 'run' }), 1 + F + 0.3, 1 / 60, seed), up = f.filter((x) => x.t > 1 + F - 0.8);
    assert.ok(Math.min(...up.map((x) => x.hip.y)) < 0.2, '没有坐到地上'); assert.ok(up.at(-1).hip.y > 0.75, '没有站起来');
    for (let i = 1; i < up.length; i++) assert.ok(up[i].hip.distanceTo(up[i - 1].hip) < 0.13, `髋部跳了 ${up[i].hip.distanceTo(up[i - 1].hip).toFixed(2)} 米`);
    const hand = Math.min(...up.map((x) => Math.min(x.hw[LHA].y, x.hw[RHA].y))); assert.ok(hand > -0.02, `手陷地 ${hand.toFixed(2)}`); }
});
test('倒地起身：手撑地时不乱滑，髋部一路抬起来，站好后面朝规则要的方向', () => {
  for (const seed of [1.3, 4.4]) for (const vz of [2, 5]) { const f = walk((t) => ({ vx: 0, vz: t < 1 ? vz : vz * Math.exp(-5 * (t - 1)), act: t > 1 && t < 1 + ACT_TIME.fall ? 'fall' : 'run' }), 2.8, 1 / 60, seed), up = f.filter((x) => x.t > 1 + ACT_TIME.fall - 0.8 && x.t < 1 + ACT_TIME.fall);
    for (let i = 1; i < up.length; i++) assert.ok(Math.hypot(up[i].hip.x - up[i - 1].hip.x, up[i].hip.z - up[i - 1].hip.z) < 0.09, `髋部跳了 ${Math.hypot(up[i].hip.x - up[i - 1].hip.x, up[i].hip.z - up[i - 1].hip.z).toFixed(2)} 米`);
    assert.ok(up[0].hip.y < 0.4, `开始时髋高 ${up[0].hip.y.toFixed(2)}`); assert.ok(up.at(-1).hip.y > 0.6, `结束时髋高 ${up.at(-1).hip.y.toFixed(2)}`); assert.ok(f.at(-1).hip.y > 0.85, '没站直'); }
});
test('守门员抱住球以后，倒地、起身、抛球时球都在手上', () => {
  for (const [act, side] of [['dive', 1], ['dive', -1], ['hold', 1], ['throw', 1], ['roll', 1]]) { const r = new Rig(joints, parent, 1, 1.3), end = OUT[act] || ACT_TIME[act] || 1; let x = 0;
    for (let f = -60; f < end * 60; f++) { const at = f / 60, on = at >= 0, vx = act === 'dive' && on && at < 0.6 ? -3 * side : 0, [fw, rt, h] = carried(act, Math.max(0, at), 0.6); x += vx / 60; const b = { x: x - rt * side, y: h, z: fw };
      r.update(1 / 60, { x, z: 0, vx, vz: 0, yaw: 0, phase: 0, act: ACTS.indexOf(on ? act : 'run'), at: on ? at : 9, left: (ACT_TIME[act] || 0) - at, chg: -1, side, lift: 0.6, ball: b, owner: false, gk: true, calling: false, tired: 0, sad: false, time: at + 3 });
      if (at > 0.2) { const d = Math.min(...[LHA, RHA].map((j) => Math.hypot(r.p[j].x - b.x, r.p[j].y - b.y, r.p[j].z - b.z))); assert.ok(d < 0.36, `${act} ${side} ${at.toFixed(2)} 秒 手离球 ${d.toFixed(2)}`); } } }
});
test('跪滑起身：一条腿先跨出来，另一侧膝盖一直撑在地上，人不会蹦起来', () => {
  const f = walk((t) => ({ vx: 0, vz: t < 1 ? 5 : Math.max(0, 5 - (t - 1) * 3.5), act: t >= 1 && t < 1 + ACT_TIME.knee ? 'knee' : 'run' }), 1 + ACT_TIME.knee).filter((x) => x.act === 'knee' && x.t > 1.4), low = (x) => Math.min(x.hw[LSH].y, x.hw[RSH].y) - 0.058;
  const up = Math.max(...f.filter((x) => x.t < 2.75).map(low)); assert.ok(up < 0.04, `支撑膝离地 ${(up * 100).toFixed(0)} 厘米`); for (let i = 1; i < f.length; i++) if (f[i].t > 2.5) assert.ok(f[i].hip.y > f[i - 1].hip.y - 0.006, `${(f[i].t - 1).toFixed(2)} 秒髋部往下掉`);
});

test('扑救：不管高球低球，触球时手都够得到；滑跪时脚不陷进草里', () => {
  let feet = 9;
  for (let n = 0; n < 24; n++) { const act = n % 6 === 5 ? 'knee' : 'dive', r = new Rig(joints, parent, 1, n), h = 0.2 + (n % 5) * 0.37, sd = n % 2 ? 1 : -1, v = act === 'dive' ? 4.5 : 0; let x = 0, near = 9;
    for (let f = -60; f < ACT_TIME[act] * 120; f++) { const t = f / 120, on = t >= 0; if (on && t < 0.5) x += (v * Math.exp(-0.6 * t)) / 120; const b = { x: -sd * (v * 0.42 + 0.75), y: h, z: 0.15 + (0.42 - t) * 18 };
      r.update(1 / 120, { x: -sd * x, z: 0, yaw: 0, vx: on && t < 0.5 ? -sd * v : 0, vz: 0, gk: act === 'dive', act: on ? ACTS.indexOf(act) : 0, at: on ? t : t + 9, left: ACT_TIME[act] - t, phase: 0, chg: -1, lift: h, side: sd, ball: b, owner: false, calling: false, tired: 0, sad: false, time: t + 3 + n });
      if (act === 'dive' && Math.abs(t - 0.42) < 0.03) for (const q of r.p) near = Math.min(near, Math.hypot(q.x - b.x, q.y - b.y, q.z - b.z)); if (act === 'knee' && on) feet = Math.min(feet, ...r.p.map((q) => q.y)); }
    if (act === 'dive') assert.ok(near < 0.35, `${n}: ${near}`); }
  assert.ok(feet > -0.03, String(feet));
});

test('从任何动作的中途开始（回放、重新站位）都有完整的姿势，不会凭空消失', () => {
  for (const act of ACTS) for (const f of [0, 0.3, 0.7]) for (const jump of [false, true]) {
    const r = new Rig(joints, parent, 1, 1.3), T = ACT_TIME[act] || 1, put = (a, at, x) => r.update(1 / 60, { grief: 0, cheer: 0, speed: 5, x, z: 0, yaw: 1, vx: 3, vz: 2, act: ACTS.indexOf(a), at, left: (ACT_TIME[a] || 0) - at, phase: 0.3, chg: -1, lift: 0.6, hx: 0, hz: 0, side: 1, ball: { x: x + 1, y: 0.2, z: 1 }, owner: false, gk: false, calling: false, tired: 0.2, sad: false, time: 3 + at });
    if (jump) for (let i = 0; i < 5; i++) put('run', i / 60, 0); for (let i = 0; i < 12; i++) { put(act, T * f + i / 60, jump ? 6 : 0); assert.ok(r.p.every((p) => Number.isFinite(p.x + p.y + p.z)), `${act} 从 ${f} 开始${jump ? '（瞬移）' : ''}`); }
  }
});

test('重心平顺：落地、急停、突然变速时，髋部上下不会顿一下', () => {
  const jolt = (f, a, b) => { let m = 0; for (let i = 2; i < f.length; i++) if (f[i].t > a && f[i].t < b) m = Math.max(m, Math.abs(f[i].hip.y - 2 * f[i - 1].hip.y + f[i - 2].hip.y) * 3600); return m; };
  for (const v of [1.4, 3.5, 5, 8.2]) { const m = jolt(walk(() => ({ vx: 0, vz: v }), 4), 1.5, 4); assert.ok(m < 32, `${v} 米每秒匀速 ${m.toFixed(0)}`); }
  for (const [a, b] of [[8, 0], [6, 2.5], [5, 8], [6, -3]]) { const m = jolt(walk((t) => ({ vx: 0, vz: t < 2 ? a : b }), 3.5), 1.5, 3.5); assert.ok(m < 60, `${a}→${b} ${m.toFixed(0)}`); }
});
test('急停折返：重心压低，两脚拉开撑住，不并着腿斜成一块板', () => {
  const f = walk((t) => { const v = t < 1.5 ? 6 : Math.max(-5, 6 - (t - 1.5) * 19); return { vx: 0, vz: v }; }, 2.4), run = f.filter((x) => x.t > 0.8 && x.t < 1.5), cut = f.filter((x) => x.t > 1.62 && x.t < 1.85), avg = (a) => a.reduce((s, x) => s + x.hip.y, 0) / a.length;
  assert.ok(avg(run) - avg(cut) > 0.06, `只降了 ${((avg(run) - avg(cut)) * 100).toFixed(1)} 厘米`); assert.ok(Math.max(...cut.map((x) => x.foot[0].distanceTo(x.foot[1]))) > 0.45);
});
