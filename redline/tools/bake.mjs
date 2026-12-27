// 生成全部新车模型：node tools/bake.mjs [名字…]。每个模型一个进程，互不等待。
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { bake } from './sdf.mjs';
import * as C from './cars.mjs';
import * as T from './traffic.mjs';
const OUT = fileURLToPath(new URL('../public/assets/', import.meta.url)), one = process.env.ONE, B = await import('./bikes.mjs').catch((e) => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; return {}; });
const jobs = { muscle: C.muscle, rally: C.rally, offroad: C.offroad, sport: B.sport, cruiser: B.cruiser, muscle_w: () => C.wheel(0.355, 0.25, { spokes: 5, kind: 'star' }), rally_w: () => C.wheel(0.335, 0.22, { spokes: 12, kind: 'multi', rim: 0.7 }), offroad_w: () => C.wheel(0.43, 0.27, { spokes: 6, kind: 'fork', rim: 0.54, tread: 26 }), sport_w: B.sportWheel, cruiser_w: B.cruiserWheel, sedan: T.sedan, suv: T.suv, van: T.van, truck: T.truck, traffic_w: T.trafficWheel, truck_w: T.truckWheel };
if (one) { const { parts, lo, hi, h, ...meta } = jobs[one](); bake(`${OUT}${one}.bin`, parts, { lo, hi, h, ground: !one.endsWith('_w'), meta }); }
else await Promise.all((process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(jobs)).filter((k) => jobs[k]).map((k) => new Promise((r) => { const p = spawn(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, ONE: k } }); let s = ''; p.stdout.on('data', (d) => { s += d; }); p.stderr.on('data', (d) => { s += d; }); p.on('close', (c) => { console.log(s.trim()); if (c) process.exitCode = 1; r(); }); })));
