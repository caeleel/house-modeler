// The side panel: files in Plans, open choices in Walk and Overview, the lists in Build
import { B, $, store } from './state.js';
import { book } from './stills.js';
import { height } from './lens.js';

export const sideTab = t => {
  if (B || t !== 'book') t = 'choices';
  $('book').hidden = t !== 'book';
  if (t !== 'book') book?.close();
  $('picks').hidden = t !== 'choices';
  for (const b of $('sidetabs').children) b.setAttribute('aria-selected', b.dataset.tab === t);
};
for (const b of $('sidetabs').children)
  b.onclick = () => {
    store.set('side tab', b.dataset.tab);
    sideTab(b.dataset.tab);
    height();
  };
export function panel(open) {
  $('work').classList.toggle('wide', !open);
  const b = $('sidebtn');
  b.setAttribute('aria-expanded', open);
  b.title = open ? 'Hide the side panel' : 'Show the side panel';
  b.setAttribute('aria-label', b.title);
}
$('sidebtn').onclick = () => {
  const open = $('work').classList.contains('wide');
  store.set('side', open);
  panel(open);
  height();
};
