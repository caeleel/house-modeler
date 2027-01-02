---
paths:
  - 'houses/**/*.js'
  - 'kit/*.js'
---

# Building the model: the kit

## Kit (`kit/index.js` and its steps; stock materials in `kit/materials.js`)

- `house({ title, lat, lon, north, ground, exterior })`: `north` = degrees clockwise from the top of the plan to true north; `ground` = z of the soil; `exterior` = default outside wall material; `spacer` = a material: shows the metal strip between the sheets of double glass around every outside window, glass door and `casement` with `outside` (for loose panes: `spacer({ points })`, the corners of the glass one sees).
- `level(id, { z, ceiling, height })`: what follows belongs to it.
  `height` = floor to floor.
- `wall(id, { from, to, thick, line, height, z, left, right })`: `line` says which face `from`/`to` trace: 'center' (default), 'left' or 'right' seen walking from `from` to `to`.
  Corners mitre when ends share a point; an end that touches another wall's band makes a T.
  Without `height`, a wall rises to the roof over it, else to the next floor.
  `edge` = the material of a wall's open ends and underside, `top` of its top.
  `free: true` = its open end is meant to stand near another wall (no warning).
  `butt: 'start' | 'end'` = that end stops exactly where written instead of running into the middle of the wall it touches, for a tall wall that meets a lower one.
  `gutter: { side, in, wide, deep, from, to, mat }` sinks a metal-lined trough into its top (`in` = from the face on that side, `from`/`to` along the wall); with `drop`, the front of the wall as far back as the trough stops that much lower, trough included, also around a corner (`top` = the material of that step; the square on the corner itself is left open on top).
  `left`/`right` override the face materials, which otherwise come from the rooms, or `exterior` where there is no room.
- `window(id, { in, at, width, sill, head, panes: [cols, rows], grille, frame, trim, casing, glass: 'frosted', outside })` (`outside`, also on doors:
  another finish on the outdoor side, changing over at the glass or door leaf; `outsideFrame` on a window = its sashes only, when they differ from the
  surround, on a door = its fixed frame and stops, when they differ from the leaf), `door(id, { in, at, width, head, type: 'swing' | 'double' |
  'slider' | 'pocket', hinge: 'start' | 'end', into: 'left' | 'right', style: 'panel' | 'flush' | 'glass', mat })`, `opening(id, {...})` (`niche:
  depth` makes it a recess in one face instead of a hole, up to the roof when its head is higher than the wall, open below toward a window or door it
  stands right on, on the side with a room or `side: 'left' | 'right'`; `back`, `trim` = materials of its back and sides).
  `slide: 'start' | 'end'` makes a window a slider that opens: two panels, the one at that end moves; `round: true` makes a window round, `round: 'bottom'` gives it a half circle below, straight sides and a flat top; door type 'pivot' takes `pivot` (distance from the start).
  `pull` (bar length, with `pullMat`) puts a long bar on both sides of a pivot, swing or double door; `pullRound: true` makes it round, `pullKnurl` = length of the grooved grip at its top and bottom; `pullArc` (how far it bows, away from the door's edge; negative = toward it; `pullTilt` = degrees its top leans away from that edge) makes it a carved wooden pull instead, a flat oval with rounded ends and a channel down its face, on two posts of `pullFoot`.
  `threshold` (a material) puts a low metal threshold under an outside door in place of the wooden strip, `seal` (a material) a soft strip into its stops; both follow which way the door opens.
  `stile` = width of the wood around a glass door's pane (.35), `knob: false` leaves out the plain knob, for a door whose hardware is drawn as an `object` with `door`.
  `hinges: { z: [heights], high, mat }` puts real butt hinges on a swing or double door (`z` = middle of each, `high` = 5").
  `lite: { from: [a, b], z, bars: { up: [shares], level: [shares] }, wide, mat, deep, glass, panes, rim }` cuts a small window into a hinged leaf (`from` = distances from its closing edge, `bars` as shares from that edge and from the top (a level one can be `[share, from, to]` to cross only part of the width), `panes: [{ across: [a, b], down: [c, d], glass, round }]` = panes of another glass, in the same shares (`round: true` fills its corners with wood, leaving a round hole; `cover` = the material of a screw on which a wooden disc hangs over it, that a click turns aside), `rim` = width of a frame around the glass, level with the bars, `mat` = material of bars and frame on the room side (outdoors they take the leaf's outside finish, or `outside`), `deep` = how far the glass lies behind the room side).
  `pullOffset` (.27) bends the pull from round bar into a D that stands off the door and away from its edge by that much (shop doors); with `pullReach` it comes straight out of the door instead, by `pullOffset`, turns a right angle sideways, away from the edge, by `pullReach`, and only there runs up and down.
  `pullIn` = distance of any pull from the door's edge (3").
  On a pocket door, `jamb: true` adds the grooved wood post it closes into (takes 1 1/4" of the opening) and `lock: 'brass'` a privacy set in that metal: flush pulls, edge pull, bolt and strike, a thumb turn on `lockSide` ('left' | 'right') and an emergency slot on the other; a click on the turn locks it.
  `at` = from the wall's `from` end to the near edge (or `center`).
  Heights are above the level's floor.
- `room(id, { name, rect | outline, floor, walls, ceiling, holes })`: draw outlines to wall centerlines, so floors run under walls and doors.
  `ceiling`: a height, 'roof' (open to the roof) or null.
  `holes`: rects cut in the floor (`ceilingHoles` for the ceiling), as for stairs.
- `roof(id, { type: 'flat' | 'shed' | 'gable' | 'hip', rect, z, pitch, ridge: 'x' | 'y', low: side, overhang, thick, top, under })`: type 'hypar' takes `corners: { sw, se, ne, nw }` (underside heights) in place of z and pitch.
  `sheets: { run: 'x' | 'y', wave, depth, width, over }` (hypar, flat and shed) lays corrugated metal on it as real waves in the `top` material (give that `relief: 0`); on a twisted roof the sheets drift and step at their ends as real ones do.
  `rect` = outside wall lines, `z` = underside there above the floor, `pitch` = rise per 12.
  `skylight(id, { in, rect, also })` (`also`: other roofs the hole goes through, such as a ceiling between rafters).
  On a hypar roof it sits on tapered boards that make the best-fitting flat seat: `curb` = their height above the roof at the lowest corner (4"), `shaft` = the wood inside, `frame` = the metal outside.
  `stair(id, { from, to, width, z0, z1, risers })`: one straight flight (`block: true` = solid steps of brick or stone, without a lip; `riser` = material of their fronts).
- `object(id, { at, z, turn, context }, () => {...})` with `box({ x, y, z, mat })` (`tip: { axis: 'x' | 'y', deg, at }` leans it; `at` = [y or x, z] of the line it turns about), `cyl({ at, r, z, mat })`, `prism({ outline, z, mat })` (`wrap: true` runs the pattern on around its sides, for curves; with `x: [from, to]` and the outline in [y, z], or `y` and [x, z], in place of `z` it is an upright board cut to that shape; `holes: [outline, ...]` cuts through it, level or upright), `rod({ from, to, r, mat })` in its local coordinates.
  `front: 'n' | 's' | 'e' | 'w'` (as on the plan) = the side one looks at it from, for Go to in the navigation pane, where the widest open side is not it.
  The pieces also work alone with an `id`.
  Also `casement({ from, to, z, hinge: 'start' | 'end', swing: 'left' | 'right', mat, outside })` (a window sash that opens; one per object;
  `frameless: true` makes it a shower door of bare glass with a bar and wall hinges at the heights `hinges` (a fixed block on a plate, a U-shaped
  clamp turning around it), `both: true` lets it open away from whoever pushes it; `leaf: { thick, back, edge, pull: [z0, z1], pullMat }` makes it a
  flat cabinet door instead (`back` = the material of its inner face; the same as `mat` makes it one solid board, another or none gives two sheets
  with a narrower `edge` between them; `pull` = a bar handle between those heights), `mat` in front, lying against the line from/to on the side it
  swings to; `angle` = how far it opens; `lock` = a metal: a lever handle whose lock is hidden in the sash's edge, with its pins, the slotted plates
  in the frame and friction hinges showing when it is open), `beam({ from, to, w, d, mat })` (sloped member, from/to = middle of the top edge; `lean`
  = how much it also rises per foot toward its left side, for a sheet along a roof that slopes both ways) and `pane({ points, mat })` (flat sheet,
  such as trapezoid glass).
  People bump into walls, door leaves, upright panes and pieces over .3 ft thick (`solid: true` or `false` overrides, as for a thin table top); hinged doors get stop strips on the frame (`stop: false` leaves them out); doors, casements and sliding windows move only when the user clicks their handle, knob or pull (in the kit's own doors the pieces made with `grip(dyn)`; a door without any opens by a click anywhere on it; Shift+click selects instead).
  `layer: 'roof'` on an object hides it with the roof in Overview.
  `door: 'door id'` fixes an object, drawn with that door closed, to its leaf, so it moves along (locks, hooks) and opens it when clicked (`grip: false` = it does not, as for a catch; `leaf: 'a' | 'b'` = which leaf of a double door, `a` at the wall's start).
  `slide: [dx, dy]` makes a click slide the whole object that far and back (local feet), such as a sliding cover.
  `flip: { at: [x, y, z], deg }` makes a click tip the object about a level line along its own x (a switch's lever, or a panel that swings down over an opening: the light follows pieces over 1 1/2 ft, laid out anew each time; `open: true` = tipped from the start); a `bulb` whose `door` is that object's id is lit while it is flipped.
  `roll: { top, up }` makes a click roll up a shade drawn all the way down: `top` = height of its upper edge, `up` = how far the hem rises (`open: true` = rolled up from the start; the cloth reaches `top`, the hem is of another material, the roller another object; with `door` too, a shade on a door leaf: it swings along and is worked by its own click, its rail another object with `door`; `into` = a curtain of slats, as of a security shutter: each rises by `up` until it is at that height, inside its box).
  `sets: 'option id'` makes a click on the object (its own shape, a winch or a switch) show that option's next alternative.
  `context: true` = neighbors and other surroundings: they cast shadows but Overview does not zoom out for them.
- `terrain(id, { faces, mat })`: sloping ground beyond the lot, as flat triangles; only to look at.
  When it drops below the lot, set `horizon` in `house()` to its lowest z (the endless ground plane goes there; `ground` stays the soil at the house).
- `ground(id, { rect, z, along: 'x' | 'y' })`: what one walks on outdoors where it is not at the height of `ground` in `house()`: a sidewalk, a street (`z` = one height, or `[from, to]` for a slope, along x unless told).
  It draws nothing: that is up to `object`s at the same heights.
- `ownAsset('id', {...})`: an asset of this house only, written like those in the library but not shown there (for real packaging and other pictures that must stay out of the public repo); place it with `asset()` or in `placed.json`, and the user can move it.
- `asset('id', { at, z, turn, id, avoid })`: something from the library (`kit/assets/index.js`), one thing to select (called inside an `object`, it becomes part of that object, in its local coordinates).
  `tube({ points, r, mat })`: a round bar bent along points, smooth at its bends (`even: true`, also on a `lathe`: one light grid around it, against facets of light on slim shiny things seen from close by; leave out an underside that stands on something, or its dark shows in thin edges).
  `knurl({ from, to, r, mat, grooves })`: a round bar with slanted grooves.
  `lathe({ at, profile: [[r, z], ...], mat, seg })`: turned shapes such as pots and lamps, profile from the middle of the foot up the outside, over the rim and down the inside.
  `bulb({ at, z, r, h, power, color })` (`kelvin`, 1800 to 5000, in place of `color`: 2700 = the default warm bulb, `kit/lamps.js`), inside an object
  or asset: a lit bulb (`h` under 2 r = flattened) that lights the room (`hidden: true` = only its light, `share` = how much of `power` it gives: a
  row of those makes a light strip, whose visible part is a box of the material `bulb object <id>`; photos count 24 lit bulbs and 8 spotlights at
  most; `beam` = degrees with `toward: [x, y, z]`, a direction, makes it a spotlight behind a round `lens` (`soft` = 0 to 1, how much of it fades
  toward the edge, .45; with `hidden` the lens is not drawn): a live light with shadows, the only kind of lamp that lights plants; `door: 'door id'` =
  lit while that door stands open, day or night, as in a fridge; `day: true` = on by day too, for deep rooms that are never used without their lamps);
  lamps come on by themselves at dusk; one that is selected shows a switch (not kept) and sliders for Brightness, in approximate lumens (`lumens` in
  `app/scene-lamps.js`; `part: true` = this bulb is one of several that make one light), and color Temperature, kept in the house's `lights.json` (`{
  "object fridge": .6 }` = times its power in the code, or `{ level, kelvin }`; one entry for all bulbs of an object).
  That is the user's: do not tune lamps by rendering again and again, pick a sensible power and let them set it; leave the file alone when changing a lamp, unless its power changes, and then say so.
  Lamps that should be selected and dimmed as one go into one `object`.
  An asset with `hang` is placed that far below the ceiling.
  `cloth({ grid: [nx, ny, [x, y, z, ...]], mat, flip, around, smooth, light })`: fabric and other soft shapes from a grid of points (`crease` = how dark its hollows get, 1 as in cloth, 3 for grooves in old wood; `light` = the points of a plainer shape for the soft light, where creases are deep, as between stacked towels; `shade: [...]` = one number per point, 1 = full light, less where another layer lies close over it; `uv: [u, v, ...]` = pattern coordinates in feet per point, where the pattern would bunch up; materials 'white linen', 'gray linen', 'white sheet'; a material needs `folds: true` for the shade in its creases).
  `cane({ outline: [[s, t], ...], at: (s, t) => [x, y, z], hole, bend })`: woven chair cane with real holes, cut to a convex outline and laid on a surface.
  The library bed's shapes come from a simulation, `kit/assets/cloth.mjs` (`npm run assets:cloth`, under a minute): change the duvet or pillows there, not in `cloth.js`.
  The bath towel on a hook likewise comes from `kit/assets/towel.mjs` (`npm run assets:towel`, some 15 seconds); hand-drawn versions of it looked wrong (user), so simulate hanging cloth.
  A `tree` inside an `object` belongs to it and uses its local coordinates.
- `slab(id, { rect | outline, z, thick, mat })`: walkable ground, deck or balcony with its top at z.
  The parts of a house that are not modelled can stand around the rest as a ghost: rooms with `walls: 'ghost'`, `floor: 'ghost floor'`, `ceiling`, roofs and window frames in the material `ghost` (any material can take `ghost: .3`), which only looks see-through; light, shadows and photos treat it as solid.
  `view(id, { name, eye, target })`: a named place, such as a balcony one cannot walk to; `show_me` and `render_from` take its id as `object`.
- `material(name, { color, rough, metal, pattern, size, image, from, grain, boards, relief, gloss, matte })` (`matte: true` = no sheen at all, as raw
  cement or chalk; `polished` (0 to 1) = a level floor that softly mirrors the room, as waxed concrete: the house is drawn a second time, small, from
  below for it, `app/mirror.js`, for the floor underfoot and those less than 7" higher or lower; blurred evenly and a little wider than the view, or
  lamps flicker on the floor (user); `veil` there keeps the blur at the foot of a wall from reaching into the room behind it; photos get the same from
  `rough`; `thin: true` = soft light passes it as if it were not there, though it is lit itself: for a low rim that stands out of a big wall around an
  opening, where the wall's nodes, some 6" apart, land right beside it and turn its narrow shade into broad dark stains; `pierced: true` = made of
  many small holes, as breeze blocks: faces up to 3" share light nodes, or thousands of linings starve the rooms and the yard; `clear: true` with a
  tiny `opacity` = thin clear glass, of which only the edges show; `stain` (0 to 1) with an `opacity` under .5 = colored glass, which tints what is
  behind it): realistic patterns `fir`, `finegrain`, `hardwood`, `quiet` (hardwood without dark streaks, for floors), `plywood` (softwood, bold
  loops), `birchply` (stained birch plywood, much calmer; `grain: 'up'` for sheets on a wall), `crown` (flat-sliced oak veneer with arches, as 'crown
  oak', with 'oak edge' for its solid edges; `match: true` on a material lets the grain run on from one piece to the next), `slate`, `turf`, `soil`,
  `rust`, `glaze` (large pots), `tileglaze` (glossy 4" wall tiles in straight rows, joints included, each tile of its own tone; the live view gives it
  an invented room to reflect, `sGlint` in `app/textures.js`, lifelike light the real one; counted from house zero, so let edges fall on thirds of a
  foot), `tenmokutileglaze` (the same tiles nearly black, rust at the edges; about '#402914'), `bluetileglaze` (the same in an even, dark cobalt with
  pale joints; about '#2e449c'; `vary` on any of these tiles, 0 to 1 = how much they differ from one another), `oribetileglaze` (the same in Oribe
  green, dark where it pools, paler at the edges; about '#4a604c'), `burgundytileglaze` (the same in an even wine red; about '#7a2f3c'),
  `spotglaze`, `poolglaze`, `swirlglaze` (small pottery, as on the library's `ceramic-pull`), `firedglaze`, `brushglaze`, `dropglaze` (whole cups and bowls, one tile around each: use them through
  `kit/assets/tableware.js`), `coral` (porous raw clay, as on `coral-pull`; both assets are a sample board of the set unless given a `glaze` or a
  `kind`), `burl` (swirling veneer with small eyes), `darkoak` (solid oak stained dark, with arches and open black pores), `powder` (matte powder coat
  on metal, fine grains; with `matte: true`, and `pick: true` for the color picker), `velvet` (brushed pile, dark where it faces the eye and light
  where it turns away; with `matte: true`), `corrugated`, `linen`, `concrete`, `aggregate` (rough concrete with pebbles, pits and shiny patches;
  `gloss` 0 to 1 = how shiny those get), `stucco`, `boardform` (concrete cast against rough boards, their grain pressed into it; give it `boards`),
  `plankform` (the same with sawn boards 7" wide, after photos of a real wall: uneven tone from board to board, soft ragged seams in place of dark
  joints, knots, pinholes, stains; `boards: { w: 7.25 / 12, l: 9, vary: .3 }`, `grain: 'level'` or 'up'), `rawclay` (rough fired clay with sand
  grains, pits, darker patches and a chalky bloom) are drawn in `app/textures.js` at true size, `color` staying the average.
  `grain`: 'long' (long side of each piece, for solid wood), 'level', 'x', 'y' or 'up'.
  `boards: { w, l, gap, vary, shift, stack }` lays it as separate boards (feet).
  Fronts of one set of cabinets must share a grain direction: use 'fir panel' (always vertical) for all of them, 'fine fir' for shelves, tops and rails.
  `image` is a path in the house folder, `size` the feet it covers, `raise` moves the pattern up on walls by that many feet (negative = down), to start tile rows at a given line.
- Glass and plastic that light comes through, mostly seen in lifelike light:
  A `frost` material with `milky: true` (resin, paper, opal plastic) scatters light inside it: what comes through leaves evenly in every direction, so a lamp behind it makes all of it glow and does not show itself (`MILK`); give it a real share of light (`frost` .15 for dark resin, .55 for opal plastic) and a weak bulb, not the other way around.
  `reflect` (.4) = the share a frosted or milky sheet throws back: raise it for a shade that should look white by day, with `frost` + `reflect` under 1.
  Other frost is glass with a rough skin, which only blurs what is behind it.
  `flutes` (width of a rib in feet) on a frost material makes it fluted glass in lifelike light: each upright rib is a lens (`flute` in `trace.metal`), and its `image` of ribs only serves the live view.
  `haze` (0 to 1) on a frost material is the share of light that each face scatters, as threads of sheer cloth or fibers of vellum do: a pale veil over the blurred view (`rough` = how blurred); with an `opacity` of .5 or more the live view shows it see-through too, but sharp.
  The material `mirror` is a true mirror in lifelike light, and light is aimed through see-through glass (`opacity` under .5).
  `soft: true` on a material (or `'fluffy'`, as for towels) gives it the lighter lines of cloth in the pencil view.
