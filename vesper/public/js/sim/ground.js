// 地面高度、材质和静态碰撞。所有查询都走网格索引，每次只看附近几个格子。
import { SIZE, WIDE, HALF, CELL, N, NX, CURB, ROAD, OCC, masses, sampleEdge } from './world.js';
import { clamp, lerp } from './rng.js';
import { makeRooms, roomBoxes } from './rooms.js';

export const SURF = { ROAD: 0, WALK: 1, GRASS: 2, SAND: 3, WATER: 4, ROOF: 5, DIRT: 6 };
const GC = 32, GN = WIDE / GC, GM = SIZE / GC, gi = (v) => clamp(Math.floor((v + HALF) / GC), 0, GN - 1), gj = (v) => clamp(Math.floor((v + HALF) / GC), 0, GM - 1);

export class Ground {
  constructor(w) {
    this.w = w; this.H = w.H; this.occ = w.occ;
    this.segs = Array.from({ length: GN * GM }, () => []); this.nodesIn = Array.from({ length: GN * GM }, () => []);
    this.boxes = Array.from({ length: GN * GM }, () => []); this.posts = Array.from({ length: GN * GM }, () => []);
    this.stampId = 1;
    const put = (grid, x0, z0, x1, z1, v) => { for (let j = gj(z0); j <= gj(z1); j++) for (let i = gi(x0); i <= gi(x1); i++) grid[j * GN + i].push(v); };
    for (const e of w.edges) { const m = e.half + e.sw + 1; for (let i = 0; i < e.n - 1; i++) put(this.segs, Math.min(e.x[i], e.x[i + 1]) - m, Math.min(e.z[i], e.z[i + 1]) - m, Math.max(e.x[i], e.x[i + 1]) + m, Math.max(e.z[i], e.z[i + 1]) + m, { e, i }); }
    for (const v of w.nodes) put(this.nodesIn, v.x - v.r - 6, v.z - v.r - 6, v.x + v.r + 6, v.z + v.r + 6, v);
    if (!w.rooms) w.rooms = makeRooms(w, (x, z) => this.terrain(x, z));
    for (const b of w.buildings) { const c = Math.cos(b.rot), s = Math.sin(b.rot); if (b.room) roomBoxes(b, b.room, (q) => this.addBox(q)); for (const [mx, mz, mw, md, y0, y1] of b.room ? masses(b).slice(1) : masses(b)) this.addBox({ x: b.x + mx * c + mz * s, z: b.z - mx * s + mz * c, hw: mw / 2, hd: md / 2, c, s, y0: b.y + (y0 || -6), y1: b.y + y1, b }); }
    for (const p of w.props) { const c = Math.cos(p.rot), s = Math.sin(p.rot), at = (x, z, hw, hd, y0, y1) => this.addBox({ x: p.x + x * c + z * s, z: p.z - x * s + z * c, hw, hd, c, s, y0: p.y + y0, y1: p.y + y1 }); if (p.t === 'boulder') at(0, 0, 1.3 * p.k, p.k, -1, 0.95 * p.k); else if (p.t === 'gantry') { at(-8.7, 0, 0.5, 0.5, -1, 7.4); at(8.7, 0, 0.5, 0.5, -1, 7.4); } else if (p.t === 'stand') { for (let i = 0; i < 9; i++) at(0, -4 + i * 0.85, 13, 0.43, -1, 0.9 + i * 0.46); at(0, 3.35, 13, 0.12, -1, 5.8); } }
    for (const c of w.crates) this.addBox({ x: c.x, z: c.z, hw: 1.22, hd: 6.05, c: Math.cos(c.rot), s: Math.sin(c.rot), y0: c.y, y1: c.y + 2.6 });
  }
  addBox(b) { // 旋转矩形柱体；本地 X 轴 = (c, -s)，本地 Z 轴 = (s, c)
    b.r = Math.hypot(b.hw, b.hd); b.seen = 0;
    for (let j = gj(b.z - b.r); j <= gj(b.z + b.r); j++) for (let i = gi(b.x - b.r); i <= gi(b.x + b.r); i++) this.boxes[j * GN + i].push(b);
    return b;
  }
  addPost(p) { this.posts[gj(p.z) * GN + gi(p.x)].push(p); return p; } // 树、灯柱：{x,z,r,h,...}
  terrain(x, z) {
    const u = clamp((x + HALF) / CELL, 0, NX - 1.001), v = clamp((z + HALF) / CELL, 0, N - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * NX + i, H = this.H;
    return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + NX] * (1 - a) + H[k + NX + 1] * a) * b;
  }
  occAt(x, z) { return this.occ[clamp(Math.round((z + HALF) / CELL), 0, N - 1) * NX + clamp(Math.round((x + HALF) / CELL), 0, NX - 1)]; }
  // 道路表面：返回高度，没有路则返回 -Infinity。结果的种类写在 this.kind，所在道路写在 this.edge
  road(x, z, y) {
    const k = gj(z) * GN + gi(x), S = this.segs[k]; let best = -Infinity, kind = 0; this.edge = null; let bl = 1e9, wk = -Infinity, wl = 1e9, we = null, ws = 0; // 车行道和人行道各取最近的一段，最后再合并
    for (let q = 0; q < S.length; q++) {
      const { e, i } = S[q], x0 = e.x[i], z0 = e.z[i], dx = e.x[i + 1] - x0, dz = e.z[i + 1] - z0, l2 = dx * dx + dz * dz, t = clamp(((x - x0) * dx + (z - z0) * dz) / l2, 0, 1), px = x - x0 - dx * t, pz = z - z0 - dz * t, d = Math.sqrt(px * px + pz * pz);
      if (d > e.half + e.sw + 0.4) continue;
      const h = e.y[i] + (e.y[i + 1] - e.y[i]) * t; if (h > y + 2.2) continue;
      const s = e.s[i] + (e.s[i + 1] - e.s[i]) * t, inX = s < e.trimA || s > e.len - e.trimB; // 路口范围内由路口判断路沿
      if (d <= e.half || inX && d <= e.half) { if (best === -Infinity || h > best + 2.5 || h > best - 2.5 && d < bl) { best = h; kind = 0; bl = d; this.edge = e; this.s = s; } }
      else if (!inX && (wk === -Infinity || h > wk + 2.5 || h > wk - 2.5 && d < wl)) { wk = h + (ROAD[e.type].curb ? CURB : 0); wl = d; we = e; ws = s; }
    }
    if (we && (best === -Infinity || we !== this.edge && wk > best + 2.5)) { best = wk; kind = 1; this.edge = we; this.s = ws; }
    const V = this.nodesIn[k];
    for (let q = 0; q < V.length; q++) { const v = V[q]; if (!v.poly || v.y > y + 2.2 || v.y < best - 1) continue; if (inPoly(v.poly, x, z)) { if (best === -Infinity || kind) { best = v.y; kind = 0; } } else if (best === -Infinity && inPoly(v.outer, x, z)) { best = v.y + (v.curb ? CURB : 0); kind = 1; } }
    this.kind = kind; return best;
  }
  // 站在 (x, z)、高度约为 y 的物体脚下是什么
  height(x, z, y = 1e3) {
    const t = this.terrain(x, z); let h = this.road(x, z, y), kind = this.kind === 0 ? SURF.ROAD : SURF.WALK;
    if (h < t - 1.2 || h === -Infinity) { h = t; const o = this.occAt(x, z); kind = o === OCC.SAND ? SURF.SAND : o === OCC.PAVE || o === OCC.WALK || o === OCC.BUILD ? SURF.WALK : o === OCC.FARM || o >= OCC.RED ? SURF.DIRT : o === OCC.HOLD ? SURF.ROAD : t < 1.5 ? SURF.SAND : SURF.GRASS; }
    const B = this.boxes[gj(z) * GN + gi(x)];
    for (let q = 0; q < B.length; q++) { const b = B[q]; if (b.y1 <= h || b.y1 > y + 0.7) continue; const dx = x - b.x, dz = z - b.z; if (Math.abs(dx * b.c - dz * b.s) <= b.hw && Math.abs(dx * b.s + dz * b.c) <= b.hd) { h = b.y1; kind = SURF.ROOF; } }
    this.surf = kind; return h;
  }
  near(x, z, r, fn) { // 附近的静态盒子，每个只访问一次
    const id = ++this.stampId;
    for (let j = gj(z - r); j <= gj(z + r); j++) for (let i = gi(x - r); i <= gi(x + r); i++) { const B = this.boxes[j * GN + i]; for (let q = 0; q < B.length; q++) { const b = B[q]; if (b.seen === id) continue; b.seen = id; const dx = x - b.x, dz = z - b.z, R = r + b.r; if (dx * dx + dz * dz < R * R) fn(b); } }
  }
  nearPosts(x, z, r, fn) { for (let j = gj(z - r); j <= gj(z + r); j++) for (let i = gi(x - r); i <= gi(x + r); i++) { const P = this.posts[j * GN + i]; for (let q = 0; q < P.length; q++) { const p = P[q], dx = x - p.x, dz = z - p.z; if (!p.gone && dx * dx + dz * dz < (r + p.r) ** 2) fn(p); } } }
  // 圆柱体推出墙外；返回是否碰到
  pushCircle(o, r, y0, y1) {
    let hit = false;
    this.near(o.x, o.z, r, (b) => {
      if (y1 < b.y0 || y0 > b.y1 - 0.35) return;
      const dx = o.x - b.x, dz = o.z - b.z, u = dx * b.c - dz * b.s, v = dx * b.s + dz * b.c, cu = clamp(u, -b.hw, b.hw), cv = clamp(v, -b.hd, b.hd); let nu = u - cu, nv = v - cv, d = Math.hypot(nu, nv), p;
      if (d >= r) return;
      if (d > 1e-5) { p = r - d; nu /= d; nv /= d; } else { const a = b.hw - Math.abs(u), c = b.hd - Math.abs(v); if (a < c) { nu = Math.sign(u) || 1; nv = 0; p = a + r; } else { nu = 0; nv = Math.sign(v) || 1; p = c + r; } }
      o.x += (nu * b.c + nv * b.s) * p; o.z += (-nu * b.s + nv * b.c) * p; hit = true;
    });
    this.nearPosts(o.x, o.z, r, (p) => { if (y0 > p.y + p.h) return; const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz) || 1e-4, k = r + p.r - d; if (k > 0) { o.x += dx / d * k; o.z += dz / d * k; hit = true; } });
    return hit;
  }
  // 射线打到最近的墙或地形，返回距离
  ray(ox, oy, oz, dx, dy, dz, max, thru) { // thru：看穿橱窗玻璃
    let best = max; this.hitN = this.hitB = null; const id = ++this.stampId;
    const test = (b) => {
      if (thru && b.pane >= 0) return;
      const px = ox - b.x, pz = oz - b.z, u = px * b.c - pz * b.s, v = px * b.s + pz * b.c, du = dx * b.c - dz * b.s, dv = dx * b.s + dz * b.c; let a = 0, z = best, ax = -1;
      const slab = (p, d, lo, hi, k) => { if (Math.abs(d) < 1e-9) return p >= lo && p <= hi; let t0 = (lo - p) / d, t1 = (hi - p) / d; if (t0 > t1) { const t = t0; t0 = t1; t1 = t; } if (t0 > a) { a = t0; ax = k; } if (t1 < z) z = t1; return a <= z; };
      if (slab(u, du, -b.hw, b.hw, 0) && slab(v, dv, -b.hd, b.hd, 1) && slab(oy, dy, b.y0, b.y1, 2) && a < best && ax >= 0) { best = a; this.hitB = b; const g = -Math.sign(ax === 0 ? du : ax === 1 ? dv : dy); this.hitN = ax === 0 ? [b.c * g, 0, -b.s * g] : ax === 1 ? [b.s * g, 0, b.c * g] : [0, g, 0]; }
    };
    // 沿射线逐格走
    let i = gi(ox), j = gi(oz); const si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1, tdx = Math.abs(GC / (dx || 1e-9)), tdz = Math.abs(GC / (dz || 1e-9));
    let tx = ((i + (dx > 0 ? 1 : 0)) * GC - HALF - ox) / (dx || 1e-9), tz = ((j + (dz > 0 ? 1 : 0)) * GC - HALF - oz) / (dz || 1e-9);
    for (let n = 0; n < 200; n++) { const B = this.boxes[j * GN + i]; for (let q = 0; q < B.length; q++) { const b = B[q]; if (b.seen !== id) { b.seen = id; test(b); } } const t = Math.min(tx, tz); if (t > best) break; if (tx < tz) { i += si; tx += tdx; } else { j += sj; tz += tdz; } if (i < 0 || j < 0 || i >= GN || j >= GN) break; }
    const step = 3; for (let t = step; t < best; t += step) { const y = oy + dy * t, h = this.terrain(ox + dx * t, oz + dz * t); if (y < h) { let a = t - step, b = t; for (let q = 0; q < 6; q++) { const m = (a + b) / 2; if (oy + dy * m < this.terrain(ox + dx * m, oz + dz * m)) b = m; else a = m; } best = a; this.hitN = [0, 1, 0]; this.hitB = null; break; } }
    return best;
  }
}
export function inPoly(P, x, z) { let c = false; for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) if ((P[i + 1] > z) !== (P[j + 1] > z) && x < (P[j] - P[i]) * (z - P[i + 1]) / (P[j + 1] - P[i + 1]) + P[i]) c = !c; return c; }

// 路口的多边形：车行道边线和人行道外沿，画面与物理用同一份
export function buildJunctions(w) {
  for (const v of w.nodes) {
    const L = v.edges, poly = [], outer = [], corners = [];
    const end = (r, k) => { const e = w.edges[r.e], s = r.out ? e.trimA : e.len - e.trimB, p = sampleEdge(e, s, {}), sg = r.out ? 1 : -1, l = k * sg; return (off) => [p.x - p.dz * l * off, p.z + p.dx * l * off]; };
    for (let i = 0; i < L.length; i++) {
      const a = L[i], b = L[(i + 1) % L.length], ea = w.edges[a.e], eb = w.edges[b.e], fa = end(a, 1), fb = end(b, -1); // a 的角度增大侧 = 右侧
      const A = fa(ea.half), B = fb(eb.half), A2 = fa(ea.half + ea.sw), B2 = fb(eb.half + eb.sw);
      const X = (p, q) => { const c = a.dx * b.dz - a.dz * b.dx; if (Math.abs(c) < 0.15 || L.length === 1) return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; const t = ((q[0] - p[0]) * b.dz - (q[1] - p[1]) * b.dx) / c, x = p[0] + a.dx * t, z = p[1] + a.dz * t; return Math.hypot(x - v.x, z - v.z) > v.r * 1.7 ? [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] : [x, z]; };
      const C = X(A, B), C2 = X(A2, B2), n = 6, inn = [], out = [];
      for (let k = 0; k <= n; k++) { const t = k / n, u = 1 - t, q = (a, c, b, i) => u * u * a[i] + 2 * u * t * c[i] + t * t * b[i]; inn.push([q(A, C, B, 0), q(A, C, B, 1)]); const m = t < 0.5 ? t * 2 : t * 2 - 1, g = t < 0.5 ? [A2, C2] : [C2, B2]; out.push([lerp(g[0][0], g[1][0], m), lerp(g[0][1], g[1][1], m)]); }
      for (const p of inn) poly.push(p[0], p[1]); for (const p of out) outer.push(p[0], p[1]);
      corners.push({ inn, out, walk: ROAD[ea.type].curb && ROAD[eb.type].curb });
    }
    v.poly = poly; v.outer = outer; v.corners = corners; v.curb = L.some((r) => ROAD[w.edges[r.e].type].curb);
  }
}
