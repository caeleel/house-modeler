// The plan viewer: PDFs and photos with pan and zoom, a two-click scale tool, and the model drawn over the sheet.
import { drawNotes } from './notes.js';
import { fileUrl, folder, readAs } from './units.js';
import { Drawing, decode, stem, draw as drawDxf, turned, place, geometry, at } from './dxf.js';
import { pdfLines } from './pdf-lines.js';
import * as pdfjs from '/lib/pdfjs/build/pdf.mjs';
pdfjs.GlobalWorkerOptions.workerSrc = '/lib/pdfjs/build/pdf.worker.mjs';
const docs = new Map(),
  url = fileUrl;
// a DXF, with the DXF files it names as xrefs; read again when files were added since
async function openDxf(house, file) {
  const get = async f => {
      const r = await fetch(url(house, f));
      if (!r.ok) throw new Error(`could not open ${f}`);
      return decode(await r.arrayBuffer());
    },
    all = (await (await fetch(`/api/house?id=${folder(house)}`)).json()).files.filter(
      f => /\.dxf$/i.test(f) && f !== file,
    ),
    text = await get(file),
    texts = new Map();
  const load = async t => {
    for (const [, f] of t.matchAll(/[\r\n]([^\r\n]+\.(?:dwg|dxf))[ \t]*[\r\n]/gi)) {
      const g = all.find(q => stem(q) === stem(f));
      if (g && !texts.has(stem(g))) {
        texts.set(stem(g), '');
        const u = await get(g);
        texts.set(stem(g), u);
        await load(u);
      }
    }
  };
  await load(text);
  const D = new Drawing(text, s => texts.get(s) || null);
  return { dxf: D, pages: D.pages.length };
}
export async function open(house, file) {
  let k = `${readAs(house)}/${file}`;
  if (/\.dxf$/i.test(file)) {
    const n = (await (await fetch(`/api/house?id=${folder(house)}`)).json()).files.filter(f =>
      /\.dxf$/i.test(f),
    ).length;
    k += ` ${n}`;
    if (!docs.has(k)) {
      const p = openDxf(house, file);
      p.catch(() => docs.delete(k));
      docs.set(k, p);
    }
    return docs.get(k);
  }
  if (!docs.has(k)) {
    const p = /\.pdf$/i.test(file)
      ? pdfjs
          .getDocument({
            url: url(house, file),
            standardFontDataUrl: '/lib/pdfjs/standard_fonts/',
            cMapUrl: '/lib/pdfjs/cmaps/',
            cMapPacked: true,
            wasmUrl: '/lib/pdfjs/wasm/',
          })
          .promise.then(d => ({ pdf: d, pages: d.numPages }))
      : new Promise((r, j) => {
          const i = new Image();
          i.onload = () => r({ img: i, pages: 1 });
          i.onerror = () => j(new Error(`could not open ${file}`));
          i.src = url(house, file);
        });
    p.catch(() => docs.delete(k));
    docs.set(k, p);
  }
  return docs.get(k);
}
export async function pageSize(d, n, turn = 0) {
  if (d.dxf) {
    const s = [...d.dxf.pages[n - 1].size];
    return turn % 180 ? s.reverse() : s;
  }
  if (d.img) {
    const s = [d.img.naturalWidth, d.img.naturalHeight];
    return turn % 180 ? s.reverse() : s;
  }
  const p = await d.pdf.getPage(n),
    v = p.getViewport({ scale: 1, rotation: (p.rotate + turn) % 360 });
  return [v.width, v.height];
}
export async function renderRegion(
  d,
  n,
  /** @type {number[]} */ [x0, y0, x1, y1],
  scale,
  turn = 0,
  dark = false,
) {
  // dark: a DXF on black, in AutoCAD's own colors; turn: degrees clockwise; the region is in the turned sheet's units
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round((x1 - x0) * scale));
  c.height = Math.max(1, Math.round((y1 - y0) * scale));
  const g = c.getContext('2d');
  g.fillStyle = dark && d.dxf ? '#000' : '#fff';
  g.fillRect(0, 0, c.width, c.height);
  if (d.dxf) {
    drawDxf(d.dxf, n, g, place(turned(d.dxf.pages[n - 1], turn), scale, x0, y0), dark);
    return c;
  }
  if (d.img) {
    const [w, h] = [d.img.naturalWidth, d.img.naturalHeight],
      [W, H] = turn % 180 ? [h, w] : [w, h];
    g.setTransform(scale, 0, 0, scale, -x0 * scale, -y0 * scale);
    g.translate(W / 2, H / 2);
    g.rotate((turn * Math.PI) / 180);
    g.drawImage(d.img, -w / 2, -h / 2);
    g.setTransform(1, 0, 0, 1, 0, 0);
  } else {
    const p = await d.pdf.getPage(n);
    await p.render({
      canvasContext: g,
      canvas: c,
      viewport: p.getViewport({
        scale,
        rotation: (p.rotate + turn) % 360,
        offsetX: -x0 * scale,
        offsetY: -y0 * scale,
      }),
    }).promise;
  }
  return c;
}
// for the ruler: the lines of a page as shown, 5 numbers each (`aim2` in measure.js), and on a DXF layout the windows with their own scale. A photo has none
export async function sheetLines(d, n, turn = 0) {
  const L = [],
    line = (p, q, ends) => {
      if (L.length < 5e6) L.push(p[0], p[1], q[0], q[1], ends);
    },
    curve = P => {
      for (let i = 0; i + 1 < P.length; i++)
        line(P[i], P[i + 1], (i ? 0 : 1) | (i + 2 === P.length ? 2 : 0));
    };
  if (d.dxf) {
    const G = geometry(d.dxf, n),
      T = turned(d.dxf.pages[n - 1], turn),
      t = p => at(T, ...p);
    for (const l of G.lines) line(t(l.slice(0, 2)), t(l.slice(2, 4)), 3);
    for (const a of G.arcs) curve(a[5].map(t));
    return {
      L: new Float64Array(L),
      views: G.views.map(v => {
        const a = t(v.B.slice(0, 2)),
          b = t(v.B.slice(2));
        return {
          box: [
            Math.min(a[0], b[0]),
            Math.min(a[1], b[1]),
            Math.max(a[0], b[0]),
            Math.max(a[1], b[1]),
          ],
          ptPerFt: v.ptPerFt,
        };
      }),
    };
  }
  if (d.pdf) {
    const p = await d.pdf.getPage(n),
      { segs, curves } = pdfLines(
        await p.getOperatorList(),
        p.getViewport({ scale: 1, rotation: (p.rotate + turn) % 360 }).transform,
        pdfjs.OPS,
      );
    for (const s of segs) line(s.slice(0, 2), s.slice(2, 4), 3);
    for (const c of curves) curve(c.pts);
  }
  return { L: new Float64Array(L), views: [] };
}
// px maps sheet units to canvas pixels
export function drawOverlay(g, px, model, sheet, names = true) {
  if (!model) throw new Error('There is no model to compare yet.');
  if (!(sheet?.ptPerFt && sheet.origin))
    throw new Error(
      'This sheet has no ptPerFt and origin in sheets.json yet, so the model cannot be placed on it.',
    );
  const k = sheet.ptPerFt,
    o = sheet.origin,
    at = (u, v) => px([o[0] + u * k, o[1] - v * k]),
    poly = (P, fill, line) => {
      g.beginPath();
      P.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...at(...p)));
      g.closePath();
      if (fill) {
        g.fillStyle = fill;
        g.fill();
      }
      g.strokeStyle = line;
      g.lineWidth = 1.5;
      g.stroke();
    },
    label = (t, p, c) => {
      if (!names) return;
      const [x, y] = at(...p);
      g.font = '600 12px system-ui';
      g.textAlign = 'center';
      g.lineWidth = 3;
      g.strokeStyle = 'rgba(255,255,255,.9)';
      g.strokeText(t, x, y);
      g.fillStyle = c;
      g.fillText(t, x, y);
    };
  g.save();
  g.lineJoin = 'round';
  const RED = 'rgba(224,36,36,.3)',
    col = {
      window: ['rgba(23,105,255,.35)', '#1769ff'],
      door: ['rgba(10,140,70,.3)', '#0a8c46'],
      opening: ['rgba(160,90,0,.2)', '#a05a00'],
    };
  if (sheet.kind === 'elevation' || sheet.from) {
    const f = sheet.from;
    if (!f) {
      g.restore();
      throw new Error(
        "This elevation needs from: 'bottom' | 'top' | 'left' | 'right' in sheets.json (the side of the plan the viewer stands on).",
      );
    }
    const U = { bottom: p => p[0], top: p => -p[0], left: p => -p[1], right: p => p[1] }[f],
      out = { bottom: [0, -1], top: [0, 1], left: [-1, 0], right: [1, 0] }[f];
    for (const w of model.walls) {
      const facing = w.v[0] * out[0] + w.v[1] * out[1];
      if (Math.abs(facing) < 0.7) continue;
      const d = facing > 0 ? w.a : w.b,
        os = model.openings.filter(q => q.in === w.id),
        probe = w.at(w.len / 2, d + Math.sign(facing) * 0.5),
        inside = model.rooms.some(r => r.level === w.level && inside2(r.outline, probe));
      if (inside) continue;
      const z = model.levels.find(l => l.id === w.level).z,
        N = 24,
        top = Array.from({ length: N + 1 }, (_, i) => {
          const s = (w.len * i) / N;
          return [U(w.at(s, d)), w.topAt(s, d)];
        });
      poly(
        [[U(w.at(0, d)), w.zBase], ...top, [U(w.at(w.len, d)), w.zBase]],
        'rgba(224,36,36,.08)',
        '#e02424',
      );
      for (const q of os) {
        const a = U(w.at(q.at, d)),
          b = U(w.at(q.at + q.width, d));
        poly(
          [
            [a, z + q.sill],
            [b, z + q.sill],
            [b, z + q.head],
            [a, z + q.head],
          ],
          ...col[q.kind],
        );
        label(q.id, [(a + b) / 2, z + (q.sill + q.head) / 2], col[q.kind][1]);
      }
    }
    for (const r of model.roofs)
      r.edge.forEach((p, i) => {
        const q = r.edge[(i + 1) % r.edge.length],
          n = 24,
          L = Array.from({ length: n + 1 }, (_, j) => {
            const t = j / n,
              x = p[0] + (q[0] - p[0]) * t,
              y = p[1] + (q[1] - p[1]) * t;
            return [U([x, y]), r.zAt(x, y)];
          });
        if (Math.abs(U(p) - U(q)) > 0.1)
          poly([...L, ...L.map(([u, v]) => [u, v + r.thick]).reverse()], null, '#b5179e');
      });
  } else {
    const lv = sheet.level || model.levels[0]?.id;
    for (const w of model.walls) {
      if (w.level !== lv) continue;
      const os = model.openings.filter(q => q.in === w.id).sort((a, b) => a.at - b.at),
        bar = (p, q, c) =>
          q - p > 0.01 && poly([w.at(p, w.a), w.at(q, w.a), w.at(q, w.b), w.at(p, w.b)], ...c);
      let s = 0;
      for (const q of os) {
        bar(s, q.at, [RED, '#e02424']);
        bar(q.at, q.at + q.width, col[q.kind]);
        label(q.id, w.at(q.at + q.width / 2, 0), col[q.kind][1]);
        s = Math.max(s, q.at + q.width);
      }
      bar(s, w.len, [RED, '#e02424']);
      label(w.id, w.at(w.len * 0.5, w.a + 0.6), '#b01818');
    }
    for (const r of model.rooms)
      if (r.level === lv)
        label(
          r.name,
          [0, 1].map(i => r.outline.reduce((a, p) => a + p[i], 0) / r.outline.length),
          '#444',
        );
  }
  g.restore();
}
const inside2 = (P, [x, y]) => {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++)
    if (
      P[i][1] > y !== P[j][1] > y &&
      x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]
    )
      c = !c;
  return c;
};

export class SheetView {
  /** @type {any} */
  dark;
  /** @type {any} */
  ondraw;
  /** @type {any} */
  d;
  /** @type {any} */
  notes;
  /** @type {any} */
  size;
  /** @type {any} */
  file;
  /** @type {any} */
  page;
  /** @type {any} */
  house;
  /** @type {any} */
  turn;
  /** @type {any} */
  overlay;
  /** @type {any} */
  model;
  /** @type {any} */
  sheet;
  /** @type {any} */
  editing;
  constructor(canvas, onChange) {
    this.c = canvas;
    this.on = onChange;
    this.v = null;
    this.tool = null;
    this.pts = [];
    canvas.addEventListener(
      'wheel',
      e => {
        e.preventDefault();
        if (!this.d) return;
        if (e.ctrlKey || (!e.shiftKey && Math.abs(e.deltaY) >= Math.abs(e.deltaX)))
          this.zoom(
            Math.exp(-clampD(e.deltaY) * (e.ctrlKey ? 0.012 : 0.003)),
            e.offsetX,
            e.offsetY,
          );
        else {
          this.v.x += e.deltaX / this.v.k;
          this.v.y += e.deltaY / this.v.k;
          this.settle();
        }
      },
      { passive: false },
    );
  }
  async show(house, file, page = 1, turn = 0) {
    const my = (this.token = {});
    const d = await open(house, file),
      size = await pageSize(d, page, turn);
    if (this.token !== my) return;
    const same =
      this.file === file && this.page === page && this.house === house && this.turn === turn;
    Object.assign(this, { house, file, page, turn, d, size, detail: null });
    if (!same) {
      this.base = null;
      this.pts = [];
      this.fit();
    }
    const s = Math.min(2, 2200 / Math.max(...size)),
      b = await renderRegion(d, page, [0, 0, ...size], s, turn, this.dark);
    if (this.token !== my) return;
    this.base = b;
    this.settle();
  }
  fit() {
    const w = this.c.clientWidth || 1000,
      h = this.c.clientHeight || 700,
      k = Math.min(w / this.size[0], h / this.size[1]) * 0.94;
    this.v = { k, x: this.size[0] / 2 - w / 2 / k, y: this.size[1] / 2 - h / 2 / k };
  }
  zoom(f, x = this.c.clientWidth / 2, y = this.c.clientHeight / 2) {
    const s = this.toSheet(x, y),
      k = Math.max(0.02, Math.min(60, this.v.k * f));
    this.v = { k, x: s[0] - x / k, y: s[1] - y / k };
    this.settle();
  }
  toSheet(x, y) {
    return [this.v.x + x / this.v.k, this.v.y + y / this.v.k];
  }
  region() {
    const a = this.toSheet(0, 0),
      b = this.toSheet(this.c.clientWidth, this.c.clientHeight);
    return [
      Math.max(0, a[0]),
      Math.max(0, a[1]),
      Math.min(this.size[0], b[0]),
      Math.min(this.size[1], b[1]),
    ];
  }
  settle() {
    this.draw();
    this.on();
    clearTimeout(this.t);
    this.t = setTimeout(async () => {
      if (!this.d || this.c.hidden) return;
      const R = this.region(),
        my = this.token,
        k = this.v.k * Math.min(devicePixelRatio, 2);
      if (R[2] - R[0] < 0.1 || R[3] - R[1] < 0.1) return;
      const { d, page, turn } = this,
        c = await renderRegion(d, page, R, k, turn, this.dark);
      if (my === this.token && d === this.d && page === this.page && turn === this.turn) {
        this.detail = { c, R };
        this.draw();
      }
    }, 220);
  }
  draw() {
    const c = this.c,
      dpr = Math.min(devicePixelRatio, 2),
      w = c.clientWidth,
      h = c.clientHeight;
    if (!w || !this.d) return;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const px = p => [(p[0] - this.v.x) * this.v.k, (p[1] - this.v.y) * this.v.k],
      put = (i, R) => {
        const a = px(R),
          b = px(R.slice(2));
        g.drawImage(i, a[0], a[1], b[0] - a[0], b[1] - a[1]);
      };
    g.shadowColor = 'rgba(0,0,0,.18)';
    g.shadowBlur = 18;
    g.fillStyle = this.dark && this.d.dxf ? '#000' : '#fff';
    const a = px([0, 0]),
      b = px(this.size);
    g.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
    g.shadowBlur = 0;
    g.shadowColor = 'transparent';
    if (this.base) put(this.base, [0, 0, ...this.size]);
    if (this.detail) put(this.detail.c, this.detail.R);
    if (this.overlay && this.model && this.sheet?.ptPerFt && this.sheet.origin)
      try {
        drawOverlay(g, px, this.model, this.sheet, this.v.k * this.sheet.ptPerFt > 9);
      } catch {}
    if (this.pts.length) {
      g.strokeStyle = g.fillStyle = '#1769ff';
      g.lineWidth = 2;
      const P = this.pts.map(px);
      g.beginPath();
      P.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...p));
      g.stroke();
      for (const p of P) {
        g.beginPath();
        g.arc(...p, 4.5, 0, 7);
        g.fill();
      }
    }
    this.hits = this.notes?.length ? drawNotes(g, px, this.notes, [w, h], this.editing) : [];
    this.ondraw?.();
  }
}
const clampD = v => Math.max(-120, Math.min(120, v));
