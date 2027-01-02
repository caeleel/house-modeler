// The files in Plans, under headings once any is sorted (files.json), and adding new ones. Double-clicking a name (or F2) renames it or moves it to another heading
import {
  info,
  V,
  $,
  mode,
  renaming,
  store,
  api,
  house,
  marks,
  turning,
  say,
  B,
  put,
} from './state.js';
import { filmOf, VIDEO, readAs } from './units.js';
import { SHEET, MODEL } from './cad.js';
import { report } from './report.js';
import { paint } from './paint.js';
import { saving, closeNote } from './pins.js';
import { go } from './tabs.js';
import { show, C } from './plans.js';

const GROUPS = [
    'Plans',
    'Elevations',
    'Sections',
    'Site diagrams',
    'Site photos',
    'Precedents',
    'Product specs',
  ],
  UNSORTED = 'Not sorted yet'; // the usual headings, in this order; others in files.json follow
let shown = false,
  last = {};
export const stillsOf = f => (info.stills?.[f] || []).map(n => `stills/${f}/${n}`),
  siblings = () => stillsOf(filmOf(V.file)),
  allFiles = () => [
    ...info.files,
    ...(info.working || []),
    ...Object.keys(info.stills || {}).flatMap(stillsOf),
  ],
  plain = f => f.replace(/^(working|stills\/[^/]+)\//, '');
export function fileList() {
  if (renaming && allFiles().includes(renaming)) return;
  put.renaming(null); // not while a name is being typed
  const row = f => {
    const d = document.createElement('div'),
      b = document.createElement('button'),
      small = t => {
        const s = document.createElement('small');
        s.textContent = t;
        b.append(s);
      },
      on = mode === 'sheets' && (V.file === f || filmOf(V.file) === f);
    b.textContent = plain(f);
    const ns = Object.entries(info.sheets)
      .filter(([k, v]) => v.notes?.length && k.slice(0, k.lastIndexOf('#')) === f)
      .map(([k]) => +k.slice(k.lastIndexOf('#') + 1))
      .sort((a, c) => a - c);
    if (ns.length) small(/\.pdf$/i.test(f) ? `Notes on page ${ns.join(', ')}` : 'Has notes');
    if (!SHEET.test(f))
      small(
        MODEL.test(f)
          ? '3D file'
          : VIDEO.test(f)
            ? `Video${info.stills?.[f]?.length ? `, ${info.stills[f].length} picture${info.stills[f].length > 1 ? 's' : ''}` : ''}`
            : 'Kept for the record',
      );
    b.setAttribute('aria-current', String(on));
    b.title = f.startsWith('working/')
      ? 'Double-click to rename'
      : 'Double-click to rename or move to another group';
    b.onclick = e => {
      const twice = e.detail > 0 && last.f === f && e.timeStamp - last.t < 500;
      last = twice ? {} : { f, t: e.timeStamp };
      if (twice) return rename(f, d);
      if (on && V.file === f) return;
      go('sheets');
      show(f, 1);
    }; // counted here, since the first click redraws the list and a dblclick would get lost
    b.onkeydown = e => {
      if (e.key === 'F2') {
        e.preventDefault();
        rename(f, d);
      }
    };
    d.append(b);
    return d;
  };
  const G = info.groups || {},
    by = Map.groupBy(info.files, f => G[f] || UNSORTED),
    names = [...new Set([UNSORTED, ...GROUPS, ...by.keys()])].filter(n => by.has(n)),
    closed = store.get('closed') || [];
  const L = names.every(n => n === UNSORTED)
    ? info.files.map(row)
    : names.map(n => {
        const d = document.createElement('details'),
          s = document.createElement('summary'),
          here = mode === 'sheets' && by.get(n).includes(filmOf(V.file) || V.file);
        d.className = 'group';
        s.textContent = n;
        d.open = here || !closed.includes(n);
        s.onclick = () => {
          const c = new Set(store.get('closed') || []);
          d.open ? c.add(n) : c.delete(n);
          store.set('closed', [...c]);
        };
        d.append(s, ...by.get(n).map(row));
        return d;
      });
  if (info.working?.length) {
    const d = document.createElement('details'),
      s = document.createElement('summary');
    s.textContent = `Claude's working pictures (${info.working.length})`;
    d.open = shown || (mode === 'sheets' && !!V.file?.startsWith('working/'));
    d.ontoggle = () => (shown = d.open);
    d.append(s, ...info.working.map(row));
    L.push(d);
  }
  $('files').replaceChildren(...L);
}
function rename(f, row) {
  closeNote(true);
  put.renaming(f);
  const ext = f.match(/\.[^.]*$/)[0],
    form = document.createElement('form'),
    i = document.createElement('input'),
    ok = document.createElement('button'),
    no = document.createElement('button');
  i.value = plain(f).slice(0, -ext.length);
  i.maxLength = 90;
  i.setAttribute('aria-label', 'New name');
  ok.textContent = 'Save';
  ok.className = 'primary';
  no.type = 'button';
  no.textContent = 'Cancel';
  const done = () => {
    put.renaming(null);
    paint();
  };
  no.onclick = done;
  i.onkeydown = e => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      done();
    }
  };
  const g = document.createElement('select'),
    was = info.groups?.[f] || '';
  g.setAttribute('aria-label', 'Group');
  g.append(
    new Option(UNSORTED, ''),
    ...[...new Set([...GROUPS, ...Object.values(info.groups || {})])].map(n => new Option(n, n)),
  );
  g.value = was;
  g.onkeydown = i.onkeydown;
  form.append(i, ...(info.groups && !f.startsWith('working/') ? [g] : []), ok, no);
  row.replaceChildren(form);
  i.focus();
  i.select();
  form.onsubmit = async e => {
    e.preventDefault();
    if (turning) return;
    const h = house;
    put.turning(true);
    ok.disabled = true;
    try {
      // `turning` also keeps an update from reopening the file under its old name
      await saving;
      const n = (await api('/api/rename', { house: h, file: f, name: i.value })).file;
      if (g.value !== was) await api('/api/group', { house: h, file: n, group: g.value });
      const fresh = await api(`/api/house?id=${h}`);
      if (h !== house) return;
      put.info(fresh);
      for (const m of marks)
        if (m.mode.slice(0, m.mode.lastIndexOf('#')) === f)
          m.mode = n + m.mode.slice(m.mode.lastIndexOf('#'));
      if (filmOf(V.file) === f) {
        V.file = `stills/${n}/${plain(V.file)}`;
        store.set('sheet', [V.file, 1]);
      }
      if (V.file === f) {
        V.file = n;
        if (C?.key === `${readAs(h)}/${f}`) C.key = `${readAs(h)}/${n}`;
        store.set('sheet', [n, V.page]);
      }
      put.renaming(null);
      paint();
      report();
    } catch (x) {
      say(`Could not save that: ${x.message}`);
      ok.disabled = false;
      i.focus();
    } finally {
      put.turning(false);
    }
  };
}
async function addFiles(fs) {
  if (B) return;
  let last = null;
  for (const f of fs) {
    say(`Adding ${f.name}…`);
    try {
      last = (await api(`/api/upload?house=${house}&name=${encodeURIComponent(f.name)}`, f)).name;
      say(`Added ${last}`);
    } catch (e) {
      say(`${f.name}: ${e.message}`);
    }
  }
  put.info(await api(`/api/house?id=${house}`));
  paint();
  if (last && !V.file) {
    go('sheets');
    await show(info.files.find(f => /\.pdf$/i.test(f)) || last, 1);
  }
  report();
}
$('add').onclick = $('add2').onclick = () => $('file').click();
$('file').onchange = e => {
  addFiles([...e.target.files]);
  e.target.value = '';
};
addEventListener('dragover', e => {
  if (!e.dataTransfer.types.includes('Files')) return;
  e.preventDefault();
  if (house) $('stage').classList.add('drop');
});
addEventListener('dragleave', e => {
  if (!e.relatedTarget) $('stage').classList.remove('drop');
});
addEventListener('drop', e => {
  e.preventDefault();
  $('stage').classList.remove('drop');
  if (house && e.dataTransfer.files.length) addFiles([...e.dataTransfer.files]);
});
