// The ruler (M) in Walk, Overview and on plan sheets: two clicks give a distance, and the pointer catches corners, middles and edges. With Shift the distance is square to what was clicked first: straight out from that wall, edge or line.
// `aim3` finds the spot in the house, `aim2` on a sheet. Both answer { p, kind, dirs, dir, on }: the spot (house feet or sheet units), what was caught ('corner' | 'middle' | 'center' (of a flat face) | 'edge' | 'crossing' | 'line' | 'face' | null), the directions square to the surfaces or lines that meet there, and that of the surface under the pointer.
// Tab locks the direction from the first spot to the pointer, until the next Tab (user): then only the distance follows, and what is caught counts as far as it lies along that line (`alongLine`, `onLine`; also in move.js).
import { exact } from './units.js';
const sub = (a, b) => a.map((v, i) => v - b[i]),
  dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0),
  add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k),
  len = a => Math.hypot(...a),
  unit = a => {
    const l = len(a) || 1;
    return a.map(v => v / l);
  },
  cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
const SMOOTH = Math.cos((20 * Math.PI) / 180),
  BEND = Math.cos((35 * Math.PI) / 180),
  HAIR = 1 / 200; // faces that meet at less than 20 degrees make no edge, edges that bend less than 35 no corner; two spots within 1/16" are the same

// ---------- the edges of a piece. P: its triangles, 9 numbers each. Seams inside a flat face, as where the parts of a wall around a window meet, are no edges
export function edgesOf(P) {
  const n = (P.length / 9) | 0,
    V = [],
    ids = new Map(),
    at = i => {
      const p = [P[i], P[i + 1], P[i + 2]],
        k = p.map(v => Math.round(v * 2000)).join();
      let v = ids.get(k);
      if (v === undefined) {
        ids.set(k, (v = V.length));
        V.push(p);
      }
      return v;
    },
    T = [],
    E = new Map();
  for (let t = 0; t < n; t++) {
    const v = [at(t * 9), at(t * 9 + 3), at(t * 9 + 6)];
    if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) continue;
    const c = cross(sub(V[v[1]], V[v[0]]), sub(V[v[2]], V[v[0]]));
    if (len(c) < 1e-9) continue;
    const N = unit(c),
      q = { v, n: N, d: dot(N, V[v[0]]) };
    T.push(q);
    for (let i = 0; i < 3; i++) {
      const a = v[i],
        b = v[(i + 1) % 3],
        k = a < b ? a * 1e7 + b : b * 1e7 + a,
        e = E.get(k) || E.set(k, { a, b, t: [] }).get(k);
      e.t.push(q);
    }
  }
  const S = [],
    alone = [];
  for (const e of E.values())
    if (e.t.length === 1) alone.push(e);
    else if (e.t.some(t => dot(t.n, e.t[0].n) < SMOOTH)) S.push([e.a, e.b]);
  const small = alone.length * (V.length + T.length) < 3e7,
    holds = (t, p) => {
      if (Math.abs(dot(t.n, p) - t.d) > 0.002) return false;
      for (let i = 0; i < 3; i++) {
        const a = V[t.v[i]],
          b = V[t.v[(i + 1) % 3]];
        if (dot(cross(sub(b, a), sub(p, a)), t.n) < 0) return false;
      }
      return true;
    };
  for (const e of alone) {
    if (!small) {
      S.push([e.a, e.b]);
      continue;
    }
    const A = V[e.a],
      D = sub(V[e.b], A),
      L = len(D),
      u = unit(D),
      cut = [
        [0, e.a],
        [L, e.b],
      ],
      own = e.t[0];
    V.forEach((p, i) => {
      if (i === e.a || i === e.b) return;
      const q = sub(p, A),
        s = dot(q, u);
      if (s > HAIR && s < L - HAIR && len(add(q, u, -s)) < 0.001) cut.push([s, i]);
    });
    cut.sort((a, b) => a[0] - b[0]);
    let out = cross(u, own.n);
    const third = V[own.v.find(i => i !== e.a && i !== e.b)];
    if (dot(out, sub(third, A)) > 0) out = out.map(v => -v);
    for (let i = 0; i + 1 < cut.length; i++) {
      const p = add(add(A, u, (cut[i][0] + cut[i + 1][0]) / 2), out, 0.004);
      if (!T.some(t => t !== own && dot(t.n, own.n) > 0.999 && holds(t, p)))
        S.push([cut[i][1], cut[i + 1][1]]);
    }
  }
  // pieces of one straight edge become one, so its middle is the real middle
  const near = V.map(() => []),
    seen = new Set(),
    done = new Set(),
    out = [];
  for (const s of S) {
    const k = s[0] < s[1] ? `${s[0]} ${s[1]}` : `${s[1]} ${s[0]}`;
    if (seen.has(k)) continue;
    seen.add(k);
    near[s[0]].push(s);
    near[s[1]].push(s);
  }
  const other = (s, v) => (s[0] === v ? s[1] : s[0]),
    way = (s, v) => unit(sub(V[other(s, v)], V[v])),
    corner = near.map((l, v) => {
      const w = l.map(s => way(s, v));
      return (
        l.length === 1 ||
        w.some((a, i) =>
          w.some((b, j) => (j > i && Math.abs(dot(a, b)) < BEND) || (j > i && dot(a, b) > 0.999)),
        )
      );
    });
  for (const s of near.flat()) {
    if (done.has(s)) continue;
    done.add(s);
    const run = (from, v) => {
      for (let c = from; ;) {
        const w = way(c, v),
          q = near[v].find(q => !done.has(q) && dot(way(q, v), w) < -0.99999);
        if (!q) return v;
        done.add(q);
        v = other(q, v);
        c = q;
      }
    };
    const a = run(s, s[0]),
      b = run(s, s[1]);
    out.push({ a: V[a], b: V[b], ca: corner[a], cb: corner[b] });
  }
  return out;
}

// ---------- the middles of its flat faces: [{ p, n }]. A face is what hangs together in one plane; tiny ones, as on curves, are left out
export function centersOf(P) {
  const ids = new Map(),
    up = [],
    root = i => {
      while (up[i] !== i) i = up[i] = up[up[i]];
      return i;
    },
    T = [];
  for (let i = 0; i + 8 < P.length; i += 9) {
    const a = [P[i], P[i + 1], P[i + 2]],
      b = [P[i + 3], P[i + 4], P[i + 5]],
      c = [P[i + 6], P[i + 7], P[i + 8]],
      N = cross(sub(b, a), sub(c, a)),
      l = len(N);
    if (l < 1e-9) continue;
    const n = N.map(v => v / l),
      plane = `${n.map(v => Math.round(v * 200)).join()} ${Math.round(dot(n, a) * 100)}`,
      v = [a, b, c].map(p => {
        const k = `${plane} ${p.map(q => Math.round(q * 1000)).join()}`;
        let j = ids.get(k);
        if (j === undefined) {
          ids.set(k, (j = up.length));
          up.push(j);
        }
        return j;
      });
    up[root(v[1])] = root(v[0]);
    up[root(v[2])] = root(v[0]);
    T.push({ v: v[0], n, l, c: [a, b, c] });
  }
  const F = new Map();
  for (const t of T) {
    const k = root(t.v),
      f =
        F.get(k) ||
        F.set(k, { n: t.n, area: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }).get(k);
    f.area += t.l / 2;
    for (const p of t.c)
      for (let i = 0; i < 3; i++) {
        f.lo[i] = Math.min(f.lo[i], p[i]);
        f.hi[i] = Math.max(f.hi[i], p[i]);
      }
  }
  return [...F.values()]
    .filter(f => f.area > 0.04)
    .map(f => ({ p: f.lo.map((v, i) => (v + f.hi[i]) / 2), n: f.n }));
}

// ---------- the spot under the pointer in the house. cam: { o, r, u, f: eye, right, up and forward; x, y: the pointer as slopes; s: slope of one pixel }, solids: [{ P, box, both, on, edges, centers }]
export function aim3(cam, solids, R = 15) {
  const { o, r, u, f, s } = cam,
    see = p => {
      const q = sub(p, o),
        w = dot(q, f);
      return w > 0.02 ? [(dot(q, r) / w - cam.x) / s, (dot(q, u) / w - cam.y) / s, w] : null;
    },
    hits = l => {
      let x0 = 1e9,
        x1 = -1e9,
        y0 = 1e9,
        y1 = -1e9;
      for (const q of l) {
        if (!q) return !l.every(q => !q);
        x0 = Math.min(x0, q[0]);
        x1 = Math.max(x1, q[0]);
        y0 = Math.min(y0, q[1]);
        y1 = Math.max(y1, q[1]);
      }
      return x0 < R && x1 > -R && y0 < R && y1 > -R;
    };
  // what lies within R pixels of the pointer
  const T = [],
    near = [];
  for (const g of solids) {
    const b = g.box;
    if (
      !hits(
        [0, 1, 2, 3, 4, 5, 6, 7].map(i =>
          see([b[i & 1 ? 3 : 0], b[i & 2 ? 4 : 1], b[i & 4 ? 5 : 2]]),
        ),
      )
    )
      continue;
    near.push(g);
    const P = g.P,
      q = [0, 0, 0];
    for (let i = 0; i < P.length; i += 9) {
      let x0 = 1e9,
        x1 = -1e9,
        y0 = 1e9,
        y1 = -1e9,
        behind = 0;
      for (let k = 0; k < 9; k += 3) {
        const x = P[i + k] - o[0],
          y = P[i + k + 1] - o[1],
          z = P[i + k + 2] - o[2],
          w = x * f[0] + y * f[1] + z * f[2];
        if (w < 0.02) {
          behind++;
          continue;
        }
        const a = ((x * r[0] + y * r[1] + z * r[2]) / w - cam.x) / s,
          c = ((x * u[0] + y * u[1] + z * u[2]) / w - cam.y) / s;
        if (a < x0) x0 = a;
        if (a > x1) x1 = a;
        if (c < y0) y0 = c;
        if (c > y1) y1 = c;
      }
      if (behind === 3 || (!behind && (x0 > R || x1 < -R || y0 > R || y1 < -R))) continue;
      const a = [P[i], P[i + 1], P[i + 2]],
        b = [P[i + 3], P[i + 4], P[i + 5]],
        c = [P[i + 6], P[i + 7], P[i + 8]],
        n = cross(sub(b, a), sub(c, a));
      if (len(n) < 1e-10) continue;
      const N = unit(n);
      T.push({ a, b, c, n: N, d: dot(N, a), g });
    }
  }
  const cast = (x, y) => {
    const d = add(add(f, r, cam.x + x * s), u, cam.y + y * s);
    let best = null;
    for (const t of T) {
      const k = dot(t.n, d);
      if (Math.abs(k) < 1e-9 || (!t.g.both && k > 0)) continue;
      const w = (t.d - dot(t.n, o)) / k;
      if (w < 0.05 || (best && w >= best.w)) continue;
      const p = add(o, d, w);
      if (inside(t, p, 1e-5)) best = { w, p, t };
    }
    return best;
  };
  const inside = (t, p, slack) =>
    Math.abs(dot(t.n, p) - t.d) < slack + 1e-4 &&
    [
      [t.a, t.b],
      [t.b, t.c],
      [t.c, t.a],
    ].every(([a, b]) => dot(cross(sub(b, a), sub(p, a)), t.n) >= -slack * len(sub(b, a)));
  const mid = cast(0, 0),
    around = [mid];
  for (let i = 0; i < 8; i++)
    around.push(cast(9 * Math.cos((i * Math.PI) / 4), 9 * Math.sin((i * Math.PI) / 4)));
  const flat = [];
  for (const h of around)
    if (h && !flat.some(q => dot(q.n, h.t.n) > 0.9998 && Math.abs(q.d - h.t.d) < 0.002))
      flat.push(h.t);
  const found = [],
    put = (p, kind) => {
      const q = see(p);
      if (!q) return;
      const far = Math.hypot(q[0], q[1]);
      if (far > (kind === 'corner' || kind === 'center' ? 11 : 8)) return;
      found.push({ p, kind, far, q });
    };
  // the spot of a line that the pointer is nearest to, on the screen
  const nearest = (a, b, ends) => {
    let A = see(a),
      B = see(b);
    if (!A || !B) {
      const wa = dot(sub(a, o), f),
        wb = dot(sub(b, o), f);
      if (wa < 0.02 && wb < 0.02) return null;
      const t = (0.05 - wa) / (wb - wa),
        c = add(a, sub(b, a), t);
      if (!A) ((a = c), (A = see(a)));
      else ((b = c), (B = see(b)));
      if (!A || !B) return null;
    }
    const dx = B[0] - A[0],
      dy = B[1] - A[1],
      l = dx * dx + dy * dy;
    if (l < 1e-9) return a;
    let t = -(A[0] * dx + A[1] * dy) / l;
    if (ends) t = Math.max(0, Math.min(1, t));
    const k = (t * A[2]) / (B[2] + t * (A[2] - B[2]));
    return Number.isFinite(k) ? add(a, sub(b, a), k) : null;
  };
  for (const g of near)
    for (const e of g.edges()) {
      if (!hits([see(e.a), see(e.b)])) continue;
      if (e.ca) put(e.a, 'corner');
      if (e.cb) put(e.b, 'corner');
      if (e.ca && e.cb) put(add(e.a, sub(e.b, e.a), 0.5), 'middle');
      const p = nearest(e.a, e.b, true);
      if (p) put(p, 'edge');
    }
  for (const g of near)
    for (const c of g.centers()) if (g.both || dot(c.n, sub(o, c.p)) > 0) put(c.p, 'center');
  // where two or three surfaces meet that share no edge: a wall and the ceiling, a cabinet and the wall behind it
  const on = (t, p) =>
      T.some(q => dot(q.n, t.n) > 0.9998 && Math.abs(q.d - t.d) < 0.002 && inside(q, p, 0.003)),
    apart = (a, b) => Math.abs(dot(a.n, b.n)) < 0.966;
  for (let i = 0; i < flat.length; i++)
    for (let j = i + 1; j < flat.length; j++) {
      const a = flat[i],
        b = flat[j];
      if (!apart(a, b)) continue;
      const D = cross(a.n, b.n),
        l = dot(D, D),
        p0 = add(
          cross(b.n, D).map(v => (v * a.d) / l),
          cross(D, a.n),
          b.d / l,
        ),
        w = unit(D),
        q = add(p0, w, dot(sub((mid || around.find(h => h)).p, p0), w)),
        p = nearest(q, add(q, w, 0.05), false);
      if (p && on(a, p) && on(b, p)) put(p, 'edge');
      for (let k = j + 1; k < flat.length; k++) {
        const c = flat[k],
          v = dot(D, c.n);
        if (Math.abs(v) < 0.1 || !apart(a, c) || !apart(b, c)) continue;
        const z = add(
          add(
            cross(b.n, c.n).map(x => (x * a.d) / v),
            cross(c.n, a.n),
            b.d / v,
          ),
          D,
          c.d / v,
        );
        if (on(a, z) && on(b, z) && on(c, z)) put(z, 'corner');
      }
    }
  const order = { corner: 0, middle: 1, center: 2, edge: 3 },
    shows = h => {
      const c = cast(h.q[0], h.q[1]);
      return !c || c.w > h.q[2] - Math.max(0.02, h.q[2] * 0.002);
    };
  found.sort(
    (a, b) =>
      order[a.kind] - order[b.kind] ||
      (Math.abs(a.far - b.far) > 0.5 ? a.far - b.far : a.q[2] - b.q[2]),
  );
  const best = found.find(shows);
  if (!best)
    return mid && { p: mid.p, kind: 'face', dirs: [mid.t.n], dir: mid.t.n, on: mid.t.g.on };
  const dirs = [];
  for (const t of T)
    if (inside(t, best.p, 0.004) && !dirs.some(d => Math.abs(dot(d, t.n)) > 0.999)) dirs.push(t.n);
  const top = mid?.t || T.find(t => inside(t, best.p, 0.004));
  if (!dirs.length && top) dirs.push(top.n);
  return { p: best.p, kind: best.kind, dirs, dir: top?.n, on: top?.g.on };
}

// ---------- the same on a sheet. L: its lines, 5 numbers each: both ends, and which of them are real ends (1: the first, 2: the second; a curve is drawn as many short lines); k: pixels to a sheet unit
export function aim2(L, p, k) {
  const R = 9 / k,
    C = [];
  for (let i = 0; i < L.length; i += 5) {
    const ax = L[i],
      ay = L[i + 1],
      bx = L[i + 2],
      by = L[i + 3];
    if (
      (ax < p[0] - R && bx < p[0] - R) ||
      (ax > p[0] + R && bx > p[0] + R) ||
      (ay < p[1] - R && by < p[1] - R) ||
      (ay > p[1] + R && by > p[1] + R)
    )
      continue;
    const dx = bx - ax,
      dy = by - ay,
      l = dx * dx + dy * dy;
    if (l < 1e-9) continue;
    const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / l)),
      q = [ax + dx * t, ay + dy * t],
      far = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (far < R) C.push({ a: [ax, ay], b: [bx, by], n: unit([-dy, dx]), q, far, ends: L[i + 4] });
  }
  if (!C.length)
    return {
      p,
      kind: null,
      dirs: [
        [1, 0],
        [0, 1],
      ],
    };
  C.sort((a, b) => a.far - b.far);
  C.length = Math.min(C.length, 60);
  let best = null;
  const put = (q, kind) => {
    const far = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (far < R && (!best || far < best.far - 1e-9)) best = { p: q, kind, far };
  };
  for (const c of C) {
    if (c.ends & 1) put(c.a, 'corner');
    if (c.ends & 2) put(c.b, 'corner');
  }
  C.forEach((c, i) => {
    for (let j = i + 1; j < C.length; j++) {
      const e = C[j],
        v = c.n[0] * e.n[1] - c.n[1] * e.n[0];
      if (Math.abs(v) < 0.1) continue;
      const s = dot(c.n, c.a),
        t = dot(e.n, e.a),
        q = [(s * e.n[1] - t * c.n[1]) / v, (c.n[0] * t - e.n[0] * s) / v];
      if ([c, e].every(g => dot(sub(q, g.a), sub(q, g.b)) <= 1e-6)) put(q, 'crossing');
    }
  });
  if (!best)
    for (const c of C)
      if (c.ends === 3) put([(c.a[0] + c.b[0]) / 2, (c.a[1] + c.b[1]) / 2], 'middle');
  best ||= { p: C[0].q, kind: 'line' };
  const dirs = [],
    tol = Math.max(0.02, 0.3 / k);
  for (const c of C)
    if (
      Math.abs(dot(c.n, sub(best.p, c.a))) < tol &&
      dot(sub(best.p, c.a), sub(best.p, c.b)) < tol * len(sub(c.a, c.b)) &&
      !dirs.some(d => Math.abs(dot(d, c.n)) > 0.9995)
    )
      dirs.push(c.n);
  return { p: best.p, kind: best.kind, dirs, dir: C[0].n };
}

// ---------- with Shift: from the first spot straight out from its surface or line, as far as the second one is in that direction. Where several meet, at a corner, the one that faces what the pointer is on counts, else the one with the longest way
export function square(a, b) {
  const D = sub(b.p, a.p),
    way = (a.kind ? a.dirs : b.dir ? [b.dir] : a.dirs).filter(
      n => Math.abs(dot(n, D)) > 1e-3 * (len(D) || 1),
    );
  if (!way.length) return null;
  const n =
    (b.dir && way.find(n => Math.abs(dot(n, b.dir)) > 0.996)) ||
    way.reduce((x, y) => (Math.abs(dot(y, D)) > Math.abs(dot(x, D)) ? y : x));
  return add(a.p, n, dot(n, D));
}

// ---------- with Tab: the direction stays locked, and only the distance follows the pointer. on(a, n, p): the spot of the line through a along n (length 1) that is square to p
export const onLine = (a, n, p) => add(a, n, dot(n, sub(p, a)));
// where that line comes closest to the ray under the pointer, null when it does so behind the eye or runs along the ray
export function alongLine(a, n, { o, d }) {
  const D = unit(d),
    w = sub(a, o),
    b = dot(D, n),
    k = 1 - b * b;
  if (k < 1e-4) return null;
  const t = (b * dot(D, w) - dot(n, w)) / k;
  return dot(D, w) + t * b > 0.02 && Math.abs(t) < 500 ? add(a, n, t) : null;
}
// that line as a thin guide, both ways; far = how long
export function guide(g, px, a, n, k, far = 80) {
  const P = [];
  for (let i = -60; i <= 60; i++) P.push(px(add(a, n, far * (i / 60) ** 3)));
  for (const [c, w, dash] of /** @type {any[][]} */ ([
    ['rgba(255,255,255,.7)', 3, []],
    [BLUE, 1.2, [3 * k, 5 * k]],
  ])) {
    g.strokeStyle = c;
    g.lineWidth = w * k;
    g.setLineDash(dash);
    g.beginPath();
    let pen = 0;
    for (const q of P) {
      if (!q) {
        pen = 0;
        continue;
      }
      g[pen ? 'lineTo' : 'moveTo'](...q);
      pen = 1;
    }
    g.stroke();
  }
  g.setLineDash([]);
}

// ---------- what was measured, and drawing it over the view
export const BLUE = '#1769ff';
const NAMES = {
  corner: 'corner',
  middle: 'middle',
  center: 'center',
  edge: 'edge',
  crossing: 'crossing',
  line: 'line',
};
// the sign for what the pointer has caught, at q on the screen, with its name
export function caught(g, q, K, k) {
  const r = 6 * k;
  for (const [c, z] of /** @type {any[][]} */ ([
    ['#fff', 5],
    [BLUE, 2.2],
  ])) {
    g.strokeStyle = c;
    g.lineWidth = z * k;
    g.beginPath();
    if (K === 'corner') g.rect(q[0] - r, q[1] - r, r * 2, r * 2);
    else if (K === 'middle') {
      g.moveTo(q[0], q[1] - r * 1.1);
      g.lineTo(q[0] + r * 1.1, q[1] + r * 0.8);
      g.lineTo(q[0] - r * 1.1, q[1] + r * 0.8);
      g.closePath();
    } else if (K === 'edge' || K === 'line' || K === 'crossing') {
      g.moveTo(q[0] - r, q[1] - r);
      g.lineTo(q[0] + r, q[1] + r);
      g.moveTo(q[0] + r, q[1] - r);
      g.lineTo(q[0] - r, q[1] + r);
    } else if (K === 'center') {
      g.arc(...q, r, 0, 7);
      g.moveTo(q[0] + 1.2 * k, q[1]);
      g.arc(...q, 1.2 * k, 0, 7);
    } else g.arc(...q, 3 * k, 0, 7);
    g.stroke();
  }
  if (NAMES[K]) {
    g.font = `500 ${12 * k}px system-ui`;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.lineWidth = 3.5 * k;
    g.strokeStyle = 'rgba(255,255,255,.95)';
    g.strokeText(NAMES[K], q[0] + 13 * k, q[1] + 15 * k);
    g.fillStyle = BLUE;
    g.fillText(NAMES[K], q[0] + 13 * k, q[1] + 15 * k);
  }
}
export class Ruler {
  constructor() {
    this.on = false;
    this.shift = false;
    this.done = [];
    this.a = this.b = this.lock = null;
  } // lock: the direction Tab holds on to, length 1
  // unit(p): sheet units to a foot around there, 1 in the house; step: the smallest part of an inch worth showing
  click(key, b, square_, unit, step) {
    if (!this.a) {
      this.a = { ...b, key, unit, step };
      this.lock = null;
      return;
    }
    const m = this.make(this.a, b, square_);
    if (m.d < 1e-4) return;
    this.done.push(m);
    this.a = this.lock = null;
  }
  tab() {
    if (!this.a || !this.b) return;
    if (this.lock) {
      this.lock = null;
      return;
    }
    const D = sub(this.make(this.a, this.b, this.shift).to, this.a.p);
    if (len(D) > 1e-3) this.lock = unit(D);
  }
  make(a, b, sq) {
    const f = this.lock ? onLine(a.p, this.lock, b.p) : sq ? square(a, b) : null,
      to = f || b.p;
    return {
      key: a.key,
      a: a.p,
      to,
      off: f && len(sub(b.p, f)) > 1e-3 ? b.p : null,
      sq: !!f && !this.lock,
      d: len(sub(to, a.p)) / a.unit,
      step: a.step,
      on: [a.on, b.on],
    };
  }
  of(key) {
    return this.done.filter(m => m.key === key);
  }
  undo(key) {
    if (this.a) {
      this.a = null;
      return true;
    }
    const i = this.done.findLastIndex(m => m.key === key);
    if (i >= 0) this.done.splice(i, 1);
    return i >= 0;
  }
  clear(key) {
    this.done = this.done.filter(m => m.key !== key);
    this.a = null;
  }
  // px(p): the spot on the screen, or null when it lies behind the eye
  draw(g, px, w, h, k, key) {
    if (!this.on) return;
    g.save();
    g.lineCap = g.lineJoin = 'round';
    const seen = (a, b) => {
      let A = px(a),
        B = px(b);
      if (!A && !B) return null;
      if (!A || !B) {
        let t0 = 0,
          t1 = 1,
          best;
        for (let i = 0; i < 24; i++) {
          const t = (t0 + t1) / 2,
            q = px(add(a, sub(b, a), t));
          if (q) best = q;
          if (!!q === !!A) t0 = t;
          else t1 = t;
        }
        if (!best) return null;
        if (A) B = best;
        else A = best;
      } // cut to the view
      let t0 = 0,
        t1 = 1;
      const dx = B[0] - A[0],
        dy = B[1] - A[1];
      for (const [p, q] of [
        [-dx, A[0]],
        [dx, w - A[0]],
        [-dy, A[1]],
        [dy, h - A[1]],
      ]) {
        if (!p) {
          if (q < 0) return null;
          continue;
        }
        const t = q / p;
        if (p < 0) t0 = Math.max(t0, t);
        else t1 = Math.min(t1, t);
      }
      return t0 < t1
        ? [
            [A[0] + dx * t0, A[1] + dy * t0],
            [A[0] + dx * t1, A[1] + dy * t1],
          ]
        : null;
    };
    const line = (s, dash) => {
        if (!s) return;
        for (const [c, q] of /** @type {any[][]} */ ([
          ['rgba(255,255,255,.85)', 5],
          [BLUE, 2],
        ])) {
          g.strokeStyle = c;
          g.lineWidth = q * k;
          g.setLineDash(dash && c === BLUE ? [5 * k, 5 * k] : []);
          g.beginPath();
          g.moveTo(...s[0]);
          g.lineTo(...s[1]);
          g.stroke();
        }
        g.setLineDash([]);
      },
      dotAt = p => {
        const q = px(p);
        if (!q) return;
        g.beginPath();
        g.arc(...q, 4 * k, 0, 7);
        g.fillStyle = BLUE;
        g.fill();
        g.lineWidth = 1.5 * k;
        g.strokeStyle = '#fff';
        g.stroke();
      };
    const L = [...this.of(key)];
    if (this.a?.key === key && this.b) L.push(this.make(this.a, this.b, this.shift));
    const tags = [];
    if (this.lock && this.a?.key === key) guide(g, px, this.a.p, this.lock, k, 80 * this.a.unit);
    for (const m of L) {
      const s = seen(m.a, m.to);
      if (m.off) line(seen(m.to, m.off), true);
      line(s);
      dotAt(m.a);
      dotAt(m.to);
      if (!s || m.d < 1e-4) continue;
      const D = sub(m.to, m.a),
        run = Math.hypot(D[0], D[1]),
        up = Math.abs(D[2] || 0);
      tags.push([
        s,
        exact(m.d, m.step),
        !m.sq && D.length === 3 && run > 0.01 && up > 0.01
          ? `${exact(run, m.step)} across, ${exact(up, m.step)} ${D[2] > 0 ? 'up' : 'down'}`
          : '',
      ]);
    }
    for (const [s, t, more] of tags) {
      g.font = `600 ${14 * k}px system-ui`;
      const a = g.measureText(t).width;
      g.font = `${12 * k}px system-ui`;
      const wide = Math.max(a, more ? g.measureText(more).width : 0) + 18 * k,
        high = (more ? 42 : 25) * k,
        way = Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]);
      let x = (s[0][0] + s[1][0]) / 2,
        y = (s[0][1] + s[1][1]) / 2;
      if (way < Math.hypot(wide, high) + 24 * k) y = Math.min(s[0][1], s[1][1]) - high / 2 - 12 * k;
      x = Math.max(wide / 2 + 4, Math.min(w - wide / 2 - 4, x));
      y = Math.max(high / 2 + 4, Math.min(h - high / 2 - 4, y));
      g.beginPath();
      g.roundRect(x - wide / 2, y - high / 2, wide, high, 7 * k);
      g.fillStyle = 'rgba(255,255,255,.96)';
      g.fill();
      g.strokeStyle = BLUE;
      g.lineWidth = 1.2 * k;
      g.stroke();
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#17211b';
      g.font = `600 ${14 * k}px system-ui`;
      g.fillText(t, x, more ? y - 8 * k : y + k);
      if (more) {
        g.fillStyle = '#5a655e';
        g.font = `${12 * k}px system-ui`;
        g.fillText(more, x, y + 10 * k);
      }
    }
    if (this.a?.key === key && !this.b) dotAt(this.a.p);
    const q = this.b && px(this.b.p);
    if (q) {
      caught(g, q, this.b.kind, k);
    }
    g.restore();
  }
}
