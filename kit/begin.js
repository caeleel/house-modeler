// What a model starts from: its empty lists, and the small helpers everything in the kit uses
import { MATERIALS } from './materials.js';
import { ASSETS } from './assets/index.js';

// "houses/adu/house.js:12" for the line of house code now running
export function here() {
  for (const l of (new Error().stack || '').split('\n')) {
    const m = l.match(/.*\/houses\/([^?:)]+):(\d+):\d+/);
    if (m) return `houses/${m[1].replace(/@[0-9a-f]{40}/, '')}:${m[2]}`;
  }
  return null;
}
export const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k),
  clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function begin({ choices = {}, decisions = {}, placed = [], colors = {} } = {}) {
  // colors: the user's own color for a material, { name: '#rrggbb' }, from the picker; it wins over the code, and what is made `from` that material follows.  decisions: options the user has settled and put away ({ id: { chosen } }); they win over choices. placed: what they put in from the Library ([{ id, asset, at, z, turn }], z as in the house, not above a level)
  const parts = new Map(),
    warnings = [],
    levels = [],
    walls = [],
    openings = [],
    rooms = [],
    roofs = [],
    skylights = [],
    slabs = [],
    views = [],
    stairs = [],
    ramps = [],
    objects = [],
    solids = [],
    casements = [],
    lamps = [],
    paddles = [],
    circuits = [],
    breakers = [],
    devices = [],
    fixtures = [],
    details = [],
    sheets = {},
    recipes = [],
    sticks = [],
    bones = [],
    pipes = [],
    options = [],
    materials = structuredClone(MATERIALS),
    assets = { ...ASSETS };
  const site = { lat: 37.77, lon: -122.42, north: 0, ground: -0.5, exterior: 'siding' },
    ids = new Set();
  // what holds at the moment, while the house's code runs. loose: what is drawn now is staging; piece: where a pattern with a grain lies on a face
  /** @type {{ level: any, frame: any, holder: any, optionTag: any, auto: number, loose: boolean, piece: any }} */
  const now = {
    level: null,
    frame: null,
    holder: null,
    optionTag: null,
    auto: 0,
    loose: false,
    piece: null,
  };
  const boxes = [];
  const warn = (msg, src = here()) => warnings.push({ msg, src });
  const need = (v, what) => {
    if (v === undefined || v === null || (typeof v === 'number' && !Number.isFinite(v)))
      throw new Error(`${what} is missing or not a number (${here()})`);
    return v;
  };
  const claim = (id, kind) => {
    if (typeof id !== 'string')
      throw new Error(`${kind} needs a name as its first argument (${here()})`);
    const k = `${kind} ${id}`;
    if (ids.has(k)) warn(`${k} is defined twice; each ${kind} needs its own name`);
    ids.add(k);
    return id;
  };
  const need_level = () => {
    if (!now.level) throw new Error(`call level() before this (${here()})`);
    return now.level;
  };
  const base = (id, kind, extra) => ({
      id,
      kind,
      src: here(),
      level: now.level?.id,
      option: now.optionTag,
      ...(now.loose && { staged: true }),
      ...extra,
    }),
    staged = () => now.loose || !!now.holder?.staged;

  const kit = /** @type {import('./types.d.ts').Kit} */ ({}); // what house files call
  return {
    choices,
    decisions,
    placed,
    colors,
    parts,
    warnings,
    levels,
    walls,
    openings,
    rooms,
    roofs,
    skylights,
    slabs,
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
    recipes,
    sticks,
    bones,
    pipes,
    options,
    materials,
    assets,
    site,
    now,
    boxes,
    warn,
    need,
    claim,
    need_level,
    base,
    staged,
    kit,
  };
}
