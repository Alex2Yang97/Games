// 在后台生成一个街区的细节网格，算好后整块交还主线程。
import { Emit, emitDetail } from './build.js';
onmessage = ({ data: { key, list } }) => { const E = new Emit(), lamps = [], fit = []; for (const b of list) emitDetail(E, b, lamps, fit); const o = E.out(), L = new Float32Array(lamps), W = new Float32Array(fit); postMessage({ key, o, L, W }, [W.buffer, o.P.buffer, o.N.buffer, o.F.buffer, o.G.buffer, o.C.buffer, o.I.buffer, L.buffer]); };
