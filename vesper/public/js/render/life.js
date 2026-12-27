// 画动物和海底：每种一个实例网格，扇翅膀、跑步、摆尾都在着色器里做。
import * as THREE from 'three';
import { G, lit, depthOf } from './gfx.js';
import { propGeo } from './props.js';

const KINDS = { gull: ['bird', 26], pigeon: ['bird', 20], dog: ['beast', 8, 0.3, 0.52], cat: ['beast', 5, 0.15, 0.3], deer: ['beast', 8, 0.5, 1], dolphin: ['swimY', 6, 1.2], fish: ['swimX', 80, 0.2], ray: ['ray', 3], coral: ['', 110], fan: ['', 80], kelp: ['weed', 170], reef: ['', 60], wreck: ['', 3], chest: ['', 16], umbrella: ['', 60], rod: ['', 2], line: ['', 2], bob: ['', 2], phone: ['', 40] };
export const LIFE_MODELS = Object.keys(KINDS).map((k) => 'a_' + k);
const MOVE = { // iA: 相位、幅度、姿势
  bird: 'float w = max( abs( position.x ) - .06, 0. ), op = 1. - iA.z; if ( position.y < -.045 ) transformed.y = mix( -.045, position.y, iA.z ); float an = sin( iA.x - w * 2.4 ) * iA.y * 1.15 + iA.y * .1; transformed.x = mix( clamp( position.x, -.06, .06 ) * .9 + position.x * .03, position.x, op ); transformed.y -= w * .05 * iA.z; transformed.y += w * sin( an ) * op + w * .05 * iA.z; transformed.z = mix( transformed.z * ( 1. - .45 * step( .07, w ) ) - w * .36, transformed.z, op ); transformed.z += - w * ( .15 + .3 * abs( sin( an ) ) ) * op * .4;',
  beast: 'float hip = KB * .62, lg = clamp( ( hip - position.y ) / hip, 0., 1. ), fr = step( 0., position.z ), lf = step( 0., position.x ); if ( abs( position.z ) < KL * 1.35 ) { float q = iA.x + mix( 3.14159, 0., fr ) * ( 1. - iA.y * .5 ) + lf * 3.14159 * ( 1. - iA.y * .55 ); transformed.z += sin( q ) * iA.y * lg * hip * .75; transformed.y += max( cos( q ), 0. ) * iA.y * lg * hip * .32; } transformed.y += sin( iA.x * 2. ) * iA.y * KB * .035; float hd = smoothstep( KL * .75, KL * 1.4, position.z ); transformed.y += hd * sin( iA.x * 2. + .8 ) * iA.y * KB * .05; if ( iA.w > 0. ) { float dn = hd * iA.w; transformed.y -= dn * KB * .72; transformed.z += dn * KB * .12; } float tl = smoothstep( KL * .95, KL * 1.7, - position.z ); transformed.x += tl * sin( iA.x * 2.3 + uTime * 9. * step( iA.y, .2 ) ) * KB * .16; transformed.y = mix( transformed.y, max( transformed.y - hip * .82, position.y * .12 ), iA.z );',
  swimX: 'float tw = smoothstep( .12, -.2, position.z ); transformed.x += sin( iA.x + position.z * 16. ) * iA.y * ( .006 + tw * .035 );',
  swimY: 'float tw = smoothstep( .3, -1.2, position.z ); transformed.y += sin( iA.x * 4. + position.z * 2. ) * iA.y * tw * .3;',
  ray: 'float w = abs( position.x ); transformed.y += sin( iA.x - w * 3. ) * w * w * .5; transformed.x += smoothstep( -.4, -1.5, position.z ) * sin( iA.x * .7 ) * .12;',
  weed: 'float h = position.y; transformed.x += sin( uTime * .9 + h * .9 + iA.x ) * h * .13; transformed.z += cos( uTime * .7 + h * 1.1 + iA.x * 1.7 ) * h * .1;', '': '' };
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(), CORAL = [[0.85, 0.3, 0.28], [0.95, 0.6, 0.25], [0.7, 0.35, 0.75], [0.9, 0.85, 0.6], [0.35, 0.6, 0.65], [0.9, 0.45, 0.6]];
const hash = (x, z, k) => { const s = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };
export class LifeView {
  constructor(gfx, models, life, ground) {
    this.life = life; this.g = ground; this.t = {}; this.at = { x: 1e9, z: 0 };
    for (const [k, [mode, cap, kl = 1, kb = 1]] of Object.entries(KINDS)) {
      const vp = 'attribute vec3 aCol; attribute vec4 aM, iA; attribute vec3 iC; varying vec3 vC; varying vec4 vM; uniform float KL, KB, uTime;', mv = MOVE[mode], u = { KL: { value: kl }, KB: { value: kb }, uTime: G.uTime }, sea = /coral|fan|kelp|reef|wreck/.test(k);
      const mat = lit({ roughness: 1, metalness: 1 }, { u, vp, vb: 'vC = aCol * ( aM.w > 20. ? iC : vec3( 1. ) ); vM = aM;' + mv, fp: 'varying vec3 vC; varying vec4 vM;', fc: 'diffuseColor.rgb = vC * ( .8 + .4 * texture2D( uNoise, vWPos.xz * .8 + vWPos.y * .6 ).r ); totalEmissiveRadiance += vC * vM.z;', fr: 'metalnessFactor = vM.x; roughnessFactor = vM.y;' });
      const dep = depthOf({ u, vp: 'attribute vec4 iA; uniform float KL, KB, uTime;', vb: mv });
      const L = propGeo(models['a_' + k]).map((g) => { const m = new THREE.InstancedMesh(g, mat, cap); g.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('iC', new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage)); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.customDepthMaterial = dep; m.castShadow = !sea; m.receiveShadow = true; m.frustumCulled = false; m.count = 0; gfx.scene.add(m); return m; });
      this.t[k] = { L, cap, sea };
    }
  }
  put(k, lod, q) { const m = this.t[k].L[lod], i = m.count; if (i >= this.t[k].cap) return; m.count++; Q.setFromEuler(E.set(q.pitch || 0, q.yaw || 0, q.roll || 0, 'YXZ')); const s = q.s ?? 1; if (q.m) M.copy(q.m); else M.compose(V.set(q.x, q.y + (k === 'gull' || k === 'pigeon' ? 0.128 * s * (q.st || 0) : 0), q.z), Q, S.set(s, s * (q.sy || 1), s * (q.sz || 1))); M.toArray(m.instanceMatrix.array, i * 16); const g = m.geometry.attributes; g.iA.array.set([q.ph || 0, q.am || 0, q.st || 0, q.graze || 0], i * 4); if (q.col) g.iC.array.set(q.col, i * 3); else g.iC.array.fill(1, i * 3, i * 3 + 3); }
  flush(k) { for (const m of this.t[k].L) { m.visible = m.count > 0; if (!m.count) continue; for (const a of [m.instanceMatrix, m.geometry.attributes.iA, m.geometry.attributes.iC]) { a.clearUpdateRanges(); a.addUpdateRange(0, m.count * a.itemSize); a.needsUpdate = true; } } }
  bed(c) { // 海底的珊瑚、海带和礁石：按格子撒，走远了才重撒
    for (const k in this.t) if (this.t[k].sea) for (const m of this.t[k].L) m.count = 0; const N = 5, R = 60, x0 = Math.floor((c.x - R) / N), x1 = Math.floor((c.x + R) / N), z0 = Math.floor((c.z - R) / N), z1 = Math.floor((c.z + R) / N);
    if (c.y < 45 && this.g.terrain(c.x, c.z) < 6) for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const a = hash(i, j, 1), x = (i + hash(i, j, 2)) * N, z = (j + hash(i, j, 3)) * N, d = Math.hypot(x - c.x, z - c.z); if (d > R) continue; const patch = Math.sin(x * 0.043) + Math.cos(z * 0.037 + x * 0.011); if (a > 0.36 + patch * 0.22) continue; const h = this.g.terrain(x, z); if (h > -1.6) continue; const b = hash(i, j, 4), k = b < 0.13 ? 'reef' : h > -14 && b < 0.42 ? 'coral' : h > -12 && b < 0.58 ? 'fan' : h < -3.6 && h > -26 ? 'kelp' : b < 0.8 ? 'reef' : null; if (!k) continue; const s = k === 'reef' ? 0.35 + a * 2.6 : k === 'kelp' ? Math.min(1.5, -h / 5) : 0.8 + a * 2.2; if (k === 'coral' || k === 'fan') { if (h + s * 1.1 > -0.4) continue; } this.put(k, d < 14 ? 0 : d < 32 ? 1 : 2, { x, y: h - 0.06, z, yaw: b * 40, s, ph: b * 30, col: CORAL[Math.floor(hash(i, j, 5) * CORAL.length)] }); }
    for (const w of this.life.wrecks) { const d = Math.hypot(w.x - c.x, w.z - c.z); if (d < 130) this.put('wreck', d < 45 ? 0 : d < 85 ? 1 : 2, { x: w.x, y: w.y, z: w.z, yaw: w.r }); } for (const k in this.t) if (this.t[k].sea) this.flush(k);
  }
  hold(k, lod, q) { (this.held ||= []).push(k, lod, q); }
  draw(cam, vis) {
    const c = cam.position; if (Math.hypot(c.x - this.at.x, c.z - this.at.z) > 4 || Math.abs(c.y - this.at.y) > 20) { this.at = { x: c.x, y: c.y, z: c.z }; this.bed(c); } for (const k in this.t) if (!this.t[k].sea) for (const m of this.t[k].L) m.count = 0; const zoom = Math.tan(cam.fov * 0.00873) / 0.6;
    for (const q of this.life.L) { const d = Math.hypot(q.x - c.x, q.y - c.y, q.z - c.z) * zoom, sz = q.k === 'deer' || q.k === 'dolphin' ? 2.2 : q.k === 'fish' ? 0.5 : 1; if (d > 190 * sz || !vis(q.x, q.y + 0.3, q.z, 2)) continue; this.put(q.k, d < 7 * sz ? 0 : d < 24 * sz ? 1 : 2, q); }
    for (const h of this.life.chests) { if (this.life.got.has(h.i)) continue; const d = Math.hypot(h.x - c.x, h.y - c.y, h.z - c.z); if (d < 70) this.put('chest', d < 9 ? 0 : d < 25 ? 1 : 2, { x: h.x, y: h.y + 0.02, z: h.z, yaw: h.r }); } { const H = this.held; if (H) { for (let i = 0; i < H.length; i += 3) this.put(H[i], H[i + 1], H[i + 2]); H.length = 0; } } for (const k in this.t) if (!this.t[k].sea) this.flush(k);
  }
}
