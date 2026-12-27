// 所有材质共用的光照补丁：高度雾 + 日光散射、路灯光照图、天空可见度、画面蒙版。
// 画面 alpha 通道当蒙版用：1 = 普通，0.5~1 = 湿路面（越小越湿），0.25 = 车（不做动态模糊）。
import * as THREE from 'three';
const V = (value) => ({ value });
export const white = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); white.needsUpdate = true;
export const G = { uTime: V(0), uNearD: V(50), uSunDir: V(new THREE.Vector3(0, 1, 0)), uSunCol: V(new THREE.Color()), uFogC: V(new THREE.Color()), uFogS: V(new THREE.Color()), uFogP: V(new THREE.Vector4(0.001, 0.01, 0, 0)), uLamp: V(white), uRect: V(new THREE.Vector4(0, 0, 1, 1)), uLampK: V(0), uLampH: V(0), uWet: V(0), uNoise: V(null),
  uBeam: V(new THREE.Vector4()), uBeamDir: V(new THREE.Vector3()), uBeamK: V(0), uFlash: V(new THREE.Vector4(0, -99, 0, 0)), uView: V(new THREE.Vector4()), uFlashC: V(new THREE.Color()) };

// 可无缝平铺的噪声：R/G 两层不同的平滑噪声，B 高频，A 细胞
export function noiseTexture(size = 256) {
  const n = size * size, out = new Uint8Array(n * 4); let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const layer = (oct0, octs) => { const a = new Float32Array(n); let amp = 1, tot = 0; for (let o = 0, f = oct0; o < octs; o++, f *= 2, amp *= 0.55) { const g = Float32Array.from({ length: f * f }, rnd); tot += amp; for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const u = (x / size) * f, v = (y / size) * f, i = Math.floor(u), j = Math.floor(v), a0 = u - i, b0 = v - j, s = a0 * a0 * (3 - 2 * a0), t = b0 * b0 * (3 - 2 * b0), i1 = (i + 1) % f, j1 = (j + 1) % f; a[y * size + x] += amp * ((g[j * f + i] * (1 - s) + g[j * f + i1] * s) * (1 - t) + (g[j1 * f + i] * (1 - s) + g[j1 * f + i1] * s) * t); } } return a.map((v) => v / tot); };
  const A = layer(4, 5), B = layer(4, 4), C = layer(32, 3); for (let i = 0; i < n; i++) { out[i * 4] = Math.max(0, Math.min(255, (A[i] - 0.5) * 400 + 128)); out[i * 4 + 1] = Math.max(0, Math.min(255, (B[i] - 0.5) * 400 + 128)); out[i * 4 + 2] = C[i] * 255; out[i * 4 + 3] = rnd() * 255; }
  const t = new THREE.DataTexture(out, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
G.uNoise.value = noiseTexture();

export const HEAD = `
uniform float uTime,uLampK,uLampH,uWet,uBeamK;uniform vec3 uSunDir,uSunCol,uFogC,uFogS,uBeamDir,uFlashC;uniform vec4 uFogP,uRect,uBeam,uFlash,uView;uniform sampler2D uLamp,uNoise;
varying vec3 vW;
vec3 airlight(vec3 c,vec3 w){vec3 v=w-cameraPosition;float d=length(v),h=uFogP.y,y=h*v.y;vec3 r=v/max(d,1e-3);float k=abs(y)<1e-3?1.:(1.-exp(-y))/y;float f=1.-exp(-uFogP.x*d*exp(-h*max(cameraPosition.y-uFogP.z,0.))*k);float s=max(dot(r,uSunDir),0.);vec3 a=mix(uFogC,uFogS,s*s*s*.75);return mix(c,a,clamp(f,0.,uFogP.w));}
`;
const VERT = `#include <project_vertex>
vec4 wP=vec4(transformed,1.);
#ifdef USE_INSTANCING
wP=instanceMatrix*wP;
#endif
vW=(modelMatrix*wP).xyz;`;
// 自己的车灯：不用 three 的聚光灯，省掉每像素一整套 BRDF
const LIGHTS = `
vec3 lmpE=vec3(0.);
{vec3 nW=inverseTransformDirection(geometryNormal,viewMatrix);vec4 lm=texture2D(uLamp,(vW.xz-uRect.xy)*uRect.zw);float hy=smoothstep(26.,5.,vW.y-uLampH-LAMP_Y);
vec3 E=lm.rgb*lm.rgb*uLampK*hy*(.55+.45*max(nW.y,0.));
#ifdef SKYVIS
ambientVis*=mix(1.,lm.a,1.);
#endif
if(uBeamK>0.){vec3 q=vW-uBeam.xyz;float r=length(q);q/=r;float c=dot(q,uBeamDir);float side=length(cross(uBeamDir,q).xz);float a=smoothstep(.80,.985,c)*(1.-smoothstep(.03,.10,q.y-uBeamDir.y));E+=vec3(1.,.95,.86)*uBeamK*a*(60./(r*r*.12+14.))*max(.12,dot(nW,-q)+.14)*smoothstep(150.,60.,r);}
{vec3 q=uFlash.xyz-vW;float r2=dot(q,q);E+=uFlashC*uFlash.w*max(.15,dot(nW,q)/sqrt(r2+.01)+.25)/(1.+r2*.03);}
lmpE=E;
#ifdef LAMPSPEC
reflectedLight.directDiffuse+=E*BRDF_Lambert(material.diffuseColor)*LAMPD;
#else
reflectedLight.directDiffuse+=E*BRDF_Lambert(material.diffuseColor);
#endif
#ifdef LAMPSPEC
reflectedLight.directSpecular+=E*material.specularColor*LAMPSPEC;
#endif
}`;
/** 给材质装上补丁。opts: vis 使用天空可见度；mask 写入 alpha；vert/frag/color/normal/rough/emit 为各阶段的附加代码 */
export function dress(m, o = {}) {
  m.fog = false; m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, G, o.uniforms); const d = `#define LAMP_Y ${(o.lampY ?? 0).toFixed(1)}\n${o.vis ? '#define SKYVIS\n' : ''}${o.lampSpec ? `#define LAMPSPEC ${o.lampSpec.toFixed(2)}\n#define LAMPD ${(o.lampD ?? 1).toFixed(2)}\n` : ''}`;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vW;uniform float uTime;\n${o.vhead || ''}`).replace('#include <project_vertex>', VERT + (o.vend || '')); if (o.vert) s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + o.vert); if (o.vnormal) s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + o.vnormal);
    let f = s.fragmentShader.replace('#include <common>', `#include <common>\n${d}${HEAD}${o.head || ''}\nfloat ambientVis=1.;`);
    if (o.color) f = f.replace('#include <map_fragment>', '#include <map_fragment>\n' + o.color); if (o.rough) f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + o.rough); if (o.metal) f = f.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + o.metal); if (o.normal) f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + o.normal); if (o.emit) f = f.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + o.emit);
    f = f.replace('#include <lights_fragment_maps>', `#ifdef USE_ENVMAP\n#endif\n${m.isMeshStandardMaterial ? LIGHTS : ''}\n#include <lights_fragment_maps>\n${m.isMeshStandardMaterial ? 'irradiance*=ambientVis;radiance*=mix(ambientVis,1.,.12);\n#ifdef USE_CLEARCOAT\nclearcoatRadiance*=mix(ambientVis,1.,.12);\n#endif' : ''}`);
    // matte：叶子、草这类粗糙表面不查镜面环境反射（三线性查两级很费时，还会让叶子发灰），只留漫反射的天光
    // dull：树叶贴片是平的，太阳掠射时会整片泛灰白，直射高光只留一点
    if (o.dull) f = f.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular*=.12;');
    if (o.matte) f = f.replace('#include <lights_fragment_maps>', '#undef RE_IndirectSpecular\n#include <lights_fragment_maps>\n#define RE_IndirectSpecular RE_IndirectSpecular_Physical');
    if (o.end) f = f.replace('#include <opaque_fragment>', o.end + '\n#include <opaque_fragment>');
    f = f.replace('#include <fog_fragment>', `gl_FragColor.rgb=airlight(gl_FragColor.rgb,vW);${o.mask ? `gl_FragColor.a=${o.mask};` : ''}`); if (!f.includes('airlight(gl_FragColor')) f = f.replace('#include <dithering_fragment>', 'gl_FragColor.rgb=airlight(gl_FragColor.rgb,vW);');
    s.fragmentShader = f; o.after?.(s);
  };
  const key = JSON.stringify([o.key, o.vis, o.mask, o.lampY, o.lampSpec, (o.vert || '').length, (o.vend || '').length, (o.color || '').length, (o.rough || '').length, (o.normal || '').length, (o.emit || '').length, (o.end || '').length]); m.customProgramCacheKey = () => key; return m;
}
// 夹在镜头和自己车之间的别的车：按离视线的远近用网点淡出，不会挡住路。淡出刚开始时用 2×2 细网格分三档，随机网点在这一段会变成一片孤立的黑点。uView：自己车的位置 + 淡出半径
export const CLEAR = 'if(uView.w>0.){vec3 va=uView.xyz-cameraPosition,vq=vW-cameraPosition;float vh=clamp(dot(vq,va)/dot(va,va),0.,.74),vr=length(vq-va*vh);if(vr<uView.w){float vk=max(.10,smoothstep(.6,uView.w,vr));vec2 vc=floor(gl_FragCoord.xy),vb=mod(vc,2.);if((vk>.3?fract(vb.y*.75+vb.x*.5)+.125:fract(52.9829189*fract(dot(vc,vec2(.06711056,.00583715)))))>vk)discard;}}';
export const std = (p, o) => dress(new THREE.MeshStandardMaterial(p), o);
