// The list of houses on the start page. Each can be given another name (user: two copies of one project could not be told apart). That name is kept on this computer only (.viewer/names.json): the title in the house's code is printed on its drawings and travels with its repo, so it stays.
// As long as two houses have the same name, their folders are shown as well.
const make = (tag, props, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
const PENCIL =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 19.5l1-4.2L16.3 4.5l3.2 3.2L8.7 18.5zM14 6.8l3.2 3.2"/></svg>';
export function houses(ul, { api, open }) {
  let all = [];
  const state = h =>
      h.hasModel
        ? 'Modelled'
        : h.files.length
          ? `${h.files.length} file${h.files.length > 1 ? 's' : ''}, not modelled yet`
          : 'Empty',
    row = h => {
      const li = make('li', {}),
        same = all.filter(o => o.name === h.name).length > 1,
        go = make(
          'button',
          { className: 'go', onclick: () => open(h.id) },
          make('strong', { textContent: h.name }),
          make('span', { textContent: same ? `${h.id} · ${state(h)}` : state(h) }),
        ),
        edit = make('button', {
          className: 'icon',
          innerHTML: PENCIL,
          title: 'Rename',
          ariaLabel: `Rename ${h.name}`,
          onclick: () => rename(li, h),
        });
      li.dataset.id = h.id;
      li.append(go, edit);
      return li;
    },
    paint = focus => {
      ul.replaceChildren(...all.map(row));
      if (focus) [...ul.children].find(l => l.dataset.id === focus)?.lastChild.focus();
    };
  function rename(li, h) {
    const input = make('input', {
        value: h.name,
        maxLength: 80,
        ariaLabel: 'Name',
        autocomplete: 'off',
      }),
      note = make('p', {
        textContent:
          h.title === h.name
            ? 'Only on this computer. Empty = its own name.'
            : `Only on this computer. Empty = its own name, ${h.title}.`,
      }),
      form = make(
        'form',
        {},
        input,
        make('button', { className: 'primary', textContent: 'Rename' }),
        make('button', { type: 'button', textContent: 'Cancel', onclick: () => paint(h.id) }),
        note,
      );
    form.onsubmit = async e => {
      e.preventDefault();
      try {
        Object.assign(h, await api('/api/name', { house: h.id, name: input.value }));
        paint(h.id);
      } catch (x) {
        note.textContent = `Could not rename it: ${x.message}`;
      }
    };
    form.onkeydown = e => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      paint(h.id);
    };
    li.replaceChildren(form);
    input.select();
  }
  return l => {
    all = l.sort((a, b) => b.at - a.at);
    paint();
  };
}
