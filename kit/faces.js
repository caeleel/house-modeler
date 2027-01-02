// Faces: everything drawn ends up here, one part for each thing and material, with its pattern laid on
import { EPS } from './geom.js';
import { add } from './begin.js';

/** @param {import('./steps.d.ts').Begin} b */
export function faces(b) {
  const { parts, materials, now, warn } = b;

  // ---- geometry sink: one part per object and material
  const grip = dyn => ({ ...dyn, grip: true }); // what one takes hold of to move it: a click on these pieces opens and closes. Where a door has none, all of it does
  const part = (o, mat, dyn, own = '') => {
    if (dyn?.grip) own += ' grip';
    const st = now.loose || !!o.staged,
      k = `${o.kind}|${o.id}|${mat}|${dyn ? dyn.key : ''}|${own}|${st}`;
    let p = parts.get(k);
    if (!materials[mat]) {
      warn(`unknown material "${mat}" on "${o.id}"`, o.src);
      mat = 'paint';
    }
    if (!p)
      parts.set(
        k,
        (p = {
          id: o.id,
          kind: o.kind,
          src: o.src,
          level: o.level,
          option: o.option,
          layer: o.layer,
          context: o.context,
          ...(o.sets && { sets: o.sets }),
          ...(st && { staged: true }),
          ...(o.stands && { stands: o.stands }),
          mat,
          dyn: dyn || null,
          pos: [],
          nor: [],
          uv: [],
          idx: [],
        }),
      );
    return p;
  };
  // where a pattern with a grain lies on a face: feet across the grain, feet along it. Each piece of solid wood gets its own spot of the pattern
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    AXES = { x: [1, 0, 0], y: [0, 1, 0], up: [0, 0, 1] };
  const wood = (M, pts, N) => {
    if (now.piece?.uv && !AXES[M.grain]) return pts.map(now.piece.uv);
    let g = AXES[M.grain] || (M.grain === 'level' && now.piece?.flat) || now.piece?.g;
    if (!g) {
      let l = 0;
      pts.forEach((a, i) => {
        const d = add(pts[(i + 1) % pts.length], a, -1),
          k = Math.hypot(...d);
        if (k > l + 1e-6) {
          l = k;
          g = d.map(v => v / k);
        }
      });
    }
    const along = g => {
        const k = dot(g, N),
          t = g.map((v, i) => v - N[i] * k),
          l = Math.hypot(...t);
        return l > 0.3 ? t.map(v => v / l) : null;
      },
      t = along(g) || along(Math.abs(N[2]) > 0.7 ? [1, 0, 0] : [-N[1], N[0], 0]),
      w = [N[1] * t[2] - N[2] * t[1], N[2] * t[0] - N[0] * t[2], N[0] * t[1] - N[1] * t[0]];
    const at = now.piece?.at,
      h =
        at && !M.boards && !M.match
          ? [
              Math.sin(at[0] * 12.9 + at[1] * 78.2 + at[2] * 37.7),
              Math.sin(at[0] * 39.3 + at[1] * 11.1 + at[2] * 83.1),
            ].map(v => {
              const k = v * 4375.5;
              return (k - Math.floor(k)) * 12;
            })
          : [0, 0];
    return pts.map(q => [dot(q, w) + h[0], dot(q, t) + h[1]]);
  };
  const as = (p, fn) => {
    const keep = now.piece;
    now.piece = p;
    try {
      fn();
    } finally {
      now.piece = keep;
    }
  };
  // flat convex face facing `out`
  function face(o, mat, pts, out, dyn) {
    const n = [0, 0, 0];
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length];
      n[0] += (a[1] - b[1]) * (a[2] + b[2]);
      n[1] += (a[2] - b[2]) * (a[0] + b[0]);
      n[2] += (a[0] - b[0]) * (a[1] + b[1]);
    });
    const L = Math.hypot(...n);
    if (L < 1e-7) return;
    let N = n.map(v => v / L);
    if (o.two?.mats.has(mat)) {
      // another finish on the outside of a window or door, changing over in the middle of the wall
      const T = o.two,
        coat = (!dyn && T.fixed) || T.mat,
        k = dot(N, [...T.v, 0]) * (dot(N, out) < 0 ? -1 : 1),
        d = pts.map(q => (q[0] - T.o[0]) * T.v[0] + (q[1] - T.o[1]) * T.v[1]),
        go = (P, m) => {
          if (P.length < 3) return;
          const keep = o.two;
          o.two = null;
          face(o, m, P, out, dyn);
          o.two = keep;
        };
      if (Math.abs(k) > 0.5) return go(pts, k > 0 ? coat : mat);
      const cut = s =>
        pts.flatMap((q, i) => {
          const j = (i + 1) % pts.length,
            a = d[i] * s,
            b = d[j] * s,
            r = a >= 0 ? [q] : [];
          if (a * b < 0) r.push(q.map((v, c) => v + ((pts[j][c] - v) * a) / (a - b)));
          return r;
        });
      if (d.some(v => v > 1e-4)) go(cut(1), coat);
      if (d.some(v => v < -1e-4)) go(cut(-1), mat);
      return;
    }
    if (N[0] * out[0] + N[1] * out[1] + N[2] * out[2] < 0) {
      pts = [...pts].reverse();
      N = N.map(v => -v);
    }
    const p = part(o, mat, dyn),
      s = p.pos.length / 3,
      h = Math.hypot(N[0], N[1]);
    const M = materials[p.mat],
      g = now.piece?.wrap ? pts.map(now.piece.uv) : M.grain && wood(M, pts, N);
    for (const [i, q] of pts.entries()) {
      p.pos.push(...q);
      p.nor.push(...N);
      if (g) p.uv.push(...g[i]);
      else
        p.uv.push(
          ...(Math.abs(N[2]) > 0.7
            ? [q[0], q[1]]
            : [(q[1] * N[0] - q[0] * N[1]) / h, q[2] - (M?.raise || 0)]),
        );
    }
    for (let i = 1; i < pts.length - 1; i++) p.idx.push(s, s + i, s + i + 1);
  }
  // box in a local frame: origin o, along u, across v (both horizontal unit vectors)
  function boxIn(o, mat, F, [s0, s1], [d0, d1], [z0, z1], dyn) {
    const P = (s, d, z) => [
        F.o[0] + F.u[0] * s + F.v[0] * d,
        F.o[1] + F.u[1] * s + F.v[1] * d,
        (F.z || 0) + z,
      ],
      u = [...F.u, 0],
      v = [...F.v, 0],
      neg = a => a.map(x => -x);
    if (s1 - s0 < EPS || d1 - d0 < EPS || z1 - z0 < EPS) return;
    const l = [s1 - s0, d1 - d0, z1 - z0],
      k = l.indexOf(Math.max(...l)),
      keep = now.piece;
    now.piece = { g: [u, v, [0, 0, 1]][k], flat: l[0] >= l[1] ? u : v, at: P(s0, d0, z0) };
    face(o, mat, [P(s0, d0, z0), P(s1, d0, z0), P(s1, d0, z1), P(s0, d0, z1)], neg(v), dyn);
    face(o, mat, [P(s0, d1, z0), P(s1, d1, z0), P(s1, d1, z1), P(s0, d1, z1)], v, dyn);
    face(o, mat, [P(s0, d0, z0), P(s0, d1, z0), P(s0, d1, z1), P(s0, d0, z1)], neg(u), dyn);
    face(o, mat, [P(s1, d0, z0), P(s1, d1, z0), P(s1, d1, z1), P(s1, d0, z1)], u, dyn);
    face(o, mat, [P(s0, d0, z1), P(s1, d0, z1), P(s1, d1, z1), P(s0, d1, z1)], [0, 0, 1], dyn);
    face(o, mat, [P(s0, d0, z0), P(s1, d0, z0), P(s1, d1, z0), P(s0, d1, z0)], [0, 0, -1], dyn);
    now.piece = keep;
  }
  return { grip, part, dot, as, face, boxIn };
}
