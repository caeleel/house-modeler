// Floors, ceilings, roofs and skylights
import { area, clip, minusRect, rect, triangulate } from './geom.js';

/** @param {import('./steps.d.ts').OpenUp} b */
export function roofsOn(b) {
  const { rooms, roofs, skylights, slabs, materials, warn, part, face, roofBy, roomAt } = b;

  // ---- floors and ceilings
  const cutAll = (tris, holes) => holes.reduce((ps, h) => ps.flatMap(p => minusRect(p, h)), tris),
    floors = [...slabs];
  for (const r of rooms) {
    const T = triangulate(r.outline),
      z = r.L.z + (r.z ?? 0);
    if (Math.abs(area(r.outline)) < 1) warn(`room "${r.id}" is smaller than 1 sq ft`, r.src);
    for (const p of cutAll(T, r.holes))
      face(
        r,
        r.floor,
        p.map(q => [...q, z]),
        [0, 0, 1],
      );
    floors.push({ P: r.outline, holes: r.holes, z, room: r.id });
    if (r.ceiling === 'roof') {
      if (!roofs.some(q => q.L === r.L))
        warn(`room "${r.id}" has ceiling: 'roof' but level "${r.L.id}" has no roof`, r.src);
      continue;
    }
    if (r.ceiling === null) continue;
    const lit = skylights
        .filter(k => roofBy.get(k.in)?.L === r.L)
        .map(k => [k.r[0][0], k.r[0][1], k.r[2][0], k.r[2][1]]),
      c = { ...r, kind: 'ceiling', id: r.id + ' ceiling', layer: 'ceiling' };
    for (const p of cutAll(T, [...lit, ...(r.ceilingHoles || [])]))
      face(
        c,
        r.ceilingMat || 'paint',
        p.map(q => [...q, r.L.z + r.ceiling]),
        [0, 0, -1],
      );
  }

  // ---- roofs
  // corrugated sheets as real waves. A sheet keeps its width and its square ends whatever the roof does: on a twisted roof, which is longer across at one end than at the other,
  // the waves drift out of line with the side edges, and the sheets' ends step in and out a little. a = along the waves, b = across them, s = across, measured on the slope as the sheets lie
  const corrugate = r => {
    const { run, wave, depth, width, over } = {
        run: 'x',
        wave: 2.6667 / 12,
        depth: 0.0625,
        width: 2.6667,
        over: 0.12,
        ...r.sheets,
      },
      X = run === 'x',
      [lo, hi] = [r.edge[0], r.edge[2]],
      [a0, a1, b0, b1] = X ? [lo[0], hi[0], lo[1], hi[1]] : [lo[1], hi[1], lo[0], hi[0]],
      z = (a, b) => (X ? r.zAt(a, b) : r.zAt(b, a));
    const up = b => (z(a1, b) - z(a0, b)) / (a1 - a0),
      side = a => (z(a, b1) - z(a, b0)) / (b1 - b0),
      len = a => Math.hypot(1, side(a)),
      total = Math.max(len(a0), len(a1)) * (b1 - b0),
      p = part({ ...r, id: `${r.id} sheets` }, r.top),
      flat = (p.flat = { pos: [], nor: [] }); // flat: what the soft light uses instead, one smooth sheet closed off at the roof's edge (its lip would hide the sky from the few nodes on the thin edge below)
    const cuts = cutsOf(r, CURB - 0.03),
      steps = Math.max(1, Math.round((a1 - a0 - 0.6) / 3)),
      as = [
        a0 - over,
        ...[
          ...Array.from({ length: steps + 1 }, (_, i) => a0 + 0.3 + ((a1 - a0 - 0.6) * i) / steps),
          ...cuts.flatMap(h => (X ? [h[0], h[2]] : [h[1], h[3]])),
        ]
          .filter(a => a > a0 && a < a1)
          .sort((p, q) => p - q),
        a1 + over,
      ],
      m = Math.round(width / wave) * 8;
    const strip = (s0, rows, face) => {
      const first = p.pos.length / 3,
        out = (n, to) => {
          const l = Math.hypot(...n) * face;
          to.push(...(X ? n : [n[1], n[0], n[2]]).map(v => v / l));
        };
      for (const k of rows)
        for (let j = 0; j <= m; j++) {
          const A = as[k],
            L = len(A),
            b = Math.min(b1, b0 + (s0 + (j / m) * width) / L),
            s = (b - b0) * L,
            a = k === 0 || k === as.length - 1 ? A - (s - s0 - width / 2) * up(b) * side(A) : A,
            t = (2 * Math.PI * s) / wave,
            h = depth * (0.5 + 0.5 * Math.cos(t)),
            base = z(a, b) + r.thick + 0.005;
          p.pos.push(...(X ? [a, b] : [b, a]), base + h);
          out([-up(b), -side(a) + ((depth * Math.PI) / wave) * Math.sin(t) * L, 1], p.nor);
          p.uv.push(s, a);
          const e = Math.min(a1, Math.max(a0, a));
          if (face > 0) {
            flat.pos.push(...(X ? [e, b] : [b, e]), z(e, b) + r.thick + 0.005 + depth);
            out([-up(b), -side(a), 1], flat.nor);
          } else {
            const far = rows[0] > 0,
              v = [far ? a1 : a0, b];
            flat.pos.push(
              ...(X ? v : [b, v[0]]),
              z(...v) + r.thick + 0.005 + (k === 0 || k === as.length - 1 ? depth : 0),
            );
            flat.nor.push(...(X ? [far ? 1 : -1, 0, 0] : [0, far ? 1 : -1, 0]));
          }
        }
      for (let k = 0; k < rows.length - 1; k++)
        for (let j = 0; j < m; j++) {
          const a = first + k * (m + 1) + j,
            b = a + 1,
            c = a + m + 1,
            d = c + 1,
            mid = i => (p.pos[a * 3 + i] + p.pos[d * 3 + i]) / 2;
          if (cuts.some(h => inside(h, mid(0), mid(1)))) continue;
          p.idx.push(...(face > 0 === X ? [a, c, d, a, d, b] : [a, d, c, a, b, d]));
        }
    };
    for (let s0 = 0; s0 < total - 0.01; s0 += width) {
      strip(
        s0,
        as.map((_, k) => k),
        1,
      );
      strip(s0, [0, 1], -1);
      strip(s0, [as.length - 2, as.length - 1], -1);
    } // their underside only shows at the ends
  };
  const cutsOf = (r, more = 0) =>
      skylights
        .filter(k => k.in === r.id || k.also?.includes(r.id))
        .map(k => {
          const m = more + (k.in === r.id ? 0 : 0.006);
          return [k.r[0][0] - m, k.r[0][1] - m, k.r[2][0] + m, k.r[2][1] + m];
        }),
    CURB = 0.125,
    inside = (h, x, y) => x > h[0] && x < h[2] && y > h[1] && y < h[3];
  for (const r of roofs) {
    if (r.sheets && !(['hypar', 'flat', 'shed'].includes(r.type || 'flat') && r.rect)) {
      warn(`roof "${r.id}": sheets only work on a hypar, flat or shed roof drawn with rect`, r.src);
      r.sheets = null;
    }
    const cover = r.sheets ? r.fascia : r.top;
    if (r.sheets) corrugate(r);
    const holes = cutsOf(r),
      zp = (p, q) => p[0] + p[1] * q[0] + p[2] * q[1];
    for (const pl of r.planes)
      for (const t of triangulate(r.edge)) {
        let P = t;
        for (const o of r.planes) if (o !== pl && P.length) P = clip(P, q => zp(o, q) - zp(pl, q));
        if (!P.length) continue;
        for (const c of cutAll([P], holes)) {
          face(
            r,
            r.under,
            c.map(q => [...q, zp(pl, q)]),
            [0, 0, -1],
          );
          face(
            r,
            cover,
            c.map(q => [...q, zp(pl, q) + r.thick]),
            [0, 0, 1],
          );
        }
      }
    if (r.type === 'hypar') {
      const [x0, y0] = r.edge[0],
        [x1, y1] = r.edge[2],
        e = 0.01,
        grid = (a, b, k) => {
          const n = Math.max(4, Math.ceil(b - a)),
            more = holes.flatMap(h => [h[k], h[k + 2]]).filter(v => v > a && v < b);
          return [
            ...Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n).filter(
              (v, i) => i === 0 || i === n || more.every(m => Math.abs(m - v) > 0.05),
            ),
            ...more,
          ].sort((p, q) => p - q);
        },
        gx = grid(x0, x1, 0),
        gy = grid(y0, y1, 1),
        nx = gx.length - 1,
        ny = gy.length - 1;
      for (const [m, k, dz] of [
        [r.under, -1, 0],
        [cover, 1, r.thick],
      ]) {
        const p = part(r, m),
          s = p.pos.length / 3;
        for (let j = 0; j <= ny; j++)
          for (let i = 0; i <= nx; i++) {
            const x = gx[i],
              y = gy[j],
              z = r.zAt(x, y),
              n = [(z - r.zAt(x + e, y)) / e, (z - r.zAt(x, y + e)) / e, 1],
              l = Math.hypot(...n);
            p.pos.push(x, y, z + dz);
            p.nor.push(...n.map(v => (v / l) * k));
            p.uv.push(...(materials[p.mat].grain === 'x' ? [y, x] : [x, y]));
          }
        for (let j = 0; j < ny; j++)
          for (let i = 0; i < nx; i++) {
            if (holes.some(h => inside(h, (gx[i] + gx[i + 1]) / 2, (gy[j] + gy[j + 1]) / 2)))
              continue;
            const a = s + j * (nx + 1) + i,
              b = a + 1,
              c = a + nx + 1,
              d = c + 1;
            p.idx.push(...(k > 0 ? [a, b, d, a, d, c] : [a, d, b, a, c, d]));
          }
      }
    }
    r.edge.forEach((p, i) => {
      const q = r.edge[(i + 1) % r.edge.length],
        ts = new Set([0, 1]);
      for (const a of r.planes)
        for (const b of r.planes) {
          const f0 = zp(a, p) - zp(b, p),
            f1 = zp(a, q) - zp(b, q);
          if (f0 * f1 < 0) ts.add(f0 / (f0 - f1));
        }
      const S = [...ts]
        .sort((a, b) => a - b)
        .map(t => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      for (let k = 0; k < S.length - 1; k++) {
        const [a, b] = [S[k], S[k + 1]],
          za = r.zAt(...a),
          zb = r.zAt(...b);
        face(
          r,
          r.fascia,
          [
            [...a, za],
            [...b, zb],
            [...b, zb + r.thick],
            [...a, za + r.thick],
          ],
          [q[1] - p[1], p[0] - q[0], 0],
        );
      }
    });
  }
  for (const k of skylights) {
    const r = roofBy.get(k.in);
    if (!r) {
      warn(`skylight "${k.id}" is in roof "${k.in}", which does not exist`, k.src);
      continue;
    }
    k.level = r.level;
    const c = [(k.r[0][0] + k.r[2][0]) / 2, (k.r[0][1] + k.r[2][1]) / 2],
      room = roomAt(r.L, ...c),
      low = q => (room && typeof room.ceiling === 'number' ? r.L.z + room.ceiling : r.zAt(...q));
    if (r.type === 'hypar') {
      // a flat skylight on a twisted roof: boards cut to a taper stand on the rafters around the hole and make a flat seat, on the plane that misses the roof least (by the same bit at all four corners)
      const [[x0, y0], , [x1, y1]] = k.r,
        z = (x, y) => r.zAt(x, y) + r.thick,
        [A, B, C, D] = [z(x0, y0), z(x1, y0), z(x1, y1), z(x0, y1)],
        gx = (B - A + C - D) / 2 / (x1 - x0),
        gy = (D - A + C - B) / 2 / (y1 - y0),
        off = Math.abs(A - B + C - D) / 4,
        h = (k.curb ?? 1 / 3) + off,
        mid = (A + B + C + D) / 4,
        top = (x, y) => mid + gx * (x - c[0]) + gy * (y - c[1]) + h,
        t = CURB,
        out = rect([x0 - t, y0 - t, x1 + t, y1 + t]);
      k.off = off;
      const wood = k.shaft || 'fir',
        metal = k.frame || r.fascia;
      k.r.forEach((p, i) => {
        const q = k.r[(i + 1) % 4],
          P = out[i],
          Q = out[(i + 1) % 4],
          n = [p[1] - q[1], q[0] - p[0], 0];
        face(
          k,
          wood,
          [
            [...p, r.zAt(...p) - 0.02],
            [...q, r.zAt(...q) - 0.02],
            [...q, top(...q)],
            [...p, top(...p)],
          ],
          n,
        );
        face(
          k,
          metal,
          [
            [...P, z(...P)],
            [...Q, z(...Q)],
            [...Q, top(...Q)],
            [...P, top(...P)],
          ],
          n.map(v => -v),
        );
      });
      // the frame and glass are a true rectangle in that plane, which the opening, straight above the rafters, is not quite
      const unit = v => {
          const l = Math.hypot(...v);
          return v.map(a => a / l);
        },
        u = unit([1, 0, gx]),
        n = unit([-gx, -gy, 1]),
        v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]],
        lap = 0.04,
        a = ((x1 - x0) / 2 + t) / u[0] + lap,
        b = ((y1 - y0) / 2 + t) / v[1] + lap,
        w = t + lap,
        O = [...c, top(...c)],
        P = (s, d, e) => [0, 1, 2].map(i => O[i] + u[i] * s + v[i] * d + n[i] * e),
        neg = m => m.map(q => -q);
      const bar = (s0, s1, d0, d1, e0, e1) => {
        const F = (pts, m) =>
          face(
            k,
            metal,
            pts.map(q => P(...q)),
            m,
          );
        F(
          [
            [s0, d0, e1],
            [s1, d0, e1],
            [s1, d1, e1],
            [s0, d1, e1],
          ],
          n,
        );
        F(
          [
            [s0, d0, e0],
            [s1, d0, e0],
            [s1, d1, e0],
            [s0, d1, e0],
          ],
          neg(n),
        );
        for (const [s, m] of [
          [s0, neg(u)],
          [s1, u],
        ])
          F(
            [
              [s, d0, e0],
              [s, d1, e0],
              [s, d1, e1],
              [s, d0, e1],
            ],
            m,
          );
        for (const [d, m] of [
          [d0, neg(v)],
          [d1, v],
        ])
          F(
            [
              [s0, d, e0],
              [s1, d, e0],
              [s1, d, e1],
              [s0, d, e1],
            ],
            m,
          );
      };
      bar(-a, a, -b, w - b, 0, 0.13);
      bar(-a, a, b - w, b, 0, 0.13);
      bar(-a, w - a, w - b, b - w, 0, 0.13);
      bar(a - w, a, w - b, b - w, 0, 0.13);
      const g = 0.02;
      bar(-a, a, -b, g - b, -0.12, 0);
      bar(-a, a, b - g, b, -0.12, 0);
      bar(-a, g - a, g - b, b - g, -0.12, 0);
      bar(a - g, a, g - b, b - g, -0.12, 0); // the last four: the lip that comes down over the boards
      face(
        k,
        'glass',
        [
          [w - a, w - b],
          [a - w, w - b],
          [a - w, b - w],
          [w - a, b - w],
        ].map(q => P(...q, 0.09)),
        n,
      );
      continue;
    }
    k.r.forEach((p, i) => {
      const q = k.r[(i + 1) % 4];
      face(
        k,
        k.shaft || 'paint',
        [
          [...p, low(p)],
          [...q, low(q)],
          [...q, r.zAt(...q) + r.thick + 0.15],
          [...p, r.zAt(...p) + r.thick + 0.15],
        ],
        [p[1] - q[1], q[0] - p[0], 0],
      );
    });
    face(
      k,
      'glass',
      k.r.map(p => [...p, r.zAt(...p) + r.thick + 0.15]),
      [0, 0, 1],
    );
  }
  return { floors };
}
