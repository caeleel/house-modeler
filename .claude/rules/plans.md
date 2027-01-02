---
paths:
  - 'houses/*/{sheets,files}.json'
  - 'houses/*/{reference,stills,working}/**'
  - 'app/{sheets,dxf,cad,notes,pdf-lines}.js'
  - 'server/{pdf,video}.mjs'
---

# Plans, scale, DXF and videos

The user can rename files in Plans and move them to another group (double-click); that moves their `sheets.json` and `files.json` entries and updates mentions in the house's code and notes, so check the names rather than trust earlier ones.

`sheets.json`, keyed `"file.pdf#page"`: `kind` ('plan' | 'elevation' | 'section' | 'other'), `title`, `ptPerFt` (sheet units per foot), `origin` ([x, y] in sheet units, y down).
For a plan, origin is where house x = 0, y = 0, and `level` names the level.
For an elevation, `from` is the side of the plan the viewer stands on ('bottom' | 'top' | 'left' | 'right') and origin is where the horizontal house axis is 0 and z = 0.
The horizontal axis is x from the bottom, -x from the top, y from the right, -y from the left.
`notes` are the user's own, pinned in the viewer: `at` is the exact spot on the sheet each one is about (`off` only places its label).
Keep them untouched when editing this file, and follow them when reading the drawing; `view_sheet` shows them as numbered arrows.
`turn` (90 | 180 | 270, clockwise) is how far the user rotated the sheet; all sheet units, including `notes`, `origin` and tool answers, are for the turned sheet.
Rotating removes `origin`, so set it again.
A page with several drawings on it has one entry; change its origin and level while checking each.

DXF (`app/dxf.js`, one reader for the page and for `sheet_geometry` in `server/pdf.mjs`): page 1 is model space at 18 sheet units to a foot, the others are the layouts in points, seen through their viewports.
`ptPerFt` comes from the units in the file and is filled in by itself (not on a layout whose main viewports differ in scale: `sheet_geometry` lists the scale of each under `views`), so only `kind`, `level` and `origin` are left to set; `drawingZero` is where 0,0 of the drawing lies on the sheet.
The Layers button in Plans turns layers on and off, kept in the browser.
Inserts cut to an outline (XCLIP) are really cut, so lines, places of blocks and measurements are only of what one sees.
A layout is cropped to its paper.
An xref shows when a DXF of the same name is in `reference/`; what is missing is said in Plans and under `remarks`.
DWG cannot be read: ask for a DXF.
Light colors are darkened to read on white (`inked`); the Dark button in Plans shows DXF files on black in AutoCAD's own colors, for the user only (`look` shows it, `view_sheet` stays white).
Not drawn: 3D solids, regions, pictures (only their outline) and viewports that look from an angle.

Videos (mov, mp4, m4v, webm; such as a walk through the site) go into `reference/` like other files and play in Plans, with the pictures taken out of them underneath (user).
You cannot watch or hear one: go through it with `view_video` (the whole first, then stretches), then `keep_stills` the moments that matter, each with a plain name of what it shows, without near doubles: every space, how they connect, openings, materials, anything of known size.
They are kept in `stills/<video>/<0m12.4s Name>.jpg` (`server/video.mjs`, which needs ffmpeg; the time in the name is what ties a picture to its moment) and open like photos, with notes, drawing and `sheets.json` entries under `stills/<video>/<name>#1`.
The `<viewer>` note says where the user stopped the video, and `look` shows that picture.
Sizes read off a video are guesses: mark them assumed and ask for a few measurements.
Git leaves videos out (`.gitignore`, written when one is added), so they stay the same on every branch and version; the pictures are saved.
