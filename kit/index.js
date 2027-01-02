// The house kit. A house file is `export default ({ level, wall, ... }) => { ... }`; build() runs it and returns plain
// geometry data that the viewer draws and the checker inspects. No DOM and no three.js in here.
import { compose, numberAt } from './detail.js';
import { frameWalls, lumber, piece as stick } from './framing.js';
import { grow, KINDS } from './trees.js';
import { MATERIALS } from './materials.js';
import { ASSETS } from './assets/index.js';
import { hex, warm } from './lamps.js';
import {
  EPS,
  area,
  ccw,
  clip,
  cross2,
  dist,
  inPoly,
  minusRect,
  rect,
  triangulate,
  withHoles,
} from './geom.js';
const PIPE = { 1.25: 1.66, 1.5: 1.9, 2: 2.375, 2.5: 2.875, 3: 3.5, 4: 4.5 }; // outside diameters, in inches, of plastic pipes by their nominal size

// "houses/adu/house.js:12" for the line of house code now running
function here() {
  for (const l of (new Error().stack || '').split('\n')) {
    const m = l.match(/.*\/houses\/([^?:)]+):(\d+):\d+/);
    if (m) return `houses/${m[1].replace(/@[0-9a-f]{40}/, '')}:${m[2]}`;
  }
  return null;
}
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k),
  clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function build(houseFn, { choices = {}, decisions = {}, placed = [], colors = {} } = {}) {
  // colors: the user's own color for a material, { name: '#rrggbb' }, from the picker; it wins over the code, and what is made `from` that material follows.  decisions: options the user has settled and put away ({ id: { chosen } }); they win over choices. placed: what they put in from the Library ([{ id, asset, at, z, turn }], z as in the house, not above a level)
  const parts = new Map(),
    warnings = [],
    levels = [],
    walls = [],
    openings = [],
    rooms = [],
    roofs = [],
    skylights = [],
    slabs = [],
    views = [],
    stairs = [],
    ramps = [],
    objects = [],
    solids = [],
    casements = [],
    lamps = [],
    paddles = [],
    circuits = [],
    breakers = [],
    devices = [],
    fixtures = [],
    details = [],
    sheets = {},
    recipes = [],
    sticks = [],
    bones = [],
    pipes = [],
    options = [],
    materials = structuredClone(MATERIALS),
    assets = { ...ASSETS };
  const site = { lat: 37.77, lon: -122.42, north: 0, ground: -0.5, exterior: 'siding' },
    ids = new Set();
  let level = null,
    frame = null,
    holder = null,
    optionTag = null,
    auto = 0,
    loose = false;
  const boxes = []; // loose: what is drawn now is staging
  const warn = (msg, src = here()) => warnings.push({ msg, src });
  const need = (v, what) => {
    if (v === undefined || v === null || (typeof v === 'number' && !Number.isFinite(v)))
      throw new Error(`${what} is missing or not a number (${here()})`);
    return v;
  };
  const claim = (id, kind) => {
    if (typeof id !== 'string')
      throw new Error(`${kind} needs a name as its first argument (${here()})`);
    const k = `${kind} ${id}`;
    if (ids.has(k)) warn(`${k} is defined twice; each ${kind} needs its own name`);
    ids.add(k);
    return id;
  };
  const need_level = () => {
    if (!level) throw new Error(`call level() before this (${here()})`);
    return level;
  };

  // ---- geometry sink: one part per object and material
  const grip = dyn => ({ ...dyn, grip: true }); // what one takes hold of to move it: a click on these pieces opens and closes. Where a door has none, all of it does
  const part = (o, mat, dyn, own = '') => {
    if (dyn?.grip) own += ' grip';
    const st = loose || !!o.staged,
      k = `${o.kind}|${o.id}|${mat}|${dyn ? dyn.key : ''}|${own}|${st}`;
    let p = parts.get(k);
    if (!materials[mat]) {
      warn(`unknown material "${mat}" on "${o.id}"`, o.src);
      mat = 'paint';
    }
    if (!p)
      parts.set(
        k,
        (p = {
          id: o.id,
          kind: o.kind,
          src: o.src,
          level: o.level,
          option: o.option,
          layer: o.layer,
          context: o.context,
          ...(o.sets && { sets: o.sets }),
          ...(st && { staged: true }),
          ...(o.stands && { stands: o.stands }),
          mat,
          dyn: dyn || null,
          pos: [],
          nor: [],
          uv: [],
          idx: [],
        }),
      );
    return p;
  };
  // where a pattern with a grain lies on a face: feet across the grain, feet along it. Each piece of solid wood gets its own spot of the pattern
  let piece = null;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    AXES = { x: [1, 0, 0], y: [0, 1, 0], up: [0, 0, 1] };
  const wood = (M, pts, N) => {
    if (piece?.uv && !AXES[M.grain]) return pts.map(piece.uv);
    let g = AXES[M.grain] || (M.grain === 'level' && piece?.flat) || piece?.g;
    if (!g) {
      let l = 0;
      pts.forEach((a, i) => {
        const d = add(pts[(i + 1) % pts.length], a, -1),
          k = Math.hypot(...d);
        if (k > l + 1e-6) {
          l = k;
          g = d.map(v => v / k);
        }
      });
    }
    const along = g => {
        const k = dot(g, N),
          t = g.map((v, i) => v - N[i] * k),
          l = Math.hypot(...t);
        return l > 0.3 ? t.map(v => v / l) : null;
      },
      t = along(g) || along(Math.abs(N[2]) > 0.7 ? [1, 0, 0] : [-N[1], N[0], 0]),
      w = [N[1] * t[2] - N[2] * t[1], N[2] * t[0] - N[0] * t[2], N[0] * t[1] - N[1] * t[0]];
    const at = piece?.at,
      h =
        at && !M.boards && !M.match
          ? [
              Math.sin(at[0] * 12.9 + at[1] * 78.2 + at[2] * 37.7),
              Math.sin(at[0] * 39.3 + at[1] * 11.1 + at[2] * 83.1),
            ].map(v => {
              const k = v * 4375.5;
              return (k - Math.floor(k)) * 12;
            })
          : [0, 0];
    return pts.map(q => [dot(q, w) + h[0], dot(q, t) + h[1]]);
  };
  const as = (p, fn) => {
    const keep = piece;
    piece = p;
    try {
      fn();
    } finally {
      piece = keep;
    }
  };
  // flat convex face facing `out`
  function face(o, mat, pts, out, dyn) {
    const n = [0, 0, 0];
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length];
      n[0] += (a[1] - b[1]) * (a[2] + b[2]);
      n[1] += (a[2] - b[2]) * (a[0] + b[0]);
      n[2] += (a[0] - b[0]) * (a[1] + b[1]);
    });
    const L = Math.hypot(...n);
    if (L < 1e-7) return;
    let N = n.map(v => v / L);
    if (o.two?.mats.has(mat)) {
      // another finish on the outside of a window or door, changing over in the middle of the wall
      const T = o.two,
        coat = (!dyn && T.fixed) || T.mat,
        k = dot(N, [...T.v, 0]) * (dot(N, out) < 0 ? -1 : 1),
        d = pts.map(q => (q[0] - T.o[0]) * T.v[0] + (q[1] - T.o[1]) * T.v[1]),
        go = (P, m) => {
          if (P.length < 3) return;
          const keep = o.two;
          o.two = null;
          face(o, m, P, out, dyn);
          o.two = keep;
        };
      if (Math.abs(k) > 0.5) return go(pts, k > 0 ? coat : mat);
      const cut = s =>
        pts.flatMap((q, i) => {
          const j = (i + 1) % pts.length,
            a = d[i] * s,
            b = d[j] * s,
            r = a >= 0 ? [q] : [];
          if (a * b < 0) r.push(q.map((v, c) => v + ((pts[j][c] - v) * a) / (a - b)));
          return r;
        });
      if (d.some(v => v > 1e-4)) go(cut(1), coat);
      if (d.some(v => v < -1e-4)) go(cut(-1), mat);
      return;
    }
    if (N[0] * out[0] + N[1] * out[1] + N[2] * out[2] < 0) {
      pts = [...pts].reverse();
      N = N.map(v => -v);
    }
    const p = part(o, mat, dyn),
      s = p.pos.length / 3,
      h = Math.hypot(N[0], N[1]);
    const M = materials[p.mat],
      g = piece?.wrap ? pts.map(piece.uv) : M.grain && wood(M, pts, N);
    for (const [i, q] of pts.entries()) {
      p.pos.push(...q);
      p.nor.push(...N);
      if (g) p.uv.push(...g[i]);
      else
        p.uv.push(
          ...(Math.abs(N[2]) > 0.7
            ? [q[0], q[1]]
            : [(q[1] * N[0] - q[0] * N[1]) / h, q[2] - (M?.raise || 0)]),
        );
    }
    for (let i = 1; i < pts.length - 1; i++) p.idx.push(s, s + i, s + i + 1);
  }
  // box in a local frame: origin o, along u, across v (both horizontal unit vectors)
  function boxIn(o, mat, F, [s0, s1], [d0, d1], [z0, z1], dyn) {
    const P = (s, d, z) => [
        F.o[0] + F.u[0] * s + F.v[0] * d,
        F.o[1] + F.u[1] * s + F.v[1] * d,
        (F.z || 0) + z,
      ],
      u = [...F.u, 0],
      v = [...F.v, 0],
      neg = a => a.map(x => -x);
    if (s1 - s0 < EPS || d1 - d0 < EPS || z1 - z0 < EPS) return;
    const l = [s1 - s0, d1 - d0, z1 - z0],
      k = l.indexOf(Math.max(...l)),
      keep = piece;
    piece = { g: [u, v, [0, 0, 1]][k], flat: l[0] >= l[1] ? u : v, at: P(s0, d0, z0) };
    face(o, mat, [P(s0, d0, z0), P(s1, d0, z0), P(s1, d0, z1), P(s0, d0, z1)], neg(v), dyn);
    face(o, mat, [P(s0, d1, z0), P(s1, d1, z0), P(s1, d1, z1), P(s0, d1, z1)], v, dyn);
    face(o, mat, [P(s0, d0, z0), P(s0, d1, z0), P(s0, d1, z1), P(s0, d0, z1)], neg(u), dyn);
    face(o, mat, [P(s1, d0, z0), P(s1, d1, z0), P(s1, d1, z1), P(s1, d0, z1)], u, dyn);
    face(o, mat, [P(s0, d0, z1), P(s1, d0, z1), P(s1, d1, z1), P(s0, d1, z1)], [0, 0, 1], dyn);
    face(o, mat, [P(s0, d0, z0), P(s1, d0, z0), P(s1, d1, z0), P(s0, d1, z0)], [0, 0, -1], dyn);
    piece = keep;
  }
  const base = (id, kind, extra) => ({
      id,
      kind,
      src: here(),
      level: level?.id,
      option: optionTag,
      ...(loose && { staged: true }),
      ...extra,
    }),
    staged = () => loose || !!holder?.staged;

  // ================= what house files call
  const kit = {};
  kit.house = o => Object.assign(site, o);
  kit.material = (name, o) => {
    materials[name] = {
      ...(materials[o.from] || materials[name] || { color: '#cccccc', rough: 0.7 }),
      ...o,
      src: here(),
    };
    if (Object.hasOwn(colors, name))
      Object.assign(materials[name], { own: materials[name].color, color: colors[name] });
    else delete materials[name].own;
  };
  for (const n of Object.keys(colors))
    if (materials[n]) Object.assign(materials[n], { own: materials[n].color, color: colors[n] });
  kit.level = (id, o) => {
    level = {
      id,
      z: need(o.z, `level ${id}: z`),
      ceiling: need(o.ceiling, `level ${id}: ceiling`),
      height: o.height ?? o.ceiling,
      src: here(),
    };
    claim(id, 'level');
    levels.push(level);
  };

  kit.wall = (id, o) => {
    claim(id, 'wall');
    const L = need_level();
    need(o.from, `wall ${id}: from`);
    need(o.to, `wall ${id}: to`);
    [...o.from, ...o.to].forEach(v => need(v, `wall ${id}: from/to`));
    const t = o.thick ?? 0.4,
      len = dist(o.from, o.to);
    if (len < 0.05) return warn(`wall "${id}" has no length`);
    const u = [(o.to[0] - o.from[0]) / len, (o.to[1] - o.from[1]) / len],
      v = [-u[1], u[0]],
      line = o.line || 'center';
    walls.push({
      ...base(id, 'wall'),
      ...o,
      L,
      t,
      len,
      u,
      v,
      a: line === 'left' ? 0 : line === 'right' ? t : t / 2,
      b: line === 'left' ? -t : line === 'right' ? 0 : -t / 2,
      holes: [],
    });
  };
  // what is inside the walls (kit/framing.js), shown by the X-ray button only: `frame` = a recipe for the studs of a wall, `member` = one piece placed by hand, `structure` = objects of the model that are part of the frame anyway, such as rafters one sees
  kit.frame = (wall, o) => {
    if (o.stud) lumber(o.stud);
    recipes.push({ source: 'assumed', ...o, wall, src: here() });
  };
  kit.member = (id, o) => {
    const L = need_level(),
      up = f => (typeof f === 'function' ? (x, y) => L.z + f(x, y) : L.z + f);
    for (const k of 'xyz') need(o[k], `member ${id}: ${k}`);
    sticks.push(
      stick(
        {
          id,
          kind: o.kind || id,
          size: o.size,
          assumed: (o.source || 'assumed') === 'assumed',
          src: here(),
        },
        o.x,
        o.y,
        up(o.z[0]),
        up(o.z[1]),
      ),
    );
  };
  // a drain or vent pipe inside walls, floor or roof, also only in the X-ray view: size = its nominal inches, points = its middle line, heights above the level's floor
  kit.pipe = (id, o) => {
    const L = need_level();
    need(o.points, `pipe ${id}: points`);
    if (!PIPE[o.size])
      throw new Error(`pipe ${id}: size must be one of ${Object.keys(PIPE).join(', ')}`);
    pipes.push({
      id,
      kind: o.kind || 'drain',
      size: o.size,
      r: PIPE[o.size] / 24,
      points: o.points.map(([x, y, z]) => [x, y, L.z + z]),
      assumed: (o.source || 'assumed') === 'assumed',
      src: here(),
    });
  };
  kit.structure = (kind, of) => {
    for (const id of of) bones.push({ kind, id, src: here() });
  };
  const opening = kind => (id, o) => {
    claim(id, kind);
    need(o.in, `${kind} ${id}: in (the wall's name)`);
    need(o.width, `${kind} ${id}: width`);
    if (o.at === undefined && o.center === undefined) need(o.at, `${kind} ${id}: at`);
    const sill = kind === 'window' ? need(o.sill, `window ${id}: sill`) : (o.sill ?? 0),
      head = o.head ?? (kind === 'window' ? need(o.head, `window ${id}: head`) : 6.67);
    openings.push({ ...base(id, kind), ...o, at: o.at ?? o.center - o.width / 2, sill, head });
  };
  kit.window = opening('window');
  kit.door = opening('door');
  kit.opening = opening('opening');
  kit.room = (id, o) => {
    claim(id, 'room');
    const L = need_level();
    rooms.push({
      ...base(id, 'room'),
      name: id,
      floor: 'oak',
      walls: 'paint',
      ceiling: L.ceiling,
      holes: [],
      ...o,
      L,
      outline: ccw(o.rect ? rect(o.rect) : need(o.outline, `room ${id}: rect or outline`)),
    });
  };
  kit.roof = (id, o) => {
    claim(id, 'roof');
    const L = need_level(),
      over = ccw(o.rect ? rect(o.rect) : need(o.outline, `roof ${id}: rect or outline`)),
      z = L.z + (o.z ?? L.ceiling),
      k = (o.pitch ?? 0) / 12,
      xs = over.map(p => p[0]),
      ys = over.map(p => p[1]),
      [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    // each plane is c + gx x + gy y; the roof is the lowest of them, so gables and hips come out by themselves
    const pl = {
        left: [z - k * x0, k, 0],
        right: [z + k * x1, -k, 0],
        bottom: [z - k * y0, 0, k],
        top: [z + k * y1, 0, -k],
      },
      type = o.type || 'flat';
    const planes =
      type === 'flat'
        ? [[z, 0, 0]]
        : type === 'shed'
          ? [pl[need(o.low, `shed roof ${id}: low ('left' | 'right' | 'top' | 'bottom')`)]]
          : type === 'gable'
            ? need(o.ridge, `gable roof ${id}: ridge ('x' | 'y')`) === 'x'
              ? [pl.bottom, pl.top]
              : [pl.left, pl.right]
            : type === 'hip'
              ? Object.values(pl)
              : type === 'hypar'
                ? []
                : null;
    if (!planes || planes.some(p => !p))
      throw new Error(
        `roof ${id}: type must be flat, shed, gable, hip or hypar, and low a side (${here()})`,
      );
    // hypar: straight lines both ways between four corner heights { sw, se, ne, nw }
    const c =
        type === 'hypar' ? need(o.corners, `hypar roof ${id}: corners { sw, se, ne, nw }`) : null,
      hyp =
        c &&
        ((x, y) => {
          const s = (x - x0) / (x1 - x0),
            t = (y - y0) / (y1 - y0);
          return (
            L.z + c.sw * (1 - s) * (1 - t) + c.se * s * (1 - t) + c.ne * s * t + c.nw * (1 - s) * t
          );
        });
    const h = o.overhang ?? 0;
    if (h && !o.rect)
      warn(`roof "${id}": overhang only works with rect; draw the outline out to the edge instead`);
    const edge = h && o.rect ? rect([x0 - h, y0 - h, x1 + h, y1 + h]) : over;
    roofs.push({
      ...base(id, 'roof', { layer: 'roof' }),
      thick: 1,
      top: 'roofing',
      under: 'paint',
      fascia: 'trim',
      ...o,
      L,
      over,
      edge,
      planes,
      zAt: hyp || ((x, y) => Math.min(...planes.map(p => p[0] + p[1] * x + p[2] * y))),
    });
  };
  kit.skylight = (id, o) => {
    claim(id, 'skylight');
    need(o.in, `skylight ${id}: in (the roof's name)`);
    skylights.push({
      ...base(id, 'skylight', { layer: 'roof' }),
      ...o,
      r: rect(need(o.rect, `skylight ${id}: rect`)),
    });
  };
  // ground outside that one walks on, flat or sloping one way; only underfoot, its looks are drawn by other pieces
  kit.ground = (id, o) => {
    claim(id, 'ground');
    const L = need_level(),
      r = need(o.rect, `ground ${id}: rect`),
      z = [].concat(need(o.z, `ground ${id}: z`)),
      y = o.along === 'y',
      [x0, y0, x1, y1] = [
        Math.min(r[0], r[2]),
        Math.min(r[1], r[3]),
        Math.max(r[0], r[2]),
        Math.max(r[1], r[3]),
      ];
    ramps.push({
      P: rect([x0, y0, x1, y1]),
      from: [x0, y0],
      u: y ? [0, 1] : [1, 0],
      L: y ? y1 - y0 : x1 - x0,
      z0: L.z + z[0],
      z1: L.z + z.at(-1),
      ground: true,
    });
  };
  kit.stair = (id, o) => {
    claim(id, 'stair');
    const L = need_level();
    stairs.push({
      ...base(id, 'stair'),
      width: 3,
      mat: 'oak',
      ...o,
      z0: o.z0 ?? L.z,
      z1: o.z1 ?? L.z + L.height,
    });
  };

  // free-form pieces. Inside object() their coordinates are local to the object.
  const world = p =>
    frame
      ? [
          frame.o[0] + frame.u[0] * p[0] + frame.v[0] * p[1],
          frame.o[1] + frame.u[1] * p[0] + frame.v[1] * p[1],
          frame.z + (p[2] || 0),
        ]
      : [p[0], p[1], (level?.z || 0) + (p[2] || 0)];
  const F = () => frame || { o: [0, 0], u: [1, 0], v: [0, 1], z: level?.z || 0 };
  const owner = (o, kind) => {
    if (holder) return holder;
    const h = base(o.id || `${kind}-${++auto}`, kind);
    if (o.id) claim(o.id, kind);
    objects.push(h);
    return h;
  };
  const bump = (o, pts, z) => {
    if (o.solid === true || (o.solid !== false && z[1] - z[0] > 0.3))
      solids.push({
        P: pts.map(p => world([...p, 0]).slice(0, 2)),
        z0: world([0, 0, z[0]])[2],
        z1: world([0, 0, z[1]])[2],
        staged: staged(),
        ...(o.points && z[1] - z[0] > 3.5 && { glass: true }), // a pane as tall as a wall is one, for whoever walks through things
        ...(holder && { on: `${holder.kind} ${holder.id}` }),
      });
  };
  // staging: furniture, lamps and other loose things, which the viewer can leave out. Everything drawn in fn counts as that; `staging: true` on an object, asset or tree does the same for one thing
  kit.staging = fn => {
    const keep = loose;
    loose = true;
    try {
      fn();
    } finally {
      loose = keep;
    }
  };
  // where a lamp gets its power: `at`, z = the middle of its plate on the ceiling or wall, `toward` = away from that. While staging is off, an electrical box shows there in place of a staged lamp
  kit.powerAt = ({ at = [0, 0], z, toward = [0, 0, -1] }) => {
    if (!holder) return;
    const o = world([0, 0, 0]);
    boxes.push({
      by: holder,
      level,
      p: world([...at, z]),
      n: world(toward).map((v, i) => v - o[i]),
    });
  };
  kit.object = (id, o, fn) => {
    if (typeof fn !== 'function')
      throw new Error(`object ${id}: third argument must be a function that draws it (${here()})`);
    stand('object', id, o, fn);
  };
  const stand = (kind, id, o, fn) => {
    claim(id, kind);
    const L = need_level(),
      a = ((o.turn || 0) * Math.PI) / 180,
      keep = [frame, holder];
    holder = base(id, kind, {
      context: !!o.context,
      layer: o.layer,
      ...(o.src && { src: o.src }),
      ...(o.product && { product: o.product }),
      ...(o.door && { door: o.door, leaf: o.leaf, grip: o.grip !== false }),
      ...(o.sets && { sets: o.sets }),
      ...(o.staging && { staged: true }),
      ...(/^[nsew]$/.test(o.front)
        ? { front: o.front }
        : kind === 'asset' && !assets[o.asset]?.overhead && { front: [Math.sin(a), -Math.cos(a)] }), // where to stand to look at it (app/front.js); the library's things are drawn facing -y
    });
    if (o.slide) {
      const [x, y] = o.slide,
        c = Math.cos(a),
        s = Math.sin(a),
        by = [x * c - y * s, x * s + y * c],
        l = Math.hypot(...by),
        u = by.map(q => q / l);
      holder.slides = {
        key: `slide ${id}`,
        door: id,
        kind: 'slide',
        by,
        open: o.open ? 1 : 0,
        wall: { u, v: [-u[1], u[0]] },
      };
    }
    if (o.flip) {
      const [x, y, z] = need(o.flip.at, `${kind} ${id}: flip.at`),
        c = Math.cos(a),
        s = Math.sin(a),
        u = [c, s];
      holder.slides = {
        key: `flip ${id}`,
        door: id,
        kind: 'slide',
        by: [0, 0],
        at: [o.at[0] + x * c - y * s, o.at[1] + x * s + y * c, L.z + (o.z || 0) + z],
        axis: u,
        ang: (need(o.flip.deg, `${kind} ${id}: flip.deg`) * Math.PI) / 180,
        open: o.open ? 1 : 0,
        grip: true,
        wall: { u, v: [-s, c] },
      };
    } // a lever that a click tips about a level line along its own x
    if (o.roll?.top !== undefined) /* a pull of the library has a `roll` of its own, a number */ {
      const c = Math.cos(a),
        s = Math.sin(a);
      holder.slides = {
        key: `roll ${id}`,
        door: id,
        kind: 'slide',
        by: [0, 0],
        top: L.z + (o.z || 0) + need(o.roll.top, `${kind} ${id}: roll.top`),
        lift: need(o.roll.up, `${kind} ${id}: roll.up`),
        ...(o.roll.into !== undefined && { into: L.z + (o.z || 0) + o.roll.into }),
        open: o.open ? 1 : 0,
        grip: true,
        wall: { u: [c, s], v: [-s, c] },
      };
    } // a shade that a click rolls up; `into` = its slats go up one by one and end at that height, in the dark of their box
    holder.at = need(o.at, `${kind} ${id}: at`);
    frame = {
      o: o.at,
      u: [Math.cos(a), Math.sin(a)],
      v: [-Math.sin(a), Math.cos(a)],
      z: L.z + (o.z || 0),
    };
    objects.push(holder);
    try {
      fn();
    } finally {
      [frame, holder] = keep;
    }
  };
  // an asset of this house only, written like those of the library but not shown there: for loose things whose pictures cannot go into the public tool, such as real packaging
  kit.ownAsset = (name, A) => {
    if (Object.hasOwn(ASSETS, name))
      throw new Error(`the library already has an asset "${name}" (${here()})`);
    assets[name] = A;
  };
  // something from the library (kit/assets/index.js): one thing to select, whatever it is made of
  kit.asset = (name, o) => {
    const A = Object.hasOwn(assets, name) ? assets[name] : null;
    if (!A)
      throw new Error(
        `there is no asset "${name}"; the library has ${Object.keys(assets).join(', ')} (${here()})`,
      );
    for (const [n, m] of Object.entries(A.materials || {})) if (!materials[n]) kit.material(n, m);
    if (holder) {
      const keep = frame,
        a = ((o.turn || 0) * Math.PI) / 180,
        { u, v } = frame,
        c = Math.cos(a),
        d = Math.sin(a),
        p = world([...need(o.at, `asset ${name}: at`), o.z || 0]);
      frame = {
        o: [p[0], p[1]],
        u: u.map((q, i) => q * c + v[i] * d),
        v: v.map((q, i) => q * c - u[i] * d),
        z: p[2],
      };
      try {
        A.build(kit, o);
      } finally {
        frame = keep;
      }
      return;
    } // inside an object: part of it, so that several make one thing
    stand('asset', o.id || name, { ...o, asset: name, product: A.product }, () => A.build(kit, o));
    objects.at(-1).asset = name;
  };
  kit.box = o => {
    const m = o.mat || 'white';
    for (const k of 'xyz') {
      need(o[k], `box: ${k}`);
      o[k].forEach(v => need(v, `box: ${k}`));
      if (o[k][1] <= o[k][0]) warn(`box: ${k} runs backwards or is empty`);
    }
    if (o.tip) {
      // leaning: turned about a level line through `at`, [x, z] for axis 'y' or [y, z] for axis 'x'; the top moves toward + for positive degrees
      const c = o.tip.axis === 'x' ? 1 : 0,
        t = (need(o.tip.deg, 'box tip: deg') * Math.PI) / 180,
        [p, q] = need(o.tip.at, 'box tip: at'),
        turn = v => {
          const r = v.slice(),
            a = v[c] - p,
            b = v[2] - q;
          r[c] = p + a * Math.cos(t) + b * Math.sin(t);
          r[2] = q - a * Math.sin(t) + b * Math.cos(t);
          return world(r);
        },
        B = [o.x, o.y, o.z],
        C = (i, j, k) => turn([o.x[i], o.y[j], o.z[k]]),
        l = B.map(v => v[1] - v[0]),
        n = l.indexOf(Math.max(...l)),
        e = [0, 0, 0],
        w = owner(o, 'box');
      e[n] = 1;
      const g = add(C(...e), C(0, 0, 0), -1).map(v => v / l[n]),
        mid = [0, 1, 2].map(k => (C(0, 0, 0)[k] + C(1, 1, 1)[k]) / 2);
      as({ g, at: C(0, 0, 0) }, () => {
        for (let a = 0; a < 3; a++)
          for (const s of [0, 1]) {
            const f = [
              [0, 0],
              [1, 0],
              [1, 1],
              [0, 1],
            ].map(([i, j]) => {
              const v = [0, 0, 0];
              v[a] = s;
              v[(a + 1) % 3] = i;
              v[(a + 2) % 3] = j;
              return C(...v);
            });
            face(
              w,
              m,
              f,
              [0, 1, 2].map(k => f.reduce((x, q) => x + q[k], 0) / 4 - mid[k]),
            );
          }
      });
      if (o.solid === true) warn('a leaning box cannot stop people; add a plain one', w.src);
      return;
    }
    boxIn(owner(o, 'box'), m, F(), o.x, o.y, o.z);
    bump(o, rect([o.x[0], o.y[0], o.x[1], o.y[1]]), o.z);
  };
  // a board standing upright with any outline: drawn from the side, [y, z] with x: [from, to] or [x, z] with y: [from, to]
  const upright = o => {
    const w = owner(o, 'prism'),
      P = ccw(need(o.outline, 'prism: outline')),
      m = o.mat || 'white',
      f = F(),
      k = o.x || o.y,
      at = (p, d) => (o.x ? [d, ...p] : [p[0], d, p[1]]),
      dir = v => [f.u[0] * v[0] + f.v[0] * v[1], f.u[1] * v[0] + f.v[1] * v[1], v[2]];
    if (!(k[1] > k[0])) warn(`prism: ${o.x ? 'x' : 'y'} runs backwards or is empty`, w.src);
    const [a, b] = [0, 1].map(i => [Math.min(...P.map(p => p[i])), Math.max(...P.map(p => p[i]))]),
      run = o.x ? [0, 1, 0] : [1, 0, 0],
      l = [k[1] - k[0], a[1] - a[0], b[1] - b[0]],
      g = [o.x ? [1, 0, 0] : [0, 1, 0], run, [0, 0, 1]][l.indexOf(Math.max(...l))];
    as({ g: dir(g), flat: dir(run), at: world(at([a[0], b[0]], k[0])) }, () => {
      const H = (o.holes || []).map(h => [...ccw(h)].reverse());
      for (const t of triangulate(H.length ? withHoles(P, H) : P))
        for (const i of [0, 1])
          face(
            w,
            m,
            t.map(p => world(at(p, k[i]))),
            dir(o.x ? [i ? 1 : -1, 0, 0] : [0, i ? 1 : -1, 0]),
          );
      for (const E of [P, ...H])
        E.forEach((p, i) => {
          const q = E[(i + 1) % E.length];
          face(
            w,
            m,
            [world(at(p, k[0])), world(at(q, k[0])), world(at(q, k[1])), world(at(p, k[1]))],
            dir(at([q[1] - p[1], p[0] - q[0]], 0)),
          );
        });
    });
    bump(o, o.x ? rect([k[0], a[0], k[1], a[1]]) : rect([a[0], k[0], a[1], k[1]]), b);
  };
  kit.prism = o => {
    if (o.x || o.y) return upright(o);
    const w = owner(o, 'prism'),
      P = ccw(need(o.outline, 'prism: outline')),
      m = o.mat || 'white',
      f = F(),
      z = need(o.z, 'prism: z');
    const xs = P.map(p => p[0]),
      ys = P.map(p => p[1]),
      l = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), z[1] - z[0]],
      g = [
        [...f.u, 0],
        [...f.v, 0],
        [0, 0, 1],
      ][l.indexOf(Math.max(...l))];
    as({ g, flat: l[0] >= l[1] ? [...f.u, 0] : [...f.v, 0], at: world([...P[0], z[0]]) }, () => {
      const H = (o.holes || []).map(h => [...ccw(h)].reverse());
      for (const t of triangulate(H.length ? withHoles(P, H) : P))
        for (const k of [0, 1])
          face(
            w,
            m,
            t.map(p => world([...p, z[k]])),
            [0, 0, k ? 1 : -1],
          );
      for (const P of H)
        if (P.length >= 24 && holder) {
          const R = [...P, P[0]],
            l = [0];
          R.forEach((p, i) => {
            if (i) l.push(l[i - 1] + dist(p, R[i - 1]));
          });
          kit.cloth({
            grid: [R.length, 2, z.flatMap(h => R.flatMap(p => [...p, h]))],
            uv: z.flatMap(h => l.flatMap(s => [s, h])),
            mat: m,
            around: true,
            smooth: false,
          });
        } else
          P.forEach((p, i) => {
            const q = P[(i + 1) % P.length],
              n = [q[1] - p[1], p[0] - q[0]];
            face(
              w,
              m,
              [world([...p, z[0]]), world([...q, z[0]]), world([...q, z[1]]), world([...p, z[1]])],
              [f.u[0] * n[0] + f.v[0] * n[1], f.u[1] * n[0] + f.v[1] * n[1], 0],
            );
          }); // the insides of the holes; a round one is one sheet, so its shade runs on evenly
      let run = 0;
      P.forEach((p, i) => {
        const q = P[(i + 1) % P.length],
          n = [q[1] - p[1], p[0] - q[0]],
          A = world([...p, 0]),
          s = run,
          side = () =>
            face(
              w,
              m,
              [world([...p, z[0]]), world([...q, z[0]]), world([...q, z[1]]), world([...p, z[1]])],
              [f.u[0] * n[0] + f.v[0] * n[1], f.u[1] * n[0] + f.v[1] * n[1], 0],
            );
        run += Math.hypot(...n);
        if (o.wrap)
          as({ wrap: true, uv: c => [s + Math.hypot(c[0] - A[0], c[1] - A[1]), c[2]] }, side);
        else side();
      });
    });
    bump(o, P, z);
  };
  // surface between two rings; smooth normals
  function rings(w, mat, A, B, nor, dyn) {
    const p = part(w, mat, dyn),
      n = A.length - 1,
      s = p.pos.length / 3;
    for (let i = 0; i <= n; i++)
      for (const [R, v] of [
        [A, 0],
        [B, 1],
      ]) {
        p.pos.push(...R[i]);
        p.nor.push(...nor[i]);
        p.uv.push((i / n) * dist(A[0], A[n >> 1]) * 1.57, v * Math.hypot(...add(B[0], A[0], -1)));
      }
    for (let i = 0; i < n; i++) {
      const a = s + i * 2;
      p.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const rod = (w, mat, a, b, r0, r1, seg = 20, dyn) => {
    const d = add(b, a, -1),
      L = Math.hypot(...d) || 1,
      D = d.map(v => v / L),
      h = Math.abs(D[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1],
      X = [D[1] * h[2] - D[2] * h[1], D[2] * h[0] - D[0] * h[2], D[0] * h[1] - D[1] * h[0]],
      xl = Math.hypot(...X),
      U = X.map(v => v / xl),
      V = [D[1] * U[2] - D[2] * U[1], D[2] * U[0] - D[0] * U[2], D[0] * U[1] - D[1] * U[0]];
    const N = Array.from({ length: seg + 1 }, (_, i) => {
        const t = (i / seg) * Math.PI * 2;
        return U.map((x, k) => x * Math.cos(t) + V[k] * Math.sin(t));
      }),
      A = N.map(n => add(a, n, r0)),
      B = N.map(n => add(b, n, r1));
    rings(w, mat, A, B, N, dyn);
    if (r0 > 0)
      face(
        w,
        mat,
        A.slice(0, -1),
        D.map(v => -v),
        dyn,
      );
    if (r1 > 0) face(w, mat, B.slice(0, -1), D, dyn);
  };
  // a pocket door as really fitted. `jamb`: a wood post where it closes, with a groove that takes the door's edge, and two rubber bumpers. `lock` = the metal of a privacy set: a flush pull on both sides, in one plate with
  // a thumb turn (on the `lockSide`, 'left' by default) or a slot to open it from outside in an emergency, the plate with a pull in the door's edge, a bolt and its strike in the jamb. Sizes as sold: plates 2 1/2" x 7 1/4", 2 3/4" in from the edge. k = 1 when it closes toward the wall's end
  function pocketSet(o, w, { s0, s1, z1, mid, th, k, isOpen, leafMat, trim, P, B }) {
    const side = o.lockSide === 'right' ? -1 : 1,
      end = k > 0 ? s1 : s0,
      back = k > 0 ? s0 : s1,
      base = o.jamb ? 0.0625 : 0,
      lip = 0.042,
      lead = end - k * (base + (o.jamb ? 0.008 : 0)),
      S = (a, b) => (a < b ? [a, b] : [b, a]),
      travel = Math.abs(lead - back) - 0.045,
      by = w.u.map(v => -k * v * travel),
      dyn = { key: o.id, door: o.id, kind: 'slide', by, open: isOpen },
      Z = [0.021, z1 - 0.012],
      u = [...w.u, 0],
      v = [...w.v, 0],
      neg = a => a.map(x => -x),
      c = lead - (k * 2.75) / 12,
      zc = o.lockHeight ?? 3.33,
      m = o.lock;
    if (o.jamb) {
      const g = th / 2 + 0.01;
      B(trim, S(end, end - k * base), [mid - g, mid + g], [0, z1]);
      for (const d of [
        [w.b, mid - g],
        [mid + g, w.a],
      ])
        B(trim, S(end, end - k * (base + lip)), d, [0, z1]);
      for (const z of [0.7, z1 - 0.7])
        rod(
          o,
          'black',
          P(end - k * base, mid, z),
          P(end - k * (base + 0.008), mid, z),
          0.02,
          0.02,
          16,
        );
    }
    if (!m) return B(leafMat, S(back, lead), [mid - th / 2, mid + th / 2], Z, dyn);
    // the leaf, with its two recesses; one piece of wood, so the grain runs on around them
    const R = [c - 0.068, c + 0.068],
      H = [zc - 0.085, zc + 0.255],
      [a, b] = S(back, lead),
      deep = 0.036,
      frame = (mat, A, h, d, out, own = dyn) => {
        for (const [s, z] of [
          [A, [h[0], H[0]]],
          [A, [H[1], h[1]]],
          [[A[0], R[0]], H],
          [[R[1], A[1]], H],
        ])
          face(
            o,
            mat,
            [P(s[0], d, z[0]), P(s[1], d, z[0]), P(s[1], d, z[1]), P(s[0], d, z[1])],
            out,
            own,
          );
      };
    as({ g: [0, 0, 1], at: P(a, mid, Z[0]) }, () => {
      for (const q of [1, -1]) frame(leafMat, [a, b], Z, mid + (q * th) / 2, q > 0 ? v : neg(v));
      const D = [mid - th / 2, mid + th / 2];
      for (const [s, n] of [
        [a, neg(u)],
        [b, u],
      ])
        face(
          o,
          leafMat,
          [P(s, D[0], Z[0]), P(s, D[1], Z[0]), P(s, D[1], Z[1]), P(s, D[0], Z[1])],
          n,
          dyn,
        );
      for (const [z, n] of [
        [Z[0], [0, 0, -1]],
        [Z[1], [0, 0, 1]],
      ])
        face(o, leafMat, [P(a, D[0], z), P(b, D[0], z), P(b, D[1], z), P(a, D[1], z)], n, dyn);
    });
    const zt = zc - 0.195,
      turns = `${o.id} lock`,
      spin = { ...dyn, key: `${o.id} turn`, turns, at: P(c, mid, zt), axis: w.v, ang: Math.PI / 2 };
    const held = grip(dyn);
    for (const q of [1, -1]) {
      const f = mid + (q * th) / 2,
        p = f + q * 0.009,
        n = q > 0 ? v : neg(v),
        A = [c - 1.25 / 12, c + 1.25 / 12],
        h = [zc - 3.625 / 12, zc + 3.625 / 12],
        quad = (pts, out) => face(o, m, pts, out, held);
      frame(m, A, h, p, n, held);
      for (const [s, out] of [
        [A[0], neg(u)],
        [A[1], u],
      ])
        quad([P(s, f, h[0]), P(s, p, h[0]), P(s, p, h[1]), P(s, f, h[1])], out);
      for (const [z, out] of [
        [h[0], [0, 0, -1]],
        [h[1], [0, 0, 1]],
      ])
        quad([P(A[0], f, z), P(A[1], f, z), P(A[1], p, z), P(A[0], p, z)], out);
      const i = f - q * deep;
      quad([P(R[0], i, H[0]), P(R[1], i, H[0]), P(R[1], i, H[1]), P(R[0], i, H[1])], n);
      for (const [s, out] of [
        [R[0], u],
        [R[1], neg(u)],
      ])
        quad([P(s, i, H[0]), P(s, p, H[0]), P(s, p, H[1]), P(s, i, H[1])], out);
      for (const [z, out] of [
        [H[0], [0, 0, 1]],
        [H[1], [0, 0, -1]],
      ])
        quad([P(R[0], i, z), P(R[1], i, z), P(R[1], p, z), P(R[0], p, z)], out);
      if (q === side) {
        rod(o, m, P(c, p, zt), P(c, p + q * 0.012, zt), 0.05, 0.047, 32, spin);
        rod(o, m, P(c, p + q * 0.012, zt), P(c, p + q * 0.035, zt), 0.0105, 0.0105, 16, spin);
        B(
          m,
          [c - 0.011, c + 0.011],
          S(p + q * 0.03, p + q * 0.068),
          [zt - 0.048, zt + 0.048],
          spin,
        );
      } // upright: open; level: locked
      else {
        rod(o, m, P(c, p, zt), P(c, p + q * 0.006, zt), 0.03, 0.028, 28, spin);
        B(
          'black',
          [c - 0.004, c + 0.004],
          S(p + q * 0.006, p + q * 0.0065),
          [zt - 0.019, zt + 0.019],
          spin,
        );
      }
    }
    const E = [mid - 7 / 192, mid + 7 / 192],
      ze = zc - 0.04;
    B(m, S(lead, lead + k * 0.003), E, [ze - 0.24, ze + 0.24], held);
    B(
      'black',
      S(lead + k * 0.003, lead + k * 0.0034),
      [mid - 0.021, mid + 0.021],
      [ze + 0.01, ze + 0.18],
      held,
    );
    B(
      m,
      S(lead + k * 0.0034, lead + k * 0.0055),
      [mid - 0.018, mid + 0.018],
      [ze + 0.013, ze + 0.177],
      held,
    ); // the edge plate and the pull that folds out of it
    const out = 0.045;
    B(
      m,
      S(lead - k * out, lead + k * 0.002),
      [mid - 0.014, mid + 0.014],
      [zt - 0.032, zt + 0.032],
      { ...dyn, key: `${o.id} bolt`, turns, shift: w.u.map(x => x * k * out) },
    );
    if (o.jamb) {
      const j = end - k * base,
        zs = [zt - 0.146, zt + 0.146];
      B(m, S(j, j - k * 0.002), E, zs);
      B(
        'black',
        S(j - k * 0.002, j - k * 0.0024),
        [mid - 0.018, mid + 0.018],
        [zt - 0.04, zt + 0.04],
      );
    }
  }
  // a round bar with slanted grooves for grip. Real grooves; the soft light takes it for a plain round bar (flat)
  const knurl = (
    w,
    mat,
    a,
    b,
    r,
    dyn,
    n = Math.max(12, Math.round(r * 560)),
    depth = Math.min(0.0045, r * 0.09),
  ) => {
    const d = add(b, a, -1),
      L = Math.hypot(...d),
      D = d.map(v => v / L),
      h = Math.abs(D[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1],
      X = [D[1] * h[2] - D[2] * h[1], D[2] * h[0] - D[0] * h[2], D[0] * h[1] - D[1] * h[0]],
      xl = Math.hypot(...X),
      U = X.map(v => v / xl),
      V = [D[1] * U[2] - D[2] * U[1], D[2] * U[0] - D[0] * U[2], D[0] * U[1] - D[1] * U[0]];
    const p = part(w, mat, dyn, 'knurl'),
      flat = (p.flat ||= { pos: [], nor: [] }),
      first = p.pos.length / 3,
      m = n * 6,
      turn = Math.tan(Math.PI / 7) / r,
      k = Math.max(2, Math.ceil((L * turn) / 0.12)),
      ends = [];
    for (let i = 0; i <= k; i++) {
      const z = (L * i) / k,
        ring = [];
      for (let j = 0; j <= m; j++) {
        const t = (j / m) * 2 * Math.PI + z * turn,
          c = (j / m) * n * 2 * Math.PI,
          q = r - depth * (0.5 - 0.5 * Math.cos(c)),
          s = depth * 0.5 * n * Math.sin(c),
          R = U.map((x, e) => x * Math.cos(t) + V[e] * Math.sin(t)),
          T = U.map((x, e) => -x * Math.sin(t) + V[e] * Math.cos(t)),
          N = R.map((x, e) => x + (s / r) * T[e] - s * turn * D[e]),
          l = Math.hypot(...N),
          o = add(a, D, z),
          P = add(o, R, q);
        ring.push(P);
        p.pos.push(...P);
        p.nor.push(...N.map(v => v / l));
        p.uv.push(t * r, z);
        flat.pos.push(...add(o, R, r));
        flat.nor.push(...R);
      }
      if (i === 0 || i === k) ends.push(ring.slice(0, -1));
    }
    for (let i = 0; i < k; i++)
      for (let j = 0; j < m; j++) {
        const e = first + i * (m + 1) + j,
          f = e + 1,
          g = e + m + 1;
        p.idx.push(e, f, g + 1, e, g + 1, g);
      }
    face(
      w,
      mat,
      ends[0],
      D.map(v => -v),
      dyn,
    );
    face(w, mat, ends[1], D, dyn);
  };
  kit.cyl = o => {
    need(o.r, 'cyl: r');
    rod(
      owner(o, 'cyl'),
      o.mat || 'white',
      world([...need(o.at, 'cyl: at'), need(o.z, 'cyl: z')[0]]),
      world([...o.at, o.z[1]]),
      o.r,
      o.r2 ?? o.r,
      o.seg || 28,
    );
    bump(o, rect([o.at[0] - o.r, o.at[1] - o.r, o.at[0] + o.r, o.at[1] + o.r]), o.z);
  };
  kit.rod = o =>
    rod(
      owner(o, 'rod'),
      o.mat || 'steel',
      world(need(o.from, 'rod: from')),
      world(need(o.to, 'rod: to')),
      need(o.r, 'rod: r'),
      o.r,
      o.seg || 12,
    );

  kit.knurl = o =>
    knurl(
      owner(o, 'knurl'),
      o.mat || 'steel',
      world(need(o.from, 'knurl: from')),
      world(need(o.to, 'knurl: to')),
      need(o.r, 'knurl: r'),
      null,
      o.grooves,
    );

  // turned on a wheel, such as a pot: profile = [[radius, z], ...] from the middle of the foot, up the outside, over the rim and down the inside
  // `even: true` on a tube or lathe: the soft light gets one grid around it, like cloth, instead of one for each way it faces, which shows as facets on something slim and shiny seen from close by. At least 8 nodes around, so its two ends are joined (`smooth` in app/light-core.js)
  const evenly = (w, m) => {
      const p = part(w, m, null, 'even');
      p.weave ||= [];
      p.shade ||= [];
      p.flat = { pos: p.pos, nor: p.nor };
      return p;
    },
    AROUND = 1.5,
    ALONG = 2;
  // a round bar bent along points, in one piece, so its bends are smooth
  kit.tube = o => {
    const w = owner(o, 'tube'),
      m = o.mat || 'steel',
      r = need(o.r, 'tube: r'),
      n = o.seg || 16,
      Q = need(o.points, 'tube: points')
        .map(world)
        .filter((q, i, a) => !i || Math.hypot(...add(q, a[i - 1], -1)) > 1e-5);
    if (Q.length < 2) throw new Error(`tube: needs two different points (${here()})`);
    const unit = a => {
        const l = Math.hypot(...a) || 1;
        return a.map(v => v / l);
      },
      cross = (a, b) => [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
      ],
      D = Q.slice(1).map((q, i) => unit(add(q, Q[i], -1))),
      p = o.even ? evenly(w, m) : part(w, m),
      first = p.pos.length / 3,
      sheet = o.even && p.weave.length ? p.weave.at(-3) + 1 : 0;
    let u = unit(cross(D[0], Math.abs(D[0][2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])),
      run = 0;
    const rings = [];
    Q.forEach((q, i) => {
      const a = D[Math.max(0, i - 1)],
        b = D[Math.min(D.length - 1, i)],
        t = unit(add(a, b, 1)),
        k = 1 / Math.max(0.5, dot(t, a));
      if (i) run += Math.hypot(...add(q, Q[i - 1], -1));
      u = unit(add(u, t, -dot(u, t)));
      const v = cross(t, u),
        out = unit(add(b, a, -1)),
        ring = []; // k: a ring at a bend is stretched toward the outside, so the bar keeps its thickness
      for (let j = 0; j <= n; j++) {
        const c = (j / n) * 2 * Math.PI,
          N = [0, 1, 2].map(x => u[x] * Math.cos(c) + v[x] * Math.sin(c)),
          s = k > 1.0001 ? dot(N, out) * (k - 1) : 0,
          P = q.map((x, y) => x + (N[y] + out[y] * s) * r);
        ring.push(P);
        p.pos.push(...P);
        p.nor.push(...N);
        p.uv.push((j / n) * 2 * Math.PI * r, run);
        if (o.even) {
          p.weave.push(sheet, (j / n) * AROUND, run * ALONG);
          p.shade.push(1);
        }
      }
      rings.push(ring.slice(0, n));
    });
    for (let i = 0; i < Q.length - 1; i++)
      for (let j = 0; j < n; j++) {
        const a = first + i * (n + 1) + j,
          b = a + 1,
          c = a + n + 1,
          d = c + 1;
        p.idx.push(a, b, d, a, d, c);
      }
    face(
      w,
      m,
      rings[0],
      D[0].map(v => -v),
    );
    face(w, m, rings.at(-1), D.at(-1));
  };
  // a glowing bulb, a ball or a flattened one: r = half its width, h = its height, at/z = its middle. It lights the room, and E switches everything that glows in its object
  kit.bulb = o => {
    if (!holder) throw new Error(`bulb: put it in an object, which is what E switches (${here()})`);
    const r = need(o.r, 'bulb: r'),
      h = (o.h ?? r * 2) / 2,
      at = need(o.at, 'bulb: at'),
      z = need(o.z, 'bulb: z'),
      id = `${holder.kind} ${holder.id}`,
      mat = `bulb ${id}`,
      n = 20;
    kit.material(mat, {
      color: o.color || (o.kelvin ? hex(warm(o.kelvin)) : '#ffdfb5'),
      rough: 0.4,
      glow: o.power ?? 14,
      lamp: true,
    });
    if (o.beam) {
      // a spotlight: a round lens at `at` that shines along `toward` (a direction), `beam` degrees wide, soft toward its edge. The light starts just in front of the lens
      const d = need(o.toward, 'bulb: toward'),
        l = Math.hypot(...d),
        u = d.map(v => v / l),
        p = [...at, z],
        to = k => p.map((v, i) => v + u[i] * k),
        a = world(to(r + 0.012)),
        e = world(to(r + 1.012)),
        half = (o.beam * Math.PI) / 360;
      if (!o.hidden)
        kit.rod({ from: p, to: to(0.006), r: o.lens ?? r, mat, seg: 32, solid: false });
      lamps.push({
        id,
        mat,
        at: a,
        r,
        h: r,
        share: o.share ?? 1,
        door: o.door,
        day: o.day,
        staged: staged(),
        dir: e.map((v, i) => v - a[i]),
        cone: [Math.cos(half), Math.cos(half * (1 - (o.soft ?? 0.45)))],
      });
      return;
    }
    if (!o.hidden) {
      const m = 40,
        row = i => {
          const a = Math.min(0.998, Math.max(0.002, i / n)) * Math.PI;
          return Array.from({ length: m + 1 }, (_, j) => {
            const b = ((j % m) / m) * 2 * Math.PI;
            return [
              at[0] + r * Math.sin(a) * Math.cos(b),
              at[1] + r * Math.sin(a) * Math.sin(b),
              z - h * Math.cos(a),
            ];
          }).flat();
        };
      kit.cloth({
        grid: [m + 1, n + 1, Array.from({ length: n + 1 }, (_, i) => row(i)).flat()],
        mat,
        around: true,
        smooth: false,
      });
    }
    /* one sheet, so that daylight on it has no seams while it is off */ lamps.push({
      id,
      mat,
      at: world([...at, z]),
      r,
      h,
      share: o.share ?? 1,
      door: o.door,
      day: o.day,
      staged: staged(),
      part: o.hidden || o.part,
    }); // part: one of several that make one light, such as a strip; door: lit while that door stands open, as in a fridge
  };
  // wiring. A switch asset names its paddles with `paddle(place, [x, y, z])`, place = 0, 1, ... from the left as one faces the plate. `circuit` says what they do: feeds = names of lamps or other things (a fan), at = [[plate, place], ...], one for each switch that works them (two = a 3-way pair, three = a 4-way)
  kit.paddle = (place, at, led, rock) => {
    if (holder) paddles.push({ plate: holder.id, place, at: world(at), led, rock });
  }; // rock = [material, material] of the two shapes of a paddle that tips: the first shows while its circuit is on, the other while it is off; led = the material of a little light on it that shows whether its circuit is on
  // for the electrical drawings (app/drawings.js): breaker = one line of the electrical panel; device = an outlet, wire box or built-in thing with power, `of` = the asset or object it stands for, which gives its place (or at + z), `faces` = the side it is used from; fixture = a type of light, tagged A, B, ..., `of` = the lamps of that type
  kit.drawings = o => {
    Object.assign(sheets, o);
  }; // open = what the plans do not show yet (short texts), panel = a sentence about the panel's size, plates = { 'switch plate': 'its name for the builder' }
  kit.breaker = (id, o) => {
    claim(id, 'breaker');
    breakers.push({
      id,
      ...o,
      name: need(o.name, `breaker ${id}: name`),
      amps: need(o.amps, `breaker ${id}: amps`),
      src: here(),
    });
  };
  kit.device = (id, o) => {
    claim(id, 'device');
    devices.push({ id, kind: 'outlet', n: 1, ...o, src: here() });
  };
  // construction details (kit/detail.js): numbered by the cell they get on their page, in the order they are written, so add new ones at the end. `for` = the reminders it draws
  kit.detail = (id, o) => {
    claim(id, 'detail');
    need(o.scale, `detail ${id}: scale`);
    need(o.show, `detail ${id}: show`);
    const c = compose({ id, for: [], ...o, ...numberAt(details, o.cells), src: here() });
    delete c.draw;
    details.push(c);
    for (const p of c.problems) warn(`detail "${id}": ${p}`, c.src);
  };
  kit.fixture = (tag, o) => {
    claim(tag, 'fixture');
    fixtures.push({ tag, ...o, of: need(o.of, `fixture ${tag}: of`), src: here() });
  };
  kit.circuit = (id, o) => {
    claim(id, 'circuit');
    circuits.push({
      id,
      name: o.name || id,
      note: o.note,
      breaker: o.breaker,
      load: o.load,
      feeds: need(o.feeds, `circuit ${id}: feeds`),
      at: need(o.at, `circuit ${id}: at`).map(([plate, place = 0, kind]) => ({
        plate,
        place,
        kind,
      })),
      src: here(),
    });
  };
  // cloth and other soft shapes: grid = [across, along, points as x, y, z after each other], seen from the side where across x along points at you (flip: the other).
  // around: the first and last point of each row are the same. The soft light takes a smoothed copy (flat) with one grid along the cloth (weave: number of the sheet, feet across, feet along); shade darkens the folds it is too coarse to see
  // light: points of a plainer shape on the same grid for the soft light to use, when the folds are too deep to smooth away, as between stacked towels
  // (cloth keeps to itself: its light data runs point by point, so no other piece of the same material may join in)
  kit.cloth = o => {
    const w = owner(o, 'cloth'),
      [nx, ny, Q] = need(o.grid, 'cloth: grid'),
      p = part(w, o.mat || 'white linen', null, 'cloth'),
      flat = (p.flat ||= { pos: [], nor: [] }),
      shade = (p.shade ||= []),
      weave = (p.weave ||= []),
      sheet = weave.length ? weave.at(-3) + 1 : 0,
      n = nx * ny,
      s = o.flip ? -1 : 1,
      W = o.around;
    if (Q.length !== n * 3)
      throw new Error(`cloth: ${n} points expected, not ${Q.length / 3} (${here()})`);
    if (o.uv && o.uv.length !== n * 2)
      throw new Error(`cloth: uv needs ${n * 2} numbers, not ${o.uv.length} (${here()})`);
    let P = new Float64Array(n * 3);
    for (let k = 0; k < n; k++) P.set(world([Q[k * 3], Q[k * 3 + 1], Q[k * 3 + 2]]), k * 3);
    const at = (i, j) =>
        (j < 0 ? 0 : j >= ny ? ny - 1 : j) * nx +
        (W ? (i + nx - 1) % (nx - 1) : i < 0 ? 0 : i >= nx ? nx - 1 : i),
      normals = P => {
        const N = new Float64Array(n * 3);
        for (let j = 0; j < ny; j++)
          for (let i = 0; i < nx; i++) {
            const [a, b, c, d] = [
                at(i - 1, j) * 3,
                at(i + 1, j) * 3,
                at(i, j - 1) * 3,
                at(i, j + 1) * 3,
              ],
              u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]],
              v = [P[d] - P[c], P[d + 1] - P[c + 1], P[d + 2] - P[c + 2]],
              x = u[1] * v[2] - u[2] * v[1],
              y = u[2] * v[0] - u[0] * v[2],
              z = u[0] * v[1] - u[1] * v[0],
              l = Math.hypot(x, y, z) * s || 1,
              k = (j * nx + i) * 3;
            if (l === 1 && !x && !y && !z) N[k + 2] = 1;
            else {
              N[k] = x / l;
              N[k + 1] = y / l;
              N[k + 2] = z / l;
            }
          }
        return N;
      };
    const blur = (P, times) => {
      for (let t = 0; t < times; t++) {
        const R = new Float64Array(n * 3);
        for (let j = 0; j < ny; j++)
          for (let i = 0; i < nx; i++) {
            const k = (j * nx + i) * 3,
              e = !W && (i === 0 || i === nx - 1),
              f = j === 0 || j === ny - 1,
              l = e ? 0 : at(i - 1, j) * 3,
              r = e ? 0 : at(i + 1, j) * 3,
              d = f ? 0 : at(i, j - 1) * 3,
              u = f ? 0 : at(i, j + 1) * 3,
              m = 5 - (e ? 2 : 0) - (f ? 2 : 0);
            for (let c = 0; c < 3; c++) {
              let a = P[k + c];
              if (!e) a = a + P[l + c] + P[r + c];
              if (!f) a = a + P[d + c] + P[u + c];
              R[k + c] = a / m;
            }
          }
        P = R;
      }
      /* plain sums: this runs a dozen times over every point of every cushion */ return P;
    };
    const N = normals(P),
      B = o.smooth === false ? [] : [blur(P, 2), blur(P, 10)],
      S = o.light
        ? Float64Array.from(
            Array.from({ length: n }, (_, k) => world(o.light.slice(k * 3, k * 3 + 3))).flat(),
          )
        : o.smooth === false
          ? P
          : blur(P, 4),
      NS = o.smooth === false && !o.light ? N : normals(S),
      first = p.pos.length / 3;
    const run = (m, at) => {
        let l = 0;
        return Array.from({ length: m }, (_, i) => {
          if (i) {
            const a = at(i - 1) * 3,
              b = at(i) * 3;
            l += Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]);
          }
          return l;
        });
      },
      ax = run(nx, i => (ny >> 1) * nx + i),
      ay = run(ny, j => j * nx + (nx >> 1));
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const k = (j * nx + i) * 3,
          a = [N[k], N[k + 1], N[k + 2]],
          deep =
            B.reduce(
              (t, b, q) =>
                t +
                ((b[k] - P[k]) * a[0] +
                  (b[k + 1] - P[k + 1]) * a[1] +
                  (b[k + 2] - P[k + 2]) * a[2]) *
                  [14, 5][q],
              0,
            ) * (o.crease ?? 1);
        p.pos.push(P[k], P[k + 1], P[k + 2]);
        p.nor.push(...a);
        if (o.uv) p.uv.push(o.uv[(j * nx + i) * 2], o.uv[(j * nx + i) * 2 + 1]);
        else p.uv.push(ax[i], ay[j]);
        flat.pos.push(S[k], S[k + 1], S[k + 2]);
        flat.nor.push(NS[k], NS[k + 1], NS[k + 2]);
        weave.push(sheet, ax[i], ay[j]);
        shade.push(
          (o.shade?.[j * nx + i] ?? 1) *
            (o.smooth === false
              ? 1
              : Math.max(
                  o.crease > 1 ? 0.3 : 0.5,
                  Math.min(
                    1.06,
                    1 - Math.max(-0.05, deep) + 0.3 * (a[2] - NS[k + 2]) + 0.1 * (a[0] - NS[k]),
                  ),
                )),
        );
      }
    const quad = (a, b, c, d) => {
      if (s > 0) p.idx.push(a, b, c, a, c, d);
      else p.idx.push(a, c, b, a, d, c);
    };
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const a = first + j * nx + i;
        quad(a, a + 1, a + nx + 1, a + nx);
      }
    if (o.solid) {
      const r = [0, 1, 2].map(c => {
        let a = 1e9,
          b = -1e9;
        for (let k = c; k < Q.length; k += 3) {
          a = Math.min(a, Q[k]);
          b = Math.max(b, Q[k]);
        }
        return [a, b];
      });
      bump(o, rect([r[0][0], r[1][0], r[0][1], r[1][1]]), r[2]);
    }
  };
  // woven cane with real holes: strands in six directions, as on a chair, cut to `outline` (convex, in the sheet's own flat coordinates [s, t]) and laid on the surface `at(s, t)` = [x, y, z].
  // hole = distance between holes; bend = pieces per strand, more for a curved surface. For the soft light each side is one sheet, like cloth
  kit.cane = o => {
    const w = owner(o, 'cane'),
      P = ccw(need(o.outline, 'cane: outline')),
      at = need(o.at, 'cane: at'),
      h = o.hole ?? 1 / 24,
      K = o.bend ?? 6,
      p = part(w, o.mat || 'cane', null, 'cane'),
      W = (p.weave ||= []),
      sheet = W.length ? W.at(-3) + 1 : 0,
      xs = P.map(q => q[0]),
      ys = P.map(q => q[1]),
      [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)],
      R = Math.hypot(x1 - x0, y1 - y0) + h,
      mx = (x0 + x1) / 2,
      my = (y0 + y1) / 2;
    const spot = (s, t) => {
      const e = 0.004,
        a = world(at(s, t)),
        b = add(world(at(s + e, t)), a, -1),
        c = add(world(at(s, t + e)), a, -1),
        n = [b[1] * c[2] - b[2] * c[1], b[2] * c[0] - b[0] * c[2], b[0] * c[1] - b[1] * c[0]],
        l = Math.hypot(...n);
      return [a, n.map(v => v / l)];
    };
    const strand = (n, c, wide, lift) => {
      const d = [-n[1], n[0]],
        m = [n[0] * c, n[1] * c],
        k = (mx - m[0]) * d[0] + (my - m[1]) * d[1];
      let a = k - R,
        b = k + R;
      for (let i = 0; i < P.length; i++) {
        const A = P[i],
          B = P[(i + 1) % P.length],
          q = [A[1] - B[1], B[0] - A[0]],
          v = (m[0] - A[0]) * q[0] + (m[1] - A[1]) * q[1],
          g = d[0] * q[0] + d[1] * q[1];
        if (Math.abs(g) < 1e-9) {
          if (v < 0) return;
        } else if (g > 0) a = Math.max(a, -v / g);
        else b = Math.min(b, -v / g);
      }
      if (b - a < h * 0.2) return;
      const L = Math.max(1, Math.ceil((K * (b - a)) / Math.max(x1 - x0, y1 - y0)));
      for (const side of [1, -1]) {
        const first = p.pos.length / 3;
        for (let i = 0; i <= L; i++)
          for (const e of [-0.5, 0.5]) {
            const r = a + ((b - a) * i) / L,
              s = m[0] + d[0] * r + n[0] * wide * e,
              t = m[1] + d[1] * r + n[1] * wide * e,
              [q, N] = spot(s, t);
            p.pos.push(...add(q, N, side * 0.001 + lift));
            p.nor.push(...N.map(v => v * side));
            p.uv.push(s, t);
            W.push(sheet + (side < 0 ? 1 : 0), s, t);
          }
        for (let i = 0; i < L; i++) {
          const j = first + i * 2;
          if (side < 0) p.idx.push(j, j + 1, j + 3, j, j + 3, j + 2);
          else p.idx.push(j, j + 3, j + 1, j, j + 2, j + 3);
        }
      }
    };
    for (let i = Math.ceil(x0 / h); i * h <= x1; i++)
      for (const e of [-0.12, 0.12]) strand([1, 0], (i + e) * h, h * 0.15, 0);
    for (let i = Math.ceil(y0 / h); i * h <= y1; i++)
      for (const e of [-0.12, 0.12]) strand([0, 1], (i + e) * h, h * 0.15, 0.0005);
    const D = Math.SQRT1_2,
      far =
        Math.ceil(
          (Math.max(Math.abs(x0), Math.abs(x1)) + Math.max(Math.abs(y0), Math.abs(y1))) / h,
        ) + 1;
    for (let i = -far; i <= far; i++) {
      strand([D, D], (i + 0.5) * h * D, h * 0.17, 0.001);
      strand([D, -D], (i + 0.5) * h * D, h * 0.17, -0.0005);
    }
    p.flat = { pos: p.pos, nor: p.nor };
    p.shade ||= [];
    while (p.shade.length < p.pos.length / 3) p.shade.push(1);
  };
  kit.lathe = o => {
    const w = owner(o, 'lathe'),
      Q = need(o.profile, 'lathe: profile'),
      [cx, cy] = need(o.at, 'lathe: at'),
      n = o.seg || 32,
      R = Math.max(...Q.map(q => q[0])),
      wide = Math.max(1, Math.round((2 * Math.PI * R) / 3)) * 3,
      p = o.even ? evenly(w, o.mat || 'white') : part(w, o.mat || 'white'),
      f = F();
    let sheet = o.even && p.weave.length ? p.weave.at(-3) + 1 : 0; // patterns repeat every 3 feet or so: a whole number of times around leaves no seam
    const N = Q.slice(1).map((q, i) => {
        const d = [q[0] - Q[i][0], q[1] - Q[i][1]],
          l = Math.hypot(...d) || 1;
        return [d[1] / l, -d[0] / l];
      }),
      soft = (a, b) => {
        if (!b || a[0] * b[0] + a[1] * b[1] < 0.75) return a;
        const s = [a[0] + b[0], a[1] + b[1]],
          l = Math.hypot(...s);
        return s.map(v => v / l);
      };
    let run = 0;
    N.forEach((m, i) => {
      const A = Q[i],
        B = Q[i + 1],
        l = dist(A, B),
        s = p.pos.length / 3;
      if (o.even && i && soft(m, N[i - 1]) === m) sheet++;
      /* a new grid past every sharp edge */ for (let k = 0; k <= n; k++) {
        const a = (k / n) * 2 * Math.PI,
          c = Math.cos(a),
          t = Math.sin(a);
        for (const [q, e, v] of [
          [A, soft(m, N[i - 1]), run],
          [B, soft(m, N[i + 1]), run + l],
        ]) {
          p.pos.push(...world([cx + c * q[0], cy + t * q[0], q[1]]));
          const x = c * e[0],
            y = t * e[0];
          p.nor.push(f.u[0] * x + f.v[0] * y, f.u[1] * x + f.v[1] * y, e[1]);
          p.uv.push((k / n) * wide, v);
          if (o.even) {
            p.weave.push(sheet, (k / n) * AROUND, v * ALONG);
            p.shade.push(1);
          }
        }
      }
      for (let k = 0; k < n; k++) {
        const a = s + k * 2;
        if (A[0] > 1e-6) p.idx.push(a, a + 2, a + 1);
        if (B[0] > 1e-6) p.idx.push(a + 1, a + 2, a + 3);
      }
      run += l;
    });
    bump(
      o,
      Array.from({ length: 12 }, (_, k) => [
        cx + Math.cos((k * Math.PI) / 6) * R,
        cy + Math.sin((k * Math.PI) / 6) * R,
      ]),
      [Math.min(...Q.map(q => q[1])), Math.max(...Q.map(q => q[1]))],
    );
  };

  // sloped member with plumb sides: from/to run along the middle of its top edge; w across, d deep
  kit.beam = o => {
    const a = need(o.from, 'beam: from'),
      b = need(o.to, 'beam: to'),
      h = need(o.w, 'beam: w') / 2,
      d = need(o.d, 'beam: d'),
      L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      n = [(-(b[1] - a[1]) / L) * h, ((b[0] - a[0]) / L) * h],
      g = owner(o, 'beam'),
      P = (p, s, dz) =>
        world([p[0] + n[0] * s, p[1] + n[1] * s, p[2] + dz + s * h * (o.lean || 0)]),
      m = o.mat || 'fir',
      Q = [
        P(a, 1, 0),
        P(b, 1, 0),
        P(b, -1, 0),
        P(a, -1, 0),
        P(a, 1, -d),
        P(b, 1, -d),
        P(b, -1, -d),
        P(a, -1, -d),
      ],
      c = [0, 1, 2].map(k => Q.reduce((s, q) => s + q[k], 0) / 8);
    const e = add(Q[1], Q[0], -1),
      el = Math.hypot(...e) || 1;
    as({ g: e.map(v => v / el), at: Q[0] }, () => {
      for (const f of [
        [0, 1, 2, 3],
        [4, 5, 6, 7],
        [0, 1, 5, 4],
        [3, 2, 6, 7],
        [0, 3, 7, 4],
        [1, 2, 6, 5],
      ]) {
        const F = f.map(i => Q[i]);
        face(
          g,
          m,
          F,
          [0, 1, 2].map(k => F.reduce((s, q) => s + q[k], 0) / 4 - c[k]),
        );
      }
    });
  };
  // flat sheet through any three or more points, such as a trapezoid of glass
  kit.pane = o => {
    const g = owner(o, 'pane'),
      P = need(o.points, 'pane: points').map(world),
      m = o.mat || 'glass',
      u = add(P[1], P[0], -1),
      v = add(P[2], P[0], -1),
      n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    face(g, m, P, n);
    if (!materials[m]?.opacity)
      face(
        g,
        m,
        P,
        n.map(x => -x),
      );
    const Q = o.points;
    let a = Q[0],
      b = Q[0];
    for (const p of Q) for (const q of Q) if (dist(p, q) > dist(a, b)) [a, b] = [p, q];
    const l = dist(a, b);
    if (
      o.solid !== false &&
      l > 0.1 &&
      Q.every(
        p => Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / l < 0.1,
      )
    ) {
      const n = [(-(b[1] - a[1]) / l) * 0.05, ((b[0] - a[0]) / l) * 0.05];
      bump(
        o,
        [
          [a[0] + n[0], a[1] + n[1]],
          [b[0] + n[0], b[1] + n[1]],
          [b[0] - n[0], b[1] - n[1]],
          [a[0] - n[0], a[1] - n[1]],
        ],
        [Math.min(...Q.map(p => p[2])), Math.max(...Q.map(p => p[2]))],
      );
    }
  }; // upright glass stops people
  // the metal strip between the two sheets of double glass, seen all around the edge: 1/2" deep, 1/8" of it beyond the frame. points = corners of the glass one sees, in one plane
  const SP = 0.0208,
    OUT = 0.0115;
  kit.spacer = o => {
    const g = owner(o, 'spacer'),
      Q = need(o.points, 'spacer: points').map(world),
      m = o.mat || site.spacer || 'satin aluminum',
      n = Q.length,
      one = v => {
        const l = Math.hypot(...v) || 1;
        return v.map(x => x / l);
      },
      X = (a, b) => [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
      ],
      N = one(X(add(Q[1], Q[0], -1), add(Q[2], Q[0], -1))),
      dir = Q.map((q, i) => one(add(Q[(i + 1) % n], q, -1))),
      inn = dir.map(d => X(N, d));
    const I = Q.map((q, i) => {
        const a = inn[(i + n - 1) % n],
          b = inn[i],
          k = OUT / (1 + dot(a, b));
        return q.map((v, j) => v + (a[j] + b[j]) * k);
      }),
      at = (p, s) => p.map((v, j) => v + N[j] * SP * s);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      as({ g: dir[i], at: Q[i] }, () => {
        for (const s of [1, -1])
          face(
            g,
            m,
            [at(Q[i], s), at(Q[j], s), at(I[j], s), at(I[i], s)],
            N.map(v => v * s),
          );
        face(g, m, [at(I[i], 1), at(I[j], 1), at(I[j], -1), at(I[i], -1)], inn[i]);
      });
    }
  };
  const edging = (B, [a, b], [p, q], d, deep = SP) => {
    const m = site.spacer,
      D = [d - deep, d + deep];
    B(m, [a, a + OUT], D, [p, q]);
    B(m, [b - OUT, b], D, [p, q]);
    B(m, [a + OUT, b - OUT], D, [p, p + OUT]);
    B(m, [a + OUT, b - OUT], D, [q - OUT, q]);
  };
  // hinged window sash that opens and closes (E): from/to = its two edges in plan, hinge at 'start' (from) or 'end', swings to the 'left' or 'right' seen walking from `from` to `to`
  kit.casement = o => {
    const g = owner(o, 'casement'),
      a = world(need(o.from, 'casement: from')),
      b = world(need(o.to, 'casement: to')),
      [z0, z1] = need(o.z, 'casement: z'),
      L = dist(a, b),
      u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L],
      v = [-u[1], u[0]],
      th = 0.146,
      r = o.rail ?? 0.15,
      m = o.mat || 'trim',
      end = o.hinge === 'end',
      side = o.swing === 'right' ? -1 : 1,
      fr = { o: a, u, v, z: a[2] },
      id = o.id || g.id;
    if (casements.some(c => c.id === id))
      warn(`two casements are called "${id}"; put each in its own object`);
    const at = (s, d) => [a[0] + u[0] * s + v[0] * d, a[1] + u[1] * s + v[1] * d],
      dyn = {
        key: `casement ${id}`,
        door: id,
        kind: 'swing',
        piv: at(end ? L : 0, (side * th) / 2),
        ang: ((end ? -1 : 1) * side * (o.angle ?? 85) * Math.PI) / 180,
        open: o.open ? 1 : 0,
        wall: { u, v },
      },
      plane = () =>
        casements.push({
          id,
          P: [
            [...at(0, 0), a[2] + z0],
            [...at(L, 0), a[2] + z0],
            [...at(L, 0), a[2] + z1],
            [...at(0, 0), a[2] + z1],
          ],
        });
    if (o.both) {
      dyn.both = v.map(k => k * side);
      dyn.piv = at(end ? L : 0, 0);
    } // opens away from whoever pushes it
    if (o.frameless) {
      // a shower door: a bare sheet of 3/8" glass, hinges clamped on it (their heights), a bar on both sides
      // each hinge: a plate on the wall with a block standing out from it, which stay put, and around that block a U-shaped clamp on both faces of the glass, which is notched there; the clamp turns on a pin through the block. ax = pin from the edge of the glass, cut = depth of the notch
      const X = s => (end ? L - s : s),
        B = (mat, s, d, z, dyn) => boxIn(g, mat, fr, end ? [L - s[1], L - s[0]] : s, d, z, dyn),
        t = 0.0156,
        gap = o.gap ?? 0.02,
        ax = 0.065,
        cut = 0.108,
        n = 0.066,
        H = 0.146,
        hs = (o.hinges || [z0 + 0.75, z1 - 0.75]).toSorted((p, q) => p - q),
        V3 = (s, d, z) => [...at(X(s), d), a[2] + z];
      dyn.piv = at(X(ax), 0);
      const bar = (mat, s, d, z, r, dyn) =>
          rod(g, mat, V3(s[0], d[0], z[0]), V3(s[1], d[1], z[1]), r, r, 24, dyn),
        pane = (s, d, z) => {
          const i = s[0] === s[1] ? 0 : z[0] === z[1] ? 2 : 1,
            q =
              i === 0
                ? [
                    [s[0], d[0], z[0]],
                    [s[0], d[1], z[0]],
                    [s[0], d[1], z[1]],
                    [s[0], d[0], z[1]],
                  ]
                : i === 2
                  ? [
                      [s[0], d[0], z[0]],
                      [s[1], d[0], z[0]],
                      [s[1], d[1], z[0]],
                      [s[0], d[1], z[0]],
                    ]
                  : [
                      [s[0], d[0], z[0]],
                      [s[1], d[0], z[0]],
                      [s[1], d[0], z[1]],
                      [s[0], d[0], z[1]],
                    ];
          const out =
            i === 0
              ? u.map(k => k * (end ? -1 : 1) * (s[0] ? 1 : -1)).concat(0)
              : i === 2
                ? [0, 0, z[0] === z0 ? -1 : 1]
                : v.map(k => k * Math.sign(d[0])).concat(0);
          face(
            g,
            o.glass || 'glass',
            q.map(p => V3(...p)),
            out,
            dyn,
          );
        };
      const free = [z0, ...hs.flatMap(z => [z - n, z + n]), z1];
      for (const d of [-t, t]) {
        pane([cut, L], [d, d], [z0, z1]);
        for (let i = 0; i < free.length; i += 2) pane([0, cut], [d, d], [free[i], free[i + 1]]);
      }
      pane([L, L], [-t, t], [z0, z1]);
      for (const z of [z0, z1]) pane([0, L], [-t, t], [z, z]);
      for (const z of hs) {
        B(m, [-gap, -gap + 0.0165], [-0.083, 0.083], [z - H, z + H]);
        B(m, [-gap + 0.0165, ax], [-0.034, 0.034], [z - 0.058, z + 0.058]);
        bar(m, [ax, ax], [0, 0], [z - 0.058, z + 0.058], 0.034);
        bar(m, [ax, ax], [0, 0], [z - n, z + n], 0.012);
        for (const k of [-1, 1]) {
          const d = k < 0 ? [-0.036, -t] : [t, 0.036];
          B(m, [cut, 0.2], d, [z - H, z + H], dyn);
          for (const [p, q] of [
            [z - H, z - n],
            [z + n, z + H],
          ])
            B(m, [0.013, cut], d, [p, q], dyn);
          for (const q of [-0.09, 0.09])
            bar('black', [0.155, 0.155], [k * 0.035, k * 0.0364], [z + q, z + q], 0.011, dyn);
        }
        for (const [p, q] of [
          [z - n - 0.014, z - n],
          [z + n, z + n + 0.014],
        ])
          B(m, [0.013, cut], [-t, t], [p, q], dyn);
        B(m, [cut, cut + 0.014], [-t, t], [z - n - 0.014, z + n + 0.014], dyn);
      } // the clamp's inside, closing the notch
      const h = z0 + (z1 - z0) * 0.5;
      for (const k of [-1, 1]) {
        const d = (p, q) => /** @type {Vec2} */ (k < 0 ? [-q, -p] : [p, q]);
        for (const z of [h - 0.25, h + 0.22])
          B(m, [L - 0.2, L - 0.17], d(t, 0.13), [z, z + 0.03], grip(dyn));
        B(m, [L - 0.205, L - 0.165], d(0.13, 0.17), [h - 0.3, h + 0.3], grip(dyn));
      }
      return plane();
    }
    if (o.leaf) {
      // a cabinet door lying on the wall: a sheet (mirror) on both faces with a slightly narrower edge between them; it turns about its front corner
      const t = o.leaf.thick ?? 0.078,
        s = 0.012,
        n = 0.015,
        d = (p, q) => /** @type {Vec2} */ (side > 0 ? [p, q] : [-q, -p]);
      dyn.piv = at(end ? L : 0, side * t);
      if (o.leaf.back === m)
        boxIn(
          g,
          m,
          fr,
          [0, L],
          d(0, t),
          [z0, z1],
          dyn,
        ); /* the same on both faces: one solid board */
      else {
        boxIn(g, m, fr, [0, L], d(t - s, t), [z0, z1], dyn);
        boxIn(g, o.leaf.back || m, fr, [0, L], d(0, s), [z0, z1], dyn);
        boxIn(g, o.leaf.edge || 'steel', fr, [n, L - n], d(s, t - s), [z0 + n, z1 - n], dyn);
      }
      if (o.leaf.pull) {
        const [p, q] = o.leaf.pull,
          X = end ? 0.12 : L - 0.12,
          y = side * (t + 0.06),
          V = (d, z) => [...at(X, d), a[2] + z],
          bar = (d, z, r) =>
            rod(g, o.leaf.pullMat || 'black', V(d[0], z[0]), V(d[1], z[1]), r, r, 16, grip(dyn));
        bar([y, y], [p, q], 0.02);
        for (const z of [p + 0.06, q - 0.06]) bar([side * t, y], [z, z], 0.014);
      } // a bar on two posts, near the free edge
      return plane();
    }
    if (o.outside)
      g.two = { mat: o.outside, mats: new Set([m]), o: at(0, 0), v: v.map(k => k * side) };
    const B = (mat, s, d, z) => boxIn(g, mat, fr, s, d, z, dyn),
      D = [-th / 2, th / 2],
      e = 0.012;
    B(m, [e, r], D, [z0 + e, z1 - e]);
    B(m, [L - r, L - e], D, [z0 + e, z1 - e]);
    B(m, [r, L - r], D, [z0 + e, z0 + r]);
    B(m, [r, L - r], D, [z1 - r, z1 - e]);
    delete g.two;
    B(o.glass || 'glass', [r, L - r], [-0.01, 0.01], [z0 + r, z1 - r]);
    if (site.spacer && o.outside) edging(B, [r, L - r], [z0 + r, z1 - r], 0);
    if (o.lock) {
      // a window handle that works a lock hidden in the sash's edge. Closed, only the handle shows: a rounded plate, a neck and a flat lever pointing down. Open, one sees a metal strip with three pins on the edge, slotted plates for them in the frame, and at the foot the rails of the friction hinges that hold it where it is left
      const M = o.lock,
        X = s => (end ? L - s : s),
        c = L - r / 2,
        h = z0 + (z1 - z0) * 0.5,
        d = k => -side * (th / 2 + k),
        P = (s, k, z) => [...at(X(s), k), a[2] + z],
        G = grip(dyn),
        out = [...v.map(k => k * -side), 0],
        N = 10;
      const flat = (z, w, k0, k1) => {
        const O = [
            [1, z[1] - w],
            [-1, z[0] + w],
          ].flatMap(([q, m]) =>
            Array.from({ length: N + 1 }, (_, i) => {
              const t = (i / N) * Math.PI;
              return [c + q * w * Math.cos(t), m + q * w * Math.sin(t)];
            }),
          ),
          mid = (z[0] + z[1]) / 2;
        face(
          g,
          'black',
          O.map(([s, q]) => P(s, d(k1), q)),
          out,
          G,
        );
        O.forEach(([s0, q0], i) => {
          const [s1, q1] = O[(i + 1) % O.length],
            ds = q1 - q0,
            dq = s0 - s1,
            l = Math.hypot(ds, dq);
          if (l > 1e-6) {
            const n = ds * (s0 - c) + dq * (q0 - mid) < 0 ? -1 : 1,
              e = end ? -1 : 1;
            face(
              g,
              'black',
              [P(s0, d(k0), q0), P(s1, d(k0), q1), P(s1, d(k1), q1), P(s0, d(k1), q0)],
              [((u[0] * ds) / l) * n * e, ((u[1] * ds) / l) * n * e, (dq / l) * n],
              G,
            );
          }
        });
        face(
          g,
          'black',
          O.map(([s, q]) => P(s, d(k0), q)),
          out.map(q => -q),
          G,
        );
      };
      flat([h - 0.11, h + 0.11], 0.046, 0, 0.034);
      rod(g, 'black', P(c, d(0.034), h), P(c, d(0.125), h), 0.027, 0.027, 24, G);
      flat([h - 0.39, h + 0.032], 0.032, 0.1, 0.135);
      const S = (mat, s, q, z, dy) => boxIn(g, mat, fr, end ? [L - s[1], L - s[0]] : s, q, z, dy),
        zs = [z0 + 0.28, h, z1 - 0.28];
      S(M, [L - e, L - e + 0.002], [-0.027, 0.027], [z0 + 0.1, z1 - 0.1], dyn);
      for (const z of zs) {
        rod(g, M, P(L - e + 0.002, 0, z - 0.03), P(L - 0.003, 0, z - 0.03), 0.013, 0.013, 16, dyn);
        S(M, [L - 0.0015, L], [-0.032, 0.032], [z - 0.14, z + 0.08]);
        S('black', [L - 0.0022, L - 0.0015], [-0.014, 0.014], [z - 0.1, z + 0.04]);
      }
      S(M, [0.06, L * 0.55], [-0.03, 0.03], [z0, z0 + 0.003]);
      S(M, [0.06, L * 0.55], [-0.025, 0.025], [z0 + e - 0.002, z0 + e], dyn);
      S(M, [0.06, L * 0.55], [-0.03, 0.03], [z1 - 0.003, z1]);
      return plane();
    }
    const k = end ? r / 2 : L - r / 2,
      h = z0 + (z1 - z0) * 0.4,
      f = d => (side > 0 ? [-d[1], -d[0]] : d),
      H = (s, d, z) => boxIn(g, 'black', fr, s, d, z, grip(dyn));
    H([k - 0.03, k + 0.03], f([th / 2, th / 2 + 0.07]), [h, h + 0.07]);
    H([k - 0.025, k + 0.025], f([th / 2 + 0.05, th / 2 + 0.09]), [h, h + 0.38]); // handle on the inside
    plane();
  };
  // ground, deck or path one can walk on; z is its top
  kit.slab = (id, o) => {
    claim(id, 'slab');
    const L = need_level(),
      g = base(id, 'slab', { context: !!o.context }),
      P = ccw(o.rect ? rect(o.rect) : need(o.outline, `slab ${id}: rect or outline`)),
      z = need(o.z, `slab ${id}: z`),
      k = [holder, frame];
    objects.push(g);
    slabs.push({ P, holes: [], z: L.z + z, room: null });
    holder = g;
    frame = null;
    try {
      kit.prism({ outline: P, z: [z - (o.thick ?? 0.5), z], mat: o.mat || 'concrete' });
    } finally {
      [holder, frame] = k;
    }
  };
  // sloping ground beyond the lot, to look at: a list of triangles or other flat convex faces
  kit.terrain = (id, o) => {
    claim(id, 'terrain');
    const g = base(id, 'object', { context: o.context !== false });
    objects.push(g);
    for (const f of need(o.faces, `terrain ${id}: faces`))
      face(
        g,
        o.mat || 'grass',
        f.map(p => world(p)),
        o.out || [0, 0, 1],
      );
  };
  // a tree (inside an object it belongs to that, and moves and turns with it): `z` = soil at the trunk, `height` above it, `spread` (and `depth`, north-south, if different). Its parts carry ready-made meshes and skip the light grids (see trees.js, app/plants.js)
  kit.tree = (id, o) => {
    if (!holder) claim(id, 'tree');
    const L = need_level(),
      h = need(o.z, `tree ${id}: z`),
      [ax, ay, z] = frame
        ? world([...need(o.at, `tree ${id}: at`), h])
        : [...need(o.at, `tree ${id}: at`), L.z + h],
      at = [ax, ay],
      [c, s] = frame?.u || [1, 0];
    if (!KINDS[o.kind])
      throw new Error(
        `tree ${id}: kind must be one of ${Object.keys(KINDS).join(', ')} (${here()})`,
      );
    const { at: _, z: __, staging, context, leaf, bark, bloom, solid, avoid, ...q } = o;
    need(q.height, `tree ${id}: height`);
    need(q.spread, `tree ${id}: spread`);
    if (avoid) q.avoid = avoid.map(b => b.map((r, k) => r.map(v => v - [...at, z][k])));
    if (avoid && s) q.aim = Math.atan2(s, c);
    const g = holder || base(id, 'tree', { context: !!context, ...(staging && { staged: true }) }),
      own = holder ? `plant ${++auto}` : '',
      t = grow(q),
      turn = (p, /** @type {number[]} */ [x, y, z]) => {
        const r = new Float32Array(p.length);
        for (let i = 0; i < p.length; i += 3) {
          r[i] = p[i] * c - p[i + 1] * s + x;
          r[i + 1] = p[i] * s + p[i + 1] * c + y;
          r[i + 2] = p[i + 2] + z;
        }
        return r;
      },
      move = p => turn(p, [...at, z]),
      aim = n => (s || c < 1 ? turn(n, [0, 0, 0]) : n);
    if (!holder) objects.push(g);
    for (const [m, mat] of [
      [t.wood, bark || t.kind.bark],
      [t.leaves, leaf || t.kind.leaf],
      ...(t.bloom.idx.length ? [[t.bloom, bloom || t.kind.bloom || 'white blossom']] : []),
      ...(t.heart?.idx.length ? [[t.heart, 'yellow heart']] : []),
    ])
      Object.assign(part(g, mat, null, own), {
        plant: true,
        pos: move(m.pos),
        nor: aim(m.nor),
        uv: m.uv,
        tone: m.tone,
        idx: m.idx,
        proxy:
          m === t.leaves
            ? { ...t.proxy, pos: Array.from(move(t.proxy.pos)), nor: Array.from(aim(t.proxy.nor)) }
            : null,
      });
    const r = t.trunk;
    if (solid !== false)
      solids.push({
        P: Array.from({ length: 8 }, (_, i) => [
          at[0] + Math.cos((i * Math.PI) / 4) * r,
          at[1] + Math.sin((i * Math.PI) / 4) * r,
        ]),
        z0: z,
        z1: z + q.height * 0.7,
        staged: loose || !!g.staged,
      });
  };
  kit.view = (id, o) => {
    claim(id, 'view');
    views.push({
      id,
      name: o.name || id,
      eye: need(o.eye, `view ${id}: eye`),
      target: need(o.target, `view ${id}: target`),
    });
  };

  // option('backsplash', { ivory: { build: () => ... }, zellige: { build, rejected: 'why' } })
  kit.option = (id, alts) => {
    const names = Object.keys(alts),
      open = names.filter(n => !alts[n].rejected),
      kept = Object.hasOwn(decisions, id) ? decisions[id]?.chosen : null,
      decided = names.includes(kept),
      chosen = decided ? kept : names.includes(choices[id]) ? choices[id] : open[0] || names[0],
      fn = typeof alts[chosen] === 'function' ? alts[chosen] : alts[chosen]?.build;
    options.push({
      id,
      chosen,
      decided,
      src: here(),
      alts: names.map(n => ({
        name: n,
        label: alts[n].label || n,
        rejected: alts[n].rejected || null,
      })),
    });
    if (!fn) throw new Error(`option ${id}: "${chosen}" needs a build function (${here()})`);
    const keep = optionTag;
    optionTag = id;
    try {
      fn();
    } finally {
      optionTag = keep;
    }
  };

  // empty: a box ({ x, y, z }, z = height in the house as in placed.json) whose loose things are left out, whatever the user has put there, such as shelves in an `option` that shows them bare
  const emptied = [];
  kit.empty = (...boxes) => emptied.push(...boxes);

  houseFn(kit);
  // when: { option: name } shows it only with that alternative, so each one keeps its own arrangement of loose things
  for (const p of levels.length ? placed : []) {
    if (
      Object.entries(p.when || {}).some(([k, v]) => {
        const o = options.find(o => o.id === k);
        return o && o.chosen !== v;
      }) ||
      emptied.some(b =>
        [b.x, b.y, b.z].every((r, i) => (p.at[i] ?? p.z) >= r[0] && (p.at[i] ?? p.z) <= r[1]),
      )
    )
      continue;
    level = levels.reduce((a, l) => (l.z <= p.z + 0.5 && (a.z > p.z + 0.5 || l.z > a.z) ? l : a));
    try {
      kit.asset(p.asset, { staging: true, ...p, z: p.z - level.z, src: 'placed.json' });
    } catch (e) {
      warn(`"${p.id}" is left out: ${e.message}`, 'placed.json');
    }
  }

  // ---- the electrical boxes of staged lamps: round, 4" across, open, with the wires capped. Let into the ceiling or wall; under a beam or anything else that hangs below the ceiling, a shallow one (1/2") screwed on. They stay out of `parts` (see the end)
  if (boxes.some(b => b.by.staged)) {
    const keep = [holder, frame, level],
      cross3 = (a, b) => [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
      ];
    kit.material('box inside', { color: '#3b3d3e', rough: 0.8 });
    kit.material('wire cap', { color: '#d9822b', rough: 0.5 });
    kit.material('bare copper', { color: '#c07a4a', rough: 0.4, metal: 0.8 });
    frame = { o: [0, 0], u: [1, 0], v: [0, 1], z: 0 };
    for (const { by, level: L, p, n } of boxes) {
      if (!by.staged) continue;
      const down = n[2] < -0.9;
      level = L;
      let N = n,
        z = p[2],
        out = 0.012;
      if (down) {
        const over = roofs
          .filter(r => inPoly(r.edge, p[0], p[1]))
          .map(r => ({ r, z: r.zAt(p[0], p[1]) }))
          .filter(q => q.z > z - 0.05)
          .sort((a, b) => a.z - b.z)[0];
        if (over && over.z - z < 1.5) {
          const q = over.r.zAt,
            e = 0.05,
            g = [(q(p[0] + e, p[1]) - over.z) / e, (q(p[0], p[1] + e) - over.z) / e, -1],
            l = Math.hypot(...g);
          N = g.map(v => v / l);
          if (over.z - z < 0.05) z = over.z;
          else out = 0.5 / 12;
        }
      }
      const h = Math.abs(N[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1],
        c = cross3(N, h),
        l = Math.hypot(...c),
        U = c.map(v => v / l),
        V = cross3(N, U),
        at = (u, v, d) => [p[0], p[1], z].map((q, i) => q + U[i] * u + V[i] * v + N[i] * d),
        still = { solid: false },
        rod = (a, b, r, mat) => kit.rod({ from: a, to: b, r, mat, seg: 40, ...still });
      holder = {
        ...base(`electrical box, ${by.id}`, 'object', down ? { layer: 'roof' } : {}),
        src: by.src,
        option: by.option,
        staged: false,
        stands: `${by.kind} ${by.id}`,
      };
      rod(at(0, 0, -0.01), at(0, 0, out), 2 / 12, 'steel');
      rod(at(0, 0, out - 0.004), at(0, 0, out + 0.001), 1.8 / 12, 'box inside');
      for (const s of [-1, 1])
        rod(at(s * 0.125, 0, out), at(s * 0.125, 0, out + 0.008), 0.014, 'steel');
      for (const [i, mat] of ['black', 'white', 'bare copper'].entries()) {
        const a = (i * 2 * Math.PI) / 3 + 0.5,
          q = (r, d, t = 0) => at(r * Math.cos(a + t), r * Math.sin(a + t), out + d);
        kit.tube({
          points: [q(0.03, 0), q(0.05, 0.05), q(0.075, 0.09, 0.2), q(0.085, 0.125, 0.4)],
          r: 0.006,
          mat,
          ...still,
        });
        rod(q(0.085, 0.11, 0.4), q(0.09, 0.175, 0.45), 0.014, 'wire cap');
      }
    }
    [holder, frame, level] = keep;
  }

  // ================= turn the declarations into geometry
  const lowest = levels
      .filter(l => !walls.length || walls.some(w => w.L === l))
      .reduce((m, l) => (!m || l.z < m.z ? l : m), null),
    wallBy = new Map(walls.map(w => [w.id, w])),
    roofBy = new Map(roofs.map(r => [r.id, r]));
  const roomAt = (L, x, y) => rooms.find(r => r.L === L && inPoly(r.outline, x, y)),
    roofOver = (L, x, y) =>
      roofs.find(r => r.L === L && inPoly(r.edge, x, y)) ||
      roofs.find(
        r =>
          r.L === L &&
          r.edge.some((a, i) => {
            // walls often sit exactly on the roof's edge
            const b = r.edge[(i + 1) % r.edge.length],
              d = [b[0] - a[0], b[1] - a[1]],
              t = clamp(((x - a[0]) * d[0] + (y - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2), 0, 1);
            return dist([x, y], [a[0] + d[0] * t, a[1] + d[1] * t]) < 0.5;
          }),
      );

  // ---- wall ends: mitre corners, run T-junctions into the other wall, cap free ends
  for (const w of walls)
    w.ends = [0, 1].map(e => {
      const P = e ? w.to : w.from,
        s = e ? -1 : 1,
        dA = [w.u[0] * s, w.u[1] * s],
        nA = [-dA[1], dA[0]],
        off = [w.a * s, w.b * s]; // offsets of the left and right face, along nA
      const near = walls
        .filter(o => o !== w && o.L === w.L)
        .flatMap(o => [0, 1].filter(k => dist(k ? o.to : o.from, P) < 0.06).map(k => ({ o, k })));
      const par = near.filter(({ o }) => Math.abs(cross2(w.u, o.u)) < 0.02),
        turn = near.filter(({ o }) => Math.abs(cross2(w.u, o.u)) >= 0.02);
      if (par.length)
        return {
          ext: [0, 0],
          cap: true,
          joined: true,
          by: par
            .filter(
              ({ o, k }) =>
                o.t >= w.t - 0.01 && (o.u[0] * dA[0] + o.u[1] * dA[1]) * (k ? -1 : 1) < 0,
            )
            .map(({ o }) => [o.z ?? -1e9, o.height === undefined ? 1e9 : (o.z ?? 0) + o.height]),
        }; // walls that carry on in line close this end only as high as they are
      if (turn.length) {
        const { o, k } = turn[0],
          q = k ? -1 : 1,
          dB = [o.u[0] * q, o.u[1] * q],
          h = [o.a * q, o.b * q],
          x = cross2(dA, dB),
          c = cross2(nA, dB),
          lim = 4 * Math.max(w.t, o.t);
        const ext = off.map(f => {
          const opp = f === Math.max(...off) ? Math.min(...h) : Math.max(...h);
          return clamp((-opp - f * c) / x, -lim, lim);
        });
        return { ext, cap: (o.height ?? 99) < (w.height ?? 99), joined: true };
      }
      if (w.butt !== (e ? 'end' : 'start'))
        for (const o of walls) {
          // butt: this end stops where it is written, for a wall that rises past a lower one and should step at its face, not over its middle
          if (o === w || o.L !== w.L || Math.abs(cross2(w.u, o.u)) < 0.02) continue;
          const r = [P[0] - o.from[0], P[1] - o.from[1]],
            along = r[0] * o.u[0] + r[1] * o.u[1],
            acr = r[0] * o.v[0] + r[1] * o.v[1];
          if (along < -0.1 || along > o.len + 0.1 || acr > o.a + 0.1 || acr < o.b - 0.1) continue;
          const m = (o.a + o.b) / 2,
            dn = dA[0] * o.v[0] + dA[1] * o.v[1],
            nn = nA[0] * o.v[0] + nA[1] * o.v[1];
          return {
            ext: off.map(f => (m - acr - f * nn) / dn),
            cap: (o.height ?? 99) < (w.height ?? 99),
            joined: o.id,
          };
        }
      return { ext: [0, 0], cap: true, joined: false, P };
    });

  for (const o of openings) {
    const w = wallBy.get(o.in);
    if (!w) {
      warn(`${o.kind} "${o.id}" is in wall "${o.in}", which does not exist`, o.src);
      continue;
    }
    if (o.at < -0.01 || o.at + o.width > w.len + 0.01)
      warn(
        `${o.kind} "${o.id}" runs past the end of wall "${w.id}" (${o.at.toFixed(2)} to ${(o.at + o.width).toFixed(2)} of ${w.len.toFixed(2)} ft)`,
        o.src,
      );
    if (o.head <= o.sill) {
      warn(`${o.kind} "${o.id}": head is not above sill`, o.src);
      continue;
    }
    for (const q of w.holes)
      if (
        o.at < q.at + q.width - 0.01 &&
        q.at < o.at + o.width - 0.01 &&
        o.sill < q.head - 0.01 &&
        q.sill < o.head - 0.01
      )
        warn(`"${o.id}" overlaps "${q.id}" in wall "${w.id}"`, o.src);
    if (o.niche) {
      const mid = o.at + o.width / 2,
        in_ = d =>
          roomAt(w.L, w.from[0] + w.u[0] * mid + w.v[0] * d, w.from[1] + w.u[1] * mid + w.v[1] * d);
      o.only = o.side === 'left' ? 1 : o.side === 'right' ? -1 : in_(w.a + 0.3) ? 1 : -1;
      if (o.niche > w.t - 0.01) warn(`niche "${o.id}" is deeper than wall "${w.id}"`, o.src);
    } // cut into one face only
    w.holes.push(o);
    o.wall = w;
    o.level = w.level;
  }

  const roundOf = o =>
    o.round === 'bottom'
      ? [o.at + o.width / 2, o.sill + o.width / 2, o.width / 2, o.width / 2]
      : [o.at + o.width / 2, (o.sill + o.head) / 2, o.width / 2, (o.head - o.sill) / 2]; // 'bottom': a half circle below, straight sides and a flat top above

  // ---- walls
  // where the front of a wall stops `drop` below its top, with the gutter in that step: how much lower the top is at a point, also for the wall around the corner
  const steps = walls.filter(w => w.gutter?.drop),
    band = w => {
      const G = w.gutter,
        k = G.side === 'right' ? -1 : 1,
        f = k > 0 ? w.a : w.b;
      return [f, f - k * (G.in + G.wide)];
    };
  const sunk = p => {
    for (const w of steps) {
      const q = [p[0] - w.from[0], p[1] - w.from[1]],
        s = q[0] * w.u[0] + q[1] * w.u[1],
        d = q[0] * w.v[0] + q[1] * w.v[1],
        [f, h] = band(w),
        x = w.ends.map(e => Math.min(...e.ext));
      if (
        d > Math.min(f, h) - 0.002 &&
        d < Math.max(f, h) + 0.002 &&
        s > x[0] - 0.002 &&
        s < w.len - x[1] + 0.002
      )
        return w.gutter.drop;
    }
    return 0;
  };
  for (const w of walls) {
    const L = w.L,
      z0 = L.z + (w.z ?? 0),
      foot = L === lowest && !w.z ? Math.min(z0, site.ground) : z0,
      at = (s, d) => [w.from[0] + w.u[0] * s + w.v[0] * d, w.from[1] + w.u[1] * s + w.v[1] * d];
    const top = (s, d) => {
      const p = at(s, d);
      if (w.height !== undefined) return z0 + w.height;
      const r = roofOver(L, ...p);
      return r ? r.zAt(...p) : L.z + L.height;
    };
    w.topAt = top;
    w.zBase = z0;
    w.at = at;
    const E = w.ends,
      faceEnds = { a: [E[0].ext[0], w.len - E[1].ext[0]], b: [E[0].ext[1], w.len - E[1].ext[1]] };
    const matAt = (s, side) => {
      const p = at(s, side > 0 ? w.a + 0.3 : w.b - 0.3),
        r = roomAt(L, ...p);
      return (side > 0 ? w.left : w.right) || r?.walls || site.exterior;
    };
    w.matAt = matAt;
    const breaks = new Set([0, w.len]),
      G = w.gutter;
    if (G) {
      breaks.add(G.from);
      breaks.add(G.to);
    }
    for (const h of w.holes) {
      breaks.add(h.at);
      breaks.add(h.at + h.width);
    }
    for (const o of steps)
      if (o !== w) {
        const t = w.u[0] * o.v[0] + w.u[1] * o.v[1];
        if (Math.abs(t) > 0.5)
          breaks.add(
            (band(o)[1] - (w.from[0] - o.from[0]) * o.v[0] - (w.from[1] - o.from[1]) * o.v[1]) / t,
          );
      }
    for (const r of rooms)
      if (r.L === L)
        for (const p of r.outline) {
          const q = [p[0] - w.from[0], p[1] - w.from[1]];
          if (Math.abs(q[0] * w.v[0] + q[1] * w.v[1]) < 1)
            breaks.add(q[0] * w.u[0] + q[1] * w.u[1]);
        }
    for (const r of roofs)
      if (r.L === L)
        for (const p of r.planes)
          for (const q of r.planes) {
            if (p === q) continue;
            const d = [p[0] - q[0], p[1] - q[1], p[2] - q[2]],
              den = d[1] * w.u[0] + d[2] * w.u[1];
            if (Math.abs(den) > 1e-6)
              breaks.add(-(d[0] + d[1] * w.from[0] + d[2] * w.from[1]) / den);
          }
    const topMat = s =>
      w.height === undefined ? 'cut' : w.top || matAt(clamp(s, 0.02, w.len - 0.02), 1);
    const strips = ([lo, hi]) => {
      const b = [
          lo,
          ...[...breaks].filter(s => s > lo + 0.001 && s < hi - 0.001).sort((a, c) => a - c),
          hi,
        ],
        out = [];
      for (let i = 0; i < b.length - 1; i++)
        if (b[i + 1] - b[i] > 0.001) out.push([b[i], b[i + 1]]);
      return out;
    };
    for (const [side, d, ends] of [
      [1, w.a, faceEnds.a],
      [-1, w.b, faceEnds.b],
    ])
      for (const [p, q] of strips(ends)) {
        const m = (p + q) / 2,
          holes = w.holes
            .filter(h => m > h.at && m < h.at + h.width && (!h.only || h.only === side))
            .sort((x, y) => x.sill - y.sill),
          out = [w.v[0] * side, w.v[1] * side, 0],
          mat = matAt(clamp(m, 0.02, w.len - 0.02), side);
        let z = foot;
        const quad = (a, b0, b1) => {
          if (Math.max(b0, b1) - a > 0.001)
            face(
              w,
              mat,
              [
                [...at(p, d), a],
                [...at(q, d), a],
                [...at(q, d), Math.max(a, b1)],
                [...at(p, d), Math.max(a, b0)],
              ],
              out,
            );
        };
        for (const h of holes) {
          quad(z, L.z + h.sill, L.z + h.sill);
          z = L.z + h.head;
        }
        const less = steps.length ? sunk(at(m, d)) : 0;
        quad(z, top(p, d) - less, top(q, d) - less);
        for (const h of holes)
          if (h.round && Math.abs(p - h.at) < 0.01) {
            const [cx, cz, rx, rz] = roundOf(h),
              N = 14,
              M = matAt(cx, side);
            for (const sx of [1, -1])
              for (const sz of h.round === 'bottom' ? [-1] : [1, -1])
                for (let i = 0; i < N; i++) {
                  const A = [i, i + 1]
                    .map(k => ((k / N) * Math.PI) / 2)
                    .map(t => [cx + sx * rx * Math.cos(t), cz + sz * rz * Math.sin(t)]);
                  face(
                    w,
                    M,
                    [[cx + sx * rx, cz + sz * rz], ...A].map(([s, z]) => [...at(s, d), L.z + z]),
                    out,
                  );
                }
          }
      }
    for (const [p, q] of strips([
      Math.max(faceEnds.a[0], faceEnds.b[0]),
      Math.min(faceEnds.a[1], faceEnds.b[1]),
    ])) {
      const P = [
          [p, w.a],
          [q, w.a],
          [q, w.b],
          [p, w.b],
        ],
        flat = (a, b, m, k = 0) =>
          face(
            w,
            m,
            [
              [p, a],
              [q, a],
              [q, b],
              [p, b],
            ].map(([s, d]) => [...at(s, d), top(s, d) - k]),
            [0, 0, 1],
          );
      if (G && p > G.from - 0.001 && q < G.to + 0.001) {
        const k = G.side === 'right' ? -1 : 1,
          f = k > 0 ? w.a : w.b,
          g = f - k * G.in,
          h = g - k * G.wide,
          up = (A, B, n) =>
            face(
              w,
              G.mat,
              [
                [...A, 0],
                [...B, 0],
                [...B, 1],
                [...A, 1],
              ].map(([s, d, t]) => [
                ...at(s, d),
                top(s, d) - (t ? (A[1] === h && B[1] === h ? 0 : low) : low + G.deep),
              ]),
              n,
            ),
          low = G.drop || 0;
        flat(f, g, G.top || topMat((p + q) / 2), low);
        flat(h, k > 0 ? w.b : w.a, topMat((p + q) / 2));
        flat(g, h, G.mat, low + G.deep); // a trough sunk into the top
        up([p, g], [q, g], [-w.v[0] * k, -w.v[1] * k, 0]);
        up([p, h], [q, h], [w.v[0] * k, w.v[1] * k, 0]);
        if (p < G.from + 0.001) up([p, g], [p, h], [...w.u, 0]);
        if (q > G.to - 0.001) up([q, g], [q, h], [-w.u[0], -w.u[1], 0]);
      } else if (G?.drop) {
        const [f, h] = band(w),
          k = f > h ? 1 : -1;
        flat(f, h, G.top || topMat((p + q) / 2), G.drop);
        flat(h, k > 0 ? w.b : w.a, topMat((p + q) / 2));
        face(
          w,
          G.mat,
          [
            [p, G.drop],
            [q, G.drop],
            [q, 0],
            [p, 0],
          ].map(([s, t]) => [...at(s, h), top(s, h) - t]),
          [w.v[0] * k, w.v[1] * k, 0],
        );
      } else flat(w.a, w.b, topMat((p + q) / 2));
      if (w.z > 0)
        face(
          w,
          w.edge || matAt(clamp((p + q) / 2, 0.02, w.len - 0.02), 1),
          P.map(([s, d]) => [...at(s, d), z0]),
          [0, 0, -1],
        );
    }
    [0, 1].forEach(e => {
      const A = faceEnds.a[e],
        B = faceEnds.b[e],
        m = e ? Math.min(A, B) : Math.max(A, B);
      if (Math.abs(A - B) > 0.001 && !(steps.length && (sunk(at(A, w.a)) || sunk(at(B, w.b)))))
        face(
          w,
          topMat(A),
          [
            [A, w.a],
            [B, w.b],
            [m, A === m ? w.b : w.a],
          ]
            .map(([s, d]) => [...at(s, d), top(s, d)])
            .filter((q, i, l) => !i || dist(q, l[0]) > EPS),
          [0, 0, 1],
        );
    }); // the mitred corners
    [0, 1].forEach(e => {
      if (!E[e].cap) return;
      if (G?.drop) {
        const s = e ? w.len : 0,
          [f, h] = band(w),
          back = f === w.a ? w.b : w.a;
        for (const [a, b, t] of [
          [f, h, G.drop],
          [h, back, 0],
        ])
          face(
            w,
            w.edge || matAt(clamp(s, 0.02, w.len - 0.02), 1),
            [
              [...at(s, a), foot],
              [...at(s, b), foot],
              [...at(s, b), top(s, b) - t],
              [...at(s, a), top(s, a) - t],
            ],
            [w.u[0] * (e ? 1 : -1), w.u[1] * (e ? 1 : -1), 0],
          );
        return;
      }
      const s = e ? w.len : 0,
        k = e ? 1 : 0,
        ta = top(s, w.a),
        tb = top(s, w.b),
        hi = Math.max(ta, tb);
      let open = [[foot, hi]];
      for (const [a, b] of E[e].by || [])
        open = open
          .flatMap(([p, q]) => [
            [p, Math.min(q, L.z + a)],
            [Math.max(p, L.z + b), q],
          ])
          .filter(([p, q]) => q - p > 0.005);
      for (const [p, q] of open)
        face(
          w,
          w.edge || matAt(clamp(s, 0.02, w.len - 0.02), 1),
          [
            [...at(faceEnds.a[k], w.a), p],
            [...at(faceEnds.b[k], w.b), p],
            [...at(faceEnds.b[k], w.b), Math.max(p, Math.min(q, tb))],
            [...at(faceEnds.a[k], w.a), Math.max(p, Math.min(q, ta))],
          ],
          [w.u[0] * (e ? 1 : -1), w.u[1] * (e ? 1 : -1), 0],
        );
    });
    // what a person bumps into: solid runs between openings one can walk through
    const doors = w.holes
      .filter(h => !h.only && h.sill < 1 && h.head > 5)
      .sort((x, y) => x.at - y.at);
    let s = Math.min(...faceEnds.a, ...faceEnds.b);
    const stop = Math.max(...faceEnds.a, ...faceEnds.b),
      run = (p, q) => {
        if (q - p > 0.02)
          solids.push({
            P: [at(p, w.a), at(q, w.a), at(q, w.b), at(p, w.b)],
            z0: foot,
            z1: top((p + q) / 2, 0),
            wall: w.id,
          });
      };
    for (const h of doors) {
      run(s, h.at);
      s = h.at + h.width;
    }
    run(s, stop);
  }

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
        piece = { uv };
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
          piece = { g: [0, 0, 1], at: a(k, mid) };
          face(o, S, [a(k, mid + SP), b(k, mid + SP), b(k, mid - SP), a(k, mid - SP)], inn);
          for (const s of [1, -1])
            face(
              o,
              S,
              [a(f, mid + s * SP), b(f, mid + s * SP), b(k, mid + s * SP), a(k, mid + s * SP)],
              [w.v[0] * s, w.v[1] * s, 0],
            );
        }
      piece = null;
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
    if (o.kind === 'door') {
      const type = o.type || 'swing',
        leafMat = o.mat || 'trim',
        th = 0.146,
        into = o.into === 'right' ? -1 : 1,
        hinge = o.hinge === 'end' ? 1 : 0,
        isOpen = o.open ? 1 : 0;
      // a leaf with a small window cut into it. lite: from = distances from the closing edge, z = its heights, bars: { up, level } = shares of its width (from that edge) and of its height (from the top), wide = their width, deep = how far the glass lies behind the room side
      const peek = ([a, b], d, dyn) => {
        const L = o.lite,
          D = [d - th / 2, d + th / 2],
          h = [0.021, z1 - 0.012],
          e = hinge ? a : b,
          k = hinge ? 1 : -1,
          q = L.from.map(v => e + k * v).sort((x, y) => x - y),
          [p0, p1] = need(L.z, `door ${o.id}: lite.z`),
          n = [...w.v, 0],
          neg = n.map(v => -v),
          un = u.map(v => -v),
          rn = sides[0] || !sides[1] ? 1 : -1,
          F = v => d + rn * (th / 2 - v),
          out =
            L.outside && materials[L.outside]
              ? L.outside
              : o.outside && materials[o.outside]
                ? o.outside
                : leafMat;
        if (q[0] < a + 0.1 || q[1] > b - 0.1 || p0 < 0.2 || p1 > z1 - 0.1)
          warn(`the window in door "${o.id}" comes too close to the door's edge`, o.src);
        as({ g: nz, flat: u, at: P(a, D[0], h[0]) }, () => {
          for (const [y, N] of [
            [D[0], neg],
            [D[1], n],
          ])
            for (const [s, t] of [
              [[a, q[0]], h],
              [[q[1], b], h],
              [q, [h[0], p0]],
              [q, [p1, h[1]]],
            ])
              face(
                o,
                leafMat,
                [P(s[0], y, t[0]), P(s[1], y, t[0]), P(s[1], y, t[1]), P(s[0], y, t[1])],
                N,
                dyn,
              );
          for (const [s, N] of [
            [a, un],
            [b, u],
          ])
            face(
              o,
              leafMat,
              [P(s, D[0], h[0]), P(s, D[1], h[0]), P(s, D[1], h[1]), P(s, D[0], h[1])],
              N,
              dyn,
            );
          for (const [z, N] of [
            [h[0], [0, 0, -1]],
            [h[1], nz],
          ])
            face(o, leafMat, [P(a, D[0], z), P(b, D[0], z), P(b, D[1], z), P(a, D[1], z)], N, dyn);
        });
        const g = L.deep ?? 0.1,
          two = o.two;
        o.two = null; // the cut's four sides and the bars: the leaf's own wood up to the glass, the outdoor finish beyond it
        for (const [m, y] of [
          [leafMat, [F(0), F(g)]],
          [out, [F(g), F(th)]],
        ]) {
          for (const [s, N] of [
            [q[0], u],
            [q[1], un],
          ])
            face(o, m, [P(s, y[0], p0), P(s, y[1], p0), P(s, y[1], p1), P(s, y[0], p1)], N, dyn);
          for (const [z, N] of [
            [p0, nz],
            [p1, [0, 0, -1]],
          ])
            face(
              o,
              m,
              [P(q[0], y[0], z), P(q[1], y[0], z), P(q[1], y[1], z), P(q[0], y[1], z)],
              N,
              dyn,
            );
        }
        const c = (L.wide ?? 0.052) / 2,
          bars = L.bars || {},
          X = (bars.up || []).map(v => e + k * (L.from[0] + (L.from[1] - L.from[0]) * v)),
          W = L.from[1] - L.from[0],
          sh = x => (k * (x - e) - L.from[0]) / W,
          Z = (bars.level || []).map(v => {
            const [t, f = 0, g = 1] = [v].flat();
            return [p1 - (p1 - p0) * t, f, g];
          });
        for (const [m, y] of [
          [L.mat || leafMat, [F(g - 0.01), F(g - 0.04)]],
          [out, [F(g + 0.035), F(g + 0.01)]],
        ]) {
          const Y = y.sort((s, t) => s - t);
          for (const x of X) B(m, [x - c, x + c], Y, [p0, p1], dyn);
          const cut = [q[0], ...X.sort((s, t) => s - t).flatMap(x => [x - c, x + c]), q[1]];
          for (const [z, f, t] of Z)
            for (let i = 0; i < cut.length; i += 2)
              if (sh((cut[i] + cut[i + 1]) / 2) > f && sh((cut[i] + cut[i + 1]) / 2) < t)
                B(m, [cut[i], cut[i + 1]], Y, [z - c, z + c], dyn);
        }
        const rim = L.rim || 0,
          faces = [
            [L.mat || leafMat, F(g - 0.04), F(g - 0.01), F(g - 0.04)],
            [out, F(g + 0.035), F(g + 0.01), F(g + 0.035)],
          ]; // rim: a frame around the glass, level with the bars
        if (rim)
          for (const [m, y0, y1] of faces) {
            const Y = [y0, y1].sort((s, t) => s - t);
            for (const x of [q[0], q[1] - rim]) B(m, [x, x + rim], Y, [p0, p1], dyn);
            for (const z of [p0, p1 - rim]) B(m, [q[0] + rim, q[1] - rim], Y, [z, z + rim], dyn);
          }
        if (site.spacer && o.rooms.includes(null))
          edging(
            (m, s, D, h) => B(m, s, D, h, dyn),
            [q[0] + rim, q[1] - rim],
            [p0 + rim, p1 - rim],
            F(g),
            0.0095,
          );
        for (const { across, down, round, cover } of L.panes || [])
          if (round) {
            // a board between the bars with a round (or oval) hole
            const lap = v => (v < 1e-6 || v > 1 - 1e-6 ? rim : c),
              [x0, x1] = across
                .map((v, i) => e + k * (L.from[0] + W * v + (i ? -1 : 1) * lap(v)))
                .sort((s, t) => s - t),
              [z1_, z0_] = down.map((v, i) => p1 - (p1 - p0) * v + (i ? 1 : -1) * lap(v)),
              mx = (x0 + x1) / 2,
              mz = (z0_ + z1_) / 2,
              hx = (x1 - x0) / 2,
              hz = (z1_ - z0_) / 2,
              N = 64;
            const hole = i => {
                const t = (i / N) * 2 * Math.PI;
                return [mx + 0.97 * hx * Math.cos(t), mz + 0.97 * hz * Math.sin(t)];
              },
              edge = i => {
                const t = (i / N) * 2 * Math.PI,
                  C = Math.cos(t),
                  S = Math.sin(t),
                  l = 1 / Math.max(Math.abs(C), Math.abs(S));
                return [mx + hx * C * l, mz + hz * S * l];
              };
            for (const [m, , back, front] of faces)
              as({ g: nz, flat: u, at: P(x0, front, z0_) }, () => {
                for (let i = 0; i < N; i++) {
                  const [a1, a2, b2, b1] = [hole(i), hole(i + 1), edge(i + 1), edge(i)],
                    t = ((i + 0.5) / N) * 2 * Math.PI,
                    at = (v, y) => P(v[0], y, v[1]);
                  face(
                    o,
                    m,
                    [a1, a2, b2, b1].map(v => at(v, front)),
                    front > back ? n : neg,
                    dyn,
                  );
                  face(
                    o,
                    m,
                    [at(a1, back), at(a2, back), at(a2, front), at(a1, front)],
                    [0, 1, 2].map(j => -Math.cos(t) * u[j] - Math.sin(t) * nz[j]),
                    dyn,
                  );
                }
              });
            if (cover) {
              // a disc hanging from one screw above the hole; E turns it up and out of the way, past the side away from the door's edge
              const R = 0.97 * Math.max(hx, hz),
                r = R + 0.038,
                cz = mz + 0.015,
                hub = [mx, mz + R + 0.026],
                y0 = F(g - 0.042),
                y1 = F(g - 0.062),
                y2 = F(g - 0.068),
                front = y1 > y0 ? n : neg,
                own = {
                  ...dyn,
                  swing: dyn.ang,
                  key: `${o.id} cover`,
                  turns: `${o.id} cover`,
                  hub: P(hub[0], y1, hub[1]),
                  axis: w.v,
                  ang: -k * Math.PI,
                };
              for (const [m, x, z, q, back, y] of [
                [L.mat || leafMat, mx, cz, r, y0, y1],
                [cover, ...hub, 0.017, y1, y2],
              ])
                as({ g: nz, flat: u, at: P(x - q, y, z - q) }, () => {
                  const at = i => [
                      x + q * Math.cos((i / N) * 2 * Math.PI),
                      z + q * Math.sin((i / N) * 2 * Math.PI),
                    ],
                    V = (v, d) => P(v[0], d, v[1]);
                  for (const [d, nn] of [
                    [y, front],
                    [back, front.map(v => -v)],
                  ])
                    for (let i = 0; i < N; i++)
                      face(o, m, [V([x, z], d), V(at(i), d), V(at(i + 1), d)], nn, own);
                  for (let i = 0; i < N; i++) {
                    const t = ((i + 0.5) / N) * 2 * Math.PI;
                    face(
                      o,
                      m,
                      [V(at(i), back), V(at(i + 1), back), V(at(i + 1), y), V(at(i), y)],
                      [0, 1, 2].map(j => Math.cos(t) * u[j] + Math.sin(t) * nz[j]),
                      own,
                    );
                  }
                });
            }
          }
        let rest = [[0, 1, 0, 1]];
        const sheet = (m, /** @type {number[]} */ [s, t, f, h]) =>
          B(
            m,
            [s, t].map(v => e + k * (L.from[0] + W * v)).sort((x, y) => x - y),
            [F(g) - 0.01, F(g) + 0.01],
            [p1 - (p1 - p0) * h, p1 - (p1 - p0) * f],
            dyn,
          );
        for (const {
          across: [s, t],
          down: [f, h],
          glass,
        } of L.panes || []) {
          sheet(glass || L.glass || 'glass', [s, t, f, h]);
          rest = rest.flatMap(r => {
            const c = [Math.max(r[0], s), Math.min(r[1], t), Math.max(r[2], f), Math.min(r[3], h)];
            return c[0] >= c[1] || c[2] >= c[3]
              ? [r]
              : [
                  [r[0], c[0], r[2], r[3]],
                  [c[1], r[1], r[2], r[3]],
                  [c[0], c[1], r[2], c[2]],
                  [c[0], c[1], c[3], r[3]],
                ].filter(v => v[1] - v[0] > 1e-6 && v[3] - v[2] > 1e-6);
          });
        } // panes of another glass; their edges belong behind bars
        for (const r of rest) sheet(L.glass || 'glass', r);
        o.two = two;
      };
      const leaf = ([a, b], d, dyn) => {
        if (o.lite) return peek([a, b], d, dyn);
        if (o.style === 'glass') {
          const two = o.two;
          if (two) o.two = { ...two, o: w.at(0, d) };
          /* the two finishes meet at the glass */ sash(
            leafMat,
            [a, b],
            [0.021, z1 - 0.012],
            d,
            Math.min(o.stile ?? 0.35, (b - a) / 4),
            th,
            dyn,
          );
          o.two = two;
          return;
        }
        B(leafMat, [a, b], [d - th / 2, d + th / 2], [0.021, z1 - 0.012], dyn);
        if (o.style !== 'flush')
          for (const sd of [1, -1])
            for (const [h0, h1] of [
              [0.7, z1 * 0.42],
              [z1 * 0.5, z1 - 0.5],
            ]) {
              const D = sd > 0 ? [d + th / 2, d + th / 2 + 0.03] : [d - th / 2 - 0.03, d - th / 2];
              B(leafMat, [a + 0.4, b - 0.4], D, [h0, h1], dyn);
            }
      };
      // a carved wooden pull: a flat, softened oval in section, thinning to rounded ends, bowed sideways in the plane of the door, with a shallow channel down the middle of its face. side = which way it bows, along the wall
      const arc = (k, q, side, k0, lean, dyn) => {
        const m = o.pullMat || 'walnut',
          c = z1 / 2,
          l = o.pull / 2,
          bow = Math.abs(o.pullArc),
          R = (l * l + bow * bow) / 2 / bow,
          A = Math.asin(l / R),
          W = 0.094,
          T = 0.05,
          gap = 0.125,
          X = 0.68,
          E = 0.66,
          deep = 0.04,
          p = part(o, m, dyn),
          first = p.pos.length / 3,
          nt = 96,
          nf = 72,
          pw = v => Math.sign(v) * Math.abs(v) ** 0.83,
          off = q(1) > q(0) ? 0 : 5;
        const at = (t, f) => {
            const a = t * A,
              n = (1 - 0.22 * t * t) * Math.sqrt(Math.max(0, 1 - Math.abs(t) ** 16)),
              x = pw(Math.cos(f)),
              y = pw(Math.sin(f)),
              cut = y > 0 ? Math.max(0, 1 - (x / X) ** 2 - Math.abs(t / E) ** 4) * deep : 0,
              r = R + x * W * n;
            return [
              k + side * (r * Math.cos(a) - R + bow),
              gap + T + y * T * n ** 0.8 - cut,
              c + r * Math.sin(a),
            ];
          },
          co = Math.cos(lean),
          si = Math.sin(lean),
          put = v =>
            P(
              k0 + (v[0] - k0) * co + (v[2] - c) * si,
              q(v[1]),
              c + (v[2] - c) * co - (v[0] - k0) * si,
            ); // turned about its middle, k0
        for (let i = 0; i <= nt; i++)
          for (let j = 0; j <= nf; j++) {
            const t = Math.sin((i / nt - 0.5) * Math.PI) * 0.9999,
              f = (j / nf) * 2 * Math.PI,
              a = at(t, f),
              e = 1e-4,
              [t0, t1, f0, f1] = [
                at(Math.max(-1, t - e), f),
                at(Math.min(1, t + e), f),
                at(t, f - 0.02),
                at(t, f + 0.02),
              ].map(put),
              u = add(t1, t0, -1),
              v = add(f1, f0, -1);
            let N = [
              u[1] * v[2] - u[2] * v[1],
              u[2] * v[0] - u[0] * v[2],
              u[0] * v[1] - u[1] * v[0],
            ];
            const L = Math.hypot(...N) || 1,
              mid = put([
                k + side * (R * Math.cos(t * A) - R + bow),
                gap + T * 0.6,
                c + R * Math.sin(t * A),
              ]),
              b = put(a);
            N = N.map(v => v / L);
            if (dot(N, add(b, mid, -1)) < 0) N = N.map(v => -v);
            p.pos.push(...b);
            p.nor.push(...N);
            p.uv.push(a[0] + a[1] + off, a[2] + off);
          }
        const V = i => p.pos.slice(i * 3, i * 3 + 3),
          M = i => p.nor.slice(i * 3, i * 3 + 3);
        for (let i = 0; i < nt; i++)
          for (let j = 0; j < nf; j++) {
            const a = first + i * (nf + 1) + j,
              b = a + 1,
              d = a + nf + 1;
            for (const [x, y, z] of [
              [a, b, d + 1],
              [a, d + 1, d],
            ]) {
              const u = add(V(y), V(x), -1),
                v = add(V(z), V(x), -1),
                n = [
                  u[1] * v[2] - u[2] * v[1],
                  u[2] * v[0] - u[0] * v[2],
                  u[0] * v[1] - u[1] * v[0],
                ];
              p.idx.push(...(dot(n, add(add(M(x), M(y), 1), M(z), 1)) < 0 ? [x, z, y] : [x, y, z]));
            }
          }
        for (const t of [-0.72, 0.72]) {
          const [x, , z] = at(t, Math.PI / 2);
          rod(
            o,
            o.pullFoot || 'black',
            put([x, 0, z]),
            put([x, gap + T * 0.5, z]),
            0.026,
            0.026,
            24,
            dyn,
          );
        }
      };
      // the long bar on both sides of a leaf: square, or round with its ends knurled; k = its middle along the wall
      const bars = (k, d, dyn, side = -1) => {
        const m = o.pullMat || 'steel',
          h = [z1 / 2 - o.pull / 2, z1 / 2 + o.pull / 2];
        for (const sd of [1, -1]) {
          const q = v => d + sd * (th / 2 + v),
            D = (a, b) => [q(a), q(b)].sort((x, y) => x - y);
          if (o.pullArc) {
            const lean = (side * (o.pullTilt || 0) * Math.PI) / 180;
            if (o.pullArc > 0) arc(k, q, side, k + side * o.pullArc, lean, dyn);
            else arc(k - side * o.pullArc, q, -side, k, lean, dyn);
            continue;
          }
          if (o.pullOffset) {
            // a D bent from round bar that leans away from the door's edge at 45 degrees
            const s = o.pullOffset,
              r = 0.042,
              c = 0.1,
              V = (t, z) => P(k + side * s * t, q(s * t), z),
              run = [];
            if (o.pullReach) {
              // or straight out of the door by that much, a right angle sideways by `pullReach`, and only there the upright grip
              const e = k + side * o.pullReach,
                C = [
                  [k, 0, h[0]],
                  [k, s, h[0]],
                  [e, s, h[0]],
                  [e, s, h[1]],
                  [k, s, h[1]],
                  [k, 0, h[1]],
                ],
                turn = Math.min(s, o.pullReach) * 0.55,
                soft = o.pullReach * 0.32;
              /* the kink is rounder than the corners of the D */ C.forEach((v, i) => {
                const R = i === 1 || i === 4 ? turn : soft;
                if (!i || i === 5) {
                  run.push(P(v[0], q(v[1]), v[2]));
                  return;
                }
                const to = w => {
                    const d = w.map((x, j) => x - v[j]),
                      l = Math.hypot(...d);
                    return d.map(x => x / l);
                  },
                  a = to(C[i - 1]),
                  b = to(C[i + 1]);
                for (let j = 0; j <= 10; j++) {
                  const f = ((j / 10) * Math.PI) / 2,
                    [x, y, z] = v.map(
                      (m, n) => m + R * (a[n] * (1 - Math.sin(f)) + b[n] * (1 - Math.cos(f))),
                    );
                  run.push(P(x, q(y), z));
                }
              });
              for (const z of h) rod(o, m, P(k, q(0), z), P(k, q(0.018), z), 0.066, 0.066, 24, dyn);
            } else
              for (const [z, e] of [
                [h[0], 1],
                [h[1], -1],
              ]) {
                const pts = Array.from({ length: 9 }, (_, i) => {
                  const a = ((i / 8) * Math.PI) / 2;
                  return V(1 - (c / s) * 0.7071 * (1 - Math.sin(a)), z + e * c * (1 - Math.cos(a)));
                });
                run.push(...(e > 0 ? [V(0, z), ...pts] : [...pts.reverse(), V(0, z)]));
                rod(o, m, P(k, q(0), z), P(k, q(0.018), z), 0.066, 0.066, 24, dyn);
              }
            // one bar swept along that line: rings that share their edges, so the bends stay smooth
            const unit = v => {
                const l = Math.hypot(...v) || 1;
                return v.map(x => x / l);
              },
              X = (a, b) => [
                a[1] * b[2] - a[2] * b[1],
                a[2] * b[0] - a[0] * b[2],
                a[0] * b[1] - a[1] * b[0],
              ],
              p = part(o, m, dyn),
              first = p.pos.length / 3,
              n = 24;
            let gone = 0,
              flat_ = unit(X(add(run[1], run[0], -1), [0, 0, 1]));
            run.forEach((a, i) => {
              const t = unit(
                add(run[Math.min(run.length - 1, i + 1)], run[Math.max(0, i - 1)], -1),
              );
              {
                const l = t.reduce((s, x, y) => s + x * flat_[y], 0);
                flat_ = unit(add(flat_, t, -l));
              }
              /* carried along without twisting, also out of one plane */ const v = X(t, flat_);
              if (i) gone += Math.hypot(...add(a, run[i - 1], -1));
              for (let j = 0; j <= n; j++) {
                const f = (j / n) * 2 * Math.PI,
                  N = flat_.map((x, y) => x * Math.cos(f) + v[y] * Math.sin(f));
                p.pos.push(...a.map((x, y) => x + N[y] * r));
                p.nor.push(...N);
                p.uv.push(f * r, gone);
                if (i && j) {
                  const d = first + i * (n + 1) + j,
                    e = d - n - 1;
                  p.idx.push(e - 1, e, d, e - 1, d, d - 1);
                }
              }
            });
            continue;
          }
          if (!o.pullRound) {
            B(m, [k - 0.045, k + 0.045], D(0.1, 0.18), h, dyn);
            for (const z of [h[0] + 0.25, h[1] - 0.33])
              B(m, [k - 0.04, k + 0.04], D(0, 0.1), [z, z + 0.08], dyn);
            continue;
          }
          const g = o.pullKnurl || 0,
            r = 0.047,
            c = 0.14,
            off = Math.max(0.29, g + 0.1);
          rod(o, m, P(k, q(c), h[0] + g), P(k, q(c), h[1] - g), r, r, 28, dyn);
          if (g) {
            knurl(o, m, P(k, q(c), h[0]), P(k, q(c), h[0] + g), r, dyn);
            knurl(o, m, P(k, q(c), h[1] - g), P(k, q(c), h[1]), r, dyn);
          }
          for (const z of [h[0] + off, h[1] - off])
            rod(o, m, P(k, q(0), z), P(k, q(c), z), 0.032, 0.032, 20, dyn);
        }
      };
      // butt hinges at the heights hinges.z: a plate let into the frame and one into the leaf's edge, their knuckles taking turns around a pin that stands in front of the gap, where the leaf turns
      const PIN = 0.024,
        butts = (e, k, dyn) => {
          const { z: at, high = 5 / 12, mat: m = 'steel' } = o.hinges,
            F = into > 0 ? w.a : w.b,
            Y = v => F + into * v,
            x0 = e + k * 0.005,
            N = 28,
            two = o.two;
          o.two = null;
          const ring = (mat, r, z0, z1, own) => {
            const V = (i, z) =>
              P(
                x0 + r * Math.cos((i / N) * 2 * Math.PI),
                Y(PIN) + r * Math.sin((i / N) * 2 * Math.PI),
                z,
              );
            for (let i = 0; i < N; i++) {
              const t = ((i + 0.5) / N) * 2 * Math.PI,
                c = Math.cos(t),
                s = Math.sin(t);
              face(
                o,
                mat,
                [V(i, z0), V(i + 1, z0), V(i + 1, z1), V(i, z1)],
                [0, 1, 2].map(j => c * u[j] + s * (w.v[j] || 0)),
                own,
              );
              for (const [z, q] of [
                [z0, -1],
                [z1, 1],
              ])
                face(o, mat, [P(x0, Y(PIN), z), V(i, z), V(i + 1, z)], [0, 0, q], own);
            }
          };
          const span = (p, q) => [p, q].sort((s, t) => s - t),
            dot = (mat, x, side, y, z, r, own) => {
              const V = i =>
                P(
                  x,
                  Y(y) + r * Math.cos((i / 20) * 2 * Math.PI),
                  z + r * Math.sin((i / 20) * 2 * Math.PI),
                );
              for (let i = 0; i < 20; i++)
                face(
                  o,
                  mat,
                  [P(x, Y(y), z), V(i), V(i + 1)],
                  u.map(v => v * side),
                  own,
                );
            };
          for (const c of at) {
            const lo = c - high / 2,
              step = high / 5;
            for (let i = 0; i < 5; i++)
              ring(
                m,
                0.0235,
                lo + i * step + 0.0008,
                lo + (i + 1) * step - 0.0008,
                i % 2 ? dyn : undefined,
              );
            ring(m, 0.012, lo, lo + high, undefined);
            ring(m, 0.019, lo - 0.008, lo, undefined);
            ring(m, 0.019, lo + high, lo + high + 0.008, undefined);
            for (const [x, side, own] of [
              [e + k * 0.0015, k, undefined],
              [e + k * 0.0085, -k, dyn],
            ]) {
              B(m, span(x, x - side * 0.002), span(Y(-0.125), Y(PIN * 0.6)), [lo, lo + high], own);
              [-0.4, -0.14, 0.14, 0.4].forEach((q, i) => {
                const y = i % 3 ? -0.092 : -0.045,
                  z = c + q * high;
                dot('black', x + side * 0.0002, side, y, z, 0.0165, own);
                dot(m, x + side * 0.0004, side, y, z, 0.015, own);
                for (const [p, r] of [
                  [0.009, 0.002],
                  [0.002, 0.009],
                ])
                  B(
                    'black',
                    span(x + side * 0.0004, x + side * 0.0007),
                    [Y(y) - p, Y(y) + p],
                    [z - r, z + r],
                    own,
                  );
              });
            }
          }
          o.two = two;
        };
      const swing = (a, b, atEnd, n) => {
        const pin = (atEnd ? b : a) + (atEnd ? -1 : 1) * 0.005,
          piv = o.hinges
            ? w.at(pin, into > 0 ? w.a + PIN : w.b - PIN)
            : w.at(atEnd ? b : a, into > 0 ? w.a : w.b),
          dyn = {
            key: o.id + n,
            door: o.id,
            kind: 'swing',
            piv,
            ang: ((atEnd ? -1 : 1) * into * (o.angle ?? 88) * Math.PI) / 180,
            open: isOpen,
          },
          d = into > 0 ? w.a - th / 2 : w.b + th / 2;
        leaf([a + 0.01, b - 0.01], d, dyn);
        if (o.hinges) butts(atEnd ? b : a, atEnd ? -1 : 1, dyn);
        const ki = o.pullIn ?? 0.25,
          kx = atEnd ? a + ki : b - ki;
        if (o.pull) bars(kx, d, grip(dyn), atEnd ? 1 : -1);
        else if (o.knob !== false)
          for (const sd of [1, -1])
            B(
              'steel',
              [kx - 0.04, kx + 0.04],
              sd > 0 ? [d + th / 2, d + th / 2 + 0.16] : [d - th / 2 - 0.16, d - th / 2],
              [2.95, 3.03],
              grip(dyn),
            );
      };
      if (type === 'pivot') {
        const pv = s0 + (o.pivot ?? 0.5),
          dyn = {
            key: o.id,
            door: o.id,
            kind: 'swing',
            piv: w.at(pv, mid),
            ang: (into * (o.angle ?? 88) * Math.PI) / 180,
            open: isOpen,
          };
        leaf([s0 + 0.03, s1 - 0.03], mid, dyn);
        if (o.pull) bars(s1 - 0.375, mid, grip(dyn));
      }
      const slide = (a, b, d, by, n) =>
          leaf([a, b], d, {
            key: o.id + n,
            door: o.id,
            kind: 'slide',
            by: [w.u[0] * by, w.u[1] * by],
            open: isOpen,
          }),
        m = (s0 + s1) / 2;
      if (/^(swing|double)$/.test(type) && o.stop !== false) {
        // strips the leaf closes against, so no light comes in around it
        const d = into > 0 ? w.a - th : w.b + th,
          D = into > 0 ? [d - 0.06, d - 0.003] : [d + 0.003, d + 0.06],
          k = 0.09;
        B(trim, [s0, s0 + k], D, [0, z1]);
        B(trim, [s1 - k, s1], D, [0, z1]);
        B(trim, [s0 + k, s1 - k], D, [z1 - k, z1]);
        if (o.rooms.includes(null) && !o.threshold) B(trim, [s0 + k, s1 - k], D, [0, 0.06]); // threshold, on outside doors
        const F = into > 0 ? w.a : w.b,
          Y = v => F - into * v,
          two = o.two;
        o.two = null; // v = how far out from the room side of the wall
        if (o.threshold) {
          // a metal threshold as deep as the wall: grooved and sloping to the outside, a 1/2" ridge the leaf closes against, low under the leaf, and a thin edge over the floor
          const T = w.a - w.b,
            outward = into > 0 ? !sides[0] && sides[1] : !sides[1] && sides[0],
            [v0, v1] = [T + 0.025, th + 0.062],
            zt = v => 0.003 + (0.035 * (v0 - v)) / (v0 - v1),
            top = [
              [v0, -0.045],
              [v0, 0.003],
            ];
          for (let i = 1; i < 6; i++) {
            const v = v0 + ((v1 - v0) * i) / 6;
            top.push(
              [v + 0.006, zt(v + 0.006)],
              [v + 0.004, zt(v) - 0.005],
              [v - 0.004, zt(v) - 0.005],
              [v - 0.006, zt(v - 0.006)],
            );
          }
          top.push(
            [v1, 0.038],
            [th + 0.056, 0.0415],
            [th + 0.006, 0.0415],
            [th + 0.003, 0.038],
            [th + 0.003, 0.012],
            [0, 0.012],
            [-0.035, 0.001],
          );
          if (outward) {
            const r = Math.max(T, th + 0.05);
            top.splice(
              0,
              top.length,
              [r + 0.075, -0.045],
              [r + 0.075, 0.003],
              [r + 0.02, 0.036],
              [r + 0.012, 0.0415],
              [th + 0.006, 0.0415],
              [th + 0.003, 0.038],
              [th + 0.003, 0.015],
              [0, 0.013],
              [-0.03, 0.008],
              [-0.075, -0.012],
              [-0.075, -0.045],
            );
          } // the leaf opens to the outside: the ridge stands on its room side and slopes down to the floor
          as({ g: u, flat: u, at: P(s0, Y(top[0][0]), 0) }, () => {
            for (let i = 1; i < top.length; i++) {
              const [[a, p], [b, q]] = [top[i - 1], top[i]],
                l = Math.hypot(a - b, q - p),
                nn = [0, 1, 2].map(
                  j => (((w.v[j] || 0) * into * (p - q)) / l) * 1 + (j === 2 ? (a - b) / l : 0),
                );
              face(
                o,
                o.threshold,
                [P(s0, Y(a), p), P(s1, Y(a), p), P(s1, Y(b), q), P(s0, Y(b), q)],
                nn,
              );
              if (a - b > EPS)
                for (const [x, e] of [
                  [s0, -1],
                  [s1, 1],
                ])
                  face(
                    o,
                    o.threshold,
                    [P(x, Y(a), -0.045), P(x, Y(b), -0.045), P(x, Y(b), q), P(x, Y(a), p)],
                    u.map(c => c * e),
                  );
            }
          });
        }
        if (o.seal)
          for (const [out, w0, w1] of [
            [0.007, 0.046, 0.082],
            [0.014, 0.054, 0.074],
          ]) {
            const V = [Y(th + 0.004), Y(th + 0.003 - out)].sort((s, t) => s - t),
              lo = o.threshold ? 0.04 : 0;
            for (const x of [
              [s0 + w0, s0 + w1],
              [s1 - w1, s1 - w0],
            ])
              B(o.seal, x, V, [lo, z1 - w0]);
            B(o.seal, [s0 + w1, s1 - w1], V, [z1 - w1, z1 - w0]);
          } // a soft strip in the stops; the closed leaf squeezes it flat
        o.two = two;
      }
      if (type === 'swing') swing(s0, s1, hinge, '');
      else if (type === 'double') {
        swing(s0, m, 0, 'a');
        swing(m, s1, 1, 'b');
      } else if (type === 'slider') {
        const k = hinge ? 1 : -1;
        leaf(k > 0 ? [m, s1] : [s0, m], mid - 0.08);
        {
          const q = k > 0 ? [m, s1] : [s0, m];
          solids.push({
            P: [w.at(q[0], mid - 0.15), w.at(q[1], mid - 0.15), w.at(q[1], mid), w.at(q[0], mid)],
            z0: z,
            z1: z + z1,
            door: o.id,
          });
        }
        slide(k > 0 ? s0 : m - 0.1, k > 0 ? m + 0.1 : s1, mid + 0.08, k * (o.width / 2), '');
      } else if (type === 'pocket') {
        if (o.lock || o.jamb)
          pocketSet(o, w, { s0, s1, z1, mid, th, k: hinge ? -1 : 1, isOpen, leafMat, trim, P, B });
        else slide(s0, s1, mid, (hinge ? 1 : -1) * (o.width - 0.1), '');
      } else if (type !== 'pivot') warn(`door "${o.id}": unknown type "${type}"`, o.src);
    }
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

  // ---- floors and ceilings
  const cutAll = (tris, holes) => holes.reduce((ps, h) => ps.flatMap(p => minusRect(p, h)), tris),
    floors = [...slabs];
  for (const r of rooms) {
    const T = triangulate(r.outline),
      z = r.L.z + (r.z ?? 0);
    if (Math.abs(area(r.outline)) < 1) warn(`room "${r.id}" is smaller than 1 sq ft`, r.src);
    for (const p of cutAll(T, r.holes))
      face(
        r,
        r.floor,
        p.map(q => [...q, z]),
        [0, 0, 1],
      );
    floors.push({ P: r.outline, holes: r.holes, z, room: r.id });
    if (r.ceiling === 'roof') {
      if (!roofs.some(q => q.L === r.L))
        warn(`room "${r.id}" has ceiling: 'roof' but level "${r.L.id}" has no roof`, r.src);
      continue;
    }
    if (r.ceiling === null) continue;
    const lit = skylights
        .filter(k => roofBy.get(k.in)?.L === r.L)
        .map(k => [k.r[0][0], k.r[0][1], k.r[2][0], k.r[2][1]]),
      c = { ...r, kind: 'ceiling', id: r.id + ' ceiling', layer: 'ceiling' };
    for (const p of cutAll(T, [...lit, ...(r.ceilingHoles || [])]))
      face(
        c,
        r.ceilingMat || 'paint',
        p.map(q => [...q, r.L.z + r.ceiling]),
        [0, 0, -1],
      );
  }

  // ---- roofs
  // corrugated sheets as real waves. A sheet keeps its width and its square ends whatever the roof does: on a twisted roof, which is longer across at one end than at the other,
  // the waves drift out of line with the side edges, and the sheets' ends step in and out a little. a = along the waves, b = across them, s = across, measured on the slope as the sheets lie
  const corrugate = r => {
    const { run, wave, depth, width, over } = {
        run: 'x',
        wave: 2.6667 / 12,
        depth: 0.0625,
        width: 2.6667,
        over: 0.12,
        ...r.sheets,
      },
      X = run === 'x',
      [lo, hi] = [r.edge[0], r.edge[2]],
      [a0, a1, b0, b1] = X ? [lo[0], hi[0], lo[1], hi[1]] : [lo[1], hi[1], lo[0], hi[0]],
      z = (a, b) => (X ? r.zAt(a, b) : r.zAt(b, a));
    const up = b => (z(a1, b) - z(a0, b)) / (a1 - a0),
      side = a => (z(a, b1) - z(a, b0)) / (b1 - b0),
      len = a => Math.hypot(1, side(a)),
      total = Math.max(len(a0), len(a1)) * (b1 - b0),
      p = part({ ...r, id: `${r.id} sheets` }, r.top),
      flat = (p.flat = { pos: [], nor: [] }); // flat: what the soft light uses instead, one smooth sheet closed off at the roof's edge (its lip would hide the sky from the few nodes on the thin edge below)
    const cuts = cutsOf(r, CURB - 0.03),
      steps = Math.max(1, Math.round((a1 - a0 - 0.6) / 3)),
      as = [
        a0 - over,
        ...[
          ...Array.from({ length: steps + 1 }, (_, i) => a0 + 0.3 + ((a1 - a0 - 0.6) * i) / steps),
          ...cuts.flatMap(h => (X ? [h[0], h[2]] : [h[1], h[3]])),
        ]
          .filter(a => a > a0 && a < a1)
          .sort((p, q) => p - q),
        a1 + over,
      ],
      m = Math.round(width / wave) * 8;
    const strip = (s0, rows, face) => {
      const first = p.pos.length / 3,
        out = (n, to) => {
          const l = Math.hypot(...n) * face;
          to.push(...(X ? n : [n[1], n[0], n[2]]).map(v => v / l));
        };
      for (const k of rows)
        for (let j = 0; j <= m; j++) {
          const A = as[k],
            L = len(A),
            b = Math.min(b1, b0 + (s0 + (j / m) * width) / L),
            s = (b - b0) * L,
            a = k === 0 || k === as.length - 1 ? A - (s - s0 - width / 2) * up(b) * side(A) : A,
            t = (2 * Math.PI * s) / wave,
            h = depth * (0.5 + 0.5 * Math.cos(t)),
            base = z(a, b) + r.thick + 0.005;
          p.pos.push(...(X ? [a, b] : [b, a]), base + h);
          out([-up(b), -side(a) + ((depth * Math.PI) / wave) * Math.sin(t) * L, 1], p.nor);
          p.uv.push(s, a);
          const e = Math.min(a1, Math.max(a0, a));
          if (face > 0) {
            flat.pos.push(...(X ? [e, b] : [b, e]), z(e, b) + r.thick + 0.005 + depth);
            out([-up(b), -side(a), 1], flat.nor);
          } else {
            const far = rows[0] > 0,
              v = [far ? a1 : a0, b];
            flat.pos.push(
              ...(X ? v : [b, v[0]]),
              z(...v) + r.thick + 0.005 + (k === 0 || k === as.length - 1 ? depth : 0),
            );
            flat.nor.push(...(X ? [far ? 1 : -1, 0, 0] : [0, far ? 1 : -1, 0]));
          }
        }
      for (let k = 0; k < rows.length - 1; k++)
        for (let j = 0; j < m; j++) {
          const a = first + k * (m + 1) + j,
            b = a + 1,
            c = a + m + 1,
            d = c + 1,
            mid = i => (p.pos[a * 3 + i] + p.pos[d * 3 + i]) / 2;
          if (cuts.some(h => inside(h, mid(0), mid(1)))) continue;
          p.idx.push(...(face > 0 === X ? [a, c, d, a, d, b] : [a, d, c, a, b, d]));
        }
    };
    for (let s0 = 0; s0 < total - 0.01; s0 += width) {
      strip(
        s0,
        as.map((_, k) => k),
        1,
      );
      strip(s0, [0, 1], -1);
      strip(s0, [as.length - 2, as.length - 1], -1);
    } // their underside only shows at the ends
  };
  const cutsOf = (r, more = 0) =>
      skylights
        .filter(k => k.in === r.id || k.also?.includes(r.id))
        .map(k => {
          const m = more + (k.in === r.id ? 0 : 0.006);
          return [k.r[0][0] - m, k.r[0][1] - m, k.r[2][0] + m, k.r[2][1] + m];
        }),
    CURB = 0.125,
    inside = (h, x, y) => x > h[0] && x < h[2] && y > h[1] && y < h[3];
  for (const r of roofs) {
    if (r.sheets && !(['hypar', 'flat', 'shed'].includes(r.type || 'flat') && r.rect)) {
      warn(`roof "${r.id}": sheets only work on a hypar, flat or shed roof drawn with rect`, r.src);
      r.sheets = null;
    }
    const cover = r.sheets ? r.fascia : r.top;
    if (r.sheets) corrugate(r);
    const holes = cutsOf(r),
      zp = (p, q) => p[0] + p[1] * q[0] + p[2] * q[1];
    for (const pl of r.planes)
      for (const t of triangulate(r.edge)) {
        let P = t;
        for (const o of r.planes) if (o !== pl && P.length) P = clip(P, q => zp(o, q) - zp(pl, q));
        if (!P.length) continue;
        for (const c of cutAll([P], holes)) {
          face(
            r,
            r.under,
            c.map(q => [...q, zp(pl, q)]),
            [0, 0, -1],
          );
          face(
            r,
            cover,
            c.map(q => [...q, zp(pl, q) + r.thick]),
            [0, 0, 1],
          );
        }
      }
    if (r.type === 'hypar') {
      const [x0, y0] = r.edge[0],
        [x1, y1] = r.edge[2],
        e = 0.01,
        grid = (a, b, k) => {
          const n = Math.max(4, Math.ceil(b - a)),
            more = holes.flatMap(h => [h[k], h[k + 2]]).filter(v => v > a && v < b);
          return [
            ...Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n).filter(
              (v, i) => i === 0 || i === n || more.every(m => Math.abs(m - v) > 0.05),
            ),
            ...more,
          ].sort((p, q) => p - q);
        },
        gx = grid(x0, x1, 0),
        gy = grid(y0, y1, 1),
        nx = gx.length - 1,
        ny = gy.length - 1;
      for (const [m, k, dz] of [
        [r.under, -1, 0],
        [cover, 1, r.thick],
      ]) {
        const p = part(r, m),
          s = p.pos.length / 3;
        for (let j = 0; j <= ny; j++)
          for (let i = 0; i <= nx; i++) {
            const x = gx[i],
              y = gy[j],
              z = r.zAt(x, y),
              n = [(z - r.zAt(x + e, y)) / e, (z - r.zAt(x, y + e)) / e, 1],
              l = Math.hypot(...n);
            p.pos.push(x, y, z + dz);
            p.nor.push(...n.map(v => (v / l) * k));
            p.uv.push(...(materials[p.mat].grain === 'x' ? [y, x] : [x, y]));
          }
        for (let j = 0; j < ny; j++)
          for (let i = 0; i < nx; i++) {
            if (holes.some(h => inside(h, (gx[i] + gx[i + 1]) / 2, (gy[j] + gy[j + 1]) / 2)))
              continue;
            const a = s + j * (nx + 1) + i,
              b = a + 1,
              c = a + nx + 1,
              d = c + 1;
            p.idx.push(...(k > 0 ? [a, b, d, a, d, c] : [a, d, b, a, c, d]));
          }
      }
    }
    r.edge.forEach((p, i) => {
      const q = r.edge[(i + 1) % r.edge.length],
        ts = new Set([0, 1]);
      for (const a of r.planes)
        for (const b of r.planes) {
          const f0 = zp(a, p) - zp(b, p),
            f1 = zp(a, q) - zp(b, q);
          if (f0 * f1 < 0) ts.add(f0 / (f0 - f1));
        }
      const S = [...ts]
        .sort((a, b) => a - b)
        .map(t => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      for (let k = 0; k < S.length - 1; k++) {
        const [a, b] = [S[k], S[k + 1]],
          za = r.zAt(...a),
          zb = r.zAt(...b);
        face(
          r,
          r.fascia,
          [
            [...a, za],
            [...b, zb],
            [...b, zb + r.thick],
            [...a, za + r.thick],
          ],
          [q[1] - p[1], p[0] - q[0], 0],
        );
      }
    });
  }
  for (const k of skylights) {
    const r = roofBy.get(k.in);
    if (!r) {
      warn(`skylight "${k.id}" is in roof "${k.in}", which does not exist`, k.src);
      continue;
    }
    k.level = r.level;
    const c = [(k.r[0][0] + k.r[2][0]) / 2, (k.r[0][1] + k.r[2][1]) / 2],
      room = roomAt(r.L, ...c),
      low = q => (room && typeof room.ceiling === 'number' ? r.L.z + room.ceiling : r.zAt(...q));
    if (r.type === 'hypar') {
      // a flat skylight on a twisted roof: boards cut to a taper stand on the rafters around the hole and make a flat seat, on the plane that misses the roof least (by the same bit at all four corners)
      const [[x0, y0], , [x1, y1]] = k.r,
        z = (x, y) => r.zAt(x, y) + r.thick,
        [A, B, C, D] = [z(x0, y0), z(x1, y0), z(x1, y1), z(x0, y1)],
        gx = (B - A + C - D) / 2 / (x1 - x0),
        gy = (D - A + C - B) / 2 / (y1 - y0),
        off = Math.abs(A - B + C - D) / 4,
        h = (k.curb ?? 1 / 3) + off,
        mid = (A + B + C + D) / 4,
        top = (x, y) => mid + gx * (x - c[0]) + gy * (y - c[1]) + h,
        t = CURB,
        out = rect([x0 - t, y0 - t, x1 + t, y1 + t]);
      k.off = off;
      const wood = k.shaft || 'fir',
        metal = k.frame || r.fascia;
      k.r.forEach((p, i) => {
        const q = k.r[(i + 1) % 4],
          P = out[i],
          Q = out[(i + 1) % 4],
          n = [p[1] - q[1], q[0] - p[0], 0];
        face(
          k,
          wood,
          [
            [...p, r.zAt(...p) - 0.02],
            [...q, r.zAt(...q) - 0.02],
            [...q, top(...q)],
            [...p, top(...p)],
          ],
          n,
        );
        face(
          k,
          metal,
          [
            [...P, z(...P)],
            [...Q, z(...Q)],
            [...Q, top(...Q)],
            [...P, top(...P)],
          ],
          n.map(v => -v),
        );
      });
      // the frame and glass are a true rectangle in that plane, which the opening, straight above the rafters, is not quite
      const unit = v => {
          const l = Math.hypot(...v);
          return v.map(a => a / l);
        },
        u = unit([1, 0, gx]),
        n = unit([-gx, -gy, 1]),
        v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]],
        lap = 0.04,
        a = ((x1 - x0) / 2 + t) / u[0] + lap,
        b = ((y1 - y0) / 2 + t) / v[1] + lap,
        w = t + lap,
        O = [...c, top(...c)],
        P = (s, d, e) => [0, 1, 2].map(i => O[i] + u[i] * s + v[i] * d + n[i] * e),
        neg = m => m.map(q => -q);
      const bar = (s0, s1, d0, d1, e0, e1) => {
        const F = (pts, m) =>
          face(
            k,
            metal,
            pts.map(q => P(...q)),
            m,
          );
        F(
          [
            [s0, d0, e1],
            [s1, d0, e1],
            [s1, d1, e1],
            [s0, d1, e1],
          ],
          n,
        );
        F(
          [
            [s0, d0, e0],
            [s1, d0, e0],
            [s1, d1, e0],
            [s0, d1, e0],
          ],
          neg(n),
        );
        for (const [s, m] of [
          [s0, neg(u)],
          [s1, u],
        ])
          F(
            [
              [s, d0, e0],
              [s, d1, e0],
              [s, d1, e1],
              [s, d0, e1],
            ],
            m,
          );
        for (const [d, m] of [
          [d0, neg(v)],
          [d1, v],
        ])
          F(
            [
              [s0, d, e0],
              [s1, d, e0],
              [s1, d, e1],
              [s0, d, e1],
            ],
            m,
          );
      };
      bar(-a, a, -b, w - b, 0, 0.13);
      bar(-a, a, b - w, b, 0, 0.13);
      bar(-a, w - a, w - b, b - w, 0, 0.13);
      bar(a - w, a, w - b, b - w, 0, 0.13);
      const g = 0.02;
      bar(-a, a, -b, g - b, -0.12, 0);
      bar(-a, a, b - g, b, -0.12, 0);
      bar(-a, g - a, g - b, b - g, -0.12, 0);
      bar(a - g, a, g - b, b - g, -0.12, 0); // the last four: the lip that comes down over the boards
      face(
        k,
        'glass',
        [
          [w - a, w - b],
          [a - w, w - b],
          [a - w, b - w],
          [w - a, b - w],
        ].map(q => P(...q, 0.09)),
        n,
      );
      continue;
    }
    k.r.forEach((p, i) => {
      const q = k.r[(i + 1) % 4];
      face(
        k,
        k.shaft || 'paint',
        [
          [...p, low(p)],
          [...q, low(q)],
          [...q, r.zAt(...q) + r.thick + 0.15],
          [...p, r.zAt(...p) + r.thick + 0.15],
        ],
        [p[1] - q[1], q[0] - p[0], 0],
      );
    });
    face(
      k,
      'glass',
      k.r.map(p => [...p, r.zAt(...p) + r.thick + 0.15]),
      [0, 0, 1],
    );
  }

  // ---- stairs: one straight flight
  for (const s of stairs) {
    const L = dist(need(s.from, `stair ${s.id}: from`), need(s.to, `stair ${s.id}: to`)),
      u = [(s.to[0] - s.from[0]) / L, (s.to[1] - s.from[1]) / L],
      v = [-u[1], u[0]],
      n = s.risers || Math.round((s.z1 - s.z0) / 0.604),
      R = (s.z1 - s.z0) / n,
      T = L / Math.max(1, n - 1),
      fr = { o: s.from, u, v, z: 0 };
    if (R > 0.66)
      warn(
        `stair "${s.id}": risers are ${(R * 12).toFixed(1)} in, steep for a house (code maximum is about 7 3/4 in)`,
        s.src,
      );
    const lip = s.block ? 0 : 0.08,
      t = s.block ? 0.004 : 0.1; // block: solid steps of brick or stone, whose front runs up to the tread
    for (let i = 0; i < n - 1; i++) {
      const y = s.z0 + R * (i + 1);
      boxIn(s, s.mat, fr, [i * T - lip, (i + 1) * T], [-s.width / 2, s.width / 2], [y - t, y]);
      if (!s.openRisers)
        boxIn(
          s,
          s.riser || 'trim',
          fr,
          [i * T, i * T + 0.06],
          [-s.width / 2, s.width / 2],
          [y - R, y - t],
        );
    }
    const P = (a, d) => [s.from[0] + u[0] * a + v[0] * d, s.from[1] + u[1] * a + v[1] * d];
    ramps.push({
      P: [P(0, -s.width / 2), P(L, -s.width / 2), P(L, s.width / 2), P(0, s.width / 2)],
      from: s.from,
      u,
      L,
      z0: s.z0,
      z1: s.z1,
    });
  }

  // ---- things worth a second look
  {
    const lit = new Set(),
      used = new Map();
    for (const c of circuits) {
      c.feeds = c.feeds
        .map(n => {
          const o =
            objects.find(o => o.id === n && lamps.some(l => l.id === `${o.kind} ${n}`)) ||
            objects.find(o => o.id === n);
          if (!o) {
            warn(`circuit "${c.id}" feeds "${n}", which is not in the house now`, c.src);
            return null;
          }
          const k = `${o.kind} ${n}`;
          if (lit.has(k)) warn(`"${n}" is on two circuits, the second is "${c.id}"`, c.src);
          lit.add(k);
          return k;
        })
        .filter(Boolean);
      for (const a of c.at) {
        const k = `${a.plate}, place ${a.place}`;
        if (!paddles.some(p => p.plate === a.plate && p.place === a.place))
          warn(`circuit "${c.id}": there is no switch "${k}"`, c.src);
        if (used.has(k))
          warn(`switch "${k}" is on two circuits, "${used.get(k)}" and "${c.id}"`, c.src);
        used.set(k, c.id);
      }
    }
    const find = (n, by, src) => {
      const o =
        objects.find(o => o.id === n && lamps.some(l => l.id === `${o.kind} ${n}`)) ||
        objects.find(o => o.id === n);
      if (!o) warn(`${by} is for "${n}", which is not in the house now`, src);
      return o && `${o.kind} ${n}`;
    };
    for (const d of devices) if (d.of) d.of = find(d.of, `device "${d.id}"`, d.src);
    for (const f of fixtures)
      f.of = f.of.map(n => find(n, `fixture ${f.tag}`, f.src)).filter(Boolean);
    for (const x of [...circuits, ...devices])
      if (x.breaker && !breakers.some(b => b.id === x.breaker))
        warn(`"${x.id}" is on breaker "${x.breaker}", which does not exist`, x.src);
    if (fixtures.length)
      for (const c of circuits)
        for (const n of c.feeds)
          if (lamps.some(l => l.id === n) && !fixtures.some(f => f.of.includes(n)))
            warn(`"${n}" has no fixture type for the lighting plan`, c.src);
  }
  for (const w of walls)
    for (const e of w.ends) {
      if (e.joined || w.free) continue;
      let best = 1;
      for (const o of walls) {
        if (
          o === w ||
          o.L !== w.L ||
          o.ends.some(q => q.joined === w.id) ||
          [o.from, o.to].some(q => dist(q, w.ends[0] === e ? w.to : w.from) < 0.02)
        )
          continue;
        /* a short wall that starts where the other ends is not short of it */ const r = [
            e.P[0] - o.from[0],
            e.P[1] - o.from[1],
          ],
          s = clamp(r[0] * o.u[0] + r[1] * o.u[1], 0, o.len),
          d = dist(e.P, o.at(s, (o.a + o.b) / 2)) - o.t / 2;
        if (d < best) {
          best = d;
          e.close = o.id;
        }
      }
      if (e.close && best > 0.02)
        warn(
          `wall "${w.id}" stops ${(best * 12).toFixed(1)} in short of wall "${e.close}" at [${e.P.map(v => v.toFixed(2))}]; join them or widen the gap`,
          w.src,
        );
    }

  const framed = frameWalls(walls, recipes, warn);
  for (const b of bones)
    if (!objects.some(o => o.id === b.id)) warn(`structure: there is no object "${b.id}"`, b.src);
  const slim = ({ L, wall, ends, zAt, topAt, at, holes, ...o }) => o;
  return {
    site,
    levels,
    materials,
    assets,
    options,
    warnings,
    placed,
    solids,
    floors,
    ramps,
    parts: [...parts.values()].filter(p => p.idx.length && !p.stands),
    boxes: [...parts.values()].filter(p => p.stands), // boxes: shown only while staging is off (app/staging.js)
    walls: walls.map(w => ({
      ...slim(w),
      at: w.at,
      topAt: w.topAt,
      zBase: w.zBase,
      holes: w.holes.map(h => h.id),
    })),
    openings: openings.filter(o => o.wall).map(({ wall, L, two, ...o }) => o),
    rooms: rooms.map(r => ({ ...slim(r), holes: r.holes, z: r.L.z + (r.z ?? 0) })),
    roofs: roofs.map(r => ({ ...slim(r), zAt: r.zAt })),
    skylights,
    stairs,
    objects,
    views,
    casements,
    lamps,
    paddles,
    circuits,
    breakers,
    devices,
    fixtures,
    details,
    drawings: sheets,
    framing: { members: [...framed.members, ...sticks], walls: framed.report, bones, pipes },
  };
}
