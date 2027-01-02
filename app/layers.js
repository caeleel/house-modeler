// The layers of a DXF
import { V, store, $, house, mode } from './state.js';
import { remarks } from './dxf.js';
import { show } from './plans.js';

// a DXF: its layers, on or off as the file has them until the user changes one (kept in the browser), and its scale, which comes from the file
export const layerKey = d => {
  const mine = store.get('layers')?.[V.file] || {},
    D = d.dxf;
  D.on = new Set(Object.keys(mine).filter(k => mine[k]));
  D.off = new Set(Object.keys(mine).filter(k => !mine[k]));
  return D;
};
let layersFor = '',
  layersOpen = false;
export function layers() {
  const D = mode === 'sheets' && V.d?.dxf;
  $('layerbtn').hidden = $('darkbtn').hidden = !D;
  $('darkbtn').setAttribute('aria-pressed', !!V.dark);
  $('layerbtn').setAttribute('aria-pressed', !!D && layersOpen);
  $('layers').hidden = !D || !layersOpen;
  if (!D || !layersOpen) {
    layersFor = '';
    return;
  }
  const mine = store.get('layers')?.[V.file] || {},
    on = l => mine[l.name] ?? l.on,
    key = JSON.stringify([house, V.file, V.d.pages, mine, V.dark]);
  if (key === layersFor) return;
  layersFor = key;
  const set = (L, v) => {
      store.set('layers', {
        ...store.get('layers'),
        [V.file]: { ...mine, ...Object.fromEntries(L.map(l => [l.name, v])) },
      });
      layers();
      show(V.file, V.page);
    },
    row = (name, L, color) => {
      const e = document.createElement('label'),
        i = document.createElement('input'),
        n = L.filter(on).length;
      i.type = 'checkbox';
      i.checked = n > 0;
      i.indeterminate = n > 0 && n < L.length;
      i.onchange = () => set(L, i.checked);
      e.append(i);
      if (color) {
        const c = document.createElement('i');
        c.style.background = color;
        e.append(c);
      } else e.className = 'all';
      e.append(name);
      return e;
    };
  const groups = Map.groupBy(D.layers, l => (l.name.includes('|') ? l.name.split('|')[0] : '')),
    P = remarks(D).map(t => {
      const p = document.createElement('p');
      p.textContent = t;
      return p;
    }),
    top = $('layerlist').scrollTop;
  $('layerlist').replaceChildren(
    ...P,
    ...[...groups]
      .sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([g, L]) => [
        row(g ? `Xref: ${g}` : 'This drawing', L),
        ...L.map(l => row(g ? l.name.slice(g.length + 1) : l.name, [l], V.dark ? l.dark : l.color)),
      ]),
  );
  $('layerlist').scrollTop = top;
}
$('darkbtn').onclick = () => {
  V.dark = !V.dark;
  localStorage.hmDark = V.dark ? '1' : '';
  layers();
  show(V.file, V.page);
}; // for every house
$('layerbtn').onclick = () => {
  layersOpen = !layersOpen;
  layers();
};
$('layerx').onclick = () => {
  layersOpen = false;
  layers();
};
