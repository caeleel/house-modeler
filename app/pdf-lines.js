// The lines and curves of a PDF page, from the list of what it draws: segs [x0, y0, x1, y1, line width or 'fill'], curves { path, pts }, in sheet units. For the page (the ruler) and the server (sheet_geometry).
const mul = (a, b) => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];
export function pdfLines(ops, m, OPS) {
  const segs = [],
    curves = [],
    stack = [];
  let w = 1;
  const at = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]],
    PAINT = new Map([
      [OPS.stroke, 's'],
      [OPS.closeStroke, 's'],
      [OPS.fill, 'f'],
      [OPS.eoFill, 'f'],
      [OPS.fillStroke, 'f'],
      [OPS.eoFillStroke, 'f'],
      [OPS.closeFillStroke, 'f'],
      [OPS.closeEOFillStroke, 'f'],
    ]);
  ops.fnArray.forEach((fn, i) => {
    const a = ops.argsArray[i];
    if (fn === OPS.save) stack.push([m, w]);
    else if (fn === OPS.restore) {
      if (stack.length) [m, w] = stack.pop();
    } else if (fn === OPS.transform) m = mul(m, a);
    else if (fn === OPS.setLineWidth) w = a[0];
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push([m, w]);
      if (a?.[0]) m = mul(m, a[0]);
    } else if (fn === OPS.paintFormXObjectEnd) {
      if (stack.length) [m, w] = stack.pop();
    } else if (fn === OPS.constructPath) {
      const kind = PAINT.get(a[0]),
        d = a[1]?.[0];
      if (!kind || !d) return;
      let p = null,
        st = null;
      const lw = w * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])),
        curve = (q, r) => {
          const l = curves.at(-1);
          if (l?.path === i && Math.hypot(l.pts.at(-1)[0] - q[0], l.pts.at(-1)[1] - q[1]) < 0.05)
            l.pts.push(r);
          else curves.push({ path: i, pts: [q, r] });
        },
        line = (q, r) => {
          if (Math.hypot(r[0] - q[0], r[1] - q[1]) > 0.05)
            segs.push([...q, ...r, kind === 'f' ? 'fill' : lw]);
        };
      for (let k = 0; k < d.length;) {
        const op = d[k++];
        if (op === 0) st = p = at(d[k++], d[k++]);
        else if (op === 1) {
          const q = at(d[k++], d[k++]);
          if (p) line(p, q);
          p = q;
        } else if (op === 2) {
          const q = at(d[k + 4], d[k + 5]);
          if (p) curve(p, q);
          p = q;
          k += 6;
        } else if (op === 3) {
          const q = at(d[k + 2], d[k + 3]);
          if (p) curve(p, q);
          p = q;
          k += 4;
        } else if (op === 4) {
          if (p && st) line(p, st);
          p = st;
        } else break;
      }
    }
  });
  return { segs, curves };
}
