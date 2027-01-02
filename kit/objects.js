// Things in the house: where they stand, what moves with them, the library, trees
import { KINDS } from './kinds.js';
import { grow } from './trees.js';
import { ASSETS } from './assets/index.js';
import { ccw, rect } from './geom.js';
import { here } from './begin.js';

/** @param {import('./steps.d.ts').Declare} b */
export function things(b) {
  const {
    slabs,
    objects,
    solids,
    materials,
    assets,
    now,
    boxes,
    need,
    claim,
    need_level,
    part,
    face,
    base,
    staged,
    kit,
  } = b;

  // free-form pieces. Inside object() their coordinates are local to the object.
  const world = p =>
    now.frame
      ? [
          now.frame.o[0] + now.frame.u[0] * p[0] + now.frame.v[0] * p[1],
          now.frame.o[1] + now.frame.u[1] * p[0] + now.frame.v[1] * p[1],
          now.frame.z + (p[2] || 0),
        ]
      : [p[0], p[1], (now.level?.z || 0) + (p[2] || 0)];
  const F = () => now.frame || { o: [0, 0], u: [1, 0], v: [0, 1], z: now.level?.z || 0 };
  const owner = (o, kind) => {
    if (now.holder) return now.holder;
    const h = base(o.id || `${kind}-${++now.auto}`, kind);
    if (o.id) claim(o.id, kind);
    objects.push(h);
    return h;
  };
  const bump = (o, pts, z) => {
    if (o.solid === true || (o.solid !== false && z[1] - z[0] > 0.3))
      solids.push({
        P: pts.map(p => world([...p, 0]).slice(0, 2)),
        z0: world([0, 0, z[0]])[2],
        z1: world([0, 0, z[1]])[2],
        staged: staged(),
        ...(o.points && z[1] - z[0] > 3.5 && { glass: true }), // a pane as tall as a wall is one, for whoever walks through things
        ...(now.holder && { on: `${now.holder.kind} ${now.holder.id}` }),
      });
  };
  // staging: furniture, lamps and other loose things, which the viewer can leave out. Everything drawn in fn counts as that; `staging: true` on an object, asset or tree does the same for one thing
  kit.staging = fn => {
    const keep = now.loose;
    now.loose = true;
    try {
      fn();
    } finally {
      now.loose = keep;
    }
  };
  // where a lamp gets its power: `at`, z = the middle of its plate on the ceiling or wall, `toward` = away from that. While staging is off, an electrical box shows there in place of a staged lamp
  kit.powerAt = ({ at = [0, 0], z, toward = [0, 0, -1] }) => {
    if (!now.holder) return;
    const o = world([0, 0, 0]);
    boxes.push({
      by: now.holder,
      level: now.level,
      p: world([...at, z]),
      n: world(toward).map((v, i) => v - o[i]),
    });
  };
  kit.object = (id, o, fn) => {
    if (typeof fn !== 'function')
      throw new Error(`object ${id}: third argument must be a function that draws it (${here()})`);
    stand('object', id, o, fn);
  };
  const stand = (kind, id, o, fn) => {
    claim(id, kind);
    const L = need_level(),
      a = ((o.turn || 0) * Math.PI) / 180,
      keep = [now.frame, now.holder];
    now.holder = base(id, kind, {
      context: !!o.context,
      layer: o.layer,
      ...(o.src && { src: o.src }),
      ...(o.product && { product: o.product }),
      ...(o.door && { door: o.door, leaf: o.leaf, grip: o.grip !== false }),
      ...(o.sets && { sets: o.sets }),
      ...(o.staging && { staged: true }),
      ...(/^[nsew]$/.test(o.front)
        ? { front: o.front }
        : kind === 'asset' && !assets[o.asset]?.overhead && { front: [Math.sin(a), -Math.cos(a)] }), // where to stand to look at it (app/front.js); the library's things are drawn facing -y
    });
    if (o.slide) {
      const [x, y] = o.slide,
        c = Math.cos(a),
        s = Math.sin(a),
        by = [x * c - y * s, x * s + y * c],
        l = Math.hypot(...by),
        u = by.map(q => q / l);
      now.holder.slides = {
        key: `slide ${id}`,
        door: id,
        kind: 'slide',
        by,
        open: o.open ? 1 : 0,
        wall: { u, v: [-u[1], u[0]] },
      };
    }
    if (o.flip) {
      const [x, y, z] = need(o.flip.at, `${kind} ${id}: flip.at`),
        c = Math.cos(a),
        s = Math.sin(a),
        u = [c, s];
      now.holder.slides = {
        key: `flip ${id}`,
        door: id,
        kind: 'slide',
        by: [0, 0],
        at: [o.at[0] + x * c - y * s, o.at[1] + x * s + y * c, L.z + (o.z || 0) + z],
        axis: u,
        ang: (need(o.flip.deg, `${kind} ${id}: flip.deg`) * Math.PI) / 180,
        open: o.open ? 1 : 0,
        grip: true,
        wall: { u, v: [-s, c] },
      };
    } // a lever that a click tips about a level line along its own x
    if (o.roll?.top !== undefined) /* a pull of the library has a `roll` of its own, a number */ {
      const c = Math.cos(a),
        s = Math.sin(a);
      now.holder.slides = {
        key: `roll ${id}`,
        door: id,
        kind: 'slide',
        by: [0, 0],
        top: L.z + (o.z || 0) + need(o.roll.top, `${kind} ${id}: roll.top`),
        lift: need(o.roll.up, `${kind} ${id}: roll.up`),
        ...(o.roll.into !== undefined && { into: L.z + (o.z || 0) + o.roll.into }),
        open: o.open ? 1 : 0,
        grip: true,
        wall: { u: [c, s], v: [-s, c] },
      };
    } // a shade that a click rolls up; `into` = its slats go up one by one and end at that height, in the dark of their box
    now.holder.at = need(o.at, `${kind} ${id}: at`);
    now.frame = {
      o: o.at,
      u: [Math.cos(a), Math.sin(a)],
      v: [-Math.sin(a), Math.cos(a)],
      z: L.z + (o.z || 0),
    };
    objects.push(now.holder);
    try {
      fn();
    } finally {
      [now.frame, now.holder] = keep;
    }
  };
  // an asset of this house only, written like those of the library but not shown there: for loose things whose pictures cannot go into the public tool, such as real packaging
  kit.ownAsset = (name, A) => {
    if (Object.hasOwn(ASSETS, name))
      throw new Error(`the library already has an asset "${name}" (${here()})`);
    assets[name] = A;
  };
  // something from the library (kit/assets/index.js): one thing to select, whatever it is made of
  kit.asset = (name, o) => {
    const A = Object.hasOwn(assets, name) ? assets[name] : null;
    if (!A)
      throw new Error(
        `there is no asset "${name}"; the library has ${Object.keys(assets).join(', ')} (${here()})`,
      );
    for (const [n, m] of Object.entries(A.materials || {})) if (!materials[n]) kit.material(n, m);
    if (now.holder) {
      const keep = now.frame,
        a = ((o.turn || 0) * Math.PI) / 180,
        { u, v } = now.frame,
        c = Math.cos(a),
        d = Math.sin(a),
        p = world([...need(o.at, `asset ${name}: at`), o.z || 0]);
      now.frame = {
        o: [p[0], p[1]],
        u: u.map((q, i) => q * c + v[i] * d),
        v: v.map((q, i) => q * c - u[i] * d),
        z: p[2],
      };
      try {
        A.build(kit, o);
      } finally {
        now.frame = keep;
      }
      return;
    } // inside an object: part of it, so that several make one thing
    stand('asset', o.id || name, { ...o, asset: name, product: A.product }, () => A.build(kit, o));
    objects.at(-1).asset = name;
  };
  // ground, deck or path one can walk on; z is its top
  kit.slab = (id, /** @type {any} */ o) => {
    claim(id, 'slab');
    const L = need_level(),
      g = base(id, 'slab', { context: !!o.context }),
      P = ccw(o.rect ? rect(o.rect) : need(o.outline, `slab ${id}: rect or outline`)),
      z = need(o.z, `slab ${id}: z`),
      k = [now.holder, now.frame];
    objects.push(g);
    slabs.push({ P, holes: [], z: L.z + z, room: null });
    now.holder = g;
    now.frame = null;
    try {
      kit.prism({ outline: P, z: [z - (o.thick ?? 0.5), z], mat: o.mat || 'concrete' });
    } finally {
      [now.holder, now.frame] = k;
    }
  };
  // sloping ground beyond the lot, to look at: a list of triangles or other flat convex faces
  kit.terrain = (id, o) => {
    claim(id, 'terrain');
    const g = base(id, 'object', { context: o.context !== false });
    objects.push(g);
    for (const f of need(o.faces, `terrain ${id}: faces`))
      face(
        g,
        o.mat || 'grass',
        f.map(p => world(p)),
        o.out || [0, 0, 1],
      );
  };
  // a tree (inside an object it belongs to that, and moves and turns with it): `z` = soil at the trunk, `height` above it, `spread` (and `depth`, north-south, if different). Its parts carry ready-made meshes and skip the light grids (see trees.js, app/plants.js)
  kit.tree = (id, /** @type {any} */ o) => {
    if (!now.holder) claim(id, 'tree');
    const L = need_level(),
      h = need(o.z, `tree ${id}: z`),
      [ax, ay, z] = now.frame
        ? world([...need(o.at, `tree ${id}: at`), h])
        : [...need(o.at, `tree ${id}: at`), L.z + h],
      at = [ax, ay],
      [c, s] = now.frame?.u || [1, 0];
    if (!KINDS[o.kind])
      throw new Error(
        `tree ${id}: kind must be one of ${Object.keys(KINDS).join(', ')} (${here()})`,
      );
    const { at: _, z: __, staging, context, leaf, bark, bloom, solid, avoid, ...q } = o;
    need(q.height, `tree ${id}: height`);
    need(q.spread, `tree ${id}: spread`);
    if (avoid) q.avoid = avoid.map(b => b.map((r, k) => r.map(v => v - [...at, z][k])));
    if (avoid && s) q.aim = Math.atan2(s, c);
    const g =
        now.holder || base(id, 'tree', { context: !!context, ...(staging && { staged: true }) }),
      own = now.holder ? `plant ${++now.auto}` : '',
      t = grow(q),
      turn = (p, /** @type {number[]} */ [x, y, z]) => {
        const r = new Float32Array(p.length);
        for (let i = 0; i < p.length; i += 3) {
          r[i] = p[i] * c - p[i + 1] * s + x;
          r[i + 1] = p[i] * s + p[i + 1] * c + y;
          r[i + 2] = p[i + 2] + z;
        }
        return r;
      },
      move = p => turn(p, [...at, z]),
      aim = n => (s || c < 1 ? turn(n, [0, 0, 0]) : n);
    if (!now.holder) objects.push(g);
    for (const [m, mat] of [
      [t.wood, bark || t.kind.bark],
      [t.leaves, leaf || t.kind.leaf],
      ...(t.bloom.idx.length ? [[t.bloom, bloom || t.kind.bloom || 'white blossom']] : []),
      ...(t.heart?.idx.length ? [[t.heart, 'yellow heart']] : []),
    ])
      Object.assign(part(g, mat, null, own), {
        plant: true,
        pos: move(m.pos),
        nor: aim(m.nor),
        uv: m.uv,
        tone: m.tone,
        idx: m.idx,
        proxy:
          m === t.leaves
            ? { ...t.proxy, pos: Array.from(move(t.proxy.pos)), nor: Array.from(aim(t.proxy.nor)) }
            : null,
      });
    const r = t.trunk;
    if (solid !== false)
      solids.push({
        P: Array.from({ length: 8 }, (_, i) => [
          at[0] + Math.cos((i * Math.PI) / 4) * r,
          at[1] + Math.sin((i * Math.PI) / 4) * r,
        ]),
        z0: z,
        z1: z + q.height * 0.7,
        staged: now.loose || !!g.staged,
      });
  };
  return { world, F, owner, bump };
}
