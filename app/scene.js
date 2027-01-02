// The 3D view: draws a built model, walks around in it, picks objects. House feet [x, y, z] map to three.js (x, z, -y).
// Its methods stand in files by subject (scene-*.js, each a group of them that is joined into the class at the end of this one); `this` is the same Scene in all. What they keep on it is listed in scene.d.ts
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Light } from './light.js';
import { Lights, Pool } from './keep.js';
import { Ahead } from './ahead.js';
import { EYE, T, LIFT, DUCK, clamp } from './space.js';
import { building } from './scene-model.js';
import { doors } from './scene-doors.js';
import { litBy } from './scene-lit.js';
import { softLight } from './scene-light.js';
import { lamps } from './scene-lamps.js';
import { sky } from './scene-sky.js';
import { looks } from './scene-looks.js';
import { walking } from './scene-walk.js';
import { going } from './scene-go.js';
import { picking } from './scene-pick.js';
import { pictures } from './scene-pictures.js';

export class Scene {
  /** @type {import('./mirror.js').Mirror} */
  mirror;
  /** @type {import('./pencil.js').Pencil} */
  pencil;
  /** @type {{ since: number, img?: Uint16Array | null } | null} the first light of this house is not there yet; seconds so far, and what there is of it */
  unlit;
  veil = 1; // how much of the pencil drawing lies over the finished picture, 1 = nothing else shows
  wash = 0; // how much color is in that drawing (colored pencil)
  /** @type {boolean | 'colored'} */
  pencilOn = false;
  slow = false;
  rise = 1; // strength of the spotlights while the first light of a house comes up
  /** @type {import('./foliage.js').Foliage} */
  brush;
  /** @type {import('./contact.js').Contact} */
  contact;
  /** @type {import('./xray.js').Xray} */
  xray;
  /** @type {import('./gleam.js').Gleam} */
  gleam;
  /** @type {any} */
  soil;
  /** @type {any} */
  onLamps;
  /** @type {any} */
  upTo;
  /** @type {any} */
  gone;
  /** @type {Set<string> | null} what Move has in hand, with all that stands on it */
  held;
  /** @type {any} */
  led;
  /** @type {any} */
  covered;
  /** @type {any} */
  ondraw;
  /** @type {any} */
  onlevel;
  /** @type {any} */
  clean;
  constructor(canvas, onChange) {
    this.canvas = canvas;
    this.onChange = onChange;
    const R = (this.R = new THREE.WebGLRenderer({ canvas, antialias: true }));
    R.shadowMap.enabled = true;
    R.shadowMap.type = THREE.PCFSoftShadowMap;
    R.shadowMap.autoUpdate = false;
    R.toneMapping = THREE.AgXToneMapping;
    R.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(65, 1, 0.1, 2000);
    this.sun = new THREE.DirectionalLight(0xffffff, 4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(4096);
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.bias = -0.00004;
    this.scene.add(this.sun, this.sun.target);
    this.soft = new Light(
      (img, soft) => this.showLight(img, soft),
      () => {
        if (this.wantLight) {
          this.baked = this.wantLight = null;
          this.relight();
        }
      },
    );
    this.soft.zone = (x, y, z) => this.roomAt([x, y, z])?.id ?? '';
    this.ahead = new Ahead(this);
    this.soft.onAhead = m => this.ahead.got(m);
    this.soft.onDropped = () => this.ahead.dropped();
    this.soft.evening = () => (this.model ? this.lampsOn([0, 0, -1]) : []);
    /* what will be lit after dark, to get that ready beforehand */ this.plantLight = {
      sky: { value: new THREE.Vector3() },
      ground: { value: new THREE.Vector3() },
    };
    this.makeSky();
    this.expo = null;
    this.meterAt = 0;
    this.meterRT = new THREE.WebGLRenderTarget(48, 30, { type: THREE.FloatType });
    this.meterPx = new Float32Array(48 * 30 * 4);
    this.root = new THREE.Group();
    this.solids = new WeakMap();
    this.lines = new THREE.Group();
    this.edges = new THREE.Group();
    this.wires = new THREE.Group();
    this.lines.add(this.edges, this.wires);
    /* what is drawn over the house: the selection's outline and the wiring */ this.scene.add(
      this.root,
      this.lines,
    );
    this.yaw = 0;
    this.pitch = 0;
    this.pos = [0, 0, EYE];
    this.duck = 0;
    this.eyeUp = 0;
    this.mode = 'walk';
    this.keys = new Set();
    this.sel = [];
    this.texCache = new Map();
    // what was shown a moment ago, for flipping back (keep.js): shapes, some three times their own numbers with the model's and those on the graphics chip, materials by count, and light
    const shapes = m => new Set([m.geometry, m.userData.full, m.userData.loose].filter(Boolean));
    this.shapes = new Pool(
      16e7,
      m =>
        [...shapes(m)].reduce(
          (s, g) => s + Object.values(g.attributes).reduce((s, a) => s + a.array.byteLength, 0) * 3,
          0,
        ),
      m => shapes(m).forEach(g => g.dispose()),
    );
    this.paints = new Pool(
      40,
      () => 1,
      s => (this.cast ||= []).push(s.o),
    );
    this.lights = new Lights();
    this.drawn = {};
    this.loading = new Set();
    this.hour = 14;
    this.day = 80;
    this.open = new Map();
    this.switched = new Map();
    this.levels = new Map();
    this.dirty = true;
    this.roof = false;
    this.orbit = /** @type {OrbitControls & { object: THREE.PerspectiveCamera }} */ (
      new OrbitControls(new THREE.PerspectiveCamera(40, 1, 0.5, 2000), canvas)
    );
    this.orbit.enabled = false;
    this.orbit.maxPolarAngle = 1.5;
    this.orbit.addEventListener('change', () => {
      this.dirty = true;
      this.onChange();
    });
    this.last = 0;
    const loop = t => {
      requestAnimationFrame(loop);
      this.tick(t);
    };
    requestAnimationFrame(loop);
  }
  /** @returns {THREE.PerspectiveCamera} */
  get active() {
    return /** @type {THREE.PerspectiveCamera} */ (
      this.mode === 'walk' ? this.cam : this.orbit.object
    );
  }
  frame() {
    const c = this.box.getCenter(new THREE.Vector3()),
      s = this.box.getSize(new THREE.Vector3()).length(),
      o = this.orbit;
    o.target.copy(c);
    o.object.position
      .copy(c)
      .add(
        new THREE.Vector3(0.35, 0.85, 0.75)
          .normalize()
          .multiplyScalar(
            (s * 1.45 * Math.tan((20 * Math.PI) / 180)) / Math.tan((o.object.fov * Math.PI) / 360),
          ),
      );
    o.update();
  }
  // how wide the view is, in degrees from top to bottom, one for Walk and one for Overview. Overview moves nearer or farther with it, so the house keeps its size and only the perspective changes
  setFov(mode, deg) {
    const c = mode === 'walk' ? this.cam : this.orbit.object,
      t = f => Math.tan((f * Math.PI) / 360);
    if (!(deg >= 10 && deg <= 110) || c.fov === deg) return;
    if (mode !== 'walk')
      c.position
        .sub(this.orbit.target)
        .multiplyScalar(t(c.fov) / t(deg))
        .add(this.orbit.target);
    c.fov = deg;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    this.dirty = true;
    this.onChange();
  }
  setMode(m) {
    this.mode = m;
    this.orbit.enabled = m === 'overview';
    if (this.model) this.visible();
    this.dirty = true;
    this.onChange();
  }
  tick(t) {
    const dt = Math.min(0.05, (t - this.last) / 1000);
    this.last = t;
    if (!this.model || this.canvas.hidden) return;
    for (const d of this.dyn.values())
      if (d.d.turns) {
        const g = this.open.get(d.d.turns) || 0;
        if (d.l !== g) {
          d.l = Math.abs(g - d.l) < dt * 4 ? g : d.l + Math.sign(g - d.l) * dt * 4;
          this.poseDoor(d);
          this.dirty = true;
        }
      }
    for (const d of this.dyn.values()) {
      const g = this.open.get(d.d.door) ?? d.d.open;
      if (d.t !== g) {
        if (!d.going) {
          // its light is known: room and door change along. Else what was shut in borrows some until the new light is there
          const known = this.ahead.begin(d.d.door, g);
          d.going = true;
          if (!known) {
            d.lent = true;
            this.lift(d);
          }
        }
        d.t = Math.abs(g - d.t) < dt * 1.8 ? g : d.t + Math.sign(g - d.t) * dt * 1.8;
        this.poseDoor(d);
        if (d.t === g) {
          d.going = false;
          if (this.sel.length) this.outline();
          this.moved = true;
        }
        this.dirty = true;
      }
    }
    if (
      this.moved &&
      [...this.dyn.values()].every(d => d.t === (this.open.get(d.d.door) ?? d.d.open))
    ) {
      this.moved = false;
      const known = this.ahead.end(),
        quick = this.shiftLight(),
        owed = this.owed;
      this.owed = null;
      if (!quick) this.relight();
      else if (owed && this.soft.whole && !this.soft.waiting) this.showLight(owed, true);
      /* nothing newer comes */ else if (known) this.showLight(known, true);
    } else this.ahead.step();
    this.ahead.tick(t);
    if (this.fade) this.fading(dt);
    if (this.soft.owed && t - this.soft.since > 5000 && !this.keys.size) this.soft.pay();
    if (this.glide) this.gliding(dt);
    if (this.led) this.led(dt); /* a guest's view, moved by the host's (share.js) */
    else if (this.mode === 'walk' && !this.glide) {
      const K = this.keys,
        on = (...keys) => Number(keys.some(k => K.has(k))),
        f = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'),
        r = on('KeyD') - on('KeyA'),
        q = on('ArrowLeft') - on('ArrowRight');
      if (q) {
        this.yaw += q * dt * 1.6;
        this.aim();
        this.onChange();
      }
      const low = K.has('Crouch') ? DUCK : 0;
      if (this.duck !== low) {
        this.duck =
          Math.abs(low - this.duck) < 0.02
            ? low
            : this.duck + (low - this.duck) * Math.min(1, dt * 12);
        this.aim();
        this.onChange();
      }
      const up = this.buried(this.pos[0], this.pos[1], this.pos[2] - EYE);
      if (up !== null) {
        this.pos[2] = up + EYE;
        this.aim();
        this.onChange();
      }
      const z = this.pos[2] - EYE,
        rise = K.has('Space');
      let F = this.floorAt(this.pos[0], this.pos[1], z);
      if (this.through && !this.air && !rise && F < z - 3) F = z; // a ghost that leaves the house through a wall stays at that height, so it can also come back in
      if (rise) this.air = true;
      if (this.air || this.perch) {
        const d = this.plumb(-1, EYE + 2),
          top = d === null ? -1e9 : this.pos[2] - d,
          was = this.perch;
        this.perch = !this.through && top > F + 0.02 && top < z + 1.2;
        if (this.perch) F = top;
        if (was && z - F > 1.2) this.air = true;
      } // perch: standing on something that is not a floor, such as a roof
      // frames come at uneven times, but are shown evenly: each step takes the average of the last ones, and what that leaves over little by little
      if (f || r) {
        const even = this.pace ? this.pace.even + (dt - this.pace.even) * 0.12 : dt,
          owed = (this.pace?.owed || 0) + dt - even,
          go = even + owed * 0.1;
        this.pace = { even, owed: owed * 0.9 };
        const v =
            ((K.has('ShiftLeft') || K.has('ShiftRight') ? 11 : low ? 2.5 : 5.5) * go) /
            Math.hypot(f, r),
          sx = -Math.sin(this.yaw) * f + Math.cos(this.yaw) * r,
          sy = Math.cos(this.yaw) * f + Math.sin(this.yaw) * r;
        let to = this.pos.slice(0, 2);
        for (let i = 0, n = Math.ceil(v / 0.2); i < n; i++)
          to = this.push(to[0] + (sx * v) / n, to[1] + (sy * v) / n, z);
        /* in short steps: running in one long step went through walls */ const [x, y] =
          this.air || this.perch || this.through ? to : this.step(this.pos.slice(0, 2), to, z);
        this.pos[0] = x;
        this.pos[1] = y;
        this.aim();
        this.onChange();
      } else this.pace = null;
      if (rise) {
        const go = LIFT * dt,
          d = this.through ? null : this.plumb(1, go + 0.5);
        this.pos[2] += d === null ? go : clamp(d - 0.5, 0, go);
        this.aim();
        this.onChange();
      } else if (this.air && z - F > LIFT * dt) {
        this.pos[2] -= LIFT * dt;
        this.aim();
        this.onChange();
      } else if (((this.air = false), Math.abs(F - z) > 0.003)) {
        this.pos[2] += (F - z) * Math.min(1, dt * 12);
        this.aim();
        this.onChange();
      }
    }
    if (this.covered) {
      if (this.dirty) {
        this.dirty = false;
        this.active.updateMatrixWorld();
        this.ondraw?.();
      }
      return;
    } // a photo is on top
    if (this.xrayOn) this.goal = null;
    else if (this.dirty && t - this.meterAt > 200) {
      this.meterAt = t;
      this.meterSoon(this.active);
    }
    if (this.goal && this.expo && this.goal.some((v, i) => Math.abs(v / this.expo[i] - 1) > 0.01)) {
      this.expo = this.expo.map((v, i) => v * (this.goal[i] / v) ** (1 - Math.exp(-dt * 4)));
      this.dirty = true;
    }
    this.veiling(dt);
    if (this.dirty) this.draw();
    else if (this.mode === 'walk' && this.warmed && !this.fade && !this.veil && !this.keys.size)
      this.reflect(dt, t);
  }
  resize() {
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.R.setSize(w, h, false);
    for (const c of [this.cam, this.orbit.object]) {
      c.aspect = w / h;
      c.updateProjectionMatrix();
    }
    this.dirty = true;
  }
  draw(cam = this.active) {
    this.dirty = false;
    if (this.xrayOn) {
      this.R.render(this.xray.scene, cam);
      this.ondraw?.();
      return;
    }
    this.expo ||= this.meter(cam);
    this.expose(this.expo);
    this.onlevel?.(this.expo[0]);
    this.dome.position.copy(cam.position);
    const t = performance.now();
    this.paint(cam);
    if (this.timed) {
      this.timed = false;
      if (this.soft.how.edit) this.soft.how.edit.draw = performance.now() - t;
    }
    if (this.cast) {
      for (const o of this.cast) o.dispose();
      this.cast = null;
    }
    this.ondraw?.();
  }
  depth(p, cam = this.active) {
    return T(p).sub(cam.position).dot(cam.getWorldDirection(new THREE.Vector3()));
  }
  project(p, cam = this.active) {
    const v = T(p).project(cam);
    return v.z > 1 || v.z < -1 ? null : [(v.x + 1) / 2, (1 - v.y) / 2];
  }
}
for (const part of [
  building,
  doors,
  litBy,
  softLight,
  lamps,
  sky,
  looks,
  walking,
  going,
  picking,
  pictures,
])
  Object.defineProperties(Scene.prototype, Object.getOwnPropertyDescriptors(part));
