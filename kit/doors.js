// Doors: leaves, hinges, pulls, stops, threshold
import { EPS } from './geom.js';
import { add } from './begin.js';

/** @param {import('./steps.d.ts').Pocket} b */
export function doors(b) {
  const {
    solids,
    materials,
    site,
    warn,
    need,
    grip,
    part,
    dot,
    as,
    face,
    rod,
    pocketSet,
    knurl,
    edging,
  } = b;

  // the long pulls of a door, one on each side
  const pullsOn = (o, { z1, B, P, th }) => {
    // a carved wooden pull: a flat, softened oval in section, thinning to rounded ends, bowed sideways in the plane of the door, with a shallow channel down the middle of its face. side = which way it bows, along the wall
    const arc = (k, q, side, k0, lean, dyn) => {
      const m = o.pullMat || 'walnut',
        c = z1 / 2,
        l = o.pull / 2,
        bow = Math.abs(o.pullArc),
        R = (l * l + bow * bow) / 2 / bow,
        A = Math.asin(l / R),
        W = 0.094,
        T = 0.05,
        gap = 0.125,
        X = 0.68,
        E = 0.66,
        deep = 0.04,
        p = part(o, m, dyn),
        first = p.pos.length / 3,
        nt = 96,
        nf = 72,
        pw = v => Math.sign(v) * Math.abs(v) ** 0.83,
        off = q(1) > q(0) ? 0 : 5;
      const at = (t, f) => {
          const a = t * A,
            n = (1 - 0.22 * t * t) * Math.sqrt(Math.max(0, 1 - Math.abs(t) ** 16)),
            x = pw(Math.cos(f)),
            y = pw(Math.sin(f)),
            cut = y > 0 ? Math.max(0, 1 - (x / X) ** 2 - Math.abs(t / E) ** 4) * deep : 0,
            r = R + x * W * n;
          return [
            k + side * (r * Math.cos(a) - R + bow),
            gap + T + y * T * n ** 0.8 - cut,
            c + r * Math.sin(a),
          ];
        },
        co = Math.cos(lean),
        si = Math.sin(lean),
        put = v =>
          P(
            k0 + (v[0] - k0) * co + (v[2] - c) * si,
            q(v[1]),
            c + (v[2] - c) * co - (v[0] - k0) * si,
          ); // turned about its middle, k0
      for (let i = 0; i <= nt; i++)
        for (let j = 0; j <= nf; j++) {
          const t = Math.sin((i / nt - 0.5) * Math.PI) * 0.9999,
            f = (j / nf) * 2 * Math.PI,
            a = at(t, f),
            e = 1e-4,
            [t0, t1, f0, f1] = [
              at(Math.max(-1, t - e), f),
              at(Math.min(1, t + e), f),
              at(t, f - 0.02),
              at(t, f + 0.02),
            ].map(put),
            u = add(t1, t0, -1),
            v = add(f1, f0, -1);
          let N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
          const L = Math.hypot(...N) || 1,
            mid = put([
              k + side * (R * Math.cos(t * A) - R + bow),
              gap + T * 0.6,
              c + R * Math.sin(t * A),
            ]),
            b = put(a);
          N = N.map(v => v / L);
          if (dot(N, add(b, mid, -1)) < 0) N = N.map(v => -v);
          p.pos.push(...b);
          p.nor.push(...N);
          p.uv.push(a[0] + a[1] + off, a[2] + off);
        }
      const V = i => p.pos.slice(i * 3, i * 3 + 3),
        M = i => p.nor.slice(i * 3, i * 3 + 3);
      for (let i = 0; i < nt; i++)
        for (let j = 0; j < nf; j++) {
          const a = first + i * (nf + 1) + j,
            b = a + 1,
            d = a + nf + 1;
          for (const [x, y, z] of [
            [a, b, d + 1],
            [a, d + 1, d],
          ]) {
            const u = add(V(y), V(x), -1),
              v = add(V(z), V(x), -1),
              n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
            p.idx.push(...(dot(n, add(add(M(x), M(y), 1), M(z), 1)) < 0 ? [x, z, y] : [x, y, z]));
          }
        }
      for (const t of [-0.72, 0.72]) {
        const [x, , z] = at(t, Math.PI / 2);
        rod(
          o,
          o.pullFoot || 'black',
          put([x, 0, z]),
          put([x, gap + T * 0.5, z]),
          0.026,
          0.026,
          24,
          dyn,
        );
      }
    };
    // the long bar on both sides of a leaf: square, or round with its ends knurled; k = its middle along the wall
    const bars = (k, d, dyn, side = -1) => {
      const m = o.pullMat || 'steel',
        h = [z1 / 2 - o.pull / 2, z1 / 2 + o.pull / 2];
      for (const sd of [1, -1]) {
        const q = v => d + sd * (th / 2 + v),
          D = (a, b) => [q(a), q(b)].sort((x, y) => x - y);
        if (o.pullArc) {
          const lean = (side * (o.pullTilt || 0) * Math.PI) / 180;
          if (o.pullArc > 0) arc(k, q, side, k + side * o.pullArc, lean, dyn);
          else arc(k - side * o.pullArc, q, -side, k, lean, dyn);
          continue;
        }
        if (o.pullOffset) {
          // a D bent from round bar that leans away from the door's edge at 45 degrees
          const s = o.pullOffset,
            r = 0.042,
            c = 0.1,
            V = (t, z) => P(k + side * s * t, q(s * t), z),
            run = [];
          if (o.pullReach) {
            // or straight out of the door by that much, a right angle sideways by `pullReach`, and only there the upright grip
            const e = k + side * o.pullReach,
              C = [
                [k, 0, h[0]],
                [k, s, h[0]],
                [e, s, h[0]],
                [e, s, h[1]],
                [k, s, h[1]],
                [k, 0, h[1]],
              ],
              turn = Math.min(s, o.pullReach) * 0.55,
              soft = o.pullReach * 0.32;
            /* the kink is rounder than the corners of the D */ C.forEach((v, i) => {
              const R = i === 1 || i === 4 ? turn : soft;
              if (!i || i === 5) {
                run.push(P(v[0], q(v[1]), v[2]));
                return;
              }
              const to = w => {
                  const d = w.map((x, j) => x - v[j]),
                    l = Math.hypot(...d);
                  return d.map(x => x / l);
                },
                a = to(C[i - 1]),
                b = to(C[i + 1]);
              for (let j = 0; j <= 10; j++) {
                const f = ((j / 10) * Math.PI) / 2,
                  [x, y, z] = v.map(
                    (m, n) => m + R * (a[n] * (1 - Math.sin(f)) + b[n] * (1 - Math.cos(f))),
                  );
                run.push(P(x, q(y), z));
              }
            });
            for (const z of h) rod(o, m, P(k, q(0), z), P(k, q(0.018), z), 0.066, 0.066, 24, dyn);
          } else
            for (const [z, e] of [
              [h[0], 1],
              [h[1], -1],
            ]) {
              const pts = Array.from({ length: 9 }, (_, i) => {
                const a = ((i / 8) * Math.PI) / 2;
                return V(1 - (c / s) * 0.7071 * (1 - Math.sin(a)), z + e * c * (1 - Math.cos(a)));
              });
              run.push(...(e > 0 ? [V(0, z), ...pts] : [...pts.reverse(), V(0, z)]));
              rod(o, m, P(k, q(0), z), P(k, q(0.018), z), 0.066, 0.066, 24, dyn);
            }
          // one bar swept along that line: rings that share their edges, so the bends stay smooth
          const unit = v => {
              const l = Math.hypot(...v) || 1;
              return v.map(x => x / l);
            },
            X = (a, b) => [
              a[1] * b[2] - a[2] * b[1],
              a[2] * b[0] - a[0] * b[2],
              a[0] * b[1] - a[1] * b[0],
            ],
            p = part(o, m, dyn),
            first = p.pos.length / 3,
            n = 24;
          let gone = 0,
            flat_ = unit(X(add(run[1], run[0], -1), [0, 0, 1]));
          run.forEach((a, i) => {
            const t = unit(add(run[Math.min(run.length - 1, i + 1)], run[Math.max(0, i - 1)], -1));
            {
              const l = t.reduce((s, x, y) => s + x * flat_[y], 0);
              flat_ = unit(add(flat_, t, -l));
            }
            /* carried along without twisting, also out of one plane */ const v = X(t, flat_);
            if (i) gone += Math.hypot(...add(a, run[i - 1], -1));
            for (let j = 0; j <= n; j++) {
              const f = (j / n) * 2 * Math.PI,
                N = flat_.map((x, y) => x * Math.cos(f) + v[y] * Math.sin(f));
              p.pos.push(...a.map((x, y) => x + N[y] * r));
              p.nor.push(...N);
              p.uv.push(f * r, gone);
              if (i && j) {
                const d = first + i * (n + 1) + j,
                  e = d - n - 1;
                p.idx.push(e - 1, e, d, e - 1, d, d - 1);
              }
            }
          });
          continue;
        }
        if (!o.pullRound) {
          B(m, [k - 0.045, k + 0.045], D(0.1, 0.18), h, dyn);
          for (const z of [h[0] + 0.25, h[1] - 0.33])
            B(m, [k - 0.04, k + 0.04], D(0, 0.1), [z, z + 0.08], dyn);
          continue;
        }
        const g = o.pullKnurl || 0,
          r = 0.047,
          c = 0.14,
          off = Math.max(0.29, g + 0.1);
        rod(o, m, P(k, q(c), h[0] + g), P(k, q(c), h[1] - g), r, r, 28, dyn);
        if (g) {
          knurl(o, m, P(k, q(c), h[0]), P(k, q(c), h[0] + g), r, dyn);
          knurl(o, m, P(k, q(c), h[1] - g), P(k, q(c), h[1]), r, dyn);
        }
        for (const z of [h[0] + off, h[1] - off])
          rod(o, m, P(k, q(0), z), P(k, q(c), z), 0.032, 0.032, 20, dyn);
      }
    };
    return { arc, bars };
  };
  // the leaves of a door with all that is on them, its stops, threshold and seals
  const doorIn = (o, { w, z, s0, s1, z1, trim, mid, B, P, nz, u, sides, sash }) => {
    const type = o.type || 'swing',
      leafMat = o.mat || 'trim',
      th = 0.146,
      into = o.into === 'right' ? -1 : 1,
      hinge = o.hinge === 'end' ? 1 : 0,
      isOpen = o.open ? 1 : 0;
    // a leaf with a small window cut into it. lite: from = distances from the closing edge, z = its heights, bars: { up, level } = shares of its width (from that edge) and of its height (from the top), wide = their width, deep = how far the glass lies behind the room side
    const peek = ([a, b], d, dyn) => {
      const L = o.lite,
        D = [d - th / 2, d + th / 2],
        h = [0.021, z1 - 0.012],
        e = hinge ? a : b,
        k = hinge ? 1 : -1,
        q = L.from.map(v => e + k * v).sort((x, y) => x - y),
        [p0, p1] = need(L.z, `door ${o.id}: lite.z`),
        n = [...w.v, 0],
        neg = n.map(v => -v),
        un = u.map(v => -v),
        rn = sides[0] || !sides[1] ? 1 : -1,
        F = v => d + rn * (th / 2 - v),
        out =
          L.outside && materials[L.outside]
            ? L.outside
            : o.outside && materials[o.outside]
              ? o.outside
              : leafMat;
      if (q[0] < a + 0.1 || q[1] > b - 0.1 || p0 < 0.2 || p1 > z1 - 0.1)
        warn(`the window in door "${o.id}" comes too close to the door's edge`, o.src);
      as({ g: nz, flat: u, at: P(a, D[0], h[0]) }, () => {
        for (const [y, N] of [
          [D[0], neg],
          [D[1], n],
        ])
          for (const [s, t] of [
            [[a, q[0]], h],
            [[q[1], b], h],
            [q, [h[0], p0]],
            [q, [p1, h[1]]],
          ])
            face(
              o,
              leafMat,
              [P(s[0], y, t[0]), P(s[1], y, t[0]), P(s[1], y, t[1]), P(s[0], y, t[1])],
              N,
              dyn,
            );
        for (const [s, N] of [
          [a, un],
          [b, u],
        ])
          face(
            o,
            leafMat,
            [P(s, D[0], h[0]), P(s, D[1], h[0]), P(s, D[1], h[1]), P(s, D[0], h[1])],
            N,
            dyn,
          );
        for (const [z, N] of [
          [h[0], [0, 0, -1]],
          [h[1], nz],
        ])
          face(o, leafMat, [P(a, D[0], z), P(b, D[0], z), P(b, D[1], z), P(a, D[1], z)], N, dyn);
      });
      const g = L.deep ?? 0.1,
        two = o.two;
      o.two = null; // the cut's four sides and the bars: the leaf's own wood up to the glass, the outdoor finish beyond it
      for (const [m, y] of [
        [leafMat, [F(0), F(g)]],
        [out, [F(g), F(th)]],
      ]) {
        for (const [s, N] of [
          [q[0], u],
          [q[1], un],
        ])
          face(o, m, [P(s, y[0], p0), P(s, y[1], p0), P(s, y[1], p1), P(s, y[0], p1)], N, dyn);
        for (const [z, N] of [
          [p0, nz],
          [p1, [0, 0, -1]],
        ])
          face(
            o,
            m,
            [P(q[0], y[0], z), P(q[1], y[0], z), P(q[1], y[1], z), P(q[0], y[1], z)],
            N,
            dyn,
          );
      }
      const c = (L.wide ?? 0.052) / 2,
        bars = L.bars || {},
        X = (bars.up || []).map(v => e + k * (L.from[0] + (L.from[1] - L.from[0]) * v)),
        W = L.from[1] - L.from[0],
        sh = x => (k * (x - e) - L.from[0]) / W,
        Z = (bars.level || []).map(v => {
          const [t, f = 0, g = 1] = [v].flat();
          return [p1 - (p1 - p0) * t, f, g];
        });
      for (const [m, y] of [
        [L.mat || leafMat, [F(g - 0.01), F(g - 0.04)]],
        [out, [F(g + 0.035), F(g + 0.01)]],
      ]) {
        const Y = y.sort((s, t) => s - t);
        for (const x of X) B(m, [x - c, x + c], Y, [p0, p1], dyn);
        const cut = [q[0], ...X.sort((s, t) => s - t).flatMap(x => [x - c, x + c]), q[1]];
        for (const [z, f, t] of Z)
          for (let i = 0; i < cut.length; i += 2)
            if (sh((cut[i] + cut[i + 1]) / 2) > f && sh((cut[i] + cut[i + 1]) / 2) < t)
              B(m, [cut[i], cut[i + 1]], Y, [z - c, z + c], dyn);
      }
      const rim = L.rim || 0,
        faces = [
          [L.mat || leafMat, F(g - 0.04), F(g - 0.01), F(g - 0.04)],
          [out, F(g + 0.035), F(g + 0.01), F(g + 0.035)],
        ]; // rim: a frame around the glass, level with the bars
      if (rim)
        for (const [m, y0, y1] of faces) {
          const Y = [y0, y1].sort((s, t) => s - t);
          for (const x of [q[0], q[1] - rim]) B(m, [x, x + rim], Y, [p0, p1], dyn);
          for (const z of [p0, p1 - rim]) B(m, [q[0] + rim, q[1] - rim], Y, [z, z + rim], dyn);
        }
      if (site.spacer && o.rooms.includes(null))
        edging(
          (m, s, D, h) => B(m, s, D, h, dyn),
          [q[0] + rim, q[1] - rim],
          [p0 + rim, p1 - rim],
          F(g),
          0.0095,
        );
      for (const { across, down, round, cover } of L.panes || [])
        if (round) {
          // a board between the bars with a round (or oval) hole
          const lap = v => (v < 1e-6 || v > 1 - 1e-6 ? rim : c),
            [x0, x1] = across
              .map((v, i) => e + k * (L.from[0] + W * v + (i ? -1 : 1) * lap(v)))
              .sort((s, t) => s - t),
            [z1_, z0_] = down.map((v, i) => p1 - (p1 - p0) * v + (i ? 1 : -1) * lap(v)),
            mx = (x0 + x1) / 2,
            mz = (z0_ + z1_) / 2,
            hx = (x1 - x0) / 2,
            hz = (z1_ - z0_) / 2,
            N = 64;
          const hole = i => {
              const t = (i / N) * 2 * Math.PI;
              return [mx + 0.97 * hx * Math.cos(t), mz + 0.97 * hz * Math.sin(t)];
            },
            edge = i => {
              const t = (i / N) * 2 * Math.PI,
                C = Math.cos(t),
                S = Math.sin(t),
                l = 1 / Math.max(Math.abs(C), Math.abs(S));
              return [mx + hx * C * l, mz + hz * S * l];
            };
          for (const [m, , back, front] of faces)
            as({ g: nz, flat: u, at: P(x0, front, z0_) }, () => {
              for (let i = 0; i < N; i++) {
                const [a1, a2, b2, b1] = [hole(i), hole(i + 1), edge(i + 1), edge(i)],
                  t = ((i + 0.5) / N) * 2 * Math.PI,
                  at = (v, y) => P(v[0], y, v[1]);
                face(
                  o,
                  m,
                  [a1, a2, b2, b1].map(v => at(v, front)),
                  front > back ? n : neg,
                  dyn,
                );
                face(
                  o,
                  m,
                  [at(a1, back), at(a2, back), at(a2, front), at(a1, front)],
                  [0, 1, 2].map(j => -Math.cos(t) * u[j] - Math.sin(t) * nz[j]),
                  dyn,
                );
              }
            });
          if (cover) {
            // a disc hanging from one screw above the hole; E turns it up and out of the way, past the side away from the door's edge
            const R = 0.97 * Math.max(hx, hz),
              r = R + 0.038,
              cz = mz + 0.015,
              hub = [mx, mz + R + 0.026],
              y0 = F(g - 0.042),
              y1 = F(g - 0.062),
              y2 = F(g - 0.068),
              front = y1 > y0 ? n : neg,
              own = {
                ...dyn,
                swing: dyn.ang,
                key: `${o.id} cover`,
                turns: `${o.id} cover`,
                hub: P(hub[0], y1, hub[1]),
                axis: w.v,
                ang: -k * Math.PI,
              };
            for (const [m, x, z, q, back, y] of [
              [L.mat || leafMat, mx, cz, r, y0, y1],
              [cover, ...hub, 0.017, y1, y2],
            ])
              as({ g: nz, flat: u, at: P(x - q, y, z - q) }, () => {
                const at = i => [
                    x + q * Math.cos((i / N) * 2 * Math.PI),
                    z + q * Math.sin((i / N) * 2 * Math.PI),
                  ],
                  V = (v, d) => P(v[0], d, v[1]);
                for (const [d, nn] of [
                  [y, front],
                  [back, front.map(v => -v)],
                ])
                  for (let i = 0; i < N; i++)
                    face(o, m, [V([x, z], d), V(at(i), d), V(at(i + 1), d)], nn, own);
                for (let i = 0; i < N; i++) {
                  const t = ((i + 0.5) / N) * 2 * Math.PI;
                  face(
                    o,
                    m,
                    [V(at(i), back), V(at(i + 1), back), V(at(i + 1), y), V(at(i), y)],
                    [0, 1, 2].map(j => Math.cos(t) * u[j] + Math.sin(t) * nz[j]),
                    own,
                  );
                }
              });
          }
        }
      let rest = [[0, 1, 0, 1]];
      const sheet = (m, /** @type {number[]} */ [s, t, f, h]) =>
        B(
          m,
          [s, t].map(v => e + k * (L.from[0] + W * v)).sort((x, y) => x - y),
          [F(g) - 0.01, F(g) + 0.01],
          [p1 - (p1 - p0) * h, p1 - (p1 - p0) * f],
          dyn,
        );
      for (const {
        across: [s, t],
        down: [f, h],
        glass,
      } of L.panes || []) {
        sheet(glass || L.glass || 'glass', [s, t, f, h]);
        rest = rest.flatMap(r => {
          const c = [Math.max(r[0], s), Math.min(r[1], t), Math.max(r[2], f), Math.min(r[3], h)];
          return c[0] >= c[1] || c[2] >= c[3]
            ? [r]
            : [
                [r[0], c[0], r[2], r[3]],
                [c[1], r[1], r[2], r[3]],
                [c[0], c[1], r[2], c[2]],
                [c[0], c[1], c[3], r[3]],
              ].filter(v => v[1] - v[0] > 1e-6 && v[3] - v[2] > 1e-6);
        });
      } // panes of another glass; their edges belong behind bars
      for (const r of rest) sheet(L.glass || 'glass', r);
      o.two = two;
    };
    const leaf = ([a, b], d, dyn) => {
      if (o.lite) return peek([a, b], d, dyn);
      if (o.style === 'glass') {
        const two = o.two;
        if (two) o.two = { ...two, o: w.at(0, d) };
        /* the two finishes meet at the glass */ sash(
          leafMat,
          [a, b],
          [0.021, z1 - 0.012],
          d,
          Math.min(o.stile ?? 0.35, (b - a) / 4),
          th,
          dyn,
        );
        o.two = two;
        return;
      }
      B(leafMat, [a, b], [d - th / 2, d + th / 2], [0.021, z1 - 0.012], dyn);
      if (o.style !== 'flush')
        for (const sd of [1, -1])
          for (const [h0, h1] of [
            [0.7, z1 * 0.42],
            [z1 * 0.5, z1 - 0.5],
          ]) {
            const D = sd > 0 ? [d + th / 2, d + th / 2 + 0.03] : [d - th / 2 - 0.03, d - th / 2];
            B(leafMat, [a + 0.4, b - 0.4], D, [h0, h1], dyn);
          }
    };
    const { arc, bars } = pullsOn(o, { z1, B, P, th });
    // butt hinges at the heights hinges.z: a plate let into the frame and one into the leaf's edge, their knuckles taking turns around a pin that stands in front of the gap, where the leaf turns
    const PIN = 0.024,
      butts = (e, k, dyn) => {
        const { z: at, high = 5 / 12, mat: m = 'steel' } = o.hinges,
          F = into > 0 ? w.a : w.b,
          Y = v => F + into * v,
          x0 = e + k * 0.005,
          N = 28,
          two = o.two;
        o.two = null;
        const ring = (mat, r, z0, z1, own) => {
          const V = (i, z) =>
            P(
              x0 + r * Math.cos((i / N) * 2 * Math.PI),
              Y(PIN) + r * Math.sin((i / N) * 2 * Math.PI),
              z,
            );
          for (let i = 0; i < N; i++) {
            const t = ((i + 0.5) / N) * 2 * Math.PI,
              c = Math.cos(t),
              s = Math.sin(t);
            face(
              o,
              mat,
              [V(i, z0), V(i + 1, z0), V(i + 1, z1), V(i, z1)],
              [0, 1, 2].map(j => c * u[j] + s * (w.v[j] || 0)),
              own,
            );
            for (const [z, q] of [
              [z0, -1],
              [z1, 1],
            ])
              face(o, mat, [P(x0, Y(PIN), z), V(i, z), V(i + 1, z)], [0, 0, q], own);
          }
        };
        const span = (p, q) => [p, q].sort((s, t) => s - t),
          dot = (mat, x, side, y, z, r, own) => {
            const V = i =>
              P(
                x,
                Y(y) + r * Math.cos((i / 20) * 2 * Math.PI),
                z + r * Math.sin((i / 20) * 2 * Math.PI),
              );
            for (let i = 0; i < 20; i++)
              face(
                o,
                mat,
                [P(x, Y(y), z), V(i), V(i + 1)],
                u.map(v => v * side),
                own,
              );
          };
        for (const c of at) {
          const lo = c - high / 2,
            step = high / 5;
          for (let i = 0; i < 5; i++)
            ring(
              m,
              0.0235,
              lo + i * step + 0.0008,
              lo + (i + 1) * step - 0.0008,
              i % 2 ? dyn : undefined,
            );
          ring(m, 0.012, lo, lo + high, undefined);
          ring(m, 0.019, lo - 0.008, lo, undefined);
          ring(m, 0.019, lo + high, lo + high + 0.008, undefined);
          for (const [x, side, own] of [
            [e + k * 0.0015, k, undefined],
            [e + k * 0.0085, -k, dyn],
          ]) {
            B(m, span(x, x - side * 0.002), span(Y(-0.125), Y(PIN * 0.6)), [lo, lo + high], own);
            [-0.4, -0.14, 0.14, 0.4].forEach((q, i) => {
              const y = i % 3 ? -0.092 : -0.045,
                z = c + q * high;
              dot('black', x + side * 0.0002, side, y, z, 0.0165, own);
              dot(m, x + side * 0.0004, side, y, z, 0.015, own);
              for (const [p, r] of [
                [0.009, 0.002],
                [0.002, 0.009],
              ])
                B(
                  'black',
                  span(x + side * 0.0004, x + side * 0.0007),
                  [Y(y) - p, Y(y) + p],
                  [z - r, z + r],
                  own,
                );
            });
          }
        }
        o.two = two;
      };
    const swing = (a, b, atEnd, n) => {
      const pin = (atEnd ? b : a) + (atEnd ? -1 : 1) * 0.005,
        piv = o.hinges
          ? w.at(pin, into > 0 ? w.a + PIN : w.b - PIN)
          : w.at(atEnd ? b : a, into > 0 ? w.a : w.b),
        dyn = {
          key: o.id + n,
          door: o.id,
          kind: 'swing',
          piv,
          ang: ((atEnd ? -1 : 1) * into * (o.angle ?? 88) * Math.PI) / 180,
          open: isOpen,
        },
        d = into > 0 ? w.a - th / 2 : w.b + th / 2;
      leaf([a + 0.01, b - 0.01], d, dyn);
      if (o.hinges) butts(atEnd ? b : a, atEnd ? -1 : 1, dyn);
      const ki = o.pullIn ?? 0.25,
        kx = atEnd ? a + ki : b - ki;
      if (o.pull) bars(kx, d, grip(dyn), atEnd ? 1 : -1);
      else if (o.knob !== false)
        for (const sd of [1, -1])
          B(
            'steel',
            [kx - 0.04, kx + 0.04],
            sd > 0 ? [d + th / 2, d + th / 2 + 0.16] : [d - th / 2 - 0.16, d - th / 2],
            [2.95, 3.03],
            grip(dyn),
          );
    };
    if (type === 'pivot') {
      const pv = s0 + (o.pivot ?? 0.5),
        dyn = {
          key: o.id,
          door: o.id,
          kind: 'swing',
          piv: w.at(pv, mid),
          ang: (into * (o.angle ?? 88) * Math.PI) / 180,
          open: isOpen,
        };
      leaf([s0 + 0.03, s1 - 0.03], mid, dyn);
      if (o.pull) bars(s1 - 0.375, mid, grip(dyn));
    }
    const slide = (a, b, d, by, n) =>
        leaf([a, b], d, {
          key: o.id + n,
          door: o.id,
          kind: 'slide',
          by: [w.u[0] * by, w.u[1] * by],
          open: isOpen,
        }),
      m = (s0 + s1) / 2;
    if (/^(swing|double)$/.test(type) && o.stop !== false) {
      // strips the leaf closes against, so no light comes in around it
      const d = into > 0 ? w.a - th : w.b + th,
        D = into > 0 ? [d - 0.06, d - 0.003] : [d + 0.003, d + 0.06],
        k = 0.09;
      B(trim, [s0, s0 + k], D, [0, z1]);
      B(trim, [s1 - k, s1], D, [0, z1]);
      B(trim, [s0 + k, s1 - k], D, [z1 - k, z1]);
      if (o.rooms.includes(null) && !o.threshold) B(trim, [s0 + k, s1 - k], D, [0, 0.06]); // threshold, on outside doors
      const F = into > 0 ? w.a : w.b,
        Y = v => F - into * v,
        two = o.two;
      o.two = null; // v = how far out from the room side of the wall
      if (o.threshold) {
        // a metal threshold as deep as the wall: grooved and sloping to the outside, a 1/2" ridge the leaf closes against, low under the leaf, and a thin edge over the floor
        const T = w.a - w.b,
          outward = into > 0 ? !sides[0] && sides[1] : !sides[1] && sides[0],
          [v0, v1] = [T + 0.025, th + 0.062],
          zt = v => 0.003 + (0.035 * (v0 - v)) / (v0 - v1),
          top = [
            [v0, -0.045],
            [v0, 0.003],
          ];
        for (let i = 1; i < 6; i++) {
          const v = v0 + ((v1 - v0) * i) / 6;
          top.push(
            [v + 0.006, zt(v + 0.006)],
            [v + 0.004, zt(v) - 0.005],
            [v - 0.004, zt(v) - 0.005],
            [v - 0.006, zt(v - 0.006)],
          );
        }
        top.push(
          [v1, 0.038],
          [th + 0.056, 0.0415],
          [th + 0.006, 0.0415],
          [th + 0.003, 0.038],
          [th + 0.003, 0.012],
          [0, 0.012],
          [-0.035, 0.001],
        );
        if (outward) {
          const r = Math.max(T, th + 0.05);
          top.splice(
            0,
            top.length,
            [r + 0.075, -0.045],
            [r + 0.075, 0.003],
            [r + 0.02, 0.036],
            [r + 0.012, 0.0415],
            [th + 0.006, 0.0415],
            [th + 0.003, 0.038],
            [th + 0.003, 0.015],
            [0, 0.013],
            [-0.03, 0.008],
            [-0.075, -0.012],
            [-0.075, -0.045],
          );
        } // the leaf opens to the outside: the ridge stands on its room side and slopes down to the floor
        as({ g: u, flat: u, at: P(s0, Y(top[0][0]), 0) }, () => {
          for (let i = 1; i < top.length; i++) {
            const [[a, p], [b, q]] = [top[i - 1], top[i]],
              l = Math.hypot(a - b, q - p),
              nn = [0, 1, 2].map(
                j => (((w.v[j] || 0) * into * (p - q)) / l) * 1 + (j === 2 ? (a - b) / l : 0),
              );
            face(
              o,
              o.threshold,
              [P(s0, Y(a), p), P(s1, Y(a), p), P(s1, Y(b), q), P(s0, Y(b), q)],
              nn,
            );
            if (a - b > EPS)
              for (const [x, e] of [
                [s0, -1],
                [s1, 1],
              ])
                face(
                  o,
                  o.threshold,
                  [P(x, Y(a), -0.045), P(x, Y(b), -0.045), P(x, Y(b), q), P(x, Y(a), p)],
                  u.map(c => c * e),
                );
          }
        });
      }
      if (o.seal)
        for (const [out, w0, w1] of [
          [0.007, 0.046, 0.082],
          [0.014, 0.054, 0.074],
        ]) {
          const V = [Y(th + 0.004), Y(th + 0.003 - out)].sort((s, t) => s - t),
            lo = o.threshold ? 0.04 : 0;
          for (const x of [
            [s0 + w0, s0 + w1],
            [s1 - w1, s1 - w0],
          ])
            B(o.seal, x, V, [lo, z1 - w0]);
          B(o.seal, [s0 + w1, s1 - w1], V, [z1 - w1, z1 - w0]);
        } // a soft strip in the stops; the closed leaf squeezes it flat
      o.two = two;
    }
    if (type === 'swing') swing(s0, s1, hinge, '');
    else if (type === 'double') {
      swing(s0, m, 0, 'a');
      swing(m, s1, 1, 'b');
    } else if (type === 'slider') {
      const k = hinge ? 1 : -1;
      leaf(k > 0 ? [m, s1] : [s0, m], mid - 0.08);
      {
        const q = k > 0 ? [m, s1] : [s0, m];
        solids.push({
          P: [w.at(q[0], mid - 0.15), w.at(q[1], mid - 0.15), w.at(q[1], mid), w.at(q[0], mid)],
          z0: z,
          z1: z + z1,
          door: o.id,
        });
      }
      slide(k > 0 ? s0 : m - 0.1, k > 0 ? m + 0.1 : s1, mid + 0.08, k * (o.width / 2), '');
    } else if (type === 'pocket') {
      if (o.lock || o.jamb)
        pocketSet(o, w, { s0, s1, z1, mid, th, k: hinge ? -1 : 1, isOpen, leafMat, trim, P, B });
      else slide(s0, s1, mid, (hinge ? 1 : -1) * (o.width - 0.1), '');
    } else if (type !== 'pivot') warn(`door "${o.id}": unknown type "${type}"`, o.src);
  };
  return { doorIn };
}
