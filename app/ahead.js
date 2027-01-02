// What a door will do to the room, known before it is opened (user: the room changing long after the door is jarring). In quiet moments the solver works out how the light differs with each door nearby the other way round, those one looks at first (`foresee` in light-gpu.js). When that door moves, the room changes along with it; the exact light follows and fades in.
import { halves, toHalf } from './light-air.js';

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
    this.now = new Map(); // doors on the move -> { t0, goal, idx, from, to }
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
      L = S.soft,
      busy =
        !L.chip ||
        L.solver !== L.chip ||
        !L.whole ||
        L.owed ||
        L.quiet ||
        L.waiting ||
        S.fade ||
        S.keys.size ||
        !S.baked?.own ||
        S.wantLight !== S.baked.h ||
        [...S.dyn.values()].some(d => d.going);
    if (busy) this.since = t;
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
      from = new Uint16Array(idx.length * 3),
      to = new Uint16Array(idx.length * 3);
    for (let i = 0; i < idx.length; i++)
      for (let c = 0; c < 3; c++) {
        const q = i * 3 + c,
          v = (from[q] = I[idx[i] * 4 + c]),
          [x, y] = [H[a[q]], H[b[q]]];
        // light that comes in is added, light that goes takes its share
        to[q] = toHalf(y > x ? H[v] + y - x : (H[v] * y) / Math.max(x, 1e-5));
      }
    this.now.set(door, { t0, goal, idx, from, to });
    return true;
  }
  // for swing.js: where a door on the move started and ends, and the picture of the light as it will be there; or null
  then(door) {
    const n = this.now.get(door);
    if (!n) return null;
    const { width, height, data } = this.S.tex.image,
      I = data.slice();
    this.put(I, n, 1);
    return { from: n.t0, to: n.goal, picture: { width, height, data: I } };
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
  put(I, { idx, from, to }, w) {
    for (let i = 0; i < idx.length; i++)
      for (let c = 0; c < 3; c++) {
        const q = i * 3 + c;
        I[idx[i] * 4 + c] = from[q] + (to[q] - from[q]) * w;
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
