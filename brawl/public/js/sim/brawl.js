// 乱斗核心：固定每秒 60 步，不依赖画面。所有随机数来自种子，便于测试复现
import { charOf } from './fighters.js';
export const TICK = 1 / 60;
export const BTN = { ATK: 1, JUMP: 2, S1: 4, S2: 8, ULT: 16, DEF: 32 };
const G = 50, FALL = 19, FAST = 29, BUF = 9, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), RAD = Math.PI / 180;
export const PICKUPS = { heal: '回复', power: '能量', haste: '疾风' };

class Fighter {
  constructor(i, p, x) {
    const c = charOf(p.char); Object.assign(this, { i, id: p.id, name: p.name, zh: p.zh, color: p.color, char: c.id, def: c, bot: !!p.bot, level: p.level ?? 1, idle: !!p.idle });
    Object.assign(this, { kos: 0, falls: 0, dealt: 0, rank: 0, out: false, stocks: 0, ult: 0, in: { x: 0, y: 0, held: 0, edge: 0 }, last: null, stats: { best: 0 } }); this.reset(x, 0);
  }
  reset(x, y) { Object.assign(this, { x, y, px: x, py: y, vx: 0, vy: 0, dir: x > 0 ? -1 : 1, ground: null, jumps: 1, dash: 1, pct: 0, cd: [0, 0], move: null, stun: 0, tumble: false, frozen: 0, slow: 0, burn: 0, burnBy: null, chill: 0, inv: 0, haste: 0, stop: 0, guard: 100, shield: false, shieldT: 0, dodge: 0, dodgeDir: [0, 0], ledge: 0, ledgeWait: 0, drop: 0, respawn: 0, float: 0, held: null, buf: { 1: 0, 2: 0, 4: 0, 8: 0, 16: 0, 32: 0 }, flash: 0, land: 0 }); }
  air() { this.ground = null; }
  get busy() { return this.stun > 0 || this.frozen > 0 || this.out || this.respawn > 0; }
  get h() { return 1.75 * this.def.size; }
}

export class Brawl {
  // players: [{id, name, color, char, bot, level}]；practice = 大厅试玩：不丢命、充能快
  constructor(stage, players, { stocks = 3, time = 180, items = true, seed = 1, practice = false } = {}) {
    this.stage = stage; this.time = time * 60; this.items = items; this.practice = practice; this.seed = seed >>> 0 || 1; this.tick = 0; this.events = []; this.shots = []; this.zones = []; this.pickups = []; this.freeze = 0; this.nextId = 1; this.over = 0; this.nextItem = 540; this.stocks = stocks;
    this.plats = [{ ...stage.solid, solid: true, w: stage.half * 2, x: 0, dx: 0, dy: 0 }, ...stage.soft.map((s) => ({ ...s, ox: s.x, oy: s.y, dx: 0, dy: 0 }))]; for (const p of this.plats) if (!p.solid) { p.x0 = p.x - p.w / 2; p.x1 = p.x + p.w / 2; }
    this.phase = practice ? 'fight' : 'count'; this.count = practice ? 0 : 200;
    this.fighters = players.map((p, i) => { const f = new Fighter(i, p, this.spawnX(i, players.length)); f.stocks = stocks; f.ground = this.plats[0]; return f; });
  }
  spawnX(i, n) { return n < 2 ? 0 : (i / (n - 1) * 2 - 1) * (this.stage.half - 2.5); }
  rand() { let t = (this.seed = (this.seed + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  event(type, o = {}) { this.events.push({ type, ...o }); }
  fx(k, f, o = {}) { this.events.push({ type: 'fx', k, i: f.i, x: f.x + (o.x || 0), y: f.y + (o.y || 0), dir: f.dir }); }
  foes(f) { return this.fighters.filter((v) => v.i !== f.i && !v.out && v.respawn <= 0); }
  nearest(f, max, wy = 1) { let b = null, bd = max; for (const v of this.foes(f)) { if (v.inv > 30) continue; const d = Math.hypot(v.x - f.x, (v.y - f.y) * wy); if (d < bd) { bd = d; b = v; } } return b; }
  floor(x, y) { let b = 0; for (const p of this.plats) if (x >= p.x0 && x <= p.x1 && p.y <= y + 0.3 && p.y > b) b = p.y; return b; }
  // 中途加入（只用于大厅）与离开
  add(p) { const f = new Fighter(this.fighters.length, p, (this.rand() * 2 - 1) * 6); f.y = f.py = 7; f.stocks = this.stocks; f.inv = 40; this.fighters.push(f); this.event('spawn', { i: f.i, x: f.x, y: f.y }); return f; }
  leave(f) { if (f.out) return; f.stocks = 0; f.quit = true; this.eliminate(f); }

  // ---- 命中 ----
  body(v, x, y, r) { const s = v.def.size, cy = clamp(y, v.y + 0.45 * s, v.y + 1.35 * s), q = r + 0.48 * s; return (v.x - x) ** 2 + (cy - y) ** 2 < q * q; }
  hurt(v, h, by, dir, src = {}) {
    if (v.out || v.respawn > 0 || this.phase === 'count' || (!h.sure && (v.inv > 0 || (v.dodge > 0 && v.dodgeInv)))) return null;
    const px = src.x ?? (by ? (v.x + by.x) / 2 : v.x), py = src.y ?? v.y + v.h * 0.55; dir = dir || 1;
    if (v.shield && !h.grab && !h.sure) {
      if (v.shieldT <= 8 && !h.light) { this.event('parry', { i: v.i, x: v.x, y: v.y + 1 }); v.ult = Math.min(100, v.ult + 8); v.stop = 5; if (src.melee && by) { by.move = null; by.stun = 26; by.vx = -by.dir * 6; } return 'parry'; }
      v.guard -= h.d * 2.1 + (h.light ? 0 : 3); v.vx += dir * Math.min(9, 2 + h.d * 0.4); v.stop = h.light ? 0 : 3; this.event('block', { i: v.i, x: px, y: py });
      if (v.guard <= 0) { v.shield = false; v.guard = 45; v.stun = 105; v.dizzy = 105; v.vy = 9; v.air(); this.event('break', { i: v.i, x: v.x, y: v.y + 1 }); } return 'block';
    }
    if (h.grab) { if (!by || v.frozen > 0) return null; by.move.held = v; v.move = null; v.shield = false; v.dodge = 0; v.ledge = 0; v.stun = 12; v.air(); this.damage(v, h.d, by); this.event('grab', { i: by.i, v: v.i, x: v.x, y: v.y + 1 }); return 'grab'; }
    const d = this.damage(v, h.d * (src.mul || 1), by); if (h.drain && by) { by.pct = Math.max(0, by.pct - d * h.drain); this.event('heal', { i: by.i, n: d * h.drain, small: true }); }
    const stop = h.light || h.fix ? 2 : Math.min(12, 3 + d * 0.5) | 0; if (h.fx === 'burn') { v.burn = 130; v.burnBy = by; } else if (h.fx === 'slow') v.slow = Math.max(v.slow, 50);
    const armor = v.move?.def.armor && !h.fx?.startsWith('fre'), kb = (h.base + (h.fix ? 0 : h.grow * 1.22 * v.pct / 100)) * (src.mul ? 0.6 + src.mul * 0.4 : 1) / v.def.weight, strong = kb > 13;
    this.event('hit', { i: v.i, by: by?.i ?? -1, x: px, y: py, d, kb, dir, k: h.fx, light: !!(h.light || h.fix), strong });
    if (by) v.last = { by: by.i, tick: this.tick }; if (src.melee && by) by.stop = Math.max(by.stop, stop); v.stop = Math.max(v.stop, stop); v.flash = 7;
    if (armor && kb < 24) return 'hit';
    if (h.fx === 'chill') { v.slow = 90; if ((v.chill += 60) > 125) { v.chill = 0; this.ice(v, 60); return 'hit'; } }
    if (v.frozen > 0) { if (kb < 7) return 'hit'; v.frozen = 0; this.event('shatter', { x: v.x, y: v.y + 1, i: v.i }); }
    if (v.move?.held) v.move.held = null; v.move = null; v.shield = false; v.dodge = 0; v.ledge = 0; v.dizzy = 0;
    if (h.hold) { v.stun = Math.max(v.stun, 10); return 'hit'; }
    let a = h.ang * RAD; if (a < 0 && v.ground) { a = -a; } const bias = h.rad ? Math.sign(v.x - (src.cx ?? by?.x ?? v.x - dir)) || dir : dir;
    a += clamp(v.in.y, -1, 1) * 0.16 * (Math.cos(a) > 0 ? 1 : -1) * (strong ? 1 : 0); // 受击时推摇杆可以稍微改变飞行角度
    v.vx = Math.cos(a) * kb * bias; v.vy = Math.sin(a) * kb; if (v.vy > 0.5) v.air(); v.dir = -bias || v.dir; v.stun = Math.max(6, (8 + kb * 1.05) | 0); if (h.light) v.stun = Math.min(v.stun, 12); v.tumble = kb > 11; v.launch = strong ? 40 : 0;
    if (h.fx === 'shock') v.stun += 5; if (h.fx === 'freeze') this.ice(v, kb > 12 ? 30 : 75);
    return 'hit';
  }
  ice(v, t) { v.frozen = t; v.stun = 0; v.move = null; v.shield = false; this.event('freeze', { i: v.i, x: v.x, y: v.y + 1 }); }
  damage(v, d, by) { if (this.practice && v.pct > 160) v.pct = 40; v.pct = Math.min(999, v.pct + d); v.ult = Math.min(100, v.ult + d * 0.5); if (by && by !== v) { by.dealt += d; if (this.tick > (by.ultTill || 0)) by.ult = Math.min(100, by.ult + d * 0.7); } return d; }
  blast(f, x, y, r, h, kind) {
    if (kind) this.event('blast', { x, y, r, kind, i: f.i });
    for (const v of this.foes(f)) if (this.body(v, x, y, r) && (!h.flat || v.y < y + h.flat)) this.hurt(v, h, f, Math.sign(v.x - x) || f.dir, { cx: x, x: v.x, y: v.y + 0.9 });
  }
  shoot(f, o) { const s = { id: this.nextId++, by: f.i, t: 0, dir: f.dir, grav: 0, vy: 0, seen: new Map(), ...o, x: o.at ? o.at[0] : f.x + f.dir * o.x, y: o.at ? o.at[1] : f.y + o.y, vx: o.at ? o.vx : o.vx * f.dir }; s.px = s.x; s.py = s.y; s.y0 = s.y; this.shots.push(s); this.event('shoot', { kind: s.kind, x: s.x, y: s.y, i: f.i, big: s.big, sky: !!o.at }); return s; }
  zone(f, kind, x, y, life, o, run) { const z = { id: this.nextId++, by: f.i, kind, x, y, px: x, py: y, t: 0, life, run, ...o }; this.zones.push(z); this.event('zone', { kind, x, y, i: f.i }); return z; }
  unstick(f) { const s = this.plats[0]; if (f.x > s.x0 - 0.4 && f.x < s.x1 + 0.4 && f.y < 0 && f.y + f.h > -s.h) f.y = 0; f.x = clamp(f.x, -this.stage.blast.x + 2, this.stage.blast.x - 2); f.y = Math.min(f.y, this.stage.blast.top - 3); }

  // ---- 主循环 ----
  step() {
    this.tick++; if (this.freeze > 0) { this.freeze--; for (const f of this.fighters) { f.px = f.x; f.py = f.y; this.buffer(f); } for (const s of this.shots) { s.px = s.x; s.py = s.y; } return; }
    for (const p of this.plats) if (p.mx || p.my) { const a = this.tick * TICK * p.sp, x = p.ox + (p.mx || 0) * Math.sin(a), y = p.oy + (p.my || 0) * Math.sin(a); p.dx = x - p.x; p.dy = y - p.y; p.x = x; p.y = y; p.x0 = x - p.w / 2; p.x1 = x + p.w / 2; }
    if (this.phase === 'count') { const c = this.count--; if (c % 60 === 0 && c > 0 && c <= 180) this.event('beep', { n: c / 60 }); if (this.count <= 0) { this.phase = 'fight'; this.event('go'); } for (const f of this.fighters) { f.px = f.x; f.py = f.y; f.in.edge = 0; } return; }
    for (const f of this.fighters) this.stepFighter(f);
    this.push(); this.stepShots(); this.stepZones(); this.stepPickups(); if (!this.practice) this.judge();
  }
  buffer(f) { for (const b in f.buf) { if (f.in.edge & b) f.buf[b] = BUF; else if (f.buf[b] > 0) f.buf[b]--; } f.in.edge = 0; }
  want(f, b) { if (f.buf[b] > 0) { f.buf[b] = 0; return true; } return false; }

  stepFighter(f) {
    f.px = f.x; f.py = f.y; if (f.out) return;
    if (f.respawn > 0) { f.in.edge = 0; if (--f.respawn === 0) { const u = f.ult, x = this.rand() * 8 - 4; f.reset(x, 8.5); f.ult = u; f.inv = 150; f.float = 75; this.event('spawn', { i: f.i, x: f.x, y: f.y }); } return; }
    this.buffer(f); if (f.flash > 0) f.flash--; if (f.stop > 0) { f.stop--; return; }
    for (const k of [0, 1]) if (f.cd[k] > 0) f.cd[k]--; for (const k of ['inv', 'slow', 'haste', 'ledgeWait', 'drop', 'land', 'launch', 'chill', 'dizzy']) if (f[k] > 0) f[k]--;
    f.ult = Math.min(100, f.ult + (this.practice ? 0.2 : 0.021)); if (!f.shield && f.guard < 100) f.guard = Math.min(100, f.guard + 0.16);
    if (f.burn > 0) { f.burn--; if (f.burn % 26 === 0) { this.damage(f, 1, f.burnBy); this.event('burn', { i: f.i, x: f.x, y: f.y + 1 }); } }
    const I = f.in, speed = f.def.speed * (f.slow > 0 ? 0.6 : 1) * (f.haste > 0 ? 1.35 : 1); let g = G, control = true;

    if (f.frozen > 0) { control = false; f.frozen -= I.held && this.tick % 4 === 0 ? 2 : 1; if (f.frozen <= 0) this.event('shatter', { x: f.x, y: f.y + 1, i: f.i }); }
    else if (f.stun > 0) { control = false; f.stun--; g = G * 0.74; f.vx += I.x * 0.1; if (f.stun === 0) f.tumble = false; }
    else if (f.dodge > 0) { control = false; f.dodge--; f.dodgeInv = f.dodge > 5; if (f.dodgeAir) { g = f.dodge > 6 ? 0 : G * 0.6; f.vx = f.dodgeDir[0] * 21 * (f.dodge > 6 ? 1 : 0.5); if (f.dodge > 6) f.vy = f.dodgeDir[1] * 19; } else f.vx = f.dodgeDir[0] * 13.5 * (f.dodge > 5 ? 1 : 0.3); }
    else if (f.ledge > 0) { control = false; g = 0; f.vx = f.vy = 0; const s = this.plats[0]; f.x = f.ledgeSide * (s.x1 + 0.42); f.y = -f.h * 0.86;
      const up = this.want(f, BTN.JUMP), climb = I.y > 0.5 || I.x * f.ledgeSide < -0.5; if (--f.ledge <= 0 || I.y < -0.6) { f.ledge = 0; f.ledgeWait = 30; } else if (f.ledge < 172 && (up || climb || this.want(f, BTN.ATK))) { f.ledge = 0; f.ledgeWait = 26; f.inv = Math.max(f.inv, 18); f.jumps = 1; f.dash = 1; if (up) { f.vy = f.def.jump; } else { f.x = f.ledgeSide * (s.x1 - 0.7); f.y = 0; f.ground = s; f.dodge = 0; } this.fx('dust', f); } }
    else if (f.move) { control = false; g = this.stepMove(f, g); }

    if (control) this.act(f, speed);
    // 水平速度
    const m = f.move, free = control || (m && m.def.normal && !f.ground);
    if (free && !f.shield) { const acc = f.ground ? (Math.abs(I.x) > 0.2 ? 1.7 : 1.3) : 0.72, to = Math.abs(I.x) > 0.2 ? I.x * speed * (f.ground ? 1 : 0.95) : f.ground ? 0 : f.vx * 0.985; f.vx += clamp(to - f.vx, -acc, acc); if (control && Math.abs(I.x) > 0.2 && (f.ground || f.jumped)) f.dir = Math.sign(I.x); }
    else if (f.ground && f.dodge <= 0) f.vx *= f.stun > 0 ? 0.93 : 0.84; else if (f.stun > 0) f.vx *= 0.992;
    // 重力与移动
    if (f.float > 0) { f.float--; g = 0; f.vy *= 0.8; if (I.y < -0.5 || I.held) f.float = Math.min(f.float, 4); }
    if (!f.ground) { const cap = control && I.y < -0.6 && f.vy < 3 ? FAST : f.stun > 0 ? 30 : FALL; f.vy = f.vy < -cap && !m ? f.vy + (-cap - f.vy) * 0.2 : Math.max(Math.min(f.vy, -cap), f.vy - g * TICK * (cap === FAST ? 1.7 : 1)); }
    if (f.ledge <= 0) { f.x += f.vx * TICK; f.y += f.vy * TICK; this.collide(f); }
    const B = this.stage.blast; if (Math.abs(f.x) > B.x || f.y < B.bottom || (f.y > B.top && f.stun > 0)) this.ko(f);
  }

  collide(f) {
    if (f.ground) { const p = f.ground; f.x += p.dx; f.y = p.y; f.vy = 0; f.jumps = 1; f.dash = 1; if (f.x < p.x0 - 0.3 || f.x > p.x1 + 0.3) { f.ground = null; } return; }
    const s = this.plats[0], h = f.h;
    if (f.y < s.y - 0.12 && f.y + h > -s.h && f.x > s.x0 - 0.4 && f.x < s.x1 + 0.4) {
      if (f.py + h <= -s.h + 0.05 && f.vy > 0) { f.y = -s.h - h; f.vy = f.stun > 0 ? -f.vy * 0.6 : 0; }
      else if (f.py < s.y - 0.12 || Math.abs(f.px) > s.x1 + 0.35) { const e = f.x > 0 ? 1 : -1; f.x = e * (s.x1 + 0.4); if (f.vx * e < 0) f.vx = f.stun > 0 ? -f.vx * 0.6 : 0; }
    }
    if (f.vy <= 0.01 || this.plats.some((p) => p.dy > 0)) for (const p of this.plats) {
      const top = p.y, was = p.y - p.dy; if (f.vy > p.dy * 60 + 0.01 || f.x < p.x0 - 0.25 || f.x > p.x1 + 0.25 || f.py < was - 0.02 || f.y > top) continue;
      if (!p.solid && (f.drop > 0 || (f.in.y < -0.6 && !f.busy && !f.move && f.dodge <= 0) || (f.stun > 0 && f.vy < -16))) continue;
      const v = -f.vy; f.y = top; if (f.stun > 0 && f.tumble && v > 13) { f.vy = v * 0.55; f.vx *= 0.8; this.event('bounce', { x: f.x, y: f.y, v }); break; }
      f.ground = p; f.vy = 0; f.jumps = 1; f.dash = 1; f.tumble = false; f.land = 8; if (f.move?.def.normal) f.move = null; if (v > 6) this.event('land', { i: f.i, x: f.x, y: f.y, v }); break;
    }
    // 抓边：从主平台边缘旁落下时自动抓住
    if (!f.ground && f.vy < 1 && f.ledgeWait <= 0 && !f.move && !f.busy && f.dodge <= 0 && f.in.y > -0.6) { const e = Math.sign(f.x), d = Math.abs(f.x) - s.x1; if (d > 0 && d < 1.05 && f.y > -2.5 && f.y < -0.5) { f.ledge = 180; f.ledgeSide = e; f.dir = -e; f.vx = f.vy = 0; f.inv = Math.max(f.inv, 14); this.event('ledge', { i: f.i, x: f.x, y: f.y }); } }
  }

  // 自由状态下响应按键
  act(f, speed) {
    const I = f.in, B = BTN; f.jumped = !f.ground && f.jumped;
    if (f.shield) {
      f.shieldT++; f.guard -= 0.28; f.vx *= 0.85; if (Math.abs(I.x) > 0.75 && f.shieldT > 10) { f.shield = false; this.roll(f, Math.sign(I.x)); return; }
      if (!(I.held & B.DEF) && f.shieldT > 6) { f.shield = false; } else if (f.guard <= 0) { f.shield = false; f.guard = 45; f.stun = f.dizzy = 105; this.event('break', { i: f.i, x: f.x, y: f.y + 1 }); return; } else if (!this.want(f, B.JUMP)) return; else { f.shield = false; f.buf[B.JUMP] = BUF; }
    }
    if (f.ult >= 100 && this.want(f, B.ULT)) { this.begin(f, 'ult', f.def.ult); f.ult = 0; f.ultTill = this.tick + 280; f.inv = Math.max(f.inv, 24); this.freeze = this.practice ? 0 : 30; this.event('ult', { i: f.i, name: f.def.ult.name }); return; }
    for (const k of [0, 1]) { const b = k ? B.S2 : B.S1; if (f.cd[k] <= 0 && this.want(f, b)) { this.skill(f, k); return; } }
    if (this.want(f, B.DEF)) { if (f.ground) { if (Math.abs(I.x) > 0.6) this.roll(f, Math.sign(I.x)); else { f.shield = true; f.shieldT = 0; f.vx *= 0.4; } return; }
      if (f.dash > 0) { f.dash = 0; const l = Math.hypot(I.x, I.y); f.dodgeDir = l > 0.3 ? [I.x / l, I.y / l] : [0, 0]; f.dodge = 19; f.dodgeAir = true; f.dodgeInv = true; f.vy = 0; this.event('dash', { i: f.i, x: f.x, y: f.y + 1 }); return; } }
    if (f.buf[B.JUMP] > 0) { if (f.ground && I.y < -0.6 && !f.ground.solid) { f.buf[B.JUMP] = 0; f.ground = null; f.drop = 14; f.y -= 0.05; f.vy = -4; return; }
      if (f.ground || f.jumps > 0) { f.buf[B.JUMP] = 0; const dbl = !f.ground; if (dbl) f.jumps--; f.ground = null; f.jumped = true; f.vy = f.def.jump * (dbl ? 0.94 : 1); if (dbl && Math.abs(I.x) > 0.3) f.vx = I.x * speed; this.event('jump', { i: f.i, x: f.x, y: f.y, dbl }); } }
    if (this.want(f, B.ATK)) { const up = I.y > 0.55 && I.y > Math.abs(I.x), dn = I.y < -0.55 && -I.y > Math.abs(I.x); if (Math.abs(I.x) > 0.3) f.dir = Math.sign(I.x); this.begin(f, up ? 'up' : f.ground ? (dn ? 'down' : 'jab1') : dn ? 'dive' : 'air'); }
    if (f.ground && !f.ground.solid && I.y < -0.85 && !f.move && Math.abs(I.x) < 0.45) { if ((f.dropHold = (f.dropHold || 0) + 1) > 9) { f.dropHold = 0; f.ground = null; f.drop = 14; } } else f.dropHold = 0;
  }
  roll(f, d) { f.dodge = 20; f.dodgeAir = false; f.dodgeInv = true; f.dodgeDir = [d, 0]; f.dir = -d; this.event('dash', { i: f.i, x: f.x, y: f.y + 0.5 }); }
  skill(f, k) { const s = f.def.skills[k]; if (Math.abs(f.in.x) > 0.3) f.dir = Math.sign(f.in.x); f.cd[k] = Math.round(s.cd * 60); this.begin(f, 's' + (k + 1), s); this.event('skill', { i: f.i, k, x: f.x, y: f.y }); }
  begin(f, key, def = f.def.kit[key]) { f.move = { key, def, t: 0, charge: 0, seen: new Map(), hit: false, mul: 1 }; f.shield = false; f.land = 0; if (def.normal || key === 'heavy') this.event('swing', { i: f.i, key }); }

  stepMove(f, g) {
    const m = f.move, d = m.def, I = f.in;
    if (d.charge && !m.go) { if (I.held & BTN.ATK && m.charge < d.charge) { m.charge++; return g; } m.go = true; m.mul = 1 + 0.55 * m.charge / d.charge; if (m.charge > 12) this.event('release', { i: f.i }); }
    m.t++; const t = m.t; if (d.safe && t < 22) f.inv = Math.max(f.inv, 2);
    if (d.lunge && t === 2 && f.ground) f.vx = f.dir * d.lunge; if (d.float) { f.vy *= 0.7; g = 0; }
    d.tick?.(this, f, t, m); if (f.move !== m) return g;
    for (let i = 0; d.hits && i < d.hits.length; i++) { const h = d.hits[i]; if (t < h.a || t > h.b) continue; const cx = f.x + f.dir * h.x, cy = f.y + h.y * f.def.size;
      for (const v of this.foes(f)) { const key = v.i * 8 + i, was = m.seen.get(key); if ((was !== undefined && (!h.re || t - was < h.re)) || (h.grab && m.held) || !this.body(v, cx, cy, h.r)) continue; const r = this.hurt(v, h, f, f.dir, { melee: true, mul: d.charge ? m.mul : 1, x: (cx + v.x) / 2, y: (cy + v.y + 1) / 2, cx: f.x }); if (r) { m.seen.set(key, t); if (r === 'hit') m.hit = true; } if (f.move !== m) return g; } }
    if (d.next && t >= d.link && f.buf[BTN.ATK] > 0) { f.buf[BTN.ATK] = 0; if (Math.abs(I.x) > 0.3) f.dir = Math.sign(I.x); this.begin(f, d.next); return g; }
    if (m.key === 'jab1' && t >= d.dur - 5 && I.held & BTN.ATK && f.ground) { this.begin(f, 'heavy'); return g; } // 按住攻击 = 蓄力重击
    if (d.normal && m.hit && t > d.hits[0]?.b && ((f.cd[0] <= 0 && f.buf[BTN.S1] > 0) || (f.cd[1] <= 0 && f.buf[BTN.S2] > 0) || (f.ult >= 100 && f.buf[BTN.ULT] > 0) || (f.buf[BTN.JUMP] > 0 && (f.ground || f.jumps > 0)))) { f.move = null; return g; } // 打中后可以接技能或跳跃
    if (t >= d.dur) f.move = null; return g;
  }

  push() { const L = this.fighters; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i], b = L[j]; if (a.busy || b.busy || !a.ground || !b.ground || a.dodge > 0 || b.dodge > 0) continue; const dx = b.x - a.x, w = 0.42 * (a.def.size + b.def.size), dy = Math.abs(a.y - b.y); if (dy < 1 && Math.abs(dx) < w) { const p = (w - Math.abs(dx)) * 0.12 * (dx < 0 ? -1 : 1 ); a.x -= p; b.x += p; } } }

  stepShots() {
    for (const s of this.shots) {
      if (s.dead) continue; s.px = s.x; s.py = s.y; const by = this.fighters[s.by]; s.t++; if (s.t >= s.life) { this.endShot(s); continue; }
      if (s.home && s.t > 14) { const v = this.nearest({ x: s.x, y: s.y, i: s.by }, 16); if (v) { const dx = v.x - s.x, dy = v.y + 0.9 - s.y, l = Math.hypot(dx, dy) || 1; s.vx += (dx / l * s.sp - s.vx) * s.home; s.vy += (dy / l * s.sp - s.vy) * s.home; } }
      s.vy -= s.grav * TICK; s.x += s.vx * TICK; s.y += s.vy * TICK; if (s.wave) s.y = s.y0 + Math.sin(s.t * 0.11) * s.wave; if (s.floor) { const y = this.floor(s.x, s.y) + 1.2; s.y += Math.max(-0.12, Math.min(0.12, y - s.y)); }
      const a = this.plats[0]; if (!s.ghost && !s.floor && s.y - s.r * 0.4 < a.y && s.y > -a.h && s.x > a.x0 && s.x < a.x1) { s.y = Math.max(s.y, 0); this.endShot(s); continue; }
      if (Math.abs(s.x) > this.stage.blast.x + 3 || s.y < this.stage.blast.bottom) { s.dead = true; continue; }
      for (const v of this.foes(by)) {
        const was = s.seen.get(v.i); if ((was !== undefined && (!s.re || s.t - was < s.re)) || !(this.body(v, s.x, s.y, s.r) || this.body(v, (s.x + s.px) / 2, (s.y + s.py) / 2, s.r))) continue;
        const r = this.hurt(v, s.h, by, Math.sign(s.vx) || 1, { x: (s.x + v.x) / 2, y: (s.y + v.y + 0.9) / 2, cx: s.x }); if (!r) continue; s.seen.set(v.i, s.t);
        if (r === 'parry' && !s.at && !s.ghost && s.kind !== 'tornado') { s.by = v.i; s.vx *= -1.25; s.vy *= -0.5; s.t = 0; s.seen.clear(); s.seen.set(v.i, 0); s.dir *= -1; break; } // 完美格挡会把飞行道具弹回去
        if (r === 'hit') { s.onHit?.(this, s, v); if (s.drag) { v.vx = s.vx * 0.95; v.vy = (s.y - v.y - 0.8) * 5 + 2; v.stun = Math.max(v.stun, 12); v.tumble = true; } }
        if (!s.pierce) { this.endShot(s); break; }
      }
    }
    this.shots = this.shots.filter((s) => !s.dead);
  }
  endShot(s) { s.dead = true; this.event('pop', { kind: s.kind, x: s.x, y: s.y, big: !!s.boom, r: s.boom?.r || s.r }); if (s.boom) this.blast(this.fighters[s.by], s.x, s.y, s.boom.r, s.boom.h, s.kind === 'dragon' ? 'fire' : ''); }
  stepZones() { for (const z of this.zones) { z.px = z.x; z.py = z.y; z.t++; z.run(this, z); } this.zones = this.zones.filter((z) => z.t < z.life); }

  stepPickups() {
    if (this.items && !this.practice && --this.nextItem <= 0 && this.pickups.length < 3) { this.nextItem = 480 + this.rand() * 420; const k = Object.keys(PICKUPS)[(this.rand() * 3) | 0]; const p = { id: this.nextId++, k, x: (this.rand() * 2 - 1) * (this.stage.half - 2), y: 12, t: 0 }; this.pickups.push(p); this.event('drop', { x: p.x, y: p.y }); }
    for (const p of this.pickups) { p.t++; const y = this.floor(p.x, p.y) + 0.65; p.y = Math.max(y, p.y - 0.075);
      for (const f of this.fighters) if (!f.busy && this.body(f, p.x, p.y, 0.55)) { p.dead = true; if (p.k === 'heal') f.pct = Math.max(0, f.pct - 35); else if (p.k === 'power') f.ult = Math.min(100, f.ult + 45); else f.haste = 480; this.event('pickup', { i: f.i, k: p.k, x: p.x, y: p.y }); break; } }
    this.pickups = this.pickups.filter((p) => !p.dead && p.t < 1100);
  }

  ko(f) {
    const by = f.last && this.tick - f.last.tick < 480 && f.last.by !== f.i ? this.fighters[f.last.by] : null; if (by) by.kos++; f.falls++; if (f.move?.held) f.move.held = null;
    this.event('ko', { i: f.i, by: by?.i ?? -1, x: clamp(f.x, -this.stage.blast.x, this.stage.blast.x), y: clamp(f.y, this.stage.blast.bottom, this.stage.blast.top), last: !this.practice && f.stocks <= 1 }); f.last = null; f.move = null;
    if (!this.practice && --f.stocks <= 0) this.eliminate(f); else f.respawn = this.practice ? 45 : 95;
  }
  eliminate(f) { f.out = true; f.move = null; f.rank = this.fighters.filter((q) => !q.out).length + 1; f.outAt = this.tick; this.event('out', { i: f.i }); }
  judge() {
    if (this.phase === 'fight') { this.time--; if (this.time > 0 && this.time <= 600 && this.time % 60 === 0) this.event('last', { n: this.time / 60 }); const live = this.fighters.filter((f) => !f.out); if (live.length <= 1 || this.time <= 0) { this.phase = 'over'; this.over = 130; live.sort((a, b) => b.stocks - a.stocks || a.pct - b.pct || b.kos - a.kos).forEach((f, i) => { f.rank = i + 1; }); this.event('end', { time: this.time <= 0, i: live[0]?.i ?? -1 }); } }
    else if (this.phase === 'over') { for (const f of this.fighters) f.inv = 10; if (--this.over <= 0) this.phase = 'done'; }
  }
  get ranking() { return [...this.fighters].sort((a, b) => a.rank - b.rank); }
}
