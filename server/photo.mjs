// Runs the photo renderer (render/bin/photo, built by `npm run setup:photo`) and passes messages to it, one at a time. It is closed after a few idle minutes to free its memory.
import { spawn } from 'child_process'; import fs from 'fs'; import path from 'path';
export function photoStudio(root) {
  const exe = path.join(root, 'render/bin/photo'), src = path.join(root, 'render/trace.metal'), bad = (m, code) => Object.assign(new Error(m), { code }); let p = null, scene = null, line = Promise.resolve(), idle, wait = null;
  const stop = () => { p?.kill(); p = null; scene = null; };
  function start() {
    if (p) return; if (!fs.existsSync(exe)) throw bad('Photo quality is not set up on this computer. Ask Claude to run: npm run setup:photo', 501); const c = p = spawn(exe, [src], { stdio: ['pipe', 'pipe', 'pipe'] }); let got = [], n = 0, err = '';
    c.stderr.on('data', d => err = (err + d).slice(-500)); c.stdin.on('error', () => {}); const gone = () => { if (p === c) { p = null; scene = null; } wait?.rej(bad(`The photo renderer stopped. ${err}`, 500)); wait = null; }; c.on('exit', gone); c.on('error', gone);
    c.stdout.on('data', d => { got.push(d); n += d.length; if (n < 8) return; let b = got.length > 1 ? Buffer.concat(got) : got[0]; got = [b]; const a = b.readUInt32LE(0), z = b.readUInt32LE(4); if (n < 8 + a + z) return; got = []; n = 0; const j = JSON.parse(b.subarray(8, 8 + a)); const w = wait; wait = null; j.error ? w?.rej(bad(j.error, 422)) : w?.res([j, b.subarray(8 + a, 8 + a + z)]); });
  }
  const ask = (j, bin) => { const r = line.then(() => new Promise((res, rej) => { clearTimeout(idle); try { start(); } catch (e) { return rej(e); } if (j.scene === undefined && !j.light?.w && j.id !== scene) return rej(bad('scene is gone', 410)); wait = { res, rej }; const t = Buffer.from(JSON.stringify(j)), h = Buffer.alloc(8); h.writeUInt32LE(t.length, 0); h.writeUInt32LE(bin?.length || 0, 4); p.stdin.write(h); p.stdin.write(t); if (bin) p.stdin.write(bin); })).finally(() => { clearTimeout(idle); idle = setTimeout(stop, 240000); idle.unref(); }); line = r.catch(() => {}); return r; };
  return { ready: () => fs.existsSync(exe), stop, light: async (head, bin) => (await ask({ light: head }, bin))[0], async load(head, bin) { scene = null; const [r] = await ask({ scene: head }, bin); scene = head.id; return r; }, view: ({ scene: id, ...v }) => ask({ ...v, id }) };
}
