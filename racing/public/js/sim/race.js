// 一轮比赛的全部规则：物理、道具、障碍、名次。不碰画面，所以能在测试里整场快进。
import { SHOULDER, TOP, TURN, gap, wrap, hazardAt } from './track.js';
import { drive } from './bot.js';

export const DT = 1 / 120;
export const ACC = 34, GRAV = 24;
export { TOP };
// 漂移按“车头转过的角度”蓄力（弧度）：直线上左右晃攒不出喷射，弯越大喷得越久。[需要的角度, 喷射秒数]
export const DRIFT = [[0.85, 0.7], [1.9, 1.2], [3.1, 1.8]];
export const TOW = 24; // 尾流能拖到的距离（米）
export const ITEMS = ['boost', 'bomb', 'oil', 'shield', 'rocket', 'emp'];
export const ITEM_NAMES = { boost: '氮气', bomb: '炸弹', oil: '油渍', shield: '护盾', rocket: '导弹', emp: '电磁脉冲' };
export const POINTS = [12, 9, 7, 5, 4, 3, 2, 1];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const angle = (a) => { a %= Math.PI * 2; return a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a; };
function rng(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const byOrder = (a, b) => (a.retired ? 1 : 0) - (b.retired ? 1 : 0) || (a.done ?? 1e9) - (b.done ?? 1e9) || b.total - a.total;

export class Race {
  constructor(track, entrants, { laps = 5, seed = 1 } = {}) {
    this.track = track; track.line; /* 载入时就算好赛车线，免得发车瞬间卡一下 */ this.laps = laps; this.rand = rng(seed); this.t = 0; this.phase = 'countdown'; this.count = 3.6;
    this.events = []; this.shots = []; this.oils = []; this.nextShot = 1;
    this.boxes = track.boxes.map((b) => ({ ...b, off: 0 }));
    this.firstDone = null; this.ranking = []; this.rankTimer = 0;
    this.cars = entrants.map((e, i) => {
      const s = wrap(-7 - i * 4.2, track.length), d = (i % 2 ? 0.42 : -0.42) * track.half, p = track.at(s), yaw = Math.atan2(p.tx, p.tz);
      const x = p.x + p.nx * d, z = p.z + p.nz * d;
      return {
        ...e, i, x, y: p.y, z, yaw, vx: 0, vz: 0, vy: 0, px: x, py: p.y, pz: z, pyaw: yaw, s, d, vf: 0,
        total: s - track.length, lap: 0, best: null, lapStart: 0, done: null, rank: i + 1,
        in: { steer: 0, gas: false, brake: false }, steer: 0, air: false, boost: 0, spin: 0, spinDir: 1, inv: 0, squash: 0, zap: 0, shield: 0,
        drift: 0, charge: 0, tier: 0, tow: 0, towing: -1, towOff: 0, threat: 0, kerb: false, marks: [], bestMarks: null, delta: null, item: null, rolling: 0, slip: 0, wrong: 0, stuck: 0, gasAt: null, road: 'road', skill: e.skill ?? 1,
        ai: { lane: (this.rand() - 0.5) * 1.1, think: 1 + this.rand() * 2, mood: this.rand() * 9 },
      };
    });
    this.ranking = [...this.cars];
  }
  emit(type, c, x) { this.events.push({ type, car: c ? c.i : -1, x: c?.x, y: c?.y, z: c?.z, ...x }); }

  step() {
    const dt = DT;
    for (const c of this.cars) { c.px = c.x; c.py = c.y; c.pz = c.z; c.pyaw = c.yaw; }
    for (const p of this.shots) { p.ps = p.s; p.pd = p.d; p.py = p.y; }
    if (this.phase === 'countdown') {
      const n = Math.ceil(this.count); this.count -= dt;
      if (Math.ceil(this.count) !== n && n <= 4 && n > 1) this.emit('beep', null, { n: n - 1 });
      for (const c of this.cars) { if (c.in.gas) c.gasAt ??= this.count; else c.gasAt = null; }
      if (this.count <= 0) {
        this.phase = 'race'; this.emit('go');
        for (const c of this.cars) if (c.gasAt !== null && c.gasAt < 0.55) { c.boost = 1.1; this.emit('perfect', c); } // 踩点起步
      }
      return;
    }
    if (this.phase === 'done') return;
    this.t += dt;
    for (const c of this.cars) {
      if (c.bot || c.auto || c.done !== null) drive(this, c, dt);
      this.stepCar(c, dt);
    }
    this.draft(dt); this.collide(); this.stepShots(dt);
    for (const b of this.boxes) if (b.off > 0) b.off -= dt;
    for (let i = this.oils.length; i--;) if ((this.oils[i].life -= dt) <= 0) this.oils.splice(i, 1);
    if ((this.rankTimer -= dt) <= 0) {
      this.rankTimer = 0.1;
      this.ranking.sort(byOrder);
      this.ranking.forEach((c, i) => { c.rank = i + 1; });
      const humans = this.cars.filter((c) => !c.bot && !c.auto);
      if (this.firstDone !== null && (this.t > this.firstDone + 30 || this.cars.every((c) => c.done !== null) || (humans.length && humans.every((c) => c.done !== null && this.t > c.done + 2.5)))) { this.phase = 'done'; this.emit('end'); }
      if (this.t > 420) { this.phase = 'done'; this.emit('end'); }
    }
  }
  get timeLeft() { return this.firstDone === null ? null : Math.max(0, this.firstDone + 30 - this.t); }

  ground(s, d, y) {
    for (const r of this.track.ramps) { const a = gap(s, r.s, this.track.length); if (a >= 0 && a <= r.len && Math.abs(d - r.d) < r.hw) return y + (r.h * a) / r.len; }
    return y;
  }

  stepCar(c, dt) {
    const T = this.track, L = T.length, inp = c.in, p = T.at(c.s, (c.p ??= {}));
    for (const k of ['boost', 'inv', 'squash', 'zap', 'shield']) if (c[k] > 0) c[k] -= dt;
    if (c.rolling > 0 && (c.rolling -= dt) <= 0) { c.item = this.pick(c); this.emit('item', c, { item: c.item }); }
    let fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), vf = c.vx * fx + c.vz * fz, vl = c.vx * -fz + c.vz * fx;
    const spinning = c.spin > 0, off = Math.abs(c.d) > T.half + 0.4 && !T.inCrossing(c.s, T.half), steer = spinning ? 0 : inp.steer, cross = T.inCrossing(c.s, T.half + SHOULDER + 3);
    c.steer += (steer - c.steer) * Math.min(1, dt * 26); // 约 40 毫秒跟上手的动作
    c.road = off ? 'off' : 'road';
    if (!c.air) for (const q of T.patches) { const a = gap(c.s, q.s, L); if (a > 0 && a < q.len && Math.abs(c.d - q.d) < q.hw) c.road = q.kind; }

    // 纵向：落后的车略快一点，比赛更胶着
    const lead = this.ranking[0].total - c.total;
    let top = TOP * c.skill * (1 + clamp(lead / 260, 0, 0.06) + c.tow * 0.05);
    if (off || c.road === 'sand') top *= c.boost > 0 ? 0.8 : 0.52;
    if (c.boost > 0) top *= 1.36;
    if (c.zap > 0) top *= 0.55;
    if (c.squash > 0) top *= 0.45;
    if (c.done !== null) top *= 0.7;
    const drifting = c.drift !== 0;
    if (spinning) { c.spin -= dt; vf *= Math.exp(-1.7 * dt); }
    else if (!c.air) {
      const push = inp.gas || c.boost > 0;
      if (inp.brake && !drifting) { if (vf > 0.5) vf = Math.max(0, vf - 40 * dt); else if (!push) vf = Math.max(-9, vf - 14 * dt); }
      else if (push) vf += (c.boost > 0 ? 62 : ACC) * Math.max(0, 1 - vf / top) * dt;
      else vf -= Math.sign(vf) * Math.min(Math.abs(vf), 7 * dt);
      if (vf > top) vf += (top - vf) * 2.4 * dt;
    }

    // 漂移：油门不松，转弯时点住刹车；松开刹车时按积攒的时间喷射
    if (!drifting && !spinning && !c.air && inp.gas && inp.brake && Math.abs(c.steer) > 0.25 && vf > 15) { c.drift = Math.sign(c.steer); c.charge = 0; }
    if (drifting) {
      const n = DRIFT.findLastIndex((q) => c.charge >= q[0]) + 1; if (n > c.tier) { c.tier = n; this.emit('charge', c, { tier: n }); }
      if (!inp.brake || !inp.gas || vf < 11 || spinning || c.air) {
        if (n && !spinning && vf > 11) { c.boost = Math.max(c.boost, DRIFT[n - 1][1]); this.emit('driftboost', c, { tier: n }); }
        c.drift = 0; c.charge = 0; c.tier = 0;
      }
    }

    // 转向：小角度时自动贴合道路方向，手机操控更稳
    const v = Math.abs(vf), roadYaw = Math.atan2(p.tx, p.tz), rel = angle(roadYaw - c.yaw);
    let rate = c.steer * Math.min(1, v / 7) * (TURN[0] - TURN[1] * Math.min(1, v / TOP)) * Math.sign(vf || 1);
    // 重心转移：收油或带刹车入弯，车头更肯转；喷射中推头。想转得更急就漂移，往回打方向可以放宽弧线
    if (c.drift) { rate = rate * 1.05 + c.drift * 0.6; if (!c.air) c.charge += Math.max(0, rate * c.drift) * dt; }
    else if (!c.air && vf > 12) rate *= inp.brake ? 1.2 : c.boost > 0 ? 0.92 : inp.gas ? 1 : 1.1;
    if (c.air) rate *= 0.35;
    c.yaw -= rate * dt;
    if (!c.air && !spinning && !c.drift && Math.abs(rel) < 0.9 && vf > 4) c.yaw += rel * (1 - Math.abs(c.steer)) * 1.1 * dt;

    // 横向抓地：滑掉的速度大部分转回前进方向，过弯不会突然变慢
    fx = Math.sin(c.yaw); fz = Math.cos(c.yaw);
    if (!c.air) {
      const nx = c.vx * fx + c.vz * fz, wx = Math.sin(c.pyaw), wz = Math.cos(c.pyaw), dv = vf - (c.vx * wx + c.vz * wz);
      const f2 = nx + dv, l2 = c.vx * -fz + c.vz * fx;
      const grip = spinning ? 1.6 : c.road === 'ice' ? 1.1 : c.drift ? 2.3 : c.road === 'water' ? 3 : off ? 6 : 10;
      vl = l2 * Math.exp(-grip * dt);
      vf = f2 + (f2 > 0 ? Math.max(0, Math.hypot(f2, l2) - Math.hypot(f2, vl)) * 0.75 : 0);
      c.vx = fx * vf - fz * vl; c.vz = fz * vf + fx * vl;
    }
    c.vf = vf; c.slip = vl;
    c.x += c.vx * dt; c.z += c.vz * dt;

    // 位置、护栏
    const o = T.locate(c.x, c.z, c.s, (c.o ??= {})), adv = gap(o.s, c.s, L), prevS = c.s;
    c.total += adv; c.s = o.s; c.d = o.d; T.at(c.s, p);
    const lim = T.half + SHOULDER - 1.1, edge = Math.abs(c.d) - T.half; c.kerb = !c.air && edge > -0.9 && edge < 0.9 && !cross;
    if (Math.abs(c.d) > lim) {
      const side = Math.sign(c.d), nx = p.nx * side, nz = p.nz * side, over = Math.abs(c.d) - lim;
      c.x -= nx * over; c.z -= nz * over; c.d = lim * side;
      const vo = c.vx * nx + c.vz * nz;
      if (vo > 0 && cross) { c.vx -= nx * vo; c.vz -= nz * vo; if (Math.abs(rel) < 1.6) c.yaw += angle(Math.atan2(p.tx, p.tz) - c.yaw) * 0.08; } // 路口没有护栏，只把车轻轻带回自己的路
      else if (vo > 0) {
        c.vx -= nx * vo * 1.35; c.vz -= nz * vo * 1.35;
        const keep = 1 - Math.min(0.3, vo * 0.018); c.vx *= keep; c.vz *= keep;
        if (vo > 3) this.emit('wall', c, { power: vo });
        if (Math.abs(rel) < 1.6) c.yaw += angle(Math.atan2(p.tx, p.tz) - c.yaw) * 0.12;
      }
    }

    // 高度：坡道末端起飞，落地给一点奖励
    const g = this.ground(c.s, c.d, p.y);
    if (c.air) {
      c.vy -= GRAV * dt; c.y += c.vy * dt;
      if (c.y <= g) { c.y = g; c.air = false; this.emit('land', c, { power: -c.vy }); c.vy = 0; if (c.trick && !spinning) c.boost = Math.max(c.boost, 0.45); c.trick = false; }
    } else {
      let jumped = false;
      if (adv > 0) for (const r of T.ramps) { const a = gap(prevS, r.s, L), b = gap(c.s, r.s, L); if (a <= r.len && b > r.len && a > 0 && Math.abs(c.d - r.d) < r.hw && vf > 12) { c.air = jumped = c.trick = true; c.y = p.y + r.h; c.vy = Math.min(9, vf * 0.2); this.emit('jump', c); } }
      if (!jumped) c.y += (g - c.y) * Math.min(1, dt * 40);
    }

    // 分段计时：每圈 24 段，和自己的最快圈实时比较
    const seg = Math.floor(((c.total / L) - c.lap) * 24); if (seg > 0 && seg < 24 && c.marks[seg] === undefined && c.lap >= 0) { c.marks[seg] = this.t - c.lapStart; if (c.bestMarks?.[seg] !== undefined) c.delta = c.marks[seg] - c.bestMarks[seg]; }

    // 圈数
    const lap = Math.floor(c.total / L);
    if (lap > c.lap) {
      const over = (c.total - lap * L) / Math.max(1, c.vf), now = this.t - Math.max(0, Math.min(over, dt)), time = now - c.lapStart;
      c.lap = lap; c.lapStart = now;
      if (c.done === null) {
        c.delta = c.best === null ? null : time - c.best; const top1 = c.best === null || time < c.best; if (top1) { c.best = time; c.bestMarks = c.marks; } c.last = time; c.marks = [];
        if (lap >= this.laps) { c.done = now; this.firstDone ??= now; c.item = null; this.rankTimer = 0; this.emit('finish', c); } else this.emit('lap', c, { lap: lap + 1, time, best: top1 && lap > 1 });
      }
    }

    // 逆行提示与自动脱困
    const facing = Math.cos(angle(Math.atan2(p.tx, p.tz) - c.yaw));
    c.wrong = !spinning && facing < -0.3 && vf > 2 ? c.wrong + dt : 0;
    c.stuck = !spinning && inp.gas && Math.abs(vf) < 3 ? c.stuck + dt : 0;
    if (c.wrong > 2.2 || c.stuck > 1.6) this.respawn(c);
    if (!c.air) this.touch(c);
  }
  respawn(c) {
    const p = this.track.at(c.s);
    c.x = c.px = p.x; c.z = c.pz = p.z; c.y = c.py = p.y; c.d = 0; c.yaw = c.pyaw = Math.atan2(p.tx, p.tz);
    c.vx = p.tx * 8; c.vz = p.tz * 8; c.wrong = c.stuck = 0; c.inv = 1.5; this.emit('respawn', c);
  }

  // 压到地面上的东西：加速带、道具箱、油渍、障碍
  touch(c) {
    const T = this.track, L = T.length;
    for (const q of T.pads) if (Math.abs(gap(c.s, q.s, L)) < q.len / 2 + 0.8 && Math.abs(c.d - q.d) < q.hw + 0.7) { if (c.boost < 0.8) this.emit('pad', c); c.boost = Math.max(c.boost, 1); }
    if (c.done === null) for (const b of this.boxes) if (b.off <= 0 && Math.abs(gap(c.s, b.s, L)) < 1.9 && Math.abs(c.d - b.d) < 1.9) {
      b.off = 3; const p = T.at(b.s);
      this.emit('box', c, { x: p.x + p.nx * b.d, y: p.y + 1.2, z: p.z + p.nz * b.d });
      if (!c.item && c.rolling <= 0) c.rolling = 0.9;
    }
    for (let i = this.oils.length; i--;) { const o = this.oils[i]; if (o.arm > this.t && o.owner === c.i) continue; if ((c.x - o.x) ** 2 + (c.z - o.z) ** 2 < 5.3 && Math.abs(c.y - o.y) < 2 && c.inv <= 0) { this.oils.splice(i, 1); this.hit(c, 'oil', o.owner); } }
    const o = (this.tmp ??= {});
    for (const h of T.hazards) {
      const a = gap(c.s, h.s, L); if (Math.abs(a) > 6 || c.inv > 0 || c.spin > 0) continue;
      hazardAt(h, this.t, o);
      const b = c.d - o.d;
      if (h.type === 'roller') { if (a * a + b * b < (h.r + 1) ** 2) this.hit(c, 'roller'); }
      else if (h.type === 'gate') { if (Math.abs(a) < 1.7 && Math.abs(b) < h.hw * T.half + 0.7) this.hit(c, 'gate'); }
      else if (o.y < 1.3 && Math.abs(a) < h.r + 0.6 && Math.abs(b) < h.r + 0.5) this.hit(c, 'stomper');
    }
  }
  hit(c, kind, by = -1) {
    if (c.inv > 0 || c.done !== null) return false;
    if (c.shield > 0) { c.shield = 0; c.inv = 1; this.emit('block', c, { kind, by }); return false; }
    c.boost = 0; c.drift = 0; c.charge = 0; c.tier = 0; c.tow = 0;
    if (kind === 'emp') { c.zap = 2.2; c.inv = 0.5; }
    else if (kind === 'stomper') { c.squash = 1.6; c.inv = 2.6; c.vx *= 0.25; c.vz *= 0.25; }
    else {
      c.spin = kind === 'bomb' || kind === 'rocket' ? 1.15 : 0.9; c.spinLen = c.spin; c.spinDir = this.rand() < 0.5 ? -1 : 1; c.inv = c.spin + 1.4;
      const k = kind === 'gate' ? 0.15 : kind === 'crash' ? 0.6 : kind === 'oil' ? 0.7 : 0.45; c.vx *= k; c.vz *= k;
      if (kind === 'bomb' || kind === 'rocket') { c.air = true; c.vy = 6.5; }
    }
    this.emit('hit', c, { kind, by });
    return true;
  }

  // 尾流：高速跟在同向前车正后方会越来越快，跟满后送一次弹弓加速；拉出来超车时余势还在
  draft(dt) {
    const L = this.track.length;
    for (const c of this.cars) {
      let who = -1, near = TOW; if (c.towOff > 0) c.towOff -= dt;
      if (c.vf > 22 && !c.air && c.spin <= 0 && c.towOff <= 0) for (const o of this.cars) {
        if (o === c || o.vf < 20 || o.spin > 0 || Math.abs(o.y - c.y) > 2) continue;
        const a = gap(o.s, c.s, L); if (a > 4 && a < near && Math.abs(o.d - c.d) < 1.9) { near = a; who = o.i; }
      }
      c.towing = who; c.tow = clamp(c.tow + (who >= 0 ? dt / 1.7 : -dt / 0.8), 0, 1);
      if (c.tow >= 1) { c.tow = 0; c.towOff = 2.5; c.boost = Math.max(c.boost, 0.9); this.emit('sling', c, { by: who }); }
    }
  }

  // 车身用前后两个圆近似（约 2.1 × 4.5 米），顶到车尾、蹭到侧面都对得上画面；偏离重心的碰撞会带动车头
  collide() {
    const cs = this.cars, R = 1.05, H = 1.2;
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
      const a = cs[i], b = cs[j], dx = b.x - a.x, dz = b.z - a.z;
      if (dx * dx + dz * dz > 20.5 || Math.abs(a.y - b.y) > 1.6) continue;
      const ax = Math.sin(a.yaw) * H, az = Math.cos(a.yaw) * H, bx = Math.sin(b.yaw) * H, bz = Math.cos(b.yaw) * H; let q = 4 * R * R, u = 0, w = 0, nx = 0, nz = 0;
      for (const e of [-1, 1]) for (const f of [-1, 1]) { const x = dx + bx * f - ax * e, z = dz + bz * f - az * e, d = x * x + z * z; if (d < q && d > 1e-6) { q = d; u = e; w = f; nx = x; nz = z; } }
      if (!u) continue;
      const m = Math.sqrt(q), push = (2 * R - m) / 2; nx /= m; nz /= m;
      a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
      const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
      if (rel > 0) {
        const f = Math.min(rel * 0.75, 13), wild = rel > 24; a.vx -= nx * f; a.vz -= nz * f; b.vx += nx * f; b.vz += nz * f;
        const twist = Math.min(f, 6) * 0.011; if (a.spin <= 0 && !a.air) a.yaw -= clamp((az * u * nx - ax * u * nz), -1, 1) * twist; if (b.spin <= 0 && !b.air) b.yaw += clamp((bz * w * nx - bx * w * nz), -1, 1) * twist;
        if (rel > 4) this.emit('bump', a, { other: b.i, power: rel, x: a.x + ax * u + nx * R, z: a.z + az * u + nz * R });
        if (wild) { this.hit(a, 'crash'); this.hit(b, 'crash'); } // 路口横向猛撞：两车都打转
      }
    }
  }

  // ---- 道具 ----
  pick(c) { // 越靠后越容易拿到追赶道具
    const back = this.cars.length < 2 ? 0.5 : (c.rank - 1) / (this.cars.length - 1);
    const w = { boost: 3 + back * 2, bomb: c.rank > 1 ? 2.5 : 0.6, oil: 3 - back * 2.6, shield: 2.6 - back * 1.6, rocket: c.rank > 1 ? 1 + back * 2 : 0, emp: back > 0.45 ? back * 1.6 : 0 };
    let r = this.rand() * Object.values(w).reduce((x, y) => x + y, 0);
    for (const k of ITEMS) if ((r -= w[k]) < 0) return k;
    return 'boost';
  }
  use(c) {
    if (!c.item || c.spin > 0 || this.phase !== 'race' || c.done !== null) return false;
    const k = c.item, L = this.track.length; c.item = null;
    // 瞄准路上离得最近的前车，被套圈的也算：赛道短，随时都有目标
    let ahead = null, dist = 1e9; for (const o of this.cars) { if (o === c || o.done !== null) continue; const a = gap(o.s, c.s, L); if (a > 3 && a < dist) { dist = a; ahead = o; } }
    if (k === 'boost') c.boost = Math.max(c.boost, 2.1);
    else if (k === 'shield') c.shield = 8;
    else if (k === 'oil') this.dropOil(c);
    else if (k === 'emp') { for (const o of this.cars) if (o !== c && o.done === null && o.total > c.total) this.hit(o, 'emp', c.i); }
    else {
      const p = { id: this.nextShot++, kind: k, owner: c.i, s: c.s, d: c.d, y: 1, ps: c.s, pd: c.d, py: 1, t: 0 };
      if (k === 'bomb') { // 抛到前车将要到达的位置；前面没人就往前扔一段
        const T = 0.95, near = ahead && dist < 75;
        p.life = T; p.vs = near ? dist / T + ahead.vf : Math.max(0, c.vf) + 30; p.vd = near ? (ahead.d - c.d) / T : 0;
      } else { p.life = 6; p.vs = Math.max(60, c.vf + 18); p.target = ahead ? ahead.i : -1; }
      this.shots.push(p);
    }
    this.emit('use', c, { item: k });
    return true;
  }
  dropOil(c) { const T = this.track, s = wrap(c.s - 3.6, T.length), p = T.at(s); this.oils.push({ id: this.nextShot++, s, d: c.d, x: p.x + p.nx * c.d, y: p.y, z: p.z + p.nz * c.d, life: 45, owner: c.i, arm: this.t + 1 }); }
  stepShots(dt) {
    const T = this.track, L = T.length;
    for (let i = this.shots.length; i--;) {
      const p = this.shots[i]; p.t += dt; p.life -= dt; p.s = wrap(p.s + p.vs * dt, L);
      let boom = p.life <= 0; if (p.kind === 'rocket' && p.target >= 0) { const g = this.cars[p.target], a = gap(g.s, p.s, L); if (a > 0 && a < 90) g.threat = this.t + 0.15; } // 被锁定的车会收到警告
      if (p.kind === 'bomb') { p.d = clamp(p.d + p.vd * dt, -T.half - 3, T.half + 3); const u = p.t / 0.95; p.y = 1 + 7 * 4 * u * (1 - u) * 0.9 - u * 0.6; }
      else {
        const g = this.cars[p.target], a = g ? gap(g.s, p.s, L) : 99;
        p.d += clamp((a > -2 && a < 60 ? g.d : clamp(p.d, -T.half * 0.6, T.half * 0.6)) - p.d, -16 * dt, 16 * dt);
        const w = T.at(p.s), wx = w.x + w.nx * p.d, wz = w.z + w.nz * p.d; for (const c of this.cars) if (c.i !== p.owner && c.done === null && (c.x - wx) ** 2 + (c.z - wz) ** 2 < 5.5 && Math.abs(c.y - w.y) < 3) boom = true;
        for (let j = this.oils.length; j--;) { const o = this.oils[j]; if ((o.x - wx) ** 2 + (o.z - wz) ** 2 < 6 && Math.abs(o.y - w.y) < 2) { this.oils.splice(j, 1); boom = true; } } // 身后的油渍能拦下导弹
      }
      if (!boom) continue;
      this.shots.splice(i, 1);
      const q = T.at(p.s), x = q.x + q.nx * p.d, z = q.z + q.nz * p.d, R = p.kind === 'bomb' ? 7.5 : 4;
      this.emit('boom', null, { x, y: q.y + 0.5, z, kind: p.kind, by: p.owner });
      for (const c of this.cars) if ((c.x - x) ** 2 + (c.z - z) ** 2 < R * R && Math.abs(c.y - q.y) < 5 && !(c.i === p.owner && p.kind === 'rocket')) this.hit(c, p.kind, p.owner);
    }
  }

  retire(c) { c.retired = true; c.bot = true; c.skill = 0.8; c.item = null; c.rolling = 0; } // 玩家中途退出：车交给电脑开完这一轮，但不再计名次
  results() { // 每位车手本轮的名次与积分
    const list = [...this.cars].sort(byOrder);
    const fast = list.filter((c) => c.best !== null && !c.retired).sort((a, b) => a.best - b.best)[0];
    return list.map((c, i) => ({ id: c.id, rank: i + 1, time: c.done, best: c.best, fastest: c === fast, retired: !!c.retired, points: c.retired ? 0 : POINTS[i] + (c === fast ? 1 : 0) }));
  }
}
