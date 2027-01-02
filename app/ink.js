// Drawing on the view. Strokes stick to what they were drawn on: house feet in 3D, sheet units on plans
import { $, marks, sub, undrawn, mode, S, V, in3d, B, say, put } from './state.js';
import { SHEET as PAGE } from '../kit/detail.js';
import { kindOf, report } from './report.js';
import { noting } from './pins.js';
import { mover, unhand } from './library.js';
import { detailOf, pageOf } from './paper.js';
import { measure } from './plans.js';
import { ruler, rule } from './rule.js';

// drawings on a sheet of the Build tab lie in the sheet itself, in its own pixels (96 to an inch), so they scroll and zoom with it and `look` shows them; prints and DXF files are made anew, without them
export function paperInk() {
  const a = $('paper').shadowRoot?.querySelector('article'),
    now = marks.filter(m => m.mode === kindOf());
  $('paperclear').hidden = !now.length;
  if (!a) return;
  a.querySelector('.ink-over')?.remove();
  if (!now.length) return;
  const [w, h] = paperSize(),
    s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('class', 'ink-over');
  s.setAttribute('viewBox', `0 0 ${w} ${h}`);
  s.setAttribute(
    'style',
    'position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;pointer-events:none',
  );
  a.style.position = 'relative';
  for (const m of now) {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute(
      'd',
      `M${m.pts.map(q => q.map(v => v.toFixed(1)).join(' ')).join('L')}${m.pts.length === 1 ? 'h.1' : ''}`,
    );
    p.setAttribute(
      'style',
      'fill:none;stroke:#ff3b1f;stroke-width:2px;stroke-linecap:round;stroke-linejoin:round',
    );
    s.append(p);
  }
  a.append(s);
}
export const paperSize = () => {
  const d = detailOf(sub);
  return d ? [d.W * 96, d.H * 96] : pageOf(sub) ? [PAGE.w * 96, PAGE.h * 96] : [1632, 1056];
};
{
  const c = $('paper');
  let m = null;
  const pt = e => {
      const r = c.shadowRoot.querySelector('article').getBoundingClientRect(),
        [w, h] = paperSize();
      m.pts.push([((e.clientX - r.left) / r.width) * w, ((e.clientY - r.top) / r.height) * h]);
    },
    end = () => {
      if (m) {
        m = null;
        paperInk();
        report();
      }
    };
  c.addEventListener('pointerdown', e => {
    if (
      e.button ||
      $('draw').getAttribute('aria-pressed') !== 'true' ||
      !c.shadowRoot?.querySelector('article')
    )
      return;
    e.preventDefault();
    c.setPointerCapture(e.pointerId);
    m = { mode: kindOf(), pts: [], on: [], t: Date.now() };
    marks.push(m);
    put.undrawn(undrawn.filter(q => q.mode !== m.mode));
    pt(e);
    paperInk();
  });
  c.addEventListener('pointermove', e => {
    if (m) {
      pt(e);
      paperInk();
    }
  });
  c.addEventListener('pointerup', end);
  c.addEventListener('pointercancel', end);
  $('paperdraw').onclick = () => $('draw').click();
  $('paperclear').onclick = () => $('clear').click();
}
export function ink(g = null, w = $('stage').clientWidth, h = $('stage').clientHeight, k = 1) {
  if (mode === 'build') paperInk();
  if (!g) {
    const c = $('ink'),
      r = Math.min(devicePixelRatio, 2);
    if (!w) return;
    if (c.width !== Math.round(w * r) || c.height !== Math.round(h * r)) {
      c.width = Math.round(w * r);
      c.height = Math.round(h * r);
    }
    g = c.getContext('2d');
    g.setTransform(r, 0, 0, r, 0, 0);
    g.clearRect(0, 0, w, h);
  }
  if (mode === 'build') return;
  const now = marks.filter(m => m.mode === kindOf());
  $('clear').hidden = !now.length;
  g.strokeStyle = '#ff3b1f';
  g.lineWidth = 2.5 * k;
  g.lineCap = g.lineJoin = 'round';
  for (const m of now) {
    g.beginPath();
    let pen = 0;
    for (const p of m.pts) {
      const q =
        mode === 'sheets'
          ? [
              ((p[0] - V.v.x) * V.v.k) / $('stage').clientWidth,
              ((p[1] - V.v.y) * V.v.k) / $('stage').clientHeight,
            ]
          : S.project(p);
      if (!q) {
        pen = 0;
        continue;
      }
      g[pen ? 'lineTo' : 'moveTo'](q[0] * w, q[1] * h);
      pen = 1;
    }
    g.stroke();
  }
  const key = kindOf();
  $('unmeasure').hidden = !ruler.on || !ruler.of(key).length;
  const px = p => {
    if (mode !== 'sheets') {
      const q = S.project(p);
      return q && [q[0] * w, q[1] * h];
    }
    const f = w / $('stage').clientWidth;
    return [(p[0] - V.v.x) * V.v.k * f, (p[1] - V.v.y) * V.v.k * f];
  };
  ruler.draw(g, px, w, h, k, key);
  if (in3d()) mover.draw(g, px, k);
}
{
  const c = $('ink');
  let m = null;
  const pt = e => {
    if (mode === 'sheets') {
      m.pts.push(V.toSheet(e.offsetX, e.offsetY));
      return;
    }
    const nx = (e.offsetX / c.clientWidth) * 2 - 1,
      ny = 1 - (e.offsetY / c.clientHeight) * 2,
      h = S.pick(nx, ny);
    if (!h) {
      const near = () => {
        const c = S.pick(0, 0);
        return c ? Math.max(2, S.depth(c.at)) : 15;
      };
      if (!m.deep) m.air.push([m.pts.length, nx, ny]);
      m.pts.push(S.inAir(nx, ny, m.deep || (m.guess ||= near())));
      if (!m.on.includes('the sky')) m.on.push('the sky');
      return;
    } // in the sky, a line hangs as far away as the last thing it touched
    m.deep = Math.max(0.5, S.depth(h.at));
    for (const [i, x, y] of m.air.splice(0)) m.pts[i] = S.inAir(x, y, m.deep); // it began in the sky: now it is known how far away
    {
      m.pts.push(h.at);
      const t = `${h.part.kind} "${h.part.id}"`;
      if (!m.on.includes(t)) m.on.push(t);
    }
  };
  c.addEventListener('pointerdown', e => {
    if (mode === 'sheets' && !V.d) return;
    c.setPointerCapture(e.pointerId);
    m = { mode: kindOf(), pts: [], on: [], air: [], t: Date.now() };
    marks.push(m);
    put.undrawn(undrawn.filter(q => q.mode !== m.mode));
    pt(e);
  });
  c.addEventListener('pointermove', e => {
    if (m) {
      pt(e);
      ink();
    }
  });
  c.addEventListener('pointerup', () => {
    m = null;
    ink();
    report();
  });
}
export function drawing(on, quiet) {
  if (on === ($('draw').getAttribute('aria-pressed') === 'true')) return;
  for (const b of ['draw', 'paperdraw']) $(b).setAttribute('aria-pressed', on);
  $('stage').classList.toggle('draw', on);
  if (on) {
    rule(false);
    unhand();
    if (V.tool) {
      noting(false);
      measure(false);
    }
    if (!quiet)
      say(
        mode === 'build'
          ? 'Draw on the sheet. Claude can see it. Cmd+Z takes back the last line or change.'
          : B
            ? 'Draw on the view. Your guests can see it. Cmd+Z or Ctrl+Z takes back the last line.'
            : 'Draw on the view. Claude can see it. Cmd+Z takes back the last line or change.',
      );
  }
}
$('draw').onclick = () => drawing($('draw').getAttribute('aria-pressed') !== 'true');
$('clear').onclick = () => {
  put.marks(marks.filter(m => m.mode !== kindOf()));
  if ($('draw').getAttribute('aria-pressed') === 'true') $('draw').click();
  ink();
  report();
};
