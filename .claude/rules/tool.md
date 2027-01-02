---
paths:
  - 'app/**'
  - 'kit/**'
  - 'server/**'
  - 'render/**'
---

# Working on the tool

Memory: this is what crashes the page on a Mac with 8 GB.
Every edit loads the kit anew and the browser keeps the old copies for good, so nothing big may stay in a variable of a kit or house module (`grown` in `kit/trees.js` is shared and emptied for that reason).
When the browser takes the graphics chip away, `graphicsLost` in `app/main.js` says so and loads the page again once it may.
Make edits in few, whole steps: each one builds and lights the house again.
An edit only redoes what it changed: when nothing but `placed.json`, `colors.json` and the like changed, the page builds with the code it has (`code` in `server/index.mjs`), and `setModel` keeps the shapes and materials that came out the same (`twin`, `stock`), so a material must follow from its definition alone: what is set on it later has to be set again after every edit.
The `<viewer>` note says when an edit held the page up for more than a second, and where.

`npm run rules` opens a page of its own (`rules/`, port 5190, only on this computer) where the user keeps `CLAUDE.md` and these files short.

There are no unit tests, on purpose: they caught almost nothing, so do not write any.
Check a change with `npm run check -- <house>` (the model check; do `sample` too after a change to the kit) and by looking at pictures.
`npm run types` looks for names that do not exist, misspelled options and wrong values without running anything (`server/types.mjs`); with the name of a house it checks that house.
It runs by itself after your edits (`PostToolUse` in `.claude/settings.json`) and speaks up only when something is wrong; keep it at "nothing wrong", so that whatever it says means something.
It does not see a misspelled option in a shared variable or handed through a helper.
A new option of a kit function needs its line in `kit/types.d.ts`; describe other things only where the checker cannot tell by itself.
`npm run test:flow` (whole flow in a browser over MCP; uses port 5199 and a temporary house) is heavy: run it only when the user asks.
Not built yet: more fixtures (sinks, toilets, ovens) for the library, real mirrors in the live view, wipe comparison and saved schemes.
