// 天空、昼夜、天气和环境反射。
import * as THREE from 'three';
import { G, raw, DEEP } from './gfx.js';
import { Clouds } from './clouds.js';
import { clamp, lerp, smooth } from '../sim/rng.js';

const c = (r, g, b) => [r, g, b];
// 按太阳高度插值：[高度, 天顶, 地平线, 阳光, 阳光强度, 太阳侧雾色, 环境亮度, 曝光]
const KEYS = [
  [-0.35, c(0.004, 0.007, 0.016), c(0.015, 0.019, 0.033), c(0.55, 0.68, 1), 0.16, c(0.02, 0.024, 0.04), 0.5, 1.26],
  [-0.12, c(0.014, 0.022, 0.052), c(0.07, 0.058, 0.085), c(0.55, 0.68, 1), 0.1, c(0.22, 0.09, 0.07), 0.66, 1.28],
  [-0.02, c(0.07, 0.085, 0.21), c(0.56, 0.23, 0.15), c(1, 0.38, 0.15), 0.4, c(1.6, 0.46, 0.13), 0.9, 1.22],
  [0.07, c(0.12, 0.15, 0.34), c(0.86, 0.42, 0.2), c(1, 0.5, 0.19), 6.2, c(2.5, 0.86, 0.24), 0.72, 0.95],
  [0.22, c(0.1, 0.21, 0.5), c(0.74, 0.53, 0.36), c(1, 0.68, 0.36), 8, c(1.7, 0.9, 0.42), 0.68, 0.78],
  [0.5, c(0.075, 0.23, 0.6), c(0.44, 0.6, 0.78), c(1, 0.91, 0.77), 7.6, c(0.74, 0.72, 0.68), 0.74, 0.66],
  [1, c(0.065, 0.21, 0.6), c(0.42, 0.6, 0.82), c(1, 0.95, 0.85), 8.2, c(0.66, 0.7, 0.74), 0.72, 0.62],
];
export const WEATHER = { // 云量、雾、雨、湿
  clear: { cloud: 0.3, fog: 1, rain: 0, wet: 0 }, fair: { cloud: 0.48, fog: 1.2, rain: 0, wet: 0 }, overcast: { cloud: 0.8, fog: 2.2, rain: 0, wet: 0.12 },
  rain: { cloud: 0.93, fog: 3.4, rain: 0.75, wet: 1 }, storm: { cloud: 1, fog: 4.4, rain: 1, wet: 1 }, mist: { cloud: 0.66, fog: 9, rain: 0, wet: 0.35 },
};
const SKY = /* glsl */`
uniform vec3 uZen, uHor, uSunC, uSunSide, uMoon; uniform float uCloud, uStar, uDay, uCB; uniform float uEnv; uniform sampler2D tCA, tCB;
vec3 skyColor( vec3 v ) {
  float y = max( v.y, 0. ), s = max( dot( v, uSunDir ), 0. );
  vec3 col = mix( uHor, uZen, 1. - exp( - y * 4.2 ) ); col = mix( col, uSunSide, pow( s, 6. ) * exp( - y * 5. ) * .75 );
  col += uSunC * ( pow( s, 900. ) * .9 + pow( s, 60. ) * .05 + pow( s, 9. ) * .035 ) * uDay;
  if ( uEnv < .5 ) {
    col += uSunC * smoothstep( .99982, .99992, s ) * 26. * uDay;
    if ( uStar > .01 && v.y > 0. ) { vec2 q = v.xz / ( 1. + v.y ) * 140.; vec2 i = floor( q ), f = fract( q ) - .5; float h = fract( sin( dot( i, vec2( 127.1, 311.7 ) ) ) * 43758.5 ); vec2 o = vec2( fract( h * 57. ), fract( h * 91. ) ) - .5; col += step( .93, h ) * smoothstep( .11, .0, length( f - o * .7 ) ) * ( .6 + .4 * sin( uTime * 2. + h * 90. ) ) * uStar * fract( h * 313. ) * .9 * smoothstep( 0., .2, v.y ); }
    float m = dot( v, uMoon ); col += vec3( .85, .9, 1. ) * smoothstep( .99965, .99975, m ) * ( .7 + .5 * texture2D( uNoise, v.xy * 9. ).r ) * 2. * uStar; col += vec3( .1, .13, .2 ) * pow( max( m, 0. ), 90. ) * uStar * .35;
  }
  if ( v.y > .002 ) {
    float ci = smoothstep( .5, .9, texture2D( uNoise, v.xz / ( v.y + .09 ) * .055 * vec2( .22, .8 ) + .4 + uTime * .00004 ).g ); col += ( uSunC * uDay * .035 + uHor * .1 ) * ci * smoothstep( .05, .4, v.y ) * ( 1. - uCloud * .7 );
    vec2 q = vec2( atan( v.z, v.x ) * .15915494, sqrt( asin( min( v.y, 1. ) ) * .63661977 ) ); q.x = fract( q.x + 1. ); q.y = clamp( q.y, .003, .997 ); vec4 c = vec4( 0. ); for ( int i = 0; i < 4; i ++ ) { vec2 o = q + vec2( float( i & 1 ) - .5, float( i >> 1 ) - .5 ) * vec2( 1.1 / 2048., 1.3 / 512. ); c += mix( textureLod( tCA, o, 0. ), textureLod( tCB, o, 0. ), uCB ) * .25; } col = col * c.a + c.rgb;
    if ( uEnv < .5 ) col += vec3( .5, .55, .8 ) * uFlash * ( 1. - c.a ) * .6;
  }
  return col;
}`;
const HEAD = GLOBAL_DECL();
function GLOBAL_DECL() { return 'varying vec3 vDir; uniform float uTime, uFlash; uniform vec3 uSunDir; uniform sampler2D uNoise;\n'; }
export class Sky {
  constructor(gfx) {
    this.g = gfx; this.time = 17.2; this.speed = 1 / 60; // 现实一秒 = 游戏一分钟
    const u = this.u = { uZen: { value: new THREE.Vector3() }, uHor: { value: new THREE.Vector3() }, uSunC: { value: new THREE.Vector3() }, uSunSide: { value: new THREE.Vector3() }, uMoon: { value: new THREE.Vector3() }, uCloud: G.uCloud, uStar: { value: 0 }, uDay: { value: 1 } }; this.clouds = new Clouds(gfx, u); Object.assign(u, this.clouds.u);
    const mk = (env) => raw({ side: THREE.BackSide, depthWrite: false, uniforms: { ...u, uEnv: { value: env } }, vertexShader: env ? 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }' : 'varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * vec4( mat3( viewMatrix ) * position, 1. ); gl_Position = p.xyww; }',
      fragmentShader: HEAD + SKY + (env ? 'uniform vec3 uGround; void main(){ vec3 v = normalize( vDir ); vec3 c = skyColor( vec3( v.x, abs( v.y ), v.z ) ); if ( v.y < 0. ) c = mix( c, uGround, smoothstep( 0., .16, - v.y ) ); c = mix( c, vec3( dot( c, vec3( .3, .5, .2 ) ) ) * vec3( 1.05, 1., .93 ), .7 * uDay ); gl_FragColor = vec4( min( c, vec3( 14. ) ), 1. ); }' : 'uniform float uUnder; uniform vec3 uDeepC;' + DEEP + ' void main(){ vec3 v = normalize( vDir ); if ( uUnder > .5 ) { gl_FragColor = vec4( deepFog( vec3( 0. ), v * 400. ), 1. ); return; } vec3 c = skyColor( vec3( v.x, max( v.y, 0. ), v.z ) ); gl_FragColor = vec4( c, 1. ); }') });
    const geo = new THREE.SphereGeometry(10, 48, 32); this.dome = new THREE.Mesh(geo, mk(0)); this.dome.frustumCulled = false; this.dome.renderOrder = 50; this.dome.layers.enable(2); gfx.scene.add(this.dome);
    this.envScene = new THREE.Scene(); const em = mk(1); em.uniforms.uGround = this.ground = { value: new THREE.Vector3(0.1, 0.1, 0.1) }; this.envScene.add(new THREE.Mesh(geo, em));
    this.cube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: false }); this.cc = new THREE.CubeCamera(0.1, 100, this.cube); this.pm = new THREE.PMREMGenerator(gfx.r); this.targets = [null, null]; this.step = 0; this.envT = -99;
    this.w = { ...WEATHER.clear }; this.to = 'clear'; this.next = 260; this.sunDir = new THREE.Vector3(); this.lightDir = new THREE.Vector3(); this.flash = 0; this.wet = 0; this.sun = new THREE.Vector3();
  }
  setWeather(k, now) { this.to = k; if (now) { this.w = { ...WEATHER[k] }; this.wet = this.w.wet; this.jump = true; } }
  apply() {
    const a = (this.time - 6) / 12 * Math.PI, el = Math.sin(a), sd = this.sunDir.set(-Math.cos(a), el * 0.86, 0.5 * (0.45 + 0.55 * Math.abs(el))).normalize(); const y = sd.y;
    let i = 0; while (i < KEYS.length - 2 && y > KEYS[i + 1][0]) i++; const A = KEYS[i], B = KEYS[i + 1], t = clamp((y - A[0]) / (B[0] - A[0]), 0, 1), mix = (k) => A[k].map((v, q) => lerp(v, B[k][q], t));
    const w = this.w, dull = smooth(0.6, 1, w.cloud), u = this.u, zen = mix(1), hor = mix(2), sc = mix(3), si = lerp(A[4], B[4], t), side = mix(5), grey = (v, k) => { const l = v[0] * 0.3 + v[1] * 0.5 + v[2] * 0.2; return v.map((q) => lerp(q, l * k, dull * 0.8)); };
    const z = grey(zen, 1.05), h = grey(hor, 0.72), s2 = grey(side, 0.6); u.uZen.value.set(...z); u.uHor.value.set(...h); u.uSunC.value.set(...sc).multiplyScalar(si * (1 - dull * 0.9)); u.uSunSide.value.set(...s2); u.uCloud.value = w.cloud; u.uDay.value = smooth(-0.05, 0.02, y); u.uStar.value = smooth(0.02, -0.14, y) * (1 - dull);
    this.day = y; const night = G.uNight.value = 1 - smooth(-0.06, 0.17, y - dull * 0.05); u.uMoon.value.copy(sd).multiplyScalar(-1); u.uMoon.value.y = Math.max(0.35, u.uMoon.value.y); u.uMoon.value.normalize();
    // 主光：白天是太阳，夜里换成月亮；交接时强度先降到零
    const useMoon = y < -0.035, k = useMoon ? smooth(-0.035, -0.1, y) * 0.14 : smooth(-0.035, 0.05, y) * si; const L = this.lightDir.copy(useMoon ? u.uMoon.value : sd); L.y = Math.max(L.y, 0.055); L.normalize();
    const col = this.g.sun[0].color; col.setRGB(...(useMoon ? [0.55, 0.7, 1] : sc)); const inten = k * (1 - dull * 0.93); for (const l of this.g.sun) { l.color.copy(col); l.intensity = inten; } G.uSunDir.value.copy(sd); G.uSunCol.value.copy(col).multiplyScalar(inten);
    const fg = w.fog, fd = G.uFogK.value; fd.x = 0.000085 * fg; fd.y = 0.0065; fd.z = 0.000012 * fg; const lum = 0.92; G.uFogCol.value.setRGB(h[0] * lum, h[1] * lum, h[2] * lum).lerp(_c.setRGB(...z), 0.22); G.uFogSun.value.setRGB(...s2).lerp(_c.setRGB(...h), 0.35);
    const amb = lerp(A[6], B[6], t); this.g.scene.environmentIntensity = 1.05 * amb; const gl = (h[0] + z[0]) * 0.5; this.ground.value.set(0.2 * h[0] + 0.02 * si * sc[0] * (1 - dull), 0.19 * h[1] + 0.018 * si * sc[1] * (1 - dull), 0.17 * h[2] + 0.015 * si * sc[2] * (1 - dull)); G.uAmb.value.setRGB(0.034 * night, 0.044 * night, 0.082 * night);
    this.exposure = lerp(A[7], B[7], t) * (1 + dull * 0.22 * (1 - night)); this.g.exposure = this.exposure; G.uRain.value = w.rain; G.uWet.value = this.wet; G.uLampK.value = smooth(0.12, 0.6, night + dull * 0.3);
    { const k = smooth(-0.1, 0.5, y) * (1 - 0.5 * G.uCloud.value); G.uDeepC.value.setRGB(0.003 + 0.008 * k, 0.012 + 0.098 * k, 0.022 + 0.135 * k); }; this.g.haze = 4.5e-5 * w.fog ** 0.7 * (1 + 2.2 * smooth(0.45, 0.05, y)) * (useMoon ? 2.5 : 1); const gr = this.g.grade; gr.tint.setRGB(lerp(1.02, 0.95, night), 1, lerp(0.98, 1.06, night)); gr.sat = lerp(1.05, 1.04, night) * (1 - dull * 0.12); gr.contrast = lerp(1.1, 1.1, night);
  }
  update(dt, cam) {
    this.time = (this.time + dt * this.speed) % 24; const T = WEATHER[this.to], k = 1 - Math.exp(-dt / 14); for (const q in T) this.w[q] += (T[q] - this.w[q]) * k; this.wet += (this.w.wet - this.wet) * (1 - Math.exp(-dt / (this.w.wet > this.wet ? 12 : 50)));
    this.next -= dt; if (this.next < 0) { const r = Math.random(); this.to = r < 0.34 ? 'clear' : r < 0.6 ? 'fair' : r < 0.74 ? 'overcast' : r < 0.88 ? 'rain' : r < 0.94 ? 'storm' : 'mist'; this.next = 150 + Math.random() * 240; }
    if (this.w.rain > 0.85 && Math.random() < dt * 0.11) { this.flash = 1; this.thunder = 0.6 + Math.random() * 2.5; } this.flash = Math.max(0, this.flash - dt * (Math.random() < 0.3 ? 1 : 5)); G.uFlash.value = this.flash; G.uTime.value += dt;
    if (this.envT === -99 || this.jump) { this.jump = false; this.apply(); this.clouds.all(); } else this.clouds.step(); this.apply(); this.updateEnv();
    const v = this.sun.copy(this.sunDir).multiplyScalar(4000).add(cam.position).project(cam), vis = this.sunDir.dot(_v.set(0, 0, -1).applyQuaternion(cam.quaternion)); return _s.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, vis > 0 ? vis * smooth(-0.04, 0.03, this.day) * (1 - smooth(0.12, 0.6, this.day) * 0.8) * 0.3 * (1 - this.w.cloud * 0.7) : 0);
  }
  updateEnv(force) { // 立方体六个面分六帧画，再用一帧卷积
    if (force) { this.cc.update(this.g.r, this.envScene); this.bake(); return; }
    if (this.step === 0) { const key = this.time * 6 + this.w.cloud * 12; if (Math.abs(key - this.envT) < 0.35) return; this.envT = key; this.step = 1; if (!this.cc.children[0].matrixWorldAutoUpdate) return; }
    if (this.step <= 6) { const cs = this.cc.coordinateSystem; if (cs !== this.g.r.coordinateSystem) { this.cc.coordinateSystem = this.g.r.coordinateSystem; this.cc.updateCoordinateSystem(); } if (this.step === 1) this.cc.updateMatrixWorld(); const r = this.g.r; r.setRenderTarget(this.cube, this.step - 1); r.render(this.envScene, this.cc.children[this.step - 1]); r.setRenderTarget(null); this.step++; }
    else { this.bake(); this.step = 0; }
  }
  bake() { this.flip = !this.flip; const i = this.flip ? 1 : 0; this.targets[i] = this.pm.fromCubemap(this.cube.texture, this.targets[i]); this.g.scene.environment = this.targets[i].texture; this.g.r.setRenderTarget(null); }
}
const _c = new THREE.Color(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
