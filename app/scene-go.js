// The 3D view: where to stand to see something, and going there
import { sides, away } from './front.js';
import * as THREE from 'three';
import { aim3, centersOf, edgesOf } from './measure.js';
import { EYE, isOf, T, clamp, inPoly } from './space.js';

export const going = /** @satisfies {ThisType<import('./scene.js').Scene>} */ ({
  // takes the user to what is selected (user): in Walk to a spot a few feet in front of it (front.js), looking at it; in Overview the camera comes near and keeps its direction
  visit() {
    const to = this.sel.length && this.spotBefore();
    if (!to) return;
    if (this.mode !== 'walk') {
      const { target, object: cam } = this.orbit,
        back = cam.position.clone().sub(target),
        far = clamp(
          (to.size * 0.9) / Math.tan((cam.fov * Math.PI) / 360),
          6,
          Math.max(6, back.length()),
        ),
        at = T(to.at);
      this.glide = {
        t: 0,
        target: [target.clone(), at],
        eye: [cam.position.clone(), at.clone().add(back.setLength(far))],
      };
      return;
    }
    const e = [to.eye[0], to.eye[1], to.eye[2] + this.eyeUp - this.duck],
      d = to.at.map((v, i) => v - e[i]),
      turn = Math.atan2(-d[0], d[1]) - this.yaw;
    this.air = this.perch = false;
    this.glide = {
      t: Math.hypot(...to.eye.map((v, i) => v - this.pos[i])) > 40 ? 1 : 0, // not a flight over the whole lot
      pos: [[...this.pos], to.eye],
      yaw: this.yaw,
      pitch: this.pitch,
      dy: Math.atan2(Math.sin(turn), Math.cos(turn)),
      dp: clamp(Math.atan2(d[2], Math.hypot(d[0], d[1])), -1.5, 1.5) - this.pitch,
    };
  },
  // { eye, at, size } for what is selected, or null
  spotBefore() {
    const b = new THREE.Box3(),
      one = this.sel.length === 1 ? this.sel[0] : null,
      mine = p => this.sel.some(s => p.id === s.id && p.kind === s.kind);
    if (!this.xrayOn)
      for (const m of this.root.children)
        if (mine(m.userData.part)) {
          m.updateMatrixWorld();
          b.expandByObject(m);
        }
    if (b.isEmpty()) for (const s of this.sel) if (s.at) b.expandByPoint(T(s.at));
    if (b.isEmpty()) return null;
    let lo = [b.min.x, -b.max.z, b.min.y],
      hi = [b.max.x, -b.min.z, b.max.y];
    const small = () => Math.max(hi[0] - lo[0], hi[1] - lo[1]) <= 12;
    // of a wall, a floor, a roof or something else large one wants the place that was clicked
    if (one?.at && (one.kind === 'wall' || !small())) {
      lo = lo.map((v, i) => Math.max(v, one.at[i] - 2));
      hi = hi.map((v, i) => Math.min(v, one.at[i] + 2));
    }
    const at = lo.map((v, i) => (v + hi[i]) / 2),
      half = lo.map((v, i) => (hi[i] - v) / 2),
      size = Math.hypot(...half),
      room = p => this.roomAt(p)?.id,
      cam = new THREE.PerspectiveCamera(this.cam.fov, this.cam.aspect),
      spots = [];
    for (const { dir, q } of sides(this.model, one, lo, hi, this.pos)) {
      const deep = Math.abs(dir[0]) * half[0] + Math.abs(dir[1]) * half[1],
        across = 2 * (Math.abs(dir[1]) * half[0] + Math.abs(dir[0]) * half[1]),
        d = away(across, 2 * half[2], this.cam.fov, this.cam.aspect);
      for (const k of [1, 0.7, 0.45]) {
        const l = deep + Math.max(2, d * k),
          x = at[0] + dir[0] * l,
          y = at[1] + dir[1] * l,
          z = this.groundAt(x, y, lo[2]),
          [px, py] = this.push(x, y, z);
        if (Math.hypot(px - x, py - y) > 0.4) continue; // no room to stand
        const near = [at[0] + dir[0] * (deep + 0.5), at[1] + dir[1] * (deep + 0.5), z + 1];
        const known = q > 8 && /^(wall|door|window|opening)$/.test(one.kind), // no need to see its very middle: an open door leaves a hole there
          same = room(near) === room([px, py, z + 1]);
        spots.push({
          eye: [px, py, z + EYE],
          known,
          q: q + k / 2 - (same ? 0 : known ? 0.5 : 6),
        });
      }
    }
    spots.sort((a, b) => b.q - a.q);
    // the first from which it can be seen
    for (const s of spots.slice(0, 14)) {
      if (this.xrayOn) break;
      if (s.known) return { eye: s.eye, at, size };
      cam.position.copy(T(s.eye));
      cam.lookAt(T(at));
      cam.updateMatrixWorld();
      // its middle, or a spot above, below or beside that, as of a shelf behind the front of another thing
      for (const [u, v] of [
        [0, 0],
        [0, 0.6],
        [0, -0.6],
        [0.6, 0],
        [-0.6, 0],
      ]) {
        const a = [at[0] + half[0] * u, at[1] + half[1] * u, at[2] + half[2] * v],
          n = T(a).project(cam),
          h = this.pick(n.x, n.y, cam, false) || this.pick(n.x, n.y, cam);
        if (h && mine(h.part)) return { eye: s.eye, at, size };
      }
    }
    if (spots.length) return { eye: spots[0].eye, at, size };
    const l = Math.hypot(half[0], half[1]) + 3,
      a = Math.atan2(this.pos[1] - at[1], this.pos[0] - at[0]),
      p = [at[0] + Math.cos(a) * l, at[1] + Math.sin(a) * l];
    return { eye: [...p, this.groundAt(...p, lo[2]) + EYE], at, size };
  },
  // the floor below a thing, never the top of a table or a bed
  groundAt(x, y, z) {
    const was = this.through;
    this.through = true;
    try {
      return this.floorAt(x, y, z);
    } finally {
      this.through = was;
    }
  },
  gliding(dt) {
    const g = this.glide;
    if (!!g.pos !== (this.mode === 'walk')) return (this.glide = null);
    g.t = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : Math.min(1, g.t + dt / 0.6);
    const k = g.t * g.t * (3 - 2 * g.t);
    if (g.pos) {
      this.pos = g.pos[0].map((v, i) => v + (g.pos[1][i] - v) * k);
      this.yaw = g.yaw + g.dy * k;
      this.pitch = g.pitch + g.dp * k;
      this.aim();
    } else {
      this.orbit.target.lerpVectors(.../** @type {[THREE.Vector3, THREE.Vector3]} */ (g.target), k);
      this.orbit.object.position.lerpVectors(
        .../** @type {[THREE.Vector3, THREE.Vector3]} */ (g.eye),
        k,
      );
      this.orbit.update();
      this.dirty = true;
    }
    if (g.t === 1) {
      this.glide = null;
      this.onChange();
    }
  },
  // for the ruler (measure.js): the eye, the pointer and everything it could catch, in house feet. Doors count where they stand; plants do not
  // only, but: the id of a thing of the user's to look at alone, or to look past
  spot(nx, ny, only = null, but = null) {
    if (!this.model) return null;
    const cam = this.active;
    cam.updateMatrixWorld();
    const e = cam.matrixWorld.elements,
      h = i => [e[i], -e[i + 2], e[i + 1]],
      t = Math.tan((cam.fov * Math.PI) / 360),
      at = p => {
        const o = new Float32Array(p.length);
        for (let i = 0; i < p.length; i += 3) {
          o[i] = p[i];
          o[i + 1] = -p[i + 2];
          o[i + 2] = p[i + 1];
        }
        return o;
      };
    const solid = m => {
      m.updateMatrixWorld();
      const key = m.matrixWorld.elements.map(v => v.toFixed(5)).join(),
        was = this.solids.get(m);
      if (was?.key === key && was.g === m.geometry) return was;
      let g = m.geometry.clone().applyMatrix4(m.matrixWorld);
      if (g.index) g = g.toNonIndexed();
      const P = at(g.attributes.position.array),
        b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
      for (let i = 0; i < P.length; i++) {
        const k = i % 3;
        if (P[i] < b[k]) b[k] = P[i];
        if (P[i] > b[k + 3]) b[k + 3] = P[i];
      }
      const p = m.userData.part;
      let E, C;
      const s = {
        key,
        g: m.geometry,
        P,
        box: b,
        both: m.material.side === THREE.DoubleSide,
        on: p ? `${p.kind} "${p.id}"` : 'the frame',
        edges: () => (E ||= P.length < 2e5 ? edgesOf(P) : []),
        centers: () => (C ||= P.length < 2e5 ? centersOf(P) : []),
      };
      this.solids.set(m, s);
      return s;
    };
    const L = this.xrayOn
      ? this.xray.wood
      : this.root.children.filter(
          m =>
            m.visible &&
            !m.userData.part.plant &&
            m.userData.part.kind !== 'tree' &&
            (!only || isOf(m, only)) &&
            !(but && isOf(m, but)),
        );
    return aim3(
      {
        o: [cam.position.x, -cam.position.z, cam.position.y],
        r: h(0),
        u: h(4),
        f: h(8).map(v => -v),
        x: nx * t * cam.aspect,
        y: ny * t,
        s: (2 * t) / this.canvas.clientHeight,
      },
      L.map(solid),
    );
  },
  aim() {
    const p = this.pos;
    this.cam.position.copy(
      T([p[0], p[1], p[2] - EYE + Math.max(0.4, EYE + this.eyeUp - this.duck)]),
    ); // eyeUp (not lift, which is what opens doors): the photobook's height slider; it too moves only the view
    // crouching lowers only the view: the body goes on walking and bumping into things at full height
    this.cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    this.dirty = true;
  },
  place(eye, target) {
    this.glide = null;
    this.air = this.perch = false;
    this.duck = 0;
    this.pos = [...eye];
    const d = T(target).sub(T(eye));
    this.yaw = Math.atan2(-d.x, -d.z);
    this.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
    this.aim();
    this.onChange();
  },
  // a good place to look at something from: tries a ring of spots and keeps the clearest
  viewOf(name) {
    const M = this.model,
      [k, ...rest] = name.split(' '),
      match = M.parts.filter(p => p.id === name),
      ps = match.length ? match : M.parts.filter(p => p.kind === k && p.id === rest.join(' '));
    if (!ps.length)
      throw new Error(
        `Nothing is called "${name}". Names: ${[...new Set(M.parts.map(p => `${p.kind} ${p.id}`))].slice(0, 80).join(', ')}`,
      );
    const kind = ps[0].kind,
      id = ps[0].id,
      lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (const p of ps.filter(p => p.kind === kind))
      for (let i = 0; i < p.pos.length; i++) {
        lo[i % 3] = Math.min(lo[i % 3], p.pos[i]);
        hi[i % 3] = Math.max(hi[i % 3], p.pos[i]);
      }
    const c = lo.map((v, i) => (v + hi[i]) / 2),
      size = Math.hypot(...lo.map((v, i) => hi[i] - v));
    let best = null;
    const keep = this.root.children.map(m => m.visible);
    this.root.children.forEach(m => (m.visible = true));
    for (const s of [1, 0.7, 0.45])
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2,
          d = clamp(size * 1.1, 4, 60) * s,
          x = c[0] + Math.cos(a) * d,
          y = c[1] + Math.sin(a) * d,
          lv = M.levels.filter(l => l.z <= c[2] + 0.5).pop() || M.levels[0],
          fz = this.floorAt(x, y, lv ? lv.z : 0),
          e = [x, y, fz + EYE];
        if (M.solids.some(q => q.z1 > e[2] && q.z0 < e[2] && inPoly(q.P, x, y))) continue;
        const cam = new THREE.PerspectiveCamera(65, 1.6);
        cam.position.copy(T(e));
        cam.lookAt(T(c));
        let see = 0;
        for (const [u, v] of [
          [0, 0],
          [0.2, 0],
          [-0.2, 0],
          [0, 0.2],
          [0, -0.2],
        ]) {
          const h = this.pick(u, v, cam, false);
          if (h?.part.id === id && h.part.kind === kind) see++;
        }
        const q = see * 10 + s * 3 + (this.roomAt(e) ? 2 : 0);
        if (see && (!best || q > best.q)) best = { q, eye: e, target: c };
      }
    this.root.children.forEach((m, i) => (m.visible = keep[i]));
    if (best) return best;
    const d = Math.max(8, size * 1.2);
    return { eye: [c[0] + d * 0.6, c[1] - d * 0.8, hi[2] + d * 0.5], target: c };
  },
  viewIn(name) {
    const r = this.model.rooms.find(r => r.id === name || r.name === name);
    if (!r)
      throw new Error(
        `No room is called "${name}". Rooms: ${this.model.rooms.map(r => r.id).join(', ')}`,
      );
    const xs = r.outline.map(p => p[0]),
      ys = r.outline.map(p => p[1]),
      z = r.z + EYE,
      B = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    let best = null; // stand near a corner and look along the longest clear line
    for (const x of [B[0] + 1.6, B[2] - 1.6])
      for (const y of [B[1] + 1.6, B[3] - 1.6]) {
        const [px, py] = this.push(x, y, r.z);
        if (!inPoly(r.outline, px, py)) continue;
        const t = [B[0] + B[2] - px, B[1] + B[3] - py],
          d = Math.hypot(t[0] - px, t[1] - py);
        if (!best || d > best.d) best = { d, eye: [px, py, z], target: [...t, z - 1.2] };
      }
    const c = [(B[0] + B[2]) / 2, (B[1] + B[3]) / 2];
    return best || { eye: [...c, z], target: [c[0], c[1] + 5, z - 0.5] };
  },
});
