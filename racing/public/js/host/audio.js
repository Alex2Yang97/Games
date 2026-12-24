// 全部用 WebAudio 现场合成，没有音频文件
let ac, out, noiseBuf, engines = new Map(), muted = localStorage.getItem('mute') === '1';
export const isMuted = () => muted;
export function setMuted(v) { muted = v; localStorage.setItem('mute', v ? '1' : '0'); if (out) out.gain.setTargetAtTime(v ? 0 : 0.55, ac.currentTime, 0.03); }
export function unlock() {
  if (!ac) { ac = new AudioContext({ latencyHint: 'interactive' }); const c = ac.createDynamicsCompressor(); out = ac.createGain(); out.gain.value = muted ? 0 : 0.55; out.connect(c).connect(ac.destination); noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  if (ac.state === 'suspended') ac.resume();
}
function tone(type, f0, f1, dur, vol, at = 0) { const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02); }
function hiss(f0, f1, dur, vol, q = 0.8) { const t = ac.currentTime, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; s.loop = true; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f).connect(g).connect(out); s.start(t, Math.random() * 0.5); s.stop(t + dur); }
const FX = {
  beep: () => tone('square', 440, 440, 0.18, 0.16), go: () => { tone('square', 880, 880, 0.5, 0.18); tone('square', 1320, 1320, 0.5, 0.08); },
  box: () => { tone('triangle', 700, 1100, 0.09, 0.2); tone('triangle', 1100, 1700, 0.12, 0.16, 0.07); }, item: () => tone('triangle', 900, 1350, 0.14, 0.18),
  pad: () => hiss(500, 3200, 0.45, 0.35), boost: () => { hiss(300, 4200, 0.8, 0.45); tone('sawtooth', 130, 420, 0.5, 0.09); }, driftboost: () => hiss(700, 3000, 0.35, 0.3), perfect: () => { tone('triangle', 660, 660, 0.12, 0.2); tone('triangle', 990, 990, 0.25, 0.2, 0.1); },
  boom: () => { hiss(900, 60, 0.9, 1.1, 0.4); tone('sine', 130, 32, 0.7, 0.6); }, hit: () => { tone('sawtooth', 620, 140, 0.5, 0.13); hiss(1800, 500, 0.4, 0.2); }, block: () => tone('sine', 1200, 500, 0.35, 0.28), wall: () => hiss(420, 160, 0.2, 0.5), bump: () => tone('triangle', 170, 70, 0.13, 0.4),
  jump: () => tone('sine', 300, 620, 0.26, 0.16), land: () => hiss(260, 90, 0.16, 0.45), shield: () => tone('sine', 380, 960, 0.4, 0.2), oil: () => tone('sine', 420, 130, 0.35, 0.25), bomb: () => tone('sine', 760, 240, 0.5, 0.2), rocket: () => hiss(900, 2600, 0.7, 0.45), emp: () => { tone('sawtooth', 1700, 70, 0.7, 0.16); tone('square', 900, 50, 0.6, 0.06); },
  lap: () => { tone('triangle', 780, 780, 0.12, 0.18); tone('triangle', 1040, 1040, 0.2, 0.18, 0.11); }, finish: () => [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.32, 0.24, i * 0.11)), join: () => tone('triangle', 520, 780, 0.16, 0.2),
};
let lastAt = {};
export function play(k) { if (!ac || ac.state !== 'running' || muted || !FX[k]) return; const n = performance.now(); if (n - (lastAt[k] || 0) < 45) return; lastAt[k] = n; FX[k](); }
export function engine(id, c, n) { // 每位真人玩家一条引擎声，速度决定音高
  if (!ac || ac.state !== 'running') return; let e = engines.get(id);
  if (!e) { const o = ac.createOscillator(), o2 = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain(); o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 500; g.gain.value = 0; o.connect(f); o2.connect(f); f.connect(g).connect(out); o.start(); o2.start(); engines.set(id, e = { o, o2, f, g }); }
  const t = ac.currentTime, v = Math.abs(c.vf) / 42, gear = 0.55 + ((v * 3.2) % 1) * 0.45 + v * 0.5, hz = 52 + 74 * gear + c.i * 2.5;
  e.o.frequency.setTargetAtTime(hz, t, 0.05); e.o2.frequency.setTargetAtTime(hz / 2, t, 0.05); e.f.frequency.setTargetAtTime(c.in.gas ? 950 : 420, t, 0.08); e.g.gain.setTargetAtTime((c.in.gas ? 0.075 : 0.035) / Math.sqrt(n), t, 0.08);
}
export function stopEngines() { for (const e of engines.values()) { e.g.gain.setTargetAtTime(0, ac.currentTime, 0.05); e.o.stop(ac.currentTime + 0.4); e.o2.stop(ac.currentTime + 0.4); } engines.clear(); }
