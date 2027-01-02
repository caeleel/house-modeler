// The tools Claude Code gets for the viewer. mcp.mjs loads this file, and loads it again when it changes.
import { z } from 'zod';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import path from 'path';
import { call } from './client.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)),
  run = promisify(execFile);
export default (s, up) => {
  const made = [],
    tool = (name, description, inputSchema, fn, ro = true) =>
      made.push(
        s.registerTool(
          name,
          { description, inputSchema, annotations: { readOnlyHint: ro, openWorldHint: false } },
          async a => {
            try {
              await up();
              return await fn(a);
            } catch (e) {
              return { isError: true, content: [{ type: 'text', text: e.message }] };
            }
          },
        ),
      );
  const out = o => ({
      content: [
        ...(o.image
          ? [
              {
                type: 'image',
                data: o.image.split(',')[1],
                mimeType: o.image.slice(5, o.image.indexOf(';')),
              },
            ]
          : []),
        { type: 'text', text: o.text || 'Done.' },
      ],
    }),
    cmd = (c, a) => call('/api/command', { cmd: c, args: a }).then(out);
  const v3 = z.array(z.number()).length(3),
    region = z
      .array(z.number())
      .length(4)
      .optional()
      .describe(
        '[x0, y0, x1, y1] in sheet units (PDF points or image pixels, from the top left, y down). Omit for the whole page.',
      );
  const place = {
    object: z
      .string()
      .optional()
      .describe(
        'Name of a wall, window, door, object, roof... to frame, e.g. "south" or "window south-big"',
      ),
    room: z.string().optional().describe('Name of a room to stand in'),
    eye: v3
      .optional()
      .describe('Camera position [x, y, z] in house feet; standing eye height is floor + 5.3'),
    target: v3.optional().describe('Point to look at [x, y, z]'),
  };

  tool(
    'look',
    'See exactly what the user sees in the house viewer right now (3D view or plan sheet, including anything they drew on it), with what is selected. Waits for your latest file edits to show first.',
    {},
    () => cmd('look', {}),
  );
  tool(
    'render_from',
    "Render the open house from any place without moving the user's camera. Give object, room, or eye + target.",
    {
      ...place,
      fov: z.number().min(10).max(110).optional(),
      hour: z.number().min(0).max(24).optional().describe('Solar time of day'),
      photo: z
        .boolean()
        .optional()
        .describe(
          'true traces real light (about 10 seconds; needs npm run setup:photo): for judging materials, light and mood',
        ),
      roof: z.boolean().optional().describe('false hides roofs, to look in from above'),
      xray: z
        .boolean()
        .optional()
        .describe(
          'true shows the framing inside the walls, false the normal view (default: whichever the user has on)',
        ),
      foliage: z
        .boolean()
        .optional()
        .describe(
          'true paints the plants with a brush, false shows real leaves (default: whichever the user has on)',
        ),
      pencil: z
        .boolean()
        .optional()
        .describe(
          'true draws it as a pencil drawing, false as the normal view (default: whichever the user has on)',
        ),
      colored: z
        .boolean()
        .optional()
        .describe(
          'true draws it as a pencil drawing washed with its colors, false as the normal view (default: whichever the user has on)',
        ),
    },
    a => cmd('render_from', a),
  );
  tool(
    'show_me',
    "Move the user's own camera to something, for example to show a finished change. Give object, room, or eye + target.",
    place,
    a => cmd('show_me', a),
    false,
  );
  tool(
    'view_sheet',
    'See a page of a reference PDF, DXF or photo of the open house, whole or zoomed in to a region. Zoom in to read dimensions. For a 3D file (3dm, obj, stl, ply, glb, dae, fbx, 3ds) it gives one picture of the whole thing and its size.',
    {
      file: z
        .string()
        .describe(
          "File name in the house's reference folder, or working/<name>, or stills/<video>/<name> for a picture taken from a video",
        ),
      page: z.number().int().min(1).optional(),
      region,
    },
    a => cmd('view_sheet', a),
  );
  tool(
    'compare_to_plan',
    "Draw the model's walls and openings over a plan or elevation sheet, to check they line up. The sheet needs ptPerFt and origin (plus level or from) in sheets.json.",
    { file: z.string(), page: z.number().int().min(1).optional(), region },
    a => cmd('view_sheet', { ...a, overlay: true }),
  );
  tool(
    'sheet_geometry',
    'Exact lines [x0, y0, x1, y1, line width or "fill"], arcs (door swings) and text read from a vector PDF page or a DXF, longest first. For a DXF also layers (with how many lines each has), blocks such as doors and windows [name, x, y, turn, layer], and dimensions with their exact values; page 1 is model space, the others are its layouts, and drawingZero is where 0,0 of the drawing itself lies on the sheet. In house feet once the sheet has ptPerFt and origin in sheets.json, else in sheet points. Much more accurate than measuring pictures. Use region and minLength to keep it short.',
    {
      house: z.string(),
      file: z.string(),
      page: z.number().int().min(1).optional(),
      region,
      minLength: z.number().optional().describe('Feet if the scale is set, else points'),
      layers: z
        .array(z.string())
        .optional()
        .describe('DXF only: just the layers whose names contain one of these, e.g. ["wall"]'),
      limit: z.number().int().min(1).max(3000).optional(),
    },
    async a => out({ text: JSON.stringify(await call('/api/geometry', a)) }),
  );
  tool(
    'check_model',
    'Build a house without the viewer and list its rooms, options and problems (walls that do not meet, openings that do not fit, ...). Run after editing.',
    { house: z.string().regex(/^[a-z0-9-]+$/) },
    async a => {
      const r = await run(process.execPath, [path.join(here, 'check.mjs'), a.house], {
        timeout: 20000,
      }).catch(e => e);
      return out({ text: r.stdout || r.message });
    },
  );
  const film = async a => {
      const r = await run(process.execPath, [path.join(here, 'video.mjs'), JSON.stringify(a)], {
          timeout: 280000,
          maxBuffer: 8e7,
        }),
        o = JSON.parse(r.stdout);
      if (o.error) throw new Error(o.error);
      return out(o);
    },
    time = z.union([z.number(), z.string()]),
    HOUSE = z.string().regex(/^[a-z0-9-]+$/);
  tool(
    'view_video',
    'Look through a video in Plans, such as a walk through the site: small pictures spread evenly over it, or over the stretch from..to, on one sheet, each with its time. Nothing is kept. Start with the whole video, then look closer at stretches.',
    {
      house: HOUSE,
      file: z.string().describe("Name of the video in the house's reference folder"),
      from: time.optional().describe('Seconds, or "1:23.5"'),
      to: time.optional(),
      count: z.number().int().min(1).max(30).optional().describe('How many pictures (20)'),
    },
    a => film({ what: 'look', ...a }),
  );
  tool(
    'keep_stills',
    'Take full-size pictures out of a video at chosen moments (the sharpest frame within .4 s of each) and keep them under the video in Plans, where the user sees them. view_sheet opens them for a closer look.',
    {
      house: HOUSE,
      file: z.string(),
      stills: z
        .array(
          z.object({
            at: time.describe('Seconds, or "1:23.5"'),
            name: z
              .string()
              .max(80)
              .describe('What it shows, in a few plain words, as "Kitchen from the door"'),
          }),
        )
        .min(1)
        .max(60),
      clear: z
        .boolean()
        .optional()
        .describe('true first throws away the pictures taken from this video before'),
    },
    a => film({ what: 'keep', ...a }),
    false,
  );
  return made;
};
