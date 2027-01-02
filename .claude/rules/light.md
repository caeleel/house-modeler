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
A worker lays the grids out (`app/light-prep.js`), so the page does not freeze: the old light stays on until then, and new pieces take the light in the air around them.
That is `app/light-air.js`: what a surface at some place, facing some way, would get, judged by the lit nodes around it in the same room.
Clients take fright at black or wrongly colored pieces (user), so nothing may jump: a new shape gets it corner by corner (`lent`, `borrow` in `app/scene.js`), one that only changed its material keeps what it had (`changed`), nearly black spots that something stood on are lit dimly (`uncover`), the new grids start from the same (`guess`), and light that follows an edit fades in over half a second (`showLight`); another time of day or a lamp shows at once.
It may take some tenths of a second at most on the page's thread (`LONG`).
What was shown a moment ago is kept for flipping back between choices (`app/keep.js`; user): the last 4 built models (numbers they have in common held once), shapes out of sight up to 160 MB, 40 materials, and the last 4 finished lights, each for one sun and set of lamps.
A kept light shows at once; the solver's grids are far too big to keep, so they are laid out again in the background after 5 quiet seconds, or when another time of day, lamp or door needs them (`restore`, `pay` and `quiet` in `app/light.js`).
A kept model must never be changed after it was built.
Judge a change there by numbers: solve a house before and after an edit and compare the guess with the true light, on spots one can see; brightening more than nearly black spots made it worse.
Then the graphics chip (`app/light-gpu.js`, WebGPU, one worker that stays open) or, in browsers without it (also when the page comes over plain http
from another computer; Chrome on Windows picks the weaker chip of a laptop by itself; the `<viewer>` note says when the processor is at work, and why,
or when a new time of day took over 2 s: `how` in `app/light.js`), a few workers on the processor (`app/light-worker.js`; force it with `?nochip`
before the `#` in the address) trace each node's rays once and keep what they hit, so a new time of day only takes adding up (about 0.1 s; on the
chip, what the evening's lamps light is worked out in the background once the rest is done, `ready` in `app/light-gpu.js`, or dusk had to wait for all
of them), while opening a house lays out and traces all of it (some 20 s for a full house on the chip, longer when the Mac is busy; on the processor every edit does so too).
On the chip an edit (a choice, something moved, added or dropped) lays out only the parts that changed (`app/light-patch.js`).
Its `Book` knows which grids, node numbers and places in the picture each part has; `plan` finds what changed, `turn` gives new grids spare room (`most` in `prepare`), and `alter` in `app/light-gpu.js` tells the solver, which traces again only the rays that pass where something came or went, and all those of new nodes.
Unchanged nodes must keep their number, as their rays depend on it, and new grids the `scale` of the first layout.
What a part's grids depend on stands in its `mark` in `relight` (`app/scene.js`): a new property that changes grids or rays has to go in there.
Pieces that share grids (`join`, `level`) are laid out together when one of them changes, and so are those within 4 ft of a lamp that came, went or moved; grids that come out the same keep their nodes.
Panes: where rays are aimed only decides how little grain there is, so each pass keeps the aim it was traced with, the light settles with that, and `refine` traces the nodes that look at other panes afterwards, in the background.
In a grid that only got another hole (a wall or roof whose window moved) just that hole counts as changed (`uncovered`); the twisted roof sheets are cut anew each time and count whole.
How long the last edit took to settle, step by step, stands in the `<viewer>` note.
All is laid out anew when the spare room is used up, more than half of the house changed, or the outline of the rooms did (`redo` in `app/light.js`).
A kept light (`app/keep.js`) shows while the solver rests where it was; it catches up later from there.
A door that only opens or closes is quick on the chip (1 to 2 s): the grids stay, those on its pieces move along (`shiftLight` in `app/scene.js`, `shift` and `redo` in `app/light-gpu.js`), and only rays and lamplight that cross the boxes where it was or is are worked out again.
That gives the same light as doing it all, not an approximation, so keep it exact: compare with a full calculation after a change there.
A door that moves before its light is known keeps the light it had, and faces that were shut in borrow a lit place (`lift`); before the new light fades in they get what they show in their own place (`keepShown`), so nothing jumps.
The room changes along with the door (user: it came far too late): in quiet moments the solver works out the light with each door the other way round (those nearby that one looks at first, far ones last), lamps that go with the door included, and only the difference is kept (`app/ahead.js`, `foresee` in `app/light-gpu.js`).
It does so in a copy of the first 4 passes, against the same 4 as things are, so their grain drops out; afterwards the solver must be exactly as before.
It gives up at once when anything else is wanted.
That goes for the chip's buffers too: what it says about covered nodes (buffer 7) was once left as tried out, and a door's edge turned black as soon as another door moved; so test with a second door, not only the one that was prepared.
The door's own faces change along in the same way; there is no second system for them (user).
Choices can be prepared too (user, for presentations): a click on the pie beside an alternative in the Choices panel keeps it prepared (`app/pies.js`, at most 8, remembered by the browser).
In quiet moments the house is built with it in place of the one showing, and `trial` in `app/light.js` has its light worked out in a copy of the solver (`attempt` and `twin` in `app/light-gpu.js`), from the same 4 passes with and without it; `carry` in `app/light-air.js` puts the difference on the light as it is.
The result goes where flipping back looks (`Lights` and `Models` in `app/keep.js`), so nothing else is needed for the switch, and the exact light follows as it does there.
Everything hangs on `lightAside` in `app/scene.js` giving the same number `h` as `relight` will: what light depends on belongs in `lightParts`, which both use.
Another choice, hour, lamp or door means baking again; a choice that would need a whole new layout only gets its house built.
The worker says what it is doing (`tell` in `app/light-gpu.js`), which Background work in View options lists in a corner of the view (`app/worklog.js`); give new background work a line there.
What was found is kept for each state of the house by itself (`Store` in `app/ahead.js`, 64 MB, the one not used for longest goes first): its pieces, sun and lamps, and the other doors. So going back to a state needs nothing prepared again (user).
In a state not seen before, what is known from another one is used meanwhile, with the same sun and lamps and when 90 % of the surfaces are still there, and worked out anew for the 6 nearest doors. An edit lays out some grids elsewhere in the picture: `moved` finds them by name.
A new time of day is quick because what each ray meets stays the same; a door changes that.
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
