// 配乐播放：分轨同时循环，每 8 小节按编排换一次音量组合；氮气、追捕、最后一圈会把加强层推上来。
// 合成在后台线程做，播放交给 WebAudio，所以不占画面和操作的时间。
import { audio } from './audio.js';
import { SONGS, STEMS, SR } from './synth.js';
export const SONG_OF = { city: 'city', coast: 'coast', alpine: 'forest', canyon: 'canyon', harbor: 'harbor' }, VOLUME = [0, 0.32, 0.6, 1];
const ON = { drums: 1, bass: 1 }, ACT = {
  lobby: [{ light: 1, pad: 1, arp: 0.7 }, { light: 1, pad: 0.8, arp: 1, bass: 0.7 }, { light: 1, pad: 1, bass: 0.7, leadB: 0.5 }, { light: 1, pad: 1, arp: 0.8 }],
  intro: [{ light: 1, pad: 1, arp: 1 }],
  race: [{ ...ON, arp: 1, leadA: 1, hype: 0.8 }, { ...ON, arp: 1, pad: 0.5 }, { ...ON, leadB: 1, arp: 0.6, hype: 0.5 }, { ...ON, leadB: 1, pad: 0.7, hype: 0.8 }, { light: 1, pad: 1, arp: 1, build: 1, bass: 0.5 }, { ...ON, leadA: 1, pad: 0.7, arp: 0.8, hype: 1 }, { ...ON, hype: 1, arp: 0.7 }, { ...ON, leadA: 1, arp: 1, pad: 0.6 }],
  result: [{ ...ON, pad: 1, leadB: 0.7 }, { ...ON, pad: 1, arp: 1 }, { ...ON, pad: 1, leadA: 0.7 }, { light: 1, pad: 1, arp: 1, bass: 0.7 }],
};
const banks = new Map(); let worker = null, vol = 2, want = null, act = 'lobby', deck = null, heat = 0, bus = null, lp = null, out = null, duckTo = 0;
export function setVolume(v) { vol = v; if (out) out.gain.setTargetAtTime(VOLUME[v] * 0.9, audio().ac.currentTime, 0.08); }
/** 准备某条赛道的曲子（后台合成，只保留最近两首） */
export function prepare(place) {
  const id = SONG_OF[place]; if (!id || banks.has(id)) { if (id) { const b = banks.get(id); banks.delete(id); banks.set(id, b); } return; }
  banks.set(id, null); worker ??= Object.assign(new Worker(new URL('./synth.js', import.meta.url), { type: 'module' }), { onmessage: ({ data: d }) => { if (!banks.has(d.id)) return; banks.set(d.id, d); }, onerror: (e) => console.warn('配乐合成失败', e.message) }); worker.postMessage(id);
  for (const k of banks.keys()) if (banks.size > 2 && k !== id && k !== deck?.id) banks.delete(k);
}
export const title = (place) => { const s = SONGS[SONG_OF[place]]; return s ? `${s.name} · ${s.style} · ${s.bpm} BPM` : ''; };
/** 换场景：lobby 大厅、intro 赛前、race 比赛、result 成绩 */
export function scene(kind, place) { const id = SONG_OF[place]; if (place) prepare(place); if (act === kind && want === id) return; act = kind; want = id; if (deck && deck.id === id) { deck.k = 0; deck.next = 0; } }
function begin(ac, offset = 0, at = ac.currentTime + 0.04) { // 所有分轨在同一时刻开始，之后只动音量
  const d = banks.get(want); if (!d) return false; d.buf ??= STEMS.map((k) => { const b = ac.createBuffer(2, d.stems[k][0].length, SR); b.copyToChannel(d.stems[k][0], 0); b.copyToChannel(d.stems[k][1], 1); d.stems[k] = null; return b; });
  stop(0.05); const g = {}, src = STEMS.map((k, i) => { const s = ac.createBufferSource(), v = ac.createGain(); s.buffer = d.buf[i]; s.loop = true; v.gain.value = 0; s.connect(v).connect(bus); s.start(at, offset % d.dur); g[k] = v.gain; return s; }); deck = { id: want, dur: d.dur, t0: at - offset, g, src, k: 0, next: 0, mix: {} }; return true;
}
function stop(fade = 0.4) { if (!deck) return; const { ac } = audio(), t = ac.currentTime, d = deck; deck = null; for (const p of Object.values(d.g)) { p.cancelScheduledValues(t); p.setTargetAtTime(0, t, fade / 3); } for (const s of d.src) s.stop(t + fade + 0.1); }
/** 倒计时到 n 秒时，让过门正好在发车那一刻结束；发车时从头进高潮 */
export function countdown(n) { const { ac } = audio(); if (!ac || ac.state !== 'running' || !banks.get(want)) return; if (n === 0) { act = 'race'; begin(ac, 0, ac.currentTime + 0.01); } else if (deck && !deck.rise) { const d = deck.dur; if (begin(ac, d - n)) { deck.rise = true; deck.mix = { light: 1, pad: 1, build: 1.3, arp: 0.8 }; for (const [k, v] of Object.entries(deck.mix)) deck.g[k].setTargetAtTime(v, ac.currentTime + 0.04, 0.05); } } }
export const crash = () => { duckTo = performance.now() + 500; };
/** 每帧调用。heat 0–1：场面有多激烈；paused：菜单打开时变闷变轻 */
export function update(level, paused) {
  const { ac } = audio(); if (!ac || ac.state !== 'running') return; const t = ac.currentTime;
  if (!bus) { bus = ac.createGain(); lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 18000; lp.Q.value = 0.4; out = ac.createGain(); out.gain.value = VOLUME[vol] * 0.9; const c = ac.createDynamicsCompressor(); c.threshold.value = -10; c.ratio.value = 4; c.attack.value = 0.004; c.release.value = 0.12; bus.connect(lp).connect(c).connect(out).connect(audio().master); }
  heat += (level - heat) * 0.04; const low = paused ? 420 : performance.now() < duckTo ? 520 : act === 'lobby' ? 5200 : 18000; if (low !== lp.goal) { lp.goal = low; lp.frequency.cancelScheduledValues(t); lp.frequency.setTargetAtTime(low, t, low < 1000 ? 0.05 : 0.35); }
  if (!deck || deck.id !== want) { if (vol > 0 && banks.get(want)) begin(ac); else if (deck && banks.has(want)) stop(0.6); if (!deck) return; }
  if (deck.rise) return; const pos = (t - deck.t0) / deck.dur, block = Math.floor(pos + 0.02); // 提前一点点算下一段，正好在小节线上切换
  if (deck.next <= block || deck.act !== act) { const first = deck.act !== act; deck.act = act; if (first) deck.k = 0; const L = ACT[act]; let m = L[deck.k++ % L.length]; if (act === 'race' && m.light && heat > 0.55) m = L[5]; deck.mix = m; deck.next = block + 1; const at = first ? t : Math.max(t, deck.t0 + block * deck.dur); for (const k of STEMS) if (k !== 'hype') deck.g[k].setTargetAtTime(m[k] || 0, at, first ? 0.12 : 0.012); deck.hy = -1; }
  const hy = act === 'race' ? Math.min(1.25, Math.max(deck.mix.light ? 0 : deck.mix.hype || 0, heat * 1.25)) : 0; if (Math.abs(hy - (deck.hy ?? -1)) > 0.03) { deck.hy = hy; deck.g.hype.setTargetAtTime(hy, t, 0.09); }
}
export const state = () => ({ act, want, heat: +heat.toFixed(2), deck: deck && { id: deck.id, k: deck.k, mix: deck.mix, hy: deck.hy }, ready: [...banks].filter(([, v]) => v).map(([k]) => k), low: lp?.frequency.value });
