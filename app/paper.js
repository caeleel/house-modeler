// The Build tab's sheets: construction documents and details
import { model, info, sub, $, house, mode } from './state.js';
import { SHEETS, hasDrawings, CSS, sheet } from './drawings.js';
import { pages as pagesOf, SHEET as PAGE } from '../kit/detail.js';
import { picture, pagePicture, DETAIL_CSS, dxf, detailFile } from './details.js';
import { LISTS } from './lists.js';
import { paperSize, paperInk } from './ink.js';

// the construction documents (drawings.js): drawn from the model whenever it changes. zoom 0 = as wide as the space for it
// the pages of the Build tab: construction documents (E1, ...) and details (D1, ..., kit/detail.js); head = the heading that starts there
export const detailOf = id => model?.details?.find(d => `D${d.ref}` === id),
  pageOf = id => pagesOf(model?.details).find(p => p.id === id),
  pages = () => [
    ...(hasDrawings(model) ? SHEETS : []).map((s, i) => ({
      ...s,
      head: !i && 'Construction documents',
    })),
    ...pagesOf(model?.details).flatMap((p, i) => [
      { id: p.id, name: p.name, head: !i && 'Details' },
      ...p.cells
        .map(c => c.D)
        .sort((a, b) => a.no - b.no)
        .map(d => ({ id: `D${d.ref}`, tag: String(d.no), name: d.name })),
    ]),
  ];
let paperZoom = 0,
  paperOf = null;
export const onPaper = () => !LISTS[sub],
  paperOpts = () => ({
    title: info.title,
    date: new Date().toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }),
    buy: info.buy,
    lights: info.lights,
  });
const paperScale = () => {
  $('paper').style.zoom =
    paperZoom ||
    (() => {
      const d = detailOf(sub),
        r = $('paperroll'),
        w = (r.clientWidth - 50) / (paperSize()[0] + 44);
      return Math.max(0.2, d ? Math.min(w, (r.clientHeight - 20) / (d.H * 96 + 112)) : w);
    })();
  $('dxfone').hidden = $('resolve').hidden = !detailOf(sub);
  $('dxfall').hidden = !detailOf(sub) && !pageOf(sub);
};
const apart = e => e.shadowRoot || e.attachShadow({ mode: 'open' }); // the sheets stand in a tree of their own, or the page's styles reach them (its svg rule made the plans 21 pixels wide)
export function paper() {
  if (mode !== 'build' || !model || !pages().some(p => p.id === sub)) return;
  const one = detailOf(sub),
    page = pageOf(sub);
  $('drawings').classList.toggle('one', !!one);
  if (one) {
    $('resolve').hidden = false;
    $('resolve')
      .querySelector('ol')
      .replaceChildren(
        ...one.resolve.map(t => {
          const l = document.createElement('li');
          l.textContent = t;
          return l;
        }),
      );
    $('resolve').querySelector('p').hidden = one.resolve.length > 0;
  }
  const k = JSON.stringify([house, sub, info.buy, info.lights]);
  if (paperOf?.k !== k || paperOf.model !== model) {
    if (paperOf && !!detailOf(paperOf.sub) !== !!one) paperZoom = 0;
    paperOf = { k, model, sub };
    apart($('paper')).innerHTML = one
      ? `<style>${DETAIL_CSS}</style>${picture(one)}`
      : page
        ? `<style>${DETAIL_CSS}</style>${pagePicture(page, paperOpts())}`
        : `<style>${CSS}</style>${sheet(model, sub, paperOpts())}`;
  }
  paperScale();
  paperInk();
}
{
  const by = f => {
    const old = +$('paper').style.zoom,
      r = $('paperroll'),
      x = (r.scrollLeft + r.clientWidth / 2) / old,
      y = (r.scrollTop + r.clientHeight / 2) / old;
    paperZoom = Math.min(4, Math.max(0.3, old * f));
    paperScale();
    r.scrollTo(x * paperZoom - r.clientWidth / 2, y * paperZoom - r.clientHeight / 2);
  };
  $('paperin').onclick = () => by(1.3);
  $('paperout').onclick = () => by(1 / 1.3);
  $('paperfit').onclick = () => {
    paperZoom = 0;
    paperScale();
  };
  new ResizeObserver(() => {
    if (!paperZoom && !$('drawings').hidden) paperScale();
  }).observe($('paperroll'));
  $('paperprint').onclick = async () => {
    const d = document.createElement('div');
    d.id = 'printing';
    const page = pageOf(sub);
    if (page) d.innerHTML = `<style>@page { size: ${PAGE.w}in ${PAGE.h}in; margin: 0; }</style>`;
    apart(d).innerHTML = page
      ? `<style>${DETAIL_CSS}</style>${pagesOf(model.details)
          .map(p => pagePicture(p, paperOpts()))
          .join('')}`
      : detailOf(sub)
        ? `<style>${DETAIL_CSS}</style>${model.details.map(d => picture(d)).join('')}`
        : `<style>${CSS}</style>${SHEETS.map(s => sheet(model, s.id, paperOpts())).join('')}`;
    document.body.append(d);
    await Promise.all(
      [...d.shadowRoot.querySelectorAll('image')].map(i => {
        const p = new Image();
        p.src = i.getAttribute('href');
        return p.decode().catch(() => {});
      }),
    );
    window.print();
    d.remove();
  };
  const save = (what, name) => {
    const a = document.createElement('a'),
      u = URL.createObjectURL(new Blob([dxf(what)], { type: 'application/dxf' }));
    a.href = u;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 10000);
  };
  $('dxfone').onclick = () => {
    const d = detailOf(sub);
    if (d)
      save(
        { D: d },
        detailFile(
          d,
          pagesOf(model.details).find(p => p.cells.some(c => c.D === d)),
        ),
      );
  };
  $('dxfall').onclick = () => {
    const d = detailOf(sub),
      page = pageOf(sub) || pagesOf(model.details).find(p => p.cells.some(c => c.D === d));
    if (page) save({ page, ...paperOpts() }, `${page.id} ${page.name}.dxf`);
  };
}
// the open sheet as a picture, for Claude
export async function paperPicture() {
  const a = $('paper').shadowRoot?.querySelector('article');
  if (!a) return null;
  const [W, H] = paperSize(),
    one = detailOf(sub) || pageOf(sub),
    k = detailOf(sub) ? 1.7 : one ? 0.7 : 1,
    w = W * k,
    h = H * k,
    i = new Image();
  i.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="${w}" height="${h}"><div xmlns="http://www.w3.org/1999/xhtml"><style>${(one ? `${DETAIL_CSS} .detail { zoom: ${k}; }` : CSS).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</style>${new XMLSerializer().serializeToString(a)}</div></foreignObject></svg>`)}`;
  await i.decode();
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);
  g.drawImage(i, 0, 0);
  return c.toDataURL('image/jpeg', 0.9);
}
