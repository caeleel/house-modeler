// Solid pieces: boxes, prisms, round bars, turned shapes, beams, panes
import { ccw, dist, rect, triangulate, withHoles } from './geom.js';
import { here, add } from './begin.js';

/** @param {import('./steps.d.ts').Things} b */
export function shapes(b) {
  const { materials, now, warn, need, part, dot, as, face, boxIn, kit, world, F, owner, bump } = b;
  kit.box = (/** @type {any} */ o) => {
    const m = o.mat || 'white';
    for (const k of 'xyz') {
      need(o[k], `box: ${k}`);
      o[k].forEach(v => need(v, `box: ${k}`));
      if (o[k][1] <= o[k][0]) warn(`box: ${k} runs backwards or is empty`);
    }
    if (o.tip) {
      // leaning: turned about a level line through `at`, [x, z] for axis 'y' or [y, z] for axis 'x'; the top moves toward + for positive degrees
      const c = o.tip.axis === 'x' ? 1 : 0,
        t = (need(o.tip.deg, 'box tip: deg') * Math.PI) / 180,
        [p, q] = need(o.tip.at, 'box tip: at'),
        turn = v => {
          const r = v.slice(),
            a = v[c] - p,
            b = v[2] - q;
          r[c] = p + a * Math.cos(t) + b * Math.sin(t);
          r[2] = q - a * Math.sin(t) + b * Math.cos(t);
          return world(r);
        },
        B = [o.x, o.y, o.z],
        C = (i, j, k) => turn([o.x[i], o.y[j], o.z[k]]),
        l = B.map(v => v[1] - v[0]),
        n = l.indexOf(Math.max(...l)),
        e = [0, 0, 0],
        w = owner(o, 'box');
      e[n] = 1;
      const g = add(C(...e), C(0, 0, 0), -1).map(v => v / l[n]),
        mid = [0, 1, 2].map(k => (C(0, 0, 0)[k] + C(1, 1, 1)[k]) / 2);
      as({ g, at: C(0, 0, 0) }, () => {
        for (let a = 0; a < 3; a++)
          for (const s of [0, 1]) {
            const f = [
              [0, 0],
              [1, 0],
              [1, 1],
              [0, 1],
            ].map(([i, j]) => {
              const v = [0, 0, 0];
              v[a] = s;
              v[(a + 1) % 3] = i;
              v[(a + 2) % 3] = j;
              return C(...v);
            });
            face(
              w,
              m,
              f,
              [0, 1, 2].map(k => f.reduce((x, q) => x + q[k], 0) / 4 - mid[k]),
            );
          }
      });
      if (o.solid === true) warn('a leaning box cannot stop people; add a plain one', w.src);
      return;
    }
    boxIn(owner(o, 'box'), m, F(), o.x, o.y, o.z);
    bump(o, rect([o.x[0], o.y[0], o.x[1], o.y[1]]), o.z);
  };
  // a board standing upright with any outline: drawn from the side, [y, z] with x: [from, to] or [x, z] with y: [from, to]
  const upright = (/** @type {any} */ o) => {
    const w = owner(o, 'prism'),
      P = ccw(need(o.outline, 'prism: outline')),
      m = o.mat || 'white',
      f = F(),
      k = o.x || o.y,
      at = (p, d) => (o.x ? [d, ...p] : [p[0], d, p[1]]),
      dir = v => [f.u[0] * v[0] + f.v[0] * v[1], f.u[1] * v[0] + f.v[1] * v[1], v[2]];
    if (!(k[1] > k[0])) warn(`prism: ${o.x ? 'x' : 'y'} runs backwards or is empty`, w.src);
    const [a, b] = [0, 1].map(i => [Math.min(...P.map(p => p[i])), Math.max(...P.map(p => p[i]))]),
      run = o.x ? [0, 1, 0] : [1, 0, 0],
      l = [k[1] - k[0], a[1] - a[0], b[1] - b[0]],
      g = [o.x ? [1, 0, 0] : [0, 1, 0], run, [0, 0, 1]][l.indexOf(Math.max(...l))];
    as({ g: dir(g), flat: dir(run), at: world(at([a[0], b[0]], k[0])) }, () => {
      const H = (o.holes || []).map(h => [...ccw(h)].reverse());
      for (const t of triangulate(H.length ? withHoles(P, H) : P))
        for (const i of [0, 1])
          face(
            w,
            m,
            t.map(p => world(at(p, k[i]))),
            dir(o.x ? [i ? 1 : -1, 0, 0] : [0, i ? 1 : -1, 0]),
          );
      for (const E of [P, ...H])
        E.forEach((p, i) => {
          const q = E[(i + 1) % E.length];
          face(
            w,
            m,
            [world(at(p, k[0])), world(at(q, k[0])), world(at(q, k[1])), world(at(p, k[1]))],
            dir(at([q[1] - p[1], p[0] - q[0]], 0)),
          );
        });
    });
    bump(o, o.x ? rect([k[0], a[0], k[1], a[1]]) : rect([a[0], k[0], a[1], k[1]]), b);
  };
  kit.prism = (/** @type {any} */ o) => {
    if (o.x || o.y) return upright(o);
    const w = owner(o, 'prism'),
      P = ccw(need(o.outline, 'prism: outline')),
      m = o.mat || 'white',
      f = F(),
      z = need(o.z, 'prism: z');
    const xs = P.map(p => p[0]),
      ys = P.map(p => p[1]),
      l = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), z[1] - z[0]],
      g = [
        [...f.u, 0],
        [...f.v, 0],
        [0, 0, 1],
      ][l.indexOf(Math.max(...l))];
    as({ g, flat: l[0] >= l[1] ? [...f.u, 0] : [...f.v, 0], at: world([...P[0], z[0]]) }, () => {
      const H = (o.holes || []).map(h => [...ccw(h)].reverse());
      for (const t of triangulate(H.length ? withHoles(P, H) : P))
        for (const k of [0, 1])
          face(
            w,
            m,
            t.map(p => world([...p, z[k]])),
            [0, 0, k ? 1 : -1],
          );
      for (const P of H)
        if (P.length >= 24 && now.holder) {
          const R = [...P, P[0]],
            l = [0];
          R.forEach((p, i) => {
            if (i) l.push(l[i - 1] + dist(p, R[i - 1]));
          });
          kit.cloth({
            grid: [R.length, 2, z.flatMap(h => R.flatMap(p => [...p, h]))],
            uv: z.flatMap(h => l.flatMap(s => [s, h])),
            mat: m,
            around: true,
            smooth: false,
          });
        } else
          P.forEach((p, i) => {
            const q = P[(i + 1) % P.length],
              n = [q[1] - p[1], p[0] - q[0]];
            face(
              w,
              m,
              [world([...p, z[0]]), world([...q, z[0]]), world([...q, z[1]]), world([...p, z[1]])],
              [f.u[0] * n[0] + f.v[0] * n[1], f.u[1] * n[0] + f.v[1] * n[1], 0],
            );
          }); // the insides of the holes; a round one is one sheet, so its shade runs on evenly
      let run = 0;
      P.forEach((p, i) => {
        const q = P[(i + 1) % P.length],
          n = [q[1] - p[1], p[0] - q[0]],
          A = world([...p, 0]),
          s = run,
          side = () =>
            face(
              w,
              m,
              [world([...p, z[0]]), world([...q, z[0]]), world([...q, z[1]]), world([...p, z[1]])],
              [f.u[0] * n[0] + f.v[0] * n[1], f.u[1] * n[0] + f.v[1] * n[1], 0],
            );
        run += Math.hypot(...n);
        if (o.wrap)
          as({ wrap: true, uv: c => [s + Math.hypot(c[0] - A[0], c[1] - A[1]), c[2]] }, side);
        else side();
      });
    });
    bump(o, P, z);
  };
  // surface between two rings; smooth normals
  function rings(w, mat, A, B, nor, dyn) {
    const p = part(w, mat, dyn),
      n = A.length - 1,
      s = p.pos.length / 3;
    for (let i = 0; i <= n; i++)
      for (const [R, v] of [
        [A, 0],
        [B, 1],
      ]) {
        p.pos.push(...R[i]);
        p.nor.push(...nor[i]);
        p.uv.push((i / n) * dist(A[0], A[n >> 1]) * 1.57, v * Math.hypot(...add(B[0], A[0], -1)));
      }
    for (let i = 0; i < n; i++) {
      const a = s + i * 2;
      p.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const rod = (w, mat, a, b, r0, r1, seg = 20, dyn) => {
    const d = add(b, a, -1),
      L = Math.hypot(...d) || 1,
      D = d.map(v => v / L),
      h = Math.abs(D[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1],
      X = [D[1] * h[2] - D[2] * h[1], D[2] * h[0] - D[0] * h[2], D[0] * h[1] - D[1] * h[0]],
      xl = Math.hypot(...X),
      U = X.map(v => v / xl),
      V = [D[1] * U[2] - D[2] * U[1], D[2] * U[0] - D[0] * U[2], D[0] * U[1] - D[1] * U[0]];
    const N = Array.from({ length: seg + 1 }, (_, i) => {
        const t = (i / seg) * Math.PI * 2;
        return U.map((x, k) => x * Math.cos(t) + V[k] * Math.sin(t));
      }),
      A = N.map(n => add(a, n, r0)),
      B = N.map(n => add(b, n, r1));
    rings(w, mat, A, B, N, dyn);
    if (r0 > 0)
      face(
        w,
        mat,
        A.slice(0, -1),
        D.map(v => -v),
        dyn,
      );
    if (r1 > 0) face(w, mat, B.slice(0, -1), D, dyn);
  };
  // a round bar with slanted grooves for grip. Real grooves; the soft light takes it for a plain round bar (flat)
  const knurl = (
    w,
    mat,
    a,
    b,
    r,
    dyn,
    n = Math.max(12, Math.round(r * 560)),
    depth = Math.min(0.0045, r * 0.09),
  ) => {
    const d = add(b, a, -1),
      L = Math.hypot(...d),
      D = d.map(v => v / L),
      h = Math.abs(D[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1],
      X = [D[1] * h[2] - D[2] * h[1], D[2] * h[0] - D[0] * h[2], D[0] * h[1] - D[1] * h[0]],
      xl = Math.hypot(...X),
      U = X.map(v => v / xl),
      V = [D[1] * U[2] - D[2] * U[1], D[2] * U[0] - D[0] * U[2], D[0] * U[1] - D[1] * U[0]];
    const p = part(w, mat, dyn, 'knurl'),
      flat = (p.flat ||= { pos: [], nor: [] }),
      first = p.pos.length / 3,
      m = n * 6,
      turn = Math.tan(Math.PI / 7) / r,
      k = Math.max(2, Math.ceil((L * turn) / 0.12)),
      ends = [];
    for (let i = 0; i <= k; i++) {
      const z = (L * i) / k,
        ring = [];
      for (let j = 0; j <= m; j++) {
        const t = (j / m) * 2 * Math.PI + z * turn,
          c = (j / m) * n * 2 * Math.PI,
          q = r - depth * (0.5 - 0.5 * Math.cos(c)),
          s = depth * 0.5 * n * Math.sin(c),
          R = U.map((x, e) => x * Math.cos(t) + V[e] * Math.sin(t)),
          T = U.map((x, e) => -x * Math.sin(t) + V[e] * Math.cos(t)),
          N = R.map((x, e) => x + (s / r) * T[e] - s * turn * D[e]),
          l = Math.hypot(...N),
          o = add(a, D, z),
          P = add(o, R, q);
        ring.push(P);
        p.pos.push(...P);
        p.nor.push(...N.map(v => v / l));
        p.uv.push(t * r, z);
        flat.pos.push(...add(o, R, r));
        flat.nor.push(...R);
      }
      if (i === 0 || i === k) ends.push(ring.slice(0, -1));
    }
    for (let i = 0; i < k; i++)
      for (let j = 0; j < m; j++) {
        const e = first + i * (m + 1) + j,
          f = e + 1,
          g = e + m + 1;
        p.idx.push(e, f, g + 1, e, g + 1, g);
      }
    face(
      w,
      mat,
      ends[0],
      D.map(v => -v),
      dyn,
    );
    face(w, mat, ends[1], D, dyn);
  };
  kit.cyl = o => {
    need(o.r, 'cyl: r');
    rod(
      owner(o, 'cyl'),
      o.mat || 'white',
      world([...need(o.at, 'cyl: at'), need(o.z, 'cyl: z')[0]]),
      world([...o.at, o.z[1]]),
      o.r,
      o.r2 ?? o.r,
      o.seg || 28,
    );
    bump(o, rect([o.at[0] - o.r, o.at[1] - o.r, o.at[0] + o.r, o.at[1] + o.r]), o.z);
  };
  kit.rod = o =>
    rod(
      owner(o, 'rod'),
      o.mat || 'steel',
      world(need(o.from, 'rod: from')),
      world(need(o.to, 'rod: to')),
      need(o.r, 'rod: r'),
      o.r,
      o.seg || 12,
    );

  kit.knurl = o =>
    knurl(
      owner(o, 'knurl'),
      o.mat || 'steel',
      world(need(o.from, 'knurl: from')),
      world(need(o.to, 'knurl: to')),
      need(o.r, 'knurl: r'),
      null,
      o.grooves,
    );

  // turned on a wheel, such as a pot: profile = [[radius, z], ...] from the middle of the foot, up the outside, over the rim and down the inside
  // `even: true` on a tube or lathe: the soft light gets one grid around it, like cloth, instead of one for each way it faces, which shows as facets on something slim and shiny seen from close by. At least 8 nodes around, so its two ends are joined (`smooth` in app/light-core.js)
  const evenly = (w, m) => {
      const p = part(w, m, null, 'even');
      p.weave ||= [];
      p.shade ||= [];
      p.flat = { pos: p.pos, nor: p.nor };
      return p;
    },
    AROUND = 1.5,
    ALONG = 2;
  // a round bar bent along points, in one piece, so its bends are smooth
  kit.tube = o => {
    const w = owner(o, 'tube'),
      m = o.mat || 'steel',
      r = need(o.r, 'tube: r'),
      n = o.seg || 16,
      Q = need(o.points, 'tube: points')
        .map(world)
        .filter((q, i, a) => !i || Math.hypot(...add(q, a[i - 1], -1)) > 1e-5);
    if (Q.length < 2) throw new Error(`tube: needs two different points (${here()})`);
    const unit = a => {
        const l = Math.hypot(...a) || 1;
        return a.map(v => v / l);
      },
      cross = (a, b) => [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
      ],
      D = Q.slice(1).map((q, i) => unit(add(q, Q[i], -1))),
      p = o.even ? evenly(w, m) : part(w, m),
      first = p.pos.length / 3,
      sheet = o.even && p.weave.length ? p.weave.at(-3) + 1 : 0;
    let u = unit(cross(D[0], Math.abs(D[0][2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])),
      run = 0;
    const rings = [];
    Q.forEach((q, i) => {
      const a = D[Math.max(0, i - 1)],
        b = D[Math.min(D.length - 1, i)],
        t = unit(add(a, b, 1)),
        k = 1 / Math.max(0.5, dot(t, a));
      if (i) run += Math.hypot(...add(q, Q[i - 1], -1));
      u = unit(add(u, t, -dot(u, t)));
      const v = cross(t, u),
        out = unit(add(b, a, -1)),
        ring = []; // k: a ring at a bend is stretched toward the outside, so the bar keeps its thickness
      for (let j = 0; j <= n; j++) {
        const c = (j / n) * 2 * Math.PI,
          N = [0, 1, 2].map(x => u[x] * Math.cos(c) + v[x] * Math.sin(c)),
          s = k > 1.0001 ? dot(N, out) * (k - 1) : 0,
          P = q.map((x, y) => x + (N[y] + out[y] * s) * r);
        ring.push(P);
        p.pos.push(...P);
        p.nor.push(...N);
        p.uv.push((j / n) * 2 * Math.PI * r, run);
        if (o.even) {
          p.weave.push(sheet, (j / n) * AROUND, run * ALONG);
          p.shade.push(1);
        }
      }
      rings.push(ring.slice(0, n));
    });
    for (let i = 0; i < Q.length - 1; i++)
      for (let j = 0; j < n; j++) {
        const a = first + i * (n + 1) + j,
          b = a + 1,
          c = a + n + 1,
          d = c + 1;
        p.idx.push(a, b, d, a, d, c);
      }
    face(
      w,
      m,
      rings[0],
      D[0].map(v => -v),
    );
    face(w, m, rings.at(-1), D.at(-1));
  };
  kit.lathe = o => {
    const w = owner(o, 'lathe'),
      Q = need(o.profile, 'lathe: profile'),
      [cx, cy] = need(o.at, 'lathe: at'),
      n = o.seg || 32,
      R = Math.max(...Q.map(q => q[0])),
      wide = Math.max(1, Math.round((2 * Math.PI * R) / 3)) * 3,
      p = o.even ? evenly(w, o.mat || 'white') : part(w, o.mat || 'white'),
      f = F();
    let sheet = o.even && p.weave.length ? p.weave.at(-3) + 1 : 0; // patterns repeat every 3 feet or so: a whole number of times around leaves no seam
    const N = Q.slice(1).map((q, i) => {
        const d = [q[0] - Q[i][0], q[1] - Q[i][1]],
          l = Math.hypot(...d) || 1;
        return [d[1] / l, -d[0] / l];
      }),
      soft = (a, b) => {
        if (!b || a[0] * b[0] + a[1] * b[1] < 0.75) return a;
        const s = [a[0] + b[0], a[1] + b[1]],
          l = Math.hypot(...s);
        return s.map(v => v / l);
      };
    let run = 0;
    N.forEach((m, i) => {
      const A = Q[i],
        B = Q[i + 1],
        l = dist(A, B),
        s = p.pos.length / 3;
      if (o.even && i && soft(m, N[i - 1]) === m) sheet++;
      /* a new grid past every sharp edge */ for (let k = 0; k <= n; k++) {
        const a = (k / n) * 2 * Math.PI,
          c = Math.cos(a),
          t = Math.sin(a);
        for (const [q, e, v] of [
          [A, soft(m, N[i - 1]), run],
          [B, soft(m, N[i + 1]), run + l],
        ]) {
          p.pos.push(...world([cx + c * q[0], cy + t * q[0], q[1]]));
          const x = c * e[0],
            y = t * e[0];
          p.nor.push(f.u[0] * x + f.v[0] * y, f.u[1] * x + f.v[1] * y, e[1]);
          p.uv.push((k / n) * wide, v);
          if (o.even) {
            p.weave.push(sheet, (k / n) * AROUND, v * ALONG);
            p.shade.push(1);
          }
        }
      }
      for (let k = 0; k < n; k++) {
        const a = s + k * 2;
        if (A[0] > 1e-6) p.idx.push(a, a + 2, a + 1);
        if (B[0] > 1e-6) p.idx.push(a + 1, a + 2, a + 3);
      }
      run += l;
    });
    bump(
      o,
      Array.from({ length: 12 }, (_, k) => [
        cx + Math.cos((k * Math.PI) / 6) * R,
        cy + Math.sin((k * Math.PI) / 6) * R,
      ]),
      [Math.min(...Q.map(q => q[1])), Math.max(...Q.map(q => q[1]))],
    );
  };

  // sloped member with plumb sides: from/to run along the middle of its top edge; w across, d deep
  kit.beam = o => {
    const a = need(o.from, 'beam: from'),
      b = need(o.to, 'beam: to'),
      h = need(o.w, 'beam: w') / 2,
      d = need(o.d, 'beam: d'),
      L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      n = [(-(b[1] - a[1]) / L) * h, ((b[0] - a[0]) / L) * h],
      g = owner(o, 'beam'),
      P = (p, s, dz) =>
        world([p[0] + n[0] * s, p[1] + n[1] * s, p[2] + dz + s * h * (o.lean || 0)]),
      m = o.mat || 'fir',
      Q = [
        P(a, 1, 0),
        P(b, 1, 0),
        P(b, -1, 0),
        P(a, -1, 0),
        P(a, 1, -d),
        P(b, 1, -d),
        P(b, -1, -d),
        P(a, -1, -d),
      ],
      c = [0, 1, 2].map(k => Q.reduce((s, q) => s + q[k], 0) / 8);
    const e = add(Q[1], Q[0], -1),
      el = Math.hypot(...e) || 1;
    as({ g: e.map(v => v / el), at: Q[0] }, () => {
      for (const f of [
        [0, 1, 2, 3],
        [4, 5, 6, 7],
        [0, 1, 5, 4],
        [3, 2, 6, 7],
        [0, 3, 7, 4],
        [1, 2, 6, 5],
      ]) {
        const F = f.map(i => Q[i]);
        face(
          g,
          m,
          F,
          [0, 1, 2].map(k => F.reduce((s, q) => s + q[k], 0) / 4 - c[k]),
        );
      }
    });
  };
  // flat sheet through any three or more points, such as a trapezoid of glass
  kit.pane = o => {
    const g = owner(o, 'pane'),
      P = need(o.points, 'pane: points').map(world),
      m = o.mat || 'glass',
      u = add(P[1], P[0], -1),
      v = add(P[2], P[0], -1),
      n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    face(g, m, P, n);
    if (!materials[m]?.opacity)
      face(
        g,
        m,
        P,
        n.map(x => -x),
      );
    const Q = o.points;
    let a = Q[0],
      b = Q[0];
    for (const p of Q) for (const q of Q) if (dist(p, q) > dist(a, b)) [a, b] = [p, q];
    const l = dist(a, b);
    if (
      o.solid !== false &&
      l > 0.1 &&
      Q.every(
        p => Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / l < 0.1,
      )
    ) {
      const n = [(-(b[1] - a[1]) / l) * 0.05, ((b[0] - a[0]) / l) * 0.05];
      bump(
        o,
        [
          [a[0] + n[0], a[1] + n[1]],
          [b[0] + n[0], b[1] + n[1]],
          [b[0] - n[0], b[1] - n[1]],
          [a[0] - n[0], a[1] - n[1]],
        ],
        [Math.min(...Q.map(p => p[2])), Math.max(...Q.map(p => p[2]))],
      );
    }
  }; // upright glass stops people
  return { rod, knurl };
}
