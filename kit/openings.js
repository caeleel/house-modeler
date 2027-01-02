// Windows, openings and niches, and what is fixed to a door

/** @param {import('./steps.d.ts').Doors} b */
export function openUp(b) {
  const {
    parts,
    openings,
    objects,
    casements,
    materials,
    site,
    warn,
    grip,
    now,
    face,
    boxIn,
    SP,
    OUT,
    edging,
    roomAt,
    roundOf,
    doorIn,
  } = b;
  // ---- windows and doors
  for (const o of openings) {
    const w = o.wall;
    if (!w) continue;
    const z = w.L.z,
      F0 = { o: w.from, u: w.u, v: w.v, z },
      [s0, s1, z0, z1] = [o.at, o.at + o.width, o.sill, o.head],
      trim = o.trim || 'trim',
      mid = (w.a + w.b) / 2,
      B = (m, s, d, h, dyn) => boxIn(o, m, F0, s, d, h, dyn),
      P = (s, d, h) => [...w.at(s, d), z + h];
    if (o.outsideFrame && !materials[o.outsideFrame]) {
      warn(`unknown material "${o.outsideFrame}" on "${o.id}"`, o.src);
      o.outsideFrame = null;
    }
    const nz = [0, 0, 1],
      u = [...w.u, 0];
    if (o.outside) {
      const s = roomAt(w.L, ...w.at((s0 + s1) / 2, w.a + 0.3)) ? -1 : 1;
      if (!materials[o.outside]) warn(`unknown material "${o.outside}" on "${o.id}"`, o.src);
      else
        o.two = {
          mat: o.outside,
          fixed: o.kind === 'door' && o.outsideFrame,
          /* a door's frame and stops, when they differ from its leaf */ mats: new Set([
            trim,
            o.frame || trim,
            o.mat || 'trim',
          ]),
          o: w.at(
            0,
            o.kind === 'door' && /^(swing|double)$/.test(o.type || 'swing')
              ? o.into === 'right'
                ? w.b + 0.146
                : w.a - 0.146
              : mid,
          ),
          v: w.v.map(v => v * s),
        };
    } // a hinged door changes over at its leaf
    if (o.round) {
      // reveal, frame ring and a disc of glass
      const [cx, cz, rx, rz] = roundOf(o),
        f = o.rail ?? 0.12,
        fm = o.frame || trim,
        TAU = Math.PI * 2,
        flat = o.round === 'bottom',
        n = 56;
      o.rooms = [w.a + 0.3, w.b - 0.3].map(d => roomAt(w.L, ...w.at(cx, d))?.id || null);
      if (flat && o.head < cz)
        warn(
          `window "${o.id}" is too low for a round bottom: it needs at least half its width in height`,
          o.src,
        );
      // the outline as pieces, each from a to b: functions of (k = how far in from the edge, d = across the wall); inn = toward the middle
      const arc = t => (k, d) => P(cx + (rx - k) * Math.cos(t), d, cz + (rz - k) * Math.sin(t)),
        corner = x => (k, d) => P(cx + x * (rx - k), d, o.head - k),
        local = q => [
          (q[0] - w.from[0]) * w.u[0] + (q[1] - w.from[1]) * w.u[1] - cx,
          q[2] - z - cz,
          (q[0] - w.from[0]) * w.v[0] + (q[1] - w.from[1]) * w.v[1],
        ],
        way = (x, h) => [-w.u[0] * x, -w.u[1] * x, -h];
      const ring = Array.from({ length: n }, (_, i) => [i, i + 1].map(k => (k / n) * TAU))
        .filter(([a]) => !flat || a > Math.PI - 0.001)
        .map(([a, b]) => ({
          a: arc(a),
          b: arc(b),
          inn: way(Math.cos((a + b) / 2), Math.sin((a + b) / 2)),
          uv: q => {
            const [s, h, d] = local(q);
            let t = Math.atan2(h / rz, s / rx);
            if (t < a - 1) t += TAU;
            return [d + Math.hypot(s, h), t * rx];
          },
        }));
      if (flat)
        ring.push(
          {
            a: arc(TAU),
            b: corner(1),
            inn: way(1, 0),
            uv: q => {
              const [s, h, d] = local(q);
              return [d + s, h];
            },
          },
          {
            a: corner(1),
            b: corner(-1),
            inn: way(0, 1),
            uv: q => {
              const [s, h, d] = local(q);
              return [d + h, s];
            },
          },
          {
            a: corner(-1),
            b: arc(Math.PI),
            inn: way(-1, 0),
            uv: q => {
              const [s, h, d] = local(q);
              return [d - s, h];
            },
          },
        );
      for (const { a, b, inn, uv } of ring) {
        now.piece = { uv };
        face(o, trim, [a(0, w.a), b(0, w.a), b(0, w.b), a(0, w.b)], inn);
        const two = o.two;
        if (two && o.outsideFrame) o.two = { ...two, mat: o.outsideFrame };
        face(o, fm, [a(f, mid + 0.1), b(f, mid + 0.1), b(f, mid - 0.1), a(f, mid - 0.1)], inn);
        for (const s of [1, -1])
          face(
            o,
            fm,
            [a(0, mid + s * 0.1), b(0, mid + s * 0.1), b(f, mid + s * 0.1), a(f, mid + s * 0.1)],
            [w.v[0] * s, w.v[1] * s, 0],
          );
        o.two = two;
      }
      if (site.spacer && o.rooms.includes(null))
        for (const { a, b, inn } of ring) {
          const S = site.spacer,
            k = f + OUT;
          now.piece = { g: [0, 0, 1], at: a(k, mid) };
          face(o, S, [a(k, mid + SP), b(k, mid + SP), b(k, mid - SP), a(k, mid - SP)], inn);
          for (const s of [1, -1])
            face(
              o,
              S,
              [a(f, mid + s * SP), b(f, mid + s * SP), b(k, mid + s * SP), a(k, mid + s * SP)],
              [w.v[0] * s, w.v[1] * s, 0],
            );
        }
      now.piece = null;
      face(
        o,
        'glass',
        ring.map(q => q.a(f, mid)),
        [...w.v, 0],
      );
      continue;
    }
    if (o.only) {
      const a = o.only > 0 ? w.a : w.b,
        b = a - o.only * o.niche,
        m = o.trim || w.matAt((s0 + s1) / 2, o.only),
        P = (s, d, h) => [...w.at(s, d), Math.min(z + h, w.topAt(s, d))];
      /* one that reaches past the wall's top ends at the roof */ for (const [s, k] of [
        [s0, 1],
        [s1, -1],
      ])
        face(
          o,
          m,
          [P(s, a, z0), P(s, b, z0), P(s, b, z1), P(s, a, z1)],
          u.map(v => v * k),
        );
      face(o, m, [P(s0, a, z1), P(s1, a, z1), P(s1, b, z1), P(s0, b, z1)], [0, 0, -1]);
      let foot = [[s0, s1]];
      for (const h of w.holes)
        if (!h.only && Math.abs(h.head - z0) < 0.01)
          foot = foot
            .flatMap(([p, r]) => [
              [p, Math.min(r, h.at)],
              [Math.max(p, h.at + h.width), r],
            ])
            .filter(([p, r]) => r - p > 0.001);
      for (const [p, r] of foot)
        face(o, m, [P(p, a, z0), P(r, a, z0), P(r, b, z0), P(p, b, z0)], [0, 0, 1]); // open toward a window or door right below it
      face(
        o,
        o.back || m,
        [P(s0, b, z0), P(s1, b, z0), P(s1, b, z1), P(s0, b, z1)],
        [w.v[0] * o.only, w.v[1] * o.only, 0],
      );
      o.rooms = [roomAt(w.L, ...w.at((s0 + s1) / 2, a + o.only * 0.3))?.id || null];
      continue;
    }
    face(o, trim, [P(s0, w.a, z0), P(s0, w.b, z0), P(s0, w.b, z1), P(s0, w.a, z1)], u);
    face(
      o,
      trim,
      [P(s1, w.a, z0), P(s1, w.b, z0), P(s1, w.b, z1), P(s1, w.a, z1)],
      u.map(v => -v),
    );
    const over = w.holes.find(
        h =>
          h.only && Math.abs(h.sill - z1) < 0.01 && h.at < s0 + 0.02 && h.at + h.width > s1 - 0.02,
      ),
      ha = w.a - (over?.only > 0 ? over.niche : 0),
      hb = w.b + (over?.only < 0 ? over.niche : 0);
    face(o, trim, [P(s0, ha, z1), P(s1, ha, z1), P(s1, hb, z1), P(s0, hb, z1)], [0, 0, -1]);
    const sides = [w.a + 0.3, w.b - 0.3].map(d => roomAt(w.L, ...w.at((s0 + s1) / 2, d)));
    const up = z0 > 0.01 ? 0 : 0.02; // a threshold lies just over the floor; a window sill closes the wall exactly, or daylight shows under it
    if (z0 > 0.01 || !sides[0] || !sides[1])
      face(
        o,
        z0 > 0.01 ? trim : o.threshold || 'concrete',
        [P(s0, w.a, z0 + up), P(s1, w.a, z0 + up), P(s1, w.b, z0 + up), P(s0, w.b, z0 + up)],
        nz,
      );
    o.rooms = sides.map(r => r?.id || null);
    const c = o.casing ?? (o.kind === 'opening' ? 0 : 0.29);
    if (c > 0)
      for (const [d0, d1] of [
        [w.a, w.a + 0.06],
        [w.b - 0.06, w.b],
      ]) {
        B(trim, [s0 - c, s0], [d0, d1], [Math.max(0, z0 - (z0 > 0.01 ? c : 0)), z1 + c]);
        B(trim, [s1, s1 + c], [d0, d1], [Math.max(0, z0 - (z0 > 0.01 ? c : 0)), z1 + c]);
        B(trim, [s0, s1], [d0, d1], [z1, z1 + c]);
        if (z0 > 0.01) B(trim, [s0, s1], [d0, d1], [z0 - c, z0]);
      }
    const sash = (
      m,
      /** @type {number[]} */ [a, b],
      /** @type {number[]} */ [h0, h1],
      d,
      f,
      th,
      dyn = undefined,
      gl = o.glass || 'glass',
    ) => {
      const D = [d - th / 2, d + th / 2];
      B(m, [a, a + f], D, [h0, h1], dyn);
      B(m, [b - f, b], D, [h0, h1], dyn);
      B(m, [a + f, b - f], D, [h0, h0 + f], dyn);
      B(m, [a + f, b - f], D, [h1 - f, h1], dyn);
      B(gl, [a + f, b - f], [d - 0.01, d + 0.01], [h0 + f, h1 - f], dyn);
      if (site.spacer && o.rooms.includes(null))
        edging((m, s, D, h) => B(m, s, D, h, dyn), [a + f, b - f], [h0 + f, h1 - f], d);
    };
    const fr = o.frame || trim,
      f = o.rail ?? 0.15;
    if (o.kind === 'window' && o.slide) {
      // two panels: one fixed, and on the room side of it one that E slides over it; `slide` = the end the moving one closes against
      const end = o.slide !== 'start',
        inn = sides[0] || !sides[1] ? 1 : -1,
        m = (s0 + s1) / 2,
        d = mid + inn * 0.07,
        th = 0.125,
        by = (end ? -1 : 1) * ((s1 - s0) / 2 - f / 2 - 0.008),
        dyn = {
          key: `window ${o.id}`,
          door: o.id,
          kind: 'slide',
          by: [w.u[0] * by, w.u[1] * by],
          open: o.open ? 1 : 0,
        },
        two = o.two,
        side = k => {
          if (two) o.two = { ...two, mat: o.outsideFrame || two.mat, o: w.at(0, k) };
        },
        h = [z0 + 0.008, z1 - 0.008];
      side(mid - inn * 0.07);
      sash(fr, end ? [s0, m + f / 2] : [m - f / 2, s1], h, mid - inn * 0.07, f, th);
      side(d);
      sash(fr, end ? [m - f / 2, s1 - 0.008] : [s0 + 0.008, m + f / 2], h, d, f, th, dyn);
      o.two = two;
      const k = end ? s1 - 0.008 - f / 2 : s0 + 0.008 + f / 2,
        c = (z0 + z1) / 2,
        l = Math.min(0.25, (z1 - z0) / 5),
        q = [d + (inn * th) / 2, d + inn * (th / 2 + 0.06)].sort((a, b) => a - b);
      B(o.pullMat || 'black', [k - 0.025, k + 0.025], q, [c - l, c + l], grip(dyn));
      casements.push({
        id: o.id,
        P: [P(s0, mid, z0), P(s1, mid, z0), P(s1, mid, z1), P(s0, mid, z1)],
      });
    } else if (o.kind === 'window') {
      if (o.two && o.outsideFrame) o.two = { ...o.two, mat: o.outsideFrame };
      const [cols, rows] = o.panes || [1, 1],
        cw = (s1 - s0) / cols,
        rh = (z1 - z0) / rows,
        [gc, gr] = o.grille || [1, 1];
      for (let i = 0; i < cols; i++)
        for (let j = 0; j < rows; j++) {
          const a = [s0 + i * cw, s0 + (i + 1) * cw],
            h = [z0 + j * rh, z0 + (j + 1) * rh];
          sash(fr, a, h, mid, f, 0.2);
          for (let k = 1; k < gc; k++)
            B(
              fr,
              [a[0] + (cw * k) / gc - 0.035, a[0] + (cw * k) / gc + 0.035],
              [mid - 0.05, mid + 0.05],
              [h[0] + f, h[1] - f],
            );
          for (let k = 1; k < gr; k++)
            B(
              fr,
              [a[0] + f, a[1] - f],
              [mid - 0.05, mid + 0.05],
              [h[0] + (rh * k) / gr - 0.035, h[0] + (rh * k) / gr + 0.035],
            );
        }
    }
    if (o.kind === 'door') doorIn(o, { w, z, s0, s1, z1, trim, mid, B, P, nz, u, sides, sash });
  }

  // things fixed to a door, such as a lock, move with it
  for (const h of objects)
    if (h.slides) {
      for (const p of parts.values()) if (p.kind === h.kind && p.id === h.id) p.dyn = h.slides;
      delete h.slides;
    }
  for (const h of objects)
    if (h.door) {
      const d = [...parts.values()].find(
        p => p.dyn?.door === h.door && (!h.leaf || p.dyn.key === h.door + h.leaf),
      )?.dyn;
      if (!d) {
        warn(
          `"${h.id}" is fixed to door "${h.door}", which does not exist or does not move`,
          h.src,
        );
        continue;
      }
      for (const p of parts.values())
        if (p.kind === h.kind && p.id === h.id)
          p.dyn = p.dyn?.lift
            ? { ...p.dyn, on: d.key } /* a shade on a door: rolls by itself, and swings along */
            : { ...d, grip: h.grip };
    }
  return {};
}
