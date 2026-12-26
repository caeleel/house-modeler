// MCP server for Claude Code (stdio): lets it see and point at things in the viewer. Starts the viewer server when it is not running.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'; import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'; import { z } from 'zod';
import { spawn, execFile } from 'child_process'; import { promisify } from 'util'; import { fileURLToPath } from 'url'; import path from 'path'; import { call, PORT } from './client.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)); let child = null; const run = promisify(execFile);
async function up() {
  const ok = () => call('/api/version', null, 1500).then(v => v.app === 'house-modeler', () => false); if (await ok()) return;
  if (!child) { child = spawn(process.execPath, [path.join(here, 'index.mjs')], { stdio: 'ignore' }); child.on('exit', () => child = null); child.on('error', () => child = null); }
  for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 150)); if (await ok()) return; } throw new Error(`Could not start the viewer server on port ${PORT}. Another program may be using that port.`);
}
const quit = () => { child?.kill(); process.exit(0); }; process.on('SIGTERM', quit); process.on('SIGINT', quit); process.stdin.on('close', quit); process.on('exit', () => child?.kill());

const s = new McpServer({ name: 'house', version: '0.1.0' });
const tool = (name, description, inputSchema, fn, ro = true) => s.registerTool(name, { description, inputSchema, annotations: { readOnlyHint: ro, openWorldHint: false } }, async a => { try { await up(); return await fn(a); } catch (e) { return { isError: true, content: [{ type: 'text', text: e.message }] }; } });
const out = o => ({ content: [...(o.image ? [{ type: 'image', data: o.image.split(',')[1], mimeType: o.image.slice(5, o.image.indexOf(';')) }] : []), { type: 'text', text: o.text || 'Done.' }] }), cmd = (c, a) => call('/api/command', { cmd: c, args: a }).then(out);
const v3 = z.array(z.number()).length(3), region = z.array(z.number()).length(4).optional().describe('[x0, y0, x1, y1] in sheet units (PDF points or image pixels, from the top left, y down). Omit for the whole page.');
const place = { object: z.string().optional().describe('Name of a wall, window, door, object, roof... to frame, e.g. "south" or "window south-big"'), room: z.string().optional().describe('Name of a room to stand in'), eye: v3.optional().describe('Camera position [x, y, z] in house feet; standing eye height is floor + 5.3'), target: v3.optional().describe('Point to look at [x, y, z]') };

tool('look', 'See exactly what the user sees in the house viewer right now (3D view or plan sheet, including anything they drew on it), with what is selected. Waits for your latest file edits to show first.', {}, () => cmd('look', {}));
tool('render_from', 'Render the open house from any place without moving the user\'s camera. Give object, room, or eye + target.', { ...place, fov: z.number().min(10).max(110).optional(), hour: z.number().min(0).max(24).optional().describe('Solar time of day'), roof: z.boolean().optional().describe('false hides roofs, to look in from above') }, a => cmd('render_from', a));
tool('show_me', 'Move the user\'s own camera to something, for example to show a finished change. Give object, room, or eye + target.', place, a => cmd('show_me', a), false);
tool('view_sheet', 'See a page of a reference PDF or photo of the open house, whole or zoomed in to a region. Zoom in to read dimensions. For a 3D file (3dm, obj, stl, ply, glb, dae, fbx, 3ds) it gives one picture of the whole thing and its size.', { file: z.string().describe('File name in the house\'s reference folder'), page: z.number().int().min(1).optional(), region }, a => cmd('view_sheet', a));
tool('compare_to_plan', 'Draw the model\'s walls and openings over a plan or elevation sheet, to check they line up. The sheet needs ptPerFt and origin (plus level or from) in sheets.json.', { file: z.string(), page: z.number().int().min(1).optional(), region }, a => cmd('view_sheet', { ...a, overlay: true }));
tool('sheet_geometry', 'Exact lines [x0, y0, x1, y1, line width or "fill"], arcs (door swings) and text read from a vector PDF page, longest first. In house feet once the sheet has ptPerFt and origin in sheets.json, else in sheet points. Much more accurate than measuring pictures. Use region and minLength to keep it short.', { house: z.string(), file: z.string(), page: z.number().int().min(1).optional(), region, minLength: z.number().optional().describe('Feet if the scale is set, else points'), limit: z.number().int().min(1).max(3000).optional() }, async a => out({ text: JSON.stringify(await call('/api/geometry', a)) }));
tool('check_model', 'Build a house without the viewer and list its rooms, options and problems (walls that do not meet, openings that do not fit, ...). Run after editing.', { house: z.string().regex(/^[a-z0-9-]+$/) }, async a => { const r = await run(process.execPath, [path.join(here, 'check.mjs'), a.house], { timeout: 20000 }).catch(e => e); return out({ text: r.stdout || r.message }); });
await s.connect(new StdioServerTransport()); up().catch(() => { });
