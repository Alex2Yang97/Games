// 渲染核心：共享着色器、级联阴影、后期处理、动态分辨率。
import * as THREE from 'three';

// ---- 所有材质共用的 uniform，改一处处处生效 ----
export const G = {
  uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) },
  uFogCol: { value: new THREE.Color(0.6, 0.7, 0.8) }, uFogSun: { value: new THREE.Color(1, 0.8, 0.6) }, uFogK: { value: new THREE.Vector3(0.0002, 0.012, 0) }, // 密度、随高度衰减
  uWet: { value: 0 }, uNight: { value: 0 }, uRain: { value: 0 }, uLampMap: { value: null }, uLampRect: { value: new THREE.Vector4(0, 0, 1 / 320, 1) }, uLampK: { value: 1 },
  uNoise: { value: null }, uAlb: { value: null }, uNor: { value: null }, uWind: { value: new THREE.Vector2(1, 0.4) }, uFlash: { value: 0 }, uAmb: { value: new THREE.Color(0, 0, 0) },
};
const C = THREE.ShaderChunk;
C.common += '\nfloat gReflect = 0.0;\n';
C.fog_pars_vertex = 'varying vec3 vWPos;';
C.worldpos_vertex = `vec4 worldPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
worldPosition = batchingMatrix * worldPosition;
#endif
#ifdef USE_INSTANCING
worldPosition = instanceMatrix * worldPosition;
#endif
worldPosition = modelMatrix * worldPosition;`;
C.fog_vertex = 'vWPos = worldPosition.xyz;';
export const GLOBALS = /* glsl */`
varying vec3 vWPos;
uniform float uTime, uWet, uNight, uRain, uLampK, uFlash;
uniform vec3 uSunDir, uSunCol, uFogCol, uFogSun, uFogK, uAmb;
uniform vec4 uLampRect;
uniform sampler2D uLampMap, uNoise;
uniform highp sampler2DArray uAlb, uNor;
vec3 atmosFog( vec3 col, vec3 wp ) {
  vec3 d = wp - cameraPosition; float dist = length( d ); vec3 v = d / max( dist, 1e-3 );
  float k = uFogK.y, dy = d.y * k, a = exp( - max( cameraPosition.y, 0. ) * k ), f = uFogK.x * a * dist * ( abs( dy ) > 1e-3 ? ( 1. - exp( - dy ) ) / dy : 1. ) + dist * uFogK.z;
  float s = pow( max( dot( v, uSunDir ), 0. ), 8. );
  return mix( col, mix( uFogCol, uFogSun, s ), 1. - exp( - f ) );
}
vec3 lampLight( vec3 wp, vec3 n ) {
  vec2 q = ( wp.xz - uLampRect.xy ) * uLampRect.z; float e = max( abs( q.x ), abs( q.y ) ); if ( e > .5 ) return vec3( 0. );
  vec4 t = texture2D( uLampMap, q + .5 ); float l = t.r + t.g + t.b; if ( l < 1e-4 ) return vec3( 0. );
  float h = wp.y - t.a / l; return t.rgb * smoothstep( 13., 2.5, h ) * smoothstep( -6., -1.5, h ) * ( .62 + .38 * n.y ) * smoothstep( .5, .45, e ) * uLampK;
}
vec4 alb( float layer, vec2 uv ) { vec4 t = texture( uAlb, vec3( uv, layer ) ); t.rgb *= t.rgb; return t; }
vec4 nor( float layer, vec2 uv ) { return texture( uNor, vec3( uv, layer ) ); }
`;
C.fog_pars_fragment = GLOBALS;
C.fog_fragment = '#ifdef CLEARGL\ngl_FragColor.rgb = max( atmosFog( gl_FragColor.rgb, vWPos ) - atmosFog( vec3( 0. ), vWPos ) * ( 1. - gl_FragColor.a ), 0. );\n#else\ngl_FragColor.rgb = atmosFog( gl_FragColor.rgb, vWPos );\n#endif';
C.opaque_fragment = `#ifdef OPAQUE
diffuseColor.a = 1.0 - gReflect;
#endif
gl_FragColor = vec4( min( outgoingLight, vec3( 60. ) ), diffuseColor.a );`;
{ // 三个级联合成一盏太阳
  const s = C.lights_fragment_begin, a = s.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'), b = s.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
  const cas = (i) => `getShadow( directionalShadowMap[ ${i} ], directionalLightShadows[ ${i} ].shadowMapSize, 1., directionalLightShadows[ ${i} ].shadowBias, directionalLightShadows[ ${i} ].shadowRadius, vDirectionalShadowCoord[ ${i} ] )`;
  const inside = (i, n) => `all( lessThan( abs( vDirectionalShadowCoord[ ${i} ].xy - .5 ), vec2( ${n} - .03 * csN ) ) )`;
  C.lights_fragment_begin = s.slice(0, a) + `
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
  getDirectionalLightInfo( directionalLights[ 0 ], directLight );
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 2
  if ( receiveShadow && dot( directLight.color, vec3( 1. ) ) > 1e-3 ) {
    float csN = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( .06711056, .00583715 ) ) ) );
    float sh = 1.;
    if ( ${inside(0, 0.49)} ) sh = ${cas(0)}; else if ( ${inside(1, 0.49)} ) sh = ${cas(1)}; else if ( ${inside(2, 0.49)} ) sh = ${cas(2)};
    directLight.color *= sh;
  }
  #endif
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif
` + s.slice(b).replace('vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );', 'vec3 irradiance = getAmbientLightIrradiance( ambientLightColor ) + uAmb;\n\tirradiance += lampLight( vWPos, inverseTransformDirection( geometryNormal, viewMatrix ) );');
}

const bind = (sh) => { for (const k in G) sh.uniforms[k] = G[k]; };
let pid = 0;
// 标准材质 + 自定义片段。parts: {vp 顶点声明, vb 顶点位移, vn 顶点法线, fp 片元声明, fc 颜色阶段, fr 粗糙度, fn 法线, fe 自发光, u uniforms}
export function lit(params, parts = {}) {
  const Cls = params.clearcoat !== undefined ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial, m = new Cls(params), id = 'v' + pid++;
  if (m.transparent) { m.blending = THREE.CustomBlending; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; }
  m.onBeforeCompile = (sh) => {
    bind(sh); if (parts.u) Object.assign(sh.uniforms, parts.u);
    const V = (a, b) => { sh.vertexShader = sh.vertexShader.replace(a, b); }, F = (a, b) => { sh.fragmentShader = sh.fragmentShader.replace(a, b); };
    if (parts.vp) V('#include <common>', '#include <common>\n' + parts.vp);
    if (parts.vn) V('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + parts.vn);
    if (parts.vb) V('#include <begin_vertex>', '#include <begin_vertex>\n' + parts.vb);
    if (parts.vw) V('#include <worldpos_vertex>', '#include <worldpos_vertex>\n' + parts.vw);
    if (parts.fp) F('#include <clipping_planes_pars_fragment>', '#include <clipping_planes_pars_fragment>\n' + parts.fp);
    if (parts.fc) F('#include <color_fragment>', '#include <color_fragment>\n' + parts.fc);
    if (parts.fr) F('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + parts.fr);
    if (parts.fn) F('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + parts.fn);
    if (parts.fe) F('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + parts.fe);
    if (parts.fo) F('#include <aomap_fragment>', '#include <aomap_fragment>\n' + parts.fo);
  };
  m.customProgramCacheKey = () => id;
  return m;
}
export function depthOf(parts, params = {}) { // 有顶点位移的物体需要同样位移的阴影材质
  const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, ...params }), id = 'd' + pid++;
  m.onBeforeCompile = (sh) => { bind(sh); if (parts.u) Object.assign(sh.uniforms, parts.u); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + (parts.vp || '')).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (parts.vb || '')); if (parts.dfp) sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + parts.dfp).replace('#include <alphatest_fragment>', parts.dfc + '\n#include <alphatest_fragment>'); };
  m.customProgramCacheKey = () => id; return m;
}
export const raw = ({ additive, ...o }) => { const m = new THREE.ShaderMaterial(o); for (const k in G) m.uniforms[k] = G[k]; if (additive) { m.transparent = true; m.depthWrite = false; m.blending = THREE.CustomBlending; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; } else if (o.transparent) { m.depthWrite = false; m.blending = THREE.CustomBlending; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; } return m; };

// ---- 全屏通道 ----
const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); tri.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
export class Pass {
  constructor(frag, uniforms = {}, defines = {}) {
    this.u = uniforms; this.mat = new THREE.ShaderMaterial({ uniforms, defines, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4( position.xy, 0., 1. ); }', fragmentShader: 'varying vec2 vUv;\n' + frag });
    this.mesh = new THREE.Mesh(tri, this.mat); this.mesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.mesh); this.scene.matrixWorldAutoUpdate = false;
  }
  render(r, target) { r.setRenderTarget(target); r.render(this.scene, fsCam); }
}
const DEPTH = /* glsl */`
uniform sampler2D tDepth; uniform vec4 uProj; uniform vec2 uNF; uniform vec2 uS;
float linZ( vec2 uv ) { float d = texture2D( tDepth, uv * uS ).r; return uNF.x * uNF.y / ( uNF.y - d * ( uNF.y - uNF.x ) ); }
vec3 viewPos( vec2 uv, float z ) { return vec3( ( uv * 2. - 1. ) * uProj.xy * z, - z ); }
float ign( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( .06711056, .00583715 ) ) ) ); }
`;

export class Gfx {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.info.autoReset = false;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.debug.checkShaderErrors = false;
    this.canvas = canvas; this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = true;
    this.cam = new THREE.PerspectiveCamera(62, 1, 0.12, 9000); this.cam.layers.enable(1);
    this.scale = 0.85; this.minScale = 0.5; this.maxScale = 1; this.quality = 2; this.frame = 0; this.gpuMs = 0; this.exposure = 1; this.blur = 0; this.hurt = 0; this.grade = { sat: 1.06, contrast: 1.04, tint: new THREE.Color(1, 1, 1) };
    this.sun = [24, 95, 420].map((radius, i) => {
      const l = new THREE.DirectionalLight(0xffffff, 1); l.castShadow = true; l.shadow.mapSize.set(2048, 2048); l.shadow.autoUpdate = false; l.shadow.needsUpdate = true; l.userData = { radius };
      const c = l.shadow.camera; c.left = c.bottom = -radius; c.right = c.top = radius; c.near = 1; c.far = 1400; l.shadow.bias = [-0.00012, -0.0002, -0.0005][i]; l.shadow.normalBias = [0.03, 0.09, 0.4][i]; l.shadow.radius = [1.6, 1.3, 1][i];
      if (i === 2) { c.layers.set(1); } this.scene.add(l, l.target); return l;
    });
    this.initPost(); this.timer = r.getContext().getExtension('EXT_disjoint_timer_query_webgl2'); this.queries = []; this.resize();
  }
  setQuality(q) { // 0 流畅 1 均衡 2 精致
    this.quality = q; const sz = [1024, 2048, 2048][q]; this.maxDpr = [1, 1.5, 2][q];
    for (const l of this.sun) if (l.shadow.mapSize.x !== sz) { l.shadow.mapSize.set(sz, sz); l.shadow.map?.dispose(); l.shadow.map = null; l.shadow.needsUpdate = true; }
    const s = q ? 4 : 2; if (this.rt.samples !== s) { this.rt.samples = s; this.rt.dispose(); } this.resize();
  }
  initPost() {
    const H = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.rt = new THREE.WebGLRenderTarget(4, 4, { ...H, depthBuffer: true, samples: 4 }); this.rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); this.rt.depthTexture.minFilter = this.rt.depthTexture.magFilter = THREE.NearestFilter;
    this.ao = new THREE.WebGLRenderTarget(4, 4, { ...H, type: THREE.UnsignedByteType }); this.ao2 = this.ao.clone(); this.ssr = new THREE.WebGLRenderTarget(4, 4, H); this.shaft = new THREE.WebGLRenderTarget(4, 4, H);
    this.bl = [0, 1, 2, 3, 4, 5].map(() => new THREE.WebGLRenderTarget(4, 4, H));
    const u = this.u = { tDepth: { value: this.rt.depthTexture }, uProj: { value: new THREE.Vector4() }, uNF: { value: new THREE.Vector2() }, uS: { value: new THREE.Vector2(1, 1) }, uPx: { value: new THREE.Vector2() } };
    this.pAO = new Pass(DEPTH + /* glsl */`
uniform vec2 uPx; uniform float uFr;
void main() {
  float z = linZ( vUv ); if ( z > 260. ) { gl_FragColor = vec4( 1. ); return; }
  vec3 p = viewPos( vUv, z ); vec2 e = uPx * 1.5;
  float zl = linZ( vUv - vec2( e.x, 0. ) ), zr = linZ( vUv + vec2( e.x, 0. ) ), zd = linZ( vUv - vec2( 0., e.y ) ), zu = linZ( vUv + vec2( 0., e.y ) );
  vec3 dx = abs( zl - z ) < abs( zr - z ) ? p - viewPos( vUv - vec2( e.x, 0. ), zl ) : viewPos( vUv + vec2( e.x, 0. ), zr ) - p;
  vec3 dy = abs( zd - z ) < abs( zu - z ) ? p - viewPos( vUv - vec2( 0., e.y ), zd ) : viewPos( vUv + vec2( 0., e.y ), zu ) - p;
  vec3 n = normalize( cross( dx, dy ) );
  float R = mix( .9, 3.2, smoothstep( 6., 90., z ) ), rs = clamp( R / ( z * uProj.y * 2. ), uPx.y * 3., .22 ), a = ign( gl_FragCoord.xy ) * 6.2832, o = 0.;
  for ( int i = 0; i < 10; i ++ ) {
    float t = ( float( i ) + .6 ) / 10., b = a + float( i ) * 2.39996; vec2 q = vUv + vec2( cos( b ) * uProj.y / uProj.x, sin( b ) ) * rs * t;
    vec3 v = viewPos( q, linZ( q ) ) - p; float d2 = dot( v, v ), vn = dot( v, n ) - .012 * z * .12 - .01; o += max( vn, 0. ) / ( d2 + .06 ) * step( d2, R * R * 1.6 ) * R;
  }
  gl_FragColor = vec4( mix( pow( clamp( 1. - o * .21, 0., 1. ), 1.25 ), 1., smoothstep( 150., 260., z ) ), clamp( z / 300., 0., 1. ), 0., 1. );
}`, { ...u });
    this.pBlur = new Pass(/* glsl */`uniform sampler2D tAO; uniform vec2 uDir, uS; void main() { vec4 c = texture2D( tAO, vUv * uS ); float s = c.r, w = 1.; for ( int i = -3; i <= 3; i ++ ) { if ( i == 0 ) continue; vec2 q = clamp( vUv + uDir * float( i ), vec2( 0. ), vec2( .998 ) ); vec4 t = texture2D( tAO, q * uS ); float k = exp( - abs( t.g - c.g ) * 420. / ( .3 + c.g * 12. ) ) * ( 1. - abs( float( i ) ) * .2 ); s += t.r * k; w += k; } gl_FragColor = vec4( s / w, c.g, 0., 1. ); }`, { tAO: { value: null }, uDir: { value: new THREE.Vector2() }, uS: u.uS });
    // 湿路面和水面：颜色缓冲的 alpha 记录反射强度，只对这些像素做屏幕空间反射
    this.pSSR = new Pass(DEPTH + /* glsl */`
uniform sampler2D tCol, uNoise; uniform mat4 uV, uIV, uP; uniform vec3 uCam; uniform float uTime, uRain;
void main() {
  float m = 1. - texture2D( tCol, vUv * uS ).a; if ( m < .02 ) { gl_FragColor = vec4( 0. ); return; }
  float z = linZ( vUv ); vec3 p = viewPos( vUv, z ), w = ( uIV * vec4( p, 1. ) ).xyz, v = normalize( w - uCam );
  bool sea = w.y < .7; vec2 n2 = ( texture2D( uNoise, w.xz * ( sea ? .021 : .09 ) + uTime * ( sea ? .012 : 0. ) ).rg + texture2D( uNoise, w.zx * ( sea ? .047 : .31 ) - uTime * ( sea ? .017 : .05 * uRain ) ).ba - 1. ) * ( sea ? .1 : .035 + .03 * uRain );
  vec3 n = normalize( vec3( n2.x, 1., n2.y ) ), r = reflect( v, n ); r.y = max( r.y, .015 ); vec3 rv = ( uV * vec4( r, 0. ) ).xyz;
  float t = .25 + z * .012, st = .32 + z * .02, j = ign( gl_FragCoord.xy + fract( uTime ) * 7. ); t += st * j; vec4 hit = vec4( 0. ); float pt = t;
  for ( int i = 0; i < 26; i ++ ) {
    vec3 q = p + rv * t; if ( q.z > -.2 ) break; vec4 c = uP * vec4( q, 1. ); vec2 s = c.xy / c.w * .5 + .5; if ( s.x < 0. || s.x > 1. || s.y < 0. || s.y > 1. ) break;
    float d = linZ( s ), e = - q.z - d;
    if ( e > 0. && e < st * 1.6 + .5 ) {
      float a = pt, b = t; for ( int k = 0; k < 4; k ++ ) { float h = ( a + b ) * .5; vec3 g = p + rv * h; vec4 cc = uP * vec4( g, 1. ); s = cc.xy / cc.w * .5 + .5; if ( - g.z > linZ( s ) ) b = h; else a = h; }
      vec2 f = smoothstep( vec2( 0. ), vec2( .08 ), s ) * smoothstep( vec2( 1. ), vec2( .92 ), s ); hit = vec4( min( texture2D( tCol, min( s, .998 ) * uS ).rgb, vec3( 5. ) ), f.x * f.y ); break;
    }
    pt = t; t += st; st *= 1.19;
  }
  float fr = .06 + .94 * pow( 1. - max( dot( - v, vec3( 0., 1., 0. ) ), 0. ), sea ? 5. : 3.5 ); hit.a *= m * clamp( fr * 1.5, 0., 1. ) * smoothstep( 420., 200., z ); gl_FragColor = vec4( hit.rgb * hit.a, hit.a );
}`, { ...u, tCol: { value: this.rt.texture }, uNoise: G.uNoise, uTime: G.uTime, uRain: G.uRain, uV: { value: this.cam.matrixWorldInverse }, uIV: { value: this.cam.matrixWorld }, uP: { value: this.cam.projectionMatrix }, uCam: { value: this.cam.position } });
    this.pDown = new Pass(/* glsl */`uniform sampler2D tSrc; uniform vec2 uPx, uS; uniform float uFirst; vec3 g( vec2 o ) { return min( texture2D( tSrc, min( vUv + o * uPx, vec2( .998 ) ) * uS ).rgb, vec3( 30. ) ); }
void main() { vec3 c = g( vec2( 0. ) ) * .25 + ( g( vec2( 1.5, .5 ) ) + g( vec2( -1.5, -.5 ) ) + g( vec2( .5, -1.5 ) ) + g( vec2( -.5, 1.5 ) ) ) * .1875; if ( uFirst > 0. ) { float l = max( c.r, max( c.g, c.b ) ) * uFirst; c *= smoothstep( .85, 2.6, l ); } gl_FragColor = vec4( c, 1. ); }`, { tSrc: { value: null }, uPx: { value: new THREE.Vector2() }, uS: { value: new THREE.Vector2(1, 1) }, uFirst: { value: 0 } });
    this.pUp = new Pass(/* glsl */`uniform sampler2D tSrc; uniform vec2 uPx; void main() { vec3 c = vec3( 0. ); c += texture2D( tSrc, vUv ).rgb * 4.; c += ( texture2D( tSrc, vUv + vec2( uPx.x, 0. ) ).rgb + texture2D( tSrc, vUv - vec2( uPx.x, 0. ) ).rgb + texture2D( tSrc, vUv + vec2( 0., uPx.y ) ).rgb + texture2D( tSrc, vUv - vec2( 0., uPx.y ) ).rgb ) * 2.; c += texture2D( tSrc, vUv + uPx ).rgb + texture2D( tSrc, vUv - uPx ).rgb + texture2D( tSrc, vUv + vec2( uPx.x, - uPx.y ) ).rgb + texture2D( tSrc, vUv + vec2( - uPx.x, uPx.y ) ).rgb; gl_FragColor = vec4( c / 16., .85 ); }`, { tSrc: { value: null }, uPx: { value: new THREE.Vector2() } });
    this.pUp.mat.transparent = true; this.pUp.mat.blending = THREE.CustomBlending; this.pUp.mat.blendSrc = THREE.SrcAlphaFactor; this.pUp.mat.blendDst = THREE.OneFactor;
    this.pShaft = new Pass(DEPTH + /* glsl */`uniform sampler2D tCol; uniform vec3 uSunS; void main() { vec2 d = ( uSunS.xy - vUv ) / 24. * .85, q = vUv + d * ign( gl_FragCoord.xy ); vec3 c = vec3( 0. ); float w = 1.; for ( int i = 0; i < 24; i ++ ) { if ( q.x > 0. && q.y > 0. && q.x < 1. && q.y < 1. ) { float s = step( 5000., linZ( q ) ); c += min( texture2D( tCol, q * uS ).rgb, vec3( 6. ) ) * s * w; } w *= .955; q += d; } float f = smoothstep( 1.1, .1, distance( vUv, uSunS.xy ) ); gl_FragColor = vec4( c / 24. * uSunS.z * f, 1. ); }`, { ...u, tCol: { value: this.rt.texture }, uSunS: { value: new THREE.Vector3() } });
    this.pFinal = new Pass(DEPTH + /* glsl */`
uniform sampler2D tCol, tAO, tSSR, tBloom, tShaft; uniform vec2 uPx, uOut; uniform float uExp, uTime, uBlur, uHurt, uSat, uCon, uFx, uDesat; uniform vec3 uTint; uniform mat4 uRe;
vec3 agx( vec3 c ) { // 高光柔和的胶片曲线
  c = mat3( .842479, .0423282, .0423756, .0784336, .878468, .0784336, .0792237, .0791661, .879142 ) * c; c = clamp( ( log2( max( c, 1e-6 ) ) + 12.47393 ) / 16.5, 0., 1. );
  vec3 x2 = c * c, x4 = x2 * x2; c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + .4298 * x2 + .1191 * c - .00232;
  float l = dot( c, vec3( .2126, .7152, .0722 ) ); c = l + ( pow( max( c, 0. ), vec3( 1.3 ) ) - l ) * 1.22; c = mat3( 1.19688, -.0528969, -.0529716, -.0980209, 1.1519, -.0980434, -.0990297, -.0989612, 1.15107 ) * c; return max( c, 0. );
}
vec3 col( vec2 q ) { return texture2D( tCol, clamp( q, vec2( .001 ), vec2( .999 ) ) * uS ).rgb; }
void main() {
  vec2 uv = vUv; vec3 c = col( uv );
  float raw = texture2D( tDepth, uv * uS ).r;
  if ( uBlur > .001 ) { vec4 p = uRe * vec4( vec3( uv, raw ) * 2. - 1., 1. ); vec2 v = ( uv - ( p.xy / p.w * .5 + .5 ) ) * uBlur; float l = length( v ); if ( l > .0004 ) { v *= min( 1., .035 / l ); float j = ign( gl_FragCoord.xy ) - .5; for ( int i = 1; i < 7; i ++ ) c += col( uv + v * ( ( float( i ) + j ) / 7. - .5 ) ); c /= 7.; } }
  else { vec3 s = col( uv + vec2( uPx.x, 0. ) ) + col( uv - vec2( uPx.x, 0. ) ) + col( uv + vec2( 0., uPx.y ) ) + col( uv - vec2( 0., uPx.y ) ); vec3 d = c - s * .25; c = max( c + d * .32 / ( 1. + 3. * dot( abs( d ), vec3( 1. ) ) / ( dot( c, vec3( .5 ) ) + .05 ) ), 0. ); }
  if ( uFx > .5 ) { float ao = texture2D( tAO, uv * uS ).r; c *= mix( vec3( ao ), vec3( 1. ), clamp( c * .28 * uExp, 0., .7 ) ) ; vec4 r = vec4( 0. ); float ra = ign( gl_FragCoord.xy ) * 6.283; for ( int i = 0; i < 8; i ++ ) { float t = sqrt( ( float( i ) + .5 ) / 8. ) * 7., b = ra + float( i ) * 2.4; r += texture2D( tSSR, min( uv + vec2( cos( b ) * .7, sin( b ) * 1.5 ) * t * uPx, vec2( .997 ) ) * uS ); } r *= .125; c = c * ( 1. - r.a ) + r.rgb; }
  c += texture2D( tBloom, uv ).rgb * .055 + texture2D( tShaft, uv ).rgb;
  vec2 q = uv - .5; c *= 1. - dot( q, q ) * .42; c = agx( c * uExp * uTint );
  float l = dot( c, vec3( .2126, .7152, .0722 ) ); c = mix( vec3( l ), c, uSat * ( 1. - uDesat ) ); c = ( c - .5 ) * uCon + .5;
  c = mix( c, vec3( .5, .03, .02 ) * ( .4 + l ), uHurt * smoothstep( .15, .6, length( q ) ) );
  c = pow( max( c, 0. ), vec3( 1. / 2.2 ) ); c += ( ign( gl_FragCoord.xy + fract( uTime ) * 61. ) - .5 ) / 200.; gl_FragColor = vec4( c, 1. );
}`, { ...u, tCol: { value: this.rt.texture }, tAO: { value: this.ao.texture }, tSSR: { value: this.ssr.texture }, tBloom: { value: this.bl[0].texture }, tShaft: { value: this.shaft.texture }, uOut: { value: new THREE.Vector2() }, uExp: { value: 1 }, uTime: G.uTime, uBlur: { value: 0 }, uHurt: { value: 0 }, uDesat: { value: 0 }, uSat: { value: 1 }, uCon: { value: 1 }, uFx: { value: 1 }, uTint: { value: this.grade.tint }, uRe: { value: new THREE.Matrix4() } });
    this.prevVP = new THREE.Matrix4(); this.vp = new THREE.Matrix4(); this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true;
  }
  resize() {
    const w = innerWidth || 1280, h = innerHeight || 720, dpr = Math.min(devicePixelRatio || 1, this.maxDpr || 2); this.r.setPixelRatio(1); this.r.setSize(Math.round(w * dpr), Math.round(h * dpr), false);
    this.W = Math.round(w * dpr); this.H = Math.round(h * dpr); this.cam.aspect = w / h; const q = (n, k) => Math.max(2, Math.ceil(n / k));
    this.rt.setSize(this.W, this.H); for (const t of [this.ao, this.ao2, this.ssr]) t.setSize(q(this.W, 2), q(this.H, 2)); this.shaft.setSize(q(this.W, 4), q(this.H, 4)); this.bl.forEach((t, i) => t.setSize(q(this.W, 2 << i), q(this.H, 2 << i)));
  }
  shadows(focus, dir) { // 近处每帧更新，远处轮流更新
    const f = this.frame, s = this.sunState ||= { d: new THREE.Vector3() }, moved = s.d.distanceToSquared(dir) > 1e-7; if (moved) s.d.copy(dir);
    this.sun.forEach((l, i) => {
      const due = i === 0 || (i === 1 ? f % 2 === 0 : f % 8 === 3) || !l.shadow.map || this.forceShadow; if (!due) return;
      const R = l.userData.radius, t = l.target.position, k = [0.62, 0.72, 0.6][i]; _f.set(0, 0, -1).applyQuaternion(this.cam.quaternion); _f.y = 0; _f.normalize(); t.copy(focus).addScaledVector(_f, R * k);
      // 对齐到贴图像素，避免阴影边缘闪动
      _q.setFromUnitVectors(_z, dir); _iq.copy(_q).invert(); t.applyQuaternion(_iq); const px = R * 2 / l.shadow.mapSize.x; t.x = Math.round(t.x / px) * px; t.y = Math.round(t.y / px) * px; t.applyQuaternion(_q);
      l.position.copy(t).addScaledVector(dir, 700); l.updateMatrixWorld(); l.target.updateMatrixWorld(); l.shadow.needsUpdate = true;
    });
  }
  render(sunScreen) {
    const r = this.r, gl = r.getContext(), cam = this.cam, s = this.scale; this.frame++; r.info.reset();
    let q = null; if (this.timer && this.queries.length < 4) { q = gl.createQuery(); gl.beginQuery(this.timer.TIME_ELAPSED_EXT, q); }
    const w = Math.round(this.W * s), h = Math.round(this.H * s), sx = w / this.W, sy = h / this.H; this.rt.viewport.set(0, 0, w, h); this.rt.scissor.set(0, 0, w, h); this.rt.scissorTest = true;
    r.setRenderTarget(this.rt); r.render(this.scene, cam); this.calls = r.info.render.calls; this.tris = r.info.render.triangles;
    const t = Math.tan(cam.fov * Math.PI / 360), u = this.u; u.uProj.value.set(t * cam.aspect, t, 0, 0); u.uNF.value.set(cam.near, cam.far); u.uS.value.set(sx, sy); u.uPx.value.set(1 / w, 1 / h);
    const half = (rt) => { const a = Math.max(1, Math.floor(rt.width * sx)), b = Math.max(1, Math.floor(rt.height * sy)); rt.viewport.set(0, 0, a, b); return rt; }, fx = this.quality > 0;
    if (fx) {
      this.pAO.u.uPx.value.set(2 / w, 2 / h); this.pAO.render(r, half(this.ao)); const b = this.pBlur.u;
      b.tAO.value = this.ao.texture; b.uDir.value.set(2 / w, 0); this.pBlur.render(r, half(this.ao2)); b.tAO.value = this.ao2.texture; b.uDir.value.set(0, 2 / h); this.pBlur.render(r, half(this.ao)); u.uPx.value.set(1 / w, 1 / h);
      this.pSSR.render(r, half(this.ssr));
    }
    const d = this.pDown.u; for (let i = 0; i < this.bl.length; i++) { const src = i ? this.bl[i - 1] : this.rt; d.tSrc.value = src.texture; d.uS.value.set(i ? 1 : sx, i ? 1 : sy); d.uPx.value.set(1 / (i ? src.width : w), 1 / (i ? src.height : h)); d.uFirst.value = i ? 0 : this.exposure; this.pDown.render(r, this.bl[i]); }
    r.autoClear = false; for (let i = this.bl.length - 1; i > 0; i--) { const src = this.bl[i]; this.pUp.u.tSrc.value = src.texture; this.pUp.u.uPx.value.set(1 / src.width, 1 / src.height); this.pUp.render(r, this.bl[i - 1]); } r.autoClear = true;
    const F = this.pFinal.u, sh = sunScreen && sunScreen.z > 0.002; if (sh) { this.pShaft.u.uSunS.value.copy(sunScreen); this.pShaft.render(r, this.shaft); } F.tShaft.value = sh ? this.shaft.texture : this.black;
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); F.uRe.value.copy(this.vp).invert().premultiply(this.prevVP); this.prevVP.copy(this.vp);
    F.uExp.value = this.exposure; F.uBlur.value = fx ? this.blur : 0; F.uHurt.value = this.hurt; F.uDesat.value = this.desat || 0; F.uSat.value = this.grade.sat; F.uCon.value = this.grade.contrast; F.uFx.value = fx ? 1 : 0;
    this.pFinal.render(r, null);
    if (q) { gl.endQuery(this.timer.TIME_ELAPSED_EXT); this.queries.push(q); }
    if (this.queries.length && gl.getQueryParameter(this.queries[0], gl.QUERY_RESULT_AVAILABLE)) { const o = this.queries.shift(); if (!gl.getParameter(this.timer.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(o, gl.QUERY_RESULT) / 1e6; this.gpuMs = this.gpuMs ? this.gpuMs * 0.9 + ms * 0.1 : ms; } gl.deleteQuery(o); }
  }
  adapt(ms) { // ms：最近的平均帧间隔
    if (this.locked || this.frame % 20) return; const target = this.targetMs || 16.7, g = this.gpuMs;
    if (ms > target * 1.18 && (!g || g > target * 0.72)) this.scale = Math.max(this.minScale, this.scale - 0.05); else if (g ? g < target * 0.62 : ms < target * 1.04 && this.frame % 120 === 0) this.scale = Math.min(this.maxScale, this.scale + 0.02);
  }
}
const _f = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1), _q = new THREE.Quaternion(), _iq = new THREE.Quaternion();
