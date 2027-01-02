---
paths:
  - 'share/**'
  - 'app/share.js'
---

# Bundles

## Bundles

`npm run bundle -- <house> [--title "..."]` (`share/build.mjs`, esbuild) writes `bundles/<house>/` (ignored by git: it holds a real house): the viewer as it is, one house, and `server.cjs` (`share/server.mjs`), which asks for the passwords, seats one host at `/host` and passes the host's changes on to the guests at `/`; everything stays in memory.
The page is the same `app/`, with `globalThis.BUNDLE` set: `B` in `app/state.js` turns off what needs files or Claude, and `app/share.js` holds the loading cover, the connection and the syncing.
Something new that the host can change in Walk or Overview must be added to `snap` and `apply` there, or guests do not see it.
Left out: plans, notes, lists, code comments, reasons for eliminated options and the title in the code (it can be the address); the build stops when the house's id or title is still in it.
A bundle is a copy: build it again after changing the house.
