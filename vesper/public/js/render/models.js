// 读取 tools/ 预先烘焙好的模型：一个文件里有几级细节，共用顶点，按索引分段。
import * as THREE from 'three';

const TY = { f4: Float32Array, i2: Int16Array, u2: Uint16Array, i1: Int8Array, u1: Uint8Array, u4: Uint32Array };
export function parse(buf) {
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), arr = {};
  for (const [k, [t, off, count, size]] of Object.entries(head.arr)) arr[k] = { a: new TY[t](buf, 4 + n + off, count), size }; return { meta: head.meta, arr };
}
export async function loadModels(names) {
  const o = {}; await Promise.all(names.map(async (k) => { const r = await fetch(`models/${k}.bin`); if (!r.ok) throw new Error(`缺少模型 ${k}`); o[k] = parse(await r.arrayBuffer()); })); return o;
}
// 顶点属性做成共享缓冲；每级细节各建一个几何体，只差绘制范围
export function lods(m, person) {
  const { pos, nor, mat, idx, uv, wt, hd, hw, mi } = m.arr, s = m.meta.scale, n = pos.a.length / 4, p = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) p[i * 3 + j] = pos.a[i * 4 + j] * s;
  const at = { position: new THREE.BufferAttribute(p, 3), normal: new THREE.BufferAttribute(nor.a, 4, true), aM: new THREE.BufferAttribute(mat.a, 4) }, I = new THREE.BufferAttribute(idx.a, 1);
  if (uv) at.aU = new THREE.BufferAttribute(uv.a, 2, true);
  if (person) { // 人物：第三根骨头、手指关节、表情在贴图里的位置（只有脸上的顶点有）
    if (!uv) at.aU = new THREE.BufferAttribute(new Uint16Array(n * 2).fill(200), 2, true); at.aW = new THREE.BufferAttribute(wt ? wt.a : new Uint8Array(n * 4), 4);
    const e = new Float32Array(n * 2); if (mi) for (let i = 0; i < mi.a.length; i++) e[mi.a[i] * 2] = person.face + i + 1; if (hw) for (let i = 0; i < n; i++) e[i * 2 + 1] = hw.a[i] / 255; at.aE = new THREE.BufferAttribute(e, 2); at.aH = new THREE.BufferAttribute(hd ? hd.a : new Uint8Array(n * 4), 4);
  }
  return (start, count) => { const g = new THREE.BufferGeometry(); for (const k in at) g.setAttribute(k, at[k]); g.setIndex(I); g.setDrawRange(start, count); return g; };
}
