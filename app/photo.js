// Photo quality: packs what the 3D view is showing (shapes, materials, open doors, sun) for the renderer in render/, and asks it for pictures.
import * as THREE from 'three';
import { daylight } from './light-core.js';
import { PATTERNS, slot } from './textures.js';
const KIND = { solid: 0, glass: 1, frost: 2, leaf: 3, bark: 4, milk: 5 };
export function pack(S, shown = m => m.visible, on = S.lampsOn()) {
  const M = S.model,
    meshes = S.root.children.filter(m => m.userData.part && shown(m)),
    mats = [],
    names = new Map(),
    textures = [],
    texAt = new Map(),
    masks = [],
    alphaAt = new Map();
  const texture = (key, make) => {
    if (!texAt.has(key)) {
      texAt.set(key, textures.length);
      textures.push(make());
    }
    return texAt.get(key);
  };
  const canvas = img => {
    const c = document.createElement('canvas');
    c.width = Math.min(2048, img.width);
    c.height = Math.round((img.height * c.width) / img.width);
    const g = c.getContext('2d', { willReadFrequently: true });
    g.translate(0, c.height);
    g.scale(1, -1);
    g.drawImage(img, 0, 0, c.width, c.height);
    return { w: c.width, h: c.height, srgb: 1, data: g.getImageData(0, 0, c.width, c.height).data };
  };
  const material = name => {
    if (names.has(name)) return names.get(name);
    const m = M.materials[name],
      o = S.mats.get(name),
      mirror = name === 'mirror' || m.mirror,
      kind = m.leaf
        ? 'leaf'
        : m.bark
          ? 'bark'
          : m.frost
            ? m.milky
              ? 'milk'
              : 'frost'
            : m.opacity < 0.5
              ? 'glass'
              : 'solid',
      a = new Float32Array(32),
      c = new THREE.Color(m.image && m.tint !== true && !m.flutes ? '#ffffff' : m.color);
    let col = [c.r, c.g, c.b],
      tex = -1;
    const drawn = !m.image && PATTERNS[m.pattern] && S.drawn[m.pattern];
    if (kind === 'leaf') {
      col = o.color.toArray();
      const t = o.map;
      tex = texture(`leaf ${m.leaf}`, () => ({
        w: t.image.width,
        h: t.image.height,
        srgb: 1,
        data: t.image.data,
      }));
      if (!alphaAt.has(m.leaf)) {
        alphaAt.set(m.leaf, masks.length);
        const d = t.image.data,
          q = new Uint8Array(512 * 512);
        for (let k = 0; k < q.length; k++) q[k] = d[k * 4 + 3];
        masks.push(q);
      }
      a[16] = alphaAt.get(m.leaf);
    } else if (drawn) {
      const [w, h] = PATTERNS[m.pattern].px;
      tex = texture(`drawn ${m.pattern}`, () => {
        const data = new Uint8Array(w * h * 4);
        S.R.readRenderTargetPixels(drawn.rt, 0, 0, w, h, data);
        return { w, h, srgb: 0, data };
      });
    } else if (o?.map?.image?.width && !m.flutes) {
      const t = o.map;
      tex = texture(`image ${m.image || m.pattern}`, () => canvas(t.image));
      t.updateMatrix();
      const e = t.matrix.elements;
      a.set([e[0], e[3], e[6], 0, e[1], e[4], e[7], 0], 20);
    }
    a.set([...col, mirror ? 0.02 : Math.max(0.03, m.rough ?? 0.7)], 0);
    a.set(
      [
        mirror ? 1 : (m.metal ?? 0),
        KIND[kind],
        tex,
        kind === 'milk'
          ? m.frost
          : kind === 'glass'
            ? m.stain || 0
            : kind === 'frost'
              ? m.flutes || 0
              : m.through || 0,
      ],
      4,
    );
    if (drawn) {
      const b = m.boards;
      a.set([...drawn.avg, drawn.bump * (m.relief ?? 1)], 8);
      a.set([b?.w || 1, b?.l || 0, b?.gap ?? 0.008, b?.vary ?? 0.3], 12);
      a.set(
        [
          ...drawn.size,
          b?.shift || 0,
          (b ? 1 : 0) +
            (b?.stack ? 2 : 0) +
            (/concrete|stucco|aggregate|rawclay|boardform|plankform/.test(m.pattern) ? 4 : 0) +
            (/turf|soil/.test(m.pattern) ? 8 : 0) +
            (m.pattern === 'aggregate' ? 16 : 0) +
            (m.pattern === 'boardform' ? 32 : 0) +
            (m.pattern === 'turf' ? 64 : 0) +
            (/tileglaze/.test(m.pattern) ? 128 : 0) +
            (m.pattern === 'plankform' ? 256 : 0) +
            (m.pattern === 'velvet' ? 512 : 0),
        ],
        16,
      );
      a[20] = slot(m);
    }
    if (m.lamp) a[7] = -1;
    a.set(
      [
        ...(m.glow
          ? new THREE.Color(m.color)
              .toArray()
              .map(
                (v, k) =>
                  v * m.glow * (m.lamp ? on[M.lamps.findIndex(l => l.mat === name)]?.[k] || 0 : 1),
              )
          : [0, 0, 0]),
        m.bark || (kind === 'frost' && m.haze) || 0,
      ],
      28,
    );
    names.set(name, mats.length);
    mats.push(a);
    return names.get(name);
  };
  const solid = m => {
      const a = M.materials[m.userData.part.mat];
      return !a.leaf && !(a.opacity < 0.5);
    },
    order = [...meshes.filter(solid), ...meshes.filter(m => !solid(m))];
  let nv = 0,
    ni = 0,
    opaque = 0;
  for (const m of order) {
    const g = m.geometry,
      n = g.attributes.position.count;
    nv += n;
    ni += g.index ? g.index.count : n;
    if (solid(m)) opaque = ni / 3;
  }
  const pos = new Float32Array(nv * 3),
    nor = new Float32Array(nv * 3),
    uv = new Float32Array(nv * 2),
    luv = new Float32Array(nv * 2),
    tone = new Uint8Array(nv * 4).fill(127),
    idx = new Uint32Array(ni),
    tm = new Uint16Array(ni / 3),
    windows = [];
  let v = 0,
    i = 0;
  const p = new THREE.Vector3(),
    N = new THREE.Matrix3();
  for (const m of order) {
    const g = m.geometry,
      P = g.attributes.position,
      n = P.count,
      k = material(m.userData.part.mat),
      i0 = i;
    m.updateMatrixWorld();
    N.getNormalMatrix(m.matrixWorld);
    for (let q = 0; q < n; q++) {
      p.fromBufferAttribute(P, q)
        .applyMatrix4(m.matrixWorld)
        .toArray(pos, (v + q) * 3);
      p.fromBufferAttribute(g.attributes.normal, q)
        .applyMatrix3(N)
        .normalize()
        .toArray(nor, (v + q) * 3);
    }
    if (g.attributes.uv) uv.set(g.attributes.uv.array, v * 2);
    if (g.attributes.uv1) luv.set(g.attributes.uv1.array, v * 2);
    if (g.attributes.tone) {
      const t = g.attributes.tone.array;
      for (let q = 0; q < n * 4; q++) tone[v * 4 + q] = Math.min(255, t[q] * 127.5);
    }
    if (g.index) for (let q = 0; q < g.index.count; q++) idx[i++] = v + g.index.array[q];
    else for (let q = 0; q < n; q++) idx[i++] = v + q;
    tm.fill(k, i0 / 3, i / 3);
    if (
      mats[k][5] === KIND.glass &&
      !m.userData.part.context &&
      !M.materials[m.userData.part.mat].inner
    )
      windows.push(portal(pos, idx, i0, i));
    v += n;
  }
  // in the list of windows, the lamps that are on come last: middle, half width, light, half height; spotlights after the others, with their direction and cone; then a row of zeros
  const portals = windows
      .filter(w => w && w[3] > 0.3)
      .sort((a, b) => b[3] - a[3])
      .slice(0, 24),
    L = new Float32Array(mats.length * 32),
    lit = M.lamps.flatMap((l, i) =>
      on[i] ? [{ ...l, rgb: l.rgb.map((v, k) => v * on[i][k]) }] : [],
    ),
    lamps = [...lit.filter(l => !l.dir).slice(0, 24), ...lit.filter(l => l.dir).slice(0, 8)],
    W = new Float32Array((portals.length + lamps.length + 1) * 16);
  lamps.forEach((l, k) =>
    W.set(
      [
        l.at[0],
        l.at[2],
        -l.at[1],
        l.r,
        ...l.rgb,
        l.h,
        ...(l.dir ? [l.cone[1], 0, 0, 1, l.dir[0], l.dir[2], -l.dir[1], l.cone[0]] : []),
      ],
      (portals.length + k) * 16,
    ),
  );
  mats.forEach((a, k) => L.set(a, k * 32));
  portals.forEach((a, k) => W.set(a, k * 16));
  const parts = [],
    head = { tris: ni / 3, opaque, portalCount: portals.length, textures: [] };
  let at = 0;
  const add = a => {
    const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    parts.push(b);
    const r = [at, b.length];
    at += b.length;
    const pad = (4 - (at % 4)) % 4;
    if (pad) {
      parts.push(new Uint8Array(pad));
      at += pad;
    }
    return r;
  };
  Object.entries({
    pos,
    nor,
    uv,
    tone,
    idx,
    tm,
    mats: L,
    portals: W,
    luv,
    alpha: join(masks),
  }).forEach(([k, a]) => (head[k] = add(a)));
  for (const t of textures) head.textures.push([t.w, t.h, add(t.data)[0], t.srgb]);
  return { head, blob: new Blob(parts) };
}
const join = l => {
  const o = new Uint8Array(l.reduce((s, a) => s + a.length, 0));
  let i = 0;
  for (const a of l) {
    o.set(a, i);
    i += a.length;
  }
  return o;
};
// the flat rectangle around a pane of glass: light is aimed at it
function portal(pos, idx, a, b) {
  const at = k => new THREE.Vector3().fromArray(pos, idx[k] * 3),
    e = new THREE.Vector3(),
    f = new THREE.Vector3();
  let best = 0,
    n = null;
  for (let k = a; k < b; k += 3) {
    const o = at(k),
      c = e
        .copy(at(k + 1))
        .sub(o)
        .clone()
        .cross(f.copy(at(k + 2)).sub(o)),
      l = c.length();
    if (l > best * 1.001) {
      best = l;
      n = c.divideScalar(l);
    }
  }
  if (!n) return null;
  const u =
    Math.abs(n.y) > 0.99
      ? new THREE.Vector3(1, 0, 0)
      : new THREE.Vector3(0, 1, 0).cross(n).normalize();
  u.addScaledVector(n, -u.dot(n)).normalize();
  const w = n.clone().cross(u),
    lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let k = a; k < b; k++) {
    const p = at(k);
    [u, w, n].forEach((d, q) => {
      const s = p.dot(d);
      lo[q] = Math.min(lo[q], s);
      hi[q] = Math.max(hi[q], s);
    });
  }
  const O = new THREE.Vector3()
      .addScaledVector(u, lo[0])
      .addScaledVector(w, lo[1])
      .addScaledVector(n, (lo[2] + hi[2]) / 2),
    x = hi[0] - lo[0],
    y = hi[1] - lo[1];
  return [...O, x * y, ...u.multiplyScalar(x), 0, ...w.multiplyScalar(y), 0, ...n, 0];
}
export function view(S, cam, width, height) {
  cam.updateMatrixWorld();
  const e = cam.matrixWorld.elements,
    h = Math.tan((cam.fov * Math.PI) / 360),
    d = S.dir,
    up = d[2],
    c = (v, a, b) => Math.max(a, Math.min(b, v)),
    sun = daylight(d).sun;
  return {
    width,
    height,
    leafSky: S.plantLight.sky.value.toArray(),
    leafGround: S.plantLight.ground.value.toArray(),
    pos: [e[12], e[13], e[14]],
    right: [e[0], e[1], e[2], (h * width) / height],
    up: [e[4], e[5], e[6], h],
    fwd: [-e[8], -e[9], -e[10]],
    sunDir: [d[0], d[2], -d[1]],
    sun: up > 0 ? sun : [0, 0, 0],
    sky: [c((up + 0.14) / 0.34, 0, 1) ** 2, c(1 - Math.abs(up) / 0.3, 0, 1), 0],
    inside: cam !== S.orbit.object && !!S.roomAt([e[12], -e[14], e[13]]),
  };
}
// what the packed scene depends on, so that it is only sent again when something changed
export const stamp = (S, roof = '') =>
  [
    S.house,
    S.built,
    !!S.foliageOn,
    S.baked?.h,
    roof,
    S.root.children.filter(m => m.visible).length,
    ...[...S.dyn.values()].map(d => d.t + (d.l || 0) * 10),
    S.model && S.dir ? S.lampsOn() : '',
  ].join();
// the soft light the live view shows now, once it is finished: photo rays may end on it. null while it is still being worked out
async function softLight(S, wait) {
  const ok = await Promise.race([S.settled().then(() => true), pause(wait)]);
  return ok && S.tex
    ? {
        id: `${S.house} ${S.baked?.h} ${S.lit}`,
        w: S.tex.image.width,
        h: S.tex.image.height,
        data: S.tex.image.data,
      }
    : null;
}
let sent = null,
  sentLight = null,
  n = 0;
export async function send(S, key, shown, on) {
  if (sent?.key === key) return sent.id;
  const { head, blob } = pack(S, shown, on),
    id = `${Date.now()}-${++n}`;
  const r = await fetch('/api/photo/scene', {
    method: 'POST',
    headers: { 'x-scene': encodeURIComponent(JSON.stringify({ ...head, id })) },
    body: blob,
  });
  if (!r.ok) throw new Error((await r.json()).error);
  sent = { key, id };
  sentLight = null;
  return id;
}
async function sendLight(l) {
  if (!l || sentLight === l.id) return;
  const r = await fetch('/api/photo/light', {
    method: 'POST',
    headers: { 'x-light': JSON.stringify({ w: l.w, h: l.h, id: l.id }) },
    body: l.data,
  });
  if (!r.ok) throw new Error((await r.json()).error);
  sentLight = l.id;
}
export async function take(
  S,
  key,
  shown,
  /** @type {any} */ { soft, on, ...v },
  signal = undefined,
) {
  // → { blob, info }
  for (let go = 0; ; go++) {
    const scene = await send(S, key, shown, on);
    await sendLight(soft);
    const r = await fetch('/api/photo/view', {
      method: 'POST',
      body: JSON.stringify({ ...v, light: soft?.id, scene }),
      signal,
    });
    if (r.ok) return { blob: await r.blob(), info: JSON.parse(r.headers.get('x-info')) };
    if (r.status === 410 && !go) {
      sent = null;
      continue;
    }
    throw new Error((await r.json()).error);
  }
}
const pause = ms => new Promise(r => setTimeout(r, ms));
// works up to `samples` in short turns, so that moving away stops it at once
export async function finish(S, key, shown, v, signal) {
  for (;;) {
    const x = await take(S, key, shown, { ...v, budgetMs: 400 }, signal);
    if (x.info.samples >= v.samples) return x;
  }
}
// Shows traced light over the live view: quick small frames while anything moves, then better and better ones once it holds still
const STAGES = [
  [1, 3],
  [1, 12],
  [1, 48],
  [1, 200],
];
export class Photo {
  /** @type {any} */
  tell;
  /** @type {any} */
  over;
  /** @type {any} */
  S;
  /** @type {any} */
  canvas;
  /** @type {any} */
  held;
  constructor(S, canvas, over, tell) {
    Object.assign(this, {
      S,
      canvas,
      over,
      tell,
      on: false,
      held: 0,
      busy: false,
      wide: 800,
      pace: 0,
      failed: 0,
    });
    this.g = over.getContext('2d');
  }
  set(on) {
    this.on = on;
    this.tell(on ? 'Lifelike light (P)' : '');
    if (on) this.loop();
    else this.hide();
  }
  hide() {
    if (!this.over.hidden) {
      this.over.hidden = true;
      this.S.covered = false;
      this.S.dirty = true;
    }
  }
  key() {
    const S = this.S,
      c = S.active;
    c.updateMatrixWorld();
    return [
      stamp(S),
      S.mode,
      S.lit,
      S.hour,
      S.day,
      this.canvas.clientWidth,
      this.canvas.clientHeight,
      c.fov,
      ...c.matrixWorld.elements.map(v => v.toFixed(4)),
    ].join();
  }
  // a finished picture as a data address, its plants painted over if the view has that on (foliage.js)
  async url(blob, cam, roof) {
    if (!this.S.foliageOn)
      return new Promise(r => {
        const f = new FileReader();
        f.onload = () => r(f.result);
        f.readAsDataURL(blob);
      });
    const b = await createImageBitmap(blob),
      c = document.createElement('canvas'),
      g = c.getContext('2d');
    c.width = b.width;
    c.height = b.height;
    g.drawImage(b, 0, 0);
    this.S.paintOver(g, b, cam, b.width, b.height, { apart: true, roof });
    b.close();
    return c.toDataURL('image/jpeg', 0.95);
  }
  async show(x, cam) {
    const b = await createImageBitmap(x.blob),
      o = this.over;
    if (!this.on || this.held || this.canvas.hidden) return b.close();
    if (o.width !== b.width || o.height !== b.height) {
      o.width = b.width;
      o.height = b.height;
    }
    this.g.drawImage(b, 0, 0);
    this.S.paintOver(this.g, b, cam, b.width, b.height);
    b.close();
    o.hidden = false;
    this.S.covered = true;
    this.S.onlevel?.(x.info.exposure[0]);
  } // covered: the live view below stops drawing, which leaves the graphics chip to this
  async loop() {
    if (this.busy) return;
    this.busy = true;
    const S = this.S;
    let seen = null,
      since = 0,
      stage = 0,
      fresh = true,
      frames = 0,
      shown = Promise.resolve();
    const swing = () =>
      [...S.dyn.values()].some(
        d =>
          d.t !== (S.open.get(d.d.door) ?? d.d.open) || (d.l || 0) !== (S.open.get(d.d.turns) || 0),
      );
    try {
      while (this.on) {
        if (
          this.held ||
          document.hidden ||
          this.canvas.hidden ||
          !S.model?.walls.length ||
          swing()
        ) {
          this.hide();
          seen = null;
          fresh = true;
          await pause(60);
          continue;
        } // moving doors are left to the live view
        const k = this.key(),
          t = performance.now(),
          W = this.canvas.clientWidth,
          H = this.canvas.clientHeight,
          cam = S.active,
          from = cam.clone(),
          key = stamp(S);
        if (k !== seen) {
          if (seen === null) this.tell('Lifelike light: starting…');
          seen = k;
          since = t;
          stage = 0;
        }
        if (!W || !H) {
          await pause(60);
          continue;
        }
        if (this.loading !== `${S.house} ${S.built}`) {
          const b = S.built;
          await Promise.all([...S.loading]);
          this.loading = `${S.house} ${b}`;
        }
        if (t - since < 180) {
          const w = Math.min(this.wide, 2048),
            at = performance.now(),
            known = sent?.key === key,
            x = await take(S, key, undefined, {
              ...view(S, cam, Math.round(w), Math.round((w * H) / W)),
              soft: await softLight(S, 0),
              live: true,
              fresh,
            });
          shown = shown.then(() => this.show(x, from));
          fresh = false;
          const ms = performance.now() - at;
          if (known) {
            this.pace = this.pace ? this.pace * 0.9 + ms * 0.1 : ms;
            if (++frames > 25) {
              frames = 0;
              const to =
                this.pace > 75 ? this.wide * 0.8 : this.pace < 38 ? this.wide * 1.25 : this.wide;
              this.wide = Math.max(480, Math.min(1120, Math.round(to / 16) * 16));
            }
          }
          this.tell('Photo');
          continue;
        } // the next frame starts while this one is being put on screen
        await shown;
        if (stage >= STAGES.length) {
          await pause(40);
          continue;
        }
        const [part, samples] = STAGES[stage],
          full = part * Math.min(Math.min(devicePixelRatio, 1.5), 2048 / Math.max(W, H)),
          x = await take(S, key, undefined, {
            ...view(S, cam, Math.round(W * full), Math.round(H * full)),
            soft: await softLight(S, 0),
            samples,
            budgetMs: 120,
          });
        if (this.key() !== k) continue;
        if (x.info.samples >= samples) {
          await this.show(x, from);
          stage++;
          this.sharp = { key: k, stage };
          this.tell(
            stage < STAGES.length ? 'Lifelike light: refining…' : 'Lifelike light: done (P)',
          );
        }
      }
    } catch (e) {
      this.on = false;
      this.tell('', e.message);
    } finally {
      this.busy = false;
      this.hide();
    }
  }
  // the view in lifelike light for the photobook: the middle of the picture on the screen, cut to this shape, as soon as it is sharp enough (48 samples). Only when the user moves on before that is it made anew from where they stood
  async still(width, height) {
    const S = this.S,
      pose = () => {
        const c = S.active;
        c.updateMatrixWorld();
        return [S.mode, c.fov, ...c.matrixWorld.elements.map(v => v.toFixed(4))].join();
      },
      from = pose(),
      cam = S.framed(width / height),
      mode = S.mode,
      end = performance.now() + 25000;
    while (this.on && !document.hidden && pose() === from && performance.now() < end) {
      // a hidden tab stops sharpening
      if (this.sharp?.stage > 2 && !this.over.hidden && this.sharp.key === this.key()) {
        const o = this.over,
          w = Math.min(o.width, Math.round((o.height * width) / height)),
          h = Math.min(o.height, Math.round((w * height) / width)),
          c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d').drawImage(
          o,
          Math.round((o.width - w) / 2),
          Math.round((o.height - h) / 2),
          w,
          h,
          0,
          0,
          w,
          h,
        );
        return c.toDataURL('image/jpeg', 0.95);
      }
      await pause(50);
    }
    return this.fresh(cam, mode, width, height);
  }
  async fresh(cam, mode, width, height) {
    const S = this.S;
    this.held++;
    this.hide();
    try {
      await Promise.all([...S.loading]);
      const v = view(S, cam, width, height),
        soft = await softLight(S, 15000),
        { blob } = await finish(S, stamp(S), undefined, {
          ...v,
          inside: mode === 'walk' && v.inside,
          soft,
          samples: 48,
        });
      return await this.url(blob, cam);
    } finally {
      this.held--;
      await pause(0);
    }
  }
  // one finished picture from any camera, for Claude. The user's own photo waits meanwhile
  async shot({
    eye,
    target,
    fov = 65,
    hour,
    roof = true,
    width = 1280,
    height = 800,
    samples = 64,
  }) {
    const S = this.S;
    this.held++;
    this.hide();
    try {
      await Promise.all([...S.loading]);
      const cam = new THREE.PerspectiveCamera(fov, width / height, 0.1, 2000),
        T = p => new THREE.Vector3(p[0], p[2], -p[1]);
      cam.position.copy(T(eye));
      cam.lookAt(T(target));
      const h0 = S.hour;
      if (hour !== undefined) {
        S.hour = hour;
        S.light(false);
      }
      const soft = await softLight(S, 15000),
        v = view(S, cam, width, height),
        dir = S.dir,
        on = S.lampsOn(dir);
      if (hour !== undefined && hour !== h0) v.exposure = undefined;
      if (hour !== undefined) {
        S.hour = h0;
        S.light(false);
        if (soft && hour !== h0) {
          soft.data = await S.soft.once(dir, on);
          soft.id += ` at ${hour}`;
        }
      }
      const { blob } = await finish(
        S,
        `${stamp(S)} ${roof} ${on}`,
        m => roof || m.userData.part.layer !== 'roof',
        { ...v, on, soft: soft?.data ? soft : null, samples },
      );
      return await this.url(blob, cam, roof);
    } finally {
      this.held--;
      await pause(0);
    }
  }
}
