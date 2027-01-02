---
paths:
  - 'render/**'
  - 'app/{photo,pencil,foliage}.js'
  - 'server/photo.mjs'
---

# Photo quality, pencil view, painted plants

## Photo quality

The lifelike light button (a shaded ball, or P; "photo quality" in the code) shows path-traced light over the live view: small quick frames while moving (one sample per pixel, denoised, then blended with earlier frames by `carry` in `trace.metal`; `app/photo.js` picks a width that keeps up), sharper ones in steps once they stand still, and `render_from` with `photo: true` makes one for you: use it to judge materials, light and mood, and the plain one to check geometry.
`render/` holds the renderer: `trace.metal` (the light, compiled when it starts), `photo.swift` (a small program that `server/photo.mjs` keeps running and closes when idle), Intel's Open Image Denoise in `render/bin/`.
`npm run setup:photo` fetches that and builds it, and is needed again after editing `photo.swift`; Apple silicon only.
`app/photo.js` packs what the page shows.
The renderer repeats the sky from `app/light-core.js` and the surface patterns from `app/textures.js` and `app/plants.js` in Metal: change both together.
A `frost` material with `milky: true` (resin, paper, opal plastic) scatters light inside it: what comes through leaves evenly in every direction, so a lamp behind it makes all of it glow and does not show itself (`MILK`); give it a real share of light (`frost` .15 for dark resin, .55 for opal plastic) and a weak bulb, not the other way around.
`reflect` (.4) = the share a frosted or milky sheet throws back: raise it for a shade that should look white by day, with `frost` + `reflect` under 1.
Other frost is glass with a rough skin, which only blurs what is behind it.
`flutes` (width of a rib in feet) on a frost material makes it fluted glass there: each upright rib is a lens (`flute` in `trace.metal`), and its `image` of ribs only serves the live view.
`haze` (0 to 1) on a frost material is the share of light that each face scatters, as threads of sheer cloth or fibers of vellum do: a pale veil over the blurred view (`rough` = how blurred); with an `opacity` of .5 or more the live view shows it see-through too, but sharp.
The material `mirror` is a true mirror there, and light is aimed through see-through glass (`opacity` under .5).
Pictures are at most 2048 pixels wide.
For speed, a ray that has scattered once ends on the soft light grids of the live view when those are finished (`known` in `trace.metal`), so a fault in them shows in photos too.
Leaves and glass are tested inside the ray units (`nearTest`, `clearTest`): restarting rays at every gap was twice as slow.
The renderer takes up to 1.6 GB while a photo sharpens.

## Pencil view

Pencil drawing in the View options menu (no key for it (user)) in Walk and Overview shows the live view as a pencil drawing (`app/pencil.js`; `render_from` takes `pencil`).
One shader redraws the finished picture from its colors and depth: outlines where the depth bends or jumps, soft graphite shade, and a little hatching on the surfaces in the darkest places.
The user wants it clean, with subtle shading more than hatching, and plants toned way down: leaves are marked in the picture's alpha (`mark` in `app/plants.js`) and drawn as soft clumps.
The same alpha marks lampshades (`milky`) and cloth (pattern 'linen', or `soft: true` on a material), whose lines are as crisp but lighter: about half as dark for bedding, very faint for lamps and for what is `soft: 'fluffy'`, such as towels (user); a smudged edge looked blurred (user).
Joints narrower than a pixel are first closed in the depth (`CLOSE`), then drawn as one even stroke (seen at a slant only their side shows, a very shallow dip: `level`) averaged along the three directions of the house (`joint`); without that they come out dashed.
Read depth only in the middle of its pixels (`mid`), or flat walls fill with false lines.
It is not kept after a reload, and guests of a bundle see it when the host turns it on.

## Painted plants

The user's idea, and they like it: give the impression of foliage instead of real leaves.
Painted plants in the View options menu (`#looks`: the looks one seldom changes stand there, to keep the bar uncluttered (user); `app/foliage.js`; `render_from` takes `foliage`) shows trees with a quarter of their leaf cards, each 1.6 times as large (`loose`), and brushes over the picture only where there are plants (same alpha marks as the pencil view) and lawns (pattern 'turf', a pass of its own below the plants; its patches of different greens, `LAWN` in `app/textures.js`, are what keeps it from turning into one flat green (user)).
The brush must not put grain or blotches fixed to the screen over the colors: they stand still while one moves, which looked uncanny (user); only a faint fine grain, the wobble of the plants' edges and the fading of their outlines are, which the user wanted back.
Buildings in the background stay as they are: neither dabs of paint nor a blur, as if out of focus, was right (user).
Off unless turned on, kept in the browser per house.
Lifelike pictures too: they are traced with the simpler trees, and the same brush goes over the finished picture (`paintOver` in `app/scene.js`), with the places of the plants from the live view.
