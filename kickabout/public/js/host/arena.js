// 环形看台：圆角矩形路径上拉出两层台阶、包厢灯带和顶棚，坐满观众。靠镜头一侧单独成组，正式比赛机位时收起来
import * as THREE from 'three';
import { makeCrowd } from './crowd.js';
import { canvasTex } from './geo.js';

export const ROWS = [14, 11], TREAD = 0.82;
export function makeArena(root, pitch, field, X) {
  const { rnd, own, std, tex, crowd, uniforms, night, clock } = X, gap = 4.4, A = pitch.hx + gap, B = (pitch.hy - pitch.ly) / 2 + gap, R = 7, cy = pitch.cy, near = new THREE.Group(), rest = new THREE.Group(); root.add(near, rest);
  // 八段：四条直边、四个圆角。at(段, 0..1, 外扩距离) 给出位置与朝外的法线
  const a = A - R, b = B - R, segs = [
    { l: a * 2, c: [-a, -b], t: [1, 0], n: [0, -1] }, { arc: -Math.PI / 2, c: [a, -b] }, { l: b * 2, c: [a, -b], t: [0, 1], n: [1, 0] }, { arc: 0, c: [a, b], near: 1 },
    { l: a * 2, c: [a, b], t: [-1, 0], n: [0, 1], near: 1 }, { arc: Math.PI / 2, c: [-a, b], near: 1 }, { l: b * 2, c: [-a, b], t: [0, -1], n: [-1, 0] }, { arc: Math.PI, c: [-a, -b] }];
  const len = (s, d) => s.l ?? ((R + d) * Math.PI) / 2, at = (s, u, d) => { if (s.t) return [s.c[0] + s.t[0] * s.l * u + s.n[0] * (R + d), s.c[1] + s.t[1] * s.l * u + s.n[1] * (R + d) + cy, s.n[0], s.n[1]]; const q = s.arc + (u * Math.PI) / 2, x = Math.cos(q), z = Math.sin(q); return [s.c[0] + x * (R + d), s.c[1] + z * (R + d) + cy, x, z]; };
  // 沿路径拉伸一条截面；col 给每段截面一个明暗
  const round = segs.reduce((n, s) => n + len(s, 6), 0), fit = (Math.round(round / 24) * 24) / round; // 贴图绕场一圈正好接上
  const ext = (prof, which, shade = () => 1) => { const P = [], N = [], U = [], C = []; let run = 0; for (const s of segs) { const n = s.t ? Math.max(1, Math.round(s.l / 8)) : 10, L = len(s, 6); if (!!s.near === which) for (let i = 0; i < n; i++) { let v = 0; for (let k = 0; k < prof.length - 1; k++) { const [d0, y0] = prof[k], [d1, y1] = prof[k + 1], dl = Math.hypot(d1 - d0, y1 - y0), nd = -(y1 - y0) / dl, ny = (d1 - d0) / dl, q = [[i / n, d0, y0, v], [(i + 1) / n, d0, y0, v], [(i + 1) / n, d1, y1, v + dl], [i / n, d0, y0, v], [(i + 1) / n, d1, y1, v + dl], [i / n, d1, y1, v + dl]]; for (const [u, d, y, w] of q) { const p = at(s, u, d), e = shade(k, d, y); P.push(p[0], y, p[1]); N.push(p[2] * nd, ny, p[3] * nd); U.push(((run + u * L) * fit) / 3, w / 3); C.push(e, e, e); } v += dl; } } run += L; }
    const g = own(new THREE.BufferGeometry()); for (const [k, l, z] of [['position', P, 3], ['normal', N, 3], ['uv', U, 2], ['color', C, 3]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(l), z)); return g; };
  const both = (prof, m, shade) => { for (const w of [true, false]) { const o = new THREE.Mesh(ext(prof, w, shade), m); o.receiveShadow = false; (w ? near : rest).add(o); } };

  const dk = night ? 0.8 : 1, tiers = [{ d: 1.2, y: 1.0, rise: 0.42, n: ROWS[0], dim: (i) => (1 - i * 0.026) * dk }, { d: 11.6, y: 9.0, rise: 0.56, n: ROWS[1], dim: (i) => (0.8 - i * 0.032) * dk }];
  const conc = std({ map: tex.concrete_wall_008_c, normalMap: tex.concrete_wall_008_n, color: night ? '#8b93a3' : '#c3c2bd', roughness: 0.92, vertexColors: true, side: THREE.DoubleSide });
  for (const [k, t] of tiers.entries()) { const p = k ? [[t.d - 0.2, t.y - 1.4], [t.d - 0.2, t.y + 0.75], [t.d - 0.05, t.y + 0.75], [t.d - 0.05, t.y]] : [[0, 0], [0, 1.0], [0.15, 1.0], [t.d, 1.0]]; for (let i = 0; i < t.n; i++) p.push([t.d + i * TREAD, t.y + i * t.rise], [t.d + (i + 1) * TREAD, t.y + i * t.rise]); both(p, conc, (_, d) => t.dim(Math.max(0, (d - t.d) / TREAD)) * (k ? 0.9 : 1)); }
  const t0 = tiers[0], t1 = tiers[1], bd = t0.d + t0.n * TREAD, by = t0.y + t0.n * t0.rise; both([[bd, by - 0.5], [bd, t1.y - 1.4], [t1.d - 0.2, t1.y - 1.4]], conc, () => 0.4);
  // 包厢玻璃与两层之间的灯带
  both([[bd - 0.06, by + 0.5], [bd - 0.06, t1.y - 1.45]], std({ color: '#20262e', emissive: '#ffd9a0', emissiveIntensity: night ? 0.5 : 0.12, roughness: 0.08, metalness: 0.4, side: THREE.DoubleSide }));
  const band = own(canvasTex(2048, 64, (g) => { g.fillStyle = '#05080f'; g.fillRect(0, 0, 2048, 64); g.font = '900 46px "Arial Black","PingFang SC","Microsoft YaHei",sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center'; ['KICKABOUT', '踢野球', 'KICKABOUT', '踢野球'].forEach((t, i) => { g.fillStyle = i % 2 ? '#ffd54a' : '#ffffff'; g.fillText(t, 256 + i * 512, 35); g.fillStyle = i % 2 ? '#2f6bff' : '#ff3b4a'; g.fillRect(i * 512 - 60, 8, 120, 48); }); })); band.wrapS = band.wrapT = THREE.RepeatWrapping;
  const led = own(new THREE.MeshBasicMaterial({ map: band, side: THREE.DoubleSide })); led.color.setScalar(night ? 1.7 : 1.0); led.onBeforeCompile = (s) => { s.uniforms.clock = clock; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float clock;').replace('#include <map_fragment>', 'diffuseColor *= texture2D(map, vec2(vMapUv.x * .125 + clock * .012, vMapUv.y * 3. / .8));'); }; both([[t1.d - 0.24, t1.y - 0.35], [t1.d - 0.24, t1.y + 0.45]], led);
  // 后墙与顶棚
  const td = t1.d + t1.n * TREAD, ty = t1.y + t1.n * t1.rise, edge = 9.2, rh = ty + 4.6; both([[td, ty - 0.6], [td, rh]], conc, () => 0.4);
  both([[td + 0.4, rh + 0.7], [edge, rh + 2.0], [edge, rh + 1.45], [td + 0.4, rh]], std({ color: night ? '#5a6475' : '#e4e8ea', roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide, vertexColors: true }), (k) => (k === 2 ? 0.42 : 1));
  const white = std({ color: night ? '#8b95a6' : '#eef1f3', roughness: 0.45, metalness: 0.2 }), I = (list, g, m, group) => { const o = new THREE.InstancedMesh(own(g), m, list.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), c = new THREE.Color(); list.forEach((v, i) => { o.setMatrixAt(i, M.compose(new THREE.Vector3(v.x, v.y, v.z), q.setFromEuler(e.set(v.p || 0, v.r, 0)), new THREE.Vector3(...(v.s || [1, 1, 1])))); if (v.c) o.setColorAt(i, c.set(v.c)); }); own(o); o.computeBoundingSphere(); group.add(o); return o; };
  for (const w of [true, false]) {
    const g = w ? near : rest, truss = [], lamps = [], rails = [], seats = [], fans = []; segs.forEach((s, si) => {
      if (!!s.near !== w) return; const L = len(s, 8), nt = Math.max(2, Math.round(L / 6)); for (let i = 0; i < nt; i++) { const p = at(s, (i + 0.5) / nt, 0), yaw = Math.atan2(p[2], p[3]); const m = at(s, (i + 0.5) / nt, (edge + td) / 2); truss.push({ x: m[0], y: rh + 0.35, z: m[1], r: yaw, p: 0.105, s: [0.22, 0.5, td - edge] }); }
      const nl = Math.max(2, Math.round(len(s, edge) / 2.1)); for (let i = 0; i < nl; i++) { const m = at(s, (i + 0.5) / nl, edge - 0.05); lamps.push({ x: m[0], y: rh + 1.25, z: m[1], r: Math.atan2(m[2], m[3]), p: -0.75 }); }
      const nr = Math.max(1, Math.round(len(s, 0) / 1.6)); for (let i = 0; i < nr; i++) { const m = at(s, (i + 0.5) / nr, 0.08); rails.push({ x: m[0], y: 1.0, z: m[1], r: Math.atan2(m[2], m[3]) }); }
      tiers.forEach((t, k) => { for (let r = 0; r < t.n; r++) {
        const d = t.d + (r + 0.42) * TREAD, W = len(s, d), nb = Math.max(1, Math.round((s.l ?? (R * Math.PI) / 2 + 9) / 9)), n = Math.floor(W / 0.56); for (let i = 0; i < n; i++) {
          const u = (i + 0.5) / n, sec = u * nb, q = Math.abs(sec - Math.round(sec)) * (W / nb); if (q < 0.62) continue; const p = at(s, u, d), yaw = Math.atan2(-p[2], -p[3]), y = t.y + r * t.rise, dim = t.dim(r), end = p[0] < -A * 0.55 ? 0 : p[0] > A * 0.55 ? 1 : p[0] < 0 ? 2 : 3, mode = pitch.mode === 'ffa' ? 4 : end;
          const tint = (Math.floor(sec) + si) % 2; seats.push({ x: p[0] + p[2] * 0.2, y, z: p[1] + p[3] * 0.2, r: yaw, c: new THREE.Color(night ? (tint ? '#26406e' : '#1f355c') : tint ? '#9a2229' : '#861c23').multiplyScalar(dim * (0.86 + ((r * 7 + i * 13) % 11) * 0.02)) });
          if (rnd() < (k ? 0.86 : 0.93)) fans.push({ x: p[0] + (rnd() - 0.5) * 0.08, y, z: p[1] + (rnd() - 0.5) * 0.08, r: yaw + (rnd() - 0.5) * 0.5, s: 0.9 + rnd() * 0.13, ...dress(rnd, mode), up: rnd() < (k ? 0.03 : 0.05) || (mode < 2 && !k && r < 9 && rnd() < 0.55), lod: k ? 2 : r > 3 || w ? 1 : 0, dim, block: si * 100 + Math.floor(sec) * 4 + k * 2 + (r > 6 ? 1 : 0) });
        } } });
    });
    const seat = new THREE.BufferGeometry(); { // 一次成型的塑料椅：靠背两侧往前包、上角是圆的，座面中间凹下去；底部和夹角压暗
      const P = [], N = [], K = [], ix = [], put = (rows) => { const o = P.length / 3, w = rows[0].length; for (const l of rows) for (const [x, y, z, c] of l) { P.push(x, y, z); N.push(0, 0, 0); K.push(c, c, c); } for (let a = 0; a + 1 < rows.length; a++) for (let b = 0; b + 1 < w; b++) { const i = o + a * w + b; ix.push(i, i + 1, i + w + 1, i, i + w + 1, i + w); } };
      const X = [-0.235, -0.15, 0, 0.15, 0.235], bow = (x) => 0.075 * (x / 0.235) ** 2; put([[0.44, 1, 0.35], [0.6, 1, 0.7], [0.8, 1, 1], [0.87, 0.8, 1.12]].map(([y, w, c]) => X.map((x) => [x * w, y - (y > 0.85 ? Math.abs(x) * 0.12 : 0), -0.13 - (y - 0.44) * 0.17 + bow(x), c * (1 - Math.abs(x) * 0.5)]))); put([[0.27, 0.31, 0.6], [0.25, 0.435, 1.05], [0.05, 0.425, 0.85], [-0.12, 0.43, 0.35]].map(([z, y, c]) => X.map((x) => [x, y + bow(x) * 0.45, z, c])));
      seat.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); seat.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N), 3)); seat.setAttribute('color', new THREE.BufferAttribute(new Float32Array(K), 3)); seat.setIndex(ix); seat.computeVertexNormals(); }
    I(seats, seat, std({ roughness: 0.5, vertexColors: true }), g); I(truss, new THREE.BoxGeometry(1, 1, 1), white, g); const bar = new THREE.BoxGeometry(1.62, 0.05, 0.05); bar.translate(0, 0.95, 0); I(rails, bar, white, g); I(rails, new THREE.BoxGeometry(0.05, 0.95, 0.05).translate(0, 0.475, 0), white, g);
    const lm = own(new THREE.MeshBasicMaterial()); lm.color.setScalar(night ? 26 : 1.1); I(lamps, new THREE.BoxGeometry(1.5, 0.5, 0.12), lm, g); for (const k of makeCrowd(g, crowd, fans, rnd, uniforms)) own(k);
  }
  // 场边：几名安保站在围板外，穿深色，不和玩家的颜色抢眼
  const staff = []; for (const s of segs) { if (s.near) continue; const n = Math.max(1, Math.round(len(s, 0) / 13)); for (let i = 0; i < n; i++) { const p = at(s, (i + 0.3 + rnd() * 0.4) / n, -1.1); staff.push({ x: p[0], y: 0, z: p[1], r: Math.atan2(-p[2], -p[3]) + (rnd() < 0.4 ? Math.PI : 0), s: 0.97 + rnd() * 0.06, c: '#39424f', up: true, side: 3, block: 9000 }); } } for (const k of makeCrowd(rest, crowd, staff, rnd, uniforms, true)) own(k);
  return { near, front: B + cy, rim: { edge: A + edge, h: rh + 1.2 } };
}
// 看台配色：两端是两队的死忠，中间混坐
export function shirt(rnd, end) {
  const pick = (l) => l[Math.floor(rnd() * l.length)], calm = ['#e9e7e1', '#d7d9dc', '#2b2f38', '#1c1e24', '#4a5568', '#7b8794', '#5c4a3d', '#30435f', '#a9a294', '#6d2230', '#355c46', '#c9b27c'], red = ['#c4141f', '#b01019', '#d8232d', '#9a0f18'], blue = ['#1648c8', '#123da8', '#2b5bd9', '#0f2f86'], x = rnd();
  if (end === 0) return x < 0.62 ? pick(red) : pick(calm); if (end === 1) return x < 0.62 ? pick(blue) : pick(calm); if (end === 2) return x < 0.28 ? pick(red) : x < 0.33 ? pick(blue) : pick(calm); if (end === 3) return x < 0.28 ? pick(blue) : x < 0.33 ? pick(red) : pick(calm); return x < 0.3 ? pick(['#e5383b', '#2563eb', '#f7d046', '#36b37e', '#ff8a5c', '#7d6ee7']) : pick(calm);
}
// 穿什么、帮谁加油：两端的人都算死忠，中间的看衣服颜色
export function dress(rnd, end) { const c = shirt(rnd, end); return { c, side: end < 2 ? end : end > 3 ? 2 : /^#(c4|b01|d8|9a)/.test(c) ? 0 : /^#(16|12|2b5|0f)/.test(c) ? 1 : 2 }; }
