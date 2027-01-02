// The album: the photos of the photobook one at a time, in the place of the view: over the toolbar, the height slider and the navigation pane, with the list of photos still beside it, or without when the side panel is shut (user).
// Opened by a click on a photo in the Photobook tab; arrow keys, the buttons or a click on the left or right half turn the page, Esc closes it.
const make = (tag, props, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
const KEYS = {
  ArrowLeft: -1,
  ArrowUp: -1,
  PageUp: -1,
  ArrowRight: 1,
  ArrowDown: 1,
  PageDown: 1,
  Home: -1e9,
  End: 1e9,
};
// stage: what it covers. url(photo) = where its picture is, on(photo or null): which one is open now
export function album(stage, url, on) {
  let box = null,
    list = [],
    at = 0;
  const img = make('img', { alt: '' }),
    count = make('span', { className: 'count' }),
    button = (c, text, name, fn) =>
      make('button', {
        type: 'button',
        className: c,
        textContent: text,
        title: name,
        ariaLabel: name,
        onclick: fn,
      }),
    prev = button('prev', '‹', 'Previous photo', () => turn(-1)),
    next = button('next', '›', 'Next photo', () => turn(1)),
    shut = button('x', '×', 'Close (Esc)', () => close());
  img.onclick = e => turn(e.offsetX < img.clientWidth / 2 ? -1 : 1);
  function show() {
    const src = url(list[at]);
    if (img.getAttribute('src') !== src) img.src = src;
    img.alt = `Photo ${at + 1}`;
    count.textContent = `${at + 1} of ${list.length}`;
    prev.disabled = !at;
    next.disabled = at === list.length - 1;
    for (const k of [at - 1, at + 1]) if (list[k]) new Image().src = url(list[k]); // so the next one is there at once
    on(list[at]);
  }
  function turn(by) {
    const to = Math.max(0, Math.min(list.length - 1, at + by));
    if (to === at) return;
    at = to;
    show();
  }
  // the keys of the view behind it, walking and all, rest meanwhile
  function keys(e) {
    if (
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      /^(Tab|Enter| |Shift)$/.test(e.key) ||
      e.target.closest?.('input, textarea, select, dialog, [contenteditable]')
    )
      return;
    e.stopPropagation();
    if (e.key === 'Escape') close();
    else if (KEYS[e.key]) turn(KEYS[e.key]);
    else return;
    e.preventDefault();
  }
  function open(photos, photo) {
    if (!photos.length) return;
    list = photos;
    at = Math.max(0, list.indexOf(photo));
    if (!box) {
      box = make('section', { id: 'album', ariaLabel: 'Album', tabIndex: -1 });
      box.append(img, prev, next, count, shut);
      stage.append(box);
      addEventListener('keydown', keys, true);
    }
    show();
    box.focus({ preventScroll: true });
  }
  function close() {
    if (!box) return;
    box.remove();
    box = null;
    removeEventListener('keydown', keys, true);
    on(null);
  }
  // photos were added, moved or taken out: the same one stays, or the one that took its place
  function update(photos) {
    if (!box) return;
    if (!photos.length) return close();
    const k = photos.indexOf(list[at]);
    at = k >= 0 ? k : Math.min(at, photos.length - 1);
    list = photos;
    show();
  }
  return { open, close, update };
}
