// The ruler (measure.js): two clicks give a distance; Shift = square to what was clicked first
import { $, mode, S, V, say, in3d } from './state.js';
import { Ruler, alongLine, aim2 } from './measure.js';
import { sheetLines } from './sheets.js';
import { report, kindOf } from './report.js';
import { noting, closeNote } from './pins.js';
import { unhand, mover } from './library.js';
import { measure } from './plans.js';
import { ink } from './ink.js';

export const ruler = new Ruler(); // the distances measured on the page

export function rule(on) {
  if (on === ruler.on) return;
  if (on) {
    unhand();
    noting(false);
    measure(false);
    closeNote(true);
    if ($('draw').getAttribute('aria-pressed') === 'true') $('draw').click();
    say(
      'Click two spots. Hold Shift to measure square to the first one, press Tab to lock the direction. Esc stops.',
    );
  }
  ruler.on = on;
  ruler.a = ruler.b = null;
  $('ruler').setAttribute('aria-pressed', on);
  $('stage').classList.toggle('ruling', on);
  if (S) $('view').style.cursor = '';
  if (on && mode === 'sheets') linesOf();
  if (S && V) {
    ink();
    report();
  }
}
export let lines = {},
  atPx = null,
  /** @type {any} */
  againT = 0; // the lines of the open sheet; where the pointer is
function linesOf() {
  const { d, page, turn } = V,
    on = d?.dxf?.on;
  if (!d) return null;
  if (lines.d === d && lines.page === page && lines.turn === turn && lines.on === on) return lines;
  const mine = (lines = { d, page, turn, on, L: new Float64Array(0), views: [] });
  sheetLines(d, page, turn)
    .then(r => {
      Object.assign(mine, r);
      if (lines === mine && atPx && ruler.on && mode === 'sheets') aimAt(atPx);
    })
    .catch(() => {});
  return mine;
} // until they are read, and on photos, nothing is caught
const perFoot = p =>
  lines.views
    ?.filter(v => p[0] >= v.box[0] && p[0] <= v.box[2] && p[1] >= v.box[1] && p[1] <= v.box[3])
    .sort(
      (a, b) =>
        (a.box[2] - a.box[0]) * (a.box[3] - a.box[1]) -
        (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]),
    )[0]?.ptPerFt || V.sheet?.ptPerFt;
export function aimAt(q) {
  atPx = q;
  ruler.b = mode === 'sheets' ? aim2(linesOf().L, V.toSheet(...q), V.v.k) : S.spot(...q);
  if (ruler.lock && ruler.a && mode !== 'sheets' && (!ruler.b?.kind || ruler.b.kind === 'face')) {
    const p = alongLine(ruler.a.p, ruler.lock, S.ray(...q));
    ruler.b = p && { p, kind: null, dirs: [] };
  }
  /* nothing caught: as far along the locked line as the pointer, also over the sky */ ink();
}
export function again() {
  if (atPx && !againT)
    againT = setTimeout(() => {
      againT = 0;
      if (ruler.on && in3d() && atPx && (ruler.b || ruler.lock)) aimAt(atPx);
    }, 120);
} // the view moved under a pointer that stands still
export function fix(e) {
  const b = ruler.b,
    k = !b ? 0 : mode === 'sheets' ? perFoot(ruler.a?.p || b.p) : 1;
  if (!b) return;
  if (!k) return say('This sheet has no scale yet. Press Set scale first.');
  ruler.click(kindOf(), b, e.shiftKey, k, mode !== 'sheets' || V.d.dxf ? 16 : V.d.pdf ? 8 : 2);
  ink();
  report();
}
$('ruler').onclick = () => rule(!ruler.on);
$('unmeasure').onclick = () => {
  ruler.clear(kindOf());
  ink();
  report();
};
$('view').addEventListener('pointerleave', () => {
  if (ruler.on && ruler.b) {
    ruler.b = null;
    ink();
  }
});
for (const t of ['keydown', 'keyup'])
  addEventListener(t, e => {
    if (e.key !== 'Shift') return;
    ruler.shift = t === 'keydown';
    if (ruler.on) ink();
    else if (!e.repeat && mover.q) {
      if (mover.on) mover.hover(...mover.q, ruler.shift);
      else mover.drag(...mover.q, ruler.shift);
    }
  });
addEventListener(
  'pointermove',
  e => {
    ruler.shift = e.shiftKey;
  },
  true,
);
