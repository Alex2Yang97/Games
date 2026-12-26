// 全部用 WebAudio 现场合成：发动机（谐波叠加 + 失真）、胎噪、风噪、氮气、警笛、碰撞
let ac, out, noise, shaper, waves, rigs = new Map(), siren = null, muted = localStorage.getItem('mute') === '1';
export const isMuted = () => muted;
export function setMuted(v) { muted = v; localStorage.setItem('mute', v ? '1' : '0'); if (out) out.gain.setTargetAtTime(v ? 0 : 0.6, ac.currentTime, 0.03); }
export function unlock() {
  if (!ac) {
    ac = new AudioContext({ latencyHint: 'interactive' }); const c = ac.createDynamicsCompressor(); c.threshold.value = -16; c.ratio.value = 5; out = ac.createGain(); out.gain.value = muted ? 0 : 0.6; out.connect(c).connect(ac.destination); noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // V 型发动机的音色：半阶次谐波带来粗糙的颗粒感
    const H = [0, 0.35, 0.9, 0.42, 1, 0.3, 0.62, 0.24, 0.5, 0.16, 0.3, 0.12, 0.2, 0.08, 0.13, 0.06, 0.09]; const make = (H) => ac.createPeriodicWave(Float32Array.from(H, (v, i) => v * Math.cos(i * 1.7)), Float32Array.from(H, (v, i) => v * Math.sin(i * 1.7)));
    waves = { v: make(H), v8: make([0, 0.7, 1, 0.55, 0.8, 0.5, 0.3, 0.3, 0.22, 0.12, 0.12, 0.06]), four: make([0, 0.08, 1, 0.1, 0.8, 0.12, 0.55, 0.1, 0.42, 0.08, 0.3, 0.06, 0.24, 0.05, 0.16]), twin: make([0, 1, 0.75, 0.85, 0.5, 0.45, 0.4, 0.25, 0.2, 0.15, 0.1]) };
    shaper = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; shaper[i] = Math.tanh(x * 2.6); }
  }
  if (ac.state === 'suspended') ac.resume();
}
const loop = () => { const s = ac.createBufferSource(); s.buffer = noise; s.loop = true; s.start(0, Math.random()); return s; }, gain = (v = 0) => { const g = ac.createGain(); g.gain.value = v; return g; }, filt = (type, f, q = 0.7) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
function tone(type, f0, f1, dur, vol, at = 0) { const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02); }
function hiss(f0, f1, dur, vol, q = 0.8, at = 0) { const t = ac.currentTime + at, s = ac.createBufferSource(), f = filt('bandpass', f0, q), g = gain(); s.buffer = noise; s.loop = true; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + dur); }
const FX = {
  count: () => tone('square', 440, 440, 0.16, 0.11), go: () => { tone('square', 880, 880, 0.5, 0.13); hiss(500, 2600, 0.5, 0.18); },
  crash: (p) => { const k = Math.min(1, p / 16); hiss(1500, 120, 0.25 + k * 0.5, 0.35 + k * 0.7, 0.5); tone('triangle', 150, 38, 0.22 + k * 0.2, 0.3 + k * 0.4); if (k > 0.35) { hiss(5200, 2600, 0.5, 0.22, 2.2, 0.03); tone('square', 940, 610, 0.09, 0.05, 0.02); } }, wall: (p) => { const k = Math.min(1, p / 14); hiss(900, 200, 0.2 + k * 0.3, 0.3 + k * 0.5, 0.6); hiss(3600, 2600, 0.35, 0.12 + k * 0.12, 3); },
  smash: () => { hiss(2600, 500, 0.28, 0.5, 0.7); tone('square', 320, 120, 0.1, 0.12); }, takedown: () => { hiss(1600, 60, 1.1, 1, 0.4); hiss(6000, 3000, 0.8, 0.25, 2, 0.1); tone('sine', 110, 30, 0.7, 0.6); }, land: () => { hiss(300, 90, 0.18, 0.5); tone('sine', 90, 45, 0.16, 0.35); }, flat: () => { tone('sine', 200, 50, 0.2, 0.5); hiss(1200, 300, 0.7, 0.4); },
  near: () => hiss(700, 1900, 0.32, 0.28, 1.4), drift: () => { tone('triangle', 740, 740, 0.09, 0.11); tone('triangle', 1110, 1110, 0.16, 0.11, 0.08); }, busted: () => { tone('sawtooth', 330, 330, 0.2, 0.09); tone('sawtooth', 220, 220, 0.5, 0.1, 0.2); }, roadblock: () => { tone('square', 660, 660, 0.09, 0.05); tone('square', 660, 660, 0.09, 0.05, 0.14); }, escape: () => { tone('triangle', 520, 780, 0.2, 0.12); },
  lap: () => { tone('triangle', 780, 780, 0.12, 0.15); tone('triangle', 1040, 1040, 0.2, 0.15, 0.11); }, finish: () => [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.32, 0.2, i * 0.11)), join: () => tone('triangle', 520, 780, 0.16, 0.16), respawn: () => tone('sine', 300, 500, 0.15, 0.1),
};
FX.spill = () => { hiss(1500, 160, 0.5, 0.9, 0.5); tone('triangle', 170, 45, 0.3, 0.5); hiss(4200, 2300, 1.3, 0.3, 3, 0.12); hiss(900, 300, 1.2, 0.3, 0.8, 0.1); };
// 每款车的发动机：音色、怠速频率、随转速升高的幅度、两路失谐、滤波亮度、音量
const ENG = [['v', 16, 92, 9, 1, 1], ['v', 17, 100, 7, 1.1, 1], ['v', 15, 96, 8, 1, 1], ['v8', 13, 62, 16, 0.75, 1.3], ['four', 15, 84, 12, 1.05, 0.95], ['v8', 11, 54, 11, 0.6, 1.25], ['four', 24, 168, 6, 1.7, 0.75], ['twin', 13, 47, 5, 0.8, 1.35]];
let lastAt = {};
export function play(k, p = 8) { if (!ac || ac.state !== 'running' || muted || !FX[k]) return; const n = performance.now(); if (n - (lastAt[k] || 0) < 70) return; lastAt[k] = n; FX[k](p); }
function rig(E) {
  const o = ac.createOscillator(), o2 = ac.createOscillator(), w = ac.createWaveShaper(), pre = gain(0.5), f = filt('lowpass', 900, 0.9), g = gain(), sum = gain(1); o.setPeriodicWave(waves[E[0]]); o2.setPeriodicWave(waves[E[0]]); o2.detune.value = E[3]; w.curve = shaper; o.connect(pre); o2.connect(pre); pre.connect(w).connect(f).connect(g).connect(sum); o.start(); o2.start();
  const n = loop(), sk = filt('bandpass', 1500, 1.6), sg = gain(), wd = filt('bandpass', 520, 0.5), wg = gain(), nf = filt('highpass', 2100, 0.7), ng = gain(); n.connect(sk).connect(sg).connect(sum); n.connect(wd).connect(wg).connect(sum); n.connect(nf).connect(ng).connect(sum); sum.connect(out); return { o, o2, pre, f, g, sg, sk, wg, ng, n, sum };
}
// 每位真人玩家一套：转速决定音高，油门决定亮度，滑移决定胎噪
export function engine(id, c, n) {
  if (!ac || ac.state !== 'running') return; const E = ENG[c.specId] || ENG[0]; let e = rigs.get(id); if (!e) rigs.set(id, e = rig(E)); const t = ac.currentTime, k = 1 / Math.sqrt(n), on = (c.in.gas || c.in.nos) && !(c.shift > 0) ? 1 : 0, r = c.rpm, hz = E[1] + r * E[2] + (c.i % 5) * 0.8, sp = Math.min(1, Math.abs(c.vf) / 75), T = (p, v, s = 0.045) => p.setTargetAtTime(v, t, s);
  T(e.o.frequency, hz, 0.03); T(e.o2.frequency, hz * 1.004, 0.03); T(e.f.frequency, (380 + r * 1500 + on * 1900) * E[4], 0.05); T(e.pre.gain, 0.32 + on * 0.5); T(e.g.gain, (0.05 + on * 0.085 + r * 0.03) * k * E[5]); T(e.sg.gain, c.air > 0 ? 0 : Math.min(0.3, Math.max(0, (c.slipR || 0) - 0.06) * 0.95) * k, 0.05); T(e.sk.frequency, 1150 + sp * 700, 0.1); T(e.wg.gain, sp * sp * 0.2 * k, 0.1); T(e.ng.gain, (c.burn || 0) * 0.16 * k, 0.06);
}
export function police(d) { // d：离最近的追捕警车多远（无则 Infinity）
  if (!ac || ac.state !== 'running') return; if (!siren) { if (d > 160) return; const o = ac.createOscillator(), l = ac.createOscillator(), lg = gain(330), f = filt('bandpass', 1150, 0.8), g = gain(); o.type = 'sawtooth'; o.frequency.value = 960; l.type = 'triangle'; l.frequency.value = 0.42; l.connect(lg).connect(o.frequency); o.connect(f).connect(g).connect(out); o.start(); l.start(); siren = { o, l, g }; }
  const near = Math.max(0, 1 - d / 160), t = ac.currentTime; siren.g.gain.setTargetAtTime(near * near * 0.07, t, 0.15); siren.l.frequency.setTargetAtTime(d < 22 ? 2.6 : 0.42, t, 0.4);
}
export function stopEngines() { if (!ac) return; const t = ac.currentTime; for (const e of rigs.values()) { e.sum.gain.setTargetAtTime(0, t, 0.05); for (const s of [e.o, e.o2, e.n]) s.stop(t + 0.4); } rigs.clear(); if (siren) { siren.g.gain.setTargetAtTime(0, t, 0.05); siren.o.stop(t + 0.4); siren.l.stop(t + 0.4); siren = null; } }
