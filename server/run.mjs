// Keeps the viewer server (index.mjs) running, and starts it anew when its code changes, so nobody has to restart it by hand. An edit with a syntax error is left waiting: the old server goes on until it is fixed.
import { spawn, execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import fs from 'fs';
import path from 'path';
const here = path.dirname(fileURLToPath(import.meta.url)),
  run = promisify(execFile),
  OURS = /^(index|photo|pdf|auth|history|dropped)\.mjs$/,
  mark = () =>
    fs
      .readdirSync(here)
      .filter(f => OURS.test(f))
      .map(f => fs.statSync(path.join(here, f)).mtimeMs)
      .join();
let child = null,
  timer = null,
  used = '',
  busy = false,
  load = null,
  term = null;
// Claude Code for the page, started when a page first asks for it. Kept here, so it lives on when index.mjs starts anew
async function talk({ id, m }) {
  const back = (to, o) => child?.connected && child.send({ id: to, m: o });
  try {
    load ||= import('./terminal.mjs');
    const { terminal } = await load;
    term ||= terminal(back);
    term.take(id, m);
  } catch (e) {
    back(id, { error: e.message });
  }
}
function start(now = mark()) {
  used = now;
  const c = (child = spawn(process.execPath, [path.join(here, 'index.mjs')], {
      stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
    })),
    at = Date.now();
  term?.forget();
  c.on('message', talk);
  c.on('exit', code => {
    if (child !== c) return;
    child = null;
    /* the port is taken, most likely by another copy of this */
    if (code === 3 && !term) process.exit(3);
    if (code === 3 || Date.now() - at > 3000) setTimeout(() => child || busy || start(), 500);
  }); // one that fails at once waits for the next edit
}
async function changed() {
  if (busy) return later();
  const now = mark();
  if (now === used) return;
  busy = true;
  try {
    for (const f of fs.readdirSync(here).filter(f => OURS.test(f)))
      await run(process.execPath, ['--check', path.join(here, f)]);
  } catch (e) {
    used = now;
    later();
    console.error(`Not restarted, the new code has an error:\n${e.stderr || e.message}`);
    return;
  } finally {
    busy = false;
  }
  const old = child;
  child = null;
  if (old && old.exitCode === null && old.signalCode === null) {
    const gone = new Promise(r => old.once('exit', r)),
      t = setTimeout(() => old.kill('SIGKILL'), 3000);
    old.kill();
    await gone;
    clearTimeout(t);
  }
  start(now);
  later(); // once more, for an edit made in the meantime
}
const later = () => {
  clearTimeout(timer);
  timer = setTimeout(() => changed().catch(e => console.error(e.message)), 400);
}; // several files saved one after the other count as one change
fs.watch(here, later);
for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => process.exit(0));
process.on('exit', () => {
  child?.kill();
  term?.stop();
});
start();
