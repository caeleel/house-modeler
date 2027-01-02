// Sun, lens, height of the camera
import { $, MON, S, mode, store, in3d, high, B, put } from './state.js';
import { EYE } from './space.js';
import { feet } from './units.js';
import { report } from './report.js';

export function sun() {
  $('hour').value = S.hour;
  $('day').value = Math.floor((S.day - 1) / 30.5);
  $('hourv').textContent =
    `${((Math.floor(S.hour) + 11) % 12) + 1}:${String((S.hour % 1) * 60).padStart(2, '0')} ${S.hour < 12 ? 'am' : 'pm'}`;
  $('dayv').textContent = MON[$('day').value];
}
// exposure, in stops: 0 = as outdoors by day, and one more shows everything twice as bright. It sets itself (`meter` in scene-sky.js); this only shows it
export function level(e) {
  const v = Math.log2(e / 2),
    t = `${v < -0.05 ? '−' : v > 0.05 ? '+' : ''}${Math.abs(v).toFixed(1)}`;
  if ($('expov').textContent !== t) $('expov').textContent = t;
}
// the lens, kept for each house, Walk and Overview apart: shown as the focal length on a full-frame camera, whose picture is 24 mm high; the slider runs from 10 to 100 mm in even ratios. Kept in degrees from top to bottom
export const FOV = { walk: 65, overview: 40 },
  mmOf = deg => 12 / Math.tan((deg * Math.PI) / 360),
  degOf = mm => (Math.atan(12 / mm) * 360) / Math.PI;
export function lens(deg, sliding) {
  if (!S || !in3d()) return;
  if (deg) {
    S.setFov(mode, deg);
    store.set('fov', { ...store.get('fov'), [mode]: deg });
    report();
  }
  const mm = mmOf(S.active.fov),
    t = `${Math.round(mm)} mm`;
  if (!sliding) $('lens').value = Math.log10(mm);
  $('lensv').textContent = t;
  $('lens').setAttribute('aria-valuetext', t);
  $('lens0').hidden = Math.round(mm) === Math.round(mmOf(FOV[mode]));
}
$('lens').oninput = e => lens(degOf(Math.round(10 ** e.target.value)), true);
$('lens0').onclick = () => {
  lens(FOV[mode]);
  $('view').focus({ focusVisible: false });
};
for (const k of ['lens', 'hour', 'day', 'high'])
  $(k).addEventListener('pointerup', () => $('view').focus({ focusVisible: false })); // so the walking keys work again at once
const EYES = Math.round(EYE * 12);
export function height(v) {
  if (v !== undefined) put.high(v === EYES ? null : v);
  const on = !!S && mode === 'walk' && !$('book').hidden && !$('work').classList.contains('wide'),
    up = on && high !== null ? high / 12 - EYE : 0,
    t = feet((high ?? EYES) / 12);
  $('height').hidden = !on;
  $('high').value = high ?? EYES;
  $('high').setAttribute('aria-valuetext', t);
  $('highv').textContent = t;
  $('high0').hidden = high === null;
  if (S && S.eyeUp !== up) {
    S.eyeUp = up;
    S.aim();
    report();
  }
}
$('high').oninput = e => height(+e.target.value);
$('high0').onclick = () => {
  height(null);
  $('view').focus({ focusVisible: false });
};
if (B?.guest) $('tools').prepend($('gsun')); // guests have no side panel
$('hour').oninput = e => {
  S.hour = +e.target.value;
  S.light();
  sun();
  report();
};
$('day').oninput = e => {
  S.day = Math.round(e.target.value * 30.5 + 20);
  S.light();
  sun();
  report();
};
$('roof').onchange = e => {
  S.roof = e.target.checked;
  S.visible();
};
$('upto').onchange = e => {
  S.upTo = e.target.value;
  S.visible();
};
