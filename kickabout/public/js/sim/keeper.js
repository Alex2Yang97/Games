// 电脑门将：封角度、扑救、没收、手抛球
import { R, G } from './ball.js';
import { OUT } from './gait.js';
import { eager } from './bot.js';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function keep(w, m) {
  const g = w.mine(m), b = w.ball, B = m.brain, local = (x, y) => [(x - g.x) * g.tx + (y - g.y) * g.ty, (x - g.x) * g.nx + (y - g.y) * g.ny];
  const go = (t, n, k = 5) => { const x = g.x + g.tx * t + g.nx * n - m.x, y = g.y + g.ty * t + g.ny * n - m.y, l = Math.hypot(x, y), s = Math.min(1, l * k * 0.3); m.ix = l > 0.05 ? (x / l) * s : 0; m.iy = l > 0.05 ? (y / l) * s : 0; };
  m.pace = 0.85; m.sprint = false;
  if (w.holder === m && OUT[m.act]) { // 摆臂，到出手点球才离手
    const q = B.to; m.ix = m.iy = 0; m.look = Math.atan2(q.y - m.y, q.x - m.x); if (m.at < OUT[m.act]) return; w.holder = null; B.hold = 0; b.vx = b.vy = b.vz = 0; const dx = q.x - m.x, dy = q.y - m.y, l = Math.hypot(dx, dy) || 1; w.send(m, dx / l, dy / l, m.act === 'throw' ? 0.4 : 0, q); m.lost = 1; return;
  }
  if (w.holder === m) { // 拿着球：看一眼，抛给最空的队友
    m.ix = m.iy = 0; m.look = Math.atan2(g.ny, g.nx); if (m.act !== 'hold' && m.act !== 'dive') w.act(m, 'hold'); B.hold = (B.hold || 0) + 1 / 120; if (B.hold < 1) return;
    const block = (q) => Math.min(9, ...w.men.filter((z) => z.team !== m.team && !z.off).map((z) => { const ex = q.x - m.x, ey = q.y - m.y, k = clamp(((z.x - m.x) * ex + (z.y - m.y) * ey) / (ex * ex + ey * ey || 1), 0, 1); return Math.hypot(z.x - m.x - ex * k, z.y - m.y - ey * k); })); // 对手离这条传球路线多近
    let best = null, bs = -1e9; for (const q of w.men) { if (q.team !== m.team || q.gk || q.off) continue; const foe = Math.min(9, ...w.men.filter((z) => z.team !== m.team && !z.off).map((z) => Math.hypot(z.x - q.x, z.y - q.y))), s = foe + (q.bot ? 0 : 1.5 + eager(w, q)) + (q.callT > 0 ? 4 : 0) - Math.hypot(q.x - m.x, q.y - m.y) * 0.08 + Math.min(1.6, block(q)) * 2; if (s > bs) { bs = s; best = q; } }
    if (!best) return; const shut = block(best) < 1.1; if (shut && B.hold < 3.2) return; // 路线被挡就先等等，实在等不到就抛高球越过去
    const dx = best.x - m.x, dy = best.y - m.y; m.face = Math.atan2(dy, dx); m.side = 1; B.to = best; w.act(m, Math.hypot(dx, dy) > 15 || shut ? 'throw' : 'roll'); return;
  }
  const [bt, bn] = local(b.x, b.y), [mt, mn] = local(m.x, m.y), vt = b.vx * g.tx + b.vy * g.ty, vn = b.vx * g.nx + b.vy * g.ny; m.look = Math.atan2(b.y - m.y, b.x - m.x);
  if (m.act !== 'dive' && m.act !== 'run') { m.ix = m.iy = 0; return; }
  // 手能够到的范围：站着是身前一小圈，扑救时是横向伸展的一条
  const reach = m.act === 'dive' ? clamp(m.at * 5, 0.2, 1) : 0, hx = m.x + g.tx * (m.side || 0) * reach * 0.95, hy = m.y + g.ty * (m.side || 0) * reach * 0.95, abx = hx - m.x, aby = hy - m.y, ab = abx * abx + aby * aby, k = ab ? clamp(((b.x - m.x) * abx + (b.y - m.y) * aby) / ab, 0, 1) : 0, d = Math.hypot(b.x - m.x - abx * k, b.y - m.y - aby * k);
  if (!b.goal && m.lost <= 0 && b.z < (m.act === 'dive' ? 1.9 : 2.05) && d < 0.34 + R && !(w.owner && w.owner.team === m.team)) {
    const v = Math.hypot(b.vx - m.vx, b.vy - m.vy, b.vz), shot = vn < -6; if (w.owner) { w.owner.lost = 0.6; w.owner = null; } w.passTo = null; if (shot) { m.saves++; w.emit({ t: 'save', id: m.id, v, x: b.x, y: b.y }); } w.touch(m, 'save'); w.shot = null;
    if (v < 15 + w.rand() * 7) { w.holder = m; B.hold = m.act === 'dive' ? -0.75 : 0; return; } // 抱住
    const out = (Math.abs(bt) > 0.3 ? Math.sign(bt) : w.rand() < 0.5 ? 1 : -1) * (3 + w.rand() * 4), fwd = 2.5 + w.rand() * 3; b.vx = g.tx * out + g.nx * fwd; b.vy = g.ty * out + g.ny * fwd; b.vz = 1.5 + w.rand() * 3; m.lost = 0.4; w.emit({ t: 'body', id: m.id, v, x: b.x, y: b.y }); return; // 太猛就扑出去
  }
  if (m.act === 'dive') { m.ix = m.iy = 0; return; }
  // 射门：反应一下，再判断落点
  if (vn < -5 && bn > 0 && !w.owner) {
    if (B.seen !== w.shot && w.shot) { B.seen = w.shot; const k = w.mode === 'ffa' || w.pitch.n < 3 ? 0.45 : 1; B.react = 0.05 + 0.15 * k + w.rand() * 0.18 * k; B.guess = (w.rand() - 0.5) * 0.5 * k; // 小场地射门距离近，门将反应也快一些
      } B.react = (B.react ?? 0.15) - 1 / 120;
    const T = Math.max(0.02, (bn - mn) / -vn), at = bt + vt * T + (B.guess || 0) * Math.min(1, T), high = b.z + b.vz * T - 0.5 * G * T * T;
    if (B.react > 0) { m.ix *= 0.9; m.iy *= 0.9; return; } const need = at - mt;
    if (Math.abs(at) < g.w + 0.7 && high < g.h + 0.6 && T < 0.62 && Math.abs(need) > 0.45 && T < Math.abs(need) / 4 + 0.22) { m.side = Math.sign(need); const v = clamp((Math.abs(need) - 0.7) / T, 0.6, 4.6) * m.side; m.vx = g.tx * v; m.vy = g.ty * v; m.z = clamp(high, 0.2, 1.7); m.out = m.vy * Math.cos(m.face) - m.vx * Math.sin(m.face) >= 0 ? 1 : -1; /* 往自己的右边还是左边扑 */ w.act(m, 'dive'); m.ix = m.iy = 0; w.emit({ t: 'dive', id: m.id }); return; }
    return go(clamp(at, -g.w, g.w), mn, 12);
  }
  B.react = 0.15; const far = Math.hypot(bt, bn), foe = w.owner && w.owner.team !== m.team, near = Math.min(...w.men.filter((q) => q.team !== m.team && !q.gk && !q.off).map((q) => Math.hypot(q.x - b.x, q.y - b.y)));
  if (!w.owner && far < 4.6 && b.speed < 8 && b.z < 1.6 && Math.hypot(b.x - m.x, b.y - m.y) < near + 0.6) { m.pace = 1; return go(bt, bn, 12); } // 出击拿球
  const out = clamp(far * 0.16, 0.7, foe && far < 8 ? 2 : 1.5), side = (bt / Math.max(1, far)) * out * 1.15; go(clamp(side, -g.w + 0.4, g.w - 0.4), out); // 站在球与球门中心的连线上
}
