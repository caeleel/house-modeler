---
paths:
  - 'app/{main,scene,photobook,measure,units}.js'
  - 'app/{index.html,style.css}'
  - 'houses/*/colors.json'
---

# The page: photobook, lenses, colors, messages, drawing, ruler

## Photobook

The camera button (or C) in Walk and Overview adds a photo of the view to the house's photobook, the tab beside Choices in the left panel (`app/photobook.js`).
There the user reorders photos (drag, or the arrows), removes one, clears all (both with Undo) and prints them or saves them as PDF, each on its own 11 x 17 page, as large as most printers can print it (1/4" stays white at the edges), without a frame or a further margin (user).
A photo is only the picture, without controls, drawings or the selection's outline, in whatever look is on: the middle of the view in the shape of the page, which dark bars mark while the Photobook tab is open and while a photo is taken, with a crosshair in the middle (`#frame`, page elements over the view, never in the picture).
It is drawn anew at 200 dots to an inch (`still` in `app/scene.js`), but in lifelike light it is cut out of the sharpened picture on the screen (`still` in `app/photo.js`), so it takes no extra time (user).
The files are in the house's `photobook/`, with `photobook.json` = their order; a photo taken off that list is deleted by the server a minute later.
They are the user's: add or remove none yourself.
The page command `print_view` returns such a picture without adding it.
Never open the print window in the user's page yourself: it stops the page.

Time of day, Month and Focal length stand at the bottom of the left panel in Walk and Overview (`#dials`).
Focal length is that of a full-frame camera, 24 mm high (`lens` in `app/main.js`, `setFov` in `app/scene.js`): 10 to 100 mm, kept per house and apart for each, 19 and 33 mm as standard.
Inside it is an angle from top to bottom (65 and 40 degrees), as is the `fov` of `render_from`: 2 x atan(12 / mm).
When the user names a lens in mm, use that.
In Overview the camera moves nearer or farther with it, so the house keeps its size.
In Walk with the Photobook tab open, a slider at the right edge sets how high the camera stands, 6" to 12' above the floor (`height` in `app/main.js`, `S.eyeUp`); elsewhere the view goes back to eye height (user).

## Colors and messages

A selected thing made of a solid material, concrete or stucco shows a Color row (`tinter` in `app/main.js`): it changes that material everywhere and is kept in the house's `colors.json` (`{ "zinc": "#5b6166" }`), which wins over the code, also over an `option` that sets the color; materials made `from` it follow.
That file is the user's: do not change a color in the code when it has an entry there (say so instead), and leave the file alone unless asked.
So that a part can be colored by itself, give it a material of its own name.
The other way around, `group: 'other material'` on a material (what is made `from` it has it too) makes the picker change that one, for things that belong together; `pick: true` gives wood and other patterned ones a picker too.

Messages (`say`), the model's error and any warning an edit has newly brought up rise out of the top of the toolbar (`#notice`), not in the header, where nobody saw them (user).

## Drawing on the view

The pencil button, or R (red pen) for as long as it is held down (user; `holdPen` in `app/main.js`), draws on the view, a plan or a sheet for you to see with `look`.

## Ruler

The ruler button (or M) in Walk, Overview and on plan sheets measures between two clicks (`app/measure.js`); measurements stay until cleared or a reload, show while the ruler is on, and are listed for you in the `<viewer>` note.
The pointer catches corners, middles, edges, crossings and, in the house, the centers of flat faces (`centersOf`): in the house from the triangles near it (`aim3`), including where two surfaces meet that share no edge, such as wall and ceiling, and in X-ray the wood; on a DXF or PDF from its lines (`aim2`, `sheetLines` in `app/sheets.js`; `app/pdf-lines.js` reads them for the page and for `sheet_geometry`), not from layers that are off.
Photos have nothing to catch, and a sheet needs a scale.
With Shift the distance is square to what was clicked first (`square`): straight out from that surface or line; at a corner or edge, where several meet, the one that faces what the pointer is on counts.
Tab locks the direction from the first spot to the pointer, until the next Tab (user): then only the distance follows, and what is caught counts as far as it lies along that line (`alongLine`, `onLine`; also in `app/move.js`).
