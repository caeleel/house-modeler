// Plan sheets: opening, pan, zoom, scale
import { api, house, info, V, say, store, $, marks, turning, put } from './state.js';
import { past, parseLength, feet } from './units.js';
import { remarks } from './dxf.js';
import { open, SheetView } from './sheets.js';
import { SHEET, MODEL, ModelView } from './cad.js';
import { hitNote } from './notes.js';
import { report } from './report.js';
import { paint } from './paint.js';
import { siblings } from './files.js';
import {
  noting,
  closeNote,
  draft,
  noteKey,
  editNote,
  placeEditor,
  sendNote,
  saving,
} from './pins.js';
import { layerKey } from './layers.js';
import { rule, ruler, aimAt, fix } from './rule.js';
import { ink } from './ink.js';

let openedSaid = '';
async function opened(f, p) {
  // the first look at a page of a DXF: its scale goes into sheets.json, and what is missing is said
  const D = V.d?.dxf,
    k = D?.pages[p - 1]?.ptPerFt,
    key = `${f}#${p}`,
    h = house;
  if (!D || V.file !== f || V.page !== p) return;
  if (k && !info.sheets[key]?.ptPerFt) {
    const set = { ptPerFt: +k.toFixed(6) },
      s = past.v
        ? { ...info.sheets[key], ...set }
        : await api('/api/sheet', { house: h, key, set });
    if (h === house) info.sheets[key] = s;
  }
  const r = remarks(D).filter(t => !t.startsWith('Not shown'));
  if (r.length && openedSaid !== `${h} ${f}`) {
    openedSaid = `${h} ${f}`;
    say(r.join(' '));
  }
}
export async function show(f, p) {
  if (!SHEET.test(f)) return show3d(f);
  try {
    if (/\.dxf$/i.test(f)) {
      if (V.file !== f) say('Reading the drawing…');
      const d = await open(house, f),
        was = V.file;
      V.file = f;
      layerKey(d);
      V.file = was;
    }
    await V.show(house, f, p, info.sheets[`${f}#${p}`]?.turn || 0);
    store.set('sheet', [f, p]);
    await opened(f, p);
  } catch (e) {
    say(`Could not open ${f}: ${e.message}`);
  }
  paint();
  report();
}
export let C = null; // the viewer for 3D files, made when one is first opened
async function show3d(f) {
  // a 3D file, or one that is only kept. The sheet viewer lets go of its page, so notes, scale and drawing are off
  closeNote(true);
  rule(false);
  noting(false);
  measure(false);
  if ($('draw').getAttribute('aria-pressed') === 'true') $('draw').click();
  V.token = {};
  V.d = V.sheet = null;
  V.file = f;
  V.page = 1;
  V.pts = [];
  store.set('sheet', [f, 1]);
  $('cadinfo').textContent = 'Opening…';
  paint();
  if (MODEL.test(f))
    try {
      await cadView().show(house, f);
      if (V.file === f) $('cadinfo').textContent = C.info;
    } catch (e) {
      if (V.file === f) {
        $('cadinfo').textContent = '';
        say(`Could not open ${f}: ${e.message}`);
      }
    }
  report();
}
const cadView = () => {
  if (!C) {
    C = new ModelView($('cad'));
    new ResizeObserver(() => C.draw()).observe($('stage'));
  }
  return C;
};
$('cadfit').onclick = () => C?.fit();
$('cadtop').onclick = () => C?.fit([0, 1, 0.0001]);

export function setupSheets() {
  const c = $('sheet'),
    v = new SheetView(c, () => report());
  v.dark = localStorage.hmDark === '1';
  v.ondraw = () => {
    ink();
    placeEditor();
  };
  c.addEventListener('pointerleave', () => {
    if (ruler.on && ruler.b) {
      ruler.b = null;
      ink();
    }
  });
  let d = null;
  c.tabIndex = -1; // d: the current press; d.note when it began on a note
  c.addEventListener('pointerdown', e => {
    if (!v.d) return;
    if (draft) closeNote(true);
    c.setPointerCapture(e.pointerId);
    const hit = v.tool || ruler.on ? null : hitNote(v.hits, e.offsetX, e.offsetY);
    d = {
      x: e.offsetX,
      y: e.offsetY,
      m: 0,
      key: noteKey(),
      part: hit?.part,
      note: hit && { ...hit.h.n, off: [hit.h.x - hit.h.tip[0], hit.h.y - hit.h.tip[1]] },
    };
  });
  c.addEventListener('pointermove', e => {
    if (!d && ruler.on) {
      c.style.cursor = '';
      if (v.d) aimAt([e.offsetX, e.offsetY]);
      return;
    }
    if (!d) {
      c.style.cursor = !v.tool && hitNote(v.hits, e.offsetX, e.offsetY) ? 'pointer' : '';
      return;
    }
    const x = e.offsetX - d.x,
      y = e.offsetY - d.y;
    d.m += Math.abs(x) + Math.abs(y);
    d.x = e.offsetX;
    d.y = e.offsetY;
    const n = d.note;
    if (n) {
      if (d.part === 'label') n.off = [n.off[0] + x, n.off[1] + y];
      else {
        n.at = [n.at[0] + x / v.v.k, n.at[1] + y / v.v.k];
        n.off = [n.off[0] - x, n.off[1] - y];
      }
      if (d.m > 4) {
        v.notes = v.notes.map(q => (q.id === n.id ? n : q));
        v.draw();
      }
    } else if (d.m > 4) {
      v.v.x -= x / v.v.k;
      v.v.y -= y / v.v.k;
      v.settle();
    }
  });
  c.addEventListener('pointerup', e => {
    const q = d;
    d = null;
    if (!q) return;
    if (q.note) {
      if (q.m <= 4) editNote(info.sheets[q.key].notes.find(n => n.id === q.note.id) || q.note);
      else sendNote({ house, key: q.key }, { note: q.note });
      return;
    }
    if (q.m <= 4 && ruler.on) {
      aimAt([e.offsetX, e.offsetY]);
      fix(e);
      return;
    }
    if (q.m > 4 || !v.tool) return;
    if (v.tool === 'note') {
      const at = v.toSheet(e.offsetX, e.offsetY);
      if (at[0] < 0 || at[1] < 0 || at[0] > v.size[0] || at[1] > v.size[1])
        return say('Click on the drawing itself.');
      noting(false);
      return editNote(
        {
          id: Math.random().toString(36).slice(2, 10).padEnd(6, '0'),
          at,
          off: [
            e.offsetX > c.clientWidth - 330 ? -300 : 46,
            e.offsetY > c.clientHeight - 200 ? -150 : 34,
          ],
          text: '',
        },
        true,
      );
    }
    if (v.pts.length > 1) v.pts = [];
    v.pts.push(snap(v, e));
    v.draw();
    if (v.pts.length === 2) {
      $('ask').hidden = false;
      $('asknote').textContent = '';
      $('len').value = '';
      $('len').focus();
    } else say('Now click the other end. Hold Shift to keep the line straight.');
  });
  c.addEventListener('pointercancel', () => {
    d = null;
    paint();
  });
  return v;
}
const snap = (v, e) => {
  const p = v.toSheet(e.offsetX, e.offsetY),
    a = v.pts[0];
  if (e.shiftKey && a && v.pts.length === 1) {
    if (Math.abs(p[0] - a[0]) > Math.abs(p[1] - a[1])) p[1] = a[1];
    else p[0] = a[0];
  }
  return p;
};
export function measure(on) {
  if (on) {
    rule(false);
    noting(false);
    closeNote(true);
  }
  V.tool = on ? 'scale' : null;
  V.pts = [];
  $('scale').setAttribute('aria-pressed', !!on);
  $('stage').classList.toggle('measure', !!on);
  $('ask').hidden = true;
  if (on) say('Click one end of a length you know, such as a dimension line.');
  V.draw();
}
$('scale').onclick = () => measure(!V.tool);
$('askx').onclick = () => measure(false);
$('rotate').onclick = async () => {
  if (turning || !V.d) return;
  closeNote(true);
  noting(false);
  measure(false);
  put.turning(true);
  $('rotate').disabled = true;
  const key = noteKey(),
    h = house,
    H = V.size[1];
  try {
    await saving;
    const o = await api('/api/rotate', { house: h, key, size: V.size });
    if (h !== house) return;
    put.info(await api(`/api/house?id=${h}`));
    for (const m of marks) if (m.mode === key) m.pts = m.pts.map(p => [H - p[1], p[0]]);
    ruler.clear(key);
    if (key === noteKey()) await show(V.file, V.page);
    if (o.unplaced) say('Rotated. Claude will need to line the model up with this sheet again.');
  } catch (e) {
    say(`Could not rotate: ${e.message}`);
  } finally {
    put.turning(false);
    $('rotate').disabled = false;
  }
};
$('fit').onclick = () => {
  V.fit();
  V.settle();
};
$('over').onchange = e => {
  V.overlay = e.target.checked;
  V.draw();
};
const leaf = n => {
  const l = siblings(),
    i = l.indexOf(V.file);
  if (i < 0) show(V.file, V.page + n);
  else if (l[i + n]) show(l[i + n], 1);
};
$('pprev').onclick = () => leaf(-1);
$('pnext').onclick = () => leaf(1);
$('ask').onsubmit = async e => {
  e.preventDefault();
  const ft = parseLength($('len').value),
    [a, b] = V.pts,
    L = Math.hypot(a[0] - b[0], a[1] - b[1]);
  if (!ft) return ($('asknote').textContent = 'Write it like 24\' 6", 24.5 or 7.5 m.');
  if (L < 1) return ($('asknote').textContent = 'Those two points are in the same place.');
  try {
    await api('/api/sheet', {
      house,
      key: `${V.file}#${V.page}`,
      set: { ptPerFt: +(L / ft).toFixed(5) },
    });
    put.info(await api(`/api/house?id=${house}`));
    const s = V.size.map(q => feet(q / (L / ft)));
    measure(false);
    paint();
    say(`Scale set. The whole sheet is ${s[0]} by ${s[1]}.`);
    report();
  } catch (x) {
    $('asknote').textContent = x.message;
  }
};
