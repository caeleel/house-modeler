// How the view is drawn: staging, lifelike light, pencil, painted plants, contact shadows, the log
import { model, staging, $, house, S, store, P, in3d, box, log, put } from './state.js';
import { bare } from './staging.js';
import { report } from './report.js';
import { letGo } from './building.js';
import { selbar } from './selected.js';
import { wiring, xray } from './circuits.js';
import { ink } from './ink.js';

// staging off: the view leaves out furniture, lamps and other loose things and shows the electrical boxes of the lamps instead. `model` stays the whole house, S.model is what shows. Like another choice, it takes a moment until the light is worked out again
export const shownModel = () => (staging ? model : bare(model));
export function setStaging(on, keep = true) {
  if (keep) store.set('staging', on);
  if (on === staging) return;
  put.staging(on);
  $('staging').setAttribute('aria-checked', on);
  if (S && model) {
    S.setModel(shownModel(), house);
    wiring();
    selbar();
    ink();
  }
  report();
}
$('staging').onclick = () => setStaging(!staging);
// the menu of the looks one seldom changes: it stays open while switching, until a click elsewhere or Escape
export function looks(open) {
  $('looks').hidden = !open;
  $('lookbtn').setAttribute('aria-expanded', open);
}
$('lookbtn').onclick = () => looks($('looks').hidden);
addEventListener(
  'pointerdown',
  e => {
    if (!$('looks').hidden && !e.target.closest?.('#glook')) looks(false);
  },
  true,
);
addEventListener(
  'keydown',
  e => {
    if (e.code === 'Escape' && !$('looks').hidden) {
      e.stopImmediatePropagation();
      looks(false);
      $('lookbtn').focus();
    }
  },
  true,
);
export const photo = () => {
  if (!P.on && S.xrayOn) xray(false);
  if (!P.on) pencil(false);
  P.set(!P.on);
  letGo();
};
$('photobtn').onclick = photo;
export function pencil(on) {
  if ((on && !in3d()) || !S || on === !!S.pencilOn) return;
  if (on) {
    if (S.xrayOn) xray(false);
    if (P.on) P.set(false);
  }
  S.setPencil(on);
  $('pencilbtn').setAttribute('aria-checked', on);
}
$('pencilbtn').onclick = () => pencil(!S.pencilOn);
export function foliage(on) {
  if (!S) return;
  if (on !== !!S.foliageOn) S.setFoliage(on);
  store.set('painted', on);
  $('paintbtn').setAttribute('aria-checked', on);
}
$('paintbtn').onclick = () => foliage(!S.foliageOn); // painted plants (foliage.js)
export function contact(on) {
  S?.setContact(on);
  store.set('contact', !!on);
  $('contactbtn').setAttribute('aria-checked', !!on);
}
$('contactbtn').onclick = () => contact(!S?.contactOn); // contact shadows (contact.js)
function logging(on) {
  log.show(on);
  box.hmLog = on ? '1' : '';
  $('logbtn').setAttribute('aria-checked', on);
}
$('logbtn').onclick = () => logging(!log.on); // what goes on in the background (worklog.js)
logging(box.hmLog === '1');
