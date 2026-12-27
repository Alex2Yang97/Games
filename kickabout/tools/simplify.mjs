// 减面：python 雕出的密网格 → 指定三角形数。用 three 自带的 meshopt。由 player.py 调用
import fs from 'node:fs';
import { MeshoptSimplifier as S } from '../node_modules/three/examples/jsm/libs/meshopt_simplifier.module.js';
await S.ready; const dir = process.argv[2], jobs = JSON.parse(fs.readFileSync(dir + '/jobs.json')), f = (n, T) => { const b = fs.readFileSync(`${dir}/${n}`); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
for (const j of jobs) { const P = f(j.name + '.p', Float32Array), N = f(j.name + '.n', Float32Array), I = f(j.name + '.i', Uint32Array); j.out.forEach((n, l) => { let r = new Uint32Array(); if (n) { r = S.simplifyWithAttributes(I, P, 3, N, 3, [j.w, j.w, j.w], null, Math.min(I.length, n * 3), 1, [])[0]; if (r.length > n * 5) r = S.simplify(I, P, 3, n * 3, 1, ['Prune'])[0]; if (r.length < n * 1.5) r = S.simplifySloppy(I, P, 3, null, n * 3, 1)[0]; // 全被剪掉了：改用体素合并
     if (l === 2 && r.length > n * 5) r = S.simplifySloppy(I, P, 3, null, n * 3, 1)[0]; } fs.writeFileSync(`${dir}/${j.name}.o${l}`, Buffer.from(r.buffer, r.byteOffset, r.byteLength)); }); }
