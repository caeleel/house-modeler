// npm run assets:cloth: stuffs the library bed's duvet, throws it back and puts the pillows down, once, and saves their shapes in cloth.js. Always gives the same result.
// Position based dynamics: points held together by links, moved by gravity, stuffing, hands and the things they lie on. Feet; bed centered on x, head toward +y, floor at z 0.
import fs from 'fs';
import { fileURLToPath } from 'url';
const BED = {
  x: [-2.265, 2.235],
  y: [-2.795, 3.455],
  z: [0.95, 1.75],
  round: 0.16,
  corner: 0.32,
  wall: 2.3,
  head: 3.49,
  base: [2.305, 3.495],
}; // a full mattress, 54" x 75"; wall = a wall may stand on this side
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  mix = (a, b, t) => a + (b - a) * t,
  ease = t => {
    t = clamp(t, 0, 1);
    return t * t * (3 - 2 * t);
  };
const hash = (x, y, s) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const noise = (x, y, s) => {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = ease(x - i),
    v = ease(y - j);
  return (
    mix(
      mix(hash(i, j, s), hash(i + 1, j, s), u),
      mix(hash(i, j + 1, s), hash(i + 1, j + 1, s), u),
      v,
    ) *
      2 -
    1
  );
};

// points by place, to find what is near
class Near {
  constructor(r, n) {
    this.r = r;
    this.head = new Int32Array(65536);
    this.next = new Int32Array(n);
  }
  key(a, b, c) {
    return (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) & 65535;
  }
  fill(p, n) {
    const { r } = this;
    this.head.fill(-1);
    for (let i = 0; i < n; i++) {
      const k = this.key(
        Math.floor(p[i * 3] / r),
        Math.floor(p[i * 3 + 1] / r),
        Math.floor(p[i * 3 + 2] / r),
      );
      this.next[i] = this.head[k];
      this.head[k] = i;
    }
  }
  each(x, y, z, f) {
    const { r } = this,
      a = Math.floor(x / r),
      b = Math.floor(y / r),
      c = Math.floor(z / r);
    for (let i = a - 1; i <= a + 1; i++)
      for (let j = b - 1; j <= b + 1; j++)
        for (let k = c - 1; k <= c + 1; k++)
          for (let q = this.head[this.key(i, j, k)]; q >= 0; q = this.next[q]) f(q);
  }
}

// push a point out along N by d, and hold back its sliding there (grip 0 to 1)
const out = (p, q, k, nx, ny, nz, d, grip) => {
  p[k] += nx * d;
  p[k + 1] += ny * d;
  p[k + 2] += nz * d;
  const x = p[k] - q[k],
    y = p[k + 1] - q[k + 1],
    z = p[k + 2] - q[k + 2],
    a = x * nx + y * ny + z * nz;
  p[k] -= (x - a * nx) * grip;
  p[k + 1] -= (y - a * ny) * grip;
  p[k + 2] -= (z - a * nz) * grip;
};
// distance and direction from the mattress, a box with round edges and rounder corners
const mattress = (x, y, z) => {
  const { corner: c, round: r } = BED,
    X = clamp(x, BED.x[0] + c, BED.x[1] - c),
    Y = clamp(y, BED.y[0] + c, BED.y[1] - c),
    dx = x - X,
    dy = y - Y,
    h = Math.hypot(dx, dy),
    e = Math.max(0, h - c + r),
    Z = Math.min(z, BED.z[1] - r),
    dz = z - Z,
    d = Math.hypot(e, dz);
  if (d < 1e-6) {
    const t = BED.z[1] - z,
      s = c - h;
    return t < s || !h ? [-t, 0, 0, 1] : [-s, dx / h, dy / h, 0];
  }
  return [d - r, h ? ((dx / h) * e) / d : 0, h ? ((dy / h) * e) / d : 0, dz / d];
};
const still = []; // what lies there already: { p, N, near }
const touch = (p, q, k, grip) => {
  const m = mattress(p[k], p[k + 1], p[k + 2]);
  if (m[0] < 0.012) out(p, q, k, m[1], m[2], m[3], 0.012 - m[0], grip);
  if (p[k] > BED.wall - 0.01) p[k] = BED.wall - 0.01;
  if (p[k + 1] > BED.head - 0.01) p[k + 1] = BED.head - 0.01;
  if (p[k + 1] < 0.01 - BED.base[1]) p[k + 1] = 0.01 - BED.base[1];
  if (
    Math.abs(p[k]) < BED.base[0] &&
    Math.abs(p[k + 1]) < BED.base[1] &&
    p[k + 2] < BED.z[0] + 0.012
  )
    out(p, q, k, 0, 0, 1, BED.z[0] + 0.012 - p[k + 2], grip);
  if (p[k + 2] < 0.02) p[k + 2] = 0.02;
  for (const s of still) {
    let b = -1,
      bd = 0.16 ** 2;
    s.near.each(p[k], p[k + 1], p[k + 2], j => {
      const d =
        (p[k] - s.p[j * 3]) ** 2 +
        (p[k + 1] - s.p[j * 3 + 1]) ** 2 +
        (p[k + 2] - s.p[j * 3 + 2]) ** 2;
      if (d < bd) {
        bd = d;
        b = j * 3;
      }
    });
    if (b < 0) continue;
    const d =
      (p[k] - s.p[b]) * s.N[b] +
      (p[k + 1] - s.p[b + 1]) * s.N[b + 1] +
      (p[k + 2] - s.p[b + 2]) * s.N[b + 2];
    if (d < 0.015) out(p, q, k, s.N[b], s.N[b + 1], s.N[b + 2], 0.015 - d, grip);
  }
};

// two layers of cloth sewn together at `seam` rows from the edge, with stuffing in between: loft(u, v) = how thick it wants to be, in feet
class Stuffed {
  constructor({ w, h, H, seam = 0, loft, put, bend = 0.08 }) {
    const nx = (this.nx = Math.round(w / H) + 1),
      ny = (this.ny = Math.round(h / H) + 1),
      n0 = nx * ny,
      hx = w / (nx - 1),
      hy = h / (ny - 1);
    let n = n0;
    this.F = Int32Array.from({ length: n0 }, (_, k) => k);
    this.B = Int32Array.from({ length: n0 }, (_, k) => {
      const i = k % nx,
        j = (k / nx) | 0;
      return Math.min(i, j, nx - 1 - i, ny - 1 - j) <= seam ? k : n++;
    });
    this.n = n;
    this.p = new Float64Array(n * 3);
    this.q = new Float64Array(n * 3);
    this.i = new Int16Array(n);
    this.j = new Int16Array(n);
    const a = [],
      b = [],
      k = [],
      len = [],
      L = (x, y, f, l) => {
        a.push(x * 3);
        b.push(y * 3);
        k.push(f);
        len.push(l);
      };
    this.pairs = [];
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const c = j * nx + i,
          u = i * hx,
          v = j * hy,
          e = Math.min(u, v, w - u, h - v) - seam * H,
          t = loft(u, v, Math.max(0, e));
        for (const [S, side] of [
          [this.F, 1],
          [this.B, -1],
        ]) {
          const s = S[c];
          this.p.set(put(u, v, side * Math.min(t, 0.12) * 0.5), s * 3);
          this.i[s] = i;
          this.j[s] = j;
          if (side < 0 && s < n0) continue;
        }
        if (this.B[c] >= n0) this.pairs.push([c * 3, this.B[c] * 3, t, c * 3]);
      }
    for (const S of [this.F, this.B])
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++)
          for (const [di, dj, f] of [
            [1, 0, 1],
            [0, 1, 1],
            [1, 1, 0.35],
            [-1, 1, 0.35],
            [2, 0, bend],
            [0, 2, bend],
            [4, 0, bend * 0.5],
            [0, 4, bend * 0.5],
          ]) {
            const I = i + di,
              J = j + dj;
            if (I >= 0 && I < nx && J < ny)
              L(S[j * nx + i], S[J * nx + I], f, Math.hypot(di * hx, dj * hy));
          }
    this.a = Int32Array.from(a);
    this.b = Int32Array.from(b);
    this.k = Float64Array.from(k);
    this.len = Float64Array.from(len);
    this.q.set(this.p);
    this.near = new Near(0.066, n);
  }
  run(
    steps,
    { gravity = 0.0009, damp = 0.97, turns = 7, grip = 0.5, self = false, hands, air = 0 },
  ) {
    const { p, q, n, a, b, k, len } = this,
      r = 0.066;
    for (let s = 0; s < steps; s++) {
      for (let i = 0; i < n * 3; i++) {
        const v = clamp((p[i] - q[i]) * damp, -0.045, 0.045);
        q[i] = p[i];
        p[i] += v - (i % 3 === 2 ? gravity : 0);
      }
      if (air) this.blow(air);
      const M = this.middle();
      for (let t = 0; t < turns; t++) {
        const m = a.length;
        for (let e = 0; e < m; e++) {
          const l = t % 2 ? m - 1 - e : e,
            A = a[l],
            B = b[l],
            x = p[B] - p[A],
            y = p[B + 1] - p[A + 1],
            z = p[B + 2] - p[A + 2],
            d = Math.sqrt(x * x + y * y + z * z) || 1e-9,
            g = ((d - len[l]) / d) * k[l] * 0.5;
          p[A] += x * g;
          p[A + 1] += y * g;
          p[A + 2] += z * g;
          p[B] -= x * g;
          p[B + 1] -= y * g;
          p[B + 2] -= z * g;
        }
        if (!air)
          for (const [A, B, T, c] of this.pairs) {
            const X = M[c],
              Y = M[c + 1],
              Z = M[c + 2],
              x = p[A] - p[B],
              y = p[A + 1] - p[B + 1],
              z = p[A + 2] - p[B + 2],
              d = x * X + y * Y + z * Z,
              g = (d < T ? T - d : d > T * 1.3 ? T * 1.3 - d : 0) * 0.05 + d * 0.02,
              a = X * g - x * 0.02,
              b = Y * g - y * 0.02,
              e = Z * g - z * 0.02;
            p[A] += a;
            p[A + 1] += b;
            p[A + 2] += e;
            p[B] -= a;
            p[B + 1] -= b;
            p[B + 2] -= e;
          } // straight out from the cloth, and the two layers held loosely over each other
        if (self && t % 3 === 1) {
          this.near.fill(p, n);
          for (let i = 0; i < n; i++) {
            const A = i * 3,
              I = this.i[i],
              J = this.j[i];
            this.near.each(p[A], p[A + 1], p[A + 2], o => {
              if (o <= i || (Math.abs(this.i[o] - I) < 3 && Math.abs(this.j[o] - J) < 3)) return;
              const B = o * 3,
                x = p[B] - p[A],
                y = p[B + 1] - p[A + 1],
                z = p[B + 2] - p[A + 2],
                d2 = x * x + y * y + z * z;
              if (d2 >= r * r) return;
              const d = Math.sqrt(d2) || 1e-9,
                g = ((d - r) / d) * 0.5;
              p[A] += x * g;
              p[A + 1] += y * g;
              p[A + 2] += z * g;
              p[B] -= x * g;
              p[B + 1] -= y * g;
              p[B + 2] -= z * g;
              for (let c = 0; c < 3; c++) {
                const v = (p[A + c] - q[A + c] - (p[B + c] - q[B + c])) * 0.12;
                p[A + c] -= v;
                p[B + c] += v;
              }
            });
          }
        }
        hands?.(s, p, q);
        for (let i = 0; i < n; i++) touch(p, q, i * 3, grip);
      }
    }
    return this;
  }
  middle() {
    const { nx, ny, F, B, p } = this,
      N = (this.M ||= new Float64Array(nx * ny * 3)),
      g = (i, j, e) => {
        const c = (j < 0 ? 0 : j >= ny ? ny - 1 : j) * nx + (i < 0 ? 0 : i >= nx ? nx - 1 : i);
        return p[F[c] * 3 + e] + p[B[c] * 3 + e];
      };
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const ux = g(i + 2, j, 0) - g(i - 2, j, 0),
          uy = g(i + 2, j, 1) - g(i - 2, j, 1),
          uz = g(i + 2, j, 2) - g(i - 2, j, 2),
          vx = g(i, j + 2, 0) - g(i, j - 2, 0),
          vy = g(i, j + 2, 1) - g(i, j - 2, 1),
          vz = g(i, j + 2, 2) - g(i, j - 2, 2),
          x = uy * vz - uz * vy,
          y = uz * vx - ux * vz,
          z = ux * vy - uy * vx,
          l = Math.sqrt(x * x + y * y + z * z) || 1,
          k = (j * nx + i) * 3;
        N[k] = x / l;
        N[k + 1] = y / l;
        N[k + 2] = z / l;
      }
    return N;
  } // which way is out, on the whole
  blow(full) {
    // air pressure, less as it fills up; full in cubic feet
    const { p, nx, ny } = this;
    if (!this.tris) {
      const T = (this.tris = []);
      for (const [S, s] of [
        [this.F, 1],
        [this.B, 0],
      ])
        for (let j = 0; j < ny - 1; j++)
          for (let i = 0; i < nx - 1; i++) {
            const [a, b, c, d] = [
              S[j * nx + i],
              S[j * nx + i + 1],
              S[(j + 1) * nx + i + 1],
              S[(j + 1) * nx + i],
            ].map(v => v * 3);
            if (s) T.push([a, b, c], [a, c, d]);
            else T.push([a, c, b], [a, d, c]);
          }
    }
    let V = 0;
    const f = new Float64Array(p.length);
    for (const [a, b, c] of this.tris) {
      const ux = p[b] - p[a],
        uy = p[b + 1] - p[a + 1],
        uz = p[b + 2] - p[a + 2],
        vx = p[c] - p[a],
        vy = p[c + 1] - p[a + 1],
        vz = p[c + 2] - p[a + 2],
        x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      V += (p[a] * x + p[a + 1] * y + p[a + 2] * z) / 6;
      for (const k of [a, b, c]) {
        f[k] += x;
        f[k + 1] += y;
        f[k + 2] += z;
      }
    }
    const P = clamp((full - V) * 1.4, -0.2, 1.3);
    for (let i = 0; i < f.length; i++) p[i] += f[i] * P;
    this.volume = V;
  }
  iron(times) {
    const { p, nx, ny, F, B } = this;
    for (let t = 0; t < times; t++) {
      const o = p.slice(),
        sum = new Float64Array(p.length),
        n = new Float64Array(this.n),
        L = (a, b) => {
          for (let c = 0; c < 3; c++) {
            sum[a * 3 + c] += o[b * 3 + c];
            sum[b * 3 + c] += o[a * 3 + c];
          }
          n[a]++;
          n[b]++;
        };
      for (const S of [F, B])
        for (let j = 0; j < ny; j++)
          for (let i = 0; i < nx; i++) {
            const e = S === B && (j === 0 || j === ny - 1),
              f = S === B && (i === 0 || i === nx - 1),
              k = j * nx + i,
              edge = i === 0 || i === nx - 1 || j === 0 || j === ny - 1;
            if (i + 1 < nx && !e && (j === 0 || j === ny - 1 || (!edge && i + 1 < nx - 1)))
              L(S[k], S[k + 1]);
            if (j + 1 < ny && !f && (i === 0 || i === nx - 1 || (!edge && j + 1 < ny - 1)))
              L(S[k], S[k + nx]);
          }
      for (let k = 0; k < this.n; k++)
        if (n[k])
          for (let c = 0; c < 3; c++) p[k * 3 + c] = mix(o[k * 3 + c], sum[k * 3 + c] / n[k], 0.6);
    }
  } // the seam is smoothed along itself, so the edge does not shrink
  grid(S) {
    const o = new Float64Array(S.length * 3);
    S.forEach((s, i) => o.set(this.p.subarray(s * 3, s * 3 + 3), i * 3));
    return o;
  }
  rest() {
    const { nx, ny, p, n } = this,
      N = new Float64Array(n * 3);
    for (const [S, s] of [
      [this.F, 1],
      [this.B, -1],
    ])
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const g = (i, j) => S[clamp(j, 0, ny - 1) * nx + clamp(i, 0, nx - 1)] * 3,
            [a, b, c, d] = [g(i - 1, j), g(i + 1, j), g(i, j - 1), g(i, j + 1)],
            u = [0, 1, 2].map(e => p[b + e] - p[a + e]),
            v = [0, 1, 2].map(e => p[d + e] - p[c + e]),
            m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
            l = Math.hypot(...m) * s || 1;
          N.set(
            m.map(x => x / l),
            g(i, j),
          );
        }
    const near = new Near(0.16, n);
    near.fill(p, n);
    still.push({ p, N, near });
    return this;
  }
}
const t0 = Date.now(),
  say = (n, s) => {
    const b = [0, 1, 2].map(c => {
      let l = 1e9,
        h = -1e9;
      for (let i = c; i < s.p.length; i += 3) {
        l = Math.min(l, s.p[i]);
        h = Math.max(h, s.p[i]);
      }
      return `${l.toFixed(2)}..${h.toFixed(2)}`;
    });
    console.log(n, s.nx, s.ny, b.join('  '), `${((Date.now() - t0) / 1000).toFixed(0)} s`);
    return s;
  };

// ---- the duvet: laid out from the foot up, wider than its place so that it ruffles; then taken by its head end, thrown back at a slant and let go
const W = 5.9,
  L = 7.4,
  X = [-2.8, 2.15],
  Y = [-3.18, 3.3],
  duvet = new Stuffed({
    w: W,
    h: L,
    H: 0.07,
    bend: 0.015,
    loft: (u, v, e) =>
      0.4 *
      Math.sqrt(Math.min(1, e / 0.55)) *
      (1 + 0.3 * noise(u * 1.1, v * 1.1, 11) + 0.15 * noise(u * 2.7, v * 2.7, 12)),
    put: (u, v, d) => {
      const x = mix(X[0], X[1], u / W),
        y = mix(Y[0], Y[1], v / L);
      return [
        x + 0.02 * noise(u * 3, v * 3, 14),
        y + 0.02 * noise(u * 3, v * 3, 15),
        2.08 + d + 0.09 * noise(u * 2.2, v * 1.5, 13) + (y > 1 ? (y - 1) * 0.75 : 0),
      ];
    },
  });
duvet.run(90, { self: true, damp: 0.94, grip: 0.25, gravity: 0.0011 });
say('laid out', duvet);
const held = [];
for (let i = 0; i < duvet.n; i++)
  if (duvet.j[i] >= duvet.ny - 5 && duvet.i[i] > 3 && duvet.i[i] < duvet.nx - 4)
    held.push([i * 3, duvet.i[i] / (duvet.nx - 1), ...duvet.p.slice(i * 3, i * 3 + 3)]);
const LIFT = 260;
duvet.run(LIFT, {
  self: true,
  damp: 0.95,
  grip: 0.3,
  hands: (s, p, q) => {
    const t = ease(s / LIFT),
      a = t * Math.PI;
    for (const [k, u, x, y, z] of held) {
      const X1 = mix(-2.1, 1.45, u) + 0.12 * noise(u * 5, 0, 21),
        Y1 = mix(-1.55, -0.35, u) + 0.5 * noise(u * 3.2, 1, 22),
        r = (y - Y1) / 2;
      p[k] = mix(x, X1, t);
      p[k + 1] = Y1 + r + r * Math.cos(a) + (y - Y1 - 2 * r) * (1 - t);
      p[k + 2] = mix(z, 2.55, t) + Math.sin(a) * 1.35;
    }
  },
});
say('thrown', duvet);
for (let k = 0; k < duvet.len.length; k++) duvet.len[k] *= 1.05; // a cover is roomier than the down in it, which is what rumples it
duvet.run(260, { self: true, damp: 0.96, grip: 0.4, gravity: 0.0012 });
duvet.run(60, { self: true, damp: 0.8, grip: 0.6, gravity: 0.0012 });
say('duvet', duvet);
duvet.iron(2);
for (let k = 0; k < duvet.p.length; k += 3) {
  const p = duvet.p,
    low = 1.55 - p[k + 2];
  if (low > 0) p[k + 2] += (low - low / (1 + low)) * ease((-2.2 - p[k]) / 0.15);
}
duvet.rest(); // its hem on the open side is taken up to the top of the platform, clear of the drawers
// iron: how many of the small creases go, 0 = as it fell

// ---- pillows: tilt = from lying flat to upright, turn = seen from above, roll = in its own plane (degrees)
const pillow = ({
  w,
  h,
  at,
  tilt,
  turn = 0,
  roll = 0,
  seam = 0,
  full = 0.62,
  bend = 0.05,
  seed,
}) => {
  const [T, U, R] = [tilt, turn, roll].map(a => (a * Math.PI) / 180);
  return new Stuffed({
    w,
    h,
    H: 0.06,
    seam,
    bend,
    loft: (u, v, e) =>
      full *
      Math.sqrt(1 - (1 - Math.min(1, e / 0.8)) ** 2) *
      (1 + 0.12 * noise(u * 1.6, v * 1.6, seed)),
    put: (u, v, d) => {
      const a = u - w / 2,
        b = v - h / 2,
        x = a * Math.cos(R) - b * Math.sin(R),
        y = a * Math.sin(R) + b * Math.cos(R) + 0.012 * noise(u * 3, v * 3, seed + 9),
        Y = y * Math.cos(T) - d * Math.sin(T),
        Z = y * Math.sin(T) + d * Math.cos(T);
      return [
        at[0] + x * Math.cos(U) - Y * Math.sin(U),
        at[1] + x * Math.sin(U) + Y * Math.cos(U),
        at[2] + Z,
      ];
    },
  });
};
const shams = [
  { w: 2.24, h: 2, at: [-1.14, 2.98, 2.86], tilt: 72, turn: 2, seed: 1 },
  { w: 2.24, h: 2, at: [1.13, 2.98, 2.86], tilt: 70, turn: -2, seed: 2 },
].map(o =>
  say(
    'green pillow',
    pillow({ ...o, seam: 3 }).run(300, {
      gravity: 0.0005,
      damp: 0.92,
      grip: 0.8,
      turns: 10,
      air: 0.8,
    }),
  ),
);
shams.forEach(s => s.rest());
const whites = [
  { w: 2.15, h: 1.55, at: [-1.02, 1.95, 2.55], tilt: 54, turn: 9, roll: 7, seed: 3 },
  { w: 2.15, h: 1.55, at: [1.12, 1.93, 2.55], tilt: 52, turn: -8, roll: -8, seed: 4 },
].map(o => {
  const s = say(
    'white pillow',
    pillow({ ...o, bend: 0.2 }).run(170, {
      gravity: 0.0003,
      damp: 0.85,
      grip: 0.97,
      turns: 12,
      air: 0.95,
    }),
  );
  s.rest();
  return s;
});

const pack = a =>
    Buffer.from(Int16Array.from(a, v => Math.round(clamp(v, -7.9, 7.9) * 4096)).buffer).toString(
      'base64',
    ),
  both = s => [s.F, s.B].map(S => [s.nx, s.ny, pack(s.grid(S))]);
fs.writeFileSync(
  fileURLToPath(new URL('./cloth.js', import.meta.url)),
  `// Made by cloth.mjs (npm run assets:cloth): do not edit. Grids of points [across, along, base64 of x, y, z as 16 bit numbers, 4096 to the foot], upper and under side of each
export const CLOTH = ${JSON.stringify({ duvet: both(duvet), shams: shams.map(both), whites: whites.map(both) }).replace(/"(\w+)":/g, '$1: ')};\n`,
);
