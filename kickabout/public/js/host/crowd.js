// 观众：tools/crowd.mjs 减好面的真人模型，骨骼由 fans.js 里的演员提供，头再各自转向球。按区块实例化，镜头外的区块不画
import * as THREE from 'three';
import { NB } from './body.js';
const SKIN = ['#e0ac8a', '#cf9670', '#b97f58', '#8f5a3a', '#6a4029', '#d9a37c'], HAIR = ['#17110d', '#2a1a12', '#3a2416', '#6b4524', '#a98046', '#8d8a86'], LEGS = ['#20242e', '#2b3a55', '#3b3b3f', '#6f6a5f', '#1a1a1c', '#48566e'];
export async function loadCrowd() {
  const r = await fetch('models/crowd.bin'); if (!r.ok) throw new Error('missing model crowd'); const buf = await r.arrayBuffer(), n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), base = 4 + n, at = (T, [o, c], k, unit) => new THREE.BufferAttribute(new T(buf, base + o, c), k, unit);
  const models = head.lods.map((lods) => lods.map((L) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', at(Int16Array, L.p, 4)); g.setAttribute('normal', at(Int8Array, L.n, 4, true)); g.setAttribute('kind', at(Uint8Array, L.k, 4)); g.setAttribute('bone', at(Uint8Array, L.b, 4)); g.setIndex(at(Uint16Array, L.i, 1)); return g; })); models.joints = head.joints; return models;
}
/** seats：{ x, y, z, r 朝向, s 身高, c 上衣颜色, up 一直站着, side 支持谁（0 红 1 蓝 2 都行 3 工作人员）, lod 细节档位（0 近 1 中 2 远）, dim 看台深处的暗度, block 区块编号 } */
export function makeCrowd(root, models, seats, rnd, uniforms, cast = false) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.88 }), kill = [mat], groups = new Map(), C = new THREE.Color();
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms); const NK = models.joints[4]; s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 kind, bone, iP, iD; attribute vec3 iC, iS, iH, iL; uniform highp sampler2D uFans; uniform vec3 uBall; varying vec3 vK, vF, vHair, vCloth; varying float vAo; flat varying float vRg, vId;
mat4 bn(float b){ int x = int(b + .5) * 3, y = int(iD.y + .5); return transpose(mat4(texelFetch(uFans, ivec2(x, y), 0), texelFetch(uFans, ivec2(x + 1, y), 0), texelFetch(uFans, ivec2(x + 2, y), 0), vec4(0., 0., 0., 1.))); }`)
      .replace('#include <beginnormal_vertex>', `float cr = cos(iP.w), sr = sin(iP.w), hh = iD.x, rg = kind.x; mat3 ry = mat3(cr, 0., -sr, 0., 1., 0., sr, 0., cr); vec3 q = position / 16000., qn = normal; bool hd = rg > 5.5 && rg < 7.5; vF = hd || rg == 1. ? vec3(kind.y / 255. * .24 - .12, kind.z / 255. * .32 + 1.5, kind.w / 255. * .26 - .13) : q;
float slv = step(.52, fract(hh * 5.77)); if (rg == 2.) { float fat = fract(hh * 23.3); q += qn * (.004 + .05 * fat * fat * smoothstep(.30, .05, abs(q.y - 1.06)) * (.6 + .4 * qn.z)); } if (rg == 8. && slv > .5) q += qn * .011 * smoothstep(.60, .52, abs(q.x)); // 有人胖一点，有人穿长袖
if (hd || rg == 1.) { // 头转向球，每个人专注的程度不同
  vec3 to = uBall - iP.xyz - vec3(0., 1.35, 0.); float w = texelFetch(uFans, ivec2(${NB * 3}, int(iD.y + .5)), 0).x * (.72 + .28 * fract(hh * 11.9)) * smoothstep(1.42, 1.56, q.y), yw = clamp(atan(to.x * cr - to.z * sr, to.x * sr + to.z * cr), -1.15, 1.15) * w, pt = clamp(atan(-to.y, length(to.xz)), -.3, .7) * w * .8; vec3 c = vec3(0., ${NK[1].toFixed(4)}, ${NK[2].toFixed(4)}); float a = cos(yw), b = sin(yw), e = cos(pt), f = sin(pt); mat3 L = mat3(a, 0., -b, 0., 1., 0., b, 0., a) * mat3(1., 0., 0., 0., e, f, 0., -f, e); q = c + L * (q - c) - vec3(0., .024, 0.); qn = L * qn; }
mat4 bm = bn(bone.x) * (bone.z / 255.); if (bone.z < 254.5) bm += bn(bone.y) * (1. - bone.z / 255.); vec3 objectNormal = normalize(ry * (mat3(bm) * qn));`)
      .replace('#include <begin_vertex>', 'vRg = rg; vId = hh; vHair = iH; vCloth = iC; vec3 transformed = ry * (bm * vec4(q, 1.)).xyz * iD.z + iP.xyz; vK = rg < .5 || hd ? iS : rg < 1.5 ? iH : rg < 2.5 ? iC : rg < 3.5 ? iL : rg < 5. ? vec3(.05) : iS; vAo = mix(.35, 1., bone.w / 255.) * iD.w' + (cast ? '' : ' * mix(.42, 1., smoothstep(.25, 1.2, transformed.y - iP.y))') + ';'); // 看台上前一排挡着后一排：越往下越暗
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D uFace; uniform float uFold; float hbx(vec3 p, vec3 b, float r){ vec3 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - r; } varying vec3 vK, vF, vHair, vCloth; varying float vAo; flat varying float vRg, vId;
float fold(vec3 p){ float a = abs(p.x), i = vId * 40.; // 布料褶皱的高度（米），按静止姿势的位置算，人动它跟着动
  if (vRg < 2.5) return .0075 * sin(p.y * 40. + a * 30. + sin(p.x * 19. + i) * 1.7) * (.45 + .55 * smoothstep(1.32, 1.05, p.y)) + .006 * sin(p.x * 46. + sin(p.y * 13. + i) * 2.4) * smoothstep(1.42, 1.2, p.y) + .008 * sin(a * 52. - p.y * 34. + i) * smoothstep(.12, .2, a);
  return .006 * sin(p.y * 52. + sin(p.x * 31. + i) * 1.8 + p.z * 24.) * (.5 + .5 * smoothstep(.22, .04, abs(p.y - .52))) + .004 * sin(p.y * 17. + p.x * 60. + i); }`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (uFold > .5 && (vRg > 1.5 && vRg < 3.5 || vRg > 7.5 && fract(vId * 5.77) > .52)) { float far = 1. - smoothstep(.02, .06, length(fwidth(vF))), h = fold(vF), hx = (fold(vF + dFdx(vF)) - h) * far, hy = (fold(vF + dFdy(vF)) - h) * far; vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), a = cross(sy, normal), b = cross(normal, sx); float d = dot(sx, a); normal = normalize(abs(d) * normal - sign(d) * (hx * a + hy * b)); }`).replace('#include <color_fragment>', `float fw = fwidth(vF.y) * .6; vec3 fc = vK; float ha = fract(vId * 7.31), hb = fract(vId * 13.7), hc = fract(vId * 3.17);
if (vRg > 7.5) { float x = abs(vF.x); if (fract(vId * 5.77) > .52) fc = mix(vCloth, fc, smoothstep(.515 - fw, .515 + fw, x)) * (.9 + .1 * sin(x * 130.)); }
else if (vRg > 5.5) { vec2 fe = vec2(abs(vF.x), vF.y); float z = vF.z, man = step(vRg, 6.5), e = .004 + fw * 2.; { // 和球员共用扫描合成的脸，按看出去的方向取色；眼缝里补上眼白和眼珠
  vec3 fd = vec3(vF.x, vF.y - 1.625, z); vec2 fa = vec2(atan(fd.x, fd.z) * .458366 * .5 + .5, .5 - (asin(clamp(fd.y / length(fd), -1., 1.)) * 57.29578 + 5.) / 140.); bool dark = dot(vK, vec3(.3, .6, .1)) < .17; float fl = man > .5 ? (dark ? 2. : 0.) + step(.5, hc) : dark ? 5. : 4.;
  if (z > -.01) { vec3 ft = texture2D(uFace, (vec2(mod(fl + .01, 3.) - .01, floor(fl / 3. + .01)) + clamp(fa, .003, .997)) / vec2(3., 2.)).rgb; float sl = smoothstep(.09, .03, ft.g) * step(fa.y, .42); fc *= mix(vec3(1.), 4. * ft * ft, smoothstep(-.01, .015, z)); fc = mix(fc, mix(vec3(.02, .014, .01), vec3(.30, .28, .27), smoothstep(.0045, .0065, abs(fe.x - .031))), sl); } fc *= vF.y < 1.53 ? .8 : 1.; }
  vec3 hr = vec3(vF.xy, z + .012); hr.z = hr.z / (hr.z > 0. ? 1.175 : .94) - .012; float hl = min(hbx(hr - vec3(0., 1.62, .115), vec3(.070, .123, .085), .045), hbx(vec3(abs(hr.x), hr.yz) - vec3(.085, 1.62, .012), vec3(.030, .052, .026), .02)), nk = vF.y - 1.588 - max(z + .02, 0.) * .7, hair = smoothstep(-e, e, hl) * smoothstep(-e, e, nk); vec3 hcol = vHair * .85; // 发际线和球员的一致
  if (man > .5 && ha < .10) hair *= smoothstep(1.735, 1.70, fe.y); fc = mix(fc, hcol, hair);
  if (man > .5 && hb < .42) fc = mix(fc, vHair * .8, smoothstep(1.622, 1.606, fe.y - max(fe.x - .03, 0.) * 1.1) * smoothstep(-.015, .02, z) * (hb < .2 ? .75 : .4) * (1. - smoothstep(1.2, .6, length((fe - vec2(0., 1.606)) / vec2(.024, .008)))));
}
else if (vRg > .5 && vRg < 1.5) fc *= .78 + .3 * sin(vF.x * 210. + sin(vF.z * 130.) * 2.) * sin(vF.z * 170. + vF.y * 60.) * smoothstep(.004, .0006, fw) + .5 * smoothstep(1.66, 1.78, vF.y) * .4;
if (ha > .78 && (vRg > 5.5 && vRg < 7.5 || vRg > .5 && vRg < 1.5)) { float z = vF.z, cy = vF.y - 1.708 - max(z, 0.) * .12 + max(-z, 0.) * .2, cap = smoothstep(-.004 - fw * 2., .004 + fw * 2., cy); fc = mix(fc, mix(vCloth * .8, vec3(.75), step(.92, ha)), cap); fc *= 1. - .6 * smoothstep(.012, .002, abs(cy)) * step(.02, z); } // 帽子
if (vRg > 1.5 && vRg < 2.5) { float ax = abs(vF.x), y = vF.y, tor = step(ax, .19 + max(0., 1.25 - y)), frt = step(0., vF.z), e = fw + .003, id = fract(vId * 29.3); vec3 two = mix(vec3(.62), vec3(.05, .055, .07), step(.5, id)); // 每人一款：细条纹、胸前横条、敞开的夹克、拉链卫衣、胸前印字、插肩袖、格子
  if (hc < .08) fc *= mix(1., .6, smoothstep(-fw * 3., fw * 3., sin(vF.x * 70.)));
  else if (hc < .18) fc = mix(fc, two, smoothstep(e + .04, .036, abs(y - 1.22)));
  else if (hc < .34) { float op = .028 + .05 * smoothstep(1.45, 1., y); fc = mix(fc * .8, mix(two, vec3(.5), .3), smoothstep(op + e, op - e, ax) * frt * step(y, 1.47)); fc *= 1. - .45 * smoothstep(.010 + e, .002, abs(ax - op)) * frt; }
  else if (hc < .50) { fc *= 1. - .5 * smoothstep(.006 + e, .001, ax) * frt; fc *= 1. - .35 * smoothstep(1.375, 1.40, y + ax * .2) * tor; fc *= 1. - .22 * smoothstep(e, -e, abs(y - 1.06) - .055) * smoothstep(.13, .12, ax) * frt; }
  else if (hc < .64) fc = mix(fc, two, frt * smoothstep(e, -e, max(ax - .075, abs(y - 1.27) - .035)) * (.55 + .45 * step(0., sin(vF.x * 110. + id * 9.))));
  else if (hc < .74) fc = mix(fc, two, smoothstep(.135 - e, .135 + e, ax + (y - 1.25) * .25));
  else if (hc < .82) fc *= (.72 + .28 * smoothstep(-.3, .3, sin(vF.x * 62.))) * (.72 + .28 * smoothstep(-.3, .3, sin(y * 62.)));
  if (ha < .13) { float sc = smoothstep(1.40, 1.415, y + ax * .12) + frt * smoothstep(e, -e, abs(ax - .062) - .026) * step(1.12, y); fc = mix(fc, mix(vec3(.5) * step(.5, id) + vCloth * .45, vCloth * 1.1 + .03, smoothstep(-.35, .35, sin((y * .8 + vF.x * .6) * 62.))), min(sc, 1.) * tor); } // 少数人围球队围巾
  fc *= .93 + .07 * sin(y * 34. + sin(vF.x * 26. + vId * 30.) * 2.2); fc *= 1. - .4 * smoothstep(.93, .89, y); }
if (vRg > 2.5 && vRg < 3.5) fc *= .86 + .2 * smoothstep(.2, .7, fract(vId * 17.9)) * (.6 + .4 * sin(vF.y * 9. + vF.x * 20.)); // 裤子洗得深浅不一
diffuseColor.rgb = max(fc * vAo, vec3(0.));`).replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vAo; reflectedLight.directDiffuse *= vAo;');
  };
  for (const s of seats) { s.v = Math.floor(rnd() * models.length); const k = `${s.block || 0}|${s.v}|${s.lod || 0}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
  for (const [k, list] of groups) {
    const [, v, lod] = k.split('|'), src = models[v][lod], g = new THREE.InstancedBufferGeometry(), n = list.length; for (const a in src.attributes) g.setAttribute(a, src.attributes[a]); g.setIndex(src.index); g.instanceCount = n; const A = {}; for (const [a, z] of [['iP', 4], ['iD', 4], ['iC', 3], ['iS', 3], ['iH', 3], ['iL', 3]]) g.setAttribute(a, A[a] = new THREE.InstancedBufferAttribute(new Float32Array(n * z), z)); const box = new THREE.Box3(), p = new THREE.Vector3(), pick = (a, l) => l[Math.floor(rnd() * l.length)], col = (a, i, hex) => { C.set(hex); A[a].setXYZ(i, C.r, C.g, C.b); };
    list.forEach((s, i) => { A.iP.setXYZW(i, s.x, s.y || 0, s.z, s.r); A.iD.setXYZW(i, rnd(), uniforms.fans.row(s.side ?? 2, s.up, rnd()), s.s, s.dim ?? 1); col('iC', i, s.c); col('iS', i, pick(0, SKIN)); col('iH', i, pick(0, HAIR)); col('iL', i, pick(0, LEGS)); box.expandByPoint(p.set(s.x, s.y || 0, s.z)).expandByPoint(p.set(s.x, (s.y || 0) + 2.4, s.z)); }); g.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); g.boundingSphere.radius += 0.6;
    const m = new THREE.Mesh(g, mat); m.castShadow = false; m.receiveShadow = cast; root.add(m); kill.push({ dispose: () => { for (const a in A) g.deleteAttribute(a); g.dispose(); } });
  }
  return kill;
}
