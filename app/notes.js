// Notes pinned to a spot on a sheet: an arrow whose head sits at `at` (sheet units) and a label `off` screen pixels away,
// so labels stay the same size and distance at any zoom.
const FONT = '13px system-ui, sans-serif',
  LH = 18,
  WRAP = 210,
  PAD = 8,
  INK = '#c2410c';
function wrap(g, text) {
  const out = [];
  for (const para of text.split('\n')) {
    let l = '';
    for (let w of para.split(' ')) {
      while (g.measureText(w).width > WRAP) {
        let n = w.length;
        while (n > 1 && g.measureText(w.slice(0, n)).width > WRAP) n--;
        if (l) {
          out.push(l);
          l = '';
        }
        out.push(w.slice(0, n));
        w = w.slice(n);
      }
      const t = l ? `${l} ${w}` : w;
      if (g.measureText(t).width > WRAP) {
        out.push(l);
        l = w;
      } else l = t;
    }
    out.push(l);
  }
  return out;
}
function arrow(g, from, to, k = 1) {
  const a = Math.atan2(to[1] - from[1], to[0] - from[0]),
    h = 12 * k,
    base = [to[0] - Math.cos(a) * h * 0.8, to[1] - Math.sin(a) * h * 0.8];
  for (const [c, w] of /** @type {[string, number][]} */ ([
    ['rgba(255,255,255,.9)', 5 * k],
    [INK, 2 * k],
  ])) {
    g.strokeStyle = g.fillStyle = c;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(...from);
    g.lineTo(...base);
    g.stroke();
    g.beginPath();
    g.moveTo(...to);
    for (const s of [0.42, -0.42])
      g.lineTo(to[0] - Math.cos(a + s) * h, to[1] - Math.sin(a + s) * h);
    g.closePath();
    if (w > 3) {
      g.lineWidth = 3 * k;
      g.stroke();
    }
    g.fill();
  }
}

// for the person: full labels. Returns where everything landed, for clicking and dragging
export function drawNotes(g, px, notes, [w, h], editing) {
  g.save();
  g.font = FONT;
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  const hits = [];
  for (const n of notes) {
    const tip = px(n.at),
      lines = wrap(g, n.text || ' '),
      bw = Math.max(30, ...lines.map(l => g.measureText(l).width)) + PAD * 2,
      bh = lines.length * LH + PAD * 2 - 4;
    let x = tip[0] + n.off[0],
      y = tip[1] + n.off[1];
    const seen = tip[0] >= 0 && tip[1] >= 0 && tip[0] <= w && tip[1] <= h;
    if (seen) {
      x = Math.max(4, Math.min(w - bw - 4, x));
      y = Math.max(4, Math.min(h - bh - 4, y));
    } // keep the label on screen while its spot is
    arrow(
      g,
      [Math.max(x, Math.min(x + bw, tip[0])), Math.max(y, Math.min(y + bh, tip[1]))].map((v, i) =>
        tip[0] > x && tip[0] < x + bw && tip[1] > y && tip[1] < y + bh
          ? [x + bw / 2, y + bh / 2][i]
          : v,
      ),
      tip,
    );
    hits.push({ n, tip, x, y, w: bw, h: bh });
    if (n.id === editing) continue;
    g.fillStyle = '#fffbeb';
    g.strokeStyle = INK;
    g.lineWidth = 1.5;
    g.beginPath();
    g.roundRect(x, y, bw, bh, 6);
    g.fill();
    g.stroke();
    g.fillStyle = '#23272b';
    lines.forEach((l, i) => g.fillText(l, x + PAD, y + PAD - 2 + LH * (i + 0.5)));
  }
  g.restore();
  return hits;
}
// for Claude: small numbered arrows that hide little of the drawing; the words go along as text
export function drawPins(g, px, notes, [w, h]) {
  g.save();
  g.font = '700 15px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  notes.forEach((n, i) => {
    const t = px(n.at);
    if (t[0] < 0 || t[1] < 0 || t[0] > w || t[1] > h) return;
    const c = [t[0] + (t[0] > w - 50 ? -34 : 34), t[1] + (t[1] < 50 ? 34 : -34)];
    arrow(g, c, t, 1.1);
    g.fillStyle = INK;
    g.strokeStyle = '#fff';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(...c, 13, 0, 7);
    g.fill();
    g.stroke();
    g.fillStyle = '#fff';
    g.fillText(i + 1, ...c);
  });
  g.restore();
}
export const hitNote = (hits, x, y) => {
  for (const h of [...(hits || [])].reverse()) {
    if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return { h, part: 'label' };
    if (Math.hypot(x - h.tip[0], y - h.tip[1]) < 11) return { h, part: 'tip' };
  }
  return null;
};
