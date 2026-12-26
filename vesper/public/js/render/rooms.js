// 室内：橱窗玻璃、会自己打开的门，以及把附近房间的灯光告诉所有材质。墙和地板在 build.js，家具在 props.js。
import * as THREE from 'three';
import { lit, G } from './gfx.js';
import { Shape } from './shape.js';
import { propMat } from './props.js';
import { FURN, STYLES, inside } from '../sim/rooms.js';

export const ROOM_MODELS = FURN.map((k) => 'i_' + k);
const M = new THREE.Matrix4(), T = new THREE.Matrix4(), R = new THREE.Matrix4(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
export class Rooms {
  constructor(gfx, w) {
    this.w = w; this.g = gfx; this.near = []; this.at = null; let n = 0; for (const q of w.rooms) { q.p0 = n; n += q.panes.length; } const unit = () => new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0);
    // 玻璃几乎全透明，只留反射；斜着看更亮
    const glass = lit({ roughness: 0.04, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide }, { fc: 'diffuseColor = vec4( 0., 0., 0., .07 ); { vec2 q = vWPos.xz * .5 + vWPos.y * .3; diffuseColor.a += .06 * texture2D( uNoise, q * .2 ).r; }', fo: 'float fz = pow( 1. - saturate( abs( dot( normal, geometryViewDir ) ) ), 4. ); diffuseColor.a = mix( diffuseColor.a, .85, fz * .7 ); reflectedLight.indirectSpecular *= gl_FrontFacing ? 1. : .15;' }); glass.blendSrc = THREE.OneFactor; glass.defines = { ...glass.defines, CLEARGL: '' };
    const mk = (geo, mat, c) => { const m = new THREE.InstancedMesh(geo, mat, c); m.frustumCulled = false; m.renderOrder = -1; m.count = c; gfx.scene.add(m); return m; };
    this.panes = mk(unit(), glass, n); for (const q of w.rooms) q.panes.forEach((p, i) => this.setPane(q, i, p));
    { const s = new Shape(); s.set([0.035, 0.033, 0.033], 0.3, 0.5).xf(0.5, 0.5, 0).box(1, 1, 1); const g = s.done(); g.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(n * 4 * 4).fill(1), 4)); this.bars = mk(g, propMat(), n * 4); this.bars.renderOrder = 0; this.bars.castShadow = this.bars.receiveShadow = true; for (const r of w.rooms) r.panes.forEach((p, i) => this.setPane(r, i, p)); }
    const leaf = (solid) => { const s = new Shape(), W = 0.78, H = 2.32; s.set(solid ? [0.03, 0.02, 0.035] : [0.035, 0.035, 0.037], 0.4, 0.4); if (solid) s.xf(W / 2, H / 2, 0).box(W, H, 0.06); else { s.xf(0.035, H / 2, 0).box(0.07, H, 0.05).xf(W - 0.035, H / 2, 0).box(0.07, H, 0.05).xf(W / 2, 0.09, 0).box(W, 0.18, 0.05).xf(W / 2, H - 0.05, 0).box(W, 0.1, 0.05); } s.set([0.6, 0.6, 0.6], 0.9, 0.25); for (const z of [-0.07, 0.07]) { s.xf(W - 0.13, 1.1, z).box(0.025, 0.6, 0.025); for (const y of [0.85, 1.35]) s.xf(W - 0.13, y, z / 2).box(0.02, 0.02, 0.07); } const g = s.done(); g.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(16 * 4).fill(1), 4)); return g; };
    const pm = propMat(); this.leaf = mk(leaf(false), pm, 16); this.slab = mk(leaf(true), pm, 16); this.leafG = mk(unit(), glass, 16); for (const m of [this.leaf, this.slab]) { m.renderOrder = 0; m.castShadow = m.receiveShadow = true; }
  }
  setPane(q, i, p) { const b = this.w.buildings[q.bid], h = p.y1 || q.hole[2], y0 = p.side ? q.y - b.y + 0.12 : 0.45, sx = p.x1 - p.x0; if (p.gone) M.copy(ZERO); else { M.makeRotationY(q.rot).setPosition(b.x, b.y, b.z); M.multiply(T.makeTranslation(p.x0, y0, q.zb - 0.135)).multiply(R.makeScale(sx, h - y0, 1)); } this.panes.setMatrixAt(q.p0 + i, M); this.panes.instanceMatrix.needsUpdate = true; if (!this.bars) return; const F = (j, x, y, w, hh, d, z) => { if (p.gone || p.side) M.copy(ZERO); else { M.makeRotationY(q.rot).setPosition(b.x, b.y, b.z); M.multiply(T.makeTranslation(x, y, q.zb + z)).multiply(R.makeScale(w, hh, d)); } this.bars.setMatrixAt((q.p0 + i) * 4 + j, M); }; F(0, p.x0 + sx / 3 - 0.025, 0.45, 0.05, h - 0.45, 0.07, -0.135); F(1, p.x0 + sx * 2 / 3 - 0.025, 0.45, 0.05, h - 0.45, 0.07, -0.135); F(2, p.x0, 2.32, sx, 0.05, 0.07, -0.135); F(3, p.x0, 0, sx, 0.45, 0.18, -0.125); this.bars.instanceMatrix.needsUpdate = true; }
  update(dt, cam, people) {
    const L = this.near; if ((this.t = (this.t || 0) - dt) <= 0) { this.t = 0.4; L.length = 0; for (const q of this.w.rooms) { const d = Math.hypot(q.x - cam.x, q.z - cam.z); if (d < 86) L.push([d, q]); } L.sort((a, b) => a[0] - b[0]); }
    const n = Math.min(4, L.length); G.uRmN.value = n; this.at = null; for (let i = 0; i < n; i++) { const q = L[i][1], l = STYLES[q.t].light; let k = 1; if (q.t === 'club') { const t = G.uTime.value * 2.1; G.uRmC.value[i].set(0.5 + 0.4 * Math.sin(t), 0.16 + 0.12 * Math.sin(t * 0.7 + 1), 0.7 + 0.4 * Math.sin(t * 1.3 + 2), 1); } else G.uRmC.value[i].set(l[0] * k, l[1] * k, l[2] * k, 1); G.uRmA.value[i].set(q.x, q.z, q.c, q.s); G.uRmB.value[i].set(q.hw + 0.02, q.hd + 0.16, q.y, q.y1); if (cam.y > q.y - 0.2 && cam.y < q.y1 + 0.2 && inside(q, cam.x, cam.z, 0.1)) this.at = q; }
    // 门：有人靠近就推开，朝离开人的方向
    let a = 0, b = 0; for (let i = 0; i < Math.min(8, L.length); i++) { const q = L[i][1], bl = this.w.buildings[q.bid]; let want = 0; if (L[i][0] < 60) for (const p of people) { if (p.car) continue; const dx = p.x - q.door.x, dz = p.z - q.door.z; if (dx * dx + dz * dz < 3.2 && Math.abs(p.y - q.y) < 1.5) { want = 1; if (!(q.open > 0.05)) q.way = dx * q.s + dz * q.c > 0 ? -1 : 1; } } q.open = (q.open || 0) + (want - (q.open || 0)) * Math.min(1, dt * (want ? 7 : 2.6)); const solid = q.t === 'club', m = solid ? this.slab : this.leaf;
      for (const s of [-1, 1]) { M.makeRotationY(q.rot).setPosition(bl.x, bl.y, bl.z); M.multiply(T.makeTranslation(q.dx + s * 0.785, q.y - bl.y + 0.01, q.zb - 0.135)).multiply(R.makeRotationY((s > 0 ? Math.PI : 0) + s * q.open * 1.4 * (q.way || 1))); if (solid) this.slab.setMatrixAt(b++, M); else { this.leaf.setMatrixAt(a, M); this.leafG.setMatrixAt(a++, M.multiply(T.makeTranslation(0.07, 0.18, 0)).multiply(R.makeScale(0.64, 2.04, 1))); } } }
    this.leaf.count = this.leafG.count = a; this.slab.count = b; for (const m of [this.leaf, this.leafG, this.slab]) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; }
  }
}
