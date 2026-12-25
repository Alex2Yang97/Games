// 几何工具：分块合并、沿路挤出、方盒、放样
import * as THREE from 'three';
export const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
export const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const vn = (x, z) => { const i = Math.floor(x), j = Math.floor(z), a = x - i, b = z - j, h = (p, q) => hash(p * 1.37 + q * 57.13), s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b); return lerp(lerp(h(i, j), h(i + 1, j), s), lerp(h(i, j + 1), h(i + 1, j + 1), s), t); };
export const fbm = (x, z, o = 4) => { let v = 0, a = 0.5, n = 0; for (let i = 0; i < o; i++) { v += a * vn(x, z); n += a; a *= 0.5; x = x * 2.03 + 17.1; z = z * 2.03 + 9.2; } return v / n; };

// 攒三角形，最后生成一个几何体
export class Bag {
  constructor(extra = []) { this.p = []; this.n = []; this.u = []; this.i = []; this.x = Object.fromEntries(extra.map((k) => [k, []])); this.ex = {}; }
  get count() { return this.p.length / 3; }
  v(x, y, z, nx, ny, nz, u = 0, w = 0) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(u, w); for (const k in this.x) this.x[k].push(...this.ex[k]); return this.count - 1; }
  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  // 四个角按逆时针给出；自动算法线
  face(A, B, C, D, uv = [[0, 0], [1, 0], [1, 1], [0, 1]]) { const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = D[0] - A[0], vy = D[1] - A[1], vz = D[2] - A[2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l; const q = [A, B, C, D].map((P, k) => this.v(...P, x, y, z, ...uv[k])); this.quad(...q); }
  // 绕 y 轴旋转的方盒；uv 以米为单位，墙面 u 沿水平、v 为高度
  box(cx, y0, cz, w, h, d, yaw = 0, { bottom = false, top = true } = {}) {
    const c = Math.cos(yaw), s = Math.sin(yaw), P = (x, y, z) => [cx + x * c + z * s, y, cz - x * s + z * c], a = w / 2, b = d / 2, y1 = y0 + h; let u = 0;
    for (const [q, r, L] of [[[-a, b], [a, b], w], [[a, b], [a, -b], d], [[a, -b], [-a, -b], w], [[-a, -b], [-a, b], d]]) { this.face(P(q[0], y0, q[1]), P(r[0], y0, r[1]), P(r[0], y1, r[1]), P(q[0], y1, q[1]), [[u, 0], [u + L, 0], [u + L, h], [u, h]]); u += L + 7; }
    if (top) this.face(P(-a, y1, b), P(a, y1, b), P(a, y1, -b), P(-a, y1, -b), [[0, -5], [w, -5], [w, -5 - d], [0, -5 - d]]); if (bottom) this.face(P(-a, y0, -b), P(a, y0, -b), P(a, y0, b), P(-a, y0, b), [[0, -5], [w, -5], [w, -5 - d], [0, -5 - d]]);
  }
  tube(A, B, r0, r1 = r0, n = 6) { const dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2], l = Math.hypot(dx, dy, dz) || 1, t = [dx / l, dy / l, dz / l], up = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; let a = [t[1] * up[2] - t[2] * up[1], t[2] * up[0] - t[0] * up[2], t[0] * up[1] - t[1] * up[0]]; const m = Math.hypot(...a); a = a.map((v) => v / m); const b = [t[1] * a[2] - t[2] * a[1], t[2] * a[0] - t[0] * a[2], t[0] * a[1] - t[1] * a[0]], base = this.count; for (let i = 0; i <= n; i++) { const an = (i / n) * Math.PI * 2, c = Math.cos(an), s = Math.sin(an), N = [0, 1, 2].map((k) => a[k] * c + b[k] * s); this.v(A[0] + N[0] * r0, A[1] + N[1] * r0, A[2] + N[2] * r0, ...N, i / n, 0); this.v(B[0] + N[0] * r1, B[1] + N[1] * r1, B[2] + N[2] * r1, ...N, i / n, l); } for (let i = 0; i < n; i++) { const k = base + i * 2; this.quad(k, k + 1, k + 3, k + 2); } }
  add(geo, m, tint) { const P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv, base = this.count, v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m); const x = v.x, y = v.y, z = v.z; v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); this.v(x, y, z, v.x, v.y, v.z, U ? U.getX(i) : 0, U ? U.getY(i) : 0); } const I = geo.index; for (let i = 0; i < I.count; i++) this.i.push(base + I.getX(i)); }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); for (const k in this.x) g.setAttribute(k, new THREE.Float32BufferAttribute(this.x[k], this.x[k].length / this.count)); g.setIndex(this.i); g.computeBoundingSphere(); return g; }
}
// 沿赛道挤出截面。prof: [[横向偏移 d, 高度], ...] 从 d 小到大；flat 时每段单独法线
export function sweep(bag, T, i0, i1, prof, { stride = 2, uvs = 1, flip = false, base = 'road' } = {}) {
  const st = []; for (let i = i0; i < i1; i += stride) st.push(i); st.push(i1); const o = {};
  for (let q = 0; q + 1 < prof.length; q++) {
    const [d0, h0] = prof[q], [d1, h1] = prof[q + 1], l = Math.hypot(d1 - d0, h1 - h0); if (l < 1e-6) continue; let nd = -(h1 - h0) / l, nh = (d1 - d0) / l; if (flip) { nd = -nd; nh = -nh; } let prev = -1;
    for (const i of st) { const s = i * T.step; T.at(s, o); const put = (d, h, v) => { const y = base === 'road' ? o.y - d * o.bank : 0; return bag.v(o.x + o.nx * d, y + h, o.z + o.nz * d, o.nx * nd, nh, o.nz * nd, s * uvs, v); }; const a = put(d0, h0, (prof[q][2] ?? 0) * uvs), b = put(d1, h1, (prof[q + 1][2] ?? l) * uvs); if (prev >= 0) { if (flip) bag.quad(prev, a, b, prev + 1); else bag.quad(prev, prev + 1, b, a); } prev = a; }
  }
}
export const M4 = (x, y, z, yaw = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(sx, sy, sz));
