// The 3D view: pencil, painted plants, contact shadows, X-ray, mirrors in metal, and what is hidden
import { Xray } from './xray.js';
import { Pencil, WASH } from './pencil.js';
import { Foliage } from './foliage.js';
import { Contact } from './contact.js';
import { Gleam } from './gleam.js';
import { Mirror, mir } from './mirror.js';
import { daylight } from './light-core.js';
import { fill } from './shading.js';

export const looks = /** @satisfies {ThisType<import('./scene.js').Scene>} */ ({
  // the finished picture, or a pencil drawing of it (pencil.js), or the drawing over the picture while one fades into the other (pencil between 0 and 1)
  paint(cam, pencil = this.veil, wash = this.wash) {
    if (pencil < 1) this.paintLit(cam);
    if (pencil > 0)
      (this.pencil ||= new Pencil()).draw(
        this.R,
        this.scene,
        cam,
        this.lines,
        [...this.mats.values()].filter(o => o.alphaToCoverage),
        pencil,
        wash,
      );
  },
  paintLit(cam) {
    mir.mirrorOn.value = 0;
    const floors = this.root.children.filter(m => m.material?.userData.polished);
    if (floors.length)
      (this.mirror ||= new Mirror()).draw(
        this.R,
        this.scene,
        cam,
        floors,
        this.lines,
        this.root.children.filter(m => m.userData.part?.kind === 'wall' && !m.material.transparent),
        this.root.children,
      );
    const by = this.foliageOn ? (this.brush ||= new Foliage()) : null;
    const shade = this.contactOn && (this.contact ||= new Contact());
    shade && shade.ready(this.R, this.scene, this.root, cam);
    try {
      if (by)
        by.draw(
          this.R,
          this.scene,
          cam,
          this.lines,
          [...this.mats.values()].filter(o => o.alphaToCoverage),
        );
      else this.R.render(this.scene, cam);
    } finally {
      shade && shade.done();
    }
  },
  setContact(on) {
    this.contactOn = !!on;
    if (!on) this.contact?.free();
    this.dirty = true;
  },
  // paints the plants over a lifelike picture `img`, w x h, that is already on the 2D canvas g; `apart` = not the size and shape of the view. The live view lies hidden under it meanwhile
  paintOver(g, img, cam, w, h, /** @type {any} */ { apart = false, roof } = {}) {
    if (!this.foliageOn) return;
    const R = this.R,
      pr = R.getPixelRatio();
    cam.updateMatrixWorld();
    this.dome.position.copy(cam.position);
    if (roof !== undefined) this.visible(roof, null);
    if (apart) {
      R.setPixelRatio(1);
      R.setSize(w, h, false);
    }
    try {
      (this.brush ||= new Foliage()).over(
        R,
        this.scene,
        cam,
        this.lines,
        [...this.mats.values()].filter(o => o.alphaToCoverage),
        img,
      );
      g.drawImage(R.domElement, 0, 0, w, h);
    } finally {
      if (roof !== undefined) this.visible();
      if (apart) {
        R.setPixelRatio(pr);
        this.resize();
      }
    }
  },
  setFoliage(on) {
    this.foliageOn = !!on;
    for (const m of this.root.children) if (m.userData.full) this.thin(m, this.foliageOn);
    if (!on) this.brush?.dispose();
    this.R.shadowMap.needsUpdate = true;
    this.dirty = true;
  },
  // From the pencil drawing to the lit view and back, softly (user). `unlit`: the first light of this house is still being worked out, so one sees the drawing until it is whole, its patterns and lamps too, or a minute has passed. Its light is kept back meanwhile and then comes up along with the color: seen as it came in, the drawing first got its shade and only then the color (user)
  veiling(dt) {
    if (this.unlit) {
      this.unlit.since += dt;
      const { soft } = this,
        whole = soft.whole && !soft.waiting && !!this.baked && this.warmed && !this.loading.size;
      if (!whole && this.unlit.since < 60) return;
      this.reveal();
    }
    if (this.rise < 1) {
      this.raise(Math.min(1, this.rise + dt / 1.2));
      this.dirty = true;
    }
    const to = this.pencilOn ? 1 : 0,
      wash = !to ? this.wash : this.washOf(this.pencilOn);
    if (!this.veil) this.wash = wash;
    if (this.veil === to && this.wash === wash) {
      if (!this.fade && this.rise === 1) this.slow = false;
      return;
    }
    const by = dt / (this.slow ? 1.2 : 0.4);
    const toward = (v, to, by) => (Math.abs(to - v) <= by ? to : v + Math.sign(to - v) * by);
    this.veil = toward(this.veil, to, by);
    this.wash = toward(this.wash, wash, by * WASH);
    if (this.veil === 0) this.pencil?.dispose();
    this.dirty = true;
  },
  reveal() {
    const { img } = this.unlit;
    this.unlit = null;
    this.slow = true;
    if (img) this.showLight(img, true);
  },
  washOf: kind => (kind === 'colored' ? WASH : 0),
  // on: false, true, or 'colored' = with its colors
  setPencil(on) {
    this.pencilOn = on;
    this.dirty = true;
  },
  // the X-ray view (xray.js) in place of the normal one
  setXray(on) {
    on = !!on && !!this.model?.framing.members.length;
    if (on) (this.xray ||= new Xray()).load(this.model);
    if (this.xrayOn !== on) this.sel = [];
    this.xrayOn = on;
    this.outline();
  },
  visible(
    roof = this.mode === 'walk' || this.roof,
    upTo = this.mode === 'walk' ? null : this.upTo,
  ) {
    const z = upTo && this.model.levels.find(l => l.id === upTo)?.z;
    fill.value.set(
      .../** @type {Vec3} */ (
        !roof && this.dir
          ? [1, 0.97, 0.93].map(v => v * daylight(this.dir).sky([0, 0, 1])[1] * 1.7)
          : [0, 0, 0]
      ),
    );
    for (const m of this.root.children) {
      const p = m.userData.part,
        lv = this.model.levels.find(l => l.id === p.level);
      m.userData.stays = (roof || p.layer !== 'roof') && (z == null || !lv || lv.z <= z + 0.01);
      m.visible =
        m.userData.stays &&
        !this.tipped?.has(p.mat) &&
        !(p.kind === 'asset' && this.gone?.has(p.id));
    }
    this.R.shadowMap.needsUpdate = true;
    this.dirty = true;
  },
  // gone: things of the user's that were just taken away. They disappear at once, the model is built without them a little later (building.js)
  vanish(id, yes) {
    (this.gone ||= new Set())[yes ? 'add' : 'delete'](id);
    this.visible();
  },
  // what metal mirrors (gleam.js), a little per frame while nothing moves. Waits until the light has come to rest
  reflect(dt, t) {
    const key = this.gleamKey();
    if (this.gleamWas !== key) {
      this.gleamWas = key;
      this.gleamAt = t;
    }
    if (t - this.gleamAt < 300) return;
    mir.mirrorOn.value = 0;
    this.gleam ||= new Gleam(this.R);
    this.gleam.house(this.model);
    const fresh = this.gleam.step(this.scene, this.root, this.dome, key, this.roomAt(this.pos)?.id);
    if (this.gleam.ease(dt) || fresh) this.dirty = true;
  },
  gleamKey() {
    return [
      this.house,
      this.built,
      this.lit,
      this.dir,
      this.lampsOn().join(),
      [...this.dyn.values()].map(d => +d.t.toFixed(2)),
    ].join('|');
  },
});
