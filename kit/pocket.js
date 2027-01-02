// The privacy set of a pocket door

/** @param {import('./steps.d.ts').WallsUp} b */
export function pocket(b) {
  const { grip, as, face, rod } = b;
  // a pocket door as really fitted. `jamb`: a wood post where it closes, with a groove that takes the door's edge, and two rubber bumpers. `lock` = the metal of a privacy set: a flush pull on both sides, in one plate with
  // a thumb turn (on the `lockSide`, 'left' by default) or a slot to open it from outside in an emergency, the plate with a pull in the door's edge, a bolt and its strike in the jamb. Sizes as sold: plates 2 1/2" x 7 1/4", 2 3/4" in from the edge. k = 1 when it closes toward the wall's end
  function pocketSet(o, w, { s0, s1, z1, mid, th, k, isOpen, leafMat, trim, P, B }) {
    const side = o.lockSide === 'right' ? -1 : 1,
      end = k > 0 ? s1 : s0,
      back = k > 0 ? s0 : s1,
      base = o.jamb ? 0.0625 : 0,
      lip = 0.042,
      lead = end - k * (base + (o.jamb ? 0.008 : 0)),
      S = (a, b) => (a < b ? [a, b] : [b, a]),
      travel = Math.abs(lead - back) - 0.045,
      by = w.u.map(v => -k * v * travel),
      dyn = { key: o.id, door: o.id, kind: 'slide', by, open: isOpen },
      Z = [0.021, z1 - 0.012],
      u = [...w.u, 0],
      v = [...w.v, 0],
      neg = a => a.map(x => -x),
      c = lead - (k * 2.75) / 12,
      zc = o.lockHeight ?? 3.33,
      m = o.lock;
    if (o.jamb) {
      const g = th / 2 + 0.01;
      B(trim, S(end, end - k * base), [mid - g, mid + g], [0, z1]);
      for (const d of [
        [w.b, mid - g],
        [mid + g, w.a],
      ])
        B(trim, S(end, end - k * (base + lip)), d, [0, z1]);
      for (const z of [0.7, z1 - 0.7])
        rod(
          o,
          'black',
          P(end - k * base, mid, z),
          P(end - k * (base + 0.008), mid, z),
          0.02,
          0.02,
          16,
        );
    }
    if (!m) return B(leafMat, S(back, lead), [mid - th / 2, mid + th / 2], Z, dyn);
    // the leaf, with its two recesses; one piece of wood, so the grain runs on around them
    const R = [c - 0.068, c + 0.068],
      H = [zc - 0.085, zc + 0.255],
      [a, b] = S(back, lead),
      deep = 0.036,
      frame = (mat, A, h, d, out, own = dyn) => {
        for (const [s, z] of [
          [A, [h[0], H[0]]],
          [A, [H[1], h[1]]],
          [[A[0], R[0]], H],
          [[R[1], A[1]], H],
        ])
          face(
            o,
            mat,
            [P(s[0], d, z[0]), P(s[1], d, z[0]), P(s[1], d, z[1]), P(s[0], d, z[1])],
            out,
            own,
          );
      };
    as({ g: [0, 0, 1], at: P(a, mid, Z[0]) }, () => {
      for (const q of [1, -1]) frame(leafMat, [a, b], Z, mid + (q * th) / 2, q > 0 ? v : neg(v));
      const D = [mid - th / 2, mid + th / 2];
      for (const [s, n] of [
        [a, neg(u)],
        [b, u],
      ])
        face(
          o,
          leafMat,
          [P(s, D[0], Z[0]), P(s, D[1], Z[0]), P(s, D[1], Z[1]), P(s, D[0], Z[1])],
          n,
          dyn,
        );
      for (const [z, n] of [
        [Z[0], [0, 0, -1]],
        [Z[1], [0, 0, 1]],
      ])
        face(o, leafMat, [P(a, D[0], z), P(b, D[0], z), P(b, D[1], z), P(a, D[1], z)], n, dyn);
    });
    const zt = zc - 0.195,
      turns = `${o.id} lock`,
      spin = { ...dyn, key: `${o.id} turn`, turns, at: P(c, mid, zt), axis: w.v, ang: Math.PI / 2 };
    const held = grip(dyn);
    for (const q of [1, -1]) {
      const f = mid + (q * th) / 2,
        p = f + q * 0.009,
        n = q > 0 ? v : neg(v),
        A = [c - 1.25 / 12, c + 1.25 / 12],
        h = [zc - 3.625 / 12, zc + 3.625 / 12],
        quad = (pts, out) => face(o, m, pts, out, held);
      frame(m, A, h, p, n, held);
      for (const [s, out] of [
        [A[0], neg(u)],
        [A[1], u],
      ])
        quad([P(s, f, h[0]), P(s, p, h[0]), P(s, p, h[1]), P(s, f, h[1])], out);
      for (const [z, out] of [
        [h[0], [0, 0, -1]],
        [h[1], [0, 0, 1]],
      ])
        quad([P(A[0], f, z), P(A[1], f, z), P(A[1], p, z), P(A[0], p, z)], out);
      const i = f - q * deep;
      quad([P(R[0], i, H[0]), P(R[1], i, H[0]), P(R[1], i, H[1]), P(R[0], i, H[1])], n);
      for (const [s, out] of [
        [R[0], u],
        [R[1], neg(u)],
      ])
        quad([P(s, i, H[0]), P(s, p, H[0]), P(s, p, H[1]), P(s, i, H[1])], out);
      for (const [z, out] of [
        [H[0], [0, 0, 1]],
        [H[1], [0, 0, -1]],
      ])
        quad([P(R[0], i, z), P(R[1], i, z), P(R[1], p, z), P(R[0], p, z)], out);
      if (q === side) {
        rod(o, m, P(c, p, zt), P(c, p + q * 0.012, zt), 0.05, 0.047, 32, spin);
        rod(o, m, P(c, p + q * 0.012, zt), P(c, p + q * 0.035, zt), 0.0105, 0.0105, 16, spin);
        B(
          m,
          [c - 0.011, c + 0.011],
          S(p + q * 0.03, p + q * 0.068),
          [zt - 0.048, zt + 0.048],
          spin,
        );
      } // upright: open; level: locked
      else {
        rod(o, m, P(c, p, zt), P(c, p + q * 0.006, zt), 0.03, 0.028, 28, spin);
        B(
          'black',
          [c - 0.004, c + 0.004],
          S(p + q * 0.006, p + q * 0.0065),
          [zt - 0.019, zt + 0.019],
          spin,
        );
      }
    }
    const E = [mid - 7 / 192, mid + 7 / 192],
      ze = zc - 0.04;
    B(m, S(lead, lead + k * 0.003), E, [ze - 0.24, ze + 0.24], held);
    B(
      'black',
      S(lead + k * 0.003, lead + k * 0.0034),
      [mid - 0.021, mid + 0.021],
      [ze + 0.01, ze + 0.18],
      held,
    );
    B(
      m,
      S(lead + k * 0.0034, lead + k * 0.0055),
      [mid - 0.018, mid + 0.018],
      [ze + 0.013, ze + 0.177],
      held,
    ); // the edge plate and the pull that folds out of it
    const out = 0.045;
    B(
      m,
      S(lead - k * out, lead + k * 0.002),
      [mid - 0.014, mid + 0.014],
      [zt - 0.032, zt + 0.032],
      { ...dyn, key: `${o.id} bolt`, turns, shift: w.u.map(x => x * k * out) },
    );
    if (o.jamb) {
      const j = end - k * base,
        zs = [zt - 0.146, zt + 0.146];
      B(m, S(j, j - k * 0.002), E, zs);
      B(
        'black',
        S(j - k * 0.002, j - k * 0.0024),
        [mid - 0.018, mid + 0.018],
        [zt - 0.04, zt + 0.04],
      );
    }
  }
  return { pocketSet };
}
