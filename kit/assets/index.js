// The asset library: finished things to put into any house, from the Library in the viewer or with asset('id', { at, z, turn }) in a house's code.
// Each draws itself around [0, 0] with the ground at z 0, using the kit. name and size are what the user reads; r = how much room its foot takes (feet);
// clear = how far a thing that hangs on the wall is above the floor. overhead: its Library picture is taken from below.
// product = { make, model, no, url } of a real thing one can order (no = the shop's article number; leave out what is not known for sure, model: null says it is still to be found). materials = the ones it brings along. After adding or changing one, run `npm run assets:pictures` for its picture. Nothing about a real house belongs in here.
import { CLOTH } from './cloth.js';
import { TOWEL } from './towel.js';
import { relief } from './medallion.js';
import {
  POTTERY,
  BOWLS,
  GLASSES,
  firedCup,
  firedBowl,
  teaBowl,
  spottedCup,
  dropMug,
  bowls,
  bandedBowls,
  tumbler,
  kettle,
  KETTLE,
  pitcher,
  PITCHER,
} from './tableware.js';
import { saucer, lantern, peach, ruffle, ribbed, bare } from './pendants.js';
const soil = ({ cyl }, r, z) =>
  cyl({ at: [0, 0], r, z: [z - 0.03, z], mat: 'soil', seg: 28, solid: false });
const BUBBLE = {
    'white bubble skin': {
      from: 'frosted',
      color: '#f1ece0',
      matte: true,
      milky: true,
      frost: 0.5,
      folds: true,
    },
    'satin nickel ring': { color: '#b9b5ac', rough: 0.35, metal: 0.6 },
    'white cord': { color: '#ebe8e0', rough: 0.6 },
  },
  PAPER = {
    'white lantern paper': {
      from: 'frosted',
      color: '#f6f0e2',
      matte: true,
      milky: true,
      frost: 0.5,
      folds: true,
    },
    'bamboo ring': { color: '#c9a66b', rough: 0.7 },
    'white cord': { color: '#ebe8e0', rough: 0.6 },
  };
const TERRACOTTA = {
    terracotta: { color: '#b5622f', rough: 0.85, pattern: 'concrete', relief: 0.35 },
  },
  DARK = { 'dark clay': { color: '#45474a', rough: 0.7, pattern: 'concrete', relief: 0.5 } };
// the bed's bedding, from cloth.js: upper and under side of each piece
const grid = (/** @type {any[]} */ [nx, ny, b]) => {
  const s = atob(b),
    n = s.length / 2,
    o = new Array(n);
  for (let i = 0; i < n; i++) {
    const v = s.charCodeAt(i * 2) | (s.charCodeAt(i * 2 + 1) << 8);
    o[i] = (v > 32767 ? v - 65536 : v) / 4096;
  }
  return [nx, ny, o];
};
const mattress = ({ x, y, z, round: r, corner: c }) => {
  const o = [],
    ring = [];
  for (const [cx, cy, a] of [
    [x[1] - c, y[0] + c, -90],
    [x[1] - c, y[1] - c, 0],
    [x[0] + c, y[1] - c, 90],
    [x[0] + c, y[0] + c, 180],
  ])
    for (let k = 0; k <= 8; k++) {
      const t = ((a + k * 11.25) * Math.PI) / 180;
      ring.push([cx, cy, Math.cos(t), Math.sin(t)]);
    }
  ring.push(ring[0]);
  const rows = [];
  for (let k = 0; k <= 6; k++)
    rows.push([
      c - r + r * Math.sin((k * Math.PI) / 12),
      z[0] + r - r * Math.cos((k * Math.PI) / 12),
    ]);
  for (let k = 0; k <= 6; k++)
    rows.push([
      c - r + r * Math.cos((k * Math.PI) / 12),
      z[1] - r + r * Math.sin((k * Math.PI) / 12),
    ]);
  for (const [d, h] of rows) for (const [cx, cy, u, v] of ring) o.push(cx + u * d, cy + v * d, h);
  const mx = (x[0] + x[1]) / 2,
    my = (y[0] + y[1]) / 2;
  for (const f of [0.6, 0.02])
    for (const [cx, cy, u, v] of ring)
      o.push(mx + (cx + u * (c - r) - mx) * f, my + (cy + v * (c - r) - my) * f, z[1]);
  return [ring.length, rows.length + 2, o];
};
// a smooth closed shell of D-shaped rings, straight at the back (y = 0 side) and round at the front (-y), in millimeters as makers draw them. rings from the underside up: { w: half width, y: [back, front], arc: where the sides start to curve, r: back corners, z: a height or a function of the distance from the back, k: shrunk toward `mid` for the closed ends }
const dSide = ({ w, y: [b, f], arc, r = 4 }) => {
  const q = [];
  for (let i = 0; i <= 5; i++) {
    const t = ((i / 5) * Math.PI) / 2;
    q.push([-w + r - r * Math.sin(t), b + r - r * Math.cos(t)]);
  }
  for (let i = 1; i < 12; i++) q.push([-w, b + r + ((arc - b - r) * i) / 12]);
  for (let i = 0; i <= 20; i++) {
    const t = ((i / 20) * Math.PI) / 2;
    q.push([i < 20 ? -w * Math.cos(t) : 0, arc + (f - arc) * Math.sin(t)]);
  }
  return q;
};
const dShell = (rings, mid) => {
  const mm = 1 / 304.8,
    o = [];
  let nx = 0;
  for (const g of rings) {
    const {
        y: [b],
        z,
        k = 1,
      } = g,
      q = dSide(g),
      all = [
        [0, b],
        ...q,
        ...q
          .slice(0, -1)
          .reverse()
          .map(([x, y]) => [-x, y]),
        [0, b],
      ];
    nx = all.length;
    for (const [x, y] of all) {
      const Y = mid + (y - mid) * k;
      o.push(x * k * mm, -Y * mm, (typeof z === 'function' ? z(Y) : z) * mm);
    }
  }
  return [nx, rings.length, o];
};
const dSheet = (g, n = 17) => {
  const q = dSide(g).reverse();
  return [
    n,
    q.length,
    q.flatMap(([x, y]) =>
      Array.from({ length: n }, (_, i) => [
        (x * (1 - (2 * i) / (n - 1))) / 304.8,
        -y / 304.8,
        g.z(y) / 304.8,
      ]).flat(),
    ),
  ];
}; // the top that closes such a shell, as one sheet without a seam
// a stack of n folded towels, w wide, d deep, each t thick, front (the round fold) toward -y: every towel a soft slab, with the crease between its two halves on the sides and the back, a little out of true so that no two are alike. The stack is one cloth, and its light is worked out on the same stack without creases, so that it runs on over the gaps between the towels
const towels = ({ cloth }, { n, w, d, t, seed = 1 }) => {
    const c = 0.07,
      bulge = 0.055,
      ring = [],
      P = [
        [w / 2 - c, c - d / 2, -90],
        [w / 2 - c, d / 2 - c, 0],
        [c - w / 2, d / 2 - c, 90],
        [c - w / 2, c - d / 2, 180],
      ];
    P.forEach(([x, y, a], i) => {
      const [X, Y] = P[(i + 1) % 4],
        e = ((a + 90) * Math.PI) / 180;
      for (let k = 0; k <= 5; k++) {
        const q = ((a + k * 18) * Math.PI) / 180;
        ring.push([x, y, Math.cos(q), Math.sin(q)]);
      }
      for (let k = 1; k < 12; k++)
        ring.push([x + ((X - x) * k) / 12, y + ((Y - y) * k) / 12, Math.cos(e), Math.sin(e)]);
    });
    ring.push(ring[0]);
    const o = [],
      light = [];
    let count = 0;
    for (let j = 0; j < n; j++) {
      const s = seed * 7.3 + j * 2.7,
        turn = 0.025 * Math.sin(s * 3.1),
        dx = 0.012 * Math.sin(s * 5.7),
        dy = 0.016 * Math.sin(s * 4.3),
        C = Math.cos(turn),
        S = Math.sin(turn),
        top = j === n - 1,
        wave = (x, y) =>
          Math.sin(x * 7 + s) * Math.cos(y * 6 + s * 1.7) +
          0.5 * Math.sin(x * 13 - y * 11 + s * 2.3),
        rows = [];
      for (let k = 0; k <= 16; k++) {
        const f = (k / 16 - 0.5) * Math.PI,
          q = Math.sin(f);
        rows.push([1, Math.cos(f) ** 0.8, (1 + Math.sign(q) * Math.abs(q) ** 0.85) / 2]);
      }
      if (top) for (const f of [0.93, 0.8, 0.65, 0.5, 0.35, 0.2, 0.1, 0.001]) rows.push([f, 0, 1]);
      count += rows.length;
      for (const [f, out, h] of rows)
        for (const [x, y, u, v] of ring) {
          const crease = v < -0.3 ? 0 : 0.034 * Math.exp(-(((h - 0.5) / 0.1) ** 2)),
            r =
              c -
              bulge +
              bulge * out -
              crease * (out > 0 ? 1 : 0) +
              0.007 * out * wave(x * 1.7 + h, y * 1.7),
            X = (x + u * r) * f,
            Y = (y + v * r) * f,
            z =
              (j + h) * t +
              (h > 0.5
                ? 0.009 * (top ? 1 : 0.4) * wave(X, Y) + (top ? 0.02 * (1 - f * f) : 0)
                : 0) -
              0.012 * j;
          light.push(
            (x + u * c) * f,
            (y + v * c) * f,
            (j + h) * (t - (0.012 * (n - 1)) / n) + (top ? 0.02 * (1 - f * f) : 0),
          );
          o.push(X * C - Y * S + dx, X * S + Y * C + dy, Math.max(0.001, z));
        }
    }
    cloth({ grid: [ring.length, count, o], light, around: true, mat: 'white terry' });
  },
  /** @type {Record<string, import('../types.d.ts').Material>} */
  TERRY = {
    'white terry': {
      color: '#fbfaf6',
      matte: true,
      rough: 1,
      pattern: 'stucco',
      relief: 1.6,
      soft: 'fluffy',
      folds: true,
    },
  };
// a pile of folded bed linen or blankets, from the bottom up: pile = [{ w, d, t, k, mat }], w wide, d deep, t thick, k layers (`plush` = thick fleece: rounder, lumpy, its layers showing in front too), whose edges show on the sides and the back; the front, toward -y, is a round fold. The last piece is one cloth, those under it have a top of their own, mostly hidden; the light of the sides is worked out on a plain upright band, so that no dark comes out of the gaps
const folded = ({ cloth }, pile, seed = 1) => {
  let z0 = 0;
  const wave = (x, y, s) =>
      Math.sin(x * 6 + s) * Math.cos(y * 5 + s * 1.7) + 0.5 * Math.sin(x * 11 - y * 9 + s * 2.3),
    rnd = i => {
      const v = Math.sin(seed * 91.7 + i * 47.3) * 43758.5453;
      return v - Math.floor(v) - 0.5;
    };
  pile.forEach(({ w, d, t, k = 4, mat, plush }, j) => {
    const E = plush ? 44 : 14,
      c = plush ? 0.15 : Math.min(0.05, t * 0.45),
      b = plush ? 0.13 : Math.min(0.045, t * 0.42),
      lump = (x, y, z) =>
        plush
          ? 0.007 *
            (Math.sin(x * 47 + 3 * Math.sin(y * 19 + z * 13)) *
              Math.sin(y * 43 + z * 51 + 3 * Math.sin(x * 17)) +
              0.8 * Math.sin(x * 23 - z * 37 + 2 * Math.sin(y * 29)))
          : 0,
      P = [
        [c - w / 2, d / 2 - c, 90],
        [c - w / 2, c - d / 2, 180],
        [w / 2 - c, c - d / 2, 270],
        [w / 2 - c, d / 2 - c, 0],
      ],
      ring = [],
      turn = 0.035 * rnd(j),
      dx = 0.025 * rnd(j + 20),
      dy = 0.02 * rnd(j + 40),
      C = Math.cos(turn),
      S = Math.sin(turn),
      top = j === pile.length - 1;
    P.forEach(([x, y, a], i) => {
      const [X, Y] = P[(i + 1) % 4],
        e = ((a + 90) * Math.PI) / 180;
      for (let q = 0; q <= 5; q++) {
        const g = ((a + q * 18) * Math.PI) / 180;
        ring.push([x, y, Math.cos(g), Math.sin(g)]);
      }
      for (let q = 1; q < E; q++)
        ring.push([x + ((X - x) * q) / E, y + ((Y - y) * q) / E, Math.cos(e), Math.sin(e)]);
    });
    ring.push(ring[0]);
    const m = plush ? 22 : Math.max(12, k * 6),
      lift = (x, y, h) =>
        0.006 *
        wave(x, y, seed + (h > 0.5 ? j + 1 : j)) *
        (h > 0.5 ? h * 2 - 1 : j ? 1 - h * 2 : 0),
      G = [],
      L = [],
      T = [],
      TL = [],
      put = (o, x, y, z) => o.push(x * C - y * S + dx, x * S + y * C + dy, Math.max(0.001, z));
    const at = (h, f) =>
      ring.map(([x, y, u, v]) => {
        const n = Math.min(k - 1, Math.floor(h * k)),
          q = h * k - n,
          side = Math.max(plush ? 0.6 : 0, Math.min(1, Math.max(0, (v + 0.75) / 0.6))),
          end = Math.sqrt(Math.max(0, 1 - Math.abs(2 * h - 1) ** 2.6)),
          leaf = Math.sqrt(Math.max(0, 1 - Math.abs(2 * q - 1) ** 3)); // end = the round of the whole piece, leaf = of one layer
        const r =
            c -
            b +
            b *
              (end * (1 - side) +
                side *
                  (0.45 * end +
                    0.4 * leaf +
                    0.3 * rnd(j * 13 + n * 5 + (Math.abs(u) > 0.7 ? (u > 0 ? 1 : 2) : 3)))) +
            0.005 * end * wave(x * 2.1 + h * 1.5, y * 2.1, j * 3 + seed) +
            end * lump(x + u * 0.1, y + v * 0.1, z0 + h * t),
          X = (x + u * r) * f,
          Y = (y + v * r) * f;
        return [
          X,
          Y,
          z0 +
            h * t +
            lift(X, Y, h) +
            (h === 1 ? lump(X, Y, z0 + t) : 0) +
            (top && h === 1 ? 0.018 * (1 - f * f) : 0),
        ];
      });
    for (let i = 0; i <= m; i++) {
      const h = i / m;
      for (const p of at(h, 1)) put(G, ...p);
      for (const [x, y, u, v] of ring) put(L, x + u * c, y + v * c, z0 + h * t);
    }
    if (top) {
      T.push(...G);
      TL.push(...L);
    }
    const caps = plush
      ? [
          0.985, 0.955, 0.92, 0.88, 0.83, 0.78, 0.72, 0.66, 0.6, 0.53, 0.46, 0.39, 0.32, 0.25, 0.18,
          0.11, 0.05, 0.001,
        ]
      : [0.985, 0.95, 0.88, 0.78, 0.62, 0.45, 0.28, 0.12, 0.001];
    if (!top) caps.unshift(1);
    for (const f of caps) {
      for (const p of at(1, f)) put(T, ...p);
      for (const [x, y, u, v] of ring)
        put(TL, (x + u * c) * f, (y + v * c) * f, z0 + t + (top ? 0.018 * (1 - f * f) : 0));
    }
    if (!top) cloth({ grid: [ring.length, m + 1, G], light: L, around: true, mat });
    cloth({ grid: [ring.length, T.length / 3 / ring.length, T], light: TL, around: true, mat });
    z0 += t;
  });
  return z0;
};
const LINENS = { 'flax linen': { from: 'gray linen', color: '#d3c2a4' } };
export const stacks = { towels, folded, TERRY, LINENS }; // for a house's own stacks (`ownAsset`)
const curve = P => x => {
  let i = 0;
  while (i < P.length - 2 && x > P[i + 1][0]) i++;
  const [a, b] = [P[i], P[i + 1]],
    g = j => {
      const l = P[Math.max(0, j - 1)],
        n = P[Math.min(P.length - 1, j + 1)];
      return (n[1] - l[1]) / (n[0] - l[0]);
    },
    h = b[0] - a[0],
    t = Math.max(0, Math.min(1, (x - a[0]) / h));
  return (
    a[1] * (1 + 2 * t) * (1 - t) ** 2 +
    g(i) * h * t * (1 - t) ** 2 +
    b[1] * t * t * (3 - 2 * t) +
    g(i + 1) * h * t * t * (t - 1)
  );
}; // a smooth line through points
// where the switches on a plate are, 46 mm apart, for `circuit`: n of them, then outlets, `all` places together; side = the plate lies on its side
const paddles = (paddle, n, all, z, side, led = _i => undefined, rock = _i => undefined) => {
  for (let i = 0; i < n; i++) {
    const x = ((i - (all - 1) / 2) * 46) / 304.8;
    paddle(i, side ? [0, -0.03, z + x] : [x, -0.03, z], led(i), rock(i));
  }
};
const plate = (prism, n, z, t, mat, wide = 70 + (n - 1) * 46, tall = 114, round = 2.5, dx = 0) => {
  const k = 1 / 304.8,
    w = (wide / 2) * k,
    h = (tall / 2) * k,
    r = round * k,
    q = [];
  for (const [x, y, a] of [
    [w - r, h - r, 0],
    [r - w, h - r, 90],
    [r - w, r - h, 180],
    [w - r, r - h, 270],
  ])
    for (let i = 0; i <= (round ? 4 : 0); i++) {
      const t = ((a + i * 22.5) * Math.PI) / 180;
      q.push([dx * k + x + r * Math.cos(t), z + y + r * Math.sin(t)]);
    }
  prism({ y: [-t * k, 0], outline: q, mat, solid: false });
}; // a switch plate for n switches
// handmade ceramic pulls: sits on a front at y 0 and comes forward to -y, its middle at the height `middle`. shape: 'slab' (a flat stone on a neck), 'nugget' (cut like a gem) or 'button' (a thick disc with a hollow); glaze = one of the materials below; every seed gives another piece; roll = degrees turned on its axis; big = scale
const glazedPull = (
  { cloth, rod },
  { x: X0 = 0, shape = 'slab', glaze = 'glaze sea', seed = 1, roll = 0, middle = 3, big = 1 },
) => {
  const rnd = k => {
      const v = Math.sin(seed * 127.1 + k * 311.7) * 43758.5453;
      return v - Math.floor(v);
    },
    nx = 49,
    ny = shape === 'nugget' ? 33 : 30,
    P = [],
    uv = [],
    off = [rnd(90) * 7, rnd(91) * 7],
    ro = (roll * Math.PI) / 180;
  let at; // (t = angle around, s = 0 at the back to 1 at the middle of the front) -> [across, forward, up]
  if (shape === 'nugget') {
    // a ball cut by planes at random
    const C = 0.072,
      cuts = Array.from({ length: 13 }, (_, k) => {
        const y = 1 - (2 * (k + 0.5)) / 13,
          a = k * 2.39996 + rnd(k) * 0.9,
          r = Math.sqrt(1 - y * y);
        return [r * Math.cos(a), y, r * Math.sin(a), 0.05 + 0.017 * rnd(k + 20)];
      }),
      e = [1 + 0.25 * rnd(50), 1, 1 - 0.1 * rnd(51)];
    at = (t, s) => {
      const f = (1 - s) * Math.PI,
        d = [Math.sin(f) * Math.cos(t), Math.cos(f), Math.sin(f) * Math.sin(t)];
      let q = 0;
      for (const c of cuts) {
        const k = (d[0] * c[0] + d[1] * c[1] + d[2] * c[2]) / c[3];
        if (k > 0) q += k ** 16;
      }
      const r = q ** (-1 / 16);
      return [d[0] * r * e[0], C + d[1] * r, d[2] * r * e[2]];
    };
  } else {
    const slab = shape === 'slab',
      n = 2.2 + 1.6 * rnd(1),
      a = slab ? 0.095 + 0.02 * rnd(2) : 0.066 + 0.008 * rnd(2),
      b = slab ? 0.066 + 0.014 * rnd(3) : a * (0.92 + 0.1 * rnd(3)),
      w = slab ? [0.09 * rnd(4), 0.06 * rnd(5), 0.03 * rnd(6)] : [0.03, 0.03, 0.02],
      ph = [4, 5, 6].map(k => rnd(k + 30) * 6.28),
      edge = t =>
        (Math.abs(Math.cos(t) / a) ** n + Math.abs(Math.sin(t) / b) ** n) ** (-1 / n) *
        (1 +
          w[0] * Math.cos(t + ph[0]) +
          w[1] * Math.cos(2 * t + ph[1]) +
          w[2] * Math.cos(3 * t + ph[2]) +
          (slab ? 0 : 0.015 * Math.cos(11 * t)));
    const d0 = slab ? 0.062 : 0.05,
      T = slab ? 0.036 : 0.05,
      neck = slab ? 0.036 : 0.034,
      dish = slab ? -0.006 : 0.014,
      line = [
        [neck * 1.12, 0.006],
        [neck, 0.02],
        [neck, d0 - 0.012],
        [neck * 1.15, d0 - 0.003],
      ],
      m = 17; /* the neck, in feet; then the body, as shares of its outline: under, round the edge, over the front */
    for (let i = 0; i < 4; i++) line.push([-(0.55 + (0.33 * i) / 3), d0 + 0.001 * i]);
    for (let i = 0; i <= 10; i++) {
      const q = (i / 10 - 0.5) * Math.PI;
      line.push([-(0.88 + 0.12 * Math.cos(q)), d0 + T / 2 + (T / 2) * Math.sin(q)]);
    }
    for (let i = 1; i < 12; i++) {
      const s = 0.88 * (1 - i / 11) + 0.004;
      line.push([-s, d0 + T - dish * (1 - (s / 0.88) ** 2) ** 1.5]);
    }
    at = (t, s) => {
      const L = (line.length - 1) * s,
        i = Math.min(line.length - 2, Math.floor(L)),
        f = L - i,
        get = (/** @type {number[]} */ [r, d]) => {
          const R = r < 0 ? -r * edge(t) : r;
          return [R * Math.cos(t), d, R * Math.sin(t)];
        },
        p = get(line[i]),
        q = get(line[i + 1]);
      return p.map((v, k) => v + (q[k] - v) * f);
    };
  }
  const rows = Array.from({ length: ny }, (_, j) =>
      Array.from({ length: nx }, (_, i) =>
        at(
          (i / (nx - 1)) * 2 * Math.PI,
          shape === 'nugget' ? 0.02 + (0.975 * j) / (ny - 1) : j / (ny - 1),
        ),
      ),
    ),
    far = Array(ny).fill(0);
  for (let j = ny - 2; j >= 0; j--)
    far[j] =
      far[j + 1] +
      rows[j].reduce((s, p, i) => s + Math.hypot(...p.map((v, k) => v - rows[j + 1][i][k])), 0) /
        nx;
  rows.forEach((row, j) =>
    row.forEach(([x, d, z], i) => {
      const t = (i / (nx - 1)) * 2 * Math.PI,
        X = x * Math.cos(ro) - z * Math.sin(ro),
        Z = x * Math.sin(ro) + z * Math.cos(ro);
      P.push(X0 + X * big, -d * big, middle + Z * big);
      uv.push(off[0] + far[j] * Math.cos(t), off[1] + far[j] * Math.sin(t));
    }),
  );
  cloth({ grid: [nx, ny, P], uv, mat: glaze, around: true, smooth: false });
  rod({
    from: [X0, 0, middle],
    to: [X0, shape === 'nugget' ? -0.04 * big : -0.008, middle],
    r: (shape === 'nugget' ? 0.026 : 0.038) * big,
    mat: 'bare clay',
    seg: 28,
  });
};
// raw white ceramic pulls with a skin like coral, each torn and pressed differently. kind: 'cauliflower' (a head of small knobs), 'crag' (a deeply folded plate), 'ripple' (a plate with sand ripples), 'pitted' (a porous lump) or 'fin' (narrow and upright)
const coralPull = (
  { cloth, rod },
  { x: X0 = 0, kind = 'pitted', seed = 1, roll = 0, middle = 3, big = 1, head = 1 },
) => {
  // head = scale of the head alone, on a neck of the same length
  const hash = (i, j, k, q) => {
      let h =
        Math.imul(i, 374761393) ^
        Math.imul(j, 668265263) ^
        Math.imul(k, 1274126177) ^
        Math.imul(q + seed * 57, 2246822519);
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      h = Math.imul(h ^ (h >>> 15), 2246822519);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    },
    rnd = q => hash(1, 2, 3, q),
    mix = (a, b, t) => a + (b - a) * t,
    ease = t => t * t * (3 - 2 * t);
  const noise = (p, f, q) => {
    const c = p.map(v => Math.floor(v * f)),
      [u, v, w] = p.map((v, i) => ease(v * f - c[i])),
      g = (a, b, d) => hash(c[0] + a, c[1] + b, c[2] + d, q);
    return mix(
      mix(mix(g(0, 0, 0), g(1, 0, 0), u), mix(g(0, 1, 0), g(1, 1, 0), u), v),
      mix(mix(g(0, 0, 1), g(1, 0, 1), u), mix(g(0, 1, 1), g(1, 1, 1), u), v),
      w,
    );
  };
  const cells = (p, f, q) => {
    const c = p.map(v => Math.floor(v * f));
    let m = 9;
    for (let a = -1; a < 2; a++)
      for (let b = -1; b < 2; b++)
        for (let d = -1; d < 2; d++) {
          const [i, j, k] = [c[0] + a, c[1] + b, c[2] + d];
          m = Math.min(
            m,
            Math.hypot(
              p[0] * f - i - hash(i, j, k, q),
              p[1] * f - j - hash(i, j, k, q + 1),
              p[2] * f - k - hash(i, j, k, q + 2),
            ),
          );
        }
    return m;
  }; // distance to the nearest of scattered points
  const fold = (p, f, q) => 1 - Math.abs(2 * noise(p, f, q) - 1),
    rough = p => 0.0035 * (noise(p, 130, 40) - 0.5) + 0.005 * (noise(p, 65, 41) - 0.5);
  const K = {
    cauliflower: [
      0.08,
      0.072,
      0.06,
      0.03,
      p =>
        0.017 * Math.max(0, 1 - cells(p, 30, 5) ** 2 * 1.3) +
        0.006 * Math.max(0, 1 - cells(p, 75, 9) ** 2 * 1.4) -
        0.012,
    ],
    crag: [
      0.1,
      0.082,
      0.034,
      0,
      p =>
        0.021 * (fold([p[0] * 0.55, p[1], p[2] * 1.3], 26, 12) - 0.6) +
        0.009 * (fold(p, 55, 13) - 0.5),
    ],
    ripple: [
      0.108,
      0.082,
      0.03,
      0,
      p =>
        0.006 * Math.sin(p[2] * 330 + 5 * noise(p, 17, 15) + p[0] * 60) +
        0.004 * (noise(p, 30, 16) - 0.5),
    ],
    pitted: [
      0.088,
      0.074,
      0.046,
      0.012,
      p =>
        0.013 * (noise(p, 22, 18) - 0.5) -
        0.012 * Math.max(0, 1 - cells(p, 42, 19) * 1.9) -
        0.005 * Math.max(0, 1 - cells(p, 90, 22) * 1.8),
    ],
    fin: [
      0.036,
      0.108,
      0.042,
      0.006,
      p =>
        0.012 * (noise(p, 24, 25) - 0.5) -
        0.01 * Math.max(0, 1 - cells(p, 46, 26) * 1.9) +
        0.006 * (fold(p, 50, 29) - 0.5),
    ],
  }[kind];
  const [a0, b0, T, dome] = K.map(v => v * head),
    skin = K[4],
    a = a0 * (0.93 + 0.14 * rnd(1)),
    b = b0 * (0.93 + 0.14 * rnd(2)),
    n = 2 + 0.9 * rnd(3),
    bite = rnd(4) * 6.283,
    deep = kind === 'cauliflower' ? 0.1 : 0.1 + 0.2 * rnd(5),
    tilt = [(rnd(6) - 0.5) * 0.32, (rnd(7) - 0.5) * 0.32],
    ph = [8, 9, 10].map(q => rnd(q) * 6.283),
    off = [rnd(11) * 3, rnd(12) * 3, rnd(13) * 3],
    neck = 0.031 * (0.4 + 0.6 * head),
    d0 = 0.062,
    nx = 91,
    ro = (roll * Math.PI) / 180;
  const edge = t => {
    const w = Math.atan2(Math.sin(t - bite), Math.cos(t - bite));
    return (
      (Math.abs(Math.cos(t) / a) ** n + Math.abs(Math.sin(t) / b) ** n) ** (-1 / n) *
      (1 +
        0.06 * Math.cos(2 * t + ph[0]) +
        0.06 * Math.cos(3 * t + ph[1]) +
        0.035 * Math.cos(5 * t + ph[2]) -
        deep * Math.exp(-((w / 0.38) ** 2)))
    );
  };
  // from the front of the cabinet: the plain neck, the underside widening like a funnel, round the rim, over the face. [share of the outline, depth, how rough]
  const line = [
    [0, 0.005, 0],
    [0, 0.02, 0],
    [0, 0.042, 0],
    [0, 0.052, 0.1],
  ];
  for (let i = 1; i <= 11; i++) {
    const q = i / 11;
    line.push([q * 0.93, d0 - 0.008 + T * 0.5 * q ** 1.6, Math.min(1, q * 1.6)]);
  }
  for (let i = 1; i <= 8; i++) {
    const q = ((i / 8) * Math.PI) / 2;
    line.push([0.9 + 0.1 * Math.cos(q * 1.15 - 0.15), d0 + T * (0.5 + 0.5 * Math.sin(q)), 1]);
  }
  const rim = line.at(-1)[0];
  for (let i = 1; i <= 30; i++) {
    const s = rim * (1 - i / 30) + 0.002;
    line.push([s, d0 + T + dome * (1 - (s / rim) ** 2), 1]);
  }
  const ny = line.length,
    base = line.map(([s, d, r]) =>
      Array.from({ length: nx }, (_, i) => {
        const t = (i / (nx - 1)) * 2 * Math.PI,
          face = d > d0 - 0.008,
          R = face && r === 1 && s < 0.9 && d > d0 + T * 0.9 ? s * edge(t) : mix(neck, edge(t), s),
          x = R * Math.cos(t),
          z = R * Math.sin(t);
        return [x, d + r * (x * tilt[0] + z * tilt[1]) * Math.min(1, s), z];
      }),
    );
  const G = [],
    L = [],
    uv = [],
    put = (/** @type {number[]} */ [x, d, z], to) =>
      to.push(
        X0 + (x * Math.cos(ro) - z * Math.sin(ro)) * big,
        -d * big,
        middle + (x * Math.sin(ro) + z * Math.cos(ro)) * big,
      ),
    far = Array(ny).fill(0);
  for (let j = ny - 2; j >= 0; j--)
    far[j] = far[j + 1] + Math.hypot(...base[j][0].map((v, k) => v - base[j + 1][0][k]));
  base.forEach((row, j) =>
    row.forEach((p, i) => {
      const l = row[i ? i - 1 : nx - 2],
        r = row[i < nx - 1 ? i + 1 : 1],
        u = base[Math.max(0, j - 1)][i],
        v = base[Math.min(ny - 1, j + 1)][i],
        A = r.map((q, k) => q - l[k]),
        B = v.map((q, k) => q - u[k]);
      let N = [A[2] * B[1] - A[1] * B[2], A[0] * B[2] - A[2] * B[0], A[1] * B[0] - A[0] * B[1]];
      const len = Math.hypot(...N) || 1,
        mid = Math.max(0, Math.min(1, (ny - 1 - j) / 4));
      N = N.map((q, k) =>
        mix([0, 1, 0][k], q / len, mid),
      ); /* the middle of the face points straight out */
      const t = (i / (nx - 1)) * 2 * Math.PI,
        at = p.map((q, k) => q / head + off[k] + 10),
        h = head * line[j][2] * (skin(at) + rough(at));
      put(
        p.map((q, k) => q + N[k] * h),
        G,
      );
      put(p, L);
      uv.push(off[0] + far[j] * Math.cos(t), off[1] + far[j] * Math.sin(t));
    }),
  );
  cloth({ grid: [nx, ny, G], light: L, uv, mat: 'white coral clay', around: true, crease: 4 });
  rod({
    from: [X0, 0, middle],
    to: [X0, -0.009, middle],
    r: (neck + 0.003) * big,
    mat: 'white coral clay',
    seg: 28,
  }); /* a solid foot: soft light must not be measured inside the hollow neck */
};
// a wooden pull like a small cushion on posts, all rounded: sizes in millimeters. wide = of its face, long = its length (the same for a round knob), deep = from the front of the cabinet, thick = of the cushion, posts = where they stand from the middle
const cushionPull = (
  { cloth, rod },
  { long, wide, deep, thick, post, posts },
  mat,
  { middle = 3, upright = false },
) => {
  const mm = 1 / 304.8,
    R = wide / 2,
    H = long / 2 - R,
    nx = 73,
    G = [],
    uv = [],
    put = (l, a, d) =>
      upright ? [a * mm, -d * mm, middle + l * mm] : [l * mm, -d * mm, middle - a * mm],
    row = (s, d) => {
      for (let i = 0; i < nx; i++) {
        const t = (i / (nx - 1)) * 2 * Math.PI,
          m = H * Math.max(-1, Math.min(1, Math.sin(t) * 1.6)),
          c = Math.cos(t),
          e = Math.sin(t),
          a = R * c * s,
          l = m + R * e * s;
        const p = put(l, a, d);
        G.push(...p);
        uv.push((a + (d - deep) * 0.7) * mm + 0.31, l * mm + 0.17);
      }
    };
  const n = 24;
  for (let j = 0; j <= n; j++) {
    const q = (j / n - 0.5) * Math.PI,
      c = Math.cos(q),
      v = Math.sin(q);
    row(
      Math.max(1e-5, c ** 0.62),
      deep - thick + thick * (0.5 + 0.5 * Math.sign(v) * Math.abs(v) ** 0.9),
    );
  }
  cloth({ grid: [nx, n + 1, G], uv, mat, around: true, smooth: false });
  for (const l of posts)
    rod({
      from: put(l, 0, 0),
      to: put(l, 0, deep - thick * 0.6),
      r: (post / 2) * mm,
      mat,
      seg: 28,
    });
};
// a long bar on four feet, built by hand from clay: meant to be straight, but it wanders a little, swells and thins, shows where fingers pressed it, and no two feet are alike. Feet = [height from the middle, radius at the cabinet, how far it widens into the bar upward and downward], in feet
const handBuiltPull = ({ cloth, rod }, { middle = 3.6, seed = 4, mat = 'white hand clay' }) => {
  const rnd = k => {
      const v = Math.sin(seed * 91.7 + k * 217.3) * 43758.5453;
      return v - Math.floor(v);
    },
    wave = (z, f, k) => {
      const u = z * f + 50,
        i = Math.floor(u),
        t = u - i,
        e = t * t * (3 - 2 * t);
      return (rnd(k * 100 + i) * (1 - e) + rnd(k * 100 + i + 1) * e) * 2 - 1;
    };
  const top = 1.175,
    end = -1.165,
    gap = 0.15,
    feet = [
      [0.775, 0.05, 0.2, 0.075],
      [0.3, 0.046, 0.07, 0.085],
      [-0.305, 0.049, 0.08, 0.07],
      [-0.775, 0.045, 0.075, 0.15],
    ],
    P = 2,
    nx = 57,
    ny = 260;
  const rise = (u, l) => (u <= 0 ? 0 : u >= l ? 1 : (1 - (1 - u / l) ** P) ** (1 / P)),
    run = (h, l) => l * (1 - (1 - Math.min(1, Math.max(0, h)) ** P) ** (1 / P)); // the hollow curve from a foot to the bar, and the same read the other way
  const back = z =>
    Math.min(1, ...feet.map(([c, r, up, down]) => rise(Math.abs(z - c) - r, z > c ? up : down))) *
    gap;
  const bar = z => {
    const e = Math.min(top - z, z - end),
      cap = Math.sqrt(Math.max(0, 1 - Math.max(0, 1 - e / 0.05) ** 2.4)),
      press = 0.05 * wave(z, 9, 3) + 0.035 * wave(z, 17, 4);
    return {
      y: 0.012 * wave(z, 1.7, 1) + 0.003 * wave(z, 6, 5),
      d: gap + 0.043 + 0.012 * wave(z, 2.1, 2) + 0.003 * wave(z, 7, 6),
      a: 0.046 * (1 + 0.07 * wave(z, 2.6, 7) + press) * cap + 1e-4,
      b: 0.043 * (1 + 0.07 * wave(z, 3.1, 8) - press) * cap + 1e-4,
    };
  };
  // rows closer together where the back runs steeply toward the cabinet
  const fine = 4000,
    sum = [0],
    zAt = i => end + ((top - end) * i) / fine;
  for (let i = 1; i <= fine; i++) {
    const c = Math.min(1, Math.min(i, fine - i) / 60);
    sum.push(
      sum[i - 1] + Math.hypot((top - end) / fine, back(zAt(i)) - back(zAt(i - 1))) * (3 - 2 * c),
    );
  }
  const zs = Array.from({ length: ny }, (_, j) => {
    const t = (sum[fine] * j) / (ny - 1);
    let a = 0,
      b = fine;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (sum[m] <= t) a = m;
      else b = m;
    }
    return zAt(a + (t - sum[a]) / (sum[b] - sum[a] || 1));
  });
  const G = [],
    uv = [];
  for (const z of zs) {
    const B = bar(z),
      near = feet.reduce((m, q) => (Math.abs(q[0] - z) < Math.abs(m[0] - z) ? q : m)),
      k = feet.indexOf(near),
      dz = z - near[0],
      l = dz > 0 ? near[2] : near[3],
      lean = 0.012 * (rnd(60 + k) * 2 - 1),
      wide = near[1] * (0.92 + 0.12 * rnd(70 + k)),
      tip = Math.min(1, Math.min(top - z, z - end) / 0.05);
    const f = (y, d) => {
      const p = Math.hypot((y - B.y) / B.a, (d - B.d) / B.b) - 1;
      if (tip < 1 || d > B.d) return p;
      const h = d / gap,
        w = near[1] + run(h, l),
        q = Math.hypot(dz / w, (y - B.y * h - lean * (1 - h)) / wide) - 1,
        K = 0.3,
        m = Math.max(0, K - Math.abs(p - q)) / K;
      return Math.min(p, q) - (m * m * K) / 4;
    }; // bar and foot, melted together
    for (let i = 0; i < nx; i++) {
      const t = (i / (nx - 1)) * 2 * Math.PI,
        c = Math.cos(t),
        e = Math.sin(t),
        far = e < -1e-6 ? (B.d - 0.003) / -e : 1;
      let r = 0,
        was = -1;
      const step = Math.min(0.004, B.a / 6);
      for (let q = step; ; q += step) {
        if (q >= far) {
          r = far;
          break;
        }
        const v = f(B.y + c * q, B.d + e * q);
        if (v > 0) {
          r = q - (step * v) / (v - was);
          break;
        }
        was = v;
      }
      const x = B.y + c * r,
        d = B.d + e * r,
        dent =
          d > 0.03 && tip >= 1
            ? 0.0042 * wave(z + Math.cos(t) * 0.05, 19, 9) +
              0.0024 * wave(z * 0.7 + t * 0.31, 31, 10)
            : 0;
      G.push(x + c * dent, -(d + e * dent), middle + z);
      uv.push(t * 0.055, z);
    }
  }
  cloth({ grid: [nx, ny, G], uv, mat, around: true, smooth: false, flip: true });
  for (const [c, r] of feet)
    rod({ from: [0, 0, middle + c], to: [0, -0.01, middle + c], r: r * 0.7, mat, seg: 24 }); // solid feet, as in coralPull
};
// a metal pull like a ridge of mountains: a band that bows out from the wood, rugged in front, jagged along its top. Millimeters: 98 long, 34 high, 22 deep. x, y = the middle of its foot on a front that faces -y
const mountainPull = (
  { cloth },
  { x: X0 = 0, y: Y0 = 0, middle = 3, seed = 1, mat = 'polished nickel' },
) => {
  const mm = 1 / 304.8,
    hash = (i, j) => {
      const v = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453;
      return v - Math.floor(v);
    },
    ease = t => t * t * (3 - 2 * t),
    noise = (a, b) => {
      const i = Math.floor(a),
        j = Math.floor(b),
        u = ease(a - i),
        v = ease(b - j);
      return (
        (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) +
        (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v
      );
    },
    fold = (a, b) => 1 - Math.abs(2 * noise(a, b) - 1);
  const nx = 57,
    ny = 121,
    G = [],
    arc = a => [-46 * Math.cos(a), 17.5 * Math.sin(a) ** 0.85];
  for (let j = 0; j < ny; j++) {
    const a = Math.PI * Math.min(0.9995, Math.max(0.0005, j / (ny - 1))),
      [cx, cd] = arc(a),
      p = arc(Math.max(1e-4, a - 0.01)),
      q = arc(Math.min(Math.PI - 1e-4, a + 0.01)),
      l = Math.hypot(q[0] - p[0], q[1] - p[1]),
      n = [-(q[1] - p[1]) / l, (q[0] - p[0]) / l],
      s = Math.sin(a) ** 0.55,
      top = 13 + 16 * s + 5.5 * (noise(cx * 0.13 + 9, 3) - 0.35) + 3 * (fold(cx * 0.24, 7) - 0.5),
      cap = j === 0 || j === ny - 1 ? 0.02 : 1;
    for (let i = 0; i < nx; i++) {
      const t = (i / (nx - 1)) * 2 * Math.PI,
        c = Math.cos(t),
        e = Math.sin(t),
        o = 3.1 * Math.sign(c) * Math.abs(c) ** 0.6 * cap,
        z = top / 2 + (top / 2) * Math.sign(e) * Math.abs(e) ** 0.7 * cap,
        front = Math.max(0, c) ** 0.5,
        u = cx * 0.13 + z * 0.07,
        v = z * 0.15 - cx * 0.05,
        r =
          front *
          (4.6 * (fold(u, v) - 0.55) +
            2.4 * (fold(u * 2.3 + 5, v * 2.3) - 0.5) +
            1.1 * (noise(cx * 0.75, z * 0.75) - 0.5));
      G.push(
        X0 + (cx + n[0] * (o + r)) * mm,
        Y0 - Math.max(0, cd + n[1] * (o + r)) * mm,
        middle + (z - 17) * mm,
      );
    }
  }
  cloth({ grid: [nx, ny, G], mat, around: true, smooth: false, flip: true });
};
// a sample board standing on the floor, so the Library shows the whole set
const board = (kit, pull, list, cols) => {
  const step = 0.4,
    rows = Math.ceil(list.length / cols);
  kit.box({
    x: [(-cols * step) / 2, (cols * step) / 2],
    y: [0, 0.06],
    z: [0, rows * step],
    mat: 'fir panel',
    solid: false,
  });
  list.forEach((o, i) =>
    pull(kit, {
      ...o,
      x: ((i % cols) - (cols - 1) / 2) * step,
      middle: (rows - 0.5 - Math.floor(i / cols)) * step,
    }),
  );
};

/** @type {Record<string, import('../types.d.ts').Asset>} */
export const ASSETS = {
  // clumps placed by hand (x east, y north, z above the soil): a long low reach to one side, shorter and higher on the other, leaves at many heights, and one tuft standing out above the rest
  'spreading-manzanita': {
    name: 'Spreading manzanita',
    group: 'Shrubs and trees',
    size: `9' wide, 5' 9" tall`,
    r: 0.5,
    materials: {
      'manzanita new leaf': {
        from: 'manzanita leaf',
        color: '#637d3b',
        through: 0.5,
        leaf: 'oval',
      },
      'old manzanita bark': { from: 'manzanita bark', color: '#4f2c26', bark: 0.6 },
    },
    build: ({ tree }, { avoid }) =>
      tree('manzanita', {
        at: [0, 0],
        z: 0,
        avoid,
        kind: 'manzanita',
        form: 'umbrella',
        leaf: 'manzanita new leaf',
        bark: 'old manzanita bark',
        height: 5.5,
        spread: 6.8,
        trunks: 3,
        splay: 1.05,
        gnarl: 0.9,
        taper: 0.5,
        trunk: 0.19,
        card: 0.34,
        dense: 1.35,
        step: 0.16,
        tip: 0.011,
        wild: 0.5,
        droop: -0.3,
        seed: 6,
        clumps: [
          [0.3, 3.4, 2.4, 1.05, 0.45],
          [-1.2, 2.3, 3.1, 0.95, 0.5],
          [1.2, 2, 3.7, 1.05, 0.55],
          [-0.2, 1.2, 4.2, 1.1, 0.55],
          [-2.2, 0.9, 2.4, 0.85, 0.4],
          [-1.2, -0.2, 3.5, 1, 0.55],
          [2, 0.5, 2.9, 0.95, 0.48],
          [0.5, -0.2, 4.4, 0.95, 0.5],
          [0.3, -1.25, 5, 0.62, 0.5],
          [0.9, -1, 4.3, 0.6, 0.42],
          [-0.8, -1.6, 3.9, 0.88, 0.48],
          [1.4, -1.5, 3.4, 0.88, 0.45],
          [0.2, -2.4, 2.8, 0.82, 0.42],
          [-1.9, -1.4, 2.4, 0.6, 0.3],
          [2.4, -0.7, 2.1, 0.6, 0.3],
          [-1.4, 3.4, 3.2, 0.5, 0.3],
          [0.1, 0.6, 3.2, 0.8, 0.4],
        ],
      }),
  },
  'terracotta-silver-leaf': {
    name: 'Terracotta pot, silver leaves',
    group: 'Potted plants',
    size: `16" pot, 2' 11" tall`,
    r: 0.67,
    materials: TERRACOTTA,
    build: (kit, { avoid }) => {
      kit.lathe({
        at: [0, 0],
        profile: [
          [0, 0],
          [0.55, 0],
          [0.63, 0.04],
          [0.66, 0.13],
          [0.67, 1.4],
          [0.61, 1.4],
          [0.6, 1.2],
        ],
        mat: 'terracotta',
      });
      soil(kit, 0.61, 1.24);
      kit.tree('leaves', {
        at: [0, 0],
        z: 1.24,
        avoid,
        kind: 'silverleaf',
        height: 1.6,
        spread: 2,
        seed: 4,
        solid: false,
      });
    },
  },
  'tall-grey-planter': {
    name: 'Tall grey planter',
    group: 'Potted plants',
    size: `20" pot, 3' 5" tall`,
    r: 0.82,
    materials: { 'grey glaze': { color: '#6d737a', rough: 0.5, pattern: 'glaze' } },
    build: (kit, { avoid }) => {
      kit.lathe({
        at: [0, 0],
        profile: [
          [0, 0],
          [0.46, 0],
          [0.6, 0.07],
          [0.7, 0.22],
          [0.76, 0.45],
          [0.81, 1.1],
          [0.82, 2.6],
          [0.72, 2.6],
          [0.71, 2.3],
        ],
        mat: 'grey glaze',
        seg: 40,
      });
      soil(kit, 0.72, 2.36);
      kit.tree('mat', {
        at: [0, 0],
        z: 2.36,
        kind: 'carpet',
        leaf: 'fresh leaf',
        height: 0.12,
        spread: 1.3,
        card: 0.14,
        seed: 2,
        solid: false,
      });
      kit.tree('stems', {
        at: [0.12, 0.1],
        z: 2.36,
        avoid,
        kind: 'swordfern',
        leaf: 'podocarpus leaf',
        n: 4,
        height: 1.3,
        spread: 1,
        wide: 0.3,
        rise: [1.05, 1.5],
        arch: 0.5,
        seed: 5,
        solid: false,
      });
    },
  },
  'column-cactus': {
    name: 'Column cactus',
    group: 'Potted plants',
    size: `18" pot, 4' 5" tall`,
    r: 0.76,
    materials: DARK,
    build: kit => {
      kit.lathe({
        at: [0, 0],
        profile: [
          [0, 0],
          [0.52, 0],
          [0.6, 0.05],
          [0.7, 0.6],
          [0.75, 1.3],
          [0.77, 1.32],
          [0.77, 1.45],
          [0.69, 1.45],
          [0.67, 1.25],
        ],
        mat: 'dark clay',
      });
      soil(kit, 0.68, 1.32);
      kit.tree('cactus', {
        at: [-0.08, 0],
        z: 1.3,
        kind: 'cactus',
        height: 3.1,
        spread: 0.34,
        arms: [[0.33, -0.06, 0.95, 0.13]],
        seed: 3,
        solid: false,
      });
    },
  },
  'red-agave': {
    name: 'Red-tinged agave',
    group: 'Potted plants',
    size: `14" pot, 2' 5" tall`,
    r: 0.6,
    materials: { ...DARK, 'red agave leaf': { from: 'agave leaf', color: '#8f7458' } },
    build: (kit, { avoid }) => {
      kit.lathe({
        at: [0, 0],
        profile: [
          [0, 0],
          [0.4, 0],
          [0.46, 0.05],
          [0.58, 1],
          [0.6, 1.1],
          [0.53, 1.1],
          [0.52, 0.95],
        ],
        mat: 'dark clay',
      });
      soil(kit, 0.53, 0.98);
      kit.tree('agave', {
        at: [0, 0],
        z: 0.98,
        avoid,
        kind: 'agave',
        leaf: 'red agave leaf',
        height: 1.35,
        spread: 1.9,
        n: 15,
        seed: 8,
        solid: false,
      });
    },
  },
  'round-pot-lavender': {
    name: 'Round pot, lavender',
    group: 'Potted plants',
    size: `20" pot, 2' 4" tall`,
    r: 0.84,
    materials: DARK,
    build: (kit, { avoid }) => {
      kit.lathe({
        at: [0, 0],
        profile: [
          [0, 0],
          [0.42, 0],
          [0.52, 0.05],
          [0.68, 0.4],
          [0.8, 0.9],
          [0.84, 1.35],
          [0.75, 1.35],
          [0.73, 1.15],
        ],
        mat: 'dark clay',
        seg: 36,
      });
      soil(kit, 0.74, 1.2);
      kit.tree('lavender', {
        at: [0, 0],
        z: 1.2,
        avoid,
        kind: 'lavender',
        height: 1.1,
        spread: 1.7,
        seed: 6,
        solid: false,
      });
    },
  },
  'aloe-bowl': {
    name: 'Aloe in a wide bowl',
    group: 'Potted plants',
    size: `21" bowl, 2' 2" tall`,
    r: 0.88,
    materials: DARK,
    build: (kit, { avoid }) => {
      kit.lathe({
        at: [0, 0],
        profile: [
          [0, 0],
          [0.4, 0],
          [0.46, 0.04],
          [0.66, 0.3],
          [0.8, 0.62],
          [0.88, 0.66],
          [0.88, 0.74],
          [0.78, 0.74],
          [0.74, 0.6],
        ],
        mat: 'dark clay',
        seg: 36,
      });
      soil(kit, 0.77, 0.66);
      [
        [0, 0, 1.35, 1.5, 11, 1],
        [0.34, 0.2, 0.95, 1, 9, 2],
        [-0.3, 0.28, 0.85, 0.9, 8, 3],
        [0.02, -0.38, 0.8, 0.9, 8, 4],
      ].forEach(([x, y, height, spread, n, seed]) =>
        kit.tree('aloe', {
          at: [x, y],
          z: 0.64,
          avoid,
          kind: 'agave',
          leaf: 'aloe leaf',
          height,
          spread,
          n,
          wide: 0.15,
          rise: [0.6, 1.5],
          seed,
          solid: false,
        }),
      );
    },
  },
  // kitchen things face -y: that side goes toward the person using them
  // from the maker's drawing, in millimeters
  // the plain one to reach for by default; `metal` = its finish. The spout points to -y, the lever is at +x
  'kitchen-faucet': {
    name: 'Kitchen faucet, plain gooseneck',
    group: 'Kitchen',
    size: `15 5/8" tall, reaches 8 1/4"`,
    r: 0.1,
    build: ({ lathe, tube }, { metal = 'brushed steel' }) => {
      // inches
      const i = v => v / 12,
        R = 4.125,
        zA = 11,
        n = 32,
        turned = (at, P, mat = metal) =>
          lathe({ at: at.map(i), profile: P.map(p => p.map(i)), mat, seg: 48, even: true }),
        bar = (a, b, r, mat = metal) =>
          tube({ points: [a.map(i), b.map(i)], r: i(r), mat, seg: 32, even: true });
      turned(
        [0, 0],
        [
          [1.06, 0],
          [1.06, 0.16],
          [1.02, 0.2],
          [0.88, 0.2],
          [0.88, 4.4],
          [0.84, 4.46],
          [0.54, 4.46],
          [0.54, 4.4],
        ],
      ); // foot and body, their edges just broken; no underside, whose dark would show in the thin foot
      tube({
        points: [
          [0, 0, 4.3],
          ...Array.from({ length: n + 1 }, (_, k) => {
            const t = (Math.PI * k) / n;
            return [0, -R * (1 - Math.cos(t)), zA + R * Math.sin(t)];
          }),
          [0, -2 * R, 10.1],
        ].map(p => p.map(i)),
        r: i(0.5),
        mat: metal,
        seg: 32,
        even: true,
      });
      bar([0, -2 * R, 10.12], [0, -2 * R, 10.04], 0.47, 'black');
      turned(
        [0, -2 * R],
        [
          [0, 6.9],
          [0.5, 6.9],
          [0.6, 6.96],
          [0.6, 7.02],
          [0.56, 10],
          [0.52, 10.05],
          [0, 10.05],
        ],
      );
      bar([0, -2 * R, 6.91], [0, -2 * R, 6.86], 0.44, 'black'); // the spray head that pulls down, with a thin joint above it
      const z = 2.7,
        x = 1.5,
        lean = 0.16,
        at = t => [x + Math.sin(lean) * t, 0, z + Math.cos(lean) * t];
      bar([0.8, 0, z], [0.93, 0, z], 0.52, 'black');
      bar([0.92, 0, z], [1.98, 0, z], 0.56);
      bar([1.98, 0, z], [2.03, 0, z], 0.52); // the hub, and a slim lever that leans out a little
      bar(at(0.4), at(3.9), 0.17);
      bar(at(3.9), at(3.97), 0.145);
      bar(at(3.97), at(4.01), 0.095);
    },
  },
  'pull-out-faucet': {
    name: 'Pull-out kitchen faucet',
    group: 'Kitchen',
    size: `15 3/4" tall, reaches 5 3/4"`,
    r: 0.1,
    product: {
      make: 'Nobili',
      model: 'Respiro RS131117',
      url: 'https://shop.mohd.it/en/rs131117-kitchen-faucet.html',
    },
    build: ({ lathe, rod, tube, knurl }) => {
      // a thick base, a thin neck bent over to a straight spout that leans out 30 degrees, its tip grooved for grip like the round handle at the side, which has a pin lever
      const m = 'brushed steel',
        mm = v => v / 304.8,
        R = mm(31.1),
        zA = mm(356.9),
        T = (150 * Math.PI) / 180,
        L = mm(176),
        tip = mm(50),
        n = 20,
        bend = t => [0, -R * (1 - Math.cos(t)), zA + R * Math.sin(t)],
        E = bend(T),
        at = t => [0, E[1] - Math.sin(T) * t, E[2] + Math.cos(T) * t],
        bar = (from, to, r, mat = m, seg = 24) => rod({ from, to, r: mm(r), mat, seg });
      lathe({
        at: [0, 0],
        profile: [
          [0, 0],
          [26, 0],
          [26, 8],
          [23, 9],
          [23, 135],
          [22, 136],
          [0, 136],
        ].map(p => p.map(mm)),
        mat: m,
      });
      bar([0, 0, mm(136)], [0, 0, mm(137.5)], 13.4, 'black');
      tube({
        points: [
          [0, 0, mm(136)],
          ...Array.from({ length: n + 1 }, (_, i) => bend((T * i) / n)),
          at(L - tip - mm(1.5)),
        ],
        r: mm(12),
        mat: m,
        seg: 24,
      });
      bar(at(L - tip - mm(2)), at(L - tip + mm(0.5)), 11, 'black');
      knurl({ from: at(L - tip), to: at(L), r: mm(12.4), mat: m });
      bar(at(L), at(L + mm(0.3)), 9.5, 'black');
      const h = mm(103),
        x = v => [mm(v), 0, h];
      bar(x(0), x(70), 21);
      bar(x(69), x(73), 19.5, 'black');
      knurl({ from: x(72), to: x(108), r: mm(21.5), mat: m });
      bar([mm(85), 0, h - mm(28)], [mm(85), 0, mm(183)], 3.25, m, 12);
    },
  },
  'induction-cooktop-12': {
    name: 'Induction cooktop, two zones',
    group: 'Kitchen',
    size: `11 13/16" x 20 7/8"`,
    r: 0.5,
    product: {
      make: 'Fisher & Paykel',
      model: 'CI122ZDTB5',
      url: 'https://www.fisherpaykel.com/on/demandware.static/-/Sites-fpa-master-catalog/default/dw68eeacbd/QRG/US/QRG-US-85714.pdf',
    },
    materials: {
      'cooktop glass': { color: '#232426', rough: 0.14 },
      'cooktop line': { color: '#060606', rough: 0.3 },
      'cooktop print': { color: '#8d8f91', rough: 0.5 },
    },
    build: ({ box, pane }) => {
      // the lines are laid out in pixels of the maker's front view: 542 x 958 for the glass
      const W = 0.4922,
        L = 0.8698,
        X = p => ((p - 271) / 271) * W,
        Y = p => L - (p / 479) * L,
        z = 0.0208,
        r = (x0, y0, x1, y1, mat) =>
          pane({
            points: [
              [X(x0), Y(y1), z + 0.0008],
              [X(x1), Y(y1), z + 0.0008],
              [X(x1), Y(y0), z + 0.0008],
              [X(x0), Y(y0), z + 0.0008],
            ],
            mat,
            solid: false,
          }),
        l = 'cooktop line',
        p = 'cooktop print';
      box({ x: [-W, W], y: [-L, L], z: [0, z], mat: 'cooktop glass', solid: false });
      r(36, 60, 507, 63, l);
      r(36, 767, 507, 770, l);
      r(36, 60, 39, 770, l);
      r(504, 60, 507, 770, l);
      r(58, 413, 488, 416, l);
      for (const y of [239, 591]) {
        r(259, y - 1, 283, y + 2, l);
        r(269.5, y - 12, 272.5, y + 12, l);
      }
      const frame = (a, b, c, d) => {
        r(a, b, c, b + 1.4, p);
        r(a, d - 1.4, c, d, p);
        r(a, b, a + 1.4, d, p);
        r(c - 1.4, b, c, d, p);
      };
      frame(82, 882, 224, 894);
      frame(272, 882, 414, 894);
      frame(438, 855, 482, 868);
      for (const x of [69, 259, 461]) {
        frame(x - 6, 882, x + 6, 894);
        r(x - 0.8, 885, x + 0.8, 891, p);
      }
    },
  },
  // a flat foot, a square post at its end, and a three-sided head hinged on top of it that shines out of its lower side. `tilt` = degrees the light leans to the front, `side` = to the left; `lit` = id of a switch that works it
  'aluminum-reading-lamp': {
    name: 'Reading lamp, raw aluminum',
    group: 'Lamps',
    size: `8 1/8" wide, 14" tall`,
    r: 0.45,
    materials: { 'raw aluminum': { color: '#a9a7a2', rough: 0.5, metal: 0.55 } },
    build: ({ prism, box, rod, pane, bulb }, o) => {
      const {
          tilt = 32,
          side = 0.22,
          high = 13.4 / 12,
          power = 12,
          lit,
          mirrored,
          reach = 0 /* an arm this long at the top of the stem, forward, with the head at its end */,
        } = o,
        k = mirrored ? -1 : 1 /* the stem on the other side */,
        two = (a, b) => (k > 0 ? [a, b] : [-b, -a]),
        m = 'raw aluminum',
        S = { solid: false },
        a = (tilt * Math.PI) / 180,
        n = [-Math.sin(a), -Math.cos(a)],
        p = [-Math.cos(a), Math.sin(a)],
        at = (u, v) => [n[0] * v + p[0] * u - reach, high + n[1] * v + p[1] * u],
        X = two(-0.3, 0.262),
        q = 0.035;
      prism({
        outline: [
          [0.345 - q, 0.12 - q, 0],
          [q - 0.333, 0.12 - q, 1],
          [q - 0.333, q - 0.12, 2],
          [0.345 - q, q - 0.12, 3],
        ].flatMap(([x, y, c]) =>
          Array.from({ length: 7 }, (_, i) => {
            const w = ((c + i / 6) * Math.PI) / 2;
            return [k * (x + q * Math.cos(w)), y + q * Math.sin(w)];
          }),
        ),
        z: [0, 0.012],
        mat: m,
        ...S,
      });
      box({
        x: two(0.272, 0.338),
        y: [-0.034, 0.034],
        z: [0.012, reach ? high - 0.034 : high],
        mat: m,
        ...S,
      });
      if (reach)
        box({
          x: two(0.272, 0.338),
          y: [-reach, 0.034],
          z: [high - 0.034, high + 0.034],
          mat: m,
          ...S,
        });
      rod({
        from: [k * 0.268, -reach, high],
        to: [k * 0.342, -reach, high],
        r: 0.05,
        mat: m,
        seg: 40,
        ...S,
      });
      prism({
        x: X,
        outline: [
          at(-0.095, 0.1),
          at(0.095, 0.1),
          at(0.095, 0.088),
          ...Array.from({ length: 11 }, (_, i) => {
            const w = (0.12 + (i / 10) * 0.76) * Math.PI;
            return at(0.044 * Math.cos(w), -0.044 * Math.sin(w));
          }),
          at(-0.095, 0.088),
        ],
        mat: m,
        ...S,
      });
      const c = at(0, 0.085);
      bulb({
        at: [-0.02 * k, c[0]],
        z: c[1],
        r: 0.05,
        lens: 0.03,
        beam: 115,
        toward: [-side * k, ...n],
        power,
        share: 3,
        color: '#ffdcae',
        door: lit,
      });
      pane({
        points: [
          [X[0] + 0.014, -0.081],
          [X[1] - 0.014, -0.081],
          [X[1] - 0.014, 0.081],
          [X[0] + 0.014, 0.081],
        ].map(([x, u]) => [x, ...at(u, 0.1012)]),
        mat: `bulb asset ${o.id || 'aluminum-reading-lamp'}`,
        ...S,
      });
    },
  },
  // a square wood stem on a thin foot of red metal, turning forward at its top with a mitred corner; at the rounded end of the arm hangs a half-round hood of thin red metal on a short peg, and tilts. `high` = height of the arm's middle, `reach` = how far forward the hood is, `mirrored` = the stem on the other side
  'wood-red-hood-lamp': {
    name: 'Lamp, wood arm with a red metal hood and foot',
    group: 'Lamps',
    size: `8 1/2" wide, 10" tall, reaches 6" forward`,
    r: 0.5,
    materials: {
      'lamp oak': { color: '#b98350', rough: 0.5, pattern: 'finegrain', grain: 'long' },
      'lamp red': { color: '#8f3f33', matte: true },
    },
    build: ({ prism, rod, pane, bulb }, o) => {
      const { tilt = 8, high = 9.4 / 12, reach = 0.5, power = 12, kelvin = 2700, mirrored } = o,
        k = mirrored ? -1 : 1,
        two = (a, b) => (k > 0 ? [a, b] : [-b, -a]),
        S = { solid: false },
        w = 'lamp oak',
        red = 'lamp red',
        h = 1 / 24,
        a = (tilt * Math.PI) / 180,
        n = [-Math.sin(a), -Math.cos(a)],
        p = [-Math.cos(a), Math.sin(a)],
        at = (u, v) => [n[0] * v + p[0] * u - reach, high + n[1] * v + p[1] * u],
        X = [-0.3, 0.262],
        stem = two(0.275, 0.275 + 2 * h),
        q = 0.04,
        foot = [-0.333, 0.275 + 2 * h + 0.02];
      prism({
        outline: [
          [foot[1] - q, 0.13 - q, 0],
          [foot[0] + q, 0.13 - q, 1],
          [foot[0] + q, q - 0.13, 2],
          [foot[1] - q, q - 0.13, 3],
        ].flatMap(([x, y, c]) =>
          Array.from({ length: 7 }, (_, i) => {
            const t = ((c + i / 6) * Math.PI) / 2;
            return [k * (x + q * Math.cos(t)), y + q * Math.sin(t)];
          }),
        ),
        z: [0, 0.0156],
        mat: red,
        ...S,
      }); /* 3/16" plate */
      prism({
        x: stem,
        outline: [
          [-h, 0.0156],
          [h, 0.0156],
          [h, high + h],
          [-h, high - h],
        ],
        mat: w,
        ...S,
      }); /* stem and arm meet in a mitre */
      prism({
        x: stem,
        outline: [
          [-h, high - h],
          [h, high + h],
          ...Array.from({ length: 17 }, (_, i) => {
            const t = (0.5 + i / 16) * Math.PI;
            return [h * Math.cos(t) - reach, high + h * Math.sin(t)];
          }),
        ],
        mat: w,
        ...S,
      });
      rod({
        from: [k * (X[1] - 0.004), -reach, high],
        to: [k * 0.28, -reach, high],
        r: 0.018,
        mat: red,
        seg: 24,
        ...S,
      });
      /* the hood: a bent sheet, closed at both ends, its light set 1/4" in */
      const bow = (r, e) =>
          Array.from({ length: 25 }, (_, i) => {
            const t = (i / 24) * Math.PI;
            return at(r * Math.cos(t), 0.02 - r * Math.sin(t) * 0.72 + e);
          }),
        R = 0.095,
        t = 0.006,
        lip = 0.1;
      prism({
        x: two(...X),
        outline: [
          at(R, lip),
          ...bow(R, 0),
          at(-R, lip),
          at(t - R, lip),
          ...bow(R - t, 0).reverse(),
          at(R - t, lip),
        ],
        mat: red,
        ...S,
      });
      for (const x of [
        [X[0], X[0] + t],
        [X[1] - t, X[1]],
      ])
        prism({
          x: two(...x),
          outline: [at(R - t, lip), ...bow(R - t, 0), at(t - R, lip)],
          mat: red,
          ...S,
        });
      const c = at(0, 0.068);
      bulb({
        at: [(k * (X[0] + X[1])) / 2, c[0]],
        z: c[1],
        r: 0.05,
        lens: 0.03,
        beam: 115,
        toward: [0, ...n],
        power,
        kelvin,
        share: 3,
      });
      pane({
        points: [
          [X[0] + t, -R + t],
          [X[1] - t, -R + t],
          [X[1] - t, R - t],
          [X[0] + t, R - t],
        ].map(([x, u]) => [k * x, ...at(u, 0.08)]),
        mat: `bulb asset ${o.id || 'wood-red-hood-lamp'}`,
        ...S,
      });
    },
  },
  'kitchen-bin': {
    name: 'White bin for a pull-out drawer',
    group: 'Kitchen',
    size: `14 1/8" x 10 3/8", 18" tall`,
    r: 0.6,
    materials: { 'bin white': { color: '#eeeeea', rough: 0.45 } },
    build: ({ cloth }, { mat = 'bin white' }) => {
      // rounded box, narrower at the foot: up the outside, over a rolled rim, down the inside, across the floor
      const A = 0.59,
        B = 0.4325,
        H = 1.5;
      let G = [],
        rows = 0;
      const sheet = () => {
          cloth({
            grid: [G.length / 3 / rows, rows, G],
            light: G,
            mat,
            around: true,
            smooth: false,
          });
          G = [];
          rows = 0;
        },
        ring = (inset, z, r = 0.14) => {
          const a = A - inset,
            b = B - inset,
            q = Math.max(0.01, Math.min(r, b - 0.01));
          rows++;
          const P = [];
          for (let c = 0; c < 4; c++) {
            const u = c === 0 || c === 3 ? 1 : -1,
              v = c < 2 ? 1 : -1;
            for (let n = 0; n <= 6; n++) {
              const w = ((c + n / 6) * Math.PI) / 2;
              P.push([u * (a - q) + q * Math.cos(w), v * (b - q) + q * Math.sin(w)]);
            }
          }
          P.forEach((p, i) => {
            G.push(...p, z);
            if (i % 7 === 6) {
              const e = P[(i + 1) % P.length];
              for (let n = 1; n < 6; n++)
                G.push(p[0] + ((e[0] - p[0]) * n) / 6, p[1] + ((e[1] - p[1]) * n) / 6, z);
            }
          });
          /* points along the flat sides too, for even light */ G.push(...P[0], z);
        };
      ring(0.1, 0);
      ring(0.075, 0.012);
      for (const z of [0.4, 0.8, 1.2, 1.43]) ring(0.075 - (z / 1.43) * 0.045, z);
      ring(0, 1.43);
      ring(0, 1.485);
      ring(0.006, H);
      ring(0.022, H);
      sheet();
      /* outside, inside and floor are sheets of their own, or their light runs together */ ring(
        0.022,
        H,
      );
      ring(0.036, 1.49);
      for (const z of [1.2, 0.8, 0.4, 0.03]) ring(0.082 - (z / 1.43) * 0.045, z);
      sheet();
      ring(0.08, 0.03);
      ring(0.25, 0.03);
      ring(0.42, 0.03);
      sheet();
    },
  },
  'small-black-microwave': {
    name: 'Small black microwave',
    group: 'Kitchen',
    size: `17 1/4" wide, 10 1/8" tall`,
    r: 0.75,
    product: {
      make: 'IKEA',
      model: 'TILLREDA, black',
      no: '905.464.78',
      url: 'https://www.ikea.com/us/en/p/tillreda-microwave-oven-black-90546478/',
    },
    materials: {
      'gloss black': { color: '#0d0d0e', rough: 0.12 },
      'satin black': { color: '#17181a', rough: 0.45 },
      'microwave window': { color: '#4a3b27', rough: 0.2 },
      'cooktop print': { color: '#8d8f91', rough: 0.5 },
    },
    build: ({ box, rod, pane }) => {
      const w = 0.72,
        d = 0.5575,
        h = 0.846,
        F = -d + 0.05,
        f = F + 0.06,
        g = 'gloss black';
      for (const x of [-0.6, 0.6])
        for (const y of [-0.4, 0.4])
          rod({ from: [x, y, 0], to: [x, y, 0.03], r: 0.04, mat: 'black' });
      box({ x: [-w, w], y: [f + 0.003, d], z: [0.03, h], mat: 'satin black', solid: true });
      box({ x: [-w, 0.355], y: [F, f], z: [0.03, h], mat: g, solid: false });
      box({ x: [0.362, w], y: [F, f], z: [0.03, h], mat: g, solid: false }); // door and controls, a dark line between them
      const sq = (x0, x1, z0, z1, mat, y = F - 0.001) =>
        pane({
          points: [
            [x0, y, z0],
            [x1, y, z0],
            [x1, y, z1],
            [x0, y, z1],
          ],
          mat,
          solid: false,
        });
      sq(-0.47, 0.13, 0.23, 0.62, 'microwave window');
      for (const z of [0.645, 0.405]) {
        rod({ from: [0.54, F, z], to: [0.54, F - 0.05, z], r: 0.082, mat: 'satin black', seg: 28 });
        sq(0.537, 0.543, z + 0.02, z + 0.075, 'cooktop print', F - 0.0508);
        for (let k = 0; k < 7; k++) {
          const a = (((k / 6) * 240 - 30) * Math.PI) / 180,
            x = 0.54 + Math.cos(a) * 0.105,
            q = z + Math.sin(a) * 0.105;
          sq(x - 0.003, x + 0.003, q - 0.003, q + 0.003, 'cooktop print', F - 0.001);
        }
      }
      rod({
        from: [0.54, F, 0.15],
        to: [0.54, F - 0.004, 0.15],
        r: 0.068,
        mat: 'satin black',
        seg: 28,
      });
    },
  },
  // both face -y, drawn from the maker's pictures; the indoor one's back is at y = .475, its foot is the gray tray
  'airform-indoor': {
    name: 'Airform One, indoor unit',
    group: 'Heating and cooling',
    size: `39 3/8" wide, 12" high, 11 3/8" deep`,
    r: 1.7,
    product: { make: 'Airform', model: 'Airform One, indoor unit', url: 'https://airform.space/' },
    materials: {
      'airform white': { color: '#eceef2', rough: 0.38 },
      'airform tray': { color: '#a4a9b0', rough: 0.45 },
      'airform dark': { color: '#4d5359', rough: 0.5 },
    },
    build: ({ box, prism }) => {
      const W = 1.6405,
        D = 0.4757,
        H = 1.0007,
        lo = 0.09,
        r = 0.02,
        arc = (cx, cz, a) =>
          Array.from({ length: 5 }, (_, i) => {
            const t = ((a + i * 22.5) * Math.PI) / 180;
            return [cx + r * Math.cos(t), cz + r * Math.sin(t)];
          }),
        s = { solid: false };
      prism({
        y: [-D, -D + 0.05],
        outline: [
          ...arc(W - r, H - r, 0),
          ...arc(r - W, H - r, 90),
          ...arc(r - W, lo + r, 180),
          ...arc(W - r, lo + r, 270),
        ],
        mat: 'airform white',
        ...s,
      }); // the flush front panel
      box({
        x: [-W + 0.012, W - 0.012],
        y: [-D + 0.058, D],
        z: [lo + 0.008, H - 0.01],
        mat: 'airform white',
        solid: true,
      });
      const n = 8,
        bow = [
          ...Array.from({ length: n + 1 }, (_, i) => {
            const t = ((i / n) * Math.PI) / 2;
            return [1.12 + 0.32 * Math.cos(t), lo - lo * Math.sin(t)];
          }),
          ...Array.from({ length: n + 1 }, (_, i) => {
            const t = ((1 - i / n) * Math.PI) / 2;
            return [-1.12 - 0.32 * Math.cos(t), lo - lo * Math.sin(t)];
          }),
        ].reverse();
      prism({
        y: [-D + 0.06, D - 0.08],
        outline: [...bow, [1.44, lo + 0.008], [-1.44, lo + 0.008]],
        mat: 'airform tray',
        ...s,
      });
      box({
        x: [-1.14, -0.95],
        y: [-D + 0.1, -D + 0.2],
        z: [-0.03, 0.002],
        mat: 'airform dark',
        ...s,
      });
    },
  }, // the sensor
  'airform-outdoor': {
    name: 'Airform One, outdoor unit',
    group: 'Heating and cooling',
    size: `24" wide, 41" high, 10" deep`,
    r: 1.1,
    product: { make: 'Airform', model: 'Airform One, outdoor unit', url: 'https://airform.space/' },
    materials: {
      'airform white': { color: '#eceef2', rough: 0.38 },
      'airform fins': { color: '#6f7d87', rough: 0.45 },
      'airform dark': { color: '#4d5359', rough: 0.5 },
    },
    build: ({ box, prism, rod }) => {
      const W = 1,
        D = 0.4167,
        H = 3.412,
        B = 0.06,
        r = 0.3,
        s = { solid: false },
        F = -D,
        k = [
          [W - r, H - r, 0],
          [r - W, H - r, 90],
          [r - W, B + r, 180],
          [W - r, B + r, 270],
        ];
      const shape = g =>
        k.flatMap(([cx, cz, a]) =>
          Array.from({ length: 10 }, (_, i) => {
            const t = ((a + i * 10) * Math.PI) / 180,
              q = r - g;
            return [cx + q * Math.cos(t), cz + q * Math.sin(t)];
          }),
        );
      prism({ y: [F + 0.07, D], outline: shape(0), mat: 'airform white', solid: true });
      prism({ y: [F + 0.045, F + 0.07], outline: shape(0.02), mat: 'airform dark', ...s });
      const fans = [2.2, 1.02],
        R = 0.47,
        n = 34,
        w = (2 * (W - 0.025)) / n; // upright fins, cut away in front of the two fans
      for (let i = 0; i < n; i++) {
        const x = -W + 0.025 + (i + 0.5) * w,
          e = Math.max(0, Math.abs(x) - (W - r)),
          c = r - Math.sqrt(Math.max(0, (r - 0.02) ** 2 - e * e)),
          h = Math.sqrt(Math.max(0, R * R - x * x));
        let z = B + c;
        for (const [a, b] of h
          ? [
              [fans[1] - h, fans[1] + h],
              [fans[0] - h, fans[0] + h],
            ]
          : []) {
          box({
            x: [x - w * 0.3, x + w * 0.3],
            y: [F, F + 0.05],
            z: [z, a],
            mat: 'airform fins',
            ...s,
          });
          z = b;
        }
        box({
          x: [x - w * 0.3, x + w * 0.3],
          y: [F, F + 0.05],
          z: [z, H - c],
          mat: 'airform fins',
          ...s,
        });
      }
      for (const z of fans) {
        rod({ from: [0, F + 0.046, z], to: [0, F + 0.038, z], r: R, mat: 'black', seg: 40, ...s });
        for (let i = -3; i <= 3; i++) {
          const q = (i * R) / 4,
            h = Math.sqrt(R * R - q * q);
          rod({
            from: [-h, F + 0.02, z + q],
            to: [h, F + 0.02, z + q],
            r: 0.006,
            mat: 'airform fins',
            ...s,
          });
        }
      }
      box({ x: [-0.3, 0.3], y: [D, D + 0.1], z: [0.8, 1.5], mat: 'airform dark', ...s });
      box({ x: [-0.85, 0.85], y: [-D - 0.12, D + 0.12], z: [0, 0.03], mat: 'airform dark', ...s });
      box({ x: [-0.6, 0.6], y: [-D + 0.08, D - 0.08], z: [0.03, B], mat: 'airform dark', ...s });
    },
  },
  // sizes from the maker's sheet, both face -y; the indoor one's back is at y = .383
  'daikin-oterra-indoor': {
    name: 'Daikin Oterra 9,000 BTU, indoor unit',
    group: 'Heating and cooling',
    size: `30 5/16" wide, 11 3/8" high, 9 3/16" deep`,
    r: 1.3,
    product: {
      make: 'Daikin',
      model: 'Oterra 9,000 BTU, indoor unit',
      no: 'FTXF09BVJU9',
      url: 'https://gotductless.com/products/daikin-ftxf09bvju9-rxf09bvju9-9-000-btu-21-seer2-wall-mounted-heat-pump-system-r32',
    },
    materials: {
      'daikin white': { color: '#f0f0ee', rough: 0.4 },
      'daikin slot': { color: '#55585a', rough: 0.5 },
    },
    build: ({ box, prism }) => {
      const W = 1.263,
        D = 0.383,
        H = 0.945,
        s = { solid: false },
        low = Array.from({ length: 11 }, (_, i) => {
          const t = ((i / 10) * Math.PI) / 2;
          return [-D + 0.35 - 0.3 * Math.cos(t), 0.27 - 0.245 * Math.sin(t)];
        }); // front and underside in one curve
      prism({
        x: [-W, W],
        outline: [
          [D, 0],
          [D, H],
          [-D + 0.2, H],
          [-D + 0.07, H - 0.012],
          [-D + 0.012, H - 0.04],
          [-D, H - 0.07],
          ...low,
        ],
        mat: 'daikin white',
        solid: true,
      });
      const y = z => -D + 0.35 - 0.3 * Math.sqrt(Math.max(0, 1 - ((0.27 - z) / 0.245) ** 2)),
        strip = (x, z0, z1, mat, out) => {
          for (let i = 0; i < 4; i++) {
            const a = z0 + ((z1 - z0) * i) / 4,
              b = z0 + ((z1 - z0) * (i + 1)) / 4;
            prism({
              x,
              outline: [
                [y(a) - out, a],
                [y(a) + 0.02, a],
                [y(b) + 0.02, b],
                [y(b) - out, b],
              ],
              mat,
              ...s,
            });
          }
        };
      strip([-W + 0.1, 0.98], 0.06, 0.19, 'daikin slot', 0.002);
      strip([-W + 0.12, 0.96], 0.068, 0.182, 'daikin white', 0.006);
      box({
        x: [-W + 0.003, W - 0.003],
        y: [-D + 0.045, -D + 0.06],
        z: [0.262, 0.266],
        mat: 'daikin slot',
        ...s,
      });
      strip([1.08, 1.13], 0.11, 0.15, 'daikin slot', 0.003); // the flap, the seam of the front panel, the signal window
    },
  },
  'daikin-oterra-outdoor': {
    name: 'Daikin Oterra 9,000 BTU, outdoor unit',
    group: 'Heating and cooling',
    size: `26 9/16" wide, 21 15/16" high, 11 3/16" deep`,
    r: 1.2,
    product: {
      make: 'Daikin',
      model: 'Oterra 9,000 BTU, outdoor unit',
      no: 'RXF09BVJU9',
      url: 'https://gotductless.com/products/daikin-ftxf09bvju9-rxf09bvju9-9-000-btu-21-seer2-wall-mounted-heat-pump-system-r32',
    },
    materials: {
      'daikin ivory': { color: '#dcd7c6', rough: 0.5 },
      'daikin slot': { color: '#55585a', rough: 0.5 },
    },
    build: ({ box, rod, tube }) => {
      const W = 1.107,
        D = 0.466,
        H = 1.828,
        s = { solid: false },
        m = 'daikin ivory',
        F = -D,
        c = [-0.29, 0.93],
        R = 0.7;
      box({ x: [-W, W], y: [F + 0.03, D], z: [0.1, H - 0.1], mat: m, solid: true });
      box({ x: [-W - 0.012, W + 0.012], y: [F, D + 0.01], z: [H - 0.1, H], mat: m, ...s });
      for (const x of [-0.77, 0.77])
        box({
          x: [x - 0.07, x + 0.07],
          y: [F - 0.03, D + 0.03],
          z: [0, 0.1],
          mat: 'daikin slot',
          ...s,
        });
      box({ x: [0.47, W], y: [F, F + 0.03], z: [0.1, H - 0.1], mat: m, ...s });
      for (let i = 1; i < 6; i++)
        box({
          x: [0.55, W - 0.06],
          y: [F - 0.003, F],
          z: [0.1 + i * 0.25, 0.106 + i * 0.25],
          mat: 'daikin slot',
          ...s,
        });
      rod({
        from: [c[0], F + 0.03, c[1]],
        to: [c[0], F + 0.022, c[1]],
        r: R,
        mat: 'black',
        seg: 48,
        ...s,
      });
      rod({
        from: [c[0], F + 0.022, c[1]],
        to: [c[0], F + 0.008, c[1]],
        r: 0.11,
        mat: 'daikin slot',
        seg: 28,
        ...s,
      });
      for (let i = -9; i <= 9; i++) {
        const q = (i * R) / 9.5,
          h = Math.sqrt(R * R - q * q);
        rod({
          from: [c[0] - h, F + 0.006, c[1] + q],
          to: [c[0] + h, F + 0.006, c[1] + q],
          r: 0.005,
          mat: m,
          ...s,
        });
        if (i % 3 === 0)
          rod({
            from: [c[0] + q, F + 0.002, c[1] - h],
            to: [c[0] + q, F + 0.002, c[1] + h],
            r: 0.005,
            mat: m,
            ...s,
          });
      }
      box({ x: [W, W + 0.1], y: [-0.1, D - 0.1], z: [0.3, 0.95], mat: m, ...s });
    },
  }, // the cover over the pipe valves
  // its front faces -y; w, d, h = its size, drawers = how many. Behind the drawer fronts runs a narrow gap, seen as a line on the top and sides
  'burl-nightstand': {
    name: 'Burl nightstand, silver mountain pulls',
    group: 'Bedroom',
    size: `2' 10" wide, 1' 6" deep, 1' 9" high`,
    r: 1.5,
    materials: {
      burl: { color: '#87452a', rough: 0.3, pattern: 'burl', grain: 'up' },
      'polished nickel': { color: '#cfcbc4', rough: 0.17, metal: 0.93 },
    },
    build: (kit, { w = 17 / 6, d = 1.5, h = 1.75, drawers = 2 }) => {
      const m = 'burl',
        T = 0.0625,
        slit = 0.125 / 12,
        foot = 0.2,
        gap = 0.085,
        f = (h - foot - gap * (drawers - 1)) / drawers,
        thin = { solid: false };
      kit.box({
        x: [0.14 - w / 2, w / 2 - 0.14],
        y: [0.16 - d / 2, d / 2],
        z: [0, foot],
        mat: m,
        ...thin,
      });
      kit.box({ x: [-w / 2, w / 2], y: [T + slit - d / 2, d / 2], z: [foot, h], mat: m });
      for (let i = 0; i < drawers; i++) {
        const z = h - f - i * (f + gap);
        kit.box({ x: [-w / 2, w / 2], y: [-d / 2, T - d / 2], z: [z, z + f], mat: m, ...thin });
        kit.box({
          x: [0.01 - w / 2, w / 2 - 0.01],
          y: [T - d / 2, T + slit - d / 2],
          z: [z + 0.02, z + f - 0.02],
          mat: m,
          ...thin,
        });
        mountainPull(kit, { y: -d / 2, middle: z + f / 2, seed: i + 1 });
      }
    },
  },
  'platform-bed-linen': {
    name: 'Platform bed with two drawers, gray linen',
    group: 'Bedroom',
    size: `7' x 4' 7", full mattress`,
    r: 2.3,
    build: ({ box, rod, cloth, staging }, { pulls = true, forward = 0, to = 1.98 }) => {
      const slid = a => {
        const [nx, ny, P] = grid(a);
        if (forward)
          for (let i = 1; i < P.length; i += 3)
            P[i] =
              (P[i] < -2.83
                ? -2.83 + (P[i] + 2.83) * Math.min(1, (0.665 - forward) / 0.428)
                : P[i]) - forward;
        return [nx, ny, P];
      }; /* forward = how far mattress and bedding lie toward the foot, to make room for a headboard (.35 at most); the duvet's end is pressed in so that it stays on the platform */
      const sewn = (/** @type {any[]} */ [a, b], mat) => {
        cloth({ grid: slid(a), mat });
        cloth({ grid: slid(b), mat, flip: true });
      }; // the platform: a top, and on the open side two equal drawers from the foot to `to` (1.98 = clear of a nightstand 1' 6" deep), then a fixed panel
      box({
        x: [-2.305, 2.305],
        y: [-3.495, 3.495],
        z: [0.9, 0.95],
        mat: 'fine fir',
        solid: false,
      });
      box({ x: [-2.245, 2.305], y: [-3.495, 3.495], z: [0, 0.9], mat: 'fir panel' });
      box({ x: [-2.251, -2.245], y: [-3.47, to], z: [0.1, 0.9], mat: 'black', solid: false });
      box({ x: [-2.305, -2.245], y: [to, 3.495], z: [0, 0.9], mat: 'fir panel', solid: false });
      for (const [a, b] of [
        [-3.495, (to - 3.495) / 2],
        [(to - 3.495) / 2, to],
      ]) {
        box({
          x: [-2.305, -2.245],
          y: [a + 0.022, b - 0.022],
          z: [0.12, 0.878],
          mat: 'fir panel',
          solid: false,
        });
        if (pulls)
          rod({
            from: [-2.405, (a + b) / 2 - 0.25, 0.64],
            to: [-2.405, (a + b) / 2 + 0.25, 0.64],
            r: 0.02,
            mat: 'black',
          });
      }
      staging(() => {
        cloth({
          grid: mattress({
            x: [-2.265, 2.235],
            y: [-2.795 - forward, 3.455 - forward],
            z: [0.95, 1.75],
            round: 0.16,
            corner: 0.32,
          }),
          around: true,
          smooth: false,
          mat: 'white sheet',
          solid: true,
        });
        sewn(CLOTH.duvet, 'gray linen');
        for (const p of CLOTH.shams) sewn(p, 'gray linen');
        for (const p of CLOTH.whites) sewn(p, 'white linen');
      });
    },
  }, // without staging only the platform stays
  // tableware (tableware.js). Bowls and cups read from pictures: sizes are estimates unless there is a product
  'deep-bowls': {
    name: 'Deep stoneware bowls, stack of 4',
    group: 'Tableware',
    size: `6 1/2" across, 2 7/8" high each`,
    r: 0.28,
    materials: BOWLS,
    build: (kit, o) => bowls(kit, { list: ['ochre', 'ochre', 'ochre', 'ochre'], ...o }),
  },
  'deep-serving-bowls': {
    name: 'Large deep stoneware bowls, stack of 2',
    group: 'Tableware',
    size: `9" across, 4" high each`,
    r: 0.38,
    materials: BOWLS,
    build: (kit, o) => bowls(kit, { wide: 9, high: 4, step: 0.7, list: ['ochre', 'ochre'], ...o }),
  },
  'coupe-dinner-bowls': {
    name: 'Low dinner bowls, terracotta, stack of 4',
    group: 'Tableware',
    size: `8 3/4" across, 1 3/4" high each`,
    r: 0.37,
    product: {
      make: 'Heath Ceramics',
      model: 'Coupe Dinner Bowl',
      url: 'https://www.heathceramics.com/products/coupe-dinner-bowl',
    },
    materials: BOWLS,
    build: (kit, o) =>
      bowls(kit, {
        wide: 8.75,
        high: 1.75,
        shape: 'dish',
        step: 0.42,
        list: ['terracotta', 'terracotta', 'terracotta', 'terracotta'],
        ...o,
      }),
  },
  'coupe-dessert-bowls': {
    name: 'Small stoneware bowls, stack of 3',
    group: 'Tableware',
    size: `5 1/2" across, 1 3/4" high each`,
    r: 0.23,
    product: {
      make: 'Heath Ceramics',
      model: 'Coupe Dessert Bowl',
      url: 'https://www.heathceramics.com/collections/bowls/products/dessert-bowl-coupe',
    },
    materials: BOWLS,
    build: (kit, o) =>
      bowls(kit, { wide: 5.5, high: 1.75, step: 0.5, list: ['cream', 'cream', 'cream'], ...o }),
  },
  'coupe-dinner-plates': {
    name: 'Dinner plates, gray, stack of 4',
    group: 'Tableware',
    size: `11" across, 1" high each`,
    r: 0.46,
    product: {
      make: 'Heath Ceramics',
      model: 'Coupe Dinner Plate',
      url: 'https://www.heathceramics.com/collections/1050/products/dinner-plate-coupe',
    },
    materials: BOWLS,
    build: (kit, o) =>
      bowls(kit, {
        wide: 11,
        high: 1,
        shape: 'plate',
        step: 0.2,
        list: ['gray', 'gray', 'gray', 'gray'],
        ...o,
      }),
  },
  'rim-cereal-bowls': {
    name: 'Bowls with a bare clay rim, cocoa, stack of 4',
    group: 'Tableware',
    size: `6" across, 3" high each`,
    r: 0.25,
    product: {
      make: 'Heath Ceramics',
      model: 'Rim Cereal Bowl',
      url: 'https://www.heathceramics.com/collections/rim/products/cereal-bowl-rim',
    },
    materials: BOWLS,
    build: bandedBowls,
  },
  'rim-dessert-bowls': {
    name: 'Small bowls with a bare clay rim, cocoa, stack of 4',
    group: 'Tableware',
    size: `4 1/2" across, 2 1/2" high each`,
    r: 0.19,
    product: {
      make: 'Heath Ceramics',
      model: 'Rim Dessert Bowl, Cocoa',
      url: 'https://www.heathceramics.com/products/dessert-bowl-in-cocoa',
    },
    materials: BOWLS,
    build: (kit, o) => bandedBowls(kit, { wide: 4.5, high: 2.5, ...o }),
  },
  'gooseneck-kettle': {
    name: 'Electric gooseneck kettle',
    group: 'Tableware',
    size: `11 5/8" long with spout and handle, 7" high`,
    r: 0.3,
    product: {
      make: 'Hario',
      model: 'V60 Power Kettle Buono, 800 ml',
      no: 'EVKB-80U-HSV',
      url: 'https://global.hario.com/pickup01.html',
    },
    materials: KETTLE,
    build: kettle,
  },
  'amber-glass-pitcher': {
    name: 'Amber glass pitcher with strainer',
    group: 'Tableware',
    size: `5 3/8" long with spout and handle, 9 1/4" high`,
    r: 0.2,
    product: {
      make: 'Hario',
      model: 'Colors Cold Brew Pitcher, 800 ml, amber',
      no: 'HCB-800-AB',
      url: 'https://global.hario.com/product/tea/coldbrew/HCB.html',
    },
    materials: PITCHER,
    build: pitcher,
  },
  'arc-tumbler': {
    name: 'Glass tumbler, 13 oz',
    group: 'Tableware',
    size: `3 1/2" across, 4" high`,
    r: 0.15,
    product: {
      make: 'LSA International',
      model: 'Arc Tumbler, 13 oz, clear',
      no: 'AC02',
      url: 'https://www.lsa-international.com/en-us/products/arc-tumbler-380ml',
    },
    materials: GLASSES,
    build: tumbler,
  },
  'arc-tumbler-over': {
    name: 'Glass tumbler, upside down',
    group: 'Tableware',
    size: `3 1/2" across, 4" high`,
    r: 0.15,
    product: {
      make: 'LSA International',
      model: 'Arc Tumbler, 13 oz, clear',
      no: 'AC02',
      url: 'https://www.lsa-international.com/en-us/products/arc-tumbler-380ml',
    },
    materials: GLASSES,
    build: (kit, o) => tumbler(kit, { over: true, ...o }),
  },
  'wood-fired-cup': {
    name: 'Wood-fired cup, ash over iron red',
    group: 'Tableware',
    size: `3 1/2" across, 2 7/8" high`,
    r: 0.15,
    materials: POTTERY,
    build: firedCup,
  },
  'wood-fired-cup-dark': {
    name: 'Wood-fired cup, charcoal and brown',
    group: 'Tableware',
    size: `3 1/2" across, 2 7/8" high`,
    r: 0.15,
    materials: POTTERY,
    build: (kit, o) => firedCup(kit, { band: 1, ...o }),
  },
  'wood-fired-cup-brown': {
    name: 'Wood-fired cup, brown with ash',
    group: 'Tableware',
    size: `3 1/2" across, 2 7/8" high`,
    r: 0.15,
    materials: POTTERY,
    build: (kit, o) => firedCup(kit, { band: 3, ...o }),
  },
  'wood-fired-bowl': {
    name: 'Wood-fired bowl, white with an orange flame',
    group: 'Tableware',
    size: `5 1/2" across, 2 5/8" high`,
    r: 0.23,
    materials: POTTERY,
    build: firedBowl,
  },
  'brushed-tea-bowl': {
    name: 'Tea bowl with brushed glaze',
    group: 'Tableware',
    size: `4 1/2" across, 3" high`,
    r: 0.19,
    materials: POTTERY,
    build: teaBowl,
  },
  'rust-spotted-cup': {
    name: 'Pale cup with rust spots',
    group: 'Tableware',
    size: `3 1/2" across, 3" high`,
    r: 0.15,
    materials: POTTERY,
    build: spottedCup,
  },
  'amber-drop-mug': {
    name: 'Amber mug with dark drops',
    group: 'Tableware',
    size: `3 5/8" across, 3 1/8" high`,
    r: 0.2,
    materials: POTTERY,
    build: dropMug,
  },
  // the fruit was dropped into the bowl by a small simulation: middle and direction of each
  'feijoa-bowl': {
    name: 'Bowl of feijoas',
    group: 'Kitchen',
    size: `11 1/2" bowl, 30 fruit`,
    r: 0.48,
    materials: {
      'feijoa skin': { color: '#7d9a55', rough: 0.55, pattern: 'concrete', relief: 0.5 },
      'feijoa crown': { color: '#7d7a50', rough: 0.9 },
    },
    build: ({ lathe, cloth, pane }) => {
      const R = 0.519,
        C = 0.04 + R,
        inside = Array.from({ length: 9 }, (_, i) => {
          const a = (1 - i / 8) * 1.05;
          return [R * Math.sin(a), C - R * Math.cos(a)];
        });
      lathe({
        at: [0, 0],
        profile: [
          [0, 0],
          [0.2, 0],
          [0.215, 0.012],
          [0.3, 0.06],
          [0.4, 0.15],
          [0.463, 0.262],
          [0.47, 0.305],
          ...inside,
        ],
        mat: 'white ceramic',
        seg: 56,
        solid: false,
      });
      const nx = 19,
        ny = 11;
      for (const [x, y, z, ...d] of [
        [-0.035, -0.33, 0.257, 0.868, 0.282, -0.409],
        [0.018, 0.374, 0.312, -0.388, -0.495, -0.777],
        [-0.355, 0.03, 0.287, -0.092, 0.969, 0.229],
        [0.237, 0.045, 0.223, 0.643, -0.101, -0.759],
        [-0.108, -0.12, 0.277, 0.028, -0.889, 0.457],
        [0.302, -0.116, 0.249, 0.36, -0.702, 0.614],
        [-0.102, 0.27, 0.263, 0.291, -0.722, 0.628],
        [0.009, 0.101, 0.25, -0.171, -0.959, -0.226],
        [0.243, 0.202, 0.241, 0.731, -0.669, 0.133],
        [0.358, 0.041, 0.293, 0.141, -0.989, 0.039],
        [0.11, 0.071, 0.339, -0.375, -0.927, -0.002],
        [0.139, 0.307, 0.318, 0.566, 0.721, -0.401],
        [-0.145, 0.067, 0.285, 0.48, 0.847, -0.229],
        [0.162, -0.105, 0.305, 0.033, -0.861, 0.508],
        [-0.247, 0.079, 0.193, 0.251, 0.967, 0.04],
        [-0.082, -0.194, 0.163, 0.037, 0.894, -0.446],
        [0.117, 0.134, 0.147, -0.964, 0.033, -0.264],
        [0.05, 0.256, 0.194, -0.986, -0.035, -0.159],
        [-0.266, 0.223, 0.275, 0.805, 0.378, -0.457],
        [-0.14, -0.003, 0.133, -0.171, -0.983, 0.064],
        [0.064, -0.185, 0.155, -0.29, -0.887, 0.359],
        [0.157, -0.031, 0.14, 0.558, -0.786, 0.267],
        [-0.087, 0.162, 0.15, 0.852, -0.398, -0.339],
        [-0.004, -0.011, 0.111, -0.177, -0.983, 0.026],
        [-0.235, -0.125, 0.198, -0.57, 0.817, 0.089],
        [0.146, -0.351, 0.321, 0.938, 0.195, 0.286],
        [-0.32, -0.172, 0.296, 0.544, -0.831, -0.118],
        [-0.197, -0.296, 0.286, 0.254, 0.559, -0.789],
        [0.184, -0.22, 0.214, 0.301, 0.869, -0.393],
        [0.028, -0.102, 0.262, -0.03, 0.854, -0.519],
      ]) {
        const l = Math.hypot(d[0], d[1]),
          u = l > 0.05 ? [-d[1] / l, d[0] / l, 0] : [1, 0, 0],
          v = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]],
          at = (r, a, t) =>
            [x, y, z].map((c, k) => c + d[k] * t + (u[k] * Math.cos(a) + v[k] * Math.sin(a)) * r),
          G = [];
        for (let j = 0; j < ny; j++) {
          const b = (j / (ny - 1) - 0.5) * Math.PI;
          for (let i = 0; i < nx; i++)
            G.push(
              ...at(
                0.069 * Math.cos(b) ** 0.85 * (1 + 0.06 * Math.sin(b)),
                (i / (nx - 1)) * 2 * Math.PI,
                0.104 * Math.sin(b),
              ),
            );
        }
        cloth({ grid: [nx, ny, G], around: true, smooth: false, mat: 'feijoa skin' });
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2 + x * 40;
          pane({
            points: [at(0.017, a - 0.75, 0.1), at(0.017, a + 0.75, 0.1), at(0.027, a, 0.127)],
            mat: 'feijoa crown',
            solid: false,
          });
        }
      }
    },
  }, // the dried tips of the flower
  // chairs and tables: a chair faces -y, a table's long side runs along x
  'cesca-cane': {
    name: 'Cesca chair, cane, black frame',
    group: 'Tables and chairs',
    size: `18 1/2" wide, 23 1/2" deep, 31 1/2" high, seat 17 3/4"`,
    r: 0.8,
    product: {
      make: 'Knoll',
      model: 'Cesca chair, armless, cane seat and back',
      url: 'https://www.knoll.com/product/cesca-chair-armless',
    },
    materials: {
      chrome: { color: '#d3d6d8', rough: 0.13, metal: 0.95 },
      'ebonized beech': { color: '#33291f', rough: 0.5, pattern: 'hardwood', relief: 0.5 },
      'black rubber': { color: '#161616', rough: 0.9 },
      cane: { color: '#d9b67e', rough: 0.6 },
    },
    build: ({ tube, cloth, cane, rod, box }) => {
      const mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t),
        len = (a, b) => Math.hypot(...a.map((v, k) => v - b[k]));
      const round = (P, closed, n = 9) =>
        P.flatMap(([p, r], i) => {
          if ((!closed && (i === 0 || i === P.length - 1)) || !r) return [p];
          const a = P[(i + P.length - 1) % P.length][0],
            b = P[(i + 1) % P.length][0],
            u = mix(p, a, 1 / len(a, p)).map((v, k) => v - p[k]),
            w = mix(p, b, 1 / len(b, p)).map((v, k) => v - p[k]),
            half =
              Math.acos(
                Math.max(
                  -1,
                  Math.min(
                    1,
                    u.reduce((s, v, k) => s + v * w[k], 0),
                  ),
                ),
              ) / 2,
            t = r / Math.tan(half),
            m = u.map((v, k) => v + w[k]),
            l = Math.hypot(...m),
            c = p.map((v, k) => v + ((m[k] / l) * r) / Math.sin(half)),
            A = p.map((v, k) => v + u[k] * t - c[k]),
            B = p.map((v, k) => v + w[k] * t - c[k]),
            g = Math.PI - 2 * half;
          return Array.from({ length: n + 1 }, (_, j) => {
            const q = j / n;
            return c.map(
              (v, k) => v + (A[k] * Math.sin((1 - q) * g) + B[k] * Math.sin(q * g)) / Math.sin(g),
            );
          });
        });
      // proportions from a side view of the chair: the back leans 12 degrees, from the kink up
      // one tube, bent: from the top of the back down, straight from where the back begins, forward under the seat, down to the floor, back along it and across
      const X = 0.7,
        side = s => [
          [[s * X, 0.899, 2.44], 0],
          [[s * X, 0.75, 1.74], 0.22],
          [[s * X, 0.75, 1.33], 0.22],
          [[s * X, -0.937, 1.345], 0.2],
          [[s * X, -0.937, 0.058], 0.2],
          [[s * X, 0.937, 0.058], 0.2],
        ];
      tube({
        points: round([...side(-1), ...side(1).reverse()]),
        r: 1 / 24,
        mat: 'chrome',
        seg: 20,
      });
      for (const x of [-1, 1]) {
        box({
          x: [x * X - 0.028, x * X + 0.028],
          y: [-0.75, -0.665],
          z: [0, 0.024],
          mat: 'black rubber',
          solid: false,
        });
        box({
          x: [x * 0.48 - 0.0425, x * 0.48 + 0.0425],
          y: [0.909, 0.965],
          z: [0, 0.024],
          mat: 'black rubber',
          solid: false,
        });
      } // rubber pads it stands on
      // the tubes are cut flat where they meet the back, so its frame lies in them; two screws on each side
      for (const x of [-X, X])
        for (const z of [1.86, 2.27]) {
          const y = 0.75 + (z - 1.74) * 0.2126,
            at = d => [x * (1 - 0.012), y + d * 0.978, z - d * 0.208];
          rod({ from: at(0.036), to: at(0.0432), r: 0.0125, mat: 'chrome', seg: 14 });
          rod({ from: at(0.0432), to: at(0.0436), r: 0.006, mat: 'black', seg: 6 });
        }
      // a frame of wood around the cane: a rounded section carried along an outline
      const wood = (O, I, wide, thick, e, put) => {
          const S = [
              [wide - e, thick - e, 0],
              [e, thick - e, 90],
              [e, e, 180],
              [wide - e, e, 270],
            ].flatMap(([a, b, t]) =>
              [0, 1, 2, 3, 4, 5].map(k => {
                const q = ((t + k * 18) * Math.PI) / 180;
                return [a + e * Math.cos(q), b + e * Math.sin(q)];
              }),
            ),
            G = [];
          S.push(S[0]);
          for (let j = 0; j <= O.length; j++)
            for (const [a, b] of S) {
              const q = mix(O[j % O.length], I[j % O.length], a / wide);
              G.push(...put(q[0], q[1], b));
            }
          cloth({
            grid: [S.length, O.length + 1, G],
            around: true,
            smooth: false,
            mat: 'ebonized beech',
          });
        },
        amid = (O, I) => O.map((p, i) => mix(p, I[i], 0.6));
      // the seat: straight in front, narrower and rounded behind, nearly level, its front edge slanting in under itself
      const plan = (f, b, y0, y1, r, q) =>
          round(
            [
              [[0, y0], 0],
              [[f, y0], q],
              [[b, y1], r],
              [[-b, y1], r],
              [[-f, y0], q],
            ],
            true,
          ),
        so = plan(0.77, 0.7, -0.9, 0.66, 0.24, 0.03),
        si = plan(0.65, 0.59, -0.785, 0.545, 0.14, 0.015),
        fall = y => 1.387 - 0.009 * (y + 0.937);
      wood(so, si, 0.115, 0.092, 0.009, (x, y, b) => [
        x,
        y + Math.max(0, (-0.72 - y) / 0.18) * (0.092 - b) * 0.5,
        fall(y) + b,
      ]);
      cane({
        outline: amid(so, si),
        at: (x, y) => [
          x,
          y,
          fall(y) +
            0.088 -
            0.022 * Math.max(0, 1 - (x / 0.66) ** 2) * Math.max(0, 1 - ((y + 0.2) / 0.66) ** 2),
        ],
      });
      // the back: bent around the sitter, its top edge a little lower in the middle
      const H = 0.9,
        w = 0.085,
        bo = plan(0.77, 0.77, 0, H, 0.17, 0.17),
        bi = plan(0.77 - w, 0.77 - w, w, H - w, 0.1, 0.1),
        fine = O =>
          O.flatMap((p, i) => {
            const q = O[(i + 1) % O.length],
              n = len(p, q) > 0.3 ? 10 : 1;
            return Array.from({ length: n }, (_, k) => mix(p, q, k / n));
          }).map(([s, t]) => [
            s,
            t -
              (t > H * 0.5
                ? 0.03 * Math.cos((Math.min(1, Math.abs(s) / 0.6) * Math.PI) / 2) ** 2
                : 0),
          ]);
      const lean = (s, t, b) => {
        const c = 0.978,
          q = 0.208;
        return [s, 0.73 + q * t + 0.07 * (1 - (s / 0.7) ** 2) - b * c, 1.735 + c * t + b * q];
      };
      wood(fine(bo), fine(bi), w, 0.066, 0.024, lean);
      cane({ outline: amid(bo, bi), at: (s, t) => lean(s, t, 0.036), bend: 10 });
    },
  },
  'trestle-table-60': {
    name: 'Trestle table, fir',
    group: 'Tables and chairs',
    size: `5' x 2' 2 1/2", 2' 5" high`,
    r: 1.1,
    build: ({ box }) => {
      const h = 29 / 12,
        t = 1 / 12,
        top = h - t; // two upright boards for legs, 9" in from the ends; a 2x4 on edge between them right under the top, and a lower one that runs through them and 5" past
      box({ x: [-2.5, 2.5], y: [-1.105, 1.105], z: [top, h], mat: 'fine fir', solid: true });
      for (const x of [-1.75, 1.75])
        box({
          x: [x - t / 2, x + t / 2],
          y: [-0.82, 0.82],
          z: [0, top],
          mat: 'fir panel',
          solid: false,
        });
      box({
        x: [-1.75 + t / 2, 1.75 - t / 2],
        y: [-0.0625, 0.0625],
        z: [top - 3.5 / 12, top],
        mat: 'fine fir',
        solid: false,
      });
      box({
        x: [-1.75 - t / 2 - 0.42, 1.75 + t / 2 + 0.42],
        y: [-0.0625, 0.0625],
        z: [0.5, 0.5 + 3.5 / 12],
        mat: 'fine fir',
        solid: false,
      });
    },
  },
  // its back is on y 0, the wall, and z 0 is its lower edge; it faces -y
  'wall-tv-50': {
    name: 'Wall TV, 50"',
    group: 'Electronics',
    size: `3' 8" wide, 2' 1" tall, 2 3/4" off the wall`,
    r: 0.3,
    materials: {
      'tv screen': { color: '#08090b', rough: 0.16 },
      'satin black': { color: '#17181a', rough: 0.45 },
    },
    build: ({ box }) => {
      const w = 1.83,
        h = 2.11,
        F = -0.23,
        m = 'satin black';
      box({ x: [-w, w], y: [F, F + 0.08], z: [0, h], mat: m, solid: false });
      box({
        x: [-w + 0.02, w - 0.02],
        y: [F - 0.003, F],
        z: [0.045, h - 0.02],
        mat: 'tv screen',
        solid: false,
      }); // thin at the edges, thicker below the middle
      box({ x: [-1.3, 1.3], y: [F + 0.08, -0.05], z: [0.12, 1.25], mat: m, solid: false });
      box({ x: [-0.7, 0.7], y: [-0.05, 0], z: [0.45, 1.2], mat: 'black', solid: false });
    },
  },
  // the long bars sit high, so that shoes fit under it. Hewn by hand: every piece a skin over rings that are a little out of true. The top's grain has weathered into grooves
  'rustic-stool': {
    name: 'Rustic stool, wide',
    group: 'Seating',
    size: `29" long, 15" deep, 18" high`,
    r: 1.2,
    materials: {
      'old oak': { color: '#cfa36a', rough: 0.75, pattern: 'finegrain', folds: true },
      'weathered oak': { color: '#c4a67c', rough: 0.9, pattern: 'finegrain', folds: true },
      'oak end grain': { color: '#a87c48', rough: 0.85 },
    },
    build: ({ cloth, rod, prism }) => {
      const n1 = (t, k) =>
          (Math.sin(t * 1.7 + k * 2.1) +
            Math.sin(t * 3.1 + k * 4.7) * 0.6 +
            Math.sin(t * 5.3 + k * 1.3) * 0.35) /
          1.95,
        mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
      // a bar from p to q, 2a by 2b along the axes U and V (U x V points from p to q), its edges eased
      const bar = (p, q, U, V, a, b, seed, wane = 0) => {
        const n = 8,
          m = 22;
        for (let side = 0; side < 4; side++) {
          const Q = [],
            S = [],
            put = (t, k, Q) => {
              const c = mix(p, q, t);
              for (let i = 0; i <= n; i++) {
                const g = ((side - 0.5 + i / n) * Math.PI) / 2,
                  C = Math.cos(g),
                  D = Math.sin(g),
                  e = (Math.abs(C) ** 5 + Math.abs(D) ** 5) ** -0.2,
                  w =
                    k *
                    (1 - wane * t) *
                    (1 +
                      0.045 * n1(t * 7 + Math.round(g / 1.571) * 3, seed) +
                      0.02 * n1(t * 19 + Math.round(g / 0.785) * 5, seed + 3));
                for (let j = 0; j < 3; j++) Q.push(c[j] + (U[j] * a * C + V[j] * b * D) * e * w);
              }
            };
          for (const [t, k] of [
            [0, 0.01],
            [0, 0.93],
            ...Array.from({ length: m + 1 }, (_, j) => [0.004 + (0.992 * j) / m, 1]),
            [1, 0.93],
            [1, 0.01],
          ])
            put(t, k, Q);
          for (let j = 0; j < m + 5; j++) put(0.07 + (0.86 * j) / (m + 4), 1, S);
          cloth({ grid: [n + 1, m + 5, Q], light: S, mat: 'old oak' });
        }
      }; // S: its light is worked out clear of the floor and of the pieces it is let into, where it would be dark
      const X = [1, 0, 0],
        Y = [0, 1, 0],
        Z = [0, 0, 1],
        HI = 1.5,
        T = 0.13,
        W = 0.625,
        L = 1.208,
        foot = [1.13, 0.53],
        head = [0.84, 0.375],
        at = (sx, sy, z) => [
          sx * (foot[0] + ((head[0] - foot[0]) * z) / HI),
          sy * (foot[1] + ((head[1] - foot[1]) * z) / HI),
          z,
        ];
      let k = 1;
      for (const sx of [-1, 1])
        for (const sy of [-1, 1])
          bar(at(sx, sy, 0), at(sx, sy, HI - T + 0.02), X, Y, 0.068, 0.07, k++, -0.06);
      for (const sy of [-1, 1]) {
        const z = 1 + sy * 0.012,
          [p, q] = [at(-1, sy, z), at(1, sy, z)];
        bar(p, q, Y, Z, 0.036, 0.052, k++);
        for (const [e, s] of /** @type {[number[], number][]} */ ([
          [p, -1],
          [q, 1],
        ]))
          rod({
            from: e,
            to: [e[0] + s * 0.078, e[1], e[2]],
            r: 0.034,
            mat: 'oak end grain',
            seg: 14,
          });
      }
      for (const sx of [-1, 1]) {
        const z = 0.4,
          [p, q] = [at(sx, -1, z), at(sx, 1, z)];
        bar(p, q, Z, X, 0.046, 0.034, k++);
        for (const [e, s] of /** @type {[number[], number][]} */ ([
          [p, -1],
          [q, 1],
        ]))
          rod({
            from: e,
            to: [e[0], e[1] + s * 0.079, e[2]],
            r: 0.034,
            mat: 'oak end grain',
            seg: 14,
          });
      }
      // the plank: rings of its cross section from end to end; groove = the soft grain worn away, crack = a split running in from an end
      const N = 220,
        M = 84,
        groove = (x, y) => {
          const v = y + 0.006 * n1(x * 2.2, 5) + 0.003 * n1(x * 6, 2),
            s = Math.abs(Math.sin(Math.PI * (v / 0.036 + 1.3 * n1(v * 9, 7)))) ** 0.6;
          return (
            (1 - s) * 0.013 * (0.65 + 0.5 * n1(x * 2.6 + y * 5, 9)) +
            0.003 * (1 + n1(x * 3 + y * 11, 4))
          );
        },
        crack = (x, y) =>
          [
            [-1, 0.17, 0.55],
            [1, -0.24, 0.4],
            [1, 0.33, 0.25],
          ].reduce((t, [s, c, l]) => {
            const d = (L - s * x) / l;
            return (
              t +
              (d < 1
                ? 0.035 * (1 - d) * Math.exp(-(((y - c - 0.012 * n1(x * 9, 3)) / 0.006) ** 2))
                : 0)
            );
          }, 0);
      const ring = Array.from({ length: N + 1 }, (_, i) =>
          i <= 24
            ? [-1 + (2 * i) / 24, -1]
            : i <= 34
              ? [1, -1 + (2 * (i - 24)) / 10]
              : i <= N - 10
                ? [1 - (2 * (i - 34)) / (N - 44), 1]
                : [-1, 1 - (2 * (i - N + 10)) / 10],
        ),
        P = [],
        Q = [];
      const put = (t, k) => {
        const x0 = -L + 2 * L * t;
        for (const [u, v] of ring) {
          const w = W + 0.014 * n1(x0 * 2.4, u > 0 ? 1 : 6),
            y = u * w * (k < 0.5 ? k : 1 - (1 - k) * 0.25),
            ends = Math.max(0, Math.abs(x0) / L - 0.8) * 5,
            x = x0 + Math.sign(x0) * ends * 0.018 * n1(y * 6, x0 > 0 ? 2 : 8),
            top = v > 0.99,
            edge = Math.min(1, (w - Math.abs(u * w)) / 0.03),
            r = 0.016 * (1 - Math.sqrt(1 - (1 - edge) ** 2)),
            z = HI - T / 2 + ((v * T) / 2) * k - Math.sign(v) * (Math.abs(v) > 0.99 ? r : 0),
            sq = Math.abs(v) < 0.99 ? 0 : 0.006 * (1 - edge) * Math.sign(u);
          P.push(x, y - sq, z - (top && k > 0.5 ? edge * (groove(x, y) + crack(x, y)) : 0));
          Q.push(x, y - sq, z);
        }
      };
      put(0, 0.01);
      put(0, 0.8);
      for (let j = 0; j <= M; j++) put(0.003 + (0.994 * j) / M, 1);
      put(1, 0.8);
      put(1, 0.01);
      cloth({
        grid: [N + 1, M + 5, P],
        light: Q,
        crease: 3.2,
        around: true,
        mat: 'weathered oak',
        solid: true,
      });
      for (const sx of [-1, 1])
        for (const sy of [-1, 1]) {
          const [x, y] = at(sx, sy, HI),
            g = 0.5 + 0.3 * sx * sy;
          prism({
            outline: [0, 1, 2, 3].map(i => [
              x + 0.058 * Math.cos(g + i * 1.571),
              y + 0.05 * Math.sin(g + i * 1.571),
            ]),
            z: [HI - 0.05, HI + 0.003],
            mat: 'oak end grain',
            solid: false,
          });
        }
    },
  }, // the legs' ends, wedged into the top
  // relief in medallion.js; its ceiling is `hang` above z 0. slope = how much that ceiling rises per foot along x and y, for one that is not level
  'medallion-light': {
    name: 'Plaster ceiling medallion with a globe bulb',
    group: 'Lamps',
    size: `14" across, 5 1/4" deep with its bulb`,
    r: 7 / 12,
    hang: 0.4375,
    overhead: true,
    materials: { 'medallion plaster': { color: '#ffffff', rough: 0.95, matte: true, folds: true } },
    build: (
      { cloth, lathe, bulb },
      { wide = 14, power = 10, kelvin = 2400, slope: [kx, ky] = [0, 0] },
    ) => {
      const R = wide / 24,
        top = 0.4375,
        M = relief(),
        at = k =>
          M.points.flatMap(p => {
            const x = p[0] * p[2] * R,
              y = p[1] * p[2] * R;
            return [x, y, top + x * kx + y * ky - p[k] * R];
          }),
        still = { solid: false };
      cloth({
        grid: [M.across, M.rows, at(3)],
        light: at(4),
        shade: M.shade,
        around: true,
        smooth: false,
        mat: 'medallion plaster',
      });
      const r = 0.13,
        z = r + 0.002;
      lathe({
        at: [0, 0],
        seg: 40,
        mat: 'white ceramic',
        profile: [
          [0, z + r * 0.93],
          [0.05, z + r * 0.93],
          [0.056, z + r * 0.98],
          [0.056, top - 0.01],
          [0, top - 0.01],
        ],
        ...still,
      });
      bulb({ at: [0, 0], z, r, power, kelvin });
    },
  }, // a 3 1/8" globe on a porcelain socket
  // hang = how far its foot is below the ceiling when placed from the Library; cable = feet of cable above the shade (its own `cable` in placed.json; then it hangs lower or higher by the difference)
  'saucer-pendant': {
    name: 'Nelson Saucer pendant, small',
    group: 'Lamps',
    size: `17 3/8" wide, 6 3/4" high`,
    r: 0.73,
    hang: 2.05,
    cable: 1.5,
    overhead: true,
    product: {
      make: 'Herman Miller',
      model: 'Nelson Saucer Bubble Pendant, small',
      url: 'https://store.hermanmiller.com/lighting-ceiling-lights-pendants/nelson-saucer-bubble-pendant/100210244.html',
    },
    materials: BUBBLE,
    build: saucer,
  },
  'saucer-pendant-medium': {
    name: 'Nelson Saucer pendant, medium',
    group: 'Lamps',
    size: `24 7/8" wide, 9 7/8" high`,
    r: 1.04,
    hang: 2.31,
    cable: 1.5,
    overhead: true,
    product: {
      make: 'Herman Miller',
      model: 'Nelson Saucer Bubble Pendant, medium',
      no: 'H763M20BNS',
      url: 'https://store.hermanmiller.com/collection-nelson-view-all/nelson-saucer-bubble-pendant-medium/100210243.html',
    },
    materials: BUBBLE,
    build: (kit, o) => saucer(kit, { wide: 24.875, high: 9.875, power: 20, ...o }),
  },
  'paper-lantern': {
    name: 'Round paper lantern',
    group: 'Lamps',
    size: `10" across`,
    r: 0.42,
    hang: 2.29,
    cable: 1.5,
    overhead: true,
    materials: PAPER,
    build: lantern,
  },
  'paper-lantern-16': {
    name: 'Round paper lantern, large',
    group: 'Lamps',
    size: `16" across`,
    r: 0.67,
    hang: 2.81,
    cable: 1.5,
    overhead: true,
    materials: PAPER,
    build: (kit, o) => lantern(kit, { wide: 16, power: 14, ...o }),
  },
  'paper-lantern-18': {
    name: 'Round paper lantern, extra large',
    group: 'Lamps',
    size: `18" across`,
    r: 0.75,
    hang: 2.98,
    cable: 1.5,
    overhead: true,
    materials: PAPER,
    build: (kit, o) => lantern(kit, { wide: 18, power: 15, ...o }),
  },
  'paper-lantern-60': {
    name: 'Round paper lantern, very large',
    group: 'Lamps',
    size: `23 5/8" across, 22 7/8" high`,
    r: 0.99,
    hang: 3.42,
    cable: 1.5,
    overhead: true,
    product: {
      make: 'HAY',
      model: 'Rice Paper Shade, 60 cm, classic white',
      url: 'https://www.finnishdesignshop.com/product/paper-shade-60-cm-classic-white',
    },
    materials: PAPER,
    build: (kit, o) => lantern(kit, { wide: 23.625, high: 22.83, open: 0.2, power: 15, ...o }),
  },
  'paper-lantern-80': {
    name: 'Round paper lantern, giant',
    group: 'Lamps',
    size: `31 1/2" across, 30 1/8" high`,
    r: 1.32,
    hang: 4.03,
    cable: 1.5,
    overhead: true,
    product: {
      make: 'HAY',
      model: 'Rice Paper Shade, 80 cm, classic white',
      url: 'https://www.finnishdesignshop.com/en-us/product/paper-shade-80-cm-classic-white',
    },
    materials: PAPER,
    build: (kit, o) => lantern(kit, { wide: 31.5, high: 30.125, open: 0.2, power: 15, ...o }),
  },
  'paper-lantern-peach': {
    name: 'Peach-shaped paper lantern',
    group: 'Lamps',
    size: `17 3/8" across, 15 3/8" high`,
    r: 0.73,
    hang: 2.78,
    cable: 1.5,
    overhead: true,
    product: {
      make: 'HAY',
      model: 'Common Rice Paper Shade, Peach',
      url: 'https://www.nordicnest.com/brands/hay/common-rice-paper-lamp-shade/?variantId=567279-01',
    },
    materials: PAPER,
    build: peach,
  },
  'bare-bulb-pendant': {
    name: 'Globe bulb on a red cord',
    group: 'Lamps',
    size: `3 3/4" bulb, 6" tall with its socket`,
    r: 0.2,
    hang: 1.99,
    cable: 1.5,
    overhead: true,
    materials: {
      'red lamp cord': { color: '#b3271f', matte: true },
      'red lamp socket': { color: '#b3271f', rough: 0.4 },
    },
    build: bare,
  },
  // its size is read from a drawing and a picture, not from the maker
  'ribbed-square-wall-lamp': {
    name: 'Square wall lamp with a ribbed shade',
    group: 'Lamps',
    size: `about 6" wide, 6 1/4" high, stands out 5"`,
    r: 0.3,
    product: {
      make: 'Human Home',
      model: 'sohnn 21',
      url: 'https://humanhome.co/products/sohnn-21',
    },
    materials: {
      'ribbed white shade': {
        from: 'frosted',
        color: '#fcf6ea',
        matte: true,
        milky: true,
        frost: 0.38,
        reflect: 0.58,
        folds: true,
      },
      'white cord': BUBBLE['white cord'],
    },
    build: ribbed,
  },
  'ruffled-cloth-pendant': {
    name: 'Pendant with three ruffled cloth skirts',
    group: 'Lamps',
    size: `28" wide, 10 1/4" high`,
    r: 1.2,
    hang: 2.35,
    cable: 1.5,
    overhead: true,
    materials: {
      'pale fiber cloth': {
        from: 'frosted',
        color: '#f8f0e0',
        matte: true,
        milky: true,
        frost: 0.6,
        pattern: 'linen',
      },
      'dark edge wire': { color: '#6b5a45', rough: 0.6 },
      'white cord': BUBBLE['white cord'],
    },
    build: ruffle,
  },
  'navy-pendant': {
    name: 'Navy pendant lamp',
    group: 'Lamps',
    size: `13" wide shade, 5" tall`,
    r: 0.54,
    hang: 3.17,
    build: ({ lathe, cyl, bulb, powerAt }, { cable = 2.6, color = 'navy powder coat' }) => {
      const R = 0.54,
        z = 0.16,
        t = z + 0.42;
      powerAt({ z: t + cable });
      lathe({
        at: [0, 0],
        seg: 64,
        even: true,
        mat: color,
        solid: false,
        profile: [
          [R - 0.014, z],
          [R, z],
          [R, z + 0.012],
          [0.075, z + 0.31],
          [0.06, z + 0.335],
          [0.06, t - 0.015],
          [0.045, t],
          [0, t],
        ],
      });
      lathe({
        at: [0, 0],
        seg: 64,
        mat: color,
        solid: false,
        profile: [
          [0, z + 0.29],
          [0.07, z + 0.29],
          [R - 0.014, z],
        ],
      });
      cyl({ at: [0, 0], r: 0.05, z: [z + 0.03, z + 0.29], mat: 'black', seg: 20, solid: false });
      bulb({ at: [0, 0], z: 0.265, r: 0.23, h: 0.2, power: 5.41 /* about 1600 lumens (user) */ });
      cyl({ at: [0, 0], r: 0.009, z: [t, t + cable], mat: 'black', seg: 8, solid: false });
      cyl({
        at: [0, 0],
        r: 0.055,
        z: [t + cable - 0.06, t + cable],
        mat: color,
        seg: 24,
        solid: false,
      });
    },
  },
  // from the maker's drawings (US sheet SS-01829; lid profile from the European seat TC613G, the same shape). Its back is the finished wall, at y 0; z 0 is the floor, for a rim at 16 1/8" as drawn (it can hang from 15" to 19")
  'bath-towels': {
    name: 'Stack of bath towels, white',
    group: 'Bathroom',
    size: `11 3/4" wide, 13 3/4" deep, 4 towels, 8" high`,
    r: 0.75,
    materials: TERRY,
    build: kit => towels(kit, { n: 4, w: 0.98, d: 1.15, t: 0.18 }),
  },
  // a round bar with bent ends. On a wall: the wall is at y 0, the bar's middle `middle` above the floor; `under` = the height of a shelf's underside to hang it from instead, its legs pointing up
  'radius-towel-bar': {
    name: 'Towel rail with round bends, stainless steel',
    group: 'Bathroom',
    size: `12" long, stands out 1 3/4"`,
    r: 0.3,
    product: {
      make: 'CBH (Casson Hardware)',
      model: 'Charlie Radius Towel Bar, 12", satin stainless steel',
      no: 'CBH 6000 C32D 12 TOWEL',
      url: 'https://cassonhardware.com/products/charlie-radius-towel-bar',
    },
    build: ({ tube }, { middle = 4, under, w = 1, metal = 'brushed steel' }) => {
      const out = 1.75 / 12,
        R = 0.068,
        N = 10,
        P = [[-w / 2, 0]];
      for (let i = 0; i <= N; i++) {
        const t = ((i / N) * Math.PI) / 2;
        P.push([-w / 2 + R - R * Math.cos(t), out - R + R * Math.sin(t)]);
      }
      tube({
        points: [...P, ...P.toReversed().map(([x, d]) => [-x, d])].map(([x, d]) =>
          under === undefined ? [x, -d, middle] : [x, 0, under - d],
        ),
        r: 0.3125 / 12,
        mat: metal,
        seg: 28,
      });
    },
  },
  // hangs over a bar along x at y 0, whose middle is .8' above its lowest edge: one thick sheet, folded double, a little wavy toward its ends, with a flat band above each hem
  // caught on the pin of a `steel-pin-hook` (the wall at y 0, the peg's middle 3.2' above z 0). Its shape comes from a simulation, towel.mjs (npm run assets:towel): change how it falls there. The cloth is one sheet; here it gets its thickness, round edges and the flat woven band near both ends
  'hanging-bath-towel': {
    name: 'Bath towel on a hook, white',
    group: 'Bathroom',
    size: `28" x 54", hangs 3' 2"`,
    r: 0.5,
    materials: {
      ...TERRY,
      'white terry band': {
        color: '#f6f4ee',
        matte: true,
        rough: 1,
        pattern: 'linen',
        relief: 1.5,
        soft: 'fluffy',
        folds: true,
      },
    },
    build: ({ cloth }) => {
      const [nx, ny, P] = grid(TOWEL.grid),
        [wide, long] = TOWEL.size,
        open = TOWEL.open.map(b => Uint8Array.from(atob(b), c => c.charCodeAt(0))),
        PEG = 3.2,
        HALF = 0.017,
        BAND = [0.36, 0.62],
        at = (i, j) =>
          (Math.max(0, Math.min(ny - 1, j)) * nx + Math.max(0, Math.min(nx - 1, i))) * 3;
      const out = (i, j) => {
        const [a, b, c, d] = [at(i - 2, j), at(i + 2, j), at(i, j - 2), at(i, j + 2)],
          u = [0, 1, 2].map(e => P[b + e] - P[a + e]),
          v = [0, 1, 2].map(e => P[d + e] - P[c + e]),
          m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
          l = Math.hypot(...m) || 1;
        return m.map(x => x / l);
      };
      const row = (o, j, half) => {
          for (let k = 0; k <= 2 * nx; k++) {
            const back = k >= nx && k < 2 * nx,
              i = k === 2 * nx ? 0 : back ? 2 * nx - 1 - k : k,
              side = back ? 1 : 0,
              a = at(i, j),
              N = out(i, j),
              t = half * (i === 0 || i === nx - 1 ? 0.45 : 1) * (back ? -1 : 1);
            o.p.push(
              P[a] + N[0] * t,
              Math.min(-0.002, P[a + 1] + N[1] * t),
              P[a + 2] + N[2] * t + PEG,
            );
            o.uv.push((i / (nx - 1)) * wide + (back ? 3 : 0), (j / (ny - 1)) * long);
            o.shade.push(open[side][a / 3] / 255);
          }
        },
        put = (o, rows, mat) =>
          cloth({
            grid: [2 * nx + 1, rows, o.p],
            uv: o.uv,
            shade: o.shade,
            around: true,
            crease: 0.7,
            mat,
          }),
        sheet = () => ({ p: [], uv: [], shade: [] });
      const far = j => (Math.min(j, ny - 1 - j) / (ny - 1)) * long,
        all = sheet();
      row(all, 0, 0.001);
      for (let j = 0; j < ny; j++)
        row(
          all,
          j,
          j === 0 || j === ny - 1
            ? HALF * 0.5
            : far(j) > BAND[0] && far(j) < BAND[1]
              ? HALF - 0.008
              : HALF,
        );
      row(all, ny - 1, 0.001);
      put(all, ny + 2, 'white terry');
      for (const end of [0, 1]) {
        const o = sheet();
        let n = 0;
        for (let j = 0; j < ny; j++)
          if (j > ny / 2 === !!end && far(j) > BAND[0] - 0.03 && far(j) < BAND[1] + 0.03) {
            row(o, j, HALF - 0.004);
            n++;
          }
        put(o, n, 'white terry band');
      }
    },
  },
  'hanging-hand-towel': {
    name: 'Hand towel over a rail, white',
    group: 'Bathroom',
    size: `8" wide, hangs 9 1/2" in front and 8" behind`,
    r: 0.4,
    materials: TERRY,
    build: ({ cloth }) => {
      const top = 0.8,
        W = 0.67,
        T = 0.017,
        bar = 0.026 + T + 0.001,
        front = 0.8,
        back = 0.67,
        path = [],
        n = 26,
        o = [],
        ends = [
          [0.0, 0.05],
          [0.004, 0.5],
          [0.012, 0.85],
          [0.024, 1],
        ],
        rows = [
          ...ends,
          ...Array.from({ length: 19 }, (_, i) => [0.024 + ((W - 0.048) * (i + 1)) / 20, 1]),
          ...ends.toReversed().map(([x, k]) => [W - x, k]),
        ];
      for (let i = 0; i <= n; i++) path.push([-1, front * (1 - i / n)]);
      for (let i = 1; i < 10; i++)
        path.push([-Math.cos((i / 10) * Math.PI), -Math.sin((i / 10) * Math.PI) * bar]);
      for (let i = 0; i <= n; i++)
        path.push([1, (back * i) / n]); /* [side, distance below the bar's middle] */
      for (const [x, k] of rows) {
        const mid = path.map(([q, d]) => {
            const L = q < 0 ? front : back,
              f = Math.max(0, d) / L,
              sag = 0.006 * Math.sin(x * 9 + (q < 0 ? 0 : 2)) * f,
              hang = d <= 0 ? bar : T + 0.003 + (bar - T - 0.003) * Math.exp(-d * 9);
            return [
              q * hang +
                (q < 0 ? -1 : 1) * f * (0.008 + 0.008 * Math.sin(x * 15 + (q < 0 ? 0.6 : 2.4))),
              top - d + sag,
              d,
              L,
            ];
          }),
          outer = [],
          inner = [];
        mid.forEach(([y, z, d, L], i) => {
          const a = mid[Math.max(0, i - 1)],
            b = mid[Math.min(mid.length - 1, i + 1)],
            l = Math.hypot(b[0] - a[0], b[1] - a[1]),
            N = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l],
            e = L - d,
            t =
              T * k * (e < 0.02 && d > 0 ? Math.sqrt(Math.max(0.02, 1 - (1 - e / 0.02) ** 2)) : 1),
            dip = 0.006 * Math.exp(-(((e - 0.13) / 0.018) ** 4)) * (d > 0 ? 1 : 0);
          outer.push([y + N[0] * (t - dip * k), z + N[1] * (t - dip * k)]);
          inner.push([y - N[0] * t, z - N[1] * t]);
        });
        const ring = [...outer, ...inner.toReversed()];
        ring.push(ring[0]);
        for (const [y, z] of ring) o.push(x - W / 2, y, z);
      }
      cloth({
        grid: [path.length * 2 + 1, rows.length, o],
        around: true,
        flip: true,
        crease: 1,
        mat: 'white terry',
      });
    },
  },
  'folded-duvet-covers': {
    name: 'Folded duvet covers',
    group: 'Bedroom',
    size: `10" wide, 13" deep, 2 covers, 4" high`,
    r: 0.6,
    materials: LINENS,
    build: kit =>
      folded(
        kit,
        [
          { w: 0.84, d: 1.06, t: 0.175, k: 4, mat: 'gray linen' },
          { w: 0.82, d: 1.05, t: 0.165, k: 4, mat: 'flax linen' },
        ],
        2,
      ),
  },
  'folded-sheets': {
    name: 'Folded bed sheets',
    group: 'Bedroom',
    size: `10 1/2" wide, 13" deep, 4 sheets, 6" high`,
    r: 0.6,
    materials: LINENS,
    build: kit =>
      folded(
        kit,
        [
          { w: 0.88, d: 1.08, t: 0.135, k: 4, mat: 'white linen' },
          { w: 0.87, d: 1.07, t: 0.115, k: 3, mat: 'white linen' },
          { w: 0.88, d: 1.06, t: 0.125, k: 4, mat: 'gray linen' },
          { w: 0.86, d: 1.07, t: 0.11, k: 3, mat: 'gray linen' },
        ],
        5,
      ),
  },
  'folded-pillowcases': {
    name: 'Folded pillowcases',
    group: 'Bedroom',
    size: `6 1/2" wide, 11 1/2" deep, 5 cases, 4 1/4" high`,
    r: 0.5,
    materials: LINENS,
    build: kit =>
      folded(
        kit,
        ['white linen', 'white linen', 'gray linen', 'gray linen', 'flax linen'].map((mat, i) => ({
          w: 0.55 - 0.01 * (i % 2),
          d: 0.96 - 0.015 * (i % 3),
          t: [0.072, 0.068, 0.075, 0.07, 0.066][i],
          k: 2,
          mat,
        })),
        9,
      ),
  },
  'folded-throws': {
    name: 'Two folded fleece throws',
    group: 'Bedroom',
    size: `19" wide, 13" deep, 9 1/2" high`,
    r: 0.85,
    materials: {
      'cream fleece': {
        color: '#efe7d8',
        matte: true,
        rough: 1,
        pattern: 'stucco',
        relief: 2.6,
        soft: 'fluffy',
        folds: true,
      },
      'oatmeal fleece': { from: 'cream fleece', color: '#c2ad93' },
    },
    build: kit =>
      folded(
        kit,
        [
          { w: 1.57, d: 1.08, t: 0.4, k: 2, mat: 'oatmeal fleece', plush: true },
          { w: 1.55, d: 1.06, t: 0.385, k: 2, mat: 'cream fleece', plush: true },
        ],
        4,
      ),
  },
  'hand-towels': {
    name: 'Stack of hand towels, white',
    group: 'Bathroom',
    size: `6" wide, 12" deep, 5 towels, 7" high`,
    r: 0.55,
    materials: TERRY,
    build: kit => towels(kit, { n: 5, w: 0.5, d: 1, t: 0.125, seed: 3 }),
  },
  // the wall is at y 0, the dowel's middle at z 0. 7 1/2" x 4" x 2 1/4" are the shop's sizes; dowel, distance of the rings and height of the strip are read off its photo. The roll hangs on the dowel, so its middle is lower; `roll: false` leaves it out
  'ring-paper-holder': {
    name: 'Toilet paper holder with a wooden bar, white',
    group: 'Bathroom',
    size: `7 1/2" wide, stands out 4", 2 1/4" high`,
    r: 0.35,
    product: {
      make: 'Lostine',
      model: 'Roland Toilet Paper Holder',
      url: 'https://remodelista.com/products/roland-toilet-paper-holder',
    },
    materials: {
      'holder white': { color: '#ecebe6', rough: 0.45 },
      'pale maple': { color: '#dcbc94', rough: 0.55, pattern: 'quiet', grain: 'long' },
      'toilet paper': { color: '#f7f5f0', matte: true, rough: 1 },
      'paper core': { color: '#a98d6c', matte: true, rough: 1 },
    },
    build: ({ box, prism, rod, cloth }, { roll = true }) => {
      const i = 1 / 12,
        no = { solid: false },
        m = 'holder white',
        Y = -2.875 * i,
        X = 2.625 * i,
        t = 0.09 * i,
        h = 0.62 * i,
        ring = (r, y, z, n = 56) =>
          Array.from({ length: n }, (_, k) => [
            y + r * Math.cos((k * 2 * Math.PI) / n),
            z + r * Math.sin((k * 2 * Math.PI) / n),
          ]),
        low = -0.1 * i; // the dowel lies in the lower part of the holes
      box({ x: [-X, X], y: [-t, 0], z: [-h, h], mat: m, ...no });
      for (const s of [-1, 1]) {
        const x = [s * X, s * (X - t)].sort((a, b) => a - b),
          R = 1.125 * i,
          a = Math.asin(h / R),
          n = 48,
          arc = Array.from({ length: n + 1 }, (_, k) => {
            const q = a + (k / n) * (2 * Math.PI - 2 * a);
            return [Y + R * Math.cos(q), R * Math.sin(q)];
          });
        prism({
          x,
          outline: [[-t, h], ...arc, [-t, -h]],
          holes: [ring(0.61 * i, Y, 0)],
          mat: m,
          ...no,
        });
      }
      rod({
        from: [-3.75 * i, Y, low],
        to: [3.75 * i, Y, low],
        r: 0.5 * i,
        mat: 'pale maple',
        seg: 40,
        ...no,
      });
      if (!roll) return;
      const C = 0.8 * i,
        R = 2.2 * i,
        W = 2.05 * i,
        z = low - 0.24 * i,
        N = 72,
        b = 0.05 * i,
        prof = [
          [-W + b, C],
          [-W, C + b],
          [-W, R - b],
          [-W + b * 0.3, R - b * 0.3],
          [-W + b, R],
          [W - b, R],
          [W - b * 0.3, R - b * 0.3],
          [W, R - b],
          [W, C + b],
          [W - b, C],
        ],
        P = [];
      for (const [x, r] of prof)
        for (let k = 0; k <= N; k++) {
          const q = (k / N) * 2 * Math.PI;
          P.push(x, Y + r * Math.cos(q), z + r * Math.sin(q));
        }
      cloth({ grid: [N + 1, prof.length, P], around: true, mat: 'toilet paper' });
      prism({
        x: [-W + b, W - b],
        outline: ring(C, Y, z),
        holes: [ring(C - 0.05 * i, Y, z)],
        mat: 'paper core',
        ...no,
      });
      // the loose end: over the front and 3" down, coming away from the roll a little
      const path = [];
      for (let k = 0; k <= 14; k++) {
        const q = Math.PI / 2 + ((k / 14) * Math.PI) / 2,
          r = R - 0.02 * i + 0.05 * i * Math.min(1, k / 4);
        path.push([Y + r * Math.cos(q), z + r * Math.sin(q)]);
      }
      const [y0] = path.at(-1);
      for (let k = 1; k <= 10; k++)
        path.push([y0 + 0.16 * i * Math.sin((k / 10) * 2.4), z - (3 * i * k) / 10]);
      const loop = [
        ...path.map(([y, z]) => [y - 0.012 * i, z]),
        ...path.toReversed().map(([y, z]) => [y + 0.012 * i, z]),
      ];
      loop.push(loop[0]);
      const Q = [];
      for (const x of [-W + 0.02 * i, 0, W - 0.02 * i]) for (const [y, z] of loop) Q.push(x, y, z);
      cloth({ grid: [loop.length, 3, Q], around: true, mat: 'toilet paper' });
    },
  },
  'rp-compact-toilet': {
    name: 'Wall-hung toilet with flush plate',
    group: 'Bathroom',
    size: `15" wide, 19 1/4" deep, rim 16 1/8" high`,
    r: 0.8,
    clear: 0.254,
    product: {
      make: 'TOTO',
      model: 'RP Compact, with in-wall tank, slim seat and round-button plate',
      no: 'CWT427227CMFG',
      url: 'https://www.totousa.com/filemanager_uploads/product_assets/SpecSheet/SS-01829_CWT427227CMFG.pdf',
    },
    materials: {
      'toilet china': { color: '#f1f0ec', rough: 0.12 },
      'toilet seat white': { color: '#f2f1ee', rough: 0.24 },
      'matte silver': { color: '#b4b6b7', rough: 0.42, metal: 0.75 },
      'plate white': { color: '#f3f3f0', rough: 0.4 },
      'plate gap': { color: '#3c3e40', rough: 0.8 },
    },
    build: ({ cloth, rod, cyl, box, prism, lathe }, { plate = 'matte silver' }) => {
      const mm = 1 / 304.8,
        C = 'toilet china',
        S = 'toilet seat white',
        q = Math.PI / 2,
        steps = n => Array.from({ length: n + 1 }, (_, i) => i / n);
      // the bowl narrows downward on all sides but the back, a little faster near the floor
      const wide = z => {
          const t = ((z - 120) / 290) ** 0.82;
          return { w: 153.5 + 36.5 * t, f: 402 + 88 * t };
        },
        ring = (z, i, more) => {
          const { w, f } = wide(z);
          return { w: w - i, y: [0, f - i], arc: 252 + (48 * (z - 120)) / 290, z, ...more };
        },
        R = 14,
        r = 4;
      cloth({
        around: true,
        smooth: false,
        mat: C,
        solid: true,
        grid: dShell(
          [
            ...[0.001, 0.5, 0.9].map(k => ring(120, R, { k })),
            ...steps(5).map(t => ring(120 + R - R * Math.cos(t * q), R - R * Math.sin(t * q))),
            ...steps(8)
              .slice(1)
              .map(t => ring(134 + 272 * t, 0)),
            ...steps(3)
              .slice(1)
              .map(t => ring(406 + r * Math.sin(t * q), r - r * Math.cos(t * q))),
            ...[0.95, 0.6, 0].map(k => ring(410, r, { k })),
          ],
          230,
        ),
      });
      lathe({
        at: [0, -190 * mm],
        profile: [
          [0, 78 * mm],
          [30 * mm, 81 * mm],
          [55 * mm, 93 * mm],
          [74 * mm, 121 * mm],
        ],
        mat: C,
        seg: 32,
        solid: false,
      }); // the trap, under the bowl
      // the lid: flat at the front, curling up at the back, where it stands clear of the bowl on its hinge
      const y0 = 62,
        top = curve([
          [0, 471],
          [8, 470.5],
          [29, 464],
          [70, 450.5],
          [112, 442],
          [153, 437],
          [194, 435],
          [260, 434.2],
          [428, 433.5],
        ]),
        under = curve([
          [0, 452],
          [29, 444],
          [70, 432],
          [112, 423.5],
          [153, 418.5],
          [194, 416.8],
          [260, 416.6],
          [428, 416.6],
        ]),
        T = y => top(y - y0),
        U = y => under(y - y0),
        e = 5;
      const lid = (i, z, k) => ({ w: 192.5 - i, y: [y0 + i, 490 - i], arc: 284, r: 16 - i, z, k }),
        side = steps(4);
      cloth({
        around: true,
        smooth: false,
        mat: S,
        solid: false,
        grid: dShell(
          [
            ...[0.001, 0.3, 0.6, 0.85].map(k => lid(4, U, k)),
            ...side.map(t => lid(4 - 3 * Math.sin(t * q), y => U(y) + 3 - 3 * Math.cos(t * q))),
            lid(0.4, y => (U(y) + T(y)) / 2),
            ...side.map(t => lid(e - e * Math.cos(t * q), y => T(y) - e + e * Math.sin(t * q))),
            lid(e + 2, T),
          ],
          276,
        ),
      });
      cloth({ smooth: false, mat: S, solid: false, grid: dSheet(lid(e + 2, T)) });
      prism({
        outline: steps(24)
          .map(t => [
            Math.sin(t * 2 * Math.PI) * 125 * mm,
            -(290 + Math.cos(t * 2 * Math.PI) * 145) * mm,
          ])
          .slice(0, -1),
        z: [409 * mm, 418 * mm],
        mat: S,
        solid: false,
      }); // the seat, of which only the shadow under the lid shows
      rod({
        from: [-150 * mm, -80 * mm, 438 * mm],
        to: [150 * mm, -80 * mm, 438 * mm],
        r: 12 * mm,
        mat: S,
      });
      for (const x of [-77.5, 77.5])
        cyl({
          at: [x * mm, -80 * mm],
          r: 13 * mm,
          z: [410 * mm, 436 * mm],
          mat: 'steel',
          seg: 24,
          solid: false,
        });
      // the flush plate YT930: two round buttons, the large one for a full flush. Its height is what the tank's frame gives with the bowl at this height, within an inch or so. plate = its finish: 'matte silver' or 'plate white'
      const X = x => (x - 121.5) * mm,
        Z = 3.27,
        H = 79.5 * mm;
      box({ x: [X(0), X(243)], y: [-10 * mm, 0], z: [Z - H, Z + H], mat: plate, solid: false });
      for (const [x, d, b] of [
        [84, -5, 34],
        [168, -15, 24],
      ]) {
        const z = Z + d * mm;
        rod({
          from: [X(x), -9 * mm, z],
          to: [X(x), -10.4 * mm, z],
          r: (b + 1.2) * mm,
          mat: 'plate gap',
        });
        rod({ from: [X(x), -9 * mm, z], to: [X(x), -11.6 * mm, z], r: b * mm, mat: plate });
      }
    },
  },
  // a fan's grille on a wall, after a maker's photo: 13" square, a round dish pressed into it and a round plate standing in the dish, air going in around its edge. The wall is at y 0; middle = its height
  'fan-grille-round': {
    name: 'Bathroom fan, round plate on a square',
    group: 'Bathroom',
    size: `13" x 13"`,
    r: 0.55,
    clear: 7 - 165 / 304.8,
    materials: {
      'grille white': { color: '#f4f4f2', rough: 0.45 },
      'grille dish': { color: '#b9bbba', rough: 0.7 },
    },
    build: ({ prism, cloth }, { middle = 7 }) => {
      const mm = 1 / 304.8,
        N = 72,
        m = 'grille white',
        ring = r =>
          Array.from({ length: N }, (_, k) => [
            r * mm * Math.cos((k / N) * 2 * Math.PI),
            middle + r * mm * Math.sin((k / N) * 2 * Math.PI),
          ]),
        a = 165 * mm;
      prism({
        y: [-9.5 * mm, 0],
        outline: [
          [-a, middle - a],
          [a, middle - a],
          [a, middle + a],
          [-a, middle + a],
        ],
        holes: [ring(144)],
        mat: m,
        solid: false,
      });
      prism({ y: [-13 * mm, -7 * mm], outline: ring(112), mat: m, solid: false });
      const o = [],
        P = [
          [9.4, 144],
          [8, 139],
          [5, 130],
          [2.5, 121],
          [1.5, 112],
          [1.2, 96],
        ];
      for (const [y, r] of P)
        for (let k = 0; k <= N; k++) {
          const q = (k / N) * 2 * Math.PI;
          o.push(r * mm * Math.cos(q), -y * mm, middle + r * mm * Math.sin(q));
        }
      cloth({ grid: [N + 1, P.length, o], around: true, smooth: false, mat: 'grille dish' });
    },
  },
  // switches: the wall is at y 0, the middle of the plate at z; n = how many side by side, metal = another finish
  'toggle-switch': {
    name: 'Toggle switches on a metal plate',
    group: 'Switches',
    size: `4 1/2" tall, 2 3/4" wide for one`,
    r: 0.2,
    clear: 46 / 12 - 57 / 304.8,
    materials: { 'switch slot': { color: '#2a2a2b', rough: 0.7 } },
    build: (
      { prism, rod, box, cloth, paddle },
      { n = 1, metal = 'brushed steel', middle = 46 / 12 },
    ) => {
      paddles(paddle, n, n, middle);
      const mm = 1 / 304.8,
        p = (x, y, z) => [x * mm, -y * mm, middle + z * mm],
        bar = (x, z, a, b, r, seg = 28, mat = metal) =>
          rod({ from: p(x, a, z), to: p(x, b, z), r: r * mm, mat, seg });
      plate(prism, n, middle, 3, metal);
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * 46;
        for (const z of [-41.7, 41.7]) {
          bar(x, z, 3, 4, 3.8);
          box({
            x: [x - 0.5, x + 0.5].map(v => v * mm),
            y: [-4.1 * mm, -3.9 * mm],
            z: [z - 3.2, z + 3.2].map(v => middle + v * mm),
            mat: 'switch slot',
            solid: false,
          });
        }
        {
          const N = 48,
            hex = q => 0.866 / Math.cos((q % (Math.PI / 3)) - Math.PI / 6),
            o = [],
            P = [
              [3, 10.5],
              [3.6, 10.5],
              [3.8, 10.3],
              [3.8, 8.9],
              [3.9, 8.7, 1],
              [6.3, 8.7, 1],
              [6.6, 8.3, 1],
              [6.65, 6.2],
              [6.8, 5.9],
              [10.7, 5.9],
              [11, 5.6],
              [11, 4.2],
              [9, 4],
            ];
          for (const [y, r, six] of P)
            for (let k = 0; k <= N; k++) {
              const q = (k / N) * 2 * Math.PI,
                u = r * (six ? hex(q) : 1);
              o.push(...p(x + u * Math.cos(q), y, u * Math.sin(q)));
            }
          cloth({ grid: [N + 1, P.length, o], around: true, smooth: false, mat: metal });
          bar(x, 0, 8.8, 9, 4.1, 24, 'switch slot');
        } // washer, nut and threaded collar in one piece, so that light reaches all of it
        const N = 20,
          tilt = 0.3,
          prof = [
            [0, 2.6],
            [4, 2.6],
            [17, 4],
            [21, 4.3],
            [23, 3.9],
            [24.3, 2.7],
            [24.9, 1.2],
            [25, 0.01],
          ],
          o = [];
        for (const [s, r] of prof)
          for (let k = 0; k <= N; k++) {
            const q = (k / N) * 2 * Math.PI,
              u = r * Math.sin(q);
            o.push(
              ...p(
                x + r * Math.cos(q),
                7 + s * Math.cos(tilt) - u * Math.sin(tilt),
                s * Math.sin(tilt) + u * Math.cos(tilt),
              ),
            );
          }
        cloth({ grid: [N + 1, prof.length, o], around: true, smooth: false, mat: metal });
      }
    },
  },
  // the same switch without a plate, set right into wood; `part` = 'collar' or 'lever' draws only that, so that the lever can `flip`: { at: [0, -4 / 304.8, middle], deg: -34 }
  'bare-toggle': {
    name: 'Chrome toggle switch without a plate',
    group: 'Switches',
    size: `13/16" across, 1" deep`,
    r: 0.15,
    clear: 1.2,
    materials: {
      'toggle chrome': { color: '#d4d5d6', rough: 0.08, metal: 1 },
      'switch slot': { color: '#2a2a2b', rough: 0.7 },
    },
    build: ({ rod, cloth }, { middle = 4 / 3, part, metal = 'toggle chrome' }) => {
      const mm = 1 / 304.8,
        p = (x, y, z) => [x * mm, -y * mm, middle + z * mm];
      if (part !== 'lever') {
        const N = 48,
          hex = q => 0.866 / Math.cos((q % (Math.PI / 3)) - Math.PI / 6),
          o = [],
          P = [
            [0, 10.5],
            [0.6, 10.5],
            [0.8, 10.3],
            [0.8, 8.9],
            [0.9, 8.7, 1],
            [3.3, 8.7, 1],
            [3.6, 8.3, 1],
            [3.65, 6.2],
            [3.8, 5.9],
            [7.7, 5.9],
            [8, 5.6],
            [8, 4.2],
            [6, 4],
          ];
        for (const [y, r, six] of P)
          for (let k = 0; k <= N; k++) {
            const q = (k / N) * 2 * Math.PI,
              u = r * (six ? hex(q) : 1);
            o.push(...p(u * Math.cos(q), y, u * Math.sin(q)));
          }
        cloth({ grid: [N + 1, P.length, o], around: true, smooth: false, mat: metal });
        rod({ from: p(0, 5.8, 0), to: p(0, 6, 0), r: 4.1 * mm, mat: 'switch slot', seg: 24 });
      }
      if (part !== 'collar') {
        const N = 20,
          tilt = -0.3,
          prof = [
            [0, 2.6],
            [4, 2.6],
            [17, 4],
            [21, 4.3],
            [23, 3.9],
            [24.3, 2.7],
            [24.9, 1.2],
            [25, 0.01],
          ],
          o = [];
        for (const [s, r] of prof)
          for (let k = 0; k <= N; k++) {
            const q = (k / N) * 2 * Math.PI,
              u = r * Math.sin(q);
            o.push(
              ...p(
                r * Math.cos(q),
                4 + s * Math.cos(tilt) - u * Math.sin(tilt),
                s * Math.sin(tilt) + u * Math.cos(tilt),
              ),
            );
          }
        cloth({ grid: [N + 1, prof.length, o], around: true, smooth: false, mat: metal });
      }
    },
  },
  // after a maker's photo and drawing: plate 120 mm tall, 72 | 120 | 165 | 210 wide for 1 to 4, screws 83 apart; the knob (15.8 across, 16 long), plate thickness and corners are measured off them. deep = how far the plate stands in front of what is behind it, for one let into wood (feet): the box shows as a dark block behind it
  // without a `glaze` it is a board with the whole set; with one it is a single pull (see glazedPull)
  'ceramic-pull': {
    name: 'Colorful ceramic pulls, set of 12',
    group: 'Hardware',
    size: `each 1 1/2" to 2 3/4" across, 1 1/4" to 1 3/4" deep`,
    r: 0.7,
    materials: {
      'bare clay': { color: '#cdb497', rough: 0.85 },
      'glaze cobalt': { color: '#56658f', rough: 0.14, pattern: 'spotglaze' },
      'glaze amber': { color: '#bd7f2b', rough: 0.12, pattern: 'poolglaze' },
      'glaze honey': { color: '#cda65c', rough: 0.14, pattern: 'swirlglaze' },
      'glaze oxblood': { color: '#8a3a26', rough: 0.1, pattern: 'poolglaze' },
      'glaze cream': { color: '#e8e1cf', rough: 0.2 },
      'glaze moss': { color: '#8f933f', rough: 0.14, pattern: 'poolglaze' },
      'glaze celadon': { color: '#a8c8b2', rough: 0.12, pattern: 'swirlglaze' },
      'glaze sea': { color: '#3e83a3', rough: 0.12, pattern: 'poolglaze' },
      'glaze lilac': { color: '#8b9ac8', rough: 0.16, pattern: 'swirlglaze' },
      'glaze rose': { color: '#cb7f8d', rough: 0.14, pattern: 'poolglaze' },
      'glaze tenmoku': { color: '#33241d', rough: 0.1 },
      'glaze navy': { color: '#22386f', rough: 0.1, pattern: 'swirlglaze' },
    },
    build: (kit, o) =>
      o.glaze
        ? glazedPull(kit, o)
        : board(
            kit,
            glazedPull,
            [
              ['slab', 'sea', 3],
              ['nugget', 'amber', 33],
              ['button', 'cobalt', 5],
              ['slab', 'celadon', 12],
              ['nugget', 'oxblood', 9],
              ['button', 'moss', 14],
              ['nugget', 'navy', 21],
              ['slab', 'rose', 25],
              ['nugget', 'cream', 17],
              ['slab', 'lilac', 31],
              ['nugget', 'tenmoku', 58],
              ['button', 'honey', 61],
            ].map(([shape, g, seed]) => ({ shape, glaze: `glaze ${g}`, seed })),
            4,
          ),
  },
  // without a `kind` it is a board with ten; with one it is a single pull (see coralPull)
  // a squashed bell of stiffened honey-colored cloth, closed all around the bulb and open below, narrow at its top, whose upper edge sags where it lies over the peg; it hangs on the arm of a slim carved wood bracket. The wall is at y 0; `middle` = height of the shade's middle; sizes read from a picture
  'cloth-bell-wall-lamp': {
    name: 'Wall lamp, cloth bell on a wood bracket',
    group: 'Lamps',
    size: `6 1/4" wide, 10" high, stands out 5"`,
    r: 0.35,
    materials: {
      'honey cloth': {
        from: 'frosted',
        color: '#ecc48c',
        matte: true,
        milky: true,
        frost: 0.32,
        pattern: 'linen',
      },
      'honey cloth hem': { color: '#cf9a5a', rough: 0.9 },
      'carved maple': { color: '#cfa577', pattern: 'finegrain', grain: 'up', rough: 0.65 },
    },
    build: ({ cloth, tube, bulb, cyl, powerAt }, { middle = 5.5, power = 3, kelvin = 1900 }) => {
      powerAt({ z: middle, toward: [0, -1, 0] });
      const H = 10 / 12,
        z0 = middle - H / 2,
        still = { solid: false },
        NX = 97,
        NZ = 33,
        half = h => 0.262 - 0.108 * h + 0.006 * Math.sin(h * 5),
        front = h => -0.405 + 0.07 * h - 0.012 * Math.sin(h * Math.PI),
        deep = h => 0.036 + 0.262 * (1 - h) ** 0.72,
        pw = v => Math.sign(v) * Math.abs(v) ** 0.5;
      /* one point of the bell: i around it, h up it, d further in */
      const spot = (i, h, d) => {
        const t = ((i / (NX - 1)) * 2 + 0.5) * Math.PI,
          c = pw(Math.cos(t)),
          s = pw(Math.sin(t)),
          D = deep(h) / 2,
          wave = 0.0035 * Math.sin(3 * t + 4 * h) * (1 - 0.6 * h);
        return [
          (half(h) - d) * c,
          front(h) + D + (D - Math.min(d, D * 0.5) + wave) * s,
          z0 + H * h - 0.034 * h ** 5 * (1 - c * c) + 0.004 * Math.sin(2 * t + 1) * (1 - h),
        ];
      };
      const shell = d => {
        const o = [];
        for (let j = 0; j <= NZ; j++)
          for (let i = 0; i < NX; i++) {
            const p = spot(i === NX - 1 ? 0 : i, Math.min(1, j / (NZ - 1)), d);
            if (j === NZ) {
              p[1] = front(1) + deep(1) / 2;
              p[2] += 0.003;
            }
            o.push(...p);
          }
        return [NX, NZ + 1, o];
      }; /* the last row closes the top */
      cloth({ grid: shell(0), around: true, smooth: false, mat: 'honey cloth' });
      cloth({ grid: shell(0.006), around: true, flip: true, smooth: false, mat: 'honey cloth' });
      tube({
        points: Array.from({ length: NX }, (_, i) => spot(i, 0, 0.003)),
        r: 0.0045,
        mat: 'honey cloth hem',
      });
      /* the bracket, carved from one piece: a slim back on the wall, thin at its top and fuller toward its round foot; from its top an arm that dips like a saddle and ends in the peg through the shade. The bulb hangs from the arm, inside the shade */
      const top = z0 + H - 0.045,
        foot = z0 + 0.03,
        tall = top + 0.035 - foot,
        G = [],
        uv = [],
        NA = 28,
        NB = 40;
      for (let j = 0; j <= NB; j++) {
        const h = (1 - Math.cos((j / NB) * Math.PI)) / 2,
          end =
            Math.sqrt(Math.max(0.0001, 1 - Math.max(0, 1 - h / 0.11) ** 2)) *
            Math.sqrt(Math.max(0.0001, 1 - Math.max(0, (h - 0.965) / 0.035) ** 2)),
          w = (0.06 - 0.036 * h ** 0.8) * end,
          t = (0.026 + 0.05 * (1 - h) ** 1.1) * end;
        for (let i = 0; i <= NA; i++) {
          const a = (-i / NA) * 2 * Math.PI,
            u = Math.sin(a);
          G.push(w * Math.cos(a), u < 0 ? -t * (-u) ** 0.8 : 0, foot + tall * h);
          uv.push((i / NA) * 0.25, tall * h);
        }
      }
      cloth({
        grid: [NA + 1, NB + 1, G],
        uv,
        around: true,
        flip: true,
        smooth: false,
        mat: 'carved maple',
      });
      const n = 24,
        A = [
          [-0.012, top + 0.016],
          [-0.1, top - 0.05],
          [-0.2, top - 0.035],
          [front(0.95) - 0.024, top - 0.012],
        ],
        arm = t => {
          const w = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
          return [
            0,
            A.reduce((q, a, k) => q + a[0] * w[k], 0),
            A.reduce((q, a, k) => q + a[1] * w[k], 0),
          ];
        };
      tube({
        points: Array.from({ length: n + 1 }, (_, i) => arm(i / n)),
        r: 0.0155,
        mat: 'carved maple',
      });
      const R0 = 0.08,
        bz = z0 + H * 0.5,
        by = front(0.5) + deep(0.5) / 2,
        from = arm(0.9);
      tube({
        points: [from, [0, by - 0.008, from[2] - 0.06], [0, by, bz + R0 + 0.07]],
        r: 0.006,
        mat: 'honey cloth hem',
      });
      cyl({
        at: [0, by],
        r: 0.028,
        z: [bz + R0 - 0.012, bz + R0 + 0.07],
        mat: 'carved maple',
        seg: 24,
        ...still,
      });
      bulb({ at: [0, by], z: bz, r: R0, power, kelvin });
    },
  },
  // a round peg on a round plate, with a small pin standing up near its end. The wall is at y 0, the peg's middle at `middle`; the peg's and the pin's thickness are read from a picture
  'steel-pin-hook': {
    name: 'Round hook with a pin, stainless steel',
    group: 'Hardware',
    size: `plate 1 3/8" across, stands out 1 11/16"`,
    r: 0.2,
    product: { make: 'AHI', model: 'Wall hook with pin, satin stainless steel' },
    build: ({ rod }, { middle = 4.5, metal = 'brushed steel' }) => {
      const mm = 1 / 304.8,
        turned = (R, a, b) =>
          rod({
            from: [0, -a * mm, middle],
            to: [0, -b * mm, middle],
            r: R * mm,
            mat: metal,
            seg: 48,
            solid: false,
          });
      turned(17.5, 0, 4);
      turned(6, 4, 43);
      rod({
        from: [0, -38.7 * mm, middle + 5.5 * mm],
        to: [0, -38.7 * mm, middle + 21 * mm],
        r: 2 * mm,
        mat: metal,
        seg: 28,
        solid: false,
      });
    },
  },
  // a small J hook bent from a flat steel bar, two screws in its upright. The wall is at y 0, the middle of the upright at `middle`; width, thickness and the arm's slope are read from a picture
  'steel-j-hook': {
    name: 'Single hook, bent flat bar, stainless steel',
    group: 'Hardware',
    size: `2 5/8" high, stands out 1 7/8"`,
    r: 0.2,
    product: {
      make: 'CBH (Casson Hardware)',
      model: 'Charlie Single Hook, satin stainless steel',
      no: 'CBH 62 C32D',
      url: 'https://cassonhardware.com/products/charlie-single-hook',
    },
    build: ({ prism, rod, box }, { middle = 4.5, metal = 'brushed steel' }) => {
      const mm = 1 / 304.8,
        H = 66.6,
        D = 47.6,
        t = 4.8,
        R = 12.5,
        W = 9.5,
        lean = (8 * Math.PI) / 180,
        p = (d, z) => [-d * mm, middle + (z - H / 2) * mm],
        arc = r =>
          Array.from({ length: 13 }, (_, i) => {
            const a = Math.PI + ((Math.PI / 2 + lean) * i) / 12;
            return [R + r * Math.cos(a), R + r * Math.sin(a)];
          }),
        end = q => {
          const [d, z] = q.at(-1);
          return [D, z + (D - d) * Math.tan(lean)];
        },
        out = arc(R),
        inn = arc(R - t);
      prism({
        x: [(-W / 2) * mm, (W / 2) * mm],
        outline: [[0, H], ...out, end(out), end(inn), ...inn.toReversed(), [t, H]].map(q =>
          p(...q),
        ),
        mat: metal,
        solid: false,
      });
      for (const z of [H - 10.5, H - 33]) {
        const [y, Z] = p(t, z);
        rod({
          from: [0, y, Z],
          to: [0, y - 0.4 * mm, Z],
          r: 3.5 * mm,
          mat: 'steel',
          seg: 24,
          solid: false,
        });
        for (const [a, b] of [
          [2, 0.4],
          [0.4, 2],
        ])
          box({
            x: [-a * mm, a * mm],
            y: [y - 0.5 * mm, y - 0.4 * mm],
            z: [Z - b * mm, Z + b * mm],
            mat: 'black',
            solid: false,
          });
      }
    },
  },
  // a hook shaped like an old forged nail, poured in colored concrete, after the maker's drawing (centimeters): a tapered square stem, a flat oval head whose long lip points up. The wall is at y 0, the stem's middle at `middle`
  'concrete-nail-hook': {
    name: 'Concrete hook like a forged nail, terracotta',
    group: 'Hardware',
    size: `stands out 4", head 1 1/4" wide, 1 5/8" high`,
    r: 0.3,
    product: {
      make: 'Urbi et Orbi',
      model: 'Gantzos concrete wall hook, color ARG',
      url: 'https://urbietorbi.gr/portfolio/gantzos/',
    },
    materials: {
      'terracotta concrete': { color: '#965f41', rough: 0.95, matte: true, pattern: 'concrete' },
    },
    build: ({ cloth }, { middle = 4.5, mat = 'terracotta concrete' }) => {
      const cm = 1 / 30.48,
        N = 48,
        sheet = (rows, f, flat) => {
          const o = [],
            uv = [];
          for (const r of rows)
            for (let i = 0; i <= N; i++) {
              const t = (i / N) * 2 * Math.PI,
                [x, d, z] = f(r, Math.cos(t), Math.sin(t));
              o.push(x * cm, -d * cm, middle + z * cm);
              uv.push(...(flat ? [x * cm, z * cm] : [t * 0.9 * cm, d * cm]));
            }
          cloth({ grid: [N + 1, rows.length, o], uv, mat, around: true, smooth: false });
        },
        pow = (v, k) => Math.sign(v) * Math.abs(v) ** k;
      sheet(
        [
          [0, -0.12],
          [0.05, -0.03],
          [0.15, 0],
          ...Array.from({ length: 12 }, (_, i) => [0.6 + i * 0.7, 0]),
          [8.7, 0.01],
          [8.9, 0.04],
          [9.05, 0.08],
          [9.2, 0.13],
        ],
        ([d, more], c, s) => {
          const h = 0.66 + (0.26 * d) / 9.1 + more;
          return [h * pow(c, 0.42), d, h * pow(s, 0.42)];
        },
      );
      const face = (x, u, q, out) => {
        const inner = 9 + 0.42 * u ** 1.5,
          outer = Math.max(inner + 0.2, 10 - 0.55 * u ** 1.7 - 0.3 * Math.abs(x / 1.5) ** 2.6),
          m = (inner + outer) / 2,
          k = q > 0.84 ? Math.sqrt(Math.max(0, 1 - ((q - 0.84) / 0.16) ** 2)) : 1;
        return m + (out ? 1 : -1) * (outer - m) * k;
      }; /* u = 0 at the thick lower edge, 1 at the tip of the lip */
      sheet(
        [
          ...[0.4, 0.6, 0.75, 0.84, 0.89, 0.93, 0.96, 0.985, 1].map(q => [q, 0]),
          ...[0.985, 0.96, 0.93, 0.89, 0.84, 0.74, 0.6, 0.45, 0.3, 0.15, 0.001].map(q => [q, 1]),
        ],
        ([q, out], c, s) => {
          const z = 2.1 * pow(s, 0.8) * q,
            x = 1.5 * pow(c, 0.8) * q * (1 - 0.1 * (z / 2.1)),
            u = (z + 2.1) / 4.2;
          return [x, face(x, u, q, out), z + 0.844];
        },
        true,
      );
    },
  },
  'coral-pull': {
    name: 'White ceramic pulls like coral, set of 10',
    group: 'Hardware',
    size: `each 1 3/4" to 2 3/4" across, about 1 1/4" to 1 3/4" deep`,
    r: 0.9,
    materials: {
      'white coral clay': {
        color: '#e9e3d8',
        rough: 0.95,
        pattern: 'coral',
        matte: true,
        folds: true,
      },
    },
    build: (kit, o) =>
      o.kind
        ? coralPull(kit, o)
        : board(
            kit,
            coralPull,
            [
              'cauliflower',
              'crag',
              'pitted',
              'ripple',
              'fin',
              'crag',
              'pitted',
              'cauliflower',
              'fin',
              'ripple',
            ].map((kind, i) => ({ kind, seed: i + 1 })),
            5,
          ),
  },
  // a round bar on two posts, on a front at y 0; `middle` = height of its middle, `long` = its length in inches (12, 18 or 24), `upright` = standing. Without `long` it is a board with one of each
  'round-bar-pull': {
    name: 'Round bar pull, satin nickel',
    group: 'Hardware',
    size: `12", 18" or 24" long, 1/2" thick, 1 1/4" deep`,
    r: 1.1,
    product: {
      make: 'CBH',
      model: 'Charlie Round Cabinet Pull, satin nickel',
      no: 'CBH 560 C15',
      url: 'https://cassonhardware.com/products/charlie-round-cabinet-pull-1',
    },
    materials: { 'satin nickel': { color: '#b3aea6', rough: 0.35, metal: 0.8 } },
    build: ({ rod, box }, o) => {
      const one = ({ long, middle = 3, upright = false, mat = 'satin nickel' }) => {
        const p = (l, d) => (upright ? [0, -d, middle + l] : [l, -d, middle]),
          r = 0.25 / 12,
          d = 1.25 / 12 - r,
          L = long / 24;
        rod({ from: p(-L, d), to: p(L, d), r, mat, seg: 32 });
        for (const s of [-1, 1])
          rod({
            from: p(s * (L - 1.5 / 12), 0),
            to: p(s * (L - 1.5 / 12), d),
            r: 0.24 / 12,
            mat,
            seg: 28,
          });
      };
      if (o.long) one(o);
      else {
        box({ x: [-1.1, 1.1], y: [0, 0.06], z: [0, 1], mat: 'fir panel', solid: false });
        [24, 18, 12].forEach((long, i) => one({ long, middle: 0.25 + i * 0.25 }));
      }
    },
  },
  // both sit on a front at y 0; `middle` = height of the middle, `upright` = standing
  'walnut-cushion-handle': {
    name: 'Rounded walnut handle',
    group: 'Hardware',
    size: `8 13/16" long, 15/16" wide, 1 1/8" deep`,
    r: 0.4,
    clear: 2.9,
    product: {
      make: 'Furnipart',
      model: 'Brutus handle, clear lacquered walnut',
      no: '106120160-292',
      url: 'https://cassonhardware.com/products/brutus-cabinet-handle',
    },
    materials: { 'pull walnut': { from: 'walnut', color: '#76503c', rough: 0.42, boards: null } },
    build: (kit, o) =>
      cushionPull(
        kit,
        { long: 224, wide: 24, deep: 28, thick: 11, post: 12, posts: [-80, 80] },
        'pull walnut',
        o,
      ),
  },
  'walnut-cushion-knob': {
    name: 'Round walnut knob',
    group: 'Hardware',
    size: `1 1/4" across, 1" deep`,
    r: 0.15,
    clear: 2.9,
    product: {
      make: 'Furnipart',
      model: 'Brutus knob, clear lacquered walnut',
      no: '106220032-292',
      url: 'https://cassonhardware.com/products/brutus-cabinet-knob',
    },
    materials: { 'pull walnut': { from: 'walnut', color: '#76503c', rough: 0.42, boards: null } },
    build: (kit, o) =>
      cushionPull(
        kit,
        { long: 32, wide: 32, deep: 25, thick: 10, post: 12, posts: [0] },
        'pull walnut',
        o,
      ),
  },
  'oak-cushion-knob': {
    name: 'Round oak knob',
    group: 'Hardware',
    size: `1 1/4" across, 1" deep`,
    r: 0.15,
    clear: 2.9,
    product: {
      make: 'Furnipart',
      model: 'Brutus knob, clear lacquered oak',
      no: '106220032-052',
      url: 'https://cassonhardware.com/products/brutus-cabinet-knob',
    },
    materials: { 'pull oak': { from: 'oak', color: '#cfa673', rough: 0.42, boards: null } },
    build: (kit, o) =>
      cushionPull(
        kit,
        { long: 32, wide: 32, deep: 25, thick: 10, post: 12, posts: [0] },
        'pull oak',
        o,
      ),
  },
  // sits on a front at y 0; `middle` = height of its middle; another `seed` = another try by the same hands
  'hand-built-pull': {
    name: 'Hand-built ceramic bar on four feet',
    group: 'Hardware',
    size: `2' 4" long, 1 1/8" wide, about 2 7/8" deep`,
    r: 0.3,
    clear: 2.4,
    materials: { 'white hand clay': { color: '#e9e3d8', rough: 0.5 } },
    build: (kit, o) => handBuiltPull(kit, o),
  },
  // sits on a front at y 0; `middle` = height of its middle
  'mountain-pull': {
    name: 'Rugged silver pull like a mountain ridge',
    group: 'Hardware',
    size: `3 7/8" long, 1 3/8" high, 7/8" deep`,
    r: 0.2,
    clear: 2.9,
    product: {
      make: 'Mi & Gei',
      model: 'Mountain-Inspired Brass Cabinet Pull, Forme N°33, polished nickel',
      no: 'N33/PNICKEL/PULL',
      url: 'https://miandgei.com/products/cabinet-pull-forme-n-33-by-romain-loustau-centers-2-76-inches',
    },
    materials: { 'polished nickel': { color: '#cfcbc4', rough: 0.17, metal: 0.93 } },
    build: (kit, o) => mountainPull(kit, o),
  },
  'knob-dimmer': {
    name: 'Knob dimmers on a brass plate',
    group: 'Switches',
    size: `4 3/4" tall, 2 7/8" wide for one`,
    r: 0.2,
    clear: 46 / 12 - 60 / 304.8,
    materials: {
      'switch slot': { color: '#2a2a2b', rough: 0.7 },
      'satin brass': { color: '#d9a24a', rough: 0.36, metal: 0.48 },
    },
    build: (
      { prism, rod, box, cloth, paddle },
      {
        n = 1,
        metal = 'satin brass',
        middle = 46 / 12,
        deep = 0,
        round = 3.5 /* corners of the plate, mm */,
      },
    ) => {
      paddles(paddle, n, n, middle);
      const mm = 1 / 304.8,
        T = 2.5,
        W = [72, 120, 165, 210][n - 1] ?? 210 + (n - 4) * 46,
        p = (x, y, z) => [x * mm, -y * mm, middle + z * mm];
      plate(prism, n, middle, T, metal, W, 120, round);
      if (deep)
        box({
          x: [(8 - W / 2) * mm, (W / 2 - 8) * mm],
          y: [0, deep],
          z: [middle - 52 * mm, middle + 52 * mm],
          mat: 'switch slot',
          solid: false,
        });
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * 46;
        for (const z of [-41.5, 41.5]) {
          rod({ from: p(x, T, z), to: p(x, T + 1, z), r: 3.9 * mm, mat: metal, seg: 28 });
          box({
            x: [x - 3.3, x + 3.3].map(v => v * mm),
            y: [-(T + 1.1) * mm, -(T + 0.9) * mm],
            z: [z - 0.45, z + 0.45].map(v => middle + v * mm),
            mat: 'switch slot',
            solid: false,
          });
        }
        // the knob: rows of small beads around it, a smooth rim and a flat polished end
        const N = 192,
          rows = 11,
          P = [
            [T, 7],
            [T + 0.8, 7],
            [T + 0.9, 7.8],
          ],
          o = [];
        for (let k = 0; k <= rows * 2; k++)
          P.push([T + 1.2 + (k * 13) / rows / 2, 7.9, k % 2 ? 0.15 : 1]);
        P.push([T + 14.6, 7.5], [T + 15.5, 7.5], [T + 16, 7], [T + 16, 4], [T + 16, 0.01]);
        for (const [y, r, g = 0] of P)
          for (let k = 0; k <= N; k++) {
            const q = (k / N) * 2 * Math.PI,
              u = r - g * 0.5 * (k % 4 === 0 ? 1 : k % 4 === 2 ? 0 : 0.5);
            o.push(...p(x + u * Math.cos(q), y, u * Math.sin(q)));
          }
        cloth({ grid: [N + 1, P.length, o], around: true, smooth: false, mat: metal });
      }
    },
  },
  // after a photo of a Lutron Diva dimmer in a screwless plate 119 mm tall, measured off it: an opening with a dark line around it, a frame, and a paddle whose upper half lies flat while the lower half tilts out. `plain` = the places (from 0, left to right) of switches without the slider for dimming
  // the common cheap kind: a plate 2 3/4" x 4 1/2" with one screw, and two faces round at the sides, flat above and below, 1 1/2" apart
  'duplex-outlet': {
    name: 'Standard double outlet, white',
    group: 'Switches',
    size: `4 1/2" tall, 2 3/4" wide`,
    r: 0.2,
    clear: 1,
    materials: {
      'switch white': { color: '#f4f4f1', rough: 0.4 },
      'switch gap': { color: '#62635f', rough: 0.8 },
      'switch slot': { color: '#2a2a2b', rough: 0.7 },
    },
    build: ({ prism, rod }, { middle = 4 / 3, mat = 'switch white' }) => {
      const mm = 1 / 304.8,
        T = 5,
        cut = (P, y0, y1, m) =>
          prism({
            y: [-y1 * mm, -y0 * mm],
            outline: P.map(([a, b]) => [a * mm, middle + b * mm]),
            mat: m,
            solid: false,
          }),
        rect = (x, w, z, h) => [
          [x - w / 2, z - h / 2],
          [x + w / 2, z - h / 2],
          [x + w / 2, z + h / 2],
          [x - w / 2, z + h / 2],
        ],
        face = (z, r, f) => {
          const q = Math.asin(f / r);
          return [0, 1].flatMap(s =>
            Array.from({ length: 13 }, (_, i) => {
              const a = s * Math.PI - q + (i / 12) * 2 * q;
              return [r * Math.cos(a), z + r * Math.sin(a)];
            }),
          );
        };
      plate(prism, 1, middle, T, mat);
      for (const z of [-19.5, 19.5]) {
        cut(face(z, 17.8, 14.8), T, T + 0.15, 'switch gap');
        cut(face(z, 17.1, 14.1), T, T + 1.2, mat);
        const y = [T + 1.2, T + 1.35, 'switch slot'];
        cut(rect(-6.35, 2, z + 4, 8.5), ...y);
        cut(rect(6.35, 2, z + 4, 7), ...y);
        cut(
          [
            [-2.5, z - 11],
            [2.5, z - 11],
            ...Array.from({ length: 9 }, (_, k) => {
              const a = (k / 8) * Math.PI;
              return [2.5 * Math.cos(a), z - 8 + 2.5 * Math.sin(a)];
            }),
          ],
          ...y,
        );
      }
      rod({
        from: [0, -T * mm, middle],
        to: [0, -(T + 0.8) * mm, middle],
        r: 3 * mm,
        mat,
        seg: 24,
      });
      cut(rect(0, 5, 0, 0.8), T + 0.8, T + 0.95, 'switch slot');
    },
  },
  // from the maker's drawings: round heads of 35 mm in holes of 36.5 mm, 46 mm apart, flush with the wall (they stand .5 mm proud here, to show), no plate. `n` = heads side by side, `gap` = mm between their middles (46 on the plate for a pair; single ones have plates 94 mm wide behind the wall, so 96 or more), `up: true` = one over the other, `middle` = height of their middle, `mat` = another color
  'flush-outlet': {
    name: 'Round flush outlets without a plate',
    group: 'Switches',
    size: `1 3/8" across, a pair 3 1/4" wide`,
    r: 0.2,
    clear: 1.2,
    product: {
      make: 'Bocci',
      model: '22, 15A outlet for wood and other hard surfaces, almond',
      no: '22.5.5 (single), 22.5.4 (pair)',
      url: 'https://www.bocci.com/shop/22',
    },
    materials: {
      'outlet almond': { color: '#e3d9c6', rough: 0.4 },
      'switch gap': { color: '#62635f', rough: 0.8 },
      'switch slot': { color: '#2a2a2b', rough: 0.7 },
    },
    build: (
      { prism, rod },
      { n = 2, gap = 46, middle = 4 / 3, up = false, mat = 'outlet almond' },
    ) => {
      const mm = 1 / 304.8;
      for (let i = 0; i < n; i++) {
        const o = (i - (n - 1) / 2) * gap,
          x = up ? 0 : o,
          z = up ? -o : 0,
          disc = (r, y0, y1, m) =>
            rod({
              from: [x * mm, -y0 * mm, middle + z * mm],
              to: [x * mm, -y1 * mm, middle + z * mm],
              r: r * mm,
              mat: m,
              seg: 48,
            }),
          cut = P =>
            prism({
              y: [-0.65 * mm, -0.5 * mm],
              outline: P.map(([a, b]) => [(x + a) * mm, middle + (z + b) * mm]),
              mat: 'switch slot',
              solid: false,
            }),
          slot = (a, h) =>
            cut([
              [a - 1, 5 - h / 2],
              [a + 1, 5 - h / 2],
              [a + 1, 5 + h / 2],
              [a - 1, 5 + h / 2],
            ]);
        disc(18.25, 0, 0.15, 'switch gap');
        disc(17.5, 0, 0.5, mat);
        slot(-6.35, 8.5);
        slot(6.35, 7);
        cut([
          [-2.5, -11],
          [2.5, -11],
          ...Array.from({ length: 9 }, (_, k) => {
            const a = (k / 8) * Math.PI;
            return [2.5 * Math.cos(a), -7.5 + 2.5 * Math.sin(a)];
          }),
        ]);
      }
    },
  },
  // sizes from shops' listings (plate 5.06", cylinder 2.63" by 4.75"), the rest from the maker's photo. `down` = degrees below level, `side` = degrees to the right as one faces the wall, `middle` = height of the plate's middle
  'cylinder-spot': {
    name: 'Outdoor spotlight, black cylinder',
    group: 'Lamps',
    size: `5" round plate, 4 3/4" long cylinder`,
    r: 0.3,
    clear: 6.2,
    product: {
      make: 'WAC Lighting',
      model: 'Cylinder, single, 3000 K, black',
      no: 'WS-W230301-30-BK',
      url: 'https://waclighting.com/product/cylinder-2/',
    },
    materials: { 'satin black': { color: '#17181a', rough: 0.45 } },
    build: (
      { rod, bulb },
      {
        middle = 6.5,
        down = 50,
        side = 0,
        beam = 95,
        power = 40,
        share = 13,
        finish = 'satin black',
      },
    ) => {
      const k = 1 / 12,
        m = finish,
        a = (down * Math.PI) / 180,
        b = (side * Math.PI) / 180,
        d = [Math.sin(b) * Math.cos(a), -Math.cos(b) * Math.cos(a), -Math.sin(a)],
        J = [0, -1.75 * k, middle + 0.3 * k],
        P = t => J.map((v, i) => v + d[i] * t * k),
        bar = (from, to, r, mat = m, seg = 48) =>
          rod({ from, to, r: r * k, mat, seg, solid: false });
      bar([0, 0, middle], [0, -0.72 * k, middle], 2.53);
      bar([0, -0.72 * k, middle], [0, -0.8 * k, middle], 2.45);
      bar([0, -0.8 * k, middle + 0.3 * k], J, 0.5, m, 24);
      bar(P(-0.55), P(0.7), 0.55, m, 24); // plate, arm and the joint in the cylinder's back
      const c = P(0.6);
      bar(c, P(5.35), 1.315);
      bulb({
        at: P(5.36).slice(0, 2),
        z: P(5.36)[2],
        r: 0.06,
        lens: 1.12 * k,
        beam,
        toward: d,
        power,
        share,
        color: '#ffdcae',
      });
    },
  },
  // a small spotlight on a stake for planting beds, sizes usual ones. It shines toward its -y; `up` = degrees above level, `side` = turned that much toward +x. Its hood hides the lens from behind. `hung: true` = under a roof edge or beam instead, z = the surface it hangs from; `up` is then below 0. `wall: true` = on a wall or a bar at its +y side, z = the middle of its foot
  'garden-spot': {
    name: 'Garden spotlight on a stake, dark bronze',
    group: 'Lamps',
    size: `2 1/4" across, 4" long, 7" tall`,
    r: 0.2,
    materials: { 'garden bronze': { color: '#2a231d', rough: 0.55 } },
    build: (
      { rod, bulb },
      {
        up = 45,
        side = 0,
        beam = 50,
        power = 40,
        share = 15,
        kelvin = 2700,
        hung = false,
        wall = false,
        high = hung ? -0.2 : 0.4,
      },
    ) => {
      const k = 1 / 12,
        a = (up * Math.PI) / 180,
        b = (side * Math.PI) / 180,
        d = [Math.sin(b) * Math.cos(a), -Math.cos(b) * Math.cos(a), Math.sin(a)],
        J = wall ? [0, -0.2, 0] : [0, 0, high],
        P = t => J.map((v, i) => v + d[i] * t * k),
        bar = (from, to, r, seg = 40) =>
          rod({ from, to, r: r * k, mat: 'garden bronze', seg, solid: false });
      bar([0, 0, 0], J, 0.32, 20);
      bar([0, 0, 0], wall ? [0, -0.5 * k, 0] : [0, 0, (hung ? -0.5 : 0.5) * k], 0.9);
      bar(P(-1.7), P(1.9), 1.1);
      bulb({
        at: P(1.91).slice(0, 2),
        z: P(1.91)[2],
        r: 0.05,
        lens: 0.95 * k,
        beam,
        toward: d,
        power,
        share,
        kelvin,
      });
    },
  },
  // a low path light: a stem with a shallow hat; the lamp sits up inside the hat, so one sees the pool of light and not the lamp. Sizes usual ones
  'path-light': {
    name: 'Path light with a small hat, dark bronze',
    group: 'Lamps',
    size: `6" across, 15" tall`,
    r: 0.25,
    materials: {
      'garden bronze': { color: '#2a231d', rough: 0.55 },
      'hat white': { color: '#e9e2d4', rough: 0.8 },
    },
    build: ({ rod, lathe, bulb }, { high = 1.25, power = 30, share = 2, kelvin = 2700 }) => {
      rod({
        from: [0, 0, 0],
        to: [0, 0, high - 0.02],
        r: 0.026,
        mat: 'garden bronze',
        seg: 24,
        solid: false,
      });
      lathe({
        at: [0, 0],
        profile: [
          [0.0, high - 0.012],
          [0.05, high - 0.014],
          [0.24, high - 0.115],
          [0.25, high - 0.135],
          [0.243, high - 0.135],
        ].reverse(),
        mat: 'garden bronze',
        seg: 48,
      });
      lathe({
        at: [0, 0],
        profile: [
          [0.243, high - 0.135],
          [0.232, high - 0.122],
          [0.045, high - 0.026],
          [0.0, high - 0.024],
        ],
        mat: 'hat white',
        seg: 48,
      });
      bulb({ at: [0, 0], z: high - 0.075, r: 0.045, h: 0.05, power, share, kelvin });
    },
  },
  // a small hood on a wall that lights the ground below it. Its back stands on the wall at its +y side, z = the ground, `middle` = height of its middle, `wide` = its width (5"), as for one over a door. `wedge: true` = a white one, 4" tall and 3" deep, whose front slopes from the wall at the top out to its lower edge
  'low-wall-light': {
    name: 'Low wall light that shines down, dark bronze',
    group: 'Lamps',
    size: `5" wide, 3" tall, 2 1/2" deep`,
    r: 0.25,
    clear: 1.5,
    materials: {
      'garden bronze': { color: '#2a231d', rough: 0.55 },
      'hood white': { color: '#ebe9e3', rough: 0.55 },
    },
    build: (
      { box, prism, bulb },
      {
        middle = 1.25,
        wide = 5 / 12,
        wedge = false,
        power = 30,
        share = 2.4,
        kelvin = 2700,
        finish = 'garden bronze',
      },
    ) => {
      const w = wide / 2,
        n = Math.max(1, Math.round(wide / 0.45)),
        d = 2.5 / 12,
        a = middle - 0.125,
        b = middle + 0.125,
        t = 0.012,
        m = { mat: finish, solid: false };
      if (wedge) {
        const D = 0.25,
          h = 1 / 3,
          z = middle - h / 2,
          s = { mat: 'hood white', solid: false },
          y = 0.018;
        box({ x: [-w, w], y: [-t, 0], z: [z, z + h], ...s });
        prism({
          x: [-w, w],
          outline: [
            [-D, z],
            [y - D, z],
            [-t, z + h - (y * h) / D],
            [-t, z + h],
          ],
          ...s,
        });
        for (const x of [-w, w - t])
          prism({
            x: [x, x + t],
            outline: [
              [y - D, z],
              [-t, z],
              [-t, z + h - (y * h) / D],
            ],
            ...s,
          });
        bulb({ at: [0, -0.1], z: z + 0.09, r: 0.045, h: 0.05, power, share, kelvin });
        return;
      }
      box({ x: [-w, w], y: [-t, 0], z: [a, b], ...m });
      box({ x: [-w, w], y: [-d, -t], z: [b - t, b], ...m });
      box({ x: [-w, w], y: [-d, t - d], z: [a, b - t], ...m });
      for (const s of [-w, w - t]) box({ x: [s, s + t], y: [t - d, -t], z: [a, b - t], ...m });
      for (let i = 0; i < n; i++)
        bulb({
          at: [((i + 0.5) / n - 0.5) * wide, -d / 2],
          z: middle + 0.03,
          r: 0.045,
          h: 0.05,
          power,
          share: share / n,
          part: true,
          kelvin,
        });
    },
  },
  // 98 mm across, 29 deep (maker's numbers); the shape between is simplified: a metal body, narrower at the wall, and a domed glass front that shows the temperature
  'round-thermostat': {
    name: 'Round thermostat, silver',
    group: 'Heating and cooling',
    size: `3 7/8" across, 1 1/8" deep`,
    r: 0.2,
    clear: 4.2,
    product: {
      make: 'Google',
      model: 'Nest Learning Thermostat (4th gen), Polished Silver',
      url: 'https://store.google.com/us/product/nest_learning_thermostat_4th_gen_specs',
    },
    materials: {
      'thermostat silver': { color: '#c9cac8', rough: 0.22, metal: 1 },
      'thermostat glass': { color: '#0b0c0d', rough: 0.06 },
      'thermostat text': { color: '#f2f2ee', rough: 0.6 },
    },
    build: ({ cloth, tube }, { middle = 4.5 }) => {
      const R = 49 / 304.8,
        D = 29 / 304.8,
        E = 21 / 304.8,
        N = 48,
        still = { solid: false },
        front = r => E + (D - E) * Math.sqrt(Math.max(0, 1 - (r / R) ** 2));
      const turned = (prof, mat) => {
        const G = prof.flatMap(([r, d]) =>
          Array.from({ length: N + 1 }, (_, i) => {
            const a = (i / N) * 2 * Math.PI;
            return [r * Math.cos(a), -d, middle + r * Math.sin(a)];
          }).flat(),
        );
        cloth({ grid: [N + 1, prof.length, G], light: G, mat, around: true, smooth: false });
      };
      turned(
        [
          [R * 0.86, 0],
          [R * 0.87, 0.012],
          [R * 0.95, 0.022],
          [R * 0.99, 0.034],
          [R, 0.045],
          [R, E - 0.004],
          [R * 0.992, E + 0.001],
          [R * 0.97, front(R * 0.97)],
        ],
        'thermostat silver',
      );
      turned(
        [0.97, 0.94, 0.88, 0.78, 0.64, 0.46, 0.26, 0.06, 0.001].map(k => [R * k, front(R * k)]),
        'thermostat glass',
      );
      const line = P =>
          tube({
            points: P.map(([x, z]) => [x, 0.003 - front(Math.hypot(x, z)), middle + z]),
            r: 0.004,
            mat: 'thermostat text',
            ...still,
          }),
        h = 0.034,
        w = 0.019,
        seven = [
          [-0.05, h],
          [-0.031, h],
          [-0.012, h],
          [-0.02, h * 0.4],
          [-0.028, -h * 0.3],
          [-0.035, -h],
        ];
      line(seven.slice(0, 3));
      line(seven.slice(2)); // 70
      line(
        Array.from({ length: 33 }, (_, i) => {
          const a = (i / 32) * 2 * Math.PI;
          return [0.031 + w * Math.cos(a), h * Math.sin(a)];
        }),
      );
    },
  },
  // 103.9 mm square, 26.4 deep (maker's numbers); the rounding of its corners is read off pictures
  // foot 4 5/8" across and 7/16" high, disc 2 3/8", 5 1/2" to its top (from a copy of the maker's guide), the rest from the maker's photo. `phone: false` = without the phone on it
  'phone-charger-stand': {
    name: 'Magnetic phone charger on a stand, white',
    group: 'Electronics',
    size: `4 5/8" across, 5 1/2" tall`,
    r: 0.3,
    product: {
      make: 'Belkin',
      model: 'BoostCharge Pro 2-in-1 Wireless Charger Stand with MagSafe',
      no: 'WIZ010',
      url: 'https://www.belkin.com/support-article/?articleNum=317858',
    },
    materials: {
      'charger white': { color: '#f1f1ee', rough: 0.4 },
      'charger chrome': { color: '#d4d5d6', rough: 0.08, metal: 1 },
      'phone frame': { color: '#9a9c9f', rough: 0.3, metal: 1 },
      'phone glass': { color: '#07080a', rough: 0.05 },
    },
    build: ({ lathe, cyl, rod, cloth, pane }, { phone = true }) => {
      const k = 1 / 12,
        a = (17 * Math.PI) / 180,
        still = { solid: false },
        N = [0, -Math.cos(a), Math.sin(a)],
        V = [0, Math.sin(a), Math.cos(a)],
        C = [0, 0.42 * k, 4.36 * k],
        P = (x, v, n) => [x, C[1] + V[1] * v + N[1] * n, C[2] + V[2] * v + N[2] * n]; // N = out of the disc's face, V = up along it
      lathe({
        at: [0, 0],
        profile: [
          [2.2 * k, 0],
          [2.3 * k, 0.05 * k],
          [2.3125 * k, 0.3 * k],
          [2.24 * k, 0.4 * k],
          [2.1 * k, 0.4375 * k],
          [0, 0.4375 * k],
        ],
        mat: 'charger white',
        seg: 64,
        ...still,
      });
      lathe({
        at: [0, -0.55 * k],
        profile: [[1.02 * k, 0.438 * k], [1, 0.445].map(v => v * k), [0.96 * k, 0.438 * k]],
        mat: 'phone frame',
        seg: 48,
        ...still,
      });
      cyl({
        at: [0, 1.25 * k],
        r: 0.24 * k,
        z: [0.43 * k, 4.2 * k],
        mat: 'charger chrome',
        seg: 32,
        ...still,
      });
      rod({
        from: [0, 1.25 * k, 4.2 * k],
        to: P(0, 0, -0.2 * k),
        r: 0.24 * k,
        mat: 'charger chrome',
        seg: 32,
        ...still,
      });
      rod({
        from: P(0, 0, -0.25 * k),
        to: P(0, 0, 0.2 * k),
        r: 1.1875 * k,
        mat: 'charger white',
        seg: 56,
        ...still,
      });
      if (phone) {
        const w = 1.41 * k,
          h = 2.945 * k,
          ring = (s, n) =>
            [0, 1, 2, 3].flatMap(c => {
              const u = c === 0 || c === 3 ? 1 : -1,
                v = c < 2 ? 1 : -1,
                r = Math.max(0, 0.5 * k - s);
              return Array.from({ length: 9 }, (_, i) => {
                const q = ((c + i / 8) * Math.PI) / 2;
                return P(u * (w - s - r) + r * Math.cos(q), v * (h - s - r) + r * Math.sin(q), n);
              });
            }),
          skin = (rings, mat) => {
            const G = rings.flatMap(([s, n]) => {
              const R = ring(s, n);
              return [...R, R[0]].flat();
            });
            cloth({ grid: [37, rings.length, G], light: G, mat, around: true, smooth: false });
          },
          b = 0.2 * k,
          f = 0.51 * k;
        skin(
          [
            [0.03 * k, b],
            [0.004 * k, b + 0.03 * k],
            [0, b + 0.06 * k],
            [0, f - 0.05 * k],
            [0.004 * k, f - 0.025 * k],
            [0.03 * k, f],
          ],
          'phone frame',
        );
        pane({ points: ring(0.03 * k, f), mat: 'phone glass', ...still });
        pane({ points: ring(0.03 * k, b).reverse(), mat: 'phone frame', ...still });
      }
    },
  },
  'square-thermostat': {
    name: 'Square thermostat, black',
    group: 'Heating and cooling',
    size: `4 1/8" square, 1" deep`,
    r: 0.2,
    clear: 4.2,
    product: {
      make: 'ecobee',
      model: 'Smart Thermostat Premium',
      no: 'EB-STATE6-01',
      url: 'https://ecobee.com/en-us/contractors/thermostat-features-and-specs',
    },
    materials: {
      'thermostat zinc': { color: '#8e9092', rough: 0.32, metal: 1 },
      'thermostat glass': { color: '#0b0c0d', rough: 0.06 },
      'thermostat text': { color: '#f2f2ee', rough: 0.6 },
    },
    build: ({ prism, tube }, { middle = 4.5 }) => {
      const mm = 1 / 304.8,
        still = { solid: false },
        slab = (half, round, y0, y1, mat) =>
          prism({
            y: [-y1 * mm, -y0 * mm],
            outline: [
              [1, 1],
              [-1, 1],
              [-1, -1],
              [1, -1],
            ].flatMap(([u, v], c) =>
              Array.from({ length: 13 }, (_, i) => {
                const a = ((c + i / 12) * Math.PI) / 2;
                return [
                  (u * (half - round) + round * Math.cos(a)) * mm,
                  middle + (v * (half - round) + round * Math.sin(a)) * mm,
                ];
              }),
            ),
            mat,
            ...still,
          });
      slab(47, 21, 0, 5, 'thermostat zinc');
      slab(51.95, 25, 5, 24.4, 'thermostat zinc');
      slab(50.6, 23.7, 24.4, 26.4, 'thermostat glass');
      const line = P =>
          tube({
            points: P.map(([x, z]) => [x, 0.003 - 26.4 * mm, middle + z]),
            r: 0.004,
            mat: 'thermostat text',
            ...still,
          }),
        h = 0.038;
      line([
        [-0.055, h],
        [-0.034, h],
        [-0.013, h],
      ]);
      line([
        [-0.013, h],
        [-0.022, h * 0.4],
        [-0.031, -h * 0.3],
        [-0.038, -h],
      ]); // 70
      line(
        Array.from({ length: 33 }, (_, i) => {
          const a = (i / 32) * 2 * Math.PI;
          return [0.034 + 0.021 * Math.cos(a), h * Math.sin(a)];
        }),
      );
    },
  },
  'dimmer-switch': {
    name: 'Paddle switches with dimmers, white',
    group: 'Switches',
    size: `4 11/16" tall, 2 15/16" wide for one`,
    r: 0.2,
    clear: 46 / 12 - 59.5 / 304.8,
    materials: {
      'switch white': { color: '#f4f4f1', rough: 0.4 },
      'switch gap': { color: '#62635f', rough: 0.8 },
      'switch slot gray': { color: '#b9bab6', rough: 0.7 },
      'switch slot': { color: '#2a2a2b', rough: 0.7 },
      'outlet light': { color: '#5fae62', rough: 0.4 },
      'switch lens': { color: '#eceeec', rough: 0.3 },
    },
    build: (
      { prism: up, rod: bar, paddle, material },
      {
        id = 'switch',
        n = 1,
        middle = 46 / 12,
        plain = [],
        sensor = [],
        touch = [],
        level = [],
        outlets = 0,
        side = false,
        gfci = false,
      },
    ) => {
      const led = i => `light bar ${id} ${i}`,
        rock = i =>
          sensor.includes(i) || touch.includes(i) || level.includes(i)
            ? undefined
            : [`paddle on ${id} ${i}`, `paddle off ${id} ${i}`];
      paddles(
        paddle,
        n,
        n + outlets,
        middle,
        side,
        i => (touch.includes(i) ? led(i) : undefined),
        rock,
      );
      /* side: the plate lying on its side; gfci: outlets with their own shock protection, a test and a reset button and a small light between the two places */ const lie =
          ([x, z]) => (side ? [middle - z, middle + x] : [x, z]),
        prism = o =>
          up(
            !side
              ? o
              : o.y
                ? { ...o, outline: o.outline.map(lie) }
                : {
                    ...o,
                    x: undefined,
                    outline: o.outline.map(([y, z]) => [middle - z, y]),
                    z: o.x.map(x => middle + x),
                  },
          ),
        rod = o => {
          const f = ([x, y, z]) => {
            const [a, b] = lie([x, z]);
            return [a, y, b];
          };
          bar({ ...o, from: f(o.from), to: f(o.to) });
        };
      const mm = 1 / 304.8,
        W = 'switch white',
        G = 'switch gap',
        all = n + outlets;
      plate(prism, all, middle, 5, W, 75 + (all - 1) * 46, 119, 2.5); // outlets = double outlets to the right of the switches
      for (let i = 0; i < all; i++) {
        const x = (i - (all - 1) / 2) * 46,
          rect = (a, b, c, d) =>
            [
              [x + a, c],
              [x + b, c],
              [x + b, d],
              [x + a, d],
            ].map(([u, v]) => [u * mm, middle + v * mm]),
          slab = (a, b, c, d, y0, y1, mat) =>
            prism({ y: [-y1 * mm, -y0 * mm], outline: rect(a, b, c, d), mat, solid: false });
        plate(prism, 1, middle, 5.15, G, 34.4, 68.4, 2.4, x);
        plate(prism, 1, middle, 6.2, W, 32.8, 66.8, 1.7, x);
        if (i >= n) {
          for (const z of gfci ? [-21, 21] : [-16.5, 16.5]) {
            slab(-7.4, -5.4, z - 1, z + 8, 6.2, 6.35, 'switch slot');
            slab(5.4, 7.4, z, z + 7.2, 6.2, 6.35, 'switch slot');
            rod({
              from: [x * mm, -6.2 * mm, middle + (z - 7) * mm],
              to: [x * mm, -6.35 * mm, middle + (z - 7) * mm],
              r: 2.5 * mm,
              mat: 'switch slot',
              seg: 20,
            });
          }
          if (gfci) {
            for (const [a, b] of [
              [-12.5, -0.8],
              [0.8, 12.5],
            ]) {
              slab(a - 0.5, b + 0.5, -4.1, 4.1, 6.2, 6.3, G);
              slab(a, b, -3.6, 3.6, 6.2, 7, W);
            }
            rod({
              from: [(x + 14.3) * mm, -6.2 * mm, middle],
              to: [(x + 14.3) * mm, -6.4 * mm, middle],
              r: 0.8 * mm,
              mat: 'outlet light',
              seg: 12,
            });
          } else slab(-13.4, 13.4, -0.3, 0.3, 6.2, 6.3, G);
          continue;
        }
        // `sensor` = the places of dimmers with a motion sensor, after a photo: a tall tap button, a row of tiny lights on its left, a thin rocker on its right, the rounded lens below
        if (sensor.includes(i)) {
          slab(-12, 12.1, -13.3, 32.1, 6.2, 6.3, G);
          slab(-11.7, 11.8, -13, 31.8, 6.2, 7.4, W);
          slab(13.1, 15.6, -4.9, 23.6, 6.2, 6.3, G);
          slab(13.4, 15.3, -4.6, 9.2, 6.2, 7.6, W);
          slab(13.4, 15.3, 9.5, 23.3, 6.2, 7.6, W);
          slab(-12, 12.1, -31.3, -15.8, 6.2, 6.3, G);
          prism({
            outline: [
              [11.8, -6.2],
              [-11.7, -6.2],
              ...Array.from({ length: 13 }, (_, k) => {
                const u = k / 6 - 1;
                return [u * 11.75, -7.4 - 2.8 * (1 - u * u)];
              }),
            ].map(([a, y]) => [(x + a) * mm, y * mm]),
            z: [middle - 31 * mm, middle - 16.1 * mm],
            mat: 'switch lens',
            solid: false,
          });
          for (const z of [22.4, 18.1, 13.8, 9.4, 5.1, 0.8, -3.5, -23.3])
            rod({
              from: [(x - 14.3) * mm, -6.2 * mm, middle + z * mm],
              to: [(x - 14.3) * mm, -6.35 * mm, middle + z * mm],
              r: 0.45 * mm,
              mat: 'switch slot',
              seg: 10,
            });
          continue;
        }
        // `touch` = the places of touch dimmers, after a photo of a Lutron Sunnata: a wider paddle that rests level, both ends equally far out and the middle a little deeper (from Lutron's side view), with a thin line of light down its right side, which shines while its circuit is on and only glows while it is off
        if (touch.includes(i)) {
          const dip = (z, o = 0) => [-6.4 - o - 1.4 * Math.abs(z / 31) ** 1.4, z],
            steps = (e, o) => Array.from({ length: 13 }, (_, k) => dip(e - (k * e) / 6, o)),
            face = steps(31),
            part = (a, b, outline, mat) =>
              prism({
                x: [x + a, x + b].map(v => v * mm),
                outline: outline.map(([y, z]) => [y * mm, middle + z * mm]),
                mat,
                solid: false,
              });
          material(led(i), { color: '#e4e5e3', rough: 0.35 });
          slab(-14.9, 14.9, -31.7, 31.7, 6.2, 6.3, G);
          part(-14.4, 14.4, [[-6.2, 31], ...face, [-6.2, -31]], W);
          part(11.3, 12.3, [...steps(28.5, 0.15), ...steps(28.5, -0.1).reverse()], led(i));
          continue;
        }
        slab(-13.4, 13.4, -32.7, 32.7, 6.2, 6.3, G);
        // `level` = the places whose paddle springs back after a press, as on smart switches: always level, both ends equally far out
        if (level.includes(i))
          prism({
            x: [x - 12.7, x + 12.7].map(v => v * mm),
            outline: [
              [-6.2, 32],
              [-9.2, 32],
              [-7, 0],
              [-9.2, -32],
              [-6.2, -32],
            ].map(([y, z]) => [y * mm, middle + z * mm]),
            mat: W,
            solid: false,
          });
        else
          rock(i).forEach((mat, off) => {
            material(mat, { from: W });
            prism({
              x: [x - 12.7, x + 12.7].map(v => v * mm),
              outline: [
                [-6.2, 32],
                [-7, 32],
                [-7, 1],
                [-11.4, -32],
                [-6.2, -32],
              ].map(([y, z]) => [y * mm, middle + (off ? -z : z) * mm]),
              mat,
              solid: false,
            });
          }); // the kinked paddle, twice: its top pressed in while its circuit is on, its bottom while it is off; the viewer shows one of them
        if (!plain.includes(i)) {
          slab(14.1, 15.4, -13.2, 13.2, 6.2, 6.3, 'switch slot gray');
          slab(13.6, 16, -3.3, 3.3, 6.2, 8.6, W);
        }
      }
    },
  },
  // from the maker's data sheet and drawing: head 300 mm, 1060 above the middle of the mixer, 334 out from the pipe; bracket 800 above it; inlets 150 apart; hose 1500 long. The parts without a written size (pipe 22, body 46, hand shower) are measured off the drawing and photo. Its back is the finished wall, at y 0, and z 0 the floor: `mixer` = height of the mixer's middle
  // on a wall like the shower: y = 0 is the wall's face; the middle of the spout stands at x = 0, the handle beside it. Sizes from the maker's side view, the bend and the 4 1/2" between the two plates from its photos
  'wall-mixer-round': {
    name: 'Wall-mounted basin tap, round handle',
    group: 'Bathroom',
    size: `spout reaches 7 7/8", plates 2 3/8"`,
    r: 0.5,
    clear: 3.323,
    product: {
      make: 'Cerasa',
      model: 'Simply wall-mounted basin mixer',
      url: 'https://shop.mohd.it/en/simply-wall-mounted-basin-mixer-tap.html',
    },
    materials: {
      'polished chrome': { color: '#f1f3f4', rough: 0.1, metal: 0.62 },
      'satin black': { color: '#17181a', rough: 0.45 },
      'matt brass': { color: '#b8975a', rough: 0.42, metal: 0.75 },
    },
    build: ({ rod, tube }, { metal: m = 'polished chrome', middle = 3.5, side = 1 }) => {
      const P = (x, y, z) => [x / 304.8, -y / 304.8, middle + z / 304.8],
        bar = (a, b, r, mat = m, seg = 40) =>
          rod({ from: P(...a), to: P(...b), r: r / 304.8, mat, seg }),
        X = 115 * side,
        T = Math.PI / 3,
        R = 45,
        t = 12,
        s = 200 - R * Math.sin(T) - t * Math.cos(T);
      const L = [[0, 0]];
      for (let i = 0; i <= 14; i++) {
        const q = (i / 14) * T;
        L.push([s + R * Math.sin(q), -R * (1 - Math.cos(q))]);
      }
      const [ey, ez] = L.at(-1),
        end = d => [0, ey + (t + d) * Math.cos(T), ez - (t + d) * Math.sin(T)];
      L.push(end(0).slice(1));
      tube({ points: L.map(([y, z]) => P(0, y, z)), r: 9.5 / 304.8, mat: m, seg: 32 });
      bar(end(0), end(0.4), 7, 'black');
      for (const x of [0, X]) bar([x, 0, 0], [x, 6.5, 0], 30);
      bar([X, 6.5, 0], [X, 20, 0], 21.5);
      bar([X, 20, 0], [X, 22, 0], 19);
      bar([X, 22, 0], [X, 50, 0], 23);
      bar([X, 36, 0], [X, 36, -54], 4.5);
    },
  },
  'round-basin-white': {
    name: 'Round countertop basin, matte white',
    group: 'Bathroom',
    size: `15 3/4" across, 5 1/2" high`,
    r: 0.66,
    product: {
      make: 'Cerasa',
      model: 'Stay countertop washbasin',
      url: 'https://shop.mohd.it/en/stay-countertop-washbasin.html',
    },
    materials: { 'white resin': { color: '#f0efeb', rough: 0.6 } },
    build: ({ lathe, cloth }) => {
      const n = 14,
        q = i => ((i / n) * Math.PI) / 2,
        out = Array.from({ length: n + 1 }, (_, i) => [
          101 + 99 * Math.sin(q(i)),
          138 * (1 - Math.cos(q(i))),
        ]),
        inn = Array.from({ length: n }, (_, i) => [
          195 * Math.sin(q(n - i)) ** 0.8,
          14 + 124 * (1 - Math.cos(q(n - i))),
        ]),
        ft = p => p.map(([r, z]) => [r / 304.8, z / 304.8]);
      const L = ft([
          [1, 0],
          [50, 0],
          ...out,
          [199, 139.4],
          [197.5, 140],
          [196, 139.4],
          ...inn,
          [1, 14],
        ]),
        m = 73;
      cloth({
        grid: [
          m,
          L.length,
          L.flatMap(([r, z]) =>
            Array.from({ length: m }, (_, k) => {
              const t = (k / (m - 1)) * 2 * Math.PI;
              return [r * Math.cos(t), r * Math.sin(t), z];
            }).flat(),
          ),
        ],
        around: true,
        smooth: false,
        mat: 'white resin',
      }); // one surface all around, so its light has no seams
      lathe({
        at: [0, 0],
        profile: ft([
          [0, 15],
          [30, 17],
          [32, 19],
          [31, 21],
          [0, 23],
        ]),
        mat: 'white resin',
        seg: 36,
        solid: false,
      });
    },
  }, // the cap over the drain
  'shower-column-round': {
    name: 'Shower column with rain head and hand shower, chrome',
    group: 'Bathroom',
    size: `12" head, 3' 6" above the mixer, arm reaches 16"`,
    r: 1,
    clear: 1.8,
    product: {
      make: 'Cristina Rubinetterie',
      model: 'Botte shower column, chrome (finish 51)',
      no: 'CRIBT409',
      url: 'https://www.cristinarubinetterie.com/en/bathroom-taps/contemporary-collection/botte/cribt409.html',
    },
    materials: {
      'polished chrome': { color: '#f1f3f4', rough: 0.1, metal: 0.62 },
      'nozzle gray': { color: '#5d6163', rough: 0.7 },
      'chrome hose': { color: '#e2e5e6', rough: 0.25, metal: 0.6 },
    },
    build: ({ rod, tube, lathe, cloth }, { mixer = 3.25 }) => {
      const P = (x, y, z) => [x / 304.8, -y / 304.8, mixer + z / 304.8],
        m = 'polished chrome',
        bar = (a, b, r, mat = m, seg = 32) =>
          rod({ from: P(...a), to: P(...b), r: r / 304.8, mat, seg }),
        Y = 80,
        TOP = 1156,
        reach = 334,
        low = TOP - reach * 0.0875;
      // the pipe: up from the mixer, bent forward, rising a little, and bent down to the head
      const arc = (A, B, C, r) => {
        const u = (a, b) => {
            const d = a.map((v, i) => v - b[i]),
              l = Math.hypot(...d);
            return d.map(v => v / l);
          },
          a = u(A, B),
          c = u(C, B),
          half = Math.acos(a[0] * c[0] + a[1] * c[1]) / 2,
          t = r / Math.tan(half),
          k = [a[0] + c[0], a[1] + c[1]],
          l = Math.hypot(...k),
          O = B.map((v, i) => v + ((k[i] / l) * r) / Math.sin(half)),
          f = a.map((v, i) => B[i] + v * t - O[i]),
          g = c.map((v, i) => B[i] + v * t - O[i]),
          w = Math.PI - 2 * half;
        return Array.from({ length: 13 }, (_, i) => {
          const q = i / 12;
          return O.map(
            (v, j) => v + (f[j] * Math.sin(w * (1 - q)) + g[j] * Math.sin(w * q)) / Math.sin(w),
          );
        });
      };
      const A = [Y, 0],
        B = [Y, low],
        C = [Y + reach, TOP],
        E = [Y + reach, 1100];
      tube({
        points: [A, ...arc(A, B, C, 42), ...arc(B, C, E, 36), E].map(([y, z]) => P(0, y, z)),
        r: 11 / 304.8,
        mat: m,
        seg: 28,
      });
      bar([0, Y + reach, 1112], [0, Y + reach, 1086], 13.5);
      bar([0, Y + reach, 1087], [0, Y + reach, 1080], 9);
      bar([0, Y + reach, 1081], [0, Y + reach, 1070], 16);
      lathe({
        at: [0, -(Y + reach) / 304.8],
        profile: [
          [0, 1060],
          [148, 1060],
          [150, 1061],
          [150, 1062.5],
          [148.5, 1063.5],
          [60, 1067],
          [18, 1071],
          [0, 1071],
        ].map(([r, z]) => [r / 304.8, mixer + z / 304.8]),
        mat: m,
        seg: 72,
        solid: false,
      });
      for (let i = 0; i < 16; i++)
        for (let j = 0; j < 6; j++) {
          if (j < 2 && i % 2) continue;
          const a = ((i + (j % 2) * 0.5) / 16) * 2 * Math.PI,
            r = 34 + j * 19;
          bar(
            [r * Math.cos(a), Y + reach + r * Math.sin(a), 1060.2],
            [r * Math.cos(a), Y + reach + r * Math.sin(a), 1058],
            2.3,
            'nozzle gray',
            8,
          );
        }
      // the bracket to the wall
      bar([0, 0, 800], [0, 9, 800], 26.5);
      bar([0, 9, 800], [0, Y - 8, 800], 7.5);
      bar([0, 34, 800], [0, 52, 800], 9.5);
      bar([0, Y, 789], [0, Y, 811], 15);
      // the mixer: a lying cylinder on two inlets; its right end turns, with the lever
      for (const x of [-75, 75]) {
        bar([x, 0, 0], [x, 13, 0], 32.5);
        bar([x, 13, 0], [x, 36, 0], 17, m, 6);
        bar([x, 36, 0], [x, Y, 0], 13);
      }
      bar([-117, Y, 0], [110, Y, 0], 23);
      bar([-119.5, Y, 0], [-117, Y, 0], 21);
      bar([110, Y, 0], [112, Y, 0], 21, 'nozzle gray');
      bar([112, Y, 0], [146, Y, 0], 23);
      bar([146, Y, 0], [149, Y, 0], 20.5);
      bar([0, Y, 20], [0, Y, 34], 14.5);
      {
        const n = 24,
          rows = 16,
          o = [];
        for (let j = 0; j <= rows; j++) {
          const t = j / rows,
            close = t < 0.7 ? 1 : Math.sqrt(Math.max(0, 1 - ((t - 0.7) / 0.3) ** 2)),
            a = (20 - 3 * t) * close,
            b = (13 - 8 * t) * close;
          for (let i = 0; i <= n; i++) {
            const q = (i / n) * 2 * Math.PI;
            o.push(...P(131 + 24 * t ** 1.6 + b * Math.cos(q), Y - a * Math.sin(q), 6 + 78 * t));
          }
        }
        cloth({ grid: [n + 1, rows + 1, o], around: true, smooth: false, mat: m });
      }
      // the hand shower in its sliding holder, and the hose
      bar([-26, Y, 520], [64, Y, 520], 15.5);
      bar([-26, Y, 520], [-28.5, Y, 520], 13);
      bar([-18, Y, 508], [-18, Y, 490], 4, m, 16);
      const H = 48;
      bar([H, Y, 500], [H, Y, 530], 10);
      bar([H, Y, 530], [H, Y, 752], 12.5);
      bar([H, Y, 752], [H, Y, 754], 11);
      for (let k = 0; k < 9; k++)
        for (const d of [-4, 0, 4])
          bar([H + d, Y + 11, 672 + k * 8], [H + d, Y + 13.4, 672 + k * 8], 1.2, 'nozzle gray', 6);
      bar([-75, Y, -20], [-75, Y, -58], 13);
      bar([-75, Y, -58], [-75, Y, -82], 9.5);
      const K = [
          [H, Y, 510],
          [H, Y + 4, 440],
          [48, 112, 270],
          [45, 192, 60],
          [32, 266, -130],
          [6, 292, -290],
          [-26, 250, -405],
          [-54, 165, -432],
          [-72, 98, -345],
          [-76, Y, -200],
          [-75, Y, -76],
        ],
        cr = (a, b, c, d, t) =>
          b.map(
            (v, i) =>
              0.5 *
              (2 * v +
                (c[i] - a[i]) * t +
                (2 * a[i] - 5 * v + 4 * c[i] - d[i]) * t * t +
                (3 * v - a[i] - 3 * c[i] + d[i]) * t ** 3),
          ),
        L = [];
      for (let i = 0; i < K.length - 1; i++)
        for (let t = 0; t < 8; t++)
          L.push(
            cr(K[Math.max(0, i - 1)], K[i], K[i + 1], K[Math.min(K.length - 1, i + 2)], t / 8),
          );
      L.push(K.at(-1));
      tube({ points: L.map(q => P(...q)), r: 7 / 304.8, mat: 'chrome hose', seg: 16 });
    },
  },
};
