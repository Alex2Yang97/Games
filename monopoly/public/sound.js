// Every sound is synthesised, so there is nothing to download.
const Sound = (() => {
  let ctx, out, noise, on = true;
  try { on = localStorage.getItem('sound') !== 'off'; } catch {}
  function unlock() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ctx) {
      ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      out = ctx.createGain(); out.gain.value = 0.8; out.connect(comp); comp.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  }
  for (const e of ['pointerdown', 'touchend', 'keydown']) addEventListener(e, unlock, { passive: true });

  function env(at, peak, dur, attack = 0.002) {
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + attack); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    g.connect(out); return g;
  }
  function tone(at, f, dur, peak, type = 'sine', to) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, at);
    if (to) o.frequency.exponentialRampToValueAtTime(to, at + dur);
    o.connect(env(at, peak, dur)); o.start(at); o.stop(at + dur + 0.02);
  }
  function hiss(at, dur, peak, type, f, to, q = 1, attack) {
    const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true;
    const b = ctx.createBiquadFilter(); b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, at);
    if (to) b.frequency.exponentialRampToValueAtTime(to, at + dur);
    s.connect(b); b.connect(env(at, peak, dur, attack)); s.start(at, Math.random() * 0.8); s.stop(at + dur + 0.02);
  }
  const clink = (at, v = 1) => {
    const f = 2700 + Math.random() * 900;
    tone(at, f, 0.07, 0.13 * v); tone(at, f * 1.51, 0.05, 0.08 * v); tone(at, f * 2.27, 0.03, 0.04 * v);
    hiss(at, 0.025, 0.25 * v, 'bandpass', 4200, 0, 1.5);
  };
  const S = {
    chip: (t) => clink(t),
    chips: (t) => { for (let i = 0; i < 6; i++) clink(t + i * 0.045 + Math.random() * 0.02, 0.9 - i * 0.08); },
    cascade: (t) => { for (let i = 0; i < 22; i++) clink(t + i * 0.05 + Math.random() * 0.03, 0.75); },
    check: (t) => { for (const d of [0, 0.13]) { tone(t + d, 170, 0.09, 0.7, 'sine', 80); hiss(t + d, 0.03, 0.35, 'lowpass', 900); } },
    fold: (t) => hiss(t, 0.28, 0.32, 'bandpass', 2600, 500, 0.8, 0.05),
    card: (t) => { hiss(t, 0.09, 0.4, 'highpass', 2500, 0, 1, 0.02); tone(t + 0.06, 230, 0.04, 0.2, 'triangle'); },
    deal: (t) => { for (let i = 0; i < 6; i++) S.card(t + i * 0.1); },
    turn: (t) => { tone(t, 784, 0.35, 0.28, 'triangle'); tone(t + 0.12, 1175, 0.5, 0.28, 'triangle'); },
    nudge: (t) => { for (let i = 0; i < 3; i++) tone(t + i * 0.14, 620, 0.1, 0.25, 'square', 540); },
    allin: (t) => {
      hiss(t, 0.7, 0.3, 'bandpass', 300, 4000, 2, 0.5); tone(t, 90, 0.7, 0.3, 'sawtooth', 380);
      tone(t + 0.7, 120, 0.9, 0.9, 'sine', 32); hiss(t + 0.7, 0.4, 0.5, 'lowpass', 1400, 120);
      for (let i = 0; i < 9; i++) clink(t + 0.72 + i * 0.05);
    },
    win: (t) => {
      [523, 659, 784, 1047].forEach((f, i) => { tone(t + i * 0.1, f, 0.5, 0.2, 'triangle'); tone(t + i * 0.1, f * 2, 0.3, 0.06); });
      [523, 659, 784, 1047].forEach((f) => tone(t + 0.45, f, 1.1, 0.11, 'triangle')); S.cascade(t + 0.25);
    },
    lose: (t) => { tone(t, 330, 0.3, 0.16, 'triangle', 300); tone(t + 0.22, 247, 0.5, 0.16, 'triangle', 215); },
    pop: (t) => tone(t, 420, 0.1, 0.25, 'sine', 850),
    undo: (t) => tone(t, 700, 0.25, 0.22, 'triangle', 260),
  };
  return {
    play(name, delay = 0) { if (on && ctx?.state === 'running') S[name]?.(ctx.currentTime + 0.01 + delay); },
    get on() { return on; },
    toggle() { on = !on; try { localStorage.setItem('sound', on ? 'on' : 'off'); } catch {} unlock(); return on; },
  };
})();
