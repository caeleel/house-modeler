// Reads exact lines, arcs and text out of a vector PDF page. Sheet units: PDF points from the page's top left corner, y down.
import fs from 'fs'; import path from 'path'; import { createRequire } from 'module';
const lib = path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json')) + '/'; let pdfjs;
const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];

export async function sheetGeometry(file, { page = 1, region, minLength = 0, limit = 400, sheet }) {
  if (!/\.pdf$/i.test(file)) throw Object.assign(new Error('That is an image, not a PDF, so there are no exact lines to read. Use view_sheet and read it by eye.'), { code: 422 });
  pdfjs ??= await import('pdfjs-dist/legacy/build/pdf.mjs'); const { OPS } = pdfjs;
  const task = pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), standardFontDataUrl: lib + 'standard_fonts/', cMapUrl: lib + 'cmaps/', cMapPacked: true, wasmUrl: lib + 'wasm/', verbosity: 0 });
  try {
    const doc = await task.promise; if (page < 1 || page > doc.numPages) throw Object.assign(new Error(`this PDF has ${doc.numPages} page(s)`), { code: 422 });
    const pg = await doc.getPage(page), vp = pg.getViewport({ scale: 1, rotation: (pg.rotate + (sheet?.turn || 0)) % 360 }), ops = await pg.getOperatorList(), segs = [], curves = [], stack = []; let m = vp.transform, w = 1;
    const at = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]], PAINT = new Map([[OPS.stroke, 's'], [OPS.closeStroke, 's'], [OPS.fill, 'f'], [OPS.eoFill, 'f'], [OPS.fillStroke, 'f'], [OPS.eoFillStroke, 'f'], [OPS.closeFillStroke, 'f'], [OPS.closeEOFillStroke, 'f']]);
    ops.fnArray.forEach((fn, i) => {
      const a = ops.argsArray[i];
      if (fn === OPS.save) stack.push([m, w]); else if (fn === OPS.restore) { if (stack.length) [m, w] = stack.pop(); } else if (fn === OPS.transform) m = mul(m, a); else if (fn === OPS.setLineWidth) w = a[0];
      else if (fn === OPS.paintFormXObjectBegin) { stack.push([m, w]); if (a?.[0]) m = mul(m, a[0]); } else if (fn === OPS.paintFormXObjectEnd) { if (stack.length) [m, w] = stack.pop(); }
      else if (fn === OPS.constructPath) {
        const kind = PAINT.get(a[0]), d = a[1]?.[0]; if (!kind || !d) return; let p = null, st = null; const lw = w * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])), curve = (q, r) => { const l = curves.at(-1); if (l?.path === i && Math.hypot(l.pts.at(-1)[0] - q[0], l.pts.at(-1)[1] - q[1]) < .05) l.pts.push(r); else curves.push({ path: i, pts: [q, r] }); }, line = (q, r) => { if (Math.hypot(r[0] - q[0], r[1] - q[1]) > .05) segs.push([...q, ...r, kind === 'f' ? 'fill' : lw]); };
        for (let k = 0; k < d.length;) { const op = d[k++];
          if (op === 0) st = p = at(d[k++], d[k++]); else if (op === 1) { const q = at(d[k++], d[k++]); if (p) line(p, q); p = q; } else if (op === 2) { const q = at(d[k + 4], d[k + 5]); if (p) curve(p, q); p = q; k += 6; } else if (op === 3) { const q = at(d[k + 2], d[k + 3]); if (p) curve(p, q); p = q; k += 4; } else if (op === 4) { if (p && st) line(p, st); p = st; } else break; }
      }
    });
    const k = sheet?.ptPerFt, o = sheet?.origin, feet = !!(k && o), R = region || [0, 0, vp.width, vp.height], hit = ([x0, y0, x1, y1]) => Math.max(x0, x1) >= R[0] && Math.min(x0, x1) <= R[2] && Math.max(y0, y1) >= R[1] && Math.min(y0, y1) <= R[3];
    const c = (x, y) => feet ? [+((x - o[0]) / k).toFixed(3), +((o[1] - y) / k).toFixed(3)] : [+x.toFixed(1), +y.toFixed(1)], min = k ? minLength * k : minLength, len = s => Math.hypot(s[2] - s[0], s[3] - s[1]);
    const seen = new Set(), lines = segs.filter(s => hit(s) && len(s) >= min).sort((a, b) => len(b) - len(a)).map(s => [...c(s[0], s[1]), ...c(s[2], s[3]), s[4] === 'fill' ? 'fill' : +s[4].toFixed(2)]).filter(s => { const q = [s.slice(0, 2).join(), s.slice(2, 4).join()].sort().join('|'); return !seen.has(q) && seen.add(q); });
    const text = (await pg.getTextContent()).items.filter(t => t.str?.trim()).map(t => { const [x, y] = [vp.transform[0] * t.transform[4] + vp.transform[2] * t.transform[5] + vp.transform[4], vp.transform[1] * t.transform[4] + vp.transform[3] * t.transform[5] + vp.transform[5]]; return { str: t.str.trim(), p: [x, y], up: Math.abs(t.transform[1]) > Math.abs(t.transform[0]) }; }).filter(t => hit([...t.p, ...t.p]));
    const run = P => P.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - P[i][0], q[1] - P[i][1]), 0), arcs = curves.map(c => ({ L: run(c.pts), ends: [...c.pts[0], ...c.pts.at(-1)] })).filter(a => hit(a.ends) && a.L >= min).sort((a, b) => b.L - a.L).map(a => a.ends);
    return { pages: doc.numPages, size: [vp.width, vp.height], units: feet ? 'feet in house coordinates (x right, y up)' : 'sheet points (x right, y down from the top left)', vector: segs.length > 20, lineCount: lines.length, lines: lines.slice(0, limit), arcCount: arcs.length, arcs: arcs.slice(0, limit >> 1).map(s => [...c(s[0], s[1]), ...c(s[2], s[3])]), textCount: text.length, text: text.slice(0, limit).map(t => [t.str, ...c(...t.p), ...(t.up ? ['vertical'] : [])]) };
  } finally { await task.destroy(); }
}
