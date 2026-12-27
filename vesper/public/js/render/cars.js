// 车辆模型由 tools/ 预先烘焙（曲面、车窗、灯组、内饰、遮蔽），这里负责按距离选细节、批量绘制，并给每辆车自己的颜色、灯光和凹痕。
import * as THREE from 'three';
import { lit, depthOf } from './gfx.js';
import { lods } from './models.js';
import { CARS } from '../sim/cars.js';

export const CAR_MODELS = [...Object.keys(CARS), 'rotor', 'screw', 'chute', ...[2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => 'wheel' + i)];
// 材质表：颜色和粗糙度；金属度和清漆。编号与 tools/cars.py 一致
const TAB = [[0, 0, 0, 0.34, 0.5, 1], [0.01, 0.013, 0.015, 0.03, 0, 1], [0.02, 0.02, 0.021, 0.6, 0, 0], [0.72, 0.72, 0.72, 0.14, 1, 0], [0.75, 0.75, 0.72, 0.1, 0, 1], [0.11, 0.004, 0.004, 0.1, 0, 1], [0.6, 0.6, 0.6, 0.12, 0, 1], [0.017, 0.017, 0.018, 0.86, 0, 0], [0.6, 0.58, 0.5, 0.45, 0, 0], [0.01, 0.05, 0.3, 0.15, 0, 1], [0.3, 0.01, 0.01, 0.15, 0, 1], [0.7, 0.5, 0.2, 0.4, 0, 0],
  [0.7, 0.7, 0.68, 0.4, 0, 0.6], [0.007, 0.007, 0.007, 0.95, 0, 0], [0.03, 0.031, 0.034, 0.75, 0, 0], [0.115, 0.062, 0.036, 0.55, 0, 0], [0.5, 0.5, 0.5, 0.04, 0, 1], [0.012, 0.012, 0.013, 0.2, 0, 1], [0.004, 0.004, 0.004, 0.9, 0, 0], [0.5, 0.51, 0.53, 0.28, 1, 0.4], [0.6, 0.24, 0.02, 0.2, 0, 1], [0.3, 0.3, 0.31, 0.35, 1, 0], [0.02, 0.05, 0.08, 0.15, 0, 1], [0.3, 0.16, 0.075, 0.5, 0, 0.7]];
const f1 = (v) => (Number.isInteger(v) ? v + '.' : String(v));
const VP = 'attribute vec4 aM, iCol, iSt, iDent, iX; uniform highp sampler2D tD; varying float vK, vA, vCr; flat varying float vGl; varying vec4 vC2, vSt; varying vec3 vO, vON; varying vec2 vPl;';
const VB = `vK = aM.x; vA = aM.y / 255.; vC2 = iCol; vPl = iX.x > 0. || aM.x > 7.5 ? aM.zw / 255. : vec2( -9. ); vSt = iSt; vO = position; vON = normal; vCr = 0.; vGl = iX.z;
if ( iX.y >= 0. ) { int ro = int( iX.y + .5 ); float hw = iX.w, hl2 = iX.x, amt = 0.; vec3 mv = vec3( 0. ); float cn = sin( position.x * 21. + position.y * 17. ) * .5 + sin( position.y * 27. + position.z * 23. ) * .5; /* 逐处撞痕：离撞击点越近凹得越深 */
  for ( int i = 0; i < 8; i ++ ) { vec4 d = texelFetch( tD, ivec2( i, ro ), 0 ); float a = abs( d.w ); if ( a < .004 ) continue; vec3 q = position - d.xyz; if ( d.w < 0. ) q.y *= .3; float R = d.w < 0. ? .3 + a * .9 : .42 + a * 1.35, f = 1. - dot( q, q ) / ( R * R ); if ( f <= 0. ) continue; f *= f; vec2 n = vec2( d.x / hw, d.z / hl2 ); n *= n * abs( n ); vec3 dir = - normalize( vec3( n.x, 0., n.y ) + vec3( 1e-4 ) ); mv += ( dir * ( 1. + .28 * cn ) + vec3( 0., cn * .22, 0. ) ) * f * a; amt += f * a; }
  transformed += mv * min( 1., .62 / max( length( mv ), .001 ) ); vCr = clamp( amt * 3.2, 0., 1. ); }
if ( iX.x > 0. ) { float hl = iX.x, u = position.z / hl; float n = sin( position.x * 9. + position.y * 7. ) * .5 + sin( position.y * 13. + position.z * 11. ) * .5; float f = ( smoothstep( .35, 1., u ) * iDent.x + smoothstep( .35, 1., - u ) * iDent.y ) * .55, sd = .6 * smoothstep( .3, 1., abs( position.x ) ) * ( position.x > 0. ? iDent.z : iDent.w ) * ( 1. - u * u ); transformed.z -= sign( u ) * f * ( .3 + .13 * n ); transformed.y -= f * .1 * ( .5 + n ) * step( .5, position.y ); transformed.x *= 1. - sd * ( .17 + .08 * n ); transformed.y += f * smoothstep( .6, .95, position.y ) * ( 1. - smoothstep( .75, 1., abs( u ) ) ) * .16 * abs( n ); vCr = clamp( vCr + f + sd, 0., 1. ); }`;
const FP = `varying float vK, vA, vCr; flat varying float vGl; varying vec4 vC2, vSt; varying vec3 vO, vON; varying vec2 vPl; float cR, cM, cC; uniform sampler2D tG;
const vec4 TB[ 24 ] = vec4[ 24 ]( ${TAB.map((t) => `vec4( ${t.slice(0, 4).map(f1).join(', ')} )`).join(', ')} ); const vec2 TC[ 24 ] = vec2[ 24 ]( ${TAB.map((t) => `vec2( ${t.slice(4).map(f1).join(', ')} )`).join(', ')} );`;
const FC = `int k = int( vK + .5 ); vec4 tb = TB[ k ]; vec3 col = tb.rgb; cR = tb.a; cM = TC[ k ].x; cC = TC[ k ].y; float burnt = step( .95, vSt.w );
if ( k == 0 ) { col = vC2.rgb * mix( .92, .62, pow( 1. - abs( dot( normalize( vNormal ), normalize( vViewPosition ) ) ), 1.6 ) ); float side = step( .5, abs( vON.x ) );
  if ( vC2.w > .5 && vC2.w < 1.5 ) { float w = step( vO.z, .84 ) * step( -1.14, vO.z ) * step( vO.y, .97 ); col = mix( col, vec3( .72 ), max( w * side, step( .9, vON.y ) * step( 1.3, vO.y ) ) ); }
  if ( vC2.w > 1.5 && vC2.w < 2.5 ) { vec2 q = floor( vec2( vO.z * 9., ( vO.y - .66 ) * 9. ) ); if ( abs( vO.y - .72 ) < .11 ) col = mix( col, mix( vec3( .02 ), vec3( .8 ), mod( q.x + q.y, 2. ) ), side ); }
  float dm = clamp( vSt.w, 0., .94 ), dt = texture2D( uNoise, vO.zy * .4 + vO.x * .2 ).r, lo = smoothstep( .5, .16, vO.y ) * .55 + ( 1. - vA ) * .35; col = mix( col, vec3( .1, .085, .07 ), smoothstep( .35, .8, dt ) * lo ); cR = mix( cR, .8, dm * dt ); col *= 1. - .5 * dm * smoothstep( .45, .7, dt );
  { vec2 sq = vec2( vO.z + vO.x * .8, vO.y ); float s1 = texture2D( uNoise, sq * vec2( .35, 4.7 ) ).r * .6 + texture2D( uNoise, sq * vec2( .9, 11. ) + .3 ).g * .4, sc = smoothstep( .25, .75, vCr ) * smoothstep( .56, .66, s1 ); col = mix( col, vec3( .2, .195, .19 ), sc * .7 ); col *= 1. - .3 * vCr * smoothstep( .3, .7, texture2D( uNoise, sq * .7 ).b ); cR = mix( cR, .6, sc ); cC *= 1. - sc; }
  { vec3 fp = vO * 420.; float fw = smoothstep( .9, .25, fwidth( fp.x ) + fwidth( fp.y ) + fwidth( fp.z ) ); vec3 fc = floor( fp ); float fh = fract( sin( dot( fc, vec3( 12.99, 78.23, 37.7 ) ) ) * 437.5 ); col *= 1. + ( fh - .5 ) * .5 * fw; cR += ( fh - .5 ) * .22 * fw; }
  }
else if ( k == 4 ) totalEmissiveRadiance += vec3( 1., .93, .8 ) * vSt.x * 7. * ( 1. - burnt ) * step( vCr, .42 );
else if ( k == 5 ) { vec2 lq = vec2( vO.x + vO.z * .7, vO.y ) * 42.; float led = smoothstep( .36, .2, length( fract( lq ) - .5 ) ), gd = .55 + .35 * step( .3, fract( vO.y * 34. ) ) + 1.1 * led; col *= gd; totalEmissiveRadiance += vec3( 1., .03, .015 ) * gd * ( vSt.x * .9 + vSt.y * 5. ) * ( 1. - burnt ) * step( vCr, .42 ); }
else if ( k == 7 ) { col *= .7 + .6 * texture2D( uNoise, vO.zy * 3. ).r; }
else if ( k == 8 ) { vec2 q = vPl; col = vec3( .62, .63, .60 ); float hs = fract( vC2.w ) * 2.5; if ( q.y > .78 ) col = vec3( .03, .13, .22 ); vec2 t = ( q - vec2( .07, .10 ) ) / vec2( .86, .64 ); if ( t.x > 0. && t.x < 1. && t.y > 0. && t.y < 1. ) { float c = floor( t.x * 7. ), g = fract( sin( c * 12.9 + hs * 311.7 ) * 4375.5 ), id = c > .5 && c < 3.5 ? 10. + floor( g * 25.99 ) : floor( g * 9.99 ); float ink = textureGrad( tG, vec2( ( id + fract( t.x * 7. ) ) / 36., t.y ), dFdx( t ) * vec2( 7. / 36., 1. ), dFdy( t ) * vec2( 7. / 36., 1. ) ).r; col = mix( col, vec3( .02, .03, .09 ), ink ); cR = .5; } vec2 ed = min( q, 1. - q ) * vec2( 2.2, 1. ); if ( min( ed.x, ed.y ) < .035 ) col = vec3( .04 ); }
else if ( k == 9 ) totalEmissiveRadiance += vec3( .05, .25, 1. ) * 14. * step( 0., sin( uTime * 17. ) ) * vSt.z;
else if ( k == 10 ) totalEmissiveRadiance += vec3( 1., .04, .03 ) * 12. * step( sin( uTime * 17. ), 0. ) * vSt.z;
else if ( k == 11 ) totalEmissiveRadiance += vec3( 1., .62, .22 ) * mix( .3, 1.6, uNight );
else if ( k == 22 ) totalEmissiveRadiance += vec3( .08, .2, .3 ) * vSt.x;
if ( burnt > .5 ) { col = vec3( .02 ) * ( .6 + texture2D( uNoise, vO.zy * .7 ).r ); cR = .95; cM = .1; cC = 0.; } cR = mix( cR, cR * .6, uWet * step( .5, cC ) ); diffuseColor.rgb = col;`;
const FN = 'if ( vCr > .02 && vK < .5 ) { vec3 fl = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) ); normal = normalize( mix( normal, fl * sign( dot( fl, normal ) ), min( vCr * 1.3, .75 ) ) ); }';
const AO = 'float ao = mix( .12, 1., vA ); reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= mix( ao, 1., .25 * step( .7, vA ) ); reflectedLight.directDiffuse *= mix( .55, 1., vA );\n#ifdef USE_CLEARCOAT\nclearcoatSpecularIndirect *= ao * 1.45;\n#endif';
const CRACK = `vec2 crk( vec2 p ) { vec2 g = floor( p ), f = p - g; float a = 9., b = 9.; for ( int j = -1; j < 2; j ++ ) for ( int i = -1; i < 2; i ++ ) { vec2 o = vec2( i, j ), h = fract( sin( vec2( dot( g + o, vec2( 127.1, 311.7 ) ), dot( g + o, vec2( 269.5, 183.3 ) ) ) ) * 43758.5 ); float d = length( o + h - f ); if ( d < a ) { b = a; a = d; } else if ( d < b ) b = d; } return vec2( b - a, fract( sin( dot( g, vec2( 41., 289. ) ) ) * 4375.5 ) ); }`;
function glyphs() { // 车牌上的 36 个字
  const c = document.createElement('canvas'); c.width = 36 * 40; c.height = 80; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, c.width, 80); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '700 78px "DIN Condensed","Arial Narrow",Impact,sans-serif'; [...'0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'].forEach((g, i) => x.fillText(g, i * 40 + 20, 45, 34));
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace; return t;
}
function plateUV({ arr: { pos, mat } }) { // 车牌按前后两块各自铺满，存在 aM 的后两个字节
  for (const s of [1, -1]) { const I = [], b = [1e9, -1e9, 1e9, -1e9]; for (let i = 0; i < pos.a.length; i += 4) if (mat.a[i] === 8 && pos.a[i + 2] * s > 0) { I.push(i); b[0] = Math.min(b[0], pos.a[i]); b[1] = Math.max(b[1], pos.a[i]); b[2] = Math.min(b[2], pos.a[i + 1]); b[3] = Math.max(b[3], pos.a[i + 1]); }
    for (const i of I) { const u = (pos.a[i] - b[0]) / (b[1] - b[0] || 1); mat.a[i + 2] = (s > 0 ? u : 1 - u) * 255; mat.a[i + 3] = (pos.a[i + 1] - b[2]) / (b[3] - b[2] || 1) * 255; } }
}
const shine = (m) => { m.defines = { ...m.defines, PROBE: '', CARPB: '' }; return m; }; // 倒影里有真实街景
const INST = ['iCol', 'iSt', 'iDent', 'iX'];
export class CarView {
  constructor(gfx, models, cap = 90) {
    this.gfx = gfx; this.t = {}; this.all = []; this.colors = {};
    const parts = { vp: VP, vb: VB, fp: FP, fc: FC, fr: 'roughnessFactor = cR; metalnessFactor = cM;', fn: FN, fo: AO }, coat = (m) => { const old = m.onBeforeCompile; m.onBeforeCompile = (s) => { old(s); s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= cC;'); }; return m; };
    this.rows = cap; this.dd = new Float32Array(8 * cap * 4); this.dt = new THREE.DataTexture(this.dd, 8, cap, THREE.RGBAFormat, THREE.FloatType); this.dt.needsUpdate = true; const u = { tD: { value: this.dt }, tG: { value: glyphs() } }; parts.u = u;
    const mat = coat(shine(lit({ roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.03 }, parts))), dep = depthOf({ u, vp: VP, vb: VB });
    // 玻璃：只有反射和一层淡淡的色，斜看更亮
    const gl = lit({ roughness: 0.03, metalness: 0, transparent: true, depthWrite: false }, { u, vp: VP, vb: VB, fp: FP + CRACK, fc: 'float burnt = step( .95, vSt.w ); cR = .03; diffuseColor = vec4( 0., 0., 0., mix( vK > 8. ? .06 : vON.z > .35 ? .46 : .74, .97, burnt ) ); if ( vGl > .05 ) { vec2 cp = ( abs( vON.x ) > .6 ? vO.zy : vO.xy ) * vec2( 1., 1.3 ); float sh = texture2D( uNoise, cp * .55 + vC2.xy ).r; if ( vGl > .55 && sh < vGl * .82 ) discard; vec2 c1 = crk( cp * 9. ), c2 = crk( cp * 23. ); float ck = max( smoothstep( .06, .0, c1.x ), smoothstep( .09, .0, c2.x ) * .6 ) * smoothstep( .75 - vGl, .95 - vGl, 1. - sh + .1 ); diffuseColor = mix( diffuseColor, vec4( vec3( .5 ), .8 ), ck * .8 ); cR = mix( .03, .5, ck ); }', fo: 'float fz = pow( 1. - saturate( dot( normal, geometryViewDir ) ), 4. ); diffuseColor.a = mix( diffuseColor.a, 1., fz * .8 ); reflectedLight.indirectSpecular *= mix( .5, 1., vA );' }); gl.blendSrc = THREE.OneFactor; gl.defines = { ...gl.defines, CLEARGL: '', PROBE: '' };
    const mk = (geo, m, n, shadow) => { const g = geo, q = new THREE.InstancedMesh(g, m, n); q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); q.customDepthMaterial = dep; q.castShadow = !!shadow; q.receiveShadow = true; q.frustumCulled = false; q.count = 0; gfx.scene.add(q); this.all.push(q); return q; };
    for (const k of CAR_MODELS) {
      plateUV(models[k]); const M = models[k], S = M.meta.seg, make = lods(M), small = k === 'rotor' || k === 'screw' || k === 'chute' || !!CARS[k]?.kind || (CARS[k] && !CARS[k].wb), wh = k.startsWith('wheel'), caps = wh ? [80, 160, cap * 4] : small ? [6, 12, 24] : [16, 40, cap];
      const L = S.map(([a, b, c], i) => {
        const g = make(a, i ? b + c : b), n = caps[i], q = mk(g, mat, n, true); for (const x of INST) g.setAttribute(x, new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)); q.userData.n = n;
        if (!i) { const near = S[1], far = S[2]; q.onBeforeShadow = (r, o, cm, sc) => { const s = sc.right < 40 ? near : far; g.setDrawRange(s[0], s[1]); }; q.onAfterShadow = () => g.setDrawRange(a, b); if (c) { const h = make(a + b, c); for (const x of INST) h.setAttribute(x, g.attributes[x]); const z = mk(h, gl, n, false); z.instanceMatrix = q.instanceMatrix; z.renderOrder = -1; q.userData.glass = z; } } /* 影子用低一级的网格，近看也看不出差别 */
        else if (i === 1) { const far = S[2]; q.onBeforeShadow = (r, o, cm, sc) => { if (sc.right > 40) g.setDrawRange(far[0], far[1] + far[2]); }; q.onAfterShadow = () => g.setDrawRange(a, b + c); }
        return q;
      });
      let pb = null; if (CARS[k] && !wh) { const [a, b, c] = S[2], g = make(a, b + c), n = 24; for (const x of INST) g.setAttribute(x, new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)); pb = mk(g, mat, n, false); pb.userData.n = n; pb.layers.set(2); } // 只在街景倒影里出现的一份，粗模就够
      this.t[k] = { L, pb, wheel: 'wheel' + (M.meta.wheel ?? 2) };
    }
  }
  color(hex) { return (this.colors[hex] ||= new THREE.Color(hex)); }
  begin() { for (const m of this.all) m.count = 0; this.nd = 0; }
  slot(key, lod) { const L = this.t[key].L; for (let i = lod; i < 3; i++) if (L[i].count < L[i].userData.n) return L[i]; return null; }
  // v: {type, lod, m(车身矩阵), color, head, brake, siren, dmg, dents[4], wheels:[矩阵]}
  add(v) {
    if (v.echo) { const q = this.t[v.type].pb; if (q && q.count < q.userData.n) this.put(q, v); } const m = this.slot(v.type, v.lod); if (!m) return; this.put(m, v);
    for (let n = 0; n < v.wheels.length; n++) { const q = v.wheels[n]; if (v.ty && v.ty[n] === 2) continue; const w = this.slot(this.t[v.type].wheel, v.lod); if (!w) break; const j = w.count++; q.toArray(w.instanceMatrix.array, j * 16); w.geometry.attributes.iSt.array[j * 4 + 3] = v.dmg >= 1 ? 1 : 0; const X = w.geometry.attributes.iX.array; X[j * 4] = 0; X[j * 4 + 1] = -1; X[j * 4 + 2] = 0; }
  }
  put(m, v) {
    const i = m.count++ * 4, g = m.geometry.attributes, c = this.color(v.color), C = CARS[v.type]; v.m.toArray(m.instanceMatrix.array, i * 4);
    let a = g.iCol.array; a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; a[i + 3] = (C.police && C.wb ? 1 : C.taxi ? 2 : 0) + (v.plate ??= Math.random() * 0.4); a = g.iSt.array; a[i] = v.head; a[i + 1] = v.brake; a[i + 2] = v.siren; a[i + 3] = v.dmg; g.iDent.array.set(v.dents, i); { const X = g.iX.array; X[i] = C.wb ? C.L / 2 : 0; X[i + 1] = -1; X[i + 2] = v.glass || 0; X[i + 3] = C.W / 2; if (v.dm && v.hurt && this.nd < this.rows) { X[i + 1] = this.nd; this.dd.set(v.dm, this.nd++ * 32); } }
  }
  rotor(m, lod) { const r = this.slot('rotor', lod); if (r) m.toArray(r.instanceMatrix.array, r.count++ * 16); }
  part(k, m, lod, col) { const r = this.slot(k, lod); if (!r) return; const j = r.count++, g = r.geometry.attributes, c = this.color(col || '#ffffff'); m.toArray(r.instanceMatrix.array, j * 16); g.iCol.array.set([c.r, c.g, c.b, 0], j * 4); g.iSt.array.set([0, 0, 0, 0], j * 4); g.iDent.array.fill(0, j * 4, j * 4 + 4); g.iX.array.set([0, -1, 0, 0], j * 4); }
  loose(type, m) { const w = this.slot(this.t[type].wheel, 0); if (!w) return; const j = w.count++; m.toArray(w.instanceMatrix.array, j * 16); w.geometry.attributes.iSt.array[j * 4 + 3] = 0; w.geometry.attributes.iX.array.set([0, -1, 0, 0], j * 4); } // 掉下来的轮子
  end() {
    if (this.nd) this.dt.needsUpdate = true;
    for (const m of this.all) { if (!m.userData.n) continue; const n = m.count, gl = m.userData.glass; m.visible = n > 0; if (gl) { gl.count = n; gl.visible = n > 0; } if (!n) continue; const up = (a) => { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }; up(m.instanceMatrix); const g = m.geometry.attributes; for (const x of INST) up(g[x]); }
  }
}
