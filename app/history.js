// The History column at the right (clock button at the top right): the branches of a house and the saved versions of each, kept by git in the house's own folder (server/history.mjs).
// The eye beside a version (not a click on its row, which happened by accident (user)) shows it with the same camera, straight out of git: no file changes, and nothing can be edited there. Only Undo, Redo, Save version, New branch, Switch and Delete change anything.
// Every change is kept by itself, as a step one can undo (also with Cmd+Z, `undo` in past.js); the list shows only the versions the user named (user).
// Undo and Redo walk along the steps and the lines drawn on the view as one row, by time (user; `stepTo` in past.js, `line` and `walk` in server/history.mjs). Delete (a trash can, user) asks first in the column itself; the main branch and the open one have none.
const $ = /** @type {(id: string) => any} */ (id => document.getElementById(id)),
  make = (tag, props, ...kids) => {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...kids.filter(k => k != null));
    return e;
  };
const plain = n => n[0].toUpperCase() + n.slice(1).replace(/-/g, ' '),
  day = t =>
    new Date(t).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      ...(new Date(t).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }),
    }),
  when = t =>
    `${day(t)}, ${new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`,
  files = n => `${n} file${n === 1 ? '' : 's'}`;
// travel(v): shows a version ({ hash, at, text }), or null for now; false when it does not open. settle(): waits until what is being saved is saved. moving(), moved(): the files will be, and are now, those of another branch
export function history({ api, say, house, at, travel, settle, moving, moved, undo, reveal }) {
  let H = null,
    of = null,
    busy = false,
    naming = false,
    going = null,
    again = 0;
  const dead = new Set(),
    open = new Map(),
    bar = $('oldbar');
  const seen = () => !$('past').hidden && $('past').offsetParent;
  async function load() {
    const h = house(),
      my = ++again;
    if (!h) return;
    try {
      const l = await api(`/api/history?house=${h}`);
      if (h !== house() || my !== again) return;
      H = l;
      of = h;
    } catch (e) {
      if (my === again) say(`Could not read the history: ${e.message}`);
    }
    paint();
  }
  const refresh = () => {
    if (seen()) load();
  };
  async function look(v) {
    if (busy) return;
    busy = true;
    paint();
    try {
      if (!(await travel(v))) {
        dead.add(v.hash);
        say('That version does not open with the kit as it is today.');
      }
    } catch (e) {
      say(e.message);
    } finally {
      busy = false;
      paint();
    }
  }
  async function change(data, done) {
    if (busy) return false;
    busy = true;
    paint();
    const h = house();
    const files = data.what === 'switch' || data.what === 'branch';
    try {
      await settle();
      if (files) moving();
      const l = await api('/api/history', { house: h, ...data });
      if (h !== house()) return false;
      again++;
      H = l;
      of = h;
      if (files) await moved();
      say(done);
      return true;
    } catch (e) {
      say(e.message);
      return false;
    } finally {
      busy = false;
      paint();
    }
  }
  const save = async () => {
    const note = $('vnote').value.trim();
    if (!note) {
      say('Give the version a name.');
      return $('vnote').focus();
    }
    if (await change({ what: 'save', note }, 'Version saved.')) {
      $('vnote').value = '';
      load();
    }
  };
  const branch = async () => {
    const said = $('vname').value,
      name = said
        .trim()
        .toLowerCase()
        .normalize('NFKD')
        .replace(/\p{M}/gu, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60);
    if (!name) {
      say('Give the branch a name.');
      return $('vname').focus();
    }
    if (
      await change(
        { what: 'branch', name, from: at()?.hash },
        `You are now on the new branch "${plain(name)}".`,
      )
    ) {
      naming = false;
      $('vname').value = '';
      load();
    }
  };
  const swap = b => {
    change({ what: 'switch', name: b.name }, `You are now on "${plain(b.name)}".`).then(
      ok => ok && load(),
    );
  };
  // the question before a branch is deleted, under its name. gone = the versions no other branch has
  const cut = b =>
    change(
      { what: 'delete', name: b.name, head: b.head },
      `Branch "${plain(b.name)}" deleted.`,
    ).then(ok => {
      going = null;
      if (ok) paint();
      else load();
    });
  const ask = b => {
    const keep = new Set(H.branches.filter(q => q !== b).flatMap(q => q.commits.map(c => c.hash))),
      n = b.commits.filter(c => !keep.has(c.hash)).length,
      no = () => {
        going = null;
        paint();
      };
    return make(
      'div',
      {
        className: 'sure',
        role: 'group',
        ariaLabel: `Delete ${plain(b.name)}?`,
        onkeydown: e => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            no();
          }
        },
      },
      make('p', {
        textContent: `Delete "${plain(b.name)}"? ${n ? `${n === 1 ? 'One saved version is' : `${n} saved versions are`} only on this branch and will be gone from the list.` : b.loose ? 'It has changes that are in no version and on no other branch.' : 'Everything on it is also on another branch, so nothing is lost.'}`,
      }),
      make(
        'div',
        {},
        make('button', {
          className: 'del',
          textContent: 'Delete branch',
          disabled: busy,
          onclick: () => cut(b),
        }),
        make('button', { className: 'quiet', textContent: 'Cancel', disabled: busy, onclick: no }),
      ),
    );
  };
  const start = () => {
    naming = true;
    paint();
    $('vname').focus();
  };
  const icon = (d, label, onclick) =>
    make('button', {
      className: 'icon',
      title: label,
      ariaLabel: label,
      disabled: busy,
      onclick,
      innerHTML: `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`,
    });
  const EYE =
      '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    BIN =
      '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10.3 10.5v5.5M13.7 10.5v5.5"/>';
  const row = (v, text, sub, on, title = '') =>
    make(
      'li',
      { className: 'ver', title, ariaCurrent: String(on) },
      make('div', {}, make('span', { textContent: text }), make('small', { textContent: sub })),
      on ? null : icon(EYE, v ? 'Look at this version' : 'Back to now', () => look(v)),
    );
  function paint() {
    const v = at(),
      mine = H && of === house() ? H : null;
    bar.hidden = !v;
    $('work').classList.toggle('old', !!v);
    if (v) {
      $('oldtext').textContent = `Looking at ${when(v.at)}: ${v.text}`;
      $('oldtext').title = v.text;
    }
    $('vsave').hidden = !mine?.tracked || !!v || !mine.unsaved;
    $('vclean').hidden = !mine?.tracked || !!v || !!mine.unsaved;
    $('vcount').textContent = mine?.unsaved
      ? `${files(mine.unsaved)} changed since the last version`
      : '';
    $('vcount').title = mine?.files?.join('\n') || '';
    $('vnone').hidden = !mine || mine.tracked;
    $('vstart').hidden = !!mine?.tool;
    $('vwhy').textContent = mine?.tool
      ? 'The sample house belongs to the tool and has no history of its own.'
      : 'This house keeps no versions yet.';
    const q = mine?.steps;
    $('vsteps').hidden = !mine?.tracked || !!v || !q;
    $('vundo').disabled = busy || !q?.undo;
    $('vredo').disabled = busy || !q?.redo;
    $('vundo').title = q?.undo ? `Undo: ${q.undo.text} (Cmd+Z)` : '';
    $('vredo').title = q?.redo ? `Redo: ${q.redo.text} (Cmd+Shift+Z)` : '';
    $('vlast').textContent = q?.undo ? `Last change: ${q.undo.text}` : 'Nothing to undo.';
    $('vnew').hidden = !mine?.tracked || naming || !mine.branches.length;
    $('vnew').textContent = v ? 'New branch from this version' : 'New branch';
    $('vbranch').hidden = !naming || !mine?.tracked;
    $('vfrom').textContent = v
      ? `Starts from ${when(v.at)}. The files change to that version; what you have now stays on its branch.`
      : 'Starts from now.';
    for (const b of $('past').querySelectorAll('form button, #vnew, #vstart')) b.disabled = busy;
    for (const b of bar.querySelectorAll('button')) b.disabled = busy;
    if (!mine?.tracked) return $('branches').replaceChildren();
    const rows = b => {
      const here = b.name === mine.branch,
        l = here && mine.unsaved ? [row(null, 'Now', 'Not a version yet', !v)] : [],
        base = b.from;
      for (const [i, c] of [...b.commits, ...(base ? [{ ...base, from: true }] : [])].entries()) {
        const now = here && c.hash === mine.now,
          on = v ? v.hash === c.hash : now;
        l.push(
          row(
            now ? null : c,
            c.from ? `Started from: ${c.text}` : c.text,
            `${when(c.at)}${now ? ' · now' : ''}${dead.has(c.hash) ? ' · does not open with today’s kit' : ''}`,
            on,
            c.text,
          ),
        );
      }
      return l;
    };
    $('branches').replaceChildren(
      ...mine.branches.map(b => {
        const here = b.name === mine.branch,
          go = here
            ? make('em', { textContent: 'You are here' })
            : make('button', {
                textContent: 'Switch',
                disabled: busy,
                title: 'Work on this branch: the files of the house change to it',
                onclick: e => {
                  e.preventDefault();
                  swap(b);
                },
              }),
          bin =
            here || b.name === mine.main
              ? null
              : icon(BIN, `Delete ${plain(b.name)}; asks first`, e => {
                  e.preventDefault();
                  going = b.name;
                  paint();
                  $('branches').querySelector('.sure .quiet')?.focus();
                }),
          d = make(
            'details',
            { open: going === b.name || (open.get(`${of} ${b.name}`) ?? here) },
            make('summary', {}, make('b', { textContent: plain(b.name) }), bin, go),
            going === b.name && bin ? ask(b) : null,
            make('ol', {}, ...rows(b)),
          );
        d.ontoggle = () => {
          if (going !== b.name) open.set(`${of} ${b.name}`, d.open);
        };
        return d;
      }),
    );
  }
  $('vundo').onclick = () => undo(false);
  $('vredo').onclick = () => undo(true);
  $('vsave').onsubmit = e => {
    e.preventDefault();
    save();
  };
  $('vbranch').onsubmit = e => {
    e.preventDefault();
    branch();
  };
  $('vnew').onclick = start;
  $('vcancel').onclick = () => {
    naming = false;
    paint();
  };
  $('vstart').onclick = () =>
    change({ what: 'start' }, 'Now save a first version.').then(ok => ok && load());
  $('oldnow').onclick = () => look(null);
  $('oldbranch').onclick = async () => {
    reveal();
    await load();
    start();
  };
  for (const f of ['vnote', 'vname'])
    $(f).onkeydown = e => {
      e.stopPropagation();
      if (f === 'vnote' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        save();
      }
    };
  return {
    load,
    show: l => {
      again++;
      H = l;
      of = house();
      paint();
    },
    refresh,
    paint,
    left: () => {
      naming = false;
      going = null;
    },
  };
}
