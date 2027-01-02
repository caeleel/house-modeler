// Walls: where they meet, rise to and are cut, with what is sunk into their tops
import { EPS, cross2, dist, inPoly } from './geom.js';
import { clamp } from './begin.js';

/** @param {import('./steps.d.ts').Place} b */
export function wallsUp(b) {
  const { levels, walls, openings, rooms, roofs, solids, site, warn, face } = b;

  // ================= turn the declarations into geometry
  const lowest = levels
      .filter(l => !walls.length || walls.some(w => w.L === l))
      .reduce((m, l) => (!m || l.z < m.z ? l : m), null),
    wallBy = new Map(walls.map(w => [w.id, w])),
    roofBy = new Map(roofs.map(r => [r.id, r]));
  const roomAt = (L, x, y) => rooms.find(r => r.L === L && inPoly(r.outline, x, y)),
    roofOver = (L, x, y) =>
      roofs.find(r => r.L === L && inPoly(r.edge, x, y)) ||
      roofs.find(
        r =>
          r.L === L &&
          r.edge.some((a, i) => {
            // walls often sit exactly on the roof's edge
            const b = r.edge[(i + 1) % r.edge.length],
              d = [b[0] - a[0], b[1] - a[1]],
              t = clamp(((x - a[0]) * d[0] + (y - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2), 0, 1);
            return dist([x, y], [a[0] + d[0] * t, a[1] + d[1] * t]) < 0.5;
          }),
      );

  // ---- wall ends: mitre corners, run T-junctions into the other wall, cap free ends
  for (const w of walls)
    w.ends = [0, 1].map(e => {
      const P = e ? w.to : w.from,
        s = e ? -1 : 1,
        dA = [w.u[0] * s, w.u[1] * s],
        nA = [-dA[1], dA[0]],
        off = [w.a * s, w.b * s]; // offsets of the left and right face, along nA
      const near = walls
        .filter(o => o !== w && o.L === w.L)
        .flatMap(o => [0, 1].filter(k => dist(k ? o.to : o.from, P) < 0.06).map(k => ({ o, k })));
      const par = near.filter(({ o }) => Math.abs(cross2(w.u, o.u)) < 0.02),
        turn = near.filter(({ o }) => Math.abs(cross2(w.u, o.u)) >= 0.02);
      if (par.length)
        return {
          ext: [0, 0],
          cap: true,
          joined: true,
          by: par
            .filter(
              ({ o, k }) =>
                o.t >= w.t - 0.01 && (o.u[0] * dA[0] + o.u[1] * dA[1]) * (k ? -1 : 1) < 0,
            )
            .map(({ o }) => [o.z ?? -1e9, o.height === undefined ? 1e9 : (o.z ?? 0) + o.height]),
        }; // walls that carry on in line close this end only as high as they are
      if (turn.length) {
        const { o, k } = turn[0],
          q = k ? -1 : 1,
          dB = [o.u[0] * q, o.u[1] * q],
          h = [o.a * q, o.b * q],
          x = cross2(dA, dB),
          c = cross2(nA, dB),
          lim = 4 * Math.max(w.t, o.t);
        const ext = off.map(f => {
          const opp = f === Math.max(...off) ? Math.min(...h) : Math.max(...h);
          return clamp((-opp - f * c) / x, -lim, lim);
        });
        return { ext, cap: (o.height ?? 99) < (w.height ?? 99), joined: true };
      }
      if (w.butt !== (e ? 'end' : 'start'))
        for (const o of walls) {
          // butt: this end stops where it is written, for a wall that rises past a lower one and should step at its face, not over its middle
          if (o === w || o.L !== w.L || Math.abs(cross2(w.u, o.u)) < 0.02) continue;
          const r = [P[0] - o.from[0], P[1] - o.from[1]],
            along = r[0] * o.u[0] + r[1] * o.u[1],
            acr = r[0] * o.v[0] + r[1] * o.v[1];
          if (along < -0.1 || along > o.len + 0.1 || acr > o.a + 0.1 || acr < o.b - 0.1) continue;
          const m = (o.a + o.b) / 2,
            dn = dA[0] * o.v[0] + dA[1] * o.v[1],
            nn = nA[0] * o.v[0] + nA[1] * o.v[1];
          return {
            ext: off.map(f => (m - acr - f * nn) / dn),
            cap: (o.height ?? 99) < (w.height ?? 99),
            joined: o.id,
          };
        }
      return { ext: [0, 0], cap: true, joined: false, P };
    });

  for (const o of openings) {
    const w = wallBy.get(o.in);
    if (!w) {
      warn(`${o.kind} "${o.id}" is in wall "${o.in}", which does not exist`, o.src);
      continue;
    }
    if (o.at < -0.01 || o.at + o.width > w.len + 0.01)
      warn(
        `${o.kind} "${o.id}" runs past the end of wall "${w.id}" (${o.at.toFixed(2)} to ${(o.at + o.width).toFixed(2)} of ${w.len.toFixed(2)} ft)`,
        o.src,
      );
    if (o.head <= o.sill) {
      warn(`${o.kind} "${o.id}": head is not above sill`, o.src);
      continue;
    }
    for (const q of w.holes)
      if (
        o.at < q.at + q.width - 0.01 &&
        q.at < o.at + o.width - 0.01 &&
        o.sill < q.head - 0.01 &&
        q.sill < o.head - 0.01
      )
        warn(`"${o.id}" overlaps "${q.id}" in wall "${w.id}"`, o.src);
    if (o.niche) {
      const mid = o.at + o.width / 2,
        in_ = d =>
          roomAt(w.L, w.from[0] + w.u[0] * mid + w.v[0] * d, w.from[1] + w.u[1] * mid + w.v[1] * d);
      o.only = o.side === 'left' ? 1 : o.side === 'right' ? -1 : in_(w.a + 0.3) ? 1 : -1;
      if (o.niche > w.t - 0.01) warn(`niche "${o.id}" is deeper than wall "${w.id}"`, o.src);
    } // cut into one face only
    w.holes.push(o);
    o.wall = w;
    o.level = w.level;
  }

  const roundOf = o =>
    o.round === 'bottom'
      ? [o.at + o.width / 2, o.sill + o.width / 2, o.width / 2, o.width / 2]
      : [o.at + o.width / 2, (o.sill + o.head) / 2, o.width / 2, (o.head - o.sill) / 2]; // 'bottom': a half circle below, straight sides and a flat top above

  // ---- walls
  // where the front of a wall stops `drop` below its top, with the gutter in that step: how much lower the top is at a point, also for the wall around the corner
  const steps = walls.filter(w => w.gutter?.drop),
    band = w => {
      const G = w.gutter,
        k = G.side === 'right' ? -1 : 1,
        f = k > 0 ? w.a : w.b;
      return [f, f - k * (G.in + G.wide)];
    };
  const sunk = p => {
    for (const w of steps) {
      const q = [p[0] - w.from[0], p[1] - w.from[1]],
        s = q[0] * w.u[0] + q[1] * w.u[1],
        d = q[0] * w.v[0] + q[1] * w.v[1],
        [f, h] = band(w),
        x = w.ends.map(e => Math.min(...e.ext));
      if (
        d > Math.min(f, h) - 0.002 &&
        d < Math.max(f, h) + 0.002 &&
        s > x[0] - 0.002 &&
        s < w.len - x[1] + 0.002
      )
        return w.gutter.drop;
    }
    return 0;
  };
  for (const w of walls) {
    const L = w.L,
      z0 = L.z + (w.z ?? 0),
      foot = L === lowest && !w.z ? Math.min(z0, site.ground) : z0,
      at = (s, d) => [w.from[0] + w.u[0] * s + w.v[0] * d, w.from[1] + w.u[1] * s + w.v[1] * d];
    const top = (s, d) => {
      const p = at(s, d);
      if (w.height !== undefined) return z0 + w.height;
      const r = roofOver(L, ...p);
      return r ? r.zAt(...p) : L.z + L.height;
    };
    w.topAt = top;
    w.zBase = z0;
    w.at = at;
    const E = w.ends,
      faceEnds = { a: [E[0].ext[0], w.len - E[1].ext[0]], b: [E[0].ext[1], w.len - E[1].ext[1]] };
    const matAt = (s, side) => {
      const p = at(s, side > 0 ? w.a + 0.3 : w.b - 0.3),
        r = roomAt(L, ...p);
      return (side > 0 ? w.left : w.right) || r?.walls || site.exterior;
    };
    w.matAt = matAt;
    const breaks = new Set([0, w.len]),
      G = w.gutter;
    if (G) {
      breaks.add(G.from);
      breaks.add(G.to);
    }
    for (const h of w.holes) {
      breaks.add(h.at);
      breaks.add(h.at + h.width);
    }
    for (const o of steps)
      if (o !== w) {
        const t = w.u[0] * o.v[0] + w.u[1] * o.v[1];
        if (Math.abs(t) > 0.5)
          breaks.add(
            (band(o)[1] - (w.from[0] - o.from[0]) * o.v[0] - (w.from[1] - o.from[1]) * o.v[1]) / t,
          );
      }
    for (const r of rooms)
      if (r.L === L)
        for (const p of r.outline) {
          const q = [p[0] - w.from[0], p[1] - w.from[1]];
          if (Math.abs(q[0] * w.v[0] + q[1] * w.v[1]) < 1)
            breaks.add(q[0] * w.u[0] + q[1] * w.u[1]);
        }
    for (const r of roofs)
      if (r.L === L)
        for (const p of r.planes)
          for (const q of r.planes) {
            if (p === q) continue;
            const d = [p[0] - q[0], p[1] - q[1], p[2] - q[2]],
              den = d[1] * w.u[0] + d[2] * w.u[1];
            if (Math.abs(den) > 1e-6)
              breaks.add(-(d[0] + d[1] * w.from[0] + d[2] * w.from[1]) / den);
          }
    const topMat = s =>
      w.height === undefined ? 'cut' : w.top || matAt(clamp(s, 0.02, w.len - 0.02), 1);
    const strips = ([lo, hi]) => {
      const b = [
          lo,
          ...[...breaks].filter(s => s > lo + 0.001 && s < hi - 0.001).sort((a, c) => a - c),
          hi,
        ],
        out = [];
      for (let i = 0; i < b.length - 1; i++)
        if (b[i + 1] - b[i] > 0.001) out.push([b[i], b[i + 1]]);
      return out;
    };
    for (const [side, d, ends] of [
      [1, w.a, faceEnds.a],
      [-1, w.b, faceEnds.b],
    ])
      for (const [p, q] of strips(ends)) {
        const m = (p + q) / 2,
          holes = w.holes
            .filter(h => m > h.at && m < h.at + h.width && (!h.only || h.only === side))
            .sort((x, y) => x.sill - y.sill),
          out = [w.v[0] * side, w.v[1] * side, 0],
          mat = matAt(clamp(m, 0.02, w.len - 0.02), side);
        let z = foot;
        const quad = (a, b0, b1) => {
          if (Math.max(b0, b1) - a > 0.001)
            face(
              w,
              mat,
              [
                [...at(p, d), a],
                [...at(q, d), a],
                [...at(q, d), Math.max(a, b1)],
                [...at(p, d), Math.max(a, b0)],
              ],
              out,
            );
        };
        for (const h of holes) {
          quad(z, L.z + h.sill, L.z + h.sill);
          z = L.z + h.head;
        }
        const less = steps.length ? sunk(at(m, d)) : 0;
        quad(z, top(p, d) - less, top(q, d) - less);
        for (const h of holes)
          if (h.round && Math.abs(p - h.at) < 0.01) {
            const [cx, cz, rx, rz] = roundOf(h),
              N = 14,
              M = matAt(cx, side);
            for (const sx of [1, -1])
              for (const sz of h.round === 'bottom' ? [-1] : [1, -1])
                for (let i = 0; i < N; i++) {
                  const A = [i, i + 1]
                    .map(k => ((k / N) * Math.PI) / 2)
                    .map(t => [cx + sx * rx * Math.cos(t), cz + sz * rz * Math.sin(t)]);
                  face(
                    w,
                    M,
                    [[cx + sx * rx, cz + sz * rz], ...A].map(([s, z]) => [...at(s, d), L.z + z]),
                    out,
                  );
                }
          }
      }
    for (const [p, q] of strips([
      Math.max(faceEnds.a[0], faceEnds.b[0]),
      Math.min(faceEnds.a[1], faceEnds.b[1]),
    ])) {
      const P = [
          [p, w.a],
          [q, w.a],
          [q, w.b],
          [p, w.b],
        ],
        flat = (a, b, m, k = 0) =>
          face(
            w,
            m,
            [
              [p, a],
              [q, a],
              [q, b],
              [p, b],
            ].map(([s, d]) => [...at(s, d), top(s, d) - k]),
            [0, 0, 1],
          );
      if (G && p > G.from - 0.001 && q < G.to + 0.001) {
        const k = G.side === 'right' ? -1 : 1,
          f = k > 0 ? w.a : w.b,
          g = f - k * G.in,
          h = g - k * G.wide,
          up = (A, B, n) =>
            face(
              w,
              G.mat,
              [
                [...A, 0],
                [...B, 0],
                [...B, 1],
                [...A, 1],
              ].map(([s, d, t]) => [
                ...at(s, d),
                top(s, d) - (t ? (A[1] === h && B[1] === h ? 0 : low) : low + G.deep),
              ]),
              n,
            ),
          low = G.drop || 0;
        flat(f, g, G.top || topMat((p + q) / 2), low);
        flat(h, k > 0 ? w.b : w.a, topMat((p + q) / 2));
        flat(g, h, G.mat, low + G.deep); // a trough sunk into the top
        up([p, g], [q, g], [-w.v[0] * k, -w.v[1] * k, 0]);
        up([p, h], [q, h], [w.v[0] * k, w.v[1] * k, 0]);
        if (p < G.from + 0.001) up([p, g], [p, h], [...w.u, 0]);
        if (q > G.to - 0.001) up([q, g], [q, h], [-w.u[0], -w.u[1], 0]);
      } else if (G?.drop) {
        const [f, h] = band(w),
          k = f > h ? 1 : -1;
        flat(f, h, G.top || topMat((p + q) / 2), G.drop);
        flat(h, k > 0 ? w.b : w.a, topMat((p + q) / 2));
        face(
          w,
          G.mat,
          [
            [p, G.drop],
            [q, G.drop],
            [q, 0],
            [p, 0],
          ].map(([s, t]) => [...at(s, h), top(s, h) - t]),
          [w.v[0] * k, w.v[1] * k, 0],
        );
      } else flat(w.a, w.b, topMat((p + q) / 2));
      if (w.z > 0)
        face(
          w,
          w.edge || matAt(clamp((p + q) / 2, 0.02, w.len - 0.02), 1),
          P.map(([s, d]) => [...at(s, d), z0]),
          [0, 0, -1],
        );
    }
    [0, 1].forEach(e => {
      const A = faceEnds.a[e],
        B = faceEnds.b[e],
        m = e ? Math.min(A, B) : Math.max(A, B);
      if (Math.abs(A - B) > 0.001 && !(steps.length && (sunk(at(A, w.a)) || sunk(at(B, w.b)))))
        face(
          w,
          topMat(A),
          [
            [A, w.a],
            [B, w.b],
            [m, A === m ? w.b : w.a],
          ]
            .map(([s, d]) => [...at(s, d), top(s, d)])
            .filter((q, i, l) => !i || dist(q, l[0]) > EPS),
          [0, 0, 1],
        );
    }); // the mitred corners
    [0, 1].forEach(e => {
      if (!E[e].cap) return;
      if (G?.drop) {
        const s = e ? w.len : 0,
          [f, h] = band(w),
          back = f === w.a ? w.b : w.a;
        for (const [a, b, t] of [
          [f, h, G.drop],
          [h, back, 0],
        ])
          face(
            w,
            w.edge || matAt(clamp(s, 0.02, w.len - 0.02), 1),
            [
              [...at(s, a), foot],
              [...at(s, b), foot],
              [...at(s, b), top(s, b) - t],
              [...at(s, a), top(s, a) - t],
            ],
            [w.u[0] * (e ? 1 : -1), w.u[1] * (e ? 1 : -1), 0],
          );
        return;
      }
      const s = e ? w.len : 0,
        k = e ? 1 : 0,
        ta = top(s, w.a),
        tb = top(s, w.b),
        hi = Math.max(ta, tb);
      let open = [[foot, hi]];
      for (const [a, b] of E[e].by || [])
        open = open
          .flatMap(([p, q]) => [
            [p, Math.min(q, L.z + a)],
            [Math.max(p, L.z + b), q],
          ])
          .filter(([p, q]) => q - p > 0.005);
      for (const [p, q] of open)
        face(
          w,
          w.edge || matAt(clamp(s, 0.02, w.len - 0.02), 1),
          [
            [...at(faceEnds.a[k], w.a), p],
            [...at(faceEnds.b[k], w.b), p],
            [...at(faceEnds.b[k], w.b), Math.max(p, Math.min(q, tb))],
            [...at(faceEnds.a[k], w.a), Math.max(p, Math.min(q, ta))],
          ],
          [w.u[0] * (e ? 1 : -1), w.u[1] * (e ? 1 : -1), 0],
        );
    });
    // what a person bumps into: solid runs between openings one can walk through
    const doors = w.holes
      .filter(h => !h.only && h.sill < 1 && h.head > 5)
      .sort((x, y) => x.at - y.at);
    let s = Math.min(...faceEnds.a, ...faceEnds.b);
    const stop = Math.max(...faceEnds.a, ...faceEnds.b),
      run = (p, q) => {
        if (q - p > 0.02)
          solids.push({
            P: [at(p, w.a), at(q, w.a), at(q, w.b), at(p, w.b)],
            z0: foot,
            z1: top((p + q) / 2, 0),
            wall: w.id,
          });
      };
    for (const h of doors) {
      run(s, h.at);
      s = h.at + h.width;
    }
    run(s, stop);
  }
  return { roofBy, roomAt, roundOf };
}
