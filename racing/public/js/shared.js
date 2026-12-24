// 电脑端和手机端共用的配色与道具图标
export const COLORS = [
  { name: '赤红', hex: '#e63329', ink: '#fff' }, { name: '钴蓝', hex: '#2368e8', ink: '#fff' }, { name: '明黄', hex: '#ffc61a', ink: '#15171c' }, { name: '草绿', hex: '#22a852', ink: '#fff' },
  { name: '橙', hex: '#ff7d1f', ink: '#15171c' }, { name: '紫', hex: '#8d4fe0', ink: '#fff' }, { name: '青', hex: '#1cc3d6', ink: '#15171c' }, { name: '粉', hex: '#ff6ca8', ink: '#15171c' },
];
const svg = (b) => `<svg viewBox="0 0 48 48" aria-hidden="true">${b}</svg>`;
export const ICONS = {
  boost: svg('<path d="M28 3 10 27h11l-3 18 20-26H26z" fill="#ffc61a" stroke="#15171c" stroke-width="2.5" stroke-linejoin="round"/>'),
  bomb: svg('<circle cx="21" cy="29" r="14" fill="#2b2f38" stroke="#15171c" stroke-width="2.5"/><path d="M30 18l5-6c2-3 6-2 7 1" fill="none" stroke="#a9743c" stroke-width="3.5" stroke-linecap="round"/><circle cx="42" cy="12" r="4" fill="#ff7d1f"/><path d="M13 27c0-4 3-7 6-8" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/>'),
  oil: svg('<path d="M24 4c8 11 13 17 13 25a13 13 0 0 1-26 0C11 21 16 15 24 4z" fill="#3a2f57" stroke="#15171c" stroke-width="2.5" stroke-linejoin="round"/><path d="M17 29c0 4 3 7 6 7" stroke="#b9a2ff" stroke-width="3" fill="none" stroke-linecap="round"/>'),
  shield: svg('<path d="M24 4l16 6v12c0 11-7 18-16 22C15 40 8 33 8 22V10z" fill="#1cc3d6" stroke="#15171c" stroke-width="2.5" stroke-linejoin="round"/><path d="M24 10v28c-6-3-10-9-10-16v-8z" fill="#fff" opacity=".45"/>'),
  rocket: svg('<path d="M42 6c-12 0-20 6-26 17l9 9C36 26 42 18 42 6z" fill="#fff" stroke="#15171c" stroke-width="2.5" stroke-linejoin="round"/><path d="M42 6c-5 0-9 1-12 3l9 9c2-3 3-7 3-12z" fill="#e63329"/><path d="M16 23l-9 3 5 5zM25 32l-3 9-5-5z" fill="#e63329" stroke="#15171c" stroke-width="2" stroke-linejoin="round"/><path d="M13 35l-8 8" stroke="#ff7d1f" stroke-width="5" stroke-linecap="round"/>'),
  emp: svg('<circle cx="24" cy="24" r="19" fill="none" stroke="#8d4fe0" stroke-width="4" stroke-dasharray="9 5"/><path d="M27 9L15 26h7l-2 13 13-17h-8z" fill="#d9c4ff" stroke="#15171c" stroke-width="2.2" stroke-linejoin="round"/>'),
};
