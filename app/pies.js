// Choices that are prepared beforehand, for showing them to somebody (user): each alternative has a pie to click. In quiet moments the house is built with every alternative whose pie is on, each in place of the one showing, and its light is tried out (`trial` in light.js). Both are kept where flipping back looks for them (keep.js), so the switch finds them there; the exact light follows in the background as it does then.
const PAUSE = 1500, // ms without the user doing anything: building the house holds up the page for a moment
  MOST = 8; // pies, for the sake of memory
export class Pies {
  /** @type {any} */
  store;
  /** @type {any} */
  say;
  /** @type {any} */
  scene;
  /** @type {any} */
  model;
  /** @type {any} */
  room;
  /** @type {any} */
  stamp;
  /** @type {any} */
  idle;
  /** @type {any} */
  log;
  /** @type {any} */
  build;
  /** @type {any} */
  choices;
  // on: { scene(), stamp() -> what the house is built with, choices(), model(), store, build(choices) -> model, idle() -> ms since the user did something, say }
  constructor(on) {
    Object.assign(this, on);
    this.state = new Map(); // `option|alternative` -> { part, big }
    this.token = '';
    this.seen = new Map(); // state of the house -> pie -> the light it needs: { h, sky, big }. Coming back to one, what is still kept is ready at once
    this.busy = null;
    setInterval(() => this.tick(), 400);
  }
  get list() {
    return this.store.get('pies') || [];
  }
  isOn(o, v) {
    return this.list.includes(`${o.id}|${v.name}`);
  }
  // false when there are too many
  toggle(o, v) {
    const k = `${o.id}|${v.name}`,
      l = this.list;
    if (!l.includes(k) && l.length >= MOST) return false;
    this.store.set('pies', l.includes(k) ? l.filter(x => x !== k) : [...l, k]);
    this.state.delete(k);
    this.paint(k);
    return true;
  }
  // the pie at the end of an alternative's row
  button(o, v) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pie';
    b.dataset.pie = `${o.id}|${v.name}`;
    b.setAttribute('role', 'switch');
    b.setAttribute('aria-label', `Prepare "${v.label}" beforehand`);
    b.innerHTML =
      '<svg viewBox="0 0 20 20" aria-hidden="true"><circle class="tin" cx="10" cy="10" r="8"/><circle class="fill" cx="10" cy="10" r="3.75" pathLength="1"/><path d="M10 2.5v15M3.5 6.25l13 7.5M16.5 6.25l-13 7.5"/></svg>';
    b.onclick = () => {
      if (!this.toggle(o, v)) this.say(`At most ${MOST} choices can be prepared at a time.`);
    };
    this.dress(b);
    return b;
  }
  dress(b) {
    const k = b.dataset.pie,
      on = this.list.includes(k),
      s = this.state.get(k),
      part = on ? s?.part || 0 : 0;
    b.setAttribute('aria-checked', on);
    b.classList.toggle('done', part >= 1);
    b.style.setProperty('--part', part);
    b.title = !on
      ? 'Prepare this in quiet moments, so that switching to it is quick'
      : s?.big
        ? 'Changes too much of the house for its light to be prepared; the house itself is ready'
        : part >= 1
          ? 'Ready. Click to stop preparing it'
          : 'Being prepared whenever you pause. Click to stop';
  }
  paint(k) {
    for (const b of /** @type {NodeListOf<HTMLElement>} */ (
      document.querySelectorAll('#options .pie')
    ))
      if (!k || b.dataset.pie === k) this.dress(b);
  }
  set(k, v) {
    this.state.set(k, v);
    this.paint(k);
  }
  // news from the solver
  progress(part) {
    if (this.busy) this.set(this.busy, { part: 0.3 + 0.65 * part });
  }
  async tick() {
    const S = this.scene(),
      model = this.model();
    if (this.busy || !S || !model || document.hidden) return;
    const l = this.list,
      room = l.length ? Math.min(14, 4 + 2 * l.length) : 4; // the neighbors of two states, to go to and fro
    this.room(room);
    S.lights.most = room;
    if (!l.length) return;
    const now = JSON.stringify([
      S.house,
      this.stamp(),
      S.dir,
      S.lampsOn(),
      [...S.dyn.values()].map(d => this.round(S.open.get(d.d.door) ?? d.d.open)),
    ]);
    if (now !== this.token) {
      // another house, hour, door or choice: what is ready for that is looked up again
      this.token = now;
      this.state.clear();
      const was = this.seen.get(now) || new Map();
      this.seen.delete(now);
      this.seen.set(now, was);
      if (this.seen.size > 30) this.seen.delete(this.seen.keys().next().value);
      for (const [k, v] of was)
        if (v.big || S.lights.has(v.h, v.sky)) this.state.set(k, { part: 1, big: v.big });
      this.paint();
    }
    const opts = new Map(model.options.filter(o => !o.decided).map(o => [o.id, o]));
    for (const k of l) {
      const i = k.indexOf('|'),
        [id, name] = [k.slice(0, i), k.slice(i + 1)],
        o = opts.get(id),
        v = o?.alts.find(v => v.name === name);
      if (!v) continue;
      if (o.chosen === name) {
        if (this.state.get(k)?.part !== 1) this.set(k, { part: 1 });
        continue;
      }
      if (this.state.get(k)?.part >= 1) continue;
      if (!S.calm || this.idle() < PAUSE) return;
      this.busy = k;
      try {
        await this.bake(S, k, id, v, now);
      } catch (e) {
        console.warn('pies:', e);
        this.set(k, { part: 1, big: true });
      }
      this.busy = null;
      return;
    }
  }
  round(v) {
    return +(+v).toFixed(2);
  }
  async bake(S, k, id, v, token) {
    const text = `baking ${id}: ${v.label}`,
      tell = part => this.log({ job: 'pie', text, part }),
      breath = () => new Promise(r => setTimeout(r, 30));
    this.set(k, { part: 0.05 });
    tell(0);
    await breath(); // so that the pie shows before the page is held up
    const model = this.build({ ...this.choices(), [id]: v.name });
    this.set(k, { part: 0.2 });
    await breath();
    if (this.token !== token || !S.calm) return this.off(k, text);
    const a = S.lightAside(model);
    if (!a) {
      this.log({ job: 'pie', text, part: 1, end: 'its pictures are not loaded, show it once' });
      return this.set(k, { part: 1, big: true });
    }
    const note = big => this.seen.get(token)?.set(k, { h: a.h, sky: a.sky, big });
    if (!S.lights.has(a.h, a.sky)) {
      const t = await S.soft.trial(a.parts, a.lamps, a.sky.on, text);
      if (!t) return this.off(k, text);
      if (t.big) {
        this.log({ job: 'pie', text, part: 1, end: 'too big a change for its light' });
        note(true);
        return this.set(k, { part: 1, big: true });
      }
      const { now, luv, uid, first } = t;
      S.lights.put({ h: a.h, sky: a.sky, baked: { ...a.kept, luv, uid, first }, now });
    }
    note(false);
    tell(1);
    if (this.list.includes(k)) this.set(k, { part: 1 });
  }
  // something else came up: later
  off(k, text) {
    this.log({ job: 'pie', text, part: 0, end: 'put off' });
    this.state.delete(k);
    this.paint(k);
  }
}
