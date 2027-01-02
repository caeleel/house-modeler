---
paths:
  - 'houses/*/{electrical,power,plan}.js'
  - 'app/{wiring,drawings}.js'
---

# Wiring and construction documents

- `circuit(id, { name, feeds: ['lamp or other object', ...], at: [['switch plate', place], ...], note })`: the wiring, that is, which switch works what (`place` = 0, 1, ... from the left as one faces the plate; two places = a 3-way pair, three = a 4-way).
  A click on a paddle switches its whole circuit (Shift+click selects the plate), the Wiring button in Walk and Overview lists the circuits and draws them over the view, and the model check prints them and warns about names that do not exist or a switch or light used twice.
  Every built-in or hanging light belongs to one; a lamp with `door` has its own switch.
  The lines (`app/wiring.js`) show what belongs together, not where cables run.
  A new switch asset names its paddles with `paddle(place, [x, y, z], led)`, `led` = the material of a small light that shows whether the circuit is on, as on the `touch` places of 'dimmer-switch'; a paddle that tips is drawn twice, in the materials `rock` = [on, off], and the viewer shows the one that fits its circuit (`tip` in `app/scene-lamps.js`).
- Construction documents (Build tab; `app/drawings.js`): the sheets A1 (floor plan with dimensions and a list of doors and windows) and E1 to E5 (lighting plan, lights, switches, power plan, outlets and panel) are drawn from the model each time, plans at 1/2" = 1'-0" on 11 x 17.
  A1 leaves out the staging and takes what to show from `plan` in `drawings()`: `{ center, dims: [{ y, x: [edges], from }, { x, y: [edges] }], rooms: { id: [x, y] }, labels: [{ text, at, up }], over: [{ rect, name, at }] (dashed, overhead), tags: [{ no, of, name, at, high }], notes }`; an edge is a number or the name of an opening or 'object ...' (both its edges), so sizes are never typed in.
  When a wall, opening or built-in moves, check that `dims` still points at the right faces.
  Besides `circuit` (whose `at` entries take a third item, the switch itself: `{ name, no, dim, sensor }`, and which takes `breaker`) they need: `fixture(tag, { name, of: ['lamp', ...], mount: 'ceiling' | 'pendant' | 'recessed' | 'wall' | 'spot' | 'strip', faces, count, buy: 'id in buy.json', make, kelvin, note })` = a type of light; `device(id, { kind: 'outlet' | 'floor' | 'wired' | 'shutoff' | 'panel' | 'thermostat' | 'heater' | 'motor' | 'heatpump', name, of: 'asset or object' (or at, z), faces: 'n' | 's' | 'e' | 'w' = the side it is used from, single, n, gfci, breaker, note })`; `breaker(id, { name, short, volts: 240, amps, protect, watts, note })`; `drawings({ open: ['what the plans lack', ...], panel: 'a sentence on its size', plates: { 'switch plate': 'its name for the builder' } })`.
  When a light, outlet, switch or wired appliance is added, moved or dropped, update these too; the model check names lamps on a circuit without a fixture and things that no longer exist.
  `look` returns the open sheet as a picture, with what the user drew on it (sheets and details both have a Draw button).
