// The color of a lamp by its color temperature, as eyes used to warm rooms see it: 2700 K is the usual warm bulb of the kit ('#ffdfb5'), 4000 K looks white. Linear light, red = 1: [kelvin, green, blue]
const WARM = [
  [1800, 0.5, 0.1],
  [2000, 0.558, 0.145],
  [2200, 0.612, 0.207],
  [2400, 0.668, 0.305],
  [2700, 0.737, 0.462],
  [3000, 0.8, 0.61],
  [3500, 0.9, 0.83],
  [4000, 0.98, 1.04],
  [5000, 1.1, 1.42],
];
export const KELVIN = [1800, 5000];
export const warm = k => {
  k = Math.max(KELVIN[0], Math.min(KELVIN[1], k));
  let i = 0;
  while (i < WARM.length - 2 && k > WARM[i + 1][0]) i++;
  const a = WARM[i],
    b = WARM[i + 1],
    t = (k - a[0]) / (b[0] - a[0]);
  return [1, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
};
const lum = c => c[0] * 0.21 + c[1] * 0.72 + c[2] * 0.07;
// a linear color as '#rrggbb', at full strength
export const hex = c => {
  const top = Math.max(...c);
  return (
    '#' +
    c
      .map(v => {
        v /= top;
        return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055))
          .toString(16)
          .padStart(2, '0');
      })
      .join('')
  );
};
// the temperature that comes nearest to a linear color, in steps of 50
export const kelvinOf = c => {
  let best = 2700,
    d = 1e9;
  for (let k = KELVIN[0]; k <= KELVIN[1]; k += 50) {
    const w = warm(k),
      e = Math.abs(Math.log(w[2] / w[0]) - Math.log(Math.max(0.001, c[2]) / Math.max(0.001, c[0])));
    if (e < d) {
      d = e;
      best = k;
    }
  }
  return best;
};
// what to multiply a lamp's own linear color with to get another temperature, just as bright
export const tint = (c, k) => {
  const w = warm(k),
    s = lum(c) / lum(w);
  return w.map((v, i) => (v * s) / Math.max(0.001, c[i]));
};
