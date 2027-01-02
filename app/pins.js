// Notes pinned to a spot on a sheet: click drops the arrowhead, then type
import { info, mode, V, $, house, say } from './state.js';
import { past } from './units.js';
import { report } from './report.js';
import { paint } from './paint.js';
import { measure } from './plans.js';
import { rule } from './rule.js';

export let saving = Promise.resolve(),
  draft = null; // the note being written: { house, key, n, fresh }
export const noteKey = () => (mode === 'sheets' && V.d && info ? `${V.file}#${V.page}` : null);
export function noteList() {
  const key = noteKey();
  $('notes').hidden = !key;
  if (draft && (draft.house !== house || draft.key !== key)) closeNote(true);
  const saved = (key && info.sheets[key]?.notes) || [],
    mine = draft?.key === key ? draft : null;
  V.notes = mine
    ? mine.fresh
      ? [...saved.filter(n => n.id !== mine.n.id), mine.n]
      : saved.map(n => (n.id === mine.n.id ? mine.n : n))
    : saved;
  V.editing = mine?.n.id;
  if (!key) return;
  const h = document.createElement('h2'),
    p = document.createElement('p');
  h.textContent = V.d.pages > 1 ? `Notes on page ${V.page}` : 'Notes';
  p.textContent = 'None yet. Press Add note, then click a spot on the drawing.';
  $('notes').replaceChildren(
    h,
    ...(saved.length
      ? saved.map((n, i) => {
          const b = document.createElement('button');
          b.textContent = `${i + 1}. ${n.text}`;
          b.onclick = () => {
            const [x, y] = V.toSheet(0, 0),
              W = V.c.clientWidth / V.v.k,
              H = V.c.clientHeight / V.v.k;
            if (n.at[0] < x || n.at[1] < y || n.at[0] > x + W || n.at[1] > y + H) {
              V.v.x = n.at[0] - W / 2;
              V.v.y = n.at[1] - H / 2;
              V.settle();
            }
            editNote(n);
          };
          return b;
        })
      : [p]),
  );
}
export function noting(on) {
  if (on) {
    measure(false);
    rule(false);
    if ($('draw').getAttribute('aria-pressed') === 'true') $('draw').click();
    closeNote(true);
    say('Click the spot the note is about.');
  }
  V.tool = on ? 'note' : null;
  $('addnote').setAttribute('aria-pressed', !!on);
  $('stage').classList.toggle('noting', !!on);
}
export function editNote(n, fresh = false) {
  if (draft) closeNote(true);
  draft = { house, key: noteKey(), n: { ...n }, fresh };
  $('etext').value = n.text;
  $('edel').hidden = fresh;
  $('edit').hidden = false;
  noteList();
  V.draw();
  placeEditor();
  $('etext').focus();
}
export function placeEditor() {
  if (!draft) return;
  const h = V.hits?.find(h => h.n.id === draft.n.id),
    e = $('edit');
  if (h) {
    e.style.left = `${Math.max(4, Math.min(V.c.clientWidth - 254, h.x))}px`;
    e.style.top = `${Math.max(4, Math.min(V.c.clientHeight - e.offsetHeight - 4, h.y))}px`;
  }
}
export function sendNote(d, data) {
  return (saving = saving.then(() => postNote(d, data)));
}
async function postNote(d, data) {
  try {
    if (past.v) throw new Error('this is an older version, only to look at');
    const r = await fetch('/api/note', {
        method: 'POST',
        keepalive: true,
        body: JSON.stringify({ house: d.house, key: d.key, ...data }),
      }),
      o = await r.json();
    if (!r.ok) throw new Error(o.error);
    if (d.house === house && info) {
      info.sheets[d.key] = { ...info.sheets[d.key], notes: o.notes };
      paint();
      report();
    }
  } catch (e) {
    say(`The note was not saved: ${e.message}`);
    if (!draft && !data.remove && d.house === house && d.key === noteKey())
      editNote(data.note, d.fresh);
  }
}
export function closeNote(save) {
  const d = draft;
  if (!d) return;
  draft = null;
  $('edit').hidden = true;
  const text = $('etext').value.trim(),
    was = info?.sheets[d.key]?.notes || [];
  if (save && text && (d.fresh || text !== d.n.text)) {
    const note = { ...d.n, text };
    if (info && d.house === house)
      info.sheets[d.key] = {
        ...info.sheets[d.key],
        notes: d.fresh ? [...was, note] : was.map(n => (n.id === note.id ? note : n)),
      };
    sendNote(d, { note });
  }
  paint();
}
$('addnote').onclick = () => noting(V.tool !== 'note');
$('edit').onsubmit = e => {
  e.preventDefault();
  closeNote(true);
};
$('ecancel').onclick = () => closeNote(false);
$('edel').onclick = () => {
  const d = draft;
  closeNote(false);
  sendNote(d, { remove: d.n.id });
};
$('etext').onkeydown = e => {
  if (e.isComposing) return;
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    closeNote(true);
    $('sheet').focus();
  }
  if (e.key === 'Escape') {
    e.stopPropagation();
    closeNote(false);
  }
};
for (const t of ['blur', 'pagehide'])
  addEventListener(t, () => {
    if (draft && $('etext').value.trim()) closeNote(true);
  }); // switching to the terminal saves what was typed
