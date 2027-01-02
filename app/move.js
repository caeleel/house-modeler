// Moving and turning a thing the user has put in (placed.json). Move: first a spot on the thing to hold it by, then where that spot goes; both catch corners, middles, centers and edges, with the same aim as the ruler (measure.js). By hand, without catching anything: two arms and an arc between them, shown as long as the thing is selected. An arm drags it along the house's x or y, the arc turns it.
// The thing's own pieces move on the screen (`carry` in scene-pick.js); the file is written once, when it is put down or the handle let go, and the model is then built anew.
// What stands on it goes along (user; riders.js): found when it is first moved, from the model as it was built, and written in the same step, so one Undo puts all of it back.
// It keeps its height, unless held by its foot; small or hanging things held just anywhere stand (or hang) where one points. Shift keeps the move in line with the house or the thing; Tab locks the direction it is going in, as in Rhino, until the next Tab (user). The arms and the arc are the user's wish; the arc turns in whole degrees, with Shift in quarter turns.
import { exact } from './units.js';
import { alongLine, caught, guide, onLine, BLUE } from './measure.js';
const rot = ([x, y], deg) => {
    const a = (deg * Math.PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a);
    return [x * c - y * s, x * s + y * c];
  },
  norm = a => ((a % 360) + 360) % 360,
  RED = '#e0392b',
  GREEN = '#1f9d4d',
  ARC = 0.68 /* how far out the arc lies, as a share of the arms */,
  LOW = 0.05; // held this close to its foot, a thing can be set on something of another height
export class Mover {
  /** @type {() => any} */
  scene;
  /** @type {any} */
  house;
  /** @type {any} */
  redraw;
  /** @type {any} */
  tell;
  /** @type {any} */
  save;
  /** @type {any} */
  riders;
  /** @type {any} */
  hang;
  /** @type {any} */
  room;
  /** @type {any} */
  idle;
  // scene(): the 3D view; redraw(); tell(text or null, stage): the line at the top; save(new entries, old entries, house): a promise, the thing itself first, then what stands on it; riders(item): the entries of what stands on it; house(): the open one; room(item), hang(item): how much room its foot needs, how far it hangs below the ceiling (0 = it stands); idle(): nothing else has the pointer
  constructor(o) {
    Object.assign(this, o);
    this.item = this.at = this.grip = this.stage = this.lock = null;
  } // stage: null | 'grab' | 'carry' (the move tool) | 'turn' | 'x' | 'y' (the arc or an arm is being dragged)
  get on() {
    return this.stage === 'grab' || this.stage === 'carry';
  }
  get dragging() {
    return this.stage === 'turn' || this.stage === 'x' || this.stage === 'y';
  }
  // what is selected now (an entry of placed.json), or null. A new entry means the model was built again
  watch(item) {
    if (item === this.item) {
      if (item && this.off()) this.pose(this.at, this.turn);
      return;
    }
    const same = item && this.item?.id === item.id,
      keep = same && (this.soon || this.stage === 'carry' || this.dragging);
    if (!same) {
      if (this.soon) this.write();
      this.cancel();
    }
    this.item = this.saved = item;
    this.load = null;
    this.h = this.house();
    if (!same) this.g = this.hot = null;
    if (!item) {
      this.redraw();
      return;
    }
    this.home = { at: [...item.at, item.z], turn: item.turn || 0 };
    this.r = this.scene().reach(item.id, item.at) + 0.3;
    this.top = this.scene().top(item.id, item.z);
    if (keep) {
      this.pose(this.at, this.turn);
      return;
    }
    this.at = [...this.home.at];
    this.turn = this.home.turn;
    this.redraw();
  }
  off() {
    return (
      Math.hypot(...this.at.map((v, i) => v - this.home.at[i])) > 5e-4 ||
      Math.abs(norm(this.turn - this.home.turn + 180) - 180) > 0.01
    );
  } // it stands elsewhere than where the model was built
  pose(at, turn) {
    this.at = at;
    this.turn = turn;
    this.scene().carry(this.ids(), this.home.at, at, turn - this.home.turn);
    this.redraw();
  }
  // what stands on it: `load` = their entries as the model was built, which is where `home` is
  ids() {
    this.load ||= this.riders(this.item);
    return new Set([this.item.id, ...this.load.map(p => p.id)]);
  }
  // the entry p of the thing, and with it those of what stands on it, where they are when it is there
  all(p) {
    this.ids();
    const { at, turn } = this.home,
      by = (p.turn || 0) - turn;
    return [
      p,
      ...this.load.map(q => {
        const d = rot([q.at[0] - at[0], q.at[1] - at[1]], by);
        return {
          ...q,
          at: [p.at[0] + d[0], p.at[1] + d[1]],
          z: q.z + p.z - at[2],
          turn: norm((q.turn || 0) + by),
        };
      }),
    ];
  }
  start() {
    if (!this.item) return;
    if (this.soon) this.write();
    this.stage = 'grab';
    this.b = this.axis = null;
    this.tell('grab', this.item);
    this.redraw();
  }
  cancel() {
    const s = this.stage,
      by = this.dragging;
    if (!s) return;
    this.lock = this.stage = this.b = this.grip = this.axis = null;
    if (!by) this.tell(null);
    if (s !== 'grab') this.pose([...this.from.at], this.from.turn);
    this.scene().held = null;
    this.redraw();
  }
  // saved: where the file has it. The model is built again only once the thing is let go of (`hold` in building.js), so until then that can be elsewhere than `home`, where the model has it
  stands(p) {
    return (
      !!p &&
      Math.hypot(p.at[0] - this.at[0], p.at[1] - this.at[1], p.z - this.at[2]) < 0.002 &&
      Math.abs(norm((p.turn || 0) - this.turn + 180) - 180) < 0.01
    );
  }
  put(p) {
    if (this.item?.id !== p.id || this.stage) return;
    this.saved = p;
    this.pose([...p.at, p.z], p.turn || 0);
  }
  write() {
    clearTimeout(this.soon);
    this.soon = 0;
    const { item, saved } = this;
    if (this.stands(saved)) return;
    const next = (this.saved = {
      ...item,
      at: this.at.slice(0, 2),
      z: this.at[2],
      turn: norm(this.turn),
    });
    this.save(this.all(next), this.all(saved), this.h).catch(() => {
      if (this.item === item && this.saved === next) {
        this.saved = saved;
        if (!this.stage) this.put(saved);
      }
    });
  }
  // ---- moving
  hover(nx, ny, shift) {
    this.q = [nx, ny];
    const S = this.scene(),
      { item } = this;
    this.cam = S.viewKey();
    if (this.stage === 'grab') {
      const b = S.spot(nx, ny, item.id),
        p = S.project(this.at),
        c = S.canvas,
        far = p
          ? Math.hypot(
              (p[0] - (nx + 1) / 2) * c.clientWidth,
              (p[1] - (1 - ny) / 2) * c.clientHeight,
            )
          : 99;
      this.b =
        far < 12 && !['corner', 'middle'].includes(b?.kind)
          ? { p: [...this.at], kind: 'center', dirs: [] }
          : b;
      this.redraw();
      return;
    }
    if (this.stage !== 'carry') return;
    const b = S.spot(nx, ny, null, this.ids()),
      g = [...rot(this.grip, this.turn), this.grip[2]],
      z0 = this.from.at[2],
      hang = this.hang(item),
      low = g[2] < LOW && !hang;
    let to = null;
    this.b = b?.kind && b.kind !== 'face' ? b : null;
    if (this.b) to = [b.p[0], b.p[1], low && b.dirs.some(n => n[2] > 0.9) ? b.p[2] : z0];
    else if (!shift && (this.free || low))
      to = S.standing(nx, ny, Math.hypot(g[0], g[1]) < 0.01 ? this.room(item) : 0, hang);
    else {
      const q = this.slide(nx, ny, z0 + g[2]);
      to = q && [...q, z0];
    }
    if (this.lock) {
      const { a, n, z } = this.lock,
        q = this.b ? onLine(a, n, [...this.b.p.slice(0, 2), a[2]]) : alongLine(a, n, S.ray(nx, ny));
      if (q) this.pose([q[0] - g[0], q[1] - g[1], z], this.turn);
      else this.redraw();
      return;
    }
    if (!to) {
      this.redraw();
      return;
    }
    let at = [to[0] - g[0], to[1] - g[1], to[2]];
    const D = [at[0] - this.from.at[0], at[1] - this.from.at[1]];
    if (!shift) this.axis = null;
    else {
      if (!this.axis && Math.hypot(...D) > 0.05)
        this.axis = [0, 90, this.turn, this.turn + 90]
          .map(a => rot([1, 0], a))
          .reduce((a, b) =>
            Math.abs(b[0] * D[0] + b[1] * D[1]) > Math.abs(a[0] * D[0] + a[1] * D[1]) + 1e-6
              ? b
              : a,
          );
      if (this.axis) {
        const k = this.axis[0] * D[0] + this.axis[1] * D[1];
        at = [this.from.at[0] + this.axis[0] * k, this.from.at[1] + this.axis[1] * k, z0];
      }
    }
    this.pose(at, this.turn);
  }
  // the spot under the pointer at the height of what is held, so that it stays under the pointer; a wall on the way stops it
  slide(nx, ny, z) {
    const S = this.scene(),
      { o, d } = S.ray(nx, ny),
      t = (z - o[2]) / d[2],
      h = S.struck(nx, ny, this.ids()),
      ok = Number.isFinite(t) && t > 0.05 && t < 300;
    if (h && (!ok || (h.far < t && Math.abs(h.n[2]) < 0.7))) return h.p.slice(0, 2);
    return ok ? [o[0] + d[0] * t, o[1] + d[1] * t] : null;
  }
  click(nx, ny, shift) {
    this.hover(nx, ny, shift);
    if (this.stage === 'grab') {
      if (!this.b) return;
      this.free = this.b.kind === 'face' && (this.r < 1.5 || this.hang(this.item) > 0);
      /* small things and hanging ones, held just anywhere, stand or hang wherever one points, by their middle */ const d =
        this.free ? [0, 0, 0] : this.b.p.map((v, i) => v - this.at[i]);
      this.grip = [...rot(d, -this.turn), d[2]];
      this.from = { at: [...this.at], turn: this.turn };
      this.stage = 'carry';
      this.b = null;
      this.scene().held = this.ids();
      this.tell('carry', this.item);
      this.redraw();
      return;
    }
    this.stage = this.b = this.grip = this.axis = this.lock = null;
    this.scene().held = null;
    this.tell(null);
    this.write();
    this.redraw();
  }
  // Tab: from now on only along the line from where the held spot was to where it is, until the next Tab
  tab() {
    if (this.stage !== 'carry') return;
    if (this.lock) this.lock = null;
    else {
      const a = this.spotAt(this.from.at, this.from.turn),
        b = this.spotAt(this.at, this.turn),
        D = [b[0] - a[0], b[1] - a[1]],
        l = Math.hypot(...D);
      if (l < 0.02) return;
      this.lock = { a: [a[0], a[1], b[2]], n: [D[0] / l, D[1] / l, 0], z: this.at[2] };
    }
    this.axis = null;
    this.tell(this.lock ? 'locked' : 'carry', this.item);
    if (this.q) this.hover(...this.q, false);
  }
  spotAt(at, turn) {
    const d = rot(this.grip, turn);
    return [at[0] + d[0], at[1] + d[1], at[2] + this.grip[2]];
  } // where the spot it is held by lies
  again(shift) {
    if (this.on && this.q && this.scene().viewKey() !== this.cam) this.hover(...this.q, shift);
  } // the view moved under a pointer that stands still
  // ---- turning. by: around the spot it is held by, or its own middle
  by(deg) {
    if (!this.item) return;
    if (this.stage === 'carry') {
      const a = rot(this.grip, this.turn),
        b = rot(this.grip, this.turn + deg);
      this.pose([this.at[0] + a[0] - b[0], this.at[1] + a[1] - b[1], this.at[2]], this.turn + deg);
      if (this.q) this.hover(...this.q, !!this.axis);
      return;
    }
    if (this.dragging) return;
    this.pose(this.at, this.turn + deg);
    clearTimeout(this.soon);
    this.soon = setTimeout(() => this.write(), 700);
  }
  // the arms and the arc: about the same size on the screen from near and far, on the side of the thing that faces the viewer, at its foot or, where that is out of view, higher up on it. While one drags, they stay as they are
  place() {
    if (this.dragging) return this.g;
    const S = this.scene(),
      c = S.active,
      eye = [c.position.x, -c.position.z, c.position.y],
      seen = p => {
        const q = S.project(p);
        return !!q && q[0] > 0.02 && q[0] < 0.98 && q[1] > 0.04 && q[1] < 0.9;
      };
    const H = [0, 0.25, 0.5, 0.75, 1].map(k => 0.03 + k * (this.top - this.at[2])),
      up = H.find(h => seen([this.at[0], this.at[1], this.at[2] + h])) ?? H[0],
      o = [this.at[0], this.at[1], this.at[2] + up],
      d = S.depth(o);
    if (!(d > 0.1)) return (this.g = null);
    const L = Math.max(0.3, Math.min(8, d * Math.tan((c.fov * Math.PI) / 360) * 0.36)),
      was = this.g,
      side = i => {
        const to = s => {
          const p = [...o];
          p[i] += s * L;
          return (seen(p) ? 0 : -20) + s * (eye[i] - o[i]) + (was?.s[i] === s ? 0.6 : 0);
        };
        return to(1) >= to(-1) ? 1 : -1;
      }; // they change sides only well past the middle
    return (this.g = { up, L, s: [side(0), side(1)] });
  }
  mid() {
    return [this.at[0], this.at[1], this.at[2] + this.g.up];
  }
  arm(i, k) {
    const p = this.mid();
    p[i] += this.g.s[i] * this.g.L * k;
    return p;
  }
  arc(by = 0) {
    const { s, L } = this.g,
      o = this.mid(),
      a = (Math.atan2(s[1], s[0]) * 180) / Math.PI;
    return Array.from({ length: 17 }, (_, i) => {
      const d = rot([L * ARC, 0], a - 33 + (66 * i) / 16 + by);
      return [o[0] + d[0], o[1] + d[1], o[2]];
    });
  }
  // what is under the pointer: 'x', 'y', 'turn' or null
  over(nx, ny) {
    let hot = null;
    if (this.item && !this.on && this.idle() && this.place()) {
      const S = this.scene(),
        c = S.canvas,
        W = c.clientWidth,
        H = c.clientHeight,
        m = [((nx + 1) / 2) * W, ((1 - ny) / 2) * H],
        px = p => {
          const q = S.project(p);
          return q && [q[0] * W, q[1] * H];
        };
      let best = 11;
      for (const [id, P] of /** @type {[string, any[]][]} */ ([
        ['x', [this.arm(0, 0.2), this.arm(0, 1.06)]],
        ['y', [this.arm(1, 0.2), this.arm(1, 1.06)]],
        ['turn', this.arc()],
      ])) {
        const Q = P.map(px);
        for (let i = 1; i < Q.length; i++) {
          const a = Q[i - 1],
            b = Q[i];
          if (!a || !b) continue;
          const u = [b[0] - a[0], b[1] - a[1]],
            t = Math.max(
              0,
              Math.min(
                1,
                ((m[0] - a[0]) * u[0] + (m[1] - a[1]) * u[1]) / (u[0] ** 2 + u[1] ** 2 || 1),
              ),
            ),
            d = Math.hypot(a[0] + u[0] * t - m[0], a[1] + u[1] * t - m[1]);
          if (d < best) {
            best = d;
            hot = id;
          }
        }
      }
    }
    if (hot !== this.hot) {
      this.hot = hot;
      this.redraw();
    }
    return hot;
  }
  angle(nx, ny) {
    const { o, d } = this.scene().ray(nx, ny),
      t = (this.at[2] + this.g.up - o[2]) / d[2];
    return Math.abs(d[2]) > 0.05 * Math.hypot(...d) && t > 0 && t < 300
      ? (Math.atan2(o[1] + d[1] * t - this.at[1], o[0] + d[0] * t - this.at[0]) * 180) / Math.PI
      : null;
  }
  press(nx, ny) {
    const id = this.over(nx, ny);
    if (!id) return false;
    const n = id === 'x' ? [1, 0, 0] : [0, 1, 0],
      a = this.mid(),
      p = id === 'turn' ? null : alongLine(a, n, this.scene().ray(nx, ny));
    if (id !== 'turn' && !p) return false;
    clearTimeout(this.soon);
    this.soon = 0;
    this.from = { at: [...this.at], turn: this.turn };
    this.rail = { a, n, p };
    this.a0 = id === 'turn' ? this.angle(nx, ny) : null;
    this.x0 = nx;
    this.q = [nx, ny];
    this.stage = id;
    this.redraw();
    return true;
  }
  drag(nx, ny, shift) {
    if (!this.dragging) return;
    this.q = [nx, ny];
    if (this.stage !== 'turn') {
      const { a, n, p } = this.rail,
        q = alongLine(a, n, this.scene().ray(nx, ny));
      if (!q) return;
      const D = q.map((v, i) => v - p[i]);
      if (Math.hypot(...D) < 100)
        this.pose(
          this.from.at.map((v, i) => v + D[i]),
          this.turn,
        );
      return;
    }
    const a = this.a0 === null ? null : this.angle(nx, ny);
    if (this.a0 !== null && a === null) return;
    const t = this.from.turn + (a === null ? (nx - this.x0) * 180 : a - this.a0);
    this.pose(this.at, shift ? Math.round(t / 90) * 90 : Math.round(t));
  }
  release() {
    if (!this.dragging) return;
    this.stage = null;
    this.write();
    this.redraw();
  }
  // ---- over the view. px(p): the spot on the picture, null behind the eye
  draw(g, px, k) {
    const { item, stage } = this;
    if (!item) return;
    g.save();
    g.lineCap = g.lineJoin = 'round';
    const two = (path, w = 2, dash) => {
        for (const [c, z] of /** @type {any[][]} */ ([
          ['rgba(255,255,255,.85)', w + 3],
          [BLUE, w],
        ])) {
          g.strokeStyle = c;
          g.lineWidth = z * k;
          g.setLineDash(dash && c === BLUE ? [5 * k, 5 * k] : []);
          g.beginPath();
          path();
          g.stroke();
        }
        g.setLineDash([]);
      },
      seg = (a, b, dash) => {
        const p = px(a),
          q = px(b);
        if (p && q)
          two(
            () => {
              g.moveTo(...p);
              g.lineTo(...q);
            },
            2,
            dash,
          );
      },
      dot = p => {
        const q = px(p);
        if (!q) return;
        g.beginPath();
        g.arc(...q, 4.5 * k, 0, 7);
        g.fillStyle = BLUE;
        g.fill();
        g.lineWidth = 1.5 * k;
        g.strokeStyle = '#fff';
        g.stroke();
      };
    const tag = (t, q) => {
      g.font = `600 ${14 * k}px system-ui`;
      const w = g.measureText(t).width + 18 * k,
        h = 25 * k;
      g.beginPath();
      g.roundRect(q[0] - w / 2, q[1] - h / 2, w, h, 7 * k);
      g.fillStyle = 'rgba(255,255,255,.96)';
      g.fill();
      g.strokeStyle = BLUE;
      g.lineWidth = 1.2 * k;
      g.stroke();
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#17211b';
      g.fillText(t, q[0], q[1] + k);
    };
    if (!this.on && this.idle() && this.place()) {
      // the two arms, the arc between them, and a number while one drags
      const lit = id => (stage ? stage === id : this.hot === id),
        path = (P, color, w, id) => {
          const Q = P.map(px);
          if (Q.includes(null)) return null;
          g.globalAlpha = stage && stage !== id ? 0.3 : 1;
          for (const [c, z] of [
            ['rgba(255,255,255,.9)', w + 3],
            [color, w],
          ]) {
            g.strokeStyle = c;
            g.lineWidth = z * k;
            g.beginPath();
            Q.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](...q));
            g.stroke();
          }
          return Q;
        };
      const head = (q, from, color) => {
        const a = Math.atan2(q[1] - from[1], q[0] - from[0]),
          R = 8 * k,
          at = (d, s) => [
            q[0] + Math.cos(a) * d - Math.sin(a) * s,
            q[1] + Math.sin(a) * d + Math.cos(a) * s,
          ];
        g.beginPath();
        g.moveTo(...at(R * 1.3, 0));
        g.lineTo(...at(-R * 0.5, R * 0.85));
        g.lineTo(...at(-R * 0.5, -R * 0.85));
        g.closePath();
        g.strokeStyle = 'rgba(255,255,255,.9)';
        g.lineWidth = 3 * k;
        g.stroke();
        g.fillStyle = color;
        g.fill();
      };
      const turned = stage === 'turn' ? this.turn - this.from.turn : 0,
        A = path(this.arc(turned), BLUE, lit('turn') ? 6 : 4, 'turn');
      if (A) {
        head(A[0], A[1], BLUE);
        head(A[16], A[15], BLUE);
      }
      for (const [i, id, color] of [
        [0, 'x', RED],
        [1, 'y', GREEN],
      ]) {
        const Q = path([this.mid(), this.arm(i, 1)], color, lit(id) ? 5 : 3, id);
        if (Q) head(Q[1], Q[0], color);
      }
      g.globalAlpha = 1;
      const o = px(this.mid());
      if (o) {
        g.beginPath();
        g.arc(...o, 4 * k, 0, 7);
        g.fillStyle = '#fff';
        g.fill();
        g.lineWidth = 1.5 * k;
        g.strokeStyle = '#17211b';
        g.stroke();
      }
      if (stage === 'turn' && A) tag(`${norm(this.turn)}°`, [A[8][0], A[8][1] - 28 * k]);
      else if (stage) {
        const q = px(this.arm(stage === 'x' ? 0 : 1, 1)),
          d = Math.hypot(this.at[0] - this.from.at[0], this.at[1] - this.from.at[1]);
        if (q && d > 0.01) tag(exact(d), [q[0], q[1] - 28 * k]);
      }
    }
    if (stage === 'grab') dot(this.at);
    if (stage === 'carry') {
      if (this.lock) guide(g, px, this.lock.a, this.lock.n, k);
      const a = this.spotAt(this.from.at, this.from.turn),
        b = this.spotAt(this.at, this.turn),
        way = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (way > 0.01) {
        seg(a, b);
        const p = px(a),
          q = px(b);
        if (p && q) tag(exact(way), [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - 18 * k]);
      }
      if (this.b && Math.hypot(...this.b.p.map((v, i) => v - b[i])) > 0.01) seg(b, this.b.p, true);
      dot(b);
    }
    if (this.b) {
      const q = px(this.b.p);
      if (q) caught(g, q, this.b.kind, k);
    }
    g.restore();
  }
}
