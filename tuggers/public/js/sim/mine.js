// 规则：移动、钻岩、牵引绳、争抢、入坞、事件。不依赖画面，每步 1/60 秒
import { ORES } from './ores.js';
import { W, H, MAPS, START, place, rng, terrain } from './maps.js';

export const DT = 1 / 60, HOOK = 1, BOOST = 2;
export const POD = 1.7, REACH = 18, DOCK = 5.5, BOOST_CD = 2.6, FUSE = 4, TUG = 5, BLAST = 10, RUSH = 30;
const THRUST = 92, DRAG = 4, ORE_DRAG = 1.4, SHOT = 62, COL = W + 1;
export const STAGES = 5, STAGE_TIME = 80;
export const EVENTS = { shower: '陨石补给', comet: '彗星来了', dark: '灯灭了' };
export const quota = (stage, people) => Math.round((70 + stage * 17) * (0.5 + 0.5 * people));

const len = Math.hypot, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a)); // 从 a 转到 b 的最短角度
function segDist(px, py, ax, ay, bx, by) { const dx = bx - ax, dy = by - ay, t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1); return len(px - ax - dx * t, py - ay - dy * t); }

export class Mine {
  constructor(mapId, { mode = 'ffa', time = 150, seed = 1, players = [], practice = false, events = true, stage = 0, carry = null } = {}) {
    Object.assign(this, { mode, practice, stage, useEvents: events && !practice, t: 0, events: [], pods: [], ores: [], grubs: [], ranking: [], winner: -1, nextId: 1, dark: 0 });
    this.map = MAPS.find((m) => m.id === mapId) || MAPS[0]; this.rand = rng(seed);
    this.folds = mode === 'coop' ? 3 : mode === 'team' ? 2 : Math.max(2, players.length);
    Object.assign(this, terrain(this.map.id, mode, this.folds, this.rand)); this.dirty = new Set();
    this.docks = this.docks.map(([x, y], i) => ({ x, y, id: i, score: 0, r: mode === 'coop' ? DOCK + 1.5 : DOCK, owner: null }));
    this.time = mode === 'coop' ? STAGE_TIME : time; this.phase = practice ? 'play' : 'count'; this.clock = 3; this.rush = false;
    this.quota = mode === 'coop' ? quota(stage, Math.max(1, players.length)) : 0;
    this.deck = []; this.nextEvent = 18; this.scatter(); this.stock = this.worth();
    players.forEach((p, i) => this.add(p, i, carry?.[p.id]));
    if (mode === 'coop' && !practice) for (let i = 0; i < 1 + stage; i++) this.grubs.push({ id: 'g' + i, ...this.at(place(0.95, 1 + (i * Math.PI * 2) / (1 + stage))), vx: 0, vy: 0, a: 0, stun: 0, rest: 3, eat: 0, prey: null });
  }
  at([x, y]) { return { x, y }; }
  emit(t, o = {}) { this.events.push({ t, ...o }); }

  // ---- 布置 ----
  add(p, i = this.pods.length, earned = 0) {
    const dock = this.mode === 'coop' ? 0 : this.mode === 'team' ? p.team : i % this.docks.length, d = this.docks[dock];
    const mates = this.pods.filter((q) => q.dock === dock).length, out = Math.atan2(H / 2 - d.y, W / 2 - d.x), a = this.mode === 'coop' ? mates * 2.4 : out + (mates % 2 ? 1 : -1) * Math.ceil(mates / 2) * 0.7, away = mates || this.mode === 'coop' ? 4 : 0;
    const pod = { id: p.id, name: p.name || '', color: p.color ?? i, team: this.mode === 'ffa' ? dock : this.mode === 'coop' ? 0 : p.team, bot: !!p.bot, auto: false, level: p.level ?? 1, dock, x: d.x + Math.cos(a) * away, y: d.y + Math.sin(a) * away, vx: 0, vy: 0, a, ix: 0, iy: 0, held: 0, edge: 0, line: null, reload: 0, cd: 0, boost: 0, stun: 0, safe: 0, dig: 0, earned, hauls: 0, steals: 0, rank: 1 };
    if (this.mode === 'ffa') d.owner = pod.id; this.pods.push(pod); return pod;
  }
  leave(id) { const p = this.pods.find((q) => q.id === id); if (!p) return; this.pods = this.pods.filter((q) => q !== p); const d = this.docks[p.dock]; if (d.owner === id) d.owner = null; }
  spawn(kind, x, y, o = {}) {
    const def = ORES[kind], ore = { id: this.nextId++, kind, x, y, vx: 0, vy: 0, r: def.r, m: def.m, v: kind === 'geode' ? 1 + Math.floor(this.rand() * 12) : def.v, spin: this.rand() * 6.28, fuse: 0, last: null, fall: 0, moved: false, ...o };
    this.ores.push(ore); return ore;
  }
  free(x, y, r, gap = 1.2) { return this.docks.every((d) => len(d.x - x, d.y - y) > d.r + r + 5) && this.ores.every((o) => len(o.x - x, o.y - y) > o.r + r + gap); }
  ring(kind, lo, hi, opt) { // 一组对称的矿石
    for (let tries = 0; tries < 40; tries++) {
      const q = lo + this.rand() * (hi - lo), a = this.rand() * 6.28, all = Array.from({ length: this.folds }, (_, k) => place(q, START[this.mode] + a + (k * Math.PI * 2) / this.folds)), r = ORES[kind].r;
      if (!all.every(([x, y], i) => this.free(x, y, r) && all.every(([u, v], j) => i === j || len(u - x, v - y) > r * 2 + 1))) continue;
      const v = kind === 'geode' ? { v: 1 + Math.floor(this.rand() * 12) } : {}; for (const [x, y] of all) this.spawn(kind, x, y, { ...v, ...opt }); return true;
    }
    return false;
  }
  scatter() { // 每座船坞分到的份数随人数减少，总量大致不变；贵的靠近中央，合力赶工则相反
    const k = 8 / this.folds, far = this.mode === 'coop', n = (x) => Math.max(1, Math.round(x * k));
    if (far) for (let i = 0; i < 2; i++) this.ring('core', 0.75, 0.92); else if (this.folds > 4) this.spawn('core', W / 2, H / 2); else this.ring('core', 0.15, 0.35);
    for (const [kind, count, lo, hi] of [['ember', 1, 0.2, 0.6], ['geode', 1, 0.3, 0.85], ['prism', 2, 0.35, 0.9], ['bubble', 0.6, 0.3, 0.9], ['boom', 0.6, 0.3, 0.8], ['sand', 2.4, 0.4, 0.95]]) for (let i = n(count); i > 0; i--) this.ring(kind, far ? Math.max(0.35, 1.1 - hi) : lo, far ? 0.95 : hi);
  }
  worth() { return this.ores.reduce((s, o) => s + (o.kind === 'geode' ? 6 : o.v), 0); }

  // ---- 岩石 ----
  density(x, y) { const i = Math.round(y) * COL + Math.round(x); return this.rock[i] || 0; }
  dig(x, y, r, power) { // 削掉圆内的岩石，返回阻力 0–2.5
    let sum = 0, n = 0;
    for (let j = Math.max(0, Math.ceil(y - r)); j <= Math.min(H, y + r); j++) for (let i = Math.max(0, Math.ceil(x - r)); i <= Math.min(W, x + r); i++) {
      if ((i - x) ** 2 + (j - y) ** 2 > r * r) continue; n++; const k = j * COL + i, d = this.rock[k]; if (!d) continue;
      sum += d * (this.hard[k] ? 2.5 : 1); this.rock[k] = Math.max(0, d - power * (this.hard[k] ? 0.32 : 1)); this.dirty.add(k);
    }
    return n ? sum / n : 0;
  }
  heap(x, y, r) { // 陨石带来新的岩石
    for (let j = Math.max(1, Math.ceil(y - r)); j <= Math.min(H - 1, y + r); j++) for (let i = Math.max(1, Math.ceil(x - r)); i <= Math.min(W - 1, x + r); i++) {
      const d = clamp(r - len(i - x, j - y), 0, 1), k = j * COL + i; if (d > this.rock[k]) { this.rock[k] = d; this.dirty.add(k); }
    }
  }

  // ---- 牵引绳 ----
  cut(p, why) { if (!p.line) return; if (p.line.ore) this.emit('cut', { id: p.id, x: (p.x + p.line.ore.x) / 2, y: (p.y + p.line.ore.y) / 2, why }); p.line = null; p.reload = Math.max(p.reload, 0.35); }
  rival(p, q) { return p !== q && this.mode !== 'coop' && p.dock !== q.dock; }
  cast(p) {
    let best = null, low = 1e9; // 辅助瞄准：前方小范围内最近的目标
    const look = (o, cone, extra) => { const d = len(o.x - p.x, o.y - p.y); if (d > REACH + extra) return; const off = Math.abs(turn(p.a, Math.atan2(o.y - p.y, o.x - p.x))); if (off > cone + (extra + 0.6) / Math.max(2, d)) return; const s = d * 0.5 + off * 22; if (s < low) { low = s; best = o; } };
    for (const o of this.ores) if (!o.fall) look(o, 0.45, o.r); for (const q of this.pods) if (this.rival(p, q) && !q.safe) look(q, 0.24, POD); for (const g of this.grubs) look(g, 0.24, 2);
    const a = best ? Math.atan2(best.y - p.y, best.x - p.x) : p.a; p.line = { ore: null, x: p.x, y: p.y, dx: Math.cos(a), dy: Math.sin(a), left: REACH, len: 0 }; p.reload = 0.3; this.emit('cast', { id: p.id, x: p.x, y: p.y });
  }
  fly(p) { // 飞出去的绳头
    const l = p.line;
    for (let k = 0; k < 2; k++) {
      const s = (SHOT * DT) / 2; l.x += l.dx * s; l.y += l.dy * s; const d = this.density(l.x, l.y); l.left -= s * (d > 0.5 ? 2.5 : 1);
      const o = this.ores.find((q) => !q.fall && len(q.x - l.x, q.y - l.y) < q.r + 0.5);
      if (o) { l.ore = o; l.len = len(o.x - p.x, o.y - p.y); if (o.last && o.last !== p.id && this.pods.some((q) => q.line?.ore === o && this.rival(p, q))) p.steals++; o.last = p.id; o.moved = true; o.wild = false; if (o.kind === 'boom' && !o.fuse) o.fuse = FUSE; this.emit('grab', { id: p.id, kind: o.kind, x: o.x, y: o.y }); return; }
      const q = this.pods.find((r) => this.rival(p, r) && !r.safe && len(r.x - l.x, r.y - l.y) < POD + 0.4);
      if (q) { this.stun(q, 0.7, p); q.vx = -l.dx * 26; q.vy = -l.dy * 26; p.line = null; p.reload = 0.9; return; }
      const g = this.grubs.find((r) => len(r.x - l.x, r.y - l.y) < 2.4); if (g) { this.daze(g, 1.6); p.line = null; p.reload = 0.6; return; }
      if (l.left <= 0 || l.x < 0 || l.y < 0 || l.x > W || l.y > H) { p.line = null; p.reload = 0.35; this.emit('miss', { x: l.x, y: l.y }); return; }
    }
  }
  pull(p) { // 绳子绷紧时按质量分摊；多根绳子拉同一块矿就成了拔河
    const o = p.line?.ore; if (!o) return; const l = p.line, home = this.docks[p.dock], rest = len(home.x - p.x, home.y - p.y) < home.r && o.kind !== 'boom' ? 1 : o.r + POD + 3.6; // 进了自家船坞就把矿收进来
    l.len = Math.max(rest, l.len - 16 * DT / 2);
    let dx = o.x - p.x, dy = o.y - p.y; const d = len(dx, dy) || 1; dx /= d; dy /= d; l.tight = d > l.len - 0.2;
    if (d > l.len) { const over = Math.min(0.5, d - l.len), w = 1 + o.m; p.x += (dx * over * o.m) / w; p.y += (dy * over * o.m) / w; o.x -= (dx * over) / w; o.y -= (dy * over) / w; const v = (o.vx - p.vx) * dx + (o.vy - p.vy) * dy; if (v > 0) { const j = v / (1 + 1 / o.m); p.vx += j * dx; p.vy += j * dy; o.vx -= (j * dx) / o.m; o.vy -= (j * dy) / o.m; } }
    l.wear = this.pods.some((q) => q.line?.ore === o && this.rival(p, q)) ? (l.wear || 0) + DT / 2 : 0; // 和对手争同一块矿太久，绳子会绷断
    if (d > REACH + 8 || l.wear > TUG) { this.cut(p, 'snap'); if (l.wear > TUG) p.reload = 0.8 + this.rand(); }
  }
  stun(p, s, by) { if (p.safe > 0) return false; p.stun = s; p.safe = s + 1; p.boost = 0; this.cut(p, 'hit'); this.emit('stun', { id: p.id, by: by?.id, x: p.x, y: p.y }); return true; }
  daze(g, s) { g.stun = Math.max(g.stun, s); g.eat = 0; g.prey = null; this.emit('daze', { x: g.x, y: g.y }); }

  // ---- 每一步 ----
  step() {
    this.t += DT;
    if (this.phase === 'count') { const n = Math.ceil(this.clock); if (n !== this.said) { this.said = n; this.emit('count', { n }); } if ((this.clock -= DT) <= 0) { this.phase = 'play'; this.emit('go'); } for (const p of this.pods) p.edge = 0; return; }
    if (this.phase === 'done') return;
    if (this.phase === 'end') { if ((this.clock -= DT) <= 0) this.phase = 'done'; for (const p of this.pods) { p.ix = p.iy = p.edge = 0; } }
    else if (!this.practice) this.tickClock();
    for (const p of this.pods) this.movePod(p);
    for (let k = 0; k < 2; k++) for (const p of this.pods) this.pull(p);
    this.bump(); for (const g of this.grubs) this.moveGrub(g);
    for (const o of [...this.ores]) this.moveOre(o);
    if (this.dark > 0) this.dark -= DT;
    if (this.practice && this.worth() < this.stock * 0.5) this.shower();
  }
  tickClock() {
    this.time -= DT; this.nextEvent -= DT;
    if (!this.rush && this.time <= RUSH && this.mode !== 'coop') { this.rush = true; this.emit('rush'); }
    if (this.worth() < this.stock * 0.3 && !this.ores.some((o) => o.fall)) this.shower();
    if (this.useEvents && this.nextEvent <= 0 && this.time > 8) {
      if (!this.deck.length) this.deck = ['shower', 'comet', 'dark'].sort(() => this.rand() - 0.5); const k = this.deck.pop(); this.nextEvent = 24;
      if (k === 'shower') this.shower(); else if (k === 'dark') this.dark = 10; else for (let i = 0; i < 2; i++) this.spawn('comet', i ? W - 1 : 1, H * (i ? 0.72 : 0.28), { vx: i ? -17 : 17, vy: i ? -3 : 3, wild: true });
      this.emit('event', { kind: k });
    }
    const met = this.mode === 'coop' && this.docks[0].score >= this.quota;
    if (this.time <= 0 || met) this.finish(met);
  }
  shower() { const pool = ['prism', 'sand', 'ember', 'geode', 'prism', 'bubble', 'boom']; for (let i = Math.max(1, Math.round(9 / this.folds)); i > 0; i--) this.ring(pool[Math.floor(this.rand() * pool.length)], 0.15, 0.85, { fall: 1.3 }); }
  finish(met) {
    this.time = Math.max(0, this.time); this.phase = 'end'; this.clock = 2.6; const list = [...this.pods], score = (p) => (this.mode === 'ffa' ? this.docks[p.dock].score : p.earned);
    if (this.mode === 'team') { const [a, b] = this.docks.map((d) => d.score); this.winner = a === b ? -1 : a > b ? 0 : 1; }
    list.sort((a, b) => (this.mode === 'team' && a.team !== b.team && this.winner >= 0 ? (a.team === this.winner ? -1 : 1) : score(b) - score(a)));
    list.forEach((p, i) => { p.total = score(p); p.rank = i && list[i - 1].total === p.total ? list[i - 1].rank : i + 1; });
    if (this.mode === 'coop') this.winner = met ? 0 : 1; if (this.mode === 'ffa') this.winner = list.filter((p) => p.rank === 1).length === 1 ? list[0].dock : -1;
    this.ranking = list; this.emit('end', { won: met });
  }
  movePod(p) {
    for (const k of ['reload', 'cd', 'stun', 'safe', 'boost']) if (p[k] > 0) p[k] = Math.max(0, p[k] - DT);
    const mag = Math.min(1, len(p.ix, p.iy)), ok = !p.stun; if (ok && mag > 0.12) p.a = Math.atan2(p.iy, p.ix);
    if (ok && p.edge & HOOK) { if (p.line?.ore) { this.cut(p, 'drop'); p.reload = 0.2; } else if (!p.line && !p.reload) this.cast(p); }
    if (ok && p.edge & BOOST && !p.cd) { p.cd = BOOST_CD; p.boost = 0.26; this.emit('boost', { id: p.id, x: p.x, y: p.y, a: p.a }); } p.edge = 0;
    if (p.boost) { p.vx += (Math.cos(p.a) * 48 - p.vx) * 0.35; p.vy += (Math.sin(p.a) * 48 - p.vy) * 0.35; } else if (ok) { p.vx += Math.cos(p.a) * mag * (mag > 0.12) * THRUST * DT; p.vy += Math.sin(p.a) * mag * (mag > 0.12) * THRUST * DT; }
    p.dig = this.dig(p.x + Math.cos(p.a) * 0.6, p.y + Math.sin(p.a) * 0.6, POD + 0.8, (p.boost ? 30 : 8) * DT);
    const f = Math.exp(-(DRAG + p.dig * (p.boost ? 3 : 9)) * DT); p.vx *= f; p.vy *= f; p.x += p.vx * DT; p.y += p.vy * DT; this.fence(p, POD); if (p.line && !p.line.ore) this.fly(p);
  }
  fence(o, r) { if (o.x < r || o.x > W - r) { o.x = clamp(o.x, r, W - r); o.vx *= -0.4; } if (o.y < r || o.y > H - r) { o.y = clamp(o.y, r, H - r); o.vy *= -0.4; } }
  bump() { // 拖船相撞；冲刺能撞晕对手、冲断绳子
    for (const p of this.pods) for (const q of this.pods) {
      if (p === q) continue; const d = len(q.x - p.x, q.y - p.y) || 0.01, nx = (q.x - p.x) / d, ny = (q.y - p.y) / d;
      if (p.boost && this.rival(p, q)) {
        if (d < POD * 2 + 0.2) { if (this.stun(q, 1.1, p)) { q.vx = nx * 34; q.vy = ny * 34; p.boost = 0; } }
        else if (q.line?.ore && !q.safe && segDist(p.x, p.y, q.x, q.y, q.line.ore.x, q.line.ore.y) < POD) { this.cut(q, 'slice'); q.reload = 0.8; }
      }
      if (d < POD * 2) { const s = (POD * 2 - d) / 4; p.x -= nx * s; p.y -= ny * s; q.x += nx * s; q.y += ny * s; }
    }
    for (const p of this.pods) if (p.boost) for (const g of this.grubs) if (len(g.x - p.x, g.y - p.y) < 4) { this.daze(g, 5); g.vx = Math.cos(p.a) * 22; g.vy = Math.sin(p.a) * 22; }
  }
  moveOre(o) {
    o.spin += len(o.vx, o.vy) * DT * 0.12;
    if (o.fall) { if ((o.fall -= DT) <= 0) { o.fall = 0; this.heap(o.x, o.y, o.r + 2.6); this.dig(o.x, o.y, o.r + 0.6, 1); this.emit('land', { x: o.x, y: o.y }); } return; }
    if (o.wild) { o.x += o.vx * DT; o.y += o.vy * DT; this.dig(o.x, o.y, o.r + 0.5, 1); if (o.x < 0 || o.x > W) this.remove(o); return; }
    if (o.moved) {
      const f = Math.exp(-ORE_DRAG * DT); o.vx *= f; o.vy *= f; const v = len(o.vx, o.vy);
      if (v > 0.05) { const res = this.dig(o.x, o.y, o.r + 0.5, 12 * DT), g = Math.exp(-res * 3 * DT); o.vx *= g; o.vy *= g; o.x += o.vx * DT; o.y += o.vy * DT; this.fence(o, o.r); }
      for (const q of this.ores) if (q !== o && !q.fall) { const d = len(q.x - o.x, q.y - o.y) || 0.01, gap = o.r + q.r - d; if (gap > 0) { const s = Math.min(0.2, gap) * 0.5; q.moved = true; q.x += ((q.x - o.x) / d) * s; q.y += ((q.y - o.y) / d) * s; o.x -= ((q.x - o.x) / d) * s * 0.5; o.y -= ((q.y - o.y) / d) * s * 0.5; } }
    }
    if (o.fuse && (o.fuse -= DT) <= 0) return this.blast(o);
    if (this.phase !== 'play') return; const d = this.docks.find((k) => len(k.x - o.x, k.y - o.y) < k.r && (this.mode !== 'ffa' || k.owner)); if (d) this.bank(o, d);
  }
  remove(o) { this.ores = this.ores.filter((q) => q !== o); for (const p of this.pods) if (p.line?.ore === o) { p.line = null; p.reload = 0.15; } }
  bank(o, d) {
    if (o.kind === 'boom') { const loss = Math.min(d.score, 6); d.score -= loss; this.blast(o); this.emit('raid', { dock: d.id, by: o.last, loss, x: d.x, y: d.y }); return; }
    const v = o.v * (this.rush ? 2 : 1), p = this.pods.find((q) => q.id === o.last); d.score += v; if (p && p.dock === d.id) { p.earned += v; p.hauls++; }
    this.remove(o); this.emit('bank', { id: p?.id, dock: d.id, kind: o.kind, v, x: o.x, y: o.y });
  }
  blast(o) {
    this.remove(o); this.dig(o.x, o.y, BLAST * 0.8, 5); this.emit('blast', { x: o.x, y: o.y });
    for (const p of this.pods) { const d = len(p.x - o.x, p.y - o.y); if (d < BLAST && this.stun(p, 1.3, null)) { p.vx = ((p.x - o.x) / (d || 1)) * 40; p.vy = ((p.y - o.y) / (d || 1)) * 40; } }
    for (const q of this.ores) { const d = len(q.x - o.x, q.y - o.y) || 1; if (d < BLAST && !q.fall && !q.wild) { q.moved = true; q.vx += ((q.x - o.x) / d) * (22 / (1 + q.m)); q.vy += ((q.y - o.y) / d) * (22 / (1 + q.m)); if (q.kind === 'boom' && !q.fuse) q.fuse = 0.4; } }
    for (const g of this.grubs) if (len(g.x - o.x, g.y - o.y) < BLAST) this.daze(g, 6);
  }
  moveGrub(g) { // 噬矿虫在岩层里自由穿行，找最近的矿石啃
    g.stun = Math.max(0, g.stun - DT); g.rest = Math.max(0, g.rest - DT); const f = Math.exp(-3 * DT); g.vx *= f; g.vy *= f;
    if (!g.stun && !g.rest && this.phase === 'play') {
      if (!this.ores.includes(g.prey)) { g.eat = 0; g.prey = this.ores.filter((o) => !['core', 'boom', 'comet'].includes(o.kind) && !o.fall && !this.grubs.some((q) => q.prey === o)).sort((a, b) => len(a.x - g.x, a.y - g.y) - len(b.x - g.x, b.y - g.y))[0] || null; }
      const o = g.prey; if (o) { const d = len(o.x - g.x, o.y - g.y) || 1; g.a += turn(g.a, Math.atan2(o.y - g.y, o.x - g.x)) * 0.08; if (d > o.r + 1.4) { g.vx += Math.cos(g.a) * 26 * DT; g.vy += Math.sin(g.a) * 26 * DT; } else if ((g.eat += DT) > 2.6) { this.emit('eaten', { x: o.x, y: o.y, kind: o.kind }); this.remove(o); g.prey = null; g.eat = 0; g.rest = 3.5; } }
    }
    g.x += g.vx * DT; g.y += g.vy * DT; this.fence(g, 2);
  }
  carry() { return Object.fromEntries(this.pods.map((p) => [p.id, p.earned])); }
}
