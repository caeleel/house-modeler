// The 3D view: what is under the pointer, and what is selected
import * as THREE from 'three';
import { isOf, T, H } from './space.js';

export const picking = /** @satisfies {ThisType<import('./scene.js').Scene>} */ ({
  outline() {
    this.xray?.outline(this.xrayOn ? this.sel : []);
    for (const l of this.edges.children) l.geometry.dispose();
    this.edges.clear();
    for (const s of this.sel)
      if (s.kind === 'asset') {
        const b = new THREE.Box3();
        for (const m of this.root.children)
          if (m.userData.part.kind === 'asset' && m.userData.part.id === s.id) {
            m.updateMatrixWorld();
            b.expandByObject(m);
          }
        if (!b.isEmpty()) {
          const l = new THREE.Box3Helper(b, 0x1769ff);
          /** @type {THREE.Material} */ (l.material).depthTest = false;
          /** @type {THREE.Material} */ (l.material).transparent = true;
          this.edges.add(l);
        }
      } else
        for (const m of this.root.children) {
          const p = m.userData.part;
          if (p.id !== s.id || p.kind !== s.kind || p.mat !== s.mat) continue;
          const l = new THREE.LineSegments(
            new THREE.EdgesGeometry(m.geometry, 20),
            new THREE.LineBasicMaterial({
              color: 0x1769ff,
              depthTest: false,
              transparent: true,
              opacity: 0.9,
            }),
          );
          l.position.copy(m.position);
          l.rotation.copy(m.rotation);
          this.edges.add(l);
        }
    this.dirty = true;
  },
  select(hit, more) {
    const s =
      hit && hit.part.kind !== 'site'
        ? {
            id: hit.part.id,
            kind: hit.part.kind,
            mat: hit.part.mat,
            src: hit.part.src,
            at: hit.at,
            ...(hit.part.member && { member: hit.part.member }),
          }
        : null;
    const same =
      s &&
      this.sel.findIndex(
        q =>
          q.id === s.id &&
          q.kind === s.kind &&
          q.member === s.member &&
          (s.kind === 'asset' || q.mat === s.mat),
      );
    this.sel = !s
      ? more
        ? this.sel
        : []
      : more
        ? same >= 0
          ? this.sel.filter((_, i) => i !== same)
          : [...this.sel, s]
        : [s];
    this.outline();
    this.onChange();
  },
  pick(nx, ny, cam = this.active, glass = true) {
    if (!this.model) return null;
    const r = new THREE.Raycaster();
    cam.updateMatrixWorld();
    r.setFromCamera(new THREE.Vector2(nx, ny), cam);
    if (this.xrayOn) return this.xray.pick(r);
    const h = r.intersectObjects(
      this.root.children.filter(
        m => m.visible && (glass || !this.model.materials[m.userData.part.mat]?.opacity),
      ),
    )[0];
    return h ? { part: h.object.userData.part, at: H(h.point) } : null;
  },
  // ---- for the move tool (move.js). held: the ids of what is in the user's hand, which nothing else should run into
  viewKey() {
    const c = this.active;
    c.updateMatrixWorld();
    return c.matrixWorld.elements.map(v => v.toFixed(4)).join() + c.fov;
  },
  ray(nx, ny, cam = this.active) {
    const R = new THREE.Raycaster();
    cam.updateMatrixWorld();
    R.setFromCamera(new THREE.Vector2(nx, ny), cam);
    return { o: H(R.ray.origin), d: H(R.ray.direction) };
  },
  struck(nx, ny, but, cam = this.active) {
    const R = new THREE.Raycaster();
    cam.updateMatrixWorld();
    R.setFromCamera(new THREE.Vector2(nx, ny), cam);
    const h = R.intersectObjects(
      this.root.children.filter(m => m.visible && !isOf(m, but) && !m.userData.part.plant),
    )[0];
    return h
      ? {
          p: H(h.point),
          far: h.distance,
          n: H(h.face.normal.clone().transformDirection(h.object.matrixWorld)),
        }
      : null;
  },
  top(id, z) {
    let h = z;
    for (const p of this.model.parts)
      if (p.kind === 'asset' && p.id === id)
        for (let i = 2; i < p.pos.length; i += 3) h = Math.max(h, p.pos[i]);
    return h;
  },
  reach(id, at) {
    let r = 0.3;
    for (const p of this.model.parts)
      if (p.kind === 'asset' && p.id === id)
        for (let i = 0; i < p.pos.length; i += 3)
          r = Math.max(r, Math.hypot(p.pos[i] - at[0], p.pos[i + 1] - at[1]));
    return r;
  },
  // shows things elsewhere before the model is built again, all moved and turned as one: from = where the first was built, to, both [x, y, z]; deg = how far it is turned from there
  carry(ids, from, to, deg) {
    const a = (deg * Math.PI) / 180,
      O = T(from).applyAxisAngle(new THREE.Vector3(0, 1, 0), a),
      P = T(to).sub(O);
    for (const m of this.root.children)
      if (isOf(m, ids)) {
        m.rotation.y = a;
        m.position.copy(P);
      }
    this.outline();
    clearTimeout(this.carried);
    this.carried = setTimeout(() => {
      this.R.shadowMap.needsUpdate = true;
      this.dirty = true;
    }, 120);
  },
});
