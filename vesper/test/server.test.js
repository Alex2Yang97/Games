import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { server } from '../server.js';

const get = (port, path, opt = {}) => new Promise((ok, no) => { const q = http.request({ port, path, host: '127.0.0.1', ...opt }, (r) => { let b = ''; r.on('data', (d) => (b += d)); r.on('end', () => ok({ code: r.statusCode, body: b, head: r.headers })); }); q.on('error', no); q.end(); });
test('只发公开目录里的文件', async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const p = server.address().port;
  try {
    const home = await get(p, '/'); assert.equal(home.code, 200); assert.match(home.body, /js\/game\/main\.js/); assert.equal((await get(p, '/', { headers: { 'if-none-match': home.head.etag } })).code, 304);
    assert.equal((await get(p, '/three/three.module.js')).code, 200); assert.equal((await get(p, '/js/render/worker.js')).head['content-type'], 'text/javascript; charset=utf-8');
    for (const x of ['/../server.js', '/%2e%2e/server.js', '/..%2fpackage.json', '/three/../../../package.json', '/nope.js', '/%zz']) assert.ok((await get(p, x)).code >= 400, x); assert.equal((await get(p, '/', { method: 'POST' })).code, 405);
  } finally { server.close(); server.closeAllConnections?.(); }
});
