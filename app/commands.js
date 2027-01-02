// Requests from Claude Code
import { model, error, house, S, $, api, info, mode, V, P, lib, put } from './state.js';
import { open, pageSize, renderRegion, drawOverlay } from './sheets.js';
import { VIDEO } from './units.js';
import { drawPins } from './notes.js';
import { ModelView, SHEET, MODEL } from './cad.js';
import { push } from './report.js';
import { allFiles } from './files.js';
import { film } from './film.js';
import { wiring } from './circuits.js';
import { onPaper, paperPicture } from './paper.js';
import { still } from './stills.js';
import { shownModel } from './looks.js';
import { go } from './tabs.js';
import { C } from './plans.js';
import { ink } from './ink.js';

const f2 = p => `[${p.map(v => +v.toFixed(2)).join(', ')}]`,
  notes = () =>
    (error
      ? `\nTHE MODEL DOES NOT BUILD, so this shows the last version that worked: ${error}`
      : '') +
    (model?.warnings.length
      ? `\nWarnings: ${model.warnings.map(w => `${w.msg} ${w.src || ''}`).join('; ')}`
      : '');
export const need = () => {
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
export const cover = async fn => {
  const d = $('wait');
  clearTimeout(coverT);
  if (!d.open) {
    const at = /** @type {HTMLElement} */ (document.activeElement);
    if (!$('prompt').hidden) {
      // one can go on writing to Claude meanwhile; only the view is covered
      for (const k of ['home', 'work']) $(k).inert = true;
      d.show();
      if (at?.closest('#prompt')) at.focus();
    } else d.showModal();
    await new Promise(r => setTimeout(r, 60));
  }
  covers++;
  try {
    return await fn();
  } finally {
    if (!--covers)
      coverT = setTimeout(() => {
        const at = /** @type {HTMLElement} */ (document.activeElement);
        for (const k of ['home', 'work']) $(k).inert = false;
        d.close();
        if (at?.closest('#prompt')) at.focus(); // closing gives the focus back to what had it before
      }, 1500);
  }
}; // it stays a moment, for the next picture
$('wait').addEventListener('cancel', e => e.preventDefault());
for (const t of ['keydown', 'keyup'])
  addEventListener(
    t,
    e => {
      if (e.target.closest?.('#prompt')) return;
      if ($('wait').open && !e.metaKey && !e.ctrlKey && t === 'keydown') {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true,
  );
export const COMMANDS = {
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
    const drawn = a.colored ? 'colored' : (a.pencil ?? a.colored);
    const r = await S.shot({
      ...v,
      fov: a.fov,
      hour: a.hour,
      roof: a.roof,
      ...(a.foliage !== undefined && { foliage: a.foliage }),
      ...(a.xray !== undefined && { xray: a.xray }),
      ...(drawn !== undefined && { pencil: drawn, ...(drawn && { xray: false }) }),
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
    put.high(null);
    go('walk');
    S.place(v.eye, v.target);
    S.draw();
    return { text: `The user is now at ${f2(v.eye)} looking toward ${f2(v.target)}.` };
  },
  async view_sheet(a) {
    if (!house) throw new Error('No house is open in the viewer.');
    put.info(await api(`/api/house?id=${house}`));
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
