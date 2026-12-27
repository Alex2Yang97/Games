// 地形、海面和草。地形网格放在显存里反复使用，高度由显卡从贴图读取，走到哪里都不需要生成网格。
import * as THREE from 'three';
import { G, lit, raw, GLOBALS } from './gfx.js';
import { N, NX, HALF, SIZE, WIDE, OCC, CELL, urban } from '../sim/world.js';
import { clamp, noise, rng } from '../sim/rng.js';
import { EMBER, XS, redMask } from '../sim/isle.js';
import { LEAF, GLOW, THRU } from './nature.js';
import { WAVE_GLSL } from '../sim/waves.js';

const CH = 128, GRID = SIZE / CH, GX = WIDE / CH;
export class Terrain {
  constructor(gfx, w) {
    this.w = w; const H = w.H, n = NX, m = N, half = new Uint16Array(n * m), nr = new Uint8Array(n * m * 4), occ = w.occ, F = THREE.DataUtils.toHalfFloat; this.ranges = new Float32Array(GX * GRID * 2);
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, o = occ[k], drop = o === OCC.ROAD || o === OCC.WALK ? 0.55 : 0; half[k] = F(H[k] - drop); // 路面下压，避免地形穿出路面
      const nx = H[k - (i ? 1 : 0)] - H[k + (i < n - 1 ? 1 : 0)], nz = H[k - (j ? n : 0)] - H[k + (j < m - 1 ? n : 0)], l = Math.hypot(nx, 2 * CELL, nz); nr[k * 4] = (nx / l * 0.5 + 0.5) * 255; nr[k * 4 + 1] = (nz / l * 0.5 + 0.5) * 255;
      nr[k * 4 + 2] = o * 28; let g = o === OCC.PARK ? 255 : o === OCC.FREE || o === OCC.MARSH ? 225 : 0; if (g && (H[k] < (o === OCC.MARSH ? 0.12 : 3) || nx * nx + nz * nz > 18)) g = 0; nr[k * 4 + 3] = g;
    }
    { /* 每 8 米一格：这里有没有草 */ const q = 4, gw = this.gw = Math.ceil(n / q), a = this.lawn = new Uint8Array(gw * Math.ceil(m / q)); for (let k = 0; k < n * m; k++) if (nr[k * 4 + 3] > 200) a[Math.floor(k / n / q) * gw + Math.floor(k % n / q)] = 1; }
    const tex = (d, f, t, lin) => { const x = new THREE.DataTexture(d, n, m, f, t); x.magFilter = x.minFilter = lin ? THREE.LinearFilter : THREE.NearestFilter; x.needsUpdate = true; return x; };
    this.hTex = tex(half, THREE.RedFormat, THREE.HalfFloatType, true); this.nTex = tex(nr, THREE.RGBAFormat, THREE.UnsignedByteType, true);
    const ring = [1, -1, n, -n, n + 1, n - 1, 1 - n, -1 - n, 2, -2, 2 * n, -2 * n], oc = new Uint8Array(n * m); for (let k = 0; k < n * m; k++) { let o = occ[k]; if (o === OCC.ROAD || o === OCC.WALK) { const i = k % n, j = (k - i) / n; if (i > 1 && j > 1 && i < n - 2 && j < m - 2) for (const d of ring) { const q = occ[k + d]; if (q === OCC.FREE || q === OCC.PARK || q === OCC.SAND || q >= OCC.FARM) { o = q; break; } } } /* 路边的格子跟旁边的草地或沙地同色，不然会露出锯齿 */ oc[k] = o === OCC.BUILD && (k % n) * CELL - HALF > XS && redMask((k % n) * CELL - HALF, Math.floor(k / n) * CELL - HALF) > 0.4 ? OCC.RED : o >= 1 && o <= 3 && urban((k % n) * CELL - HALF, Math.floor(k / n) * CELL - HALF) ? 6 : o; } this.oTex = tex(oc, THREE.RedFormat, THREE.UnsignedByteType, false); { const h = (k) => (oc[k] === 6 || oc[k] === 4 ? 1 : 0); for (let j = 2; j < m - 2; j++) for (let i = 2; i < n - 2; i++) { const k = j * n + i; let s = h(k) * 4 + (h(k - 1) + h(k + 1) + h(k - n) + h(k + n)) * 2 + h(k - n - 1) + h(k - n + 1) + h(k + n - 1) + h(k + n + 1); nr[k * 4 + 2] = s / 16 * 255; } this.nTex.needsUpdate = true; }
    for (let b = 0; b < GRID; b++) for (let a = 0; a < GX; a++) { let lo = 1e9, hi = -1e9; for (let j = 0; j <= 64; j += 4) for (let i = 0; i <= 64; i += 4) { const h = H[(b * 64 + j) * n + a * 64 + i]; lo = Math.min(lo, h); hi = Math.max(hi, h); } this.ranges[(b * GX + a) * 2] = lo; this.ranges[(b * GX + a) * 2 + 1] = hi; }
    this.u = { tH: { value: this.hTex }, tN: { value: this.nTex }, tO: { value: this.oTex }, tMow: { value: this.masks(w) } };
    const mat = lit({ roughness: 1 }, {
      u: this.u, vp: 'attribute vec3 aT; uniform sampler2D tH; varying float vSk;', vb: `vec2 gw = position.xz * aT.z + aT.xy; transformed = vec3( gw.x, texture2D( tH, ( ( gw + ${HALF}. ) / ${CELL}. + .5 ) / vec2( ${NX}., ${N}. ) ).r + position.y * aT.z * .045, gw.y );`,
      fp: `uniform sampler2D tN, tO, tMow; float gWetT;
vec3 triAlb( float l, vec3 p, vec3 n ) { vec3 b = pow( abs( n ), vec3( 4. ) ); b /= b.x + b.y + b.z; vec3 c = alb( l, p.zy ).rgb * b.x + alb( l, p.xy ).rgb * b.z; if ( b.y > .02 ) c += alb( l, p.xz ).rgb * b.y; return c; }`,
      fc: `vec2 tuv = ( ( vWPos.xz + ${HALF}. ) / ${CELL}. + .5 ) / vec2( ${NX}., ${N}. ); vec4 tn = texture2D( tN, tuv ); vec3 wn; wn.xz = tn.rg * 2. - 1.; wn.y = sqrt( max( .02, 1. - dot( wn.xz, wn.xz ) ) );
float oc = floor( texture2D( tO, tuv ).r * 255. + .5 ), dist = length( vWPos - cameraPosition ); vec4 ns = texture2D( uNoise, vWPos.xz * .0043 ), n2 = texture2D( uNoise, vWPos.xz * .031 ); vec2 p = vWPos.xz; { vec2 wq = ( texture2D( uNoise, p * .09 ).rg - .5 ) * 7. + ( texture2D( uNoise, p * .41 ).rg - .5 ) * 3.; float oq = floor( texture2D( tO, tuv + wq / vec2( ${NX * CELL}., ${N * CELL}. ) ).r * 255. + .5 ); if ( ( oc >= 8. || oq >= 8. ) && ( oc < 4. || oc >= 7. ) && ( oq < 4. || oq >= 7. ) ) oc = oq; }
float trim = 0.; if ( oc < 4. || oc == 5. || oc == 6. ) { float pv = tn.b; if ( pv > .5 ) { if ( oc != 6. ) oc = 6.; } else if ( oc == 6. ) oc = 5.; float pw = length( vec2( dFdx( pv ), dFdy( pv ) ) ) / max( length( vec2( length( dFdx( p ) ), length( dFdy( p ) ) ) ), 1e-5 ); trim = smoothstep( .3, .24, abs( pv - .5 ) / max( pw, .12 ) - .02 ) * step( .04, pv ) * step( pv, .96 ); }
float far = smoothstep( 25., 160., dist ); vec3 gr = mix( alb( 2., p * .31 ).rgb, alb( 2., p * .043 ).rgb, .35 + .5 * far ) * ( .5 + .42 * n2.r ); gr = mix( gr, gr * vec3( 1.25, 1.05, .62 ), smoothstep( .42, .7, ns.g ) ); gr *= mix( 1., .72, smoothstep( 60., 260., vWPos.y ) );
vec2 gn = ( nor( 2., p * .31 ).rg - .5 ) * .9; { /* 草地里混着落叶和秃斑；树下铺满枯叶和细枝。近处有真的草盖着，地面暗一些 */ float cn = texture2D( tMow, tuv ).g, bare = smoothstep( .52, .66, texture2D( uNoise, p * .017 + .5 ).r + ( n2.b - .5 ) * .3 ) * ( 1. - .6 * far ), lt = smoothstep( .3, .62, cn + ( n2.g - .5 ) * .7 ) * ( 1. - .45 * far );
  if ( bare > .01 ) { gr = mix( gr, alb( 28., p * .27 ).rgb * ( .55 + .5 * n2.r ), bare * .75 ); gn = mix( gn, ( nor( 28., p * .27 ).rg - .5 ) * 1.2, bare ); } if ( lt > .01 ) { gr = mix( gr, alb( 27., p * .33 ).rgb * ( .5 + .55 * n2.r ), lt * .85 ); gn = mix( gn, ( nor( 27., p * .33 ).rg - .5 ) * 1.6, lt ); } gr *= mix( .74, 1., smoothstep( 10., 40., dist ) ); }
float slope = 1. - wn.y, rk = smoothstep( .17, .33, slope + ( n2.g - .5 ) * .14 ), sd = smoothstep( 3.1, 1.9, vWPos.y + ( n2.r - .5 ) * 1.4 );
vec3 col = gr; float ro = .95; vec2 dn = gn;
if ( oc == 7. ) sd = 1.; if ( oc == 6. ) { vec3 q = alb( 7., p * .13 ).rgb * .3 * ( .8 + .4 * n2.r ); col = mix( q, alb( 0., p * .21 ).rgb * 1.6, step( .5, ns.b ) ); dn = ( nor( 0., p * .21 ).rg - .5 ) * .5; ro = .88; rk = 0.; }
if ( oc == 8. ) { vec2 r = vec2( p.x * .96 + p.y * .28, p.y * .96 - p.x * .28 ); float row = sin( r.y * 2.9 ) * .5 + .5, hs = fract( sin( dot( floor( vec2( r.x / 130., r.y / 95. ) ), vec2( 12.98, 78.2 ) ) ) * 4375.5 ); vec3 crop = hs < .35 ? vec3( .34, .26, .07 ) : hs < .7 ? vec3( .1, .17, .035 ) : vec3( .2, .13, .24 ) * .8; col = mix( alb( 5., p * .2 ).rgb, crop * ( .7 + .6 * n2.g ), mix( smoothstep( .25, .6, row ), .75, far ) ); dn = ( nor( 5., p * .2 ).rg - .5 ) * .8; }
if ( oc == 4. ) { vec2 p = wn.y < .6 ? vec2( vWPos.x + vWPos.z, vWPos.y ) : vWPos.xz; col = alb( 0., p * .16 ).rgb * 1.7 + alb( 7., p * .02 ).rgb * .02; dn = ( nor( 0., p * .16 ).rg - .5 ) * .4; ro = .86; rk = 0.; }
float red = step( 9.5, oc ) * step( oc, 10.5 ), ash = step( 10.5, oc ), lv = 0.;
if ( oc == 9. ) { sd = 0.; float mud = smoothstep( 1., .3, vWPos.y + ( n2.r - .5 ) * .8 ); col = mix( gr * vec3( .85, 1., .6 ), alb( 5., p * .17 ).rgb * vec3( .34, .33, .26 ), mud ); dn = mix( dn, ( nor( 5., p * .17 ).rg - .5 ) * .8, mud ); ro = mix( .95, .42, mud ); }
if ( red > 0. ) { col = alb( 4., p * .1 ).rgb * vec3( 1.02, .5, .29 ) * ( .7 + .45 * n2.r ) * ( .8 + .4 * ns.g ); dn = ( nor( 4., p * .1 ).rg - .5 ) * 1.3; float peb = smoothstep( .66, .74, texture2D( uNoise, p * .23 ).b ) * ( 1. - far ); col *= 1. - .4 * peb; }
if ( ash > 0. ) { float hv = distance( p, vec2( ${EMBER.x}., ${EMBER.z}. ) ); vec3 a = triAlb( 3., vWPos * .09, wn ); col = mix( vec3( .034, .031, .032 ), vec3( .13, .062, .042 ), smoothstep( .45, .7, ns.r ) ) * ( .35 + 1.7 * a.r ); dn = ( nor( 3., p * .11 ).rg - .5 ) * 1.6; ro = .93; rk = 0.;
  float pool = smoothstep( ${EMBER.lava + 9}., ${EMBER.lava - 8}., hv + ( n2.r - .5 ) * 14. ), v0 = abs( texture2D( uNoise, p * .011 + 7. ).g - .5 ), v1 = abs( texture2D( uNoise, p * .034 - uTime * .0016 ).r - .5 ), crust = smoothstep( .1, .012, v1 ) + .5 * smoothstep( .06, .0, abs( texture2D( uNoise, p * .083 + uTime * .002 ).b - .5 ) );
  lv = pool * ( .12 + crust * 1.15 ) + ( 1. - pool ) * smoothstep( .011, .002, v0 ) * smoothstep( .5, .62, texture2D( uNoise, p * .0031 + .37 ).b ) * smoothstep( 330., 190., hv ) * step( ${EMBER.rim}., hv ) * ( .35 + .65 * n2.g ); col = mix( col, vec3( .02, .012, .01 ), pool ); dn *= 1. - pool * .6; totalEmissiveRadiance += mix( vec3( .9, .07, .004 ), vec3( 4.2, 1.25, .16 ), smoothstep( .25, 1.1, lv ) ) * lv * ( .9 + .2 * sin( uTime * .7 + ns.r * 9. ) ) * mix( 1.5, .75, uNight ); }
if ( rk > .01 ) { vec3 r = triAlb( 3., vWPos * .06, wn ) * ( .4 + .45 * ns.r ) * mix( vec3( 1., .93, .84 ), vec3( .82, .88, .92 ), ns.b ) * ( .75 + .5 * texture2D( uNoise, vec2( vWPos.y * .05, ( p.x + p.y ) * .006 ) ).g ); float st = sin( vWPos.y * 1.15 + ns.r * 4. ) * .5 + .5; r = mix( r, r * mix( vec3( 1.5, .62, .36 ), vec3( 1.75, 1.02, .66 ), smoothstep( .35, .75, st ) ), red ); col = mix( col, r, rk ); dn = mix( dn, ( nor( 3., p * .085 ).rg - .5 ) * 1.3, rk ); ro = mix( ro, .85, rk ); }
if ( sd > .01 ) { vec3 s = alb( 4., p * .12 ).rgb * ( .85 + .25 * n2.r ); float wetS = smoothstep( 1.15, .25, vWPos.y ); s *= 1. - .45 * wetS; col = mix( col, s, sd * ( 1. - rk * .6 ) ); dn = mix( dn, ( nor( 4., p * .12 ).rg - .5 ) * .9, sd ); ro = mix( ro, mix( .95, .35, wetS ), sd ); }
if ( trim > 0. && sd < .5 && rk < .5 ) { col = mix( col, alb( 7., p * .4 ).rgb * .42 + .03, trim ); dn *= 1. - trim * .7; ro = mix( ro, .85, trim ); } dn *= 1. - .75 * far; float w = uWet * ( oc == 6. || oc == 4. ? 1. : .5 ); col *= 1. - .4 * w; ro = mix( ro, .45, w * .7 ); if ( oc == 6. || oc == 4. ) gReflect = uWet * .3 * smoothstep( .5, .62, ns.r + n2.g * .3 );
diffuseColor.rgb = col; gWetT = ro;`,
      fr: 'roughnessFactor = gWetT;', fn: 'normal = normalize( ( viewMatrix * vec4( normalize( vec3( wn.x + dn.x, wn.y, wn.z + dn.y ) ), 0. ) ).xyz );',
    });
    this.lods = [64, 32, 16, 8].map((q) => { const m = new THREE.Mesh(this.grid(q), mat); m.frustumCulled = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.geometry.instanceCount = 0; gfx.scene.add(m); return m; });
    this.pt = new THREE.Mesh(this.grid(16), mat); this.pt.frustumCulled = false; this.pt.matrixAutoUpdate = false; this.pt.layers.set(2); this.pt.receiveShadow = true; this.pt.geometry.instanceCount = 0; this.pk = ''; gfx.scene.add(this.pt); // 倒影专用：四周都要有地面，不管镜头看不看得见
    this.fr = new THREE.Frustum(); this.box = new THREE.Box3(); this.pm = new THREE.Matrix4(); this.water(gfx); this.blades = [...this.grass(gfx, 17, 15000, 1), ...this.grass(gfx, 62, 30000, 1.75)];
  }
  grid(q) { // 一格 128 米，四边带裙边遮缝
    const P = [], I = [], m = q + 3; for (let j = -1; j <= q + 1; j++) for (let i = -1; i <= q + 1; i++) { const s = i < 0 || j < 0 || i > q || j > q; P.push(clamp(i, 0, q) / q, s ? -1 : 0, clamp(j, 0, q) / q); }
    for (let j = 0; j < m - 1; j++) for (let i = 0; i < m - 1; i++) { const a = j * m + i; I.push(a, a + m, a + 1, a + 1, a + m, a + m + 1); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(P.length).fill(0).map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(I);
    g.setAttribute('aT', new THREE.InstancedBufferAttribute(new Float32Array(GX * GRID * 3), 3).setUsage(THREE.DynamicDrawUsage)); return g;
  }
  water(gfx) { // 海面网格以镜头为圆心，近处密、远处疏，一直铺到天边
    const NR = 120, NS = 176, P = [0, 0, 0], I = []; for (let i = 1; i <= NR; i++) { const r = 0.55 * i + 7950 * (i / NR) ** 6; for (let j = 0; j < NS; j++) { const a = (j + (i & 1) * 0.5) / NS * 6.2831853; P.push(Math.cos(a) * r, 0, Math.sin(a) * r); } } const id = (i, j) => (i ? 1 + (i - 1) * NS + (j + NS) % NS : 0);
    for (let j = 0; j < NS; j++) I.push(0, id(1, j + 1), id(1, j)); for (let i = 1; i < NR; i++) for (let j = 0; j < NS; j++) { const o = i & 1, a = id(i, j), b = id(i, j + 1), c = id(i + 1, j + o), d = id(i + 1, j + o + 1); I.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(P.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(I);
    const bed = `vec2 tuv = ( ( p + ${HALF}. ) / ${CELL}. + .5 ) / vec2( ${NX}., ${N}. ); float bed = all( lessThan( abs( tuv - .5 ), vec2( .499 ) ) ) ? texture2D( tH, tuv ).r : -38.;`;
    const mat = lit({ roughness: 0.07, metalness: 0, transparent: false, side: THREE.DoubleSide }, {
      u: this.u, vp: 'uniform sampler2D tH; uniform float uWt, uSea; varying float vH;\n' + WAVE_GLSL, vb: `vH = 0.; { vec4 w0 = modelMatrix * vec4( position, 1. ); vec2 p = w0.xz; ${bed} float kk = uSea * clamp( - bed / 7., 0., 1. ), dc = distance( w0.xyz, cameraPosition ); if ( kk > 0. && dc < 900. ) { vH = seaWave( p, uWt, kk, dc * .045 ).x * smoothstep( 900., 400., dc ); transformed.y += vH; } }`,
      fp: `uniform sampler2D tH; uniform float uWt, uSea; varying float vH; vec3 gWn; float gFoam;\n${WAVE_GLSL}\nfloat caus( vec2 p ) { float a = texture2D( uNoise, p * .11 + uTime * .013 ).a, b = texture2D( uNoise, p * .13 - uTime * .011 + .5 ).a; return pow( 1. - abs( a - b ) * 2.2, 5. ); }`,
      fc: `vec2 p = vWPos.xz; float dist = length( vWPos - cameraPosition ), fd = 1. / ( 1. + dist * .0035 ); vec2 a = texture2D( uNoise, p * .0117 + uTime * vec2( .0045, .0028 ) ).rg, b = texture2D( uNoise, p * .041 - uTime * vec2( .006, .009 ) ).gb, c = texture2D( uNoise, p * .17 + uTime * vec2( .021, -.013 ) ).rb, c2 = texture2D( uNoise, p * .52 + uTime * vec2( -.03, .043 ) ).gb;
${bed} float kk = uSea * clamp( - bed / 7., 0., 1. ), dep = max( 0., vWPos.y - bed ); vec3 wv = seaWave( p, uWt, kk, dist * .012 );
vec2 nn = ( a - .5 ) * .075 + ( b - .5 ) * .16 * fd + ( ( c - .5 ) * ( .13 + .12 * uRain ) + ( c2 - .5 ) * .09 ) * fd * fd; nn *= mix( 1., .5, smoothstep( 600., 3000., dist ) ) * mix( .6, 1., clamp( kk * 1.4, 0., 1. ) ); gWn = normalize( vec3( nn.x - wv.y, 1., nn.y - wv.z ) ); if ( ! gl_FrontFacing ) gWn = - gWn;
vec3 v = normalize( cameraPosition - vWPos ); float sunK = max( uSunDir.y, 0. );
/* 光在水里先丢红再丢绿；浅处能看到沙底和晃动的光斑 */
vec2 rp = p - v.xz / max( v.y, .25 ) * min( dep, 6. ) * .7 - gWn.xz * min( dep, 3. ) * 1.6; vec3 sand = alb( 4., rp * .12 ).rgb * ( .62 + 1.1 * caus( rp ) * sunK * ( 1. - uNight ) ) * .8, ab = exp( - ( dep * ( 1. + .6 / max( v.y, .3 ) ) ) * vec3( .62, .17, .13 ) );
vec3 deep = mix( vec3( .004, .034, .05 ), vec3( .02, .045, .05 ), uCloud * .6 ), mid = vec3( .01, .115, .13 ), wc = mix( mid, deep, 1. - exp( - dep * .09 ) ); wc = mix( wc, sand, ab );
wc += vec3( .012, .16, .13 ) * smoothstep( -.1, .75, vH + wv.x * .4 ) * ( .25 + pow( max( dot( - v, normalize( uSunDir + vec3( 0., .15, 0. ) ) ), 0. ), 3. ) * 1.6 ) * ( 1. - uNight );
float sw = sin( dep * 2.4 - uTime * 1.15 + a.r * 7. ) * .5 + .5, lace = smoothstep( .25, .75, c.r * .6 + c2.r * .6 ), fo = ( smoothstep( 1.5, .1, dep + ( b.x - .5 ) * 1.1 ) * smoothstep( .35, .95, sw + b.y * .4 ) + smoothstep( .32, .02, dep ) ) * ( .4 + .8 * lace );
float cr = smoothstep( .16, .42, length( wv.yz ) ) * smoothstep( .0, .5, wv.x ) * lace; fo = clamp( max( fo, max( cr * .85, smoothstep( .6, .8, b.x * .5 + a.g * .55 ) * lace * .5 * fd * smoothstep( .8, 1.8, uSea ) ) ), 0., 1. );
{ /* 苇荡：水面平静，没有浪花，水色发绿发褐 */ float mw = smoothstep( 90., 0., max( abs( p.x - 3275. ) - 440., abs( p.y - 1040. ) - 470. ) ); fo *= 1. - mw; wc = mix( wc, mix( vec3( .05, .055, .022 ), vec3( .012, .03, .018 ), smoothstep( .1, 1.6, dep ) ), mw * .85 ); }
gFoam = fo; diffuseColor.rgb = mix( wc * .62, vec3( .78 ), fo ); if ( ! gl_FrontFacing ) { /* 从水下往上看：头顶一圈透亮，斜看是一面镜子 */ float up = dot( - v, - gWn ); diffuseColor.rgb = vec3( .02, .08, .09 ); totalEmissiveRadiance += uDeepC * mix( vec3( 1.2 ), vec3( 9., 4.6, 4.2 ), smoothstep( .52, .78, up + ( c2.r - .5 ) * .25 ) ) + vec3( .5, .9, .85 ) * pow( max( dot( - v, uSunDir ) + ( c.r - .5 ) * .12, 0. ), 60. ) * 5. * ( 1. - uNight ); } gReflect = .9 * ( 1. - fo ) * ( gl_FrontFacing ? 1. : 0. );`,
      fr: 'roughnessFactor = mix( mix( .05, .24, smoothstep( 60., 1500., length( vWPos - cameraPosition ) ) ), .9, gFoam );', fn: 'normal = normalize( ( viewMatrix * vec4( gWn, 0. ) ).xyz );',
    }); mat.defines = { ...mat.defines, SEA: '' };
    this.sea = new THREE.Mesh(g, mat); this.sea.receiveShadow = true; this.sea.layers.enable(2); this.sea.frustumCulled = false; gfx.scene.add(this.sea);
    const q = this.w.spots.pond, pg = new THREE.PlaneGeometry(1, 1, 1, 1).rotateX(-Math.PI / 2), m = new THREE.Mesh(pg, mat); m.position.set(q.x, q.y, q.z); m.rotation.y = q.rot; m.scale.set(q.w, 1, q.d); m.receiveShadow = true; gfx.scene.add(m);
  }
  masks(w) { // 每 4 米一格：红 = 有人打理的草坪（公园里和房子周围，割得短），绿 = 头顶有树
    const q = 2, mw = NX / q | 0, mh = N / q | 0, M = new Float32Array(mw * mh), C = new Float32Array(mw * mh), out = new Uint8Array(mw * mh * 2); for (let j = 0; j < mh; j++) for (let i = 0; i < mw; i++) { let c = 0; for (let v = 0; v < q; v++) for (let u = 0; u < q; u++) { const o = w.occ[(j * q + v) * NX + i * q + u]; c += o === OCC.PARK ? 1 : o === OCC.BUILD || o === OCC.PAVE ? 0.5 : o === OCC.WALK ? 0.3 : 0; } M[j * mw + i] = Math.min(1, c); }
    const soft = (a, n) => { for (let k = 0; k < n; k++) for (const d of [1, mw]) { const o = a.slice(); for (let i = d; i < a.length - d; i++) a[i] = (o[i - d] + o[i] * 2 + o[i + d]) / 4; } }; soft(M, 6);
    for (const p of w.props) if (p.t === 'tree' && p.sp !== 2) { const x = (p.x + HALF) / CELL / q, z = (p.z + HALF) / CELL / q, R = p.k * (p.sp === 1 ? 3 : 4.6) / CELL / q + 0.6; for (let j = Math.max(0, Math.floor(z - R)); j <= z + R && j < mh; j++) for (let i = Math.max(0, Math.floor(x - R)); i <= x + R && i < mw; i++) { const d = Math.hypot(i + 0.5 - x, j + 0.5 - z); if (d < R) C[j * mw + i] = Math.max(C[j * mw + i], 1 - d / R * 0.6); } } soft(C, 1);
    for (let i = 0; i < M.length; i++) { out[i * 2] = M[i] * 255; out[i * 2 + 1] = Math.min(1, C[i]) * 255; } const t = new THREE.DataTexture(out, mw, mh, THREE.RGFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
  }
  grass(gfx, R, n, wide) { // 草丛贴着镜头循环摆放，位置全在着色器里算。近处一圈密，外面一圈疏而宽。图集八格：四种青草、枯草、三种野花（tools/leaf.py meadow）
    const P = [], U = [], I = [], X = wide > 1 ? 2 : 3; for (let k = 0; k < X; k++) { const a = k / X * Math.PI, c = Math.cos(a), s = Math.sin(a), o = (k - (X - 1) / 2) * 0.16, b = k * 6; for (const y of [0, 0.5, 1]) for (const x of [-0.5, 0.5]) { P.push(c * x - s * o, y, s * x + c * o); U.push(x + 0.5, y); } for (const q of [0, 2]) I.push(b + q, b + q + 1, b + q + 3, b + q, b + q + 3, b + q + 2); }
    const g = new THREE.InstancedBufferGeometry(), r = rng(R); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(P.length).fill(0).map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(U), 2)); g.setIndex(I);

    const mat = lit({ map: LEAF.meadow, alphaTest: 0.36, roughness: 0.75, side: THREE.DoubleSide }, {
      u: { ...this.u, uC: this.gc ||= { value: new THREE.Vector3() } }, vp: 'attribute vec4 aG; uniform sampler2D tH, tN, tMow; uniform vec3 uC; uniform sampler2D uNoise; uniform float uTime; uniform vec2 uWind; varying vec3 vG, vTn;',
      vn: `vec2 gb = aG.xy + floor( ( uC.xy - aG.xy + ${R}. ) / ${R * 2}. ) * ${R * 2}.; vec2 gt = ( ( gb + ${HALF}. ) / ${CELL}. + .5 ) / vec2( ${NX}., ${N}. ); vec4 gm = texture2D( tN, gt ); float ca = cos( aG.z ), sa = sin( aG.z ); vec2 gx = vec2( position.x * ca - position.z * sa, position.x * sa + position.z * ca ); objectNormal = normalize( vec3( ( gm.r * 2. - 1. ) + gx.x * .6, 1., ( gm.g * 2. - 1. ) + gx.y * .6 ) );`,
      vb: `float gy = texture2D( tH, gt ).r, gd = distance( vec3( gb.x, gy, gb.y ), cameraPosition ); vec4 n2 = texture2D( uNoise, gb * .031 ), n1 = texture2D( uNoise, gb * .0043 ); vec2 mk = texture2D( tMow, gt ).rg; float mw = smoothstep( .1, .45, mk.r ), h1 = fract( aG.w * 7.13 ), h2 = fract( aG.w * 31.7 ), tall = smoothstep( .36, .68, n2.r + ( n1.b - .5 ) * .5 ), fl = smoothstep( .56, .66, texture2D( uNoise, gb * .0137 + .2 ).b );
float ce = h1 < .45 ? 0. : h1 < .8 ? 1. : 2., hh = ce < 1.5 ? .3 : .46; if ( h1 > .55 && n1.g + ( h2 - .5 ) * .3 > .68 ) { ce = 4.; hh = .46; } if ( h2 > 1. - .075 * fl && tall > .25 ) { ce = h1 < .22 ? 5. : h1 < .44 ? 6. : 7.; hh = ce > 6.5 ? .46 : .24; }
float gs = mix( .5, 1.3, tall ) * ( .75 + .55 * aG.w ); if ( mw > .4 + .2 * h2 ) { ce = h1 > .985 ? 5. : 3.; hh = h1 > .985 ? .16 : .1; gs = .75 + .4 * aG.w; } gs *= mix( 1., .5, smoothstep( .4, .9, mk.g ) * step( h2, .7 ) ) * step( .8, gm.a ) * smoothstep( ${R}., ${(R * 0.7).toFixed(1)}, gd )${wide > 1 ? ' * smoothstep( 9., 15., gd )' : ''};
float wv = ( texture2D( uNoise, gb * .012 + uTime * .035 * uWind ).g - .4 ) * 1.5, gh = hh * gs, yb = position.y * position.y, gsz = .6 * ${wide.toFixed(2)} * mix( 1., gs, .6 ); transformed = vec3( gb.x + gx.x * gsz + uWind.x * wv * yb * gh * .7, gy + position.y * gh * ${wide > 1 ? '1.15' : '1.'} - .015, gb.y + gx.y * gsz + uWind.y * wv * yb * gh * .7 ); if ( gs < .12 ) transformed.y = -999.;
vMapUv = ( vec2( mod( ce, 4. ), floor( ce / 4. ) ) + vec2( .01, .012 ) + vec2( .98, .95 ) * uv ) / vec2( 4., 2. ); vG = vec3( position.y * mix( .75, 1.15, tall ), ce, aG.w ); vTn = vec3( .118, .152, .046 ) * ( .5 + .42 * n2.r ) * mix( vec3( 1. ), vec3( 1.25, 1.05, .62 ), smoothstep( .42, .7, n1.g ) );`,
      fp: 'varying vec3 vG, vTn; float gThru = 0.;', fc: 'diffuseColor = texture2D( map, vMapUv, -.8 ); { float own = clamp( smoothstep( .0, .05, diffuseColor.r - diffuseColor.g * 1.02 ) + step( 3.5, vG.y ) * step( vG.y, 4.5 ) * .6, 0., 1. ); vec3 gc = diffuseColor.rgb / vec3( .070, .080, .022 ) * vTn; diffuseColor.rgb = mix( mix( gc, vTn * dot( gc, vec3( 3.2 ) ), .45 ), diffuseColor.rgb * 1.5, own ) * ( .5 + .85 * vG.x ) * ( .85 + .3 * vG.z ); }', fn: 'normal = normalize( vNormal );' + GLOW, fo: THRU,
    });
    // 切成小块，看不见的、没有草的块整块不画
    const T = wide > 1 ? 6 : 3, S = R * 2 / T, c = Math.round(n / T / T), out = []; for (let v = 0; v < T; v++) for (let u = 0; u < T; u++) {
      const a = new Float32Array(c * 4); for (let i = 0; i < c; i++) { a[i * 4] = (u + r()) * S; a[i * 4 + 1] = (v + r()) * S; a[i * 4 + 2] = r() * 6.283; a[i * 4 + 3] = r(); }
      const q = new THREE.InstancedBufferGeometry(); for (const k in g.attributes) q.setAttribute(k, g.attributes[k]); q.setIndex(g.index); q.setAttribute('aG', new THREE.InstancedBufferAttribute(a, 4)); q.instanceCount = c;
      const m = new THREE.Mesh(q, mat); m.frustumCulled = false; m.receiveShadow = true; m.userData = { n: c, x: u * S, z: v * S, S, R }; gfx.scene.add(m); out.push(m);
    }
    return out;
  }
  around(x, z) { const a = clamp(Math.floor((x + HALF) / CH), 0, GX - 1), b = clamp(Math.floor((z + HALF) / CH), 0, GRID - 1), k = a + ',' + b; if (k === this.pk) return; this.pk = k; const t = this.pt.geometry.attributes.aT; let n = 0; for (let j = b - 3; j <= b + 3; j++) for (let i = a - 3; i <= a + 3; i++) if (i >= 0 && j >= 0 && i < GX && j < GRID) t.array.set([i * CH - HALF, j * CH - HALF, CH], n++ * 3); this.pt.geometry.instanceCount = n; t.needsUpdate = true; }
  grassy({ x, z, S, R }, c) { // 这一块草跟着镜头循环，边上可能分成两半，每一半各看一次
    const W = R * 2, wrap = (p, o) => o + Math.floor((p - o + R) / W) * W, X0 = wrap(c.x, x), X1 = wrap(c.x, x + S) - S, Z0 = wrap(c.z, z), Z1 = wrap(c.z, z + S) - S;
    for (const X of X0 === X1 ? [X0] : [X0, X1]) for (const Z of Z0 === Z1 ? [Z0] : [Z0, Z1]) {
      const dx = Math.max(X - c.x, 0, c.x - X - S), dz = Math.max(Z - c.z, 0, c.z - Z - S); if (dx * dx + dz * dz > R * R) continue;
      let any = false, lo = 1e9, hi = -1e9; for (let j = Math.floor((Z + HALF) / 8); j <= (Z + S + HALF) / 8; j++) for (let i = Math.floor((X + HALF) / 8); i <= (X + S + HALF) / 8; i++) { if (this.lawn[j * this.gw + i]) any = true; const h = this.hAt(i * 8 - HALF + 4, j * 8 - HALF + 4); lo = Math.min(lo, h); hi = Math.max(hi, h); }
      if (!any) continue; this.box.min.set(X - 1, lo - 4, Z - 1); this.box.max.set(X + S + 1, hi + 5, Z + S + 1); if (this.fr.intersectsBox(this.box)) return true;
    }
    return false;
  }
  update(cam, quality) {
    this.fr.setFromProjectionMatrix(this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const c = cam.position, cnt = [0, 0, 0, 0], k = quality === 0 ? 0.6 : 1;
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GX; i++) {
      const x = i * CH - HALF, z = j * CH - HALF, lo = this.ranges[(j * GX + i) * 2], hi = this.ranges[(j * GX + i) * 2 + 1]; if (hi < -1.5 && !G.uUnder.value) continue; this.box.min.set(x, lo - 3, z); this.box.max.set(x + CH, hi + 1, z + CH); if (!this.fr.intersectsBox(this.box) || G.uUnder.value && this.box.distanceToPoint(c) > 170) continue;
      const d = this.box.distanceToPoint(c), l = d < 110 * k ? 0 : d < 380 * k ? 1 : d < 1000 * k ? 2 : 3, a = this.lods[l].geometry.attributes.aT; a.array.set([x, z, CH], cnt[l] * 3); cnt[l]++;
    }
    this.lods.forEach((m, l) => { m.geometry.instanceCount = cnt[l]; m.visible = cnt[l] > 0; const a = m.geometry.attributes.aT; a.clearUpdateRanges(); a.addUpdateRange(0, cnt[l] * 3); a.needsUpdate = true; });
    this.gc.value.set(c.x, c.z, 0); const h = c.y - this.hAt(c.x, c.z); for (const m of this.blades) { m.visible = h < 40 && this.grassy(m.userData, c); m.geometry.instanceCount = Math.round(m.userData.n * [0.35, 0.7, 1][quality]); } this.sea.position.set(Math.round(c.x), 0, Math.round(c.z));
  }
  hAt(x, z) { const i = clamp(Math.round((x + HALF) / CELL), 0, NX - 1), j = clamp(Math.round((z + HALF) / CELL), 0, N - 1); return this.w.H[j * NX + i]; }
}
