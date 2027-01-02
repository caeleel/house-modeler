// Windows that open and cabinet doors (`casement`), and the metal strip between the sheets of double glass (`spacer`)
import { dist } from './geom.js';
import { add } from './begin.js';

/** @param {import('./steps.d.ts').Wires} b */
export function sashes(b) {
  const { casements, site, warn, need, grip, dot, as, face, boxIn, kit, world, owner, rod } = b;
  // the metal strip between the two sheets of double glass, seen all around the edge: 1/2" deep, 1/8" of it beyond the frame. points = corners of the glass one sees, in one plane
  const SP = 0.0208,
    OUT = 0.0115;
  kit.spacer = o => {
    const g = owner(o, 'spacer'),
      Q = need(o.points, 'spacer: points').map(world),
      m = o.mat || site.spacer || 'satin aluminum',
      n = Q.length,
      one = v => {
        const l = Math.hypot(...v) || 1;
        return v.map(x => x / l);
      },
      X = (a, b) => [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
      ],
      N = one(X(add(Q[1], Q[0], -1), add(Q[2], Q[0], -1))),
      dir = Q.map((q, i) => one(add(Q[(i + 1) % n], q, -1))),
      inn = dir.map(d => X(N, d));
    const I = Q.map((q, i) => {
        const a = inn[(i + n - 1) % n],
          b = inn[i],
          k = OUT / (1 + dot(a, b));
        return q.map((v, j) => v + (a[j] + b[j]) * k);
      }),
      at = (p, s) => p.map((v, j) => v + N[j] * SP * s);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      as({ g: dir[i], at: Q[i] }, () => {
        for (const s of [1, -1])
          face(
            g,
            m,
            [at(Q[i], s), at(Q[j], s), at(I[j], s), at(I[i], s)],
            N.map(v => v * s),
          );
        face(g, m, [at(I[i], 1), at(I[j], 1), at(I[j], -1), at(I[i], -1)], inn[i]);
      });
    }
  };
  const edging = (B, [a, b], [p, q], d, deep = SP) => {
    const m = site.spacer,
      D = [d - deep, d + deep];
    B(m, [a, a + OUT], D, [p, q]);
    B(m, [b - OUT, b], D, [p, q]);
    B(m, [a + OUT, b - OUT], D, [p, p + OUT]);
    B(m, [a + OUT, b - OUT], D, [q - OUT, q]);
  };
  // hinged window sash that opens and closes (E): from/to = its two edges in plan, hinge at 'start' (from) or 'end', swings to the 'left' or 'right' seen walking from `from` to `to`
  kit.casement = o => {
    const g = owner(o, 'casement'),
      a = world(need(o.from, 'casement: from')),
      b = world(need(o.to, 'casement: to')),
      [z0, z1] = need(o.z, 'casement: z'),
      L = dist(a, b),
      u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L],
      v = [-u[1], u[0]],
      th = 0.146,
      r = o.rail ?? 0.15,
      m = o.mat || 'trim',
      end = o.hinge === 'end',
      side = o.swing === 'right' ? -1 : 1,
      fr = { o: a, u, v, z: a[2] },
      id = o.id || g.id;
    if (casements.some(c => c.id === id))
      warn(`two casements are called "${id}"; put each in its own object`);
    const at = (s, d) => [a[0] + u[0] * s + v[0] * d, a[1] + u[1] * s + v[1] * d],
      dyn = {
        key: `casement ${id}`,
        door: id,
        kind: 'swing',
        piv: at(end ? L : 0, (side * th) / 2),
        ang: ((end ? -1 : 1) * side * (o.angle ?? 85) * Math.PI) / 180,
        open: o.open ? 1 : 0,
        wall: { u, v },
      },
      plane = () =>
        casements.push({
          id,
          P: [
            [...at(0, 0), a[2] + z0],
            [...at(L, 0), a[2] + z0],
            [...at(L, 0), a[2] + z1],
            [...at(0, 0), a[2] + z1],
          ],
        });
    if (o.both) {
      dyn.both = v.map(k => k * side);
      dyn.piv = at(end ? L : 0, 0);
    } // opens away from whoever pushes it
    if (o.frameless) {
      // a shower door: a bare sheet of 3/8" glass, hinges clamped on it (their heights), a bar on both sides
      // each hinge: a plate on the wall with a block standing out from it, which stay put, and around that block a U-shaped clamp on both faces of the glass, which is notched there; the clamp turns on a pin through the block. ax = pin from the edge of the glass, cut = depth of the notch
      const X = s => (end ? L - s : s),
        B = (mat, s, d, z, dyn) => boxIn(g, mat, fr, end ? [L - s[1], L - s[0]] : s, d, z, dyn),
        t = 0.0156,
        gap = o.gap ?? 0.02,
        ax = 0.065,
        cut = 0.108,
        n = 0.066,
        H = 0.146,
        hs = (o.hinges || [z0 + 0.75, z1 - 0.75]).toSorted((p, q) => p - q),
        V3 = (s, d, z) => [...at(X(s), d), a[2] + z];
      dyn.piv = at(X(ax), 0);
      const bar = (mat, s, d, z, r, dyn) =>
          rod(g, mat, V3(s[0], d[0], z[0]), V3(s[1], d[1], z[1]), r, r, 24, dyn),
        pane = (s, d, z) => {
          const i = s[0] === s[1] ? 0 : z[0] === z[1] ? 2 : 1,
            q =
              i === 0
                ? [
                    [s[0], d[0], z[0]],
                    [s[0], d[1], z[0]],
                    [s[0], d[1], z[1]],
                    [s[0], d[0], z[1]],
                  ]
                : i === 2
                  ? [
                      [s[0], d[0], z[0]],
                      [s[1], d[0], z[0]],
                      [s[1], d[1], z[0]],
                      [s[0], d[1], z[0]],
                    ]
                  : [
                      [s[0], d[0], z[0]],
                      [s[1], d[0], z[0]],
                      [s[1], d[0], z[1]],
                      [s[0], d[0], z[1]],
                    ];
          const out =
            i === 0
              ? u.map(k => k * (end ? -1 : 1) * (s[0] ? 1 : -1)).concat(0)
              : i === 2
                ? [0, 0, z[0] === z0 ? -1 : 1]
                : v.map(k => k * Math.sign(d[0])).concat(0);
          face(
            g,
            o.glass || 'glass',
            q.map(p => V3(...p)),
            out,
            dyn,
          );
        };
      const free = [z0, ...hs.flatMap(z => [z - n, z + n]), z1];
      for (const d of [-t, t]) {
        pane([cut, L], [d, d], [z0, z1]);
        for (let i = 0; i < free.length; i += 2) pane([0, cut], [d, d], [free[i], free[i + 1]]);
      }
      pane([L, L], [-t, t], [z0, z1]);
      for (const z of [z0, z1]) pane([0, L], [-t, t], [z, z]);
      for (const z of hs) {
        B(m, [-gap, -gap + 0.0165], [-0.083, 0.083], [z - H, z + H]);
        B(m, [-gap + 0.0165, ax], [-0.034, 0.034], [z - 0.058, z + 0.058]);
        bar(m, [ax, ax], [0, 0], [z - 0.058, z + 0.058], 0.034);
        bar(m, [ax, ax], [0, 0], [z - n, z + n], 0.012);
        for (const k of [-1, 1]) {
          const d = k < 0 ? [-0.036, -t] : [t, 0.036];
          B(m, [cut, 0.2], d, [z - H, z + H], dyn);
          for (const [p, q] of [
            [z - H, z - n],
            [z + n, z + H],
          ])
            B(m, [0.013, cut], d, [p, q], dyn);
          for (const q of [-0.09, 0.09])
            bar('black', [0.155, 0.155], [k * 0.035, k * 0.0364], [z + q, z + q], 0.011, dyn);
        }
        for (const [p, q] of [
          [z - n - 0.014, z - n],
          [z + n, z + n + 0.014],
        ])
          B(m, [0.013, cut], [-t, t], [p, q], dyn);
        B(m, [cut, cut + 0.014], [-t, t], [z - n - 0.014, z + n + 0.014], dyn);
      } // the clamp's inside, closing the notch
      const h = z0 + (z1 - z0) * 0.5;
      for (const k of [-1, 1]) {
        const d = (p, q) => /** @type {Vec2} */ (k < 0 ? [-q, -p] : [p, q]);
        for (const z of [h - 0.25, h + 0.22])
          B(m, [L - 0.2, L - 0.17], d(t, 0.13), [z, z + 0.03], grip(dyn));
        B(m, [L - 0.205, L - 0.165], d(0.13, 0.17), [h - 0.3, h + 0.3], grip(dyn));
      }
      return plane();
    }
    if (o.leaf) {
      // a cabinet door lying on the wall: a sheet (mirror) on both faces with a slightly narrower edge between them; it turns about its front corner
      const t = o.leaf.thick ?? 0.078,
        s = 0.012,
        n = 0.015,
        d = (p, q) => /** @type {Vec2} */ (side > 0 ? [p, q] : [-q, -p]);
      dyn.piv = at(end ? L : 0, side * t);
      if (o.leaf.back === m)
        boxIn(
          g,
          m,
          fr,
          [0, L],
          d(0, t),
          [z0, z1],
          dyn,
        ); /* the same on both faces: one solid board */
      else {
        boxIn(g, m, fr, [0, L], d(t - s, t), [z0, z1], dyn);
        boxIn(g, o.leaf.back || m, fr, [0, L], d(0, s), [z0, z1], dyn);
        boxIn(g, o.leaf.edge || 'steel', fr, [n, L - n], d(s, t - s), [z0 + n, z1 - n], dyn);
      }
      if (o.leaf.pull) {
        const [p, q] = o.leaf.pull,
          X = end ? 0.12 : L - 0.12,
          y = side * (t + 0.06),
          V = (d, z) => [...at(X, d), a[2] + z],
          bar = (d, z, r) =>
            rod(g, o.leaf.pullMat || 'black', V(d[0], z[0]), V(d[1], z[1]), r, r, 16, grip(dyn));
        bar([y, y], [p, q], 0.02);
        for (const z of [p + 0.06, q - 0.06]) bar([side * t, y], [z, z], 0.014);
      } // a bar on two posts, near the free edge
      return plane();
    }
    if (o.outside)
      g.two = { mat: o.outside, mats: new Set([m]), o: at(0, 0), v: v.map(k => k * side) };
    const B = (mat, s, d, z) => boxIn(g, mat, fr, s, d, z, dyn),
      D = [-th / 2, th / 2],
      e = 0.012;
    B(m, [e, r], D, [z0 + e, z1 - e]);
    B(m, [L - r, L - e], D, [z0 + e, z1 - e]);
    B(m, [r, L - r], D, [z0 + e, z0 + r]);
    B(m, [r, L - r], D, [z1 - r, z1 - e]);
    delete g.two;
    B(o.glass || 'glass', [r, L - r], [-0.01, 0.01], [z0 + r, z1 - r]);
    if (site.spacer && o.outside) edging(B, [r, L - r], [z0 + r, z1 - r], 0);
    if (o.lock) {
      // a window handle that works a lock hidden in the sash's edge. Closed, only the handle shows: a rounded plate, a neck and a flat lever pointing down. Open, one sees a metal strip with three pins on the edge, slotted plates for them in the frame, and at the foot the rails of the friction hinges that hold it where it is left
      const M = o.lock,
        X = s => (end ? L - s : s),
        c = L - r / 2,
        h = z0 + (z1 - z0) * 0.5,
        d = k => -side * (th / 2 + k),
        P = (s, k, z) => [...at(X(s), k), a[2] + z],
        G = grip(dyn),
        out = [...v.map(k => k * -side), 0],
        N = 10;
      const flat = (z, w, k0, k1) => {
        const O = [
            [1, z[1] - w],
            [-1, z[0] + w],
          ].flatMap(([q, m]) =>
            Array.from({ length: N + 1 }, (_, i) => {
              const t = (i / N) * Math.PI;
              return [c + q * w * Math.cos(t), m + q * w * Math.sin(t)];
            }),
          ),
          mid = (z[0] + z[1]) / 2;
        face(
          g,
          'black',
          O.map(([s, q]) => P(s, d(k1), q)),
          out,
          G,
        );
        O.forEach(([s0, q0], i) => {
          const [s1, q1] = O[(i + 1) % O.length],
            ds = q1 - q0,
            dq = s0 - s1,
            l = Math.hypot(ds, dq);
          if (l > 1e-6) {
            const n = ds * (s0 - c) + dq * (q0 - mid) < 0 ? -1 : 1,
              e = end ? -1 : 1;
            face(
              g,
              'black',
              [P(s0, d(k0), q0), P(s1, d(k0), q1), P(s1, d(k1), q1), P(s0, d(k1), q0)],
              [((u[0] * ds) / l) * n * e, ((u[1] * ds) / l) * n * e, (dq / l) * n],
              G,
            );
          }
        });
        face(
          g,
          'black',
          O.map(([s, q]) => P(s, d(k0), q)),
          out.map(q => -q),
          G,
        );
      };
      flat([h - 0.11, h + 0.11], 0.046, 0, 0.034);
      rod(g, 'black', P(c, d(0.034), h), P(c, d(0.125), h), 0.027, 0.027, 24, G);
      flat([h - 0.39, h + 0.032], 0.032, 0.1, 0.135);
      const S = (mat, s, q, z, dy) => boxIn(g, mat, fr, end ? [L - s[1], L - s[0]] : s, q, z, dy),
        zs = [z0 + 0.28, h, z1 - 0.28];
      S(M, [L - e, L - e + 0.002], [-0.027, 0.027], [z0 + 0.1, z1 - 0.1], dyn);
      for (const z of zs) {
        rod(g, M, P(L - e + 0.002, 0, z - 0.03), P(L - 0.003, 0, z - 0.03), 0.013, 0.013, 16, dyn);
        S(M, [L - 0.0015, L], [-0.032, 0.032], [z - 0.14, z + 0.08]);
        S('black', [L - 0.0022, L - 0.0015], [-0.014, 0.014], [z - 0.1, z + 0.04]);
      }
      S(M, [0.06, L * 0.55], [-0.03, 0.03], [z0, z0 + 0.003]);
      S(M, [0.06, L * 0.55], [-0.025, 0.025], [z0 + e - 0.002, z0 + e], dyn);
      S(M, [0.06, L * 0.55], [-0.03, 0.03], [z1 - 0.003, z1]);
      return plane();
    }
    const k = end ? r / 2 : L - r / 2,
      h = z0 + (z1 - z0) * 0.4,
      f = d => (side > 0 ? [-d[1], -d[0]] : d),
      H = (s, d, z) => boxIn(g, 'black', fr, s, d, z, grip(dyn));
    H([k - 0.03, k + 0.03], f([th / 2, th / 2 + 0.07]), [h, h + 0.07]);
    H([k - 0.025, k + 0.025], f([th / 2 + 0.05, th / 2 + 0.09]), [h, h + 0.38]); // handle on the inside
    plane();
  };
  return { SP, OUT, edging };
}
