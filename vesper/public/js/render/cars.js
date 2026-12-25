// 车辆模型：沿车长放样出车身和座舱，再切出轮拱。同车型一次绘制，每辆车有自己的颜色、灯光和凹痕。
import * as THREE from 'three';
import { lit, depthOf } from './gfx.js';
import { CARS } from '../sim/cars.js';
import { clamp, lerp, smooth } from '../sim/rng.js';

const P = { PAINT: 0, GLASS: 1, BLACK: 2, CHROME: 3, HEAD: 4, TAIL: 5, REV: 6, TIRE: 7, PLATE: 8, BLUE: 9, RED: 10, SIGN: 11, WHITE: 12, WELL: 13 };
const curve = (pts, z) => { // pts 的 z 递减
  if (z >= pts[0][0]) return pts[0][1]; const n = pts.length; if (z <= pts[n - 1][0]) return pts[n - 1][1]; let i = 0; while (pts[i + 1][0] > z) i++; const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(n - 1, i + 2)], h = b[0] - c[0], t = (b[0] - z) / h;
  let m0 = (c[1] - a[1]) / ((a[0] - c[0]) || 1) * h, m1 = (d[1] - b[1]) / ((b[0] - d[0]) || 1) * h; const s = c[1] - b[1]; if (s * m0 <= 0) m0 = 0; else m0 = Math.sign(s) * Math.min(Math.abs(m0), Math.abs(s) * 2.6); if (s * m1 <= 0) m1 = 0; else m1 = Math.sign(s) * Math.min(Math.abs(m1), Math.abs(s) * 2.6);
  const t2 = t * t, t3 = t2 * t; return b[1] * (2 * t3 - 3 * t2 + 1) + m0 * (t3 - 2 * t2 + t) + c[1] * (3 * t2 - 2 * t3) + m1 * (t3 - t2);
};
class Hull {
  constructor() { this.p = []; this.n = []; this.k = []; }
  tri(a, b, c, na, nb, nc, k) { this.p.push(...a, ...b, ...c); this.n.push(...na, ...nb, ...nc); this.k.push(k, k, k); }
  grid(G, mat) { // G[i][j] = 点；平滑法线由网格求
    const n = G.length, m = G[0].length, N = G.map((r, i) => r.map((p, j) => { const a = G[Math.max(0, i - 1)][j], b = G[Math.min(n - 1, i + 1)][j], c = r[Math.max(0, j - 1)], d = r[Math.min(m - 1, j + 1)], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]], q = [u[2] * v[1] - u[1] * v[2], u[0] * v[2] - u[2] * v[0], u[1] * v[0] - u[0] * v[1]], l = Math.hypot(...q) || 1; return q.map((x) => -x / l); }));
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < m - 1; j++) { const k = mat(i, j); if (k < 0) continue; const a = G[i][j], b = G[i + 1][j], c = G[i + 1][j + 1], d = G[i][j + 1], A = N[i][j], B = N[i + 1][j], C = N[i + 1][j + 1], D = N[i][j + 1]; for (const s of [1, -1]) { const f = (p) => [p[0] * s, p[1], p[2]]; if (s > 0) { this.tri(a, b, c, A, B, C, k); this.tri(a, c, d, A, C, D, k); } else { this.tri(f(a), f(c), f(b), f(A), f(C), f(B), k); this.tri(f(a), f(d), f(c), f(A), f(D), f(C), k); } } }
  }
  add(g, k, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { const q = (g.index ? g.toNonIndexed() : g).clone(); q.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z)); const p = q.attributes.position.array, n = q.attributes.normal.array; for (let i = 0; i < p.length; i++) { this.p.push(p[i]); this.n.push(n[i]); } for (let i = 0; i < p.length / 3; i++) this.k.push(k); }
  box(w, h, d, k, x, y, z, rx, ry, rz) { this.add(new THREE.BoxGeometry(w, h, d), k, x, y, z, rx, ry, rz); }
  both(w, h, d, k, x, y, z, rx = 0, ry = 0, rz = 0) { this.box(w, h, d, k, x, y, z, rx, ry, rz); this.box(w, h, d, k, -x, y, z, rx, -ry, -rz); }
  done(c) { const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n); g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('aK', f(this.k, 1)); const d = c.doors, q = []; for (let i = 0; i < this.k.length; i++) q.push(d[0] ?? 99, d[1] ?? 99, d[2] ?? 99, c.L / 2); g.setAttribute('aDr', f(q, 4)); return g; }
}
function body(c) {
  const h = new Hull(), hl = c.L / 2, W = c.W / 2, bus = c.cls === 'bus', van = c.cls === 'van', y0 = c.off ? 0.42 : bus ? 0.34 : c.cls === 'super' ? 0.17 : 0.24, ra = c.wr + (c.off ? 0.1 : 0.065), wy = c.wr;
  const Z = []; { const S = new Set([hl, hl - 0.02, hl - 0.07, hl - 0.16, -hl, -hl + 0.02, -hl + 0.07, -hl + 0.16]); for (let z = hl - 0.28; z > -hl + 0.2; z -= bus ? 0.4 : 0.2) S.add(z); for (const a of [c.fz, c.rz]) for (let i = 0; i <= 12; i++) S.add(a + Math.cos(i / 12 * Math.PI) * ra); for (const z of [...c.roof.map((p) => p[0])]) if (Math.abs(z) < hl - 0.1) S.add(z); Z.push(...[...S].sort((a, b) => b - a).filter((z, i, l) => !i || l[i - 1] - z > 0.018)); }
  const box = bus || van, half = (z) => { const u = Math.abs(z) / hl, fr = z > 0; return W * (1 - (box ? 0.05 : fr ? 0.15 : 0.1) * u ** (box ? 14 : 4.5) - (u > 0.965 ? ((u - 0.965) / 0.035) ** 2 * 0.05 : 0)); };
  const waist = (z) => c.cls === 'coupe' || c.cls === 'super' ? 1 - 0.035 * Math.exp(-(((z - 0.1) / 0.8) ** 2)) : 1;
  const prof = [[0.88, 0], [0.955, 0.05], [0.985, 0.16], [1, 0.34], [1, 0.52], [0.992, 0.66], [0.975, 0.71], [0.97, 0.76], [0.955, 0.87], [0.915, 0.955], [0.84, 0.99], [0.6, 1.012], [0.3, 1.02], [0, 1.024]];
  const deck = (z) => curve(c.deck, z), bed = c.bed;
  const G = Z.map((z) => { const w = half(z) * waist(z), d = deck(z), u = Math.abs(z) / hl, e = smooth(0.93, 1, u), lo = y0 + e * 0.05 + (u > 0.8 ? (u - 0.8) * 0.3 : 0), top = d - e * e * 0.045; return prof.map(([fx, fy], j) => { let x = fx * w, y = lerp(lo, top, fy); const flare = [c.fz, c.rz].reduce((a, q) => a + Math.exp(-(((z - q) / (ra * 1.25)) ** 2)), 0); if (j >= 1 && j < 8) x += flare * 0.028; if (j < 9) for (const a of [c.fz, c.rz]) { const dz = z - a, dy = y - wy, r = Math.hypot(dz, dy); if (r < ra && y > wy - 0.3) { const yy = wy + Math.sqrt(Math.max(0, ra * ra - dz * dz)); y = Math.max(y, Math.min(yy, top)); } } return [x, y, z]; }); });
  const inArch = (z, y) => [c.fz, c.rz].some((a) => Math.hypot(z - a, y - wy) < ra * 0.985);
  h.grid(G, (i, j) => { const a = G[i][j], b = G[i + 1][j + 1], z = (a[2] + b[2]) / 2, y = (a[1] + b[1]) / 2; if (Math.abs(a[1] - G[i][j + 1][1]) + Math.abs(G[i + 1][j][1] - b[1]) < 0.004 && j < 9) return -1; if (j < 8 && inArch(z, y)) return -1; if (bed && j >= 10 && z < bed[0] && z > bed[1]) return -1; if (j < 2) return P.BLACK; if (z > c.roof[0][0] - 0.02 && z < c.roof[0][0] + 0.13 && j >= 9 && !box) return P.BLACK; return P.PAINT; });
  // 车头车尾的封面
  for (const [i, s] of [[0, 1], [G.length - 1, -1]]) { const r = G[i], n = [0, 0, s]; for (let j = 0; j < r.length - 1; j++) { const a = r[j], b = r[j + 1], A = [-a[0], a[1], a[2]], B = [-b[0], b[1], b[2]], k = j < 2 ? P.BLACK : P.PAINT; if (s > 0) { h.tri(A, a, b, n, n, n, k); h.tri(A, b, B, n, n, n, k); } else { h.tri(a, A, B, n, n, n, k); h.tri(a, B, b, n, n, n, k); } } }
  // 座舱
  const r0 = c.roof[0][0], r1 = c.roof[c.roof.length - 1][0], CZ = [...new Set([...c.roof.map((p) => p[0]), ...Array.from({ length: 27 }, (_, i) => lerp(r0, r1, i / 26)), ...c.pill.flatMap((p) => [p + 0.045, p - 0.045])])].sort((a, b) => b - a).filter((z, i, l) => !i || l[i - 1] - z > 0.012);
  const peak = c.H, wsEnd = c.roof[1][0], rrI = c.roof.length - 2, rwBeg = c.roof[rrI][0], tum = box ? 0.93 : c.cls === 'super' ? 0.72 : c.off ? 0.84 : 0.77;
  const cp = [[1, 0], [0.985, 0.08], [0.955, 0.3], [0.91, 0.58], [0.865, 0.82], [0.83, 0.91], [0.76, 0.972], [0.6, 1], [0.3, 1.012], [0, 1.016]];
  const C = CZ.map((z) => { const w = half(z) * waist(z) * (box ? 0.965 : 0.93), d = Math.min(deck(z), curve(c.roof, z)) - 0.012, t = curve(c.roof, z), f = clamp((t - d) / (peak - d), 0, 1); return cp.map(([fx, fy]) => { const k = 1 - (1 - fx) / 0.24 * (1 - tum) * (0.25 + 0.75 * f); return [fx > 0.7 ? w * k : fx / 0.76 * w * (1 - (0.24 / 0.24) * (1 - tum) * (0.25 + 0.75 * f)), d + (t - d) * fy, z]; }); });
  const near = (z) => c.pill.some((p) => Math.abs(z - p) < 0.04);
  h.grid(C, (i, j) => { const z = (CZ[i] + CZ[i + 1]) / 2, ws = z > wsEnd + (box ? 0.0 : 0.08), rw = z < rwBeg + (c.cls === 'pickup' || box ? -0.02 : 0.05); if (j >= 6) { if (ws) return j === 6 && false ? P.PAINT : P.GLASS; if (rw && z > r1 + 0.05) return van || (bus && z < 0) ? P.PAINT : P.GLASS; return c.cls === 'super' && z < wsEnd && z > rwBeg - 0.1 ? P.BLACK : P.PAINT; } if (j === 0 || j >= 5) return j === 0 ? P.BLACK : P.PAINT; if (ws && z > c.pill[0] + 0.2 && !box) return P.PAINT; if (near(z) || (c.blind !== undefined && z < c.blind)) return near(z) && c.blind === undefined ? P.BLACK : P.PAINT; if (z < c.pill[c.pill.length - 1] - 0.05 && (c.cls === 'coupe' || c.cls === 'super') && z < rwBeg) return P.PAINT; if (z > c.pill[0] && box) return P.GLASS; if (z < r1 + 0.22 || (z < rwBeg - 0.25 && !box)) return P.PAINT; return P.GLASS; });
  // 灯、格栅、保险杠、后视镜
  const nose = curve(c.deck, hl), tail = curve(c.deck, -hl), wf = half(hl), wr = half(-hl), fz = hl + 0.004, low = y0 + 0.06;
  const hh = c.off ? 0.17 : bus ? 0.2 : 0.105, hy = nose - (c.off ? 0.17 : bus ? 0.45 : 0.115), hw = c.cls === 'super' ? 0.42 : bus ? 0.36 : 0.36; h.both(hw, hh, 0.09, P.BLACK, wf - hw / 2 - 0.005, hy, hl - 0.03, 0, 0.12); h.both(hw - 0.06, hh - 0.035, 0.03, P.HEAD, wf - hw / 2 - 0.01, hy, fz + 0.02, 0, 0.12); h.both(0.09, hh - 0.02, 0.3, P.HEAD, wf + 0.012, hy + 0.01, hl - 0.17, 0, 0.16);
  h.box((wf - hw) * 2 - 0.08, bus ? 0.1 : c.off ? 0.24 : 0.12, 0.05, P.BLACK, 0, bus ? 0.7 : hy - 0.01, fz - 0.005); h.box((wf - hw) * 2 - 0.16, 0.016, 0.06, P.CHROME, 0, hy + 0.02, fz + 0.005); h.box(wf * 1.3, 0.13, 0.06, P.BLACK, 0, low + 0.08, fz - 0.005); h.box(0.44, 0.12, 0.02, P.PLATE, 0, low + 0.22, fz + 0.022); h.both(0.2, 0.06, 0.05, P.HEAD, wf - 0.24, low + 0.08, fz);
  const ty = tail - (c.off ? 0.22 : 0.13), tz = -hl - 0.004; if (c.cls === 'coupe' || c.cls === 'super') { h.box(wr * 1.86, 0.075, 0.05, P.BLACK, 0, ty, tz + 0.004); h.box(wr * 1.8, 0.035, 0.03, P.TAIL, 0, ty, tz - 0.018); } else { const tw = c.off || box ? 0.17 : 0.42, th = c.off || box ? 0.36 : 0.13; h.both(tw, th, 0.06, P.TAIL, wr - tw / 2 - 0.03, ty - (box ? 0.1 : 0.02), tz); h.both(tw * 0.5, th * 0.24, 0.065, P.REV, wr - tw / 2 - 0.03, ty - (box ? 0.1 : 0.02), tz - 0.003); }
  h.box(wr * 1.55, 0.16, 0.06, P.BLACK, 0, low + 0.1, tz + 0.01); h.box(0.44, 0.12, 0.02, P.PLATE, 0, low + 0.28, tz - 0.022); for (const s of [-1, 1]) if (!bus) h.add(new THREE.CylinderGeometry(0.045, 0.045, 0.14, 10), P.CHROME, s * wr * 0.62, low + 0.04, -hl - 0.02, Math.PI / 2);
  { const z = c.pill[0] + (box ? 0.12 : 0.18), x = half(z) * (box ? 1 : 0.95) + 0.1, y = deck(z) + (box ? 0.32 : 0.1); h.both(0.2, 0.13, 0.1, P.PAINT, x, y, z, 0, 0.15); h.both(0.17, 0.1, 0.01, P.CHROME, x, y, z - 0.055, 0, 0.15); }
  for (const z of c.doors.slice(1)) h.both(0.02, 0.025, 0.17, P.CHROME, half(z) * waist(z) * 0.985, deck(z) - 0.12, z + 0.17); h.both(0.05, 0.09, c.wb - ra * 2.2, P.BLACK, W * 0.97, y0 + 0.05, (c.fz + c.rz) / 2);
  for (const a of [c.fz, c.rz]) { const g = new THREE.CylinderGeometry(ra * 1.02, ra * 1.02, W * 2 - 0.08, 18, 1, true, Math.PI / 2 * 0 - Math.PI / 2, Math.PI); g.scale(-1, 1, 1); h.add(g, P.WELL, 0, wy, a, 0, 0, Math.PI / 2); h.box(W * 1.5, 0.3, 0.12, P.WELL, 0, wy + 0.05, a); } h.box(W * 1.7, 0.05, c.L * 0.93, P.WELL, 0, y0 + 0.05, 0);
  if (c.spoiler) { const y = curve(c.deck, -hl + 0.2); h.box(W * 1.72, 0.03, 0.26, c.spoiler > 0.2 ? P.BLACK : P.PAINT, 0, y + c.spoiler, -hl + 0.14, -0.12); h.both(0.04, c.spoiler, 0.14, P.BLACK, W * 0.62, y + c.spoiler / 2, -hl + 0.16); }
  if (c.rack) { h.both(0.05, 0.06, 1.9, P.BLACK, W * 0.62, c.H + 0.06, -0.75); for (const z of [-0.1, -0.75, -1.4]) h.box(W * 1.24, 0.03, 0.05, P.BLACK, 0, c.H + 0.08, z); h.box(W * 1.7, 0.14, 0.08, P.CHROME, 0, 0.62, hl + 0.06); }
  if (bed) { const [a, b] = bed, l = a - b, z = (a + b) / 2, fw = W * 0.82, dy = deck(z); h.box(fw * 2, 0.05, l, P.BLACK, 0, 0.72, z); h.both(0.03, dy - 0.7, l, P.BLACK, fw, (dy + 0.72) / 2, z); for (const q of [a, b]) h.box(fw * 2, dy - 0.7, 0.03, P.BLACK, 0, (dy + 0.72) / 2, q); h.box(W * 1.6, 0.1, 0.08, P.CHROME, 0, 0.55, -hl - 0.05); }
  if (c.police) { h.box(1.16, 0.05, 0.26, P.BLACK, 0, c.H + 0.03, -0.35); h.box(0.5, 0.1, 0.22, P.BLUE, 0.3, c.H + 0.1, -0.35); h.box(0.5, 0.1, 0.22, P.RED, -0.3, c.H + 0.1, -0.35); h.box(W * 1.3, 0.1, 0.05, P.BLACK, 0, 0.58, hl + 0.05); }
  if (c.taxi) { h.box(0.62, 0.16, 0.2, P.SIGN, 0, c.H + 0.1, -0.35); }
  if (bus) { h.box(1.7, 0.3, 0.05, P.SIGN, 0, 2.62, 4.62, -0.2); h.box(1.5, 0.22, 3, P.WHITE, 0, 2.98, -1); }
  return h.done(c);
}
// 直升机：机身和尾梁一起放样；快艇：V 形船底加敞开的座舱
function craft(c) {
  const h = new Hull();
  if (c.cls === 'heli') {
    const S = [[3.05, 1.12, 0.02, 0.02], [2.95, 1.12, 0.3, 0.32], [2.7, 1.16, 0.55, 0.56], [2.3, 1.24, 0.78, 0.76], [1.8, 1.33, 0.93, 0.92], [1.2, 1.4, 1.0, 1.02], [0.5, 1.43, 1.02, 1.06], [-0.2, 1.45, 1.0, 1.05], [-0.9, 1.5, 0.92, 0.96], [-1.5, 1.6, 0.72, 0.76], [-2.0, 1.72, 0.46, 0.5], [-2.5, 1.8, 0.29, 0.33], [-3.6, 1.88, 0.2, 0.23], [-4.8, 1.96, 0.15, 0.17], [-5.6, 2.02, 0.1, 0.12]], n = 14;
    const G = S.map(([z, y, rx, ry]) => Array.from({ length: n + 1 }, (_, j) => { const a = -Math.PI / 2 + j / n * Math.PI, q = 0.82, cs = Math.cos(a), sn = Math.sin(a); return [rx * Math.sign(cs) * Math.abs(cs) ** q, y + ry * Math.sign(sn) * Math.abs(sn) ** q, z]; }));
    h.grid(G, (i, j) => { const z = S[i][0]; if (j < 2) return P.BLACK; if (i >= 1 && i < 5 && j >= 5 && !(i === 4 && j < 6)) return P.GLASS; if (i >= 5 && i < 7 && j >= 6 && j < 11) return P.GLASS; return P.PAINT; });
    for (const s of [1, -1]) { h.box(0.09, 0.09, 3.7, P.BLACK, s * 1.02, 0.06, 0.4); h.box(0.09, 0.09, 0.5, P.BLACK, s * 1.02, 0.17, 2.4, -0.5); for (const z of [1.3, -0.5]) h.box(0.07, 0.75, 0.08, P.CHROME, s * 0.85, 0.36, z, 0, 0, s * 0.5); }
    h.box(0.8, 0.42, 1.7, P.PAINT, 0, 2.58, -0.4); h.box(0.14, 0.5, 0.14, P.CHROME, 0, 2.9, -0.2); h.box(0.07, 1.5, 0.6, P.PAINT, 0, 2.55, -5.6, 0.45); h.box(1.7, 0.06, 0.4, P.PAINT, 0, 2.0, -4.7); h.box(0.14, 0.14, 0.1, P.HEAD, 0, 0.62, 2.55); h.box(0.1, 0.1, 0.1, P.RED, 0, 3.32, -5.8); if (c.key === 'hawk') { h.box(0.3, 0.3, 0.34, P.BLACK, 0, 0.4, 1.6); h.box(0.24, 0.24, 0.02, P.HEAD, 0, 0.4, 1.78); }
    return h.done({ ...c, L: 0, doors: [] });
  }
  const Z = [3.3, 3.1, 2.7, 2.1, 1.4, 0.6, -0.4, -1.4, -2.4, -3.0], w = (z) => c.W / 2 * (z > 0 ? Math.sqrt(Math.max(0.001, 1 - (z / 3.32) ** 2.6)) : 1 - 0.06 * (z / 3) ** 2), sh = (z) => 0.66 + (z > 0 ? (z / 3.3) ** 2 * 0.34 : 0), kl = (z) => -0.42 + (z > 0.6 ? ((z - 0.6) / 2.7) ** 2.2 * 1.15 : 0);
  const G = Z.map((z) => { const W = w(z), s = sh(z), k = Math.min(kl(z), s - 0.05), m = lerp(k, s, 0.42); return [[0, k, z], [W * 0.45, lerp(k, m, 0.6), z], [W * 0.86, m, z], [W * 0.9, m + 0.04, z], [W * 0.97, lerp(m, s, 0.6), z], [W, s, z], [W * 0.94, s + 0.05, z], [W * 0.84, s + 0.04, z], [W * 0.8, s - (z < 1.2 ? 0.5 : -0.03), z], [0, s - (z < 1.2 ? 0.5 : -0.09), z]]; });
  h.grid(G, (i, j) => (j < 2 ? P.WHITE : j === 3 ? P.BLACK : j >= 8 && Z[i] < 1.5 ? P.CHROME : j === 6 ? P.CHROME : P.PAINT)); { const r = G[G.length - 1], n = [0, 0, -1]; for (let j = 0; j < r.length - 1; j++) { const a = r[j], b = r[j + 1], A = [-a[0], a[1], a[2]], B = [-b[0], b[1], b[2]]; h.tri(a, A, B, n, n, n, P.PAINT); h.tri(a, B, b, n, n, n, P.PAINT); } }
  h.box(1.7, 0.48, 0.05, P.GLASS, 0, 0.98, 1.05, -0.6); h.both(0.05, 0.4, 0.7, P.GLASS, 0.87, 0.92, 0.72, 0, 0.1); h.box(1.6, 0.3, 0.3, P.BLACK, 0, 0.6, 0.92); for (const x of [-0.45, 0.45]) { h.box(0.6, 0.16, 0.55, P.WHITE, x, 0.4, -0.15); h.box(0.6, 0.55, 0.13, P.WHITE, x, 0.7, -0.45, -0.12); } h.box(1.7, 0.18, 0.6, P.WHITE, 0, 0.4, -1.9); h.box(1.7, 0.5, 0.14, P.WHITE, 0, 0.66, -2.25); h.box(0.5, 0.75, 0.5, P.BLACK, 0, 0.72, -3.2); h.box(0.2, 0.8, 0.24, P.BLACK, 0, 0.0, -3.2); h.both(0.1, 0.06, 0.16, P.HEAD, 0.5, 0.86, 2.6);
  return h.done({ ...c, L: 0, doors: [] });
}
function rotorGeo() { const h = new Hull(); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; h.box(0.24, 0.035, 4.6, P.BLACK, Math.sin(a) * 2.35, 0, Math.cos(a) * 2.35, 0, a, 0); } h.add(new THREE.CylinderGeometry(0.2, 0.24, 0.2, 10), P.CHROME); return h.done({ doors: [], L: 0 }); }
function wheelGeo() {
  const h = new Hull(), pr = [[0.62, 0.36], [0.86, 0.5], [0.96, 0.46], [1, 0.34], [1, -0.34], [0.96, -0.46], [0.86, -0.5], [0.62, -0.4]]; h.add(new THREE.LatheGeometry(pr.map(([r, y]) => new THREE.Vector2(r, y)), 26), P.TIRE, 0, 0, 0, 0, 0, -Math.PI / 2);
  h.add(new THREE.LatheGeometry([[0.66, 0.4], [0.63, 0.42], [0.6, 0.36], [0.58, 0.1]].map(([r, y]) => new THREE.Vector2(r, y)), 26), P.CHROME, 0, 0, 0, 0, 0, -Math.PI / 2); h.add(new THREE.CylinderGeometry(0.6, 0.6, 0.02, 22), P.WELL, 0.05, 0, 0, 0, 0, -Math.PI / 2); h.add(new THREE.CylinderGeometry(0.4, 0.4, 0.05, 20), P.BLACK, 0.1, 0, 0, 0, 0, -Math.PI / 2);
  for (let i = 0; i < 5; i++) { const a = i / 5 * 6.2832; h.box(0.09, 0.56, 0.15, P.CHROME, 0.31, Math.cos(a) * 0.32, Math.sin(a) * 0.32, a); } h.add(new THREE.CylinderGeometry(0.1, 0.13, 0.12, 12), P.CHROME, 0.34, 0, 0, 0, 0, -Math.PI / 2); return h.done({ doors: [], L: 0 });
}
const VP = 'attribute float aK; attribute vec4 aDr; attribute vec4 iCol, iSt, iDent; varying float vK; varying vec4 vC2, vSt, vDr; varying vec3 vO; varying vec3 vON;';
const VB = `vK = aK; vC2 = iCol; vSt = iSt; vDr = aDr; vO = position; vON = normal;
if ( aDr.w > 0. ) { float hl = aDr.w, u = position.z / hl; float n = sin( position.x * 9. + position.y * 7. ) * .5 + sin( position.y * 13. + position.z * 11. ) * .5; float f = smoothstep( .35, 1., u ) * iDent.x + smoothstep( .35, 1., - u ) * iDent.y, sd = smoothstep( .3, 1., abs( position.x ) ) * ( position.x > 0. ? iDent.z : iDent.w ) * ( 1. - u * u ); transformed.z -= sign( u ) * f * ( .3 + .13 * n ); transformed.y -= f * .1 * ( .5 + n ) * step( .5, position.y ); transformed.x *= 1. - sd * ( .17 + .08 * n ); transformed.y += f * smoothstep( .6, .95, position.y ) * ( 1. - smoothstep( .75, 1., abs( u ) ) ) * .16 * abs( n ); }`;
export class CarView {
  constructor(gfx, cap = 90) {
    this.cap = cap; this.t = {}; const parts = { vp: VP, vb: VB, fp: 'varying float vK; varying vec4 vC2, vSt, vDr; varying vec3 vO; varying vec3 vON; float cR, cM, cC;',
      fc: `float k = floor( vK + .5 ); vec3 col = vC2.rgb; cR = .42; cM = .25; cC = 1.; float burnt = step( .95, vSt.w );
if ( k == 0. ) { float ln = 0.; vec3 fw = fwidth( vO ) * .7 + .0035; if ( vDr.w > 0. && abs( vON.x ) > .55 && vO.y > .34 ) { for ( int i = 0; i < 3; i ++ ) ln = max( ln, 1. - smoothstep( fw.z * .6, fw.z * 1.5, abs( vO.z - vDr[ i ] ) ) ); if ( vDr.x < 90. && vO.z < vDr.x && vO.z > ( vDr.z < 90. ? vDr.z : vDr.y ) ) ln = max( ln, 1. - smoothstep( fw.y * .6, fw.y * 1.5, abs( vO.y - .4 ) ) ); } if ( vON.y > .6 && vDr.w > 0. ) ln = max( ln, ( 1. - smoothstep( fw.x * .6, fw.x * 1.5, abs( abs( vO.x ) - .62 ) ) ) * step( vDr.x + .1, vO.z ) );
  col *= 1. - .8 * ln * smoothstep( .05, .01, fw.x ); if ( vC2.w > .5 && vC2.w < 1.5 ) col = mix( col, vec3( .72 ), step( abs( vO.y - .72 ), .16 ) * step( .5, abs( vON.x ) ) ); if ( vC2.w > 1.5 && vC2.w < 2.5 ) { vec2 q = floor( vec2( vO.z * 9., ( vO.y - .66 ) * 9. ) ); if ( abs( vO.y - .72 ) < .11 && abs( vON.x ) > .5 ) col = mix( vec3( .02 ), vec3( .8 ), mod( q.x + q.y, 2. ) ); }
  float dm = max( max( iMax( vSt.w ), 0. ), 0. ), dt = texture2D( uNoise, vO.zy * .4 + vO.x * .2 ).r; col = mix( col, vec3( .1, .085, .07 ), smoothstep( .42, .8, dt + ( .55 - vO.y ) * .5 ) * .5 ); cR = mix( cR, .8, dm * dt ); col *= 1. - .5 * dm * smoothstep( .45, .7, dt ); }
else if ( k == 1. ) { col = vec3( .012, .015, .018 ); cR = .03; cM = 0.; }
else if ( k == 2. ) { col = vec3( .022 ); cR = .55; cM = 0.; cC = .15; } else if ( k == 3. ) { col = vec3( .62 ); cR = .24; cM = 1.; cC = 0.; }
else if ( k == 4. ) { col = vec3( .5 ); cR = .1; totalEmissiveRadiance += vec3( 1., .93, .8 ) * vSt.x * 7. * ( 1. - burnt ); } else if ( k == 5. ) { col = vec3( .22, .008, .006 ); cR = .15; totalEmissiveRadiance += vec3( 1., .03, .015 ) * ( vSt.x * .9 + vSt.y * 5. ) * ( 1. - burnt ); }
else if ( k == 6. ) { col = vec3( .5 ); cR = .15; } else if ( k == 7. ) { col = vec3( .018 ); cR = .88; cM = 0.; cC = 0.; } else if ( k == 8. ) { col = vec3( .55, .53, .45 ) * ( .35 + .65 * step( .3, fract( sin( floor( vO.x * 26. ) * 12.9 + vC2.x * 90. ) * 437. ) ) ); cC = 0.; cM = 0.; }
else if ( k == 9. ) { col = vec3( .01, .05, .3 ); totalEmissiveRadiance += vec3( .05, .25, 1. ) * 14. * step( 0., sin( uTime * 17. ) ) * vSt.z; } else if ( k == 10. ) { col = vec3( .3, .01, .01 ); totalEmissiveRadiance += vec3( 1., .04, .03 ) * 12. * step( sin( uTime * 17. ), 0. ) * vSt.z; }
else if ( k == 11. ) { col = vec3( .7, .5, .2 ); totalEmissiveRadiance += vec3( 1., .62, .22 ) * mix( .3, 1.6, uNight ); } else if ( k == 12. ) { col = vec3( .7 ); } else { col = vec3( .006 ); cR = .95; cM = 0.; cC = 0.; }
if ( burnt > .5 ) { col = vec3( .02 ) * ( .6 + texture2D( uNoise, vO.zy * .7 ).r ); cR = .95; cM = .1; cC = 0.; } cR = mix( cR, cR * .6, uWet ); diffuseColor.rgb = col;`,
      fr: 'roughnessFactor = cR; metalnessFactor = cM;', }; parts.fp += '\nfloat iMax( float v ) { return clamp( v, 0., .94 ); }';
    const mat = lit({ roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.04 }, parts); const old = mat.onBeforeCompile; mat.onBeforeCompile = (s) => { old(s); s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= cC;'); }; const dep = depthOf({ vp: VP, vb: VB });
    const mk = (g, n, key) => { const m = new THREE.InstancedMesh(g, mat, n); for (const a of ['iCol', 'iSt', 'iDent']) g.setAttribute(a, new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.customDepthMaterial = dep; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; gfx.scene.add(m); this.t[key] = m; };
    for (const [k, c] of Object.entries(CARS)) mk(c.wb ? body(c) : craft(c), k === 'patrol' ? 40 : c.wb ? cap : 12, k); mk(wheelGeo(), cap * 5, 'wheel'); mk(rotorGeo(), 24, 'rotor'); this.colors = {};
  }
  color(hex) { return this.colors[hex] ||= new THREE.Color(hex); }
  begin() { for (const k in this.t) this.t[k].count = 0; }
  // v: {type, m(车身矩阵), color, head, brake, siren, dmg, dents[4], wheels:[{m}]}
  add(v) {
    const m = this.t[v.type], i = m.count; if (i >= m.instanceMatrix.count) return; m.count++; v.m.toArray(m.instanceMatrix.array, i * 16); const g = m.geometry.attributes, c = this.color(v.color), C = CARS[v.type]; g.iCol.array.set([c.r, c.g, c.b, C.police ? 1 : C.taxi ? 2 : 0], i * 4); g.iSt.array.set([v.head, v.brake, v.siren, v.dmg], i * 4); g.iDent.array.set(v.dents, i * 4);
    const w = this.t.wheel; for (const q of v.wheels) { const j = w.count; if (j >= w.instanceMatrix.count) break; w.count++; q.toArray(w.instanceMatrix.array, j * 16); w.geometry.attributes.iSt.array[j * 4 + 3] = v.dmg >= 1 ? 1 : 0; }
  }
  rotor(m) { const r = this.t.rotor, j = r.count; if (j >= 24) return; r.count++; m.toArray(r.instanceMatrix.array, j * 16); }
  end() { for (const k in this.t) { const m = this.t[k], n = m.count; m.visible = n > 0; if (!n) continue; const up = (a) => { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }; up(m.instanceMatrix); const g = m.geometry.attributes; up(g.iCol); up(g.iSt); up(g.iDent); } }
}
