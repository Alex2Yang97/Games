// 音效与配乐：全部用 WebAudio 现场合成，没有音频文件。每种画风有自己的音色和曲子
let ac, out, bgm, noise, style = 'retro', muted = false;
try { muted = localStorage.getItem('mute') === '1'; } catch { /* 无痕模式 */ }
export const isMuted = () => muted;
export function setMuted(v) { muted = v; try { localStorage.setItem('mute', v ? '1' : '0'); } catch { /* 无痕模式 */ } if (out) out.gain.setTargetAtTime(v ? 0 : 0.55, ac.currentTime, 0.03); }
export function setTone(id) { style = id; }
export function unlock() {
  if (!ac) {
    ac = new AudioContext({ latencyHint: 'interactive' }); const c = ac.createDynamicsCompressor(); c.threshold.value = -16; c.ratio.value = 5;
    out = ac.createGain(); out.gain.value = muted ? 0 : 0.55; out.connect(c).connect(ac.destination); bgm = ac.createGain(); bgm.gain.value = 0.22; bgm.connect(out);
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume();
}
function tone(type, f0, f1, dur, vol, at = 0, to = out) {
  const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(to); o.start(t); o.stop(t + dur + 0.02);
}
function hiss(f0, f1, dur, vol, at = 0, to = out) {
  const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; s.loop = true; f.type = 'bandpass'; f.Q.value = 0.6; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f).connect(g).connect(to); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
}
const WAVE = { retro: 'square', modern: 'triangle', neon: 'sawtooth', paper: 'sine' };
const tune = (notes, gap, vol = 0.12) => notes.forEach((f, i) => tone(WAVE[style], f, f, gap * 1.7, vol, i * gap));
const FX = {
  shot: () => ({ retro: () => tone('square', 620, 110, 0.12, 0.11), modern: () => { hiss(1500, 180, 0.2, 0.55); tone('sine', 170, 45, 0.16, 0.45); }, neon: () => tone('sawtooth', 1300, 190, 0.14, 0.1), paper: () => { tone('sine', 420, 160, 0.09, 0.28); hiss(2400, 1200, 0.05, 0.14); } })[style](),
  brick: () => (style === 'retro' ? hiss(2600, 700, 0.09, 0.35) : (hiss(1300, 300, 0.16, 0.45), style === 'paper' && hiss(4200, 2600, 0.12, 0.2))),
  clink: () => (style === 'modern' ? (tone('triangle', 1900, 1500, 0.09, 0.09), hiss(4200, 2600, 0.05, 0.16)) : tone(WAVE[style], 1150, 820, 0.05, 0.05)),
  hit: () => { hiss(900, 200, 0.2, 0.5); tone(WAVE[style], 260, 90, 0.16, 0.13); },
  boom: () => { if (style === 'retro') { hiss(1100, 90, 0.45, 0.9); tone('square', 130, 32, 0.4, 0.13); } else if (style === 'neon') { hiss(3200, 90, 0.55, 0.55); tone('sawtooth', 420, 32, 0.5, 0.2); } else if (style === 'paper') { hiss(1800, 260, 0.3, 0.6); tone('sine', 210, 60, 0.25, 0.4); } else { hiss(850, 55, 0.8, 1); tone('sine', 115, 28, 0.6, 0.7); } },
  baseboom: () => { hiss(900, 40, 1.5, 1); tone('sine', 90, 24, 1.2, 0.8); tone(WAVE[style], 300, 30, 1, 0.14); },
  basehit: () => { FX.hit(); tune([880, 660, 880, 660], 0.09, 0.1); },
  item: () => tune([784, 1047], 0.07, 0.08), pick: () => tune([523, 659, 784, 1047], 0.05), freeze: () => tune([1568, 1319, 1175, 988], 0.06, 0.08), dash: () => hiss(500, 2600, 0.2, 0.3), spawn: () => tone(WAVE[style], 220, 440, 0.18, 0.05),
  count: () => tone(WAVE[style], 440, 440, 0.15, 0.13), go: () => { tone(WAVE[style], 880, 880, 0.4, 0.14); tone(WAVE[style], 1320, 1320, 0.4, 0.06); }, join: () => tune([523, 784], 0.08), win: () => tune([523, 659, 784, 1047, 784, 1047], 0.12, 0.15), lose: () => tune([392, 349, 311, 262], 0.2, 0.13),
};
const last = {};
export function play(k) { if (!ac || ac.state !== 'running' || muted || !FX[k]) return; const n = performance.now(); if (n - (last[k] || 0) < 45) return; last[k] = n; FX[k](); }

// 配乐：十六分音符的步进音序器。[每分钟拍数, 根音, 和弦走向, 音阶, 旋律密度]
const SONG = { retro: [150, 57, [0, 0, 5, 7], [0, 3, 5, 7, 10], 0.6], modern: [96, 45, [0, 0, 3, 5], [0, 2, 3, 7, 8], 0.16], neon: [118, 53, [0, 8, 3, 10], [0, 3, 5, 7, 10], 0.42], paper: [108, 60, [0, 9, 5, 7], [0, 2, 4, 7, 9], 0.45] };
let on = 0, step = 0, next = 0; const hz = (m) => 440 * 2 ** ((m - 69) / 12), rnd = (s, k) => { const x = Math.sin(s * 12.9898 + k * 78.233) * 43758.5; return x - Math.floor(x); };
export function music(level) { on = level; } // 0 停  0.5 大厅  1 对战
setInterval(() => {
  if (!ac || ac.state !== 'running') return; if (next < ac.currentTime - 0.3) next = ac.currentTime + 0.05; const [bpm, root, prog, scale, dense] = SONG[style], len = 60 / bpm / 4, wave = WAVE[style];
  while (next < ac.currentTime + 0.18) {
    const at = Math.max(0, next - ac.currentTime), s = step % 16, bar = (step >> 4) % 4, n = root + prog[bar], bit = step % 64; next += len; step++; if (!on || muted) continue;
    if (on === 1) { if (s % 8 === 0) tone('sine', 120, 42, 0.14, 0.8, at, bgm); if (s % 8 === 4) hiss(1900, 900, 0.1, 0.4, at, bgm); if (s % 2 === 0) hiss(7800, 6800, 0.03, 0.14, at, bgm); }
    if (style === 'modern' ? s % 4 === 0 : s % 4 !== 1) tone(style === 'retro' ? 'triangle' : wave, hz(n - 12), hz(n - 12), len * 1.5, 0.24, at, bgm);
    if (rnd(bit, 1) < dense) { const m = n + 12 + scale[Math.floor(rnd(bit, 2) * 5)]; tone(wave, hz(m), hz(m), len * 1.8, wave === 'square' || wave === 'sawtooth' ? 0.09 : 0.2, at, bgm); }
    if (s === 0 && style !== 'retro') for (const k of [0, 7, 12]) tone('triangle', hz(n + k), hz(n + k), len * 14, 0.06, at, bgm);
  }
}, 60);
