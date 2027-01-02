// Where to stand to look at a thing: a few feet in front of it. What is its front?
// A door, window or wall: the side one is on. Something from the library: they are all drawn facing -y, so it turns with the thing. An object in a house's code: `front` ('n' | 's' | 'e' | 'w', as on the plan) if it says so. Anything else: its widest side from which it can be seen, rather the one nearer to the user.
const SIDE = { n: [0, 1], s: [0, -1], e: [1, 0], w: [-1, 0] },
  unit = v => {
    const l = Math.hypot(...v) || 1;
    return v.map(x => x / l);
  };
// ways to go to it, the best first: [{ dir: from the thing to the spot, q }]. s: what is selected, lo, hi: its box, from: where the user is
export function sides(model, s, lo, hi, from) {
  const mid = [0, 1].map(k => (lo[k] + hi[k]) / 2),
    me = unit([from[0] - mid[0], from[1] - mid[1]]),
    wide = [0, 1].map(k => hi[k] - lo[k]),
    o = s && model.objects.find(o => o.id === s.id && o.kind === s.kind),
    hole = s && model.openings.find(o => o.id === s.id && o.kind === s.kind),
    wall = s && model.walls.find(w => w.id === (hole ? hole.in : s.kind === 'wall' ? s.id : null)),
    best = [];
  if (wall) {
    const at = hole ? mid : s.at,
      n = wall.v,
      k = Math.sign((from[0] - at[0]) * n[0] + (from[1] - at[1]) * n[1]) || 1;
    best.push({ dir: [n[0] * k, n[1] * k], q: 10 }, { dir: [-n[0] * k, -n[1] * k], q: 9 });
  } else if (SIDE[o?.front]) best.push({ dir: SIDE[o.front], q: 10 });
  else if (Array.isArray(o?.front)) best.push({ dir: o.front, q: 10 });
  const first = best[0]?.dir || [0, -1],
    a0 = Math.atan2(first[1], first[0]);
  for (let i = 0; i < 8; i++) {
    const a = a0 + (i * Math.PI) / 4,
      dir = [Math.cos(a), Math.sin(a)],
      face = Math.abs(dir[1]) * wide[0] + Math.abs(dir[0]) * wide[1];
    best.push({
      dir,
      q:
        (i % 2 ? 0 : 3) + // straight on; from a corner only where nothing else works
        (2 * face) / (Math.hypot(...wide) || 1) +
        0.8 * (dir[0] * me[0] + dir[1] * me[1]),
    });
  }
  return best.sort((a, b) => b.q - a.q);
}
// how far away it fits in the view: w, h = its size as seen from there, up = degrees from top to bottom, aspect of the view
export function away(w, h, up, aspect) {
  const t = Math.tan((up * Math.PI) / 360);
  return Math.min(12, Math.max(3, (1.25 * Math.max(h, w / aspect)) / 2 / t));
}
