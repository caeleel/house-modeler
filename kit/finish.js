// Stairs, and what the model check has to say about wiring, wall ends and framing
import { frameWalls } from './framing.js';
import { dist } from './geom.js';
import { clamp } from './begin.js';

/** @param {import('./steps.d.ts').RoofsOn} b */
export function finish(b) {
  const {
    walls,
    stairs,
    ramps,
    objects,
    lamps,
    paddles,
    circuits,
    breakers,
    devices,
    fixtures,
    recipes,
    bones,
    warn,
    need,
    boxIn,
  } = b;

  // ---- stairs: one straight flight
  for (const s of stairs) {
    const L = dist(need(s.from, `stair ${s.id}: from`), need(s.to, `stair ${s.id}: to`)),
      u = [(s.to[0] - s.from[0]) / L, (s.to[1] - s.from[1]) / L],
      v = [-u[1], u[0]],
      n = s.risers || Math.round((s.z1 - s.z0) / 0.604),
      R = (s.z1 - s.z0) / n,
      T = L / Math.max(1, n - 1),
      fr = { o: s.from, u, v, z: 0 };
    if (R > 0.66)
      warn(
        `stair "${s.id}": risers are ${(R * 12).toFixed(1)} in, steep for a house (code maximum is about 7 3/4 in)`,
        s.src,
      );
    const lip = s.block ? 0 : 0.08,
      t = s.block ? 0.004 : 0.1; // block: solid steps of brick or stone, whose front runs up to the tread
    for (let i = 0; i < n - 1; i++) {
      const y = s.z0 + R * (i + 1);
      boxIn(s, s.mat, fr, [i * T - lip, (i + 1) * T], [-s.width / 2, s.width / 2], [y - t, y]);
      if (!s.openRisers)
        boxIn(
          s,
          s.riser || 'trim',
          fr,
          [i * T, i * T + 0.06],
          [-s.width / 2, s.width / 2],
          [y - R, y - t],
        );
    }
    const P = (a, d) => [s.from[0] + u[0] * a + v[0] * d, s.from[1] + u[1] * a + v[1] * d];
    ramps.push({
      P: [P(0, -s.width / 2), P(L, -s.width / 2), P(L, s.width / 2), P(0, s.width / 2)],
      from: s.from,
      u,
      L,
      z0: s.z0,
      z1: s.z1,
    });
  }

  // ---- things worth a second look
  {
    const lit = new Set(),
      used = new Map();
    for (const c of circuits) {
      c.feeds = c.feeds
        .map(n => {
          const o =
            objects.find(o => o.id === n && lamps.some(l => l.id === `${o.kind} ${n}`)) ||
            objects.find(o => o.id === n);
          if (!o) {
            warn(`circuit "${c.id}" feeds "${n}", which is not in the house now`, c.src);
            return null;
          }
          const k = `${o.kind} ${n}`;
          if (lit.has(k)) warn(`"${n}" is on two circuits, the second is "${c.id}"`, c.src);
          lit.add(k);
          return k;
        })
        .filter(Boolean);
      for (const a of c.at) {
        const k = `${a.plate}, place ${a.place}`;
        if (!paddles.some(p => p.plate === a.plate && p.place === a.place))
          warn(`circuit "${c.id}": there is no switch "${k}"`, c.src);
        if (used.has(k))
          warn(`switch "${k}" is on two circuits, "${used.get(k)}" and "${c.id}"`, c.src);
        used.set(k, c.id);
      }
    }
    const find = (n, by, src) => {
      const o =
        objects.find(o => o.id === n && lamps.some(l => l.id === `${o.kind} ${n}`)) ||
        objects.find(o => o.id === n);
      if (!o) warn(`${by} is for "${n}", which is not in the house now`, src);
      return o && `${o.kind} ${n}`;
    };
    for (const d of devices) if (d.of) d.of = find(d.of, `device "${d.id}"`, d.src);
    for (const f of fixtures)
      f.of = f.of.map(n => find(n, `fixture ${f.tag}`, f.src)).filter(Boolean);
    for (const x of [...circuits, ...devices])
      if (x.breaker && !breakers.some(b => b.id === x.breaker))
        warn(`"${x.id}" is on breaker "${x.breaker}", which does not exist`, x.src);
    if (fixtures.length)
      for (const c of circuits)
        for (const n of c.feeds)
          if (lamps.some(l => l.id === n) && !fixtures.some(f => f.of.includes(n)))
            warn(`"${n}" has no fixture type for the lighting plan`, c.src);
  }
  for (const w of walls)
    for (const e of w.ends) {
      if (e.joined || w.free) continue;
      let best = 1;
      for (const o of walls) {
        if (
          o === w ||
          o.L !== w.L ||
          o.ends.some(q => q.joined === w.id) ||
          [o.from, o.to].some(q => dist(q, w.ends[0] === e ? w.to : w.from) < 0.02)
        )
          continue;
        /* a short wall that starts where the other ends is not short of it */ const r = [
            e.P[0] - o.from[0],
            e.P[1] - o.from[1],
          ],
          s = clamp(r[0] * o.u[0] + r[1] * o.u[1], 0, o.len),
          d = dist(e.P, o.at(s, (o.a + o.b) / 2)) - o.t / 2;
        if (d < best) {
          best = d;
          e.close = o.id;
        }
      }
      if (e.close && best > 0.02)
        warn(
          `wall "${w.id}" stops ${(best * 12).toFixed(1)} in short of wall "${e.close}" at [${e.P.map(v => v.toFixed(2))}]; join them or widen the gap`,
          w.src,
        );
    }

  const framed = frameWalls(walls, recipes, warn);
  for (const b of bones)
    if (!objects.some(o => o.id === b.id)) warn(`structure: there is no object "${b.id}"`, b.src);
  return { framed };
}
