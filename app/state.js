// What the parts of the page share: the open house, its model, what is showing, and a few helpers everything uses
import { bundle } from './share.js';
import { past } from './units.js';
import { WorkLog } from './worklog.js';

export const B = globalThis.BUNDLE ? bundle(globalThis.BUNDLE) : null; // set only in a bundle made by share/build.mjs: one house with a host and guests, without Claude, plans and lists
export const $ = /** @type {(id: string) => any} */ (id => document.getElementById(id)),
  client = crypto.randomUUID(),
  MON = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
export const api = async (p, data) => {
  if (B) return B.api(p, data);
  if (past.v) {
    if (data && !/^\/api\/(state|reply|history|houses$)/.test(p))
      throw new Error(
        'this is an older version, only to look at. Go back to now, or start a branch from it',
      );
    p = p.replace(/^(\/api\/house\?id=[a-z0-9-]+)$/, `$1@${past.v.hash}`);
  }
  const r = await fetch(
      p,
      data ? { method: 'POST', body: data instanceof Blob ? data : JSON.stringify(data) } : {},
    ),
    o = await r.json();
  if (!r.ok) throw new Error(o.error);
  return o;
};
export let house = null,
  info = null,
  model = null,
  version = 0,
  code = 0 /* the version its code last changed in */,
  built = 0,
  error = null,
  mode = 'sheets',
  marks = [],
  choices = {},
  staging = true,
  /** @type {import('./scene.js').Scene | null} */
  S = null,
  V = null,
  P = null; // P: photo quality
export let lib = null; // the library: { build, ASSETS }
export let held = null; // the thing of the user's that stands where it was put though the house is not built with it yet: its id (building.js)
// picks = flips that are not in the file (yet): while an old version is looked at they stay there
export let picks = { key: '', set: {} };
// how high photos are taken from, in inches above the floor: only in Walk with the Photobook tab open, else the usual eye height. null = that one
export let high = null;
export let undrawn = []; // lines taken back with Undo, the last one on top
export let sub = 'reminders', // the open list or sheet of the Build tab
  doneOpen = {};
export let renaming = null, // the file whose name is being written
  turning = false; // a sheet is being turned
export const box = B ? B.box : localStorage,
  store = {
    get: k => {
      try {
        return JSON.parse(box[`hm:${house}:${k}`]);
      } catch {
        return undefined;
      }
    },
    set: (k, v) => (box[`hm:${house}:${k}`] = JSON.stringify(v)),
  };
export const log = new WorkLog($('worklog'));
/** @type {any} */
export let sayT;
export const say = (t, label, act, warn) => {
  $('status').textContent = t;
  $('status').classList.toggle('warn', !!warn);
  if (act) {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = () => {
      $('status').textContent = '';
      act();
    };
    $('status').append(b);
  }
  clearTimeout(sayT);
  sayT = setTimeout(
    () => ($('status').textContent = ''),
    act || warn ? 15000 : Math.max(6000, t.length * 90),
  );
};
export const in3d = () => mode === 'walk' || mode === 'overview'; // the other tabs: 'sheets' (Plans) and 'build' (the lists)

// Other files read these as they are, but only change them through here
export const put = {
  held: v => (held = v),
  info: v => (info = v),
  model: v => (model = v),
  built: v => (built = v),
  error: v => (error = v),
  choices: v => (choices = v),
  lib: v => (lib = v),
  picks: v => (picks = v),
  staging: v => (staging = v),
  turning: v => (turning = v),
  renaming: v => (renaming = v),
  sub: v => (sub = v),
  mode: v => (mode = v),
  house: v => (house = v),
  marks: v => (marks = v),
  S: v => (S = v),
  V: v => (V = v),
  high: v => (high = v),
  undrawn: v => (undrawn = v),
  doneOpen: v => (doneOpen = v),
  P: v => (P = v),
  version: v => (version = v),
  code: v => (code = v),
};
