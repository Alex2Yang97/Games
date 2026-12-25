import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { EN, L, nth, setLang } from '../public/js/i18n.js';
import { CHARS } from '../public/js/sim/fighters.js';
import { STAGES } from '../public/js/sim/stages.js';
const read = (f) => fs.readFileSync(new URL('../public/' + f, import.meta.url), 'utf8'), han = /[\u4e00-\u9fff]/;
test('界面上的每句中文都有英文，填空一致', () => {
  const need = new Set([...STAGES.map((s) => s.name), ...CHARS.flatMap((c) => [c.name, c.title, c.style, ...[...c.skills, c.ult].flatMap((s) => [s.name, s.desc])])]);
  for (const f of ['js/pad.js', 'js/host/main.js']) for (const m of read(f).replace(/^\s*\/\/.*$|\s\/\/ .*$|\/\*.*?\*\//gm, '').matchAll(/'([^'\n]*)'|`([^`]*)`/g)) { const s = m[1] ?? m[2]; if (!han.test(s)) continue; if (m[1] !== undefined) need.add(s); else for (const q of s.matchAll(/'([^']*)'/g)) if (han.test(q[1])) need.add(q[1]); if (m[2] !== undefined) assert.ok(!han.test(s.replace(/\$\{[^}]*\}/g, '')), `${f} 有没包 L() 的文字：${s}`); }
  for (const f of ['host.html', 'pad.html']) { const s = read(f); for (const m of s.matchAll(/<[^>]*?(data-l)?>([^<>]*[\u4e00-\u9fff][^<>]*)</g)) { assert.ok(m[1], `${f} 漏标 data-l：${m[2]}`); need.add(m[2]); } for (const m of s.matchAll(/(?:placeholder|aria-label)="([^"]*)"( data-la)?/g)) if (han.test(m[1])) { assert.ok(m[2], m[1]); need.add(m[1]); } }
  assert.deepEqual([...need].filter((s) => !EN[s]), []); assert.deepEqual(Object.keys(EN).filter((s) => !need.has(s)), []);
  const blanks = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1].replace('nth', 'n')).sort().join(); for (const [z, e] of Object.entries(EN)) { assert.equal(blanks(z), blanks(e), z); assert.ok(!han.test(e), e); }
});
test('切换语言', () => { setLang('en'); assert.equal(L('第 {n} 名', { n: 2, nth: nth(2) }), '2nd place'); assert.equal(L('{name} 获胜', { name: '$&' }), '$& wins'); setLang('zh'); assert.equal(L('{n} 分钟', { n: 3 }), '3 分钟'); });
