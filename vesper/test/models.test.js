// 预先做好的模型文件：每个都在、索引不越界、三级细节越远越省、尺寸和物理用的一致。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parse } from '../public/js/render/models.js';
import { CAR_MODELS } from '../public/js/render/cars.js';
import { PEOPLE_MODELS } from '../public/js/render/people.js';
import { PROP_MODELS, FIT_MODELS, SHEETS } from '../public/js/render/props.js';
import { ROOM_MODELS } from '../public/js/render/rooms.js';
import { T, roomNames } from '../public/js/render/tex.js';
import { LIFE_MODELS } from '../public/js/render/life.js';
import { TREE_MODELS } from '../public/js/render/nature.js';
import { makeLook, castLook, playerLook } from '../public/js/render/looks.js';
import { HEADS, BODIES } from '../public/js/render/roster.js';
import { OUTFITS } from '../public/js/sim/indoor.js';
import { rng } from '../public/js/sim/rng.js';
import { CARS } from '../public/js/sim/cars.js';

const dir = new URL('../public/models/', import.meta.url), load = (k) => { const b = fs.readFileSync(new URL(k + '.bin', dir)); return parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const all = [...CAR_MODELS, ...PEOPLE_MODELS, ...PROP_MODELS, ...ROOM_MODELS, ...LIFE_MODELS, ...FIT_MODELS], M = Object.fromEntries(all.map((k) => [k, load(k)]));
const span = (m, a) => { let lo = 1e9, hi = -1e9; const { pos } = m.arr; for (let i = a; i < pos.a.length; i += 4) { lo = Math.min(lo, pos.a[i]); hi = Math.max(hi, pos.a[i]); } return [lo * m.meta.scale, hi * m.meta.scale]; };
test('游戏用到的模型都在，没有多余的文件', () => { assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.bin')).map((f) => f.slice(0, -4)).sort(), [...all, ...TREE_MODELS].sort()); });
test('索引不越界，三级细节越远三角形越少', () => {
  for (const [k, m] of Object.entries(M)) { const n = m.arr.pos.a.length / 4, { seg } = m.meta; assert.equal(seg.length, 3, k); let end = 0; for (const [a, o, t] of seg) { assert.equal(a, end, k); assert.equal((o + t) % 3, 0, k); end = a + o + t; } assert.equal(end, m.arr.idx.a.length, k); for (const i of m.arr.idx.a) if (i >= n) assert.fail(`${k} 索引 ${i} 越界`); const c = seg.map((s) => s[1] + s[2]); assert.ok(c[0] >= c[1] && c[1] >= c[2], `${k} ${c}`); assert.ok(c[2] <= 4000 * 3, `${k} 最远一级太重：${c[2] / 3}`); }
});
test('车的模型和碰撞用的尺寸对得上', () => {
  for (const [k, c] of Object.entries(CARS)) { const m = M[k]; if (!m || !c.wb) continue; const z = span(m, 2), y = span(m, 1), x = span(m, 0); assert.ok(Math.abs(z[1] - z[0] - c.L) < 0.45, `${k} 长 ${z}`); assert.ok(x[1] - x[0] > c.W * 0.95 && x[1] - x[0] < c.W + 0.75, `${k} 宽 ${x}`); assert.ok(y[0] > 0 && y[1] - c.H > -0.2 && y[1] - c.H < (c.police ? 0.7 : 0.4), `${k} 高 ${y}`); }
});
test('人物的骨骼和分区编号有效，每种外观都有对应造型', () => {
  for (const k of PEOPLE_MODELS) { const a = M[k].arr.mat.a; for (let i = 0; i < a.length; i += 4) if (a[i] > 14 || (a[i + 2] & 15) > 12 || a[i + 2] >> 4 > 12) assert.fail(`${k} 顶点 ${i / 4}`); }
  const r = rng(7), ok = (l, w) => { const h = M['p_h_' + l.hd], b = M['p_b_' + l.m]; assert.ok(h && b, `${w} ${l.hd}/${l.m}`); assert.equal(h.meta.sex, b.meta.sex, `${w} 头和身体性别不一致`); assert.equal(l.male, h.meta.sex); for (const c of [l.tone, l.hair, l.top, l.pant]) assert.ok(c === null || c.length === 3 && c.every(Number.isFinite), w); return l.hd + l.m; };
  const seen = new Set(); for (let i = 0; i < 400; i++) seen.add(ok(makeLook(r, ''), '路人')); assert.ok(seen.size > 250, `路人的样子太少 ${seen.size}`); for (const k of ['cop', 'gang', 'player']) for (let i = 0; i < 60; i++) ok(makeLook(r, k), k);
  for (const n of ['莫姨', '阿柴', '白鹭', '老鲸', '海叔', '小满', '老街坊', '苇伯', '林砚', '阿飞', '罗姐', '阿禾', '灰西装', '收账人']) ok(castLook(n), n); for (const f of OUTFITS) { assert.ok(BODIES.includes(f[2]), f[0]); ok(playerLook(f[2], 0, 1, f[6], f[7]), f[0]); }
});
test('街道设施和家具的材质表完整', () => { for (const k of [...PROP_MODELS, ...ROOM_MODELS, ...FIT_MODELS]) { const { mat, uv } = M[k].arr, T = M[k].meta.tab; for (let i = 0; i < mat.a.length; i += 4) if (mat.a[i] === 255 ? !uv || mat.a[i + 2] < 1 || mat.a[i + 2] > SHEETS || mat.a[i + 3] > 2 : T[mat.a[i]]?.length !== 7) assert.fail(`${k} 材质 ${mat.a[i]}`); } });
test('树：两级细节的索引有效，越远越省，根在地面、高度对得上', () => {
  for (const k of TREE_MODELS) {
    const { arr, meta } = load(k), count = [0, 0]; for (const l of [0, 1]) for (const q of ['w', 'l']) { const p = arr[q + 'p' + l].a, i = arr[q + 'i' + l].a, n = p.length / 3; assert.equal(i.length % 3, 0, k); for (const v of i) if (v >= n) assert.fail(`${k} 索引 ${v} 越界`); for (const v of p) if (!Number.isFinite(v)) assert.fail(k); count[l] += i.length / 3; }
    assert.ok(count[1] < count[0] * 0.4, `${k} ${count}`); const y = arr.wp0.a.filter((_, i) => i % 3 === 1), hi = y.reduce((a, b) => Math.max(a, b)), lo = y.reduce((a, b) => Math.min(a, b)); assert.ok(lo < 0.1 && hi > meta.h * 0.5 && hi < meta.h * 1.05, `${k} ${lo} ${hi}`);
  }
});
test('露出来的手和前臂只跟着手臂动', () => { for (const k of PEOPLE_MODELS) { if (!k.startsWith('p_b_')) continue; const { pos, mat, wt } = M[k].arr, s = M[k].meta.scale; let n = 0, bad = 0; for (let i = 0; i < pos.a.length; i += 4) { const x = Math.abs(pos.a[i] * s), y = pos.a[i + 1] * s; if (x > 0.215 && y > 0.72 && y < 0.88 && mat.a[i] === 2) { n++; const w = mat.a[i + 3] / 255, v = wt.a[i + 1] / 255, arm = (b) => ([3, 4, 5, 6].includes(b) ? 1 : 0); if ((1 - w - v) * arm(mat.a[i + 2] & 15) + w * arm(mat.a[i + 2] >> 4) + v * arm(wt.a[i]) < 0.9) bad++; } } assert.ok(bad < n * 0.02, `${k} ${bad}/${n}`); } });
test('人物：每个头和身体的压缩贴图都在，逐级缩小，头和身体的脖子接得上', () => {
  const at = new URL('../public/cast/', import.meta.url).pathname, need = new Set([...HEADS.map((h) => 'h_' + h[0]), ...BODIES.map((k) => 'b_' + k), 'gear']), size = {};
  assert.deepEqual(fs.readdirSync(at).filter((f) => f.endsWith('.bin')).map((f) => f.slice(0, -4)).sort(), [...need].sort());
  for (const k of need) { const b = fs.readFileSync(at + k + '.bin'), n = b.readUInt32LE(0), h = JSON.parse(b.subarray(4, 4 + n)); if (k[0] === 'h') assert.equal('o' in h, !!(HEADS.find((q) => 'h_' + q[0] === k)[1] & 1), k); for (const m in h) { const id = (k[0] === 'b' ? 'b' : 'h') + m, s = h[m].b + h[m].m.map((q) => q[0]).join(); size[id] ||= s; assert.equal(s, size[id], `${k} ${m} 尺寸不一致`); const [bw] = h[m].b.split('x').map(Number); for (const [w, hh, o, l] of h[m].m) { assert.equal(l, Math.ceil(w / bw) * Math.ceil(hh / bw) * 16); assert.ok(4 + n + o + l <= b.length); } assert.ok(fs.existsSync(`${at}lo/${k}_${m}.webp`), k + m); } }
  // 脖子续进领口：每个头最低要到锁骨以下，且最低处只跟着胸口动
  for (const [k, f] of HEADS) { if (k === 'ma18') continue; const { pos, mat, wt } = M['p_h_' + k].arr, s = M['p_h_' + k].meta.scale; let lo = 9, at2 = 0; for (let i = 0; i < pos.a.length; i += 4) if (mat.a[i] === 0 && pos.a[i + 1] * s < lo) { lo = pos.a[i + 1] * s; at2 = i; } assert.ok(lo < 1.46, `${k} ${lo}`); assert.ok((mat.a[at2 + 2] & 15) === 1, k + f); }
});
test('贴图齐全：人物、地面、扫描件和枝叶都在，没有多余的文件', () => {
  const need = [...Object.values(T).map((i) => 's_' + i), ...Array.from({ length: SHEETS }, (_, i) => 'x_' + i)].flatMap((k) => [k + '_a.webp', k + '_b.webp']).concat(roomNames.flat().flatMap((k) => [k + '_a.webp', k + '_d.webp']));
  assert.deepEqual(fs.readdirSync(new URL('../public/textures/', import.meta.url)).filter((f) => f.endsWith('.webp')).sort(), [...need, ...['oak', 'palm', 'meadow'].map((k) => `leaf_${k}.webp`), ...TREE_MODELS.flatMap((k) => [k + '_c.webp', k + '_n.webp'])].sort());
});
