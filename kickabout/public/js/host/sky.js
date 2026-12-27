// 实拍天空：贴图只存地平线以上，亮度按 (c/4)^(1/2.2) 编码；太阳单独画，这样足够亮又不占位数
import * as THREE from 'three';
const cache = new Map(), loader = new THREE.TextureLoader();
export function tex(name, { srgb = false, repeat = true } = {}) { // 贴图只载入一次，换场地时重复使用
  if (!cache.has(name)) cache.set(name, loader.loadAsync(`assets/${name}.webp`).then((t) => { t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; }));
  return cache.get(name);
}
export const loadTextures = async () => { const o = {}; await Promise.all([['sky_day'], ['sky_dusk'], ['sky_sunset'], ['concrete_wall_008_c', { srgb: true }], ['concrete_wall_008_n']].map(async ([n, q]) => { o[n] = await tex(n, q); })); for (const n of ['sky_day', 'sky_dusk', 'sky_sunset']) { const t = o[n]; t.wrapT = THREE.ClampToEdgeWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; } return o; };

/** S：{ map, gain, sunU（贴图里太阳的横坐标）, disc, night, low（地平线颜色）, ground }；from：太阳方向；glints：夜里要反射的灯 */
export function makeSky(renderer, S, map, from, glints = []) {
  const dir = new THREE.Vector3(...from).normalize(), rot = S.sunU - 0.5 - Math.atan2(dir.z, dir.x) / (Math.PI * 2), C = (c) => ({ value: new THREE.Color(...c) });
  const u = { map: { value: map }, rot: { value: rot }, gain: C(S.gain), sun: { value: dir }, sunC: C(S.disc || [0, 0, 0]), low: C(S.low), night: { value: S.night || 0 }, env: { value: 0 }, ground: C(S.ground) };
  const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, toneMapped: false, fog: false, uniforms: u, vertexShader: 'varying vec3 D; void main(){ D = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 D; uniform sampler2D map; uniform float rot, night, env; uniform vec3 gain, sun, sunC, low, ground;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
void main(){ vec3 d = normalize(D); float e = asin(clamp(d.y, -1., 1.)) / 3.14159265, a = atan(d.z, d.x) / 6.2831853 + .5 + rot; vec2 q = vec2(a, clamp(e * 2., .002, .998));
  vec3 c = pow(texture2D(map, q, -8.).rgb, vec3(2.2)) * 4. * gain; float s = max(dot(d, sun), 0.); if (env < .5) c += sunC * (smoothstep(.99988, .99996, s) * 40. + pow(s, 1500.) * 2. + pow(s, 60.) * .12);
  if (night > 0.) { vec2 g = floor(vec2(a * 900., e * 900.)); c += step(.9975, h(g)) * h(g + 3.) * .35 * night * smoothstep(.04, .2, d.y); }
  float hz = 1. - smoothstep(-.01, .12, d.y); c = mix(c, low, hz * hz * .85); if (env > .5) c = mix(c, ground, smoothstep(.0, -.12, d.y)); gl_FragColor = vec4(min(c, vec3(120.)), 1.); }` });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat); dome.frustumCulled = false; dome.renderOrder = -5;
  const sc = new THREE.Scene(), d2 = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 24), mat); sc.add(d2); u.env.value = 1;
  for (const [x, y, z, w, hh, k] of glints) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); sc.add(m); }
  const gen = new THREE.PMREMGenerator(renderer), rt = gen.fromScene(sc, 0.01, 0.1, 100); u.env.value = 0; gen.dispose(); sc.traverse((o) => { if (o !== d2 && o.geometry) { o.geometry.dispose(); o.material.dispose(); } }); d2.geometry.dispose();
  return { dome, dir, env: rt.texture, dispose() { rt.dispose(); mat.dispose(); dome.geometry.dispose(); } };
}
