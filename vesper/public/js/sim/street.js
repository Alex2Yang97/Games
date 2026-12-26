// 街头生活：偶遇、街区复灯、测速点、漂移区、改装和座驾。钱在这里有了去处。
import { Actor } from './actor.js';
import { makeVehicle } from './vehicle.js';
import { CARS } from './cars.js';
import { makeLook } from '../render/looks.js';
import { angDiff, clamp } from './rng.js';
import { IX } from './isle.js';

// 每个街区要凑够钱才能把灯笼重新挂起来；亮灯以后店铺开门，每天分一份灯油钱
export const DISTRICTS = [
  { id: 'beach', name: '月牙滩', x: -560, z: 1230, r: 330, cost: 1500, pay: 220, say: '“十年没见过这条街亮着了。”' },
  { id: 'old', name: '旧城', x: -640, z: 330, r: 420, cost: 4000, pay: 520, say: '“我奶奶哭了。她说跟小时候一模一样。”' },
  { id: 'port', name: '盐港', x: 1180, z: 800, r: 420, cost: 6000, pay: 760, say: '“夜班收工，总算看得见回家的路了。”' },
  { id: 'hill', name: '枫丘', x: 960, z: -520, r: 460, cost: 9000, pay: 1100, say: '“孩子们在数灯笼，数到一半睡着了。”' },
  { id: 'tower', name: '云塔区', x: 90, z: 440, r: 420, cost: 15000, pay: 1900, say: '“整栋楼的人都下来看灯了。”' },
  { id: 'dew', name: '露湾镇', x: IX - 1130, z: 20, r: 400, cost: 12000, pay: 1500, say: '“对岸的灯，原来真的能传过来。”' },
  { id: 'dawn', name: '日升城', x: IX + 1010, z: 420, r: 460, cost: 24000, pay: 3000, say: '“天亮之前，这是全岛最亮的地方。”' },
];
export const TUNE = [['eng', '引擎', [900, 2200, 4800]], ['grip', '轮胎和悬挂', [700, 1800, 3900]], ['tough', '加固车身', [600, 1500, 3200]]];
export const WANTED = [['hauler', 1800], ['cube', 1600], ['rhino', 2400], ['adagio', 1500], ['swallow', 4200], ['comet', 9000]];
const TRAPS = [[-1180, -640], [1000, -900], [300, -1180], [-1380, 60], [760, 420], [120, 900], [-330, 120], [1240, 300], [2700, -500], [IX + 1540, 580], [IX - 1290, 860], [IX - 100, -60], [IX + 1390, -700]], DRIFTS = [[-230, -960], [160, -320], [-860, 200], [1000, -480], [IX - 300, -640], [IX - 1090, 60], [IX + 1000, -460]];
export class Street {
  constructor(game) {
    const G = this.G = game; this.ev = null; this.wait = 70; this.lit = new Set(); this.kitty = 0; this.day = null; this.tune = {}; this.ride = null; this.sold = new Set(); this.stars = {}; this.last = null; this.zone = null;
    this.funds = DISTRICTS.map((d) => { const r = G.road(d.x, d.z), l = r.e.half + 1.6, x = r.cx - r.dz * l * r.side, z = r.cz + r.dx * l * r.side; return { ...d, k: 'fund', cx: d.x, cz: d.z, x, z, y: G.g.height(x, z, r.y + 1.5), r: 1.7, R: d.r }; });
    this.traps = TRAPS.map(([x, z], i) => { const p = G.road(x, z); return { id: 't' + i, k: 'trap', x: p.cx, z: p.cz, y: p.y, r: p.e.half + 3, best: [90, 130, 165].map((v) => Math.round(v * (p.e.type === 'highway' || p.e.zone === 'ring' ? 1.12 : 1) / 5) * 5) }; });
    this.drifts = DRIFTS.map(([x, z], i) => { const p = G.road(x, z); return { id: 'd' + i, k: 'driftz', x: p.cx, z: p.cz, y: p.y, r: 55, best: [250, 700, 1500] }; });
  }
  get garage() { return this.G.missions.done.has('s5') ? WANTED.filter(([t]) => !this.sold.has(t)) : []; }
  spec(v) { // 改装：在原车参数上叠一层，外形不变
    if (!v.c.wb || v.base) return; v.base = v.c; const q = this.tune[v.type]; if (!q) return; const c = v.c = Object.create(v.base); c.acc = v.base.acc * (1 + 0.11 * (q.eng || 0)); c.top = v.base.top * (1 + 0.055 * (q.eng || 0)); c.grip = v.base.grip * (1 + 0.07 * (q.grip || 0)); v.tough = 1 + 0.45 * (q.tough || 0); v.tuned = (q.eng || 0) + (q.grip || 0) + (q.tough || 0);
  }
  cost(type, k) { const t = TUNE.find((q) => q[0] === k), l = this.tune[type]?.[k] || 0; return t[2][l] === undefined ? null : Math.round(t[2][l] * (0.7 + Math.min(1.6, CARS[type].price / 6000)) / 50) * 50; }
  upgrade(k) { const G = this.G, v = G.me.car; if (!v) return false; const n = this.cost(v.type, k); if (n === null || G.money < n) return false; G.earn(-n); const q = this.tune[v.type] ||= {}; q[k] = (q[k] || 0) + 1; if (v.base) { v.c = v.base; v.base = null; } this.spec(v); if (this.ride?.type === v.type) this.own(v, true); G.emit('tuned'); G.save(); return true; }
  own(v, quiet) { this.ride = { type: v.type, color: v.color }; if (!quiet) this.G.emit('own', { v }); this.G.save(); }
  park() { // 座驾停在家门口
    const G = this.G; if (!this.ride || this.mine && !this.mine.gone && this.mine.hp > 0) return; const d = G.door('home'), p = G.road(d.x, d.z); if (Math.hypot(p.x - G.focus.x, p.z - G.focus.z) > 150 || !G.traffic.hidden(p.x, p.z, 40) && this.mine !== undefined) return; if (G.cars.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 4)) return; const v = makeVehicle(this.ride.type, p.x, p.y + 0.2, p.z, p.h, this.ride.color); v.place(G.g); v.mine = true; G.cars.push(v); this.mine = v; this.spec(v);
  }
  sell(v) { const q = this.garage.find(([t]) => t === v.type), G = this.G; if (!q || v.type === this.ride?.type && v === this.mine) return false; this.sold.add(q[0]); G.leave(true); v.gone = true; G.earn(q[1]); G.emit('sold', { n: this.sold.size, m: WANTED.length }); if (this.sold.size === WANTED.length) G.earn(8000); G.save(); return true; }
  fund(f) { const G = this.G; if (this.lit.has(f.id) || G.money < f.cost) return false; G.earn(-f.cost); this.lit.add(f.id); G.emit('relit', { f, n: this.lit.size, m: DISTRICTS.length }); G.save(); this.show(f); return true; }
  show(f) { // 一小段升降镜头，看着整条街亮起来
    const G = this.G, r = G.road(f.x, f.z), s = Math.sin(r.h), c = Math.cos(r.h), P = (d, h) => [r.cx + s * d, r.y + h, r.cz + c * d], dark = G.hour > 18.8 || G.hour < 4.5; G.cine.start({ at: { x: f.x, z: f.z, y: f.y, h: r.h }, me: [0, 0], cast: {}, turn: 0, mood: 'light', quiet: 1, hour: dark ? undefined : 19.4, shots: [{ abs: 1, a: P(-13, 2.2), b: P(-15, 3.4), ta: P(30, 5.5), tb: P(40, 7), fov: 46 }, { abs: 1, a: P(-18, 9), b: P(-30, 27), ta: P(60, 5), tb: P(90, 2), fov: 50 }] }, [['', '', { hold: 3.2 }], ['', f.say, { hold: 5 }]]);
  }
  get income() { return DISTRICTS.reduce((a, d) => a + (this.lit.has(d.id) ? d.pay : 0), 0); }
  marks() { return this.funds.filter((f) => !this.lit.has(f.id)); }
  rate(q, v) { const n = q.best.filter((b) => v >= b).length, was = this.stars[q.id] || 0; if (n > was) { this.stars[q.id] = n; this.G.earn((n - was) * 250); this.G.save(); } this.G.emit('rated', { k: q.k, v, n, was, next: q.best[n] }); }
  get medals() { return Object.values(this.stars).reduce((a, b) => a + b, 0); } get medalMax() { return (this.traps.length + this.drifts.length) * 3; }
  drop() { const e = this.ev; if (!e) return; this.ev = null; for (const a of e.ents) { a.pin = false; if (a.kind === 'gang' && !a.dead) a.gone = true; } if (this.G.car0) this.G.car0 = null; if (e.on) { this.G.target = null; this.G.timer = null; } if (e.car) e.car.mate = null; this.wait = 80 + this.G.R() * 60; }
  update(dt) {
    const G = this.G, m = G.me, M = G.missions, busy = M.cur || M.taxi || G.cine.on || G.fading || m.dead; if (this.day === null) this.day = G.hour; const dh = (G.hour - this.day + 24) % 24; if (dh > 0 && dh < 6) { this.kitty = Math.min(this.income * 3, this.kitty + this.income * dh / 24); } this.day = G.hour; if ((this.pt = (this.pt || 0) - dt) < 0) { this.pt = 1; this.park(); }
    const v = m.car; if (v && !v.kind && !M.cur) { for (const q of this.traps) { const d = Math.hypot(q.x - v.x, q.z - v.z); if (d < q.r && this.last !== q) { this.last = q; if (v.speed > 14) this.rate(q, Math.round(v.speed * 3.6)); } else if (d > q.r + 25 && this.last === q) this.last = null; } let z = null; for (const q of this.drifts) if (Math.hypot(q.x - v.x, q.z - v.z) < q.r) z = q; if (z !== this.zone) { if (this.zone && this.dz > 60) this.rate(this.zone, Math.round(this.dz)); this.zone = z; this.dz = 0; } if (z && !v.air && v.slip > 0.34 && v.speed > 8 && v.fwd() > 2) this.dz += dt * v.speed * 6; } else { this.zone = null; }
    const e = this.ev; if (busy) { if (e) this.drop(); return; } if (!e) { if ((this.wait -= dt) < 0 && !G.police.stars && !(v?.kind) && !M.retry) { this.wait = 12; this.spawn(); } return; } e.t += dt; this[e.k](e, dt);
  }
  person(x, z, y, kind = '') { const G = this.G, a = new Actor(x, G.g.height(x, z, y + 1), z, 0, makeLook(G.R, kind), kind === 'gang' ? 'gang' : 'extra'); a.pin = true; G.people.push(a); this.ev.ents.push(a); return a; }
  spawn() { // 前方看不见的人行道上发生点事
    const G = this.G, m = G.me; let p; for (let i = 0; i < 14; i++) { const a = G.R() * 6.283, d = 65 + G.R() * 55, q = G.road(m.x + Math.cos(a) * d, m.z + Math.sin(a) * d); if (q && q.e.zone === 'city' && Math.hypot(q.x - m.x, q.z - m.z) < 150 && Math.hypot(q.x - m.x, q.z - m.z) > 45 && G.traffic.hidden(q.x, q.z, 45)) { p = q; break; } } if (!p) return; const l = p.e.half + 1.6, x = p.cx - p.dz * l * p.side, z = p.cz + p.dx * l * p.side, K = ['snatch', 'ridealong', 'shake'], k = K[this.seq = ((this.seq ?? Math.floor(G.R() * 3)) + 1) % 3]; this.ev = { k, t: 0, ents: [], p, x, z, y: p.y }; const e = this.ev; e.a = this.person(x, z, p.y); if (k === 'snatch') { e.b = this.person(x + p.dx * 2, z + p.dz * 2, p.y, 'gang'); e.b.kind = 'extra'; e.b.hp = 60; } else if (k === 'shake') { for (let i = 0; i < 2 + Math.floor(G.R() * 2); i++) { const b = this.person(x + p.dx * (1.4 + i * 0.7) + p.dz * p.side * 0.8, z + p.dz * (1.4 + i * 0.7) - p.dx * p.side * 0.8, p.y, 'gang'); b.weapon = i ? 1 : 0; b.face(Math.atan2(x - b.x, z - b.z), 1, 1); } } else e.a.kneel = 1;
  }
  far(e) { const m = this.G.me; if (e.on || Math.hypot(e.x - m.x, e.z - m.z) < 190) return false; for (const a of e.ents) a.gone = true; this.drop(); return true; }
  begin(e, who, text, goal) { e.on = true; this.G.emit('event'); this.G.emit('say', { lines: [[who, text]] }); if (goal) this.G.emit('goal', { text: goal }); }
  win(e, who, text, pay) { const G = this.G; G.stats.helped = (G.stats.helped || 0) + 1; G.emit('say', { lines: [[who, text]] }); G.earn(pay); G.emit('helped', { pay }); this.drop(); G.emit('goal', { text: null }); }
  snatch(e, dt) { // 抢包：追上去撂倒他，把包还回去
    const G = this.G, m = G.me; if (this.far(e)) return; const b = e.b, a = e.a, d = Math.hypot(a.x - m.x, a.z - m.z); if (!e.on) { if (d < 34) { this.begin(e, '路人', '抢东西啦！我的包！', '追上抢包的人'); a.hands = 1; } return; } if (e.t > 2) a.hands = 0;
    if (e.bag) { G.target = { x: a.x, y: a.y, z: a.z }; if (d < 3 && Math.hypot(m.vx, m.vz) < 5) this.win(e, '路人', '里面有我给女儿扎的灯笼。太谢谢你了！', 260); return; } if (b.dead || b.down || b.hp < 45) { e.bag = true; b.hands = b.dead ? 0 : 1; b.wx = b.wz = 0; G.emit('grab'); G.emit('goal', { text: '把包还给失主' }); return; } G.target = b; const dx = b.x - m.x, dz = b.z - m.z, l = Math.hypot(dx, dz) || 1; if (l > 130) { G.emit('goal', { text: '人跟丢了' }); this.drop(); return; } if ((e.tn = (e.tn || 0) - dt) < 0) { e.tn = 1.2; e.dir = Math.atan2(dx, dz) + (G.R() - 0.5) * 0.9; } if (b.wall > 0) e.dir += 1.7 * dt * 4; b.wx = Math.sin(e.dir) * 5.7; b.wz = Math.cos(e.dir) * 5.7; b.face(e.dir, dt, 8);
  }
  ridealong(e, dt) { // 送伤者去医院
    const G = this.G, m = G.me; if (this.far(e)) return; const a = e.a, d = Math.hypot(a.x - m.x, a.z - m.z); if (e.car) { const h = G.door('hospital'); e.left -= dt; G.timer = e.left; if (e.car.hp <= 0 || m.car !== e.car && Math.hypot(m.x - e.car.x, m.z - e.car.z) > 30 || e.left < 0) { G.emit('goal', { text: '没赶上' }); this.drop(); return; } if (Math.hypot(e.car.x - e.h.x, e.car.z - e.h.z) < 10 && e.car.speed < 5) this.win(e, '路人', '救命之恩……回头我请你吃面！', 380 + Math.round(e.left * 3)); return; }
    if (!e.on) { if (d < 24) { this.begin(e, '路人', '帮帮我……脚崴了，能送我去医院吗？', '开车到路人身边'); G.target = { x: a.x, y: a.y, z: a.z }; } return; } if (d > 160 || a.dead) { this.drop(); return; } G.target = { x: a.x, y: a.y, z: a.z }; const v = m.car; if (v && !v.kind && d < 7 && v.speed < 1.5) { a.gone = true; const h = G.door('hospital'); e.h = G.road(h.x, h.z); e.car = v; v.mate = { look: a.look }; e.left = Math.hypot(e.h.x - v.x, e.h.z - v.z) / 9 + 35; G.target = e.h; G.emit('goal', { text: '送伤者去医院' }); G.emit('door', { x: v.x, y: v.y, z: v.z }); }
  }
  shake(e, dt) { // 收保护费：可以管，也可以路过
    const G = this.G, m = G.me; if (this.far(e)) return; const a = e.a, d = Math.hypot(a.x - m.x, a.z - m.z), L = e.ents.filter((q) => q.kind === 'gang' && !q.dead && !q.gone); if (!e.on) { a.hands = 1; for (const q of L) q.mad = false; if (d < 30) this.begin(e, '收账人', '灯油钱！这个月的，双倍。', '帮摊主赶走收账人'); return; } if (d > 170) { this.drop(); return; } G.count = L.length; if (L.length) { G.foes = L; G.target = L[0]; if (d < 13 && e.t > 1) for (const q of L) q.mad = q.told = true; return; } G.foes = null; G.count = 0; a.hands = 0; G.target = { x: a.x, y: a.y, z: a.z }; if (!e.said) { e.said = 1; G.emit('goal', { text: '去看看摊主' }); } if (a.dead) { this.drop(); return; } if (d < 3.4) this.win(e, '摊主', '你是老岑的儿子吧？眼睛一模一样。', 420);
  }
  dump() { return { lit: [...this.lit], kitty: Math.round(this.kitty), tune: this.tune, ride: this.ride, sold: [...this.sold], stars: this.stars }; }
  load(d) { if (!d) return; this.lit = new Set(d.lit); this.kitty = +d.kitty || 0; this.tune = d.tune || {}; this.ride = d.ride && CARS[d.ride.type] ? d.ride : null; this.sold = new Set(d.sold); this.stars = d.stars || {}; }
}
