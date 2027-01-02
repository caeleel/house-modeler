// What a door will do to the room, known before it is opened (user: the room changing long after the door is jarring). In quiet moments the solver works out how the light differs with each door the other way round, those nearby that one looks at first (`foresee` in light-gpu.js). When that door moves, the room and the door itself change along with it; the exact light follows and fades in.
import { becomes, halves, toHalf, SEEN } from './light-air.js';

const MANY = 6, // so many are worked out anew when something else has changed, which makes what is known a little less exact; those not known at all get their turn too
  PICTURES = 8, // finished light of whole states of the house, some 1 to 3 MB each
  QUIET = 800, // ms
  ROOM = 64e6, // bytes for all that is kept
  ENOUGH = 0.9; // of what a door changes has to be there still, for use in another state of the house
// What was found stays (user: toggling between two states prepared everything again), for each state of the house by itself: what it is built of, sun and lamps, and how all other doors stand. The one not used for longest goes first
export class Store {
  constructor(most = ROOM) {
    this.most = most;
    this.all = new Map(); // the newest last
    this.sum = 0;
    this.last = new Map(); // door -> its newest
  }
  size({ idx }) {
    return idx.length * 16;
  }
  get(key) {
    const r = this.all.get(key);
    if (!r) return null;
    this.all.delete(key);
    this.all.set(key, r);
    return r;
  }
  put(key, r) {
    this.drop(key);
    this.all.set(key, r);
    this.sum += this.size(r);
    this.last.set(r.door, r);
    for (const k of this.all.keys()) {
      if (this.sum <= this.most || k === key) break;
      this.drop(k);
    }
  }
  drop(key) {
    const r = this.all.get(key);
    if (!r) return;
    this.all.delete(key);
    this.sum -= this.size(r);
    if (this.last.get(r.door) === r) this.last.delete(r.door);
  }
  clear() {
    this.all.clear();
    this.last.clear();
    this.sum = 0;
  }
}
// Where each spot of one picture of the light is in another, -1 = nowhere: grids are known by their names (`sig`), an edit lays out some of them elsewhere. at, to: { sig, spots, width }
export function moved(at, to) {
  const by = Map.groupBy(
      to.sig.map((s, i) => i).filter(i => to.sig[i]),
      i => to.sig[i],
    ),
    used = new Set(),
    high = at.spots.reduce((m, [, y, , h]) => Math.max(m, y + h), 0),
    out = new Int32Array(at.width * high).fill(-1),
    left = [],
    put = (c, i) => {
      const [x, y, w, h] = at.spots[c],
        [X, Y] = to.spots[i];
      used.add(i);
      for (let v = 0; v < h; v++)
        for (let u = 0; u < w; u++) out[(y + v) * at.width + x + u] = (Y + v) * to.width + X + u;
    },
    like = (c, i) => at.spots[c][2] === to.spots[i][2] && at.spots[c][3] === to.spots[i][3];
  at.sig.forEach((s, c) => {
    if (!s) return;
    // most are where they were; of several with one name those first
    const same =
      to.sig[c] === s && like(c, c) && [0, 1].every(k => at.spots[c][k] === to.spots[c][k]);
    if (same) put(c, c);
    else left.push(c);
  });
  for (const c of left) {
    const i = by.get(at.sig[c])?.find(i => !used.has(i) && like(c, i));
    if (i !== undefined) put(c, i);
  }
  return out;
}
export class Ahead {
  constructor(scene) {
    this.S = scene;
    this.since = 0; // when the page last had something to do
    this.store = new Store();
    this.pictures = new Map(); // state of the house -> its finished light, the newest last: a door that goes back to how it stood gets just that, also when nobody had time to work it out beforehand
    this.clear();
  }
  // an edit: what moves now goes on without
  clear() {
    this.now = new Map(); // doors on the move -> { t0, goal, idx, from, to }, in plain numbers, not half floats
    this.asked = '';
  }
  // sun and lamps, those that go with a door by their strength only
  sun() {
    const { S } = this,
      on = S.lampsOn();
    return JSON.stringify([S.dir, S.model.lamps.map((l, i) => (l.door ? S.strength(l) : on[i]))]);
  }
  // the state of the house, apart from this door
  state(door, sun = this.sun()) {
    const { S } = this,
      b = S.baked;
    if (this.of !== b?.own) {
      this.of = b?.own;
      this.base = b?.own ? S.mixed({ own: b.own, stand: [], lampH: b.lampH }) : 0;
    }
    const others = [...S.dyn.values()]
      .filter(d => d.d.door !== door)
      .map(d => +d.t.toFixed(2))
      .join();
    return [S.house, this.base, sun, door, others].join('|');
  }
  // the state of the house with all doors, `door` standing at `goal`
  whole(sun, door, goal) {
    return [
      this.state('', sun).split('|', 3).join('|'),
      [...this.S.dyn.values()].map(d => +(d.d.door === door ? goal : d.t).toFixed(2)).join(),
    ].join('|');
  }
  picture(door, goal, sun = this.sun()) {
    const at = this.S.soft.now,
      p = at?.spots && this.pictures.get(this.whole(sun, door, goal));
    return p && p.spots === at.spots && p.img.length === this.S.tex.image.data.length
      ? p.img
      : null;
  }
  // keeps the light once it is finished. A copy: what shows is written over while a door moves
  remember() {
    const { S } = this,
      L = S.soft,
      img = L.now?.img;
    if (!img || img === this.newest || !L.whole || L.waiting || L.owed || L.quiet || S.moved)
      return;
    if (!S.baked?.own || S.wantLight !== S.baked.h || [...S.dyn.values()].some(d => d.going))
      return;
    this.newest = img;
    const key = this.whole(this.sun());
    this.pictures.delete(key);
    this.pictures.set(key, { img: img.slice(), spots: L.now.spots });
    if (this.pictures.size > PICTURES) this.pictures.delete(this.pictures.keys().next().value);
    this.judge(img);
  }
  // how much still changed when the finished light came, in hundredths of all spots that are lit: told to Claude
  judge(img) {
    const { fade } = this.S;
    if (!this.last || this.last.off !== undefined || fade?.to !== img) return;
    const H = halves();
    let n = 0,
      off = 0;
    for (let i = 1; i < img.length; i += 4) {
      const a = H[fade.from[i]],
        b = H[img[i]];
      if (Math.max(a, b) < 0.01) continue;
      n++;
      if (Math.abs(a - b) > 0.1 * Math.max(a, b)) off++;
    }
    this.last.off = +((100 * off) / Math.max(1, n)).toFixed(1);
  }
  // what is known about a door, at the places the light has now: { idx, shut, open }, exact = for just this state, or null
  find(door, sun = this.sun()) {
    const at = this.S.soft.now;
    if (!at?.spots) return null;
    if (this.at !== at.spots) {
      this.at = at.spots;
      this.maps = new Map(); // spots of an earlier layout -> where they are now
      this.fits = new Map();
    }
    const own = this.store.get(this.state(door, sun)),
      r = own || this.store.last.get(door);
    if (!r || r.sun !== sun || r.house !== this.S.house) return null;
    if (r.at.spots === at.spots) return { ...r, exact: !!own };
    let f = this.fits.get(r);
    if (!f) {
      let map = this.maps.get(r.at.spots);
      if (!map) this.maps.set(r.at.spots, (map = moved(r.at, at)));
      const on = [];
      for (let i = 0; i < r.idx.length; i++) if (map[r.idx[i]] >= 0) on.push(i);
      const pick = a => {
        const o = new Uint16Array(on.length * 3);
        on.forEach((i, k) => {
          for (let c = 0; c < 3; c++) o[k * 3 + c] = a[i * 3 + c];
        });
        return o;
      };
      f = {
        idx: Uint32Array.from(on, i => map[r.idx[i]]),
        shut: pick(r.shut),
        open: pick(r.open),
        enough: on.length >= r.idx.length * ENOUGH,
      };
      this.fits.set(r, f);
    }
    return f.enough ? { ...f, exact: !!own } : null;
  }
  tick(t) {
    const { S } = this,
      L = S.soft;
    this.remember();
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
      // one in the middle of the view counts as close by, one behind as far off: a small house has many doors, and the fridge came after the trash tray
      const m = S.cam?.matrixWorld.elements,
        ahead = m ? (x * -m[8] + y * m[10]) / (l * Math.hypot(m[8], m[10]) + 1e-6) : 1,
        q = l * (1.15 - ahead);
      far.set(d.d.door, Math.min(q, far.get(d.d.door) ?? 1e9));
    }
    const list = [];
    for (const [i, [door]] of [...far].sort((a, b) => a[1] - b[1]).entries()) {
      const goal = this.other(door),
        k = this.find(door, sun),
        key = this.state(door, sun);
      if ((k && (k.exact || i >= MANY)) || this.picture(door, goal, sun)) continue;
      const m = S.doorAhead(door, goal);
      if (m) list.push({ door, goal, sun, key, ...m });
    }
    const asked = JSON.stringify([L.live, sun, list.map(q => [q.door, q.goal, q.key])]);
    if (!list.length || asked === this.asked) return;
    this.asked = asked;
    L.ahead(list);
  }
  other(door) {
    return [...this.S.dyn.values()].find(d => d.d.door === door).t > 0.5 ? 0 : 1;
  }
  // for the `<viewer>` note
  told() {
    const all = new Set([...this.S.dyn.values()].map(d => d.d.door).filter(Boolean));
    const sun = this.S.model ? this.sun() : '';
    return {
      known: [...all].filter(d => this.find(d, sun) || this.picture(d, this.other(d), sun)).length,
      all: all.size,
      last: this.last,
      kept: this.store.all.size,
    };
  }
  // the solver let go of its list, as something else came up: ask again
  dropped() {
    this.asked = '';
  }
  got({ door, goal, sun, key, idx, a, b }) {
    const { sig, spots, width } = this.S.soft.now,
      [shut, open] = goal ? [a, b] : [b, a];
    this.store.put(key, {
      door,
      sun,
      house: this.S.house,
      idx,
      shut,
      open,
      at: { sig, spots, width },
    });
  }
  // a door starts to move: true if the room will change along with it
  begin(door, goal) {
    if (this.now.has(door)) return true;
    const { S } = this,
      img = this.picture(door, goal),
      k = !img && this.find(door),
      t0 = [...S.dyn.values()].find(d => d.d.door === door)?.t;
    this.last = { door, known: false };
    if (img && t0 !== undefined) {
      this.last.known = true;
      this.now.set(door, { t0, goal, ...this.toward(img) });
      return true;
    }
    if (!k || t0 !== 1 - goal) return false;
    if (S.fade) S.showLight(S.fade.to);
    this.last.known = true;
    const H = halves(),
      I = S.tex.image.data,
      { idx } = k,
      [a, b] = goal ? [k.shut, k.open] : [k.open, k.shut],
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
  // from what shows now to a whole picture, where they differ
  toward(img) {
    const { S } = this;
    S.fade = null;
    const H = halves(),
      I = S.tex.image.data,
      on = [],
      off = i => Math.abs(I[i] - img[i]) > SEEN;
    for (let i = 0; i < img.length; i += 4) if (off(i) || off(i + 1) || off(i + 2)) on.push(i / 4);
    const idx = Uint32Array.from(on),
      pick = a => {
        const o = new Float32Array(idx.length * 3);
        for (let i = 0; i < idx.length; i++)
          for (let c = 0; c < 3; c++) o[i * 3 + c] = H[a[idx[i] * 4 + c]];
        return o;
      };
    return { idx, from: pick(I), to: pick(img) };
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
