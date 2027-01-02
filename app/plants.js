// How trees look: pictures of leaf sprays drawn here on small canvases, and a material that lets sun through the leaves.
// Plants have no light grid. Their soft light is the open sky and ground, dimmed by how deep in the crown a point is (`tone.a`, from kit/trees.js).
import * as THREE from 'three';
const N = 512,
  made = new Map();
function picture(kind) {
  if (made.has(kind)) return made.get(kind);
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d', { willReadFrequently: true });
  let s = 11;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647,
    grey = v => `rgb(${v | 0},${v | 0},${v | 0})`;
  g.translate(0, N);
  g.scale(N, -N);
  g.lineCap = 'round';
  const twig = (a, b, w) => {
    g.strokeStyle = grey(95);
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(.../** @type {Vec2} */ (a));
    g.quadraticCurveTo((a[0] + b[0]) / 2 + 0.02, (a[1] + b[1]) / 2, .../** @type {Vec2} */ (b));
    g.stroke();
  };
  const leaf = (x, y, a, l, w, v) => {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    const q = g.createLinearGradient(-w, 0, w, 0);
    q.addColorStop(0, grey(v * 0.86));
    q.addColorStop(0.5, grey(v));
    q.addColorStop(0.51, grey(v * 1.12));
    q.addColorStop(1, grey(v * 0.98));
    g.fillStyle = q;
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(-w * 1.25, l * 0.3, -w, l * 0.75, 0, l);
    g.bezierCurveTo(w, l * 0.75, w * 1.25, l * 0.3, 0, 0);
    g.fill();
    g.strokeStyle = grey(Math.min(255, v * 1.25));
    g.lineWidth = 0.005;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, l * 0.9);
    g.stroke();
    g.restore();
  };
  if (kind === 'broad') {
    twig([0.5, 0], [0.5, 0.72], 0.014);
    for (let i = 0; i < 15; i++) {
      const t = i / 14,
        d = i % 2 ? 1 : -1;
      leaf(
        0.5,
        0.06 + t * 0.64,
        d * (1.35 - t * 1.15) + (r() - 0.5) * 0.3,
        0.27 + r() * 0.09,
        0.052 + r() * 0.016,
        165 + r() * 60,
      );
    }
  }
  if (kind === 'small') {
    for (let k = 0; k < 5; k++) {
      const a = (k - 2) * 0.4,
        b = [0.5 - Math.sin(a) * 0.8 * 0.75, 0.06 + Math.cos(a) * 0.75];
      twig([0.5, 0.02], b, 0.01);
      for (let i = 0; i < 13; i++) {
        const t = 0.2 + (i / 13) * 0.8,
          d = i % 2 ? 1 : -1;
        leaf(
          0.5 + (b[0] - 0.5) * t,
          0.02 + (b[1] - 0.02) * t,
          a + d * (1.1 - t * 0.5) + (r() - 0.5) * 0.5,
          0.1 + r() * 0.045,
          0.032 + r() * 0.012,
          160 + r() * 70,
        );
      }
    }
  }
  if (kind === 'oval')
    for (const [e, l, n] of [
      [-0.62, 0.74, 9],
      [0.58, 0.8, 10],
      [-0.02, 0.95, 13],
    ]) {
      const b = [0.5 - Math.sin(e) * l, 0.01 + Math.cos(e) * l * 0.9];
      twig([0.5, 0], b, 0.011);
      for (let i = 0; i < n; i++) {
        const t = 0.22 + (i / (n - 1)) * 0.76,
          d = i % 2 ? 1 : -1;
        leaf(
          0.5 + (b[0] - 0.5) * t,
          b[1] * t,
          e + d * (1 - t * 0.55) + (r() - 0.5) * 0.5,
          0.125 + r() * 0.035,
          0.04 + r() * 0.01,
          150 + r() * 85,
        );
      }
    } // manzanita: small stiff ovals held upright along a few separate twigs
  if (kind === 'lace') {
    twig([0.5, 0], [0.5, 0.6], 0.008);
    for (const [x, y, a, l] of [
      [0.5, 0.55, 0, 0.42],
      [0.47, 0.4, 0.75, 0.38],
      [0.53, 0.36, -0.8, 0.38],
      [0.48, 0.2, 1.25, 0.36],
      [0.52, 0.16, -1.3, 0.36],
    ]) {
      const px = x - Math.sin(a) * 0.07,
        py = y + Math.cos(a) * 0.07;
      twig([x, y], [px, py], 0.006);
      const v = 160 + r() * 60;
      for (let k = -3; k <= 3; k++) {
        const b = a + k * 0.42,
          m = l * (1 - Math.abs(k) * 0.13);
        leaf(px, py, b, m, 0.017, v + r() * 20);
        for (let j = 1; j < 5; j++)
          for (const d of [-1, 1])
            leaf(
              px - Math.sin(b) * m * j * 0.19,
              py + Math.cos(b) * m * j * 0.19,
              b + d * 0.55,
              m * 0.22,
              0.008,
              v,
            );
      }
    }
  }
  if (kind === 'needle') {
    twig([0.5, 0], [0.5, 0.5], 0.03);
    for (let i = 0; i < 210; i++) {
      const t = r(),
        a = (r() - 0.5) * 2.5 * (1.1 - t * 0.4),
        y = 0.04 + t * 0.44,
        l = 0.34 + r() * 0.16;
      g.strokeStyle = grey(120 + r() * 120);
      g.lineWidth = 0.0085;
      g.beginPath();
      g.moveTo(0.5, y);
      g.quadraticCurveTo(
        0.5 - Math.sin(a) * l * 0.5,
        y + Math.cos(a) * l * 0.5,
        0.5 - Math.sin(a * 1.05) * l,
        y + Math.cos(a * 1.05) * l * 0.98,
      );
      g.stroke();
    }
  }
  if (kind === 'long') {
    twig([0.5, 0], [0.5, 0.6], 0.014);
    for (let i = 0; i < 34; i++) {
      const t = i / 33,
        d = i % 2 ? 1 : -1;
      leaf(
        0.5,
        0.04 + t * 0.54,
        d * (1.35 - t * 1.2) + (r() - 0.5) * 0.4,
        0.36 + r() * 0.1,
        0.016 + r() * 0.006,
        150 + r() * 80,
      );
    }
  }
  if (kind === 'hanging')
    for (let k = 0; k < 4; k++) {
      const a = (k - 1.5) * 0.3 + (r() - 0.5) * 0.15,
        b = [0.5 - Math.sin(a) * 0.95, 0.02 + Math.cos(a) * (0.78 + r() * 0.16)];
      twig([0.5, 0], b, 0.007);
      for (let i = 0; i < 12; i++) {
        const t = 0.16 + (i / 12) * 0.84,
          d = i % 2 ? 1 : -1;
        leaf(
          0.5 + (b[0] - 0.5) * t,
          b[1] * t,
          a + d * (1 - t * 0.5) + (r() - 0.5) * 0.8,
          0.085 + r() * 0.03,
          0.034 + r() * 0.012,
          150 + r() * 85,
        );
      }
    }
  // whole leaves, growing up from the middle of the lower edge
  if (kind === 'blades')
    for (let i = 0; i < 17; i++) {
      const x = 0.1 + (i / 16) * 0.8,
        l = 0.8 + r() * 0.19;
      g.fillStyle = grey(140 + r() * 100);
      const a = 0.5 + (x - 0.5) * 0.35,
        w = 0.011 + r() * 0.007;
      g.beginPath();
      g.moveTo(a - w, 0);
      g.quadraticCurveTo(a - w + (x - a) * 0.3, l * 0.5, x + (r() - 0.5) * 0.08, l);
      g.quadraticCurveTo(a + w + (x - a) * 0.3, l * 0.5, a + w, 0);
      g.fill();
    }
  if (kind === 'frond') {
    twig([0.5, 0], [0.5, 0.97], 0.016);
    for (let i = 0; i < 24; i++) {
      const t = i / 23,
        y = 0.1 + t * 0.84,
        l = 0.47 * Math.sin(Math.PI * Math.min(1, 0.28 + t * 0.68)) ** 0.8,
        v = 165 + r() * 60;
      for (const d of [-1, 1]) {
        const a = d * (1.32 - t * 0.35);
        leaf(0.5, y, a, l, 0.009, v);
        for (let k = 1; k < 9; k++)
          for (const e of [-1, 1])
            leaf(
              0.5 - (Math.sin(a) * l * k) / 9,
              y + (Math.cos(a) * l * k) / 9,
              a + e * 1.15,
              0.034 * (1.15 - k / 10),
              0.009,
              v,
            );
      }
    }
  }
  if (kind === 'plume') {
    for (let i = 0; i < 620; i++) {
      const t = r(),
        w = 0.34 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.86)) ** 0.6,
        d = r() < 0.5 ? -1 : 1,
        y = t * 0.93,
        a = d * (0.95 + r() * 0.4),
        l = w * (0.75 + r() * 0.5);
      g.strokeStyle = grey(120 + r() * 120);
      g.lineWidth = 0.009;
      g.beginPath();
      g.moveTo(0.5, y);
      g.lineTo(0.5 - Math.sin(a) * l, y + Math.cos(a) * l * 0.8);
      g.stroke();
    }
    twig([0.5, 0], [0.5, 0.95], 0.02);
  }
  if (kind === 'toothed') {
    twig([0.5, 0], [0.5, 0.8], 0.022);
    const lobe = (x, y, a, l, w, v) => {
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.fillStyle = grey(v);
      g.beginPath();
      g.moveTo(0, 0);
      const n = 7;
      for (let i = 0; i <= n; i++) {
        const t = i / n,
          q = w * Math.sin(Math.PI * (0.12 + t * 0.82));
        g.lineTo(-q * 1.25, l * (t + 0.07));
        g.lineTo(-q * 0.8, l * (t + 0.08));
      }
      g.lineTo(0, l * 1.12);
      for (let i = n; i >= 0; i--) {
        const t = i / n,
          q = w * Math.sin(Math.PI * (0.12 + t * 0.82));
        g.lineTo(q * 0.8, l * (t + 0.08));
        g.lineTo(q * 1.25, l * (t + 0.07));
      }
      g.fill();
      g.strokeStyle = grey(Math.min(255, v * 1.3));
      g.lineWidth = 0.008;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, l);
      g.stroke();
      g.restore();
    };
    for (let i = 0; i < 5; i++)
      for (const d of [-1, 1])
        lobe(
          0.5,
          0.16 + i * 0.145,
          d * (1.12 - i * 0.1),
          0.36 - Math.abs(i - 2) * 0.025,
          0.062,
          160 + r() * 60,
        );
    lobe(0.5, 0.74, 0, 0.22, 0.06, 200);
  }
  if (kind === 'petal') {
    const q = g.createLinearGradient(0, 0, 0, 1);
    q.addColorStop(0, grey(235));
    q.addColorStop(0.6, grey(190));
    q.addColorStop(1, grey(160));
    g.fillStyle = q;
    g.beginPath();
    g.moveTo(0.4, 0);
    g.bezierCurveTo(0.3, 0.4, 0.02, 0.6, 0.12, 0.86);
    g.quadraticCurveTo(0.3, 1, 0.5, 0.995);
    g.quadraticCurveTo(0.7, 1, 0.88, 0.86);
    g.bezierCurveTo(0.98, 0.6, 0.7, 0.4, 0.6, 0);
    g.fill();
    g.strokeStyle = grey(225);
    g.lineWidth = 0.02;
    g.beginPath();
    g.moveTo(0.5, 0);
    g.lineTo(0.5, 0.9);
    g.stroke();
  }
  if (kind === 'agave') {
    const q = g.createLinearGradient(0.2, 0, 0.8, 0);
    q.addColorStop(0, grey(250));
    q.addColorStop(0.16, grey(235));
    q.addColorStop(0.24, grey(165));
    q.addColorStop(0.5, grey(200));
    q.addColorStop(0.76, grey(165));
    q.addColorStop(0.84, grey(235));
    q.addColorStop(1, grey(250));
    g.fillStyle = q;
    g.beginPath();
    g.moveTo(0.24, 0);
    g.bezierCurveTo(0.1, 0.3, 0.22, 0.62, 0.5, 1);
    g.bezierCurveTo(0.78, 0.62, 0.9, 0.3, 0.76, 0);
    g.fill();
  } // a stiff pointed blade, paler along its edges
  if (kind === 'sword') {
    twig([0.5, 0], [0.5, 0.97], 0.022);
    for (let i = 0; i < 40; i++) {
      const t = i / 39,
        y = 0.07 + t * 0.88,
        l = 0.46 * Math.min(1, 0.6 + t * 2) * (1 - t ** 2.4 * 0.93);
      for (const d of [-1, 1])
        leaf(0.5, y, d * (1.45 - t * 0.5), l, 0.013 + 0.004 * (1 - t), 160 + r() * 70);
    }
  } // western sword fern: plain narrow leaflets
  if (kind === 'strap')
    for (let i = 0; i < 4; i++) {
      const x = 0.2 + i * 0.2,
        a = 0.5 + (x - 0.5) * 0.5,
        l = [0.8, 0.99, 0.92, 0.72][i],
        v = 160 + r() * 70,
        q = g.createLinearGradient(a - 0.07, 0, a + 0.07, 0);
      q.addColorStop(0, grey(v * 0.8));
      q.addColorStop(0.5, grey(v * 1.1));
      q.addColorStop(1, grey(v * 0.9));
      g.fillStyle = q;
      g.beginPath();
      g.moveTo(a - 0.055, 0);
      g.quadraticCurveTo(a - 0.06 + (x - a) * 0.3, l * 0.6, x, l);
      g.quadraticCurveTo(a + 0.06 + (x - a) * 0.3, l * 0.6, a + 0.055, 0);
      g.fill();
    }
  if (kind === 'lobed') {
    twig([0.5, 0], [0.5, 0.56], 0.022);
    const n = 7;
    for (let k = 0; k < n; k++) {
      const a = (k - 3) * 0.72;
      leaf(0.5, 0.6, a, k === 3 ? 0.37 : 0.34 - Math.abs(k - 3) * 0.012, 0.15, 170 + r() * 25);
    }
    for (let k = 0; k < n; k++) {
      const a = (k - 3) * 0.72;
      g.strokeStyle = grey(235);
      g.lineWidth = 0.007;
      g.beginPath();
      g.moveTo(0.5, 0.6);
      g.lineTo(0.5 - Math.sin(a) * 0.28, 0.6 + Math.cos(a) * 0.28);
      g.stroke();
    }
  } // a round lobed leaf on its stalk
  if (kind === 'hand') {
    // fatsia: nine long fingers with wavy edges, cut deep, around the end of the stalk; pale ribs
    /** @type {Vec2} */
    const hub = [0.5, 0.34],
      F = [];
    for (let k = -4; k <= 4; k++)
      F.push([
        k * 0.6 + (r() - 0.5) * 0.05,
        [0.65, 0.6, 0.52, 0.43, 0.33][Math.abs(k)],
        [0.092, 0.09, 0.082, 0.07, 0.056][Math.abs(k)],
        150 + r() * 26,
      ]);
    g.strokeStyle = grey(225);
    g.lineWidth = 0.02;
    g.beginPath();
    g.moveTo(0.5, 0);
    g.lineTo(...hub);
    g.stroke();
    g.fillStyle = grey(158);
    g.beginPath();
    for (let i = 0; i <= 40; i++) {
      const a = -2.5 + (i / 40) * 5;
      g.lineTo(
        hub[0] - Math.sin(a) * 0.2 * (1 - Math.abs(a) * 0.1),
        hub[1] + Math.cos(a) * 0.2 * (1 - Math.abs(a) * 0.1),
      );
    }
    g.lineTo(...hub);
    g.fill();
    for (const [a, l, w, v] of F) {
      g.save();
      g.translate(...hub);
      g.rotate(a);
      for (const d of [-1, 1]) {
        g.fillStyle = grey(v * (d > 0 ? 1.08 : 0.92));
        g.beginPath();
        g.moveTo(0, 0);
        for (let i = 0; i <= 26; i++) {
          const t = i / 26,
            q =
              (t < 0.62
                ? 0.55 + 0.45 * Math.sin((t / 0.62 - 0.5) * Math.PI)
                : Math.cos((((t - 0.62) / 0.38) * Math.PI) / 2) ** 0.8) * Math.min(1, t * 6 + 0.2);
          g.lineTo(d * w * q * (1 + 0.1 * Math.sin(t * 24 + a * 5)), l * t);
        }
        g.lineTo(0, 0);
        g.fill();
      }
      g.strokeStyle = grey(238);
      g.lineWidth = 0.0075;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, l * 0.93);
      g.stroke();
      g.strokeStyle = grey(192);
      g.lineWidth = 0.003;
      for (let i = 2; i < 9; i++)
        for (const d of [-1, 1]) {
          g.beginPath();
          g.moveTo(0, l * i * 0.1);
          g.lineTo(d * w * 0.75, l * (i * 0.1 + 0.1));
          g.stroke();
        }
      g.restore();
    }
  }
  if (kind === 'palm') {
    // vine maple: pairs of round leaves with short points around the edge, on long stalks along a fine twig
    twig([0.5, 0], [0.5, 0.74], 0.009);
    for (const [y, d, l, L] of [
      [0.12, -1, 0.2, 0.21],
      [0.16, 1, 0.17, 0.2],
      [0.4, 1, 0.19, 0.2],
      [0.45, -1, 0.17, 0.21],
      [0.68, -1, 0.1, 0.17],
      [0.72, 1, 0.12, 0.18],
      [0.74, 0, 0.07, 0.19],
    ]) {
      const a = d * (1.15 - y * 0.5) + (r() - 0.5) * 0.2,
        hx = 0.5 - Math.sin(a) * l,
        hy = y + Math.cos(a) * l * 0.8,
        v = 165 + r() * 55;
      twig([0.5, y], [hx, hy], 0.006);
      g.save();
      g.translate(hx, hy);
      g.rotate(a);
      const n = 9,
        at = t => {
          const k = ((t + 1) / 2) * (n - 1),
            i = Math.round(k),
            m = Math.abs(k - i) * 2,
            e = 1 - Math.abs(i - 4) * 0.085;
          return L * e * (1 - 0.36 * m ** 0.75) * (1 + 0.035 * Math.sin(t * 95));
        };
      g.fillStyle = grey(v);
      g.beginPath();
      g.moveTo(0, 0);
      for (let i = 0; i <= 150; i++) {
        const t = i / 75 - 1,
          q = t * 2.5,
          m = at(t);
        g.lineTo(-Math.sin(q) * m, Math.cos(q) * m);
      }
      g.fill();
      g.strokeStyle = grey(Math.min(255, v * 1.22));
      g.lineWidth = 0.0035;
      for (let k = 0; k < n; k++) {
        const q = (k / 4 - 1) * 2.5,
          m = L * 0.82 * (1 - Math.abs(k - 4) * 0.085);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(-Math.sin(q) * m, Math.cos(q) * m);
        g.stroke();
      }
      g.restore();
    }
  }
  if (kind === 'puff')
    for (let i = 0; i < 260; i++) {
      const y = r(),
        w = 0.24 * Math.sin(Math.PI * Math.min(1, 0.12 + y * 0.85)) ** 0.7,
        x = 0.5 + (r() - 0.5) * 2 * w;
      g.fillStyle = grey(130 + r() * 120);
      g.beginPath();
      g.arc(x, 0.06 + y * 0.88, 0.012 + r() * 0.014, 0, 7);
      g.fill();
    } // a loose cone of tiny flowers, as on a ceanothus
  if (kind === 'daisy')
    for (let i = 0; i < 30; i++)
      leaf(0.5, 0.5, i * 0.2094 + (r() - 0.5) * 0.08, 0.4 + r() * 0.08, 0.034, 200 + r() * 50);
  if (kind === 'button') {
    g.fillStyle = grey(215);
    g.beginPath();
    g.arc(0.5, 0.5, 0.47, 0, 7);
    g.fill();
    for (let i = 0; i < 150; i++) {
      const a = i * 2.39996,
        q = Math.sqrt(i / 150) * 0.44;
      g.fillStyle = grey(150 + r() * 100);
      g.beginPath();
      g.arc(0.5 + Math.cos(a) * q, 0.5 + Math.sin(a) * q, 0.025, 0, 7);
      g.fill();
    }
  }
  if (kind === 'flower')
    for (let i = 0; i < 5; i++) {
      const a = i * 1.2566;
      leaf(0.5, 0.5, a, 0.44, 0.17, 225 + (i % 2) * 20);
    }
  // the empty parts get the average leaf colour, so no dark rims show from far away
  const d = g.getImageData(0, 0, N, N).data,
    o = new Uint8Array(d.length);
  let sum = 0,
    w = 0;
  for (let i = 0; i < d.length; i += 4) {
    sum += (d[i] / 255) ** 2.2 * d[i + 3];
    w += d[i + 3];
  }
  const avg = sum / w,
    a8 = Math.round(avg ** (1 / 2.2) * 255);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4,
        j = ((N - 1 - y) * N + x) * 4;
      for (let k = 0; k < 3; k++) o[j + k] = d[i + 3] > 40 ? d[i + k] : a8;
      o[j + 3] = d[i + 3];
    }
  const t = new THREE.DataTexture(o, N, N);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  const q = { t, avg };
  made.set(kind, q);
  return q;
}
export const mark = { value: 0 }; // 2 for the painted plants (foliage.js), where lawns say so too; 1 while the pencil view takes its picture: leaves and bark then say so in its alpha (pencil.js), and so do lampshades (`lit` in scene.js)
export function plantMaterial(m, light, white, WB) {
  const pic = m.leaf && picture(m.leaf),
    o = new THREE.MeshStandardMaterial({
      color: m.color,
      roughness: m.rough ?? 0.7,
      side: m.leaf ? THREE.DoubleSide : THREE.FrontSide,
    });
  if (pic) {
    o.map = pic.t;
    o.color.multiplyScalar(1 / pic.avg);
    o.alphaTest = 0.5;
    o.alphaToCoverage = true;
  }
  o.shadowSide = THREE.DoubleSide;
  o.onBeforeCompile = s => {
    Object.assign(s.uniforms, {
      white,
      mark,
      skyE: light.sky,
      groundE: light.ground,
      through: { value: m.through || 0 },
      rugged: { value: m.bark || 0 },
    });
    s.vertexShader =
      'attribute vec4 tone; varying vec4 vTone; varying vec2 vBark;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvTone = tone; vBark = uv;',
      );
    s.fragmentShader =
      '#define BOTH_SIDES\nuniform float mark; uniform vec3 white, skyE, groundE; uniform float through, rugged; varying vec4 vTone; varying vec2 vBark;\n' +
      s.fragmentShader
        .replace(
          '#include <map_fragment>',
          m.leaf
            ? `#include <map_fragment>
        { vec2 a = dFdx(vMapUv) * ${N}., b = dFdy(vMapUv) * ${N}.; diffuseColor.a *= 1. + .22 * max(0., .5 * log2(max(dot(a, a), dot(b, b)))); } // thin leaves would vanish in the distance
        diffuseColor.rgb *= vTone.rgb;`
            : `float h1 = sin(vBark.x * 44. + sin(vBark.y * 5.) * 2.) * sin(vBark.y * 9. + sin(vBark.x * 19.) * 2.), h2 = sin(vBark.x * 88. + sin(vBark.y * 13.) * 1.7); diffuseColor.rgb *= 1. + rugged * (.22 * h1 + .14 * h2);`,
        )
        .replace('#include <normal_fragment_maps>', m.leaf ? 'normal = normalize(vNormal);' : '') // both faces of a card shade alike
        .replace(
          '#include <lights_physical_pars_fragment>',
          `#include <lights_physical_pars_fragment>
        void RE_Plant(const in IncidentLight l, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial mat, inout ReflectedLight r) { RE_Direct_Physical(l, p, n, v, cn, mat, r); r.directSpecular *= .2; r.directDiffuse += through * l.color * saturate(.15 - .7 * dot(n, l.direction)) * mat.diffuseColor * vec3(1.15, 1.2, .55) * RECIPROCAL_PI; }
        #undef RE_Direct
        #define RE_Direct RE_Plant`,
        )
        .replace(
          '#include <lights_fragment_maps>',
          '{ float up = .5 + .5 * inverseTransformDirection(normal, viewMatrix).y; irradiance += mix(groundE, skyE, up) * vTone.a; }',
        )
        .replace(
          '#include <tonemapping_fragment>',
          `if (mark > .5) gl_FragColor.a = ${m.leaf ? '.3' : '.5'};\n${WB}`,
        );
  };
  o.customProgramCacheKey = () => 'plant' + (m.leaf ? 'leaf' : 'bark');
  return o;
}
