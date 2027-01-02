// The keyboard: WASD to walk, shortcuts, R for the pencil
import { B, $, house, model, mode, S, V, in3d } from './state.js';
import { report, kindOf, push } from './report.js';
import { selbar } from './selected.js';
import { noting } from './pins.js';
import { xray } from './circuits.js';
import { mover, unhand, placing } from './library.js';
import { onPaper } from './paper.js';
import { book, snapView } from './stills.js';
import { flip, before, choose } from './options.js';
import { photo } from './looks.js';
import { clean } from './tabs.js';
import { measure } from './plans.js';
import { undo } from './past.js';
import { ruler, rule, atPx, aimAt } from './rule.js';
import { ink, drawing } from './ink.js';

const typing = e =>
  /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) &&
  e.target.type !== 'range' &&
  e.target.type !== 'checkbox';
addEventListener('keydown', e => {
  if (
    house &&
    in3d() &&
    (e.metaKey || e.ctrlKey) &&
    !e.shiftKey &&
    !e.altKey &&
    e.key.toLowerCase() === 'p' &&
    book?.size() &&
    !$('book').hidden
  ) {
    e.preventDefault();
    book.print();
    return;
  }
  if (house && !typing(e) && (e.metaKey || e.ctrlKey) && !e.altKey && /^[zy]$/i.test(e.key)) {
    const fwd = e.shiftKey || e.key.toLowerCase() === 'y';
    e.preventDefault();
    if (!fwd && ruler.on && ruler.undo(kindOf())) {
      ink();
      report();
    } else if (!e.repeat) undo(fwd);
    return;
  }
  if (!house || B?.locked || typing(e) || e.metaKey || e.altKey) return;
  const crouch = /^Control/.test(e.code);
  if (
    mode === 'walk' &&
    (crouch || (e.ctrlKey && S.keys.has('Crouch') && /^(Key[WASD]|Space|Shift)/.test(e.code)))
  ) {
    if (crouch) S.keys.add('Crouch');
    else {
      e.preventDefault();
      S.keys.add(e.code);
    }
    return;
  } // Ctrl: crouch, and walk on while down there
  if (e.ctrlKey) return;
  if (e.code === 'Tab' && (mover.stage === 'carry' || (ruler.on && ruler.a && mode !== 'build'))) {
    e.preventDefault();
    if (e.repeat) return;
    if (mover.stage === 'carry') mover.tab();
    else {
      ruler.tab();
      if (atPx) aimAt(atPx);
    }
    return;
  }
  if (e.code === 'Escape') {
    if (S.clean) clean(false);
    else if (placing || mover.stage) unhand();
    else if (ruler.a) {
      ruler.a = null;
      ink();
    } else if (ruler.on) rule(false);
    else if (V.tool === 'note') noting(false);
    else if (V.tool) measure(false);
    else if ($('draw').getAttribute('aria-pressed') === 'true') $('draw').click();
    else (S.select(null), selbar());
  }
  if (e.code === 'KeyR') return holdPen(e);
  if (mode === 'build') return;
  if (
    e.code === 'KeyM' &&
    !e.repeat &&
    !$('gdraw').hidden &&
    !B?.guest &&
    (mode !== 'sheets' || V.d)
  )
    return rule(!ruler.on);
  if (mode === 'sheets') {
    if (e.code === 'KeyN' && V.d) {
      e.preventDefault();
      noting(true);
    }
    return;
  }
  if (/^(Key[WASD]|Arrow|Shift)/.test(e.code)) {
    if (e.target.type === 'range') return;
    S.keys.add(e.code);
    if (e.code.startsWith('Arrow')) e.preventDefault();
  }
  if (
    e.code === 'Space' &&
    mode === 'walk' &&
    !e.target.closest?.('button, summary, a, [type=checkbox]')
  ) {
    e.preventDefault();
    S.keys.add('Space');
  }
  if (e.repeat || B?.guest) return;
  if (e.code === 'KeyP' && !B) photo();
  if (e.code === 'KeyC') snapView();
  if (e.code === 'KeyX' && !B) xray(!S.xrayOn);
  if (e.code === 'KeyH') clean(!S.clean);
  if (e.code === 'KeyF' && flip && model.options.some(o => o.id === flip && !o.decided))
    choose(flip, before[flip]);
});
// R (red pen) held down = the pencil, until it is let go (user); a line begun before that is finished first. Not while something is being placed or moved, which drawing would cancel
/** @type {boolean | string} */
let penKey = false,
  penDown = false;
for (const k of ['pointerdown', 'pointerup', 'pointercancel'])
  addEventListener(
    k,
    () => {
      penDown = k === 'pointerdown';
      if (!penDown && penKey === 'last') {
        penKey = false;
        setTimeout(() => drawing(false));
      }
    },
    true,
  );
const holdPen = e => {
  if (penKey === 'last') penKey = true;
  if (
    penKey ||
    e.repeat ||
    B?.guest ||
    S?.clean ||
    placing ||
    mover.stage ||
    $('draw').getAttribute('aria-pressed') === 'true' ||
    (mode === 'build' ? !onPaper() : $('gdraw').hidden || (mode === 'sheets' && !V.d))
  )
    return;
  penKey = true;
  drawing(true, true);
};
const dropPen = () => {
  if (penKey !== true) return;
  if (penDown) penKey = 'last';
  else {
    penKey = false;
    drawing(false);
  }
};
addEventListener('keyup', e => {
  if (e.code === 'KeyR' || e.key === 'Meta') dropPen();
});
addEventListener('blur', dropPen); // with Cmd down a Mac does not tell when R is let go
addEventListener('keyup', e => S?.keys.delete(/^Control/.test(e.code) ? 'Crouch' : e.code));
addEventListener('blur', () => {
  S?.keys.clear();
  push();
});
addEventListener('focus', push);
