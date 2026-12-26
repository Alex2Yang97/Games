// 小物件的建模工具：方块、圆柱、球、放样，带顶点色和材质参数。
import * as THREE from 'three';
export class Shape { // 顶点属性 aM = [金属度, 粗糙度, 自发光, 编号]
  constructor() { this.P = []; this.N = []; this.C = []; this.M = []; this.U = []; this.m = new THREE.Matrix4(); this.set([1, 1, 1]); }
  set(c, metal = 0, rough = 0.7, glow = 0, id = 0) { this.c = c; this.mm = [metal, rough, glow, id]; return this; }
  xf(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) { this.m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s)); return this; }
  tri(p, n, u) { const v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(this.m); for (let i = 0; i < 3; i++) { v.fromArray(p[i]).applyMatrix4(this.m); this.P.push(v.x, v.y, v.z); v.fromArray(n[i]).applyMatrix3(nm).normalize(); this.N.push(v.x, v.y, v.z); this.C.push(...this.c); this.M.push(...this.mm); this.U.push(...(u ? u[i] : [0, 0])); } }
  add(g) { const q = g.index ? g.toNonIndexed() : g, p = q.attributes.position.array, n = q.attributes.normal.array, u = q.attributes.uv?.array; for (let i = 0; i < p.length; i += 9) { const k = i / 9 * 6, at = (a, o) => [a[i + o], a[i + o + 1], a[i + o + 2]]; this.tri([at(p, 0), at(p, 3), at(p, 6)], [at(n, 0), at(n, 3), at(n, 6)], u && [[u[k], u[k + 1]], [u[k + 2], u[k + 3]], [u[k + 4], u[k + 5]]]); } return this; }
  box(w, h, d) { return this.add(new THREE.BoxGeometry(w, h, d)); }
  cyl(r0, r1, h, n = 10, open = false) { return this.add(new THREE.CylinderGeometry(r1, r0, h, n, 1, open)); }
  ball(r, a = 12, b = 8) { return this.add(new THREE.SphereGeometry(r, a, b)); }
  done() { const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n); g.setAttribute('position', f(this.P, 3)); g.setAttribute('normal', f(this.N, 3)); g.setAttribute('aCol', f(this.C, 3)); g.setAttribute('aM', f(this.M, 4)); g.setAttribute('uv', f(this.U, 2)); g.computeBoundingSphere(); return g; }
}
