// 码头上的大件：放样出来的集装箱船、岸桥、钢板仓库、储罐
import * as THREE from 'three';
import { Bag, clamp, hash, smooth } from './geo.js';
import { std } from './shade.js';

const flat = (b, pts, uv) => b.face(...pts, uv);
// 方管：两点之间的方梁，每个面单独法线，比圆管更像焊接钢结构
export function beam(b, A, B, w, h = w, up = [0, 1, 0]) {
  const d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], l = Math.hypot(...d) || 1, t = d.map((v) => v / l); if (Math.abs(t[0] * up[0] + t[1] * up[1] + t[2] * up[2]) > 0.95) up = [1, 0, 0];
  let r = [t[1] * up[2] - t[2] * up[1], t[2] * up[0] - t[0] * up[2], t[0] * up[1] - t[1] * up[0]]; const m = Math.hypot(...r); r = r.map((v) => v / m); const u = [r[1] * t[2] - r[2] * t[1], r[2] * t[0] - r[0] * t[2], r[0] * t[1] - r[1] * t[0]];
  const P = (Q, i, j) => [0, 1, 2].map((k) => Q[k] + (r[k] * i * w) / 2 + (u[k] * j * h) / 2), C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let k = 0; k < 4; k++) { const [a, c] = [C[k], C[(k + 1) % 4]]; flat(b, [P(A, ...c), P(A, ...a), P(B, ...a), P(B, ...c)], [[0, 0], [w, 0], [w, l], [0, l]]); }
  for (const [Q, f] of [[A, 0], [B, 1]]) { const q = C.map((c) => P(Q, ...c)); flat(b, f ? [q[3], q[2], q[1], q[0]] : q); }
}

// ---- 船 ----
const L = 190, HB = 15, SEA = -3, DECK = 9.4;
// 船体在 (x, y) 处的半宽：中段平行，船首水线处收得早、甲板处收得晚（外飘），船尾水线以下收窄
function half(x, y) {
  const v = clamp((y - SEA) / (DECK - SEA), -0.1, 1.2), b0 = 38 + v * 22, tip = 90 + v * 7, t = clamp((x - b0) / (tip - b0), 0, 1), bow = 1 - t ** (1.75 + v * 0.9), a = clamp((-x - 62) / 33, 0, 1), stern = 1 - a ** 2 * (0.42 - 0.36 * clamp(v * 1.6, 0, 1));
  return HB * Math.max(0, bow) * stern;
}
const HULLS = [[0.028, 0.055, 0.10], [0.035, 0.085, 0.06], [0.16, 0.028, 0.024], [0.045, 0.047, 0.052], [0.03, 0.10, 0.13]], NAMES = ['NORDVIND', 'PACIFIC STAR', '海鸥 SEAGULL', 'BLUE HORIZON', '远星 FARSTAR'];
const hullMat = () => std({ color: '#ffffff', roughness: 0.5, metalness: 0.1 }, { key: 'hull', vis: true, vhead: 'attribute vec3 tint;varying vec3 vT;varying vec2 vQ;', vend: 'vT=tint;vQ=uv;', head: 'varying vec3 vT;varying vec2 vQ;float hr=0.;vec2 hv=vec2(0.);',
  color: `float hx=vQ.x,hy=vQ.y;vec2 pq=vec2(hx/6.4+step(.5,fract(hy/4.8))*.5,hy/2.4),pf=fract(pq),pw=fwidth(pq);float fine=1.-smoothstep(.15,.6,max(pw.x,pw.y));float seam=(1.-min(smoothstep(0.,pw.x+.005,min(pf.x,1.-pf.x)),smoothstep(0.,pw.y+.012,min(pf.y,1.-pf.y))))*fine;hv=(pf-.5)*fine;
float n1=texture2D(uNoise,vec2(hx*.05,hy*.006)).r,n2=texture2D(uNoise,vec2(hx,hy)*.09).g,run=texture2D(uNoise,vec2(hx*.31,hy*.012+.4)).b;
vec3 hc=mix(vT,vec3(.27,.05,.035),smoothstep(-1.25,-1.32,hy));hc=mix(hc,vec3(.62),smoothstep(.02,-.02,abs(hy+1.15)-.10));hc=mix(hc,vec3(.55,.54,.51),smoothstep(8.32,8.38,hy));
hc*=.80+.40*fract(sin(dot(floor(pq),vec2(12.9,78.2)))*43758.5)*.45+.2*n2;hr=smoothstep(.60,.90,run*.75+n1*.35)*(.5+.4*n2)*smoothstep(9.,4.,hy+n2*3.);hr=max(hr,smoothstep(-1.6,-2.7,hy)*.5*n2);hr=max(hr,seam*.3*n1);hc=mix(hc,vec3(.22,.085,.03),hr*.75);hc*=1.-seam*.4;
{float dx=abs(hx-62.);float k=step(dx,.42)*step(fract(hy*1.6),.45)*step(hy,3.)*step(-2.6,hy);hc=mix(hc,vec3(.6),k*fine);}diffuseColor.rgb=hc;`,
  rough: 'roughnessFactor=mix(.38,.85,hr);', normal: 'normal=normalize(normal+mat3(viewMatrix)*vec3(0.,-hv.y*.08,0.)+vec3(hv.x*.09,0.,0.));' });
// 上层建筑：白漆钢板，一层层舷窗，驾驶台是一整条玻璃
const houseMat = () => std({ color: '#ffffff', roughness: 0.55 }, { key: 'house', vis: true, vhead: 'attribute vec3 tint;varying vec3 vT;varying vec2 vQ;', vend: 'vT=tint;vQ=uv;', head: 'varying vec3 vT;varying vec2 vQ;float gl=0.,on=0.;',
  color: `vec3 hc=vec3(.60,.59,.56);vec2 fq=fwidth(vQ);if(vT.x<.5){vec2 c=vec2(vQ.x/2.3,vQ.y/2.9),f=fract(c);float far=smoothstep(.3,.9,max(fq.x/2.3,fq.y/2.9));float w=step(abs(f.x-.5),.17)*step(abs(f.y-.58),.15);w=mix(w,.10,far);gl=w*step(0.,vQ.y);float h=fract(sin(dot(floor(c),vec2(17.1,43.7)))*4375.5);on=gl*mix(step(.62,h),.38,far);hc*=1.-.22*(1.-smoothstep(0.,.06+fq.y,abs(f.y-.02)))*(1.-far);}
else if(vT.x<1.5){float f=fract(vQ.x/1.5);gl=step(.05,f)*step(abs(vQ.y-1.9),.62);on=gl*.10;}else hc=vT.y>.5?vec3(.62,.16,.02):vec3(vT.z,vT.z*.9,vT.z*.85);
float st=texture2D(uNoise,vec2(vQ.x*.30+vW.x*.01,vQ.y*.02)).b;hc*=.80+.3*texture2D(uNoise,vW.xz*.06+vW.y*.09).r;hc=mix(hc,vec3(.30,.16,.08),smoothstep(.66,.9,st)*.35);diffuseColor.rgb=mix(hc,vec3(.015,.02,.028),gl);`,
  rough: 'roughnessFactor=mix(.6,.08,gl);', emit: 'totalEmissiveRadiance+=vec3(1.,.74,.42)*on*1.6;' });
function names() { const c = document.createElement('canvas'); c.width = 1024; c.height = 640; const g = c.getContext('2d'); g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; NAMES.forEach((n, k) => { g.font = '800 104px "Avenir Next Condensed","PingFang SC",sans-serif'; const w = g.measureText(n).width; g.save(); g.translate(14, k * 128 + 66); g.scale(Math.min(1, 990 / w), 1); g.fillText(n, 0, 0); g.restore(); }); const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t; }

export function shipyard(W, put) {
  const { add } = W, hull = hullMat(), house = houseMat(), tex = names(); W.kill.push(tex); let count = 0;
  const letter = std({ map: tex, alphaTest: 0.4, roughness: 0.6, color: '#c8c6c0' }, { key: 'shipname', vis: true, color: 'diffuseColor=vec4(diffuse,texture2D(map,vMapUv).a);' });
  // P(a, y, f)：a 沿船长（船首为正），f 朝海；cf 是船中线离岸的位置
  return function ship(P, cf, yaw) {
    const id = count++ % HULLS.length, dir = count % 2 ? 1 : -1, Q = (x, y, z) => P(x * dir, y, cf + z * dir), h = new THREE.BufferGeometry();
    { // 船壳：站位沿船长，高度分层；两舷同一张网格，法线由相邻面平均
      const X = []; for (let x = -95; x < -60; x += 5) X.push(x); for (let x = -60; x < 38; x += 14) X.push(x); for (let x = 38; x <= 90; x += 3.25) X.push(x); X.push(93, 95.5, 97); const Y = [-3.6, -2.2, -0.6, 2, 5, 7.4, DECK, DECK + 1.1], pos = [], uv = [], tint = [], idx = [], ny = Y.length, c = HULLS[id];
      for (const s of [-1, 1]) { const b0 = pos.length / 3; X.forEach((x0) => Y.forEach((y) => { const v = clamp((y - SEA) / (DECK - SEA), -0.1, 1.2), x = Math.min(x0, 90 + v * 7), fo = y > DECK ? (x > 62 ? y + 1.7 * smooth(62, 72, x) : y) : y; pos.push(...Q(x, fo, s * half(x, y))); uv.push(x, fo); tint.push(...c); })); for (let i = 0; i + 1 < X.length; i++) for (let j = 0; j + 1 < ny; j++) { const a = b0 + i * ny + j, b = a + ny; if (s > 0) idx.push(a, b, b + 1, a, b + 1, a + 1); else idx.push(a, b + 1, b, a, a + 1, b + 1); } }
      const back = pos.length / 3; for (const s of [-1, 1]) for (const y of Y) { pos.push(...Q(-95, y, s * half(-95, y))); uv.push(s * half(-95, y), y); tint.push(...c); } for (let j = 0; j + 1 < ny; j++) { const a = back + j, b = back + ny + j; idx.push(a, b, b + 1, a, b + 1, a + 1); }
      h.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); h.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); h.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 3)); h.setIndex(idx); h.computeVertexNormals(); hull.side = THREE.DoubleSide; add(new THREE.Mesh(h, hull), { cast: true });
    }
    const b = new Bag(['tint']), T = (x, y, z) => { b.ex.tint = [x, y, z]; }, box = (x, y, z, w, hh, d) => { const p = Q(x, y, z); b.box(...p, w, hh, d, yaw); };
    T(2, 0, 0.09); for (let x = -94; x < 92; x += 6) { const a = half(x, DECK), c = half(Math.min(96, x + 6), DECK); const F = [Q(x, DECK, a), Q(x + 6, DECK, c), Q(x + 6, DECK, -c), Q(x, DECK, -a)]; b.face(...F); }
    T(2, 0, 0.30); box(12, DECK, 0, 104, 1.5, 26.4); // 舱口围
    // 上层建筑：越往上越窄，顶上是横跨船宽的驾驶台
    T(0, 0, 0); box(-64, DECK, 0, 13, 20.3, 25); T(2, 0, 0.55); box(-64, DECK + 20.3, 0, 14.5, 0.35, 32); T(1, 0, 0); box(-63.5, DECK + 20.6, 0, 10, 3.3, 27); T(2, 0, 0.55); box(-63.5, DECK + 23.9, 0, 11.5, 0.4, 29); box(-64, DECK + 24.3, 0, 1.6, 7, 1.6); box(-64, DECK + 28.5, 0, 0.6, 0.5, 7); box(-63.4, DECK + 31.3, 0, 0.5, 0.5, 4.2);
    for (let k = 1; k < 7; k++) { T(2, 0, 0.5); for (const s of [-1, 1]) box(-64, DECK + k * 2.9 - 0.12, s * 13.1, 13, 0.14, 1.4); }
    { T(2, 0, 0.5); box(-82, DECK, 0, 12, 7.5, 15); T(2, 0, 0.28); box(-82, DECK + 7.5, 0, 7.5, 9, 7.5); T(2, 1, 0); box(-82, DECK + 11.6, 0, 7.6, 2.6, 7.6); T(2, 0, 0.02); box(-82, DECK + 16.5, 0, 5.6, 1.4, 5.6); for (const z of [-1.4, 1.4]) { const p = Q(-82, DECK + 17.5, z); b.tube(p, [p[0], p[1] + 2, p[2]], 0.55, 0.55, 8); } }
    T(2, 1, 0); for (const s of [-1, 1]) { const A = Q(-68.5, DECK + 9.4, s * 14.6), B = Q(-60.5, DECK + 9.4, s * 14.6); b.tube(A, B, 1.35, 1.35, 10); b.tube(B, Q(-59.4, DECK + 9.6, s * 14.6), 1.35, 0.4, 10); b.tube(Q(-69.4, DECK + 9.6, s * 14.6), A, 0.4, 1.35, 10); }
    T(2, 0, 0.45); beam(b, Q(80, DECK, 0), Q(80, DECK + 13, 0), 0.9); beam(b, Q(80, DECK + 9, -3), Q(80, DECK + 9, 3), 0.35);
    // 绑扎桥：每两排箱子之间的钢架
    const bays = []; for (let k = 0; k < 8; k++) bays.push(-32.5 + k * 13.1); T(2, 0, 0.16); for (let k = 0; k <= bays.length; k++) { const x = (bays[k] ?? bays[7] + 13.1) - 6.55; for (const z of [-13.3, -6.6, 0, 6.6, 13.3]) beam(b, Q(x, DECK, z), Q(x, DECK + 8.2, z), 0.34); for (const y of [4.2, 8]) beam(b, Q(x, DECK + y, -13.4), Q(x, DECK + y, 13.4), 0.3, 0.5); }
    add(new THREE.Mesh(b.build(), house), { cast: true });
    // 甲板上的箱子：只放看得见的（两舷、最上层、露出来的端面）
    bays.forEach((x, k) => { const top = 3 + Math.floor(hash(id * 7.3 + k) * 3.4); for (let r = 0; r < 10; r++) { const n = Math.max(1, top - (hash(id * 3.1 + k * 11 + r) < 0.22 ? 1 : 0)), edge = r === 0 || r === 9, end = k === 0 || k === 7; for (let t = 0; t < n; t++) if (edge || end || t >= n - 2) { const p = Q(x, 0, (r - 4.5) * 2.62); put(p[0], DECK + 1.5 + t * 2.6, p[2], yaw + Math.PI / 2); } } });
    // 船名：刷在两舷平直的船中段靠前处
    { const g = new Bag(), v0 = 1 - (id + 1) * 0.2, U = [[0, v0], [1, v0], [1, v0 + 0.2], [0, v0 + 0.2]]; for (const s of [-1, 1]) { const y = 3.2, z = s * (HB + 0.07), o = Q(8, y, 0), e = Q(8, y, s); let A = Q(-6, y, z), B = Q(22, y, z); if (-(B[2] - A[2]) * (e[0] - o[0]) + (B[0] - A[0]) * (e[2] - o[2]) < 0) [A, B] = [B, A]; g.face(A, B, [B[0], y + 3.5, B[2]], [A[0], y + 3.5, A[2]], U); } add(new THREE.Mesh(g.build(), letter), { order: 7 }); }
    return { Q, dir };
  };
}

// ---- 岸桥：门架站在码头上，吊臂伸向海面。P(a, y, f)：f 朝海为正 ----
export function crane(b, rl, P, raised) {
  for (const a of [-9, 9]) {
    for (const f of [-11, 11]) { beam(b, P(a, 1.6, f), P(a, 40.5, f), 1.5, 1.9); beam(b, P(a - 4, 1.7, f), P(a + 4, 1.7, f), 1.2, 1.5); for (const w of [-3.4, -1.2, 1.2, 3.4]) b.tube(P(a + w, 0.5, f - 0.35), P(a + w, 0.5, f + 0.35), 0.5, 0.5, 8); }
    beam(b, P(a, 13, -11), P(a, 13, 11), 1.2, 1.7); beam(b, P(a, 40, -13), P(a, 40, 12.5), 1.4, 2.1); beam(b, P(a, 13.6, -10.6), P(a, 39.2, 10.4), 0.8); beam(b, P(a, 41, 11), P(a * 0.45, 62, 5), 1.0); beam(b, P(a, 41, -11), P(a * 0.45, 62, 5), 0.7);
  }
  for (const f of [-11, 11]) { beam(b, P(-9, 13, f), P(9, 13, f), 1.1, 1.6); beam(b, P(-9, 40, f), P(9, 40, f), 1.3, 1.9); }
  beam(b, P(-4.4, 62, 5), P(4.4, 62, 5), 1.0);
  // 后伸臂固定，前臂可以抬起来
  const k = raised ? 1.25 : 0, tip = (l, y = 0, a = 0) => P(a, 42.2 + Math.sin(k) * l + y * Math.cos(k), 12 + Math.cos(k) * l - y * Math.sin(k));
  for (const a of [-2.6, 2.6]) { beam(b, P(a, 42.2, -26), P(a, 42.2, 12), 0.9, 1.9); beam(b, tip(0, 0, a), tip(44, 0, a), 0.9, 1.9); beam(b, P(a * 1.6, 62, 5), tip(raised ? 30 : 40, 1, a), 0.28); beam(b, P(a * 1.6, 62, 5), P(a, 43, -24), 0.28); if (!raised) beam(b, P(a * 1.6, 62, 5), tip(19, 1, a), 0.24); }
  for (let l = -24; l < 12; l += 6) beam(b, P(-2.6, 42.2, l), P(2.6, 42.2, l), 0.45, 0.8); for (let l = 4; l < 44; l += 8) beam(b, tip(l, 0, -2.6), tip(l, 0, 2.6), 0.45, 0.8);
  { const p = P(0, 43.3, -17); b.box(p[0], p[1], p[2], 6.4, 4.6, 11, P.yaw); }
  // 小车、司机室、吊具
  const f = raised ? 2 : 22; { const p = P(0, 40.2, f); b.box(p[0], p[1], p[2], 5, 1, 4.6, P.yaw); const q = P(3.6, 37.2, f - 2.4); b.box(q[0], q[1], q[2], 2.2, 2.7, 2.8, P.yaw); } for (const a of [-1.1, 1.1]) for (const g of [-0.9, 0.9]) b.tube(P(a, 40.4, f + g), P(a * 4, 31, f + g), 0.05, 0.05, 3); { const p = P(0, 30.4, f); b.box(p[0], p[1], p[2], 12, 0.6, 2.4, P.yaw, { bottom: true }); }
  // 之字形楼梯
  for (let y = 2; y < 38; y += 6) { const s = (y / 6) % 2 < 1 ? 1 : -1; beam(b, P(10.6, y, -11 - 1.8 * s), P(10.6, y + 6, -11 + 1.8 * s), 0.7, 0.14); }
  for (const p of [P(0, 63, 5), tip(44.4, 1.3)]) rl.box(p[0], p[1], p[2], 1.0, 1.0, 1.0); return tip;
}

// ---- 仓库：波纹钢板、卷帘门、檐下一排亮窗、双坡屋顶 ----
export const shedMat = () => std({ color: '#ffffff', roughness: 0.6, metalness: 0.25 }, { key: 'shed', vis: true, vhead: 'attribute vec4 tint;varying vec4 vT;varying vec2 vQ;', vend: 'vT=tint;vQ=uv;', head: 'varying vec4 vT;varying vec2 vQ;float cw=0.,win=0.,dr=0.;',
  color: `float ce=fwidth(vQ.x)/.38,keep=1.-smoothstep(.15,.5,ce);cw=vQ.x/.38*6.2832;vec3 c=vT.rgb;float top=vT.w-vQ.y;if(vQ.y>=0.){vec2 d=vec2(abs(fract(vQ.x/9.+.5)-.5)*9.,vQ.y);dr=step(d.x,2.4)*step(d.y,5.);win=step(abs(top-1.5),.42)*step(.10,fract(vQ.x/1.9));c=mix(c,vec3(.33,.33,.32)*(1.-.30*step(.86,fract(vQ.y*2.6))*(1.-smoothstep(.1,.5,fwidth(vQ.y)*2.6))),dr);c=mix(c,vec3(.55,.42,.06),step(2.4,d.x)*step(d.x,2.62)*step(d.y,5.2));c*=mix(1.,.55,smoothstep(.5,.0,vQ.y));}
c*=(1.+.14*sin(cw)*keep*(1.-dr))*(.72+.5*texture2D(uNoise,vec2(vQ.x*.03,vQ.y*.02)+vW.xz*.003).r);float ru=smoothstep(.60,.86,texture2D(uNoise,vec2(vQ.x*.25,vQ.y*.016)).b);c=mix(c,vec3(.20,.09,.04),ru*.55*(1.-dr));win*=1.-dr;diffuseColor.rgb=mix(c,vec3(.02),win);`,
  rough: 'roughnessFactor=mix(.55,.9,ru);', emit: 'totalEmissiveRadiance+=vec3(1.,.72,.40)*win*(.35+1.5*step(.45,fract(sin(floor(vQ.x/1.9)*12.99)*4375.)));', normal: 'vec3 tg=cross(mat3(viewMatrix)*vec3(0.,1.,0.),normal);normal=normalize(normal+tg*cos(cw)*.38*keep*(1.-dr)*(1.-win));' });
export function shed(b, x, z, w, h, d, yaw, tint) { b.ex.tint = [...tint, h]; b.box(x, -0.2, z, w, h, d, yaw, { top: false }); const c = Math.cos(yaw), s = Math.sin(yaw), P = (a, y, f) => [x + a * c + f * s, y, z - a * s + f * c], y0 = h - 0.2, y1 = y0 + d * 0.13, a = w / 2 + 0.5, f = d / 2 + 0.6; b.ex.tint = [...tint.map((v) => v * 0.75), h]; b.face(P(-a, y0 - 0.1, f), P(a, y0 - 0.1, f), P(a, y1, 0), P(-a, y1, 0), [[0, -40], [w, -40], [w, -1], [0, -1]]); b.face(P(a, y0 - 0.1, -f), P(-a, y0 - 0.1, -f), P(-a, y1, 0), P(a, y1, 0), [[0, -40], [w, -40], [w, -1], [0, -1]]); b.ex.tint = [...tint, 99]; for (const e of [-1, 1]) { const A = P((e * w) / 2, y0, -e * -d / 2), B = P((e * w) / 2, y0, (-e * d) / 2), C = P((e * w) / 2, y1 - 0.08, 0); b.face(A, B, C, C, [[0, -9], [d, -9], [d / 2, -1], [d / 2, -1]]); } b.ex.tint = [0.3, 0.3, 0.3, 99]; for (let k = -1; k <= 1; k++) { const p = P(k * w * 0.3, y1 - 0.3, 0); b.box(p[0], p[1], p[2], 1.8, 1.4, 1.8, yaw); } }
// ---- 储罐：一圈圈焊起来的罐壁、浅锥顶、抗风圈、盘梯 ----
export const tankMat = () => std({ color: '#ffffff', roughness: 0.55 }, { key: 'tank', vis: true, vhead: 'attribute vec3 tint;varying vec3 vT;varying vec2 vQ;', vend: 'vT=tint;vQ=uv;', head: 'varying vec3 vT;varying vec2 vQ;float ru=0.;', color: `float ky=vQ.y/2.4,fy=fwidth(ky),se=(1.-smoothstep(0.,fy+.012,abs(fract(ky)-.5)*-1.+.5))*(1.-smoothstep(.2,.7,fy));ru=smoothstep(.60,.88,texture2D(uNoise,vec2(vQ.x*.12,vQ.y*.013)).b)*.7;diffuseColor.rgb=vT*(.80+.3*texture2D(uNoise,vQ*.05).r)*(1.-.35*se);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.24,.12,.06),ru*.6);`, rough: 'roughnessFactor=mix(.5,.9,ru);' });
export function tank(b, x, z, r, h, tint) {
  const n = 40, at = (a, q, y) => [x + Math.cos(a) * q, y, z + Math.sin(a) * q]; b.ex.tint = tint; let base = b.count;
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); b.v(...at(a, r, -0.2), c, 0, s, a * r, 0); b.v(...at(a, r, h), c, 0, s, a * r, h); } for (let i = 0; i < n; i++) { const k = base + i * 2; b.quad(k, k + 1, k + 3, k + 2); }
  const rise = r * 0.12, nl = Math.hypot(rise, r), ny = r / nl, nr = rise / nl; base = b.count; b.v(x, h + rise, z, 0, 1, 0, 0, 50); for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; b.v(...at(a, r, h), Math.cos(a) * nr, ny, Math.sin(a) * nr, i, 40); } for (let i = 0; i < n; i++) b.tri(base, base + 2 + i, base + 1 + i);
  b.ex.tint = tint.map((v) => v * 0.6); for (const y of [h - 1.1, h + 0.9]) for (let i = 0; i < 20; i++) beam(b, at((i / 20) * Math.PI * 2, r + 0.35, y), at(((i + 1) / 20) * Math.PI * 2, r + 0.35, y), y > h ? 0.09 : 0.6, y > h ? 0.09 : 0.2);
  const a0 = hash(x + z) * 6; b.ex.tint = [0.34, 0.27, 0.05]; for (let i = 0; i < 16; i++) { const p = at(a0 + (i / 16) * 1.9, r + 0.5, (i / 16) * h), q = at(a0 + ((i + 1) / 16) * 1.9, r + 0.5, ((i + 1) / 16) * h); beam(b, p, q, 0.8, 0.14); beam(b, [p[0], p[1] + 1.1, p[2]], [q[0], q[1] + 1.1, q[2]], 0.07); }
}
