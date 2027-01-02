---
paths:
  - 'houses/*/details.js'
  - 'kit/detail.js'
  - 'app/details.js'
---

# Construction details

- Construction details (Build tab, Details; `kit/detail.js`, shown and saved as DXF by `app/details.js`): `detail(id, { name, scale, cells: [across, up], view, show: [u0, v0, u1, v1], cols: [left, right], top, resolve: ['open question', ...], cut: [axis, at], for: ['reminder id', ...], draw: d => {...} })` in the house's `details.js`.
  The Details sheets, A7.0, A7.1 and so on (user; `pages` in `kit/detail.js`), lay them out in order on 36" x 24" with 5 x 4 cells (user), each 6.45" x 5 3/4" (`CELL`), each in the first free place from the bottom right going up, then the next column to the left (user); tall ones must line up side by side, not staggered (user), so put them first in their column when ordering; a detail fills whole cells.
  `name` is short, as "Shower floor" (user); all lettering comes out in capitals by itself (user), so write it normally.
  Everything is drawn at real size in INCHES in the house's own coordinates (feet x 12; a section's v = height above the floor), `scale` = real inches per inch on paper (2 = half size, 4 = 3" = 1'-0"), `show` = the part drawn, `view` = just 'Section' or 'Plan' (user: the place will be marked on a plan; keep it in `where`, which is not shown), `cols` = widths of the two columns of notes on paper, `resolve` = what is still open, shown in a column beside the drawing and never in it or in the DXF, `cut` = where the model is cut there (to lay the detail over it when checking; do that for each new one).
  In `draw`: `part(points, mat, { open: [sides without a line], holes, pen })` (a third number in a point = bulge of the arc to the next), `box(u0, v0, u1, v1, mat, more)`, `line(points, layer)`, `circle`, `bead(corner, u, v)` = hollow silicone, `batt` = soft insulation in round loops that fill the space (its heights may be functions of u), `screw(from, to)`, `brk(a, b)` = break line, `dim(a, b, { dir, off, out, gap, text })`, `note(text, spot, 'l' | 'r' | 't')` (placed by itself, in the order of the spots' heights: choose those so that the arrows of one column step through layers in their real order, outside to inside or back, never jumping in and out (user)), `label`.
  Materials: wood, oak, ply, framing (crossed), drywall, stone, tile, mortar, stucco, concrete, foam, glass, metal, silicone, rubber, none; pens: cut (its weight follows the material), edge, thin, hidden, membrane, or a layer's key in `LAYERS`.
  `arrow(tip, ..., end)` = a leader by hand, for a `label` in the drawing.
  The model check says when notes do not fit or stand on lines.
  A detail's number is that of its cell on the page (the one with its title); the other cells of a larger one, and empty ones, leave their numbers out (user; `numberAt`).
  Every sheet starts at 1, so that a number, say 10, is at the same place on all of them and nobody has to hunt for it (user); `ref`, as 10/A7.0, is what tells details apart.
  Places follow the order in the file: once drawings have been given out, add new ones at the end, and in notes call details by name.
  A reminder a detail draws gets a button to it by `for`; keep the reminder.
  Show, don't tell (user): a label only names a thing, as "mortar bed", "finish tile o/ thinset", or gives a measurement; be specific about the kind of thing.
  Whatever else needs saying is drawn, dimensioned, shown in another detail, or, while it is open, put under `resolve` as a short question (the check refuses notes over 42 characters).
  Sequence and reasons stay in the reminder.
  Take sizes from the code or `shape.js`.
  Model and details stay in sync (user): when a detail changes a size, a layer's thickness or anything one can see, change the model in the same step, and the other way around.
  DXF: AutoCAD 2000 format, model space in inches, real dimensions, and hatches under AutoCAD's own names with its own definitions (`HATCHES`: a new pattern must be copied exactly from acad.pat).
  Layer names and colors in `LAYERS` are the user's own: never rename or recolor them, and give everything its color by layer.
  A page's model space is a grid of 42' cells laid out like the page, each detail tight in the lower right corner of its cell with a border (not printed) at the bounds of its window on the paper, number and name in big letters at the top right; titles and scales of the details stand in paper space only, under the windows onto the model (user); after a change to `dxf()` audit a file with ezdxf (in the scratchpad, not here), since AutoCAD refuses files with small faults.
