// The 3D view: doors, windows, shades and switches that move, and what a click on them does
import * as THREE from 'three';
import { REACH, T } from './space.js';

export const doors = /** @satisfies {ThisType<import('./scene.js').Scene>} */ ({
  // shift, at: a bolt that comes out and a turn that goes round, on a door that slides
  poseDoor(d) {
    for (const m of d.m) {
      const k = d.t;
      if (d.d.kind === 'slide') {
        m.position.set(d.d.by[0] * k, 0, -d.d.by[1] * k);
        if (d.d.into !== undefined) this.slats(m, d.d, k);
        else if (d.d.lift) {
          const [s, up] = this.rolled(m.userData.part.pos, d.d, k);
          m.scale.y = s;
          m.position.y = up;
        }
        if (d.d.shift) m.position.add(T([...d.d.shift, 0]).multiplyScalar(d.l));
        if (d.d.at) {
          const P = T(d.d.at);
          m.quaternion.setFromAxisAngle(
            T([...d.d.axis, 0]).normalize(),
            d.d.ang * (d.d.turns ? d.l : k),
          );
          m.position.add(P).sub(P.clone().applyQuaternion(m.quaternion));
        }
      } else {
        const P = T([...d.d.piv, 0]);
        const a = (d.d.hub ? d.d.swing : d.d.ang) * k,
          up = new THREE.Vector3(0, 1, 0);
        m.quaternion.setFromAxisAngle(up, a);
        m.position.copy(P).sub(P.clone().applyAxisAngle(up, a));
        if (d.d.hub) {
          const h = T(d.d.hub),
            q = new THREE.Quaternion().setFromAxisAngle(
              T([...d.d.axis, 0]).normalize(),
              d.d.ang * d.l,
            );
          m.position.add(h.clone().sub(h.clone().applyQuaternion(q)).applyQuaternion(m.quaternion));
          m.quaternion.multiply(q);
        }
      }
      const host = this.dyn.get(d.d.on);
      if (host) {
        const P = T([...host.d.piv, 0]),
          up = new THREE.Vector3(0, 1, 0),
          y = m.position.y;
        m.quaternion.setFromAxisAngle(up, host.d.ang * host.t);
        m.position.copy(P).sub(P.clone().applyAxisAngle(up, host.d.ang * host.t));
        m.position.y += y;
      }
    }
    for (const r of this.dyn.values()) if (r.d.on && r.d.on === d.d.key) this.poseDoor(r);
    this.R.shadowMap.needsUpdate = true;
  },
  // a curtain of slats that goes up into its box (`roll` with `into`): every slat rises until it is inside, and stays there, flat
  slats(m, d, k) {
    if (m.userData.up === k) return;
    m.userData.up = k;
    const g = m.geometry,
      a = g.attributes.position,
      { pos, idx } = m.userData.part,
      own = a.count === idx.length;
    for (let i = 0; i < a.count; i++)
      a.array[i * 3 + 1] = Math.min(pos[(own ? idx[i] : i) * 3 + 2] + d.lift * k, d.into);
    a.needsUpdate = true;
    g.computeBoundingBox();
    g.computeBoundingSphere();
  },
  // how far a piece has moved, as one number; on a door's own shade both movements count
  stood(m) {
    const d = this.dyn.get(m.userData.part.dyn?.key);
    return d ? d.t + 8 * (this.dyn.get(d.d.on)?.t || 0) : null;
  },
  // a shade that rolls up (`roll`): the cloth, which reaches its top, gets shorter from below, and the hem rises. How much a piece shrinks in height, and then moves up
  rolled(pos, d, k) {
    let lo = 1e9,
      hi = -1e9;
    for (let i = 2; i < pos.length; i += 3) {
      lo = Math.min(lo, pos[i]);
      hi = Math.max(hi, pos[i]);
    }
    if (hi < d.top - 0.02) return [1, d.lift * k];
    const s = Math.max(0.002, 1 - (d.lift * k) / (hi - lo));
    return [s, hi * (1 - s)];
  },
  // something large that tips about a level line (`flip`), such as a panel that swings down over an opening: the light follows it. Small levers do not matter to it
  tips(d, pos) {
    if (d.lift) return true;
    if (!d.at || !d.axis || d.turns || d.kind !== 'slide') return false;
    for (let c = 0; c < 3; c++) {
      let a = 1e9,
        b = -1e9;
      for (let i = c; i < pos.length; i += 3) {
        a = Math.min(a, pos[i]);
        b = Math.max(b, pos[i]);
      }
      if (b - a > 1.5) return true;
    }
    return false;
  },
  tipOver(v, d, k, o = [0, 0, 0]) {
    const [x, y] = d.axis,
      l = Math.hypot(x, y),
      u = [x / l, y / l, 0],
      c = Math.cos(d.ang * k),
      s = Math.sin(d.ang * k),
      out = v.slice();
    for (let i = 0; i < v.length; i += 3) {
      const p = [v[i] - o[0], v[i + 1] - o[1], v[i + 2] - o[2]],
        n = (p[0] * u[0] + p[1] * u[1]) * (1 - c),
        q = [u[1] * p[2], -u[0] * p[2], u[0] * p[1] - u[1] * p[0]];
      for (let j = 0; j < 3; j++) out[i + j] = o[j] + p[j] * c + q[j] * s + u[j] * n;
    }
    return out;
  },
  doorMoves(stand, which) {
    const b = this.baked,
      list = this.lightMeshes,
      moves = [];
    for (const i of which) {
      if (b.clear[i] && b.first[i]) return null;
      /* laid out with this glass door open: light is aimed at where it stood then */ const { d } =
          this.dyn.get(list[i].userData.part.dyn.key),
        k = stand[i] - b.first[i];
      if (this.tips(d, list[i].userData.part.pos)) return null;
      /* laid out anew */ moves.push({
        part: b.uid?.[i] ?? i,
        stand: stand[i],
        door: d.door,
        ...(d.kind === 'slide'
          ? { by: [d.by[0] * k, d.by[1] * k] }
          : { ang: (d.hub ? d.swing : d.ang) * k, piv: d.piv }),
      });
    }
    return moves;
  },
  // door leaves where they stand now; one that is still opening blocks the doorway until it is well out of the way
  leaves() {
    return [...this.dyn.values()]
      .filter(d => d.leaf && !d.d.hub && !d.d.on)
      .map(d => {
        const k = Math.abs(d.t) < 0.6 ? 0 : Math.sign(d.t),
          c = Math.cos(d.d.ang * k),
          s = Math.sin(d.d.ang * k),
          o = d.d.piv;
        return {
          ...d.leaf,
          ...(d.d.lift && { z0: d.leaf.z0 + d.d.lift * d.t }),
          door: d.d.door,
          shut: k === 0,
          P: d.leaf.P.map(p =>
            d.d.kind === 'slide'
              ? [p[0] + d.d.by[0] * k, p[1] + d.d.by[1] * k]
              : [
                  o[0] + (p[0] - o[0]) * c - (p[1] - o[1]) * s,
                  o[1] + (p[0] - o[0]) * s + (p[1] - o[1]) * c,
                ],
          ),
        };
      });
  },
  // the leaves of real doors, not of cupboards, showers and the like
  doorLeaves() {
    const m = this.model;
    if (this.doorsOf !== m) {
      this.doorsOf = m;
      this.doorIds = new Set(m.openings.filter(o => o.kind === 'door').map(o => o.id));
    }
    return this.leaves().filter(l => this.doorIds.has(l.door));
  },
  // the switch on a plate under the mouse
  paddleAt(nx, ny) {
    if (this.mode !== 'walk' || !this.model?.paddles?.length) return null;
    const cam = this.active,
      R = new THREE.Raycaster();
    cam.updateMatrixWorld();
    R.setFromCamera(new THREE.Vector2(nx, ny), cam);
    if (!this.model.paddles.some(p => R.ray.distanceToPoint(T(p.at)) < 0.2)) return null;
    /* looked at first, since pick goes through the whole house */ const c = this.pick(nx, ny);
    if (c?.part.kind !== 'asset' || Math.hypot(...c.at.map((v, i) => v - this.pos[i])) > 16)
      return null;
    const far = p => Math.hypot(...p.at.map((v, i) => v - c.at[i])),
      p = this.model.paddles.filter(p => p.plate === c.part.id).sort((a, b) => far(a) - far(b))[0];
    return p && far(p) < 0.16 ? { paddle: p } : null;
  },
  // the handle, knob or lock under the mouse, with some slack around small ones. A door without any is taken hold of anywhere
  handle(nx, ny, px = 9) {
    return this.xrayOn
      ? null
      : this.gripAt(nx, ny, px) || this.knobAt(nx, ny, px) || this.paddleAt(nx, ny);
  },
  knobAt(nx, ny, px) {
    if (!this.model || this.mode !== 'walk' || !this.knobs?.size) return null;
    const cam = this.active,
      R = new THREE.Raycaster();
    cam.updateMatrixWorld();
    R.setFromCamera(new THREE.Vector2(nx, ny), cam);
    const per = (2 * Math.tan((cam.fov * Math.PI) / 360)) / this.canvas.clientHeight;
    for (const [sets, l] of this.knobs) {
      const B = new THREE.Box3();
      for (const m of l) if (m.visible) B.union(m.geometry.boundingBox);
      if (B.isEmpty()) continue;
      const far = B.getCenter(new THREE.Vector3()).distanceTo(cam.position);
      if (far > 16) continue;
      const q = R.ray.intersectBox(B.expandByScalar(far * per * px), new THREE.Vector3());
      if (!q) continue;
      const c = this.pick(nx, ny);
      if (
        !c ||
        c.part.sets === sets ||
        T(c.at).distanceTo(cam.position) > q.distanceTo(R.ray.origin) - 0.05
      )
        return { sets };
    }
    return null;
  },
  gripAt(nx, ny, px) {
    if (!this.model || this.mode !== 'walk') return null;
    const cam = this.active,
      R = new THREE.Raycaster(),
      V = new THREE.Vector3(),
      B = new THREE.Box3(),
      M = new THREE.Matrix4(),
      ray = new THREE.Ray(),
      near = [];
    cam.updateMatrixWorld();
    R.setFromCamera(new THREE.Vector2(nx, ny), cam);
    const per = (2 * Math.tan((cam.fov * Math.PI) / 360)) / this.canvas.clientHeight;
    for (const m of this.grips) {
      if (!m.visible) continue;
      B.copy(m.geometry.boundingBox);
      const mid = B.getCenter(V).applyMatrix4(m.matrixWorld),
        far = mid.distanceTo(cam.position);
      if (far > REACH) continue;
      const off = R.ray.distanceToPoint(mid);
      if (!m.userData.whole) B.expandByScalar(far * per * px);
      ray.copy(R.ray).applyMatrix4(M.copy(m.matrixWorld).invert());
      if (B.containsPoint(ray.origin)) continue;
      const q = ray.intersectBox(B, new THREE.Vector3());
      if (q) near.push({ m, off, t: q.distanceTo(ray.origin) });
    }
    if (!near.length) return null;
    const c = this.pick(nx, ny),
      t = c ? T(c.at).distanceTo(cam.position) : 1e9,
      own = c?.part.dyn;
    if (t > REACH && !near.some(n => !n.m.userData.whole)) return null;
    const hit =
      near.find(n => n.m.userData.part === c?.part) ||
      near
        .filter(
          n =>
            !n.m.userData.whole &&
            n.t < REACH &&
            (n.t < t + 0.02 || own?.door === n.m.userData.part.dyn.door),
        )
        .sort((a, b) => a.off - b.off)[0];
    return hit ? hit.m.userData.part.dyn : null;
  },
  // moves what handle() found: opens or closes, turns a lock, or swings a cover aside
  operate(h) {
    if (h.hub) {
      this.open.set(h.turns, this.open.get(h.turns) ? 0 : 1);
      return;
    }
    const id = h.door,
      now = [...this.dyn.values()].filter(d => d.d.door === id),
      k = now.find(d => d.d.at),
      shut = !(this.open.get(id) ?? now[0]?.d.open),
      locked = k && this.open.get(k.d.turns);
    if (h.turns) {
      if (!shut || k?.t) return 'Close the door before locking it.';
      this.open.set(h.turns, locked ? 0 : 1);
      return locked ? 'Unlocked' : 'Locked';
    }
    if (locked) return 'It is locked. Click the small round lock below the pull.';
    if (now.length) {
      const { both: n, piv, open } = now[0].d;
      this.open.set(
        id,
        (this.open.get(id) ?? open)
          ? 0
          : n && (this.pos[0] - piv[0]) * n[0] + (this.pos[1] - piv[1]) * n[1] > 0
            ? -1
            : 1,
      );
      const own = this.model.lamps.filter(l => l.door === id);
      if (own.length) {
        for (const l of own) this.switched.delete(l.id);
        this.shine();
      }
    }
  },
});
