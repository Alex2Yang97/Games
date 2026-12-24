// 根据赛道数据搭出整个场景。同类物体合并或实例化，并按区域切块，看不见的区域不画。
import * as THREE from 'three';
import { SHOULDER, hazardAt, gap } from '../sim/track.js';
import { C, lerp, smooth, noise, seeded, canvasTex, tint, merge, coarse, box, cyl, ball, fade, Kit, Quads, waterMaterial, matte } from './geo.js';
import { roadGrain } from './look.js';
import { THEMES, PROPS, PLACES } from './places.js';

// 沿赛道拉出一条带子：横截面由 (d, 高度) 点列给出，也可以是随位置变化的函数。skip 返回 true 的格子不画，drop 可压低某些点
function ribbon(T, from, len, prof, vRepeat, { lift = 0, step = 2, skip, drop } = {}) {
  const full = len >= T.length, n = Math.max(2, Math.round(len / step)), pos = [], uv = [], idx = [], o = {}, fn = typeof prof === 'function'; let m = 0; const bad = [];
  for (let i = 0; i <= n; i++) {
    const s = from + (full ? ((i % n) * T.length) / n : (i / n) * len); T.at(s, o); const P = fn ? prof(s, o) : prof; m = P.length;
    for (let j = 0; j < m; j++) { const [d, h] = P[j], x = o.x + o.nx * d, z = o.z + o.nz * d; let y = o.y + h + lift; if (drop) y = drop(s, x, y, z); pos.push(x, y, z); uv.push(j / (m - 1), (i / n) * vRepeat); bad.push(skip ? skip(s, x, z) : false); }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + m; if (bad[a] || bad[b] || bad[a + 1] || bad[b + 1]) continue; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const bounds = (T, m) => [Math.min(...T.x) - m, Math.max(...T.x) + m, Math.min(...T.z) - m, Math.max(...T.z) + m];

const SKY = `uniform vec3 a,b,c,sunC,sunD;uniform float cloud,star,t;varying vec3 p;
float hash(vec2 q){return fract(sin(dot(q,vec2(41.3,289.1)))*43758.5453);}
float vn(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
void main(){vec3 n=normalize(p);float h=n.y;vec3 k=mix(c,b,smoothstep(.0,.14,h));k=mix(k,a,smoothstep(.1,.62,h));
float s=max(0.,dot(n,sunD));k+=sunC*(pow(s,8.)*.16+pow(s,60.)*.3*(1.-star*.6));k=mix(k,sunC*1.15,smoothstep(.9988,.9993,s));
if(star>0.&&h>.05){vec2 g=vec2(atan(n.x,n.z)*70.,h*110.);float r=hash(floor(g));vec2 f=fract(g)-.5;k+=step(.982,r)*smoothstep(.3,.0,length(f))*smoothstep(.12,.5,h)*.8;}
if(h>.015){vec2 q=n.xz/(h+.12)*1.5+t*.006;float v=vn(q)*.5+vn(q*2.1+7.)*.27+vn(q*4.3+3.)*.14+vn(q*8.7)*.09;float m=smoothstep(1.-cloud*.62,1.12-cloud*.45,v+.22)*smoothstep(.015,.2,h);vec3 lit=mix(mix(c,b,.5),mix(vec3(1.),sunC,.35),(1.-star*.75)*(.72+.28*s));k=mix(k,lit,m*.82);}
gl_FragColor=vec4(k,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;

const SPREAD = { rock: 2.7, greyrock: 2.7, oak: 6.2, cypress: 4.4, plane: 2.6, pine: 2.5, snowpine: 2.5, palm: 2.2, bush: 1.9, juniper: 1.6, umbrella: 2.2, cactus: 1.6 }; // 各种布景的半径，离护栏至少这么远
const PLANTS = new Set(['bush', 'flowers', 'plane', 'oak', 'cypress', 'juniper', 'palm', 'pine', 'snowpine']), LAMPS = { lamp: [1.9, '#bfe9ff', 13, 1.5], gaslamp: [0, '#ffc873', 9, 1.7], taxi: [0, '#ffd98a', 5, 0.4] };
const LEAFY = new Set(['bush', 'flowers', 'plane', 'oak', 'cypress', 'juniper']);
export function buildWorld(T) {
  const lods = [];
  const id = T.def.id, th = THEMES[id], place0 = PLACES[id], group = new THREE.Group(), rnd = seeded(id.length * 977 + id.charCodeAt(0) * 31 + 13), W = T.half, L = T.length, tickers = [], edge = W + SHOULDER;
  const vcol = matte({ vertexColors: true }), plantM = matte({ vertexColors: true, roughness: 0.8 }), lights = []; vcol.userData.grain = 0.3; plantM.userData.grain = 0.75; plantM.userData.plant = true;
  const add = (g, m, order) => { const o = new THREE.Mesh(g, m); if (order) o.renderOrder = order; o.receiveShadow = true; group.add(o); return o; };
  const cast = (o) => { o.castShadow = true; return o; }, sunDir = new THREE.Vector3(...th.sunDir).normalize();

  // 天空：渐变、太阳光晕、流动的云、夜里的星星
  const skyM = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: C(th.top) }, b: { value: C(th.mid) }, c: { value: C(th.fog) }, sunC: { value: C(th.sun) }, sunD: { value: sunDir }, cloud: { value: th.clouds }, star: { value: th.night ? 1 : 0 }, t: { value: 0 } }, vertexShader: 'varying vec3 p;void main(){p=position;vec4 q=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=q.xyww;}', fragmentShader: SKY });
  const sky = add(new THREE.SphereGeometry(900, 32, 20), skyM); sky.frustumCulled = false; sky.userData.sky = true; sky.renderOrder = 50; tickers.push((t) => { skyM.uniforms.t.value = t; });

  // ---- 地形 ----
  const cx = (Math.min(...T.x) + Math.max(...T.x)) / 2, cz = (Math.min(...T.z) + Math.max(...T.z)) / 2, minZ = Math.min(...T.z), maxZ = Math.max(...T.z);
  const dist = (x, z) => { let best = 1e9, at = 0; for (let i = 0; i < T.N; i++) { const dx = x - T.x[i], dz = z - T.z[i], d = dx * dx + dz * dz; if (d < best) { best = d; at = i; } } return [Math.sqrt(best), at]; };
  // 一次扫描得到：离地面路段的距离、周围路面的平均高度、不得高过的上限、离桥的距离
  const R = {}; const survey = (x, z) => {
    let g = 1e9, o = 1e9, sw = 0, sy = 0, cap = 1e9, deck = 1e9;
    for (let i = 0; i < T.N; i++) { const dx = x - T.x[i], dz = z - T.z[i], d2 = dx * dx + dz * dz; if (T.over[i]) { if (d2 < o) o = d2; if (d2 < 3600) deck = Math.min(deck, T.y[i] - 1.9 + 0.7 * Math.max(0, Math.sqrt(d2) - edge - 2)); continue; } if (d2 < g) g = d2; const w = 1 / (d2 * d2 + 40); sw += w; sy += w * T.y[i]; if (d2 < 6400) cap = Math.min(cap, T.y[i] - 0.7 + 0.5 * Math.max(0, Math.sqrt(d2) - edge - 2)); }
    R.d = Math.sqrt(g); R.o = Math.sqrt(o); R.b = Math.min(sy / sw - 0.7, cap); R.cap = cap; R.deck = deck; return R;
  };
  const ctx = { lights, T, th, rnd, group, edge, W, dist, center: [cx, cz], minZ, maxZ, kit: new Kit(), pal: (place0.bands || th.ground).map(C), bounds: (m) => bounds(T, m) };
  ctx.creek = (x, z) => -1.5 + 7 * smooth(minZ - 10, maxZ + 40, z);
  ctx.gorge = () => (1 - smooth(14, 44, R.o)) * smooth(edge + 3, edge + 17, R.d);
  const heightAt = ctx.heightAt = (x, z) => { const r = survey(x, z), n = noise(x, z), h = place0.height(ctx, x, z, r.d, r.b, n); return Math.min(r.d < edge + 6 ? Math.min(h, r.cap) : h, r.deck); };
  { const b = bounds(T, th.margin || 230), nx = 170, nz = 150, pos = [], col = [], uv = [], idx = [], pal = th.ground.map(C), c = new THREE.Color();
    // 赛道附近的网格更密
    const warp = (lo, hi, k) => { const m = th.margin || 230, inner = hi - lo - 2 * m + 130, outer = (hi - lo - inner) / 2; return k < 0.14 ? lo + outer * (k / 0.14) : k > 0.86 ? hi - outer * ((1 - k) / 0.14) : lo + outer + inner * ((k - 0.14) / 0.72); };
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = warp(b[0], b[1], i / nx), z = warp(b[2], b[3], j / nz), y = heightAt(x, z), d = R.d; pos.push(x, y, z); uv.push(x / 13, z / 13);
      const beach = (id === 'coast' || id === 'sandiego'), m = beach ? (y > 0.1 ? 1 - smooth(20, 42, d + noise(z, x) * 14) : 0) : smooth(-0.6, 0.7, noise(x * 1.7, z * 1.7));
      if (!place0.color?.(ctx, x, y, z, c)) c.copy(pal[0]).lerp(pal[1], m).lerp(pal[2], smooth(0.2, 0.9, noise(z * 2.3, x * 2.1)) * m * 0.8);
      col.push(c.r, c.g, c.b); if (i < nx && j < nz) { const a = j * (nx + 1) + i; idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    const paved = ['brooklyn', 'manhattan', 'city'].includes(id), detail = canvasTex(512, 512, (q, w, h) => { q.fillStyle = '#e9e9e9'; q.fillRect(0, 0, w, h); for (let i = 0; i < 9000; i++) { q.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,.16)' : 'rgba(0,0,0,.09)'; const r = 1 + rnd() * 5; q.fillRect(rnd() * w, rnd() * h, r, r * (paved ? 1 : 1.8)); } if (paved) { q.strokeStyle = 'rgba(0,0,0,.2)'; q.lineWidth = 3; for (let i = 0; i <= 512; i += 85.34) { q.strokeRect(i, -5, 0.1, 530); q.strokeRect(-5, i, 530, 0.1); } } });
    const tm = matte({ vertexColors: true, map: detail }); tm.userData.grain = 0.55; tm.userData.broad = true;
    if (th.strata) tm.onBeforeCompile = (s) => { // 陡坡按海拔画出沉积岩的层理
      s.vertexShader = 'varying vec3 wp;varying float up;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nwp=position;up=normal.y;');
      s.fragmentShader = 'varying vec3 wp;varying float up;float h1(float n){return fract(sin(n*12.9898)*43758.5);}float ln(float y){float i=floor(y),f=fract(y);return mix(h1(i),h1(i+1.),smoothstep(.75,1.,f));}\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n{float w=wp.y+sin(wp.x*.05+wp.z*.04)*.9;float b=ln(w*.45)*.55+ln(w*1.7+9.)*.3+sin(wp.x*.7+sin(wp.z*.6)*2.)*.06;diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.6,.52,.5),vec3(1.3,1.22,1.12),b),1.-smoothstep(.72,.93,up));}'); };
    add(g, tm).userData.ground = true; }
  if (th.water) { const wm = waterMaterial(th.water[0], th.night), m = add(new THREE.PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2), wm); m.receiveShadow = false; m.userData.water = wm.userData.water = true; m.position.y = th.water[1]; tickers.push((t) => { wm.normalMap.offset.set(t * 0.012, t * 0.02); m.position.y = th.water[1] + Math.sin(t * 0.8) * 0.08; }); }

  // ---- 路面 ----
  // 平交路口：s 处这条路旁边的点，离“另一条路”中心线多远
  const arms = T.level.flatMap((c) => [[c.a, c.b, true], [c.b, c.a, false]]).map(([s, q, top]) => ({ s, top, list: Array.from({ length: 61 }, (_, i) => { const p = T.at(q - 60 + i * 2); return [p.x, p.z, p.y]; }) }));
  const cross = { d: 1e9 }, other = (s, x, z) => { cross.d = 1e9; for (const a of arms) if (Math.abs(gap(s, a.s, L)) < 55) for (let i = 0; i < 60; i++) { const p = a.list[i], q = a.list[i + 1], ex = q[0] - p[0], ez = q[1] - p[1], t = Math.max(0, Math.min(1, ((x - p[0]) * ex + (z - p[1]) * ez) / (ex * ex + ez * ez))), d = Math.hypot(x - p[0] - ex * t, z - p[1] - ez * t); if (d < cross.d) { cross.d = d; cross.top = a.top; cross.y = p[2] + (q[2] - p[2]) * t; } } return cross.d; };
  const isOver = (s) => T.over[Math.floor(((s % L) + L) % L / T.step) % T.N] === 1, cut = (r) => (s, x, z) => other(s, x, z) < r;
  const grain = (g, w, h) => { for (let i = 0; i < 5200; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,.045)' : 'rgba(0,0,0,.07)'; g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 2, 2 + rnd() * 4); } };
  const pave = (g, w, h) => { g.fillStyle = th.road; g.fillRect(0, 0, w, h); if (th.style === 'cobble') for (let y = 0, r = 0; y < h; y += 16, r++) for (let x = r % 2 ? -11 : 0; x < w; x += 22) { g.fillStyle = `rgba(${rnd() < 0.5 ? '255,245,225' : '20,15,10'},${0.04 + rnd() * 0.09})`; g.fillRect(x + 1, y + 1, 20, 14); g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(x, y + 14.5, 22, 1.5); g.fillRect(x + 20.5, y, 1.5, 16); } grain(g, w, h); };
  const asphalt = canvasTex(512, 512, (g, w, h) => {
    pave(g, w, h); for (const x of [0.3, 0.7]) { const q = g.createLinearGradient((x - 0.11) * w, 0, (x + 0.11) * w, 0); q.addColorStop(0, 'rgba(0,0,0,0)'); q.addColorStop(0.5, 'rgba(0,0,0,.14)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, w, h); }
    g.fillStyle = th.line; g.globalAlpha = 0.92; g.fillRect(w * 0.035, 0, w * 0.018, h); g.fillRect(w * 0.947, 0, w * 0.018, h);
    if (th.center === 'double') { g.fillStyle = '#ffc83a'; g.fillRect(w * 0.486, 0, w * 0.01, h); g.fillRect(w * 0.504, 0, w * 0.01, h); } else { g.globalAlpha = 0.75; g.fillRect(w * 0.492, 0, w * 0.016, h * 0.45); } g.globalAlpha = 1;
  }, { aniso: 16 });
  const glow = th.neon ? { emissive: '#ffffff', emissiveMap: asphalt, emissiveIntensity: 0.28 } : {}, roadM = matte({ map: asphalt, normalMap: roadGrain(), normalScale: new THREE.Vector2(0.35, 0.35), roughness: th.gloss || (th.night ? 0.36 : 0.86), ...glow }); roadM.userData.road = true;
  // 交汇处让其中一条路略低，避免两层路面闪烁
  add(ribbon(T, 0, L, [[-W, 0], [-W / 2, 0.03], [0, 0.05], [W / 2, 0.03], [W, 0]], Math.round(L / 16), { step: 1, drop: arms.length ? (s, x, y, z) => (other(s, x, z) < W + 1.2 && !cross.top ? Math.min(y, cross.y - 0.06) : y) : null }), roadM);
  for (const c of T.level) { // 路口标线
    const a = T.at(c.a), b = T.at(c.b), k = W / Math.abs(a.tx * b.tz - a.tz * b.tx), v = (p, q) => [c.x + a.tx * p * k + b.tx * q * k, c.y + 0.08, c.z + a.tz * p * k + b.tz * q * k], g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...v(-1, -1), ...v(1, -1), ...v(1, 1), ...v(-1, 1)], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals(); if (g.attributes.normal.getY(0) < 0) { g.setIndex([0, 2, 1, 0, 3, 2]); g.computeVertexNormals(); }
    const map = canvasTex(1024, 1024, (q, w) => { q.save(); q.scale(2, 2); pave(q, 512, 512); q.restore(); if (th.cross === 'zebra') { q.fillStyle = 'rgba(250,248,238,.9)'; for (let i = 0; i < 9; i++) { const p = 105 + i * 94; for (const e of [18, w - 118]) { q.fillRect(p, e, 50, 100); q.fillRect(e, p, 100, 50); } } } else { q.strokeStyle = 'rgba(255,200,58,.9)'; q.lineWidth = 13; q.beginPath(); for (let i = -1024; i < 2048; i += 146) { q.moveTo(i, 0); q.lineTo(i + w, w); q.moveTo(i, w); q.lineTo(i + w, 0); } q.stroke(); q.lineWidth = 26; q.strokeRect(13, 13, w - 26, w - 26); } }, { repeat: false, aniso: 16 });
    add(g, matte({ map, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, ...(th.neon ? { emissive: '#fff', emissiveMap: map, emissiveIntensity: 0.28 } : {}) })); }
  const sm = matte({ color: th.shoulder, side: THREE.DoubleSide }), sk = { step: 1, skip: cut(W - 0.2) }, skirt = { step: 1, skip: (s, x, z) => isOver(s) || other(s, x, z) < edge - 0.3 };
  for (const e of [-1, 1]) { const flip = (p) => (e < 0 ? p.map(([d, h]) => [-d, h]).reverse() : p); add(ribbon(T, 0, L, flip([[W, -0.04], [edge, -0.12]]), 1, sk), sm); add(ribbon(T, 0, L, flip([[edge, -0.12], [edge + 4.5, -4]]), 1, skirt), sm); }
  const stripe = (a, b) => canvasTex(4, 64, (g, w, h) => { g.fillStyle = a; g.fillRect(0, 0, w, h); g.fillStyle = b; g.fillRect(0, h / 2, w, h / 2); });
  const cm = matte({ map: stripe(...th.curb), side: THREE.DoubleSide, ...(th.neon ? { emissive: th.curb[0], emissiveIntensity: 0.35 } : {}) });
  for (const s of [-1, 1]) add(ribbon(T, 0, L, s < 0 ? [[-W - 0.9, -0.02], [-W - 0.4, 0.14], [-W + 0.15, 0.03]] : [[W - 0.15, 0.03], [W + 0.4, 0.14], [W + 0.9, -0.02]], Math.round(L / 4), { step: 1, skip: cut(W + 0.3) }), cm);
  const wallTex = canvasTex(64, 256, (g, w, h) => { g.fillStyle = th.wall[0]; g.fillRect(0, 0, w, h); g.fillStyle = th.wall[1]; g.fillRect(0, 0, w, h / 2); g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, 0, w * 0.16, h); g.fillRect(w * 0.84, 0, w * 0.16, h); });
  const wm = matte({ map: wallTex, side: THREE.DoubleSide, ...(th.neon ? { emissive: '#1cc3d6', emissiveMap: wallTex, emissiveIntensity: 0.6 } : {}) });
  for (const s of [-1, 1]) cast(add(ribbon(T, 0, L, [[s * edge, -0.3], [s * edge, 0.95], [s * (edge + 0.35), 0.95], [s * (edge + 0.35), -0.3]], Math.round(L / 12), { step: 1, skip: cut(edge - 0.05) }), wm));

  // ---- 桥 ----
  { const kit = ctx.kit, col = { rock: '#b85f3a', stone: '#b59f80', slab: '#a9adb3', spandrel: '#dcd6c6', blue: '#2f7fc4' }[th.bridge], bm = matte({ color: col, side: THREE.DoubleSide }), e = edge + 0.45, low = (x, z) => { let d = 1e9, y = 0; for (let i = 0; i < T.N; i++) if (!T.over[i]) { const q = Math.hypot(x - T.x[i], z - T.z[i]); if (q < d) { d = q; y = T.y[i]; } } return [d, y]; };
    const solid = th.bridge === 'rock' || th.bridge === 'stone', main = (u) => th.bridge === 'stone' && u > 0.668 && u < 0.872;
    for (let i = 0; i < T.N; i++) if (T.over[i] && !T.over[(i + T.N - 1) % T.N]) { // 每段桥
      let n = 0; while (T.over[(i + n) % T.N]) n++; const s0 = (i - 1) * T.step, len = (n + 1) * T.step;
      const under = (s, x, z, y) => { if (!solid || main((((s % L) + L) % L) / L)) return y - 1.3; const [d, ly] = low(x, z), r = edge + 3; if (d < r) return Math.min(y - 1.2, ly + (y - 1.2 - ly) * Math.sqrt(Math.max(0, 1 - (d / r) ** 2))); return Math.min(y - 1.3, heightAt(x, z) - 1.5); };
      cast(add(ribbon(T, s0, len, (s, o) => { const a = under(s, o.x - o.nx * e, o.z - o.nz * e, o.y) - o.y, b = under(s, o.x + o.nx * e, o.z + o.nz * e, o.y) - o.y; return [[-e, -0.05], [-e, a], [-e, a], [e, b], [e, b], [e, -0.05]]; }, 1, { step: 1 }), bm));
      if (!solid) { const c = T.crossings.find((q) => !q.level && [q.a, q.b].some((s) => isOver(s) && Math.abs(gap(s, s0 + len / 2, L)) < len / 2 + 5)), sc = c ? (isOver(c.a) ? c.a : c.b) : s0 + len / 2, lowY = c ? T.at(isOver(c.a) ? c.b : c.a).y : 0, span = 27, arch = th.bridge === 'spandrel';
        const rib = (s, y) => y - 1.6 - (y - lowY) * 0.95 * (gap(s, sc, L) / span) ** 2;
        for (let s = s0 + 5; s < s0 + len - 3; s += arch ? 4.5 : 15) { const o = T.at(s), near = arch && Math.abs(gap(s, sc, L)) < span; kit.place();
          for (const x of arch ? [-e * 0.72, e * 0.72] : [-e * 0.5, e * 0.5]) { const px = o.x + o.nx * x, pz = o.z + o.nz * x, g = heightAt(px, pz) - 6; if (near) { if (rib(s, o.y) < o.y - 2) kit.beam([px, rib(s, o.y), pz], [px, o.y - 1.2, pz], 0.7, col); } else if (low(px, pz)[0] > edge + 1.6 && (!arch || Math.round((s - s0 - 5) / 4.5) % 2 === 0)) kit.cyl(arch ? 0.8 : 1.1, arch ? 1.1 : 1.5, o.y - 1.2 - g, 12, px, (o.y - 1.2 + g) / 2, pz, col); } }
        if (arch) for (const x of [-e * 0.72, e * 0.72]) { let p = null; for (let k = -12; k <= 12; k++) { const s = sc + (k / 12) * span, o = T.at(s), q = [o.x + o.nx * x, rib(s, o.y), o.z + o.nz * x]; if (p) kit.beam(p, q, 1.7, col, 1.7); p = q; } } }
    } }

  // 地面区域：水、沙、冰
  const decal = (o) => new THREE.MeshPhongMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...o });
  const LOOK = { water: decal({ color: '#5cc4ea', opacity: 0.62, shininess: 160, specular: '#fff' }), ice: decal({ color: '#8fdcff', opacity: 0.8, shininess: 200, specular: '#fff' }), sand: decal({ color: '#e0a563', opacity: 0.95, shininess: 0 }) };
  for (const p of T.patches) { // 边缘不规则一点，看着自然
    const pos = [], idx = [], n = 22, o = T.at(p.s + p.len / 2), c0 = [o.x, o.y + 0.09, o.z];
    { const q = T.at(p.s + p.len / 2); c0[0] += q.nx * p.d; c0[2] += q.nz * p.d; } pos.push(...c0);
    for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * 6.283, w = 1 + noise(i * 40, p.s * 9) * 0.07, ca = Math.cos(a), sa = Math.sin(a), e = 0.42, q = T.at(p.s + p.len / 2 + Math.sign(ca) * Math.abs(ca) ** e * p.len / 2 * w), d = Math.max(-W, Math.min(W, p.d + Math.sign(sa) * Math.abs(sa) ** e * p.hw * w)); pos.push(q.x + q.nx * d, q.y + 0.08, q.z + q.nz * d); idx.push(0, 1 + i, 1 + ((i + 1) % (n * 2))); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); if (g.attributes.normal.getY(0) < 0) { g.setIndex(idx.reverse()); g.computeVertexNormals(); } add(g, LOOK[p.kind], 1);
  }
  // 加速带
  const chev = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#ff7d1f'; g.fillRect(0, 0, w, h); g.strokeStyle = '#ffe45c'; g.lineWidth = 26; g.beginPath(); g.moveTo(-10, h * 0.2); g.lineTo(w / 2, h * 0.75); g.lineTo(w + 10, h * 0.2); g.stroke(); });
  const pm = new THREE.MeshBasicMaterial({ map: chev, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }); tickers.push((t) => { chev.offset.y = -(t * 1.6) % 1; });
  for (const p of T.pads) add(ribbon(T, p.s - p.len / 2, p.len, [[p.d - p.hw, 0], [p.d + p.hw, 0]], 3, { lift: 0.09 }), pm);
  // 起跳坡
  const rampTex = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#f7f4ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#e63329'; g.beginPath(); g.moveTo(0, 0); g.lineTo(w / 2, h * 0.5); g.lineTo(w, 0); g.lineTo(w, h * 0.45); g.lineTo(w / 2, h * 0.95); g.lineTo(0, h * 0.45); g.fill(); });
  for (const r of T.ramps) {
    const pos = [], uv = [], idx = [], n = 5;
    for (let i = 0; i <= n; i++) { const o = T.at(r.s + (i / n) * r.len), h = (i / n) * r.h; for (const [d, y] of [[r.d - r.hw, -0.2], [r.d - r.hw, h], [r.d + r.hw, h], [r.d + r.hw, -0.2]]) { pos.push(o.x + o.nx * d, o.y + y + 0.06, o.z + o.nz * d); uv.push(d < r.d ? 0 : 3, (i / n) * 2); } if (i < n) for (let j = 0; j < 3; j++) { const a = i * 4 + j, b = a + 4; idx.push(a, a + 1, b, a + 1, b + 1, b); } }
    const e = n * 4; idx.push(e, e + 1, e + 2, e, e + 2, e + 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); add(g, matte({ map: rampTex, side: THREE.DoubleSide, emissive: '#fff', emissiveMap: rampTex, emissiveIntensity: th.night ? 0.45 : 0.12 }));
  }

  // 起点龙门
  const place = (obj, s, d, y = 0) => { const o = T.at(s); obj.position.set(o.x + o.nx * d, o.y + y, o.z + o.nz * d); obj.rotation.y = Math.atan2(o.tx, o.tz); group.add(obj); return obj; };
  const checker = canvasTex(256, 64, (g, w, h) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#15171c' : '#f7f4ea'; g.fillRect(i * 16, j * 16, 16, 16); } });
  add(ribbon(T, -1.5, 3, [[-W, 0], [0, 0.05], [W, 0]], 1, { lift: 0.05 }), matte({ map: checker, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  const gate = place(new THREE.Group(), 1, 0), H = 7.4, wide = edge * 2 + 3;
  gate.add(new THREE.Mesh(merge([box(0.8, H + 1.6, 0.8, -wide / 2, (H + 1.6) / 2, 0, '#e63329'), box(0.8, H + 1.6, 0.8, wide / 2, (H + 1.6) / 2, 0, '#e63329'), box(1.6, 1, 1.6, -wide / 2, 0.4, 0, '#15171c'), box(1.6, 1, 1.6, wide / 2, 0.4, 0, '#15171c')]), vcol));
  const banner = canvasTex(1024, 96, (g, w, h) => { g.fillStyle = '#15171c'; g.fillRect(0, 0, w, h); for (let i = 0; i < 64; i++) for (const y of [0, 1]) { g.fillStyle = (i + y) % 2 ? '#15171c' : '#f7f4ea'; g.fillRect(i * 16, y * 8, 16, 8); g.fillRect(i * 16, h - 16 + y * 8, 16, 8); } g.fillStyle = '#ffc61a'; g.font = 'italic 900 58px "PingFang SC","Microsoft YaHei",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(T.name + '  起点 / 终点', w / 2, h / 2 + 2); }, { repeat: false });
  const bm = new THREE.MeshBasicMaterial({ map: banner }), dark = matte({ color: '#15171c' });
  const bar = new THREE.Mesh(new THREE.BoxGeometry(wide, 2.4, 0.5), [dark, dark, dark, dark, bm, bm]); bar.position.y = H + 0.6; gate.add(bar);

  // 急弯指示牌
  { const spots = []; for (let i = 0; i < T.N; i += 5) if (Math.abs(T.k[i]) > 0.026) { const p = T.at(i * T.step), d = -Math.sign(T.k[i]) * (edge + 0.9); if (dist(p.x + p.nx * d, p.z + p.nz * d)[0] > edge + 0.4) spots.push(i); }
    const sign = canvasTex(64, 64, (g) => { g.fillStyle = '#ffc61a'; g.fillRect(0, 0, 64, 64); g.strokeStyle = '#15171c'; g.lineWidth = 13; g.beginPath(); g.moveTo(20, 8); g.lineTo(46, 32); g.lineTo(20, 56); g.stroke(); });
    for (const dir of [1, -1]) { const list = spots.filter((i) => Math.sign(T.k[i]) === dir); if (!list.length) continue;
      const g = new THREE.PlaneGeometry(2.6, 1.7); if (dir > 0) { const u = g.attributes.uv; } else { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, 1 - u.getX(i)); }
      const m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ map: sign, side: THREE.DoubleSide }), list.length), o = new THREE.Object3D();
      list.forEach((i, k) => { const p = T.at(i * T.step), d = -dir * (edge + 0.9); o.position.set(p.x + p.nx * d, p.y + 1.9, p.z + p.nz * d); o.rotation.y = Math.atan2(-p.tx - p.nx * -dir * 0.6, -p.tz - p.nz * -dir * 0.6); o.updateMatrix(); m.setMatrixAt(k, o.matrix); }); group.add(m); } }


  // ---- 布景摆放：claim 登记占地，互不重叠，也不压到任何一段赛道 ----
  const taken = [], corners = (r, m = 0) => { const c = Math.cos(r.ry), s = Math.sin(r.ry); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const x = a * (r.w / 2 + m), z = b * (r.d / 2 + m); return [r.x + x * c + z * s, r.z - x * s + z * c]; }); };
  const inside = (r, x, z, m = 0) => { const dx = x - r.x, dz = z - r.z, c = Math.cos(r.ry), s = Math.sin(r.ry); return Math.abs(dx * c - dz * s) < r.w / 2 + m && Math.abs(dx * s + dz * c) < r.d / 2 + m; };
  const hit = (a, b) => { if (Math.hypot(a.x - b.x, a.z - b.z) > (a.w + a.d + b.w + b.d) / 2) return false; const P = corners(a, -0.25), Q = corners(b, -0.25); for (const r of [a.ry, b.ry]) for (const q of [r, r + Math.PI / 2]) { const ax = Math.cos(q), az = -Math.sin(q), f = (l) => l.map(([x, z]) => x * ax + z * az), p = f(P), u = f(Q); if (Math.max(...p) < Math.min(...u) || Math.max(...u) < Math.min(...p)) return false; } return true; };
  const claim = ctx.claim = (x, z, w, d, ry = 0, margin = 0) => { const r = { x, z, w, d, ry }; for (let i = 0; i < T.N; i++) { const dx = T.x[i] - x, dz = T.z[i] - z, c = Math.cos(ry), s = Math.sin(ry), a = Math.max(0, Math.abs(dx * c - dz * s) - w / 2), b = Math.max(0, Math.abs(dx * s + dz * c) - d / 2); if (Math.hypot(a, b) < edge + margin) return false; } if (taken.some((q) => hit(r, q))) return false; taken.push(r); return true; };
  ctx.unclaim = () => taken.pop();
  ctx.reserve = (x, z, r) => taken.push({ x, z, w: r * 1.8, d: r * 1.8, ry: 0.785 });
  const blocked = (x, z, m) => taken.some((r) => inside(r, x, z, m));
  ctx.free = (x, z) => { let d = dist(x, z)[0] - edge - 1.2; for (const r of taken) d = Math.min(d, Math.hypot(x - r.x, z - r.z) - Math.hypot(r.w, r.d) * 0.42); return d; };
  // 赛道 u0→u1 围住的区域里最空旷的一点
  ctx.lobe = (u0, u1) => { const P = []; for (let k = 0; k <= 90; k++) { const p = T.at((u0 + ((u1 - u0) * k) / 90) * L); P.push([p.x, p.z]); } const xs = P.map((p) => p[0]), zs = P.map((p) => p[1]), b = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]; let best = [P[0][0], P[0][1]], bd = -1e9;
    for (let i = 1; i < 40; i++) for (let j = 1; j < 40; j++) { const x = lerp(b[0], b[1], i / 40), z = lerp(b[2], b[3], j / 40); let inn = false; for (let a = 0, c = P.length - 1; a < P.length; c = a++) if (P[a][1] > z !== P[c][1] > z && x < ((P[c][0] - P[a][0]) * (z - P[a][1])) / (P[c][1] - P[a][1]) + P[a][0]) inn = !inn; if (!inn) continue; const d = ctx.free(x, z); if (d > bd) { bd = d; best = [x, z]; } } return best; };
  const sheets = new Map(); ctx.quads = (name, mk) => { if (!sheets.has(name)) sheets.set(name, { q: new Quads(), m: mk() }); return sheets.get(name).q; };
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), Z = new THREE.Vector3(), CELL = 120, crop = new Map();
  ctx.instances = (kind, list) => { if (!crop.has(kind)) crop.set(kind, []); crop.get(kind).push(...list.filter(([x, , z]) => !blocked(x, z, 0.6))); };
  ctx.scatter = (kind, n, lo, hi, a, z) => { const b = bounds(T, Math.min(hi, 170)), out = []; for (let tries = 0; out.length < n && tries < n * 60; tries++) { const x = lerp(b[0], b[1], rnd()), y = lerp(b[2], b[3], rnd()), d = dist(x, y)[0]; if (d < lo || d > hi || blocked(x, y, kind === 'oak' ? 4 : 1.4)) continue; const s = lerp(a, z, rnd()); if (d < edge + 0.6 + (SPREAD[kind] || 1) * s) continue; const h = heightAt(x, y); if (th.water && h < th.water[1] + 0.9) continue; out.push([x, h - 0.15, y, rnd() * 6.283, s]); } ctx.instances(kind, out); };
  ctx.float = (kind, n, lo, hi, s, ok) => { const b = bounds(T, hi), out = []; for (let tries = 0; out.length < n && tries < n * 60; tries++) { const x = lerp(b[0], b[1], rnd()), z = lerp(b[2], b[3], rnd()), d = dist(x, z)[0]; if (d < lo || d > hi || (ok && !ok(x, z)) || heightAt(x, z) > th.water[1] - 1.5) continue; out.push([x, th.water[1] - 0.2, z, rnd() * 6.283, s * lerp(0.8, 1.2, rnd())]); } ctx.instances(kind, out); };

  if (id !== 'city' && id !== 'manhattan') stands(T, rnd, place, vcol, dist, (x, z, ...a) => (th.stands !== 'inland' || z > minZ + 8) && claim(x, z, ...a));
  place0.build(ctx);
  for (const m of ctx.kit.build(vcol)) group.add(m);
  for (const { q, m } of sheets.values()) for (const o of q.build(m)) group.add(o);
  for (const [kind, list] of crop) { const cells = new Map(); for (const p of list) { const k = Math.floor(p[0] / CELL) * 999 + Math.floor(p[2] / CELL); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(p); } const geo = PROPS[kind](), low = LEAFY.has(kind) ? coarse(PROPS[kind]) : null, pm = PLANTS.has(kind) ? plantM : vcol;
    if (th.night && LAMPS[kind]) for (const [x, , z, ry, s] of list) { const [off, col, r, k] = LAMPS[kind]; lights.push([x + Math.cos(ry) * off * s, z - Math.sin(ry) * off * s, col, r, k]); }
    for (const c of cells.values()) { const mesh = new THREE.InstancedMesh(geo, pm, c.length); c.forEach(([x, y, z, ry, s], i) => mesh.setMatrixAt(i, M.compose(V.set(x, y, z), Q.setFromAxisAngle(UP, ry), Z.set(s, s, s)))); mesh.castShadow = kind !== 'boat' && kind !== 'peak'; mesh.receiveShadow = true; mesh.computeBoundingSphere(); group.add(mesh);
      const far = low && new THREE.InstancedMesh(low, pm, 1); if (far) { far.count = c.length; far.instanceMatrix = mesh.instanceMatrix; far.boundingSphere = mesh.boundingSphere; far.receiveShadow = true; far.visible = false; group.add(far); }
      lods.push({ mesh, far, c: mesh.boundingSphere.center, r: mesh.boundingSphere.radius, max: kind === 'peak' || kind === 'boat' ? 1e9 : th.far * (['flowers', 'bush', 'agave', 'umbrella'].includes(kind) ? 0.45 : 0.8) }); } }

  if (id === 'snow') { // 雪花：在着色器里绕着各自的镜头循环，不占 CPU
    const n = 900, a = new Float32Array(n * 3).map(() => rnd() * 60), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, h: { value: 800 } }, vertexShader: 'uniform float t,h;void main(){vec3 p=position+vec3(sin(t+position.y)*1.2,-t*5.,cos(t*.7+position.x)*1.2);p=mod(p-cameraPosition,60.)-30.+cameraPosition;vec4 v=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;gl_PointSize=h*.09/max(1.,-v.z);}', fragmentShader: 'void main(){float d=length(gl_PointCoord-.5);if(d>.5)discard;gl_FragColor=vec4(1.,1.,1.,.8*smoothstep(.5,.2,d));}' });
    const p = new THREE.Points(g, m); p.frustumCulled = false; group.add(p); tickers.push((t) => { m.uniforms.t.value = t; }); group.userData.snow = m; }

  // 道具箱
  const boxTex = canvasTex(128, 128, (g, w) => { g.fillStyle = 'rgba(255,198,26,.95)'; g.fillRect(0, 0, w, w); g.fillStyle = '#15171c'; g.fillRect(9, 9, 110, 110); g.fillStyle = '#ffc61a'; g.fillRect(16, 16, 96, 96); g.fillStyle = '#15171c'; g.font = '900 84px "Avenir Next",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 64, 70); });
  const boxes = new THREE.InstancedMesh(new THREE.BoxGeometry(1.7, 1.7, 1.7), matte({ map: boxTex, emissive: '#fff', emissiveMap: boxTex, emissiveIntensity: 0.35 }), T.boxes.length); boxes.frustumCulled = false; group.add(boxes);
  const spots = T.boxes.map((b) => { const p = T.at(b.s); return [p.x + p.nx * b.d, p.y + 1.35, p.z + p.nz * b.d]; }), dummy = new THREE.Object3D();

  // 移动障碍
  const blobTex = canvasTex(64, 64, (g) => { const q = g.createRadialGradient(32, 32, 4, 32, 32, 31); q.addColorStop(0, 'rgba(0,0,0,.55)'); q.addColorStop(0.55, 'rgba(0,0,0,.38)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); }, { repeat: false });
  const blobM = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), blobG = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const hz = T.hazards.map((h) => {
    const g = new THREE.Group(), p = T.at(h.s), sh = new THREE.Mesh(blobG, blobM); let body;
    if (h.type === 'roller') {
      const geo = rollerGeo(th.roller, h.r);
      body = new THREE.Mesh(geo, vcol); body.position.y = h.r; sh.scale.set(h.r * 2.6, 1, h.r * 2.6);
    } else if (h.type === 'gate') {
      const w = h.hw * W * 2, t = canvasTex(256, 64, (c) => { c.fillStyle = '#ffc61a'; c.fillRect(0, 0, 256, 64); c.fillStyle = '#15171c'; for (let i = -1; i < 9; i++) { c.beginPath(); c.moveTo(i * 42, 64); c.lineTo(i * 42 + 21, 64); c.lineTo(i * 42 + 53, 0); c.lineTo(i * 42 + 32, 0); c.fill(); } }, { repeat: false });
      const side = matte({ color: '#30343f' }), face = matte({ map: t, emissive: '#fff', emissiveMap: t, emissiveIntensity: th.night ? 0.6 : 0.2 });
      body = new THREE.Group(); const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 2.4, 0.9), [side, side, side, side, face, face]); slab.position.y = 1.45; body.add(slab);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(W * 2 + 1, 0.06, 0.3), side); rail.position.y = 0.06; g.add(rail); sh.scale.set(w * 1.15, 1, 2.6);
    } else {
      const t = canvasTex(128, 128, (c) => { c.fillStyle = '#5b6070'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#e63329'; c.beginPath(); c.arc(64, 64, 50, 0, 7); c.fill(); c.fillStyle = '#f7f4ea'; c.beginPath(); c.arc(64, 64, 34, 0, 7); c.fill(); c.fillStyle = '#15171c'; c.fillRect(56, 38, 16, 34); c.fillRect(56, 80, 16, 14); }, { repeat: false });
      body = new THREE.Group(); const b = new THREE.Mesh(new THREE.BoxGeometry(h.r * 2, 2.6, h.r * 2), matte({ map: t, emissive: '#fff', emissiveMap: t, emissiveIntensity: 0.25 })); b.position.y = 1.3; body.add(b);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 9, 8), matte({ color: '#9aa1b5' })); rod.position.y = 7; body.add(rod);
      const frame = new THREE.Mesh(merge([box(W * 2 + 9, 1, 1.4, 0, 10.6, 0, '#30343f'), box(0.9, 11, 0.9, -W - 4.6, 5.3, 0, '#30343f'), box(0.9, 11, 0.9, W + 4.6, 5.3, 0, '#30343f')]), vcol); frame.position.x = -0; g.add(frame);
      const ring = new THREE.Mesh(new THREE.RingGeometry(h.r * 0.95, h.r * 1.2, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff3b2e', polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); ring.position.set(-h.d, 0.12, 0); g.add(ring); sh.scale.set(h.r * 2.7, 1, h.r * 2.7);
    }
    sh.position.y = 0.11; g.add(body, sh); g.position.set(p.x, p.y, p.z); g.rotation.y = Math.atan2(p.tx, p.tz); group.add(g);
    return { h, g, body, sh, last: 0 };
  });

  if (th.neon) for (let s = 0; s < L; s += 5) { const p = T.at(s); for (const d of [-1, 1]) lights.push([p.x + p.nx * d * edge, p.z + p.nz * d * edge, '#1cc3d6', 6, 0.35], [p.x + p.nx * d * W, p.z + p.nz * d * W, th.curb[0], 5, 0.22]); }
  const hemi = new THREE.HemisphereLight(th.hemi[0], th.hemi[1], th.hemi[2] * 0.62) /* 其余环境光来自实景反射 */, sun = new THREE.DirectionalLight(th.sun, th.sunI), reach = Math.max(Math.max(...T.x) - Math.min(...T.x), maxZ - minZ) / 2 + 45;
  // 静态阴影：只在载入时算一次，比赛中不再花显卡时间
  sun.target.position.set(cx, 0, cz); sun.position.set(cx, 0, cz).addScaledVector(sunDir, 320); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 20, far: 640 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.12; group.add(hemi, sun, sun.target);
  const o = {};
  return {
    // 每个分屏画之前调用：远处的植被换成低精度，隐没在雾里的不画
    focus(cam) { if (!cam) { for (const l of lods) { l.mesh.visible = true; if (l.far) l.far.visible = false; } return; } const p = cam.position; for (const l of lods) { const d = Math.hypot(p.x - l.c.x, p.z - l.c.z) - l.r, on = d < l.max, near = !l.far || d < 45; l.mesh.visible = on && near; if (l.far) l.far.visible = on && !near; } },
    group, theme: th, sunDir, lights, heightAt, blobM, blobG,
    cast(on) { for (const q of hz) q.body.traverse((m) => { m.castShadow = on; }); }, // 移动障碍的实时影子
    update(t, raceT, race) { // t：现实时间；raceT：比赛时间（插值后）
      for (const f of tickers) f(t);
      for (let i = 0; i < spots.length; i++) { const off = race ? race.boxes[i].off : 0, k = off > 0 ? Math.max(0, 1 - off * 4) : 1; dummy.position.set(spots[i][0], spots[i][1] + Math.sin(t * 2.4 + i) * 0.16, spots[i][2]); dummy.rotation.set(0.35, t * 1.6 + i, 0); dummy.scale.setScalar(k || 0.0001); dummy.updateMatrix(); boxes.setMatrixAt(i, dummy.matrix); }
      boxes.instanceMatrix.needsUpdate = true;
      for (const q of hz) { hazardAt(q.h, raceT, o); const x = -o.d; if (q.h.type === 'roller') { q.body.rotation.z += -(x - q.last) / q.h.r; q.last = x; } q.body.position.x = x; q.sh.position.x = x; if (q.h.type === 'stomper') q.body.position.y = o.y; }
    },
    dispose() { sun.shadow.map?.dispose(); sun.dispose(); group.traverse((m) => { m.geometry?.dispose(); for (const x of [m.material].flat()) if (x) { x.map?.dispose(); x.normalMap?.dispose(); x.emissiveMap?.dispose(); x.roughnessMap?.dispose(); x.dispose(); } if (m.isInstancedMesh) m.dispose(); }); },
  };
}

// 滚动障碍：每个地方滚的东西不一样
function rollerGeo(kind, r) {
  if (kind === 'ball') return beachBall(r);
  const paint = (g, f) => { g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, a = new Float32Array(p.count * 3), c = new THREE.Color(); for (let i = 0; i < p.count; i++) { f(p.getX(i) / r, p.getY(i) / r, p.getZ(i) / r, c); a.set([c.r, c.g, c.b], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  if (kind === 'bagel') return merge([paint(new THREE.TorusGeometry(r * 0.64, r * 0.36, 14, 30).scale(1, 1, 1.9), (x, y, z, c) => c.set(Math.abs(z) > 0.42 ? '#d79a52' : '#b8732f')), ...Array.from({ length: 26 }, (_, i) => { const a = i * 2.4, q = r * (0.5 + (i % 4) * 0.1); return tint(new THREE.SphereGeometry(0.07, 5, 4).scale(1.6, 1, 1).translate(Math.cos(a) * q, Math.sin(a) * q, (i % 2 ? 1 : -1) * r * 0.67), '#fff3d0'); })]);
  if (kind === 'cheese') return merge([paint(new THREE.CylinderGeometry(r, r, r * 1.3, 28).rotateX(Math.PI / 2), (x, y, z, c) => c.set('#f3c64e')), ...Array.from({ length: 14 }, (_, i) => { const a = i * 2.4, q = i % 2 ? r * 0.98 : r * 0.55; return tint(new THREE.SphereGeometry(r * 0.13, 8, 6).translate(Math.cos(a) * q, Math.sin(a) * q, i % 2 ? 0.2 : (i % 4 ? 1 : -1) * r * 0.62), '#c98f22'); })]);
  if (kind === 'apple') { const g = new THREE.SphereGeometry(r, 24, 18), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) / r; p.setY(i, r * (y - (y > 0.7 ? (y - 0.7) * 0.9 : 0))); } g.computeVertexNormals(); return merge([paint(g, (x, y, z, c) => c.set('#d8232a').lerp(C('#ffb03a'), Math.max(0, x * 0.5))), tint(new THREE.CylinderGeometry(0.06, 0.09, r * 0.5, 6).translate(0, r * 0.9, 0), '#5a3a20'), tint(new THREE.SphereGeometry(r * 0.28, 8, 6).scale(1.5, 0.3, 0.8).translate(r * 0.35, r * 0.98, 0), '#4fae3f')]); }
  if (kind === 'beads') return merge(['#6a2fa0', '#f2c230', '#2f9a5a'].flatMap((h, k) => Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * 6.283, v = new THREE.Vector3(Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82, 0).applyAxisAngle(UPV, (k * Math.PI) / 3); return tint(new THREE.SphereGeometry(r * 0.2, 9, 7).translate(v.x, v.y, v.z), h); })));
  const rock = kind !== 'snow', g = paint(new THREE.IcosahedronGeometry(r, 2), (x, y, z, c) => c.set(kind === 'redrock' ? '#a85a38' : kind === 'snow' ? '#f7fbff' : '#8d8878').multiplyScalar(rock ? 0.85 + 0.4 * Math.abs(noise(y * 150, x * 120)) : 1)), a = g.attributes.position;
  for (let i = 0; i < a.count; i++) { const f = 1 + noise(a.getX(i) * 60, a.getY(i) * 60 + a.getZ(i) * 50) * 0.13; a.setXYZ(i, a.getX(i) * f, a.getY(i) * f, a.getZ(i) * f); } g.computeVertexNormals(); return g;
}
const UPV = new THREE.Vector3(0, 1, 0);
function beachBall(r) { const g = new THREE.SphereGeometry(r, 18, 12).toNonIndexed(), p = g.attributes.position, a = new Float32Array(p.count * 3), pal = ['#ff4b3a', '#ffffff', '#2f8fe0', '#ffffff', '#ffc61a', '#ffffff'].map(C); for (let i = 0; i < p.count; i += 3) { const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3, c = pal[Math.floor(((Math.atan2(z, x) / 6.2832 + 1) % 1) * 6)]; for (let j = 0; j < 3; j++) a.set([c.r, c.g, c.b], (i + j) * 3); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }

function stands(T, rnd, place, mat, dist, claim) { // 起点两旁的看台
  const pal = ['#e63329', '#2368e8', '#ffc61a', '#22a852', '#f7f4ea', '#ff7d1f'];
  for (const side of [-1, 1]) for (const s of [-26, 16]) {
    const o = T.at(s), d = side * (T.half + SHOULDER + 7); if (dist(o.x + o.nx * d, o.z + o.nz * d)[0] < T.half + SHOULDER + 5 || T.inCrossing(s, 34) || !claim(o.x + o.nx * (d + side * 3), o.z + o.nz * (d + side * 3), 10, 24, Math.atan2(o.tx, o.tz), 2)) continue;
    const parts = []; for (let r = 0; r < 4; r++) { parts.push(box(2, 0.9 + r * 0.9, 22, r * 2, (0.9 + r * 0.9) / 2 - 0.4, 0, r % 2 ? '#d9d5c8' : '#c6c1b2')); for (let i = 0; i < 16; i++) if (rnd() < 0.82) { const y = 0.5 + r * 0.9, z = -10 + i * 1.32 + rnd() * 0.3; const c = pal[(rnd() * 6) | 0], skin = ['#f0c4a0', '#d89a70', '#a86d48', '#7a4c32'][(rnd() * 4) | 0], x = r * 2 + rnd() * 0.2, up = rnd() < 0.35;
      parts.push(cyl(0.3, 0.42, 0.85, 6, x, y + 0.42, z, c), ball(0.25, 0, x, y + 1.08, z, skin), box(0.4, 0.16, 0.4, x + 0.03, y + 1.26, z, ['#2b2018', '#4a3020', '#c9a15a', c][(rnd() * 4) | 0])); if (up) for (const a of [-1, 1]) parts.push(tint(new THREE.CylinderGeometry(0.07, 0.09, 0.75, 4).translate(0, 0.38, 0).rotateX(a * 0.35).translate(x - 0.1, y + 0.7, z + a * 0.34), rnd() < 0.5 ? c : skin)); } }
    parts.push(box(9, 0.3, 23, 3, 7, 0, side < 0 ? '#2368e8' : '#e63329'), box(0.3, 7, 0.3, 7, 3.5, 11, '#555'), box(0.3, 7, 0.3, 7, 3.5, -11, '#555'));
    const m = new THREE.Mesh(merge(parts), mat); m.castShadow = m.receiveShadow = true ; const h = new THREE.Group(); if (side > 0) m.rotation.y = Math.PI; h.add(m); place(h, s, d, 0);
  }
}
