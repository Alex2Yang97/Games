// 素材加载：网页图片贴图和自定义的紧凑网格包（见 tools 说明：JSON 头 + 量化顶点）
import * as THREE from 'three';
const FRESH = { cache: 'no-cache' }; // 每次都问一下服务器有没有新版，没变就用本地缓存
const cache = new Map(); let aniso = 4; export const setAniso = (v) => { aniso = v; };
export function tex(name, { srgb = false, repeat = true } = {}) {
  const key = name + srgb + repeat; if (!cache.has(key)) cache.set(key, (async () => {
    const r = await fetch(`assets/${name}.webp`, FRESH); if (!r.ok) throw new Error('缺少素材 ' + name); const bmp = await createImageBitmap(await r.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const t = new THREE.Texture(bmp); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return t;
  })()); return cache.get(key);
}
export function mesh(name) { // 返回 { 部件名: [各级细节的几何体] }
  const key = name + '.bin'; if (!cache.has(key)) cache.set(key, (async () => {
    const buf = await (await fetch(`assets/${name}.bin`, FRESH)).arrayBuffer(), hl = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), base = 4 + hl, out = {};
    for (const p of head.parts) {
      const q = new Uint16Array(buf, base + p.pos, p.n * 4), P = new Float32Array(p.n * 3), AO = new Float32Array(p.n); for (let i = 0; i < p.n; i++) { for (let k = 0; k < 3; k++) P[i * 3 + k] = p.lo[k] + (q[i * 4 + k] / 65535) * p.sz[k]; AO[i] = q[i * 4 + 3] / 65535; }
      const pos = new THREE.BufferAttribute(P, 3), nor = new THREE.BufferAttribute(new Int8Array(buf, base + p.nor, p.n * 4), 4, true), ao = new THREE.BufferAttribute(AO, 1), uv = new THREE.BufferAttribute(p.uv !== undefined ? new Float32Array(buf, base + p.uv, p.n * 2) : new Float32Array(p.n * 2), 2);
      out[p.name] = p.lods.map(([o, n, b]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', pos); g.setAttribute('normal', nor); g.setAttribute('ao', ao); g.setAttribute('uv', uv); g.setIndex(new THREE.BufferAttribute(b === 4 ? new Uint32Array(buf, base + o, n) : new Uint16Array(buf, base + o, n), 1)); g.computeBoundingSphere(); return g; });
    }
    out.meta = head; return out;
  })()); return cache.get(key);
}
