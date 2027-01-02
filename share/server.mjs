// The server inside a bundle: hands out the page after a password, and passes what the host does on to the guests. It keeps everything in memory and writes nothing.
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import zlib from 'zlib';
import { createHmac, scryptSync, timingSafeEqual } from 'crypto';
import { WebSocketServer } from 'ws';
const PORT = +(process.env.PORT || 8080),
  BIND = process.env.BIND || '0.0.0.0',
  pub = path.join(__dirname, 'public');
const TYPE = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};
const HEAD = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-robots-tag': 'noindex',
  'content-security-policy':
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; connect-src 'self' ws: wss: blob:; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
};

// asks in the terminal without showing what is typed
const ask = text =>
  new Promise(r => {
    const i = process.stdin;
    let s = '';
    process.stdout.write(text);
    i.setRawMode(true);
    i.resume();
    i.setEncoding('utf8');
    const on = d => {
      for (const c of d) {
        if (c === '\u0003') {
          process.stdout.write('\n');
          process.exit(130);
        }
        if (c === '\r' || c === '\n') {
          i.off('data', on);
          i.setRawMode(false);
          i.pause();
          process.stdout.write('\n');
          return r(s);
        }
        if (c === '\u007f' || c === '\b') s = s.slice(0, -1);
        else if (c >= ' ') s += c;
      }
    };
    i.on('data', on);
  });

async function main() {
  let word = process.env.PASSWORD || '',
    boss = process.env.HOST_PASSWORD || '';
  if (!word) {
    if (!process.stdin.isTTY) {
      console.error('Set PASSWORD (and HOST_PASSWORD, if the host has another one).');
      process.exit(1);
    }
    while (!word) word = await ask('Password for guests: ');
    boss ||= await ask('Password for the host (Enter = the same): ');
  }
  boss ||= word;
  // who has given which password is in a signed cookie, so a restart with the same passwords lets everyone back in
  const key = w => scryptSync(w, 'house bundle', 32),
    sign = (w, role) => createHmac('sha256', key(w)).update(role).digest('hex'),
    pass = { guest: sign(word, 'guest'), host: sign(boss, 'host') },
    same = (a, b) =>
      typeof a === 'string' &&
      a.length === b.length &&
      timingSafeEqual(Buffer.from(a), Buffer.from(b));
  const cookies = q =>
      Object.fromEntries(
        (q.headers.cookie || '')
          .split(';')
          .map(c => c.trim().split('='))
          .filter(c => c.length === 2 && /^[\x21-\x7e]*$/.test(c[1])),
      ),
    may = (q, role) => {
      const c = cookies(q);
      return same(c.host, pass.host) || (role === 'guest' && same(c.guest, pass.guest));
    };
  const tries = new Map();
  setInterval(() => tries.clear(), 60000).unref(); // wrong passwords per address and minute

  const files = new Map();
  for (const f of fs.readdirSync(pub, { recursive: true })) {
    const full = path.join(pub, f),
      type = TYPE[path.extname(f).toLowerCase()];
    if (!type || !fs.statSync(full).isFile()) continue;
    const body = fs.readFileSync(full),
      text = /^text/.test(type);
    files.set('/' + f.split(path.sep).join('/'), {
      type,
      body,
      gz: text ? zlib.gzipSync(body) : null,
      tag: `"${createHmac('sha256', 'tag').update(body).digest('hex').slice(0, 20)}"`,
    });
  }
  const login = (role, bad) =>
    `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Password</title><style>body{margin:0;min-height:100vh;display:grid;place-content:center;background:#f1f2ef;color:#1f2422;font:15px/1.45 system-ui,sans-serif}form{display:grid;gap:10px;width:min(280px,80vw)}label{font-size:18px;font-weight:600}input,button{font:inherit;padding:9px 12px;border-radius:8px;border:1px solid #cfd4cf;box-sizing:border-box;width:100%}button{background:#2f4a3c;color:#fff;border:0;cursor:pointer}p{margin:0;color:#b01818}</style><form method="post" action="/login${role === 'host' ? '?host' : ''}"><label for="w">${role === 'host' ? 'Password for the host' : 'Password'}</label><input id="w" name="password" type="password" autocomplete="current-password" autofocus required>${bad ? `<p role="alert">${bad}</p>` : ''}<button>Enter</button></form></html>`;
  const server = http.createServer(async (q, r) => {
    try {
      const u = new URL(q.url, 'http://x'),
        send = (code, type, body, more) => {
          r.writeHead(code, {
            ...HEAD,
            'content-type': type,
            'content-length': Buffer.byteLength(body),
            'cache-control': 'no-store',
            ...more,
          });
          r.end(q.method === 'HEAD' ? undefined : body);
        },
        page = (code, body) => send(code, TYPE['.html'], body);
      let p;
      try {
        p = decodeURIComponent(u.pathname);
      } catch {
        return send(400, 'text/plain', 'bad address');
      }
      if (p === '/login' && q.method === 'POST') {
        const role = u.searchParams.has('host') ? 'host' : 'guest',
          from = q.socket.remoteAddress;
        let b = '';
        for await (const c of q) {
          b += c;
          if (b.length > 2000) return send(413, 'text/plain', 'too long');
        }
        if ((tries.get(from) || 0) >= 20)
          return page(429, login(role, 'Too many wrong passwords. Wait a minute.'));
        const w = new URLSearchParams(b).get('password') || '',
          as = same(sign(w, 'host'), pass.host)
            ? 'host'
            : role === 'guest' && same(sign(w, 'guest'), pass.guest)
              ? 'guest'
              : null;
        if (!as) {
          tries.set(from, (tries.get(from) || 0) + 1);
          await new Promise(f => setTimeout(f, 600));
          return page(401, login(role, 'That is not the password.'));
        }
        r.writeHead(303, {
          ...HEAD,
          location: role === 'host' ? '/host' : '/',
          'set-cookie': `${as}=${pass[as]}; Path=/; HttpOnly; SameSite=Lax${/https/.test(q.headers['x-forwarded-proto'] || '') ? '; Secure' : ''}`,
        });
        return r.end();
      }
      if (q.method !== 'GET' && q.method !== 'HEAD') return send(405, 'text/plain', 'not allowed');
      if (p === '/me')
        return may(q, u.searchParams.has('host') ? 'host' : 'guest')
          ? send(200, 'text/plain', 'ok')
          : send(401, 'text/plain', 'password');
      const role = /^\/host\/?$/.test(p) ? 'host' : 'guest',
        main = role === 'host' || p === '/';
      if (!may(q, role)) return main ? page(401, login(role)) : send(401, 'text/plain', 'password');
      const f = files.get(main ? '/index.html' : p);
      if (!f) return send(404, 'text/plain', 'not found');
      const more = { 'cache-control': 'private, no-cache', etag: f.tag, vary: 'accept-encoding' };
      if (q.headers['if-none-match']?.includes(f.tag)) {
        r.writeHead(304, { ...HEAD, ...more });
        return r.end();
      }
      const gz = f.gz && /\bgzip\b/.test(q.headers['accept-encoding'] || '');
      send(200, f.type, gz ? f.gz : f.body, gz ? { ...more, 'content-encoding': 'gzip' } : more);
    } catch (e) {
      if (!q.destroyed) console.error(e.message);
      if (!r.headersSent) r.writeHead(500);
      r.end();
    }
  });

  // ---------- one host, any number of guests
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2e6 }),
    guests = new Set();
  let host = null,
    seat = null,
    state = null;
  const to = (w, m) => {
      if (w.readyState === 1) w.send(typeof m === 'string' ? m : JSON.stringify(m));
    },
    all = m => {
      const s = JSON.stringify(m);
      for (const g of guests) to(g, s);
    },
    count = () => host && to(host, { t: 'guests', n: guests.size });
  server.on('upgrade', (q, socket, head) => {
    const no = code => {
      socket.write(`HTTP/1.1 ${code}\r\nConnection: close\r\n\r\n`);
      socket.destroy();
    };
    let u, origin;
    try {
      u = new URL(q.url, 'http://x');
      origin = new URL(q.headers.origin).host;
    } catch {
      return no('400 Bad Request');
    }
    const asHost = u.pathname === '/ws/host';
    if (!asHost && u.pathname !== '/ws') return no('404 Not Found');
    if (origin !== (q.headers['x-forwarded-host'] || q.headers.host)) return no('403 Forbidden');
    if (!may(q, asHost ? 'host' : 'guest')) return no('401 Unauthorized');
    wss.handleUpgrade(q, socket, head, w => {
      w.alive = true;
      w.on('pong', () => (w.alive = true));
      w.on('error', () => {});
      asHost ? takeSeat(w, u.searchParams.get('id')) : join(w);
    });
  });
  function join(w) {
    guests.add(w);
    to(w, { t: 'hello', on: !!host, state });
    count();
    w.on('close', () => {
      guests.delete(w);
      count();
    });
  }
  function takeSeat(w, id) {
    // first come, first served; the same tab gets it back
    if (host && (!id || id !== seat)) {
      to(w, { t: 'full' });
      return w.close();
    }
    if (host) {
      const old = host;
      host = null;
      to(old, { t: 'moved' });
      old.close();
    }
    host = w;
    seat = id;
    to(w, { t: 'hello', on: true });
    all({ t: 'host', on: true });
    count();
    w.on('message', d => {
      if (host !== w) return;
      let m;
      try {
        m = JSON.parse(d);
      } catch {
        return;
      }
      if (m?.t !== 'state' || !m.s || typeof m.s !== 'object' || Array.isArray(m.s)) return;
      state = { ...state, ...m.s };
      const s = JSON.stringify({ t: 'state', s: m.s });
      for (const g of guests)
        if (g.bufferedAmount > 1e6) g.behind = true;
        else if (g.behind) {
          g.behind = false;
          to(g, { t: 'state', s: state });
        } else to(g, s);
    }); // a guest on a slow line skips steps and then gets everything at once
    w.on('close', () => {
      if (host !== w) return;
      host = seat = state = null;
      all({ t: 'host', on: false });
    });
  }
  setInterval(() => {
    for (const w of wss.clients) {
      if (!w.alive) {
        w.terminate();
        continue;
      }
      w.alive = false;
      w.ping();
    }
  }, 10000); // lets go of a host whose computer went to sleep

  server.on('error', e => {
    console.error(
      e.code === 'EADDRINUSE'
        ? `Port ${PORT} is in use. Pick another: PORT=8081 node server.cjs`
        : e.message,
    );
    process.exit(1);
  });
  server.listen(PORT, BIND, () => {
    const near =
      BIND === '0.0.0.0'
        ? Object.values(os.networkInterfaces())
            .flat()
            .filter(n => n.family === 'IPv4' && !n.internal)
            .map(n => n.address)
        : [];
    console.log(
      `\nOn this computer:  http://localhost:${PORT}        host: http://localhost:${PORT}/host`,
    );
    for (const a of near)
      console.log(
        `On this network:   http://${a}:${PORT}   (slower loading: the fast light needs https)`,
      );
    console.log('Stop it with Ctrl+C.');
  });
}
main();
