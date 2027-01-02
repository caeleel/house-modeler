// The 3D view: pictures of it, for Claude and the photobook
import * as THREE from 'three';
import { Gleam } from './gleam.js';
import { mir } from './mirror.js';
import { T } from './space.js';

export const pictures = /** @satisfies {ThisType<import('./scene.js').Scene>} */ ({
  // a picture from any camera, leaving the user's view as it was
  // a camera where the user's is, for a picture of another shape: the largest part of that shape in the middle of what they see, as the photobook's frame marks it
  framed(aspect) {
    const a = this.active,
      c = a.clone();
    c.fov =
      aspect > a.aspect
        ? (Math.atan((Math.tan((a.fov * Math.PI) / 360) * a.aspect) / aspect) * 360) / Math.PI
        : a.fov;
    c.aspect = aspect;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    return c;
  },
  // the view as it is now, for the photobook: twice as fine as `width` x `height`, so lines keep the weight they have on the screen. Without the selection's outline; the wiring stays when it is on
  async still(width, height) {
    const cam = this.framed(width / height);
    /* as it was when the button was pressed, even when the light still has to finish */ await Promise.all(
      [...this.loading, this.settled(), this.warming],
    );
    const R = this.R,
      pr = R.getPixelRatio(),
      lines = this.lines.visible;
    try {
      this.edges.visible = false;
      R.setPixelRatio(2);
      R.setSize(width, height, false);
      if (this.xrayOn) R.render(this.xray.scene, cam);
      else {
        this.dome.position.copy(cam.position);
        this.expose((this.expo ||= this.meter(cam)));
        this.paint(cam, +!!this.pencilOn, this.washOf(this.pencilOn));
      }
      return this.canvas.toDataURL('image/jpeg', 0.95);
    } finally {
      this.edges.visible = true;
      this.lines.visible = lines;
      R.setPixelRatio(pr);
      this.resize();
      if (!this.canvas.hidden) this.draw();
    }
  },
  async shot(/** @type {any} */ { foliage, ...o }) {
    const was = !!this.foliageOn;
    if (foliage === undefined || foliage === was) return this.picture(o);
    this.setFoliage(foliage);
    try {
      return await this.picture(o);
    } finally {
      this.setFoliage(was);
    }
  },
  async picture({
    eye,
    target,
    fov = 65,
    hour,
    roof = true,
    width = 1280,
    height = 800,
    xray = this.xrayOn,
    pencil = this.pencilOn,
  }) {
    if (xray) {
      const was = this.xrayOn,
        cam = new THREE.PerspectiveCamera(fov, width / height, 0.1, 2000),
        pr = this.R.getPixelRatio();
      cam.position.copy(T(eye));
      cam.lookAt(T(target));
      cam.updateMatrixWorld();
      this.setXray(true);
      if (!this.xrayOn) throw new Error('This house has no framing yet (`frame` in the kit).');
      this.R.setPixelRatio(1);
      this.R.setSize(width, height, false);
      this.R.render(this.xray.scene, cam);
      const url = this.canvas.toDataURL('image/jpeg', 0.9),
        c = this.pick(0, 0, cam);
      if (!was) this.setXray(false);
      this.R.setPixelRatio(pr);
      this.resize();
      if (!this.canvas.hidden) this.draw();
      return { url, center: c };
    }
    await Promise.all([...this.loading, this.settled(), this.warming]);
    const cam = new THREE.PerspectiveCamera(fov, width / height, 0.1, 2000);
    cam.position.copy(T(eye));
    cam.lookAt(T(target));
    cam.updateMatrixWorld();
    const h0 = this.hour,
      pr = this.R.getPixelRatio();
    let other = null;
    if (hour !== undefined && hour !== h0) {
      this.hour = hour;
      this.light(false);
      const d = this.dir;
      this.hour = h0;
      this.light(false);
      const img = await this.soft.once(d, this.lampsOn(d));
      this.hour = hour;
      this.light(false);
      if (img) {
        const { width, height } = this.tex.image;
        if (img.length === width * height * 4) {
          other = this.gridTexture(img, width, height);
          this.setLightMap(other);
        }
      }
    }
    this.visible(roof, null);
    this.lines.visible = false;
    this.R.setPixelRatio(1);
    this.R.setSize(width, height, false);
    this.dome.position.copy(cam.position);
    const near =
      this.warmed && !pencil && roof !== false && this.mode === 'walk' && this.roomAt(eye)?.id;
    if (near) {
      mir.mirrorOn.value = 0;
      this.gleam ||= new Gleam(this.R);
      this.gleam.house(this.model);
      this.gleam.now(this.scene, this.root, this.dome, this.gleamKey(), near);
      this.dome.position.copy(cam.position);
    }
    this.expose(this.meter(cam));
    this.paint(cam, +!!pencil, this.washOf(pencil));
    const url = this.canvas.toDataURL('image/jpeg', 0.88),
      c = this.pick(0, 0, cam);
    this.lines.visible = !this.clean;
    this.hour = h0;
    if (hour !== undefined && hour !== h0) this.light(false);
    if (other) {
      this.setLightMap(this.tex);
      other.dispose();
    }
    this.visible();
    this.R.setPixelRatio(pr);
    this.resize();
    if (!this.canvas.hidden) this.draw();
    return { url, center: c };
  },
});
