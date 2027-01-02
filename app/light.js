// The page's side of the soft light: lays out the grids, runs the workers, and hands back a picture of the light for the surfaces.
import { BUDGET, lampList } from './light-core.js';
import { Book } from './light-patch.js';
import { Air, carry, guess } from './light-air.js';
const CHIP = 160000,
  MOST = 174000, // with the room for later edits; 32 rays of 4 bytes and 16 passes for each must stay under 400 MB
  CHIP_PASSES = 16; // nodes and passes when the graphics chip does the work (light-gpu.js)
const PASSES = 12,
  CHUNK = 3000,
  worker = () => new Worker(new URL('./light-worker.js', import.meta.url), { type: 'module' });
const transfer = d => [
  ...new Set(
    [...Object.values(d), ...Object.values(d.solid)].filter(ArrayBuffer.isView).map(a => a.buffer),
  ),
];
// as they go to a worker
const plain = lamps => lamps.map(({ at, r, h, rgb, dir, cone }) => ({ at, r, h, rgb, dir, cone })),
  typed = parts =>
    parts.map(p => ({
      ...p,
      pos: new Float32Array(p.pos),
      nor: new Float32Array(p.nor),
      idx: new Uint32Array(p.idx),
      weave: p.weave ? new Float32Array(p.weave) : null,
    })),
  buffersOf = parts =>
    parts.flatMap(p =>
      [p.pos, p.nor, p.idx, p.weave].filter(ArrayBuffer.isView).map(a => a.buffer),
    );
export class Light {
  /** @type {any} */
  onSay;
  /** @type {any} */
  onDropped;
  /** @type {any} */
  onAhead;
  /** @type {any} */
  evening;
  /** @type {any} */
  zone;
  constructor(onPicture, onFail) {
    this.onPicture = onPicture;
    this.onFail = onFail;
    this.chip = null;
    this.how = { why: '' };
    /* who works the light out, and how long a new time of day last took: told to Claude (report.js) */ this.want =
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
        if (m.t === 'say') return this.onSay?.(m);
        if (m.t === 'tried') {
          this.tried.get(m.id)?.(m);
          return this.tried.delete(m.id);
        }
        if (m.t === 'dropped') return this.onDropped?.();
        if (m.t === 'ahead') {
          if (m.bake === this.live && !this.waiting) this.onAhead?.(m);
          return;
        }
        if (m.t === 'again') {
          if (m.bake === this.live && this.last) this.redo(this.last);
          return;
        }
        if (m.bake === this.live && this.chip) this.got(m);
      };
      w.postMessage({ t: 'open' });
    });
    this.workers = [];
    this.sunId = 0;
    this.onces = new Map();
    this.tried = new Map();
    this.trials = 0;
    this.ready = this.full = Promise.resolve();
    this.owed = null;
    this.quiet = false; // see `restore`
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
    if (this.quiet) {
      if (!m.final || m.passes !== this.passes) return;
      this.quiet = false;
    }
    if (m.spent)
      this.how.settled = { ...m.spent, lay: this.laid, all: performance.now() - this.began };
    this.now.img = m.img;
    this.now.passes = m.passes;
    this.now.done = !!m.final;
    if (this.waiting && this.bare?.length) this.air.uncover(this.bare);
    const asked = m.sun && m.sun === this.sunId && this.asked;
    /* another time of day or a lamp: shown at once. Light that follows an edit fades in */ if (
      m.sun &&
      m.sun === this.sunId &&
      this.asked
    ) {
      this.how.sun = (performance.now() - this.asked) / 1000;
      this.asked = 0;
    }
    this.onPicture(m.img, !asked);
    if (m.passes === this.passes && m.final) {
      this.whole = true;
      if (this.live === this.want) this.done();
    }
  }
  stop() {
    for (const [, f] of this.tried || []) f({});
    this.tried?.clear();
    this.chip?.postMessage({ t: 'stop' });
    for (const w of this.workers) w.terminate();
    this.workers = [];
    this.book = null;
    for (const [, f] of this.onces) f(null);
    this.onces.clear();
  }
  clear() {
    this.stop();
    this.now = null;
    this.live = 0;
    this.want++;
    this.next = this.owed = null;
    this.quiet = false;
  } // another house
  keep() {
    if (this.quiet) return;
    this.want = this.live;
    this.bare = null;
    this.next = null;
    if (this.whole) this.done();
  } // the edit was taken back before its light was there
  // Light that was kept (keep.js) shows again, finished. To change it, for another time of day or a door, the grids must be laid out and traced again: that is owed (`later`), and done when it is needed or the user has stayed with this choice a while. Until all of it is there the kept light goes on (`quiet`)
  restore(now, sky, later) {
    const was = this.done;
    if (this.chip && this.book) this.chip.postMessage({ t: 'rest' });
    else this.stop();
    /* the chip keeps what it has: the next edit starts from there */ this.solver =
      this.next =
      this.bare =
        null;
    this.live = ++this.want;
    this.quiet = false;
    this.whole = true;
    this.asked = 0;
    this.now = now;
    this.sky = sky;
    this.owed = later;
    this.since = performance.now();
    this.ready = this.full = Promise.resolve();
    was?.();
  }
  pay() {
    const f = this.owed;
    this.owed = null;
    f?.(this.sky);
  }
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
    this.began = performance.now();
    this.laid = 0;
    const id = (this.live = ++this.want),
      was = this.done;
    this.whole = false;
    this.sky = { ...this.sky, on };
    this.ready = new Promise(r => (this.done = () => r(undefined)));
    was?.();
    if (this.book) this.book.moved(moves);
    this.chip.postMessage({ t: 'move', bake: id, moves, on, later: this.evening?.() });
    /* on: a lamp may go with its door, as in a fridge */ return true;
  }
  // doors whose other state is worth knowing (ahead.js)
  ahead(list) {
    this.chip.postMessage({ t: 'ahead', list });
  }
  get waiting() {
    return this.want !== this.live;
  }
  // parts as light-core wants them, with typed arrays, which are given away. `show` gets where each corner sits in the picture, and a first guess made from the light before the edit
  bake(parts, dir, lamps = [], on = [], show, quiet = false) {
    this.began = performance.now();
    const id = ++this.want,
      was = this.done;
    this.full = new Promise(r => (this.done = () => r(undefined)));
    if (!quiet) this.ready = this.full;
    was?.();
    this.quiet = quiet;
    this.owed = null;
    this.sky = { dir, on };
    this.next = {
      id,
      show,
      lamps: plain(lamps),
      parts,
    };
    this.lay();
  }
  lay() {
    // one at a time, and only the newest that waits
    if (this.laying || this.drafting || !this.next) return;
    const { id, show, lamps, parts, full } = (this.last = this.next);
    this.next = null;
    this.laying = true;
    this.onSay?.({ job: 'lay', text: 'laying out the light', part: 0 });
    const plan = !full && this.chip && this.book ? this.book.plan(parts, lamps) : null,
      sent = typed(plan ? plan.add.map(i => parts[i]) : parts);
    const w = (this.prep ||= new Worker(new URL('./light-prep.js', import.meta.url), {
      type: 'module',
    }));
    const end = m => {
      this.laying = false;
      this.onSay?.({ job: 'lay', text: 'laying out the light', part: 1 });
      if (m.why) {
        console.error('light:', m.why);
        if (id === this.want) this.done();
      } else if (id === this.want) {
        const turned = plan && this.book?.turn(plan, parts, m);
        if (plan && !turned) return this.redo(this.last);
        show(turned ? this.patch(id, turned, lamps) : this.start(id, m, parts, lamps));
      }
      this.lay();
    };
    w.onmessage = ({ data }) => end(data);
    w.onerror = e => {
      this.prep.terminate();
      this.prep = null;
      end({ why: e.message || 'the layout worker stopped' });
    };
    if (plan && !sent.length) return void Promise.resolve({}).then(end);
    /* only colors, or something is gone */ const more = !this.chip
      ? {}
      : plan
        ? { scale: this.book.scale }
        : { most: MOST };
    w.postMessage({ id, parts: sent, budget: this.chip ? CHIP : BUDGET, lamps, more }, [
      ...new Set(buffersOf(sent)),
    ]);
  }
  // Light for an edit that is not on show (pies.js), from a trial beside what goes on. parts, lamps, on: as for `bake`. What `lights` keeps of it, `{ big: true }` when all would have to be laid out anew, or null when something came between
  async trial(parts, lamps, on, text) {
    const { book, live, now, sky } = this,
      held = () => this.live === live && this.book === book && !this.waiting && !this.owed;
    if (!this.chip || this.solver !== this.chip || !book || !now?.done || this.laying || this.next)
      return null;
    const plan = book.plan(parts, lamps);
    if (!plan) return { big: true };
    const img = now.img.slice();
    let made = {};
    if (plan.add.length) {
      const sent = typed(plan.add.map(i => parts[i])),
        w = (this.prep ||= new Worker(new URL('./light-prep.js', import.meta.url), {
          type: 'module',
        }));
      this.drafting = true;
      made = await new Promise(f => {
        w.onmessage = ({ data }) => f(data);
        w.onerror = () => {
          this.prep.terminate();
          this.prep = null;
          f({ why: 'the layout worker stopped' });
        };
        w.postMessage(
          { id: 0, parts: sent, budget: CHIP, lamps: plain(lamps), more: { scale: book.scale } },
          [...new Set(buffersOf(sent))],
        );
      });
      this.drafting = false;
      this.lay(); /* an edit may have been waiting */
    }
    if (made.why || !held()) return null;
    const turned = book.turn(plan, parts, made);
    if (!turned) return { big: true };
    const { msg, book: next } = turned,
      id = ++this.trials,
      r = await new Promise(f => {
        this.tried.set(id, f);
        this.chip.postMessage(
          { t: 'try', id, on, text, patch: { ...msg, lamps: lampList(lamps) } },
          msg.data ? transfer(msg.data) : [],
        );
      });
    if (!r.A || !held() || this.sky !== sky) return null;
    return {
      ...next.shown(),
      now: {
        ...next.now,
        img: carry(img, r.A, r.B, now, next.now),
        passes: this.passes,
        done: true,
      },
    };
  }
  // all anew: there is no room left for a change, or the solver lost its thread
  redo(last) {
    this.laying = false;
    this.book = null;
    this.next = { ...last, id: ++this.want, full: true };
    this.lay();
  }
  // only what changed was laid out: the solver goes on with the rest (light-patch.js)
  patch(id, { book, msg }, lamps) {
    this.laid = performance.now() - this.began;
    for (const [, f] of this.onces) f(null);
    this.onces.clear();
    const { dir, on } = this.sky,
      img = guess(this.now, book.now.sig, book.now.spots, book.now, this.zone);
    this.asked = 0;
    this.live = id;
    this.whole = false;
    this.bare = null;
    this.book = book;
    this.now = { ...book.now, img, passes: 0 };
    this.solver = this.chip;
    this.passes = CHIP_PASSES;
    this.chip.postMessage(
      {
        t: 'patch',
        bake: id,
        dir,
        on,
        later: this.evening?.(),
        patch: { ...msg, lamps: lampList(lamps) },
      },
      msg.data ? transfer(msg.data) : [],
    );
    return { ...book.shown(), width: this.now.width, height: this.now.height, img };
  }
  start(id, made, parts, lamps) {
    this.how.settled = null;
    const { luv, sig, spots, data } = made;
    this.stop();
    if (this.chip && data.n) this.book = Book.of(parts, lamps, made);
    this.asked = 0;
    this.live = id;
    this.whole = false;
    const { dir, on } = this.sky,
      img = guess(this.now, sig, spots, data, this.zone),
      { P, N, px, has, box } = data;
    this.bare = null;
    this.now = { sig, spots, width: data.width, img, passes: 0 };
    for (const [k, v] of Object.entries({ P, N, px, has, box })) this.now[k] = v.slice();
    /* the workers take the others away */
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
  // the light around things, as it shows now (light-air.js)
  get air() {
    if (!this.now?.P) return null;
    if (this.around?.now !== this.now || this.around.img !== this.now.img) {
      const img = this.now.img;
      if (this.around?.now === this.now) this.around.known.clear();
      else this.around = new Air(this.now, this.zone);
      this.around.img = img;
    }
    return this.around;
  }
  // things are gone from these boxes: what they covered is lit at once, and stays so until the new light is there. true if the picture changed
  uncover(boxes) {
    this.bare = boxes;
    return !!(boxes.length && this.air?.uncover(boxes));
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
    if ((this.owed || this.quiet) && JSON.stringify(this.sky) !== JSON.stringify({ dir, on })) {
      this.sky = { dir, on };
      this.pay();
      this.quiet = false;
      this.ready = this.full;
    }
    if (this.now && this.solver) this.now.done = false;
    this.asked = this.solver && this.live && !this.waiting ? performance.now() : 0;
    this.sky = { dir, on };
    this.sunId++;
    this.solver?.postMessage({ t: 'sun', dir, on, later: this.evening?.(), id: this.sunId });
  }
  async once(dir, on = []) {
    if (this.owed || (this.quiet && this.waiting)) {
      this.pay();
      await this.full;
    }
    return !this.live || !this.solver
      ? Promise.resolve(null)
      : new Promise(r => {
          const id = ++this.sunId + 1e6;
          this.onces.set(id, r);
          this.solver.postMessage({ t: 'once', dir, on, id });
        });
  } // the light at another time, without changing the view
}
