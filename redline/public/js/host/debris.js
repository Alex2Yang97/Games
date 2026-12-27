// 能撞飞的路边物件，以及从车上掉下来的零件（保险杠、引擎盖、车门、后视镜、尾翼）。
// 物件的运动由模拟算好，这里只画；零件只影响画面，但用的是同一套刚体。
import * as THREE from 'three';
import { Bag } from './geo.js';
import { dress } from './shade.js';
import { COLORS } from '../shared.js';
import { CLUTTER } from '../sim/clutter.js';
import { fly, launch } from '../sim/body.js';
import { gap } from '../sim/track.js';
const R = () => Math.random() - 0.5, PAL = ['#b9bec2', '#17191c', '#4d545b', '#5e1212', '#142a47', '#d5d0c0', '#2b3a2e', '#6d7378'];
// 顶点色的第四位是材质：0 塑料、1 反光膜、2 金属、3 橡胶、4 车漆（用实例颜色）、5 实例颜色的塑料
class Kit extends Bag {
  constructor() { super(['tint']); this.ex.tint = [1, 1, 1, 0]; } c(r, g, b, k = 0) { this.ex.tint = [r, g, b, k]; return this; }
  disc(y, r, n = 14, up = 1) { const o = this.v(0, y, 0, 0, up, 0), a = []; for (let i = 0; i <= n; i++) a.push(this.v(Math.cos((i / n) * 6.2832) * r, y, Math.sin((i / n) * 6.2832) * r, 0, up, 0)); for (let i = 0; i < n; i++) up > 0 ? this.tri(o, a[i + 1], a[i]) : this.tri(o, a[i], a[i + 1]); return this; }
  // 弯曲的薄板：f(u, v) 给出位置，u、v 都从 -1 到 1
  sheet(f, nu, nv) { const at = [], e = 0.02; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = (i / nu) * 2 - 1, v = (j / nv) * 2 - 1, p = f(u, v), a = f(u + e, v), b = f(u, v + e), x = a.map((q, k) => q - p[k]), y = b.map((q, k) => q - p[k]), n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], l = Math.hypot(...n) || 1; at.push(this.v(...p, n[0] / l, n[1] / l, n[2] / l)); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * (nu + 1) + i; this.quad(at[k], at[k + 1], at[k + nu + 2], at[k + nu + 1]); } return this; }
}
const ORANGE = [0.95, 0.17, 0.015], WHITE = [0.86, 0.86, 0.84], BLACK = [0.018, 0.019, 0.021];
const SHAPES = {
  cone(b) { b.c(...BLACK, 3).box(0, 0, 0, 0.4, 0.035, 0.4); const y = [0.035, 0.24, 0.36, 0.48, 0.57, 0.72], r = (h) => 0.142 - (h / 0.72) * 0.115; for (let i = 0; i < 5; i++) { b.c(...(i % 2 ? WHITE : ORANGE), i % 2 ? 1 : 0); b.tube([0, y[i], 0], [0, y[i + 1], 0], r(y[i]), r(y[i + 1]), 14); } b.c(...BLACK).disc(0.72, 0.027, 8); },
  drum(b) { const y = [0.06, 0.25, 0.27, 0.45, 0.47, 0.65, 0.67, 0.85, 0.98], w = [0.3, 0.295, 0.288, 0.285, 0.278, 0.275, 0.268, 0.262, 0.23]; for (let i = 0; i < 8; i++) { const band = i === 2 || i === 6; b.c(...(band ? WHITE : ORANGE), band || i === 4 ? 1 : 0); b.tube([0, y[i], 0], [0, y[i + 1], 0], w[i], w[i + 1], 18); } b.c(...ORANGE).disc(0.98, 0.23, 18); b.box(0, 0.98, 0, 0.2, 0.05, 0.05); b.c(...BLACK, 3).tube([0, 0, 0], [0, 0.07, 0], 0.33, 0.31, 18); b.disc(0.07, 0.31, 18); },
  barrel(b) { b.c(1, 1, 1, 5); const y = [0, 0.03, 0.29, 0.31, 0.33, 0.57, 0.59, 0.61, 0.86, 0.89], w = [0.3, 0.29, 0.29, 0.302, 0.29, 0.29, 0.302, 0.29, 0.29, 0.3]; for (let i = 0; i < 9; i++) b.tube([0, y[i], 0], [0, y[i + 1], 0], w[i], w[i + 1], 20); b.disc(0.87, 0.292, 20); b.disc(0.01, 0.292, 20, -1); b.c(0.1, 0.1, 0.1, 2).tube([0.16, 0.87, 0], [0.16, 0.895, 0], 0.035, 0.035, 8); },
  crate(b) { b.c(0.17, 0.095, 0.045).box(0, 0.03, 0, 0.78, 0.74, 0.78, 0, { bottom: true }); for (let i = 0; i < 5; i++) { const y = 0.05 + i * 0.148, k = 0.85 + 0.3 * ((i * 7) % 5) / 5; b.c(0.36 * k, 0.215 * k, 0.105 * k); for (const s of [-1, 1]) { b.box(s * 0.4, y, 0, 0.025, 0.13, 0.8); b.box(0, y, s * 0.4, 0.8, 0.13, 0.025); } b.box(-0.32 + i * 0.16, 0.77, 0, 0.145, 0.025, 0.82); } b.c(0.30, 0.175, 0.08); for (const x of [-0.39, 0.39]) for (const z of [-0.39, 0.39]) b.box(x, 0, z, 0.075, 0.79, 0.075); },
  bin(b) { b.c(1, 1, 1, 5); const q = (y0, y1, a0, c0, a1, c1) => { const P = [[-1, 1], [1, 1], [1, -1], [-1, -1]]; for (let i = 0; i < 4; i++) { const p = P[i], n = P[(i + 1) % 4]; b.face([p[0] * a0, y0, p[1] * c0], [n[0] * a0, y0, n[1] * c0], [n[0] * a1, y1, n[1] * c1], [p[0] * a1, y1, p[1] * c1]); } }; q(0.07, 0.95, 0.21, 0.23, 0.285, 0.32); q(0.95, 1.0, 0.3, 0.335, 0.3, 0.335); q(1.0, 1.06, 0.305, 0.34, 0.27, 0.28); b.face([-0.27, 1.06, 0.28], [0.27, 1.06, 0.28], [0.27, 1.06, -0.28], [-0.27, 1.06, -0.28]); b.c(...BLACK, 3); for (const s of [-1, 1]) { b.tube([s * 0.2, 0.1, -0.25], [s * 0.27, 0.1, -0.25], 0.1, 0.1, 12); } b.tube([-0.27, 0.98, -0.38], [0.27, 0.98, -0.38], 0.018, 0.018, 6); b.box(0, 0.02, 0, 0.36, 0.05, 0.36); },
  post(b) { b.c(...WHITE).box(0, 0, 0, 0.11, 1.0, 0.045); b.box(0, 1.0, 0, 0.09, 0.03, 0.035); b.c(...BLACK).box(0, 0.74, 0, 0.114, 0.2, 0.049); b.c(0.95, 0.3, 0.04, 1); for (const z of [-0.027, 0.027]) b.box(0, 0.78, z, 0.06, 0.12, 0.006); },
};
// 掉下来的零件。原点在底面中心
const PARTS = {
  bumper: { m: 0.012, hw: 0.86, hl: 0.24, H: 0.34, light: 0.012, make(b) { b.c(1, 1, 1, 4).sheet((u, v) => [u * 0.86, 0.2 + v * 0.15, 0.2 - u ** 4 * 0.3 - u * u * 0.08 + (1 - v * v) * 0.05], 14, 4); b.c(...BLACK).sheet((u, v) => [u * 0.8, 0.045 - v * 0.012, 0.1 + v * 0.1 - u ** 4 * 0.28], 12, 1); b.box(0, 0.16, 0.12, 0.6, 0.08, 0.02); } },
  hood: { m: 0.016, hw: 0.66, hl: 0.52, H: 0.12, light: 0.03, make(b) { b.c(1, 1, 1, 4).sheet((u, v) => [u * (0.62 + v * 0.05), 0.05 + (1 - u * u) * 0.05 + (1 - v * v) * 0.03 - Math.max(0, Math.abs(u) - 0.9) * 0.3, -v * 0.52], 10, 8); b.c(...BLACK); b.box(0, 0.03, 0.1, 0.9, 0.02, 0.05); b.box(0.2, 0.03, 0, 0.05, 0.02, 0.8, 0.3); b.box(-0.2, 0.03, 0, 0.05, 0.02, 0.8, -0.3); } },
  door: { m: 0.025, hw: 0.54, hl: 0.07, H: 0.62, light: 0.016, make(b) { b.c(1, 1, 1, 4).sheet((u, v) => [u * 0.54 + (v > 0 ? v * 0.03 : 0), 0.31 + v * 0.3, 0.03 + (1 - v * v) * 0.05], 6, 6); b.c(0.05, 0.05, 0.055).sheet((u, v) => [-u * 0.5, 0.31 + v * 0.27, -0.02], 4, 4); b.c(0.3, 0.3, 0.31, 2).box(-0.32, 0.46, 0.08, 0.16, 0.025, 0.025); } },
  mirror: { m: 0.003, hw: 0.11, hl: 0.06, H: 0.13, light: 0.02, make(b) { const g = new THREE.SphereGeometry(1, 16, 10), P = g.attributes.position, q = (v) => Math.sign(v) * Math.abs(v) ** 0.45; for (let i = 0; i < P.count; i++) P.setXYZ(i, q(P.getX(i)), q(P.getY(i)), q(P.getZ(i))); g.computeVertexNormals(); b.c(1, 1, 1, 4).add(g, new THREE.Matrix4().makeScale(0.092, 0.05, 0.048).setPosition(0, 0.055, 0)); b.c(0.75, 0.78, 0.8, 2).box(0, 0.02, -0.05, 0.15, 0.07, 0.004); } },
  wing: { m: 0.01, hw: 0.82, hl: 0.16, H: 0.2, light: 0.014, make(b) { b.c(0.02, 0.021, 0.023).sheet((u, v) => [u * 0.82, 0.1 + v * v * 0.03 - v * 0.02, -v * 0.15], 6, 4); for (const s of [-1, 1]) { b.box(s * 0.82, 0.02, 0, 0.015, 0.17, 0.32); b.box(s * 0.4, 0, 0, 0.02, 0.1, 0.1); } } },
};
export function debris(scene, world, race, shade) {
  const { P, T } = world, night = P.lampK > 0 || P.wet > 0, trash = [];
  const mat = dress(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, side: THREE.DoubleSide }), { key: 'debris' + (night ? 'N' : ''), vis: true, vhead: 'attribute vec4 tint;varying vec4 vT;varying vec3 vO;', vend: 'vT=tint;vO=position;', head: 'varying vec4 vT;varying vec3 vO;',
    color: 'float tk=floor(vT.w+.5),dr=.55,dm=0.;vec3 dc=vT.rgb*.8;if(tk>3.5){dc=vColor.rgb;dr=tk>4.5?.5:.3;dm=tk>4.5?0.:.35;if(!gl_FrontFacing&&tk<4.5){dc=vec3(.02);dr=.7;dm=0.;}}else if(tk>2.5)dr=.85;else if(tk>1.5){dm=1.;dr=.3;}{float n=texture2D(uNoise,vO.xy*.9+vO.z*.6).r;dc*=mix(1.,.45+n,tk>1.5&&tk<2.5?.1:.5);dr=mix(dr,.8,smoothstep(.5,.75,n)*.5);}diffuseColor.rgb=dc;', rough: 'roughnessFactor=dr;', metal: 'metalnessFactor=dm;',
    emit: `if(tk>.5&&tk<1.5){float rd=length(vW-cameraPosition);totalEmissiveRadiance+=vT.rgb*(uBeamK*.35*smoothstep(150.,8.,rd)+${night ? '.05' : '0.'});}`, after: (s) => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', ''); } });
  const make = (fn, n) => { const b = new Kit(); fn(b); const m = new THREE.InstancedMesh(b.build(), mat, n); m.setColorAt(0, new THREE.Color(1, 1, 1)); m.frustumCulled = false; m.receiveShadow = true; m.matrixAutoUpdate = false; scene.add(m); trash.push(m); return m; };
  const mt = new THREE.Matrix4(), pv = new THREE.Vector3(), qt = new THREE.Quaternion(), eu = new THREE.Euler(), sc = new THREE.Vector3(1, 1, 1), col = new THREE.Color(), g = { pitch: 0, roll: 0, y: 0 }, sp = {}, at = {};
  const lie = (o, yaw) => { T.at(o.s, at); const a = Math.sin(yaw), c = Math.cos(yaw); g.pitch = -Math.atan(at.slope * (a * at.tx + c * at.tz) - at.bank * (a * at.nx + c * at.nz)); g.roll = Math.atan(at.slope * (c * at.tx - a * at.tz) - at.bank * (c * at.nx - a * at.nz)); g.y = at.y - o.d * at.bank; return g; };
  // ---- 路边物件：平时一次写好矩阵，被撞飞的每帧更新 ----
  const sets = {}, TONE = { barrel: ['#1c4f86', '#8a2f12', '#2c5b34', '#6d6f70'], bin: ['#1d3a26', '#23272b', '#1f3550'] };
  for (const o of race.clutter) (sets[o.kind] ??= { list: [] }).list.push(o);
  for (const k in sets) { const S = sets[k]; S.mesh = make(SHAPES[k], S.list.length); S.list.forEach((o, i) => { lie(o, o.yaw); o.at = { y: g.y, pitch: g.pitch, roll: g.roll }; mt.compose(pv.set(o.x, o.y, o.z), qt.setFromEuler(eu.set(g.pitch, o.yaw, g.roll, 'YXZ')), sc.setScalar(1)); o.mat = mt.clone(); const t = TONE[k]; o.tint = new THREE.Color(t ? t[i % t.length] : '#fff'); o.moved = false; }); S.sig = -1; S.mesh.count = 0; }
  // ---- 零件 ----
  const pool = {}, live = []; for (const k in PARTS) { pool[k] = make(PARTS[k].make, 10); pool[k].count = 0; }
  function drop(kind, m, lx, ly, lz, push = 3, yaw = 0) {
    const c = m.c, q = PARTS[kind]; if (live.length > 34) live.shift(); pv.set(lx, ly, lz).applyMatrix4(m.root.matrix); const e = m.root.matrix.elements, side = Math.sign(lx) || 0, f = Math.sign(lz) * (side && Math.abs(lx) > 0.6 ? 0 : 1), v = 0.7 + Math.random() * 0.25;
    const o = { kind, s: c.s, d: c.d, x: pv.x, y: pv.y, z: pv.z, yaw: Math.atan2(e[8], e[10]) + yaw, vx: c.vx * v + (e[0] * side + e[8] * f) * push + R() * 3, vy: 2 + Math.random() * 3.5, vz: c.vz * v + (e[2] * side + e[10] * f) * push + R() * 3, t: 14, col: c.cop ? '#0a0b0d' : COLORS[c.color]?.hex || '#888' }, b = launch(o, { ...q, body: 'box' }); b.w[0] = R() * 14; b.w[1] = R() * 12; b.w[2] = R() * 14; live.push(o);
  }
  // 车损到一定程度就掉零件。m.lost 同时告诉车的材质哪些部位已经没了
  const wreckT = new Map();
  function car(c, m, dt) {
    if (m.geo.bike || !c.dmg) return; const L = m.lost, D = c.dmg, G = m.geo, z1 = G.cz + G.hl, z0 = G.cz - G.hl, set = (i, on, f) => { if (on && !L[i]) { L[i] = 1; if (dt > 0) f(); } else if (!on) L[i] = 0; };
    const steel = m.shape === 'offroad'; // 越野车是钢管架，外面没有能撞掉的零件
    set(0, D[0] > 0.42 && !steel, () => drop('bumper', m, 0, 0.3, z1 - 0.15, 4)); set(1, D[1] > 0.42 && !steel, () => { drop('bumper', m, 0, 0.35, z0 + 0.1, 3, Math.PI); if (m.wing) drop('wing', m, 0, 1.0, z0 + 0.3, 2); });
    set(2, D[2] > 0.34 && !steel && G.mirror, () => drop('mirror', m, G.hw, 1, 0.6)); set(3, D[3] > 0.34 && !steel && G.mirror, () => drop('mirror', m, -G.hw, 1, 0.6));
    // 翻车时飞出一个车轮、引擎盖和车门；车轮用的就是这辆车自己的模型
    const big = c.down > 0 || c.mode === 'wreck', was = wreckT.get(m); if (big && !was) { const i = Math.floor(Math.random() * 4), w = G.wheels[i], o = { s: c.s, d: c.d, yaw: c.yaw, vx: 0, vy: 0, vz: 0 }; pv.set(w.p[0] * 1.3, 0.1, w.p[2]).applyMatrix4(m.root.matrix); Object.assign(o, { x: pv.x, y: pv.y, z: pv.z, vx: c.vx * 0.95 + R() * 5, vy: 3 + Math.random() * 2.5, vz: c.vz * 0.95 + R() * 5 }); const r = G.r[w.front ? 0 : 1]; launch(o, { m: 0.03, hw: 0.13, hl: r, H: r * 2, body: 'box', light: 0.006 }); wheelPts(o.rb, r); o.rb.w[0] = Math.cos(o.yaw) * 9; o.rb.w[2] = -Math.sin(o.yaw) * 9; o.r = r; m.off1 = { i, o }; wreckT.set(m, 1); if (dt > 0) { drop('hood', m, 0, 0.9, 1.3, 1.5); drop('door', m, (Math.random() < 0.5 ? 1 : -1) * G.hw, 0.4, 0, 3, Math.PI / 2); } }
    else if (!big && was) { wreckT.delete(m); m.off1 = null; }
    if (m.off1 && dt > 0) step(m.off1.o, dt); if (m.off1) { const o = m.off1.o, b = o.rb; m.off1.m = (m.off1.m || new THREE.Matrix4()).compose(pv.set(b.p[0], b.p[1], b.p[2]), qt.set(...b.q), sc.setScalar(1)); }
  }
  // 车流被撞重了也会掉保险杠和后视镜
  function event(e) { if (e.type !== 'crash' || e.power < 11 || (e.car >= 0 && e.other >= 0)) return; let o = null, best = 6; for (const q of race.traffic) { const d = Math.hypot(q.x - e.x, q.z - e.z); if (q.on && d < best) { best = d; o = q; } } if (!o || race.t < (o.shedAt || 0)) return; o.shedAt = race.t + 6; const a = Math.sin(o.yaw), c = Math.cos(o.yaw), dx = e.x - o.x, dz = e.z - o.z, f = dx * a + dz * c; for (const k of Math.abs(f) > 1.3 ? ['bumper'] : ['mirror', 'door']) { const q = PARTS[k], v = 0.75, p = { kind: k, s: o.s, d: o.d, x: e.x, y: o.y + 0.35, z: e.z, yaw: o.yaw + (f < 0 ? Math.PI : 0), vx: e.vx * v + (e.nx || 0) * -3 + R() * 4, vy: 2.5 + Math.random() * 3, vz: e.vz * v + (e.nz || 0) * -3 + R() * 4, t: 12, col: PAL[o.paint] }, b = launch(p, { ...q, body: 'box' }); b.w[0] = R() * 14; b.w[1] = R() * 12; b.w[2] = R() * 14; if (live.length > 34) live.shift(); live.push(p); } }
  const wheelPts = (b, r) => { b.com = r; b.pts = []; for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.2832; for (const x of [-0.12, 0.12]) b.pts.push([x, Math.cos(a) * r, Math.sin(a) * r, 0]); } };
  const step = (o, dt) => { const n = Math.min(4, Math.max(1, Math.round(dt * 120))); for (let i = 0; i < n; i++) fly(o, T, dt / n); };
  function draw(dt, alpha, eyes, mix) {
    for (const k in sets) { const { list, mesh } = sets[k], q = CLUTTER[k]; let dirty = false, n = 0, sig = 0; for (let i = 0; i < list.length; i++) { const o = list[i]; let p = o;
      if (o.rb) { p = mix(o, 0, alpha, sp); mt.compose(pv.set(p.x, p.y, p.z), qt.set(...p.q), sc.setScalar(1)); o.mat.copy(mt); o.moved = dirty = true; } else if (o.moved) { const a = o.at; mt.compose(pv.set(o.x, o.y, o.z), qt.setFromEuler(eu.set(a.pitch, o.yaw, a.roll, 'YXZ')), sc.setScalar(1)); o.mat.copy(mt); o.moved = false; dirty = true; }
      let near = false, seen = false; for (const e of eyes) { const a = gap(o.s, e.s, T.length), x = o.x - e.x, z = o.z - e.z; if (x * x + z * z < 96100) seen = true; if (a > -9 && a < 48) { near = true; break; } } if (seen || near) { sig = (sig * 31 + i + 1) | 0; o.slot = n++; } else o.slot = -1; if (near) shade(p, o.rb ? lie(o, p.yaw) : o.at, q.hw, q.hl, q.H); }
      if (dirty || sig !== sets[k].sig) { sets[k].sig = sig; mesh.count = n; for (const o of list) if (o.slot >= 0) { mesh.setMatrixAt(o.slot, o.mat); mesh.setColorAt(o.slot, o.tint); } mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true; } } // 只画离镜头 310 米内的
    for (const k in pool) pool[k].count = 0; for (let i = live.length - 1; i >= 0; i--) { const o = live[i]; if ((o.t -= dt) <= 0) { live.splice(i, 1); continue; } if (dt > 0) step(o, dt); const m = pool[o.kind], n = m.count; if (n >= 10) continue; m.count++; mt.compose(pv.set(o.x, o.y, o.z), qt.set(...o.rb.q), sc.setScalar(Math.min(1, o.t * 2))); m.setMatrixAt(n, mt); m.setColorAt(n, col.set(o.col)); m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; const q = PARTS[o.kind]; shade(o, lie(o, o.yaw), q.hw, q.hl, q.H); }
  }
  return { car, draw, event, drop, meshes: trash, live, dispose() { for (const m of trash) { m.geometry.dispose(); m.dispose(); } mat.dispose(); } };
}
