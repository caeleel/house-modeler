// Building the model from the house's code; every version gets fresh module URLs
import {
  model,
  error,
  choices,
  S,
  P,
  held,
  store,
  log,
  say,
  in3d,
  api,
  house,
  info,
  version,
  code,
  B,
  $,
  built,
  V,
  picks,
  put,
} from './state.js';
import { Models } from './keep.js';
import { Pies } from './pies.js';
import { past, folder } from './units.js';
import { report } from './report.js';
import { paint } from './paint.js';
import { hooks } from './selected.js';
import { wiring, xray } from './circuits.js';
import { mover, busy, placing } from './library.js';
import { shownModel, contact, lastPencil } from './looks.js';
import { sun, FOV } from './lens.js';

// While the user is moving something, the house is not built again: its pieces already stand where they were put, and the file has the new place. Only when they select something else, leave the view or need a true picture (`letGo`) is it built, once for all those moves (user).
// Something taken away disappears at once, and the house is built without it when the user pauses (`later`)
const models = new Models(); // the last few, for flipping back
// what the house on show was built with, to build it with other choices in the same way. full: every choice as it stood, also those that were left at their standard
let oven = null;
export let known = null,
  waiters = [],
  job = Promise.resolve();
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
export const pies = new Pies({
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
let ran = 0,
  /** @type {any} */
  later = 0,
  stirred = 0;
export function letGo() {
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
export async function hold() {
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
      moved = id ? mover.all(mover.saved) : [],
      own = new Set(moved.map(p => p.id)),
      rest = l => JSON.stringify(l.filter(p => !own.has(p.id) && !gone.has(p.id)));
    if (want !== version) return; /* a newer one is on its way here */
    const same = moved.every(q => {
      const at = now.placed.find(p => p.id === q.id),
        turn = at && Math.abs((at.turn || 0) - (q.turn || 0));
      return (
        at &&
        Math.hypot(at.at[0] - q.at[0], at.at[1] - q.at[1], at.z - q.z) < 0.002 &&
        Math.min(turn, 360 - turn) < 0.01
      );
    });
    if (
      on() &&
      mover.item?.id === id &&
      same &&
      !now.placed.some(p => gone.has(p.id)) &&
      rest(now.placed) === rest(model.placed) &&
      ['decisions', 'colors', 'sheets', 'files'].every(
        k => JSON.stringify(now[k]) === JSON.stringify(info[k]),
      )
    ) {
      if (id && mover.off()) put.held(id);
      else if (gone.size) quiet();
      return;
    }
  } catch {}
  return rebuild();
}
export function rebuild() {
  put.held(null);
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
      if (picks.key !== key) put.picks({ key, set: {} });
      const early = { ...picks.set };
      put.info(await api(`/api/house?id=${h}`));
      if (!B && h === house) put.choices({ ...choices, ...info.choices, ...early, ...picks.set });
      let m = null,
        err = null;
      try {
        const [kit, { ASSETS }] = B
          ? [B.kit, B.kit]
          : await Promise.all([
              import(`/v/${from}/kit/index.js`),
              import(`/v/${from}/kit/assets/index.js`),
            ]);
        put.lib({ build: kit.build, ASSETS });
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
      put.error(err);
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
        /* only what an edit has just brought up, not the ones that stand */ put.model(m);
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
        if (S.house !== h) lastPencil();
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
      put.error(e.message);
      paint();
    }
    put.built(Math.max(built, want));
    waiters = waiters.filter(([v, f]) => v > built || f());
    report();
  }));
}
const where = e => {
  const m = (e.stack || '').match(/houses\/([^?:)\s]+):(\d+)/);
  return m ? ` (houses/${m[1].replace(/@[0-9a-f]{40}/, '')}:${m[2]})` : '';
};
export const settled = v =>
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
