// Cloth and cane
import { ccw, rect } from './geom.js';
import { here, add } from './begin.js';

/** @param {import('./steps.d.ts').Shapes} b */
export function soft(b) {
  const { need, part, kit, world, owner, bump } = b;
  // cloth and other soft shapes: grid = [across, along, points as x, y, z after each other], seen from the side where across x along points at you (flip: the other).
  // around: the first and last point of each row are the same. The soft light takes a smoothed copy (flat) with one grid along the cloth (weave: number of the sheet, feet across, feet along); shade darkens the folds it is too coarse to see
  // light: points of a plainer shape on the same grid for the soft light to use, when the folds are too deep to smooth away, as between stacked towels
  // (cloth keeps to itself: its light data runs point by point, so no other piece of the same material may join in)
  kit.cloth = (/** @type {any} */ o) => {
    const w = owner(o, 'cloth'),
      [nx, ny, Q] = need(o.grid, 'cloth: grid'),
      p = part(w, o.mat || 'white linen', null, 'cloth'),
      flat = (p.flat ||= { pos: [], nor: [] }),
      shade = (p.shade ||= []),
      weave = (p.weave ||= []),
      sheet = weave.length ? weave.at(-3) + 1 : 0,
      n = nx * ny,
      s = o.flip ? -1 : 1,
      W = o.around;
    if (Q.length !== n * 3)
      throw new Error(`cloth: ${n} points expected, not ${Q.length / 3} (${here()})`);
    if (o.uv && o.uv.length !== n * 2)
      throw new Error(`cloth: uv needs ${n * 2} numbers, not ${o.uv.length} (${here()})`);
    let P = new Float64Array(n * 3);
    for (let k = 0; k < n; k++) P.set(world([Q[k * 3], Q[k * 3 + 1], Q[k * 3 + 2]]), k * 3);
    const at = (i, j) =>
        (j < 0 ? 0 : j >= ny ? ny - 1 : j) * nx +
        (W ? (i + nx - 1) % (nx - 1) : i < 0 ? 0 : i >= nx ? nx - 1 : i),
      normals = P => {
        const N = new Float64Array(n * 3);
        for (let j = 0; j < ny; j++)
          for (let i = 0; i < nx; i++) {
            const [a, b, c, d] = [
                at(i - 1, j) * 3,
                at(i + 1, j) * 3,
                at(i, j - 1) * 3,
                at(i, j + 1) * 3,
              ],
              u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]],
              v = [P[d] - P[c], P[d + 1] - P[c + 1], P[d + 2] - P[c + 2]],
              x = u[1] * v[2] - u[2] * v[1],
              y = u[2] * v[0] - u[0] * v[2],
              z = u[0] * v[1] - u[1] * v[0],
              l = Math.hypot(x, y, z) * s || 1,
              k = (j * nx + i) * 3;
            if (l === 1 && !x && !y && !z) N[k + 2] = 1;
            else {
              N[k] = x / l;
              N[k + 1] = y / l;
              N[k + 2] = z / l;
            }
          }
        return N;
      };
    const blur = (P, times) => {
      for (let t = 0; t < times; t++) {
        const R = new Float64Array(n * 3);
        for (let j = 0; j < ny; j++)
          for (let i = 0; i < nx; i++) {
            const k = (j * nx + i) * 3,
              e = !W && (i === 0 || i === nx - 1),
              f = j === 0 || j === ny - 1,
              l = e ? 0 : at(i - 1, j) * 3,
              r = e ? 0 : at(i + 1, j) * 3,
              d = f ? 0 : at(i, j - 1) * 3,
              u = f ? 0 : at(i, j + 1) * 3,
              m = 5 - (e ? 2 : 0) - (f ? 2 : 0);
            for (let c = 0; c < 3; c++) {
              let a = P[k + c];
              if (!e) a = a + P[l + c] + P[r + c];
              if (!f) a = a + P[d + c] + P[u + c];
              R[k + c] = a / m;
            }
          }
        P = R;
      }
      /* plain sums: this runs a dozen times over every point of every cushion */ return P;
    };
    const N = normals(P),
      B = o.smooth === false ? [] : [blur(P, 2), blur(P, 10)],
      S = o.light
        ? Float64Array.from(
            Array.from({ length: n }, (_, k) => world(o.light.slice(k * 3, k * 3 + 3))).flat(),
          )
        : o.smooth === false
          ? P
          : blur(P, 4),
      NS = o.smooth === false && !o.light ? N : normals(S),
      first = p.pos.length / 3;
    const run = (m, at) => {
        let l = 0;
        return Array.from({ length: m }, (_, i) => {
          if (i) {
            const a = at(i - 1) * 3,
              b = at(i) * 3;
            l += Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]);
          }
          return l;
        });
      },
      ax = run(nx, i => (ny >> 1) * nx + i),
      ay = run(ny, j => j * nx + (nx >> 1));
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const k = (j * nx + i) * 3,
          a = [N[k], N[k + 1], N[k + 2]],
          deep =
            B.reduce(
              (t, b, q) =>
                t +
                ((b[k] - P[k]) * a[0] +
                  (b[k + 1] - P[k + 1]) * a[1] +
                  (b[k + 2] - P[k + 2]) * a[2]) *
                  [14, 5][q],
              0,
            ) * (o.crease ?? 1);
        p.pos.push(P[k], P[k + 1], P[k + 2]);
        p.nor.push(...a);
        if (o.uv) p.uv.push(o.uv[(j * nx + i) * 2], o.uv[(j * nx + i) * 2 + 1]);
        else p.uv.push(ax[i], ay[j]);
        flat.pos.push(S[k], S[k + 1], S[k + 2]);
        flat.nor.push(NS[k], NS[k + 1], NS[k + 2]);
        weave.push(sheet, ax[i], ay[j]);
        shade.push(
          (o.shade?.[j * nx + i] ?? 1) *
            (o.smooth === false
              ? 1
              : Math.max(
                  o.crease > 1 ? 0.3 : 0.5,
                  Math.min(
                    1.06,
                    1 - Math.max(-0.05, deep) + 0.3 * (a[2] - NS[k + 2]) + 0.1 * (a[0] - NS[k]),
                  ),
                )),
        );
      }
    const quad = (a, b, c, d) => {
      if (s > 0) p.idx.push(a, b, c, a, c, d);
      else p.idx.push(a, c, b, a, d, c);
    };
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const a = first + j * nx + i;
        quad(a, a + 1, a + nx + 1, a + nx);
      }
    if (o.solid) {
      const r = [0, 1, 2].map(c => {
        let a = 1e9,
          b = -1e9;
        for (let k = c; k < Q.length; k += 3) {
          a = Math.min(a, Q[k]);
          b = Math.max(b, Q[k]);
        }
        return [a, b];
      });
      bump(o, rect([r[0][0], r[1][0], r[0][1], r[1][1]]), r[2]);
    }
  };
  // woven cane with real holes: strands in six directions, as on a chair, cut to `outline` (convex, in the sheet's own flat coordinates [s, t]) and laid on the surface `at(s, t)` = [x, y, z].
  // hole = distance between holes; bend = pieces per strand, more for a curved surface. For the soft light each side is one sheet, like cloth
  kit.cane = (/** @type {any} */ o) => {
    const w = owner(o, 'cane'),
      P = ccw(need(o.outline, 'cane: outline')),
      at = need(o.at, 'cane: at'),
      h = o.hole ?? 1 / 24,
      K = o.bend ?? 6,
      p = part(w, o.mat || 'cane', null, 'cane'),
      W = (p.weave ||= []),
      sheet = W.length ? W.at(-3) + 1 : 0,
      xs = P.map(q => q[0]),
      ys = P.map(q => q[1]),
      [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)],
      R = Math.hypot(x1 - x0, y1 - y0) + h,
      mx = (x0 + x1) / 2,
      my = (y0 + y1) / 2;
    const spot = (s, t) => {
      const e = 0.004,
        a = world(at(s, t)),
        b = add(world(at(s + e, t)), a, -1),
        c = add(world(at(s, t + e)), a, -1),
        n = [b[1] * c[2] - b[2] * c[1], b[2] * c[0] - b[0] * c[2], b[0] * c[1] - b[1] * c[0]],
        l = Math.hypot(...n);
      return [a, n.map(v => v / l)];
    };
    const strand = (n, c, wide, lift) => {
      const d = [-n[1], n[0]],
        m = [n[0] * c, n[1] * c],
        k = (mx - m[0]) * d[0] + (my - m[1]) * d[1];
      let a = k - R,
        b = k + R;
      for (let i = 0; i < P.length; i++) {
        const A = P[i],
          B = P[(i + 1) % P.length],
          q = [A[1] - B[1], B[0] - A[0]],
          v = (m[0] - A[0]) * q[0] + (m[1] - A[1]) * q[1],
          g = d[0] * q[0] + d[1] * q[1];
        if (Math.abs(g) < 1e-9) {
          if (v < 0) return;
        } else if (g > 0) a = Math.max(a, -v / g);
        else b = Math.min(b, -v / g);
      }
      if (b - a < h * 0.2) return;
      const L = Math.max(1, Math.ceil((K * (b - a)) / Math.max(x1 - x0, y1 - y0)));
      for (const side of [1, -1]) {
        const first = p.pos.length / 3;
        for (let i = 0; i <= L; i++)
          for (const e of [-0.5, 0.5]) {
            const r = a + ((b - a) * i) / L,
              s = m[0] + d[0] * r + n[0] * wide * e,
              t = m[1] + d[1] * r + n[1] * wide * e,
              [q, N] = spot(s, t);
            p.pos.push(...add(q, N, side * 0.001 + lift));
            p.nor.push(...N.map(v => v * side));
            p.uv.push(s, t);
            W.push(sheet + (side < 0 ? 1 : 0), s, t);
          }
        for (let i = 0; i < L; i++) {
          const j = first + i * 2;
          if (side < 0) p.idx.push(j, j + 1, j + 3, j, j + 3, j + 2);
          else p.idx.push(j, j + 3, j + 1, j, j + 2, j + 3);
        }
      }
    };
    for (let i = Math.ceil(x0 / h); i * h <= x1; i++)
      for (const e of [-0.12, 0.12]) strand([1, 0], (i + e) * h, h * 0.15, 0);
    for (let i = Math.ceil(y0 / h); i * h <= y1; i++)
      for (const e of [-0.12, 0.12]) strand([0, 1], (i + e) * h, h * 0.15, 0.0005);
    const D = Math.SQRT1_2,
      far =
        Math.ceil(
          (Math.max(Math.abs(x0), Math.abs(x1)) + Math.max(Math.abs(y0), Math.abs(y1))) / h,
        ) + 1;
    for (let i = -far; i <= far; i++) {
      strand([D, D], (i + 0.5) * h * D, h * 0.17, 0.001);
      strand([D, -D], (i + 0.5) * h * D, h * 0.17, -0.0005);
    }
    p.flat = { pos: p.pos, nor: p.nor };
    p.shade ||= [];
    while (p.shade.length < p.pos.length / 3) p.shade.push(1);
  };
  return {};
}
