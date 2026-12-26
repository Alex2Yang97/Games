// 配乐：一段主题旋律《归灯》，按情绪换速度、和声和乐器。过场、追逐、交火、结局都由它变化而来。
const mtof = (n) => 440 * 2 ** ((n - 69) / 12);
// 主题：[音高, 拍数]，D 大调，八小节
const TUNE = [[78, 1.5], [76, 0.5], [74, 1], [69, 1], [76, 1.5], [78, 0.5], [76, 2], [74, 1.5], [76, 0.5], [78, 1], [81, 1], [83, 2], [81, 2], [78, 1.5], [76, 0.5], [74, 1], [69, 1], [71, 1.5], [74, 0.5], [76, 2], [78, 1], [76, 1], [74, 1], [76, 1], [74, 4]];
const MAJ = [[50, 57, 62, 66], [49, 57, 61, 64], [47, 54, 59, 62], [43, 55, 59, 62], [50, 57, 62, 66], [43, 55, 59, 62], [45, 57, 61, 64], [50, 57, 62, 66]], MIN = [[47, 54, 59, 62], [43, 55, 59, 62], [50, 57, 62, 66], [45, 57, 61, 64], [47, 54, 59, 62], [43, 55, 59, 62], [42, 54, 58, 61], [47, 54, 59, 62]];
const AT = new Map(); { let b = 0; for (const [n, d] of TUNE) { AT.set(Math.round(b * 4), [n, d]); b += d; } } // 十六分音符位置 → 音
const MOOD = {
  title: { bpm: 66, ch: MAJ, mel: 'piano', arp: 0.35, pad: 0.5, rest: 8 }, home: { bpm: 70, ch: MAJ, mel: 'piano', arp: 0.5, pad: 0.32 }, light: { bpm: 104, ch: MAJ, mel: 'pluck', arp: 0.7, pad: 0.12, bass: 0.4 },
  sad: { bpm: 56, ch: MIN, mel: 'piano', arp: 0.22, pad: 0.55, shift: 0 }, tense: { bpm: 84, ch: MIN, pulse: 0.7, pad: 0.4, low: 1 }, tape: { bpm: 54, ch: MIN, mel: 'box', arp: 0.16, pad: 0.42 },
  finale: { bpm: 72, ch: MAJ, mel: 'both', arp: 0.9, pad: 1, bass: 0.7, grow: 1 }, wander: { bpm: 62, ch: MAJ, mel: 'piano', arp: 0.22, pad: 0.22, once: 1 },
  chase: { bpm: 138, ch: MIN, drive: 1, pad: 0.24 }, fight: { bpm: 118, ch: MIN, drive: 0.8, pad: 0.3, low: 0.6 }, race: { bpm: 144, ch: MAJ, drive: 0.9, pad: 0.18, mel: 'pluck' },
};
export class Score {
  constructor(a, out, rev, noise) {
    this.a = a; this.g = a.createGain(); this.g.gain.value = 0; this.g.connect(out); this.wet = a.createGain(); this.wet.gain.value = 0.55; this.g.connect(this.wet).connect(rev); this.noise = noise; this.mood = null; this.step = 0; this.nt = 0; this.k = 0; this.calm = 40;
    const w = (r) => a.createPeriodicWave(new Float32Array(r.length), new Float32Array(r)); this.pw = w([0, 1, 0.42, 0.2, 0.12, 0.05, 0.04, 0.02]); this.bw = w([0, 1, 0, 0.06, 0.34, 0, 0, 0.05]);
  }
  set(m) { if (m === this.want) return; this.want = m; }
  update(dt, vol) { // 换曲先淡出再起头
    const a = this.a, t = a.currentTime; if (this.want !== this.mood) { this.k = Math.max(0, this.k - dt * (this.mood === 'finale' ? 0.4 : 1.1)); if (this.k <= 0.02) { this.mood = this.want; this.step = 0; this.nt = t + 0.12; } } else this.k = Math.min(1, this.k + dt * (this.mood === 'chase' || this.mood === 'fight' ? 1.2 : 2.5)); this.g.gain.setTargetAtTime(this.mood ? this.k * vol : 0, t, 0.06); const M = MOOD[this.mood]; if (!M) return; const sx = 60 / M.bpm / 4; if (this.nt < t - 0.4) this.nt = t + 0.06; while (this.nt < t + 0.25) { this.play(M, this.step, this.nt, sx); this.nt += sx; this.step++; if (M.once && this.step > 132) { this.want = null; } }
  }
  tone(n, t, d, g, wave, att = 0.004, cut = 5200, pan = 0) { const a = this.a, o = a.createOscillator(), v = a.createGain(), f = a.createBiquadFilter(), p = a.createStereoPanner(); if (typeof wave === 'string') o.type = wave; else o.setPeriodicWave(wave); o.frequency.value = mtof(n); o.detune.value = (Math.random() - 0.5) * 5; f.type = 'lowpass'; f.frequency.setValueAtTime(cut, t); f.frequency.exponentialRampToValueAtTime(Math.max(300, cut * 0.25), t + d); v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(g, t + att); v.gain.exponentialRampToValueAtTime(0.0005, t + d); p.pan.value = pan; o.connect(f).connect(v).connect(p).connect(this.g); o.start(t); o.stop(t + d + 0.05); }
  string(n, t, d, g) { const a = this.a, v = a.createGain(), f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900 + g * 5000; f.Q.value = 0.3; v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(g, t + d * 0.35); v.gain.linearRampToValueAtTime(g * 0.8, t + d * 0.8); v.gain.linearRampToValueAtTime(0.0001, t + d * 1.25); for (const q of [-7, 6]) { const o = a.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(n); o.detune.value = q; o.connect(f); o.start(t); o.stop(t + d * 1.3); } f.connect(v).connect(this.g); }
  piano(n, t, d, g) { this.tone(n, t, Math.max(1.4, d * 1.7), g, this.pw, 0.004, 1500 + g * 9000, (n - 70) / 60); }
  box(n, t, g) { this.tone(n, t, 1.7, g, this.bw, 0.002, 7000, 0.15); }
  hit(t, d, g, f, type) { const a = this.a, b = a.createBufferSource(), q = a.createBiquadFilter(), v = a.createGain(); b.buffer = this.noise; q.type = type; q.frequency.value = f; v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(0.0006, t + d); b.connect(q).connect(v).connect(this.g); b.start(t, Math.random(), d + 0.03); }
  drum(t, f, g, d = 0.28) { const a = this.a, o = a.createOscillator(), v = a.createGain(); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.36, t + d * 0.6); v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(0.001, t + d); o.connect(v).connect(this.g); o.start(t); o.stop(t + d + 0.02); }
  play(M, st, t, sx) {
    const s = st % 16, bar = Math.floor(st / 16), C = M.ch[bar % 8], beat = sx * 4, grow = M.grow ? Math.min(1, 0.35 + bar / 10) : 1, minor = M.ch === MIN;
    if (s === 0 && M.pad) for (const n of C.slice(1)) this.string(n + (M.grow && bar > 7 ? 12 : 0), t, beat * 4, 0.052 * M.pad * grow); if (s === 0 && (M.low || M.grow)) this.string(C[0] - 12, t, beat * 4, 0.06 * (M.low || grow));
    if (M.arp && s % 2 === 0) { const L = [0, 1, 2, 3, 2, 3, 1, 2], n = C[L[(s / 2) % 8]], skip = M.arp < 0.4 && s % 4; if (!skip) (M.mel === 'pluck' ? this.tone(n + 12, t, 0.3, 0.07 * M.arp, 'triangle', 0.003, 3000) : M.mel === 'box' ? this.box(n + 24, t, 0.03) : this.piano(n, t, beat, 0.075 * M.arp * grow)); }
    if (M.bass && (s === 0 || s === 8 || s === 14)) this.tone(C[0] - (C[0] > 45 ? 12 : 0), t, beat * 1.6, 0.2 * M.bass * grow, 'triangle', 0.01, 600);
    const q = AT.get((st - (M.rest || 0) * 2) % 128), rest = M.rest && bar % 12 > 9; if (M.mel && q && bar > (M.mel === 'pluck' || M.grow ? -1 : 0) && !rest) { const n = q[0] - (minor ? 3 : 0), d = q[1] * beat, h = 0.92 + Math.random() * 0.16; if (M.mel === 'piano') this.piano(n, t + Math.random() * 0.012, d, 0.17 * h); else if (M.mel === 'box') this.box(n + 12, t, 0.075 * h); else if (M.mel === 'pluck') this.tone(n, t, 0.42, 0.075 * h, 'triangle', 0.003, 3600); else { this.piano(n, t, d, 0.17 * h); this.string(n, t, d, 0.05 * grow); if (bar > 7) { this.piano(n + 12, t, d, 0.08); this.box(n + 12, t, 0.03); } } }
    if (M.pulse) { if (s % 4 === 0) this.tone(C[0] - 12, t, 0.34, 0.2 * M.pulse, 'triangle', 0.005, 420); if (s === 6 || s === 14) this.tone(C[1] + 1, t, 0.5, 0.025, 'sawtooth', 0.1, 900); if (s === 0 || s === 3) this.drum(t, 70, 0.3 * M.pulse, 0.3); }
    if (M.drive) { const k = M.drive, fill = bar % 4 === 3 && s > 11; if (s % 4 === 0 || s === 10) this.drum(t, 118, 0.52 * k); if (s === 4 || s === 12 || fill) this.hit(t, 0.14, 0.17 * k, 1700, 'highpass'); if (s % 2 === 0) this.hit(t, 0.03, 0.055 * k, 8000, 'highpass'); if (s % 2 === 0 || s === 7 || s === 15) this.tone(C[0] - 12 + (s === 6 || s === 14 ? 12 : 0), t, 0.17, 0.2 * k, 'sawtooth', 0.004, 700); if (bar > 1 && [0, 3, 6, 8, 11, 14].includes(s)) this.tone(C[1 + (s % 3)] + 12, t, 0.2, 0.05 * k, 'square', 0.004, 2100); if (bar % 8 > 3 && s % 8 === 0) this.string(C[3] + 12, t, beat * 2, 0.04 * k); }
    if (M.grow && (s === 0 || (bar % 4 === 3 && s > 7 && s % 2 === 0)) && bar > 3) this.drum(t, 88, 0.4 * grow, 0.6);
  }
  note() { [81, 83, 86, 83, 81].forEach((n, i) => { const t = this.a.currentTime + 0.05 + i * 0.32; this.g.gain.setTargetAtTime(0.7, this.a.currentTime, 0.02); this.box(n + 12, t, 0.09); }); this.k = Math.max(this.k, 0.9); }
}
