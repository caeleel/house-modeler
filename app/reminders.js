// The two lists of the Build tab: what to settle, check or tell the builder (reminders.json) and what to buy (buy.json). Claude writes them and so can the user, who checks things off or takes them away for good
const el = (t, x, c) => {
  const e = document.createElement(t);
  if (x) e.textContent = x;
  if (c) e.className = c;
  return e;
};
export const openOnes = all => (all || []).filter(r => !r.done && !r.dismissed);
import { keepPlace, priceBox } from './estimate.js';
// what a thing to buy has besides its text: product with a link, how many, price, what is still to be picked, and the open reminders to look at before ordering
function bought(box, r, { product, options, reminders, estimate, setCost }) {
  const more = [],
    side = el('span', '', 'side'),
    o = r.choice && options.find(o => o.id === r.choice && !o.decided),
    first = openOnes(reminders).filter(q => r.check?.includes(q.id));
  if (r.product) {
    const a = el(r.product.url ? 'a' : 'span', product(r.product), 'product');
    if (r.product.url) {
      a.href = r.product.url;
      a.target = '_blank';
      a.rel = 'noopener';
    }
    more.push(a);
  }
  if (o)
    more.push(
      el(
        'small',
        `Still an open choice (${o.id}). Showing now: ${o.alts.find(a => a.name === o.chosen)?.label || o.chosen}`,
      ),
    );
  if (r.detail) more.push(el('small', r.detail));
  if (first.length) {
    const d = el('small', '', 'first');
    d.append(el('b', 'Before ordering: '), first.map(q => q.text).join(' '));
    more.push(d);
  }
  if (r.pick || o) side.append(el('span', 'To pick', 'tag'));
  if (r.qty) side.append(el('span', r.qty));
  if (r.price) side.append(el('small', r.price));
  side.append(priceBox(box, r, estimate, setCost));
  return { more, side };
}
export function drawList(box, all, { set, doneOpen, toggleDone, buy, empty, drawn }) {
  // buy = { product, options, reminders, estimate, setCost } for the buy list
  const back = keepPlace(box),
    left = openOnes(all),
    done = (all || []).filter(r => r.done && !r.dismissed);
  const row = r => {
      const li = el('li'),
        l = el('label'),
        c = el('input'),
        t = el('span', r.text, 'what'),
        x = el('button', '×', 'away');
      c.type = 'checkbox';
      c.checked = !!r.done;
      c.dataset.key = `c ${r.id}`;
      c.onchange = () => {
        c.disabled = true;
        set(r, c.checked ? 'done' : 'open').finally(() => (c.disabled = false));
      };
      l.append(c, t);
      li.append(l);
      if (buy) {
        const b = bought(box, r, buy);
        t.append(...b.more);
        li.append(b.side);
      } else if (r.detail) t.append(el('small', r.detail));
      for (const d of drawn?.(r.id) || []) {
        const b = el('button', `Detail ${d.no}`, 'todetail');
        b.type = 'button';
        b.title = d.name;
        b.onclick = d.go;
        b.dataset.key = `d ${r.id} ${d.no}`;
        l.after(b);
      }
      x.title = 'Remove for good';
      x.setAttribute('aria-label', `Remove for good: ${r.text}`);
      x.dataset.key = `x ${r.id}`;
      x.onclick = () => {
        x.disabled = true;
        set(r, 'dismissed').finally(() => (x.disabled = false));
      };
      li.append(x);
      return li;
    },
    list = items => {
      const u = el('ul');
      u.append(...items.map(row));
      return u;
    };
  const parts = [...Map.groupBy(left, r => r.for || 'Other')].flatMap(([g, l]) => {
    const h = el('h2', g);
    h.append(el('span', String(l.length)));
    return [h, list(l)];
  });
  if (!left.length) parts.push(el('p', done.length ? 'Everything is checked off.' : empty));
  if (done.length) {
    const d = el('details'),
      s = el('summary', `Done (${done.length})`);
    d.open = doneOpen;
    d.ontoggle = () => toggleDone(d.open);
    d.append(s, list(done));
    parts.push(d);
  }
  const page = box.closest('#lists'),
    at = page.scrollTop;
  box.replaceChildren(...parts);
  page.scrollTop = at;
  back();
}
