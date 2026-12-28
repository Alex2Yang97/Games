// 比赛规则：车、车流、警车、路障、氮气、碰撞、名次。完全确定性，和画面无关。
import { gap, rng, wrap } from './track.js';
import { CLUTTER, clutter, reset } from './clutter.js';
import { drive, jolt, newState, rest, ride, SPECS, TOP, turnTo } from './car.js';
import { fly, launch, outline, overlap, push, shift, soft, velAt } from './body.js';
import { racer, cop } from './ai.js';
import { racingLine, lineSpeed } from './line.js';
import { puddles } from './water.js';
import { driver, driveTraffic, sway } from './traffic.js';
export { gap, rng } from './track.js';
export const DT = 1 / 120, MAX_COPS = 4;
export const POINTS = [15, 12, 10, 8, 6, 4, 3, 2];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), P = {}, Q = {};
export const REV = [0.66, 0.86]; // 完美起步的转速区间
const poke = (tip) => Math.max(0, Math.abs(tip) * 1.3 - 0.06), GRAV = 9.8, ROAD = {};
// 车流与路障的质量和轮廓；开着的车从车型表里取
// 钢护栏的凹陷：最深 BEND 米，YIELD 是它压弯时的反力；dep 越深，两边被带弯的越长
const BEND = 0.55, YIELD = 220, SAG = { g: 0, k: 0 }, NONE = { g: 0, k: 0 }, NEAR0 = []; export const span = (dep) => 2.4 + dep * 5, sag = (dep, u) => { const w = span(dep); return Math.abs(u) >= w ? 0 : dep * (0.5 + 0.5 * Math.cos((Math.PI * u) / w)); }, sagK = (dep, u) => { const w = span(dep); return Math.abs(u) >= w ? 0 : -dep * 0.5 * (Math.PI / w) * Math.sin((Math.PI * u) / w); };
export const SIZE = { sedan: { m: 1.0, hw: 0.92, hl: 2.4, H: 1.34, cz: 0 }, estate: { m: 1.15, hw: 0.96, hl: 2.43, H: 1.42, cz: 0 }, van: { m: 1.25, hw: 0.92, hl: 2.43, H: 1.57, cz: 0 }, truck: { m: 2.8, hw: 1.24, hl: 3.93, H: 3.4, cz: 0 }, police: { m: 0.95, hw: 0.98, hl: 2.12, H: 1.2, cz: 0.2 }, barrier: { m: 0.05, hw: 0.87, hl: 0.28, H: 1.05, cz: 0 } };
export const sizeOf = (o) => { const S = o.spec; return S ? (S.size ??= { m: S.mass, hw: S.hw, hl: S.hl, H: S.H, cz: S.cz }) : SIZE[o.kind]; };
const inertia = (q) => q.iz ??= q.m * (q.hw * q.hw + q.hl * q.hl) * 0.42, OA = {}, OB = {}, HIT = {}, VA = [0, 0, 0], VB = [0, 0, 0];

const HURT = (v) => clamp((v - 0.25) / 0.75, 0, 1);
export class Race {
  // entrants: [{id,name,color,spec,bot,skill}]；police: 0 关 / 1 普通 / 2 疯狂
  constructor(track, entrants, { laps = 2, seed = 1, police = 1, traffic = true, assist = true, harm = true, mode = 'race' } = {}) {
    if (mode === 'time') { police = 0; traffic = assist = harm = false; } this.mode = mode; // time：计时赛，互不碰撞，按最快单圈排名
    this.track = track; this.laps = laps; this.rand = rng(seed); this.marks = Math.max(24, Math.round(track.length / 25)); this.t = 0; this.phase = 'countdown'; this.count = 3.6; this.police = police; this.assist = assist; this.harm = harm;
    this.bends = []; this.events = []; this.props = []; this.ranking = []; this.rankTimer = 0; this.firstDone = null; this.heat = 0; this.blockAt = 38; this.copAt = police > 1 ? 9 : 16;
    track.line ??= racingLine(track); track.limit ??= lineSpeed(track); track.water ??= puddles(track);
    this.mu = track.def.place === 'city' ? 0.95 : track.def.place === 'alpine' ? 0.97 : 1;
    this.cars = []; entrants.forEach((e, i) => this.add(e, i));
    this.racers = this.cars.slice();
    this.traffic = []; const L = track.length, n = traffic ? track.def.traffic || 0 : 0;
    for (let i = 0; i < n; i++) { const [d, dir] = track.lanes[i % track.lanes.length]; this.traffic.push(this.newTraffic({ i, s: wrap(170 + (i + this.rand() * 0.6) * ((L - 240) / n), L), d, dir })); }
    this.clutter = mode === 'time' ? [] : clutter(track); this.loose = []; // 路肩上能撞飞的东西；计时赛不放，免得几个人互相影响
    this.rank();
  }
  emit(e) { this.events.push(e); }
  add(e, i) {
    const T = this.track, row = Math.floor(i / 2), s = wrap(-12 - row * 9 - (i % 2) * 4, T.length), d = i % 2 ? 2.6 : -2.6, spec = SPECS[e.spec] || SPECS[0];
    const c = Object.assign(newState(spec), { i: this.cars.length, id: e.id, name: e.name, color: e.color, specId: e.spec || 0, bot: !!e.bot, cop: !!e.cop, skill: e.skill || 0.95, lane: (i % 3) - 1, think: this.rand() * 4, nosOn: 0, auto: false, out: false,
      lap: -1, prog: -12 - row * 9 - (i % 2) * 4, best: 0, done: null, rank: i + 1, nitro: 0.35, drift: 0, driftT: 0, combo: 0, top: 0, driftSum: 0, downs: 0, busts: 0, arrest: 0, safe: 0, stuck: 0, bog: 0, wrong: 0, scrape: 0, slip: 0, kick: 0, spin: 0, rough: 0, err: 0, dmg: [0, 0, 0, 0], laps: [], bestLap: null, lapAt: 0, log: new Float64Array(this.marks * (this.laps + 1)).fill(-1), bestLog: null, logN: 0, rec: [], bestRec: null, recN: 0, hp: 1, seenT: {}, mode: 'race', target: null });
    this.put(c, s, d); this.cars.push(c); return c;
  }
  put(c, s, d, v = 0) { const T = this.track; T.at(s, P); c.s = wrap(s, T.length); c.d = d; c.x = c.px = P.x + P.nx * d; c.z = c.pz = P.z + P.nz * d; c.y = c.py = P.y - d * P.bank; c.yaw = c.pyaw = Math.atan2(P.tx, P.tz); c.vx = P.tx * v; c.vz = P.tz * v; c.vy = c.w = c.wheel = c.slideDir = c.whirl = c.daze = c.tail = 0; c.rb = null; if (c.sus) rest(c.sus); c.wsF = c.wsR = 0; c.vf = v; c.air = c.fly = 0; c.groundY = undefined; c.aimD = d; c.jump = true; }
  // 高度：路面往下弯得比自由落体还快，轮子上就没有支撑力了，车离地后按重力飞；悬架能往下伸 6 厘米，超过才算真的腾空
  // tip：车身相对脚下路面多低头多少（弧度，低头为正）。空中保持离地时的转速，踩油门抬头、踩刹车低头；落地时先着地的那根轴当支点，另一头再拍下来
  rise(c, dt) {
    const b = c.sus, g = this.ground(c.s, c.d), slopeV = clamp((g - (c.groundY ?? g)) / dt, -20, 20), v = c.vf, bend = this.track.at(c.s, P).vert * v; c.groundY = g;
    if (!c.fly && v > 14 && (bend * v < -GRAV || c.y + (c.vy - GRAV * dt) * dt > g + poke(b.tip) + 0.03)) { const s = c.s, u = this.track.at(s + 3, P).y, w = this.track.at(s - 3, P).y; c.fly = 1; c.vy = clamp(((u - w) / 6) * v, -20, 20); b.vt = -bend * 1.1; }
    if (!c.fly) { if (b.tip) { const o = Math.sign(b.tip); b.vt -= o * 9 * dt; b.tip += b.vt * dt; if (b.tip * o <= 0) { b.vp += clamp(b.vt * 0.6, -0.7, 0.7); b.vh -= Math.min(0.5, Math.abs(b.vt) * 0.5); b.tip = b.vt = 0; } } c.y = g + poke(b.tip); c.vy = slopeV; c.air = 0; return; }
    const I = c.in; c.vy -= GRAV * dt; c.y += c.vy * dt; b.vt += ((I.brake ? 0.55 : I.gas || I.nos ? -0.4 : 0) - b.vt * 0.25) * dt; b.tip = clamp(b.tip + (b.vt + bend) * dt, -0.24, 0.24);
    const lift = poke(b.tip); if (c.y > g + lift - 0.012) { if (c.air > 0 || c.y > g + 0.06) c.air += dt; return; }
    const hit = Math.max(0, slopeV - c.vy), up = b.vt + bend; if (c.air > 0.04) { b.vh -= Math.min(1.6, hit * 0.42); b.vp += Math.sign(b.tip) * Math.min(0.7, hit * 0.16); if (hit > 1.4) this.emit({ type: 'land', car: c.i, power: hit }); }
    b.vt = clamp(up, -0.6, 0.6) * 0.3; c.y = g + lift; c.fly = c.air = 0; c.vy = slopeV;
  }
  ground(s, d) { const o = this.track.at(s, P); return o.y - d * o.bank; }
  newTraffic(o) { const r = this.rand, kind = r() < 0.16 ? 'truck' : r() < 0.3 ? 'van' : r() < 0.45 ? 'estate' : 'sedan'; return Object.assign(o, { kind, ding: null, blows: null, blowN: 0, spin: 0, long: kind === 'truck', hl: { truck: 3.9, van: 2.4, estate: 2.4, sedan: 2.4 }[kind], v0: (o.dir > 0 ? 17 : 19) + r() * 6 - (kind === 'truck' ? 4 : 0), v: 18, rb: null, bangAt: 0, paint: Math.floor(r() * 8), on: true, loose: 0, x: 0, y: 0, z: 0, yaw: 0, px: 0, py: 0, pz: 0, pyaw: 0, vx: 0, vz: 0, w: 0, lane: o.d, braking: 0, fresh: true, ...driver(r) }); }

  step(dt) {
    for (const c of this.cars) { c.px = c.x; c.py = c.y; c.pz = c.z; c.pyaw = c.yaw; c.jump = false; }
    for (const o of this.traffic) { o.px = o.x; o.py = o.y; o.pz = o.z; o.pyaw = o.yaw; }
    for (const o of this.props) { o.px = o.x; o.py = o.y; o.pz = o.z; o.pyaw = o.yaw; } for (const o of this.loose) { o.px = o.x; o.py = o.y; o.pz = o.z; o.pyaw = o.yaw; }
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

  // 转向辅助：轻轻把车头带向路的方向，压住来回修正方向时的摇摆。力度有上限，漂移、手刹、腾空和被撞时完全退出
  guide(c) {
    if (c.vf < 8 || c.air > 0 || c.slideDir || c.loose > 0 || c.in.hand || c.daze > 0.05) return 0; const T = this.track, s = c.s + c.vf * 0.05, q = T.at(s, P), e = turnTo(c.yaw - Math.atan2(q.tx, q.tz)), fade = clamp(2 - Math.abs(e) * 2.5, 0, 1);
    return clamp(e * 1.5 - (c.w - c.vf * T.line.k[T.idx(s)]) * 0.3, -0.3, 0.3) * fade * clamp((c.vf - 8) / 8, 0, 1);
  }
  // held：警察放行的那一刻车如果是横着的，就摆正再走
  move(c, dt) {
    const T = this.track, L = T.length, held = c.hold; c.hold = Math.max(0, c.hold - dt); if (held > 0 && c.hold <= 0 && !c.cop && c.done === null) { T.at(c.s, P); if (Math.abs(turnTo(Math.atan2(P.tx, P.tz) - c.yaw)) > 0.5) this.respawn(c, 6); } c.safe = Math.max(0, c.safe - dt); c.flat = Math.max(0, c.flat - dt); c.scrape = Math.max(0, c.scrape - dt);
    if (c.rb) { this.roll(c, dt); return; }
    let power = 1; if (c.cop) power = 1.12; else if (this.assist && c.done === null && this.lead) power = 1 + clamp((this.lead - c.prog - 40) / 2200, 0, 0.12); if (c.slip > 0) power += 0.14 * c.slip;
    // 撞坏了开起来就不一样：车头坏了动力变弱，侧面撞歪了轮子会往那边跑偏、抓地也差一点。轻微磕碰（四分之一以下）不算
    let bent = 0, worn = 1; if (this.harm && !c.cop && !c.spec.bike && c.done === null) { const D = c.dmg, l = HURT(D[2]), r = HURT(D[3]); power *= 1 - 0.16 * HURT(D[0]); bent = 0.07 * (r - l); worn = 1 - 0.06 * Math.max(l, r); }
    c.kick = Math.max(0, c.kick - dt); if (c.pushT) c.pushT = Math.max(0, c.pushT - dt); c.spin = Math.max(0, c.spin - dt); const w = c.sus.off, off = c.air || c.cop ? 0 : c.spec.bike ? (Math.abs(c.d) > T.half + 0.15 ? 1 : 0) : (w[0] + w[1] + w[2] + w[3]) / 4; c.rough += (off - c.rough) * Math.min(1, dt * 12); // 压上路肩：压上几个轮子就损失几成抓地，车身发抖
    if (c.down > 0) { this.tumble(c, dt); if (c.down <= 0) return; } else {
      const q = T.at(c.s, P), load = c.air ? 1 : clamp(1 + (c.vf * c.vf * q.vert) / 9.8, c.fly ? 0.3 : 0.45, 1.6); ROAD.load = load; c.aid = c.in.aid && !c.auto && !c.bot && c.done === null ? this.guide(c) : 0; drive(c, dt, { bent, mu: this.mu * worn * (c.spec.bike ? 1 - 0.14 * off : 1), power, load });
      if (!c.air && c.hold <= 0 && Math.abs(c.vf) > 1.5) { const gx = -9.8 * q.slope, gn = 9.8 * q.bank; c.vx += (q.tx * gx + q.nx * gn) * dt; c.vz += (q.tz * gx + q.nz * gn) * dt; } // 上坡掉速、下坡加速，车往横坡低的一侧溜
    }
    c.x += c.vx * dt; c.z += c.vz * dt;
    const s0 = c.s; T.locate(c.x, c.z, c.s, Q); let ds = gap(Q.s, s0, L); if (Math.abs(ds) > 12) ds = 0; c.s = Q.s; c.d = Q.d; c.prog += ds;
    if (Math.abs(c.d) > T.edge - 2.6) this.rail(c, dt);
    if (c.daze > 0.05 && c.vf > -4) { T.at(c.s, P); const off = turnTo(Math.atan2(P.tx, P.tz) - c.yaw); if (Math.abs(off) > 0.6) c.w -= (off - Math.sign(off) * 0.6) * 7 * dt; } // 被撞偏太多时帮一把，不至于掉头
    this.rise(c, dt);
    ROAD.half = T.half; ROAD.joint = T.bridge[T.idx(c.s)]; ROAD.water = T.water; { T.at(c.s, P); const a = c.yaw - Math.atan2(P.tx, P.tz); ROAD.cs = Math.cos(a); ROAD.sn = -Math.sin(a); } ride(c, dt, ROAD);
    // 单侧轮子陷在路肩或水里，车头会被往那边拽；水的阻力让车慢下来
    if (!c.air && c.vf > 12) { const b = c.sus; c.w -= b.pull * dt; if (b.drag) { const q = 1 - (b.drag * dt) / c.vf; c.vx *= q; c.vz *= q; } }
    if (c.cop) { this.copState(c, dt); return; }

    // 圈数。真人的行车轨迹每 0.1 秒记一次，用来放幽灵车
    if (!c.bot && c.done === null && c.lap >= 0 && this.t - c.lapAt >= c.rec.length / 40) c.rec.push(c.x, c.y, c.z, c.yaw);
    if (c.done === null && c.prog > 0) { const n = Math.floor((c.prog / L) * this.marks); if (n >= c.logN && n < c.log.length) { while (c.logN <= n) c.log[c.logN++] = this.t; } }
    const lap = Math.floor(c.prog / L); if (lap > c.lap && c.done === null) {
      let time = null, best = false; if (lap > 0 && c.lap >= 0) { const at = this.t - Math.min(dt, (c.prog - lap * L) / Math.max(1, c.vf)); time = at - c.lapAt; c.lapAt = at; c.laps.push(time); best = c.bestLap === null || time < c.bestLap; if (best) { c.bestLap = time; const a = (lap - 1) * this.marks, t0 = at - time; c.bestLog = c.log.slice(a, a + this.marks).map((v) => v - t0); c.bestRec = c.rec; } c.rec = []; }
      if (c.lap >= 0 || lap > 0) this.emit({ type: 'lap', car: c.i, lap, time, best }); c.lap = lap; if (lap >= this.laps) this.finish(c); }
    T.at(c.s, P); const along = c.vx * P.tx + c.vz * P.tz, kmh = c.vf; c.wrong = along < -4 ? c.wrong + dt : 0; if (kmh > c.top) c.top = kmh;
    c.stuck = c.done === null && c.hold <= 0 && c.down <= 0 && !c.whirl && this.t > 3 && (Math.abs(along) < 2.2 && (c.in.gas || c.bot || c.auto) || c.wrong > 0) ? c.stuck + dt : 0; // 撞停后有人会来回倒车：从踩了油门却走不动算起，总共 3 秒没跑起来也复位
    // 被别的车顶一下不算跑起来，计时只是慢慢往回退
    if (c.bot || c.done !== null || c.hold > 0 || c.down > 0 || c.whirl || this.t <= 3) c.bog = 0; else c.bog = along < 6 && (c.bog > 0 || along < 2.2 && (c.in.gas || c.in.nos)) ? c.bog + dt : Math.max(0, c.bog - dt * (along > 12 ? 9 : 2));
    if (c.stuck > 2.4 || c.bog > 3) this.respawn(c);
    // 氮气来源：漂移、尾流、逆行、擦身而过
    const slid = Math.abs(c.beta) > 0.17 && c.vf > 15 && c.scrape <= 0 && c.tail < 0.05;
    // 连续漂移：每换一次向，得分涨四分之一（最多两倍），再送一小口氮气
    if (c.linked) { c.linked = 0; c.link = Math.max(1, c.link) + 1; c.nitro = Math.min(1, c.nitro + 0.07 * c.spec.gain); this.emit({ type: 'link', car: c.i, n: c.link }); } if (!c.drift && c.driftT <= 0) c.link = 0;
    if (slid) { c.driftT = 0.45; c.drift += Math.min(2, 1 + 0.25 * Math.max(0, c.link - 1)) * (0.6 + Math.abs(c.beta) * 1.8) * c.vf * dt; c.nitro = Math.min(1, c.nitro + dt * c.spec.gain * (0.1 + Math.min(0.5, Math.abs(c.beta)) * 0.34)); }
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
  // 钢护栏被撞出的凹陷：side 一侧、s 处往外让了多少米；slope 是凹面的斜率
  give(s, sd, o = SAG, list = this.bends) { o.g = o.k = 0; for (const b of list) { if (b.sd !== sd) continue; const u = gap(s, b.s, this.track.length), g = sag(b.dep, u); if (g > o.g) { o.g = g; o.k = sagK(b.dep, u); } } return o; }
  bend(s, sd, dep) { const L = this.track.length; let b = null, best = 1.6; for (const q of this.bends) { const u = Math.abs(gap(s, q.s, L)); if (q.sd === sd && u < best) { best = u; b = q; } } if (!b) { if (this.bends.length >= 90) return false; b = { s: wrap(s, L), sd, dep: 0 }; this.bends.push(b); } b.dep = Math.max(b.dep, Math.min(BEND, dep)); return b.dep < BEND; }
  // 护栏：车身四个角里碰到的那些一起受力，所以车头先擦上会自己被拨正，直着撞会停住
  rail(c, dt) {
    const T = this.track, z = sizeOf(c), B = outline(c, z.hw, z.hl, z.H, z.cz, OA); T.at(c.s, P); const sg = Math.sign(c.d), nx = P.nx * sg, nz = P.nz * sg; let over = 0, n = 0, X = 0, Z = 0; const lim = T.edge + 0.03, steel = T.soft(c.s), dents = steel ? this.bends.filter((b) => b.sd === sg && Math.abs(gap(b.s, c.s, T.length)) < 9) : NEAR0; let slope = 0;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < 4; i++) { const u = i & 1 ? B.hl : -B.hl, v = i & 2 ? B.hw : -B.hw, x = B.x + B.s * u + B.c * v, y = B.z + B.c * u - B.s * v, q = dents.length ? this.give(c.s + (x - P.x) * P.tx + (y - P.z) * P.tz, sg, SAG, dents) : NONE, o = ((x - P.x) * P.nx + (y - P.z) * P.nz) * sg - lim - q.g; if (pass && o > over - 0.05) slope = q.k; if (!pass) over = Math.max(over, o); else if (o > over - 0.05) { X += x; Z += y; n++; } }
    if (over <= 0) return; X /= n; Z /= n; const iz = inertia(z); let rx = X - c.x, rz = Z - c.z; velAt(c, rx, 0, rz, VA); let vn = VA[0] * nx + VA[2] * nz; const at = c.s + (X - P.x) * P.tx + (Z - P.z) * P.tz;
    // 钢护栏扛不住就往外弯，车跟着陷进去，直到被它拉停；弯到头或者是混凝土，才是硬碰硬
    const yields = steel && vn > 4.5 && this.bend(at, sg, this.give(at, sg, SAG, dents).g + over); if (!yields) { c.x -= nx * over; c.z -= nz * over; c.d -= sg * over; rx = X - c.x; rz = Z - c.z; } const fresh = this.t > (c.railAt || 0); c.railAt = this.t + 0.15;
    if (slope) vn += -slope * 0.2 * (VA[0] * P.tx + VA[2] * P.tz); c.scrape = 0.09; c.side = sg; // 从凹陷里滑出来会被带一下
    c.vx *= 1 - dt * 0.28; c.vz *= 1 - dt * 0.28; if (vn <= 0) return;
    const e = yields ? 0 : vn > 9 ? 0.1 : 0.2, full = ((1 + e) * vn) / soft(c, z.m, iz, rx, 0, rz, nx, 0, nz), J = yields ? Math.min(full, YIELD * dt) : full, vt = VA[0] * P.tx + VA[2] * P.tz, Jt = clamp(vt / soft(c, z.m, iz, rx, 0, rz, P.tx, 0, P.tz), -J * 0.2, J * 0.2), jx = -nx * J - P.tx * Jt, jz = -nz * J - P.tz * Jt, w0 = c.w; push(c, z.m, iz, rx, 0, rz, jx, 0, jz); const dv = (full / z.m) * (steel ? 0.85 : 1);
    const off = turnTo(Math.atan2(P.tx, P.tz) + (vt < 0 ? Math.PI : 0) - c.yaw); c.w = clamp(w0 + (c.w - w0) * 0.7, -5, 5); if (vn < 9 && Math.abs(off) < 0.7) { c.yaw += off * Math.min(1, dt * (4 + vn)); c.w *= 0.93; } // 轻擦时顺着护栏滑
    // 撞停后车头顶着护栏踩油门：车头顺着赛道方向转过来，几下就能开走
    const nose = turnTo(Math.atan2(P.tx, P.tz) - c.yaw); if ((c.in.gas || c.in.nos) && Math.abs(c.vf) < 10 && Math.abs(nose) > 0.3) c.yaw += clamp(nose, -dt * 1.5, dt * 1.5);
    if (vn > 2) { c.slideDir = 0; jolt(c, jx / z.m, jz / z.m); } if (vn > 5 && fresh) c.daze = Math.min(1, c.daze + vn * 0.03);
    if (vn > 3.5 && (fresh || !yields)) { this.emit({ type: 'wall', car: c.i, power: vn, side: sg, x: X, y: c.y + 0.55, z: Z }); this.dent(c, X, Z, -nx, -nz, vn, 0.5, 1); if (vn > (c.spec.fall || 99) * 0.95) this.spill(c, sg); if (c.cop && vn > 16) this.hurt(c, vn * 0.011, null); if (dv > c.spec.tough) this.wreck(c, -nx, -nz, dv, null); }
  }
  // 翻车：整台车交给三维刚体，翻滚到停下，然后回到赛道
  wreck(c, fx, fz, dv, by) {
    if (c.spec.bike || c.down > 0 || c.safe > 0 || c.cop || c.done !== null) return; const z = sizeOf(c); c.down = 2.5; c.slideDir = 0; c.nitro *= 0.8; c.drift = c.driftT = 0; c.wrecks = (c.wrecks || 0) + 1; this.toss(c, z, fx, fz, dv * 1.1); c.rb.v[1] += 1.2; this.emit({ type: 'wreck', car: c.i, power: dv, by: by ? by.i : -1, x: c.x, y: c.y + 0.6, z: c.z });
    if (by && !by.cop && by !== c) { by.outs = (by.outs || 0) + 1; by.nitro = Math.min(1, by.nitro + 0.35); }
  }
  // 撞飞：受力点低于质心，所以车会被掀起来；(fx, fz) 是受力方向
  toss(o, z, fx, fz, hit) { const f = this.ground(o.s, o.d), k = 1 / Math.max(0.8, z.m), T = this.track.at(o.s, P), s = Math.sin(o.yaw), c = Math.cos(o.yaw), rise = T.slope * (s * T.tx + c * T.tz) - T.bank * (s * T.nx + c * T.nz), b = o.rb || launch(o, z, -Math.atan(rise), 0); if (o.y < f) o.y = f; b.v[1] += clamp((hit - 7) * 0.1, 0, 3.4) * k; const w = clamp((hit - 9) * 0.17, 0, 6) * k * (0.45 + this.rand() * 0.55); b.w[0] -= fz * w; b.w[2] += fx * w; b.w[1] += (this.rand() - 0.5) * Math.min(3, hit * 0.12); return b; }
  roll(c, dt) {
    const L = this.track.length, s0 = c.s, bang = fly(c, this.track, dt), s = Math.sin(c.yaw), k = Math.cos(c.yaw); if (!c.cop) c.prog += gap(c.s, s0, L); c.vf = c.vx * s + c.vz * k; c.vr = c.beta = c.delta = c.burn = c.slipR = c.slipF = c.air = c.fly = c.scrape = 0; c.gx *= 1 - dt * 5; c.gy *= 1 - dt * 5; c.rpm += (0.2 - c.rpm) * dt * 4;
    this.bang(c, bang); if (c.cop) { this.copState(c, dt); return; } if ((c.down -= dt) <= 0) { this.repair(c); this.respawn(c, 25); }
  }
  bang(o, v) { if (v > 4.5 && o.rb?.at && !(this.t < (o.crushAt || 0))) { const m = o.rb.at; o.crushAt = this.t + 0.08; this.blow(o, m[0], m[1], m[2], m[3], m[4], m[5], v, 1); } if (v > 2.6 && this.t > (o.bangAt || 0)) { o.bangAt = this.t + 0.16; this.emit({ type: 'slam', car: o.spec ? o.i : -1, power: v, x: o.x, y: o.y + 0.3, z: o.z, vx: o.vx, vz: o.vz }); } }
  // 每次撞击的位置、受力方向（车身坐标）和速度，画面据此压溃车架（host/crush.js）。wide：撞上的是墙或地面这种平面
  blow(o, x, y, z, nx, ny, nz, hit, wide = 0) { if (o.spec?.bike || o.kind === 'barrier' || o.spec === undefined && !o.on && o.kind !== 'police') return; const L = o.blows || (o.blows = []); L.push([x, y, z, nx, ny, nz, hit, wide]); if (L.length > 6) L.shift(); o.blowN = (o.blowN || 0) + 1; }
  repair(c) { c.dents.length = 0; c.dentN++; c.dmg.fill(0); c.blows = null; c.blowN = 0; }
  // dmg 记前、后、左、右四面的总量，dents 记具体撞在哪。(px, pz) 接触点，(nx, nz) 受力方向
  dent(c, px, pz, nx, nz, hit, h = 0.6, wide = 0) {
    if (hit > 4.5) { const s = Math.sin(c.yaw), k = Math.cos(c.yaw), z = sizeOf(c), dx = px - c.x, dz = pz - c.z; this.blow(c, clamp(dx * k - dz * s, -z.hw, z.hw), h, clamp(dx * s + dz * k, z.cz - z.hl, z.cz + z.hl), nx * k - nz * s, 0, nx * s + nz * k, hit, wide); }
    if (hit > 3.5 && !c.spec && c.kind !== 'police' && c.kind !== 'barrier') { const s = Math.sin(c.yaw), k = Math.cos(c.yaw), q = SIZE[c.kind], dx = px - c.x, dz = pz - c.z, deep = Math.min(0.42, (hit - 2) * 0.016); if (!c.ding || c.ding[4] < deep) c.ding = [clamp(dx * k - dz * s, -q.hw, q.hw), clamp(dx * s + dz * k, -q.hl, q.hl), nx * k - nz * s, nx * s + nz * k, deep]; return; }
    if (hit < 3.5 || !c.dmg) return; const s = Math.sin(c.yaw), k = Math.cos(c.yaw), f = -(s * nx + k * nz), r = k * nx - s * nz, q = Math.min(0.3, (hit - 3) * 0.018), D = c.dmg; if (Math.abs(f) > 0.45) D[f > 0 ? 0 : 1] = Math.min(1, D[f > 0 ? 0 : 1] + q * Math.abs(f)); if (Math.abs(r) > 0.45) D[r > 0 ? 3 : 2] = Math.min(1, D[r > 0 ? 3 : 2] + q * Math.abs(r));
    const S = c.spec, dx = px - c.x, dz = pz - c.z, x = clamp(dx * k - dz * s, -S.hw, S.hw), z = clamp(dx * s + dz * k, S.cz - S.hl, S.cz + S.hl), deep = Math.min(0.3, (hit - 2) * 0.012), L = c.dents, old = L.find((d) => Math.hypot(d[0] - x, d[2] - z) < 0.55); c.dentN++;
    if (old) { old[5] = Math.min(0.34, old[5] + deep * 0.7); old[6] = Math.min(1.15, old[6] + 0.05); } else { const d = [x, h + (this.rand() - 0.5) * 0.16, z, nx * k - nz * s, nx * s + nz * k, deep, 0.5 + Math.min(0.5, hit * 0.022)]; if (L.length < 6) L.push(d); else L[L.reduce((a, e, i) => (e[5] < L[a][5] ? i : a), 0)] = d; }
  }
  finish(c) { c.done = this.t; this.lastDone = this.t; if (this.firstDone === null && !c.bot) this.firstDone = this.t; else if (this.firstDone === null) this.firstDone = this.t; c.lap = this.laps; if (c.drift > 22) c.driftSum += c.drift; c.drift = 0; this.rank(); this.emit({ type: 'finish', car: c.i, rank: c.rank }); }
  respawn(c, v = 18) { const T = this.track; let d = 0, best = -1; for (const x of [0, -2.6, 2.6, -5, 5]) { let m = 99; for (const o of [...this.cars, ...this.traffic, ...this.props]) if (o !== c && !o.out && Math.abs(gap(o.s, c.s, T.length)) < 14) m = Math.min(m, Math.abs(o.d - x)); if (m > best + 0.5) { best = m; d = x; } } const g = c.groundY; this.put(c, c.s, d, v); c.groundY = undefined; c.w = 0; c.hold = c.down = 0; c.stuck = c.bog = c.wrong = 0; c.safe = 2; c.arrest = 0; c.drift = 0; this.emit({ type: 'respawn', car: c.i }); }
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
  hurt(c, dmg, by) { if (!c.cop || c.mode === 'wreck') return; c.hp -= dmg; if (c.hp <= 0) { c.mode = 'wreck'; c.dead = 0; const v = Math.hypot(c.vx, c.vz) || 1, sd = this.rand() < 0.5 ? 1 : -1; this.toss(c, sizeOf(c), (c.vz / v) * sd, (-c.vx / v) * sd, 17 + this.rand() * 14); c.rb.v[1] += 1.6; this.emit({ type: 'takedown', car: by ? by.i : -1, cop: c.i, x: c.x, y: c.y, z: c.z }); if (by && !by.cop) { by.downs++; by.nitro = Math.min(1, by.nitro + 0.45); } } }

  // ---- 车流 ----
  moveTraffic(dt) {
    const T = this.track, L = T.length;
    for (const o of this.traffic) {
      if (!o.on) { if ((o.off -= dt) <= 0) { const far = this.racers.every((c) => { const a = gap(o.s, c.s, L); return a > 330 || a < -160; }) && !this.traffic.some((q) => q !== o && q.on && Math.abs(gap(o.s, q.s, L)) < 25 && Math.abs(o.lane - q.lane) < 2); if (far) { Object.assign(o, this.newTraffic({ i: o.i, s: o.s, d: o.lane, dir: o.dir })); o.lane = o.d; } else o.s = wrap(o.s + 60, L); } continue; }
      if (o.loose) { o.loose += dt; this.bang(o, fly(o, T, dt)); sway(o, dt, 0, 0); o.steer *= 1 - dt * 3; if (o.loose > 0.8) o.sig = 2; if (o.loose > 8) { o.on = false; o.rb = null; o.off = 3; } continue; } // 被撞飞后按三维刚体翻滚
      driveTraffic(this, o, dt);
      if (o.fresh) { o.fresh = false; o.px = o.x; o.py = o.y; o.pz = o.z; o.pyaw = o.yaw; }
    }
    // 普通车之间也是实心的：后车顶上前车，按质量分掉速度，再把两车推开到不重叠
    const A = this.traffic; for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) {
      const a = A[i], b = A[j]; if (!a.on || !b.on || a.loose || b.loose || a.dir !== b.dir) continue; const za = sizeOf(a), zb = sizeOf(b); if (Math.abs(a.d - b.d) > za.hw + zb.hw - 0.15) continue;
      const g = gap(b.s, a.s, L) * a.dir, over = za.hl + zb.hl + 0.15 - Math.abs(g); if (over <= 0) continue; const f = g > 0 ? b : a, k = g > 0 ? a : b, mf = sizeOf(f).m, mk = sizeOf(k).m, u = k.v - f.v;
      if (u > 0) { f.v += (u * mk * 1.1) / (mf + mk); k.v = Math.max(0, k.v - (u * mf * 1.1) / (mf + mk)); f.vp -= u * 0.03; k.vp += u * 0.03; }
      const move = Math.min(over, dt * 4) * a.dir, w = mk / (mf + mk); f.s = wrap(f.s + move * w, L); k.s = wrap(k.s - move * (1 - w), L);
    }
  }
  moveProps(dt) { for (const o of this.props) if (o.rb) { o.hit += dt; const v = fly(o, this.track, dt); if (o.kind === 'police') this.bang(o, v); }
    let n = 0; for (const o of this.loose) { o.hit += dt; fly(o, this.track, dt); if (o.hit > 9 && this.cars.every((c) => { const a = gap(o.s, c.s, this.track.length), b = gap(o.home[0], c.s, this.track.length); return c.out || (a > 260 || a < -70) && (b > 260 || b < -70); })) reset(o); else this.loose[n++] = o; } this.loose.length = n; } // 躺在路上的东西等附近没人了才归位
  // 车撞上路肩上的东西：东西轻，车几乎不减速，但会被带走一点速度；已经躺在路上的还能再撞飞
  knock(a) {
    const L = this.track.length, z = sizeOf(a), v = Math.hypot(a.vx, a.vz); if (v < 1) return; let A = null; const Q = this.clutter, one = (o) => {
      const q = CLUTTER[o.kind]; if (Math.abs(gap(a.s, o.s, L)) > 5 || Math.abs(a.d - o.d) > 4 || o.rb && this.t < o.again) return; A ??= outline(a, z.hw, z.hl, z.H, z.cz, OA); const B = outline(o, q.hw, q.hl, q.H, 0, OB); if (A.y0 > B.y1 || B.y0 > A.y1 || !overlap(A, B, HIT)) return;
      const { x: nx, z: nz, px, pz } = HIT, y = a.y + 0.45; velAt(a, px - a.x, 0, pz - a.z, VA); const into = VA[0] * nx + VA[2] * nz - (o.vx * nx + o.vz * nz); if (into < 0.6) return; const R = () => this.rand() - 0.5, fresh = !o.rb, low = o.y + (fresh ? q.H * 0.36 : 0.1);
      const b = o.rb || launch(o, q); b.calm = 0; const J = into * (0.8 + this.rand() * 0.3); b.v[0] += nx * J + (VA[0] - nx * into) * 0.25 + R() * v * 0.06; b.v[2] += nz * J + (VA[2] - nz * into) * 0.25 + R() * v * 0.06; b.v[1] = Math.min(9, 0.6 + into * (0.05 + this.rand() * 0.1)); const w = Math.min(8, into * 0.35) * (y > low ? 1 : -1); b.w[0] += nz * w + R() * 3; b.w[2] -= nx * w - R() * 3; b.w[1] += R() * Math.min(9, into * 0.5);
      o.again = this.t + 0.6; if (fresh) { o.hit = 0.01; this.loose.push(o); } if (!a.rb && a.spec) { const k = 1 - Math.min(0.03, (q.m / z.m) * 0.9); a.vx *= k; a.vz *= k; jolt(a, -nx * into * q.m * 0.6, -nz * into * q.m * 0.6); } if (into > 3 && fresh) this.emit({ type: 'smash', car: a.spec ? a.i : -1, kind: o.kind, power: into, x: o.x, y: o.y, z: o.z, vx: b.v[0], vz: b.v[2] }); if (q.m > 0.02 && a.spec?.fall && into > 1.5 * a.spec.fall) this.spill(a, 1);
    };
    if (Math.abs(a.d) > this.track.half - 1.6 && Q.length) { let lo = 0, hi = Q.length; const s0 = wrap(a.s - 4, L); while (lo < hi) { const m = (lo + hi) >> 1; if (Q[m].home[0] < s0) lo = m + 1; else hi = m; } for (let i = 0; i < Q.length; i++) { const o = Q[(lo + i) % Q.length]; if (gap(o.home[0], a.s, L) > 4 || gap(o.home[0], a.s, L) < -4.01) break; if (!o.rb) one(o); } }
    for (let i = 0; i < this.loose.length; i++) one(this.loose[i]);
  }

  // ---- 碰撞：长方形轮廓、带摩擦和转动的冲量 ----
  collide() {
    const L = this.track.length, cars = this.cars; if (this.mode === 'time') return;
    for (const c of cars) if (!c.out && !(c.down > 0 && !c.rb)) this.knock(c); for (const o of this.traffic) if (o.on && o.loose) this.knock(o);
    for (let i = 0; i < cars.length; i++) { const a = cars[i]; if (a.out || (a.down > 0 && !a.rb)) continue;
      for (let j = i + 1; j < cars.length; j++) { const b = cars[j]; if (b.out || (b.down > 0 && !b.rb) || Math.abs(gap(a.s, b.s, L)) > 7) continue; this.bump(a, b); }
      for (const o of this.traffic) if (o.on && Math.abs(gap(a.s, o.s, L)) < 9) this.bump(a, o);
      for (const o of this.props) { if (Math.abs(gap(a.s, o.s, L)) > 6) continue;
        if (o.flatten) { if (Math.abs(gap(a.s, o.s, L)) < 0.9 && Math.abs(a.d - o.d) < o.r && a.flat <= 0 && !a.cop && a.safe <= 0) { a.flat = a.spec.flat; this.emit({ type: 'flat', car: a.i }); } continue; }
        if (o.kind === 'police') this.bump(a, o); else if (!o.hit && !a.rb) { const z = sizeOf(a), q = SIZE.barrier; if (!overlap(outline(a, z.hw, z.hl, z.H, z.cz, OA), outline(o, q.hw, q.hl, q.H, 0, OB), HIT)) continue; const f = Math.abs(a.vf), R = () => this.rand() - 0.5; o.hit = 0.01; o.vx = a.vx * (0.95 + this.rand() * 0.2); o.vz = a.vz * (0.95 + this.rand() * 0.2); o.vy = 1.5 + f * 0.1; const b = launch(o, q); b.w[0] = (a.vz / (f + 1)) * f * 0.12 + R() * 4; b.w[2] = (-a.vx / (f + 1)) * f * 0.12 + R() * 4; b.w[1] = R() * 9; b.v[0] += R() * f * 0.12; b.v[2] += R() * f * 0.12;
          const k = 1 - 0.04 / a.spec.mass; a.vx *= k; a.vz *= k; jolt(a, -a.vx * 0.05, -a.vz * 0.05); this.emit({ type: 'smash', car: a.i, x: o.x, y: o.y, z: o.z }); if (f > 1.6 * (a.spec.fall || 99)) this.spill(a, 1); } } }
    const T = this.traffic; for (let i = 0; i < T.length; i++) if (T[i].on && T[i].loose) for (let j = 0; j < T.length; j++) if (j !== i && T[j].on && (j > i || !T[j].loose) && Math.abs(gap(T[i].s, T[j].s, L)) < 8) this.bump(T[i], T[j]); // 连环撞
  }
  // 两车撞上后会贴着分开，每一步都有小推力。同一次接触只报一次，除非后面这下明显更重；否则手机的强震动会被弱震动盖掉
  felt(a, b, hit) {
    const m = (a.touch ??= new Map()), q = m.get(b); if (!q) { m.set(b, { t: this.t, p: hit }); return true; }
    const same = this.t - q.t < 0.25; q.t = this.t; if (same && hit < q.p * 1.3 + 1) return false; q.p = hit; return true;
  }
  // 侧向撞在后半截：后轮被顶得失去抓地。越靠近车尾、横着推得越重，甩得越开。警车没人反打，甩得更狠；警车撞玩家减半，起步混战时不算
  tailOut(o, px, pz, ix, iz, by) {
    if (o.spec.bike || o.air > 0 || o.vf < 12 || this.t < 6) return; const s = Math.sin(o.yaw), k = Math.cos(o.yaw), back = -((px - o.x) * s + (pz - o.z) * k), across = Math.abs(-ix * k + iz * s); if (back < 0.4 || across < 0.8) return;
    o.tail = Math.min(o.cop ? 1 : 0.62, o.tail + (across - 0.8) * 0.42 * Math.min(1, back / 1.5) * (o.cop ? 1.5 : by));
  }
  // 油门踩着却被一辆残骸挡在车头：顶了半秒多还走不快，就把它往旁边拨开。靠墙的往路中间拨，否则往它偏的那一侧拨
  shove(a, b) {
    if (a.rb || !(a.in.gas || a.in.nos) || a.vf > 12) return; const s = Math.sin(a.yaw), k = Math.cos(a.yaw), dx = b.x - a.x, dz = b.z - a.z; if (dx * s + dz * k < 1) return;
    a.pushT = Math.min(1.2, (a.pushT || 0) + DT * 3); if (a.pushT < 0.9) return; if (!b.rb) { if (b.kind === 'police') b.hit = 0.01; else b.loose = 0.01; this.toss(b, sizeOf(b), s, k, 0); } const T = this.track, q = T.at(b.s, P), side = Math.abs(b.d) > T.edge - 3 ? -Math.sign(b.d) : b.d >= a.d ? 1 : -1; b.rb.v[0] += q.nx * side * 20 * DT; b.rb.v[2] += q.nz * side * 20 * DT; b.rb.calm = 0;
  }
  bump(a, b) {
    const S = a.spec, Z = b.spec; if (S && Z && !b.cop && !a.cop && (a.safe > 0 || b.safe > 0)) return; const za = sizeOf(a), zb = sizeOf(b), A = outline(a, za.hw, za.hl, za.H, za.cz, OA), B = outline(b, zb.hw, zb.hl, zb.H, zb.cz, OB); if (A.y0 > B.y1 - 0.12 || B.y0 > A.y1 - 0.12 || !overlap(A, B, HIT)) return;
    if (S && !Z && zb.m > 0.5) this.shove(a, b);
    const { x: nx, z: nz, pen, px, pz } = HIT, still = !Z && !b.rb, tm = za.m + zb.m, y = clamp((Math.max(A.y0, B.y0) + Math.min(A.y1, B.y1)) / 2, Math.max(A.y0, B.y0), Math.max(A.y0, B.y0) + 0.55), ka = still ? 1 : zb.m / tm, kb = still ? 0 : za.m / tm; shift(a, -nx * pen * ka, -nz * pen * ka); if (kb) shift(b, nx * pen * kb, nz * pen * kb);
    const com = (o) => (o.rb ? o.rb.p[1] : y), at = (o, i) => (o.rb ? o.rb.p[i] : i ? o.z : o.x); let bx = px - at(b, 0), bz = pz - at(b, 2); const ax = px - at(a, 0), az = pz - at(a, 2), ay = y - com(a); velAt(a, ax, ay, az, VA); velAt(b, bx, y - com(b), bz, VB);
    const rv = (VB[0] - VA[0]) * nx + (VB[2] - VA[2]) * nz; if (rv >= 0) return; const hit = -rv; // 车流和路障第一次被撞重了才变成自由的刚体
    if (still && (hit > 2.2 || b.kind === 'police')) { if (b.kind === 'police') b.hit = 0.01; else b.loose = 0.01; this.toss(b, zb, nx, nz, hit); bx = px - b.rb.p[0]; bz = pz - b.rb.p[2]; } else if (b.rb && hit > 12) this.toss(b, zb, nx, nz, hit * 0.7);
    const by = y - com(b), ia = inertia(za), ib = inertia(zb), Kn = soft(a, za.m, ia, ax, ay, az, nx, 0, nz) + soft(b, zb.m, ib, bx, by, bz, nx, 0, nz), J = ((1 + (hit > 12 ? 0.1 : 0.26)) * hit) / Kn, tx = -nz, tz = nx, vt = (VB[0] - VA[0]) * tx + (VB[2] - VA[2]) * tz, Jt = clamp(-vt / (soft(a, za.m, ia, ax, ay, az, tx, 0, tz) + soft(b, zb.m, ib, bx, by, bz, tx, 0, tz)), -J * 0.3, J * 0.3), jx = nx * J + tx * Jt, jz = nz * J + tz * Jt, wa = a.w, wb = b.w;
    push(a, za.m, ia, ax, ay, az, -jx, 0, -jz); if (!still || b.rb) push(b, zb.m, ib, bx, by, bz, jx, 0, jz); else if (b.vd !== undefined) { const q = this.track.at(b.s, P), k = 1 / zb.m; b.vd = clamp(b.vd + (jx * q.nx + jz * q.nz) * k, -3, 3); b.v = Math.max(0, b.v + clamp((jx * q.tx + jz * q.tz) * k * b.dir, -3, 3)); b.vr -= (jx * q.nx + jz * q.nz) * k * b.dir * 0.12; b.vp += (jx * q.tx + jz * q.tz) * k * b.dir * 0.08; } // 轻碰：普通车被顶得横移、晃一下，自己再开回车道
    for (const [o, z, w, k] of [[a, za, wa, -1], [b, zb, wb, 1]]) if (o.spec && !o.rb) { o.w = clamp(w + (o.w - w) * 0.8, -5.2, 5.2); const dv = J / z.m; if (hit > 1.5) jolt(o, (jx * k) / z.m, (jz * k) / z.m); if (dv > 2.5) { o.daze = Math.min(1, o.daze + dv * 0.055); if (dv > 5) o.slideDir = 0; } this.tailOut(o, px, pz, (jx * k) / z.m, (jz * k) / z.m, (o === a ? b : a).cop ? 0.5 : 1); }
    if (hit > 3.5) { this.dent(a, px, pz, -nx, -nz, hit, y - a.y); this.dent(b, px, pz, nx, nz, hit, y - b.y); }
    if (hit > 5 && !!a.cop !== !!b.cop && S && Z) { const o = a.cop ? b : a; if (o.done === null && !o.quit && !(o.safe > 0) && !(o.hold > 0) && !(o.down > 0)) o.arrest = Math.min(0.92, o.arrest + Math.min(0.24, hit * 0.018)); } // 被警车撞也会涨逮捕条
    if (hit > 2.5) { if (this.felt(a, b, hit)) this.emit({ type: 'crash', car: S ? a.i : -1, other: Z ? b.i : -1, power: hit, x: px, y, z: pz, nx, nz, vx: (VA[0] + VB[0]) / 2, vz: (VA[2] + VB[2]) / 2 }); if (a.cop) this.hurt(a, Math.max(0, hit - 5) * 0.024 * (Z ? Z.mass : 1), Z ? b : null); if (b.cop) this.hurt(b, Math.max(0, hit - 5) * 0.024 * za.m, a.cop || !S ? null : a); }
    const tough = Z && S ? 1.5 : 1; if (S?.fall && hit > S.fall * tough) this.spill(a, nx * A.c - nz * A.s > 0 ? -1 : 1); if (Z?.fall && hit > Z.fall * tough) this.spill(b, nx * B.c - nz * B.s > 0 ? 1 : -1);
    if (S && J / za.m > S.tough) this.wreck(a, -nx, -nz, J / za.m, Z ? b : null); if (Z && J / zb.m > Z.tough) this.wreck(b, nx, nz, J / zb.m, S ? a : null);
  }

  rank() { const r = this.racers; this.ranking = r.slice().sort((a, b) => (this.mode === 'time' ? (a.bestLap ?? 1e9) - (b.bestLap ?? 1e9) || b.prog - a.prog : 0) || (a.done !== null || b.done !== null ? (a.done ?? 1e9) - (b.done ?? 1e9) || b.prog - a.prog : b.prog - a.prog)); this.ranking.forEach((c, i) => { c.rank = i + 1; }); this.lead = this.ranking.find((c) => c.done === null)?.prog ?? 0; }
  // 名次分 + 三个单项奖
  results() {
    this.rank(); const out = this.ranking.map((c, i) => ({ id: c.id, i: c.i, rank: i + 1, time: c.done, lap: c.bestLap, dmg: c.dmg.reduce((a, b) => a + b, 0), quit: !!c.quit, points: c.quit ? 0 : POINTS[i] || 1, awards: [], top: c.top, drift: Math.round(c.driftSum * 10), downs: c.downs, busts: c.busts }));
    const give = (key, name, min) => { const b = out.filter((r) => !r.quit).reduce((a, r) => (r[key] > (a?.[key] ?? min) ? r : a), null); if (b) { b.points += 2; b.awards.push(name); } }; give('top', '极速王', 0); if (this.mode !== 'time') { const b = out.filter((r) => !r.quit && r.lap).reduce((a, r) => (!a || r.lap < a.lap ? r : a), null); if (b) { b.points += 2; b.awards.push('最快圈'); } } give('drift', '漂移王', 0); give('downs', '克星', 0); return out;
  }
}
