// The page of `npm run rules`. Text from the files only ever goes in as text, never as HTML
const $ = id => document.getElementById(id),
  el = (tag, o = {}, ...kids) => {
    const e = Object.assign(document.createElement(tag), o);
    e.append(...kids.filter(k => k !== null && k !== undefined && k !== false));
    return e;
  };
const about = n => `${(n / 4000).toFixed(1)}k`, // letters -> thousands of tokens, roughly
  LIMIT = { always: 12000, topic: 16000, house: 60000 }, // letters; over that a file is marked
  GROUP = {
    always: 'In every session',
    topic: 'Only with files of its topic',
    house: 'Notes of a house (only shown)',
  };
let all = null,
  name = 'CLAUDE.md',
  only = false, // just the sentences with a hint
  editing = null;
const picked = new Map(); // file + text -> { name, text }

const say = s => {
  $('say').textContent = s;
  clearTimeout(say.t);
  say.t = setTimeout(() => ($('say').textContent = ''), 8000);
};
async function ask(url, o) {
  try {
    const r = await fetch(
        url,
        o && {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(o),
        },
      ),
      a = await r.json();
    if (!r.ok) throw new Error(a.error);
    all = a;
    draw();
    return true;
  } catch (e) {
    if (o) await ask('/api/all');
    say(e instanceof TypeError ? 'No answer. Is "npm run rules" still running?' : e.message);
    return false;
  }
}
const hinted = f => f.pieces.filter(p => p.hints.length).length,
  short = f => f.name.replace('.claude/rules/', '').replace('houses/', ''),
  key = (f, p) => `${f.name}\n${p.text}`;
function copy(text, done) {
  navigator.clipboard.writeText(text).then(
    () => say(done),
    () => say('The browser did not let me copy.'),
  );
}
const CARE =
  'Keep every rule marked (user) in meaning, keep one sentence per line, and check against the code whether what is described still exists. Before writing, show me a short list of what would be dropped or merged.';

function draw() {
  const told = all.files.filter(f => f.group !== 'house'),
    size = l => l.reduce((n, f) => n + f.size, 0),
    first = all.growth[0],
    dear = all.loads[0];
  $('sum').textContent = [
    `Every session: about ${about(size(told.filter(f => f.group === 'always')))} tokens`,
    dear && `most with one file: ${about(dear.size)} more (${dear.file.split('/').pop()})`,
    `all rules: ${about(size(told))}`,
    first && `grown from ${about(first.size)} on ${first.date}`,
  ]
    .filter(Boolean)
    .join('  ·  ');
  $('undo').disabled = !all.undo;
  const f = all.files.find(q => q.name === name) || all.files[0];
  $('list').replaceChildren(
    ...Object.keys(GROUP).flatMap(g => {
      const l = all.files.filter(q => q.group === g).sort((a, b) => b.size - a.size);
      return l.length
        ? [
            el('h2', { textContent: GROUP[g] }),
            ...l.map(q => {
              const b = el(
                'button',
                {
                  onclick: () => {
                    name = q.name;
                    editing = null;
                    draw();
                    $('main').scrollTop = 0;
                  },
                },
                el('span', { textContent: short(q) + (q.changed ? ' *' : '') }),
                el('span', {
                  className: q.size > LIMIT[g] ? 'num warn' : 'num',
                  textContent: about(q.size),
                  title: `${q.size} letters${q.size > LIMIT[g] ? ', worth shortening' : ''}`,
                }),
              );
              b.setAttribute('aria-current', q === f);
              return b;
            }),
          ]
        : [];
    }),
  );
  const n = hinted(f),
    dead = f.paths.filter(p => !p.n);
  $('main').replaceChildren(
    el(
      'div',
      { className: 'top' },
      el('h3', { textContent: f.name }),
      el('button', {
        textContent: only ? 'Show everything' : `Only hints (${n})`,
        disabled: !only && !n,
        onclick: () => {
          only = !only;
          draw();
        },
      }),
      el('button', {
        textContent: 'Copy a request to compact this file',
        onclick: () =>
          copy(
            `Please compact ${f.name}: it is about ${about(f.size)} tokens, aim for about ${about(f.size * 0.7)}. ${CARE}`,
            'Copied. Paste it to Claude.',
          ),
      }),
    ),
    el('p', {
      className: 'about',
      textContent:
        (f.group === 'always'
          ? 'Loaded at the start of every session.'
          : f.group === 'topic'
            ? `Loaded with files like ${f.paths.map(p => p.p).join(', ') || 'any (it names none, so always)'}.`
            : 'Read by Claude when needed. Change it through Claude, so the history of the house stays in step.') +
        (f.changed ? ' Has changes that are not committed (*).' : ''),
    }),
    ...(dead.length
      ? [
          el('p', {
            className: 'about warn',
            textContent: `No file fits: ${dead.map(p => p.p).join(', ')}`,
          }),
        ]
      : []),
    ...f.pieces.filter(p => !only || p.hints.length).map(p => row(f, p)),
  );
  tray();
}
function row(f, p) {
  const k = key(f, p),
    at = `${f.name}:${p.from}`,
    fixed = f.group === 'house',
    send = o => ask('/api/change', { name: f.name, hash: f.hash, from: p.from, to: p.to, ...o }),
    box = el('input', {
      type: 'checkbox',
      checked: picked.has(k),
      ariaLabel: 'Pick for a request to Claude',
      onchange: () => {
        if (box.checked) picked.set(k, { name: f.name, text: p.text });
        else picked.delete(k);
        tray();
      },
    });
  if (editing === at) {
    const t = el('textarea', { value: p.text, ariaLabel: 'The sentence' }),
      stop = () => {
        editing = null;
        draw();
      };
    t.onkeydown = e => e.key === 'Escape' && stop();
    setTimeout(() => t.focus());
    return el(
      'div',
      { className: 'row' },
      el('span'),
      t,
      el(
        'div',
        { className: 'do', style: 'visibility: visible; position: static; grid-column: 2' },
        el('button', {
          textContent: 'Save',
          onclick: async () => {
            if (!t.value.trim()) return say('To take it out, use Delete.');
            editing = null;
            // kept in the box if it could not be saved
            if (!(await send({ put: t.value })))
              copy(t.value, 'Not saved. Your text is on the clipboard.');
          },
        }),
        el('button', { textContent: 'Cancel', onclick: stop }),
      ),
    );
  }
  const WHY = {
    gone: h => `Not found in the code: ${h.text}`,
    long: h => `Long: ${h.text}`,
    twice: h => `Much like one in ${h.file.replace('.claude/rules/', '')}: “${h.text}”`,
  };
  const to = el(
    'select',
    { ariaLabel: 'Move to another file' },
    el('option', { textContent: 'Move to…', value: '' }),
  );
  for (const q of all.files)
    if (q.group !== 'house' && q !== f)
      to.append(el('option', { value: q.name, textContent: short(q) }));
  to.onchange = () => to.value && send({ dest: to.value });
  return el(
    'div',
    { className: `row ${p.kind}` },
    box,
    el(
      'div',
      {},
      el('p', { textContent: p.kind === 'text' ? p.text.replace(/\n\s*/g, ' ') : p.text }),
      p.wish && el('small', { className: 'wish', textContent: 'You asked for this' }),
      ...p.hints.map(h => el('small', { className: 'warn', textContent: WHY[h.t](h) })),
    ),
    el(
      'div',
      { className: 'do' },
      !fixed &&
        el('button', {
          textContent: 'Edit',
          onclick: () => {
            editing = at;
            draw();
          },
        }),
      !fixed && p.kind === 'text' && to,
      !fixed && el('button', { textContent: 'Delete', onclick: () => send({}) }),
    ),
  );
}
function tray() {
  $('tray').hidden = !picked.size;
  $('count').textContent = `${picked.size} picked`;
}
$('copy').onclick = () => {
  const by = Map.groupBy(picked.values(), p => p.name);
  copy(
    `Please shorten, merge or drop these sentences. ${CARE}\n\n${[...by]
      .map(
        ([n, l]) =>
          `In ${n}:\n${l.map(p => `> ${p.text.trim().replace(/\n/g, '\n> ')}`).join('\n\n')}`,
      )
      .join('\n\n')}`,
    'Copied. Paste it to Claude.',
  );
};
$('none').onclick = () => {
  picked.clear();
  draw();
};
$('undo').onclick = () => ask('/api/undo', {});
addEventListener('focus', () => editing || ask('/api/all'));
ask('/api/all');
