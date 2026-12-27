import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const buf = fs.readFileSync(new URL('../public/models/hair.bin', import.meta.url)), n = buf.readUInt32LE(0), { step, heads } = JSON.parse(buf.subarray(4, 4 + n).toString()), T = { i2: Int16Array, i1: Int8Array, u1: Uint8Array, u2: Uint16Array, u4: Uint32Array };
const get = ([t, o, c]) => new T[t](buf.buffer.slice(buf.byteOffset + 4 + n + o, buf.byteOffset + 4 + n + o + c * T[t].BYTES_PER_ELEMENT));
test('八种头型都有发片，顶点编号不越界，发片都长在头附近、不挡脸', () => {
  assert.equal(Object.keys(heads).length, 8);
  for (const [k, H] of Object.entries(heads)) {
    const rows = get(H.rows), p = get(H.pos), idx = get(H.idx), N = p.length / 4; assert.equal(rows.length, H.cards); assert.equal(rows.reduce((a, r) => a + r * 2, 0), N, k); assert.ok(N <= (idx instanceof Uint32Array ? 2 ** 32 : 65536), k + ' 顶点太多，编号装不下'); assert.equal(idx.reduce((a, i) => Math.max(a, i), 0), N - 1, k); assert.equal(get(H.bone).length, H.cards * 4);
    let face = 0; for (let i = 0; i < N; i++) { const [x, y, z] = [p[i * 4] * step, p[i * 4 + 1] * step, p[i * 4 + 2] * step]; assert.ok(Math.hypot(x, z) < 0.22 && y > 1.38 && y < 1.86, `${k} ${x} ${y} ${z}`); if (y < 1.70 && y > 1.55 && z > 0.06 && Math.abs(x) < 0.05) face++; } assert.equal(face, 0, k + ' 头发挡住了脸');
  }
});
