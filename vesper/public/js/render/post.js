// 后期处理的几道工序：环境光遮蔽和间接光、体积光、合成、时域累积。
import * as THREE from 'three';
import { Pass, DEPTH, VEL } from './pass.js';
import { G, CLOUDS } from './gfx.js';

// ---- 遮蔽 + 一次反弹的间接光：被阳光照亮的地面会把颜色映到旁边的墙上 ----
export const passGI = (u, col) => new Pass(DEPTH + /* glsl */`
uniform vec2 uPx; uniform sampler2D tCol;
void main() {
  float z = linZ( vUv ); if ( z > 260. ) { gl_FragColor = vec4( 0., 0., 0., 1. ); return; }
  vec3 p = viewPos( vUv, z ); vec2 e = uPx * 1.5;
  float zl = linZ( vUv - vec2( e.x, 0. ) ), zr = linZ( vUv + vec2( e.x, 0. ) ), zd = linZ( vUv - vec2( 0., e.y ) ), zu = linZ( vUv + vec2( 0., e.y ) );
  vec3 dx = abs( zl - z ) < abs( zr - z ) ? p - viewPos( vUv - vec2( e.x, 0. ), zl ) : viewPos( vUv + vec2( e.x, 0. ), zr ) - p;
  vec3 dy = abs( zd - z ) < abs( zu - z ) ? p - viewPos( vUv - vec2( 0., e.y ), zd ) : viewPos( vUv + vec2( 0., e.y ), zu ) - p;
  vec3 n = normalize( cross( dx, dy ) );
  float R = mix( .9, 3.2, smoothstep( 6., 90., z ) ), rs = clamp( R / ( z * uProj.y * 2. ), uPx.y * 3., .22 ), a = ign( gl_FragCoord.xy ) * 6.2832, o = 0., asp = uProj.y / uProj.x; vec3 b = vec3( 0. );
  for ( int i = 0; i < 9; i ++ ) {
    float t = ( float( i ) + .6 ) / 9., g = a + float( i ) * 2.39996; vec2 q = clamp( vUv + vec2( cos( g ) * asp, sin( g ) ) * rs * t, vec2( 0. ), 1. - uPx );
    vec3 v = viewPos( q, linZ( q ) ) - p; float d2 = dot( v, v ), vn = dot( v, n ) - .012 * z * .12 - .01; o += max( vn, 0. ) / ( d2 + .06 ) * step( d2, R * R * 1.6 ) * R;
  }
  float R2 = R * 4.5, rs2 = clamp( rs * 4.5, uPx.y * 6., .3 );
  for ( int i = 0; i < 7; i ++ ) {
    float t = ( float( i ) + .7 ) / 7., g = a * 1.7 + float( i ) * 2.39996; vec2 q = vUv + vec2( cos( g ) * asp, sin( g ) ) * rs2 * t; if ( q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1. ) continue;
    vec3 v = viewPos( q, linZ( q ) ) - p; float l = length( v ); b += min( texture2D( tCol, q * uS ).rgb, vec3( 5. ) ) * max( dot( v, n ) / ( l + .05 ) - .08, 0. ) * smoothstep( R2 * 1.5, R2 * .4, l );
  }
  float f = smoothstep( 150., 260., z ); gl_FragColor = vec4( b / 7. * ( 1. - f ), mix( pow( clamp( 1. - o * .235, 0., 1. ), 1.3 ), 1., f ) );
}`, { ...u, tCol: { value: col } });
export const passBlur = (u) => new Pass(DEPTH + /* glsl */`uniform sampler2D tAO; uniform vec2 uDir; void main() { vec4 s = texture2D( tAO, vUv * uS ); float z = linZ( vUv ), w = 1.; for ( int i = -3; i <= 3; i ++ ) { if ( i == 0 ) continue; vec2 q = clamp( vUv + uDir * float( i ), vec2( 0. ), 1. - 1.6 * uDir ); float k = exp( - abs( linZ( q ) - z ) * 14. / ( 1. + z * .35 ) ) * ( 1. - abs( float( i ) ) * .2 ); s += texture2D( tAO, q * uS ) * k; w += k; } gl_FragColor = s / w; }`, { ...u, tAO: { value: null }, uDir: { value: new THREE.Vector2() } });

// ---- 体积光：沿视线一步步看有没有被挡住，楼缝和树影里会漏出光柱，夜里路灯下有光晕 ----
export const passFog = (u) => new Pass(DEPTH + CLOUDS + /* glsl */`
uniform highp sampler2DShadow tS1, tS2; uniform mat4 uM1, uM2, uIV; uniform vec3 uCam, uSunCol, uFogK, uFogCol; uniform vec4 uLampRect; uniform sampler2D uLampMap; uniform float uLampK, uShaft;
void main() {
  float z = linZ( vUv ), far = 210., L = min( z, far ); vec3 v = ( uIV * vec4( viewPos( vUv, 1. ), 0. ) ).xyz; float sl = length( v ); vec3 d = v / sl; L *= sl; const int N = 14; float j = ign( gl_FragCoord.xy ), k = max( 0., dot( d, uSunDir ) ), g = .72, ph = ( 1. - g * g ) / pow( 1. + g * g - 2. * g * k, 1.5 ) * .08 + .05; vec3 sun = vec3( 0. ), lamp = vec3( 0. ); float pt = 0.;
  for ( int i = 0; i < N; i ++ ) {
    float t = ( float( i ) + j ) / float( N ); t = t * t * L; float dt = max( t - pt, 0. ); pt = t; vec3 p = uCam + d * t; float den = exp( - max( p.y, 0. ) * .018 ), s = 1.;
    vec4 c = uM1 * vec4( p, 1. ); if ( all( lessThan( abs( c.xy - .5 ), vec2( .49 ) ) ) ) s = texture( tS1, vec3( c.xy, c.z - .0006 ) ); else { c = uM2 * vec4( p, 1. ); if ( all( lessThan( abs( c.xy - .5 ), vec2( .49 ) ) ) ) s = texture( tS2, vec3( c.xy, c.z - .001 ) ); }
    sun += vec3( s * den * dt );
    if ( uLampK > .01 ) { vec2 q = ( p.xz - uLampRect.xy ) * uLampRect.z; if ( max( abs( q.x ), abs( q.y ) ) < .48 ) { vec4 m = texture2D( uLampMap, q + .5 ); float l = m.r + m.g + m.b; if ( l > 1e-4 ) { float h = p.y - m.a / l; lamp += m.rgb * smoothstep( 9., 1., h ) * smoothstep( -4., 0., h ) * dt; } } }
  }
  vec3 mid = uCam + d * min( L, 90. ); sun *= cloudShade( mid ); gl_FragColor = vec4( uSunCol * sun * ph * uShaft + lamp * uLampK * ( .00022 + uFogK.x * .9 ), 1. );
}`, { ...u, tS1: { value: null }, tS2: { value: null }, uM1: { value: new THREE.Matrix4() }, uM2: { value: new THREE.Matrix4() }, uIV: { value: null }, uCam: { value: null }, uShaft: { value: 0 }, uSunCol: G.uSunCol, uFogK: G.uFogK, uFogCol: G.uFogCol, uLampRect: G.uLampRect, uLampMap: G.uLampMap, uLampK: G.uLampK, uSunDir: G.uSunDir, uNoise: G.uNoise, uCloud: G.uCloud, uTime: G.uTime });

// ---- 合成：遮蔽、反弹光、反射、体积光一次加上 ----
export const passComp = (u, col) => new Pass(DEPTH + /* glsl */`
uniform sampler2D tCol, tAO, tSSR, tFog; uniform vec2 uPx; uniform float uExp, uFx, uGI;
void main() {
  vec2 uv = vUv; vec3 c = texture2D( tCol, uv * uS ).rgb;
  if ( uFx > .5 ) {
    vec4 g = texture2D( tAO, min( uv, 1. - 3.2 * uPx ) * uS ); /* 降分辨率时画面只占缓冲区一角，不能取到外面的黑边 */ float l = max( c.r, max( c.g, c.b ) ); vec3 al = c / ( l + .02 ); c *= mix( vec3( g.a ), vec3( 1. ), clamp( l * .22 * uExp, 0., .6 ) ); c += g.rgb * mix( al, vec3( 1. ), .15 ) * uGI * g.a;
    vec4 r = vec4( 0. ); float ra = ign( gl_FragCoord.xy ) * 6.283; for ( int i = 0; i < 5; i ++ ) { float t = sqrt( ( float( i ) + .5 ) / 5. ) * 7., b = ra + float( i ) * 2.4; r += texture2D( tSSR, min( uv + vec2( cos( b ) * .7, sin( b ) * 1.5 ) * t * uPx, 1. - 3.2 * uPx ) * uS ); } r *= .2; c = c * ( 1. - r.a ) + r.rgb;
    vec3 f = vec3( 0. ); for ( int i = 0; i < 4; i ++ ) { float b = ra + float( i ) * 1.5708; f += texture2D( tFog, clamp( uv + vec2( cos( b ), sin( b ) ) * uPx * 4., vec2( .002 ), 1. - 6.5 * uPx ) * uS ).rgb; } c += f * .25;
  }
  gl_FragColor = vec4( min( c, vec3( 60. ) ), 1. );
}`, { ...u, tCol: { value: col }, tAO: { value: null }, tSSR: { value: null }, tFog: { value: null }, uExp: { value: 1 }, uFx: { value: 1 }, uGI: { value: 0.9 } });

// ---- 时域累积：每帧把镜头挪不到一个像素，几帧叠起来就是超采样；渲染分辨率低时也能还原细节 ----
export const passTAA = (u) => new Pass(DEPTH + VEL + /* glsl */`
uniform sampler2D tCol, tHist; uniform vec2 uIn, uJit, uOut; uniform float uReset;
vec3 enc( vec3 c ) { c /= 1. + max( c.r, max( c.g, c.b ) ); return vec3( c.r * .25 + c.g * .5 + c.b * .25, c.r * .5 - c.b * .5, - c.r * .25 + c.g * .5 - c.b * .25 ); }
vec3 dec( vec3 y ) { vec3 c = max( vec3( y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z ), 0. ); return c / max( 1. - max( c.r, max( c.g, c.b ) ), 1e-3 ); }
void main() {
  vec2 px = vUv * uIn, b = floor( px + uJit ); vec3 m = vec3( 0. ), m2 = vec3( 0. ), s = vec3( 0. ); float ws = 0., wm = 0., dn = 1.; vec2 dq = b;
  for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) {
    vec2 i = clamp( b + vec2( x, y ), vec2( 0. ), uIn - 1. ), uv = ( i + .5 ) / uIn; vec3 c = enc( texture2D( tCol, uv * uS ).rgb ); vec2 e = i + .5 - uJit - px; float w = exp( - 2.6 * dot( e, e ) ); s += c * w; ws += w; wm = max( wm, w ); m += c; m2 += c * c;
    if ( x * y != 0 || x == 0 && y == 0 ) { float d = texture2D( tDepth, uv * uS ).r; if ( d < dn ) { dn = d; dq = i; } }
  }
  s /= ws; m /= 9.; vec3 sd = sqrt( max( m2 / 9. - m * m, 0. ) );
  vec2 q = ( dq + .5 - uJit ) / uIn, vel = q - prevUV( q, linD( dn ) ), h = vUv - vel; if ( uReset > .5 || h.x < 0. || h.y < 0. || h.x > 1. || h.y > 1. ) { gl_FragColor = vec4( dec( s ), 1. ); return; }
  /* 历史用五次采样的 Catmull-Rom，累积多帧也不会糊 */
  vec2 sp = h * uOut, t1 = floor( sp - .5 ) + .5, f = sp - t1, w0 = f * ( - .5 + f * ( 1. - .5 * f ) ), w1 = 1. + f * f * ( - 2.5 + 1.5 * f ), w2 = f * ( .5 + f * ( 2. - 1.5 * f ) ), w3 = f * f * ( - .5 + .5 * f ), w12 = w1 + w2, t0 = ( t1 - 1. ) / uOut, t3 = ( t1 + 2. ) / uOut, t12 = ( t1 + w2 / w12 ) / uOut;
  float k0 = w12.x * w0.y, k1 = w0.x * w12.y, k2 = w12.x * w12.y, k3 = w3.x * w12.y, k4 = w12.x * w3.y; vec3 hc = enc( max( texture2D( tHist, vec2( t12.x, t0.y ) ).rgb, 0. ) ) * k0 + enc( max( texture2D( tHist, vec2( t0.x, t12.y ) ).rgb, 0. ) ) * k1 + enc( max( texture2D( tHist, t12 ).rgb, 0. ) ) * k2 + enc( max( texture2D( tHist, vec2( t3.x, t12.y ) ).rgb, 0. ) ) * k3 + enc( max( texture2D( tHist, vec2( t12.x, t3.y ) ).rgb, 0. ) ) * k4; hc /= k0 + k1 + k2 + k3 + k4;
  float vp = length( vel * uOut ), ga = mix( 1.6, .9, clamp( vp * .12, 0., 1. ) ); vec3 dv = hc - m, un = abs( dv / max( sd * ga, vec3( 1.5e-3 ) ) ); float mx = max( un.x, max( un.y, un.z ) ); if ( mx > 1. ) hc = m + dv / mx;
  float a = mix( .07, .16, clamp( vp * .05, 0., 1. ) ) * ( .35 + .65 * wm ); gl_FragColor = vec4( min( dec( mix( hc, s, a ) ), vec3( 60. ) ), 1. );
}`, { ...u, tCol: { value: null }, tHist: { value: null }, uIn: { value: new THREE.Vector2() }, uJit: { value: new THREE.Vector2() }, uOut: { value: new THREE.Vector2() }, uReset: { value: 1 } });
