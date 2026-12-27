// 人物贴图：tools/cast.py 压好的 ASTC（显卡直接能读，载入快、省显存），每个头、每个身体一个文件；不支持 ASTC 的显卡改用小号 webp。
import * as THREE from 'three';
import { HEADS, BODIES } from './roster.js';

const FMT = { '5x5': [THREE.RGBA_ASTC_5x5_Format, 5], '6x6': [THREE.RGBA_ASTC_6x6_Format, 6], '8x8': [THREE.RGBA_ASTC_8x8_Format, 8] };
const get = async (k) => { const r = await fetch(`cast/${k}`); if (!r.ok) throw new Error(`缺少贴图 ${k}`); return r; };
const open = (b) => { const n = new DataView(b).getUint32(0, true); return { b, o: 4 + n, h: JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))) }; };
export const OPS = HEADS.filter((h) => h[1] & 1).map((h) => h[0]); // 有发片的头
const SETS = { hc: ['c', () => [...HEADS.map((h) => 'h_' + h[0]), 'gear'], 1], hn: ['n', () => [...HEADS.map((h) => 'h_' + h[0]), 'gear'], 0], op: ['o', () => OPS.map((k) => 'h_' + k), 1], bc: ['c', () => BODIES.map((k) => 'b_' + k), 1], bn: ['n', () => BODIES.map((k) => 'b_' + k), 0] };
const dress = (t, srgb, r, ani) => { t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = Math.min(ani, r.capabilities.getMaxAnisotropy()); t.generateMipmaps = false; t.needsUpdate = true; return t; };
export async function loadCast(r) {
  const small = (navigator.deviceMemory || 8) < 8 ? 1 : 0, out = {};
  if (!r.extensions.has('WEBGL_compressed_texture_astc')) { for (const k in SETS) out[k] = await plain(r, ...SETS[k], small); return out; }
  const files = {}, all = [...new Set(Object.values(SETS).flatMap((s) => s[1]()))]; await Promise.all(all.map(async (k) => { files[k] = open(await (await get(k + '.bin')).arrayBuffer()); }));
  for (const s in SETS) { const [m, names, srgb] = SETS[s], L = names(), H = files[L[0]].h[m], lv = H.m.slice(small), mips = lv.map(([w, h, , n], i) => { const d = new Uint8Array(n * L.length); L.forEach((k, j) => { const f = files[k], q = f.h[m].m[i + small]; d.set(new Uint8Array(f.b, f.o + q[2], q[3]), n * j); }); return { data: d, width: w, height: h }; });
    const t = dress(new THREE.CompressedArrayTexture(mips, lv[0][0], lv[0][1], L.length, FMT[H.b][0], THREE.UnsignedByteType), srgb, r, 4); r.initTexture(t); for (const q of t.mipmaps) q.data = null; out[s] = t; }
  return out;
}
// 小号 webp：解码后逐层直接传给显卡（透明通道里存的是别的数据，经过 2D 画布会把颜色弄坏），缩小图由显卡现算
async function plain(r, m, names, srgb, small) {
  const L = names(), S = (m === 'c' ? 1024 : 512) >> small, gl = r.getContext(), t = new THREE.DataArrayTexture(null, S, S, L.length); dress(t, srgb, r, 4); t.generateMipmaps = true; t.source.dataReady = false; /* 先只占位置 */ r.initTexture(t); let q = 0;
  const bind = () => r.state.bindTexture(gl.TEXTURE_2D_ARRAY, r.properties.get(t).__webglTexture);
  const one = async () => { while (q < L.length) { const i = q++, im = await createImageBitmap(await (await get(`lo/${L[i]}_${m}.webp`)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', resizeWidth: S, resizeHeight: S }); bind(); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, S, S, 1, gl.RGBA, gl.UNSIGNED_BYTE, im); im.close(); } };
  await Promise.all([one(), one(), one(), one()]); bind(); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); return t;
}
