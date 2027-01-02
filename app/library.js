// The Library: pick something, click where it goes. What the user puts in is kept in the house's placed.json; things in the house's code are Claude's to move
import { $, house, S, P, say, in3d, lib, info, model, api, put } from './state.js';
import { Mover } from './move.js';
import { ridersOf } from './riders.js';
import { product } from './paint.js';
import { selbar } from './selected.js';
import { noting } from './pins.js';
import { wiring, xray } from './circuits.js';
import { setStaging } from './looks.js';
import { ruler, rule } from './rule.js';
import { ink } from './ink.js';

export const mover = new Mover({
  scene: () => S,
  house: () => house,
  redraw: () => ink(),
  room: p => assetOf(p.asset)?.r ?? 0.5,
  hang: p => hangOf(p) || 0,
  riders: p =>
    ridersOf(
      model,
      model.placed.filter(q => !S.gone?.has(q.id)),
      p.id,
    ),
  idle: () =>
    in3d() &&
    S.sel.length === 1 &&
    S.sel[0].id === mover.item?.id &&
    !placing &&
    !ruler.on &&
    !S.clean &&
    !S.xrayOn &&
    !P?.on, // moving and turning what the user has put in
  tell: (t, p) => {
    hint(
      t && (t === 'grab' ? `Click the spot to hold “${p.id}” by` : 'Click where that spot goes'),
      t === 'grab'
        ? 'Any corner, middle, center or edge of it. Esc cancels'
        : t === 'locked'
          ? 'Direction locked: Tab frees it, Esc cancels'
          : 'Tab locks the direction, Shift keeps it in line, Esc cancels',
    );
    $('pturn').hidden = t === 'grab';
  },
  save: (items, was, h) =>
    send({ house: h, items })
      .then(() =>
        say(`Moved ${named(items)}.`, 'Put it back', () => {
          const p = send({ house: h, items: was });
          if (h === house) mover.put(was[0]);
          return p.catch(e => say(`Could not put it back: ${e.message}`));
        }),
      )
      .catch(e => {
        say(`Could not move it: ${e.message}`);
        throw e;
      }),
});
const named = l =>
  l.length < 2
    ? l[0].id
    : `${l[0].id} and ${l.length > 2 ? `${l.length - 1} things` : l[1].id} on it`;
export const hint = (t, more) => {
    $('placing').hidden = !t;
    $('stage').classList.toggle('placing', !!t);
    if (t) {
      $('placing').firstElementChild.textContent = t;
      $('placing').lastElementChild.textContent = more;
      $('pturn').hidden = false;
    }
  },
  unhand = () => {
    if (placing) place(null);
    mover.cancel();
  };
export let listed = null,
  placing = null,
  busy = Promise.resolve(); // placing: { asset, name, turn, at }: something new from the library; what is already in the house is moved by `mover`
export function library(open = !$('library').hidden) {
  if (!in3d()) open = false;
  $('library').hidden = !open;
  $('libbtn').setAttribute('aria-pressed', open);
  if (!open || !lib) return;
  if (S.xrayOn) xray(false);
  if (!$('wiring').hidden) wiring(false);
  if (listed !== lib.ASSETS) {
    listed = lib.ASSETS;
    const by = Map.groupBy(Object.entries(lib.ASSETS), ([, a]) => a.group),
      el = (t, x) => {
        const e = document.createElement(t);
        if (x) e.textContent = x;
        return e;
      };
    $('assets').replaceChildren(
      ...[...by].flatMap(([g, l]) => {
        const d = el('div');
        d.append(
          ...l.map(([id, a]) => {
            const b = el('button'),
              i = el('img');
            i.src = `/kit/assets/pictures/${id}.jpg`;
            i.alt = '';
            b.dataset.asset = id;
            b.append(i, el('span', a.name), el('small', a.size));
            if (a.product) b.append(el('small', product(a.product)));
            b.onclick = () => place({ asset: id, name: a.name, turn: 0 });
            return b;
          }),
        );
        return [el('h3', g), d];
      }),
    );
  }
  for (const b of $('assets').querySelectorAll('button'))
    b.setAttribute('aria-pressed', placing?.asset === b.dataset.asset);
}
function place(p) {
  // null stops
  if (p && !info.placed)
    return say(
      'The viewer server is older than the Library. In Claude Code, type /mcp and reconnect "house".',
    );
  mover.cancel();
  placing = p;
  if (p) setStaging(true);
  /* or it would vanish where it is put */ S.ghost(null);
  hint(p && `Click where “${p.name}” goes`, 'Esc cancels');
  library();
  if (!p) return;
  rule(false);
  if ($('draw').getAttribute('aria-pressed') === 'true') $('draw').click();
  const A = assetOf(p.asset);
  S.ghost(
    lib.build(({ level, asset, ownAsset }) => {
      if (!lib.ASSETS[p.asset]) ownAsset(p.asset, A);
      level('ghost', { z: 0, ceiling: 8 });
      asset(p.asset, { at: [0, 0], z: 0 });
    }),
    A.r,
  );
  S.select(null);
  selbar();
}
const assetOf = id => lib.ASSETS[id] || model?.assets[id]; // from the library, or this house's own
const hangOf = p => {
  const A = assetOf(p.asset);
  return A?.hang + (p.cable ? p.cable - (A.cable ?? p.cable) : 0);
};
export const follow = q => {
    if (!placing || !q) return;
    placing.at = S.standing(...q, assetOf(placing.asset).r, hangOf(placing));
    S.ghostAt(placing.at, placing.turn);
  },
  twist = by => {
    if (placing) {
      placing.turn = (placing.turn + by + 360) % 360;
      S.ghostAt(placing.at, placing.turn);
    }
  };
const send = data =>
  (busy = busy.catch(() => {}).then(() => api('/api/place', { house: data.house, ...data }))); // one at a time, in order. The model is built again when the server says its file has changed
export async function drop(q) {
  follow(q);
  const p = placing;
  if (!p) return;
  if (!p.at)
    return say('There is nothing to stand on there. Click on a floor, the ground or a flat top.');
  const [x, y, z] = p.at;
  placing = null;
  hint(null);
  library();
  try {
    const { item } = await send({
      house,
      item: { name: p.name, asset: p.asset, at: [x, y], z, turn: p.turn },
    });
    S.sel = [{ id: item.id, kind: 'asset', mat: '', src: 'placed.json', at: p.at }];
    say(`Added ${item.id}.`);
  } catch (e) {
    S.ghost(null);
    say(`Could not put it there: ${e.message}`);
  }
}
export function actions(p) {
  const d = document.createElement('div'),
    b = (t, f) => {
      const x = document.createElement('button');
      x.textContent = t;
      x.onclick = f;
      d.append(x);
    };
  d.className = 'acts';
  b('Move', () => {
    rule(false);
    noting(false);
    if (P.on) P.set(false);
    if ($('draw').getAttribute('aria-pressed') === 'true') $('draw').click();
    mover.start();
  });
  b('Remove', async () => {
    const h = house;
    mover.cancel();
    clearTimeout(mover.soon);
    mover.soon = 0;
    const last = mover.item?.id === p.id ? mover.saved : p;
    put.held(null);
    S.vanish(p.id, true);
    S.select(null);
    selbar();
    try {
      await send({ house: h, remove: p.id });
      say(`Removed ${p.id}.`, 'Put it back', () => {
        if (h === house) S.vanish(p.id, false);
        return send({ house: h, item: last }).catch(e =>
          say(`Could not put it back: ${e.message}`),
        );
      });
    } catch (e) {
      if (h === house) S.vanish(p.id, false);
      say(`Could not remove it: ${e.message}`);
    }
  });
  return d;
}
$('libbtn').onclick = () => library($('library').hidden);
$('libx').onclick = () => library(false);
$('pturn').onclick = () => (placing ? twist(15) : mover.by(15));
$('pstop').onclick = unhand;
