// 普通住宅：独栋房子的一层都能进。客厅、厨房、卧室、浴室用同一套规则排出来，住户有作息，锁、敲门、翻东西和报警也在这里。
import { clamp } from './rng.js';
import { masses, STYLE } from './world.js';
import { Actor } from './actor.js';
import { makeLook } from '../render/looks.js';

const H = Math.PI / 2, FL = 0.35, FH = 2.9; // 门廊高出地面 0.35 米，层高和外墙的窗户一致
const CLOTH = [[0.36, 0.1, 0.07], [0.07, 0.18, 0.24], [0.14, 0.2, 0.1], [0.42, 0.27, 0.1], [0.22, 0.14, 0.28], [0.3, 0.29, 0.27], [0.1, 0.12, 0.2]], CAB = [[0.95, 0.93, 0.88], [0.3, 0.42, 0.38], [0.5, 0.3, 0.17], [0.24, 0.32, 0.42], [0.8, 0.66, 0.44]], DOOR = [[0.3, 0.07, 0.05], [0.07, 0.16, 0.19], [0.2, 0.1, 0.05], [0.05, 0.13, 0.08], [0.4, 0.26, 0.06]];
const WALLS = [[0.1, 214, 204, 186], [0.1, 190, 200, 196], [0.1, 206, 188, 160], [0.1, 186, 194, 178], [0.7, 196, 182, 158], [0.1, 204, 184, 174], [0.7, 178, 190, 194], [0.1, 220, 214, 204]];

// 外墙的窗位跟墙面材质算法一致：每 3 米一跨，窗占中间的 46%
function openings(b) {
  const W = b.w, n = Math.max(1, Math.floor(W / 3)), mw = W / n, dh = n % 2 ? 0.23 * mw + 0.12 : Math.min(0.27 * mw - 0.12, 0.85), o = [[-dh, dh, FL, 2.6, 1]];
  for (let i = 0; i < n; i++) { const x0 = (i + 0.27) * mw - W / 2, x1 = (i + 0.73) * mw - W / 2; if (x1 < -dh - 0.05 || x0 > dh + 0.05) o.push([x0, x1, 0.3 * FH, 0.78 * FH, 0]); } return o.sort((p, q) => p[0] - q[0]);
}
// 户型：在镜像坐标里写，客厅在左，厨房在右；后排是卧室和浴室，大房子多一间书房
function plan(hw, hd, r) {
  const m = r.chance(0.5) ? 1 : -1, I = [], S = [], P = [], L = [], cloth = r.pick(CLOTH), cloth2 = r.pick(CLOTH), cab = r.pick(CAB), o = { items: I, seats: S, parts: P, loot: L };
  const put = (t, x, z, rot = 0, y = 0, col) => { I.push({ t, x: m * x, z, rot: m * rot, y, col }); }, spot = (x, z, yaw) => ({ x: m * x, z, yaw: m * yaw }), loot = (k, x, z, yaw) => L.push({ k, ...spot(x, z, yaw) }), wall = (x0, x1, z0, z1, door) => P.push(m > 0 ? [x0, x1, z0, z1, door] : [-x1, -x0, z0, z1, door]);
  const bd = clamp(hd * 0.84, 3.7, 4.7), zp = -hd + bd, xb = hw - clamp(hw * 0.55, 2.6, 3.3), big = xb + hw > 7.4, xc = big ? (xb - hw) / 2 - 0.2 : xb, t = 0.06, gaps = [xc - 0.95, xb + 0.85]; if (big) gaps.push(xb - 0.95); gaps.sort((a, b) => a - b); o.bath = m > 0 ? [xb + t, hw, -hd, zp - t] : [-hw, -xb - t, -hd, zp - t];
  let x = -hw; for (const g of gaps) { wall(x, g - 0.48, zp - t, zp + t); wall(g - 0.48, g + 0.48, zp - t, zp + t, 1); x = g + 0.48; } wall(x, hw, zp - t, zp + t); wall(xb - t, xb + t, -hd, zp - t); if (big) wall(xc - t, xc + t, -hd, zp - t);
  // 客厅
  const tx = clamp(gaps[0] - 1.45, -hw + 1.3, -hw + 1.95), sz = Math.min(hd - 0.95, zp + 3.35), cz = (zp + 0.4 + sz) / 2 + 0.25; put('tv', tx, zp + t + 0.24); put('sofa', tx, sz, Math.PI, 0, cloth); put('ctable', tx, cz, 0); put('rug', tx, cz, 0, 0, r.pick(CLOTH).map((v) => v * 1.7)); put('flamp', tx > -hw + 1.7 ? -hw + 0.4 : tx + 1.3, sz - 0.1); { const k = r.chance(0.5) ? 'plant' : 'nstand'; if (tx > -hw + 1.7) put(k, -hw + 0.4, zp + 0.42, H); } if (hw > 5.6) put('wallshelf', -hw + 0.22, cz + 0.1, H); else put('art', -hw + 0.01, cz, H, 1.55);
  for (const k of [-0.42, 0.42]) S.push(spot(tx + k, sz - 0.1, Math.PI)); loot('tv', tx, zp + 1, Math.PI); o.guest = spot(-1.1, hd - 2, -2);
  // 隔断墙上的画、门边的绿植；大客厅中间放书架或者台球桌
  for (let i = 1, w0 = -hw + 3.4; i <= gaps.length; i++) { const a = Math.max(w0, gaps[i - 1] + 0.6), c = (gaps[i] ?? hw - 0.9) - 0.6; if (c - a < 1.1) continue; const mid = (a + c) / 2; if (c - a > 2.1 && r.chance(0.6)) { put('wallshelf', mid, zp + t + 0.2); } else put('art', mid, zp + t + 0.01, 0, 1.55); } put('plant', -1.35, hd - 0.32); if (hw > 6.4 && hd - zp > 5.4 && r.chance(0.5)) { put('pool', 0.3, zp + 2.15); put('pendant', 0.3, zp + 2.15, 0, 1.62, [0.08, 0.3, 0.12]); }
  // 厨房和餐桌
  const kz = zp + t + 1.28; put('kitchen', hw - 0.32, kz, -H, 0, cab); if (hd - zp > 4.2) put('icebox', hw - 0.36, kz + 1.6, -H); loot('kitchen', hw - 1.1, kz - 0.7, H); o.cook = spot(hw - 1.02, kz + 0.48, H); const dx = clamp(hw - 2.3, 1.85, 3.4), dz = hd - 1.45; put('table', dx, dz); for (const s of [1, -1]) { put('chair', dx, dz + s * 0.68, s > 0 ? Math.PI : 0); S.push(spot(dx, dz + s * 0.62, s > 0 ? Math.PI : 0)); } put('pendant', dx, dz, 0, 1.62, cloth2.map((v) => v * 1.6));
  // 浴室
  put('bath', hw - 0.9, -hd + 0.42); put('wc', hw - 0.38, -hd + 1.75, -H); put('basin', xb + t + 0.27, -hd + 1.55, H); loot('basin', xb + 1.15, -hd + 1.55, -H);
  // 卧室
  const R = xc - t, slim = R + hw < 4.6, bx = slim ? -hw + 0.86 : Math.min(-hw + 2.15, R - 2.5); put('bed', bx, -hd + 1.14); for (const s of slim ? [1] : [-1, 1]) put('nstand', bx + s * 1.1, -hd + 0.25); put('wardrobe', R - 0.33, -hd + 0.95, -H); put('art', bx, -hd + 0.01, 0, 1.62); put('rug', bx, -hd + 2.35, 0, 0, cloth2.map((v) => v * 1.7)); loot('wardrobe', R - 1.05, -hd + 1.15, H); loot('nstand', bx + 1.1, -hd + 0.95, Math.PI); o.bed = { ...spot(bx, -hd + 1.05, 0), y: 0.6 }; o.till = spot(bx, -hd + 2.75, Math.PI); if (r.chance(0.42)) { put('safe', -hw + 0.29, zp - 0.75, H); loot('safe', -hw + 1, zp - 0.75, -H); }
  if (big) { const L0 = xc + t, R0 = xb - t, c = (L0 + R0) / 2; put('desk', c, -hd + 0.42); put('chair', c, -hd + 0.98, Math.PI); S.push(spot(c, -hd + 0.96, Math.PI)); put('wallshelf', L0 + 0.22, -hd + 1.9, H); put('art', c, -hd + 0.01, 0, 1.75); put('plant', R0 - 0.35, -hd + 0.4); put('rug', c, -hd + 2.1, 0, 0, cloth.map((v) => v * 1.7)); loot('desk', c - 0.4, -hd + 1.35, Math.PI); }
  o.cur = r.pick(CLOTH).map((v) => v * 1.8 + 0.12); return o;
}
export function carveHome(b, terrain, r) {
  const M = masses(b)[0], W = b.w, D = b.d; if (W < 9.3 || D < 8.7 || M[5] < FH + 0.3) return null; const cs = Math.cos(b.rot), sn = Math.sin(b.rot), at = (x, z) => ({ x: b.x + x * cs + z * sn, z: b.z - x * sn + z * cs }), zb = D / 2, za = -D / 2 + 0.25, ea = -W / 2 + 0.25, eb = W / 2 - 0.25;
  for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) { const p = at(ea + (eb - ea) * i / 6, za + (zb - za) * j / 6); if (terrain(p.x, p.z) - b.y > FL - 0.04) return null; } let lo = 1e9, hi = -1e9; for (const z of [1.95, 2.6, 3.4]) for (const x of [-0.8, 0.8]) { const p = at(x, zb + z), h = terrain(p.x, p.z) - b.y; lo = Math.min(lo, h); hi = Math.max(hi, h); } if (lo < -0.75 || hi > 0.3) return null;
  const hw = (eb - ea) / 2, zi = zb - 0.24, hd = (zi - za) / 2, cz = (zi + za) / 2, P = at(0, cz), o = plan(hw, hd, r), w = (q) => { const p = at(q.x, cz + q.z); return { ...q, x: p.x, z: p.z, yaw: (q.yaw ?? q.rot ?? 0) + b.rot }; }, y = b.y + FL;
  const holes = openings(b), room = { bid: b.id, t: 'house', x: P.x, z: P.z, rot: b.rot, c: cs, s: sn, hw, hd, y, y1: b.y + FH - 0.14, gf: 0, ea, eb, za, zb, cx: 0, cz, dx: 0, holes, hole: [holes[0][0], holes[0][1], 2.6], parts: o.parts.map(([x0, x1, z0, z1, d]) => [x0, x1, z0 + cz, z1 + cz, d]), bath: [o.bath[0], o.bath[1], o.bath[2] + cz, o.bath[3] + cz], wall: r.pick(WALLS), leaf: r.pick(DOOR), steps: Math.max(1, Math.ceil((FL - lo) / 0.2) - 1), low: lo, seed: r(), money: 0, hit: [], panes: [] };
  room.items = o.items.map((i) => { const p = w(i); return { t: i.t, x: p.x, z: p.z, y: y + i.y, rot: p.yaw, col: i.col, lift: i.y || (i.t === 'rug' ? 0.01 : 0) }; }); for (const q of holes) if (!q[4]) { const p = at((q[0] + q[1]) / 2, zi - 0.03); room.items.push({ t: 'curtain', x: p.x, z: p.z, y: b.y + q[3] + 0.09, rot: b.rot + Math.PI, col: o.cur, lift: 2 }); }
  for (const k of ['till', 'cook', 'bed', 'guest']) room[k] = w(o[k]); room.wake = room.till; room.seats = o.seats.map(w); room.loot = o.loot.map(w); room.stand = []; room.door = at(0, zb); room.in = at(0, zb - 1.3); room.out = at(0, zb + 1.3); return room;
}
// 墙、门、窗、隔断、门廊和台阶的碰撞盒子；坐标都相对建筑中心
export function homeBoxes(b, q, B) {
  const W = b.w, D = b.d, M = masses(b)[0], lo = b.y - 6, zi = q.zb - 0.24; B(-W / 2, W / 2, -D / 2, D / 2, q.y1, b.y + M[5]); B(-W / 2, q.ea, -D / 2, D / 2, lo, q.y1); B(q.eb, W / 2, -D / 2, D / 2, lo, q.y1); B(q.ea, q.eb, -D / 2, q.za, lo, q.y1); B(q.ea, q.eb, q.za, q.zb, lo, q.y, { floor: 1 });
  let x = q.ea; for (const [x0, x1, y0, y1, door] of q.holes) { B(x, x0, zi, q.zb, lo, q.y1); if (door) { B(x0, -0.52, zi, q.zb, lo, q.y1); B(0.52, x1, zi, q.zb, lo, q.y1); q.bolt = B(-0.52, 0.52, zi, q.zb, q.y, q.y - 50, { bolt: q }); } else { B(x0, x1, zi, q.zb, lo, b.y + y0); const n = q.panes.length; q.panes.push({ x0, x1, y0, y1, win: 1 }); q.panes[n].box = B(x0, x1, zi, q.zb, b.y + y0, q.y1, { pane: n, room: q }); } x = x1; } B(x, q.eb, zi, q.zb, lo, q.y1);
  for (const [x0, x1, z0, z1, d] of q.parts) if (!d) B(x0, x1, z0, z1, q.y, q.y1); const pw = Math.min(4.4, W * 0.45) / 2; B(-pw, pw, D / 2, D / 2 + 1.85, lo, q.y); for (let i = 0; i < q.steps; i++) B(-1.1, 1.1, D / 2 + 1.85 + i * 0.3, D / 2 + 2.15 + i * 0.3, lo, q.y - (i + 1) * (FL - q.low) / (q.steps + 1));
}
function crowded(b, all) { // 邻居压进屋里或者堵住门口的不要
  const c = Math.cos(b.rot), s = Math.sin(b.rot); for (const o of all) { if (o === b || Math.hypot(o.x - b.x, o.z - b.z) > 30) continue; const C = Math.cos(o.rot), Z = Math.sin(o.rot), M = masses(o); for (let i = 0; i <= 6; i++) for (let j = 0; j <= 8; j++) { const x = (i / 6 - 0.5) * (j > 6 ? 2.4 : b.w), z = j > 6 ? b.d / 2 + (j - 6) * 1.6 : (j / 6 - 0.5) * b.d, dx = b.x + x * c + z * s - o.x, dz = b.z - x * s + z * c - o.z, u = dx * C - dz * Z, v = dx * Z + dz * C; for (const m of M) if (m[4] < 1 && Math.abs(u - m[0]) < m[2] / 2 + 0.1 && Math.abs(v - m[1]) < m[3] / 2 + 0.1) return true; } } return false;
}
// 房间清单接在店铺和大堂后面：每栋合适的独栋房子都开门
export function stockHomes(w, terrain, out, R) { for (const b of w.buildings) { if (b.style !== STYLE.HOUSE || b.kind || b.room) continue; if (crowded(b, w.buildings)) continue; const q = carveHome(b, terrain, R); if (!q) continue; q.id = out.length; b.room = q; out.push(q); } }

const FIND = { tv: ['抽屉里的零钱', 8, 45], kitchen: ['饼干罐里的钱', 10, 70], basin: ['一瓶止痛药', 0, 0], wardrobe: ['压在衣服底下的首饰', 40, 190], nstand: ['一块旧手表', 25, 110], desk: ['信封里的现金', 30, 150], safe: ['保险箱里的钱', 420, 1300] };
const NAME = { tv: '翻电视柜', kitchen: '翻橱柜', basin: '翻镜柜', wardrobe: '翻衣柜', nstand: '翻床头柜', desk: '翻书桌', safe: '撬保险箱' };
const HELLO = ['进来坐，鞋不用脱。', '你是老岑家的孩子吧？来，喝口水。', '门开着就是给人进的，坐。', '正好饭多煮了一碗。'], WHO = ['你是谁？出去！', '喂！这是我家！', '你怎么进来的？'], NO = ['不买东西。', '我们不认识你，别敲了。', '这会儿不方便。'], UP = ['谁？！谁在那儿！', '有贼！'], NIGHT = ['都几点了！明天再来。'], EMPTY = ['没有人应门。'];
export class Homes {
  constructor(G) { this.G = G; this.done = new Set(); this.busy = null; this.names = {}; }
  get mine() { return this.G.free.own; }
  forSale(q) { return this.G.free.props.find((p) => p.q === q); }
  fill(q) { // 天亮前睡觉，白天多半不在家，傍晚看电视、做饭、吃饭
    const G = this.G, h = G.hour, night = h >= 22.5 || h < 6.4, eve = h > 17.2 && !night, own = this.forSale(q); q.crew = []; q.lamp = 0.14; q.warn = null; q.met = false; if (own) { this.bolt(q, false); q.lamp = this.mine.has(q.id) ? 1 : 0.5; return; }
    const day = Math.floor(G.time / 720) + q.seed * 97, luck = (day * 0.7548 + q.seed * 31.7) % 1, n = night ? 1 + (q.seed > 0.5 ? 1 : 0) : luck < (eve ? 0.82 : 0.4) ? 1 + (luck < 0.3 ? 1 : 0) : 0, add = (s, o) => { const p = new Actor(s.x, q.y + (s.y || 0), s.z, s.yaw, makeLook(G.R, ''), 'ped'); Object.assign(p, { post: q, py: s.yaw, nerve: G.R(), pace: 1.2, home: q, ...o }); G.people.push(p); q.crew.push(p); return p; };
    if (night) { const c = q.c, s = q.s; for (let i = 0; i < n; i++) { const o = n > 1 ? (i ? 0.38 : -0.38) : 0; add({ ...q.bed, x: q.bed.x + o * c, z: q.bed.z - o * s }, { sleep: 1, fall: 1, back: true }); } } else if (n) { const L = q.seats.slice(), cook = eve && q.seed < 0.5 || h < 9; if (cook) add(q.cook, { act: 'cut' }); for (let i = q.crew.length; i < n; i++) add(L.splice(Math.floor(G.R() * L.length), 1)[0], { seat: true }); }
    if (n && !night) q.lamp = 1; this.bolt(q, night || !n); q.nice = q.seed * 7 % 1 < 0.6; q.guest = false;
  }
  bolt(q, on) { q.locked = on; if (q.bolt) q.bolt.y1 = on ? q.y + 2.2 : q.y - 50; }
  wake(q, by) { let woke = false; for (const p of q.crew || []) if (p.sleep && !p.dead) { p.sleep = 0; woke = true; p.y += 0.05; } if (woke) { q.lamp = 1; if (by) { this.say(this.G.R.pick(UP)); q.warn = 2.5; } } return woke; }
  say(t) { this.G.emit('say', { lines: [['住户', t]] }); }
  awake(q) { return (q.crew || []).filter((p) => !p.dead && !p.sleep && !p.down && !p.rag && p.post); }
  loud(x, z, r) { for (const q of this.G.indoor.on) if (q.t === 'house' && q.crew?.some((p) => p.sleep) && Math.hypot(q.x - x, q.z - z) < r) this.wake(q, Math.hypot(q.x - this.G.me.x, q.z - this.G.me.z) < 12); }
  react(q) { // 赶不走就动手或者报警
    const G = this.G, L = this.awake(q); q.warn = null; if (!L.length) return; q.hot = true; for (const p of L) if (p.nerve > 0.72 && !(G.me.weapon > 0)) { p.foe = G.me; p.brave = true; } else if (G.me.weapon > 0 && G.me.aiming) p.cower = 9; else p.flee = { x: G.me.x, z: G.me.z, t: 12 }; G.heat(1.1); G.emit('goal', { text: null });
  }
  update(q, dt) { // 玩家在屋里
    const G = this.G, m = G.me; if (this.forSale(q)) return; if (!q.hot && !q.guest) { const L = this.awake(q), armed = m.weapon > 0 && m.aiming; if (L.length && (armed || this.busy)) { this.react(q); return; } if (q.warn !== null) { if (L.length && (q.warn -= dt) < 0) this.react(q); } else if (L.length && !G.missions.cur) { q.warn = 7; this.say(G.R.pick(WHO)); } if (q.crew?.some((p) => p.sleep) && m.speed > 4.5) this.wake(q, 1); }
    const b = this.busy; if (b) { b.t -= dt; if (b.q !== q || Math.hypot(m.x - b.l.x, m.z - b.l.z) > 1.1 || m.down || m.aiming) { this.busy = null; return; } m.pat = 0.3; if (b.t > 0) return; this.busy = null; this.done.add(b.key); const [n, lo, hi] = FIND[b.l.k], pay = Math.round(lo + (hi - lo) * G.R() ** 1.6); G.stats.loot = (G.stats.loot || 0) + 1; if (pay) G.earn(pay); else m.hp = Math.min(100, m.hp + 25); G.emit('loot', { n, pay }); if (q.crew?.some((p) => p.sleep) && G.R() < (b.l.k === 'safe' ? 0.35 : 0.1)) this.wake(q, 1); }
  }
  leave(q) { q.warn = null; q.hot = false; if (this.busy?.q === q) this.busy = null; }
  prompt(I) { // 门口：敲门、撬锁、看房；屋里：翻东西、休息
    const G = this.G, m = G.me, q = m.room; if (G.prompt || m.aiming && m.weapon || m.down || G.cine.on) return false;
    if (q?.t === 'house') {
      const sale = this.forSale(q), own = this.mine.has(q.id); if (sale) { if (Math.hypot(q.till.x - m.x, q.till.z - m.z) > 1.5) return false; if (own) { G.prompt = { key: 'E', text: '休息并存档' }; if (I.act && !G.missions.cur) G.shop({ k: 'home' }); } else { G.prompt = { key: 'E', text: '买下这栋房子', extra: '$' + sale.price.toLocaleString('en-US') }; if (I.act && !G.free.buy(q.id)) G.emit('goal', { text: '钱不够' }); } return true; }
      if (this.busy) { G.prompt = { key: '…', text: NAME[this.busy.l.k] }; return true; } if (G.missions.cur || q.guest && this.awake(q).length) return false;
      for (const l of q.loot) { const key = q.id + ':' + l.k; if (this.done.has(key) || Math.hypot(l.x - m.x, l.z - m.z) > 0.8) continue; G.prompt = { key: 'E', text: NAME[l.k] }; if (I.act) { I.act = false; this.busy = { q, l, key, t: l.k === 'safe' ? 5 : 1.5 }; m.yaw = l.yaw; } return true; } return false;
    }
    if (q) return false; for (const r of G.indoor.on) { if (r.t !== 'house') continue; if (Math.hypot(r.out.x - m.x, r.out.z - m.z) > 1.25 || Math.abs(m.y - r.y) > 1.2) continue; if (this.forSale(r)) { if (!this.mine.has(r.id)) G.prompt = { key: '⌂', text: '出售中，进去看看', extra: '$' + this.forSale(r).price.toLocaleString('en-US') }; return true; } if (r.guest || G.missions.cur) return false;
      const pick = m.crouch > 0.5; if (pick && r.locked) { const t = this.pick?.q === r ? this.pick : null; G.prompt = { key: t ? '…' : 'E', text: '撬锁' }; if (t) { if ((t.t -= G.dt || 1 / 60) <= 0) { this.pick = null; this.bolt(r, false); G.emit('picked'); G.free.crime(0.35); } } else if (I.act) { I.act = false; this.pick = { q: r, t: 2.6 }; } return true; } this.pick = null; if (r.met) return false;
      G.prompt = { key: 'E', text: '敲门' }; if (I.act) { I.act = false; this.knock(r); } return true; } this.pick = null; return false;
  }
  knock(q) { const G = this.G; q.met = true; G.emit('knock', { x: q.door.x, y: q.y + 1.3, z: q.door.z }); G.later(1.5, () => { if (!q.crew) return; const L = this.awake(q); if (L.length) { if (q.nice && !G.police.stars && G.me.weapon === 0) { q.guest = true; this.bolt(q, false); this.say(G.R.pick(HELLO)); G.stats.hellos = (G.stats.hellos || 0) + 1; } else this.say(G.R.pick(NO)); } else if (q.crew.some((p) => p.sleep && !p.dead)) { this.wake(q); this.say(NIGHT[0]); } else G.emit('goal', { text: EMPTY[0] }); }); }
  dump() { return [...this.done]; }
  load(d) { this.done = new Set(d || []); }
}
export const LINES = [...HELLO, ...WHO, ...NO, ...UP, ...NIGHT, ...EMPTY]; export const TAKES = Object.values(FIND).map((f) => f[0]);
