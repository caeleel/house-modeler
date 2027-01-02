// Plants that do not grow like a tree: hedges, flowers, grasses and ferns, big leaves on stalks, ground cover, cactus
import { KINDS } from './kinds.js';
import {
  add,
  len,
  unit,
  cross,
  hits,
  dice,
  mesh,
  quad,
  standin,
  clampTo,
  stick,
} from './plant-pieces.js';

// a clipped hedge: `spread` along x, `depth` along y; `fall` = how much lower the top is at the far x end; `foot` = how thick it is at the ground, as a share of the top (under 1 leans out); `loose` = how uneven it is: 0 is freshly cut, 1 overgrown
export function hedge(o) {
  const K = { ...KINDS.hedge, ...KINDS[o.kind], ...o },
    R = dice(K.seed),
    { height: H, spread: W } = K,
    D = K.depth ?? 2.5,
    loose = K.loose ?? 0.5,
    fall = K.fall || 0,
    foot = K.foot ?? 1,
    c = K.card,
    thick = u => foot + (1 - foot) * Math.min(1, u * 1.2) ** 0.8,
    top = x => H - fall * (x / W + 0.5),
    wood = mesh(),
    leaves = mesh(),
    h = H - fall / 2,
    sides = [
      [W * D, 0],
      [W * h, 1],
      [W * h, 2],
      [D * h, 3],
      [D * h, 4],
    ],
    area = sides.reduce((a, s) => a + s[0], 0),
    N = Math.min(12000, Math.round((area / (c * c)) * 2.4 * K.dense));
  const ph = Array.from({ length: 9 }, () => R() * 6.283),
    lump = (x, y, z) =>
      loose *
      (0.3 * Math.sin(x * 0.75 + ph[0] + Math.sin(y * 0.9 + z * 0.5 + ph[1])) +
        0.2 * Math.sin(x * 1.7 + z * 1.1 + ph[2]) * Math.sin(z * 1.4 + y * 1.3 + ph[3]) +
        0.13 * Math.sin(x * 3.3 + y * 2.1 + ph[4]) * Math.sin(z * 2.9 + x + ph[5])),
    sag = x => loose * (0.32 * Math.sin(x * 0.42 + ph[6]) + 0.16 * Math.sin(x * 1.05 + ph[7])),
    round = Math.min(D * 0.42, 0.35 + loose * 0.9); // bulges, a top that wanders, soft edges
  for (let i = 0; i < N; i++) {
    let t = R() * area,
      f = 0;
    while (f < 4 && t > sides[f][0]) t -= sides[f++][0];
    const deep = R() < 0.4,
      inn = deep ? c * 0.6 : c * 0.15 * R();
    let x = (R() - 0.5) * (W - c * 0.4),
      y = (R() - 0.5) * (D - c * 0.4),
      T = top(x) + sag(x),
      u = R();
    let [p, O] =
      f === 0
        ? [
            [x, y, T - c * 0.3 - inn],
            [0, 0, 1],
          ]
        : f < 3
          ? [
              [x, (f === 1 ? -1 : 1) * ((D / 2) * thick(u) - c * 0.3 - inn), u * (T - c * 0.4)],
              [0, f === 1 ? -1 : 1, 0],
            ]
          : [
              [
                (f === 3 ? -1 : 1) * (W / 2 - c * 0.3 - inn),
                y * thick(u),
                u * (top(f === 3 ? -W / 2 : W / 2) - c * 0.4),
              ],
              [f === 3 ? -1 : 1, 0, 0],
            ];
    {
      const a = (D / 2) * thick(Math.max(0, p[2]) / T) - c * 0.3 - inn,
        core = [
          Math.max(0, W / 2 - c * 0.3 - inn - round),
          Math.max(0, a - round),
          T - c * 0.3 - inn - round,
        ],
        q = [clampTo(p[0], core[0]), clampTo(p[1], core[1]), Math.min(p[2], core[2])],
        v = add(p, q, -1),
        l = len(v);
      if (l > 1e-6) {
        O = unit(add(unit(v), O, 0.25));
        if (l > round) p = add(q, v, round / l);
      }
      p = add(p, O, lump(...p));
    }
    const shoot = !deep && O[2] > 0.6 && R() < 0.3 * loose;
    if (shoot) p = add(p, [0, 0, 1], R() * 0.7 * loose); // young growth above the cut
    const j = [R() * 2 - 1, R() * 2 - 1, R() * 2 - 1],
      d = unit(add(add(O, [0, 0, shoot ? 2.5 : 0.7]), j, 0.75)),
      e = unit(cross(d, unit(add(O, [R() - 0.5, R() - 0.5, R() - 0.5], 1.3)))),
      z = c * (0.75 + R() * 0.5) * (deep ? 1.6 : 1),
      n = unit(add(add(O, [0, 0, 0.3]), j, 0.4)),
      b = 0.8 + R() * 0.4,
      a = (deep ? 0.22 : 0.85) * (0.6 + (0.4 * p[2]) / H);
    quad(
      leaves,
      [
        [-0.5, -0.4],
        [0.5, -0.4],
        [0.5, 0.6],
        [-0.5, 0.6],
      ].map(([s, l]) => add(add(p, e, s * z), d, l * z)),
      n,
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
      [0.7, 0.7, 1, 1].map(k => [b, b, b, a * k]),
    );
  }
  for (let x = -W / 2 + 0.6; x < W / 2; x += 1.6)
    stick(wood, [x, 0, 0], [x + R() * 0.4 - 0.2, R() * 0.4 - 0.2, top(x) * 0.7], 0.06);
  return {
    wood,
    leaves,
    bloom: mesh(),
    proxy: standin(
      R,
      () => {
        const x = (R() - 0.5) * W * 0.9;
        return [x, (R() - 0.5) * D * 0.6, (0.1 + R() * 0.8) * top(x)];
      },
      area * 0.9,
      70,
    ),
    trunk: 0.1,
    kind: K,
  };
}
// flowers on thin stems. type: 'iris' (three petals hanging, three standing), 'bell' (nodding, with a yellow heart), 'spray' (tiny ones all along the stem), 'daisy' (a flat head)
function blossom(K, R, wood, bloom, heart) {
  const { n, z, type, size } = K.flowers,
    H = K.height,
    S = K.spread,
    one = [1, 1, 1, 0.95],
    T = [one, one, one, one];
  const petal = (m, p, d, side, l, w) => {
    const nn = unit(cross(side, d));
    quad(
      m,
      [
        add(p, side, -w / 2),
        add(p, side, w / 2),
        add(add(p, d, l), side, w / 2),
        add(add(p, d, l), side, -w / 2),
      ],
      nn[2] < 0 ? nn.map(v => -v) : nn,
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
      T,
    );
  };
  const ring = (m, p, up, k, rise, l, w, a0) => {
    const X = unit(cross(up, Math.abs(up[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])),
      Y = cross(up, X);
    for (let i = 0; i < k; i++) {
      const a = a0 + (i / k) * 6.28319,
        o = X.map((v, c) => v * Math.cos(a) + Y[c] * Math.sin(a)),
        s = X.map((v, c) => Y[c] * Math.cos(a) - v * Math.sin(a));
      petal(
        m,
        p,
        unit(
          add(
            o.map(v => v * Math.cos(rise)),
            up,
            Math.sin(rise),
          ),
        ),
        s,
        l,
        w,
      );
    }
  };
  const disc = (m, p, up, s) => {
    const X = unit(cross(up, Math.abs(up[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])),
      Y = cross(up, X);
    quad(
      m,
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([a, b]) => add(add(p, X, a * s), Y, b * s)),
      up,
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
      T,
    );
  };
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + R(),
      q = Math.sqrt((i + 0.5) / n) * S * 0.3,
      h = H * (z[0] + (z[1] - z[0]) * R()),
      foot = [Math.cos(a) * q * 0.3, Math.sin(a) * q * 0.3, 0],
      top = [Math.cos(a) * q * 1.1, Math.sin(a) * q * 1.1, h],
      mid = [((foot[0] + top[0]) / 2) * 0.8, ((foot[1] + top[1]) / 2) * 0.8, h * 0.55];
    stick(wood, foot, mid, 0.009, 4);
    stick(wood, mid, top, 0.007, 4);
    const f = size * (0.85 + R() * 0.3),
      a0 = R() * 6;
    if (type === 'iris') {
      const up = unit([Math.cos(a) * 0.2, Math.sin(a) * 0.2, 1]);
      ring(bloom, top, up, 3, -0.25, f, f * 0.6, a0);
      ring(bloom, top, up, 3, 1.05, f * 0.85, f * 0.42, a0 + 1.047);
      ring(heart, add(top, up, 0.006), up, 3, -0.15, f * 0.4, f * 0.14, a0);
    }
    if (type === 'daisy') {
      const up = unit([Math.cos(a) * 0.35, Math.sin(a) * 0.35, 1]);
      disc(bloom, top, up, f * 0.55);
      disc(heart, add(top, up, 0.012), up, f * 0.17);
    }
    if (type === 'bell') {
      const e = add(top, [Math.cos(a), Math.sin(a), -0.3], 0.05);
      stick(wood, top, e, 0.006, 4);
      ring(bloom, e, [0, 0, -1], 5, 0.15, f * 0.9, f * 0.4, a0);
      ring(bloom, e, [0, 0, 1], 5, 1.25, f * 0.8, f * 0.24, a0 + 0.6);
      ring(heart, e, [0, 0, -1], 5, 1.25, f * 0.7, f * 0.3, a0);
    }
    if (type === 'spray')
      for (let k = 0; k < 34; k++) {
        const t = 0.45 + (0.55 * k) / 33,
          b = k * 2.39996,
          w = (1.05 - t) * 0.16 * H + 0.02,
          s = add(mid, add(top, mid, -1), (t - 0.45) / 0.55),
          e = add(s, [Math.cos(b) * w, Math.sin(b) * w, w * 0.5]);
        stick(wood, s, e, 0.003, 3);
        ring(bloom, e, unit([Math.cos(b), Math.sin(b), 0.3]), 4, 0.5, f, f * 0.7, b);
      }
  }
}
// grasses, ferns, rosettes: whole leaves bending out from one or more heads, each a strip with a picture of the leaf along it
export function leafy(o) {
  const K = { ...KINDS[o.kind], ...o },
    R = dice(K.seed),
    { height: H, spread: S } = K,
    wood = mesh(),
    leaves = mesh(),
    heads = [],
    [s0, s1] = K.stem,
    P = 5;
  for (let i = 0; i < K.heads; i++) {
    const a = i * 2.39996 + R(),
      t = K.heads > 1 ? i / (K.heads - 1) : 0,
      q = K.heads > 1 ? Math.sqrt(t) * (K.long ? 0.3 : 0.33) * S : 0;
    heads.push([Math.cos(a) * q, Math.sin(a) * q, H * (s1 - (s1 - s0) * t * (0.7 + R() * 0.3))]);
  }
  const L = K.tuft
    ? H * K.tuft
    : K.long
      ? S * K.long
      : K.heads > 1
        ? S * 0.36
        : s1
          ? S * 0.58
          : Math.max(H * 1.08, S * 0.58);
  heads.forEach((h, k) => {
    const foot = [h[0] * 0.25, h[1] * 0.25, 0];
    if (h[2] > 0.1 && K.bark) {
      const m = [
          (foot[0] + h[0]) / 2 + (R() - 0.5) * 0.1 * H,
          (foot[1] + h[1]) / 2 + (R() - 0.5) * 0.1 * H,
          h[2] * 0.5,
        ],
        r = H * K.girth;
      stick(wood, foot, m, r);
      stick(wood, m, h, r * 0.8);
    }
    for (let i = 0; i < K.n; i++) {
      const f = (i + 0.5) / K.n,
        az = i * 2.39996 + R() * 0.5 + k,
        e0 = K.rise[0] + (K.rise[1] - K.rise[0]) * f + (R() - 0.5) * 0.15,
        l = L * (K.form === 'leaves' && K.long && K.heads === 5 ? 1 - 0.55 * f : 0.75 + R() * 0.35),
        side = [-Math.sin(az), Math.cos(az), 0],
        b = 0.82 + R() * 0.36,
        W = l * K.wide;
      let p = [...h],
        e = e0;
      const row = [];
      for (let j = 0; j <= P; j++) {
        const d = [Math.cos(az) * Math.cos(e), Math.sin(az) * Math.cos(e), Math.sin(e)],
          n = unit(
            add(
              [-Math.cos(az) * Math.sin(e), -Math.sin(az) * Math.sin(e), Math.cos(e)],
              [0, 0, 0.5],
            ),
          );
        row.push([p, n]);
        if (j < P) {
          p = add(p, d, l / P);
          e -= (K.arch / P) * (0.8 + R() * 0.4);
          if (p[2] < 0.03) p[2] = 0.03;
          const hit = hits(K, p);
          if (hit) {
            const c = hit[2];
            if (c[1] - p[2] < 0.5) p[2] = c[1] + 0.02;
            else {
              p = [row.at(-1)[0][0], row.at(-1)[0][1], p[2]];
              e = Math.max(e, 0.9);
            }
          }
        }
      }
      for (let j = 0; j < P; j++) {
        const v = leaves.pos.length / 3;
        for (const [q, u, w] of [
          [row[j], -0.5, j],
          [row[j], 0.5, j],
          [row[j + 1], 0.5, j + 1],
          [row[j + 1], -0.5, j + 1],
        ]) {
          leaves.pos.push(...add(q[0], side, u * W));
          leaves.nor.push(...q[1]);
          leaves.uv.push(u + 0.5, 0.004 + (w / P) * 0.992);
          leaves.tone.push(b, b, b, 0.4 + (0.55 * w) / P);
        }
        leaves.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
      }
    }
  });
  const bloom = mesh(),
    heart = mesh();
  if (K.flowers) blossom(K, R, wood, bloom, heart);
  if (!wood.idx.length) stick(wood, [0, 0, 0], [0, 0, 0.05], 0.02);
  return {
    wood,
    leaves,
    bloom,
    heart,
    proxy: standin(
      R,
      () => [(R() - 0.5) * S * 0.6, (R() - 0.5) * S * 0.6, H * (0.2 + R() * 0.6)],
      S * H * 0.8,
      14,
    ),
    trunk: 0.02,
    kind: { bark: 'green stem', ...K },
  };
}
// big leaves on long stalks over a rounded mound: each lies outward and droops, more steeply lower down, so that they cover each other. `size` = the largest leaves, feet
export function hands(o) {
  const K = { ...KINDS[o.kind], ...o },
    R = dice(K.seed),
    { height: H, spread: S, against: W, size: B } = K,
    D = K.depth ?? (W ? S / 2 : S),
    wood = mesh(),
    leaves = mesh(),
    rx = S / 2 - B * 0.45,
    ry = (W ? D : D / 2) - B * 0.45,
    top = H - B * 0.2,
    k0 = R() * 6,
    N = 4;
  const at = (f, q, k) => {
    const lump = 1 + 0.11 * Math.sin(f * 3 + k0) + 0.1 * Math.sin(f * 6 + q * 4 + k0 * 2),
      c = Math.max(0, Math.cos(q)) ** 0.42 * k * lump;
    return [
      Math.cos(f) * rx * c,
      Math.sin(f) * ry * c - (W ? 0.12 : 0),
      Math.max(0.25, top * (0.2 + 0.8 * Math.sin(q) * (0.93 + 0.07 * lump)) * (0.55 + 0.45 * k)),
    ];
  };
  const keep = p => {
    const h = hits(K, p);
    if (!h) return p;
    let best = 1e9,
      m = null;
    for (const ax of [0, 1])
      for (const e of [0, 1]) {
        const g = Math.abs(p[ax] - h[ax][e]);
        if (g < best) {
          best = g;
          m = [ax, h[ax][e] + (e ? 0.01 : -0.01)];
        }
      }
    const q = [...p];
    q[m[0]] = m[1];
    return q;
  };
  const stems = Array.from({ length: 11 }, (_, i) => {
    const f = W ? (-Math.PI * (i + 0.5)) / 11 : i * 2.39996,
      e = at(f, 0.35 + R() * 1, 0.62),
      b = [e[0] * 0.3, e[1] * 0.3, 0],
      m = [e[0] * 0.5 + (R() - 0.5) * 0.2, e[1] * 0.5, e[2] * 0.5];
    stick(wood, b, m, 0.045);
    stick(wood, m, e, 0.034);
    return [m, e];
  });
  for (let i = 0; i < K.n; i++) {
    const inner = i % 4 === 3,
      u = (i + 0.5) / K.n,
      q = -0.18 + (u * 0.75 + (Math.asin(u) / 1.571) * 0.25) * 1.68 + (R() - 0.5) * 0.12,
      g = (i * 0.61803399 + R() * 0.06) % 1,
      f = W ? -Math.PI * (-0.04 + g * 1.08) : g * 2 * Math.PI,
      h = at(f, q, inner ? 0.72 : 0.93 + R() * 0.12);
    if (hits(K, h)) continue;
    const high = Math.min(1, Math.max(0, q / 1.4)),
      az = Math.atan2(Math.sin(f) * ry, Math.cos(f) * rx) + (R() - 0.5) * 0.9,
      b = B * (0.6 + R() * 0.4) * (inner ? 0.85 : 1),
      roll = (R() - 0.5) * 0.8,
      wave = R() * 6;
    let e = -0.75 + high * 1.05 + (R() - 0.5) * 0.6,
      p = [...h];
    const side = [-Math.sin(az), Math.cos(az), 0],
      rows = [];
    {
      let s = null,
        d = 1e9;
      for (const [m, t] of stems)
        for (const v of [0.3, 0.65, 1]) {
          const c = add(m, add(t, m, -1), v),
            l = len(add(c, h, -1)) + (c[2] > h[2] + 0.1 ? 0.5 : 0);
          if (l < d) {
            d = l;
            s = c;
          }
        }
      const mid = add(add(s, add(h, s, -1), 0.55), [0, 0, 1], 0.12 * Math.min(1, d));
      stick(wood, s, mid, 0.013, 4);
      stick(wood, mid, h, 0.01, 4);
    }
    const dir = e => [Math.cos(az) * Math.cos(e), Math.sin(az) * Math.cos(e), Math.sin(e)];
    p = add(p, dir(e), -0.34 * b); // the stalk ends a third of the way up the picture
    for (let j = 0; j <= N; j++) {
      const t = j / N,
        d = dir(e),
        n0 = cross(d, side),
        nn = n0[2] < 0 ? n0.map(v => -v) : n0,
        row = [];
      for (let c = 0; c <= N; c++) {
        const x = c / N - 0.5,
          sag = -1.1 * x * x + 0.05 * Math.sin(wave + c * 2.1 + j * 1.7),
          P = add(add(add(p, side, x * b), nn, sag * b * 0.6), [0, 0, 1], x * roll * b),
          n = unit(
            add(
              add(nn, side, 1.1 * x + 0.15 * Math.sin(wave + c * 2.1)),
              [Math.cos(az), Math.sin(az), 0],
              0.1,
            ),
          );
        row.push([keep(P), n]);
      }
      rows.push(row);
      p = add(p, d, b / N);
      if (j) e -= 0.2 + R() * 0.06;
    }
    const old = !inner && q < 0.3 && R() < 0.1,
      v = 0.8 + R() * 0.3,
      fresh = Math.max(0, high - 0.45) * (0.5 + R() * 0.7),
      rgb = old
        ? [3.4, 1.75, 0.9]
        : [v * (1 + fresh * 0.9), v * (1 + fresh * 0.42), v * (1 + fresh * 0.1)],
      deep = inner ? 0.3 : 0.55 + 0.4 * high;
    for (let j = 0; j < N; j++)
      for (let c = 0; c < N; c++) {
        const s = leaves.pos.length / 3;
        for (const [J, C] of [
          [j, c],
          [j, c + 1],
          [j + 1, c + 1],
          [j + 1, c],
        ]) {
          const [P, n] = rows[J][C];
          leaves.pos.push(...P);
          leaves.nor.push(...n);
          leaves.uv.push(C / N, 0.004 + (J / N) * 0.992);
          leaves.tone.push(...rgb, deep);
        }
        leaves.idx.push(s, s + 1, s + 2, s, s + 2, s + 3);
      }
  }
  return {
    wood,
    leaves,
    bloom: mesh(),
    heart: mesh(),
    proxy: standin(R, () => at(W ? -Math.PI * R() : R() * 6.28, R() * 1.4, 0.8), S * H * 1.1, 24),
    trunk: 0.05,
    kind: K,
  };
}
// ground cover: short sprigs all over a circle `spread` wide, in low swells, some patches higher and greyer than others; `bare` = radius left open around the middle
export function carpet(o) {
  const K = { ...KINDS[o.kind], ...o },
    R = dice(K.seed),
    { height: H, spread: S } = K,
    wood = mesh(),
    leaves = mesh(),
    c = K.card,
    N = Math.min(7000, Math.round(((Math.PI * S * S) / 4 / (c * c)) * 11 * K.dense)),
    f = Array.from({ length: 6 }, () => R() * 6.283),
    swell = (x, y) =>
      0.5 +
      0.28 * Math.sin(x * 2.3 + f[0] + Math.sin(y * 1.9 + f[1])) +
      0.22 * Math.sin(y * 3.7 + f[2] + Math.sin(x * 3.1 + f[3]));
  for (let i = 0; i < N; i++) {
    const a = R() * 6.283,
      q = (Math.sqrt(R()) * S) / 2,
      x = Math.cos(a) * q,
      y = Math.sin(a) * q;
    if (q < (K.bare || 0) * (0.7 + R() * 0.6)) continue;
    const w = swell(x, y),
      z = c * (0.7 + R() * 0.5),
      top = H * (0.45 + 0.55 * w),
      b = R() * 6.283,
      lean = 0.5 + R() * 0.9,
      d = [Math.cos(b) * Math.sin(lean), Math.sin(b) * Math.sin(lean), Math.cos(lean)],
      e = [-Math.sin(b), Math.cos(b), 0],
      p = [x * (1 - z / S), y * (1 - z / S), Math.max(0, top - z * Math.cos(lean)) * R()],
      v = 0.8 + R() * 0.35,
      g = (R() - 0.5) * 0.12 + (w - 0.5) * 0.1,
      n = unit([d[0] * 0.5, d[1] * 0.5, 1]);
    quad(
      leaves,
      [
        [-0.5, 0],
        [0.5, 0],
        [0.5, 1],
        [-0.5, 1],
      ].map(([s, l]) => add(add(p, e, s * z), d, l * z)),
      n,
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
      [0.35, 0.35, 0.95, 0.95].map(t => [v * (1 + g), v, v * (1 - g), t * (0.6 + 0.4 * w)]),
    );
  }
  stick(wood, [0, 0, 0], [0, 0, 0.05], 0.02);
  return {
    wood,
    leaves,
    bloom: mesh(),
    proxy: standin(
      R,
      () => {
        const a = R() * 6.283,
          q = Math.sqrt(R()) * S * 0.45;
        return [Math.cos(a) * q, Math.sin(a) * q, H * (0.2 + R() * 0.5)];
      },
      S * S * 0.7,
      24,
    ),
    trunk: 0.02,
    kind: { bark: 'green stem', ...K },
  };
}
// ribbed columns with a tuft of spines every inch along the ribs
export function cactus(o) {
  const K = { ...KINDS[o.kind], ...o },
    R = dice(K.seed),
    wood = mesh(),
    leaves = mesh(),
    n = K.ribs * 6,
    one = [1, 1, 1, 0.9];
  for (const [x, y, h, r] of [[0, 0, K.height, K.spread / 2], ...(K.arms || [])]) {
    const M = Math.max(6, Math.round(h / 0.3)),
      T = [
        ...Array.from({ length: M }, (_, i) => (i / M) * (h - r)),
        ...[0, 0.25, 0.5, 0.7, 0.85, 0.95, 1].map(t => h - r + r * t),
      ],
      w = T.map((z, i) =>
        i < M
          ? 0.9 + 0.1 * Math.min(1, z / (h * 0.3)) + (R() - 0.5) * 0.05
          : Math.sqrt(Math.max(0.0004, 1 - ((z - h + r) / r) ** 2)),
      ),
      v0 = wood.pos.length / 3,
      rib = a => 1 - 0.24 * (1 - Math.abs(Math.cos((K.ribs * a) / 2)) ** 1.3),
      a0 = R();
    T.forEach((z, i) => {
      const up = i < M ? 0 : (z - h + r) / r;
      for (let k = 0; k <= n; k++) {
        const a = (k / n) * 6.28319,
          q = rib(a),
          g = (rib(a + 0.01) - rib(a - 0.01)) / 0.02 / q,
          c = [Math.cos(a + a0), Math.sin(a + a0)],
          N = unit([
            (c[0] + c[1] * g) * Math.max(0.05, 1 - up),
            (c[1] - c[0] * g) * Math.max(0.05, 1 - up),
            up,
          ]),
          t = 0.72 + 1.25 * (q - 0.76);
        wood.pos.push(x + c[0] * r * w[i] * q, y + c[1] * r * w[i] * q, z);
        wood.nor.push(...N);
        wood.uv.push(a * r, z);
        wood.tone.push(t, t, t, 0.35 + (0.5 * (q - 0.76)) / 0.24);
        if (i && k < n) {
          const A = v0 + (i - 1) * (n + 1) + k,
            B = A + n + 1;
          wood.idx.push(A, A + 1, B + 1, A, B + 1, B);
        }
      }
    });
    for (let k = 0; k < K.ribs; k++)
      for (let z = 0.08; z < h - r * 0.4; z += 0.085) {
        const a = (k / K.ribs) * 6.28319 + a0,
          i = z > h - r ? Math.sqrt(1 - ((z - h + r) / r) ** 2) : 1,
          d = [Math.cos(a), Math.sin(a), 0],
          s = [-d[1], d[0], 0],
          p = [x + d[0] * r * i, y + d[1] * r * i, z],
          l = 0.035 + R() * 0.02;
        for (const e of [unit(add(s, [0, 0, 1], R() - 0.5)), unit(add([0, 0, 1], s, R() - 0.5))])
          quad(
            leaves,
            [add(p, e, -l), add(p, e, l), add(add(p, e, l), d, l), add(add(p, e, -l), d, l)],
            d,
            [
              [0, 0],
              [1, 0],
              [1, 0.8],
              [0, 0.8],
            ],
            [one, one, one, one],
          );
      }
  }
  return {
    wood,
    leaves,
    bloom: mesh(),
    proxy: standin(
      R,
      () => [(R() - 0.5) * K.spread * 0.5, (R() - 0.5) * K.spread * 0.5, R() * K.height],
      K.spread * K.height * 2,
      8,
    ),
    trunk: K.spread / 2,
    kind: K,
  };
}
