---
paths:
  - 'app/light*.js'
  - 'app/mirror.js'
  - 'kit/lamps.js'
  - 'houses/*/lights.json'
---

# Light

Lighting: the sun is a live light with sharp shadows.
Soft light (sky and all bounces) is worked out on grids of nodes on every surface (`app/light-core.js`).
A worker lays the grids out (`app/light-prep.js`), so the page does not freeze: the old light stays on until then, and new pieces borrow a spot of it (`borrow` in `app/scene.js`).
Then the graphics chip (`app/light-gpu.js`, WebGPU, one worker that stays open) or, in browsers without it (also when the page comes over plain http
from another computer; Chrome on Windows picks the weaker chip of a laptop by itself; the `<viewer>` note says when the processor is at work, and why,
or when a new time of day took over 2 s: `how` in `app/light.js`), a few workers on the processor (`app/light-worker.js`; force it with `?nochip`
before the `#` in the address) trace each node's rays once and keep what they hit, so a new time of day only takes adding up (about 0.1 s; on the
chip, what the evening's lamps light is worked out in the background once the rest is done, `ready` in `app/light-gpu.js`, or dusk had to wait for all
of them), while an edit lays out and traces the whole house again (some 10 s for a full house on the chip, most of it laying out, some 15 to 20 s on
the processor for a full house, longer when the Mac is busy; unchanged surfaces keep their light meanwhile).
A door that only opens or closes is quick on the chip (1 to 2 s): the grids stay, those on its pieces move along (`shiftLight` in `app/scene.js`, `shift` and `redo` in `app/light-gpu.js`), and only rays and lamplight that cross the boxes where it was or is are worked out again.
That gives the same light as doing it all, not an approximation, so keep it exact: compare with a full calculation after a change there.
Glass doors keep being aimed at where they stood when the grids were laid out; if one stood open then, moving it lays everything out anew.
Small pieces (under 5") and thick cloth are given to the light with far fewer triangles (`plain` in `app/light-core.js`); what one sees keeps every detail.
Larger curved pieces and thin carved ones are left whole: simplified, they got ragged patches of light.
The rules stand once, in `Solver` in `app/light-core.js`, as generators that ask for each heavy step by name (`sunTo`, `lampTo`, `paneTo`, `gatherTo`, `blurTo`); those steps exist twice, in JavaScript there and in WGSL in `light-gpu.js`: change both together, and compare their answers.
There are 160,000 nodes at most on the chip, 90,000 on the processor (`layout`): milky and frosted panes always get what they need, clusters of tiny faces (screws, switches) share one node, the yard and neighbors get up to a sixth, and the rooms all the rest, so things added outside do not make rooms coarser.
Pieces of wall that meet flat share one grid, and so do slabs of one `color` that meet level (paving whose pattern turns), and faces of one object and material in one plane with less than 5/8" between them, such as drawer fronts (`GAP`): tiny grids of their own come out blotchy, and the blur that removes speckle fits slopes instead of averaging (`joined` and `smooth` in `app/light-core.js`), so seams do not show.
Nodes inside something or in a thin gap (`bad`) take their neighbors' light, so their dark does not bleed out (a tiny face with only one node takes that of the nearest open one facing the same way); where open surface lies right beside such a node, as under a wall-hung cabinet, the node moves there (`better`).
A part of a wall or beam that runs on into a closed dark space, as above a ceiling, takes the light of its open part (`shut`).
Nodes are about 6" apart indoors, so light can still bleed past a thin shelf or lid on one big wall; separate boards between shelves stop that.
Glass panes are aimed at, which is what keeps rooms smooth: windows must have a see-through material (`opacity` under .5), and glass inside furniture or a fridge `inner: true`, which keeps it from taking aim away from the windows.
The live view shows all spotlights or none, and the sun stays in the scene at night, black: another number of lights means new drawing programs for every material, which froze the page at dusk on Windows, so they are made in the background beforehand (`warm` in `app/scene.js`).
Exposure is set by the time of day, and by day lower outdoors than in; what is in view hardly changes it (user: a lamp should not make other rooms darker).
White balance follows the view (`meter` in `app/scene.js`).
The bar shows that level in stops (0 = as outdoors by day); it cannot be set (user: not useful).
Photos use the same exposure rule (`meter` in `render/photo.swift`) and the same AgX colors (`agx` in `trace.metal`), with no extra contrast or color: the user likes the live view's look and wants photos to differ only in the light.
Change both together. Trees have no grids: leaves use the open sky dimmed by depth in the crown (`app/plants.js`), and some 60 loose squares per tree, one node each, stand in for them when light for everything else is traced.
A material with `glow` lights its surroundings, but small ones come out speckled: use `bulb` for lamps, whose light is worked out from their shape (and so is that of a milky or frosted pane with a bulb behind it, and what bounces off the brightest surfaces right beside a bulb, such as the channel of a light strip: `milk`), on closer nodes where a surface is right beside one (`toLamp`) (`lamplight` in `app/light-core.js`, `lampLight` in `trace.metal`).
`render_from` waits for finished light.
Overview hides the roof but the soft light still counts it.
