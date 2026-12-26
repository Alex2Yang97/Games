import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { EN, L, nth, setLang } from '../public/js/i18n.js';
import { COLOR_NAMES, TEAMS, MODES } from '../public/js/shared.js';
import { MAPS } from '../public/js/sim/maps.js';
import { EVENTS } from '../public/js/sim/mine.js';
import { ORES } from '../public/js/sim/ores.js';

const read = (f) => fs.readFileSync(new URL('../public/' + f, import.meta.url), 'utf8'), han = /[\u4e00-\u9fff]/;
test('界面上的每句中文都有英文，没有多余条目，填空一致', () => {
  const need = new Set([...COLOR_NAMES, ...TEAMS.map((t) => t.name), ...MODES.flatMap((s) => [s.name, s.desc]), ...MAPS.map((m) => m.name), ...Object.values(EVENTS), ...Object.values(ORES).map((o) => o.name)]);
  for (const f of ['js/pad.js', 'js/host/main.js']) {
    const code = read(f).replace(/^\s*\/\/.*$|\s\/\/ .*$|\/\*.*?\*\//gm, '');
    for (const m of code.matchAll(/'([^'\n]*)'/g)) if (han.test(m[1])) need.add(m[1]);
    for (const m of code.matchAll(/`([^`]*)`/g)) assert.ok(!han.test(m[1].replace(/\$\{[^}]*\}/g, '')), `${f} 有没包 L() 的文字：${m[1]}`);
  }
  for (const f of ['host.html', 'pad.html']) {
    const s = read(f);
    for (const m of s.matchAll(/<[^>]*?(data-l)?>([^<>]*[\u4e00-\u9fff][^<>]*)</g)) { assert.ok(m[1], `${f} 漏标 data-l：${m[2]}`); need.add(m[2]); }
    for (const m of s.matchAll(/(?:placeholder|aria-label)="([^"]*)"( data-la)?/g)) if (han.test(m[1])) { assert.ok(m[2], m[1]); need.add(m[1]); }
  }
  assert.deepEqual([...need].filter((s) => !EN[s]), []); assert.deepEqual(Object.keys(EN).filter((s) => !need.has(s)), []);
  const blanks = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1].replace('nth', 'n')).sort().join();
  for (const [z, e] of Object.entries(EN)) { assert.equal(blanks(z), blanks(e), z); assert.ok(!han.test(e), e); }
});
test('切换语言', () => { setLang('en'); assert.equal(L('第 {n} 名', { n: 2, nth: nth(2) }), '2nd place'); assert.equal(L('{name} 获胜', { name: '$&' }), '$& wins'); setLang('zh'); assert.equal(L('第 {n} 关', { n: 3 }), '第 3 关'); });
