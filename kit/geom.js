// Small 2D/3D helpers. Plan coordinates everywhere: x = right on the plan, y = up on the plan, z = height. Feet.
export const EPS = 1e-6;
export const cross2 = (a, b) => a[0] * b[1] - a[1] * b[0];
export const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const area = P => P.reduce((s, p, i) => s + cross2(p, P[(i + 1) % P.length]), 0) / 2;
export const ccw = P => (area(P) < 0 ? [...P].reverse() : P);
export const rect = ([x0, y0, x1, y1]) => [[Math.min(x0, x1), Math.min(y0, y1)], [Math.max(x0, x1), Math.min(y0, y1)], [Math.max(x0, x1), Math.max(y0, y1)], [Math.min(x0, x1), Math.max(y0, y1)]];

export function inPoly(P, x, y) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [ax, ay] = P[i], [bx, by] = P[j];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) c = !c;
  }
  return c;
}

// keep the part of a convex polygon where f(p) >= 0, f being linear
export function clip(P, f) {
  const out = [];
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], fa = f(a), fb = f(b);
    if (fa >= -EPS) out.push(a);
    if ((fa > EPS && fb < -EPS) || (fa < -EPS && fb > EPS)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out.length > 2 && Math.abs(area(out)) > 1e-5 ? out : [];
}

// convex polygon minus an axis-aligned rectangle [x0, y0, x1, y1], as convex pieces
export function minusRect(P, [x0, y0, x1, y1]) {
  const mid = clip(clip(P, p => p[0] - x0), p => x1 - p[0]);
  return [clip(P, p => x0 - p[0]), clip(P, p => p[0] - x1), mid.length ? clip(mid, p => y0 - p[1]) : [], mid.length ? clip(mid, p => p[1] - y1) : []].filter(q => q.length);
}

// ear clipping for a simple polygon; returns triangles as point triples
export function triangulate(poly) {
  const P = ccw(poly.filter((p, i) => dist(p, poly[(i + 1) % poly.length]) > EPS)), idx = P.map((_, i) => i), out = [];
  let guard = P.length * P.length + 10;
  while (idx.length > 3 && guard-- > 0) {
    let cut = false;
    for (let k = 0; k < idx.length; k++) {
      const n = idx.length, a = P[idx[(k + n - 1) % n]], b = P[idx[k]], c = P[idx[(k + 1) % n]], t = cross2([b[0] - a[0], b[1] - a[1]], [c[0] - b[0], c[1] - b[1]]);
      if (Math.abs(t) < EPS) { idx.splice(k, 1); cut = true; break; }
      if (t < 0) continue;
      const inside = q => [[a, b], [b, c], [c, a]].every(([u, v]) => cross2([v[0] - u[0], v[1] - u[1]], [q[0] - u[0], q[1] - u[1]]) > -EPS);
      if (idx.some(i => P[i] !== a && P[i] !== b && P[i] !== c && inside(P[i]))) continue;
      out.push([a, b, c]); idx.splice(k, 1); cut = true; break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) out.push(idx.map(i => P[i]));
  return out;
}
