// 赛车模型：车身合并成一个网格，车轮共用一个几何体
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { merge, share, tint, box, matte } from './geo.js';
import { flatShadow } from './look.js';
import { G } from './surface.js';
import { COLORS } from '../shared.js';

// 放样：一串截面 [z, 半宽, 底, 顶, 方圆程度, 横向偏移] 连成光滑的车壳
function loft(rows, hex, seg) {
  const pos = [], idx = [], n = rows.length;
  for (const [z, w, y0, y1, e = 3, cx = 0] of rows) for (let i = 0; i < seg; i++) { const a = ((i + 0.5) / seg) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a); pos.push(cx + w * Math.sign(c) * Math.abs(c) ** (2 / e), (y0 + y1) / 2 + ((y1 - y0) / 2) * Math.sign(q) * Math.abs(q) ** (2 / e), z); }
  for (let r = 0; r + 1 < n; r++) for (let i = 0; i < seg; i++) { const a = r * seg + i, b = r * seg + ((i + 1) % seg); idx.push(a, a + seg, b, b, a + seg, b + seg); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(rows[0][0] > rows[n - 1][0] ? idx : idx.reverse()); g.computeVertexNormals();
  const cap = (r, dir) => { const [z, , y0, y1, , cx = 0] = rows[r], q = new THREE.BufferGeometry(), v = [cx, (y0 + y1) / 2, z], f = []; for (let i = 0; i < seg; i++) v.push(...pos.slice((r * seg + i) * 3, (r * seg + i) * 3 + 3)); for (let i = 0; i < seg; i++) { const a = 1 + i, b = 1 + ((i + 1) % seg); f.push(0, ...(dir > 0 ? [a, b] : [b, a])); } q.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); q.setIndex(f); q.computeVertexNormals(); return tint(q, hex); };
  return [tint(g, hex), cap(0, rows[0][0] > rows[n - 1][0] ? 1 : -1), cap(n - 1, rows[0][0] > rows[n - 1][0] ? -1 : 1)];
}
const slab = (w, h, l, x, y, z, c, pitch = 0, r = 0.02) => tint(new RoundedBoxGeometry(w, h, l, 1, r).rotateX(pitch).translate(x, y, z), c), plate = (w, h, l, x, y, z, c, pitch = 0) => tint(new THREE.BoxGeometry(w, h, l).rotateX(pitch).translate(x, y, z), c);
const rod = (a, b, r, c) => { const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p), g = new THREE.CylinderGeometry(r, r, d.length(), 5, 1, true); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); p.add(q).multiplyScalar(0.5); return tint(g.translate(p.x, p.y, p.z), c); };
const ALLOY = '#c9ccd6', CARBON = '#17181d', WHITE = '#f7f4ea';
let wheelG, wheelLow, flameG;
function wheel(seg) { // 轮胎侧面的黄圈是配方标记，转起来能看出轮速
  const w = 0.23, prof = [[0.25, -w], [0.4, -w], [0.45, -w * 0.88], [0.472, -w * 0.6], [0.472, w * 0.6], [0.45, w * 0.88], [0.4, w], [0.25, w]].map(([r, y]) => new THREE.Vector2(r, y));
  const list = [tint(new THREE.LatheGeometry(prof, seg).rotateZ(-Math.PI / 2), '#1a1b1f'), tint(new THREE.CylinderGeometry(0.255, 0.255, w * 1.5, seg, 1).rotateZ(Math.PI / 2), '#33363f')];
  for (const s of [-1, 1]) { const f = (g) => g.rotateY((s * Math.PI) / 2); if (seg > 12) list.push(tint(f(new THREE.RingGeometry(0.335, 0.375, seg)).translate(s * (w + 0.002), 0, 0), '#ffc61a')); list.push(tint(f(new THREE.RingGeometry(0.215, 0.268, seg)).translate(s * (w + 0.003), 0, 0), ALLOY)); for (let i = 0; i < 5; i++) list.push(tint(new THREE.BoxGeometry(0.03, 0.045, 0.46).rotateX((i * Math.PI) / 5).translate(s * (w - 0.03), 0, 0), ALLOY)); list.push(tint(new THREE.CylinderGeometry(0.05, 0.06, 0.05, 8).rotateZ(Math.PI / 2).translate(s * (w - 0.005), 0, 0), '#e63329')); }
  return share(merge(list));
}
// 开轮方程式赛车。low 是远处用的简版：去掉悬挂、护环等小零件，圆度减半
function bodyGeo(col, low) {
  const deep = '#' + new THREE.Color(col).multiplyScalar(0.5).getHexString(), n = low ? 6 : 14, bar = low ? plate : slab, out = [];
  const nose = [[2.42, 0.1, 0.33, 0.45], [2.25, 0.16, 0.32, 0.54], [1.8, 0.21, 0.31, 0.68], [1.2, 0.29, 0.27, 0.82, 3.4], [0.6, 0.38, 0.22, 0.92, 3.6], [0.1, 0.42, 0.2, 0.9, 3.8], [-0.5, 0.42, 0.2, 0.9, 3.8], [-1.05, 0.36, 0.2, 0.78, 3.2], [-1.6, 0.24, 0.22, 0.64], [-2.05, 0.13, 0.28, 0.5]];
  out.push(...loft(nose, col, n));
  out.push(...loft([[2.3, 0.07, 0.4, 0.545], [1.8, 0.085, 0.5, 0.692], [1.2, 0.11, 0.6, 0.832], [0.72, 0.13, 0.7, 0.915]], WHITE, low ? 4 : 8)); // 鼻锥白条
  out.push(...loft([[-0.22, 0.17, 0.8, 1.36, 2.6], [-0.6, 0.19, 0.7, 1.33, 2.6], [-1.2, 0.14, 0.55, 1.08], [-1.95, 0.05, 0.44, 0.74]], col, low ? 6 : 12)); // 进气口与引擎盖
  out.push(plate(0.035, 0.42, 0.95, 0, 0.98, -1.42, col, -0.32)); // 鲨鱼鳍
  for (const s of [-1, 1]) {
    out.push(...loft([[0.42, 0.2, 0.36, 0.74, 4, s * 0.6], [0.1, 0.27, 0.22, 0.76, 3.6, s * 0.64], [-0.5, 0.28, 0.18, 0.7, 3.4, s * 0.62], [-1.05, 0.2, 0.18, 0.52, 3, s * 0.52], [-1.5, 0.09, 0.2, 0.36, 2.6, s * 0.36]], col, low ? 6 : 12));
    out.push(plate(0.3, 0.26, 0.03, s * 0.6, 0.55, 0.435, CARBON), plate(0.02, 0.16, 1.0, s * 0.905, 0.42, -0.25, WHITE)); // 侧箱进气口、侧面白条
    out.push(bar(0.045, 0.34, 0.62, s * 0.98, 0.31, 2.28, deep), bar(0.04, 0.66, 0.56, s * 0.8, 1.15, -2.02, col), plate(0.045, 0.16, 0.565, s * 0.8, 1.38, -2.02, WHITE)); // 前后翼端板
    if (low) continue;
    out.push(rod([s * 0.22, 0.34, 1.75], [s * 0.79, 0.3, 1.42], 0.02, CARBON), rod([s * 0.3, 0.32, 1.12], [s * 0.79, 0.3, 1.4], 0.02, CARBON), rod([s * 0.22, 0.62, 1.68], [s * 0.79, 0.62, 1.42], 0.018, CARBON), rod([s * 0.32, 0.66, 1.12], [s * 0.79, 0.62, 1.4], 0.018, CARBON)); // 前悬挂
    out.push(rod([s * 0.3, 0.3, -0.95], [s * 0.79, 0.32, -1.34], 0.022, CARBON), rod([s * 0.16, 0.32, -1.75], [s * 0.79, 0.32, -1.36], 0.022, CARBON), rod([s * 0.28, 0.6, -1.0], [s * 0.79, 0.62, -1.34], 0.02, CARBON), rod([s * 0.16, 0.5, -1.7], [s * 0.79, 0.47, -1.36], 0.03, CARBON)); // 后悬挂与半轴
    out.push(rod([s * 0.38, 0.86, 0.5], [s * 0.58, 0.95, 0.46], 0.014, CARBON), slab(0.2, 0.1, 0.07, s * 0.64, 0.98, 0.46, col)); // 后视镜
    for (const x of [0.2, 0.42, 0.64]) out.push(plate(0.02, 0.17, 0.42, s * x, 0.23, -1.88, CARBON)); // 扩散器
  }
  out.push(bar(1.72, 0.05, 2.2, 0, 0.165, -0.5, CARBON), plate(1.4, 0.03, 0.5, 0, 0.25, -1.85, CARBON, 0.32)); // 底板
  out.push(bar(1.96, 0.035, 0.34, 0, 0.19, 2.42, WHITE, -0.08), bar(1.94, 0.03, 0.2, 0, 0.265, 2.2, col, -0.3), bar(1.94, 0.03, 0.16, 0, 0.35, 2.06, deep, -0.5)); // 三片前翼
  out.push(bar(1.58, 0.045, 0.34, 0, 1.24, -1.96, CARBON, 0.16), bar(1.58, 0.05, 0.34, 0, 1.41, -2.16, col, 0.85), plate(0.7, 0.012, 0.13, 0, 1.44, -2.19, WHITE, 0.85), bar(1.5, 0.035, 0.2, 0, 0.72, -2.08, CARBON, 0.2), plate(0.05, 0.62, 0.2, 0, 0.98, -1.98, CARBON)); // 后翼
  out.push(plate(0.46, 0.1, 0.72, 0, 0.885, 0.08, CARBON), tint(new THREE.SphereGeometry(0.215, low ? 8 : 16, low ? 6 : 12).scale(1, 1.06, 1.12).translate(0, 1.06, 0.02), WHITE), plate(0.36, 0.1, 0.12, 0, 1.08, 0.2, '#101116'), plate(0.09, 0.05, 0.42, 0, 1.275, 0.0, col)); // 座舱与头盔
  out.push(tint(new THREE.CylinderGeometry(0.1, 0.11, 0.34, low ? 6 : 12).rotateX(Math.PI / 2).translate(0, 0.6, -2.0), '#6d7079'), plate(0.13, 0.07, 0.16, 0, 1.4, -0.36, '#ffc61a')); // 排气管、车顶摄像头
  if (!low) { const c = new THREE.CatmullRomCurve3([[-0.33, 0.9, -0.34], [-0.36, 1.16, -0.2], [-0.32, 1.24, 0.22], [0, 1.22, 0.52], [0.32, 1.24, 0.22], [0.36, 1.16, -0.2], [0.33, 0.9, -0.34]].map((v) => new THREE.Vector3(...v))); out.push(tint(new THREE.TubeGeometry(c, 26, 0.034, 7), CARBON), rod([0, 1.22, 0.52], [0, 0.88, 0.74], 0.028, CARBON)); } // 护环
  return merge(out);
}
const cache = new Map(), body = (hex, low) => { const k = hex + low; if (!cache.has(k)) cache.set(k, share(bodyGeo(hex, low))); return cache.get(k); }; // 同色车共用；low 用于影子和远处
const lightG = (rear) => merge(rear ? [box(0.2, 0.12, 0.05, 0, 0.42, -2.2, '#ff2a1f'), box(0.05, 0.42, 0.03, -0.8, 1.1, -2.31, '#ff2a1f'), box(0.05, 0.42, 0.03, 0.8, 1.1, -2.31, '#ff2a1f')] : [box(0.16, 0.06, 0.05, -0.62, 0.74, 0.42, '#fff6d0'), box(0.16, 0.06, 0.05, 0.62, 0.74, 0.42, '#fff6d0')]); // 尾灯随刹车变亮；前灯让路口的来车更显眼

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
  wheelG ??= wheel(26); wheelLow ??= wheel(10); flameG ??= new THREE.ConeGeometry(0.17, 1.5, 10).rotateX(-Math.PI / 2).translate(0, 0, -0.75);
  const col = COLORS[e.color], root = new THREE.Group(), rig = new THREE.Group(), tilt = new THREE.Group(), mat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.12, clearcoat: 1, clearcoatRoughness: 0.06, envMap: env, envMapIntensity: world.theme.night ? 1.7 : 1 }) /* 底漆加一层清漆；夜里提亮，免得认不出颜色 */, wm = matte({ vertexColors: true });
  if (world.theme.night) mat.color.setScalar(1.35);
  mat.onBeforeCompile = (q) => { q.fragmentShader = q.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n{float k=smoothstep(.012,.05,max(vColor.r,max(vColor.g,vColor.b)));material.clearcoat*=.12+.88*k;}'); }; // 碳纤维件不上清漆
  const brake = new THREE.MeshBasicMaterial({ vertexColors: true });
  tilt.add(new THREE.Mesh(body(col.hex, false), mat), new THREE.Mesh(lightG(false), new THREE.MeshBasicMaterial({ vertexColors: true })), new THREE.Mesh(lightG(true), brake)); rig.add(tilt);
  const wheels = [[-0.96, 1.42], [0.96, 1.42], [-0.98, -1.35], [0.98, -1.35]].map(([x, z], i) => { const h = new THREE.Group(), m = new THREE.Mesh(wheelG, wm); h.position.set(x, 0.472, z); m.scale.x = i < 2 ? 0.82 : 1.06; h.add(m); rig.add(h); return [h, m]; });
  const fm = new THREE.MeshBasicMaterial({ color: '#ff9a3d', transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }), flames = [-0.09, 0.09].map((x) => { const f = new THREE.Mesh(flameG, fm); f.position.set(x, 0.6, -2.14); f.visible = false; tilt.add(f); return f; });
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(2.5, 20, 14), shieldM); bubble.renderOrder = 6; bubble.position.y = 0.8; bubble.visible = false;
  const label = tag(e.name, col), shadow = new THREE.Mesh(world.blobG, world.blobM), near = body(col.hex, false), low = body(col.hex, true), flat = flatShadow(tilt.children[0], low, world.sunDir, world.theme.night ? 0.25 : 0.36); shadow.scale.set(3, 1, 5); root.add(rig, bubble, label);
  rig.traverse((m) => { if (m.isMesh) m.receiveShadow = true; });
  const g = new THREE.Group(); g.add(root, shadow, flat.mesh);
  let live = false; const st = { roll: 0, pitch: 0, slope: 0, wheel: 0 };
  return {
    group: g, root, label,
    detail(d2) { tilt.children[0].geometry = d2 > 3600 ? low : near; for (const [w, m] of wheels) { w.visible = d2 < 32400; m.geometry = d2 > 1600 ? wheelLow : wheelG; } flat.mesh.visible = !live && d2 < 14400; }, // 60 米外换简版车身
    cast(on) { live = on; flat.mesh.visible = !on; rig.traverse((m) => { if (m.isMesh && !flames.includes(m)) m.castShadow = on; }); }, // 精致档用实时影子，流畅档用压平的影子
    update(c, x, y, z, yaw, dt, t, gy, at) {
      let spin = 0; if (c.spin > 0) { const k = 1 - c.spin / c.spinLen; spin = c.spinDir * Math.PI * 4 * (1 - (1 - k) ** 2); }
      root.position.set(x, y, z); root.rotation.y = yaw + spin - c.drift * 0.28;
      const slope = c.air ? Math.max(-0.35, Math.min(0.3, c.vy * 0.045)) : c.p?.slope || 0;
      const ease = Math.min(1, dt * 9); st.slope += (-slope - st.slope) * ease; st.pitch += (-(c.in.brake && !c.drift && c.vf > 5 ? -0.045 : 0) - (c.boost > 0 ? 0.05 : c.in.gas && c.vf < 30 ? 0.02 : 0) - st.pitch) * ease; st.roll += (-c.steer * Math.min(1, c.vf / 25) * 0.075 - st.roll) * ease;
      const bumpy = c.air || c.vf < 5 ? 0 : c.road === 'off' || c.road === 'sand' ? 0.06 : c.kerb ? 0.035 : 0.006; // 车身随悬挂俯仰侧倾，车轮贴着路面
      tilt.rotation.set(st.pitch, 0, st.roll); tilt.position.y = Math.sin(t * 47 + c.i) * bumpy * 0.6; rig.rotation.x = st.slope;
      const sq = c.squash > 0 ? Math.min(1, c.squash * 5) : 0; rig.scale.set(1 + sq * 0.35, 1 - sq * 0.72, 1 + sq * 0.2); brake.color.setScalar(c.in.brake && !c.drift ? 1.5 : 0.55);
      st.wheel += (c.vf / 0.47) * dt; wheels.forEach(([h, m], i) => { m.rotation.x = c.in.brake && !c.drift && c.vf < 2 ? 0 : st.wheel; h.position.y = 0.472 + Math.max(0, Math.sin(t * 53 + i * 2.1 + c.i)) * bumpy; if (i < 2) h.rotation.y = -c.steer * 0.42; });
      const hot = c.boost > 0; for (const f of flames) { f.visible = hot; if (hot) f.scale.set(1, 1, 0.8 + Math.abs(Math.sin(t * 60 + f.position.x)) * 0.7); }
      bubble.visible = c.shield > 0 && (c.shield > 2 || Math.sin(t * 20) > 0); mat.emissive.setHex(c.zap > 0 && Math.sin(t * 40) > 0 ? 0x5a2bd0 : 0); label.position.y = 3.3 - sq;
      shadow.position.set(x, gy + 0.12, z); shadow.rotation.y = yaw + spin; const h = Math.max(0, y - gy), k = 1 / (1 + h * 0.22); shadow.scale.set(3 * k, 1, 5 * k); if (!live) flat.update(x, gy, z, at);
    },
    dispose() { g.traverse((m) => { if (m.isMesh && m.geometry !== near && m.geometry !== low && m.geometry !== wheelG && m.geometry !== wheelLow && m.geometry !== flameG && m.geometry !== world.blobG) m.geometry.dispose(); if (m.material && m.material !== world.blobM && m.material !== shieldM) { m.material.map?.dispose(); m.material.dispose(); } }); },
  };
}
