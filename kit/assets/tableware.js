// Bowls, cups and glasses. Each stands on z 0 around its middle; sizes in inches in the lists, turned into feet here.
const TAU = 2 * Math.PI,
  still = { solid: false },
  feet = P => P.map(([r, z]) => [r / 12, z / 12]);
// rounds a profile: a smooth line through its points; a point [r, z, 1] stays a sharp corner
const soft = (P, n = 5) =>
  P.slice(0, -1)
    .flatMap((p, i) => {
      const c = P[i + 1],
        a = p[2] ? p : P[Math.max(0, i - 1)],
        d = c[2] ? c : P[Math.min(P.length - 1, i + 2)];
      return Array.from({ length: n }, (_, j) => {
        const u = j / n;
        return [0, 1].map(k => {
          const q =
            0.5 *
            (2 * p[k] +
              (c[k] - a[k]) * u +
              (2 * a[k] - 5 * p[k] + 4 * c[k] - d[k]) * u * u +
              (3 * p[k] - a[k] - 3 * c[k] + d[k]) * u ** 3);
          return k ? q : Math.max(0, q);
        });
      });
    })
    .concat([P.at(-1).slice(0, 2)]);
// the wall of a vessel: outside from the foot up, over a round rim and down the inside to the middle
const vessel = (out, t) => {
  const O = soft(out),
    n = O.length,
    side = O.map((p, i) => {
      const a = O[Math.max(0, i - 1)],
        b = O[Math.min(n - 1, i + 1)],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [p[0] - ((b[1] - a[1]) / l) * t, p[1] + ((b[0] - a[0]) / l) * t];
    }),
    top = O[n - 1],
    inn = side[n - 1],
    rim = [1, 2, 3, 4, 5].map(k => {
      const q = (k / 6) * Math.PI,
        m = [(top[0] + inn[0]) / 2, (top[1] + inn[1]) / 2],
        e = [(top[0] - inn[0]) / 2, (top[1] - inn[1]) / 2];
      return [
        m[0] + e[0] * Math.cos(q) - e[1] * Math.sin(q),
        m[1] + e[1] * Math.cos(q) + e[0] * Math.sin(q),
      ];
    }),
    floor = O[0][1] + t,
    inside = side.filter(p => p[1] > floor + 0.02).reverse();
  return { O, rim, inside: [...inside, [inside.at(-1)[0] * 0.6, floor + 0.01], [0, floor]] };
};
// a glazed piece whose pattern goes once around it: band = which of the four in the tile
const glazed = ({ cloth }, out, t, mat, { band = 0, seg = 56, tall = 1 } = {}) => {
  const { O, rim, inside } = vessel(out, t),
    P = [...O, ...rim, ...inside],
    H = Math.max(...P.map(p => p[1])),
    low = O[0][1],
    up = z =>
      tall === 1
        ? (band + 0.03 + 0.94 * Math.min(1, Math.max(0, (z - low) / (H - low)))) / 4
        : band + (tall * (z - low)) / H,
    Q = feet(P);
  cloth({
    grid: [
      seg + 1,
      P.length,
      Q.flatMap(([r, z]) =>
        Array.from({ length: seg + 1 }, (_, i) => {
          const a = ((i % seg) / seg) * TAU;
          return [r * Math.cos(a), r * Math.sin(a), z];
        }).flat(),
      ),
    ],
    uv: P.flatMap(([, z]) => Array.from({ length: seg + 1 }, (_, i) => [i / seg, up(z)]).flat()),
    mat,
    around: true,
    smooth: false,
  });
};
const foot = ({ lathe }, r, R, z, mat = 'raw stoneware') =>
  lathe({
    at: [0, 0],
    profile: feet([
      [0, 0.06],
      [r - 0.22, 0.06],
      [r - 0.18, 0],
      [r - 0.03, 0],
      [r, 0.04],
      [R, z],
    ]),
    mat,
    seg: 40,
    ...still,
  });

export const POTTERY = {
  'raw stoneware': { color: '#cdb08a', rough: 0.85 },
  'wood-fired glaze': { color: '#b19680', rough: 0.28, pattern: 'firedglaze' },
  'brushed glaze': { color: '#b2987d', rough: 0.16, pattern: 'brushglaze' },
  'amber glaze with drops': { color: '#a4732e', rough: 0.14, pattern: 'dropglaze' },
  'amber glaze': { color: '#b27a2c', rough: 0.16 },
};
export const firedCup = (kit, { band = 0 }) => {
  glazed(
    kit,
    [
      [0.82, 0.1],
      [0.88, 0.4],
      [1, 1.1],
      [1.12, 1.8],
      [1.32, 2.35],
      [1.72, 2.85],
    ],
    0.13,
    'wood-fired glaze',
    { band },
  );
  foot(kit, 0.82, 0.83, 0.12);
};
export const firedBowl = (kit, { band = 2 }) => {
  glazed(
    kit,
    [
      [0.92, 0.42],
      [1.2, 0.55],
      [1.85, 1.1],
      [2.4, 1.8],
      [2.75, 2.6],
    ],
    0.15,
    'wood-fired glaze',
    { band, seg: 72 },
  );
  foot(kit, 0.95, 0.95, 0.45);
};
export const teaBowl = (kit, { band = 0 }) => {
  glazed(
    kit,
    [
      [1.1, 0.3],
      [1.6, 0.5],
      [2.05, 1.05],
      [2.2, 1.6],
      [2.12, 2.1],
      [2.22, 2.55],
      [2.24, 3],
    ],
    0.19,
    'brushed glaze',
    { band, seg: 72 },
  );
  foot(kit, 1.12, 1.12, 0.32);
};
export const spottedCup = (kit, { band = 2 }) => {
  glazed(
    kit,
    [
      [1.22, 0.38],
      [1.55, 0.42],
      [1.72, 0.62],
      [1.75, 1.4],
      [1.72, 2.3],
      [1.76, 3],
    ],
    0.17,
    'brushed glaze',
    { band, seg: 64 },
  );
  foot(kit, 1.24, 1.24, 0.4);
};
export const dropMug = (kit, { band = 0.1 }) => {
  glazed(
    kit,
    [
      [1.2, 0.1],
      [1.55, 0.3],
      [1.76, 0.8],
      [1.8, 1.6],
      [1.78, 2.4],
      [1.8, 3.15],
    ],
    0.15,
    'amber glaze with drops',
    { band, seg: 64, tall: 0.28 },
  );
  foot(kit, 1.18, 1.21, 0.12, 'white ceramic');
  const at = (x, z) => [x / 12, 0, z / 12];
  kit.tube({
    points: [
      at(1.72, 2.6),
      at(2.15, 2.82),
      at(2.75, 2.72),
      at(3.08, 2.2),
      at(3, 1.6),
      at(2.6, 1.08),
      at(2.1, 0.86),
      at(1.7, 0.82),
    ],
    r: 0.19 / 12,
    mat: 'amber glaze',
    ...still,
  });
};

// deep round bowls, matte outside, a thin brown line where the glaze breaks over the rim; set inside one another. list = the glazes from the bottom up
const DEEP = [
    [0.42, 0],
    [0.44, 0.02],
    [0.6, 0.1],
    [0.76, 0.28],
    [0.88, 0.52],
    [0.955, 0.78],
    [1, 1],
  ],
  PLATE = [
    [0.55, 0],
    [0.57, 0.04],
    [0.72, 0.16],
    [0.88, 0.46],
    [0.96, 0.76],
    [1, 1],
  ],
  DISH = [
    [0.6, 0],
    [0.605, 0.1],
    [0.68, 0.15],
    [0.84, 0.27],
    [0.94, 0.5],
    [0.985, 0.76],
    [1, 1],
  ],
  LOW = [
    [0.5, 0],
    [0.54, 0.03],
    [0.7, 0.13],
    [0.84, 0.36],
    [0.94, 0.66],
    [1, 1],
  ];
export const BOWLS = {
  'ochre stoneware': { color: '#bc9758', rough: 0.62 },
  'cream stoneware': { color: '#e6dfcf', rough: 0.55 },
  'gray stoneware': { color: '#a5a09b', rough: 0.5 },
  'terracotta stoneware': { color: '#d29272', rough: 0.5 },
  'cocoa stoneware': { color: '#87786e', rough: 0.55 },
  'bare tan rim': { color: '#b0946c', rough: 0.85 },
  'gray-green stoneware': { color: '#a9ab9a', rough: 0.55 },
  'red-brown stoneware': { color: '#7a3f2b', rough: 0.58 },
  'brown rim': { color: '#75502a', rough: 0.5 },
};
// (sheets, not lathes: their soft light runs on evenly, where a lathe of this size gets ragged patches)
export const bowls = (
  { cloth },
  { wide = 6.5, high = 2.9, shape, low = false, list = ['ochre'], step = 0.62 },
) =>
  list.forEach((name, i) => {
    const { O, rim, inside } = vessel(
        (shape === 'plate' ? PLATE : shape === 'dish' ? DISH : low ? LOW : DEEP).map(([r, h]) => [
          (r * wide) / 2,
          h * high,
        ]),
        0.13,
      ),
      n = 64,
      mat = `${name} stoneware`,
      last = i === list.length - 1;
    const sheet = (P, mat) =>
      cloth({
        grid: [
          n + 1,
          P.length,
          feet(P.map(([r, h]) => [Math.max(r, 0.02), h + i * step])).flatMap(([r, z]) =>
            Array.from({ length: n + 1 }, (_, k) => {
              const a = ((k % n) / n) * TAU;
              return [r * Math.cos(a), r * Math.sin(a), z];
            }).flat(),
          ),
        ],
        mat,
        around: true,
        smooth: false,
      });
    sheet([[0, 0.02], [O[0][0] * 0.5, 0.02], ...O], mat);
    sheet([O.at(-1), ...rim, inside[0]], 'brown rim');
    sheet(last ? inside : inside.slice(0, 4), mat);
  }); // of those below, only the inside's upper edge shows

// bowls with a thick band of bare clay around the rim, which stands out over the glazed body; stacked, each band sits on the one below. The soft light shows a faint seam where a sheet closes: inside it is on the -x side, outside on the +x side, so neither shows from the front (-x)
export const bandedBowls = ({ cloth }, { wide = 6, high = 3, n = 4 }) => {
  const R = wide / 2,
    zb = high * 0.69,
    body = soft(
      [
        [0.4, 0],
        [0.44, 0.02],
        [0.62, 0.13],
        [0.76, 0.33],
        [0.845, 0.56],
        [0.87, 0.69],
      ].map(([r, h]) => [r * R, h * high]),
    ),
    seg = 64,
    t = 0.16;
  for (let i = 0; i < n; i++) {
    const last = i === n - 1,
      up = i * high * 0.3,
      sheet = (P, mat, from = 0) =>
        cloth({
          grid: [
            seg + 1,
            P.length,
            feet(P.map(([r, h]) => [Math.max(r, 0.02), h + up])).flatMap(([r, z]) =>
              Array.from({ length: seg + 1 }, (_, k) => {
                const a = from + ((k % seg) / seg) * TAU;
                return [r * Math.cos(a), r * Math.sin(a), z];
              }).flat(),
            ),
          ],
          mat,
          around: true,
          smooth: false,
        });
    sheet([[0, 0.02], [body[0][0] * 0.5, 0.02], ...body], 'cocoa stoneware');
    sheet(
      [
        [0.865 * R, zb],
        [0.9 * R, zb - 0.005],
        [0.94 * R, zb],
        [0.955 * R, zb + 0.03],
        [0.965 * R, zb + 0.1],
        [0.985 * R, high * 0.88],
        [R - 0.01, high - 0.07],
        [R - 0.03, high - 0.02],
        [R - 0.08, high],
        [R - 0.13, high - 0.01],
        [R - t, high - 0.05],
      ],
      'bare tan rim',
    );
    const inn = [
      [R - t, high - 0.05],
      [0.88 * R, high * 0.8],
      [0.8 * R, high * 0.58],
      [0.7 * R, high * 0.37],
      [0.55 * R, high * 0.19],
      [0.35 * R, high * 0.1],
      [0, high * 0.08],
    ];
    sheet(soft(last ? inn : inn.slice(0, 2), 4), 'cocoa stoneware', Math.PI);
  }
};

// a thin glass, wider toward the top, on a thick round bottom; over = upside down, to dry
export const GLASSES = {
  'thin glass': { from: 'glass', inner: true, clear: true, opacity: 0.012 },
  'thin glass edge': { from: 'glass', inner: true, clear: true, opacity: 0.06 },
};
export const tumbler = ({ lathe }, { over = false, wide = 3.5, high = 4 }) => {
  const R = wide / 2,
    O = soft([
      [0, 0, 1],
      [0.44 * R, 0.005 * high],
      [0.62 * R, 0.035 * high],
      [0.735 * R, 0.13 * high],
      [0.8 * R, 0.32 * high],
      [0.9 * R, 0.66 * high],
      [R, high],
    ]),
    flip = P => {
      const Q = P.map(([r, z]) => [r, over ? high - z : z]);
      return feet(over ? Q.reverse() : Q);
    };
  lathe({ at: [0, 0], profile: flip(O), mat: 'thin glass', seg: 48, ...still });
  const I = O.filter(p => p[1] > 0.1 * high)
    .map(([r, z]) => [r - 0.06, z])
    .reverse();
  lathe({
    at: [0, 0],
    profile: flip([...I, [0.45 * R, 0.075 * high], [0, 0.065 * high]]),
    mat: 'thin glass',
    seg: 48,
    ...still,
  });
  lathe({
    at: [0, 0],
    profile: flip([
      [R, high - 0.05],
      [R, high],
      [R - 0.06, high],
      [R - 0.06, high - 0.05],
    ]),
    mat: 'thin glass edge',
    seg: 48,
    ...still,
  });
  lathe({
    at: [0, 0],
    profile: flip([
      [0, 0.01],
      [0.6 * R, 0.04 * high],
      [0.45 * R, 0.07 * high],
      [0, 0.06 * high],
    ]),
    mat: 'thin glass edge',
    seg: 48,
    ...still,
  });
};

// an electric gooseneck kettle, after a photo: X = middle, y down in the picture's dots; spout toward -x, handle and cord toward +x, its lamp toward -y
export const KETTLE = {
  'kettle steel': { color: '#b9babb', rough: 0.3, metal: 0.85 },
  'kettle black': { color: '#1d1a1a', rough: 0.5 },
  'kettle lamp': { color: '#8a3a1c', rough: 0.25 },
};
export const kettle = ({ cloth, lathe, tube, box }) => {
  const mm = 1 / 304.8,
    sx = 0.32 * mm,
    sz = 0.311 * mm,
    X = v => (v - 512) * sx,
    Z = v => (895 - v) * sz,
    turned = (P, mat) =>
      lathe({ at: [0, 0], profile: P.map(([r, v]) => [r * sx, Z(v)]), mat, seg: 72, ...still });
  turned(
    [
      [0, 893],
      [230, 893],
      [238, 886],
      [236, 872],
      [226, 852],
      [218, 846],
      [218, 842],
      [229, 838],
      [232, 800],
      [232, 794],
    ],
    'kettle black',
  );
  const RINGS = [
    [230, 776],
    [219, 706],
    [198, 612],
    [171, 518],
    [139, 438],
  ];
  /* the creases between its four rounded rings, which swell by 6 dots, 2 mm (user: they should show) */ turned(
    [
      [232, 794],
      [235, 792],
      [235, 784],
      [231, 780],
      ...soft(
        RINGS.slice(0, -1)
          .flatMap(([r, v], i) => {
            const [q, w] = RINGS[i + 1];
            return [
              [r, v, 1],
              ...[
                [0.07, 0.5],
                [0.22, 0.88],
                [0.5, 1],
                [0.78, 0.88],
                [0.93, 0.5],
              ].map(([t, b]) => [r + (q - r) * t + 6 * b, v + (w - v) * t]),
            ];
          })
          .concat([RINGS.at(-1)]),
        3,
      ),
    ],
    'kettle steel',
  );
  turned(
    [
      [139, 438],
      [133, 436],
      [134, 420],
      [131, 406],
      [122, 397],
      [100, 393],
      [0, 391],
    ],
    'kettle steel',
  );
  turned(
    [
      [25, 392],
      [25, 378],
      [20, 377],
    ],
    'kettle steel',
  );
  turned(
    [
      [0, 381],
      [28, 381],
      [38, 374],
      [52, 356],
      [64, 338],
      [64, 334],
      [60, 331],
      [0, 330],
    ],
    'kettle black',
  );
  // a bar of changing thickness along points [x, y, radius] of the picture
  const bar = (P, mat, n = 20) => {
    const Q = P.slice(0, -1)
        .flatMap((b, i) => {
          const a = P[i - 1] || b,
            c = P[i + 1],
            d = P[i + 2] || c;
          return Array.from({ length: 6 }, (_, j) => {
            const t = j / 6;
            return b.map(
              (v, k) =>
                0.5 *
                (2 * v +
                  (c[k] - a[k]) * t +
                  (2 * a[k] - 5 * v + 4 * c[k] - d[k]) * t * t +
                  (3 * v - a[k] - 3 * c[k] + d[k]) * t ** 3),
            );
          });
        })
        .concat([P.at(-1)]),
      m = Q.length,
      sheet = [];
    Q.forEach(([x, y, r], i) => {
      const a = Q[Math.max(0, i - 1)],
        b = Q[Math.min(m - 1, i + 1)],
        d = [X(b[0]) - X(a[0]), Z(b[1]) - Z(a[1])],
        l = Math.hypot(...d),
        N = [-d[1] / l, d[0] / l];
      for (let k = 0; k <= n; k++) {
        const t = ((k % n) / n) * TAU,
          c = Math.cos(t) * r * sx,
          e = -Math.sin(t) * r * sx;
        sheet.push(X(x) + N[0] * c, e, Z(y) + N[1] * c);
      }
    });
    cloth({ grid: [n + 1, m, sheet], mat, around: true, smooth: false });
  };
  bar(
    [
      [298, 710, 17],
      [270, 702, 17],
      [235, 684, 16],
      [198, 645, 16],
      [174, 590, 15],
      [158, 525, 15],
      [138, 468, 14],
      [108, 420, 14],
      [70, 390, 13],
      [30, 384, 13],
    ],
    'kettle steel',
  );
  bar(
    [
      [34, 384, 12.5],
      [31, 384, 1],
    ],
    'kettle black',
  );
  bar(
    [
      [694, 415, 2],
      [695, 414, 22],
      [712, 400, 24],
      [738, 385, 23],
      [770, 386, 23],
      [796, 414, 26],
      [812, 448, 25],
      [836, 474, 24],
      [854, 508, 27],
      [878, 532, 24],
      [896, 566, 26],
      [911, 594, 21],
      [916, 604, 2],
    ],
    'kettle black',
  ); // the wavy grip
  tube({
    points: [
      [694, 538],
      [680, 500],
      [668, 462],
      [666, 432],
      [678, 418],
      [696, 412],
    ].map(([x, y]) => [X(x), 0, Z(y)]),
    r: 6 * sx,
    mat: 'kettle steel',
    ...still,
  });
  tube({
    points: [
      [735, 868],
      [785, 872],
    ].map(([x, y]) => [X(x), 0, Z(y)]),
    r: 14 * sx,
    mat: 'kettle black',
    ...still,
  });
  box({
    x: [X(484), X(550)],
    y: [-231 * sx - 0.004, -0.95 * 231 * sx],
    z: [Z(828), Z(808)],
    mat: 'kettle lamp',
    ...still,
  });
};

// a tall glass pitcher with a flat lid and a strainer under it, after a photo: x from the middle, v down, in the picture's dots; spout toward -x, handle toward +x
export const PITCHER = {
  'amber glass': { color: '#ffb41e', rough: 0.05, opacity: 0.4, stain: 0.36, inner: true },
  'amber glass thick': { color: '#f0982a', rough: 0.08, opacity: 0.48, stain: 0.5, inner: true },
  'pitcher lid': { color: '#1b1a1a', rough: 0.45 },
  'pitcher mesh': { color: '#4a2d10', rough: 0.5, metal: 0.4 },
};
export const pitcher = ({ cloth, lathe, tube, box }) => {
  const mm = 1 / 304.8,
    sx = 0.37 * mm,
    sz = 0.357 * mm,
    Z = v => (840 - v) * sz,
    n = 72,
    turned = (P, mat) =>
      lathe({ at: [0, 0], profile: P.map(([r, v]) => [r * sx, Z(v)]), mat, seg: n, ...still });
  // the wall, with the lip pulled out at the rim
  const P = [
    [96, 840],
    [104, 836],
    [108, 826],
    [109, 812],
    [109, 640],
    [109, 450],
    [109, 300],
    [109, 270],
    [109, 258],
    [109, 246],
    [109, 234],
    [109, 222],
    [109, 211],
    [109, 202],
  ];
  cloth({
    grid: [
      n + 1,
      P.length,
      P.flatMap(([r, v]) =>
        Array.from({ length: n + 1 }, (_, i) => {
          const a = ((i % n) / n) * TAU,
            w = Math.exp(-(((a - Math.PI) / 0.3) ** 2)),
            up = Math.max(0, (262 - v) / 60) ** 1.4,
            q = (r + 32 * w * up) * sx;
          return [q * Math.cos(a), q * Math.sin(a), Z(v + 20 * w * up)];
        }).flat(),
      ),
    ],
    mat: 'amber glass',
    around: true,
    smooth: false,
  });
  turned(
    [
      [0, 838],
      [96, 839],
      [105, 834],
      [107, 824],
      [100, 822],
      [0, 824],
    ],
    'amber glass thick',
  );
  tube({
    points: [
      [107, 278],
      [150, 276],
      [175, 279],
      [192, 291],
      [201, 315],
      [205, 350],
      [206, 390],
      [203, 425],
      [194, 448],
      [175, 461],
      [150, 464],
      [107, 465],
    ].map(([x, v]) => [x * sx, 0, Z(v)]),
    r: 7.5 * sx,
    mat: 'amber glass thick',
    ...still,
  });
  turned(
    [
      [0, 200],
      [112, 200],
      [118, 197],
      [119, 192],
      [114, 187],
      [80, 183],
      [0, 181],
    ],
    'pitcher lid',
  );
  turned(
    [
      [100, 200],
      [100, 208],
      [96, 208],
      [96, 200],
    ],
    'pitcher lid',
  );
  turned(
    [
      [96, 208],
      [96, 238],
    ],
    'pitcher mesh',
  );
  turned(
    [
      [96, 236],
      [105, 238],
      [105, 254],
      [96, 260],
      [0, 262],
    ],
    'pitcher lid',
  );
  for (let i = 0; i < 4; i++) {
    const a = ((i + 0.5) * TAU) / 4,
      c = [97 * sx * Math.cos(a), 97 * sx * Math.sin(a)],
      h = 8 * sx;
    box({
      x: [c[0] - h, c[0] + h],
      y: [c[1] - h, c[1] + h],
      z: [Z(240), Z(202)],
      mat: 'pitcher lid',
      ...still,
    });
  }
};
