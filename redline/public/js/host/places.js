// 五个地点的光线、雾、调色和场景配置。颜色都是线性空间。
const deg = (v) => v;
export const PLACES = {
  city: {
    sky: { map: 'sky_dusk', gain: [0.035, 0.04, 0.075], sunU: 0.608, sunEl: 38, sunAz: 210, ground: [0.02, 0.02, 0.03], night: 0.5 }, sun: { color: [0.25, 0.33, 0.6], k: 0.32 }, env: 0.7,
    fog: { density: 0.0021, falloff: 0.008, base: 0, color: [0.034, 0.034, 0.062], sun: [0.06, 0.05, 0.085], max: 0.96 }, lampK: 5.2, wet: 0.92, rain: 1, beam: 1, spec: 0.5,
    glints: [[-20, 9, 30, 9, 14, [5, 2.6, 1.1]], [26, 8, 16, 8, 12, [1.2, 2.4, 5]], [-28, 12, -14, 8, 18, [4, 0.9, 2.6]], [18, 6, -30, 14, 7, [4.4, 3, 1.6]], [0, 34, 8, 1.6, 26, [16, 11, 6]], [9, 34, -6, 1.6, 22, [16, 11, 6]], [-34, 5, 6, 10, 5, [1, 3.4, 3]]],
    look: { expo: 1.25, bloom: 0.055, ssr: 1.25, rain: 1, sat: 1.1, contrast: 0.44, lift: [0.001, 0.002, 0.008], gain: [1.02, 0.99, 1.04], shaft: 0 }, ground: 'concrete', barrier: ['jersey', 'jersey'],
  },
  coast: {
    sky: { map: 'sky_sunset', gain: [1.1, 0.88, 0.74], sunU: 0.5945, sunEl: 6.5, sunAz: 148, haze: [0.05, 0.8], disc: [1.0, 0.72, 0.4], ground: [0.12, 0.09, 0.06] }, sun: { color: [1, 0.62, 0.32], k: 7.5 }, env: 0.62, shadow: true,
    fog: { density: 0.00062, falloff: 0.006, base: 0, color: [0.40, 0.42, 0.50], sun: [2.1, 1.15, 0.5], max: 0.92 }, lampK: 0, wet: 0, beam: 0,
    look: { expo: 0.92, bloom: 0.055, ssr: 0, sat: 1.14, contrast: 0.34, lift: [0.004, 0.004, 0.012], gain: [1.05, 1.0, 0.95], shaft: 0.42 }, ground: 'grass', barrier: ['rail', 'rail'], sea: -4,
    trees: { list: ['jaca', 'shade', 'island'], n: 1500, size: { jaca: [0.42, 0.68], shade: [1, 1.7], island: [0.9, 1.4] }, min: 5, max: 150 }, shrubs: { n: 1300 }, rocks: { n: 260 }, grass: { n: 17000, lo: [84, 82, 40], hi: [186, 172, 104], s: 1.0, seed: true, cover: 0.4, lawn: 90000, meadow: 26000 },
  },
  alpine: {
    sky: { map: 'sky_mist', gain: [1.3, 1.34, 1.3], sunU: 0.5303, sunEl: 34, sunAz: 60, haze: [0.12, 0.92], ground: [0.1, 0.11, 0.09] }, sun: { color: [1, 0.96, 0.88], k: 1.5 }, env: 0.85, shadow: true,
    fog: { density: 0.0034, falloff: 0.009, base: 0, color: [0.50, 0.535, 0.57], sun: [0.86, 0.83, 0.76], max: 0.985 }, lampK: 0, wet: 0.72, beam: 0.25,
    look: { expo: 0.98, bloom: 0.05, ssr: 1.0, sat: 0.98, contrast: 0.36, lift: [0.004, 0.008, 0.01], gain: [0.98, 1.0, 1.02], shaft: 0 }, ground: 'forest', barrier: ['rail', 'rail'],
    trees: { list: ['fir_a', 'fir_b', 'pine_b'], n: 6800, size: { fir_a: [0.6, 1.35], fir_b: [0.65, 1.5], pine_b: [0.65, 1.4] }, min: 3.2, max: 170 }, shrubs: { n: 900 }, rocks: { n: 240 }, grass: { n: 17000, lo: [44, 56, 22], hi: [122, 130, 64], s: 0.95, cover: 0.38, lawn: 95000, bare: 0.32, meadow: 34000 },
  },
  canyon: {
    sky: { map: 'sky_day', gain: [1.25, 1.2, 1.12], sunU: 0.595, sunEl: 40, sunAz: 235, disc: [1, 0.95, 0.85], ground: [0.22, 0.13, 0.08] }, sun: { color: [1, 0.9, 0.74], k: 6.6 }, env: 0.9, shadow: true,
    fog: { density: 0.00042, falloff: 0.004, base: 0, color: [0.50, 0.50, 0.55], sun: [0.95, 0.78, 0.6], max: 0.9 }, lampK: 0, wet: 0, beam: 0,
    look: { expo: 0.74, bloom: 0.045, ssr: 0, sat: 1.1, contrast: 0.36, lift: [0.006, 0.004, 0.004], gain: [1.05, 1.0, 0.95], shaft: 0 }, ground: 'sand', barrier: ['rail', 'rail'],
    trees: null, shrubs: { n: 1500, dry: true }, rocks: { n: 520, red: true }, grass: { n: 9000, lo: [120, 92, 48], hi: [222, 190, 122], s: 0.8, seed: true, cover: 0.47, lawn: 22000, bare: 0.52 },
  },
  harbor: {
    sky: { map: 'sky_dusk', gain: [0.42, 0.36, 0.38], sunU: 0.608, sunEl: 5, sunAz: 100, ground: [0.06, 0.05, 0.06] }, sun: { color: [1, 0.55, 0.42], k: 1.3 }, env: 0.75, shadow: true,
    fog: { density: 0.0011, falloff: 0.006, base: 0, color: [0.19, 0.14, 0.19], sun: [0.95, 0.42, 0.3], max: 0.95 }, lampK: 4.6, wet: 0.5, beam: 0.8, spec: 0.5,
    glints: [[0, 30, 10, 2, 24, [14, 8, 3.2]], [10, 30, -8, 2, 20, [14, 8, 3.2]]],
    look: { expo: 0.86, bloom: 0.055, ssr: 1.1, sat: 1.1, contrast: 0.4, lift: [0.003, 0.002, 0.009], gain: [1.04, 0.98, 1.0], shaft: 0.3 }, ground: 'concrete', barrier: ['jersey', 'jersey'], sea: -3,
  },
};
