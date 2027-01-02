// Lamps, wiring, sheets and details
import { compose, numberAt } from './detail.js';
import { hex, warm } from './lamps.js';
import { here } from './begin.js';

/** @param {import('./steps.d.ts').Soft} b */
export function wires(b) {
  const {
    lamps,
    paddles,
    circuits,
    breakers,
    devices,
    fixtures,
    details,
    sheets,
    now,
    warn,
    need,
    claim,
    staged,
    kit,
    world,
  } = b;
  // a glowing bulb, a ball or a flattened one: r = half its width, h = its height, at/z = its middle. It lights the room, and E switches everything that glows in its object
  kit.bulb = o => {
    if (!now.holder)
      throw new Error(`bulb: put it in an object, which is what E switches (${here()})`);
    const r = need(o.r, 'bulb: r'),
      h = (o.h ?? r * 2) / 2,
      at = need(o.at, 'bulb: at'),
      z = need(o.z, 'bulb: z'),
      id = `${now.holder.kind} ${now.holder.id}`,
      mat = `bulb ${id}`,
      n = 20;
    kit.material(mat, {
      color: o.color || (o.kelvin ? hex(warm(o.kelvin)) : '#ffdfb5'),
      rough: 0.4,
      glow: o.power ?? 14,
      lamp: true,
    });
    if (o.beam) {
      // a spotlight: a round lens at `at` that shines along `toward` (a direction), `beam` degrees wide, soft toward its edge. The light starts just in front of the lens
      const d = need(o.toward, 'bulb: toward'),
        l = Math.hypot(...d),
        u = d.map(v => v / l),
        p = [...at, z],
        to = k => p.map((v, i) => v + u[i] * k),
        a = world(to(r + 0.012)),
        e = world(to(r + 1.012)),
        half = (o.beam * Math.PI) / 360;
      if (!o.hidden)
        kit.rod({ from: p, to: to(0.006), r: o.lens ?? r, mat, seg: 32, solid: false });
      lamps.push({
        id,
        mat,
        at: a,
        r,
        h: r,
        share: o.share ?? 1,
        door: o.door,
        day: o.day,
        staged: staged(),
        dir: e.map((v, i) => v - a[i]),
        cone: [Math.cos(half), Math.cos(half * (1 - (o.soft ?? 0.45)))],
      });
      return;
    }
    if (!o.hidden) {
      const m = 40,
        row = i => {
          const a = Math.min(0.998, Math.max(0.002, i / n)) * Math.PI;
          return Array.from({ length: m + 1 }, (_, j) => {
            const b = ((j % m) / m) * 2 * Math.PI;
            return [
              at[0] + r * Math.sin(a) * Math.cos(b),
              at[1] + r * Math.sin(a) * Math.sin(b),
              z - h * Math.cos(a),
            ];
          }).flat();
        };
      kit.cloth({
        grid: [m + 1, n + 1, Array.from({ length: n + 1 }, (_, i) => row(i)).flat()],
        mat,
        around: true,
        smooth: false,
      });
    }
    /* one sheet, so that daylight on it has no seams while it is off */ lamps.push({
      id,
      mat,
      at: world([...at, z]),
      r,
      h,
      share: o.share ?? 1,
      door: o.door,
      day: o.day,
      staged: staged(),
      part: o.hidden || o.part,
    }); // part: one of several that make one light, such as a strip; door: lit while that door stands open, as in a fridge
  };
  // wiring. A switch asset names its paddles with `paddle(place, [x, y, z])`, place = 0, 1, ... from the left as one faces the plate. `circuit` says what they do: feeds = names of lamps or other things (a fan), at = [[plate, place], ...], one for each switch that works them (two = a 3-way pair, three = a 4-way)
  kit.paddle = (place, at, led, rock) => {
    if (now.holder) paddles.push({ plate: now.holder.id, place, at: world(at), led, rock });
  }; // rock = [material, material] of the two shapes of a paddle that tips: the first shows while its circuit is on, the other while it is off; led = the material of a little light on it that shows whether its circuit is on
  // for the electrical drawings (app/drawings.js): breaker = one line of the electrical panel; device = an outlet, wire box or built-in thing with power, `of` = the asset or object it stands for, which gives its place (or at + z), `faces` = the side it is used from; fixture = a type of light, tagged A, B, ..., `of` = the lamps of that type
  kit.drawings = o => {
    Object.assign(sheets, o);
  }; // open = what the plans do not show yet (short texts), panel = a sentence about the panel's size, plates = { 'switch plate': 'its name for the builder' }
  kit.breaker = (id, o) => {
    claim(id, 'breaker');
    breakers.push({
      id,
      ...o,
      name: need(o.name, `breaker ${id}: name`),
      amps: need(o.amps, `breaker ${id}: amps`),
      src: here(),
    });
  };
  kit.device = (id, o) => {
    claim(id, 'device');
    devices.push({ id, kind: 'outlet', n: 1, ...o, src: here() });
  };
  // construction details (kit/detail.js): numbered by the cell they get on their page, in the order they are written, so add new ones at the end. `for` = the reminders it draws
  kit.detail = (id, o) => {
    claim(id, 'detail');
    need(o.scale, `detail ${id}: scale`);
    need(o.show, `detail ${id}: show`);
    const c = compose({ id, for: [], ...o, ...numberAt(details, o.cells), src: here() });
    delete c.draw;
    details.push(c);
    for (const p of c.problems) warn(`detail "${id}": ${p}`, c.src);
  };
  kit.fixture = (tag, o) => {
    claim(tag, 'fixture');
    fixtures.push({ tag, ...o, of: need(o.of, `fixture ${tag}: of`), src: here() });
  };
  kit.circuit = (id, o) => {
    claim(id, 'circuit');
    circuits.push({
      id,
      name: o.name || id,
      note: o.note,
      breaker: o.breaker,
      load: o.load,
      feeds: need(o.feeds, `circuit ${id}: feeds`),
      at: need(o.at, `circuit ${id}: at`).map(([plate, place = 0, kind]) => ({
        plate,
        place,
        kind,
      })),
      src: here(),
    });
  };
  return {};
}
