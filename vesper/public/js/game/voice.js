// 人物配音：用系统自带的离线语音念台词，每个角色固定一副嗓子。只挑本机语音，台词不会发到网上；没有合适的语音就只出字幕。
import { L, lang } from './i18n.js';

// 嗓音偏好（按顺序找，找不到就用同语言的任意一个）、音高、语速
const MAN = 'Reed|Eddy|Yunxi|Kangkang|Guy|David|Mark|Alex|Daniel', DEEP = 'Rocko|Yunjian|Yunyang|Kangkang|David|Ralph|Fred', OLD = 'Grandpa|Yunyang|Kangkang|George|Ralph|Fred', WOMAN = 'Sandy|Tingting|Xiaoxiao|Yaoyao|Aria|Jenny|Samantha|Zira', AUNT = 'Shelley|Grandma|Xiaoyi|Huihui|Jenny|Zira|Samantha', GIRL = 'Flo|Xiaoyi|Yaoyao|Ana|Samantha|Kathy';
export const ROLES = { 岑舟: [MAN, 0.98, 1.06], 莫姨: [AUNT, 0.95, 1.02], 阿柴: ['Eddy|Reed|Yunxi|Guy|Mark|Alex', 1.14, 1.16], 白鹭: [WOMAN, 0.96, 1.08], 老鲸: [DEEP, 0.72, 0.95], 岑海: [OLD, 0.9, 0.98], 海叔: [OLD, 1, 1], 收账人: [DEEP, 0.9, 1.08], 小满: [GIRL, 1.12, 1.08], 苇伯: [OLD, 0.86, 0.92], 林砚: [WOMAN, 1.05, 1.12], 阿飞: [MAN, 1.1, 1.12], 罗姐: [AUNT, 0.86, 1.08], 阿禾: [GIRL, 1.02, 1.05] };
const ANY = [[MAN, 1.05, 1.1], [WOMAN, 1.04, 1.1], [AUNT, 1, 1.05], [DEEP, 1, 1.08], [GIRL, 1, 1.1], [OLD, 1.05, 1.05]], JUNK = /Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Wobble|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Zarvox|Junior/;
export const role = (who) => { const k = Object.keys(ROLES).find((n) => who.startsWith(n)); if (k) return ROLES[k]; let h = 7; for (const c of who) h = (h * 31 + c.charCodeAt(0)) >>> 0; return ANY[h % ANY.length]; };
export const pick = (list, who, lg) => { const V = list.filter((v) => v.localService && v.lang.replace('_', '-').toLowerCase().startsWith(lg === 'zh' ? 'zh-cn' : 'en-') && !JUNK.test(v.name)); if (!V.length) return null; const near = lg === 'zh' ? V : [...V].sort((a, b) => /US|GB/.test(b.lang) - /US|GB/.test(a.lang)); for (const n of role(who)[0].split('|')) { const v = near.find((q) => q.name.includes(n)); if (v) return v; } return near[0]; };

export class Voice {
  constructor(set) { this.set = set; this.s = globalThis.speechSynthesis; this.busy = false; this.id = 0; this.list = []; const get = () => { this.list = this.s.getVoices(); }; if (this.s) { get(); this.s.addEventListener?.('voiceschanged', get); } }
  get on() { return !!(this.s && this.set.voice && this.set.vol > 0.01); }
  hush() { this.id++; this.busy = false; clearTimeout(this.w); if (this.s && (this.s.speaking || this.s.pending)) this.s.cancel(); }
  say(who, text) {
    this.hush(); if (!this.on || !text) return; const lg = lang, v = pick(this.list, who, lg); if (!v) return; const r = role(who), u = new SpeechSynthesisUtterance(L(text).replace(/[“”「」《》]/g, '').replace(/…+|\.\.\./g, lg === 'zh' ? '，' : ', ')), id = this.id; u.voice = v; u.lang = v.lang; u.pitch = r[1]; u.rate = r[2]; u.volume = Math.min(1, this.set.vol * 1.15);
    const done = () => { if (id === this.id) { this.busy = false; clearTimeout(this.w); } }; u.onend = u.onerror = done; u.onstart = () => { if (id === this.id) { clearTimeout(this.w); this.w = setTimeout(done, 16000); } }; this.busy = true; this.u = u; this.w = setTimeout(done, 1500); setTimeout(() => { if (id === this.id) this.s.speak(u); }, 40);
  }
}
