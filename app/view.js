// The 3D view: drag to look, click to select
import { B, $, house, mode, marks, sayT, say, model, V, P, log, in3d, put } from './state.js';
import { Scene } from './scene.js';
import { Photo } from './photo.js';
import { circuitOf } from './wiring.js';
import { push, report } from './report.js';
import { pies } from './building.js';
import { selbar, hooks } from './selected.js';
import { mover, placing, follow, drop } from './library.js';
import { nextOf } from './options.js';
import { level, FOV } from './lens.js';
import { ruler, aimAt, again, fix } from './rule.js';
import { ink } from './ink.js';

// The browser can take the graphics chip away from the page, mostly when memory is short, and then refuses it for up to two minutes. The page waits for it and loads again by itself, at the same spot; not twice within three minutes, nor over unsaved drawings: then a button does it
export let lost = false;
function graphicsLost() {
  if (lost) return;
  lost = true;
  const again = async () => {
      await push();
      if (house) sessionStorage.hmMode = mode;
      location.reload();
    },
    tell = (t, b) => {
      say(t, 'Reload', again, true);
      clearTimeout(sayT);
      if (!b) $('status').querySelector('button')?.remove();
    };
  const auto =
    !B &&
    !marks.length &&
    (!house /* refused right at the start: nothing heavy has run yet */ ||
      !(Date.now() - sessionStorage.hmLost < 180000));
  if (!auto)
    return tell(
      'The browser took the graphics chip away, probably because memory is short. Your files are safe. Closing other tabs or apps helps.',
      true,
    );
  tell(
    'The browser took the graphics chip away, probably because memory is short. Your files are safe. The page comes back by itself, within two minutes.',
  );
  const t = setInterval(() => {
    if (document.hidden || !document.createElement('canvas').getContext('webgl2')) return;
    clearInterval(t);
    sessionStorage.hmLost = Date.now();
    again();
  }, 4000);
}
export function setup3d() {
  $('view').addEventListener('webglcontextlost', graphicsLost);
  let made;
  try {
    made = new Scene($('view'), () => {
      report();
    });
    made.soft.onSay = m => {
      log.say(m);
      if (m.job === 'pie') pies.progress(m.part);
    };
  } catch (e) {
    graphicsLost();
    throw e;
  }
  const c = $('view'),
    s = made;
  c.tabIndex = 0;
  c.addEventListener('contextmenu', e => {
    if (e.ctrlKey) e.preventDefault();
  });
  /* a click while crouching is a right click on a Mac */ s.ondraw = () => {
    ink();
    if (ruler.on && in3d()) again();
    mover.again(ruler.shift);
  };
  s.onLamps = () => {
    hooks.dim?.();
    hooks.wires?.();
  };
  s.onlevel = level;
  put.P(
    new Photo(s, c, $('photo'), (t = '', bad) => {
      const b = $('photobtn');
      b.title = t || 'Lifelike light (P)';
      b.toggleAttribute('data-busy', /…$/.test(t));
      b.setAttribute('aria-pressed', P?.on && !bad);
      if (bad) say(bad);
    }),
  );
  let d = null;
  const n = e => [(e.offsetX / c.clientWidth) * 2 - 1, 1 - (e.offsetY / c.clientHeight) * 2];
  // the arms and the arc on a selected thing: taken before anything else sees the pointer, so that the view does not turn along
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'])
    c.addEventListener(
      t,
      e => {
        if (t === 'pointerdown' ? e.button || e.ctrlKey || !mover.press(...n(e)) : !mover.dragging)
          return;
        e.stopImmediatePropagation();
        if (t === 'pointerdown') {
          c.setPointerCapture(e.pointerId);
          c.focus();
          c.style.cursor = 'grabbing';
        } else if (t === 'pointermove') mover.drag(...n(e), e.shiftKey);
        else {
          c.style.cursor = '';
          if (t === 'pointerup') mover.release();
          else mover.cancel();
        }
      },
      true,
    );
  c.addEventListener('pointerdown', e => {
    d = { x: e.clientX, y: e.clientY, m: 0 };
    c.setPointerCapture(e.pointerId);
    c.focus();
  });
  let look = 0;
  c.addEventListener('pointermove', e => {
    if (!d) {
      if (!look) {
        const q = n(e);
        look = requestAnimationFrame(() => {
          look = 0;
          if (placing) follow(q);
          else if (mover.on) mover.hover(...q, ruler.shift);
          else if (ruler.on) {
            if (!d) aimAt(q);
          } else if (!d)
            c.style.cursor = mover.over(...q) ? 'grab' : s.handle(...q) ? 'pointer' : '';
        });
      }
      return;
    }
    const x = e.clientX - d.x,
      y = e.clientY - d.y;
    d.m += Math.abs(x) + Math.abs(y);
    d.x = e.clientX;
    d.y = e.clientY;
    if (mode === 'walk' && d.m > 4) {
      const k =
        0.0035 *
        Math.min(1, Math.tan((s.cam.fov * Math.PI) / 360) / Math.tan((FOV.walk * Math.PI) / 360));
      /* zoomed in, the view turns slower */ s.yaw += x * k;
      s.pitch = Math.max(-1.5, Math.min(1.5, s.pitch + y * k));
      s.aim();
      report();
    }
  });
  c.addEventListener('pointerup', e => {
    if (d && d.m <= 4 && mover.on) {
      c.style.cursor = '';
      mover.click(...n(e), e.shiftKey);
    } else if (d && d.m <= 4 && ruler.on) {
      aimAt(n(e));
      fix(e);
    } else if (d && d.m <= 4) {
      const h = !placing && !e.shiftKey && s.handle(...n(e)); // a click on a handle opens; with Shift it selects, like any other click
      if (h?.sets) nextOf(h.sets);
      else if (h?.paddle) {
        const c = circuitOf(model, h.paddle);
        if (!c) say('This switch has no job yet.');
        else say(`${c.name}: ${s.flipCircuit(c) ? 'on' : 'off'}`);
      } else if (h) {
        const m = s.operate(h);
        if (m) say(m);
      } else if (s.clean) {
        /* no outlines in the clean view, so nothing to select */
      } else if (placing) drop(n(e));
      else if (!B?.guest) {
        s.select(s.pick(...n(e)), e.shiftKey);
        selbar();
      }
    }
    d = null;
  });
  c.addEventListener('pointercancel', () => (d = null));
  new ResizeObserver(() => {
    s.resize();
    V?.draw();
    ink();
  }).observe($('stage'));
  return s;
}
$('work').addEventListener('click', e => {
  if (
    e.detail &&
    in3d() &&
    document.activeElement?.tagName === 'BUTTON' &&
    e.target.closest('button')
  )
    $('view').focus({ focusVisible: false });
}); // so Space rises after a click on a button, instead of pressing it again
