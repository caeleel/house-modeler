// What trees and low plants are made with: sums with points, keeping out of buildings, a repeatable dice, meshes, sticks

export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  len = a => Math.hypot(a[0], a[1], a[2]),
  unit = a => {
    const l = len(a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
  cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// the box to keep out of that holds p. `aim` = how far the plant is turned (radians), since the boxes are not turned with it
export const hits = (K, p) => {
  if (!K.avoid) return null;
  const s = Math.sin(K.aim || 0),
    k = Math.cos(K.aim || 0),
    x = p[0] * k - p[1] * s,
    y = p[0] * s + p[1] * k;
  return K.avoid.find(
    ([a, b, c]) => x > a[0] && x < a[1] && y > b[0] && y < b[1] && p[2] > c[0] && p[2] < c[1],
  );
};

// the pieces the low plants share: a repeatable dice, a mesh to add to, and the rough stand-in for soft light
export const dice = seed => {
    let s = (Math.imul(seed ?? 1, 2654435761) ^ 0x9e3779b9) >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  },
  mesh = () => ({ pos: [], nor: [], uv: [], tone: [], idx: [] });
export const quad = (m, q, n, uv, tone) => {
  const v = m.pos.length / 3;
  for (let i = 0; i < 4; i++) {
    m.pos.push(...q[i]);
    m.nor.push(...n);
    m.uv.push(...uv[i]);
    m.tone.push(...tone[i]);
  }
  m.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
};
export const standin = (R, spot, area, M) => {
  const m = { pos: [], nor: [], idx: [] },
    w = Math.sqrt(area / M);
  for (let i = 0; i < M; i++) {
    const g = spot(),
      e = unit([R() * 2 - 1, R() * 2 - 1, R() * 2 - 1.01]),
      x = unit(cross(e, Math.abs(e[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])),
      y = cross(e, x);
    for (const s of [1, -1]) {
      const v = m.pos.length / 3;
      for (const [a, b] of [
        [-0.5, -0.5],
        [0.5, -0.5],
        [0.5, 0.5],
        [-0.5, 0.5],
      ]) {
        m.pos.push(...add(add(add(g, x, a * w), y, b * w), e, s * 0.02));
        m.nor.push(...e.map(q => q * s));
      }
      m.idx.push(
        ...(s > 0 ? [v, v + 1, v + 2, v, v + 2, v + 3] : [v, v + 2, v + 1, v, v + 3, v + 2]),
      );
    }
  }
  return m;
};
export const clampTo = (v, m) => Math.max(-m, Math.min(m, v));
export const stick = (m, a, b, r, seg = 6) => {
  const d = unit(add(b, a, -1)),
    X = unit(cross(d, Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])),
    Y = cross(d, X),
    v = m.pos.length / 3;
  [
    [a, r],
    [b, r * 0.75],
  ].forEach(([p, q], k) => {
    for (let j = 0; j <= seg; j++) {
      const f = (j / seg) * 6.28319,
        N = X.map((u, c) => u * Math.cos(f) + Y[c] * Math.sin(f));
      m.pos.push(...add(p, N, q));
      m.nor.push(...N);
      m.uv.push(j / seg, k * len(add(b, a, -1)));
      m.tone.push(1, 1, 1, 0.5 + 0.3 * k);
    }
  });
  for (let j = 0; j < seg; j++) {
    const c = v + j,
      e = c + seg + 1;
    m.idx.push(c, c + 1, e, c + 1, e + 1, e);
  }
};
