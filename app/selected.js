// The bar for what is selected, with its color and, for a lamp, its switch and sliders
import { B, $, model, S, held, in3d, api, house, info, say } from './state.js';
import { feet, past } from './units.js';
import { circuitOf, feeding, placeName } from './wiring.js';
import { lengthOf } from '../kit/framing.js';
import { KELVIN } from '../kit/lamps.js';
import { letGo } from './building.js';
import { product } from './paint.js';
import { mover, actions } from './library.js';

export function selbar() {
  if (held)
    setTimeout(() => {
      if (held && (!in3d() || mover.item?.id !== held)) letGo();
    }, 30);
  /* after the outline is gone */ const s = S.sel;
  $('selbar').hidden = $('aimbtn').disabled = !in3d() || !s.length;
  if (!s.length) mover.watch(null);
  if (s.length) {
    const m = document.createElement('small');
    const M = s.length === 1 && s[0].member;
    m.textContent = M
      ? `${M.size || ''}, ${feet(lengthOf(M.P))} long${M.assumed ? ', proposed' : ''} · Claude can see this selection`
      : B
        ? s.length > 1
          ? ''
          : s[0].mat
        : s.length > 1
          ? 'Claude can see this selection'
          : `${s[0].mat} · Claude can see this selection`;
    $('selbar').replaceChildren(s.map(x => x.id).join(', '), m);
    const o =
      s.length === 1 && model.objects.find(o => o.id === s[0].id && o.kind === s[0].kind)?.product;
    if (o) {
      /** @type {any} */
      const l = document.createElement(o.url ? 'a' : 'span');
      l.className = 'product';
      l.textContent = product(o);
      if (o.url) {
        l.href = o.url;
        l.target = '_blank';
        l.rel = 'noopener';
      }
      m.before(l);
    }
    const p = s.length === 1 && s[0].kind === 'asset' && model.placed.find(p => p.id === s[0].id);
    mover.watch(p && !B && !past.v ? p : null);
    if (p && !B && !past.v) $('selbar').append(actions(p));
    const lamp = s.length === 1 && `${s[0].kind} ${s[0].id}`;
    if (s.length === 1 && !B && !past.v && tintable(s[0].mat)) $('selbar').append(tinter(s[0].mat));
    if (lamp && model.lamps.some(l => l.id === lamp)) {
      const by = feeding(model, lamp).flatMap(c => c.at.map(a => placeName(model, a)));
      if (by.length) {
        const w = document.createElement('small');
        w.textContent = `Switched at: ${by.join(' · ')}`;
        $('selbar').append(w);
      }
      $('selbar').append(dimmer(lamp));
    }
    if (s.length === 1 && s[0].kind === 'asset')
      for (const p of model.paddles.filter(p => p.plate === s[0].id)) {
        const w = document.createElement('small'),
          c = circuitOf(model, p);
        w.textContent = `${placeName(model, p).split(', ')[1] || 'works'}: ${c ? c.name : 'nothing yet'}`;
        $('selbar').append(w);
      }
  }
}
// the color of the material that was clicked, for solid ones and for concrete and stucco (not wood, tiles, cloth, glass and plants). Kept in the house's colors.json: all that is made of this material changes with it
const tintable = n => {
  const m = model.materials[n];
  return (
    !!m &&
    /^#[0-9a-f]{6}$/i.test(m.color) &&
    (m.pick ||
      !(
        m.image ||
        m.leaf ||
        m.bark ||
        m.frost ||
        m.ghost ||
        m.opacity < 1 ||
        (m.pattern &&
          !/^(concrete|stucco|aggregate|rawclay|boardform|plankform|corrugated)$/.test(m.pattern))
      ))
  );
}; // `pick: true` on a material: also a patterned one
const tintRoot = n => {
  const g = model.materials[n]?.group;
  return g && model.materials[g] ? g : n;
}; // materials with the same `group` share one color: that of the material it names
export let tintBusy = Promise.resolve();
function tinter(clicked) {
  const mat = tintRoot(clicked),
    all = Object.keys(model.materials).filter(
      k => k === mat || (tintRoot(k) === mat && !Object.hasOwn(info.colors || {}, k)),
    ),
    h = house,
    d = document.createElement('div'),
    t = document.createElement('span'),
    c = document.createElement('input'),
    x = document.createElement('input'),
    b = document.createElement('button'),
    n = new Set(model.parts?.filter(p => all.includes(p.mat)).map(p => `${p.kind} ${p.id}`)).size,
    now = () => model.materials[mat]?.color.toLowerCase();
  d.className = 'dim tint';
  t.textContent = 'Color';
  c.type = 'color';
  c.setAttribute('aria-label', `Color of ${mat}`);
  x.type = 'text';
  x.maxLength = 7;
  x.spellcheck = false;
  x.setAttribute('aria-label', 'Color as a number, such as #5b6166');
  b.type = 'button';
  b.textContent = 'Reset';
  d.title = n > 1 ? `Changes everything made of "${mat}": ${n} things` : `Changes "${mat}"`;
  const fill = () => {
      if (!now()) return;
      c.value = now();
      if (document.activeElement !== x) x.value = now();
      b.style.visibility = Object.hasOwn(info.colors || {}, mat) ? '' : 'hidden';
    },
    show = v => all.forEach(k => S.tint(k, v));
  const keep = v =>
    (tintBusy = tintBusy
      .then(async () => {
        const r = await api('/api/color', { house: h, mat, color: v });
        if (h === house && info) {
          info.colors = r.colors;
          b.style.visibility = v ? '' : 'hidden';
        }
      })
      .catch(e => say(`Color not saved: ${e.message}`))); // the page then builds the house again, and the light with it
  c.oninput = () => {
    x.value = c.value;
    show(c.value);
  };
  c.onchange = () => keep(c.value);
  x.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Enter') x.blur();
  };
  x.onchange = () => {
    const v = `#${x.value.trim().replace(/^#/, '').toLowerCase()}`;
    if (!/^#[0-9a-f]{6}$/.test(v)) {
      x.value = now();
      return say('Write a color as six digits, such as #5b6166.');
    }
    x.value = c.value = v;
    show(v);
    keep(v);
  };
  b.onclick = () => keep(null);
  hooks.tint = () => {
    if (d.isConnected && h === house) fill();
  };
  d.append(t, c, x, b);
  fill();
  return d;
}
// a lamp that is selected gets a switch and two sliders: brightness, from a tenth to ten times its power in the code in even steps to the eye, shown in lumens, and color temperature. Kept in the house's lights.json
export let dimBusy = Promise.resolve();
export const hooks = {}; // what to refresh when a lamp goes on or off
function dimmer(id) {
  const box = document.createElement('div'),
    h = house,
    now = () => S.setting(id),
    own = S.kelvin(id),
    rows = [];
  const keep = () => {
    const { level, kelvin = null } = now();
    dimBusy = dimBusy
      .catch(() => {})
      .then(async () => {
        const old = new Error(
          'the viewer server is older than this slider. In Claude Code, type /mcp and reconnect "house", then move it again',
        );
        if (!info?.lights) throw old;
        const r = await api('/api/light', { house: h, id, level, kelvin });
        if (kelvin && r.lights[id]?.kelvin !== kelvin) throw old;
        if (h === house && info) info.lights = r.lights;
      })
      .catch(e => say(`Lamp not saved: ${e.message}`));
  };
  const row = (name, /** @type {number[]} */ [min, max, step], read, text, to, same, reset) => {
    const d = document.createElement('label'),
      t = document.createElement('span'),
      i = document.createElement('input'),
      o = document.createElement('output'),
      b = document.createElement('button'),
      set = v => {
        S.dim(id, v);
        rows.forEach(f => f());
      };
    d.className = 'dim';
    t.textContent = name;
    i.type = 'range';
    i.min = String(min);
    i.max = String(max);
    i.step = String(step);
    i.setAttribute('aria-label', name);
    b.type = 'button';
    b.textContent = 'Reset';
    i.oninput = () => set(to(+i.value));
    i.onchange = keep;
    b.onclick = e => {
      e.preventDefault();
      set(reset);
      keep();
    };
    d.append(t, i, o, b);
    box.append(d);
    rows.push(() => {
      i.value = read();
      o.textContent = text();
      i.setAttribute('aria-valuetext', o.textContent);
      b.style.visibility = same() ? 'hidden' : '';
    });
    return i;
  };
  const sw = document.createElement('label'),
    lit = document.createElement('button'),
    name = document.createElement('span');
  sw.className = 'dim';
  name.textContent = 'Light';
  lit.type = 'button';
  lit.className = 'switch';
  lit.setAttribute('role', 'switch');
  lit.setAttribute('aria-label', 'Light');
  lit.onclick = () => S.switchLamp(id);
  sw.append(name, lit);
  box.append(sw);
  rows.push(() => lit.setAttribute('aria-checked', S.isLit(id)));
  hooks.dim = () => {
    if (box.isConnected && h === house && S.model?.lamps.some(l => l.id === id))
      rows.forEach(f => f());
  }; // it also follows dusk and the door of a fridge
  row(
    'Brightness',
    [-100, 100, 1],
    () => Math.round(Math.log10(now().level) * 100),
    () => {
      const [all, n] = S.lumens(id),
        f = v => +v.toPrecision(2);
      return n > 1 ? `≈ ${n} × ${f(all / n)} lm` : `≈ ${f(all)} lm`;
    },
    v => ({ level: Math.abs(v) < 3 ? 1 : +(10 ** (v / 100)).toFixed(3) }),
    () => now().level === 1,
    { level: 1 },
  );
  row(
    'Temperature',
    [...KELVIN, 50],
    () => now().kelvin ?? own,
    () => `${now().kelvin ?? own} K`,
    v => ({ kelvin: v === own ? undefined : v }),
    () => !now().kelvin,
    { kelvin: undefined },
  ).className = 'warmth';
  box.title =
    'Lumens are approximate, for the bulb without its shade. An old 60 W bulb gives about 800.';
  rows.forEach(f => f());
  return box;
}
