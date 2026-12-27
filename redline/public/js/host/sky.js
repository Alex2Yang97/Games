// 实拍天空：贴图只存地平线以上，亮度按 (c/4)^(1/2.2) 编码；太阳单独画，这样足够亮又不占位数
import * as THREE from 'three';
import { tex } from './assets.js';
import { G } from './shade.js';
export async function makeSky(renderer, P) {
  const S = P.sky, map = await tex(S.map, { repeat: true }); map.wrapT = THREE.ClampToEdgeWrapping; map.generateMipmaps = false; map.minFilter = THREE.LinearFilter;
  const el = S.sunEl * Math.PI / 180, az = S.sunAz * Math.PI / 180, dir = new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)), rot = (S.sunU - 0.5) - az / (Math.PI * 2);
  const u = { map: { value: map }, rot: { value: rot }, gain: { value: new THREE.Color(...S.gain) }, sun: { value: dir }, sunC: { value: new THREE.Color(...(S.disc || [0, 0, 0])) }, low: { value: new THREE.Color(...P.fog.color) }, night: { value: S.night || 0 }, haze: { value: new THREE.Vector2(S.haze?.[0] ?? 0.11, S.haze?.[1] ?? 0.92) }, env: { value: 0 }, ground: { value: new THREE.Color(...(S.ground || [0.1, 0.1, 0.1])) } };
  const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { ...u, uFogS: G.uFogS }, vertexShader: 'varying vec3 D;void main(){D=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
    fragmentShader: `varying vec3 D;uniform sampler2D map;uniform float rot,night,env;uniform vec2 haze;uniform vec3 gain,sun,sunC,low,ground,uFogS;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
void main(){vec3 d=normalize(D);float e=asin(clamp(d.y,-1.,1.))/3.14159265,a=atan(d.z,d.x)/6.2831853+.5+rot;vec2 q=vec2(a,clamp(e*2.,.002,.998));
vec3 c=pow(texture2D(map,q,-8.).rgb,vec3(2.2))*4.*gain;float s=max(dot(d,sun),0.);
if(env<.5){c+=sunC*(smoothstep(.99988,.99996,s)*60.+pow(s,1500.)*2.+pow(s,60.)*.12);}
if(night>0.){vec2 g=floor(vec2(a*900.,e*900.));float st=step(.9975,h(g))*h(g+3.);c+=st*.35*night*smoothstep(.04,.2,d.y);}
float hz=1.-smoothstep(-.01,haze.x,d.y);vec3 L=mix(low,uFogS,s*s*s*.75);c=mix(c,L,hz*hz*haze.y);if(env>.5)c=mix(c,ground,smoothstep(.0,-.12,d.y));
gl_FragColor=vec4(min(c,vec3(200.)),1.);}` });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat); dome.frustumCulled = false; dome.renderOrder = 60; dome.matrixAutoUpdate = false;
  // 环境反射：天空 + 地面；夜景再加上灯牌和楼窗的亮块，车漆上才有东西可反射
  const sc = new THREE.Scene(), d2 = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 24), mat); sc.add(d2); u.env.value = 1;
  for (const [x, y, z, w, h, c] of P.glints || []) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(...c), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); sc.add(m); }
  const gen = new THREE.PMREMGenerator(renderer), rt = gen.fromScene(sc, P.glints ? 0.01 : 0, 0.1, 100); u.env.value = 0; gen.dispose(); d2.geometry.dispose();
  return { dome, dir, env: rt.texture, dispose() { rt.dispose(); mat.dispose(); dome.geometry.dispose(); } };
}
