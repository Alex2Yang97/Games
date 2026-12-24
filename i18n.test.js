const test = require('node:test'), A = require('node:assert'), fs = require('fs'), path = require('path');
const { ZH, L, fromServer, setLang } = require('./public/i18n.js');
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const blanks = (s) => (s.match(/\{\w+\}/g) || []).sort().join();

test('every phrase in the app has Chinese', () => {
  const app = read('public/app.js'), used = new Set(require('./engine').HANDS);
  for (const m of app.matchAll(/\bL\(([^;]*?)\)/g)) for (const q of m[1].split(', {')[0].matchAll(/'((?:[^'\\])*)'|"([^"]*)"/g)) { const s = q[1] ?? q[2]; if (/[A-Za-z]{2}/.test(s) && !/^(zh|en|join)$/.test(s)) used.add(s); }
  for (const list of [/const SAYINGS = \[(.*?)\];/, /const STREET = \{(.*?)\};/]) for (const q of app.match(list)[1].matchAll(/'([^']*)'/g)) used.add(q[1]);
  for (const q of read('public/art.js').matchAll(/\{ n: '(\w+)'/g)) used.add(q[1]);
  A.ok(used.size > 120, 'found ' + used.size);
  A.deepEqual([...used].filter((s) => !ZH[s]), []);
});
test('every server message comes out in Chinese', () => {
  setLang('zh');
  const src = read('engine.js') + read('server.js'), msgs = [];
  for (const m of src.matchAll(/need\([^\n]*?, (?:'([^'\n]*)'|"([^"\n]*)"|`([^`\n]*)`)\);/g)) msgs.push(m[1] ?? m[2] ?? m[3]);
  A.ok(msgs.length > 35, 'found ' + msgs.length);
  for (const m of msgs) { const s = m.replace(/\$\{[^}]*\}/g, '7'); A.match(fromServer(s), /[\u4e00-\u9fff]/, s); }
  A.equal(fromServer('Small blind must be a whole number from 1 to 1,000,000'), '小盲必须是 1 到 1,000,000 之间的整数');
  setLang('en'); A.equal(L('Hand {n}', { n: 3 }), 'Hand 3');
});
test('translations keep every blank', () => { for (const k in ZH) A.equal(blanks(ZH[k]), blanks(k), k); });
