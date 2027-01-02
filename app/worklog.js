// What the page works on in the background, as a small scrolling list in a corner of the view, switched on in View options (user). It notes things down also while it is off, so there is something to read at once.
const LINES = 9, // that many show
  CELLS = 12, // of a bar
  GAP = 18; // pixels to the edges and to the toolbar
export class WorkLog {
  constructor(box) {
    this.box = box;
    this.rows = [];
    this.on = false;
    const w = new ResizeObserver(() => this.place());
    for (const e of [box.parentElement, document.getElementById('dock')]) w.observe(e);
  }
  // in the bottom left corner, up to the toolbar; above it where that leaves too little room
  place() {
    if (!this.on) return;
    const s = this.box.parentElement.getBoundingClientRect(),
      d = document.getElementById('dock').getBoundingClientRect(),
      free = d.width ? d.left - s.left - 2 * GAP : s.width - 2 * GAP,
      beside = free >= 250;
    this.box.style.maxWidth = `${beside ? free : s.width - 2 * GAP}px`;
    this.box.style.bottom = `${beside ? GAP : s.bottom - d.top + GAP}px`;
  }
  show(on) {
    this.on = on;
    this.box.hidden = !on;
    this.place();
    this.paint();
  }
  // job: what it belongs to, one at a time each; text; part: 0 to 1 = how much of it is done, or none for a plain line; end: how it ended, if not by being done
  // All of it is done by one worker, the most urgent first. So a job that something else has pushed aside is still there: it stays in sight as waiting, and goes to the bottom when it is its turn again (user)
  say(/** @type {any} */ { job = '', text, part, end }) {
    const now = performance.now();
    if (part === undefined) {
      if (this.rows.at(-1)?.text === text) return;
      for (const r of this.rows) if (job === '' && text === 'all ready') r.end ||= 'dropped';
      this.rows.push({ job, text, end: ' ' });
      this.last = null;
    } else {
      let r = this.rows.findLast(r => r.job === job && !r.end);
      if (r && r.text !== text) {
        r.end = 'stopped';
        r = null;
      }
      if (!r) {
        if (end) return; // it never showed
        r = { job, text, took: 0 };
      } else {
        this.rows.splice(this.rows.indexOf(r), 1);
        if (this.last === r) r.took += now - r.seen;
      }
      this.rows.push(r);
      Object.assign(r, { part, seen: now });
      if (end) r.end = end;
      else if (part >= 1) r.end = `done in ${(r.took / 1000).toFixed(1)} s`;
      this.last = r;
    }
    if (this.rows.length > 40) this.rows.shift();
    if (this.on) this.due ||= requestAnimationFrame(() => this.paint());
  }
  paint() {
    this.due = 0;
    if (!this.on) return;
    const open = this.rows.filter(r => !r.end),
      old = this.rows.filter(r => r.end).slice(-Math.max(1, LINES - open.length)),
      rows = this.rows.filter(r => !r.end || old.includes(r));
    this.box.replaceChildren(
      ...rows.map((r, i) => {
        const d = document.createElement('div'),
          n = Math.round(Math.min(1, r.part || 0) * CELLS);
        d.textContent =
          r.part === undefined
            ? `> ${r.text}`
            : r.end
              ? `> ${r.text} ... ${r.end}`
              : `> ${r.text} [${'#'.repeat(n)}${'.'.repeat(CELLS - n)}] ${Math.round(r.part * 100)}%${r === this.last ? '' : ' waiting'}`;
        d.style.opacity = String(r.end ? Math.max(0.25, 1 - (rows.length - 1 - i) * 0.1) : 1);
        return d;
      }),
    );
  }
}
