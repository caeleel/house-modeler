// Cmd+P, or Ctrl+P on Windows ("prompt", user), or the button beside History: Claude Code in a window over the page, in place of the browser's print window. It is the real program, running on this computer (server/terminal.mjs); this file only draws its terminal.
// The window opens in the middle and can be moved and resized, or docked to the right side, where the view makes room for it (user). Claude goes on working while it is closed or the page loads again.
import { $, B, say } from './state.js';

const MAC = /Mac/.test(navigator.platform),
  LEAST = 360,
  GROUND = {
    light: { background: '#ffffff', foreground: '#1f2422', cursor: '#1f2422' },
    dark: {
      background: '#1b1e1c',
      foreground: '#e6e9e5',
      cursor: '#e6e9e5',
      selectionBackground: '#4a5a51',
    },
  };
/** @type {any} */
let term = null,
  fit = null,
  ws = null,
  making = null,
  sized = '';
const box = $('prompt'),
  isOpen = () => !box.hidden,
  tell = o => ws?.readyState === 1 && ws.send(JSON.stringify(o));

// Where it stands, the same for every house: { docked, side: its width when docked, box: [left, top, width, height] once moved or resized, else the middle }
const place = (() => {
  try {
    return JSON.parse(localStorage.hmPrompt) || {};
  } catch {
    return {};
  }
})();
const within = (v, a, b) => Math.max(a, Math.min(Math.max(a, b), v)),
  LOW = 240;
function lay() {
  const W = innerWidth,
    H = innerHeight;
  box.classList.toggle('docked', !!place.docked);
  document.body.classList.toggle('prompting', !!place.docked && isOpen());
  const b = $('promptdock'),
    says = place.docked ? 'Undock: back to a window' : 'Dock to the right side';
  b.setAttribute('aria-pressed', String(!!place.docked));
  b.title = says;
  b.setAttribute('aria-label', says);
  if (place.docked) {
    // as wide as 80 letters need, unless the user has pulled it wider or narrower
    const w = within(place.side || 680, LEAST, W - 420);
    document.body.style.setProperty('--prompt', `${w}px`);
    box.style.cssText = '';
    return;
  }
  let [x, y, w, h] = place.box || [NaN, NaN, 760, 520];
  w = within(w, Math.min(LEAST, W), W);
  h = within(h, Math.min(LOW, H), H);
  x = within(isNaN(x) ? (W - w) / 2 : x, 0, W - w);
  y = within(isNaN(y) ? (H - h) / 2 : y, 0, H - h);
  box.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
}
const keep = () => (localStorage.hmPrompt = JSON.stringify(place));
// pulling: by the header it moves; by an edge or corner (n, e, s, w and two of them) it changes size, the opposite side staying where it is
function pull(grip, side) {
  // what is being typed keeps the focus
  grip.addEventListener('mousedown', e => e.target.closest('button') || e.preventDefault());
  grip.addEventListener('pointerdown', e => {
    if (e.button || e.target.closest('button') || (!side && place.docked)) return;
    grip.setPointerCapture(e.pointerId);
    const r = box.getBoundingClientRect(),
      move = m => {
        const dx = m.clientX - e.clientX,
          dy = m.clientY - e.clientY;
        if (place.docked) place.side = Math.round(r.width - dx);
        else {
          let { left, top, right, bottom } = r;
          if (!side) {
            left += dx;
            top += dy;
            right += dx;
            bottom += dy;
          }
          if (side.includes('w')) left = within(left + dx, 0, right - LEAST);
          if (side.includes('e')) right = within(right + dx, left + LEAST, innerWidth);
          if (side.includes('n')) top = within(top + dy, 0, bottom - LOW);
          if (side.includes('s')) bottom = within(bottom + dy, top + LOW, innerHeight);
          place.box = [left, top, right - left, bottom - top].map(Math.round);
        }
        lay();
      },
      end = () => {
        grip.removeEventListener('pointermove', move);
        for (const t of ['pointerup', 'pointercancel']) grip.removeEventListener(t, end);
        keep();
      };
    grip.addEventListener('pointermove', move);
    for (const t of ['pointerup', 'pointercancel']) grip.addEventListener(t, end);
  });
}
function measure() {
  if (!isOpen() || !term) return;
  const d = fit.proposeDimensions();
  if (!d?.cols || !d.rows) return;
  const s = [Math.max(20, d.cols), Math.max(5, d.rows)];
  if (String(s) === sized) return;
  sized = String(s);
  term.resize(...s);
  tell({ size: s });
}
async function make() {
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = '/lib/xterm/xterm/css/xterm.css';
  const styled = new Promise(r => (css.onload = css.onerror = r));
  document.head.append(css);
  const [{ Terminal }, { FitAddon }, { WebLinksAddon }] = await Promise.all([
    import('/lib/xterm/xterm/lib/xterm.mjs'),
    import('/lib/xterm/addon-fit/lib/addon-fit.mjs'),
    import('/lib/xterm/addon-web-links/lib/addon-web-links.mjs'),
  ]);
  await styled;
  const go = (_, url) => /^https?:/.test(url) && window.open(url, '_blank', 'noopener');
  term = new Terminal({
    fontFamily: 'ui-monospace, Menlo, Consolas, monospace',
    fontSize: 13,
    scrollback: 5000,
    theme: GROUND.light,
    linkHandler: { activate: go },
    macOptionClickForcesSelection: true,
  });
  fit = new FitAddon();
  term.loadAddon(fit);
  term.loadAddon(new WebLinksAddon(go));
  term.open($('term'));
  term.onData(d => ($('promptnote').hidden ? tell({ in: d }) : d === '\r' && again()));
  term.attachCustomKeyEventHandler(e => {
    // a new line instead of sending, in the way Claude Code knows from other terminals
    if (e.key === 'Enter' && e.shiftKey) {
      e.preventDefault();
      if (e.type === 'keydown') tell({ in: '\x1b\r' });
      return false;
    }
    // on Windows copying and pasting are the browser's; without a selection Ctrl+C stops Claude as usual
    return !(
      !MAC &&
      e.ctrlKey &&
      !e.altKey &&
      (/^v$/i.test(e.key) || (/^c$/i.test(e.key) && term.hasSelection()))
    );
  });
  let t;
  new ResizeObserver(() => {
    clearTimeout(t);
    t = setTimeout(measure, 80); // Claude Code draws itself anew for each size: not for every step of a pull
  }).observe($('term'));
}
function note(text) {
  $('promptnote').textContent = text || '';
  $('promptnote').hidden = !text;
}
function again() {
  note('');
  if (ws?.readyState === 1) tell({ again: true });
  else link();
}
/** @type {any} */
let retry;
function link() {
  clearTimeout(retry);
  ws?.close(); // never two at once, or everything shows twice
  const w = (ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/terminal`));
  let refused = false,
    met = false;
  w.onopen = () => {
    met = true;
    sized = '';
    measure();
    tell({ open: true });
  };
  w.onmessage = e => {
    if (ws !== w) return;
    const o = JSON.parse(e.data);
    if (o.size) {
      // also from another page of the same viewer: one terminal has one size
      sized = String(o.size);
      term.resize(...o.size);
    }
    if (o.all !== undefined) {
      note('');
      box.classList.toggle('dark', o.dark);
      term.options.theme = o.dark ? GROUND.dark : GROUND.light;
      term.reset();
      term.write(o.all);
    }
    if (o.out) term.write(o.out);
    if (o.end) note('Claude Code has ended. Press Enter to start it again.');
    if (o.error) {
      refused = true;
      note(o.error);
    }
  };
  // the server starts anew when its code is edited; Claude goes on meanwhile
  w.onclose = () => {
    if (ws !== w || refused) return;
    if (met) retry = setTimeout(link, 700);
    else {
      note(
        /^(localhost|127\.0\.0\.1)$/.test(location.hostname)
          ? 'No connection to the viewer. Trying again…'
          : 'Claude Code opens only on the computer the viewer runs on.',
      );
      retry = setTimeout(link, 3000);
    }
  };
}
export async function prompt(on = !isOpen()) {
  if (on === isOpen()) return on && term?.focus();
  box.hidden = !on;
  $('claudebtn').setAttribute('aria-expanded', String(on));
  lay();
  if (!on) {
    delete sessionStorage.hmPrompt;
    /** @type {HTMLElement} */ (document.activeElement)?.blur();
    return;
  }
  sessionStorage.hmPrompt = '1';
  try {
    await (making ||= make());
  } catch (e) {
    making = null;
    return note(`The terminal could not be loaded: ${e.message}`);
  }
  measure();
  if (!ws) link();
  if (isOpen()) term.focus();
}
// Files dropped on the window go to Claude, as in any terminal, and not into Plans as everywhere else on the page (user). Claude Code makes a picture of a path to one
async function hand(files) {
  const paths = [];
  for (const f of files)
    try {
      // not by way of `api`, which refuses while an older version of the house is showing
      const r = await fetch(`/api/drop?name=${encodeURIComponent(f.name)}`, {
          method: 'POST',
          body: f,
        }),
        o = await r.json();
      if (!r.ok) throw new Error(o.error);
      paths.push(
        /^[a-z]:/i.test(o.path) ? `"${o.path}"` : o.path.replace(/[^\p{L}\p{N}/._-]/gu, '\\$&'),
      );
    } catch (e) {
      say(`${f.name}: ${e.message}`);
    }
  if (!paths.length) return;
  if (!term || ws?.readyState !== 1 || !$('promptnote').hidden)
    return say('Claude Code is not running. Start it, then drop the file again.');
  term.paste(`${paths.join(' ')} `);
  term.focus();
}
function catchFiles() {
  const files = e => e.dataTransfer?.types.includes('Files');
  box.addEventListener('dragover', e => {
    if (!files(e)) return;
    e.preventDefault();
    e.stopPropagation(); // files.js takes the rest of the page
    $('stage').classList.remove('drop');
    box.classList.add('drop');
  });
  box.addEventListener('dragleave', e => {
    if (!box.contains(/** @type {Node} */ (e.relatedTarget))) box.classList.remove('drop');
  });
  box.addEventListener('drop', e => {
    box.classList.remove('drop');
    if (!files(e)) return;
    e.preventDefault();
    e.stopPropagation();
    hand([...e.dataTransfer.files]);
  });
}
// the text a user is writing to Claude stands in Claude Code itself, so the page may load again under it
export const inPrompt = () => !!document.activeElement?.closest('#prompt');

if (!B) {
  addEventListener(
    'keydown',
    e => {
      if (
        e.code !== 'KeyP' ||
        e.shiftKey ||
        e.altKey ||
        (MAC ? !e.metaKey || e.ctrlKey : !e.ctrlKey || e.metaKey)
      )
        return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) prompt(!(isOpen() && inPrompt())); // open but not in use: go there first
    },
    true,
  );
  $('promptx').onclick = () => prompt(false);
  const key = MAC ? '⌘P' : 'Ctrl+P';
  $('promptkey').textContent = key;
  $('claudebtn').querySelector('.key').textContent = key;
  $('claudebtn').onclick = () => prompt();
  $('promptdock').onclick = () => {
    place.docked = !place.docked;
    keep();
    lay();
    term?.focus();
  };
  pull(box.querySelector('header'), '');
  for (const side of ['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw']) {
    const g = document.createElement('div');
    g.className = `grip ${side}`;
    box.append(g);
    pull(g, side);
  }
  catchFiles();
  addEventListener('resize', () => isOpen() && lay());
  addEventListener('focus', measure);
  if (sessionStorage.hmPrompt) prompt(true);
}
