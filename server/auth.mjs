// Who may use the viewer. This computer itself always; anyone else, as through ngrok, only with the password set by `npm run password`. Without one, only this computer.
// Kept in .viewer/password.json (not in git, never served): not the password, only a salted scrypt key made from it. Signing in gives a signed cookie, so a restart signs nobody out and a new password signs everybody out.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { promisify } from 'util';
import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'crypto';
const file = path.join(
    path.dirname(path.dirname(fileURLToPath(import.meta.url))),
    '.viewer/password.json',
  ),
  DAYS = 30,
  NAME = 'viewer',
  slow = promisify(scrypt),
  keyOf = (word, salt) => slow(word.normalize(), Buffer.from(salt, 'hex'), 32);
const saved = () => {
  try {
    const o = JSON.parse(fs.readFileSync(file, 'utf8'));
    return /^[0-9a-f]{64}$/.test(o.key) && /^[0-9a-f]{32}$/.test(o.salt) ? o : null;
  } catch {
    return null;
  }
};
const sign = (o, until) =>
    createHmac('sha256', Buffer.from(o.key, 'hex')).update(`viewer ${until}`).digest('hex'),
  same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
export async function setPassword(word) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (word === null) return fs.rmSync(file, { force: true });
  const salt = randomBytes(16).toString('hex'),
    t = `${file}.tmp`;
  fs.writeFileSync(t, JSON.stringify({ salt, key: (await keyOf(word, salt)).toString('hex') }), {
    mode: 0o600,
  });
  fs.renameSync(t, file);
}
export const hasPassword = () => !!saved();

const tries = new Map();
setInterval(() => tries.clear(), 60000).unref(); // wrong passwords in this minute, by address and all together
const HEAD = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'x-frame-options': 'DENY',
  'referrer-policy': 'same-origin',
};
const form = bad =>
  `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>House modeler</title><style>body{margin:0;min-height:100vh;display:grid;place-content:center;background:#f1f2ef;color:#1f2422;font:15px/1.45 system-ui,sans-serif}form{display:grid;gap:10px;width:min(280px,80vw)}label{font-size:18px;font-weight:600}input,button{font:inherit;padding:9px 12px;border-radius:8px;border:1px solid #cfd4cf;box-sizing:border-box;width:100%}button{background:#1f2422;color:#fff;cursor:pointer}p{margin:0;color:#a33}</style><form method="post" action="/login"><label for="p">Password</label><input id="p" name="password" type="password" autocomplete="current-password" required autofocus><button>Open</button>${bad ? `<p role="alert">${bad}</p>` : ''}</form></html>`;
const names = port => [`localhost:${port}`, `127.0.0.1:${port}`],
  bare = o => o.replace(/^https?:\/\//, ''),
  // a tunnel or proxy adds x-forwarded headers, also when it passes itself off as localhost: such a request is never taken for one from this computer
  near = (H, port) =>
    names(port).includes(H.host) &&
    !Object.keys(H).some(k => k === 'forwarded' || k.startsWith('x-forwarded'));
// The terminal (terminal.mjs) gives whoever has it this whole computer, so the password does not open it: only the viewer's own page, on this computer. Browsers let any site open a socket to localhost, hence the origin
export const ownPage = (q, port) =>
  near(q.headers, port) && !!q.headers.origin && names(port).includes(bare(q.headers.origin));
// true: go on; false: it has been answered here
export async function admit(q, r, port) {
  const H = q.headers,
    here = names(port),
    end = (code, text, head = {}) => {
      r.writeHead(code, {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-store',
        ...head,
      });
      r.end(text);
      return false;
    },
    no = (code, error) =>
      end(code, JSON.stringify({ error }), { 'content-type': 'application/json' });
  const local = near(H, port);
  q.here = local;
  if (local) return !H.origin || here.includes(bare(H.origin)) || no(403, 'forbidden');
  const o = saved();
  if (!o)
    return end(
      403,
      'This viewer only answers on its own computer. To open it from elsewhere, set a password there: npm run password',
    );
  if (H.origin && ![H.host, H['x-forwarded-host']].includes(bare(H.origin)))
    return no(403, 'forbidden'); // pages of other sites
  const p = q.url.split('?')[0],
    got = (H.cookie || '').match(/(?:^|;\s*)viewer=(\d{1,16})\.([0-9a-f]{64})(?:;|$)/);
  if (q.method === 'POST' && p === '/login') {
    const from = (H['x-forwarded-for'] || q.socket.remoteAddress || '').split(',').pop().trim(),
      n = k => tries.get(k) || 0;
    if (n(from) >= 10 || n('all') >= 60)
      return end(429, form('Too many wrong passwords. Wait a minute.'), HEAD);
    let b = '';
    for await (const c of q) {
      b += c;
      if (b.length > 2000) return end(413, 'too long');
    }
    for (const k of [from, 'all']) tries.set(k, n(k) + 1);
    /* counted before the slow check, so many at once do not slip through */ const word =
        new URLSearchParams(b).get('password') || '',
      key = (await keyOf(word, o.salt)).toString('hex');
    if (!same(key, o.key)) return end(401, form('That is not the password.'), HEAD);
    for (const k of [from, 'all']) tries.set(k, Math.max(0, n(k) - 1));
    const until = Date.now() + DAYS * 864e5;
    return end(303, '', {
      location: '/',
      'set-cookie': `${NAME}=${until}.${sign(o, until)}; Path=/; Max-Age=${DAYS * 86400}; HttpOnly; SameSite=Lax${/https/.test(H['x-forwarded-proto'] || '') ? '; Secure' : ''}`,
    });
  }
  if (got && +got[1] > Date.now() && same(got[2], sign(o, got[1]))) return true;
  return q.method === 'GET' && p === '/'
    ? end(401, form(), HEAD)
    : no(401, 'Sign in first: open the start page again.');
}
