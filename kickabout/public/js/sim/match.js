// 比赛：球员移动、带球、踢球、抢断、碰撞、进球与计时。不依赖画面，可在 Node 里直接跑
import { makePitch, TURFS, clampIn, depth } from './pitch.js';
import { Ball, R, G } from './ball.js';
import { keep } from './keeper.js';
import { think } from './bot.js';
import { cadence, duty, HIT, carried } from './gait.js';
import { SHOOT, PASS, SPRINT } from '../shared.js';

export const DT = 1 / 120, BODY = 0.36;
export const ACTS = ['run', 'kick', 'head', 'poke', 'slide', 'rise', 'trip', 'fall', 'dive', 'hold', 'throw', 'knee', 'flip', 'plane', 'pass', 'chest', 'roll']; // 动作编号，画面按它摆姿势
export const STRIDE = 14; // 快照里每名球员占几个数
export const ACT_TIME = { kick: 0.5, pass: 0.4, chest: 0.36, head: 0.54, poke: 0.3, slide: 0.55, rise: 0.4, trip: 0.45, fall: 1.35, dive: 1.55, throw: 0.72, roll: 0.78, knee: 2.4, flip: 1.1, plane: 2.4 };
const FREE = new Set(['run', 'kick', 'pass', 'chest', 'poke', 'hold', 'throw', 'plane']), RUN = 6.1, DASH = 8.3, ACCEL = 23, HEFT = 0.4; // HEFT：高速时惯性有多大。真人全速急停要 5～7 米，场地小、手机操作要跟手，这里取约 2 米
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), wrap = (a) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
export function dice(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// 身体的碰撞外形：[起点, 终点, 半径, 末端的额外速度 x y, 弹性]。迈步的位置与画面里的腿一致
export function limbs(m) {
  const cx = Math.cos(m.face), cy = Math.sin(m.face), { x, y } = m;
  if (m.act === 'slide') return [[x - cx * 0.35, y - cy * 0.35, 0.34, x, y, 0.16, 0.17], [x, y, 0.14, x + cx * 0.95, y + cy * 0.95, 0.12, 0.09]];
  if (m.act === 'fall' && m.at > 0.25) return [[x - cx * 0.75, y - cy * 0.75, 0.1, x, y, 0.13, 0.1], [x, y, 0.14, x + cx * 0.75, y + cy * 0.75, 0.13, 0.15]];
  const v = Math.hypot(m.vx, m.vy), go = Math.min(1, v), f = cadence(v), D = duty(v), ux = v > 0.3 ? m.vx / v : cx, uy = v > 0.3 ? m.vy / v : cy, half = Math.min(0.5, (v * D) / f / 2), out = [[x, y, 0.98, x + cx * 0.04, y + cy * 0.04, 1.42, 0.165], [x + cx * 0.05, y + cy * 0.05, 1.6, x + cx * 0.05, y + cy * 0.05, 1.66, 0.11, 0, 0, 0.5]];
  for (const s of [0, 1]) {
    const g = s ? 1 : -1, ph = (m.stride + s * 0.5) % 1, st = ph < D, u = st ? ph / D : (ph - D) / (1 - D), a = st ? half * (1 - 2 * u) : -half * Math.cos(Math.PI * u), z = st ? 0.08 : 0.08 + Math.sin(Math.PI * u) * Math.min(0.42, v * 0.055), w = go * (st ? -v : (half * Math.PI * Math.sin(Math.PI * u) * f) / (1 - D)), hx = x - cy * 0.1 * g, hy = y + cx * 0.1 * g;
    out.push([hx, hy, 0.88, hx + ux * a * go, hy + uy * a * go, z, 0.075, ux * w, uy * w]);
  }
  return out;
}

export class Match {
  // players: [{ id, name, color, team, bot, level }]；team 就是所守球门的编号
  constructor({ mode = 'team', field = 'grass', players, time = 180, seed = 1, practice = false, replay = false }) {
    Object.assign(this, { mode, field, turf: TURFS[field], practice, replay, total: time, time, t: 0, tick: 0, phase: 'count', wait: practice ? 0 : 3, golden: false, events: [], winner: -1, rand: dice(seed) });
    const per = mode === 'ffa' ? players.length : Math.max(1, ...[0, 1].map((s) => players.filter((p) => p.team === s).length));
    this.pitch = makePitch(mode, per); this.goals = this.pitch.goals; this.score = this.goals.map(() => 0); this.ball = new Ball(); this.touches = []; this.owner = this.holder = this.passTo = null; this.idle = 0; this.shot = null; this.count = 9;
    this.men = players.map((p, i) => this.#man(p, i, mode === 'ffa' ? i : p.team));
    for (const s of this.goals.keys()) this.men.push(this.#man({ id: 'gk' + s, name: '', color: -1, bot: true, level: 1 }, this.men.length, s, true));
    const nums = [0, 0]; for (const m of this.men) m.num = m.gk ? 1 : mode === 'ffa' ? m.i + 1 : [7, 10, 9, 11, 8, 6, 5, 4][nums[m.team]++ % 8];
    this.emit = (e) => this.events.push(e); this.kickoff(-1);
  }
  #man(p, i, team, gk = false) {
    return { ...p, i, team, gk, off: false, x: 0, y: 0, vx: 0, vy: 0, face: 0, ix: 0, iy: 0, act: 'run', at: 0, stride: 0, stam: 1, tired: false, sprint: false, burst: 0, chg: -1, pchg: -1, buf: null, lost: 0, kickCd: 0, pokeCd: 0, slideCd: 0, touchCd: 0, trap: 0, callT: 0, card: 0, won: false, swing: null, dx: 1, dy: 0, z: 0, side: 1, brain: { wait: 0 },
      goals: 0, assists: 0, steals: 0, shots: 0, saves: 0, own: 0, top: 0, dist: 0 };
  }
  get field4() { return this.men.filter((m) => !m.gk && !m.off); }
  mine(p) { return this.goals[p.team]; }
  foes(p) { return this.goals.filter((g) => g.side !== p.team); }
  ahead(p) { let best = null, bd = 1e9; for (const g of this.foes(p)) { const d = Math.hypot(g.x - this.ball.x, g.y - this.ball.y); if (d < bd) { bd = d; best = g; } } return best; } // 离球最近的对方球门

  // ---- 开球 ----
  kickoff(side) { // side：由哪一方开球，-1 表示双方抢中圈球
    const { pitch, ball } = this, cy = this.mode === 'ffa' ? 0 : pitch.cy; // 奇数边的场地，外框中心不等于到各门等距的中心
    ball.place(0, cy); this.owner = this.holder = this.passTo = this.shot = null; this.touches = []; this.idle = 0;
    for (const s of this.goals.keys()) {
      const g = this.goals[s], list = this.men.filter((m) => !m.gk && !m.off && m.team === s), n = list.length, half = pitch.hx;
      list.forEach((m, i) => {
        if (this.mode === 'ffa') { const l = Math.hypot(g.x, g.y), r = Math.min(...this.goals.map((q) => Math.hypot(q.x, q.y))) - 3; m.x = (g.x / l) * r; m.y = (g.y / l) * r; } // 场地左右拉长过，所以按到中心的距离对齐
        else { const row = n === 1 ? 0 : i / (n - 1) - 0.5, back = i % 2 && n > 2 ? 0.62 : 0.3; m.x = -g.nx * half * back; m.y = cy + row * pitch.hy * 1.25; }
      });
      if (side === s && n) { const m = list.reduce((a, b) => (Math.hypot(a.x, a.y - cy) < Math.hypot(b.x, b.y - cy) ? a : b)), l = this.mode === 'ffa' ? [g.nx, g.ny] : [g.nx, 0]; m.x = -l[0] * 0.55; m.y = cy - l[1] * 0.55; this.owner = m; }
    }
    for (const m of this.men) {
      const g = this.goals[m.team]; if (m.gk) { m.x = g.x + g.nx * 0.8; m.y = g.y + g.ny * 0.8; }
      Object.assign(m, { vx: 0, vy: 0, act: 'run', at: 0, chg: -1, pchg: -1, buf: null, swing: null, lost: 0, touchCd: 0, burst: 0, face: Math.atan2(cy - m.y, -m.x) }); if (this.golden || side >= 0) m.stam = Math.max(m.stam, 0.8); m.brain = { wait: 0 };
    }
    this.phase = 'count'; if (!this.practice && this.tick) this.wait = 1.2; this.count = 9;
  }
  resume() { if (this.phase === 'replay') this.#next(); }
  #next() { this.kickoff(this.mode === 'ffa' ? -1 : this.conceded); if (this.mode === 'ffa') { const b = this.ball; b.z = 7; b.vx = (this.rand() - 0.5) * 1.6; b.vy = (this.rand() - 0.5) * 1.6; b.wx = (this.rand() - 0.5) * 30; b.wy = (this.rand() - 0.5) * 30; } } // 各守一门：球从天上掉下来，大家一起抢

  // ---- 每一步 ----
  step() {
    this.t += DT; this.tick++; const { ball } = this;
    if (this.phase === 'replay') return;
    if (this.phase === 'count') {
      this.wait -= DT; const n = Math.ceil(this.wait); if (n < this.count && n > 0 && this.wait < 3) { this.count = n; if (this.tick < 540) this.emit({ t: 'count', n }); }
      if (this.wait <= 0) { this.phase = 'play'; if (!this.practice) this.emit({ t: 'whistle', first: this.time === this.total }); }
    }
    const play = this.phase === 'play';
    for (const m of this.men) {
      if (m.off) continue; m.at += DT; for (const k of ['lost', 'kickCd', 'pokeCd', 'slideCd', 'callT', 'card', 'burst', 'trap']) if (m[k] > 0) m[k] -= DT; if (m.touchCd > 0) m.touchCd = Math.max(0, m.touchCd - DT);
      const end = ACT_TIME[m.act]; if (end && m.at > end) this.act(m, m.act === 'slide' ? 'rise' : 'run');
      if (this.phase === 'count' || this.phase === 'done') { m.ix = m.iy = 0; m.sprint = false; }
      else if (m.gk) { if (play) keep(this, m); else m.ix = m.iy = 0; } else if (m.bot || m.auto) think(this, m);
      if (play) { this.#fire(m); this.#swing(m); } this.#move(m);
    }
    this.#crowd();
    if (this.phase !== 'count') {
      if (this.holder) this.#carry(); else { if (play) this.#dribble(); ball.step(DT, this.pitch, this.turf, this.emit); if (play) this.#slides(); this.#bodies(); if (play) this.#control(); }
    }
    if (play) this.#rules();
    else if (this.phase === 'goal' && (this.wait -= DT) <= 0) { if (this.over) this.#done(); else if (this.replay) { this.phase = 'replay'; this.emit({ t: 'replay' }); } else this.#next(); }
  }
  act(m, act) { m.act = act; m.at = 0; if (!HIT[act]) m.swing = null; }

  // ---- 真人操作：held 为当前按键，press / release 为这一步里按下、松开的键；cx、cy 是手指在射门键上滑动的方向 ----
  control(m, i) {
    m.pace = 1; m.look = undefined;
    m.ix = i.x; m.iy = i.y; const l = Math.hypot(m.ix, m.iy); if (l < 0.18) m.ix = m.iy = 0; else if (l > 1) { m.ix /= l; m.iy /= l; }
    if (i.press & SPRINT) m.burst = 0.8; m.sprint = !!(i.held & SPRINT) || m.burst > 0;
    if (this.phase === 'goal') { if (i.press && m.team === this.scorer && m.act !== 'slide') this.celebrate(m, i.press); return; }
    if (this.phase !== 'play') { if (!(i.held & SHOOT)) m.chg = -1; if (!(i.held & PASS)) m.pchg = -1; return; }
    const c = this.context(m);
    if (i.press & SHOOT) { if (c === 3) this.slide(m); else m.chg = 0; }
    if (i.press & PASS) { if (c === 3) this.poke(m); else if (c === 2) this.call(m); else m.pchg = 0; }
    if (m.chg >= 0) { m.chg = Math.min(1.3, m.chg + DT / 0.7); const b = this.ball; if (this.owner !== m && b.z > 0.85 && this.canKick(m)) { m.buf = { k: SHOOT, pow: Math.max(0.45, m.chg), cx: i.cx, cy: i.cy, t: 0.1 }; m.chg = -1; } } // 空中来球：按住射门就直接凌空或头球
    if (m.pchg >= 0) m.pchg += DT;
    if (i.release & SHOOT && m.chg >= 0) { m.buf = { k: SHOOT, pow: m.chg, cx: i.cx, cy: i.cy, t: 0.45 }; m.chg = -1; }
    if (i.release & PASS && m.pchg >= 0) { m.buf = { k: PASS, pow: m.pchg, cx: 0, cy: 0, t: 0.45 }; m.pchg = -1; }
  }
  context(m) { const o = this.holder || this.owner; return !o ? 0 : o === m ? 1 : o.team === m.team ? 2 : 3; } // 0 无主 1 自己 2 队友 3 对手
  call(m) { if (m.callT > 0) return; m.callT = 1.6; this.emit({ t: 'call', id: m.id, to: this.owner?.id }); }
  celebrate(m, k) { if (!FREE.has(m.act) || (m.act === 'plane' && m.at < 0.4)) return; this.act(m, k & SHOOT ? 'knee' : k & PASS ? 'flip' : 'plane'); if (m.act === 'knee') { // 滑跪：前面空地不够就往场内偏一点、慢一点，停在围板前
      const room = (a) => { let d = 99; const c = Math.cos(a), s = Math.sin(a); for (const e of this.pitch.edges) { const v = c * e.nx + s * e.ny; if (v < -0.05) d = Math.min(d, (depth(e, m.x, m.y) - 0.75) / -v); } return d; }; let best = m.face, far = room(best); for (const q of [0.25, -0.25, 0.5, -0.5]) { const d = room(m.face + q); if (far < 4 && d > far + 0.3) { far = d; best = m.face + q; } } m.face = best;
      const v = Math.min(Math.max(5, Math.hypot(m.vx, m.vy)), Math.sqrt(2 * 3.2 * Math.max(0.15, far))); m.vx = Math.cos(m.face) * v; m.vy = Math.sin(m.face) * v; } this.emit({ t: 'party', id: m.id }); }

  // ---- 踢球 ----
  canKick(m) { const b = this.ball, r = this.owner === m ? 1.2 : this.owner ? 0.85 : 1.1; return !this.holder && FREE.has(m.act) && m.kickCd <= 0 && b.z < 2.45 && Math.hypot(b.x - m.x, b.y - m.y) < r; }
  #fire(m) { const f = m.buf; if (!f) return; if (this.canKick(m)) { m.buf = null; const l = Math.hypot(m.ix, m.iy), dx = l ? m.ix / l : Math.cos(m.face), dy = l ? m.iy / l : Math.sin(m.face); if (f.k === SHOOT) this.shoot(m, dx, dy, f.pow, f.cx, f.cy); else this.pass(m, dx, dy, f.pow); } else if ((f.t -= DT) <= 0) m.buf = null; }
  // 起脚：先摆腿，脚到球的那一刻才算触球。用离球近的那只脚；空中高球用头
  #wind(m, act, aim, go) {
    const b = this.ball, high = b.z + b.vz * HIT.head - 0.5 * G * HIT.head ** 2 > 1.25, a = high ? 'head' : act; m.side = -(b.x - m.x) * Math.sin(m.face) + (b.y - m.y) * Math.cos(m.face) > -0.06 ? 1 : -1; this.act(m, a); m.aim = aim; const v = Math.hypot(m.vx, m.vy), f = cadence(v); m.stride = Math.floor(m.stride) + 1 + (m.side > 0 ? 0 : 0.5) + duty(v) * 0.3 - f * HIT[a]; m.kickCd = HIT[a] + 0.3; m.chg = m.pchg = -1; m.swing = go;
  }
  #swing(m) {
    if (!m.swing || m.at < HIT[m.act]) return; const b = this.ball, go = m.swing; m.swing = null; if (this.holder || b.goal || b.z > 2.5 || Math.hypot(b.x - m.x, b.y - m.y) > (this.owner && this.owner !== m ? 1.0 : 1.55)) return; go(); // 球已经被捅走：踢空
  }
  #strike(m, vx, vy, vz, spin, kind) {
    const b = this.ball; b.vx = vx; b.vy = vy; b.vz = vz; b.rolling(); b.wx *= 0.5; b.wy *= 0.5; b.wz = spin; this.owner = this.passTo = null; m.lost = 0.35; m.kickCd = 0.28; m.trap = 0.3; m.chg = m.pchg = -1; m.dx = vx; m.dy = vy;
    this.touch(m, kind); const v = b.speed; this.emit({ t: 'kick', id: m.id, v, x: b.x, y: b.y, z: b.z, kind }); return v;
  }
  // 射门：摇杆给方向，时间给力量，手指往哪边滑球就往哪边拐；往回拉是挑射，往前推是贴地
  shoot(m, dx, dy, pow, cx = 0, cy = 0, err = 0) { this.#wind(m, 'kick', Math.atan2(dy, dx), () => this.#shot(m, dx, dy, pow, cx, cy, err)); }
  #shot(m, dx, dy, pow, cx, cy, err) {
    const b = this.ball, high = b.z > 1.25, air = b.z > 0.5; let aim = Math.atan2(dy, dx), dist = 14, best = 0.42, goal = null;
    for (const g of this.foes(m)) { // 大致朝着球门时帮忙瞄进门框，摇杆偏上偏下决定远角近角
      const ex = g.x - b.x, ey = g.y - b.y, d = Math.hypot(ex, ey), off = Math.abs(wrap(Math.atan2(ey, ex) - aim)), wide = Math.atan2(g.w * Math.abs((ex * g.nx + ey * g.ny) / d), d), miss = Math.max(0, off - wide);
      if ((ex * g.nx + ey * g.ny) > 0 || miss > best || d > 40) continue; best = miss; goal = g; dist = d;
    }
    if (goal) {
      const g = goal, dn = dx * g.nx + dy * g.ny, dp = (b.x - g.x) * g.nx + (b.y - g.y) * g.ny; let t = dn < -0.05 ? (b.x - g.x) * g.tx + (b.y - g.y) * g.ty + (dx * g.tx + dy * g.ty) * (dp / -dn) : 0;
      const lim = g.w - 0.38; t = clamp(t, -lim, lim); aim = Math.atan2(g.y + g.ty * t - b.y, g.x + g.tx * t - b.x); dist = Math.hypot(g.x + g.tx * t - b.x, g.y + g.ty * t - b.y);
    }
    const back = -(cx * dx + cy * dy), curl = clamp(cx * -dy + cy * dx, -1, 1), chip = clamp((back - 0.25) / 0.75, 0, 1), low = clamp((-back - 0.25) / 0.75, 0, 1), p = Math.min(1, pow), over = Math.max(0, pow - 1);
    let v = (high ? 11 + 6 * p : 13 + 15.5 * p) * (1 - 0.12 * low); if (chip) v = v + (Math.min(v, 9 + dist * 0.42) - v) * chip;
    const turned = Math.abs(wrap(aim - m.face)), sloppy = 0.012 + (m.sprint ? 0.022 : 0) + (air ? 0.04 : 0) + Math.min(0.05, turned * 0.018) + over * 0.06 + err, n = () => this.rand() + this.rand() - this.rand() - this.rand();
    const T = dist / v, spin = Math.abs(curl) > 0.2 ? curl * 75 : 0; aim -= Math.atan2(0.5 * MAG * spin * v * T * T * 0.8, dist); aim += n() * sloppy; // 先往外侧起脚，再由旋转拐回来
    let top = 0.35 + p * 1.05 + over * 3.4 + chip * 0.75; top += (0.25 - top) * low; top += n() * sloppy * 6; const grav = G - 0.0; let vz = (Math.max(R, top) - b.z) / T + 0.5 * grav * T;
    vz = clamp(vz, -6, 13); if (this.practice && m.bot) v *= 0.9; m.shots++;
    const s = this.#strike(m, Math.cos(aim) * v, Math.sin(aim) * v, vz, spin, 'shot'); m.top = Math.max(m.top, s * 3.6); this.shot = { by: m, t: this.t, v: s, goal };
  }
  // 传球：点一下找摇杆方向最合适的队友，带提前量；按久一点变成过顶球
  mate(m, dx, dy) {
    let best = null, bs = 1e9; const b = this.ball;
    for (const q of this.men) { if (q === m || q.team !== m.team || q.off || (q.gk && this.men.some((z) => z !== m && !z.gk && z.team === m.team))) continue; const ex = q.x + q.vx * 0.4 - b.x, ey = q.y + q.vy * 0.4 - b.y, d = Math.hypot(ex, ey), off = Math.abs(wrap(Math.atan2(ey, ex) - Math.atan2(dy, dx))); if (off > 0.95 || d < 1.2) continue; const s = off * 9 + d * 0.16 - (q.callT > 0 ? 2.5 : 0); if (s < bs) { bs = s; best = q; } }
    return best;
  }
  pass(m, dx, dy, hold = 0, to = this.mate(m, dx, dy), err = 0.012) { this.#wind(m, 'pass', to ? Math.atan2(to.y - m.y, to.x - m.x) : Math.atan2(dy, dx), () => this.send(m, dx, dy, hold, to, err)); return to; }
  send(m, dx, dy, hold, to, err = 0.012) { // 球离脚（或离手）
    const b = this.ball, lob = hold > 0.24, roll = this.turf.roll; let tx, ty, D;
    if (to) { let T = 0.5; for (let i = 0; i < 3; i++) { const o = { x: to.x + to.vx * T * 0.75, y: to.y + to.vy * T * 0.75 }; clampIn(this.pitch, o, 0.7); tx = o.x; ty = o.y; D = Math.max(3, Math.hypot(tx - b.x, ty - b.y) - (b.z > 1.4 ? 1.6 : 0)); /* 从高处抛会多飞一点 */ T = lob ? Math.sqrt(D / 5) : D / (7 + D * 0.32); } }
    else { D = lob ? 9 + Math.min(1, hold) * 9 : 8; tx = b.x + dx * D; ty = b.y + dy * D; }
    const a = Math.atan2(ty - b.y, tx - b.x) + (this.rand() + this.rand() - 1) * err * 2; let v, vz;
    if (lob || b.z > 0.8) { const up = b.z > 0.8 && !lob ? 0.25 : 0.78; v = clamp(Math.sqrt((G * D) / Math.max(0.5, Math.sin(2 * up))) * 1.06, 6, 18); vz = v * Math.sin(up); v *= Math.cos(up); } else { v = clamp(Math.sqrt(40 + 2.3 * roll * D + D * 5), 7, 20); vz = 0; }
    this.#strike(m, Math.cos(a) * v, Math.sin(a) * v, vz, 0, 'pass'); this.passTo = to; this.passBy = m; this.passT = this.t; if (to) this.emit({ t: 'pass', id: m.id, to: to.id });
  }
  slide(m) { if (!FREE.has(m.act) || m.slideCd > 0 || m.card > 0) return false; const l = Math.hypot(m.ix, m.iy); if (l) m.face = Math.atan2(m.iy, m.ix); const v = Math.min(9.6, Math.max(6.2, Math.hypot(m.vx, m.vy) + 1.8)); m.vx = Math.cos(m.face) * v; m.vy = Math.sin(m.face) * v; m.slideCd = 1.6; m.won = false; m.chg = m.pchg = -1; m.hitMen = null; this.act(m, 'slide'); this.emit({ t: 'slide', id: m.id, x: m.x, y: m.y }); return true; }
  poke(m) { if (!FREE.has(m.act) || m.pokeCd > 0) return false; m.pokeCd = 0.65; m.won = false; const b = this.ball, a = Math.atan2(b.y - m.y, b.x - m.x); if (Math.abs(wrap(a - m.face)) < 1.3) m.face = a; this.act(m, 'poke'); m.vx += Math.cos(m.face) * 1.6; m.vy += Math.sin(m.face) * 1.6; return true; }

  // ---- 移动：加速度受抓地力限制，所以急停急转都要付出时间 ----
  // 上身像倒立摆：被撞、脚下打滑时偏离重心（lx ly，单位米），靠迈步慢慢救回来；没站稳时蹬不上力
  shove(m, vx, vy) { m.lx ||= 0; m.ly ||= 0; m.lu = (m.lu || 0) + vx; m.lw = (m.lw || 0) + vy; const k = Math.hypot(m.lu, m.lw) / 3.6; if (k > 1) { m.lu /= k; m.lw /= k; } }
  #sway(m) { if (!m.lx && !m.ly && !m.lu && !m.lw) return 0; m.lu += (-42 * m.lx - 5.8 * m.lu) * DT; m.lw += (-42 * m.ly - 5.8 * m.lw) * DT; m.lx += m.lu * DT; m.ly += m.lw * DT; const l = Math.hypot(m.lx, m.ly); if (l + Math.hypot(m.lu, m.lw) < 0.004) m.lx = m.ly = m.lu = m.lw = 0; return Math.min(1, l / 0.22); }
  #move(m) {
    const g = this.turf.grip, off = this.#sway(m); let sp = Math.hypot(m.vx, m.vy); m.slipCd = (m.slipCd || 0) - DT;
    if (m.act === 'slide' || m.act === 'knee') { const k = Math.max(0, sp - (m.act === 'knee' ? 3.2 : 8) * (0.55 + g * 0.45) * DT) / (sp || 1); m.vx *= k; m.vy *= k; }
    else if (m.act === 'fall' || m.act === 'rise' || m.act === 'dive' || m.act === 'flip') { const k = Math.exp(-(m.act === 'dive' && m.at < 0.5 ? 0.6 : 5 * g) * DT); m.vx *= k; m.vy *= k; }
    else {
      const go = Math.hypot(m.ix, m.iy), run = m.sprint && go > 0.5 && !m.tired && m.act !== 'plane', own = this.owner === m;
      m.stam = clamp(m.stam + (run ? -0.24 : go > 0.3 ? 0.13 : 0.22) * DT, 0, 1); if (m.stam <= 0) m.tired = true; else if (m.stam > 0.22) m.tired = false;
      const top = (run ? DASH : RUN) * this.turf.pace * (own ? 0.93 : 1) * (m.chg >= 0 && own ? 0.72 : 1) * (m.pace || 1) * (m.act === 'hold' ? 0 : 1), wx = m.ix * top - m.vx, wy = m.iy * top - m.vy, w = Math.hypot(wx, wy), along = Math.min(1, (wx * m.vx + wy * m.vy) / (w * sp || 1)), rush = clamp((sp - 3) / (DASH - 3), 0, 1) * Math.min(1, g * g), a = ACCEL * g * (m.act === 'trip' ? 0.25 : m.act === 'kick' || m.act === 'poke' ? 0.55 : m.act === 'pass' || m.act === 'chest' ? 0.75 : 1) * (1 - 0.45 * off) * (m.gk ? 1 : along > 0 || sp < 1 ? 1 - 0.38 * (sp < 1 ? 1 : along) * (1 + 0.95 * Math.min(1, sp / DASH)) - HEFT * rush * (1 - along) : 1 - HEFT * rush) * DT, k = w > a ? a / w : 1; // 刹车和变向靠抓地，加速靠蹬地：越快越难再加速，也越难刹住
      if (g < 0.8 && sp > 6 && m.slipCd < 0 && go > 0.5 && (m.ix * m.vx + m.iy * m.vy) / (go * sp) < -0.2) { m.slipCd = 1.2; this.shove(m, (-m.vx / sp) * 2.2, (-m.vy / sp) * 2.2); } /* 湿滑场地高速急转：脚往前溜，上身往后倒 */ m.vx += wx * k; m.vy += wy * k; const want = m.look ?? (go ? Math.atan2(m.iy, m.ix) : this.passTo === m ? Math.atan2(this.ball.y - m.y, this.ball.x - m.x) : null); const face = m.swing ? m.aim : want; if (face !== null && (m.swing || !(HIT[m.act] && m.at < 0.24))) { const d = wrap(face - m.face), r = (m.swing ? 15 : own ? 13 : 11) * DT; m.face = wrap(m.face + clamp(d, -r, r)); }
    }
    m.x += m.vx * DT; m.y += m.vy * DT; const e = clampIn(this.pitch, m, m.act === 'slide' ? 0.6 : BODY); if (e) { const v = m.vx * e.nx + m.vy * e.ny; if (v < 0) { m.vx -= v * e.nx; m.vy -= v * e.ny; } if (v < -6) this.emit({ t: 'board', v: -v, x: m.x, y: m.y, z: 0.8 }); }
    sp = Math.hypot(m.vx, m.vy); m.stride += cadence(sp) * Math.min(1, sp / 0.4) * DT; if (this.phase === 'play') m.dist += sp * DT;
  }
  #around(m, down) { // 地上躺着人：不能从身上穿过去，贴着边绕开
    const dx = m.x - down.x, dy = m.y - down.y, d = Math.hypot(dx, dy), r = BODY + 0.24; if (d >= r || d < 1e-6) return; const nx = dx / d, ny = dy / d, v = m.vx * nx + m.vy * ny;
    m.x += nx * (r - d) * 0.3; m.y += ny * (r - d) * 0.3; if (v >= 0) return; const s = (m.vx * -ny + m.vy * nx || m.i % 2 - 0.5) > 0 ? 1 : -1; m.vx += -nx * v - ny * s * -v * 0.6; m.vy += -ny * v + nx * s * -v * 0.6;
  }
  #part(a, b, r, ka) { // 慢慢隔开两个人，不改速度：ka 是 a 让多少
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy); if (d >= r || d < 1e-6) return; const o = Math.min(r - d, 1.8 * DT) / d; a.x -= dx * o * ka; a.y -= dy * o * ka; b.x += dx * o * (1 - ka); b.y += dy * o * (1 - ka);
  }
  #crowd() { // 身体对抗：动量守恒的碰撞，冲得猛的一方能把人撞趔趄
    for (let i = 0; i < this.men.length; i++) for (let j = i + 1; j < this.men.length; j++) {
      const a = this.men[i], b = this.men[j]; if (a.off || b.off || a.act === 'slide' || b.act === 'slide') continue; if (a.act === 'fall' || b.act === 'fall') { if (a.act !== b.act) this.#around(a.act === 'fall' ? b : a, a.act === 'fall' ? a : b); else this.#part(a, b, 0.95, 0.5); continue; } const hold = this.holder; if (hold && (hold === a || hold === b)) this.#part(a, b, 1.15, hold === a ? 0 : 1); // 门将抱着球要抛，别人得让出身位
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), r = BODY * 2; if (d >= r || d < 1e-6) continue; const nx = dx / d, ny = dy / d, o = (r - d) / 2, v = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      a.x -= nx * o; a.y -= ny * o; b.x += nx * o; b.y += ny * o; if (v <= 0) continue; const j2 = v * 0.55; a.vx -= nx * j2; a.vy -= ny * j2; b.vx += nx * j2; b.vy += ny * j2; if (v > 1.5) { const h = j2 * Math.min(1, (v - 1.5) / 3); this.shove(a, -nx * h, -ny * h); this.shove(b, nx * h, ny * h); } /* 轻轻一蹭没反应 */
      if (v > 5.5 && a.team !== b.team && this.phase === 'play') { const pa = a.vx * nx + a.vy * ny + j2, pb = -(b.vx * nx + b.vy * ny) + j2, weak = pa > pb ? b : a; if (!weak.gk && FREE.has(weak.act)) { const side = Math.abs(Math.sin(Math.atan2(ny, nx) - weak.face)), ride = this.owner === weak && side > 0.75 && v < 7.5 && weak.stam > 0.25; /* 肩并肩的冲撞，还有体力就踉跄着把球护住 */ if (!ride) this.act(weak, v > 9.5 && side < 0.8 ? 'fall' : 'trip'); if (!ride && this.owner === weak) { this.owner = null; weak.lost = 0.3; } } this.emit({ t: 'bump', v, id: weak.id, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }); }
    }
  }

  // ---- 带球：脚每隔一段时间碰一次球，两次触球之间球自己滚。冲刺时趟得更远，更容易丢 ----
  #dribble() {
    const m = this.owner, b = this.ball; if (!m) return; const d = Math.hypot(b.x - m.x, b.y - m.y), sp = Math.hypot(m.vx, m.vy), go = Math.hypot(m.ix, m.iy), dash = m.sprint && !m.tired && go > 0.5;
    if (d > (dash ? 2.3 : 1.75) || !FREE.has(m.act) || b.z > 1.2) { this.owner = null; return; } if (b.z > R + 0.25 || d > 1.05) return;
    const run = (dash ? DASH : RUN) * this.turf.pace * 0.93 * go * (m.chg >= 0 ? 0.72 : 1) * (m.pace || 1), dx = go ? m.ix / go : Math.cos(m.face), dy = go ? m.iy / go : Math.sin(m.face), bv = Math.hypot(b.vx, b.vy), off = bv > 1 ? (b.vx * dx + b.vy * dy) / bv : go ? -1 : 1;
    if (m.touchCd > 0 && !(off < 0.85 && m.touchCd < 0.2)) return; const still = go < 0.1; if (!still && m.touchCd > -0.16 && sp > 1.5 && d > 0.45) { const D = duty(sp), s = [0, 0.5].map((o) => ((m.stride + o) % 1 - D) / (1 - D)); if (!s.some((x) => x > 0.55 && x < 0.95)) { m.touchCd -= DT; return; } } // 等一只脚摆到身前再触球
    const T = still ? 0.16 : dash ? 0.4 : 0.27, lead = still ? 0.5 : dash ? 1.1 : 0.42 + run * 0.045, vx = (m.vx + dx * run) / 2, vy = (m.vy + dy * run) / 2; // 预计这段时间里人会跑到哪
    let kx = (m.x + (still ? m.vx : vx) * T + dx * lead - b.x) / T, ky = (m.y + (still ? m.vy : vy) * T + dy * lead - b.y) / T; const extra = still ? 0 : this.turf.roll * T * 0.5; kx += dx * extra; ky += dy * extra;
    const k = Math.hypot(kx, ky), lim = Math.max(3.4, sp + 4.2), c = k > lim ? lim / k : 1; if (still && k < 0.5 && bv < 0.5) return;
    b.vx = kx * c; b.vy = ky * c; b.vz = 0; b.rolling(); m.touchCd = T; m.tapT = this.t; if (!still) this.emit({ t: 'tap', id: m.id, v: k * c, x: b.x, y: b.y }); this.touch(m, 'tap');
  }
  #control() { // 谁能把球停住：离脚够近、球不太高也不太快
    const b = this.ball, o = this.owner; if (this.holder || b.goal) return; let best = null, bd = 1e9; const od = o ? this.#foot(o) : 0;
    for (const m of this.men) {
      if (m.off || m.gk || m === o || m.lost > 0 || !FREE.has(m.act) || m.act === 'plane' || (this.passTo && m === this.passBy) || b.z > 1.45 || (o && o.team === m.team)) continue;
      const poke = m.act === 'poke', d = o ? this.#foot(m) : Math.min(this.#foot(m), Math.hypot(b.x - m.x, b.y - m.y) + 0.1), rel = Math.hypot(b.vx - m.vx, b.vy - m.vy, b.vz * 0.5), last = this.touches[0], friend = this.passTo === m || (last && last.m.team === m.team);
      if (d > (o ? (poke ? 0.72 : 0.42) : poke ? 0.9 : 0.72) || rel > (friend ? 22 : poke ? 18 : 13.5) || (o && d > od + (poke ? 0.25 : -0.08))) continue;
      if (m.buf && b.z > 0.5) continue; if (d < bd) { bd = d; best = m; }
    }
    if (!best) return; const m = best, rel = Math.hypot(b.vx - m.vx, b.vy - m.vy), foe = o || this.touches.find((t) => this.t - t.t < 1.2 && t.m !== m)?.m;
    if (b.z > 0.5) { if (m.trap <= 0) { b.vx = m.vx + (b.vx - m.vx) * 0.12; b.vy = m.vy + (b.vy - m.vy) * 0.12; b.vz = Math.min(b.vz, 0) * 0.3 - 0.4; m.trap = 0.3; if (m.act === 'run' && b.z > 0.9) this.act(m, 'chest'); this.touch(m, 'chest'); this.emit({ t: 'trap', id: m.id, v: rel }); } return; } // 胸部、大腿停球
    if (foe && foe.team !== m.team && (o || foe !== m)) { if (o) { o.lost = 0.45; m.steals++; this.emit({ t: 'steal', id: m.id, from: o.id }); } }
    b.vx = m.vx + (b.vx - m.vx) * 0.16; b.vy = m.vy + (b.vy - m.vy) * 0.16; b.vz *= 0.2; b.rolling(); b.wz = 0; // 第一脚停球：来球越猛，弹开越远
    this.owner = m; this.passTo = null; m.touchCd = 0.05; this.touch(m, 'trap'); if (rel > 3) this.emit({ t: 'trap', id: m.id, v: rel });
  }
  #foot(m) { const b = this.ball; return Math.hypot(b.x - m.x - Math.cos(m.face) * 0.35, b.y - m.y - Math.sin(m.face) * 0.35); }
  #slides() { // 铲球：先碰到球是好球，先碰到人就是犯规
    const b = this.ball;
    for (const m of this.men) {
      if (m.act !== 'slide' || m.at > 0.5) continue; const cx = Math.cos(m.face), cy = Math.sin(m.face), sp = Math.hypot(m.vx, m.vy), near = (x, y) => { const t = clamp((x - m.x) * cx + (y - m.y) * cy, 0, 1.05); return Math.hypot(x - m.x - cx * t, y - m.y - cy * t); };
      if (!m.won && b.z < 0.6 && near(b.x, b.y) < R + 0.2) { const o = this.owner; if (o && o.team !== m.team) { m.steals++; o.lost = 0.6; this.emit({ t: 'steal', id: m.id, from: o.id }); } m.won = true; this.owner = this.passTo = null; b.vx = cx * (sp * 0.8 + 3); b.vy = cy * (sp * 0.8 + 3); b.vz = 1.3; m.lost = 0.2; m.trap = 0.4; this.touch(m, 'slide'); this.emit({ t: 'kick', id: m.id, v: 8, x: b.x, y: b.y, z: b.z, kind: 'slide' }); }
      for (const q of this.men) {
        if (q === m || q.team === m.team || q.off || q.gk || !FREE.has(q.act) || near(q.x, q.y) > 0.4) continue; q.vx = q.vx * 0.5 + m.vx * 0.4; q.vy = q.vy * 0.5 + m.vy * 0.4; if (this.owner === q) this.owner = null; q.lost = 0.3; q.chg = q.pchg = -1;
        if (m.won) this.act(q, 'trip'); else { this.act(q, 'fall'); m.card = 6; m.slideCd = 6; this.act(m, 'fall'); m.at = -0.7; this.emit({ t: 'foul', id: m.id, on: q.id, x: q.x, y: q.y }); break; } // 犯规的人爬起来更慢，6 秒内不能再铲
      }
    }
  }
  #bodies() { // 球打在身上：头、躯干、两条正在迈的腿各算各的，所以球能从两腿之间穿过去，也会被抬起的脚挡出去
    const b = this.ball; if (b.goal) return;
    for (const m of this.men) {
      if (m.off || m === this.owner || m.trap > 0 || (m.gk && m.act !== 'fall' && this.phase === 'play')) continue; const dx = b.x - m.x, dy = b.y - m.y; if (dx * dx + dy * dy > 2.2 || b.z > 1.95) continue;
      let best = null, deep = 0; for (const c of limbs(m)) {
        const ex = c[3] - c[0], ey = c[4] - c[1], ez = c[5] - c[2], k = clamp(((b.x - c[0]) * ex + (b.y - c[1]) * ey + (b.z - c[2]) * ez) / (ex * ex + ey * ey + ez * ez + 1e-9), 0, 1), nx = b.x - c[0] - ex * k, ny = b.y - c[1] - ey * k, nz = b.z - c[2] - ez * k, d = Math.hypot(nx, ny, nz), o = c[6] + R - d;
        if (o > deep && d > 1e-6) { deep = o; best = { nx: nx / d, ny: ny / d, nz: nz / d, sx: m.vx + (c[7] || 0) * k, sy: m.vy + (c[8] || 0) * k, e: c[9] || 0.32 }; }
      }
      if (!best) continue; const { nx, ny, nz, sx, sy, e } = best, v = b.hit(nx, ny, nz, e, 0.3, sx, sy); b.x += nx * deep; b.y += ny * deep; b.z = Math.max(R, b.z + nz * deep);
      if (v > 2) { this.touch(m, 'body'); if (this.passTo !== m) this.passTo = null; this.emit({ t: 'body', id: m.id, v, x: b.x, y: b.y }); }
    }
  }
  #carry() { // 球跟着手走，接住的一瞬间不会跳过去
    const m = this.holder, b = this.ball, c = Math.cos(m.face), s = Math.sin(m.face), [f, r, z] = carried(m.act, m.at, m.z), g = m.act === 'dive' ? m.out : 1, rx = -s * g, ry = c * g, k = 1 - Math.exp(-DT * (m.act === 'throw' || m.act === 'roll' ? 30 + m.at * 900 : 22)), tx = m.x + c * f + rx * r, ty = m.y + s * f + ry * r;
    b.x += m.vx * DT; b.y += m.vy * DT; b.x += (tx - b.x) * k; b.y += (ty - b.y) * k; b.z += (z - b.z) * k; b.vx = m.vx; b.vy = m.vy; b.vz = 0; b.wx = b.wy = b.wz = 0; }
  touch(m, k) { this.idle = 0; m.ballT = this.t; const l = this.touches; if (l[0]?.m === m && l[0].k !== 'shot') { l[0].t = this.t; l[0].k = k; return; } l.unshift({ m, k, t: this.t }); if (l.length > 8) l.pop(); }

  // ---- 进球、计时、胜负 ----
  #rules() {
    const b = this.ball, g = b.goal; this.idle += DT; if (this.passTo && this.t - this.passT > 2.2) this.passTo = null;
    if (this.idle > 9 || ![b.x, b.y, b.z].every(Number.isFinite)) { b.place(0, this.mode === 'ffa' ? 0 : this.pitch.cy, 4); this.owner = this.holder = null; this.idle = 0; this.emit({ t: 'drop' }); }
    if (g) return this.#goal(g); if (this.practice) return;
    if (!this.golden) {
      const before = this.time; this.time = Math.max(0, this.time - DT); if (before > 30 && this.time <= 30 && this.total > 60) this.emit({ t: 'late' });
      if (this.time > 0) return; this.extra = (this.extra || 0) + DT; if (this.shot && this.t - this.shot.t < 1.6 && !this.holder && !this.owner && this.extra < 3) return; // 终场前踢出的球让它飞完
      if (this.#lead() >= 0) { this.over = true; this.#done(); } else { this.golden = true; this.time = 0; this.men.forEach((m) => { if (m.gk) m.off = true; }); this.emit({ t: 'golden' }); this.kickoff(-1); this.wait = 2.6; }
    } else if ((this.time += DT) > 120) { this.over = true; this.#done(); }
  }
  #lead() { const top = Math.max(...this.score), who = this.score.flatMap((s, i) => (s === top ? [i] : [])); return who.length === 1 ? who[0] : -1; }
  #goal(g) {
    const b = this.ball, last = this.touches[0]; let by = last?.m || null;
    if (by && by.team === g.side) { const real = this.touches.find((t) => t.m.team !== g.side && this.t - t.t < 3.5); if (real && (last.k === 'body' || last.k === 'save' || by.gk || this.t - real.t < 1)) by = real.m; } // 碰到防守者弹进去的算射门的人
    const own = !by || by.team === g.side, side = own ? (this.mode === 'ffa' ? -1 : 1 - g.side) : by.team; let help = null;
    if (!own) { by.goals++; const i = this.touches.findIndex((t) => t.m === by), a = this.touches.slice(i + 1).find((t) => t.m !== by); if (a && a.m.team === by.team && this.t - a.t < 9 && this.mode !== 'ffa') { help = a.m; help.assists++; } } else if (by) by.own++;
    if (side >= 0) this.score[side]++; if (this.mode === 'ffa') this.score[g.side]--;
    const v = this.shot && this.t - this.shot.t < 3 ? this.shot.v * 3.6 : b.speed * 3.6; this.owner = this.holder = this.passTo = null; for (const m of this.men) { m.chg = m.pchg = -1; m.buf = null; }
    this.scorer = side; this.conceded = g.side; this.lastGoal = { by, help, own, side, goal: g, v }; this.phase = 'goal'; this.wait = this.practice ? 1.4 : 2.8; this.over = this.golden && this.#lead() >= 0;
    this.emit({ t: 'goal', id: by?.id, help: help?.id, own, side, on: g.side, v, x: g.x, y: g.y });
  }
  #done() {
    this.phase = 'done'; this.winner = this.#lead(); const worth = (m) => m.goals * 3 + m.assists * 2 + m.steals * 0.4 + m.shots * 0.1 - m.own;
    const list = this.men.filter((m) => !m.gk).map((m) => ({ ...m, score: this.score[m.team], worth: worth(m) })); list.sort((a, b) => (this.mode === 'ffa' ? b.score - a.score : 0) || b.worth - a.worth);
    list.forEach((m) => { m.rank = this.mode === 'ffa' ? 1 + list.filter((q) => q.score > m.score).length : 1 + list.indexOf(m); }); this.ranking = list; for (const m of this.men) if (m.team === this.winner && !m.gk) this.act(m, ['knee', 'flip', 'plane'][Math.floor(this.rand() * 3)]); this.emit({ t: 'end', winner: this.winner });
  }

  // ---- 中途加入与离开：真人接管电脑球员，走了再还给电脑，人数始终平衡 ----
  takeover(p) {
    if (this.men.some((m) => m.id === p.id)) return null; const humans = (s) => this.men.filter((m) => m.team === s && !m.bot).length, free = this.men.filter((m) => m.bot && !m.gk && !m.off && (this.mode !== 'cup' || m.team === 0));
    free.sort((a, b) => (this.mode === 'team' ? humans(a.team) - humans(b.team) || (b.team === p.team) - (a.team === p.team) : 0)); const m = free[0]; if (!m) return null;
    Object.assign(m, { id: p.id, name: p.name, color: p.color, bot: false, auto: false, pace: 1, look: undefined, sprint: false }); return m;
  }
  leave(id, name) { const m = this.men.find((q) => q.id === id); if (m) Object.assign(m, { id: 'bot_' + id, name, bot: true, level: this.mode === 'cup' && m.team === 0 ? 2 : 1, auto: false, chg: -1, pchg: -1, brain: { wait: 0 } }); return m; }

  // 画面快照：球 7 个数，之后每名球员 STRIDE 个数。回放也用它
  snap(out = new Float32Array(7 + this.men.length * STRIDE)) {
    const b = this.ball; out.set([b.x, b.y, b.z, ...b.q]);
    this.men.forEach((m, i) => out.set([m.x, m.y, m.face, m.vx, m.vy, ACTS.indexOf(m.act), m.at, m.stride, Math.max(m.chg, m.pchg >= 0 ? Math.min(1, m.pchg * 2) : -1), m.off ? 1 : 0, m.z, (m.act === 'dive' ? m.out : m.side) || 0, m.lx || 0, m.ly || 0], 7 + i * STRIDE)); return out;
  }
}
const MAG = 0.0062;
