// The Build tab: its lists in the side panel, the open one on the right
import { B, $, info, model, mode, sub, doneOpen, store, api, house, say, put } from './state.js';
import { drawList, openOnes } from './reminders.js';
import { drawEstimate, change, rowsOf } from './estimate.js';
import { report } from './report.js';
import { paint, product } from './paint.js';
import { pages, paper } from './paper.js';

export const LISTS = {
  reminders: {
    name: 'Reminders',
    note: 'What to decide, ask, check or pass on. The × takes something away for good.',
    add: 'Add a reminder',
    empty: 'Nothing here yet.',
  },
  buy: {
    name: 'Buy list',
    note: 'Everything that gets built in or fixed in place, not loose furniture. Check off what is ordered. The × takes something away for good.',
    add: 'Add something to buy',
    empty: 'Nothing here yet. Ask Claude to make the buy list from the model.',
  },
  estimate: {
    name: 'Estimate',
    note: "Laid out like a general contractor's estimate. Quantities and prices are guesses to start from, not offers: type over them as real ones come in. Uncheck what should not count. An allowance is money set aside for something not chosen yet.",
  },
};
export let listBusy = Promise.resolve();
export function lists() {
  if (!info) return;
  if (!LISTS[sub] && model && !pages().some(p => p.id === sub)) put.sub('reminders');
  const L = LISTS[sub],
    old = !info[sub],
    docs = B ? [] : pages(),
    el = (t, x) => {
      const e = document.createElement(t);
      e.textContent = x;
      return e;
    };
  $('subtabs').replaceChildren(
    ...[...Object.entries(LISTS), ...docs.map(d => [d.id, d])].flatMap(([k, l]) => {
      const b = document.createElement('button'),
        n = document.createElement('span'),
        first = l.head;
      if (LISTS[k]) {
        b.textContent = l.name;
        n.textContent = k === 'estimate' ? '' : openOnes(info[k]).length || '';
        b.append(n);
      } else {
        b.className = 'paper';
        b.append(el('b', l.tag || l.id), l.name);
      }
      if (k === sub) b.setAttribute('aria-current', 'true');
      b.onclick = () => {
        if (sub !== k) {
          $('remtext').value = '';
          $('lists').scrollTop = 0;
        }
        put.sub(k);
        store.set('list', k);
        paint();
        report();
        [...$('subtabs').children]
          .find(e => e.getAttribute('aria-current'))
          ?.focus({ focusVisible: false });
      };
      return first ? [el('h2', first), b] : [b];
    }),
  );
  if (!L) return paper();
  if (mode === 'build' && $('draw').getAttribute('aria-pressed') === 'true') $('draw').click();
  $('lists').querySelector('h1').textContent = L.name;
  $('listnote').textContent = old
    ? 'The viewer server is older than this list. In Claude Code, type /mcp and reconnect "house", then reload this page.'
    : L.note;
  $('remadd').hidden = old || sub === 'estimate';
  $('remtext').placeholder = L.add || '';
  $('remtext').setAttribute('aria-label', L.add || '');
  $('remlist').hidden = old || sub === 'estimate';
  $('estimate').hidden = old || sub !== 'estimate';
  $('lists').classList.toggle('wide', sub === 'estimate');
  if (old) return;
  if (sub === 'estimate') return drawEstimate($('estimate'), info, setCost);
  const k = sub;
  drawList($('remlist'), info[k], {
    set: (r, to) => mark(k, r, to),
    doneOpen: !!doneOpen[k],
    toggleDone: v => (doneOpen[k] = v),
    empty: L.empty,
    drawn:
      k === 'reminders' && !B
        ? id =>
            (model?.details || [])
              .filter(d => d.for.includes(id))
              .map(d => ({
                no: d.ref,
                name: d.name,
                go: () => {
                  put.sub(`D${d.ref}`);
                  store.set('list', sub);
                  paint();
                  report();
                  $('paperroll').focus({ focusVisible: false });
                },
              }))
        : null,
    buy: k === 'buy' && {
      product,
      options: model?.options || [],
      reminders: info.reminders,
      estimate: info.estimate,
      setCost,
    },
  });
}
const sendItem = (list, data) =>
  (listBusy = listBusy
    .catch(() => {})
    .then(async () => {
      const h = house,
        o = await api('/api/remind', { house: h, list, ...data });
      if (h === house && info) {
        info[list] = o[list];
        lists();
      }
    })); // one at a time, in order
// a check or a number in the estimate: shown at once, then saved, one after the other
export let costing = 0,
  pressed = false;
addEventListener('pointerdown', () => (pressed = true), true);
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => (pressed = false), true);
async function setCost(c) {
  const h = house,
    rows = rowsOf(info);
  info.estimate = change(info.estimate, c, rows);
  costing++;
  if (c.ids) lists();
  else if (pressed) addEventListener('pointerup', () => setTimeout(lists), { once: true });
  else setTimeout(lists); // a number is saved as one clicks or tabs on to something else, which must still be there to take the click
  const fresh = async () => {
    const now = await api(`/api/house?id=${h}`);
    if (h === house && info && costing === 1) {
      info.estimate = now.estimate;
      lists();
    }
  };
  await (listBusy = listBusy
    .catch(() => {})
    .then(async () => {
      try {
        await api('/api/estimate', { house: h, ...c });
      } catch (e) {
        say(`Could not save that: ${e.message}`);
        await fresh().catch(() => {});
      } finally {
        costing--;
      }
    }));
}
async function mark(list, r, to) {
  try {
    await sendItem(list, { id: r.id, to });
    if (to === 'dismissed')
      say('Removed from the list.', 'Undo', () => mark(list, r, r.done ? 'done' : 'open'));
  } catch (e) {
    lists();
    say(`Could not save that: ${e.message}`);
  }
}
$('remadd').onsubmit = async e => {
  e.preventDefault();
  const i = $('remtext'),
    text = i.value.trim();
  if (!text) return;
  try {
    await sendItem(sub, { text });
    i.value = '';
  } catch (x) {
    say(`Could not add it: ${x.message}`);
  }
};
$('remtext').onkeydown = e => {
  if (e.key === 'Escape') e.target.blur();
};
