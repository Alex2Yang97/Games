// 比赛规则：车、车流、警车、路障、氮气、碰撞、名次。完全确定性，和画面无关。
import { gap, wrap } from './track.js';
import { drive, newState, SPECS, TOP, turnTo } from './car.js';
import { racer, cop } from './ai.js';
import { racingLine, lineSpeed } from './line.js';
export { gap } from './track.js';
export const DT = 1 / 120, MAX_COPS = 4;
export const POINTS = [15, 12, 10, 8, 6, 4, 3, 2];
export const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), P = {}, Q = {};
export const REV = [0.66, 0.86]; // 完美起步的转速区间
const GRAV = 15, MASS = { sedan: 1.05, suv: 1.3, van: 1.4, truck: 2.6 };

export class Race {
  // entrants: [{id,name,color,spec,bot,skill}]；police: 0 关 / 1 普通 / 2 疯狂
  constructor(track, entrants, { laps = 2, seed = 1, police = 1, traffic = true, assist = true, mode = 'race' } = {}) {
    if (mode === 'time') { police = 0; traffic = assist = false; } this.mode = mode; // time：计时赛，互不碰撞，按最快单圈排名
    this.track = track; this.laps = laps; this.rand = rng(seed); this.marks = Math.max(24, Math.round(track.length / 25)); this.t = 0; this.phase = 'countdown'; this.count = 3.6; this.police = police; this.assist = assist;
    this.events = []; this.props = []; this.ranking = []; this.rankTimer = 0; this.firstDone = null; this.heat = 0; this.blockAt = 38; this.copAt = police > 1 ? 9 : 16;
    track.line ??= racingLine(track); track.limit ??= lineSpeed(track);
    this.mu = track.def.place === 'city' ? 0.95 : track.def.place === 'alpine' ? 0.97 : 1;
    this.cars = []; entrants.forEach((e, i) => this.add(e, i));
    this.racers = this.cars.slice();
    this.traffic = []; const L = track.length, n = traffic ? track.def.traffic || 0 : 0;
    for (let i = 0; i < n; i++) { const [d, dir] = track.lanes[i % track.lanes.length]; this.traffic.push(this.newTraffic({ i, s: wrap(170 + (i + this.rand() * 0.6) * ((L - 240) / n), L), d, dir })); }
    this.rank();
  }
  emit(e) { this.events.push(e); }
  add(e, i) {
    const T = this.track, row = Math.floor(i / 2), s = wrap(-12 - row * 9 - (i % 2) * 4, T.length), d = i % 2 ? 2.6 : -2.6, spec = SPECS[e.spec] || SPECS[0];
    const c = Object.assign(newState(spec), { i: this.cars.length, id: e.id, name: e.name, color: e.color, specId: e.spec || 0, bot: !!e.bot, cop: !!e.cop, skill: e.skill || 0.95, lane: (i % 3) - 1, think: this.rand() * 4, nosOn: 0, auto: false, out: false,
      lap: -1, prog: -12 - row * 9 - (i % 2) * 4, best: 0, done: null, rank: i + 1, nitro: 0.35, drift: 0, driftT: 0, combo: 0, top: 0, driftSum: 0, downs: 0, busts: 0, arrest: 0, safe: 0, stuck: 0, wrong: 0, scrape: 0, slip: 0, kick: 0, spin: 0, rough: 0, err: 0, dmg: [0, 0, 0, 0], laps: [], bestLap: null, lapAt: 0, log: new Float64Array(this.marks * (this.laps + 1)).fill(-1), bestLog: null, logN: 0, rec: [], bestRec: null, recN: 0, hp: 1, seenT: {}, mode: 'race', target: null });
    this.put(c, s, d); this.cars.push(c); return c;
  }
  put(c, s, d, v = 0) { const T = this.track; T.at(s, P); c.s = wrap(s, T.length); c.d = d; c.x = c.px = P.x + P.nx * d; c.z = c.pz = P.z + P.nz * d; c.y = c.py = P.y - d * P.bank; c.yaw = c.pyaw = Math.atan2(P.tx, P.tz); c.vx = P.tx * v; c.vz = P.tz * v; c.vy = c.w = c.wheel = c.slideDir = 0; c.vf = v; c.air = 0; c.aimD = d; c.jump = true; }
  ground(s, d) { const o = this.track.at(s, P); return o.y - d * o.bank; }
  newTraffic(o) { const r = this.rand, kind = r() < 0.16 ? 'truck' : r() < 0.3 ? 'van' : r() < 0.45 ? 'suv' : 'sedan'; return Object.assign(o, { kind, long: kind === 'truck', hl: { truck: 3.9, van: 2.5, suv: 2.3, sedan: 2.25 }[kind], v0: (o.dir > 0 ? 17 : 19) + r() * 6 - (kind === 'truck' ? 4 : 0), v: 18, paint: Math.floor(r() * 8), on: true, loose: 0, x: 0, y: 0, z: 0, yaw: 0, px: 0, py: 0, pz: 0, pyaw: 0, vx: 0, vz: 0, w: 0, lane: o.d, braking: 0, fresh: true }); }

  step(dt) {
    for (const c of this.cars) { c.px = c.x; c.py = c.y; c.pz = c.z; c.pyaw = c.yaw; c.jump = false; }
    for (const o of this.traffic) { o.px = o.x; o.py = o.y; o.pz = o.z; o.pyaw = o.yaw; }
    for (const o of this.props) { o.px = o.x; o.py = o.y; o.pz = o.z; o.pyaw = o.yaw; }
    if (this.phase === 'countdown') { this.count -= dt; const n = Math.ceil(this.count); if (n !== this.lastN && n > 0 && n <= 3) this.emit({ type: 'count', n }); this.lastN = n; if (this.count <= 0) { this.phase = 'race'; this.emit({ type: 'go' }); for (const c of this.racers) this.launch(c); } else { for (const c of this.cars) this.rev(c, dt); this.moveTraffic(dt); return; } }
    this.t += dt; if (this.police) this.runPolice(dt);
    for (const c of this.cars) {
      if (c.out) continue;
      if (c.arrest > 0) c.arrest = Math.max(0, c.arrest - dt * 0.16); // 甩开警车后逮捕条慢慢回落
      if (c.cop) { if (c.mode !== 'wreck') cop(this, c, dt); else { c.in.gas = c.in.nos = false; c.in.brake = false; c.in.hand = true; } }
      else if (c.bot || c.auto || c.done !== null) { racer(this, c, dt); if (c.done !== null) { c.in.nos = false; if (c.vf > 34) c.in.gas = false; } }
      this.move(c, dt);
    }
    this.moveTraffic(dt); this.moveProps(dt); this.collide();
    if ((this.rankTimer -= dt) <= 0) { this.rankTimer = 0.1; this.rank(); }
    if (this.firstDone !== null && this.phase === 'race') { const open = this.racers.filter((c) => !c.bot && c.done === null), all = this.mode === 'time' && open.length; if (!open.length && this.t - this.lastDone > 3 || this.timeLeft <= (all ? -60 : 0)) { this.phase = 'over'; this.emit({ type: 'over' }); } }
  }
  // 起步：倒计时里踩油门转速会爬升，亮绿灯那一刻落在绿区就是完美起步；一直踩到底会打滑
  rev(c, dt) { if (c.bot || c.auto) { c.rpm += ((c.think > 1.4 ? 0.8 : 0.95) - c.rpm) * dt * 2; return; } c.rpm = c.in.gas || c.in.nos ? Math.min(1, c.rpm + dt * 0.62) : Math.max(0.2, c.rpm - dt * 0.9); if (c.rpm >= 1) c.rpm = 0.95; }
  launch(c) { const good = c.bot || c.auto ? c.think > 1.4 : c.rpm >= REV[0] && c.rpm <= REV[1]; if (good) { c.kick = 1.1; c.nitro = Math.min(1, c.nitro + 0.1); } else if (c.rpm > REV[1]) c.spin = 0.9; if (!c.bot) this.emit({ type: 'launch', car: c.i, good, late: c.rpm < REV[0] }); }
  get timeLeft() { return this.firstDone === null ? null : 40 - (this.t - this.firstDone); }

  move(c, dt) {
    const T = this.track, L = T.length; c.hold = Math.max(0, c.hold - dt); c.safe = Math.max(0, c.safe - dt); c.flat = Math.max(0, c.flat - dt); c.scrape = Math.max(0, c.scrape - dt);
    let power = 1; if (c.cop) power = 1.12; else if (this.assist && c.done === null && this.lead) power = 1 + clamp((this.lead - c.prog - 40) / 2200, 0, 0.12); if (c.slip > 0) power += 0.14 * c.slip;
    c.kick = Math.max(0, c.kick - dt); c.spin = Math.max(0, c.spin - dt); const off = !c.air && !c.cop && Math.abs(c.d) > T.half + 0.15; c.rough += ((off ? 1 : 0) - c.rough) * Math.min(1, dt * 12); // 压上路肩：抓地变差、车身发抖
    if (c.down > 0) { this.tumble(c, dt); if (c.down <= 0) return; } else drive(c, dt, { mu: this.mu * (off ? 0.86 : 1), power });
    c.x += c.vx * dt; c.z += c.vz * dt;
    const s0 = c.s; T.locate(c.x, c.z, c.s, Q); let ds = gap(Q.s, s0, L); if (Math.abs(ds) > 12) ds = 0; c.s = Q.s; c.d = Q.d; c.prog += ds;
    // 护栏
    const lim = T.edge - c.spec.r + 0.05;
    if (Math.abs(c.d) > lim) { T.at(c.s, P); const sg = Math.sign(c.d), nx = P.nx * sg, nz = P.nz * sg, over = Math.abs(c.d) - lim, vn = c.vx * nx + c.vz * nz; c.x -= nx * over; c.z -= nz * over; c.d = lim * sg;
      if (vn > 0) { const j = vn * 1.22; c.vx -= nx * j; c.vz -= nz * j; const vt = c.vx * P.tx + c.vz * P.tz, along = Math.atan2(P.tx, P.tz) + (vt < 0 ? Math.PI : 0), off = turnTo(along - c.yaw); // 车身顺着护栏摆正
        if (Math.abs(off) < 1.3) { c.yaw += off * Math.min(1, dt * (5 + vn * 0.9)); c.w *= 0.9; } const f = 1 - Math.min(0.32, vn * 0.011) - dt * 0.35; c.vx *= f; c.vz *= f; c.scrape = 0.09; if (vn > 2) c.slideDir = 0; if (vn > 3.5) { this.emit({ type: 'wall', car: c.i, power: vn, side: sg }); this.dent(c, nx, nz, vn); if (vn > (c.spec.fall || 99) * 0.95) this.spill(c, sg); if (c.cop && vn > 16) this.hurt(c, vn * 0.011, null); } } }
    // 高度：腾空后按重力下落
    const g = this.ground(c.s, c.d), slopeV = (g - c.groundY) / dt; c.groundY ??= g;
    if (c.air > 0 || c.y > g + 0.02) { c.vy -= GRAV * dt; c.y += c.vy * dt; if (c.y <= g) { const hit = Number.isFinite(slopeV) ? slopeV - c.vy : 0; if (hit > 3.5) this.emit({ type: 'land', car: c.i, power: hit }); c.y = g; c.air = 0; c.vy = Math.max(-20, Math.min(20, slopeV || 0)); } else c.air += dt; }
    else { const next = c.y + (c.vy - GRAV * dt) * dt; if (Number.isFinite(slopeV) && next > g + 0.012 && Math.abs(slopeV) < 40) { c.vy -= GRAV * dt; c.y = next; c.air = dt; } else { c.y = g; c.vy = clamp(slopeV || 0, -20, 20); } }
    c.groundY = g;
    if (c.cop) { this.copState(c, dt); return; }

    // 圈数。真人的行车轨迹每 0.1 秒记一次，用来放幽灵车
    if (!c.bot && c.done === null && c.lap >= 0 && this.t - c.lapAt >= c.rec.length / 40) c.rec.push(c.x, c.y, c.z, c.yaw);
    if (c.done === null && c.prog > 0) { const n = Math.floor((c.prog / L) * this.marks); if (n >= c.logN && n < c.log.length) { while (c.logN <= n) c.log[c.logN++] = this.t; } }
    const lap = Math.floor(c.prog / L); if (lap > c.lap && c.done === null) {
      let time = null, best = false; if (lap > 0 && c.lap >= 0) { const at = this.t - Math.min(dt, (c.prog - lap * L) / Math.max(1, c.vf)); time = at - c.lapAt; c.lapAt = at; c.laps.push(time); best = c.bestLap === null || time < c.bestLap; if (best) { c.bestLap = time; const a = (lap - 1) * this.marks, t0 = at - time; c.bestLog = c.log.slice(a, a + this.marks).map((v) => v - t0); c.bestRec = c.rec; } c.rec = []; }
      if (c.lap >= 0 || lap > 0) this.emit({ type: 'lap', car: c.i, lap, time, best }); c.lap = lap; if (lap >= this.laps) this.finish(c); }
    T.at(c.s, P); const along = c.vx * P.tx + c.vz * P.tz, kmh = c.vf; c.wrong = along < -4 ? c.wrong + dt : 0; if (kmh > c.top) c.top = kmh;
    c.stuck = c.done === null && c.hold <= 0 && c.down <= 0 && this.t > 5 && (Math.abs(along) < 2.2 && (c.in.gas || c.bot || c.auto) || c.wrong > 0) ? c.stuck + dt : 0; if (c.stuck > 2.4) this.respawn(c);
    // 氮气来源：漂移、尾流、逆行、擦身而过
    const slid = Math.abs(c.beta) > 0.17 && c.vf > 15 && c.scrape <= 0;
    if (slid) { c.driftT = 0.45; c.drift += (0.6 + Math.abs(c.beta) * 1.8) * c.vf * dt; c.nitro = Math.min(1, c.nitro + dt * c.spec.gain * (0.1 + Math.min(0.5, Math.abs(c.beta)) * 0.34)); }
    else if (c.spec.bike && Math.abs(c.gy) > 11 && c.vf > 17 && c.scrape <= 0 && c.down <= 0) { c.driftT = 0.45; c.drift += Math.min(1.4, Math.abs(c.gy) / 14) * c.vf * 0.75 * dt; c.nitro = Math.min(1, c.nitro + dt * 0.1); } // 摩托压弯
    else if (c.driftT > 0 && (c.driftT -= dt) <= 0) { if (c.drift > 22) { this.emit({ type: 'drift', car: c.i, score: Math.round(c.drift * 10) }); c.driftSum += c.drift; } c.drift = 0; }
    if (c.scrape > 0 && c.drift) { c.drift = 0; c.driftT = 0; }
    let slip = 0; if (c.vf > 24) for (const o of this.cars) if (o !== c && !o.out) { const a = gap(o.s, c.s, L); if (a > 4 && a < 26 && Math.abs(o.d - c.d) < 1.7 && o.vf > 20) slip = Math.max(slip, 1 - (a - 4) / 26); }
    c.slip += (slip - c.slip) * Math.min(1, dt * 3); if (slip > 0.2) c.nitro = Math.min(1, c.nitro + dt * 0.05);
    if (c.vf > 26 && T.lanes.some(([d, dir]) => dir < 0 && Math.abs(c.d - d) < 1.9)) { c.oncoming = (c.oncoming || 0) + dt; c.nitro = Math.min(1, c.nitro + dt * 0.07); } else c.oncoming = 0;
    if (c.vf > 22) for (const o of this.traffic) { if (!o.on || o.loose) continue; const a = gap(o.s, c.s, L), was = o.near?.[c.i]; (o.near ??= {})[c.i] = a; if (was > 0 && a <= 0 && was - a < 8) { const m = Math.abs(o.d - c.d); if (m < 2.1 + c.spec.r && m > 0.4 + c.spec.r) { c.nitro = Math.min(1, c.nitro + 0.11); this.emit({ type: 'near', car: c.i, tight: m < 1.35 + c.spec.r }); } } }
  }
  // 和另一辆车差多少秒：比较两车经过同一个计时点的时刻。正数表示 a 落后于 b
  gapTime(a, b) { const n = Math.min(a.logN, b.logN) - 1; return n < 0 ? null : a.log[n] - b.log[n]; }
  // 本圈比参考圈（默认自己的最快圈）快还是慢；负数是更快
  delta(c, ref = c.bestLog) { if (!ref || c.lap < 0 || c.done !== null) return null; const n = c.logN - 1 - c.lap * this.marks; return n < 1 || n >= ref.length ? null : c.log[c.logN - 1] - c.lapAt - ref[n]; }
  // 车损只影响外观：记在前、后、左、右四个方向上。n 指向碰撞的来向
  dent(c, nx, nz, hit) { if (hit < 4) return; const f = Math.sin(c.yaw) * nx + Math.cos(c.yaw) * nz, r = -Math.cos(c.yaw) * nx + Math.sin(c.yaw) * nz, k = Math.min(0.3, (hit - 3) * 0.018), D = c.dmg; if (Math.abs(f) > 0.45) D[f > 0 ? 0 : 1] = Math.min(1, D[f > 0 ? 0 : 1] + k * Math.abs(f)); if (Math.abs(r) > 0.45) D[r > 0 ? 3 : 2] = Math.min(1, D[r > 0 ? 3 : 2] + k * Math.abs(r)); }
  finish(c) { c.done = this.t; this.lastDone = this.t; if (this.firstDone === null && !c.bot) this.firstDone = this.t; else if (this.firstDone === null) this.firstDone = this.t; c.lap = this.laps; if (c.drift > 22) c.driftSum += c.drift; c.drift = 0; this.rank(); this.emit({ type: 'finish', car: c.i, rank: c.rank }); }
  respawn(c, v = 18) { const T = this.track; let d = 0, best = -1; for (const x of [0, -2.6, 2.6, -5, 5]) { let m = 99; for (const o of [...this.cars, ...this.traffic, ...this.props]) if (o !== c && !o.out && Math.abs(gap(o.s, c.s, T.length)) < 14) m = Math.min(m, Math.abs(o.d - x)); if (m > best + 0.5) { best = m; d = x; } } const g = c.groundY; this.put(c, c.s, d, v); c.groundY = undefined; c.hold = c.down = 0; c.stuck = c.wrong = 0; c.safe = 2; c.arrest = 0; c.drift = 0; this.emit({ type: 'respawn', car: c.i }); }
  // 摩托摔车：人车沿路面滑行，停稳后扶起来继续
  spill(c, side = 1) { if (!c.spec.bike || c.down > 0 || c.safe > 0 || c.cop) return; c.down = 1.9; c.side = side; c.slideDir = 0; c.falls = (c.falls || 0) + 1; c.w = side * (1.5 + this.rand() * 2); c.nitro *= 0.8; c.drift = c.driftT = 0; this.emit({ type: 'spill', car: c.i, power: 14 }); }
  tumble(c, dt) { const v = Math.hypot(c.vx, c.vz), f = Math.max(0, 1 - (dt * 9) / Math.max(v, 0.3)); c.vx *= f; c.vz *= f; c.w *= 1 - dt * 1.5; c.yaw -= c.w * dt; c.vf = c.vx * Math.sin(c.yaw) + c.vz * Math.cos(c.yaw); c.vr = c.beta = c.delta = c.burn = c.slipR = c.slipF = 0; c.gx *= 1 - dt * 5; c.gy *= 1 - dt * 5; c.rpm += (0.2 - c.rpm) * dt * 4; if ((c.down -= dt) <= 0) this.respawn(c, 20); }
  retire(c) { if (c.done !== null) return; c.auto = c.bot = true; c.quit = true; }

  // ---- 警察 ----
  targets() { return this.racers.filter((c) => c.done === null && !c.quit); }
  runPolice(dt) {
    const T = this.track, L = T.length, open = this.targets(); if (!open.length) { for (const c of this.cars) if (c.cop) c.target = null; return; }
    const mad = this.police > 1; this.heat = Math.min(3, this.heat + dt * (mad ? 1 / 32 : 1 / 55)); const cops = this.cars.filter((c) => c.cop && !c.out), want = Math.min(MAX_COPS, Math.floor(this.heat) + (mad ? 2 : 1));
    if ((this.copAt -= dt) <= 0 && cops.length < want) { this.copAt = mad ? 5 : 8; const lead = this.pick(open), s = wrap(lead.s + 170 + this.rand() * 90, L); const side = this.rand() < 0.5 ? -1 : 1, dead = this.cars.find((c) => c.cop && c.out); let c = dead;
      if (!c) { if (this.cars.length < this.racers.length + MAX_COPS) c = this.add({ id: 'cop' + this.cars.length, name: '警车', color: -1, cop: true, bot: true, skill: 1.02 }, 0); } if (c) { c.out = false; c.hp = 1; c.mode = 'park'; c.life = 0; c.flat = 0; c.groundY = undefined; this.put(c, s, side * (T.half - 0.2)); c.yaw = c.pyaw = c.yaw + side * 0.35; c.target = lead; this.emit({ type: 'cop', car: c.i }); } }
    if (this.heat > (mad ? 0.7 : 1) && (this.blockAt -= dt) <= 0) { this.blockAt = mad ? 24 : 36; this.roadblock(wrap(this.leader().s + 420 + this.rand() * 80, L)); }
  }
  leader() { return this.targets().reduce((a, b) => (b.prog > a.prog ? b : a)); }
  pick(open) { const w = open.map((c) => (c.bot ? 0.35 : 1) + (c.rank <= 2 ? 1.1 : 0) - this.cars.filter((k) => k.cop && !k.out && k.target === c).length * 0.8); let r = this.rand() * w.reduce((a, b) => a + Math.max(0.05, b), 0); for (let i = 0; i < open.length; i++) if ((r -= Math.max(0.05, w[i])) <= 0) return open[i]; return open[0]; }
  roadblock(s) {
    const T = this.track, k = T.k[T.idx(s)]; if (Math.abs(k) > 0.006 || T.bridge[T.idx(s)]) { this.blockAt = 4; return; } this.props = this.props.filter((p) => !p.old);
    for (const p of this.props) p.old = true; const hole = (this.rand() < 0.5 ? -1 : 1) * (T.half - 2.6), spikes = this.heat > 1.8;
    const add = (kind, d, ds, yaw, r, hl) => { const o = { kind, s: wrap(s + ds, T.length), d, r, hl, hit: 0, x: 0, y: 0, z: 0, yaw: 0, vx: 0, vy: 0, vz: 0, w: 0, id: ++this.pid || (this.pid = 1) }; T.at(o.s, P); o.x = o.px = P.x + P.nx * d; o.z = o.pz = P.z + P.nz * d; o.y = o.py = P.y - d * P.bank; o.yaw = o.pyaw = Math.atan2(P.tx, P.tz) + yaw; o.pid = this.pid; this.props.push(o); };
    for (let d = -T.half + 1.5, n = 0; d < T.half; d += 3.9, n++) { if (Math.abs(d - hole) < 3.4) continue; add('police', d, (n % 2) * 1.2, Math.PI / 2 + (n % 2 ? 0.25 : -0.2), 1.9, 2.1); }
    for (let d = -T.half + 0.6; d < T.half; d += 2.1) if (Math.abs(d - hole) > 2.9) add('barrier', d, -9, 0, 0.9, 0.2);
    if (spikes) { const o = { kind: 'spikes', s: wrap(s - 1.5, T.length), d: hole + (hole > 0 ? 1.3 : -1.3), r: 1.9, hl: 0.4, hit: 0, flatten: true }; T.at(o.s, P); o.x = o.px = P.x + P.nx * o.d; o.z = o.pz = P.z + P.nz * o.d; o.y = o.py = P.y - o.d * P.bank; o.yaw = o.pyaw = Math.atan2(P.tx, P.tz); o.pid = ++this.pid; this.props.push(o); }
    this.block = { s, spikes }; this.emit({ type: 'roadblock', s, spikes });
  }
  copState(c, dt) {
    const L = this.track.length; c.life = (c.life || 0) + dt; if (c.mode === 'wreck') { if ((c.dead += dt) > 6) c.out = true; return; } if (c.mode === 'park') { if (c.target && gap(c.target.s, c.s, L) > 260) c.out = true; return; }
    if (!c.target || c.target.done !== null || c.target.quit) { const o = this.targets(); c.target = o.length ? this.pick(o) : null; } if (!c.target) return;
    // 换目标：身边有更近的就追更近的
    if (((c.look = (c.look || 0) - dt)) <= 0) { c.look = 1; let best = Math.abs(gap(c.target.s, c.s, L)) - 25; for (const o of this.targets()) { if (o.safe > 0) continue; const a = Math.abs(gap(o.s, c.s, L)); if (a < best) { best = a; c.target = o; } } }
    const a = gap(c.target.s, c.s, L); if (Math.abs(a) > 240) { c.lost = (c.lost || 0) + dt; if (c.lost > 3) { c.out = true; c.lost = 0; this.emit({ type: 'escape', car: c.target.i }); return; } } else c.lost = 0; if (Math.abs(c.vf) < 2) { if ((c.jam = (c.jam || 0) + dt) > 3) c.out = true; } else c.jam = 0;
    // 逮捕：玩家被逼得几乎停住，且警车就在旁边
    for (const o of this.racers) { if (o.done !== null || o.quit || o.safe > 0 || o.hold > 0 || o.down > 0) continue; const near = Math.abs(gap(o.s, c.s, L)) < 9 && Math.abs(o.d - c.d) < 7; const v = Math.abs(o.vf); if (near && v < 17) { o.arrest += dt * (v < 7 ? 0.8 : 0.5); if (o.arrest >= 1) { o.arrest = 0; o.busts++; o.hold = 3; o.safe = 5.5; o.vx = o.vz = 0; o.busted = 3; this.emit({ type: 'busted', car: o.i }); c.target = null; } } }
  }
  hurt(c, dmg, by) { if (!c.cop || c.mode === 'wreck') return; c.hp -= dmg; if (c.hp <= 0) { c.mode = 'wreck'; c.dead = 0; c.w += (this.rand() - 0.5) * 7; this.emit({ type: 'takedown', car: by ? by.i : -1, cop: c.i, x: c.x, y: c.y, z: c.z }); if (by && !by.cop) { by.downs++; by.nitro = Math.min(1, by.nitro + 0.45); } } }

  // ---- 车流 ----
  moveTraffic(dt) {
    const T = this.track, L = T.length;
    for (const o of this.traffic) {
      if (!o.on) { if ((o.off -= dt) <= 0) { const far = this.racers.every((c) => { const a = gap(o.s, c.s, L); return a > 330 || a < -160; }); if (far) { Object.assign(o, this.newTraffic({ i: o.i, s: o.s, d: o.lane, dir: o.dir })); o.lane = o.d; } else o.s = wrap(o.s + 60, L); } continue; }
      if (o.loose) { // 被撞飞：当成滑动的铁块
        o.loose += dt; const v = Math.hypot(o.vx, o.vz), f = Math.max(0, 1 - (dt * 7.5) / Math.max(v, 0.4)); o.vx *= f; o.vz *= f; o.w *= 1 - dt * 1.4; o.x += o.vx * dt; o.z += o.vz * dt; o.yaw += o.w * dt; T.locate(o.x, o.z, o.s, Q); o.s = Q.s; o.d = Q.d; const lim = T.edge - 0.9; if (Math.abs(o.d) > lim) { T.at(o.s, P); const sg = Math.sign(o.d), vn = (o.vx * P.nx + o.vz * P.nz) * sg, ov = Math.abs(o.d) - lim; o.x -= P.nx * sg * ov; o.z -= P.nz * sg * ov; if (vn > 0) { o.vx -= P.nx * sg * vn * 1.4; o.vz -= P.nz * sg * vn * 1.4; } o.d = lim * sg; }
        o.y = this.ground(o.s, o.d); if (o.loose > 7) { o.on = false; o.off = 3; } continue;
      }
      let want = o.v0; const see = (s, d, v) => { const a = gap(s, o.s, L) * o.dir; if (a > 0 && a < 34 && Math.abs(d - o.d) < 2) want = Math.min(want, Math.max(0, v * o.dir + (a - 11) * 0.7)); };
      for (const q of this.traffic) if (q !== o && q.on) see(q.s, q.d, q.loose ? 0 : q.v * q.dir); for (const q of this.props) if (!q.hit) see(q.s, q.d, 0); for (const c of this.cars) if (!c.out) see(c.s, c.d, c.vf);
      o.braking = want < o.v - 1.5 ? 0.25 : Math.max(0, o.braking - dt); o.v += clamp(want - o.v, -11 * dt, 3 * dt); if (o.v < 0) o.v = 0;
      o.s = wrap(o.s + o.v * o.dir * dt, L); o.d += (o.lane - o.d) * dt; T.at(o.s, P); o.x = P.x + P.nx * o.d; o.z = P.z + P.nz * o.d; o.y = P.y - o.d * P.bank; o.yaw = Math.atan2(P.tx * o.dir, P.tz * o.dir); o.vx = P.tx * o.v * o.dir; o.vz = P.tz * o.v * o.dir;
      if (o.fresh) { o.fresh = false; o.px = o.x; o.py = o.y; o.pz = o.z; o.pyaw = o.yaw; }
    }
  }
  moveProps(dt) { const T = this.track; for (const o of this.props) { if (!o.hit || o.flatten) continue; o.hit += dt; const v = Math.hypot(o.vx, o.vz), f = Math.max(0, 1 - ((o.y > o.gy + 0.02 ? 0.4 : 9) * dt) / Math.max(v, 0.4)); o.vx *= f; o.vz *= f; o.w *= 1 - dt * 1.2; o.vy -= GRAV * dt; o.x += o.vx * dt; o.z += o.vz * dt; o.yaw += o.w * dt; T.locate(o.x, o.z, o.s, Q); o.s = Q.s; o.d = Q.d; o.gy = this.ground(o.s, o.d); o.y = Math.max(o.gy, o.y + o.vy * dt); if (o.y <= o.gy) o.vy = Math.max(0, -o.vy * 0.3); const lim = T.edge - 0.6; if (Math.abs(o.d) > lim) { T.at(o.s, P); const sg = Math.sign(o.d), ov = Math.abs(o.d) - lim, vn = (o.vx * P.nx + o.vz * P.nz) * sg; o.x -= P.nx * sg * ov; o.z -= P.nz * sg * ov; if (vn > 0) { o.vx -= P.nx * sg * vn * 1.3; o.vz -= P.nz * sg * vn * 1.3; } } } }

  // ---- 碰撞：每辆车由前后两个圆组成 ----
  collide() {
    const L = this.track.length, cars = this.cars; if (this.mode === 'time') return;
    for (let i = 0; i < cars.length; i++) { const a = cars[i]; if (a.out || a.down > 0) continue;
      for (let j = i + 1; j < cars.length; j++) { const b = cars[j]; if (b.out || b.down > 0 || Math.abs(gap(a.s, b.s, L)) > 7 || Math.abs(a.y - b.y) > 2.5) continue; this.bump(a, b, a.spec.mass, b.spec.mass); }
      for (const o of this.traffic) if (o.on && Math.abs(gap(a.s, o.s, L)) < 9) this.bump(a, o, a.spec.mass, MASS[o.kind], o.hl);
      for (const o of this.props) { if (Math.abs(gap(a.s, o.s, L)) > 6) continue;
        if (o.flatten) { if (Math.abs(gap(a.s, o.s, L)) < 0.9 && Math.abs(a.d - o.d) < o.r && a.flat <= 0 && !a.cop && a.safe <= 0) { a.flat = a.spec.flat; this.emit({ type: 'flat', car: a.i }); } continue; }
        if (o.kind === 'police') this.bump(a, o, a.spec.mass, 0.9, o.hl); else if (!o.hit) { const dx = o.x - a.x, dz = o.z - a.z; if (dx * dx + dz * dz < 7) { const f = a.vx * Math.sin(a.yaw) + a.vz * Math.cos(a.yaw); if (Math.abs(dx * -Math.cos(a.yaw) + dz * Math.sin(a.yaw)) < 0.7 + a.spec.r) { o.hit = 0.01; o.gy = o.y; o.vx = a.vx * 1.05; o.vz = a.vz * 1.05; o.vy = 2 + Math.abs(f) * 0.09; o.w = (this.rand() - 0.5) * 12; const k = 1 - 0.05 / a.spec.mass; a.vx *= k; a.vz *= k; this.emit({ type: 'smash', car: a.i, x: o.x, y: o.y, z: o.z }); if (f > 1.6 * (a.spec.fall || 99)) this.spill(a, 1); } } } } }
  }
  bump(a, b, ma, mb, hl) { // ma/mb：质量；hl：车流和路障的半长
    if (a.safe > 0 && !b.cop && b.i !== undefined && b.spec) return; const A = a.spec, S = b.spec, Ra = A.r, Rb = S ? S.r : 1, R2 = Ra + Rb, oa = A.off, ob = S ? S.off : Math.max(0.2, hl - 1), m = A.n, n = Math.max(S ? S.n : 2, Math.ceil((2 * ob) / (R2 > 1.7 ? 3 : 1.3)) + 1); let bd = 1e9, bx, bz, pa, pb;
    const sa = Math.sin(a.yaw), ca = Math.cos(a.yaw), sb = Math.sin(b.yaw), cb = Math.cos(b.yaw);
    for (let w = 0; w < m; w++) for (let q = 0; q < n; q++) { const i = (w / (m - 1)) * 2 - 1, j = (q / (n - 1)) * 2 - 1, dx = b.x + sb * ob * j - a.x - sa * oa * i, dz = b.z + cb * ob * j - a.z - ca * oa * i, d = dx * dx + dz * dz; if (d < bd) { bd = d; bx = dx; bz = dz; pa = i * oa; pb = j * ob; } }
    if (bd >= R2 * R2) return; const dist = Math.sqrt(bd) || 0.01, nx = bx / dist, nz = bz / dist, pen = R2 - dist, tm = ma + mb; if (pen <= 0) return;
    a.x -= nx * pen * (mb / tm); a.z -= nz * pen * (mb / tm); if (!b.spec && !b.loose && !b.hit) { /* 车流和路障第一次被撞后才变成自由物体 */ } else { b.x += nx * pen * (ma / tm); b.z += nz * pen * (ma / tm); }
    const rv = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz; if (rv >= 0) return; const im = 1 / ma, jm = 1 / mb, J = (-1.28 * rv) / (im + jm), hit = -rv;
    a.vx -= nx * J * im; a.vz -= nz * J * im; b.vx += nx * J * jm; b.vz += nz * J * jm;
    if (hit > 4) { if (a.dmg) this.dent(a, nx, nz, hit); if (b.dmg) this.dent(b, -nx, -nz, hit); }
    // 偏心撞击带来旋转。a.w 向右为正，yaw 向左为正，所以符号相反
    const ta = (sa * pa) * nz - (ca * pa) * nx, tb = (sb * pb) * nz - (cb * pb) * nx; const spin = 0.2; if (a.w !== undefined) a.w += clamp(ta * J * im * spin * (a.spec ? 1 : -1), -1.7, 1.7); if (b.spec) b.w -= clamp(tb * J * jm * spin, -1.7, 1.7); else b.w = (b.w || 0) + clamp(tb * J * jm * 0.35, -4, 4);
    if (!b.spec) { if (b.kind === 'police' ? !b.hit : !b.loose) { if (hit > 2.2 || b.kind === 'police') { if (b.kind === 'police' && !('lane' in b)) { b.hit = 0.01; b.gy = b.y; b.vy = 0; } else b.loose = 0.01; } } }
    if (hit > 5 && !!a.cop !== !!b.cop && a.spec && b.spec) { const o = a.cop ? b : a; if (o.done === null && !o.quit && !(o.safe > 0) && !(o.hold > 0)) o.arrest = Math.min(0.92, o.arrest + Math.min(0.24, hit * 0.018)); } // 被警车撞也会涨逮捕条
    if (hit > 2.5) { this.emit({ type: 'crash', car: a.i, other: b.spec ? b.i : -1, power: hit, x: a.x + nx * Ra, y: a.y + 0.6, z: a.z + nz * Ra }); if (a.cop) this.hurt(a, Math.max(0, hit - 5) * 0.024 * (S ? S.mass : 1), S ? b : null); if (b.cop) this.hurt(b, Math.max(0, hit - 5) * 0.024 * A.mass, a.cop ? null : a); }
    const tough = S ? 1.5 : 1; if (A.fall && hit > A.fall * tough) this.spill(a, nx * ca - nz * sa > 0 ? -1 : 1); if (S?.fall && hit > S.fall * tough) this.spill(b, nx * cb - nz * sb > 0 ? 1 : -1);
  }

  rank() { const r = this.racers; this.ranking = r.slice().sort((a, b) => (this.mode === 'time' ? (a.bestLap ?? 1e9) - (b.bestLap ?? 1e9) || b.prog - a.prog : 0) || (a.done !== null || b.done !== null ? (a.done ?? 1e9) - (b.done ?? 1e9) || b.prog - a.prog : b.prog - a.prog)); this.ranking.forEach((c, i) => { c.rank = i + 1; }); this.lead = this.ranking.find((c) => c.done === null)?.prog ?? 0; }
  // 名次分 + 三个单项奖
  results() {
    this.rank(); const out = this.ranking.map((c, i) => ({ id: c.id, i: c.i, rank: i + 1, time: c.done, lap: c.bestLap, dmg: c.dmg.reduce((a, b) => a + b, 0), quit: !!c.quit, points: c.quit ? 0 : POINTS[i] || 1, awards: [], top: c.top, drift: Math.round(c.driftSum * 10), downs: c.downs, busts: c.busts }));
    const give = (key, name, min) => { const b = out.filter((r) => !r.quit).reduce((a, r) => (r[key] > (a?.[key] ?? min) ? r : a), null); if (b) { b.points += 2; b.awards.push(name); } }; give('top', '极速王', 0); if (this.mode !== 'time') { const b = out.filter((r) => !r.quit && r.lap).reduce((a, r) => (!a || r.lap < a.lap ? r : a), null); if (b) { b.points += 2; b.awards.push('最快圈'); } } give('drift', '漂移王', 0); give('downs', '克星', 0); return out;
  }
}
