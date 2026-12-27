// 赛道反射：载入时沿赛道每隔约 30 米拍一张 360° 的环境（只拍不动的东西），存进纹理数组。
// 车漆按自己在赛道上的位置取前后两张，用“街道走廊”做视差修正后混合，所以路边的楼、灯牌、山壁会顺着车身流过去。比赛时只是几次贴图读取。
import * as THREE from 'three';
import { G } from './shade.js';
import { RAYS, TRACE } from './rays.js';
const V = (value) => ({ value }), W = 256, H = 128, EYE = 1.3;
const dummy = new THREE.DataArrayTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, 1); dummy.needsUpdate = true;
const flat = new THREE.DataTexture(new Float32Array(8), 1, 2, THREE.RGBAFormat, THREE.FloatType); flat.needsUpdate = true;
Object.assign(G, { uPr: V(dummy), uPD: V(flat), uPrN: V(1), uPrW: V(14) });
/** 片元代码：probeAt(方向, 粗糙度) 先用 prSet(赛道位置，单位是第几张) 取好前后两张的位置；用到 vW */
export const PROBE = `
uniform highp sampler2DArray uPr;uniform highp sampler2D uPD;uniform float uPrN,uPrW;vec4 prP[2];vec3 prT[2];float prK=0.;
void prSet(float s){float i=floor(s);prK=smoothstep(.25,.75,s-i);for(int j=0;j<2;j++){float n=mod(i+float(j),uPrN);prP[j]=vec4(vW-texelFetch(uPD,ivec2(int(n),0),0).xyz,n);prT[j]=vec3(texelFetch(uPD,ivec2(int(n),1),0).xy,0.);}}
vec3 prOne(int j,vec3 r,float lod){vec3 q=prP[j].xyz,b=prT[j];float i=prP[j].w,qn=dot(q.xz,vec2(-b.y,b.x)),rn=dot(r.xz,vec2(-b.y,b.x));
float t=min(90.,(uPrW-sign(rn)*qn)/max(abs(rn),1e-3));if(r.y<0.)t=min(t,max(.05,(q.y+${EYE})/-r.y));vec3 d=normalize(q+r*max(t,.05));return textureLod(uPr,vec3(atan(d.z,d.x)*.15915494+.5,asin(clamp(d.y,-1.,1.))*.31830989+.5,i),lod).rgb;}
vec3 prMix(vec3 r,float lod){vec3 c=vec3(0.);if(prK<.999)c=prOne(0,r,lod)*(1.-prK);if(prK>.001)c+=prOne(1,r,lod)*prK;return c;}
vec3 probeAt(vec3 r,float rough){vec3 w=fwidth(r);float lod=log2(max(1.,max(rough*rough*80.,length(w)*22.)));return prMix(r,lod)*(r.y<0.?mix(1.,.55,smoothstep(0.,-.35,r.y)):1.);}
`;
/** 把材质的镜面环境光换成赛道反射；prs 是取得赛道位置的 GLSL 表达式 */
export function useProbe(s, prs) {
  const chunk = THREE.ShaderChunk.envmap_physical_pars_fragment, call = 'vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );', irr = 'vec4 envMapColor = textureLod( envMap, envMapRotation * worldNormal, ENVMAP_MAX_LOD );';
  if (!chunk.includes(call) || !chunk.includes(irr)) throw new Error('three 的环境反射代码变了，请更新 probe.js');
  s.fragmentShader = s.fragmentShader.replace('#include <envmap_physical_pars_fragment>', PROBE + RAYS + chunk.replace(call, 'return probeAt(reflectVec,roughness)*1.12;vec4 envMapColor=vec4(0.);').replace(irr, irr + 'envMapColor.rgb=mix(envMapColor.rgb,probeAt(worldNormal,.9)/max(envMapIntensity,.01),.5);'))
    .replace('#include <lights_fragment_end>', TRACE + '\n#include <lights_fragment_end>')
    .replace('#include <map_fragment>', `prSet(${prs});\n#include <map_fragment>`)
    .replace('ambientVis*=mix(1.,lm.a,1.);', 'ownVis=ambientVis;ambientVis*=lm.a;').replace('float ambientVis=1.;', 'float ambientVis=1.,ownVis=1.;')
    .replace('(.55+.45*max(nW.y,0.))', '(.14+.86*max(nW.y,0.))').replace('radiance*=mix(ambientVis,1.,.12);', 'radiance*=mix(ownVis,1.,.12);').replace('clearcoatRadiance*=mix(ambientVis,1.,.12);', 'clearcoatRadiance*=mix(ownVis,1.,.12);');
}
export async function bakeProbes(renderer, scene, world, alive = () => true) {
  const T = world.T, n = Math.min(renderer.capabilities.maxTextureSize > 4096 ? 144 : 96, Math.max(8, Math.round(T.length / 30))), at = {}, data = new Float32Array(n * 8);
  const cube = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: false }), eye = new THREE.CubeCamera(0.4, 1600, cube), far = new THREE.PerspectiveCamera();
  const rt = new THREE.WebGLArrayRenderTarget(W, H, n, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping, generateMipmaps: true }); renderer.initRenderTarget(rt); rt.texture.generateMipmaps = false;
  const mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { map: { value: cube.texture } }, vertexShader: 'varying vec2 U;void main(){U=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'varying vec2 U;uniform samplerCube map;void main(){float a=(U.x-.5)*6.2831853,e=(U.y-.5)*3.14159265;gl_FragColor=vec4(min(textureLod(map,vec3(cos(e)*cos(a),sin(e),cos(e)*sin(a)),0.).rgb,vec3(48.)),1.);}' });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), qs = new THREE.Scene(), qc = new THREE.Camera(); quad.frustumCulled = false; qs.add(quad);
  const others = scene.children.filter((o) => o !== world.root && o.visible), env = world.sky.dome.material.uniforms.env, keep = [G.uBeamK.value, G.uFlash.value.w, G.uView.value.w]; let ok = true, t0 = performance.now();
  // 只在同步的一小段里改动场景状态，中途让出时恢复原样，这样加载画面还能动
  const run = (from) => { for (const o of others) o.visible = false; env.value = 1; G.uBeamK.value = G.uFlash.value.w = G.uView.value.w = 0; const s = performance.now(); let i = from;
    for (; i < n && (i === from || performance.now() - s < 24); i++) { T.at((i / n) * T.length, at); data.set([at.x, at.y, at.z, 0], i * 4); data.set([at.tx, at.tz, 0, 0], (n + i) * 4); eye.position.set(at.x, at.y + EYE, at.z); eye.updateMatrixWorld(true); far.position.copy(eye.position); world.focus(far, 0.8); eye.update(renderer, scene); if (i === n - 1) rt.texture.generateMipmaps = true; renderer.setRenderTarget(rt, i); renderer.render(qs, qc); }
    renderer.setRenderTarget(null); for (const o of others) o.visible = true; env.value = 0; [G.uBeamK.value, G.uFlash.value.w, G.uView.value.w] = keep; return i; };
  for (let i = 0; i < n; ) { i = run(i); await new Promise((r) => setTimeout(r, 0)); if (!alive()) { ok = false; break; } }
  cube.dispose(); mat.dispose(); quad.geometry.dispose(); const tab = new THREE.DataTexture(data, n, 2, THREE.RGBAFormat, THREE.FloatType); tab.needsUpdate = true;
  if (!ok) { rt.dispose(); tab.dispose(); return null; }
  G.uPr.value = rt.texture; G.uPD.value = tab; G.uPrN.value = n; G.uPrW.value = T.edge + (world.P.ground === 'concrete' ? 5 : 9);
  return { n, ms: performance.now() - t0, tex: rt.texture, dispose() { if (G.uPr.value === rt.texture) { G.uPr.value = dummy; G.uPD.value = flat; G.uPrN.value = 1; } rt.dispose(); tab.dispose(); } };
}
