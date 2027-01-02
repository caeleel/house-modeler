// The 3D view: lamps and their circuits
import * as THREE from 'three';
import { kelvinOf, tint } from '../kit/lamps.js';
import { T } from './space.js';
import { linear } from './scene-light.js';

const LUMENS = 3000 * 0.0929; // see `lumens`; the second number turns square feet into square meters

export const lamps = /** @satisfies {ThisType<import('./scene.js').Scene>} */ ({
  // spotlights: live lights with shadows, which light plants too. The grids add what bounces off
  beams(lamps) {
    for (const s of this.spots || []) {
      this.scene.remove(s, s.target);
      s.dispose();
    }
    this.spots = [];
    for (const l of lamps)
      if (l.dir) {
        const s = (l.spot = new THREE.SpotLight(
          0xffffff,
          Math.PI * l.r * l.r,
          0,
          Math.acos(l.cone[0]),
          1,
          2,
        ));
        s.color.setRGB(.../** @type {Vec3} */ (l.rgb));
        s.penumbra = 1 - Math.acos(l.cone[1]) / Math.acos(l.cone[0]);
        s.position.copy(T(l.at));
        s.target.position.copy(T(l.at.map((v, i) => v + l.dir[i])));
        s.castShadow = true;
        s.shadow.mapSize.setScalar(1024);
        s.shadow.camera.near = 0.04;
        s.shadow.camera.far = 60;
        // counts in the shadow map's own depth, so what it skips grows with the distance squared: at 10 ft from the lamp 1/4", while -.0001 left out everything within 3", and cups cast the shadow of their rim alone, a ring (user)
        s.shadow.bias = -0.00001;
        // feet; less leaves fine stripes on walls lit at a slant, the more so the wider the beam, as its shadow is coarser
        s.shadow.normalBias = Math.max(0.03, 0.032 * Math.tan(s.angle));
        s.shadow.radius = 2;
        s.visible = false;
        const f = new THREE.SpotLight(0xffffff, s.intensity * 0.14, 6, s.angle, 1, 1.4);
        f.color.copy(s.color);
        f.position.copy(s.position);
        f.target = s.target;
        f.visible = false;
        s.fill = f;
        this.scene.add(s, s.target, f);
        this.spots.push(s, f);
      }
    this.warming = this.warm().catch(e => {
      console.warn('spotlights not made ready beforehand:', e);
      this.warmed = true;
      this.shine();
    }); // f: what bounces around between leaves, which have no grids; it has no shadows and ends after 6 ft
  },
  // Three writes a drawing program for each kind of material and number of lights. Those with the spotlights used to be made at the first dusk, all at once, while the page stood still: slow on Windows. Now the browser makes them in the background, and until they are there the spotlights wait. Once lit, they stay so through an edit
  async warm() {
    const id = (this.warmId = (this.warmId || 0) + 1),
      wait = ms => new Promise(r => setTimeout(r, ms)),
      R = this.R,
      L = this.spots;
    if (this.litHouse !== this.house) this.warmed = false;
    if (!L.length) {
      this.warmed = true;
      return;
    }
    await Promise.all([wait(300), ...this.loading]);
    if (id !== this.warmId) return this.warming;
    const was = L.map(s => s.visible),
      rt = R.getRenderTarget(),
      made = new Set();
    for (const l of this.model.lamps)
      if (l.spot && !l.door) l.spot.visible = l.spot.fill.visible = true;
    try {
      for (const t of [this.meterRT, null]) {
        R.setRenderTarget(t);
        for (const m of R.compile(this.scene, this.cam))
          for (const p of /** @type {any} */ (R.properties.get(m)).programs?.values() || [])
            made.add(p);
      }
    } finally {
      L.forEach((s, i) => (s.visible = was[i]));
      R.setRenderTarget(rt);
    }
    for (const p of made)
      while (!p.isReady()) {
        await wait(50);
        if (id !== this.warmId) return this.warming;
      }
    this.warmed = true;
    this.litHouse = this.house;
    this.shine();
  },
  // how bright each lamp is now: 0 = off, 1 = as in the code, else what the user set with the slider (lights.json). Lamps come on by themselves at dusk, or with their door, until the user switches one
  lampsOn(dir = this.dir) {
    return this.model.lamps.map(l =>
      (this.switched.get(l.id) ??
      (l.door
        ? !!(
            this.open.get(l.door) ??
            [...(this.dyn?.values() || [])].find(d => d.d.door === l.door)?.d.open
          )
        : l.day || dir[2] < 0.05))
        ? this.strength(l)
        : 0,
    );
  }, // three numbers for one that is lit: what its red, green and blue are multiplied with
  // what the user set for a lamp: its brightness, and its color temperature if that is another than in the code
  setting(id) {
    const v = this.levels.get(id) ?? 1;
    return typeof v === 'number' ? { level: v } : { level: v.level ?? 1, kelvin: v.kelvin };
  },
  lampColor(l) {
    return new THREE.Color(this.model.materials[l.mat].color).toArray();
  },
  kelvin(id) {
    return kelvinOf(this.lampColor(this.model.lamps.find(l => l.id === id)));
  },
  strength(l) {
    const { level, kelvin } = this.setting(l.id);
    return kelvin ? tint(this.lampColor(l), kelvin).map(v => v * level) : [level, level, level];
  },
  dim(id, to) {
    const { level, kelvin } = { ...this.setting(id), ...to };
    this.levels.set(id, kelvin ? { level, kelvin } : level);
    if (
      !this.model.lamps.find(l => l.id === id)?.door &&
      !this.lampsOn()[this.model.lamps.findIndex(l => l.id === id)]
    )
      this.switched.set(id, true);
    this.shine();
    this.soft.sun(this.dir, this.lampsOn());
  }, // the rays stay as they are: it only takes adding up
  shine(on = this.lampsOn()) {
    const beams = !!this.warmed && this.model.lamps.some((l, i) => l.spot && !l.door && on[i]);
    /* all spotlights or none, those that are off at no strength: see `warm`. One with a switch of its own comes and goes by itself: 16 pictures, shadows included, is all a surface can take */ this.model.lamps.forEach(
      (l, i) => {
        const m = this.mats?.get(l.mat);
        const t = on[i] || [0, 0, 0],
          c = this.lampColor(l).map((v, k) => v * t[k]),
          glow = this.model.materials[l.mat].glow;
        if (m) {
          m.emissive.setRGB(...c);
          m.emissiveIntensity = glow;
        }
        const s = l.spot;
        if (s) {
          s.userData.full = Math.PI * l.r * l.r * (on[i] ? 1 : 0);
          if (l.rgb) {
            s.color.setRGB(...l.rgb.map((v, k) => v * t[k]));
            s.fill.color.copy(s.color);
          }
        }
        const seen = l.door ? !!on[i] : beams;
        if (s && s.visible !== seen) {
          s.visible = s.fill.visible = seen;
          this.R.shadowMap.needsUpdate = true;
        }
      },
    );
    this.raise();
    for (const p of this.model.paddles || []) {
      const m = p.led && this.mats?.get(p.led);
      if (!m) continue;
      const c = this.model.circuits.find(c =>
        c.at.some(a => a.plate === p.plate && a.place === p.place),
      );
      m.emissive.setRGB(1, 0.97, 0.92);
      m.emissiveIntensity = c?.feeds.some(id =>
        this.model.lamps.some((l, i) => l.id === id && on[i]),
      )
        ? 0.4
        : 0.012;
    }
    /* the light bars on touch dimmers */ this.tip();
    this.dirty = true;
    this.onLamps?.();
  },
  raise(to = this.rise) {
    this.rise = to;
    for (const { spot: s } of this.model.lamps)
      if (s) {
        s.intensity = (s.userData.full || 0) * to;
        s.fill.intensity = s.intensity * 0.14;
      }
  },
  // paddles that tip are in the model twice, on and off: `tipped` = the materials of those that do not show now
  tip() {
    const both = new Set(),
      out = new Set();
    for (const p of this.model.paddles || [])
      if (p.rock) {
        const c = this.model.circuits.find(c =>
          c.at.some(a => a.plate === p.plate && a.place === p.place),
        );
        p.rock.forEach(m => both.add(m));
        out.add(p.rock[c && this.circuitOn(c) ? 1 : 0]);
      }
    this.tipped = out;
    for (const m of this.root.children) {
      const n = m.userData.part?.mat;
      if (!both.has(n)) continue;
      const v =
        (m.userData.stays ?? true) &&
        !out.has(n) &&
        !(m.userData.part.kind === 'asset' && this.gone?.has(m.userData.part.id));
      if (m.visible !== v) {
        m.visible = v;
        this.R.shadowMap.needsUpdate = true;
      }
    }
  },
  circuitOn(c) {
    return c.feeds.some(id =>
      this.model.lamps.some(l => l.id === id) ? this.isLit(id) : this.switched.get(id),
    );
  }, // a fan has no lamp: only its switch is remembered
  isLit(id) {
    const on = this.lampsOn();
    return this.model.lamps.some((l, i) => l.id === id && on[i]);
  },
  switchLamp(id) {
    this.switched.set(id, !this.isLit(id));
    this.shine();
    this.soft.sun(this.dir, this.lampsOn());
  },
  // a circuit goes on or off as one, like a real pair of 3-way switches: off when any of it is lit
  flipCircuit(c) {
    const on = !this.circuitOn(c);
    for (const id of c.feeds) this.switched.set(id, on);
    this.shine();
    this.soft.sun(this.dir, this.lampsOn());
    return on;
  },
  // the wiring over the view: colored lines through walls and all, a square at each switch, a ball at each light. null takes it away
  showWires(list) {
    for (const m of this.wires.children) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.wires.clear();
    this.dirty = true;
    if (!list) return;
    const add = (g, color, p) => {
      const m = new THREE.Mesh(
        g,
        new THREE.MeshBasicMaterial({
          color,
          depthTest: false,
          transparent: true,
          toneMapped: false,
        }),
      );
      m.renderOrder = 9;
      if (p) m.position.copy(T(p));
      this.wires.add(m);
    };
    for (const { color, switches, lights, line } of list) {
      for (let i = 1; i < line.length; i++) {
        const a = T(line[i - 1]),
          b = T(line[i]),
          d = a.distanceTo(b);
        if (d < 0.01) continue;
        const m = a.clone().lerp(b, 0.5);
        m.y -= Math.min(0.5, d * 0.06);
        add(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, m, b), 16, 0.014, 6), color);
      }
      for (const p of switches) add(new THREE.BoxGeometry(0.1, 0.1, 0.1), color, p);
      for (const p of lights) add(new THREE.SphereGeometry(0.09, 16, 12), color, p);
    }
  },
  // about how many lumens the lamps of an object give, before any shade: [all together, how many separate lights]. Worked out from size and strength of what glows (a stretched ball, or a lens with its cone); LUMENS is set so that a room as light as the evening's exposure expects (`mid` in `meter`) is as light as a real living room, some 13 cd/m2. Daylight is drawn weaker than that against the lamps, so do not compare the two
  lumens(id) {
    const own = this.model.lamps.filter(l => l.id === id),
      { level } = this.setting(id),
      p = 1.6075;
    return [
      level *
        own.reduce((s, { r, h, mat, share, dir, cone }) => {
          const m = this.model.materials[mat],
            rgb = linear(m.color).map(
              v => v * m.glow * (share ?? 1),
            ) /* not l.rgb: a new lamp only gets that once its light is traced */,
            lum = rgb[0] * 0.21 + rgb[1] * 0.72 + rgb[2] * 0.07;
          if (!dir)
            return (
              s +
              Math.PI *
                lum *
                4 *
                Math.PI *
                ((r ** (2 * p) + 2 * (r * h) ** p) / 3) ** (1 / p) *
                LUMENS
            );
          const [c0, c1] = cone;
          let f = 1 - c1;
          f += (c1 - c0) / 2;
          return s + 2 * Math.PI * f * Math.PI * r * r * lum * LUMENS;
        }, 0),
      own.some(l => l.part) ? 1 : own.length,
    ];
  },
});
