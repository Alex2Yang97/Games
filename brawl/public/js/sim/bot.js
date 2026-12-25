// 电脑对手：只通过和玩家一样的摇杆与按键操作
import { BTN } from './brawl.js';
const EVERY = [22, 12, 6], AGGRO = [0.35, 0.65, 0.92], GUARD = [0.04, 0.2, 0.5];
export function think(w, f) {
  const I = f.in, L = f.level, b = (f.mind ??= { t: 0, x: 0, y: 0, hold: 0, btn: 0, foe: -1, foeT: 0 });
  if (f.idle || f.out || f.respawn > 0) { I.x = I.y = I.held = 0; return; }
  const tap = (k, hold = 3) => { I.edge |= k; b.btn = k; b.hold = hold; }, S = w.stage, half = S.half;
  if (b.hold > 0) b.hold--; else b.btn = 0; I.held = b.btn; if (f.stun > 0) { I.x = -Math.sign(f.x) || 0; I.y = 0; return; }
  // 掉出平台：先想办法回来
  if (!f.ground && (Math.abs(f.x) > half + 0.2 || f.y < -0.4)) {
    I.x = -Math.sign(f.x); I.y = 0; if (f.ledge > 0) { I.y = w.rand() < 0.06 ? 1 : 0; I.x = 0; return; } if (f.vy < 1 && !f.move && b.hold <= 0 && w.tick % 4 === 0) { if (f.jumps > 0 && f.y < 1) tap(BTN.JUMP); else if (f.y < -0.5) { const k = f.def.skills.findIndex((s, i) => s.rise && f.cd[i] <= 0); if (k >= 0) { I.y = 0.8; tap(k ? BTN.S2 : BTN.S1); } else if (f.dash > 0) { I.y = 0.9; I.x *= 0.7; tap(BTN.DEF); } } } return;
  }
  if (--b.foeT <= 0 || !w.fighters[b.foe] || w.fighters[b.foe].out) { b.foeT = 120 + w.rand() * 160; let best = 1e9; b.foe = -1; for (const v of w.foes(f)) { const s = Math.hypot(v.x - f.x, v.y - f.y) + w.rand() * 9 - v.pct * 0.02; if (s < best) { best = s; b.foe = v.i; } } }
  const v = w.fighters[b.foe]; if (!v || v.respawn > 0) { b.foeT = 0; I.x = Math.abs(f.x) > 4 ? -Math.sign(f.x) * 0.7 : 0; I.y = 0; return; }
  if (--b.t > 0) { if (Math.abs(f.x + I.x * 1.4) > half - 0.2) I.x = 0; return; } b.t = EVERY[L] * (0.6 + w.rand() * 0.8);
  let dx = v.x - f.x; const dy = v.y - f.y, ax = Math.abs(dx), ay = Math.abs(dy), face = Math.sign(dx) || 1, go = w.rand() < AGGRO[L]; const pick = w.pickups[0]; I.y = 0;
  if (w.zones.some((z) => z.by !== f.i && Math.abs(z.x - f.x) < (z.r || 2) + 1) && w.rand() < GUARD[L] + 0.2) { const z = w.zones.find((q) => q.by !== f.i); I.x = Math.sign(f.x - z.x) || 1; if (Math.abs(f.x) > half - 2) I.x = -I.x; return; }
  if (f.shield) { I.held = v.move && ax < 3 ? BTN.DEF : 0; b.btn = I.held; b.hold = 8; return; }
  const threat = (v.move && v.move.def.hits && v.move.t < 10 && ax < 2.6 && ay < 2) || w.shots.some((s) => s.by !== f.i && Math.abs(s.x - f.x) < 3.4 && Math.abs(s.y - f.y - 1) < 1.6 && (f.x - s.x) * s.vx > 0);
  if (threat && w.rand() < GUARD[L]) { I.x = w.rand() < 0.4 ? -face : 0; tap(BTN.DEF, 14); return; }
  if (pick && Math.abs(pick.x - f.x) < 5 && Math.abs(pick.y - f.y) < 2 && ax > 2.5) { I.x = Math.sign(pick.x - f.x); return; }
  I.x = ax > 1.25 ? face : face * 0.35; if (go && !f.move) {
    const fits = (a) => ax >= a[0] && ax <= a[1] && ay <= a[2]; if (f.ult >= 100 && fits(f.def.ult.ai) && w.rand() < 0.5) return tap(BTN.ULT);
    for (const k of w.rand() < 0.5 ? [0, 1] : [1, 0]) if (f.cd[k] <= 0 && fits(f.def.skills[k].ai) && w.rand() < 0.45) { I.x = face; return tap(k ? BTN.S2 : BTN.S1); }
    const long = f.def.kit.jab1.hits.length ? 0 : 5; if (ax < 1.9 * f.def.size + long && ay < 1.2) { I.x = face * 0.5; const r = w.rand(); if (f.ground && v.pct > 70 && r < 0.4 && ax < 3) return tap(BTN.ATK, 26 + w.rand() * 30); if (r > 0.88) I.y = -1, I.x = 0; return tap(BTN.ATK); }
    if (dy > 1 && dy < 3 && ax < 1.4) { I.y = 1; I.x = 0; return tap(BTN.ATK); } if (dy < -1 && dy > -3 && ax < 1 && !f.ground) { I.y = -1; I.x = 0; return tap(BTN.ATK); }
  }
  if (dy > 1.7 && ax < 6 && (f.ground || (f.vy < 2 && f.jumps > 0))) tap(BTN.JUMP); else if (dy < -1.5 && f.ground && !f.ground.solid) { I.y = -1; I.x = 0; } else if (f.ground && w.rand() < 0.06) tap(BTN.JUMP);
  if (Math.abs(v.x) > half && Math.abs(f.x) > half - 2.5) I.x = 0;
}
