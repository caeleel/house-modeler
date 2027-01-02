// Trees grown from a few numbers: branches reach for points spread through the crown, then leaf sprays fill it. Same numbers, same tree. Feet, z up, trunk at 0,0,0.
// Shapes and settings: kinds.js
import { KINDS } from './kinds.js';
import { hedge, leafy, hands, carpet, cactus } from './low-plants.js';
import { add, len, unit, cross, dot, hits, quad } from './plant-pieces.js';

// how full crowns are, against leaves covering everything
const THIN = 0.7;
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
