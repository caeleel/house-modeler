// The wiring as a model: which switch works which lights (`circuit` in the kit). This file turns circuits into words and into lines to draw on the 3D view; it knows nothing of the page, so the plan's lighting diagram can use it too
const COLORS = [
  '#e6392f',
  '#1769ff',
  '#12a150',
  '#b04be0',
  '#f08a00',
  '#00a5b8',
  '#d6277f',
  '#7a8b00',
  '#8a5a2b',
  '#4b55c4',
];
export const colorOf = (M, c) => COLORS[M.circuits.indexOf(c) % COLORS.length];
// 'entry switches, left'
export const placeName = (M, { plate, place }) => {
  const n = M.paddles.filter(p => p.plate === plate).length;
  return n < 2
    ? plate
    : `${plate}, ${n === 2 ? ['left', 'right'][place] : n === 3 ? ['left', 'middle', 'right'][place] : `no. ${place + 1} from the left`}`;
};
export const paddle = (M, { plate, place }) =>
  M.paddles.find(p => p.plate === plate && p.place === place);
export const circuitOf = (M, p) =>
  M.circuits.find(c => c.at.some(a => a.plate === p.plate && a.place === p.place));
export const feeding = (M, id) => M.circuits.filter(c => c.feeds.includes(id)); // id = 'object entry downlight'
// where the things of a circuit are: every bulb apart, but one spot for bulbs that make one light; anything without a bulb (a fan) by the middle of its pieces
const spots = (M, id) => {
  const L = M.lamps.filter(l => l.id === id);
  if (L.length) {
    const mid = l => [0, 1, 2].map(k => l.reduce((s, q) => s + q.at[k], 0) / l.length);
    return L.some(l => l.part) ? [mid(L)] : L.map(l => l.at);
  }
  const a = [1e9, 1e9, 1e9],
    b = [-1e9, -1e9, -1e9];
  for (const p of M.parts)
    if ((`${p.kind} ${p.id}` === id || p.stands === id) && p.pos)
      for (let i = 0; i < p.pos.length; i++) {
        a[i % 3] = Math.min(a[i % 3], p.pos[i]);
        b[i % 3] = Math.max(b[i % 3], p.pos[i]);
      }
  return a[0] < 1e9 ? [a.map((v, k) => (v + b[k]) / 2)] : [];
};
// for each circuit { c, color, switches, lights, line }: from the first switch past every light, always the nearest next, to the other switches. It shows what belongs together, not where a cable runs
export const wires = M =>
  M.circuits.map(c => {
    const switches = c.at.map(a => paddle(M, a)?.at).filter(Boolean),
      lights = c.feeds.flatMap(id => spots(M, id)),
      left = [...lights],
      line = switches.slice(0, 1),
      far = (a, b) => Math.hypot(...a.map((v, k) => v - b[k]));
    while (left.length) {
      const o = line.at(-1) || left[0],
        i = left.reduce((m, p, i) => (far(p, o) < far(left[m], o) ? i : m), 0);
      line.push(...left.splice(i, 1));
    }
    line.push(...switches.slice(1));
    return { c, color: colorOf(M, c), switches, lights, line };
  });
