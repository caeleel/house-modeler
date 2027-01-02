// Construction details: `detail(id, {...})` in a house's code. One detail is drawn at real size, in inches, in the house's own coordinates (feet x 12), so it can be laid over a cut through the model. Out comes a plain list of lines, hatches, dimensions and notes, which app/details.js turns into a picture and into a DXF file for AutoCAD.
// The sheet is 36 x 24 inches with 5 x 4 cells (user); a detail fills one cell or several whole ones.
export const CELL = { w: 6.45, h: 5.75 },
  SHEET = { w: 36, h: 24, cols: 5, rows: 4, left: 0.75, bottom: 0.5 },
  TXT = 3 / 32,
  LEAD = 5 / 3; // height of capitals in notes and dimensions; one line to the next = that x LEAD, as AutoCAD spaces it
export const STRIP = 0.62;
const EDGE = 0.12,
  GAP = 0.13;
// layers: names and colors are the user's own set in AutoCAD, spelled exactly as they gave them. aci = AutoCAD's color number, lw = width of the line in 1/100 mm. title, cell and view are not in their list
export const LAYERS = {
  light: { name: 'A-DET-1-LHT', aci: 1, lw: 13 },
  heavylight: { name: 'A-DET-2-HVY_LT', aci: 2, lw: 18 },
  medium: { name: 'A-DET-2-MED', aci: 3, lw: 25 },
  mediumheavy: { name: 'A-DET-2A-MED_HVY', aci: 4, lw: 35 },
  heavy: { name: 'A-DET-3-HVY', aci: 5, lw: 50 },
  extraheavy: { name: 'A-DET_4-XHVY', aci: 6, lw: 70 },
  hidden: { name: 'A-DET-HIDDEN', aci: 1, lw: 18, type: 'HIDDEN2', dash: [0.125, -0.0625] },
  membrane: { name: 'A-DETL_MEMBRANE', aci: 1, lw: 60, type: 'MEMBRANE', dash: [0.16, -0.045] },
  hatch: { name: 'A-DET-HATCH', aci: 252, lw: 9 },
  dims: { name: 'A-DET-DIM', aci: 2, lw: 13 },
  notes: { name: 'A-Anno-Note', aci: 231, lw: 13 },
  title: { name: 'A-Anno-Ttlb', aci: 7, lw: 35 },
  cell: { name: 'A-Anno-Nplt', aci: 9, lw: 9, noplot: true },
  view: { name: 'A-Anno-Vprt', aci: 9, lw: 9, noplot: true },
};
// the pens a detail names: 'cut' depends on what is cut (structure and solid pieces heavy, sheets and layers lighter), 'edge' = seen beyond the cut, 'thin' = small parts, break lines
const HEAVY = ['framing', 'wood', 'oak', 'stone', 'concrete'],
  pens = (pen, mat) =>
    pen === 'cut'
      ? !mat || mat === 'none' || HEAVY.includes(mat)
        ? 'heavy'
        : 'mediumheavy'
      : pen === 'edge'
        ? 'medium'
        : pen === 'thin'
          ? ['metal', 'glass'].includes(mat)
            ? 'heavylight'
            : 'light'
          : pen;
// AutoCAD's own hatch patterns, as in its acad.pat: [angle, start, step to the next line, dashes (0 = a dot)], in inches at scale 1
export const HATCHES = {
  ANSI31: [[45, [0, 0], [-0.08838835, 0.08838835], []]],
  ANSI33: [
    [45, [0, 0], [-0.1767767, 0.1767767], []],
    [45, [0.1767767, 0], [-0.1767767, 0.1767767], [0.125, -0.0625]],
  ],
  ANSI37: [
    [45, [0, 0], [-0.08838835, 0.08838835], []],
    [135, [0, 0], [-0.08838835, -0.08838835], []],
  ],
  'AR-SAND': [
    [37.5, [0, 0], [-0.06299336, 1.926824], [0, -1.52, 0, -1.7, 0, -1.625]],
    [7.5, [0, 0], [1.769777, 2.822146], [0, -0.82, 0, -1.37, 0, -0.525]],
    [-32.5, [-1.23, 0], [3.114143, 0.005658207], [0, -0.5, 0, -1.8, 0, -2.35]],
    [-42.5, [-1.23, 0], [3.006128, 0.8776745], [0, -0.25, 0, -1.18, 0, -1.35]],
  ],
  'AR-CONC': [
    [50, [0, 0], [7.172625, -0.6275231], [0.75, -8.25]],
    [355, [0, 0], [-1.387536, 7.521923], [0.6, -6.600023]],
    [100.4514447, [0.5977168, -0.05229344], [5.785088, 6.8944], [0.6374019, -7.011427]],
    [46.1842, [0, 2], [10.6724, -1.65521], [1.125, -12.375]],
    [96.63555761, [0.8893661, 1.862067], [9.346619, 9.741186], [0.9561033, -10.51715]],
    [351.18415117, [0, 2], [9.346619, 9.741186], [0.8999987, -9.899989]],
    [21, [1, 1.5], [5.969071, -4.026189], [0.75, -8.25]],
    [326, [1, 1.5], [2.433151, 7.251495], [0.6, -6.6]],
    [71.451445, [1.497423, 1.164484], [8.402221, 3.225306], [0.6374019, -7.011415]],
    [37.5, [0, 0], [0.1215986, 3.328939], [0, -6.52, 0, -6.7, 0, -6.625]],
    [7.5, [0, 0], [2.630695, 3.944117], [0, -3.82, 0, -6.37, 0, -2.525]],
    [-32.5, [-2.23, 0], [5.338212, -0.2255411], [0, -2.5, 0, -7.8, 0, -10.35]],
    [-42.5, [-3.23, 0], [5.831858, 1.001043], [0, -3.25, 0, -5.18, 0, -7.35]],
  ],
  'AR-RROOF': [
    [0, [0, 0], [2.2, 1], [15, -2, 5, -1]],
    [0, [1.33, 0.5], [-1, 1.33], [3, -0.33, 6, -0.75]],
    [0, [0.5, 0.85], [5.2, 0.67], [8, -1.4, 4, -1]],
  ],
  DASH: [[0, [0, 0], [0.125, 0.125], [0.125, -0.125]]],
};
// materials: solid = a gray, or an AutoCAD hatch: name, scale on paper (the file multiplies it by the detail's scale) and angle it is turned by
const FILL = {
  wood: ['AR-RROOF', 0.1, 32],
  oak: ['AR-RROOF', 0.1, 32],
  ply: ['ANSI31', 0.28, 17],
  drywall: ['AR-SAND', 0.05, 0],
  stone: ['ANSI33', 0.5, 0],
  tile: ['ANSI31', 0.3, 0],
  mortar: ['AR-SAND', 0.03, 0],
  stucco: ['AR-SAND', 0.035, 45],
  concrete: ['AR-CONC', 0.08, 0],
  foam: ['ANSI37', 0.8, 0],
  glass: ['DASH', 1, 60],
  metal: { solid: '#4a504d' },
  silicone: { solid: '#a9b0ac' },
  rubber: { solid: '#6d7470' },
  framing: 'x',
  none: null,
};
const turned = ([x, y], a, k) => [
  (x * Math.cos(a) - y * Math.sin(a)) * k,
  (x * Math.sin(a) + y * Math.cos(a)) * k,
];
const AFM = {
  ' ': 278,
  '\u00a0': 278,
  '!': 278,
  '"': 355,
  '#': 556,
  '%': 889,
  '&': 667,
  "'": 191,
  '(': 333,
  ')': 333,
  '*': 389,
  '+': 584,
  ',': 278,
  '-': 333,
  '.': 278,
  '/': 278,
  ':': 278,
  ';': 278,
  '=': 584,
  f: 278,
  i: 222,
  j: 222,
  l: 222,
  t: 278,
  r: 333,
  c: 500,
  k: 500,
  s: 500,
  v: 500,
  x: 500,
  y: 500,
  z: 500,
  m: 833,
  w: 722,
  I: 278,
  J: 500,
  M: 833,
  W: 944,
  F: 611,
  L: 556,
  T: 611,
  Z: 611,
  A: 667,
  B: 667,
  E: 667,
  K: 667,
  P: 667,
  S: 667,
  V: 667,
  X: 667,
  Y: 667,
  C: 722,
  D: 722,
  H: 722,
  N: 722,
  R: 722,
  U: 722,
  G: 778,
  O: 778,
  Q: 778,
};
export const textWide = (s, h) =>
  (([...s].reduce((a, c) => a + (AFM[c] ?? 556), 0) / 1000) * h) / 0.716;
const caps = s => String(s).toUpperCase(); // all lettering is in capitals (user)
const wrap = (s, w, h) =>
  String(s)
    .replace(/(\d) (?=\d+\/\d)/g, '$1\u00a0')
    .split('\n')
    .flatMap(p => {
      const out = [];
      let l = '';
      for (const q of p.split(' ')) {
        const t = l ? `${l} ${q}` : q;
        if (l && textWide(t, h) > w) {
          out.push(l);
          l = q;
        } else l = t;
      }
      return [...out, l];
    });
export const inches = v => {
  const q = Math.round(Math.abs(v) * 16),
    f = Math.floor(q / 192),
    i = Math.floor((q - f * 192) / 16);
  let n = q % 16,
    d = 16;
  while (n && n % 2 === 0) {
    n /= 2;
    d /= 2;
  }
  const r = n ? `${n}/${d}` : '';
  return f ? `${f}'-${i}${r ? ` ${r}` : ''}"` : i || !r ? `${i}${r ? ` ${r}` : ''}"` : `${r}"`;
};
export const SCALES = {
  12: '1" = 1\'-0"',
  8: '1 1/2" = 1\'-0"',
  4: '3" = 1\'-0"',
  2: '6" = 1\'-0" (half size)',
  1: 'Full size',
};

// D = { no, name, scale (how many real inches one inch on paper stands for), cells: [across, up], view: 'what one looks at', show: [u0, v0, u1, v1] = the part of the house shown, cols: [left, right] = widths for notes, place, resolve: ['open question', ...] = shown beside the drawing, never in it, draw(d) }
export function compose(D) {
  const F = D.scale,
    [cx, cy] = D.cells || [1, 1],
    W = cx * CELL.w,
    H = cy * CELL.h,
    E = [],
    problems = [],
    notes = { l: [], r: [], t: [] },
    cols = D.cols || [1.7, 1.7],
    S = D.show;
  const low = STRIP + 0.06,
    c = D.place || [(EDGE + cols[0] + W - EDGE - cols[1]) / 2, (low + H - (D.top || 0.1)) / 2],
    o = [c[0] * F - (S[0] + S[2]) / 2, c[1] * F - (S[1] + S[3]) / 2]; // o: from the house's inches to those of the detail, whose lower left corner is 0, 0
  const P = p => [p[0] + o[0], p[1] + o[1], ...(p[2] ? [p[2]] : [])],
    put = e => (E.push(e), e),
    at = (x, y) => [x * F, y * F];
  const fill = (pts, mat, holes = []) => {
    if (!(mat in FILL))
      throw new Error(
        `detail "${D.name}": no material "${mat}". There are: ${Object.keys(FILL).join(', ')}`,
      );
    const m = FILL[mat];
    if (!m) return;
    const loops = [pts, ...holes];
    if (m === 'x') {
      if (pts.length === 4)
        for (const [a, b] of [
          [0, 2],
          [1, 3],
        ])
          put({ t: 'line', layer: 'light', pts: [pts[a], pts[b]].map(p => p.slice(0, 2)) });
      return;
    }
    if (m.solid) return put({ t: 'hatch', layer: 'hatch', loops, solid: m.solid });
    const [name, k, angle] = m,
      t = (angle * Math.PI) / 180;
    put({
      t: 'hatch',
      layer: 'hatch',
      loops,
      name,
      angle,
      scale: k * F,
      lines: HATCHES[name].map(([a, base, off, dash]) => ({
        a: a + angle,
        base: turned(base, t, k * F),
        off: turned(off, t, k * F),
        dash: dash.map(v => v * k * F),
      })),
    });
  };
  const d = {
    // a piece that is cut through: outline and hatch. A point may have a third number, the bulge of the arc to the next one (as in AutoCAD; .4142 = a quarter circle to the left). open: numbers of the sides without a line, where a piece runs on
    part(pts, mat, { open = [], pen = 'cut', holes = [] } = {}) {
      const q = pts.map(P),
        h = holes.map(l => l.map(P));
      pen = pens(pen, mat);
      fill(q, mat, h);
      for (const l of h) put({ t: 'line', layer: pen, pts: l, closed: true });
      if (!open.length) return put({ t: 'line', layer: pen, pts: q, closed: true });
      const n = q.length,
        s = (Math.max(...open) + 1) % n;
      let run = [q[s]];
      for (let k = 0; k < n; k++) {
        const i = (s + k) % n,
          e = q[(i + 1) % n];
        if (open.includes(i)) {
          if (run.length > 1) put({ t: 'line', layer: pen, pts: run });
          run = [e];
        } else run.push(e);
      }
    },
    box(u0, v0, u1, v1, mat, more) {
      d.part(
        [
          [u0, v0],
          [u1, v0],
          [u1, v1],
          [u0, v1],
        ],
        mat,
        more,
      );
    }, // sides: 0 = below, 1 = right, 2 = above, 3 = left
    line(pts, layer = 'edge', closed) {
      put({ t: 'line', layer: pens(layer), pts: pts.map(P), closed });
    },
    circle(c, r, layer = 'edge', mat) {
      const [x, y] = P(c);
      if (mat)
        fill(
          [
            [x - r, y, 1],
            [x + r, y, 1],
          ],
          mat,
        );
      put({ t: 'circle', layer: pens(layer, mat), c: [x, y], r });
    },
    bead([a, b], u, v, w = 3 / 16) {
      const s = -u * v * 0.41421356;
      d.part(
        [
          [a, b],
          [a + u * w, b, s],
          [a, b + v * w],
        ],
        'silicone',
        { pen: 'thin' },
      );
    }, // hollow bead of silicone in the corner at [a, b], toward u, v
    // soft insulation as drafters draw it (user): one line in round loops from face to face, filling the space, each touching the next. v0, v1: heights, or functions of u where the space slopes
    batt(u0, v0, u1, v1) {
      const lo = typeof v0 === 'function' ? v0 : () => v0,
        hi = typeof v1 === 'function' ? v1 : () => v1,
        m = (u0 + u1) / 2,
        up = hi(m) - lo(m) > u1 - u0,
        L = up ? hi(m) - lo(m) : u1 - u0,
        T = up ? u1 - u0 : hi(m) - lo(m),
        n = Math.max(2, Math.round(L / (T * 0.21))),
        q = L / n,
        r = Math.min(q, T * 0.3),
        g = 0.02;
      const C = [],
        touch = [];
      for (let i = 0; i <= n; i++) {
        const far = i % 2 === 0,
          s = i * q;
        if (up) {
          const v = lo(m) + s,
            u = far ? u1 - g : u0 + g;
          C.push([u + (far ? -r : r), v]);
          touch.push([u, v]);
        } else {
          const u = u0 + s,
            f = far ? hi : lo,
            k = (f(u + 0.01) - f(u - 0.01)) / 0.02,
            v = f(u) + (far ? -g : g);
          C.push([u, v + (far ? -1 : 1) * r * Math.hypot(1, k)]);
          touch.push([u, v]);
        }
      }
      const pts = [],
        sweep = (c, a, b, w) => {
          let t = (Math.atan2(b[1] - c[1], b[0] - c[0]) - Math.atan2(a[1] - c[1], a[0] - c[0])) * w;
          while (t < 0) t += 2 * Math.PI;
          return w * Math.tan(t / 4);
        };
      let from = touch[0]; // each loop turns the other way than the one before; the straight parts touch both
      for (let i = 0; i <= n; i++) {
        const w = (i % 2 ? 1 : -1) * (up ? -1 : 1),
          c = C[i];
        let to = touch[n],
          next;
        if (i < n) {
          const e = C[i + 1],
            D = Math.hypot(e[0] - c[0], e[1] - c[1]),
            a = Math.atan2(e[1] - c[1], e[0] - c[0]) - w * Math.acos(Math.min(1, (2 * r) / D)),
            k = [Math.cos(a) * r, Math.sin(a) * r];
          to = [c[0] + k[0], c[1] + k[1]];
          next = [e[0] - k[0], e[1] - k[1]];
        }
        pts.push([...from, sweep(c, from, to, w)], to);
        from = next;
      }
      put({ t: 'line', layer: 'hatch', pts: pts.map(P) });
    },
    brk(a, b) {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]),
        u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L],
        w = 0.09 * F,
        p = (s, t) => [a[0] + u[0] * s - u[1] * t, a[1] + u[1] * s + u[0] * t],
        m = L / 2,
        e = 0.07 * F;
      put({
        t: 'line',
        layer: 'light',
        pts: [
          p(-e, 0),
          p(m - w / 2, 0),
          p(m - w / 6, w),
          p(m + w / 6, -w),
          p(m + w / 2, 0),
          p(L + e, 0),
        ].map(P),
      });
    }, // the drawing stops here, the thing goes on
    screw(a, b, r = 0.08, head = 0.17) {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]),
        u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L],
        p = (s, t) => [a[0] + u[0] * s - u[1] * t, a[1] + u[1] * s + u[0] * t];
      d.part(
        [
          p(0, head),
          p(head * 0.8, r),
          p(L - 2.5 * r, r),
          p(L, 0),
          p(L - 2.5 * r, -r),
          p(head * 0.8, -r),
          p(0, -head),
        ],
        'metal',
        { pen: 'thin' },
      );
    }, // countersunk, from a to its tip b
    dim(a, b, /** @type {any} */ { dir, off = 0.3, text, out, gap = 0.12 } = {}) {
      const A = P(a),
        B = P(b),
        v = (dir || (Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0]) ? 'v' : 'h')) === 'v',
        k = v ? 1 : 0,
        far = off < 0 ? Math.min(A[1 - k], B[1 - k]) : Math.max(A[1 - k], B[1 - k]),
        line = far + off * F,
        len = Math.abs(B[k] - A[k]),
        s = text || inches(len),
        w = textWide(s, TXT) * F,
        narrow = out || w + 0.06 * F > len,
        lo = Math.min(A[k], B[k]),
        hi = Math.max(A[k], B[k]),
        mid = !narrow ? (lo + hi) / 2 : out === -1 ? lo - w / 2 - gap * F : hi + w / 2 + gap * F;
      put({
        t: 'dim',
        layer: 'dims',
        a: A.slice(0, 2),
        b: B.slice(0, 2),
        v,
        line,
        text: s,
        own: text,
        mid,
        narrow,
        w,
      });
    }, // off = how far away the line stands, in inches on paper; negative = below or left. out: 1 | -1 = the number goes beyond that end
    note(text, to, side = 'r', more = {}) {
      if (text.length > 42)
        problems.push(
          `the note "${text}" is too long: name the thing, let the drawing or a dimension say the rest, and put questions under resolve`,
        );
      notes[side].push({ text: caps(text), to: to ? P(to) : null, ...more });
    }, // side: 'l' | 'r' = in that column, 't' = in a row above (order by where they point)
    arrow(...pts) {
      put({ t: 'leader', layer: 'notes', pts: pts.map(p => P(p).slice(0, 2)) });
    }, // an arrow by hand, its tip first, for a label that stands in the drawing
    label(text, p, /** @type {any} */ { h = TXT, align = 'c', bold } = {}) {
      const [x, y] = P(p);
      text = caps(text);
      put({
        t: 'text',
        layer: 'notes',
        at: [x, y + (h * F) / 2],
        h: h * F,
        lines: [text],
        align,
        bold,
        w: textWide(text, h) * F,
      });
    }, // free text, centered on p
  };
  D.draw(d);
  // notes: each as near the height of its spot as the others allow
  for (const side of ['l', 'r']) {
    const w = cols[side === 'l' ? 0 : 1],
      X = side === 'l' ? EDGE : W - EDGE - w,
      L = notes[side]
        .map(q => {
          const lines = wrap(q.text, w, TXT);
          return { ...q, lines, h: ((lines.length - 1) * LEAD + 1) * TXT };
        })
        .sort((a, b) => b.to[1] - a.to[1] || a.to[0] - b.to[0]);
    if (!L.length) continue;
    const hi = H - EDGE,
      lo = low,
      all = L.reduce((s, q) => s + q.h + GAP, -GAP);
    if (all > hi - lo)
      problems.push(
        `the notes on the ${side === 'l' ? 'left' : 'right'} do not fit, by ${(all - hi + lo).toFixed(2)}"`,
      );
    let y = hi;
    for (const q of L) {
      q.y = Math.min(y, q.to[1] / F + TXT / 2);
      y = q.y - q.h - GAP;
    }
    let b = lo;
    for (const q of [...L].reverse()) {
      if (q.y - q.h < b) q.y = b + q.h;
      b = q.y + GAP;
    }
    for (const q of L) {
      const right = side === 'r',
        wide = Math.max(...q.lines.map(l => textWide(l, TXT))),
        x = right ? X : X + w - wide,
        y0 = q.y - TXT / 2;
      put({
        t: 'text',
        layer: 'notes',
        at: at(x, q.y),
        h: TXT * F,
        lines: q.lines,
        align: 'l',
        w: wide * F,
      });
      const a = right ? x - 0.05 : x + textWide(q.lines[0], TXT) + 0.05,
        e = right ? X - 0.16 : X + w + 0.16;
      put({ t: 'leader', layer: 'notes', pts: [q.to.slice(0, 2), at(e, y0), at(a, y0)] });
    }
  }
  if (notes.t.length) {
    const L = notes.t.sort((a, b) => a.to[0] - b.to[0]),
      n = L.length,
      gap = 0.22,
      w = Math.min(D.noteWide || 1.5, (W - 2 * EDGE - gap * (n - 1)) / n),
      xs = [];
    L.forEach((q, i) => xs.push(Math.max(i ? xs[i - 1] + w + gap : EDGE, q.to[0] / F - w * 0.35)));
    for (let i = n - 1, r = W - EDGE; i >= 0; i--) {
      xs[i] = Math.min(xs[i], r - w);
      r = xs[i] - gap;
    }
    L.forEach((q, i) => {
      const lines = wrap(q.text, w, TXT),
        x = xs[i],
        y = H - EDGE,
        end = y - ((lines.length - 1) * LEAD + 1) * TXT - 0.07;
      put({
        t: 'text',
        layer: 'notes',
        at: at(x, y),
        h: TXT * F,
        lines,
        align: 'l',
        w: Math.max(...lines.map(l => textWide(l, TXT))) * F,
      });
      const lx = Math.min(x + w - 0.15, Math.max(x + 0.1, q.to[0] / F));
      put({ t: 'leader', layer: 'notes', pts: [q.to.slice(0, 2), at(lx, end - 0.1), at(lx, end)] });
    });
  }
  // the title, set to the right with the number at the end, as the cells are counted from the right (user): number, name, scale, what one looks at. It and the cell's edge belong to the paper (`paper`): in the DXF they stand in paper space only (user)
  const y = STRIP / 2,
    th = 0.13,
    R = W - EDGE - 0.24,
    own = e => put({ ...e, paper: true }),
    name = caps(D.name),
    sub = caps(
      [SCALES[F] ? (F === 1 ? 'Full size' : `Scale ${SCALES[F]}`) : `1 : ${F}`, D.view]
        .filter(Boolean)
        .join('.  '),
    );
  own({ t: 'line', layer: 'title', pts: [at(EDGE, y), at(R - 0.24, y)] });
  own({ t: 'circle', layer: 'title', c: at(R, y), r: 0.24 * F });
  own({
    t: 'text',
    layer: 'title',
    at: at(R, y + 0.08),
    h: 0.16 * F,
    lines: [String(D.no)],
    align: 'c',
    bold: true,
    w: textWide(String(D.no), 0.16) * F,
  });
  own({
    t: 'text',
    layer: 'title',
    at: at(R - 0.33, y + 0.06 + th),
    h: th * F,
    lines: [name],
    align: 'r',
    bold: true,
    w: textWide(name, th) * 1.08 * F,
  });
  own({
    t: 'text',
    layer: 'title',
    at: at(R - 0.33, y - 0.07),
    h: TXT * F,
    lines: [sub],
    align: 'r',
    w: textWide(sub, TXT) * F,
  });
  own({ t: 'line', layer: 'cell', closed: true, pts: [at(0, 0), at(W, 0), at(W, H), at(0, H)] });
  for (const e of E) {
    const back = { c: 0.5, r: 1 }[e.align] || 0,
      b =
        e.t === 'text'
          ? [
              e.at[0] - e.w * back,
              e.at[1] - e.h * ((e.lines.length - 1) * LEAD + 1),
              e.at[0] + e.w * (1 - back),
              e.at[1],
            ]
          : e.t === 'line'
            ? [
                Math.min(...e.pts.map(p => p[0])),
                Math.min(...e.pts.map(p => p[1])),
                Math.max(...e.pts.map(p => p[0])),
                Math.max(...e.pts.map(p => p[1])),
              ]
            : null;
    if (b && (b[0] < -0.01 || b[1] < -0.01 || b[2] > W * F + 0.01 || b[3] > H * F + 0.01))
      problems.push(
        `${e.t === 'text' ? `the text "${e.lines[0]}"` : 'a line'} runs out of the cell`,
      );
  }
  // texts must stand clear of the drawing's lines, of the leaders and of each other
  const rects = E.flatMap(e => {
      if (e.t === 'dim') {
        const m = e.line - (0.04 + TXT / 2) * F * (e.v ? 1 : -1),
          a = e.w / 2,
          h = (TXT * F) / 2;
        return [
          {
            e,
            name: e.text,
            r: e.v ? [m - h, e.mid - a, m + h, e.mid + a] : [e.mid - a, m - h, e.mid + a, m + h],
          },
        ];
      }
      if (e.t !== 'text') return [];
      return e.lines.map((l, i) => {
        const w = textWide(l, e.h / F) * F,
          x = e.at[0] - w * ({ c: 0.5, r: 1 }[e.align] || 0),
          y = e.at[1] - e.h * i * LEAD;
        return { e, name: l, r: [x, y - e.h, x + w, y] };
      });
    }),
    told = new Set();
  const cross = (a, b, /** @type {number[]} */ [x0, y0, x1, y1]) => {
    let lo = 0,
      hi = 1;
    for (const [p, q, m, n] of [
      [a[0], b[0], x0, x1],
      [a[1], b[1], y0, y1],
    ]) {
      if (Math.abs(q - p) < 1e-9) {
        if (p <= m || p >= n) return false;
        continue;
      }
      const s = (m - p) / (q - p),
        t = (n - p) / (q - p);
      lo = Math.max(lo, Math.min(s, t));
      hi = Math.min(hi, Math.max(s, t));
    }
    return lo < hi;
  };
  for (const { e, name, r } of rects) {
    const hit =
      E.find(
        o =>
          o !== e &&
          (o.t === 'line' || o.t === 'leader') &&
          o.layer !== 'hatch' &&
          o.pts.some((p, i) => {
            const q = o.pts[i + 1] || (o.closed ? o.pts[0] : null);
            return q && cross(p, q, r);
          }),
      ) ||
      rects.find(o => o.e !== e && o.r[0] < r[2] && o.r[2] > r[0] && o.r[1] < r[3] && o.r[3] > r[1])
        ?.e;
    if (hit && !told.has(e)) {
      told.add(e);
      problems.push(
        `"${name}" stands on ${hit.t === 'line' ? 'a line of the drawing' : hit.t === 'leader' ? 'the line of a note' : 'another text'}`,
      );
    }
  }
  // a hatch leaves out the numbers and texts that stand inside it
  for (const e of E)
    if (e.t === 'hatch' && e.lines) {
      const L = e.loops[0],
        inside = p => {
          let c = false;
          L.forEach((a, i) => {
            const b = L[(i + 1) % L.length];
            if (
              a[1] > p[1] !== b[1] > p[1] &&
              p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]
            )
              c = !c;
          });
          return c;
        };
      for (const { r } of rects) {
        const g = 0.025 * F,
          q = [r[0] - g, r[1] - g, r[2] + g, r[3] + g],
          C = [
            [q[0], q[1]],
            [q[2], q[1]],
            [q[2], q[3]],
            [q[0], q[3]],
          ];
        if (C.every(inside) && !L.some((p, i) => cross(p, L[(i + 1) % L.length], q)))
          e.loops = [...e.loops, C];
      }
    }
  return { ...D, resolve: D.resolve || [], F, W, H, cells: [cx, cy], E, off: o, problems };
}

// the number of the next detail: that of the cell its title stands in (its lowest one on the right). Cells count from the bottom right going up, then the next column to the left, so a number is always at the same place on every sheet, and the other cells of a larger detail, and empty ones, leave theirs out (user). Each sheet starts at 1; `ref` = number and sheet, as 10/A7.0, tells details of several sheets apart
export function numberAt(list, cells = [1, 1]) {
  const D = { cells },
    P = pages([...list, D]);
  for (const [i, p] of P.entries())
    for (const c of p.cells)
      if (c.D === D) {
        const no =
          (SHEET.cols - c.col - cells[0]) * SHEET.rows + (SHEET.rows - c.row - cells[1]) + 1;
        return { no, ref: `${no}/A7.${i}` };
      }
  return { no: list.length + 1, ref: `${list.length + 1}/-` };
}
// the details laid out on whole pages, sheets A7.0, A7.1, ... (user), of 5 x 4 cells, in their order, each in the first free place it fits: [{ id, name, cells: [{ D, col, row }] }], row 0 = the top one. From the bottom right going up, then the next column to the left; tall ones only in full steps of their height, so that they line up side by side instead of staggered (user)
export function pages(list = []) {
  const P = [];
  for (const D of list) {
    const [w, h] = D.cells;
    if (w > SHEET.cols || h > SHEET.rows) continue;
    for (let n = 0; ; n++) {
      const p = (P[n] ||= { used: new Set(), cells: [] });
      let spot = null;
      for (let col = SHEET.cols - w; col >= 0 && !spot; col--)
        for (let row = SHEET.rows - h; row >= 0 && !spot; row -= h) {
          const K = Array.from(
            { length: w * h },
            (_, i) => `${col + (i % w)},${row + Math.floor(i / w)}`,
          );
          if (K.every(k => !p.used.has(k))) spot = { col, row, K };
        }
      if (spot) {
        for (const k of spot.K) p.used.add(k);
        p.cells.push({ D, col: spot.col, row: spot.row });
        break;
      }
    }
  }
  return P.map((p, i) => ({ id: `A7.${i}`, name: 'Details', cells: p.cells }));
}
