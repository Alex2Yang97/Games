// 预先做好的模型文件：每个都在、索引不越界、三级细节越远越省、尺寸和物理用的一致。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parse } from '../public/js/render/models.js';
import { CAR_MODELS } from '../public/js/render/cars.js';
import { PEOPLE_MODELS } from '../public/js/render/people.js';
import { PROP_MODELS } from '../public/js/render/props.js';
import { ROOM_MODELS } from '../public/js/render/rooms.js';
import { LIFE_MODELS } from '../public/js/render/life.js';
import { makeLook } from '../public/js/render/looks.js';
import { rng } from '../public/js/sim/rng.js';
import { CARS } from '../public/js/sim/cars.js';

const dir = new URL('../public/models/', import.meta.url), load = (k) => { const b = fs.readFileSync(new URL(k + '.bin', dir)); return parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const all = [...CAR_MODELS, ...PEOPLE_MODELS, ...PROP_MODELS, ...ROOM_MODELS, ...LIFE_MODELS], M = Object.fromEntries(all.map((k) => [k, load(k)]));
const span = (m, a) => { let lo = 1e9, hi = -1e9; const { pos } = m.arr; for (let i = a; i < pos.a.length; i += 4) { lo = Math.min(lo, pos.a[i]); hi = Math.max(hi, pos.a[i]); } return [lo * m.meta.scale, hi * m.meta.scale]; };
test('游戏用到的模型都在，没有多余的文件', () => { assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.bin')).map((f) => f.slice(0, -4)).sort(), [...all].sort()); });
test('索引不越界，三级细节越远三角形越少', () => {
  for (const [k, m] of Object.entries(M)) { const n = m.arr.pos.a.length / 4, { seg } = m.meta; assert.equal(seg.length, 3, k); let end = 0; for (const [a, o, t] of seg) { assert.equal(a, end, k); assert.equal((o + t) % 3, 0, k); end = a + o + t; } assert.equal(end, m.arr.idx.a.length, k); for (const i of m.arr.idx.a) if (i >= n) assert.fail(`${k} 索引 ${i} 越界`); const c = seg.map((s) => s[1] + s[2]); assert.ok(c[0] >= c[1] && c[1] >= c[2], `${k} ${c}`); assert.ok(c[2] <= 4000 * 3, `${k} 最远一级太重：${c[2] / 3}`); }
});
test('车的模型和碰撞用的尺寸对得上', () => {
  for (const [k, c] of Object.entries(CARS)) { const m = M[k]; if (!m || !c.wb) continue; const z = span(m, 2), y = span(m, 1), x = span(m, 0); assert.ok(Math.abs(z[1] - z[0] - c.L) < 0.45, `${k} 长 ${z}`); assert.ok(x[1] - x[0] > c.W * 0.95 && x[1] - x[0] < c.W + 0.75, `${k} 宽 ${x}`); assert.ok(y[0] > 0 && y[1] - c.H > -0.2 && y[1] - c.H < (c.police ? 0.7 : 0.4), `${k} 高 ${y}`); }
});
test('人物的骨骼和分区编号有效，每种外观都有对应造型', () => {
  for (const k of PEOPLE_MODELS) { const a = M[k].arr.mat.a; for (let i = 0; i < a.length; i += 4) if (a[i] > 12 || (a[i + 2] & 15) > 12 || a[i + 2] >> 4 > 12) assert.fail(`${k} 顶点 ${i / 4}`); }
  const r = rng(7); for (const kind of ['', '', '', 'cop', 'gang', 'player']) for (let i = 0; i < 60; i++) { const l = makeLook(r, kind); assert.ok(M['p_' + l.m], l.m); assert.equal(l.c.length, 6); for (const c of l.c) assert.ok(c.length === 3 && c.every(Number.isFinite), l.m); }
});
test('街道设施的材质表完整', () => { for (const k of PROP_MODELS) { const { mat } = M[k].arr, T = M[k].meta.tab; for (let i = 0; i < mat.a.length; i += 4) if (T[mat.a[i]]?.length !== 7) assert.fail(`${k} 材质 ${mat.a[i]}`); } });
test('露出来的手和前臂只跟着手臂动', () => { for (const k of PEOPLE_MODELS) { if (/pistol|rifle/.test(k)) continue; const { pos, mat } = M[k].arr, s = M[k].meta.scale; let n = 0, bad = 0; for (let i = 0; i < pos.a.length; i += 4) { const x = Math.abs(pos.a[i] * s), y = pos.a[i + 1] * s; if (x > 0.215 && y > 0.74 && y < 0.9 && mat.a[i] === 0) { n++; if (![4, 6].includes(mat.a[i + 2] >> 4)) bad++; } } assert.ok(bad < n * 0.02, `${k} ${bad}/${n}`); } });
