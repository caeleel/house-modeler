// Videos among the plans
import { $, house, version, V } from './state.js';
import { fileUrl, filmOf } from './units.js';
import { report } from './report.js';
import { stillsOf, plain } from './files.js';
import { show } from './plans.js';

// a video: the player, and under it the pictures Claude took out of it (server/video.mjs). A click on one opens it like any photo, with notes and drawing; one on its time goes to that moment in the video
export const film = /** @type {HTMLVideoElement} */ (document.querySelector('#film video'));
let filmSet = '';
export function filmPage(on) {
  $('film').hidden = !on;
  if (!on) return film.pause();
  const u = fileUrl(house, V.file);
  if (film.getAttribute('src') !== u) {
    $('filmbad').hidden = true;
    film.src = u;
    const a = $('filmbad').querySelector('a');
    a.href = u;
    a.download = V.file;
    $('film').scrollTop = 0;
  }
  const l = stillsOf(V.file),
    key = l.map(f => fileUrl(house, f)).join('\n') + version;
  $('filmnone').hidden = !!l.length;
  if (key === filmSet) return;
  filmSet = key;
  $('stills').replaceChildren(
    ...l.map(f => {
      const [, m, s, name] = plain(f).match(/^(\d+)m([\d.]+)s ?(.*)\.jpg$/),
        t = `${m}:${String(Math.floor(s)).padStart(2, '0')}`,
        fig = document.createElement('figure'),
        b = document.createElement('button'),
        i = document.createElement('img'),
        c = document.createElement('figcaption'),
        at = document.createElement('button');
      b.className = 'shot';
      b.title = 'Open this picture';
      i.loading = 'lazy';
      i.src = fileUrl(house, f);
      i.alt = name || `The video at ${t}`;
      b.append(i);
      b.onclick = () => show(f, 1);
      at.className = 'at';
      at.textContent = t;
      at.title = 'Go to this moment in the video';
      at.onclick = () => {
        film.pause();
        film.currentTime = m * 60 + +s;
        film.scrollIntoView({ block: 'nearest' });
      };
      c.append(at, name);
      fig.append(b, c);
      return fig;
    }),
  );
}
film.onerror = () => {
  if (film.getAttribute('src')) $('filmbad').hidden = false;
};
for (const e of ['play', 'pause', 'seeked']) film.addEventListener(e, () => report());
addEventListener('hashchange', () => film.pause());
$('tofilm').onclick = () => show(filmOf(V.file), 1);
