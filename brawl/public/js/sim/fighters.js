// 八位角色：数值、普通攻击、技能。时间单位都是 1/60 秒；h = 一次命中的参数：
// d 伤害，base/grow 击飞力度（grow 随对方受伤百分比增长），ang 角度，rad 朝外击飞，fx 附加效果
const H = (d, base, grow, ang, more) => ({ d, base, grow, ang, ...more });

// 普通攻击模板。sp 出手速度，re 攻击距离，pw 力量；shot 让连击变成远程
function normals({ sp = 1, re = 1, pw = 1, shot = null }) {
  const T = (t) => Math.max(2, Math.round(t / sp)), box = (a, b, x, y, r, h) => ({ a: T(a), b: T(b), x: x * re, y, r: r * (0.5 + re * 0.5), ...h, d: h.d * pw, base: h.base * (0.6 + pw * 0.4), grow: h.grow * pw });
  const mv = (anim, dur, hits, o = {}) => ({ anim, dur: T(dur), hits, ...o, link: o.link && T(o.link) });
  const m = {
    jab1: mv('jab1', 18, [box(4, 8, 1.1, 1, 0.9, H(3, 3.4, 1.2, 28))], { next: 'jab2', link: 9, lunge: 5, normal: true }),
    jab2: mv('jab2', 18, [box(4, 8, 1.15, 1, 0.9, H(3, 3.6, 1.2, 28))], { next: 'jab3', link: 9, lunge: 6, normal: true }),
    jab3: mv('jab3', 30, [box(7, 11, 1.35, 1, 1.1, H(6, 8.5, 9.5, 38))], { lunge: 8, normal: true }),
    up: mv('up', 26, [box(5, 12, 0.4, 2, 1.25, H(7, 10, 10, 84))], { normal: true }),
    down: mv('down', 27, [box(6, 11, 0, 0.45, 1.75, H(6, 7.5, 7, 58, { rad: true }))], { normal: true }),
    air: mv('air', 25, [box(4, 14, 0.45, 0.9, 1.4, H(7, 7.5, 8.5, 45, { rad: true }))], { normal: true }),
    dive: mv('dive', 32, [box(8, 15, 0.25, -0.1, 1.15, H(9, 8, 9, -76))], { normal: true }),
    heavy: mv('heavy', 32, [box(6, 11, 1.6, 1, 1.4, H(13, 10.5, 14, 38))], { charge: 45, lunge: 9 }),
  };
  if (shot) for (const [k, a] of [['jab1', 5], ['jab2', 5], ['jab3', 8]]) {
    const big = k === 'jab3'; m[k].hits = []; m[k].lunge = 0; m[k].anim = shot.anim;
    m[k].tick = (w, f, t) => { if (t === T(a)) w.shoot(f, { kind: shot.kind, x: 0.9, y: 1.05, vx: shot.v, r: big ? 0.42 : 0.3, life: shot.life, big, h: H((big ? 5 : 2.5) * (shot.d || 1), big ? 7.5 : 3, big ? 8 : 1, big ? 38 : 25) }); };
  }
  return m;
}
const reach = (f, x) => f.x + f.dir * x;

export const CHARS = [
  {
    id: 'blaze', name: '烈', title: '炎刃剑士', tone: '#ff6a2b', style: '均衡', speed: 10.6, jump: 20, weight: 1, size: 1, kit: normals({ re: 1.18, pw: 1.08 }),
    skills: [
      { name: '炎月斩', desc: '挥出贯穿敌人的火焰剑气', cd: 3.5, ai: [2, 11, 1.6], anim: 'swing', dur: 28, tick: (w, f, t) => { if (t === 10) w.shoot(f, { kind: 'wave', x: 1.2, y: 1, vx: 18, r: 0.95, life: 46, pierce: true, h: H(11, 9, 11, 36, { fx: 'burn' }) }); } },
      { name: '升炎', desc: '旋转升空连斩，也能用来回场', cd: 5, ai: [0, 1.8, 2.6], rise: true, anim: 'rise', dur: 36, hits: [{ a: 5, b: 22, x: 0.4, y: 1.2, r: 1.4, re: 5, ...H(2.2, 9, 0, 80, { fix: true }) }, { a: 24, b: 28, x: 0.5, y: 1.5, r: 1.6, ...H(8, 10.5, 12, 62, { fx: 'burn' }) }], tick: (w, f, t) => { if (t === 5) { f.vy = 22; f.vx = f.dir * 6; f.air(); } if (t < 26) w.fx('flame', f, { y: 1 }); } },
    ],
    ult: { name: '炎龙天舞', desc: '火龙横扫全场，末端爆炸', ai: [2, 14, 5], anim: 'swing', dur: 44, safe: true, tick: (w, f, t) => { if (t === 12) w.shoot(f, { kind: 'dragon', x: 1.5, y: 1.4, vx: 15, r: 1.9, life: 92, pierce: true, ghost: true, re: 8, wave: 2.2, drag: true, h: H(3, 5, 0, 30, { fix: true, fx: 'burn' }), boom: { r: 4.6, h: H(16, 15, 17, 42, { rad: true, fx: 'burn' }) } }); } },
  },
  {
    id: 'frost', name: '霜', title: '冰晶术士', tone: '#6fd6ff', style: '控制', speed: 9.4, jump: 19.5, weight: 0.95, size: 0.95, kit: normals({ re: 1.05, pw: 0.9, shot: { kind: 'bolt', v: 19, life: 24, anim: 'cast' } }),
    skills: [
      { name: '冰凌连射', desc: '三枚冰锥，减速；连中三枚冻结', cd: 3.2, ai: [2, 10, 2], anim: 'cast', dur: 30, tick: (w, f, t) => { const k = [8, 13, 18].indexOf(t); if (k >= 0) w.shoot(f, { kind: 'shard', x: 0.9, y: 0.9 + k * 0.3, vx: 23, vy: (k - 1) * 1.6, r: 0.36, life: 40, h: H(3.4, 3, 2, 25, { fx: 'chill' }) }); } },
      { name: '冰霜新星', desc: '冻结身边所有人；空中释放会上浮', cd: 8, ai: [0, 2.8, 2.4], rise: true, anim: 'burst', dur: 32, tick: (w, f, t) => { if (t === 3 && !f.ground) { f.vy = 17; } if (t === 13) w.blast(f, f.x, f.y + 0.9, 3.4, H(7, 3, 2, 70, { rad: true, fx: 'freeze' }), 'nova'); } },
    ],
    ult: { name: '绝对零度', desc: '暴风雪跟随自己，最后冰爆冻结', ai: [0, 5, 4], anim: 'burst', dur: 30, safe: true, tick: (w, f, t) => { if (t === 12) w.zone(f, 'blizzard', f.x, f.y + 1, 210, { r: 6.2 }, (w, z) => { if (!f.out && f.respawn <= 0) { z.x += (f.x - z.x) * 0.12; z.y += (f.y + 1 - z.y) * 0.12; } if (z.t % 15 === 0) w.blast(f, z.x, z.y, z.r, H(2.6, 2, 0, 60, { rad: true, fix: true, fx: 'slow', light: true })); if (z.t === z.life - 1) w.blast(f, z.x, z.y, z.r, H(13, 14, 17, 55, { rad: true, fx: 'freeze' }), 'nova'); }); } },
  },
  {
    id: 'shade', name: '影', title: '雷遁忍者', tone: '#b58cff', style: '敏捷', speed: 13, jump: 21, weight: 0.95, size: 0.96, kit: normals({ sp: 1.25, pw: 1, re: 1.1 }),
    skills: [
      { name: '影手里剑', desc: '扇形掷出三枚手里剑', cd: 2.4, ai: [2, 9, 2.4], anim: 'throw', dur: 22, tick: (w, f, t) => { if (t === 7) for (const k of [-1, 0, 1]) w.shoot(f, { kind: 'star', x: 0.8, y: 1.1, vx: 25, vy: k * 4.5, r: 0.36, life: 36, h: H(4.4, 5.5, 5, 32) }); } },
      { name: '瞬影斩', desc: '闪到最近敌人背后斩击；附近没人时朝摇杆方向瞬移', cd: 5, ai: [2, 8.5, 5], rise: true, anim: 'swing', dur: 26, tick: (w, f, t) => {
        if (t !== 6) return; const v = w.nearest(f, 9); w.fx('blink', f, { y: 1 });
        if (v) { const d = Math.sign(v.x - f.x) || f.dir; f.x = v.x + d * 1.1; f.y = v.y + 0.05; f.dir = -d; } else { let x = f.in.x, y = f.in.y; const l = Math.hypot(x, y); if (l < 0.3) { x = f.dir; y = 0.25; } else { x /= l; y /= l; } f.x += x * 6; f.y += Math.max(f.ground ? 0 : -9, y * 6.5); f.vy = 7; }
        w.unstick(f); f.px = f.x; f.py = f.y; f.vx = 0; f.air(); w.fx('blink', f, { y: 1 }); f.inv = Math.max(f.inv, 8);
      }, hits: [{ a: 10, b: 15, x: 1, y: 1, r: 1.35, ...H(12, 9, 11.5, 48, { fx: 'shock' }) }] },
    ],
    ult: { name: '千影雷闪', desc: '在范围内的敌人之间高速穿梭连斩', ai: [0, 8, 6], anim: 'air', dur: 84, safe: true, float: true, tick: (w, f, t, m) => {
      if (t === 8) { m.list = w.foes(f).filter((v) => Math.hypot(v.x - f.x, v.y - f.y) < 12); m.from = [f.x, f.y]; }
      if (t < 8 || !m.list) return; if (!m.list.length) { if (t === 9) w.blast(f, f.x, f.y + 1, 4, H(14, 12, 14, 50, { rad: true, fx: 'shock' }), 'thunder'); if (t > 24) m.t = 84; return; }
      if (t < 66 && t % 5 === 0) { const live = m.list.filter((v) => !v.out && v.respawn <= 0); if (!live.length) { m.t = 66; return; } const v = live[(t / 5) % live.length], s = (t / 5) % 2 ? 1 : -1; w.fx('blink', f, { y: 1 }); f.x = v.x + s * 1.3; f.y = Math.max(v.y, -3); f.dir = -s; f.px = f.x; f.py = f.y; w.hurt(v, H(2.4, 2.5, 0, 80, { fix: true, fx: 'shock' }), f, f.dir); v.stun = Math.max(v.stun, 14); }
      if (t === 68) { for (const v of m.list) if (!v.out && v.respawn <= 0) { w.event('thunder', { x: v.x, y: v.y + 1, i: f.i }); w.hurt(v, H(15, 13.5, 17, 58, { fx: 'shock' }), f, Math.sign(v.x) || 1); } f.x = m.from[0]; f.y = Math.max(0, m.from[1]); w.unstick(f); f.px = f.x; f.py = f.y; f.vx = f.vy = 0; w.fx('blink', f, { y: 1 }); }
    } },
  },
  {
    id: 'golem', name: '岩', title: '远古石像', tone: '#ffb03a', style: '重装', speed: 7.8, jump: 18.6, weight: 1.32, size: 1.28, kit: normals({ sp: 0.8, pw: 1.35, re: 1.2 }),
    skills: [
      { name: '掷岩', desc: '抛出一块大石头', cd: 4, ai: [3, 11, 3], anim: 'throw', dur: 36, tick: (w, f, t) => { if (t === 14) w.shoot(f, { kind: 'rock', x: 1, y: 2.2, vx: 15, vy: 8, grav: 26, r: 0.8, life: 120, h: H(13, 9, 11, 42), boom: { r: 1.6, h: H(6, 6, 5, 60, { rad: true }) } }); } },
      { name: '震地', desc: '霸体重踏，震飞周围地面上的人', cd: 6, ai: [0, 3.6, 1.6], anim: 'slam', dur: 200, armor: true, keep: true, tick: (w, f, t, m) => {
        if (t === 4) { f.vy = f.ground ? 13 : 8; f.air(); } if (t === 16) f.vy = -32; if (t > 16 && !m.end) f.vy = Math.min(f.vy, -30);
        if (t > 6 && f.ground && !m.end) { m.end = t + 18; w.event('quake', { x: f.x, y: f.y, i: f.i }); w.blast(f, f.x, f.y + 0.4, 4.4, H(13, 10.5, 10, 68, { rad: true, flat: 1.7 })); } if ((m.end && t >= m.end) || t > 120) m.t = 999;
      } },
    ],
    ult: { name: '天崩地裂', desc: '石柱向两侧连环破土，陨石从天而降', ai: [0, 9, 4], anim: 'slam2', dur: 70, armor: true, safe: true, tick: (w, f, t) => {
      if (t === 16) { const x = f.x, y = w.floor(f.x, f.y); w.event('quake', { x, y, i: f.i }); w.zone(f, 'spikes', x, y, 74, {}, (w, z) => { const k = z.t / 5; if (k % 1 === 0 && k <= 9) for (const s of [-1, 1]) { const px = x + s * (1.2 + k * 1.75); if (Math.abs(px) <= w.stage.half) { w.event('spike', { x: px, y, i: f.i }); w.blast(f, px, y + 1.2, 1.7, H(13, 12.5, 13, 72, { rad: true })); } } }); }
      if (t >= 22 && t % 9 === 0) w.shoot(f, { kind: 'meteor', at: [(w.rand() * 2 - 1) * w.stage.half, 15], vx: (w.rand() - 0.5) * 6, vy: -19, r: 0.8, life: 90, h: H(9, 8, 9, 50, { fx: 'burn' }), boom: { r: 2.2, h: H(6, 8, 7, 60, { rad: true }) } });
    } },
  },
  {
    id: 'mecha', name: '钢', title: '机甲炮手', tone: '#37e0b5', style: '远程', speed: 9, jump: 19, weight: 1.1, size: 1.08, kit: normals({ sp: 0.95, pw: 1, re: 1.05, shot: { kind: 'laser', v: 27, life: 15, anim: 'shoot', d: 0.8 } }),
    skills: [
      { name: '追踪飞弹', desc: '三枚自动追踪的飞弹', cd: 6, ai: [3, 13, 6], anim: 'burst', dur: 30, tick: (w, f, t) => { const k = [8, 13, 18].indexOf(t); if (k >= 0) w.shoot(f, { kind: 'missile', x: -0.4, y: 1.9, vx: 5 + k * 2, vy: 11 - k * 2, r: 0.32, life: 110, home: 0.075, sp: 14.5, h: H(3, 4.5, 4, 55), boom: { r: 1.4, h: H(1.8, 4.5, 3, 60, { rad: true }) } }); } },
      { name: '喷射升空', desc: '冲上高空，尾焰灼烧下方', cd: 5, ai: [0, 1.6, 2], rise: true, anim: 'jet', dur: 30, hits: [{ a: 3, b: 18, x: 0, y: -0.3, r: 1.5, re: 7, ...H(4, 7, 5, -60, { fx: 'burn', rad: true }) }], tick: (w, f, t) => { if (t === 3) { f.vy = 25; f.vx = f.in.x * 8; f.air(); } if (t < 20) w.fx('jet', f, { y: 0 }); } },
    ],
    ult: { name: '轨道光炮', desc: '卫星光柱自动追着敌人扫射，自己可以继续行动', ai: [0, 30, 20], anim: 'burst', dur: 30, safe: true, tick: (w, f, t) => { if (t === 14) { const v = w.nearest(f, 99); w.zone(f, 'beam', v ? v.x : reach(f, 4), 0, 180, { r: 1 }, (w, z) => { const v = w.nearest({ x: z.x, y: 0, i: f.i }, 99, 0.05); if (v) z.x += Math.max(-0.06, Math.min(0.06, v.x - z.x)); if (z.t > 22 && z.t % 8 === 0) for (const v of w.foes(f)) if (Math.abs(v.x - z.x) < z.r + 0.4) w.hurt(v, z.t > z.life - 9 ? H(9, 11, 12, 70) : H(1.8, 4.5, 0, 70, { fix: true, light: true }), f, Math.sign(v.x - z.x) || 1); }); } } },
  },
  {
    id: 'panda', name: '团子', title: '功夫熊猫拳师', tone: '#ff5d73', style: '近战', speed: 10, jump: 19.4, weight: 1.2, size: 1.14, kit: normals({ sp: 1.12, pw: 1.18, re: 1.05 }),
    skills: [
      { name: '竹影冲拳', desc: '霸体突进重拳', cd: 4, ai: [1.5, 6, 1.2], anim: 'dash', dur: 32, armor: true, hits: [{ a: 8, b: 20, x: 0.9, y: 1, r: 1.1, ...H(12, 9.5, 12, 36) }], tick: (w, f, t) => { if (t >= 8 && t < 20) { f.vx = f.dir * 24; f.vy = Math.max(f.vy, 0); w.fx('dust', f, { y: 0.4 }); } if (t === 20) f.vx *= 0.25; } },
      { name: '过肩摔', desc: '抓住面前的人摔出去，防御无效', cd: 5, ai: [0, 1.6, 1.2], anim: 'grab', dur: 26, hits: [{ a: 6, b: 12, x: 1, y: 1, r: 1.05, ...H(4, 0, 0, 0, { grab: true }) }], tick: (w, f, t, m) => {
        if (t === 5) f.vx = f.dir * 13; const v = m.held; if (!v) return; if (!m.at) { m.at = t; f.move.dur = t + 30; } const k = (t - m.at) / 16;
        if (k < 1) { const a = Math.PI * k; v.x = f.x + f.dir * Math.cos(a) * 1.4; v.y = f.y + 0.4 + Math.sin(a) * 2.3; w.unstick(v); v.vx = v.vy = 0; v.stun = 5; v.tumble = true; } else { m.held = null; f.dir = -f.dir; w.event('slam', { x: v.x, y: v.y, i: f.i }); w.hurt(v, H(10, 11, 10, 48, { sure: true }), f, f.dir); }
      } },
    ],
    ult: { name: '百裂熊掌', desc: '疾风般的连打，最后一记升天拳', ai: [0, 4, 1.6], anim: 'flurry', dur: 92, armor: true, safe: true, float: true, hits: [{ a: 10, b: 66, x: 1.6, y: 1.1, r: 1.9, re: 5, ...H(2, 1.5, 0, 40, { fix: true, hold: true }) }, { a: 72, b: 78, x: 1.5, y: 1.3, r: 2.4, ...H(15, 15, 16, 64) }], tick: (w, f, t) => { if (t < 68) f.vx = t < 10 ? f.dir * 12 : f.dir * 4.5; if (t >= 10 && t < 66 && t % 3 === 0) w.fx('palm', f, { x: f.dir * 1.9, y: 1.1 }); } },
  },
  {
    id: 'gale', name: '岚', title: '风语弓手', tone: '#8be05a', style: '远程', speed: 11.4, jump: 20.6, weight: 0.96, size: 0.97, kit: normals({ sp: 1.1, pw: 1.08, re: 1, shot: { kind: 'arrow', v: 30, life: 22, anim: 'bow', d: 1.2 } }),
    skills: [
      { name: '贯风箭', desc: '射程极远、贯穿所有人的强弓', cd: 3.6, ai: [3, 16, 1.2], anim: 'bow', dur: 32, tick: (w, f, t) => { if (t === 14) { f.vx -= f.dir * 6; w.shoot(f, { kind: 'arrow', big: true, x: 1, y: 1.05, vx: 40, r: 0.5, life: 44, pierce: true, h: H(13, 10, 13, 36) }); } } },
      { name: '旋风', desc: '放出卷起敌人的龙卷；空中释放会上升', cd: 7, ai: [1, 7, 1.8], rise: true, anim: 'cast', dur: 28, tick: (w, f, t) => { if (t === 4 && !f.ground) f.vy = 20; if (t === 9) w.shoot(f, { kind: 'tornado', x: 1.2, y: 1.2, vx: 6.5, r: 1.3, life: 105, pierce: true, floor: true, re: 9, h: H(1.8, 9, 0, 84, { fix: true, light: true }) }); } },
    ],
    ult: { name: '万箭齐发', desc: '箭雨笼罩敌人所在的区域', ai: [0, 16, 9], anim: 'bowup', dur: 40, safe: true, tick: (w, f, t) => { if (t === 14) { const v = w.nearest(f, 22), cx = v ? v.x : reach(f, 6); w.zone(f, 'rain', cx, 0, 140, { r: 6.2 }, (w, z) => { const v = w.nearest({ x: z.x, y: 0, i: f.i }, 14); if (v) z.x += Math.max(-0.05, Math.min(0.05, v.x - z.x)); if (z.t > 14 && z.t % 3 === 0) { const last = z.t > z.life - 12; w.shoot(f, { kind: 'arrow', big: last, at: [z.x + (w.rand() * 2 - 1) * z.r, 14.5], vx: -4, vy: -38, r: last ? 0.8 : 0.45, life: 60, h: last ? H(10, 12, 15, 58) : H(4, 5, 4, 60) }); } }); } } },
  },
  {
    id: 'raven', name: '夜', title: '噬魂死神', tone: '#ff4fa0', style: '诡术', speed: 10, jump: 20, weight: 1, size: 1.02, kit: normals({ sp: 0.9, pw: 1.1, re: 1.3 }),
    skills: [
      { name: '暗影锁链', desc: '钩住远处的敌人拉到面前', cd: 5, ai: [2.5, 9.5, 1.3], anim: 'cast', dur: 32, tick: (w, f, t) => { if (t === 9) w.shoot(f, { kind: 'hook', x: 0.9, y: 1.05, vx: 32, r: 0.55, life: 20, h: H(6, 0, 0, 0, { fix: true, hold: true }), onHit: (w, p, v) => { const d = Math.sign(v.x - f.x) || f.dir; v.vx = (f.x + d * 1.5 - v.x) * 3.6; v.vy = 7 + Math.max(0, f.y - v.y) * 1.4; v.stun = 26; v.tumble = true; v.ground = null; w.event('yank', { i: f.i, v: v.i }); } }); } },
      { name: '噬魂回旋', desc: '巨镰回旋，命中会治疗自己；空中会上升', cd: 6, ai: [0, 2.4, 1.8], rise: true, anim: 'spin', dur: 34, hits: [{ a: 7, b: 24, x: 0, y: 1, r: 2.3, re: 9, ...H(4.2, 6.5, 4.5, 60, { rad: true, drain: 0.7 }) }], tick: (w, f, t) => { if (t === 5 && !f.ground) f.vy = 18; } },
    ],
    ult: { name: '永夜黑洞', desc: '吸住附近所有人，随后坍缩爆炸', ai: [0, 9, 6], anim: 'cast', dur: 34, safe: true, tick: (w, f, t) => { if (t === 14) w.zone(f, 'hole', Math.max(-w.stage.half, Math.min(w.stage.half, reach(f, 5))), f.y + 2.4, 160, { r: 7.6 }, (w, z) => {
      for (const v of w.foes(f)) { const dx = z.x - v.x, dy = z.y - v.y - 0.9, d = Math.hypot(dx, dy) || 1; if (d < z.r && v.inv <= 0 && !v.dodge) { const k = (1.25 - d / z.r) * 1.5; v.vx += dx / d * k; v.vy += dy / d * k * 1.15; if (dy > 0.5 && d < 6) v.air(); if (d < 2.6) { v.vx *= 0.86; v.vy *= 0.86; } if (d < 3 && z.t % 12 === 0) w.hurt(v, H(2.2, 0, 0, 0, { fix: true, hold: true, light: true }), f, 1); } }
      if (z.t === z.life - 1) w.blast(f, z.x, z.y, 5, H(15, 14, 16, 45, { rad: true }), 'collapse');
    }); } },
  },
];
export const charOf = (id) => CHARS.find((c) => c.id === id) || CHARS[0];
