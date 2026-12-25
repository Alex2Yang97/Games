// 电脑驾驶员：找路（砖墙当作可以打穿）、瞄准、躲炮弹
import { W, H, BRICK, STEEL, WATER } from './maps.js';
import { DIRS, FIRE, DASH } from './battle.js';

const NX = W / 2, NY = H / 2, SIZE = (NX + 1) * (NY + 1), key = (x, y) => y * (NX + 1) + x;
const SKILL = [{ react: 0.5, fire: 0.45, dodge: 0, plan: 1.1 }, { react: 0.25, fire: 0.75, dodge: 0.5, plan: 0.7 }, { react: 0.1, fire: 1, dodge: 0.95, plan: 0.45 }];

const costCache = new WeakMap();
function costs(w) { // 每个落脚点的代价：空地 1，要打砖 4，不能走 0
  let c = costCache.get(w); if (c?.version === w.version) return c.map;
  const map = new Uint8Array(SIZE);
  for (let y = 1; y < NY; y++) for (let x = 1; x < NX; x++) {
    let v = 1; for (let j = -2; j < 2 && v; j++) for (let i = -2; i < 2; i++) { const k = w.grid[(y * 2 + j) * W + x * 2 + i]; if (k === STEEL || k === WATER) { v = 0; break; } if (k === BRICK) v = 4; }
    map[key(x, y)] = v;
  }
  costCache.set(w, { version: w.version, map }); return map;
}
function flow(w, t, gx, gy) { // 从目标往外扩散，得到每个点到目标的距离
  const cost = costs(w), dist = new Int32Array(SIZE).fill(1e6), rings = [[]], own = w.bases.find((b) => b.team === t.team && b.hp > 0);
  const s = key(Math.round(gx / 2), Math.round(gy / 2)); dist[s] = 0; rings[0].push(s);
  for (let d = 0; d < rings.length; d++) for (const n of rings[d] || []) {
    if (dist[n] !== d) continue; const x = n % (NX + 1), y = (n / (NX + 1)) | 0;
    for (const [dx, dy] of DIRS) {
      const X = x + dx, Y = y + dy; if (X < 1 || Y < 1 || X >= NX || Y >= NY) continue; const m = key(X, Y), c = cost[m];
      if (!c || (own && Math.abs(own.x - X * 2) < 4 && Math.abs(own.y - Y * 2) < 4)) continue;
      const e = d + c; if (e < dist[m]) { dist[m] = e; (rings[e] ||= []).push(m); }
    }
  }
  return dist;
}
// 从坦克到目标的直线上有没有挡住炮弹的东西；返回中间的砖数，挡死返回 -1
function sight(w, t, o) {
  const dx = o.x - t.x, dy = o.y - t.y, along = Math.abs(dx) > Math.abs(dy); if (Math.abs(along ? dy : dx) > 1.7) return null;
  const dir = along ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0, [sx, sy] = DIRS[dir], n = Math.abs(along ? dx : dy); let bricks = 0;
  for (let d = 2; d < n - 2; d++) {
    const x = Math.floor(t.x + sx * d), y = Math.floor(t.y + sy * d), k = w.at(x, y); if (k === STEEL) return { dir, n, bricks: -1 }; if (k === BRICK) bricks++;
    if (w.bases.some((b) => b !== o && b.hp > 0 && Math.abs(b.x - x) < 2 && Math.abs(b.y - y) < 2)) return { dir, n, bricks: -1 };
  }
  return { dir, n, bricks };
}

export function think(w, t) {
  if (!t.alive || w.phase !== 'fight') { t.want = -1; t.held = 0; return; }
  const b = (t.brain ||= { plan: 0, aim: 0, stuck: 0, side: 0, sideDir: 0, x: t.x, y: t.y, dodge: 0, seen: 0, duel: 0 }), s = SKILL[t.level], dt = 1 / 60;
  t.held = 0; b.plan -= dt; b.aim -= dt; b.side -= dt; b.dodge -= dt;

  // 目标：附近的道具 → 对方坦克或基地
  if (b.plan <= 0 || !b.field) {
    b.plan = s.plan * (0.8 + w.rnd() * 0.5); const far = (o) => Math.abs(o.x - t.x) + Math.abs(o.y - t.y);
    const rivals = w.tanks.filter((o) => o.alive && o.team !== t.team && o.inv <= 1), item = t.kind === 'player' && w.items.filter((i) => far(i) < 34).sort((p, q) => far(p) - far(q))[0], base = w.bases.find((q) => q.team !== t.team && q.hp > 0);
    // 守基地时优先对付离基地近的敌人
    const home = w.mode === 'coop' && t.team === 0 && w.bases[0], threat = (o) => far(o) + (home ? 1.5 * (Math.abs(o.x - home.x) + Math.abs(o.y - home.y)) : 0), tank = rivals.sort((p, q) => threat(p) - threat(q))[0], siege = t.kind === 'player' ? t.slot % 4 < 2 : t.prey === 'base';
    b.goal = item || (base && (siege || !tank) && !(tank && far(tank) < 12) ? base : tank) || w.bases[0] || { x: W / 2, y: H / 2 }; b.field = flow(w, t, b.goal.x, b.goal.y);
  }
  // 躲炮弹：迎面开炮对消，或横向让开
  if (s.dodge && b.dodge <= 0) for (const q of w.bullets) {
    if (q.team === t.team) continue; const [dx, dy] = DIRS[q.dir], along = (t.x - q.x) * dx + (t.y - q.y) * dy, off = dx ? t.y - q.y : t.x - q.x;
    if (along < 0 || along > 20 || Math.abs(off) > 2.3 || q.id === b.seen) continue; b.seen = q.id; if (w.rnd() > s.dodge) continue;
    const face = (q.dir + 2) % 4; if (along > 8 && t.reload <= 0.1) { b.side = 0.16; b.sideDir = face; b.dodge = 0.2; b.shoot = true; }
    else { const sg = Math.sign(off) || 1, dirs = dx ? [sg > 0 ? 2 : 0, sg > 0 ? 0 : 2] : [sg > 0 ? 1 : 3, sg > 0 ? 3 : 1], go = dirs.find((d) => w.fits(t.x + DIRS[d][0] * 2, t.y + DIRS[d][1] * 2)); if (go !== undefined) { b.side = 0.26; b.sideDir = go; b.dodge = 0.35; if (t.dashCd <= 0 && along < 7 && t.level > 1) t.edge |= DASH; } }
    break;
  }
  if (b.side > 0) { t.want = b.sideDir; if (b.shoot && t.dir === b.sideDir) { t.held = FIRE; b.shoot = false; } return; }

  // 瞄准
  let shot = null;
  for (const o of [...w.tanks, ...w.bases]) { if (o.team === t.team || o.hp <= 0 || o.alive === false) continue; const l = sight(w, t, o); if (l && l.bricks >= 0 && l.bricks <= 8 && l.n < 46 && (!shot || l.n < shot.n)) shot = l; }
  if (shot && t.dir === shot.dir && !shot.bricks && (b.duel += dt) > 1.1 + w.rnd()) { // 对射僵持时侧移换个角度
    b.duel = 0; const dirs = [(t.dir + 1) % 4, (t.dir + 3) % 4].filter((d) => w.fits(t.x + DIRS[d][0] * 2, t.y + DIRS[d][1] * 2)); b.side = 0.3 + w.rnd() * 0.3; b.sideDir = dirs.length ? w.pick(dirs) : (t.dir + 2) % 4;
  }
  if (!shot) b.duel = 0;
  if (shot) {
    if (t.dir === shot.dir) { if (b.aim <= 0) { t.held = FIRE; if (w.rnd() > s.fire) b.aim = 0.35; } t.want = shot.n > 9 || shot.bricks ? shot.dir : -1; } else if (b.aim <= 0) { b.aim = s.react; t.want = shot.dir; } else t.want = follow(w, t, b);
  } else t.want = follow(w, t, b);

  // 前面是砖就开炮；被别的坦克堵住就绕一下
  if (t.want >= 0) {
    const [dx, dy] = DIRS[t.want], x = Math.round(t.x / 2) * 2 + dx * 2, y = Math.round(t.y / 2) * 2 + dy * 2; if (t.dir === t.want && !w.fits(x, y) && w.fits(x, y, true)) t.held = FIRE;
    if (Math.abs(t.x - b.x) + Math.abs(t.y - b.y) > 0.8 || t.frozen > 0) { b.x = t.x; b.y = t.y; b.stuck = 0; } else if ((b.stuck += dt) > 0.9) { b.stuck = 0; b.plan = 0; b.side = 0.35; b.sideDir = Math.floor(w.rnd() * 4); t.held = FIRE; }
  }
}
function follow(w, t, b) {
  const x = Math.round(t.x / 2), y = Math.round(t.y / 2); let best = b.field[key(x, y)], dir = -1;
  for (const k of [t.dir, 0, 1, 2, 3]) { const X = x + DIRS[k][0], Y = y + DIRS[k][1]; if (X < 1 || Y < 1 || X >= NX || Y >= NY) continue; const d = b.field[key(X, Y)]; if (d < best) { best = d; dir = k; } }
  return dir;
}
