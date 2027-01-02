// The 3D view: soft light (light.js) as it comes in, laid on the house
import * as THREE from 'three';
import { keepShown } from './ahead.js';
import { clamp } from './space.js';

export const linear = hex => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b].map(v => Math.min(0.85, v * 0.95));
};

export const hashes = new WeakMap(),
  hashOf = a => {
    let h = hashes.get(a);
    if (h === undefined) {
      h = 7;
      for (let i = 0; i < a.length; i++) h = Math.imul(h ^ Math.round(a[i] * 1000), 16777619);
      hashes.set(a, h);
    }
    return h;
  }; // a kept model brings the same arrays again

export const softLight = /** @satisfies {ThisType<import('./scene.js').Scene>} */ ({
  // nothing moves, and the light is finished: time for things that may be needed later
  get calm() {
    const L = this.soft;
    return !(
      !L.chip ||
      L.solver !== L.chip ||
      !L.whole ||
      L.owed ||
      L.quiet ||
      L.waiting ||
      this.fade ||
      this.keys.size ||
      !this.baked?.own ||
      this.wantLight !== this.baked.h ||
      [...this.dyn.values()].some(d => d.going)
    );
  },
  // trace the soft light again: after an edit, or when a door has moved
  relight() {
    this.ahead.clear();
    const M = this.model,
      meshes = this.root.children.filter(m => m !== this.ground && !m.userData.part.plant),
      { parts, h, kept } = this.lightParts(
        meshes,
        this.root.children.filter(m => m.userData.part.proxy),
      ),
      { keys, spots, stand } = kept;
    this.beams(M.lamps);
    const on = this.lampsOn();
    this.shine(on);
    this.lightMeshes = meshes;
    this.tex ||= this.gridTexture(new Uint16Array([0x3555, 0x3555, 0x3555, 0x3c00]), 1, 1);
    if (this.baked?.h === h) {
      this.wantLight = h;
      this.placeLight(this.baked.luv);
      if (this.soft.waiting) this.soft.keep();
      this.soft.sun(this.dir, on);
      return;
    } // an edit that changes nothing visible keeps its light
    if (
      this.baked &&
      this.baked.h === this.wantLight &&
      this.soft.whole &&
      !this.soft.waiting &&
      this.soft.now?.done
    )
      this.lights.put({ ...this.baked, sky: this.soft.sky, baked: this.baked, now: this.soft.now });
    const show = b => {
        const old = this.tex;
        this.fade = null;
        if (this.unlit) this.unlit.img = null;
        /* belongs to another layout */ this.tex = this.gridTexture(b.img, b.width, b.height);
        this.baked = {
          ...kept,
          luv: b.luv,
          first: b.first || stand,
          uid: b.uid,
        };
        this.placeLight(b.luv);
        old?.dispose();
        this.lit = (this.lit || 0) + 1;
        this.dirty = true;
      },
      bake = ({ dir, on }, quiet) => {
        this.soft.bake(parts, dir, M.lamps, on, show, quiet);
      },
      sky = { dir: this.dir, on },
      again = this.lights.take(h, sky);
    if (again) {
      // shown a moment ago
      const old = this.tex,
        { now, baked } = again;
      this.fade = this.freed = null;
      this.fresh = false;
      this.wantLight = h;
      this.baked = baked;
      this.tex = this.gridTexture(now.img, now.width, now.img.length / 4 / now.width);
      for (const d of this.dyn.values()) if (!d.going) d.lent = false;
      this.placeLight(baked.luv);
      old?.dispose();
      this.lit = (this.lit || 0) + 1;
      this.dirty = true;
      this.soft.restore(now, sky, s => bake(s, true));
      return;
    }
    // only what was nearly black is brightened: doing more than that came out further from the true light
    if (this.freed?.length && this.soft.uncover(this.freed)) this.showLight(this.soft.now.img);
    this.freed = null;
    if (this.fresh || [...meshes, this.ground].some(m => !m.geometry.attributes.uv1))
      this.placeLight(this.borrow(keys, spots, meshes), true);
    this.fresh = false;
    if (this.wantLight === h && this.soft.waiting) return;
    this.wantLight = h;
    bake(sky); // the view goes on with the old light until the grids are laid out
  },
  // another picture of the light, over what shows now: at once, or softly, over some half a second
  showLight(img, soft) {
    if (this.unlit) {
      this.unlit.img = img;
      return;
    } // kept back until all of it is there (`veiling`)
    const I = this.tex.image,
      doors = [...(this.dyn?.values() || [])];
    if (soft && doors.some(d => d.going)) {
      this.owed = img;
      return;
    } // light for how a door stood before it moved on: what comes after it stops counts
    this.owed = null;
    this.fade = null;
    if (soft && I.data.length === img.length) {
      const from = I.data.slice();
      let ok = true;
      if (doors.some(d => d.lent)) {
        // faces that borrow light go back to their own places, with what they show now
        this.lightMeshes.forEach((m, k) => {
          const uv = m.geometry.attributes.uv1?.array,
            own = this.baked?.luv[k];
          if (uv && own && uv !== own && uv.length === own.length) keepShown(from, I, own, uv);
        });
        ok = this.unlift();
      }
      if (ok) {
        this.fade = { from, to: img, t: 0 };
        I.data = from.slice();
        this.tex.needsUpdate = true;
        this.dirty = true;
        return;
      }
    }
    I.data = img;
    this.unlift();
    this.lit = (this.lit || 0) + 1;
    this.tex.needsUpdate = true;
    this.dirty = true;
  },
  fading(dt) {
    const { from, to } = this.fade,
      t = (this.fade.t += dt / (this.slow ? 1.2 : 0.6));
    if (t >= 1) return this.showLight(to);
    const q = t * t * (3 - 2 * t),
      d = this.tex.image.data;
    for (let i = 0; i < d.length; i++) d[i] = from[i] + (to[i] - from[i]) * q;
    /* half floats count up evenly with the logarithm of the light, near enough: even steps for the eye */
    this.tex.needsUpdate = true;
    this.dirty = true;
  },
  // finished light, all of it showing: for pictures and photos
  async settled() {
    await this.soft.settled();
    if (this.unlit) this.reveal();
    if (this.rise < 1) this.raise(1);
    if (this.fade) this.showLight(this.fade.to);
  },
  // doors have moved, nothing else: their pieces take their grids along, and only light that passes there is worked out again. `first` = how they stood when the grids were laid out, `stand` = at the last light
  shiftLight() {
    const b = this.baked;
    if (!b?.own || this.wantLight !== b.h || this.soft.waiting) return false;
    const stand = this.lightMeshes.map(m => this.stood(m)),
      moves = this.doorMoves(
        stand,
        stand.flatMap((s, i) => (s === b.stand[i] ? [] : [i])),
      );
    if (!moves) return false;
    if (!moves.length) return true;
    if (!this.soft.move(moves, this.lampsOn())) return false;
    b.stand = stand;
    b.h = this.wantLight = this.mixed(b);
    return true;
  },
  // how to take a door to its other state and back, for ahead.js; null if only a new layout can
  doorAhead(door, goal) {
    const all = [...this.dyn.values()],
      own = all.filter(d => d.d.door === door),
      keys = new Set(own.map(d => d.d.key)),
      which = this.lightMeshes.flatMap((m, i) => {
        const k = m.userData.part.dyn?.key;
        return keys.has(k) || keys.has(this.dyn.get(k)?.d.on) ? [i] : [];
      }),
      stand = () => this.lightMeshes.map(m => this.stood(m)),
      was = own.map(d => d.t),
      open = this.open.get(door),
      back = this.doorMoves(stand(), which);
    own.forEach(d => (d.t = goal));
    this.open.set(door, goal);
    const moves = this.doorMoves(stand(), which),
      on = this.lampsOn();
    own.forEach((d, i) => (d.t = was[i]));
    if (open === undefined) this.open.delete(door);
    else this.open.set(door, open);
    return back?.length && moves ? { moves, back, on } : null;
  },
  // where each corner of each surface sits in the picture of the light; the last one is the ground
  placeLight(luv, lent) {
    this.lightMeshes.forEach((m, k) => {
      const g = m.geometry;
      if (!lent && g.attributes.lent) g.deleteAttribute('lent');
      if (g.attributes.uv1?.array !== luv[k])
        g.setAttribute('uv1', new THREE.BufferAttribute(luv[k], 2));
    });
    const G = this.groundData,
      q = luv.at(-1),
      xs = [q[0], q[2]],
      ys = [q[1], q[5]],
      mid = this.box.getCenter(new THREE.Vector3());
    this.ground.geometry.setAttribute(
      'uv1',
      new THREE.Float32BufferAttribute(
        G.idx.flatMap(v => [
          G.pos[v * 3] < mid.x ? xs[0] : xs[1],
          G.pos[v * 3 + 1] < -mid.z ? ys[0] : ys[1],
        ]),
        2,
      ),
    );
    this.setLightMap(this.tex);
    for (const d of this.dyn.values()) if (d.lent) this.lift(d);
  },
  gridTexture(img, w, h) {
    const t = new THREE.DataTexture(img, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.channel = 1;
    t.needsUpdate = true;
    return t;
  },
  setLightMap(t) {
    for (const [n, m] of this.mats)
      if (
        !(this.model.materials[n].opacity < 0.5) &&
        !this.model.materials[n].leaf &&
        !this.model.materials[n].bark
      ) {
        if (!m.lightMap) m.needsUpdate = true;
        m.lightMap = t;
      }
    const g = this.ground.material;
    if (!g.lightMap) g.needsUpdate = true;
    g.lightMap = t;
  },
  // a door that starts to move shows faces that were shut in, the leaf's own and what stands behind it, and those are black until new light is there. Meanwhile they borrow light: the leaf from its other side, the rest a dimmer one
  lift(d) {
    const img = this.tex?.image,
      D = img?.data;
    if (!D || !this.baked) return;
    const half = h => {
      const e = (h >> 10) & 31,
        f = h & 1023;
      return e ? 2 ** (e - 15) * (1 + f / 1024) : f / 2 ** 24;
    };
    const faces = m => {
      // the pieces of a mesh that hang together, with a spot in the picture of the light and how bright it is there
      const a = m.geometry.attributes.uv1,
        p = m.userData.part;
      if (!a || this.model.materials[p.mat].opacity < 0.5) return [];
      const up = Int32Array.from({ length: p.pos.length / 3 }, (_, i) => i),
        top = i => {
          while (up[i] !== i) i = up[i] = up[up[i]];
          return i;
        };
      for (let i = 0; i < p.idx.length; i += 3)
        for (const j of [1, 2]) up[top(p.idx[i + j])] = top(p.idx[i]);
      const all = new Map();
      for (let i = 0; i < a.count; i++) {
        const t = top(p.idx[i]),
          f = all.get(t) || all.set(t, { m, v: [], x0: 9, x1: -9, y0: 9, y1: -9 }).get(t),
          x = a.getX(i),
          y = a.getY(i);
        f.v.push(i);
        f.x0 = Math.min(f.x0, x);
        f.x1 = Math.max(f.x1, x);
        f.y0 = Math.min(f.y0, y);
        f.y1 = Math.max(f.y1, y);
      } // the mesh has every triangle's corners to itself: corner i is p.idx[i]
      for (const f of all.values()) {
        f.flat = f.v.length <= 6;
        if (f.flat) {
          f.x = (f.x0 + f.x1) / 2;
          f.y = (f.y0 + f.y1) / 2;
        } else {
          const i = f.v[f.v.length >> 1];
          f.x = a.getX(i);
          f.y =
            a.getY(
              i,
            ); /* a rounded piece has several grids: the middle between them is somewhere else */
        }
        const o =
          (clamp((f.y * img.height) | 0, 0, img.height - 1) * img.width +
            clamp((f.x * img.width) | 0, 0, img.width - 1)) *
          4;
        f.l = half(D[o]) * 0.21 + half(D[o + 1]) * 0.72 + half(D[o + 2]) * 0.07;
        if (p.weave?.length) {
          const l = [];
          for (let q = 0; q < f.v.length; q += Math.max(1, f.v.length >> 5))
            l.push(
              half(
                D[
                  (clamp((a.getY(f.v[q]) * img.height) | 0, 0, img.height - 1) * img.width +
                    clamp((a.getX(f.v[q]) * img.width) | 0, 0, img.width - 1)) *
                    4 +
                    1
                ],
              ),
            );
          f.l = l.sort((a, b) => a - b)[l.length >> 1];
        } /* cloth and other curved sheets: what most of it has */
      }
      return [...all.values()];
    };
    const give = (dark, { x, y }) => {
        for (const m of new Set(dark.map(f => f.m))) {
          const c = m.geometry.attributes.uv1.array.slice();
          for (const f of dark)
            if (f.m === m)
              for (const i of f.v) {
                c[i * 2] = x;
                c[i * 2 + 1] = y;
              }
          m.geometry.setAttribute('uv1', new THREE.BufferAttribute(c, 2));
        }
      },
      near = (l, to) =>
        l.reduce((a, b) => (Math.abs(Math.log(a.l / to)) < Math.abs(Math.log(b.l / to)) ? a : b));
    const own = d.m.flatMap(faces),
      leaf = own.filter(f => !f.m.userData.part.dyn.grip && f.flat),
      most = Math.max(0, ...leaf.map(f => f.l)),
      lit = leaf.filter(f => f.l > most * 0.12);
    if (!(most > 0)) return;
    const mid = Math.exp(lit.reduce((s, f) => s + Math.log(f.l), 0) / lit.length);
    give(
      own.filter(f => !(f.l > most * 0.12)),
      near(lit, mid),
    );
    const box = new THREE.Box3();
    for (const m of d.m) box.union(m.geometry.boundingBox);
    box.expandByScalar(2.2);
    const by = this.root.children
        .filter(
          m =>
            m !== this.ground &&
            !m.userData.part.dyn &&
            !m.userData.part.plant &&
            m.geometry.boundingBox?.intersectsBox(box),
        )
        .flatMap(faces),
      V = new THREE.Vector3(),
      opens = Math.abs(this.open.get(d.d.door) ?? d.d.open) > Math.abs(d.t),
      all = f => {
        for (let i = 1; i < 6; i++)
          for (let j = 1; j < 6; j++) {
            const o =
              (clamp(((f.y0 + ((f.y1 - f.y0) * i) / 6) * img.height) | 0, 0, img.height - 1) *
                img.width +
                clamp(((f.x0 + ((f.x1 - f.x0) * j) / 6) * img.width) | 0, 0, img.width - 1)) *
              4;
            if (half(D[o + 1]) > mid * 0.06) return false;
          }
        return true;
      } /* dark all over, not only in its middle, as a wall behind a cabinet is */,
      shut = !opens
        ? []
        : by.filter(
            f =>
              f.l < mid * 0.06 &&
              all(f) &&
              box.containsPoint(V.fromBufferAttribute(f.m.geometry.attributes.position, f.v[0])),
          );
    give(shut, near([...lit, ...by.filter(f => f.l > mid * 0.1 && f.flat)], mid * 0.35));
  },
  // the new light has come: every surface back to its own
  unlift() {
    const l = [...(this.dyn?.values() || [])];
    if (
      !this.baked ||
      this.wantLight !== this.baked.h ||
      this.soft.waiting ||
      !l.some(d => d.lent) ||
      l.some(d => d.going)
    )
      return !l.some(d => d.lent);
    for (const d of l) d.lent = false;
    this.placeLight(this.baked.luv);
    return true;
  },
});
