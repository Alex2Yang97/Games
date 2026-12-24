// 赛车模型：车身合并成一个网格，车轮共用一个几何体
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { merge, share, tint, box, matte } from './geo.js';
import { flatShadow } from './look.js';
import { G } from './surface.js';
import { COLORS } from '../shared.js';

let plain = false; const rb = (w, h, l, r, x, y, z, c, f) => { const g = plain ? new THREE.BoxGeometry(w, h, l) : new RoundedBoxGeometry(w, h, l, 2, r); f?.(g); return tint(g.translate(x, y, z), c); };
const taper = (front, rear, top = 1) => (g) => { const p = g.attributes.position; g.computeBoundingBox(); const { min, max } = g.boundingBox; for (let i = 0; i < p.count; i++) { const t = (p.getZ(i) - min.z) / (max.z - min.z), k = rear + (front - rear) * t, u = (p.getY(i) - min.y) / (max.y - min.y); p.setX(i, p.getX(i) * k * (1 + (top - 1) * u)); } g.computeVertexNormals(); };
let wheelG, flameG;
function wheel() {
  const t = new THREE.CylinderGeometry(0.47, 0.47, 0.44, 18).rotateZ(Math.PI / 2), h = new THREE.CylinderGeometry(0.27, 0.27, 0.47, 8).rotateZ(Math.PI / 2);
  return merge([tint(t, '#1b1c21'), tint(h, '#d9dbe2'), box(0.49, 0.42, 0.09, 0, 0, 0, '#6b6f7a'), box(0.49, 0.09, 0.42, 0, 0, 0, '#6b6f7a')]);
}
function bodyGeo(col) {
  const dark = '#23252d', white = '#f7f4ea', shade = '#' + new THREE.Color(col).multiplyScalar(0.62).getHexString();
  return merge([
    rb(1.7, 0.34, 3.7, 0.12, 0, 0.42, 0, dark), // 底盘
    rb(1.62, 0.52, 3.5, 0.2, 0, 0.7, 0.05, col, taper(0.72, 1, 0.92)), // 主体
    rb(1.0, 0.36, 1.5, 0.15, 0, 0.72, 1.35, col, taper(0.75, 1)), // 鼻锥
    rb(0.42, 0.06, 2.0, 0.03, 0, 0.965, 1.05, white, taper(0.7, 1)), // 赛车条纹
    rb(2.05, 0.1, 0.5, 0.05, 0, 0.32, 2.02, white), rb(0.1, 0.26, 0.55, 0.04, -1.0, 0.42, 2.0, shade), rb(0.1, 0.26, 0.55, 0.04, 1.0, 0.42, 2.0, shade), // 前翼
    rb(0.34, 0.42, 1.5, 0.14, -0.92, 0.6, -0.15, shade), rb(0.34, 0.42, 1.5, 0.14, 0.92, 0.6, -0.15, shade), // 侧箱
    rb(1.0, 0.5, 1.15, 0.16, 0, 1.0, -0.95, col, taper(0.95, 0.7, 0.75)), // 引擎盖
    rb(1.05, 0.3, 1.0, 0.12, 0, 0.98, 0.1, dark), // 座舱
    rb(0.9, 0.24, 0.08, 0.03, 0, 1.17, 0.62, '#9fd9ef', taper(1, 1, 0.8)), // 风挡
    rb(0.1, 0.62, 0.36, 0.04, -0.6, 1.2, -1.72, dark), rb(0.1, 0.62, 0.36, 0.04, 0.6, 1.2, -1.72, dark), rb(2.0, 0.1, 0.62, 0.05, 0, 1.52, -1.76, col), rb(0.09, 0.34, 0.68, 0.04, -1.0, 1.5, -1.76, white), rb(0.09, 0.34, 0.68, 0.04, 1.0, 1.5, -1.76, white), // 尾翼
    tint(new THREE.SphereGeometry(0.36, 14, 10).translate(0, 1.42, -0.05), white), rb(0.6, 0.18, 0.3, 0.08, 0, 1.44, 0.2, '#15171c'), rb(0.12, 0.08, 0.7, 0.03, 0, 1.77, -0.05, col), // 头盔
    tint(new THREE.CylinderGeometry(0.14, 0.17, 0.4, 10).rotateX(Math.PI / 2).translate(-0.36, 0.62, -1.95), '#8b8f9b'), tint(new THREE.CylinderGeometry(0.14, 0.17, 0.4, 10).rotateX(Math.PI / 2).translate(0.36, 0.62, -1.95), '#8b8f9b'),
  ]);
}
const cache = new Map(), body = (hex, low) => { const k = hex + low; if (!cache.has(k)) { plain = low; cache.set(k, share(bodyGeo(hex))); plain = false; } return cache.get(k); }; // 同色车共用；low 是不倒角的简版，用于影子和远处
const lightG = () => merge([box(0.3, 0.14, 0.06, -0.52, 0.76, 1.78, '#fff6d0'), box(0.3, 0.14, 0.06, 0.52, 0.76, 1.78, '#fff6d0'), box(0.42, 0.12, 0.06, -0.5, 0.86, -1.72, '#ff2a1f'), box(0.42, 0.12, 0.06, 0.5, 0.86, -1.72, '#ff2a1f')]);

function tag(name, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d'); g.font = '700 34px "PingFang SC","Microsoft YaHei",sans-serif';
  const w = Math.min(250, g.measureText(name).width + 44), x = (256 - w) / 2; g.fillStyle = color.hex; g.beginPath(); g.roundRect(x, 6, w, 50, 10); g.fill(); g.fillStyle = color.ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, 128, 33, 236);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false, toneMapped: false })); s.renderOrder = 10; s.scale.set(4.4, 1.1, 1); s.position.y = 3.3; return s;
}

// 护盾：边缘亮、中间透，表面有流动的光带
const shieldM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { gTime: G.gTime }, vertexShader: 'varying vec3 n,v,p;void main(){p=position;vec4 q=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;v=-q.xyz;gl_Position=projectionMatrix*q;}', fragmentShader: `varying vec3 n,v,p;uniform float gTime;void main(){float f=pow(1.-abs(dot(normalize(n),normalize(v))),2.4),b=smoothstep(.93,1.,sin(p.y*3.2-gTime*4.+sin(p.x*2.)*.5));gl_FragColor=vec4(mix(vec3(.12,.75,.9),vec3(.75,1.,1.),f),.09+f*.8+b*.16);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` });
export function makeCar(e, env, world) {
  wheelG ??= share(wheel()); flameG ??= new THREE.ConeGeometry(0.22, 1.5, 8).rotateX(-Math.PI / 2).translate(0, 0, -0.75);
  const col = COLORS[e.color], root = new THREE.Group(), tilt = new THREE.Group(), mat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06, envMap: env, envMapIntensity: world.theme.night ? 1.7 : 1 }) /* 底漆加一层清漆；夜里提亮，免得认不出颜色 */, wm = matte({ vertexColors: true });
  if (world.theme.night) mat.color.setScalar(1.35);
  tilt.add(new THREE.Mesh(body(col.hex, false), mat), new THREE.Mesh(lightG(), new THREE.MeshBasicMaterial({ vertexColors: true })));
  const wheels = [[-0.98, 1.22], [0.98, 1.22], [-1.0, -1.2], [1.0, -1.2]].map(([x, z]) => { const h = new THREE.Group(), m = new THREE.Mesh(wheelG, wm); h.position.set(x, 0.47, z); h.add(m); tilt.add(h); return [h, m]; });
  const fm = new THREE.MeshBasicMaterial({ color: '#ffb13d', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }), flames = [-0.36, 0.36].map((x) => { const f = new THREE.Mesh(flameG, fm); f.position.set(x, 0.62, -2.1); f.visible = false; tilt.add(f); return f; });
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(2.5, 20, 14), shieldM); bubble.renderOrder = 6; bubble.position.y = 0.8; bubble.visible = false;
  const label = tag(e.name, col), shadow = new THREE.Mesh(world.blobG, world.blobM), near = body(col.hex, false), low = body(col.hex, true), flat = flatShadow(tilt.children[0], low, world.sunDir, world.theme.night ? 0.25 : 0.36); shadow.scale.set(3, 1, 5); root.add(tilt, bubble, label);
  tilt.traverse((m) => { if (m.isMesh) m.receiveShadow = true; });
  const g = new THREE.Group(); g.add(root, shadow, flat.mesh);
  let live = false; const st = { roll: 0, pitch: 0, wheel: 0 };
  return {
    group: g, root, label,
    detail(d2) { tilt.children[0].geometry = d2 > 3600 ? low : near; for (const [w] of wheels) w.visible = d2 < 32400; flat.mesh.visible = !live && d2 < 14400; }, // 60 米外换简版车身
    cast(on) { live = on; flat.mesh.visible = !on; tilt.traverse((m) => { if (m.isMesh && !flames.includes(m)) m.castShadow = on; }); }, // 精致档用实时影子，流畅档用压平的影子
    update(c, x, y, z, yaw, dt, t, gy, at) {
      let spin = 0; if (c.spin > 0) { const k = 1 - c.spin / c.spinLen; spin = c.spinDir * Math.PI * 4 * (1 - (1 - k) ** 2); }
      root.position.set(x, y, z); root.rotation.y = yaw + spin - c.drift * 0.28;
      const slope = c.air ? Math.max(-0.35, Math.min(0.3, c.vy * 0.045)) : c.p?.slope || 0;
      st.pitch += (-slope - (c.in.brake && !c.drift && c.vf > 5 ? -0.05 : 0) - (c.boost > 0 ? 0.07 : 0) - st.pitch) * Math.min(1, dt * 9); st.roll += (-c.steer * Math.min(1, c.vf / 25) * 0.11 - st.roll) * Math.min(1, dt * 9);
      tilt.rotation.set(st.pitch, 0, st.roll); tilt.position.y = c.vf > 6 && !c.air ? Math.sin(t * 47 + c.i) * (c.road === 'off' || c.road === 'sand' ? 0.07 : 0.012) : 0;
      const sq = c.squash > 0 ? Math.min(1, c.squash * 5) : 0; tilt.scale.set(1 + sq * 0.35, 1 - sq * 0.72, 1 + sq * 0.2);
      st.wheel += (c.vf / 0.47) * dt; wheels.forEach(([h, m], i) => { m.rotation.x = st.wheel; if (i < 2) h.rotation.y = -c.steer * 0.42; });
      const hot = c.boost > 0; for (const f of flames) { f.visible = hot; if (hot) f.scale.set(1, 1, 0.8 + Math.abs(Math.sin(t * 60 + f.position.x)) * 0.7); }
      bubble.visible = c.shield > 0 && (c.shield > 2 || Math.sin(t * 20) > 0); mat.emissive.setHex(c.zap > 0 && Math.sin(t * 40) > 0 ? 0x5a2bd0 : 0); label.position.y = 3.3 - sq;
      shadow.position.set(x, gy + 0.12, z); shadow.rotation.y = yaw + spin; const h = Math.max(0, y - gy), k = 1 / (1 + h * 0.22); shadow.scale.set(3 * k, 1, 5 * k); if (!live) flat.update(x, gy, z, at);
    },
    dispose() { g.traverse((m) => { if (m.isMesh && m.geometry !== near && m.geometry !== low && m.geometry !== wheelG && m.geometry !== flameG && m.geometry !== world.blobG) m.geometry.dispose(); if (m.material && m.material !== world.blobM && m.material !== shieldM) { m.material.map?.dispose(); m.material.dispose(); } }); },
  };
}
