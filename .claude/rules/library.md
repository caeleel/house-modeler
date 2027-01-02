---
paths:
  - 'houses/*/placed.json'
  - 'kit/assets/**'
  - 'app/{staging,move}.js'
---

# Staging, moving things, asset library

**Staging.** The Furniture switch in the View options menu (two sliders, at the far right) in the bar of Walk and Overview leaves out the furniture, lamps and other loose things (`app/staging.js`); the choice is kept in the browser for each house, and `render_from` shows what the user has on.
Only the view changes: drawings, lists and the model check use the whole model.
Staging is whatever is in `placed.json` (an entry with `staging: false` stays) and what the code marks: `staging: true` on an `object`, `asset` or `tree`, or `staging(() => {...})` around several things or around part of one (the bedding of the library's bed, whose platform stays).
Mark new loose things so, and keep in step with the Buy list: what is staging is not on it.
A lamp's asset says where its power comes from with `powerAt({ at, z, toward })` (middle of its plate; `toward` = away from the wall, or down when left out); while staging is off, an electrical box shows there, let into the ceiling, or a shallow one screwed on under a beam.
Give every new hanging or wall lamp one.

**Moving things.** What is in `placed.json` is moved and turned in the view with the ruler's aim (`app/move.js`, `aim3` in `app/measure.js`) (user).
Move: one click for the spot of the thing to hold it by, one for where that spot goes; both catch corners, middles, centers of flat faces and edges.
It keeps its height, unless held by its foot; small or hanging things held just anywhere stand (or hang) where one points.
Shift keeps the move in line with the house or the thing; Tab locks the direction it is going in, as in Rhino, until the next Tab (user).
Apart from that, for moving by hand, a selected thing shows two arms and an arc between them (user): an arm drags it along the house's x or y without catching anything, the arc turns it in whole degrees, with Shift in quarter turns.
Each move is saved at once, but the house is built and lit again only when the thing is let go of: when something else or nothing is selected, or the view, lifelike light, a photo or one of your tools needs it (`hold` and `letGo` in `app/main.js`) (user).
Something removed disappears at once (user; `vanish` in `app/scene.js`); the house is built without it when the user pauses.
There is no Turn button beside Move and no key for turning (user).
Things that should move as one (two tables joined) are one asset.

**Asset library.** The Library button (book) in Walk and Overview shows what is in `kit/assets/index.js`; the user clicks one, then the spot where it goes, and can later select it to move, turn or remove it.
What they placed is in the house's `placed.json` (`[{ id, asset, at, z, turn }]`, `z` = height in the house, not above a level; `when: { 'option id': 'name' }` shows a thing only with that alternative, so each layout of a room keeps its own places; `empty({ x, y, z }, ...)` in an option's build, boxes with `z` as in that file, leaves out whatever stands in them, such as the things on shelves); add to or edit that file for loose things the user should be able to move, and use `asset()` in the code for things that belong to the design.
The faucet to use when none is chosen is `kitchen-faucet` (`metal` = its finish).
When you make something worth using again (furniture, plants, lamps, fixtures), add it to the library: drawn around [0, 0] on z 0, with its own `materials`, a plain `name`, `size` in feet and inches, `r` (room its foot needs) and, for something one can buy, `product: { make, model, no, url }` (checked, never guessed; `object()` takes it too), which the Library and the selection show, then run `npm run assets:pictures -- <id>` (it draws them in the user's open page, which is covered meanwhile; without an id, all that are missing).
The library is in the tool's public repo, so nothing in it may say where it comes from.
A change to an asset shows in every house that uses it.
