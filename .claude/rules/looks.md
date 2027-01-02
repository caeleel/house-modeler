---
paths:
  - 'render/**'
  - 'app/photo.js'
  - 'server/photo.mjs'
---

# Photo quality

The lifelike light button (a shaded ball, or P; "photo quality" in the code) shows path-traced light over the live view: small quick frames while moving (one sample per pixel, denoised, then blended with earlier frames by `carry` in `trace.metal`; `app/photo.js` picks a width that keeps up), sharper ones in steps once they stand still, and `render_from` with `photo: true` makes one for you: use it to judge materials, light and mood, and the plain one to check geometry.
`render/` holds the renderer: `trace.metal` (the light, compiled when it starts), `photo.swift` (a small program that `server/photo.mjs` keeps running and closes when idle), Intel's Open Image Denoise in `render/bin/`.
`npm run setup:photo` fetches that and builds it, and is needed again after editing `photo.swift`; Apple silicon only.
`app/photo.js` packs what the page shows.
The renderer repeats the sky from `app/light-core.js` and the surface patterns from `app/textures.js` and `app/plants.js` in Metal: change both together.
Pictures are at most 2048 pixels wide.
For speed, a ray that has scattered once ends on the soft light grids of the live view when those are finished (`known` in `trace.metal`), so a fault in them shows in photos too.
Leaves and glass are tested inside the ray units (`nearTest`, `clearTest`): restarting rays at every gap was twice as slow.
The renderer takes up to 1.6 GB while a photo sharpens.
