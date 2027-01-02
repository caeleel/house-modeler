// An edit changes a few pieces of a house: only those are laid out anew, and all other surfaces keep their grids, their nodes' numbers and their place in the picture of the light. So the rays traced before still hold, apart from those that pass where something came, went or changed (`alter` in light-gpu.js). No DOM or three.js here.
// The book says what the solver holds: each part with its grids, and which nodes and which spots of the picture are free. A new book is made for each edit; the old one stays as it was, for light that is kept (keep.js).
import { NOWHERE } from './light-core.js';

// free rectangles in the picture: the smallest that fits is cut up
const place = (free, w, h) => {
  let best = -1;
  free.forEach(([, , W, H], i) => {
    if (W >= w && H >= h && (best < 0 || W * H < free[best][2] * free[best][3])) best = i;
  });
  if (best < 0) return null;
  const [x, y, W, H] = free.splice(best, 1)[0];
  if (W > w) free.push([x + w, y, W - w, H - h < W - w ? H : h]);
  if (H > h) free.push([x, y + h, H - h < W - w ? w : W, H - h]);
  return [x, y];
};
// free runs of nodes: [first, how many]
const run = (free, n) => {
  let best = -1;
  free.forEach(([, m], i) => {
    if (m >= n && (best < 0 || m < free[best][1])) best = i;
  });
  if (best < 0) return -1;
  const [a, m] = free[best];
  if (m === n) free.splice(best, 1);
  else free[best] = [a + n, m - n];
  return a;
};
const giveBack = (free, a, n) => {
  free.push([a, n]);
  free.sort((p, q) => p[0] - q[0]);
  for (let i = free.length - 1; i > 0; i--)
    if (free[i - 1][0] + free[i - 1][1] === free[i][0]) {
      free[i - 1][1] += free[i][1];
      free.splice(i, 1);
    }
};
// of a part, what its grids and the rays depend on (`mark`), and what only the sums do (`look`)
const look = p => [p.rgb, p.glow].map(String).join('|');
const placeOf = ({ at, r, h, dir, cone }) => JSON.stringify([at, r, h, dir, cone]);
const BESIDE = 4; // feet: surfaces this close to a lamp may have closer nodes for it (`toLamp` in light-core.js)
const boxOf = pos => {
  const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (let i = 0; i < pos.length; i++) {
    const k = i % 3;
    if (pos[i] < b[k]) b[k] = pos[i];
    if (pos[i] > b[k + 3]) b[k + 3] = pos[i];
  }
  return b;
};

export const sameNode = (P, N, has, i, p, n, had, j) => {
  if (has[i] !== had[j]) return false;
  if (has[i])
    for (let q = 0; q < 3; q++)
      if (
        Math.abs(P[i * 3 + q] - p[j * 3 + q]) > 1e-4 ||
        Math.abs(N[i * 3 + q] - n[j * 3 + q]) > 1e-4
      )
        return false;
  return true;
};
export class Book {
  /** @type {any} */
  next;
  /** @type {any} */
  lamps;
  /** @type {any} */
  frame;
  /** @type {any} */
  scale;
  /** @type {any} */
  now;
  /** @type {any} */
  of;
  /** @type {any} */
  nodes;
  /** @type {any} */
  rects;
  // from a whole layout (`prepare` in light-core.js). parts: as light-core wants them, with `mark` and `stand` (how far their door is open)
  static of(parts, lamps, { luv, sig, spots, data, scale, count, rows }) {
    const b = new Book(),
      { width, height, n, P, N, px, has, box } = data;
    b.parts = parts.map((p, uid) => b.entry(p, uid, luv[uid], p.stand));
    b.next = parts.length;
    b.lamps = lamps.map(l => ({ at: l.at, dir: l.dir, place: placeOf(l) }));
    b.frame = b.frameOf(parts);
    b.scale = scale;
    b.now = {
      width,
      height,
      sig,
      spots,
      ...Object.fromEntries(Object.entries({ P, N, px, has, box }).map(([k, v]) => [k, v.slice()])),
    };
    b.of = Array.from(data.part);
    b.nodes = n > count ? [[count, n - count]] : [];
    b.rects = height > rows ? [[0, rows, width, height - rows]] : [];
    return b;
  }
  entry(p, uid, luv, first) {
    return {
      uid,
      mark: p.mark,
      look: look(p),
      key: p.key,
      luv,
      stand: p.stand,
      first,
      size: p.idx.length,
      group: !p.glass && !!(p.join || p.level),
      box: boxOf(p.pos),
    };
  }
  frameOf(parts) {
    return JSON.stringify(parts.find(p => p.step?.house)?.step.house);
  }
  // what has to be done to get from here to these parts, or null when all must be laid out anew
  plan(parts, lamps) {
    if (this.frameOf(parts) !== this.frame) return null;
    const spare = this.lamps.map((l, i) => ({ ...l, i })),
      lampWas = lamps.map(l => {
        const place = placeOf(l),
          k = spare.findIndex(s => s.place === place);
        return k < 0 ? -1 : spare.splice(k, 1)[0].i;
      }),
      beside = [...spare, ...lamps.filter((_, i) => lampWas[i] < 0)].filter(l => !l.dir);
    const by = Map.groupBy(this.parts, e => `${e.mark}|${e.stand}`),
      was = parts.map(p => by.get(`${p.mark}|${p.stand}`)?.shift() || null),
      left = new Set([...by.values()].flat()),
      colors = [];
    // a lamp came, went or moved: what is near it is looked at again. Grids that come out as they were keep their nodes
    if (beside.length)
      was.forEach((e, i) => {
        if (
          !e ||
          !beside.some(({ at }) =>
            at.every((v, k) => v > e.box[k] - BESIDE && v < e.box[k + 3] + BESIDE),
          )
        )
          return;
        left.add(e);
        was[i] = null;
      });
    // walls that meet flat share their grids, and so does level paving: when one of them changes, all are looked at again
    const other = (p, e) =>
      !e || (e.group && e.look !== look(p)); /* one grid, one color: see `joined` */
    if (
      [...left].some(e => e.group) ||
      parts.some((p, i) => !p.glass && (p.join || p.level) && other(p, was[i]))
    )
      was.forEach((e, i) => {
        if (!e?.group) return;
        left.add(e);
        was[i] = null;
      });
    const add = parts.map((_, i) => i).filter(i => !was[i]);
    const sum = l => l.reduce((s, v) => s + v, 0),
      all = sum(parts.map(p => p.idx.length));
    if (sum(add.map(i => parts[i].idx.length)) > all * 0.5) return null;
    was.forEach((e, i) => {
      if (e && (e.look !== look(parts[i]) || e.key !== parts[i].key))
        colors.push({ uid: e.uid, rgb: parts[i].rgb, glow: parts[i].glow, key: parts[i].key });
    });
    return { add, drop: [...left].map(e => e.uid), was, colors, lamps, lampWas };
  }
  // the next book, and what to tell the solver; null when there is no room left. made: the layout of the added parts alone, at this book's scale
  turn(plan, parts, made) {
    const { add, was, colors } = plan,
      o = this.now,
      b = Object.assign(new Book(), this, {
        now: { ...o, sig: o.sig.slice(), spots: o.spots.slice() },
        of: this.of.slice(),
        nodes: this.nodes.map(r => [...r]),
        rects: this.rects.map(r => [...r]),
      }),
      g = b.now,
      gone = new Set(plan.drop),
      still = new Set(this.parts.filter(e => e.stand === e.first).map(e => e.uid)),
      free = new Set();
    for (const k of ['P', 'N', 'px', 'has', 'box']) g[k] = o[k].slice();
    for (const c of colors)
      b.of.forEach((uid, i) => {
        if (uid === c.uid) g.sig[i] = c.key + g.sig[i].slice(g.sig[i].indexOf('|'));
      });
    b.of.forEach((uid, i) => {
      if (gone.has(uid)) free.add(i);
    });
    b.lamps = plan.lamps.map(l => ({ at: l.at, dir: l.dir, place: placeOf(l) }));
    let msg = { drop: plan.drop, colors, lampWas: plan.lampWas };
    const news = new Map();
    if (add.length) {
      const d = made.data,
        m = made.sig.length,
        bare = s => s.slice(s.indexOf('|') + 1),
        old = Map.groupBy(
          [...free].filter(i => still.has(b.of[i])),
          i => bare(g.sig[i]),
        ),
        uid = Uint32Array.from(add, () => b.next++),
        slot = new Int32Array(m).fill(-1),
        kept = new Uint8Array(m),
        first = new Uint32Array(m),
        xy = new Uint32Array(m * 2);
      // a grid that comes out as it was keeps its nodes, also when a hole in it moved, as for a skylight: then the solver looks at the nodes that are not as before
      made.sig.forEach((s, c) => {
        const [f, nx, ny] = d.box.subarray(c * 3, c * 3 + 3),
          i = (old.get(bare(s)) || []).find(i => {
            if (!free.has(i)) return false;
            const e = o.box[i * 3];
            let other = 0;
            for (let k = 0; k < nx * ny; k++)
              if (!sameNode(d.P, d.N, d.has, f + k, o.P, o.N, o.has, e + k)) other++;
            return other <= nx * ny * 0.5;
          });
        if (i === undefined) return;
        free.delete(i);
        slot[c] = i;
        kept[c] = 1;
      });
      for (const i of free) b.release(i);
      const spare = [...free];
      // the largest first, they are the hardest to place
      const order = made.spots.map((_, c) => c).filter(c => !kept[c]);
      order.sort(
        (p, q) => made.spots[q][3] - made.spots[p][3] || made.spots[q][2] - made.spots[p][2],
      );
      for (const c of order) {
        const [, , nx, ny] = made.spots[c],
          a = run(b.nodes, nx * ny),
          at = a < 0 ? null : place(b.rects, nx, ny);
        if (!at) return null;
        const i = spare.length ? spare.pop() : b.of.length;
        slot[c] = i;
        b.of[i] = 0;
        g.spots[i] = [...at, nx, ny];
        if (i * 3 + 3 > g.box.length) {
          const l = new Uint32Array(Math.ceil((i + 50) * 1.1) * 3);
          l.set(g.box);
          g.box = l;
        }
        g.box.set([a, nx, ny], i * 3);
      }
      for (let c = 0; c < m; c++) {
        const i = slot[c],
          [f, nx, ny] = d.box.subarray(c * 3, c * 3 + 3),
          [x, y] = g.spots[i],
          a = g.box[i * 3];
        b.of[i] = uid[d.part[c]];
        g.sig[i] = made.sig[c];
        first[c] = a;
        xy.set([x, y], c * 2);
        for (let k = 0; k < nx * ny; k++) {
          g.has[a + k] = d.has[f + k];
          g.px[a + k] = (y + ((k / nx) | 0)) * g.width + x + (k % nx);
        }
        g.P.set(d.P.subarray(f * 3, (f + nx * ny) * 3), a * 3);
        g.N.set(d.N.subarray(f * 3, (f + nx * ny) * 3), a * 3);
      }
      // corners find their place in the large picture
      add.forEach((i, e) => {
        const l = made.luv[e],
          on = made.on[e],
          out = new Float32Array(l.length);
        for (let t = 0; t < on.length; t++) {
          const c = on[t],
            [x, y] = c < 0 ? [0, 0] : made.spots[c],
            [X, Y] = c < 0 ? [0, 0] : g.spots[slot[c]];
          for (let q = t * 6; q < t * 6 + 6; q += 2) {
            out[q] = (l[q] * d.width - x + X) / g.width;
            out[q + 1] = (l[q + 1] * d.height - y + Y) / g.height;
          }
        }
        news.set(i, b.entry(parts[i], uid[e], out, parts[i].stand));
      });
      msg = { ...msg, uid, slot, kept, first, xy, data: d };
    } else for (const i of free) b.release(i);
    msg.free = Uint32Array.from(free);
    b.parts = parts.map((p, i) =>
      was[i] ? { ...was[i], look: look(p), key: p.key, stand: p.stand } : news.get(i),
    );
    return { book: b, msg };
  }
  // doors that were moved with the solver's own means (`shift` in light-gpu.js)
  moved(moves) {
    const to = new Map(moves.map(m => [m.part, m.stand]));
    this.parts = this.parts.map(p => (to.has(p.uid) ? { ...p, stand: to.get(p.uid) } : p));
  }
  // in the order of the parts of the last edit
  shown() {
    const all = k => this.parts.map(p => p[k]);
    return { luv: all('luv'), uid: all('uid'), first: all('first') };
  }
  release(i) {
    const g = this.now,
      [a, nx, ny] = g.box.subarray(i * 3, i * 3 + 3);
    giveBack(this.nodes, a, nx * ny);
    this.rects.push([...g.spots[i]]);
    g.has.fill(0, a, a + nx * ny);
    g.px.fill(NOWHERE, a, a + nx * ny);
    g.box.fill(0, i * 3, i * 3 + 3);
    g.spots[i] = [0, 0, 0, 0];
    g.sig[i] = '';
    this.of[i] = NOWHERE;
  }
}

// a few boxes around many small ones ([x0, y0, z0, x1, y1, z1]), as tight as may be: each ray is held against all of them
export function gather(list, most = 20) {
  const join = (a, b) => a.map((v, k) => (k < 3 ? Math.min(v, b[k]) : Math.max(v, b[k]))),
    size = a => (a[3] - a[0] + 0.5) * (a[4] - a[1] + 0.5) * (a[5] - a[2] + 0.5);
  for (let cell = 0.5; list.length > 120; cell *= 1.6) {
    const by = new Map();
    for (const b of list) {
      const k = [0, 1, 2].map(k => Math.floor((b[k] + b[k + 3]) / 2 / cell)).join(),
        o = by.get(k);
      by.set(k, o ? join(o, b) : b);
    }
    list = [...by.values()];
  }
  list = [...list];
  for (;;) {
    let best = null,
      least = list.length > most ? Infinity : 0;
    for (let i = 0; i < list.length; i++)
      for (let j = 0; j < i; j++) {
        const u = join(list[i], list[j]),
          d = size(u) - size(list[i]) - size(list[j]);
        if (d < least) {
          least = d;
          best = [i, j, u];
        }
      }
    if (!best) return list;
    list.splice(best[0], 1);
    list[best[1]] = best[2];
  }
}

// What the flat triangles a cover and b do not, as boxes: of a wall or roof whose window moved only the old and the new hole, however differently it is cut into triangles. Each triangle: nine numbers
export function uncovered(a, b) {
  const sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]],
    dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2],
    cross = (p, q) => [
      p[1] * q[2] - p[2] * q[1],
      p[2] * q[0] - p[0] * q[2],
      p[0] * q[1] - p[1] * q[0],
    ],
    bound = l => [
      ...[0, 1, 2].map(k => Math.min(...l.map(v => v[k]))),
      ...[0, 1, 2].map(k => Math.max(...l.map(v => v[k]))),
    ],
    size = l => {
      let s = [0, 0, 0];
      for (let i = 2; i < l.length; i++) {
        const c = cross(sub(l[i - 1], l[0]), sub(l[i], l[0]));
        s = s.map((v, k) => v + c[k]);
      }
      return Math.hypot(...s) / 2;
    },
    tri = v => {
      const l = [v.slice(0, 3), v.slice(3, 6), v.slice(6, 9)].map(p => [...p]),
        c = cross(sub(l[1], l[0]), sub(l[2], l[0])),
        m = Math.hypot(...c);
      if (m < 1e-7) return null;
      const N = c.map(v => v / m);
      return {
        l,
        N,
        box: bound(l),
        edges: l.map((p, i) => {
          const e = cross(N, sub(l[(i + 1) % 3], p)),
            w = Math.hypot(...e);
          return [p, e.map(v => v / w)];
        }),
      };
    },
    // the part of a polygon on one side of an edge
    side = (l, [p, e], s) => {
      const out = [],
        d = l.map(v => dot(sub(v, p), e) * s);
      l.forEach((v, i) => {
        const j = (i + 1) % l.length;
        if (d[i] >= 0) out.push(v);
        if (d[i] > 0 !== d[j] > 0 && d[i] !== d[j]) {
          const t = d[i] / (d[i] - d[j]);
          out.push(v.map((x, k) => x + (l[j][k] - x) * t));
        }
      });
      return out;
    },
    B = b.map(tri).filter(Boolean),
    boxes = [],
    many = a.length * B.length > 2e6;
  for (const v of a) {
    const A = tri(v);
    if (!A) continue;
    let left = [A.l];
    for (const T of B) {
      if (!left.length || many) break;
      if ([0, 1, 2].some(k => T.box[k] > A.box[k + 3] + 1e-3 || T.box[k + 3] < A.box[k] - 1e-3))
        continue;
      if (
        Math.abs(dot(T.N, A.N)) < 0.99999 ||
        T.l.some(p => Math.abs(dot(sub(p, A.l[0]), A.N)) > 2e-3)
      )
        continue;
      const next = [];
      for (let p of left) {
        for (const e of T.edges) {
          const o = side(p, e, -1);
          if (o.length > 2 && size(o) > 1e-5) next.push(o);
          p = side(p, e, 1);
          if (p.length < 3 || size(p) < 1e-5) break;
        }
      }
      left = next;
    }
    for (const p of left) boxes.push(bound(p).map((v, k) => v + (k < 3 ? -0.02 : 0.02)));
  }
  return boxes;
}
