// npm run assets:towel: picks up a bath towel by one point near its edge, lets it fall, hangs it on the pin of a `steel-pin-hook` and saves its shape in towel.js. Always gives the same result.
// Position based dynamics, as in cloth.mjs: points held together by links, moved by gravity, pushed out of the wall, the peg and each other. Feet; the wall at y 0 with the room toward -y, the peg's middle at z 0.
import fs from 'fs';
import { fileURLToPath } from 'url';
const LONG = 4.5,
  WIDE = 2.33,
  H = 0.045,
  THICK = 0.05,
  BEND = 0.05,
  HELD = [2.05, 0.3],
  TURN = 0.5,
  nx = Math.round(WIDE / H) + 1,
  ny = Math.round(LONG / H) + 1,
  n = nx * ny,
  hx = WIDE / (nx - 1),
  hy = LONG / (ny - 1);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  ease = t => {
    t = clamp(t, 0, 1);
    return t * t * (3 - 2 * t);
  },
  p = new Float64Array(n * 3),
  q = new Float64Array(n * 3);
const spots = Array.from({ length: n }, (_, k) => [
    (k % nx) * hx - HELD[1],
    ((k / nx) | 0) * hy - HELD[0],
  ]),
  far = Float64Array.from(spots, s => Math.hypot(...s)),
  held = [...far.keys()].filter(k => far[k] < 0.05),
  away = [0, -1.6, 0.35],
  home = [0, -0.127, 0.069 + THICK / 2];
spots.forEach(([v, u], k) => {
  const x = u * Math.cos(TURN) + v * Math.sin(TURN),
    y = -v * Math.cos(TURN) + u * Math.sin(TURN);
  p.set(
    [
      x,
      away[1] + y * 0.8,
      away[2] -
        far[k] * 0.5 +
        0.05 * Math.sin(u * 3.1 + 1) * Math.sin(v * 4 + 2) +
        0.03 * Math.sin(u * 7 + v * 5),
    ],
    k * 3,
  );
});
q.set(p);
const A = [],
  B = [],
  K = [],
  L = [];
for (let j = 0; j < ny; j++)
  for (let i = 0; i < nx; i++)
    for (const [a, b, f] of [
      [1, 0, 1],
      [0, 1, 1],
      [1, 1, 0.3],
      [-1, 1, 0.3],
      [2, 0, BEND],
      [0, 2, BEND],
      [4, 0, BEND * 0.5],
      [0, 4, BEND * 0.5],
    ]) {
      const I = i + a,
        J = j + b;
      if (I < 0 || I >= nx || J >= ny) continue;
      A.push((j * nx + i) * 3);
      B.push((J * nx + I) * 3);
      K.push(f);
      L.push(Math.hypot(a * hx, b * hy));
    }
const head = new Int32Array(65536),
  next = new Int32Array(n),
  key = (a, b, c) =>
    (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) & 65535,
  cell = v => Math.floor(v / THICK);
const apart = () => {
  head.fill(-1);
  for (let i = 0; i < n; i++) {
    const k = key(cell(p[i * 3]), cell(p[i * 3 + 1]), cell(p[i * 3 + 2]));
    next[i] = head[k];
    head[k] = i;
  }
  for (let i = 0; i < n; i++) {
    const a = i * 3,
      X = cell(p[a]),
      Y = cell(p[a + 1]),
      Z = cell(p[a + 2]);
    for (let u = -1; u < 2; u++)
      for (let v = -1; v < 2; v++)
        for (let w = -1; w < 2; w++)
          for (let o = head[key(X + u, Y + v, Z + w)]; o >= 0; o = next[o]) {
            if (
              o <= i ||
              (Math.abs((o % nx) - (i % nx)) < 3 && Math.abs(((o / nx) | 0) - ((i / nx) | 0)) < 3)
            )
              continue;
            const b = o * 3,
              x = p[b] - p[a],
              y = p[b + 1] - p[a + 1],
              z = p[b + 2] - p[a + 2],
              d2 = x * x + y * y + z * z;
            if (d2 >= THICK * THICK) continue;
            const d = Math.sqrt(d2) || 1e-9,
              g = ((d - THICK) / d) * 0.5;
            p[a] += x * g;
            p[a + 1] += y * g;
            p[a + 2] += z * g;
            p[b] -= x * g;
            p[b + 1] -= y * g;
            p[b + 2] -= z * g;
            for (let c = 0; c < 3; c++) {
              const s = (p[a + c] - q[a + c] - (p[b + c] - q[b + c])) * 0.1;
              p[a + c] -= s;
              p[b + c] += s;
            }
          }
  }
};
const PEG = 0.02 + THICK / 2;
let at = away;
const run = (steps, damp, move, gravity = 0.0009) => {
  for (let s = 0; s < steps; s++) {
    if (move) at = move(ease(s / steps));
    for (let i = 0; i < n * 3; i++) {
      const v = clamp((p[i] - q[i]) * damp, -0.04, 0.04);
      q[i] = p[i];
      p[i] += v - (i % 3 === 2 ? gravity : 0);
    }
    for (let t = 0; t < 10; t++) {
      const m = A.length;
      for (let e = 0; e < m; e++) {
        const l = t % 2 ? m - 1 - e : e,
          a = A[l],
          b = B[l],
          x = p[b] - p[a],
          y = p[b + 1] - p[a + 1],
          z = p[b + 2] - p[a + 2],
          d = Math.sqrt(x * x + y * y + z * z) || 1e-9,
          g = ((d - L[l]) / d) * K[l] * 0.5;
        p[a] += x * g;
        p[a + 1] += y * g;
        p[a + 2] += z * g;
        p[b] -= x * g;
        p[b + 1] -= y * g;
        p[b + 2] -= z * g;
      }
      if (t % 3 === 1) apart();
      for (let i = 0; i < n; i++) {
        const k = i * 3,
          x = p[k] - at[0],
          y = p[k + 1] - at[1],
          z = p[k + 2] - at[2],
          d = Math.hypot(x, y, z),
          f = far[i] * 1.01;
        if (d > f) {
          const g = f / d;
          p[k] = at[0] + x * g;
          p[k + 1] = at[1] + y * g;
          p[k + 2] = at[2] + z * g;
        } /* no thread can reach further than its length */
        if (p[k + 1] > -THICK / 2) {
          p[k + 1] = -THICK / 2;
          p[k] -= (p[k] - q[k]) * 0.4;
          p[k + 2] -= (p[k + 2] - q[k + 2]) * 0.4;
        }
        if (p[k + 1] > -0.15) {
          const r = Math.hypot(p[k], p[k + 2]) || 1e-9;
          if (r < PEG) {
            p[k] *= PEG / r;
            p[k + 2] = (p[k + 2] * PEG) / r;
          }
        }
      }
      for (const k of held) {
        p[k * 3] = at[0] + spots[k][1] * 0.5;
        p[k * 3 + 1] = at[1] + spots[k][0] * -0.3;
        p[k * 3 + 2] = at[2] - far[k] * 0.6;
      }
    }
  }
};
const go = (a, b) => t => a.map((v, c) => v + (b[c] - v) * t),
  over = [home[0], home[1], home[2] + 0.12],
  t0 = Date.now();
run(380, 0.985);
run(260, 0.97, go(away, over));
run(80, 0.96, go(over, home));
run(320, 0.97);
run(120, 0.85);
for (let t = 0; t < 4; t++) {
  const o = p.slice();
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const c = (j * nx + i) * 3,
        l = [];
      const side = i === 0 || i === nx - 1,
        end = j === 0 || j === ny - 1;
      if (!side) l.push(c - 3, c + 3);
      if (!end) l.push(c - nx * 3, c + nx * 3);
      if (!l.length) continue;
      for (let e = 0; e < 3; e++)
        p[c + e] = o[c + e] * 0.5 + (0.5 * l.reduce((s, k) => s + o[k + e], 0)) / l.length;
    }
} // the smallest creases ironed out
const low = Math.min(...Array.from({ length: n }, (_, k) => p[k * 3 + 2]));
for (let z = 0; z > low; z -= 0.3) {
  const r = [...Array(n).keys()].filter(k => Math.abs(p[k * 3 + 2] - z) < 0.06),
    f = c => {
      const v = r.map(k => p[k * 3 + c]);
      return `${Math.min(...v).toFixed(2)}..${Math.max(...v).toFixed(2)}`;
    };
  console.log(z.toFixed(1), 'x', f(0), ' y', f(1));
}
console.log(
  'lowest',
  low.toFixed(2),
  `${nx} x ${ny} points`,
  ((Date.now() - t0) / 1000).toFixed(0),
  's',
);
const N = new Float64Array(n * 3);
for (let j = 0; j < ny; j++)
  for (let i = 0; i < nx; i++) {
    const g = (i, j) => (clamp(j, 0, ny - 1) * nx + clamp(i, 0, nx - 1)) * 3,
      [a, b, c, d] = [g(i - 1, j), g(i + 1, j), g(i, j - 1), g(i, j + 1)],
      u = [0, 1, 2].map(e => p[b + e] - p[a + e]),
      v = [0, 1, 2].map(e => p[d + e] - p[c + e]),
      m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
      l = Math.hypot(...m) || 1;
    N.set(
      m.map(x => x / l),
      g(i, j),
    );
  }
// how open each spot is on either side: what part of its view other cloth close by takes up
const open = [1, -1].map(s =>
  Uint8Array.from({ length: n }, (_, i) => {
    const a = i * 3,
      M = [N[a] * s, N[a + 1] * s, N[a + 2] * s];
    let sum = 0;
    for (let o = 0; o < n; o++) {
      const b = o * 3,
        x = p[b] - p[a] - M[0] * 0.02,
        y = p[b + 1] - p[a + 1] - M[1] * 0.02,
        z = p[b + 2] - p[a + 2] - M[2] * 0.02,
        d2 = x * x + y * y + z * z;
      if (d2 > 0.16) continue;
      const d = Math.sqrt(d2) || 1e-9,
        c = (x * M[0] + y * M[1] + z * M[2]) / d;
      if (c <= 0.05) continue;
      sum +=
        (((c * Math.abs(x * N[b] + y * N[b + 1] + z * N[b + 2])) / d) * hx * hy) /
        (Math.PI * (d2 + 0.0006));
    }
    return Math.round(255 * Math.exp(-0.75 * sum));
  }),
);
const pack = a => Buffer.from(a.buffer).toString('base64');
fs.writeFileSync(
  fileURLToPath(new URL('./towel.js', import.meta.url)),
  `// Made by towel.mjs (npm run assets:towel): do not edit. The middle of the cloth [across, along, base64 of x, y, z as 16 bit numbers, 4096 to the foot] and how open each side is (bytes)
export const TOWEL = { grid: [${nx}, ${ny}, '${pack(Int16Array.from(p, v => Math.round(v * 4096)))}'], open: ['${pack(open[0])}', '${pack(open[1])}'], low: ${low.toFixed(4)}, size: [${WIDE}, ${LONG}] };\n`,
);
