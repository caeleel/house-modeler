// Light in the air: what a surface at some place, facing some way, would get, judged by the finished light on the surfaces around it. New and changed things take it until their own light is worked out, so nothing turns black meanwhile. No DOM or three.js here.
let table = null;
// half floats, as the picture of the light holds them, to numbers
export const halves = () => {
  if (table) return table;
  table = new Float32Array(65536);
  for (let h = 0; h < 32768; h++) {
    const e = h >> 10,
      f = h & 1023;
    table[h] = e ? 2 ** (e - 15) * (1 + f / 1024) : f / 2 ** 24;
  }
  return table;
};
export const toHalf = v => {
  if (!(v > 6e-5)) return 0;
  const e = Math.min(15, Math.floor(Math.log2(v)));
  return Math.min(0x7bff, ((e + 15) << 10) + Math.round((v / 2 ** e - 1) * 1024));
};
// what a spot that shows v will show when it goes from x to y by a rougher reckoning: light that comes in is added, light that goes takes its share
export const becomes = (v, x, y) => (y > x ? v + y - x : (v * y) / Math.max(x, 1e-5));
// The picture of the light after an edit that was tried out (`attempt` in light-gpu.js). img, o: as it is, and its nodes; A, B: before and after, rougher; g: the nodes then. What stays keeps its fine light and only takes the difference
export function carry(img, A, B, o, g) {
  const out = B.slice(),
    H = halves();
  for (let i = 0; i < g.px.length; i++) {
    const p = g.px[i];
    if (p === NOWHERE || o.px[i] !== p || o.has[i] !== g.has[i]) continue;
    let same = true;
    for (let k = i * 3; k < i * 3 + 3; k++) if (Math.abs(o.P[k] - g.P[k]) > 1e-3) same = false;
    if (!same) continue;
    for (let q = p * 4; q < p * 4 + 3; q++)
      out[q] = Math.abs(A[q] - B[q]) > SEEN ? toHalf(becomes(H[img[q]], H[A[q]], H[B[q]])) : img[q];
  }
  return out;
}
// steps of a half float, 1024 to a stop: smaller differences do not count
export const SEEN = 61;
const NOWHERE = 0xffffffff;
const DARK = 0.1,
  DIM = 0.4,
  // ms at most for each of the two jobs below, as they hold up the page: what is left over gets a plainer answer
  LONG = 120;
const CELL = 2,
  cellOf = v => Math.floor(v / CELL) + 512,
  keyOf = (x, y, z) => (x * 1024 + y) * 1024 + z,
  bright = (r, g, b) => r * 0.21 + g * 0.72 + b * 0.07;

// now: { P, N, px, has (the nodes), img (the light) }; zone(x, y, z): which room a point is in, so that light does not pass walls
export class Air {
  /** @type {any} */
  img;
  constructor(now, zone = (_x, _y, _z) => 0) {
    this.now = now;
    this.zone = zone;
    this.cells = new Map();
    const { P, has } = now;
    for (let i = 0; i < has.length; i++) {
      if (!has[i]) continue;
      const k = keyOf(cellOf(P[i * 3]), cellOf(P[i * 3 + 1]), cellOf(P[i * 3 + 2])),
        l = this.cells.get(k);
      if (l) l.push(i);
      else this.cells.set(k, [i]);
    }
    // to look around with, a few nodes of each cell for each way they face are plenty
    this.few = new Map();
    const { N } = now;
    for (const [k, l] of this.cells) {
      if (l.length < 12) {
        this.few.set(k, l);
        continue;
      }
      const ways = [[], [], [], [], [], []];
      for (const i of l) {
        const n = [0, 1, 2].map(e => Math.abs(N[i * 3 + e])),
          e = n.indexOf(Math.max(...n));
        ways[e * 2 + (N[i * 3 + e] > 0 ? 1 : 0)].push(i);
      }
      this.few.set(
        k,
        ways.flatMap(w =>
          w.length <= 6
            ? w
            : [0, 1, 2, 3, 4, 5].map(e => w[Math.floor(((e + 0.5) * w.length) / 6)]),
        ),
      );
    }
    this.zones = new Map();
    this.known = new Map();
  }
  zoneOf(i) {
    let z = this.zones.get(i);
    if (z === undefined) {
      const { P, N } = this.now,
        at = k => P[i * 3 + k] + N[i * 3 + k] * 0.2;
      this.zones.set(i, (z = this.zone(at(0), at(1), at(2))));
    }
    return z;
  }
  // the light at p for a surface facing n, or null where there is nothing around to judge by. skip: nodes that do not count
  at(p, n, skip) {
    const { P, N, px, img } = this.now,
      H = halves(),
      zone = this.zone(.../** @type {Vec3} */ (p.map((v, k) => v + n[k] * 0.2))),
      c = p.map(cellOf);
    for (const reach of [1, 2]) {
      const found = [];
      let facing = 0,
        sum = 0,
        all = 0;
      for (let x = -reach; x <= reach; x++)
        for (let y = -reach; y <= reach; y++)
          for (let z = -reach; z <= reach; z++)
            for (const i of this.few.get(keyOf(c[0] + x, c[1] + y, c[2] + z)) || []) {
              if (skip?.has(i)) continue;
              const a = i * 3,
                dx = p[0] - P[a],
                dy = p[1] - P[a + 1],
                dz = p[2] - P[a + 2];
              if (dx * N[a] + dy * N[a + 1] + dz * N[a + 2] < -0.15) continue;
              /* p lies behind that surface */ if (this.zoneOf(i) !== zone) continue;
              const f = Math.max(0, n[0] * N[a] + n[1] * N[a + 1] + n[2] * N[a + 2]),
                near = 1 / (dx * dx + dy * dy + dz * dz + 0.1),
                w = (f * f * f + 0.01) * near,
                j = px[i] * 4,
                l = bright(H[img[j]], H[img[j + 1]], H[img[j + 2]]);
              found.push(w, j, l);
              facing += f * f * f * near;
              all += w;
              sum += w * l;
            }
      if (!found.length || (reach === 1 && facing < 0.3)) continue;
      // what is hidden or shut in is dark and says nothing about the air; one spot beside a lamp should not count for everything either
      const floor = (sum / all) * 0.1,
        out = [0, 0, 0];
      let W = 0;
      for (let q = 0; q < found.length; q += 3) {
        if (found[q + 2] < floor) continue;
        W += found[q];
        for (let k = 0; k < 3; k++)
          out[k] += found[q] * Math.log(Math.max(1e-5, H[img[found[q + 1] + k]]));
      }
      return W > 0 ? out.map(v => Math.exp(v / W)) : null;
    }
    return null;
  }
  // the same for a corner of a shape, of which there can be thousands: those within 3" that face alike share one answer
  near(p, n, skip, known = this.known) {
    const k = [...p.map(v => Math.round(v * 4)), ...n.map(v => Math.round(v * 2))].join();
    let v = known.get(k);
    if (v === undefined) known.set(k, (v = this.at(p, n, skip)));
    return v;
  }
  // Things are gone from these boxes ([x0, y0, z0, x1, y1, z1]): what they kept in the dark, such as the floor under a sofa, takes the light around it. Changes the picture of the light; true if it did
  uncover(boxes) {
    const { P, N, px, img } = this.now,
      H = halves(),
      inside = new Set(),
      edge = 0.3;
    for (const b of boxes) {
      const lo = [0, 1, 2].map(k => cellOf(b[k] - edge)),
        hi = [0, 1, 2].map(k => cellOf(b[k + 3] + edge));
      for (let x = lo[0]; x <= hi[0]; x++)
        for (let y = lo[1]; y <= hi[1]; y++)
          for (let z = lo[2]; z <= hi[2]; z++)
            for (const i of this.cells.get(keyOf(x, y, z)) || [])
              if (
                [0, 1, 2].every(k => P[i * 3 + k] > b[k] - edge && P[i * 3 + k] < b[k + 3] + edge)
              )
                inside.add(i);
    }
    const found = [],
      known = new Map(),
      shine = i => {
        const j = px[i] * 4;
        return bright(H[img[j]], H[img[j + 1]], H[img[j + 2]]);
      },
      most = Math.max(0, ...[...inside].filter((_, e) => e % 7 === 0).map(shine)),
      end = performance.now() + LONG;
    for (const i of inside) {
      if (shine(i) > most * DARK) continue;
      /* not dark by any measure */ if (performance.now() > end) break;
      const a = i * 3,
        v = this.near([P[a], P[a + 1], P[a + 2]], [N[a], N[a + 1], N[a + 2]], inside, known);
      if (v && shine(i) < bright(...v) * DARK) found.push([px[i] * 4, v]);
    }
    for (const [j, v] of found) for (let k = 0; k < 3; k++) img[j + k] = toHalf(v[k] * DIM);
    if (found.length) this.known.clear();
    return found.length > 0;
  }
}

// The first guess for newly laid out grids, from the light before. o: the old { sig, spots, box, width, img, P, N, px, has }, or null; sig, spots, data: the new ones (light-core.js, `prepare`)
export function guess(o, sig, spots, data, zone) {
  const img = new Uint16Array(data.width * Math.max(1, data.height) * 4);
  for (let i = 0; i < img.length; i += 4) {
    img[i] = img[i + 1] = img[i + 2] = 0x3555;
    img[i + 3] = 0x3c00;
  }
  if (!o) return img;
  const H = halves(),
    split = s => s.split('|'),
    put = (map, k, v) => {
      const l = map.get(k);
      if (l) l.push(v);
      else map.set(k, [v]);
    },
    // a grid by where its first and last nodes are: the same face in another material
    place = (g, i, N) => {
      const [first, nx, ny] = g.box.slice(i * 3, i * 3 + 3),
        at = k => [0, 1, 2].map(e => g.P[k * 3 + e].toFixed(2));
      return [N, nx, ny, ...at(first), ...at(first + nx * ny - 1)].join();
    },
    mid = (g, i) => {
      const [first, nx, ny] = g.box.slice(i * 3, i * 3 + 3);
      let k = first + (ny >> 1) * nx + (nx >> 1);
      for (let e = first; !g.has[k] && e < first + nx * ny; e++) k = e;
      return g.has[k] ? k : -1;
    },
    same = new Map(),
    here = new Map(),
    of = new Map();
  o.sig.forEach((s, i) => {
    if (!s) return;
    /* not in use, see light-patch.js */ const [k, b, N] = split(s);
    put(same, `${k}|${b}|${N}`, i);
    here.set(place(o, i, N), i);
    put(of, k, i);
  });
  const mine = new Map(),
    nth = new Map(),
    air = new Air(o, zone),
    light = (g, k) =>
      k < 0
        ? null
        : air.near([...g.P.subarray(k * 3, k * 3 + 3)], [...g.N.subarray(k * 3, k * 3 + 3)]);
  sig.forEach((s, i) => s && put(mine, split(s)[0], i));
  const end = performance.now() + LONG,
    turn = new Map(); // which of its part's grids each one is
  for (const l of mine.values()) l.forEach((i, e) => turn.set(i, e));
  sig.forEach((s, i) => {
    if (!s) return;
    const [k, b, N] = split(s),
      [X, Y, W, D] = spots[i],
      name = `${k}|${b}|${N}`,
      twin = nth.get(name) || 0,
      l = same.get(name);
    nth.set(name, twin + 1); // surfaces can share a name (a sill and the hidden edge under it): those are told apart by their order
    let from = l ? l[Math.min(twin, l.length - 1)] : here.get(place(data, i, N)),
      gain = null;
    if (from === undefined && of.get(k)?.length === mine.get(k).length) {
      // moved or turned: its own shades go with it, lighter or darker as the new place is
      const q = of.get(k)[turn.get(i)];
      if (o.spots[q][2] === W && o.spots[q][3] === D) {
        const A = light(o, mid(o, q)),
          B = light(data, mid(data, i));
        if (A && B) {
          const g = A.map((v, c) => Math.min(4, Math.max(0.25, B[c] / v)));
          from = q;
          gain = { g, least: B.map(v => v * 0.15) };
        }
      }
    }
    if (from !== undefined) {
      const a = o.spots[from];
      for (let y = 0; y < D; y++)
        for (let x = 0; x < W; x++) {
          const q =
              ((a[1] + Math.round((y / Math.max(1, D - 1)) * (a[3] - 1))) * o.width +
                a[0] +
                Math.round((x / Math.max(1, W - 1)) * (a[2] - 1))) *
              4,
            to = ((Y + y) * data.width + X + x) * 4;
          for (let c = 0; c < 3; c++)
            img[to + c] = gain
              ? toHalf(Math.max(gain.least[c], H[o.img[q + c]] * gain.g[c]))
              : o.img[q + c];
          const f = data.box[i * 3] + y * W + x;
          if (
            gain ||
            !data.has[f] ||
            o.has[o.box[from * 3] + y * a[2] + x] ||
            W !== a[2] ||
            D !== a[3]
          )
            continue;
          const A = light(data, f); // where a hole was until now, as in a roof whose skylight moved
          if (A) for (let c = 0; c < 3; c++) img[to + c] = toHalf(A[c]);
        }
      return;
    }
    // new, or of another shape: from the air, at most 5 x 5 spots on each grid and evenly between them
    const first = data.box[i * 3],
      many = n => Math.min(n, performance.now() > end ? 1 : 5),
      [I, J] = [many(W), many(D)],
      spot = (e, n, m) => (m < 2 ? 0 : Math.round((e * (n - 1)) / (m - 1))),
      got = Array.from({ length: I * J }, (_, e) => {
        const k = first + spot((e / I) | 0, D, J) * W + spot(e % I, W, I);
        return data.has[k] ? light(data, k) : null;
      }),
      some = got.find(Boolean);
    if (!some) return;
    for (let y = 0; y < D; y++)
      for (let x = 0; x < W; x++) {
        const u = W < 2 ? 0 : (x / (W - 1)) * (I - 1),
          v = D < 2 ? 0 : (y / (D - 1)) * (J - 1),
          [u0, v0] = [Math.min(u | 0, Math.max(0, I - 2)), Math.min(v | 0, Math.max(0, J - 2))],
          q = (a, b) => got[Math.min(J - 1, v0 + b) * I + Math.min(I - 1, u0 + a)] || some,
          [s, t] = [u - u0, v - v0],
          to = ((Y + y) * data.width + X + x) * 4;
        for (let c = 0; c < 3; c++)
          img[to + c] = toHalf(
            (q(0, 0)[c] * (1 - s) + q(1, 0)[c] * s) * (1 - t) +
              (q(0, 1)[c] * (1 - s) + q(1, 1)[c] * s) * t,
          );
      }
  });
  return img;
}
