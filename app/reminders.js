// The house's list of things to settle, check or tell the builder (reminders.json). Claude writes them and so can the user, who checks them off or takes them away for good
const el = (t, x, c) => { const e = document.createElement(t); if (x) e.textContent = x; if (c) e.className = c; return e; };
export const openOnes = all => (all || []).filter(r => !r.done && !r.dismissed);
export function drawReminders(box, all, { set, doneOpen, toggleDone }) {
  const focus = box.contains(document.activeElement) ? document.activeElement.dataset.key : null, left = openOnes(all), done = (all || []).filter(r => r.done && !r.dismissed);
  const row = r => {
    const li = el('li'), l = el('label'), c = el('input'), t = el('span', r.text), x = el('button', '×', 'away'); c.type = 'checkbox'; c.checked = !!r.done; c.dataset.key = `c ${r.id}`; c.onchange = () => { c.disabled = true; set(r, c.checked ? 'done' : 'open').finally(() => c.disabled = false); };
    if (r.detail) t.append(el('small', r.detail)); l.append(c, t); x.title = 'Remove for good'; x.setAttribute('aria-label', `Remove for good: ${r.text}`); x.dataset.key = `x ${r.id}`; x.onclick = () => { x.disabled = true; set(r, 'dismissed').finally(() => x.disabled = false); }; li.append(l, x); return li;
  }, list = items => { const u = el('ul'); u.append(...items.map(row)); return u; };
  const parts = [...Map.groupBy(left, r => r.for || 'Other')].flatMap(([g, l]) => [el('h3', g), list(l)]); if (!left.length) parts.push(el('p', done.length ? 'Everything is checked off.' : 'Nothing here yet.'));
  if (done.length) { const d = el('details'), s = el('summary', `Done (${done.length})`); d.open = doneOpen; d.ontoggle = () => toggleDone(d.open); d.append(s, list(done)); parts.push(d); }
  const side = box.closest('aside'), at = side.scrollTop; box.replaceChildren(...parts); side.scrollTop = at; if (focus) [...box.querySelectorAll('[data-key]')].find(e => e.dataset.key === focus)?.focus({ preventScroll: true });
}
