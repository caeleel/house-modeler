// Only in a bundle (npm run bundle): one house, shown by a host to guests. The page is the same viewer; `B` (globalThis.BUNDLE, set by share/build.mjs) turns off what needs Claude or files.
// The host's page sends what changed, the server passes it on, and each guest's page draws it by itself.
const EASE = 14,
  EVERY = 50; // how fast a guest's eye follows the host's (per second), and how often the host sends (ms)
const wrap = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI)),
  el = (t, c, x) => {
    const e = document.createElement(t);
    if (c) e.className = c;
    if (x) e.textContent = x;
    return e;
  };

export function bundle(B) {
  const host = (B.host = /^\/host\/?$/.test(location.pathname));
  B.guest = !host;
  const mem = {};
  B.box = host ? sessionStorage : mem; // a guest's page remembers nothing; the host's does until its tab is closed, so a reload keeps the choices
  document.body.classList.add('bundle', host ? 'host' : 'guest');
  B.api = async (path, data) => {
    // in place of the viewer's server
    if (path.startsWith('/api/house?')) return B.info;
    if (path.startsWith('/api/state')) return {};
    if (path === '/api/light') {
      const l = { ...B.info.lights };
      if (data.level === 1 && !data.kelvin) delete l[data.id];
      else l[data.id] = data.kelvin ? { level: data.level, kelvin: data.kelvin } : data.level;
      B.info.lights = l;
      return { lights: l };
    }
    throw new Error('that is not part of this copy');
  };

  // ---------- the cover while loading or waiting, and the guest's few controls
  const gate = el('div'),
    box = el('div'),
    word = el('p'),
    bar = el('div', 'bar'),
    fill = el('i'),
    act = el('div', 'act');
  gate.id = 'gate';
  gate.setAttribute('role', 'status');
  bar.append(fill);
  box.append(word, bar, act);
  gate.append(box);
  document.body.append(gate);
  const cover = (text, share = null, ...buttons) => {
      gate.hidden = text === null;
      word.textContent = text || '';
      bar.hidden = share === null;
      if (share !== null) fill.style.width = `${Math.round(share * 100)}%`;
      act.replaceChildren(...buttons);
    },
    button = (t, f) => {
      const b = el('button', 'primary', t);
      b.onclick = f;
      return b;
    };
  const strip = el('div'),
    pill = el('span'),
    leave = el('button'),
    walk = el('button', '', 'Hold to walk'),
    hint = el(
      'small',
      '',
      'Drag to look, W A S D or arrows to walk, click a handle to open a door',
    );
  strip.id = 'strip';
  strip.hidden = true;
  pill.setAttribute('role', 'status');
  strip.append(pill, walk, hint, leave);
  document.body.append(strip);
  walk.id = 'walkbtn';
  const count = el('span');
  count.id = 'guests';

  let S,
    H,
    ws = null,
    ready = false,
    following = true,
    there = false,
    state = null,
    last = {},
    goal = null,
    over = false,
    online = false; // there: a host is connected; state: all the host has sent
  const shown = () => {
    // what a guest's page says
    if (over || !ready) return;
    if (host) return cover(null);
    if (following && !state) return cover('Waiting for host');
    cover(null);
    strip.hidden = false;
    document.body.classList.toggle('free', !following);
    pill.textContent = !online
      ? 'Connection lost. Trying again…'
      : following && !there
        ? 'Waiting for host'
        : '';
    pill.hidden = !pill.textContent;
    leave.textContent = following ? 'Disconnect from host' : 'Reconnect to host';
    hint.hidden = walk.hidden = following;
  };

  // ---------- the connection
  const id = host && (sessionStorage.seat ||= crypto.randomUUID()); // the same tab gets its seat back after a reload or a lost connection
  const stop = (text, ...b) => {
    over = true;
    ws?.close();
    cover(text, null, ...b);
  };
  function connect(first) {
    const w = (ws = new WebSocket(
      `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws${host ? `/host?id=${id}` : ''}`,
    ));
    w.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.t === 'full')
        return stop(
          'Someone else is already the host.',
          button('Try again', () => location.reload()),
          button('Join as a guest', () => (location.href = '/')),
        );
      if (m.t === 'moved')
        return stop(
          'You are hosting from another tab now.',
          button('Host from here', () => location.reload()),
        );
      if (m.t === 'hello') {
        online = true;
        last = {};
        there = !!m.on;
        if (host) {
          document.querySelector('header .left').append(count);
        } else if (m.state) {
          state = m.state;
          if (ready && following) apply(state);
        }
        first?.();
        first = null;
      }
      if (m.t === 'state') {
        state = { ...state, ...m.s };
        if (ready && following) apply(m.s);
      }
      if (m.t === 'host') there = m.on;
      if (m.t === 'guests') count.textContent = m.n === 1 ? '1 guest' : `${m.n} guests`;
      shown();
    };
    w.onclose = async () => {
      if (over || ws !== w) return;
      online = false;
      if (host) count.textContent = 'Connection lost. Trying again…';
      shown();
      await new Promise(r => setTimeout(r, 1500));
      const r = await fetch(host ? '/me?host' : '/me').catch(() => null);
      if (r?.status === 401) return location.reload();
      /* signed out: the page asks for the password */ connect(first);
    };
  }

  // ---------- host: everything one can see or change, sent when it changes
  const r4 = v => Math.round(v * 1e4) / 1e4,
    snap = () => ({
      mode: S.mode,
      choices: H.choices(),
      cam: [...S.pos, S.yaw, S.pitch, S.duck].map(r4),
      orbit:
        S.mode === 'overview'
          ? [S.orbit.object.position, S.orbit.target].map(v => v.toArray().map(r4))
          : null,
      fov: [S.cam.fov, S.orbit.object.fov],
      sun: [S.hour, S.day],
      open: [...S.open],
      lamps: [...S.switched],
      levels: Object.fromEntries(S.levels),
      staging: H.staging(),
      pencil: !!S.pencilOn,
      foliage: !!S.foliageOn,
      contact: !!S.contactOn,
      roof: !!S.roof,
      upTo: S.upTo || null,
      sel: S.clean ? [] : S.sel,
      marks: S.clean
        ? []
        : H.marks()
            .filter(m => m.mode === '3d')
            .map(m => ({ mode: '3d', on: [], pts: m.pts.map(p => p.map(r4)) })),
    });
  function tell() {
    if (!online || ws.readyState !== 1) return;
    const now = snap(),
      s = {};
    for (const k in now) {
      const j = JSON.stringify(now[k]);
      if (last[k] !== j) {
        last[k] = j;
        s[k] = now[k];
      }
    }
    if (Object.keys(s).length) ws.send(JSON.stringify({ t: 'state', s }));
  }

  // ---------- guest: takes over what came
  function apply(s) {
    if (s.staging !== undefined) H.stage(s.staging);
    if (s.levels) B.info.lights = s.levels; // a rebuilt model starts from these
    if (s.choices && JSON.stringify(s.choices) !== JSON.stringify(H.choices())) H.choose(s.choices);
    if (s.mode && s.mode !== S.mode) H.go(s.mode);
    if (s.pencil !== undefined) H.pencil(s.pencil);
    if (s.foliage !== undefined) H.foliage(s.foliage);
    if (s.contact !== undefined) H.contact(s.contact);
    if (s.roof !== undefined || s.upTo !== undefined) {
      if (s.roof !== undefined) S.roof = s.roof;
      if (s.upTo !== undefined) S.upTo = s.upTo;
      S.visible();
    }
    if (s.fov) {
      S.setFov('walk', s.fov[0]);
      S.setFov('overview', s.fov[1]);
    }
    if (s.open) {
      S.open.clear();
      for (const [k, v] of s.open) S.open.set(k, v);
    }
    if (s.lamps) {
      S.switched.clear();
      for (const [k, v] of s.lamps) S.switched.set(k, v);
    }
    if (s.levels) S.levels = new Map(Object.entries(s.levels));
    if (s.sun) {
      [S.hour, S.day] = s.sun;
      S.light();
      H.sun();
    } else if (s.open || s.lamps || s.levels) {
      S.shine();
      S.soft.sun(S.dir, S.lampsOn());
    }
    if (s.sel) {
      S.sel = s.sel;
      S.outline();
    }
    if (s.marks) H.mark(s.marks);
    if (s.cam || s.orbit)
      goal = { cam: s.cam || goal?.cam, orbit: s.orbit !== undefined ? s.orbit : goal?.orbit };
    S.orbit.enabled = false;
    S.dirty = true;
  }
  // every frame: the eye glides to where the host's is; a big jump is made at once
  function led(dt) {
    if (!goal) return;
    const k = 1 - Math.exp(-dt * EASE);
    if (S.mode === 'overview') {
      if (!goal.orbit) return;
      const cam = S.orbit.object,
        [p, t] = goal.orbit,
        to = cam.position.clone().fromArray(p),
        at = S.orbit.target.clone().fromArray(t),
        far = cam.position.distanceTo(to) + S.orbit.target.distanceTo(at);
      if (far < 1e-3) return;
      const q = far > 60 ? 1 : k;
      cam.position.lerp(to, q);
      S.orbit.target.lerp(at, q);
      cam.lookAt(S.orbit.target);
      S.dirty = true;
      return;
    }
    const [x, y, z, yaw, pitch, duck] = goal.cam,
      d = [x - S.pos[0], y - S.pos[1], z - S.pos[2]],
      a = wrap(yaw - S.yaw),
      b = pitch - S.pitch,
      c = duck - S.duck,
      far = Math.hypot(...d);
    if (far + Math.abs(a) + Math.abs(b) + Math.abs(c) < 1e-4) return;
    const q = far > 10 ? 1 : k;
    S.pos = S.pos.map((v, i) => v + d[i] * q);
    S.yaw += a * q;
    S.pitch += b * q;
    S.duck += c * q;
    S.aim();
  }
  function follow(on) {
    following = on;
    S.keys.clear();
    if (on) {
      S.led = led;
      if (state) apply(state);
    } else {
      S.led = null;
      if (S.mode !== 'walk') H.go('walk');
      S.orbit.enabled = false;
      S.sel = [];
      S.outline();
      H.mark([]);
      H.sun();
      S.air = S.perch = false;
    }
    B.locked = on;
    shown();
    if (!on) document.getElementById('view').focus({ focusVisible: false });
  }
  leave.onclick = () => follow(!following);
  const step = on => e => {
    e.preventDefault();
    if (on) S.keys.add('KeyW');
    else S?.keys.delete('KeyW');
  };
  walk.onpointerdown = step(true);
  for (const t of ['pointerup', 'pointercancel', 'pointerleave'])
    walk.addEventListener(t, step(false));
  walk.oncontextmenu = e => e.preventDefault();

  // ---------- opening the page: the model, its pictures, then all the light once
  B.locked = B.guest;
  B.start = async hooks => {
    H = hooks;
    let share = 0.04,
      max = 0;
    const say = v => {
      share = Math.max(share, v);
      cover('Loading the house', share);
    };
    say(0.04);
    await new Promise(r => connect(r));
    if (over) return; // with the host's choices, if there is one, so nothing is worked out twice
    if (B.guest && state) {
      if (state.choices) H.start(state.choices);
      if (state.levels) B.info.lights = state.levels;
      if (state.staging !== undefined) H.stage(state.staging);
    }
    await new Promise(r => setTimeout(r, 50));
    await H.open();
    S = H.S();
    if (!H.model()) return stop('This house could not be opened.');
    if (B.guest) {
      S.led = led;
      S.orbit.enabled = false;
      if (state?.sun) {
        [S.hour, S.day] = state.sun;
        S.light();
      }
    }
    say(0.15);
    let laid = performance.now(),
      moved = laid,
      was = 0;
    await new Promise(done => {
      const t = setInterval(() => {
        const L = S.soft,
          now = performance.now();
        max = Math.max(max, S.loading.size);
        if (S.loading.size) {
          say(0.15 + 0.1 * (1 - S.loading.size / max));
          laid = now;
        } else if (L.waiting || !L.now) say(0.25 + 0.25 * (1 - Math.exp(-(now - laid) / 6000)));
        else say(0.5 + 0.48 * Math.min(1, (L.now.passes || 0) / (L.passes || 1)));
        if (share !== was) {
          was = share;
          moved = now;
        }
        const lit =
          !S.loading.size && L.whole && !L.waiting && !L.laying && S.baked?.h === S.wantLight;
        if (lit || now - moved > 120000) {
          clearInterval(t);
          done(undefined);
        }
      }, 150);
    }); // two minutes without any progress: better a house in poor light than none
    cover('Loading the house', 1);
    await new Promise(r => setTimeout(r, 250));
    ready = true;
    if (host) setInterval(tell, EVERY);
    else follow(true);
    shown();
  };
  return B;
}
