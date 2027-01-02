// Starts the page: the other files of app/ hold its parts
import {
  B,
  client,
  api,
  house,
  info,
  version,
  built,
  S,
  say,
  $,
  model,
  marks,
  choices,
  staging,
  V,
  P,
  mode,
  put,
} from './state.js';
import { past } from './units.js';
import { lightRing } from './loading.js';
import { push } from './report.js';
import { job, letGo, hold, settled, rebuild } from './building.js';
import { selbar, dimBusy } from './selected.js';
import { lists, costing } from './lists.js';
import { book } from './stills.js';
import { chosen } from './options.js';
import { setStaging, pencil, foliage, contact } from './looks.js';
import { go } from './tabs.js';
import { hist } from './past.js';
import { route } from './open.js';
import { lost } from './view.js';
import { sun } from './lens.js';
import { ink } from './ink.js';
import { cover, COMMANDS } from './commands.js';
import './nav.js';
import './keys.js';
import { inPrompt } from './prompt.js';

let loaded = null; // the page's own code as it came (fresh, below)
const es = B ? {} : new EventSource(`/api/events?client=${client}`);
es.onmessage = async e => {
  const o = JSON.parse(e.data);
  if (o.version > version) {
    put.version(o.version);
    put.code(o.code || version);
    if (past.v) put.built(version);
    else if (house) hold();
    if (house) hist.refresh();
  }
  if (o.t === 'turn' && !o.on && document.hasFocus()) fresh(); // with Claude in the page one never comes back to it from a terminal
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
    put.built(Math.max(built, house ? 0 : version));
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
  put.version(1);
  $('draw').title = 'Draw on the view for your guests (hold R)';
  await B.start({
    S: () => S,
    model: () => (model?.walls.length ? model : null),
    open: route,
    choices: () => ({ ...choices }),
    start: c => put.choices({ ...c }),
    choose: c => {
      put.choices({ ...c });
      rebuild();
    },
    staging: () => staging,
    stage: on => setStaging(on, false),
    pencil,
    foliage,
    contact,
    marks: () => marks,
    mark: m => {
      put.marks(m);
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
      'scene-doors.js',
      'scene-go.js',
      'scene-lamps.js',
      'scene-light.js',
      'scene-lit.js',
      'scene-looks.js',
      'scene-model.js',
      'scene-pick.js',
      'scene-pictures.js',
      'scene-sky.js',
      'scene-walk.js',
      'shading.js',
      'space.js',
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
      'riders.js',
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
      'wiring.js',
      'xray.js',
      'state.js',
      'report.js',
      'building.js',
      'paint.js',
      'selected.js',
      'files.js',
      'film.js',
      'pins.js',
      'circuits.js',
      'library.js',
      'lists.js',
      'paper.js',
      'stills.js',
      'side.js',
      'options.js',
      'looks.js',
      'nav.js',
      'tabs.js',
      'layers.js',
      'plans.js',
      'past.js',
      'open.js',
      'view.js',
      'keys.js',
      'prompt.js',
      'lens.js',
      'rule.js',
      'ink.js',
      'commands.js',
    ].map(f =>
      fetch(`/app/${f}`).then(r => {
        if (!r.ok) throw 0;
        return r.text();
      }),
    ),
  )
    .then(t => t.join(''))
    .catch(() => null);
async function fresh() {
  const now = loaded && (await own());
  if (
    !now ||
    now === loaded ||
    marks.length ||
    (!inPrompt() &&
      document.activeElement?.matches('input[type=text], input:not([type]), textarea'))
  )
    return;
  await push();
  sessionStorage.hmMode = mode;
  location.reload();
}
if (!B) {
  loaded = await own();
  addEventListener('focus', fresh);
}
