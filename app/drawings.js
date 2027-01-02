// Construction documents: the floor plan and the electrical sheets, drawn from the model each time, so they always match it. Each sheet is a page of 17 x 11 inches in HTML and SVG, the plans at 1/2" = 1'-0". It knows nothing of the viewer's page, so it also runs without a browser.
// What it draws: walls and furniture from the model's own shapes; lights from `circuit` and `fixture`; outlets and built-in things from `device`; the panel's list from `breaker` (all in kit/index.js)
import { wires, placeName, paddle } from './wiring.js';
import { kelvinOf } from '../kit/lamps.js';
const linear = c =>
  [1, 3, 5].map(i => {
    const v = parseInt(c.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
export const SHEETS = [
  { id: 'A1', name: 'Floor plan' },
  { id: 'E1', name: 'Lighting plan' },
  { id: 'E2', name: 'Lights' },
  { id: 'E3', name: 'Switches' },
  { id: 'E4', name: 'Power plan' },
  { id: 'E5', name: 'Outlets and panel' },
];
export const hasDrawings = M => !!M && (M.fixtures?.length > 0 || M.devices?.length > 0);
const IN = 96,
  FT = 48,
  CUT = 4,
  W = 13.35 * IN,
  H = 10.2 * IN; // CSS pixels in an inch, in a foot of the house; height of the cut through the walls above the floor; size of the plan on the sheet
const esc = s =>
    String(s ?? '').replace(
      /[&<>"]/g,
      c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
    ),
  n = v => +v.toFixed(2);
const ftin = v => {
  const s = v < 0 ? '-' : '',
    q = Math.round(Math.abs(v) * 24) / 2,
    f = Math.floor(q / 12),
    i = q - f * 12,
    h = i % 1 ? ' 1/2' : '';
  return `${s}${f}'-${Math.floor(i)}${h}"`;
};
const letters = 'abcdefghjkmnpqrstuvwxyz';
export const letterOf = (M, c) => letters[M.circuits.indexOf(c)] || '?';
const floorOf = M => M.levels[0].z;

// ---------- the house as the ground of a plan
const cache = new WeakMap();
function ground(M, V, bare) {
  // V = [x0, y0, x1, y1] in feet; bare = without the staging
  const key = V.join() + !!bare,
    old = cache.get(M);
  if (old?.key === key) return old.out;
  const f = floorOf(M),
    z = f + CUT,
    px = p => [(p[0] - V[0]) * FT, (V[3] - p[1]) * FT];
  const at = (p, i) => {
      const j = 3 * (p.idx ? p.idx[i] : i);
      return [p.pos[j], p.pos[j + 1], p.pos[j + 2]];
    },
    count = p => (p.idx ? p.idx.length : p.pos.length / 3);
  const slice = p => {
    const s = [];
    for (let i = 0; i + 2 < count(p); i += 3) {
      const t = [at(p, i), at(p, i + 1), at(p, i + 2)],
        q = [];
      for (let k = 0; k < 3; k++) {
        const a = t[k],
          b = t[(k + 1) % 3];
        if (a[2] > z !== b[2] > z) {
          const r = (z - a[2]) / (b[2] - a[2]);
          q.push([a[0] + r * (b[0] - a[0]), a[1] + r * (b[1] - a[1])]);
        }
      }
      if (q.length === 2 && Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1]) > 0.002) s.push(q);
    }
    return s;
  };
  const big = M.parts
    .filter(
      p =>
        p.pos?.length &&
        !p.context &&
        !(bare && p.staged) &&
        !['tree', 'wall', 'room', 'roof', 'skylight'].includes(p.kind) &&
        !M.materials[p.mat]?.leaf &&
        !/bark/.test(p.mat),
    )
    .map(p => {
      const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
      for (let i = 0; i < p.pos.length; i++) {
        const k = i % 3;
        b[k] = Math.min(b[k], p.pos[i]);
        b[k + 3] = Math.max(b[k + 3], p.pos[i]);
      }
      return { p, b };
    })
    .filter(
      ({ b }) =>
        b[3] > V[0] &&
        b[0] < V[2] &&
        b[4] > V[1] &&
        b[1] < V[3] &&
        Math.max(b[3] - b[0], b[4] - b[1]) > 0.4 &&
        b[2] < z &&
        b[5] > f - 1,
    );
  // things below the cut, seen from above: a small depth picture, of which only the edges are kept
  const R = 72,
    w = Math.ceil(((V[2] - V[0]) * R) / 32) * 32,
    h = Math.round((V[3] - V[1]) * R),
    D = new Float32Array(w * h).fill(f + 0.06);
  for (const { p } of big)
    for (let i = 0; i + 2 < count(p); i += 3) {
      const T = [at(p, i), at(p, i + 1), at(p, i + 2)];
      if (T.some(t => t[2] > z)) continue;
      const [a, b, c] = T.map(t => [(t[0] - V[0]) * R, (V[3] - t[1]) * R, t[2]]),
        d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      if (Math.abs(d) < 1e-6) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - 0.5)),
        x1 = Math.min(w - 1, Math.floor(Math.max(a[0], b[0], c[0]) - 0.5)),
        y0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - 0.5)),
        y1 = Math.min(h - 1, Math.floor(Math.max(a[1], b[1], c[1]) - 0.5));
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const X = x + 0.5 - a[0],
            Y = y + 0.5 - a[1],
            u = (X * (c[1] - a[1]) - Y * (c[0] - a[0])) / d,
            v = (Y * (b[0] - a[0]) - X * (b[1] - a[1])) / d;
          if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
          const e = a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]),
            k = y * w + x;
          if (e > D[k]) D[k] = e;
        }
    }
  const row = w / 8,
    bytes = new Uint8Array(62 + row * h),
    dv = new DataView(bytes.buffer);
  bytes.set([66, 77]);
  dv.setUint32(2, bytes.length, true);
  dv.setUint32(10, 62, true);
  dv.setUint32(14, 40, true);
  dv.setInt32(18, w, true);
  dv.setInt32(22, h, true);
  dv.setUint16(26, 1, true);
  dv.setUint16(28, 1, true);
  bytes.set([255, 255, 255, 0, 188, 194, 190, 0], 54); // a picture in two colors (BMP), rows from the bottom
  for (let y = 0; y < h - 1; y++)
    for (let x = 0; x < w - 1; x++) {
      const k = y * w + x;
      if (Math.abs(D[k] - D[k + 1]) > 0.07 || Math.abs(D[k] - D[k + w]) > 0.07)
        bytes[62 + (h - 1 - y) * row + (x >> 3)] |= 128 >> (x & 7);
    }
  let bin = '';
  for (let i = 0; i < bytes.length; i += 32768)
    bin += String.fromCharCode(...bytes.subarray(i, i + 32768));
  const pic = `<image href="data:image/bmp;base64,${btoa(bin)}" width="${n((w / R) * FT)}" height="${n((h / R) * FT)}"/>`;
  const path = S =>
    S.map(([a, b]) => {
      const [p, q] = [px(a), px(b)];
      return `M${n(p[0])} ${n(p[1])}L${n(q[0])} ${n(q[1])}`;
    }).join('');
  // walls: a band for each, run on into the one it meets, without the openings that the cut goes through. All are drawn with a thick line first and filled after, so only the outline of the whole stays
  let bands = '';
  for (const q of M.walls) {
    const z0 = q.zBase - f,
      z1 = q.height === undefined ? 99 : z0 + q.height;
    if (z0 > CUT || z1 < CUT) continue;
    const more = e =>
      Math.max(
        0,
        ...M.walls
          .filter(o => o !== q && Math.abs(o.u[0] * q.u[0] + o.u[1] * q.u[1]) < 0.5)
          .map(o => {
            const d = [e[0] - o.from[0], e[1] - o.from[1]],
              s = d[0] * o.u[0] + d[1] * o.u[1],
              t = d[0] * o.v[0] + d[1] * o.v[1];
            return s > -0.3 && s < o.len + 0.3 && t > o.b - 0.05 && t < o.a + 0.05
              ? (o.a - o.b) / 2
              : 0;
          }),
      );
    let from = -more(q.from);
    const end = q.len + more(q.to),
      cuts = M.openings
        .filter(o => o.in === q.id && o.sill < CUT && o.head > CUT && !o.niche)
        .map(o => {
          if (o.round !== true) return [o.at, o.at + o.width];
          const r = o.width / 2,
            c = Math.sqrt(Math.max(0, r * r - (CUT - (o.sill + o.head) / 2) ** 2));
          return [o.at + r - c, o.at + r + c];
        })
        .sort((a, b) => a[0] - b[0]);
    for (const [a, b] of [...cuts, [end, end]]) {
      if (a - from > 0.01)
        bands += `M${[
          [from, q.a],
          [a, q.a],
          [a, q.b],
          [from, q.b],
        ]
          .map(([s, t]) =>
            px([q.from[0] + q.u[0] * s + q.v[0] * t, q.from[1] + q.u[1] * s + q.v[1] * t])
              .map(n)
              .join(' '),
          )
          .join('L')}Z`;
      from = b;
    }
  }
  let open = '';
  for (const o of M.openings) {
    const q = M.walls.find(v => v.id === o.in);
    if (!q || o.kind === 'opening') continue;
    const P = (s, t) =>
        px([q.from[0] + q.u[0] * s + q.v[0] * t, q.from[1] + q.u[1] * s + q.v[1] * t])
          .map(n)
          .join(' '),
      a = o.at,
      b = o.at + o.width;
    if (o.kind === 'window' && (o.head < CUT || o.sill > CUT))
      open += `<path d="M${P(a, q.a)}L${P(b, q.a)}M${P(a, q.b)}L${P(b, q.b)}M${P(a, 0)}L${P(b, 0)}" class="low"/>`;
    if (o.kind === 'door' && ['swing', undefined].includes(o.type)) {
      const s = o.hinge === 'end' ? b : a,
        e = o.hinge === 'end' ? a : b,
        side = o.into === 'right' ? -1 : 1,
        t = side > 0 ? q.a : q.b,
        r = n(o.width * FT),
        p1 = [q.u, q.v],
        turn =
          (p1[0][0] * p1[1][1] - p1[0][1] * p1[1][0]) * side * (o.hinge === 'end' ? -1 : 1) > 0
            ? 0
            : 1;
      const tip = k => [s + (e - s) * Math.cos(k), t + side * o.width * Math.sin(k)],
        inside = p => {
          const [X, Y] = P(...p)
            .split(' ')
            .map(Number);
          return X > 8 && X < W - 8 && Y > 8 && Y < H - 8;
        };
      let k = Math.PI / 2;
      while (k > 0.35 && !inside(tip(k))) k -= Math.PI / 36;
      /* open as far as the sheet has room */ open += `<path d="M${P(s, t)}L${P(...tip(k))}A${r} ${r} 0 0 ${turn ? 0 : 1} ${P(e, t)}" class="swing"/>`;
    }
  }
  const cutLines = path(big.filter(({ b }) => b[5] > z).flatMap(({ p }) => slice(p)));
  const names = M.rooms
    .filter(r => r.name)
    .map(r => {
      const xs = r.outline.map(p => p[0]),
        ys = r.outline.map(p => p[1]);
      return { name: r.name, r };
    });
  const out = {
    svg: `${pic}<path d="${cutLines}" class="cut"/><path d="${bands}" class="wall"/><path d="${bands}" class="poche"/>${open}`,
    names,
  };
  cache.set(M, { key, out });
  return out;
}

// ---------- where things are, and their numbers
const box = (M, id) => {
  const a = [1e9, 1e9, 1e9],
    b = [-1e9, -1e9, -1e9];
  for (const p of M.parts)
    if (`${p.kind} ${p.id}` === id && p.pos)
      for (let i = 0; i < p.pos.length; i++) {
        const k = i % 3;
        a[k] = Math.min(a[k], p.pos[i]);
        b[k] = Math.max(b[k], p.pos[i]);
      }
  return a[0] < 1e9 ? { a, b, mid: a.map((v, k) => (v + b[k]) / 2) } : null;
};
const placeOf = (M, d) => {
  const b = d.of && box(M, d.of);
  if (!b) return d.at ? [...d.at, (d.z ?? 0) + floorOf(M)] : null;
  return [
    d.at?.[0] ?? b.mid[0],
    d.at?.[1] ?? b.mid[1],
    d.z !== undefined ? d.z + floorOf(M) : b.mid[2],
  ];
};
const devicesOf = M => {
  let k = 0;
  return M.devices
    .map(d => ({ ...d, p: placeOf(M, d) }))
    .filter(d => d.p)
    .map(d => ({ ...d, no: ++k }));
};
const poles = b => ((b.volts || 120) > 200 ? 2 : 1);
// spaces in the panel: odd numbers on the left, even ones on the right; one for 240 volts takes two under each other
const spaces = M => {
  const used = new Set(),
    out = new Map();
  let i = 1;
  for (const b of M.breakers) {
    const two = poles(b) === 2;
    let k = 1;
    while (used.has(k) || (two && used.has(k + 2))) k++;
    used.add(k);
    if (two) used.add(k + 2);
    out.set(b.id, two ? `${k}, ${k + 2}` : `${k}`);
    i++;
  }
  return { of: out, used: used.size };
};
const lampSpots = (M, id) => {
  const L = M.lamps.filter(l => l.id === id);
  if (!L.length) {
    const b = box(M, id);
    return b ? [{ at: b.mid }] : [];
  }
  if (!L.some(l => l.part)) return L.map(l => ({ at: l.at, dir: l.dir }));
  const k = [0, 1, 2].map(i => L.map(l => l.at[i])),
    lo = k.map(v => Math.min(...v)),
    hi = k.map(v => Math.max(...v));
  return [
    {
      at: lo.map((v, i) => (v + hi[i]) / 2),
      run: Math.max(hi[0] - lo[0], hi[1] - lo[1]) > 0.3 ? [lo, hi] : null,
    },
  ];
};
const fixtureOf = (M, id) => M.fixtures.find(f => f.of.includes(id)),
  sub = (M, c, a) =>
    `${c.at.length > 1 ? c.at.length + 1 : ''}${a.kind?.dim ? 'D' : ''}${a.kind?.sensor ? 'M' : ''}`;

// ---------- labels: each goes to the free spot nearest to its thing, with a thin line when that is not right beside it
function labeler(px) {
  const taken = [],
    hit = (a, b) =>
      Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) *
      Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  return {
    keep: (p, r) => taken.push([p[0] - r, p[1] - r, p[0] + r, p[1] + r, 3]),
    rect: r => taken.push([...r, 1]),
    put(p, w, h, r, draw, prefer = 0) {
      let best = null;
      for (const d of [r, r + 5, r + 11, r + 18, r + 27, r + 38, r + 52, r + 68])
        for (let k = 0; k < 16; k++) {
          const a = prefer + (k * Math.PI) / 8,
            c = Math.cos(a),
            s = Math.sin(a),
            x = p[0] + c * (d + w / 2),
            y = p[1] + s * (d + h / 2),
            q = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
          if (q[0] < 24 || q[1] < 24 || q[2] > W - 4 || q[3] > H - 4) continue;
          const cost =
            d * 3 + Math.min(k, 16 - k) * 0.6 + taken.reduce((t, o) => t + hit(q, o) * o[4], 0) * 4;
          if (!best || cost < best.cost) best = { cost, q, x, y, d };
        }
      if (!best) return '';
      taken.push([...best.q, 3]);
      const { q, x, y, d } = best,
        e = [Math.min(q[2], Math.max(q[0], p[0])), Math.min(q[3], Math.max(q[1], p[1]))];
      return (
        (d > r + 6 ? `<path d="M${n(e[0])} ${n(e[1])}L${n(p[0])} ${n(p[1])}" class="lead"/>` : '') +
        draw(x, y)
      );
    },
  };
}
const text = (x, y, s, c = '', more = '') =>
  `<text x="${n(x)}" y="${n(y)}" class="${c}" ${more}>${s}</text>`;
const wide = (s, size) => String(s).length * size * 0.56;

// ---------- symbols, centered on 0, 0
const G = {
  ceiling: '<circle r="7.5" class="sym"/><path d="M-11 0H11M0 -11V11" class="ln"/>',
  pendant:
    '<circle r="7.5" class="sym"/><circle r="2.6" class="ink"/><path d="M-11 0H-7.5M7.5 0H11M0 -11V-7.5M0 7.5V11" class="ln"/>',
  recessed:
    '<rect x="-6.5" y="-6.5" width="13" height="13" class="sym"/><circle r="3.6" class="ln"/>',
  wall: '<path d="M-7 5V-5M-7 0H0" class="ln"/><circle r="5.8" class="sym"/>',
  spot: '<circle r="5.5" class="sym"/><path d="M5.5 0L14 -5V5Z" class="ink"/>',
  fan: '<rect x="-8" y="-8" width="16" height="16" class="sym"/><path d="M-5 -5L5 5M-5 5L5 -5" class="ln"/>',
  outlet: '<circle r="6" class="sym"/><path d="M-9.5 -2.2H9.5M-9.5 2.2H9.5" class="ln"/>',
  single: '<circle r="6" class="sym"/><path d="M-9.5 0H9.5" class="ln"/>',
  floor:
    '<rect x="-8" y="-8" width="16" height="16" class="sym"/><circle r="5" class="ln"/><path d="M-5 -1.8H5M-5 1.8H5" class="ln"/>',
  wired: '<circle r="6.5" class="sym"/><text y="3.4" class="gl">J</text>',
  shutoff:
    '<rect x="-7" y="-7" width="14" height="14" class="sym"/><path d="M-7 7L7 -7V7Z" class="ink"/>',
  panel: '<rect x="-11" y="-4" width="22" height="8" class="ink"/>',
  thermostat: '<circle r="6.5" class="sym"/><text y="3.4" class="gl">T</text>',
  heater:
    '<rect x="-9" y="-7" width="18" height="14" class="sym"/><text y="3.4" class="gl">WH</text>',
  motor: '<circle r="6.5" class="sym"/><text y="3.4" class="gl">M</text>',
  heatpump:
    '<rect x="-9" y="-7" width="18" height="14" class="sym"/><text y="3.4" class="gl">HP</text>',
  switch: '<text y="4.4" class="sw">S</text>',
};
const sym = (k, p, turn = 0) =>
    `<g transform="translate(${n(p[0])} ${n(p[1])})${turn ? ` rotate(${n(turn)})` : ''}">${G[k] || G.wired}</g>`,
  key = (k, words, more = '') =>
    `<div class="key"><svg viewBox="-15 -12 30 24" width="30" height="24">${G[k] || ''}${more}</svg><span>${words}</span></div>`;
const TURN = { n: -90, e: 0, s: 90, w: 180 };

// ---------- the frame of a sheet
const stamp = (S, o, side) =>
  `<aside>${side}<div class="title"><b>${esc(o.title)}</b><div class="big">${esc(S.name)}</div><table><tr><td>Scale</td><td>${S.plan ? '1/2" = 1\'-0" at 11 x 17' : 'none'}</td></tr><tr><td>Date</td><td>${esc(o.date)}</td></tr><tr><td>Status</td><td>Draft, not for permit</td></tr></table><div class="no">${S.id}</div></div></aside>`;
const north = M =>
  `<div class="key"><svg viewBox="-15 -15 30 30" width="30" height="30"><g transform="rotate(${M.site?.north || 0})"><circle r="12" class="ln"/><path d="M0 -12L5 8L0 4L-5 8Z" class="ink"/></g></svg><span>North</span></div>`;
function plan(M, V, body, L, bare) {
  const px = p => [(p[0] - V[0]) * FT, (V[3] - p[1]) * FT],
    g = ground(M, V, bare);
  let r = '';
  if (!bare)
    for (let x = Math.ceil(V[0]); x <= V[2]; x++) {
      const X = px([x, 0])[0];
      if (X > 26 && X < W - 6)
        r += `<path d="M${n(X)} 0V${x % 2 ? 5 : 8}" class="tick"/>${x % 2 ? '' : text(X, 18, x, 'rule')}`;
    }
  if (!bare)
    for (let y = Math.ceil(V[1]); y <= V[3]; y++) {
      const Y = px([0, y])[1];
      if (Y > 26 && Y < H - 6)
        r += `<path d="M0 ${n(Y)}H${y % 2 ? 5 : 8}" class="tick"/>${y % 2 ? '' : text(16, Y + 3, y, 'rule')}`;
    }
  return `<svg class="plan" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${g.svg}${body}${r}</svg>`;
}
// the part of the lot on both plans: the house and everything that is wired, the same on both so that they lie over each other
function view(M) {
  const P = [
      ...M.walls.flatMap(w => [w.from, w.to]),
      ...M.circuits.flatMap(c => c.feeds.flatMap(id => lampSpots(M, id).map(s => s.at))),
      ...devicesOf(M).map(d => d.p),
    ],
    x = P.map(p => p[0]),
    y = P.map(p => p[1]),
    mx = (Math.min(...x) + Math.max(...x)) / 2,
    my = (Math.min(...y) + Math.max(...y)) / 2,
    w = W / FT / 2,
    h = H / FT / 2;
  return [mx - w, my - h, mx + w, my + h].map(n);
}
const arc = (a, b, s) => {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return `Q${n((a[0] + b[0]) / 2 + (b[1] - a[1]) * 0.16 * s)} ${n((a[1] + b[1]) / 2 - (b[0] - a[0]) * 0.16 * s)} ${n(b[0])} ${n(b[1])}`;
};

// a switch symbol a little off its wall, side by side along the plate
function switchSpots(M, px) {
  const out = new Map(),
    lit = M.circuits.flatMap(c =>
      c.feeds.flatMap(id =>
        lampSpots(M, id).flatMap(s =>
          s.run
            ? Array.from({ length: 21 }, (_, k) =>
                px([0, 1].map(i => s.run[0][i] + ((s.run[1][i] - s.run[0][i]) * k) / 20)),
              )
            : [px(s.at)],
        ),
      ),
    );
  for (const plate of new Set(M.paddles.map(p => p.plate))) {
    const L = M.paddles.filter(p => p.plate === plate).sort((a, b) => a.place - b.place),
      b = L.map(p => p.at),
      c = [0, 1].map(k => b.reduce((s, p) => s + p[k], 0) / b.length),
      along = L.length > 1 ? [b.at(-1)[0] - b[0][0], b.at(-1)[1] - b[0][1]] : null,
      l = along && Math.hypot(...along);
    let u = along ? along.map(v => v / l) : null; // from the left to the right as one faces the plate, so the room lies on the side one stands
    if (!u) {
      const w = M.walls
        .map(w => {
          const s = (c[0] - w.from[0]) * w.u[0] + (c[1] - w.from[1]) * w.u[1],
            t = (c[0] - w.from[0]) * w.v[0] + (c[1] - w.from[1]) * w.v[1];
          return {
            w,
            t,
            d: s < 0 || s > w.len ? 9 : Math.min(Math.abs(t - w.a), Math.abs(t - w.b)),
          };
        })
        .sort((a, b) => a.d - b.d)[0];
      const o = w.w.v.map(v => v * (w.t > (w.w.a + w.w.b) / 2 ? 1 : -1));
      u = [-o[1], o[0]];
    }
    const o = [u[1], -u[0]],
      spot = (i, off) => {
        const k = ((i - (L.length - 1) / 2) * 22) / FT;
        return px([c[0] + u[0] * k + o[0] * off, c[1] + u[1] * k + o[1] * off]);
      };
    let off = 0.2;
    while (
      off < 1.2 &&
      L.some((_, i) => {
        const q = spot(i, off);
        return lit.some(l => Math.hypot(l[0] - q[0], l[1] - q[1]) < 17);
      })
    )
      off += 0.05;
    /* clear of the lights on the same wall */ L.forEach((p, i) => {
      out.set(`${plate} ${p.place}`, { q: spot(i, off), out: [o[0], -o[1]] });
    });
  }
  return out;
}

// ---------- the floor plan. What to measure and name stands in `plan` of the house's `drawings()`; every number comes from the model
// an edge to measure from: a number (feet, x or y), or the name of an opening or an object, which gives both its edges
const edges = (M, r, i) => {
  if (typeof r === 'number') return [r];
  const o = M.openings.find(o => o.id === r);
  if (o) {
    const w = M.walls.find(w => w.id === o.in),
      a = w.from[i] + w.u[i] * o.at,
      b = a + w.u[i] * o.width;
    return [Math.min(a, b), Math.max(a, b)];
  }
  const b = box(M, r);
  if (!b) throw new Error(`drawings, plan: nothing is called "${r}"`);
  return [b.a[i], b.b[i]];
};
const inch = v => (v < 11.75 / 12 ? ftin(v).replace(/^0'-/, '') : ftin(v));
function A1(M, S, o) {
  const f = floorOf(M),
    K = M.drawings?.plan || {},
    xs = M.walls.flatMap(w => [w.from[0], w.to[0]]),
    ys = M.walls.flatMap(w => [w.from[1], w.to[1]]),
    c = K.center || [
      (Math.min(...xs) + Math.max(...xs)) / 2,
      (Math.min(...ys) + Math.max(...ys)) / 2,
    ],
    V = [c[0] - W / FT / 2, c[1] - H / FT / 2, c[0] + W / FT / 2, c[1] + H / FT / 2].map(n),
    px = p => [(p[0] - V[0]) * FT, (V[3] - p[1]) * FT];
  let s = '';
  for (const q of K.over || []) {
    const [a, b] = [px([q.rect[0], q.rect[1]]), px([q.rect[2], q.rect[3]])];
    s += `<rect x="${n(Math.min(a[0], b[0]))}" y="${n(Math.min(a[1], b[1]))}" width="${n(Math.abs(a[0] - b[0]))}" height="${n(Math.abs(a[1] - b[1]))}" class="over"/>`;
    if (q.name) {
      const p = px(q.at || [(q.rect[0] + q.rect[2]) / 2, (q.rect[1] + q.rect[3]) / 2]);
      s += text(...p, esc(q.name), 'thing dim2');
    }
  }
  // a row of dimensions: { y, x: [edges] } lies level, { x, y: [edges] } upright; `from` = where its thin lines start, at the edge of the house
  for (const d of K.dims || []) {
    const i = Array.isArray(d.x) ? 0 : 1,
      at = i ? d.x : d.y,
      P = [...new Set((i ? d.y : d.x).flatMap(r => edges(M, r, i)).map(v => +v.toFixed(3)))].sort(
        (a, b) => a - b,
      ),
      q = v => px(i ? [at, v] : [v, at]);
    s += `<path d="M${q(P[0]).map(n).join(' ')}L${q(P.at(-1)).map(n).join(' ')}" class="dl"/>`;
    for (const v of P) {
      const [X, Y] = q(v);
      s += `<path d="M${n(X - 3.5)} ${n(Y + 3.5)}L${n(X + 3.5)} ${n(Y - 3.5)}" class="dt"/>`;
      if (d.from !== undefined) {
        const e = px(i ? [d.from, v] : [v, d.from]),
          g = Math.sign(e[i ? 0 : 1] - (i ? X : Y));
        s += i
          ? `<path d="M${n(X - g * 5)} ${n(Y)}H${n(e[0] - g * 4)}" class="dw"/>`
          : `<path d="M${n(X)} ${n(Y - g * 5)}V${n(e[1] - g * 4)}" class="dw"/>`;
      }
    }
    P.slice(1).forEach((v, k) => {
      const [X, Y] = q((v + P[k]) / 2),
        t = inch(v - P[k]),
        room = (v - P[k]) * FT,
        tight = room < wide(t, 9) + 4,
        off = tight && !(k % 2) ? 11 : -4;
      s += i
        ? `<g transform="translate(${n(X)} ${n(Y)}) rotate(-90)">${text(0, off, t, 'dn')}</g>`
        : text(X, Y + off, t, 'dn');
    });
  }
  for (const l of K.labels || []) {
    const p = px(l.at),
      T = [].concat(l.text),
      b = T.map((t, k) => text(0, (k - (T.length - 1) / 2) * 11 + 3, esc(t), 'thing')).join('');
    s += `<g transform="translate(${p.map(n).join(' ')})${l.up ? ' rotate(-90)' : ''}">${b}</g>`;
  }
  for (const r of M.rooms.filter(r => K.rooms?.[r.id])) {
    const p = px(K.rooms[r.id]);
    s += text(...p, esc(r.name.toUpperCase()), 'room');
  }
  const tags = (K.tags || []).map(t => {
    const op = M.openings.find(o => o.id === t.of),
      b = op ? null : box(M, t.of);
    if (!op && !b) throw new Error(`drawings, plan: nothing is called "${t.of}"`);
    const size = op
      ? [op.width, op.head - op.sill]
      : [Math.max(b.b[0] - b.a[0], b.b[1] - b.a[1]), b.b[2] - b.a[2]];
    return {
      ...t,
      w: size[0],
      h: t.high || inch(size[1]),
      sill: op ? op.sill : b.a[2] - f,
      door: op?.kind === 'door',
    };
  });
  for (const t of tags) {
    const p = px(t.at),
      w = wide(t.no, 9.5) / 2 + 5;
    if (t.to) {
      const e = px(t.to);
      s += `<path d="M${p.map(n).join(' ')}L${e.map(n).join(' ')}" class="lead"/>`;
    }
    s +=
      (t.door
        ? `<circle cx="${n(p[0])}" cy="${n(p[1])}" r="9" class="tag"/>`
        : `<path d="M${n(p[0] - w - 4)} ${n(p[1])}L${n(p[0] - w)} ${n(p[1] - 8)}H${n(p[0] + w)}L${n(p[0] + w + 4)} ${n(p[1])}L${n(p[0] + w)} ${n(p[1] + 8)}H${n(p[0] - w)}Z" class="tag"/>`) +
      text(p[0], p[1] + 3.4, esc(t.no), 'tagt');
  }
  const list = (door, name) => {
    const L = tags.filter(t => t.door === door);
    return L.length
      ? `<section><h3>${name}</h3>${table(
          door ? ['', 'What', 'Wide x high'] : ['', 'What', 'Wide x high', 'Sill'],
          L.map(t => [
            `<b>${esc(t.no)}</b>`,
            esc(t.name),
            `${inch(t.w)} x<br/>${esc(t.h)}`,
            ...(door ? [] : [t.sill < 0.02 ? 'floor' : inch(t.sill)]),
          ]),
          [1],
        )}</section>`
      : '';
  };
  const bar = `<svg width="${4 * FT + 24}" height="24" viewBox="-6 0 ${4 * FT + 24} 24"><rect x="0" y="3" width="${FT}" height="5" class="ink"/><rect x="${FT}" y="3" width="${FT}" height="5" class="sym"/><rect x="${2 * FT}" y="3" width="${2 * FT}" height="5" class="ink"/>${[0, 1, 2, 4].map(v => text(v * FT, 19, `${v}'`, 'rule')).join('')}</svg>`;
  const side = `${list(true, 'Doors')}${list(false, 'Windows and glass')}<section class="small">${(K.notes || []).map(t => `<p>${esc(t)}</p>`).join('')}<p>Cut 4' above the floor. Sizes to the nearest 1/2", from finished face to finished face. Dashed: overhead.</p></section><section>${north(M)}${bar}</section>`;
  return `${plan(M, V, s, null, true)}${stamp({ ...S, plan: true }, o, side)}`;
}

function E1(M, S, o) {
  const V = view(M),
    px = p => [(p[0] - V[0]) * FT, (V[3] - p[1]) * FT],
    L = labeler(px),
    sw = switchSpots(M, px);
  let lines = '',
    syms = '',
    labels = '';
  const later = [];
  for (const { c, color, line } of wires(M)) {
    if (!c.feeds.some(id => fixtureOf(M, id)) && !c.feeds.some(id => /fan/.test(id))) continue;
    const first = c.at.filter(a => paddle(M, a)).map(a => sw.get(`${a.plate} ${a.place}`).q),
      P = line.map(px);
    P[0] = first[0];
    if (first.length > 1)
      for (let i = 1; i < first.length; i++) P[P.length - first.length + i] = first[i];
    lines += `<path d="M${P[0].map(n).join(' ')}${P.slice(1)
      .map((p, i) => arc(P[i], p, i % 2 ? -1 : 1))
      .join('')}" class="leg" stroke="${color}"/>`;
  }
  for (const c of M.circuits) {
    const lt = letterOf(M, c),
      color = wires(M)[M.circuits.indexOf(c)].color;
    for (const id of c.feeds) {
      const f = fixtureOf(M, id);
      if (!f && !/fan/.test(id)) continue;
      const all = lampSpots(M, id),
        same = s => all.filter(q => Math.hypot(q.at[0] - s.at[0], q.at[1] - s.at[1]) < 0.1);
      for (const s of all) {
        if (same(s)[0] !== s) continue;
        const p = px(s.at),
          more = same(s).length;
        /* one above the other: one symbol */ if (s.run) {
          const a = px(s.run[0]),
            b = px(s.run[1]),
            x = Math.min(a[0], b[0]) - 3,
            y = Math.min(a[1], b[1]) - 3;
          syms += `<rect x="${n(x)}" y="${n(y)}" width="${n(Math.abs(a[0] - b[0]) + 6)}" height="${n(Math.abs(a[1] - b[1]) + 6)}" class="sym"/>`;
          for (let k = 0; k <= 6; k++)
            L.keep([a[0] + ((b[0] - a[0]) * k) / 6, a[1] + ((b[1] - a[1]) * k) / 6], 5);
        } else {
          const k = f ? f.mount || 'ceiling' : 'fan';
          syms += sym(
            k,
            p,
            k === 'spot' && s.dir
              ? (Math.atan2(-s.dir[1], s.dir[0]) * 180) / Math.PI
              : TURN[f?.faces] || 0,
          );
          L.keep(p, k === 'spot' ? 13 : 9);
        }
        later.push([p, f ? `${more > 1 ? `${more} ` : ''}${f.tag}` : 'Fan', lt, color]);
      }
    }
  }
  for (const c of M.circuits)
    for (const a of c.at) {
      const s = sw.get(`${a.plate} ${a.place}`);
      if (!s) continue;
      const color = wires(M)[M.circuits.indexOf(c)].color;
      syms += `<g transform="translate(${s.q.map(n).join(' ')})"><circle r="6.6" class="halo"/>${G.switch}<text x="4.2" y="7.2" class="sub">${sub(M, c, a)}</text></g>`;
      L.keep(s.q, 8);
      later.push([s.q, null, letterOf(M, c), color, Math.atan2(s.out[1], s.out[0])]);
    }
  for (const [p, tag, lt, color, dir] of later.sort((a, b) => (a[1] ? 1 : 0) - (b[1] ? 1 : 0))) {
    const w = tag ? Math.max(15, wide(tag, 10) + 7) + 11 : 12,
      h = 14;
    labels += L.put(
      p,
      w,
      h,
      tag ? 10 : 7,
      (x, y) =>
        tag
          ? `<rect x="${n(x - w / 2)}" y="${n(y - 7)}" width="${n(w - 11)}" height="14" rx="7" class="tag"/>${text(x - 5.5, y + 3.7, esc(tag), 'tagt')}${text(x + w / 2 - 5, y + 4, lt, 'lt', `fill="${color}"`)}`
          : text(x, y + 4, lt, 'lt', `fill="${color}"`),
      dir || 0,
    );
  }
  const used = new Set(
      M.fixtures
        .filter(f => M.circuits.some(c => c.feeds.some(id => f.of.includes(id))))
        .map(f => f.mount || 'ceiling'),
    ),
    words = {
      ceiling: 'Light on the ceiling',
      pendant: 'Hanging light',
      recessed: 'Small square ceiling light',
      wall: 'Wall light',
      spot: 'Spotlight, pointing the way it shines',
    };
  const side = `<section><h3>Symbols</h3>${Object.keys(words)
    .filter(k => used.has(k))
    .map(k => key(k, words[k]))
    .join(
      '',
    )}${used.has('strip') ? key('', 'Light strip', '<rect x="-13" y="-3" width="26" height="6" class="sym"/>') : ''}${key('fan', 'Bathroom fan')}${key('switch', 'Switch. 3 = one of a pair, D = dimmer, M = motion sensor', '<text x="4.2" y="7.2" class="sub">3D</text>')}${north(M)}</section>
  <section><h3>Which switch works what</h3><table class="legs">${M.circuits.map((c, i) => `<tr><td style="color:${wires(M)[i].color}">${letterOf(M, c)}</td><td>${esc(c.name)}</td></tr>`).join('')}</table></section>
  <section class="small"><p>Capital letters: type of light, see E2. Small letters: the switch that works it. Dashed lines show what belongs together, not where cables run.</p><p>Cut 4' above the floor. The rulers give feet from the outside corner of the house: east along the top, north along the left side.</p></section>`;
  return `${plan(M, V, `<g>${lines}</g>${syms}${labels}`)}${stamp({ ...S, plan: true }, o, side)}`;
}
function E4(M, S, o) {
  const V = view(M),
    px = p => [(p[0] - V[0]) * FT, (V[3] - p[1]) * FT],
    L = labeler(px),
    sp = spaces(M),
    D = devicesOf(M),
    f = floorOf(M);
  let syms = '',
    labels = '',
    at = [];
  const kindOf = d => (d.kind === 'outlet' && d.single ? 'single' : d.kind);
  for (const d of D) {
    let p = px(d.p);
    const off = { n: [0, -7], s: [0, 7], e: [7, 0], w: [-7, 0] }[d.faces];
    if (off) p = p.map((v, i) => v + off[i]);
    for (let g = 0; g < 6; g++) {
      const q = at.find(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 15);
      if (!q) break;
      const k = off && off[0] ? 1 : 0;
      p = [...p];
      p[k] = q[k] + (p[k] < q[k] - 0.5 ? -16 : 16);
    }
    /* side by side, in their order */ at.push(p);
    syms += sym(kindOf(d), p, TURN[d.faces] || 0);
    L.keep(p, 10);
    d.q = p;
  }
  for (const d of D) {
    const b = d.breaker && sp.of.get(d.breaker),
      a = `${d.no}`,
      t = `${ftin(d.p[2] - f)}${b ? `  #${b}` : ''}${d.gfci ? '  GFCI' : ''}`,
      wa = Math.max(14, wide(a, 9) + 7),
      w = wa + 3 + wide(t, 8.6),
      dir = d.faces ? { n: -Math.PI / 2, s: Math.PI / 2, e: 0, w: Math.PI }[d.faces] : 0;
    labels += L.put(
      d.q,
      w,
      14,
      11,
      (x, y) =>
        `<rect x="${n(x - w / 2)}" y="${n(y - 7)}" width="${n(w)}" height="14" class="halo"/><rect x="${n(x - w / 2)}" y="${n(y - 7)}" width="${n(wa)}" height="14" class="tag"/>${text(x - w / 2 + wa / 2, y + 3.4, a, 'tagt')}${text(x - w / 2 + wa + 3, y + 3.1, t, 'ht')}`,
      dir,
    );
  }
  const words = {
      outlet: 'Double outlet',
      single: 'Single outlet',
      floor: 'Outlet in the floor',
      wired: 'Wire box, no plug',
      shutoff: 'Shutoff box',
      panel: 'Electrical panel',
      thermostat: 'Thermostat',
      heater: 'Tankless water heater',
      motor: 'Motor',
      heatpump: 'Heat pump, outdoor unit',
    },
    used = new Set(D.map(kindOf));
  const side = `<section><h3>Symbols</h3>${Object.keys(words)
    .filter(k => used.has(k))
    .map(k => key(k, words[k]))
    .join('')}${north(M)}</section>
  <section class="small"><h3>How to read a label</h3><p>Number in the box: its line on E5. Then the height of its middle above the finished floor, and after # its breaker.</p><p>GFCI: shock protection in the outlet itself; where the breaker gives it, see E5.</p></section>
  <section class="small"><h3>Not on this plan yet</h3>${M.drawings?.open?.length ? `<ul>${M.drawings.open.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '<p>Nothing noted.</p>'}</section>`;
  return `${plan(M, V, `${syms}${labels}`)}${stamp({ ...S, plan: true }, o, side)}`;
}
const table = (head, rows, words, cls = '') =>
  `<table class="grid ${cls}"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td${words.includes(i) ? '' : ' class="nb"'}>${c ?? ''}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const range = v => {
    const lo = Math.min(...v),
      hi = Math.max(...v);
    return ftin(lo) === ftin(hi) ? ftin(lo) : `${ftin(lo)} to ${ftin(hi)}`;
  },
  made = p => (p ? esc([p.make, p.model, p.no].filter(Boolean).join(', ')) : '');
const plateName = (M, p) => M.drawings?.plates?.[p] || p[0].toUpperCase() + p.slice(1);
function E2(M, S, o) {
  const f = floorOf(M),
    color = id => {
      const own = M.fixtures.find(f => f.of.includes(id)).kelvin || o.lights?.[id]?.kelvin,
        l = M.lamps.find(l => l.id === id);
      return own || (l ? kelvinOf(linear(M.materials[l.mat].color)) : null);
    };
  const rows = M.fixtures.map(x => {
    const sp = x.of.flatMap(id => lampSpots(M, id)),
      b = o.buy?.find(b => b.id === x.buy && !b.dismissed),
      K = [
        ...new Set(
          x.of
            .map(color)
            .filter(Boolean)
            .map(k => Math.round(k / 100) * 100),
        ),
      ].sort(),
      at = M.circuits.filter(c => c.feeds.some(id => x.of.includes(id))).map(c => letterOf(M, c));
    return [
      `<b>${x.tag}</b>`,
      esc(x.name),
      x.count ?? sp.length,
      sp.length ? range(sp.map(s => s.at[2] - f)) : '',
      sp.map(s => `${ftin(s.at[0])} / ${ftin(s.at[1])}`).join('<br/>'),
      K.length ? `${K.join(' to ')} K` : '',
      `<b>${at.join(', ')}</b>`,
      b?.product ? made(b.product) : b?.pick ? 'To pick' : esc(x.make || ''),
      esc(x.note || ''),
    ];
  });
  return `<div class="wide"><h2>Types of lights</h2>${table(['', 'Light', 'How many', 'Height of the lamp', 'Place, east / north', 'Color', 'Switch', 'Product', 'Notes'], rows, [1, 7, 8])}</div>${stamp(S, o, `<section class="small"><p>Heights are above the finished floor. Places are feet and inches from the outside corner of the house, as on the rulers of E1.</p><p>Color is the warmth of the light: a lower number is warmer.</p></section>`)}`;
}
function E3(M, S, o) {
  const f = floorOf(M),
    plates = [...new Set(M.paddles.map(p => p.plate))].flatMap(plate =>
      M.paddles
        .filter(p => p.plate === plate)
        .sort((a, b) => a.place - b.place)
        .map((p, i, all) => {
          const c = M.circuits.find(c => c.at.some(a => a.plate === plate && a.place === p.place)),
            a = c?.at.find(a => a.plate === plate && a.place === p.place);
          return [
            i ? '' : `<b>${esc(plateName(M, plate))}</b>`,
            i ? '' : ftin(p.at[2] - f),
            all.length > 1 ? esc(placeName(M, p).split(', ').at(-1)) : 'only one',
            c ? `<b>${letterOf(M, c)}</b>` : '',
            c
              ? esc(c.name) +
                (c.at.length > 1
                  ? ` (also at: ${esc(
                      c.at
                        .filter(q => q !== a)
                        .map(q =>
                          [
                            plateName(M, q.plate),
                            M.paddles.filter(p => p.plate === q.plate).length > 1 &&
                              placeName(M, q).split(', ').at(-1),
                          ]
                            .filter(Boolean)
                            .join(', '),
                        )
                        .join('; '),
                    )})`
                  : '')
              : 'Free',
            a ? `S${sub(M, c, a)}` : '',
            esc([a?.kind?.name, a?.kind?.no].filter(Boolean).join(', ')),
            esc(c?.note || ''),
          ];
        }),
    );
  return `<div class="wide"><h2>Switches, from the left as one faces the plate</h2>${table(['Plate', 'Middle at', 'Place', '', 'Works', 'Symbol', 'Product', 'Notes'], plates, [4, 6, 7])}</div>${stamp(S, o, `<section class="small"><p>Heights are above the finished floor. Small letters as on E1.</p><p>Every switch box needs a neutral wire. Pairs need a cable with one more wire between the two places.</p><p>In a symbol, 3 = one of a pair, D = dimmer, M = motion sensor.</p></section>`)}`;
}
function E5(M, S, o) {
  const f = floorOf(M),
    sp = spaces(M),
    D = devicesOf(M),
    rows = D.map(d => [
      `<b>${d.no}</b>`,
      esc(d.name || d.id),
      esc(
        d.kind === 'outlet'
          ? `${d.single ? 'Single' : 'Double'} outlet${d.n > 1 ? `, ${d.n}` : ''}${d.gfci ? ', GFCI' : ''}`
          : {
              floor: 'Floor outlet',
              wired: 'Wire box',
              shutoff: 'Shutoff',
              panel: 'Panel',
              thermostat: 'Thermostat',
              heater: 'Wired in',
              motor: 'Motor',
              heatpump: 'Wired in',
            }[d.kind] || d.kind,
      ),
      ftin(d.p[2] - f),
      `${ftin(d.p[0])} / ${ftin(d.p[1])}`,
      d.breaker ? `#${sp.of.get(d.breaker)}` : '',
      esc(d.note || ''),
    ]);
  const serves = b => {
      const l = M.circuits.filter(c => c.breaker === b.id).map(c => letterOf(M, c)),
        q = D.filter(d => d.breaker === b.id && d.kind !== 'panel').map(d => d.no);
      return [l.length && `switches ${l.join(', ')}`, q.length && `no. ${q.join(', ')}`]
        .filter(Boolean)
        .join('; ');
    },
    known = M.breakers.filter(b => b.watts),
    sum = known.reduce((s, b) => s + b.watts, 0);
  const lines = M.breakers.map(b => [
    `<b>${sp.of.get(b.id)}</b>`,
    esc(b.name),
    serves(b),
    b.volts || 120,
    b.amps,
    esc(b.protect || ''),
    b.watts ? `${(b.watts / 1000).toFixed(1)} kW` : '',
    esc(b.note || ''),
  ]);
  return `<div class="wide"><h2>Outlets and built-in things with power</h2>${table(['No.', 'What', 'Kind', 'Middle at', 'Place, east / north', 'Breaker', 'Notes'], rows, [1, 6])}<h2>Electrical panel, proposed</h2>${table(['Space', 'Circuit', 'Serves', 'Volts', 'Amps', 'Protection', 'Uses', 'Notes'], lines, [1, 7])}</div>${stamp(S, o, `<section class="small"><h3>Size of the panel</h3><p><b>${sp.used} spaces</b> are taken as listed.${M.drawings?.panel ? ` ${esc(M.drawings.panel)}` : ''}</p>${sum ? `<p>The ${known.length} big ones alone (${known.map(b => esc(b.short || b.name.toLowerCase())).join(', ')}) use ${(sum / 1000).toFixed(1)} kW, or ${Math.round(sum / 240)} amps at 240 volts, if all run at once. The electrician's load calculation decides the feed from the main house.</p>` : ''}</section><section class="small"><p>The split into circuits and the protection are a proposal, to be checked by the electrician against the code in force.</p><p>GFCI cuts the power when it leaks through a person, AFCI when a wire sparks.</p></section>`)}`;
}
const MAKE = { A1, E1, E2, E3, E4, E5 };
export function sheet(M, id, o) {
  const S = SHEETS.find(s => s.id === id);
  return `<article class="sheet" data-sheet="${id}">${MAKE[id](M, S, o)}</article>`;
}
export const CSS = `@media screen { .sheet { box-shadow: 0 2px 16px #0003; } } @media print { .sheet { break-after: page; break-inside: avoid; print-color-adjust: exact; -webkit-print-color-adjust: exact; } }
.sheet { box-sizing: border-box; width: ${17 * IN}px; height: ${11 * IN}px; padding: ${0.4 * IN}px; background: #fff; color: #1c211e; font: 10.5px/1.35 -apple-system, "Helvetica Neue", Arial, sans-serif; display: flex; gap: ${0.2 * IN}px; overflow: hidden; }
.sheet * { box-sizing: border-box; } .sheet .plan { flex: none; border: 1px solid #1c211e; } .sheet .wide { flex: none; width: ${W}px; height: ${H}px; border: 1px solid #1c211e; padding: 10px 14px; overflow: hidden; }
.sheet aside { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 12px; } .sheet h2 { font-size: 14px; margin: 10px 0 5px; } .sheet h2:first-child { margin-top: 0; } .sheet h3 { font-size: 11.5px; margin: 0 0 5px; } .sheet p { margin: 0 0 5px; max-width: none; color: inherit; } .sheet ul { margin: 0; padding-left: 13px; } .sheet li { margin-bottom: 3px; }
.sheet .key { display: flex; align-items: center; gap: 8px; margin: 1px 0; } .sheet .key svg { flex: none; } .sheet .legs td { padding: 1px 7px 1px 0; vertical-align: top; } .sheet .legs td:first-child { font: italic 700 12px Georgia, serif; }
.sheet .title { margin-top: auto; border: 1px solid #1c211e; padding: 9px 10px; position: relative; } .sheet .title .big { font-size: 18px; font-weight: 700; margin: 2px 0 7px; } .sheet .title td { padding: 1px 8px 1px 0; vertical-align: top; } .sheet .title td:first-child { color: #66706a; } .sheet .no { font-size: 30px; font-weight: 700; line-height: 1; margin-top: 2px; text-align: right; }
.sheet .grid { border-collapse: collapse; width: 100%; font-size: 9.7px; line-height: 1.28; } .sheet .grid th { text-align: left; border-bottom: 1.2px solid #1c211e; padding: 2px 8px 2px 0; font-weight: 600; vertical-align: bottom; } .sheet .grid .nb { white-space: nowrap; } .sheet .grid td { border-bottom: .6px solid #cfd5d1; padding: 2px 8px 2px 0; vertical-align: top; }
.sheet svg text { font-family: -apple-system, "Helvetica Neue", Arial, sans-serif; text-anchor: middle; } .sheet .cut { fill: none; stroke: #7d8781; stroke-width: .7; } .sheet .poche { fill: #aeb5b0; } .sheet .wall { fill: none; stroke: #1c211e; stroke-width: 2.8; } .sheet .low { fill: none; stroke: #1c211e; stroke-width: .7; } .sheet .swing { fill: none; stroke: #7d8781; stroke-width: .8; }
.sheet .sym { fill: #fff; stroke: #101412; stroke-width: 1.3; } .sheet .ln { fill: none; stroke: #101412; stroke-width: 1.2; } .sheet .ink { fill: #101412; } .sheet .halo { fill: #fff; opacity: .88; } .sheet .over { fill: none; stroke: #59635d; stroke-width: .8; stroke-dasharray: 7 4; } .sheet .dl { fill: none; stroke: #101412; stroke-width: .6; } .sheet .dw { fill: none; stroke: #7d8781; stroke-width: .5; } .sheet .dt { stroke: #101412; stroke-width: 1.5; } .sheet svg .dn, .sheet svg .thing, .sheet svg .room { font-size: 9px; paint-order: stroke; stroke: #fff; stroke-width: 3px; } .sheet svg .thing { font-size: 9.2px; fill: #38413c; } .sheet svg .room { font-size: 13px; font-weight: 700; letter-spacing: .8px; stroke-width: 4px; } .sheet .leg { fill: none; stroke-width: 1.3; stroke-dasharray: 6 4; } .sheet .lead { fill: none; stroke: #101412; stroke-width: .6; } .sheet .tick { stroke: #1c211e; stroke-width: .7; }
.sheet svg .rule { font-size: 8px; fill: #66706a; } .sheet .tag { fill: #fff; stroke: #101412; stroke-width: 1; } .sheet svg .tagt { font-size: 9.5px; font-weight: 700; } .sheet svg .lt { font: italic 700 13px Georgia, serif; paint-order: stroke; stroke: #fff; stroke-width: 3px; } .sheet svg .sw { font: 700 13px Georgia, serif; } .sheet svg .sub { font-size: 6.6px; font-weight: 700; text-anchor: start; paint-order: stroke; stroke: #fff; stroke-width: 2px; } .sheet svg .gl { font-size: 8px; font-weight: 700; } .sheet svg .ht { font-size: 8.8px; text-anchor: start; }`;
