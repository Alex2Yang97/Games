// 路面、路口、人行道和大桥。标线由着色器按"离路中线的距离"画出，任何距离都清晰。
import * as THREE from 'three';
import { lit } from './gfx.js';
import { ROAD, CURB, HALF, sampleEdge } from '../sim/world.js';

class Mesher { // 按 512 米分块收集三角形
  constructor() { this.m = new Map(); }
  at(x, z) { const k = Math.floor((x + HALF) / 512) * 100 + Math.floor((z + HALF) / 512); let b = this.m.get(k); if (!b) this.m.set(k, b = { P: [], N: [], A: [], B: [], I: [] }); return b; }
}
const v = (b, x, y, z, nx, ny, nz, a, c) => { b.P.push(x, y, z); b.N.push(nx, ny, nz); b.A.push(...a); b.B.push(...c); return b.P.length / 3 - 1; };
export function buildRoads(gfx, w) {
  const M = new Mesher(), p = {}, p2 = {};
  // a = [横向米, 沿路米, 到起点路口, 到终点路口]，c = [类型, 半宽, 种类(0 车道 1 人行道 2 路沿 3 路口 4 混凝土), 随机]
  for (const e of w.edges) {
    const T = ROAD[e.type], s0 = e.trimA, s1 = e.len - e.trimB, n = Math.max(1, Math.ceil((s1 - s0) / (e.zone === 'city' || e.zone === 'port' ? 8 : 5))), mid = sampleEdge(e, e.len / 2, p2), q = T.curb ? CURB : 0.02;
    const prof = T.curb ? [[-e.half - e.sw, -1.2, 1], [-e.half - e.sw, q, 1], [-e.half - 0.18, q, 1], [-e.half, q - 0.02, 2], [-e.half, 0, 2], [-e.half, 0, 0], [e.half, 0, 0], [e.half, 0, 2], [e.half, q - 0.02, 2], [e.half + 0.18, q, 1], [e.half + e.sw, q, 1], [e.half + e.sw, -1.2, 1]] : [[-e.half - e.sw - 2.6, -1.5, 5], [-e.half - e.sw, -0.02, 5], [-e.half - e.sw, 0, 0], [e.half + e.sw, 0, 0], [e.half + e.sw, -0.02, 5], [e.half + e.sw + 2.6, -1.5, 5]]; /* 没有路沿的路，两边是斜下去的碎石路肩 */
    let prev = null, b = null, bk = null;
    for (let i = 0; i <= n; i++) {
      const s = s0 + (s1 - s0) * i / n; sampleEdge(e, s, p); const nb = M.at(p.x, p.z), rx = -p.dz, rz = p.dx, up = 1 / Math.hypot(1, p.slope), row = [];
      const emit = (b) => prof.map(([l, y, k], j) => { const o = prof[j - 1], q2 = prof[j + 1]; let nx = 0, ny = up; if (k === 2) { nx = l < 0 ? 0.8 : -0.8; ny = 0.6; } else if (k === 5) { nx = l < 0 ? -0.5 : 0.5; ny = 0.87; } else if (y < 0) { nx = l < 0 ? -1 : 1; ny = 0; } return v(b, p.x + rx * l, p.y + y, p.z + rz * l, nx * rx - p.dx * p.slope * ny, ny, nx * rz - p.dz * p.slope * ny, [l, s, s - s0, s1 - s], [T.code, e.half, k, e.id % 97]); });
      if (nb !== b && prev) { const row = emit(b); link(b, prev, row); prev = null; } b = nb; const r = emit(b); if (prev) link(b, prev, r); prev = r;
    }
    if (e.bridge) bridge(M, e, w);
  }
  function link(b, a, r) { for (let j = 0; j < a.length - 1; j++) { b.I.push(a[j], a[j + 1], r[j], r[j], a[j + 1], r[j + 1]); } }
  for (const n of w.nodes) {
    const b = M.at(n.x, n.z), city = n.curb, code = city ? 1 : Math.max(...n.edges.map((r) => ROAD[w.edges[r.e].type].code)), cen = v(b, n.x, n.y, n.z, 0, 1, 0, [0, 0, 99, 99], [code, 9, 3, n.id % 97]), ring = [];
    for (let i = 0; i < n.poly.length; i += 2) ring.push(v(b, n.poly[i], n.y, n.poly[i + 1], 0, 1, 0, [n.poly[i] - n.x, n.poly[i + 1] - n.z, 99, 99], [code, 9, 3, n.id % 97]));
    for (let i = 0; i < ring.length; i++) b.I.push(cen, ring[(i + 1) % ring.length], ring[i]);
    for (const c of n.corners) {
      const q = city ? CURB : 0.02; let o = null;
      for (let k = 0; k < c.inn.length; k++) {
        const a = c.inn[k], d = c.out[k], l = Math.hypot(d[0] - a[0], d[1] - a[1]) || 1, ux = (d[0] - a[0]) / l, uz = (d[1] - a[1]) / l, t = city ? 1 : 3, m = [l, k * 1.3, 99, 99], cc = (kk) => [code, 9, kk, 3], lip = Math.min(0.18, l * 0.3);
        const r = [v(b, a[0], n.y, a[1], -ux, 0.5, -uz, m, cc(city ? 2 : 3)), v(b, a[0], n.y + q - 0.02, a[1], -ux, 0.5, -uz, m, cc(city ? 2 : 3)), v(b, a[0] + ux * lip, n.y + q, a[1] + uz * lip, 0, 1, 0, m, cc(t)), v(b, d[0], n.y + q, d[1], 0, 1, 0, m, cc(t)), city ? v(b, d[0], n.y - 1.4, d[1], ux, 0, uz, m, cc(t)) : v(b, d[0] + ux * 2.4, n.y - 1.4, d[1] + uz * 2.4, ux * 0.5, 0.87, uz * 0.5, m, cc(5))];
        if (o) for (let j = 0; j < 4; j++) b.I.push(o[j], r[j], o[j + 1], o[j + 1], r[j], r[j + 1]); o = r;
      }
    }
  }
  const mat = lit({ roughness: 0.9, side: THREE.DoubleSide }, {
    vp: 'attribute vec4 aA, aB; varying vec4 vA; varying vec4 vB;', vb: 'vA = aA; vB = aB;',
    fp: `varying vec4 vA, vB; float gR; vec2 gD;
float band( float x, float c, float hw ) { float w = fwidth( x ); return smoothstep( hw + w, hw - w * .2, abs( x - c ) ) * min( 1., hw * 2.5 / max( w, 1e-4 ) ); }
float h21( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * .1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float dash( float s, float per, float duty ) { float f = fwidth( s ) / per, x = abs( fract( s / per ) - .5 ); return mix( smoothstep( duty * .5 + f, duty * .5 - f, x ), duty, clamp( f * 3., 0., 1. ) ); }`,
    fc: `vec3 gyN = normalize( cross( dFdx( vWPos ), dFdy( vWPos ) ) ); vec2 p = vWPos.xz; float k = floor( vB.z + .5 ), ty = floor( vB.x + .5 ), l = vA.x, al = abs( l ), hw = vB.y, s = vA.y, dist = length( vWPos - cameraPosition ); vec4 ns = texture2D( uNoise, p * .013 ), n2 = texture2D( uNoise, p * .11 ); vec3 col; float ro = .86, pud = 0.; gD = vec2( 0. ); float far = smoothstep( 20., 110., dist );
if ( k == 1. ) { float ly = ty == 2. ? 11. : 1.; vec2 q = vB.w == 3. ? p * .5 : vec2( s, l ) * ( ty == 2. ? .4 : .5 ); if ( abs( gyN.y ) < .6 ) q = vec2( p.x + p.y, vWPos.y ) * .5; /* 台阶立面按高度铺，不拉丝 */ vec4 a = alb( ly, q ); col = a.rgb * ( .82 + .36 * ns.r ) * ( ty == 2. ? 1. : 1.08 ); col *= 1. - .35 * smoothstep( .62, .8, n2.g ); gD = ( nor( ly, q ).rg - .5 ) * 1.2; ro = nor( ly, q ).b; pud = smoothstep( .56, .66, ns.g + n2.r * .16 ) * .8; if ( al > hw + .1 && al < hw + .5 && vB.w != 3. ) col = alb( 7., p * .4 ).rgb * .34; }
else if ( k == 2. ) { col = alb( 7., vec2( s, vWPos.y ) * .5 ).rgb * .36; float j = abs( fract( s / 1.2 ) - .5 ); col *= .75 + .25 * smoothstep( .49, .47, j ); }
else if ( k == 5. ) { col = alb( 30., p * .42 ).rgb * mix( vec3( .82, .8, .74 ), vec3( 1.5, .85, .56 ), step( 4780., p.x ) * step( p.y, -150. ) ) * ( .7 + .5 * n2.r ); gD = ( nor( 30., p * .42 ).rg - .5 ) * 1.5; ro = .95; }
else if ( k == 4. ) { col = alb( 7., vec2( s + l, vWPos.y ) * .12 ).rgb * .33; }
else {
  float dirt = step( 4.5, ty ) * step( ty, 5.5 ); vec4 a = alb( dirt > .5 ? 5. : 0., p * ( dirt > .5 ? .2 : .29 ) ); col = a.rgb * ( .86 + .5 * ns.r ); vec4 nn = nor( dirt > .5 ? 5. : 0., p * .29 ); gD = ( nn.rg - .5 ) * ( dirt > .5 ? 1.2 : .7 ); ro = nn.b;
  if ( dirt < .5 ) {
    float lw = ty == 0. ? 3.4 : ty == 3. ? 3.7 : 3.5, tr = 0.; if ( k == 0. ) { float u = al - .25, lane = u - floor( u / lw ) * lw - lw * .5; tr = exp( - pow( ( abs( lane ) - .82 ) * 3.2, 2. ) ); float oil = exp( - lane * lane * 5. ); col *= 1. - .16 * tr - .12 * oil * n2.r; ro -= .1 * tr; }
    /* 开裂：扫描的老柏油，成片出现，车道外侧和乡道更多 */
    float ckw = smoothstep( .5, .62, texture2D( uNoise, p * .0091 + .13 ).b + ( n2.b - .5 ) * .2 + ( ty == 4. ? .06 : ty == 6. ? -.3 : 0. ) ); if ( ckw > .01 ) { vec2 cq = k == 0. ? vec2( l, s ) * .19 + vB.w * .37 : p * .19; vec4 ck = alb( 29., cq ); col = mix( col, ck.rgb * ( .86 + .5 * ns.r ), ckw * .9 ); gD = mix( gD, ( nor( 29., cq ).rg - .5 ) * 1.1, ckw * .8 ); }
    if ( k == 0. && dist < 130. ) { float nr = 1. - smoothstep( 70., 130., dist ), wob = ( n2.r - .5 ) * .5 + ( texture2D( uNoise, vec2( s, l ) * .37 ).g - .5 ) * .12;
      if ( ty < 5. ) { /* 灌缝：沿车道接缝的长条和横穿路面的短条 */ float lj = band( l + wob * .5, ( ty == 0. ? 3.4 : 1.7 ) * ( vB.w > 48. ? 1. : -1. ), .035 ) * step( .42, h21( vec2( floor( s / 17. ), vB.w ) ) ), ts = floor( s / 23. ), tj = band( s - ( ts + .2 + .6 * h21( vec2( ts, vB.w + 3. ) ) ) * 23. + wob, 0., .04 ) * step( .45, h21( vec2( ts, vB.w + 9. ) ) ) * step( al, hw - .3 ); float tar = max( lj, tj ) * nr; col = mix( col, vec3( .012 ), tar * .8 ); ro = mix( ro, .5, tar ); gD *= 1. - tar * .8; }
      if ( ty < 3. ) { /* 挖开过又补上的方块，边上一圈沥青 */ vec2 cell = vec2( floor( s / 13. ), sign( l ) ); float h = h21( cell + vB.w * 1.7 ); if ( h > .66 ) { vec2 c = vec2( ( cell.x + .5 ) * 13. + ( h21( cell + 3.1 ) - .5 ) * 5., sign( l ) * ( 1.1 + ( hw - 2.4 ) * h21( cell + 5.7 ) ) ), e = vec2( .6 + 2.2 * h21( cell + 8.3 ), .45 + .7 * h21( cell + 1.9 ) ); vec2 d2 = abs( vec2( s, l ) - c ) - e; float d = max( d2.x, d2.y ), inn = smoothstep( .02, -.02, d ), rim = smoothstep( .075, .045, abs( d ) ); col = mix( col, alb( 0., p * .53 ).rgb * mix( .5, .78, h21( cell + 2.2 ) ), inn * nr * .92 ); col = mix( col, vec3( .014 ), rim * nr * .8 ); ro = mix( ro, .55, rim * nr ); }
        /* 井盖：外圈、花纹、四周略暗 */ float mi = floor( s / 31. ), mh = h21( vec2( mi, vB.w * 2.3 ) ); if ( mh > .35 && dist < 70. ) { vec2 q = vec2( s - ( mi + .3 + .4 * mh ) * 31., l - ( mh > .7 ? 1. : -1. ) * ( ty == 0. ? 5.2 : 1.75 ) ); float d = length( q ); if ( d < .75 ) { float lid = smoothstep( .345, .335, d ), ring = smoothstep( .345, .355, d ) * smoothstep( .42, .41, d ), gap = smoothstep( .012, .004, abs( d - .345 ) ); vec2 g = abs( fract( q * 11. ) - .5 ); float knob = smoothstep( .2, .3, max( g.x, g.y ) ) * lid; vec3 iron = mix( vec3( .05, .046, .042 ), vec3( .085, .075, .066 ), knob ) * ( .7 + .6 * n2.g ); col *= 1. - .35 * smoothstep( .75, .42, d ); col = mix( col, iron, max( lid, ring ) ); col *= 1. - .8 * gap; ro = mix( ro, .42, max( lid, ring ) ); gD = mix( gD, ( step( .5, fract( q * 11. + .25 ) ) - .5 ) * .35, lid ); } } }
      if ( ty < 3. ) { /* 路沿下的雨水沟：积灰、积水的痕迹和铁箅子 */ float gut = smoothstep( hw - .75, hw - .05, al + wob * .3 ); col = mix( col, alb( 5., p * .31 ).rgb * .55, gut * .55 ); float di = floor( s / 34. ), dc = s - ( di + .5 ) * 34.; if ( abs( dc ) < .36 && al > hw - .44 && al < hw - .06 ) { float bar = smoothstep( .28, .36, abs( fract( dc * 14. ) - .5 ) ); col = mix( vec3( .004 ), vec3( .06, .055, .05 ), bar ); ro = .5; gD = vec2( 0. ); } }
      if ( ty < 2. ) { /* 停止线前的刹车印 */ float ds0 = min( vA.z, vA.w ), sk = smoothstep( 24., 9., ds0 ) * step( 5.5, ds0 ) * tr; col *= 1. - .32 * sk * smoothstep( .4, .7, texture2D( uNoise, vec2( s * .02, l * .9 ) ).g ); }
    }
    float white = 0., yel = 0., ds = min( vA.z, vA.w ), wear = ( .5 + .5 * smoothstep( .28, .58, n2.g ) ) * ( 1. - .55 * smoothstep( .56, .72, texture2D( uNoise, p * .63 ).r + .1 * tr ) );
    if ( k == 0. ) {
      float open = smoothstep( 7.4, 7.5, ds );
      if ( ty == 0. ) { yel = max( band( al, .13, .055 ), 0. ) * smoothstep( 5.6, 5.7, ds ); white = band( al, 3.65, .06 ) * mix( 1., dash( s, 9., .42 ), open ) * smoothstep( 5.6, 5.7, ds ) + band( al, 7.05, .05 ) * open; }
      else if ( ty == 1. ) { yel = band( l, 0., .065 ) * mix( 1., dash( s, 8., .45 ), open ) * smoothstep( 5.6, 5.7, ds ); white = band( al, 3.82, .045 ) * open * dash( s, 6.6, .3 ); }
      else if ( ty == 3. ) { white = band( al, 3.95, .07 ) * dash( s, 12., .34 ) + band( al, 7.9, .075 ); yel = max( band( al, .16, .06 ), 0. ); if ( al > hw + 1.2 ) col = mix( col, alb( 5., p * .2 ).rgb, .6 ); }
      else if ( ty == 4. ) { yel = band( al, .13, .05 ) * dash( s, 1e5, .99 ); white = band( al, 3.85, .06 ); }
      else if ( ty == 6. ) { white = band( al, hw - .25, .09 ); float kb = step( hw - .02, al ); if ( kb > 0. ) { col = mix( vec3( .55, .035, .03 ), vec3( .62 ), step( .5, fract( s / 3. ) ) ) * ( .7 + .4 * n2.g ); ro = .6; } col *= 1. - .2 * exp( - pow( l / 2.4 - sin( s * .012 ) * 1.2, 2. ) ); }
      if ( ty < 2. ) { float zb = step( 1., ds ) * step( ds, 4.2 ); white = max( white * ( 1. - zb ), zb * smoothstep( hw - .3, hw - .5, al ) * dash( l + 50., 1.1, .52 ) ); float side = vA.z < vA.w ? -1. : 1.; white = max( white, step( 0., l * side ) * step( al, hw - ( ty == 0. ? 2.4 : 2.3 ) ) * band( ds, 5.1, .2 ) ); }
    }
    vec3 paint = vec3( .72 ) * white + vec3( .78, .5, .07 ) * yel; float pk = clamp( white + yel, 0., 1. ) * wear; col = mix( col, paint / max( white + yel, 1e-3 ), pk * .88 ); ro = mix( ro, .6, pk );
    pud = smoothstep( .52, .64, ns.g * .8 + n2.r * .3 + ( k == 0. ? smoothstep( hw - 1.6, hw - .1, al ) * .16 : 0. ) );
  }
  if ( uNight > .02 && k != 2. ) { float e = max( abs( p.x - uLampRect.x ), abs( p.y - uLampRect.y ) ) * uLampRect.z, fk = smoothstep( .36, .5, e ); if ( fk > 0. && ( ty < 2. || ty == 3. ) ) { float g = .35 + .65 * exp( - pow( ( fract( s / 15. ) - .5 ) * 3.2, 2. ) ); totalEmissiveRadiance += col * vec3( 1., .66, .34 ) * g * fk * uLampK * ( ty == 3. ? .55 : 1.1 ); } }
}
float wt = uWet * ( .55 + .45 * pud ); col *= 1. - .5 * wt; ro = mix( ro, mix( .34, .045, pud ), uWet ); gD *= 1. - .9 * pud * uWet; gD *= 1. - .7 * far; gReflect = max( uWet * ( .2 + .75 * pud ), .05 * step( k, 0. ) * 0. ) * step( .5, normalize( vNormal ).y * 0. + 1. ); if ( k == 2. ) gReflect = 0.;
if ( uRain > .05 && pud > .3 && dist < 40. ) { vec2 c = p * 2.6, i = floor( c ); float h = fract( sin( dot( i, vec2( 27.1, 61.7 ) ) ) * 4375.5 ), t = fract( uTime * 1.4 + h ); vec2 o = fract( c ) - .5; float d = length( o ), r = sin( ( d - t * .45 ) * 50. ) * smoothstep( .1, 0., abs( d - t * .45 ) ) * ( 1. - t ); gD += normalize( o + 1e-4 ) * r * .35 * uRain; }
diffuseColor.rgb = col; gR = ro;`,
    fr: 'roughnessFactor = gR;', fn: 'vec3 gwn = inverseTransformDirection( normal, viewMatrix ); if ( gwn.y > .5 ) normal = normalize( ( viewMatrix * vec4( normalize( gwn + vec3( gD.x, 0., gD.y ) ), 0. ) ).xyz );',
  });
  mat.defines = { ...mat.defines, PROBE: '' }; const out = []; for (const b of M.m.values()) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b.P), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(b.N), 3)); g.setAttribute('aA', new THREE.BufferAttribute(new Float32Array(b.A), 4)); g.setAttribute('aB', new THREE.BufferAttribute(new Float32Array(b.B), 4)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(b.I), 1)); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.layers.enable(2); m.matrixAutoUpdate = false; if (b.cast) { m.castShadow = true; } gfx.scene.add(m); out.push(m); }
  return out;
}
function bridge(M, e, w) { // 双塔悬索桥
  const p = {}, box = (x, y, z, dx, dz, wx, h, wz, c = 4) => { const b = M.at(x, z), rx = -dz, rz = dx, o = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, d]) => [x + rx * a * wx / 2 + dx * d * wz / 2, z + rz * a * wx / 2 + dz * d * wz / 2]); for (let i = 0; i < 4; i++) { const a = o[i], d = o[(i + 1) % 4], nx = d[1] - a[1], nz = a[0] - d[0], l = Math.hypot(nx, nz) || 1, q = [a, d].flatMap((t, k) => [v(b, t[0], y, t[1], nx / l, 0, nz / l, [k * l, y, 99, 99], [3, 9, c, 5]), v(b, t[0], y + h, t[1], nx / l, 0, nz / l, [k * l, y + h, 99, 99], [3, 9, c, 5])]); b.I.push(q[0], q[1], q[2], q[2], q[1], q[3]); } for (const [yy, ny] of [[y, -1], [y + h, 1]]) { const q = o.map((t) => v(b, t[0], yy, t[1], 0, ny, 0, [t[0], t[1], 99, 99], [3, 9, c, 5])); b.I.push(q[0], q[1], q[2], q[0], q[2], q[3]); } };
  const L = e.len, s0 = e.trimA + 4, s1 = L - e.trimB - 4, ta = L * 0.27, tb = L * 0.73, W = e.half + e.sw + 0.8;
  { let o = null, b = null; const pf = [[-1, -0.05, -1, 0], [-1, -2, -1, 0], [-0.7, -2.6, 0, -1], [0.7, -2.6, 0, -1], [1, -2, 1, 0], [1, -0.05, 1, 0]]; for (let s = s0 - 4; s <= s1 + 4; s += 6) { sampleEdge(e, s, p); const mk = (b) => pf.map(([l, y, nx, ny]) => v(b, p.x - p.dz * W * l, p.y + y, p.z + p.dx * W * l, -p.dz * nx, ny, p.dx * nx, [l * W, s, 99, 99], [3, 9, 4, 5])), nb = M.at(p.x, p.z); if (!b) b = nb; const r = mk(b); if (o) for (let j = 0; j < 5; j++) b.I.push(o[j], o[j + 1], r[j], r[j], o[j + 1], r[j + 1]); o = r; if (nb !== b) { b = nb; o = mk(b); } } }
  for (const s of [ta, tb]) { sampleEdge(e, s, p); for (const q of [-1, 1]) { const x = p.x - p.dz * W * q * 1.04, z = p.z + p.dx * W * q * 1.04; box(x, -30, z, p.dx, p.dz, 2.6, p.y + 30 + 44, 4.2); } for (const h of [-3, 16, 40]) box(p.x, p.y + h, p.z, p.dx, p.dz, W * 2, 2.6, 2.6); }
  for (const s of [s0 + 30, (s0 + ta) / 2, (tb + s1) / 2, s1 - 30]) { sampleEdge(e, s, p); if (p.y > 8) box(p.x, -30, p.z, p.dx, p.dz, W * 1.5, p.y + 28, 2.4); }
  const cable = (s) => { const top = 43, low = 3; if (s < ta) return low + (top - low) * ((s - s0) / (ta - s0)) ** 1.7; if (s > tb) return low + (top - low) * ((s1 - s) / (s1 - tb)) ** 1.7; const t = (s - ta) / (tb - ta) * 2 - 1; return low + (top - low) * t * t; };
  let a = null; for (let s = s0; s <= s1; s += 7) { sampleEdge(e, s, p); const c = cable(s), P = [-1, 1].map((q) => [p.x - p.dz * W * q, p.y + c, p.z + p.dx * W * q]); if (a) P.forEach((t, i) => { const o = a[i], mx = (t[0] + o[0]) / 2, mz = (t[2] + o[2]) / 2, b = M.at(mx, mz); for (const [ux, uy, uz] of [[0, 0.24, 0], [p.dz * 0.24, 0, -p.dx * 0.24]]) { const q = [[o, -1], [o, 1], [t, -1], [t, 1]].map(([r, k]) => v(b, r[0] + ux * k, r[1] + uy * k, r[2] + uz * k, 0.3, 0.9, 0.2, [0, 0, 99, 99], [3, 9, 4, 5])); b.I.push(q[0], q[1], q[2], q[2], q[1], q[3]); } }); a = P; for (const t of P) if (c > 4) box(t[0], p.y, t[2], p.dx, p.dz, 0.1, c, 0.1); }
}
