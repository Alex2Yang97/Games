// 粒子、轮胎印、投射物。全部预先分配，比赛中不产生内存垃圾，避免卡顿。
import * as THREE from 'three';
import { merge, tint, box, matte } from './geo.js';
import { G as SHARED } from './surface.js';

export function makeFx(scene, world) {
  const N = 1400, pos = new Float32Array(N * 3), col = new Float32Array(N * 4), size = new Float32Array(N), vel = new Float32Array(N * 3), life = new Float32Array(N), max = new Float32Array(N), grow = new Float32Array(N), grav = new Float32Array(N), alpha = new Float32Array(N);
  let head = 0; const geo = new THREE.BufferGeometry(), dyn = (a, n) => { const b = new THREE.BufferAttribute(a, n); b.setUsage(THREE.DynamicDrawUsage); return b; };
  geo.setAttribute('position', dyn(pos, 3)); geo.setAttribute('tone', dyn(col, 4)); geo.setAttribute('size', dyn(size, 1));
  // 深度略往镜头偏，烟雾才不会被路面切出硬边
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { h: { value: 800 }, bias: { value: 0.5 }, gGrit: SHARED.gGrit, gSun: SHARED.gSun }, vertexShader: `attribute vec4 tone;attribute float size;varying vec4 c;varying vec3 q,l;uniform float h,bias;uniform vec3 gSun;
void main(){c=tone;vec4 v=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*v;vec4 n=projectionMatrix*vec4(v.xy,min(v.z+min(size*bias,.7),-.4),1.);gl_Position.z=n.z/n.w*gl_Position.w;gl_PointSize=min(h*.5,size*h/max(.5,-v.z));
l=normalize((viewMatrix*vec4(gSun,0.)).xyz);float id=float(gl_VertexID);q=vec3(fract(id*.618),fract(id*.379),smoothstep(.4,.75,size));}`,
    // 大颗粒是烟和尘：受光、边缘成絮；小颗粒是火花：中心更亮
    fragmentShader: `varying vec4 c;varying vec3 q,l;uniform sampler2D gGrit;void main(){vec2 p=gl_PointCoord-.5;float d=length(p);if(d>.5||c.a<.01)discard;vec3 k=c.rgb;float a;
if(q.z>.01){float n=texture2D(gGrit,p*.42+q.xy).g*.65+texture2D(gGrit,p*1.1+q.yx).g*.35;vec3 s=vec3(p.x*2.,-p.y*2.,sqrt(max(0.,1.-4.*d*d)));k*=mix(1.,.72+.42*dot(s,l)+(n-.5)*.35,q.z);a=smoothstep(.5,.12,d+(n-.5)*.42*q.z);}else{a=smoothstep(.5,.2,d);k+=k*smoothstep(.28,.0,d)*.9;}
gl_FragColor=vec4(k,c.a*a);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 5; scene.add(pts);
  const K = {}; const rgb = (h) => (K[h] ??= new THREE.Color(h)), R = () => Math.random() - 0.5;
  function spawn(x, y, z, vx, vy, vz, s, t, hex, a = 0.8, gr = 0, gv = 0) { const i = head; head = (head + 1) % N; const c = rgb(hex); pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz; size[i] = s; life[i] = max[i] = t; grow[i] = gr; grav[i] = gv; alpha[i] = a; col[i * 4] = c.r; col[i * 4 + 1] = c.g; col[i * 4 + 2] = c.b; col[i * 4 + 3] = a; }
  const burst = (x, y, z, n, sp, hexes, s, t, gv = 14) => { for (let i = 0; i < n; i++) spawn(x, y, z, R() * sp, Math.random() * sp * 0.6, R() * sp, s * (0.6 + Math.random() * 0.8), t * (0.6 + Math.random() * 0.6), hexes[i % hexes.length], 1, 0, gv); };

  // 轮胎印
  const S = 900, sp = new Float32Array(S * 12), sg = new THREE.BufferGeometry(), sb = dyn(sp, 3), si = []; for (let i = 0; i < S; i++) si.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
  sg.setAttribute('position', sb); sg.setIndex(si); const skid = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: '#111', transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); skid.frustumCulled = false; skid.renderOrder = 2; scene.add(skid); let sh = 0; const last = new Map();
  function mark(key, x, y, z, rx, rz) { const p = last.get(key); if (!p) { last.set(key, [x, y, z]); return; } const d = Math.hypot(x - p[0], z - p[2]); if (d < 0.7) return; if (d < 4) { const o = sh * 12, w = 0.19; sp.set([p[0] - rx * w, p[1], p[2] - rz * w, p[0] + rx * w, p[1], p[2] + rz * w, x - rx * w, y, z - rz * w, x + rx * w, y, z + rz * w], o); sb.addUpdateRange(o, 12); sb.needsUpdate = true; sh = (sh + 1) % S; } p[0] = x; p[1] = y; p[2] = z; }

  // 投射物与油渍对象池
  const vc = matte({ vertexColors: true }), G = {
    bomb: merge([tint(new THREE.SphereGeometry(0.8, 14, 10), '#2b2f38'), tint(new THREE.CylinderGeometry(0.22, 0.22, 0.4, 8).translate(0, 0.85, 0), '#8b8f9b'), tint(new THREE.SphereGeometry(0.2, 8, 6).translate(0, 1.15, 0), '#ff7d1f')]),
    rocket: merge([tint(new THREE.CylinderGeometry(0.32, 0.32, 1.8, 10).rotateX(Math.PI / 2), '#f7f4ea'), tint(new THREE.ConeGeometry(0.32, 0.7, 10).rotateX(Math.PI / 2).translate(0, 0, 1.25), '#e63329'), box(1.3, 0.08, 0.5, 0, 0, -0.75, '#e63329'), box(0.08, 1.3, 0.5, 0, 0, -0.75, '#e63329')]),
    oil: tint(new THREE.CircleGeometry(2, 20).rotateX(-Math.PI / 2), '#1a1428'),
  };
  const om = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 200, specular: '#b9a2ff', transparent: true, opacity: 0.93, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const pool = { bomb: [], rocket: [], oil: [] }, get = (k, i) => { let m = pool[k][i]; if (!m) { m = new THREE.Mesh(G[k], k === 'oil' ? om : vc); scene.add(m); pool[k].push(m); } m.visible = true; return m; };
  const rings = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); m.visible = false; scene.add(m); return { m, t: 0, r: 1 }; }); let ri = 0;
  const flash = (x, y, z, hex, r) => { const q = rings[ri++ % 6]; q.m.position.set(x, y, z); q.m.material.color.set(hex); q.t = 1; q.r = r; q.m.visible = true; };
  const P = {};
  // 每辆车的持续特效
  function trail(c, x, y, z, yaw, dt) {
    const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx, bx = x - fx * 1.3, bz = z - fz * 1.3;
    const slide = !c.air && c.vf > 9 && (c.drift || c.spin > 0 || Math.abs(c.slip) > 5 || (c.in.brake && c.vf > 14)), dust = { sand: '#d99a5c', off: null, ice: '#e6f7ff', water: '#c8f1ff' }[c.road];
    for (const s of [-1, 1]) { const wx = bx + rx * s, wz = bz + rz * s, key = c.i * 2 + (s > 0 ? 1 : 0);
      if (slide && c.road === 'road') { mark(key, wx, y + 0.1, wz, rx, rz); } else last.delete(key);
      if (slide && Math.random() < dt * 45) { const lit = [null, '#62d8ff', '#ffb13d', '#ff5ad0'][c.tier]; if (lit) spawn(wx, y + 0.3, wz, R() * 6 - fx * 4, 2 + Math.random() * 3, R() * 6 - fz * 4, 0.2, 0.3, lit, 1, 0, 14); spawn(wx, y + 0.35, wz, R() * 2, 0.8, R() * 2, 0.6, 0.45, '#e9ebef', 0.3, 1.7); }
      if (!c.air && c.vf > 7 && (dust !== undefined) && Math.random() < dt * 40) spawn(wx, y + 0.3, wz, R() * 3, 1.5 + Math.random() * 2, R() * 3, c.road === 'water' ? 0.45 : 0.9, 0.6, dust || world.theme.shoulder, 0.42, c.road === 'water' ? 0 : 1.8, c.road === 'water' ? 9 : 0); }
    if (c.boost > 0) for (let n = dt * 170 + Math.random(); n > 1; n--) { const b = Math.random(), k = 0.86 + Math.random() * 0.1; spawn(x - fx * (2.4 + b * 1.1) + R() * 0.16, y + 0.58 + R() * 0.12, z - fz * (2.4 + b * 1.1) + R() * 0.16, c.vx * k + R() * 1.6, R() * 1.4, c.vz * k + R() * 1.6, 0.34 - b * 0.12, 0.1 + Math.random() * 0.09, b < 0.4 ? '#9fd0ff' : b < 0.75 ? '#ffd45a' : '#ff7d1f', 0.8, -1.3); }
    if (c.kerb && c.vf > 20 && Math.random() < dt * 14) spawn(x + rx * Math.sign(c.d) + R(), y + 0.12, z + rz * Math.sign(c.d) + R(), -fx * 9 + R() * 3, 1.5 + Math.random() * 2, -fz * 9 + R() * 3, 0.13, 0.3, '#ffd98a', 1, 0, 12); // 底板擦出火星
    if (c.tow > 0.15 && Math.random() < dt * 30 * c.tow) spawn(x + rx * R() * 2.4 + fx * 2, y + 0.5 + Math.random() * 0.9, z + rz * R() * 2.4 + fz * 2, -fx * 14, 0, -fz * 14, 0.16, 0.22, '#dff1ff', 0.55);
    if (c.zap > 0 && Math.random() < dt * 40) spawn(x + R() * 3, y + 0.5 + Math.random() * 1.4, z + R() * 3, 0, 1, 0, 0.3, 0.2, '#c9a8ff', 1);
  }
  function objects(race, back, T) {
    const n = { bomb: 0, rocket: 0, oil: 0 };
    for (const p of race.shots) { const a = 1 - back; let ds = p.s - p.ps; if (ds < -T.length / 2) ds += T.length; T.at(p.ps + ds * a, P); const d = p.pd + (p.d - p.pd) * a, m = get(p.kind, n[p.kind]++); m.position.set(P.x + P.nx * d, P.y + p.py + (p.y - p.py) * a, P.z + P.nz * d); if (p.kind === 'rocket') { m.rotation.y = Math.atan2(P.tx, P.tz); if (Math.random() < 0.7) spawn(m.position.x, m.position.y, m.position.z, R(), R(), R(), 0.6, 0.4, '#d9dbe2', 0.6, 1.5); } else { m.rotation.x = p.t * 7; if (Math.random() < 0.5) spawn(m.position.x, m.position.y + 1, m.position.z, R() * 2, 1, R() * 2, 0.3, 0.3, '#ffc61a', 1); } }
    for (const o of race.oils) { T.at(o.s, P); const m = get('oil', n.oil++); m.position.set(P.x + P.nx * o.d, P.y + 0.12, P.z + P.nz * o.d); }
    for (const k in pool) for (let i = n[k]; i < pool[k].length; i++) pool[k][i].visible = false;
  }
  function event(e) {
    if (e.type === 'boom') { flash(e.x, e.y, e.z, '#ffb13d', e.kind === 'bomb' ? 7.5 : 4.5); burst(e.x, e.y + 0.6, e.z, 34, 26, ['#ffd45a', '#ff7d1f', '#e63329'], 0.9, 0.7); for (let i = 0; i < 14; i++) spawn(e.x + R() * 3, e.y + 1, e.z + R() * 3, R() * 5, 3 + Math.random() * 3, R() * 5, 2, 1.1, '#4b4d57', 0.6, 2.5); }
    else if (e.type === 'box') burst(e.x, e.y, e.z, 14, 13, ['#ffc61a', '#fff3c4', '#15171c'], 0.45, 0.5);
    else if (e.type === 'hit') burst(e.x, e.y + 1, e.z, 16, 14, e.kind === 'emp' ? ['#c9a8ff', '#8d4fe0'] : ['#ffffff', '#ffc61a'], 0.4, 0.5);
    else if (e.type === 'block') flash(e.x, e.y + 0.8, e.z, '#4fe3f2', 4);
    else if (e.type === 'wall' || e.type === 'bump') burst(e.x, e.y + 0.6, e.z, 7, 10, ['#ffe9a8', '#ffb13d'], 0.25, 0.35);
    else if (e.type === 'land' && e.power > 3) for (let i = 0; i < 10; i++) spawn(e.x + R() * 2.5, e.y + 0.3, e.z + R() * 2.5, R() * 8, 1, R() * 8, 0.8, 0.5, '#e9ebef', 0.5, 2);
    else if (e.type === 'use' && e.item === 'emp') flash(e.x, e.y + 1, e.z, '#8d4fe0', 14);
    else if (e.type === 'finish') burst(e.x, e.y + 3, e.z, 70, 24, ['#e63329', '#ffc61a', '#2368e8', '#22a852', '#ffffff'], 0.5, 1.5, 9);
  }
  function update(dt) {
    for (let i = 0; i < N; i++) { if (life[i] <= 0) continue; life[i] -= dt; const j = i * 3; if (life[i] <= 0) { col[i * 4 + 3] = 0; continue; } vel[j + 1] -= grav[i] * dt; pos[j] += vel[j] * dt; pos[j + 1] += vel[j + 1] * dt; pos[j + 2] += vel[j + 2] * dt; size[i] = Math.max(0.02, size[i] + grow[i] * dt); col[i * 4 + 3] = alpha[i] * Math.min(1, (life[i] / max[i]) * 1.6); }
    geo.attributes.position.needsUpdate = geo.attributes.tone.needsUpdate = geo.attributes.size.needsUpdate = true;
    for (const q of rings) if (q.t > 0) { q.t -= dt * 2.6; q.m.scale.setScalar(q.r * (1 - Math.max(0, q.t) ** 2) + 0.1); q.m.material.opacity = Math.max(0, q.t) * 0.7; q.m.visible = q.t > 0; }
  }
  // 速度线：固定在镜头空间里的一圈细条，只在喷射或吃到尾流的那一格画面里画；位置全在显卡上算
  const SL = 44, sq = new Float32Array(SL * 12), sd = new Float32Array(SL * 16), sx = []; for (let i = 0; i < SL; i++) { const a = (i / SL) * 6.283 + R() * 0.12, r = 2.6 + Math.random() * 3.4, z = Math.random(), l = 2 + Math.random() * 3; for (let k = 0; k < 4; k++) sd.set([a, r, z, l], (i * 4 + k) * 4); sq.set([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], i * 12); sx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(sq, 3)); lg.setAttribute('seed', new THREE.BufferAttribute(sd, 4)); lg.setIndex(sx);
  const streaks = new THREE.Mesh(lg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { gTime: SHARED.gTime, k: { value: 0 } }, vertexShader: 'attribute vec4 seed;varying float a;uniform float gTime;void main(){float f=fract(seed.z+gTime*(1.6+seed.z*.7)),z=-34.+f*32.;vec2 d=vec2(cos(seed.x),sin(seed.x));a=smoothstep(0.,.25,f)*smoothstep(1.,.8,f)*(1.-position.y*.8);gl_Position=projectionMatrix*vec4(d*seed.y+vec2(-d.y,d.x)*position.x*.011,z-position.y*seed.w,1.);}', fragmentShader: 'varying float a;uniform float k;void main(){gl_FragColor=vec4(vec3(.9,.95,1.),a*k);\n#include <colorspace_fragment>\n}' })); streaks.frustumCulled = false; streaks.renderOrder = 7; streaks.visible = false; scene.add(streaks);
  const rush = (c) => { const k = !c || c.done !== null ? 0 : Math.max(c.boost > 0 ? Math.min(1, c.boost * 3) * 0.5 : 0, c.tow * 0.34); streaks.visible = k > 0.02; streaks.material.uniforms.k.value = k; };
  return { mat, spawn, trail, objects, event, update, rush };
}
