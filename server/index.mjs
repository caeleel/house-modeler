// The local viewer server: serves the page, stores uploads, tells pages when files change, and relays requests from
// Claude Code (server/mcp.mjs, server/hook.mjs) to the open page. Listens on this computer only; what comes in through a tunnel needs the password (auth.mjs).
import { photoStudio } from './photo.mjs';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import { randomUUID } from 'crypto';
import { sheetGeometry } from './pdf.mjs';
import { VIDEO, STILL, when } from './video.mjs';
import { WebSocketServer } from 'ws';
import { admit, ownPage } from './auth.mjs';
import { keepDropped } from './dropped.mjs';
import {
  history,
  change,
  step,
  steps,
  show,
  infoAt,
  branchOf,
  repoOf,
  sourceOf,
  fetchRepo,
} from './history.mjs';
import { change as retype, rowsOf, reckon, money } from '../app/estimate.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))),
  HOUSES = path.join(root, 'houses'),
  PORT = +(process.env.PORT || 5180),
  run = promisify(execFile);
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.wasm': 'application/wasm',
  '.bcmap': 'application/octet-stream',
  '.pfb': 'application/octet-stream',
  '.ttf': 'font/ttf',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/mp4',
  '.webm': 'video/webm',
}; /* .mov under its own name is refused by some browsers that can play what is in it */
const MOUNTS = [
  ['/lib/three/addons/', 'node_modules/three/examples/jsm'],
  ['/lib/three/', 'node_modules/three/build'],
  ['/lib/pdfjs/', 'node_modules/pdfjs-dist'],
  ['/lib/rhino3dm/', 'node_modules/rhino3dm'],
  ['/lib/xterm/', 'node_modules/@xterm'],
  ['/app/', 'app'],
  ['/kit/', 'kit'],
  ['/houses/', 'houses'],
];
const ID = /^[a-z0-9][a-z0-9-]{0,60}$/,
  CAD = '3dm|obj|stl|ply|glb|dae|fbx|3ds|dwg|dxf|skp|step|stp|iges|igs|ifc|rvt',
  LISTED = new RegExp(`\\.(pdf|png|jpe?g|webp|mov|mp4|m4v|webm|${CAD})$`, 'i'),
  ADDABLE = new RegExp(`^\\.(pdf|png|jpe?g|webp|heic|heif|mov|mp4|m4v|webm|${CAD})$`); // the page draws some CAD kinds (app/cad.js) and only keeps the others

const clients = new Map(),
  pending = new Map();
let active = null,
  version = Date.now(),
  code = version,
  stale = false,
  timer = null;
const bookTimers = new Map(),
  sweeps = new Map(),
  gitTimers = new Map(),
  touched = new Map(); /* when a file of a house last changed */ // clients: id -> { res, state, seen }
const send = (c, o) => c.res.write(`data: ${JSON.stringify(o)}\n\n`),
  broadcast = o => {
    for (const c of clients.values()) send(c, o);
  };
fs.mkdirSync(HOUSES, { recursive: true });
for (const d of ['houses', 'kit'])
  fs.watch(path.join(root, d), { recursive: true }, (_, f) => {
    const g = d === 'houses' && f?.match(/^([^/\\]+)[/\\]\.git[/\\]logs[/\\]HEAD$/);
    if (g) {
      clearTimeout(gitTimers.get(g[1]));
      gitTimers.set(
        g[1],
        setTimeout(() => broadcast({ t: 'history', house: g[1] }), 200),
      );
      return;
    }
    if (!f || /(^|[/\\])\./.test(f)) return;
    if (d === 'houses') touched.set(f.split(/[/\\]/)[0], Date.now());
    const r =
      d === 'houses' &&
      f.match(/^([^/\\]+)[/\\](reminders|buy|labor|estimate|terms|lights|choices)\.json$/);
    if (d === 'houses' && /^[^/\\]+[/\\]photobook([/\\]|$)/.test(f)) {
      const house = f.split(/[/\\]/)[0];
      clearTimeout(bookTimers.get(house));
      bookTimers.set(
        house,
        setTimeout(() => broadcast({ t: 'photobook', house }), 120),
      );
      return;
    }
    if (r)
      return broadcast({
        t: r[2] === 'lights' || r[2] === 'choices' ? r[2] : 'reminders',
        house: r[1],
      });
    /* no need to build the model again */ if (
      d !== 'houses' ||
      !/^[^/\\]+[/\\](placed|colors|decisions|sheets|files)\.json$/.test(f)
    )
      stale = true;
    /* `code` = the version the code last changed in: after a move or a new color the page builds the house with the code it has, instead of loading all of it again */ clearTimeout(
      timer,
    );
    timer = setTimeout(() => {
      version++;
      if (stale) code = version;
      stale = false;
      broadcast({ t: 'version', version, code });
    }, 120);
  });

const readJson = (f, d) => {
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch {
    return d;
  }
};
const dirOf = id => {
  if (!ID.test(id || '')) throw Object.assign(new Error('unknown house'), { code: 400 });
  const d = path.join(HOUSES, id);
  if (!fs.existsSync(d)) throw Object.assign(new Error(`no house called "${id}"`), { code: 404 });
  return d;
};
// what a house is called on this computer, where the user gave it another name than its title (app/home.js)
const NAMES = path.join(root, '.viewer/names.json'),
  named = (id, title) => {
    const n = readJson(NAMES, {});
    return { title, name: (Object.hasOwn(n, id) && n[id]) || title };
  };
function rename({ house, name }) {
  dirOf(house);
  const { title } = houseInfo(house),
    n = readJson(NAMES, {}),
    to = String(name || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
  if (!to || to === title) delete n[house];
  else n[house] = to;
  fs.mkdirSync(path.dirname(NAMES), { recursive: true });
  fs.writeFileSync(NAMES, JSON.stringify(n, null, 1) + '\n');
  return named(house, title);
}
const inOrder = l => l.filter(f => STILL.test(f)).sort((a, b) => when(a) - when(b)); // pictures taken out of a video
function houseInfo(id) {
  const d = dirOf(id),
    src = path.join(d, 'house.js'),
    text = fs.existsSync(src) ? fs.readFileSync(src, 'utf8') : '',
    inside = n => {
      const q = path.join(d, n);
      return fs.existsSync(q)
        ? fs
            .readdirSync(q)
            .filter(f => LISTED.test(f) && f[0] !== '.')
            .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
        : [];
    };
  const files = inside('reference'),
    working = inside('working').map(f => `working/${f}`); // working: pictures Claude made to work from
  return {
    id,
    ...named(id, text.match(/title:\s*(['"`])(.*?)\1/)?.[2] || id),
    files,
    working,
    stills: Object.fromEntries(
      files
        .filter(f => VIDEO.test(f))
        .map(f => {
          const q = path.join(d, 'stills', f);
          return [f, fs.existsSync(q) ? inOrder(fs.readdirSync(q)) : []];
        }),
    ),
    hasModel:
      /\bwall\(/.test(text) ||
      (fs.existsSync(path.join(d, 'rooms')) &&
        fs
          .readdirSync(path.join(d, 'rooms'))
          .some(
            f =>
              /\.js$/.test(f) && /\bwall\(/.test(fs.readFileSync(path.join(d, 'rooms', f), 'utf8')),
          )),
    sheets: readJson(path.join(d, 'sheets.json'), {}),
    decisions: readJson(path.join(d, 'decisions.json'), {}),
    choices: readJson(path.join(d, 'choices.json'), {}),
    placed: readJson(path.join(d, 'placed.json'), []),
    lights: readJson(path.join(d, 'lights.json'), {}),
    colors: readJson(path.join(d, 'colors.json'), {}),
    reminders: readJson(path.join(d, 'reminders.json'), []),
    buy: readJson(path.join(d, 'buy.json'), []),
    labor: readJson(path.join(d, 'labor.json'), []),
    estimate: readJson(path.join(d, 'estimate.json'), {}),
    terms: readJson(path.join(d, 'terms.json'), {}),
    groups: readJson(path.join(d, 'files.json'), {}),
    photobook: shots(id),
    at: fs.statSync(d).mtimeMs,
  };
}
// the same for an older version of it, read out of git: id = house@version
async function houseThen(id, at) {
  const g = await infoAt(dirOf(id), at),
    inside = n =>
      g.names
        .filter(
          f =>
            f.startsWith(`${n}/`) &&
            f.indexOf('/') === f.lastIndexOf('/') &&
            LISTED.test(f) &&
            f[n.length + 1] !== '.',
        )
        .map(f => f.slice(n.length + 1))
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    J = g.json;
  const [
    text,
    rooms,
    sheets,
    decisions,
    placed,
    lights,
    reminders,
    buy,
    labor,
    estimate,
    groups,
    book,
    colors,
    choices,
    terms,
  ] = await Promise.all([
    g.text('house.js'),
    Promise.all(g.names.filter(f => /^rooms\/[^/]+\.js$/.test(f)).map(g.text)),
    J('sheets.json', {}),
    J('decisions.json', {}),
    J('placed.json', []),
    J('lights.json', {}),
    J('reminders.json', []),
    J('buy.json', []),
    J('labor.json', []),
    J('estimate.json', {}),
    J('files.json', {}),
    J('photobook/photobook.json', []),
    J('colors.json', {}),
    J('choices.json', {}),
    J('terms.json', {}),
  ]);
  const ref = path.join(dirOf(id), 'reference'),
    films = fs.existsSync(ref)
      ? fs.readdirSync(ref).filter(f => VIDEO.test(f) && f[0] !== '.')
      : []; // git does not keep videos, so today's show there too
  return {
    id,
    ...named(id, text.match(/title:\s*(['"`])(.*?)\1/)?.[2] || id),
    files: [...new Set([...inside('reference'), ...films])].sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    ),
    stills: Object.fromEntries(
      films.map(f => [
        f,
        inOrder(g.names.filter(n => n.startsWith(`stills/${f}/`)).map(n => n.slice(f.length + 8))),
      ]),
    ),
    working: inside('working').map(f => `working/${f}`),
    hasModel: [text, ...rooms].some(t => /\bwall\(/.test(t)),
    sheets,
    decisions,
    choices,
    placed,
    lights,
    colors,
    reminders,
    buy,
    labor,
    estimate,
    terms,
    groups,
    photobook: Array.isArray(book)
      ? book.filter(f => SHOT.test(f) && g.names.includes(`photobook/${f}`))
      : [],
    at: 0,
  };
}
// written beside the file and swapped in, so nobody ever reads half a file and a crash cannot lose the user's notes
const save = (f, all) => {
  const t = path.join(path.dirname(f), `.${path.basename(f)}.tmp`);
  fs.writeFileSync(t, JSON.stringify(all, null, 1) + '\n');
  fs.renameSync(t, f);
};
const list = () =>
  fs
    .readdirSync(HOUSES)
    .filter(d => ID.test(d) && fs.existsSync(path.join(HOUSES, d, 'house.js')))
    .map(houseInfo);

function create(title) {
  title = String(title || '')
    .trim()
    .slice(0, 80);
  const slug = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
  if (!slug) throw Object.assign(new Error('give the house a name'), { code: 400 });
  let id = slug;
  for (let i = 2; fs.existsSync(path.join(HOUSES, id)); i++) id = `${slug}-${i}`;
  const d = path.join(HOUSES, id);
  fs.mkdirSync(path.join(d, 'reference'), { recursive: true });
  fs.writeFileSync(
    path.join(d, 'house.js'),
    `// ${title.replace(/[\r\n]/g, ' ')}. Feet; x = right on the plan, y = up on the plan. See houses/sample/house.js for how the kit is used.\nexport default ({ house, level, wall, window, door, opening, room, roof, skylight, stair, object, box, cyl, prism, rod, option, material }) => {\n  house({ title: ${JSON.stringify(title)} });\n};\n`,
  );
  fs.writeFileSync(path.join(d, 'sheets.json'), '{}\n');
  fs.writeFileSync(
    path.join(d, 'NOTES.md'),
    `# ${title}\n\n## Decisions\n\n## Assumed, not confirmed\n\n## Open questions\n`,
  );
  return houseInfo(id);
}
// a house by the link of its public git repo. It is code that runs here, in the page and in the model check, so only someone at this computer may add one. Fetched beside the houses under a hidden name, and only moved in when it is complete and really is a house
async function addRepo(q, { link }) {
  if (!q.here)
    throw Object.assign(
      new Error('Projects can only be added on the computer the viewer runs on.'),
      { code: 403 },
    );
  const r = repoOf(link),
    dirs = fs.readdirSync(HOUSES).filter(d => ID.test(d));
  for (const d of dirs)
    if ((await sourceOf(path.join(HOUSES, d))) === r.url.toLowerCase()) return { id: d, had: true };
  const t = path.join(HOUSES, `.adding-${randomUUID()}`);
  try {
    await fetchRepo(r, t);
    if (!fs.existsSync(path.join(t, 'house.js')))
      throw Object.assign(new Error('That repository is not a house: it has no house.js.'), {
        code: 422,
      });
    const slug =
      r.name
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 50) || 'house';
    let id = slug;
    for (let i = 2; fs.existsSync(path.join(HOUSES, id)); i++) id = `${slug}-${i}`;
    fs.renameSync(t, path.join(HOUSES, id));
    return { id };
  } finally {
    fs.rmSync(t, { recursive: true, force: true });
  }
}
// videos are too big for git: they stay out of the saved versions, the pictures taken from them are in
function leaveOut(d) {
  const f = path.join(d, '.gitignore'),
    t = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '.DS_Store\n.*.tmp\n',
    L = ['mov', 'mp4', 'm4v', 'webm']
      .flatMap(e => [`reference/*.${e}`, `reference/*.${e.toUpperCase()}`])
      .filter(l => !t.split(/\r?\n/).includes(l));
  if (L.length) fs.writeFileSync(f, `${t}${t && !t.endsWith('\n') ? '\n' : ''}${L.join('\n')}\n`);
}
async function upload(q, u) {
  const d = path.join(dirOf(u.searchParams.get('house')), 'reference');
  fs.mkdirSync(d, { recursive: true });
  const raw = path
      .basename(u.searchParams.get('name') || '')
      .normalize('NFC')
      .replace(/[^\p{L}\p{N}._ ()-]/gu, '_')
      .replace(/^\.+/, '')
      .slice(-100),
    ext = path.extname(raw).toLowerCase();
  if (!ADDABLE.test(ext))
    throw Object.assign(
      new Error(
        'only PDFs, photos (jpg, png, webp, heic), videos (mov, mp4, webm) and CAD or 3D files (such as 3dm, obj, stl, glb, dwg, skp) can be added',
      ),
      { code: 415 },
    );
  const stem = raw.slice(0, -ext.length) || 'file',
    heic = /heic|heif/.test(ext),
    out = heic ? '.jpg' : ext;
  let name = stem + out;
  for (let i = 2; fs.existsSync(path.join(d, name)); i++) name = `${stem}-${i}${out}`;
  const tmp = path.join(d, `.${randomUUID()}${ext}`),
    w = fs.createWriteStream(tmp);
  let n = 0;
  try {
    for await (const c of q) {
      n += c.length;
      if (n > (VIDEO.test(ext) ? 8e9 : 300e6))
        throw Object.assign(new Error(`that file is over ${VIDEO.test(ext) ? '8 GB' : '300 MB'}`), {
          code: 413,
        });
      if (!w.write(c)) await new Promise(r => w.once('drain', r));
    }
    await new Promise((r, j) => {
      w.once('error', j);
      w.end(r);
    });
    if (heic)
      await run('sips', ['-s', 'format', 'jpeg', tmp, '--out', path.join(d, name)]).catch(() => {
        throw Object.assign(new Error('could not convert that HEIC photo; export it as JPEG'), {
          code: 415,
        });
      });
    else {
      if (VIDEO.test(ext)) leaveOut(path.dirname(d));
      fs.renameSync(tmp, path.join(d, name));
    }
  } finally {
    w.destroy();
    fs.rmSync(tmp, { force: true });
  }
  return { name };
}
function saveSheet({ house, key, set }) {
  const f = path.join(dirOf(house), 'sheets.json'),
    all = readJson(f, {}),
    ok = {
      kind: v => ['plan', 'elevation', 'section', 'other'].includes(v),
      title: v => typeof v === 'string' && v.length < 120,
      ptPerFt: v => v > 0 && Number.isFinite(v),
      origin: v => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite),
      level: v => typeof v === 'string',
      from: v => ['bottom', 'top', 'left', 'right'].includes(v),
    };
  if (typeof key !== 'string' || !/#\d+$/.test(key) || key.length > 200)
    throw Object.assign(new Error('bad sheet key'), { code: 400 });
  const s = { ...all[key] };
  for (const [k, v] of Object.entries(set || {})) {
    if (!Object.hasOwn(ok, k) || !ok[k](v))
      throw Object.assign(new Error(`bad value for ${k}`), { code: 400 });
    s[k] = v;
  }
  all[key] = s;
  save(f, all);
  return s;
}

// one pinned note at a time, so nothing else in sheets.json is touched
function saveNote({ house, key, note, remove }) {
  const f = path.join(dirOf(house), 'sheets.json'),
    all = readJson(f, {}),
    pt = v => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite),
    bad = m => {
      throw Object.assign(new Error(m), { code: 400 });
    };
  if (typeof key !== 'string' || !/#\d+$/.test(key) || key.length > 200) bad('bad sheet key');
  const list = Array.isArray(all[key]?.notes) ? all[key].notes : [];
  if (remove) all[key] = { ...all[key], notes: list.filter(n => n.id !== remove) };
  else {
    if (
      !note ||
      !/^[a-z0-9]{4,20}$/.test(note.id || '') ||
      !pt(note.at) ||
      !pt(note.off) ||
      typeof note.text !== 'string' ||
      !note.text.trim() ||
      note.text.length > 2000
    )
      bad('bad note');
    const n = {
        id: note.id,
        at: note.at.map(v => +v.toFixed(2)),
        off: note.off.map(Math.round),
        text: note.text.trim(),
      },
      i = list.findIndex(q => q.id === n.id);
    all[key] = { ...all[key], notes: i < 0 ? [...list, n] : list.map((q, j) => (j === i ? n : q)) };
  }
  if (!all[key].notes.length) {
    delete all[key].notes;
    if (!Object.keys(all[key]).length) delete all[key];
  }
  save(f, all);
  return { notes: all[key]?.notes || [] };
}

// what is showing of the open options: choices.json, { "option id": "name of the alternative" }
function choose({ house, set }) {
  const str = v => typeof v === 'string' && v.length > 0 && v.length <= 200 && v !== '__proto__',
    l = Object.entries(set || {});
  if (!l.length || l.length > 500 || !l.flat().every(str))
    throw Object.assign(new Error('bad request'), { code: 400 });
  const f = path.join(dirOf(house), 'choices.json'),
    was = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {},
    all = { ...was, ...Object.fromEntries(l) };
  if (JSON.stringify(all) !== JSON.stringify(was)) save(f, all);
  return { choices: all };
}

// the user settled an option and put its picker away; taking the entry out of decisions.json brings the picker back
function decide({ house, id, chosen, label, others, back }) {
  const str = v => typeof v === 'string' && v.length > 0 && v.length <= 200,
    f = path.join(dirOf(house), 'decisions.json');
  if (back) return reopen(house, id, f);
  if (
    ![id, chosen, label].every(str) ||
    id === '__proto__' ||
    !Array.isArray(others) ||
    others.length > 50 ||
    !others.every(str)
  )
    throw Object.assign(new Error('bad request'), { code: 400 });
  const all = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {},
    n = new Date(),
    two = v => String(v).padStart(2, '0');
  all[id] = {
    chosen,
    label,
    others,
    date: `${n.getFullYear()}-${two(n.getMonth() + 1)}-${two(n.getDate())}`,
  };
  save(f, all);
  return all[id];
}

// the other way around: the picker is back and shows what was settled on
function reopen(house, id, f) {
  const all = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
  if (typeof id !== 'string' || id === '__proto__' || !Object.hasOwn(all, id))
    throw Object.assign(new Error('this choice is not settled'), { code: 400 });
  const r = choose({ house, set: { [id]: all[id].chosen } });
  delete all[id];
  save(f, all);
  return r;
}

// the user's own color for a material: colors.json, { "zinc": "#5b6166" }. No color = back to the one in the code
function tint({ house, mat, color }) {
  const f = path.join(dirOf(house), 'colors.json');
  if (
    typeof mat !== 'string' ||
    !mat.trim() ||
    mat.length > 100 ||
    mat === '__proto__' ||
    (color != null && !/^#[0-9a-f]{6}$/.test(color))
  )
    throw Object.assign(new Error('bad request'), { code: 400 });
  const all = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
  if (color) all[mat] = color;
  else delete all[mat];
  save(f, all);
  return { colors: all };
}

// how the user set a lamp: lights.json, { "object fridge": .6 }, times its power in the code, or { level, kelvin } with another color temperature too. As in the code takes the entry out
function dim({ house, id, level, kelvin }) {
  const f = path.join(dirOf(house), 'lights.json');
  if (
    typeof id !== 'string' ||
    !id.trim() ||
    id.length > 200 ||
    id === '__proto__' ||
    !(level >= 0.05 && level <= 20) ||
    (kelvin != null && !(kelvin >= 1800 && kelvin <= 5000))
  )
    throw Object.assign(new Error('bad request'), { code: 400 });
  const all = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
  if (kelvin) all[id] = { level: +level.toFixed(3), kelvin: Math.round(kelvin) };
  else if (level === 1) delete all[id];
  else all[id] = +level.toFixed(3);
  save(f, all);
  return { lights: all };
}

// things the user put in from the Library, moved or took away: placed.json, a list in the order they were added. No id = a new one. items: several moved at once, as a table with what stands on it, in one write, so that Undo takes it as one step; those no longer there are left out
function place({ house, item, items, remove }) {
  const f = path.join(dirOf(house), 'placed.json'),
    all = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : [],
    bad = m => {
      throw Object.assign(new Error(m), { code: 400 });
    },
    str = v => typeof v === 'string' && v.trim().length > 0 && v.length <= 100,
    num = v => Number.isFinite(v) && Math.abs(v) < 1e5;
  if (remove !== undefined) {
    const i = all.findIndex(p => p.id === remove);
    if (i < 0) bad('that is no longer there');
    const [item] = all.splice(i, 1);
    save(f, all);
    return { item };
  }
  const put = item => {
    const { id, name, asset, at, z, turn = 0, when } = item || {};
    if (
      when !== undefined &&
      !(
        when &&
        typeof when === 'object' &&
        Object.entries(when).length === 1 &&
        Object.entries(when)[0].every(str)
      )
    )
      bad('bad request');
    if (
      !/^[a-z0-9-]{1,60}$/.test(asset || '') ||
      !Array.isArray(at) ||
      at.length !== 2 ||
      ![...at, z, turn].every(num) ||
      !str(id ?? name)
    )
      bad('bad request');
    let own = id;
    if (!own) for (let n = 1; !own || all.some(p => p.id === own); n++) own = `${name.trim()} ${n}`;
    const r = v => +v.toFixed(3),
      next = {
        id: own,
        asset,
        at: at.map(r),
        z: r(z),
        turn: r(((turn % 360) + 360) % 360),
        ...(when && { when }),
      },
      i = all.findIndex(p => p.id === own);
    if (i < 0) {
      if (all.length >= 1000)
        bad('that is a lot of things; ask Claude to put them in the code instead');
      all.push(next);
    } else all[i] = { ...all[i], ...next };
    return next;
  };
  if (items !== undefined) {
    if (!Array.isArray(items) || !items.length || items.length > 1000) bad('bad request');
    const [first, ...rest] = items,
      there = new Set(all.map(p => p.id)),
      next = [first, ...rest.filter(p => there.has(p?.id))].map(put);
    save(f, all);
    return { items: next };
  }
  const next = put(item);
  save(f, all);
  return { item: next };
}

// the two lists of the Build tab, reminders.json and buy.json: checks something off, opens it again or takes it away for good, or adds one of the user's own. What was taken away stays in the file, marked, so that Claude does not bring it up again
function remind({ house, list = 'reminders', id, to, text }) {
  if (!['reminders', 'buy'].includes(list))
    throw Object.assign(new Error('bad request'), { code: 400 });
  const f = path.join(dirOf(house), `${list}.json`),
    all = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : [],
    bad = m => {
      throw Object.assign(new Error(m), { code: 400 });
    },
    n = new Date(),
    two = v => String(v).padStart(2, '0'),
    today = `${n.getFullYear()}-${two(n.getMonth() + 1)}-${two(n.getDate())}`;
  if (id === undefined) {
    if (typeof text !== 'string' || !text.trim() || text.length > 300) bad('write something first');
    let k = 1;
    while (all.some(r => r.id === `mine-${k}`)) k++;
    all.push({ id: `mine-${k}`, for: 'My own', text: text.trim() });
  } else {
    const r = all.find(r => r.id === id);
    if (!r) bad('that is no longer on the list');
    if (!['open', 'done', 'dismissed'].includes(to)) bad('bad request');
    if (to === 'dismissed') r.dismissed = today;
    else {
      delete r.dismissed;
      if (to === 'open') delete r.done;
      else r.done ??= today;
    }
  }
  save(f, all);
  return { [list]: all };
}

// the user's own part of the estimate, estimate.json: what does not count, and quantities and prices typed over those of buy.json and labor.json
function estimate({ house, ...c }) {
  const i = houseInfo(house),
    e = retype(i.estimate, c, rowsOf(i));
  save(path.join(dirOf(house), 'estimate.json'), e);
  return { estimate: e };
}

// renames a file in Plans. Its notes and scale move along, and so do mentions of it in the house's code and notes
function renameFile({ house, file, name }) {
  const d = dirOf(house),
    i = houseInfo(house),
    bad = (m, code = 400) => {
      throw Object.assign(new Error(m), { code });
    };
  if (![...i.files, ...i.working].includes(file)) bad('that file is no longer there', 404);
  const own = file.startsWith('working/'),
    dir = own ? 'working' : 'reference',
    old = path.basename(file),
    ext = path.extname(old);
  let stem = String(name || '')
    .normalize('NFC')
    .trim();
  if (stem.toLowerCase().endsWith(ext.toLowerCase())) stem = stem.slice(0, -ext.length);
  stem = stem
    .replace(/[^\p{L}\p{N}._ ()-]/gu, '_')
    .replace(/^[.\s]+/, '')
    .trim()
    .slice(0, 90)
    .trim();
  if (!stem) bad('give the file a name');
  const next = stem + ext,
    from = path.join(d, dir, old),
    to = path.join(d, dir, next),
    id = own ? `working/${next}` : next;
  if (next === old) return { file };
  if (fs.existsSync(to) && fs.statSync(to).ino !== fs.statSync(from).ino)
    bad(`there is already a file called "${next}"`, 409);
  const film = !own && VIDEO.test(old),
    pics = n => path.join(d, 'stills', n);
  if (
    film &&
    fs.existsSync(pics(old)) &&
    fs.existsSync(pics(next)) &&
    fs.statSync(pics(old)).ino !== fs.statSync(pics(next)).ino
  )
    bad(`there are already pictures from a video called "${next}"`, 409);
  fs.renameSync(from, to);
  const pre = `stills/${old}/`,
    shift = film && fs.existsSync(pics(old));
  if (shift) fs.renameSync(pics(old), pics(next));
  try {
    const f = path.join(d, 'sheets.json'),
      all = readJson(f, {}),
      moved = Object.fromEntries(
        Object.entries(all).map(([k, v]) => [
          k.slice(0, k.lastIndexOf('#')) === file
            ? id + k.slice(k.lastIndexOf('#'))
            : film && k.startsWith(pre)
              ? `stills/${next}/${k.slice(pre.length)}`
              : k,
          v,
        ]),
      );
    if (Object.keys(all).some(k => !Object.hasOwn(moved, k))) save(f, moved);
    const gf = path.join(d, 'files.json'),
      g = readJson(gf, {});
    if (!own && Object.hasOwn(g, file))
      save(gf, Object.fromEntries(Object.entries(g).map(([k, v]) => [k === file ? id : k, v])));
  } catch (e) {
    fs.renameSync(to, from);
    if (shift) fs.renameSync(pics(next), pics(old));
    throw e;
  }
  const at = new RegExp(
    `(${dir}/|["'\`(])${old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=["'\`#),;:\\s]|\\.(?:\\s|$)|$)`,
    'gm',
  );
  for (const f of [d, path.join(d, 'rooms')].flatMap(q =>
    fs.existsSync(q)
      ? fs
          .readdirSync(q)
          .filter(f => /\.(js|md)$/.test(f))
          .map(f => path.join(q, f))
      : [],
  )) {
    const s = fs.readFileSync(f, 'utf8'),
      t = (film ? s.replaceAll(pre, () => `stills/${next}/`) : s).replace(at, (_, a) => a + next);
    if (t !== s) {
      const tmp = path.join(path.dirname(f), `.${path.basename(f)}.tmp`);
      fs.writeFileSync(tmp, t);
      fs.renameSync(tmp, f);
    }
  }
  return { file: id };
}

// the photobook: pictures the user snapped, in photobook/, and photobook.json there, the list of them in the order they print. What was taken off the list is deleted a minute later, so it can be undone until then
const SHOT = /^\d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d(-\d+)?\.jpg$/,
  bookOf = house => path.join(dirOf(house), 'photobook');
function shots(house) {
  const d = bookOf(house),
    l = readJson(path.join(d, 'photobook.json'), []);
  return Array.isArray(l) ? l.filter(f => SHOT.test(f) && fs.existsSync(path.join(d, f))) : [];
}
async function past(b) {
  const d = dirOf(b.house);
  if (b.what !== 'start' && b.what !== 'delete' && atWork(b.house))
    throw Object.assign(
      new Error('Claude is still working on a change. Try again when it is done.'),
      { code: 409 },
    );
  await tidy(b.house);
  const said = await change(d, b);
  if (b.what === 'switch' || b.from) await new Promise(r => setTimeout(r, 500));
  /* until the watcher has told the pages about the new files */ return {
    ...(await history(d)),
    ...(typeof said === 'string' && { said }),
  };
}
// ---- each change becomes a step one can undo (history.mjs). What the user does in the page: one step for each thing, once it rests; only its own files, so that it takes nothing of what Claude is just changing
const PHOTOS = /^photobook\//,
  LISTS = { reminders: 'the reminders', buy: 'the buy list' },
  EDITS = {
    place: [
      b =>
        b.remove !== undefined
          ? `Removed ${b.remove}`
          : b.item?.id
            ? `Moved ${b.item.id}`
            : `Added ${b.item?.name}`,
      /^placed\.json$/,
    ],
    color: [b => `Color of ${b.mat}`, /^colors\.json$/],
    light: [b => `Light: ${String(b.id).replace(/^(object|asset) /, '')}`, /^lights\.json$/],
    choose: [() => 'Another choice', /^choices\.json$/],
    decide: [b => `${b.back ? 'Unsettled' : 'Settled'}: ${b.id}`, /^(decisions|choices)\.json$/],
    remind: [b => `Changed ${LISTS[b.list || 'reminders'] || 'a list'}`, /^(reminders|buy)\.json$/],
    estimate: [() => 'Changed the estimate', /^estimate\.json$/],
    sheet: [() => 'Scale or place of a sheet', /^sheets\.json$/],
    note: [() => 'Note on a sheet', /^sheets\.json$/],
    rotate: [() => 'Turned a sheet', /^sheets\.json$/],
    group: [() => 'Sorted the plans', /^files\.json$/],
    rename: [b => `Renamed ${b.file}`, null],
    upload: [() => 'Added a file', /^(reference\/|files\.json$|\.gitignore$)/],
    snap: [() => 'Took a photo', PHOTOS],
  };
const resting = new Map(),
  turn = { on: false, at: 0 }; // turn: Claude is answering a message. After three minutes without a change to the house it counts as over, since a stopped answer does not say so
const atWork = h => turn.on && Date.now() - Math.max(turn.at, touched.get(h) || 0) < 180000,
  oops = e => console.error('step:', e.message);
function rest(house, text, of) {
  const k = `${house} ${text}`;
  if (resting.has(k)) clearTimeout(resting.get(k).t);
  const go = () => {
    resting.delete(k);
    if (!of && atWork(house)) return;
    /* goes into Claude's step */ return step(dirOf(house), text, {
      of: of && (f => of.test(f)),
      mine: false,
    }).catch(oops);
  };
  resting.set(k, { house, go, t: setTimeout(go, 1500) });
}
function edited(route, b, u) {
  const e = EDITS[route.replace('POST /api/', '')],
    house = b?.house || u.searchParams.get('house');
  if (e && ID.test(house || '')) rest(house, e[0](b || {}).slice(0, 160), e[1]);
}
// whatever is still resting is written down now. Photos taken off the photobook's list are deleted first, or they would come back
async function tidy(house) {
  if (sweeps.has(house)) {
    clearTimeout(sweeps.get(house));
    sweeps.delete(house);
    drop(house);
    await step(dirOf(house), 'Changed the photobook', {
      of: f => PHOTOS.test(f),
      mine: false,
    }).catch(oops);
  }
  for (const r of [...resting.values()].filter(r => r.house === house)) {
    clearTimeout(r.t);
    await r.go();
  }
}
// Claude begins to answer (server/hook.mjs), or has answered: then all it changed is one step
async function answer(q) {
  const { on } = await body(q);
  if (!q.here) throw Object.assign(new Error('forbidden'), { code: 403 });
  const broken = turn.on;
  for (const h of fs
    .readdirSync(HOUSES)
    .filter(h => ID.test(h) && branchOf(path.join(HOUSES, h)))) {
    await tidy(h);
    await step(
      path.join(HOUSES, h),
      !on
        ? 'Change by Claude'
        : broken
          ? 'Unfinished change by Claude'
          : 'Changes outside the viewer',
    ).catch(oops);
  }
  Object.assign(turn, { on: !!on, at: Date.now() });
  broadcast({ t: 'turn', on: turn.on });
  return {};
}
function sweep(house) {
  clearTimeout(sweeps.get(house));
  sweeps.set(
    house,
    setTimeout(() => {
      sweeps.delete(house);
      drop(house);
      rest(house, 'Changed the photobook', PHOTOS);
    }, 60000),
  );
}
function drop(house) {
  try {
    const d = bookOf(house),
      keep = JSON.parse(fs.readFileSync(path.join(d, 'photobook.json'), 'utf8'));
    if (Array.isArray(keep))
      for (const f of fs.readdirSync(d))
        if (SHOT.test(f) && !keep.includes(f)) fs.rmSync(path.join(d, f), { force: true });
  } catch (e) {
    console.error(e.message);
  }
}
async function snap(q, u) {
  const house = u.searchParams.get('house'),
    d = bookOf(house),
    img = await raw(q, 40e6);
  if (img[0] !== 0xff || img[1] !== 0xd8)
    throw Object.assign(new Error('that is not a picture'), { code: 400 });
  fs.mkdirSync(d, { recursive: true });
  const n = new Date(),
    two = v => String(v).padStart(2, '0'),
    stem = `${n.getFullYear()}-${two(n.getMonth() + 1)}-${two(n.getDate())} ${[n.getHours(), n.getMinutes(), n.getSeconds()].map(two).join('.')}`;
  let f = `${stem}.jpg`;
  for (let i = 2; fs.existsSync(path.join(d, f)); i++) f = `${stem}-${i}.jpg`;
  const t = path.join(d, `.${f}.tmp`);
  fs.writeFileSync(t, img);
  fs.renameSync(t, path.join(d, f));
  save(path.join(d, 'photobook.json'), [...shots(house), f]);
  return { photobook: shots(house) };
}
function arrange({ house, order }) {
  const d = bookOf(house);
  if (
    !Array.isArray(order) ||
    new Set(order).size !== order.length ||
    !order.every(f => typeof f === 'string' && SHOT.test(f))
  )
    throw Object.assign(new Error('bad request'), { code: 400 });
  if (!order.every(f => fs.existsSync(path.join(d, f))))
    throw Object.assign(new Error('that photo is no longer there'), { code: 409 });
  fs.mkdirSync(d, { recursive: true });
  save(path.join(d, 'photobook.json'), order);
  sweep(house);
  return { photobook: shots(house) };
}

// which heading a file stands under in Plans: files.json, { file: heading }. The files themselves stay where they are. No group = not sorted
function groupFile({ house, file, group }) {
  const d = dirOf(house),
    f = path.join(d, 'files.json'),
    bad = m => {
      throw Object.assign(new Error(m), { code: 400 });
    };
  if (!houseInfo(house).files.includes(file)) bad('that file is no longer there');
  if (typeof group !== 'string' || group.length > 40) bad('bad request');
  const all = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
  if (group.trim()) all[file] = group.trim();
  else delete all[file];
  save(f, all);
  return { groups: all };
}

// a quarter turn clockwise, as a setting (the file is not touched). size = the sheet as shown before the turn; notes turn with it
function rotateSheet({ house, key, size }) {
  const f = path.join(dirOf(house), 'sheets.json'),
    all = readJson(f, {});
  if (
    typeof key !== 'string' ||
    !/#\d+$/.test(key) ||
    key.length > 200 ||
    !Array.isArray(size) ||
    !(size[0] > 0 && size[1] > 0)
  )
    throw Object.assign(new Error('bad request'), { code: 400 });
  const s = { ...all[key] };
  s.turn = ((s.turn || 0) + 90) % 360;
  if (!s.turn) delete s.turn;
  if (s.notes)
    s.notes = s.notes.map(n => ({ ...n, at: [+(size[1] - n.at[1]).toFixed(2), n.at[0]] }));
  const unplaced = !!s.origin;
  delete s.origin; // the house axes no longer match the turned sheet
  if (Object.keys(s).length) all[key] = s;
  else delete all[key];
  save(f, all);
  return { sheet: s, unplaced };
}

// ---- Claude Code's side
const n2 = v =>
  Array.isArray(v) ? `[${v.map(n2).join(', ')}]` : typeof v === 'number' ? +v.toFixed(2) : v;
function contextText() {
  const s = clients.get(active)?.state;
  if (!s) return 'No viewer page is open.';
  if (!s.house) return 'The viewer is open on the list of houses.';
  const L = [
      `House open in the viewer: ${s.house} (houses/${s.house}/).`,
      ...(branchOf(path.join(HOUSES, s.house))
        ? [`Git branch of the house: ${branchOf(path.join(HOUSES, s.house))}.`]
        : []),
      ...(s.past
        ? [
            `The page is showing an OLDER saved version from its history (${new Date(s.past.at).toLocaleString('en-US')}, ${JSON.stringify(s.past.text)}, commit ${s.past.hash}), not the files on disk; edits show only after the user presses "Back to now".`,
          ]
        : []),
    ],
    info = (() => {
      try {
        return houseInfo(s.house);
      } catch {
        return null;
      }
    })();
  if (info && !info.hasModel)
    L.push(
      `Nothing is modelled yet. Reference files: ${info.files.length ? info.files.map(f => `"${f}"`).join(', ') : 'none so far'}.`,
    );
  if (s.mode === 'sheets')
    L.push(
      s.sheet
        ? `Looking at sheet "${s.sheet.key}", visible region [x0, y0, x1, y1] in sheet units: ${n2(s.sheet.region)}${s.sheet.ptPerFt ? '' : '; its scale is not set'}.`
        : s.film
          ? `The video "${s.file}" is open on the Plans tab, ${s.film.on ? 'playing' : 'stopped'} at ${Math.floor(s.film.at / 60)}:${(s.film.at % 60).toFixed(1).padStart(4, '0')} (${+s.film.at.toFixed(1)} s), which is what "here" and "this" mean; look shows that picture. ${info?.stills[s.file]?.length ? `${info.stills[s.file].length} pictures were taken from it (stills/${s.file}/).` : 'No pictures were taken from it yet: view_video, then keep_stills.'}`
          : s.file
            ? `Looking at "${s.file}" on the Plans tab, a 3D or CAD file; view_sheet shows it if its kind can be drawn.`
            : 'On the Plans tab with no file open.',
    );
  else if (s.mode === 'build')
    L.push(
      `On the Build tab, reading the ${s.list === 'buy' ? 'buy list (buy.json)' : s.list === 'estimate' ? `estimate (buy.json and labor.json, with the user's own numbers and unchecked items in estimate.json); contract price ${money(reckon(info).contract)}, whole budget ${money(reckon(info).total)}` : /^D\d/.test(s.list) ? `construction detail ${s.list.slice(1)} (details.js in the house's folder, drawn by kit/detail.js)` : /^[A-Z]\d/.test(s.list) ? `construction document ${s.list} (app/drawings.js, drawn from the model)` : 'reminders (reminders.json)'}.`,
    );
  else if (s.eye)
    L.push(
      `${s.mode === 'walk' ? `Standing at ${n2(s.eye)}${s.room ? ` in ${s.room}` : ''}` : `Overview from ${n2(s.eye)}`}, looking toward ${n2(s.target)}. x right on plan, y up on plan, z height, feet.`,
      `Center of view: ${s.center || 'nothing'}. Time ${s.hour}h, day ${s.day} of the year.${s.bare ? ` Staging is off, so furniture, lamps and other loose things (\`staged\`) are left out of the view and of render_from, and electrical boxes show in place of the lamps.` : ''}`,
    );
  const notes = Object.entries(info?.sheets || {}).filter(([, v]) => v.notes?.length),
    cur = s.mode === 'sheets' && notes.find(([k]) => k === s.sheet?.key),
    rest = notes.filter(n => n !== cur).map(([k]) => `"${k}"`);
  if (cur)
    L.push(
      `The user's notes on this sheet, each pinned to a spot [x, y] in sheet units:\n${cur[1].notes.map((n, i) => `  ${i + 1}. at ${n2(n.at)}: ${JSON.stringify(n.text)}`).join('\n')}`,
    );
  if (rest.length)
    L.push(
      `The user also wrote notes on ${rest.join(', ')} (in sheets.json; view_sheet shows them).`,
    );
  if (s.selected?.length)
    L.push(
      `Selected (this is what "this" or "it" means): ${s.selected.map(x => `${x.kind} "${x.id}" (${x.mat}, defined at ${x.src})${x.at ? `, clicked at ${n2(x.at)}` : ''}`).join('; ')}.`,
    );
  if (s.marks?.length)
    L.push(
      `The user has drawn ${s.marks.length} mark(s) on the view; call the look tool to see them.${s.marks.some(m => m.on) ? ` They cover: ${[...new Set(s.marks.flatMap(m => m.on || []))].join(', ')}.` : ''}`,
    );
  if (s.measured?.length)
    L.push(
      `The user measured on the view: ${s.measured.map(m => `${m.d}${m.square ? ' (square to the first spot)' : ''} from ${n2(m.from)}${m.on?.[0] ? ` on ${m.on[0]}` : ''} to ${n2(m.to)}${m.on?.[1] ? ` on ${m.on[1]}` : ''}`).join('; ')}.`,
    );
  const ed = s.light?.edit,
    held = ed ? ed.build + ed.scene + (ed.draw || 0) : 0;
  if (held > 1000)
    L.push(
      `The last edit held the page up for ${(held / 1000).toFixed(1)} s: building the model ${Math.round(ed.build)} ms, its shapes ${Math.round(ed.scene)} ms, the first picture ${Math.round(ed.draw || 0)} ms (before that, loading the code ${Math.round(ed.load)} ms).`,
    );
  const se = s.light?.settled;
  if (se)
    L.push(
      `After the last edit or door the light settled in ${(se.all / 1000).toFixed(1)} s: laying out ${Math.round(se.lay)} ms, handing it to the solver ${Math.round(se.alter)} ms, tracing ${Math.round(se.rays)} ms (${se.fresh} new nodes), adding up ${Math.round(se.sum)} ms.`,
    );
  const ah = s.light?.ahead;
  if (ah?.all)
    L.push(
      `What a door will do to the light is known for ${ah.known} of ${ah.all} doors${ah.kept ? ` (${ah.kept} results kept)` : ''}.${ah.last ? ` Last moved: ${ah.last.door}, ${ah.last.known ? 'known beforehand' : 'NOT known beforehand'}${ah.last.off === undefined ? '' : `; when its finished light came, ${ah.last.off}% of the lit spots still changed by over a tenth`}.` : ''}`,
    );
  const li = s.light,
    took = Math.max(li?.sun || 0, li?.wait || 0);
  if (li && (!li.chip || took > 2))
    L.push(
      `Soft light on the user's computer: ${li.chip ? `worked out by its graphics chip (${li.name})` : `worked out by the PROCESSOR, which is slow${li.why ? `, because ${li.why}` : ''}${li.name ? ` (chip: ${li.name})` : ''}`}${took ? `; the last new time of day took ${took.toFixed(1)} s` : ''}.`,
    );
  const ch = (s.options || []).map(o => `${o.id}: ${o.chosen}`);
  if (ch.length) L.push(`Options showing: ${ch.join('; ')}.`);
  if (s.error) L.push(`The model does not build right now: ${s.error}`);
  else if (s.warnings) L.push(`The model has ${s.warnings} warning(s); see check_model.`);
  return L.join('\n');
}
async function command(cmd, args) {
  await new Promise(r => setTimeout(r, 250)); // let the file watcher notice edits made just before this call
  const c = clients.get(active);
  if (!c)
    throw Object.assign(
      new Error(
        `No viewer page is open. Ask the user to open http://localhost:${PORT} in a browser.`,
      ),
      { code: 409 },
    );
  const id = randomUUID();
  return await new Promise((res, rej) => {
    const t = setTimeout(() => {
      pending.delete(id);
      rej(
        Object.assign(
          new Error(
            'The viewer page did not answer in 40 seconds. It may be asleep; ask the user to bring its tab to the front.',
          ),
          { code: 504 },
        ),
      );
    }, 40000);
    pending.set(id, o => {
      clearTimeout(t);
      pending.delete(id);
      o.error ? rej(Object.assign(new Error(o.error), { code: 422 })) : res(o);
    });
    send(c, { t: 'command', id, cmd, args, version });
  });
}

const body = async (q, max = 40e6) => {
  const a = [];
  let n = 0;
  for await (const c of q) {
    n += c.length;
    if (n > max) throw Object.assign(new Error('too large'), { code: 413 });
    a.push(c);
  }
  try {
    return (q.data = JSON.parse(Buffer.concat(a).toString() || '{}'));
  } catch {
    throw Object.assign(new Error('bad JSON'), { code: 400 });
  }
};
const API = {
  'GET /api/photo': () => ({ ready: photo.ready() }),
  'GET /api/houses': () => list(),
  'GET /api/house': (_, u) => {
    const [id, at] = (u.searchParams.get('id') || '').split('@');
    return at ? houseThen(id, at) : houseInfo(id);
  },
  'GET /api/history': (_, u) => history(dirOf(u.searchParams.get('house'))),
  'POST /api/history': async q => past(await body(q)),
  'GET /api/steps': async (_, u) => {
    const h = u.searchParams.get('house');
    return { ...(await steps(dirOf(h))), busy: atWork(h) };
  },
  'POST /api/turn': answer,
  'GET /api/version': () => ({ app: 'house-modeler', version }),
  'GET /api/context': () => ({ text: contextText() }),
  'POST /api/houses': async q => create((await body(q)).title),
  'POST /api/name': async q => rename(await body(q)),
  'POST /api/add': async q => addRepo(q, await body(q)),
  'POST /api/upload': upload,
  'POST /api/drop': (q, u) => {
    // as the terminal itself: only from the viewer's own page on this computer
    if (!ownPage(q, PORT)) throw Object.assign(new Error('forbidden'), { code: 403 });
    return keepDropped(q, u.searchParams.get('name'));
  },
  'POST /api/sheet': async q => saveSheet(await body(q)),
  'POST /api/note': async q => saveNote(await body(q)),
  'POST /api/decide': async q => decide(await body(q)),
  'POST /api/choose': async q => choose(await body(q)),
  'POST /api/color': async q => tint(await body(q)),
  'POST /api/light': async q => dim(await body(q)),
  'POST /api/place': async q => place(await body(q)),
  'POST /api/remind': async q => remind(await body(q)),
  'POST /api/estimate': async q => estimate(await body(q)),
  'POST /api/rename': async q => renameFile(await body(q)),
  'POST /api/group': async q => groupFile(await body(q)),
  'POST /api/snap': snap,
  'POST /api/photobook': async q => arrange(await body(q)),
  'POST /api/rotate': async q => rotateSheet(await body(q)),
  'POST /api/state': async (q, u) => {
    const id = u.searchParams.get('client'),
      c = clients.get(id),
      s = await body(q);
    if (c) {
      c.state = s;
      if (s.focused || !clients.has(active)) active = id;
    }
    return {};
  },
  'POST /api/reply': async (q, u) => {
    pending.get(u.searchParams.get('id'))?.(await body(q));
    return {};
  },
  'POST /api/command': async q => {
    const { cmd, args } = await body(q);
    return command(cmd, args || {});
  },
  'POST /api/geometry': async q => {
    const b = await body(q),
      d = dirOf(b.house),
      f = path.join(d, 'reference', path.basename(b.file || ''));
    if (!fs.existsSync(f))
      throw Object.assign(new Error(`no file "${b.file}" in houses/${b.house}/reference`), {
        code: 404,
      });
    return sheetGeometry(f, {
      ...b,
      sheet: readJson(path.join(d, 'sheets.json'), {})[`${path.basename(f)}#${b.page || 1}`],
    });
  },
};
// photo quality: the scene and the pictures are too big for JSON
const photo = photoStudio(root),
  raw = async (q, max) => {
    const a = [];
    let n = 0;
    for await (const c of q) {
      n += c.length;
      if (n > max) throw Object.assign(new Error('too large'), { code: 413 });
      a.push(c);
    }
    return Buffer.concat(a);
  };
process.on('exit', () => photo.stop());
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => process.exit(0));
const server = http.createServer(async (q, r) => {
  const json = (code, o) => {
    r.writeHead(code, { 'content-type': 'application/json' });
    r.end(JSON.stringify(o));
  };
  try {
    if (!(await admit(q, r, PORT))) return; // only this computer, or whoever has the password
    const u = new URL(q.url, `http://localhost:${PORT}`),
      p = decodeURIComponent(u.pathname);
    if (q.method === 'GET' && p === '/api/events') {
      const id = u.searchParams.get('client') || randomUUID();
      r.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      const c = { res: r, state: null };
      clients.set(id, c);
      if (!clients.has(active)) active = id;
      send(c, { t: 'hello', version, code });
      const k = setInterval(() => r.write(': ping\n\n'), 25000);
      q.on('close', () => {
        clearInterval(k);
        if (clients.get(id) === c) clients.delete(id);
        if (!clients.has(active)) active = [...clients.keys()].pop() || null;
      });
      return;
    }
    if (q.method === 'POST' && p === '/api/photo/scene')
      return json(
        200,
        await photo.load(
          JSON.parse(decodeURIComponent(String(q.headers['x-scene']))),
          +q.headers['content-length'] > 0 && +q.headers['content-length'] <= 1e9
            ? { length: +q.headers['content-length'], from: q }
            : await raw(q, 1e9),
        ),
      );
    if (q.method === 'POST' && p === '/api/photo/light')
      return json(
        200,
        await photo.light(JSON.parse(String(q.headers['x-light'])), await raw(q, 1e8)),
      );
    if (q.method === 'POST' && p === '/api/photo/view') {
      const [info, img] = await photo.view(await body(q));
      r.writeHead(200, {
        'content-type': 'image/jpeg',
        'content-length': img.length,
        'cache-control': 'no-store',
        'x-info': JSON.stringify(info),
      });
      return r.end(img);
    }
    const h = API[`${q.method} ${p}`];
    if (h) {
      const o = await h(q, u);
      edited(`${q.method} ${p}`, /** @type {any} */ (q).data, u);
      return json(200, o);
    }
    if (q.method !== 'GET') return json(404, { error: 'not found' });
    let f = p === '/' ? '/app/index.html' : p.replace(/^\/v\/\d+\//, '/');
    const old = f.match(/^\/houses\/([a-z0-9][a-z0-9-]{0,60})@([0-9a-f]{40})\/(.+)$/);
    if (old) {
      if (
        !/(^|[/\\])\./.test(old[3]) &&
        (await show(dirOf(old[1]), old[2], old[3], r, {
          'content-type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream',
          'cache-control': 'private, max-age=31536000, immutable',
          'x-content-type-options': 'nosniff',
        }))
      )
        return;
      return json(404, { error: 'not found' });
    }
    const m = MOUNTS.find(([a]) => f.startsWith(a));
    if (!m) return json(404, { error: 'not found' });
    const base = path.join(root, m[1]),
      full = path.resolve(base, f.slice(m[0].length));
    if (!full.startsWith(base + path.sep) || /[/\\]\./.test(full.slice(base.length)))
      return json(404, { error: 'not found' });
    const st = await fs.promises.stat(full).catch(() => null);
    if (!st?.isFile()) return json(404, { error: 'not found' });
    if (VIDEO.test(full)) {
      // in parts, or one could not jump ahead in it
      const m = /^bytes=(\d*)-(\d*)$/.exec(q.headers.range || ''),
        a = m ? (m[1] ? +m[1] : Math.max(0, st.size - +m[2])) : 0,
        b = m && m[1] && m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1,
        h = {
          'content-type': MIME[path.extname(full).toLowerCase()],
          'accept-ranges': 'bytes',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
        };
      if (m && (a > b || (!m[1] && !+m[2]))) {
        r.writeHead(416, { 'content-range': `bytes */${st.size}` });
        return r.end();
      }
      r.writeHead(m ? 206 : 200, {
        ...h,
        'content-length': b - a + 1,
        ...(m && { 'content-range': `bytes ${a}-${b}/${st.size}` }),
      });
      const s = fs.createReadStream(full, { start: a, end: b });
      s.on('error', () => r.destroy());
      r.on('close', () => s.destroy());
      return s.pipe(r);
    }
    r.writeHead(200, {
      'content-type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream',
      'content-length': st.size,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    });
    fs.createReadStream(full).pipe(r);
  } catch (e) {
    if (q.destroyed && !q.complete) return;
    if (!e.code || typeof e.code !== 'number') console.error(e);
    if (!r.headersSent) json(typeof e.code === 'number' ? e.code : 500, { error: e.message });
    else r.end();
  }
});
// Claude Code in the page: what is typed goes to run.mjs, which keeps the terminal (terminal.mjs), and what Claude shows comes back the same way
const typing = new Map(),
  sockets = new WebSocketServer({ noServer: true, maxPayload: 4e6 });
server.on('upgrade', (q, s, head) => {
  if (q.url !== '/api/terminal' || !ownPage(q, PORT))
    return s.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
  sockets.handleUpgrade(q, s, head, w => {
    const id = randomUUID(),
      pass = m => process.connected && process.send({ id, m });
    w.on('error', () => w.terminate());
    if (!process.send)
      return w.send(
        JSON.stringify({
          error:
            'This viewer was started before it had a terminal. Close Claude Code, run npm start in the house-modeler folder, and open this page again.',
        }),
      );
    typing.set(id, w);
    w.on('message', d => {
      try {
        pass(JSON.parse(String(d)));
      } catch {}
    });
    w.on('close', () => {
      typing.delete(id);
      pass({ gone: true });
    });
  });
});
process.on('message', (/** @type {any} */ o) => typing.get(o.id)?.send(JSON.stringify(o.m)));
server.on('error', (/** @type {any} */ e) => {
  console.error(
    e.code === 'EADDRINUSE'
      ? `Port ${PORT} is in use. If the viewer is already running, just open http://localhost:${PORT}`
      : e,
  );
  process.exit(e.code === 'EADDRINUSE' ? 3 : 1);
});
server.listen(PORT, '127.0.0.1', () => console.log(`House modeler: http://localhost:${PORT}`));
