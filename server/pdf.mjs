// Reads exact lines, arcs and text out of a vector PDF page. Sheet units: PDF points from the page's top left corner, y down.
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath, pathToFileURL } from 'url';
import { pdfLines } from '../app/pdf-lines.js';
const lib = path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json')) + '/';
let pdfjs;

// a DXF, read by the page's own reader (app/dxf.js, loaded again when it changes). Same answer as for a PDF, and what only a DXF knows: layers, blocks and dimensions
const dxfCode = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'app/dxf.js');
async function dxfGeometry(file, { page = 1, region, minLength = 0, limit = 400, layers, sheet }) {
  const { Drawing, decode, stem, geometry, turned, remarks, at } = await import(
      `${pathToFileURL(dxfCode)}?v=${fs.statSync(dxfCode).mtimeMs}`
    ),
    dir = path.dirname(file),
    all = fs.readdirSync(dir).filter(f => /\.dxf$/i.test(f) && f !== path.basename(file)),
    D = new Drawing(decode(fs.readFileSync(file)), s => {
      const f = all.find(q => stem(q) === s);
      return f ? decode(fs.readFileSync(path.join(dir, f))) : null;
    });
  if (page < 1 || page > D.pages.length)
    throw Object.assign(new Error(`this drawing has ${D.pages.length} page(s)`), { code: 422 });
  const P = D.pages[page - 1],
    T = turned(P, sheet?.turn),
    G = geometry(D, page),
    k = sheet?.ptPerFt || P.ptPerFt,
    o = sheet?.origin,
    feet = !!(k && o),
    size = (sheet?.turn || 0) % 180 ? [...P.size].reverse() : P.size,
    R = region || [-1e9, -1e9, 1e9, 1e9],
    want = layers?.length
      ? l => layers.some(q => l.toLowerCase().includes(q.toLowerCase()))
      : () => true,
    t = (x, y) => at(T, x, y),
    c = p =>
      feet
        ? [+((p[0] - o[0]) / k).toFixed(4), +((o[1] - p[1]) / k).toFixed(4)]
        : [+p[0].toFixed(2), +p[1].toFixed(2)],
    min = k ? minLength * k : minLength,
    hit = (p, q = p) =>
      Math.max(p[0], q[0]) >= R[0] &&
      Math.min(p[0], q[0]) <= R[2] &&
      Math.max(p[1], q[1]) >= R[1] &&
      Math.min(p[1], q[1]) <= R[3];
  const seg = L => {
      const seen = new Set();
      return L.filter(l => want(l[4]))
        .map(l => ({ p: t(l[0], l[1]), q: t(l[2], l[3]), l: l[4] }))
        .filter(l => hit(l.p, l.q))
        .map(l => ({ ...l, d: Math.hypot(l.q[0] - l.p[0], l.q[1] - l.p[1]) }))
        .filter(l => l.d >= min && l.d > 0.01)
        .sort((a, b) => b.d - a.d)
        .map(l => [...c(l.p), ...c(l.q), l.l])
        .filter(l => {
          const q = [l.slice(0, 2).join(), l.slice(2, 4).join()].sort().join('|') + l[4];
          return !seen.has(q) && seen.add(q);
        });
    },
    lines = seg(G.lines),
    arcs = seg(G.arcs),
    text = G.text.filter(x => want(x.layer) && hit(t(...x.p))),
    blocks = G.blocks.filter(x => want(x.layer) && hit(t(...x.p))),
    dims = G.dims.filter(x => want(x.layer) && hit(t(...x.p), t(...x.q))),
    count = {};
  for (const l of [...lines, ...arcs]) count[l[4]] = (count[l[4]] || 0) + 1;
  const inches = v => {
    const s = Math.round((v / D.F.perFt) * 12 * 16) / 16,
      f = Math.floor(s / 12),
      i = s - f * 12,
      w = Math.floor(i),
      n = Math.round((i - w) * 16),
      g = n ? [16, 8, 4, 2].find(g => n % g === 0) || 1 : 1;
    return `${f}'-${w}${n ? ` ${n / g}/${16 / g}` : ''}"`;
  };
  return {
    pages: D.pages.length,
    pageNames: D.pages.map(p => p.name),
    size,
    units: feet
      ? 'feet in house coordinates (x right, y up)'
      : 'sheet units (x right, y down from the top left)',
    ptPerFt: k || null,
    ...(P.paper
      ? {
          views: G.views.map(v => ({
            region: [...t(v.B[0], v.B[1]), ...t(v.B[2], v.B[3])].map(x => +x.toFixed(1)),
            ptPerFt: +v.ptPerFt.toFixed(4),
          })),
        }
      : { drawingZero: t(P.M[4], P.M[5]).map(v => +v.toFixed(3)) }),
    remarks: remarks(D),
    layers: D.layers.map(
      l => `${l.name}${l.on ? '' : ' (off)'}${count[l.name] ? `: ${count[l.name]}` : ''}`,
    ),
    vector: true,
    lineCount: lines.length,
    lines: lines.slice(0, limit),
    arcCount: arcs.length,
    arcs: arcs.slice(0, limit >> 1),
    textCount: text.length,
    text: text
      .slice(0, limit)
      .map(x => [x.str, ...c(t(...x.p)), x.layer, ...(x.up ? ['vertical'] : [])]),
    blockCount: blocks.length,
    blocks: blocks
      .slice(0, limit)
      .map(b => [
        b.name,
        ...c(t(...b.p)),
        b.turn,
        b.layer,
        ...(b.mirrored ? ['mirrored'] : []),
        ...(b.tags.length ? [Object.fromEntries(b.tags)] : []),
      ]),
    dimensionCount: dims.length,
    dimensions: dims
      .slice(0, limit)
      .map(d => [
        inches(d.value),
        ...c(t(...d.p)),
        ...c(t(...d.q)),
        ...(d.text && d.text !== '<>' ? [`written: ${d.text}`] : []),
      ]),
  };
}
export async function sheetGeometry(
  file,
  { page = 1, region, minLength = 0, limit = 400, layers, sheet },
) {
  if (/\.dxf$/i.test(file))
    return dxfGeometry(file, { page, region, minLength, limit, layers, sheet });
  if (!/\.pdf$/i.test(file))
    throw Object.assign(
      new Error(
        'That is an image, not a PDF or DXF, so there are no exact lines to read. Use view_sheet and read it by eye.',
      ),
      { code: 422 },
    );
  pdfjs ??= await import('pdfjs-dist/legacy/build/pdf.mjs');
  const { OPS } = pdfjs;
  const task = pdfjs.getDocument({
    data: new Uint8Array(fs.readFileSync(file)),
    standardFontDataUrl: lib + 'standard_fonts/',
    cMapUrl: lib + 'cmaps/',
    cMapPacked: true,
    wasmUrl: lib + 'wasm/',
    verbosity: 0,
  });
  try {
    const doc = await task.promise;
    if (page < 1 || page > doc.numPages)
      throw Object.assign(new Error(`this PDF has ${doc.numPages} page(s)`), { code: 422 });
    const pg = await doc.getPage(page),
      vp = pg.getViewport({ scale: 1, rotation: (pg.rotate + (sheet?.turn || 0)) % 360 }),
      { segs, curves } = pdfLines(await pg.getOperatorList(), vp.transform, OPS);
    const k = sheet?.ptPerFt,
      o = sheet?.origin,
      feet = !!(k && o),
      R = region || [0, 0, vp.width, vp.height],
      hit = (/** @type {number[]} */ [x0, y0, x1, y1]) =>
        Math.max(x0, x1) >= R[0] &&
        Math.min(x0, x1) <= R[2] &&
        Math.max(y0, y1) >= R[1] &&
        Math.min(y0, y1) <= R[3];
    const c = (x, y) =>
        feet
          ? [+((x - o[0]) / k).toFixed(3), +((o[1] - y) / k).toFixed(3)]
          : [+x.toFixed(1), +y.toFixed(1)],
      min = k ? minLength * k : minLength,
      len = s => Math.hypot(s[2] - s[0], s[3] - s[1]);
    const seen = new Set(),
      lines = segs
        .filter(s => hit(s) && len(s) >= min)
        .sort((a, b) => len(b) - len(a))
        .map(s => [...c(s[0], s[1]), ...c(s[2], s[3]), s[4] === 'fill' ? 'fill' : +s[4].toFixed(2)])
        .filter(s => {
          const q = [s.slice(0, 2).join(), s.slice(2, 4).join()].sort().join('|');
          return !seen.has(q) && seen.add(q);
        });
    const text = (await pg.getTextContent()).items
      .filter(t => t.str?.trim())
      .map(t => {
        const [x, y] = [
          vp.transform[0] * t.transform[4] + vp.transform[2] * t.transform[5] + vp.transform[4],
          vp.transform[1] * t.transform[4] + vp.transform[3] * t.transform[5] + vp.transform[5],
        ];
        return {
          str: t.str.trim(),
          p: [x, y],
          up: Math.abs(t.transform[1]) > Math.abs(t.transform[0]),
        };
      })
      .filter(t => hit([...t.p, ...t.p]));
    const run = P =>
        P.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - P[i][0], q[1] - P[i][1]), 0),
      arcs = curves
        .map(c => ({ L: run(c.pts), ends: [...c.pts[0], ...c.pts.at(-1)] }))
        .filter(a => hit(a.ends) && a.L >= min)
        .sort((a, b) => b.L - a.L)
        .map(a => a.ends);
    return {
      pages: doc.numPages,
      size: [vp.width, vp.height],
      units: feet
        ? 'feet in house coordinates (x right, y up)'
        : 'sheet points (x right, y down from the top left)',
      vector: segs.length > 20,
      lineCount: lines.length,
      lines: lines.slice(0, limit),
      arcCount: arcs.length,
      arcs: arcs.slice(0, limit >> 1).map(s => [...c(s[0], s[1]), ...c(s[2], s[3])]),
      textCount: text.length,
      text: text.slice(0, limit).map(t => [t.str, ...c(...t.p), ...(t.up ? ['vertical'] : [])]),
    };
  } finally {
    await task.destroy();
  }
}
