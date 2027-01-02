// Trees grown from a few numbers: branches reach for points spread through the crown, then leaf sprays fill it. Same numbers, same tree. Feet, z up, trunk at 0,0,0.
// form: 'round' (default) | 'vase' (many slim stems fanning out from one foot, leaves in flat layers; `depth` flattens the fan) | 'tall' (one trunk to the top, airy, as a birch) | 'upright' (many stems reaching up, ragged top) | 'open' (loose, lopsided, with gaps) | 'mound' (a shrub, leaves to the ground) | 'skirt' (a shrub widest at the ground, narrowing to a rounded top) | 'umbrella' (a few trunks fanning out from the ground under one wide, low crown of separate clumps, as an old manzanita; `splay` = how far the trunks lean out, sideways per foot up, `clumps` = how many, or a list of [x, y, z, radius, half height] from its foot; `gnarl` = 0 smooth to 1 twisted and knobby). `taper` on any form thins the wood faster with distance from the ground: .5 = half as thick after 2 feet | 'weeping' (high crown, hanging strands). 'pads': separate cushions of leaves on bare limbs, as on a pruned pine; pads: [[x, y, z, radius, thickness], ...].
// how full crowns are, against leaves covering everything
const THIN = 0.7;
export const KINDS = {
  avocado: {
    leaf: 'avocado leaf',
    bark: 'grey bark',
    card: 1.35,
    dense: 1.35,
    clear: 0.3,
    girth: 0.035,
    droop: 0.25,
    wild: 0.12,
    tip: 0.025,
  },
  broadleaf: {
    leaf: 'green leaf',
    bark: 'grey bark',
    card: 1,
    dense: 1.3,
    clear: 0.25,
    girth: 0.03,
    droop: 0.1,
    wild: 0.15,
    tip: 0.02,
  },
  golden: {
    leaf: 'golden leaf',
    bark: 'grey bark',
    card: 0.95,
    dense: 1.25,
    clear: 0.3,
    girth: 0.03,
    droop: 0.15,
    wild: 0.2,
    tip: 0.02,
  },
  pittosporum: {
    leaf: 'fresh leaf',
    bark: 'grey bark',
    form: 'upright',
    card: 0.72,
    dense: 0.95,
    clear: 0.1,
    girth: 0.018,
    droop: -1.1,
    wild: 0.12,
    tip: 0.016,
    trunks: 5,
  },
  myrtle: {
    leaf: 'dark leaf',
    bark: 'grey bark',
    form: 'open',
    card: 0.7,
    dense: 0.8,
    clear: 0.2,
    girth: 0.022,
    droop: -0.1,
    wild: 0.3,
    tip: 0.014,
    trunks: 3,
  },
  shrub: {
    leaf: 'green leaf',
    bark: 'grey bark',
    form: 'mound',
    card: 0.75,
    dense: 1.3,
    clear: 0.04,
    girth: 0.02,
    droop: -0.2,
    wild: 0.25,
    tip: 0.014,
    trunks: 5,
  },
  coffeeberry: {
    leaf: 'coffeeberry leaf',
    bark: 'maple bark',
    form: 'skirt',
    card: 0.42,
    dense: 1.5,
    clear: 0.02,
    girth: 0.014,
    droop: -0.1,
    wild: 0.3,
    tip: 0.01,
    trunks: 6,
    step: 0.25,
  },
  ceanothus: {
    leaf: 'ceanothus leaf',
    bark: 'grey bark',
    bloom: 'ceanothus blossom',
    form: 'skirt',
    card: 0.36,
    dense: 1.5,
    clear: 0.02,
    girth: 0.014,
    droop: -0.25,
    wild: 0.35,
    tip: 0.01,
    trunks: 6,
    step: 0.25,
  },
  birch: {
    leaf: 'birch leaf',
    bark: 'birch bark',
    form: 'tall',
    card: 0.62,
    dense: 0.95,
    clear: 0.3,
    girth: 0.018,
    droop: 0.55,
    wild: 0.18,
    tip: 0.012,
    strands: 80,
    hang: 0.32,
    leader: 0.85,
    gold: 0.16,
  },
  maple: {
    leaf: 'maple leaf',
    bark: 'maple bark',
    card: 0.62,
    dense: 1,
    clear: 0.3,
    girth: 0.035,
    droop: 0.75,
    wild: 0.45,
    tip: 0.012,
    step: 0.3,
  },
  vinemaple: {
    leaf: 'vine maple leaf',
    bark: 'vine maple bark',
    form: 'vase',
    card: 0.6,
    dense: 0.8,
    clear: 0.24,
    girth: 0.013,
    droop: 0.1,
    wild: 0.3,
    tip: 0.007,
    trunks: 8,
    step: 0.22,
  }, // a wide vase of slim, straight stems from one foot, with leaves in flat layers
  manzanita: {
    leaf: 'manzanita leaf',
    bark: 'manzanita bark',
    card: 0.5,
    dense: 0.8,
    clear: 0.3,
    girth: 0.028,
    droop: -0.2,
    wild: 0.4,
    tip: 0.014,
    step: 0.3,
    trunks: 4,
  },
  podocarpus: {
    leaf: 'podocarpus leaf',
    bark: 'grey bark',
    form: 'upright',
    card: 0.8,
    dense: 1.1,
    clear: 0.08,
    girth: 0.016,
    droop: 0.1,
    wild: 0.15,
    tip: 0.014,
    trunks: 4,
  },
  hedge: { leaf: 'hedge leaf', bark: 'grey bark', form: 'hedge', card: 0.44, dense: 2 },
  // low plants made of whole leaves springing from one or more heads. stem: how high the heads sit [lowest, highest], as a share of the height; rise: how steeply leaves start [from, to]; arch: how far they bend over (radians)
  grass: {
    leaf: 'grass blade',
    form: 'leaves',
    heads: 1,
    stem: [0, 0],
    n: 34,
    wide: 0.5,
    rise: [0.55, 1.5],
    arch: 0.9,
  },
  feather: {
    leaf: 'feather blade',
    form: 'leaves',
    heads: 14,
    stem: [0.1, 0.45],
    n: 11,
    wide: 0.6,
    rise: [0.1, 1.3],
    arch: 1.7,
  },
  fern: {
    leaf: 'fern leaf',
    form: 'leaves',
    heads: 1,
    stem: [0, 0],
    n: 16,
    wide: 0.34,
    rise: [0.4, 1.35],
    arch: 1.2,
  },
  treefern: {
    leaf: 'fern leaf',
    bark: 'fern trunk',
    form: 'leaves',
    heads: 1,
    stem: [0.74, 0.74],
    n: 13,
    wide: 0.42,
    rise: [0.15, 0.95],
    arch: 1.1,
    girth: 0.012,
  },
  fatsia: { leaf: 'fatsia leaf', bark: 'fatsia stem', form: 'hands', n: 380, size: 1.15 }, // a sprawling mound of big glossy hands, lying over each other like shingles. `against: true`: its flat back stands against a wall on its +y side, where its foot is, and `depth` is how far it comes forward
  bamboo: {
    leaf: 'bamboo leaf',
    bark: 'bamboo cane',
    form: 'upright',
    card: 0.55,
    dense: 1.15,
    clear: 0.06,
    girth: 0.005,
    droop: 0.5,
    wild: 0.12,
    tip: 0.008,
    trunks: 16,
  }, // a clump that stays put
  huckleberry: {
    leaf: 'huckleberry leaf',
    bark: 'maple bark',
    form: 'mound',
    card: 0.36,
    dense: 1.6,
    clear: 0.03,
    girth: 0.012,
    droop: 0.05,
    wild: 0.35,
    tip: 0.008,
    trunks: 7,
    step: 0.25,
  },
  foxtail: {
    leaf: 'foxtail plume',
    form: 'leaves',
    heads: 1,
    stem: [0, 0],
    n: 20,
    wide: 0.24,
    rise: [0.35, 1.5],
    arch: 0.8,
  },
  honeybush: {
    leaf: 'honeybush leaf',
    bark: 'green stem',
    form: 'leaves',
    heads: 7,
    stem: [0.3, 0.8],
    n: 8,
    wide: 0.62,
    rise: [-0.1, 1.15],
    arch: 0.7,
    girth: 0.008,
    long: 0.4,
  },
  rosette: {
    leaf: 'rosette leaf',
    bark: 'green stem',
    form: 'leaves',
    heads: 5,
    stem: [0.35, 0.92],
    n: 34,
    wide: 0.4,
    rise: [0.1, 1.4],
    arch: -0.35,
    girth: 0.02,
    long: 0.24,
  },
  // natives of the San Francisco Bay Area. `height` is that of the leaves; flowers stand above it: how many, how high [from, to] as a share of the height, and their kind (see `blossom`)
  swordfern: {
    leaf: 'sword fern leaf',
    form: 'leaves',
    heads: 1,
    stem: [0, 0],
    n: 32,
    wide: 0.17,
    rise: [0.35, 1.45],
    arch: 1.15,
  },
  iris: {
    leaf: 'iris leaf',
    bloom: 'iris petal',
    form: 'leaves',
    heads: 5,
    stem: [0, 0],
    n: 5,
    wide: 0.3,
    rise: [0.8, 1.45],
    arch: 0.6,
    tuft: 1.05,
    flowers: { n: 5, z: [0.75, 1.1], type: 'iris', size: 0.13 },
  },
  fescue: {
    leaf: 'fescue blade',
    form: 'leaves',
    heads: 1,
    stem: [0, 0],
    n: 36,
    wide: 0.42,
    rise: [0.45, 1.5],
    arch: 1,
  },
  alumroot: {
    leaf: 'alumroot leaf',
    bloom: 'alumroot petal',
    form: 'leaves',
    heads: 1,
    stem: [0, 0],
    n: 30,
    wide: 0.62,
    rise: [0.15, 1.35],
    arch: 0.9,
    flowers: { n: 6, z: [1.7, 2.4], type: 'spray', size: 0.035 },
  },
  columbine: {
    leaf: 'columbine leaf',
    bloom: 'columbine petal',
    form: 'leaves',
    heads: 6,
    stem: [0.1, 0.6],
    n: 5,
    wide: 0.6,
    rise: [0.1, 1.2],
    arch: 0.7,
    girth: 0.006,
    flowers: { n: 7, z: [1.1, 1.6], type: 'bell', size: 0.085 },
  },
  seasidedaisy: {
    leaf: 'daisy leaf',
    bloom: 'daisy petal',
    form: 'leaves',
    heads: 9,
    stem: [0.15, 0.7],
    n: 13,
    wide: 0.3,
    rise: [0.15, 1.3],
    arch: 0.3,
    tuft: 0.42,
    girth: 0.02,
    flowers: { n: 8, z: [1, 1.35], type: 'daisy', size: 0.13 },
  },
  carpet: { leaf: 'silver carpet leaf', form: 'carpet', card: 0.3, dense: 1 }, // a round mat of ground cover, as California aster 'Silver Carpet'
  // for pots
  silverleaf: {
    leaf: 'silver lobed leaf',
    bark: 'green stem',
    form: 'leaves',
    heads: 6,
    stem: [0.25, 0.72],
    n: 6,
    wide: 0.62,
    rise: [0, 1.25],
    arch: 0.5,
    girth: 0.011,
    long: 0.38,
  },
  agave: {
    leaf: 'agave leaf',
    form: 'leaves',
    heads: 1,
    stem: [0, 0],
    n: 22,
    wide: 0.19,
    rise: [0.35, 1.5],
    arch: -0.12,
  }, // stiff pointed blades; aloes too, with 'aloe leaf'
  lavender: {
    leaf: 'lavender leaf',
    bark: 'green stem',
    form: 'leaves',
    heads: 12,
    stem: [0.05, 0.3],
    n: 7,
    wide: 0.3,
    rise: [0.5, 1.5],
    arch: 0.1,
    tuft: 0.75,
    girth: 0.012,
  },
  cactus: { leaf: 'cactus spines', bark: 'cactus skin', form: 'cactus', ribs: 9 }, // ribbed columns: `spread` = how thick; arms: [[x, y, height, radius], ...] stand beside the main one
  pine: {
    leaf: 'pine needles',
    bark: 'pine bark',
    card: 0.42,
    dense: 1.25,
    clear: 0.3,
    girth: 0.04,
    droop: -0.55,
    wild: 0.4,
    tip: 0.014,
    step: 0.3,
  },
};
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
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
const hits = (K, p) => {
  if (!K.avoid) return null;
  const s = Math.sin(K.aim || 0),
    k = Math.cos(K.aim || 0),
    x = p[0] * k - p[1] * s,
    y = p[0] * s + p[1] * k;
  return K.avoid.find(
    ([a, b, c]) => x > a[0] && x < a[1] && y > b[0] && y < b[1] && p[2] > c[0] && p[2] < c[1],
  );
};
globalThis.grown?.clear();
const cache = (globalThis.grown = new Map()); // every edit loads the kit anew and the browser never lets go of the old copies: without this each kept all its trees, some 40 MB, until the page ran out of memory
export function grow(o) {
  const key = JSON.stringify(o);
  let t = cache.get(key);
  if (t) cache.delete(key);
  else t = make(o);
  cache.set(key, t);
  if (cache.size > 240) cache.delete(cache.keys().next().value);
  return t; // the one not asked for the longest goes first. Emptied at 80, as it was, a house with more plants than that grew them all again at every move of a chair
}
function make(o) {
  const f = o.form || KINDS[o.kind].form;
  if (f === 'hedge') return hedge(o);
  if (f === 'leaves') return leafy(o);
  if (f === 'hands') return hands(o);
  if (f === 'carpet') return carpet(o);
  if (f === 'cactus') return cactus(o);
  const K = { ...KINDS[o.kind], ...o },
    { height: H, spread: S } = K,
    D = K.depth ?? S;
  let s = (Math.imul(o.seed ?? 1, 2654435761) ^ 0x9e3779b9) >>> 0;
  const R = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    ball = () => {
      for (;;) {
        const v = [R() * 2 - 1, R() * 2 - 1, R() * 2 - 1];
        if (len(v) < 1) return v;
      }
    },
    out = p => !!hits(K, p);
  // the crown as soft balls: [centre, half sizes]
  const low = H * K.clear,
    mid = [K.lean?.[0] || 0, K.lean?.[1] || 0, (H + low) / 2],
    half = [S / 2, D / 2, (H - low) / 2],
    lobes = [],
    clumps = [],
    fan = [];
  if (K.pads)
    for (const [x, y, z, r, t] of K.pads)
      lobes.push([
        [x, y, z],
        [r, r * 0.9, t ?? r * 0.4],
      ]);
  else if (K.form === 'vase') {
    const n = K.trunks,
      turn = R() * 6.283,
      wide = (half[0] + half[1]) / 2;
    for (let t = 0; t < n; t++) {
      // `fan`: [index of the path it leaves, share along it, points]; every side branch carries a flat layer of leaves
      const a = turn + t * 2.39996 + R() * 0.4,
        q = Math.sqrt((t + 0.25) / n),
        top = H * (1 - 0.3 * q * q) * (t ? 0.88 + R() * 0.1 : 0.97),
        w = R() * 6,
        stem = [],
        m = 14,
        own = fan.length;
      for (let i = 1; i <= m; i++) {
        const s = i / m,
          l = q * 0.72 * s ** 0.92,
          g = K.wild * 0.12 * Math.sin(s * 3.14);
        stem.push([
          Math.cos(a) * (half[0] * l + 0.07 * (1 - s)) + Math.cos(w + s * 5) * g + mid[0] * s,
          Math.sin(a) * (half[1] * l + 0.07 * (1 - s)) + Math.sin(w + s * 5) * g + mid[1] * s,
          top * s,
        ]);
      }
      fan.push([-1, 0, stem]);
      {
        const e = stem.at(-1),
          k = wide * 0.15 + 0.12;
        lobes.push([
          [e[0], e[1], e[2] - 0.1],
          [k, k, k * 0.6],
        ]);
      }
      let b = a + R() * 3;
      for (let s = Math.max(0.12, K.clear) + R() * 0.08; s < 0.95; s += 0.085 + R() * 0.03) {
        b += 2.2 + R() * 0.9;
        const i = Math.min(m - 1, Math.round(s * m)),
          p = stem[i - 1] || stem[0],
          L = (0.62 * (1 - s) ** 0.7 + 0.2) * (0.75 + R() * 0.4),
          dx = Math.cos(b) + Math.cos(a) * 0.6,
          dy = Math.sin(b) + Math.sin(a) * 0.6,
          h = Math.hypot(dx, dy) || 1,
          X = (dx / h) * half[0] * L,
          Y = (dy / h) * half[1] * L,
          rise = L * wide * 0.5,
          side = [];
        for (let k = 1; k <= 6; k++) {
          const u = k / 6,
            x = p[0] + X * u,
            y = p[1] + Y * u,
            f = Math.min(1, 1 / (Math.hypot((x - mid[0]) / half[0], (y - mid[1]) / half[1]) || 1));
          side.push([
            mid[0] + (x - mid[0]) * f,
            mid[1] + (y - mid[1]) * f,
            p[2] + rise * (u - 0.42 * u * u),
          ]);
        }
        fan.push([own, i - 1, side]);
        const k = L * 0.5;
        for (const [c, z] of [
          [side[4], 1],
          [side[2], 0.7],
        ])
          lobes.push([
            [c[0], c[1], Math.min(H - 0.15, c[2] + 0.05)],
            [(half[0] * k + 0.1) * z, (half[1] * k + 0.1) * z, 0.08 + wide * k * 0.13],
          ]);
      }
    }
  } else if (K.form === 'upright') {
    const n = 22;
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996 + R(),
        q = Math.sqrt((i + 0.3) / n),
        k = 0.2 + R() * 0.13,
        h = (H - low) * (i ? 0.5 + R() * 0.47 : 0.99) * (1 - q * q * 0.2);
      lobes.push([
        [
          mid[0] + Math.cos(a) * q * half[0] * (1 - k),
          mid[1] + Math.sin(a) * q * half[1] * (1 - k),
          low + h / 2,
        ],
        [half[0] * k, half[1] * k, h / 2],
      ]);
    }
  } else if (K.form === 'tall') {
    const n = 24;
    for (let i = 0; i < n; i++) {
      const z = 0.97 - ((i + 0.3) / n) * 1.85,
        a = i * 2.39996 + R() * 0.7,
        q =
          (0.35 + 0.65 * Math.sqrt(1 - z * z)) *
          (z > -0.2 ? 1 - (0.62 * (z + 0.2)) / 1.2 : 1) *
          (0.7 + R() * 0.4),
        k = 0.2 + R() * 0.12;
      lobes.push([
        [
          mid[0] + Math.cos(a) * q * half[0] * (1 - k),
          mid[1] + Math.sin(a) * q * half[1] * (1 - k),
          mid[2] + z * half[2] * (1 - k * 0.6),
        ],
        [half[0] * k * 1.2, half[1] * k * 1.2, half[2] * k * 0.7],
      ]);
    }
  } // one trunk to the top, widest low down, airy
  else if (K.form === 'umbrella') {
    const own = Array.isArray(K.clumps) && K.clumps,
      n = own ? own.length : (K.clumps ?? 12);
    for (let i = 0; i < n; i++) {
      // separate clumps of leaves, each of one big ball and some smaller ones around it
      const q = Math.sqrt(i / (n - 1)) * (i ? 0.82 + R() * 0.2 : 1),
        a = i * 2.39996 + (R() - 0.5) * 1.1,
        r = own ? own[i][3] : S * (0.125 + R() * 0.075),
        h = own ? own[i][4] : H * (0.085 + R() * 0.05),
        c = own
          ? own[i].slice(0, 3)
          : [
              Math.cos(a) * q * (half[0] - r),
              Math.sin(a) * q * (half[1] - r),
              H * (1 - 0.36 * q ** 2.6) * (i ? 0.83 + R() * 0.17 : 1) - h,
            ];
      clumps.push(c);
      lobes.push([c, [r, r, h]]);
      for (let k = 0; k < 5; k++) {
        const b = k * 1.2566 + R(),
          f = 0.42 + R() * 0.3;
        lobes.push([
          [c[0] + Math.cos(b) * r * 0.85, c[1] + Math.sin(b) * r * 0.85, c[2] + (R() - 0.6) * h],
          [r * f, r * f, h * (0.5 + R() * 0.35)],
        ]);
      }
    }
  } else if (K.form === 'skirt') {
    const n = 40,
      wide = t => 1 - 0.66 * t ** 2.3;
    for (let i = 0; i < n; i++) {
      const t = ((i + 0.5) / n) ** 1.7,
        a = i * 2.39996 + R() * 0.6,
        k = 0.19 + R() * 0.13,
        q = Math.max(0, wide(t) * (0.8 + R() * 0.3) - k);
      lobes.push([
        [
          mid[0] + Math.cos(a) * q * half[0],
          mid[1] + Math.sin(a) * q * half[1],
          low + (H - low) * (k * 0.3 + t * (0.98 - k * 0.85)),
        ],
        [half[0] * k * 1.15, half[1] * k * 1.15, half[2] * k * 1.15],
      ]);
    }
    for (const t of [0.22, 0.45, 0.68])
      lobes.push([
        [mid[0], mid[1], low + (H - low) * t],
        [half[0] * wide(t) * 0.72, half[1] * wide(t) * 0.72, half[2] * 0.42],
      ]);
  } else if (K.form === 'open') {
    const n = 11;
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996 + R() * 1.2,
        z = i ? R() * 1.7 - 0.8 : 0.8,
        q = Math.sqrt(1 - z * z) * (0.55 + R() * 0.45),
        k = 0.24 + R() * 0.2;
      lobes.push([
        [
          mid[0] + Math.cos(a) * q * half[0] * (1 - k),
          mid[1] + Math.sin(a) * q * half[1] * (1 - k),
          mid[2] + z * half[2] * (1 - k),
        ],
        [half[0] * k * 1.15, half[1] * k * 1.15, half[2] * k * 0.85],
      ]);
    }
  } else {
    const n = 18,
      deep = K.form === 'mound' ? 1.3 : 1.75;
    for (let i = 0; i < n; i++) {
      const z = 1 - ((i + 0.5) / n) * deep,
        a = i * 2.39996 + R() * 0.5,
        q = Math.sqrt(1 - z * z),
        k = 0.28 + R() * 0.2;
      lobes.push([
        [
          mid[0] + Math.cos(a) * q * half[0] * (1 - k) * (0.86 + R() * 0.18),
          mid[1] + Math.sin(a) * q * half[1] * (1 - k) * (0.86 + R() * 0.18),
          mid[2] + z * half[2] * (1 - k),
        ],
        half.map(h => h * k * (0.9 + R() * 0.2)),
      ]);
    }
    lobes.push([mid, half.map(h => h * 0.6)]);
  }
  const vol = lobes.map(([, h]) => (h[0] * h[1] * h[2]) ** (2 / 3)),
    total = vol.reduce((a, b) => a + b, 0),
    any = skin => {
      for (let k = 0; k < 40; k++) {
        let t = R() * total,
          i = 0;
        while (i < vol.length - 1 && t > vol[i]) t -= vol[i++];
        const v = ball(),
          l = len(v) || 1,
          r = l ** skin / l,
          p = lobes[i][0].map((c, k) => c + v[k] * r * lobes[i][1][k]);
        if (!out(p)) return [p, i];
      }
      return null;
    };
  const inside = p => {
    let m = 0;
    for (const [c, h] of lobes)
      m = Math.max(
        m,
        1 - Math.hypot((p[0] - c[0]) / h[0], (p[1] - c[1]) / h[1], (p[2] - c[2]) / h[2]),
      );
    return m;
  };

  // limbs: the trunk first, then growth toward the nearest free points
  const step = K.step ?? Math.max(0.45, S / 28),
    P = [[0, 0, 0]],
    up = [-1],
    n = K.trunks || 1;
  const kids0 = j => up.reduce((a, u) => a + Number(u === j), 0) - 1;
  if (fan.length) {
    const at = [];
    for (const [from, i, pts] of fan) {
      let j = from < 0 ? 0 : at[from][i];
      at.push(
        pts.map(p => {
          if (j < 0 || j === undefined || out(p)) return (j = -1);
          P.push(p);
          up.push(j);
          return (j = P.length - 1);
        }),
      );
    }
  } else if (K.pads) {
    // a trunk winding up to the highest cushion, and one limb to each of the others, leaving it lower down
    const run = (j, to, bow) => {
      const a = P[j],
        L = len(add(to, a, -1)),
        k = Math.max(2, Math.round(L / step)),
        w = R() * 6;
      for (let i = 1; i <= k; i++) {
        const t = i / k,
          e = Math.sin(t * Math.PI),
          q = a.map((v, c) => v + (to[c] - v) * t);
        q[2] -= bow * e * L;
        const g = K.wild * 0.34 * e;
        P.push(add(q, [Math.cos(w + t * 7) * g, Math.sin(w + t * 7) * g, 0]));
        up.push(i > 1 ? P.length - 2 : j);
      }
    };
    const l = [...K.pads].sort((a, b) => b[2] - a[2]),
      end = ([x, y, z, , t]) => [x, y, z - (t || 0.4) * 0.7];
    {
      const b = K.bend || [0, 0];
      run(0, [b[0] * 2, b[1] * 2, l[0][2] * 0.45], 0);
      run(P.length - 1, end(l[0]), 0);
    }
    const trunk = P.length;
    for (const q of l.slice(1)) {
      const e = end(q);
      let best = 1,
        bd = 1e9;
      for (let j = 1; j < trunk; j++) {
        const d =
          Math.abs(
            P[j][2] -
              Math.max(H * 0.16, e[2] - 0.55 * Math.hypot(e[0] - P[j][0], e[1] - P[j][1]) - 0.15),
          ) +
          kids0(j) * 0.35;
        if (d < bd) {
          bd = d;
          best = j;
        }
      }
      run(best, e, 0.1);
    }
  } else if (clumps.length) {
    // trunks go up and out in fairly straight, kinked pieces and fork; past the fork the limbs reach sideways, one to each clump
    // a path through `via` points with a bend every few inches
    const g = K.gnarl ?? 0.4,
      run = (j, via, w) => {
        const knots = [P[j]];
        for (const to of via) {
          const a = knots.at(-1),
            v = add(to, a, -1),
            m = Math.max(1, Math.round(len(v) / 0.42));
          for (let i = 1; i <= m; i++)
            knots.push(add(add(a, v, i / m), ball(), i < m || to !== via.at(-1) ? w : 0));
        }
        let last = j;
        for (let b = 1; b < knots.length; b++) {
          const v = add(knots[b], knots[b - 1], -1),
            k = Math.max(1, Math.round(len(v) / step));
          for (let i = 1; i <= k; i++) {
            P.push(add(knots[b - 1], v, i / k));
            up.push(last);
            last = P.length - 1;
          }
        }
        return last;
      };
    const turn = R() * 6.283,
      by = clumps
        .map(c => [(((Math.atan2(c[1], c[0]) + turn) % 6.283) + 6.283) % 6.283, c])
        .sort((a, b) => a[0] - b[0])
        .map(q => q[1]),
      at = Array.from({ length: n + 1 }, (_, t) =>
        t && t < n ? Math.round(((t + (R() - 0.5) * 0.4) * by.length) / n) : (t / n) * by.length,
      );
    for (let t = 0; t < n; t++) {
      const mine = by
        .slice(at[t], at[t + 1])
        .sort((a, b) => Math.hypot(b[0], b[1]) - Math.hypot(a[0], a[1]));
      if (!mine.length) continue;
      const M = mine.reduce((a, c) => add(a, c, 1 / mine.length), [0, 0, 0]),
        o = unit([M[0], M[1], 0]),
        h = H * (0.17 + R() * 0.15),
        e = (K.splay ?? 0.9) * (0.75 + R() * 0.5),
        first = P.length,
        fork = run(0, [[o[0] * h * e, o[1] * h * e, h]], 0.04 + 0.1 * g);
      // a limb leaves from the nearest wood at about its own height. Most run out sideways and only turn up at the end; the others climb first and then arch over
      mine.forEach((c, i) => {
        const to = [c[0], c[1], c[2] - H * 0.03];
        let j = fork;
        if (i) {
          let bd = 1e9;
          for (let k = first + 3; k < P.length; k++) {
            const d =
              Math.hypot(P[k][0] - to[0], P[k][1] - to[1]) + Math.abs(P[k][2] - to[2]) * 1.3;
            if (d < bd && P[k][2] < to[2] + 0.1) {
              bd = d;
              j = k;
            }
          }
        }
        const a = P[j],
          flat = R() < 0.65,
          f = flat ? 0.6 + R() * 0.2 : 0.3 + R() * 0.2,
          u = flat ? R() * 0.25 - 0.05 : 0.8 + R() * 0.3,
          side = (R() - 0.5) * 0.5,
          v = add(to, a, -1);
        run(
          j,
          len(v) < 0.7
            ? [to]
            : [[a[0] + v[0] * f - v[1] * side, a[1] + v[1] * f + v[0] * side, a[2] + v[2] * u], to],
          0.05 + 0.13 * g,
        );
      });
    }
  } else
    for (let t = 0; t < n; t++) {
      let p = [0, 0, 0],
        at = 0,
        a = (t / n) * 6.283 + R(),
        d = unit([
          Math.cos(a) * (n > 1 ? (K.splay ?? 0.6) : 0.1) + (K.bend?.[0] || 0),
          Math.sin(a) * (n > 1 ? (K.splay ?? 0.6) : 0.1) + (K.bend?.[1] || 0),
          1,
        ]),
        w = R() * 6;
      const goal = K.leader ? H * K.leader : low;
      while (p[2] < goal) {
        w += step * 1.1;
        d = unit(
          add(
            add(d, [Math.cos(w), Math.sin(w), 0], K.wild * (K.leader ? 0.16 : 0.7)),
            [0, 0, 1],
            0.12,
          ),
        );
        p = add(p, d, step);
        P.push(p);
        up.push(at);
        at = P.length - 1;
      }
    }
  let free = [];
  const count = fan.length ? 0 : K.pads ? 70 * lobes.length : 520;
  for (let i = 0; i < count; i++) {
    const q = any(0.6);
    if (q) free.push(q[0]);
  }
  const sons = [];
  const near = free.map(() => [1e9, 0]);
  let from = 0;
  for (let it = 0; it < 160 && free.length; it++) {
    for (let i = 0; i < free.length; i++)
      for (let j = from; j < P.length; j++) {
        const d =
          (free[i][0] - P[j][0]) ** 2 + (free[i][1] - P[j][1]) ** 2 + (free[i][2] - P[j][2]) ** 2;
        if (d < near[i][0]) near[i] = [d, j];
      }
    from = P.length;
    const pull = new Map();
    for (let i = free.length - 1; i >= 0; i--) {
      const [d, j] = near[i];
      if (d < (step * 1.7) ** 2) {
        free.splice(i, 1);
        near.splice(i, 1);
        continue;
      }
      const v = unit(add(free[i], P[j], -1));
      pull.set(j, add(pull.get(j) || [0, 0, 0], v, 1 / (1 + (Math.sqrt(d) / S) * 3)));
    }
    let grew = 0;
    for (const [j, v] of pull) {
      if (len(v) < 0.05) continue;
      const b = up[j] < 0 ? [0, 0, 1] : unit(add(P[j], P[up[j]], -1)),
        p = add(P[j], unit(add(add(unit(v), b, 0.55), ball(), K.wild)), step);
      if (out(p)) continue;
      const w = unit(add(p, P[j], -1));
      if (sons[j]?.some(q => dot(unit(add(P[q], P[j], -1)), w) > 0.78)) continue;
      P.push(p);
      up.push(j);
      (sons[j] ||= []).push(P.length - 1);
      grew++;
    }
    if (!grew || P.length > 2600) break;
  }
  const strand = P.length,
    hang = [];
  for (let i = 0; i < (K.strands || 0); i++) {
    const g = any(0.35);
    if (!g || g[0][2] < mid[2] - half[2] * 0.5) continue;
    let j = 0,
      bd = 1e9;
    for (let k = 0; k < P.length; k++) {
      const d = len(add(P[k], g[0], -1));
      if (d < bd) {
        bd = d;
        j = k;
      }
    }
    let p = P[j];
    const o = unit([p[0] - mid[0], p[1] - mid[1], 0]),
      L = (0.1 + R() * 0.3) * H * (K.hang ?? 1),
      w = R() * 6;
    for (let s = 0; s < L; s += 0.55) {
      const q = Math.exp(-s / 1.1);
      p = add(
        p,
        unit([
          o[0] * q * 1.4 + Math.cos(w + s * 0.7) * 0.09,
          o[1] * q * 1.4 + Math.sin(w + s * 0.7) * 0.09,
          -1 + q,
        ]),
        0.55,
      );
      if (p[2] < H * 0.3 || out(p)) break;
      P.push(p);
      up.push(j);
      j = P.length - 1;
      hang.push(p);
    }
  }
  const kids = P.map(() => []);
  up.forEach((u, i) => u >= 0 && kids[u].push(i));
  for (let k = 0; k < (clumps.length ? 1 : 2); k++)
    for (let i = P.length - 1; i > 0; i--)
      if (kids[i].length && up[i] > 0) {
        const c = kids[i][0];
        P[i] = P[i].map((v, a) => v * 0.5 + (P[up[i]][a] + P[c][a]) * 0.25);
      }
  const r = new Array(P.length).fill(0),
    big = K.trunk ?? H * K.girth;
  for (let i = P.length - 1; i >= 0; i--)
    r[i] = kids[i].length ? kids[i].reduce((a, c) => a + r[c] ** 2.2, 0) ** (1 / 2.2) : 1;
  const r0 = r[0];
  for (let i = 0; i < r.length; i++)
    r[i] = Math.max(i >= strand ? 0.006 : K.tip, big * (r[i] / r0) ** 0.92);
  if (n === 1)
    for (let i = 0; i < P.length; i++)
      if (P[i][2] < big * 3) r[i] *= 1 + 0.45 * (1 - Math.max(0, P[i][2]) / (big * 3)) ** 2;

  if (clumps.length)
    for (let i = 1; i < r.length; i++)
      if (r[i] > 0.03) r[i] *= 1 + (R() - 0.45) * 0.5 * (K.gnarl ?? 0.4); // knobs and hollows
  if (K.taper) {
    const far = [0];
    for (let i = 1; i < P.length; i++) {
      far[i] = far[up[i]] + len(add(P[i], P[up[i]], -1));
      r[i] = Math.max(Math.min(r[i], K.tip), r[i] / (1 + K.taper * far[i]));
    }
  } // thinner with every foot from the ground
  const wood = { pos: [], nor: [], uv: [], tone: [], idx: [] },
    shade = p => {
      const d = fan.length
          ? Math.max(
              0,
              0.75 -
                Math.hypot(
                  (p[0] - mid[0]) / half[0],
                  (p[1] - mid[1]) / half[1],
                  (p[2] - mid[2]) / half[2],
                ) *
                  0.75,
            )
          : Math.min(1, inside(p) * 1.5),
        h = Math.max(0, Math.min(1, p[2] / H));
      return (1 - 0.72 * d) * (0.62 + 0.38 * h);
    };
  const chain = (list, seg) => {
    let X = null,
      L = 0;
    const s0 = wood.pos.length / 3;
    list.forEach((i, k) => {
      const p = P[i],
        a = P[list[Math.max(0, k - 1)]],
        b = P[list[Math.min(list.length - 1, k + 1)]],
        d = unit(add(b, a, -1)),
        q = r[k ? i : list[1]];
      X = X
        ? unit(add(X, d, -dot(X, d)))
        : unit(cross(d, Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]));
      const Y = cross(d, X),
        t = shade(p) * 0.9;
      if (k) L += len(add(p, P[list[k - 1]], -1));
      for (let j = 0; j <= seg; j++) {
        const f = (j / seg) * 6.28319,
          N = X.map((v, c) => v * Math.cos(f) + Y[c] * Math.sin(f));
        wood.pos.push(...add(p, N, k === list.length - 1 && !kids[i].length ? q * 0.3 : q));
        wood.nor.push(...N);
        wood.uv.push(j / seg, L);
        wood.tone.push(1, 1, 1, t);
      }
      if (k)
        for (let j = 0; j < seg; j++) {
          const c = s0 + (k - 1) * (seg + 1) + j,
            e = c + seg + 1;
          wood.idx.push(c, c + 1, e, c + 1, e + 1, e);
        }
    });
  };
  const starts = kids[0].map(c => [0, c]);
  while (starts.length) {
    const l = starts.pop();
    for (;;) {
      const c = kids[l.at(-1)];
      if (!c.length) break;
      const b = c.reduce((a, x) => (r[x] > r[a] ? x : a), c[0]);
      for (const x of c) if (x !== b) starts.push([l.at(-1), x]);
      l.push(b);
    }
    const q = r[l[1]];
    chain(l, q > 0.12 ? 12 : q > 0.05 ? 7 : 4);
  }

  // leaf sprays: flat cards with a picture of a twig, pointing out and up (or drooping), shaded as part of the whole crown
  const leaves = { pos: [], nor: [], uv: [], tone: [], idx: [] },
    c = K.card,
    skin = lobes.reduce(
      (a, [, h]) =>
        a +
        4 *
          Math.PI *
          ((h[0] * h[1]) ** 1.6 / 3 + (h[0] * h[2]) ** 1.6 / 3 + (h[1] * h[2]) ** 1.6 / 3) **
            (1 / 1.6),
      0,
    ),
    N = Math.min(9000, Math.round((skin / (c * c)) * (K.pads ? 3.4 : 1.7 * THIN) * K.dense));
  for (let i = 0; i < N; i++) {
    const g = any(0.38);
    if (!g) continue;
    const [p, l] = g,
      [m, h] = lobes[l],
      o1 = unit([(p[0] - m[0]) / h[0], (p[1] - m[1]) / h[1], (p[2] - m[2]) / h[2]]),
      o2 = K.pads
        ? o1
        : unit([(p[0] - mid[0]) / half[0], (p[1] - mid[1]) / half[1], (p[2] - mid[2]) / half[2]]),
      O = unit(add(o1, o2)),
      d = unit(add(add(O, [0, 0, -K.droop * 1.4]), ball(), 0.7)),
      x = unit(cross(d, unit(add(ball(), O, 0.5)))),
      z = c * (0.7 + R() * 0.6),
      n0 = unit(add(add(O, [0, 0, 1], 0.35), ball(), 0.45)),
      v = leaves.pos.length / 3,
      a0 = shade(p),
      b = 0.8 + R() * 0.4,
      y = (R() - 0.5) * 0.22 + (K.gold && R() < K.gold ? 0.55 : 0);
    for (const [a, e] of [
      [-0.5, 0],
      [0.5, 0],
      [0.5, 1],
      [-0.5, 1],
    ]) {
      const q = add(add(p, x, a * z), d, (e - 0.45) * z);
      leaves.pos.push(...q);
      leaves.nor.push(...n0);
      leaves.uv.push(a + 0.5, e);
      leaves.tone.push(b * (1 + y), b, b * (1 - y), a0 * (0.75 + 0.25 * e));
    }
    leaves.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
  }
  for (const p of hang)
    for (let k = 0; k < 2; k++) {
      const z = c * (0.65 + R() * 0.4),
        a = R() * 6.283,
        x = [Math.cos(a), Math.sin(a), 0],
        d = unit([Math.cos(a + 1.6) * 0.35, Math.sin(a + 1.6) * 0.35, -1]),
        n0 = unit([Math.cos(a + 1.6), Math.sin(a + 1.6), 0.6]),
        v = leaves.pos.length / 3,
        b = 0.8 + R() * 0.4;
      for (const [s, e] of [
        [-0.5, 0],
        [0.5, 0],
        [0.5, 1],
        [-0.5, 1],
      ]) {
        leaves.pos.push(...add(add(p, x, s * z * 0.8), d, e * z));
        leaves.nor.push(...n0);
        leaves.uv.push(s + 0.5, e);
        leaves.tone.push(b, b, b, 0.85);
      }
      leaves.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    }
  // no bare ends: a tuft of leaves on the last stretch of every branch
  if (clumps.length)
    for (let i = 1; i < P.length; i++) {
      if (kids[i].length) continue;
      const b = P[up[i]],
        ax = unit(add(P[i], b, -1));
      for (let k = 0; k < 9; k++) {
        const p = add(b, add(P[i], b, -1), 0.1 + k * 0.11),
          d = unit(add(add(ax, ball(), 1.1), [0, 0, 0.3])),
          x = unit(cross(d, unit(add(ball(), [0, 0, 1], 0.6)))),
          z = c * (0.7 + R() * 0.4),
          v = 0.8 + R() * 0.4,
          sh = Math.max(0.35, shade(p));
        quad(
          leaves,
          [
            [-0.5, 0],
            [0.5, 0],
            [0.5, 1],
            [-0.5, 1],
          ].map(([s, l]) => add(add(p, x, s * z), d, l * z)),
          unit(add(d, [0, 0, 1])),
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ],
          [0.75, 0.75, 1, 1].map(t => [v, v, v, sh * t]),
        );
      }
    }
  // blossoms: small cards on the outside of the crown
  const bloom = { pos: [], nor: [], uv: [], tone: [], idx: [] };
  for (let i = 0; i < (K.blooms || 0); i++) {
    const g = any(0.08);
    if (!g) continue;
    const [p, l] = g,
      O = unit(add(p, lobes[l][0], -1));
    if (inside(p) > 0.22) continue;
    const x = unit(cross(O, unit(ball()))),
      y = cross(O, x),
      z = 0.24 + R() * 0.14,
      v = bloom.pos.length / 3;
    for (const [a, b] of [
      [-0.5, -0.5],
      [0.5, -0.5],
      [0.5, 0.5],
      [-0.5, 0.5],
    ]) {
      bloom.pos.push(...add(add(add(p, O, 0.12), x, a * z), y, b * z));
      bloom.nor.push(...O);
      bloom.uv.push(a + 0.5, b + 0.5);
      bloom.tone.push(1, 1, 1, 0.9);
    }
    bloom.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
  }
  // a rough stand-in for the soft light: some 60 loose squares, each with two faces a little apart, together about as see-through as the leaves
  const proxy = { pos: [], nor: [], idx: [] },
    foot = K.pads
      ? lobes.reduce((a, [, h]) => a + Math.PI * h[0] * h[1], 0)
      : Math.PI * half[0] * half[1],
    M = K.pads ? Math.min(60, lobes.length * 8) : 60,
    w = Math.sqrt((foot * 3.2) / M);
  for (let i = 0; i < M; i++) {
    const g = any(0.6);
    if (!g) continue;
    const e = unit(ball()),
      x = unit(cross(e, Math.abs(e[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])),
      y = cross(e, x);
    for (const s of [1, -1]) {
      const v = proxy.pos.length / 3;
      for (const [a, b] of [
        [-0.5, -0.5],
        [0.5, -0.5],
        [0.5, 0.5],
        [-0.5, 0.5],
      ]) {
        proxy.pos.push(...add(add(add(g[0], x, a * w), y, b * w), e, s * 0.03));
        proxy.nor.push(...e.map(q => q * s));
      }
      proxy.idx.push(
        ...(s > 0 ? [v, v + 1, v + 2, v, v + 2, v + 3] : [v, v + 2, v + 1, v, v + 3, v + 2]),
      );
    }
  }
  return { wood, leaves, bloom, proxy, trunk: r[0], kind: K };
}

// the pieces the low plants share: a repeatable dice, a mesh to add to, and the rough stand-in for soft light
const dice = seed => {
    let s = (Math.imul(seed ?? 1, 2654435761) ^ 0x9e3779b9) >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  },
  mesh = () => ({ pos: [], nor: [], uv: [], tone: [], idx: [] });
const quad = (m, q, n, uv, tone) => {
  const v = m.pos.length / 3;
  for (let i = 0; i < 4; i++) {
    m.pos.push(...q[i]);
    m.nor.push(...n);
    m.uv.push(...uv[i]);
    m.tone.push(...tone[i]);
  }
  m.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
};
const standin = (R, spot, area, M) => {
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
const clampTo = (v, m) => Math.max(-m, Math.min(m, v));
const stick = (m, a, b, r, seg = 6) => {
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
// a clipped hedge: `spread` along x, `depth` along y; `fall` = how much lower the top is at the far x end; `foot` = how thick it is at the ground, as a share of the top (under 1 leans out); `loose` = how uneven it is: 0 is freshly cut, 1 overgrown
function hedge(o) {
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
function leafy(o) {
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
function hands(o) {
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
function carpet(o) {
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
function cactus(o) {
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
