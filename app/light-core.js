// Soft light (sky and bounced sun), worked out on the surfaces themselves. No DOM or three.js here, so it also runs in workers and tests.
// Every surface gets a grid of nodes. Rays from each node are traced once and only what they hit is remembered: another node, or a patch
// of sky. Lighting the house for a given sun is then a few passes of adding up, so the time of day can change without tracing again.
// Units are house feet; "light" is irradiance, with full sun about 5 and an open sky about 1.
export const RAYS = 32, SKY = [24, 8], WMAX = 2.5;
const PI = Math.PI, clamp = (v, a, b) => v < a ? a : v > b ? b : v, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// ---------- the sun and sky. `dir` points at the sun
export function daylight(dir) {
  const up = dir[2], day = clamp((up + .14) / .34, 0, 1) ** 2, low = clamp(1 - Math.abs(up) / .3, 0, 1), k = clamp(up / .05, 0, 1), sun = [.06, .11, .22].map(t => 5.6 * k * Math.exp(-t / Math.max(up, .03)));
  const zen = [.21, .35, .67], hor = [.56 + .28 * low, .62 + .02 * low, .7 - .18 * low], g = .004;
  return { dir, sun, sky: d => { const e = Math.max(d[2], 0), t = (1 - e) ** 2.5, s = Math.max(0, dot(d, dir)), glow = .5 * s ** 8 * (1 - .6 * e); return [0, 1, 2].map(c => day * ((zen[c] * (1 - t) + hor[c] * t) * .82 + glow * [1, .85, .65][c]) + g * [.6, .8, 1.3][c]); } };
}
export const skyDir = i => { const [A, E] = SKY, a = (i % A + .5) / A * 2 * PI, z = ((i / A | 0) + .5) / E, r = Math.sqrt(1 - z * z); return [Math.cos(a) * r, Math.sin(a) * r, z]; };
const skyBin = (x, y, z) => { const [A, E] = SKY; let a = Math.atan2(y, x) / (2 * PI); if (a < 0) a += 1; return Math.min(A - 1, a * A | 0) + A * Math.min(E - 1, z * E | 0); };

// ---------- grids of nodes. parts: [{ key, pos, nor, idx, rgb, glow, glass, frost, step }] with doors already posed; step = feet between nodes, or a function of a surface's middle
export function layout(parts, budget = 90000) {
  let scale = 1, out; for (let i = 0; i < 6; i++) { out = tryLayout(parts, scale); if (out.count <= budget) break; scale *= Math.sqrt(out.count / budget) * 1.05; } return out;
}
let cache = new WeakMap(); // the grouping of triangles does not depend on the scale
function chartsOf(p) {
  if (cache.has(p)) return cache.get(p); const { pos, nor, idx } = p, n = idx.length / 3, V = i => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], M = i => [nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]], tris = [], flat = new Map(), smooth = [];
  for (let t = 0; t < n; t++) { const v = [0, 1, 2].map(k => V(idx[t * 3 + k])), m = [0, 1, 2].map(k => M(idx[t * 3 + k])), c = cross(v[1].map((x, k) => x - v[0][k]), v[2].map((x, k) => x - v[0][k])); if (Math.hypot(...c) < 1e-9) { tris.push(null); continue; } let N = unit(c); if (dot(N, m[0]) < 0) N = N.map(x => -x); const T = { t, v, m, N }; tris.push(T);
    if (dot(m[0], m[1]) > .99999 && dot(m[0], m[2]) > .99999) { const k = [...N.map(x => Math.round(x * 200)), Math.round(dot(N, v[0]) * 100)].join(); if (!flat.has(k)) flat.set(k, []); flat.get(k).push(T); } else smooth.push(T); }
  const groups = []; // flat faces in one plane that touch share a grid, so walls cut up by openings show no seams
  for (const g of flat.values()) { const F = axes(g), bb = g.map(T => { const b = [1e9, 1e9, -1e9, -1e9]; for (const v of T.v) { const x = dot(v, F.u), y = dot(v, F.w); b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); } return b; }), seen = new Set(); for (let i = 0; i < g.length; i++) { if (seen.has(i)) continue; const q = [i], o = []; seen.add(i); while (q.length) { const a = q.pop(); o.push(g[a]); for (let j = 0; j < g.length; j++) if (!seen.has(j) && bb[a][0] < bb[j][2] + .01 && bb[j][0] < bb[a][2] + .01 && bb[a][1] < bb[j][3] + .01 && bb[j][1] < bb[a][3] + .01) { seen.add(j); q.push(j); } } groups.push(o); } }
  const at = new Map(), key = v => v.map(x => Math.round(x * 500)).join(); for (const T of smooth) for (const v of T.v) { const k = key(v); if (!at.has(k)) at.set(k, []); at.get(k).push(T); }
  const done = new Set(); for (const S of smooth) { if (done.has(S)) continue; const q = [S], o = []; done.add(S); while (q.length) { const T = q.pop(); o.push(T); for (const v of T.v) for (const X of at.get(key(v))) if (!done.has(X) && dot(X.N, S.N) > .8) { done.add(X); q.push(X); } } groups.push(o); }
  const r = groups.map(g => { const F = axes(g), b = [1e9, 1e9, -1e9, -1e9]; for (const T of g) { T.uv = T.v.map(v => [dot(v, F.u), dot(v, F.w)]); for (const [x, y] of T.uv) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); } } return { p, tris: g, ...F, b, W: b[2] - b[0], H: b[3] - b[1] }; });
  cache.set(p, r); return r;
}
function axes(g) { // a frame for a group: level and upright, or along its longest edge when that is a tighter fit
  const N = unit(g.reduce((s, T) => s.map((x, k) => x + T.N[k]), [0, 0, 0])), frame = u => { const w = unit(cross(N, u)); return { u: unit(cross(w, N)), w, N }; }, size = F => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const T of g) for (const v of T.v) { const x = dot(v, F.u), y = dot(v, F.w); a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, y); d = Math.max(d, y); } return (c - a) * (d - b); };
  const A = frame(Math.abs(N[2]) > .9 ? [1, 0, 0] : [-N[1], N[0], 0]); let L = 0, e = null; for (const T of g) for (let i = 0; i < 3; i++) { const d = T.v[(i + 1) % 3].map((x, k) => x - T.v[i][k]), l = Math.hypot(...d); if (l > L) { L = l; e = d; } } const B = frame(e); return size(B) < size(A) * .7 ? B : A;
}
function tryLayout(parts, scale) {
  const charts = parts.flatMap((p, pi) => p.glass ? [] : chartsOf(p).map(c => { const d = (typeof p.step === 'function' ? p.step([0, 1, 2].map(k => c.u[k] * (c.b[0] + c.b[2]) / 2 + c.w[k] * (c.b[1] + c.b[3]) / 2 + c.N[k] * dot(c.tris[0].v[0], c.N))) : p.step) * scale, W = c.b[2] - c.b[0], H = c.b[3] - c.b[1]; return { ...c, pi, W, H, nx: Math.min(400, Math.max(2, Math.ceil(W / d) + 1)), ny: Math.min(400, Math.max(2, Math.ceil(H / d) + 1)) }; }));
  const count = charts.reduce((s, c) => s + c.nx * c.ny, 0), width = Math.max(512, Math.ceil(Math.sqrt(count * 1.15) / 64) * 64); let x = 0, y = 0, row = 0; // rows of rectangles, tallest first
  for (const c of [...charts].sort((a, b) => b.ny - a.ny)) { if (x + c.nx > width) { x = 0; y += row; row = 0; } c.x = x; c.y = y; x += c.nx; row = Math.max(row, c.ny); } return { charts, count, width, height: y + row };
}

// ---------- everything the workers need, as flat arrays
export function prepare(parts, budget) {
  const L = layout(parts, budget), n = L.count, P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 3), V = new Float32Array(n * 3), has = new Uint8Array(n), chart = new Uint32Array(n), px = new Uint32Array(n), luv = parts.map(p => new Float32Array(p.idx.length * 2)); let at = 0;
  const box = [], rgb = new Float32Array(L.charts.length * 3), glow = new Float32Array(L.charts.length * 3), sig = [], triMap = parts.map(p => new Int32Array(p.idx.length / 3).fill(-1));
  L.charts.forEach((c, ci) => {
    c.first = at; box.push(at, c.nx, c.ny); const p = parts[c.pi], sx = c.W / (c.nx - 1), sy = c.H / (c.ny - 1), e = .02; rgb.set(p.rgb, ci * 3); glow.set(p.glow || [0, 0, 0], ci * 3); sig.push(`${p.key}|${c.b.map(v => v.toFixed(2)).join()}|${c.N.map(v => v.toFixed(2)).join()}|${c.nx}x${c.ny}`);
    for (const T of c.tris) { triMap[c.pi][T.t] = ci; for (let k = 0; k < 3; k++) { luv[c.pi][(T.t * 3 + k) * 2] = (c.x + .5 + (sx > 0 ? (T.uv[k][0] - c.b[0]) / sx : 0)) / L.width; luv[c.pi][(T.t * 3 + k) * 2 + 1] = (c.y + .5 + (sy > 0 ? (T.uv[k][1] - c.b[1]) / sy : 0)) / L.height; } }
    for (let j = 0; j < c.ny; j++) for (let i = 0; i < c.nx; i++, at++) {
      chart[at] = ci; px[at] = (c.y + j) * L.width + c.x + i; const q = [clamp(c.b[0] + i * sx, c.b[0] + Math.min(e, c.W / 4), c.b[2] - Math.min(e, c.W / 4)), clamp(c.b[1] + j * sy, c.b[1] + Math.min(e, c.H / 4), c.b[3] - Math.min(e, c.H / 4))]; let best = null, bd = Math.max(sx, sy) * .75 + .001;
      for (const T of c.tris) { const r = nearest(q, T.uv); if (r.d < bd) { bd = r.d; best = [T, r]; if (r.d === 0) break; } } if (!best) continue;
      const [T, r] = best, w = r.w; let m = [0, 0, 0]; has[at] = 1; for (let k = 0; k < 3; k++) { P[at * 3 + k] = T.v[0][k] * w[0] + T.v[1][k] * w[1] + T.v[2][k] * w[2]; m[k] = T.m[0][k] * w[0] + T.m[1][k] * w[1] + T.m[2][k] * w[2]; U[at * 3 + k] = c.u[k] * sx; V[at * 3 + k] = c.w[k] * sy; } m = unit(m); N.set(m, at * 3); for (let k = 0; k < 3; k++) P[at * 3 + k] += m[k] * .012;
    }
  });
  // frosted panes glow with the light on their other side: every node is paired with the nearest one across the pane
  const twin = new Int32Array(n).fill(-1), pass = new Float32Array(n), byPart = new Map(); for (let i = 0; i < n; i++) { const pi = L.charts[chart[i]].pi; if (parts[pi].frost && has[i]) { if (!byPart.has(pi)) byPart.set(pi, []); byPart.get(pi).push(i); } }
  for (const [pi, l] of byPart) for (const i of l) { let bd = 1; for (const j of l) { if (N[i * 3] * N[j * 3] + N[i * 3 + 1] * N[j * 3 + 1] + N[i * 3 + 2] * N[j * 3 + 2] > -.9) continue; const d = (P[i * 3] - P[j * 3]) ** 2 + (P[i * 3 + 1] - P[j * 3 + 1]) ** 2 + (P[i * 3 + 2] - P[j * 3 + 2]) ** 2; if (d < bd) { bd = d; twin[i] = j; pass[i] = parts[pi].frost; } } }
  // triangles, with the grid coordinates of their corners (solid ones only)
  const solid = [], glass = [], portals = []; parts.forEach((p, pi) => { for (let t = 0; t < p.idx.length / 3; t++) { const v = []; for (let k = 0; k < 3; k++) { const i = p.idx[t * 3 + k] * 3; v.push(p.pos[i], p.pos[i + 1], p.pos[i + 2]); } if (p.glass) glass.push(...v); else { const ci = triMap[pi][t]; if (ci < 0) continue; const c = L.charts[ci], T = c.tris.find(T => T.t === t); solid.push([v, dot(T.N, cross(T.v[1].map((x, k) => x - T.v[0][k]), T.v[2].map((x, k) => x - T.v[0][k]))) > 0 ? 1 : 0, ci, T.uv.flatMap(([a, b]) => [c.W > 0 ? (a - c.b[0]) / c.W * (c.nx - 1) : 0, c.H > 0 ? (b - c.b[1]) / c.H * (c.ny - 1) : 0])]); } } if (p.glass || p.frost) for (const c of chartsOf(p)) if (c.W * c.H > .5 && Math.min(c.W, c.H) > .25) portals.push(c); });
  // glass panes as targets for rays: one rectangle per pane, although a pane has two faces
  const panes = []; for (const c of portals) { const d = dot(c.tris[0].v[0], c.N), o = [0, 1, 2].map(k => c.u[k] * c.b[0] + c.w[k] * c.b[1] + c.N[k] * d), m = o.map((x, k) => x + c.u[k] * c.W / 2 + c.w[k] * c.H / 2); if (panes.some(q => Math.hypot(...q.m.map((x, k) => x - m[k])) < .3 && Math.abs(dot(q.c.N, c.N)) > .95)) continue; panes.push({ c, m, o }); }
  const portal = new Float32Array(panes.length * 12); panes.forEach(({ c, o }, i) => portal.set([...o, ...c.u.map(v => v * c.W), ...c.w.map(v => v * c.H), ...c.N], i * 12));
  const S = { n: solid.length, v: new Float32Array(solid.length * 9), front: new Uint8Array(solid.length), chart: new Uint32Array(solid.length), uv: new Float32Array(solid.length * 6) }; solid.forEach(([v, f, c, uv], i) => { S.v.set(v, i * 9); S.front[i] = f; S.chart[i] = c; S.uv.set(uv, i * 6); });
  return { luv, sig, spots: L.charts.map(c => [c.x, c.y, c.nx, c.ny]), data: { n, twin, pass, width: L.width, height: L.height, P, N, U, V, has, chart, px, box: Uint32Array.from(box), rgb, glow, solid: S, glass: Float32Array.from(glass), portal } };
}
function nearest(q, T) { // closest point of a triangle in the plane, as weights
  const [a, b, c] = T, D = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (Math.abs(D) > 1e-12) { const v = ((q[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (q[1] - a[1])) / D, w = ((b[0] - a[0]) * (q[1] - a[1]) - (q[0] - a[0]) * (b[1] - a[1])) / D; if (v >= -1e-6 && w >= -1e-6 && v + w <= 1 + 1e-6) return { d: 0, w: [1 - v - w, v, w] }; }
  let best = { d: 1e9 }; for (let i = 0; i < 3; i++) { const p = T[i], r = T[(i + 1) % 3], dx = r[0] - p[0], dy = r[1] - p[1], t = clamp(((q[0] - p[0]) * dx + (q[1] - p[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1), d = Math.hypot(q[0] - p[0] - dx * t, q[1] - p[1] - dy * t); if (d < best.d) { const w = [0, 0, 0]; w[i] = 1 - t; w[(i + 1) % 3] = t; best = { d, w }; } } return best;
}

// ---------- ray casting: a tree of boxes over triangles
export class Rays {
  constructor(v) {
    const n = this.n = v.length / 9; this.t = 0; this.tri = -1; this.u = 0; this.w = 0; this.det = 0; if (!n) return; const lo = new Float32Array(n * 3), hi = new Float32Array(n * 3), mid = new Float32Array(n * 3), ord = this.ord = Uint32Array.from({ length: n }, (_, i) => i);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const a = v[i * 9 + k], b = v[i * 9 + 3 + k], c = v[i * 9 + 6 + k]; lo[i * 3 + k] = Math.min(a, b, c) - 1e-4; hi[i * 3 + k] = Math.max(a, b, c) + 1e-4; mid[i * 3 + k] = (lo[i * 3 + k] + hi[i * 3 + k]) / 2; }
    const B = this.B = new Float32Array(n * 2 * 6), A = this.A = new Uint32Array(n * 2 * 2); let used = 1; // A: [left child, 0] or [first, count]
    const bounds = (a, b, src0 = lo, src1 = hi) => { const o = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = a; i < b; i++) { const t = ord[i] * 3; for (let k = 0; k < 3; k++) { if (src0[t + k] < o[k]) o[k] = src0[t + k]; if (src1[t + k] > o[k + 3]) o[k + 3] = src1[t + k]; } } return o; }, area = o => { const x = o[3] - o[0], y = o[4] - o[1], z = o[5] - o[2]; return x * y + y * z + z * x; };
    const stack = [[0, 0, n]]; while (stack.length) {
      const [id, a, b] = stack.pop(), bb = bounds(a, b); B.set(bb, id * 6); let best = null, bc = area(bb) * (b - a); if (b - a > 2) { const cb = bounds(a, b, mid, mid); for (let k = 0; k < 3; k++) { const w = cb[k + 3] - cb[k]; if (w < 1e-5) continue; const K = 12, bins = Array.from({ length: K }, () => [0, 1e9, 1e9, 1e9, -1e9, -1e9, -1e9]); for (let i = a; i < b; i++) { const t = ord[i] * 3, q = bins[Math.min(K - 1, (mid[t + k] - cb[k]) / w * K | 0)]; q[0]++; for (let j = 0; j < 3; j++) { q[1 + j] = Math.min(q[1 + j], lo[t + j]); q[4 + j] = Math.max(q[4 + j], hi[t + j]); } }
        const sweep = dir => { const o = [], s = [0, 1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < K; i++) { const q = bins[dir > 0 ? i : K - 1 - i]; s[0] += q[0]; for (let j = 1; j < 4; j++) { s[j] = Math.min(s[j], q[j]); s[j + 3] = Math.max(s[j + 3], q[j + 3]); } o.push([s[0], s[0] ? area(s.slice(1)) * s[0] : 0]); } return o; }, l = sweep(1), r = sweep(-1); for (let i = 0; i < K - 1; i++) { if (!l[i][0] || !r[K - 2 - i][0]) continue; const c = l[i][1] + r[K - 2 - i][1] + area(bb) * .5; if (c < bc) { bc = c; best = [k, cb[k] + w * (i + 1) / K]; } } } }
      let m = a; if (best) { let j = b; while (m < j) { if (mid[ord[m] * 3 + best[0]] < best[1]) m++; else { j--; const t = ord[m]; ord[m] = ord[j]; ord[j] = t; } } } if ((!best || m === a || m === b) && b - a > 12) m = (a + b) >> 1; else if (!best || m === a || m === b) { A[id * 2] = a; A[id * 2 + 1] = b - a; continue; }
      const l = used; used += 2; A[id * 2] = l; A[id * 2 + 1] = 0; stack.push([l, a, m], [l + 1, m, b]);
    }
    const E = this.E = new Float32Array(n * 9); for (let i = 0; i < n; i++) { const t = ord[i] * 9; for (let k = 0; k < 3; k++) { E[i * 9 + k] = v[t + k]; E[i * 9 + 3 + k] = v[t + 3 + k] - v[t + k]; E[i * 9 + 6 + k] = v[t + 6 + k] - v[t + k]; } } this.stack = new Uint32Array(64);
  }
  // mode 0: nearest hit; 1: any hit; 2: how many hits before max
  cast(ox, oy, oz, dx, dy, dz, max, mode = 0) {
    if (!this.n) return 0; const { B, A, E, stack } = this, ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12); let sp = 0, hits = 0, tm = max; stack[sp++] = 0; this.tri = -1;
    while (sp) {
      const id = stack[--sp], b = id * 6; let a = (B[b] - ox) * ix, c = (B[b + 3] - ox) * ix, t0 = Math.min(a, c), t1 = Math.max(a, c); a = (B[b + 1] - oy) * iy; c = (B[b + 4] - oy) * iy; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c)); a = (B[b + 2] - oz) * iz; c = (B[b + 5] - oz) * iz; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c)); if (t1 < Math.max(t0, 0) || t0 > tm) continue;
      const first = A[id * 2], cnt = A[id * 2 + 1]; if (!cnt) { const l = first * 6, r = l + 6, near = (B[l] + B[l + 3] - B[r] - B[r + 3]) * dx + (B[l + 1] + B[l + 4] - B[r + 1] - B[r + 4]) * dy + (B[l + 2] + B[l + 5] - B[r + 2] - B[r + 5]) * dz < 0; stack[sp++] = near ? first + 1 : first; stack[sp++] = near ? first : first + 1; continue; }
      for (let i = first; i < first + cnt; i++) { const e = i * 9, ax = E[e + 3], ay = E[e + 4], az = E[e + 5], bx = E[e + 6], by = E[e + 7], bz = E[e + 8], px = dy * bz - dz * by, py = dz * bx - dx * bz, pz = dx * by - dy * bx, det = ax * px + ay * py + az * pz; if (det > -1e-12 && det < 1e-12) continue; const q = 1 / det, tx = ox - E[e], ty = oy - E[e + 1], tz = oz - E[e + 2], u = (tx * px + ty * py + tz * pz) * q; if (u < 0 || u > 1) continue; const qx = ty * az - tz * ay, qy = tz * ax - tx * az, qz = tx * ay - ty * ax, w = (dx * qx + dy * qy + dz * qz) * q; if (w < 0 || u + w > 1) continue; const t = (bx * qx + by * qy + bz * qz) * q; if (t < 1e-5 || t >= tm) continue; if (mode === 1) return 1; if (mode === 2) { hits++; continue; } tm = t; this.t = t; this.tri = this.ord[i]; this.u = u; this.w = w; this.det = det; hits = 1; }
    }
    return hits;
  }
}

// ---------- tracing: what each ray of each node hits. A hit is one number: node or sky patch (22 bits), weight (8), panes of glass (2)
export class Tracer {
  constructor(D) { this.D = D; this.solid = new Rays(D.solid.v); this.glass = new Rays(D.glass); }
  run(pass, from, to, aim = true) { // aim: send more than half of the rays at glass, weighted so that the sum stays right
    const { D, solid, glass } = this, { P, N, has, portal, box } = D, S = D.solid, out = new Uint32Array((to - from) * RAYS), bad = new Uint8Array(to - from), np = portal.length / 12, KP = 10, sel = new Uint32Array(KP), pr = new Float64Array(KP), G1 = .7548776662466927, G2 = .5698402909980532, H1 = .6180339887498949;
    for (let i = from; i < to; i++) {
      const o = (i - from) * RAYS; if (!has[i]) { bad[i - from] = 255; continue; } const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2], s = nz >= 0 ? 1 : -1, a = -1 / (s + nz), b = nx * ny * a, ux = 1 + s * nx * nx * a, uy = s * b, uz = -s * nx, vx = b, vy = s + ny * ny * a, vz = -ny; let h = Math.imul(i + 1, 2654435761) >>> 0; h = Math.imul(h ^ h >>> 15, 2246822519) >>> 0; const r1 = (h & 65535) / 65536, r2 = (h >>> 16) / 65536;
      let k = 0, sum = 0; if (aim) for (let p = 0; p < np; p++) { const q = p * 12, cx = portal[q] + (portal[q + 3] + portal[q + 6]) / 2 - x, cy = portal[q + 1] + (portal[q + 4] + portal[q + 7]) / 2 - y, cz = portal[q + 2] + (portal[q + 5] + portal[q + 8]) / 2 - z, d2 = cx * cx + cy * cy + cz * cz, reach = (Math.abs(portal[q + 3] * nx + portal[q + 4] * ny + portal[q + 5] * nz) + Math.abs(portal[q + 6] * nx + portal[q + 7] * ny + portal[q + 8] * nz)) / 2, c1 = cx * nx + cy * ny + cz * nz + reach; if (c1 <= .01) continue; const A = Math.hypot(portal[q + 3], portal[q + 4], portal[q + 5]) * Math.hypot(portal[q + 6], portal[q + 7], portal[q + 8]), d = Math.sqrt(d2) + 1e-6, c2 = Math.abs(cx * portal[q + 9] + cy * portal[q + 10] + cz * portal[q + 11]) / d, f = A * Math.min(1, c1 / d) * (c2 + .05) / (d2 + A * .3) / PI; if (f < .0015) continue; let j; if (k < KP) j = k++; else { j = 0; for (let m = 1; m < KP; m++) if (pr[m] < pr[j]) j = m; if (pr[j] >= f) continue; sum -= pr[j]; } sel[j] = q; pr[j] = f; sum += f; }
      const np2 = k && sum > .002 ? 18 : 0, nc = RAYS - np2, al = np2 / RAYS; let back = 0;
      for (let r = 0; r < RAYS; r++) {
        let dx, dy, dz, cos; if (r < nc) { const j = pass * nc + r + 1, e1 = (r1 + j * G1) % 1, e2 = (r2 + j * G2) % 1, rr = Math.sqrt(e1), f = 2 * PI * e2, p = rr * Math.cos(f), q = rr * Math.sin(f); cos = Math.sqrt(1 - e1); dx = ux * p + vx * q + nx * cos; dy = uy * p + vy * q + ny * cos; dz = uz * p + vz * q + nz * cos; }
        else { const j = pass * np2 + r - nc + 1, e1 = (r1 + j * G1) % 1, e2 = (r2 + j * G2) % 1; let e3 = ((r1 + r2 + j * H1) % 1) * sum, m = 0; while (m < k - 1 && e3 >= pr[m]) e3 -= pr[m++]; const q = sel[m]; dx = portal[q] + portal[q + 3] * e1 + portal[q + 6] * e2 - x; dy = portal[q + 1] + portal[q + 4] * e1 + portal[q + 7] * e2 - y; dz = portal[q + 2] + portal[q + 5] * e1 + portal[q + 8] * e2 - z; const l = 1 / (Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9); dx *= l; dy *= l; dz *= l; cos = dx * nx + dy * ny + dz * nz; if (cos <= 1e-4) { out[o + r] = 0x3fffff; continue; } }
        let W = 1; if (np2) { let pp = 0; for (let m = 0; m < k; m++) { const q = sel[m], cn = dx * portal[q + 9] + dy * portal[q + 10] + dz * portal[q + 11]; if (cn < 1e-5 && cn > -1e-5) continue; const ox = portal[q] - x, oy = portal[q + 1] - y, oz = portal[q + 2] - z, t = (ox * portal[q + 9] + oy * portal[q + 10] + oz * portal[q + 11]) / cn; if (t <= 0) continue; const hx = dx * t - ox, hy = dy * t - oy, hz = dz * t - oz, uu = portal[q + 3] ** 2 + portal[q + 4] ** 2 + portal[q + 5] ** 2, vv = portal[q + 6] ** 2 + portal[q + 7] ** 2 + portal[q + 8] ** 2, a1 = (hx * portal[q + 3] + hy * portal[q + 4] + hz * portal[q + 5]) / uu, a2 = (hx * portal[q + 6] + hy * portal[q + 7] + hz * portal[q + 8]) / vv; if (a1 < 0 || a1 > 1 || a2 < 0 || a2 > 1) continue; pp += pr[m] / sum * t * t / (Math.abs(cn) * Math.sqrt(uu * vv)); } const pc = cos / PI; W = pc / ((1 - al) * pc + al * pp); }
        let id; const hit = solid.cast(x, y, z, dx, dy, dz, 3000), t = hit ? solid.t : 3000; if (hit) { const T = solid.tri; if ((solid.det > 0 ? 1 : 0) !== S.front[T]) { if (r < nc) back++; id = 0x3fffff; } else { const c = S.chart[T], g = T * 6, v = S.uv, u = solid.u, w = solid.w, q = 1 - u - w; id = box[c * 3] + Math.round(v[g] * q + v[g + 2] * u + v[g + 4] * w) + box[c * 3 + 1] * Math.round(v[g + 1] * q + v[g + 3] * u + v[g + 5] * w); } } else id = dz > 0 ? D.n + skyBin(dx, dy, dz) : D.n + SKY[0] * SKY[1];
        const panes = id === 0x3fffff ? 0 : Math.min(3, glass.cast(x, y, z, dx, dy, dz, t, 2)); out[o + r] = (id | Math.min(255, Math.floor(W / WMAX * 255 + ((r1 + r * H1) % 1))) << 22 | panes << 30) >>> 0;
      }
      bad[i - from] = back / nc * 254;
    }
    return { out, bad };
  }
}

// ---------- adding up the light
export class Solver {
  constructor(D) { this.D = D; this.passes = []; const n = D.n, m = n + SKY[0] * SKY[1] + 1; this.E = new Float32Array(n * 3); this.S = new Float32Array(n * 3); this.B = new Float32Array(m * 3); this.bad = new Uint8Array(n); this.solid = new Rays(D.solid.v); this.glass = new Rays(D.glass); this.fill = []; }
  add(pass, rays, bad) { this.passes[pass] = rays; if (pass === 0) { this.bad = bad; this.holes(); } }
  holes() { // nodes inside a wall or behind a cupboard take their light from their neighbors, so nothing dark creeps out at the edges
    const { D, bad } = this, ok = Uint8Array.from(bad, b => b < 90 ? 1 : 0), F = []; for (let c = 0; c < D.box.length; c += 3) { const [f, nx, ny] = [D.box[c], D.box[c + 1], D.box[c + 2]]; let left = []; for (let i = 0; i < nx * ny; i++) if (!ok[f + i]) left.push(i); while (left.length) { const now = [], rest = []; for (const i of left) { const x = i % nx, y = i / nx | 0, s = []; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (x + a >= 0 && x + a < nx && y + b >= 0 && y + b < ny && ok[f + i + a + b * nx]) s.push(f + i + a + b * nx); if (s.length) now.push([f + i, s]); else rest.push(i); } if (!now.length) break; for (const q of now) { ok[q[0]] = 1; F.push(q); } left = rest; } } this.fill = F;
  }
  patch(A) { for (const [i, s] of this.fill) for (let k = 0; k < 3; k++) { let v = 0; for (const j of s) v += A[j * 3 + k]; A[i * 3 + k] = v / s.length; } }
  sunlight(L, samples) { // direct sun on every node, only to know what it bounces; the picture itself draws the sun with sharp shadows
    const { D, S } = this, { P, N, U, V } = D, [x, y, z] = L.dir; S.fill(0); if (!(L.sun[0] > 0)) return; const J = [[0, 0], [.25, -.4], [-.4, -.2], [.4, .3], [-.2, .4]]; for (let i = 0; i < D.n; i++) { if (this.bad[i] >= 90) continue; const c = N[i * 3] * x + N[i * 3 + 1] * y + N[i * 3 + 2] * z; if (c <= 0) continue; let v = 0; for (let s = 0; s < samples; s++) { const [a, b] = J[s], p = [0, 1, 2].map(k => P[i * 3 + k] + U[i * 3 + k] * a + V[i * 3 + k] * b); if (!this.solid.cast(p[0], p[1], p[2], x, y, z, 3000, 1)) v += .94 ** this.glass.cast(p[0], p[1], p[2], x, y, z, 3000, 2); } if (v) for (let k = 0; k < 3; k++) S[i * 3 + k] = L.sun[k] * c * v / samples; } this.patch(S);
  }
  gather(list, E) {
    const { B, D } = this, n = D.n, G = [1, .94, .94 ** 2, .94 ** 3], m = list.length * RAYS, wt = Float32Array.from({ length: 1024 }, (_, i) => (i & 255) / 255 * WMAX * G[i >> 8] / m); for (let i = 0; i < n; i++) { let r = 0, g = 0, b = 0; if (this.bad[i] < 90) for (let p = 0; p < list.length; p++) { const R = list[p]; for (let k = i * RAYS, e = k + RAYS; k < e; k++) { const h = R[k], j = h & 0x3fffff; if (j === 0x3fffff) continue; const w = wt[h >>> 22], q = j * 3; r += B[q] * w; g += B[q + 1] * w; b += B[q + 2] * w; } } E[i * 3] = r; E[i * 3 + 1] = g; E[i * 3 + 2] = b; } this.patch(E);
  }
  solve(L, { samples = 4, bounces = 7 } = {}) {
    const { D, B, S } = this, E = this.E, n = D.n, sky = SKY[0] * SKY[1], ps = this.passes.filter(Boolean); let up = [0, 0, 0]; for (let i = 0; i < sky; i++) { const d = skyDir(i), c = L.sky(d); for (let k = 0; k < 3; k++) { B[(n + i) * 3 + k] = c[k] * PI; up[k] += c[k] * d[2] * 2 * PI / sky; } } for (let k = 0; k < 3; k++) B[(n + sky) * 3 + k] = [.2, .23, .13][k] * (up[k] + L.sun[k] * Math.max(0, L.dir[2]));
    this.sunlight(L, samples); const out = () => { for (let c = 0, i = 0; c < D.box.length / 3; c++) for (let e = i + D.box[c * 3 + 1] * D.box[c * 3 + 2]; i < e; i++) for (let k = 0; k < 3; k++) B[i * 3 + k] = D.rgb[c * 3 + k] * (E[i * 3 + k] + S[i * 3 + k]) + D.glow[c * 3 + k] * PI; for (let i = 0; i < n; i++) if (D.twin[i] >= 0) for (let k = 0; k < 3; k++) { const j = D.twin[i] * 3 + k; B[i * 3 + k] += D.rgb[D.chart[i] * 3 + k] * D.pass[i] * (E[j] + S[j]); } };
    for (let b = 0; b < bounces; b++) { out(); this.gather([ps[b % ps.length]], E); } out(); const A = ps.filter((_, i) => !(i % 2)), Z = ps.filter((_, i) => i % 2); this.gather(A, E); this.err = null;
    if (Z.length) { const F = new Float32Array(n * 3), q = A.length / ps.length; this.gather(Z, F); this.err = new Float32Array(n); for (let i = 0; i < n; i++) { const j = i * 3; this.err[i] = Math.abs(E[j] + E[j + 1] + E[j + 2] - F[j] - F[j + 1] - F[j + 2]) / 2; for (let k = 0; k < 3; k++) E[j + k] = E[j + k] * q + F[j + k] * (1 - q); } } return E;
  }
  // Blur inside each grid until leftover noise is gone, but not across real changes of light. Two halves of the rays were added up apart:
  // where they disagree is noise, so neighbors that differ by more than that are left alone.
  smooth() {
    const { D } = this; let A = this.E, V = new Float32Array(D.n); const each = f => { for (let c = 0; c < D.box.length; c += 3) for (let y = 0, i = D.box[c]; y < D.box[c + 2]; y++) for (let x = 0; x < D.box[c + 1]; x++, i++) f(i, x, y, D.box[c + 1], D.box[c + 2]); };
    each((i, x, y, nx, ny) => { let s = 0, w = 0; if (this.err) for (let Y = Math.max(0, y - 3); Y <= Math.min(ny - 1, y + 3); Y++) for (let X = Math.max(0, x - 3); X <= Math.min(nx - 1, x + 3); X++) { s += this.err[i + (Y - y) * nx + X - x]; w++; } const l = A[i * 3] + A[i * 3 + 1] + A[i * 3 + 2]; V[i] = this.err ? s / w * 2.1 : l * .25; });
    [1, 2, 4].forEach((step, pass) => { const O = new Float32Array(A.length), damp = [2.2, 1.3, .8][pass]; each((i, x, y, nx, ny) => { const q = i * 3, l = A[q] + A[q + 1] + A[q + 2], lim = damp * V[i] + .02 * l + 1e-5; let W = 0, r = 0, g = 0, b = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const X = x + dx * step, Y = y + dy * step; if (X < 0 || Y < 0 || X >= nx || Y >= ny) continue; const j = (i + dy * step * nx + dx * step) * 3, e = (A[j] + A[j + 1] + A[j + 2] - l) / lim, w = Math.exp(-(dx * dx + dy * dy) * .3 - e * e); W += w; r += A[j] * w; g += A[j + 1] * w; b += A[j + 2] * w; } O[q] = r / W; O[q + 1] = g / W; O[q + 2] = b / W; }); A = O; }); return A;
  }
  picture() { // the grids as one half-float picture
    const { D, S } = this, E = this.smooth(), G = E.slice(); for (let i = 0; i < D.n; i++) if (D.twin[i] >= 0) for (let k = 0; k < 3; k++) { const j = D.twin[i] * 3 + k; E[i * 3 + k] += D.pass[i] * (G[j] + S[j]); } const img = new Uint16Array(D.width * D.height * 4), f = new Float32Array(1), u = new Uint32Array(f.buffer), half = v => { if (v < 6.2e-5) return 0; f[0] = Math.min(v, 60000); return (u[0] >>> 13) - 0x1c000; }; for (let i = 0; i < D.n; i++) { const o = D.px[i] * 4; for (let k = 0; k < 3; k++) img[o + k] = half(E[i * 3 + k]); img[o + 3] = 0x3c00; } return img;
  }
}
