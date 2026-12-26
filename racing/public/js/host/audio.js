// 全部用 WebAudio 现场合成，没有音频文件
let ac, out, dst, noiseBuf, engines = new Map(), muted = localStorage.getItem('mute') === '1';
export const isMuted = () => muted;
export function setMuted(v) { muted = v; localStorage.setItem('mute', v ? '1' : '0'); if (out) out.gain.setTargetAtTime(v ? 0 : 0.55, ac.currentTime, 0.03); }
export function unlock() {
  if (!ac) { ac = new AudioContext({ latencyHint: 'interactive' }); const c = ac.createDynamicsCompressor(); out = ac.createGain(); out.gain.value = muted ? 0 : 0.55; out.connect(c).connect(ac.destination); noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  if (ac.state === 'suspended') ac.resume();
}
function tone(type, f0, f1, dur, vol, at = 0) { const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(dst); o.start(t); o.stop(t + dur + 0.02); }
function hiss(f0, f1, dur, vol, q = 0.8) { const t = ac.currentTime, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; s.loop = true; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f).connect(g).connect(dst); s.start(t, Math.random() * 0.5); s.stop(t + dur); }
const FX = {
  beep: () => tone('square', 440, 440, 0.18, 0.16), go: () => { tone('square', 880, 880, 0.5, 0.18); tone('square', 1320, 1320, 0.5, 0.08); },
  box: () => { tone('triangle', 700, 1100, 0.09, 0.2); tone('triangle', 1100, 1700, 0.12, 0.16, 0.07); }, item: () => tone('triangle', 900, 1350, 0.14, 0.18),
  pad: () => hiss(500, 3200, 0.45, 0.35), boost: () => { hiss(300, 4200, 0.8, 0.45); tone('sawtooth', 130, 420, 0.5, 0.09); }, driftboost: (e) => { const k = e?.tier || 1; hiss(700, 2400 + k * 700, 0.25 + k * 0.12, 0.26 + k * 0.05); }, charge: (e) => { const f = 520 * 1.26 ** (e?.tier || 1); tone('triangle', f, f * 1.5, 0.1, 0.13); }, sling: () => { hiss(400, 5200, 0.6, 0.42); tone('sawtooth', 160, 480, 0.35, 0.07); }, alarm: () => { tone('square', 1480, 1480, 0.06, 0.07); tone('square', 1480, 1480, 0.06, 0.07, 0.1); }, record: () => [784, 988, 1175].forEach((f, i) => tone('triangle', f, f, 0.18, 0.2, i * 0.08)), pass: () => tone('triangle', 880, 1175, 0.09, 0.1), perfect: () => { tone('triangle', 660, 660, 0.12, 0.2); tone('triangle', 990, 990, 0.25, 0.2, 0.1); },
  boom: () => { hiss(900, 60, 0.9, 1.1, 0.4); tone('sine', 130, 32, 0.7, 0.6); }, hit: () => { tone('sawtooth', 620, 140, 0.5, 0.13); hiss(1800, 500, 0.4, 0.2); }, block: () => tone('sine', 1200, 500, 0.35, 0.28), wall: (e) => { const k = Math.min(1, (e?.power || 8) / 16); hiss(420 + k * 900, 160, 0.16 + k * 0.2, 0.3 + k * 0.4); tone('sine', 120, 45, 0.14, 0.3 * k + 0.05); }, bump: (e) => { const k = Math.min(1, (e?.power || 8) / 18); tone('triangle', 190, 60, 0.13, 0.22 + 0.3 * k); hiss(1500, 500, 0.08, 0.2 * k); },
  jump: () => tone('sine', 300, 620, 0.26, 0.16), land: () => hiss(260, 90, 0.16, 0.45), shield: () => tone('sine', 380, 960, 0.4, 0.2), oil: () => tone('sine', 420, 130, 0.35, 0.25), bomb: () => tone('sine', 760, 240, 0.5, 0.2), rocket: () => hiss(900, 2600, 0.7, 0.45), emp: () => { tone('sawtooth', 1700, 70, 0.7, 0.16); tone('square', 900, 50, 0.6, 0.06); },
  lap: () => { tone('triangle', 780, 780, 0.12, 0.18); tone('triangle', 1040, 1040, 0.2, 0.18, 0.11); }, finish: () => [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.32, 0.24, i * 0.11)), join: () => tone('triangle', 520, 780, 0.16, 0.2),
};
let lastAt = {};
const pans = new Map(); // 声音从玩家所在的那一格画面传来
export function play(k, pan = 0, x) { if (!ac || ac.state !== 'running' || muted || !FX[k]) return; const n = performance.now(); if (n - (lastAt[k] || 0) < 45) return; lastAt[k] = n; const p = Math.round(pan * 4) / 4; if (!pans.has(p)) { const q = ac.createStereoPanner(); q.pan.value = p; q.connect(out); pans.set(p, q); } dst = pans.get(p); FX[k](x); }
// ---- 每位真人玩家的车：引擎、轮胎、风声。引擎在音频线程里合成（见 vendor/engine-worklet.js），不占用画面时间 ----
let synth = 0; // 0 未加载，1 加载中，2 可用，-1 不支持（退回两个振荡器）
const GEARS = [0.24, 0.4, 0.57, 0.76, 1.02, 1.5]; // 各挡拉满时的车速 / 极速
function loadSynth() { synth = 1; if (!ac.audioWorklet) { synth = -1; return; } ac.audioWorklet.addModule(new URL('../vendor/engine-worklet.js', import.meta.url)).then(() => { synth = 2; }, () => { synth = -1; }); }
function noise(type, f, q, dst) { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b).connect(g).connect(dst); s.start(0, Math.random()); return { s, b, g }; }
function rig() {
  const g = ac.createGain(), bus = ac.createStereoPanner(), f = ac.createBiquadFilter(), e = { g, bus, f, gear: 0, cut: 0, at: ac.currentTime, tune: 1 }; f.type = 'lowpass'; f.frequency.value = 5200; g.gain.value = 0; bus.connect(out); f.connect(g).connect(bus);
  if (synth === 2) { e.node = new AudioWorkletNode(ac, 'engine-sound', { numberOfInputs: 0, outputChannelCount: [1] }); e.node.connect(f); e.pr = e.node.parameters.get('rpm'); e.pl = e.node.parameters.get('load'); }
  else { e.o = ac.createOscillator(); e.o2 = ac.createOscillator(); e.o.type = 'sawtooth'; e.o2.type = 'square'; e.o.connect(f); e.o2.connect(f); e.o.start(); e.o2.start(); }
  e.squeal = noise('bandpass', 1150, 9, bus); e.scrub = noise('bandpass', 620, 1.2, bus); e.wind = noise('highpass', 1500, 0.4, bus); return e;
}
export function engine(id, c, n, pan = 0) {
  if (!ac || ac.state !== 'running' || muted) return; if (!synth) loadSynth(); if (synth === 1) return; let e = engines.get(id); if (!e) { engines.set(id, e = idle.pop() || rig()); e.tune = 0.94 + (c.i % 8) * 0.018; e.gear = 0; }
  const t = ac.currentTime, dt = Math.min(0.1, t - e.at), v = Math.abs(c.vf) / 42, set = (p, x, k = 0.04) => p.setTargetAtTime(x, t, k); if (dt < 0.012) return; e.at = t; e.cut -= dt;
  // 变速箱：红线升挡时断一下油，降速时逐级降挡
  if (v > GEARS[e.gear] * 0.97 && e.gear < 5 && e.cut <= 0) { e.gear++; e.cut = 0.11; } else if (e.gear && v < GEARS[e.gear - 1] * 0.78) e.gear--;
  const push = c.in.gas || c.boost > 0, wheel = Math.min(1.04, v / GEARS[e.gear]) * (c.air ? 1.1 : 1) + (c.drift ? 0.05 : 0), rpm = 1100 + 6300 * Math.max(push && v < 0.1 ? 0.35 : 0, wheel), load = e.cut > 0 ? 0 : c.boost > 0 ? 1 : push ? 0.82 : 0, loud = 1 / Math.sqrt(n), gone = c.done !== null ? 0.4 : 1;
  if (e.pr) { set(e.pr, rpm * e.tune, 0.03); set(e.pl, load, 0.02); set(e.g.gain, (load ? 0.3 : 0.17) * loud * gone); } else { set(e.o.frequency, rpm * e.tune / 42); set(e.o2.frequency, rpm * e.tune / 84); set(e.f.frequency, load ? 950 : 420); set(e.g.gain, (load ? 0.075 : 0.035) * loud * gone); }
  const slip = c.air || c.road === 'ice' || c.road === 'off' ? 0 : Math.min(1, Math.max(0, Math.abs(c.slip) - 2.5) / 9 + (c.spin > 0 ? 0.6 : 0) + (c.in.brake && !c.drift && c.vf > 16 ? 0.3 : 0)), rough = c.air ? 0 : c.road === 'off' || c.road === 'sand' ? 1 : c.kerb ? 0.8 : c.road === 'water' ? 0.6 : 0, grain = c.kerb ? 0.55 + 0.45 * Math.sign(Math.sin(t * v * 260)) : 1;
  set(e.squeal.g.gain, slip * 0.34 * loud); set(e.squeal.b.frequency, 900 + v * 380 + slip * 160); set(e.scrub.g.gain, (rough * 0.3 * grain * Math.min(1, v * 2) + slip * 0.08) * loud, 0.015); set(e.scrub.b.frequency, c.road === 'water' ? 1700 : c.kerb ? 240 : 420);
  set(e.wind.g.gain, (Math.max(0, v - 0.55) * 0.07 + (c.towing >= 0 ? 0.05 : 0)) * loud); set(e.wind.b.frequency, c.towing >= 0 ? 900 : 1700, 0.15); set(e.bus.pan, pan, 0.1);
}
const idle = []; // 合成器节点创建后会一直运行，所以换局时重复使用，最多 8 套
export function stopEngines() { for (const e of engines.values()) { for (const g of [e.g, e.squeal.g, e.scrub.g, e.wind.g]) { g.gain.cancelScheduledValues(0); g.gain.setTargetAtTime(0, ac.currentTime, 0.05); } idle.push(e); } engines.clear(); }
