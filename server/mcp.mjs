// MCP server for Claude Code (stdio): lets it see and point at things in the viewer. Starts the viewer server when it is not running, and picks up changes to tools.mjs by itself, so nobody has to reconnect.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import fs from 'fs';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import path from 'path';
import { call, PORT } from './client.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
let child = null;
async function up() {
  const ok = () =>
    call('/api/version', null, 1500).then(
      v => v.app === 'house-modeler',
      () => false,
    );
  if (await ok()) return;
  // inside the page's terminal the viewer is there already; while it starts anew after an edit, a second one must not take its port
  if (!child && !process.env.HOUSE_TERMINAL) {
    child = spawn(process.execPath, [path.join(here, 'run.mjs')], { stdio: 'ignore' });
    child.on('exit', () => (child = null));
    child.on('error', () => (child = null));
  }
  for (let i = 0; i < 30; i++) {
    await new Promise(r => setTimeout(r, 150));
    if (await ok()) return;
  }
  throw new Error(
    `Could not start the viewer server on port ${PORT}. Another program may be using that port.`,
  );
}
const quit = () => {
  child?.kill();
  process.exit(0);
};
process.on('SIGTERM', quit);
process.on('SIGINT', quit);
process.stdin.on('close', quit);
process.on('exit', () => child?.kill());

const s = new McpServer({ name: 'house', version: '0.1.0' });
const file = path.join(here, 'tools.mjs'),
  age = () => fs.statSync(file).mtimeMs;
let made = [],
  used = 0,
  timer = null;
async function load() {
  const t = age();
  if (t === used) return;
  const next = (await import(`./tools.mjs?v=${t}`)).default;
  used = t;
  for (const x of made) x.remove();
  made = next(s, up);
} // Claude Code is told of the new list by the SDK
await load();
await s.connect(new StdioServerTransport());
fs.watch(here, () => {
  clearTimeout(timer);
  timer = setTimeout(() => load().catch(e => console.error(e.message)), 400);
}); // code with an error leaves the old tools in place
let looking = false;
const keep = async () => {
  if (looking) return;
  looking = true;
  try {
    await up();
  } catch {
  } finally {
    looking = false;
  }
};
keep();
setInterval(keep, 5000); // also when the server belonged to another session that has ended
