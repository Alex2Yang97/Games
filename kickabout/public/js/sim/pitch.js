// 球场：任意凸多边形围板，球门开在某几条边的正中。红蓝对抗是切角长方形，各守一门是多边形。
// 坐标：x 向右，y 朝向镜头，z 向上，单位米。
// bounce 弹性，mu 摩擦，roll 滚动减速（米/秒²），grip 球员抓地，pace 跑动速度
export const TURFS = {
  grass: { bounce: 0.6, mu: 0.45, bite: 0.85, roll: 1.1, grip: 1, pace: 1 },
  rain: { bounce: 0.57, mu: 0.16, bite: 0.5, roll: 0.75, grip: 0.7, pace: 1 }, // 湿滑：球贴地蹿，人刹不住
  roof: { bounce: 0.77, mu: 0.6, bite: 0.65, roll: 0.55, grip: 1.08, pace: 1.02 }, // 硬地：弹得高、滚得远
  sand: { bounce: 0.22, mu: 0.8, bite: 0.95, roll: 4.4, grip: 0.82, pace: 0.88 }, // 沙地：几乎不弹，地滚球很快停
};
export const BOARD = 1.1; // 围板高度，以上是软网

export function makePitch(mode, n) { // n：红蓝对抗为每队人数，各守一门为总人数
  let pts, goals;
  if (mode === 'ffa') {
    const side = [0, 0, 0, 25, 20, 16, 14, 12.5, 11.5][n], r = side / 2 / Math.sin(Math.PI / n), turn = n % 2 ? -Math.PI / 2 : Math.PI / n;
    pts = Array.from({ length: n }, (_, i) => { const a = turn + (i / n) * Math.PI * 2; return [Math.cos(a) * r * 1.2, Math.sin(a) * r]; });
    goals = { w: 1.45, h: 1.8, d: 1.2 };
  } else {
    const [l, w] = [0, [26, 16], [31, 19], [35, 21.5], [38, 23.5], [41, 26], [44, 28], [47, 30], [49, 32]][Math.min(8, n)];
    pts = [[-l / 2, -w / 2], [l / 2, -w / 2], [l / 2, w / 2], [-l / 2, w / 2]]; goals = n < 3 ? { w: 1.5, h: 1.9, d: 1.3 } : { w: 2, h: 2.1, d: 1.4 };
  }
  // 切角：球不会卡在尖角里
  const cut = mode === 'ffa' ? [0, 0, 0, 4.2, 3, 2.2, 1.8, 1.5, 1.3][n] : 2.4, ring = [];
  pts.forEach((p, i) => {
    const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length];
    for (const q of [a, b]) { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); ring.push([p[0] + ((q[0] - p[0]) / l) * cut, p[1] + ((q[1] - p[1]) / l) * cut]); }
  });
  const edges = ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / len, ty = (b[1] - a[1]) / len;
    let nx = -ty, ny = tx; if (nx * -a[0] + ny * -a[1] < 0) { nx = -nx; ny = -ny; } // 法线朝场内
    return { ax: a[0], ay: a[1], bx: b[0], by: b[1], len, tx, ty, nx, ny, goal: null };
  });
  const long = edges.filter((_, i) => i % 2), list = [];
  const mouths = mode === 'ffa' ? long : [long.find((e) => e.nx > 0.9), long.find((e) => e.nx < -0.9)];
  mouths.forEach((e, side) => { const g = { side, x: (e.ax + e.bx) / 2, y: (e.ay + e.by) / 2, nx: e.nx, ny: e.ny, tx: e.tx, ty: e.ty, ...goals }; e.goal = g; list.push(g); });
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  return { mode, n, ring, edges, goals: list, hx: Math.max(...xs), hy: Math.max(...ys), ly: Math.min(...ys), cy: (Math.max(...ys) + Math.min(...ys)) / 2 };
}
export const depth = (e, x, y) => (x - e.ax) * e.nx + (y - e.ay) * e.ny; // 离这条边多远，场内为正
export function clampIn(pitch, o, r) { // 把点推回场内；撞到边时返回那条边
  let hit = null;
  for (const e of pitch.edges) { const d = depth(e, o.x, o.y); if (d < r) { o.x += e.nx * (r - d); o.y += e.ny * (r - d); hit = e; } }
  return hit;
}
