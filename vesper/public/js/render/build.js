// 建筑网格生成器。不依赖 three，主线程和 Worker 共用。
import { rng, lerp } from '../sim/rng.js';
import { masses, STYLE } from '../sim/world.js';
import { STYLES } from '../sim/rooms.js';

// 20 以上是细节材质
export const MAT = { ROOF: 20, PAINT: 21, METAL: 22, SIGN: 23, CONC: 24, RAIL: 25, TILE: 26, CLOTH: 27, WOOD: 28, HEDGE: 29, LIGHT: 30, GLASS: 31, CORR: 32, FLOOR: 33, WALL: 34, LAMP: 35 };
const PAL = {
  0: [[70, 104, 122], [58, 84, 104], [88, 112, 116], [46, 66, 92], [96, 108, 124], [62, 98, 96]],
  1: [[198, 184, 160], [176, 166, 150], [210, 200, 184], [158, 150, 142], [188, 168, 138]],
  2: [[152, 82, 60], [128, 70, 54], [168, 104, 74], [110, 66, 56], [178, 132, 100], [136, 92, 78]],
  3: [[214, 202, 182], [188, 148, 116], [168, 178, 176], [222, 186, 142], [150, 162, 172], [206, 160, 140], [226, 216, 200]],
  4: [[176, 94, 72], [92, 128, 122], [204, 162, 96], [108, 112, 140], [190, 176, 154], [140, 78, 82], [80, 104, 92]],
  5: [[226, 218, 204], [180, 196, 200], [214, 188, 150], [156, 172, 150], [202, 160, 140], [236, 230, 222], [128, 146, 164]],
  6: [[136, 148, 152], [92, 116, 132], [160, 112, 84], [170, 166, 150], [104, 128, 112]],
  7: [[216, 214, 208], [120, 118, 116], [184, 172, 158], [92, 96, 104], [230, 226, 218]],
  8: [[92, 128, 140]], 9: [[62, 54, 72]],
};
const ROOFC = [[96, 66, 58], [74, 76, 84], [120, 78, 56], [86, 94, 90], [142, 92, 66]];

export class Emit {
  constructor() { this.P = []; this.N = []; this.F = []; this.G = []; this.C = []; this.I = []; this.n = 0; }
  at(x, y, z, rot) { this.ox = x; this.oy = y; this.oz = z; this.c = Math.cos(rot); this.s = Math.sin(rot); }
  v(x, y, z, nx, ny, nz, f, g, col) {
    const { c, s } = this; this.P.push(this.ox + x * c + z * s, this.oy + y, this.oz - x * s + z * c); this.N.push((nx * c + nz * s) * 127, ny * 127, (-nx * s + nz * c) * 127, 0); this.F.push(f[0], f[1], f[2], f[3]); this.G.push(g[0], g[1], g[2], g[3]); this.C.push(col[0], col[1], col[2], 255); return this.n++;
  }
  quad(a, b, c, d, n, fa, fb, fc, fd, g, col) { const i = this.v(...a, ...n, fa, g, col); this.v(...b, ...n, fb, g, col); this.v(...c, ...n, fc, g, col); this.v(...d, ...n, fd, g, col); this.I.push(i, i + 1, i + 2, i, i + 2, i + 3); }
  // 四面墙：从正面开始绕一圈，u 是沿墙米数
  walls(x, z, w, d, y0, y1, g, col, vBase = 0, Ht = y1, skip = false) {
    const a = w / 2, b = d / 2; let k = 0;
    for (const [p, q, n, W] of [[[x - a, z + b], [x + a, z + b], [0, 0, 1], w], [[x + a, z + b], [x + a, z - b], [1, 0, 0], d], [[x + a, z - b], [x - a, z - b], [0, 0, -1], w], [[x - a, z - b], [x - a, z + b], [-1, 0, 0], d]])
      if (k++ || !skip) this.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], n, [0, y0 - vBase, W, Ht], [W, y0 - vBase, W, Ht], [W, y1 - vBase, W, Ht], [0, y1 - vBase, W, Ht], g, col);
  }
  front(x0, x1, z, w, y0, y1, g, col, Ht) { if (x1 - x0 < 0.01 || y1 - y0 < 0.01) return; const f = (x, y) => [x + w / 2, y, w, Ht]; this.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [0, 0, 1], f(x0, y0), f(x1, y0), f(x1, y1), f(x0, y1), g, col); } // 正面墙的一块
  top(x, z, w, d, y, g, col, down) { const a = w / 2, b = d / 2, P = [[x - a, y, z + b], [x + a, y, z + b], [x + a, y, z - b], [x - a, y, z - b]]; if (down) P.reverse(); const f = (p) => [p[0], p[2], w, d]; this.quad(...P, [0, down ? -1 : 1, 0], ...P.map(f), g, col); }
  box(x, y, z, w, h, d, m, col, under = false, e = 0) { const g = [m, 0.5, 1, e]; this.walls(x, z, w, d, y, y + h, g, col, y, h); this.top(x, z, w, d, y + h, g, col); if (under) this.top(x, z, w, d, y, g, col, true); }
  pipe(x, y, z, rad, h, m, col, n = 8) { // 竖管
    for (let i = 0; i < n; i++) { const p = (k) => [Math.sin(k / n * 6.28318), Math.cos(k / n * 6.28318)], a = p(i), b = p(i + 1), g = [m, 0.5, 1, 0], V = [[a, 0], [b, 0], [b, h], [a, h]].map(([q, v]) => this.v(x + q[0] * rad, y + v, z + q[1] * rad, q[0], 0, q[1], [q[0] * rad, v, rad * 2, h], g, col)); this.I.push(V[0], V[1], V[2], V[0], V[2], V[3]); }
  }
  gable(x, z, w, d, y, h, over, g, col, wall) { // 双坡屋顶，屋脊沿 X
    const a = w / 2 + over, b = d / 2 + over, y0 = y - over * h / (d / 2), l = Math.hypot(h, d / 2), ny = d / 2 / l, nz = h / l, sl = Math.hypot(b, y + h - y0), T = 0.18;
    this.quad([x - a, y0, z + b], [x + a, y0, z + b], [x + a, y + h, z], [x - a, y + h, z], [0, ny, nz], [0, 0, 1, 1], [2 * a, 0, 1, 1], [2 * a, sl, 1, 1], [0, sl, 1, 1], g, col);
    this.quad([x + a, y0, z - b], [x - a, y0, z - b], [x - a, y + h, z], [x + a, y + h, z], [0, ny, -nz], [0, 0, 1, 1], [2 * a, 0, 1, 1], [2 * a, sl, 1, 1], [0, sl, 1, 1], g, col);
    const e = [MAT.PAINT, 0.5, 1, 0], white = [205, 200, 190];
    for (const s of [1, -1]) { this.quad([x - a * s, y0 - T, z + b * s], [x + a * s, y0 - T, z + b * s], [x + a * s, y0, z + b * s], [x - a * s, y0, z + b * s], [0, 0, s], [0, 0, 1, 1], [1, 0, 1, 1], [1, 1, 1, 1], [0, 1, 1, 1], e, white); for (const q of [1, -1]) this.quad([x + a * s, y0 - T, z + b * q], [x + a * s, y + h - T, z], [x + a * s, y + h, z], [x + a * s, y0, z + b * q], [s, 0, 0], [0, 0, 1, 1], [1, 0, 1, 1], [1, 1, 1, 1], [0, 1, 1, 1], e, white); }
    for (const s of [1, -1]) { const X = x + w / 2 * s, i = this.v(X, y, z + d / 2, s, 0, 0, [0, 0, d, h], wall.g, wall.c); this.v(X, y, z - d / 2, s, 0, 0, [d, 0, d, h], wall.g, wall.c); this.v(X, y + h, z, s, 0, 0, [d / 2, h, d, h], wall.g, wall.c); if (s > 0) this.I.push(i, i + 1, i + 2); else this.I.push(i, i + 2, i + 1); }
  }
  out() { const o = { P: new Float32Array(this.P), N: new Int8Array(this.N), F: new Float32Array(this.F), G: new Float32Array(this.G), C: new Uint8Array(this.C), I: new Uint32Array(this.I) }; return o; }
}

// 沿街店面按单元划分：同一个随机数既决定玻璃后面是哪种店（着色器里），也决定挂哪块招牌
export const units = (W) => Math.max(1, Math.round(W / 7)), bays = (W) => { const n = units(W); return n * Math.max(1, Math.round(W / n / 3.6)); };
export const shopOf = (sd, i) => { const v = Math.fround(sd) * 17.31 + i * 0.618034; return Math.floor((v - Math.floor(v)) * 16) % 16; };
const SIGNS = [[12, 14, 21, 31], [2, 15, 26, 18], [0], [4, 7], [16, 1, 27], [10, 11, 13, 17], [20, 24, 9], [8], [22], [3, 19], [30, 5], [29], [23], [6], [28], [25]]; // 杂货 面馆 茶室 书店 咖啡 酒吧 服装 药房 理发 唱片 旅店 花店 五金 旧货 洗衣 电玩
export function look(b) { // 每栋楼固定的颜色和层高
  const r = rng(b.seed ^ 0x5bd1), p = PAL[b.style] || PAL[1], base = r.pick(p), k = r.range(0.88, 1.1), col = base.map((c) => Math.min(250, c * k));
  if (b.kind === 'garage') return { col: [214, 120, 48], fh: 3.6, gf: 5, sd: r() }; if (b.kind === 'hospital') return { col: [232, 236, 238], fh: 3.8, gf: 4.6, sd: r() }; if (b.kind === 'police') return { col: [170, 178, 190], fh: 3.8, gf: 5, sd: r() };
  const fh = [3.9, 3.6, 3.3, 3.1, 3.2, 2.9, 6, 3.7, 4.2, 4][b.style], shop = b.zone !== 'hill' && b.zone !== 'rural' && b.style !== STYLE.HOUSE && b.style !== STYLE.SHED && b.style !== STYLE.PLAIN;
  return { col, fh, gf: shop ? (b.h > 45 ? 5.6 : 4.3) : 0, sd: r(), roof: r.pick(ROOFC) };
}
export function emitMass(E, b, F) { // 体块：全城常驻
  const L = look(b), M = masses(b); E.at(b.x, b.y, b.z, b.rot);
  M.forEach(([x, z, w, d, y0, y1], i) => {
    const low = y0 === 0, crown = b.h > 60 && i === M.length - 1 && w < 14, st = crown ? MAT.METAL : b.style, g = [st, L.sd, L.fh, low ? L.gf : 0], bot = low ? -5 : y0;
    if (b.style === STYLE.HOUSE) { const q = !i && b.room, G0 = [i ? MAT.PAINT : st, L.sd, L.fh, 0]; E.walls(x, z, w, d, bot, y1, G0, L.col, 0, y1, !!q); if (q) { /* 正面留出门窗洞，洞口另画一块，走近了就消失 */ const P = (e, u0, u1, v0, v1, g) => E0(e).front(u0, u1, d / 2, w, v0, v1, g, L.col, y1), E0 = (e) => e; let u = -w / 2; for (const [u0, u1, v0, v1] of q.holes) { P(E, u, u0, bot, y1, G0); P(E, u0, u1, bot, v0, G0); P(E, u0, u1, v1, y1, G0); if (F) { F.at(b.x, b.y, b.z, b.rot); P(F, u0, u1, v0, v1, [st, L.sd, L.fh, 200]); } u = u1; } P(E, u, w / 2, bot, y1, G0); } if (i) E.top(x, z, w, d, y1, [MAT.ROOF, 0, 1, 0], [120, 118, 112]); else E.gable(x, z, w, d, y1, Math.min(w, d) * 0.32, 0.5, [MAT.TILE, 0, 1, 0], L.roof, { g: [MAT.PAINT, L.sd, L.fh, 0], c: L.col }); return; }
    if (b.style === STYLE.SHED && !b.kind) { E.walls(x, z, w, d, bot, y1, g, L.col, 0, y1); if (L.sd < 0.6) E.gable(x, z, w, d, y1, 2.4, 0.3, [MAT.CORR, 0, 1, 0], [120, 124, 126], { g: [MAT.CORR, L.sd, L.fh, 0], c: L.col }); else E.top(x, z, w, d, y1, [MAT.ROOF, 0, 1, 0], [130, 128, 122]); return; }
    const pr = crown ? 0 : b.h > 45 ? 1.3 : 0.9; { const q = !i && b.room; E.walls(x, z, w, d, bot, y1 + pr, g, L.col, 0, y1, !!q); if (q) { /* 有房间的底层：正面留洞，洞口那块单独画，走近了就消失 */ const [h0, h1, hy] = q.hole, z1 = d / 2, P = (a, c, u, v) => E.front(a, c, z1, w, u, v, g, L.col, y1); P(-w / 2, h0, bot, y1 + pr); P(h1, w / 2, bot, y1 + pr); P(h0, h1, bot, 0); P(h0, h1, hy, y1 + pr); if (F) { F.at(b.x, b.y, b.z, b.rot); F.front(h0, h1, z1, w, 0, hy, [st, L.sd, L.fh, L.gf + 100], L.col, y1); } } }
    if (pr) { const t = 0.35, c = L.col.map((v) => v * 0.8), iw = w - t * 2, id = d - t * 2; E.top(x, z, iw, id, y1, [MAT.ROOF, L.sd, 1, 0], [128, 126, 120]); // 女儿墙
      for (const [px, pz, pw, pd] of [[x, z + d / 2 - t / 2, w, t], [x, z - d / 2 + t / 2, w, t], [x - w / 2 + t / 2, z, t, id], [x + w / 2 - t / 2, z, t, id]]) E.top(px, pz, pw, pd, y1 + pr, [MAT.CONC, 0, 1, 0], c);
      const a = iw / 2, q = id / 2, gg = [MAT.CONC, 0, 1, 0]; for (const [p, r, n] of [[[x + a, z + q], [x - a, z + q], [0, 0, -1]], [[x - a, z - q], [x + a, z - q], [0, 0, 1]], [[x + a, z - q], [x + a, z + q], [-1, 0, 0]], [[x - a, z + q], [x - a, z - q], [1, 0, 0]]]) E.quad([p[0], y1, p[1]], [r[0], y1, r[1]], [r[0], y1 + pr, r[1]], [p[0], y1 + pr, p[1]], n, [0, 0, 1, 1], [1, 0, 1, 1], [1, 1, 1, 1], [0, 1, 1, 1], gg, c);
    } else E.top(x, z, w, d, y1, [MAT.METAL, 0, 1, 0], L.col);
  });
  if (b.kind === 'spire') { // 暮塔：竖肋和天线
    for (const [k, t0, t1] of [[1, 0, 34], [0.86, 34, 92], [0.72, 92, 152], [0.56, 152, 204], [0.38, 204, 238]]) for (const s of [-1, 1]) for (const q of [-0.42, -0.14, 0.14, 0.42]) { E.box(q * b.w * k, t0, s * (b.d * k / 2 + 0.3), 0.7, t1 - t0 + 2, 0.8, MAT.METAL, [206, 176, 120]); E.box(s * (b.w * k / 2 + 0.3), t0, q * b.d * k, 0.8, t1 - t0 + 2, 0.7, MAT.METAL, [206, 176, 120]); }
    E.box(0, 256, 0, 2.2, 26, 2.2, MAT.METAL, [214, 186, 130]); E.box(0, 282, 0, 0.8, 20, 0.8, MAT.LIGHT, [255, 90, 60], false, 2); for (const y of [34, 92, 152, 204, 238]) { const k = { 34: 1, 92: 0.86, 152: 0.72, 204: 0.56, 238: 0.38 }[y]; E.box(0, y - 0.8, 0, b.w * k + 1, 0.8, b.d * k + 1, MAT.LIGHT, [255, 190, 110], false, 1.2); }
  } else if (b.h > 110) E.box(0, b.h, 0, 0.5, 16, 0.5, MAT.METAL, [150, 150, 155]);
}

// 住宅内壳：地板、隔断、门窗框、台阶。lamps 收集门口的灯
function emitHome(E, b, q) {
  const y0 = q.y - b.y, y1 = q.y1 - b.y, { ea: a, eb: c, za, zb } = q, zi = zb - 0.24, H = y1 - y0, W = c - a, D = zi - za, wc = q.wall.slice(1), wall = [MAT.WALL, q.wall[0], 1, 0], white = [222, 218, 208], f = (u, v, l) => [u, v, l, H];
  E.quad([a, y0, zb], [c, y0, zb], [c, y0, za], [a, y0, za], [0, 1, 0], [0, 0, W, D], [W, 0, W, D], [W, D, W, D], [0, D, W, D], [MAT.FLOOR, 0.1, 1, 0], wc); E.quad([a, y1, za], [c, y1, za], [c, y1, zi], [a, y1, zi], [0, -1, 0], [0, 0, W, D], [W, 0, W, D], [W, D, W, D], [0, D, W, D], [MAT.PAINT, 0.5, 1, 0], [226, 222, 214]);
  { const [x0, x1, z0, z1] = q.bath, w = x1 - x0, d = z1 - z0, y = y0 + 0.006; E.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], [0, 0, w, d], [w, 0, w, d], [w, d, w, d], [0, d, w, d], [MAT.FLOOR, 0.4, 1, 0], wc); }
  const side = (p, r, n, l) => E.quad([p[0], y0, p[1]], [r[0], y0, r[1]], [r[0], y1, r[1]], [p[0], y1, p[1]], n, f(0, 0, l), f(l, 0, l), f(l, H, l), f(0, H, l), wall, wc); side([a, za], [c, za], [0, 0, 1], W); side([a, zi], [a, za], [1, 0, 0], D); side([c, za], [c, zi], [-1, 0, 0], D);
  const bk = (x0, x1, ya, yb) => { if (x1 - x0 > 0.01 && yb - ya > 0.01) E.quad([x1, ya, zi], [x0, ya, zi], [x0, yb, zi], [x1, yb, zi], [0, 0, -1], f(x1 - a, ya - y0, W), f(x0 - a, ya - y0, W), f(x0 - a, yb - y0, W), f(x1 - a, yb - y0, W), wall, wc); }, B = (x0, x1, ya, yb, z0, z1, k = white, m = MAT.PAINT) => { if (x1 - x0 > 0.005 && yb - ya > 0.005) E.box((x0 + x1) / 2, ya, (z0 + z1) / 2, x1 - x0, yb - ya, z1 - z0, m, k, true); };
  let u = a; for (const [x0, x1, ya, yb, door] of q.holes) { bk(u, x0, y0, y1); bk(x0, x1, y0, ya); bk(x0, x1, yb, y1); u = x1; const t = 0.045, o = zb - 0.02, n = zi - 0.02; B(x0, x0 + t, ya, yb, n, o); B(x1 - t, x1, ya, yb, n, o); B(x0, x1, yb - t, yb, n, o); if (door) { B(x0, -0.52, ya, yb, zb - 0.19, zb - 0.08); B(0.52, x1, ya, yb, zb - 0.19, zb - 0.08); B(-0.52, 0.52, y0 + 2.13, yb, zb - 0.19, zb - 0.08); } else B(x0 - 0.04, x1 + 0.04, ya - 0.03, ya + 0.03, zi - 0.09, o); } bk(u, c, y0, y1);
  // 隔断：门洞上方留过梁，两边包门套
  for (const [x0, x1, z0, z1, door] of q.parts) { const X = (x0 + x1) / 2, Z = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0, h = door ? 2.08 : 0; E.walls(X, Z, w, d, y0 + h, y1, wall, wc, y0, H); if (!door) continue; E.top(X, Z, w, d, y0 + h, [MAT.PAINT, 0.5, 1, 0], white, true); for (const s of [0, 1]) B(s ? x1 - 0.03 : x0 - 0.05, s ? x1 + 0.05 : x0 + 0.03, y0, y0 + h + 0.06, z0 - 0.015, z1 + 0.015); B(x0 - 0.05, x1 + 0.05, y0 + h, y0 + h + 0.07, z0 - 0.015, z1 + 0.015); }
  const base = (x0, x1, z0, z1) => B(x0, x1, y0, y0 + 0.1, z0, z1); base(a, c, za, za + 0.018); base(a, a + 0.018, za, zi); base(c - 0.018, c, za, zi); for (const [x0, x1, z0, z1, door] of q.parts) if (!door) base(x0 - (x1 - x0 < 0.2 ? 0.015 : 0), x1 + (x1 - x0 < 0.2 ? 0.015 : 0), z0 - (x1 - x0 < 0.2 ? 0 : 0.015), z1 + (x1 - x0 < 0.2 ? 0 : 0.015));
  const nx = Math.max(1, Math.round(W / 2.8)), nz = Math.max(1, Math.round(D / 2.8)); for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) if ((i + j) % 2) E.box(a + (i + 0.5) / nx * W, y1 - 0.06, za + (j + 0.5) / nz * D, 0.34, 0.06, 0.34, MAT.PAINT, [250, 236, 206], true, 0);
  for (let i = 0; i < q.steps; i++) { const h = (i + 1) * (y0 - q.low) / (q.steps + 1); E.box(0, q.low - 0.3, b.d / 2 + 2 + i * 0.3, 2.2, y0 - h - q.low + 0.3, 0.32, MAT.CONC, [176, 171, 162]); }
}
// 房间内壳：地板、墙、天花板、灯、橱窗框
function emitRoom(E, b, q, L, lamps) {
  const S = STYLES[q.t], y0 = q.y - b.y, y1 = q.y1 - b.y, { ea: a, eb: c, za, zb } = q, zi = zb - 0.24, wall = [MAT.WALL, S.wall[0], 1, 0], wc = S.wall.slice(1), H = y1 - y0, dark = [46, 44, 44], W = c - a, D = zi - za;
  E.quad([a, y0, zb], [c, y0, zb], [c, y0, za], [a, y0, za], [0, 1, 0], [0, 0, W, D], [W, 0, W, D], [W, D, W, D], [0, D, W, D], [MAT.FLOOR, S.floor, 1, 0], wc); E.quad([a, y1, za], [c, y1, za], [c, y1, zb], [a, y1, zb], [0, -1, 0], [0, 0, W, D], [W, 0, W, D], [W, D, W, D], [0, D, W, D], [MAT.PAINT, 0.5, 1, 0], q.t === 'club' || q.t === 'bar' ? [58, 50, 54] : [214, 210, 202]);
  const f = (u, v, l) => [u, v, l, H], side = (p, r, n, l) => E.quad([p[0], y0, p[1]], [r[0], y0, r[1]], [r[0], y1, r[1]], [p[0], y1, p[1]], n, f(0, 0, l), f(l, 0, l), f(l, H, l), f(0, H, l), wall, wc); side([a, za], [c, za], [0, 0, 1], W); side([a, zi], [a, za], [1, 0, 0], D); side([c, za], [c, zi], [-1, 0, 0], D);
  const hy = q.hole[2], B = (x0, x1, ya, yb, z0 = zi, z1 = zb - 0.02, m = MAT.PAINT, k = dark) => { if (x1 - x0 > 0.01) E.box((x0 + x1) / 2, ya, (z0 + z1) / 2, x1 - x0, yb - ya, z1 - z0, m, k, true); }; const bk = (x0, x1, ya, yb) => E.quad([x1, ya, zi], [x0, ya, zi], [x0, yb, zi], [x1, yb, zi], [0, 0, -1], f(0, ya, W), f(x1 - x0, ya, W), f(x1 - x0, yb, W), f(0, yb, W), wall, wc); bk(a, c, hy, y1);
  E.quad([q.hole[0], hy, zi], [q.hole[1], hy, zi], [q.hole[1], hy, zb], [q.hole[0], hy, zb], [0, -1, 0], [0, 0, 1, 1], [1, 0, 1, 1], [1, 1, 1, 1], [0, 1, 1, 1], [MAT.PAINT, 0.5, 1, 0], dark);
  if (q.t === 'club') { bk(a, q.dx - 0.85, y0, hy); bk(q.dx + 0.85, c, y0, hy); B(q.dx - 1.25, q.dx - 0.85, 0, hy); B(q.dx + 0.85, q.dx + 1.25, 0, hy); B(q.dx - 0.9, q.dx + 0.9, 2.45, hy); for (const s of [-1, 1]) B(q.dx + s * 1.0 - 0.03, q.dx + s * 1.0 + 0.03, 0.1, 2.7, zb, zb + 0.06, MAT.LIGHT, [255, 80, 220]); }
  else for (let i = q.i0; i < q.i1; i++) { const x0 = Math.max(a, i * q.mw - b.w / 2), x1 = Math.min(c, (i + 1) * q.mw - b.w / 2), z0 = zb - 0.17, z1 = zb - 0.1, bar = (x, ya, yb, w = 0.05) => B(x - w / 2, x + w / 2, ya, yb, z0, z1); B(x0, x0 + 0.13, 0, hy); B(x1 - 0.13, x1, 0, hy); if (q.ea > -b.w / 2 + 0.3 && i === q.i0) B(q.hole[0] - 0.01, a + 0.02, 0, hy); B(x0, x1, hy - 0.06, hy, z0, z1); if (i === q.db) B(x0, x1, 2.32, 2.37, z0, z1);
    if (i === q.db) { bar(q.dx - 0.8, y0, 2.35, 0.07); bar(q.dx + 0.8, y0, 2.35, 0.07); B(x0, q.dx - 0.8, 0, y0 + 0.12, z0, z1); B(q.dx + 0.8, x1, 0, y0 + 0.12, z0, z1); } }
  const nx = Math.max(1, Math.round(W / 2.8)), nz = Math.max(1, Math.round(D / 2.8)), col = S.light.map((v) => Math.min(255, 170 * Math.sqrt(v))); for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const x = a + (i + 0.5) / nx * W, z = za + (j + 0.5) / nz * D; if (q.t === 'lobby') E.box(x, y1 - 0.05, z, 1.5, 0.05, 1.5, MAT.LAMP, col, true, 1.7); else if (q.t === 'mart' || q.t === 'barber' || q.t === 'cloth') E.box(x, y1 - 0.05, z, 1.2, 0.05, 0.22, MAT.LAMP, col, true, 2.2); else if (q.t === 'club') E.box(x, y1 - 0.12, z, 0.2, 0.12, 0.2, MAT.LAMP, [[255, 60, 200], [60, 120, 255], [255, 120, 40]][(i + j) % 3], true, 5); else E.box(x, y1 - 0.04, z, 0.2, 0.04, 0.2, MAT.LAMP, col, true, 3); }
  const F0 = 0.09; for (const [x, z, w, d] of [[(a + c) / 2, za + 0.015, W, 0.03], [a + 0.015, (za + zi) / 2, 0.03, D], [c - 0.015, (za + zi) / 2, 0.03, D]]) E.box(x, y0, z, w, F0, d, MAT.PAINT, dark); const [r, g, bl] = S.light; if (q.roof) lamps.push(q.roof.x, q.roof.y, q.roof.z, 10, 0.9, 0.68, 0.42); lamps.push(q.out.x, b.y, q.out.z, 7, r * 0.5, g * 0.5, bl * 0.5);
}
export function emitDetail(E, b, lamps, fit = []) { // 近景细节
  const r = rng(b.seed ^ 0x9e37), L = look(b), M = masses(b), { style: st } = b, dark = L.col.map((c) => c * 0.62), lite = L.col.map((c) => Math.min(255, c * 1.14)), W = b.w, D = b.d, H = M[0][5]; E.at(b.x, b.y, b.z, b.rot);
  if (b.room) if (b.room.t === 'house') emitHome(E, b, b.room); else emitRoom(E, b, b.room, L, lamps); const front = D / 2, wx = (lx, lz) => [b.x + lx * E.c + lz * E.s, b.z - lx * E.s + lz * E.c], at = (x, y, z) => { const p = wx(x, z); return [p[0], b.y + y, p[1]]; }; // fit：挂在墙上的扫描件 [种类, x, y, z, 朝向]…
  const hang = (x, y, z) => { fit.push(0, ...at(x, y, z + 0.27), b.rot); for (const s of [-0.28, 0.28]) { E.box(x + s, y - 0.05, z + 0.24, 0.04, 0.05, 0.48, MAT.METAL, [70, 70, 68], true); E.box(x + s, y - 0.34, z + 0.02, 0.04, 0.3, 0.04, MAT.METAL, [70, 70, 68], true); } };
  const roofStuff = (x, z, w, d, y) => { // 屋顶设备
    const n = Math.min(7, 1 + Math.floor(w * d / 90)); for (let i = 0; i < n; i++) { const a = r.range(-0.36, 0.36) * w, q = r.range(-0.36, 0.36) * d, t = r(), R0 = b.room?.roof; if (R0 && Math.abs(R0.y - b.y - y) < 0.1 && Math.hypot(x + a - R0.lx, z + q - R0.lz - 1.5) < 5.2) { if (t < 0.6) r(); continue; } if (t < 0.6) { const s = r.range(1, 2.2); E.box(x + a, y, z + q, s * 1.3, s * 0.8, s, MAT.METAL, [168, 170, 170]); E.box(x + a, y + s * 0.8, z + q, s * 0.7, 0.12, s * 0.7, MAT.PAINT, [50, 52, 54]); } else if (t < 0.8) E.box(x + a, y, z + q, 2.8, 2.5, 3.2, MAT.CONC, dark); else { E.box(x + a, y, z + q, 0.4, 1.1, 0.4, MAT.METAL, [150, 150, 150]); E.box(x + a, y + 1.1, z + q, 0.6, 0.2, 0.6, MAT.METAL, [130, 130, 130]); } }
    if (y > 12 && y < 40 && r.chance(0.28) && !b.room?.roof) { const a = w * 0.22, q = -d * 0.2; for (const i of [-1, 1]) for (const j of [-1, 1]) E.box(x + a + i, y, z + q + j, 0.16, 2.2, 0.16, MAT.METAL, [90, 80, 72]); E.box(x + a, y + 2.2, z + q, 2.7, 2.6, 2.7, MAT.WOOD, [120, 84, 58]); E.gable(x + a, z + q, 2.8, 2.8, y + 4.8, 0.8, 0.1, [MAT.METAL, 0, 1, 0], [90, 92, 94], { g: [MAT.METAL, 0, 1, 0], c: [90, 92, 94] }); }
  };
  if (st === STYLE.HOUSE) {
    const y = 0.35; E.box(0, 0, front + 0.9, Math.min(4.4, W * 0.45), y, 1.9, MAT.CONC, [170, 165, 156]); { const c = r.pick([[120, 50, 40], [50, 80, 90], [90, 66, 46], [40, 60, 48]]); if (!b.room) E.box(0, y, front + 0.04, 1.1, 2.2, 0.1, MAT.WOOD, c); } for (const [gx, gz, gw, gd] of M.slice(1)) { /* 车库：卷帘门、门框和壁灯 */ const z = gz + gd / 2, w = gw - 1.1; E.box(gx, 0, z + 0.03, w + 0.3, 2.5, 0.08, MAT.PAINT, [226, 222, 212]); E.box(gx, 0.02, z + 0.06, w, 2.3, 0.07, MAT.CORR, lite); E.box(gx, 1.0, z + 0.11, 0.3, 0.05, 0.05, MAT.METAL, [70, 70, 72]); E.box(gx, 2.62, z + 0.12, 0.2, 0.14, 0.2, MAT.LIGHT, [255, 206, 140], true, 1.2); E.box(gx, -0.06, z + 1.7, w + 0.5, 0.1, 3.4, MAT.CONC, [164, 160, 152]); } for (const s of [-1, 1]) E.box(s * Math.min(2, W * 0.2), y, front + 1.7, 0.16, 2.5, 0.16, MAT.PAINT, [226, 222, 212]); E.box(0, y + 2.5, front + 0.95, Math.min(4.8, W * 0.5), 0.18, 2.1, MAT.TILE, L.roof, true);
    E.box(0.8, y + 2.1, front + 0.12, 0.16, 0.24, 0.14, MAT.LIGHT, [255, 196, 120], false, 1.6); const l = wx(0.8, front + 1.4); lamps.push(l[0], b.y, l[1], 6, 0.5, 0.33, 0.16);
    if (r.chance(0.6)) { const x = (r.chance(0.5) ? 1 : -1) * W * 0.3; E.box(x, H, -D * 0.18, 0.9, Math.min(W, D) * 0.32 + 0.9, 0.7, MAT.PAINT, [140, 88, 70]); }
    if (r.chance(0.7)) { const z = front + 4.6; for (const s of [-1, 1]) { const len = W * 0.5 + 1; E.box(s * (len / 2 + 1.1), 0, z, len, r.range(0.7, 1), 0.7, MAT.HEDGE, [62, 92, 44]); } } else for (let x = -W * 0.7; x <= W * 0.7; x += 0.34) if (Math.abs(x) > 1.1) E.box(x, 0, front + 4.6, 0.1, 0.85, 0.05, MAT.PAINT, [222, 220, 212]);
    if (r.chance(0.35)) { E.box(-W * 0.2, 0.02, -D / 2 - 4.4, 6.2, 0.14, 3.8, MAT.CONC, [186, 182, 172]); E.box(-W * 0.2, 0.1, -D / 2 - 4.4, 5.4, 0.09, 3, MAT.GLASS, [70, 170, 190]); } return;
  }
  if (st === STYLE.SHED) {
    const n = Math.max(1, Math.floor(W / 11)); for (let i = 0; i < n; i++) { const x = (i + 0.5) / n * W - W / 2; E.box(x, 0, front + 0.05, 4.4, 4.2, 0.12, MAT.CORR, b.kind ? [70, 76, 82] : r.pick([[150, 156, 158], [96, 116, 126], [160, 96, 60]])); E.box(x, 4.3, front + 0.9, 5, 0.12, 1.8, MAT.METAL, [120, 124, 126], true); E.box(x, 4.7, front + 0.3, 0.5, 0.25, 0.5, MAT.LIGHT, [255, 214, 160], false, 1.5); const l = wx(x, front + 3); lamps.push(l[0], b.y, l[1], 10, 0.9, 0.7, 0.45); }
    if (!b.kind) return;
  }
  if (L.gf) { // 沿街店面：雨棚、招牌、灯箱
    const g = L.gf, tall = b.h > 45, n = tall ? Math.max(1, Math.round(W / 14)) : units(W), w = W / n; E.box(0, g - 0.42, front + 0.12, W + 0.2, 0.42, 0.3, MAT.CONC, dark, true);
    { const bw = W / bays(W), pc = L.col.map((c) => c * 0.92); for (let i = 0; i * bw <= W + 0.01; i++) { const x = Math.min(W / 2 - 0.13, Math.max(-W / 2 + 0.13, i * bw - W / 2)); E.box(x, 0, front + 0.07, 0.24, g - 0.62, 0.14, MAT.PAINT, pc); E.box(x, 0, front + 0.1, 0.32, 0.38, 0.2, MAT.CONC, dark); E.box(x, g - 0.72, front + 0.1, 0.34, 0.16, 0.22, MAT.PAINT, lite, true); } E.box(0, g, front + 0.16, W + 0.3, 0.07, 0.38, MAT.CONC, lite, true); } // 壁柱和店面檐线
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * w - W / 2; if (tall) { if (i === n >> 1) { E.box(x, g - 1.4, front + 1.7, 7, 0.3, 3.4, MAT.METAL, [60, 62, 66], true); E.box(x, g - 1.46, front + 1.7, 6.4, 0.06, 2.9, MAT.LIGHT, [255, 226, 180], true, 1.1); const l = wx(x, front + 2.4); lamps.push(l[0], b.y, l[1], 11, 1.1, 0.8, 0.5); } continue; }
      const id0 = r.int(32), q = b.room, id = q && x > q.ea - 1 && x < q.eb + 1 ? q.sign : ((l) => l[id0 % l.length])(SIGNS[shopOf(L.sd, i)]), c = r.pick([[158, 54, 46], [38, 92, 96], [196, 142, 60], [46, 62, 104], [70, 100, 62], [190, 184, 170]]), sw = Math.min(w * 0.86, 6), sh = sw / 5.2;
      if (r.chance(0.72)) { const y = g - 0.75 - 0.35, a = x - w * 0.42, q = x + w * 0.42, z0 = front + 0.05, z1 = front + 1.35, gg = [MAT.CLOTH, id / 32, 1, 0], f = (u, v) => [u, v, 1, 1]; E.quad([a, y - 0.55, z1], [q, y - 0.55, z1], [q, y, z0], [a, y, z0], [0, 0.92, 0.39], f(a, 0), f(q, 0), f(q, 1), f(a, 1), gg, c); E.quad([a, y - 0.85, z1], [q, y - 0.85, z1], [q, y - 0.55, z1], [a, y - 0.55, z1], [0, 0, 1], f(a, 0), f(q, 0), f(q, 0.4), f(a, 0.4), gg, c); E.quad([q, y - 0.56, z1], [a, y - 0.56, z1], [a, y - 0.01, z0], [q, y - 0.01, z0], [0, -0.92, -0.39], f(a, 0), f(q, 0), f(q, 1), f(a, 1), gg, c.map((v) => 40 + v * 0.7)); }
      const u0 = (id % 4) / 4, v0 = Math.floor(id / 4) / 16, y = g + 0.05, out = st === STYLE.STONE && b.h < 45 ? 0.2 : 0, z = front + 0.2 + out; /* 石墙有通高的壁柱，招牌挂在壁柱外面 */ E.box(x, y - 0.06, front + 0.09 + out / 2, sw + 0.16, sh + 0.12, 0.18 + out, MAT.PAINT, [26, 26, 30], true); E.quad([x - sw / 2, y, z], [x + sw / 2, y, z], [x + sw / 2, y + sh, z], [x - sw / 2, y + sh, z], [0, 0, 1], [u0, v0, 1, 1], [u0 + 0.25, v0, 1, 1], [u0 + 0.25, v0 + 1 / 16, 1, 1], [u0, v0 + 1 / 16, 1, 1], [MAT.SIGN, r(), 1, 1.5], [255, 255, 255]);
      for (const q of [-0.32, 0, 0.32]) { const X = x + q * sw; E.box(X, y + sh + 0.02, front + 0.34 + out / 2, 0.025, 0.025, 0.6 + out, MAT.METAL, [40, 42, 44], true); E.box(X, y + sh - 0.04, front + 0.62 + out, 0.15, 0.09, 0.13, MAT.METAL, [40, 42, 44]); E.box(X, y + sh - 0.055, front + 0.62 + out, 0.11, 0.015, 0.1, MAT.LIGHT, [255, 220, 170], true, 1.6); } // 招牌射灯
      if (!i && !tall) { /* 侧面和背面的橱窗也把光洒到巷子里 */ const c = [0.62, 0.45, 0.28], put = (x, z) => { const l = wx(x, z); lamps.push(l[0], b.y, l[1], 7.5, ...c); }; for (let k = 0, m = Math.max(1, Math.round(D / 8)); k < m; k++) for (const s of [1, -1]) put(s * (W / 2 + 1.5), (k + 0.5) / m * D - D / 2); for (let k = 0, m = Math.max(1, Math.round(W / 8)); k < m; k++) put((k + 0.5) / m * W - W / 2, -front - 1.5); }
      const l = wx(x, front + 1.8), gl = r.pick([[1.1, 0.72, 0.4], [1, 0.62, 0.34], [0.75, 0.85, 0.9]]); lamps.push(l[0], b.y, l[1], 6.5, gl[0] * 0.7, gl[1] * 0.7, gl[2] * 0.7);
    }
    if (!tall) { for (let i = 0; i <= n; i++) if (r.chance(0.5)) { const x = Math.max(-W / 2 + 0.24, Math.min(W / 2 - 0.24, i * w - W / 2)); fit.push(2, ...at(x, 2.55, front + 0.27), b.rot); E.box(x, 2.6, front + 0.31, 0.07, 0.07, 0.07, MAT.LIGHT, [255, 206, 140], true, 1.8); } if (r.chance(0.3)) fit.push(3, ...at(W / 2 - 0.5, g - 1.0, front + 0.28), b.rot); }
    const old = b.zone === 'old'; if (!tall && b.h > 8.5 && r.chance(old ? 0.8 : 0.25)) { // 竖招牌
      const id = r.int(32), s = r.chance(0.5) ? 1 : -1, h = Math.min(b.h - g - 1.2, r.range(3.4, 5.2)), w2 = h / 4.4, x = s * (W / 2 - 0.3), z = front + 0.25 + w2 / 2, y = g + 0.9, u0 = (id % 16) / 16, v0 = 0.5 + (id >> 4) / 4; E.box(x, y - 0.08, z, 0.2, h + 0.16, w2 + 0.16, MAT.PAINT, [24, 24, 28], true);
      for (const q of [1, -1]) { const X = x + q * 0.115, a = q > 0 ? 1 : -1; E.quad([X, y, z + a * w2 / 2], [X, y, z - a * w2 / 2], [X, y + h, z - a * w2 / 2], [X, y + h, z + a * w2 / 2], [q, 0, 0], [u0, v0, 1, 1], [u0 + 1 / 16, v0, 1, 1], [u0 + 1 / 16, v0 + 0.25, 1, 1], [u0, v0 + 0.25, 1, 1], [MAT.SIGN, r(), 1, 2.1], [255, 255, 255]); }
      const neon = [[1.5, 0.25, 0.45], [0.2, 0.95, 1.3], [1.4, 0.75, 0.2], [0.75, 0.35, 1.5], [0.3, 1.2, 0.6]][id % 5], l = wx(x, z + 1.4); lamps.push(l[0], b.y, l[1], 9, neon[0] * 0.8, neon[1] * 0.8, neon[2] * 0.8);
    }
  }
  if (b.kind && b.kind !== 'spire') { const c = { garage: [255, 140, 40], arms: [255, 80, 60], home: [255, 210, 120], hospital: [80, 255, 170], police: [80, 140, 255], diner: [255, 90, 140], club: [220, 70, 255] }[b.kind] || [255, 255, 255]; E.box(0, Math.min(H, 9) - 0.3, front + 0.2, W * 0.8, 0.14, 0.14, MAT.LIGHT, c, true, 2.6); for (const s of [-1, 1]) E.box(s * W * 0.4, 0, front + 0.2, 0.06, Math.min(H, 9) - 0.3, 0.06, MAT.LIGHT, c, false, 2.6); const l = wx(0, front + 3); lamps.push(l[0], b.y, l[1], 13, c[0] / 190, c[1] / 190, c[2] / 190); }
  const dentil = (y, h, w, gap) => { for (const [len, d, side] of [[W, front, 0], [D, W / 2, 1]]) { const n = Math.min(70, Math.floor(len / gap)); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n * len - len / 2; if (side) for (const s of [1, -1]) E.box(s * (d + 0.12), y, t, 0.24, h, w, MAT.CONC, lite, true); else E.box(t, y, d + 0.12, w, h, 0.24, MAT.CONC, lite, true); } } }; // 檐下齿饰
  const fl0 = L.gf || 0.4, nF = Math.floor((H - fl0) / L.fh), nx = Math.max(1, Math.floor(W / (st === STYLE.FLATS ? 3.4 : st === STYLE.BRICK ? 2.6 : 2.4))), cw = W / nx;
  if (st === STYLE.FLATS) { // 阳台
    const mode = r.int(3); for (let f = mode === 2 ? 1 : 0; f < Math.min(nF, 16); f++) for (let i = 0; i < nx; i++) { if (mode === 1 ? i % 2 : mode === 2 ? (i + f) % 3 === 0 : false) continue; const x = (i + 0.5) * cw - W / 2, y = fl0 + f * L.fh; E.box(x, y - 0.06, front + 0.6, cw * 0.92, 0.16, 1.2, MAT.CONC, lite, true); E.box(x, y + 0.12, front + 1.17, cw * 0.9, 0.9, 0.05, MAT.RAIL, [110, 140, 146]); E.box(x, y + 1.02, front + 1.17, cw * 0.92, 0.05, 0.08, MAT.METAL, [70, 72, 74]); if (r.chance(0.16)) E.box(x + cw * 0.25, y + 0.1, front + 0.8, 0.5, r.range(0.5, 0.9), 0.4, MAT.HEDGE, [66, 104, 48]); }
  } else if (st === STYLE.STONE) { for (let f = 1; f < Math.min(nF, 14); f += 3) E.box(0, fl0 + f * L.fh - 0.12, 0, W + 0.36, 0.24, D + 0.36, MAT.CONC, lite, true); E.box(0, H - 0.62, 0, W + 0.3, 0.2, D + 0.3, MAT.CONC, lite, true); E.box(0, H - 0.18, 0, W + 0.62, 0.2, D + 0.62, MAT.CONC, lite, true); E.box(0, H + 0.02, 0, W + 1.0, 0.3, D + 1.0, MAT.CONC, lite, true); E.box(0, H + 0.32, 0, W + 1.16, 0.12, D + 1.16, MAT.CONC, lite, true); if (b.h < 70) dentil(H - 0.42, 0.26, 0.22, 0.52); if (b.h < 45) for (let i = 0; i <= nx; i += 2) E.box(i * cw - W / 2, fl0, front + 0.12, 0.42, H - fl0, 0.3, MAT.CONC, lite); }
  else if (st === STYLE.BRICK || st === STYLE.SHOP) {
    E.box(0, H + 0.3, 0, W + 0.34, 0.16, D + 0.34, MAT.CONC, lite, true); E.box(0, H + 0.62, 0, W + 0.66, 0.2, D + 0.66, MAT.CONC, lite, true); E.box(0, H + 0.82, 0, W + 0.8, 0.1, D + 0.8, MAT.CONC, lite, true); dentil(H + 0.44, 0.18, 0.2, 0.62); for (let f = 0; f < Math.min(nF, 9); f++) for (let i = 0; i < nx; i++) { const x = (i + 0.5) * cw - W / 2, y = fl0 + f * L.fh; E.box(x, y + L.fh * 0.22, front + 0.08, cw * 0.56, 0.1, 0.22, MAT.CONC, lite, true); if (r.chance(b.zone === 'old' ? 0.34 : 0.14) && (f || !L.gf)) hang(x + cw * 0.1, y - 0.24, front); }
    if (H > 11 && r.chance(0.5)) { const x = (r.chance(0.5) ? 1 : -1) * W * 0.24; for (let f = L.gf ? 1 : 0; f < Math.min(nF, 8); f++) { const y = fl0 + f * L.fh + 0.3; E.box(x, y, front + 0.6, 3, 0.06, 1, MAT.METAL, [52, 50, 50], true); E.box(x, y + 0.9, front + 1.08, 3, 0.05, 0.05, MAT.METAL, [52, 50, 50]); E.box(x, y + 0.45, front + 1.08, 3, 0.04, 0.04, MAT.METAL, [52, 50, 50]); for (const s of [-1.48, 0, 1.48]) E.box(x + s, y, front + 1.08, 0.05, 0.95, 0.05, MAT.METAL, [52, 50, 50]); for (let k = 0; k < 8; k++) E.box(x - 1 + k * 0.26, y + k * L.fh / 8, front + 0.55, 0.26, 0.04, 0.55, MAT.METAL, [58, 56, 56], true); } } // 消防梯
    if (r.chance(0.6)) { const x = W / 2 - 0.35, c = r.pick([[96, 92, 88], [58, 60, 60], [120, 96, 74]]); E.pipe(x, 0.12, front + 0.12, 0.055, H - 0.1, MAT.METAL, c); for (let y = 1.4; y < H; y += 2.6) { E.pipe(x, y, front + 0.12, 0.072, 0.1, MAT.METAL, c); E.box(x, y + 0.02, front + 0.05, 0.16, 0.05, 0.1, MAT.METAL, c, true); } E.box(x, H - 0.1, front + 0.14, 0.26, 0.24, 0.24, MAT.METAL, c, true); } /* 落水管 */ if (r.chance(0.5)) fit.push(1, ...at(-W / 2 + r.range(0.9, 1.6), 1.15, front + 0.055), b.rot);
  } else if (st === STYLE.MODERN && b.h < 60) { for (let f = 0; f < Math.min(nF, 12); f++) E.box(0, fl0 + f * L.fh - 0.1, 0.25, W + 0.5, 0.24, D + 0.8, MAT.CONC, lite, true); }
  else if (st === STYLE.GLASS && b.h < 220) { const n = Math.max(2, Math.floor(W / 6)); for (let i = 0; i <= n; i++) E.box(i / n * W - W / 2, 0, front + 0.1, 0.22, H, 0.3, MAT.METAL, [150, 156, 160]); }
  for (const m of M) if (m[5] < 90) roofStuff(m[0], m[1], m[2] * 0.9, m[3] * 0.9, m[5]);
}
