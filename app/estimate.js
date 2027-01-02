// The estimate on the Build tab, set up as a general contractor's: the buy list (buy.json) and the work (labor.json), each as quantity x price, by trade in the order of the usual CSI numbers; then sales tax, overhead and profit = the contract; then the owner's own costs and a reserve. The percentages and the exclusions are in terms.json: { rates: { tax, overhead, profit, reserve }, basis, excluded: [...] }. What the user unchecked or typed over is in estimate.json: { off: [ids], set: { id: { n, each } } }. Also used by the server, so nothing here touches the page until drawEstimate is called
// key = `trade` on a thing, its first two digits the number shown (06 and 09 are split as in the trade)
export const TRADES = {
  '01': 'General conditions',
  '02': 'Demolition and clearing',
  '03': 'Concrete',
  '05': 'Steel',
  '06 10': 'Framing',
  '06 40': 'Finish carpentry and cabinets',
  '07': 'Roofing, insulation and waterproofing',
  '08': 'Doors, windows and glass',
  '09': 'Stucco, drywall, tile, floors and paint',
  10: 'Bath fittings and mirrors',
  11: 'Appliances and equipment',
  12: 'Counters, curtains and blinds',
  21: 'Fire sprinklers',
  22: 'Plumbing',
  23: 'Heating, cooling and ventilation',
  26: 'Electrical and lighting',
  28: 'Fire alarm',
  31: 'Earthwork',
  32: 'Paving and planting',
  33: 'Utility lines',
  owner: "Owner's own costs",
};
const KINDS = { labor: 'Labor', both: 'Labor + material', sub: 'Subcontract', fee: 'Fee' };
const RATES = [
  [
    'tax',
    'Sales tax on materials',
    8.625,
    'On the material and allowance lines. Supplies inside a labor or subcontract price already include it.',
  ],
  [
    'overhead',
    'Overhead',
    10,
    "The contractor's office, insurance, vehicles and estimating, as a share of everything above.",
  ],
  ['profit', 'Profit', 10, 'On everything above, overhead included.'],
  [
    'reserve',
    'Reserve for surprises',
    10,
    'A share of the contract price that you hold back yourself. It is not part of a bid.',
  ],
];
const has = v => typeof v === 'number' && Number.isFinite(v);
export const money = v => `$${Math.round(v).toLocaleString('en-US')}`,
  amount = v => v.toLocaleString('en-US', { maximumFractionDigits: 2 });
const rate = v =>
  `$${v.toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
// what one thing costs: the user's own numbers win over those in its `cost`
export function costOf(r, est) {
  const c = r.cost || {},
    m = est?.set?.[r.id] || {},
    each = m.each ?? c.each,
    n = m.n ?? c.n ?? 1;
  return {
    n,
    each,
    unit: c.unit || 'each',
    note: c.note,
    mine: m.n !== undefined || m.each !== undefined,
    was: has(c.each) ? `${amount(c.n ?? 1)} x ${rate(c.each)}` : 'no price',
    total: has(n) && has(each) ? n * each : null,
  };
}
const rates = info =>
  Object.fromEntries(
    RATES.map(([k, text, pct, note]) => [
      k,
      {
        id: `rate-${k}`,
        text,
        rate: true,
        cost: { n: 1, unit: '%', each: info.terms?.rates?.[k] ?? pct, note },
      },
    ]),
  );
const items = info =>
  [...(info.buy || []).map(r => ({ ...r, material: true })), ...(info.labor || [])].filter(
    r => !r.dismissed,
  );
// every row the user can change, the percentages too
export const rowsOf = info => [
  ...(info.buy || []),
  ...(info.labor || []),
  ...Object.values(rates(info)),
];
export const kindOf = r =>
  r.material ? (r.pick ? 'Allowance' : 'Material') : KINDS[r.kind] || 'Labor';
export function sums(rows, est) {
  const off = new Set(est?.off),
    on = rows.filter(r => !off.has(r.id)),
    t = on.map(r => costOf(r, est).total);
  return {
    on: on.length,
    all: rows.length,
    total: t.reduce((a, b) => a + (b ?? 0), 0),
    open: t.filter(v => v === null).length,
  };
}
// all of it added up. A thing without a `trade` (the user's own, lists from before) stands under its own heading, after the others
export function reckon(info) {
  const est = info.estimate,
    off = new Set(est?.off),
    all = items(info),
    R = /** @type {any} */ (rates(info)),
    by = new Map(
      Object.keys(TRADES)
        .sort()
        .map(k => [k, []]),
    );
  for (const r of all) {
    const k = Object.hasOwn(TRADES, r.trade) ? r.trade : `? ${r.for || 'Other'}`;
    (by.get(k) || by.set(k, []).get(k)).push(r);
  }
  const groups = [...by]
    .filter(([, l]) => l.length)
    .map(([key, rows]) => ({
      key,
      no: /^\d/.test(key) ? key.slice(0, 2) : '',
      name: TRADES[key] || key.slice(2),
      rows: [...rows.filter(r => !r.material), ...rows.filter(r => r.material)],
      ...sums(rows, est),
    }));
  const trades = groups.filter(g => g.key !== 'owner'),
    owner = groups.find(g => g.key === 'owner'),
    part = (k, of) => (R[k].total = off.has(R[k].id) ? 0 : (of * costOf(R[k], est).each) / 100);
  const direct = trades.reduce((a, g) => a + g.total, 0),
    tax = part(
      'tax',
      sums(
        trades.flatMap(g => g.rows).filter(r => r.material),
        est,
      ).total,
    ),
    overhead = part('overhead', direct + tax),
    profit = part('profit', direct + tax + overhead),
    contract = direct + tax + overhead + profit,
    reserve = part('reserve', contract);
  return {
    trades,
    owner,
    rates: R,
    direct,
    contract,
    total: contract + (owner?.total || 0) + reserve,
    ...(({ on, all, open }) => ({ on, all, open }))(sums(all, est)),
  };
}
// one change by the user: { ids, on } checks or unchecks, { id, n, each } sets numbers (null = back to the one in `cost`)
export function change(est, /** @type {any} */ { ids, on, id, n, each }, rows) {
  const known = new Map(rows.map(r => [r.id, r])),
    off = new Set((est?.off || []).filter(i => known.has(i))),
    set = structuredClone(est?.set || {}),
    bad = m => {
      throw Object.assign(new Error(m), { code: 400 });
    };
  if (ids !== undefined) {
    if (!Array.isArray(ids) || typeof on !== 'boolean') bad('bad request');
    for (const i of ids) if (known.has(i)) on ? off.delete(i) : off.add(i);
  } else {
    const r = known.get(id);
    if (!r) bad('that is no longer on the list');
    if (r.rate && (n !== undefined || each > 100)) bad('a percentage goes up to 100');
    const m = { ...(Object.hasOwn(set, id) ? set[id] : {}) };
    for (const [k, v] of [
      ['n', n],
      ['each', each],
    ]) {
      if (v === undefined) continue;
      if (v === null || v === r.cost?.[k]) delete m[k];
      else if (has(v) && v >= 0 && v <= 1e8) m[k] = v;
      else bad('that is not a number');
    }
    delete set[id];
    if (Object.keys(m).length) set[id] = m;
  }
  return { off: [...off], set };
}

const el = (t, x, c) => {
  const e = document.createElement(t);
  if (x) e.textContent = x;
  if (c) e.className = c;
  return e;
};
const keyed = (box, k) => [...box.querySelectorAll('[data-key]')].find(e => e.dataset.key === k);
// a list is drawn anew after each change: this puts the cursor back where it was, with what was being typed
export function keepPlace(box) {
  const was = /** @type {any} */ (
      box.contains(document.activeElement) ? document.activeElement : null
    ),
    key = was?.dataset.key,
    draft =
      was?.type === 'text' && was.value !== was.defaultValue
        ? [was.value, was.selectionStart, was.selectionEnd]
        : null;
  return () => {
    const e = key && keyed(box, key);
    if (!e) return;
    e.focus({ preventScroll: true });
    if (draft) {
      e.value = draft[0];
      e.setSelectionRange(draft[1], draft[2]);
    }
  };
}
// a field for a quantity or a price. Enter goes on to the same field of the next thing (with Shift, the one before), Escape puts back what was there, empty = back to the guess
function numberBox(box, { key, label, value, placeholder, save }) {
  const i = el('input');
  i.type = 'text';
  i.inputMode = 'decimal';
  i.autocomplete = 'off';
  i.defaultValue = value;
  i.dataset.key = key;
  i.setAttribute('aria-label', label);
  i.placeholder = placeholder;
  i.onfocus = () => i.select();
  i.onchange = () => {
    const t = i.value.replace(/[$%,\s]/g, ''),
      q = t === '' ? null : Number(t);
    if (q !== null && !(q >= 0 && q <= 1e8)) {
      i.value = i.defaultValue;
      return;
    }
    save(q);
  };
  i.onkeydown = e => {
    if (e.key === 'Escape') {
      i.value = i.defaultValue;
      i.blur();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const k = key.split(' ')[0] + ' ',
        l = [...box.querySelectorAll('[data-key]')]
          .map(q => q.dataset.key)
          .filter(q => q.startsWith(k)),
        to = l[l.indexOf(key) + (e.shiftKey ? -1 : 1)];
      i.blur();
      if (to) keyed(box, to)?.focus();
    }
  };
  return i;
}
// the price of one thing on the buy list: empty until the user has one, with the guess showing through
export function priceBox(box, r, est, set) {
  const c = costOf(r, est),
    own = est?.set?.[r.id]?.each,
    d = el('div', '', 'cost'),
    unit = c.unit === 'each' ? (c.n === 1 ? '' : 'each') : `per ${c.unit}`;
  d.append(
    numberBox(box, {
      key: `each ${r.id}`,
      label: `Price${unit && ` ${unit}`}: ${r.text}`,
      value: has(own) ? rate(own) : '',
      placeholder: has(r.cost?.each) ? rate(r.cost.each) : 'Price',
      save: q => set({ id: r.id, each: q }),
    }),
  );
  if (unit) d.append(el('small', unit));
  if (c.total !== null && c.n !== 1) d.append(el('small', `${money(c.total)} in all`));
  return d;
}
const shut = new Set(); // trades folded to one line, until the page is loaded again
export function drawEstimate(box, info, set) {
  const est = info.estimate,
    off = new Set(est?.off),
    back = keepPlace(box),
    E = reckon(info),
    groups = [...E.trades, ...(E.owner ? [E.owner] : [])],
    all = groups.flatMap(g => g.rows);
  if (!all.length)
    return box.replaceChildren(
      el(
        'p',
        'Nothing to add up yet. Ask Claude to make the buy list and the labor from the model.',
      ),
    );
  // one box for several rows: checked, unchecked, or in between
  const tick = (k, rows, label) => {
    const c = el('input'),
      s = sums(rows, est);
    c.type = 'checkbox';
    c.dataset.key = k;
    c.checked = s.on === s.all;
    c.indeterminate = s.on > 0 && s.on < s.all;
    c.setAttribute('aria-label', label);
    c.onchange = () => set({ ids: rows.map(r => r.id), on: c.checked });
    return c;
  };
  const cell = (tag, c, ...kids) => {
      const t = el(tag, '', c);
      t.append(...kids);
      return t;
    },
    pct = v => `${v.toLocaleString('en-US', { maximumFractionDigits: 3 })}%`,
    table = el('table'),
    head = el('thead'),
    h = el('tr');
  const again = () => drawEstimate(box, info, set),
    fold = el(
      'button',
      groups.every(g => shut.has(g.key)) ? 'Show every line' : 'Show only the trades',
      'fold',
    );
  fold.type = 'button';
  fold.dataset.key = 'fold';
  fold.onclick = () => {
    const s = groups.every(g => shut.has(g.key));
    for (const g of groups) s ? shut.delete(g.key) : shut.add(g.key);
    again();
  };
  h.append(
    cell('th', 'tick', tick('all', all, 'Everything')),
    ...[
      ['Item'],
      ['Type', 'kind'],
      ['Quantity', 'num'],
      ['Unit', 'unit'],
      ['Unit cost', 'num'],
      ['Total', 'num'],
    ].map(([t, c]) => {
      const q = el('th', t, c);
      q.scope = 'col';
      return q;
    }),
  );
  head.append(h);
  table.append(head);
  const entry = (r, k, v, label) =>
    numberBox(box, {
      key: `${k} ${r.id}`,
      label: `${label}: ${r.text}`,
      value: !has(v) ? '' : r.rate ? pct(v) : k === 'each' ? rate(v) : amount(v),
      placeholder: k === 'each' ? 'price' : '',
      save: q => set({ id: r.id, [k]: q }),
    });
  const undo = r => {
    const c = costOf(r, est);
    if (!c.mine) return [];
    const u = el('button', `Your number. Back to ${r.rate ? pct(r.cost.each) : c.was}`, 'undo');
    u.type = 'button';
    u.dataset.key = `undo ${r.id}`;
    u.onclick = () => set({ id: r.id, n: null, each: null });
    return [u];
  };
  const named = (r, note) => {
    const l = el('label', r.text),
      b = tick(`on ${r.id}`, [r], r.text);
    l.htmlFor = b.id = `est ${r.id}`;
    return [
      cell('td', 'tick', b),
      cell('td', 'item', l, ...(note ? [el('small', note)] : []), ...undo(r)),
    ];
  };
  const group = g => {
    const b = el('tbody'),
      t = el('tr', '', 'section'),
      name = el('th'),
      f = el('button', '', 'trade'),
      open = !shut.has(g.key);
    name.colSpan = 5;
    name.scope = 'rowgroup';
    f.type = 'button';
    f.dataset.key = `fold ${g.key}`;
    f.setAttribute('aria-expanded', open);
    f.append(el('i', open ? '▾' : '▸'), ...(g.no ? [el('b', g.no)] : []), g.name);
    f.firstChild.ariaHidden = 'true';
    f.onclick = () => {
      open ? shut.add(g.key) : shut.delete(g.key);
      again();
    };
    name.append(f);
    t.append(
      cell('td', 'tick', tick(`all ${g.key}`, g.rows, `All of ${g.name}`)),
      name,
      el('td', money(g.total), 'num'),
    );
    b.append(t);
    if (open)
      for (const r of g.rows) {
        const c = costOf(r, est),
          tr = el('tr', '', off.has(r.id) ? 'off' : '');
        tr.append(
          ...named(r, c.note || (!r.material && r.detail)),
          el('td', kindOf(r), 'kind'),
          cell('td', 'num', entry(r, 'n', c.n, 'Quantity')),
          el('td', c.unit, 'unit'),
          cell('td', 'num', entry(r, 'each', c.each, 'Unit cost')),
          el(
            'td',
            c.total === null ? 'No price' : money(c.total),
            c.total === null ? 'num none' : 'num',
          ),
        );
        b.append(tr);
      }
    table.append(b);
  };
  // the lines under the trades: sums, and percentages one can type over or uncheck
  const sum = (text, v, c) => {
    const t = el('tr', '', c),
      n = el('th', text);
    n.colSpan = 5;
    n.scope = 'row';
    t.append(el('td', '', 'tick'), n, el('td', money(v), 'num'));
    return t;
  };
  const share = k => {
    const r = E.rates[k],
      t = el('tr', '', off.has(r.id) ? 'off' : ''),
      q = named(r, r.cost.note);
    q[1].colSpan = 4;
    t.append(
      ...q,
      cell('td', 'num', entry(r, 'each', costOf(r, est).each, 'Percentage')),
      el('td', money(r.total), 'num'),
    );
    return t;
  };
  for (const g of E.trades) group(g);
  table.append(
    cell(
      'tbody',
      'sums',
      sum('Cost of the work', E.direct, 'sum'),
      share('tax'),
      share('overhead'),
      share('profit'),
      sum('Contract price', E.contract, 'sum big'),
    ),
  );
  if (E.owner) group(E.owner);
  table.append(cell('tbody', 'sums', share('reserve')));
  const foot = el('tfoot'),
    f = sum('Whole budget', E.total);
  f.children[1].append(
    el(
      'small',
      `${E.on === E.all ? `All ${E.all} items` : `${E.on} of ${E.all} items checked`}${E.open ? `, ${E.open} without a price yet` : ''}`,
    ),
  );
  foot.append(f);
  table.append(foot);
  const T = info.terms || {},
    more = [];
  if (T.basis) more.push(el('h2', 'What it is based on'), el('p', T.basis));
  if (T.excluded?.length)
    more.push(el('h2', 'Not included'), cell('ul', '', ...T.excluded.map(t => el('li', t))));
  const page = box.closest('#lists'),
    at = page.scrollTop;
  box.replaceChildren(fold, table, ...more);
  page.scrollTop = at;
  back();
}
