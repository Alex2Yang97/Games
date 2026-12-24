// 表面质感：载入时把“接触阴影”和“夜灯照明”烘焙成俯视图，比赛中每个像素只多查一两次贴图
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { canvasTex, seeded } from './geo.js';

const V = (value) => ({ value });
// 所有材质共用同一组参数，换赛道时只改这里
export const G = { gMap: V(null), gLight: V(null), gRect: V(new THREE.Vector4()), gSun: V(new THREE.Vector3()), gSunC: V(new THREE.Color()), gGrit: V(null), gTime: V(0), gHaze: V(0) };

// 可无缝平铺的多层噪声：R 细颗粒，G 大块斑驳，B 裂纹
function grit() {
  const S = 256, R = seeded(11), layer = (n) => { const a = new Float32Array(n * n).map(() => R()); return (x, y) => { const u = (x / S) * n, v = (y / S) * n, i = Math.floor(u), j = Math.floor(v), s = (t) => t * t * (3 - 2 * t), f = s(u - i), g = s(v - j), q = (p, r) => a[((r + n) % n) * n + ((p + n) % n)]; return (q(i, j) * (1 - f) + q(i + 1, j) * f) * (1 - g) + (q(i, j + 1) * (1 - f) + q(i + 1, j + 1) * f) * g; }; };
  const L = [4, 8, 16, 32, 64, 128].map(layer);
  const t = canvasTex(S, S, (g) => { const im = g.createImageData(S, S); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const n = L.map((f) => f(x, y)), fine = n[3] * 0.3 + n[4] * 0.35 + n[5] * 0.35, big = n[0] * 0.45 + n[1] * 0.3 + n[2] * 0.25, crack = Math.abs(n[1] * 0.55 + n[2] * 0.3 + n[3] * 0.15 - 0.5) * 9; im.data.set([fine * 255, big * 255, Math.min(1, crack) * 255, 255], (y * S + x) * 4); } g.putImageData(im, 0, 0); }, { data: true });
  t.generateMipmaps = true; return t;
}

const PARS = 'varying vec3 vW;uniform sampler2D gMap,gLight,gGrit;uniform vec4 gRect;uniform vec3 gSun,gSunC;uniform float gTime,gHaze;\n';
// 空气透视：远处的雾色在太阳方向更亮，和天空的光晕是同一条公式，远山与天边自然衔接
const FOG = `#ifdef USE_FOG
{ vec3 vd=normalize(vW-cameraPosition);float s=max(0.,dot(vd,gSun)),f=smoothstep(fogNear,fogFar,vFogDepth);f=max(f,(1.-exp(-vFogDepth*.004))*gHaze);
gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor+gSunC*(pow(s,8.)*.16+pow(s,60.)*.3),f); }
#endif`;
const LIT = `vec2 gu=(vW.xz-gRect.xy)*gRect.zw;vec4 gm=texture2D(gMap,gu);float gin=step(abs(gu.x-.5),.5)*step(abs(gu.y-.5),.5),hh=vW.y-gm.g;
float occ=mix(1.,mix(gm.r,1.,clamp((hh-.9)/3.2,0.,1.)),gin);
reflectedLight.indirectDiffuse*=occ;reflectedLight.indirectSpecular*=occ;reflectedLight.directDiffuse*=mix(1.,occ,.45);
#ifdef NIGHT
vec3 pool=texture2D(gLight,gu).rgb*gin;reflectedLight.indirectDiffuse+=pool*diffuseColor.rgb*exp(-max(hh-.9,0.)*.22);
#endif`;
// 夜里的路面反光：把灯光当作几个高度上的光斑，沿反射方向去查
const WET = `#if defined(NIGHT)&&defined(ROAD)
{ vec3 vd=vW-cameraPosition;vec2 k=vd.xz/max(.4,-vd.y);float fr=pow(1.-clamp(-normalize(vd).y,0.,1.),4.);vec2 jit=(gn.rg-.5)*2.2;vec3 r=vec3(0.);
r+=texture2D(gLight,(vW.xz+k*2.2+jit-gRect.xy)*gRect.zw).rgb;r+=texture2D(gLight,(vW.xz+k*5.+jit*2.-gRect.xy)*gRect.zw).rgb;r+=texture2D(gLight,(vW.xz+k*9.+jit*3.-gRect.xy)*gRect.zw).rgb;
reflectedLight.indirectSpecular+=r*r*fr*(.25+.75*smoothstep(.35,.65,gn.g))*.55*gin; }
#endif`;

const DULL = `void RE_Direct_Dull(const in IncidentLight l,const in vec3 p,const in vec3 n,const in vec3 v,const in vec3 cn,const in PhysicalMaterial m,inout ReflectedLight o){vec3 e=saturate(dot(n,l.direction))*l.color;o.directDiffuse+=e*BRDF_Lambert(m.diffuseColor)*.96;o.directSpecular+=e*.006;}
void RE_IndirectSpecular_Dull(const in vec3 r,const in vec3 cr,const in vec3 p,const in vec3 n,const in vec3 v,const in vec3 cn,const in PhysicalMaterial m,inout ReflectedLight o){o.indirectSpecular+=r*.045;}
`;

// 给材质加上以上效果。grain：表面颗粒强度；plant：随风摆动
export function dress(m, { night = false } = {}) {
  if (m.userData.dressed || m.isShaderMaterial || m.isSpriteMaterial || m.fog === false) return; m.userData.dressed = true;
  const u = m.userData, lit = m.isMeshStandardMaterial; if (lit && !m.isMeshPhysicalMaterial && !m.roughnessMap && !m.alphaTest && !u.road && !u.water) u.grain ??= m.map ? 0.22 : 0.4;
  const old = Object.hasOwn(m, 'onBeforeCompile') ? m.onBeforeCompile : null, flags = [lit && 'LIT', lit && night && 'NIGHT', u.road && 'ROAD', u.plant && 'PLANT', lit && u.grain && 'GRAIN', lit && u.water && 'WATER', u.broad && 'BROAD', lit && !m.roughnessMap && m.roughness > 0.79 && 'DULL'].filter(Boolean);
  m.customProgramCacheKey = () => flags.join() + (u.grain || 0) + (old ? 'x' : '');
  m.onBeforeCompile = (s) => {
    old?.(s); Object.assign(s.uniforms, G); const def = flags.map((f) => `#define ${f}\n`).join('');
    s.vertexShader = def + 'varying vec3 vW;uniform float gTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef PLANT
{ vec3 b=vec3(instanceMatrix[3][0],0.,instanceMatrix[3][2]);float w=max(0.,position.y-1.2),q=gTime*1.7+b.x*.13+b.z*.09;transformed.xz+=vec2(sin(q)+sin(q*2.3+position.x)*.35,cos(q*.8)*.6)*w*.018; }
#endif`).replace('#include <project_vertex>', `#include <project_vertex>
{ vec4 q=vec4(transformed,1.);
#ifdef USE_INSTANCING
q=instanceMatrix*q;
#endif
vW=(modelMatrix*q).xyz; }`);
    s.fragmentShader = def + PARS + s.fragmentShader.replace('#include <fog_fragment>', FOG);
    if (!lit) return;
    // 省时间：背光面不查阴影；哑光表面的镜面反射看不出来，用漫反射近似
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap', '( directLight.visible && receiveShadow && dot( geometryNormal, directLight.direction ) > 0. ) ? getShadow( directionalShadowMap'));
    if (flags.includes('DULL')) s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace('#define RE_Direct\t', DULL + '#define RE_Direct\t').replace('RE_Direct_Physical\n', 'RE_Direct_Dull\n').replace('RE_IndirectSpecular_Physical\n', 'RE_IndirectSpecular_Dull\n')).replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace('radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );', 'radiance += iblIrradiance * RECIPROCAL_PI;'));
    s.fragmentShader = s.fragmentShader.replace('#include <aomap_fragment>', LIT + '\n' + WET).replace('#include <color_fragment>', `#include <color_fragment>
vec3 gn=vec3(.5);
#ifdef GRAIN
{ vec3 an=abs(inverseTransformDirection(normalize(vNormal),viewMatrix));vec2 gp=an.y>.6?vW.xz:an.x>an.z?vW.zy:vW.xy;
#ifdef BROAD
gn=texture2D(gGrit,gp*.05).rgb;
#else
gn=texture2D(gGrit,gp*.13).rgb;
#endif

diffuseColor.rgb*=1.+((gn.r-.5)*1.1+(gn.g-.5)*.8)*${(u.grain || 0).toFixed(2)}; }
#endif
#ifdef ROAD
{ gn=vec3(.5,texture2D(gGrit,vW.xz*.024).gb);diffuseColor.rgb*=.86+gn.g*.3;diffuseColor.rgb*=mix(.72,1.,smoothstep(.0,.16,gn.b)); }
#endif`);
    if (u.water) s.fragmentShader = s.fragmentShader.replace('#include <aomap_fragment>', '').replace('vec3 gn=vec3(.5);', `vec3 gn=vec3(.5);
{ vec2 gu=(vW.xz-gRect.xy)*gRect.zw;float gin=step(abs(gu.x-.5),.5)*step(abs(gu.y-.5),.5),dep=mix(20.,vW.y-texture2D(gMap,gu).g,gin),n=texture2D(gGrit,vW.xz*.09+gTime*.012).r,wave=sin(dep*3.2+gTime*1.1+n*7.)*.5+.5;
diffuseColor.rgb*=.78+texture2D(gGrit,vW.xz*.006+gTime*.0015).g*.44;diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*1.5+vec3(.05,.13,.11),smoothstep(5.,.3,dep));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.93,.97,.97),clamp(smoothstep(1.7,.1,dep)*(wave*.55+smoothstep(.75,.0,dep))*smoothstep(.3,.62,n+.12)*1.1,0.,.92)); }`).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>');
  };
}

const quad = new FullScreenQuad(), HW = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
const topM = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: `varying float y;void main(){vec4 q=vec4(position,1.);
#ifdef USE_INSTANCING
q=instanceMatrix*q;
#endif
q=modelMatrix*q;y=q.y;gl_Position=projectionMatrix*viewMatrix*q;}`, fragmentShader: 'varying float y;void main(){gl_FragColor=vec4(y,0.,0.,1.);}' });
const aoM = new THREE.ShaderMaterial({ uniforms: { h: V(null), g: V(null), m: V(new THREE.Vector2()) }, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `varying vec2 u;uniform sampler2D h,g;uniform vec2 m;
void main(){float y=texture2D(g,u).r+.7,o=0.,rot=fract(sin(dot(u,vec2(127.1,311.7)))*43758.5)*.5;for(int i=0;i<16;i++){float a=(float(i)+rot)*.3927,mx=0.;vec2 d=vec2(cos(a),sin(a));for(int j=0;j<7;j++){float r=.35+float(j*j)*.26;float dh=min(texture2D(h,u+d*r*m).r-y,14.);float s=dh/sqrt(dh*dh+(r+.7)*(r+.7));mx=max(mx,s);}o+=mx*mx;}
gl_FragColor=vec4(clamp(1.-o/16.*.95,.22,1.),y-.7,0.,1.);}` });

// 载入时调用一次。lights：[x, z, 颜色, 半径, 强度]
export function bake(renderer, world, T) {
  const m = 125, x0 = Math.min(...T.x) - m, x1 = Math.max(...T.x) + m, z0 = Math.min(...T.z) - m, z1 = Math.max(...T.z) + m, w = x1 - x0, h = z1 - z0, k = 2048 / Math.max(w, h), W = Math.round(w * k), H = Math.round(h * k);
  G.gGrit.value ??= grit(); G.gRect.value.set(x0, z0, 1 / w, 1 / h); G.gSun.value.copy(world.sunDir); G.gSunC.value.set(world.theme.sun).multiplyScalar(world.theme.night ? 0.6 : 1); G.gHaze.value = world.theme.night ? 0.1 : 0.2;
  const cam = new THREE.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 1, 900); cam.position.set((x0 + x1) / 2, 400, (z0 + z1) / 2); cam.up.set(0, 0, 1); cam.lookAt(cam.position.x, 0, cam.position.z); // 画面上方为 +z，左右与 +x 相反，取样时翻转
  cam.left = w / 2; cam.right = -w / 2; cam.updateProjectionMatrix();
  const scene = new THREE.Scene(), was = [], home = world.group.parent; scene.overrideMaterial = topM; scene.add(world.group); const only = (f) => { world.group.traverse((o) => { if (o.isMesh || o.isPoints) { if (!was.some((q) => q[0] === o)) was.push([o, o.visible]); o.visible = f(o); } }); };
  const tm = renderer.toneMapping, auto = renderer.shadowMap.needsUpdate; renderer.shadowMap.needsUpdate = false; const top = new THREE.WebGLRenderTarget(W, H, HW), low = new THREE.WebGLRenderTarget(W, H, HW), out = new THREE.WebGLRenderTarget(W >> 1, H >> 1, { ...HW, depthBuffer: false }), clear = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(); renderer.setClearColor(0x000000, 1);
  const solid = (o) => !o.isPoints && !o.userData.sky && !o.userData.water && !o.material.transparent && !o.material.isMeshBasicMaterial;
  only((o) => solid(o)); renderer.setRenderTarget(top); renderer.render(scene, cam); only((o) => !!o.userData.ground); renderer.setRenderTarget(low); renderer.render(scene, cam);
  for (const [o, v] of was) o.visible = v; home?.add(world.group);
  aoM.uniforms.h.value = top.texture; aoM.uniforms.g.value = low.texture; aoM.uniforms.m.value.set(1 / w, 1 / h); quad.material = aoM; renderer.setRenderTarget(out); quad.render(renderer);
  let light = null; if (world.lights.length) {
    light = new THREE.WebGLRenderTarget(W >> 1, H >> 1, { ...HW, depthBuffer: false }); const n = world.lights.length, p = new Float32Array(n * 12), u = new Float32Array(n * 8), c = new Float32Array(n * 12), idx = [], C = new THREE.Color();
    world.lights.forEach(([x, z, col, r, s], i) => { C.set(col).multiplyScalar(s); [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], j) => { p.set([x + a * r, 0, z + b * r], (i * 4 + j) * 3); u.set([a, b], (i * 4 + j) * 2); c.set([C.r, C.g, C.b], (i * 4 + j) * 3); }); idx.push(...[0, 1, 2, 0, 2, 3].map((q) => q + i * 4)); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setIndex(idx);
    const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexColors: true, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 u;varying vec3 c;void main(){u=uv;c=color;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;varying vec3 c;void main(){float d=max(0.,1.-dot(u,u));gl_FragColor=vec4(c*d*d*d,1.);}' }), s2 = new THREE.Scene(), q = new THREE.Mesh(g, mat); q.frustumCulled = false; s2.add(q); renderer.setClearColor(0x000000, 1); renderer.setRenderTarget(light); renderer.render(s2, cam); g.dispose(); mat.dispose(); }
  renderer.setRenderTarget(null); renderer.setClearColor(clear, ca); renderer.shadowMap.needsUpdate = auto; renderer.toneMapping = tm; top.dispose(); low.dispose(); G.gMap.value = out.texture; G.gLight.value = light?.texture || null;
  return () => { out.dispose(); light?.dispose(); };
}
