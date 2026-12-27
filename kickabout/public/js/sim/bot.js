// 电脑球员：抢点、逼抢、盯人、跑空位、带球、传球、射门。level 0 轻松 1 普通 2 高手，可以取小数
import { clampIn } from './pitch.js';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), wrap = (a) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2, STEP = 1 / 120;
const lerp3 = (l, a, b, c) => (l < 1 ? a + (b - a) * l : b + (c - b) * Math.min(1, l - 1));

// 真人越久没碰到球，电脑队友越想传给他：人多的时候谁都不会一直干看着
export const eager = (w, q) => clamp((w.t - (q.ballT || 0) - 4) * 0.16, 0, 2.4);
function toLine(px, py, ax, ay, bx, by) { const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1, t = clamp(((px - ax) * dx + (py - ay) * dy) / l, 0, 1); return [Math.hypot(px - ax - dx * t, py - ay - dy * t), t]; }
// 传球或射门路线有多通畅：0 被挡死，1 完全空
function lane(w, team, ax, ay, bx, by, wide = 0.12) { let free = 1; const D = Math.hypot(bx - ax, by - ay); for (const q of w.men) { if (q.team === team || q.off || q.gk) continue; const [d, t] = toLine(q.x + q.vx * 0.15, q.y + q.vy * 0.15, ax, ay, bx, by); if (t > 0.03) free = Math.min(free, clamp((d - 0.35) / (0.55 + D * t * wide), 0, 1)); } return free; }
const space = (w, m, x, y) => { let d = 9; for (const q of w.men) if (q.team !== m.team && !q.gk && !q.off) d = Math.min(d, Math.hypot(q.x - x, q.y - y)); return d; };
// 多久能截到球：沿着球的去向逐点试
export function reachTime(w, m) {
  const b = w.ball, v = Math.hypot(b.vx, b.vy), roll = b.z > 0.5 ? 0.4 : w.turf.roll + 0.3, o = { x: b.x, y: b.y }; let best = null;
  for (let t = 0; t <= 2.4; t += 0.15) {
    const s = v > 0 ? (v * Math.min(t, v / roll) - 0.5 * roll * Math.min(t, v / roll) ** 2) / v : 0; o.x = b.x + b.vx * s; o.y = b.y + b.vy * s; clampIn(w.pitch, o, 0.2);
    const z = b.z + b.vz * t - 4.9 * t * t, d = Math.hypot(o.x - m.x, o.y - m.y); if (d < 0.5 + 6 * w.turf.pace * t && (z < 1.3 || b.z < 0.5)) { best = { t: t + d * 0.01, x: o.x, y: o.y }; break; }
  }
  return best || { t: 2.5 + Math.hypot(o.x - m.x, o.y - m.y) / 6, x: o.x, y: o.y };
}

// ---- 阵型：按人数分成几条线，进攻时拉开、防守时收紧，整块随球移动；每人守着自己那一片，才不会挤成一团 ----
const LINES = { 1: [1], 2: [1, 1], 3: [1, 2], 4: [1, 1, 2], 5: [2, 2, 1], 6: [2, 3, 1], 7: [2, 3, 2], 8: [3, 3, 2], 9: [3, 4, 2], 10: [4, 4, 2] };
export function shape(w, team, has) {
  const S = (w.shapes ||= {}), old = S[team]; if (old && w.t >= old.t && w.t - old.t < 0.3 && old.has === has) return old.at;
  const men = w.men.filter((q) => q.team === team && !q.gk && !q.off), at = new Map(); if (!men.length) return at; const g = w.mine(men[0]), P = w.pitch, len = P.hx * 2, cy = P.cy || 0, half = P.hy - cy, lines = LINES[Math.min(10, men.length)], U = (q) => ((q.x - g.x) * g.nx + (q.y - g.y) * g.ny) / len;
  const uB = clamp(U(w.ball), 0, 1), vB = clamp((w.ball.y - cy) / half, -1, 1), back = has ? clamp(uB * 0.62 - 0.02, 0.14, 0.5) : clamp(uB * 0.5, 0.1, 0.4), front = has ? clamp(uB + 0.2, 0.55, 0.9) : clamp(uB + 0.04, 0.3, 0.66);
  // 谁站哪：先按前后分线，再在线内按左右排，跑动路线不交叉；原来在哪条线就尽量留在那条线
  const key = (q) => U(q) + (old?.line.get(q) ?? 0) * 0.3, order = men.slice().sort((a, b) => key(a) - key(b)), line = new Map(); let i = 0;
  lines.forEach((n, k) => { const a = lines.length > 1 ? k / (lines.length - 1) : 0.5, u = back + (front - back) * a, row = order.slice(i, (i += n)).sort((a, b) => a.y - b.y); row.forEach((q, j) => { const v = n > 1 ? (-1 + (2 * j) / (n - 1)) * (n > 2 ? 0.84 : 0.58) : vB * 0.35, y = cy + half * (has ? v : v * 0.66 + vB * 0.3); line.set(q, a); at.set(q, { x: g.x + g.nx * u * len, y }); }); });
  S[team] = { t: w.t, has, at, line }; return at;
}

export function think(w, m) {
  const B = m.brain, L = m.level ?? 1; m.pace = lerp3(L, 0.89, 0.95, 0.985); m.look = undefined;
  if (w.phase === 'goal') { if (m.team === w.scorer && w.lastGoal.by === m && B.party !== w.lastGoal) { B.party = w.lastGoal; w.celebrate(m, [1, 2, 4][Math.floor(w.rand() * 3)]); } else if (m.team === w.scorer && w.lastGoal.by && w.lastGoal.by !== m) move(m, w.lastGoal.by.x, w.lastGoal.by.y, 1.6); else { m.ix = m.iy = 0; } m.sprint = false; return; }
  if (w.phase !== 'play') return; if ((B.wait -= STEP) > 0) { if (B.tx !== undefined) move(m, B.tx, B.ty, B.near || 0.25); return; } B.wait = lerp3(L, 0.24, 0.15, 0.11) * (0.8 + w.rand() * 0.4); B.near = 0.25;
  m.sprint = false; const o = w.holder || w.owner;
  if (o === m) return attack(w, m, B, L); B.tx = undefined;
  if (w.passTo === m && !o) { const r = reachTime(w, m); go(m, B, r.x, r.y); m.sprint = r.t > 0.7; tryVolley(w, m, L); return; }
  const mates = w.men.filter((q) => q.team === m.team && !q.gk && !q.off), foes = w.men.filter((q) => q.team !== m.team && !q.gk && !q.off);
  if (o && o.team === m.team) return support(w, m, B, mates, foes, o);
  // 没有球权：最先到的去抢，其余回防盯人
  const mine = w.passTo?.team === m.team ? null : reachTime(w, m); if (!mine) return support(w, m, B, mates, foes, w.passTo);
  const quicker = mates.filter((q) => q !== m && reachTime(w, q).t < mine.t - (q.bot ? 0 : 0.35)).length, g = w.mine(m), hot = w.mode === 'ffa' ? Math.hypot(w.ball.x - g.x, w.ball.y - g.y) < 6 : false;
  if (quicker === 0 || hot) {
    if (w.mode === 'ffa' && !hot && !guardOk(w, m, g, L)) return go(m, B, g.x + g.nx * 1.4 + (w.ball.x - g.x) * 0.12, g.y + g.ny * 1.4 + (w.ball.y - g.y) * 0.12);
    if (!o) { go(m, B, mine.x, mine.y); m.sprint = mine.t > 0.5 && m.stam > 0.25; tryVolley(w, m, L); return; }
    const gx = g.x - o.x, gy = g.y - o.y, gl = Math.hypot(gx, gy) || 1, d = Math.hypot(m.x - o.x, m.y - o.y), side = ((m.x - o.x) * gx + (m.y - o.y) * gy) / gl; // 先抢到球与自家球门之间，再上抢
    if (d < 2.2 || side > 0.2) { go(m, B, w.ball.x + o.vx * 0.12, w.ball.y + o.vy * 0.12); B.near = 0.05; } else go(m, B, o.x + (gx / gl) * 1.8 + o.vx * 0.4, o.y + (gy / gl) * 1.8 + o.vy * 0.4);
    m.sprint = d > 3 && m.stam > 0.3; const bd = Math.hypot(w.ball.x - m.x, w.ball.y - m.y);
    if (bd < 1.25 && !w.holder && w.rand() < lerp3(L, 0.15, 0.22, 0.3)) w.poke(m); else if (bd < 2.1 && bd > 1.1 && !w.holder && side > -0.1 && w.rand() < lerp3(L, 0.015, 0.03, 0.05)) { m.ix = w.ball.x - m.x; m.iy = w.ball.y - m.y; w.slide(m); }
    return;
  }
  // 三人以上按区域防守：守住自己那一片，有人进来就站到他和自家球门之间
  if (mates.length > 2 && w.mode !== 'ffa') {
    const at = shape(w, m.team, false), p = { ...at.get(m) }, near = (q) => mates.reduce((a, z) => { const c = at.get(z), d = Math.hypot(c.x - q.x, c.y - q.y); return d < a[1] ? [z, d] : a; }, [null, 9e9]); let mark = null, md = 6;
    for (const q of foes) { if (q === o) continue; const [z, d] = near(q); if (z === m && d < md) { mark = q; md = d; } } if (mark) { const dx = g.x - mark.x, dy = g.y - mark.y, l = Math.hypot(dx, dy) || 1, k = 0.8; p.x += (mark.x + (dx / l) * 1.3 + mark.vx * 0.25 - p.x) * k; p.y += (mark.y + (dy / l) * 1.3 + mark.vy * 0.25 - p.y) * k; }
    clampIn(w.pitch, p, 0.8); go(m, B, p.x, p.y); m.sprint = Math.hypot(p.x - m.x, p.y - m.y) > 5 && m.stam > 0.4; return;
  }
  // 盯人：对手按威胁排序，各认领一个，站在他和自家球门之间
  const list = foes.filter((q) => q !== o).sort((a, b) => Math.hypot(a.x - g.x, a.y - g.y) - Math.hypot(b.x - g.x, b.y - g.y)), rest = mates.filter((q) => q.bot || q.auto), taken = new Set(); let mark = null;
  for (const q of list) { const c = rest.filter((z) => !taken.has(z)).sort((a, b) => Math.hypot(a.x - q.x, a.y - q.y) - Math.hypot(b.x - q.x, b.y - q.y))[0]; if (!c) break; taken.add(c); if (c === m) { mark = q; break; } }
  if (mark) { const k = 0.28; go(m, B, mark.x + (g.x - mark.x) * k + (w.ball.x - mark.x) * 0.12, mark.y + (g.y - mark.y) * k + (w.ball.y - mark.y) * 0.12); } else go(m, B, g.x + (w.ball.x - g.x) * 0.45, g.y + (w.ball.y - g.y) * 0.45);
  m.sprint = Math.hypot(B.tx - m.x, B.ty - m.y) > 5 && m.stam > 0.4;
}
const guardOk = (w, m, g, L) => { const b = w.ball, d = Math.hypot(b.x - m.x, b.y - m.y); return d < 5 + L || Math.min(...w.men.filter((q) => q !== m).map((q) => Math.hypot(q.x - b.x, q.y - b.y))) > d - 1; };
function go(m, B, x, y) { B.tx = x; B.ty = y; move(m, x, y, B.near || 0.25); }
function move(m, x, y, near = 0.25) { const dx = x - m.x, dy = y - m.y, d = Math.hypot(dx, dy); if (d < near) { m.ix = m.iy = 0; return; } const s = Math.min(1, d / 1.2 + 0.15); m.ix = (dx / d) * s; m.iy = (dy / d) * s; }

// 球从空中飞到门前：直接起脚或头球
function tryVolley(w, m, L) { const b = w.ball, g = w.ahead(m); if (b.z < 0.75 || !w.canKick(m) || !g || Math.hypot(g.x - m.x, g.y - m.y) > 11 || w.rand() > 0.35 + L * 0.25) return; const [x, y] = corner(w, m, g, L); w.shoot(m, x, y, 0.5 + w.rand() * 0.3, 0, 0, 0.05); }
function corner(w, m, g, L) { // 瞄离门将远的一侧
  const k = w.men.find((q) => q.gk && !q.off && q.team === g.side), t = k ? (k.x - g.x) * g.tx + (k.y - g.y) * g.ty : (w.rand() - 0.5) * 2, s = (t > 0 ? -1 : 1) * (w.rand() < 0.72 + L * 0.1 ? 1 : -1) * g.w * (0.35 + w.rand() * 0.5), x = g.x + g.tx * s - w.ball.x, y = g.y + g.ty * s - w.ball.y, l = Math.hypot(x, y); return [x / l, y / l];
}
function attack(w, m, B, L) {
  const b = w.ball, g = w.ahead(m), gx = g.x - m.x, gy = g.y - m.y, D = Math.hypot(gx, gy), gaze = Math.abs((gx * g.nx + gy * g.ny) / D), foes = w.men.filter((q) => q.team !== m.team && !q.gk && !q.off), press = Math.min(9, ...foes.map((q) => Math.hypot(q.x - m.x, q.y - m.y)));
  B.held = B.heldT === m.i && w.t - (B.at || 0) < 0.6 ? (B.held || 0) + (w.t - B.at) : 0; B.at = w.t; B.heldT = m.i;
  const open = lane(w, m.team, b.x, b.y, g.x, g.y, 0.05), range = 4.6 + w.pitch.hx * 0.45, err = lerp3(L, 0.07, 0.045, 0.028);
  if (w.canKick(m) && D < range && gaze > 0.35 && open > 0.4 && w.rand() < (D < 5 ? 0.6 : lerp3(L, 0.1, 0.14, 0.18) * (w.mode === 'ffa' || w.pitch.n < 3 ? 0.55 : 1)) * (0.5 + open * 0.5)) { const [x, y] = corner(w, m, g, L), c = D > 8 && w.rand() < 0.4 ? (w.rand() < 0.5 ? 1 : -1) * (0.4 + w.rand() * 0.6) : 0; w.shoot(m, x, y, clamp(0.35 + D * 0.035 + w.rand() * 0.25, 0.3, 1), c * -y, c * x, err); return; }
  // 传球：队友越靠前、越空、路线越通畅越好；在要球的人优先
  if (w.mode !== 'ffa' && w.canKick(m)) {
    let best = null, bs = -1; const here = -D * 0.11 + Math.min(4, press) * 0.42;
    for (const q of w.men) {
      if (q === m || q.team !== m.team || q.gk || q.off) continue; const d = Math.hypot(q.x - b.x, q.y - b.y); if (d < 3 || d > 24) continue; const free = lane(w, m.team, b.x, b.y, q.x, q.y), s = -Math.hypot(g.x - q.x, g.y - q.y) * 0.11 + Math.min(4, space(w, m, q.x, q.y)) * 0.42 + (free - 1) * 3.2 - here + (q.callT > 0 ? 2.6 : 0) + (q.bot ? 0 : 0.35 + eager(w, q)); if (s > bs) { bs = s; best = { q, free, d }; }
    }
    const need = press < 1.6 ? 0 : B.held < 0.7 ? 2.2 : 0.9; if (best && bs > need) { const q = best.q, dx = q.x - b.x, dy = q.y - b.y, l = Math.hypot(dx, dy); w.pass(m, dx / l, dy / l, best.free < 0.3 && l > 8 ? 0.4 : 0, q, 0.012 + err * 0.7); return; }
  }
  // 带球：朝球门走，绕开挡路的人；边上没空间就往里收
  let ax = 0, ay = 0, bs = -1e9; const base = Math.atan2(gy, gx);
  for (let i = -5; i <= 5; i++) { const a = base + i * 0.42, x = m.x + Math.cos(a) * 3.2, y = m.y + Math.sin(a) * 3.2, o = { x, y }; const wall = clampIn(w.pitch, o, 1) ? 1.4 : 0, s = Math.min(3.6, space(w, m, x, y)) * 0.75 - Math.abs(i) * 0.2 - wall - Math.abs(wrap(a - m.face)) * 0.16; let block = 0; for (const q of foes) { const [d] = toLine(q.x, q.y, m.x + Math.cos(a) * 0.4, m.y + Math.sin(a) * 0.4, x, y); if (d < 1) block += 1.3 * (1 - d); } if (s - block > bs) { bs = s - block; ax = x; ay = y; } }
  go(m, B, ax, ay); m.ix = (ax - m.x) / 3.2; m.iy = (ay - m.y) / 3.2; m.sprint = press > 3 && D > 9 && m.stam > 0.35;
}
function support(w, m, B, mates, foes, o) { // 跑空位：在接应范围里挑最空、路线最通的点
  if (w.mode === 'ffa') return; const g = w.ahead(m), own = w.mine(m), b = w.ball; if (B.spot && w.t - B.spotT < 0.55) { go(m, B, B.spot[0], B.spot[1]); return; }
  if (mates.length > 2) { // 在自己那一片里找空当；离球最近的两个人靠过去接应
    const at = shape(w, m.team, true), p0 = { ...at.get(m) }, rank = mates.filter((q) => q !== o).sort((a, c) => Math.hypot(at.get(a).x - b.x, at.get(a).y - b.y) - Math.hypot(at.get(c).x - b.x, at.get(c).y - b.y)).indexOf(m), D = Math.hypot(p0.x - b.x, p0.y - b.y);
    if (rank < 2 && D > 8) { p0.x += (b.x - p0.x) * (1 - 8 / D); p0.y += (b.y - p0.y) * (1 - 8 / D); } let bs = -1e9, spot = null;
    for (let i = 0; i < 9; i++) {
      const a = w.rand() * Math.PI * 2, r = i ? 1 + w.rand() * 3.2 : 0, p = { x: p0.x + Math.cos(a) * r, y: p0.y + Math.sin(a) * r }; clampIn(w.pitch, p, 1); const far = Math.hypot(p.x - b.x, p.y - b.y), crowd = Math.min(7, ...mates.filter((q) => q !== m).map((q) => Math.min(Math.hypot(q.x - p.x, q.y - p.y), q === o ? 9 : Math.hypot(at.get(q).x - p.x, at.get(q).y - p.y))));
      const s = Math.min(5, space(w, m, p.x, p.y)) * 0.6 + lane(w, m.team, b.x, b.y, p.x, p.y) * 2 + crowd * 0.5 - Math.max(0, 4.5 - far) - r * 0.12 - Math.hypot(p.x - m.x, p.y - m.y) * 0.05; if (s > bs) { bs = s; spot = [p.x, p.y]; }
    }
    B.spot = spot; B.spotT = w.t; go(m, B, spot[0], spot[1]); m.sprint = Math.hypot(spot[0] - m.x, spot[1] - m.y) > 5 && m.stam > 0.45; return;
  }
  const others = mates.filter((q) => q !== o).sort((a, c) => Math.hypot(a.x - own.x, a.y - own.y) - Math.hypot(c.x - own.x, c.y - own.y)), back = others[0] === m && others.length > 1; let bs = -1e9, spot = [m.x, m.y];
  for (let i = 0; i < 9; i++) {
    const a = w.rand() * Math.PI * 2, r = 4 + w.rand() * 7, p = back ? { x: b.x + (own.x - b.x) * (0.3 + w.rand() * 0.25), y: b.y + (w.rand() - 0.5) * 12 } : { x: b.x + Math.cos(a) * r + g.nx * -3.5, y: b.y + Math.sin(a) * r }; clampIn(w.pitch, p, 1.2);
    const crowd = Math.min(6, ...mates.filter((q) => q !== m).map((q) => Math.hypot(q.x - p.x, q.y - p.y))), s = Math.min(5, space(w, m, p.x, p.y)) * 0.6 + lane(w, m.team, b.x, b.y, p.x, p.y) * 2 + crowd * 0.45 - Math.hypot(p.x - m.x, p.y - m.y) * 0.16 - (back ? 0 : Math.hypot(p.x - g.x, p.y - g.y) * 0.1); if (s > bs) { bs = s; spot = [p.x, p.y]; }
  }
  B.spot = spot; B.spotT = w.t; go(m, B, spot[0], spot[1]); m.sprint = Math.hypot(spot[0] - m.x, spot[1] - m.y) > 4 && m.stam > 0.45;
}
