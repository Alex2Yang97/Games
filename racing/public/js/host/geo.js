// 搭场景的积木：带顶点色的几何体、贴图面片、程序生成的贴图
import * as THREE from 'three';
const CELL = 120; // 分块边长（米）
export const C = (h) => new THREE.Color(h);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export const seeded = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const noise = (x, z) => Math.sin(x * 0.021 + z * 0.013) * 0.5 + Math.sin(x * 0.047 - z * 0.038 + 2) * 0.3 + Math.sin(z * 0.081 + x * 0.06 + 5) * 0.2;

export function canvasTex(w, h, draw, { repeat = true, aniso = 8, data = false } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (!data) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
// 布景通用的哑光材质，会受周围环境光影响
export const matte = (o) => new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, ...o });
export function tint(g, hex) { const c = C(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
// 从下到上由暗变亮，省去实时环境光遮蔽也有体积感
export function fade(g, lo, hi) { const a = C(lo), b = C(hi), c = new THREE.Color(), p = g.attributes.position, out = new Float32Array(p.count * 3); g.computeBoundingBox(); const { min, max } = g.boundingBox; for (let i = 0; i < p.count; i++) { c.copy(a).lerp(b, (p.getY(i) - min.y) / (max.y - min.y || 1)); out.set([c.r, c.g, c.b], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(out, 3)); return g; }
export function merge(list) {
  const n = list.reduce((s, g) => s + g.attributes.position.count, 0), m = list.reduce((s, g) => s + (g.index || g.attributes.position).count, 0), out = new THREE.BufferGeometry(), idx = new Uint32Array(m); let at = 0, base = 0;
  for (const [k, w] of [['position', 3], ['normal', 3], ['color', 3]]) { const a = new Float32Array(n * w); let o = 0; for (const g of list) { a.set(g.attributes[k].array, o); o += g.attributes[k].array.length; } out.setAttribute(k, new THREE.BufferAttribute(a, w)); }
  for (const g of list) { const c = g.attributes.position.count; if (g.index) for (let i = 0; i < g.index.count; i++) idx[at++] = g.index.getX(i) + base; else for (let i = 0; i < c; i++) idx[at++] = i + base; base += c; }
  out.setIndex(new THREE.BufferAttribute(idx, 1)); return out;
}
// 合并位置相同的顶点：显卡少算约 5/6 的顶点，表面也更圆滑
function weld(g) { const p = g.attributes.position, seen = new Map(), pos = [], idx = []; for (let i = 0; i < p.count; i++) { const k = `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`; let j = seen.get(k); if (j === undefined) { j = pos.length / 3; seen.set(k, j); pos.push(p.getX(i), p.getY(i), p.getZ(i)); } idx.push(j); } const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setIndex(idx); o.computeVertexNormals(); return o; }
// 位置、法线、颜色都相同的顶点只留一份，外形完全不变
export function share(g) { const { position: p, normal: n, color: c } = g.attributes, seen = new Map(), keep = [], idx = []; for (let k = 0, N = g.index ? g.index.count : p.count; k < N; k++) { const i = g.index ? g.index.getX(k) : k, key = [p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), c.getX(i), c.getY(i), c.getZ(i)].map((v) => Math.round(v * 2000)).join(); let j = seen.get(key); if (j === undefined) { j = keep.length; seen.set(key, j); keep.push(i); } idx.push(j); } const o = new THREE.BufferGeometry(); for (const [name, a] of [['position', p], ['normal', n], ['color', c]]) o.setAttribute(name, new THREE.Float32BufferAttribute(keep.flatMap((i) => [a.getX(i), a.getY(i), a.getZ(i)]), 3)); o.setIndex(idx); return o; }
export const both = (g) => { const b = g.clone(), n = b.attributes.normal; for (let i = 0; i < b.index.count; i += 3) { const t = b.index.getX(i); b.index.setX(i, b.index.getX(i + 1)); b.index.setX(i + 1, t); } for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); return [g, b]; }; // 薄片要两面都能看见
let leafDetail = 2; export const coarse = (f) => { leafDetail = 1; const g = f(); leafDetail = 2; return g; }; // 远处的树用一半精度
export const box = (w, h, l, x, y, z, c) => tint(new THREE.BoxGeometry(w, h, l).translate(x, y, z), c);
export const cyl = (a, b, h, seg, x, y, z, c) => tint(new THREE.CylinderGeometry(a, b, h, seg).translate(x, y, z), c);
export const ball = (r, d, x, y, z, c) => tint((d ? weld(new THREE.IcosahedronGeometry(r, d)) : new THREE.IcosahedronGeometry(r, d)).translate(x, y, z), c);
// 一团树叶：表面起伏，底部偏暗
export function leaf(r, x, y, z, lo, hi, sy = 0.85) { const g = weld(new THREE.IcosahedronGeometry(r, leafDetail)), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i), f = 1 + (Math.sin(a * 4.1 + x * 3) * Math.sin(b * 4.7 + y) * Math.sin(c * 4.3 + z * 2)) * 0.22; p.setXYZ(i, a * f, b * f * sy, c * f); } g.computeVertexNormals(); const q = g.attributes.normal, v = new THREE.Vector3(), w = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); w.fromBufferAttribute(q, i).multiplyScalar(0.45).add(v).normalize(); q.setXYZ(i, w.x, w.y, w.z); } return fade(g.translate(x, y, z), lo, hi); }

// 顶点色物件的收集器。place() 设定局部坐标系，之后的零件都相对它摆放；最后合并成一个网格
export class Kit {
  constructor() { this.parts = []; this.m = new THREE.Matrix4(); }
  place(x = 0, y = 0, z = 0, ry = 0, s = 1) { this.m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(s, s, s)); return this; }
  add(g) { this.parts.push(g.applyMatrix4(this.m)); return this; }
  box(w, h, l, x, y, z, c, ry = 0) { return this.add(tint(new THREE.BoxGeometry(w, h, l).rotateY(ry).translate(x, y, z), c)); }
  cyl(a, b, h, seg, x, y, z, c, ry = 0) { return this.add(tint(new THREE.CylinderGeometry(a, b, h, seg).rotateY(ry).translate(x, y, z), c)); }
  cone(r, h, seg, x, y, z, c, ry = 0) { return this.add(tint(new THREE.ConeGeometry(r, h, seg).rotateY(ry).translate(x, y, z), c)); }
  ball(r, x, y, z, c, sy = 1) { return this.add(tint(new THREE.SphereGeometry(r, 16, 12).scale(1, sy, 1).translate(x, y, z), c)); }
  frustum(w1, d1, w2, d2, h, x, y, z, c) { const g = new THREE.BoxGeometry(1, h, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const up = p.getY(i) > 0; p.setX(i, p.getX(i) * (up ? w2 : w1)); p.setZ(i, p.getZ(i) * (up ? d2 : d1)); } g.computeVertexNormals(); return this.add(tint(g.translate(x, y + h / 2, z), c)); }
  beam(a, b, t, c, t2 = t) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), len = d.length(), g = new THREE.BoxGeometry(t, len, t2); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); A.add(B).multiplyScalar(0.5); return this.add(tint(g.translate(A.x, A.y, A.z), c)); }
  // 带拱洞的墙板：holes 是 [中心 x, 底 y, 宽, 直壁高, 尖拱?]
  slab(w, h, depth, holes, x, y, z, c) { const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); s.closePath(); for (const [hx, hy, hw, hh, sharp] of holes) { const p = new THREE.Path(), r = hw / 2; p.moveTo(hx - r, hy); p.lineTo(hx + r, hy); p.lineTo(hx + r, hy + hh); if (sharp) { p.quadraticCurveTo(hx + r * 0.95, hy + hh + r * 1.1, hx, hy + hh + r * 1.7); p.quadraticCurveTo(hx - r * 0.95, hy + hh + r * 1.1, hx - r, hy + hh); } else p.absarc(hx, hy + hh, r, 0, Math.PI, false); p.closePath(); s.holes.push(p); } return this.add(tint(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 10 }).translate(x, y, z - depth / 2), c)); }
  // 层状岩体：profile 是 [高度, 半径比例]，按高度取岩层颜色。最下面多一圈埋进地里，放在斜坡上也不会悬空
  strata(r, h, profile, pal, seed = 1, sx = 1, sz = 1) {
    const rows = 26, seg = 30, pos = [], col = [], idx = [], c = new THREE.Color(), P = pal.map(C);
    const rad = (t) => { for (let i = 1; i < profile.length; i++) if (t <= profile[i][0]) { const [a, p] = profile[i - 1], [b, q] = profile[i]; return lerp(p, q, (t - a) / (b - a || 1)); } return profile.at(-1)[1]; };
    for (let j = -1; j <= rows; j++) { const t = Math.max(0, j / rows), y = j < 0 ? -18 : t * h, ledge = 1 + (j % 4 === 3 ? 0.045 : j % 4 === 0 ? -0.02 : 0); for (let i = 0; i <= seg; i++) { const a = (i % seg) / seg * 6.2832, n = 1 + Math.sin(a * 3 + seed) * 0.11 + Math.sin(a * 7 + seed * 2.3) * 0.06 + Math.sin(a * 13 + seed * 5 + y * 0.12) * 0.035, q = r * rad(t) * n * ledge; pos.push(Math.cos(a) * q * sx, y, Math.sin(a) * q * sz); c.copy(P[Math.floor(t * 11 + Math.sin(a * 2 + seed) * 0.25 + 9) % P.length]).multiplyScalar(0.9 + ((i * 7 + j * 3) % 5) * 0.045); col.push(c.r, c.g, c.b); if (i < seg && j < rows) { const k = (j + 1) * (seg + 1) + i; idx.push(k, k + seg + 1, k + 1, k + 1, k + seg + 1, k + seg + 2); } } }
    const top = pos.length / 3; pos.push(0, h * 1.005, 0); col.push(P[0].r, P[0].g, P[0].b); for (let i = 0; i < seg; i++) idx.push((rows + 1) * (seg + 1) + i, top, (rows + 1) * (seg + 1) + i + 1);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); const f = g.toNonIndexed(); f.computeVertexNormals(); return this.add(f);
  }
  // 按区域切块，视野外的整块不画
  build(mat, cast = true) { const cells = new Map(); for (const p of this.parts) { p.computeBoundingBox(); const b = p.boundingBox, k = Math.floor((b.min.x + b.max.x) / 2 / CELL) * 999 + Math.floor((b.min.z + b.max.z) / 2 / CELL); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(p); } this.parts = []; return [...cells.values()].map((l) => { const m = new THREE.Mesh(merge(l), mat); m.castShadow = cast; m.receiveShadow = true; return m; }); }
}

// 贴图面片的收集器：楼房立面、招牌、铁艺栏杆
export class Quads {
  constructor() { this.p = []; this.n = []; this.u = []; this.i = []; }
  face(a, b, c, d, u0, v0, u1, v1) { const o = this.p.length / 3, e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) || 1; this.p.push(...a, ...b, ...c, ...d); for (let k = 0; k < 4; k++) this.n.push(n[0] / l, n[1] / l, n[2] / l); this.u.push(u0, v0, u1, v0, u1, v1, u0, v1); this.i.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  // 一栋楼的四面墙。cell 是图集中的第几格（共 4 格），v 是竖向重复次数
  walls(x, y, z, ry, w, h, d, cell, v = 1) { const c = Math.cos(ry), s = Math.sin(ry), P = (a, b, q) => [x + a * c + b * s, q, z - a * s + b * c], W = w / 2, D = d / 2, u0 = cell / 4 + 0.001, u1 = (cell + 1) / 4 - 0.001, k = Math.min(1, d / w); this.face(P(-W, D, y), P(W, D, y), P(W, D, y + h), P(-W, D, y + h), u0, 0, u1, v); this.face(P(W, -D, y), P(-W, -D, y), P(-W, -D, y + h), P(W, -D, y + h), u0, 0, u1, v); this.face(P(W, D, y), P(W, -D, y), P(W, -D, y + h), P(W, D, y + h), u0, 0, lerp(u0, u1, k), v); this.face(P(-W, -D, y), P(-W, D, y), P(-W, D, y + h), P(-W, -D, y + h), u0, 0, lerp(u0, u1, k), v); }
  build(mat, cast = true) { const cells = new Map(); for (let f = 0; f < this.p.length / 12; f++) { const k = Math.floor((this.p[f * 12] + this.p[f * 12 + 6]) / 2 / CELL) * 999 + Math.floor((this.p[f * 12 + 2] + this.p[f * 12 + 8]) / 2 / CELL); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(f); }
    return [...cells.values()].map((l) => { const g = new THREE.BufferGeometry(), at = (a, w) => new THREE.Float32BufferAttribute(l.flatMap((f) => a.slice(f * w * 4, f * w * 4 + w * 4)), w); g.setAttribute('position', at(this.p, 3)); g.setAttribute('normal', at(this.n, 3)); g.setAttribute('uv', at(this.u, 2)); g.setIndex(l.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((q) => q + i * 4))); const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = true; return m; }); }
}

// ---- 楼房立面 ----
const STYLES = {
  paris: { walls: ['#ead9b8', '#e2cca4', '#f0e3c8', '#dcc6a0'], floors: 5, cols: 5, ww: 0.42, wh: 0.74, frame: '#f7f1e2', glass: ['#3c4f63', '#7f97ab'], rails: [1, 4], shops: ['#7d1f2c', '#1f4d3a', '#1d3557', '#8a5a1e'], stone: true, arch: false, lit: 0.12 },
  brown: { walls: ['#7d4a38', '#9a4f3a', '#a8644a', '#6d4437'], floors: 4, cols: 4, ww: 0.46, wh: 0.64, frame: '#e8dcc8', glass: ['#2f3c49', '#6d8496'], brick: true, lintel: '#cbb397', escape: [1, 3], shops: ['#23323d', '#5a2a22', '#2d4a3a', '#3b2f4a'], lit: 0.18 },
  nola: { walls: ['#e99a83', '#f0cf73', '#8fc7b0', '#a9b8e6'], floors: 3, cols: 4, ww: 0.42, wh: 0.76, frame: '#fff6e6', glass: ['#3a3c4c', '#8d8fa0'], shutters: ['#1f5148', '#2a4a78', '#7a2f3c', '#24503a'], shops: ['#efe3cf', '#d9774f', '#4f8f7f', '#6a5aa8'], arch: true, lit: 0.24 },
  tower: { walls: ['#5a6b80', '#8a7a68', '#3f5068', '#9a9389'], floors: 14, cols: 9, ww: 0.6, wh: 0.62, frame: null, glass: ['#24344a', '#6d8cb4'], lit: 0.2, repeat: true },
  stucco: { walls: ['#fbf3e2', '#f3dfc0', '#f7e9d8', '#eed3b6'], floors: 3, cols: 4, ww: 0.36, wh: 0.6, frame: '#7a4a2c', glass: ['#3f5a6e', '#9cc0d4'], arch: true, shops: ['#2f7f8f', '#c4573a', '#4b7a4d', '#c79a3a'], lit: 0.08 },
};
export function facade(name, night = false) {
  const S = STYLES[name], CW = 512, H = 1024, R = seeded(name.length * 91 + 7), glow = document.createElement('canvas'); glow.width = CW * 4; glow.height = H; const e = glow.getContext('2d'); e.fillStyle = '#000'; e.fillRect(0, 0, CW * 4, H);
  const gloss = document.createElement('canvas'); gloss.width = CW * 4; gloss.height = H; const gq = gloss.getContext('2d'); gq.fillStyle = 'rgb(0,235,0)'; gq.fillRect(0, 0, CW * 4, H); gq.fillStyle = 'rgb(0,28,150)'; // 玻璃光滑能反光，墙面粗糙
  const map = canvasTex(CW * 4, H, (g) => {
    for (let v = 0; v < 4; v++) {
      const X = v * CW, n = S.floors, fh = H / n, cw = CW / S.cols; g.save(); g.beginPath(); g.rect(X, 0, CW, H); g.clip(); g.fillStyle = S.walls[v]; g.fillRect(X, 0, CW, H);
      for (let i = 0; i < 500; i++) { g.fillStyle = R() < 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.05)'; g.fillRect(X + R() * CW, R() * H, 10 + R() * 40, 4 + R() * 14); }
      if (S.brick) { g.fillStyle = 'rgba(0,0,0,.13)'; for (let y = 0; y < H; y += 9) { g.fillRect(X, y, CW, 1.5); for (let x = (y / 9) % 2 ? 0 : 11; x < CW; x += 22) g.fillRect(X + x, y, 1.5, 9); } }
      if (S.stone) { g.fillStyle = 'rgba(110,85,50,.16)'; for (let y = 0; y < H; y += 24) g.fillRect(X, y, CW, 2); }
      for (let f = 0; f < n; f++) {
        const top = H - (f + 1) * fh, shop = f === 0 && S.shops;
        if (shop) { // 临街店铺：橱窗、雨棚
          g.fillStyle = S.shops[v]; g.fillRect(X, top + fh * 0.06, CW, fh * 0.94); const k = 3; for (let i = 0; i < k; i++) { const w = CW / k, x = X + i * w + w * 0.1, y = top + fh * 0.36, door = i === 1; const q = g.createLinearGradient(0, y, 0, H); q.addColorStop(0, '#ffe2a0'); q.addColorStop(1, '#b98a4e'); g.fillStyle = q; g.fillRect(x, y, w * 0.8, door ? fh * 0.64 : fh * 0.48); e.fillStyle = '#f2c67a'; e.fillRect(x, y, w * 0.8, door ? fh * 0.64 : fh * 0.48); g.fillStyle = 'rgba(40,25,15,.75)'; g.fillRect(x + w * 0.39, y, 5, fh * 0.6); g.fillRect(x, y + fh * 0.12, w * 0.8, 4); }
          for (let i = 0; i < 24; i++) { g.fillStyle = i % 2 ? '#f7f1e4' : S.shops[v]; g.fillRect(X + (i * CW) / 24, top + fh * 0.16, CW / 24, fh * 0.17); } g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(X, top + fh * 0.33, CW, 7); g.fillStyle = S.frame || '#ddd'; g.fillRect(X, top, CW, fh * 0.07); continue;
        }
        for (let c = 0; c < S.cols; c++) {
          const w = cw * S.ww, h = fh * S.wh, x = X + c * cw + (cw - w) / 2, y = top + fh * (S.repeat ? 0.18 : 0.14), lit = R() < (night ? S.lit * 1.5 : S.lit * 0.5), arch = S.arch && f === n - 1;
          const path = (q, p) => { q.beginPath(); if (arch) { q.moveTo(x - p, y + h + p); q.lineTo(x - p, y + w / 2); q.arc(x + w / 2, y + w / 2, w / 2 + p, Math.PI, 0); q.lineTo(x + w + p, y + h + p); } else q.rect(x - p, y - p, w + p * 2, h + p * 2); q.fill(); };
          if (S.frame) { g.fillStyle = 'rgba(0,0,0,.22)'; g.save(); g.translate(5, 6); path(g, 6); g.restore(); g.fillStyle = S.frame; path(g, 6); }
          const q = g.createLinearGradient(x, y, x + w, y + h); q.addColorStop(0, lit ? '#ffe7ac' : S.glass[1]); q.addColorStop(0.55, lit ? '#ffd078' : S.glass[0]); q.addColorStop(1, lit ? '#ffc060' : S.glass[0]); g.fillStyle = q; path(g, 0); path(gq, 0); if (lit) { e.fillStyle = R() < 0.8 ? '#ffd487' : '#bfe0ff'; path(e, 0); }
          if (S.frame) { g.fillStyle = S.frame; g.fillRect(x + w / 2 - 2, y, 4, h); g.fillRect(x, y + h * 0.4, w, 4); }
          if (S.shutters) { g.fillStyle = S.shutters[v]; for (const sx of [x - w * 0.42 - 7, x + w + 7]) { g.fillRect(sx, y + (arch ? w * 0.3 : 0), w * 0.42, h - (arch ? w * 0.3 : 0)); g.save(); g.fillStyle = 'rgba(0,0,0,.2)'; for (let k = 0; k < h - w * 0.3; k += 9) g.fillRect(sx + 3, y + w * 0.3 + k, w * 0.42 - 6, 3); g.restore(); } }
          if (S.lintel) { g.fillStyle = S.lintel; g.fillRect(x - 12, y - 20, w + 24, 14); g.fillRect(x - 10, y + h + 6, w + 20, 9); }
          if (S.stone) { g.fillStyle = 'rgba(120,95,60,.35)'; g.fillRect(x - 10, y - 15, w + 20, 6); }
          if (S.rails?.includes(f)) { g.strokeStyle = '#23252b'; g.lineWidth = 3; g.strokeRect(X + c * cw + 2, y + h * 0.66, cw - 4, h * 0.36); for (let k = 0; k < cw; k += 9) { g.beginPath(); g.moveTo(X + c * cw + k, y + h * 0.66); g.lineTo(X + c * cw + k, y + h * 1.02); g.stroke(); } }
        }
        if (!S.repeat) { g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(X, top, CW, 7); g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(X, top + 7, CW, 5); }
      }
      if (S.escape?.includes(v)) { g.strokeStyle = '#1c1d22'; g.lineWidth = 6; for (let f = 1; f < n; f++) { const y = H - f * fh - 8, a = X + CW * 0.3, b = X + CW * 0.7; g.strokeRect(a, y - 42, b - a, 42); g.beginPath(); g.moveTo(f % 2 ? a : b, y); g.lineTo(f % 2 ? b : a, y - fh); g.stroke(); } }
      if (!S.repeat) { g.fillStyle = S.brick ? '#4a3329' : S.frame; g.fillRect(X, 0, CW, 26); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(X, 26, CW, 9); for (let k = 0; k < CW; k += 26) g.fillRect(X + k, 14, 10, 14); }
      g.restore();
    }
  });
  const em = new THREE.CanvasTexture(glow); em.colorSpace = THREE.SRGBColorSpace; em.anisotropy = 4; em.wrapS = em.wrapT = THREE.RepeatWrapping;
  const gt = new THREE.CanvasTexture(gloss); gt.wrapS = gt.wrapT = THREE.RepeatWrapping; gt.anisotropy = 4;
  return matte({ map, roughness: 1, metalness: 1, roughnessMap: gt, metalnessMap: gt, emissive: '#fff', emissiveMap: em, emissiveIntensity: night ? 1.4 : 0.25 });
}
// 店铺与广场大屏，全是自编的图案
export function billboards() {
  const art = [['#e63329', '#ffc61a', '甩尾', '大奖赛'], ['#12224f', '#5ef1ff', 'TURBO', '氮气可乐'], ['#ffc61a', '#15171c', 'GO GO', 'TAXI'], ['#1b7f5a', '#fff3c4', 'PIZZA', '99¢ 一片'], ['#8d2fd0', '#ffd1f0', 'LIVE', '今晚开演'], ['#ff6ca8', '#fff', 'DRIFT', '漂移俱乐部'], ['#0d0f1a', '#ff7d1f', '24H', '炸弹鸡翅'], ['#2368e8', '#fff', 'WOW', '弯道超车']];
  return new THREE.MeshBasicMaterial({ map: canvasTex(2048, 1024, (g) => art.forEach(([bg, fg, a, b], i) => { const x = (i % 4) * 512, y = Math.floor(i / 4) * 512; g.fillStyle = '#0b0c12'; g.fillRect(x, y, 512, 512); g.save(); g.beginPath(); g.rect(x + 14, y + 14, 484, 484); g.clip(); g.fillStyle = bg; g.fillRect(x, y, 512, 512); g.globalAlpha = 0.18; g.fillStyle = fg; for (let k = 0; k < 9; k++) { g.beginPath(); g.moveTo(x + 256, y + 270); g.arc(x + 256, y + 270, 460, k * 0.7, k * 0.7 + 0.35); g.fill(); } g.globalAlpha = 1; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'italic 900 150px "Avenir Next Condensed","PingFang SC",sans-serif'; g.fillText(a, x + 256, y + 210, 450); g.font = '800 84px "PingFang SC",sans-serif'; g.fillText(b, x + 256, y + 360, 440); g.restore(); }), { repeat: false }) });
}
export const lace = () => matte({ alphaTest: 0.4, transparent: false, side: THREE.DoubleSide, color: '#ffffff', map: canvasTex(256, 128, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = '#20232a'; g.fillStyle = '#20232a'; g.fillRect(0, 0, w, 11); g.fillRect(0, h - 10, w, 10); g.lineWidth = 6; for (let i = 0; i < 4; i++) { const x = i * 64 + 32; g.beginPath(); g.arc(x, 64, 24, 0, 7); g.stroke(); g.beginPath(); g.arc(x, 64, 9, 0, 7); g.fill(); g.fillRect(x - 35, 0, 6, h); g.beginPath(); g.moveTo(x - 30, 14); g.lineTo(x + 30, h - 14); g.moveTo(x + 30, 14); g.lineTo(x - 30, h - 14); g.stroke(); } }) });

export function waterMaterial(color, night) {
  const S = 256, hgt = (x, y) => { const k = 6.2832 / S; return Math.sin(k * (3 * x + y)) + Math.sin(k * (5 * y - 2 * x) + 1) * 0.7 + Math.sin(k * (7 * x + 6 * y) + 2) * 0.5 + Math.sin(k * (11 * x - 9 * y) + 4) * 0.3 + Math.sin(k * (17 * y + 13 * x)) * 0.18; };
  const n = canvasTex(S, S, (g) => { const im = g.createImageData(S, S); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4; im.data[i] = 128 + (hgt(x - 1, y) - hgt(x + 1, y)) * 95; im.data[i + 1] = 128 + (hgt(x, y - 1) - hgt(x, y + 1)) * 95; im.data[i + 2] = 255; im.data[i + 3] = 255; } g.putImageData(im, 0, 0); }, { data: true });
  n.repeat.set(90, 90); const m = new THREE.MeshStandardMaterial({ color, normalMap: n, normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.16, metalness: 0, envMapIntensity: 1.6 });
  // 三种尺度的波纹叠加，远处看不出重复的格子
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', '(texture2D(normalMap,vNormalMapUv).xyz+texture2D(normalMap,mat2(.31,.17,-.17,.31)*vNormalMapUv+.3).xyz+texture2D(normalMap,mat2(-.06,.11,-.11,-.06)*vNormalMapUv+.7).xyz)*.6667-1.; mapN.xy*=.25+.75*exp(-vViewPosition.z*.012);')); };
  return m;
}
