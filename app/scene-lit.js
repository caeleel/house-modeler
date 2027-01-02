// The 3D view: what the soft light is worked out from: every piece of the model as light meets it
import { readAs } from './units.js';
import * as THREE from 'three';
import { linear, hashOf } from './scene-light.js';

export const litBy = /** @satisfies {ThisType<import('./scene.js').Scene>} */ ({
  // Walls that run on into the soil have nodes under the floor. Nothing is down there, so they took the ground below for sunlit, and that came up the wall as a bright patch (user). A sheet under the lowest rooms, which only a ray from above can meet, and from behind, tells them that they are inside something
  underside(M) {
    let lo = 1e9;
    for (const p of M.parts)
      if (p.kind === 'wall' && !p.context)
        for (let i = 2; i < p.pos.length; i += 3) lo = Math.min(lo, p.pos[i]);
    if (!(lo < M.site.ground + 0.3)) return null;
    /* a house on posts is open below */ const pos = [],
      nor = [],
      idx = [];
    for (const p of M.parts)
      if (p.kind === 'room' && !p.context)
        for (let t = 0; t < p.idx.length; t += 3) {
          const q = [0, 1, 2].map(k => p.idx[t + k] * 3);
          if (q.some(i => p.nor[i + 2] < 0.9 || p.pos[i + 2] > M.site.ground + 4)) continue;
          for (const k of [0, 2, 1]) {
            idx.push(pos.length / 3);
            pos.push(p.pos[q[k]], p.pos[q[k] + 1], lo - 0.05);
            nor.push(0, 0, -1);
          }
        }
    return idx.length
      ? { key: 'under the floors', pos, nor, idx, rgb: [0, 0, 0], glow: null, step: 50 }
      : null;
  },
  // the ground as four corners each for a piece near the house (`core`) and those around it
  groundOf() {
    const mid = this.box.getCenter(new THREE.Vector3()),
      gx = [-700, -110, 110, 700].map(v => mid.x + v),
      gy = [-700, -110, 110, 700].map(v => -mid.z + v),
      gz = (this.model.site.horizon ?? this.model.site.ground) - 0.02,
      G = { pos: [], nor: [], idx: [], core: null };
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        const s = G.pos.length / 3;
        if (i === 1 && j === 1) G.core = G.idx.length;
        for (const [a, b] of [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ]) {
          G.pos.push(gx[i + a], gy[j + b], gz);
          G.nor.push(0, 0, 1);
        }
        G.idx.push(s, s + 1, s + 2, s, s + 2, s + 3);
      }
    return G;
  },
  // what the light depends on, as light-core.js wants it, for the model on show. meshes: all pieces but plants and the ground, in order; plants: those with a rough stand-in
  lightParts(meshes, plants) {
    const M = this.model,
      R = M.rooms.length ? M.rooms.flatMap(r => r.outline) : [[1e9, 1e9]],
      x0 = Math.min(...R.map(p => p[0])) - 0.8,
      x1 = Math.max(...R.map(p => p[0])) + 0.8,
      y0 = Math.min(...R.map(p => p[1])) - 0.8,
      y1 = Math.max(...R.map(p => p[1])) + 0.8,
      house = [x0, x1, y0, y1];
    const parts = meshes.map(m => {
      const p = m.userData.part,
        a = M.materials[p.mat],
        d = p.dyn && this.dyn.get(p.dyn.key);
      let { pos, nor } = p.flat || p;
      if (d?.t) {
        const k = d.t,
          sw = d.d.kind !== 'slide',
          by = (d.d.hub ? d.d.swing : d.d.ang) * k,
          c = Math.cos(by),
          s = Math.sin(by),
          turn = (v, o) => {
            const r = v.slice();
            for (let i = 0; i < v.length; i += 3) {
              const x = v[i] - o[0],
                y = v[i + 1] - o[1];
              r[i] = o[0] + x * c - y * s;
              r[i + 1] = o[1] + x * s + y * c;
            }
            return r;
          };
        if (sw) {
          pos = turn(pos, d.d.piv);
          nor = turn(nor, [0, 0]);
        } else if (d.d.into !== undefined)
          pos = pos.map((v, i) => (i % 3 < 2 ? v : Math.min(v + d.d.lift * k, d.d.into)));
        else if (d.d.lift) {
          const [s, up] = this.rolled(pos, d.d, k);
          pos = pos.map((v, i) => (i % 3 < 2 ? v : v * s + up));
        } else if (this.tips(d.d, pos)) {
          pos = this.tipOver(pos, d.d, k, d.d.at);
          nor = this.tipOver(nor, d.d, k);
        } else {
          pos = pos.map((v, i) => (i % 3 < 2 ? v + d.d.by[i % 3] * k : v));
        }
      }
      {
        const host = this.dyn.get(d?.d.on);
        if (host?.t) {
          const q = host.d.ang * host.t,
            c = Math.cos(q),
            s = Math.sin(q),
            turn = (v, o) => {
              const r = v.slice();
              for (let i = 0; i < v.length; i += 3) {
                const x = v[i] - o[0],
                  y = v[i + 1] - o[1];
                r[i] = o[0] + x * c - y * s;
                r[i + 1] = o[1] + x * s + y * c;
              }
              return r;
            };
          pos = turn(pos, host.d.piv);
          nor = turn(nor, [0, 0]);
        }
      }
      const rgb = a.image
        ? this.average(m.material.map)
        : linear(a.color).map(v => (a.frost ? v * (a.reflect ?? 0.4) : v));
      return {
        key: `${p.kind} ${p.id} ${p.mat} ${p.dyn?.key || ''}${p.dyn?.grip ? ' grip' : ''}`,
        pos,
        nor,
        idx: p.idx,
        weave: p.weave?.length ? p.weave : null,
        rgb,
        glow: a.glow && !a.lamp ? rgb.map(v => v * a.glow) : null,
        glass: a.opacity < 0.5,
        inner: a.inner,
        thin: a.thin,
        pierced: a.pierced,
        frost: a.frost ? a.frost / (a.reflect ?? 0.4) : 0,
        join: p.kind === 'wall' && !p.dyn,
        level: p.kind === 'slab' ? `${a.color} ${!!p.context}` : null,
        far: p.context,
        step: { house, far: !!p.context },
      };
    });
    for (const {
      userData: { part: p },
    } of plants)
      parts.push({
        key: `tree ${p.id}`,
        ...p.proxy,
        rgb: linear(M.materials[p.mat].color).map(v => v * 0.8),
        glow: null,
        step: 50,
        rough: true,
      });
    const G = this.groundData,
      i = G.core;
    parts.push({
      key: 'ground',
      pos: G.pos,
      nor: G.nor,
      idx: G.idx.slice(i, i + 6),
      rgb: linear(M.materials.grass.color),
      step: 6,
    });
    const under = this.underside(M);
    if (under) parts.push(under);
    for (const l of M.lamps)
      l.rgb = linear(M.materials[l.mat].color).map(
        v => v * M.materials[l.mat].glow * (l.share ?? 1),
      );
    const stand = meshes.map(m => this.stood(m)),
      lampH = M.lamps.flatMap(l => [...l.rgb, ...l.at, ...(l.dir || []), ...(l.cone || [])]),
      own = parts.map((p, i) => {
        let h = 7;
        const mix = v => {
            h = Math.imul(h ^ Math.round(v * 1000), 16777619);
          },
          q = meshes[i]?.userData.part,
          a = stand[i] != null ? (q.flat || q).pos : p.pos;
        // what its grids and the rays depend on, for light-patch.js; its color does not count
        p.stand = stand[i] ?? null;
        p.mark = [
          q ? `${q.kind} ${q.id} ${q.dyn?.key || ''}${q.dyn?.grip ? ' grip' : ''}` : p.key,
          hashOf(a),
          hashOf(stand[i] != null ? (q.flat || q).nor : p.nor),
          hashOf(p.idx),
          p.idx.length,
          p.weave ? hashOf(p.weave) : '',
          ...[p.glass, p.inner, p.thin, p.pierced, p.join, p.rough, p.far, p.glow].map(v => +!!v),
          p.frost || 0,
          p.level || '',
          typeof p.step === 'number' ? p.step : '',
        ].join('|');
        for (const c of p.key) mix(c.charCodeAt(0));
        mix(hashOf(a) / 1000);
        p.rgb.forEach(mix);
        (p.glow || []).forEach(mix);
        mix(p.glass ? 1 : 2);
        mix(p.frost || 0);
        return h;
      }),
      h = this.mixed({ own, stand, lampH });
    return {
      parts,
      h,
      // to keep with the light
      kept: {
        h,
        keys: parts.map(p => p.key),
        spots: parts.map(p => [p.pos[0], p.pos[1], p.pos[2]]),
        own,
        lampH,
        stand,
        clear: parts.map(p => (p.glass && !p.inner) || !!p.frost),
      },
    };
  },
  // the same for a model that is not on show, or null when it has a picture that was never on show
  lightAside(model) {
    const A = Object.create(this),
      box = new THREE.Box3(),
      v = new THREE.Vector3(),
      f = Math.fround;
    A.model = model;
    A.dyn = new Map();
    A.mats = new Map();
    const all = model.parts.map(p => {
      const d = p.dyn;
      if (d) {
        if (!A.dyn.has(d.key))
          A.dyn.set(d.key, {
            d,
            m: [],
            t: this.open.get(d.door) ?? d.open,
            l: this.open.get(d.turns) || 0,
          });
      }
      if (!p.context)
        for (let i = 0; i < p.pos.length; i += 3)
          box.expandByPoint(
            p.plant
              ? v.set(p.pos[i], p.pos[i + 2], -p.pos[i + 1])
              : v.set(f(p.pos[i]), f(p.pos[i + 2]), f(-p.pos[i + 1])),
          );
      return { userData: { part: p } };
    });
    for (const m of all) {
      const name = m.userData.part.mat,
        d = model.materials[name];
      if (!d.image || m.userData.part.plant) continue;
      const key = `${readAs(this.house)}${JSON.stringify(d)}`,
        o = this.stock.get(name);
      m.material =
        o?.key === key ? o.o : this.paints.list.find(e => e.name === `${name}|${key}`)?.thing.o;
      if (!m.material) return null;
    }
    A.box = box.isEmpty()
      ? new THREE.Box3(new THREE.Vector3(-10, 0, -10), new THREE.Vector3(10, 10, 10))
      : box;
    A.groundData = A.groundOf();
    return {
      ...A.lightParts(
        all.filter(m => !m.userData.part.plant),
        all.filter(m => m.userData.part.proxy),
      ),
      lamps: model.lamps,
      sky: { dir: this.dir, on: A.lampsOn() },
    };
  },
  // one number for all the light depends on: what every part is, and how far each door stands open
  mixed({ own, stand, lampH }) {
    let h = 7;
    const mix = v => {
      h = Math.imul(h ^ Math.round(v * 1000), 16777619);
    };
    lampH.forEach(mix);
    own.forEach((v, i) => {
      h = Math.imul(h ^ v, 16777619);
      if (stand[i]) mix(stand[i]);
    });
    return h;
  },
  // until an edit has its own light: what kept its shape keeps its light, and what is new or of another shape takes, corner by corner, the light in the air around it (`lent`), or where that is unknown one spot of the nearest surface
  borrow(keys, spots, meshes) {
    const o = this.baked,
      at = o && new Map(o.keys.map((k, i) => [k, i])),
      end = performance.now() + 150; // what is left over by then takes the one spot
    return keys.map((k, i) => {
      const n = (meshes[i]?.geometry.attributes.position.count ?? 6) * 2,
        out = new Float32Array(n).fill(0.5);
      if (!o) return out;
      const own = meshes[i]?.geometry.attributes.uv1?.array;
      if (own?.length === n) return own;
      /* kept from before the edit, its light too. By name it could get that of another piece: cushions and their piping share one, and went black */ let j =
        at.get(k);
      if (j !== undefined && o.luv[j].length === n) return o.luv[j];
      const p = meshes[i]?.userData.part,
        air = p && this.soft.air;
      if (air && !p.dyn) {
        const c = new Float32Array((n / 2) * 3),
          all = new Map();
        let ok = true;
        for (let q = 0; ok && q < n / 2; q++) {
          const v = p.idx[q] * 3;
          if (q % 64 === 0 && performance.now() > end) ok = false;
          if (!all.has(v)) all.set(v, air.near(p.pos.slice(v, v + 3), p.nor.slice(v, v + 3)));
          const l = all.get(v);
          ok = !!l;
          if (l) for (let e = 0; e < 3; e++) c[q * 3 + e] = Math.max(1e-4, l[e]);
        }
        if (ok) meshes[i].geometry.setAttribute('lent', new THREE.BufferAttribute(c, 3));
      }
      if (j === undefined) {
        let d = 1e9;
        o.spots.forEach((p, q) => {
          const e = Math.hypot(p[0] - spots[i][0], p[1] - spots[i][1], p[2] - spots[i][2]);
          if (e < d && o.luv[q].length) {
            d = e;
            j = q;
          }
        });
      }
      const l = o.luv[j];
      if (l?.length)
        for (let q = 0; q < n; q += 2) {
          out[q] = l[0];
          out[q + 1] = l[1];
        }
      return out;
    });
  },
  average(map) {
    const i = map?.image;
    if (!i?.width) return [0.4, 0.4, 0.4];
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(i, 0, 0, 1, 1);
    const [r, h, b] = g.getImageData(0, 0, 1, 1).data;
    return linear(`rgb(${r},${h},${b})`);
  },
});
