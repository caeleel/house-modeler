// The floor plan in the navigation pane (user): walls, doors, windows, stairs and the few big built-in things, and where one stands. A click goes there.
// It is drawn from what people bump into (`solids` in the kit), so it follows the model by itself; furniture is left out.
const NS = 'http://www.w3.org/2000/svg',
  AROUND = 2, // feet shown around the rooms, to step outside
  BIG = 2.5, // square feet: smaller built-in things are left out
  CUT = 3.5; // feet above the floor, where the plan is cut
const area = P =>
    Math.abs(
      P.reduce(
        (s, p, i) => s + p[0] * P[(i + 1) % P.length][1] - P[(i + 1) % P.length][0] * p[1],
        0,
      ),
    ) / 2,
  inside = (P, [x, y]) =>
    P.reduce((c, a, i) => {
      const b = P[(i + 1) % P.length];
      return a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]
        ? !c
        : c;
    }, false),
  middle = P => /** @type {Vec2} */ ([0, 1].map(k => P.reduce((s, p) => s + p[k], 0) / P.length)),
  path = (P, open) =>
    `M${P.map(p => `${p[0].toFixed(2)} ${(-p[1]).toFixed(2)}`).join('L')}${open ? '' : 'Z'}`;
export const storeys = m => m.levels.filter(l => m.rooms.some(r => r.level === l.id));

// what stands on the plan of one level: { box: [x0, y0, x1, y1], things, walls, glass, stairs }, as SVG paths with y up
export function planOf(m, level) {
  const rooms = m.rooms.filter(r => r.level === level.id),
    pts = rooms.flatMap(r => r.outline),
    xs = pts.map(p => p[0]),
    ys = pts.map(p => p[1]),
    box = [
      Math.min(...xs) - AROUND,
      Math.min(...ys) - AROUND,
      Math.max(...xs) + AROUND,
      Math.max(...ys) + AROUND,
    ],
    cut = level.z + CUT,
    walls = m.solids.filter(s => s.wall && s.z0 < cut && s.z1 > cut - 0.5),
    things = m.solids.filter(
      s =>
        !s.wall &&
        !s.staged &&
        s.z0 < cut &&
        s.z1 > level.z + 0.3 &&
        area(s.P) > BIG &&
        rooms.some(r => inside(r.outline, middle(s.P))),
    ),
    // glass walls and the fixed half of a sliding door are upright sheets, not walls
    IN = AROUND - 1, // up to a foot outside the rooms
    near = ([x, y]) => x > box[0] + IN && x < box[2] - IN && y > box[1] + IN && y < box[3] - IN,
    glass = m.solids
      .filter(s => (s.glass || s.door) && s.z0 < cut && s.z1 > cut && near(middle(s.P)))
      .map(s => s.P);
  // posts and the ends of walls that are drawn as objects: without them a piece of wall can seem to float
  const posts = m.solids.filter(
    s =>
      !s.wall &&
      !s.glass &&
      !s.door &&
      !s.staged &&
      s.z0 < level.z + 1 &&
      s.z1 > level.z + 6 &&
      area(s.P) <= BIG &&
      [0, 1].every(k => Math.max(...s.P.map(p => p[k])) - Math.min(...s.P.map(p => p[k])) > 0.09) && // not the thin side of a cabinet
      near(middle(s.P)),
  );
  for (const o of m.openings) {
    const w = o.kind === 'window' && m.walls.find(w => w.id === o.in && w.level === level.id);
    if (!w || o.sill > 6) continue;
    const a = o.at,
      b = o.at + o.width;
    glass.push([w.at(a, w.a), w.at(b, w.a), w.at(b, w.b), w.at(a, w.b)]);
  }
  const steps = m.stairs
    .filter(s => s.level === level.id)
    .flatMap(s => {
      const dx = s.to[0] - s.from[0],
        dy = s.to[1] - s.from[1],
        l = Math.hypot(dx, dy),
        n = Math.max(2, Math.round(l / 0.9)),
        h = (s.width || 3) / 2,
        side = [(-dy / l) * h, (dx / l) * h];
      return Array.from({ length: n + 1 }, (_, i) => {
        const p = [s.from[0] + (dx * i) / n, s.from[1] + (dy * i) / n];
        return [
          [p[0] + side[0], p[1] + side[1]],
          [p[0] - side[0], p[1] - side[1]],
        ];
      });
    });
  const all = (l, open) => l.map(P => path(P, open)).join('');
  return {
    box,
    things: all(things.map(s => s.P)),
    walls: all([...walls, ...posts].map(s => s.P)),
    glass: all(glass),
    stairs: all(steps, true),
  };
}

// on: { scene(), go(x, y, z): walk there, z = the floor of that level }
export class Floorplan {
  /** @type {any} */
  pane;
  /** @type {any} */
  on;
  /** @type {any} */
  doors;
  /** @type {any} */
  cone;
  constructor(pane, box, on) {
    Object.assign(this, { pane, on, shown: false, drawn: null, key: '' });
    const el = (tag, c, to) => {
      const e = document.createElementNS(NS, tag);
      e.setAttribute('class', c);
      to?.append(e);
      return e;
    };
    this.svg = el('svg', '');
    this.svg.setAttribute('role', 'img');
    this.svg.setAttribute('aria-label', 'Floor plan. Click to go there');
    for (const c of ['things', 'stairs', 'walls', 'glass', 'doors', 'cone'])
      this[c] = el('path', c, this.svg);
    this.dot = el('circle', 'dot', this.svg);
    this.dot.setAttribute('r', 0.55);
    this.tabs = document.createElement('div');
    box.append(this.svg, this.tabs);
    this.svg.onclick = e => {
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
        this.svg.getScreenCTM().inverse(),
      );
      on.go(p.x, -p.y, this.level.z);
    };
  }
  show(yes) {
    this.shown = yes;
    this.key = '';
    cancelAnimationFrame(this.next);
    this.pick = null;
    if (yes) this.tick();
    else this.pane.hidden = true;
  }
  tick() {
    this.next = requestAnimationFrame(() => this.tick());
    const S = this.on.scene(),
      m = S?.model,
      all = m ? storeys(m) : [];
    this.pane.hidden = !all.length;
    if (!all.length) return;
    const feet = S.pos[2] - 4,
      here = all.filter(l => l.z <= feet).sort((a, b) => b.z - a.z)[0] || all[0];
    if (this.here !== here.id) this.pick = null; // walked to another level: that one shows again
    this.here = here.id;
    const level = all.find(l => l.id === this.pick) || here;
    if (this.drawn !== m || this.level?.id !== level.id) this.draw(m, level, all);
    const doors = S.doorLeaves().filter(l => l.z0 < level.z + CUT && l.z1 > level.z + CUT),
      key = JSON.stringify([S.pos, S.yaw, S.cam.fov, S.cam.aspect, level.id, doors.map(l => l.P)]);
    if (key === this.key) return;
    this.key = key;
    this.doors.setAttribute('d', doors.map(l => path(l.P)).join(''));
    const [x, y] = S.pos,
      half = Math.atan(Math.tan((S.cam.fov * Math.PI) / 360) * S.cam.aspect),
      FAR = 1000, // the view runs on to the edge of the pane, which cuts it off (user)
      ray = a => [x - Math.sin(S.yaw + a) * FAR, y + Math.cos(S.yaw + a) * FAR],
      on = level.id === here.id;
    this.cone.setAttribute('d', on ? path([[x, y], ray(half), ray(-half)]) : '');
    this.dot.setAttribute('cx', x);
    this.dot.setAttribute('cy', -y);
    this.dot.style.display = on ? '' : 'none';
  }
  draw(m, level, all) {
    this.drawn = m;
    this.level = level;
    this.key = '';
    const p = planOf(m, level),
      [x0, y0, x1, y1] = p.box;
    this.svg.setAttribute('viewBox', `${x0} ${-y1} ${x1 - x0} ${y1 - y0}`);
    for (const c of ['things', 'walls', 'glass', 'stairs']) this[c].setAttribute('d', p[c]);
    this.tabs.hidden = all.length < 2;
    this.tabs.replaceChildren(
      ...all.map(l => {
        const b = document.createElement('button');
        b.textContent = l.id;
        b.setAttribute('aria-pressed', String(l.id === level.id));
        b.onclick = () => (this.pick = l.id);
        return b;
      }),
    );
  }
}
