// A plaster ceiling medallion with acanthus leaves, as relief: five leaves, five shells with three berries between them, five pairs of scrolls behind the leaf tips.
// Everything is in shares of its radius. One tenth of the pattern is described, from the middle of a leaf (a = 0) to the middle of a shell (a = 36 degrees); the rest is mirrored.
const D = Math.PI / 180,
  W = 36 * D,
  gauss = (x, w) => Math.exp(-((x / w) ** 2)),
  step = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  },
  ball = (d, r) => (d < r ? Math.sqrt(r * r - d * d) : 0);
const fold = t => {
  const a = ((t % (2 * W)) + 2 * W) % (2 * W);
  return a > W ? 2 * W - a : a;
}; // angle from the nearest leaf
// the outline: how far the plate reaches at angle a, as the outermost edge of overlapping discs [distance, angle, radius]
const DISCS = [
  [0.785, 36, 0.18],
  [0.95, 36, 0.05],
  [0.79, 11, 0.092],
  [0.8, 0, 0.1],
  [0.9, 0, 0.07],
];
const reach = a => {
  let r = 0.76;
  for (const [c, q, p] of DISCS)
    for (const s of [a - q * D, a + q * D, a - 72 * D + q * D]) {
      const e = p * p - (c * Math.sin(s)) ** 2;
      if (e > 0 && Math.cos(s) > 0) r = Math.max(r, c * Math.cos(s) + Math.sqrt(e));
    }
  return r;
};
const edge = a => {
  let s = 0,
    w = 0;
  for (let k = -4; k <= 4; k++) {
    const g = gauss(k, 2.2);
    s += g * reach(fold(a + k * 0.45 * D));
    w += g;
  }
  return s / w;
};
// the lobes of a leaf: [angle, how far out, half its width]
const LOBES = [
  [0, 0.7, 8],
  [12.5, 0.655, 6.5],
  [22, 0.6, 5.5],
  [30, 0.53, 5],
];
const height = (r, a, E) => {
  const q = W - a,
    u = r * Math.cos(a),
    v = r * Math.sin(a),
    s = r * Math.cos(q),
    t = r * Math.sin(q); // u, v: along and beside the leaf; s, t: along and beside the shell's line
  let h =
    0.035 +
    0.06 * step(0.8, 0.2, r) +
    0.022 * gauss(E - r - 0.03, 0.02) * step(0.68, 0.76, r) +
    0.004 * Math.cos((a / W) * Math.PI * 16) * step(0.56, 0.62, r) * step(0.78, 0.72, r);
  {
    const fan = 0.42 + 0.58 * step(0.16, 0.5, r),
      b = a / D / fan;
    let L = 0,
      lobe = 0,
      near = 99;
    for (const [c, l, w] of LOBES) {
      const d = Math.abs(b - c) / w,
        e = l * (1 - 0.13 * d * d);
      if (e > L) {
        L = e;
        lobe = d;
      }
      near = Math.min(near, d);
    } // the leaf: lobes that fan out from its foot, hollow along their middles, with cuts between them and tips that curl up
    const m = step(-0.004, 0.022, L - r);
    h +=
      m *
      (0.036 +
        0.03 * gauss(L - r - 0.035, 0.05) +
        0.016 * step(0.2, 0.5, r) * (lobe * lobe - 0.35) -
        0.03 * gauss(1.05 - Math.min(1.05, near), 0.16) * step(0.26, 0.5, r) +
        0.005 * Math.cos(lobe * 9) * step(0.3, 0.5, r)) *
      step(0.13, 0.2, r);
  }
  h += 0.02 * gauss(v, 0.013) * step(0.4, 0.46, u) * step(0.68, 0.56, u);
  for (const [c, p] of [
    [0.225, 0.026],
    [0.283, 0.023],
    [0.335, 0.02],
    [0.38, 0.017],
  ])
    h += 1.15 * ball(Math.hypot(u - c, v), p); // the leaf's rib, and the beads at its foot
  {
    const wide = 0.075 + 0.1 * Math.max(0, s - 0.3),
      d = s < 0.3 ? Math.hypot(s - 0.3, t) : t,
      on = step(0.62, 0.46, s) * step(0.12, 0.17, r),
      inside = step(wide, wide - 0.02, d) * on;
    h =
      h * (1 - inside) +
      (0.062 + 0.02 * step(0.2, 0.5, s)) * inside +
      0.042 * gauss(d - wide, 0.02) * on;
  } // the hollow between two leaves, with their rolled edges around it
  {
    const d = Math.hypot((s - 0.315) * (s > 0.315 ? 0.72 : 1), t);
    h += 0.036 * gauss(d - 0.036, 0.014) + 0.012 * gauss(d, 0.012);
    h += 0.034 * gauss(t, 0.0125) * step(0.345, 0.38, s) * step(0.76, 0.7, s);
  } // a drop in it, and its stem running out to the berries
  {
    const d = Math.hypot(s - 0.78, t);
    h += 0.03 * gauss(d - 0.15, 0.02) * step(0.7, 0.78, s) - 0.012 * step(0.12, 0.07, d);
    for (const [x, y] of [
      [0.745, 0.047],
      [0.835, 0],
    ])
      h = Math.max(h, 0.055 + 1.25 * ball(Math.hypot(s - x, t - y), 0.045));
    h +=
      1.1 * ball(Math.hypot(s - 0.95, t), 0.037) +
      0.012 * gauss(Math.hypot(s - 0.95, t) - 0.012, 0.008);
  } // the shell with three berries, and a bud at its tip
  {
    const x = r * Math.cos(a - 10.5 * D) - 0.79,
      y = r * Math.sin(a - 10.5 * D),
      d = Math.hypot(x, y),
      turn = Math.atan2(y, x) / (2 * Math.PI),
      m = step(0.088, 0.074, d);
    h +=
      m *
        (0.016 +
          0.026 * (0.5 + 0.5 * Math.cos(2 * Math.PI * (d / 0.037 - turn))) * step(0.018, 0.03, d)) +
      1.2 * ball(d, 0.023);
  } // a scroll
  {
    const d = Math.hypot(u - 0.905, v);
    h = Math.max(h, 0.045 + 1.05 * ball(d, 0.062));
    h +=
      0.014 * gauss(d - 0.034, 0.009) +
      0.02 * gauss(v, 0.02) * step(0.72, 0.78, u) * step(0.87, 0.83, u);
  } // the bud behind the leaf's tip
  return h;
};
let made; // the same for every medallion, so it is worked out once: rows from the hole out to the rim and up to the ceiling, [cos, sin, r, height, plain height], and how much light its hollows get
export const relief = (hole = 0.1) => {
  if (made) return made;
  const N = 360,
    M = 74,
    rows = [],
    T = Array.from({ length: N + 1 }, (_, i) => {
      const t = ((i % N) / N) * 2 * Math.PI;
      return [Math.cos(t), Math.sin(t), fold(t), edge(fold(t))];
    }),
    plain = (r, E) => 0.035 + 0.06 * step(0.8, 0.2, r) + 0.03 * step(1, 0.8, r / E);
  const put = (f, k) =>
    rows.push(
      T.map(([c, s, a, E]) => {
        const r = hole + (E - hole) * f;
        return [c, s, r, k * height(Math.max(r, 0.11), a, E), k * plain(r, E)];
      }),
    );
  put(0, 0.02);
  put(0, 0.8);
  for (let j = 0; j <= M; j++) put(0.004 + (0.984 * j) / M, 1);
  put(0.997, 0.85);
  put(1, 0.6);
  put(1, 0.01);
  // light in the hollows: how much of the open room a point sees (against the heights around it), and how squarely it faces a lamp hanging in the middle
  const H = rows.map(R => R.map(p => p[3])),
    get = (j, i) => H[Math.max(1, Math.min(rows.length - 2, j))][(i + N) % N],
    shade = rows.map((R, j) =>
      R.map(([, , r, h], i) => {
        if (j < 2 || j > rows.length - 3) return 0.95;
        let hid = 0,
          n = 0;
        const dr = 0.012,
          da = (r * 2 * Math.PI) / N;
        for (let k = 0; k < 12; k++)
          for (const l of [0.02, 0.045, 0.08]) {
            const x = l * Math.cos(k * 30 * D),
              y = l * Math.sin(k * 30 * D),
              jj = j + Math.round(x / dr),
              up = jj > rows.length - 3 || jj < 2 ? -0.02 : get(jj, i + Math.round(y / da)) - h;
            hid += Math.max(0, up) / Math.hypot(l, up);
            n++;
          }
        const sr = (get(j + 1, i) - get(j - 1, i)) / (2 * dr),
          sa = (get(j, i + 1) - get(j, i - 1)) / (2 * da),
          lamp = 0.55,
          face = Math.max(0, lamp + sr * r) / Math.hypot(sr, sa, 1) / Math.hypot(r, lamp),
          flat = lamp / Math.hypot(r, lamp);
        return Math.max(0.62, Math.min(1.12, (1 - (0.7 * hid) / n) * (0.72 + (0.3 * face) / flat)));
      }),
    );
  const soft = shade.map((R, j) =>
    R.map((v, i) => {
      let s = 0,
        w = 0;
      for (const a of [-1, 0, 1])
        for (const b of [-1, 0, 1]) {
          const g = a && b ? 1 : a || b ? 2 : 4;
          s += g * shade[Math.max(0, Math.min(rows.length - 1, j + a))][(i + b + N) % N];
          w += g;
        }
      return s / w;
    }),
  );
  return (made = { across: N + 1, rows: rows.length, points: rows.flat(), shade: soft.flat() });
};
