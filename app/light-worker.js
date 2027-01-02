// Runs light-core off the page's thread: one worker adds up the light, a few trace rays for it.
import { Tracer, Solver, daylight, RAYS, moveTo } from './light-core.js';
let T = null,
  S = null,
  D = null,
  dir = null,
  parts = new Map(),
  /** @type {any} */
  timer = 0,
  latest = 0,
  asked = [],
  on = [];
const send = (extra, opts) => {
  S.on = extra.on || on;
  S.solve(daylight(extra.dir || dir), opts);
  const img = S.picture();
  postMessage({ img, passes: S.passes.filter(Boolean).length, ...extra }, [img.buffer]);
};
const later = (ms, opts) => {
  clearTimeout(timer);
  timer = setTimeout(() => S.passes[0] && send({ sun: latest, final: true }, opts), ms);
};
onmessage = ({ data: m }) => {
  if (m.t === 'trace') {
    D = m.data;
    T = new Tracer(D);
    postMessage({ t: 'idle' });
  }
  if (m.t === 'skip') {
    m.spot.forEach((s, i) => moveTo(D, i, s));
    D.has.set(D.has.map((h, i) => (h && m.bad[i] < 90 ? 1 : 0)));
  } // nodes found to be inside something
  if (m.t === 'job') {
    const r = T.run(m.pass, m.from, m.to);
    postMessage({ t: 'done', pass: m.pass, from: m.from, ...r }, [r.out.buffer, r.bad.buffer]);
  }
  if (m.t === 'solve') {
    D = m.data;
    S = new Solver(D);
    dir = m.dir;
    on = m.on;
  }
  if (m.t === 'rays') {
    let p = parts.get(m.pass);
    if (!p)
      parts.set(
        m.pass,
        (p = {
          out: new Uint32Array(D.n * RAYS),
          bad: new Uint8Array(D.n),
          spot: new Uint8Array(D.n),
          n: 0,
        }),
      );
    p.out.set(m.out, m.from * RAYS);
    p.bad.set(m.bad, m.from);
    p.spot.set(m.spot, m.from);
    p.n += m.bad.length;
    if (p.n === D.n) {
      parts.delete(m.pass);
      S.add(m.pass, p.out, p.bad, p.spot);
      if (m.pass === 0) postMessage({ t: 'bad', bad: p.bad, spot: p.spot });
      later(0);
    }
  }
  if (m.t === 'sun') {
    dir = m.dir;
    on = m.on;
    latest = m.id;
    if (S.passes[0]) {
      clearTimeout(timer);
      timer = setTimeout(() => {
        send({ sun: latest, final: false }, { samples: 1, bounces: 3 });
        later(180);
      }, 0);
    }
  } // quick while the slider moves, then properly
  if (m.t === 'once') asked.push(m);
  if (asked.length && S?.passes[0])
    for (const q of asked.splice(0)) {
      const E = S.E.slice();
      send({ dir: q.dir, on: q.on, once: q.id }, { bounces: 10 });
      S.E.set(E);
    } // asked for before there is any light: answered as soon as there is
};
