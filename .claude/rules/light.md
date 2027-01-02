---
paths:
  - 'app/light*.js'
  - 'app/{ahead,keep,pies,worklog,mirror,gleam}.js'
  - 'kit/lamps.js'
  - 'houses/*/lights.json'
---

# Light

The sun is a live light with sharp shadows; soft light (sky and all bounces) is worked out on grids of nodes on every surface, on the graphics chip (`app/light-gpu.js`) or, without one, on the processor (`app/light-worker.js`; `?nochip` before the `#` in the address forces it).
How each part works stands in the comments of its file.

## What must stay true

- Clients take fright at black or wrongly colored pieces (user): nothing may jump, and a flip, a move or a door must answer at once.
  New light fades in over half a second; another time of day or a lamp shows at once.
- The work on the page's own thread may take some tenths of a second at most.
- After an edit or a door the light is the same as if all of it were done anew, not an approximation: compare with a full calculation after a change there.
- Trying something out beforehand (`foresee`, `attempt`) leaves the solver exactly as it was, its buffers on the chip included, also when it gives up halfway.
  Test with a second door, not only the one that was prepared: a forgotten buffer once turned a door's edge black as soon as another door moved.
- Room and door change together, by one system; do not give the door one of its own (user).
- What was worked out is kept for flipping back (user): `app/keep.js`, `Store` in `app/ahead.js`, `app/pies.js`.
  A kept model must never be changed after it was built.
- Unchanged nodes keep their number, as their rays depend on it, and new grids the `scale` of the first layout.
- What light depends on belongs in `lightParts` and in a part's `mark` (`app/scene-lit.js`), or an edit does not show in the light and prepared choices are not found.
- Judge a change by numbers: solve a house before and after, and compare on spots one can see.

## Change both together

- The heavy steps (`sunTo`, `lampTo`, `paneTo`, `gatherTo`, `blurTo`) exist twice, in JavaScript in `app/light-core.js` and in WGSL in `app/light-gpu.js`: compare their answers.
- Exposure and colors of live view and photos: `meter` in `app/scene-sky.js` and `render/photo.swift`, `agx` in `render/trace.metal`.
  The user likes the live view's look and wants photos to differ only in the light, with no extra contrast or color.
- New background work gets a line in the Debug log of View options (`tell` in `app/light-gpu.js`).

## Building houses so that they light well

- Windows need a see-through material (`opacity` under .5), as rays are aimed at them; glass inside furniture or a fridge gets `inner: true`, which keeps it from taking aim away from the windows.
- Use `bulb` for lamps: small things with `glow` come out speckled.
- Nodes are about 6" apart indoors, so light can bleed past a thin shelf or lid on one big wall; separate boards between shelves stop that.
- There are 160,000 nodes at most (90,000 on the processor); things added outside do not make rooms coarser.
- Overview hides the roof, but the soft light still counts it.

## Decided

- Exposure follows the time of day, by day lower outdoors than in; what is in view hardly changes it, as a lamp should not make other rooms darker, and it cannot be set (user).
- The number of live lights never changes while the page is open (the sun stays, black, at night; all spotlights or none), or every material needs a new drawing program, which froze the page at dusk.
- `render_from` waits for finished light, and the `<viewer>` note says how long the last edit took, step by step.
