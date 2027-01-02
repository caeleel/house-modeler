// What a door will do to the room, known before it is opened (user: the room changing long after the door is jarring). In quiet moments the solver works out how the light differs with each door nearby the other way round, those one looks at first (`foresee` in light-gpu.js). When that door moves, the room and the door itself change along with it; the exact light follows and fades in.
import { becomes, halves, toHalf } from './light-air.js';

const NEAR = 16, // feet: doors further off are not looked at
  MANY = 6, // so many are worked out again once another door has moved, which makes what is known a little less exact; those not known yet all get their turn
  QUIET = 800; // ms
export class Ahead {
  constructor(scene) {
    this.S = scene;
    this.since = 0; // when the page last had something to do
    this.clear();
  }
  // the picture of the light is laid out anew: nothing known fits any more
  clear() {
    this.known = new Map(); // door -> { goal, sun, key, idx, a, b }
    this.now = new Map(); // doors on the move -> { t0, goal, idx, from, to }, in plain numbers, not half floats
    this.asked = '';
  }
  // what the answer depends on: sun and lamps, and how all other doors stand. With another door it is still about right, with another sun it is not
  sun() {
    const { S } = this;
    return JSON.stringify([S.dir, S.lampsOn().filter((_, i) => !S.model.lamps[i].door)]);
  }
  others(door) {
    return [...this.S.dyn.values()]
      .filter(d => d.d.door !== door)
      .map(d => +d.t.toFixed(2))
      .join();
  }
  tick(t) {
    const { S } = this,
      L = S.soft;
    if (!S.calm) this.since = t;
    if (!(t - this.since > QUIET)) return;
    this.since = t; // and look again after as long
    const sun = this.sun(),
      far = new Map();
    for (const d of S.dyn.values()) {
      const b = d.m[0]?.geometry.boundingBox;
      if (!b || !d.d.door) continue;
      const x = (b.min.x + b.max.x) / 2 - S.pos[0],
        y = -(b.min.z + b.max.z) / 2 - S.pos[1],
        l = Math.hypot(x, y);
      if (l > NEAR) continue;
      // one in the middle of the view counts as close by, one behind as far off: a small house has many doors, and the fridge came after the trash tray
      const m = S.cam?.matrixWorld.elements,
        ahead = m ? (x * -m[8] + y * m[10]) / (l * Math.hypot(m[8], m[10]) + 1e-6) : 1,
        q = l * (1.15 - ahead);
      far.set(d.d.door, Math.min(q, far.get(d.d.door) ?? 1e9));
    }
    const list = [];
    for (const [i, [door]] of [...far].sort((a, b) => a[1] - b[1]).entries()) {
      const goal = [...S.dyn.values()].find(d => d.d.door === door).t > 0.5 ? 0 : 1,
        k = this.known.get(door),
        key = this.others(door);
      if (k && k.goal === goal && k.sun === sun && (k.key === key || i >= MANY)) continue;
      const m = S.doorAhead(door, goal);
      if (m) list.push({ door, goal, sun, key, ...m });
    }
    const asked = JSON.stringify([L.live, sun, list.map(q => [q.door, q.goal, q.key])]);
    if (!list.length || asked === this.asked) return;
    this.asked = asked;
    L.ahead(list);
  }
  // for the `<viewer>` note
  told() {
    const all = new Set([...this.S.dyn.values()].map(d => d.d.door).filter(Boolean));
    return { known: this.known.size, all: all.size, last: this.last };
  }
  got({ door, goal, sun, key, idx, a, b }) {
    this.known.set(door, { goal, sun, key, idx, a, b });
  }
  // a door starts to move: true if the room will change along with it
  begin(door, goal) {
    if (this.now.has(door)) return true;
    const { S } = this,
      k = this.known.get(door),
      t0 = [...S.dyn.values()].find(d => d.d.door === door)?.t;
    this.last = { door, known: false };
    if (!k || k.goal !== goal || t0 !== 1 - goal || k.sun !== this.sun()) return false;
    if (S.fade) S.showLight(S.fade.to);
    this.last.known = true;
    const H = halves(),
      I = S.tex.image.data,
      { idx, a, b } = k,
      from = new Float32Array(idx.length * 3),
      to = new Float32Array(idx.length * 3);
    for (let i = 0; i < idx.length; i++)
      for (let c = 0; c < 3; c++) {
        const q = i * 3 + c,
          v = (from[q] = H[I[idx[i] * 4 + c]]),
          [x, y] = [H[a[q]], H[b[q]]];
        to[q] = becomes(v, x, y);
      }
    this.now.set(door, { t0, goal, idx, from, to });
    return true;
  }
  step() {
    if (!this.now.size) return;
    const { S } = this,
      I = S.tex.image.data;
    for (const [door, n] of this.now) {
      const t = [...S.dyn.values()].find(d => d.d.door === door)?.t ?? n.goal;
      this.put(I, n, (t - n.t0) / (n.goal - n.t0));
    }
    S.tex.needsUpdate = true;
    S.dirty = true;
  }
  // evenly in light, as it comes in through a gap that widens: what was shut in and black would stay dark for too long if it went evenly for the eye
  put(I, { idx, from, to }, w) {
    for (let i = 0; i < idx.length; i++)
      for (let c = 0; c < 3; c++) {
        const q = i * 3 + c;
        I[idx[i] * 4 + c] = toHalf(from[q] + (to[q] - from[q]) * w);
      }
  }
  // all doors stand still: the picture as it is now, the doors' own faces included, or null
  end() {
    if (!this.now.size) return null;
    const { S } = this,
      I = S.tex.image.data.slice();
    for (const [door, n] of this.now) {
      const t = [...S.dyn.values()].find(d => d.d.door === door)?.t;
      this.put(I, n, t === n.goal ? 1 : 0);
      const k = this.known.get(door);
      if (t === n.goal && k) this.known.set(door, { ...k, goal: n.t0, a: k.b, b: k.a }); // and back again is known too
    }
    this.now.clear();
    return I;
  }
}
// Faces that borrow another place in the picture go back to their own: there, in `data`, they get what they show now, so that the new light can fade in from that. own, uv: their own places and those they have now
export function keepShown(data, { width, height }, own, uv) {
  const spot = (a, i) => [
      Math.min(width - 1, (a[i * 2] * width) | 0),
      Math.min(height - 1, (a[i * 2 + 1] * height) | 0),
    ],
    shown = data.slice();
  for (let t = 0; t < own.length / 2; t += 3) {
    if (
      [0, 1, 2].every(
        k => own[(t + k) * 2] === uv[(t + k) * 2] && own[(t + k) * 2 + 1] === uv[(t + k) * 2 + 1],
      )
    )
      continue;
    const [x, y] = spot(uv, t),
      o = (y * width + x) * 4,
      c = [0, 1, 2].map(k => shown[o + k]),
      q = [0, 1, 2].map(k => spot(own, t + k));
    for (let Y = Math.min(...q.map(p => p[1])); Y <= Math.max(...q.map(p => p[1])); Y++)
      for (let X = Math.min(...q.map(p => p[0])); X <= Math.max(...q.map(p => p[0])); X++)
        for (let k = 0; k < 3; k++) data[(Y * width + X) * 4 + k] = c[k];
  }
}
