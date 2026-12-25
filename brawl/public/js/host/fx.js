// 特效：所有粒子、刀光、冲击波都是同一个实例化网格，运动在显卡上算；另有武器拖尾和飞行道具模型
import * as THREE from 'three';
import { rock, slab } from './body.js';
const N = 3600, C = new THREE.Color(), TAU = 6.283185, rnd = (a = 1, b) => (b === undefined ? (Math.random() * 2 - 1) * a : a + Math.random() * (b - a));
export const SH = { glow: 0, spark: 1, ring: 2, slash: 3, star: 4, smoke: 5, shard: 6, petal: 7, bolt: 8, square: 9, vortex: 10 };

export class Fx {
  constructor(scene) {
    this.scene = scene; this.t = 0; this.head = 0; this.lo = N; this.hi = -1; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = N; this.at = {};
    for (const k of 'ABCDEF') { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('i' + k, a); this.at[k] = a; } for (let i = 0; i < N; i++) this.at.A.array[i * 4 + 3] = -99;
    this.mat = new THREE.ShaderMaterial({ uniforms: { t: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 iA,iB,iC,iD,iE,iF;uniform float t;varying vec2 u;varying vec4 c;varying vec3 s;void main(){float a=t-iA.w,L=iB.w;if(a<0.||a>L||L<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}float k=a/L,d=iE.z,e=d>0.?(1.-exp(-d*a))/d:a;vec3 p=iA.xyz+iB.xyz*e;p.y-=.5*iE.y*a*a;
        float sz=mix(iD.x,iD.y,1.-(1.-k)*(1.-k)),r=iD.z+iD.w*a;vec2 q=position.xy;u=q;q*=vec2(1.,iF.y)*sz;vec4 m=viewMatrix*vec4(p,1.);
        if(iE.w>0.){vec3 v=iB.xyz*exp(-d*a);v.y-=iE.y*a;vec2 w=(viewMatrix*vec4(v,0.)).xy;float l=length(w);w=l>.01?w/l:vec2(1.,0.);q.x*=1.+l*iE.w;q=vec2(q.x*w.x-q.y*w.y,q.x*w.y+q.y*w.x);m.xy+=q;}
        else{float cs=cos(r),sn=sin(r);q=vec2(q.x*cs-q.y*sn,q.x*sn+q.y*cs);if(iF.x!=0.){float ct=cos(iF.x),st=sin(iF.x);m=viewMatrix*vec4(p+vec3(q.x,q.y*ct,q.y*st),1.);}else m.xy+=q;}
        s=vec3(iE.x,k,iF.w);c=vec4(iC.rgb,iC.w);c.rgb*=1.;s.z=iF.w;gl_Position=projectionMatrix*m;vA=iF.z;}`.replace('varying vec3 s;', 'varying vec3 s;varying float vA;'),
      fragmentShader: `varying vec2 u;varying vec4 c;varying vec3 s;varying float vA;float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
        void main(){float k=s.y,r=length(u),a=0.,fade=1.-k*k;int S=int(s.x+.5);vec3 col=c.rgb;
        if(S==0){a=pow(max(0.,1.-r),2.2)*fade;}else if(S==1){a=smoothstep(1.,.0,abs(u.y))*smoothstep(1.,.2,abs(u.x))*fade;a*=a;}else if(S==2){float w=mix(.24,.04,k);a=smoothstep(w,0.,abs(r-1.+w))*fade;}
        else if(S==3){float R=length(u-vec2(-.18,0.)*(1.-k)),o=smoothstep(1.,.93,r),i=smoothstep(.45+.3*k,.92,length(u*vec2(1.,.94)+vec2(.22,0.)));float g=atan(u.y,u.x);float sw=smoothstep(-2.3+4.*min(1.,k*2.4),-2.6+4.*min(1.,k*2.4)+1.2,1.7-g)*smoothstep(2.1,1.2,abs(g));a=o*i*sw*fade;col=mix(col,vec3(max(col.r,max(col.g,col.b))),pow(i,6.)*.65);}
        else if(S==4){float g=atan(u.y,u.x),ray=pow(abs(cos(g*s.z)),14.)*.85+.18;a=smoothstep(ray,0.,r)*fade;a+=pow(max(0.,1.-r*1.8),3.)*fade;}
        else if(S==5){float q=n(u*2.2+s.z*9.)*.6+n(u*5.+s.z*5.)*.4;a=smoothstep(1.,.25,r+q*.55*(.6+k))*(1.-k)*min(1.,k*9.);}
        else if(S==6){float d=max(abs(u.x)*1.7+u.y*.5,-u.y);a=step(d,.62)*min(1.,(1.-k)*4.);col*=.7+.6*step(0.,u.x);}
        else if(S==7){float d=length(vec2(u.x*1.7,u.y+.25*u.x*u.x));a=smoothstep(.95,.85,d)*min(1.,(1.-k)*4.)*min(1.,k*8.);col*=.82+.25*u.y;}
        else if(S==8){float y=u.y+(n(vec2(u.x*4.+s.z*30.,floor(k*7.)+s.z*9.))-.5)*1.1+(n(vec2(u.x*13.,floor(k*7.)*3.+s.z))-.5)*.4;a=(smoothstep(.09,.0,abs(y))+smoothstep(.5,0.,abs(y))*.25)*smoothstep(1.,.8,abs(u.x))*fade;}
        else if(S==9){a=step(max(abs(u.x),abs(u.y)),.7)*fade;}
        else{float g=atan(u.y,u.x)+r*5.;float q=n(vec2(g*1.3+s.z*7.,r*3.-k*4.));a=smoothstep(1.,.5,r)*smoothstep(.12,.4,r)*q*q*2.*fade*min(1.,k*5.);}
        a=clamp(a,0.,1.)*vA;if(a<.004)discard;gl_FragColor=vec4(col*a,a*(1.-c.w));}` });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 10; scene.add(this.mesh);
    this.lights = [0, 1].map(() => { const l = new THREE.PointLight('#fff', 0, 16, 1.6); l.position.set(0, 0, 3); scene.add(l); return l; }); this.li = 0; this.shots = new Map(); this.zones = new Map(); this.items = new Map(); this.trails = []; this.basic = new Map();
  }
  // o: c 颜色，i 亮度，s/s1 起止大小，v 速度，life，g 重力，d 阻力，st 拉伸，rot/w 旋转，add 叠加程度，a 透明度，tilt 躺平，asp 高宽比，seed
  put(shape, x, y, z, o = {}) {
    const i = this.head; this.head = (i + 1) % N; const j = i * 4, { A, B, C: K, D, E, F } = this.at; C.set(o.c || '#fff').multiplyScalar(o.i ?? 1); const v = o.v || [0, 0, 0], s = o.s ?? 0.3;
    A.array.set([x, y, z, this.t + (o.wait || 0)], j); B.array.set([v[0], v[1], v[2] || 0, o.life ?? 0.4], j); K.array.set([C.r, C.g, C.b, o.add ?? 1], j); D.array.set([s, o.s1 ?? s, o.rot ?? 0, o.w ?? 0], j); E.array.set([shape, o.g ?? 0, o.d ?? 0, o.st ?? 0], j); F.array.set([o.tilt ?? 0, o.asp ?? 1, o.a ?? 1, o.seed ?? Math.random()], j); this.lo = Math.min(this.lo, i); this.hi = Math.max(this.hi, i);
  }
  burst(n, shape, x, y, z, sp, o) { for (let i = 0; i < n; i++) { const a = o.dir === undefined ? Math.random() * TAU : o.dir + rnd(o.arc ?? 0.6), v = sp * rnd(0.35, 1), k = rnd(0.6, 1.25); this.put(shape, x, y, z + rnd(0.2), { ...o, v: [Math.cos(a) * v, Math.sin(a) * v + (o.up || 0), rnd(sp * 0.35)], s: (o.s ?? 0.2) * k, s1: (o.s1 ?? 0) * k, life: (o.life ?? 0.5) * rnd(0.6, 1.2), rot: Math.random() * TAU, w: o.w ? rnd(o.w) : 0 }); } }
  light(x, y, c, power) { const l = this.lights[this.li = (this.li + 1) % this.lights.length]; l.color.set(c); l.intensity = Math.max(l.intensity, power * 0.38); l.position.set(x, y + 0.4, 2.6); }
  update(dt) { this.t += dt; this.mat.uniforms.t.value = this.t; for (const l of this.lights) l.intensity *= Math.exp(-9 * dt); if (this.hi >= 0) { for (const k in this.at) { const a = this.at[k]; a.clearUpdateRanges(); a.addUpdateRange(this.lo * 4, (this.hi - this.lo + 1) * 4); a.needsUpdate = true; } this.lo = N; this.hi = -1; } }
  glowMat(c, i = 2.5) { const k = c + i; if (!this.basic.has(k)) this.basic.set(k, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i) })); return this.basic.get(k); }

  // ---- 常用组合 ----
  impact(x, y, c, k, dir, fx) { // k: 0–1 力度
    this.put(SH.star, x, y, 0.7, { c, i: 1.8, s: 0.4 + k * 1.2, s1: 0.9 + k * 2.1, life: 0.13 + k * 0.12, rot: Math.random() * 3, seed: 2 + ((Math.random() * 2) | 0) }); this.put(SH.glow, x, y, 0.65, { c: '#fff', i: 1.3, s: 0.4 + k * 0.6, s1: 0.2, life: 0.1 });
    this.burst(5 + (k * 16) | 0, SH.spark, x, y, 0.5, 9 + k * 17, { c, i: 3, s: 0.05 + k * 0.03, s1: 0.01, st: 0.45, d: 4, g: 14, life: 0.32 + k * 0.2, dir: dir > 0 ? 0.35 : 2.8, arc: 1.3 }); if (k > 0.35) { this.put(SH.ring, x, y, 0.4, { c, i: 1.7, s: 0.3, s1: 1.6 + k * 2.4, life: 0.28 }); this.burst(4, SH.smoke, x, y, 0, 3, { c: '#cfc4dd', add: 0, a: 0.35, s: 0.3, s1: 0.9, d: 3, life: 0.5 }); this.light(x, y, c, 60 + k * 160); }
    if (fx === 'burn') this.fire(x, y, 9, 4); if (fx === 'chill' || fx === 'freeze') this.burst(7, SH.shard, x, y, 0.4, 7, { c: '#bdf3ff', i: 1.6, add: 0.5, s: 0.13, s1: 0.05, g: 16, d: 1, life: 0.6, w: 9 }); if (fx === 'shock') for (let i = 0; i < 3; i++) this.put(SH.bolt, x, y, 0.6, { c: '#c9a2ff', i: 3, s: 1.3, asp: 0.5, life: 0.2, rot: Math.random() * 3 });
  }
  fire(x, y, n, sp = 3, s = 0.34) { this.burst(n, SH.glow, x, y, 0.2, sp, { c: '#ff6a1c', i: 1.7, s, s1: 0.04, d: 2.5, g: -5, life: 0.45 }); this.burst((n / 3) | 0, SH.glow, x, y, 0.3, sp * 0.6, { c: '#ffd25a', i: 2, s: s * 0.6, s1: 0, d: 2, g: -7, life: 0.32 }); }
  dust(x, y, n, sp = 3) { for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1; this.put(SH.smoke, x + s * 0.2, y + 0.12, rnd(0.5), { c: '#d8cfe0', add: 0, a: 0.42, v: [s * rnd(0.3, 1) * sp, rnd(0.2, 1), rnd(1)], d: 3.5, s: 0.16, s1: 0.55, life: rnd(0.3, 0.6), rot: Math.random() * TAU }); } }
  explode(x, y, r, c = '#ff7a2a') { this.put(SH.glow, x, y, 0.6, { c: '#fff2c8', i: 3, s: r * 1.1, s1: r * 0.4, life: 0.2 }); this.put(SH.ring, x, y, 0.5, { c, i: 2.4, s: r * 0.3, s1: r * 1.5, life: 0.36 }); this.fire(x, y, 12 + r * 5, r * 4.2, 0.3 + r * 0.16); this.burst(6 + r * 2, SH.smoke, x, y, -0.3, r * 2.4, { c: '#3a2f45', add: 0, a: 0.6, s: r * 0.25, s1: r * 0.7, d: 2.4, g: -2, life: 0.95 }); this.burst(10 + r * 5, SH.spark, x, y, 0.4, r * 9, { c: '#ffc46b', i: 3, s: 0.06, s1: 0.01, st: 0.4, d: 3, g: 18, life: 0.6 }); this.light(x, y, c, 260); }
  slash(x, y, dir, c, s, rot, tilt = 0.5) { this.put(SH.slash, x, y, 0.45, { c, i: 2.3, s, s1: s * 1.18, life: 0.2, rot: dir > 0 ? rot : Math.PI - rot, tilt }); }

  // ---- 武器拖尾 ----
  trail(c) {
    const n = 14, g = new THREE.BufferGeometry(), p = new Float32Array(n * 6), k = new Float32Array(n * 2 * 2), idx = []; for (let i = 0; i < n; i++) { k.set([i / (n - 1), 0, i / (n - 1), 1], i * 4); if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('k', new THREE.BufferAttribute(k, 2)); g.setIndex(idx); const col = new THREE.Color(c), m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { c: { value: col }, a: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'attribute vec2 k;varying vec2 u;void main(){u=k;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;uniform vec3 c;uniform float a;void main(){float f=clamp(1.-u.x,0.,1.);f*=f;float e=pow(clamp(u.y,0.,1.),2.5);gl_FragColor=vec4(mix(c*1.3,vec3(1.8),e*.5*f),f*(.12+.88*e)*a);}' }));
    m.frustumCulled = false; m.renderOrder = 9; m.visible = false; this.scene.add(m); const A = new THREE.Vector3(), B = new THREE.Vector3(); const t = { mesh: m, on: 0, tick: (rig, active, dt, off) => {
      if (active && t.on <= 0) { rig.tip(A, B, off); for (let i = 0; i < n; i++) p.set([A.x, A.y, A.z, B.x, B.y, B.z], i * 6); } t.on = active ? 1 : t.on - dt * 7; m.visible = t.on > 0; if (!m.visible) return; if (dt > 0) { p.copyWithin(6, 0, (n - 1) * 6); rig.tip(A, B, off); p.set([A.x, A.y, A.z, B.x, B.y, B.z], 0); g.attributes.position.needsUpdate = true; } m.material.uniforms.a.value = Math.max(0, t.on);
    }, free: () => { this.scene.remove(m); g.dispose(); m.material.dispose(); } }; return t;
  }

  // ---- 飞行道具 ----
  model(s) {
    const G = new THREE.Group(), add = (g, m, f) => { const q = new THREE.Mesh(g, m); f?.(q); G.add(q); return q; }, geo = (k, f) => ((this.geoCache ??= {})[k] ??= f()), std = (k, o) => ((this.stdCache ??= {})[k] ??= new THREE.MeshStandardMaterial(o));
    switch (s.kind) {
      case 'shard': add(geo('shard', () => new THREE.OctahedronGeometry(0.16).scale(3, 1, 1)), std('ice', { color: '#a9ecff', roughness: 0.05, metalness: 0.1, emissive: '#39b6ff', emissiveIntensity: 1.6 })); break;
      case 'bolt': add(geo('orb', () => new THREE.SphereGeometry(0.17, 14, 10)), this.glowMat('#8fe6ff', 2.6)); break;
      case 'star': add(geo('star', () => slab(Array.from({ length: 8 }, (_, i) => { const r = i % 2 ? 0.1 : 0.4, a = i * Math.PI / 4; return [Math.cos(a) * r, Math.sin(a) * r]; }), 0.04)), std('steel', { color: '#9c86d6', metalness: 0.8, roughness: 0.25, emissive: '#7a3cff', emissiveIntensity: 1 }), (q) => { q.rotation.x = 0.5; }); break;
      case 'rock': case 'meteor': add(geo('rock', () => rock(0.75, 3, 1, 1, 1, 1)), std(s.kind, { color: s.kind === 'rock' ? '#9a968a' : '#4a3432', roughness: 0.95, emissive: s.kind === 'rock' ? '#000' : '#ff4a10', emissiveIntensity: 0.9, flatShading: true }), (q) => { q.castShadow = true; }); break;
      case 'missile': add(geo('mis', () => new THREE.CapsuleGeometry(0.1, 0.3, 4, 10).rotateZ(Math.PI / 2)), std('mis', { color: '#f2f5f7', roughness: 0.35, metalness: 0.3 })); add(geo('mtip', () => new THREE.SphereGeometry(0.105, 10, 8).translate(0.17, 0, 0)), this.glowMat('#ff4538', 1.6)); break;
      case 'laser': add(geo('las', () => new THREE.CapsuleGeometry(0.07, 0.75, 4, 8).rotateZ(Math.PI / 2)), this.glowMat('#4dffd2', 4), (q) => { if (s.big) q.scale.set(1.3, 2, 2); }); break;
      case 'arrow': add(geo('shaft', () => new THREE.CylinderGeometry(0.022, 0.022, 1, 6).rotateZ(Math.PI / 2)), std('wood', { color: '#e9ffd8', emissive: '#7cff3a', emissiveIntensity: 1.2 }), (q) => { if (s.big) q.scale.setScalar(1.9); }); add(geo('head', () => new THREE.ConeGeometry(0.075, 0.24, 6).rotateZ(-Math.PI / 2).translate(0.56, 0, 0)), this.glowMat('#c9ff8a', 3), (q) => { if (s.big) q.scale.setScalar(1.9); }); break;
      case 'hook': add(geo('hook', () => new THREE.TorusGeometry(0.24, 0.05, 8, 18, 4)), this.glowMat('#ff4fa0', 3)); G.chain = add(geo('chain', () => { const g = new THREE.BoxGeometry(1, 0.07, 0.07); g.translate(-0.5, 0, 0); return g; }), this.glowMat('#b0287a', 1.6)); break;
      default: break;
    } this.scene.add(G); return G;
  }
  drawShots(list, a, dt, fighters) {
    for (const s of list) {
      let G = this.shots.get(s.id); if (!G) { G = this.model(s); G.x = s.px; G.y = s.py; this.shots.set(s.id, G); } G.seen = this.t; const x = s.px + (s.x - s.px) * a, y = s.py + (s.y - s.py) * a, L = Math.hypot(x - G.x, y - G.y), ang = Math.atan2(s.vy, s.vx); G.position.set(x, y, 0.1); if (s.kind !== 'rock' && s.kind !== 'meteor' && s.kind !== 'star') G.rotation.z = ang; else G.rotation.z -= dt * (s.kind === 'star' ? 26 : 6) * (Math.sign(s.vx) || 1);
      G.gap = (G.gap || 0) + dt; const p = (every, f) => { if (G.gap >= every) { G.gap = 0; f(); } }, back = (sh, o) => this.put(sh, x + rnd(0.1), y + rnd(0.1), rnd(0.15), o);
      if (s.kind === 'wave') { if (!G.t0) { G.t0 = 1; } p(0.022, () => { this.put(SH.slash, x - Math.sign(s.vx) * 0.5, y, 0.3, { c: '#ff6420', i: 2.6, s: 1.15, s1: 1.25, life: 0.13, rot: s.vx > 0 ? 0 : Math.PI, seed: 0 }); this.fire(x - Math.sign(s.vx) * 0.4, y + rnd(0.9), 3, 2, 0.3); }); }
      else if (s.kind === 'dragon') p(0.018, () => { const h = s.vx > 0 ? 0 : Math.PI; this.fire(x + rnd(0.8), y + rnd(0.9), 7, 3.4, 0.75); this.put(SH.glow, x, y, 0.4, { c: '#ffb43a', i: 2, s: 1.6, s1: 0.5, life: 0.35 }); this.put(SH.vortex, x, y, 0.5, { c: '#ff5a14', i: 2.4, s: 2.4, s1: 1.4, life: 0.4, w: s.vx > 0 ? -8 : 8 }); this.put(SH.slash, x + Math.cos(h) * 0.5, y, 0.6, { c: '#ffce58', i: 2.4, s: 2, s1: 1.6, life: 0.16, rot: h }); this.light(x, y, '#ff7a2a', 170); });
      else if (s.kind === 'tornado') p(0.03, () => { for (let i = 0; i < 3; i++) { const k = Math.random(), r = 0.35 + k * 1.15; this.put(SH.ring, x + rnd(0.15), y - 1.1 + k * 3, 0, { c: '#c8ffb0', i: 0.9, s: r * 0.7, s1: r, life: 0.24, tilt: 1.25, a: 0.7 }); } this.put(SH.vortex, x, y - 0.9, 0.2, { c: '#a5f089', i: 0.9, s: 0.9, s1: 1.7, life: 0.35, tilt: 1.3, w: -14 }); this.put(SH.petal, x + rnd(0.5), y - 1, rnd(0.6), { c: '#7dd14f', add: 0, s: 0.13, v: [rnd(4), rnd(3, 8), rnd(3)], d: 1, life: 0.8, w: 9, rot: rnd(3) }); });
      else if (s.kind === 'missile') p(0.02, () => { back(SH.glow, { c: '#ffb347', i: 2, s: 0.17, s1: 0.03, life: 0.18 }); back(SH.smoke, { c: '#cfd6de', add: 0, a: 0.4, s: 0.1, s1: 0.34, life: 0.5 }); });
      else if (s.kind === 'meteor') p(0.018, () => { this.fire(x + rnd(0.3), y + 0.4, 5, 2, 0.6); back(SH.smoke, { c: '#392c38', add: 0, a: 0.45, s: 0.4, s1: 0.9, life: 0.6 }); });
      else if (s.kind === 'rock') p(0.05, () => back(SH.smoke, { c: '#b9ad98', add: 0, a: 0.35, s: 0.25, s1: 0.5, life: 0.4 }));
      else if (L > 0.12) { const c = { shard: '#8fe8ff', bolt: '#7cd8ff', star: '#a66cff', laser: '#3dffcb', arrow: s.big ? '#d2ffa0' : '#97f05a', hook: '#ff4fa0' }[s.kind], v = [s.vx * 0.02, s.vy * 0.02, 0]; this.put(SH.spark, (x + G.x) / 2, (y + G.y) / 2, 0, { c, i: 1.7, s: L * 0.65, s1: L * 0.6, asp: (s.big ? 0.34 : 0.17) / Math.max(0.2, L * 0.65), life: 0.16, rot: ang, v }); if (s.kind === 'shard' || s.kind === 'bolt') p(0.03, () => back(SH.glow, { c: '#c5f6ff', i: 1.5, s: 0.09, s1: 0, life: 0.35, v: [rnd(1), rnd(1), 0] })); if (s.big && s.kind === 'arrow') p(0.025, () => this.put(SH.ring, x, y, 0, { c: '#d2ffa0', i: 1.1, s: 0.15, s1: 0.65, asp: 1, life: 0.22 })); }
      if (G.chain) { const f = fighters[s.by], dx = x - f.x, dy = y - f.y - 1.05; G.chain.scale.x = Math.hypot(dx, dy); G.chain.rotation.z = Math.atan2(dy, dx) - G.rotation.z; } G.x = x; G.y = y;
    }
    for (const [id, G] of this.shots) if (G.seen !== this.t) { this.scene.remove(G); this.shots.delete(id); }
  }
  // ---- 持续区域 ----
  drawZones(list, a, dt) {
    for (const z of list) {
      let S = this.zones.get(z.id); if (!S) { S = { t: 0, group: new THREE.Group() }; this.zones.set(z.id, S); this.scene.add(S.group);
        if (z.kind === 'beam') { S.core = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 60, 24, 1, true).translate(0, 30, 0), new THREE.ShaderMaterial({ uniforms: { t: { value: 0 }, k: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: 'varying vec3 n,w;varying vec2 u;void main(){u=uv;n=normalMatrix*normal;vec4 m=modelViewMatrix*vec4(position,1.);w=m.xyz;gl_Position=projectionMatrix*m;}', fragmentShader: 'varying vec3 n,w;varying vec2 u;uniform float t,k;void main(){float f=clamp(abs(dot(normalize(n),normalize(w))),0.,1.);float s=.75+.25*sin(u.y*220.-t*40.+sin(u.x*25.)*2.);gl_FragColor=vec4(mix(vec3(.05,1.,.75),vec3(1.3,1.9,1.75),pow(f,5.))*s,pow(f,1.8)*k*.8);}' })); S.group.add(S.core); }
        if (z.kind === 'hole') { S.core = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), new THREE.ShaderMaterial({ vertexShader: 'varying vec3 n,w;void main(){n=normalMatrix*normal;vec4 m=modelViewMatrix*vec4(position,1.);w=m.xyz;gl_Position=projectionMatrix*m;}', fragmentShader: 'varying vec3 n,w;void main(){float f=clamp(1.-abs(dot(normalize(n),normalize(w))),0.,1.);gl_FragColor=vec4(vec3(3.2,.5,1.9)*pow(f,4.),1.);}' })); S.group.add(S.core); } }
      S.seen = this.t; S.t += dt; const x = z.px + (z.x - z.px) * a, y = z.py + (z.y - z.py) * a; S.group.position.set(x, y, 0); if (dt <= 0) continue; const every = (n, f) => { S.acc = (S.acc || 0) + dt * n; while (S.acc >= 1) { S.acc--; f(); } };
      if (z.kind === 'beam') { const k = z.t < 22 ? 0.12 : Math.min(1, (z.t - 22) / 6) * Math.min(1, (z.life - z.t) / 10); S.group.position.y = -12; S.core.material.uniforms.t.value = this.t; S.core.material.uniforms.k.value = k; S.core.scale.set(0.15 + k * z.r * 0.85, 1, 0.15 + k * z.r * 0.85); if (k > 0.3) every(60, () => { this.put(SH.spark, x + rnd(1), 0.1, 0.5, { c: '#7dffe0', i: 3, s: 0.07, s1: 0.01, st: 0.4, v: [rnd(12), rnd(4, 13), rnd(4)], g: 24, life: 0.45 }); if (Math.random() < 0.3) this.put(SH.ring, x, 0.08, 0, { c: '#3dffcb', i: 1.6, s: 0.6, s1: 3, life: 0.35, tilt: 1.45 }); this.light(x, 1, '#4dffd2', 150); }); }
      else if (z.kind === 'blizzard') every(130, () => { const q = Math.random() * TAU, r = z.r * Math.sqrt(Math.random()), s = r * 1.6 + 3; this.put(Math.random() < 0.72 ? SH.glow : SH.shard, x + Math.cos(q) * r, y + Math.sin(q) * r * 0.85, rnd(2.5), { c: '#d4f6ff', i: 1.25, add: 0.7, s: rnd(0.05, 0.14), s1: 0.02, v: [-Math.sin(q) * s, Math.cos(q) * s, 0], life: rnd(0.35, 0.7), w: 6, d: 0.6 }); if (Math.random() < 0.1) this.put(SH.vortex, x, y, -0.6, { c: '#7fd4ff', i: 0.65, s: z.r, s1: z.r * 0.9, life: 0.7, w: 3, rot: rnd(3) }); });
      else if (z.kind === 'hole') { const k = Math.min(1, z.t / 14) * (z.t > z.life - 12 ? (z.life - z.t) / 12 : 1); S.core.scale.setScalar(Math.max(0.01, 1.05 * k + Math.sin(this.t * 20) * 0.03)); every(90, () => { const q = Math.random() * TAU, r = rnd(3, z.r); this.put(SH.spark, x + Math.cos(q) * r, y + Math.sin(q) * r, rnd(1), { c: Math.random() < 0.5 ? '#ff4fa0' : '#8d55ff', i: 2, s: 0.09, s1: 0.02, st: 0.16, v: [-Math.cos(q) * r * 2 - Math.sin(q) * r * 1.2, -Math.sin(q) * r * 2 + Math.cos(q) * r * 1.2, 0], life: 0.48 }); if (Math.random() < 0.16) { this.put(SH.vortex, x, y, 0.2, { c: '#d43cff', i: 1.4, s: 3.4, s1: 1.2, life: 0.6, w: -9, tilt: 0.7 }); this.put(SH.vortex, x, y, -0.4, { c: '#ff4fa0', i: 0.8, s: 5.4, s1: 2, life: 0.8, w: -5 }); } }); }
      else if (z.kind === 'rain') every(24, () => this.put(SH.ring, x + rnd(z.r), 0.08, rnd(1.5), { c: '#b8ff7a', i: 0.8, s: 0.2, s1: 0.8, life: 0.4, tilt: 1.45 }));
    }
    for (const [id, S] of this.zones) if (S.seen !== this.t) { this.scene.remove(S.group); S.core?.geometry.dispose(); S.core?.material.dispose(); this.zones.delete(id); }
  }
  drawItems(list) {
    const cs = { heal: '#5dff9b', power: '#ffc93a', haste: '#5fd0ff' };
    for (const p of list) { let G = this.items.get(p.id); if (!G) { G = new THREE.Group(); const o = new THREE.Mesh(new THREE.IcosahedronGeometry(0.26, 0), this.glowMat(cs[p.k], 1.7)), s = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 16), new THREE.MeshPhysicalMaterial({ color: cs[p.k], transparent: true, opacity: 0.3, roughness: 0.05, metalness: 0.1, clearcoat: 1 })); G.add(o, s); this.scene.add(G); this.items.set(p.id, G); } G.seen = this.t; G.position.set(p.x, p.y + Math.sin(this.t * 3 + p.id) * 0.1, 0); G.children[0].rotation.set(this.t * 1.5, this.t * 2, 0); G.visible = p.t < 900 || Math.floor(this.t * 8) % 2 > 0; if (Math.random() < 0.12) this.put(SH.glow, p.x + rnd(0.5), p.y + rnd(0.4), rnd(0.4), { c: cs[p.k], i: 1.6, s: 0.08, s1: 0, v: [0, 1.4, 0], life: 0.7 }); }
    for (const [id, G] of this.items) if (G.seen !== this.t) { this.scene.remove(G); G.children.forEach((m) => m.geometry.dispose()); this.items.delete(id); }
  }
}
