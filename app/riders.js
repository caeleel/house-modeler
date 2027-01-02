// What stands on a thing of the user's: it moves and turns along with it (user), and so does what stands on that in turn, as cups on a tray on a table.
// Only what the user can move counts (placed.json). What the house's code draws stays where the code says.
// A thing stands on another when half of its foot or more lies on a surface of it at that height. Its middle alone does not count for a thin surface: a rug under the base of a table does not stand on that base.
const NEAR = 0.05; // feet between foot and surface: things sink in a little, or hover
const numbers = (model, ids) => {
  const by = new Map([...ids].map(id => [id, []]));
  for (const p of model.parts) if (p.kind === 'asset') by.get(p.id)?.push(p);
  return by;
};
// its lowest height and the corners there, at most some 60
function foot(parts) {
  let low = Infinity;
  for (const { pos } of parts) for (let i = 2; i < pos.length; i += 3) low = Math.min(low, pos[i]);
  const at = new Map();
  for (const { pos } of parts)
    for (let i = 0; i < pos.length; i += 3)
      if (pos[i + 2] < low + 0.02)
        at.set(`${pos[i].toFixed(2)} ${pos[i + 1].toFixed(2)}`, [pos[i], pos[i + 1]]);
  const all = [...at.values()],
    step = Math.ceil(all.length / 60);
  return { low, at: all.filter((_, i) => i % step === 0) };
}
// its flat and gently curved surfaces as triangles, and the box around all of it
function tops(parts) {
  const T = [],
    lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (const { pos, idx } of parts) {
    for (let i = 0; i < pos.length; i++) {
      lo[i % 3] = Math.min(lo[i % 3], pos[i]);
      hi[i % 3] = Math.max(hi[i % 3], pos[i]);
    }
    for (let i = 0; i < idx.length; i += 3) {
      const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3],
        u = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]],
        v = [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]],
        nz = u[0] * v[1] - u[1] * v[0],
        n = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], nz);
      if (Math.abs(nz) > 0.6 * n && n > 1e-9)
        T.push({ x: pos[a], y: pos[a + 1], z: pos[a + 2], u, v, nz });
    }
  }
  return { T, lo, hi };
}
// is there a surface at [x, y], about at height z?
const under = ({ T, lo }, x, y, z, least) =>
  T.some(t => {
    const dx = x - t.x,
      dy = y - t.y,
      b = (dx * t.v[1] - dy * t.v[0]) / t.nz,
      c = (t.u[0] * dy - t.u[1] * dx) / t.nz;
    if (b < -1e-3 || c < -1e-3 || b + c > 1.001) return false;
    const h = t.z + b * t.u[2] + c * t.v[2];
    return Math.abs(h - z) < NEAR && h > lo[2] + least;
  });
// placed: the entries of placed.json that stand in the model; id: the thing that moves. Gives the entries of what goes along
export function ridersOf(model, placed, id) {
  const parts = numbers(model, new Set(placed.map(p => p.id))),
    left = new Map(
      placed
        .filter(p => p.id !== id && parts.get(p.id).length)
        .map(p => [p.id, { p, ...foot(parts.get(p.id)) }]),
    ),
    found = [],
    queue = parts.get(id)?.length ? [id] : [];
  for (const on of queue) {
    const S = tops(parts.get(on)),
      { lo, hi } = S;
    for (const [k, { p, low, at }] of left) {
      if (low < lo[2] - NEAR || low > hi[2] + NEAR) continue;
      const over = at.filter(([x, y]) => x > lo[0] && x < hi[0] && y > lo[1] && y < hi[1]),
        on =
          (over.length * 2 >= at.length &&
            over.filter(([x, y]) => under(S, x, y, low, 0.01)).length * 2 >= at.length) ||
          under(S, p.at[0], p.at[1], p.z, 0.1); // where the Library set it down, as a cloth that hangs over the edge
      if (!on) continue;
      left.delete(k);
      found.push(p);
      queue.push(k);
    }
  }
  return found;
}
