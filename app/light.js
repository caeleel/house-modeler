// The page's side of the soft light: lays out the grids, runs the workers, and hands back a picture of the light for the surfaces.
import { BUDGET } from './light-core.js';
const CHIP = 160000,
  CHIP_PASSES = 16; // nodes and passes when the graphics chip does the work (light-gpu.js)
const PASSES = 12,
  CHUNK = 3000,
  worker = () => new Worker(new URL('./light-worker.js', import.meta.url), { type: 'module' });
const transfer = d => [
  ...new Set(
    [...Object.values(d), ...Object.values(d.solid)].filter(ArrayBuffer.isView).map(a => a.buffer),
  ),
];
export class Light {
  constructor(onPicture, onFail) {
    this.onPicture = onPicture;
    this.onFail = onFail;
    this.chip = null;
    this.how = { why: '' };
    /* who works the light out, and how long a new time of day last took: told to Claude (main.js) */ this.want =
      this.live = 0; // the newest light asked for, and the one that is showing: while a new one is laid out, the old one goes on
    this.able = new Promise(r => {
      if (!navigator.gpu || new URLSearchParams(location.search).has('nochip')) {
        this.how.why = navigator.gpu
          ? 'asked for in the address'
          : isSecureContext
            ? 'this browser has no WebGPU'
            : 'the page did not come over https';
        return r(false);
      }
      const w = new Worker(new URL('./light-gpu.js', import.meta.url), {
          type: 'module',
          name: 'light-gpu',
        }),
        end = ok => {
          if (ok) this.chip = w;
          else if (this.chip !== w) w.terminate();
          r(ok);
        },
        slow = () => {
          this.how.why = 'the graphics chip took too long to start';
          end(false);
        };
      let t = setTimeout(slow, 6000);
      w.onerror = () => {
        clearTimeout(t);
        this.chip === w ? this.fail('error in the worker') : end(false);
      }; // does this browser have it? Known before the first house is lit
      w.onmessage = ({ data: m }) => {
        if (m.t === 'found') {
          this.how.name = m.name;
          clearTimeout(t);
          t = setTimeout(slow, 60000);
          return;
        }
        if (m.t === 'open') {
          clearTimeout(t);
          if (!m.ok) this.how.why = m.why || 'no graphics chip found';
          return end(m.ok);
        }
        if (m.t === 'fail') return this.fail(m.why);
        if (m.bake === this.live && this.chip) this.got(m);
      };
      w.postMessage({ t: 'open' });
    });
    this.workers = [];
    this.sunId = 0;
    this.onces = new Map();
    this.ready = Promise.resolve();
  }
  fail(why) {
    if (!this.chip) return;
    this.how.why = `the graphics chip gave up: ${why}`;
    console.warn('light on the processor from here on:', why);
    this.chip.terminate();
    this.chip = null;
    this.stop();
    this.onFail?.();
  } // the page then lights the house again, with fewer nodes
  got(m) {
    if (m.once) {
      this.onces.get(m.once)?.(m.img);
      return this.onces.delete(m.once);
    }
    this.now.img = m.img;
    this.now.passes = m.passes;
    if (m.sun && m.sun === this.sunId && this.asked) {
      this.how.sun = (performance.now() - this.asked) / 1000;
      this.asked = 0;
    }
    this.onPicture(m.img);
    if (m.passes === this.passes && m.final) {
      this.whole = true;
      if (this.live === this.want) this.done();
    }
  }
  stop() {
    this.chip?.postMessage({ t: 'stop' });
    for (const w of this.workers) w.terminate();
    this.workers = [];
    for (const [, f] of this.onces) f(null);
    this.onces.clear();
  }
  clear() {
    this.stop();
    this.now = null;
    this.live = 0;
    this.want++;
    this.next = null;
  } // another house
  keep() {
    this.want = this.live;
    this.next = null;
    if (this.whole) this.done();
  } // the edit was taken back before its light was there
  // only doors have moved since the grids were laid out: the chip moves their pieces and traces again just the rays that pass there. false = that cannot be done now, and all has to be laid out anew
  move(moves, on) {
    if (
      !this.chip ||
      this.solver !== this.chip ||
      !this.now ||
      this.waiting ||
      this.laying ||
      this.next
    )
      return false;
    const id = (this.live = ++this.want),
      was = this.done;
    this.whole = false;
    this.sky = { ...this.sky, on };
    this.ready = new Promise(r => (this.done = r));
    was?.();
    this.chip.postMessage({ t: 'move', bake: id, moves, on, later: this.evening?.() });
    /* on: a lamp may go with its door, as in a fridge */ return true;
  }
  get waiting() {
    return this.want !== this.live;
  }
  // parts as light-core wants them, with typed arrays, which are given away. `show` gets where each corner sits in the picture, and a first guess made from the light before the edit
  bake(parts, dir, lamps = [], on = [], show) {
    const id = ++this.want,
      was = this.done;
    this.ready = new Promise(r => (this.done = r));
    was?.();
    this.sky = { dir, on };
    this.next = {
      id,
      show,
      lamps: lamps.map(({ at, r, h, rgb, dir, cone }) => ({ at, r, h, rgb, dir, cone })),
      parts,
    };
    this.lay();
  }
  lay() {
    // one at a time, and only the newest that waits
    if (this.laying || !this.next) return;
    const { id, show, lamps, parts } = this.next;
    this.next = null;
    this.laying = true;
    const w = (this.prep ||= new Worker(new URL('./light-prep.js', import.meta.url), {
      type: 'module',
    }));
    const end = m => {
      this.laying = false;
      if (m.why) {
        console.error('light:', m.why);
        if (id === this.want) this.done();
      } else if (id === this.want) show(this.start(id, m));
      this.lay();
    };
    w.onmessage = ({ data }) => end(data);
    w.onerror = e => {
      this.prep.terminate();
      this.prep = null;
      end({ why: e.message || 'the layout worker stopped' });
    };
    w.postMessage({ id, parts, budget: this.chip ? CHIP : BUDGET, lamps }, [
      ...new Set(
        parts.flatMap(p =>
          [p.pos, p.nor, p.idx, p.weave].filter(ArrayBuffer.isView).map(a => a.buffer),
        ),
      ),
    ]);
  }
  start(id, { luv, sig, spots, data }) {
    this.stop();
    this.asked = 0;
    this.live = id;
    this.whole = false;
    const { dir, on } = this.sky,
      img = this.seed(sig, spots, data);
    this.now = { sig, spots, width: data.width, img, passes: 0 };
    if (!data.n) {
      this.whole = true;
      this.done();
      return { luv, width: data.width, height: Math.max(1, data.height), img };
    }
    const size = { width: data.width, height: data.height };
    if (this.chip) {
      this.solver = this.chip;
      this.chip.postMessage(
        {
          t: 'solve',
          data,
          dir,
          on,
          later: this.evening?.(),
          passes: (this.passes = CHIP_PASSES),
          bake: id,
        },
        transfer(data),
      );
      return { luv, ...size, img };
    }
    this.passes = PASSES;
    const S = (this.solver = worker()),
      n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 2)),
      jobs = [];
    let pass = 0,
      left = 0,
      bad = null;
    const idle = [];
    this.workers = [S];
    S.postMessage({ t: 'solve', data, dir, on });
    S.postMessage({ t: 'sun', dir, on, id: this.sunId });
    const plan = p => {
        for (let i = 0; i < data.n; i += CHUNK) {
          jobs.push({ t: 'job', pass: p, from: i, to: Math.min(data.n, i + CHUNK) });
          left++;
        }
      },
      go = () => {
        while (idle.length && jobs.length) idle.pop().postMessage(jobs.shift());
      };
    plan(0);
    S.onmessage = ({ data: m }) => {
      if (m.t === 'bad') {
        bad = m.bad;
        for (const w of tr) w.postMessage({ t: 'skip', bad, spot: m.spot });
        for (pass = 1; pass < PASSES; pass++) plan(pass);
        return go();
      }
      this.got(m);
    };
    const tr = Array.from({ length: n }, () => {
      const w = worker();
      w.onmessage = ({ data: m }) => {
        if (m.t === 'done') {
          left--;
          S.postMessage(
            { t: 'rays', pass: m.pass, from: m.from, out: m.out, bad: m.bad, spot: m.spot },
            [m.out.buffer, m.bad.buffer],
          );
        }
        idle.push(w);
        go();
        if (!left && bad) {
          for (const q of tr) q.terminate();
          this.workers = [S];
        }
      };
      w.postMessage({ t: 'trace', data });
      this.workers.push(w);
      return w;
    });
    return { luv, width: data.width, height: data.height, img };
  }
  seed(sig, spots, data) {
    // the first guess, from the light before: a surface that did not change keeps its light, one with a finer or coarser grid has it stretched over
    const o = this.now,
      img = new Uint16Array(data.width * Math.max(1, data.height) * 4);
    for (let i = 0; i < img.length; i += 4) {
      img[i] = img[i + 1] = img[i + 2] = 0x3555;
      img[i + 3] = 0x3c00;
    }
    if (!o) return img;
    const half = h => {
        const e = (h >> 10) & 31,
          f = h & 1023;
        return e ? 2 ** (e - 15) * (1 + f / 1024) : f / 2 ** 24;
      },
      same = new Map(),
      kin = new Map(),
      put = (map, k, v) => {
        const l = map.get(k);
        if (l) l.push(v);
        else map.set(k, [v]);
      },
      add = (k, v) => put(kin, k, v),
      nth = new Map(); // surfaces can share a name (a sill and the hidden edge under it): those are told apart by their order
    o.sig.forEach((s, i) => {
      const [k, b, N] = s.split('|'),
        a = o.spots[i];
      put(same, `${k}|${b}|${N}`, a);
      add(k, a);
      add(`${k}|${N}`, a);
    });
    // one that moved or changed shape gets one shade: the middle one of what its piece had, leaving out what lay in the dark, such as the inside of a door that was shut
    const shades = new Map(),
      shade = key => {
        if (shades.has(key)) return shades.get(key);
        let best = null;
        const l = (kin.get(key) || []).map(a => {
            const j = ((a[1] + (a[3] >> 1)) * o.width + a[0] + (a[2] >> 1)) * 4;
            return {
              j,
              l: half(o.img[j]) * 0.21 + half(o.img[j + 1]) * 0.72 + half(o.img[j + 2]) * 0.07,
              n: a[2] * a[3],
            };
          }),
          top = Math.max(0, ...l.map(q => q.l)),
          lit = l.filter(q => q.l > top * 0.12);
        if (lit.length) {
          const n = lit.reduce((s, q) => s + q.n, 0),
            mid = lit.reduce((s, q) => s + Math.log(q.l) * q.n, 0) / n;
          best = lit.reduce((p, q) =>
            Math.abs(Math.log(p.l) - mid) <= Math.abs(Math.log(q.l) - mid) ? p : q,
          ).j;
        }
        shades.set(key, best);
        return best;
      };
    sig.forEach((s, i) => {
      const [k, b, N] = s.split('|'),
        [X, Y, W, H] = spots[i],
        name = `${k}|${b}|${N}`,
        twin = nth.get(name) || 0,
        l = same.get(name),
        a = l?.[Math.min(twin, l.length - 1)],
        j = a ? 0 : (shade(`${k}|${N}`) ?? shade(k));
      nth.set(name, twin + 1);
      if (j === null) return;
      for (let y = 0; y < H; y++) {
        const to = ((Y + y) * data.width + X) * 4;
        if (a && a[2] === W && a[3] === H) {
          const from = ((a[1] + y) * o.width + a[0]) * 4;
          img.set(o.img.subarray(from, from + W * 4), to);
          continue;
        }
        for (let x = 0; x < W; x++) {
          const q = a
            ? ((a[1] + Math.round((y / Math.max(1, H - 1)) * (a[3] - 1))) * o.width +
                a[0] +
                Math.round((x / Math.max(1, W - 1)) * (a[2] - 1))) *
              4
            : j;
          for (let c = 0; c < 4; c++) img[to + x * 4 + c] = o.img[q + c];
        }
      }
    });
    return img;
  }
  async settled(ms = 15000) {
    const end = performance.now() + ms;
    let r;
    do {
      r = this.ready;
      await Promise.race([
        r,
        new Promise(f => setTimeout(f, Math.max(0, end - performance.now()))),
      ]);
    } while (r !== this.ready && performance.now() < end);
  } // an edit meanwhile starts a new wait
  sun(dir, on = []) {
    this.asked = this.solver && this.live && !this.waiting ? performance.now() : 0;
    this.sky = { dir, on };
    this.sunId++;
    this.solver?.postMessage({ t: 'sun', dir, on, later: this.evening?.(), id: this.sunId });
  }
  once(dir, on = []) {
    return !this.live
      ? Promise.resolve(null)
      : new Promise(r => {
          const id = ++this.sunId + 1e6;
          this.onces.set(id, r);
          this.solver.postMessage({ t: 'once', dir, on, id });
        });
  } // the light at another time, without changing the view
}
