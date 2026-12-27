// 全部用 WebAudio 现场合成：发动机（按点火顺序算出的循环）、胎噪、风噪、氮气、警笛、碰撞
let ac, out, master, noise, rigs = new Map(), siren = null, muted = localStorage.getItem('mute') === '1';
export const isMuted = () => muted, audio = () => ({ ac, master }); // master：音效与配乐汇合处，静音开关在这里
export function setMuted(v) { muted = v; localStorage.setItem('mute', v ? '1' : '0'); if (master) master.gain.setTargetAtTime(v ? 0 : 1, ac.currentTime, 0.03); }
export function unlock() {
  if (!ac) {
    ac = new AudioContext({ latencyHint: 'interactive' }); const c = ac.createDynamicsCompressor(); c.threshold.value = -16; c.ratio.value = 5; out = ac.createGain(); out.gain.value = 0.6; master = ac.createGain(); master.gain.value = muted ? 0 : 1; master.connect(ac.destination); out.connect(c).connect(master); noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume();
}
const loop = () => { const s = ac.createBufferSource(); s.buffer = noise; s.loop = true; s.start(0, Math.random()); return s; }, gain = (v = 0) => { const g = ac.createGain(); g.gain.value = v; return g; }, filt = (type, f, q = 0.7) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
function tone(type, f0, f1, dur, vol, at = 0) { const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02); }
function hiss(f0, f1, dur, vol, q = 0.8, at = 0) { const t = ac.currentTime + at, s = ac.createBufferSource(), f = filt('bandpass', f0, q), g = gain(); s.buffer = noise; s.loop = true; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + dur); }
// 撞击声分四层：低频闷响、车壳鼓面、金属件的几个不成倍数的谐振、碎玻璃
const thump = (k) => { tone('sine', 120, 32, 0.2 + k * 0.22, 0.25 + k * 0.55); hiss(260, 70, 0.12 + k * 0.14, 0.3 + k * 0.5, 0.7); };
const clang = (k, pitch) => { const r = pitch * (0.9 + Math.random() * 0.25); [[213, 0.13], [347, 0.1], [571, 0.075], [983, 0.05], [1627, 0.03]].forEach(([f, v], i) => tone(i < 2 ? 'triangle' : 'sine', f * r, f * r * 0.97, (0.42 - i * 0.06) * (0.4 + k * 0.8), v * k, Math.random() * 0.012)); };
const shatter = (k) => { hiss(5200, 3000, 0.35, 0.2 * k, 1.6, 0.03); for (let i = 0; i < 9 * k; i++) { const f = 3200 + Math.random() * 4200; tone('sine', f, f * 0.98, 0.05 + Math.random() * 0.08, 0.022 + Math.random() * 0.025, 0.05 + Math.random() ** 1.5 * 0.55); } };
const FX = {
  count: () => tone('square', 440, 440, 0.16, 0.11), go: () => { tone('square', 880, 880, 0.5, 0.13); hiss(500, 2600, 0.5, 0.18); },
  crash: (p) => { const k = Math.min(1, p / 16); thump(k); hiss(1500, 120, 0.2 + k * 0.45, 0.3 + k * 0.6, 0.5); clang(k, 1); if (k > 0.35) shatter(k); }, wall: (p) => { const k = Math.min(1, p / 14); thump(k * 0.8); hiss(900, 200, 0.2 + k * 0.3, 0.25 + k * 0.45, 0.6); clang(k * 0.8, 0.62); hiss(3600, 2600, 0.35, 0.1 + k * 0.1, 3); },
  slam: (p) => { const k = Math.min(1, p / 12); thump(k * 0.9); clang(k * 0.9, 0.8); hiss(700, 140, 0.25 + k * 0.2, 0.25 + k * 0.4, 0.6); }, wreck: () => { thump(1); clang(1, 0.8); shatter(1); hiss(1700, 90, 1, 0.8, 0.4); hiss(3100, 1500, 1.5, 0.26, 2.4, 0.25); },
  smash: () => { hiss(2600, 500, 0.28, 0.5, 0.7); tone('square', 320, 120, 0.1, 0.12); }, takedown: () => { hiss(1600, 60, 1.1, 1, 0.4); hiss(6000, 3000, 0.8, 0.25, 2, 0.1); tone('sine', 110, 30, 0.7, 0.6); }, land: () => { hiss(300, 90, 0.18, 0.5); tone('sine', 90, 45, 0.16, 0.35); }, flat: () => { tone('sine', 200, 50, 0.2, 0.5); hiss(1200, 300, 0.7, 0.4); },
  near: () => hiss(700, 1900, 0.32, 0.28, 1.4), drift: () => { tone('triangle', 740, 740, 0.09, 0.11); tone('triangle', 1110, 1110, 0.16, 0.11, 0.08); }, busted: () => { tone('sawtooth', 330, 330, 0.2, 0.09); tone('sawtooth', 220, 220, 0.5, 0.1, 0.2); }, roadblock: () => { tone('square', 660, 660, 0.09, 0.05); tone('square', 660, 660, 0.09, 0.05, 0.14); }, escape: () => { tone('triangle', 520, 780, 0.2, 0.12); },
  lap: () => { tone('triangle', 780, 780, 0.12, 0.15); tone('triangle', 1040, 1040, 0.2, 0.15, 0.11); }, finish: () => [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.32, 0.2, i * 0.11)), join: () => tone('triangle', 520, 780, 0.16, 0.16), respawn: () => tone('sine', 300, 500, 0.15, 0.1),
};
// 路边物件各有各的响声：塑料、铁桶、木箱
const knock = (p) => Math.min(1, 0.25 + p / 45);
FX.cone = FX.post = (p) => { const k = knock(p); tone('triangle', 420, 150, 0.09, 0.22 * k); hiss(1900, 500, 0.12, 0.35 * k, 0.9); }; FX.drum = FX.bin = (p) => { const k = knock(p); tone('sine', 190, 70, 0.22, 0.5 * k); hiss(700, 220, 0.2, 0.5 * k, 0.8); tone('triangle', 260, 120, 0.16, 0.16 * k, 0.14); };
FX.barrel = (p) => { const k = knock(p); tone('sine', 150, 60, 0.25, 0.5 * k); clang(k * 1.3, 0.72); clang(k * 0.6, 0.9); }; FX.crate = (p) => { const k = knock(p); tone('sine', 160, 60, 0.14, 0.45 * k); for (let i = 0; i < 6; i++) hiss(1100 + Math.random() * 1500, 380, 0.05 + Math.random() * 0.05, 0.45 * k, 1.4, i * 0.022 * (1 + Math.random())); };
// 汽车喇叭是相差三度的两个音；赛车冲过去，音调往下掉
FX.honk = (p) => { const k = Math.min(1, p / 10), f = 415 + Math.random() * 40; for (const q of [1, 1.26]) { tone('sawtooth', f * q * 1.05, f * q * 0.93, 0.55, 0.045 * k); tone('square', f * q * 1.05, f * q * 0.93, 0.55, 0.022 * k); } }; FX.airhorn = (p) => { const k = Math.min(1, p / 10); for (const f of [185, 233, 277]) tone('sawtooth', f * 1.04, f * 0.94, 0.8, 0.05 * k); };
FX.spill = () => { hiss(1500, 160, 0.5, 0.9, 0.5); tone('triangle', 170, 45, 0.3, 0.5); hiss(4200, 2300, 1.3, 0.3, 3, 0.12); hiss(900, 300, 1.2, 0.3, 0.8, 0.1); };
// 每款车的发动机：点火时刻（一个工作循环 = 曲轴两圈，取 0–1；第二个数是哪根排气管）、怠速与红线转速、
// 排气管长（米）、共鸣频率、脉冲长短（毫秒）、进气噪声、亮度、音量、收油放炮的概率
const even = (n, banks = 1) => Array.from({ length: n }, (_, i) => [i / n, i % banks]), CROSS = [0, 1, 1, 0, 1, 0, 0, 1].map((b, i) => [i / 8, b]);
const ENG = [
  { fire: even(10, 2), rpm: [1100, 8600], pipe: 1.5, tone: [310, 820, 2100], ms: 0.9, air: 0.14, lp: 1, vol: 1, pop: 0.5 }, { fire: even(12, 2), rpm: [1100, 8800], pipe: 1.35, tone: [360, 980, 2500], ms: 0.75, air: 0.12, lp: 1.12, vol: 0.95, pop: 0.45 },
  { fire: even(6, 1), rpm: [1050, 9000], pipe: 1.25, tone: [270, 900, 2300], ms: 0.9, air: 0.2, lp: 1.05, vol: 1, pop: 0.5 }, { fire: CROSS, rpm: [800, 6600], pipe: 2.3, tone: [150, 420, 1250], ms: 1.7, air: 0.1, lp: 0.8, vol: 1.2, pop: 0.8 },
  { fire: even(4, 1), rpm: [1050, 8000], pipe: 1.7, tone: [220, 640, 1800], ms: 1.1, air: 0.24, lp: 1, vol: 1, pop: 0.9 }, { fire: CROSS, rpm: [700, 5400], pipe: 2.7, tone: [120, 340, 980], ms: 2.1, air: 0.14, lp: 0.66, vol: 1.2, pop: 0.3 },
  { fire: even(4, 1), rpm: [1500, 14200], pipe: 0.9, tone: [420, 1250, 3100], ms: 0.6, air: 0.16, lp: 1.5, vol: 0.8, pop: 0.5 }, { fire: [[0, 0], [0.4375, 0]], rpm: [850, 5600], pipe: 1.5, tone: [130, 390, 1300], ms: 2.4, air: 0.1, lp: 0.78, vol: 1.3, pop: 0.8 },
];
const STEPS = 5, loops = new Map(), rateAt = (E, k) => E.rpm[0] * Math.pow(E.rpm[1] / E.rpm[0], k / (STEPS - 1));
// 算出某个转速下的一段循环：点火脉冲 → 排气管回声 → 共鸣 → 软削波。滤波器先空跑一遍，头尾才能无缝相接
function burn(E, rpm, seed) {
  const sr = ac.sampleRate, cyc = 120 / rpm, n = Math.max(8, Math.round(0.85 / cyc)), N = Math.round(cyc * n * sr), x = [new Float32Array(N), new Float32Array(N)]; let q = seed * 7919 + 13; const R = () => ((q = (q * 16807) % 2147483647) / 2147483647) * 2 - 1, cyl = E.fire.map(() => 1 + R() * 0.14), tau = (E.ms / 1000) * Math.pow(3000 / rpm, 0.3), L = Math.ceil(tau * 7 * sr);
  for (let c = 0; c < n; c++) E.fire.forEach(([at, bank], i) => { const t0 = Math.round((c + at + R() * 0.0035) * cyc * sr), a = cyl[i] * (1 + R() * 0.09), b = x[bank]; for (let j = 0; j < L; j++) { const t = j / sr / tau, e = Math.min(1, t * 5) * Math.exp(-t * 1.25); b[(t0 + j + N * 2) % N] += a * e * (1 - t * 0.42) + R() * e * E.air * a; } });
  const y = new Float32Array(N), D = [E.pipe, E.pipe * 1.09].map((l) => Math.round((2 * l / 420) * sr)), form = E.tone.map((f, i) => { const w = (2 * Math.PI * f) / sr, al = Math.sin(w) / (2 * [1.5, 2.2, 2.6][i]), a0 = 1 + al; return { b: al / a0, a1: (-2 * Math.cos(w)) / a0, a2: (1 - al) / a0, g: [1.5, 1, 0.65][i], x1: 0, x2: 0, y1: 0, y2: 0 }; }), del = D.map((d) => new Float32Array(d)), lp = [0, 0]; let hp = 0, px = 0;
  for (let i = 0; i < N * 3; i++) { let s = 0; for (let b = 0; b < 2; b++) { const d = del[b], k = i % D[b]; lp[b] += (d[k] - lp[b]) * 0.42; const v = x[b][i % N] - lp[b] * 0.52; d[k] = v; s += v; } let o = s * 0.34; for (const f of form) { const v = f.b * (s - f.x2) - f.a1 * f.y1 - f.a2 * f.y2; f.x2 = f.x1; f.x1 = s; f.y2 = f.y1; f.y1 = v; o += v * f.g; } hp = 0.9965 * (hp + o - px); px = o; if (i >= N * 2) y[i - N * 2] = hp; }
  let e = 0; for (const v of y) e += v * v; const g = 0.62 / Math.sqrt(e / N || 1); e = 0; for (let i = 0; i < N; i++) { y[i] = Math.tanh(y[i] * g * 1.25); e += y[i] * y[i]; } const h = 0.3 / Math.sqrt(e / N || 1); for (let i = 0; i < N; i++) y[i] *= h; const buf = ac.createBuffer(1, N, sr); buf.copyToChannel(y, 0); return buf;
}
export const bank = (id) => { if (!loops.has(id)) loops.set(id, Array.from({ length: STEPS }, (_, k) => burn(ENG[id], rateAt(ENG[id], k), id * 10 + k + 1))); return loops.get(id); };
// 布置赛道时就把要用的发动机算好，开赛后不占时间
export function prime(ids) { if (!ac) return; const todo = [...new Set(ids)].filter((id) => ENG[id] && !loops.has(id)); const next = () => { if (!todo.length) return; bank(todo.pop()); setTimeout(next, 30); }; next(); }
let lastAt = {};
export function play(k, p = 8) { if (!ac || ac.state !== 'running' || muted || !FX[k]) return; const n = performance.now(); if (n - (lastAt[k] || 0) < 70) return; lastAt[k] = n; FX[k](p); }
function crackle(v, n) { const t = ac.currentTime; let at = 0.02; for (let i = 0; i < n; i++) { const s = ac.createBufferSource(), f = filt('bandpass', 260 + Math.random() * 520, 0.9), g = gain(); s.buffer = noise; g.gain.setValueAtTime(v * (0.5 + Math.random() * 0.5), t + at); g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.045 + Math.random() * 0.03); s.connect(f).connect(g).connect(out); s.start(t + at, Math.random() * 1.8); s.stop(t + at + 0.1); at += 0.05 + Math.random() * 0.11; } }
function rig(id) {
  const E = ENG[id], sum = gain(1), pan = ac.createStereoPanner(), f = filt('lowpass', 900, 0.8), g = gain(), cut = gain(1), src = bank(id).map((b) => { const s = ac.createBufferSource(), v = gain(); s.buffer = b; s.loop = true; s.connect(v).connect(f); s.start(0, Math.random() * b.duration); return { s, v }; }); f.connect(g).connect(cut).connect(sum);
  const n = loop(), sg = gain(), s1 = filt('bandpass', 900, 9), s2 = filt('bandpass', 1500, 6), wet = filt('bandpass', 2600, 0.8), hg = gain(), wd = filt('bandpass', 520, 0.5), wg = gain(), nf = filt('highpass', 2100, 0.7), ng = gain(), hs = filt('bandpass', 1250, 0.45), hw = gain(), rl = filt('lowpass', 210, 1.1), rg = gain(); n.connect(s1).connect(sg); n.connect(s2).connect(sg); sg.connect(sum); n.connect(wet).connect(hg).connect(sum); n.connect(wd).connect(wg).connect(sum); n.connect(nf).connect(ng).connect(sum); n.connect(hs).connect(hw).connect(sum); n.connect(rl).connect(rg).connect(sum); sum.connect(pan).connect(out); return { E, src, f, g, cut, sg, s1, s2, hg, wg, ng, hw, rg, n, sum, pan, shift: 0, load: 0 };
}
// 每位真人玩家一套：转速选循环，油门决定亮度，滑移决定胎噪，路肩有隆隆声
export function engine(id, c, n, wet = 0, side = 0) {
  if (!ac || ac.state !== 'running') return; let e = rigs.get(id); if (!e) rigs.set(id, e = rig(ENG[c.specId] ? c.specId : 0)); const E = e.E, t = ac.currentTime, k = 1 / Math.sqrt(n), on = (c.in.gas || c.in.nos) && !(c.shift > 0) ? 1 : 0, r = Math.max(0, Math.min(1.04, c.rpm)), sp = Math.min(1, Math.abs(c.vf) / 75), T = (p, v, s = 0.045) => p.setTargetAtTime(v, t, s);
  const rpm = (E.rpm[0] + (E.rpm[1] - E.rpm[0]) * r) * (1 + (c.i % 5) * 0.006), pos = Math.max(0, Math.min(STEPS - 1, (Math.log(rpm / E.rpm[0]) / Math.log(E.rpm[1] / E.rpm[0])) * (STEPS - 1)));
  e.src.forEach((q, i) => { const w = Math.max(0, 1 - Math.abs(pos - i)); T(q.v.gain, Math.sin(w * Math.PI / 2), 0.025); T(q.s.playbackRate, rpm / rateAt(E, i), 0.022); });
  T(e.pan.pan, side, 0.1); const shift = c.shift > 0 ? 1 : 0; if (shift && !e.shift && c.in.gas) { e.cut.gain.cancelScheduledValues(t); e.cut.gain.setValueAtTime(0.25, t); e.cut.gain.setTargetAtTime(1, t + 0.05, 0.03); if (r > 0.6) crackle(0.3 * k, 1); } e.shift = shift;
  if (!c.in.gas && !shift && e.load && r > 0.62 && Math.random() < E.pop) crackle(0.24 * k, 2 + Math.floor(Math.random() * 3)); e.load = c.in.gas ? 1 : 0;
  T(e.f.frequency, (500 + r * 2300 + on * (1500 + r * 3200)) * E.lp, 0.05); T(e.g.gain, (0.13 + on * 0.17 + r * 0.05) * k * E.vol);
  const spun = Math.abs(c.wsR || 0), slip = c.air > 0 ? 0 : Math.max(0, Math.max(c.slipR || 0, spun > 3 && c.vf < 26 ? Math.min(0.4, spun / 30) : 0) - 0.06) * k; T(e.sg.gain, Math.min(0.75, slip * 2.4) * (1 - wet * 0.75), 0.05); T(e.hg.gain, Math.min(0.22, slip * 0.55) * (0.35 + wet), 0.05); T(e.s1.frequency, 760 + sp * 260 + Math.min(1, slip) * 120, 0.08); T(e.s2.frequency, 1420 + sp * 420, 0.08);
  const soak = c.sus?.wat ? Math.max(...c.sus.wat) : 0; T(e.hw.gain, Math.min(0.5, soak * sp * 0.9) * k, soak > 0.05 ? 0.02 : 0.12); // 压水的哗啦声：来得急，去得慢一点
  T(e.rg.gain, (sp * 0.2 + (c.rough || 0) * Math.min(1, sp * 3) * 0.9) * k * (c.air > 0 ? 0 : 1), 0.05); T(e.wg.gain, sp * sp * 0.2 * k, 0.1); T(e.ng.gain, (c.burn || 0) * 0.16 * k, 0.06);
}
export function police(d) { // d：离最近的追捕警车多远（无则 Infinity）
  if (!ac || ac.state !== 'running') return; if (!siren) { if (d > 160) return; const o = ac.createOscillator(), l = ac.createOscillator(), lg = gain(330), f = filt('bandpass', 1150, 0.8), g = gain(); o.type = 'sawtooth'; o.frequency.value = 960; l.type = 'triangle'; l.frequency.value = 0.42; l.connect(lg).connect(o.frequency); o.connect(f).connect(g).connect(out); o.start(); l.start(); siren = { o, l, g }; }
  const near = Math.max(0, 1 - d / 160), t = ac.currentTime; siren.g.gain.setTargetAtTime(near * near * 0.07, t, 0.15); siren.l.frequency.setTargetAtTime(d < 22 ? 2.6 : 0.42, t, 0.4);
}
export function stopEngines() { if (!ac) return; const t = ac.currentTime; for (const e of rigs.values()) { e.sum.gain.setTargetAtTime(0, t, 0.05); for (const s of [e.n, ...e.src.map((q) => q.s)]) s.stop(t + 0.4); } rigs.clear(); if (siren) { siren.g.gain.setTargetAtTime(0, t, 0.05); siren.o.stop(t + 0.4); siren.l.stop(t + 0.4); siren = null; } }
