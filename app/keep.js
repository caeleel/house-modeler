// What was shown a moment ago is kept, so that flipping back to it is quick: built models, shapes, materials and finished light. All of it is limited, the oldest goes first: too much memory crashes the page on a Mac with 8 GB. No DOM or three.js here.
const ARRAYS = ['pos', 'nor', 'uv', 'idx', 'shade', 'tone', 'weave'];
export const alike = (a, b) => {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};
// two models differ in a few pieces: the numbers of all others are held once
function share(m, old) {
  const name = p => `${p.kind}|${p.id}|${p.dyn?.key || ''}|${!!p.dyn?.grip}|${p.pos.length}`,
    by = Map.groupBy(old.parts, name),
    take = (p, q, keys) => {
      for (const k of keys) if (p[k] && p[k] !== q[k] && alike(p[k], q[k])) p[k] = q[k];
    };
  for (const list of ['parts', 'boxes'])
    for (const p of m[list] || []) {
      const q = by.get(name(p))?.find(q => alike(p.pos, q.pos));
      if (!q) continue;
      take(p, q, ARRAYS);
      if (p.flat && q.flat) take(p.flat, q.flat, ['pos', 'nor']);
      if (p.proxy && q.proxy) take(p.proxy, q.proxy, ['pos', 'nor', 'idx']);
    }
}
// built models. code: the version of the code they were built with; those of other code go
export class Models {
  constructor(most = 4) {
    this.most = most;
    this.list = [];
  }
  get(code, key) {
    this.list = this.list.filter(e => e.code === code);
    const i = this.list.findIndex(e => e.key === key);
    if (i < 0) return null;
    const [e] = this.list.splice(i, 1);
    this.list.push(e);
    return { ...e.m, placed: e.m.placed.map(p => ({ ...p })) };
  }
  put(code, key, m) {
    const last = this.list.at(-1);
    if (last) share(m, last.m);
    this.list.push({ code, key, m });
    if (this.list.length > this.most) this.list.shift();
  }
}
// things that are out of sight, by name. size(thing) in bytes, drop(thing) lets go of it
export class Pool {
  /** @type {any} */
  size;
  /** @type {any} */
  list;
  /** @type {any} */
  sum;
  /** @type {any} */
  most;
  /** @type {any} */
  drop;
  constructor(most, size, drop) {
    Object.assign(this, { most, size, drop, list: [], sum: 0 });
  }
  put(name, thing) {
    const size = this.size(thing);
    this.list.push({ name, thing, size });
    this.sum += size;
    while (this.sum > this.most) this.out(0);
  }
  out(i) {
    const [e] = this.list.splice(i, 1);
    this.sum -= e.size;
    this.drop(e.thing);
  }
  take(name, fits = _thing => true) {
    const i = this.list.findLastIndex(e => e.name === name && fits(e.thing));
    if (i < 0) return null;
    const [e] = this.list.splice(i, 1);
    this.sum -= e.size;
    return e.thing;
  }
  clear() {
    while (this.list.length) this.out(0);
  }
}
// Finished light, for one sun and one set of lamps each. Where a corner sits in the picture of the light is kept at half the size: 1/65536 of the picture is fine enough
export class Lights {
  constructor(most = 4) {
    this.most = most;
    this.list = [];
  }
  put({ h, sky, baked, now }) {
    this.list = this.list.filter(e => e.h !== h);
    this.list.push({
      h,
      sky: JSON.stringify(sky),
      baked: {
        ...baked,
        luv: baked.luv.map(l => {
          const o = new Uint16Array(l.length);
          for (let i = 0; i < l.length; i++) o[i] = l[i] * 65535 + 0.5;
          return o;
        }),
      },
      now: { ...now, img: now.img.slice() },
    });
    if (this.list.length > this.most) this.list.shift();
  }
  has(h, sky) {
    return this.list.some(e => e.h === h && e.sky === JSON.stringify(sky));
  }
  take(h, sky) {
    const i = this.list.findIndex(e => e.h === h && e.sky === JSON.stringify(sky));
    if (i < 0) return null;
    const [e] = this.list.splice(i, 1);
    this.list.push(e);
    return {
      baked: {
        ...e.baked,
        luv: e.baked.luv.map(l => {
          const o = new Float32Array(l.length);
          for (let i = 0; i < l.length; i++) o[i] = l[i] / 65535;
          return o;
        }),
      },
      now: { ...e.now, img: e.now.img.slice() },
    };
  }
  clear() {
    this.list = [];
  }
}
