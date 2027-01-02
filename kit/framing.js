// What is inside the walls: studs, plates and the wood around openings, worked out from a recipe per wall (`frame` in the kit), plus single pieces placed by hand (`member`).
// None of it is among the model's parts, so light, photos, collisions and the normal view never see it; app/xray.js draws it.
const IN = 1 / 12,
  T = 1.5 * IN,
  EPS = 0.004;
// real sizes in inches of lumber named the usual way: '2x6', or the other way up; '(2) 2x6' = two side by side
export const REAL = {
  1: 0.75,
  '5/4': 1,
  2: 1.5,
  3: 2.5,
  4: 3.5,
  6: 5.5,
  8: 7.25,
  10: 9.25,
  12: 11.25,
};
export const lumber = s => {
  const m = String(s).match(/^(?:\((\d)\) )?(\d+(?:\/\d)?)x(\d+)$/);
  if (!m || !REAL[m[2]] || !REAL[m[3]])
    throw new Error(`unknown lumber size "${s}": write it as '2x4' or '(2) 2x6'`);
  return { n: +(m[1] || 1), t: REAL[m[2]] * IN, d: REAL[m[3]] * IN };
};
// a member has eight corners: four below, four above, both in the order [s0 d0, s1 d0, s1 d1, s0 d1]
const hex = (at, [s0, s1], [d0, d1], lo, hi) => {
  const Q = [
      [s0, d0],
      [s1, d0],
      [s1, d1],
      [s0, d1],
    ],
    z = (f, q) => (typeof f === 'function' ? f(...q) : f);
  return [lo, hi].flatMap(f => Q.map(q => [...at(...q), z(f, q)]));
};
export const lengthOf = P => {
  const mid = l => [0, 1, 2].map(k => l.reduce((s, i) => s + P[i][k], 0) / l.length),
    far = (a, b) => Math.hypot(...a.map((v, k) => v - b[k]));
  return Math.max(
    far(mid([0, 1, 2, 3]), mid([4, 5, 6, 7])),
    far(mid([0, 3, 4, 7]), mid([1, 2, 5, 6])),
    far(mid([0, 1, 4, 5]), mid([2, 3, 6, 7])),
  );
};
export const piece = (o, x, y, lo, hi) => ({ ...o, P: hex((a, b) => [a, b], x, y, lo, hi) });

export function frameWalls(walls, recipes, warn) {
  const members = [],
    report = [],
    by = new Map(walls.map(w => [w.id, w])),
    covered = new Map();
  for (const r of recipes) for (const id of r.with || []) covered.set(id, r.wall);
  const R = recipes
    .filter(r => {
      if (!by.has(r.wall)) {
        warn(`frame "${r.wall}": there is no wall of that name`, r.src);
        return false;
      }
      return !r.none;
    })
    .map((r, order) => {
      const w = by.get(r.wall),
        sum = l => (l || []).reduce((s, q) => s + q[1], 0) * IN,
        hi = w.a - sum(r.layers?.left),
        lo = w.b + sum(r.layers?.right),
        L = lumber(r.stud || '2x4'),
        D = r.depth ? r.depth * IN : L.d,
        spare = hi - lo - D;
      const zone =
        r.against === 'right'
          ? [lo, lo + D]
          : r.against === 'middle'
            ? [(lo + hi - D) / 2, (lo + hi + D) / 2]
            : [hi - D, hi];
      // positions in the recipe are the house's x or y for a wall along one of them, else feet from its start
      const k = Math.abs(w.u[0]) > 0.999 ? 0 : Math.abs(w.u[1]) > 0.999 ? 1 : -1,
        S = v => (k < 0 ? v : (v - w.from[k]) * w.u[k]);
      return { ...r, w, order, L, zone, S, spare, back: s => (k < 0 ? s : w.from[k] + w.u[k] * s) };
    });
  // where the framing of a wall stops: at the studs of the wall it meets. At a corner the wall framed first in the house's code runs through
  const ends = (r, e) => {
    const { w } = r,
      P = e ? w.to : w.from,
      me = (r.zone[0] + r.zone[1]) / 2,
      stops = [];
    let line = false;
    for (const o of walls) {
      if (o === w || o.L !== w.L) continue;
      const x = o.u[0] * w.v[0] + o.u[1] * w.v[1],
        q = [P[0] - o.from[0], P[1] - o.from[1]],
        along = q[0] * o.u[0] + q[1] * o.u[1],
        acr = q[0] * o.v[0] + q[1] * o.v[1];
      if (along < -0.45 || along > o.len + 0.45 || acr > o.a + 0.05 || acr < o.b - 0.05) continue;
      if (Math.abs(x) < 0.02) {
        if (Math.abs(acr - (o.a + o.b) / 2) < 0.1) line = true;
        continue;
      }
      const f = R.find(q => q.w === o && !!q.second === !!r.second) || R.find(q => q.w === o),
        z = f ? f.zone : [o.b, o.a],
        c = o.v[0] * w.u[0] + o.v[1] * w.u[1],
        b = w.at(0, me),
        off = (b[0] - o.from[0]) * o.v[0] + (b[1] - o.from[1]) * o.v[1],
        s = z.map(d => (d - off) / c).sort((a, b) => a - b);
      const corner = along < 0.6 || along > o.len - 0.6;
      stops.push(corner && f && r.order < f.order ? (e ? s[1] : s[0]) : e ? s[0] : s[1]);
    }
    return stops.length
      ? e
        ? Math.min(...stops)
        : Math.max(...stops)
      : line
        ? e
          ? w.len
          : 0
        : e
          ? w.len - 0.5 * IN
          : 0.5 * IN;
  };
  for (const r of R) r.run = [0, 1].map(e => (r.run?.[e] != null ? r.S(r.run[e]) : null));
  for (const r of R) {
    r.run = r.run.map((v, e) => v ?? ends(r, e)).sort((a, b) => a - b);
  }
  for (const r of R) {
    const { w, zone, L } = r,
      Z = w.L.z,
      assumed = (r.source || 'assumed') === 'assumed',
      at = w.at,
      [s0, s1] = r.run,
      bear = r.bears ?? !!r.under?.length,
      half = L.t / 2,
      m = (r.rough ?? 0.5) * IN,
      tops = r.tops ?? 2,
      foot = w.zBase + (r.foot ?? 0) * IN;
    const top = r.top ? (s, d) => Z + r.top(...at(s, d)) : w.topAt,
      under = (s, d) => top(s, d) - tops * T,
      mid = (zone[0] + zone[1]) / 2,
      list = [];
    const halves = r.pocket
      ? [
          [zone[0], mid - (r.pocket * IN) / 2],
          [mid + (r.pocket * IN) / 2, zone[1]],
        ]
      : [zone]; // a sliding door's pocket: thin studs on both sides of an open middle
    const put = (kind, s, lo, hi, size = r.stud || '2x4', d = zone) => {
      if (s[1] - s[0] < EPS) return;
      const P = hex(at, s, d, lo, hi);
      if (Math.min(...[0, 1, 2, 3].map(i => P[i + 4][2] - P[i][2])) < 0.5 * IN) return;
      list.push({ wall: w.id, kind, size, assumed, src: r.src, s, P });
    };
    const holes = [
        ...w.holes,
        ...(r.holes || []).map(h => {
          const p = [r.S(h.at), r.S(h.at + h.width)].sort((a, b) => a - b);
          return { sill: 0, ...h, at: p[0], width: h.width };
        }),
      ]
        .filter(
          h =>
            !(h.niche && h.niche * IN * 12 <= (h.only > 0 ? w.a - zone[1] : zone[0] - w.b) + EPS) &&
            !(r.skip || []).includes(h.id),
        )
        .map(h => ({
          a: Math.max(s0, h.at - m),
          b: Math.min(s1, h.at + h.width + m),
          niche: h.niche,
          keep: h.keep,
          sill: h.sill < 0.02 ? null : Z + h.sill - m,
          head: Z + h.head + m,
        }))
        .filter(h => h.b > h.a)
        .sort((p, q) => p.a - q.a),
      groups = [];
    for (const h of holes) {
      const g = groups.at(-1),
        room = 2 * T;
      if (g && h.a - g.b < room) {
        g.b = Math.max(g.b, h.b);
        g.head = Math.max(g.head, h.head);
        g.h.push(h);
      } else groups.push({ a: h.a, b: h.b, head: h.head, h: [h] });
    }
    for (const g of groups) {
      g.full = g.head > Math.min(under(g.a, mid), under(g.b, mid)) - 1.5 * IN;
      g.heavy = !g.full && !g.h.every(h => h.niche || h.keep) && (bear || g.b - g.a > 3.5);
      g.open = [g.a < s0 + EPS, g.b > s1 - EPS];
      /* an opening that runs to the end of the framing: something else, such as a post, stands there */ const j =
        g.heavy ? T : 0;
      g.j = j;
      g.out = [g.a - j - T, g.b + j + T];
    }
    // studs: the ends, both sides of every opening, extras, then the regular ones, then one under each rafter that has none
    const full = [],
      stud = (c, kind = 'stud', force) => {
        let a = c - half;
        a = Math.max(s0, Math.min(s1 - L.t, a));
        const b = a + L.t;
        if (full.some(q => a < q[1] - EPS && b > q[0] + EPS)) {
          if (!force) return false;
        }
        full.push([a, b]);
        for (const d of halves) put(kind, [a, b], foot + T, under, r.stud, d);
        return true;
      };
    for (const g of groups) {
      if (!g.open[0]) stud(g.out[0] + half, 'king stud');
      if (!g.open[1]) stud(g.out[1] - half, 'king stud');
      if (g.j)
        for (const [e, s] of [g.a - T, g.b].entries())
          if (!g.open[e] && s > s0 - EPS && s + T < s1 + EPS) {
            full.push([s, s + T]);
            put('jack stud', [s, s + T], foot + T, g.head);
          }
    }
    const inOpening = c => groups.find(g => c + half > g.out[0] + EPS && c - half < g.out[1] - EPS);
    if (!groups.some(g => g.open[0])) stud(s0 + half);
    if (!groups.some(g => g.open[1])) stud(s1 - half);
    for (const p of r.posts || []) stud(r.S(p));
    for (const q of R)
      if (
        q !== r &&
        !!q.second === !!r.second &&
        q.w.L === w.L &&
        Math.abs(q.w.u[0] * w.v[0] + q.w.u[1] * w.v[1]) > 0.5
      )
        for (const e of [0, 1]) {
          const p = q.w.at(q.run[e], (q.zone[0] + q.zone[1]) / 2),
            v = [p[0] - w.from[0], p[1] - w.from[1]],
            s = v[0] * w.u[0] + v[1] * w.u[1],
            d = v[0] * w.v[0] + v[1] * w.v[1];
          if (
            s > s0 + 0.3 &&
            s < s1 - 0.3 &&
            d > zone[0] - 0.1 &&
            d < zone[1] + 0.1 &&
            !inOpening(s)
          )
            stud(s, 'stud for a wall that meets here');
        }
    const every = (r.every || 16) * IN,
      first = r.start != null ? r.S(r.start) : s0 + half,
      C = [];
    for (let c = first + Math.ceil((s0 - first) / every) * every; c < s1; c += every)
      C.push([c, 'stud']);
    for (const y of r.under || []) {
      const c = r.S(y);
      if (c > s0 && c < s1 && !C.some(q => Math.abs(q[0] - c) < half))
        C.push([c, 'stud under a rafter']);
    }
    for (const [c, kind] of C) if (!inOpening(c)) stud(c, kind);
    // around the openings
    // the short studs over and under an opening: a regular one goes when its neighbors are close enough without it, unless a rafter stands on it
    const needed = (cs, a, b) => {
      const q = [...cs];
      for (let n = 0; n < q.length;) {
        const c = q[n],
          bearing = (r.under || []).some(y => Math.abs(r.S(y) - c) < half);
        if (!bearing && (q[n + 1] ?? b) - (q[n - 1] ?? a) < every + EPS) q.splice(n, 1);
        else n++;
      }
      return q;
    };
    for (const g of groups) {
      const wide = [Math.max(s0, g.a - g.j), Math.min(s1, g.b + g.j)],
        h = lumber(r.header || (g.heavy ? '2x6' : '2x4')),
        high = g.heavy ? h.d : T,
        name = g.heavy ? `(2) ${r.header || '2x6'}` : r.stud || '2x4';
      if (!g.full)
        put('header', wide, g.head, (s, d) => Math.min(g.head + high, under(s, d)), name);
      const cr = needed(
        C.map(q => q[0])
          .filter(c => c - half > g.a - g.j + L.t && c + half < g.b + g.j - L.t)
          .sort((p, q) => p - q),
        g.heavy ? wide[0] + half : g.a - half,
        g.heavy ? wide[1] - half : g.b + half,
      );
      if (!g.full)
        for (const c of [...(g.heavy ? [wide[0] + half, wide[1] - half] : []), ...cr])
          put('cripple stud', [c - half, c + half], g.head + high, under);
      g.h.forEach((q, i) => {
        const a = i ? q.a : g.a,
          b = i < g.h.length - 1 ? q.b : g.b;
        if (q.sill === null) return;
        put('sill', [a, b], q.sill - T, q.sill);
        for (const c of [
          a + half,
          b - half,
          ...needed(
            C.map(p => p[0])
              .filter(c => c - half > a + L.t && c + half < b - L.t)
              .sort((p, q) => p - q),
            a + half,
            b - half,
          ),
        ])
          put('cripple stud', [c - half, c + half], foot + T, q.sill - T);
      });
    }
    // plates: one below, cut at the doors, two above that follow the top of the wall
    let from = s0;
    const low = (a, b) => {
      for (const d of halves) put('bottom plate', [a, b], foot, foot + T, r.stud, d);
    };
    /* in a pocket one strip under each row of studs, the door slides between them */ for (const g of groups)
      for (const q of g.h)
        if (q.sill === null && !q.keep) {
          low(from, q.a);
          from = q.b;
        }
    low(from, s1);
    for (let i = 0; i < tops; i++)
      put(
        'top plate',
        [s0, s1],
        (s, d) => top(s, d) - (i + 1) * T,
        (s, d) => top(s, d) - i * T,
      );
    // boards between the studs to screw things to: { from, to, z (middle, or a function of the place), size, side: the face they lie against }
    for (const k of r.blocks || []) {
      const q = lumber(k.size || '2x6'),
        z = (s, d) => Z + (typeof k.z === 'function' ? k.z(...at(s, d)) : k.z),
        [a, b] = [r.S(k.from), r.S(k.to)].sort((x, y) => x - y),
        d = k.side === 'right' ? [zone[0], zone[0] + q.t] : [zone[1] - q.t, zone[1]],
        S = [
          ...full,
          ...list
            .filter(
              q =>
                q.kind === 'cripple stud' &&
                q.P[0][2] < z(q.s[0], mid) &&
                q.P[4][2] > z(q.s[0], mid),
            )
            .map(q => q.s),
        ].sort((x, y) => x[0] - y[0]);
      for (let i = 1; i < S.length; i++) {
        const p = Math.max(a, S[i - 1][1]),
          e = Math.min(b, S[i][0]),
          c = (p + e) / 2;
        if (
          e - p < 1.5 * IN ||
          groups.some(
            g =>
              c > g.a &&
              c < g.b &&
              g.h.some(
                h =>
                  c > h.a && c < h.b && z(c, mid) > (h.sill ?? 0) - q.d && z(c, mid) < h.head + q.d,
              ),
          )
        )
          continue;
        put(
          'blocking',
          [p, e],
          (s, d) => z(s, d) - q.d / 2,
          (s, d) => z(s, d) + q.d / 2,
          k.size || '2x6',
          d,
        );
      }
    }
    members.push(...list);
    if (!r.second)
      report.push({
        wall: w.id,
        stud: r.stud || '2x4',
        thick: w.t / IN,
        layers: [...(r.layers?.left || []), ...(r.layers?.right || [])],
        spare: r.spare / IN,
        pocket: r.pocket,
        n: list.length,
        src: r.src,
      });
  }
  const done = new Set(recipes.map(r => r.wall));
  for (const w of walls)
    if (recipes.length && !done.has(w.id) && !covered.has(w.id))
      report.push({ wall: w.id, missing: true, src: w.src });
  for (const r of recipes) if (r.none) report.push({ wall: r.wall, none: r.none });
  return { members, report };
}
// one line per wall for the model check; `fits` = nothing over or missing
const f = v => {
  const n = Math.round(Math.abs(v) * 16),
    w = Math.floor(n / 16),
    g = (a, b) => (b ? g(b, a % b) : a),
    k = g(n % 16, 16);
  return `${w || n % 16 === 0 ? w : ''}${w && n % 16 ? ' ' : ''}${n % 16 ? `${(n % 16) / k}/${16 / k}` : ''}"`;
};
export const fits = r => (r.missing || r.none ? null : Math.abs(r.spare) < 0.07);
export const describe = r =>
  r.none
    ? `${r.wall}: no wood framing (${r.none})`
    : r.missing
      ? `${r.wall}: no framing given yet`
      : `${r.wall}: ${f(r.thick)} thick, ${r.stud} studs${r.layers.length ? ' + ' + r.layers.map(l => l[0]).join(' + ') : ''}: ${fits(r) ? 'adds up' : r.spare > 0 ? `${f(r.spare)} left over` : `${f(r.spare)} TOO THIN`}`;
