// Choices: flipping, settling and bringing back
import { api, house, choices, say, info, store, B, model, picks, put } from './state.js';
import { past } from './units.js';
import { rebuild } from './building.js';
import { hist } from './past.js';

export let flip = null;
export async function putAway(o, b) {
  // settles an option on what is showing; the picker does not come back by itself
  const now = o.alts.find(a => a.name === choices[o.id]) || o.alts.find(a => a.name === o.chosen);
  b.disabled = true;
  try {
    await api('/api/decide', {
      house,
      id: o.id,
      chosen: now.name,
      label: now.label,
      others: o.alts.filter(a => a !== now).map(a => a.label),
    });
    say(`Kept "${now.label}" for ${o.id}. Unsettle, under Settled, brings the choice back.`);
    await rebuild();
  } catch (e) {
    b.disabled = false;
    say(`Could not put it away: ${e.message}`);
  }
}
// the picker comes back, still showing what it was settled on
export async function bringBack(o, b) {
  const h = house;
  b.disabled = true;
  try {
    await picking;
    const r = await api('/api/decide', { house: h, id: o.id, back: true });
    if (h !== house || !info) return;
    info.choices = r.choices;
    choices[o.id] = o.chosen;
    store.set('choices', choices);
    say(`${o.id} is open again.`);
    await rebuild();
  } catch (e) {
    b.disabled = false;
    say(`Could not bring it back: ${e.message}`);
  }
}
// what is showing of each open option is kept in the house's choices.json, so that it is saved with a version and the same in every browser. What the browser itself remembers only fills in for options that are not in that file.
export const before = {};
export let picking = Promise.resolve();
export function choose(id, name) {
  const was = model.options.find(o => o.id === id).chosen;
  if (was !== name) {
    before[id] = was;
    flip = id;
  }
  choices[id] = name;
  store.set('choices', choices);
  if (B) return rebuild();
  const h = house,
    key = `${h}@${past.v?.hash || ''}`;
  if (picks.key !== key) put.picks({ key, set: {} });
  picks.set[id] = name;
  const mine = picks;
  if (!past.v) {
    const set = Object.fromEntries(
      model.options
        .filter(o => !o.decided && !Object.hasOwn(info.choices || {}, o.id))
        .map(o => [o.id, o.chosen]),
    );
    set[id] = name;
    picking = picking
      .then(async () => {
        const r = await api('/api/choose', { house: h, set });
        if (h === house && info && !past.v) info.choices = r.choices;
        if (mine.set[id] === name) delete mine.set[id];
      })
      .catch(e => say(`This choice is not saved: ${e.message}`));
  }
  rebuild();
}
export async function chosen() {
  const h = house;
  await picking;
  const now = await api(`/api/house?id=${h}`);
  if (h !== house || past.v || !info) return;
  const other = Object.entries(now.choices || {}).some(([k, n]) => choices[k] !== n);
  info.choices = now.choices;
  hist.refresh();
  if (other) rebuild();
} // the file changed: by another page or by Claude, or it was this page itself
export function nextOf(id) {
  // a click on an object with `sets`, such as a curtain's winch: the next alternative
  const o = model.options.find(o => o.id === id),
    l = o?.alts.filter(a => !a.rejected || a.name === o.chosen) || [];
  if (B?.guest) return say('Only the host can change this.');
  if (l.length < 2 || o.decided) return;
  const a = l[(l.findIndex(a => a.name === o.chosen) + 1) % l.length];
  choose(id, a.name);
  say(a.label);
}
