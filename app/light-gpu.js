// The heavy steps of light-core.js on the graphics chip (WebGPU): the same rays and the same sums, many at a time, so a house can have more nodes. The rules live in light-core.js; change a step here and there together.
// Where the browser cannot do this, app/light.js uses the workers on the processor instead. This file is also the worker itself.
import {
  Solver,
  RAYS,
  SKY,
  WMAX,
  SUNS,
  LAMP,
  SPOTS,
  PROBE,
  TOUCH,
  daylight,
  NOWHERE,
  Rays,
  AIM,
  onePerPane,
  pull,
} from './light-core.js';
import { gather, sameNode, uncovered } from './light-patch.js';
import { SEEN, halves } from './light-air.js';
const v2 = a => `vec2f(${a.map(v => v.toFixed(6)).join()})`,
  v3 = a => `vec3f(${a.map(v => v.toFixed(6)).join()})`;
const CODE = `
// nodes: ok = 1 for a node that counts, + 2 where it already moved to a better spot, + 4 when a door has moved and all its rays must be traced again
struct Set { n: u32, start: u32, pass_: u32, np: u32, glass: u32, hasGlass: u32, first: u32, stride: u32, count: u32, samples: u32, far: u32, close: u32, a: vec4f, b: vec4f, c: vec4f, d: vec4f };
struct Box { lo: vec3f, a: u32, hi: vec3f, b: u32 }; // b = 0: children a and a + 1, else b triangles from a on
struct Tri { p: vec3f, first: u32, e1: vec3f, dims: u32, e2: vec3f, chart: u32, uv0: u32, uv1: u32, uv2: u32, pad: u32 }; // dims: nodes across, + front << 30, two-sided << 31
struct Node { p: vec3f, chart: u32, n: vec3f, ok: u32, u: vec3f, dims: u32, v: vec3f, xy: u32 };
struct Pane { o: vec3f, urge: f32, u: vec3f, a: f32, v: vec3f, b: f32, n: vec3f, c: f32 };
@group(0) @binding(0) var<uniform> S: Set;
@group(0) @binding(1) var<storage, read> boxes: array<Box>;
@group(0) @binding(2) var<storage, read> tris: array<Tri>;
@group(0) @binding(3) var<storage, read> nodes: array<Node>;
@group(0) @binding(4) var<storage, read> panes: array<Pane>;
@group(0) @binding(5) var<storage, read_write> rays: array<u32>;
@group(0) @binding(6) var<storage, read_write> res: array<f32>;
@group(0) @binding(7) var<storage, read_write> stat: array<u32>;
@group(0) @binding(8) var<storage, read> inA: array<f32>;
@group(0) @binding(9) var<storage, read> inB: array<f32>;
const PI = 3.14159265; const RAYS = ${RAYS}u; const LOST = 0x3fffffu; const TOUCH = ${TOUCH};
struct Hit { ok: bool, t: f32, tri: u32, u: f32, w: f32, det: f32 };
fn inBox(b: Box, o: vec3f, i: vec3f, most: f32) -> bool { let a = (b.lo - o) * i; let c = (b.hi - o) * i; let l = min(a, c); let h = max(a, c); let t0 = max(max(l.x, l.y), l.z); let t1 = min(min(h.x, h.y), h.z); return t1 >= max(t0, 0.) && t0 <= most; }
fn inv(d: vec3f) -> vec3f { return 1. / select(d, vec3f(1e-12), d == vec3f(0.)); }
fn meet(T: Tri, o: vec3f, d: vec3f) -> vec4f { let p = cross(d, T.e2); let det = dot(T.e1, p); if (abs(det) < 1e-12) { return vec4f(-1.); } let q = 1. / det; let s = o - T.p; let u = dot(s, p) * q; if (u < 0. || u > 1.) { return vec4f(-1.); } let r = cross(s, T.e1); let w = dot(d, r) * q; if (w < 0. || u + w > 1.) { return vec4f(-1.); } return vec4f(dot(T.e2, r) * q, u, w, det); }
fn kids(o: vec3f, d: vec3f, a: u32) -> bool { return dot(boxes[a].lo + boxes[a].hi - boxes[a + 1].lo - boxes[a + 1].hi, d) < 0.; }
// as Rays.cast in light-core.js: the nearest hit, any hit, how many hits
fn nearest(o: vec3f, d: vec3f) -> Hit {
  var H = Hit(false, 3000., 0u, 0., 0., 0.); var out = false; let i = inv(d); var stack: array<u32, 48>; var sp = 1u; stack[0] = 0u;
  while (sp > 0u) { sp--; let b = boxes[stack[sp]]; if (!inBox(b, o, i, H.t + TOUCH)) { continue; } if (b.b == 0u) { let near = kids(o, d, b.a); if (sp < 46u) { stack[sp] = b.a + u32(near); stack[sp + 1u] = b.a + u32(!near); sp += 2u; } continue; }
    for (var k = b.a; k < b.a + b.b; k++) { let T = tris[k]; let m = meet(T, o, d); if (m.x < 1e-5 || m.x >= H.t + TOUCH) { continue; } let back = (m.w > 0.) != ((T.dims & 0x40000000u) != 0u); if (back && (T.dims & 0x80000000u) != 0u) { continue; }
      var most = H.t; if (back != out) { most = select(H.t - TOUCH, H.t + TOUCH, back); } if (m.x >= most) { continue; } out = back; H = Hit(true, m.x, k, m.y, m.z, m.w); } }
  return H;
}
fn anyHit(o: vec3f, d: vec3f, most: f32) -> bool {
  let i = inv(d); var stack: array<u32, 48>; var sp = 1u; stack[0] = 0u;
  while (sp > 0u) { sp--; let b = boxes[stack[sp]]; if (!inBox(b, o, i, most)) { continue; } if (b.b == 0u) { let near = kids(o, d, b.a); if (sp < 46u) { stack[sp] = b.a + u32(near); stack[sp + 1u] = b.a + u32(!near); sp += 2u; } continue; }
    for (var k = b.a; k < b.a + b.b; k++) { let t = meet(tris[k], o, d).x; if (t >= 1e-5 && t < most) { return true; } } }
  return false;
}
fn glassOn(o: vec3f, d: vec3f, most: f32) -> u32 {
  if (S.hasGlass == 0u) { return 0u; } let i = inv(d); var stack: array<u32, 48>; var sp = 1u; stack[0] = S.glass; var n = 0u;
  while (sp > 0u) { sp--; let b = boxes[stack[sp]]; if (!inBox(b, o, i, most)) { continue; } if (b.b == 0u) { if (sp < 46u) { stack[sp] = b.a; stack[sp + 1u] = b.a + 1u; sp += 2u; } continue; }
    for (var k = b.a; k < b.a + b.b; k++) { let t = meet(tris[k], o, d).x; if (t >= 1e-5 && t < most) { n++; } } }
  return n;
}
fn dim(o: vec3f, d: vec3f, most: f32) -> f32 { return pow(.94, f32(glassOn(o, d, most))); }
fn skyBin(d: vec3f) -> u32 { var a = atan2(d.y, d.x) / (2. * PI); if (a < 0.) { a += 1.; } return min(${SKY[0] - 1}u, u32(a * ${SKY[0]}.)) + ${SKY[0]}u * min(${SKY[1] - 1}u, u32(d.z * ${SKY[1]}.)); }
fn at(x: u32) -> vec2f { return unpack2x16unorm(x) * 512.; }
fn front(T: Tri) -> bool { return (T.dims & 0x40000000u) != 0u; }

var<private> bad: f32; var<private> long: f32; var<private> met: bool;
// after a door has moved, inA holds S.far boxes: where its pieces were and where they are now. Only rays through one of them can hit something else than before
fn crosses(o: vec3f, d: vec3f) -> bool { let i = inv(d); for (var k = 0u; k < S.far; k++) { let q = k * 6u; let a = (vec3f(inA[q], inA[q + 1u], inA[q + 2u]) - o) * i; let c = (vec3f(inA[q + 3u], inA[q + 4u], inA[q + 5u]) - o) * i; let l = min(a, c); let h = max(a, c); if (min(min(h.x, h.y), h.z) >= max(max(max(l.x, l.y), l.z), 0.)) { return true; } } return false; }
fn trace(i: u32, P: vec3f, mode: u32) { // Tracer.run, one node. mode 0: all rays, 1: only look whether one crosses the boxes (met), 2: only the rays that do
  met = false;
  let N = nodes[i].n; let s = select(-1., 1., N.z >= 0.); let a = -1. / (s + N.z); let b = N.x * N.y * a; let ux = vec3f(1. + s * N.x * N.x * a, s * b, -s * N.x); let vx = vec3f(b, s + N.y * N.y * a, -N.y);
  var h = (i + 1u) * 2654435761u; h = (h ^ (h >> 15u)) * 2246822519u; let r1 = f32(h & 65535u) / 65536.; let r2 = f32(h >> 16u) / 65536.;
  var sel: array<u32, 10>; var pr: array<f32, 10>; var k = 0u; var sum = 0.;
  for (var p = 0u; p < S.np; p++) { let q = panes[p]; let c = q.o + (q.u + q.v) * .5 - P; let d2 = dot(c, c); let reach = (abs(dot(q.u, N)) + abs(dot(q.v, N))) * .5; let c1 = dot(c, N) + reach; if (c1 <= .01) { continue; } let A = length(q.u) * length(q.v); let d = sqrt(d2) + 1e-6; let c2 = abs(dot(c, q.n)) / d; let f = q.urge * A * min(1., c1 / d) * (c2 + .05) / (d2 + A * .3) / PI; if (f < .0015) { continue; }
    var j = 0u; if (k < 10u) { j = k; k++; } else { for (var m = 1u; m < 10u; m++) { if (pr[m] < pr[j]) { j = m; } } if (pr[j] >= f) { continue; } sum -= pr[j]; } sel[j] = p; pr[j] = f; sum += f; }
  let np2 = select(0u, 18u, k > 0u && sum > .002); let nc = RAYS - np2; let al = f32(np2) / f32(RAYS); var back = 0.; var close = 0.; long = 0.; let o = (S.pass_ * S.n + i) * RAYS;
  for (var r = 0u; r < RAYS; r++) {
    var d: vec3f; var cs: f32;
    if (r < nc) { let j = f32(S.pass_ * nc + r + 1u); let e1 = fract(r1 + fract(j * .7548776662)); let e2 = fract(r2 + fract(j * .5698402910)); let rr = sqrt(e1); let f = 2. * PI * e2; cs = sqrt(1. - e1); d = ux * (rr * cos(f)) + vx * (rr * sin(f)) + N * cs; }
    else { let j = f32(S.pass_ * np2 + r - nc + 1u); let e1 = fract(r1 + fract(j * .7548776662)); let e2 = fract(r2 + fract(j * .5698402910)); var e3 = fract(r1 + r2 + fract(j * .6180339887)) * sum; var m = 0u; while (m + 1u < k && e3 >= pr[m]) { e3 -= pr[m]; m++; } let q = panes[sel[m]]; d = normalize(q.o + q.u * e1 + q.v * e2 - P); cs = dot(d, N); if (cs <= 1e-4) { rays[o + r] = LOST; continue; } }
    if (mode > 0u) { if (!crosses(P, d)) { continue; } if (mode == 1u) { met = true; return; } }
    var W = 1.; if (np2 > 0u) { var pp = 0.; for (var m = 0u; m < k; m++) { let q = panes[sel[m]]; let cn = dot(d, q.n); if (abs(cn) < 1e-5) { continue; } let oo = q.o - P; let t = dot(oo, q.n) / cn; if (t <= 0.) { continue; } let hh = d * t - oo; let uu = dot(q.u, q.u); let vv = dot(q.v, q.v); let a1 = dot(hh, q.u) / uu; let a2 = dot(hh, q.v) / vv; if (a1 < 0. || a1 > 1. || a2 < 0. || a2 > 1.) { continue; } pp += pr[m] / sum * t * t / (abs(cn) * sqrt(uu) * sqrt(vv)); } let pc = cs / PI; W = pc / ((1. - al) * pc + al * pp); }
    let H = nearest(P, d); if (r < nc) { if (H.t < .25) { close += 1.; } else if (H.t > 2.5) { long += 1.; } }
    var id: u32; if (H.ok) { let T = tris[H.tri]; if ((H.det > 0.) != front(T)) { if (r < nc) { back += 1.; } id = LOST; } else { let g = at(T.uv0) * (1. - H.u - H.w) + at(T.uv1) * H.u + at(T.uv2) * H.w; id = T.first + u32(g.x + .5) + (T.dims & 0xffffu) * u32(g.y + .5); } } else if (d.z > 0.) { id = S.n + skyBin(d); } else { id = S.n + ${SKY[0] * SKY[1]}u; }
    var through = 0u; if (id != LOST) { through = min(3u, glassOn(P, d, H.t)); } rays[o + r] = id | (min(255u, u32(W / ${WMAX} * 255. + fract(r1 + f32(r) * .6180339887))) << 22u) | (through << 30u);
  }
  long /= f32(nc); bad = back / f32(nc) * 254.; if (close > f32(nc) * .8) { bad = max(100., bad); }
}
const SPOTS = array<vec2f, ${SPOTS.length}>(${SPOTS.map(s => v2(s || [0, 0])).join()}); const PROBE = array<vec3f, ${PROBE.length}>(${PROBE.map(v3).join()});
fn better(i: u32) -> u32 { // Tracer.better
  let D = nodes[i]; let n = D.n; let u = normalize(select(cross(n, vec3f(0., 0., 1.)), cross(n, vec3f(1., 0., 0.)), abs(n.z) > .9)); let v = cross(n, u);
  for (var s = 1u; s < ${SPOTS.length}u; s++) { let m = D.u * SPOTS[s].x + D.v * SPOTS[s].y; if (length(m) < .02) { continue; } let p = D.p + m; let H = nearest(p, -n); if (!H.ok || H.t >= .05 || tris[H.tri].chart != D.chart) { continue; }
    var back = 0u; var close = 0u; for (var k = 0u; k < ${PROBE.length}u; k++) { let c = PROBE[k]; let G = nearest(p, u * c.x + v * c.y + n * c.z); if (G.ok) { if (G.t < .25) { close++; } if ((G.det > 0.) != front(tris[G.tri])) { back++; } } } if (back < 2u && close < 12u) { return s; } }
  return 0u;
}
@compute @workgroup_size(64) fn rayWork(@builtin(global_invocation_id) g: vec3u) {
  let i = S.start + g.x; if (i >= S.n || g.x >= S.count) { return; } if (nodes[i].ok == 0u) { if (S.pass_ == 0u) { stat[i] = 255u; } return; } let P = nodes[i].p; let again = S.far > 0u && (nodes[i].ok & 4u) == 0u; if (S.pass_ > 0u) { trace(i, P, select(0u, 2u, again)); return; } if (again) { trace(i, P, 1u); if (!met) { return; } } trace(i, P, 0u);
  var s = 0u; if (bad >= 40. && (nodes[i].ok & 2u) == 0u) { s = better(i); if (s > 0u) { trace(i, nodes[i].p + nodes[i].u * SPOTS[s].x + nodes[i].v * SPOTS[s].y, 0u); } } stat[i] = u32(select(bad, long * 80., bad < 90.)) | (s << 8u);
}
const SUNS = array<vec2f, ${SUNS.length}>(${SUNS.map(v2).join()});
@compute @workgroup_size(64) fn sunWork(@builtin(global_invocation_id) g: vec3u) {
  let i = S.start + g.x; if (i >= S.n || g.x >= S.count) { return; } let D = nodes[i]; let l = S.a.xyz; let c = dot(D.n, l); res[i] = 0.; if (D.ok == 0u || c <= 0.) { return; }
  var v = 0.; for (var s = 0u; s < S.samples; s++) { let p = D.p + D.u * SUNS[s].x + D.v * SUNS[s].y; if (!anyHit(p, l, 3000.)) { v += dim(p, l, 3000.); } } res[i] = c * v / f32(S.samples);
}
// can something in the boxes stand between this node, all of its cell, and any part of a lamp of radius R?
fn between(i: u32, c: vec3f, R: f32) -> bool { let D = nodes[i]; let o = D.p; let d = c - o; let m = vec3f(R + length(D.u) + length(D.v) + .05); let v = inv(d); for (var k = 0u; k < S.far; k++) { let q = k * 6u; let a = (vec3f(inA[q], inA[q + 1u], inA[q + 2u]) - m - o) * v; let b = (vec3f(inA[q + 3u], inA[q + 4u], inA[q + 5u]) + m - o) * v; let l = min(a, b); let h = max(a, b); if (min(min(h.x, h.y), min(h.z, 1.)) >= max(max(max(l.x, l.y), l.z), 0.)) { return true; } } return false; }
@compute @workgroup_size(64) fn lampWork(@builtin(global_invocation_id) g: vec3u) { // Solver.lampTo; a: middle, r; b: h; c: direction, 1 if there is one; d: cone
  let i = S.start + g.x; if (i >= S.n || g.x >= S.count) { return; } let D = nodes[i]; res[i] = 0.; if (D.ok == 0u) { return; } let r = S.a.w; let h = S.b.x; if (S.far > 0u && (D.ok & 4u) == 0u && !between(i, S.a.xyz, max(r, h))) { res[i] = -1.; return; } /* a door has moved, but not here: as it was */ let wide = max(length(D.u), length(D.v)); let gap = length(S.a.xyz - D.p); let near = wide > .15 && gap < 5. * wide; let M = select(1u, 25u, near); var sum = 0.; var used = 0.;
  for (var c = 0u; c < M; c++) {
    var e = vec2f(0.); if (near) { e = (vec2f(f32(c % 5u), f32(c / 5u)) - 2.) / 5.; } let m = D.u * e.x + D.v * e.y; let p = D.p + m; let ml = length(m); if (ml > 1e-6 && anyHit(D.p, m / ml, ml)) { continue; } used += 1.;
    let t = S.a.xyz - p; let d2 = dot(t, t); let d = sqrt(d2); if (dot(t, D.n) < -r) { continue; } var cone = 1.; if (S.c.w > 0.) { let q = clamp((-dot(t, S.c.xyz) / d - S.d.x) / (S.d.y - S.d.x), 0., 1.); cone = q * q * (3. - 2. * q); if (cone == 0.) { continue; } }
    let A = PI * r * sqrt((r * r * t.z * t.z + h * h * dot(t.xy, t.xy)) / d2); if (A / d2 < 2e-5) { continue; } let R = vec3f(r, r, h); let a = t / R; let al = length(a); let w = a / al; let u = normalize(select(cross(w, vec3f(0., 0., 1.)), cross(w, vec3f(1., 0., 0.)), abs(w.z) > .9)); let v = cross(w, u); let turn = fract(fract(f32(i & 8191u) * .7548776662) + f32(c) * .4665143) * 2. * PI; var s = 0.; let K = select(32u, 12u, near);
    for (var k = 0u; k < K; k++) { let q = sqrt((f32(k) + .5) / f32(K)) * .97; let f = f32(k) * 2.399963 + turn; let X = normalize(t + (u * (q * cos(f)) + v * (q * sin(f))) * R); let cs = dot(X, D.n); if (cs <= 0.) { continue; } let E = X / R; let aa = dot(E, E); let bb = dot(E, a); let far = (bb - sqrt(max(0., bb * bb - aa * (al * al - 1.)))) / aa - .012; if (far <= 0.) { s += cs; continue; } if (anyHit(p, X, far)) { continue; } s += cs * dim(p, X, far); }
    sum += cone * s / f32(K) * A / d2;
  }
  if (used > 0.) { res[i] = sum / used; }
}
@compute @workgroup_size(64) fn paneWork(@builtin(global_invocation_id) g: vec3u) { // Solver.paneTo; inA: patches of 11 numbers, the far ones first; a: middle, reach
  let i = S.start + g.x; if (i >= S.n || g.x >= S.count) { return; } let D = nodes[i]; var F = vec3f(0.); if (D.ok > 0u) { var k = 0u; var e = S.far; if (length(D.p - S.a.xyz) < S.a.w) { k = S.far; e = S.far + S.close; }
    for (; k < e; k++) { let o = k * 11u; let t = vec3f(inA[o], inA[o + 1u], inA[o + 2u]) - D.p; let d2 = dot(t, t); let d = max(sqrt(d2), 1e-6); let l = t / d; let a = dot(l, D.n); let b = -dot(l, vec3f(inA[o + 3u], inA[o + 4u], inA[o + 5u])); if (a <= 0. || b <= 0.) { continue; } let q = a * b / (PI * d2 + inA[o + 9u]); if (q * inA[o + 10u] < 1.5e-5) { continue; } if (d > .03 && anyHit(D.p, l, d - .02)) { continue; } F += vec3f(inA[o + 6u], inA[o + 7u], inA[o + 8u]) * (q * dim(D.p, l, d)); } }
  res[i * 3u] = F.x; res[i * 3u + 1u] = F.y; res[i * 3u + 2u] = F.z;
}
@compute @workgroup_size(64) fn sumWork(@builtin(global_invocation_id) g: vec3u) { // Solver.gatherTo; inA: what every node and patch of sky sends out
  let i = S.start + g.x; if (i >= S.n || g.x >= S.count) { return; } var F = vec3f(0.); if (nodes[i].ok > 0u) { for (var p = 0u; p < S.samples; p++) { let o = ((S.first + p * S.stride) * S.n + i) * RAYS; for (var r = 0u; r < RAYS; r++) { let h = rays[o + r]; let j = (h & LOST) * 3u; if (j == LOST * 3u) { continue; } var w = f32((h >> 22u) & 255u); switch (h >> 30u) { case 1u: { w *= .94; } case 2u: { w *= .8836; } case 3u: { w *= .830584; } default: {} } F += vec3f(inA[j], inA[j + 1u], inA[j + 2u]) * w; } } F *= ${WMAX} / 255. / f32(S.samples * RAYS); }
  res[i * 3u] = F.x; res[i * 3u + 1u] = F.y; res[i * 3u + 2u] = F.z;
}
@compute @workgroup_size(64) fn blurWork(@builtin(global_invocation_id) g: vec3u) { // Solver.blurTo; inA: the light, inB: how much of it may be noise
  let i = S.start + g.x; if (i >= S.n || g.x >= S.count) { return; } let D = nodes[i]; let q = i * 3u; let A = vec3f(inA[q], inA[q + 1u], inA[q + 2u]); var F = vec3f(0.);
  if (D.ok > 0u) { F = A; let nx = i32(D.dims & 0xffffu); let ny = i32(D.dims >> 16u); let x = i32(D.xy & 0xffffu); let y = i32(D.xy >> 16u); let fine = nx > 20 && ny > 20 && length(D.u) < .45; let st = i32(1u << S.pass_);
    if (S.pass_ < 3u || fine) { let l = A.x + A.y + A.z; let lim = select(1., 2.5, fine) * (S.a.x * inB[i] + .02 * l) + 1e-5; var W = 0.; var s = vec2f(0.); var xx = 0.; var xy = 0.; var yy = 0.; var C = vec3f(0.); var CX = vec3f(0.); var CY = vec3f(0.);
      for (var dy = -2; dy <= 2; dy++) { for (var dx = -2; dx <= 2; dx++) { let X = x + dx * st; let Y = y + dy * st; if (X < 0 || Y < 0 || X >= nx || Y >= ny) { continue; } let j = u32(i32(i) + dy * st * nx + dx * st); if (nodes[j].ok == 0u) { continue; } let B = vec3f(inA[j * 3u], inA[j * 3u + 1u], inA[j * 3u + 2u]); let e = (B.x + B.y + B.z - l) / lim; let fx = f32(dx); let fy = f32(dy); let w = exp(-(fx * fx + fy * fy) * .3 - e * e); W += w; s += vec2f(fx, fy) * w; xx += w * fx * fx; xy += w * fx * fy; yy += w * fy * fy; C += B * w; CX += B * w * fx; CY += B * w * fy; } }
      let det = xx * yy - xy * xy; var a = 0.; var b = 0.; if (det > 1e-4 * W * W) { a = (s.x * yy - s.y * xy) / det; b = (s.y * xx - s.x * xy) / det; } else if (xx > .01 * W) { a = s.x / xx; } else if (yy > .01 * W) { b = s.y / yy; }
      let T = W - a * s.x - b * s.y; if (T > .02 * W) { F = max(vec3f(0.), (C - CX * a - CY * b) / T); } } }
  res[q] = F.x; res[q + 1u] = F.y; res[q + 2u] = F.z;
}`;
const USES = {
  rayWork: [0, 1, 2, 3, 4, 5, 7, 8],
  sunWork: [0, 1, 2, 3, 6],
  lampWork: [0, 1, 2, 3, 6, 8],
  paneWork: [0, 1, 2, 3, 6, 8],
  sumWork: [0, 3, 5, 6, 8],
  blurWork: [0, 3, 6, 8, 9],
};

export class Chip {
  /** @type {any} */
  d;
  /** @type {any} */
  pipes;
  // the device and its programs; kept from one edit to the next
  static async open(found) {
    // found(name): there is a chip; its programs still have to be translated, which can take long the first time, above all on Windows
    // Chrome on Windows picks the weaker chip of a laptop by itself, whatever is asked for here
    /** @type {any} */
    const a = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
    if (!a || a.isFallbackAdapter || a.info?.isFallbackAdapter) return null;
    const m = Math.min(a.limits.maxStorageBufferBindingSize, a.limits.maxBufferSize);
    const I = a.info || {},
      name =
        [I.description || I.device, I.vendor, I.architecture].filter(Boolean).join(', ') ||
        'unnamed';
    if (m < 4e8) throw new Error(`the graphics chip (${name}) allows too little memory at once`);
    found?.(name);
    const c = new Chip(),
      d = (c.d = await a.requestDevice({
        requiredLimits: { maxStorageBufferBindingSize: m, maxBufferSize: m },
      })),
      module = d.createShaderModule({ code: CODE });
    c.pipes = Object.fromEntries(
      await Promise.all(
        Object.keys(USES).map(async k => [
          k,
          await d.createComputePipelineAsync({
            layout: 'auto',
            compute: { module, entryPoint: k },
          }),
        ]),
      ),
    );
    return c;
  }
}
const G = globalThis;
const FEW = 4, // passes that tell how a door will change the light
  HALT = { message: 'something else is wanted' };
const NOWHERE_NEAR = [1e7, 1e7, 1e7, 1e7, 1e7, 1e7];
export class ChipSolver extends Solver {
  /** @type {(() => boolean) | undefined} */
  halt;
  constructor(D, chip, passes) {
    super(D);
    this.chip = chip;
    this.rate = {};
    const d = chip.d,
      n = D.n,
      U = G.GPUBufferUsage,
      mk = (size, usage) => d.createBuffer({ size: Math.max(256, Math.ceil(size / 4) * 4), usage }),
      st = U.STORAGE | U.COPY_DST,
      load = a => {
        const b = mk(a.byteLength, st);
        d.queue.writeBuffer(b, 0, a);
        return b;
      };
    const { boxes, tris, glass } = this.scene(),
      np = D.portal.length / 12,
      pf = this.panes();
    this.fix = { n, np, glass, hasGlass: this.glass.n ? 1 : 0 };
    this.nodeData = new ArrayBuffer(n * 64);
    this.buf = {
      0: mk(112, U.UNIFORM | U.COPY_DST),
      1: load(boxes),
      2: load(tris),
      3: mk(n * 64, st),
      4: load(pf),
      5: mk(n * RAYS * 4 * passes, U.STORAGE | U.COPY_SRC),
      6: mk(n * 12, U.STORAGE | U.COPY_SRC),
      7: mk(n * 4, U.STORAGE | U.COPY_SRC | U.COPY_DST),
      8: mk((n + SKY[0] * SKY[1] + 1) * 12, st),
      9: mk(n * 4, st),
    };
    this.back = mk(n * 12, U.COPY_DST | U.MAP_READ);
    this.sendNodes(false);
    this.home = D.P.slice();
    this.aim = { portal: D.portal, urge: D.urge };
    this.aimed = []; // which aim each pass has
    this.paneRoom = Math.max(256, pf.byteLength);
    this.rest = new Map();
    this.dirt = [];
    this.todo = [];
    this.force = new Uint8Array(n);
    this.spans = new Map(); // where the triangles of each part stand, solid and glass; parts keep their number when others come and go
    for (let p = 0; p < D.from.length / 2 - 1; p++)
      this.spans.set(
        p,
        [0, 1].map(g => [D.from[p * 2 + g], D.from[p * 2 + 2 + g]]),
      );
    this.bind();
  }
  bind() {
    const d = this.chip.d;
    this.sets = Object.fromEntries(
      Object.entries(USES).map(([k, l]) => [
        k,
        d.createBindGroup({
          layout: this.chip.pipes[k].getBindGroupLayout(0),
          entries: l.map(b => ({ binding: b, resource: { buffer: this.buf[b] } })),
        }),
      ]),
    );
  }
  panes() {
    const { portal, urge } = this.D,
      np = portal.length / 12,
      pf = new Float32Array(Math.max(1, np) * 16);
    for (let p = 0; p < np; p++)
      for (let k = 0; k < 4; k++) {
        pf.set(portal.subarray(p * 12 + k * 3, p * 12 + k * 3 + 3), p * 16 + k * 4);
        if (!k) pf[p * 16 + 3] = urge[p];
      }
    return pf;
  }
  // Panes have come or gone. Where the rays are aimed only decides how little grain there is, not how bright it gets. So each pass keeps the aim it was traced with (`aimed`), and the light settles with that; when nothing else is left to do, `refine` traces the nodes that look at other panes now. A pane that is nearly as it was keeps its old aim, and all keep their number: a node's rays depend on the order
  retarget() {
    const { D, aim } = this,
      want = onePerPane(D.aims),
      n = aim.portal.length / 12,
      free = new Set(Array.from({ length: n }, (_, p) => p)),
      same = (p, { at, urge }) => {
        const o = aim.portal.subarray(p * 12, p * 12 + 12),
          dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
          u = at.slice(3, 6),
          v = at.slice(6, 9),
          N = at.slice(9);
        if (aim.urge[p] !== urge || Math.abs(dot(o.slice(9), N)) < 0.995) return false;
        const r = [0, 1, 2, 3].map(k =>
          [0, 1, 2].map(c => o[c] + (k & 1 ? o[3 + c] : 0) + (k & 2 ? o[6 + c] : 0) - at[c]),
        );
        if (r.some(q => Math.abs(dot(q, N)) > 0.2)) return false;
        const span = w => {
            const t = r.map(q => dot(q, w) / dot(w, w));
            return [Math.min(...t), Math.max(...t)];
          },
          [a, b] = [span(u), span(v)],
          over = (/** @type {number[]} */ [x, y]) => Math.max(0, Math.min(1, y) - Math.max(0, x)),
          both = over(a) * over(b);
        return both / (1 + (a[1] - a[0]) * (b[1] - b[0]) - both) > 0.7;
      },
      news = [];
    for (const a of want) {
      const p = [...free].find(p => aim.urge[p] && same(p, a));
      if (p === undefined) news.push(a);
      else free.delete(p);
    }
    if (!news.length && ![...free].some(p => aim.urge[p])) return;
    const empty = [...free],
      more = Math.max(0, news.length - empty.length),
      portal = new Float32Array((n + more) * 12),
      urge = new Float32Array(n + more);
    portal.set(aim.portal);
    urge.set(aim.urge);
    for (const p of free) urge[p] = 0;
    news.forEach((a, i) => {
      const p = empty[i] ?? n + i - empty.length;
      portal.set(a.at, p * 12);
      urge[p] = a.urge;
    });
    const to = { portal, urge };
    this.aim = this.aimed.find(a => a && !this.apart(a, to).length) || to; /* flipped back */
  }
  // where two aims differ: [pane, urge]
  apart(a, b) {
    const out = [],
      pane = (s, p) => s.portal.slice(p * 12, p * 12 + 12);
    for (let p = 0; p < Math.max(a.urge.length, b.urge.length); p++) {
      const [u, v] = [a.urge[p] || 0, b.urge[p] || 0],
        [q, r] = [pane(a, p), pane(b, p)];
      if (u === v && (!u || q.every((x, k) => Math.abs(x - r[k]) < 1e-4))) continue;
      if (u) out.push([q, u]);
      if (v) out.push([r, v]);
    }
    return out;
  }
  // the panes that the rays of this pass go to
  use(a) {
    const { D } = this;
    if (D.portal === a.portal) return;
    D.portal = a.portal;
    D.urge = a.urge;
    const size = Math.max(256, a.urge.length * 64);
    if (size > this.paneRoom) {
      this.buf[4].destroy();
      this.paneRoom = size * 2;
      this.buf[4] = this.chip.d.createBuffer({
        size: this.paneRoom,
        usage: G.GPUBufferUsage.STORAGE | G.GPUBufferUsage.COPY_DST,
      });
      this.bind();
    }
    this.put(4, this.panes());
    this.fix.np = a.urge.length;
  }
  // the next pass with an old aim; false when there is none. Not the first pass, which also judges where nodes stand
  async refine() {
    const { D } = this,
      pass = this.aimed.findIndex((a, p) => p && a !== this.aim);
    if (pass < 0) return false;
    const look = this.apart(this.aimed[pass], this.aim),
      f = new Uint32Array(this.nodeData),
      on = [];
    for (let i = 0; i < D.n; i++)
      if (
        f[i * 16 + 7] &&
        !(f[i * 16 + 7] & 4) &&
        look.some(([q, u]) => pull(D.P, D.N, i * 3, q, 0, u) > AIM * 0.98)
      )
        on.push(i);
    for (const i of on) f[i * 16 + 7] |= 4;
    this.put(3, this.nodeData);
    this.use(this.aim);
    this.put(8, Float32Array.from(NOWHERE_NEAR));
    await this.go('rayWork', { pass, far: 1 });
    this.aimed[pass] = this.aim;
    for (const i of on) f[i * 16 + 7] &= ~4;
    this.put(3, this.nodeData);
    return true;
  }
  free() {
    this.gone = true;
    for (const b of [...Object.values(this.buf), this.back, this.side]) b?.destroy();
    this.side = null;
  }
  // the rays of the first passes once more, to try something out on
  copyRays(k) {
    const d = this.chip.d,
      size = this.D.n * RAYS * 4 * k;
    this.side ||= d.createBuffer({
      size,
      usage: G.GPUBufferUsage.STORAGE | G.GPUBufferUsage.COPY_DST,
    });
    const c = d.createCommandEncoder();
    c.copyBufferToBuffer(this.buf[5], 0, this.side, 0, size);
    d.queue.submit([c.finish()]);
    return this.side;
  }
  // on with the copy (`foresee`); off again
  branch(k) {
    this.copyRays(k);
    this.main = this.buf[5];
    this.buf[5] = this.side;
    this.bind();
  }
  rejoin() {
    if (!this.main) return;
    this.buf[5] = this.main;
    this.main = null;
    this.bind();
  }
  // How the light would be with a door the other way round, and back to how things are. Both are summed up from the same few passes: what grain they have is the same in both and drops out of the difference, which is all that is kept. moves, back: as for `shift`. Gives up when `halt` says that something else is wanted
  async foresee({ moves, back, was = this.on, on, tell }, L) {
    const { D } = this,
      n = D.n,
      held = { ...this },
      copies = ['E', 'S', 'Q', 'force'].map(k => [k, this[k].slice()]),
      spots = [D.P.slice(), D.spot.slice()];
    let moved = false,
      B = null;
    this.passes = this.passes.slice(0, FEW);
    this.dirt = [];
    try {
      tell?.(0);
      if (!this.plain) {
        this.on = was;
        await this.solve(L);
        this.plain = await this.picture();
        this.E.set(copies[0][1]);
      }
      held.plain = this.plain;
      held.lit = this.lit;
      held.glowed = this.glowed;
      this.branch(FEW);
      moved = true;
      this.shift(moves);
      while (this.todo.length) {
        await this.redo(this.todo.shift());
        tell?.((FEW - this.todo.length) / (FEW + 1));
      }
      this.on = on;
      await this.solve(L);
      B = await this.picture();
    } catch (e) {
      if (e !== HALT) throw e;
    } finally {
      const { gone, buf, aim, paneRoom, fix, sets, side, rate } = this;
      if (gone) this.main?.destroy();
      else {
        this.rejoin();
        if (moved) this.shift(back);
        Object.assign(this, held, { buf, aim, paneRoom, fix, sets: this.sets, side, rate });
        this.main = null;
        for (const [k, v] of copies) this[k].set(v);
        D.P.set(spots[0]);
        D.spot.set(spots[1]);
        this.sendNodes(true);
        // nodes that a later door does not touch keep what stands there: left as tried out, the edge of a door turned black when another one moved
        this.put(7, this.seen);
      }
    }
    if (!B || this.gone) return null;
    const A = this.plain,
      H = halves(),
      seen = [];
    for (let i = 0; i < n; i++) {
      const o = D.px[i] * 4;
      if (D.px[i] === NOWHERE) continue;
      let other = false;
      for (let k = 0; k < 3; k++)
        if (Math.abs(A[o + k] - B[o + k]) > SEEN && Math.max(H[A[o + k]], H[B[o + k]]) > 1e-3)
          other = true;
      if (other) seen.push(D.px[i]);
    }
    const idx = Uint32Array.from(seen),
      pick = I => {
        const t = new Uint16Array(idx.length * 3);
        idx.forEach((p, i) => t.set(I.subarray(p * 4, p * 4 + 3), i * 3));
        return t;
      };
    return { idx, a: pick(A), b: pick(B) };
  }
  // A second solver beside this one, with the first few passes: whatever is done to it, this one stays as it is. It borrows the buffers that are written anew for every step
  twin() {
    const T = Object.create(Object.getPrototypeOf(this)),
      own = new Map(),
      not = new Set(['chip', 'buf', 'back', 'side', 'main', 'sets', 'halt', 'gone', 'plain']),
      flat = new Set(['lit', 'old', 'glowed']), // what each lamp gives is never changed, only replaced
      copy = v => {
        if (!v || typeof v !== 'object') return v;
        if (own.has(v)) return own.get(v);
        let o;
        if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer)
          own.set(v, (o = /** @type {any} */ (v).slice(0)));
        else if (Array.isArray(v)) {
          own.set(v, (o = []));
          v.forEach((x, i) => (o[i] = copy(x)));
        } else if (v instanceof Map) {
          own.set(v, (o = new Map()));
          for (const [k, x] of v) o.set(k, copy(x));
        } else {
          own.set(v, (o = Object.create(Object.getPrototypeOf(v))));
          for (const [k, x] of Object.entries(v)) o[k] = copy(x);
        }
        return o;
      };
    for (const [k, v] of Object.entries(this))
      if (!not.has(k))
        T[k] = !flat.has(k) ? copy(v) : Array.isArray(v) ? v.slice() : v && new Map(v);
    T.chip = this.chip;
    T.back = this.back;
    T.halt = () => this.halt?.();
    Object.defineProperty(T, 'gone', { get: () => this.gone });
    const U = G.GPUBufferUsage,
      mk = (size, more = 0) =>
        this.chip.d.createBuffer({
          size: Math.max(256, size),
          usage: U.STORAGE | U.COPY_DST | more,
        });
    T.buf = {
      ...this.buf,
      3: mk(this.D.n * 64),
      4: mk(this.paneRoom),
      5: this.copyRays(FEW),
      7: mk(this.D.n * 4, U.COPY_SRC),
    };
    T.borrows = true; // its scene, buffers 1 and 2, until `alter` makes its own
    T.passes = T.passes.slice(0, FEW);
    T.aimed = T.aimed.slice(0, FEW);
    T.dirt = [];
    T.bind();
    T.put(4, T.panes());
    T.put(7, T.seen);
    T.sendNodes(true);
    return T;
  }
  // The light as it is and as it would be after an edit (`patch`, as for `alter`), both from the first few passes as in `foresee`; null when something else is wanted
  async attempt({ patch, was = this.on, on, tell }, L) {
    const T = this.twin();
    try {
      T.on = was;
      const A = await T.light(L);
      this.lit = T.lit;
      this.glowed = T.glowed;
      tell?.(0.3);
      T.alter(patch);
      while (T.todo.length) {
        await T.redo(T.todo.shift());
        tell?.(0.3 + (0.5 * (FEW - T.todo.length)) / FEW);
      }
      T.on = on;
      return { A, B: await T.light(L) };
    } catch (e) {
      if (e !== HALT) throw e;
      return null;
    } finally {
      for (const k of T.borrows ? [3, 4, 7] : [1, 2, 3, 4, 7]) T.buf[k].destroy();
    }
  }
  async light(L) {
    await this.solve(L);
    return this.picture();
  }
  scene() {
    // both trees of boxes one after the other, with their triangles in the order of the boxes
    const { D } = this,
      S = D.solid,
      R = [this.solid, this.glass],
      size = R.map(r => (r.n ? r.used : 0)),
      boxes = new ArrayBuffer(Math.max(1, size[0] + size[1]) * 32),
      tris = new ArrayBuffer(Math.max(1, R[0].n + R[1].n) * 64),
      bf = new Float32Array(boxes),
      bu = new Uint32Array(boxes),
      tf = new Float32Array(tris),
      tu = new Uint32Array(tris);
    let b0 = 0,
      t0 = 0;
    R.forEach((r, g) => {
      for (let i = 0; i < size[g]; i++) {
        const o = (b0 + i) * 8,
          leaf = r.A[i * 2 + 1];
        for (let k = 0; k < 3; k++) {
          bf[o + k] = r.B[i * 6 + k];
          bf[o + 4 + k] = r.B[i * 6 + 3 + k];
        }
        bu[o + 3] = r.A[i * 2] + (leaf ? t0 : b0);
        bu[o + 7] = leaf;
      }
      for (let i = 0; i < r.n; i++) this.triangle(g, i, tf, tu, (t0 + i) * 16);
      b0 += size[g];
      t0 += r.n;
    });
    this.boxData = boxes;
    return { boxes, tris, glass: size[0] };
  }
  triangle(g, i, tf, tu, o) {
    const { D } = this,
      S = D.solid,
      r = g ? this.glass : this.solid,
      T = r.ord[i],
      pack = (a, b) =>
        (Math.round(clamp01(a / 512) * 65535) | (Math.round(clamp01(b / 512) * 65535) << 16)) >>> 0;
    for (let e = 0; e < 3; e++)
      for (let k = 0; k < 3; k++) tf[o + e * 4 + k] = r.E[i * 9 + e * 3 + k];
    if (g) return;
    const c = S.chart[T];
    tu[o + 3] = D.box[c * 3];
    tu[o + 7] = (D.box[c * 3 + 1] | (S.front[T] ? 1 << 30 : 0) | (S.two[T] ? 1 << 31 : 0)) >>> 0;
    tu[o + 11] = c;
    for (let k = 0; k < 3; k++) tu[o + 12 + k] = pack(S.uv[T * 6 + k * 2], S.uv[T * 6 + k * 2 + 1]);
  }
  // Pieces of a door have moved and nothing else has changed. The grids stay as they are and go along with the pieces; then only rays through where those were or are now get traced again (`redo`), instead of the whole house.
  // moves: [{ part, door, ang, piv }] or [{ part, door, by }], each counted from where the piece was when the grids were laid out
  shift(moves) {
    const { D } = this,
      S = D.solid,
      bounds = new Map(),
      stir = [[], []],
      grow = (k, v, a, b) => {
        const o = bounds.get(k) || bounds.set(k, [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]).get(k);
        for (let i = a; i < b; i++) {
          const c = i % 3;
          if (v[i] - 0.02 < o[c]) o[c] = v[i] - 0.02;
          if (v[i] + 0.02 > o[c + 3]) o[c + 3] = v[i] + 0.02;
        }
      },
      sets = [S.v, D.glass];
    for (const { part, door, ang, piv, by } of moves) {
      const span = this.spans.get(part).map(s => s.map(t => t * 9));
      let r = this.rest.get(part);
      if (!r) {
        const nodes = [];
        for (let c = 0; c < D.part.length; c++)
          if (D.part[c] === part)
            nodes.push([
              D.box[c * 3] * 3,
              (D.box[c * 3] + D.box[c * 3 + 1] * D.box[c * 3 + 2]) * 3,
            ]);
        this.rest.set(
          part,
          (r = {
            v: sets.map((v, g) => v.slice(...span[g])),
            nodes: nodes.map(([a, b]) => ({
              a,
              b,
              l: [this.home, D.N, D.U, D.V].map(s => s.slice(a, b)),
            })),
          }),
        );
      }
      const cs = Math.cos(ang || 0),
        sn = Math.sin(ang || 0),
        put = (to, at, from, place) => {
          for (let i = 0; i < from.length; i += 3) {
            let x = from[i],
              y = from[i + 1];
            if (ang !== undefined) {
              const p = place ? piv : [0, 0],
                X = x - p[0],
                Y = y - p[1];
              x = p[0] + X * cs - Y * sn;
              y = p[1] + X * sn + Y * cs;
            } else if (place) {
              x += by[0];
              y += by[1];
            }
            to[at + i] = x;
            to[at + i + 1] = y;
            to[at + i + 2] = from[i + 2];
          }
        };
      sets.forEach((v, g) => {
        const [a, b] = span[g];
        if (a === b) return;
        grow(`${door} was`, v, a, b);
        put(v, a, r.v[g], true);
        grow(`${door} is`, v, a, b);
        for (let t = a / 9; t < b / 9; t++) stir[g].push(t);
      });
      for (const { a, b, l } of r.nodes) {
        put(this.home, a, l[0], true);
        D.P.set(this.home.subarray(a, b), a);
        put(D.N, a, l[1]);
        put(D.U, a, l[2]);
        put(D.V, a, l[3]);
        for (let i = a / 3; i < b / 3; i++) {
          D.spot[i] = 0;
          this.force[i] = 1;
        }
      }
    }
    this.reload(this.solid.refit(S.v, stir[0]), this.glass.refit(D.glass, stir[1]));
    this.again([...bounds.values()]);
  }
  // all rays through these boxes have to be traced again
  again(boxes) {
    const { D } = this;
    if (!this.passes.length) return;
    this.dirt.push(...boxes);
    if (this.dirt.length > 12) this.dirt = gather(this.dirt);
    this.todo = this.passes.map((_, p) => p);
    for (let i = 0; i < D.n; i++)
      if (
        D.spot[i] &&
        this.dirt.some(o =>
          [0, 1, 2].every(
            k => this.home[i * 3 + k] > o[k] - 1.5 && this.home[i * 3 + k] < o[k + 3] + 1.5,
          ),
        )
      ) {
        D.spot[i] = 0;
        this.force[i] = 1;
        D.P.set(this.home.subarray(i * 3, i * 3 + 3), i * 3);
      } // one that had made way for the door goes back, to look again
  }
  // Parts have come, gone or changed, and the page has laid out the new ones (`turn` in light-patch.js). Everything else stays: nodes, rays, trees of boxes
  alter({ drop, colors, free, uid, slot, kept, first, xy, data, lamps, lampWas }) {
    const { D } = this,
      S = D.solid,
      n3 = D.n * 3,
      paint = (c, rgb, glow) => {
        D.rgb.set(rgb, c * 3);
        D.glow.set(glow || [0, 0, 0], c * 3);
      };
    this.glowed = null;
    this.evening = null;
    D.lamps = lamps;
    for (const k of ['lit', 'old']) if (this[k]) this[k] = lampWas.map(l => this[k][l]);
    /* what each lamp reaches; those that moved have none yet */
    for (const c of colors)
      for (let i = 0; i < D.part.length; i++) if (D.part[i] === c.uid) paint(i, c.rgb, c.glow);
    if (!drop.length && !uid) return;
    for (const i of free) {
      const a = D.box[i * 3],
        e = a + D.box[i * 3 + 1] * D.box[i * 3 + 2];
      for (const k of ['has', 'pass', 'area', 'spot']) D[k].fill(0, a, e);
      D.px.fill(NOWHERE, a, e);
      D.twin.fill(-1, a, e);
      for (const k of ['E', 'S', 'Q']) this[k].fill(0, a * 3, e * 3);
      this.force.fill(0, a, e);
      this.bad.fill(255, a, e);
      D.box.fill(0, i * 3, i * 3 + 3);
      D.part[i] = NOWHERE;
    }
    const off = new Set([...free, ...(slot || [])]);
    D.milky = D.milky.filter(c => !off.has(c));
    const left = new Set(drop);
    D.aims = D.aims.filter(a => !left.has(a.part));
    // the triangles of what goes: those that come again in the same place are no change
    const name = (v, t, c, f) => {
        let s = `${c} ${f}`;
        for (let k = t * 9; k < t * 9 + 9; k++) s += ` ${Math.round(v[k] * 1e4)}`;
        return s;
      },
      seen = [new Map(), new Map()],
      dirt = [],
      box = (v, t) => {
        const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
        for (let k = 0; k < 9; k++) {
          const x = v[t * 9 + k],
            e = k % 3;
          if (x - 0.02 < b[e]) b[e] = x - 0.02;
          if (x + 0.02 > b[e + 3]) b[e + 3] = x + 0.02;
        }
        return b;
      },
      stir = [[], []],
      come = new Map(); // in grids that stayed: of those only what is not covered as before counts
    for (const u of drop) {
      this.spans.get(u).forEach(([a, b], g) => {
        const v = g ? D.glass : S.v;
        for (let t = a; t < b; t++) {
          const k = g ? name(v, t, 0, 0) : name(v, t, S.chart[t], S.front[t]),
            o = seen[g].get(k),
            T = {
              box: box(v, t),
              v: v.slice(t * 9, t * 9 + 9),
              k: g ? '' : k.split(' ', 2).join(' '),
            };
          if (o) o.push(T);
          else seen[g].set(k, [T]);
        }
        for (let t = a; t < b; t++) {
          for (let k = 3; k < 9; k++) v[t * 9 + k] = v[t * 9 + (k % 3)];
          stir[g].push(t);
        }
      });
      this.spans.delete(u);
      this.rest.delete(u);
    }
    this.solid.refit(S.v, stir[0]);
    this.glass.refit(D.glass, stir[1]);
    if (uid) {
      const s = data.solid,
        long = (a, size) => {
          if (a.length >= size) return a;
          const o = new a.constructor(size);
          o.set(a);
          return o;
        },
        most = Math.max(...slot) + 1;
      if (most > D.part.length) {
        const was = D.part.length,
          room = Math.ceil(most * 1.1);
        D.part = long(D.part, room).fill(NOWHERE, was);
        for (const k of ['box', 'rgb', 'glow']) D[k] = long(D[k], room * 3);
      }
      const at = new Int32Array(data.n).fill(-1);
      slot.forEach((i, c) => {
        const [f, nx, ny] = data.box.subarray(c * 3, c * 3 + 3),
          a = first[c],
          m = nx * ny;
        for (let k = 0; k < m; k++) at[f + k] = a + k;
        D.part[i] = uid[data.part[c]];
        paint(i, data.rgb.subarray(c * 3, c * 3 + 3), data.glow.subarray(c * 3, c * 3 + 3));
        D.area.set(data.area.subarray(f, f + m), a);
        if (kept[c]) {
          for (let k = 0; k < m; k++) {
            if (sameNode(data.P, data.N, data.has, f + k, this.home, D.N, D.has, a + k)) continue;
            const q = a + k;
            for (const g of ['P', 'N', 'U', 'V'])
              D[g].set(data[g].subarray((f + k) * 3, (f + k) * 3 + 3), q * 3);
            this.home.set(data.P.subarray((f + k) * 3, (f + k) * 3 + 3), q * 3);
            D.has[q] = data.has[f + k];
            D.spot[q] = 0;
            this.bad[q] = D.has[q] ? 0 : 255;
            this.force[q] = D.has[q];
          }
          return;
        } /* a hole moved in it, at most */
        D.box.set([a, nx, ny], i * 3);
        D.has.set(data.has.subarray(f, f + m), a);
        D.chart.fill(i, a, a + m);
        for (const k of ['P', 'N', 'U', 'V']) D[k].set(data[k].subarray(f * 3, (f + m) * 3), a * 3);
        this.home.set(data.P.subarray(f * 3, (f + m) * 3), a * 3);
        for (let k = 0; k < m; k++) {
          D.px[a + k] = (xy[c * 2 + 1] + ((k / nx) | 0)) * D.width + xy[c * 2] + (k % nx);
          this.bad[a + k] = 0;
          this.force[a + k] = 1;
        }
      });
      for (let i = 0; i < data.n; i++)
        if (at[i] >= 0 && data.twin[i] >= 0) {
          D.twin[at[i]] = at[data.twin[i]];
          D.pass[at[i]] = data.pass[i];
        }
      D.milky = Uint32Array.from(new Set([...D.milky, ...Array.from(data.milky, c => slot[c])]));
      const n0 = S.v.length / 9,
        g0 = D.glass.length / 9,
        chart = s.chart.map(c => slot[c]),
        plus = (a, b) => {
          const o = new a.constructor(a.length + b.length);
          o.set(a);
          o.set(b, a.length);
          return o;
        };
      const still = new Set(slot.filter((_, c) => kept[c]));
      for (const [g, v] of [s.v, data.glass].entries())
        for (let t = 0; t < v.length / 9; t++) {
          const l = seen[g].get(g ? name(v, t, 0, 0) : name(v, t, chart[t], s.front[t]));
          if (l?.length) l.pop();
          else if (!g && still.has(chart[t])) {
            const k = `${chart[t]} ${s.front[t]}`;
            if (!come.has(k)) come.set(k, []);
            come.get(k).push(v.slice(t * 9, t * 9 + 9));
          } else dirt.push(box(v, t));
        }
      S.v = plus(S.v, s.v);
      S.front = plus(S.front, s.front);
      S.two = plus(S.two, s.two);
      S.uv = plus(S.uv, s.uv);
      S.chart = plus(S.chart, chart);
      S.n = S.v.length / 9;
      D.glass = plus(D.glass, data.glass);
      uid.forEach((u, e) =>
        this.spans.set(
          u,
          [n0, g0].map((t, g) => [t + data.from[e * 2 + g], t + data.from[e * 2 + 2 + g]]),
        ),
      );
      D.aims.push(...data.aims.map(a => ({ ...a, part: uid[a.part] })));
      this.solid = this.more(this.solid, S.v, n0);
      this.glass = this.more(this.glass, D.glass, g0);
    }
    const went = new Map();
    for (const m of seen)
      for (const T of [...m.values()].flat())
        if (!come.has(T.k)) dirt.push(T.box);
        else if (went.has(T.k)) went.get(T.k).push(T.v);
        else went.set(T.k, [T.v]);
    for (const [k, l] of come) {
      const o = went.get(k) || [];
      dirt.push(...uncovered(l, o), ...uncovered(o, l));
    }
    if (!dirt.length) dirt.push(NOWHERE_NEAR);
    /* something that stops no ray, such as a `thin` rim: only its own nodes are new. Without any box all rays would be traced */ this.tidy();
    if (!this.borrows) for (const k of [1, 2]) this.buf[k].destroy();
    this.borrows = false;
    const { boxes, tris, glass } = this.scene(),
      U = G.GPUBufferUsage,
      q = this.chip.d;
    [boxes, tris].forEach((a, k) => {
      this.buf[k + 1] = q.createBuffer({
        size: Math.max(256, a.byteLength),
        usage: U.STORAGE | U.COPY_DST,
      });
      q.queue.writeBuffer(this.buf[k + 1], 0, a);
    });
    this.fix.glass = glass;
    this.fix.hasGlass = this.glass.n ? 1 : 0;
    this.retarget();
    this.bind();
    new Uint8Array(this.nodeData).fill(0);
    for (let i = 0; i < n3; i++) if (!Number.isFinite(this.E[i])) this.E[i] = 0;
    this.again(gather(dirt));
  }
  more(tree, v, from) {
    if (!tree.n) return new Rays(v);
    tree.graft(v, from);
    return tree;
  }
  // what is gone stays in the lists as triangles without size: once there are many, or the tree has many tops, both are made anew
  tidy() {
    const { D } = this,
      S = D.solid;
    [this.solid, this.glass].forEach((r, g) => {
      const live = [...this.spans.values()].reduce((s, p) => s + p[g][1] - p[g][0], 0);
      if (r.n < live * 1.25 + 500 && (r.tops?.length || 0) < 12) return;
      const take = (a, w) => {
        const o = new a.constructor(live * w);
        let i = 0;
        for (const p of this.spans.values()) {
          o.set(a.subarray(p[g][0] * w, p[g][1] * w), i);
          i += (p[g][1] - p[g][0]) * w;
        }
        return o;
      };
      if (g) D.glass = take(D.glass, 9);
      else {
        for (const [k, w] of [
          ['v', 9],
          ['front', 1],
          ['two', 1],
          ['chart', 1],
          ['uv', 6],
        ])
          S[k] = take(S[k], w);
        S.n = live;
      }
      let i = 0;
      for (const p of this.spans.values()) {
        const m = p[g][1] - p[g][0];
        p[g] = [i, i + m];
        i += m;
      }
      if (g) this.glass = new Rays(D.glass);
      else this.solid = new Rays(S.v);
    });
  }
  reload(...stir) {
    // the moved triangles, and all boxes
    const R = [this.solid, this.glass],
      q = this.chip.d.queue,
      t1 = [0, R[0].n];
    stir.forEach((at, g) => {
      for (let i = 0; i < at.length;) {
        let e = i + 1;
        while (e < at.length && at[e] - at[e - 1] < 9) e++;
        const a = at[i],
          n = at[e - 1] + 1 - a,
          f = new Float32Array(n * 16),
          u = new Uint32Array(f.buffer);
        for (let k = 0; k < n; k++) this.triangle(g, a + k, f, u, k * 16);
        q.writeBuffer(this.buf[2], (t1[g] + a) * 64, f);
        i = e;
      }
    });
    const f = new Float32Array(this.boxData),
      n0 = this.fix.glass;
    R.forEach((r, g) => {
      if (!stir[g].length) return;
      const b0 = g ? n0 : 0;
      for (let i = 0; i < r.used; i++)
        for (let k = 0; k < 3; k++) {
          f[(b0 + i) * 8 + k] = r.B[i * 6 + k];
          f[(b0 + i) * 8 + 4 + k] = r.B[i * 6 + 3 + k];
        }
      q.writeBuffer(this.buf[1], b0 * 32, this.boxData, b0 * 32, r.used * 32);
    });
  }
  async redo(pass) {
    const boxes = Float32Array.from(this.dirt.flat());
    this.use(this.aimed[pass]);
    if (!pass) {
      const had = this.bad.slice(),
        spot = this.D.spot.slice();
      this.old ||= this.lit;
      this.sendNodes(false);
      this.put(8, boxes);
      await this.go('rayWork', { pass, far: this.dirt.length });
      await this.stats();
      for (let i = 0; i < this.D.n; i++)
        if ((had[i] >= 90 && this.bad[i] < 90) || spot[i] !== this.D.spot[i]) this.force[i] = 1;
      this.sendNodes(true);
    } // a node that was covered until now has no other rays yet
    else {
      this.put(8, boxes);
      await this.go('rayWork', { pass, far: this.dirt.length });
    }
  }
  settle() {
    if (this.todo.length || !this.dirt.length) return;
    this.dirt = [];
    this.old = null;
    this.force.fill(0);
  } // the light has been added up with all of that
  sendNodes(known) {
    const { D } = this,
      f = new Float32Array(this.nodeData),
      u = new Uint32Array(this.nodeData);
    this.each((i, x, y, nx, ny) => {
      const o = i * 16;
      for (let k = 0; k < 3; k++) {
        f[o + k] = D.P[i * 3 + k];
        f[o + 4 + k] = D.N[i * 3 + k];
        f[o + 8 + k] = D.U[i * 3 + k];
        f[o + 12 + k] = D.V[i * 3 + k];
      }
      u[o + 3] = D.chart[i];
      u[o + 7] =
        D.has[i] && !(known && this.bad[i] >= 90)
          ? 1 | (D.spot[i] ? 2 : 0) | (this.force?.[i] ? 4 : 0)
          : 0;
      u[o + 11] = nx | (ny << 16);
      u[o + 15] = x | (y << 16);
    });
    this.chip.d.queue.writeBuffer(this.buf[3], 0, this.nodeData);
  }
  // a step for all nodes, in portions of some 10 thousandths of a second, so that the page, which draws with the same chip, stays smooth. Never under 8192 nodes: the time measured holds the wait for the page's own picture, and at night, with its spotlights, that made the portions ever smaller and the light take half a minute
  // Each portion waits for its turn between the page's pictures, some 40 ms, so few portions matter more than little work: when rays are traced, nodes count by what they cost (`work`). After an edit most have only a few rays to redo
  work(kind, /** @type {any} */ { pass, far }) {
    const u = new Uint32Array(this.nodeData),
      W = new Float32Array(this.D.n),
      few = {
        rayWork: pass && far ? 0.2 : 1,
        lampWork: far ? 0.2 : 1,
        paneWork: 0.5,
        sunWork: 0.2,
      }[kind]; // the first pass looks at whole nodes again
    for (let i = 0; i < W.length; i++) {
      const ok = u[i * 16 + 7];
      W[i] = !ok ? 0.01 : far && ok & 4 ? 1 : few;
    }
    return W;
  }
  async go(kind, o = {}) {
    const d = this.chip.d,
      n = this.D.n,
      p = new ArrayBuffer(112),
      u = new Uint32Array(p),
      f = new Float32Array(p),
      F = this.fix;
    u.set([
      n,
      0,
      o.pass || 0,
      F.np,
      F.glass,
      F.hasGlass,
      o.first || 0,
      o.stride || 1,
      0,
      o.samples || 0,
      o.far || 0,
      o.close || 0,
    ]);
    [o.a, o.b, o.c, o.d].forEach((v, k) => v && f.set(v, 12 + k * 4));
    const W = /ray|lamp|pane|sun/.test(kind) ? this.work(kind, o) : null;
    for (let from = 0; from < n;) {
      if (this.gone) throw new Error('stopped');
      if (this.halt?.()) throw HALT;
      const size = Math.max(8192, Math.min(n, (this.rate[kind] || 200) * 10) & ~63);
      let many = Math.min(n - from, 65535 * 64, size),
        cost = many;
      if (W) {
        many = cost = 0;
        while (from + many < n && many < 65535 * 64 && cost < size) cost += W[from + many++];
      }
      u[1] = from;
      u[8] = many;
      d.queue.writeBuffer(this.buf[0], 0, p);
      const c = d.createCommandEncoder(),
        q = c.beginComputePass();
      q.setPipeline(this.chip.pipes[kind]);
      q.setBindGroup(0, this.sets[kind]);
      q.dispatchWorkgroups(Math.ceil(many / 64));
      q.end();
      const t = performance.now();
      d.queue.submit([c.finish()]);
      await d.queue.onSubmittedWorkDone();
      const r = cost / Math.max(0.3, performance.now() - t);
      this.rate[kind] = this.rate[kind] ? Math.min(this.rate[kind] * 3, r) : r;
      from += many;
    }
  }
  async read(b, n, /** @type {any} */ T = Float32Array) {
    if (this.gone) throw new Error('stopped');
    const d = this.chip.d,
      c = d.createCommandEncoder();
    c.copyBufferToBuffer(this.buf[b], 0, this.back, 0, n * 4);
    d.queue.submit([c.finish()]);
    await this.back.mapAsync(G.GPUMapMode.READ, 0, n * 4);
    const o = new T(this.back.getMappedRange(0, n * 4).slice(0));
    this.back.unmap();
    return o;
  }
  put(b, a) {
    this.chip.d.queue.writeBuffer(this.buf[b], 0, a);
  }
  async trace(pass) {
    this.use(this.aim);
    this.aimed[pass] = this.aim;
    await this.go('rayWork', { pass });
    if (pass) {
      this.passes[pass] = true;
      return;
    }
    await this.stats();
    this.sendNodes(true);
  }
  async stats() {
    const s = (this.seen = await this.read(7, this.D.n, Uint32Array));
    this.add(
      0,
      true,
      Uint8Array.from(s, v => v & 255),
      Uint8Array.from(s, v => v >> 8),
    );
  }
  async drive(g) {
    let r = g.next();
    while (!r.done) r = g.next(await this[r.value[0]](...r.value.slice(1)));
    return r.value;
  }
  async sunTo(dir, samples) {
    await this.go('sunWork', { samples, a: dir });
    return this.read(6, this.D.n);
  }
  async lampTo(l) {
    const L = this.D.lamps.subarray(l * LAMP, l * LAMP + LAMP);
    const was = this.old?.[l];
    if (was) this.put(8, Float32Array.from(this.dirt.flat()));
    await this.go('lampWork', {
      far: was ? this.dirt.length : 0,
      a: L.slice(0, 4),
      b: [L[4]],
      c: [L[8], L[9], L[10], L[8] || L[9] || L[10] ? 1 : 0],
      d: [L[11], L[12]],
    });
    const F = await this.read(6, this.D.n);
    if (was) for (let i = 0; i < F.length; i++) if (F[i] < 0) F[i] = was[i];
    return F;
  }
  async paneTo(far, close, mid, reach) {
    this.put(8, Float32Array.from([...far, ...close].flat()));
    await this.go('paneWork', { far: far.length, close: close.length, a: [...mid, reach] });
    return this.read(6, this.D.n * 3);
  }
  async gatherTo(list, E) {
    this.put(8, this.B);
    await this.go('sumWork', {
      first: list[0],
      stride: list.length > 1 ? list[1] - list[0] : 1,
      samples: list.length,
    });
    E.set(await this.read(6, this.D.n * 3));
  }
  async blurTo(A, V, pass) {
    this.put(8, A);
    this.put(9, V);
    await this.go('blurWork', { pass, a: [[1.1, 0.65, 0.4, 0.4][pass]] });
    return this.read(6, this.D.n * 3);
  }
}
const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);

// ---------- the worker: one that stays, for all edits. Between two portions of work it looks at what the page wants now
if (
  typeof WorkerGlobalScope !== 'undefined' &&
  self instanceof WorkerGlobalScope &&
  self.name === 'light-gpu'
) {
  let chip = null,
    S = null,
    bake = 0,
    dir = null,
    on = [],
    passes = 0,
    sun = null,
    fresh = false,
    asked = [],
    ahead = [],
    tries = [], // edits to look at beforehand (pies.js)
    busy = false,
    moves = [],
    spent = null, // milliseconds an edit takes, for the `<viewer>` note: taking it in (alter), tracing (rays), adding up (sum); nodes that started anew
    rest = false,
    later = [],
    doors = 0; // asked for in `ahead`, all together
  // what goes on, for worklog.js
  const tell = (job, text, part, end) => postMessage({ t: 'say', job, text, part, end });
  const send = async (s, id, extra, opts) => {
    s.on = extra.on || on;
    const t = performance.now();
    tell('sum', 'adding up the light', 0);
    await s.solve(daylight(extra.dir || dir), opts);
    const img = await s.picture();
    tell('sum', 'adding up the light', 1);
    if (extra.spent) extra.spent.sum = performance.now() - t;
    if (s === S) postMessage({ bake: id, img, passes: s.passes.length, ...extra }, [img.buffer]);
    if (s.old && !s.todo.length)
      for (let l = 0; l < s.old.length; l++)
        if (s.old[l] && later[l] && !s.lit?.[l]) (s.lit ||= [])[l] = await s.lampTo(l);
    /* lamps that are off now: a door moved, so only what passes there is new */ s.settle();
  };
  // Nothing else to do: work out what the lamps that are off now will light in the evening (`later`: as `on`, for the night), one at a time, so that dusk only takes adding up. False when all is ready
  const ready = async s => {
    if (!s.passes.length || !later.some(Boolean)) return false;
    s.lit ||= [];
    const l = later.findIndex((v, i) => v && !s.lit[i]);
    if (l >= 0) {
      const all = later.filter(Boolean).length,
        left = () => later.filter((v, i) => v && !s.lit[i]).length;
      tell('lamps', 'lamps for the evening', (all - left()) / all);
      s.lit[l] = await s.lampTo(l);
      tell('lamps', 'lamps for the evening', (all - left()) / all);
      return true;
    }
    const key = later.map(String).join();
    if (s.evening === key && s.glowed) return false;
    s.on = later;
    await s.drive(s.lamplight());
    s.glowed ||= new Map();
    s.evening = key;
    return true;
  };
  const work = async () => {
    if (busy) return;
    busy = true;
    try {
      while (S && !rest) {
        while (moves.length) {
          const m = moves.shift();
          if (!m.patch) {
            const t = performance.now();
            S.shift(m);
            spent = {
              alter: performance.now() - t,
              rays: 0,
              fresh: S.force.reduce((n, v) => n + v, 0),
            };
            continue;
          }
          try {
            const t = performance.now();
            S.alter(m.patch);
            spent = {
              alter: performance.now() - t,
              rays: 0,
              fresh: S.force.reduce((n, v) => n + v, 0),
            };
            fresh = true;
          } catch (e) {
            console.warn('light: laid out anew,', e.stack || e);
            S.free();
            S = null;
            postMessage({ t: 'again', bake });
            break;
          }
        }
        if (!S) break;
        const s = S,
          id = bake;
        try {
          if (s.todo.length) {
            const t = performance.now();
            tell('rays', 'light around what moved', 1 - s.todo.length / s.passes.length);
            await s.redo(s.todo.shift());
            tell('rays', 'light around what moved', 1 - s.todo.length / s.passes.length);
            if (spent) spent.rays += performance.now() - t;
            if (!s.todo.length) {
              fresh = true;
              if (!moves.length && s.passes.length < passes) await send(s, id, { final: false });
            }
          } else if (!s.passes.length) {
            tell('trace', 'following the light', 0);
            await s.trace(0);
            tell('trace', 'following the light', 1 / passes);
            fresh = true;
          } else if (asked.length) {
            const q = asked.shift(),
              E = s.E.slice(),
              e = s.err;
            await send(s, id, { dir: q.dir, on: q.on, once: q.id }, { bounces: 10 });
            s.E.set(E);
            s.err = e;
          } else if (sun !== null) {
            const q = sun;
            sun = null;
            fresh = true;
            await send(s, id, { sun: q, final: false }, { samples: 1, bounces: 3 });
            await new Promise(r => setTimeout(r, 0));
          } else if (s.passes.length < passes) {
            await s.trace(s.passes.length);
            tell('trace', 'following the light', s.passes.length / passes);
            fresh = true;
            if ([2, 5].includes(s.passes.length)) {
              await send(s, id, { final: false });
            }
          } else if (fresh) {
            fresh = false;
            await send(s, id, { final: true, spent });
            spent = null;
          } else if (tries.length) {
            const j = tries.shift();
            s.halt = () => moves.length || sun !== null || asked.length || rest || s !== S;
            const r = await s.attempt(
              { patch: j.patch, was: on, on: j.on, tell: part => tell('pie', j.text, part) },
              daylight(dir),
            );
            s.halt = null;
            if (!ahead.length) {
              s.side?.destroy();
              s.side = null;
            }
            postMessage({ t: 'tried', id: j.id, ...r }, r ? [r.A.buffer, r.B.buffer] : []);
          } else if (ahead.length) {
            const j = ahead.shift(),
              text = `preparing ${j.door} (${doors - ahead.length}/${doors})`;
            s.halt = () => moves.length || sun !== null || asked.length || rest || s !== S;
            const r = await s.foresee(
              { ...j, was: on, tell: part => tell('door', text, part) },
              daylight(dir),
            );
            s.halt = null;
            tell('door', text, 1, r ? undefined : 'put off');
            if (!r) postMessage({ t: 'dropped' });
            if (r && id === bake)
              postMessage({
                t: 'ahead',
                bake: id,
                door: j.door,
                goal: j.goal,
                sun: j.sun,
                key: j.key,
                ...r,
              });
            if (!ahead.length) {
              s.side?.destroy();
              s.side = null;
            }
          } else if (await s.refine()) {
            tell(
              'aim',
              'light from the windows, finer',
              s.aimed.filter((a, p) => p && a === s.aim).length / (s.aimed.length - 1),
            );
            s.plain = null;
            if (!s.aimed.some((a, p) => p && a !== s.aim)) fresh = true;
          } else if (!(await ready(s))) {
            tell('', 'all ready');
            break;
          }
        } catch (e) {
          if (s === S) throw e;
        }
      }
    } catch (e) {
      postMessage({ t: 'fail', why: String(e?.message || e) });
      S = null;
    }
    busy = false;
  };
  onmessage = async ({ data: m }) => {
    if (m.t === 'open') {
      try {
        chip = await Chip.open(name => postMessage({ t: 'found', name }));
        chip?.d.lost.then(i => {
          S = null;
          postMessage({ t: 'fail', why: `graphics chip lost: ${i.message}` });
        });
      } catch (e) {
        chip = null;
        console.warn('light on the processor:', e.message);
        return postMessage({ t: 'open', ok: false, why: e.message });
      }
      return postMessage({ t: 'open', ok: !!chip });
    }
    const off = () => {
      for (const j of tries) postMessage({ t: 'tried', id: j.id });
      tries = [];
    };
    if (m.t === 'stop') {
      off();
      S?.free();
      S = null;
      return;
    }
    if (m.t === 'ahead') {
      ahead = m.list;
      doors = ahead.length;
      return work();
    }
    if (m.t === 'try') {
      tries.push(m);
      return work();
    }
    off();
    if (ahead.length) postMessage({ t: 'dropped' });
    ahead = [];
    if (S) S.plain = null;
    if (m.t === 'rest') {
      rest = true;
      return;
    } /* kept light shows (`restore` in light.js): wait for the next edit */
    rest = false;
    if (m.later) later = m.later;
    if (m.t === 'solve') {
      S?.free();
      bake = m.bake;
      dir = m.dir;
      on = m.on;
      passes = m.passes;
      moves = [];
      sun = null;
      asked = [];
      fresh = false;
      try {
        S = new ChipSolver(m.data, chip, passes);
      } catch (e) {
        return postMessage({ t: 'fail', why: e.message });
      }
    }
    if (m.t === 'patch') {
      if (!S) return postMessage({ t: 'again', bake: m.bake });
      bake = m.bake;
      dir = m.dir;
      on = m.on;
      sun = null;
      asked = [];
      moves.push({ patch: m.patch });
    }
    if (m.t === 'move') {
      bake = m.bake;
      on = m.on;
      moves.push(m.moves);
    }
    if (m.t === 'sun') {
      dir = m.dir;
      on = m.on;
      sun = m.id;
    }
    if (m.t === 'once') asked.push(m);
    work();
  };
}
