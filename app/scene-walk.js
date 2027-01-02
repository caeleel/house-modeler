// The 3D view: walking, standing and bumping into things
import * as THREE from 'three';
import { EYE, isOf, T, H, clamp, inPoly } from './space.js';

export const walking = /** @satisfies {ThisType<import('./scene.js').Scene>} */ ({
  // ---- things from the library: a preview that follows the mouse, and where it can stand
  // a spot under the mouse with something flat to stand on. Pointing at a wall gives the floor in front of it; r = how much room the thing needs. Plants and glass are looked through
  standing(nx, ny, r = 0.5, hang = 0, cam = this.active) {
    // hang: it hangs that far down from whatever is above the spot
    const R = new THREE.Raycaster();
    cam.updateMatrixWorld();
    R.setFromCamera(new THREE.Vector2(nx, ny), cam);
    const h = R.intersectObjects(
      this.root.children.filter(
        m =>
          m.visible &&
          !(this.held && isOf(m, this.held)) &&
          !m.userData.part.plant &&
          !(this.model.materials[m.userData.part.mat]?.opacity < 0.5),
      ),
    )[0];
    if (!h) return null;
    let p = H(h.point);
    const n = H(h.face.normal.clone().transformDirection(h.object.matrixWorld));
    if (n[2] < 0.7) {
      const l = Math.hypot(n[0], n[1]) || 1,
        d = n[0] * (cam.position.x - h.point.x) - n[1] * (cam.position.z - h.point.z) < 0 ? -1 : 1;
      p = [p[0] + (n[0] / l) * d * (r + 0.02), p[1] + (n[1] / l) * d * (r + 0.02), p[2]];
      p[2] = this.floorAt(...p);
    }
    if (hang) {
      const up = new THREE.Raycaster(
        T([p[0], p[1], p[2] + 0.2]),
        new THREE.Vector3(0, 1, 0),
        0,
        40,
      );
      up.camera = cam;
      const c = up.intersectObjects(
        this.root.children.filter(m => m.visible && !m.userData.part.plant),
      )[0];
      return c ? [p[0], p[1], p[2] + 0.2 + c.distance - hang] : null;
    }
    return [...this.push(p[0], p[1], p[2], r), p[2]];
  },

  // ---- moving about
  // the highest floor within a foot's width, so thresholds and small gaps between floors do not swallow anyone
  floorAt(x, y, z) {
    return Math.max(
      ...[
        [0, 0],
        [0.3, 0],
        [-0.3, 0],
        [0, 0.3],
        [0, -0.3],
      ].map(([a, b]) => this.floorUnder(x + a, y + b, z)),
    );
  },
  floorUnder(x, y, z) {
    let best = this.model.site.ground;
    for (const f of this.model.floors)
      if (
        f.z <= z + 1.2 &&
        f.z > best &&
        inPoly(f.P, x, y) &&
        !f.holes.some(
          h =>
            x > Math.min(h[0], h[2]) &&
            x < Math.max(h[0], h[2]) &&
            y > Math.min(h[1], h[3]) &&
            y < Math.max(h[1], h[3]),
        )
      )
        best = f.z;
    for (const s of this.model.ramps)
      if (inPoly(s.P, x, y)) {
        const h =
          s.z0 +
          clamp(((x - s.from[0]) * s.u[0] + (y - s.from[1]) * s.u[1]) / s.L, 0, 1) * (s.z1 - s.z0);
        if (h <= z + (s.ground ? 3 : 1.2) && h > best)
          best = h; /* whoever got below the sidewalk comes up again */
      }
    for (const s of this.firm()) if (s.z1 < z + 1 && s.z1 > best && inPoly(s.P, x, y)) best = s.z1;
    return best;
  }, // anything low enough to step over can also be stood on
  // inside the ground or another solid (after a fall, or an edit that put something here): the top of it, to be lifted onto
  buried(x, y, z) {
    const s = this.firm().filter(
      s => s.z0 < z + 2 && s.z1 > z + 2 && s.z1 < z + 8 && inPoly(s.P, x, y),
    );
    return s.length ? Math.max(...s.map(s => s.z1)) : null;
  },
  // one step from a to b: no walking off a drop of more than 3 ft; slide along its edge instead
  step(a, b, z) {
    const ok = p => this.floorAt(...p, z) > z - 3;
    if (this.floorAt(...a, z) <= z - 3) return b;
    return [b, [b[0], a[1]], [a[0], b[1]]].find(ok) || a;
  },
  // what stops people: everything, or nothing at all in ghost mode (user)
  firm() {
    return this.through ? [] : this.model.solids;
  },
  setThrough(on) {
    this.through = on;
    if (on || !this.model) return;
    // whoever stands inside something is moved out beside it, not lifted on top
    for (let i = 0; i < 4; i++)
      [this.pos[0], this.pos[1]] = this.push(this.pos[0], this.pos[1], this.pos[2] - EYE);
    this.aim();
    this.onChange();
  },
  push(x, y, z, r = 0.55) {
    const all = [
      ...this.firm().filter(
        s => !(this.held && s.on?.startsWith('asset ') && this.held.has(s.on.slice(6))),
      ),
      ...(this.through ? [] : this.leaves()),
    ];
    for (let it = 0; it < 2; it++)
      for (const s of all) {
        if (s.z1 < z + 1 || s.z0 > z + 5.5) continue;
        let bd = 1e9,
          bx,
          by;
        for (let i = 0; i < s.P.length; i++) {
          const a = s.P[i],
            b = s.P[(i + 1) % s.P.length],
            dx = b[0] - a[0],
            dy = b[1] - a[1],
            t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1),
            px = a[0] + dx * t,
            py = a[1] + dy * t,
            d = Math.hypot(x - px, y - py);
          if (d < bd) {
            bd = d;
            bx = px;
            by = py;
          }
        }
        const inside = inPoly(s.P, x, y);
        if (!inside && bd >= r) continue;
        const k = (inside ? -(r + bd) : r - bd) / (bd || 1e-6);
        x += (x - bx) * k;
        y += (y - by) * k;
      }
    return [x, y];
  },
  roomAt(p) {
    return (
      this.model?.rooms
        .filter(r => r.z <= p[2] + 0.1 && inPoly(r.outline, p[0], p[1]))
        .sort((a, b) => b.z - a.z)[0] || null
    );
  },
  // the nearest surface straight above (1) or below (-1) the eye, trees aside: ceilings to bump into, and roofs to stand on that are not floors
  plumb(dir, far) {
    const r = new THREE.Raycaster(T(this.pos), new THREE.Vector3(0, dir, 0), 0, far);
    this.cam.updateMatrixWorld();
    r.camera = this.cam;
    return (
      r.intersectObjects(
        this.root.children.filter(
          m => m.visible && !m.userData.part.plant && m.userData.part.kind !== 'tree',
        ),
      )[0]?.distance ?? null
    );
  },
  inAir(nx, ny, d, cam = this.active) {
    const v = new THREE.Vector3(nx, ny, 0.5).unproject(cam).sub(cam.position);
    return H(
      v.multiplyScalar(d / v.dot(cam.getWorldDirection(new THREE.Vector3()))).add(cam.position),
    );
  }, // the spot at that depth where there is nothing to hit, such as the sky
});
