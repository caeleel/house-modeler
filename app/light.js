// The page's side of the soft light: lays out the grids, runs the workers, and hands back a picture of the light for the surfaces.
import { prepare } from './light-core.js';
const PASSES = 12, CHUNK = 3000, worker = () => new Worker(new URL('./light-worker.js', import.meta.url), { type: 'module' });
export class Light {
  constructor(onPicture) { this.onPicture = onPicture; this.workers = []; this.old = null; this.sunId = 0; this.waits = []; this.onces = new Map(); this.ready = Promise.resolve(); }
  stop() { for (const w of this.workers) w.terminate(); this.workers = []; this.done?.(); for (const [, f] of this.onces) f(null); this.onces.clear(); }
  // parts as light-core wants them. Returns where each corner sits in the picture, and a first guess made from the light before the edit
  bake(parts, dir, lamps = [], on = []) {
    this.stop(); const { luv, sig, spots, data } = prepare(parts, undefined, lamps), img = this.seed(sig, spots, data); this.now = { sig, spots, width: data.width, img, passes: 0 }; this.ready = new Promise(r => this.done = r); if (!data.n) { this.done(); return { luv, width: data.width, height: Math.max(1, data.height), img }; }
    const S = this.solver = worker(), n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 2)), jobs = []; let pass = 0, left = 0, bad = null; const idle = []; this.workers = [S]; S.postMessage({ t: 'solve', data, dir, on }); S.postMessage({ t: 'sun', dir, on, id: this.sunId });
    const plan = p => { for (let i = 0; i < data.n; i += CHUNK) { jobs.push({ t: 'job', pass: p, from: i, to: Math.min(data.n, i + CHUNK) }); left++; } }, go = () => { while (idle.length && jobs.length) idle.pop().postMessage(jobs.shift()); }; plan(0);
    S.onmessage = ({ data: m }) => { if (m.t === 'bad') { bad = m.bad; for (const w of tr) w.postMessage({ t: 'skip', bad, spot: m.spot }); for (pass = 1; pass < PASSES; pass++) plan(pass); return go(); }
      if (m.once) { this.onces.get(m.once)?.(m.img); return this.onces.delete(m.once); } this.now.img = m.img; this.now.passes = m.passes; this.onPicture(m.img); if (m.passes === PASSES && m.final) this.done(); };
    const tr = Array.from({ length: n }, () => { const w = worker(); w.onmessage = ({ data: m }) => { if (m.t === 'done') { left--; S.postMessage({ t: 'rays', pass: m.pass, from: m.from, out: m.out, bad: m.bad, spot: m.spot }, [m.out.buffer, m.bad.buffer]); } idle.push(w); go(); if (!left && bad) { for (const q of tr) q.terminate(); this.workers = [S]; } }; w.postMessage({ t: 'trace', data }); this.workers.push(w); return w; });
    return { luv, width: data.width, height: data.height, img };
  }
  seed(sig, spots, data) { // surfaces that did not change keep their light while the new one is worked out
    const was = new Map(), size = new Map(); this.now?.sig.forEach((s, i) => { const [k, , N] = s.split('|'), a = this.now.spots[i]; for (const q of [k, k + N]) if (a[2] * a[3] > (size.get(q) || 0)) { size.set(q, a[2] * a[3]); was.set(q, a); } });
    const img = new Uint16Array(data.width * Math.max(1, data.height) * 4), o = this.now, at = o && new Map(o.sig.map((s, i) => [s, o.spots[i]])); for (let i = 0; i < img.length; i += 4) { img[i] = img[i + 1] = img[i + 2] = 0x3555; img[i + 3] = 0x3c00; } if (o) sig.forEach((s, i) => { const a = at.get(s), b = spots[i]; if (a) for (let y = 0; y < b[3]; y++) img.set(o.img.subarray(((a[1] + y) * o.width + a[0]) * 4, ((a[1] + y) * o.width + a[0] + a[2]) * 4), ((b[1] + y) * data.width + b[0]) * 4);
      else { const [k, , N] = s.split('|'), a = was.get(k + N) || was.get(k); if (a) { const j = ((a[1] + (a[3] >> 1)) * o.width + a[0] + (a[2] >> 1)) * 4, c = o.img.slice(j, j + 4); for (let y = 0; y < b[3]; y++) for (let x = 0; x < b[2]; x++) img.set(c, ((b[1] + y) * data.width + b[0] + x) * 4); } } }); return img; // one that moved or changed shape starts with the light from the middle of what it was, or it would flash pale
  }
  async settled(ms = 15000) { const end = performance.now() + ms; let r; do { r = this.ready; await Promise.race([r, new Promise(f => setTimeout(f, Math.max(0, end - performance.now())))]); } while (r !== this.ready && performance.now() < end); } // an edit meanwhile starts a new wait
  sun(dir, on = []) { this.sunId++; this.solver?.postMessage({ t: 'sun', dir, on, id: this.sunId }); }
  once(dir, on = []) { return new Promise(r => { const id = ++this.sunId + 1e6; this.onces.set(id, r); this.solver.postMessage({ t: 'once', dir, on, id }); }); } // the light at another time, without changing the view
}
