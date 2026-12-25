// 音效与配乐：全部用 WebAudio 现场合成，没有音频文件
let ac, out, bgm, noise, muted = false;
try { muted = localStorage.getItem('mute') === '1'; } catch { /* 无痕模式 */ }
export const isMuted = () => muted;
export function setMuted(v) { muted = v; try { localStorage.setItem('mute', v ? '1' : '0'); } catch { /* 无痕模式 */ } if (out) out.gain.setTargetAtTime(v ? 0 : 0.55, ac.currentTime, 0.03); }
export function unlock() {
  if (!ac) {
    ac = new AudioContext({ latencyHint: 'interactive' }); const c = ac.createDynamicsCompressor(); c.threshold.value = -16; c.ratio.value = 5;
    out = ac.createGain(); out.gain.value = muted ? 0 : 0.55; out.connect(c).connect(ac.destination); bgm = ac.createGain(); bgm.gain.value = 0.2; bgm.connect(out);
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume();
}
function tone(type, f0, f1, dur, vol, at = 0, to = out) {
  const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(to); o.start(t); o.stop(t + dur + 0.02);
}
function hiss(f0, f1, dur, vol, at = 0, to = out) {
  const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; s.loop = true; f.type = 'bandpass'; f.Q.value = 0.7; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f).connect(g).connect(to); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
}
const chime = (notes, gap, vol = 0.14) => notes.forEach((f, i) => { tone('sine', f, f, gap * 2.6, vol, i * gap); tone('triangle', f * 2, f * 2, gap * 1.4, vol * 0.3, i * gap); });
const FX = {
  cast: () => { tone('triangle', 380, 1100, 0.1, 0.1); hiss(1500, 4200, 0.09, 0.12); }, grab: () => { tone('sine', 230, 520, 0.09, 0.3); tone('square', 900, 700, 0.04, 0.04); }, miss: () => tone('triangle', 300, 170, 0.09, 0.06),
  bank: (e) => chime([392, 494, 587, 740, 880].slice(0, e.v >= 15 ? 5 : e.v >= 7 ? 4 : e.v >= 3 ? 3 : 2), 0.06), cut: () => { tone('sawtooth', 1500, 240, 0.12, 0.09); hiss(5000, 1800, 0.07, 0.2); }, boost: () => { hiss(400, 2400, 0.26, 0.34); tone('sine', 120, 320, 0.2, 0.2); },
  stun: () => { tone('sine', 300, 70, 0.22, 0.5); hiss(1400, 300, 0.14, 0.4); tone('triangle', 1250, 760, 0.3, 0.07, 0.05); }, daze: () => { tone('sawtooth', 190, 60, 0.25, 0.14); hiss(900, 300, 0.2, 0.3); }, eaten: () => { for (const i of [0, 1, 2]) hiss(1100, 500, 0.06, 0.4, i * 0.09); },
  blast: () => { hiss(1000, 50, 0.9, 1); tone('sine', 130, 26, 0.7, 0.8); }, raid: () => chime([440, 349, 277], 0.1), land: () => { tone('sine', 120, 45, 0.18, 0.35); hiss(700, 200, 0.16, 0.3); }, event: () => chime([587, 784, 587, 988], 0.11, 0.12), rush: () => chime([523, 659, 784, 988, 1175, 1319], 0.07),
  count: () => tone('triangle', 392, 392, 0.16, 0.25), go: () => chime([784, 1175], 0.05, 0.22), join: () => chime([494, 740], 0.08), win: () => chime([440, 554, 659, 880, 740, 880, 1109], 0.13, 0.18), lose: () => chime([370, 330, 294, 220], 0.2),
};
const last = {};
export function play(k, e = {}) { if (!ac || ac.state !== 'running' || muted || !FX[k]) return; const n = performance.now(); if (n - (last[k] || 0) < 45) return; last[k] = n; FX[k](e); }

// 配乐：按固定规则现场生成的七拍子循环，低音像机器在转，冲刺阶段加快
let level = 0, step = 0, next = 0; const hz = (m) => 440 * 2 ** ((m - 69) / 12), pick = (s, k) => { const x = Math.sin(s * 91.17 + k * 47.31) * 24634.63; return x - Math.floor(x); };
export function music(v) { level = v; } // 0 停  0.5 大厅  1 比赛  2 最后冲刺
setInterval(() => {
  if (!ac || ac.state !== 'running') return; if (next < ac.currentTime - 0.3) next = ac.currentTime + 0.05; const len = 60 / (level === 2 ? 138 : 112) / 4;
  while (next < ac.currentTime + 0.18) {
    const at = Math.max(0, next - ac.currentTime), beat = step % 14, bar = Math.floor(step / 14) % 4, root = 50 + [0, 5, -2, 3][bar]; next += len; step++; if (!level || muted) continue;
    if (level >= 1) { if ([0, 6, 10].includes(beat)) tone('sine', 110, 44, 0.13, 0.8, at, bgm); if (beat === 4 || beat === 11) hiss(2300, 1200, 0.08, 0.4, at, bgm); if (beat % 2) hiss(8000, 7000, 0.025, 0.12, at, bgm); }
    if ([0, 3, 6, 8, 11].includes(beat)) tone('triangle', hz(root - 12), hz(root - 12), len * 2, 0.42, at, bgm);
    if (pick(step % 56, 3) < (level === 0.5 ? 0.3 : 0.45)) { const n = root + 12 + [0, 2, 5, 7, 9, 12][Math.floor(pick(step % 56, 9) * 6)]; tone('sine', hz(n), hz(n), len * 3.5, 0.24, at, bgm); tone('sine', hz(n), hz(n), len * 3, 0.07, at + len * 3, bgm); }
  }
}, 60);
