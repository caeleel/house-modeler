import { Models } from './keep.js';
import { Mover } from './move.js';
import { Scene, EYE } from './scene.js';
import { KELVIN } from '../kit/lamps.js';
import { SheetView, open, pageSize, renderRegion, drawOverlay, sheetLines } from './sheets.js';
import { alongLine, Ruler, aim2 } from './measure.js';
import { parseLength, feet, exact, fileUrl, past, folder, readAs, VIDEO, filmOf } from './units.js';
import { history } from './history.js';
import { remarks } from './dxf.js';
import { drawPins, hitNote } from './notes.js';
import { Photo } from './photo.js';
import { ModelView, SHEET, MODEL } from './cad.js';
import { drawList, openOnes } from './reminders.js';
import { change, drawEstimate, rowsOf } from './estimate.js';
import { SHEETS, CSS, sheet, hasDrawings } from './drawings.js';
import { picture, pagePicture, dxf, detailFile, DETAIL_CSS } from './details.js';
import { SHEET as PAGE, pages as pagesOf } from '../kit/detail.js';
import { photobook } from './photobook.js';
import { loading, lightRing } from './loading.js';
import { houses } from './home.js';
import { bundle } from './share.js';
import { bare, isStaged } from './staging.js';
import { circuitOf, colorOf, feeding, placeName, wires } from './wiring.js';
import { Pies } from './pies.js';
import { WorkLog } from './worklog.js';
import { Floorplan } from './floorplan.js';
import { GROUPS as WOOD, PIPES, groupOf } from './xray.js';
import { describe, fits, lengthOf } from '../kit/framing.js';
const B = globalThis.BUNDLE ? bundle(globalThis.BUNDLE) : null; // set only in a bundle made by share/build.mjs: one house with a host and guests, without Claude, plans and lists
const $ = /** @type {(id: string) => any} */ (id => document.getElementById(id)),
  client = crypto.randomUUID(),
  MON = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const api = async (p, data) => {
  if (B) return B.api(p, data);
  if (past.v) {
    if (data && !/^\/api\/(state|reply|history|houses$)/.test(p))
      throw new Error(
        'this is an older version, only to look at. Go back to now, or start a branch from it',
      );
    p = p.replace(/^(\/api\/house\?id=[a-z0-9-]+)$/, `$1@${past.v.hash}`);
  }
  const r = await fetch(
      p,
      data ? { method: 'POST', body: data instanceof Blob ? data : JSON.stringify(data) } : {},
    ),
    o = await r.json();
  if (!r.ok) throw new Error(o.error);
  return o;
};
let house = null,
  info = null,
  model = null,
  version = 0,
  code = 0 /* the version its code last changed in */,
  built = 0,
  error = null,
  mode = 'sheets',
  marks = [],
  choices = {},
  before = {},
  waiters = [],
  job = Promise.resolve(),
  staging = true,
  /** @type {import('./scene.js').Scene | null} */
  S = null,
  V = null,
  C = null,
  P = null; // P: photo quality; C: the viewer for 3D files, made when one is first opened
const box = B ? B.box : localStorage,
  store = {
    get: k => {
      try {
        return JSON.parse(box[`hm:${house}:${k}`]);
      } catch {
        return undefined;
      }
    },
    set: (k, v) => (box[`hm:${house}:${k}`] = JSON.stringify(v)),
  };
const log = new WorkLog($('worklog'));
/** @type {any} */
let sayT,
  openedSaid = '';
const say = (t, label, act, warn) => {
  $('status').textContent = t;
  $('status').classList.toggle('warn', !!warn);
  if (act) {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = () => {
      $('status').textContent = '';
      act();
    };
    $('status').append(b);
  }
  clearTimeout(sayT);
  sayT = setTimeout(
    () => ($('status').textContent = ''),
    act || warn ? 15000 : Math.max(6000, t.length * 90),
  );
};

const ruler = new Ruler(); // the distances measured on the page
const mover = new Mover({
  scene: () => S,
  house: () => house,
  redraw: () => ink(),
  room: p => assetOf(p.asset)?.r ?? 0.5,
  hang: p => hangOf(p) || 0,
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
  save: (item, was, h) =>
    send({ house: h, item })
      .then(() =>
        say(`Moved ${item.id}.`, 'Put it back', () => {
          const p = send({ house: h, item: was });
          if (h === house) mover.put(was);
          return p.catch(e => say(`Could not put it back: ${e.message}`));
        }),
      )
      .catch(e => {
        say(`Could not move it: ${e.message}`);
        throw e;
      }),
});
const hint = (t, more) => {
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
// ---------- what Claude Code is told about this page
let known = null,
  st;
const report = () => {
  clearTimeout(st);
  st = setTimeout(push, 120);
};
function push() {
  clearTimeout(st);
  if (S && house && model)
    store.set('cam', { pos: S.pos, yaw: S.yaw, pitch: S.pitch, hour: S.hour, day: S.day });
  const s = {
    focused: document.hasFocus(),
    house,
    mode,
    past: past.v,
    selected: S?.sel || [],
    error,
    warnings: model?.warnings.length,
    options: model?.options.filter(o => !o.decided).map(o => ({ id: o.id, chosen: o.chosen })),
    marks: marks.filter(m => m.mode === kindOf()).map(m => ({ on: m.on })),
    measured: ruler.on
      ? ruler
          .of(kindOf())
          .map(m => ({ d: exact(m.d, m.step), square: m.sq, from: m.a, to: m.to, on: m.on }))
      : [],
  };
  if (house && mode === 'sheets' && !V.d && V.file) {
    s.file = V.file;
    if (VIDEO.test(V.file)) s.film = { at: film.currentTime || 0, on: !film.paused };
  }
  if (house && mode === 'sheets' && V.d)
    s.sheet = { key: `${V.file}#${V.page}`, region: V.region(), ptPerFt: V.sheet?.ptPerFt };
  if (house && mode === 'build') s.list = sub;
  if (house && in3d() && model) {
    const c = S.pick(0, 0),
      cam = S.active,
      p = cam.position,
      d = cam.getWorldDirection(p.clone()),
      eye = [p.x, -p.z, p.y];
    Object.assign(s, {
      eye,
      target: c?.at || [eye[0] + d.x * 10, eye[1] - d.z * 10, eye[2] + d.y * 10],
      room: mode === 'walk' ? S.roomAt(S.pos)?.id : null,
      center:
        c && `${c.part.kind} "${c.part.id}" (${c.part.mat}${c.part.src ? `, ${c.part.src}` : ''})`,
      hour: S.hour,
      day: S.day,
      bare: !staging,
    });
  }
  if (S && model) {
    const q = S.soft;
    s.light = {
      chip: !!q.chip,
      ...q.how,
      ahead: S.ahead.told(),
      wait: q.asked ? (performance.now() - q.asked) / 1000 : 0,
    };
  }
  return api(`/api/state?client=${client}`, s).catch(() => {});
}
const in3d = () => mode === 'walk' || mode === 'overview'; // the other tabs: 'sheets' (Plans) and 'build' (the lists)
const kindOf = () =>
  mode === 'build'
    ? onPaper()
      ? `paper ${sub}`
      : 'lists'
    : mode === 'sheets'
      ? `${V?.file}#${V?.page}`
      : '3d';

// ---------- building the model from the house's code; every version gets fresh module URLs
// While the user is moving something, the house is not built again: its pieces already stand where they were put, and the file has the new place. Only when they select something else, leave the view or need a true picture (`letGo`) is it built, once for all those moves (user). held = the thing's id
// Something taken away disappears at once, and the house is built without it when the user pauses (`later`)
const models = new Models(); // the last few, for flipping back
// what the house on show was built with, to build it with other choices in the same way. full: every choice as it stood, also those that were left at their standard
let oven = null;
const likeOf = (run, given) =>
  JSON.stringify({
    ...given,
    choices: Object.entries({
      ...(oven?.run === run ? oven.full : {}),
      ...given.choices,
    }).sort(),
  });
function buildWith(choices) {
  const { run, make } = oven,
    given = { ...oven.given, choices },
    like = likeOf(run, given);
  let m = models.get(run, like);
  if (!m) {
    m = make(given);
    models.put(run, like, m);
  }
  return m;
}
let stamped = { built: -1, run: '', like: '' };
const pies = new Pies({
  stamp: () => {
    if (stamped.built !== S.built || stamped.run !== oven.run)
      stamped = {
        built: S.built,
        run: oven.run,
        like: `${oven.run} ${likeOf(oven.run, { ...oven.given, choices })}`,
      };
    return stamped.like;
  },
  scene: () => (in3d() && !P?.on && !held && !later && !error ? S : null),
  choices: () => choices,
  model: () => (oven ? model : null),
  store,
  build: buildWith,
  idle: () => performance.now() - stirred,
  room: n => (models.most = n),
  say: t => say(t),
  log: m => log.say(m),
});
let held = null,
  ran = 0,
  /** @type {any} */
  later = 0,
  stirred = 0;
function letGo() {
  if (!held && !later) return job;
  return rebuild();
}
for (const t of ['pointerdown', 'pointermove', 'keydown', 'keyup', 'wheel'])
  addEventListener(t, () => (stirred = performance.now()), { capture: true, passive: true });
const quiet = () => {
  clearTimeout(later);
  later = setTimeout(() => {
    if (performance.now() - stirred < 1200 || S.keys.size) quiet();
    else letGo();
  }, 400);
};
async function hold() {
  const h = house,
    id = mover.item?.id,
    want = version,
    on = () =>
      h === house &&
      want === version &&
      !past.v &&
      code === ran &&
      !error &&
      in3d() &&
      !P?.on &&
      !waiters.length; /* Claude wants a picture of it */
  if (!on() || (!id && !S.gone?.size)) return rebuild();
  try {
    await job;
    await busy;
    const now = await api(`/api/house?id=${h}`),
      gone = S.gone || new Set(),
      rest = l => JSON.stringify(l.filter(p => p.id !== id && !gone.has(p.id))),
      at = id && now.placed?.find(p => p.id === id),
      q = mover.saved;
    if (want !== version) return; /* a newer one is on its way here */
    const same =
      at &&
      q &&
      Math.hypot(at.at[0] - q.at[0], at.at[1] - q.at[1], at.z - q.z) < 0.002 &&
      Math.abs((at.turn || 0) - (q.turn || 0)) < 0.01;
    if (
      on() &&
      mover.item?.id === id &&
      (!id || same) &&
      !now.placed.some(p => gone.has(p.id)) &&
      rest(now.placed) === rest(model.placed) &&
      ['decisions', 'colors', 'sheets', 'files'].every(
        k => JSON.stringify(now[k]) === JSON.stringify(info[k]),
      )
    ) {
      if (id && mover.off()) held = id;
      else if (gone.size) quiet();
      return;
    }
  } catch {}
  return rebuild();
}
function rebuild() {
  held = null;
  clearTimeout(later);
  later = 0;
  return (job = job.then(async () => {
    const want = version,
      from = code || want,
      h = house,
      v = past.v,
      T = [performance.now()],
      lap = () => T.push(performance.now());
    if (!h) return;
    try {
      const key = `${h}@${v?.hash || ''}`;
      if (picks.key !== key) picks = { key, set: {} };
      const early = { ...picks.set };
      info = await api(`/api/house?id=${h}`);
      if (!B && h === house) choices = { ...choices, ...info.choices, ...early, ...picks.set };
      let m = null,
        err = null;
      try {
        const [kit, { ASSETS }] = B
          ? [B.kit, B.kit]
          : await Promise.all([
              import(`/v/${from}/kit/index.js`),
              import(`/v/${from}/kit/assets/index.js`),
            ]);
        lib = { build: kit.build, ASSETS };
        const made = B ? B.code : await import(`/v/${from}/houses/${folder(h)}/house.js`);
        lap();
        const given = {
            choices,
            decisions: info.decisions || {},
            placed: info.placed || [],
            colors: info.colors || {},
          },
          run = `${folder(h)} ${from}`;
        if (oven?.run !== run) oven = null;
        oven = { run, full: oven?.full, given, make: g => kit.build(made.default, g) };
        m = buildWith(choices);
        oven.full = Object.fromEntries(m.options.map(o => [o.id, o.chosen]));
        lap();
      } catch (e) {
        err =
          e.message + (e instanceof SyntaxError || !/\(houses\//.test(e.message) ? where(e) : '');
      }
      await S?.soft.able;
      if (h !== house || v !== past.v) return;
      error = err;
      if (m) {
        const first = !model?.walls.length && m.walls.length,
          old = !B && !v && known === h && new Set(model?.warnings.map(w => w.msg)),
          fresh = old ? m.warnings.filter(w => !old.has(w.msg)) : [];
        known = v ? null : h;
        if (fresh.length)
          say(
            `Model check: ${fresh[0].msg}.${fresh.length > 1 ? ` And ${fresh.length - 1} more; ask Claude about them.` : ''}`,
            '',
            null,
            true,
          );
        /* only what an edit has just brought up, not the ones that stand */ model = m;
        ran = from;
        S.gone = new Set(
          [...(S.gone || [])].filter(id => (info.placed || []).some(p => p.id === id)),
        );
        /* still in the file: its removal is on the way */ hooks.tint?.();
        if (!placing) {
          S.ghost(null);
        }
        if (info.lights) S.levels = new Map(Object.entries(info.lights));
        const t0 = performance.now();
        S.foliageOn = !!store.get('painted');
        $('paintbtn').setAttribute('aria-checked', S.foliageOn);
        contact(store.get('contact') ?? true);
        S.setModel(shownModel(), h);
        S.soft.how.edit = { load: T[1] - T[0], build: T[2] - T[1], scene: performance.now() - t0 };
        S.timed = true;
        log.say({
          text: `house built in ${((T[2] - T[0] + performance.now() - t0) / 1000).toFixed(1)} s`,
        });
        /* how long an edit held the page up: told to Claude */ $('wirebtn').hidden =
          !m.circuits.length;
        $('xraybtn').hidden = !!B || !m.framing.members.length;
        wiring();
        xray();
        if (first) arrive();
        V.model = m;
      }
      paint();
    } catch (e) {
      error = e.message;
      paint();
    }
    built = Math.max(built, want);
    waiters = waiters.filter(([v, f]) => v > built || f());
    report();
  }));
}
// staging off: the view leaves out furniture, lamps and other loose things and shows the electrical boxes of the lamps instead. `model` stays the whole house, S.model is what shows. Like another choice, it takes a moment until the light is worked out again
const shownModel = () => (staging ? model : bare(model));
function setStaging(on, keep = true) {
  if (keep) store.set('staging', on);
  if (on === staging) return;
  staging = on;
  $('staging').setAttribute('aria-checked', on);
  if (S && model) {
    S.setModel(shownModel(), house);
    wiring();
    selbar();
    ink();
  }
  report();
}
$('staging').onclick = () => setStaging(!staging);
// the menu of the looks one seldom changes: it stays open while switching, until a click elsewhere or Escape
function looks(open) {
  $('looks').hidden = !open;
  $('lookbtn').setAttribute('aria-expanded', open);
}
$('lookbtn').onclick = () => looks($('looks').hidden);
addEventListener(
  'pointerdown',
  e => {
    if (!$('looks').hidden && !e.target.closest?.('#glook')) looks(false);
  },
  true,
);
addEventListener(
  'keydown',
  e => {
    if (e.code === 'Escape' && !$('looks').hidden) {
      e.stopImmediatePropagation();
      looks(false);
      $('lookbtn').focus();
    }
  },
  true,
);
const where = e => {
  const m = (e.stack || '').match(/houses\/([^?:)\s]+):(\d+)/);
  return m ? ` (houses/${m[1].replace(/@[0-9a-f]{40}/, '')}:${m[2]})` : '';
};
const settled = v =>
  built >= v
    ? Promise.resolve()
    : new Promise(r => {
        waiters.push([v, r]);
        setTimeout(r, 15000);
      });
function arrive() {
  for (const m in FOV) S.setFov(m, store.get('fov')?.[m] || FOV[m]);
  const c = store.get('cam');
  if (c) {
    Object.assign(S, c);
    S.aim();
  } else if (model.rooms[0]) {
    const v = S.viewIn(model.rooms[0].id);
    S.place(v.eye, v.target);
  }
  S.frame();
  S.light();
  sun();
}

// ---------- page furniture
function paint() {
  if (!info) return;
  const name = info.name || info.title; // as called on this computer (home.js); drawings are printed with the title
  $('title').textContent = name;
  document.title = B ? name : `${name} · House modeler`;
  const has = !!model?.walls.length;
  fileList();
  V.sheet = info.sheets[`${V.file}#${V.page}`];
  if (V.d && V.house === house && (V.sheet?.turn || 0) !== V.turn && !turning) {
    turning = true;
    show(V.file, V.page).finally(() => (turning = false));
  }
  const scaled = Object.values(info.sheets).some(s => s.ptPerFt),
    li = (t, d) => {
      const l = document.createElement('li');
      l.className = d ? 'done' : '';
      l.append(...[].concat(t));
      return l;
    },
    code = document.createElement('code');
  code.textContent = 'Build this house from the plans';
  noteList();
  $('next').hidden = has;
  if (!has) {
    const h = document.createElement('h2'),
      ol = document.createElement('ol');
    h.textContent = 'Getting started';
    ol.append(
      li('Add plans, elevations and photos', info.files.length),
      li('Open the main floor plan, press Set scale, and mark a length you know', scaled),
      li(['In Claude Code, opened in the house-modeler folder, say:', code]),
    );
    $('next').replaceChildren(h, ol);
  }
  for (const b of $('tabs').children) {
    b.setAttribute('aria-selected', b.dataset.mode === mode);
    b.disabled = /walk|overview/.test(b.dataset.mode) && !has;
  }
  const sh = mode === 'sheets',
    no3d = !in3d(),
    ls = mode === 'build';
  const flat = !V.file || SHEET.test(V.file),
    cad = sh && !flat && MODEL.test(V.file),
    movie = sh && !!V.file && VIDEO.test(V.file);
  filmPage(movie);
  $('sheet').hidden = !sh || !flat || !allFiles().length;
  $('cad').hidden = $('gcad').hidden = !cad;
  $('kept').hidden = !sh || flat || cad || movie;
  $('gdraw').hidden = ls || (sh && !flat);
  if (sh && !flat && !cad && !movie) {
    $('kept').querySelector('h2').textContent = plain(V.file);
    const a = $('kept').querySelector('a');
    a.href = fileUrl(house, V.file);
    a.download = plain(V.file);
  }
  $('view').hidden = no3d;
  $('empty').hidden = !(sh && !allFiles().length);
  $('gsheet').hidden = !sh || !V.file || !flat;
  $('gsun').hidden =
    $('gexpo').hidden =
    $('gplace').hidden =
    $('gsnap').hidden =
    $('glook').hidden =
      no3d;
  if (no3d) looks(false);
  $('gstage').hidden = no3d || !isStaged(model);
  $('staging').setAttribute('aria-checked', staging);
  $('papers').hidden = !sh;
  $('decide').hidden = no3d;
  $('subtabs').hidden = !ls;
  $('lists').hidden = !ls || onPaper();
  $('drawings').hidden = !ls || !onPaper();
  library();
  $('gover').hidden = mode !== 'overview';
  $('tools').hidden = ls || (sh && !allFiles().length);
  $('error').hidden = !error;
  $('error').textContent = error
    ? `The model has an error, so this shows the last version that worked.\n${error}`
    : '';
  const l = siblings(),
    i = l.indexOf(V.file);
  $('tofilm').hidden = i < 0;
  $('pno').textContent =
    i >= 0
      ? `Picture ${i + 1} of ${l.length}`
      : V.d
        ? V.d.dxf
          ? `${V.d.dxf.pages[V.page - 1].name} (${V.page} of ${V.d.pages})`
          : `Page ${V.page} of ${V.d.pages}`
        : '';
  layers();
  $('pprev').disabled = i >= 0 ? !i : V.page <= 1;
  $('pnext').disabled = i >= 0 ? i > l.length - 2 : !V.d || V.page >= V.d.pages;
  for (const e of [$('pprev'), $('pno'), $('pnext')]) e.hidden = !V.d || (i < 0 && V.d.pages < 2);
  for (const [b, w] of [
    ['pprev', 'Previous'],
    ['pnext', 'Next'],
  ])
    $(b).setAttribute('aria-label', `${w} ${i >= 0 ? 'picture' : 'page'}`);
  $('over').disabled = !(has && V.sheet?.ptPerFt && V.sheet.origin);
  $('scale').textContent = V.sheet?.ptPerFt ? 'Reset scale' : 'Set scale';
  const lv = (model?.levels || []).filter(l => model.rooms.some(r => r.level === l.id));
  $('upto').hidden = lv.length < 2;
  $('upto').replaceChildren(
    ...lv.map(l => new Option(l === lv.at(-1) ? 'All levels' : `Up to ${l.id}`, l.id)),
  );
  $('upto').value = S.upTo && lv.some(l => l.id === S.upTo) ? S.upTo : lv.at(-1)?.id || '';
  const el = (t, x, c) => {
      const e = document.createElement(t);
      if (x) e.textContent = x;
      if (c) e.className = c;
      return e;
    },
    opts = model?.options || [],
    open = opts.filter(o => !o.decided),
    done = opts.filter(o => o.decided);
  $('choices').hidden = !open.length;
  const hide = store.get('hide eliminated') ?? true,
    tick = $('hideno').querySelector('input');
  $('hideno').hidden = !open.some(o => o.alts.some(v => v.rejected));
  tick.checked = hide;
  tick.onchange = () => {
    store.set('hide eliminated', tick.checked);
    paint();
  }; // an eliminated one that is showing stays listed
  $('options').replaceChildren(
    ...open.map(o => {
      const g = el('div', '', 'pick'),
        h = el('header'),
        k = el('button', 'Settle', 'quiet away'),
        a = el('div', '', 'alts');
      k.title = 'Keep the one showing and put this choice away';
      k.setAttribute('aria-label', `Settle ${o.id}, keeping the one showing`);
      k.onclick = () => putAway(o, k);
      h.append(el('b', o.id), k);
      a.append(
        ...o.alts
          .filter(v => !hide || !v.rejected || v.name === o.chosen)
          .map(v => {
            const x = el('button', v.label, v.rejected ? 'no' : '');
            x.setAttribute('aria-pressed', v.name === o.chosen);
            if (v.rejected) x.title = `Rejected: ${v.rejected}`;
            x.onclick = () => choose(o.id, v.name);
            const row = el('div', '', 'alt');
            row.append(x, pies.button(o, v));
            return row;
          }),
      );
      g.append(h, a);
      return g;
    }),
  );
  {
    const d = $('settled'),
      l = el('dl');
    d.hidden = !done.length;
    for (const o of done) {
      const r = el('div'),
        b = el('button', 'Unsettle', 'quiet away');
      b.title = 'Bring this choice back';
      b.setAttribute('aria-label', `Unsettle ${o.id}, bringing the choice back`);
      b.onclick = () => bringBack(o, b);
      b.hidden = !!B || !!past.v;
      r.append(
        el('dt', o.id),
        el('dd', o.alts.find(a => a.name === o.chosen)?.label || o.chosen),
        b,
      );
      l.append(r);
    }
    d.replaceChildren(
      (() => {
        const s = el('summary', 'Settled ');
        s.append(el('span', String(done.length), 'n'));
        return s;
      })(),
      l,
    );
  }
  book?.paint();
  lens();
  height();
  selbar();
  lists();
  V.draw();
  ink();
}
// make and model of a real product, for ordering it
const product = p =>
  `${p.make} ${p.model || '(model to be confirmed)'}${p.no ? `, no. ${p.no}` : ''}`;
function selbar() {
  if (held)
    setTimeout(() => {
      if (held && (!in3d() || mover.item?.id !== held)) letGo();
    }, 30);
  /* after the outline is gone */ const s = S.sel;
  $('selbar').hidden = $('aimbtn').disabled = !in3d() || !s.length;
  if (!s.length) mover.watch(null);
  if (s.length) {
    const m = document.createElement('small');
    const M = s.length === 1 && s[0].member;
    m.textContent = M
      ? `${M.size || ''}, ${feet(lengthOf(M.P))} long${M.assumed ? ', proposed' : ''} · Claude can see this selection`
      : B
        ? s.length > 1
          ? ''
          : s[0].mat
        : s.length > 1
          ? 'Claude can see this selection'
          : `${s[0].mat} · Claude can see this selection`;
    $('selbar').replaceChildren(s.map(x => x.id).join(', '), m);
    const o =
      s.length === 1 && model.objects.find(o => o.id === s[0].id && o.kind === s[0].kind)?.product;
    if (o) {
      /** @type {any} */
      const l = document.createElement(o.url ? 'a' : 'span');
      l.className = 'product';
      l.textContent = product(o);
      if (o.url) {
        l.href = o.url;
        l.target = '_blank';
        l.rel = 'noopener';
      }
      m.before(l);
    }
    const p = s.length === 1 && s[0].kind === 'asset' && model.placed.find(p => p.id === s[0].id);
    mover.watch(p && !B && !past.v ? p : null);
    if (p && !B && !past.v) $('selbar').append(actions(p));
    const lamp = s.length === 1 && `${s[0].kind} ${s[0].id}`;
    if (s.length === 1 && !B && !past.v && tintable(s[0].mat)) $('selbar').append(tinter(s[0].mat));
    if (lamp && model.lamps.some(l => l.id === lamp)) {
      const by = feeding(model, lamp).flatMap(c => c.at.map(a => placeName(model, a)));
      if (by.length) {
        const w = document.createElement('small');
        w.textContent = `Switched at: ${by.join(' · ')}`;
        $('selbar').append(w);
      }
      $('selbar').append(dimmer(lamp));
    }
    if (s.length === 1 && s[0].kind === 'asset')
      for (const p of model.paddles.filter(p => p.plate === s[0].id)) {
        const w = document.createElement('small'),
          c = circuitOf(model, p);
        w.textContent = `${placeName(model, p).split(', ')[1] || 'works'}: ${c ? c.name : 'nothing yet'}`;
        $('selbar').append(w);
      }
  }
}
// the color of the material that was clicked, for solid ones and for concrete and stucco (not wood, tiles, cloth, glass and plants). Kept in the house's colors.json: all that is made of this material changes with it
const tintable = n => {
  const m = model.materials[n];
  return (
    !!m &&
    /^#[0-9a-f]{6}$/i.test(m.color) &&
    (m.pick ||
      !(
        m.image ||
        m.leaf ||
        m.bark ||
        m.frost ||
        m.ghost ||
        m.opacity < 1 ||
        (m.pattern &&
          !/^(concrete|stucco|aggregate|rawclay|boardform|plankform|corrugated)$/.test(m.pattern))
      ))
  );
}; // `pick: true` on a material: also a patterned one
const tintRoot = n => {
  const g = model.materials[n]?.group;
  return g && model.materials[g] ? g : n;
}; // materials with the same `group` share one color: that of the material it names
let tintBusy = Promise.resolve();
function tinter(clicked) {
  const mat = tintRoot(clicked),
    all = Object.keys(model.materials).filter(
      k => k === mat || (tintRoot(k) === mat && !Object.hasOwn(info.colors || {}, k)),
    ),
    h = house,
    d = document.createElement('div'),
    t = document.createElement('span'),
    c = document.createElement('input'),
    x = document.createElement('input'),
    b = document.createElement('button'),
    n = new Set(model.parts?.filter(p => all.includes(p.mat)).map(p => `${p.kind} ${p.id}`)).size,
    now = () => model.materials[mat]?.color.toLowerCase();
  d.className = 'dim tint';
  t.textContent = 'Color';
  c.type = 'color';
  c.setAttribute('aria-label', `Color of ${mat}`);
  x.type = 'text';
  x.maxLength = 7;
  x.spellcheck = false;
  x.setAttribute('aria-label', 'Color as a number, such as #5b6166');
  b.type = 'button';
  b.textContent = 'Reset';
  d.title = n > 1 ? `Changes everything made of "${mat}": ${n} things` : `Changes "${mat}"`;
  const fill = () => {
      if (!now()) return;
      c.value = now();
      if (document.activeElement !== x) x.value = now();
      b.style.visibility = Object.hasOwn(info.colors || {}, mat) ? '' : 'hidden';
    },
    show = v => all.forEach(k => S.tint(k, v));
  const keep = v =>
    (tintBusy = tintBusy
      .then(async () => {
        const r = await api('/api/color', { house: h, mat, color: v });
        if (h === house && info) {
          info.colors = r.colors;
          b.style.visibility = v ? '' : 'hidden';
        }
      })
      .catch(e => say(`Color not saved: ${e.message}`))); // the page then builds the house again, and the light with it
  c.oninput = () => {
    x.value = c.value;
    show(c.value);
  };
  c.onchange = () => keep(c.value);
  x.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Enter') x.blur();
  };
  x.onchange = () => {
    const v = `#${x.value.trim().replace(/^#/, '').toLowerCase()}`;
    if (!/^#[0-9a-f]{6}$/.test(v)) {
      x.value = now();
      return say('Write a color as six digits, such as #5b6166.');
    }
    x.value = c.value = v;
    show(v);
    keep(v);
  };
  b.onclick = () => keep(null);
  hooks.tint = () => {
    if (d.isConnected && h === house) fill();
  };
  d.append(t, c, x, b);
  fill();
  return d;
}
// a lamp that is selected gets a switch and two sliders: brightness, from a tenth to ten times its power in the code in even steps to the eye, shown in lumens, and color temperature. Kept in the house's lights.json
let dimBusy = Promise.resolve();
const hooks = {}; // what to refresh when a lamp goes on or off
function dimmer(id) {
  const box = document.createElement('div'),
    h = house,
    now = () => S.setting(id),
    own = S.kelvin(id),
    rows = [];
  const keep = () => {
    const { level, kelvin = null } = now();
    dimBusy = dimBusy
      .catch(() => {})
      .then(async () => {
        const old = new Error(
          'the viewer server is older than this slider. In Claude Code, type /mcp and reconnect "house", then move it again',
        );
        if (!info?.lights) throw old;
        const r = await api('/api/light', { house: h, id, level, kelvin });
        if (kelvin && r.lights[id]?.kelvin !== kelvin) throw old;
        if (h === house && info) info.lights = r.lights;
      })
      .catch(e => say(`Lamp not saved: ${e.message}`));
  };
  const row = (name, /** @type {number[]} */ [min, max, step], read, text, to, same, reset) => {
    const d = document.createElement('label'),
      t = document.createElement('span'),
      i = document.createElement('input'),
      o = document.createElement('output'),
      b = document.createElement('button'),
      set = v => {
        S.dim(id, v);
        rows.forEach(f => f());
      };
    d.className = 'dim';
    t.textContent = name;
    i.type = 'range';
    i.min = String(min);
    i.max = String(max);
    i.step = String(step);
    i.setAttribute('aria-label', name);
    b.type = 'button';
    b.textContent = 'Reset';
    i.oninput = () => set(to(+i.value));
    i.onchange = keep;
    b.onclick = e => {
      e.preventDefault();
      set(reset);
      keep();
    };
    d.append(t, i, o, b);
    box.append(d);
    rows.push(() => {
      i.value = read();
      o.textContent = text();
      i.setAttribute('aria-valuetext', o.textContent);
      b.style.visibility = same() ? 'hidden' : '';
    });
    return i;
  };
  const sw = document.createElement('label'),
    lit = document.createElement('button'),
    name = document.createElement('span');
  sw.className = 'dim';
  name.textContent = 'Light';
  lit.type = 'button';
  lit.className = 'switch';
  lit.setAttribute('role', 'switch');
  lit.setAttribute('aria-label', 'Light');
  lit.onclick = () => S.switchLamp(id);
  sw.append(name, lit);
  box.append(sw);
  rows.push(() => lit.setAttribute('aria-checked', S.isLit(id)));
  hooks.dim = () => {
    if (box.isConnected && h === house && S.model?.lamps.some(l => l.id === id))
      rows.forEach(f => f());
  }; // it also follows dusk and the door of a fridge
  row(
    'Brightness',
    [-100, 100, 1],
    () => Math.round(Math.log10(now().level) * 100),
    () => {
      const [all, n] = S.lumens(id),
        f = v => +v.toPrecision(2);
      return n > 1 ? `≈ ${n} × ${f(all / n)} lm` : `≈ ${f(all)} lm`;
    },
    v => ({ level: Math.abs(v) < 3 ? 1 : +(10 ** (v / 100)).toFixed(3) }),
    () => now().level === 1,
    { level: 1 },
  );
  row(
    'Temperature',
    [...KELVIN, 50],
    () => now().kelvin ?? own,
    () => `${now().kelvin ?? own} K`,
    v => ({ kelvin: v === own ? undefined : v }),
    () => !now().kelvin,
    { kelvin: undefined },
  ).className = 'warmth';
  box.title =
    'Lumens are approximate, for the bulb without its shade. An old 60 W bulb gives about 800.';
  rows.forEach(f => f());
  return box;
}
// ---------- the files in Plans, under headings once any is sorted (files.json). Double-clicking a name (or F2) renames it or moves it to another heading; pictures Claude made to work from are in a group of their own
const GROUPS = [
    'Plans',
    'Elevations',
    'Sections',
    'Site diagrams',
    'Site photos',
    'Precedents',
    'Product specs',
  ],
  UNSORTED = 'Not sorted yet'; // the usual headings, in this order; others in files.json follow
let renaming = null,
  shown = false,
  last = {};
const stillsOf = f => (info.stills?.[f] || []).map(n => `stills/${f}/${n}`),
  siblings = () => stillsOf(filmOf(V.file)),
  allFiles = () => [
    ...info.files,
    ...(info.working || []),
    ...Object.keys(info.stills || {}).flatMap(stillsOf),
  ],
  plain = f => f.replace(/^(working|stills\/[^/]+)\//, '');
// a video: the player, and under it the pictures Claude took out of it (server/video.mjs). A click on one opens it like any photo, with notes and drawing; one on its time goes to that moment in the video
const film = /** @type {HTMLVideoElement} */ (document.querySelector('#film video'));
let filmSet = '';
function filmPage(on) {
  $('film').hidden = !on;
  if (!on) return film.pause();
  const u = fileUrl(house, V.file);
  if (film.getAttribute('src') !== u) {
    $('filmbad').hidden = true;
    film.src = u;
    const a = $('filmbad').querySelector('a');
    a.href = u;
    a.download = V.file;
    $('film').scrollTop = 0;
  }
  const l = stillsOf(V.file),
    key = l.map(f => fileUrl(house, f)).join('\n') + version;
  $('filmnone').hidden = !!l.length;
  if (key === filmSet) return;
  filmSet = key;
  $('stills').replaceChildren(
    ...l.map(f => {
      const [, m, s, name] = plain(f).match(/^(\d+)m([\d.]+)s ?(.*)\.jpg$/),
        t = `${m}:${String(Math.floor(s)).padStart(2, '0')}`,
        fig = document.createElement('figure'),
        b = document.createElement('button'),
        i = document.createElement('img'),
        c = document.createElement('figcaption'),
        at = document.createElement('button');
      b.className = 'shot';
      b.title = 'Open this picture';
      i.loading = 'lazy';
      i.src = fileUrl(house, f);
      i.alt = name || `The video at ${t}`;
      b.append(i);
      b.onclick = () => show(f, 1);
      at.className = 'at';
      at.textContent = t;
      at.title = 'Go to this moment in the video';
      at.onclick = () => {
        film.pause();
        film.currentTime = m * 60 + +s;
        film.scrollIntoView({ block: 'nearest' });
      };
      c.append(at, name);
      fig.append(b, c);
      return fig;
    }),
  );
}
film.onerror = () => {
  if (film.getAttribute('src')) $('filmbad').hidden = false;
};
for (const e of ['play', 'pause', 'seeked']) film.addEventListener(e, () => report());
addEventListener('hashchange', () => film.pause());
$('tofilm').onclick = () => show(filmOf(V.file), 1);
function fileList() {
  if (renaming && allFiles().includes(renaming)) return;
  renaming = null; // not while a name is being typed
  const row = f => {
    const d = document.createElement('div'),
      b = document.createElement('button'),
      small = t => {
        const s = document.createElement('small');
        s.textContent = t;
        b.append(s);
      },
      on = mode === 'sheets' && (V.file === f || filmOf(V.file) === f);
    b.textContent = plain(f);
    const ns = Object.entries(info.sheets)
      .filter(([k, v]) => v.notes?.length && k.slice(0, k.lastIndexOf('#')) === f)
      .map(([k]) => +k.slice(k.lastIndexOf('#') + 1))
      .sort((a, c) => a - c);
    if (ns.length) small(/\.pdf$/i.test(f) ? `Notes on page ${ns.join(', ')}` : 'Has notes');
    if (!SHEET.test(f))
      small(
        MODEL.test(f)
          ? '3D file'
          : VIDEO.test(f)
            ? `Video${info.stills?.[f]?.length ? `, ${info.stills[f].length} picture${info.stills[f].length > 1 ? 's' : ''}` : ''}`
            : 'Kept for the record',
      );
    b.setAttribute('aria-current', String(on));
    b.title = f.startsWith('working/')
      ? 'Double-click to rename'
      : 'Double-click to rename or move to another group';
    b.onclick = e => {
      const twice = e.detail > 0 && last.f === f && e.timeStamp - last.t < 500;
      last = twice ? {} : { f, t: e.timeStamp };
      if (twice) return rename(f, d);
      if (on && V.file === f) return;
      go('sheets');
      show(f, 1);
    }; // counted here, since the first click redraws the list and a dblclick would get lost
    b.onkeydown = e => {
      if (e.key === 'F2') {
        e.preventDefault();
        rename(f, d);
      }
    };
    d.append(b);
    return d;
  };
  const G = info.groups || {},
    by = Map.groupBy(info.files, f => G[f] || UNSORTED),
    names = [...new Set([UNSORTED, ...GROUPS, ...by.keys()])].filter(n => by.has(n)),
    closed = store.get('closed') || [];
  const L = names.every(n => n === UNSORTED)
    ? info.files.map(row)
    : names.map(n => {
        const d = document.createElement('details'),
          s = document.createElement('summary'),
          here = mode === 'sheets' && by.get(n).includes(filmOf(V.file) || V.file);
        d.className = 'group';
        s.textContent = n;
        d.open = here || !closed.includes(n);
        s.onclick = () => {
          const c = new Set(store.get('closed') || []);
          d.open ? c.add(n) : c.delete(n);
          store.set('closed', [...c]);
        };
        d.append(s, ...by.get(n).map(row));
        return d;
      });
  if (info.working?.length) {
    const d = document.createElement('details'),
      s = document.createElement('summary');
    s.textContent = `Claude's working pictures (${info.working.length})`;
    d.open = shown || (mode === 'sheets' && !!V.file?.startsWith('working/'));
    d.ontoggle = () => (shown = d.open);
    d.append(s, ...info.working.map(row));
    L.push(d);
  }
  $('files').replaceChildren(...L);
}
function rename(f, row) {
  closeNote(true);
  renaming = f;
  const ext = f.match(/\.[^.]*$/)[0],
    form = document.createElement('form'),
    i = document.createElement('input'),
    ok = document.createElement('button'),
    no = document.createElement('button');
  i.value = plain(f).slice(0, -ext.length);
  i.maxLength = 90;
  i.setAttribute('aria-label', 'New name');
  ok.textContent = 'Save';
  ok.className = 'primary';
  no.type = 'button';
  no.textContent = 'Cancel';
  const done = () => {
    renaming = null;
    paint();
  };
  no.onclick = done;
  i.onkeydown = e => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      done();
    }
  };
  const g = document.createElement('select'),
    was = info.groups?.[f] || '';
  g.setAttribute('aria-label', 'Group');
  g.append(
    new Option(UNSORTED, ''),
    ...[...new Set([...GROUPS, ...Object.values(info.groups || {})])].map(n => new Option(n, n)),
  );
  g.value = was;
  g.onkeydown = i.onkeydown;
  form.append(i, ...(info.groups && !f.startsWith('working/') ? [g] : []), ok, no);
  row.replaceChildren(form);
  i.focus();
  i.select();
  form.onsubmit = async e => {
    e.preventDefault();
    if (turning) return;
    const h = house;
    turning = true;
    ok.disabled = true;
    try {
      // `turning` also keeps an update from reopening the file under its old name
      await saving;
      const n = (await api('/api/rename', { house: h, file: f, name: i.value })).file;
      if (g.value !== was) await api('/api/group', { house: h, file: n, group: g.value });
      const fresh = await api(`/api/house?id=${h}`);
      if (h !== house) return;
      info = fresh;
      for (const m of marks)
        if (m.mode.slice(0, m.mode.lastIndexOf('#')) === f)
          m.mode = n + m.mode.slice(m.mode.lastIndexOf('#'));
      if (filmOf(V.file) === f) {
        V.file = `stills/${n}/${plain(V.file)}`;
        store.set('sheet', [V.file, 1]);
      }
      if (V.file === f) {
        V.file = n;
        if (C?.key === `${readAs(h)}/${f}`) C.key = `${readAs(h)}/${n}`;
        store.set('sheet', [n, V.page]);
      }
      renaming = null;
      paint();
      report();
    } catch (x) {
      say(`Could not save that: ${x.message}`);
      ok.disabled = false;
      i.focus();
    } finally {
      turning = false;
    }
  };
}
// ---------- notes pinned to a spot on a sheet: click drops the arrowhead, then type
let turning = false,
  saving = Promise.resolve(),
  draft = null; // the note being written: { house, key, n, fresh }
const noteKey = () => (mode === 'sheets' && V.d && info ? `${V.file}#${V.page}` : null);
function noteList() {
  const key = noteKey();
  $('notes').hidden = !key;
  if (draft && (draft.house !== house || draft.key !== key)) closeNote(true);
  const saved = (key && info.sheets[key]?.notes) || [],
    mine = draft?.key === key ? draft : null;
  V.notes = mine
    ? mine.fresh
      ? [...saved.filter(n => n.id !== mine.n.id), mine.n]
      : saved.map(n => (n.id === mine.n.id ? mine.n : n))
    : saved;
  V.editing = mine?.n.id;
  if (!key) return;
  const h = document.createElement('h2'),
    p = document.createElement('p');
  h.textContent = V.d.pages > 1 ? `Notes on page ${V.page}` : 'Notes';
  p.textContent = 'None yet. Press Add note, then click a spot on the drawing.';
  $('notes').replaceChildren(
    h,
    ...(saved.length
      ? saved.map((n, i) => {
          const b = document.createElement('button');
          b.textContent = `${i + 1}. ${n.text}`;
          b.onclick = () => {
            const [x, y] = V.toSheet(0, 0),
              W = V.c.clientWidth / V.v.k,
              H = V.c.clientHeight / V.v.k;
            if (n.at[0] < x || n.at[1] < y || n.at[0] > x + W || n.at[1] > y + H) {
              V.v.x = n.at[0] - W / 2;
              V.v.y = n.at[1] - H / 2;
              V.settle();
            }
            editNote(n);
          };
          return b;
        })
      : [p]),
  );
}
function noting(on) {
  if (on) {
    measure(false);
    rule(false);
    if ($('draw').getAttribute('aria-pressed') === 'true') $('draw').click();
    closeNote(true);
    say('Click the spot the note is about.');
  }
  V.tool = on ? 'note' : null;
  $('addnote').setAttribute('aria-pressed', !!on);
  $('stage').classList.toggle('noting', !!on);
}
function editNote(n, fresh = false) {
  if (draft) closeNote(true);
  draft = { house, key: noteKey(), n: { ...n }, fresh };
  $('etext').value = n.text;
  $('edel').hidden = fresh;
  $('edit').hidden = false;
  noteList();
  V.draw();
  placeEditor();
  $('etext').focus();
}
function placeEditor() {
  if (!draft) return;
  const h = V.hits?.find(h => h.n.id === draft.n.id),
    e = $('edit');
  if (h) {
    e.style.left = `${Math.max(4, Math.min(V.c.clientWidth - 254, h.x))}px`;
    e.style.top = `${Math.max(4, Math.min(V.c.clientHeight - e.offsetHeight - 4, h.y))}px`;
  }
}
function sendNote(d, data) {
  return (saving = saving.then(() => postNote(d, data)));
}
async function postNote(d, data) {
  try {
    if (past.v) throw new Error('this is an older version, only to look at');
    const r = await fetch('/api/note', {
        method: 'POST',
        keepalive: true,
        body: JSON.stringify({ house: d.house, key: d.key, ...data }),
      }),
      o = await r.json();
    if (!r.ok) throw new Error(o.error);
    if (d.house === house && info) {
      info.sheets[d.key] = { ...info.sheets[d.key], notes: o.notes };
      paint();
      report();
    }
  } catch (e) {
    say(`The note was not saved: ${e.message}`);
    if (!draft && !data.remove && d.house === house && d.key === noteKey())
      editNote(data.note, d.fresh);
  }
}
function closeNote(save) {
  const d = draft;
  if (!d) return;
  draft = null;
  $('edit').hidden = true;
  const text = $('etext').value.trim(),
    was = info?.sheets[d.key]?.notes || [];
  if (save && text && (d.fresh || text !== d.n.text)) {
    const note = { ...d.n, text };
    if (info && d.house === house)
      info.sheets[d.key] = {
        ...info.sheets[d.key],
        notes: d.fresh ? [...was, note] : was.map(n => (n.id === note.id ? note : n)),
      };
    sendNote(d, { note });
  }
  paint();
}
$('addnote').onclick = () => noting(V.tool !== 'note');
$('edit').onsubmit = e => {
  e.preventDefault();
  closeNote(true);
};
$('ecancel').onclick = () => closeNote(false);
$('edel').onclick = () => {
  const d = draft;
  closeNote(false);
  sendNote(d, { remove: d.n.id });
};
$('etext').onkeydown = e => {
  if (e.isComposing) return;
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    closeNote(true);
    $('sheet').focus();
  }
  if (e.key === 'Escape') {
    e.stopPropagation();
    closeNote(false);
  }
};
for (const t of ['blur', 'pagehide'])
  addEventListener(t, () => {
    if (draft && $('etext').value.trim()) closeNote(true);
  }); // switching to the terminal saves what was typed
// ---------- the Library: pick something, click where it goes. What the user puts in is kept in the house's placed.json; things in the house's code are Claude's to move
// the wiring: every circuit with its color, its switches and a switch of its own, and lines over the view
const label = t => t[0].toUpperCase() + t.slice(1),
  onOff = (name, on, flip) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'switch';
    b.setAttribute('role', 'switch');
    b.setAttribute('aria-label', name);
    b.setAttribute('aria-checked', on());
    b.onclick = flip;
    return b;
  };
function wiring(open = !$('wiring').hidden) {
  if (!in3d() || !model?.circuits.length) open = false;
  if (open && !$('library').hidden) library(false);
  if (open && S.xrayOn) xray(false);
  $('wiring').hidden = !open;
  $('wirebtn').setAttribute('aria-pressed', open);
  S?.showWires(open ? wires(S.model) : null);
  hooks.wires = null;
  if (!open) return;
  const rows = [];
  $('wirelist').replaceChildren(
    ...model.circuits.map(c => {
      const d = document.createElement('div'),
        dot = document.createElement('i'),
        t = document.createElement('div'),
        s = document.createElement('small');
      dot.style.background = colorOf(model, c);
      s.textContent =
        c.at.map(a => label(placeName(model, a))).join(' · ') + (c.note ? `. ${c.note}` : '');
      t.append(c.name, s);
      d.append(dot, t);
      const has = c.feeds.some(id => S.model.lamps.some(l => l.id === id)),
        on = () => c.feeds.some(id => S.isLit(id));
      if (has) {
        const b = onOff(c.name, on, () => S.flipCircuit(c));
        d.append(b);
        rows.push(() => b.setAttribute('aria-checked', on()));
      }
      return d;
    }),
  );
  const free = model.paddles.filter(p => !circuitOf(model, p)).map(p => placeName(model, p)),
    loose = [...new Set(S.model.lamps.filter(l => !l.door).map(l => l.id))]
      .filter(id => !feeding(model, id).length)
      .map(id => id.replace(/^\w+ /, '')),
    more = document.createElement('p');
  more.textContent = [
    free.length && `Switches without a job: ${free.join('; ')}.`,
    loose.length && `Lights without a switch: ${loose.join(', ')}.`,
  ]
    .filter(Boolean)
    .join(' ');
  if (more.textContent) $('wirelist').append(more);
  hooks.wires = () => rows.forEach(f => f());
}
// the X-ray view: what stands inside the walls, with a legend and the walls whose layers do not add up to their thickness
function xray(open = !!S?.xrayOn) {
  if (!in3d() || !model?.framing.members.length) open = false;
  if (open) {
    if (!$('library').hidden) library(false);
    if (!$('wiring').hidden) wiring(false);
    if (P.on) P.set(false);
    pencil(false);
    unhand();
  }
  const was = !!S?.xrayOn;
  S?.setXray(open);
  $('xray').hidden = !open;
  $('xraybtn').setAttribute('aria-pressed', open);
  if (was !== open) {
    selbar();
    report();
  }
  if (!open) return;
  const { members, walls } = model.framing,
    el = (t, x) => {
      const e = document.createElement(t);
      if (x) e.textContent = x;
      return e;
    },
    off = walls.filter(r => fits(r) === false),
    none = walls.filter(r => r.missing).map(r => r.wall);
  $('xraylist').replaceChildren(
    ...WOOD.map(([key, name, color]) => {
      const n =
        key === 'drawn'
          ? model.framing.bones.length
          : members.filter(m => groupOf(m) === key).length;
      if (!n) return '';
      const d = el('div'),
        dot = el('i'),
        t = el('div', name);
      dot.style.background = color;
      if (key !== 'drawn') t.append(el('small', `${n} pieces`));
      d.append(dot, t);
      return d;
    }),
    ...PIPES.map(([kind, name, color]) => {
      const n = (model.framing.pipes || []).filter(p => p.kind === kind).length;
      if (!n) return '';
      const d = el('div'),
        dot = el('i'),
        t = el('div', name);
      dot.style.background = color;
      d.append(dot, t);
      return d;
    }),
    el(
      'p',
      'Brown is part of the design. The rest is a proposal from common practice; the engineer decides, and the plumber for the pipes.',
    ),
  );
  if (off.length) {
    const h = el('h3', 'Walls that do not add up');
    $('xraylist').append(
      h,
      ...off.map(r => {
        const t = describe(r),
          k = t.lastIndexOf(': '),
          d = el('div'),
          q = el('div', label(t.slice(0, t.indexOf(': '))));
        q.append(
          el('small', `${label(t.slice(k + 2))}. ${label(t.slice(t.indexOf(': ') + 2, k))}`),
        );
        d.append(q);
        return d;
      }),
    );
  }
  if (none.length) $('xraylist').append(el('p', `Not framed yet: ${none.join(', ')}.`));
}
let lib = null,
  listed = null,
  placing = null,
  busy = Promise.resolve(); // placing: { asset, name, turn, at }: something new from the library; what is already in the house is moved by `mover`
function library(open = !$('library').hidden) {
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
const follow = q => {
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
async function drop(q) {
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
function actions(p) {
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
    held = null;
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
// ---------- the Build tab: its lists in the side panel, the open one on the right
const LISTS = {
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
let sub = 'reminders',
  doneOpen = {},
  listBusy = Promise.resolve();
function lists() {
  if (!info) return;
  if (!LISTS[sub] && model && !pages().some(p => p.id === sub)) sub = 'reminders';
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
        sub = k;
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
                  sub = `D${d.ref}`;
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
// the construction documents (drawings.js): drawn from the model whenever it changes. zoom 0 = as wide as the space for it
// the pages of the Build tab: construction documents (E1, ...) and details (D1, ..., kit/detail.js); head = the heading that starts there
const detailOf = id => model?.details?.find(d => `D${d.ref}` === id),
  pageOf = id => pagesOf(model?.details).find(p => p.id === id),
  pages = () => [
    ...(hasDrawings(model) ? SHEETS : []).map((s, i) => ({
      ...s,
      head: !i && 'Construction documents',
    })),
    ...pagesOf(model?.details).flatMap((p, i) => [
      { id: p.id, name: p.name, head: !i && 'Details' },
      ...p.cells
        .map(c => c.D)
        .sort((a, b) => a.no - b.no)
        .map(d => ({ id: `D${d.ref}`, tag: String(d.no), name: d.name })),
    ]),
  ];
// the camera button in Walk and Overview: a clean picture of the view for the photobook, in the shape of what most printers can fill of an 11 x 17 sheet (16.5 x 10.5 inches, 200 dots to an inch)
const PLATE = [1650, 1050];
async function still() {
  need();
  return P.on ? P.still(2048, Math.round((2048 * PLATE[1]) / PLATE[0])) : S.still(...PLATE);
}
const book = B
  ? null
  : photobook({ api, say: (...a) => say(...a), house: () => house, info: () => info });
let snapping = false;
async function snapView() {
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
const sideTab = t => {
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
let paperZoom = 0,
  paperOf = null;
const onPaper = () => !LISTS[sub],
  paperOpts = () => ({
    title: info.title,
    date: new Date().toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }),
    buy: info.buy,
    lights: info.lights,
  });
const paperScale = () => {
  $('paper').style.zoom =
    paperZoom ||
    (() => {
      const d = detailOf(sub),
        r = $('paperroll'),
        w = (r.clientWidth - 50) / (paperSize()[0] + 44);
      return Math.max(0.2, d ? Math.min(w, (r.clientHeight - 20) / (d.H * 96 + 112)) : w);
    })();
  $('dxfone').hidden = $('resolve').hidden = !detailOf(sub);
  $('dxfall').hidden = !detailOf(sub) && !pageOf(sub);
};
const apart = e => e.shadowRoot || e.attachShadow({ mode: 'open' }); // the sheets stand in a tree of their own, or the page's styles reach them (its svg rule made the plans 21 pixels wide)
function paper() {
  if (mode !== 'build' || !model || !pages().some(p => p.id === sub)) return;
  const one = detailOf(sub),
    page = pageOf(sub);
  $('drawings').classList.toggle('one', !!one);
  if (one) {
    $('resolve').hidden = false;
    $('resolve')
      .querySelector('ol')
      .replaceChildren(
        ...one.resolve.map(t => {
          const l = document.createElement('li');
          l.textContent = t;
          return l;
        }),
      );
    $('resolve').querySelector('p').hidden = one.resolve.length > 0;
  }
  const k = JSON.stringify([house, sub, info.buy, info.lights]);
  if (paperOf?.k !== k || paperOf.model !== model) {
    if (paperOf && !!detailOf(paperOf.sub) !== !!one) paperZoom = 0;
    paperOf = { k, model, sub };
    apart($('paper')).innerHTML = one
      ? `<style>${DETAIL_CSS}</style>${picture(one)}`
      : page
        ? `<style>${DETAIL_CSS}</style>${pagePicture(page, paperOpts())}`
        : `<style>${CSS}</style>${sheet(model, sub, paperOpts())}`;
  }
  paperScale();
  paperInk();
}
{
  const by = f => {
    const old = +$('paper').style.zoom,
      r = $('paperroll'),
      x = (r.scrollLeft + r.clientWidth / 2) / old,
      y = (r.scrollTop + r.clientHeight / 2) / old;
    paperZoom = Math.min(4, Math.max(0.3, old * f));
    paperScale();
    r.scrollTo(x * paperZoom - r.clientWidth / 2, y * paperZoom - r.clientHeight / 2);
  };
  $('paperin').onclick = () => by(1.3);
  $('paperout').onclick = () => by(1 / 1.3);
  $('paperfit').onclick = () => {
    paperZoom = 0;
    paperScale();
  };
  new ResizeObserver(() => {
    if (!paperZoom && !$('drawings').hidden) paperScale();
  }).observe($('paperroll'));
  $('paperprint').onclick = async () => {
    const d = document.createElement('div');
    d.id = 'printing';
    const page = pageOf(sub);
    if (page) d.innerHTML = `<style>@page { size: ${PAGE.w}in ${PAGE.h}in; margin: 0; }</style>`;
    apart(d).innerHTML = page
      ? `<style>${DETAIL_CSS}</style>${pagesOf(model.details)
          .map(p => pagePicture(p, paperOpts()))
          .join('')}`
      : detailOf(sub)
        ? `<style>${DETAIL_CSS}</style>${model.details.map(d => picture(d)).join('')}`
        : `<style>${CSS}</style>${SHEETS.map(s => sheet(model, s.id, paperOpts())).join('')}`;
    document.body.append(d);
    await Promise.all(
      [...d.shadowRoot.querySelectorAll('image')].map(i => {
        const p = new Image();
        p.src = i.getAttribute('href');
        return p.decode().catch(() => {});
      }),
    );
    window.print();
    d.remove();
  };
  const save = (what, name) => {
    const a = document.createElement('a'),
      u = URL.createObjectURL(new Blob([dxf(what)], { type: 'application/dxf' }));
    a.href = u;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 10000);
  };
  $('dxfone').onclick = () => {
    const d = detailOf(sub);
    if (d)
      save(
        { D: d },
        detailFile(
          d,
          pagesOf(model.details).find(p => p.cells.some(c => c.D === d)),
        ),
      );
  };
  $('dxfall').onclick = () => {
    const d = detailOf(sub),
      page = pageOf(sub) || pagesOf(model.details).find(p => p.cells.some(c => c.D === d));
    if (page) save({ page, ...paperOpts() }, `${page.id} ${page.name}.dxf`);
  };
}
// the open sheet as a picture, for Claude
async function paperPicture() {
  const a = $('paper').shadowRoot?.querySelector('article');
  if (!a) return null;
  const [W, H] = paperSize(),
    one = detailOf(sub) || pageOf(sub),
    k = detailOf(sub) ? 1.7 : one ? 0.7 : 1,
    w = W * k,
    h = H * k,
    i = new Image();
  i.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="${w}" height="${h}"><div xmlns="http://www.w3.org/1999/xhtml"><style>${(one ? `${DETAIL_CSS} .detail { zoom: ${k}; }` : CSS).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</style>${new XMLSerializer().serializeToString(a)}</div></foreignObject></svg>`)}`;
  await i.decode();
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);
  g.drawImage(i, 0, 0);
  return c.toDataURL('image/jpeg', 0.9);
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
let costing = 0,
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
// ---------- the side panel: files in Plans, open choices in Walk and Overview, the lists in Build
function panel(open) {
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
$('libbtn').onclick = () => library($('library').hidden);
$('libx').onclick = () => library(false);
$('wirebtn').onclick = () => wiring($('wiring').hidden);
$('wirex').onclick = () => wiring(false);
$('xraybtn').onclick = () => xray(!S.xrayOn);
$('xrayx').onclick = () => xray(false);
$('pturn').onclick = () => (placing ? twist(15) : mover.by(15));
$('pstop').onclick = unhand;
let flip = null;
async function putAway(o, b) {
  // settles an option on what is showing; the picker does not come back by itself
  const now = o.alts.find(a => a.name === choices[o.id]) || o.alts.find(a => a.name === o.chosen);
  b.disabled = true;
  try {
    await api('/api/decide', {
      house,
      id: o.id,
      chosen: now.name,
      label: now.label,
      others: o.alts.filter(a => a !== now).map(a => a.label),
    });
    say(`Kept "${now.label}" for ${o.id}. Unsettle, under Settled, brings the choice back.`);
    await rebuild();
  } catch (e) {
    b.disabled = false;
    say(`Could not put it away: ${e.message}`);
  }
}
// the picker comes back, still showing what it was settled on
async function bringBack(o, b) {
  const h = house;
  b.disabled = true;
  try {
    await picking;
    const r = await api('/api/decide', { house: h, id: o.id, back: true });
    if (h !== house || !info) return;
    info.choices = r.choices;
    choices[o.id] = o.chosen;
    store.set('choices', choices);
    say(`${o.id} is open again.`);
    await rebuild();
  } catch (e) {
    b.disabled = false;
    say(`Could not bring it back: ${e.message}`);
  }
}
// what is showing of each open option is kept in the house's choices.json, so that it is saved with a version and the same in every browser. What the browser itself remembers only fills in for options that are not in that file. picks = flips that are not in the file (yet): while an old version is looked at they stay there
let picks = { key: '', set: {} },
  picking = Promise.resolve();
function choose(id, name) {
  const was = model.options.find(o => o.id === id).chosen;
  if (was !== name) {
    before[id] = was;
    flip = id;
  }
  choices[id] = name;
  store.set('choices', choices);
  if (B) return rebuild();
  const h = house,
    key = `${h}@${past.v?.hash || ''}`;
  if (picks.key !== key) picks = { key, set: {} };
  picks.set[id] = name;
  const mine = picks;
  if (!past.v) {
    const set = Object.fromEntries(
      model.options
        .filter(o => !o.decided && !Object.hasOwn(info.choices || {}, o.id))
        .map(o => [o.id, o.chosen]),
    );
    set[id] = name;
    picking = picking
      .then(async () => {
        const r = await api('/api/choose', { house: h, set });
        if (h === house && info && !past.v) info.choices = r.choices;
        if (mine.set[id] === name) delete mine.set[id];
      })
      .catch(e => say(`This choice is not saved: ${e.message}`));
  }
  rebuild();
}
async function chosen() {
  const h = house;
  await picking;
  const now = await api(`/api/house?id=${h}`);
  if (h !== house || past.v || !info) return;
  const other = Object.entries(now.choices || {}).some(([k, n]) => choices[k] !== n);
  info.choices = now.choices;
  hist.refresh();
  if (other) rebuild();
} // the file changed: by another page or by Claude, or it was this page itself
function nextOf(id) {
  // a click on an object with `sets`, such as a curtain's winch: the next alternative
  const o = model.options.find(o => o.id === id),
    l = o?.alts.filter(a => !a.rejected || a.name === o.chosen) || [];
  if (B?.guest) return say('Only the host can change this.');
  if (l.length < 2 || o.decided) return;
  const a = l[(l.findIndex(a => a.name === o.chosen) + 1) % l.length];
  choose(id, a.name);
  say(a.label);
}
const photo = () => {
  if (!P.on && S.xrayOn) xray(false);
  if (!P.on) pencil(false);
  P.set(!P.on);
  letGo();
};
$('photobtn').onclick = photo;
function pencil(on) {
  if ((on && !in3d()) || !S || on === !!S.pencilOn) return;
  if (on) {
    if (S.xrayOn) xray(false);
    if (P.on) P.set(false);
  }
  S.setPencil(on);
  $('pencilbtn').setAttribute('aria-checked', on);
}
$('pencilbtn').onclick = () => pencil(!S.pencilOn);
function foliage(on) {
  if (!S) return;
  if (on !== !!S.foliageOn) S.setFoliage(on);
  store.set('painted', on);
  $('paintbtn').setAttribute('aria-checked', on);
}
$('paintbtn').onclick = () => foliage(!S.foliageOn); // painted plants (foliage.js)
function contact(on) {
  S?.setContact(on);
  store.set('contact', !!on);
  $('contactbtn').setAttribute('aria-checked', !!on);
}
$('contactbtn').onclick = () => contact(!S?.contactOn); // contact shadows (contact.js)
function logging(on) {
  log.show(on);
  box.hmLog = on ? '1' : '';
  $('logbtn').setAttribute('aria-checked', on);
}
$('logbtn').onclick = () => logging(!log.on); // what goes on in the background (worklog.js)
logging(box.hmLog === '1');
// ghost mode: walk through everything, walls and doors too (`through` in scene.js). Off again after a reload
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
// only the picture: everything else goes, and the button too until the mouse moves
/** @type {any} */
let rest = 0;
const clean = on => {
  const w = $('work'),
    b = $('clean');
  if (on === w.classList.contains('clean')) return;
  if (on) unhand();
  if (on) rule(false);
  if (on && $('draw').getAttribute('aria-pressed') === 'true') $('draw').click();
  w.classList.toggle('clean', on);
  S.clean = on;
  S.lines.visible = !on;
  S.dirty = true;
  b.setAttribute('aria-pressed', on);
  b.title = on ? 'Show the controls (H)' : 'Hide the controls (H)';
  b.setAttribute('aria-label', b.title);
  stir();
};
const stir = () => {
  clearTimeout(rest);
  $('work').classList.remove('idle');
  if (S?.clean) rest = setTimeout(() => $('work').classList.add('idle'), 2000);
};
$('stage').addEventListener('pointermove', e => {
  if (!e.buttons) stir();
});
$('clean').onclick = () => {
  clean(!S.clean);
  $('view').focus({ focusVisible: false });
};
function go(m) {
  const was = mode;
  mode = m;
  if (!in3d()) book?.close();
  const d3 = in3d();
  if (m === 'build') rule(false);
  ruler.a = ruler.b = null;
  if (!d3) unhand();
  if (d3) S.setMode(m);
  else clean(false);
  if ((m === 'build' || was === 'build') && $('draw').getAttribute('aria-pressed') === 'true')
    $('draw').click();
  $('clean').hidden = !d3;
  paint();
  if (!d3) (wiring(false), xray(false));
  if (d3) {
    S.resize();
    $('view').focus();
  } else if (m === 'build') $(onPaper() ? 'paperroll' : 'lists').focus({ focusVisible: false });
  else if (V.d) V.settle();
  else C?.draw();
  store.set('mode', m);
  report();
}
// a DXF: its layers, on or off as the file has them until the user changes one (kept in the browser), and its scale, which comes from the file
const layerKey = d => {
  const mine = store.get('layers')?.[V.file] || {},
    D = d.dxf;
  D.on = new Set(Object.keys(mine).filter(k => mine[k]));
  D.off = new Set(Object.keys(mine).filter(k => !mine[k]));
  return D;
};
let layersFor = '',
  layersOpen = false;
function layers() {
  const D = mode === 'sheets' && V.d?.dxf;
  $('layerbtn').hidden = $('darkbtn').hidden = !D;
  $('darkbtn').setAttribute('aria-pressed', !!V.dark);
  $('layerbtn').setAttribute('aria-pressed', !!D && layersOpen);
  $('layers').hidden = !D || !layersOpen;
  if (!D || !layersOpen) {
    layersFor = '';
    return;
  }
  const mine = store.get('layers')?.[V.file] || {},
    on = l => mine[l.name] ?? l.on,
    key = JSON.stringify([house, V.file, V.d.pages, mine, V.dark]);
  if (key === layersFor) return;
  layersFor = key;
  const set = (L, v) => {
      store.set('layers', {
        ...store.get('layers'),
        [V.file]: { ...mine, ...Object.fromEntries(L.map(l => [l.name, v])) },
      });
      layers();
      show(V.file, V.page);
    },
    row = (name, L, color) => {
      const e = document.createElement('label'),
        i = document.createElement('input'),
        n = L.filter(on).length;
      i.type = 'checkbox';
      i.checked = n > 0;
      i.indeterminate = n > 0 && n < L.length;
      i.onchange = () => set(L, i.checked);
      e.append(i);
      if (color) {
        const c = document.createElement('i');
        c.style.background = color;
        e.append(c);
      } else e.className = 'all';
      e.append(name);
      return e;
    };
  const groups = Map.groupBy(D.layers, l => (l.name.includes('|') ? l.name.split('|')[0] : '')),
    P = remarks(D).map(t => {
      const p = document.createElement('p');
      p.textContent = t;
      return p;
    }),
    top = $('layerlist').scrollTop;
  $('layerlist').replaceChildren(
    ...P,
    ...[...groups]
      .sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([g, L]) => [
        row(g ? `Xref: ${g}` : 'This drawing', L),
        ...L.map(l => row(g ? l.name.slice(g.length + 1) : l.name, [l], V.dark ? l.dark : l.color)),
      ]),
  );
  $('layerlist').scrollTop = top;
}
$('darkbtn').onclick = () => {
  V.dark = !V.dark;
  localStorage.hmDark = V.dark ? '1' : '';
  layers();
  show(V.file, V.page);
}; // for every house
$('layerbtn').onclick = () => {
  layersOpen = !layersOpen;
  layers();
};
$('layerx').onclick = () => {
  layersOpen = false;
  layers();
};
async function opened(f, p) {
  // the first look at a page of a DXF: its scale goes into sheets.json, and what is missing is said
  const D = V.d?.dxf,
    k = D?.pages[p - 1]?.ptPerFt,
    key = `${f}#${p}`,
    h = house;
  if (!D || V.file !== f || V.page !== p) return;
  if (k && !info.sheets[key]?.ptPerFt) {
    const set = { ptPerFt: +k.toFixed(6) },
      s = past.v
        ? { ...info.sheets[key], ...set }
        : await api('/api/sheet', { house: h, key, set });
    if (h === house) info.sheets[key] = s;
  }
  const r = remarks(D).filter(t => !t.startsWith('Not shown'));
  if (r.length && openedSaid !== `${h} ${f}`) {
    openedSaid = `${h} ${f}`;
    say(r.join(' '));
  }
}
async function show(f, p) {
  if (!SHEET.test(f)) return show3d(f);
  try {
    if (/\.dxf$/i.test(f)) {
      if (V.file !== f) say('Reading the drawing…');
      const d = await open(house, f),
        was = V.file;
      V.file = f;
      layerKey(d);
      V.file = was;
    }
    await V.show(house, f, p, info.sheets[`${f}#${p}`]?.turn || 0);
    store.set('sheet', [f, p]);
    await opened(f, p);
  } catch (e) {
    say(`Could not open ${f}: ${e.message}`);
  }
  paint();
  report();
}
async function show3d(f) {
  // a 3D file, or one that is only kept. The sheet viewer lets go of its page, so notes, scale and drawing are off
  closeNote(true);
  rule(false);
  noting(false);
  measure(false);
  if ($('draw').getAttribute('aria-pressed') === 'true') $('draw').click();
  V.token = {};
  V.d = V.sheet = null;
  V.file = f;
  V.page = 1;
  V.pts = [];
  store.set('sheet', [f, 1]);
  $('cadinfo').textContent = 'Opening…';
  paint();
  if (MODEL.test(f))
    try {
      await cadView().show(house, f);
      if (V.file === f) $('cadinfo').textContent = C.info;
    } catch (e) {
      if (V.file === f) {
        $('cadinfo').textContent = '';
        say(`Could not open ${f}: ${e.message}`);
      }
    }
  report();
}
const cadView = () => {
  if (!C) {
    C = new ModelView($('cad'));
    new ResizeObserver(() => C.draw()).observe($('stage'));
  }
  return C;
};
$('cadfit').onclick = () => C?.fit();
$('cadtop').onclick = () => C?.fit([0, 1, 0.0001]);
async function addFiles(fs) {
  if (B) return;
  let last = null;
  for (const f of fs) {
    say(`Adding ${f.name}…`);
    try {
      last = (await api(`/api/upload?house=${house}&name=${encodeURIComponent(f.name)}`, f)).name;
      say(`Added ${last}`);
    } catch (e) {
      say(`${f.name}: ${e.message}`);
    }
  }
  info = await api(`/api/house?id=${house}`);
  paint();
  if (last && !V.file) {
    go('sheets');
    await show(info.files.find(f => /\.pdf$/i.test(f)) || last, 1);
  }
  report();
}

// ---------- older versions (history.js): the page shows one out of git, with the same camera, and refuses changes meanwhile
const calm = async () => {
  closeNote(true);
  unhand();
  if (mover.soon) mover.write();
  await Promise.allSettled([busy, saving, dimBusy, listBusy, tintBusy]);
};
async function reopen() {
  if (!V.file) return;
  const f = V.file,
    l = allFiles();
  if (l.length) await show(l.includes(f) ? f : l[0], l.includes(f) ? V.page : 1);
  else {
    V.d = V.file = V.sheet = null;
    paint();
  }
} // the sheet that was open may be another one there, or missing
async function travel(v) {
  const h = house,
    was = past.v;
  if ((v?.hash || null) === (was?.hash || null)) return true;
  await calm();
  if (h !== house) return true;
  const to = async w => {
    past.v = w;
    S.sel = [];
    if (w) sessionStorage[`hm:at:${h}`] = JSON.stringify(w);
    else delete sessionStorage[`hm:at:${h}`];
    await rebuild();
  };
  await to(v);
  if (h !== house) return true;
  const ok = !v || !error;
  if (!ok) await to(was);
  if (h === house) {
    book.paint();
    lists();
    await reopen();
  }
  return ok;
}
const hist = history({
  api,
  say,
  house: () => house,
  at: () => past.v,
  travel,
  settle: calm,
  moving: () => past.turn++,
  moved: async () => {
    const h = house,
      old = past.v;
    await job;
    if (old) await travel(null);
    /* else the new version of the files, announced by the server, has built it already */ if (
      h === house
    )
      await reopen();
  },
  undo: fwd => undo(fwd),
  reveal: () => showPast(true),
});
// Cmd+Z and Cmd+Shift+Z: lines drawn on this view and changes to the house (the steps in server/history.mjs) are one row, by time (user). undrawn = lines taken back, the last one on top
let undrawn = [],
  walking = Promise.resolve();
const undo = fwd => (walking = walking.then(() => stepTo(fwd)).catch(e => say(e.message)));
async function stepTo(fwd) {
  const h = house,
    kind = kindOf(),
    m = (fwd ? undrawn : marks).findLast(m => m.mode === kind),
    none = () => say(fwd ? 'There is nothing to redo.' : 'There is nothing left to undo.');
  let o = {};
  if (!B && !past.v) {
    await calm();
    await picking;
    o = await api(`/api/steps?house=${h}`);
    if (h !== house) return;
  }
  const c = fwd ? o.redo : o.undo;
  if (m && !(c && (fwd ? c.at < (m.t || 0) : c.at > (m.t || 0)))) {
    if (fwd) {
      undrawn.splice(undrawn.lastIndexOf(m), 1);
      marks.push(m);
    } else {
      marks.splice(marks.lastIndexOf(m), 1);
      undrawn.push(m);
    }
    ink();
    report();
    return;
  }
  if (past.v) return say('This is an old version. Go back to now to undo or redo changes.');
  if (!c) return B ? null : none();
  past.turn++;
  /* files of the same name may be others now */ const r = await api('/api/history', {
    house: h,
    what: fwd ? 'redo' : 'undo',
  });
  if (h !== house) return;
  say(`${fwd ? 'Redone' : 'Undone'}: ${r.said}`, fwd ? 'Undo' : 'Redo', () => undo(!fwd));
  hist.show(r);
  const was = info.choices || {},
    now = await api(`/api/house?id=${h}`);
  if (h !== house || past.v) return; // what the files say counts now, also over flips this page remembers
  const next = {
      ...Object.fromEntries(Object.entries(choices).filter(([k]) => !Object.hasOwn(was, k))),
      ...now.choices,
    },
    other =
      JSON.stringify(Object.entries(next).sort()) !==
      JSON.stringify(Object.entries(choices).sort());
  picks = { key: '', set: {} };
  choices = next;
  store.set('choices', choices);
  info.choices = now.choices;
  if (other) rebuild();
  if (mode === 'sheets')
    job.then(() => h === house && mode === 'sheets' && reopen()).catch(() => {});
}
function showPast(on) {
  $('past').hidden = !on;
  const b = $('histbtn');
  b.setAttribute('aria-expanded', on);
  b.title = on ? 'Hide the history' : 'Show the history';
  b.setAttribute('aria-label', b.title);
  store.set('history', on);
  if (on) hist.refresh();
}
$('histbtn').onclick = () => showPast($('past').hidden);
$('pastx').onclick = () => {
  showPast(false);
  $('histbtn').focus();
};
const homes = houses($('list'), { api, open: id => (location.hash = id) });
async function route() {
  const wait = loading();
  try {
    await enter(wait);
  } finally {
    wait.done(!house);
  }
}
async function enter(wait) {
  closeNote(true);
  unhand();
  past.v = null;
  hist.left();
  hist.paint();
  const id = B ? B.info.id : decodeURIComponent(location.hash.slice(1));
  if (!id) {
    book?.close();
    house = null;
    info = model = null;
    $('work').hidden = true;
    $('home').hidden = false;
    document.title = 'House modeler';
    homes(await api('/api/houses'));
    $('newname').focus();
    return push();
  }
  $('home').hidden = true;
  $('work').hidden = false;
  S ??= setup3d();
  V ??= setupSheets();
  book?.close();
  house = id;
  model = null;
  error = null;
  marks = [];
  undrawn = [];
  ruler.done = [];
  rule(false);
  S.sel = [];
  S.gone = null;
  S.model = null;
  S.open.clear();
  S.levels.clear();
  V.d = V.file = V.model = V.sheet = null;
  V.pts = [];
  high = null;
  choices = store.get('choices') || { ...B?.info.choices };
  picks = { key: '', set: {} };
  if (!B?.guest) staging = store.get('staging') ?? true;
  panel(store.get('side') !== false);
  sideTab(store.get('side tab'));
  if (!B) showPast(!!store.get('history'));
  $('remtext').value = '';
  sub = LISTS[store.get('list')] ? store.get('list') : 'reminders';
  doneOpen = {};
  try {
    info = await api(`/api/house?id=${id}`);
  } catch {
    location.hash = '';
    return;
  }
  if (B) {
    mode = store.get('mode') || 'walk';
    await rebuild();
    if (model?.walls.length) go(mode);
    return;
  }
  try {
    past.v = JSON.parse(sessionStorage[`hm:at:${id}`] || 'null');
  } catch {}
  if (past.v) {
    try {
      info = await api(`/api/house?id=${id}`);
    } catch {
      past.v = null;
    }
    hist.paint();
  }
  wait.name(info.name);
  mode = store.get('mode') || (info.hasModel ? 'walk' : 'sheets');
  await rebuild();
  if (!model?.walls.length && mode !== 'build') mode = 'sheets';
  const early = in3d();
  if (early) {
    go(mode);
    wait.done();
  } // the sheet for Plans is read behind it
  const [f, p] = store.get('sheet') || [];
  renaming = null;
  if (allFiles().length)
    await show(allFiles().includes(f) ? f : allFiles()[0], allFiles().includes(f) ? p : 1);
  if (!early) go(mode);
}
$('new').onsubmit = async e => {
  e.preventDefault();
  const n = $('newname').value.trim();
  if (!n) return;
  location.hash = (await api('/api/houses', { title: n })).id;
  $('newname').value = '';
};
$('back').onclick = () => (location.hash = '');
const gitNote = (t, bad) => {
  $('gitnote').textContent =
    t ||
    'The link of any public repository that holds a house. A house is code that runs on this computer, so only add ones from people you trust.';
  $('gitnote').classList.toggle('bad', !!bad);
};
gitNote();
$('fromgit').hidden = !['localhost', '127.0.0.1'].includes(location.hostname); // the server too only lets this computer add one
$('fromgit').onsubmit = async e => {
  e.preventDefault();
  const i = $('addlink'),
    b = $('fromgit').querySelector('button'),
    link = i.value.trim();
  if (!link || b.disabled) return;
  b.disabled = i.readOnly = true;
  gitNote('Getting it. With many plans and photos this can take a few minutes.');
  try {
    const o = await api('/api/add', { link });
    i.value = '';
    gitNote();
    if (!location.hash) location.hash = o.id;
    if (o.had) say('You already have this project, so it was opened.');
  } catch (x) {
    gitNote(x.message, true);
  } finally {
    b.disabled = i.readOnly = false;
  }
};
for (const b of $('tabs').children) b.onclick = () => go(b.dataset.mode);
$('add').onclick = $('add2').onclick = () => $('file').click();
$('file').onchange = e => {
  addFiles([...e.target.files]);
  e.target.value = '';
};
addEventListener('dragover', e => {
  if (!e.dataTransfer.types.includes('Files')) return;
  e.preventDefault();
  if (house) $('stage').classList.add('drop');
});
addEventListener('dragleave', e => {
  if (!e.relatedTarget) $('stage').classList.remove('drop');
});
addEventListener('drop', e => {
  e.preventDefault();
  $('stage').classList.remove('drop');
  if (house && e.dataTransfer.files.length) addFiles([...e.dataTransfer.files]);
});

// ---------- 3D view input: drag to look, click to select, WASD to walk
// The browser can take the graphics chip away from the page, mostly when memory is short, and then refuses it for up to two minutes. The page waits for it and loads again by itself, at the same spot; not twice within three minutes, nor over unsaved drawings: then a button does it
let lost = false;
function graphicsLost() {
  if (lost) return;
  lost = true;
  const again = async () => {
      await push();
      if (house) sessionStorage.hmMode = mode;
      location.reload();
    },
    tell = (t, b) => {
      say(t, 'Reload', again, true);
      clearTimeout(sayT);
      if (!b) $('status').querySelector('button')?.remove();
    };
  const auto =
    !B &&
    !marks.length &&
    (!house /* refused right at the start: nothing heavy has run yet */ ||
      !(Date.now() - sessionStorage.hmLost < 180000));
  if (!auto)
    return tell(
      'The browser took the graphics chip away, probably because memory is short. Your files are safe. Closing other tabs or apps helps.',
      true,
    );
  tell(
    'The browser took the graphics chip away, probably because memory is short. Your files are safe. The page comes back by itself, within two minutes.',
  );
  const t = setInterval(() => {
    if (document.hidden || !document.createElement('canvas').getContext('webgl2')) return;
    clearInterval(t);
    sessionStorage.hmLost = Date.now();
    again();
  }, 4000);
}
function setup3d() {
  $('view').addEventListener('webglcontextlost', graphicsLost);
  let made;
  try {
    made = new Scene($('view'), () => {
      report();
    });
    made.soft.onSay = m => {
      log.say(m);
      if (m.job === 'pie') pies.progress(m.part);
    };
  } catch (e) {
    graphicsLost();
    throw e;
  }
  const c = $('view'),
    s = made;
  c.tabIndex = 0;
  c.addEventListener('contextmenu', e => {
    if (e.ctrlKey) e.preventDefault();
  });
  /* a click while crouching is a right click on a Mac */ s.ondraw = () => {
    ink();
    if (ruler.on && in3d()) again();
    mover.again(ruler.shift);
  };
  s.onLamps = () => {
    hooks.dim?.();
    hooks.wires?.();
  };
  s.onlevel = level;
  P = new Photo(s, c, $('photo'), (t = '', bad) => {
    const b = $('photobtn');
    b.title = t || 'Lifelike light (P)';
    b.toggleAttribute('data-busy', /…$/.test(t));
    b.setAttribute('aria-pressed', P?.on && !bad);
    if (bad) say(bad);
  });
  let d = null;
  const n = e => [(e.offsetX / c.clientWidth) * 2 - 1, 1 - (e.offsetY / c.clientHeight) * 2];
  // the arms and the arc on a selected thing: taken before anything else sees the pointer, so that the view does not turn along
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'])
    c.addEventListener(
      t,
      e => {
        if (t === 'pointerdown' ? e.button || e.ctrlKey || !mover.press(...n(e)) : !mover.dragging)
          return;
        e.stopImmediatePropagation();
        if (t === 'pointerdown') {
          c.setPointerCapture(e.pointerId);
          c.focus();
          c.style.cursor = 'grabbing';
        } else if (t === 'pointermove') mover.drag(...n(e), e.shiftKey);
        else {
          c.style.cursor = '';
          if (t === 'pointerup') mover.release();
          else mover.cancel();
        }
      },
      true,
    );
  c.addEventListener('pointerdown', e => {
    d = { x: e.clientX, y: e.clientY, m: 0 };
    c.setPointerCapture(e.pointerId);
    c.focus();
  });
  let look = 0;
  c.addEventListener('pointermove', e => {
    if (!d) {
      if (!look) {
        const q = n(e);
        look = requestAnimationFrame(() => {
          look = 0;
          if (placing) follow(q);
          else if (mover.on) mover.hover(...q, ruler.shift);
          else if (ruler.on) {
            if (!d) aimAt(q);
          } else if (!d)
            c.style.cursor = mover.over(...q) ? 'grab' : s.handle(...q) ? 'pointer' : '';
        });
      }
      return;
    }
    const x = e.clientX - d.x,
      y = e.clientY - d.y;
    d.m += Math.abs(x) + Math.abs(y);
    d.x = e.clientX;
    d.y = e.clientY;
    if (mode === 'walk' && d.m > 4) {
      const k =
        0.0035 *
        Math.min(1, Math.tan((s.cam.fov * Math.PI) / 360) / Math.tan((FOV.walk * Math.PI) / 360));
      /* zoomed in, the view turns slower */ s.yaw += x * k;
      s.pitch = Math.max(-1.5, Math.min(1.5, s.pitch + y * k));
      s.aim();
      report();
    }
  });
  c.addEventListener('pointerup', e => {
    if (d && d.m <= 4 && mover.on) {
      c.style.cursor = '';
      mover.click(...n(e), e.shiftKey);
    } else if (d && d.m <= 4 && ruler.on) {
      aimAt(n(e));
      fix(e);
    } else if (d && d.m <= 4) {
      const h = !placing && !e.shiftKey && s.handle(...n(e)); // a click on a handle opens; with Shift it selects, like any other click
      if (h?.sets) nextOf(h.sets);
      else if (h?.paddle) {
        const c = circuitOf(model, h.paddle);
        if (!c) say('This switch has no job yet.');
        else say(`${c.name}: ${s.flipCircuit(c) ? 'on' : 'off'}`);
      } else if (h) {
        const m = s.operate(h);
        if (m) say(m);
      } else if (s.clean) {
        /* no outlines in the clean view, so nothing to select */
      } else if (placing) drop(n(e));
      else if (!B?.guest) {
        s.select(s.pick(...n(e)), e.shiftKey);
        selbar();
      }
    }
    d = null;
  });
  c.addEventListener('pointercancel', () => (d = null));
  new ResizeObserver(() => {
    s.resize();
    V?.draw();
    ink();
  }).observe($('stage'));
  return s;
}
$('work').addEventListener('click', e => {
  if (
    e.detail &&
    in3d() &&
    document.activeElement?.tagName === 'BUTTON' &&
    e.target.closest('button')
  )
    $('view').focus({ focusVisible: false });
}); // so Space rises after a click on a button, instead of pressing it again
const typing = e =>
  /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) &&
  e.target.type !== 'range' &&
  e.target.type !== 'checkbox';
addEventListener('keydown', e => {
  if (
    house &&
    in3d() &&
    (e.metaKey || e.ctrlKey) &&
    !e.shiftKey &&
    !e.altKey &&
    e.key.toLowerCase() === 'p' &&
    book?.size() &&
    !$('book').hidden
  ) {
    e.preventDefault();
    book.print();
    return;
  }
  if (house && !typing(e) && (e.metaKey || e.ctrlKey) && !e.altKey && /^[zy]$/i.test(e.key)) {
    const fwd = e.shiftKey || e.key.toLowerCase() === 'y';
    e.preventDefault();
    if (!fwd && ruler.on && ruler.undo(kindOf())) {
      ink();
      report();
    } else if (!e.repeat) undo(fwd);
    return;
  }
  if (!house || B?.locked || typing(e) || e.metaKey || e.altKey) return;
  const crouch = /^Control/.test(e.code);
  if (
    mode === 'walk' &&
    (crouch || (e.ctrlKey && S.keys.has('Crouch') && /^(Key[WASD]|Space|Shift)/.test(e.code)))
  ) {
    if (crouch) S.keys.add('Crouch');
    else {
      e.preventDefault();
      S.keys.add(e.code);
    }
    return;
  } // Ctrl: crouch, and walk on while down there
  if (e.ctrlKey) return;
  if (e.code === 'Tab' && (mover.stage === 'carry' || (ruler.on && ruler.a && mode !== 'build'))) {
    e.preventDefault();
    if (e.repeat) return;
    if (mover.stage === 'carry') mover.tab();
    else {
      ruler.tab();
      if (atPx) aimAt(atPx);
    }
    return;
  }
  if (e.code === 'Escape') {
    if (S.clean) clean(false);
    else if (placing || mover.stage) unhand();
    else if (ruler.a) {
      ruler.a = null;
      ink();
    } else if (ruler.on) rule(false);
    else if (V.tool === 'note') noting(false);
    else if (V.tool) measure(false);
    else if ($('draw').getAttribute('aria-pressed') === 'true') $('draw').click();
    else (S.select(null), selbar());
  }
  if (e.code === 'KeyR') return holdPen(e);
  if (mode === 'build') return;
  if (
    e.code === 'KeyM' &&
    !e.repeat &&
    !$('gdraw').hidden &&
    !B?.guest &&
    (mode !== 'sheets' || V.d)
  )
    return rule(!ruler.on);
  if (mode === 'sheets') {
    if (e.code === 'KeyN' && V.d) {
      e.preventDefault();
      noting(true);
    }
    return;
  }
  if (/^(Key[WASD]|Arrow|Shift)/.test(e.code)) {
    if (e.target.type === 'range') return;
    S.keys.add(e.code);
    if (e.code.startsWith('Arrow')) e.preventDefault();
  }
  if (
    e.code === 'Space' &&
    mode === 'walk' &&
    !e.target.closest?.('button, summary, a, [type=checkbox]')
  ) {
    e.preventDefault();
    S.keys.add('Space');
  }
  if (e.repeat || B?.guest) return;
  if (e.code === 'KeyP' && !B) photo();
  if (e.code === 'KeyC') snapView();
  if (e.code === 'KeyX' && !B) xray(!S.xrayOn);
  if (e.code === 'KeyH') clean(!S.clean);
  if (e.code === 'KeyF' && flip && model.options.some(o => o.id === flip && !o.decided))
    choose(flip, before[flip]);
});
// R (red pen) held down = the pencil, until it is let go (user); a line begun before that is finished first. Not while something is being placed or moved, which drawing would cancel
/** @type {boolean | string} */
let penKey = false,
  penDown = false;
for (const k of ['pointerdown', 'pointerup', 'pointercancel'])
  addEventListener(
    k,
    () => {
      penDown = k === 'pointerdown';
      if (!penDown && penKey === 'last') {
        penKey = false;
        setTimeout(() => drawing(false));
      }
    },
    true,
  );
const holdPen = e => {
  if (penKey === 'last') penKey = true;
  if (
    penKey ||
    e.repeat ||
    B?.guest ||
    S?.clean ||
    placing ||
    mover.stage ||
    $('draw').getAttribute('aria-pressed') === 'true' ||
    (mode === 'build' ? !onPaper() : $('gdraw').hidden || (mode === 'sheets' && !V.d))
  )
    return;
  penKey = true;
  drawing(true, true);
};
const dropPen = () => {
  if (penKey !== true) return;
  if (penDown) penKey = 'last';
  else {
    penKey = false;
    drawing(false);
  }
};
addEventListener('keyup', e => {
  if (e.code === 'KeyR' || e.key === 'Meta') dropPen();
});
addEventListener('blur', dropPen); // with Cmd down a Mac does not tell when R is let go
addEventListener('keyup', e => S?.keys.delete(/^Control/.test(e.code) ? 'Crouch' : e.code));
addEventListener('blur', () => {
  S?.keys.clear();
  push();
});
addEventListener('focus', push);
function sun() {
  $('hour').value = S.hour;
  $('day').value = Math.floor((S.day - 1) / 30.5);
  $('hourv').textContent =
    `${((Math.floor(S.hour) + 11) % 12) + 1}:${String((S.hour % 1) * 60).padStart(2, '0')} ${S.hour < 12 ? 'am' : 'pm'}`;
  $('dayv').textContent = MON[$('day').value];
}
// exposure, in stops: 0 = as outdoors by day, and one more shows everything twice as bright. It sets itself (`meter` in scene.js); this only shows it
function level(e) {
  const v = Math.log2(e / 2),
    t = `${v < -0.05 ? '−' : v > 0.05 ? '+' : ''}${Math.abs(v).toFixed(1)}`;
  if ($('expov').textContent !== t) $('expov').textContent = t;
}
// the lens, kept for each house, Walk and Overview apart: shown as the focal length on a full-frame camera, whose picture is 24 mm high; the slider runs from 10 to 100 mm in even ratios. Kept in degrees from top to bottom
const FOV = { walk: 65, overview: 40 },
  mmOf = deg => 12 / Math.tan((deg * Math.PI) / 360),
  degOf = mm => (Math.atan(12 / mm) * 360) / Math.PI;
function lens(deg, sliding) {
  if (!S || !in3d()) return;
  if (deg) {
    S.setFov(mode, deg);
    store.set('fov', { ...store.get('fov'), [mode]: deg });
    report();
  }
  const mm = mmOf(S.active.fov),
    t = `${Math.round(mm)} mm`;
  if (!sliding) $('lens').value = Math.log10(mm);
  $('lensv').textContent = t;
  $('lens').setAttribute('aria-valuetext', t);
  $('lens0').hidden = Math.round(mm) === Math.round(mmOf(FOV[mode]));
}
$('lens').oninput = e => lens(degOf(Math.round(10 ** e.target.value)), true);
$('lens0').onclick = () => {
  lens(FOV[mode]);
  $('view').focus({ focusVisible: false });
};
for (const k of ['lens', 'hour', 'day', 'high'])
  $(k).addEventListener('pointerup', () => $('view').focus({ focusVisible: false })); // so the walking keys work again at once
// how high photos are taken from, in inches above the floor: only in Walk with the Photobook tab open, else the usual eye height. null = that one
let high = null;
const EYES = Math.round(EYE * 12);
function height(v) {
  if (v !== undefined) high = v === EYES ? null : v;
  const on = !!S && mode === 'walk' && !$('book').hidden && !$('work').classList.contains('wide'),
    up = on && high !== null ? high / 12 - EYE : 0,
    t = feet((high ?? EYES) / 12);
  $('height').hidden = !on;
  $('high').value = high ?? EYES;
  $('high').setAttribute('aria-valuetext', t);
  $('highv').textContent = t;
  $('high0').hidden = high === null;
  if (S && S.eyeUp !== up) {
    S.eyeUp = up;
    S.aim();
    report();
  }
}
$('high').oninput = e => height(+e.target.value);
$('high0').onclick = () => {
  height(null);
  $('view').focus({ focusVisible: false });
};
if (B?.guest) $('tools').prepend($('gsun')); // guests have no side panel
$('hour').oninput = e => {
  S.hour = +e.target.value;
  S.light();
  sun();
  report();
};
$('day').oninput = e => {
  S.day = Math.round(e.target.value * 30.5 + 20);
  S.light();
  sun();
  report();
};
$('roof').onchange = e => {
  S.roof = e.target.checked;
  S.visible();
};
$('upto').onchange = e => {
  S.upTo = e.target.value;
  S.visible();
};

// ---------- plan sheets: pan, zoom, scale
function setupSheets() {
  const c = $('sheet'),
    v = new SheetView(c, () => report());
  v.dark = localStorage.hmDark === '1';
  v.ondraw = () => {
    ink();
    placeEditor();
  };
  c.addEventListener('pointerleave', () => {
    if (ruler.on && ruler.b) {
      ruler.b = null;
      ink();
    }
  });
  let d = null;
  c.tabIndex = -1; // d: the current press; d.note when it began on a note
  c.addEventListener('pointerdown', e => {
    if (!v.d) return;
    if (draft) closeNote(true);
    c.setPointerCapture(e.pointerId);
    const hit = v.tool || ruler.on ? null : hitNote(v.hits, e.offsetX, e.offsetY);
    d = {
      x: e.offsetX,
      y: e.offsetY,
      m: 0,
      key: noteKey(),
      part: hit?.part,
      note: hit && { ...hit.h.n, off: [hit.h.x - hit.h.tip[0], hit.h.y - hit.h.tip[1]] },
    };
  });
  c.addEventListener('pointermove', e => {
    if (!d && ruler.on) {
      c.style.cursor = '';
      if (v.d) aimAt([e.offsetX, e.offsetY]);
      return;
    }
    if (!d) {
      c.style.cursor = !v.tool && hitNote(v.hits, e.offsetX, e.offsetY) ? 'pointer' : '';
      return;
    }
    const x = e.offsetX - d.x,
      y = e.offsetY - d.y;
    d.m += Math.abs(x) + Math.abs(y);
    d.x = e.offsetX;
    d.y = e.offsetY;
    const n = d.note;
    if (n) {
      if (d.part === 'label') n.off = [n.off[0] + x, n.off[1] + y];
      else {
        n.at = [n.at[0] + x / v.v.k, n.at[1] + y / v.v.k];
        n.off = [n.off[0] - x, n.off[1] - y];
      }
      if (d.m > 4) {
        v.notes = v.notes.map(q => (q.id === n.id ? n : q));
        v.draw();
      }
    } else if (d.m > 4) {
      v.v.x -= x / v.v.k;
      v.v.y -= y / v.v.k;
      v.settle();
    }
  });
  c.addEventListener('pointerup', e => {
    const q = d;
    d = null;
    if (!q) return;
    if (q.note) {
      if (q.m <= 4) editNote(info.sheets[q.key].notes.find(n => n.id === q.note.id) || q.note);
      else sendNote({ house, key: q.key }, { note: q.note });
      return;
    }
    if (q.m <= 4 && ruler.on) {
      aimAt([e.offsetX, e.offsetY]);
      fix(e);
      return;
    }
    if (q.m > 4 || !v.tool) return;
    if (v.tool === 'note') {
      const at = v.toSheet(e.offsetX, e.offsetY);
      if (at[0] < 0 || at[1] < 0 || at[0] > v.size[0] || at[1] > v.size[1])
        return say('Click on the drawing itself.');
      noting(false);
      return editNote(
        {
          id: Math.random().toString(36).slice(2, 10).padEnd(6, '0'),
          at,
          off: [
            e.offsetX > c.clientWidth - 330 ? -300 : 46,
            e.offsetY > c.clientHeight - 200 ? -150 : 34,
          ],
          text: '',
        },
        true,
      );
    }
    if (v.pts.length > 1) v.pts = [];
    v.pts.push(snap(v, e));
    v.draw();
    if (v.pts.length === 2) {
      $('ask').hidden = false;
      $('asknote').textContent = '';
      $('len').value = '';
      $('len').focus();
    } else say('Now click the other end. Hold Shift to keep the line straight.');
  });
  c.addEventListener('pointercancel', () => {
    d = null;
    paint();
  });
  return v;
}
const snap = (v, e) => {
  const p = v.toSheet(e.offsetX, e.offsetY),
    a = v.pts[0];
  if (e.shiftKey && a && v.pts.length === 1) {
    if (Math.abs(p[0] - a[0]) > Math.abs(p[1] - a[1])) p[1] = a[1];
    else p[0] = a[0];
  }
  return p;
};
function measure(on) {
  if (on) {
    rule(false);
    noting(false);
    closeNote(true);
  }
  V.tool = on ? 'scale' : null;
  V.pts = [];
  $('scale').setAttribute('aria-pressed', !!on);
  $('stage').classList.toggle('measure', !!on);
  $('ask').hidden = true;
  if (on) say('Click one end of a length you know, such as a dimension line.');
  V.draw();
}
$('scale').onclick = () => measure(!V.tool);
$('askx').onclick = () => measure(false);
$('rotate').onclick = async () => {
  if (turning || !V.d) return;
  closeNote(true);
  noting(false);
  measure(false);
  turning = true;
  $('rotate').disabled = true;
  const key = noteKey(),
    h = house,
    H = V.size[1];
  try {
    await saving;
    const o = await api('/api/rotate', { house: h, key, size: V.size });
    if (h !== house) return;
    info = await api(`/api/house?id=${h}`);
    for (const m of marks) if (m.mode === key) m.pts = m.pts.map(p => [H - p[1], p[0]]);
    ruler.clear(key);
    if (key === noteKey()) await show(V.file, V.page);
    if (o.unplaced) say('Rotated. Claude will need to line the model up with this sheet again.');
  } catch (e) {
    say(`Could not rotate: ${e.message}`);
  } finally {
    turning = false;
    $('rotate').disabled = false;
  }
};
$('fit').onclick = () => {
  V.fit();
  V.settle();
};
$('over').onchange = e => {
  V.overlay = e.target.checked;
  V.draw();
};
const leaf = n => {
  const l = siblings(),
    i = l.indexOf(V.file);
  if (i < 0) show(V.file, V.page + n);
  else if (l[i + n]) show(l[i + n], 1);
};
$('pprev').onclick = () => leaf(-1);
$('pnext').onclick = () => leaf(1);
$('ask').onsubmit = async e => {
  e.preventDefault();
  const ft = parseLength($('len').value),
    [a, b] = V.pts,
    L = Math.hypot(a[0] - b[0], a[1] - b[1]);
  if (!ft) return ($('asknote').textContent = 'Write it like 24\' 6", 24.5 or 7.5 m.');
  if (L < 1) return ($('asknote').textContent = 'Those two points are in the same place.');
  try {
    await api('/api/sheet', {
      house,
      key: `${V.file}#${V.page}`,
      set: { ptPerFt: +(L / ft).toFixed(5) },
    });
    info = await api(`/api/house?id=${house}`);
    const s = V.size.map(q => feet(q / (L / ft)));
    measure(false);
    paint();
    say(`Scale set. The whole sheet is ${s[0]} by ${s[1]}.`);
    report();
  } catch (x) {
    $('asknote').textContent = x.message;
  }
};

// ---------- the ruler (measure.js): two clicks give a distance; Shift = square to what was clicked first
function rule(on) {
  if (on === ruler.on) return;
  if (on) {
    unhand();
    noting(false);
    measure(false);
    closeNote(true);
    if ($('draw').getAttribute('aria-pressed') === 'true') $('draw').click();
    say(
      'Click two spots. Hold Shift to measure square to the first one, press Tab to lock the direction. Esc stops.',
    );
  }
  ruler.on = on;
  ruler.a = ruler.b = null;
  $('ruler').setAttribute('aria-pressed', on);
  $('stage').classList.toggle('ruling', on);
  if (S) $('view').style.cursor = '';
  if (on && mode === 'sheets') linesOf();
  if (S && V) {
    ink();
    report();
  }
}
let lines = {},
  atPx = null,
  /** @type {any} */
  againT = 0; // the lines of the open sheet; where the pointer is
function linesOf() {
  const { d, page, turn } = V,
    on = d?.dxf?.on;
  if (!d) return null;
  if (lines.d === d && lines.page === page && lines.turn === turn && lines.on === on) return lines;
  const mine = (lines = { d, page, turn, on, L: new Float64Array(0), views: [] });
  sheetLines(d, page, turn)
    .then(r => {
      Object.assign(mine, r);
      if (lines === mine && atPx && ruler.on && mode === 'sheets') aimAt(atPx);
    })
    .catch(() => {});
  return mine;
} // until they are read, and on photos, nothing is caught
const perFoot = p =>
  lines.views
    ?.filter(v => p[0] >= v.box[0] && p[0] <= v.box[2] && p[1] >= v.box[1] && p[1] <= v.box[3])
    .sort(
      (a, b) =>
        (a.box[2] - a.box[0]) * (a.box[3] - a.box[1]) -
        (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]),
    )[0]?.ptPerFt || V.sheet?.ptPerFt;
function aimAt(q) {
  atPx = q;
  ruler.b = mode === 'sheets' ? aim2(linesOf().L, V.toSheet(...q), V.v.k) : S.spot(...q);
  if (ruler.lock && ruler.a && mode !== 'sheets' && (!ruler.b?.kind || ruler.b.kind === 'face')) {
    const p = alongLine(ruler.a.p, ruler.lock, S.ray(...q));
    ruler.b = p && { p, kind: null, dirs: [] };
  }
  /* nothing caught: as far along the locked line as the pointer, also over the sky */ ink();
}
function again() {
  if (atPx && !againT)
    againT = setTimeout(() => {
      againT = 0;
      if (ruler.on && in3d() && atPx && (ruler.b || ruler.lock)) aimAt(atPx);
    }, 120);
} // the view moved under a pointer that stands still
function fix(e) {
  const b = ruler.b,
    k = !b ? 0 : mode === 'sheets' ? perFoot(ruler.a?.p || b.p) : 1;
  if (!b) return;
  if (!k) return say('This sheet has no scale yet. Press Set scale first.');
  ruler.click(kindOf(), b, e.shiftKey, k, mode !== 'sheets' || V.d.dxf ? 16 : V.d.pdf ? 8 : 2);
  ink();
  report();
}
$('ruler').onclick = () => rule(!ruler.on);
$('unmeasure').onclick = () => {
  ruler.clear(kindOf());
  ink();
  report();
};
$('view').addEventListener('pointerleave', () => {
  if (ruler.on && ruler.b) {
    ruler.b = null;
    ink();
  }
});
for (const t of ['keydown', 'keyup'])
  addEventListener(t, e => {
    if (e.key !== 'Shift') return;
    ruler.shift = t === 'keydown';
    if (ruler.on) ink();
    else if (!e.repeat && mover.q) {
      if (mover.on) mover.hover(...mover.q, ruler.shift);
      else mover.drag(...mover.q, ruler.shift);
    }
  });
addEventListener(
  'pointermove',
  e => {
    ruler.shift = e.shiftKey;
  },
  true,
);

// ---------- drawing on the view. Strokes stick to what they were drawn on: house feet in 3D, sheet units on plans
// drawings on a sheet of the Build tab lie in the sheet itself, in its own pixels (96 to an inch), so they scroll and zoom with it and `look` shows them; prints and DXF files are made anew, without them
function paperInk() {
  const a = $('paper').shadowRoot?.querySelector('article'),
    now = marks.filter(m => m.mode === kindOf());
  $('paperclear').hidden = !now.length;
  if (!a) return;
  a.querySelector('.ink-over')?.remove();
  if (!now.length) return;
  const [w, h] = paperSize(),
    s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('class', 'ink-over');
  s.setAttribute('viewBox', `0 0 ${w} ${h}`);
  s.setAttribute(
    'style',
    'position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;pointer-events:none',
  );
  a.style.position = 'relative';
  for (const m of now) {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute(
      'd',
      `M${m.pts.map(q => q.map(v => v.toFixed(1)).join(' ')).join('L')}${m.pts.length === 1 ? 'h.1' : ''}`,
    );
    p.setAttribute(
      'style',
      'fill:none;stroke:#ff3b1f;stroke-width:2px;stroke-linecap:round;stroke-linejoin:round',
    );
    s.append(p);
  }
  a.append(s);
}
const paperSize = () => {
  const d = detailOf(sub);
  return d ? [d.W * 96, d.H * 96] : pageOf(sub) ? [PAGE.w * 96, PAGE.h * 96] : [1632, 1056];
};
{
  const c = $('paper');
  let m = null;
  const pt = e => {
      const r = c.shadowRoot.querySelector('article').getBoundingClientRect(),
        [w, h] = paperSize();
      m.pts.push([((e.clientX - r.left) / r.width) * w, ((e.clientY - r.top) / r.height) * h]);
    },
    end = () => {
      if (m) {
        m = null;
        paperInk();
        report();
      }
    };
  c.addEventListener('pointerdown', e => {
    if (
      e.button ||
      $('draw').getAttribute('aria-pressed') !== 'true' ||
      !c.shadowRoot?.querySelector('article')
    )
      return;
    e.preventDefault();
    c.setPointerCapture(e.pointerId);
    m = { mode: kindOf(), pts: [], on: [], t: Date.now() };
    marks.push(m);
    undrawn = undrawn.filter(q => q.mode !== m.mode);
    pt(e);
    paperInk();
  });
  c.addEventListener('pointermove', e => {
    if (m) {
      pt(e);
      paperInk();
    }
  });
  c.addEventListener('pointerup', end);
  c.addEventListener('pointercancel', end);
  $('paperdraw').onclick = () => $('draw').click();
  $('paperclear').onclick = () => $('clear').click();
}
function ink(g = null, w = $('stage').clientWidth, h = $('stage').clientHeight, k = 1) {
  if (mode === 'build') paperInk();
  if (!g) {
    const c = $('ink'),
      r = Math.min(devicePixelRatio, 2);
    if (!w) return;
    if (c.width !== Math.round(w * r) || c.height !== Math.round(h * r)) {
      c.width = Math.round(w * r);
      c.height = Math.round(h * r);
    }
    g = c.getContext('2d');
    g.setTransform(r, 0, 0, r, 0, 0);
    g.clearRect(0, 0, w, h);
  }
  if (mode === 'build') return;
  const now = marks.filter(m => m.mode === kindOf());
  $('clear').hidden = !now.length;
  g.strokeStyle = '#ff3b1f';
  g.lineWidth = 2.5 * k;
  g.lineCap = g.lineJoin = 'round';
  for (const m of now) {
    g.beginPath();
    let pen = 0;
    for (const p of m.pts) {
      const q =
        mode === 'sheets'
          ? [
              ((p[0] - V.v.x) * V.v.k) / $('stage').clientWidth,
              ((p[1] - V.v.y) * V.v.k) / $('stage').clientHeight,
            ]
          : S.project(p);
      if (!q) {
        pen = 0;
        continue;
      }
      g[pen ? 'lineTo' : 'moveTo'](q[0] * w, q[1] * h);
      pen = 1;
    }
    g.stroke();
  }
  const key = kindOf();
  $('unmeasure').hidden = !ruler.on || !ruler.of(key).length;
  const px = p => {
    if (mode !== 'sheets') {
      const q = S.project(p);
      return q && [q[0] * w, q[1] * h];
    }
    const f = w / $('stage').clientWidth;
    return [(p[0] - V.v.x) * V.v.k * f, (p[1] - V.v.y) * V.v.k * f];
  };
  ruler.draw(g, px, w, h, k, key);
  if (in3d()) mover.draw(g, px, k);
}
{
  const c = $('ink');
  let m = null;
  const pt = e => {
    if (mode === 'sheets') {
      m.pts.push(V.toSheet(e.offsetX, e.offsetY));
      return;
    }
    const nx = (e.offsetX / c.clientWidth) * 2 - 1,
      ny = 1 - (e.offsetY / c.clientHeight) * 2,
      h = S.pick(nx, ny);
    if (!h) {
      const near = () => {
        const c = S.pick(0, 0);
        return c ? Math.max(2, S.depth(c.at)) : 15;
      };
      if (!m.deep) m.air.push([m.pts.length, nx, ny]);
      m.pts.push(S.inAir(nx, ny, m.deep || (m.guess ||= near())));
      if (!m.on.includes('the sky')) m.on.push('the sky');
      return;
    } // in the sky, a line hangs as far away as the last thing it touched
    m.deep = Math.max(0.5, S.depth(h.at));
    for (const [i, x, y] of m.air.splice(0)) m.pts[i] = S.inAir(x, y, m.deep); // it began in the sky: now it is known how far away
    {
      m.pts.push(h.at);
      const t = `${h.part.kind} "${h.part.id}"`;
      if (!m.on.includes(t)) m.on.push(t);
    }
  };
  c.addEventListener('pointerdown', e => {
    if (mode === 'sheets' && !V.d) return;
    c.setPointerCapture(e.pointerId);
    m = { mode: kindOf(), pts: [], on: [], air: [], t: Date.now() };
    marks.push(m);
    undrawn = undrawn.filter(q => q.mode !== m.mode);
    pt(e);
  });
  c.addEventListener('pointermove', e => {
    if (m) {
      pt(e);
      ink();
    }
  });
  c.addEventListener('pointerup', () => {
    m = null;
    ink();
    report();
  });
}
function drawing(on, quiet) {
  if (on === ($('draw').getAttribute('aria-pressed') === 'true')) return;
  for (const b of ['draw', 'paperdraw']) $(b).setAttribute('aria-pressed', on);
  $('stage').classList.toggle('draw', on);
  if (on) {
    rule(false);
    unhand();
    if (V.tool) {
      noting(false);
      measure(false);
    }
    if (!quiet)
      say(
        mode === 'build'
          ? 'Draw on the sheet. Claude can see it. Cmd+Z takes back the last line or change.'
          : B
            ? 'Draw on the view. Your guests can see it. Cmd+Z or Ctrl+Z takes back the last line.'
            : 'Draw on the view. Claude can see it. Cmd+Z takes back the last line or change.',
      );
  }
}
$('draw').onclick = () => drawing($('draw').getAttribute('aria-pressed') !== 'true');
$('clear').onclick = () => {
  marks = marks.filter(m => m.mode !== kindOf());
  if ($('draw').getAttribute('aria-pressed') === 'true') $('draw').click();
  ink();
  report();
};

// ---------- requests from Claude Code
const f2 = p => `[${p.map(v => +v.toFixed(2)).join(', ')}]`,
  notes = () =>
    (error
      ? `\nTHE MODEL DOES NOT BUILD, so this shows the last version that worked: ${error}`
      : '') +
    (model?.warnings.length
      ? `\nWarnings: ${model.warnings.map(w => `${w.msg} ${w.src || ''}`).join('; ')}`
      : '');
const need = () => {
  if (!house) throw new Error('No house is open in the viewer.');
  if (!model?.walls.length)
    throw new Error(error || 'This house has no walls yet, so there is nothing to show in 3D.');
};
const named = a => a.object && model.views.find(v => v.id === a.object),
  spot = a =>
    named(a)
      ? { eye: named(a).eye, target: named(a).target }
      : a.object
        ? S.viewOf(a.object)
        : a.room
          ? S.viewIn(a.room)
          : a.eye && a.target
            ? { eye: a.eye, target: a.target }
            : (() => {
                throw new Error('Give object, room, or both eye and target.');
              })();
// while Claude takes a picture in this page it is covered and takes no input: one page is enough work for the computer, so Claude opens no second one (user)
/** @type {any} */
let coverT,
  covers = 0;
const cover = async fn => {
  const d = $('wait');
  clearTimeout(coverT);
  if (!d.open) {
    d.showModal();
    await new Promise(r => setTimeout(r, 60));
  }
  covers++;
  try {
    return await fn();
  } finally {
    if (!--covers) coverT = setTimeout(() => d.close(), 1500);
  }
}; // it stays a moment, for the next picture
$('wait').addEventListener('cancel', e => e.preventDefault());
for (const t of ['keydown', 'keyup'])
  addEventListener(
    t,
    e => {
      if ($('wait').open && !e.metaKey && !e.ctrlKey && t === 'keydown') {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true,
  );
const COMMANDS = {
  async look() {
    if (!house) return { text: 'The viewer is on the list of houses; no house is open.' };
    if (mode === 'build') {
      await push();
      const text = (await api('/api/context')).text,
        image = onPaper() ? await paperPicture().catch(() => null) : null;
      return image ? { image, text } : { text };
    }
    const cad = mode === 'sheets' && !V.d && V.file && MODEL.test(V.file) && C,
      src = cad ? C.c : mode === 'sheets' ? V.c : $('view');
    if (cad) C.draw();
    else if (mode === 'sheets') {
      if (V.file && VIDEO.test(V.file)) {
        await push();
        if (film.readyState < 2)
          return {
            text: `${(await api('/api/context')).text}\nThe video shows no picture yet; use view_video.`,
          };
        const c = document.createElement('canvas'),
          k = Math.min(1, 1500 / film.videoWidth);
        c.width = film.videoWidth * k;
        c.height = film.videoHeight * k;
        c.getContext('2d').drawImage(film, 0, 0, c.width, c.height);
        return { image: c.toDataURL('image/jpeg', 0.88), text: (await api('/api/context')).text };
      }
      if (V.file && !V.d)
        return { text: `The user has "${V.file}" open, a kind of file the viewer cannot show.` };
      if (!V.d) return { text: 'The Plans tab is open but no file has been added yet.' };
      V.draw();
    } else {
      need();
      await Promise.all([...S.loading]);
      S.resize();
      S.draw();
    }
    const w = Math.min(1500, src.clientWidth * 1.25),
      h = (w * src.clientHeight) / src.clientWidth,
      c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    g.fillStyle = '#eef0f1';
    g.fillRect(0, 0, w, h);
    g.drawImage(mode !== 'sheets' && !$('photo').hidden ? $('photo') : src, 0, 0, w, h);
    ink(g, w, h, 1.2);
    await push();
    return {
      image: c.toDataURL('image/jpeg', 0.88),
      text:
        (await api('/api/context')).text +
        (S.sel.length && mode !== 'sheets' ? '\nThe selection is outlined in blue.' : '') +
        (mode === 'sheets' ? '' : notes()),
    };
  },
  async render_from(a) {
    need();
    const v = spot(a);
    if (a.photo)
      return {
        image: await (async () => {
          const was = !!S.foliageOn,
            set = a.foliage ?? was;
          if (set !== was) S.setFoliage(set);
          try {
            return await P.shot({ ...v, fov: a.fov, hour: a.hour, roof: a.roof });
          } finally {
            if (set !== was) S.setFoliage(was);
          }
        })(),
        text: `Photo quality, from ${f2(v.eye)} toward ${f2(v.target)}.${notes()}`,
      };
    const r = await S.shot({
      ...v,
      fov: a.fov,
      hour: a.hour,
      roof: a.roof,
      ...(a.foliage !== undefined && { foliage: a.foliage }),
      ...(a.xray !== undefined && { xray: a.xray }),
      ...(a.pencil !== undefined && { pencil: a.pencil, ...(a.pencil && { xray: false }) }),
    });
    return {
      image: r.url,
      text: `From ${f2(v.eye)} toward ${f2(v.target)}. Center: ${r.center ? `${r.center.part.kind} "${r.center.part.id}"` : 'nothing'}.${notes()}`,
    };
  },
  // a picture for the Library (npm run assets:pictures): the asset alone on a small stage, drawn in this page in place of the house, which comes back once no more are asked for
  async asset_picture({ id }) {
    need();
    const { build, ASSETS } = lib,
      over = !!ASSETS[id]?.overhead;
    if (!ASSETS[id]) throw new Error(`no asset "${id}"`);
    clearTimeout(COMMANDS.back);
    try {
      return await cover(async () => {
        const m = build(({ house, level, slab, material, object, box, asset }) => {
            house({ ground: -1 });
            level('l', { z: 0, ceiling: 9 });
            material('stage', { color: '#d5d1c8', rough: 0.95 });
            slab('floor', { rect: [-30, -30, 14, 14], z: 0, mat: 'stage' });
            object('back', { at: [0, 0] }, () => {
              box({ x: [14, 15], y: [-30, 15], z: [-1, 24], mat: 'stage' });
              box({ x: [-30, 14], y: [14, 15], z: [-1, 24], mat: 'stage' });
            });
            asset(id, { at: [0, 0], z: over ? 5 : 0, turn: 20 });
          }),
          lo = [9, 9, 9],
          hi = [-9, -9, -9];
        for (const q of m.parts)
          if (q.kind === 'asset')
            for (let i = 0; i < q.pos.length; i++) {
              lo[i % 3] = Math.min(lo[i % 3], q.pos[i]);
              hi[i % 3] = Math.max(hi[i % 3], q.pos[i]);
            }
        S.setModel(m, 'pictures');
        const c = lo.map((v, i) => (v + hi[i]) / 2),
          d = Math.max(Math.hypot(...lo.map((v, i) => hi[i] - v)) * 1.2, (hi[2] - lo[2]) * 1.6);
        return {
          image: (
            await S.shot({
              eye: [c[0] - d * 0.55, c[1] - d * 0.78, c[2] + d * (over ? -0.8 : 0.3)],
              target: c,
              fov: 40,
              hour: 14.5,
              width: 480,
              height: 480,
              foliage: false,
              xray: false,
              pencil: false,
            })
          ).url,
          text: id,
        };
      });
    } finally {
      COMMANDS.back = setTimeout(() => {
        if (S.house === 'pictures' && model) {
          S.setModel(shownModel(), house);
          wiring();
        }
      }, 4000);
    }
  },
  async print_view() {
    return {
      image: await cover(still),
      text: 'What the camera button would add to the photobook.',
    };
  }, // for checking; adds nothing
  async show_me(a) {
    need();
    const v = spot(a);
    high = null;
    go('walk');
    S.place(v.eye, v.target);
    S.draw();
    return { text: `The user is now at ${f2(v.eye)} looking toward ${f2(v.target)}.` };
  },
  async view_sheet(a) {
    if (!house) throw new Error('No house is open in the viewer.');
    info = await api(`/api/house?id=${house}`);
    if (!allFiles().includes(a.file))
      throw new Error(`No file "${a.file}". Files: ${allFiles().join(', ') || 'none'}`);
    if (VIDEO.test(a.file))
      throw new Error(
        `"${a.file}" is a video: use view_video to look through it, and keep_stills to take pictures out of it.`,
      );
    if (!SHEET.test(a.file)) {
      if (!MODEL.test(a.file))
        throw new Error(
          `"${a.file}" is kept for the record; the viewer cannot draw this kind of file.`,
        );
      const c = document.createElement('canvas');
      c.style.cssText = 'width:1400px;height:900px';
      const v = new ModelView(c);
      v.R.setPixelRatio(1);
      try {
        await v.show(house, a.file);
        v.draw(1400, 900);
        v.fit();
        v.draw(1400, 900);
        const o = document.createElement('canvas');
        o.width = 1400;
        o.height = 900;
        const g = o.getContext('2d');
        g.fillStyle = '#eef0f1';
        g.fillRect(0, 0, 1400, 900);
        g.drawImage(c, 0, 0);
        return {
          image: o.toDataURL('image/jpeg', 0.9),
          text: `"${a.file}", a 3D file, seen from the front left and above. Size: ${v.info}. Regions, notes and scale do not apply to it.`,
        };
      } finally {
        v.orbit.dispose();
        v.R.dispose();
        v.R.forceContextLoss();
      }
    }
    const d = await open(house, a.file),
      n = a.page || 1;
    if (n > d.pages) throw new Error(`"${a.file}" has ${d.pages} page(s).`);
    let s = info.sheets[`${a.file}#${n}`];
    if (d.dxf && !s?.ptPerFt && d.dxf.pages[n - 1].ptPerFt)
      s = { ...s, ptPerFt: +d.dxf.pages[n - 1].ptPerFt.toFixed(6) };
    const turn = s?.turn || 0,
      z = await pageSize(d, n, turn),
      q = a.region || [0, 0, ...z],
      R = [
        Math.max(0, Math.min(q[0], q[2])),
        Math.max(0, Math.min(q[1], q[3])),
        Math.min(z[0], Math.max(q[0], q[2])),
        Math.min(z[1], Math.max(q[1], q[3])),
      ];
    if (R[2] - R[0] < 1 || R[3] - R[1] < 1)
      throw new Error(
        `That region is outside the page, which is ${z.map(Math.round).join(' by ')}.`,
      );
    const k = Math.min(1568 / Math.max(R[2] - R[0], R[3] - R[1]), 12),
      c = await renderRegion(d, n, R, k, turn);
    if (a.overlay)
      drawOverlay(c.getContext('2d'), p => [(p[0] - R[0]) * k, (p[1] - R[1]) * k], model, s);
    const pins = s?.notes || [],
      { notes: _, ...set } = s || {};
    drawPins(c.getContext('2d'), p => [(p[0] - R[0]) * k, (p[1] - R[1]) * k], pins, [
      c.width,
      c.height,
    ]);
    return {
      image: c.toDataURL('image/jpeg', 0.9),
      text: `"${a.file}" page ${n} of ${d.pages}, page size ${z.map(v => +v.toFixed(1)).join(' x ')}. This picture covers ${f2(R)}; 1 picture pixel = ${(1 / k).toFixed(4)} sheet units. Sheet settings: ${JSON.stringify(set)}.${pins.length ? ` The user's notes, shown as numbered arrows (the arrowhead is the spot meant): ${pins.map((n, i) => `${i + 1}. at ${f2(n.at)} ${JSON.stringify(n.text)}`).join('; ')}.` : ''}${a.overlay ? ` Red: walls, blue: windows, green: doors, magenta: roof edges.${notes()}` : ''}`,
    };
  },
};
const es = B ? {} : new EventSource(`/api/events?client=${client}`);
es.onmessage = async e => {
  const o = JSON.parse(e.data);
  if (o.version > version) {
    version = o.version;
    code = o.code || version;
    if (past.v) built = version;
    else if (house) hold();
    if (house) hist.refresh();
  }
  if (o.t === 'history' && o.house === house) hist.refresh();
  if (past.v && /^(reminders|photobook|lights|choices)$/.test(o.t)) return;
  if (o.t === 'choices' && o.house === house && info) chosen().catch(() => {});
  if (o.t === 'reminders' && o.house === house && info) {
    const h = house,
      now = await api(`/api/house?id=${h}`);
    if (h === house) {
      info.reminders = now.reminders;
      info.buy = now.buy;
      info.labor = now.labor;
      info.terms = now.terms;
      if (!costing) info.estimate = now.estimate;
      lists();
    }
  }
  if (o.t === 'photobook' && o.house === house && info) book.refresh();
  if (o.t === 'lights' && o.house === house && info) {
    const h = house;
    await dimBusy;
    const now = await api(`/api/house?id=${h}`);
    if (h === house && S?.model && JSON.stringify(now.lights) !== JSON.stringify(info.lights)) {
      info.lights = now.lights;
      S.levels = new Map(Object.entries(now.lights));
      S.shine();
      S.soft.sun(S.dir, S.lampsOn());
      selbar();
    }
  }
  /* changed in the file, not with the slider */ if (o.t === 'hello') {
    built = Math.max(built, house ? 0 : version);
    push();
  }
  if (o.t === 'command') {
    let r;
    try {
      if (lost)
        throw new Error(
          'The browser took the graphics chip away from the page. It loads again by itself within some two minutes, if its tab is in front; or the user can reload it.',
        );
      if (house) {
        letGo();
        await settled(o.version);
        await job;
      }
      r = COMMANDS[o.cmd]
        ? await (o.cmd === 'render_from'
            ? cover(() => COMMANDS[o.cmd](o.args))
            : COMMANDS[o.cmd](o.args))
        : { error: `unknown command ${o.cmd}` };
    } catch (x) {
      r = { error: x.message };
    }
    if (past.v && r.text)
      r.text += `\nNote: the page is showing an older saved version ("${past.v.text}"), not the files on disk. To see those, the user has to press "Back to now".`;
    api(`/api/reply?id=${o.id}`, r).catch(() => {});
  }
};
es.onerror = () => say('Lost the connection to the viewer server. Trying again…');
if (B) {
  version = 1;
  $('draw').title = 'Draw on the view for your guests (hold R)';
  await B.start({
    S: () => S,
    model: () => (model?.walls.length ? model : null),
    open: route,
    choices: () => ({ ...choices }),
    start: c => (choices = { ...c }),
    choose: c => {
      choices = { ...c };
      rebuild();
    },
    staging: () => staging,
    stage: on => setStaging(on, false),
    pencil,
    foliage,
    contact,
    marks: () => marks,
    mark: m => {
      marks = m;
      ink();
    },
    go,
    sun,
  });
} else addEventListener('hashchange', route);
if (B) $('loading').remove();
lightRing(() => S);
if (!B)
  await new Promise(r => {
    const t = setInterval(() => {
      if (version) {
        clearInterval(t);
        r(undefined);
      }
    }, 20);
  });
if (!B) await route();
{
  const m = sessionStorage.hmMode;
  delete sessionStorage.hmMode;
  if (m && house && (m === 'sheets' || m === 'build' || model)) go(m);
}
window.__hm = {
  get S() {
    return S;
  },
  get V() {
    return V;
  },
  get P() {
    return P;
  },
  get model() {
    return model;
  },
  ready: true,
};

// when the viewer's own code changes, load it as soon as the user comes back to this page (the camera and tab are kept)
const own = () =>
  Promise.all(
    [
      'index.html',
      'style.css',
      'main.js',
      'scene.js',
      'textures.js',
      'light.js',
      'light-core.js',
      'light-prep.js',
      'light-gpu.js',
      'light-worker.js',
      'photo.js',
      'sheets.js',
      'notes.js',
      'units.js',
      'reminders.js',
      'drawings.js',
      'details.js',
      'share.js',
      'staging.js',
      'dxf.js',
      'cad.js',
      'photobook.js',
      'measure.js',
      'pdf-lines.js',
      'history.js',
      'estimate.js',
      'move.js',
      'pencil.js',
      'plants.js',
      'foliage.js',
      'mirror.js',
      'contact.js',
      'gleam.js',
      'ahead.js',
      'keep.js',
      'light-air.js',
      'light-patch.js',
      'worklog.js',
      'pies.js',
      'album.js',
      'loading.js',
      'home.js',
      'floorplan.js',
      'front.js',
    ].map(f =>
      fetch(`/app/${f}`).then(r => {
        if (!r.ok) throw 0;
        return r.text();
      }),
    ),
  )
    .then(t => t.join(''))
    .catch(() => null);
const loaded = !B && (await own());
if (!B)
  addEventListener('focus', async () => {
    const now = await own();
    if (
      !loaded ||
      !now ||
      now === loaded ||
      marks.length ||
      document.activeElement?.matches('input[type=text], input:not([type]), textarea')
    )
      return;
    await push();
    sessionStorage.hmMode = mode;
    location.reload();
  });
