// 观众：把球员的真人身体和扫描头减到几百个三角形，球衣当上衣，另配长裤，带两根骨头的权重写成 public/models/crowd.bin；姿势和动作在运行时算（host/crowd.js）。先跑 player.py，再 node tools/crowd.mjs
import fs from 'node:fs';
import * as THREE from 'three';
import { MeshoptSimplifier as S } from 'three/addons/libs/meshopt_simplifier.module.js';
await S.ready; const dir = new URL('../public/models/', import.meta.url), TY = { f4: Float32Array, i2: Int16Array, u2: Uint16Array, i1: Int8Array, u1: Uint8Array, u4: Uint32Array };
function load(k) { const b = fs.readFileSync(new URL(k + '.bin', dir)), buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.length), n = new DataView(buf).getUint32(0, true), head = JSON.parse(Buffer.from(buf, 4, n).toString()), a = {}; for (const [q, [t, o, c]] of Object.entries(head.arr)) a[q] = new TY[t](buf, 4 + n + o, c); return { meta: head.meta, ...a }; }
const box = (p, b, r) => { const q = p.map((v, i) => Math.abs(v) - b[i] + r); return Math.hypot(...q.map((v) => Math.max(v, 0))) + Math.min(Math.max(...q), 0) - r; };
const brow = ([x, y, z]) => { z += 0.012; z = z / (z > 0 ? 1.175 : 0.94) - 0.012; return Math.min(box([x, y - 1.62, z - 0.115], [0.07, 0.123, 0.085], 0.045), box([Math.abs(x) - 0.085, y - 1.62, z - 0.012], [0.03, 0.052, 0.026], 0.02)); }; // 和 heads.py 里挖脸的范围一致
const u8 = (v) => Math.max(0, Math.min(255, Math.round(v)));
// 从模型里挑出一块，减到 n 个三角形，写进 o。keep(材质, 层, 标准坐标) 选三角形，bones 把骨头改到允许的那几根
function take(o, m, keep, n, reg, { grow = 0, ao = () => 255, bones = (b) => b, w = 0.4 } = {}) {
  const N = m.pos.length / 4, s = m.meta.scale, P = new Float32Array(N * 3), D = new Float32Array(N * 3), R = m.rest ? Float32Array.from({ length: N * 3 }, (_, i) => (m.rest[Math.floor(i / 3) * 4 + (i % 3)] * 2) / 32767) : P; for (let i = 0; i < N; i++) for (let j = 0; j < 3; j++) { P[i * 3 + j] = m.pos[i * 4 + j] * s; D[i * 3 + j] = m.nor[i * 4 + j] / 127; }
  const I = [], end = m.meta.seg[0][1], c = (t, j) => (R[m.idx[t] * 3 + j] + R[m.idx[t + 1] * 3 + j] + R[m.idx[t + 2] * 3 + j]) / 3; for (let t = 0; t < end; t += 3) { const v = m.idx[t]; if (keep(m.mat[v * 2], m.mat[v * 2 + 1], [c(t, 0), c(t, 1), c(t, 2)])) I.push(m.idx[t], m.idx[t + 1], m.idx[t + 2]); }
  const src = Uint32Array.from(I); let r = S.simplifyWithAttributes(src, P, 3, D, 3, [w, w, w], null, n * 3, 1, [])[0]; if (r.length > n * 3.9) r = S.simplify(src, P, 3, n * 3, 1, ['Prune'])[0]; if (r.length > n * 4.5 || r.length < n) r = S.simplifySloppy(src, P, 3, null, n * 3, 1)[0];
  const map = new Map(), f = o.pos.length / 3; for (const v of r) { let k = map.get(v); if (k === undefined) { k = f + map.size; map.set(v, k);
    const W = {}; for (let j = 0; j < 4; j++) if (m.wt[v * 4 + j]) { const b = bones(m.bone[v * 4 + j]); W[b] = (W[b] || 0) + m.wt[v * 4 + j]; } const e = Object.entries(W).sort((a, b) => b[1] - a[1]), b0 = +e[0][0], b1 = e[1] ? +e[1][0] : b0, w0 = e[1] ? e[0][1] / (e[0][1] + e[1][1]) : 1, p = [0, 1, 2].map((j) => P[v * 3 + j]), q = [0, 1, 2].map((j) => D[v * 3 + j]), rr = [0, 1, 2].map((j) => R[v * 3 + j]);
    const gr = typeof grow === 'function' ? grow(rr) : grow; o.pos.push(...p.map((x, j) => x + q[j] * gr)); o.nor.push(...q); o.kind.push(reg, u8(((rr[0] + 0.12) / 0.24) * 255), u8(((rr[1] - 1.5) / 0.32) * 255), u8(((rr[2] + 0.13) / 0.26) * 255)); o.bone.push(b0, b1, u8(w0 * 255), u8(ao(p))); } o.idx.push(k); }
}
// 一段肢体：stations 是一串截面 [x, y, z, 左右半径, 前后半径, 骨头, 权重, 骨头二, 明暗]，首尾收口
function tube(o, seg, reg, st, cap = 3) {
  const n = st.length, V = (s) => new THREE.Vector3(s[0], s[1], s[2]), first = o.pos.length / 3; st.forEach((s, i) => {
    const ax = V(st[Math.min(n - 1, i + 1)]).sub(V(st[Math.max(0, i - 1)])).normalize(), z = new THREE.Vector3(0, 0, 1).addScaledVector(ax, -ax.z).normalize(), x = new THREE.Vector3().crossVectors(z, ax).normalize();
    for (let k = 0; k < seg; k++) { const a = ((k + 0.5) / seg) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), p = V(s).addScaledVector(x, c * s[3]).addScaledVector(z, q * s[4]), m = new THREE.Vector3().addScaledVector(x, c / s[3]).addScaledVector(z, q / s[4]).normalize(); o.pos.push(p.x, p.y, p.z); o.nor.push(...m); o.kind.push(reg, 128, 0, 128); o.bone.push(s[5], s[7] ?? s[5], u8((s[6] ?? 1) * 255), s[8] ?? 255); }
  });
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < seg; k++) { const a = first + i * seg + k, b = first + i * seg + ((k + 1) % seg), c = a + seg, d = b + seg; o.idx.push(a, b, d, a, d, c); }
  for (const [e, f] of [[0, cap & 1], [n - 1, cap & 2]]) if (f) for (let k = 1; k < seg - 1; k++) { const b = first + e * seg; o.idx.push(b, ...(e ? [b + k, b + k + 1] : [b + k + 1, b + k])); }
}
// 中远景的头：从头中心往四周打射线，在真头表面按经纬取点，头发处再撑出一层；着色用没撑开的坐标
function globe(o, m, seg, polar, reg, grow) {
  const s = m.meta.scale, R = (v) => [0, 1, 2].map((j) => (m.rest[v * 4 + j] * 2) / 32767), T = [], C = new THREE.Vector3(0, 1.655, -0.005); for (let t = 0; t < m.meta.seg[0][1]; t += 3) if (m.mat[m.idx[t] * 2] === 0) T.push([0, 1, 2].map((j) => new THREE.Vector3(...R(m.idx[t + j]))));
  const ray = new THREE.Ray(C, new THREE.Vector3()), hit = new THREE.Vector3(), put = (d) => { ray.direction.copy(d); let far = 0.02; for (const [a, b, c] of T) if (ray.intersectTriangle(a, b, c, false, hit)) far = Math.max(far, Math.min(0.15, hit.distanceTo(C))); const q = C.clone().addScaledVector(d, far), g = grow(q.toArray()), p = q.clone().addScaledVector(d, g); o.pos.push(...p); o.nor.push(...d); o.kind.push(reg, u8(((q.x + 0.12) / 0.24) * 255), u8(((q.y - 1.5) / 0.32) * 255), u8(((q.z + 0.13) / 0.26) * 255)); o.bone.push(4, 4, 255, q.y < 1.56 ? 190 : 255); };
  const f = o.pos.length / 3; put(new THREE.Vector3(0, 1, 0)); for (const a of polar) for (let k = 0; k < seg; k++) { const w = (k / seg) * Math.PI * 2, e = a * RAD; put(new THREE.Vector3(Math.sin(e) * Math.sin(w), Math.cos(e), Math.sin(e) * Math.cos(w))); }
  for (let k = 0; k < seg; k++) o.idx.push(f, f + 1 + k, f + 1 + ((k + 1) % seg)); for (let i = 0; i < polar.length - 1; i++) for (let k = 0; k < seg; k++) { const a = f + 1 + i * seg + k, b = f + 1 + i * seg + ((k + 1) % seg); o.idx.push(a, a + seg, b, b, a + seg, b + seg); }
}
const RAD = Math.PI / 180, TRIS = [{}, { shirt: 120 }, { shirt: 260, arm: 56, head: 170, hair: 70 }];
function person(m, h, girl, style, q) { // q：2 近景，1 中景，0 远景
  const o = { pos: [], nor: [], kind: [], bone: [], idx: [] }, J = m.meta.joints, T = TRIS[q], hi = q > 1, lo = q < 1, mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  if (lo) { const w = girl ? 0.92 : 1; tube(o, 5, 2, [[0, 0.83, 0, 0.19 * w, 0.14, 0, 1, 0, 185], [0, 1.30, -0.01, 0.185 * w, 0.125, 2, 1, 2, 245], [0, 1.43, -0.012, 0.165 * w, 0.085, 2], [0, 1.50, -0.012, 0.065, 0.06, 2]], 0); }
  else take(o, m, (r) => r === 2, T.shirt, 2, { bones: (b) => (b > 12 ? 0 : b), grow: lo ? 0.004 : 0, ao: ([x, y]) => 255 * (0.72 + 0.28 * Math.min(1, Math.max(0, (y - 0.84) / 0.3))) * (Math.abs(x) < 0.2 && Math.abs(x) > 0.14 && y > 1.15 && y < 1.3 ? 0.8 : 1) });
  for (const [s, g] of [[0, 1], [1, -1]]) { const el = J[7 + s * 4], wr = J[8 + s * 4], F = 7 + s * 4, H = (t, a, b) => [...mix(el, wr, t), a, b, F]; if (hi) take(o, m, (r, _, p) => r === 0 && p[0] * g > 0.2 && p[0] * g < 0.545 && p[1] > 0.7, T.arm, 8, { grow: 0.002, w: 0.2 }); else { const sh = J[6 + s * 4], U = 6 + s * 4, E = (a, b, t, rr, bb, w, b2) => [...mix(a, b, t), rr, rr, bb, w, b2]; if (lo) tube(o, 3, 2, [E(sh, el, -0.12, 0.05, U, 0.5, 2), E(sh, el, 0.6, 0.064, U)], 3); tube(o, lo ? 3 : 5, 8, [E(sh, el, 0.35, 0.046, U), E(sh, el, 1, 0.043, U, 0.5, F), ...(lo ? [] : [E(el, wr, 0.35, 0.042, F)]), E(el, wr, 0.97, 0.031, F)], 0); }
    if (lo) tube(o, 3, 0, [H(0.92, 0.032, 0.03), H(1.6, 0.02, 0.036)], 2); else tube(o, hi ? 6 : 4, 0, [H(0.9, 0.024, 0.029), H(1.16, 0.018, 0.041), H(1.4, 0.016, 0.043), H(1.66, 0.009, 0.026)], 2); } // 手指太细，减面后会碎，用一块手掌代替
  const nape = (p) => p[1] - 1.588 - Math.max(p[2] + 0.02, 0) * 0.7, puff = (p) => 0.003 + style * Math.min(1, Math.max(0, brow(p) / 0.02)) * Math.min(1, Math.max(0, nape(p) / 0.03)) * (0.55 + 0.45 * Math.min(1, Math.max(0, (p[1] - 1.66) / 0.08)));
  if (!hi) { globe(o, h, lo ? 6 : 10, lo ? [48, 92, 140] : [30, 58, 82, 106, 128, 146], girl ? 7 : 6, puff); tube(o, lo ? 3 : 5, 0, [[0, 1.45, -0.012, 0.06, 0.06, 2, 1, 2, 130], [0, 1.60, -0.012, 0.055, 0.058, 4, 1, 4, 130]], 0); }
  else { take(o, h, (r) => r === 0, T.head, girl ? 7 : 6, { ao: ([, y]) => (y < 1.53 ? 170 : 255), w: 0.25 });
  take(o, h, (r, _, p) => r === 0 && brow(p) > -0.007 && nape(p) > -0.006, T.hair, 1, { w: 0.15, grow: puff }); } // 头发：头皮往外撑出一层
  if (girl && style > 0.02) tube(o, hi ? 7 : 4, 1, [[0, 1.74, -0.07, 0.078, 0.045, 4], [0, 1.60, -0.088, 0.088, 0.042, 4], [0, 1.47, -0.10, 0.075, 0.03, 4, 0.5, 2], [0, 1.37, -0.115, 0.04, 0.02, 2]]); // 披肩发
  for (const s of [0, 1]) {
    const L = 13 + s * 4, hp = J[L], kn = J[L + 1], an = J[L + 2], n = hi ? 7 : lo ? 3 : 5, at = (p, r, b, k, b2, ao) => [p[0], p[1], p[2], r, r, b, k, b2, ao];
    tube(o, n, 3, [at(mix(hp, kn, -0.10), 0.096, 0, 0.5, L, 140), ...(lo ? [] : [at(mix(hp, kn, 0.3), 0.088, L, 1, L, 215)]), ...(hi ? [at(mix(hp, kn, 0.86), 0.066, L, 0.85, L + 1)] : []), at(kn, 0.066, L, 0.5, L + 1), ...(hi ? [at(mix(kn, an, 0.16), 0.064, L + 1, 0.9, L), at(mix(kn, an, 0.5), 0.063, L + 1)] : []), at(mix(kn, an, 0.98), 0.060, L + 1)], hi ? 2 : 3);
    if (!lo) tube(o, hi ? 6 : 4, 4, [[an[0], 0.05, -0.06, 0.04, 0.05, L + 1], [an[0], 0.045, 0.06, 0.05, 0.045, L + 1], [an[0], 0.03, 0.19, 0.035, 0.028, L + 1]]);
  }
  return o;
}
const chunk = []; let off = 0; const put = (a) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = Buffer.alloc((4 - (b.length % 4)) % 4), o = off; chunk.push(b, pad); off += b.length + pad.length; return [o, a.length]; };
const M = { body: load('body'), bodyf: load('bodyf') }, lods = [];
for (const [k, style] of [['h0', 0.016], ['h2', 0.009], ['h5', 0.026], ['h6', 0.022], ['h7', 0.017]]) { const h = load(k), girl = !h.meta.sex; lods.push([2, 1, 0].map((q) => { const o = person(M[girl ? 'bodyf' : 'body'], h, girl, style, q), n = o.pos.length / 3, P = new Int16Array(n * 4), N = new Int8Array(n * 4); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { P[i * 4 + j] = Math.round(o.pos[i * 3 + j] * 16000); N[i * 4 + j] = Math.round(o.nor[i * 3 + j] * 127); } console.log(k, q, o.idx.length / 3, n); return { p: put(P), n: put(N), k: put(Uint8Array.from(o.kind)), b: put(Uint8Array.from(o.bone)), i: put(Uint16Array.from(o.idx)) }; })); }
let j = Buffer.from(JSON.stringify({ joints: M.body.meta.joints, lods })); j = Buffer.concat([j, Buffer.alloc((4 - ((j.length + 4) % 4)) % 4, 32)]); const h = Buffer.alloc(4); h.writeUInt32LE(j.length); fs.writeFileSync(new URL('crowd.bin', dir), Buffer.concat([h, j, ...chunk]));
