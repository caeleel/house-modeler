---
paths:
  - 'app/{main,scene,photobook,measure,units}.js'
  - 'app/{index.html,style.css}'
  - 'houses/*/colors.json'
---

# The page: photobook, lenses, colors, messages, drawing, ruler

Looks and switches one seldom changes go into the View options menu, to keep the bar uncluttered (user).

## Photobook

The camera button (or C) in Walk and Overview adds a photo of the view to the house's photobook, the tab beside Choices in the left panel (`app/photobook.js`).
The files are in the house's `photobook/`, with `photobook.json` = their order; a photo taken off that list is deleted by the server a minute later.
They are the user's: add or remove none yourself.
The page command `print_view` returns such a picture without adding it.
Never open the print window in the user's page yourself: it stops the page.

Time of day, Month and Focal length stand at the bottom of the left panel in Walk and Overview (`#dials`).
Focal length is that of a full-frame camera, 24 mm high (`lens` in `app/lens.js`, `setFov` in `app/scene.js`): 10 to 100 mm, kept per house and apart for each, 19 and 33 mm as standard.
When the user names a lens in mm, use that; `fov` of `render_from` is the angle from top to bottom, 2 x atan(12 / mm).

## Colors and messages

A selected thing made of a solid material, concrete or stucco shows a Color row (`tinter` in `app/selected.js`): it changes that material everywhere and is kept in the house's `colors.json` (`{ "zinc": "#5b6166" }`), which wins over the code, also over an `option` that sets the color; materials made `from` it follow.
That file is the user's: do not change a color in the code when it has an entry there (say so instead), and leave the file alone unless asked.
So that a part can be colored by itself, give it a material of its own name.
The other way around, `group: 'other material'` on a material (what is made `from` it has it too) makes the picker change that one, for things that belong together; `pick: true` gives wood and other patterned ones a picker too.

Messages (`say`), the model's error and any warning an edit has newly brought up rise out of the top of the toolbar (`#notice`), not in the header, where nobody saw them (user).

## Drawing on the view

The pencil button, or R (red pen) for as long as it is held down (user; `holdPen` in `app/keys.js`), draws on the view, a plan or a sheet for you to see with `look`.

## Ruler

The ruler button (or M) in Walk, Overview and on plan sheets measures between two clicks (`app/measure.js`); measurements stay until cleared or a reload, show while the ruler is on, and are listed for you in the `<viewer>` note.
