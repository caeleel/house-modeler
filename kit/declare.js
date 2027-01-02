// What a house file says about itself: materials, levels, walls, openings, rooms, roofs, ground, views, options
import { lumber, piece as stick } from './framing.js';
import { ccw, dist, rect } from './geom.js';
import { here } from './begin.js';

const PIPE = { 1.25: 1.66, 1.5: 1.9, 2: 2.375, 2.5: 2.875, 3: 3.5, 4: 4.5 }; // outside diameters, in inches, of plastic pipes by their nominal size

/** @param {import('./steps.d.ts').Faces} b */
export function declare(b) {
  const {
    choices,
    decisions,
    colors,
    levels,
    walls,
    openings,
    rooms,
    roofs,
    skylights,
    views,
    stairs,
    ramps,
    recipes,
    sticks,
    bones,
    pipes,
    options,
    materials,
    site,
    now,
    warn,
    need,
    claim,
    need_level,
    base,
    kit,
  } = b;
  kit.house = o => Object.assign(site, o);
  kit.material = (name, o) => {
    materials[name] = {
      ...(materials[o.from] || materials[name] || { color: '#cccccc', rough: 0.7 }),
      ...o,
      src: here(),
    };
    if (Object.hasOwn(colors, name))
      Object.assign(materials[name], { own: materials[name].color, color: colors[name] });
    else delete materials[name].own;
  };
  for (const n of Object.keys(colors))
    if (materials[n]) Object.assign(materials[n], { own: materials[n].color, color: colors[n] });
  kit.level = (id, o) => {
    now.level = {
      id,
      z: need(o.z, `level ${id}: z`),
      ceiling: need(o.ceiling, `level ${id}: ceiling`),
      height: o.height ?? o.ceiling,
      src: here(),
    };
    claim(id, 'level');
    levels.push(now.level);
  };

  kit.wall = (id, o) => {
    claim(id, 'wall');
    const L = need_level();
    need(o.from, `wall ${id}: from`);
    need(o.to, `wall ${id}: to`);
    [...o.from, ...o.to].forEach(v => need(v, `wall ${id}: from/to`));
    const t = o.thick ?? 0.4,
      len = dist(o.from, o.to);
    if (len < 0.05) return warn(`wall "${id}" has no length`);
    const u = [(o.to[0] - o.from[0]) / len, (o.to[1] - o.from[1]) / len],
      v = [-u[1], u[0]],
      line = o.line || 'center';
    walls.push({
      ...base(id, 'wall'),
      ...o,
      L,
      t,
      len,
      u,
      v,
      a: line === 'left' ? 0 : line === 'right' ? t : t / 2,
      b: line === 'left' ? -t : line === 'right' ? 0 : -t / 2,
      holes: [],
    });
  };
  // what is inside the walls (kit/framing.js), shown by the X-ray button only: `frame` = a recipe for the studs of a wall, `member` = one piece placed by hand, `structure` = objects of the model that are part of the frame anyway, such as rafters one sees
  kit.frame = (wall, o) => {
    if (o.stud) lumber(o.stud);
    recipes.push({ source: 'assumed', ...o, wall, src: here() });
  };
  kit.member = (id, o) => {
    const L = need_level(),
      up = f => (typeof f === 'function' ? (x, y) => L.z + f(x, y) : L.z + f);
    for (const k of 'xyz') need(o[k], `member ${id}: ${k}`);
    sticks.push(
      stick(
        {
          id,
          kind: o.kind || id,
          size: o.size,
          assumed: (o.source || 'assumed') === 'assumed',
          src: here(),
        },
        o.x,
        o.y,
        up(o.z[0]),
        up(o.z[1]),
      ),
    );
  };
  // a drain or vent pipe inside walls, floor or roof, also only in the X-ray view: size = its nominal inches, points = its middle line, heights above the level's floor
  kit.pipe = (id, o) => {
    const L = need_level();
    need(o.points, `pipe ${id}: points`);
    if (!PIPE[o.size])
      throw new Error(`pipe ${id}: size must be one of ${Object.keys(PIPE).join(', ')}`);
    pipes.push({
      id,
      kind: o.kind || 'drain',
      size: o.size,
      r: PIPE[o.size] / 24,
      points: o.points.map(([x, y, z]) => [x, y, L.z + z]),
      assumed: (o.source || 'assumed') === 'assumed',
      src: here(),
    });
  };
  kit.structure = (kind, of) => {
    for (const id of of) bones.push({ kind, id, src: here() });
  };
  const opening = kind => (id, o) => {
    claim(id, kind);
    need(o.in, `${kind} ${id}: in (the wall's name)`);
    need(o.width, `${kind} ${id}: width`);
    if (o.at === undefined && o.center === undefined) need(o.at, `${kind} ${id}: at`);
    const sill = kind === 'window' ? need(o.sill, `window ${id}: sill`) : (o.sill ?? 0),
      head = o.head ?? (kind === 'window' ? need(o.head, `window ${id}: head`) : 6.67);
    openings.push({ ...base(id, kind), ...o, at: o.at ?? o.center - o.width / 2, sill, head });
  };
  kit.window = opening('window');
  kit.door = opening('door');
  kit.opening = opening('opening');
  kit.room = (id, /** @type {any} */ o) => {
    claim(id, 'room');
    const L = need_level();
    rooms.push({
      ...base(id, 'room'),
      name: id,
      floor: 'oak',
      walls: 'paint',
      ceiling: L.ceiling,
      holes: [],
      ...o,
      L,
      outline: ccw(o.rect ? rect(o.rect) : need(o.outline, `room ${id}: rect or outline`)),
    });
  };
  kit.roof = (id, /** @type {any} */ o) => {
    claim(id, 'roof');
    const L = need_level(),
      over = ccw(o.rect ? rect(o.rect) : need(o.outline, `roof ${id}: rect or outline`)),
      z = L.z + (o.z ?? L.ceiling),
      k = (o.pitch ?? 0) / 12,
      xs = over.map(p => p[0]),
      ys = over.map(p => p[1]),
      [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    // each plane is c + gx x + gy y; the roof is the lowest of them, so gables and hips come out by themselves
    const pl = {
        left: [z - k * x0, k, 0],
        right: [z + k * x1, -k, 0],
        bottom: [z - k * y0, 0, k],
        top: [z + k * y1, 0, -k],
      },
      type = o.type || 'flat';
    const planes =
      type === 'flat'
        ? [[z, 0, 0]]
        : type === 'shed'
          ? [pl[need(o.low, `shed roof ${id}: low ('left' | 'right' | 'top' | 'bottom')`)]]
          : type === 'gable'
            ? need(o.ridge, `gable roof ${id}: ridge ('x' | 'y')`) === 'x'
              ? [pl.bottom, pl.top]
              : [pl.left, pl.right]
            : type === 'hip'
              ? Object.values(pl)
              : type === 'hypar'
                ? []
                : null;
    if (!planes || planes.some(p => !p))
      throw new Error(
        `roof ${id}: type must be flat, shed, gable, hip or hypar, and low a side (${here()})`,
      );
    // hypar: straight lines both ways between four corner heights { sw, se, ne, nw }
    const c =
        type === 'hypar' ? need(o.corners, `hypar roof ${id}: corners { sw, se, ne, nw }`) : null,
      hyp =
        c &&
        ((x, y) => {
          const s = (x - x0) / (x1 - x0),
            t = (y - y0) / (y1 - y0);
          return (
            L.z + c.sw * (1 - s) * (1 - t) + c.se * s * (1 - t) + c.ne * s * t + c.nw * (1 - s) * t
          );
        });
    const h = o.overhang ?? 0;
    if (h && !o.rect)
      warn(`roof "${id}": overhang only works with rect; draw the outline out to the edge instead`);
    const edge = h && o.rect ? rect([x0 - h, y0 - h, x1 + h, y1 + h]) : over;
    roofs.push({
      ...base(id, 'roof', { layer: 'roof' }),
      thick: 1,
      top: 'roofing',
      under: 'paint',
      fascia: 'trim',
      ...o,
      L,
      over,
      edge,
      planes,
      zAt: hyp || ((x, y) => Math.min(...planes.map(p => p[0] + p[1] * x + p[2] * y))),
    });
  };
  kit.skylight = (id, o) => {
    claim(id, 'skylight');
    need(o.in, `skylight ${id}: in (the roof's name)`);
    skylights.push({
      ...base(id, 'skylight', { layer: 'roof' }),
      ...o,
      r: rect(need(o.rect, `skylight ${id}: rect`)),
    });
  };
  // ground outside that one walks on, flat or sloping one way; only underfoot, its looks are drawn by other pieces
  kit.ground = (id, o) => {
    claim(id, 'ground');
    const L = need_level(),
      r = need(o.rect, `ground ${id}: rect`),
      z = [].concat(need(o.z, `ground ${id}: z`)),
      y = o.along === 'y',
      [x0, y0, x1, y1] = [
        Math.min(r[0], r[2]),
        Math.min(r[1], r[3]),
        Math.max(r[0], r[2]),
        Math.max(r[1], r[3]),
      ];
    ramps.push({
      P: rect([x0, y0, x1, y1]),
      from: [x0, y0],
      u: y ? [0, 1] : [1, 0],
      L: y ? y1 - y0 : x1 - x0,
      z0: L.z + z[0],
      z1: L.z + z.at(-1),
      ground: true,
    });
  };
  kit.stair = (id, o) => {
    claim(id, 'stair');
    const L = need_level();
    stairs.push({
      ...base(id, 'stair'),
      width: 3,
      mat: 'oak',
      ...o,
      z0: o.z0 ?? L.z,
      z1: o.z1 ?? L.z + L.height,
    });
  };
  kit.view = (id, o) => {
    claim(id, 'view');
    views.push({
      id,
      name: o.name || id,
      eye: need(o.eye, `view ${id}: eye`),
      target: need(o.target, `view ${id}: target`),
    });
  };

  // option('backsplash', { ivory: { build: () => ... }, zellige: { build, rejected: 'why' } })
  kit.option = (id, /** @type {any} */ alts) => {
    const names = Object.keys(alts),
      open = names.filter(n => !alts[n].rejected),
      kept = Object.hasOwn(decisions, id) ? decisions[id]?.chosen : null,
      decided = names.includes(kept),
      chosen = decided ? kept : names.includes(choices[id]) ? choices[id] : open[0] || names[0],
      fn = typeof alts[chosen] === 'function' ? alts[chosen] : alts[chosen]?.build;
    options.push({
      id,
      chosen,
      decided,
      src: here(),
      alts: names.map(n => ({
        name: n,
        label: alts[n].label || n,
        rejected: alts[n].rejected || null,
      })),
    });
    if (!fn) throw new Error(`option ${id}: "${chosen}" needs a build function (${here()})`);
    const keep = now.optionTag;
    now.optionTag = id;
    try {
      fn();
    } finally {
      now.optionTag = keep;
    }
  };

  // empty: a box ({ x, y, z }, z = height in the house as in placed.json) whose loose things are left out, whatever the user has put there, such as shelves in an `option` that shows them bare
  const emptied = [];
  kit.empty = (...boxes) => emptied.push(...boxes);
  return { emptied };
}
