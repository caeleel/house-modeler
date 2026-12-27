// The house kit. A house file is `export default ({ level, wall, ... }) => { ... }`; build() runs it and returns plain
// geometry data that the viewer draws and the checker inspects. No DOM and no three.js in here.
import { grow, KINDS } from './trees.js';
import { MATERIALS } from './materials.js'; import { ASSETS } from './assets/index.js';
import { EPS, area, ccw, clip, cross2, dist, inPoly, minusRect, rect, triangulate } from './geom.js';

// "houses/adu/house.js:12" for the line of house code now running
function here() {
  for (const l of (new Error().stack || '').split('\n')) { const m = l.match(/.*\/houses\/([^?:)]+):(\d+):\d+/); if (m) return `houses/${m[1]}:${m[2]}`; }
  return null;
}
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function build(houseFn, { choices = {}, decisions = {}, placed = [] } = {}) { // decisions: options the user has settled and put away ({ id: { chosen } }); they win over choices. placed: what they put in from the Library ([{ id, asset, at, z, turn }], z as in the house, not above a level)
  const parts = new Map(), warnings = [], levels = [], walls = [], openings = [], rooms = [], roofs = [], skylights = [], slabs = [], views = [], stairs = [], objects = [], solids = [], casements = [], lamps = [], options = [], materials = structuredClone(MATERIALS);
  const site = { lat: 37.77, lon: -122.42, north: 0, ground: -.5, exterior: 'siding' }, ids = new Set();
  let level = null, frame = null, holder = null, optionTag = null, auto = 0;
  const warn = (msg, src = here()) => warnings.push({ msg, src });
  const need = (v, what) => { if (v === undefined || v === null || (typeof v === 'number' && !Number.isFinite(v))) throw new Error(`${what} is missing or not a number (${here()})`); return v; };
  const claim = (id, kind) => { if (typeof id !== 'string') throw new Error(`${kind} needs a name as its first argument (${here()})`); const k = `${kind} ${id}`; if (ids.has(k)) warn(`${k} is defined twice; each ${kind} needs its own name`); ids.add(k); return id; };
  const need_level = () => { if (!level) throw new Error(`call level() before this (${here()})`); return level; };

  // ---- geometry sink: one part per object and material
  const part = (o, mat, dyn, own = '') => {
    const k = `${o.kind}|${o.id}|${mat}|${dyn ? dyn.key : ''}|${own}`; let p = parts.get(k);
    if (!materials[mat]) { warn(`unknown material "${mat}" on "${o.id}"`, o.src); mat = 'paint'; }
    if (!p) parts.set(k, p = { id: o.id, kind: o.kind, src: o.src, level: o.level, option: o.option, layer: o.layer, context: o.context, mat, dyn: dyn || null, pos: [], nor: [], uv: [], idx: [] });
    return p;
  };
  // where a pattern with a grain lies on a face: feet across the grain, feet along it. Each piece of solid wood gets its own spot of the pattern
  let piece = null; const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], AXES = { x: [1, 0, 0], y: [0, 1, 0], up: [0, 0, 1] };
  const wood = (M, pts, N) => {
    if (piece?.uv && !AXES[M.grain]) return pts.map(piece.uv); let g = AXES[M.grain] || (M.grain === 'level' && piece?.flat) || piece?.g; if (!g) { let l = 0; pts.forEach((a, i) => { const d = add(pts[(i + 1) % pts.length], a, -1), k = Math.hypot(...d); if (k > l + 1e-6) { l = k; g = d.map(v => v / k); } }); }
    const along = g => { const k = dot(g, N), t = g.map((v, i) => v - N[i] * k), l = Math.hypot(...t); return l > .3 ? t.map(v => v / l) : null; }, t = along(g) || along(Math.abs(N[2]) > .7 ? [1, 0, 0] : [-N[1], N[0], 0]), w = [N[1] * t[2] - N[2] * t[1], N[2] * t[0] - N[0] * t[2], N[0] * t[1] - N[1] * t[0]];
    const at = piece?.at, h = at && !M.boards ? [Math.sin(at[0] * 12.9 + at[1] * 78.2 + at[2] * 37.7), Math.sin(at[0] * 39.3 + at[1] * 11.1 + at[2] * 83.1)].map(v => { const k = v * 4375.5; return (k - Math.floor(k)) * 12; }) : [0, 0]; return pts.map(q => [dot(q, w) + h[0], dot(q, t) + h[1]]);
  };
  const as = (p, fn) => { const keep = piece; piece = p; try { fn(); } finally { piece = keep; } };
  // flat convex face facing `out`
  function face(o, mat, pts, out, dyn) {
    const n = [0, 0, 0]; pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length]; n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]); });
    const L = Math.hypot(...n); if (L < 1e-7) return; let N = n.map(v => v / L);
    if (o.two?.mats.has(mat)) { // another finish on the outside of a window or door, changing over in the middle of the wall
      const T = o.two, k = dot(N, [...T.v, 0]) * (dot(N, out) < 0 ? -1 : 1), d = pts.map(q => (q[0] - T.o[0]) * T.v[0] + (q[1] - T.o[1]) * T.v[1]), go = (P, m) => { if (P.length < 3) return; const keep = o.two; o.two = null; face(o, m, P, out, dyn); o.two = keep; };
      if (Math.abs(k) > .5) return go(pts, k > 0 ? T.mat : mat); const cut = s => pts.flatMap((q, i) => { const j = (i + 1) % pts.length, a = d[i] * s, b = d[j] * s, r = a >= 0 ? [q] : []; if (a * b < 0) r.push(q.map((v, c) => v + (pts[j][c] - v) * a / (a - b))); return r; });
      if (d.some(v => v > 1e-4)) go(cut(1), T.mat); if (d.some(v => v < -1e-4)) go(cut(-1), mat); return;
    }
    if (N[0] * out[0] + N[1] * out[1] + N[2] * out[2] < 0) { pts = [...pts].reverse(); N = N.map(v => -v); }
    const p = part(o, mat, dyn), s = p.pos.length / 3, h = Math.hypot(N[0], N[1]);
    const M = materials[p.mat], g = piece?.wrap ? pts.map(piece.uv) : M.grain && wood(M, pts, N); for (const [i, q] of pts.entries()) { p.pos.push(...q); p.nor.push(...N); if (g) p.uv.push(...g[i]); else p.uv.push(...(Math.abs(N[2]) > .7 ? [q[0], q[1]] : [(q[1] * N[0] - q[0] * N[1]) / h, q[2]])); }
    for (let i = 1; i < pts.length - 1; i++) p.idx.push(s, s + i, s + i + 1);
  }
  // box in a local frame: origin o, along u, across v (both horizontal unit vectors)
  function boxIn(o, mat, F, [s0, s1], [d0, d1], [z0, z1], dyn) {
    const P = (s, d, z) => [F.o[0] + F.u[0] * s + F.v[0] * d, F.o[1] + F.u[1] * s + F.v[1] * d, (F.z || 0) + z], u = [...F.u, 0], v = [...F.v, 0], neg = a => a.map(x => -x);
    if (s1 - s0 < EPS || d1 - d0 < EPS || z1 - z0 < EPS) return; const l = [s1 - s0, d1 - d0, z1 - z0], k = l.indexOf(Math.max(...l)), keep = piece; piece = { g: [u, v, [0, 0, 1]][k], flat: l[0] >= l[1] ? u : v, at: P(s0, d0, z0) };
    face(o, mat, [P(s0, d0, z0), P(s1, d0, z0), P(s1, d0, z1), P(s0, d0, z1)], neg(v), dyn); face(o, mat, [P(s0, d1, z0), P(s1, d1, z0), P(s1, d1, z1), P(s0, d1, z1)], v, dyn);
    face(o, mat, [P(s0, d0, z0), P(s0, d1, z0), P(s0, d1, z1), P(s0, d0, z1)], neg(u), dyn); face(o, mat, [P(s1, d0, z0), P(s1, d1, z0), P(s1, d1, z1), P(s1, d0, z1)], u, dyn);
    face(o, mat, [P(s0, d0, z1), P(s1, d0, z1), P(s1, d1, z1), P(s0, d1, z1)], [0, 0, 1], dyn); face(o, mat, [P(s0, d0, z0), P(s1, d0, z0), P(s1, d1, z0), P(s0, d1, z0)], [0, 0, -1], dyn); piece = keep;
  }
  const base = (id, kind, extra) => ({ id, kind, src: here(), level: level?.id, option: optionTag, ...extra });

  // ================= what house files call
  const kit = {};
  kit.house = o => Object.assign(site, o);
  kit.material = (name, o) => { materials[name] = { ...(materials[o.from] || materials[name] || { color: '#cccccc', rough: .7 }), ...o, src: here() }; };
  kit.level = (id, o) => { level = { id, z: need(o.z, `level ${id}: z`), ceiling: need(o.ceiling, `level ${id}: ceiling`), height: o.height ?? o.ceiling, src: here() }; claim(id, 'level'); levels.push(level); };

  kit.wall = (id, o) => {
    claim(id, 'wall'); const L = need_level(); need(o.from, `wall ${id}: from`); need(o.to, `wall ${id}: to`); [...o.from, ...o.to].forEach(v => need(v, `wall ${id}: from/to`));
    const t = o.thick ?? .4, len = dist(o.from, o.to); if (len < .05) return warn(`wall "${id}" has no length`);
    const u = [(o.to[0] - o.from[0]) / len, (o.to[1] - o.from[1]) / len], v = [-u[1], u[0]], line = o.line || 'center';
    walls.push({ ...base(id, 'wall'), ...o, L, t, len, u, v, a: line === 'left' ? 0 : line === 'right' ? t : t / 2, b: line === 'left' ? -t : line === 'right' ? 0 : -t / 2, holes: [] });
  };
  const opening = kind => (id, o) => {
    claim(id, kind); need(o.in, `${kind} ${id}: in (the wall's name)`); need(o.width, `${kind} ${id}: width`); if (o.at === undefined && o.center === undefined) need(o.at, `${kind} ${id}: at`);
    const sill = kind === 'window' ? need(o.sill, `window ${id}: sill`) : o.sill ?? 0, head = o.head ?? (kind === 'window' ? need(o.head, `window ${id}: head`) : 6.67);
    openings.push({ ...base(id, kind), ...o, at: o.at ?? o.center - o.width / 2, sill, head });
  };
  kit.window = opening('window'); kit.door = opening('door'); kit.opening = opening('opening');
  kit.room = (id, o) => { claim(id, 'room'); const L = need_level(); rooms.push({ ...base(id, 'room'), name: id, floor: 'oak', walls: 'paint', ceiling: L.ceiling, holes: [], ...o, L, outline: ccw(o.rect ? rect(o.rect) : need(o.outline, `room ${id}: rect or outline`)) }); };
  kit.roof = (id, o) => {
    claim(id, 'roof'); const L = need_level(), over = ccw(o.rect ? rect(o.rect) : need(o.outline, `roof ${id}: rect or outline`)), z = L.z + (o.z ?? L.ceiling), k = (o.pitch ?? 0) / 12, xs = over.map(p => p[0]), ys = over.map(p => p[1]), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    // each plane is c + gx x + gy y; the roof is the lowest of them, so gables and hips come out by themselves
    const pl = { left: [z - k * x0, k, 0], right: [z + k * x1, -k, 0], bottom: [z - k * y0, 0, k], top: [z + k * y1, 0, -k] }, type = o.type || 'flat';
    const planes = type === 'flat' ? [[z, 0, 0]] : type === 'shed' ? [pl[need(o.low, `shed roof ${id}: low ('left' | 'right' | 'top' | 'bottom')`)]] : type === 'gable' ? (need(o.ridge, `gable roof ${id}: ridge ('x' | 'y')`) === 'x' ? [pl.bottom, pl.top] : [pl.left, pl.right]) : type === 'hip' ? Object.values(pl) : type === 'hypar' ? [] : null;
    if (!planes || planes.some(p => !p)) throw new Error(`roof ${id}: type must be flat, shed, gable, hip or hypar, and low a side (${here()})`);
    // hypar: straight lines both ways between four corner heights { sw, se, ne, nw }
    const c = type === 'hypar' ? need(o.corners, `hypar roof ${id}: corners { sw, se, ne, nw }`) : null, hyp = c && ((x, y) => { const s = (x - x0) / (x1 - x0), t = (y - y0) / (y1 - y0); return L.z + c.sw * (1 - s) * (1 - t) + c.se * s * (1 - t) + c.ne * s * t + c.nw * (1 - s) * t; });
    const h = o.overhang ?? 0; if (h && !o.rect) warn(`roof "${id}": overhang only works with rect; draw the outline out to the edge instead`);
    const edge = h && o.rect ? rect([x0 - h, y0 - h, x1 + h, y1 + h]) : over;
    roofs.push({ ...base(id, 'roof', { layer: 'roof' }), thick: 1, top: 'roofing', under: 'paint', fascia: 'trim', ...o, L, over, edge, planes, zAt: hyp || ((x, y) => Math.min(...planes.map(p => p[0] + p[1] * x + p[2] * y))) });
  };
  kit.skylight = (id, o) => { claim(id, 'skylight'); need(o.in, `skylight ${id}: in (the roof's name)`); skylights.push({ ...base(id, 'skylight', { layer: 'roof' }), ...o, r: rect(need(o.rect, `skylight ${id}: rect`)) }); };
  kit.stair = (id, o) => { claim(id, 'stair'); const L = need_level(); stairs.push({ ...base(id, 'stair'), width: 3, mat: 'oak', ...o, z0: o.z0 ?? L.z, z1: o.z1 ?? L.z + L.height }); };

  // free-form pieces. Inside object() their coordinates are local to the object.
  const world = p => frame ? [frame.o[0] + frame.u[0] * p[0] + frame.v[0] * p[1], frame.o[1] + frame.u[1] * p[0] + frame.v[1] * p[1], frame.z + (p[2] || 0)] : [p[0], p[1], (level?.z || 0) + (p[2] || 0)];
  const F = () => frame || { o: [0, 0], u: [1, 0], v: [0, 1], z: level?.z || 0 };
  const owner = (o, kind) => { if (holder) return holder; const h = base(o.id || `${kind}-${++auto}`, kind); if (o.id) claim(o.id, kind); objects.push(h); return h; };
  const bump = (o, pts, z) => { if (o.solid === true || (o.solid !== false && z[1] - z[0] > .3)) solids.push({ P: pts.map(p => world([...p, 0]).slice(0, 2)), z0: world([0, 0, z[0]])[2], z1: world([0, 0, z[1]])[2] }); };
  kit.object = (id, o, fn) => {
    if (typeof fn !== 'function') throw new Error(`object ${id}: third argument must be a function that draws it (${here()})`); stand('object', id, o, fn);
  };
  const stand = (kind, id, o, fn) => {
    claim(id, kind); const L = need_level(), a = (o.turn || 0) * Math.PI / 180, keep = [frame, holder];
    holder = base(id, kind, { context: !!o.context, layer: o.layer, ...(o.src && { src: o.src }), ...(o.product && { product: o.product }) }); holder.at = need(o.at, `${kind} ${id}: at`); frame = { o: o.at, u: [Math.cos(a), Math.sin(a)], v: [-Math.sin(a), Math.cos(a)], z: L.z + (o.z || 0) }; objects.push(holder); try { fn(); } finally { [frame, holder] = keep; }
  };
  // something from the library (kit/assets/index.js): one thing to select, whatever it is made of
  kit.asset = (name, o) => {
    const A = Object.hasOwn(ASSETS, name) ? ASSETS[name] : null; if (!A) throw new Error(`there is no asset "${name}"; the library has ${Object.keys(ASSETS).join(', ')} (${here()})`);
    for (const [n, m] of Object.entries(A.materials || {})) if (!materials[n]) kit.material(n, m); stand('asset', o.id || name, { ...o, product: A.product }, () => A.build(kit, o)); objects.at(-1).asset = name;
  };
  kit.box = o => { const m = o.mat || 'white'; for (const k of 'xyz') { need(o[k], `box: ${k}`); o[k].forEach(v => need(v, `box: ${k}`)); if (o[k][1] <= o[k][0]) warn(`box: ${k} runs backwards or is empty`); }
    if (o.tip) { // leaning: turned about a level line through `at`, [x, z] for axis 'y' or [y, z] for axis 'x'; the top moves toward + for positive degrees
      const c = o.tip.axis === 'x' ? 1 : 0, t = need(o.tip.deg, 'box tip: deg') * Math.PI / 180, [p, q] = need(o.tip.at, 'box tip: at'), turn = v => { const r = v.slice(), a = v[c] - p, b = v[2] - q; r[c] = p + a * Math.cos(t) + b * Math.sin(t); r[2] = q - a * Math.sin(t) + b * Math.cos(t); return world(r); }, B = [o.x, o.y, o.z], C = (i, j, k) => turn([o.x[i], o.y[j], o.z[k]]), l = B.map(v => v[1] - v[0]), n = l.indexOf(Math.max(...l)), e = [0, 0, 0], w = owner(o, 'box'); e[n] = 1; const g = add(C(...e), C(0, 0, 0), -1).map(v => v / l[n]), mid = [0, 1, 2].map(k => (C(0, 0, 0)[k] + C(1, 1, 1)[k]) / 2);
      as({ g, at: C(0, 0, 0) }, () => { for (let a = 0; a < 3; a++) for (const s of [0, 1]) { const f = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => { const v = [0, 0, 0]; v[a] = s; v[(a + 1) % 3] = i; v[(a + 2) % 3] = j; return C(...v); }); face(w, m, f, [0, 1, 2].map(k => f.reduce((x, q) => x + q[k], 0) / 4 - mid[k])); } }); if (o.solid === true) warn('a leaning box cannot stop people; add a plain one', w.src); return; }
    boxIn(owner(o, 'box'), m, F(), o.x, o.y, o.z); bump(o, rect([o.x[0], o.y[0], o.x[1], o.y[1]]), o.z); };
  kit.prism = o => { const w = owner(o, 'prism'), P = ccw(need(o.outline, 'prism: outline')), m = o.mat || 'white', f = F(), z = need(o.z, 'prism: z');
    const xs = P.map(p => p[0]), ys = P.map(p => p[1]), l = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), z[1] - z[0]], g = [[...f.u, 0], [...f.v, 0], [0, 0, 1]][l.indexOf(Math.max(...l))]; as({ g, flat: l[0] >= l[1] ? [...f.u, 0] : [...f.v, 0], at: world([...P[0], z[0]]) }, () => {
    for (const t of triangulate(P)) for (const k of [0, 1]) face(w, m, t.map(p => world([...p, z[k]])), [0, 0, k ? 1 : -1]);
    let run = 0; P.forEach((p, i) => { const q = P[(i + 1) % P.length], n = [q[1] - p[1], p[0] - q[0]], A = world([...p, 0]), s = run, side = () => face(w, m, [world([...p, z[0]]), world([...q, z[0]]), world([...q, z[1]]), world([...p, z[1]])], [f.u[0] * n[0] + f.v[0] * n[1], f.u[1] * n[0] + f.v[1] * n[1], 0]); run += Math.hypot(...n); if (o.wrap) as({ wrap: true, uv: c => [s + Math.hypot(c[0] - A[0], c[1] - A[1]), c[2]] }, side); else side(); }); }); bump(o, P, z); };
  // surface between two rings; smooth normals
  function rings(w, mat, A, B, nor, dyn) { const p = part(w, mat, dyn), n = A.length - 1, s = p.pos.length / 3; for (let i = 0; i <= n; i++) for (const [R, v] of [[A, 0], [B, 1]]) { p.pos.push(...R[i]); p.nor.push(...nor[i]); p.uv.push(i / n * dist(A[0], A[n >> 1]) * 1.57, v * Math.hypot(...add(B[0], A[0], -1))); } for (let i = 0; i < n; i++) { const a = s + i * 2; p.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
  const rod = (w, mat, a, b, r0, r1, seg = 20, dyn) => {
    const d = add(b, a, -1), L = Math.hypot(...d) || 1, D = d.map(v => v / L), h = Math.abs(D[2]) > .9 ? [1, 0, 0] : [0, 0, 1], X = [D[1] * h[2] - D[2] * h[1], D[2] * h[0] - D[0] * h[2], D[0] * h[1] - D[1] * h[0]], xl = Math.hypot(...X), U = X.map(v => v / xl), V = [D[1] * U[2] - D[2] * U[1], D[2] * U[0] - D[0] * U[2], D[0] * U[1] - D[1] * U[0]];
    const N = Array.from({ length: seg + 1 }, (_, i) => { const t = i / seg * Math.PI * 2; return U.map((x, k) => x * Math.cos(t) + V[k] * Math.sin(t)); }), A = N.map(n => add(a, n, r0)), B = N.map(n => add(b, n, r1));
    rings(w, mat, A, B, N, dyn); if (r0 > 0) face(w, mat, A.slice(0, -1), D.map(v => -v), dyn); if (r1 > 0) face(w, mat, B.slice(0, -1), D, dyn);
  };
  // a round bar with slanted grooves for grip. Real grooves; the soft light takes it for a plain round bar (flat)
  const knurl = (w, mat, a, b, r, dyn, n = Math.max(12, Math.round(r * 560)), depth = Math.min(.0045, r * .09)) => {
    const d = add(b, a, -1), L = Math.hypot(...d), D = d.map(v => v / L), h = Math.abs(D[2]) > .9 ? [1, 0, 0] : [0, 0, 1], X = [D[1] * h[2] - D[2] * h[1], D[2] * h[0] - D[0] * h[2], D[0] * h[1] - D[1] * h[0]], xl = Math.hypot(...X), U = X.map(v => v / xl), V = [D[1] * U[2] - D[2] * U[1], D[2] * U[0] - D[0] * U[2], D[0] * U[1] - D[1] * U[0]];
    const p = part(w, mat, dyn, 'knurl'), flat = p.flat ||= { pos: [], nor: [] }, first = p.pos.length / 3, m = n * 6, turn = Math.tan(Math.PI / 7) / r, k = Math.max(2, Math.ceil(L * turn / .12)), ends = [];
    for (let i = 0; i <= k; i++) { const z = L * i / k, ring = []; for (let j = 0; j <= m; j++) { const t = j / m * 2 * Math.PI + z * turn, c = j / m * n * 2 * Math.PI, q = r - depth * (.5 - .5 * Math.cos(c)), s = depth * .5 * n * Math.sin(c), R = U.map((x, e) => x * Math.cos(t) + V[e] * Math.sin(t)), T = U.map((x, e) => -x * Math.sin(t) + V[e] * Math.cos(t)), N = R.map((x, e) => x + s / r * T[e] - s * turn * D[e]), l = Math.hypot(...N), o = add(a, D, z), P = add(o, R, q); ring.push(P); p.pos.push(...P); p.nor.push(...N.map(v => v / l)); p.uv.push(t * r, z); flat.pos.push(...add(o, R, r)); flat.nor.push(...R); } if (i === 0 || i === k) ends.push(ring.slice(0, -1)); }
    for (let i = 0; i < k; i++) for (let j = 0; j < m; j++) { const e = first + i * (m + 1) + j, f = e + 1, g = e + m + 1; p.idx.push(e, f, g + 1, e, g + 1, g); } face(w, mat, ends[0], D.map(v => -v), dyn); face(w, mat, ends[1], D, dyn);
  };
  kit.cyl = o => { need(o.r, 'cyl: r'); rod(owner(o, 'cyl'), o.mat || 'white', world([...need(o.at, 'cyl: at'), need(o.z, 'cyl: z')[0]]), world([...o.at, o.z[1]]), o.r, o.r2 ?? o.r, o.seg || 28); bump(o, rect([o.at[0] - o.r, o.at[1] - o.r, o.at[0] + o.r, o.at[1] + o.r]), o.z); };
  kit.rod = o => rod(owner(o, 'rod'), o.mat || 'steel', world(need(o.from, 'rod: from')), world(need(o.to, 'rod: to')), need(o.r, 'rod: r'), o.r, o.seg || 12);

  kit.knurl = o => knurl(owner(o, 'knurl'), o.mat || 'steel', world(need(o.from, 'knurl: from')), world(need(o.to, 'knurl: to')), need(o.r, 'knurl: r'), null, o.grooves);

  // turned on a wheel, such as a pot: profile = [[radius, z], ...] from the middle of the foot, up the outside, over the rim and down the inside
  // a round bar bent along points, in one piece, so its bends are smooth
  kit.tube = o => {
    const w = owner(o, 'tube'), m = o.mat || 'steel', r = need(o.r, 'tube: r'), n = o.seg || 16, Q = need(o.points, 'tube: points').map(world).filter((q, i, a) => !i || Math.hypot(...add(q, a[i - 1], -1)) > 1e-5); if (Q.length < 2) throw new Error(`tube: needs two different points (${here()})`);
    const unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], D = Q.slice(1).map((q, i) => unit(add(q, Q[i], -1))), p = part(w, m), first = p.pos.length / 3; let u = unit(cross(D[0], Math.abs(D[0][2]) > .9 ? [1, 0, 0] : [0, 0, 1])), run = 0; const rings = [];
    Q.forEach((q, i) => { const a = D[Math.max(0, i - 1)], b = D[Math.min(D.length - 1, i)], t = unit(add(a, b, 1)), k = 1 / Math.max(.5, dot(t, a)); if (i) run += Math.hypot(...add(q, Q[i - 1], -1)); u = unit(add(u, t, -dot(u, t))); const v = cross(t, u), out = unit(add(b, a, -1)), ring = []; // k: a ring at a bend is stretched toward the outside, so the bar keeps its thickness
      for (let j = 0; j <= n; j++) { const c = j / n * 2 * Math.PI, N = [0, 1, 2].map(x => u[x] * Math.cos(c) + v[x] * Math.sin(c)), s = k > 1.0001 ? dot(N, out) * (k - 1) : 0, P = q.map((x, y) => x + (N[y] + out[y] * s) * r); ring.push(P); p.pos.push(...P); p.nor.push(...N); p.uv.push(j / n * 2 * Math.PI * r, run); } rings.push(ring.slice(0, n)); });
    for (let i = 0; i < Q.length - 1; i++) for (let j = 0; j < n; j++) { const a = first + i * (n + 1) + j, b = a + 1, c = a + n + 1, d = c + 1; p.idx.push(a, b, d, a, d, c); }
    face(w, m, rings[0], D[0].map(v => -v)); face(w, m, rings.at(-1), D.at(-1));
  };
  // a glowing bulb, a ball or a flattened one: r = half its width, h = its height, at/z = its middle. It lights the room, and E switches everything that glows in its object
  kit.bulb = o => {
    if (!holder) throw new Error(`bulb: put it in an object, which is what E switches (${here()})`); const r = need(o.r, 'bulb: r'), h = (o.h ?? r * 2) / 2, at = need(o.at, 'bulb: at'), z = need(o.z, 'bulb: z'), id = `${holder.kind} ${holder.id}`, mat = `bulb ${id}`, n = 20;
    kit.material(mat, { color: o.color || '#ffdfb5', rough: .4, glow: o.power ?? 14, lamp: true }); kit.lathe({ at, mat, seg: 40, solid: false, profile: Array.from({ length: n + 1 }, (_, i) => { const a = i / n * Math.PI; return [i % n ? r * Math.sin(a) : 0, z - h * Math.cos(a)]; }) }); lamps.push({ id, mat, at: world([...at, z]), r, h });
  };
  // cloth and other soft shapes: grid = [across, along, points as x, y, z after each other], seen from the side where across x along points at you (flip: the other).
  // around: the first and last point of each row are the same. The soft light takes a smoothed copy (flat) with one grid along the cloth (weave: number of the sheet, feet across, feet along); shade darkens the folds it is too coarse to see
  kit.cloth = o => {
    const w = owner(o, 'cloth'), [nx, ny, Q] = need(o.grid, 'cloth: grid'), p = part(w, o.mat || 'white linen'), flat = p.flat ||= { pos: [], nor: [] }, shade = p.shade ||= [], weave = p.weave ||= [], sheet = weave.length ? weave.at(-3) + 1 : 0, n = nx * ny, s = o.flip ? -1 : 1, W = o.around; if (Q.length !== n * 3) throw new Error(`cloth: ${n} points expected, not ${Q.length / 3} (${here()})`);
    let P = new Float64Array(n * 3); for (let k = 0; k < n; k++) P.set(world([Q[k * 3], Q[k * 3 + 1], Q[k * 3 + 2]]), k * 3);
    const at = (i, j) => (j < 0 ? 0 : j >= ny ? ny - 1 : j) * nx + (W ? (i + nx - 1) % (nx - 1) : i < 0 ? 0 : i >= nx ? nx - 1 : i), normals = P => { const N = new Float64Array(n * 3); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const [a, b, c, d] = [at(i - 1, j) * 3, at(i + 1, j) * 3, at(i, j - 1) * 3, at(i, j + 1) * 3], u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], v = [P[d] - P[c], P[d + 1] - P[c + 1], P[d + 2] - P[c + 2]], m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...m) * s || 1; N.set(l === 1 && !m[0] && !m[1] && !m[2] ? [0, 0, 1] : m.map(x => x / l), (j * nx + i) * 3); } return N; };
    const blur = (P, times) => { for (let t = 0; t < times; t++) { const R = new Float64Array(n * 3); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = (j * nx + i) * 3, e = !W && (i === 0 || i === nx - 1), f = j === 0 || j === ny - 1, l = [k, ...(e ? [] : [at(i - 1, j) * 3, at(i + 1, j) * 3]), ...(f ? [] : [at(i, j - 1) * 3, at(i, j + 1) * 3])]; for (let c = 0; c < 3; c++) R[k + c] = l.reduce((a, q) => a + P[q + c], 0) / l.length; } P = R; } return P; };
    const N = normals(P), B = [blur(P, 2), blur(P, 10)], S = o.smooth === false ? P : blur(P, 4), NS = o.smooth === false ? N : normals(S), first = p.pos.length / 3;
    const run = (m, at) => { let l = 0; return Array.from({ length: m }, (_, i) => { if (i) { const a = at(i - 1) * 3, b = at(i) * 3; l += Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]); } return l; }); }, ax = run(nx, i => (ny >> 1) * nx + i), ay = run(ny, j => j * nx + (nx >> 1));
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = (j * nx + i) * 3, a = [N[k], N[k + 1], N[k + 2]], deep = B.reduce((t, b, q) => t + ((b[k] - P[k]) * a[0] + (b[k + 1] - P[k + 1]) * a[1] + (b[k + 2] - P[k + 2]) * a[2]) * [14, 5][q], 0);
      p.pos.push(P[k], P[k + 1], P[k + 2]); p.nor.push(...a); p.uv.push(ax[i], ay[j]); flat.pos.push(S[k], S[k + 1], S[k + 2]); flat.nor.push(NS[k], NS[k + 1], NS[k + 2]); weave.push(sheet, ax[i], ay[j]); shade.push(o.smooth === false ? 1 : Math.max(.5, Math.min(1.06, 1 - Math.max(-.05, deep) + .3 * (a[2] - NS[k + 2]) + .1 * (a[0] - NS[k])))); }
    const quad = (a, b, c, d) => { if (s > 0) p.idx.push(a, b, c, a, c, d); else p.idx.push(a, c, b, a, d, c); }; for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = first + j * nx + i; quad(a, a + 1, a + nx + 1, a + nx); }
    if (o.solid) { const r = [0, 1, 2].map(c => { let a = 1e9, b = -1e9; for (let k = c; k < Q.length; k += 3) { a = Math.min(a, Q[k]); b = Math.max(b, Q[k]); } return [a, b]; }); bump(o, rect([r[0][0], r[1][0], r[0][1], r[1][1]]), r[2]); }
  };
  kit.lathe = o => {
    const w = owner(o, 'lathe'), Q = need(o.profile, 'lathe: profile'), [cx, cy] = need(o.at, 'lathe: at'), n = o.seg || 32, R = Math.max(...Q.map(q => q[0])), wide = Math.max(1, Math.round(2 * Math.PI * R / 3)) * 3, p = part(w, o.mat || 'white'), f = F(); // patterns repeat every 3 feet or so: a whole number of times around leaves no seam
    const N = Q.slice(1).map((q, i) => { const d = [q[0] - Q[i][0], q[1] - Q[i][1]], l = Math.hypot(...d) || 1; return [d[1] / l, -d[0] / l]; }), soft = (a, b) => { if (!b || a[0] * b[0] + a[1] * b[1] < .75) return a; const s = [a[0] + b[0], a[1] + b[1]], l = Math.hypot(...s); return s.map(v => v / l); }; let run = 0;
    N.forEach((m, i) => { const A = Q[i], B = Q[i + 1], l = dist(A, B), s = p.pos.length / 3; for (let k = 0; k <= n; k++) { const a = k / n * 2 * Math.PI, c = Math.cos(a), t = Math.sin(a); for (const [q, e, v] of [[A, soft(m, N[i - 1]), run], [B, soft(m, N[i + 1]), run + l]]) { p.pos.push(...world([cx + c * q[0], cy + t * q[0], q[1]])); const x = c * e[0], y = t * e[0]; p.nor.push(f.u[0] * x + f.v[0] * y, f.u[1] * x + f.v[1] * y, e[1]); p.uv.push(k / n * wide, v); } }
      for (let k = 0; k < n; k++) { const a = s + k * 2; if (A[0] > 1e-6) p.idx.push(a, a + 2, a + 1); if (B[0] > 1e-6) p.idx.push(a + 1, a + 2, a + 3); } run += l; });
    bump(o, Array.from({ length: 12 }, (_, k) => [cx + Math.cos(k * Math.PI / 6) * R, cy + Math.sin(k * Math.PI / 6) * R]), [Math.min(...Q.map(q => q[1])), Math.max(...Q.map(q => q[1]))]);
  };

  // sloped member with plumb sides: from/to run along the middle of its top edge; w across, d deep
  kit.beam = o => { const a = need(o.from, 'beam: from'), b = need(o.to, 'beam: to'), h = need(o.w, 'beam: w') / 2, d = need(o.d, 'beam: d'), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [-(b[1] - a[1]) / L * h, (b[0] - a[0]) / L * h], g = owner(o, 'beam'), P = (p, s, dz) => world([p[0] + n[0] * s, p[1] + n[1] * s, p[2] + dz]), m = o.mat || 'fir', Q = [P(a, 1, 0), P(b, 1, 0), P(b, -1, 0), P(a, -1, 0), P(a, 1, -d), P(b, 1, -d), P(b, -1, -d), P(a, -1, -d)], c = [0, 1, 2].map(k => Q.reduce((s, q) => s + q[k], 0) / 8);
    const e = add(Q[1], Q[0], -1), el = Math.hypot(...e) || 1; as({ g: e.map(v => v / el), at: Q[0] }, () => { for (const f of [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [3, 2, 6, 7], [0, 3, 7, 4], [1, 2, 6, 5]]) { const F = f.map(i => Q[i]); face(g, m, F, [0, 1, 2].map(k => F.reduce((s, q) => s + q[k], 0) / 4 - c[k])); } }); };
  // flat sheet through any three or more points, such as a trapezoid of glass
  kit.pane = o => { const g = owner(o, 'pane'), P = need(o.points, 'pane: points').map(world), m = o.mat || 'glass', u = add(P[1], P[0], -1), v = add(P[2], P[0], -1), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; face(g, m, P, n); if (!materials[m]?.opacity) face(g, m, P, n.map(x => -x)); const Q = o.points; let a = Q[0], b = Q[0]; for (const p of Q) for (const q of Q) if (dist(p, q) > dist(a, b)) [a, b] = [p, q]; const l = dist(a, b); if (o.solid !== false && l > .1 && Q.every(p => Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / l < .1)) { const n = [-(b[1] - a[1]) / l * .05, (b[0] - a[0]) / l * .05]; bump(o, [[a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]], [b[0] - n[0], b[1] - n[1]], [a[0] - n[0], a[1] - n[1]]], [Math.min(...Q.map(p => p[2])), Math.max(...Q.map(p => p[2]))]); } }; // upright glass stops people
  // hinged window sash that opens and closes (E): from/to = its two edges in plan, hinge at 'start' (from) or 'end', swings to the 'left' or 'right' seen walking from `from` to `to`
  kit.casement = o => {
    const g = owner(o, 'casement'), a = world(need(o.from, 'casement: from')), b = world(need(o.to, 'casement: to')), [z0, z1] = need(o.z, 'casement: z'), L = dist(a, b), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], v = [-u[1], u[0]], th = .146, r = o.rail ?? .15, m = o.mat || 'trim', end = o.hinge === 'end', side = o.swing === 'right' ? -1 : 1, fr = { o: a, u, v, z: a[2] }, id = o.id || g.id;
    if (casements.some(c => c.id === id)) warn(`two casements are called "${id}"; put each in its own object`); const at = (s, d) => [a[0] + u[0] * s + v[0] * d, a[1] + u[1] * s + v[1] * d], dyn = { key: `casement ${id}`, door: id, kind: 'swing', piv: at(end ? L : 0, side * th / 2), ang: (end ? -1 : 1) * side * (o.angle ?? 85) * Math.PI / 180, open: o.open ? 1 : 0, wall: { u, v } };
    if (o.outside) g.two = { mat: o.outside, mats: new Set([m]), o: at(0, 0), v: v.map(k => k * side) }; const B = (mat, s, d, z) => boxIn(g, mat, fr, s, d, z, dyn), D = [-th / 2, th / 2], e = .012;
    B(m, [e, r], D, [z0 + e, z1 - e]); B(m, [L - r, L - e], D, [z0 + e, z1 - e]); B(m, [r, L - r], D, [z0 + e, z0 + r]); B(m, [r, L - r], D, [z1 - r, z1 - e]); delete g.two; B(o.glass || 'glass', [r, L - r], [-.01, .01], [z0 + r, z1 - r]);
    const k = end ? r / 2 : L - r / 2, h = z0 + (z1 - z0) * .4, f = d => side > 0 ? [-d[1], -d[0]] : d; B('black', [k - .03, k + .03], f([th / 2, th / 2 + .07]), [h, h + .07]); B('black', [k - .025, k + .025], f([th / 2 + .05, th / 2 + .09]), [h, h + .38]); // handle on the inside
    casements.push({ id, P: [[...at(0, 0), a[2] + z0], [...at(L, 0), a[2] + z0], [...at(L, 0), a[2] + z1], [...at(0, 0), a[2] + z1]] });
  };
  // ground, deck or path one can walk on; z is its top
  kit.slab = (id, o) => { claim(id, 'slab'); const L = need_level(), g = base(id, 'slab', { context: !!o.context }), P = ccw(o.rect ? rect(o.rect) : need(o.outline, `slab ${id}: rect or outline`)), z = need(o.z, `slab ${id}: z`), k = [holder, frame]; objects.push(g); slabs.push({ P, holes: [], z: L.z + z, room: null }); holder = g; frame = null; try { kit.prism({ outline: P, z: [z - (o.thick ?? .5), z], mat: o.mat || 'concrete' }); } finally { [holder, frame] = k; } };
  // sloping ground beyond the lot, to look at: a list of triangles or other flat convex faces
  kit.terrain = (id, o) => { claim(id, 'terrain'); const g = base(id, 'object', { context: o.context !== false }); objects.push(g); for (const f of need(o.faces, `terrain ${id}: faces`)) face(g, o.mat || 'grass', f.map(p => world(p)), o.out || [0, 0, 1]); };
  // a tree (inside an object it belongs to that, and moves and turns with it): `z` = soil at the trunk, `height` above it, `spread` (and `depth`, north-south, if different). Its parts carry ready-made meshes and skip the light grids (see trees.js, app/plants.js)
  kit.tree = (id, o) => {
    if (!holder) claim(id, 'tree'); const L = need_level(), h = need(o.z, `tree ${id}: z`), [ax, ay, z] = frame ? world([...need(o.at, `tree ${id}: at`), h]) : [...need(o.at, `tree ${id}: at`), L.z + h], at = [ax, ay], [c, s] = frame?.u || [1, 0]; if (!KINDS[o.kind]) throw new Error(`tree ${id}: kind must be one of ${Object.keys(KINDS).join(', ')} (${here()})`);
    const { at: _, z: __, context, leaf, bark, bloom, solid, avoid, ...q } = o; need(q.height, `tree ${id}: height`); need(q.spread, `tree ${id}: spread`); if (avoid) q.avoid = avoid.map(b => b.map((r, k) => r.map(v => v - [...at, z][k]))); if (avoid && s) q.aim = Math.atan2(s, c);
    const g = holder || base(id, 'tree', { context: !!context }), own = holder ? `plant ${++auto}` : '', t = grow(q), turn = (p, [x, y, z]) => { const r = new Float32Array(p.length); for (let i = 0; i < p.length; i += 3) { r[i] = p[i] * c - p[i + 1] * s + x; r[i + 1] = p[i] * s + p[i + 1] * c + y; r[i + 2] = p[i + 2] + z; } return r; }, move = p => turn(p, [...at, z]), aim = n => s || c < 1 ? turn(n, [0, 0, 0]) : n; if (!holder) objects.push(g);
    for (const [m, mat] of [[t.wood, bark || t.kind.bark], [t.leaves, leaf || t.kind.leaf], ...(t.bloom.idx.length ? [[t.bloom, bloom || t.kind.bloom || 'white blossom']] : []), ...(t.heart?.idx.length ? [[t.heart, 'yellow heart']] : [])]) Object.assign(part(g, mat, null, own), { plant: true, pos: move(m.pos), nor: aim(m.nor), uv: m.uv, tone: m.tone, idx: m.idx, proxy: m === t.leaves ? { ...t.proxy, pos: Array.from(move(t.proxy.pos)), nor: Array.from(aim(t.proxy.nor)) } : null });
    const r = t.trunk; if (solid !== false) solids.push({ P: Array.from({ length: 8 }, (_, i) => [at[0] + Math.cos(i * Math.PI / 4) * r, at[1] + Math.sin(i * Math.PI / 4) * r]), z0: z, z1: z + q.height * .7 });
  };
  kit.view = (id, o) => { claim(id, 'view'); views.push({ id, name: o.name || id, eye: need(o.eye, `view ${id}: eye`), target: need(o.target, `view ${id}: target`) }); };

  // option('backsplash', { ivory: { build: () => ... }, zellige: { build, rejected: 'why' } })
  kit.option = (id, alts) => {
    const names = Object.keys(alts), open = names.filter(n => !alts[n].rejected), kept = Object.hasOwn(decisions, id) ? decisions[id]?.chosen : null, decided = names.includes(kept), chosen = decided ? kept : names.includes(choices[id]) ? choices[id] : open[0] || names[0], fn = typeof alts[chosen] === 'function' ? alts[chosen] : alts[chosen]?.build;
    options.push({ id, chosen, decided, src: here(), alts: names.map(n => ({ name: n, label: alts[n].label || n, rejected: alts[n].rejected || null })) });
    if (!fn) throw new Error(`option ${id}: "${chosen}" needs a build function (${here()})`); const keep = optionTag; optionTag = id; try { fn(); } finally { optionTag = keep; }
  };

  houseFn(kit);
  for (const p of levels.length ? placed : []) { level = levels.reduce((a, l) => l.z <= p.z + .5 && (a.z > p.z + .5 || l.z > a.z) ? l : a); try { kit.asset(p.asset, { ...p, z: p.z - level.z, src: 'placed.json' }); } catch (e) { warn(`"${p.id}" is left out: ${e.message}`, 'placed.json'); } }

  // ================= turn the declarations into geometry
  const lowest = levels.reduce((m, l) => (!m || l.z < m.z ? l : m), null), wallBy = new Map(walls.map(w => [w.id, w])), roofBy = new Map(roofs.map(r => [r.id, r]));
  const roomAt = (L, x, y) => rooms.find(r => r.L === L && inPoly(r.outline, x, y)), roofOver = (L, x, y) => roofs.find(r => r.L === L && inPoly(r.edge, x, y)) || roofs.find(r => r.L === L && r.edge.some((a, i) => { // walls often sit exactly on the roof's edge
    const b = r.edge[(i + 1) % r.edge.length], d = [b[0] - a[0], b[1] - a[1]], t = clamp(((x - a[0]) * d[0] + (y - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2), 0, 1); return dist([x, y], [a[0] + d[0] * t, a[1] + d[1] * t]) < .5; }));

  // ---- wall ends: mitre corners, run T-junctions into the other wall, cap free ends
  for (const w of walls) w.ends = [0, 1].map(e => {
    const P = e ? w.to : w.from, s = e ? -1 : 1, dA = [w.u[0] * s, w.u[1] * s], nA = [-dA[1], dA[0]], off = [w.a * s, w.b * s]; // offsets of the left and right face, along nA
    const near = walls.filter(o => o !== w && o.L === w.L).flatMap(o => [0, 1].filter(k => dist(k ? o.to : o.from, P) < .06).map(k => ({ o, k })));
    const par = near.filter(({ o }) => Math.abs(cross2(w.u, o.u)) < .02), turn = near.filter(({ o }) => Math.abs(cross2(w.u, o.u)) >= .02);
    if (par.length) return { ext: [0, 0], cap: true, joined: true, by: par.filter(({ o, k }) => o.t >= w.t - .01 && (o.u[0] * dA[0] + o.u[1] * dA[1]) * (k ? -1 : 1) < 0).map(({ o }) => [o.z ?? -1e9, o.height === undefined ? 1e9 : (o.z ?? 0) + o.height]) }; // walls that carry on in line close this end only as high as they are
    if (turn.length) {
      const { o, k } = turn[0], q = k ? -1 : 1, dB = [o.u[0] * q, o.u[1] * q], h = [o.a * q, o.b * q], x = cross2(dA, dB), c = cross2(nA, dB), lim = 4 * Math.max(w.t, o.t);
      const ext = off.map(f => { const opp = f === Math.max(...off) ? Math.min(...h) : Math.max(...h); return clamp((-opp - f * c) / x, -lim, lim); }); return { ext, cap: (o.height ?? 99) < (w.height ?? 99), joined: true };
    }
    for (const o of walls) {
      if (o === w || o.L !== w.L || Math.abs(cross2(w.u, o.u)) < .02) continue; const r = [P[0] - o.from[0], P[1] - o.from[1]], along = r[0] * o.u[0] + r[1] * o.u[1], acr = r[0] * o.v[0] + r[1] * o.v[1];
      if (along < -.1 || along > o.len + .1 || acr > o.a + .1 || acr < o.b - .1) continue; const m = (o.a + o.b) / 2, dn = dA[0] * o.v[0] + dA[1] * o.v[1], nn = nA[0] * o.v[0] + nA[1] * o.v[1];
      return { ext: off.map(f => (m - acr - f * nn) / dn), cap: (o.height ?? 99) < (w.height ?? 99), joined: o.id };
    }
    return { ext: [0, 0], cap: true, joined: false, P };
  });

  for (const o of openings) {
    const w = wallBy.get(o.in); if (!w) { warn(`${o.kind} "${o.id}" is in wall "${o.in}", which does not exist`, o.src); continue; }
    if (o.at < -.01 || o.at + o.width > w.len + .01) warn(`${o.kind} "${o.id}" runs past the end of wall "${w.id}" (${o.at.toFixed(2)} to ${(o.at + o.width).toFixed(2)} of ${w.len.toFixed(2)} ft)`, o.src);
    if (o.head <= o.sill) { warn(`${o.kind} "${o.id}": head is not above sill`, o.src); continue; }
    for (const q of w.holes) if (o.at < q.at + q.width - .01 && q.at < o.at + o.width - .01 && o.sill < q.head - .01 && q.sill < o.head - .01) warn(`"${o.id}" overlaps "${q.id}" in wall "${w.id}"`, o.src);
    w.holes.push(o); o.wall = w; o.level = w.level;
  }

  const roundOf = o => [o.at + o.width / 2, (o.sill + o.head) / 2, o.width / 2, (o.head - o.sill) / 2];

  // ---- walls
  for (const w of walls) {
    const L = w.L, z0 = L.z + (w.z ?? 0), foot = L === lowest && !w.z ? Math.min(z0, site.ground) : z0, at = (s, d) => [w.from[0] + w.u[0] * s + w.v[0] * d, w.from[1] + w.u[1] * s + w.v[1] * d];
    const top = (s, d) => { const p = at(s, d); if (w.height !== undefined) return z0 + w.height; const r = roofOver(L, ...p); return r ? r.zAt(...p) : L.z + L.height; }; w.topAt = top; w.zBase = z0; w.at = at;
    const E = w.ends, faceEnds = { a: [E[0].ext[0], w.len - E[1].ext[0]], b: [E[0].ext[1], w.len - E[1].ext[1]] };
    const matAt = (s, side) => { const p = at(s, side > 0 ? w.a + .3 : w.b - .3), r = roomAt(L, ...p); return (side > 0 ? w.left : w.right) || r?.walls || site.exterior; };
    const breaks = new Set([0, w.len]); for (const h of w.holes) { breaks.add(h.at); breaks.add(h.at + h.width); }
    for (const r of rooms) if (r.L === L) for (const p of r.outline) { const q = [p[0] - w.from[0], p[1] - w.from[1]]; if (Math.abs(q[0] * w.v[0] + q[1] * w.v[1]) < 1) breaks.add(q[0] * w.u[0] + q[1] * w.u[1]); }
    for (const r of roofs) if (r.L === L) for (const p of r.planes) for (const q of r.planes) { if (p === q) continue; const d = [p[0] - q[0], p[1] - q[1], p[2] - q[2]], den = d[1] * w.u[0] + d[2] * w.u[1]; if (Math.abs(den) > 1e-6) breaks.add(-(d[0] + d[1] * w.from[0] + d[2] * w.from[1]) / den); }
    const topMat = s => w.height === undefined ? 'cut' : w.top || matAt(clamp(s, .02, w.len - .02), 1);
    const strips = ([lo, hi]) => { const b = [lo, ...[...breaks].filter(s => s > lo + .001 && s < hi - .001).sort((a, c) => a - c), hi], out = []; for (let i = 0; i < b.length - 1; i++) if (b[i + 1] - b[i] > .001) out.push([b[i], b[i + 1]]); return out; };
    for (const [side, d, ends] of [[1, w.a, faceEnds.a], [-1, w.b, faceEnds.b]]) for (const [p, q] of strips(ends)) {
      const m = (p + q) / 2, holes = w.holes.filter(h => m > h.at && m < h.at + h.width).sort((x, y) => x.sill - y.sill), out = [w.v[0] * side, w.v[1] * side, 0], mat = matAt(clamp(m, .02, w.len - .02), side); let z = foot;
      const quad = (a, b0, b1) => { if (Math.max(b0, b1) - a > .001) face(w, mat, [[...at(p, d), a], [...at(q, d), a], [...at(q, d), Math.max(a, b1)], [...at(p, d), Math.max(a, b0)]], out); };
      for (const h of holes) { quad(z, L.z + h.sill, L.z + h.sill); z = L.z + h.head; } quad(z, top(p, d), top(q, d));
      for (const h of holes) if (h.round && Math.abs(p - h.at) < .01) { const [cx, cz, rx, rz] = roundOf(h), N = 14, M = matAt(cx, side); for (const sx of [1, -1]) for (const sz of [1, -1]) for (let i = 0; i < N; i++) { const A = [i, i + 1].map(k => k / N * Math.PI / 2).map(t => [cx + sx * rx * Math.cos(t), cz + sz * rz * Math.sin(t)]); face(w, M, [[cx + sx * rx, cz + sz * rz], ...A].map(([s, z]) => [...at(s, d), L.z + z]), out); } }
    }
    for (const [p, q] of strips([Math.max(faceEnds.a[0], faceEnds.b[0]), Math.min(faceEnds.a[1], faceEnds.b[1])])) { const P = [[p, w.a], [q, w.a], [q, w.b], [p, w.b]]; face(w, topMat((p + q) / 2), P.map(([s, d]) => [...at(s, d), top(s, d)]), [0, 0, 1]); if (w.z > 0) face(w, w.edge || matAt(clamp((p + q) / 2, .02, w.len - .02), 1), P.map(([s, d]) => [...at(s, d), z0]), [0, 0, -1]); }
    [0, 1].forEach(e => { const A = faceEnds.a[e], B = faceEnds.b[e], m = e ? Math.min(A, B) : Math.max(A, B); if (Math.abs(A - B) > .001) face(w, topMat(A), [[A, w.a], [B, w.b], [m, A === m ? w.b : w.a]].map(([s, d]) => [...at(s, d), top(s, d)]).filter((q, i, l) => !i || dist(q, l[0]) > EPS), [0, 0, 1]); }); // the mitred corners
    [0, 1].forEach(e => { if (!E[e].cap) return; const s = e ? w.len : 0, k = e ? 1 : 0, ta = top(s, w.a), tb = top(s, w.b), hi = Math.max(ta, tb); let open = [[foot, hi]];
      for (const [a, b] of E[e].by || []) open = open.flatMap(([p, q]) => [[p, Math.min(q, L.z + a)], [Math.max(p, L.z + b), q]]).filter(([p, q]) => q - p > .005);
      for (const [p, q] of open) face(w, w.edge || matAt(clamp(s, .02, w.len - .02), 1), [[...at(faceEnds.a[k], w.a), p], [...at(faceEnds.b[k], w.b), p], [...at(faceEnds.b[k], w.b), Math.max(p, Math.min(q, tb))], [...at(faceEnds.a[k], w.a), Math.max(p, Math.min(q, ta))]], [w.u[0] * (e ? 1 : -1), w.u[1] * (e ? 1 : -1), 0]); });
    // what a person bumps into: solid runs between openings one can walk through
    const doors = w.holes.filter(h => h.sill < 1 && h.head > 5).sort((x, y) => x.at - y.at); let s = Math.min(...faceEnds.a, ...faceEnds.b); const stop = Math.max(...faceEnds.a, ...faceEnds.b), run = (p, q) => { if (q - p > .02) solids.push({ P: [at(p, w.a), at(q, w.a), at(q, w.b), at(p, w.b)], z0: foot, z1: top((p + q) / 2, 0), wall: w.id }); };
    for (const h of doors) { run(s, h.at); s = h.at + h.width; } run(s, stop);
  }

  // ---- windows and doors
  for (const o of openings) {
    const w = o.wall; if (!w) continue; const z = w.L.z, F0 = { o: w.from, u: w.u, v: w.v, z }, [s0, s1, z0, z1] = [o.at, o.at + o.width, o.sill, o.head], trim = o.trim || 'trim', mid = (w.a + w.b) / 2, B = (m, s, d, h, dyn) => boxIn(o, m, F0, s, d, h, dyn), P = (s, d, h) => [...w.at(s, d), z + h];
    if (o.outsideFrame && !materials[o.outsideFrame]) { warn(`unknown material "${o.outsideFrame}" on "${o.id}"`, o.src); o.outsideFrame = null; }
    const nz = [0, 0, 1], u = [...w.u, 0]; if (o.outside) { const s = roomAt(w.L, ...w.at((s0 + s1) / 2, w.a + .3)) ? -1 : 1; if (!materials[o.outside]) warn(`unknown material "${o.outside}" on "${o.id}"`, o.src); else o.two = { mat: o.outside, mats: new Set([trim, o.frame || trim, o.mat || 'trim']), o: w.at(0, o.kind === 'door' && /^(swing|double)$/.test(o.type || 'swing') ? (o.into === 'right' ? w.b + .146 : w.a - .146) : mid), v: w.v.map(v => v * s) }; } // a hinged door changes over at its leaf
    if (o.round) { // reveal, frame ring and a disc of glass
      const [cx, cz, rx, rz] = roundOf(o), N = 56, f = o.rail ?? .12, fm = o.frame || trim, pt = (t, k, d) => P(cx + (rx - k) * Math.cos(t), d, cz + (rz - k) * Math.sin(t)); o.rooms = [w.a + .3, w.b - .3].map(d => roomAt(w.L, ...w.at(cx, d))?.id || null);
      for (let i = 0; i < N; i++) { const [a, b] = [i, i + 1].map(k => k / N * Math.PI * 2), m = (a + b) / 2; piece = { uv: q => { const s = (q[0] - w.from[0]) * w.u[0] + (q[1] - w.from[1]) * w.u[1] - cx, h = q[2] - z - cz, d = (q[0] - w.from[0]) * w.v[0] + (q[1] - w.from[1]) * w.v[1]; let t = Math.atan2(h / rz, s / rx); if (t < a - 1) t += Math.PI * 2; return [d + Math.hypot(s, h), t * rx]; } }; const inn = [-w.u[0] * Math.cos(m), -w.u[1] * Math.cos(m), -Math.sin(m)]; face(o, trim, [pt(a, 0, w.a), pt(b, 0, w.a), pt(b, 0, w.b), pt(a, 0, w.b)], inn); const two = o.two; if (two && o.outsideFrame) o.two = { ...two, mat: o.outsideFrame }; face(o, fm, [pt(a, f, mid + .1), pt(b, f, mid + .1), pt(b, f, mid - .1), pt(a, f, mid - .1)], inn); for (const s of [1, -1]) face(o, fm, [pt(a, 0, mid + s * .1), pt(b, 0, mid + s * .1), pt(b, f, mid + s * .1), pt(a, f, mid + s * .1)], [w.v[0] * s, w.v[1] * s, 0]); o.two = two; }
      piece = null; face(o, 'glass', Array.from({ length: N }, (_, i) => pt(i / N * Math.PI * 2, f, mid)), [...w.v, 0]); continue;
    }
    face(o, trim, [P(s0, w.a, z0), P(s0, w.b, z0), P(s0, w.b, z1), P(s0, w.a, z1)], u); face(o, trim, [P(s1, w.a, z0), P(s1, w.b, z0), P(s1, w.b, z1), P(s1, w.a, z1)], u.map(v => -v));
    face(o, trim, [P(s0, w.a, z1), P(s1, w.a, z1), P(s1, w.b, z1), P(s0, w.b, z1)], [0, 0, -1]); const sides = [w.a + .3, w.b - .3].map(d => roomAt(w.L, ...w.at((s0 + s1) / 2, d)));
    const up = z0 > .01 ? 0 : .02; // a threshold lies just over the floor; a window sill closes the wall exactly, or daylight shows under it
    if (z0 > .01 || !sides[0] || !sides[1]) face(o, z0 > .01 ? trim : o.threshold || 'concrete', [P(s0, w.a, z0 + up), P(s1, w.a, z0 + up), P(s1, w.b, z0 + up), P(s0, w.b, z0 + up)], nz);
    o.rooms = sides.map(r => r?.id || null);
    const c = o.casing ?? (o.kind === 'opening' ? 0 : .29); if (c > 0) for (const [d0, d1] of [[w.a, w.a + .06], [w.b - .06, w.b]]) { B(trim, [s0 - c, s0], [d0, d1], [Math.max(0, z0 - (z0 > .01 ? c : 0)), z1 + c]); B(trim, [s1, s1 + c], [d0, d1], [Math.max(0, z0 - (z0 > .01 ? c : 0)), z1 + c]); B(trim, [s0, s1], [d0, d1], [z1, z1 + c]); if (z0 > .01) B(trim, [s0, s1], [d0, d1], [z0 - c, z0]); }
    const sash = (m, [a, b], [h0, h1], d, f, th, dyn, gl = o.glass || 'glass') => { const D = [d - th / 2, d + th / 2]; B(m, [a, a + f], D, [h0, h1], dyn); B(m, [b - f, b], D, [h0, h1], dyn); B(m, [a + f, b - f], D, [h0, h0 + f], dyn); B(m, [a + f, b - f], D, [h1 - f, h1], dyn); B(gl, [a + f, b - f], [d - .01, d + .01], [h0 + f, h1 - f], dyn); };
    const fr = o.frame || trim, f = o.rail ?? .15;
    if (o.kind === 'window' && o.slide) { // two panels: one fixed, and on the room side of it one that E slides over it; `slide` = the end the moving one closes against
      const end = o.slide !== 'start', inn = sides[0] || !sides[1] ? 1 : -1, m = (s0 + s1) / 2, d = mid + inn * .07, th = .125, by = (end ? -1 : 1) * ((s1 - s0) / 2 - f / 2 - .008), dyn = { key: `window ${o.id}`, door: o.id, kind: 'slide', by: [w.u[0] * by, w.u[1] * by], open: o.open ? 1 : 0 }, two = o.two, side = k => { if (two) o.two = { ...two, mat: o.outsideFrame || two.mat, o: w.at(0, k) }; }, h = [z0 + .008, z1 - .008];
      side(mid - inn * .07); sash(fr, end ? [s0, m + f / 2] : [m - f / 2, s1], h, mid - inn * .07, f, th); side(d); sash(fr, end ? [m - f / 2, s1 - .008] : [s0 + .008, m + f / 2], h, d, f, th, dyn); o.two = two;
      const k = end ? s1 - .008 - f / 2 : s0 + .008 + f / 2, c = (z0 + z1) / 2, l = Math.min(.25, (z1 - z0) / 5), q = [d + inn * th / 2, d + inn * (th / 2 + .06)].sort((a, b) => a - b); B(o.pullMat || 'black', [k - .025, k + .025], q, [c - l, c + l], dyn);
      casements.push({ id: o.id, P: [P(s0, mid, z0), P(s1, mid, z0), P(s1, mid, z1), P(s0, mid, z1)] });
    } else if (o.kind === 'window') {
      if (o.two && o.outsideFrame) o.two = { ...o.two, mat: o.outsideFrame };
      const [cols, rows] = o.panes || [1, 1], cw = (s1 - s0) / cols, rh = (z1 - z0) / rows, [gc, gr] = o.grille || [1, 1];
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { const a = [s0 + i * cw, s0 + (i + 1) * cw], h = [z0 + j * rh, z0 + (j + 1) * rh]; sash(fr, a, h, mid, f, .2);
        for (let k = 1; k < gc; k++) B(fr, [a[0] + cw * k / gc - .035, a[0] + cw * k / gc + .035], [mid - .05, mid + .05], [h[0] + f, h[1] - f]); for (let k = 1; k < gr; k++) B(fr, [a[0] + f, a[1] - f], [mid - .05, mid + .05], [h[0] + rh * k / gr - .035, h[0] + rh * k / gr + .035]); }
    }
    if (o.kind === 'door') {
      const type = o.type || 'swing', leafMat = o.mat || 'trim', th = .146, into = o.into === 'right' ? -1 : 1, hinge = o.hinge === 'end' ? 1 : 0, isOpen = o.open ? 1 : 0;
      const leaf = ([a, b], d, dyn) => { if (o.style === 'glass') return sash(leafMat, [a, b], [.021, z1 - .012], d, Math.min(.35, (b - a) / 4), th, dyn); B(leafMat, [a, b], [d - th / 2, d + th / 2], [.021, z1 - .012], dyn);
        if (o.style !== 'flush') for (const sd of [1, -1]) for (const [h0, h1] of [[.7, z1 * .42], [z1 * .5, z1 - .5]]) { const D = sd > 0 ? [d + th / 2, d + th / 2 + .03] : [d - th / 2 - .03, d - th / 2]; B(leafMat, [a + .4, b - .4], D, [h0, h1], dyn); } };
      // the long bar on both sides of a leaf: square, or round with its ends knurled; k = its middle along the wall
      const bars = (k, d, dyn) => { const m = o.pullMat || 'steel', h = [z1 / 2 - o.pull / 2, z1 / 2 + o.pull / 2]; for (const sd of [1, -1]) { const q = v => d + sd * (th / 2 + v), D = (a, b) => [q(a), q(b)].sort((x, y) => x - y);
        if (!o.pullRound) { B(m, [k - .045, k + .045], D(.1, .18), h, dyn); for (const z of [h[0] + .25, h[1] - .33]) B(m, [k - .04, k + .04], D(0, .1), [z, z + .08], dyn); continue; }
        const g = o.pullKnurl || 0, r = .047, c = .14, off = Math.max(.29, g + .1); rod(o, m, P(k, q(c), h[0] + g), P(k, q(c), h[1] - g), r, r, 28, dyn); if (g) { knurl(o, m, P(k, q(c), h[0]), P(k, q(c), h[0] + g), r, dyn); knurl(o, m, P(k, q(c), h[1] - g), P(k, q(c), h[1]), r, dyn); } for (const z of [h[0] + off, h[1] - off]) rod(o, m, P(k, q(0), z), P(k, q(c), z), .032, .032, 20, dyn); } };
      const swing = (a, b, atEnd, n) => { const piv = w.at(atEnd ? b : a, into > 0 ? w.a : w.b), dyn = { key: o.id + n, door: o.id, kind: 'swing', piv, ang: (atEnd ? -1 : 1) * into * (o.angle ?? 88) * Math.PI / 180, open: isOpen }, d = into > 0 ? w.a - th / 2 : w.b + th / 2; leaf([a + .01, b - .01], d, dyn);
        const kx = atEnd ? a + .25 : b - .25; if (o.pull) bars(kx, d, dyn); else for (const sd of [1, -1]) B('steel', [kx - .04, kx + .04], sd > 0 ? [d + th / 2, d + th / 2 + .16] : [d - th / 2 - .16, d - th / 2], [2.95, 3.03], dyn); };
      if (type === 'pivot') { const pv = s0 + (o.pivot ?? .5), dyn = { key: o.id, door: o.id, kind: 'swing', piv: w.at(pv, mid), ang: into * (o.angle ?? 88) * Math.PI / 180, open: isOpen }; leaf([s0 + .03, s1 - .03], mid, dyn); if (o.pull) bars(s1 - .375, mid, dyn); }
      const slide = (a, b, d, by, n) => leaf([a, b], d, { key: o.id + n, door: o.id, kind: 'slide', by: [w.u[0] * by, w.u[1] * by], open: isOpen }), m = (s0 + s1) / 2;
      if (/^(swing|double)$/.test(type) && o.stop !== false) { // strips the leaf closes against, so no light comes in around it
        const d = into > 0 ? w.a - th : w.b + th, D = into > 0 ? [d - .06, d - .003] : [d + .003, d + .06], k = .09; B(trim, [s0, s0 + k], D, [0, z1]); B(trim, [s1 - k, s1], D, [0, z1]); B(trim, [s0 + k, s1 - k], D, [z1 - k, z1]); if (o.rooms.includes(null)) B(trim, [s0 + k, s1 - k], D, [0, .06]); } // threshold, on outside doors
      if (type === 'swing') swing(s0, s1, hinge, ''); else if (type === 'double') { swing(s0, m, 0, 'a'); swing(m, s1, 1, 'b'); }
      else if (type === 'slider') { const k = hinge ? 1 : -1; leaf(k > 0 ? [m, s1] : [s0, m], mid - .08); { const q = k > 0 ? [m, s1] : [s0, m]; solids.push({ P: [w.at(q[0], mid - .15), w.at(q[1], mid - .15), w.at(q[1], mid), w.at(q[0], mid)], z0: z, z1: z + z1 }); } slide(k > 0 ? s0 : m - .1, k > 0 ? m + .1 : s1, mid + .08, k * (o.width / 2), ''); }
      else if (type === 'pocket') slide(s0, s1, mid, (hinge ? 1 : -1) * (o.width - .1), ''); else if (type !== 'pivot') warn(`door "${o.id}": unknown type "${type}"`, o.src);
    }
  }

  // ---- floors and ceilings
  const cutAll = (tris, holes) => holes.reduce((ps, h) => ps.flatMap(p => minusRect(p, h)), tris), floors = [...slabs];
  for (const r of rooms) {
    const T = triangulate(r.outline), z = r.L.z + (r.z ?? 0); if (Math.abs(area(r.outline)) < 1) warn(`room "${r.id}" is smaller than 1 sq ft`, r.src);
    for (const p of cutAll(T, r.holes)) face(r, r.floor, p.map(q => [...q, z]), [0, 0, 1]); floors.push({ P: r.outline, holes: r.holes, z, room: r.id });
    if (r.ceiling === 'roof') { if (!roofs.some(q => q.L === r.L)) warn(`room "${r.id}" has ceiling: 'roof' but level "${r.L.id}" has no roof`, r.src); continue; }
    if (r.ceiling === null) continue; const lit = skylights.filter(k => roofBy.get(k.in)?.L === r.L).map(k => [k.r[0][0], k.r[0][1], k.r[2][0], k.r[2][1]]), c = { ...r, kind: 'ceiling', id: r.id + ' ceiling', layer: 'ceiling' };
    for (const p of cutAll(T, [...lit, ...(r.ceilingHoles || [])])) face(c, r.ceilingMat || 'paint', p.map(q => [...q, r.L.z + r.ceiling]), [0, 0, -1]);
  }

  // ---- roofs
  // corrugated sheets as real waves. A sheet keeps its width and its square ends whatever the roof does: on a twisted roof, which is longer across at one end than at the other,
  // the waves drift out of line with the side edges, and the sheets' ends step in and out a little. a = along the waves, b = across them, s = across, measured on the slope as the sheets lie
  const corrugate = r => {
    const { run, wave, depth, width, over } = { run: 'x', wave: 2.6667 / 12, depth: .0625, width: 2.6667, over: .12, ...r.sheets }, X = run === 'x', [lo, hi] = [r.edge[0], r.edge[2]], [a0, a1, b0, b1] = X ? [lo[0], hi[0], lo[1], hi[1]] : [lo[1], hi[1], lo[0], hi[0]], z = (a, b) => X ? r.zAt(a, b) : r.zAt(b, a);
    const up = b => (z(a1, b) - z(a0, b)) / (a1 - a0), side = a => (z(a, b1) - z(a, b0)) / (b1 - b0), len = a => Math.hypot(1, side(a)), total = Math.max(len(a0), len(a1)) * (b1 - b0), p = part({ ...r, id: `${r.id} sheets` }, r.top), flat = p.flat = { pos: [], nor: [] }; // flat: what the soft light uses instead, one smooth sheet closed off at the roof's edge (its lip would hide the sky from the few nodes on the thin edge below)
    const cuts = cutsOf(r, CURB - .03), steps = Math.max(1, Math.round((a1 - a0 - .6) / 3)), as = [a0 - over, ...[...Array.from({ length: steps + 1 }, (_, i) => a0 + .3 + (a1 - a0 - .6) * i / steps), ...cuts.flatMap(h => X ? [h[0], h[2]] : [h[1], h[3]])].filter(a => a > a0 && a < a1).sort((p, q) => p - q), a1 + over], m = Math.round(width / wave) * 8;
    const strip = (s0, rows, face) => { const first = p.pos.length / 3, out = (n, to) => { const l = Math.hypot(...n) * face; to.push(...(X ? n : [n[1], n[0], n[2]]).map(v => v / l)); };
      for (const k of rows) for (let j = 0; j <= m; j++) { const A = as[k], L = len(A), b = Math.min(b1, b0 + (s0 + j / m * width) / L), s = (b - b0) * L, a = k === 0 || k === as.length - 1 ? A - (s - s0 - width / 2) * up(b) * side(A) : A, t = 2 * Math.PI * s / wave, h = depth * (.5 + .5 * Math.cos(t)), base = z(a, b) + r.thick + .005;
        p.pos.push(...(X ? [a, b] : [b, a]), base + h); out([-up(b), -side(a) + depth * Math.PI / wave * Math.sin(t) * L, 1], p.nor); p.uv.push(s, a); const e = Math.min(a1, Math.max(a0, a)); if (face > 0) { flat.pos.push(...(X ? [e, b] : [b, e]), z(e, b) + r.thick + .005 + depth); out([-up(b), -side(a), 1], flat.nor); }
        else { const far = rows[0] > 0, v = [far ? a1 : a0, b]; flat.pos.push(...(X ? v : [b, v[0]]), z(...v) + r.thick + .005 + (k === 0 || k === as.length - 1 ? depth : 0)); flat.nor.push(...(X ? [far ? 1 : -1, 0, 0] : [0, far ? 1 : -1, 0])); } }
      for (let k = 0; k < rows.length - 1; k++) for (let j = 0; j < m; j++) { const a = first + k * (m + 1) + j, b = a + 1, c = a + m + 1, d = c + 1, mid = i => (p.pos[a * 3 + i] + p.pos[d * 3 + i]) / 2; if (cuts.some(h => inside(h, mid(0), mid(1)))) continue; p.idx.push(...((face > 0) === X ? [a, c, d, a, d, b] : [a, d, c, a, b, d])); } };
    for (let s0 = 0; s0 < total - .01; s0 += width) { strip(s0, as.map((_, k) => k), 1); strip(s0, [0, 1], -1); strip(s0, [as.length - 2, as.length - 1], -1); } // their underside only shows at the ends
  };
  const cutsOf = (r, more = 0) => skylights.filter(k => k.in === r.id || k.also?.includes(r.id)).map(k => [k.r[0][0] - more, k.r[0][1] - more, k.r[2][0] + more, k.r[2][1] + more]), CURB = .125, inside = (h, x, y) => x > h[0] && x < h[2] && y > h[1] && y < h[3];
  for (const r of roofs) {
    if (r.sheets && !(['hypar', 'flat', 'shed'].includes(r.type || 'flat') && r.rect)) { warn(`roof "${r.id}": sheets only work on a hypar, flat or shed roof drawn with rect`, r.src); r.sheets = null; }
    const cover = r.sheets ? r.fascia : r.top; if (r.sheets) corrugate(r);
    const holes = cutsOf(r), zp = (p, q) => p[0] + p[1] * q[0] + p[2] * q[1];
    for (const pl of r.planes) for (const t of triangulate(r.edge)) { let P = t; for (const o of r.planes) if (o !== pl && P.length) P = clip(P, q => zp(o, q) - zp(pl, q)); if (!P.length) continue;
      for (const c of cutAll([P], holes)) { face(r, r.under, c.map(q => [...q, zp(pl, q)]), [0, 0, -1]); face(r, cover, c.map(q => [...q, zp(pl, q) + r.thick]), [0, 0, 1]); } }
    if (r.type === 'hypar') {
      const [x0, y0] = r.edge[0], [x1, y1] = r.edge[2], e = .01, grid = (a, b, k) => { const n = Math.max(4, Math.ceil(b - a)), more = holes.flatMap(h => [h[k], h[k + 2]]).filter(v => v > a && v < b); return [...Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n).filter((v, i) => i === 0 || i === n || more.every(m => Math.abs(m - v) > .05)), ...more].sort((p, q) => p - q); }, gx = grid(x0, x1, 0), gy = grid(y0, y1, 1), nx = gx.length - 1, ny = gy.length - 1;
      for (const [m, k, dz] of [[r.under, -1, 0], [cover, 1, r.thick]]) { const p = part(r, m), s = p.pos.length / 3; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const x = gx[i], y = gy[j], z = r.zAt(x, y), n = [(z - r.zAt(x + e, y)) / e, (z - r.zAt(x, y + e)) / e, 1], l = Math.hypot(...n); p.pos.push(x, y, z + dz); p.nor.push(...n.map(v => v / l * k)); p.uv.push(...(materials[p.mat].grain === 'x' ? [y, x] : [x, y])); }
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { if (holes.some(h => inside(h, (gx[i] + gx[i + 1]) / 2, (gy[j] + gy[j + 1]) / 2))) continue; const a = s + j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; p.idx.push(...(k > 0 ? [a, b, d, a, d, c] : [a, d, b, a, c, d])); } }
    }
    r.edge.forEach((p, i) => { const q = r.edge[(i + 1) % r.edge.length], ts = new Set([0, 1]); for (const a of r.planes) for (const b of r.planes) { const f0 = zp(a, p) - zp(b, p), f1 = zp(a, q) - zp(b, q); if (f0 * f1 < 0) ts.add(f0 / (f0 - f1)); }
      const S = [...ts].sort((a, b) => a - b).map(t => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); for (let k = 0; k < S.length - 1; k++) { const [a, b] = [S[k], S[k + 1]], za = r.zAt(...a), zb = r.zAt(...b); face(r, r.fascia, [[...a, za], [...b, zb], [...b, zb + r.thick], [...a, za + r.thick]], [q[1] - p[1], p[0] - q[0], 0]); } });
  }
  for (const k of skylights) {
    const r = roofBy.get(k.in); if (!r) { warn(`skylight "${k.id}" is in roof "${k.in}", which does not exist`, k.src); continue; } k.level = r.level; const c = [(k.r[0][0] + k.r[2][0]) / 2, (k.r[0][1] + k.r[2][1]) / 2], room = roomAt(r.L, ...c), low = q => room && typeof room.ceiling === 'number' ? r.L.z + room.ceiling : r.zAt(...q);
    if (r.type === 'hypar') { // a flat skylight on a twisted roof: boards cut to a taper stand on the rafters around the hole and make a flat seat, on the plane that misses the roof least (by the same bit at all four corners)
      const [[x0, y0], , [x1, y1]] = k.r, z = (x, y) => r.zAt(x, y) + r.thick, [A, B, C, D] = [z(x0, y0), z(x1, y0), z(x1, y1), z(x0, y1)], gx = (B - A + C - D) / 2 / (x1 - x0), gy = (D - A + C - B) / 2 / (y1 - y0), off = Math.abs(A - B + C - D) / 4, h = (k.curb ?? 1 / 3) + off, mid = (A + B + C + D) / 4, top = (x, y) => mid + gx * (x - c[0]) + gy * (y - c[1]) + h, t = CURB, out = rect([x0 - t, y0 - t, x1 + t, y1 + t]); k.off = off;
      const wood = k.shaft || 'fir', metal = k.frame || r.fascia; k.r.forEach((p, i) => { const q = k.r[(i + 1) % 4], P = out[i], Q = out[(i + 1) % 4], n = [p[1] - q[1], q[0] - p[0], 0]; face(k, wood, [[...p, r.zAt(...p) - .02], [...q, r.zAt(...q) - .02], [...q, top(...q)], [...p, top(...p)]], n); face(k, metal, [[...P, z(...P)], [...Q, z(...Q)], [...Q, top(...Q)], [...P, top(...P)]], n.map(v => -v)); });
      // the frame and glass are a true rectangle in that plane, which the opening, straight above the rafters, is not quite
      const unit = v => { const l = Math.hypot(...v); return v.map(a => a / l); }, u = unit([1, 0, gx]), n = unit([-gx, -gy, 1]), v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]], lap = .04, a = ((x1 - x0) / 2 + t) / u[0] + lap, b = ((y1 - y0) / 2 + t) / v[1] + lap, w = t + lap, O = [...c, top(...c)], P = (s, d, e) => [0, 1, 2].map(i => O[i] + u[i] * s + v[i] * d + n[i] * e), neg = m => m.map(q => -q);
      const bar = (s0, s1, d0, d1, e0, e1) => { const F = (pts, m) => face(k, metal, pts.map(q => P(...q)), m); F([[s0, d0, e1], [s1, d0, e1], [s1, d1, e1], [s0, d1, e1]], n); F([[s0, d0, e0], [s1, d0, e0], [s1, d1, e0], [s0, d1, e0]], neg(n)); for (const [s, m] of [[s0, neg(u)], [s1, u]]) F([[s, d0, e0], [s, d1, e0], [s, d1, e1], [s, d0, e1]], m); for (const [d, m] of [[d0, neg(v)], [d1, v]]) F([[s0, d, e0], [s1, d, e0], [s1, d, e1], [s0, d, e1]], m); };
      bar(-a, a, -b, w - b, 0, .13); bar(-a, a, b - w, b, 0, .13); bar(-a, w - a, w - b, b - w, 0, .13); bar(a - w, a, w - b, b - w, 0, .13); const g = .02; bar(-a, a, -b, g - b, -.12, 0); bar(-a, a, b - g, b, -.12, 0); bar(-a, g - a, g - b, b - g, -.12, 0); bar(a - g, a, g - b, b - g, -.12, 0); // the last four: the lip that comes down over the boards
      face(k, 'glass', [[w - a, w - b], [a - w, w - b], [a - w, b - w], [w - a, b - w]].map(q => P(...q, .09)), n); continue;
    }
    k.r.forEach((p, i) => { const q = k.r[(i + 1) % 4]; face(k, k.shaft || 'paint', [[...p, low(p)], [...q, low(q)], [...q, r.zAt(...q) + r.thick + .15], [...p, r.zAt(...p) + r.thick + .15]], [p[1] - q[1], q[0] - p[0], 0]); });
    face(k, 'glass', k.r.map(p => [...p, r.zAt(...p) + r.thick + .15]), [0, 0, 1]);
  }

  // ---- stairs: one straight flight
  const ramps = [];
  for (const s of stairs) {
    const L = dist(need(s.from, `stair ${s.id}: from`), need(s.to, `stair ${s.id}: to`)), u = [(s.to[0] - s.from[0]) / L, (s.to[1] - s.from[1]) / L], v = [-u[1], u[0]], n = s.risers || Math.round((s.z1 - s.z0) / .604), R = (s.z1 - s.z0) / n, T = L / Math.max(1, n - 1), fr = { o: s.from, u, v, z: 0 };
    if (R > .66) warn(`stair "${s.id}": risers are ${(R * 12).toFixed(1)} in, steep for a house (code maximum is about 7 3/4 in)`, s.src);
    for (let i = 0; i < n - 1; i++) { const y = s.z0 + R * (i + 1); boxIn(s, s.mat, fr, [i * T - .08, (i + 1) * T], [-s.width / 2, s.width / 2], [y - .1, y]); if (!s.openRisers) boxIn(s, s.riser || 'trim', fr, [i * T, i * T + .06], [-s.width / 2, s.width / 2], [y - R, y - .1]); }
    const P = (a, d) => [s.from[0] + u[0] * a + v[0] * d, s.from[1] + u[1] * a + v[1] * d]; ramps.push({ P: [P(0, -s.width / 2), P(L, -s.width / 2), P(L, s.width / 2), P(0, s.width / 2)], from: s.from, u, L, z0: s.z0, z1: s.z1 });
  }

  // ---- things worth a second look
  for (const w of walls) for (const e of w.ends) { if (e.joined) continue; let best = 1; for (const o of walls) { if (o === w || o.L !== w.L || o.ends.some(q => q.joined === w.id)) continue; const r = [e.P[0] - o.from[0], e.P[1] - o.from[1]], s = clamp(r[0] * o.u[0] + r[1] * o.u[1], 0, o.len), d = dist(e.P, o.at(s, (o.a + o.b) / 2)) - o.t / 2; if (d < best) { best = d; e.close = o.id; } } if (e.close && best > .02) warn(`wall "${w.id}" stops ${(best * 12).toFixed(1)} in short of wall "${e.close}" at [${e.P.map(v => v.toFixed(2))}]; join them or widen the gap`, w.src); }

  const slim = ({ L, wall, ends, zAt, topAt, at, holes, ...o }) => o;
  return {
    site, levels, materials, options, warnings, placed, solids, floors, ramps, parts: [...parts.values()].filter(p => p.idx.length),
    walls: walls.map(w => ({ ...slim(w), at: w.at, topAt: w.topAt, zBase: w.zBase, holes: w.holes.map(h => h.id) })), openings: openings.filter(o => o.wall).map(({ wall, L, two, ...o }) => o), rooms: rooms.map(r => ({ ...slim(r), holes: r.holes, z: r.L.z + (r.z ?? 0) })), roofs: roofs.map(r => ({ ...slim(r), zAt: r.zAt })), skylights, stairs, objects, views, casements, lamps,
  };
}
