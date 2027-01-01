// The estimate on the Build tab: everything on the buy list (buy.json) and the work (labor.json), each as quantity x price. What the user unchecked or typed over is in estimate.json: { off: [ids], set: { id: { n, each } } }. Also used by the server, so nothing here touches the page until drawEstimate is called
const has = v => typeof v === 'number' && Number.isFinite(v);
export const money = v => `$${Math.round(v).toLocaleString('en-US')}`, amount = v => v.toLocaleString('en-US', { maximumFractionDigits: 2 });
const rate = v => `$${v.toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
// what one thing costs: the user's own numbers win over those in its `cost`
export function costOf(r, est) {
  const c = r.cost || {}, m = est?.set?.[r.id] || {}, each = m.each ?? c.each, n = m.n ?? c.n ?? 1;
  return { n, each, unit: c.unit || 'each', note: c.note, mine: m.n !== undefined || m.each !== undefined, was: has(c.each) ? `${amount(c.n ?? 1)} x ${rate(c.each)}` : 'no price', total: has(n) && has(each) ? n * each : null };
}
export const sections = info => [['Materials', info.buy], ['Labor', info.labor]].map(([name, l]) => ({ name, rows: (l || []).filter(r => !r.dismissed) })).filter(s => s.rows.length);
export function sums(rows, est) { const off = new Set(est?.off), on = rows.filter(r => !off.has(r.id)), t = on.map(r => costOf(r, est).total); return { on: on.length, all: rows.length, total: t.reduce((a, b) => a + (b ?? 0), 0), open: t.filter(v => v === null).length }; }
// one change by the user: { ids, on } checks or unchecks, { id, n, each } sets numbers (null = back to the one in `cost`)
export function change(est, { ids, on, id, n, each }, rows) {
  const known = new Map(rows.map(r => [r.id, r])), off = new Set((est?.off || []).filter(i => known.has(i))), set = structuredClone(est?.set || {}), bad = m => { throw Object.assign(new Error(m), { code: 400 }); };
  if (ids !== undefined) { if (!Array.isArray(ids) || typeof on !== 'boolean') bad('bad request'); for (const i of ids) if (known.has(i)) on ? off.delete(i) : off.add(i); }
  else {
    const r = known.get(id); if (!r) bad('that is no longer on the list'); const m = { ...Object.hasOwn(set, id) ? set[id] : {} };
    for (const [k, v] of [['n', n], ['each', each]]) { if (v === undefined) continue; if (v === null || v === r.cost?.[k]) delete m[k]; else if (has(v) && v >= 0 && v <= 1e8) m[k] = v; else bad('that is not a number'); }
    delete set[id]; if (Object.keys(m).length) set[id] = m;
  }
  return { off: [...off], set };
}

const el = (t, x, c) => { const e = document.createElement(t); if (x) e.textContent = x; if (c) e.className = c; return e; };
const keyed = (box, k) => [...box.querySelectorAll('[data-key]')].find(e => e.dataset.key === k);
// a list is drawn anew after each change: this puts the cursor back where it was, with what was being typed
export function keepPlace(box) {
  const was = box.contains(document.activeElement) ? document.activeElement : null, key = was?.dataset.key, draft = was?.type === 'text' && was.value !== was.defaultValue ? [was.value, was.selectionStart, was.selectionEnd] : null;
  return () => { const e = key && keyed(box, key); if (!e) return; e.focus({ preventScroll: true }); if (draft) { e.value = draft[0]; e.setSelectionRange(draft[1], draft[2]); } };
}
// a field for a quantity or a price. Enter goes on to the same field of the next thing (with Shift, the one before), Escape puts back what was there, empty = back to the guess
function numberBox(box, { key, label, value, placeholder, save }) {
  const i = el('input'); i.type = 'text'; i.inputMode = 'decimal'; i.autocomplete = 'off'; i.defaultValue = value; i.dataset.key = key; i.setAttribute('aria-label', label); i.placeholder = placeholder; i.onfocus = () => i.select();
  i.onchange = () => { const t = i.value.replace(/[$,\s]/g, ''), q = t === '' ? null : Number(t); if (q !== null && !(q >= 0 && q <= 1e8)) { i.value = i.defaultValue; return; } save(q); };
  i.onkeydown = e => { if (e.key === 'Escape') { i.value = i.defaultValue; i.blur(); } else if (e.key === 'Enter') { e.preventDefault(); const k = key.split(' ')[0] + ' ', l = [...box.querySelectorAll('[data-key]')].map(q => q.dataset.key).filter(q => q.startsWith(k)), to = l[l.indexOf(key) + (e.shiftKey ? -1 : 1)]; i.blur(); if (to) keyed(box, to)?.focus(); } }; return i;
}
// the price of one thing on the buy list: empty until the user has one, with the guess showing through
export function priceBox(box, r, est, set) {
  const c = costOf(r, est), own = est?.set?.[r.id]?.each, d = el('div', '', 'cost'), unit = c.unit === 'each' ? c.n === 1 ? '' : 'each' : `per ${c.unit}`;
  d.append(numberBox(box, { key: `each ${r.id}`, label: `Price${unit && ` ${unit}`}: ${r.text}`, value: has(own) ? rate(own) : '', placeholder: has(r.cost?.each) ? rate(r.cost.each) : 'Price', save: q => set({ id: r.id, each: q }) })); if (unit) d.append(el('small', unit)); if (c.total !== null && c.n !== 1) d.append(el('small', `${money(c.total)} in all`)); return d;
}
export function drawEstimate(box, info, set) {
  const est = info.estimate, S = sections(info), all = S.flatMap(s => s.rows), off = new Set(est?.off), back = keepPlace(box);
  if (!all.length) return box.replaceChildren(el('p', 'Nothing to add up yet. Ask Claude to make the buy list and the labor from the model.'));
  // one box for several rows: checked, unchecked, or in between
  const tick = (k, rows, label) => { const c = el('input'), s = sums(rows, est); c.type = 'checkbox'; c.dataset.key = k; c.checked = s.on === s.all; c.indeterminate = s.on > 0 && s.on < s.all; c.setAttribute('aria-label', label); c.onchange = () => set({ ids: rows.map(r => r.id), on: c.checked }); return c; };
  const cell = (tag, c, ...kids) => { const t = el(tag, '', c); t.append(...kids); return t; }, table = el('table'), head = el('thead'), h = el('tr');
  h.append(cell('th', 'tick', tick('all', all, 'Everything')), ...[['Item'], ['For', 'kind'], ['Quantity', 'num'], ['Unit', 'unit'], ['Unit cost', 'num'], ['Total', 'num']].map(([t, c]) => { const q = el('th', t, c); q.scope = 'col'; return q; })); head.append(h); table.append(head);
  const entry = (r, k, v, label) => numberBox(box, { key: `${k} ${r.id}`, label: `${label}: ${r.text}`, value: !has(v) ? '' : k === 'each' ? rate(v) : amount(v), placeholder: k === 'each' ? 'price' : '', save: q => set({ id: r.id, [k]: q }) });
  for (const s of S) {
    const b = el('tbody'), t = el('tr', '', 'section'), q = sums(s.rows, est), name = el('th', s.name); name.colSpan = 5; name.scope = 'rowgroup'; t.append(cell('td', 'tick', tick(`all ${s.name}`, s.rows, `All of ${s.name}`)), name, el('td', money(q.total), 'num')); b.append(t);
    for (const r of s.rows) {
      const c = costOf(r, est), tr = el('tr', '', off.has(r.id) ? 'off' : ''), l = el('label', r.text); l.htmlFor = `est ${r.id}`; const box1 = tick(`on ${r.id}`, [r], r.text); box1.id = l.htmlFor; const what = cell('td', 'item', l); const note = c.note || (s.name === 'Labor' && r.detail); if (note) what.append(el('small', note));
      if (c.mine) { const u = el('button', `Your number. Back to ${c.was}`, 'undo'); u.type = 'button'; u.dataset.key = `undo ${r.id}`; u.onclick = () => set({ id: r.id, n: null, each: null }); what.append(u); }
      tr.append(cell('td', 'tick', box1), what, el('td', r.for || '', 'kind'), cell('td', 'num', entry(r, 'n', c.n, 'Quantity')), el('td', c.unit, 'unit'), cell('td', 'num', entry(r, 'each', c.each, 'Unit cost')), el('td', c.total === null ? 'No price' : money(c.total), c.total === null ? 'num none' : 'num')); b.append(tr);
    }
    table.append(b);
  }
  const foot = el('tfoot'), f = el('tr'), q = sums(all, est), n = el('th', 'Total'); n.colSpan = 5; n.scope = 'row'; n.append(el('small', `${q.on === q.all ? `All ${q.all} items` : `${q.on} of ${q.all} items checked`}${q.open ? `, ${q.open} without a price yet` : ''}`)); f.append(el('td', '', 'tick'), n, el('td', money(q.total), 'num')); foot.append(f); table.append(foot);
  const page = box.closest('#lists'), at = page.scrollTop; box.replaceChildren(table); page.scrollTop = at; back();
}
