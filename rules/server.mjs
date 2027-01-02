// `npm run rules`: a page to keep CLAUDE.md and .claude/rules short. On its own, apart from the viewer, and only for this computer: whoever can write these files tells Claude what to do, so nothing here answers through a tunnel or to another site
import http from 'http';
import fs from 'fs';
import path from 'path';
import { root, files, read, hash, header, survey, without, instead, added } from './read.mjs';

const PORT = +(process.env.RULES_PORT || 5190),
  HERE = [`localhost:${PORT}`, `127.0.0.1:${PORT}`],
  past = []; // [{ name, was, now }, ...] per change, for Undo until this is stopped
const fail = (code, text) => {
  throw Object.assign(new Error(text), { code });
};
const write = (name, text) => {
  const full = path.join(root, name),
    t = path.join(path.dirname(full), `.${path.basename(full)}.tmp`);
  fs.writeFileSync(t, text);
  fs.renameSync(t, full);
};
const mine = name =>
  typeof name === 'string' && ['always', 'topic'].includes(files().get(name))
    ? name
    : fail(400, 'This file is only shown here.');
function change({ name, hash: h, from, to, put, dest }) {
  const text = read(mine(name)),
    n = text.split('\n').length;
  if (hash(text) !== h)
    fail(409, 'The file has changed meanwhile. It is shown anew; please try again.');
  if (![from, to].every(Number.isInteger) || from < header(text).end || to <= from || to > n)
    fail(400, 'No such lines.');
  const all = [];
  if (dest !== undefined) {
    if (mine(dest) === name) fail(400, 'It is in that file already.');
    const was = read(dest);
    all.push({ name: dest, was, now: added(was, text.split('\n').slice(from, to).join('\n')) });
    all.push({ name, was: text, now: without(text, from, to) });
  } else if (typeof put === 'string' && put.trim())
    all.push({ name, was: text, now: instead(text, from, to, put) });
  else all.push({ name, was: text, now: without(text, from, to) });
  for (const c of all) write(c.name, c.now);
  past.push(all);
}
function undo() {
  const all = past.at(-1) || fail(400, 'Nothing to undo.');
  if (all.some(c => read(c.name) !== c.now))
    fail(
      409,
      'The file was changed elsewhere since, so this cannot be undone here. Git still has the last commit.',
    );
  for (const c of all) write(c.name, c.was);
  past.pop();
}
const body = async q => {
  let s = '';
  for await (const c of q) if ((s += c).length > 2e5) fail(413, 'too large');
  return JSON.parse(s);
};
const server = http.createServer(async (q, r) => {
  const end = (code, type, s) => {
    r.writeHead(code, {
      'content-type': `${type}; charset=utf-8`,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'content-security-policy':
        "default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; connect-src 'self'",
    });
    r.end(s);
  };
  try {
    if (!HERE.includes(q.headers.host) || q.headers['x-forwarded-for'])
      return end(403, 'text/plain', 'Only on this computer.');
    if (q.method === 'GET' && q.url === '/')
      return end(200, 'text/html', fs.readFileSync(path.join(root, 'rules/index.html')));
    if (q.method === 'GET' && q.url === '/page.js')
      return end(200, 'text/javascript', fs.readFileSync(path.join(root, 'rules/page.js')));
    if (q.method === 'POST') {
      if (
        !HERE.some(h => q.headers.origin === `http://${h}`) ||
        q.headers['content-type'] !== 'application/json'
      )
        fail(403, 'Only from this page.');
      const o = await body(q);
      if (q.url === '/api/change') change(o);
      else if (q.url === '/api/undo') undo();
      else fail(404, 'not found');
    } else if (q.method !== 'GET' || q.url !== '/api/all') fail(404, 'not found');
    end(200, 'application/json', JSON.stringify({ ...(await survey()), undo: past.length }));
  } catch (e) {
    const known = typeof e.code === 'number';
    if (!known) console.error(e);
    end(known ? e.code : 500, 'application/json', JSON.stringify({ error: e.message }));
  }
});
server.on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? `Already running: open http://localhost:${PORT}` : e);
  process.exit(1);
});
server.listen(PORT, '127.0.0.1', () =>
  console.log(`What Claude is told: http://localhost:${PORT} (Ctrl+C stops it)`),
);
