// 体积云：在一张环绕天空的全景图里慢慢画（每帧只画一条），画完一整张再淡入。镜头转动时只是查图，几乎不花时间。
import * as THREE from 'three';
import { Pass } from './pass.js';
import { G, CLOUDS } from './gfx.js';

const W = 4096, H = 1024, SLICES = 256; // 切得更细，每帧画的像素比原来还少
const NOISE3 = /* glsl */`
uniform float uZ; vec3 h33( vec3 p ) { p = fract( p * vec3( .1031, .1030, .0973 ) ); p += dot( p, p.yxz + 33.33 ); return fract( ( p.xxy + p.yxx ) * p.zyx ); }
float wor( vec3 p, float per ) { p *= per; vec3 i = floor( p ), f = fract( p ); float d = 1.; for ( int z = -1; z <= 1; z ++ ) for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) { vec3 g = vec3( x, y, z ), o = g + h33( mod( i + g, per ) ) - f; d = min( d, dot( o, o ) ); } return 1. - sqrt( d ); }
float val( vec3 p, float per ) { p *= per; vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3. - 2. * f ); float r = 0.; for ( int z = 0; z <= 1; z ++ ) for ( int y = 0; y <= 1; y ++ ) for ( int x = 0; x <= 1; x ++ ) { vec3 g = vec3( x, y, z ), w = mix( 1. - f, f, g ); r += h33( mod( i + g, per ) + 7. ).x * w.x * w.y * w.z; } return r; }
void main() { vec3 p = vec3( vUv, uZ ); float w1 = wor( p, 4. ) * .6 + wor( p, 8. ) * .28 + wor( p, 16. ) * .12, w2 = wor( p, 8. ) * .6 + wor( p, 16. ) * .28 + wor( p, 32. ) * .12, v = val( p, 4. ) * .5 + val( p, 8. ) * .3 + val( p, 16. ) * .2; gl_FragColor = vec4( clamp( v * .45 + w1 * .75, 0., 1. ), w2, v, 1. ); }`;
export class Clouds {
  constructor(gfx, u) {
    this.r = gfx.r; const N = 128, rt = new THREE.WebGL3DRenderTarget(N, N, N, { depthBuffer: false, type: THREE.HalfFloatType }); Object.assign(rt.texture, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping });
    const p = new Pass(NOISE3, { uZ: { value: 0 } }); for (let i = 0; i < N; i++) { p.u.uZ.value = (i + 0.5) / N; p.render(this.r, rt, i); } this.r.setRenderTarget(null);
    const o = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping }; this.t = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(W, H, o)); this.quick = new THREE.WebGLRenderTarget(W / 4, H / 4, o); this.a = this.t[0]; this.b = this.t[1]; this.s = 0;
    this.u = { tCA: { value: this.t[0].texture }, tCB: { value: this.t[1].texture }, uCB: { value: 0 } };
    this.pass = new Pass(CLOUDS + /* glsl */`
precision highp sampler3D; uniform sampler3D tN3; uniform vec2 uSz; uniform vec3 uZen, uHor, uSunC, uSunSide; uniform float uDay, uFlash, uStar; uniform vec3 uMoon, uAt; const float RE = 340000., LO = 850., HI = 2500.;
float shell( vec3 d, float h ) { float b = d.y * RE; return - b + sqrt( b * b + 2. * RE * h + h * h ); }
float dens( vec3 p, float hh, bool fine ) {
  float cv = cloudCov( p.xz ) * .82; if ( cv < .02 || hh < 0. || hh > 1. ) return 0.; float top = mix( .28, 1., cv ), sh = smoothstep( 0., .09, hh ) * ( 1. - smoothstep( top * .25, top, hh ) );
  vec3 w = vec3( uTime * .8, 0., uTime * .4 ), q = ( p + w ) * .00036; float n = smoothstep( .28, .98, texture( tN3, q ).r * .8 + texture( tN3, q * 3.1 + .4 ).r * .2 ), d = clamp( ( n * sh - ( 1. - cv ) * .82 ) / ( cv + .02 ), 0., 1. ); if ( fine && d > 0. ) { vec3 e = ( p + w * 1.6 ) * vec3( .0017 ); float g = texture( tN3, e ).g * .7 + texture( tN3, e * 2.7 ).g * .3; d = clamp( ( d - ( 1. - g ) * .62 * ( 1. - d ) ), 0., 1. ); } return min( d * 1.8, 1. );
}
void main() {
  vec2 cu = gl_FragCoord.xy / uSz; float az = cu.x * 6.2831853, el = cu.y * cu.y * 1.5707963; vec3 d = vec3( cos( az ) * cos( el ), max( sin( el ), .001 ), sin( az ) * cos( el ) ); float t0 = shell( d, LO ), t1 = min( shell( d, HI ), t0 + 9000. ); const int N = 112; float st = ( t1 - t0 ) / float( N ), bx = mod( gl_FragCoord.x, 4. ), by = mod( gl_FragCoord.y, 4. ), j = ( mod( bx, 2. ) * 8. + mod( bx + by, 2. ) * 4. + mod( floor( bx * .5 ), 2. ) * 2. + mod( floor( bx * .5 ) + floor( by * .5 ), 2. ) + .5 ) / 16.; if ( uSz.x < 4000. ) j = .5; float t = t0 + st * j, T = 1.; vec3 L = vec3( 0. ), sd = uDay > .02 ? uSunDir : uMoon; sd.y = max( sd.y, .02 ); sd = normalize( sd ); float mu = dot( d, uDay > .02 ? uSunDir : uMoon );
  float ph = mix( .55 / pow( 1.36 - 1.2 * mu, 1.5 ) * .64, .32, .45 ) ; vec3 sc = uSunC * uDay * .42 + vec3( .05, .065, .1 ) * uStar, top = mix( uHor, uZen, .45 ) * 1.15, bot = uHor * mix( .62, .3, smoothstep( .6, 1., uCloud ) );
  for ( int i = 0; i < N; i ++ ) {
    if ( T < .02 ) break; vec3 p = d * t; float alt = length( p + vec3( 0., RE, 0. ) ) - RE, hh = ( alt - LO ) / ( HI - LO ); p.xz += uAt.xz; float a = dens( p, hh, true );
    if ( a > .003 ) {
      float o = 0.; for ( int k = 1; k <= 5; k ++ ) { float s = 55. * float( k * k ) * .62; vec3 q = p + sd * s; o += dens( q, hh + sd.y * s / ( HI - LO ), k < 3 ) * 55. * float( 2 * k - 1 ) * .62; } float od = o * .011, be = max( exp( - od ), exp( - od * .25 ) * .35 ) * ( 1. - .75 * exp( - a * 9. ) * ( .5 - .5 * mu ) );
      vec3 li = sc * be * ph * 2.6 + mix( bot, top, clamp( hh * 1.2, 0., 1. ) ) * ( .42 + .4 * hh ) + uSunSide * .1 * be + vec3( .6, .65, .9 ) * uFlash; float x = exp( - a * st * .013 ); L += li * T * ( 1. - x ); T *= x;
    } t += st;
  }
  float hz = smoothstep( .0, .13, d.y ), fade = exp( - t0 / 42000. ) * hz; gl_FragColor = vec4( L * fade, mix( 1., T, fade ) );
}`, { ...u, tN3: { value: rt.texture }, uSz: this.sz = { value: new THREE.Vector2(W, H) }, uAt: this.at = { value: new THREE.Vector3() }, uSunDir: G.uSunDir, uNoise: G.uNoise, uCloud: G.uCloud, uTime: G.uTime, uFlash: { value: 0 } });
  }
  draw(t, x, w, h) { const ac = this.r.autoClear; this.sz.value.set(t.width, h); t.viewport.set(x, 0, w, h); t.scissor.set(x, 0, w, h); t.scissorTest = true; this.r.autoClear = false; this.pass.render(this.r, t); this.r.autoClear = ac; }
  show(a, b) { this.a = a; this.b = b; this.u.tCA.value = a.texture; this.u.tCB.value = b.texture; this.u.uCB.value = 0; this.s = 0; }
  all() { this.draw(this.quick, 0, W / 4, H / 4); this.show(this.quick, this.quick); } // 换了地方或天气：先铺一张小图，清楚的那张照常一条条画，画好了再淡入。整张重画要半秒，会卡住
  step() { // 画下一条；整张完成后换到前台慢慢淡入
    const n = this.s++; this.u.uCB.value = Math.min(1, n / (SLICES - 2)); const back = this.t.find((t) => t !== this.a && t !== this.b);
    if (n < SLICES) this.draw(back, n * W / SLICES, W / SLICES, H); else this.show(this.b, back);
  }
}
