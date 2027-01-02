// The list of houses, and opening one
import { $, api, house, B, info, model, mode, S, V, store, in3d, say, put } from './state.js';
import { houses } from './home.js';
import { loading } from './loading.js';
import { past } from './units.js';
import { push } from './report.js';
import { rebuild } from './building.js';
import { allFiles } from './files.js';
import { closeNote } from './pins.js';
import { unhand } from './library.js';
import { LISTS } from './lists.js';
import { book } from './stills.js';
import { sideTab, panel } from './side.js';
import { go } from './tabs.js';
import { show, setupSheets } from './plans.js';
import { hist, showPast } from './past.js';
import { setup3d } from './view.js';
import { ruler, rule } from './rule.js';

const homes = houses($('list'), { api, open: id => (location.hash = id) });
export async function route() {
  const wait = loading();
  try {
    await enter(wait);
  } finally {
    wait.done(!house);
  }
}
async function enter(wait) {
  closeNote(true);
  unhand();
  past.v = null;
  hist.left();
  hist.paint();
  const id = B ? B.info.id : decodeURIComponent(location.hash.slice(1));
  if (!id) {
    book?.close();
    put.house(null);
    put.info(put.model(null));
    $('work').hidden = true;
    $('home').hidden = false;
    document.title = 'House modeler';
    homes(await api('/api/houses'));
    $('newname').focus();
    return push();
  }
  $('home').hidden = true;
  $('work').hidden = false;
  S ?? put.S(setup3d());
  V ?? put.V(setupSheets());
  book?.close();
  put.house(id);
  put.model(null);
  put.error(null);
  put.marks([]);
  put.undrawn([]);
  ruler.done = [];
  rule(false);
  S.sel = [];
  S.gone = null;
  S.model = null;
  S.open.clear();
  S.levels.clear();
  V.d = V.file = V.model = V.sheet = null;
  V.pts = [];
  put.high(null);
  put.choices(store.get('choices') || { ...B?.info.choices });
  put.picks({ key: '', set: {} });
  if (!B?.guest) put.staging(store.get('staging') ?? true);
  panel(store.get('side') !== false);
  sideTab(store.get('side tab'));
  if (!B) showPast(!!store.get('history'));
  $('remtext').value = '';
  put.sub(LISTS[store.get('list')] ? store.get('list') : 'reminders');
  put.doneOpen({});
  try {
    put.info(await api(`/api/house?id=${id}`));
  } catch {
    location.hash = '';
    return;
  }
  if (B) {
    put.mode(store.get('mode') || 'walk');
    await rebuild();
    if (model?.walls.length) go(mode);
    return;
  }
  try {
    past.v = JSON.parse(sessionStorage[`hm:at:${id}`] || 'null');
  } catch {}
  if (past.v) {
    try {
      put.info(await api(`/api/house?id=${id}`));
    } catch {
      past.v = null;
    }
    hist.paint();
  }
  wait.name(info.name);
  put.mode(store.get('mode') || (info.hasModel ? 'walk' : 'sheets'));
  await rebuild();
  if (!model?.walls.length && mode !== 'build') put.mode('sheets');
  const early = in3d();
  if (early) {
    go(mode);
    wait.done();
  } // the sheet for Plans is read behind it
  const [f, p] = store.get('sheet') || [];
  put.renaming(null);
  if (allFiles().length)
    await show(allFiles().includes(f) ? f : allFiles()[0], allFiles().includes(f) ? p : 1);
  if (!early) go(mode);
}
$('new').onsubmit = async e => {
  e.preventDefault();
  const n = $('newname').value.trim();
  if (!n) return;
  location.hash = (await api('/api/houses', { title: n })).id;
  $('newname').value = '';
};
$('back').onclick = () => (location.hash = '');
const gitNote = (t, bad) => {
  $('gitnote').textContent =
    t ||
    'The link of any public repository that holds a house. A house is code that runs on this computer, so only add ones from people you trust.';
  $('gitnote').classList.toggle('bad', !!bad);
};
gitNote();
$('fromgit').hidden = !['localhost', '127.0.0.1'].includes(location.hostname); // the server too only lets this computer add one
$('fromgit').onsubmit = async e => {
  e.preventDefault();
  const i = $('addlink'),
    b = $('fromgit').querySelector('button'),
    link = i.value.trim();
  if (!link || b.disabled) return;
  b.disabled = i.readOnly = true;
  gitNote('Getting it. With many plans and photos this can take a few minutes.');
  try {
    const o = await api('/api/add', { link });
    i.value = '';
    gitNote();
    if (!location.hash) location.hash = o.id;
    if (o.had) say('You already have this project, so it was opened.');
  } catch (x) {
    gitNote(x.message, true);
  } finally {
    b.disabled = i.readOnly = false;
  }
};
