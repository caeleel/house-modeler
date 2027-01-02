// The page around the view: tabs, panels and buttons, brought in line with the house and with what is showing
import {
  B,
  $,
  house,
  info,
  model,
  error,
  mode,
  staging,
  S,
  V,
  turning,
  store,
  in3d,
  put,
} from './state.js';
import { fileUrl, past, VIDEO } from './units.js';
import { SHEET, MODEL } from './cad.js';
import { isStaged } from './staging.js';
import { pies } from './building.js';
import { selbar } from './selected.js';
import { siblings, allFiles, plain, fileList } from './files.js';
import { filmPage } from './film.js';
import { noteList } from './pins.js';
import { library } from './library.js';
import { lists } from './lists.js';
import { onPaper } from './paper.js';
import { book } from './stills.js';
import { putAway, bringBack, choose } from './options.js';
import { looks } from './looks.js';
import { layers } from './layers.js';
import { show } from './plans.js';
import { lens, height } from './lens.js';
import { ink } from './ink.js';

export function paint() {
  if (!info) return;
  const name = info.name || info.title; // as called on this computer (home.js); drawings are printed with the title
  $('title').textContent = name;
  document.title = B ? name : `${name} · House modeler`;
  const has = !!model?.walls.length;
  fileList();
  V.sheet = info.sheets[`${V.file}#${V.page}`];
  if (V.d && V.house === house && (V.sheet?.turn || 0) !== V.turn && !turning) {
    put.turning(true);
    show(V.file, V.page).finally(() => put.turning(false));
  }
  const scaled = Object.values(info.sheets).some(s => s.ptPerFt),
    li = (t, d) => {
      const l = document.createElement('li');
      l.className = d ? 'done' : '';
      l.append(...[].concat(t));
      return l;
    },
    code = document.createElement('code');
  code.textContent = 'Build this house from the plans';
  noteList();
  $('next').hidden = has;
  if (!has) {
    const h = document.createElement('h2'),
      ol = document.createElement('ol');
    h.textContent = 'Getting started';
    ol.append(
      li('Add plans, elevations and photos', info.files.length),
      li('Open the main floor plan, press Set scale, and mark a length you know', scaled),
      li(['In Claude Code, opened in the house-modeler folder, say:', code]),
    );
    $('next').replaceChildren(h, ol);
  }
  for (const b of $('tabs').children) {
    b.setAttribute('aria-selected', b.dataset.mode === mode);
    b.disabled = /walk|overview/.test(b.dataset.mode) && !has;
  }
  const sh = mode === 'sheets',
    no3d = !in3d(),
    ls = mode === 'build';
  const flat = !V.file || SHEET.test(V.file),
    cad = sh && !flat && MODEL.test(V.file),
    movie = sh && !!V.file && VIDEO.test(V.file);
  filmPage(movie);
  $('sheet').hidden = !sh || !flat || !allFiles().length;
  $('cad').hidden = $('gcad').hidden = !cad;
  $('kept').hidden = !sh || flat || cad || movie;
  $('gdraw').hidden = ls || (sh && !flat);
  if (sh && !flat && !cad && !movie) {
    $('kept').querySelector('h2').textContent = plain(V.file);
    const a = $('kept').querySelector('a');
    a.href = fileUrl(house, V.file);
    a.download = plain(V.file);
  }
  $('view').hidden = no3d;
  $('empty').hidden = !(sh && !allFiles().length);
  $('gsheet').hidden = !sh || !V.file || !flat;
  $('gsun').hidden =
    $('gexpo').hidden =
    $('gplace').hidden =
    $('gsnap').hidden =
    $('glook').hidden =
      no3d;
  if (no3d) looks(false);
  $('gstage').hidden = no3d || !isStaged(model);
  $('staging').setAttribute('aria-checked', staging);
  $('papers').hidden = !sh;
  $('decide').hidden = no3d;
  $('subtabs').hidden = !ls;
  $('lists').hidden = !ls || onPaper();
  $('drawings').hidden = !ls || !onPaper();
  library();
  $('gover').hidden = mode !== 'overview';
  $('tools').hidden = ls || (sh && !allFiles().length);
  $('error').hidden = !error;
  $('error').textContent = error
    ? `The model has an error, so this shows the last version that worked.\n${error}`
    : '';
  const l = siblings(),
    i = l.indexOf(V.file);
  $('tofilm').hidden = i < 0;
  $('pno').textContent =
    i >= 0
      ? `Picture ${i + 1} of ${l.length}`
      : V.d
        ? V.d.dxf
          ? `${V.d.dxf.pages[V.page - 1].name} (${V.page} of ${V.d.pages})`
          : `Page ${V.page} of ${V.d.pages}`
        : '';
  layers();
  $('pprev').disabled = i >= 0 ? !i : V.page <= 1;
  $('pnext').disabled = i >= 0 ? i > l.length - 2 : !V.d || V.page >= V.d.pages;
  for (const e of [$('pprev'), $('pno'), $('pnext')]) e.hidden = !V.d || (i < 0 && V.d.pages < 2);
  for (const [b, w] of [
    ['pprev', 'Previous'],
    ['pnext', 'Next'],
  ])
    $(b).setAttribute('aria-label', `${w} ${i >= 0 ? 'picture' : 'page'}`);
  $('over').disabled = !(has && V.sheet?.ptPerFt && V.sheet.origin);
  $('scale').textContent = V.sheet?.ptPerFt ? 'Reset scale' : 'Set scale';
  const lv = (model?.levels || []).filter(l => model.rooms.some(r => r.level === l.id));
  $('upto').hidden = lv.length < 2;
  $('upto').replaceChildren(
    ...lv.map(l => new Option(l === lv.at(-1) ? 'All levels' : `Up to ${l.id}`, l.id)),
  );
  $('upto').value = S.upTo && lv.some(l => l.id === S.upTo) ? S.upTo : lv.at(-1)?.id || '';
  const el = (t, x, c) => {
      const e = document.createElement(t);
      if (x) e.textContent = x;
      if (c) e.className = c;
      return e;
    },
    opts = model?.options || [],
    open = opts.filter(o => !o.decided),
    done = opts.filter(o => o.decided);
  $('choices').hidden = !open.length;
  const hide = store.get('hide eliminated') ?? true,
    tick = $('hideno').querySelector('input');
  $('hideno').hidden = !open.some(o => o.alts.some(v => v.rejected));
  tick.checked = hide;
  tick.onchange = () => {
    store.set('hide eliminated', tick.checked);
    paint();
  }; // an eliminated one that is showing stays listed
  $('options').replaceChildren(
    ...open.map(o => {
      const g = el('div', '', 'pick'),
        h = el('header'),
        k = el('button', 'Settle', 'quiet away'),
        a = el('div', '', 'alts');
      k.title = 'Keep the one showing and put this choice away';
      k.setAttribute('aria-label', `Settle ${o.id}, keeping the one showing`);
      k.onclick = () => putAway(o, k);
      h.append(el('b', o.id), k);
      a.append(
        ...o.alts
          .filter(v => !hide || !v.rejected || v.name === o.chosen)
          .map(v => {
            const x = el('button', v.label, v.rejected ? 'no' : '');
            x.setAttribute('aria-pressed', v.name === o.chosen);
            if (v.rejected) x.title = `Rejected: ${v.rejected}`;
            x.onclick = () => choose(o.id, v.name);
            const row = el('div', '', 'alt');
            row.append(x, pies.button(o, v));
            return row;
          }),
      );
      g.append(h, a);
      return g;
    }),
  );
  {
    const d = $('settled'),
      l = el('dl');
    d.hidden = !done.length;
    for (const o of done) {
      const r = el('div'),
        b = el('button', 'Unsettle', 'quiet away');
      b.title = 'Bring this choice back';
      b.setAttribute('aria-label', `Unsettle ${o.id}, bringing the choice back`);
      b.onclick = () => bringBack(o, b);
      b.hidden = !!B || !!past.v;
      r.append(
        el('dt', o.id),
        el('dd', o.alts.find(a => a.name === o.chosen)?.label || o.chosen),
        b,
      );
      l.append(r);
    }
    d.replaceChildren(
      (() => {
        const s = el('summary', 'Settled ');
        s.append(el('span', String(done.length), 'n'));
        return s;
      })(),
      l,
    );
  }
  book?.paint();
  lens();
  height();
  selbar();
  lists();
  V.draw();
  ink();
}
// make and model of a real product, for ordering it
export const product = p =>
  `${p.make} ${p.model || '(model to be confirmed)'}${p.no ? `, no. ${p.no}` : ''}`;
