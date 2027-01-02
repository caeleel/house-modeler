// The house kit. A house file is `export default ({ level, wall, ... }) => { ... }`; build() runs it and returns plain
// geometry data that the viewer draws and the checker inspects. No DOM and no three.js in here.
// It works in steps, each a file of its own: a step is handed what those before it made, and adds its own
import { begin } from './begin.js';
import { faces } from './faces.js';
import { declare } from './declare.js';
import { things } from './objects.js';
import { shapes } from './shapes.js';
import { soft } from './soft.js';
import { wires } from './wires.js';
import { sashes } from './casement.js';
import { place } from './place.js';
import { wallsUp } from './walls.js';
import { pocket } from './pocket.js';
import { doors } from './doors.js';
import { openUp } from './openings.js';
import { roofsOn } from './roofs.js';
import { finish } from './finish.js';

export function build(houseFn, given = {}) {
  const b = /** @type {import('./steps.d.ts').Finish} */ (begin(given));
  for (const step of [faces, declare, things, shapes, soft, wires, sashes])
    Object.assign(b, step(b));
  houseFn(b.kit);
  // turn what it said into geometry
  for (const step of [place, wallsUp, pocket, doors, openUp, roofsOn, finish])
    Object.assign(b, step(b));
  const {
    placed,
    parts,
    warnings,
    levels,
    walls,
    openings,
    rooms,
    roofs,
    skylights,
    views,
    stairs,
    ramps,
    objects,
    solids,
    casements,
    lamps,
    paddles,
    circuits,
    breakers,
    devices,
    fixtures,
    details,
    sheets,
    sticks,
    bones,
    pipes,
    options,
    materials,
    assets,
    site,
    floors,
    framed,
  } = b;
  const slim = ({ L, wall, ends, zAt, topAt, at, holes, ...o }) => o;
  return {
    site,
    levels,
    materials,
    assets,
    options,
    warnings,
    placed,
    solids,
    floors,
    ramps,
    parts: [...parts.values()].filter(p => p.idx.length && !p.stands),
    boxes: [...parts.values()].filter(p => p.stands), // boxes: shown only while staging is off (app/staging.js)
    walls: walls.map(w => ({
      ...slim(w),
      at: w.at,
      topAt: w.topAt,
      zBase: w.zBase,
      holes: w.holes.map(h => h.id),
    })),
    openings: openings.filter(o => o.wall).map(({ wall, L, two, ...o }) => o),
    rooms: rooms.map(r => ({ ...slim(r), holes: r.holes, z: r.L.z + (r.z ?? 0) })),
    roofs: roofs.map(r => ({ ...slim(r), zAt: r.zAt })),
    skylights,
    stairs,
    objects,
    views,
    casements,
    lamps,
    paddles,
    circuits,
    breakers,
    devices,
    fixtures,
    details,
    drawings: sheets,
    framing: { members: [...framed.members, ...sticks], walls: framed.report, bones, pipes },
  };
}
