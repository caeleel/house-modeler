// Claude Code, running inside the viewer and shown in the page (app/prompt.js): the real program in a terminal of its own, with nothing in between.
// It belongs to run.mjs and not to index.mjs, which starts anew with every edit to the server: Claude would end itself by editing it. What goes to and from the pages passes through index.mjs.
// A terminal without a screen (xterm's) follows along here, so a page that is opened or loaded again gets the picture as it stands.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import pty from 'node-pty';
import headless from '@xterm/headless';
import serialize from '@xterm/addon-serialize';
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))),
  WIN = process.platform === 'win32';

// npm unpacks this small program of node-pty without the right to run it, and then no terminal starts on a Mac
function helper() {
  const d = path.dirname(createRequire(import.meta.url).resolve('node-pty/package.json')),
    f = path.join(d, 'prebuilds', `${process.platform}-${process.arch}`, 'spawn-helper');
  if (fs.existsSync(f) && !(fs.statSync(f).mode & 0o100)) fs.chmodSync(f, 0o755);
}
function find() {
  const dirs = [
    ...(process.env.PATH || '').split(path.delimiter),
    path.join(os.homedir(), '.local', 'bin'),
  ];
  for (const d of dirs.filter(Boolean))
    for (const n of WIN ? ['claude.exe', 'claude.cmd'] : ['claude']) {
      const f = path.join(d, n);
      if (fs.existsSync(f)) return f;
    }
  throw new Error(
    'Claude Code was not found on this computer. Install it from https://claude.com/claude-code, then start the viewer again.',
  );
}
// When the viewer itself was started by a Claude Code, its marks stay out, or this one takes itself for a part of that session
function surroundings() {
  const e = { ...process.env };
  if (e.CLAUDECODE)
    for (const k of Object.keys(e))
      if (
        /^(CLAUDECODE|AI_AGENT|CLAUDE_(PID|EFFORT|PROJECT_DIR)|CLAUDE_CODE_(ENTRYPOINT|EXECPATH|SSE_PORT|(MESSAGING|SESSION|CHILD|STARTER)_\w+))$/.test(
          k,
        )
      )
        delete e[k];
  for (const k of Object.keys(e)) if (/^npm_/.test(k)) delete e[k];
  return { ...e, TERM: 'xterm-256color', COLORTERM: 'truecolor', HOUSE_TERMINAL: '1' }; // the last one is for mcp.mjs
}
// Claude Code's colors are made for a dark or a light ground, whichever the user chose there
function dark() {
  for (const f of ['.claude/settings.json', '.claude.json'])
    try {
      const { theme } = JSON.parse(fs.readFileSync(path.join(os.homedir(), f), 'utf8'));
      if (theme) return !/^light/.test(theme);
    } catch {}
  return true;
}
const whole = (v, a, b) => Math.max(a, Math.min(b, Math.round(+v) || a));

// send(page, message): page is the id of one page, or null for all that have the terminal open
export function terminal(send) {
  const open = new Set();
  let p = null,
    screen = null,
    saver = null,
    size = [100, 30];
  const all = o => {
    for (const id of open) send(id, o);
  };
  function start() {
    helper();
    const claude = find(),
      cmd = /\.cmd$/.test(claude);
    screen?.dispose();
    screen = new headless.Terminal({
      cols: size[0],
      rows: size[1],
      scrollback: 5000,
      allowProposedApi: true,
    });
    saver = new serialize.SerializeAddon();
    screen.loadAddon(saver);
    const mine = screen,
      c = (p = pty.spawn(cmd ? 'cmd.exe' : claude, cmd ? ['/c', claude] : [], {
        name: 'xterm-256color',
        cols: size[0],
        rows: size[1],
        cwd: root,
        env: surroundings(),
      }));
    // sent on only once it is in the picture kept here, so a page that joins in between misses nothing and gets nothing twice
    c.onData(d => mine.write(d, () => mine === screen && all({ out: d })));
    c.onExit(() => {
      if (p !== c) return;
      p = null;
      mine.write('', () => all({ end: true }));
    });
  }
  function resize([c, r]) {
    const s = [whole(c, 20, 400), whole(r, 5, 200)];
    if (s[0] === size[0] && s[1] === size[1]) return;
    size = s;
    p?.resize(...s);
    screen?.resize(...s);
    all({ size: s });
  }
  return {
    take(id, m) {
      try {
        if (m.size) resize(m.size);
        if (m.open || m.again) {
          const fresh = !p;
          if (fresh) start();
          const mine = screen;
          mine.write('', () => {
            if (m.open) open.add(id);
            const now = { all: saver.serialize(), size, dark: dark() };
            if (fresh) all(now);
            else send(id, now);
          });
        }
        if (typeof m.in === 'string') p?.write(m.in);
        if (m.gone) open.delete(id);
      } catch (e) {
        send(id, { error: e.message });
      }
    },
    forget: () => open.clear(),
    stop: () => p?.kill(),
  };
}
