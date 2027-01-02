---
paths:
  - 'houses/*/{framing,plumbing}.js'
  - 'kit/framing.js'
  - 'app/xray.js'
---

# Framing and pipes

- Framing (`kit/framing.js`; X-ray button or X in Walk and Overview, `app/xray.js`; `render_from` takes `xray`): what is inside the walls, never part of light, photos, collisions or the normal view.
  `frame('wall', { stud: '2x4', every: 16, start, under: [rafter lines], layers: { left: [['1/2" drywall', .5], ...], right }, against: 'left' | 'right' | 'middle', top, foot, ... })` = the recipe of one wall; studs, plates, headers, sills and corner joints follow from it and move with the windows (over and under an opening a regular short stud is left out when its neighbors are within `every` without it, unless a rafter in `under` stands on it).
  Sizes in inches, places in house feet (x or y along the wall).
  `start` = middle of one regular stud, `under` = an extra stud where none falls (also makes headers bearing; or `bears`), `top` = a function for a wall that ends under rafters, `foot` = inches from the floor to the underside of the plate, `run: [from, to]` where it stops (null = by itself; at a corner the wall framed first runs through), `holes`, `with` (other walls it covers), `posts`, `blocks: [{ from, to, z, size, side }]` between studs, `pocket` + `depth` for a sliding door, `second: true` = another row in the same wall, `none: 'why'`.
  `member(id, { kind, size, x, y, z })` = one piece (z ends may be functions of x, y); `structure(kind, [objects])` = visible objects that are part of the frame.
  `pipe(id, { kind: 'drain' | 'vent', size, points })` = a plumbing pipe (`size` = nominal inches, 1.25 to 4; `points` = its middle line, heights above the floor), shown in the X-ray view only; what comes out of the roof is an `object` of its own.
  Without `source` all of it counts as proposed.
  The model check lists each wall and whether its layers add up to its thickness: tell the user, do not fudge.
  When a wall, opening or built-in that needs backing changes, look at its framing too, and keep it in step with the details.
