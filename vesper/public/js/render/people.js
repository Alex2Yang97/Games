// 人物：造型由 tools/people.py 预先雕好（脸、手、头发、衣褶），带骨骼权重和三级细节。骨骼矩阵和颜色写进一张贴图，同一造型的人一次画完。
import * as THREE from 'three';
import { lit, depthOf } from './gfx.js';
import { lods } from './models.js';
import { lerp } from '../sim/rng.js';

export const PEOPLE_MODELS = ['player', 'cop', 'gang', 'm1', 'm2', 'm3', 'm4', 'f1', 'f2', 'f3', 'f4', 'pistol', 'rifle'].map((k) => 'p_' + k);
export const B = { HIP: 0, CHEST: 1, HEAD: 2, LUA: 3, LFA: 4, RUA: 5, RFA: 6, LTH: 7, LSH: 8, LFT: 9, RTH: 10, RSH: 11, RFT: 12 };
const NB = 13, TW = NB * 3 + 6; // 每行：骨骼 39 个像素 + 6 种颜色（肤、发、上衣、裤子、鞋、配色）
// 关节在站立姿势下的位置（身高 1.78）。人物面朝 +Z，左手在 +X
const J = [[0, 0.95, 0], [0, 1.1, 0], [0, 1.5, 0.005], [0.18, 1.39, -0.01], [0.235, 1.14, -0.02], [-0.18, 1.39, -0.01], [-0.235, 1.14, -0.02], [0.092, 0.92, 0], [0.1, 0.5, 0.01], [0.1, 0.085, -0.02], [-0.092, 0.92, 0], [-0.1, 0.5, 0.01], [-0.1, 0.085, -0.02]].map((a) => new THREE.Vector3(...a));
const PAR = [-1, 0, 1, 1, 3, 1, 5, 0, 7, 8, 0, 10, 11];
const VP = `attribute vec4 aM; attribute float aI; uniform highp sampler2D tB; varying vec3 vRest, vRn; varying vec2 vRg; flat varying vec3 vPc; flat varying float vMale;
mat4 bone( float b ) { int x = int( b + .5 ) * 3, y = int( aI + .5 ); vec4 a = texelFetch( tB, ivec2( x, y ), 0 ), c = texelFetch( tB, ivec2( x + 1, y ), 0 ), d = texelFetch( tB, ivec2( x + 2, y ), 0 ); return transpose( mat4( a, c, d, vec4( 0., 0., 0., 1. ) ) ); }
mat4 skin() { float b1 = floor( aM.z / 16. ), w = aM.w / 255.; mat4 m = bone( aM.z - b1 * 16. ); return w > 0. ? m * ( 1. - w ) + bone( b1 ) * w : m; }`;
const VN = 'mat4 bm = skin(); vRn = normal; objectNormal = normalize( mat3( bm ) * objectNormal );';
const VB = (sh) => `${sh ? 'mat4 bm = skin();' : ''} transformed = ( bm * vec4( position${sh ? ' - normal * .014' : ''}, 1. ) ).xyz; vRg = vec2( aM.x, aM.y / 255. ); vRest = position;
int rg = int( aM.x + .5 ), ry = int( aI + .5 ), ci = rg < 5 ? rg : rg == 7 ? 5 : -1; vec4 ct = texelFetch( tB, ivec2( ${NB * 3} + max( ci, 0 ), ry ), 0 ); vMale = texelFetch( tB, ivec2( ${NB * 3}, ry ), 0 ).a;
vPc = ci >= 0 ? ct.rgb : rg == 6 ? vec3( .018, .017, .017 ) : rg == 8 ? vec3( .42, .42, .43 ) : rg == 9 ? vec3( .62, .6, .55 ) : rg == 10 ? vec3( .72, .46, .14 ) : rg == 11 ? vec3( .014, .017, .021 ) : vec3( .01 );`;
const FC = `int pr = int( vRg.x + .5 ); vec3 pc = vPc, vr = vRest; float ax = abs( vr.x ), nb = 0., px = fwidth( vr.y ) + fwidth( ax ) + fwidth( vr.z ); pR = .82; pMt = 0.; pBump = 0.; pSss = 0.;
if ( pr == 0 ) { // 皮肤：红晕、嘴唇、胡茬、毛孔
  float n1 = texture2D( uNoise, vr.xy * 9. + vr.z * 7. ).r, n2 = texture2D( uNoise, vec2( atan( vr.x, vr.z ) * ( vr.y > 1.52 ? .09 : 1.1 ), vr.y ) * 38. ).g, near = smoothstep( .0035, .0006, px ); pc *= .92 + .16 * n1; pSss = 1.; pR = .46 + .1 * n2;
  if ( vr.y > 1.52 ) { float fr = step( .03, vr.z ); vec3 red = pc * vec3( 1.1, .78, .74 ); float ck = smoothstep( .026, .004, distance( vec2( ax, vr.y ), vec2( .041, 1.628 ) ) ), ns = smoothstep( .016, .004, distance( vr, vec3( 0., 1.626, .108 ) ) ), er = smoothstep( .072, .082, ax ) * step( vr.z, .02 );
    pc = mix( pc, red, max( max( ck * .45, ns * .45 ), er * .6 ) * fr + er * .5 ); pc *= 1. - .16 * smoothstep( .02, .008, distance( vec2( ax, vr.y ), vec2( .0305, 1.655 ) ) ) * fr;
    float ly = vr.y - 1.599, lw = ax / .0235, up = .0068 * ( 1. - lw * lw ) - .0016 * smoothstep( .006, .0, ax ), dn = - .0098 * sqrt( max( 0., 1. - lw * lw ) ), lp = smoothstep( .0012, - .0004, ly - up ) * smoothstep( - .0012, .0004, ly - dn ) * step( lw, 1. ) * step( .075, vr.z );
    vec3 lc = mix( pc * vec3( 1.05, .62, .6 ), pc * vec3( 1.0, .42, .42 ), 1. - vMale ); pc = mix( pc, lc, lp * .85 ); pc *= 1. - .55 * smoothstep( .0011, .0, abs( ly ) ) * step( lw, .98 ) * step( .075, vr.z ); pR = mix( pR, .34, lp );
    float bd = smoothstep( 1.612, 1.590, vr.y - max( ax - .03, 0. ) * 1.1 ) * smoothstep( 1.535, 1.555, vr.y ) * smoothstep( - .01, .02, vr.z ) + smoothstep( .008, .001, abs( vr.y - 1.6125 + ax * .22 ) ) * smoothstep( .036, .014, ax ) * smoothstep( .0, .006, ax + .002 ) * .7 * fr; pc = mix( pc, pc * vec3( .55, .56, .6 ), clamp( bd, 0., 1. ) * ( 1. - lp ) * step( 1.5, vMale ) * ( .2 + .45 * n2 ) );
    pBump = ( n2 - .5 ) * .00025 * near; }
  else if ( vr.y < .8 && ax > .19 ) pc = mix( pc, pc * vec3( 1.12, .82, .78 ), .35 ); }
else if ( pr == 1 ) { float s = texture2D( uNoise, vec2( vr.x * 9. + vr.z * 7., vr.y * .7 ) ).b, s2 = texture2D( uNoise, vec2( ( vr.x + vr.z ) * 34., vr.y * 1.6 ) ).r; pc *= .55 + .6 * s + .35 * s2; pR = .58 + .2 * s2; pBump = s2 * .0012; }
else if ( pr == 2 || pr == 3 || pr == 7 ) { float n = texture2D( uNoise, vr.xy * 2.3 + vr.z ).r; pc *= .84 + .3 * n; vec2 q = vec2( atan( vr.x, vr.z ) * .16, vr.y ) * ( pr == 3 ? 2100. : 1700. ); float wv = smoothstep( .0011, .0002, px ); float tw = pr == 3 ? sin( q.x + q.y * 1.4 ) : sin( q.x ) * sin( q.y ); pc *= 1. + .08 * tw * wv; pBump = tw * .00004 * wv; pR = .9;
  if ( pr == 3 ) pc *= 1. + .28 * smoothstep( .12, .0, abs( vr.y - .56 ) ) * smoothstep( .0, .07, vr.z ) * step( .02, dot( pc, vec3( .0, .3, 1. ) ) - pc.r * 1.6 ); }
else if ( pr == 5 ) { vec3 c = vec3( .0305 * sign( vr.x ), 1.655, .08 ); vec2 e = vr.xy - c.xy; float d = length( e ), ir = smoothstep( .0060, .0054, d ), pu = smoothstep( .0026, .0021, d ), an = atan( e.y, e.x ); vec3 ic = mix( vec3( .05, .022, .01 ), vec3( .09, .16, .18 ), step( .78, fract( vPc.r * 91. + vMale * .37 ) ) ) * ( .8 + .7 * abs( sin( an * 17. ) ) * smoothstep( .002, .005, d ) );
  pc = mix( vec3( .56, .53, .5 ) * ( 1. - .35 * smoothstep( .005, .013, d ) ), ic, ir ); pc = mix( pc, vec3( .006 ), pu ); pc *= 1. - .55 * smoothstep( .0052, .0062, d ) * smoothstep( .0072, .0060, d ); pc *= mix( .35, 1., smoothstep( .0062, .0015, e.y ) ); pR = .06; }
else if ( pr == 4 ) { pR = .45; pc *= .88 + .2 * texture2D( uNoise, vr.zy * 6. ).r; } else if ( pr == 6 ) pR = .45; else if ( pr == 8 ) { pR = .3; pMt = 1.; } else if ( pr == 10 ) { pR = .25; pMt = 1.; } else if ( pr == 11 ) { pR = .7; }
diffuseColor.rgb = pc;`;
const FN = 'if ( pBump != 0. ) { vec3 dx = dFdx( - vViewPosition ), dy = dFdy( - vViewPosition ); vec3 r1 = cross( dy, normal ), r2 = cross( normal, dx ); float dt = dot( dx, r1 ); vec3 gr = sign( dt ) * ( dFdx( pBump ) * r1 + dFdy( pBump ) * r2 ); normal = normalize( abs( dt ) * normal - gr ); }';
const FO = 'float ao = mix( .15, 1., vRg.y ); reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= ao * ao; reflectedLight.directDiffuse *= mix( .45, 1., vRg.y ); if ( pSss > .5 ) { vec3 kD = diffuseColor.rgb; reflectedLight.directDiffuse = pow( reflectedLight.directDiffuse / max( kD, vec3( .001 ) ), vec3( .82, .97, 1. ) ) * kD; reflectedLight.indirectDiffuse += kD * vec3( .5, .16, .08 ) * dot( reflectedLight.directDiffuse, vec3( .1 ) ); }';
export class People {
  constructor(gfx, models, cap = 140) {
    this.cap = cap; this.data = new Float32Array(TW * cap * 4); this.tex = new THREE.DataTexture(this.data, TW, cap, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true; const u = { tB: { value: this.tex } }; this.all = []; this.t = {}; this.full = [10, 40]; /* 最细和中等细节各最多多少人 */
    const mat = lit({ roughness: 1, metalness: 1 }, { u, vp: VP, vn: VN, vb: VB(false), fp: 'varying vec3 vRest, vRn; varying vec2 vRg; flat varying vec3 vPc; flat varying float vMale; float pR, pMt, pBump, pSss;', fc: FC, fr: 'roughnessFactor = mix( pR, pR * .6, uWet ); metalnessFactor = pMt;', fn: FN, fo: FO }), dep = depthOf({ u, vp: VP, vb: VB(true) });
    for (const k of PEOPLE_MODELS) { const M = models[k], S = M.meta.seg, make = lods(M); this.t[k] = S.map(([a, b], i) => {
      const f = make(a, b), g = new THREE.InstancedBufferGeometry(); for (const n in f.attributes) g.setAttribute(n, f.attributes[n]); g.setIndex(f.index); g.setDrawRange(a, b); const at = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aI', at); g.instanceCount = 0;
      const m = new THREE.Mesh(g, mat); m.customDepthMaterial = dep; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.userData.at = at; if (i < 2) { const near = S[1], far = S[2]; m.onBeforeShadow = (r, o, cm, sc) => { const s = sc.right < 40 ? near : far; g.setDrawRange(s[0], s[1]); }; m.onAfterShadow = () => g.setDrawRange(a, b); } gfx.scene.add(m); this.all.push(m); return m; }); }
    this.n = 0; this.cnt = [0, 0]; this.mats = J.map(() => new THREE.Matrix4());
  }
  begin() { this.n = 0; this.cnt[0] = this.cnt[1] = 0; for (const m of this.all) m.geometry.instanceCount = 0; }
  end() { for (const m of this.all) { const n = m.geometry.instanceCount, a = m.userData.at; m.visible = n > 0; if (n) { a.clearUpdateRanges(); a.addUpdateRange(0, n); a.needsUpdate = true; } } if (this.n) this.tex.needsUpdate = true; }
  add(a, lod = 0) { // a: 见 pose()；lod 0 近 1 中 2 远
    if (this.n >= this.cap) return; const id = this.n++, row = id * TW * 4, d = this.data, M = this.mats; pose(M, a); for (let i = 0; i < NB; i++) { const e = M[i].elements, o = row + i * 12; d[o] = e[0]; d[o + 1] = e[4]; d[o + 2] = e[8]; d[o + 3] = e[12]; d[o + 4] = e[1]; d[o + 5] = e[5]; d[o + 6] = e[9]; d[o + 7] = e[13]; d[o + 8] = e[2]; d[o + 9] = e[6]; d[o + 10] = e[10]; d[o + 11] = e[14]; }
    const L = a.look, o = row + NB * 12; for (let i = 0; i < 6; i++) { const c = L.c[i]; d[o + i * 4] = c[0]; d[o + i * 4 + 1] = c[1]; d[o + i * 4 + 2] = c[2]; } d[o + 3] = L.male ? (L.stub ? 2 : 1) : 0;
    while (lod < 2 && this.cnt[lod] >= this.full[lod]) lod++; if (lod < 2) this.cnt[lod]++; const put = (m) => { const g = m.geometry; m.userData.at.array[g.instanceCount++] = id; }; put(this.t['p_' + L.m][lod]); if (a.gun) put(this.t[a.gun === 2 ? 'p_rifle' : 'p_pistol'][lod]);
  }
}
const E = new THREE.Euler(), Q = new THREE.Quaternion(), rot = Array.from({ length: NB }, () => [0, 0, 0]), L0 = new THREE.Matrix4(), V = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), W = Array.from({ length: NB }, () => new THREE.Matrix4()), T0 = new THREE.Matrix4();
const set = (i, x, y = 0, z = 0) => { const r = rot[i]; r[0] = x; r[1] = y; r[2] = z; };
// a: {x,y,z,yaw, phase, run(0 走–1 跑), move(0–1), aim(0–1), pitch, sit, fall(0–1), fallDir, air, swim, punch, crouch, wave, hands, time, h 身高比例}
export function pose(out, a) {
  const s = Math.sin(a.phase), c = Math.cos(a.phase), m = a.move, r = a.run, am = lerp(0.42, 0.85, r) * m, t = a.time + (a.seed || 0), br = Math.sin(t * 1.7) * 0.015; let hy = 0, lean = 0;
  set(0, 0, s * 0.09 * m, 0); set(1, lerp(0.02, 0.2, r) * m + br, -s * 0.16 * m, Math.sin(t * 0.6) * 0.01); set(2, -lerp(0, 0.14, r) * m, (a.gaze || 0) + s * 0.05 * m, 0);
  const kn = (p) => Math.max(0, Math.sin(p + 0.5)) ** 1.4 * lerp(0.95, 1.9, r) * m; const lp = a.phase, rp = a.phase + Math.PI;
  set(7, -Math.sin(lp) * am * 1.05 - 0.12 * r * m, 0, 0.015); set(8, kn(lp + 1.7) + 0.06 * m + 0.03, 0, 0); set(9, -0.12 * m + Math.sin(lp + 0.6) * 0.25 * m, 0, 0); set(10, -Math.sin(rp) * am * 1.05 - 0.12 * r * m, 0, -0.015); set(11, kn(rp + 1.7) + 0.06 * m + 0.03, 0, 0); set(12, -0.12 * m + Math.sin(rp + 0.6) * 0.25 * m, 0, 0);
  const el = lerp(0.22, 1.45, r) * m + 0.12; set(3, s * am * 0.95 + 0.03, 0, 0.07 + 0.05 * r + br); set(4, -el, 0, 0); set(5, -s * am * 0.95 + 0.03, 0, -0.07 - 0.05 * r - br); set(6, -el, 0, 0);
  hy = -Math.abs(c) * 0.035 * m * (1 + r) + 0.02 * m;
  if (a.crouch) { hy -= 0.3 * a.crouch; rot[7][0] -= 1.0 * a.crouch; rot[10][0] -= 0.75 * a.crouch; rot[8][0] += 1.7 * a.crouch; rot[11][0] += 1.5 * a.crouch; rot[1][0] += 0.3 * a.crouch; }
  if (a.phone) { set(5, -0.75, 0, 0.1); set(6, -1.7, 0, 0.25); rot[2][0] = 0.35; }
  if (a.hands) { set(3, 0, 0, 2.75 * a.hands); set(4, -0.35, 0, 0); set(5, 0, 0, -2.75 * a.hands); set(6, -0.35, 0, 0); }
  if (a.aim > 0) { const k = a.aim, p = a.pitch || 0; const mix = (i, x, y, z) => { const q = rot[i]; q[0] = lerp(q[0], x, k); q[1] = lerp(q[1], y, k); q[2] = lerp(q[2], z, k); }; const kick = (a.kick || 0) * 0.18; mix(1, 0.06, a.gun === 2 ? -0.35 : -0.12, 0); mix(2, -p * 0.6 - 0.05, a.gun === 2 ? 0.3 : 0.1, 0); mix(5, -1.5 - p - kick, a.gun === 2 ? 0.42 : 0.16, 0); mix(6, -0.06, 0, 0); mix(3, -1.42 - p, a.gun === 2 ? -0.5 : -0.42, 0); mix(4, a.gun === 2 ? -0.55 : -0.12, -0.25, 0); }
  if (a.punch > 0) { const k = Math.sin(a.punch * Math.PI), L = a.side ? 3 : 5; set(L, -1.5 * k - 0.4, L === 3 ? -0.3 : 0.3, 0); set(L + 1, -1.7 * (1 - k), 0, 0); set(L === 3 ? 5 : 3, -0.7, 0, 0); set(L === 3 ? 6 : 4, -1.9, 0, 0); rot[1][1] = (L === 3 ? -0.5 : 0.5) * k; rot[1][0] = 0.15; }
  if (a.sit) { hy = -0.42; set(0, -0.12); set(1, 0.04); set(7, -1.42, 0.08, 0.05); set(8, 1.25); set(10, -1.42, -0.08, -0.05); set(11, 1.25); set(3, -1.0, 0, 0.1); set(4, -0.6); set(5, -1.0, 0, -0.1); set(6, -0.6); }
  if (a.base) { hy = 0; set(0, -0.26); set(1, 0.06); set(2, 0.16, a.gaze || 0); set(7, -1.36, 0.1, 0.06); set(8, 1.02); set(10, -1.36, -0.06, -0.05); set(11, 0.98); set(3, -0.72, 0, 0.12); set(4, -0.62, 0, 0); set(5, -0.72, 0, -0.12); set(6, -0.62, 0, 0); }
  if (a.air) { const k = a.air; rot[7][0] = lerp(rot[7][0], -0.7, k); rot[8][0] = lerp(rot[8][0], 1.1, k); rot[10][0] = lerp(rot[10][0], 0.15, k); rot[11][0] = lerp(rot[11][0], 0.5, k); rot[3][2] = lerp(rot[3][2], 0.8, k); rot[5][2] = lerp(rot[5][2], -0.8, k); }
  if (a.swim) { hy = -1.05 + Math.sin(t * 2) * 0.05; lean = 1.25 * (0.35 + 0.65 * m); rot[2][0] = -0.8 * (0.35 + 0.65 * m); const q = t * 3.2; set(3, -1.5 + Math.sin(q) * 1.4 * (0.3 + m), 0, 0.4); set(4, -0.5); set(5, -1.5 - Math.sin(q) * 1.4 * (0.3 + m), 0, -0.4); set(6, -0.5); set(7, Math.sin(t * 7) * 0.35); set(8, 0.25); set(10, -Math.sin(t * 7) * 0.35); set(11, 0.25); }
  let roll = 0; if (a.fall > 0) { const k = a.fall, w = (a.flail || 0) * (1 - 0.0), q = t * 13; lean = (a.back ? -1.5 : 1.5) * k; hy = lerp(hy, -0.82, k); const f = (i, x, y, z) => { const o = rot[i]; o[0] = lerp(o[0], x, k); o[1] = lerp(o[1], y, k); o[2] = lerp(o[2], z, k); }, h = (a.seed || 0) % 1; f(1, 0.1, 0.2 - h * 0.4, 0.15); f(2, 0.1, h - 0.5, 0.2); f(3, -0.6 + w * Math.sin(q), 0, 0.9 + h * 0.5); f(4, -0.7, 0, 0); f(5, -0.3 - w * Math.sin(q + 1), 0, -1.2 + h * 0.5); f(6, -0.9 * h, 0, 0); f(7, -0.5 * h + w * Math.sin(q + 2) * 0.6, 0, 0.15); f(8, 0.7 * h + 0.1, 0, 0); f(10, 0.1 - w * Math.sin(q) * 0.6, 0, -0.2); f(11, 0.9 - 0.6 * h, 0, 0); }
  if (a.tumble) roll = a.tumble;
  const S = a.h || 1; if (a.base) T0.copy(a.base).multiply(L0.makeTranslation(a.x, a.y, a.z)).scale(V.set(S, S, S)); else { T0.makeRotationFromEuler(E.set(lean, a.yaw, 0, 'YXZ')); if (roll) T0.multiply(L0.makeRotationX(roll)); T0.scale(V.set(S, S, S)); T0.setPosition(a.x, a.y + (0.95 + hy) * S + (a.fall > 0 ? 0.03 : 0), a.z); }
  for (let i = 0; i < NB; i++) { const q = rot[i]; Q.setFromEuler(E.set(q[0], q[1], q[2], 'YXZ')); const p = PAR[i]; if (p < 0) { L0.compose(V.set(0, 0, 0), Q, ONE); W[i].multiplyMatrices(T0, L0); } else { V.copy(J[i]).sub(J[p]); L0.compose(V, Q, ONE); W[i].multiplyMatrices(W[p], L0); } out[i].copy(W[i]).multiply(L0.makeTranslation(-J[i].x, -J[i].y, -J[i].z)); }
}
export function handPos(a, out) { return out.set(a.x + Math.sin(a.yaw) * 0.72 - Math.cos(a.yaw) * 0.12, a.y + 1.42 + Math.sin(a.pitch || 0) * 0.55, a.z + Math.cos(a.yaw) * 0.72 + Math.sin(a.yaw) * 0.12); }
