// 电脑对手：岩石都能钻穿，所以不用寻路，只要挑好目标朝它开
import { HOOK, BOOST, REACH, DT } from './mine.js';

const WAIT = [1, 0.35, 0.1], PUSH = [0.55, 0.85, 1], MEAN = [0.05, 0.25, 0.45]; // 反应间隔、油门、好斗程度
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const off = (p, o) => Math.abs(Math.atan2(Math.sin(Math.atan2(o.y - p.y, o.x - p.x) - p.a), Math.cos(Math.atan2(o.y - p.y, o.x - p.x) - p.a)));

function choose(w, p, ai) {
  const home = w.docks[p.dock]; ai.foe = null;
  if (w.rand() < MEAN[p.level]) ai.foe = w.pods.find((q) => w.rival(p, q) && q.line?.ore && q.line.ore.kind !== 'boom' && q.line.ore.v >= 3 && dist(p, q) < 30) || null;
  if (w.mode === 'coop' && !ai.foe) ai.foe = w.grubs.find((g) => g.eat > 0 && !g.stun && dist(p, g) < 24) || null;
  let best = null, top = 0;
  for (const o of w.ores) {
    if (o.fall || o === ai.skip) continue; const towed = w.pods.filter((q) => q !== p && q.line?.ore === o), mate = towed.some((q) => !w.rival(p, q));
    if (mate && o.kind !== 'core') continue; if (!mate && w.pods.some((q) => q !== p && !w.rival(p, q) && q.ai?.ore === o && o.kind !== 'core')) continue;
    const v = o.kind === 'geode' ? 6 : o.kind === 'boom' ? (w.mode === 'coop' || p.level === 0 ? 0 : 2.5) : o.v, cost = 5 + dist(p, o) + dist(o, home) * (1 + (0.4 * o.m) / (1 + towed.length)) + (towed.length && !mate ? 8 : 0);
    const s = (v / cost) * (0.8 + w.rand() * 0.4); if (s > top) { top = s; best = o; }
  }
  ai.ore = best; ai.age = 0;
}
export function think(w, p) {
  const ai = (p.ai ||= { ore: null, foe: null, skip: null, age: 0, next: 0, wob: w.rand() * 6 }); p.ix = p.iy = 0; if (p.stun || w.phase !== 'play') return;
  ai.next -= DT; ai.age += DT; const home = w.docks[p.dock], tow = p.line?.ore; let to = null;
  const tap = (b) => { if (ai.next <= 0) { p.edge |= b; ai.next = WAIT[p.level]; } };
  if (tow) {
    ai.foe = null; ai.ore = null;
    if (p.line.wear > 0.8 + (2 - p.level) * 1.2 + (ai.wob % 1) && p.cd < 0.5) { // 拔河僵住了：松手去撞对方
      const foe = w.pods.find((q) => w.rival(p, q) && q.line?.ore === tow); if (foe && ai.next <= 0) { tap(HOOK); ai.foe = foe; return; }
    }
    if (tow.kind === 'boom') { // 甩进对手的船坞；来不及就松手躲开
      const foe = w.docks.filter((d) => d !== home && (w.mode !== 'ffa' || d.owner)).sort((a, b) => b.score / (10 + dist(p, b)) - a.score / (10 + dist(p, a)))[0]; to = foe || { x: p.x * 2 - home.x, y: p.y * 2 - home.y };
      if (tow.fuse < 1.1 || (foe && dist(tow, foe) < 14 && tow.fuse < 2.4)) { ai.skip = tow; tap(HOOK); }
    } else { to = home; if (p.level && !p.cd && dist(p, home) > 16 && off(p, home) < 0.2) tap(BOOST); }
  } else if (!p.line) {
    const danger = w.ores.find((o) => o.fuse && dist(o, p) < 12); if (danger) to = { x: p.x * 2 - danger.x, y: p.y * 2 - danger.y };
    else {
      if ((!ai.foe && !w.ores.includes(ai.ore)) || ai.age > 7) { if (ai.age > 7) ai.skip = ai.ore; if (ai.next <= 0) { choose(w, p, ai); ai.next = WAIT[p.level]; } }
      if (ai.foe && !w.grubs.includes(ai.foe) && !ai.foe.line?.ore) { ai.foe = null; ai.age = 9; }
      to = ai.foe || ai.ore; const d = to ? dist(p, to) : 0;
      if (ai.foe) { if (d < 11 && off(p, to) < 0.25 && !p.cd) tap(BOOST); else if (d < REACH * 0.8 && off(p, to) < 0.2 && !p.reload) tap(HOOK); }
      else if (to && d < REACH * 0.75 && off(p, to) < 0.35 && !p.reload) tap(HOOK);
    }
  }
  if (!to) to = { x: 64, y: 36 }; const a = Math.atan2(to.y - p.y, to.x - p.x) + Math.sin(w.t * 1.7 + ai.wob) * (2 - p.level) * 0.09, g = dist(p, to) < 1.5 ? 0 : PUSH[p.level]; p.ix = Math.cos(a) * g; p.iy = Math.sin(a) * g;
}
