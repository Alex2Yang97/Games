// 自由玩法：搭话、打劫、目击者报警、钓鱼、置业、跳伞靶、运钞车，还有手机里的联系人。
import { clamp, angDiff } from './rng.js';
import { makeVehicle } from './vehicle.js';

const $z = (t) => ({ noodle: 6000, cafe: 7500, barber: 6500, mart: 9000, cloth: 11000, bar: 16000, club: 42000 }[t]);
export const TRADE = { noodle: '面馆', cafe: '咖啡馆', barber: '理发店', mart: '便利店', cloth: '服装店', bar: '酒吧', club: '俱乐部', house: '住宅' };
export const FISH = [ // 名字、最深处才有的水深、稀有度、重量范围、每公斤价钱、只在夜里
  ['沙丁鱼', 1.1, 30, 0.1, 0.4, 40], ['鲈鱼', 1.1, 22, 0.6, 3.5, 26], ['鲷鱼', 1.5, 16, 0.5, 3, 34], ['比目鱼', 3, 12, 0.8, 5, 30], ['马鲛鱼', 5, 10, 1.5, 9, 24], ['石斑鱼', 6, 6, 2, 18, 32], ['灯笼鱼', 5, 6, 0.3, 1.2, 260, 1], ['金枪鱼', 10, 3.5, 18, 95, 14], ['剑鱼', 14, 1.4, 60, 210, 12], ['旧皮靴', 0, 7, 0.6, 0.9, 0]];
const HELLO = [['今天潮气真重。', '晚上好像要下雨。', '你是老岑家的孩子吧？', '灯又亮了几盏，真好。', '别踩着鸽子。', '月牙滩的日落，看一次少一次。'], ['干嘛？', '我赶时间。', '别挡道。']], TIP = ['听说那边藏着一盏旧灯笼，你去看看。', '有渔民说，那片水底下沉着东西。'];
const PADS = [[-420, 1560, 7], [-44, 262, 8], [-1330, -640, 9], [-202, -985, 7], [-1300, 560, 8], [960, -300, 8]];
export class Free {
  constructor(G) {
    this.G = G; this.own = new Set(); this.bank = 0; this.day = null; this.calls = []; this.rod = null; this.catch = {}; this.jumps = {}; this.truckT = 70; this.still = 0; this.fans = 40; this.props = []; const seen = {};
    for (const q of G.w.rooms || []) { if (!$z(q.t)) continue; const n = seen[q.t] = (seen[q.t] || 0) + 1; if (q.t === 'club' ? n > 1 : n % 4 !== 1 || n > 9) continue; this.props.push({ id: q.id ?? q.bid, q, t: q.t, name: G.w.buildings[q.bid]?.name, price: $z(q.t) + (n >> 2) * 1500, pay: Math.round(($z(q.t) + (n >> 2) * 1500) * 0.09 / 10) * 10 }); }
    { /* 待售的住宅：每一片挑一栋，贵的在枫丘。买下来能在里面休息存档 */ const L = (G.w.rooms || []).filter((q) => q.t === 'house'), D = L.map((q) => [q.seed, q]).sort((a, b) => b[0] - a[0]), got = []; for (const [, q] of D) { if (got.length >= 10) break; if (got.some((o) => Math.hypot(o.x - q.x, o.z - q.z) < 520)) continue; got.push(q); const b = G.w.buildings[q.bid]; this.props.push({ id: q.id, q, t: 'house', price: Math.round((b.w * b.d * (b.h > 5 ? 85 : 62) + (b.zone === 'hill' ? 5200 : 0)) / 100) * 100, pay: 0 }); } }
    this.pads = PADS.map(([x, z, r], i) => ({ i, x, z, r, y: G.g.terrain(x, z) })).filter((p) => p.y > 0.3);
  }
  // ---- 目击者：没人看见就没人报警；看见的人要打几秒电话 ----
  crime(h, min = 0) {
    const G = this.G, P = G.police, m = G.me; if (G.noPolice) return; if (min || P.stars || h >= 2) { P.add(h, min); return; } for (const c of this.calls) { c.h += h; return; }
    let best = null, bd = 48; for (const p of G.people) { if (p === m || p.dead || p.down || p.kind === 'gang' || p.kind === 'cast' || p.kind === 'extra' && p.hands) continue; const d = Math.hypot(p.x - m.x, p.z - m.z); if (d > (p.cop ? 70 : bd) || Math.abs(p.y - m.y) > 12) continue; if (d > 5 && G.g.ray(p.x, p.y + 1.5, p.z, (m.x - p.x) / d, (m.y - p.y) / d, (m.z - p.z) / d, d - 1, true) < d - 1.2) continue; if (p.cop) { P.add(h, 0); return; } best = p; bd = d; }
    if (!best) for (const v of G.cars) if (v.driver?.npc && v !== m.car && Math.hypot(v.x - m.x, v.z - m.z) < 40) { best = v; break; } if (!best) return; this.calls.push({ p: best, h, t: best.c ? 6 : 4.5 }); if (!best.c && G.time - (this.callT || -99) > 20) { this.callT = G.time; G.emit('call', { x: best.x, y: best.y, z: best.z }); }
  }
  phones(dt) { for (const c of this.calls) { const p = c.p; if (p.dead || p.down || p.gone || p.robbed || p.c && p.hp <= 0) { c.off = true; continue; } if (!p.c) { const m = this.G.me; if (p.cower > 0) { if (m.aiming && Math.hypot(p.x - m.x, p.z - m.z) < 9 && (c.fear = (c.fear || 0) + dt) > 1.2) { c.off = true; p.phone = false; this.G.emit('hush'); } continue; } if (p.flee) { c.t -= dt * 0.6; if (c.t > 0) continue; } else { p.calling = 0.3; p.phone = true; } } if ((c.t -= dt) <= 0) { c.off = true; if (!p.c) p.phone = false; this.G.police.add(Math.max(c.h, 0.35)); } } if (this.calls.length) this.calls = this.calls.filter((c) => !c.off); }
  // ---- 每帧 ----
  update(dt) {
    const G = this.G, m = G.me; if (this.day === null) this.day = G.hour; const dh = (G.hour - this.day + 24) % 24; if (dh > 0 && dh < 6) this.bank = Math.min(this.income * 3, this.bank + this.income * dh / 24); this.day = G.hour; this.phones(dt); this.still = !m.car && (m.speed || 0) < 0.4 && !m.aiming ? this.still + dt : 0; if (this.rod) this.fishing(dt); this.sky(dt); this.trucks(dt);
  }
  get income() { return this.props.reduce((a, p) => a + (this.own.has(p.id) ? p.pay : 0), 0); }
  buy(id) { const G = this.G, p = this.props.find((q) => q.id === id); if (!p || this.own.has(id) || G.money < p.price) return false; G.earn(-p.price); this.own.add(id); G.emit('deed', { p }); G.save(); return true; }
  draw() { const n = Math.floor(this.bank); if (n < 1) return false; this.bank -= n; this.G.earn(n); return true; }
  here() { const q = this.G.me.room; return q ? this.props.find((p) => p.q === q) : null; }
  // ---- 提示：都排在正事后面 ----
  prompt(I) {
    const G = this.G, m = G.me; if (this.rod) { G.prompt = { key: 'E', text: this.rod.bite > 0 ? '提竿！' : '收竿' }; if (I.act) this.pull(); return; } if (G.prompt || m.down || m.swimming || G.missions.cur && G.missions.step?.fight) return;
    if (m.aiming && m.weapon) { let b = null, bd = 0.2; for (const p of G.people) { if (p.kind !== 'ped' || p.dead || p.down || p.post || p.robbed) continue; const dx = p.x - m.x, dz = p.z - m.z, d = Math.hypot(dx, dz); if (d > 7) continue; const a = Math.abs(angDiff(Math.atan2(I.dx, I.dz), Math.atan2(dx, dz))); if (a < bd) { bd = a; b = p; } } if (b) { b.cower = Math.max(b.cower || 0, 2.5); b.flee = null; b.idle = 0; if (Math.hypot(b.x - m.x, b.z - m.z) < 3.6) { G.prompt = { key: 'E', text: '打劫' }; if (I.act) this.mug(b); } } return; }
    if (this.still < 0.5) return; let b = null, bd = 2.3; for (const p of G.people) { if (p.kind !== 'ped' || p.dead || p.down || p.post || p.flee || p.cower > 0 || p.met || p.calling > 0) continue; const d = Math.hypot(p.x - m.x, p.z - m.z); if (d < bd) { bd = d; b = p; } } if (b) { G.prompt = { key: 'E', text: '打招呼' }; if (I.act) this.greet(b); return; }
    const w = this.water(); if (w) { G.prompt = { key: 'E', text: '钓鱼' }; if (I.act) { this.rod = { t: 0, bite: 0, wait: 3 + G.R() * 7, x: w.x, z: w.z, dep: w.dep, x0: m.x, z0: m.z }; m.yaw = Math.atan2(w.x - m.x, w.z - m.z); G.emit('cast'); } }
  }
  greet(p) { const G = this.G, m = G.me; p.met = true; p.idle = 5; p.mate = null; p.phone = false; p.face(Math.atan2(m.x - p.x, m.z - p.z), 1, 9); p.hail = 1.6; m.yaw = Math.atan2(p.x - m.x, p.z - m.z); m.hail = 1.4; const rude = p.nerve < 0.22, r = G.R(); G.stats.hellos = (G.stats.hellos || 0) + 1; if (!rude && r < 0.3) { const i = G.w.lanterns.map((l, k) => [Math.hypot(l.x - m.x, l.z - m.z), l, k]).filter((a) => !G.found.has(a[2])).sort((a, b) => a[0] - b[0])[0], c = G.life.chests.filter((k) => !G.life.got.has(k.i)).sort((a, b) => Math.hypot(a.x - m.x, a.z - m.z) - Math.hypot(b.x - m.x, b.z - m.z))[0], sea = c && (r < 0.12 || !i), t = sea ? c : i?.[1]; if (t) { G.waypoint = { x: t.x, z: t.z, y: Math.max(0, t.y || 0) }; G.lineT = 0; G.emit('say', { lines: [['路人', TIP[sea ? 1 : 0]]] }); return; } } const L = HELLO[rude ? 1 : 0]; G.emit('say', { lines: [['路人', L[Math.floor(G.R() * L.length)]]] }); }
  mug(p) { const G = this.G; p.robbed = true; p.cower = 1.2; G.earn(15 + Math.round(G.R() * G.R() * 160)); G.stats.mugs = (G.stats.mugs || 0) + 1; G.emit('mug', { x: p.x, y: p.y, z: p.z }); this.crime(0.8); }
  // ---- 钓鱼 ----
  water() { const G = this.G, m = G.me, s = Math.sin(m.yaw), c = Math.cos(m.yaw); if (m.room || m.y > 9 || !m.on) return null; for (const d of [5, 8, 11]) { const x = m.x + s * d, z = m.z + c * d, h = G.g.terrain(x, z); if (h < -1.2 && G.g.height(x, z, m.y + 0.5) < -0.5) return { x, z, dep: -h }; } return null; }
  fishing(dt) {
    const G = this.G, m = G.me, r = this.rod; r.t += dt; if (m.car || m.down || m.dead || m.aiming || Math.hypot(m.x - r.x0, m.z - r.z0) > 0.7) { this.rod = null; G.emit('goal', { text: null }); return; } if (r.bite > 0) { r.bite -= dt; if (r.bite <= 0) { r.wait = 3 + G.R() * 6; G.emit('slip'); } return; } if ((r.wait -= dt) < 0) { r.bite = 1.25; G.emit('bite', { x: r.x, z: r.z }); }
  }
  pull() { const G = this.G, r = this.rod; this.rod = null; if (!(r.bite > 0)) return; const night = G.hour < 5.5 || G.hour > 19, L = FISH.filter((f) => r.dep >= f[1] && (!f[6] || night)), T = L.reduce((a, f) => a + f[2], 0); let k = G.R() * T, f = L[0]; for (const q of L) { k -= q[2]; if (k <= 0) { f = q; break; } } const u = G.R(), kg = Math.round((f[3] + (f[4] - f[3]) * u * u) * 10) / 10, pay = Math.round(kg * f[5]), best = f[5] && kg > (this.catch[f[0]] || 0); if (best) this.catch[f[0]] = kg; if (pay) G.earn(pay); G.stats.fish = (G.stats.fish || 0) + 1; G.emit('caught', { n: f[0], kg, pay, best }); if (best) G.save(); }
  // ---- 跳伞靶：开伞后落在圈里，越近越值钱 ----
  sky() {
    const G = this.G, m = G.me; if (m.chute) { this.flew = true; let b = null, bd = 900; for (const p of this.pads) { const d = Math.hypot(p.x - m.x, p.z - m.z); if (d < bd) { bd = d; b = p; } } this.pad = b; return; } if (this.flew && (m.on || m.swimming)) { this.flew = false; const p = this.pad; this.pad = null; if (p && m.on) { const d = Math.hypot(p.x - m.x, p.z - m.z); if (d < p.r) { const pts = Math.round(100 * (1 - d / p.r)), was = this.jumps[p.i] || 0; this.jumps[p.i] = Math.max(was, pts); G.earn(150 + pts * 6 + (was ? 0 : 500)); G.emit('padhit', { pts, best: pts > was }); G.save(); } } }
  }
  // ---- 运钞车：每隔几分钟有一辆混在车流里 ----
  trucks(dt) {
    const G = this.G, t = this.truck; if (t) { const d = Math.hypot(t.x - G.me.x, t.z - G.me.z); if (t.gone || d > 300) { this.truck = null; this.truckT = 220; return; } if (t.hp < 52 && !t.open) { t.open = true; for (let i = 0; i < 6; i++) { const a = G.R() * 6.283; G.pickups.push({ x: t.x - t.fx * (t.hl + 0.8) + Math.cos(a) * 1.6, y: G.g.height(t.x, t.z, t.y + 1) + 0.2, z: t.z - t.fz * (t.hl + 0.8) + Math.sin(a) * 1.6, t: 0, k: 'cash', n: 380 + Math.floor(G.R() * 240) }); } G.police.add(2.2, 2); G.emit('vault', { x: t.x, y: t.y, z: t.z }); if (t.rails) G.traffic.derail(t, 'go'); if (t.ai) t.ai.panic = 30; } return; }
    if (G.missions.cur || G.police.stars || (this.truckT -= dt) > 0) return; this.truckT = 6; for (const v of G.cars) if (v.type === 'cube' && v.ai?.cruise && v.driver && !v.mine && v.hp === 100) { const d = Math.hypot(v.x - G.me.x, v.z - G.me.z); if (d > 50 && d < 150) { v.color = '#2f4438'; v.vault = true; v.tough = 2.6; this.truck = v; this.truckT = 240; G.emit('truck'); break; } }
  }
  // ---- 联系人 ----
  ask(k) {
    const G = this.G, m = G.me, P = G.police; if (k === 'car') { const t = G.street.ride, c = 100; if (G.money < c || m.car?.kind || m.room) return '现在送不过去'; const r = G.road(m.x, m.z); if (Math.hypot(r.x - m.x, r.z - m.z) > 90) return '附近没有路，车开不过来'; G.earn(-c); const v = makeVehicle(t?.type || 'mule', r.x + r.dx * 6, r.y + 0.3, r.z + r.dz * 6, r.h, t?.color); v.place(G.g); v.mine = true; G.cars.push(v); G.waypoint = { x: v.x, y: v.y, z: v.z }; return '车停在路边了，钥匙在车上。'; }
    if (k === 'cool') { const c = 400 * P.stars; if (!P.stars) return '现在没人找你。'; if (G.money < c || P.stars > 3) return P.stars > 3 ? '闹太大了，我也压不住。' : '钱不够'; G.earn(-c); P.clear(); return '警局那边打过招呼了，低调点。'; }
    if (k === 'soup') { if (m.hp >= 100) return '你气色不错，省着点。'; if (G.money < 45) return '钱不够'; G.earn(-45); m.hp = 100; G.emit('heal'); return '趁热吃，凉了就腥了。'; }
    if (k === 'cab') { const w = G.waypoint || G.target; if (!w || G.missions.step?.time || G.missions.step?.race !== undefined) return '先在地图上点一个目的地。'; if (P.stars) return '后面有警察，我可不敢接。'; if (m.car) return '你先下车。'; const d = Math.hypot(w.x - m.x, w.z - m.z), c = 15 + Math.round(d * 0.05); if (G.money < c) return '钱不够'; const r = G.road(w.x, w.z); G.earn(-c); G.teleport(r.x, r.z, r.y); m.yaw = r.h; G.emit('rode', { d }); return '到了，慢走。'; }
    return '';
  }
  dump() { return { own: [...this.own], bank: Math.round(this.bank), catch: this.catch, jumps: this.jumps }; }
  load(d) { if (!d) return; this.own = new Set((d.own || []).filter((i) => this.props.some((p) => p.id === i))); this.bank = clamp(+d.bank || 0, 0, 1e6); this.catch = d.catch || {}; this.jumps = d.jumps || {}; }
}
