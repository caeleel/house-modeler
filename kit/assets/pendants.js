// Hanging lamps with soft shades: thin skins with a bulb behind them, each skin drawn from both sides, since the light has to fall on the inner one to come through. z 0 = the lowest point.
const P2 = 2 * Math.PI,
  still = { solid: false };
// a skin of turned or wavy rings: at(angle, row 0 to rows - 1, further in) -> [x, y, z], rows going up (or outward); cols = the angles; shade(i, j)
const skin = ({ cloth }, /** @type {any} */ { cols, rows, at, mat, shade, gap = 0.006 }) => {
  const grid = d => {
      const o = [];
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols.length; i++)
          o.push(...at(i === cols.length - 1 ? cols[0] : cols[i], j, d));
      return [cols.length, rows, o];
    },
    s =
      shade &&
      Array.from({ length: rows * cols.length }, (_, k) =>
        shade(k % cols.length, Math.floor(k / cols.length)),
      );
  cloth({ grid: grid(0), around: true, smooth: false, shade: s, mat });
  cloth({ grid: grid(gap), around: true, flip: true, smooth: false, shade: s, mat });
};
const turned = (r, z, a) => [r * Math.cos(a), r * Math.sin(a), z],
  even = n => Array.from({ length: n + 1 }, (_, i) => (i / n) * P2);
// the cord from the top of the shade to the ceiling, with its cap there and the socket
const cord = ({ cyl, powerAt }, z, cable, mat, socket) => {
  powerAt({ z: z + cable });
  cyl({ at: [0, 0], r: 0.01, z: [z, z + cable], mat, seg: 10, ...still });
  cyl({ at: [0, 0], r: 0.19, z: [z + cable - 0.07, z + cable], mat, seg: 40, ...still });
  cyl({ at: [0, 0], r: 0.05, z: socket, mat, seg: 20, ...still });
};
const spokes = ({ rod }, r, z, mat, n = 3) => {
  for (let i = 0; i < n; i++)
    rod({
      from: turned(0.04, z, (i / n) * P2),
      to: turned(r, z, (i / n) * P2),
      r: 0.005,
      mat,
      seg: 8,
      ...still,
    });
};

// a flat lens of white plastic skin sprayed over upright steel ribs, open at a small ring above and below
export const saucer = (
  kit,
  { wide = 17.375, high = 6.75, cable = 1.5, power = 14, kelvin = 2400 },
) => {
  const R = wide / 24,
    H = high / 24,
    N = 32,
    open = 0.17,
    n = 1.75,
    end = (1 - (open / R) ** n) ** (1 / n),
    M = 24,
    parts = [0, 0.05, 0.27, 0.5, 0.73, 0.95],
    cols = [...Array.from({ length: N }, (_, k) => parts.map(f => ((k + f) / N) * P2)).flat(), P2],
    top = H + H * end,
    c = Math.cos(Math.PI / N);
  const line = Array.from({ length: M + 1 }, (_, j) => {
    const t = Math.sin((j / M - 0.5) * Math.PI) * 0.35 + ((j / M) * 2 - 1) * 0.65,
      z = t * end;
    return [R * (1 - Math.abs(z) ** n) ** (1 / n), H + H * z];
  });
  skin(kit, {
    cols,
    rows: M + 1,
    mat: 'white bubble skin',
    at: (a, j, d) => {
      const [r, z] = line[j],
        f = ((((a / P2) * N) % 1) + 1) % 1,
        flat = c / Math.cos(((f - 0.5) * P2) / N);
      return turned((r - d) * (1 - (1 - flat) * 1.6), z, a);
    },
    shade: i => (i % parts.length === 0 ? 0.6 : 1),
  });
  for (const z of [H - H * end, top])
    kit.tube({
      points: even(40).map(a => turned(open, z, a)),
      r: 0.009,
      mat: 'satin nickel ring',
      seg: 8,
    });
  spokes(kit, open, top, 'satin nickel ring');
  kit.bulb({ at: [0, 0], z: H - 0.02, r: 0.1, power, kelvin });
  cord(kit, top, cable, 'white cord', [H + 0.07, top + 0.1]);
};

// a round paper lantern of good handmade paper on thin bamboo rings, 7/8" apart; the paper bulges a little between them
export const lantern = (
  kit,
  { wide = 10, high, open = 0.13, cable = 1.5, power = 10, kelvin = 2400 },
) => {
  const R = wide / 24,
    q0 = Math.asin(open / R),
    K = high ? high / wide / Math.cos(q0) : 1,
    /* high = from opening to opening, for one that is a little flattened */ G = Math.round(
      ((Math.PI - 2 * q0) * R * 12) / 0.875,
    ),
    S = 4,
    rows = G * S + 1,
    put = (a, j, d) => {
      const q = q0 + ((Math.PI - 2 * q0) * j) / (rows - 1),
        f = (j % S) / S,
        r = R - 0.005 * (1 - 4 * f * (1 - f)) - d;
      return turned(r * Math.sin(q), K * (R - r * Math.cos(q)), a);
    },
    top = put(0, rows - 1, 0)[2],
    low = put(0, 0, 0)[2];
  skin(kit, {
    cols: even(64),
    rows,
    at: put,
    mat: 'white lantern paper',
    shade: (i, j) => (j % S ? 1 : 0.71),
  });
  for (const z of [low, top])
    kit.tube({
      points: even(32).map(a => turned(open - 0.003, z, a)),
      r: 0.007,
      mat: 'bamboo ring',
      seg: 8,
    });
  spokes(kit, open - 0.003, top, 'white cord');
  kit.bulb({ at: [0, 0], z: K * R - 0.03, r: 0.095, power, kelvin });
  cord(kit, top, cable, 'white cord', [K * R + 0.06, top + 0.06]);
};

// a paper lantern with broad shoulders that narrows toward the bottom, on rings close together. OUTLINE = [height, half its width] in shares of half the largest width, read off the maker's photo
const OUTLINE = [
  [0, 0.23],
  [0.026, 0.34],
  [0.07, 0.5],
  [0.128, 0.643],
  [0.186, 0.724],
  [0.244, 0.78],
  [0.302, 0.822],
  [0.36, 0.854],
  [0.418, 0.88],
  [0.476, 0.903],
  [0.534, 0.921],
  [0.65, 0.954],
  [0.766, 0.977],
  [0.882, 0.993],
  [1.02, 1],
  [1.114, 0.995],
  [1.23, 0.977],
  [1.346, 0.947],
  [1.462, 0.902],
  [1.52, 0.866],
  [1.578, 0.805],
  [1.636, 0.706],
  [1.694, 0.54],
  [1.745, 0.37],
  [1.763, 0.323],
];
export const peach = (kit, { wide = 17.375, cable = 1.5, power = 15, kelvin = 2400 }) => {
  const R = wide / 24,
    S = 4,
    n = 600,
    at = t => {
      const i = Math.min(OUTLINE.length - 2, Math.floor(t)),
        f = t - i,
        [a, b, c, d] = [-1, 0, 1, 2].map(
          k => OUTLINE[Math.max(0, Math.min(OUTLINE.length - 1, i + k))],
        );
      return [0, 1].map(
        k =>
          R *
          (b[k] +
            0.5 *
              f *
              (c[k] -
                a[k] +
                f *
                  (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + f * (3 * (b[k] - c[k]) + d[k] - a[k])))),
      );
    };
  let line = Array.from({ length: n + 1 }, (_, i) => at((i / n) * (OUTLINE.length - 1)));
  for (let k = 0; k < 150; k++)
    line = line.map((p, i) =>
      i && i < n ? p.map((v, c) => (line[i - 1][c] + 2 * v + line[i + 1][c]) / 4) : p,
    ); // evens out what was read off by eye
  const run = [0];
  for (let i = 1; i <= n; i++)
    run.push(run[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const G = Math.round((run[n] * 12) / 0.44),
    rows = G * S + 1;
  const spots = Array.from({ length: rows }, (_, j) => {
    const want = (run[n] * j) / (rows - 1);
    let i = 1;
    while (i < n && run[i] < want) i++;
    const f = (want - run[i - 1]) / (run[i] - run[i - 1]),
      [z, r] = [0, 1].map(c => line[i - 1][c] + (line[i][c] - line[i - 1][c]) * f),
      l = run[i] - run[i - 1];
    return { z, r, nr: (line[i][0] - line[i - 1][0]) / l, nz: -(line[i][1] - line[i - 1][1]) / l };
  });
  skin(kit, {
    cols: even(72),
    rows,
    at: (a, j, d) => {
      const { z, r, nr, nz } = spots[j],
        f = (j % S) / S,
        e = -0.0035 * (1 - 4 * f * (1 - f)) - d;
      return turned(r + nr * e, z + nz * e, a);
    },
    mat: 'white lantern paper',
    shade: (i, j) => (j % S ? 1 : 0.74),
  });
  const [low, top] = [line[0], line[n]];
  for (const [z, r] of [low, top])
    kit.tube({ points: even(40).map(a => turned(r, z, a)), r: 0.007, mat: 'white cord', seg: 8 });
  spokes(kit, top[1], top[0], 'white cord');
  kit.bulb({ at: [0, 0], z: R * 0.92, r: 0.095, power, kelvin });
  cord(kit, top[0], cable, 'white cord', [R * 0.92 + 0.09, top[0] + 0.06]);
};

// three wavy skirts of thin fibrous cloth over one another, each edge held by a dark wire, above a wide shallow bowl. In shares of half the width; the skirts never touch: they swing together, each a little later than the one above
// [inner radius, its height, outer radius, middle height of the edge, how far the edge swings up and down, where on the way around, how steeply it falls from the inside]
const SKIRTS = [
    [0.25, 0.36, 0.95, 0.18, 0.155, 0, 2.6],
    [0.29, 0.25, 0.98, 0.01, 0.155, 0.75, 2.6],
    [0.33, 0.13, 0.9, -0.14, 0.14, 1.5, 2.4],
  ],
  BOWL = { r: 0.56, z: -0.2, deep: 0.17 },
  LOW = BOWL.z - BOWL.deep;
const skirt =
  (/** @type {number[]} */ [ri, zi, ro, zo, sway, turn, fall]) =>
  (a, s) => {
    const e = zo + sway * Math.sin(2 * a + turn) + 0.035 * Math.sin(3 * a + 0.6),
      o = ro + 0.045 * Math.sin(3 * a + turn * 1.7) - 0.03 * Math.cos(2 * a + turn);
    return [ri + (o - ri) * s, e + (zi - e) * (1 - s) ** fall];
  };
export const clearance = () => {
  const f = SKIRTS.map(skirt),
    out = [9, 9, 9],
    bowl = r => BOWL.z - BOWL.deep * Math.sqrt(Math.max(0, 1 - (r / BOWL.r) ** 2));
  for (let i = 0; i < 360; i++) {
    const a = (i * P2) / 360,
      z = (k, r) => {
        const [r0] = f[k](a, 0),
          [r1] = f[k](a, 1);
        return r < r0 || r > r1 ? null : f[k](a, (r - r0) / (r1 - r0))[1];
      };
    for (let r = 0.25; r < 1.1; r += 0.01) {
      const h = [z(0, r), z(1, r), z(2, r), r < BOWL.r ? bowl(r) : null];
      for (let k = 0; k < 3; k++)
        if (h[k] !== null && h[k + 1] !== null) out[k] = Math.min(out[k], h[k] - h[k + 1]);
    }
  }
  return out;
}; // the smallest gap between each layer and the next one below
export const ruffle = (kit, { wide = 28, cable = 1.5, power = 18, kelvin = 2400 }) => {
  const k = wide / 24,
    mid = -LOW * k,
    cloth = 'pale fiber cloth',
    wire = 'dark edge wire',
    cols = even(108),
    at = (r, z, a) => turned(r * k, mid + z * k, a);
  for (const o of SKIRTS) {
    const M = 14,
      f = skirt(o),
      put = (a, s, d) => {
        const [r, z] = f(a, s);
        return at(r, z + d, a);
      };
    skin(kit, { cols, rows: M + 1, mat: cloth, at: (a, j, d) => put(a, j / M, d) });
    kit.tube({ points: even(84).map(a => put(a, 1, 0.003)), r: 0.004, mat: wire, seg: 8 });
  }
  {
    const M = 14,
      bowl = (a, j, d) => {
        const q = (0.05 + (0.45 * j) / M) * Math.PI;
        return at((BOWL.r - d) * Math.sin(q), BOWL.z - (BOWL.deep - d) * Math.cos(q), a);
      };
    skin(kit, { cols: even(64), rows: M + 1, mat: cloth, at: bowl });
    for (const j of [0, M])
      kit.tube({ points: even(48).map(a => bowl(a, j, 0)), r: 0.003, mat: wire, seg: 6 });
  }
  const top = mid + SKIRTS[0][1] * k;
  kit.tube({
    points: even(32).map(a => at(SKIRTS[0][0], SKIRTS[0][1], a)),
    r: 0.005,
    mat: wire,
    seg: 6,
  });
  spokes(kit, SKIRTS[0][0] * k, top, wire, 6);
  kit.bulb({ at: [0, 0], z: mid - 0.02, r: 0.1, power, kelvin });
  cord(kit, top, cable, 'white cord', [mid + 0.07, top + 0.08]);
};

// a square wall lamp: a ribbed white shade around three sides that folds under at the top and the bottom and closes them, with a mitre from each front corner, like the bottom of a juice carton; the wall at y 0. Inches: wide, high, out = how far it stands from the wall
export const ribbed = (
  { cloth, rod, bulb, powerAt },
  { middle = 5.5, wide = 6, high = 6.25, out = 5, power = 3.5, kelvin = 2400 },
) => {
  const w = wide / 24,
    d = out / 12,
    z0 = middle - high / 24,
    h = high / 12,
    c = 0.022,
    turn = (c * Math.PI) / 2,
    A = d - c,
    B = 2 * (w - c),
    L = 2 * A + B + 2 * turn,
    N = Math.round(L * 84),
    S = 4;
  const path = s => {
    if (s <= A) return [-w, -s, -1, 0, Math.min(w, A - s + c)];
    s -= A;
    if (s <= turn) {
      const q = s / c;
      return [-w + c - c * Math.cos(q), -A - c * Math.sin(q), -Math.cos(q), -Math.sin(q), c];
    }
    s -= turn;
    if (s <= B) return [-w + c + s, -d, 0, -1, Math.min(s, B - s) + c];
    s -= B;
    if (s <= turn) {
      const q = s / c;
      return [w - c + c * Math.sin(q), -A - c * Math.cos(q), Math.sin(q), -Math.cos(q), c];
    }
    s -= turn;
    return [w, -A + s, 1, 0, Math.min(w, s + c)];
  }; // along the shade from the wall, round the front and back: point, the way it faces, and how far its fold reaches in, to the mitre or the middle
  // rows from the end of the lower fold, round the edge, up the side and in again: [share of the fold, share of the height]
  const fold = [1, 0.97, 0.7, 0.4, 0.15, 0.03, 0],
    side = [0.006, 0.03, 0.04, 0.046, 0.052, 0.2, 0.4, 0.6, 0.8, 0.948, 0.954, 0.96, 0.97, 0.994],
    rows = [
      ...fold.map(f => [f, 0]),
      ...side.map(t => [0, t]),
      ...fold.toReversed().map(f => [f, 1]),
    ],
    cols = Array.from({ length: N * S + 1 }, (_, i) => i);
  const grid = (inside, plain) => [
      cols.length,
      rows.length,
      rows.flatMap(([f, t]) =>
        cols.flatMap(i => {
          const [x, y, u, v, reach] = path((L * i) / (N * S)),
            e = (plain ? 0 : 0.0032 * (Math.cos((i / S) * P2) - 1)) - inside,
            flat = t === 0 ? -1 : t === 1 ? 1 : 0,
            k = e - f * (reach - 0.001);
          return [x + u * k, y + v * k, z0 + t * h + flat * e];
        }),
      ),
    ],
    shade = rows.flatMap(([f, t]) =>
      cols.map(
        i =>
          [0.66, 0.92, 1.1, 0.92][(i + 2) % S] *
          (t === 0.046 || t === 0.954 ? 0.72 : f === 1 ? 0.8 : 1),
      ),
    );
  for (const inside of [0, 0.006])
    cloth({
      grid: grid(inside),
      light: grid(inside, true)[2],
      shade,
      smooth: false,
      flip: !!inside,
      mat: 'ribbed white shade',
    });
  powerAt({ z: middle, toward: [0, -1, 0] });
  rod({
    from: [0, 0, middle],
    to: [0, -0.05, middle],
    r: 0.19,
    mat: 'white cord',
    seg: 32,
    ...still,
  });
  rod({
    from: [0, -0.05, middle],
    to: [0, -d * 0.5 + 0.06, middle],
    r: 0.045,
    mat: 'white cord',
    seg: 20,
    ...still,
  });
  bulb({ at: [0, -d * 0.5 - 0.02], z: middle, r: 0.08, power, kelvin });
};

// a bare globe bulb in a plain round socket on a cord, all in one color. Inches: wide = the bulb; cable = feet from the top of the socket to the ceiling
export const bare = (
  { cloth, cyl, bulb, powerAt },
  { wide = 3.75, cable = 1.5, power = 14, kelvin = 2400 },
) => {
  const r = wide / 24,
    z = 2 * r - 0.012,
    top = z + 0.19,
    w = 0.066,
    mat = 'red lamp cord';
  powerAt({ z: top + cable });
  bulb({ at: [0, 0], z: r, r, power, kelvin });
  cloth({
    grid: [
      41,
      9,
      [
        [0.012, z],
        [w - 0.006, z],
        [w, z + 0.006],
        [w, z + 0.09],
        [w, top - 0.02],
        [w - 0.006, top - 0.006],
        [w - 0.02, top],
        [0.014, top],
        [0.011, top + 0.03],
      ].flatMap(([q, h]) => even(40).flatMap((a, i) => turned(q, h, i === 40 ? 0 : a))),
    ],
    mat: 'red lamp socket',
    around: true,
    smooth: false,
  });
  cyl({ at: [0, 0], r: 0.01, z: [top, top + cable], mat, seg: 12, ...still });
  cyl({
    at: [0, 0],
    r: 0.13,
    z: [top + cable - 0.07, top + cable],
    mat: 'red lamp socket',
    seg: 40,
    ...still,
  });
};
export const bareTop = (wide = 3.75) => wide / 12 - 0.012 + 0.19; // height of the socket's top over the bulb's lowest point
