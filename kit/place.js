// What the user has put in (placed.json), and the electrical boxes of staged lamps
import { inPoly } from './geom.js';

/** @param {import('./steps.d.ts').Sashes} b */
export function place(b) {
  const { placed, levels, roofs, options, now, boxes, warn, base, kit, emptied } = b;
  // when: { option: name } shows it only with that alternative, so each one keeps its own arrangement of loose things
  for (const p of levels.length ? placed : []) {
    if (
      Object.entries(p.when || {}).some(([k, v]) => {
        const o = options.find(o => o.id === k);
        return o && o.chosen !== v;
      }) ||
      emptied.some(b =>
        [b.x, b.y, b.z].every((r, i) => (p.at[i] ?? p.z) >= r[0] && (p.at[i] ?? p.z) <= r[1]),
      )
    )
      continue;
    now.level = levels.reduce((a, l) =>
      l.z <= p.z + 0.5 && (a.z > p.z + 0.5 || l.z > a.z) ? l : a,
    );
    try {
      kit.asset(p.asset, { staging: true, ...p, z: p.z - now.level.z, src: 'placed.json' });
    } catch (e) {
      warn(`"${p.id}" is left out: ${e.message}`, 'placed.json');
    }
  }

  // ---- the electrical boxes of staged lamps: round, 4" across, open, with the wires capped. Let into the ceiling or wall; under a beam or anything else that hangs below the ceiling, a shallow one (1/2") screwed on. They stay out of `parts` (see the end)
  if (boxes.some(b => b.by.staged)) {
    const keep = [now.holder, now.frame, now.level],
      cross3 = (a, b) => [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
      ];
    kit.material('box inside', { color: '#3b3d3e', rough: 0.8 });
    kit.material('wire cap', { color: '#d9822b', rough: 0.5 });
    kit.material('bare copper', { color: '#c07a4a', rough: 0.4, metal: 0.8 });
    now.frame = { o: [0, 0], u: [1, 0], v: [0, 1], z: 0 };
    for (const { by, level: L, p, n } of boxes) {
      if (!by.staged) continue;
      const down = n[2] < -0.9;
      now.level = L;
      let N = n,
        z = p[2],
        out = 0.012;
      if (down) {
        const over = roofs
          .filter(r => inPoly(r.edge, p[0], p[1]))
          .map(r => ({ r, z: r.zAt(p[0], p[1]) }))
          .filter(q => q.z > z - 0.05)
          .sort((a, b) => a.z - b.z)[0];
        if (over && over.z - z < 1.5) {
          const q = over.r.zAt,
            e = 0.05,
            g = [(q(p[0] + e, p[1]) - over.z) / e, (q(p[0], p[1] + e) - over.z) / e, -1],
            l = Math.hypot(...g);
          N = g.map(v => v / l);
          if (over.z - z < 0.05) z = over.z;
          else out = 0.5 / 12;
        }
      }
      const h = Math.abs(N[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1],
        c = cross3(N, h),
        l = Math.hypot(...c),
        U = c.map(v => v / l),
        V = cross3(N, U),
        at = (u, v, d) => [p[0], p[1], z].map((q, i) => q + U[i] * u + V[i] * v + N[i] * d),
        still = { solid: false },
        rod = (a, b, r, mat) => kit.rod({ from: a, to: b, r, mat, seg: 40, ...still });
      now.holder = {
        ...base(`electrical box, ${by.id}`, 'object', down ? { layer: 'roof' } : {}),
        src: by.src,
        option: by.option,
        staged: false,
        stands: `${by.kind} ${by.id}`,
      };
      rod(at(0, 0, -0.01), at(0, 0, out), 2 / 12, 'steel');
      rod(at(0, 0, out - 0.004), at(0, 0, out + 0.001), 1.8 / 12, 'box inside');
      for (const s of [-1, 1])
        rod(at(s * 0.125, 0, out), at(s * 0.125, 0, out + 0.008), 0.014, 'steel');
      for (const [i, mat] of ['black', 'white', 'bare copper'].entries()) {
        const a = (i * 2 * Math.PI) / 3 + 0.5,
          q = (r, d, t = 0) => at(r * Math.cos(a + t), r * Math.sin(a + t), out + d);
        kit.tube({
          points: [q(0.03, 0), q(0.05, 0.05), q(0.075, 0.09, 0.2), q(0.085, 0.125, 0.4)],
          r: 0.006,
          mat,
          ...still,
        });
        rod(q(0.085, 0.11, 0.4), q(0.09, 0.175, 0.45), 0.014, 'wire cap');
      }
    }
    [now.holder, now.frame, now.level] = keep;
  }
  return {};
}
