// Construction details (kit/detail.js) as a picture for the page and as a DXF file for AutoCAD. Both come from the same list of lines, hatches, dimensions and notes. Runs without a browser too.
import { CELL, LAYERS, LEAD, SHEET, STRIP, TXT, textWide } from '../kit/detail.js';
const n = v => +v.toFixed(2),
  esc = s =>
    String(s ?? '').replace(
      /[&<>"]/g,
      c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
    );
const arc = (a, b, k) => {
  const c = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return (c * (1 + k * k)) / (4 * Math.abs(k));
}; // radius of the arc from a to b with bulge k
// an outline with its arcs as short straight pieces, for hatching
const flat = pts =>
  pts.flatMap((p, i) => {
    const k = p[2];
    if (!k) return [p];
    const q = pts[(i + 1) % pts.length],
      t = 4 * Math.atan(k),
      m = 12,
      r = arc(p, q, k),
      h = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2],
      L = Math.hypot(q[0] - p[0], q[1] - p[1]),
      d = r * Math.cos(t / 2) * Math.sign(k),
      c = [h[0] - ((q[1] - p[1]) / L) * d, h[1] + ((q[0] - p[0]) / L) * d],
      a = Math.atan2(p[1] - c[1], p[0] - c[0]);
    return Array.from({ length: m }, (_, j) => [
      c[0] + r * Math.cos(a + (t * j) / m),
      c[1] + r * Math.sin(a + (t * j) / m),
    ]);
  });
// the lines of a hatch inside its outline, dashes counted from the pattern's start as AutoCAD does
function strokes(h) {
  const loops = h.loops.map(flat),
    out = [];
  for (const g of h.lines) {
    /* some families step backwards, as in AR-CONC: the same lines counted the other way */ const turn =
        (g.a * Math.PI) / 180,
      f =
        g.off[1] * Math.cos(turn) - g.off[0] * Math.sin(turn) < 0
          ? { ...g, off: g.off.map(x => -x) }
          : g,
      r = (f.a * Math.PI) / 180,
      u = [Math.cos(r), Math.sin(r)],
      v = [-u[1], u[0]],
      gap = f.off[0] * v[0] + f.off[1] * v[1],
      dot = (a, b) => a[0] * b[0] + a[1] * b[1],
      b0 = dot(f.base, v),
      all = loops.flat().map(p => dot(p, v));
    for (let k = Math.ceil((Math.min(...all) - b0) / gap); k * gap + b0 <= Math.max(...all); k++) {
      const y = k * gap + b0 + 1e-7,
        X = [];
      for (const l of loops)
        for (let i = 0; i < l.length; i++) {
          const p = l[i],
            q = l[(i + 1) % l.length],
            a = dot(p, v),
            b = dot(q, v);
          if (a > y !== b > y) X.push(dot(p, u) + ((y - a) / (b - a)) * (dot(q, u) - dot(p, u)));
        }
      X.sort((a, b) => a - b);
      const start = dot(f.base, u) + k * dot(f.off, u),
        at = s => [u[0] * s + v[0] * y, u[1] * s + v[1] * y];
      for (let i = 0; i + 1 < X.length; i += 2) {
        if (!f.dash.length) {
          out.push([at(X[i]), at(X[i + 1])]);
          continue;
        }
        const P = f.dash.reduce((s, d) => s + Math.abs(d), 0);
        for (let s = start + Math.floor((X[i] - start) / P) * P; s < X[i + 1]; s += P) {
          let e = s;
          for (const d of f.dash) {
            if (d >= 0) {
              const a = Math.max(e, X[i]),
                b = Math.min(e + (d || h.dot), X[i + 1]);
              if (b > a) out.push([at(a), at(b)]);
            }
            e += Math.abs(d);
          }
        }
      }
    }
  }
  return out;
}
// a dimension as lines, two ticks and a number; k = 1 for an upright one
function parts(e, F) {
  const k = e.v ? 1 : 0,
    P = (s, t) => (k ? [t, s] : [s, t]),
    A = e.a[k],
    B = e.b[k],
    lo = Math.min(A, B),
    hi = Math.max(A, B),
    t = 0.045 * F,
    x = 0.06 * F,
    L = [],
    ext = p => {
      const g = p[1 - k],
        s = Math.sign(e.line - g) || 1;
      if (Math.abs(e.line - g) > x) L.push([P(p[k], g + s * x), P(p[k], e.line + s * x)]);
    };
  ext(e.a);
  ext(e.b);
  const end = e.mid > hi ? e.mid + e.w / 2 : hi + (e.narrow ? 0.1 * F : 0),
    beg = e.mid < lo ? e.mid - e.w / 2 : lo - (e.narrow ? 0.1 * F : 0);
  L.push([P(beg, e.line), P(end, e.line)]);
  return {
    lines: L,
    ticks: [lo, hi].map(s =>
      k
        ? [
            [e.line + t, s - t],
            [e.line - t, s + t],
          ]
        : [
            [s - t, e.line - t],
            [s + t, e.line + t],
          ],
    ),
    text: k ? [e.line - (0.04 + TXT / 2) * F, e.mid] : [e.mid, e.line + (0.04 + TXT / 2) * F],
  };
}

// ---------- the picture: 96 pixels to an inch of paper
export const DETAIL_CSS = `.detail { box-sizing: content-box; background: #fff; color: #1c211e; width: fit-content; } .detail svg { display: block; overflow: visible; } .detail text { font-family: Arial, Helvetica, sans-serif; fill: #101412; } .detail .l { fill: none; stroke: #101412; stroke-linejoin: round; stroke-linecap: butt; } .detail .m { stroke: #1d5f86; } .detail .h { stroke: #6f7974; } .detail .c { stroke: #cfd5d1; }
@media screen { .detail { box-shadow: 0 2px 16px #0003; } } @media print { .detail { break-after: page; break-inside: avoid; margin: .5in auto; } .detail.page { margin: 0; } .detail { print-color-adjust: exact; -webkit-print-color-adjust: exact; } }`;
const svg = (W, H, name, body) =>
  `<svg width="${n(W * 96)}" height="${n(H * 96)}" viewBox="0 0 ${n(W * 96)} ${n(H * 96)}" role="img" aria-label="${esc(name)}">${body}</svg>`;
export const picture = D =>
  `<article class="detail" data-sheet="D${D.ref}">${svg(D.W, D.H, D.name, marks(D))}</article>`;
function marks(D) {
  const R = 96 / D.F,
    X = v => n(v * R),
    Y = v => n((D.H * D.F - v) * R),
    at = p => `${X(p[0])} ${Y(p[1])}`,
    wide = l => n(Math.max(0.45, (LAYERS[l].lw / 100 / 25.4) * 96)),
    kind = l => `l${l === 'membrane' ? ' m' : l === 'hatch' ? ' h' : l === 'cell' ? ' c' : ''}`,
    dash = l =>
      LAYERS[l].dash
        ? ` stroke-dasharray="${LAYERS[l].dash.map(v => n(Math.abs(v) * 96)).join(' ')}"`
        : '';
  const path = (pts, closed) =>
    pts
      .map((p, i) => {
        if (!i) return `M${at(p)}`;
        const a = pts[i - 1];
        return a[2]
          ? `A${n(arc(a, p, a[2]) * R)} ${n(arc(a, p, a[2]) * R)} 0 ${Math.abs(a[2]) > 1 ? 1 : 0} ${a[2] > 0 ? 0 : 1} ${at(p)}`
          : `L${at(p)}`;
      })
      .join('') +
    (closed
      ? (() => {
          const a = pts.at(-1),
            p = pts[0];
          return a[2]
            ? `A${n(arc(a, p, a[2]) * R)} ${n(arc(a, p, a[2]) * R)} 0 0 ${a[2] > 0 ? 0 : 1} ${at(p)}Z`
            : 'Z';
        })()
      : '');
  const text = (x, y, s, h, more = '') =>
      `<text x="${x}" y="${y}" font-size="${n((h * R) / 0.716)}" ${more}>${esc(s)}</text>`,
    seg = L => L.map(([a, b]) => `M${at(a)}L${at(b)}`).join('');
  const draw = e => {
    const pen = `class="${kind(e.layer)}" stroke-width="${wide(e.layer)}"${dash(e.layer)}`;
    if (e.t === 'line') return `<path d="${path(e.pts, e.closed)}" ${pen}/>`;
    if (e.t === 'circle')
      return `<circle cx="${X(e.c[0])}" cy="${Y(e.c[1])}" r="${n(e.r * R)}" ${pen}/>`;
    if (e.t === 'hatch')
      return e.solid
        ? `<path d="${e.loops.map(l => path(l, true)).join('')}" fill="${e.solid}" fill-rule="evenodd"/>`
        : `<path d="${seg(strokes({ ...e, dot: 0.006 * D.F }))}" ${pen}/>`;
    if (e.t === 'text')
      return e.lines
        .map((l, i) =>
          text(
            X(e.at[0]),
            Y(e.at[1] - e.h * (1 + i * LEAD)),
            l,
            e.h,
            `${e.align === 'c' ? 'text-anchor="middle"' : e.align === 'r' ? 'text-anchor="end"' : ''}${e.bold ? ' font-weight="700"' : ''}`,
          ),
        )
        .join('');
    if (e.t === 'leader') {
      const [a, b] = e.pts,
        L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
        u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L],
        s = 0.09 * D.F,
        w = s / 6;
      return `<path d="${path(e.pts)}" ${pen}/><path d="M${at(a)}L${at([a[0] + u[0] * s - u[1] * w, a[1] + u[1] * s + u[0] * w])}L${at([a[0] + u[0] * s + u[1] * w, a[1] + u[1] * s - u[0] * w])}Z" fill="#101412"/>`;
    }
    if (e.t === 'dim') {
      const p = parts(e, D.F),
        [x, y] = p.text,
        h = TXT * D.F;
      return `<path d="${seg(p.lines)}" ${pen}/><path d="${seg(p.ticks)}" class="l" stroke-width="1.5"/>${e.v ? text(0, 0, e.text, h, `text-anchor="middle" transform="translate(${X(x + h / 2)} ${Y(y)}) rotate(-90)"`) : text(X(x), Y(y - h / 2), e.text, h, 'text-anchor="middle"')}`;
    }
    return '';
  };
  return D.E.map(draw).join('');
}

// ---------- a whole page, 36 x 24 inches: the details in their cells and a strip with the title on the right
const place = c => [
  SHEET.left + c.col * CELL.w,
  SHEET.bottom + (SHEET.rows - c.row) * CELL.h - c.D.H,
]; // lower left corner of a detail on the paper
// frame and title strip in inches of paper, as the same kinds of pieces a detail is made of
function frame(p, o) {
  const x0 = SHEET.left,
    x1 = x0 + SHEET.cols * CELL.w,
    x2 = SHEET.w - 0.5,
    y0 = SHEET.bottom,
    y1 = y0 + SHEET.rows * CELL.h,
    E = [],
    line = (...pts) => E.push({ t: 'line', layer: 'title', pts, closed: pts.length > 2 }),
    text = (s, x, y, h, bold) => {
      const l = String(s || '').toUpperCase();
      if (l)
        E.push({
          t: 'text',
          layer: 'title',
          at: [x, y],
          h: Math.min(h, (h * (x2 - x - 0.15)) / (textWide(l, h) * 1.1)),
          lines: [l],
          align: 'l',
          bold,
          w: textWide(l, h),
        });
    };
  line([x0, y0], [x2, y0], [x2, y1], [x0, y1]);
  line([x1, y0], [x1, y1]);
  line([x1, y0 + 3.1], [x2, y0 + 3.1]);
  text(o.title, x1 + 0.2, y0 + 2.85, 0.14, true);
  text(p.name, x1 + 0.2, y0 + 2.45, 0.3, true);
  text(p.id, x1 + 0.2, y0 + 0.75, 0.5, true);
  [
    ['Scale', 'As noted'],
    ['Date', o.date],
    ['Status', 'Draft, not for permit'],
  ].forEach(([a, b], i) => {
    text(a, x1 + 0.2, y0 + 1.75 - i * 0.22, TXT);
    text(b, x1 + 0.95, y0 + 1.75 - i * 0.22, TXT);
  });
  return E;
}
const paperOf = E => ({ F: 1, W: SHEET.w, H: SHEET.h, E });
export const pagePicture = (p, o = {}) =>
  `<article class="detail page" data-sheet="${p.id}">${svg(
    SHEET.w,
    SHEET.h,
    p.name,
    marks(paperOf(frame(p, o))) +
      p.cells
        .map(c => {
          const [x, y] = place(c);
          return `<g transform="translate(${n(x * 96)} ${n((SHEET.h - y - c.D.H) * 96)})">${marks(c.D)}</g>`;
        })
        .join(''),
  )}</article>`;

// ---------- the DXF file (AutoCAD 2000 format, which every later version and nearly every other CAD program opens). One unit = one inch, everything at real size; texts and dimensions are sized for the detail's scale.
// dxf({ page, title, date }) = a whole page: model space is a grid of very large cells (GRID; user: 42' or so), laid out like the page. Each detail stands right in the lower right corner of its cell, in a border that shows how far its window on the paper reaches, so one knows where to draw (user); the number and name of the cell stand in big letters at its top right. dxf({ D }) = one detail, alone in model space.
// Either way the paper (a layout) has a window at the right scale onto each detail, with its number, name and scale written under it on the paper
const GRID = 42 * 12,
  PAPERS = {
    page: { w: SHEET.w, h: SHEET.h, media: 'ARCH_full_bleed_D_(36.00_x_24.00_Inches)' },
    one: { w: 17, h: 11, media: 'ANSI_full_bleed_B_(17.00_x_11.00_Inches)' },
  };
export function dxf({ page, D: one, title, date }) {
  const list = page ? page.cells.map(c => c.D) : [one],
    sheet = page ? PAPERS.page : PAPERS.one,
    big = Object.fromEntries(
      page?.cells.map(c => [
        c.D.no,
        {
          x: c.col * GRID,
          y: (SHEET.rows - c.row - c.D.cells[1]) * GRID,
          w: c.D.cells[0] * GRID,
          h: c.D.cells[1] * GRID,
        },
      ]) || [],
    );
  const move = new Map(
      list.map(D => {
        const b = big[D.no];
        return [D, b ? [b.x + b.w - D.W * D.F, b.y - STRIP * D.F] : [0, -STRIP * D.F]];
      }),
    ),
    spot = new Map(
      page
        ? page.cells.map(c => [c.D, place(c)])
        : [[one, [(sheet.w - one.W) / 2, (sheet.h - one.H) / 2]]],
    ),
    all = page ? [SHEET.cols * GRID, SHEET.rows * GRID] : [one.W * one.F, (one.H - STRIP) * one.F];
  let last = 0x100;
  const out = [],
    h = () => (last++).toString(16).toUpperCase(),
    g = (...a) => {
      for (let i = 0; i < a.length; i += 2) out.push(a[i], a[i + 1]);
    },
    r = v => {
      const s = (+v.toFixed(8)).toString();
      return /[.e]/.test(s) ? s : `${s}.0`;
    },
    uni = s =>
      String(s).replace(
        /[^\x20-\x7e]/g,
        c => `\\U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`,
      ),
    mt = s =>
      uni(
        String(s)
          .replace(/[\\{}]/g, c => `\\${c}`)
          .replace(/\u00a0/g, ' '),
      ),
    sec = (name, f) => {
      g(0, 'SECTION', 2, name);
      f();
      g(0, 'ENDSEC');
    };
  const MODEL = '17',
    PAPER = '1B',
    PLOT = '13',
    TEXT = h(),
    BOLD = h(),
    dims = [],
    used = [...new Set(list.map(d => d.F))].map(F => ({ F, id: h(), name: `DETAIL-${F}` })),
    style = F => used.find(u => u.F === F),
    LT = { hidden: h(), membrane: h() };
  const ent = (type, layer, owner, ...more) =>
      g(
        0,
        type,
        5,
        h(),
        330,
        owner,
        100,
        'AcDbEntity',
        ...(owner === PAPER ? [67, 1] : []),
        8,
        layer,
        ...more,
      ),
    nameOf = l => LAYERS[l].name;
  const mtext = (layer, owner, at, height, width, attach, s, st = TEXT, turn) => {
    ent(
      'MTEXT',
      layer,
      owner,
      100,
      'AcDbMText',
      10,
      r(at[0]),
      20,
      r(at[1]),
      30,
      '0.0',
      40,
      r(height),
      41,
      r(width),
      71,
      attach,
      72,
      1,
    );
    let t = s;
    while (t.length > 250) {
      g(3, t.slice(0, 250));
      t = t.slice(250);
    }
    g(1, t, 7, st === BOLD ? 'NOTES-BOLD' : 'NOTES');
    if (turn) g(11, '0.0', 21, '1.0', 31, '0.0');
    g(73, 1, 44, '1.0');
  };
  const line = (layer, owner, a, b) =>
    ent(
      'LINE',
      layer,
      owner,
      100,
      'AcDbLine',
      10,
      r(a[0]),
      20,
      r(a[1]),
      30,
      '0.0',
      11,
      r(b[0]),
      21,
      r(b[1]),
      31,
      '0.0',
    );
  const entity = (e, D, [dx, dy], owner = MODEL) => {
    const P = p => [p[0] + dx, p[1] + dy, p[2] || 0],
      L = nameOf(e.layer);
    if (e.t === 'line') {
      ent(
        'LWPOLYLINE',
        L,
        owner,
        ...(LAYERS[e.layer].dash ? [48, r(D.F)] : []),
        100,
        'AcDbPolyline',
        90,
        e.pts.length,
        70,
        e.closed ? 1 : 0,
        43,
        '0.0',
      );
      for (const p of e.pts.map(P)) g(10, r(p[0]), 20, r(p[1]), 42, r(p[2]));
    }
    if (e.t === 'circle')
      ent(
        'CIRCLE',
        L,
        owner,
        100,
        'AcDbCircle',
        10,
        r(e.c[0] + dx),
        20,
        r(e.c[1] + dy),
        30,
        '0.0',
        40,
        r(e.r),
      );
    if (e.t === 'text')
      mtext(
        L,
        owner,
        P(e.at),
        e.h,
        e.w * 1.12 + e.h,
        { c: 2, r: 3 }[e.align] || 1,
        e.lines.map(mt).join('\\P'),
        e.bold ? BOLD : TEXT,
      );
    if (e.t === 'leader') {
      ent(
        'LEADER',
        L,
        owner,
        100,
        'AcDbLeader',
        3,
        style(D.F).name,
        71,
        1,
        72,
        0,
        73,
        3,
        74,
        0,
        75,
        0,
        76,
        e.pts.length,
      );
      for (const p of e.pts.map(P)) g(10, r(p[0]), 20, r(p[1]), 30, '0.0');
    }
    if (e.t === 'hatch') {
      ent(
        'HATCH',
        L,
        owner,
        100,
        'AcDbHatch',
        10,
        '0.0',
        20,
        '0.0',
        30,
        '0.0',
        210,
        '0.0',
        220,
        '0.0',
        230,
        '1.0',
        2,
        e.solid ? 'SOLID' : e.name,
        70,
        e.solid ? 1 : 0,
        71,
        0,
        91,
        e.loops.length,
      );
      e.loops.forEach((l, i) => {
        g(92, i ? 2 : 3, 72, 1, 73, 1, 93, l.length);
        for (const p of l.map(P)) g(10, r(p[0]), 20, r(p[1]), 42, r(p[2]));
        g(97, 0);
      });
      g(75, 0, 76, e.solid ? 1 : 2);
      if (!e.solid) {
        g(52, r(e.angle), 41, r(e.scale), 77, 0, 78, e.lines.length);
        for (const f of e.lines) {
          g(
            53,
            r(f.a),
            43,
            r(f.base[0] + dx),
            44,
            r(f.base[1] + dy),
            45,
            r(f.off[0]),
            46,
            r(f.off[1]),
            79,
            f.dash.length,
          );
          for (const d of f.dash) g(49, r(d));
        }
      }
      g(98, 0);
    }
    if (e.t === 'dim') {
      const q = dims.find(d => d.e === e),
        a = P(e.a),
        b = P(e.b),
        t = P(parts(e, D.F).text),
        at = e.v ? [e.line + dx, b[1]] : [b[0], e.line + dy];
      ent(
        'DIMENSION',
        L,
        owner,
        100,
        'AcDbDimension',
        2,
        q.name,
        10,
        r(at[0]),
        20,
        r(at[1]),
        30,
        '0.0',
        11,
        r(t[0]),
        21,
        r(t[1]),
        31,
        '0.0',
        70,
        160,
        71,
        5,
        1,
        e.own ? mt(e.own) : '<>',
        3,
        style(D.F).name,
        100,
        'AcDbAlignedDimension',
        13,
        r(a[0]),
        23,
        r(a[1]),
        33,
        '0.0',
        14,
        r(b[0]),
        24,
        r(b[1]),
        34,
        '0.0',
        50,
        e.v ? '90.0' : '0.0',
        100,
        'AcDbRotatedDimension',
      );
    }
  };
  let k = 0;
  for (const D of list)
    for (const e of D.E) if (e.t === 'dim') dims.push({ e, D, name: `*D${++k}`, id: h() });
  const table = (name, id, rows, more = () => {}) => {
      g(0, 'TABLE', 2, name, 5, id, 330, 0, 100, 'AcDbSymbolTable', 70, rows.length);
      more();
      for (const f of rows) f();
      g(0, 'ENDTAB');
    },
    rec =
      (type, table, name, id, cls, ...more) =>
      () =>
        g(
          0,
          type,
          type === 'DIMSTYLE' ? 105 : 5,
          id || h(),
          330,
          table,
          100,
          'AcDbSymbolTableRecord',
          100,
          cls,
          2,
          name,
          ...more,
        );
  const ltype = (name, id, about, pat) =>
    rec(
      'LTYPE',
      '2',
      name,
      id,
      'AcDbLinetypeTableRecord',
      70,
      0,
      3,
      about,
      72,
      65,
      73,
      pat.length,
      40,
      r(pat.reduce((s, v) => s + Math.abs(v), 0)),
      ...pat.flatMap(v => [49, r(v), 74, 0]),
    );
  sec('CLASSES', () => {
    for (const [a, b] of [
      ['ACDBDICTIONARYWDFLT', 'AcDbDictionaryWithDefault'],
      ['ACDBPLACEHOLDER', 'AcDbPlaceHolder'],
      ['LAYOUT', 'AcDbLayout'],
    ])
      g(0, 'CLASS', 1, a, 2, b, 3, 'ObjectDBX Classes', 90, 0, 280, 0, 281, 0);
  });
  sec('TABLES', () => {
    table('VPORT', '8', [
      rec(
        'VPORT',
        '8',
        '*Active',
        null,
        'AcDbViewportTableRecord',
        70,
        0,
        10,
        '0.0',
        20,
        '0.0',
        11,
        '1.0',
        21,
        '1.0',
        12,
        r(all[0] / 2),
        22,
        r(all[1] / 2),
        13,
        '0.0',
        23,
        '0.0',
        14,
        '0.5',
        24,
        '0.5',
        15,
        '0.5',
        25,
        '0.5',
        16,
        '0.0',
        26,
        '0.0',
        36,
        '1.0',
        17,
        '0.0',
        27,
        '0.0',
        37,
        '0.0',
        40,
        r(Math.max(all[1], all[0] / 1.6) * 1.08),
        41,
        '1.6',
        42,
        '50.0',
        43,
        '0.0',
        44,
        '0.0',
        50,
        '0.0',
        51,
        '0.0',
        71,
        0,
        72,
        1000,
        73,
        1,
        74,
        3,
        75,
        0,
        76,
        0,
        77,
        0,
        78,
        0,
      ),
    ]);
    table('LTYPE', '2', [
      ltype('ByBlock', null, '', []),
      ltype('ByLayer', null, '', []),
      ltype('Continuous', null, 'Solid line', []),
      ltype(
        'HIDDEN2',
        LT.hidden,
        'Hidden (.5x) _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _',
        LAYERS.hidden.dash,
      ),
      ltype('MEMBRANE', LT.membrane, 'Waterproofing ___ ___ ___', LAYERS.membrane.dash),
    ]);
    const lay = (name, aci, lw, lt = 'Continuous', noplot) =>
      rec(
        'LAYER',
        '1',
        name,
        null,
        'AcDbLayerTableRecord',
        70,
        0,
        62,
        aci,
        6,
        lt,
        ...(noplot ? [290, 0] : []),
        370,
        lw,
        390,
        PLOT,
      );
    table('LAYER', '1', [
      lay('0', 7, -3),
      lay('Defpoints', 7, -3, 'Continuous', true),
      ...Object.values(LAYERS).map(l => lay(l.name, l.aci, l.lw, l.type || 'Continuous', l.noplot)),
    ]);
    const st = (name, id, font) =>
      rec(
        'STYLE',
        '5',
        name,
        id,
        'AcDbTextStyleTableRecord',
        70,
        0,
        40,
        '0.0',
        41,
        '1.0',
        50,
        '0.0',
        71,
        0,
        42,
        r(TXT),
        3,
        font,
        4,
        '',
      );
    table('STYLE', '5', [
      st('Standard', null, 'arial.ttf'),
      st('NOTES', TEXT, 'arial.ttf'),
      st('NOTES-BOLD', BOLD, 'arialbd.ttf'),
    ]);
    table('VIEW', '7', []);
    table('UCS', '6', []);
    table('APPID', '3', [rec('APPID', '3', 'ACAD', null, 'AcDbRegAppTableRecord', 70, 0)]);
    const dim = (name, id, F) =>
      rec(
        'DIMSTYLE',
        '4',
        name,
        id,
        'AcDbDimStyleTableRecord',
        70,
        0,
        40,
        r(F),
        41,
        '0.09',
        42,
        '0.06',
        43,
        '0.38',
        44,
        '0.06',
        45,
        '0.0625',
        140,
        r(TXT),
        141,
        '0.09',
        142,
        '0.045',
        147,
        '0.04',
        73,
        0,
        74,
        0,
        77,
        1,
        78,
        3,
        172,
        1,
        271,
        4,
        276,
        2,
        277,
        4,
        279,
        2,
        340,
        TEXT,
      );
    table(
      'DIMSTYLE',
      '4',
      [dim('Standard', null, 1), ...used.map(u => dim(u.name, u.id, u.F))],
      () => g(100, 'AcDbDimStyleTable'),
    );
    const br = (name, id, layout) =>
      rec('BLOCK_RECORD', '9', name, id, 'AcDbBlockTableRecord', 340, layout);
    table('BLOCK_RECORD', '9', [
      br('*Model_Space', MODEL, '1A'),
      br('*Paper_Space', PAPER, '1E'),
      ...dims.map(d => br(d.name, d.id, '0')),
    ]);
  });
  sec('BLOCKS', () => {
    const block = (name, id, f, flag = 0) => {
      ent(
        'BLOCK',
        '0',
        id,
        100,
        'AcDbBlockBegin',
        2,
        name,
        70,
        flag,
        10,
        '0.0',
        20,
        '0.0',
        30,
        '0.0',
        3,
        name,
        1,
        '',
      );
      f?.();
      ent('ENDBLK', '0', id, 100, 'AcDbBlockEnd');
    };
    block('*Model_Space', MODEL);
    block('*Paper_Space', PAPER);
    for (const { e, D, name, id } of dims)
      block(
        name,
        id,
        () => {
          const p = parts(e, D.F),
            [dx, dy] = move.get(D),
            P = q => [q[0] + dx, q[1] + dy],
            L = LAYERS.dims.name;
          for (const [a, b] of [...p.lines, ...p.ticks]) line(L, id, P(a), P(b));
          mtext(L, id, P(p.text), TXT * D.F, 0, 5, mt(e.text), TEXT, e.v);
          for (const q of [e.a, e.b, e.v ? [e.line, e.b[1]] : [e.b[0], e.line]])
            ent(
              'POINT',
              'Defpoints',
              id,
              100,
              'AcDbPoint',
              10,
              r(q[0] + dx),
              20,
              r(q[1] + dy),
              30,
              '0.0',
            );
        },
        1,
      );
  });
  // the paper: `id` 1 is the paper itself, the others look at the details. `see` = lower left corner of what one sees in model space, F = real inches to one on paper
  const window = (id, x, y, w, h0, see, F) => {
    const H = h();
    g(
      0,
      'VIEWPORT',
      5,
      H,
      330,
      PAPER,
      100,
      'AcDbEntity',
      67,
      1,
      8,
      LAYERS.view.name,
      100,
      'AcDbViewport',
      10,
      r(x + w / 2),
      20,
      r(y + h0 / 2),
      30,
      '0.0',
      40,
      r(w),
      41,
      r(h0),
      68,
      id,
      69,
      id,
      12,
      r(see[0] + (w * F) / 2),
      22,
      r(see[1] + (h0 * F) / 2),
      13,
      '0.0',
      23,
      '0.0',
      14,
      '0.5',
      24,
      '0.5',
      15,
      '0.5',
      25,
      '0.5',
      16,
      '0.0',
      26,
      '0.0',
      36,
      '1.0',
      17,
      '0.0',
      27,
      '0.0',
      37,
      '0.0',
      42,
      '50.0',
      43,
      '0.0',
      44,
      '0.0',
      45,
      r(h0 * F),
      50,
      '0.0',
      51,
      '0.0',
      72,
      1000,
      90,
      id === 1 ? 32768 : 49152,
      1,
      '',
      281,
      0,
      71,
      1,
      74,
      0,
      110,
      '0.0',
      120,
      '0.0',
      130,
      '0.0',
      111,
      '1.0',
      121,
      '0.0',
      131,
      '0.0',
      112,
      '0.0',
      122,
      '1.0',
      132,
      '0.0',
      79,
      0,
      146,
      '0.0',
    );
    return H;
  };
  let first;
  sec('ENTITIES', () => {
    for (const D of list) {
      const E = D.E.filter(e => !e.paper);
      for (const e of [...E.filter(e => e.t === 'hatch'), ...E.filter(e => e.t !== 'hatch')])
        entity(e, D, move.get(D));
      const w = D.W * D.F,
        lo = STRIP * D.F,
        hi = D.H * D.F;
      entity(
        {
          t: 'line',
          layer: 'cell',
          closed: true,
          pts: [
            [0, lo],
            [w, lo],
            [w, hi],
            [0, hi],
          ],
        },
        D,
        move.get(D),
      );
    }
    if (page) {
      const taken = new Set(
          page.cells.flatMap(c =>
            Array.from(
              { length: c.D.cells[0] * c.D.cells[1] },
              (_, i) => `${c.col + (i % c.D.cells[0])},${c.row + Math.floor(i / c.D.cells[0])}`,
            ),
          ),
        ),
        box = b =>
          entity(
            {
              t: 'line',
              layer: 'cell',
              closed: true,
              pts: [
                [0, 0],
                [b.w, 0],
                [b.w, b.h],
                [0, b.h],
              ],
            },
            { F: 1 },
            [b.x, b.y],
          );
      for (let col = 0; col < SHEET.cols; col++)
        for (let row = 0; row < SHEET.rows; row++)
          if (!taken.has(`${col},${row}`))
            box({ x: col * GRID, y: (SHEET.rows - 1 - row) * GRID, w: GRID, h: GRID });
      for (const D of list) {
        const b = big[D.no],
          name = D.name.toUpperCase(),
          size = Math.min(30, (30 * (b.w - 60)) / (textWide(name, 30) * 1.1));
        box(b);
        for (const [t, y, hi] of [
          [String(D.no), 24, 54],
          [name, 108, size],
        ])
          entity(
            {
              t: 'text',
              layer: 'cell',
              at: [b.w - 24, b.h - y],
              h: hi,
              lines: [t],
              align: 'r',
              bold: true,
              w: textWide(t, hi),
            },
            { F: 1 },
            [b.x, b.y],
          );
      }
    }
    first = window(1, 0, 0, sheet.w, sheet.h, [0, 0], 1);
    list.forEach((D, i) => {
      const [x, y] = spot.get(D),
        m = move.get(D);
      window(i + 2, x, y + STRIP, D.W, D.H - STRIP, [m[0], m[1] + STRIP * D.F], D.F);
      const k = 1 / D.F,
        S = p => [p[0] * k, p[1] * k];
      for (const e of D.E)
        if (e.paper)
          entity(
            {
              ...e,
              ...(e.pts ? { pts: e.pts.map(S) } : {}),
              ...(e.c ? { c: S(e.c), r: e.r * k } : {}),
              ...(e.at ? { at: S(e.at), h: e.h * k, w: e.w * k } : {}),
            },
            { F: 1 },
            [x, y],
            PAPER,
          );
    });
    if (page) for (const e of frame(page, { title, date })) entity(e, { F: 1 }, [0, 0], PAPER);
  });
  sec('OBJECTS', () => {
    const tab = page ? page.id : `Detail ${one.no}`,
      dict = (id, owner, rows, type = 'DICTIONARY') => {
        g(0, type, 5, id, 330, owner, 100, 'AcDbDictionary', 281, 1);
        for (const [a, b] of rows) g(3, a, 350, b);
      };
    dict('A', '0', [
      ['ACAD_GROUP', 'C'],
      ['ACAD_LAYOUT', 'D'],
      ['ACAD_PLOTSTYLENAME', '12'],
    ]);
    dict('C', 'A', []);
    dict('D', 'A', [
      ['Model', '1A'],
      [tab, '1E'],
    ]);
    dict('12', 'A', [['Normal', PLOT]], 'ACDBDICTIONARYWDFLT');
    g(100, 'AcDbDictionaryWithDefault', 340, PLOT);
    g(0, 'ACDBPLACEHOLDER', 5, PLOT, 330, '12');
    for (const [id, name, i, rec] of [
      ['1A', 'Model', 0, MODEL],
      ['1E', tab, 1, PAPER],
    ])
      g(
        0,
        'LAYOUT',
        5,
        id,
        330,
        'D',
        100,
        'AcDbPlotSettings',
        1,
        '',
        2,
        i ? 'DWG To PDF.pc3' : 'none_device',
        4,
        i ? sheet.media : '',
        6,
        '',
        40,
        '0.0',
        41,
        '0.0',
        42,
        '0.0',
        43,
        '0.0',
        44,
        r(sheet.w * 25.4),
        45,
        r(sheet.h * 25.4),
        46,
        '0.0',
        47,
        '0.0',
        48,
        '0.0',
        49,
        '0.0',
        140,
        '0.0',
        141,
        '0.0',
        142,
        '1.0',
        143,
        '1.0',
        70,
        i ? 688 : 1712,
        72,
        0,
        73,
        0,
        74,
        5,
        7,
        '',
        75,
        16,
        76,
        0,
        77,
        2,
        78,
        300,
        147,
        '1.0',
        148,
        '0.0',
        149,
        '0.0',
        100,
        'AcDbLayout',
        1,
        name,
        70,
        0,
        71,
        i,
        10,
        '0.0',
        20,
        '0.0',
        11,
        r(sheet.w),
        21,
        r(sheet.h),
        12,
        '0.0',
        22,
        '0.0',
        32,
        '0.0',
        14,
        '1e+20',
        24,
        '1e+20',
        34,
        '1e+20',
        15,
        '-1e+20',
        25,
        '-1e+20',
        35,
        '-1e+20',
        146,
        '0.0',
        13,
        '0.0',
        23,
        '0.0',
        33,
        '0.0',
        16,
        '1.0',
        26,
        '0.0',
        36,
        '0.0',
        17,
        '0.0',
        27,
        '1.0',
        37,
        '0.0',
        76,
        1,
        330,
        rec,
        ...(i ? [331, first] : []),
      );
  });
  /** @type {any[]} */
  const head = ['0', 'SECTION', '2', 'HEADER'];
  for (const [a, ...b] of [
    ['$ACADVER', 1, 'AC1015'],
    ['$DWGCODEPAGE', 3, 'ANSI_1252'],
    ['$INSBASE', 10, '0.0', 20, '0.0', 30, '0.0'],
    ['$EXTMIN', 10, '0.0', 20, '0.0', 30, '0.0'],
    ['$EXTMAX', 10, r(all[0]), 20, r(all[1]), 30, '0.0'],
    ['$LTSCALE', 40, '1.0'],
    ['$TEXTSTYLE', 7, 'NOTES'],
    ['$CLAYER', 8, '0'],
    ['$DIMSTYLE', 2, used[0]?.name || 'Standard'],
    ['$LUNITS', 70, 4],
    ['$LUPREC', 70, 4],
    ['$HANDSEED', 5, last.toString(16).toUpperCase()],
    ['$INSUNITS', 70, 1],
    ['$MEASUREMENT', 70, 0],
    ['$PSLTSCALE', 70, 0],
    ['$PSTYLEMODE', 290, 1],
    ['$TILEMODE', 70, 1],
  ])
    head.push('9', a, ...b);
  head.push('0', 'ENDSEC');
  return [...head, ...out, '0', 'EOF', ''].join('\r\n');
}
export const detailFile = (D, page) =>
  `${D.ref.split('/')[1]} detail ${D.no} ${D.name}.dxf`.replace(/[\\/:*?"<>|]/g, '-');
