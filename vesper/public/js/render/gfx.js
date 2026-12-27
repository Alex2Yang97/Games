// 渲染核心：共享着色器、级联阴影、后期处理、动态分辨率。
import * as THREE from 'three';
import { Pass, DEPTH, VEL } from './pass.js';
import { passGI, passBlur, passFog, passComp, passTAA } from './post.js';
export { Pass };

// ---- 所有材质共用的 uniform，改一处处处生效 ----
export const G = {
  uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) },
  uFogCol: { value: new THREE.Color(0.6, 0.7, 0.8) }, uFogSun: { value: new THREE.Color(1, 0.8, 0.6) }, uFogK: { value: new THREE.Vector3(0.0002, 0.012, 0) }, // 密度、随高度衰减
  uWet: { value: 0 }, uNight: { value: 0 }, uRain: { value: 0 }, uLampMap: { value: null }, uLampRect: { value: new THREE.Vector4(0, 0, 1 / 320, 1) }, uLampK: { value: 1 },
  uNoise: { value: null }, uAlb: { value: null }, uNor: { value: null }, uWind: { value: new THREE.Vector2(1, 0.4) }, uFlash: { value: 0 }, uAmb: { value: new THREE.Color(0, 0, 0) },
  uWt: { value: 0 }, uSea: { value: 0.6 }, uUnder: { value: 0 }, uDeepC: { value: new THREE.Color(0.01, 0.1, 0.12) },
  uPbA: { value: null }, uPbB: { value: null }, uPbPA: { value: new THREE.Vector3() }, uPbPB: { value: new THREE.Vector3() }, uPbK: { value: 0 }, uPbOn: { value: 0 }, uPbW: { value: 0 }, // 街景倒影：旧、新两张和各自的位置，过渡到哪了，能不能用，是不是正在画它
  uCloud: { value: 0.3 }, uRmN: { value: 0 }, uRmA: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) }, uRmB: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) }, uRmC: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) }, // 附近的室内：中心与朝向、半宽半深与上下高度、灯光颜色
};
// 云的覆盖和投在地上的影子，天上和地上用同一套
export const CLOUDS = /* glsl */`
uniform sampler2D uNoise; uniform float uCloud, uTime; uniform vec3 uSunDir;
float cloudCov( vec2 p ) { p = p * 5.2e-5 + uTime * vec2( .00021, .00012 ); float a = texture2D( uNoise, p ).r * .62 + texture2D( uNoise, p * 2.9 + .37 ).g * .38, th = mix( .66, .2, uCloud ); return smoothstep( th, th + mix( .2, .3, uCloud ), a ); }
float cloudShade( vec3 p ) { return 1. - .8 * smoothstep( .15, .75, cloudCov( p.xz + uSunDir.xz / max( uSunDir.y, .12 ) * ( 1300. - p.y ) ) ); }
`;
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
// 水下的光：越远越蓝，往上看亮、往下看暗，阳光穿过波浪聚成一道道光柱
export const DEEP = `vec3 deepFog( vec3 col, vec3 r ) { float d = length( r ); vec3 v = r / max( d, 1e-3 ), c = uDeepC * exp( min( cameraPosition.y, 0. ) * .035 ) * mix( .3, 1.75, smoothstep( -.75, .95, v.y ) );
  float L = min( d, 34. ), s = 0.; vec2 sl = uSunDir.xz / max( uSunDir.y, .25 ); float j = fract( 52.98 * fract( dot( gl_FragCoord.xy, vec2( .0671, .00584 ) ) ) ); for ( int i = 0; i < 5; i ++ ) { float t = L * ( float( i ) + j ) / 5.; vec3 q = cameraPosition + v * t; vec2 p = q.xz - sl * q.y; float a = texture2D( uNoise, p * .023 + uTime * .006 ).a, b = texture2D( uNoise, p * .029 - uTime * .005 + .4 ).a; s += pow( max( 1. - abs( a - b ) * 2.6, 0. ), 7. ) * exp( min( q.y, 0. ) * .06 ) * step( q.y, 0. ); }
  c += vec3( .25, .85, .8 ) * uDeepC.g * s * .2 * L * .06 * ( .5 + 1.6 * pow( max( dot( v, uSunDir ), 0. ), 3. ) ); return mix( c, col * exp( - d * vec3( .1, .026, .02 ) ), exp( - d * .034 ) ); }`;
export const GLOBALS = CLOUDS + /* glsl */`
varying vec3 vWPos;
uniform float uWet, uNight, uRain, uLampK, uFlash, uUnder, uPbW; uniform vec3 uDeepC;
uniform int uRmN; uniform vec4 uRmA[ 4 ], uRmB[ 4 ], uRmC[ 4 ];
uniform vec3 uSunCol, uFogCol, uFogSun, uFogK, uAmb;
uniform vec4 uLampRect;
uniform sampler2D uLampMap;
uniform highp sampler2DArray uAlb, uNor;
vec3 atmosFog( vec3 col, vec3 wp ) {
  vec3 d = wp - cameraPosition; float dist = length( d ); vec3 v = d / max( dist, 1e-3 );
  float k = uFogK.y, dy = d.y * k, a = exp( - max( cameraPosition.y, 0. ) * k ), f = uFogK.x * a * dist * ( abs( dy ) > 1e-3 ? ( 1. - exp( - dy ) ) / dy : 1. ) + dist * uFogK.z;
  float s = pow( max( dot( v, uSunDir ), 0. ), 8. );
  return mix( col, mix( uFogCol, uFogSun, s ), 1. - exp( - f ) );
}
${DEEP}
vec3 lampLight( vec3 wp, vec3 n ) {
  vec2 q = ( wp.xz - uLampRect.xy ) * uLampRect.z; float e = max( abs( q.x ), abs( q.y ) ); if ( e > .5 ) return vec3( 0. );
  vec4 t = texture2D( uLampMap, q + .5 ); float l = t.r + t.g + t.b; if ( l < 1e-4 ) return vec3( 0. );
  float h = wp.y - t.a / l; return t.rgb * smoothstep( 13., 2.5, h ) * smoothstep( -6., -1.5, h ) * ( .62 + .38 * n.y ) * smoothstep( .5, .45, e ) * uLampK;
}
/* 在不在室内：天光挡在外面，换成天花板上一排排灯 */
float gIn = 0.; vec3 gRl = vec3( 0. );
// 这两段每种材质都会用到：循环固定四次、不中途跳出（苹果显卡上带跳转的循环会拖慢整个着色器）
float roomIn( int i, vec3 p, vec2 q, vec4 b, float y0 ) { return step( float( i ) + .5, float( uRmN ) ) * step( abs( q.x ), b.x ) * step( abs( q.y ), b.y ) * step( b.z - y0, p.y ) * step( p.y, b.w + .05 ); }
float roomSun( vec3 p ) { float s = 1.; if ( uRmN > 0 ) for ( int i = 0; i < 4; i ++ ) { vec4 a = uRmA[ i ], b = uRmB[ i ]; vec2 d = p.xz - a.xy, q = vec2( d.x * a.z - d.y * a.w, d.x * a.w + d.y * a.z ); s = mix( s, smoothstep( .3, .42, b.w - p.y ) * ( 1. - smoothstep( 4.5, 6., b.y - q.y ) ), roomIn( i, p, q, b, .1 ) * step( q.y, b.y - .1 ) ); } return s; } // 太阳只能从窗户照进来，够不到天花板和最里面
void indoor( vec3 p, vec3 n ) { if ( uRmN > 0 ) for ( int i = 0; i < 4; i ++ ) { vec4 a = uRmA[ i ], b = uRmB[ i ]; vec2 d = p.xz - a.xy, q = vec2( d.x * a.z - d.y * a.w, d.x * a.w + d.y * a.z ), l = ( floor( q / 2.8 ) + .5 ) * 2.8 - q; float k = roomIn( i, p, q, b, .3 );
  vec3 v = vec3( l.x, b.w - .25 - p.y, l.y ), nl = vec3( n.x * a.z - n.z * a.w, n.y, n.x * a.w + n.z * a.z ); float g = max( smoothstep( 0., 1.6, b.y - q.y ), .82 * step( nl.z, - .5 ) * step( q.y, b.y - .1 ) ), r2 = max( dot( v, v ), 1e-3 );
  gIn = mix( gIn, g, k ); gRl = mix( gRl, uRmC[ i ].rgb * ( .42 + .22 * n.y + 1.9 * max( dot( nl, v ) / sqrt( r2 ), 0. ) / ( 1. + r2 * .42 ) ), k ); } }
#ifdef PROBE
uniform highp samplerCube uPbA, uPbB; uniform vec3 uPbPA, uPbPB; uniform float uPbK, uPbOn;
vec3 pbTap( highp samplerCube T, vec3 c, vec3 p, vec3 r, float lod ) { vec3 o = p - c, d = normalize( o + r * 14. ); float b = dot( o, r ), oo = dot( o, o ), own = 0.; /* 沿反射方向走到存下的距离处，迭代两次就够准，第三次只看照到的是不是自己。距离为负的是路上的车：离得太近就是车自己，不能照见自己 */
  for ( int i = 0; i < 3; i ++ ) { float a = textureLod( T, d, i < 2 ? 1. : 0. ).a, R = abs( a ); own = a < 0. && distance( d * R, o ) < 5.5 ? 1. : 0.; if ( R < 1.5 || own > .5 ) R = 4000.; R = max( R, sqrt( oo ) * 1.02 + .3 ); if ( i < 2 ) d = normalize( o + r * ( sqrt( max( b * b - oo + R * R, 0. ) ) - b ) ); }
  return min( textureLod( T, own > .5 ? r : d, own > .5 ? max( lod, 4.5 ) : lod ).rgb, vec3( 24. ) ); }
float pbFade( vec3 p ) { return uPbOn * smoothstep( 80., 45., distance( p, uPbPB ) ); }
vec3 probe( vec3 p, vec3 r, float rough ) { float lod = rough * ( 1.7 - .7 * rough ) * 7.; if ( rough > .28 ) return min( mix( textureLod( uPbA, r, lod ).rgb, textureLod( uPbB, r, lod ).rgb, uPbK ), vec3( 24. ) ); /* 糊成一片的反射用不着修正视差 */ return mix( pbTap( uPbA, uPbPA, p, r, lod ), pbTap( uPbB, uPbPB, p, r, lod ), uPbK ); }
#endif
vec4 alb( float layer, vec2 uv ) { vec4 t = texture( uAlb, vec3( uv, layer ) ); t.rgb *= t.rgb; return t; }
vec4 nor( float layer, vec2 uv ) { return texture( uNor, vec3( uv, layer ) ); }
`;
C.fog_pars_fragment = GLOBALS;
C.fog_fragment = '#ifdef CLEARGL\ngl_FragColor.rgb = max( atmosFog( gl_FragColor.rgb, vWPos ) - atmosFog( vec3( 0. ), vWPos ) * ( 1. - gl_FragColor.a ), 0. );\n#else\ngl_FragColor.rgb = uUnder > .5 ? deepFog( gl_FragColor.rgb, vWPos - cameraPosition ) : atmosFog( gl_FragColor.rgb, vWPos );\n#ifdef SEA\nif ( uUnder < .5 ) { vec3 sd = normalize( vWPos - cameraPosition ); gl_FragColor.rgb = mix( gl_FragColor.rgb, mix( uFogCol, uFogSun, pow( max( dot( sd, uSunDir ), 0. ), 8. ) ), smoothstep( 1500., 7500., length( vWPos - cameraPosition ) ) * .92 ); }\n#endif\n#endif';
C.opaque_fragment = `#ifdef OPAQUE
#ifdef CARPB
#define PBS -
#else
#define PBS
#endif
diffuseColor.a = uPbW > .5 ? PBS max( 1.6, length( vWPos - cameraPosition ) ) : 1.0 - gReflect;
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
    directLight.color *= sh * cloudShade( vWPos ); if ( uRmN > 0 ) directLight.color *= roomSun( vWPos ); if ( vWPos.y < -.25 && uUnder > .5 ) { float ca = texture2D( uNoise, vWPos.xz * .11 + uTime * .013 ).a - texture2D( uNoise, vWPos.xz * .13 - uTime * .011 + .5 ).a; directLight.color *= exp( vWPos.y * vec3( .16, .05, .035 ) ) * ( .45 + 2.2 * pow( 1. - abs( ca ) * 2.2, 5. ) ); }
  }
  #endif
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif
` + s.slice(b).replace('vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );', 'vec3 irradiance = getAmbientLightIrradiance( ambientLightColor ) + uAmb;\n\t{ vec3 wnI = inverseTransformDirection( geometryNormal, viewMatrix ); if ( uRmN > 0 ) indoor( vWPos, wnI ); irradiance += lampLight( vWPos, wnI ); }');
C.lights_fragment_maps += `
#if defined( PROBE ) && defined( RE_IndirectSpecular )
{ float pf = pbFade( vWPos ); if ( pf > 0. && uPbW < .5 ) {
  if ( material.roughness < .5 ) { float rk = pf * smoothstep( .5, .36, material.roughness ); vec3 rv = inverseTransformDirection( reflect( - geometryViewDir, geometryNormal ), viewMatrix ); radiance = mix( radiance, probe( vWPos, rv, material.roughness ), rk ); }
  #ifdef USE_CLEARCOAT
  if ( material.clearcoat > .01 ) { vec3 rv = inverseTransformDirection( reflect( - geometryViewDir, geometryClearcoatNormal ), viewMatrix ); clearcoatRadiance = mix( clearcoatRadiance, probe( vWPos, rv, material.clearcoatRoughness ), pf ); }
  #endif
} }
#endif
`;
C.lights_fragment_maps += '\n#if defined( RE_IndirectDiffuse )\nirradiance = irradiance * ( 1. - .94 * gIn ) + gRl * gIn * 3.14;\n#endif\n#if defined( RE_IndirectSpecular )\nradiance = mix( radiance, gRl * .5, gIn * .88 );\n#endif\n';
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
    const H = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }, P = { ...H, type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat }, T = (o) => new THREE.WebGLRenderTarget(4, 4, o);
    this.rt = T({ ...H, depthBuffer: true, samples: 4 }); this.rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); this.rt.depthTexture.minFilter = this.rt.depthTexture.magFilter = THREE.NearestFilter;
    this.ao = T(H); this.ao2 = T(H); this.ssr = T(H); this.shaft = T(H); this.fog = T(H); this.cmp = T(P); this.hist = [T(H), T(H)]; this.bl = [0, 1, 2, 3, 4, 5].map(() => T(P));
    const u = this.u = { tDepth: { value: this.rt.depthTexture }, uProj: { value: new THREE.Vector4() }, uNF: { value: new THREE.Vector2() }, uS: { value: new THREE.Vector2(1, 1) }, uPx: { value: new THREE.Vector2() }, uFr: { value: 0 }, uV2P: { value: new THREE.Matrix4() }, uObI: { value: Array.from({ length: 6 }, () => new THREE.Matrix4()) }, uObP: { value: Array.from({ length: 6 }, () => new THREE.Matrix4()) }, uObH: { value: Array.from({ length: 6 }, () => new THREE.Vector3()) }, uObN: { value: 0 } };
    this.pGI = passGI(u, this.rt.texture); this.pBlur = passBlur(u); this.pFog = passFog(u); this.pFog.u.uIV.value = this.cam.matrixWorld; this.pFog.u.uCam.value = this.cam.position; this.pComp = passComp(u, this.rt.texture); this.pTAA = passTAA(u); this.pTAA.u.tCol.value = this.cmp.texture; this.movers = []; this.was = new Map();
    // 湿路面和水面：颜色缓冲的 alpha 记录反射强度，只对这些像素做屏幕空间反射
    this.pSSR = new Pass(DEPTH + /* glsl */`
uniform sampler2D tCol, uNoise; uniform mat4 uV, uIV, uP; uniform vec3 uCam; uniform float uTime, uRain;
void main() {
  float m = 1. - texture2D( tCol, vUv * uS ).a; if ( m < .02 ) { gl_FragColor = vec4( 0. ); return; }
  float z = linZ( vUv ); vec3 p = viewPos( vUv, z ), w = ( uIV * vec4( p, 1. ) ).xyz, v = normalize( w - uCam );
  bool sea = w.y < 1.4; vec2 n2 = ( texture2D( uNoise, w.xz * ( sea ? .021 : .09 ) + uTime * ( sea ? .012 : 0. ) ).rg + texture2D( uNoise, w.zx * ( sea ? .047 : .31 ) - uTime * ( sea ? .017 : .05 * uRain ) ).ba - 1. ) * ( sea ? .1 : .035 + .03 * uRain );
  vec3 n = normalize( vec3( n2.x, 1., n2.y ) ), r = reflect( v, n ); r.y = max( r.y, .015 ); vec3 rv = ( uV * vec4( r, 0. ) ).xyz;
  float t = .25 + z * .012, st = .32 + z * .02, j = ign( gl_FragCoord.xy ); t += st * j; vec4 hit = vec4( 0. ); float pt = t;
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
    this.pFinal = new Pass(DEPTH + VEL + /* glsl */`
uniform sampler2D tCol, tBloom, tShaft; uniform vec2 uOut; uniform float uExp, uTime, uBlur, uHurt, uSat, uCon, uDesat, uSharp, uFocus, uDof, uWater; uniform vec3 uTint;
vec3 agx( vec3 c ) { // 高光柔和的胶片曲线
  c = mat3( .842479, .0423282, .0423756, .0784336, .878468, .0784336, .0792237, .0791661, .879142 ) * c; c = clamp( ( log2( max( c, 1e-6 ) ) + 12.47393 ) / 16.5, 0., 1. );
  vec3 x2 = c * c, x4 = x2 * x2; c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + .4298 * x2 + .1191 * c - .00232;
  float l = dot( c, vec3( .2126, .7152, .0722 ) ); c = l + ( pow( max( c, 0. ), vec3( 1.3 ) ) - l ) * mix( .7, 1.22, smoothstep( .0, .2, l ) ); c = mat3( 1.19688, -.0528969, -.0529716, -.0980209, 1.1519, -.0980434, -.0990297, -.0989612, 1.15107 ) * c; return max( c, 0. );
}
vec3 col( vec2 q ) { return texture2D( tCol, clamp( q, vec2( .001 ), vec2( .999 ) ) ).rgb; }
float coc( float z ) { return clamp( abs( z - uFocus ) / z * uDof, 0., 1. ); }
void main() {
  vec2 uv = vUv, px = 1. / uOut; if ( uWater > .01 ) uv += vec2( sin( uv.y * 23. + uTime * 1.9 ), cos( uv.x * 19. + uTime * 1.6 ) ) * .0016 * uWater; vec3 c = col( uv );
  float raw = texture2D( tDepth, uv * uS ).r;
  if ( uDof > .001 ) { float z0 = linD( raw ), r0 = coc( z0 ), n = 1.; float j = ign( gl_FragCoord.xy ) * 6.283; for ( int i = 0; i < 28; i ++ ) { float t = sqrt( ( float( i ) + .5 ) / 28. ), b = j + float( i ) * 2.39996; vec2 q = uv + vec2( cos( b ), sin( b ) ) * t * 13. * px * uOut.y / 1080.; float zq = linZ( clamp( q, vec2( .001 ), vec2( .999 ) ) ), r = zq > z0 ? min( coc( zq ), r0 ) : coc( zq ), w = smoothstep( t - .12, t + .04, r ); vec3 s = min( col( q ), vec3( 20. ) ); w *= 1. + dot( s, vec3( .12 ) ); c += s * w; n += w; } c /= n; }
  else if ( uBlur > .001 ) { vec2 v = ( uv - prevUV( uv, linD( raw ) ) ) * uBlur; float l = length( v ); if ( l > .0004 ) { v *= min( 1., .035 / l ); float j = ign( gl_FragCoord.xy ) - .5; for ( int i = 1; i < 9; i ++ ) c += col( uv + v * ( ( float( i ) + j ) / 9. - .5 ) ); c /= 9.; } }
  { vec3 s = col( uv + vec2( px.x, 0. ) ) + col( uv - vec2( px.x, 0. ) ) + col( uv + vec2( 0., px.y ) ) + col( uv - vec2( 0., px.y ) ); vec3 d = col( uv ) - s * .25; c = max( c + d * uSharp / ( 1. + 3. * dot( abs( d ), vec3( 1. ) ) / ( dot( c, vec3( .5 ) ) + .05 ) ), 0. ); }
  c += texture2D( tBloom, uv ).rgb * .055 + texture2D( tShaft, uv ).rgb;
  vec2 q = uv - .5; c *= 1. - dot( q, q ) * .42; c = agx( c * uExp * uTint );
  float l = dot( c, vec3( .2126, .7152, .0722 ) ); c = mix( vec3( l ), c, uSat * ( 1. - uDesat ) ); { vec3 lo = .42 * pow( max( c, 1e-5 ) / .42, vec3( uCon + .24 ) ); c = mix( lo, ( c - .42 ) * uCon + .42, step( .42, c ) ); float q0 = dot( c, vec3( .2126, .7152, .0722 ) ); c = mix( vec3( q0 ) * vec3( .92, .98, 1.16 ), c, mix( .45, 1., smoothstep( .0, .035, q0 ) ) ); }
  c = mix( c, vec3( .5, .03, .02 ) * ( .4 + l ), uHurt * smoothstep( .15, .6, length( q ) ) );
  c = pow( max( c, 0. ), vec3( 1. / 2.2 ) ); c += ( ign( gl_FragCoord.xy + fract( uTime ) * 61. ) - .5 ) / 200.; gl_FragColor = vec4( c, 1. );
}`, { ...u, tCol: { value: null }, tBloom: { value: this.bl[0].texture }, tShaft: { value: this.shaft.texture }, uOut: { value: new THREE.Vector2() }, uExp: { value: 1 }, uTime: G.uTime, uBlur: { value: 0 }, uHurt: { value: 0 }, uDesat: { value: 0 }, uSat: { value: 1 }, uCon: { value: 1 }, uSharp: { value: 0.5 }, uFocus: { value: 5 }, uDof: { value: 0 }, uWater: { value: 0 }, uTint: { value: this.grade.tint } });
    this.prevVP = new THREE.Matrix4(); this.vp = new THREE.Matrix4(); this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true;
  }
  resize() {
    const w = innerWidth || 1280, h = innerHeight || 720, dpr = Math.min(devicePixelRatio || 1, this.maxDpr || 2); this.r.setPixelRatio(1); this.r.setSize(Math.round(w * dpr), Math.round(h * dpr), false);
    this.W = Math.round(w * dpr); this.H = Math.round(h * dpr); this.cam.aspect = w / h; const q = (n, k) => Math.max(2, Math.ceil(n / k));
    this.fresh = 2; for (const t of [this.rt, this.cmp, ...this.hist]) t.setSize(this.W, this.H); this.fog.setSize(q(this.W, 4), q(this.H, 4)); for (const t of [this.ao, this.ao2, this.ssr]) t.setSize(q(this.W, 2), q(this.H, 2)); this.shaft.setSize(q(this.W, 4), q(this.H, 4)); this.bl.forEach((t, i) => t.setSize(q(this.W, 2 << i), q(this.H, 2 << i)));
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
    const w = Math.round(this.W * s), h = Math.round(this.H * s), sx = w / this.W, sy = h / this.H, fx = this.quality > 0, u = this.u, P = cam.projectionMatrix; this.rt.viewport.set(0, 0, w, h); this.rt.scissor.set(0, 0, w, h); this.rt.scissorTest = true;
    const k = this.frame % 16 + 1, jx = halton(k, 2) - 0.5, jy = halton(k, 3) - 0.5; this.vp.multiplyMatrices(P, cam.matrixWorldInverse); const p8 = P.elements[8], p9 = P.elements[9]; P.elements[8] -= 2 * jx / w; P.elements[9] -= 2 * jy / h; cam.projectionMatrixInverse.copy(P).invert(); const PV = (this.pv ||= new THREE.Matrix4()).copy(this.prevVP); this.prevVP.copy(this.vp);
    { const M = this.movers, n = Math.min(6, M.length), now = this.was, old = this.was2 ||= new Map(); old.clear(); for (const [i, m] of now) old.set(i, m); now.clear(); u.uObN.value = n; for (let i = 0; i < n; i++) { const o = M[i], m = o.m.clone(); now.set(o.id, m); u.uObI.value[i].copy(m).invert().multiply(cam.matrixWorld); u.uObP.value[i].multiplyMatrices(PV, old.get(o.id) || m); u.uObH.value[i].copy(o.h); } }
    if (cam.position.distanceToSquared(this.lastPos ||= cam.position.clone()) > 49 || cam.quaternion.angleTo(this.lastRot ||= cam.quaternion.clone()) > 0.7) this.fresh = 2; this.lastPos.copy(cam.position); this.lastRot.copy(cam.quaternion); const cut = this.fresh > 0; if (cut) { this.fresh--; PV.copy(this.vp); } u.uV2P.value.multiplyMatrices(PV, cam.matrixWorld);
    r.setRenderTarget(this.rt); r.render(this.scene, cam); this.calls = r.info.render.calls; this.tris = r.info.render.triangles;
    const t = Math.tan(cam.fov * Math.PI / 360); u.uProj.value.set(t * cam.aspect, t, 0, 0); u.uNF.value.set(cam.near, cam.far); u.uS.value.set(sx, sy); u.uPx.value.set(1 / w, 1 / h); u.uFr.value = this.frame % 64;
    const vp = (rt, a = Math.max(1, Math.floor(rt.width * sx)), b = Math.max(1, Math.floor(rt.height * sy))) => { rt.viewport.set(0, 0, a, b); return rt; };
    if (fx) {
      u.uPx.value.set(2 / w, 2 / h); this.pGI.render(r, vp(this.ao)); const b = this.pBlur.u;
      b.tAO.value = this.ao.texture; b.uDir.value.set(2 / w, 0); this.pBlur.render(r, vp(this.ao2)); b.tAO.value = this.ao2.texture; b.uDir.value.set(0, 2 / h); this.pBlur.render(r, vp(this.ao)); u.uPx.value.set(1 / w, 1 / h);
      this.pSSR.render(r, vp(this.ssr)); const f = this.pFog.u; f.tS1.value = this.sun[1].shadow.map.depthTexture; f.tS2.value = this.sun[2].shadow.map.depthTexture; f.uM1.value = this.sun[1].shadow.matrix; f.uM2.value = this.sun[2].shadow.matrix; f.uShaft.value = this.haze || 0; this.pFog.render(r, vp(this.fog));
    }
    const cu = this.pComp.u; cu.tAO.value = this.ao.texture; cu.tSSR.value = this.ssr.texture; cu.tFog.value = this.fog.texture; cu.uExp.value = this.exposure; cu.uFx.value = fx ? 1 : 0; cu.uGI.value = this.gi ?? 0.9; this.pComp.render(r, vp(this.cmp, w, h));
    this.hist.reverse(); const [out, old] = this.hist, ta = this.pTAA.u; ta.tHist.value = old.texture; ta.uIn.value.set(w, h); ta.uJit.value.set(jx, jy); ta.uOut.value.set(this.W, this.H); ta.uReset.value = cut ? 1 : 0; this.pTAA.render(r, out);
    const d = this.pDown.u; d.uS.value.set(1, 1); for (let i = 0; i < this.bl.length; i++) { const src = i ? this.bl[i - 1] : out; d.tSrc.value = src.texture; d.uPx.value.set(1 / src.width, 1 / src.height); d.uFirst.value = i ? 0 : this.exposure; this.pDown.render(r, this.bl[i]); }
    r.autoClear = false; for (let i = this.bl.length - 1; i > 0; i--) { const src = this.bl[i]; this.pUp.u.tSrc.value = src.texture; this.pUp.u.uPx.value.set(1 / src.width, 1 / src.height); this.pUp.render(r, this.bl[i - 1]); } r.autoClear = true;
    const F = this.pFinal.u, sh = sunScreen && sunScreen.z > 0.002; if (sh) { this.pShaft.u.uSunS.value.copy(sunScreen); this.pShaft.render(r, this.shaft); } F.tShaft.value = sh ? this.shaft.texture : this.black;
    F.tCol.value = out.texture; F.uOut.value.set(this.W, this.H); F.uExp.value = this.exposure; F.uBlur.value = fx ? this.blur : 0; F.uHurt.value = this.hurt; F.uDesat.value = this.desat || 0; F.uSat.value = this.grade.sat; F.uCon.value = this.grade.contrast; F.uSharp.value = 0.35 + (1 - s) * 0.5; F.uDof.value = this.dof || 0; F.uFocus.value = this.focus || 5; F.uWater.value = this.under || 0;
    this.pFinal.render(r, null); P.elements[8] = p8; P.elements[9] = p9; cam.projectionMatrixInverse.copy(P).invert();
    if (q) { gl.endQuery(this.timer.TIME_ELAPSED_EXT); this.queries.push(q); }
    if (this.queries.length && gl.getQueryParameter(this.queries[0], gl.QUERY_RESULT_AVAILABLE)) { const o = this.queries.shift(); if (!gl.getParameter(this.timer.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(o, gl.QUERY_RESULT) / 1e6; this.gpuMs = this.gpuMs ? this.gpuMs * 0.9 + ms * 0.1 : ms; } gl.deleteQuery(o); }
  }
  adapt(ms, raw = ms) { // ms：最近的平均帧间隔；raw：这一帧的
    const target = this.targetMs || 16.7, g = this.gpuMs; this.late = (this.late || 0) * 0.985 + (raw > target * 1.5 && raw < 200 ? 0.015 : 0); if (this.locked || this.frame % 20) return; // late：最近一秒里迟到的帧占多少
    // 平均值还好看，但隔几帧就迟到一次，人一样觉得卡：显卡确实忙的时候，迟到超过百分之四就降一点
    // 显卡空闲时会降频，计时偏大，不能单看它：按时出帧就慢慢加分辨率，超时马上退，并在 30 秒内不再试那么高
    if ((ms > target * 1.18 || this.late > 0.04) && (!g || g > target * 0.72)) { this.late = Math.min(this.late, 0.03); this.scale = Math.max(this.minScale, this.scale - 0.05); this.cap = this.scale; this.capAt = this.frame; }
    else if (g && g < target * 0.62 || ms < target * 1.04 && this.late < 0.01 && this.frame % 60 === 0) { if (this.frame - (this.capAt ?? -1e9) > 1800) this.cap = this.maxScale; this.scale = Math.min(this.maxScale, this.cap ?? this.maxScale, this.scale + 0.02); }
  }
}
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const _f = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1), _q = new THREE.Quaternion(), _iq = new THREE.Quaternion();
