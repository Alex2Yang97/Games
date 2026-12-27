import { eager } from '../public/js/sim/bot.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Ball, R, G } from '../public/js/sim/ball.js';
import { makePitch, TURFS, depth } from '../public/js/sim/pitch.js';
import { Match, DT } from '../public/js/sim/match.js';
import { SHOOT, PASS, SPRINT, FIELDS, cupPlan } from '../public/js/shared.js';

const pitch = makePitch('team', 3), quiet = () => {}, roll = (b, s, turf = 'grass', emit = quiet) => { for (let i = 0; i < s / DT; i++) b.step(DT, pitch, TURFS[turf], emit); return b; };
const crowd = (n, bot = true) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'p' + i, color: i % 8, team: i % 2, bot, level: 1 }));
const idle = { x: 0, y: 0, held: 0, press: 0, release: 0, cx: 0, cy: 0 };
function stage(n = 4, o = {}) { const w = new Match({ players: crowd(n, false), ...o }); w.wait = 0; w.step(); w.owner = null; for (const m of w.men) { m.x = -12 + m.i * 1.5; m.y = 8; m.face = 0; if (m.gk) m.off = true; } return w; }
const run = (w, s, inputs = {}) => { const all = []; for (let i = 0; i < s / DT; i++) { for (const m of w.men) if (!m.gk && !m.bot) w.control(m, { ...idle, ...(typeof inputs[m.id] === 'function' ? inputs[m.id](i) : inputs[m.id]) }); w.step(); all.push(...w.events); w.events.length = 0; } return all; };

test('球：自由落体、逐次变低的弹跳、不同场地弹性不同', () => {
  const b = new Ball(); b.place(0, 0, 3); roll(b, 0.4); assert.ok(Math.abs(b.z - (3 - 0.5 * G * 0.16)) < 0.03);
  const top = (turf) => { const c = new Ball(); c.place(0, 0, 2); let hit = false, h = 0; for (let i = 0; i < 240; i++) { c.step(DT, pitch, TURFS[turf], () => { hit = true; }); if (hit) h = Math.max(h, c.z); } return h; };
  const [roof, grass, sand] = ['roof', 'grass', 'sand'].map(top); assert.ok(roof > grass && grass > sand && roof < 1.6, [roof, grass, sand].join()); assert.equal(roll(b, 12).z, R);
});
test('球：打滑后转为纯滚动，沙地停得最快，雨地滑得最久', () => {
  const far = (turf) => { const b = new Ball(); b.place(-14, 0); b.vx = 8; roll(b, 0.9, turf); const slip = Math.abs(b.vx - b.wy * R); roll(b, 8, turf); return [b.x + 14, slip]; };
  const g = far('grass'), s = far('sand'), r = far('rain'); assert.ok(s[0] < g[0] && g[0] < r[0], [s, g, r].join()); assert.ok(g[1] < 0.2 && r[1] > g[1]);
});
test('球：侧旋产生弧线，旋转越大越弯，左右对称', () => {
  const bend = (wz) => { const b = new Ball(); b.place(-12, 0, 0.5); b.vx = 22; b.vz = 3; b.wz = wz; roll(b, 0.7); return b.y; };
  assert.ok(Math.abs(bend(0)) < 0.25, '不转的重炮只会轻微飘'); assert.ok(bend(70) > 0.9 && bend(70) < 3); assert.ok(bend(35) < bend(70)); assert.ok(Math.abs(bend(70) + bend(-70)) < 1e-9);
});
test('球打在人身上：能从两腿之间穿过，正面撞小腿、躯干、头都会弹开', () => {
  const run = (y, z, face, stride, vx) => { const w = new Match({ players: [{ id: 'a', name: 'a', team: 0, color: 0 }, { id: 'b', name: 'b', team: 1, color: 1 }], seed: 1 }); while (w.phase === 'count') w.step(); w.men.forEach((m) => { m.off = m.id !== 'b'; m.brain = { wait: 99 }; }); const b = w.men.find((m) => m.id === 'b'); Object.assign(b, { x: 0, y: 0, vx: Math.cos(face) * vx, vy: Math.sin(face) * vx, face, stride, lost: 9, ix: 0, iy: 0 }); w.owner = w.holder = null; w.ball.place(-0.9, y, z); w.ball.vx = 16; w.ball.vz = 0.4; for (let i = 0; i < 14; i++) { b.x = b.y = 0; b.vx = Math.cos(face) * vx; b.vy = Math.sin(face) * vx; b.stride = stride; b.act = 'run'; w.step(); } return w.ball; };
  const through = run(0, R, Math.PI / 2, 0, 4); assert.ok(through.x > 0.6 && through.vx > 12, '从侧面看两腿一前一后张开，球从中间穿过'); // 迈开的两腿
  for (const z of [0.4, 1.2, 1.62]) { const b = run(z < 1 ? 0.1 : 0, z, Math.PI, 0.1, 0); assert.ok(b.vx < 6, `高度 ${z}`); }
});
test('各守一门：每个人到开球点一样远，没有谁天生吃亏', () => {
  for (const n of [3, 4, 5, 6, 7, 8]) { const w = new Match({ mode: 'ffa', seed: 1, players: Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'p', team: i, color: i })) }), d = w.men.filter((m) => !m.gk && !m.off).map((m) => Math.hypot(m.x - w.ball.x, m.y - w.ball.y)); assert.ok(Math.max(...d) - Math.min(...d) < 1e-6, n + ' 人 ' + d.map((x) => x.toFixed(2))); }
});
test('球：碰撞不会凭空增加能量，也不会穿出围板', () => {
  const b = new Ball(), en = () => 0.5 * b.speed ** 2 + (1 / 3) * R * R * (b.wx ** 2 + b.wy ** 2 + b.wz ** 2) + G * b.z;
  for (let k = 0; k < 60; k++) {
    b.place(0, 0, 0.3 + (k % 5) * 0.4); const a = k * 0.7; b.vx = Math.cos(a) * 32; b.vy = Math.sin(a) * 32; b.vz = (k % 7) - 1; b.wz = (k % 3) * 40 - 40; let e = en();
    for (let i = 0; i < 360; i++) { b.step(DT, pitch, TURFS.roof, quiet); const n = en(); assert.ok(n <= e + 0.6, `第 ${k} 球能量 ${e} → ${n}`); e = n; if (!b.goal) for (const w of pitch.edges) assert.ok(depth(w, b.x, b.y) > -R - 0.05); assert.ok(b.z >= R - 1e-6); }
  }
});
test('球：进门算进，打在门柱上会弹回来', () => {
  const g = pitch.goals[1], shoot = (y) => { const b = new Ball(), seen = []; b.place(g.x - 6, g.y + y, 0.6); b.vx = 24; b.vz = 1; roll(b, 1, 'grass', (e) => seen.push(e.t)); return [b, seen]; };
  const [a, sa] = shoot(0.5); assert.equal(a.goal, g); assert.ok(sa.includes('net')); assert.ok(depth(pitch.edges.find((e) => e.goal === g), a.x, a.y) < 0); const [p, sp] = shoot(g.w); assert.ok(sp.includes('post')); assert.equal(p.goal, null); assert.ok(p.x < g.x);
});
test('带球：球跟着人走但不粘脚，冲刺时离得更远；两脚之间球在自由滚动', () => {
  const lead = (held) => { const w = stage(), m = w.men[0]; m.x = -14; m.y = 0; w.ball.place(-13.5, 0); let far = 0; const ev = run(w, 2.2, { p0: (i) => ({ x: 1, held, press: i ? 0 : held }) }); far = Math.max(...Array.from({ length: 40 }, () => { run(w, 0.03, { p0: { x: 1, held } }); return Math.hypot(w.ball.x - m.x, w.ball.y - m.y); })); assert.equal(w.owner, m); return [far, ev.filter((e) => e.t === 'tap').length, m.x]; };
  const a = lead(0), b = lead(SPRINT); assert.ok(b[0] > a[0] + 0.2, `${a} / ${b}`); assert.ok(b[2] > a[2]); assert.ok(a[1] >= 5 && a[1] < 14);
});
test('射门：按得越久越快；手指往哪边滑就往哪边拐；按过头会打高', () => {
  const shot = (s, cx = 0, cy = 0) => { const w = stage(), m = w.men[0], n = Math.round(s / DT); m.x = 4; m.y = 0; w.ball.place(4.4, 0); w.owner = m; let k = null, y = [], high = 0; for (let i = 0; i < n + 90; i++) { for (const e of run(w, DT, { p0: { x: 1, held: i < n ? SHOOT : 0, press: i ? 0 : SHOOT, release: i === n ? SHOOT : 0, cx, cy } })) if (e.t === 'kick') k = e; if (k && !w.ball.goal && w.phase === 'play') { y.push(w.ball.vy); high = Math.max(high, w.ball.z); } } return { v: k.v, bend: y.at(-1) - y[0], high }; };
  const soft = shot(0.1), hard = shot(0.65), wild = shot(1.2); assert.ok(hard.v > soft.v + 6, `${soft.v} ${hard.v}`); assert.ok(wild.high > hard.high + 0.8); const down = shot(0.5, 0, 1), up = shot(0.5, 0, -1); assert.ok(down.bend > 1.5 && up.bend < -1.5, `${down.bend} ${up.bend}`); assert.ok(shot(0.4, -1, 0).high > shot(0.4, 1, 0).high + 0.3, '往回拉是挑射');
});
test('传球：点一下传给摇杆方向的队友，队友能停住', () => {
  const w = stage(), [a, , c] = w.men; a.x = -8; a.y = 0; c.x = 1; c.y = -3; w.ball.place(-7.6, 0); w.owner = a; const ev = run(w, 1.6, { p0: (i) => ({ x: 0.9, y: -0.3, held: i < 8 ? PASS : 0, press: i ? 0 : PASS, release: i === 8 ? PASS : 0 }) }); assert.equal(ev.find((e) => e.t === 'pass')?.to, 'p2'); assert.equal(w.owner, c);
});
test('铲球：先碰球是好球；从背后先碰人是犯规，犯规者暂时不能再铲', () => {
  const go = (dx) => { const w = stage(), [a, b] = w.men; b.x = 0; b.y = 0; b.face = dx > 0 ? Math.PI : 0; w.ball.place(dx > 0 ? -0.5 : 0.5, 0); w.owner = b; a.x = dx > 0 ? -2.6 : -2.2; a.y = 0; a.face = 0; const ev = run(w, 0.5, { p0: (i) => ({ x: 1, press: i ? 0 : SHOOT, held: SHOOT }) }); return [ev.map((e) => e.t), a, b]; };
  const [clean] = go(1); assert.ok(clean.includes('steal') && !clean.includes('foul'), clean.join()); const [bad, a, b] = go(-1); assert.ok(bad.includes('foul')); assert.equal(b.act, 'fall'); assert.ok(a.card > 5);
});
test('计分：进球、助攻、乌龙、金球制胜；各守一门会扣分', () => {
  const w = stage(); w.touch(w.men[2], 'pass'); w.touch(w.men[0], 'shot'); w.ball.place(w.goals[1].x + 0.6, 0); w.ball.goal = w.goals[1]; const g = run(w, DT).find((e) => e.t === 'goal'); assert.deepEqual([g.id, g.help, g.own, ...w.score], ['p0', 'p2', false, 1, 0]); run(w, 4.4); assert.equal(w.phase, 'play'); assert.equal(w.owner?.team ?? 1, 1);
  w.touches = []; w.touch(w.men[0], 'pass'); w.ball.place(w.goals[0].x - 0.6, 0); w.ball.goal = w.goals[0]; assert.equal(run(w, DT).find((e) => e.t === 'goal').own, true); assert.deepEqual(w.score, [1, 1]); run(w, 4.4); w.time = 0.01; w.owner = null; const e = run(w, 0.5); assert.ok(e.some((x) => x.t === 'golden')); run(w, 3); w.touch(w.men[1], 'shot'); w.ball.goal = w.goals[0]; run(w, 3.2); assert.equal(w.phase, 'done'); assert.equal(w.winner, 1);
  const f = stage(4, { mode: 'ffa' }); f.touch(f.men[0], 'shot'); f.ball.goal = f.goals[2]; run(f, DT); assert.deepEqual(f.score, [1, 0, -1, 0]);
});
test('中途加入接管电脑球员，离开后还给电脑；杯赛只进红队', () => {
  const w = new Match({ players: [...crowd(2, false), ...crowd(6).slice(2)] }), n = w.men.length, m = w.takeover({ id: 'new', name: '新来的', color: 5, team: 1 }); assert.equal(m.team, 1); assert.equal(m.bot, false); assert.equal(w.takeover({ id: 'x2', team: 1 }).team, 0); w.leave('new', '电脑'); assert.equal(m.bot, true); assert.equal(w.men.length, n);
  const c = new Match({ mode: 'cup', players: crowd(4) }); assert.equal(c.takeover({ id: 'a', team: 1 }).team, 0); assert.equal(c.takeover({ id: 'b', team: 1 }).team, 0); assert.equal(c.takeover({ id: 'c', team: 0 }), null);
});
test('电脑互踢：各模式各场地都能踢完，数值始终正常，同一种子结果相同', () => {
  const full = (o) => { const w = new Match({ time: 60, ...o }); let n = 0; while (w.phase !== 'done' && n++ < 60000) { w.step(); w.events.length = 0; if (n % 30 === 0) { const s = w.snap(); assert.ok(s.every(Number.isFinite)); for (const m of w.men) assert.ok(Math.abs(m.x) <= w.pitch.hx && m.y <= w.pitch.hy + 0.01, m.id); } } assert.equal(w.phase, 'done'); return w.score.join() + w.ball.x; };
  for (const f of FIELDS) full({ players: crowd(6), field: f.id, seed: 3 }); for (const n of [3, 5, 8]) full({ mode: 'ffa', players: crowd(n), seed: n }); full({ mode: 'cup', players: crowd(16) }); assert.equal(full({ players: crowd(4), seed: 9 }), full({ players: crowd(4), seed: 9 }));
});
// 与公开标准对照：国际足联天然草评级表（回弹 0.6–1.0 米、滚动 4–10 米）、英足总场地要求（斜弹保留 45–70%，湿场到 80%）、足球风洞研究
test('球的物理落在真实足球的测量范围内', async () => {
  const { Ball, R } = await import('../public/js/sim/ball.js'), { TURFS } = await import('../public/js/sim/pitch.js'), P = { edges: [] }, no = () => {}, h = 1 / 120, inside = (v, a, b, n) => assert.ok(v >= a && v <= b, `${n} ${v.toFixed(2)} 不在 ${a}–${b}`);
  for (const [k, wet] of [['grass', 0.7], ['rain', 0.8]]) {
    const T = TURFS[k], a = new Ball(); a.place(0, 0, R + 2); let up = 0; for (let i = 0, hit = false; i < 200; i++) { const v = a.vz; a.step(h, P, T, no); hit ||= v < 0 && a.vz > 0; if (hit) up = Math.max(up, a.z - R); } inside(up, 0.6, 1, k + ' 两米落下回弹');
    const r = new Ball(); r.vx = 3.7; r.rolling(); for (let i = 0; i < 3000 && r.speed > 0.05; i++) r.step(h, P, T, no); inside(r.x, 4, 10, k + ' 滚动');
    const o = new Ball(), g = Math.PI / 12; o.place(0, 0, R + 0.01); o.vx = 13.9 * Math.cos(g); o.vz = -13.9 * Math.sin(g); for (let i = 0; i < 4; i++) o.step(h, P, T, no); inside(o.speed / 13.9, 0.45, wet, k + ' 斜弹保留速度');
  }
  const f = new Ball(); f.place(0, 0, 3000); for (let i = 0; i < 2400; i++) f.step(h, P, TURFS.grass, no); inside(-f.vz, 27, 34, '终速'); // 阻力系数 0.16–0.25
  const c = new Ball(); c.place(0, 0, 1); c.vx = 27; c.vz = 5; c.wz = 55; for (let i = 0; i < 400 && c.x < 25; i++) c.step(h, P, TURFS.grass, no); inside(Math.abs(c.y), 2.5, 5.5, '弧线球侧偏');
});
test('起跑是逐渐加速的', () => {
  const w = new Match({ mode: 'team', field: 'grass', players: [0, 1].map((t) => ({ id: 'p' + t, team: t, name: 'p', color: t })), practice: true, seed: 3 }), m = w.men[0]; w.ball.place(0, 5); m.x = -12; m.y = 0; const v = []; for (let i = 0; i < 240 && m.x < -2; i++) { m.ix = 1; m.iy = 0; m.sprint = true; m.stam = 1; w.step(); v.push(Math.hypot(m.vx, m.vy)); }
  const T = v.length / 120; assert.ok(T > 1.4 && T < 1.9, `10 米 ${T.toFixed(2)} 秒`); assert.ok(v[30] < 5 && v.at(-1) > 7.4);
});

test('守门员抛球：先摆臂，球从手里离开，不会瞬移', () => {
  let n = 0, far = 0; for (let seed = 1; seed < 9; seed++) { const w = new Match({ time: 90, seed, players: crowd(8) }); let c = 0, p = null; while (w.phase !== 'done' && c++ < 20000) { w.step(); w.events.length = 0; const b = w.ball, h = w.holder; if (p && (h || p.h) && w.phase === 'play' && p.k === 'play') { const d = Math.hypot(b.x - p.x, b.y - p.y, b.z - p.z); if (h || p.h) far = Math.max(far, d); if (p.h && !h && !p.h.off) { n++; assert.ok(['throw', 'roll'].includes(p.h.act), p.h.act); } } p = { x: b.x, y: b.y, z: b.z, h, k: w.phase }; } }
  assert.ok(n > 3, `抛球 ${n}`); assert.ok(far < 0.4, `一步移动 ${far.toFixed(2)} 米`);
});

test('电脑球员有阵型：不会挤成一团，也不会都追着球跑', () => {
  for (const n of [8, 12, 16]) { let near = 0, all = 0, ball = 0, k = 0; const w = new Match({ time: 90, seed: 3, players: crowd(n) }); let c = 0; while (w.phase !== 'done' && c++ < 14000) { w.step(); w.events.length = 0; if (c % 30 || w.phase !== 'play') continue; const M = w.men.filter((m) => !m.gk && !m.off); k++; ball += M.filter((m) => Math.hypot(m.x - w.ball.x, m.y - w.ball.y) < 3).length; for (const m of M) { all++; if (M.some((q) => q !== m && q.team === m.team && Math.hypot(q.x - m.x, q.y - m.y) < 1.5)) near++; } }
    assert.ok(near / all < 0.08, `${n} 人：${((100 * near) / all).toFixed(0)}% 的时间贴着队友`); assert.ok(ball / k < 3, `${n} 人：球边平均 ${(ball / k).toFixed(1)} 人`); }
});

test('真人越久没碰球，电脑队友越想传给他', () => {
  const w = { t: 30 }; assert.equal(eager(w, { ballT: 28 }), 0); assert.ok(eager(w, { ballT: 20 }) > 0.5); assert.ok(eager(w, { ballT: 5 }) > eager(w, { ballT: 20 })); assert.ok(eager(w, {}) <= 2.4);
});

const duel = (vb, stam = 1) => { const w = new Match({ mode: 'team', time: 60, seed: 3, players: [0, 1].map((i) => ({ id: 'p' + i, name: 'p' + i, color: i, team: i, bot: false, level: 1 })) }); for (let k = 0; k < 600 && w.phase !== 'play'; k++) w.step(); const [a, b] = w.men.filter((m) => !m.gk); Object.assign(a, { x: 0, y: 0, vx: 4, vy: 0, face: 0, act: 'run', stam }); Object.assign(b, { x: 0.05, y: -0.95, vx: 4, vy: vb, face: 0, act: 'run' }); w.ball.place(0.6, 0); w.owner = a; let hit = -1, peak = 0, end = 0, kept = true, trip = false; for (let k = 0; k < 180; k++) { for (const m of [a, b]) w.control(m, { x: 1, y: m === b && k < 30 ? 1 : 0, held: 0, press: 0, release: 0, cx: 0, cy: 0 }); w.step(); const l = Math.hypot(a.lx || 0, a.ly || 0); assert.ok(Number.isFinite(l) && Number.isFinite(a.x)); peak = Math.max(peak, l); end = l; if (l > 0 && hit < 0) hit = k; if (hit >= 0 && k < hit + 12 && w.owner !== a) kept = false; if (a.act === 'trip' || a.act === 'fall') trip = true; } return { peak, end, kept, trip }; };
test('侧面被撞：上身先歪、再站稳，中等力度不会倒', () => { const r = duel(3.5); assert.ok(r.peak > 0.06 && r.peak < 0.4, `最大偏离 ${r.peak.toFixed(2)} 米`); assert.ok(r.end < 0.02, '一秒半内站稳'); assert.ok(!r.trip); });
test('肩并肩的重撞：有体力能护住球，没体力就被撞开', () => { const a = duel(7.4), b = duel(7.4, 0.1); assert.ok(!a.trip && a.kept, JSON.stringify(a)); assert.ok(b.trip, JSON.stringify(b)); });
test('高速急转：雨天脚下打滑、上身后仰，干草地不会', () => { const go = (field) => { const w = new Match({ mode: 'team', time: 60, field, seed: 3, players: [0, 1].map((i) => ({ id: 'p' + i, name: 'p' + i, color: i, team: i, bot: false, level: 1 })) }); for (let k = 0; k < 600 && w.phase !== 'play'; k++) w.step(); const [a, b] = w.men.filter((m) => !m.gk); w.ball.place(0, -7); Object.assign(b, { x: 8, y: 6 }); Object.assign(a, { x: 0, y: 3, vx: 7.5, vy: 0, face: 0, act: 'run' }); let peak = 0; for (let k = 0; k < 90; k++) { w.control(a, { x: -1, y: 0, held: 0, press: 0, release: 0, cx: 0, cy: 0 }); w.step(); peak = Math.max(peak, Math.hypot(a.lx || 0, a.ly || 0)); } return peak; }; const r = go('rain'), g = go('grass'); assert.ok(r > 0.08, `雨天 ${r}`); assert.ok(g < 0.01, `草地 ${g}`); });
test('人有惯性：全速急停要滑一段，越快转弯越大；慢跑时仍然灵活，雨天滑得更远', () => {
  const stop = (field, v0, side = 0) => { const w = stage(2, { field }), m = w.men.find((q) => !q.gk && !q.bot); for (const q of w.men) q.off = q !== m; Object.assign(m, { x: -5, y: 0, vx: v0, vy: 0, face: 0 }); let t = 0; while (t < 3 && (side ? m.vx > 0.5 : m.vx > 0.05)) { w.ball.place(0, 30); w.owner = null; m.ix = side ? 0 : -1; m.iy = side; m.sprint = v0 > 7; m.stam = 1; w.step(); w.phase = 'play'; t += 1 / 120; } return { t, d: m.x + 5 }; };
  const dry = stop('grass', 8.3), jog = stop('grass', 3), wet = stop('rain', 8.3), turn = stop('grass', 8.3, 1); assert.ok(dry.d > 1.75 && dry.d < 2.6, `急停 ${dry.d.toFixed(2)} 米`); assert.ok(jog.t < 0.2, `慢跑停下 ${jog.t.toFixed(2)} 秒`); assert.ok(wet.d > dry.d * 1.3 && wet.d < 4, `雨天 ${wet.d.toFixed(2)} 米`); assert.ok(turn.d > 1.5 && turn.d < 3.4, `直角转弯前冲 ${turn.d.toFixed(2)} 米`);
});
test('地上躺着人时，跑动的人贴着绕开，不会从身上穿过去', () => {
  for (const y of [0, 0.15, -0.3]) { const w = stage(2, { field: 'grass' }), [a, b] = w.men.filter((q) => !q.gk); for (const q of w.men) q.off = q !== a && q !== b; Object.assign(a, { x: -3, y, vx: 6, vy: 0, face: 0 }); Object.assign(b, { x: 0, y: 0, vx: 0, vy: 0 }); w.act(b, 'fall'); let min = 9; for (let i = 0; i < 110; i++) { w.ball.place(0, 30); w.owner = null; a.ix = 1; a.iy = b.ix = b.iy = 0; w.step(); w.phase = 'play'; if (b.act === 'fall') min = Math.min(min, Math.hypot(a.x - b.x, a.y - b.y)); } assert.ok(min > 0.45, `最近 ${min.toFixed(2)} 米`); assert.ok(a.x > 0.8, `被卡住了：${a.x.toFixed(2)}`); }
});

test('杯赛：真人越多对手越弱，输一次再弱一档，人数不超过每边 8 人', () => {
  assert.deepEqual(cupPlan(1, 4, 0.1), { us: 4, them: 4, level: 0.1 });
  for (let n = 1; n <= 8; n++) for (const size of [2, 3, 4, 5]) { const p = cupPlan(n, size, 1), q = cupPlan(n, size, 1, 1); assert.ok(p.us >= n && p.us >= size && p.us <= 8 && p.them <= p.us && p.them >= 2); assert.ok(q.level < p.level && q.them === p.them); if (n > 1) assert.ok(p.level <= cupPlan(n - 1, size, 1).level); }
  assert.equal(cupPlan(8, 4, 0.1, 20).level, -1);
});

test('庆祝滑跪：贴着围板也停在板前，不冲进去；场地中间照样滑得远', () => {
  for (const off of [0.5, 1.5, 3, 8]) for (const turn of [0, 0.6, -0.9]) {
    const w = stage(4), m = w.men.find((q) => !q.gk), e = w.pitch.edges.find((q) => Math.abs(q.ny) > 0.9), tx = e.ax + e.tx * e.len * 0.3, ty = e.ay + e.ty * e.len * 0.3; for (const q of w.men) q.off = q !== m;
    m.x = tx + e.nx * off; m.y = ty + e.ny * off; m.face = Math.atan2(-e.ny, -e.nx) + turn; m.vx = Math.cos(m.face) * 7; m.vy = Math.sin(m.face) * 7; w.phase = 'goal'; w.wait = 9; w.scorer = m.team; w.lastGoal = { by: m }; const x0 = m.x, y0 = m.y; w.celebrate(m, SHOOT); assert.equal(m.act, 'knee');
    for (let i = 0; i < 1.2 / DT; i++) { w.ball.place(0, 30); w.step(); w.events.length = 0; } const d = depth(e, m.x, m.y); if (off > 1) assert.ok(d > 0.6, `离围板 ${d.toFixed(2)} 米`); else assert.ok(d >= 0.35); if (off === 8) assert.ok(Math.hypot(m.x - x0, m.y - y0) > 2.5, '滑得太短');
  }
});

test('门将抱着球：贴上来的人被慢慢隔开，不会叠在一起', () => {
  const w = stage(4), gk = w.men.find((q) => q.gk), m = w.men.find((q) => !q.gk && q.team !== gk.team); for (const q of w.men) q.off = q !== m && q !== gk; m.x = gk.x + 0.75; m.y = gk.y; w.holder = gk; w.act(gk, 'hold'); let last = 0.75;
  for (let i = 0; i < 0.4 / DT; i++) { m.vx = m.vy = m.ix = m.iy = 0; w.step(); w.events.length = 0; const d = Math.hypot(m.x - gk.x, m.y - gk.y); assert.ok(d - last < 0.03, '一下子弹开了'); last = d; } assert.ok(last > 1.0, `只隔开 ${last.toFixed(2)} 米`);
});
