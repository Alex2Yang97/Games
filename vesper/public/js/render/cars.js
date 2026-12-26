// 车辆模型由 tools/ 预先烘焙（曲面、车窗、灯组、内饰、遮蔽），这里负责按距离选细节、批量绘制，并给每辆车自己的颜色、灯光和凹痕。
import * as THREE from 'three';
import { lit, depthOf } from './gfx.js';
import { lods } from './models.js';
import { CARS } from '../sim/cars.js';

export const CAR_MODELS = [...Object.keys(CARS), 'rotor', ...[0, 1, 2, 3, 4, 5].map((i) => 'wheel' + i)];
// 材质表：颜色和粗糙度；金属度和清漆。编号与 tools/cars.py 一致
const TAB = [[0, 0, 0, 0.36, 0.3, 1], [0.01, 0.013, 0.015, 0.03, 0, 1], [0.02, 0.02, 0.021, 0.6, 0, 0], [0.72, 0.72, 0.72, 0.14, 1, 0], [0.75, 0.75, 0.72, 0.1, 0, 1], [0.24, 0.008, 0.006, 0.12, 0, 1], [0.6, 0.6, 0.6, 0.12, 0, 1], [0.017, 0.017, 0.018, 0.86, 0, 0], [0.6, 0.58, 0.5, 0.45, 0, 0], [0.01, 0.05, 0.3, 0.15, 0, 1], [0.3, 0.01, 0.01, 0.15, 0, 1], [0.7, 0.5, 0.2, 0.4, 0, 0],
  [0.7, 0.7, 0.68, 0.4, 0, 0.6], [0.007, 0.007, 0.007, 0.95, 0, 0], [0.03, 0.031, 0.034, 0.75, 0, 0], [0.115, 0.062, 0.036, 0.55, 0, 0], [0.5, 0.5, 0.5, 0.04, 0, 1], [0.012, 0.012, 0.013, 0.2, 0, 1], [0.004, 0.004, 0.004, 0.9, 0, 0], [0.5, 0.51, 0.53, 0.28, 1, 0.4], [0.6, 0.24, 0.02, 0.2, 0, 1], [0.3, 0.3, 0.31, 0.35, 1, 0], [0.02, 0.05, 0.08, 0.15, 0, 1], [0.3, 0.16, 0.075, 0.5, 0, 0.7]];
const f1 = (v) => (Number.isInteger(v) ? v + '.' : String(v));
const VP = 'attribute vec4 aM, iCol, iSt, iDent, iX; varying float vK, vA, vCr; varying vec4 vC2, vSt; varying vec3 vO, vON;';
const VB = `vK = aM.x; vA = aM.y / 255.; vC2 = iCol; vSt = iSt; vO = position; vON = normal; vCr = 0.;
if ( iX.x > 0. ) { float hl = iX.x, u = position.z / hl; float n = sin( position.x * 9. + position.y * 7. ) * .5 + sin( position.y * 13. + position.z * 11. ) * .5; float f = smoothstep( .35, 1., u ) * iDent.x + smoothstep( .35, 1., - u ) * iDent.y, sd = smoothstep( .3, 1., abs( position.x ) ) * ( position.x > 0. ? iDent.z : iDent.w ) * ( 1. - u * u ); transformed.z -= sign( u ) * f * ( .3 + .13 * n ); transformed.y -= f * .1 * ( .5 + n ) * step( .5, position.y ); transformed.x *= 1. - sd * ( .17 + .08 * n ); transformed.y += f * smoothstep( .6, .95, position.y ) * ( 1. - smoothstep( .75, 1., abs( u ) ) ) * .16 * abs( n ); vCr = clamp( f + sd, 0., 1. ); }`;
const FP = `varying float vK, vA, vCr; varying vec4 vC2, vSt; varying vec3 vO, vON; float cR, cM, cC;
const vec4 TB[ 24 ] = vec4[ 24 ]( ${TAB.map((t) => `vec4( ${t.slice(0, 4).map(f1).join(', ')} )`).join(', ')} ); const vec2 TC[ 24 ] = vec2[ 24 ]( ${TAB.map((t) => `vec2( ${t.slice(4).map(f1).join(', ')} )`).join(', ')} );`;
const FC = `int k = int( vK + .5 ); vec4 tb = TB[ k ]; vec3 col = tb.rgb; cR = tb.a; cM = TC[ k ].x; cC = TC[ k ].y; float burnt = step( .95, vSt.w );
if ( k == 0 ) { col = vC2.rgb; float side = step( .5, abs( vON.x ) );
  if ( vC2.w > .5 && vC2.w < 1.5 ) { float w = step( vO.z, .84 ) * step( -1.14, vO.z ) * step( vO.y, .97 ); col = mix( col, vec3( .72 ), max( w * side, step( .9, vON.y ) * step( 1.3, vO.y ) ) ); }
  if ( vC2.w > 1.5 && vC2.w < 2.5 ) { vec2 q = floor( vec2( vO.z * 9., ( vO.y - .66 ) * 9. ) ); if ( abs( vO.y - .72 ) < .11 ) col = mix( col, mix( vec3( .02 ), vec3( .8 ), mod( q.x + q.y, 2. ) ), side ); }
  float dm = clamp( vSt.w, 0., .94 ), dt = texture2D( uNoise, vO.zy * .4 + vO.x * .2 ).r, lo = smoothstep( .5, .16, vO.y ) * .55 + ( 1. - vA ) * .35; col = mix( col, vec3( .1, .085, .07 ), smoothstep( .35, .8, dt ) * lo ); cR = mix( cR, .8, dm * dt ); col *= 1. - .5 * dm * smoothstep( .45, .7, dt );
  vec2 fl = floor( vO.zx * 900. ); cR += .05 * fract( sin( dot( fl, vec2( 12.99, 78.23 ) ) ) * 437.5 ) * smoothstep( .004, .0005, fwidth( vO.z ) ); }
else if ( k == 4 ) totalEmissiveRadiance += vec3( 1., .93, .8 ) * vSt.x * 7. * ( 1. - burnt );
else if ( k == 5 ) { float gd = .75 + .25 * step( .25, fract( vO.y * 60. ) ) ; col *= gd; totalEmissiveRadiance += vec3( 1., .03, .015 ) * gd * ( vSt.x * .9 + vSt.y * 5. ) * ( 1. - burnt ); }
else if ( k == 7 ) { col *= .7 + .6 * texture2D( uNoise, vO.zy * 3. ).r; }
else if ( k == 8 ) { vec2 q = vec2( vO.x, vO.y ) * 26.; float c = fract( sin( floor( q.x ) * 12.9 + vC2.x * 90. ) * 437. ), e = fract( q.x ); col *= .35 + .65 * step( .16, abs( fract( vO.x * 26. ) - .5 ) + .22 * step( .5, c ) * step( fract( q.y * .5 ), .4 ) ); }
else if ( k == 9 ) totalEmissiveRadiance += vec3( .05, .25, 1. ) * 14. * step( 0., sin( uTime * 17. ) ) * vSt.z;
else if ( k == 10 ) totalEmissiveRadiance += vec3( 1., .04, .03 ) * 12. * step( sin( uTime * 17. ), 0. ) * vSt.z;
else if ( k == 11 ) totalEmissiveRadiance += vec3( 1., .62, .22 ) * mix( .3, 1.6, uNight );
else if ( k == 22 ) totalEmissiveRadiance += vec3( .08, .2, .3 ) * vSt.x;
if ( burnt > .5 ) { col = vec3( .02 ) * ( .6 + texture2D( uNoise, vO.zy * .7 ).r ); cR = .95; cM = .1; cC = 0.; } cR = mix( cR, cR * .6, uWet * step( .5, cC ) ); diffuseColor.rgb = col;`;
const FN = 'if ( vCr > .02 && vK < .5 ) { vec3 fl = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) ); normal = normalize( mix( normal, fl * sign( dot( fl, normal ) ), min( vCr * 1.3, .75 ) ) ); }';
const AO = 'float ao = mix( .12, 1., vA ); reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= mix( ao, 1., .25 * step( .7, vA ) ); reflectedLight.directDiffuse *= mix( .55, 1., vA );\n#ifdef USE_CLEARCOAT\nclearcoatSpecularIndirect *= ao;\n#endif';
const INST = ['iCol', 'iSt', 'iDent', 'iX'];
export class CarView {
  constructor(gfx, models, cap = 90) {
    this.gfx = gfx; this.t = {}; this.all = []; this.colors = {};
    const parts = { vp: VP, vb: VB, fp: FP, fc: FC, fr: 'roughnessFactor = cR; metalnessFactor = cM;', fn: FN, fo: AO }, coat = (m) => { const old = m.onBeforeCompile; m.onBeforeCompile = (s) => { old(s); s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= cC;'); }; return m; };
    const mat = coat(lit({ roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.03 }, parts)), dep = depthOf({ vp: VP, vb: VB });
    // 玻璃：只有反射和一层淡淡的色，斜看更亮
    const gl = lit({ roughness: 0.03, metalness: 0, transparent: true, depthWrite: false }, { vp: VP, vb: VB, fp: FP, fc: 'float burnt = step( .95, vSt.w ); cR = .03; diffuseColor = vec4( 0., 0., 0., mix( vK > 8. ? .06 : .42, .97, burnt ) );', fo: 'float fz = pow( 1. - saturate( dot( normal, geometryViewDir ) ), 4. ); diffuseColor.a = mix( diffuseColor.a, 1., fz * .8 ); reflectedLight.indirectSpecular *= mix( .5, 1., vA );' }); gl.blendSrc = THREE.OneFactor; gl.defines = { ...gl.defines, CLEARGL: '' };
    const mk = (geo, m, n, shadow) => { const g = geo, q = new THREE.InstancedMesh(g, m, n); q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); q.customDepthMaterial = dep; q.castShadow = !!shadow; q.receiveShadow = true; q.frustumCulled = false; q.count = 0; gfx.scene.add(q); this.all.push(q); return q; };
    for (const k of CAR_MODELS) {
      const M = models[k], S = M.meta.seg, make = lods(M), small = k === 'rotor' || !!CARS[k]?.kind || (CARS[k] && !CARS[k].wb), wh = k.startsWith('wheel'), caps = wh ? [80, 160, cap * 4] : small ? [6, 12, 24] : [16, 40, cap];
      const L = S.map(([a, b, c], i) => {
        const g = make(a, i ? b + c : b), n = caps[i], q = mk(g, mat, n, true); for (const x of INST) g.setAttribute(x, new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)); q.userData.n = n;
        if (!i) { const near = S[1], far = S[2]; q.onBeforeShadow = (r, o, cm, sc) => { const s = sc.right < 40 ? near : far; g.setDrawRange(s[0], s[1]); }; q.onAfterShadow = () => g.setDrawRange(a, b); if (c) { const h = make(a + b, c); for (const x of INST) h.setAttribute(x, g.attributes[x]); const z = mk(h, gl, n, false); z.instanceMatrix = q.instanceMatrix; z.renderOrder = -1; q.userData.glass = z; } } /* 影子用低一级的网格，近看也看不出差别 */
        else if (i === 1) { const far = S[2]; q.onBeforeShadow = (r, o, cm, sc) => { if (sc.right > 40) g.setDrawRange(far[0], far[1] + far[2]); }; q.onAfterShadow = () => g.setDrawRange(a, b + c); }
        return q;
      });
      this.t[k] = { L, wheel: 'wheel' + (M.meta.wheel ?? 0) };
    }
  }
  color(hex) { return (this.colors[hex] ||= new THREE.Color(hex)); }
  begin() { for (const m of this.all) m.count = 0; }
  slot(key, lod) { const L = this.t[key].L; for (let i = lod; i < 3; i++) if (L[i].count < L[i].userData.n) return L[i]; return null; }
  // v: {type, lod, m(车身矩阵), color, head, brake, siren, dmg, dents[4], wheels:[矩阵]}
  add(v) {
    const m = this.slot(v.type, v.lod); if (!m) return; const i = m.count++ * 4, g = m.geometry.attributes, c = this.color(v.color), C = CARS[v.type]; v.m.toArray(m.instanceMatrix.array, i * 4);
    let a = g.iCol.array; a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; a[i + 3] = C.police && C.wb ? 1 : C.taxi ? 2 : 0; a = g.iSt.array; a[i] = v.head; a[i + 1] = v.brake; a[i + 2] = v.siren; a[i + 3] = v.dmg; g.iDent.array.set(v.dents, i); g.iX.array[i] = C.wb ? C.L / 2 : 0;
    for (const q of v.wheels) { const w = this.slot(this.t[v.type].wheel, v.lod); if (!w) break; const j = w.count++; q.toArray(w.instanceMatrix.array, j * 16); w.geometry.attributes.iSt.array[j * 4 + 3] = v.dmg >= 1 ? 1 : 0; }
  }
  rotor(m, lod) { const r = this.slot('rotor', lod); if (r) m.toArray(r.instanceMatrix.array, r.count++ * 16); }
  end() {
    for (const m of this.all) { if (!m.userData.n) continue; const n = m.count, gl = m.userData.glass; m.visible = n > 0; if (gl) { gl.count = n; gl.visible = n > 0; } if (!n) continue; const up = (a) => { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }; up(m.instanceMatrix); const g = m.geometry.attributes; for (const x of INST) up(g[x]); }
  }
}
