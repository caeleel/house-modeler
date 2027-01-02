// Older versions, Undo and Redo
import {
  V,
  house,
  error,
  S,
  api,
  say,
  B,
  info,
  mode,
  marks,
  choices,
  undrawn,
  store,
  $,
  put,
} from './state.js';
import { past } from './units.js';
import { history } from './history.js';
import { report, kindOf } from './report.js';
import { rebuild, job } from './building.js';
import { paint } from './paint.js';
import { tintBusy, dimBusy } from './selected.js';
import { allFiles } from './files.js';
import { saving, closeNote } from './pins.js';
import { mover, unhand, busy } from './library.js';
import { listBusy, lists } from './lists.js';
import { book } from './stills.js';
import { picking } from './options.js';
import { show } from './plans.js';
import { ink } from './ink.js';

const calm = async () => {
  closeNote(true);
  unhand();
  if (mover.soon) mover.write();
  await Promise.allSettled([busy, saving, dimBusy, listBusy, tintBusy]);
};
async function reopen() {
  if (!V.file) return;
  const f = V.file,
    l = allFiles();
  if (l.length) await show(l.includes(f) ? f : l[0], l.includes(f) ? V.page : 1);
  else {
    V.d = V.file = V.sheet = null;
    paint();
  }
} // the sheet that was open may be another one there, or missing
async function travel(v) {
  const h = house,
    was = past.v;
  if ((v?.hash || null) === (was?.hash || null)) return true;
  await calm();
  if (h !== house) return true;
  const to = async w => {
    past.v = w;
    S.sel = [];
    if (w) sessionStorage[`hm:at:${h}`] = JSON.stringify(w);
    else delete sessionStorage[`hm:at:${h}`];
    await rebuild();
  };
  await to(v);
  if (h !== house) return true;
  const ok = !v || !error;
  if (!ok) await to(was);
  if (h === house) {
    book.paint();
    lists();
    await reopen();
  }
  return ok;
}
export const hist = history({
  api,
  say,
  house: () => house,
  at: () => past.v,
  travel,
  settle: calm,
  moving: () => past.turn++,
  moved: async () => {
    const h = house,
      old = past.v;
    await job;
    if (old) await travel(null);
    /* else the new version of the files, announced by the server, has built it already */ if (
      h === house
    )
      await reopen();
  },
  undo: fwd => undo(fwd),
  reveal: () => showPast(true),
});
// Cmd+Z and Cmd+Shift+Z: lines drawn on this view and changes to the house (the steps in server/history.mjs) are one row, by time (user).
let walking = Promise.resolve();
export const undo = fwd => (walking = walking.then(() => stepTo(fwd)).catch(e => say(e.message)));
async function stepTo(fwd) {
  const h = house,
    kind = kindOf(),
    m = (fwd ? undrawn : marks).findLast(m => m.mode === kind),
    none = () => say(fwd ? 'There is nothing to redo.' : 'There is nothing left to undo.');
  let o = {};
  if (!B && !past.v) {
    await calm();
    await picking;
    o = await api(`/api/steps?house=${h}`);
    if (h !== house) return;
  }
  const c = fwd ? o.redo : o.undo;
  if (m && !(c && (fwd ? c.at < (m.t || 0) : c.at > (m.t || 0)))) {
    if (fwd) {
      undrawn.splice(undrawn.lastIndexOf(m), 1);
      marks.push(m);
    } else {
      marks.splice(marks.lastIndexOf(m), 1);
      undrawn.push(m);
    }
    ink();
    report();
    return;
  }
  if (past.v) return say('This is an old version. Go back to now to undo or redo changes.');
  if (!c) return B ? null : none();
  past.turn++;
  /* files of the same name may be others now */ const r = await api('/api/history', {
    house: h,
    what: fwd ? 'redo' : 'undo',
  });
  if (h !== house) return;
  say(`${fwd ? 'Redone' : 'Undone'}: ${r.said}`, fwd ? 'Undo' : 'Redo', () => undo(!fwd));
  hist.show(r);
  const was = info.choices || {},
    now = await api(`/api/house?id=${h}`);
  if (h !== house || past.v) return; // what the files say counts now, also over flips this page remembers
  const next = {
      ...Object.fromEntries(Object.entries(choices).filter(([k]) => !Object.hasOwn(was, k))),
      ...now.choices,
    },
    other =
      JSON.stringify(Object.entries(next).sort()) !==
      JSON.stringify(Object.entries(choices).sort());
  put.picks({ key: '', set: {} });
  put.choices(next);
  store.set('choices', choices);
  info.choices = now.choices;
  if (other) rebuild();
  if (mode === 'sheets')
    job.then(() => h === house && mode === 'sheets' && reopen()).catch(() => {});
}
export function showPast(on) {
  $('past').hidden = !on;
  const b = $('histbtn');
  b.setAttribute('aria-expanded', on);
  b.title = on ? 'Hide the history' : 'Show the history';
  b.setAttribute('aria-label', b.title);
  store.set('history', on);
  if (on) hist.refresh();
}
$('histbtn').onclick = () => showPast($('past').hidden);
$('pastx').onclick = () => {
  showPast(false);
  $('histbtn').focus();
};
