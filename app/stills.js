// Pictures of the view for the photobook
import { S, P, B, api, house, info, say, $, in3d } from './state.js';
import { photobook } from './photobook.js';
import { letGo } from './building.js';
import { unhand } from './library.js';
import { need } from './commands.js';

// the camera button in Walk and Overview: a clean picture of the view for the photobook, in the shape of what most printers can fill of an 11 x 17 sheet (16.5 x 10.5 inches, 200 dots to an inch)
const PLATE = [1650, 1050];
export async function still() {
  need();
  return P.on ? P.still(2048, Math.round((2048 * PLATE[1]) / PLATE[0])) : S.still(...PLATE);
}
export const book = B
  ? null
  : photobook({ api, say: (...a) => say(...a), house: () => house, info: () => info });
let snapping = false;
export async function snapView() {
  await letGo();
  if (B || !in3d() || snapping) return;
  unhand();
  const b = $('snapbtn'),
    s = $('stage'),
    h = house;
  snapping = true;
  b.setAttribute('data-busy', '');
  s.classList.remove('snap');
  void s.offsetWidth;
  s.classList.add('snap');
  say('Taking the photo…');
  try {
    const pic = await (await fetch(await still())).blob();
    if (h !== house) return;
    if (await book.add(pic)) say(`Added to the photobook (${book.size()}).`);
  } catch (e) {
    say(`Could not take the photo: ${e.message}`);
  } finally {
    snapping = false;
    b.removeAttribute('data-busy');
  }
}
$('snapbtn').onclick = snapView;
$('stage').addEventListener('animationend', e => {
  if (e.animationName === 'snap') $('stage').classList.remove('snap');
});
