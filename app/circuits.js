// The wiring and the X-ray view, each with its list
import { $, model, S, in3d, P } from './state.js';
import { circuitOf, colorOf, feeding, placeName, wires } from './wiring.js';
import { GROUPS as WOOD, PIPES, groupOf } from './xray.js';
import { describe, fits } from '../kit/framing.js';
import { report } from './report.js';
import { hooks, selbar } from './selected.js';
import { library, unhand } from './library.js';
import { pencil } from './looks.js';

// the wiring: every circuit with its color, its switches and a switch of its own, and lines over the view
const label = t => t[0].toUpperCase() + t.slice(1),
  onOff = (name, on, flip) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'switch';
    b.setAttribute('role', 'switch');
    b.setAttribute('aria-label', name);
    b.setAttribute('aria-checked', on());
    b.onclick = flip;
    return b;
  };
export function wiring(open = !$('wiring').hidden) {
  if (!in3d() || !model?.circuits.length) open = false;
  if (open && !$('library').hidden) library(false);
  if (open && S.xrayOn) xray(false);
  $('wiring').hidden = !open;
  $('wirebtn').setAttribute('aria-pressed', open);
  S?.showWires(open ? wires(S.model) : null);
  hooks.wires = null;
  if (!open) return;
  const rows = [];
  $('wirelist').replaceChildren(
    ...model.circuits.map(c => {
      const d = document.createElement('div'),
        dot = document.createElement('i'),
        t = document.createElement('div'),
        s = document.createElement('small');
      dot.style.background = colorOf(model, c);
      s.textContent =
        c.at.map(a => label(placeName(model, a))).join(' · ') + (c.note ? `. ${c.note}` : '');
      t.append(c.name, s);
      d.append(dot, t);
      const has = c.feeds.some(id => S.model.lamps.some(l => l.id === id)),
        on = () => c.feeds.some(id => S.isLit(id));
      if (has) {
        const b = onOff(c.name, on, () => S.flipCircuit(c));
        d.append(b);
        rows.push(() => b.setAttribute('aria-checked', on()));
      }
      return d;
    }),
  );
  const free = model.paddles.filter(p => !circuitOf(model, p)).map(p => placeName(model, p)),
    loose = [...new Set(S.model.lamps.filter(l => !l.door).map(l => l.id))]
      .filter(id => !feeding(model, id).length)
      .map(id => id.replace(/^\w+ /, '')),
    more = document.createElement('p');
  more.textContent = [
    free.length && `Switches without a job: ${free.join('; ')}.`,
    loose.length && `Lights without a switch: ${loose.join(', ')}.`,
  ]
    .filter(Boolean)
    .join(' ');
  if (more.textContent) $('wirelist').append(more);
  hooks.wires = () => rows.forEach(f => f());
}
// the X-ray view: what stands inside the walls, with a legend and the walls whose layers do not add up to their thickness
export function xray(open = !!S?.xrayOn) {
  if (!in3d() || !model?.framing.members.length) open = false;
  if (open) {
    if (!$('library').hidden) library(false);
    if (!$('wiring').hidden) wiring(false);
    if (P.on) P.set(false);
    pencil(false);
    unhand();
  }
  const was = !!S?.xrayOn;
  S?.setXray(open);
  $('xray').hidden = !open;
  $('xraybtn').setAttribute('aria-pressed', open);
  if (was !== open) {
    selbar();
    report();
  }
  if (!open) return;
  const { members, walls } = model.framing,
    el = (t, x) => {
      const e = document.createElement(t);
      if (x) e.textContent = x;
      return e;
    },
    off = walls.filter(r => fits(r) === false),
    none = walls.filter(r => r.missing).map(r => r.wall);
  $('xraylist').replaceChildren(
    ...WOOD.map(([key, name, color]) => {
      const n =
        key === 'drawn'
          ? model.framing.bones.length
          : members.filter(m => groupOf(m) === key).length;
      if (!n) return '';
      const d = el('div'),
        dot = el('i'),
        t = el('div', name);
      dot.style.background = color;
      if (key !== 'drawn') t.append(el('small', `${n} pieces`));
      d.append(dot, t);
      return d;
    }),
    ...PIPES.map(([kind, name, color]) => {
      const n = (model.framing.pipes || []).filter(p => p.kind === kind).length;
      if (!n) return '';
      const d = el('div'),
        dot = el('i'),
        t = el('div', name);
      dot.style.background = color;
      d.append(dot, t);
      return d;
    }),
    el(
      'p',
      'Brown is part of the design. The rest is a proposal from common practice; the engineer decides, and the plumber for the pipes.',
    ),
  );
  if (off.length) {
    const h = el('h3', 'Walls that do not add up');
    $('xraylist').append(
      h,
      ...off.map(r => {
        const t = describe(r),
          k = t.lastIndexOf(': '),
          d = el('div'),
          q = el('div', label(t.slice(0, t.indexOf(': '))));
        q.append(
          el('small', `${label(t.slice(k + 2))}. ${label(t.slice(t.indexOf(': ') + 2, k))}`),
        );
        d.append(q);
        return d;
      }),
    );
  }
  if (none.length) $('xraylist').append(el('p', `Not framed yet: ${none.join(', ')}.`));
}
$('wirebtn').onclick = () => wiring($('wiring').hidden);
$('wirex').onclick = () => wiring(false);
$('xraybtn').onclick = () => xray(!S.xrayOn);
$('xrayx').onclick = () => xray(false);
