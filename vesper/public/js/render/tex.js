// 启动时用显卡画出所有无缝材质贴图，不需要下载任何图片。
import * as THREE from 'three';
import { G, Pass } from './gfx.js';
export const T = { ASPHALT: 0, PAVING: 1, GRASS: 2, ROCK: 3, SAND: 4, DIRT: 5, BRICK: 6, PLASTER: 7, ROOF: 8, TILE: 9, METAL: 10, COBBLE: 11 };
const NOISE = /* glsl */`
float h2( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * .1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
vec2 h22( vec2 p ) { return vec2( h2( p ), h2( p + 71.7 ) ); }
float vn( vec2 p, float per ) { vec2 i = floor( p ), f = fract( p ); f = f * f * f * ( f * ( f * 6. - 15. ) + 10. ); return mix( mix( h2( mod( i, per ) ), h2( mod( i + vec2( 1., 0. ), per ) ), f.x ), mix( h2( mod( i + vec2( 0., 1. ), per ) ), h2( mod( i + 1., per ) ), f.x ), f.y ); }
float fb( vec2 uv, float per, int o ) { float s = 0., a = .5, n = 0.; for ( int i = 0; i < o; i ++ ) { s += a * vn( uv * per + float( i ) * 13.7 * 0., per ); n += a; a *= .5; per *= 2.; } return s / n; }
vec3 vor( vec2 uv, float per ) { vec2 p = uv * per, i = floor( p ), f = fract( p ); float d1 = 9., d2 = 9., id = 0.; for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) { vec2 g = vec2( x, y ), o = h22( mod( i + g, per ) ); float d = length( g + o - f ); if ( d < d1 ) { d2 = d1; d1 = d; id = h2( mod( i + g, per ) + 5. ); } else if ( d < d2 ) d2 = d; } return vec3( d1, d2, id ); }
`;
// 每种材质返回 颜色 + 高度
const SURF = /* glsl */`
vec4 surf( int k, vec2 uv, out float ro ) {
  float n = fb( uv, 4., 6 ), m = fb( uv.yx, 16., 5 ), g = h2( floor( uv * 1024. ) ); vec3 c; float h = n; ro = .9;
  if ( k == 0 ) { vec3 v = vor( uv, 150. ); c = mix( vec3( .064, .066, .071 ), vec3( .135, .133, .13 ), v.z * v.z ) * ( .72 + .5 * n ); h = ( 1. - v.x ) * .45 + m * .3; float cr = smoothstep( .012, .0, abs( fb( uv, 5., 6 ) - .5 ) ) * smoothstep( .6, .75, fb( uv + .37, 3., 3 ) ); c *= 1. - cr * .4; h -= cr * .5; ro = .82 + .12 * v.z; }
  else if ( k == 1 ) { vec2 p = uv * vec2( 4., 8. ); p.x += .5 * mod( floor( p.y ), 2. ); vec2 i = floor( p ), f = fract( p ); i.x = mod( i.x, 4. ); float e = min( min( f.x, 1. - f.x ) * 2., min( f.y, 1. - f.y ) ), j = smoothstep( .012, .035, e ); c = mix( vec3( .22, .215, .205 ), vec3( .37, .36, .34 ), h2( i ) ) * ( .74 + .5 * n ) * ( .86 + .26 * m ); c = mix( vec3( .1 ), c, j ); h = j * .75 + m * .18; ro = .84; }
  else if ( k == 2 ) { float b = fb( uv * vec2( 1., 1. ), 64., 3 ); vec3 v = vor( uv, 46. ); c = mix( vec3( .045, .085, .018 ), vec3( .14, .2, .05 ), b ); c = mix( c, vec3( .24, .22, .08 ), smoothstep( .55, .85, n ) * .55 ); c *= .7 + .5 * v.x; h = b * .8 + v.x * .3; ro = .95; }
  else if ( k == 3 ) { vec3 v = vor( uv + .06 * vec2( n, m ), 7. ), w = vor( uv + .03 * n, 23. ); float l = fb( uv * vec2( 1., 3. ), 8., 5 ); c = mix( vec3( .17, .155, .14 ), vec3( .37, .34, .3 ), l ) * ( .7 + .5 * v.z ); float e = smoothstep( 0., .1, v.y - v.x ); h = l * .4 + e * .35 + w.z * .25; c *= .55 + .45 * e; ro = .88; }
  else if ( k == 4 ) { float r = sin( ( uv.y * 22. + 1.6 * fb( uv, 3., 3 ) ) * 6.2832 ) * .5 + .5; c = mix( vec3( .52, .43, .29 ), vec3( .7, .6, .43 ), n * .7 + r * .12 + g * .2 ); h = r * .4 + m * .35; ro = .95; }
  else if ( k == 5 ) { vec3 v = vor( uv, 30. ); c = mix( vec3( .15, .1, .06 ), vec3( .29, .21, .13 ), n ) * ( .75 + .5 * v.z ); h = m * .6 + v.x * .4; ro = .96; }
  else if ( k == 6 ) { vec2 p = uv * vec2( 8., 24. ); p.x += .5 * mod( floor( p.y ), 2. ); vec2 i = floor( p ), f = fract( p ); i.x = mod( i.x, 8. ); float j = smoothstep( .02, .05, min( f.x, 1. - f.x ) ) * smoothstep( .06, .15, min( f.y, 1. - f.y ) ), q = h2( i ); c = mix( vec3( .62 ), vec3( .8 + .5 * q, .8 + .42 * q, .8 + .38 * q ) * ( .8 + .4 * m ), j ); h = j * .8 + m * .2; ro = .9; }
  else if ( k == 7 ) { c = vec3( .86 + .22 * n ) * ( .93 + .14 * m ); float s = smoothstep( .62, .9, fb( uv * vec2( 6., 1. ), 4., 5 ) ); c *= 1. - s * .16; h = m * .5 + n * .3; ro = .88; }
  else if ( k == 8 ) { vec3 v = vor( uv, 90. ); c = mix( vec3( .2 ), vec3( .42, .41, .39 ), v.z ) * ( .7 + .55 * n ); h = 1. - v.x; ro = .95; }
  else if ( k == 9 ) { vec2 p = uv * vec2( 12., 10. ); vec2 i = floor( p ), f = fract( p ); float r = sqrt( max( 0., 1. - pow( f.x * 2. - 1., 2. ) ) ); c = vec3( .75 + .4 * h2( i ) ) * ( .5 + .5 * r ) * ( .7 + .3 * smoothstep( 0., .25, f.y ) ) * ( .85 + .3 * m ); h = r * .7 + ( 1. - f.y ) * .3; ro = .78; }
  else if ( k == 10 ) { float r = .5 + .5 * sin( uv.x * 32. * 6.2832 ); c = vec3( .8 + .16 * r ) * ( .9 + .16 * n ); float s = smoothstep( .6, .8, fb( uv * vec2( 3., 1. ), 4., 5 ) ); c = mix( c, vec3( .55, .36, .24 ), s * .5 ); h = r; ro = .55 + .3 * s; }
  else { vec3 v = vor( uv, 26. ); float e = smoothstep( .02, .22, v.y - v.x ); c = mix( vec3( .07 ), mix( vec3( .2, .2, .21 ), vec3( .36, .34, .32 ), v.z ) * ( .8 + .4 * m ), e ); h = e * .8 + m * .15; ro = .68; }
  return vec4( c, h );
}`;
export function buildTextures(r) {
  const n = 12, S = 1024, opt = { depth: n, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: Math.min(8, r.capabilities.getMaxAnisotropy()) };
  const mk = () => { const t = new THREE.WebGLArrayRenderTarget(S, S, n, opt); Object.assign(t.texture, { minFilter: opt.minFilter, wrapS: opt.wrapS, wrapT: opt.wrapT, anisotropy: opt.anisotropy }); return t; };
  const A = mk(), B = mk(), k = { value: 0 }, head = 'uniform int uK;\n' + NOISE + SURF;
  const pa = new Pass(head + 'void main() { float ro; vec4 s = surf( uK, vUv, ro ); gl_FragColor = vec4( sqrt( clamp( s.rgb, 0., 1. ) ), clamp( s.a, 0., 1. ) ); }', { uK: k });
  const pb = new Pass(head + 'void main() { float ro, x; vec2 e = vec2( 1. / 1024., 0. ); float a = surf( uK, fract( vUv - e.xy ), x ).a, b = surf( uK, fract( vUv + e.xy ), x ).a, c = surf( uK, fract( vUv - e.yx ), x ).a, d = surf( uK, fract( vUv + e.yx ), x ).a; surf( uK, vUv, ro ); vec2 g = clamp( vec2( a - b, c - d ) * 2.6, -1., 1. ); gl_FragColor = vec4( g * .5 + .5, ro, 1. ); }', { uK: k });
  for (const [t, p] of [[A, pa], [B, pb]]) for (let i = 0; i < n; i++) { if (i === n - 1) t.texture.generateMipmaps = true; k.value = i; r.setRenderTarget(t, i); r.render(p.scene, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)); }
  const N = new THREE.WebGLRenderTarget(512, 512, { depthBuffer: false, type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  new Pass(NOISE + 'void main() { gl_FragColor = vec4( fb( vUv, 5., 7 ), fb( vUv.yx + .31, 9., 6 ), fb( vUv + .67, 17., 5 ), vor( vUv, 12. ).x ); }').render(r, N); r.setRenderTarget(null);
  G.uAlb.value = A.texture; G.uNor.value = B.texture; G.uNoise.value = N.texture;
}
