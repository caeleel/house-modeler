// A door, drawer or panel on the move. Its own soft light is worked out again only once it stands still, so until then the light it had is made brighter or darker by how the light in the air changes around it (light-air.js): what comes from six sides, at four corners of the leaf, at a few stops along its way, blended for each face by where it looks. When the light at the end of the way is known beforehand (ahead.js), the picture itself goes there along with the room, and this only adds what lies between: nothing at both ends, so the door has its final light when it stops (user: it lagged behind the room). Smooth, so no seams show between its pieces. No DOM or three.js here, apart from the meshes' own numbers.
import { halves, toHalf } from './light-air.js';

const STOPS = 6,
  MOST = Math.log(6), // never more than this much brighter or darker than it was
  LEAST = Math.log(2); // the same for what slides: it looks the same way all along
export class Swing {
  // pose(v, t, turn): numbers of points (or, with turn, of directions) with the door t open; now: the picture of the light as it shows; pieces: [{ m: mesh, own: its places in the picture, first: how far open it was laid out }]. Those that borrow another place (`lift` in scene.js) are judged by what is there. then: see `then` in ahead.js
  constructor({ air, pose, t, pieces, picture, slides, then }) {
    Object.assign(this, { air, pose, then, left: 1, stops: [], most: slides ? LEAST : MOST });
    const xy = [0, 0, 0, 0, 0, 0];
    let lo = 1e9,
      hi = -1e9;
    this.skip = new Set();
    for (const { m, first } of pieces) {
      const { pos } = m.userData.part;
      for (let i = 0; i < pos.length; i += 3) {
        const [x, y, z] = [pos[i], pos[i + 1], pos[i + 2]];
        [1, x, y, x * x, x * y, y * y].forEach((v, k) => (xy[k] += v));
        lo = Math.min(lo, z);
        hi = Math.max(hi, z);
      }
      for (const i of air.within(pose(pos, first, false))) this.skip.add(i);
    } // its own nodes say nothing about the air
    // the leaf's own directions: along it, through it, up
    const [n, sx, sy] = xy,
      mid = [sx / n, sy / n],
      [a, b, c] = [xy[3] / n - mid[0] ** 2, xy[4] / n - mid[0] * mid[1], xy[5] / n - mid[1] ** 2],
      q = Math.atan2(2 * b, a - c) / 2,
      e = [Math.cos(q), Math.sin(q), 0];
    this.axes = [e, [-e[1], e[0], 0], [0, 0, 1]];
    let [u0, u1] = [1e9, -1e9];
    for (const { m } of pieces) {
      const { pos } = m.userData.part;
      for (let i = 0; i < pos.length; i += 3) {
        const u = (pos[i] - mid[0]) * e[0] + (pos[i + 1] - mid[1]) * e[1];
        u0 = Math.min(u0, u);
        u1 = Math.max(u1, u);
      }
    }
    const at = (f, g) => {
      const u = u0 + (u1 - u0) * f;
      return [mid[0] + e[0] * u, mid[1] + e[1] * u, lo + (hi - lo) * g];
    };
    this.corners = [at(0.2, 0.2), at(0.8, 0.2), at(0.2, 0.8), at(0.8, 0.8)];
    // for each corner of each triangle: how much it has of the six sides and four corners, and the light it starts from
    const start = this.cube(t),
      end = (then && this.cube(then.to)) || start,
      H = halves(),
      spot = (a, i) =>
        (Math.min(picture.height - 1, (a[i * 2 + 1] * picture.height) | 0) * picture.width +
          Math.min(picture.width - 1, (a[i * 2] * picture.width) | 0)) *
        4,
      log = v => Math.log(Math.max(1e-4, v));
    this.dead = !start;
    if (this.dead) return;
    this.pieces = pieces.map(({ m, own }) => {
      const { pos, nor, idx } = m.userData.part,
        uv = m.geometry.attributes.uv1.array,
        k = idx.length,
        side = new Uint8Array(k * 3),
        part = new Float32Array(k * 3),
        where = new Float32Array(k * 2),
        base = new Float32Array(k * 3),
        goal = new Float32Array(then ? k * 3 : 0),
        borrows = new Uint8Array(k),
        v = [0, 0, 0],
        P = { m, side, part, where, borrows };
      for (let i = 0; i < k; i++) {
        const j = idx[i] * 3,
          u = (pos[j] - mid[0]) * e[0] + (pos[j + 1] - mid[1]) * e[1];
        where[i * 2] = Math.min(1, Math.max(0, ((u - u0) / (u1 - u0 || 1) - 0.2) / 0.6));
        where[i * 2 + 1] = Math.min(
          1,
          Math.max(0, ((pos[j + 2] - lo) / (hi - lo || 1) - 0.2) / 0.6),
        );
        this.axes.forEach((a, s) => {
          const d = nor[j] * a[0] + nor[j + 1] * a[1] + nor[j + 2] * a[2];
          side[i * 3 + s] = s * 2 + (d < 0 ? 1 : 0);
          part[i * 3 + s] = d * d;
        });
        if (uv[i * 2] !== own[i * 2] || uv[i * 2 + 1] !== own[i * 2 + 1]) {
          borrows[i] = 1;
          const o = spot(uv, i);
          // in the end they show what their own place will have
          if (then)
            for (let c = 0; c < 3; c++)
              goal[i * 3 + c] =
                log(H[then.picture.data[spot(own, i) + c]]) - log(H[then.picture.data[o + c]]);
          for (let c = 0; c < 3; c++) v[c] = H[picture.data[o + c]];
        } else {
          if (then) {
            this.blend(P, i, end, v);
            for (let c = 0; c < 3; c++) goal[i * 3 + c] = log(v[c]);
          }
          this.blend(P, i, start, v);
        }
        for (let c = 0; c < 3; c++) base[i * 3 + c] = log(v[c]);
      }
      return { ...P, base, goal, gain: new Float32Array(k * 3).fill(1) };
    });
  }
  // light from the six sides at the four corners, with the door t open: [corner][side][color] in a row
  cube(t) {
    const out = new Float32Array(72),
      dirs = this.axes.flatMap(a => [a, a.map(v => -v)]).map(a => this.pose(a, t, true));
    let any = false;
    this.corners.forEach((p, c) => {
      const q = this.pose(p, t, false),
        l = dirs.map(n =>
          this.air.at(
            q.map((v, k) => v + n[k] * 0.1),
            [...n],
            this.skip,
          ),
        ),
        ok = l.filter(Boolean);
      if (!ok.length) return;
      any = true;
      const mean = [0, 1, 2].map(k => ok.reduce((s, v) => s + v[k], 0) / ok.length);
      l.forEach((v, s) => out.set(v || mean, (c * 6 + s) * 3));
    });
    if (!any) return null;
    for (let c = 0; c < 4; c++)
      if (!(out[c * 18 + 1] > 0)) {
        const o = [0, 1, 2, 3].find(o => out[o * 18 + 1] > 0);
        if (o !== undefined) out.copyWithin(c * 18, o * 18, o * 18 + 18);
      }
    return out;
  }
  blend({ side, part, where }, i, L, out) {
    const u = where[i * 2],
      w = where[i * 2 + 1];
    for (let c = 0; c < 3; c++) {
      let v = 0;
      for (let s = 0; s < 3; s++) {
        const a = side[i * 3 + s] * 3 + c;
        v +=
          part[i * 3 + s] *
          ((L[a] * (1 - u) + L[18 + a] * u) * (1 - w) + (L[36 + a] * (1 - u) + L[54 + a] * u) * w);
      }
      out[c] = v;
    }
  }
  // how much brighter each corner is now than it was, in `gain`. left: 1 = all of it, toward 0 while the door's new light fades in
  to(t, left = 1) {
    if (this.dead) return;
    this.left = left;
    const at = Math.min(1, Math.max(0, t)) * STOPS,
      j = Math.min(STOPS - 1, at | 0),
      A = (this.stops[j] ||= this.cube(j / STOPS) || this.stops[j + 1]),
      B = (this.stops[j + 1] ||= this.cube((j + 1) / STOPS) || A);
    if (!A || !B) return;
    const L = A.map((v, i) => Math.max(1e-4, v) ** (1 - at + j) * Math.max(1e-4, B[i]) ** (at - j)), // evenly for the eye
      v = [0, 0, 0],
      { then, most } = this,
      w = then ? Math.min(1, Math.max(0, (t - then.from) / (then.to - then.from))) : 0,
      within = x => Math.min(most, Math.max(-most, x));
    for (const P of this.pieces)
      for (let i = 0; i < P.side.length / 3; i++) {
        this.blend(P, i, L, v);
        const on = this.own && P.borrows[i] ? 0 : left;
        for (let c = 0; c < 3; c++) {
          const q = i * 3 + c,
            l = Math.log(Math.max(1e-4, v[c])),
            g = !w
              ? within(l - P.base[q])
              : P.borrows[i]
                ? (1 - w) * within(l - P.base[q]) + w * P.goal[q]
                : within(l - (1 - w) * P.base[q] - w * P.goal[q]);
          P.gain[q] = Math.exp(on * g);
        }
      }
  }
}
// Faces that borrow another place in the picture go back to their own: there, in `data`, they get what they show now, so that the new light can fade in from that. own, uv: their own places and those they have now; gain: see above, or none
export function keepShown(data, { width, height }, own, uv, gain) {
  const H = halves(),
    spot = (a, i) => [
      Math.min(width - 1, (a[i * 2] * width) | 0),
      Math.min(height - 1, (a[i * 2 + 1] * height) | 0),
    ],
    shown = data.slice();
  for (let t = 0; t < own.length / 2; t += 3) {
    if (
      [0, 1, 2].every(
        k => own[(t + k) * 2] === uv[(t + k) * 2] && own[(t + k) * 2 + 1] === uv[(t + k) * 2 + 1],
      )
    )
      continue;
    const [x, y] = spot(uv, t),
      o = (y * width + x) * 4,
      c = [0, 1, 2].map(k =>
        toHalf(
          H[shown[o + k]] *
            (gain ? (gain[t * 3 + k] + gain[t * 3 + 3 + k] + gain[t * 3 + 6 + k]) / 3 : 1),
        ),
      ),
      q = [0, 1, 2].map(k => spot(own, t + k));
    for (let Y = Math.min(...q.map(p => p[1])); Y <= Math.max(...q.map(p => p[1])); Y++)
      for (let X = Math.min(...q.map(p => p[0])); X <= Math.max(...q.map(p => p[0])); X++)
        for (let k = 0; k < 3; k++) data[(Y * width + X) * 4 + k] = c[k];
  }
}
