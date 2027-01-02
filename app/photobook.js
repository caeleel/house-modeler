// The Photobook tab beside the choices: pictures the user snapped in Walk and Overview, in the order they print, each on a page of 11 x 17.
// The pictures and their order (photobook.json) are in the house's photobook/ folder; the server deletes what was taken out a minute later, so Undo can bring it back.
// A printed page is as large as most printers can print it: 1/4" stays white at the edges, without a frame or a further margin (user).
// A photo is only the picture, in whatever look is on: the middle of the view in the shape of the page, which dark bars mark (`#frame`, never in the picture). It is drawn anew at 200 dots to an inch (`still` in scene-pictures.js), but in lifelike light it is cut out of the sharpened picture on the screen (`still` in photo.js), so it takes no extra time (user).
// Only while this tab is open in Walk, a slider at the right edge sets how high the camera stands, 6" to 12' above the floor; elsewhere the view goes back to eye height (user; `height` in lens.js).
import { folder } from './units.js';
import { album } from './album.js';
const $ = /** @type {(id: string) => any} */ (id => document.getElementById(id)),
  make = (tag, props, ...kids) => {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...kids);
    return e;
  };
export function photobook({ api, say, house, info }) {
  let job = Promise.resolve(),
    drawn = '',
    moving = null;
  const list = () => info()?.photobook || [],
    url = f => `/houses/${folder(house())}/photobook/${encodeURIComponent(f)}`;
  const pages = album($('stage'), url, f => {
    for (const li of $('shots').children) {
      const is = li.dataset.file === f;
      if (is && !li.classList.contains('open')) li.scrollIntoView({ block: 'nearest' });
      li.classList.toggle('open', is);
    }
  });
  // one change after the other, each made to the list as it is by then
  const change = (what, fn) =>
    (job = job
      .then(async () => {
        const h = house(),
          r = await fn(h);
        if (r && h === house()) {
          info().photobook = r.photobook;
          paint();
        }
        return r;
      })
      .catch(e => {
        say(`Could not ${what}: ${e.message}`);
        paint(true);
      }));
  const order = (what, next) =>
    change(what, h => {
      const now = list(),
        to = next([...now]);
      return to && to.join('\n') !== now.join('\n')
        ? api('/api/photobook', { house: h, order: to })
        : null;
    });
  const add = blob => change('keep the photo', h => api(`/api/snap?house=${h}`, blob)),
    refresh = () => change('read the photobook', h => api(`/api/house?id=${h}`));
  const undo = (text, was) =>
    say(text, 'Undo', () =>
      order('bring it back', now => [...was, ...now.filter(f => !was.includes(f))]),
    );
  const remove = async f => {
    const was = list(),
      r = await order('remove the photo', now => now.filter(g => g !== f));
    if (r) undo('Photo removed.', was);
  };
  const clear = async () => {
    const was = list(),
      r = await order('clear the photobook', () => []);
    if (r) undo('Photobook cleared.', was);
  };
  const step = async (f, by) => {
    await order('move the photo', now => {
      const i = now.indexOf(f),
        k = i + by;
      if (i < 0 || k < 0 || k >= now.length) return null;
      now.splice(i, 1);
      now.splice(k, 0, f);
      return now;
    });
    const row = [...$('shots').children].find(l => l.dataset.file === f),
      b = row?.querySelector(by < 0 ? '.up' : '.down');
    (b?.disabled ? row.querySelector(by < 0 ? '.down' : '.up') : b)?.focus();
  };
  const row = (f, i, all) => {
    const n = i + 1,
      button = (c, text, name, fn, off) =>
        make('button', {
          className: c,
          textContent: text,
          title: name,
          ariaLabel: `${name}: photo ${n}`,
          onclick: fn,
          disabled: !!off,
        });
    const li = make(
      'li',
      { draggable: true },
      make('img', {
        src: url(f),
        alt: `Photo ${n}`,
        title: 'Open in the album',
        role: 'button',
        tabIndex: 0,
        draggable: false,
        decoding: 'async',
        onclick: () => pages.open(all, f),
        onkeydown: e => e.key === 'Enter' && pages.open(all, f),
      }),
      make('span', { className: 'n', textContent: n }),
      make(
        'div',
        {},
        button('up', '↑', 'Move up', () => step(f, -1), !i),
        button('down', '↓', 'Move down', () => step(f, 1), n === all.length),
        button('x', '×', 'Remove', () => remove(f)),
      ),
    );
    li.dataset.file = f;
    li.ondragstart = e => {
      moving = li;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', '');
      setTimeout(() => li.classList.add('moving'));
    };
    li.ondragend = e => {
      moving = null;
      li.classList.remove('moving');
      if (e.dataTransfer.dropEffect === 'none') return paint(true);
      const to = [...$('shots').children].map(l => l.dataset.file);
      order('move the photo', now => [
        ...to.filter(f => now.includes(f)),
        ...now.filter(f => !to.includes(f)),
      ]);
    };
    return li;
  };
  $('shots').ondragover = e => {
    if (!moving) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    const next =
      [...$('shots').children].find(l => {
        if (l === moving) return false;
        const r = l.getBoundingClientRect();
        return e.clientY < r.top + r.height / 2;
      }) || null;
    if (next !== moving.nextElementSibling) $('shots').insertBefore(moving, next);
  }; // the row moves along under the pointer
  $('shots').ondrop = e => {
    if (moving) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  function paint(again) {
    const l = list(),
      key = JSON.stringify([folder(house()), l]);
    if (moving || (!again && key === drawn)) return;
    drawn = key;
    $('shotn').textContent = l.length || '';
    $('noshots').hidden = !!l.length;
    $('shotbar').hidden = !l.length;
    $('shots').replaceChildren(...l.map(row));
    pages.update(l);
  }
  async function print() {
    await job;
    const l = list();
    if (!l.length) return;
    const d = make('div', { id: 'printing' }),
      b = $('shotprint');
    b.disabled = true;
    say('Preparing the pages…');
    try {
      const pics = l.map(f => make('img', { src: url(f), alt: '' }));
      d.append(...pics.map(i => make('div', { className: 'plate' }, i)));
      await Promise.all(pics.map(i => i.decode()));
      document.body.append(d);
      say('');
      window.print();
    } catch (e) {
      say(`Could not print: ${e.message}`);
    } finally {
      d.remove();
      b.disabled = false;
    }
  }
  $('shotprint').onclick = print;
  $('shotclear').onclick = clear;
  return { add, refresh, paint, print, close: pages.close, size: () => list().length };
}
