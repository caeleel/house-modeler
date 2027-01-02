// Soft light (sky and bounced sun), worked out on the surfaces themselves. No DOM or three.js here, so it also runs in workers and tests.
// Every surface gets a grid of nodes. Rays from each node are traced once and only what they hit is remembered: another node, or a patch
// of sky. Lighting the house for a given sun is then a few passes of adding up, so the time of day can change without tracing again.
// Units are house feet; "light" is irradiance, with full sun about 5 and an open sky about 1.
export const TOUCH = 0.0015;
export const RAYS = 32,
  SKY = [24, 8],
  WMAX = 2.5;
const PI = Math.PI,
  clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  unit = a => {
    const l = Math.hypot(...a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };

// ---------- the sun and sky. `dir` points at the sun
export function daylight(dir) {
  const up = dir[2],
    day = clamp((up + 0.14) / 0.34, 0, 1) ** 2,
    low = clamp(1 - Math.abs(up) / 0.3, 0, 1),
    k = clamp(up / 0.05, 0, 1),
    sun = [0.06, 0.11, 0.22].map(t => 5.6 * k * Math.exp(-t / Math.max(up, 0.03)));
  const zen = [0.21, 0.35, 0.67],
    hor = [0.56 + 0.28 * low, 0.62 + 0.02 * low, 0.7 - 0.18 * low],
    g = 0.004;
  return {
    dir,
    sun,
    sky: d => {
      const e = Math.max(d[2], 0),
        t = (1 - e) ** 2.5,
        s = Math.max(0, dot(d, dir)),
        glow = 0.5 * s ** 8 * (1 - 0.6 * e);
      return [0, 1, 2].map(
        c =>
          day * ((zen[c] * (1 - t) + hor[c] * t) * 0.82 + glow * [1, 0.85, 0.65][c]) +
          g * [0.6, 0.8, 1.3][c],
      );
    },
  };
}
export const skyDir = i => {
  const [A, E] = SKY,
    a = (((i % A) + 0.5) / A) * 2 * PI,
    z = (((i / A) | 0) + 0.5) / E,
    r = Math.sqrt(1 - z * z);
  return [Math.cos(a) * r, Math.sin(a) * r, z];
};
const skyBin = (x, y, z) => {
  const [A, E] = SKY;
  let a = Math.atan2(y, x) / (2 * PI);
  if (a < 0) a += 1;
  return Math.min(A - 1, (a * A) | 0) + A * Math.min(E - 1, (z * E) | 0);
};

// ---------- grids of nodes. parts: [{ key, pos, nor, idx, rgb, glow, glass, frost, step }] with doors already posed; step = feet between nodes, or what `stepAt` takes
export const BUDGET = 90000;
// Who gets how many nodes. Fixed: milky and frosted panes, which must never go short, and one for each cluster of tiny faces. The yard and the neighbors share up to a sixth of the rest, and rooms get everything left, so that what is added outside, or a thousand screws, cannot make a room coarse
// scale: how much further apart than wished the nodes stand, [rooms, yard], from an earlier layout that this one has to match
export function layout(parts, budget = BUDGET, lamps = [], scale = null) {
  const charts = clusters(parts, joined(parts)).map(c => {
    const p = parts[c.pi],
      W = c.b[2] - c.b[0],
      H = c.b[3] - c.b[1],
      o = { ...c, W, H, nx: 1, ny: 1 };
    if (p.rough || c.cluster) return { o, kind: 0 };
    const step = stepOf(c, p),
      near = Math.max(0.22, 0.55 * toLamp(c, lamps));
    const size = scale => {
      const d = Math.min(near, step * (p.far ? scale * scale : scale) * (c.mid ? 0.4 : 1)),
        e = p.frost ? Math.min(d, Math.max(0.2, Math.max(W, H) / 8)) : d,
        thin = c.even && !p.frost && !p.join ? (p.far ? Math.max(0.12, d / 3) : 0.12) : 0,
        count = L => (L < thin ? 1 : Math.min(400, Math.max(2, Math.ceil(L / e) + 1)));
      o.nx = count(W);
      o.ny = count(H);
      return o.nx * o.ny;
    }; // a surface right beside a lamp keeps its nodes close together: the light's edge is sharp there
    size(1);
    return { o, size, kind: p.frost ? 0 : step <= 0.5 ? 1 : 2 };
  });
  const sum = k => charts.reduce((n, c) => (c.kind === k ? n + c.o.nx * c.o.ny : n), 0),
    used = [1, 1],
    fit = (k, most) => {
      let scale = 1,
        n = sum(k);
      for (let i = 0; i < 8 && n > most; i++) {
        scale *= Math.sqrt(n / most) * 1.04;
        n = 0;
        for (const c of charts) if (c.kind === k) n += c.size(scale);
      }
      used[k - 1] = scale;
      return n;
    };
  if (scale) for (const c of charts) c.kind && c.size(scale[c.kind - 1]);
  else {
    const left = budget - sum(0),
      yard = fit(2, left / 6);
    fit(1, left - yard);
  }
  return { ...pack(charts.map(c => c.o)), scale: scale || used };
}
// how far nodes stand apart: close in and around the rooms, further out in the yard, far out at the neighbors. step: { house: [x0, x1, y0, y1], far }
const stepAt = ({ house: [x0, x1, y0, y1], far }, [x, y]) =>
  far
    ? Math.max(0, x0 - x, x - x1, y0 - y, y - y1) > 90
      ? 12
      : 5
    : x > x0 && x < x1 && y > y0 && y < y1
      ? 0.4
      : 1.2;
const stepOf = (c, p) =>
  typeof p.step === 'object'
    ? stepAt(
        p.step,
        c.mid ||
          [0, 1, 2].map(
            k =>
              (c.u[k] * (c.b[0] + c.b[2])) / 2 +
              (c.w[k] * (c.b[1] + c.b[3])) / 2 +
              c.N[k] * dot(c.tris[0].v[0], c.N),
          ),
      )
    : p.step;
// Tiny faces of one part that look about the same way and lie close together (screw heads, nozzles, switches) share one node, on the largest of them; of equals, the one furthest out
function clusters(parts, charts) {
  const out = [],
    by = new Map();
  for (const c of charts) {
    const p = parts[c.pi],
      W = c.b[2] - c.b[0],
      H = c.b[3] - c.b[1],
      most = p.far ? Math.max(0.15, stepOf(c, p) / 4) : p.pierced ? 0.25 : 0.15;
    /* pierced: the linings of many small holes, as in breeze blocks, would eat up everyone else's nodes */ if (
      c.mid ||
      p.frost ||
      p.join ||
      p.rough ||
      Math.max(W, H) > most
    ) {
      out.push(c);
      continue;
    }
    const v = c.tris[0].v[0],
      k = [
        c.pi,
        ...c.N.map(x => Math.round(x * 1.2)),
        ...v.map(x => Math.floor(x / (most * 2.7))),
      ].join();
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(c);
  }
  for (const l of by.values()) {
    if (l.length === 1) {
      out.push(l[0]);
      continue;
    }
    const area = c => (c.b[2] - c.b[0]) * (c.b[3] - c.b[1]),
      top = Math.max(...l.map(area));
    let best = null,
      bo = -1e9;
    for (const c of l) {
      const o = dot(c.tris[0].v[0], l[0].N);
      if (area(c) > top * 0.6 && o > bo) {
        bo = o;
        best = c;
      }
    }
    out.push({
      ...best,
      tris: best.tris,
      more: l.filter(c => c !== best).flatMap(c => c.tris),
      cluster: true,
    });
  }
  return out;
}
const GAP = 0.05; // drawers, doors and slats with a narrow gap between them are one surface for the light: on tiny grids of their own each would get its own speckle, and neighbors would disagree
let cache = new WeakMap(); // the grouping of triangles does not depend on the scale
function chartsOf(p) {
  if (cache.has(p)) return cache.get(p);
  const { pos, nor, idx } = p,
    n = idx.length / 3,
    V = i => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]],
    M = i => [nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]],
    tris = [],
    flat = new Map(),
    smooth = [],
    woven = new Map(); // woven: cloth, which has its own grid along its threads, however it is folded
  for (let t = 0; t < n; t++) {
    const v = [0, 1, 2].map(k => V(idx[t * 3 + k])),
      m = [0, 1, 2].map(k => M(idx[t * 3 + k])),
      c = cross(
        v[1].map((x, k) => x - v[0][k]),
        v[2].map((x, k) => x - v[0][k]),
      );
    if (Math.hypot(...c) < 1e-9) {
      tris.push(null);
      continue;
    }
    let N = unit(c);
    if (dot(N, m[0]) < 0) N = N.map(x => -x);
    const T = { t, v, m, N };
    tris.push(T);
    if (p.weave) {
      const k = p.weave[idx[t * 3] * 3];
      T.uv = [0, 1, 2].map(q => {
        const i = idx[t * 3 + q] * 3;
        return [p.weave[i + 1], p.weave[i + 2]];
      });
      if (!woven.has(k)) woven.set(k, []);
      woven.get(k).push(T);
      continue;
    }
    if (dot(m[0], m[1]) > 0.99999 && dot(m[0], m[2]) > 0.99999) {
      const k = [...N.map(x => Math.round(x * 200)), Math.round(dot(N, v[0]) * 100)].join();
      if (!flat.has(k)) flat.set(k, []);
      flat.get(k).push(T);
    } else smooth.push(T);
  }
  const groups = []; // flat faces in one plane that touch share a grid, so walls cut up by openings show no seams
  for (const g of flat.values()) {
    const F = axes(g),
      bb = g.map(T => {
        const b = [1e9, 1e9, -1e9, -1e9];
        for (const v of T.v) {
          const x = dot(v, F.u),
            y = dot(v, F.w);
          b[0] = Math.min(b[0], x);
          b[1] = Math.min(b[1], y);
          b[2] = Math.max(b[2], x);
          b[3] = Math.max(b[3], y);
        }
        return b;
      }),
      left = g.map((_, i) => i);
    while (left.length) {
      const q = [left.pop()],
        o = /** @type {any} */ ([]);
      while (q.length) {
        const A = q.pop(),
          a = bb[A];
        o.push(g[A]);
        for (let k = left.length - 1; k >= 0; k--) {
          const b = bb[left[k]];
          if (a[0] < b[2] + GAP && b[0] < a[2] + GAP && a[1] < b[3] + GAP && b[1] < a[3] + GAP) {
            q.push(left[k]);
            left[k] = left[left.length - 1];
            left.pop();
          }
        }
      }
      o.even = true;
      groups.push(o);
    }
  }
  const at = new Map(),
    key = v => v.map(x => Math.round(x * 500)).join();
  for (const T of smooth)
    for (const v of T.v) {
      const k = key(v);
      if (!at.has(k)) at.set(k, []);
      at.get(k).push(T);
    }
  const done = new Set();
  for (const S of smooth) {
    if (done.has(S)) continue;
    const q = [S],
      o = [];
    done.add(S);
    while (q.length) {
      const T = q.pop();
      o.push(T);
      for (const v of T.v)
        for (const X of at.get(key(v)))
          if (!done.has(X) && dot(X.N, S.N) > 0.8) {
            done.add(X);
            q.push(X);
          }
    }
    groups.push(o);
  }
  const r = groups.map(g => {
    const F = axes(g),
      b = [1e9, 1e9, -1e9, -1e9];
    for (const T of g) {
      T.uv = T.v.map(v => [dot(v, F.u), dot(v, F.w)]);
      for (const [x, y] of T.uv) {
        b[0] = Math.min(b[0], x);
        b[1] = Math.min(b[1], y);
        b[2] = Math.max(b[2], x);
        b[3] = Math.max(b[3], y);
      }
    }
    return { p, tris: g, ...F, b, even: g.even, W: b[2] - b[0], H: b[3] - b[1] };
  });
  for (const g of woven.values()) {
    const b = [1e9, 1e9, -1e9, -1e9],
      mid = [0, 0, 0];
    for (const T of g) {
      for (let k = 0; k < 3; k++) mid[k] += T.v[0][k] / g.length;
      for (const [x, y] of T.uv) {
        b[0] = Math.min(b[0], x);
        b[1] = Math.min(b[1], y);
        b[2] = Math.max(b[2], x);
        b[3] = Math.max(b[3], y);
      }
    }
    /** @type {any[]} */ (r).push({
      p,
      tris: g,
      N: unit(g.reduce((s, T) => s.map((x, k) => x + T.N[k]), [0, 0, 0])),
      u: [0, 0, 0],
      w: [0, 0, 0],
      b,
      W: b[2] - b[0],
      H: b[3] - b[1],
      mid,
    });
  }
  cache.set(p, r);
  return r;
}
function axes(g) {
  // a frame for a group: level and upright, or along its longest edge when that is a tighter fit
  const N = unit(g.reduce((s, T) => s.map((x, k) => x + T.N[k]), [0, 0, 0])),
    frame = u => {
      const w = unit(cross(N, u));
      return { u: unit(cross(w, N)), w, N };
    },
    size = F => {
      let a = 1e9,
        b = 1e9,
        c = -1e9,
        d = -1e9;
      for (const T of g)
        for (const v of T.v) {
          const x = dot(v, F.u),
            y = dot(v, F.w);
          a = Math.min(a, x);
          c = Math.max(c, x);
          b = Math.min(b, y);
          d = Math.max(d, y);
        }
      return (c - a) * (d - b);
    };
  const A = frame(Math.abs(N[2]) > 0.9 ? [1, 0, 0] : [-N[1], N[0], 0]);
  let L = 0,
    e = null;
  for (const T of g)
    for (let i = 0; i < 3; i++) {
      const d = T.v[(i + 1) % 3].map((x, k) => x - T.v[i][k]),
        l = Math.hypot(...d);
      if (l > L) {
        L = l;
        e = d;
      }
    }
  const B = frame(e);
  return size(B) < size(A) * 0.7 ? B : A;
}
// Pieces of wall that meet flat (parts with `join`) share one grid too, as if they were one wall: two grids side by side never agree quite, which shows as a line
function joined(parts) {
  const out = [],
    by = new Map();
  parts.forEach((p, pi) => {
    if (p.glass) return;
    for (const c of chartsOf(p)) {
      const d = { ...c, pi, tris: c.tris.map(T => ({ ...T, pi })) };
      if (p.frost || !((p.join && Math.abs(c.N[2]) <= 0.01) || (p.level && c.N[2] > 0.99))) {
        out.push(d);
        continue;
      }
      /* walls, and level ground: paving whose pattern turns is several slabs, each with its own picture, but one color */ const k =
        [
          ...c.N.map(v => Math.round(v * 200)),
          Math.round(dot(c.N, c.tris[0].v[0]) * 100),
          ...c.u.map(v => Math.round(v * 200)),
          p.level && c.N[2] > 0.99 ? p.level : p.rgb.map(v => Math.round(v * 1000)),
        ].join();
      if (!by.has(k)) by.set(k, []);
      by.get(k).push(d);
    }
  });
  for (const l of by.values())
    while (l.length) {
      const a = l.pop();
      for (let i = 0; i < l.length; i++) {
        const q = l[i];
        if (
          !a.tris.some(S =>
            q.tris.some(T => {
              const r = (X, k) => [
                  Math.min(...X.uv.map(v => v[k])),
                  Math.max(...X.uv.map(v => v[k])),
                ],
                [s0, s1, t0, t1] = [r(S, 0), r(S, 1), r(T, 0), r(T, 1)],
                x = Math.min(s0[1], t0[1]) - Math.max(s0[0], t0[0]),
                y = Math.min(s1[1], t1[1]) - Math.max(s1[0], t1[0]);
              return x > -0.01 && y > -0.01 && Math.max(x, y) > 0.1;
            }),
          )
        )
          continue;
        a.tris.push(...q.tris);
        a.b = [
          Math.min(a.b[0], q.b[0]),
          Math.min(a.b[1], q.b[1]),
          Math.max(a.b[2], q.b[2]),
          Math.max(a.b[3], q.b[3]),
        ];
        l.splice(i, 1);
        i = -1;
      }
      out.push(a);
    }
  return out;
}
export const NOWHERE = 0xffffffff; // the place in the picture of a node that is not in use
export const LAMP = 13; // numbers per lamp: middle, half width, half height, light, and for a spotlight its direction and the cosines of its edge and of its full part
// how far a flat surface is from the nearest lamp in front of it
const toLamp = (c, lamps) =>
  c.mid
    ? 1e9
    : lamps.reduce((m, { at, dir }) => {
        if (dir) return m;
        const h = dot(at, c.N) - dot(c.tris[0].v[0], c.N),
          x = dot(at, c.u),
          y = dot(at, c.w);
        return h < 0
          ? m
          : Math.min(m, Math.hypot(h, x - clamp(x, c.b[0], c.b[2]), y - clamp(y, c.b[1], c.b[3])));
      }, 1e9);
function pack(charts) {
  const count = charts.reduce((s, c) => s + c.nx * c.ny, 0),
    width = Math.max(512, Math.ceil(Math.sqrt(count * 1.15) / 64) * 64);
  let x = 0,
    y = 0,
    row = 0; // rows of rectangles, tallest first
  for (const c of [...charts].sort((a, b) => b.ny - a.ny)) {
    if (x + c.nx > width) {
      x = 0;
      y += row;
      row = 0;
    }
    c.x = x;
    c.y = y;
    x += c.nx;
    row = Math.max(row, c.ny);
  }
  return { charts, count, width, height: y + row };
}

// ---------- everything the workers need, as flat arrays
// Finely shaped things (cloth, towels, turned and carved pieces) have far more triangles than soft light can show, and laying them out is most of the work. So the light gets a plain version of them: corners that lie close together become one, and triangles that shrink to nothing go. What one sees keeps every detail.
// Of a group of corners the one on the largest triangle stays, so that flat faces do not tilt. `to`: which plain triangle each real one takes its light from
export function plain(p) {
  const n = p.idx.length / 3;
  if (n < 500 || p.glass || p.frost || p.glow || p.join || p.rough) return p;
  const { pos, nor, idx, weave } = p,
    size = new Float32Array(n);
  let small = 0;
  for (let t = 0; t < n; t++) {
    const a = idx[t * 3] * 3,
      b = idx[t * 3 + 1] * 3,
      c = idx[t * 3 + 2] * 3,
      ux = pos[b] - pos[a],
      uy = pos[b + 1] - pos[a + 1],
      uz = pos[b + 2] - pos[a + 2],
      vx = pos[c] - pos[a],
      vy = pos[c + 1] - pos[a + 1],
      vz = pos[c + 2] - pos[a + 2];
    size[t] = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    if (size[t] < 0.01) small += size[t];
  }
  const cell = Math.min(0.08, Math.sqrt((2 * small) / (700 + small * 60)));
  if (!(cell > 0.002)) return p;
  const V = pos.length / 3,
    big = new Float32Array(V),
    at = new Int32Array(V),
    cells = new Map();
  for (let i = 0; i < n * 3; i++)
    if (size[(i / 3) | 0] > big[idx[i]]) big[idx[i]] = size[(i / 3) | 0];
  for (let i = 0; i < V; i++) {
    let k = `${Math.floor(pos[i * 3] / cell)},${Math.floor(pos[i * 3 + 1] / cell)},${Math.floor(pos[i * 3 + 2] / cell)}`;
    if (weave)
      k += `,${weave[i * 3]},${Math.floor(weave[i * 3 + 1] / (cell * 8))},${Math.floor(weave[i * 3 + 2] / (cell * 8))}`;
    /* cloth that goes around meets itself: its two ends stay apart */ const o = cells.get(k);
    if (o) {
      o.push(i);
    } else cells.set(k, [i]);
  }
  let g = 0;
  const keep = [];
  for (const l of cells.values()) {
    let b = l[0];
    for (const i of l) {
      at[i] = g;
      if (big[i] > big[b]) b = i;
    }
    keep.push(b);
    g++;
  }
  // only thick cloth and small pieces (a pull, a screw, a switch). On a larger curved one, such as a teapot, the lines between the grids would come out ragged, and what is woven but thin, such as a carved rail, would lose its roundness: those stay as they are
  const kept = new Uint8Array(n);
  {
    const up = Int32Array.from({ length: g }, (_, i) => i),
      top = i => {
        while (up[i] !== i) i = up[i] = up[up[i]];
        return i;
      },
      first = new Map();
    if (weave)
      for (let i = 0; i < V; i++) {
        const o = first.get(weave[i * 3]);
        if (o === undefined) first.set(weave[i * 3], at[i]);
        else up[top(at[i])] = top(o);
      }
    else
      for (let t = 0; t < n; t++) {
        const a = top(at[idx[t * 3]]);
        for (const k of [1, 2]) up[top(at[idx[t * 3 + k]])] = a;
      }
    const box = new Map();
    for (let i = 0; i < V; i++) {
      const r = top(at[i]),
        o = box.get(r) || box.set(r, [1e9, 1e9, 1e9, -1e9, -1e9, -1e9, 0, 0]).get(r);
      for (let k = 0; k < 3; k++) {
        o[k] = Math.min(o[k], pos[i * 3 + k]);
        o[k + 3] = Math.max(o[k + 3], pos[i * 3 + k]);
      }
      if (weave) for (const k of [1, 2]) o[k + 5] = Math.max(o[k + 5], weave[i * 3 + k]);
    }
    const wide = new Uint8Array(V);
    for (let i = 0; i < V; i++) {
      const o = box.get(top(at[i])),
        d = [o[3] - o[0], o[4] - o[1], o[5] - o[2]];
      if (
        Math.max(...d) > 0.42 &&
        (!weave ||
          Math.min(...d) < 0.35 ||
          Math.min(o[6], o[7]) <
            0.6) /* a slim piece that bends, such as the rail around a sofa's back: simplified, it fell in on itself and came out black */
      )
        wide[i] = 1;
    }
    // larger curved pieces and thin carved ones stay whole: simplified, they got ragged patches of light
    for (let t = 0; t < n; t++) kept[t] = wide[idx[t * 3]];
    for (let i = 0; i < V; i++)
      if (wide[i]) {
        at[i] = g++;
        keep.push(i);
      }
  }
  const seen = new Map(),
    P = [],
    N = [],
    W = [],
    to = new Int32Array(n).fill(-1),
    by = Array.from({ length: g }, () => []);
  let m = 0;
  for (let t = 0; t < n; t++) {
    const q = [at[idx[t * 3]], at[idx[t * 3 + 1]], at[idx[t * 3 + 2]]];
    if (q[0] === q[1] || q[1] === q[2] || q[0] === q[2]) continue;
    const low = q.indexOf(Math.min(...q)),
      k = `${q[low]},${q[(low + 1) % 3]},${q[(low + 2) % 3]}`,
      o = seen.get(k);
    if (o !== undefined) {
      to[t] = o;
      continue;
    }
    const [a, b, c] = q.map(i => keep[i] * 3),
      u = [0, 1, 2].map(j => pos[b + j] - pos[a + j]),
      v = [0, 1, 2].map(j => pos[c + j] - pos[a + j]);
    if (!kept[t] && Math.hypot(...cross(u, v)) < cell * cell * 0.02) continue;
    for (let j = 0; j < 3; j++) {
      const i = idx[t * 3 + j],
        r = keep[q[j]];
      for (let e = 0; e < 3; e++) {
        P.push(pos[r * 3 + e]);
        N.push(nor[i * 3 + e]);
        if (weave) W.push(weave[r * 3 + e]);
      }
      by[q[j]].push(m);
    }
    seen.set(k, m);
    to[t] = m++;
  }
  if (m < 12 || m > n * 0.8) return p;
  const mean = (N, i) => [
    N[i] + N[i + 3] + N[i + 6],
    N[i + 1] + N[i + 4] + N[i + 7],
    N[i + 2] + N[i + 5] + N[i + 8],
  ];
  for (let t = 0; t < n; t++) {
    if (to[t] >= 0) continue;
    const w = [0, 1, 2].map(j => idx[t * 3 + j]),
      d = [0, 1, 2].map(e => w.reduce((s, i) => s + nor[i * 3 + e], 0));
    let best = -1,
      bd = -1e9;
    for (const i of w)
      for (const o of by[at[i]]) {
        const e = dot(mean(N, o * 9), d);
        if (e > bd) {
          bd = e;
          best = o;
        }
      }
    if (best < 0) {
      const x = w[0] * 3;
      let near = 1e9;
      for (let o = 0; o < m; o++) {
        const e = Math.hypot(
          P[o * 9] - pos[x],
          P[o * 9 + 1] - pos[x + 1],
          P[o * 9 + 2] - pos[x + 2],
        );
        if (e < near) {
          near = e;
          best = o;
        }
      }
    }
    to[t] = best;
  }
  return {
    ...p,
    pos: Float32Array.from(P),
    nor: Float32Array.from(N),
    idx: Uint32Array.from({ length: m * 3 }, (_, i) => i),
    weave: weave ? Float32Array.from(W) : p.weave,
    real: p,
    to,
    by,
    at,
    kept,
  };
}
// LAMP numbers for each
export const lampList = lamps =>
  Float32Array.from(
    lamps.flatMap(l => [
      ...l.at,
      l.r,
      l.h,
      ...l.rgb,
      ...(l.dir || [0, 0, 0]),
      ...(l.cone || [0, 0]),
    ]),
  );
// lamps: [{ at, r, h (half its height), rgb }], flattened balls that shine evenly; their parts say `lamp` and do not glow by themselves here
// most: leave room for what edits add later (light-patch.js), up to that many nodes; scale: see `layout`
export function prepare(parts, budget, lamps = [], { most = 0, scale = null } = {}) {
  parts = parts.map(plain);
  const L = layout(parts, budget, lamps, scale),
    room = Math.max(0, Math.min(most - L.count, Math.max(2500, Math.ceil(L.count * 0.1)))),
    n = L.count + room,
    P = new Float32Array(n * 3),
    N = new Float32Array(n * 3),
    U = new Float32Array(n * 3),
    V = new Float32Array(n * 3),
    has = new Uint8Array(n),
    chart = new Uint32Array(n),
    px = new Uint32Array(n).fill(NOWHERE),
    luv = parts.map(p => new Float32Array(p.idx.length * 2));
  if (room) L.height += Math.max(24, Math.ceil((room * 1.6) / L.width));
  let at = 0;
  const box = [],
    rgb = new Float32Array(L.charts.length * 3),
    glow = new Float32Array(L.charts.length * 3),
    sig = [],
    triMap = parts.map(p => new Int32Array(p.idx.length / 3).fill(-1)),
    triOf = parts.map(p => new Array(p.idx.length / 3)),
    on = triMap.slice(); // the grid each triangle one sees takes its light from
  L.charts.forEach((c, ci) => {
    c.first = at;
    box.push(at, c.nx, c.ny);
    const p = parts[c.pi],
      one = c.nx === 1 && c.ny === 1,
      sx = c.nx === 1 ? 0 : c.W / (c.nx - 1),
      sy = c.ny === 1 ? 0 : c.H / (c.ny - 1),
      e = 0.02;
    rgb.set(p.rgb, ci * 3);
    glow.set(p.glow || [0, 0, 0], ci * 3);
    sig.push(
      `${p.key}|${c.b.map(v => v.toFixed(2)).join()}|${c.N.map(v => v.toFixed(2)).join()}|${c.nx}x${c.ny}`,
    );
    for (const T of c.more ? [...c.tris, ...c.more] : c.tris) {
      triMap[T.pi][T.t] = ci;
      triOf[T.pi][T.t] = T;
      for (let k = 0; k < 3; k++) {
        luv[T.pi][(T.t * 3 + k) * 2] =
          (c.x + 0.5 + (sx > 0 ? (T.uv[k][0] - c.b[0]) / sx : 0)) / L.width;
        luv[T.pi][(T.t * 3 + k) * 2 + 1] =
          (c.y + 0.5 + (sy > 0 ? (T.uv[k][1] - c.b[1]) / sy : 0)) / L.height;
      }
    }
    const tb = new Float64Array(c.tris.length * 4);
    c.tris.forEach(({ uv: [A, B, C] }, i) => {
      tb[i * 4] = Math.min(A[0], B[0], C[0]);
      tb[i * 4 + 1] = Math.max(A[0], B[0], C[0]);
      tb[i * 4 + 2] = Math.min(A[1], B[1], C[1]);
      tb[i * 4 + 3] = Math.max(A[1], B[1], C[1]);
    });
    for (let j = 0; j < c.ny; j++)
      for (let i = 0; i < c.nx; i++, at++) {
        chart[at] = ci;
        px[at] = (c.y + j) * L.width + c.x + i;
        const q = [
          c.nx === 1
            ? (c.b[0] + c.b[2]) / 2
            : clamp(c.b[0] + i * sx, c.b[0] + Math.min(e, c.W / 4), c.b[2] - Math.min(e, c.W / 4)),
          c.ny === 1
            ? (c.b[1] + c.b[3]) / 2
            : clamp(c.b[1] + j * sy, c.b[1] + Math.min(e, c.H / 4), c.b[3] - Math.min(e, c.H / 4)),
        ];
        let best = null,
          bd = one ? 1e9 : Math.max(sx || c.W, sy || c.H) * 0.75 + 0.001;
        for (let e = 0, m = 0; e < c.tris.length; e++, m += 4) {
          if (
            tb[m] - q[0] > bd ||
            q[0] - tb[m + 1] > bd ||
            tb[m + 2] - q[1] > bd ||
            q[1] - tb[m + 3] > bd
          )
            continue;
          const T = c.tris[e],
            r = nearest(q, T.uv);
          if (r.d < bd) {
            bd = r.d;
            best = [T, r];
            if (r.d === 0) break;
          }
        }
        if (!best) continue;
        const [T, r] = best,
          w = r.w;
        let m = [0, 0, 0];
        has[at] = 1;
        for (let k = 0; k < 3; k++) {
          P[at * 3 + k] = T.v[0][k] * w[0] + T.v[1][k] * w[1] + T.v[2][k] * w[2];
          m[k] = T.m[0][k] * w[0] + T.m[1][k] * w[1] + T.m[2][k] * w[2];
          U[at * 3 + k] = c.u[k] * (c.nx === 1 && !p.rough ? c.W * 0.9 : sx);
          V[at * 3 + k] = c.w[k] * (c.ny === 1 && !p.rough ? c.H * 0.9 : sy);
        }
        /* a single node stands for the whole width */ m = unit(m);
        N.set(m, at * 3);
        for (let k = 0; k < 3; k++) P[at * 3 + k] += m[k] * 0.012;
      }
  });
  parts.forEach(({ real, to, by, at, kept, weave }, pi) => {
    if (!real) return;
    const { pos, idx } = real,
      mine = (on[pi] = new Int32Array(to.length).fill(-1)),
      out = new Float32Array(idx.length * 2); // the real corners find their place on the plain one's grids
    for (let t = 0; t < to.length; t++) {
      let ci = triMap[pi][to[t]];
      if (!weave && !kept[t]) {
        const w = [0, 1, 2].map(k => idx[t * 3 + k]),
          n = [0, 1, 2].map(e => w.reduce((s, i) => s + real.nor[i * 3 + e], 0));
        let bd = -1e9;
        for (const i of w)
          for (const o of by[at[i]]) {
            const c = triMap[pi][o];
            if (c < 0) continue;
            const d = dot(L.charts[c].N, n);
            if (d > bd + 1e-6) {
              bd = d;
              ci = c;
            }
          }
      }
      /* of the grids right there, the one that faces most like the real surface: so the line between two grids runs straight across a bowl */ if (
        ci < 0
      ) {
        out.fill(0.5 / L.width, t * 6, t * 6 + 6);
        continue;
      }
      mine[t] = ci;
      const c = L.charts[ci];
      for (let k = 0; k < 3; k++) {
        const i = idx[t * 3 + k] * 3,
          v = [pos[i], pos[i + 1], pos[i + 2]],
          a = weave ? real.weave[i + 1] : dot(v, c.u),
          b = weave ? real.weave[i + 2] : dot(v, c.w);
        out[(t * 3 + k) * 2] =
          (c.x + 0.5 + (c.nx > 1 && c.W > 0 ? clamp((a - c.b[0]) / c.W, 0, 1) * (c.nx - 1) : 0)) /
          L.width;
        out[(t * 3 + k) * 2 + 1] =
          (c.y + 0.5 + (c.ny > 1 && c.H > 0 ? clamp((b - c.b[1]) / c.H, 0, 1) * (c.ny - 1) : 0)) /
          L.height;
      }
    }
    luv[pi] = out;
  });
  // frosted panes glow with the light on their other side: every node is paired with the nearest one across the pane
  const twin = new Int32Array(n).fill(-1),
    pass = new Float32Array(n),
    byPart = new Map();
  for (let i = 0; i < n; i++) {
    const pi = L.charts[chart[i]].pi;
    if (parts[pi].frost && has[i]) {
      if (!byPart.has(pi)) byPart.set(pi, []);
      byPart.get(pi).push(i);
    }
  }
  for (const [pi, l] of byPart)
    for (const i of l) {
      let bd = 1;
      for (const j of l) {
        if (N[i * 3] * N[j * 3] + N[i * 3 + 1] * N[j * 3 + 1] + N[i * 3 + 2] * N[j * 3 + 2] > -0.9)
          continue;
        const d =
          (P[i * 3] - P[j * 3]) ** 2 +
          (P[i * 3 + 1] - P[j * 3 + 1]) ** 2 +
          (P[i * 3 + 2] - P[j * 3 + 2]) ** 2;
        if (d < bd) {
          bd = d;
          twin[i] = j;
          pass[i] = parts[pi].frost;
        }
      }
    }
  // triangles, with the grid coordinates of their corners (solid ones only)
  const solid = [],
    glass = [],
    portals = [],
    from = new Uint32Array(parts.length * 2 + 2);
  parts.forEach((p, pi) => {
    from[pi * 2] = solid.length;
    from[pi * 2 + 1] = glass.length / 9;
    for (let t = 0; t < p.idx.length / 3; t++) {
      const v = [];
      for (let k = 0; k < 3; k++) {
        const i = p.idx[t * 3 + k] * 3;
        v.push(p.pos[i], p.pos[i + 1], p.pos[i + 2]);
      }
      if (p.glass) glass.push(...v);
      else {
        const ci = triMap[pi][t];
        if (ci < 0 || p.thin) continue;
        /* thin: lit itself, but no obstacle, see `thin` in the notes on materials */ const c =
            L.charts[ci],
          T = triOf[pi][t];
        solid.push([
          v,
          dot(
            T.N,
            cross(
              T.v[1].map((x, k) => x - T.v[0][k]),
              T.v[2].map((x, k) => x - T.v[0][k]),
            ),
          ) > 0
            ? 1
            : 0,
          ci,
          T.uv.flatMap(([a, b]) => [
            c.W > 0 ? ((a - c.b[0]) / c.W) * (c.nx - 1) : 0,
            c.H > 0 ? ((b - c.b[1]) / c.H) * (c.ny - 1) : 0,
          ]),
        ]);
      }
    }
    if ((p.glass && !p.inner) || p.frost)
      for (const c of chartsOf(p))
        if (!c.mid && c.W * c.H > 0.5 && Math.min(c.W, c.H) > 0.25) portals.push(c);
  });
  from[parts.length * 2] = solid.length;
  from[parts.length * 2 + 1] = glass.length / 9; // from: where the triangles of each part start, solid and glass, for a door that moves later (Solver.shift)
  // glass panes as targets for rays: one rectangle per pane, although a pane has two faces
  const aims = portals.map(c => {
    const d = dot(c.tris[0].v[0], c.N),
      o = [0, 1, 2].map(k => c.u[k] * c.b[0] + c.w[k] * c.b[1] + c.N[k] * d),
      m = o.map((x, k) => x + (c.u[k] * c.W) / 2 + (c.w[k] * c.H) / 2);
    return {
      part: parts.indexOf(c.p),
      at: [...o, ...c.u.map(v => v * c.W), ...c.w.map(v => v * c.H), ...c.N],
      urge:
        parts[c.pi]?.frost !== 0 && lamps.some(l => Math.hypot(...m.map((x, k) => x - l.at[k])) < 1)
          ? 6
          : 1,
    };
  });
  const panes = onePerPane(aims),
    portal = Float32Array.from(panes.flatMap(a => a.at)),
    urge = Float32Array.from(panes, a => a.urge); // a milky pane right under a lamp is bright for its size: without this, larger windows, dark at night, take all the aim, and what finds it by chance leaves a bright spot
  const S = {
    n: solid.length,
    v: new Float32Array(solid.length * 9),
    front: new Uint8Array(solid.length),
    chart: new Uint32Array(solid.length),
    two: new Uint8Array(solid.length),
    uv: new Float32Array(solid.length * 6),
  };
  solid.forEach(([v, f, c, uv], i) => {
    S.v.set(v, i * 9);
    S.front[i] = f;
    S.chart[i] = c;
    S.uv.set(uv, i * 6);
  });
  {
    const seen = new Map();
    solid.forEach(([v, , c], i) => {
      const k =
          L.charts[c].pi +
          '|' +
          [0, 3, 6]
            .map(j => [0, 1, 2].map(q => Math.round(v[j + q] * 1e4)).join())
            .sort()
            .join('|'),
        o = seen.get(k);
      if (o === undefined) seen.set(k, i);
      else if (dot(L.charts[c].N, L.charts[solid[o][2]].N) < 0) S.two[i] = S.two[o] = 1;
    });
  } // a flat sheet has two sides in the same place: a ray should find the one it comes from, not whichever is first
  // milky panes: which grids they are, and how much of the pane each node stands for (half at an edge). See `milk`
  const milky = [],
    area = new Float32Array(n);
  L.charts.forEach((c, ci) => {
    const p = parts[c.pi];
    if (!p.frost && (p.rough || c.cluster || toLamp(c, lamps) > 0.6)) return;
    /* and other surfaces right beside a lamp */ const all = c.tris.reduce(
      (s, T) =>
        s +
        Math.hypot(
          ...cross(
            T.v[1].map((x, k) => x - T.v[0][k]),
            T.v[2].map((x, k) => x - T.v[0][k]),
          ),
        ) /
          2,
      0,
    );
    if (all < 0.02) return;
    milky.push(ci);
    let w = 0;
    const ends = (i, m) => (m > 1 && (i === 0 || i === m - 1) ? 0.5 : 1);
    for (let j = 0, k = c.first; j < c.ny; j++)
      for (let i = 0; i < c.nx; i++, k++) w += area[k] = has[k] ? ends(i, c.nx) * ends(j, c.ny) : 0;
    for (let k = c.first; k < c.first + c.nx * c.ny; k++) area[k] *= all / (w || 1);
  });
  return {
    luv,
    on,
    scale: L.scale,
    count: L.count,
    rows: room ? L.height - Math.max(24, Math.ceil((room * 1.6) / L.width)) : L.height,
    sig,
    spots: L.charts.map(c => [c.x, c.y, c.nx, c.ny]),
    data: {
      n,
      from,
      part: Uint32Array.from(L.charts, c => c.pi),
      spot: new Uint8Array(n),
      twin,
      pass,
      width: L.width,
      height: L.height,
      P,
      N,
      U,
      V,
      has,
      chart,
      px,
      box: Uint32Array.from(box),
      rgb,
      glow,
      milky: Uint32Array.from(milky),
      area,
      solid: S,
      glass: Float32Array.from(glass),
      aims,
      portal,
      urge,
      lamps: lampList(lamps),
    },
  };
}
const middle = ({ at }) => [0, 1, 2].map(k => at[k] + (at[k + 3] + at[k + 6]) / 2);
export function onePerPane(aims) {
  const out = [];
  for (const a of aims) {
    const m = middle(a);
    if (
      !out.some(
        q =>
          Math.hypot(...middle(q).map((x, k) => x - m[k])) < 0.3 &&
          Math.abs(dot(q.at.slice(9), a.at.slice(9))) > 0.95,
      )
    )
      out.push(a);
  }
  return out;
}
// how much a node aims at a pane; those with less than `AIM` get no rays of their own. As in `run` and in light-gpu.js
export const AIM = 0.0015;
export const pull = (P, N, i, portal, q, urge) => {
  const d3 = o =>
      portal[q + o] * N[i] + portal[q + o + 1] * N[i + 1] + portal[q + o + 2] * N[i + 2],
    c = [0, 1, 2].map(k => portal[q + k] + (portal[q + 3 + k] + portal[q + 6 + k]) / 2 - P[i + k]),
    c1 = dot(c, [N[i], N[i + 1], N[i + 2]]) + (Math.abs(d3(3)) + Math.abs(d3(6))) / 2;
  if (c1 <= 0.01) return 0;
  const d2 = dot(c, c),
    A =
      Math.hypot(portal[q + 3], portal[q + 4], portal[q + 5]) *
      Math.hypot(portal[q + 6], portal[q + 7], portal[q + 8]),
    d = Math.sqrt(d2) + 1e-6,
    c2 = Math.abs(dot(c, portal.subarray(q + 9, q + 12))) / d;
  return (urge * A * Math.min(1, c1 / d) * (c2 + 0.05)) / (d2 + A * 0.3) / PI;
};
function nearest(q, T) {
  // closest point of a triangle in the plane, as weights
  const [a, b, c] = T,
    D = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
  if (Math.abs(D) > 1e-12) {
    const v = ((q[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (q[1] - a[1])) / D,
      w = ((b[0] - a[0]) * (q[1] - a[1]) - (q[0] - a[0]) * (b[1] - a[1])) / D;
    if (v >= -1e-6 && w >= -1e-6 && v + w <= 1 + 1e-6) return { d: 0, w: [1 - v - w, v, w] };
  }
  let best = { d: 1e9 };
  for (let i = 0; i < 3; i++) {
    const p = T[i],
      r = T[(i + 1) % 3],
      dx = r[0] - p[0],
      dy = r[1] - p[1],
      t = clamp(((q[0] - p[0]) * dx + (q[1] - p[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1),
      d = Math.hypot(q[0] - p[0] - dx * t, q[1] - p[1] - dy * t);
    if (d < best.d) {
      const w = [0, 0, 0];
      w[i] = 1 - t;
      w[(i + 1) % 3] = t;
      best = { d, w };
    }
  }
  return best;
}

// ---------- ray casting: a tree of boxes over triangles
export class Rays {
  /** @type {any} */
  tops;
  /** @type {any} */
  sides;
  constructor(v) {
    const n = (this.n = v.length / 9);
    this.t = 0;
    this.tri = -1;
    this.u = 0;
    this.w = 0;
    this.det = 0;
    if (!n) return;
    const lo = new Float32Array(n * 3),
      hi = new Float32Array(n * 3),
      mid = new Float32Array(n * 3),
      ord = (this.ord = Uint32Array.from({ length: n }, (_, i) => i));
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 3; k++) {
        const a = v[i * 9 + k],
          b = v[i * 9 + 3 + k],
          c = v[i * 9 + 6 + k];
        lo[i * 3 + k] = Math.min(a, b, c) - 1e-4;
        hi[i * 3 + k] = Math.max(a, b, c) + 1e-4;
        mid[i * 3 + k] = (lo[i * 3 + k] + hi[i * 3 + k]) / 2;
      }
    const B = (this.B = new Float32Array(n * 2 * 6)),
      A = (this.A = new Uint32Array(n * 2 * 2));
    let used = 1; // A: [left child, 0] or [first, count]
    const bounds = (a, b, src0 = lo, src1 = hi) => {
        const o = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
        for (let i = a; i < b; i++) {
          const t = ord[i] * 3;
          for (let k = 0; k < 3; k++) {
            if (src0[t + k] < o[k]) o[k] = src0[t + k];
            if (src1[t + k] > o[k + 3]) o[k + 3] = src1[t + k];
          }
        }
        return o;
      },
      area = o => {
        const x = o[3] - o[0],
          y = o[4] - o[1],
          z = o[5] - o[2];
        return x * y + y * z + z * x;
      };
    const stack = [[0, 0, n]];
    while (stack.length) {
      const [id, a, b] = stack.pop(),
        bb = bounds(a, b);
      B.set(bb, id * 6);
      let best = null,
        bc = area(bb) * (b - a);
      if (b - a > 2) {
        const cb = bounds(a, b, mid, mid);
        for (let k = 0; k < 3; k++) {
          const w = cb[k + 3] - cb[k];
          if (w < 1e-5) continue;
          const K = 12,
            bins = Array.from({ length: K }, () => [0, 1e9, 1e9, 1e9, -1e9, -1e9, -1e9]);
          for (let i = a; i < b; i++) {
            const t = ord[i] * 3,
              q = bins[Math.min(K - 1, (((mid[t + k] - cb[k]) / w) * K) | 0)];
            q[0]++;
            for (let j = 0; j < 3; j++) {
              q[1 + j] = Math.min(q[1 + j], lo[t + j]);
              q[4 + j] = Math.max(q[4 + j], hi[t + j]);
            }
          }
          const sweep = dir => {
              const o = [],
                s = [0, 1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
              for (let i = 0; i < K; i++) {
                const q = bins[dir > 0 ? i : K - 1 - i];
                s[0] += q[0];
                for (let j = 1; j < 4; j++) {
                  s[j] = Math.min(s[j], q[j]);
                  s[j + 3] = Math.max(s[j + 3], q[j + 3]);
                }
                o.push([s[0], s[0] ? area(s.slice(1)) * s[0] : 0]);
              }
              return o;
            },
            l = sweep(1),
            r = sweep(-1);
          for (let i = 0; i < K - 1; i++) {
            if (!l[i][0] || !r[K - 2 - i][0]) continue;
            const c = l[i][1] + r[K - 2 - i][1] + area(bb) * 0.5;
            if (c < bc) {
              bc = c;
              best = [k, cb[k] + (w * (i + 1)) / K];
            }
          }
        }
      }
      let m = a;
      if (best) {
        let j = b;
        while (m < j) {
          if (mid[ord[m] * 3 + best[0]] < best[1]) m++;
          else {
            j--;
            const t = ord[m];
            ord[m] = ord[j];
            ord[j] = t;
          }
        }
      }
      if ((!best || m === a || m === b) && b - a > 12) m = (a + b) >> 1;
      else if (!best || m === a || m === b) {
        A[id * 2] = a;
        A[id * 2 + 1] = b - a;
        continue;
      }
      const l = used;
      used += 2;
      A[id * 2] = l;
      A[id * 2 + 1] = 0;
      stack.push([l, a, m], [l + 1, m, b]);
    }
    this.used = used;
    const E = (this.E = new Float32Array(n * 9));
    for (let i = 0; i < n; i++) {
      const t = ord[i] * 9;
      for (let k = 0; k < 3; k++) {
        E[i * 9 + k] = v[t + k];
        E[i * 9 + 3 + k] = v[t + 3 + k] - v[t + k];
        E[i * 9 + 6 + k] = v[t + 6 + k] - v[t + k];
      }
    }
    this.stack = new Uint32Array(64);
  }
  // triangles that have come, the last ones in v from number `from` on: a small tree of their own beside the old one, under a new top
  graft(v, from) {
    const more = v.length / 9 - from;
    if (!more) return;
    const T = new Rays(v.subarray(from * 9)),
      s = this.used,
      used = s + 1 + T.used,
      grow = (a, size) => {
        if (a.length >= size) return a;
        const o = new a.constructor(Math.ceil(size * 1.1));
        o.set(a);
        return o;
      };
    this.A = grow(this.A, used * 2);
    this.B = grow(this.B, used * 6);
    this.E = grow(this.E, (from + more) * 9);
    this.ord = grow(this.ord, from + more);
    const { A, B } = this;
    A.copyWithin(s * 2, 0, 2);
    B.copyWithin(s * 6, 0, 6);
    for (let i = 0; i < T.used; i++) {
      const leaf = T.A[i * 2 + 1];
      A[(s + 1 + i) * 2] = T.A[i * 2] + (leaf ? from : s + 1);
      A[(s + 1 + i) * 2 + 1] = leaf;
      B.set(T.B.subarray(i * 6, i * 6 + 6), (s + 1 + i) * 6);
    }
    A[0] = s;
    A[1] = 0;
    for (let k = 0; k < 3; k++) {
      B[k] = Math.min(B[s * 6 + k], B[s * 6 + 6 + k]);
      B[3 + k] = Math.max(B[s * 6 + 3 + k], B[s * 6 + 9 + k]);
    }
    this.E.set(T.E, from * 9);
    for (let i = 0; i < more; i++) this.ord[from + i] = T.ord[i] + from;
    this.n = from + more;
    this.used = used;
    this.seat = null;
    (this.tops ||= []).push(s);
  }
  // some triangles have moved (`moved`: their numbers, `v`: the corners of all): the boxes are stretched to fit, which is far quicker than a new tree. Returns where those triangles stand in the tree
  refit(v, moved) {
    if (!this.n || !moved.length) return [];
    const { A, B, E, ord, n } = this;
    if (!this.seat) {
      this.seat = new Uint32Array(n);
      for (let i = 0; i < n; i++) this.seat[ord[i]] = i;
      this.size = this.used;
    }
    const at = moved.map(t => this.seat[t]).sort((a, b) => a - b),
      now = new Uint8Array(n);
    for (const i of at) {
      const t = ord[i] * 9;
      now[i] = 1;
      for (let k = 0; k < 3; k++) {
        E[i * 9 + k] = v[t + k];
        E[i * 9 + 3 + k] = v[t + 3 + k] - v[t + k];
        E[i * 9 + 6 + k] = v[t + 6 + k] - v[t + k];
      }
    }
    const order = function* () {
      for (let id = size - 1; id >= 0; id--) yield id;
      if (!tops) return;
      yield* tops;
      yield 0;
    }; // the old tops stand behind what they hold (`graft`): those once more at the end
    const { size, tops } = this;
    for (const id of order()) {
      const a = A[id * 2],
        c = A[id * 2 + 1],
        b = id * 6;
      if (!c) {
        const l = a * 6,
          r = l + 6;
        for (let k = 0; k < 3; k++) {
          B[b + k] = Math.min(B[l + k], B[r + k]);
          B[b + 3 + k] = Math.max(B[l + 3 + k], B[r + 3 + k]);
        }
        continue;
      }
      let any = false;
      for (let i = a; i < a + c; i++) if (now[i]) any = true;
      if (!any) continue;
      for (let k = 0; k < 3; k++) {
        B[b + k] = 1e9;
        B[b + 3 + k] = -1e9;
      }
      for (let i = a; i < a + c; i++) {
        const t = ord[i] * 9;
        for (let q = 0; q < 9; q++) {
          const k = q % 3,
            x = v[t + q];
          B[b + k] = Math.min(B[b + k], x - 1e-4);
          B[b + 3 + k] = Math.max(B[b + 3 + k], x + 1e-4);
        }
      }
    }
    return at;
  }
  // mode 0: nearest hit; 1: any hit; 2: how many hits before max
  // sides: { front, two } of the triangles, for the nearest hit only. Where two solids touch, a ray leaves one and enters the other in the same place (TOUCH feet): leaving counts, or a node inside a cupboard would take its closed doors for open air
  cast(ox, oy, oz, dx, dy, dz, max, mode = 0) {
    if (!this.n) return 0;
    const sd = mode ? null : this.sides,
      touch = sd ? TOUCH : 0;
    let out = false;
    const { B, A, E, stack } = this,
      ix = 1 / (dx || 1e-12),
      iy = 1 / (dy || 1e-12),
      iz = 1 / (dz || 1e-12);
    let sp = 0,
      hits = 0,
      tm = max;
    stack[sp++] = 0;
    this.tri = -1;
    while (sp) {
      const id = stack[--sp],
        b = id * 6;
      let a = (B[b] - ox) * ix,
        c = (B[b + 3] - ox) * ix,
        t0 = Math.min(a, c),
        t1 = Math.max(a, c);
      a = (B[b + 1] - oy) * iy;
      c = (B[b + 4] - oy) * iy;
      t0 = Math.max(t0, Math.min(a, c));
      t1 = Math.min(t1, Math.max(a, c));
      a = (B[b + 2] - oz) * iz;
      c = (B[b + 5] - oz) * iz;
      t0 = Math.max(t0, Math.min(a, c));
      t1 = Math.min(t1, Math.max(a, c));
      if (t1 < Math.max(t0, 0) || t0 > tm + touch) continue;
      const first = A[id * 2],
        cnt = A[id * 2 + 1];
      if (!cnt) {
        const l = first * 6,
          r = l + 6,
          near =
            (B[l] + B[l + 3] - B[r] - B[r + 3]) * dx +
              (B[l + 1] + B[l + 4] - B[r + 1] - B[r + 4]) * dy +
              (B[l + 2] + B[l + 5] - B[r + 2] - B[r + 5]) * dz <
            0;
        stack[sp++] = near ? first + 1 : first;
        stack[sp++] = near ? first : first + 1;
        continue;
      }
      for (let i = first; i < first + cnt; i++) {
        const e = i * 9,
          ax = E[e + 3],
          ay = E[e + 4],
          az = E[e + 5],
          bx = E[e + 6],
          by = E[e + 7],
          bz = E[e + 8],
          px = dy * bz - dz * by,
          py = dz * bx - dx * bz,
          pz = dx * by - dy * bx,
          det = ax * px + ay * py + az * pz;
        if (det > -1e-12 && det < 1e-12) continue;
        const q = 1 / det,
          tx = ox - E[e],
          ty = oy - E[e + 1],
          tz = oz - E[e + 2],
          u = (tx * px + ty * py + tz * pz) * q;
        if (u < 0 || u > 1) continue;
        const qx = ty * az - tz * ay,
          qy = tz * ax - tx * az,
          qz = tx * ay - ty * ax,
          w = (dx * qx + dy * qy + dz * qz) * q;
        if (w < 0 || u + w > 1) continue;
        const t = (bx * qx + by * qy + bz * qz) * q;
        if (t < 1e-5 || t >= tm + touch) continue;
        if (mode === 1) return 1;
        if (mode === 2) {
          hits++;
          continue;
        }
        if (sd) {
          const T = this.ord[i],
            back = (det > 0 ? 1 : 0) !== sd.front[T];
          if (back && sd.two[T]) continue;
          if (t >= (back === out ? tm : back ? tm + touch : tm - touch)) continue;
          out = back;
        }
        tm = t;
        this.t = t;
        this.tri = this.ord[i];
        this.u = u;
        this.w = w;
        this.det = det;
        hits = 1;
      }
    }
    return hits;
  }
}

// ---------- tracing: what each ray of each node hits. A hit is one number: node or sky patch (22 bits), weight (8), panes of glass (2)
// A node that falls inside something (a cupboard against the wall, the soil under the floor) may have open wall right beside it, too narrow for a node of its own, as under a wall-hung cabinet. It moves there, within its own cell: SPOTS = how far, in steps between nodes
export const SPOTS = [
  null,
  [0, 0.25],
  [0, -0.25],
  [0.25, 0],
  [-0.25, 0],
  [0, 0.45],
  [0, -0.45],
  [0.45, 0],
  [-0.45, 0],
];
export const PROBE = Array.from({ length: 16 }, (_, i) => {
  const r = Math.sqrt((i + 0.5) / 16),
    a = i * 2.399963;
  return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)];
});
const spotAt = (D, i, s) =>
  [0, 1, 2].map(k => D.P[i * 3 + k] + D.U[i * 3 + k] * SPOTS[s][0] + D.V[i * 3 + k] * SPOTS[s][1]);
const moveTo = (D, i, s) => {
  if (!s || D.spot[i] === s) return;
  D.P.set(spotAt(D, i, s), i * 3);
  D.spot[i] = s;
};
export class Tracer {
  constructor(D) {
    this.D = D;
    this.solid = new Rays(D.solid.v);
    this.solid.sides = D.solid;
    this.glass = new Rays(D.glass);
  }
  better(i) {
    // the nearest spot on the same surface that is out in the open, or 0
    const { D, solid } = this,
      S = D.solid,
      n = [D.N[i * 3], D.N[i * 3 + 1], D.N[i * 3 + 2]],
      u = unit(Math.abs(n[2]) > 0.9 ? cross(n, [1, 0, 0]) : cross(n, [0, 0, 1])),
      v = cross(n, u);
    if (D.spot[i]) return 0;
    for (let s = 1; s < SPOTS.length; s++) {
      const p = spotAt(D, i, s);
      if (
        Math.hypot(p[0] - D.P[i * 3], p[1] - D.P[i * 3 + 1], p[2] - D.P[i * 3 + 2]) < 0.02 ||
        !solid.cast(...p, -n[0], -n[1], -n[2], 0.05) ||
        S.chart[solid.tri] !== D.chart[i]
      )
        continue;
      let back = 0,
        close = 0;
      for (const [a, b, c] of PROBE)
        if (
          solid.cast(
            ...p,
            u[0] * a + v[0] * b + n[0] * c,
            u[1] * a + v[1] * b + n[1] * c,
            u[2] * a + v[2] * b + n[2] * c,
            3000,
          )
        ) {
          if (solid.t < 0.25) close++;
          if ((solid.det > 0 ? 1 : 0) !== S.front[solid.tri]) back++;
        }
      if (back < 2 && close < 12) return s;
    }
    return 0;
  }
  run(pass, from, to, aim = true) {
    // aim: send more than half of the rays at glass, weighted so that the sum stays right
    const { D, solid, glass } = this,
      { P, N, has, portal, urge, box } = D,
      S = D.solid,
      out = new Uint32Array((to - from) * RAYS),
      bad = new Uint8Array(to - from),
      spot = new Uint8Array(to - from),
      np = portal.length / 12,
      KP = 10,
      sel = new Uint32Array(KP),
      pr = new Float64Array(KP),
      G1 = 0.7548776662466927,
      G2 = 0.5698402909980532,
      H1 = 0.6180339887498949;
    let long = 0;
    const node = (i, o) => {
      const x = P[i * 3],
        y = P[i * 3 + 1],
        z = P[i * 3 + 2],
        nx = N[i * 3],
        ny = N[i * 3 + 1],
        nz = N[i * 3 + 2],
        s = nz >= 0 ? 1 : -1,
        a = -1 / (s + nz),
        b = nx * ny * a,
        ux = 1 + s * nx * nx * a,
        uy = s * b,
        uz = -s * nx,
        vx = b,
        vy = s + ny * ny * a,
        vz = -ny;
      let h = Math.imul(i + 1, 2654435761) >>> 0;
      h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
      const r1 = (h & 65535) / 65536,
        r2 = (h >>> 16) / 65536;
      let k = 0,
        sum = 0;
      if (aim)
        for (let p = 0; p < np; p++) {
          const q = p * 12,
            cx = portal[q] + (portal[q + 3] + portal[q + 6]) / 2 - x,
            cy = portal[q + 1] + (portal[q + 4] + portal[q + 7]) / 2 - y,
            cz = portal[q + 2] + (portal[q + 5] + portal[q + 8]) / 2 - z,
            d2 = cx * cx + cy * cy + cz * cz,
            reach =
              (Math.abs(portal[q + 3] * nx + portal[q + 4] * ny + portal[q + 5] * nz) +
                Math.abs(portal[q + 6] * nx + portal[q + 7] * ny + portal[q + 8] * nz)) /
              2,
            c1 = cx * nx + cy * ny + cz * nz + reach;
          if (c1 <= 0.01) continue;
          const A =
              Math.hypot(portal[q + 3], portal[q + 4], portal[q + 5]) *
              Math.hypot(portal[q + 6], portal[q + 7], portal[q + 8]),
            d = Math.sqrt(d2) + 1e-6,
            c2 = Math.abs(cx * portal[q + 9] + cy * portal[q + 10] + cz * portal[q + 11]) / d,
            f = (urge[p] * A * Math.min(1, c1 / d) * (c2 + 0.05)) / (d2 + A * 0.3) / PI;
          if (f < 0.0015) continue;
          let j;
          if (k < KP) j = k++;
          else {
            j = 0;
            for (let m = 1; m < KP; m++) if (pr[m] < pr[j]) j = m;
            if (pr[j] >= f) continue;
            sum -= pr[j];
          }
          sel[j] = q;
          pr[j] = f;
          sum += f;
        }
      const np2 = k && sum > 0.002 ? 18 : 0,
        nc = RAYS - np2,
        al = np2 / RAYS;
      let back = 0,
        close = 0;
      long = 0;
      for (let r = 0; r < RAYS; r++) {
        let dx, dy, dz, cos;
        if (r < nc) {
          const j = pass * nc + r + 1,
            e1 = (r1 + j * G1) % 1,
            e2 = (r2 + j * G2) % 1,
            rr = Math.sqrt(e1),
            f = 2 * PI * e2,
            p = rr * Math.cos(f),
            q = rr * Math.sin(f);
          cos = Math.sqrt(1 - e1);
          dx = ux * p + vx * q + nx * cos;
          dy = uy * p + vy * q + ny * cos;
          dz = uz * p + vz * q + nz * cos;
        } else {
          const j = pass * np2 + r - nc + 1,
            e1 = (r1 + j * G1) % 1,
            e2 = (r2 + j * G2) % 1;
          let e3 = ((r1 + r2 + j * H1) % 1) * sum,
            m = 0;
          while (m < k - 1 && e3 >= pr[m]) e3 -= pr[m++];
          const q = sel[m];
          dx = portal[q] + portal[q + 3] * e1 + portal[q + 6] * e2 - x;
          dy = portal[q + 1] + portal[q + 4] * e1 + portal[q + 7] * e2 - y;
          dz = portal[q + 2] + portal[q + 5] * e1 + portal[q + 8] * e2 - z;
          const l = 1 / (Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9);
          dx *= l;
          dy *= l;
          dz *= l;
          cos = dx * nx + dy * ny + dz * nz;
          if (cos <= 1e-4) {
            out[o + r] = 0x3fffff;
            continue;
          }
        }
        let W = 1;
        if (np2) {
          let pp = 0;
          for (let m = 0; m < k; m++) {
            const q = sel[m],
              cn = dx * portal[q + 9] + dy * portal[q + 10] + dz * portal[q + 11];
            if (cn < 1e-5 && cn > -1e-5) continue;
            const ox = portal[q] - x,
              oy = portal[q + 1] - y,
              oz = portal[q + 2] - z,
              t = (ox * portal[q + 9] + oy * portal[q + 10] + oz * portal[q + 11]) / cn;
            if (t <= 0) continue;
            const hx = dx * t - ox,
              hy = dy * t - oy,
              hz = dz * t - oz,
              uu = portal[q + 3] ** 2 + portal[q + 4] ** 2 + portal[q + 5] ** 2,
              vv = portal[q + 6] ** 2 + portal[q + 7] ** 2 + portal[q + 8] ** 2,
              a1 = (hx * portal[q + 3] + hy * portal[q + 4] + hz * portal[q + 5]) / uu,
              a2 = (hx * portal[q + 6] + hy * portal[q + 7] + hz * portal[q + 8]) / vv;
            if (a1 < 0 || a1 > 1 || a2 < 0 || a2 > 1) continue;
            pp += ((pr[m] / sum) * t * t) / (Math.abs(cn) * Math.sqrt(uu * vv));
          }
          const pc = cos / PI;
          W = pc / ((1 - al) * pc + al * pp);
        }
        let id;
        const hit = solid.cast(x, y, z, dx, dy, dz, 3000),
          t = hit ? solid.t : 3000;
        if (r < nc) {
          if (t < 0.25) close++;
          else if (t > 2.5) long++;
        }
        if (hit) {
          const T = solid.tri;
          if ((solid.det > 0 ? 1 : 0) !== S.front[T]) {
            if (r < nc) back++;
            id = 0x3fffff;
          } else {
            const c = S.chart[T],
              g = T * 6,
              v = S.uv,
              u = solid.u,
              w = solid.w,
              q = 1 - u - w;
            id =
              box[c * 3] +
              Math.round(v[g] * q + v[g + 2] * u + v[g + 4] * w) +
              box[c * 3 + 1] * Math.round(v[g + 1] * q + v[g + 3] * u + v[g + 5] * w);
          }
        } else id = dz > 0 ? D.n + skyBin(dx, dy, dz) : D.n + SKY[0] * SKY[1];
        const panes = id === 0x3fffff ? 0 : Math.min(3, glass.cast(x, y, z, dx, dy, dz, t, 2));
        out[o + r] =
          (id |
            (Math.min(255, Math.floor((W / WMAX) * 255 + ((r1 + r * H1) % 1))) << 22) |
            (panes << 30)) >>>
          0;
      }
      long /= nc;
      return close > nc * 0.8 ? Math.max(100, (back / nc) * 254) : (back / nc) * 254; // also in a thin gap, as behind a mattress: it is dark there, and that would creep out onto the wall
    };
    for (let i = from; i < to; i++) {
      const o = (i - from) * RAYS;
      if (!has[i]) {
        bad[i - from] = 255;
        continue;
      }
      let b = node(i, o);
      if (pass === 0 && b >= 40) {
        const s = this.better(i);
        if (s) {
          moveTo(D, i, s);
          b = node(i, o);
        }
      }
      bad[i - from] = b < 90 ? long * 80 : b;
      spot[i - from] = D.spot[i];
    } // under 90 = fine, and says how much of what it sees is further than 2 1/2 feet away, see `shut`
    return { out, bad, spot };
  }
}

// ---------- adding up the light
// The brightest surfaces that are not milky, put together by the thing they belong to: the round reflector of one can light is many small grids, which used to take all the places there are, and a chance ray into one left out lit up a whole drawer
function things({ part, P }, lit) {
  const all = [];
  for (const l of lit) {
    const at = [0, 1, 2].map(k => P[l.f * 3 + k]),
      t = all.find(t => t.part === part[l.c] && Math.hypot(...t.at.map((v, k) => v - at[k])) < 1.5);
    if (t) t.of.push(l);
    else all.push({ part: part[l.c], at, of: [l] });
  }
  for (const t of all) t.glare = t.of.reduce((s, l) => s + l.glare, 0);
  return all;
}
// What such a thing throws to and fro inside itself is known as well: in a chrome reflector that is as much again. An estimate without what stands in the way, such as the bulb. Chance rays add what is missing, but only a little of it (`known`): one of them must neither light up a surface nor, where the estimate is too high, blacken it
function echo({ P, N, area, rgb, has }, of) {
  const l = of.flatMap(({ c, f, e, B }) =>
      Array.from({ length: e - f }, (_, k) => ({ c, i: f + k, B, k: k * 3 })).filter(
        q => has[q.i] && area[q.i],
      ),
    ),
    first = l.map(q => [0, 1, 2].map(k => q.B[q.k + k])),
    share = l.map(a =>
      l.map(b => {
        const d = [0, 1, 2].map(k => P[b.i * 3 + k] - P[a.i * 3 + k]),
          far = Math.hypot(...d) || 1e-6,
          to = i => (d[0] * N[i * 3] + d[1] * N[i * 3 + 1] + d[2] * N[i * 3 + 2]) / far,
          x = to(a.i),
          y = -to(b.i);
        return x > 0 && y > 0 ? (x * y * area[b.i]) / (PI * far * far + area[b.i]) : 0;
      }),
    );
  let now = first;
  for (let round = 0; round < 8; round++)
    now = l.map((a, i) =>
      first[i].map(
        (v, k) => v + rgb[a.c * 3 + k] * share[i].reduce((s, g, j) => s + g * now[j][k], 0),
      ),
    );
  l.forEach((q, i) => q.B.set(now[i], q.k));
}

// The rules are written as generators that ask for the heavy steps by name (`yield ['sunTo', ...]`): here the processor answers them, in light-gpu.js the graphics chip does. So there is one set of rules for both
export const SUNS = [
  [0, 0],
  [0.25, -0.4],
  [-0.4, -0.2],
  [0.4, 0.3],
  [-0.2, 0.4],
];
export { moveTo };
export class Solver {
  drive(g) {
    let r = g.next();
    while (!r.done) r = g.next(this[r.value[0]](...r.value.slice(1)));
    return r.value;
  }
  solve(L, o) {
    return this.drive(this.solving(L, o));
  }
  picture() {
    return this.drive(this.painting());
  }
  constructor(D) {
    this.D = D;
    this.passes = [];
    const n = D.n,
      m = n + SKY[0] * SKY[1] + 1;
    this.E = new Float32Array(n * 3);
    this.S = new Float32Array(n * 3);
    this.B = new Float32Array(m * 3);
    this.bad = new Uint8Array(n);
    this.solid = new Rays(D.solid.v);
    this.glass = new Rays(D.glass);
    this.fill = [];
    this.on = [];
    this.Q = new Float32Array(n * 3);
  }
  add(pass, rays, bad, spot) {
    this.passes[pass] = rays;
    if (pass === 0) {
      spot?.forEach((s, i) => moveTo(this.D, i, s));
      this.bad = bad;
      this.lit = this.glowed = null;
      this.holes();
    }
  }
  holes() {
    // nodes inside a wall or behind a cupboard take their light from their neighbors, so nothing dark creeps out at the edges
    const { D, bad } = this,
      lone = [];
    for (let c = 0; c < D.box.length; c += 3)
      if (D.box[c + 1] * D.box[c + 2] === 1 && D.has[D.box[c]] && bad[D.box[c]] >= 90)
        lone.push(D.box[c]);
    for (let c = 0; c < D.box.length; c += 3) {
      const e = D.box[c] + D.box[c + 1] * D.box[c + 2];
      let any = false;
      for (let i = D.box[c]; i < e; i++) if (bad[i] < 90) any = true;
      if (!any) for (let i = D.box[c]; i < e; i++) if (bad[i] === 100) bad[i] = 0;
    } // a surface that is nothing but gap keeps its own light
    this.shut();
    const ok = Uint8Array.from(bad, b => (b < 90 ? 1 : 0)),
      F = [];
    for (let c = 0; c < D.box.length; c += 3) {
      const [f, nx, ny] = [D.box[c], D.box[c + 1], D.box[c + 2]];
      let left = [];
      for (let i = 0; i < nx * ny; i++) if (!ok[f + i]) left.push(i);
      while (left.length) {
        const now = [],
          rest = [];
        for (const i of left) {
          const x = i % nx,
            y = (i / nx) | 0,
            s = [];
          for (const [a, b] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ])
            if (x + a >= 0 && x + a < nx && y + b >= 0 && y + b < ny && ok[f + i + a + b * nx])
              s.push(f + i + a + b * nx);
          if (s.length) now.push([f + i, s]);
          else rest.push(i);
        }
        if (!now.length) break;
        for (const q of now) {
          ok[q[0]] = 1;
          F.push(q);
        }
        left = rest;
      }
    }
    this.fill = F;
    // a tiny face (or a cluster of them) whose only node is covered, as the foot of a door's turn is by its grip, takes the light of the nearest open node that faces about the same way
    if (!lone.length) return;
    const { P, N } = D,
      R = 0.5,
      cells = new Map(),
      cell = (i, a = 0, b = 0, c = 0) =>
        `${Math.floor(P[i * 3] / R) + a},${Math.floor(P[i * 3 + 1] / R) + b},${Math.floor(P[i * 3 + 2] / R) + c}`,
      covered = new Set(lone);
    for (let i = 0; i < D.n; i++)
      if (D.has[i] && bad[i] < 90 && !covered.has(i)) {
        const k = cell(i);
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push(i);
      }
    for (const i of lone) {
      let best = -1,
        bd = R * R;
      for (let a = -1; a < 2; a++)
        for (let b = -1; b < 2; b++)
          for (let c = -1; c < 2; c++)
            for (const j of cells.get(cell(i, a, b, c)) || []) {
              if (
                N[i * 3] * N[j * 3] + N[i * 3 + 1] * N[j * 3 + 1] + N[i * 3 + 2] * N[j * 3 + 2] <
                0.6
              )
                continue;
              const d =
                (P[i * 3] - P[j * 3]) ** 2 +
                (P[i * 3 + 1] - P[j * 3 + 1]) ** 2 +
                (P[i * 3 + 2] - P[j * 3 + 2]) ** 2;
              if (d < bd) {
                bd = d;
                best = j;
              }
            }
      if (best >= 0) F.push([i, [best]]);
    }
  }
  // A wall that runs on above a ceiling has nodes in the dark space over it, and that dark would come down into the room along its top. So each grid is split where something solid cuts it, and a part that sees little further than its own nook takes the light of the open part
  shut() {
    const { D, bad } = this,
      { P, N, box } = D;
    for (let c = 0; c < box.length; c += 3) {
      const f = box[c],
        nx = box[c + 1],
        ny = box[c + 2],
        n = nx * ny;
      if (n < 4) continue;
      let low = false,
        high = false;
      for (let i = f; i < f + n; i++)
        if (bad[i] < 10) low = true;
        else if (bad[i] < 90 && bad[i] > 20) high = true;
      if (!low || !high) continue;
      const seen = new Uint8Array(n),
        parts = [];
      for (let s = 0; s < n; s++) {
        if (seen[s] || bad[f + s] >= 90) continue;
        const part = [s];
        let sum = 0;
        seen[s] = 1;
        for (const i of part) {
          sum += bad[f + i];
          const x = i % nx,
            y = (i / nx) | 0;
          for (const [a, b] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            if (x + a < 0 || x + a >= nx || y + b < 0 || y + b >= ny) continue;
            const j = i + a + b * nx;
            if (seen[j] || bad[f + j] >= 90) continue;
            const p = (f + i) * 3,
              q = (f + j) * 3,
              A = [0, 1, 2].map(k => P[p + k] + N[p + k] * 0.03),
              d = [0, 1, 2].map(k => P[q + k] + N[q + k] * 0.03 - A[k]),
              l = Math.hypot(...d) || 1e-6;
            if (this.solid.cast(...A, d[0] / l, d[1] / l, d[2] / l, l, 1)) continue;
            seen[j] = 1;
            part.push(j);
          }
        }
        parts.push([part, sum / part.length]);
      }
      if (parts.some(q => q[1] > 20))
        for (const [part, far] of parts) if (far < 10) for (const i of part) bad[f + i] = 100;
    }
  }
  patch(A) {
    for (const [i, s] of this.fill)
      for (let k = 0; k < 3; k++) {
        let v = 0;
        for (const j of s) v += A[j * 3 + k];
        A[i * 3 + k] = v / s.length;
      }
  }
  *sunlight(L, samples) {
    // direct sun on every node, only to know what it bounces; the picture itself draws the sun with sharp shadows
    const { S } = this;
    S.fill(0);
    if (!(L.sun[0] > 0)) return;
    const F = yield ['sunTo', L.dir, samples];
    for (let i = 0; i < F.length; i++)
      if (F[i]) for (let k = 0; k < 3; k++) S[i * 3 + k] = L.sun[k] * F[i];
    this.patch(S);
  }
  /** @returns {any} on the chip (light-gpu.js) a promise */
  sunTo([x, y, z], samples) {
    // for each node: how much of the sun reaches it
    const { D } = this,
      { P, N, U, V } = D,
      F = new Float32Array(D.n);
    for (let i = 0; i < D.n; i++) {
      if (this.bad[i] >= 90) continue;
      const c = N[i * 3] * x + N[i * 3 + 1] * y + N[i * 3 + 2] * z;
      if (c <= 0) continue;
      let v = 0;
      for (let s = 0; s < samples; s++) {
        const [a, b] = SUNS[s],
          p = [0, 1, 2].map(k => P[i * 3 + k] + U[i * 3 + k] * a + V[i * 3 + k] * b);
        if (!this.solid.cast(p[0], p[1], p[2], x, y, z, 3000, 1))
          v += 0.94 ** this.glass.cast(p[0], p[1], p[2], x, y, z, 3000, 2);
      }
      F[i] = (c * v) / samples;
    }
    return F;
  }
  // light straight from the lamps, worked out from their shape rather than found by chance, so it is free of speckle. Once per lamp: switching only adds up again
  *lamplight() {
    const { D, Q } = this,
      n = D.n,
      m = (D.lamps?.length || 0) / LAMP;
    Q.fill(0);
    this.own = null;
    this.known = [];
    if (!m) return;
    this.lit ||= [];
    for (let l = 0; l < m; l++) {
      if (!this.on[l]) continue;
      const rgb = D.lamps
          .subarray(l * LAMP + 5, l * LAMP + 8)
          .map(
            (v, k) => v * (this.on[l][k] ?? this.on[l]),
          ) /* on: how bright, 1 = as in the code, 0 = off; or three numbers, for a lamp in another color */,
        beam = D.lamps.subarray(l * LAMP + 8, l * LAMP + 11).some(v => v),
        F = (this.lit[l] ||= yield ['lampTo', l]);
      const into = beam ? this.S : Q;
      for (let i = 0; i < n; i++)
        if (F[i]) for (let k = 0; k < 3; k++) into[i * 3 + k] += F[i] * rgb[k];
      if (beam) this.patch(this.S);
    } // a spotlight is a live light with sharp shadows, as the sun is: only what it bounces belongs in the grids
    this.patch(Q);
    yield* this.milk();
  }
  /** @returns {any} on the chip (light-gpu.js) a promise */
  lampTo(l) {
    // for each node: how much of this lamp it sees
    const { D } = this,
      { P, N, U, V, has } = D,
      n = D.n,
      F = new Float32Array(n),
      [cx, cy, cz, r, h, , , , ax, ay, az, c0, c1] = D.lamps.subarray(l * LAMP, l * LAMP + LAMP),
      beam = !!(ax || ay || az);
    for (let i = 0; i < n; i++) {
      if (!has[i] || this.bad[i] >= 90) continue;
      const px = P[i * 3],
        py = P[i * 3 + 1],
        pz = P[i * 3 + 2],
        wide = Math.max(
          Math.hypot(U[i * 3], U[i * 3 + 1], U[i * 3 + 2]),
          Math.hypot(V[i * 3], V[i * 3 + 1], V[i * 3 + 2]),
        ),
        gap = Math.hypot(cx - px, cy - py, cz - pz),
        M = wide > 0.15 && gap < 5 * wide ? 25 : 1;
      let sum = 0,
        used = 0;
      // close to a lamp the edge of its light is sharper than the nodes are apart: such a node takes the average over its own cell, or the light would end in squares. Places cut off from the node, as below a shelf, do not count
      for (let c = 0; c < M; c++) {
        const e = M > 1 ? ((c % 5) - 2) / 5 : 0,
          f = M > 1 ? (((c / 5) | 0) - 2) / 5 : 0,
          x = px + U[i * 3] * e + V[i * 3] * f,
          y = py + U[i * 3 + 1] * e + V[i * 3 + 1] * f,
          z = pz + U[i * 3 + 2] * e + V[i * 3 + 2] * f;
        if (e || f) {
          const X = x - px,
            Y = y - py,
            Z = z - pz,
            L = Math.hypot(X, Y, Z);
          if (this.solid.cast(px, py, pz, X / L, Y / L, Z / L, L, 1)) continue;
        }
        used++;
        const K = M > 1 ? 12 : 32,
          nx = N[i * 3],
          ny = N[i * 3 + 1],
          nz = N[i * 3 + 2],
          dx = cx - x,
          dy = cy - y,
          dz = cz - z,
          d2 = dx * dx + dy * dy + dz * dz,
          d = Math.sqrt(d2);
        if (dx * nx + dy * ny + dz * nz < -r) continue;
        let cone = 1;
        if (beam) {
          const q = Math.max(0, Math.min(1, (-(dx * ax + dy * ay + dz * az) / d - c0) / (c1 - c0)));
          cone = q * q * (3 - 2 * q);
          if (!cone) continue;
        }
        const A = PI * r * Math.sqrt((r * r * dz * dz + h * h * (dx * dx + dy * dy)) / d2);
        if (A / d2 < 2e-5) continue;
        // seen from here the lamp is a disc once it is stretched into a ball: spread the rays over that
        const a = [dx / r, dy / r, dz / h],
          al = Math.hypot(...a),
          w = a.map(v => v / al),
          u = unit(Math.abs(w[2]) > 0.9 ? cross(w, [1, 0, 0]) : cross(w, [0, 0, 1])),
          v = cross(w, u);
        let s = 0;
        const turn = (((i + c * 0.618) * 0.7548776662466927) % 1) * 2 * PI;
        for (let k = 0; k < K; k++) {
          const q = Math.sqrt((k + 0.5) / K) * 0.97,
            t = k * 2.399963 + turn,
            c = q * Math.cos(t),
            e = q * Math.sin(t);
          let X = dx + (u[0] * c + v[0] * e) * r,
            Y = dy + (u[1] * c + v[1] * e) * r,
            Z = dz + (u[2] * c + v[2] * e) * h;
          const L = Math.hypot(X, Y, Z);
          X /= L;
          Y /= L;
          Z /= L;
          const cos = X * nx + Y * ny + Z * nz;
          if (cos <= 0) continue; // as far as the lamp's own skin
          const ex = X / r,
            ey = Y / r,
            ez = Z / h,
            aa = ex * ex + ey * ey + ez * ez,
            bb = ex * a[0] + ey * a[1] + ez * a[2],
            cc = al * al - 1,
            far = (bb - Math.sqrt(Math.max(0, bb * bb - aa * cc))) / aa - 0.012;
          if (far > 0 && this.solid.cast(x, y, z, X, Y, Z, far, 1)) continue;
          s += cos * (far > 0 ? 0.94 ** this.glass.cast(x, y, z, X, Y, Z, far, 2) : 1);
        }
        sum += (((cone * s) / K) * A) / d2;
      }
      F[i] = used ? sum / used : 0;
    }
    return F;
  }
  // A milky pane with a lamp behind it is a lamp itself: the light that comes through is known, so it is sent on from the pane to every node that sees it, instead of waiting for chance rays to find the pane. Those rays then no longer count that part (`own`)
  *milk() {
    const { D, Q } = this,
      { P, N, has, area, twin, pass, rgb, box } = D,
      n = D.n,
      Q0 = Q.slice(),
      on = this.on.map(String).join(),
      lum = (a, i) => a[i] * 0.21 + a[i + 1] * 0.72 + a[i + 2] * 0.07;
    let lit = [];
    for (const c of D.milky) {
      const f = box[c * 3],
        e = f + box[c * 3 + 1] * box[c * 3 + 2],
        B = new Float32Array((e - f) * 3);
      let flux = 0;
      for (let i = f; i < e; i++) {
        if (!has[i] || this.bad[i] >= 90) continue;
        for (let k = 0; k < 3; k++)
          B[(i - f) * 3 + k] =
            rgb[c * 3 + k] * (Q0[i * 3 + k] + (twin[i] >= 0 ? pass[i] * Q0[twin[i] * 3 + k] : 0));
        flux += lum(B, (i - f) * 3) * area[i];
      }
      let size = 0;
      for (let i = f; i < e; i++) size += area[i];
      if (flux > 0.005)
        lit.push({
          c,
          f,
          e,
          B,
          flux,
          glare: (flux * flux) / (size || 1),
          milky: pass[f] > 0 || twin[f] >= 0,
        });
    }
    // the milky ones, and the few that glare most, such as the channel of a light strip: a chance ray that hits one of those leaves a bright spot
    const most = Math.max(0, ...lit.filter(l => l.milky).map(l => l.flux)),
      hot = things(
        D,
        lit.filter(l => !l.milky && l.glare > 0.01),
      )
        .sort((a, b) => b.glare - a.glare)
        .slice(0, 5);
    for (const t of hot)
      // every one of its nodes with every other: only for small things
      if (t.of.length > 1 && t.of.reduce((s, l) => s + l.e - l.f, 0) < 400) {
        echo(D, t.of);
        for (const { f, e } of t.of) this.known.push([f, e]);
      }
    lit = [
      ...lit.filter(l => l.milky && l.flux > 0.02 && l.flux > most * 0.03).map(l => ({ of: [l] })),
      ...hot,
    ];
    if (!lit.length) return;
    this.glowed ||= new Map();
    this.own = new Float32Array(n * 3);
    for (const { of } of lit) {
      for (const { f, B } of of) this.own.set(B, f * 3);
      const key = `${of.map(l => l.c)} ${on}`;
      let F = this.glowed.get(key);
      if (!F) {
        if (this.glowed.size > 30) this.glowed.clear();
        // the pane as a few patches for what is far off, as single nodes for what is close: [middle, summed direction, light, size]
        const patches = ({ c, f, e, B }, most) => {
          const nx = box[c * 3 + 1],
            ny = box[c * 3 + 2],
            kx = Math.min(most, nx),
            ky = Math.min(most, ny),
            g = Array.from({ length: kx * ky }, () => [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
          for (let i = f; i < e; i++) {
            const q = (i - f) * 3,
              w = lum(B, q) * area[i];
            if (!w) continue;
            const o =
              g[
                Math.min(kx - 1, ((((i - f) % nx) * kx) / nx) | 0) +
                  kx * Math.min(ky - 1, (((((i - f) / nx) | 0) * ky) / ny) | 0)
              ];
            for (let k = 0; k < 3; k++) {
              o[k] += P[i * 3 + k] * w;
              o[3 + k] += N[i * 3 + k] * w;
              o[6 + k] += B[q + k] * area[i];
            }
            o[9] += area[i];
            o[10] += w;
          }
          return g
            .filter(o => o[10])
            .map(o => {
              for (let k = 0; k < 6; k++) o[k] /= o[10];
              return o;
            });
        };
        const far = of.flatMap(l => patches(l, of.length > 2 ? 1 : 4)),
          close = of.flatMap(l => patches(l, 1e9)),
          mid = [0, 1, 2].map(
            k => far.reduce((s, o) => s + o[k] * o[10], 0) / far.reduce((s, o) => s + o[10], 0),
          ),
          R = Math.max(...close.map(o => Math.hypot(o[0] - mid[0], o[1] - mid[1], o[2] - mid[2])));
        this.glowed.set(key, (F = yield ['paneTo', far, close, mid, 2.5 * R]));
      }
      for (let i = 0; i < Q.length; i++) Q[i] += F[i];
    }
    this.patch(Q);
  }
  /** @returns {any} on the chip (light-gpu.js) a promise */
  paneTo(far, close, mid, reach) {
    const { D } = this,
      { P, N, has } = D,
      n = D.n,
      F = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      if (!has[i] || this.bad[i] >= 90) continue;
      const x = P[i * 3],
        y = P[i * 3 + 1],
        z = P[i * 3 + 2],
        ax = N[i * 3],
        ay = N[i * 3 + 1],
        az = N[i * 3 + 2];
      for (const o of Math.hypot(x - mid[0], y - mid[1], z - mid[2]) < reach ? close : far) {
        let dx = o[0] - x,
          dy = o[1] - y,
          dz = o[2] - z;
        const d2 = dx * dx + dy * dy + dz * dz,
          d = Math.sqrt(d2) || 1e-6;
        dx /= d;
        dy /= d;
        dz /= d;
        const a = dx * ax + dy * ay + dz * az;
        if (a <= 0) continue;
        const b = -(dx * o[3] + dy * o[4] + dz * o[5]);
        if (b <= 0) continue;
        const g = (a * b) / (PI * d2 + o[9]);
        if (g * o[10] < 1.5e-5) continue;
        if (d > 0.03 && this.solid.cast(x, y, z, dx, dy, dz, d - 0.02, 1)) continue;
        const t = g * 0.94 ** this.glass.cast(x, y, z, dx, dy, dz, d, 2);
        for (let k = 0; k < 3; k++) F[i * 3 + k] += o[6 + k] * t;
      }
    }
    return F;
  }
  gatherTo(list, E) {
    // what each node gets from what its rays hit
    const { B, D } = this,
      n = D.n,
      G = [1, 0.94, 0.94 ** 2, 0.94 ** 3],
      m = list.length * RAYS,
      wt = Float32Array.from(
        { length: 1024 },
        (_, i) => (((i & 255) / 255) * WMAX * G[i >> 8]) / m,
      );
    for (let i = 0; i < n; i++) {
      let r = 0,
        g = 0,
        b = 0;
      if (this.bad[i] < 90)
        for (let p = 0; p < list.length; p++) {
          const R = this.passes[list[p]];
          for (let k = i * RAYS, e = k + RAYS; k < e; k++) {
            const h = R[k],
              j = h & 0x3fffff;
            if (j === 0x3fffff) continue;
            const w = wt[h >>> 22],
              q = j * 3;
            r += B[q] * w;
            g += B[q + 1] * w;
            b += B[q + 2] * w;
          }
        }
      E[i * 3] = r;
      E[i * 3 + 1] = g;
      E[i * 3 + 2] = b;
    }
  }
  *solving(L, { samples = 4, bounces = 7 } = {}) {
    const { D, B, S } = this,
      E = this.E,
      n = D.n,
      sky = SKY[0] * SKY[1],
      ps = [...this.passes.keys()].filter(p => this.passes[p]),
      gather = function* (list, E) {
        yield ['gatherTo', list, E];
        this.patch(E);
      }.bind(this);
    let up = [0, 0, 0];
    for (let i = 0; i < sky; i++) {
      const d = skyDir(i),
        c = L.sky(d);
      for (let k = 0; k < 3; k++) {
        B[(n + i) * 3 + k] = c[k] * PI;
        up[k] += (c[k] * d[2] * 2 * PI) / sky;
      }
    }
    for (let k = 0; k < 3; k++)
      B[(n + sky) * 3 + k] = [0.2, 0.23, 0.13][k] * (up[k] + L.sun[k] * Math.max(0, L.dir[2]));
    yield* this.sunlight(L, samples);
    yield* this.lamplight();
    const { Q } = this,
      out = () => {
        for (let c = 0; c < D.box.length / 3; c++)
          for (let i = D.box[c * 3], e = i + D.box[c * 3 + 1] * D.box[c * 3 + 2]; i < e; i++)
            for (let k = 0; k < 3; k++)
              B[i * 3 + k] =
                D.rgb[c * 3 + k] * (E[i * 3 + k] + S[i * 3 + k] + Q[i * 3 + k]) +
                D.glow[c * 3 + k] * PI;
        for (let i = 0; i < n; i++)
          if (D.twin[i] >= 0)
            for (let k = 0; k < 3; k++) {
              const j = D.twin[i] * 3 + k;
              B[i * 3 + k] += D.rgb[D.chart[i] * 3 + k] * D.pass[i] * (E[j] + S[j] + Q[j]);
            }
        if (this.own) {
          for (let i = 0; i < n * 3; i++) B[i] -= this.own[i];
          for (const [f, e] of this.known)
            for (let i = f * 3; i < e * 3; i++)
              B[i] = Math.max(0, Math.min(B[i], Math.max(0.3, 0.1 * this.own[i])));
        }
      };
    // Each bounce uses only one pass of rays, and a stray ray in it can make a node several times too bright. In a corner two nodes face each other an inch apart and pass that on, and as both halves of the sum below start from it, `err` does not see it: a light spot. So the last bounces are averaged, and a node that still outshines all its neighbors is drawn in
    const last = Math.min(4, (bounces + 1) >> 1),
      M = new Float32Array(n * 3);
    for (let b = 0; b < bounces; b++) {
      out();
      yield* gather([ps[b % ps.length]], E);
      if (b >= bounces - last) for (let i = 0; i < n * 3; i++) M[i] += E[i] / last;
    }
    E.set(M);
    this.calm(E);
    out();
    const A = ps.filter((_, i) => !(i % 2)),
      Z = ps.filter((_, i) => i % 2);
    yield* gather(A, E);
    this.err = null;
    if (Z.length) {
      const F = new Float32Array(n * 3),
        q = A.length / ps.length;
      yield* gather(Z, F);
      this.err = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const j = i * 3;
        this.err[i] = Math.abs(E[j] + E[j + 1] + E[j + 2] - F[j] - F[j + 1] - F[j + 2]) / 2;
        for (let k = 0; k < 3; k++) E[j + k] = E[j + k] * q + F[j + k] * (1 - q);
      }
    }
    return E;
  }
  calm(E) {
    // bounced light has no peak of a single node (sun and lamps are not in here): one over 1.5 times its brightest neighbor comes down to that
    const { bad } = this,
      O = E.slice(),
      lum = i => O[i * 3] + O[i * 3 + 1] + O[i * 3 + 2];
    this.each((i, x, y, nx, ny) => {
      if (bad[i] >= 90) return;
      let top = 0,
        m = 0;
      for (let Y = Math.max(0, y - 1); Y <= Math.min(ny - 1, y + 1); Y++)
        for (let X = Math.max(0, x - 1); X <= Math.min(nx - 1, x + 1); X++) {
          const j = i + (Y - y) * nx + X - x;
          if (j === i || bad[j] >= 90) continue;
          top = Math.max(top, lum(j));
          m++;
        }
      const v = lum(i);
      if (m > 2 && v > 1.5 * top) for (let c = 0; c < 3; c++) E[i * 3 + c] *= (1.5 * top) / v;
    });
    this.patch(E);
  }
  // Blur inside each grid until leftover noise is gone, but not across real changes of light. Two halves of the rays were added up apart:
  // where they disagree is noise, so neighbors that differ by more than that are left alone. Each blur fits a slope, not only an average:
  // averages flatten light that fades across a wall, most of all at its ends, and then two walls that meet differ at the seam.
  *smooth() {
    const { D, bad } = this;
    let A = this.E,
      V = new Float32Array(D.n);
    const each = f => this.each(f);
    each((i, x, y, nx, ny) => {
      let s = 0,
        w = 0;
      if (this.err)
        for (let Y = Math.max(0, y - 3); Y <= Math.min(ny - 1, y + 3); Y++)
          for (let X = Math.max(0, x - 3); X <= Math.min(nx - 1, x + 3); X++) {
            s += this.err[i + (Y - y) * nx + X - x];
            w++;
          }
      const l = A[i * 3] + A[i * 3 + 1] + A[i * 3 + 2];
      V[i] = this.err ? Math.max((s / w) * 2.1, this.err[i]) : l * 0.25;
    });
    // first, single nodes that stand out from everything around them are drawn in, as far as the noise allows (one twice as bright as all around it fully: bounced light is never that sharp): the blur would take them for real and leave a blotch
    {
      const O = A.slice(),
        l = [];
      each((i, x, y, nx, ny) => {
        if (bad[i] >= 90) return;
        l.length = 0;
        for (let Y = Math.max(0, y - 1); Y <= Math.min(ny - 1, y + 1); Y++)
          for (let X = Math.max(0, x - 1); X <= Math.min(nx - 1, x + 1); X++) {
            const j = i + (Y - y) * nx + X - x;
            if (j !== i && bad[j] < 90) l.push(A[j * 3] + A[j * 3 + 1] + A[j * 3 + 2]);
          }
        if (l.length < 3) return;
        l.sort((a, b) => a - b);
        const k = l.length > 5 ? 1 : 0,
          v = A[i * 3] + A[i * 3 + 1] + A[i * 3 + 2],
          top = l[l.length - 1],
          g = v > 2 * top ? 1e9 : 1.5 * V[i],
          to = v + clamp(clamp(v, l[k], l[l.length - 1 - k]) - v, -g, g);
        if (v > 0 && to !== v) for (let c = 0; c < 3; c++) O[i * 3 + c] *= to / v;
      });
      A = O;
    }
    for (let pass = 0; pass < 4; pass++) {
      A = yield ['blurTo', A, V, pass];
      this.patch(A);
    }
    // a surface that goes all the way around (a basin, a pipe) meets itself: both ends are drawn to their middle, fading over a few nodes, or a line shows there
    const { P, N } = D,
      gap = (a, b) =>
        Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
    each((i, x, y, nx) => {
      if (x || nx < 6) return;
      const j = i + nx - 1;
      if (
        bad[i] >= 90 ||
        bad[j] >= 90 ||
        gap(i, j) > 1.5 * gap(i, i + 1) ||
        N[i * 3] * N[j * 3] + N[i * 3 + 1] * N[j * 3 + 1] + N[i * 3 + 2] * N[j * 3 + 2] < 0.8
      )
        return;
      const m = Math.min(4, nx >> 2);
      for (let c = 0; c < 3; c++) {
        const d = A[i * 3 + c] - A[j * 3 + c];
        for (let k = 0; k < m; k++) {
          const w = d * 0.5 * (1 - k / m),
            a = (i + k) * 3 + c,
            b = (j - k) * 3 + c;
          A[a] = Math.max(0, A[a] - w);
          A[b] = Math.max(0, A[b] + w);
        }
      }
    });
    return A;
  }
  /** @returns {any} on the chip (light-gpu.js) a promise */
  blurTo(A, V, pass) {
    const { D, bad } = this,
      step = 1 << pass,
      damp = [1.1, 0.65, 0.4, 0.4][pass],
      O = new Float32Array(A.length);
    const near = new Float64Array(100),
      fine = (i, nx, ny) =>
        nx > 20 && ny > 20 && Math.hypot(D.U[i * 3], D.U[i * 3 + 1], D.U[i * 3 + 2]) < 0.45; // big surfaces with close nodes, as beside a lamp: a wider round and a looser limit for them, to even out as many feet as elsewhere (the lamp's own light is not in here, so its edge stays)
    this.each((i, x, y, nx, ny) => {
      const q = i * 3;
      if (bad[i] >= 90) return;
      if (pass === 3 && !fine(i, nx, ny)) {
        O[q] = A[q];
        O[q + 1] = A[q + 1];
        O[q + 2] = A[q + 2];
        return;
      }
      const l = A[q] + A[q + 1] + A[q + 2],
        even = fine(i, nx, ny) ? 2.5 : 1,
        lim = even * (damp * V[i] + 0.02 * l) + 1e-5;
      let W = 0,
        sx = 0,
        sy = 0,
        xx = 0,
        xy = 0,
        yy = 0,
        m = 0;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const X = x + dx * step,
            Y = y + dy * step;
          if (X < 0 || Y < 0 || X >= nx || Y >= ny) continue;
          const at = i + dy * step * nx + dx * step,
            j = at * 3;
          if (bad[at] >= 90) continue;
          const e = (A[j] + A[j + 1] + A[j + 2] - l) / lim,
            w = Math.exp(-(dx * dx + dy * dy) * 0.3 - e * e);
          W += w;
          sx += w * dx;
          sy += w * dy;
          xx += w * dx * dx;
          xy += w * dx * dy;
          yy += w * dy * dy;
          near[m++] = j;
          near[m++] = w;
          near[m++] = dx;
          near[m++] = dy;
        }
      const det = xx * yy - xy * xy;
      let a = 0,
        b = 0,
        r = 0,
        g = 0,
        u = 0;
      if (det > 1e-4 * W * W) {
        a = (sx * yy - sy * xy) / det;
        b = (sy * xx - sx * xy) / det;
      } else if (xx > 0.01 * W) a = sx / xx;
      else if (yy > 0.01 * W) b = sy / yy;
      const T = W - a * sx - b * sy;
      for (let k = 0; k < m; k += 4) {
        const j = near[k],
          w = near[k + 1] * (1 - a * near[k + 2] - b * near[k + 3]);
        r += A[j] * w;
        g += A[j + 1] * w;
        u += A[j + 2] * w;
      }
      if (T > 0.02 * W) {
        O[q] = Math.max(0, r / T);
        O[q + 1] = Math.max(0, g / T);
        O[q + 2] = Math.max(0, u / T);
      } else {
        O[q] = A[q];
        O[q + 1] = A[q + 1];
        O[q + 2] = A[q + 2];
      }
    });
    return O;
  }
  each(f) {
    const { D } = this;
    for (let c = 0; c < D.box.length; c += 3)
      for (let y = 0, i = D.box[c]; y < D.box[c + 2]; y++)
        for (let x = 0; x < D.box[c + 1]; x++, i++) f(i, x, y, D.box[c + 1], D.box[c + 2]);
  }
  *painting() {
    // the grids as one half-float picture
    const { D, S } = this,
      E = yield* this.smooth();
    for (let i = 0; i < E.length; i++) E[i] += this.Q[i];
    const G = E.slice();
    for (let i = 0; i < D.n; i++)
      if (D.twin[i] >= 0)
        for (let k = 0; k < 3; k++) {
          const j = D.twin[i] * 3 + k;
          E[i * 3 + k] += D.pass[i] * (G[j] + S[j]);
        }
    const img = new Uint16Array(D.width * D.height * 4),
      f = new Float32Array(1),
      u = new Uint32Array(f.buffer),
      half = v => {
        if (v < 6.2e-5) return 0;
        f[0] = Math.min(v, 60000);
        return (u[0] >>> 13) - 0x1c000;
      };
    for (let i = 0; i < D.n; i++) {
      if (D.px[i] === NOWHERE) continue;
      const o = D.px[i] * 4;
      for (let k = 0; k < 3; k++) img[o + k] = half(E[i * 3 + k]);
      img[o + 3] = 0x3c00;
    }
    return img;
  }
}
