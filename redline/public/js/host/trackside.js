// 赛道边的“赛车语言”：弯道导向牌、刹车距离牌、护栏反光片，以及贴在路面上的刹车提示线
import * as THREE from 'three';
import { std, G } from './shade.js';
import { Bag, clamp } from './geo.js';
import { OVER } from './fx.js';
import { gap } from '../sim/track.js';

// 找出真正的弯：同方向、够急、够长。返回 {a, b, side（外侧）, v（弯心限速）, dir}
export function corners(T) {
  const N = T.N, out = [], sm = new Float64Array(N); for (let i = 0; i < N; i++) { let s = 0; for (let w = -5; w <= 5; w++) s += T.k[(i + w + N) % N]; sm[i] = s / 11; }
  const on = (i) => { const v = sm[((i % N) + N) % N]; return Math.abs(v) > 0.0052 ? Math.sign(v) : 0; }; let i0 = 0; while (on(i0) && i0 < N) i0++;
  for (let i = i0; i < i0 + N; i++) { const s = on(i); if (!s || on(i - 1) === s) continue; let j = i; while (on(j + 1) === s && j - i < N) j++; if ((j - i) * T.step < 18) continue; let v = 1e9; for (let q = i; q <= j; q++) v = Math.min(v, T.limit[q % N]); out.push({ a: i, b: j, side: -s, dir: s, v }); }
  return out;
}
function atlas() { // 五格：右箭头、左箭头、150、100、50
  const c = document.createElement('canvas'); c.width = 1280; c.height = 256; const g = c.getContext('2d');
  for (let k = 0; k < 2; k++) { const X = k * 256; g.fillStyle = '#c4160c'; g.fillRect(X, 0, 256, 256); g.strokeStyle = '#f4f4f0'; g.lineWidth = 10; g.strokeRect(X + 9, 9, 238, 238); g.save(); g.translate(X + 128, 128); if (k) g.scale(-1, 1); g.fillStyle = '#f7f7f3'; for (const o of [-62, 22]) { g.beginPath(); g.moveTo(o - 28, -84); g.lineTo(o + 14, -84); g.lineTo(o + 72, 0); g.lineTo(o + 14, 84); g.lineTo(o - 28, 84); g.lineTo(o + 30, 0); g.closePath(); g.fill(); } g.restore(); }
  ['150', '100', '50'].forEach((t, k) => { const X = (k + 2) * 256; g.fillStyle = '#f2f2ee'; g.fillRect(X, 0, 256, 256); g.fillStyle = '#c4160c'; g.fillRect(X, 0, 256, 18); g.fillRect(X, 238, 256, 18); g.fillStyle = '#101216'; g.font = '800 150px "Avenir Next Condensed","Arial Narrow",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, X + 128, 138, 236); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
export function trackside(W) {
  const { T, P, add } = W, N = T.N, o = {}, map = atlas(); W.kill.push(map); const night = P.lampK > 0 || P.wet > 0;
  // 反光材料：自己的车灯照到时会亮，白天就是普通漆面
  const retro = (k) => `{float rd=length(vW-cameraPosition);totalEmissiveRadiance+=diffuseColor.rgb*(uBeamK*${k.toFixed(2)}*smoothstep(170.,12.,rd)+${night ? '.05' : '.0'});}`;
  // 贴着护栏跑时路牌会挡在镜头前：离镜头太近就按网点淡掉
  const NEAR = 'float nq=smoothstep(4.5,8.5,distance(vW,cameraPosition));if(nq<.999&&fract(52.9829*fract(dot(floor(gl_FragCoord.xy),vec2(.0671106,.0058372))))>=nq)discard;';
  const board = std({ map, roughness: 0.55, side: THREE.DoubleSide }, { key: 'board', vis: true, color: NEAR + 'if(!gl_FrontFacing)diffuseColor.rgb=vec3(.16);', emit: retro(0.5) }), steel = std({ color: '#5a5e62', metalness: 0.7, roughness: 0.5 }, { key: 'signpost', vis: true, color: NEAR });
  const list = corners(T), bag = new Map(), cell = (i) => { const k = Math.floor(i / 120); if (!bag.has(k)) bag.set(k, [new Bag(), new Bag()]); return bag.get(k); };
  const put = (i, side, tile, w, h, look, y0) => { i = ((i % N) + N) % N; if (T.tunnel[i]) return; const f = T.at((i - look / T.step) * T.step, {}); T.at(i * T.step, o); const d = side * (T.edge + 0.42), x = o.x + o.nx * d, z = o.z + o.nz * d, y = o.y - d * o.bank + y0, nx = f.nx * w / 2, nz = f.nz * w / 2, [b, p] = cell(i), u = tile / 5 + 0.002, v = (tile + 1) / 5 - 0.002; b.face([x - nx, y, z - nz], [x + nx, y, z + nz], [x + nx, y + h, z + nz], [x - nx, y + h, z - nz], [[u, 0], [v, 0], [v, 1], [u, 1]]); for (const s of [-0.7, 0.7]) p.tube([x + nx * s + f.tx * 0.05, y - y0 - 0.5, z + nz * s + f.tz * 0.05], [x + nx * s + f.tx * 0.05, y + h * 0.8, z + nz * s + f.tz * 0.05], 0.035, 0.035, 5); };
  const taken = [], hold = (i, side) => { const s = ((i % N) + N) % N * T.step; if (taken.some(([a, q]) => q === side && Math.abs(gap(a, s, T.length)) < 6)) return false; taken.push([s, side]); return true; }; // 两块牌子不许插在一起；距离牌先占位，箭头让它
  for (const c of list) { if (c.v > 62) continue;
    let fast = 0; for (let q = 40; q < 130; q++) fast = Math.max(fast, T.limit[(c.a - q + N * 2) % N]); if (fast > c.v + 13) [150, 100, 50].forEach((m, k) => { const i = c.a - Math.round(m / T.step); if (hold(i, c.side)) put(i, c.side, 2 + k, 1.15, 0.95, 0, 1.0); });
  }
  for (const c of list) {
    const len = (c.b - c.a) * T.step, n = clamp(Math.round(len / 13), 3, 8), tight = c.v < 47; if (c.v > 62) continue;
    for (let k = 0; k < n; k++) { const i = Math.round(c.a + (c.b - c.a) * (0.12 + 0.8 * k / (n - 1 || 1))); if (hold(i, c.side)) put(i, c.side, c.dir > 0 ? 0 : 1, tight ? 1.5 : 1.15, tight ? 1.5 : 1.15, 22, 0.95); }
  }
  for (const [b, p] of bag.values()) { if (b.count) add(new THREE.Mesh(b.build(), board), { dist: 420, cast: true }); if (p.count) add(new THREE.Mesh(p.build(), steel), { dist: 140 }); }
  // 反光片：左黄右白，夜里能勾出路的走向
  for (let i0 = 0; i0 < N; i0 += 80) { const b = new Bag(['tint']); for (let i = i0; i < Math.min(N, i0 + 80); i += 7) { T.at(i * T.step, o); const yaw = Math.atan2(o.tx, o.tz); for (const s of [-1, 1]) { const rail = !T.tunnel[i] && !T.bridge[i] && P.barrier[s > 0 ? 1 : 0] === 'rail', d = s * (T.edge + (T.tunnel[i] ? 0.18 : 0.1)); b.ex.tint = s < 0 ? [0.95, 0.5, 0.04] : [0.9, 0.9, 0.88]; b.box(o.x + o.nx * d, o.y - d * o.bank + (rail ? 0.73 : T.tunnel[i] ? 0.95 : T.bridge[i] ? 0.95 : 0.86), o.z + o.nz * d, 0.05, 0.11, 0.13, yaw); } } W.bendable(add(new THREE.Mesh(b.build(), std({ roughness: 0.5 }, { key: 'reflector', vis: true, vhead: 'attribute vec3 tint;varying vec3 vT;', vend: 'vT=tint;', head: 'varying vec3 vT;', color: 'diffuseColor.rgb=vT;', emit: retro(1.3) })), { dist: 260 }), 0, 'cap'); }
}

// 刹车提示线：沿赛车线铺一条箭头带。红 = 现在的车速到那里太快，该刹车；绿 = 可以全油门
export function guideLine(W) {
  const { T, P } = W, N = T.N, b = new Bag(['lim']), o = {}; let prev = -1; for (let i = 0; i <= N; i++) { const q = i % N; T.at(i * T.step, o); b.ex.lim = [T.limit[q]]; let base = -1; for (const s of [-1, 1]) { const d = T.line.d[q] + s * 0.24, k = b.v(o.x + o.nx * d, o.y - d * o.bank + 0.03, o.z + o.nz * d, 0, 1, 0, s, i * T.step); if (base < 0) base = k; } if (prev >= 0) b.quad(prev, prev + 1, base + 1, base); prev = base; }
  const u = { uS: { value: 0 }, uV: { value: 0 }, uK: { value: 1 }, uL: { value: T.length }, uMode: { value: 1 }, uGain: { value: 0.75 / P.look.expo } };
  const m = new THREE.Mesh(b.build(), new THREE.ShaderMaterial({ ...OVER, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: u, vertexShader: 'attribute float lim;uniform float uS,uL;varying float d,l,x,s;void main(){d=mod(uv.y-uS+60.,uL)-60.;l=lim;x=uv.x;s=uv.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform float uV,uK,uMode,uGain;varying float d,l,x,s;void main(){float o=uV-l*uK,r=smoothstep(-1.5,3.5,o),a=smoothstep(5.,14.,d)*smoothstep(135.,80.,d);if(uMode<1.5)a*=smoothstep(-3.5,.5,o);float p=fract((s-abs(x)*.8)/3.2),w=max(fwidth(s)*.45,.01);a*=mix(smoothstep(0.,w,p)*smoothstep(.56+w,.56,p),.55,clamp(w*2.4,0.,1.))*smoothstep(1.,.82,abs(x));if(a<.004)discard;vec3 c=mix(mix(vec3(.05,.75,.20),vec3(1.,.62,.02),smoothstep(0.,.5,r)),vec3(1.,.05,.02),smoothstep(.45,1.,r));gl_FragColor=vec4(c*uGain,a*.72);}' }));
  m.frustumCulled = false; m.renderOrder = 8; m.matrixAutoUpdate = false; return { mesh: m, u };
}
