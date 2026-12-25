// 战斗规则。不依赖画面，每步 1/60 秒。
// mode: 'coop' 守卫基地  'ffa' 自由混战  'team' 红蓝对抗
import { W, H, EMPTY, BRICK, STEEL, WATER, BUSH, ICE, buildGrid } from './maps.js';

export const DT = 1 / 60;
export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // 上 右 下 左
export const FIRE = 1, DASH = 2;
export const ITEMS = {
  star: '火力升级', armor: '加厚装甲', shield: '无敌护盾', speed: '涡轮加速',
  freeze: '冻结敌人', bomb: '全场轰炸', shovel: '加固基地', life: '额外生命',
};
export const POOLS = {
  coop: ['star', 'star', 'armor', 'shield', 'speed', 'freeze', 'bomb', 'shovel', 'life'],
  team: ['star', 'star', 'armor', 'shield', 'speed', 'freeze', 'shovel'],
  ffa: ['star', 'star', 'armor', 'shield', 'speed', 'freeze'],
};
export const FOES = {
  basic: { speed: 8, hp: 1, shot: 34, reload: 1.1, score: 100 },
  fast: { speed: 15, hp: 1, shot: 40, reload: 1, score: 200 },
  power: { speed: 10, hp: 1, shot: 58, reload: 0.7, score: 300 },
  heavy: { speed: 7, hp: 4, shot: 40, reload: 0.9, score: 400 },
};
const SPAWN = {
  coop: [[40, 50], [56, 50], [34, 50], [62, 50], [28, 50], [68, 50], [22, 50], [74, 50]],
  ffa: [[2, 2], [94, 50], [94, 2], [2, 50], [32, 2], [64, 50], [64, 2], [32, 50]],
  team: [[[2, 14], [2, 38], [2, 6], [2, 46]], [[94, 14], [94, 38], [94, 6], [94, 46]]],
  foe: [[2, 2], [26, 2], [48, 2], [70, 2], [94, 2]],
};
const HALF = 1.99, RESPAWN = { coop: 2, ffa: 2, team: 3 };
const BOT_SPEED = [0.8, 0.92, 1];

export class Battle {
  constructor(map, { mode = 'ffa', players = [], time = 180, items = true, seed = 1, stage = 0, carry = {}, practice = false } = {}) {
    Object.assign(this, { map, mode, stage, practice, itemsOn: items, time, seed: seed >>> 0 || 1 });
    this.grid = buildGrid(map); this.version = 0; this.changed = [];
    this.tanks = []; this.bullets = []; this.items = []; this.bases = []; this.events = [];
    this.phase = practice ? 'fight' : 'count'; this.count = 3; this.t = 0; this.winner = null; this.over = 0;
    this.nextId = 1; this.itemTimer = 6; this.fort = [0, 0]; this.foeTimer = 0.5; this.foeFreeze = 0;
    this.#stamp();
    for (const p of players) this.add(p, carry[p.id]);
    const n = Math.max(1, players.length);
    this.foesLeft = mode === 'coop' && !practice ? 8 + stage * 3 + n * 3 : 0; this.foesTotal = this.foesLeft;
    this.foesMax = Math.min(12, 2 + n + (stage >> 1)); this.foeNo = 0;
    this.spots = this.#reachable();
  }

  // ---- 场地 ----
  rnd() { let s = this.seed = (this.seed + 0x6d2b79f5) >>> 0; s = Math.imul(s ^ (s >>> 15), s | 1); s ^= s + Math.imul(s ^ (s >>> 7), s | 61); return ((s ^ (s >>> 14)) >>> 0) / 4294967296; }
  pick(a) { return a[Math.floor(this.rnd() * a.length)]; }
  emit(t, o = {}) { this.events.push({ t, ...o }); }
  at(x, y) { return x < 0 || y < 0 || x >= W || y >= H ? STEEL : this.grid[y * W + x]; }
  set(x, y, k) { if (x < 0 || y < 0 || x >= W || y >= H || this.grid[y * W + x] === k) return; this.grid[y * W + x] = k; this.version++; this.changed.push(x, y); }
  #rect(x0, y0, x1, y1, k) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.set(x, y, k); }
  #wall(b, k) { // 基地四周两小格厚的围墙
    for (let y = b.y - 4; y < b.y + 4; y++) for (let x = b.x - 4; x < b.x + 4; x++) {
      if (Math.abs(x + 0.5 - b.x) < 2 && Math.abs(y + 0.5 - b.y) < 2) continue;
      if (x >= 0 && y >= 0 && x < W && y < H && !this.tanks.some((t) => t.alive && Math.abs(t.x - x - 0.5) < 2.5 && Math.abs(t.y - y - 0.5) < 2.5)) this.set(x, y, k);
    }
  }
  #stamp() {
    const clear = ([x, y]) => this.#rect(x - 2, y - 2, x + 1, y + 1, EMPTY);
    if (this.mode === 'coop') { SPAWN.coop.forEach(clear); SPAWN.foe.forEach(clear); this.bases = [{ team: 0, x: 48, y: 50, hp: 5, max: 5, safe: 0 }]; }
    else if (this.mode === 'team') { SPAWN.team.flat().forEach(clear); this.bases = [{ team: 0, x: 2, y: 26, hp: 10, max: 10, safe: 0 }, { team: 1, x: 94, y: 26, hp: 10, max: 10, safe: 0 }]; }
    else SPAWN.ffa.forEach(clear);
    for (const b of this.bases) { this.#rect(b.x - 4, b.y - 4, b.x + 3, b.y + 3, EMPTY); this.#wall(b, BRICK); }
    this.changed.length = 0;
  }
  // 从出生点出发（砖墙可以打穿）能走到的位置，用来放道具
  #reachable() {
    const s = this.mode === 'team' ? SPAWN.team[0][0] : SPAWN[this.mode][0], seen = new Set([s.join()]), q = [s];
    for (const [x, y] of q) for (const [dx, dy] of DIRS) {
      const n = [x + dx * 2, y + dy * 2], k = n.join(); if (seen.has(k) || !this.fits(n[0], n[1], true) || this.#onBase(n[0], n[1])) continue;
      seen.add(k); q.push(n);
    }
    return q;
  }
  #onBase(x, y) { return this.bases.some((b) => b.hp > 0 && Math.abs(b.x - x) < 3.95 && Math.abs(b.y - y) < 3.95); }
  fits(x, y, throughBrick = false) {
    if (x < 2 - 1e-6 || y < 2 - 1e-6 || x > W - 2 + 1e-6 || y > H - 2 + 1e-6) return false;
    for (let j = Math.floor(y - HALF); j <= Math.floor(y + HALF); j++) for (let i = Math.floor(x - HALF); i <= Math.floor(x + HALF); i++) {
      const k = this.at(i, j); if (k === STEEL || k === WATER || (k === BRICK && !throughBrick)) return false;
    }
    return true;
  }
  #free(t, x, y) {
    if (!this.fits(x, y) || this.#onBase(x, y)) return false;
    for (const o of this.tanks) { // 已经重叠时允许往外走，不会互相卡死
      if (o === t || !o.alive) continue;
      const ax = Math.abs(o.x - x), ay = Math.abs(o.y - y);
      if (ax < 3.9 && ay < 3.9 && ax + ay < Math.abs(o.x - t.x) + Math.abs(o.y - t.y)) return false;
    }
    return true;
  }

  // ---- 坦克 ----
  add(p, carry) {
    const used = new Set(this.tanks.filter((t) => t.kind === 'player').map((t) => t.slot)); let slot = 0; while (used.has(slot)) slot++;
    const team = this.mode === 'coop' ? 0 : this.mode === 'team' ? p.team ?? slot % 2 : 10 + slot;
    const t = {
      id: p.id, name: p.name || '', color: p.color ?? 0, bot: !!p.bot, auto: false, level: p.level ?? 1, kind: 'player', slot, team,
      x: 0, y: 0, px: 0, py: 0, dir: 0, want: -1, held: 0, edge: 0, alive: false, out: false, wait: 0, appear: 0, moving: false,
      hp: 1 + (carry?.armor || 0), star: carry?.star || 0, inv: 0, boost: 0, frozen: 0, reload: 0, dash: 0, dashCd: 0, slide: 0,
      lives: carry ? carry.lives : 5, kills: carry?.kills || 0, deaths: carry?.deaths || 0, score: carry?.score || 0, rank: 0,
    };
    this.tanks.push(t);
    if (this.mode === 'coop' && !this.practice && t.lives <= 0) t.out = true; else this.#spawn(t);
    return t;
  }
  get players() { return this.tanks.filter((t) => t.kind === 'player'); }
  carry() { return Object.fromEntries(this.players.map((t) => [t.id, { lives: Math.min(9, t.lives + 1), star: t.alive ? t.star : 0, armor: t.alive ? t.hp - 1 : 0, kills: t.kills, deaths: t.deaths, score: t.score }])); }
  leave(id) { const i = this.tanks.findIndex((t) => t.id === id); if (i >= 0) this.tanks.splice(i, 1); }
  #spawn(t) {
    const list = t.kind !== 'player' ? SPAWN.foe : this.mode === 'team' ? SPAWN.team[t.team] : SPAWN[this.mode];
    const near = (s, f) => Math.min(999, ...this.tanks.filter((o) => o !== t && o.alive && f(o)).map((o) => Math.max(Math.abs(o.x - s[0]), Math.abs(o.y - s[1]))));
    let open = list.filter((s) => near(s, () => true) >= 4); if (!open.length) return false;
    if (t.kind === 'player' && !t.deaths) open = open.includes(list[t.slot % list.length]) ? [list[t.slot % list.length]] : open;
    // 敌人随机出现；玩家选离对手最远的点
    const s = t.kind !== 'player' ? this.pick(open) : open.map((q) => [near(q, (o) => o.team !== t.team), q]).sort((a, b) => b[0] - a[0])[0][1];
    for (let j = -2; j < 2; j++) for (let i = -2; i < 2; i++) this.set(s[0] + i, s[1] + j, EMPTY);
    Object.assign(t, { x: s[0], y: s[1], px: s[0], py: s[1], alive: true, wait: 0, appear: t.kind === 'player' && !t.deaths ? 0 : 0.9, frozen: 0, boost: 0, dash: 0, dashCd: 0, slide: 0, reload: 0.2 });
    t.dir = this.mode === 'team' ? (t.team ? 3 : 1) : t.y < H / 2 ? 2 : 0;
    t.inv = t.kind === 'player' ? t.appear + 2.5 : t.appear;
    this.emit('spawn', { x: t.x, y: t.y, id: t.id }); return true;
  }
  #foe() {
    const s = this.stage, r = this.rnd(), kind = r < 0.14 + s * 0.04 ? 'heavy' : r < 0.32 + s * 0.06 ? 'power' : r < 0.55 + s * 0.07 ? 'fast' : 'basic', f = FOES[kind];
    const t = {
      id: 'e' + this.nextId++, name: '', color: 0, bot: true, auto: false, level: s < 3 ? 0 : 1, kind, slot: 0, team: 1, x: 0, y: 0, px: 0, py: 0, dir: 2, want: -1, held: 0, edge: 0,
      alive: false, out: false, wait: 0, appear: 0, moving: false, hp: f.hp, star: 0, inv: 0, boost: 0, frozen: 0, reload: 0, dash: 0, dashCd: 0, slide: 0, lives: 1, kills: 0, deaths: 0, score: 0, rank: 0,
      loot: this.itemsOn && this.foeNo % 4 === 3, prey: this.foeNo % 3 ? 'tank' : 'base',
    };
    this.tanks.push(t); if (!this.#spawn(t)) { this.tanks.pop(); return; }
    this.foeNo++; this.foesLeft--;
  }
  speedOf(t) {
    const v = t.kind === 'player' ? 13 * (t.bot || t.auto ? BOT_SPEED[t.level] : 1) : FOES[t.kind].speed;
    return v * (t.boost > 0 ? 1.45 : 1) * (t.dash > 0 ? 2.5 : 1);
  }
  #drive(t) {
    t.px = t.x; t.py = t.y; t.moving = false;
    for (const k of ['inv', 'boost', 'reload', 'dash', 'dashCd', 'slide', 'appear']) if (t[k] > 0) t[k] -= DT;
    if (t.appear > 0) { t.edge = 0; return; }
    if (t.frozen > 0) { t.frozen -= DT; t.edge = 0; return; }
    if (t.want >= 0) t.dir = t.want;
    if (t.edge & DASH && t.dashCd <= 0) { t.dash = 0.26; t.dashCd = 3.5; this.emit('dash', { x: t.x, y: t.y, dir: t.dir, id: t.id }); }
    const ice = this.at(Math.floor(t.x), Math.floor(t.y)) === ICE;
    if (t.want >= 0) t.slide = ice ? 0.45 : 0;
    if (t.want >= 0 || t.dash > 0 || (ice && t.slide > 0)) {
      const [dx, dy] = DIRS[t.dir], v = this.speedOf(t) * DT, a = dx ? 'y' : 'x', b = dx ? 'x' : 'y', s = dx || dy;
      // 转弯时自动对齐到半格，方便钻进通道
      const lane = Math.round(t[a] / 2) * 2, off = lane - t[a], put = (q, p) => (dx ? this.#free(t, q, p) : this.#free(t, p, q));
      if (off) { const n = Math.abs(off) <= v ? lane : t[a] + Math.sign(off) * v; if (put(t[b], n)) t[a] = n; }
      let n = t[b] + s * v; if (!put(n, t[a])) { n = Math.round(n); if ((n - t[b]) * s <= 0 || !put(n, t[a])) n = t[b]; }
      t.moving = n !== t[b]; t[b] = n;
    }
    if (t.edge & FIRE) t.tap = 0.2; else if (t.tap > 0) t.tap -= DT; // 装填中按下的开炮保留片刻，不会被吞掉
    if ((t.held & FIRE || t.tap > 0) && t.reload <= 0) { t.tap = 0; this.#shoot(t); }
    t.edge = 0;
  }
  #shoot(t) {
    const foe = FOES[t.kind], max = foe ? 1 : t.star >= 2 ? 3 : 2;
    if (this.bullets.filter((b) => b.owner === t.id).length >= max) return;
    const [dx, dy] = DIRS[t.dir], v = foe ? foe.shot : t.star >= 1 ? 56 : 42;
    t.reload = foe ? foe.reload : t.star >= 2 ? 0.28 : 0.42;
    const b = { id: this.nextId++, owner: t.id, team: t.team, color: t.color, kind: t.kind, x: t.x + dx * 1.6, y: t.y + dy * 1.6, dir: t.dir, v, pow: t.star >= 3 || t.kind === 'power' ? 2 : 1, dead: false };
    b.px = b.x; b.py = b.y; this.bullets.push(b); this.emit('shot', { x: t.x + dx * 2.2, y: t.y + dy * 2.2, dir: t.dir, id: t.id });
  }

  // ---- 炮弹 ----
  #fly(b) {
    b.px = b.x; b.py = b.y; const [dx, dy] = DIRS[b.dir]; b.x += dx * b.v * DT; b.y += dy * b.v * DT;
    if (b.x < 0 || b.y < 0 || b.x > W || b.y > H) { b.dead = true; this.emit('clink', { x: Math.max(0, Math.min(W, b.x)), y: Math.max(0, Math.min(H, b.y)), dir: b.dir }); return; }
    const cx = Math.floor(b.x + dx * 0.5), cy = Math.floor(b.y + dy * 0.5), side = dx ? [[0, Math.floor(b.y - 0.5) - cy], [0, Math.floor(b.y + 0.49) - cy]] : [[Math.floor(b.x - 0.5) - cx, 0], [Math.floor(b.x + 0.49) - cx, 0]];
    let hit = 0; for (const [i, j] of side) { const k = cx + i < 0 || cy + j < 0 || cx + i >= W || cy + j >= H ? 0 : this.at(cx + i, cy + j); if (k === BRICK || k === STEEL) hit = Math.max(hit, k); }
    if (hit) { // 一炮打掉一辆坦克宽、半格深的砖
      let broke = 0; const mid = Math.round(dx ? b.y : b.x), deep = b.pow > 1 ? 4 : 2;
      for (let d = 0; d < deep; d++) for (let s = -2; s < 2; s++) {
        const x = dx ? cx + dx * d : mid + s, y = dx ? mid + s : cy + dy * d, k = x < 0 || y < 0 || x >= W || y >= H ? 0 : this.at(x, y);
        if (k === BRICK || (k === STEEL && b.pow > 1 && b.kind === 'player' && d < 2)) { this.set(x, y, EMPTY); broke++; }
      }
      b.dead = true; this.emit(broke ? 'brick' : 'clink', { x: b.x, y: b.y, dir: b.dir }); return;
    }
    for (const s of this.bases) if (s.hp > 0 && Math.abs(s.x - b.x) < 2.2 && Math.abs(s.y - b.y) < 2.2) {
      b.dead = true; if (s.team === b.team || this.practice || this.phase !== 'fight') { this.emit('clink', { x: b.x, y: b.y, dir: b.dir }); return; }
      if (s.safe > 0) { this.emit('block', { x: b.x, y: b.y }); return; } // 挨打后有短暂保护，不会一瞬间被打光
      s.hp--; s.safe = this.mode === 'coop' ? 2 : 1; this.emit(s.hp ? 'basehit' : 'baseboom', { x: s.x, y: s.y, team: s.team }); return;
    }
    for (const t of this.tanks) if (t.alive && t.team !== b.team && Math.abs(t.x - b.x) < 2.2 && Math.abs(t.y - b.y) < 2.2) { b.dead = true; this.hurt(t, b.owner, b); return; }
  }
  hurt(t, by, b = t) {
    if (!t.alive || t.appear > 0) return;
    if (t.inv > 0) { this.emit('block', { x: b.x, y: b.y }); return; }
    if (--t.hp > 0) { this.emit('hit', { x: b.x, y: b.y, id: t.id }); return; }
    this.kill(t, by);
  }
  kill(t, by) {
    const k = this.tanks.find((o) => o.id === by);
    t.alive = false; t.hp = 1; t.star = 0; t.wait = RESPAWN[this.mode]; t.deaths++;
    this.emit('boom', { x: t.x, y: t.y, id: t.id, by, kind: t.kind, color: t.color, name: t.name });
    if (k && k !== t && !this.practice) { k.kills++; k.score += FOES[t.kind]?.score || 500; }
    if (t.kind !== 'player') { if (t.loot) this.#drop(); this.tanks.splice(this.tanks.indexOf(t), 1); return; }
    if (this.mode === 'coop' && !this.practice && --t.lives <= 0) { t.out = true; this.emit('out', { id: t.id, name: t.name }); }
  }

  // ---- 道具 ----
  #drop() {
    const ok = this.spots.filter(([x, y]) => this.fits(x, y) && !this.items.some((i) => Math.abs(i.x - x) + Math.abs(i.y - y) < 10) && !this.tanks.some((t) => t.alive && Math.abs(t.x - x) + Math.abs(t.y - y) < 8));
    if (!ok.length) return; const [x, y] = this.pick(ok), it = { id: this.nextId++, kind: this.pick(POOLS[this.mode]), x, y, life: 16 };
    this.items.push(it); this.emit('item', { x, y });
  }
  #take(t, it) {
    it.life = 0; if (!this.practice) t.score += 50; this.emit('pick', { x: t.x, y: t.y, kind: it.kind, id: t.id, name: t.name });
    const rivals = this.tanks.filter((o) => o.team !== t.team && o.alive);
    if (it.kind === 'star') t.star = Math.min(3, t.star + 1);
    else if (it.kind === 'armor') t.hp = Math.min(3, t.hp + 1);
    else if (it.kind === 'shield') t.inv = 8;
    else if (it.kind === 'speed') t.boost = 9;
    else if (it.kind === 'life') t.lives = Math.min(9, t.lives + 1);
    else if (it.kind === 'freeze') { for (const o of rivals) o.frozen = this.mode === 'coop' ? 6 : 2; this.emit('freeze', { team: t.team }); }
    else if (it.kind === 'bomb') for (const o of rivals) if (o.kind !== 'player') { o.inv = 0; o.hp = 1; this.hurt(o, t.id); }
    if (it.kind === 'shovel') { const b = this.bases.find((q) => q.team === t.team); if (b) { b.hp = Math.min(b.max, b.hp + 1); this.fort[t.team] = 18; this.#wall(b, STEEL); } }
  }

  // ---- 每步 ----
  step() {
    this.t += DT;
    if (this.phase === 'count') { const n = Math.ceil(this.count); this.count -= DT; if (this.count <= 0) { this.phase = 'fight'; this.emit('go'); } else if (Math.ceil(this.count) !== n || this.t <= DT * 1.5) this.emit('count', { n: Math.ceil(this.count) }); for (const t of this.tanks) { t.px = t.x; t.py = t.y; t.edge = 0; if (t.want >= 0) t.dir = t.want; } return; }
    if (this.phase === 'over') { this.over -= DT; if (this.over <= 0) this.phase = 'done'; }
    for (const t of [...this.tanks]) {
      if (t.alive) this.#drive(t);
      else if (!t.out && this.phase === 'fight' && (t.wait -= DT) <= 0) this.#spawn(t);
    }
    for (const b of this.bases) if (b.safe > 0) b.safe -= DT;
    for (const b of this.bullets) if (!b.dead) this.#fly(b);
    for (let i = 0; i < this.bullets.length; i++) for (let j = i + 1; j < this.bullets.length; j++) {
      const a = this.bullets[i], b = this.bullets[j];
      if (!a.dead && !b.dead && a.team !== b.team && Math.abs(a.x - b.x) < 1.1 && Math.abs(a.y - b.y) < 1.1) { a.dead = b.dead = true; this.emit('clink', { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, dir: a.dir }); }
    }
    this.bullets = this.bullets.filter((b) => !b.dead);
    for (const it of this.items) { it.life -= DT; for (const t of this.tanks) if (it.life > 0 && t.alive && t.kind === 'player' && Math.abs(t.x - it.x) < 3 && Math.abs(t.y - it.y) < 3) this.#take(t, it); }
    this.items = this.items.filter((i) => i.life > 0);
    if (this.phase !== 'fight') return;
    if (this.itemsOn && (this.itemTimer -= DT) <= 0) { this.itemTimer = this.mode === 'coop' ? 20 : 7; if (this.items.length < 4) this.#drop(); }
    this.fort.forEach((s, k) => { if (s > 0 && (this.fort[k] -= DT) <= 0) { const b = this.bases.find((q) => q.team === k); if (b?.hp > 0) this.#wall(b, BRICK); } });
    if (this.practice) return;
    if (this.mode === 'coop') this.#coop(); else this.#versus();
  }
  #coop() {
    const foes = this.tanks.filter((t) => t.team === 1).length;
    if (this.foesLeft > 0 && foes < this.foesMax && (this.foeTimer -= DT) <= 0) { this.foeTimer = Math.max(0.7, 1.9 - this.stage * 0.2); this.#foe(); }
    if (this.bases[0].hp <= 0 || this.players.every((t) => t.out)) this.#end(1); else if (!this.foesLeft && !foes) this.#end(0);
  }
  #versus() {
    this.time -= DT; const teams = [...new Set(this.players.map((t) => t.team))];
    if (this.mode === 'team') {
      const lost = this.bases.find((b) => b.hp <= 0); if (lost) return this.#end(1 - lost.team);
      if (teams.length < 2) return this.#end(teams[0] ?? -1);
      if (this.time > 0) return; const sum = (k) => this.players.filter((t) => t.team === k).reduce((s, t) => s + t.kills, 0), d = this.bases[0].hp - this.bases[1].hp || sum(0) - sum(1);
      return this.#end(d > 0 ? 0 : d < 0 ? 1 : -1);
    }
    if (this.time <= 0 || teams.length < 2) { const [a, b] = this.#order(); this.#end(!a || (b && a.kills === b.kills && a.deaths === b.deaths) ? -1 : a.team); }
  }
  #order() { return this.players.sort((a, b) => (this.mode === 'coop' ? b.score - a.score : b.kills - a.kills || a.deaths - b.deaths)); }
  #end(team) { // team：获胜的一方，-1 为平局
    this.phase = 'over'; this.over = 2.6; this.winner = team; let last = null;
    this.ranking = this.#order(); this.ranking.forEach((t, i) => { t.rank = last && last.kills === t.kills && last.deaths === t.deaths && this.mode === 'ffa' ? last.rank : i + 1; last = t; });
    this.emit('end', { team });
  }
}
