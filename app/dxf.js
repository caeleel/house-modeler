// Reads DXF drawings (text, AutoCAD R12 and newer) for Plans and for sheet_geometry on the server. Page 1 is model space, the others are the layouts, seen through their viewports.
// Sheet units: on a layout, points (72 to an inch of paper); in model space, 18 to a foot, which is what 1/4" = 1'-0" gives on paper. y down from the top left, as on a PDF page.
// An external reference (xref) is drawn when the file it names is there too, as DXF under the same name; what is missing stands in `missing`.
const PER_FT = { 1: 12, 2: 1, 4: 304.8, 5: 30.48, 6: 0.3048, 10: 1 / 3 },
  FT = 18,
  PT = 72,
  SKIP = new Set(['ATTDEF', 'SEQEND', 'VERTEX', 'POINT', 'VIEWPORT', 'ACDBPLACEHOLDER']);
const mul = (a, b) => [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ],
  ONE = [1, 0, 0, 1, 0, 0]; // [a, b, c, d, e, f]: x' = ax + cy + e; mul(a, b) = first b, then a
export const at = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const inv = m => {
    const d = m[0] * m[3] - m[1] * m[2] || 1e-12;
    return [
      m[3] / d,
      -m[1] / d,
      -m[2] / d,
      m[0] / d,
      (m[2] * m[5] - m[3] * m[4]) / d,
      (m[1] * m[4] - m[0] * m[5]) / d,
    ];
  },
  spin = (deg, x = 0, y = 0) => {
    const a = (deg * Math.PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a);
    return [c, s, -s, c, x, y];
  },
  size = m => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
export const stem = f =>
  f
    .split(/[\\/]/)
    .pop()
    .replace(/\.(dwg|dxf)$/i, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
const fail = m => {
  throw Object.assign(new Error(m), { code: 422 });
};

// ---------- the file: pairs of a code and a value; a record runs from one code 0 to the next
export function decode(buf) {
  const b = new Uint8Array(buf),
    head = new TextDecoder('latin1').decode(b.subarray(0, 20000));
  if (head.startsWith('AutoCAD Binary DXF'))
    fail('This is a binary DXF. Save it again as a text (ASCII) DXF.');
  if (/^AC10\d\d/.test(head)) fail('This is a DWG with a DXF name. Save it as DXF from AutoCAD.');
  const v = head.match(/\$ACADVER\s+1\s+AC(\d+)/)?.[1],
    page = head.match(/\$DWGCODEPAGE\s+3\s+ansi_(\d+)/i)?.[1],
    old = v && +v < 1021;
  let d;
  try {
    d = new TextDecoder(
      old
        ? { 932: 'shift_jis', 936: 'gbk', 949: 'euc-kr', 950: 'big5' }[page] ||
            `windows-${page || 1252}`
        : 'utf-8',
    );
  } catch {
    d = new TextDecoder('windows-1252');
  }
  return d.decode(b);
}
class File {
  constructor(text) {
    const L = text.split(/\r\n|\r|\n/),
      n = L.length >> 1;
    this.c = new Int16Array(n);
    this.v = new Array(n);
    for (let i = 0; i < n; i++) {
      this.c[i] = parseInt(L[i * 2], 10);
      this.v[i] = L[i * 2 + 1];
    }
    this.header = {};
    this.layers = new Map();
    this.types = new Map();
    this.styles = new Map();
    this.dimstyles = new Map();
    this.records = new Map();
    this.blocks = new Map();
    this.ents = [];
    this.layouts = [];
    this.byHandle = new Map();
    this.sections = 0;
    let i = 0;
    if (this.c[0] === 999) while (this.c[i] === 999) i++;
    let sec = null,
      block = null,
      last = null;
    const next = i => {
      let j = i + 1;
      while (j < n && this.c[j] !== 0) j++;
      return j;
    };
    for (let j; i < n; i = j) {
      if (this.c[i] !== 0) {
        j = i + 1;
        continue;
      }
      j = next(i);
      const t = this.v[i].trim(),
        r = { t, a: i + 1, b: j };
      if (t === 'SECTION') {
        sec = this.s(r, 2);
        this.sections++;
        if (sec === 'HEADER') this.head(r);
      } else if (t === 'ENDSEC') sec = null;
      else if (t === 'EOF') break;
      else if (sec === 'TABLES') {
        const name = this.s(r, 2);
        if (t === 'LAYER') {
          const col = this.f(r, 62, 7),
            flag = this.f(r, 70, 0);
          this.layers.set(name.toLowerCase(), {
            name,
            color: Math.abs(col),
            rgb: this.f(r, 420, null),
            frozen: !!(flag & 1),
            off: col < 0,
            type: this.s(r, 6),
            lw: this.f(r, 370, -3),
            handle: this.s(r, 5),
          });
        } else if (t === 'LTYPE') this.types.set(name.toLowerCase(), this.all(r, 49).map(Number));
        else if (t === 'STYLE')
          this.styles.set(name.toLowerCase(), { font: this.s(r, 3), wide: this.f(r, 41, 1) || 1 });
        else if (t === 'DIMSTYLE')
          this.dimstyles.set(name.toLowerCase(), { tip: this.f(r, 41, 0.18), k: this.f(r, 40, 1) });
        else if (t === 'BLOCK_RECORD')
          this.records.set(this.s(r, 5), { name, layout: this.s(r, 340) });
      } else if (sec === 'BLOCKS') {
        if (t === 'BLOCK') {
          block = {
            name: this.s(r, 2),
            base: [this.f(r, 10), this.f(r, 20)],
            xref: this.f(r, 70) & 4 ? this.s(r, 1) || this.s(r, 2) : null,
            ents: [],
          };
          this.blocks.set(block.name.toLowerCase(), block);
          last = null;
        } else if (t === 'ENDBLK') block = null;
        else if (block) last = this.entity(r, block.ents, last);
      } else if (sec === 'ENTITIES') last = this.entity(r, this.ents, last);
      else if (sec === 'OBJECTS' && (t === 'DICTIONARY' || t === 'SPATIAL_FILTER'))
        this.byHandle.set(this.s(r, 5), r);
      else if (sec === 'OBJECTS' && t === 'LAYOUT') {
        const k = this.where(r, 100, 'AcDbLayout'),
          q = { t, a: k, b: r.b };
        this.layouts.push({
          name: this.s(q, 1),
          order: this.f(q, 71),
          handle: this.s(r, 5),
          wide: this.f(r, 44),
          high: this.f(r, 45),
          left: this.f(r, 40),
          low: this.f(r, 41),
          turn: this.f(r, 73),
          metric: this.f(r, 72) === 1,
        });
      }
    }
    if (!this.sections) fail('This does not look like a DXF file.');
    const u = this.header.$INSUNITS;
    this.known = !!PER_FT[u];
    this.perFt =
      PER_FT[u] ||
      ([3, 4].includes(+this.header.$LUNITS) || +this.header.$MEASUREMENT !== 1 ? 12 : 304.8);
    this.lt = +this.header.$LTSCALE || 1;
  }
  // parts that belong to the one before: the points of an old polyline, the texts of a block with attributes
  entity(r, to, last) {
    const h = this.s(r, 5);
    if (h) this.byHandle.set(h, r);
    if (last && (r.t === 'VERTEX' || r.t === 'ATTRIB')) {
      (last.parts ||= []).push(r);
      return last;
    }
    if (r.t === 'SEQEND') return null;
    to.push(r);
    return r.t === 'POLYLINE' || r.t === 'INSERT' ? r : null;
  }
  head(r) {
    for (let i = r.a; i < r.b; i++)
      if (this.c[i] === 9) this.header[this.v[i].trim()] = this.v[i + 1].trim();
  }
  where(r, code, val) {
    for (let i = r.a; i < r.b; i++) if (this.c[i] === code && this.v[i].trim() === val) return i;
    return r.a;
  }
  raw(r, code) {
    for (let i = r.a; i < r.b; i++) {
      if (this.c[i] === code) return this.v[i];
      if (this.c[i] === 101) break;
      /* what follows is a second description of the same thing */ if (
        this.c[i] === 102 &&
        this.v[i][0] === '{'
      )
        while (i < r.b && this.v[i].trim() !== '}') i++;
    }
  }
  s(r, code) {
    return this.raw(r, code)?.trim() ?? '';
  }
  f(r, code, d = 0) {
    const v = parseFloat(this.raw(r, code));
    return Number.isFinite(v) ? v : d;
  }
  all(r, code) {
    const o = [];
    for (let i = r.a; i < r.b; i++) {
      if (this.c[i] === 101) break;
      if (this.c[i] === code) o.push(this.v[i]);
    }
    return o;
  }
  // the outline an inserted block is cut to (XCLIP), in the block's own coordinates, or null. Insert > its dictionary > ACAD_FILTER > SPATIAL
  clip(r) {
    let h = null;
    for (let i = r.a; i < r.b - 1; i++)
      if (this.c[i] === 102 && this.v[i].trim() === '{ACAD_XDICTIONARY') {
        h = this.v[i + 1].trim();
        break;
      }
    if (!h) return null;
    const into = (h, name) => {
      const d = this.byHandle.get(h);
      if (d?.t !== 'DICTIONARY') return null;
      for (let i = d.a; i < d.b - 1; i++)
        if (this.c[i] === 3 && this.v[i].trim() === name) return this.v[i + 1].trim();
      return null;
    };
    const q = this.byHandle.get(into(into(h, 'ACAD_FILTER'), 'SPATIAL'));
    if (q?.t !== 'SPATIAL_FILTER' || !this.f(q, 71, 1)) return null;
    let P = this.pts(q);
    if (P.length < 2) return null;
    if (P.length === 2) {
      const [[a, b], [c, d]] = P;
      P = [
        [a, b],
        [c, b],
        [c, d],
        [a, d],
      ];
    }
    let i = this.where(q, 100, 'AcDbSpatialFilter');
    while (i < q.b && this.c[i] !== 73) i++;
    const N = [];
    for (; i < q.b; i++) if (this.c[i] === 40) N.push(+this.v[i]);
    const k = N.length - 24;
    if (k < 0) return P;
    const m = o => [N[o], N[o + 4], N[o + 1], N[o + 5], N[o + 3], N[o + 7]],
      M = mul(m(k), inv(m(k + 12)));
    return P.map(p => at(M, ...p)); // two matrices: back out of the insert as it was then, and into the plane of the outline
  }
  pts(r, x = 10) {
    const X = this.all(r, x),
      Y = this.all(r, x + 10);
    return X.map((v, i) => [+v, +Y[i]]);
  }
}

// ---------- shapes as points
const arc = (c, r, a, b, tol) => {
  const n = Math.max(
    2,
    Math.ceil(
      Math.abs(b - a) /
        Math.min(0.26, Math.max(0.0087, 2 * Math.acos(Math.max(0, 1 - tol / Math.max(r, tol))))),
    ),
  );
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = a + ((b - a) * i) / n;
    return [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)];
  });
};
const bulge = (p, q, k, tol) => {
  if (Math.abs(k) < 1e-6) return [q];
  const t = 4 * Math.atan(k),
    d = Math.hypot(q[0] - p[0], q[1] - p[1]);
  if (d < 1e-9) return [q];
  const r = d / 2 / Math.sin(t / 2),
    m = Math.atan2(q[1] - p[1], q[0] - p[0]) + Math.PI / 2 - t / 2,
    c = [p[0] + r * Math.cos(m), p[1] + r * Math.sin(m)],
    a = Math.atan2(p[1] - c[1], p[0] - c[0]);
  return arc(c, Math.abs(r), a, a + t, tol)
    .slice(1, -1)
    .concat([q]);
};
const oval = (c, M, ratio, a, b) => {
  const n = Math.max(8, Math.ceil(Math.abs(b - a) / 0.06));
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = a + ((b - a) * i) / n,
      x = Math.cos(t),
      y = Math.sin(t) * ratio;
    return [c[0] + M[0] * x - M[1] * y, c[1] + M[1] * x + M[0] * y];
  });
};
function spline(deg, K, C, W) {
  // de Boor
  if (C.length <= deg || K.length < C.length + deg + 1) return C;
  const out = [],
    n = C.length;
  for (let i = deg; i < n; i++) {
    if (K[i + 1] - K[i] < 1e-12) continue;
    const N = deg < 2 ? 1 : 10;
    for (let j = out.length ? 1 : 0; j <= N; j++) {
      const u = K[i] + ((K[i + 1] - K[i]) * j) / N,
        d = Array.from({ length: deg + 1 }, (_, k) => {
          const q = i - deg + k,
            w = W[q] || 1;
          return [C[q][0] * w, C[q][1] * w, w];
        });
      for (let r = 1; r <= deg; r++)
        for (let k = deg; k >= r; k--) {
          const q = i - deg + k,
            a = (u - K[q]) / (K[q + deg - r + 1] - K[q] || 1);
          d[k] = d[k].map((v, z) => (1 - a) * d[k - 1][z] + a * v);
        }
      out.push([d[deg][0] / d[deg][2], d[deg][1] / d[deg][2]]);
    }
  }
  return out;
}
// a smooth curve through points, for a spline that only names those (natural cubic, spaced by distance, as AutoCAD's)
function through(P) {
  const n = P.length - 1;
  if (n < 2) return P;
  const h = P.slice(1).map((q, i) => Math.hypot(q[0] - P[i][0], q[1] - P[i][1]) || 1e-9),
    M = [0, 1].map(k => {
      const c = [0],
        d = [0],
        m = Array(n + 1).fill(0);
      for (let i = 1; i < n; i++) {
        const w = 2 * (h[i - 1] + h[i]) - h[i - 1] * c[i - 1];
        c[i] = h[i] / w;
        d[i] =
          (6 * ((P[i + 1][k] - P[i][k]) / h[i] - (P[i][k] - P[i - 1][k]) / h[i - 1]) -
            h[i - 1] * d[i - 1]) /
          w;
      }
      for (let i = n - 1; i > 0; i--) m[i] = d[i] - c[i] * m[i + 1];
      return m;
    });
  return [
    P[0],
    ...h.flatMap((w, i) =>
      Array.from({ length: 12 }, (_, j) => {
        const b = (j + 1) / 12,
          a = 1 - b;
        return [0, 1].map(
          k =>
            a * P[i][k] +
            b * P[i + 1][k] +
            (((a ** 3 - a) * M[k][i] + (b ** 3 - b) * M[k][i + 1]) * w * w) / 6,
        );
      }),
    ),
  ];
}
// ---------- cutting to an outline (XCLIP): lines are really cut, so that measuring sees what one sees
const boxOf = L =>
  [0, 1]
    .map(k => L.reduce((a, p) => Math.min(a, p[k]), 1e99))
    .concat([0, 1].map(k => L.reduce((a, p) => Math.max(a, p[k]), -1e99)));
const fence = P => {
  const n = P.length,
    area = P.reduce((s, p, i) => {
      const q = P[(i + 1) % n];
      return s + p[0] * q[1] - q[0] * p[1];
    }, 0);
  if (area < 0) P = [...P].reverse();
  const bb = boxOf(P),
    e = 1e-9 * (bb[2] - bb[0] + bb[3] - bb[1]) ** 2;
  let convex = true,
    square = n === 4;
  P.forEach((p, i) => {
    const q = P[(i + 1) % n],
      r = P[(i + 2) % n];
    if ((q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]) < -e) convex = false;
    if (Math.abs(p[0] - q[0]) > 1e-6 && Math.abs(p[1] - q[1]) > 1e-6) square = false;
  });
  return { P, bb, convex, square };
};
const within = ({ P }, x, y) => {
  let o = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++)
    if (
      P[i][1] > y !== P[j][1] > y &&
      x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]
    )
      o = !o;
  return o;
};
function cutLine(p, C) {
  // a run of points > the runs inside
  const out = [];
  let now = null;
  const n = C.P.length;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i],
      ay = p[i + 1],
      dx = p[i + 2] - ax,
      dy = p[i + 3] - ay,
      T = [0, 1];
    for (let k = 0; k < n; k++) {
      const a = C.P[k],
        b = C.P[(k + 1) % n],
        ex = b[0] - a[0],
        ey = b[1] - a[1],
        d = dx * ey - dy * ex;
      if (Math.abs(d) < 1e-12) continue;
      const t = ((a[0] - ax) * ey - (a[1] - ay) * ex) / d,
        u = ((a[0] - ax) * dy - (a[1] - ay) * dx) / d;
      if (t > 0 && t < 1 && u >= 0 && u <= 1) T.push(t);
    }
    T.sort((a, b) => a - b);
    for (let k = 0; k + 1 < T.length; k++) {
      const t0 = T[k],
        t1 = T[k + 1];
      if (t1 - t0 < 1e-12) continue;
      const m = (t0 + t1) / 2;
      if (!within(C, ax + dx * m, ay + dy * m)) {
        now = null;
        continue;
      }
      if (!now) out.push((now = [ax + dx * t0, ay + dy * t0]));
      now.push(ax + dx * t1, ay + dy * t1);
    }
  }
  return out.map(q => new Float64Array(q));
}
const cutFill = (L, C) => {
  const n = C.P.length;
  for (let k = 0; k < n && L.length; k++) {
    const a = C.P[k],
      b = C.P[(k + 1) % n],
      side = p => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]),
      out = [];
    L.forEach((p, i) => {
      const q = L[(i + 1) % L.length],
        s = side(p),
        t = side(q);
      if (s >= 0) out.push(p);
      if (s >= 0 !== t >= 0) {
        const u = s / (s - t);
        out.push([p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u]);
      }
    });
    L = out;
  }
  return L;
};
function cut(o, C) {
  // one piece > what is left of it
  const b = o.bb,
    c = C.bb;
  if (b[2] < c[0] || b[0] > c[2] || b[3] < c[1] || b[1] > c[3]) return [];
  if (C.square && b[0] >= c[0] && b[1] >= c[1] && b[2] <= c[2] && b[3] <= c[3]) return [o];
  const lim = [
    Math.max(b[0], c[0]),
    Math.max(b[1], c[1]),
    Math.min(b[2], c[2]),
    Math.min(b[3], c[3]),
  ];
  if (o.k === 'line')
    return cutLine(o.P, C).map(P => {
      const Q = [];
      for (let i = 0; i < P.length; i += 2) Q.push([P[i], P[i + 1]]);
      return { ...o, P, bb: boxOf(Q), endless: undefined };
    });
  if (o.k === 'fill' && C.convex) {
    const G = o.G.map(l => cutFill(l, C)).filter(l => l.length > 2);
    return G.length ? [{ ...o, G, bb: boxOf(G.flat()) }] : [];
  }
  return [{ ...o, bb: lim, clips: [...(o.clips || []), C.P] }]; // the rest is cut when drawn
}
// ---------- colors: AutoCAD's 255, on white paper
const hex = v => `#${(v & 0xffffff).toString(16).padStart(6, '0')}`,
  aci = n => {
    if (n < 10)
      return [0, 0xff0000, 0xffff00, 0x00ff00, 0x00ffff, 0x0000ff, 0xff00ff, 0, 0x808080, 0xc0c0c0][
        n
      ];
    if (n > 249) return [0x333333, 0x5b5b5b, 0x848484, 0xadadad, 0xd6d6d6, 0xffffff][n - 250];
    const h = (Math.floor(n / 10) - 1) / 4,
      v = [1, 0.8, 0.6, 0.5, 0.3][(n % 10) >> 1],
      s = n % 2 ? 0.5 : 1,
      f = k => {
        const q = (k + h) % 6;
        return Math.round(255 * (v - v * s * Math.max(0, Math.min(q, 4 - q, 1))));
      };
    return (f(5) << 16) | (f(3) << 8) | f(1);
  };
let night = false; // while drawing on black, as in AutoCAD: its own colors, and black turns white
const inked = (v, fill, dark = night) => {
  let c = [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  const l = (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255;
  if (dark) return l < 0.04 ? '#ffffff' : hex(v);
  if (l > 0.97) return fill ? '#ffffff' : '#1a1a1a';
  if (!fill && l > 0.55) c = c.map(x => (x * 0.55) / l);
  return `rgb(${c.map(Math.round)})`;
}; // light lines are darkened, or yellow and cyan cannot be read on white

// ---------- texts
const chars = s =>
  s
    .replace(/\\U\+([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/%%(\d{3})/g, (_, n) => String.fromCharCode(+n))
    .replace(/%%c/gi, 'Ø')
    .replace(/%%d/gi, '°')
    .replace(/%%p/gi, '±')
    .replace(/%%[uok]/gi, '')
    .replace(/%%%/g, '%');
export function plainM(s) {
  // MTEXT without its formatting; stacked fractions come out as 1/2
  return chars(
    s
      .replace(/\\\\/g, '\u0001')
      .replace(/\\\{/g, '\u0002')
      .replace(/\\\}/g, '\u0003')
      .replace(/\\U\+/gi, '\u0004')
      .replace(/\\P|\\N|\\X/g, '\n')
      .replace(/\\~/g, '\u00a0')
      .replace(
        /(\d?)\\S([^;]*);/g,
        (_, a, t) => `${a}${a ? ' ' : ''}${t.replace(/[#^]\s*/, '/').replace(/^\/|\/$/g, '')}`,
      )
      .replace(/\\[fFHWQTCcpA][^;\\]*(?:\\[^;]*)?;/g, '')
      .replace(/\\[LlOoKk]/g, '')
      .replace(/[{}]/g, '')
      .replace(/\u0004/g, '\\U+')
      .replace(/\u0001/g, '\\')
      .replace(/\u0002/g, '{')
      .replace(/\u0003/g, '}')
      .replace(/\^I/g, '    ')
      .replace(/\^[JM]/g, '\n'),
  );
}

// ---------- the drawing: every block, dimension and xref taken apart into lines, fills and texts, in the coordinates of its space
export class Drawing {
  /** @type {any} */
  odd;
  // others: (stem) => text of that DXF, or null
  constructor(text, others = _name => null, depth = 0) {
    const F = (this.F = new File(text));
    this.missing = [];
    this.skipped = {};
    this.xrefs = new Map();
    this.inserts = [];
    this.dims = [];
    this.tol = F.perFt * 0.0008;
    for (const b of F.blocks.values())
      if (b.xref) {
        const t = depth < 4 ? others(stem(b.xref)) : null;
        if (!t) {
          this.missing.push(b.xref.split(/[\\/]/).pop());
          continue;
        }
        try {
          const d = new Drawing(t, others, depth + 1);
          this.xrefs.set(b.name.toLowerCase(), d);
          this.missing.push(...d.missing);
          if (Math.abs(d.F.perFt / F.perFt - 1) > 0.001) (this.odd ||= []).push(b.name);
        } catch {
          this.missing.push(b.xref.split(/[\\/]/).pop());
        }
      }
    this.missing = [...new Set(this.missing)];
    const model = F.ents.filter(r => F.f(r, 67) !== 1),
      papers = [];
    this.model = this.items(model, 'model');
    const spaces = new Map(
      [...F.records].map(([h, r]) => [r.layout, { h, name: r.name.toLowerCase() }]),
    );
    for (const l of F.layouts.filter(l => l.name !== 'Model').sort((a, b) => a.order - b.order)) {
      const q = spaces.get(l.handle);
      if (!q) continue;
      const own = F.blocks.get(q.name)?.ents || [],
        ents = q.name === '*paper_space' ? [...own, ...F.ents.filter(r => F.f(r, 67) === 1)] : own;
      papers.push({ l, ents });
    }
    if (!F.layouts.length) {
      const ents = F.ents.filter(r => F.f(r, 67) === 1);
      if (ents.length) papers.push({ l: { name: 'Layout' }, ents });
    }
    this.pages = [this.modelPage(), ...papers.map(p => this.paperPage(p)).filter(Boolean)];
    const used = new Set();
    const walk = L => {
      for (const i of L) used.add(i.layer);
    };
    walk(this.model);
    for (const p of this.pages) walk(p.items);
    this.layers = [...used]
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .map(name => ({
        name,
        on: this.shown(name),
        color: inked(this.layer(name).ink, false, false),
        dark: inked(this.layer(name).ink, false, true),
      }));
  }
  layer(name) {
    const l = this.F.layers.get(name.toLowerCase()),
      k = name.indexOf('|');
    if (!l && k > 0) {
      const d = this.xrefs.get(name.slice(0, k).toLowerCase());
      if (d) return d.layer(name.slice(k + 1));
    }
    return l ? { ...l, ink: l.rgb ?? aci(l.color) } : { name, ink: 0, lw: -3, type: '' };
  }
  shown(name) {
    const l = this.layer(name);
    return !l.frozen && !l.off && name.toLowerCase() !== 'defpoints';
  }

  items(ents, space) {
    let clips = [];
    const out = [],
      top = this,
      put = (o, st, layer) => {
        const P = o.P,
          bb = [1e99, 1e99, -1e99, -1e99];
        if (P) {
          for (let i = 0; i < P.length; i += 2) {
            const x = P[i],
              y = P[i + 1];
            if (!(Math.abs(x) < 1e15 && Math.abs(y) < 1e15)) return;
            if (x < bb[0]) bb[0] = x;
            if (y < bb[1]) bb[1] = y;
            if (x > bb[2]) bb[2] = x;
            if (y > bb[3]) bb[3] = y;
          }
          if (P.length < 4) return;
        }
        let L = [Object.assign(o, { bb: o.bb || bb, layer, ...st })];
        for (const c of clips) if (L.length) L = L.flatMap(q => cut(q, c));
        out.push(...L);
      };
    // cx: the drawing the parts come from (an xref has its own tables), what it is placed by, and what "by block" and layer 0 mean
    const run = (list, cx) => {
      const { F, m, pre } = cx,
        mine = cx.clips,
        inside = q => mine.every(c => within(c, ...q));
      clips = mine;
      const tol = this.tol / Math.max(1e-9, size(m));
      for (const r of list) {
        const own = F.s(r, 8) || '0',
          layer = own === '0' && cx.layer ? cx.layer : pre + own;
        if (F.f(r, 60) === 1) continue;
        const lay = top.layer(layer),
          c62 = F.f(r, 62, 256),
          rgb = F.f(r, 420, null),
          ink = rgb ?? (c62 === 256 ? lay.ink : c62 === 0 ? (cx.ink ?? 0) : aci(Math.abs(c62))),
          lt = F.s(r, 6).toLowerCase(),
          type =
            !lt || lt === 'bylayer'
              ? (lay.type || '').toLowerCase()
              : lt === 'byblock'
                ? cx.type
                : lt,
          lw0 = F.f(r, 370, -1),
          lw = lw0 === -1 ? lay.lw : lw0 === -2 ? cx.lw : lw0;
        const pat =
            type && type !== 'continuous'
              ? F.types.get(type) || top.F.types.get(type) || top.F.types.get(pre + type)
              : null,
          st = {
            ink,
            lw: lw >= 0 ? lw : 25,
            dash: pat?.length ? pat.map(v => Math.abs(v) * top.F.lt * F.f(r, 48, 1)) : null,
          };
        const nz = F.f(r, 230, 1),
          n = [F.f(r, 210), F.f(r, 220), nz];
        let O = m;
        if (
          r.t !== 'LINE' &&
          r.t !== 'ELLIPSE' &&
          r.t !== 'SPLINE' &&
          r.t !== 'MTEXT' &&
          r.t !== 'DIMENSION' &&
          (Math.abs(n[0]) > 1e-6 || Math.abs(n[1]) > 1e-6 || nz < 0)
        ) {
          const ax =
              Math.abs(n[0]) < 1 / 64 && Math.abs(n[1]) < 1 / 64
                ? [n[2], 0, -n[0]]
                : [-n[1], n[0], 0],
            l = Math.hypot(...ax) || 1,
            X = ax.map(v => v / l),
            Y = [n[1] * X[2] - n[2] * X[1], n[2] * X[0] - n[0] * X[2]],
            z = F.f(r, 38, F.f(r, 30));
          O = mul(m, [X[0], X[1], Y[0], Y[1], n[0] * z, n[1] * z]);
        }
        const path = (L, closed, more, M = O) => {
          if (L.length < 2 && !closed) return;
          const P = new Float64Array((L.length + (closed ? 1 : 0)) * 2);
          L.forEach((p, i) => {
            const q = at(M, p[0], p[1]);
            P[i * 2] = q[0];
            P[i * 2 + 1] = q[1];
          });
          if (closed) {
            P[P.length - 2] = P[0];
            P[P.length - 1] = P[1];
          }
          put({ k: 'line', P, ...more }, st, layer);
        };
        const fill = (loops, more, M = O) => {
          const G = loops.filter(l => l.length > 2).map(l => l.map(p => at(M, p[0], p[1])));
          if (G.length)
            put(
              {
                k: 'fill',
                G,
                bb: [0, 1]
                  .map(i => Math.min(...G.map(l => l.reduce((a, p) => Math.min(a, p[i]), 1e99))))
                  .concat(
                    [0, 1].map(i =>
                      Math.max(...G.map(l => l.reduce((a, p) => Math.max(a, p[i]), -1e99))),
                    ),
                  ),
                ...more,
              },
              st,
              layer,
            );
        };
        const text = (lines, M, h, o = {}) => {
          lines = lines.filter((l, i, a) => l.trim() || a.length > 1);
          const s = F.styles.get(F.s(r, 7).toLowerCase());
          if (!lines.length || !(h > 0)) return;
          const T = mul(o.M || O, M),
            w = o.wrap || Math.max(...lines.map(l => l.length)) * h * 0.85,
            H = h * 1.67 * lines.length,
            C = [
              [-w * (o.ax || 0), -H * 1],
              [w, H],
            ].map(p => at(T, ...p));
          put(
            {
              k: 'text',
              lines,
              T,
              h,
              ax: 0,
              ay: 1,
              wide: o.wide || 1,
              font: /arial|helv|calibri|segoe/i.test(s?.font || '')
                ? 'Arial, sans-serif'
                : '"Arial Narrow", Arial, sans-serif',
              ...o,
              M: undefined,
              bb: [
                Math.min(C[0][0], C[1][0]),
                Math.min(C[0][1], C[1][1]),
                Math.max(C[0][0], C[1][0]),
                Math.max(C[0][1], C[1][1]),
              ],
            },
            st,
            layer,
          );
        };
        const single = q => {
          const F0 = F,
            h = F0.f(q, 40),
            j = F0.f(q, 72),
            v = F0.f(q, 74, F0.f(q, 73)),
            al = (j || v) && F0.raw(q, 11) !== undefined,
            p = [F0.f(q, 10), F0.f(q, 20)],
            p2 = [F0.f(q, 11), F0.f(q, 21)],
            fit = j === 3 || j === 5,
            a = al && !fit ? p2 : p,
            flip = F0.f(q, 71),
            sty = F0.styles.get(F0.s(q, 7).toLowerCase()),
            rot = fit ? (Math.atan2(p2[1] - p[1], p2[0] - p[0]) * 180) / Math.PI : F0.f(q, 50);
          text(
            [chars(F0.raw(q, 1) ?? '')],
            mul(spin(rot, ...a), [flip & 2 ? -1 : 1, 0, 0, flip & 4 ? -1 : 1, 0, 0]),
            h,
            {
              ax: fit ? 0 : [0, 0.5, 1, 0, 0.5, 0][j] || 0,
              ay: j === 4 ? 0.5 : [0, 0, 0.5, 1][v] || 0,
              wide: F0.f(q, 41, sty?.wide || 1),
              fit: fit ? Math.hypot(p2[0] - p[0], p2[1] - p[1]) : 0,
            },
          );
        };
        switch (r.t) {
          case 'LINE':
            path(
              [
                [F.f(r, 10), F.f(r, 20)],
                [F.f(r, 11), F.f(r, 21)],
              ],
              false,
              { seg: 1 },
              m,
            );
            break;
          case 'CIRCLE':
            path(arc([F.f(r, 10), F.f(r, 20)], F.f(r, 40), 0, 2 * Math.PI, tol), false, { arc: 1 });
            break;
          case 'ARC': {
            const a = (F.f(r, 50) * Math.PI) / 180;
            let b = (F.f(r, 51) * Math.PI) / 180;
            while (b <= a + 1e-9) b += 2 * Math.PI;
            path(arc([F.f(r, 10), F.f(r, 20)], F.f(r, 40), a, b, tol), false, { arc: 1 });
            break;
          }
          case 'ELLIPSE': {
            const a = F.f(r, 41);
            let b = F.f(r, 42, 2 * Math.PI);
            while (b <= a + 1e-9) b += 2 * Math.PI;
            path(
              oval(
                [F.f(r, 10), F.f(r, 20)],
                [F.f(r, 11), F.f(r, 21)],
                F.f(r, 40, 1) * (nz < 0 ? -1 : 1),
                a,
                b,
              ),
              false,
              { arc: 1 },
              m,
            );
            break;
          }
          case 'SPLINE': {
            const C = F.pts(r),
              D = F.pts(r, 11);
            path(
              C.length
                ? spline(F.f(r, 71, 3), F.all(r, 40).map(Number), C, F.all(r, 41).map(Number))
                : through(D),
              false,
              { arc: 1 },
              m,
            );
            break;
          }
          case 'LWPOLYLINE':
          case 'POLYLINE': {
            const flag = F.f(r, 70);
            let V = [];
            if (r.t === 'POLYLINE') {
              const all = (r.parts || []).filter(q => q.t === 'VERTEX');
              if (flag & 64) {
                const pt = all.filter(q => F.f(q, 70) & 64).map(q => [F.f(q, 10), F.f(q, 20)]);
                for (const q of all)
                  if (!(F.f(q, 70) & 64)) {
                    const ix = [71, 72, 73, 74].map(c => F.f(q, c)).filter(Boolean);
                    ix.forEach((a, i) => {
                      const b = ix[(i + 1) % ix.length];
                      if (a > 0 && pt[a - 1] && pt[Math.abs(b) - 1])
                        path([pt[a - 1], pt[Math.abs(b) - 1]], false, {}, m);
                    });
                  }
                break;
              }
              V = all
                .filter(q => !(F.f(q, 70) & 16))
                .map(q => [
                  F.f(q, 10),
                  F.f(q, 20),
                  F.f(q, 42),
                  F.f(q, 40, F.f(r, 40)),
                  F.f(q, 41, F.f(r, 41)),
                ]);
            } else {
              const w = F.f(r, 43);
              for (let i = r.a; i < r.b && F.c[i] !== 101; i++) {
                const c = F.c[i],
                  x = +F.v[i];
                if (c === 10) V.push([x, 0, 0, w, w]);
                else if (V.length) {
                  const q = V.at(-1);
                  if (c === 20) q[1] = x;
                  else if (c === 42) q[2] = x;
                  else if (c === 40) q[3] = x;
                  else if (c === 41) q[4] = x;
                }
              }
            }
            if (!V.length) break;
            const shut = !!(flag & 1),
              L = [V[0].slice(0, 2)],
              ends = V.length - (shut ? 0 : 1),
              M = flag & 8 && r.t === 'POLYLINE' ? m : O;
            for (let i = 0; i < ends; i++) {
              const p = V[i],
                q = V[(i + 1) % V.length],
                more = bulge(p, q, p[2], tol);
              if (p[3] > tol || p[4] > tol) {
                const Q = [p, ...more],
                  n = Q.length - 1;
                for (let k = 0; k < n; k++) {
                  const [a, b] = [Q[k], Q[k + 1]],
                    d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
                    nx = -(b[1] - a[1]) / d / 2,
                    ny = (b[0] - a[0]) / d / 2,
                    u = p[3] + ((p[4] - p[3]) * k) / n,
                    w = p[3] + ((p[4] - p[3]) * (k + 1)) / n;
                  fill(
                    [
                      [
                        [a[0] + nx * u, a[1] + ny * u],
                        [b[0] + nx * w, b[1] + ny * w],
                        [b[0] - nx * w, b[1] - ny * w],
                        [a[0] - nx * u, a[1] - ny * u],
                      ],
                    ],
                    { solid: 1, stroke: 1 },
                    M,
                  );
                }
              }
              for (const x of more) L.push(x);
            }
            path(
              L,
              false,
              {
                seg: V.every(q => Math.abs(q[2]) < 1e-6),
                arc: V.some(q => Math.abs(q[2]) > 1e-6) && V.length < 4,
              },
              M,
            );
            break;
          }
          case 'SOLID':
          case 'TRACE': {
            const p = [10, 11, 13, 12].map(c => [F.f(r, c), F.f(r, c + 10)]);
            if (F.raw(r, 13) === undefined) p.splice(2, 1);
            fill([p], { solid: 1, stroke: 1 });
            break;
          }
          case '3DFACE':
            path(
              [10, 11, 12, 13]
                .filter(c => F.raw(r, c) !== undefined)
                .map(c => [F.f(r, c), F.f(r, c + 10)]),
              true,
              {},
              m,
            );
            break;
          case 'XLINE':
          case 'RAY': {
            const p = [F.f(r, 10), F.f(r, 20)],
              d = [F.f(r, 11), F.f(r, 21)],
              w = 1e5 * F.perFt;
            path(
              [
                r.t === 'RAY' ? p : [p[0] - d[0] * w, p[1] - d[1] * w],
                [p[0] + d[0] * w, p[1] + d[1] * w],
              ],
              false,
              { endless: 1 },
              m,
            );
            break;
          }
          case 'LEADER': {
            const L = F.pts(r);
            path(L, false, {});
            if (F.f(r, 71, 1) && L.length > 1) {
              const y = F.dimstyles.get(F.s(r, 3).toLowerCase()) || { tip: 0.18, k: 1 },
                over = c => {
                  for (let i = r.a; i < r.b - 1; i++)
                    if (F.c[i] === 1070 && +F.v[i] === c && F.c[i + 1] === 1040) return +F.v[i + 1];
                },
                h = (over(41) ?? y.tip) * ((over(40) ?? y.k) || 1),
                a = Math.atan2(L[1][1] - L[0][1], L[1][0] - L[0][0]),
                e = s => [L[0][0] + h * Math.cos(a + s), L[0][1] + h * Math.sin(a + s)];
              fill([[L[0], e(0.16), e(-0.16)]], { solid: 1, stroke: 1 });
            }
            break;
          }
          case 'MULTILEADER':
          case 'MLEADER': {
            let h = 0,
              p = null,
              dir = [1, 0],
              t = '',
              w = 0,
              line = null,
              land = null,
              inLine = false,
              inLead = false;
            const size0 = () => h || F.f(r, 40);
            for (let i = r.a; i < r.b; i++) {
              const c = F.c[i],
                v = F.v[i],
                x = +v;
              if (c === 302 && v.startsWith('LEADER')) {
                inLead = true;
                land = null;
              } else if (c === 304 && v.startsWith('LEADER_LINE')) {
                inLine = true;
                line = [];
              } else if (c === 305) {
                if (line?.length) path(land ? [...line, land] : line, false, {}, m);
                if (line?.length) {
                  const to = line[1] || land;
                  if (to) {
                    const a = Math.atan2(to[1] - line[0][1], to[0] - line[0][0]),
                      z = size0() || 1;
                    fill(
                      [
                        [
                          line[0],
                          ...[0.16, -0.16].map(s => [
                            line[0][0] + z * Math.cos(a + s),
                            line[0][1] + z * Math.sin(a + s),
                          ]),
                        ],
                      ],
                      { solid: 1, stroke: 1 },
                      m,
                    );
                  }
                }
                inLine = false;
              } else if (c === 303) inLead = false;
              else if (inLine) {
                if (c === 10) line.push([x, 0]);
                else if (c === 20) line.at(-1)[1] = x;
              } else if (inLead) {
                if (c === 10) land = [x, 0];
                else if (c === 20 && land) land[1] = x;
              } else if (c === 304) t += v;
              else if (c === 41 && !h) h = x;
              else if (c === 12) p = [x, 0];
              else if (c === 22 && p) p[1] = x;
              else if (c === 13) dir = [x, 0];
              else if (c === 23) dir[1] = x;
              else if (c === 43) w = x;
              else if (c === 301) break;
            }
            if (t && p)
              text(
                plainM(t).split('\n'),
                spin((Math.atan2(dir[1], dir[0]) * 180) / Math.PI, ...p),
                h,
                { M: m, ay: 1, wrap: w },
              );
            break;
          }
          case 'TEXT':
            single(r);
            break;
          case 'MTEXT': {
            const j = F.f(r, 71, 1),
              X = [F.f(r, 11), F.f(r, 21)],
              rot =
                F.raw(r, 11) !== undefined ? (Math.atan2(X[1], X[0]) * 180) / Math.PI : F.f(r, 50),
              raw = [...F.all(r, 3), F.raw(r, 1) ?? ''].join(''),
              k = raw.match(/^\{?(?:\\[^H;]*;)*\\H([\d.]+)(x?);/),
              h = F.f(r, 40),
              hh = k ? (k[2] ? h * +k[1] : +k[1]) : h;
            text(plainM(raw).split('\n'), spin(rot, F.f(r, 10), F.f(r, 20)), hh, {
              M: m,
              ax: ((j - 1) % 3) / 2,
              ay: 1 - Math.floor((j - 1) / 3) / 2,
              wrap: F.f(r, 41),
              gap: F.f(r, 44, 1),
              mask: !!(F.f(r, 90) & 3),
              wide: F.styles.get(F.s(r, 7).toLowerCase())?.wide || 1,
            });
            break;
          }
          case 'HATCH': {
            const H = hatch(F, r, tol);
            if (H.loops.length) fill(H.loops, H.solid ? { solid: 1 } : { pat: H.lines, back: O });
            break;
          }
          case 'WIPEOUT': {
            const o = [F.f(r, 10), F.f(r, 20)],
              u = [F.f(r, 11), F.f(r, 21)],
              v = [F.f(r, 12), F.f(r, 22)],
              C = F.pts(r, 14),
              q =
                C.length > 2
                  ? C
                  : [
                      [-0.5, -0.5],
                      [0.5, -0.5],
                      [0.5, 0.5],
                      [-0.5, 0.5],
                    ];
            fill(
              [
                q.map(([x, y]) => [
                  o[0] + u[0] * (x + 0.5) + v[0] * (0.5 - y),
                  o[1] + u[1] * (x + 0.5) + v[1] * (0.5 - y),
                ]),
              ],
              { solid: 1, blank: 1 },
              m,
            );
            break;
          }
          case 'IMAGE': {
            const o = [F.f(r, 10), F.f(r, 20)],
              W = F.f(r, 13),
              H = F.f(r, 23),
              u = [F.f(r, 11) * W, F.f(r, 21) * W],
              v = [F.f(r, 12) * H, F.f(r, 22) * H];
            path(
              [
                o,
                [o[0] + u[0], o[1] + u[1]],
                [o[0] + u[0] + v[0], o[1] + u[1] + v[1]],
                [o[0] + v[0], o[1] + v[1]],
              ],
              true,
              {},
              m,
            );
            this.skipped['picture'] = (this.skipped['picture'] || 0) + 1;
            break;
          }
          case 'MLINE': {
            const L = F.pts(r, 11);
            path(L, !!(F.f(r, 71) & 2), {}, m);
            break;
          }
          case 'DIMENSION':
          case 'ARC_DIMENSION':
          case 'LARGE_RADIAL_DIMENSION': {
            if (!cx.deep && inside(at(m, F.f(r, 13), F.f(r, 23)))) {
              const [ax, ay, bx, by] = [13, 23, 14, 24].map(c => F.f(r, c)),
                turn = (F.f(r, 50) * Math.PI) / 180,
                kind = F.f(r, 70) & 7;
              this.dims.push({
                space,
                layer,
                value:
                  F.f(r, 42, null) ??
                  (kind === 1
                    ? Math.hypot(bx - ax, by - ay)
                    : kind === 0
                      ? Math.abs((bx - ax) * Math.cos(turn) + (by - ay) * Math.sin(turn))
                      : null),
                text: F.s(r, 1),
                kind: F.f(r, 70) & 7,
                a: at(m, F.f(r, 13), F.f(r, 23)),
                b: at(m, F.f(r, 14), F.f(r, 24)),
              });
            }
            const b = F.blocks.get(F.s(r, 2).toLowerCase());
            if (b && cx.level < 24)
              run(b.ents, { ...cx, level: cx.level + 1, layer, ink, type, lw, deep: true });
            clips = mine;
            break;
          }
          case 'INSERT':
          case 'ACAD_TABLE': {
            const name = F.s(r, 2),
              b = F.blocks.get(name.toLowerCase());
            if (!b || cx.level > 24 || top.layer(layer).frozen) break;
            const x = F.f(r, 10),
              y = F.f(r, 20),
              rot = F.f(r, 50),
              sx = F.f(r, 41, 1) || 1,
              sy = F.f(r, 42, 1) || 1,
              table = r.t !== 'INSERT',
              nx = table ? 1 : Math.max(1, F.f(r, 70, 1)),
              ny = table ? 1 : Math.max(1, F.f(r, 71, 1)),
              X =
                cx.F === top.F
                  ? this.xrefs.get(name.toLowerCase())
                  : cx.D.xrefs.get(name.toLowerCase());
            if (nx * ny > 40000) break;
            const C = table ? null : F.clip(r),
              big = !!(X || C || b.ents.length > 150);
            if (!cx.deep && !/^\*[^u]/i.test(name) && inside(at(O, x, y))) {
              const q = at(O, x, y),
                R = mul(O, spin(rot));
              this.inserts.push({
                space,
                layer,
                name,
                at: q,
                turn: Math.round((Math.atan2(R[1], R[0]) * 1800) / Math.PI) / 10,
                mirrored: sx * sy * (O[0] * O[3] - O[1] * O[2]) < 0,
                tags: (r.parts || [])
                  .filter(q => q.t === 'ATTRIB')
                  .map(q => [F.s(q, 2), chars(F.s(q, 1))])
                  .filter(t => t[1]),
              });
            }
            for (let i = 0; i < nx; i++)
              for (let k = 0; k < ny; k++) {
                const M = mul(
                    O,
                    mul(
                      spin(rot, x, y),
                      table ? [1, 0, 0, 1, 0, 0] : [sx, 0, 0, sy, i * F.f(r, 44), k * F.f(r, 45)],
                    ),
                  ),
                  B = mul(M, [1, 0, 0, 1, -b.base[0], -b.base[1]]),
                  deeper = C ? [...mine, fence(C.map(p => at(B, ...p)))] : mine;
                if (X) {
                  const E = X.F;
                  run(
                    E.ents.filter(q => E.f(q, 67) !== 1),
                    {
                      ...cx,
                      D: X,
                      F: E,
                      m: mul(M, [1, 0, 0, 1, -(+E.header.$INSBASE || 0), 0]),
                      pre: `${pre}${b.name}|`,
                      layer: null,
                      ink,
                      type,
                      lw,
                      level: cx.level + 1,
                      clips: deeper,
                    },
                  );
                } else
                  run(b.ents, {
                    ...cx,
                    m: B,
                    layer: layer,
                    ink,
                    type,
                    lw,
                    level: cx.level + 1,
                    deep: cx.deep || !big,
                    clips: deeper,
                  });
              }
            clips = mine;
            for (const q of r.parts || [])
              if (q.t === 'ATTRIB' && !(F.f(q, 70) & 1) && F.f(q, 60) !== 1) {
                const O0 = O;
                O = m;
                if (F.f(q, 230, 1) < 0) O = mul(m, [-1, 0, 0, 1, 0, 0]);
                single(q);
                O = O0;
              }
            break;
          }
          default:
            if (!SKIP.has(r.t)) {
              const w =
                {
                  REGION: 'region',
                  '3DSOLID': '3D solid',
                  BODY: '3D solid',
                  SURFACE: 'surface',
                  MESH: 'mesh',
                  OLE2FRAME: 'embedded object',
                  ACAD_PROXY_ENTITY: 'object from another program',
                }[r.t] || r.t.toLowerCase();
              this.skipped[w] = (this.skipped[w] || 0) + 1;
            }
        }
      }
    };
    run(ents, {
      D: this,
      F: this.F,
      m: ONE,
      pre: '',
      layer: null,
      ink: 0,
      type: '',
      lw: -3,
      level: 0,
      clips: [],
    });
    return out;
  }
  // the part of a space that holds the drawing: stray pieces far away, which most files have, do not count
  bounds(L) {
    const Q = L.filter(i => !i.endless && this.shown(i.layer) && i.bb[2] >= i.bb[0]);
    if (!Q.length) return null;
    const box = q =>
        q.reduce(
          (a, i) => [
            Math.min(a[0], i.bb[0]),
            Math.min(a[1], i.bb[1]),
            Math.max(a[2], i.bb[2]),
            Math.max(a[3], i.bb[3]),
          ],
          [1e99, 1e99, -1e99, -1e99],
        ),
      B = box(Q);
    if (Q.length < 12) return B;
    const mid = [0, 1].map(k => {
        const v = Q.map(i => (i.bb[k] + i.bb[k + 2]) / 2).sort((a, b) => a - b);
        const cut = Math.max(1, Math.floor(v.length * 0.02));
        return [v[cut], v[v.length - 1 - cut]];
      }),
      w = mid.map(([a, b]) => Math.max(b - a, this.F.perFt)),
      side = Math.max(...w);
    if (Math.max(B[2] - B[0], B[3] - B[1]) < side * 6) return B;
    const near = Q.filter(i =>
      [0, 1].every(
        k =>
          i.bb[k + 2] > mid[k][0] - side * 0.6 &&
          i.bb[k] < mid[k][1] + side * 0.6 &&
          i.bb[k + 2] - i.bb[k] < side * 3,
      ),
    );
    this.far = Q.length - near.length;
    return box(near);
  }
  modelPage() {
    const b = this.bounds(this.model) || [0, 0, this.F.perFt * 10, this.F.perFt * 10],
      m = Math.max(b[2] - b[0], b[3] - b[1], this.F.perFt) * 0.02;
    let ft = FT;
    const span = Math.max(b[2] - b[0], b[3] - b[1]) / this.F.perFt;
    while (span * ft > 16000) ft /= 2;
    return this.page(
      'Model',
      this.model,
      [b[0] - m, b[1] - m, b[2] + m, b[3] + m],
      ft / this.F.perFt,
      { ptPerFt: ft },
    );
  }
  page(name, items, box, k, more) {
    return {
      name,
      items,
      box,
      k,
      size: [(box[2] - box[0]) * k, (box[3] - box[1]) * k],
      M: [k, 0, 0, -k, -box[0] * k, box[3] * k],
      ...more,
    };
  }
  paperPage({ l, ents }) {
    const F = this.F,
      ports = ents.filter(r => r.t === 'VIEWPORT'),
      self =
        ports.find(r => F.f(r, 69) === 1) ||
        (ports.every(r => !F.f(r, 69))
          ? ports[0]
          : null) /* the sheet itself; in layouts that were not open when the file was saved none has a number, and it comes first */,
      views = ports
        .filter(r => r !== self && !(F.f(r, 90) & 0x20000) && F.f(r, 45) > 0)
        .map(r => {
          const c = [F.f(r, 10), F.f(r, 20)],
            w = F.f(r, 40),
            h = F.f(r, 41),
            s = h / F.f(r, 45),
            o = [F.f(r, 12), F.f(r, 22)],
            t = [F.f(r, 17), F.f(r, 27)],
            flat = Math.abs(F.f(r, 16)) < 1e-6 && Math.abs(F.f(r, 26)) < 1e-6 && F.f(r, 36, 1) > 0,
            froze = new Set([...F.all(r, 331), ...F.all(r, 341)].map(v => v.trim())),
            names = new Set(
              [...F.layers.values()]
                .filter(q => froze.has(q.handle))
                .map(q => q.name.toLowerCase()),
            ),
            rim = F.f(r, 90) & 0x10000 ? F.byHandle.get(F.s(r, 340)) : null;
          let clip = [
            [c[0] - w / 2, c[1] - h / 2],
            [c[0] + w / 2, c[1] - h / 2],
            [c[0] + w / 2, c[1] + h / 2],
            [c[0] - w / 2, c[1] + h / 2],
          ];
          if (rim) {
            const q = this.items([rim], 'rim').find(i => i.k === 'line');
            if (q)
              clip = Array.from({ length: q.P.length / 2 }, (_, i) => [q.P[i * 2], q.P[i * 2 + 1]]);
          }
          return {
            m: mul(
              [s, 0, 0, s, c[0] - o[0] * s, c[1] - o[1] * s],
              mul(spin(F.f(r, 51)), [1, 0, 0, 1, -t[0], -t[1]]),
            ),
            s,
            clip,
            flat,
            hide: names,
            area: w * h,
          };
        });
    const items = this.items(ents, l.name),
      b = this.bounds(items);
    if (!b && !views.length) return null;
    let B = b || [1e99, 1e99, -1e99, -1e99];
    for (const v of views)
      for (const p of v.clip)
        B = [
          Math.min(B[0], p[0]),
          Math.min(B[1], p[1]),
          Math.max(B[2], p[0]),
          Math.max(B[3], p[1]),
        ];
    const mm = l.metric,
      u = mm ? 1 : 1 / 25.4;
    if (l.wide > 10 && l.high > 10) {
      const [w, h, x, y] =
          l.turn % 2 ? [l.high, l.wide, l.low, l.left] : [l.wide, l.high, l.left, l.low],
        S = [-x * u, -y * u, (w - x) * u, (h - y) * u],
        on = b => {
          const x = (b[0] + b[2]) / 2,
            y = (b[1] + b[3]) / 2;
          return x > S[0] && x < S[2] && y > S[1] && y < S[3];
        },
        Q = items.filter(i => this.shown(i.layer));
      if (
        Q.filter(i => on(i.bb)).length > Q.length * 0.6 &&
        views.every(v => on(boxOf(v.clip))) &&
        Math.max(B[2] - B[0], B[3] - B[1]) > (S[2] - S[0]) * 0.4
      )
        /* what lies beside the sheet is not printed */ B = S;
    }
    const m = b && B === b ? (B[2] - B[0]) * 0.01 : 0;
    const k = mm ? PT / 25.4 : PT,
      big = views.filter(v => v.flat).sort((a, b) => b.area - a.area),
      one =
        big[0] &&
        big.every(v => Math.abs(v.s / big[0].s - 1) < 0.002 || v.area < big[0].area * 0.25);
    return this.page(l.name, items, [B[0] - m, B[1] - m, B[2] + m, B[3] + m], k, {
      views,
      paper: true,
      ptPerFt: one ? +(big[0].s * this.F.perFt * k).toFixed(4) : null,
    });
  }
}
// one hatch: its loops, and the families of lines of its pattern [angle, base, step, dashes]. The codes only mean something in their order
function hatch(F, r, tol) {
  let i = F.where(r, 100, 'AcDbHatch'),
    solid = false;
  const end = r.b,
    loops = [],
    lines = [],
    to = code => {
      while (i < end && F.c[i] !== code) i++;
      return i < end ? +F.v[i++] : 0;
    },
    get = code => (F.c[i] === code ? +F.v[i++] : 0);
  solid = F.f(r, 70) === 1;
  const n = to(91);
  for (let k = 0; k < n && i < end; k++) {
    const flag = to(92),
      L = [];
    if (flag & 2) {
      const has = to(72);
      to(73);
      const c = to(93),
        V = [];
      for (let j = 0; j < c; j++) {
        const x = to(10),
          y = get(20);
        V.push([x, y, has ? get(42) : 0]);
      }
      V.forEach((p, j) => {
        const q = V[(j + 1) % V.length];
        if (!j) L.push([p[0], p[1]]);
        if (p[2] || j < V.length - 1) L.push(...bulge(p, q, p[2], tol).map(x => x.slice(0, 2)));
      });
    } else {
      const c = to(93),
        E = [];
      for (let j = 0; j < c; j++) {
        const t = to(72);
        if (t === 1) {
          const x = to(10),
            y = get(20),
            u = get(11),
            v = get(21);
          E.push([
            [x, y],
            [u, v],
          ]);
        } else if (t === 2 || t === 3) {
          const p = [to(10), get(20)],
            M = t === 3 ? [get(11), get(21)] : null,
            q = get(40);
          let a = (get(50) * Math.PI) / 180,
            b = (get(51) * Math.PI) / 180;
          const ccw = get(73);
          if (!ccw) [a, b] = [-a, -b];
          if (ccw ? b <= a : b >= a) b += (ccw ? 1 : -1) * 2 * Math.PI;
          E.push(M ? oval(p, M, q, a, b) : arc(p, q, a, b, tol));
        } else if (t === 4) {
          const deg = to(94),
            rat = get(73);
          get(74);
          const nk = get(95),
            nc = get(96),
            K = [],
            C = [],
            W = [];
          for (let q = 0; q < nk; q++) K.push(to(40));
          for (let q = 0; q < nc; q++) {
            C.push([to(10), get(20)]);
            if (rat) W.push(get(42));
          }
          E.push(spline(deg, K, C, W));
        }
      }
      for (const e of E) {
        const z = L.at(-1),
          d = p => (z ? Math.hypot(p[0] - z[0], p[1] - z[1]) : 0);
        if (z && d(e.at(-1)) < d(e[0]) - 1e-9) e.reverse();
        L.push(...e);
      }
    }
    if (L.length > 2) loops.push(L);
  }
  if (!solid) {
    while (i < end && F.c[i] !== 78) i++;
    const c = get(78);
    for (let k = 0; k < c && i < end; k++) {
      const a = to(53),
        base = [get(43), get(44)],
        step = [get(45), get(46)],
        nd = get(79),
        D = [];
      for (let q = 0; q < nd; q++) D.push(get(49));
      lines.push([a, base, step, D]);
    }
  }
  return { loops, lines, solid: solid || !lines.length };
}
// the lines of a pattern inside its loops, as pairs of points; null when there would be too many
function strokes(it, limit = 30000) {
  if (it.S !== undefined) return it.S;
  const I = inv(it.back),
    G = it.G.map(l => l.map(p => at(I, ...p))),
    S = [];
  for (const [deg, base, step, D] of it.pat) {
    const a = (deg * Math.PI) / 180,
      u = [Math.cos(a), Math.sin(a)],
      n = [-u[1], u[0]],
      gap = step[0] * n[0] + step[1] * n[1],
      along = step[0] * u[0] + step[1] * u[1];
    if (Math.abs(gap) < 1e-9) continue;
    const E = [];
    let lo = 1e99,
      hi = -1e99;
    for (const l of G)
      l.forEach((p, i) => {
        const q = l[(i + 1) % l.length],
          f = p => {
            const x = p[0] - base[0],
              y = p[1] - base[1];
            return [x * u[0] + y * u[1], (x * n[0] + y * n[1]) / gap];
          },
          A = f(p),
          B = f(q);
        if (Math.abs(A[1] - B[1]) < 1e-12) return;
        E.push([A, B]);
        lo = Math.min(lo, A[1], B[1]);
        hi = Math.max(hi, A[1], B[1]);
      });
    if ((hi - lo) * E.length > 4e6 || hi - lo > limit) return (it.S = null);
    const rows = new Map();
    for (const [A, B] of E) {
      const [p, q] = A[1] < B[1] ? [A, B] : [B, A];
      for (let k = Math.ceil(p[1]); k < q[1]; k++) {
        const x = p[0] + ((q[0] - p[0]) * (k - p[1])) / (q[1] - p[1]);
        (rows.get(k) || rows.set(k, []).get(k)).push(x);
      }
    }
    /* a dash keeps its own length; only a dot gets a tiny one, or it would not show. Not a share of the whole run: some patterns repeat only after hundreds of feet */ const run =
        D.reduce((s, v) => s + Math.abs(v), 0),
      pt = (k, x) =>
        at(it.back, base[0] + u[0] * x + n[0] * gap * k, base[1] + u[1] * x + n[1] * gap * k);
    for (const [k, X] of rows) {
      X.sort((a, b) => a - b);
      for (let i = 0; i + 1 < X.length; i += 2) {
        const [x0, x1] = [X[i], X[i + 1]];
        if (!D.length || run < 1e-9) S.push([pt(k, x0), pt(k, x1)]);
        else {
          if (((x1 - x0) / run) * D.length + S.length > limit) return (it.S = null);
          let s = Math.floor((x0 - along * k) / run) * run + along * k;
          while (s < x1)
            for (const d of D) {
              const e = s + Math.abs(d),
                p = Math.max(s, x0),
                q = Math.min(e, x1);
              if (d >= 0 && q >= p && (d > 0 || (s >= x0 && s <= x1)))
                S.push([pt(k, p), pt(k, d ? q : p + Math.min(run, Math.abs(gap)) * 0.004)]);
              s = e;
            }
        }
        if (S.length > limit) return (it.S = null);
      }
    }
  }
  return (it.S = S);
}

// ---------- drawing a page on a canvas. T: sheet units to pixels; hidden: names of layers the user turned off (on the drawing: `D.off`, layers turned on against the file: `D.on`)
export function draw(D, n, g, T, dark = false) {
  night = dark;
  try {
    page(D, n, g, T);
  } finally {
    night = false;
  }
}
function page(D, n, g, T) {
  const p = D.pages[n - 1],
    M = mul(T, p.M),
    W = g.canvas.width,
    H = g.canvas.height,
    vis = name => (D.off?.has(name) ? false : D.on?.has(name) || D.shown(name));
  for (const v of p.views || []) {
    const X = mul(M, v.m);
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.beginPath();
    v.clip.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](...at(M, ...q)));
    g.closePath();
    g.clip();
    if (v.flat)
      layerUp(
        g,
        D.model,
        X,
        W,
        H,
        q => vis(q) && !v.hide.has(q.toLowerCase()),
        size(T),
        +D.F.header.$PSLTSCALE === 0 ? size(X) : size(M),
      );
    g.restore();
    if (!v.flat) {
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      const c = at(M, ...[0, 1].map(k => v.clip.reduce((s, q) => s + q[k], 0) / v.clip.length));
      g.fillStyle = '#777';
      g.textAlign = 'center';
      g.font = `${Math.max(9, 9 * size(T))}px sans-serif`;
      g.fillText('3D view, not shown', ...c);
      g.restore();
    }
  }
  layerUp(g, p.items, M, W, H, vis, size(T), size(M));
}
function layerUp(g, L, M, W, H, vis, k, dashK) {
  // k: pixels to a point of paper; dashK: pixels to the unit dashes are measured in
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.lineJoin = 'round';
  g.lineCap = 'butt';
  const I = inv(M),
    C = [
      [0, 0],
      [W, 0],
      [W, H],
      [0, H],
    ].map(p => at(I, ...p)),
    R = [
      Math.min(...C.map(p => p[0])),
      Math.min(...C.map(p => p[1])),
      Math.max(...C.map(p => p[0])),
      Math.max(...C.map(p => p[1])),
    ],
    z = size(M),
    ok = new Map();
  let style = null;
  const flush = () => {
      if (style !== null) g.stroke();
      style = null;
    },
    [a, b, c, d, e, f] = M;
  for (const i of L) {
    if (i.bb[2] < R[0] || i.bb[0] > R[2] || i.bb[3] < R[1] || i.bb[1] > R[3]) continue;
    let v = ok.get(i.layer);
    if (v === undefined) ok.set(i.layer, (v = vis(i.layer)));
    if (!v) continue;
    const wide = (i.bb[2] - i.bb[0] + i.bb[3] - i.bb[1]) * z;
    if (wide < 0.25) continue;
    if (i.clips) {
      flush();
      g.save();
      for (const C of i.clips) {
        g.beginPath();
        C.forEach((p, j) => g[j ? 'lineTo' : 'moveTo'](...at(M, ...p)));
        g.closePath();
        g.clip();
      }
      one(i);
      flush();
      g.restore();
    } else one(i);
  }
  function one(i) {
    const pen = (w = i.lw, dash = i.dash) => {
      const q = Math.max(0.75, w * 0.0283 * k),
        t = `${i.ink},${q.toFixed(2)},${dash}`;
      if (t === style) return;
      flush();
      style = t;
      g.beginPath();
      g.strokeStyle = inked(i.ink);
      g.lineWidth = q;
      const run = dash?.reduce((s, x) => s + x, 0) * dashK;
      g.setLineDash(
        dash && run > 3
          ? (x => (x.length % 2 ? [...x, ...x] : x))(dash.map(x => Math.max(q * 0.6, x * dashK)))
          : [],
      );
    };
    if (i.k === 'line') {
      pen();
      const P = i.P;
      g.moveTo(a * P[0] + c * P[1] + e, b * P[0] + d * P[1] + f);
      for (let j = 2; j < P.length; j += 2)
        g.lineTo(a * P[j] + c * P[j + 1] + e, b * P[j] + d * P[j + 1] + f);
    } else if (i.k === 'fill') {
      const shape = () => {
        g.beginPath();
        for (const l of i.G) {
          l.forEach((p, j) =>
            g[j ? 'lineTo' : 'moveTo'](a * p[0] + c * p[1] + e, b * p[0] + d * p[1] + f),
          );
          g.closePath();
        }
      };
      if (i.solid) {
        flush();
        shape();
        g.fillStyle = i.blank ? (night ? '#000' : '#fff') : inked(i.ink, !i.stroke);
        g.fill('evenodd');
        return;
      }
      const gap = Math.min(...i.pat.map(q => Math.hypot(...q[2]))) * size(i.back) * z,
        S = gap > 1.6 ? strokes(i) : null;
      if (S) {
        pen(Math.min(i.lw, 13), null);
        for (const [p, q] of S) {
          g.moveTo(a * p[0] + c * p[1] + e, b * p[0] + d * p[1] + f);
          g.lineTo(a * q[0] + c * q[1] + e, b * q[0] + d * q[1] + f);
        }
      } else {
        flush();
        shape();
        g.globalAlpha = night ? 0.3 : 0.16;
        g.fillStyle = inked(i.ink);
        g.fill('evenodd');
        g.globalAlpha = 1;
      }
    } else {
      flush();
      const X = mul(M, i.T),
        px = i.h * size(X);
      if (px < 1.4) return;
      const s = 100,
        q = i.h / s;
      g.save();
      g.setTransform(X[0] * q, X[1] * q, -X[2] * q, -X[3] * q, X[4], X[5]);
      g.font = `${s / 0.716}px ${i.font}`;
      g.textBaseline = 'alphabetic';
      g.fillStyle = inked(i.ink);
      let lines = i.lines;
      const wide = l => g.measureText(l).width * i.wide; // 100 = height of a capital
      if (i.wrap > i.h) {
        const room = (i.wrap / q) * 1.02;
        lines = lines.flatMap(l => {
          const o = [];
          let now = '';
          for (const w of l.split(/ +/)) {
            const t = now ? `${now} ${w}` : w;
            if (now && wide(t) > room) {
              o.push(now);
              now = w;
            } else now = t;
          }
          o.push(now);
          return o;
        });
      }
      const step = s * 1.667 * (i.gap || 1),
        all = s + step * (lines.length - 1),
        y0 = s + (i.ay - 1) * all;
      if (i.mask) {
        const w = Math.max(...lines.map(wide));
        g.fillStyle = night ? '#000' : '#fff';
        g.fillRect(-w * i.ax - s * 0.3, y0 - s * 1.3, w + s * 0.6, all + s * 0.6);
        g.fillStyle = inked(i.ink);
      }
      lines.forEach((l, j) => {
        const w = wide(l) || 1,
          sx = i.fit ? (i.fit / q / w) * i.wide : i.wide;
        g.save();
        g.translate(-(i.fit ? 0 : w * i.ax), y0 + j * step);
        g.scale(sx, 1);
        g.fillText(l, 0, 0);
        g.restore();
      });
      g.restore();
    }
  }
  flush();
  g.setLineDash([]);
  g.restore();
}

// a page turned by quarter turns clockwise: from its own sheet units to those of the turned sheet
export const turned = ({ size: [w, h] }, turn = 0) =>
  ({ 90: [0, 1, -1, 0, h, 0], 180: [-1, 0, 0, -1, w, h], 270: [0, -1, 1, 0, 0, w] })[turn] || ONE;
export const place = (T, k, x, y) => mul([k, 0, 0, k, -x * k, -y * k], T);
// what is worth telling about the file
export function remarks(D) {
  const o = [],
    s = Object.entries(D.skipped);
  if (D.missing.length)
    o.push(
      `Missing xref${D.missing.length > 1 ? 's' : ''}: ${D.missing.join(', ')}. Add ${D.missing.length > 1 ? 'them' : 'it'} as DXF under the same name.`,
    );
  if (D.odd) o.push(`Drawn in other units than this file, check the size: ${D.odd.join(', ')}.`);
  if (!D.F.known)
    o.push(
      `The file does not name its units; taken as ${D.F.perFt === 12 ? 'inches' : 'millimeters'}.`,
    );
  if (s.length) o.push(`Not shown: ${s.map(([k, n]) => `${n} x ${k}`).join(', ')}.`);
  return o;
}

// ---------- exact geometry of a page for Claude (server/pdf.mjs), in sheet units: lines and arcs [x0, y0, x1, y1, layer], texts, blocks and dimensions
export function geometry(D, n) {
  const p = D.pages[n - 1],
    lines = [],
    arcs = [],
    text = [],
    go = (L, M, vis, inside = _q => true) => {
      for (const i of L) {
        if (!vis(i.layer)) continue;
        if (i.k === 'line') {
          const q = j => at(M, i.P[j], i.P[j + 1]),
            e = i.P.length - 2;
          if (i.arc) {
            if (inside(q(0)) || inside(q(e)))
              arcs.push([
                ...q(0),
                ...q(e),
                i.layer,
                Array.from({ length: e / 2 + 1 }, (_, j) => q(j * 2)),
              ]);
          } else
            for (let j = 0; j < e; j += 2) {
              const s = q(j),
                t = q(j + 2);
              if (inside([(s[0] + t[0]) / 2, (s[1] + t[1]) / 2])) lines.push([...s, ...t, i.layer]);
            }
        } else if (i.k === 'text') {
          const q = at(M, i.T[4], i.T[5]),
            X = mul(M, i.T);
          if (inside(q))
            text.push({
              str: i.lines.join(' ').trim(),
              p: q,
              layer: i.layer,
              up: Math.abs(X[1]) > Math.abs(X[0]),
            });
        }
      }
    },
    vis = q => (D.off?.has(q) ? false : D.on?.has(q) || D.shown(q)),
    views = [];
  for (const v of p.views || [])
    if (v.flat) {
      const M = mul(p.M, v.m),
        C = v.clip.map(q => at(p.M, ...q)),
        B = [
          Math.min(...C.map(q => q[0])),
          Math.min(...C.map(q => q[1])),
          Math.max(...C.map(q => q[0])),
          Math.max(...C.map(q => q[1])),
        ],
        inside = q => q[0] >= B[0] && q[0] <= B[2] && q[1] >= B[1] && q[1] <= B[3],
        see = q => vis(q) && !v.hide.has(q.toLowerCase());
      go(D.model, M, see, inside);
      views.push({ M, B, inside, see, ptPerFt: v.s * D.F.perFt * p.k });
    }
  go(p.items, p.M, vis);
  const spots = (L, f) =>
    L.flatMap(q => {
      if (q.space === p.name || (p.name === 'Model' && q.space === 'model'))
        return vis(q.layer) ? [f(q, p.M)] : [];
      if (q.space !== 'model') return [];
      return views
        .filter(v => v.see(q.layer))
        .map(v => [v, f(q, v.M)])
        .filter(([v, o]) => v.inside(o.p))
        .map(x => x[1]);
    });
  return {
    lines,
    arcs,
    text,
    blocks: spots(D.inserts, (q, M) => ({
      name: q.name,
      p: at(M, ...q.at),
      turn: q.turn,
      mirrored: q.mirrored,
      layer: q.layer,
      tags: q.tags,
    })),
    dims: spots(
      D.dims.filter(q => q.kind < 2 && q.value),
      (q, M) => ({
        value: q.value,
        text: q.text,
        layer: q.layer,
        p: at(M, ...q.a),
        q: at(M, ...q.b),
      }),
    ),
    views,
  };
}
