// Going from tab to tab, and hiding everything but the picture
import { $, S, mode, V, store, in3d, put } from './state.js';
import { report } from './report.js';
import { paint } from './paint.js';
import { wiring, xray } from './circuits.js';
import { unhand } from './library.js';
import { onPaper } from './paper.js';
import { book } from './stills.js';
import { C } from './plans.js';
import { rule, ruler } from './rule.js';

// only the picture: everything else goes, and the button too until the mouse moves
/** @type {any} */
let rest = 0;
export const clean = on => {
  const w = $('work'),
    b = $('clean');
  if (on === w.classList.contains('clean')) return;
  if (on) unhand();
  if (on) rule(false);
  if (on && $('draw').getAttribute('aria-pressed') === 'true') $('draw').click();
  w.classList.toggle('clean', on);
  S.clean = on;
  S.lines.visible = !on;
  S.dirty = true;
  b.setAttribute('aria-pressed', on);
  b.title = on ? 'Show the controls (H)' : 'Hide the controls (H)';
  b.setAttribute('aria-label', b.title);
  stir();
};
const stir = () => {
  clearTimeout(rest);
  $('work').classList.remove('idle');
  if (S?.clean) rest = setTimeout(() => $('work').classList.add('idle'), 2000);
};
$('stage').addEventListener('pointermove', e => {
  if (!e.buttons) stir();
});
$('clean').onclick = () => {
  clean(!S.clean);
  $('view').focus({ focusVisible: false });
};
export function go(m) {
  const was = mode;
  put.mode(m);
  if (!in3d()) book?.close();
  const d3 = in3d();
  if (m === 'build') rule(false);
  ruler.a = ruler.b = null;
  if (!d3) unhand();
  if (d3) S.setMode(m);
  else clean(false);
  if ((m === 'build' || was === 'build') && $('draw').getAttribute('aria-pressed') === 'true')
    $('draw').click();
  $('clean').hidden = !d3;
  paint();
  if (!d3) (wiring(false), xray(false));
  if (d3) {
    S.resize();
    $('view').focus();
  } else if (m === 'build') $(onPaper() ? 'paperroll' : 'lists').focus({ focusVisible: false });
  else if (V.d) V.settle();
  else C?.draw();
  store.set('mode', m);
  report();
}
for (const b of $('tabs').children) b.onclick = () => go(b.dataset.mode);
