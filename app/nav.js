// The navigation pane: floor plan, going to things, ghost mode
import { $, S, mode, in3d, B, box } from './state.js';
import { EYE } from './space.js';
import { Floorplan } from './floorplan.js';
import { wiring, xray } from './circuits.js';
import { library } from './library.js';
import { go } from './tabs.js';

// ghost mode: walk through everything, walls and doors too (`setThrough` in scene-walk.js). Off again after a reload
$('ghostbtn').onclick = () => {
  S.setThrough(!S.through);
  $('ghostbtn').setAttribute('aria-pressed', S.through);
  $('view').focus({ focusVisible: false });
};
// the navigation pane: the floor plan (floorplan.js), going to what is selected, ghost mode. The library, the wiring and the X-ray list take its corner while they are open
const floorplan = new Floorplan($('nav'), $('plan'), {
  scene: () => (in3d() && S ? S : null),
  go: (x, y, floor) => {
    if (mode !== 'walk') go('walk');
    const z = S.floorAt(x, y, floor),
      [px, py] = S.push(x, y, z),
      eye = [px, py, S.floorAt(px, py, floor) + EYE];
    S.place(eye, [eye[0] - Math.sin(S.yaw), eye[1] + Math.cos(S.yaw), eye[2]]);
    $('view').focus({ focusVisible: false });
  },
});
function planning(on) {
  if (B?.guest) return;
  floorplan.show(on);
  box.hmPlan = on ? '1' : '';
  $('planbtn').setAttribute('aria-pressed', on);
}
$('planbtn').onclick = () => {
  const under = !$('library').hidden || !$('wiring').hidden || S.xrayOn;
  if (under) {
    library(false);
    wiring(false);
    xray(false);
  }
  planning(under || !floorplan.shown);
};
$('navx').onclick = () => planning(false);
if (box.hmPlan === '1') planning(true);
$('aimbtn').onclick = () => {
  S.visit();
  $('view').focus({ focusVisible: false });
};
