// 名牌不能盖住别的真人
import test from 'node:test'; import assert from 'node:assert/strict'; import { placeTags } from '../public/js/host/tags.js';
const man = (x, foot) => ({ x, top: foot - 70, foot, tag: true, human: true }), W = 100, H = 40, hit = (b, m) => Math.abs(b.x - m.x) < (b.w + 35) / 2 && b.y + b.h / 2 > m.top && b.y - b.h / 2 < m.foot;
test('没人挡着时名牌在头顶', () => { const b = placeTags([man(500, 500)], W, H, []); assert.equal(b[0].x, 500); assert.ok(b[0].y < 430); });
test('会盖住身后的人时换个位置', () => { const men = [man(500, 500), man(500, 440)], b = placeTags(men, W, H, []); assert.ok(!hit(b[0], men[1]) && !hit(b[1], men[0])); });
test('前后微动时名牌不来回跳', () => { const spot = []; let n = 0, last; for (let k = 0; k < 200; k++) { placeTags([man(500, 500), man(500, 396 + Math.sin(k) * 2)], W, H, spot); if (last !== undefined && last !== spot[0]) n++; last = spot[0]; } assert.ok(n <= 1, `跳了 ${n} 次`); });
test('8 个人随机站位：被别人名牌盖住的极少', () => { let s = 3, bad = 0, old = 0, n = 0; const R = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let k = 0; k < 300; k++) { const men = Array.from({ length: 8 }, () => man(200 + R() * 1500, 300 + R() * 650)); placeTags(men, W, H, []).forEach((b, i) => men.forEach((m, j) => { if (i === j) return; n++; bad += hit(b, m); old += hit({ x: men[i].x, y: men[i].top - H * 0.75, w: W, h: H }, m); })); } assert.ok(bad < old * 0.25, `${bad}/${old}`); });
