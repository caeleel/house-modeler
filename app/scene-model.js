// The 3D view: turning a built model into shapes and materials, keeping those that stayed the same
import { past, folder, readAs } from './units.js';
import * as THREE from 'three';
import { loose } from './foliage.js';
import { shines } from './gleam.js';
import { daylight } from './light-core.js';
import { alike } from './keep.js';
import { PATTERNS, draw, surface } from './textures.js';
import { plantMaterial } from './plants.js';
import { T } from './space.js';
import { white, WB, stainedGlass, clearGlass, lit } from './shading.js';

function pattern(kind) {
  // greyscale, multiplied by the material colour
  const c = document.createElement('canvas'),
    n = (c.width = c.height = 512),
    g = c.getContext('2d');
  let s = 7;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647,
    grey = v => `rgb(${v},${v},${v})`;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, n, n);
  if (kind === 'planks')
    for (let i = 0; i < 16; i++) {
      const h = n / 16,
        off = r() * n;
      for (const x of [off - n, off]) {
        g.fillStyle = grey(215 + r() * 40);
        g.fillRect(x, i * h, n, h);
      }
      for (let k = 0; k < 14; k++) {
        g.fillStyle = `rgba(90,60,30,${r() * 0.07})`;
        g.fillRect(0, i * h + r() * h, n, 1);
      }
      g.fillStyle = 'rgba(40,25,10,.35)';
      g.fillRect(0, i * h, n, 1);
      g.fillRect(off, i * h, 1.5, h);
    }
  if (kind === 'boards') {
    g.fillStyle = grey(110);
    g.fillRect(0, 0, n * 0.035, n);
    g.fillStyle = grey(235);
    g.fillRect(n * 0.5, 0, n * 0.5, n);
  }
  if (kind === 'siding') {
    const q = g.createLinearGradient(0, 0, 0, n);
    q.addColorStop(0, '#fff');
    q.addColorStop(0.93, '#eee');
    q.addColorStop(0.95, '#888');
    q.addColorStop(1, '#999');
    g.fillStyle = q;
    g.fillRect(0, 0, n, n);
  }
  if (kind === 'tile') {
    g.fillStyle = grey(170);
    g.fillRect(0, 0, n, n);
    g.fillStyle = '#fff';
    g.fillRect(4, 4, n - 8, n - 8);
  }
  if (kind === 'speckle')
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${r() * 0.12})`;
      const d = 1 + r() * 4;
      g.fillRect(r() * n, r() * n, d, d);
    }
  return c;
}

export const building = /** @satisfies {ThisType<import('./scene.js').Scene>} */ ({
  // once pictures have loaded, the light is worked out again: until then their surfaces bounce it as plain gray
  texture(m, house) {
    const key = `${m.image ? readAs(house) : ''}|${m.image || m.pattern}|${m.size || 1}|${m.turn || 0}`;
    if (this.texCache.has(key)) return this.texCache.get(key);
    let t;
    if (m.image) {
      const p = new Promise(res => {
        t = new THREE.TextureLoader().load(
          `/houses/${folder(house)}/${m.image.split('/').map(encodeURIComponent).join('/')}`,
          x => {
            const a = x.image.width / x.image.height;
            x.repeat.set(1 / (m.size || 1), a / (m.size || 1));
            this.dirty = true;
            res(undefined);
          },
          undefined,
          () => {
            console.warn('missing image', m.image);
            res(undefined);
          },
        );
      });
      this.loading.add(p);
      p.then(() => {
        this.loading.delete(p);
        if (!this.loading.size && this.wantLight) this.relight();
      });
    } else t = new THREE.CanvasTexture(pattern(m.pattern));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.repeat.setScalar(1 / (m.size || 1));
    t.rotation = ((m.turn || 0) * Math.PI) / 180;
    this.texCache.set(key, t);
    return t;
  },
  // three's material for one of the model's, kept in `mats`
  material(mats, name, model, house) {
    if (mats.has(name)) return mats.get(name);
    const m = model.materials[name];
    if (m.leaf || m.bark) {
      const o = plantMaterial(m, this.plantLight, white, WB);
      mats.set(name, o);
      return o;
    }
    const o = new THREE.MeshStandardMaterial({
      color: m.color,
      roughness: m.rough ?? 0.7,
      metalness: m.metal ?? 0,
      vertexColors: !!m.folds,
    });
    const drawn =
      !m.image && PATTERNS[m.pattern] && (this.drawn[m.pattern] ||= draw(this.R, m.pattern));
    if (drawn) o.map = drawn.map;
    else if (m.pattern || m.image) o.map = this.texture(m, house);
    if (m.image && m.tint !== true) o.color.set('#ffffff');
    if (m.matte) {
      o.roughness = 1;
      o.envMapIntensity = 0;
    }
    if (m.frost) o.color.multiplyScalar(m.reflect ?? 0.4);
    /* what a milky sheet throws back; the rest goes through it or is lost */ if (m.opacity) {
      o.transparent = true;
      o.opacity = m.opacity;
      o.side = THREE.DoubleSide;
      o.depthWrite = false;
    }
    if (m.ghost) {
      o.transparent = true;
      o.opacity = m.ghost;
      o.depthWrite = false;
    }
    /* only looks see-through: for light and shadows it is as solid as any wall */ if (m.glow) {
      o.emissive.set(m.color);
      o.emissiveIntensity = m.glow;
    }
    if (m.lamp) o.color.set('#f6f5f2');
    /* a bulb that is off is white, whatever the color of its light */ o.shadowSide =
      THREE.DoubleSide;
    if (!shines(m)) o.envMap = this.env;
    if (m.opacity < 0.5) o.color.multiplyScalar(0.1);
    lit(
      o,
      drawn && surface(drawn, m),
      o.transparent
        ? 0
        : m.milky || m.soft === 'fluffy'
          ? 1.25
          : m.soft || m.pattern === 'linen'
            ? 1.6
            : m.pattern === 'turf'
              ? 'lawn'
              : 0,
      m.polished,
      shines(m),
    );
    o.userData.polished = !!m.polished;
    if (m.clear) clearGlass(o);
    if (m.stain) stainedGlass(o, m);
    mats.set(name, o);
    return o;
  },
  shape(p, folds) {
    const g = new THREE.BufferGeometry(),
      f = a => {
        const o = new Float32Array(a.length);
        for (let i = 0; i < a.length; i += 3) {
          o[i] = a[i];
          o[i + 1] = a[i + 2];
          o[i + 2] = -a[i + 1];
        }
        return new THREE.BufferAttribute(o, 3);
      };
    g.setAttribute('position', f(p.pos));
    g.setAttribute('normal', f(p.nor));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(p.uv, 2));
    if (folds) {
      const n = p.pos.length / 3,
        c = new Float32Array(n * 3).fill(1);
      if (p.shade) for (let i = 0; i < n; i++) c.fill(p.shade[i], i * 3, i * 3 + 3);
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    }
    g.setIndex(p.idx);
    const q = g.toNonIndexed();
    g.dispose();
    g.copy(q);
    g.setIndex(null);
    return g;
  },
  // a color being tried in the picker: only what one sees, until it is kept and the house is built again
  tint(name, color) {
    const m = this.mats?.get(name);
    if (m?.color) {
      m.color.set(color);
      this.dirty = true;
    }
  },
  // For the light until the new one is there: a piece that only got another material keeps what it had, and where something went or moved away, what it stood on is uncovered (`freed`, see `uncover` in light.js)
  changed(gone, kept) {
    const left = gone.filter(
        m => m !== this.ground && !m.userData.part.plant && !kept.has(m.geometry),
      ),
      by = new Map(),
      name = m => {
        const { kind, id, pos, idx } = m.userData.part;
        return `${kind} ${id} ${pos.length} ${idx.length} ${pos[0]} ${pos[1]} ${pos[2]}`;
      };
    for (const m of left) by.set(name(m), m);
    for (const m of this.root.children) {
      if (m.userData.part.plant || m.geometry.attributes.uv1) continue;
      const k = name(m),
        o = by.get(k),
        [a, b] = [o?.userData.part, m.userData.part];
      if (
        !o?.geometry.attributes.uv1 ||
        !['pos', 'nor', 'idx'].every(e => a[e].every((v, i) => v === b[e][i]))
      )
        continue;
      by.delete(k);
      left.splice(left.indexOf(o), 1);
      for (const e of ['uv1', 'lent']) {
        const l = o.geometry.attributes[e];
        if (l) m.geometry.setAttribute(e, new THREE.BufferAttribute(l.array, l.itemSize));
      }
      this.fresh = true;
    }
    this.freed = [];
    for (const m of left) {
      const b = m.geometry.boundingBox;
      if (!b || m.userData.part.context) continue;
      const size = b.getSize(new THREE.Vector3());
      if (size.x * size.y * size.z < 600)
        this.freed.push([b.min.x, -b.max.z, b.min.y, b.max.x, -b.min.z, b.max.y]);
      /* larger ones, as all the siding in one piece, hold half the house */
    }
  },
  setModel(model, house) {
    if (house !== this.house) {
      this.soft.clear();
      this.fade = null;
      this.shapes.clear();
      this.paints.clear();
      this.lights.clear();
      this.expo = null;
      this.baked = null;
      this.wantLight = null;
      this.unlit = { since: 0 };
      this.veil = 1;
      this.wash = 0;
      this.rise = 0;
    }
    const same = house === this.house,
      spare = new Map(),
      gone = this.root.children.slice(),
      kept = new Set(),
      stock = this.stock || new Map(),
      next = (this.stock = new Map()); // what an edit leaves as it was keeps its shape on the graphics chip and its material. Made anew, every move of a chair sent the whole house to the chip and had the browser write all drawing programs again, while the page stood still
    const nameOf = p => `${p.kind}|${p.id}|${p.mat}|${p.dyn?.key || ''}|${!!p.dyn?.grip}`;
    if (same)
      for (const m of gone) {
        const k = nameOf(m.userData.part);
        if (spare.has(k)) spare.get(k).push(m);
        else spare.set(k, [m]);
      }
    const twin = p => {
      if (p.dyn?.into !== undefined || !same) return null;
      /* the slats of a shutter change their shape as they move */ const name = nameOf(p),
        l = spare.get(name),
        fits = m => {
          const q = m.userData.part;
          return (
            !!q.plant === !!p.plant &&
            m.userData.folds === !!model.materials[p.mat].folds &&
            ['pos', 'nor', 'uv', 'idx', 'shade', 'tone'].every(k => alike(q[k], p[k]))
          );
        },
        i = l ? l.findIndex(fits) : -1;
      if (i >= 0) return l.splice(i, 1)[0];
      const back = this.shapes.take(name, fits);
      /* its places in the picture of the light are those of back then */ for (const k of [
        'uv1',
        'lent',
      ])
        back?.geometry.deleteAttribute(k);
      return back;
    };
    this.root.clear();
    for (const [k, t] of this.texCache)
      if (
        k[0] !== '|' &&
        !k.startsWith(`${house}~${past.turn}|`) &&
        !k.startsWith(`${readAs(house)}|`)
      ) {
        t.dispose();
        this.texCache.delete(k);
      }
    /* pictures of versions looked at before */ this.model = model;
    this.house = house;
    this.built = (this.built || 0) + 1;
    const was = this.baked && this.dyn;
    this.dyn = new Map();
    /* was: a door that still borrows light goes on doing so after an edit */ const mats =
        new Map(),
      box = new THREE.Box3(),
      mat = name => {
        if (mats.has(name)) return mats.get(name);
        const d = model.materials[name],
          key = `${d.image ? readAs(house) : ''}${JSON.stringify(d)}`,
          old = stock.get(name)?.key === key ? stock.get(name) : this.paints.take(`${name}|${key}`);
        let o;
        if (same && old) {
          o = old.o;
          if (stock.get(name) === old) stock.delete(name);
          mats.set(name, o);
          o.color.copy(old.color);
          /* a color may have been tried on it */ if (o.emissive) {
            o.emissive.copy(old.glow);
            o.emissiveIntensity = old.power;
          }
          next.set(name, old);
        } else {
          o = this.material(mats, name, model, house);
          next.set(name, {
            key,
            o,
            color: o.color.clone(),
            glow: o.emissive?.clone(),
            power: o.emissiveIntensity,
          });
        }
        return o;
      };
    this.mats = mats;
    for (const p of model.parts) {
      const old = twin(p),
        folds = !!model.materials[p.mat].folds;
      if (p.plant) {
        this.addPlant(p, mat(p.mat), this.root, old).userData.folds = folds;
        if (old) {
          kept.add(old.geometry);
          kept.add(old.userData.full);
        }
        if (!p.context)
          for (const s of [0, 1])
            box.expandByPoint(
              T(
                [0, 1, 2].map(k => {
                  let v = s ? -1e9 : 1e9;
                  for (let i = k; i < p.pos.length; i += 3)
                    v = s ? Math.max(v, p.pos[i]) : Math.min(v, p.pos[i]);
                  return v;
                }),
              ),
            );
        continue;
      }
      const g = old ? old.geometry : this.shape(p, folds);
      if (old) kept.add(g);
      const m = new THREE.Mesh(g, mat(p.mat));
      m.userData.part = p;
      m.userData.folds = folds;
      m.castShadow = !model.materials[p.mat].opacity;
      m.receiveShadow = true;
      this.root.add(m);
      if (!old) g.computeBoundingBox();
      if (!p.context) box.union(g.boundingBox);
      if (p.dyn) {
        if (!this.dyn.has(p.dyn.key))
          this.dyn.set(p.dyn.key, {
            d: p.dyn,
            m: [],
            t: this.open.get(p.dyn.door) ?? p.dyn.open,
            l: this.open.get(p.dyn.turns) || 0,
            lent: !!was?.get(p.dyn.key)?.lent,
          });
        this.dyn.get(p.dyn.key).m.push(m);
      }
    }
    this.changed(gone, kept);
    for (const m of gone) {
      const whole = [m.geometry, m.userData.full, m.userData.loose].filter(Boolean);
      if (
        same &&
        m !== this.ground &&
        m.userData.part.dyn?.into === undefined &&
        !whole.some(g => kept.has(g))
      )
        this.shapes.put(nameOf(m.userData.part), m);
      else for (const g of new Set(whole)) if (!kept.has(g)) g.dispose();
    }
    if (same) for (const [name, s] of stock) this.paints.put(`${name}|${s.key}`, s);
    else
      this.cast = [
        ...(this.cast || []),
        ...[...stock.values()].map(s => s.o),
      ]; /* let go after the next picture, so that new materials can take over their drawing programs */
    // door leaves as things to bump into: the outline of each, closed
    for (const d of this.dyn.values()) {
      const w =
        model.walls.find(
          w => w.id === model.openings.find(o => o.kind === 'door' && o.id === d.d.door)?.in,
        ) || d.d.wall;
      if (!w) continue;
      let best = null;
      for (const m of d.m) {
        const q = m.userData.part.pos,
          b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
        for (let i = 0; i < q.length; i += 3) {
          const v = [
            q[i] * w.u[0] + q[i + 1] * w.u[1],
            q[i] * w.v[0] + q[i + 1] * w.v[1],
            q[i + 2],
          ];
          for (let k = 0; k < 3; k++) {
            b[k] = Math.min(b[k], v[k]);
            b[k + 3] = Math.max(b[k + 3], v[k]);
          }
        }
        const a = (b[3] - b[0]) * (b[5] - b[2]);
        if (!best || a > best.a) best = { a, b };
      }
      const b = best.b;
      d.leaf = {
        P: [
          [b[0], b[1]],
          [b[3], b[1]],
          [b[3], b[4]],
          [b[0], b[4]],
        ].map(([s, t]) => [s * w.u[0] + t * w.v[0], s * w.u[1] + t * w.v[1]]),
        z0: b[2],
        z1: b[5],
      };
    }
    {
      const P = [...this.dyn.values()].flatMap(d => d.m),
        held = new Set(P.filter(m => m.userData.part.dyn.grip).map(m => m.userData.part.dyn.door));
      this.grips = P.filter(m => {
        const y = m.userData.part.dyn;
        m.userData.whole = !y.grip && !y.turns;
        return y.grip || (y.turns && !y.shift) || !held.has(y.door);
      });
    }
    this.knobs = Map.groupBy(
      this.root.children.filter(m => m.userData.part?.sets),
      m => m.userData.part.sets,
    ); // objects that a click on them switches to the next alternative of an option
    for (const d of this.dyn.values()) this.poseDoor(d);
    this.box = box.isEmpty()
      ? new THREE.Box3(new THREE.Vector3(-10, 0, -10), new THREE.Vector3(10, 10, 10))
      : box;
    // the ground: one grid near the house, its edge values carried on to the horizon
    const G = (this.groundData = this.groundOf());
    const gg = new THREE.BufferGeometry();
    gg.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        G.idx.flatMap(i => [G.pos[i * 3], G.pos[i * 3 + 2], -G.pos[i * 3 + 1]]),
        3,
      ),
    );
    gg.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(
        G.idx.flatMap(() => [0, 1, 0]),
        3,
      ),
    );
    const gr = new THREE.Mesh(
      gg,
      (this.soil ||= lit(new THREE.MeshStandardMaterial({ roughness: 1, envMap: this.env }))),
    );
    gr.material.color.set(model.materials.grass.color);
    gr.receiveShadow = true;
    gr.userData.part = { id: 'ground', kind: 'site', mat: 'grass', src: null };
    this.root.add(gr);
    this.ground = gr;
    this.sel = this.sel
      .map(
        s =>
          model.parts.find(p => p.id === s.id && p.kind === s.kind && p.mat === s.mat) ||
          model.parts.find(p => p.id === s.id && p.kind === s.kind),
      )
      .filter(Boolean)
      .map(p => ({ id: p.id, kind: p.kind, mat: p.mat, src: p.src }));
    this.outline();
    this.light(false);
    this.relight();
    this.visible();
    if (this.xrayOn) this.setXray(true);
    this.dirty = true;
  },
  // trees come as finished meshes. They are picked by their rough stand-in, not leaf by leaf
  addPlant(p, mat, to = this.root, old = null) {
    const was = old && (old.userData.full || old.geometry),
      g = was || new THREE.BufferGeometry(),
      f = a => {
        const o = new Float32Array(a.length);
        for (let i = 0; i < a.length; i += 3) {
          o[i] = a[i];
          o[i + 1] = a[i + 2];
          o[i + 2] = -a[i + 1];
        }
        return new THREE.BufferAttribute(o, 3);
      };
    if (!was) {
      g.setAttribute('position', f(p.pos));
      g.setAttribute('normal', f(p.nor));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(p.uv, 2));
      g.setAttribute('tone', new THREE.Float32BufferAttribute(p.tone, 4));
      g.setIndex(p.idx);
    }
    const m = new THREE.Mesh(g, mat);
    m.userData.part = p;
    m.castShadow = m.receiveShadow = true;
    to.add(m);
    if (!p.proxy) return m;
    m.userData.full = g;
    if (old?.userData.loose) m.userData.loose = old.userData.loose;
    if (this.foliageOn) this.thin(m);
    const q = new THREE.BufferGeometry();
    q.setAttribute('position', f(p.proxy.pos));
    q.setIndex(p.proxy.idx);
    const stand = new THREE.Mesh(q);
    m.raycast = (r, hits) => {
      const l = [];
      stand.raycast(r, l);
      for (const h of l) hits.push({ ...h, object: m });
    };
    return m;
  },
  // a tree of fewer, larger leaf cards while foliage is painted (foliage.js), or its full self
  thin(m, on = true) {
    const u = m.userData,
      g = on ? (u.loose ??= loose(u.full)) : u.full;
    if (g && g !== m.geometry) {
      m.geometry.dispose();
      m.geometry = g;
    }
  },
  ghost(model, r = 0.5) {
    // null takes it away
    if (this.preview) {
      this.scene.remove(this.preview);
      this.preview.traverse(o => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
      this.preview = null;
      this.dirty = true;
    }
    if (!model) return;
    const g = (this.preview = new THREE.Group()),
      mats = new Map(),
      sky = this.dir ? daylight(this.dir).sky([0, 0, 1])[1] : 1;
    for (const p of model.parts) {
      const m = this.material(mats, p.mat, model, this.house);
      if (p.plant) {
        this.addPlant(p, m, g);
        continue;
      }
      m.emissive.set(m.color);
      m.emissiveIntensity = sky * 0.8;
      g.add(new THREE.Mesh(this.shape(p), m));
    } // no soft light has been worked out for it yet, so it shines a little
    for (const m of g.children) m.castShadow = false;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(r + 0.03, r + 0.11, 48),
      new THREE.MeshBasicMaterial({
        color: 0x1769ff,
        toneMapped: false,
        depthTest: false,
        transparent: true,
        side: THREE.DoubleSide,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    g.add(ring);
    g.visible = false;
    this.scene.add(g);
  },
  ghostAt(p, turn = 0) {
    if (!this.preview) return;
    this.preview.visible = !!p;
    if (p) this.preview.position.copy(T(p));
    this.preview.rotation.y = (turn * Math.PI) / 180;
    this.dirty = true;
  },
});
