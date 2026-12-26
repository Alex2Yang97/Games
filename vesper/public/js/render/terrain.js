// 地形、海面和草。地形网格放在显存里反复使用，高度由显卡从贴图读取，走到哪里都不需要生成网格。
import * as THREE from 'three';
import { G, lit, raw, GLOBALS } from './gfx.js';
import { N, HALF, SIZE, OCC, CELL, urban } from '../sim/world.js';
import { clamp, noise } from '../sim/rng.js';

const CH = 128, GRID = SIZE / CH;
export class Terrain {
  constructor(gfx, w) {
    this.w = w; const H = w.H, n = N, half = new Uint16Array(n * n), nr = new Uint8Array(n * n * 4), occ = w.occ, F = THREE.DataUtils.toHalfFloat; this.ranges = new Float32Array(GRID * GRID * 2);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, o = occ[k], drop = o === OCC.ROAD || o === OCC.WALK ? 0.55 : 0; half[k] = F(H[k] - drop); // 路面下压，避免地形穿出路面
      const nx = H[k - (i ? 1 : 0)] - H[k + (i < n - 1 ? 1 : 0)], nz = H[k - (j ? n : 0)] - H[k + (j < n - 1 ? n : 0)], l = Math.hypot(nx, 2 * CELL, nz); nr[k * 4] = (nx / l * 0.5 + 0.5) * 255; nr[k * 4 + 1] = (nz / l * 0.5 + 0.5) * 255;
      nr[k * 4 + 2] = o * 28; let g = o === OCC.PARK ? 255 : o === OCC.FREE ? 225 : 0; if (g && (H[k] < 3 || nx * nx + nz * nz > 18)) g = 0; nr[k * 4 + 3] = g;
    }
    const tex = (d, f, t, lin) => { const x = new THREE.DataTexture(d, n, n, f, t); x.magFilter = x.minFilter = lin ? THREE.LinearFilter : THREE.NearestFilter; x.needsUpdate = true; return x; };
    this.hTex = tex(half, THREE.RedFormat, THREE.HalfFloatType, true); this.nTex = tex(nr, THREE.RGBAFormat, THREE.UnsignedByteType, true);
    const ring = [1, -1, n, -n, n + 1, n - 1, 1 - n, -1 - n, 2, -2, 2 * n, -2 * n], oc = new Uint8Array(n * n); for (let k = 0; k < n * n; k++) { let o = occ[k]; if (o === OCC.ROAD || o === OCC.WALK) { const i = k % n, j = (k - i) / n; if (i > 1 && j > 1 && i < n - 2 && j < n - 2) for (const d of ring) { const q = occ[k + d]; if (q === OCC.FREE || q === OCC.PARK || q === OCC.SAND || q === OCC.FARM) { o = q; break; } } } /* 路边的格子跟旁边的草地或沙地同色，不然会露出锯齿 */ oc[k] = o >= 1 && o <= 3 && urban((k % n) * CELL - HALF, Math.floor(k / n) * CELL - HALF) ? 6 : o; } this.oTex = tex(oc, THREE.RedFormat, THREE.UnsignedByteType, false);
    for (let b = 0; b < GRID; b++) for (let a = 0; a < GRID; a++) { let lo = 1e9, hi = -1e9; for (let j = 0; j <= 64; j += 4) for (let i = 0; i <= 64; i += 4) { const h = H[(b * 64 + j) * n + a * 64 + i]; lo = Math.min(lo, h); hi = Math.max(hi, h); } this.ranges[(b * GRID + a) * 2] = lo; this.ranges[(b * GRID + a) * 2 + 1] = hi; }
    this.u = { tH: { value: this.hTex }, tN: { value: this.nTex }, tO: { value: this.oTex } };
    const mat = lit({ roughness: 1 }, {
      u: this.u, vp: 'attribute vec3 aT; uniform sampler2D tH; varying float vSk;', vb: `vec2 gw = position.xz * aT.z + aT.xy; transformed = vec3( gw.x, texture2D( tH, ( ( gw + ${HALF}. ) / ${CELL}. + .5 ) / ${N}. ).r + position.y * aT.z * .045, gw.y );`,
      fp: `uniform sampler2D tN, tO; float gWetT;
vec3 triAlb( float l, vec3 p, vec3 n ) { vec3 b = pow( abs( n ), vec3( 4. ) ); b /= b.x + b.y + b.z; vec3 c = alb( l, p.zy ).rgb * b.x + alb( l, p.xy ).rgb * b.z; if ( b.y > .02 ) c += alb( l, p.xz ).rgb * b.y; return c; }`,
      fc: `vec2 tuv = ( ( vWPos.xz + ${HALF}. ) / ${CELL}. + .5 ) / ${N}.; vec4 tn = texture2D( tN, tuv ); vec3 wn; wn.xz = tn.rg * 2. - 1.; wn.y = sqrt( max( .02, 1. - dot( wn.xz, wn.xz ) ) );
float oc = floor( texture2D( tO, tuv ).r * 255. + .5 ), dist = length( vWPos - cameraPosition ); vec4 ns = texture2D( uNoise, vWPos.xz * .0043 ), n2 = texture2D( uNoise, vWPos.xz * .031 ); vec2 p = vWPos.xz; { vec2 wq = ( texture2D( uNoise, p * .09 ).rg - .5 ) * 7. + ( texture2D( uNoise, p * .41 ).rg - .5 ) * 3.; float oq = floor( texture2D( tO, tuv + wq / 4098. ).r * 255. + .5 ); if ( oq < 4. && ( oc == 8. || oq == 8. ) || oc == 8. && oq == 7. || oq == 8. && ( oc < 4. || oc == 7. ) ) oc = oq; }
float far = smoothstep( 25., 160., dist ); vec3 gr = mix( alb( 2., p * .31 ).rgb, alb( 2., p * .043 ).rgb, .35 + .5 * far ) * ( .5 + .42 * n2.r ); gr = mix( gr, gr * vec3( 1.25, 1.05, .62 ), smoothstep( .42, .7, ns.g ) ); gr *= mix( 1., .72, smoothstep( 60., 260., vWPos.y ) );
float slope = 1. - wn.y, rk = smoothstep( .17, .33, slope + ( n2.g - .5 ) * .14 ), sd = smoothstep( 3.1, 1.9, vWPos.y + ( n2.r - .5 ) * 1.4 );
vec3 col = gr; float ro = .95; vec2 dn = ( nor( 2., p * .31 ).rg - .5 ) * .9;
if ( oc == 7. ) sd = 1.; if ( oc == 6. ) { vec3 q = alb( 7., p * .13 ).rgb * .3 * ( .8 + .4 * n2.r ); col = mix( q, alb( 0., p * .21 ).rgb * 1.6, step( .5, ns.b ) ); dn = ( nor( 0., p * .21 ).rg - .5 ) * .5; ro = .88; rk = 0.; }
if ( oc == 8. ) { vec2 r = vec2( p.x * .96 + p.y * .28, p.y * .96 - p.x * .28 ); float row = sin( r.y * 2.9 ) * .5 + .5, hs = fract( sin( dot( floor( vec2( r.x / 130., r.y / 95. ) ), vec2( 12.98, 78.2 ) ) ) * 4375.5 ); vec3 crop = hs < .35 ? vec3( .34, .26, .07 ) : hs < .7 ? vec3( .1, .17, .035 ) : vec3( .2, .13, .24 ) * .8; col = mix( alb( 5., p * .2 ).rgb, crop * ( .7 + .6 * n2.g ), mix( smoothstep( .25, .6, row ), .75, far ) ); dn = ( nor( 5., p * .2 ).rg - .5 ) * .8; }
if ( oc == 4. ) { col = alb( 0., p * .16 ).rgb * 1.7 + alb( 7., p * .02 ).rgb * .02; dn = ( nor( 0., p * .16 ).rg - .5 ) * .4; ro = .86; rk = 0.; }
if ( rk > .01 ) { vec3 r = triAlb( 3., vWPos * .06, wn ) * ( .4 + .45 * ns.r ) * mix( vec3( 1., .93, .84 ), vec3( .82, .88, .92 ), ns.b ) * ( .75 + .5 * texture2D( uNoise, vec2( vWPos.y * .05, ( p.x + p.y ) * .006 ) ).g ); col = mix( col, r, rk ); dn = mix( dn, ( nor( 3., p * .085 ).rg - .5 ) * 1.3, rk ); ro = mix( ro, .85, rk ); }
if ( sd > .01 ) { vec3 s = alb( 4., p * .12 ).rgb * ( .85 + .25 * n2.r ); float wetS = smoothstep( 1.15, .25, vWPos.y ); s *= 1. - .45 * wetS; col = mix( col, s, sd * ( 1. - rk * .6 ) ); dn = mix( dn, ( nor( 4., p * .12 ).rg - .5 ) * .9, sd ); ro = mix( ro, mix( .95, .35, wetS ), sd ); }
dn *= 1. - .75 * far; float w = uWet * ( oc == 6. || oc == 4. ? 1. : .5 ); col *= 1. - .4 * w; ro = mix( ro, .45, w * .7 ); if ( oc == 6. || oc == 4. ) gReflect = uWet * .3 * smoothstep( .5, .62, ns.r + n2.g * .3 );
diffuseColor.rgb = col; gWetT = ro;`,
      fr: 'roughnessFactor = gWetT;', fn: 'normal = normalize( ( viewMatrix * vec4( normalize( vec3( wn.x + dn.x, wn.y, wn.z + dn.y ) ), 0. ) ).xyz );',
    });
    this.lods = [64, 32, 16, 8].map((q) => { const m = new THREE.Mesh(this.grid(q), mat); m.frustumCulled = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.geometry.instanceCount = 0; gfx.scene.add(m); return m; });
    this.fr = new THREE.Frustum(); this.box = new THREE.Box3(); this.pm = new THREE.Matrix4(); this.water(gfx); this.grass(gfx);
  }
  grid(q) { // 一格 128 米，四边带裙边遮缝
    const P = [], I = [], m = q + 3; for (let j = -1; j <= q + 1; j++) for (let i = -1; i <= q + 1; i++) { const s = i < 0 || j < 0 || i > q || j > q; P.push(clamp(i, 0, q) / q, s ? -1 : 0, clamp(j, 0, q) / q); }
    for (let j = 0; j < m - 1; j++) for (let i = 0; i < m - 1; i++) { const a = j * m + i; I.push(a, a + m, a + 1, a + 1, a + m, a + m + 1); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(P.length).fill(0).map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(I);
    g.setAttribute('aT', new THREE.InstancedBufferAttribute(new Float32Array(GRID * GRID * 3), 3).setUsage(THREE.DynamicDrawUsage)); return g;
  }
  water(gfx) {
    const g = new THREE.PlaneGeometry(1, 1, 1, 1).rotateX(-Math.PI / 2), mat = lit({ roughness: 0.07, metalness: 0, transparent: false }, {
      u: this.u, fp: 'uniform sampler2D tH; vec3 gWn; float gFoam;',
      fc: `vec2 p = vWPos.xz; float dist = length( vWPos - cameraPosition ), fd = 1. / ( 1. + dist * .0035 ); vec2 a = texture2D( uNoise, p * .0117 + uTime * vec2( .0045, .0028 ) ).rg, b = texture2D( uNoise, p * .041 - uTime * vec2( .006, .009 ) ).gb, c = texture2D( uNoise, p * .17 + uTime * vec2( .021, -.013 ) ).rb;
vec2 e = vec2( .35, 0. ); vec2 nn = ( a - .5 ) * .075 + ( b - .5 ) * .2 * fd + ( c - .5 ) * ( .13 + .12 * uRain ) * fd * fd; nn *= mix( 1., .5, smoothstep( 600., 3000., dist ) ); gWn = normalize( vec3( nn.x, 1., nn.y ) );
vec2 tuv = ( ( p + ${HALF}. ) / ${CELL}. + .5 ) / ${N}.; float bed = all( lessThan( abs( tuv - .5 ), vec2( .499 ) ) ) ? texture2D( tH, tuv ).r : -38., dep = max( 0., vWPos.y - bed ); vec3 v = normalize( cameraPosition - vWPos );
vec3 deep = vec3( .004, .03, .046 ), mid = vec3( .012, .12, .135 ), shal = vec3( .2, .36, .3 ); vec3 wc = mix( shal, mid, 1. - exp( - dep * .55 ) ); wc = mix( wc, deep, 1. - exp( - dep * .085 ) );
float sw = sin( dep * 2.4 - uTime * 1.15 + a.r * 7. ) * .5 + .5, fo = smoothstep( 1.5, .1, dep + ( b.x - .5 ) * 1.1 ) * smoothstep( .35, .95, sw + b.y * .4 ) + smoothstep( .32, .02, dep ); fo = clamp( fo * ( .5 + c.r ), 0., 1. ); fo = max( fo, smoothstep( .66, .8, b.x * .5 + a.g * .55 ) * .3 * fd * smoothstep( 5., 12., dep ) );
gFoam = fo; diffuseColor.rgb = mix( wc * .5, vec3( .75 ), fo ); gReflect = .9 * ( 1. - fo );`,
      fr: 'roughnessFactor = mix( mix( .06, .2, smoothstep( 100., 1500., length( vWPos - cameraPosition ) ) ), .9, gFoam );', fn: 'normal = normalize( ( viewMatrix * vec4( gWn, 0. ) ).xyz );',
    });
    this.sea = new THREE.Mesh(g, mat); this.sea.scale.set(16000, 1, 16000); this.sea.receiveShadow = true; this.sea.frustumCulled = false; gfx.scene.add(this.sea);
    const p = this.w.spots.pond, m = new THREE.Mesh(g, mat); m.position.set(p.x, p.y, p.z); m.rotation.y = p.rot; m.scale.set(p.w, 1, p.d); m.receiveShadow = true; gfx.scene.add(m);
  }
  grass(gfx) { // 草叶贴着镜头循环摆放，位置全在着色器里算
    const n = 46000, R = 46, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -0.62, 0.55, 0, 0.62, 0.55, 0, 0, 1, 0]), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3)); g.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]);
    const a = new Float32Array(n * 4); for (let i = 0; i < n; i++) { a[i * 4] = Math.random() * R * 2; a[i * 4 + 1] = Math.random() * R * 2; a[i * 4 + 2] = Math.random() * 6.283; a[i * 4 + 3] = Math.random(); } g.setAttribute('aG', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n; this.grassN = n;
    const mat = lit({ roughness: 0.75, side: THREE.DoubleSide }, {
      u: { ...this.u, uC: this.gc = { value: new THREE.Vector3() } }, vp: 'attribute vec4 aG; uniform sampler2D tH, tN; uniform vec3 uC; uniform sampler2D uNoise; uniform float uTime; uniform vec2 uWind; varying vec3 vG;',
      vn: `vec2 gb = aG.xy + floor( ( uC.xy - aG.xy + ${R}. ) / ${R * 2}. ) * ${R * 2}.; vec2 gt = ( ( gb + ${HALF}. ) / ${CELL}. + .5 ) / ${N}.; vec4 gm = texture2D( tN, gt ); objectNormal = normalize( vec3( ( gm.r * 2. - 1. ) * .8 + cos( aG.z ) * .25, 1., ( gm.g * 2. - 1. ) * .8 + sin( aG.z ) * .25 ) );`,
      vb: `float gy = texture2D( tH, gt ).r, gd = distance( vec3( gb.x, gy, gb.y ), cameraPosition ), gns = texture2D( uNoise, gb * .031 ).r; float gh = ( .2 + .42 * aG.w ) * smoothstep( .8, .86, gm.a ) * smoothstep( ${R}., ${(R * 0.6).toFixed(1)}, gd ) * ( .4 + 1.1 * gns ); float gw = .012 + .011 * smoothstep( 6., 34., gd ); vec2 gs = vec2( cos( aG.z ), sin( aG.z ) ); float wv = ( texture2D( uNoise, gb * .012 + uTime * .035 * uWind ).g - .4 ) * 1.5; float yb = position.y * position.y;
transformed = vec3( gb.x + gs.x * position.x * gw + ( uWind.x * wv + gs.y * .5 ) * yb * gh * .75, gy + position.y * gh - .02, gb.y + gs.y * position.x * gw + ( uWind.y * wv - gs.x * .5 ) * yb * gh * .75 ); if ( gh < .03 ) transformed.y = -999.; vG = vec3( position.y, gns, aG.w );`,
      fp: 'varying vec3 vG;', fc: 'vec3 g0 = mix( vec3( .03, .062, .013 ), vec3( .17, .25, .06 ), vG.x ); diffuseColor.rgb = mix( g0, g0 * vec3( 1.7, 1.25, .7 ), smoothstep( .45, .8, vG.y + vG.z * .2 ) ) * ( .8 + .4 * vG.z );', fn: 'normal = normalize( vNormal );',
    });
    this.blades = new THREE.Mesh(g, mat); this.blades.frustumCulled = false; this.blades.receiveShadow = true; gfx.scene.add(this.blades);
  }
  update(cam, quality) {
    this.fr.setFromProjectionMatrix(this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const c = cam.position, cnt = [0, 0, 0, 0], k = quality === 0 ? 0.6 : 1;
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
      const x = i * CH - HALF, z = j * CH - HALF, lo = this.ranges[(j * GRID + i) * 2], hi = this.ranges[(j * GRID + i) * 2 + 1]; if (hi < -1.5) continue; this.box.min.set(x, lo - 3, z); this.box.max.set(x + CH, hi + 1, z + CH); if (!this.fr.intersectsBox(this.box)) continue;
      const d = this.box.distanceToPoint(c), l = d < 110 * k ? 0 : d < 380 * k ? 1 : d < 1000 * k ? 2 : 3, a = this.lods[l].geometry.attributes.aT; a.array.set([x, z, CH], cnt[l] * 3); cnt[l]++;
    }
    this.lods.forEach((m, l) => { m.geometry.instanceCount = cnt[l]; m.visible = cnt[l] > 0; const a = m.geometry.attributes.aT; a.clearUpdateRanges(); a.addUpdateRange(0, cnt[l] * 3); a.needsUpdate = true; });
    this.gc.value.set(c.x, c.z, 0); const h = c.y - this.hAt(c.x, c.z); this.blades.visible = h < 40; this.blades.geometry.instanceCount = this.grassN * [0.35, 0.7, 1][quality]; this.sea.position.set(Math.round(c.x / 50) * 50, 0, Math.round(c.z / 50) * 50);
  }
  hAt(x, z) { const i = clamp(Math.round((x + HALF) / CELL), 0, N - 1), j = clamp(Math.round((z + HALF) / CELL), 0, N - 1); return this.w.H[j * N + i]; }
}
