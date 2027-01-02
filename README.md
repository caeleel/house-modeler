# House modeler

Turn plans, elevations and photos of a house into a 3D model you can walk through, by talking to [Claude Code](https://claude.com/claude-code).

You add your files in a page in your browser. Claude reads them, writes the house as plain code, and sees the same view you do, so you can stand in a room and say "move this window 8 inches to the right".

![The sample cabin in the Walk view](docs/sample.jpg)

## Start

You need [Node.js](https://nodejs.org) 24, Claude Code, and a browser with WebGL. It has been used on a Mac only; converting HEIC photos needs one. For videos, install [ffmpeg](https://ffmpeg.org) (`brew install ffmpeg`).

```sh
git clone https://github.com/caeleel/house-modeler.git
cd house-modeler
npm install
npm start
```

Then open http://localhost:5180 and press Cmd+P (Ctrl+P on Windows): Claude Code opens in a window, which you can move, resize or dock to the right side. The button beside History does the same. The first time it asks you to sign in, whether to trust the folder and whether to use its `house` tools; say yes. Cmd+P again closes it, and Claude goes on working. It ends when you stop `npm start`; `/resume` brings a conversation back.

You can also run `claude` in a terminal as before; it starts the viewer if needed. The window opens only on the computer the viewer runs on, not through a tunnel.

## Make a house

1. On the first page, type a name and press Create.
2. Drop in PDFs, photos, videos or 3D files. Pin notes on them for anything a drawing does not say.
3. Press Cmd+P and ask Claude to build the house from your files.
4. Walk around and ask for changes. Whatever you have selected or are looking at is what "this" means.

Claude lists what it had to assume in the house's `NOTES.md`. Check those against the real house. This is for exploring ideas, not for construction drawings.

## The page

- **Plans**: your files, with notes, scale, rotation, and the model drawn over a plan. Double-click a name to rename a file. Rhino, OBJ, STL, PLY, GLB, DAE, FBX and 3DS files can be turned around in 3D.
- **Walk**: move with WASD or the arrow keys. Hold R to draw on the view with the mouse. Hold Space to rise, let go to sink back down. Hold Ctrl to crouch, to look under a sink or into a low cabinet. Click a handle or knob to open a door, window or cabinet (Shift+click selects it instead). Click a wall switch to work its lights, or a lamp to switch it alone and set its brightness and color. The Wiring button shows which switch works which lights. F flips back to the last choice you compared.
- **Overview**: the house from outside with the roof off.
- **Time and Month** move the sun.
- **The eye button** (H) hides all the controls, for a clean view. H or Esc brings them back.
- **Library**: plants and pots to put into the model. Click one, then the spot where it goes; select it later to move it by a corner, middle, center or edge onto another one, turn it with the handle on its ring, or remove it. Claude can add more.
- **Photo** (P) traces real light as you walk, and sharpens when you stand still: soft shadows, reflections, true mirrors. It needs a Mac with Apple silicon and one setup step, `npm run setup:photo`, which downloads Intel's [Open Image Denoise](https://www.openimagedenoise.org) and builds the renderer.
- **Choices**, in the panel on the left, compare alternatives. Settle keeps the one showing and puts the choice away.
- **Build** holds two lists to check off: **Reminders**, what is still to be decided, checked or passed on, and the **Buy list**, everything that gets built in, with what to look at before ordering it. It also draws **construction documents** from the model: a lighting plan, a power plan, and the lists of lights, switches, outlets and breakers that go with them, to print or save as a PDF at 11 x 17. Under **Details** are construction details, drawings of how single spots are built, which can be saved as DXF files for AutoCAD and other CAD programs.

![The sample cabin from above with the roof off](docs/overview.jpg)

## Show a house to others

To use the whole viewer from another computer, set a password with `npm run password`, then point a tunnel at it, such as `ngrok http 5180`. Without a password it only answers on its own computer. Whoever has the password can see and change every house. `npm run password -- off` closes it again.

`npm run bundle -- <house> --title "Name to show"` packs one house into `bundles/<house>/`, a folder that needs only Node.js: no Claude, no plans, no notes or lists. Start it with `node bundles/<house>/server.cjs`; it asks for a password for guests and one for the host.

Guests open the address and see what the host sees. The host opens the same address with `/host` at the end; there is one at a time, whoever comes first. A guest can disconnect to walk around alone, and reconnect. Nothing is saved. Put https in front of it for guests on other computers (the README in the folder says how): browsers allow the fast light only there. Anyone with the password can download the model, so check that you may share it.

## Where things are

| Folder | |
|---|---|
| `houses/` | One folder per house: its code, your files and notes. `sample` shows how a house is written. |
| `kit/` | The building pieces: walls, windows, doors, roofs, stairs, trees, materials |
| `app/` | The page |
| `server/` | The local server and Claude's tools |
| `share/` | Packs a house for others, and the small server that goes with it |
| `render/` | The Photo renderer, in Swift and Metal |

Git ignores every house except the sample, so your plans and photos do not end up in this repo. To keep a history of a house, run `git init` inside its own folder. The server only listens on your own computer, but files Claude looks at are sent to Anthropic as part of your conversation.

[CLAUDE.md](CLAUDE.md) describes the kit and how Claude works with it. `npm run check -- <house>` lists problems in a model, such as walls that do not meet; `npm run test:flow` runs the whole thing in a browser (once, first: `npx playwright install chromium`).

## License

[MIT](LICENSE)

## Working on it together

Work on a branch of your own and merge `main` into it often.
Run `npm run format` before committing: the short lines it makes are what keeps merges easy.
To have `git blame` skip the commit that formatted everything: `git config blame.ignoreRevsFile .git-blame-ignore-revs`.
What Claude needs to know is in `CLAUDE.md` and, by topic, in `.claude/rules/`, one sentence per line.
