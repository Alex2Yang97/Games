import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { EN, L, setLang } from '../public/js/game/i18n.js';

const read = (f) => fs.readFileSync(new URL('../public/' + f, import.meta.url), 'utf8'), han = /[\u4e00-\u9fff]/;
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\/|(^|[\s;{}(),])\/\/ .*$/gm, '$1'), FILES = ['js/game/main.js', 'js/game/ui.js', 'js/game/map.js', 'js/game/input.js', 'js/game/view.js', 'js/sim/missions.js', 'js/sim/game.js', 'js/sim/actor.js', 'js/sim/police.js', 'js/sim/story.js', 'js/sim/street.js', 'js/sim/cine.js', 'js/sim/foes.js', 'js/game/audio.js', 'js/game/phone.js', 'js/sim/indoor.js', 'js/sim/homes.js', 'js/sim/jobs.js', 'js/sim/life.js', 'js/sim/free.js', 'js/sim/social.js', 'js/sim/peds.js'];
test('界面和剧情里的每句中文都有英文，填空一致', () => {
  const need = new Set(); for (const m of read('index.html').matchAll(/data-l="([^"]*)"/g)) need.add(m[1]);
  for (const f of FILES) for (const m of strip(read(f)).matchAll(/(zh: )?'((?:[^'\\\n]|\\.)*)'/g)) if (!m[1] && han.test(m[2])) need.add(m[2]);
  need.delete('中文'); // 语言选项自己的名字，两种语言下都这样写
  assert.deepEqual([...need].filter((s) => !(s in EN)), [], '缺英文'); assert.deepEqual(Object.keys(EN).filter((s) => !need.has(s)), [], '多余的英文');
  const blanks = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(); for (const [z, e] of Object.entries(EN)) { assert.equal(blanks(z), blanks(e), z); assert.ok(e && !han.test(e), z); }
});
test('切换语言', () => { setLang('en'); assert.equal(L('第 {n} 名', { n: 2 }), 'Position 2'); setLang('zh'); assert.equal(L('第 {n} 名', { n: 2 }), '第 2 名'); });
