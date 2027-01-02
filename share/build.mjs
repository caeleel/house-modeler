// npm run bundle -- <house> [--title "Name shown on the page"]: packs one house and the viewer into bundles/<house>/, a folder that runs by itself with `node server.cjs`.
// The viewer goes in as it is, with globalThis.BUNDLE set (app/share.js). Plans, notes, lists, code comments, the address in the title and the reasons for eliminated options stay out.
import { build, transformSync } from 'esbuild';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { checkHouse } from '../server/check.mjs';
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))),
  args = process.argv.slice(2),
  t = args.indexOf('--title'),
  title = t >= 0 ? args.splice(t, 2)[1] : 'House',
  id = args[0],
  from = id && path.join(root, 'houses', id),
  fail = m => {
    console.error(m);
    process.exit(1);
  };
if (!id || !/^[a-z0-9-]+$/.test(id) || !fs.existsSync(path.join(from, 'house.js')))
  fail('Which house? npm run bundle -- <house> [--title "Name shown on the page"]');
if (!title) fail('--title needs a name');
const read = (n, d) => {
    const f = path.join(from, n);
    return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : d;
  },
  model = await checkHouse(id),
  out = path.join(root, 'bundles', id),
  pub = path.join(out, 'public');
const info = {
  id: 'house',
  title,
  files: [],
  working: [],
  hasModel: true,
  sheets: {},
  groups: {},
  reminders: [],
  buy: [],
  decisions: Object.fromEntries(
    Object.entries(read('decisions.json', {})).map(([k, v]) => [k, { chosen: v.chosen }]),
  ),
  choices: read('choices.json', {}),
  placed: read('placed.json', []),
  lights: read('lights.json', {}),
  colors: read('colors.json', {}),
};
fs.rmSync(pub, { recursive: true, force: true });
fs.mkdirSync(pub, { recursive: true });

const quoted = String.raw`('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|\`(?:[^\`\\]|\\.)*\`)`,
  only = {
    name: 'only this house',
    setup(b) {
      b.onLoad({ filter: /\.js$/ }, a => {
        if (!a.path.startsWith(from + path.sep)) return;
        if (a.path === path.join(from, 'details.js'))
          return { contents: 'export const details = () => {};' };
        /* construction details are not for guests */ let s = fs.readFileSync(a.path, 'utf8');
        s = s.replace(new RegExp(`(\\brejected:\\s*)${quoted}`, 'g'), "$1'no'");
        s = s
          .replace(
            new RegExp(`(\\bhouse\\(\\{[^}]*?\\btitle:\\s*)${quoted}`),
            (_, a) => a + JSON.stringify(title),
          )
          .replace(/(\bhouse\(\{[^}]*?\blon:\s*)-?[\d.]+/, '$10')
          .replace(/(\bhouse\(\{[^}]*?\blat:\s*)(-?[\d.]+)/, (_, a, v) => a + (+v).toFixed(1));
        s = transformSync(s, { minifyWhitespace: true, legalComments: 'none' }).code.replace(
          /"(?:[^"\\\n]|\\.)*"/g,
          m => (/\(user\b/.test(m) ? '"no"' : m),
        );
        /* reasons kept in a constant; the comments are gone by now */ return {
          contents: s,
          loader: 'js',
          resolveDir: path.dirname(a.path),
        };
      }); // the sun needs the latitude, a tenth of a degree is plenty
      b.onResolve({ filter: /^\/lib\/(pdfjs|xterm)\// }, () => ({
        path: 'pdf',
        namespace: 'none',
      }));
      b.onLoad({ filter: /.*/, namespace: 'none' }, () => ({
        contents: 'export const GlobalWorkerOptions = {}, getDocument = null, OPS = {};',
      }));
      b.onLoad({ filter: /[/\\]app[/\\]cad\.js$/ }, () => ({
        contents:
          'export const SHEET = /\\.(pdf|png|jpe?g|webp)$/i, MODEL = /$^/; export class ModelView {}',
      })); // plans and 3D files are not part of it
    },
  };
const js = {
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2023',
  legalComments: 'eof',
  logLevel: 'error',
  absWorkingDir: root,
};
await build({
  ...js,
  outfile: path.join(pub, 'main.js'),
  stdin: { resolveDir: root, contents: `import './share/house'; import './app/main.js';` },
  plugins: [
    {
      name: 'house',
      setup(b) {
        b.onResolve({ filter: /^\.\/share\/house$/ }, () => ({
          path: 'house',
          namespace: 'house',
        }));
        b.onLoad({ filter: /.*/, namespace: 'house' }, () => ({
          resolveDir: root,
          contents: `import { build } from './kit/index.js'; import { ASSETS } from './kit/assets/index.js'; import * as code from './houses/${id}/house.js'; globalThis.BUNDLE = { info: ${JSON.stringify(info)}, kit: { build, ASSETS }, code };`,
        }));
      },
    },
    only,
  ],
});
await build({
  ...js,
  entryPoints: ['light-gpu.js', 'light-prep.js', 'light-worker.js'].map(f =>
    path.join(root, 'app', f),
  ),
  outdir: pub,
});
await build({
  ...js,
  format: 'cjs',
  platform: 'node',
  target: 'node20',
  entryPoints: [path.join(root, 'share/server.mjs')],
  outfile: path.join(out, 'server.cjs'),
  legalComments: 'none',
});
fs.copyFileSync(path.join(root, 'app/style.css'), path.join(pub, 'style.css'));
fs.writeFileSync(
  path.join(pub, 'index.html'),
  fs
    .readFileSync(path.join(root, 'app/index.html'), 'utf8')
    .replace(/<script type="importmap">.*?<\/script>\n?/s, '')
    .replace('/app/style.css', '/style.css')
    .replace('/app/main.js', '/main.js')
    .replace(
      /<title>.*?<\/title>/,
      () => `<title>${title.replace(/[&<]/g, c => ({ '&': '&amp;', '<': '&lt;' })[c])}</title>`,
    )
    .replace('Draw on the view for Claude', 'Draw'),
);
// the pictures its materials can use: everything outside the user's files
const pics = (d, rel = '') => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const r = path.join(rel, e.name);
    if (
      e.name[0] === '.' ||
      (!rel && /^(reference|working|photobook|prompt illustrations)$/.test(e.name))
    )
      continue;
    if (e.isDirectory()) pics(path.join(d, e.name), r);
    else if (/\.(png|jpe?g|webp)$/i.test(e.name)) {
      const to = path.join(pub, 'houses/house', r);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(path.join(d, e.name), to);
    }
  }
};
pics(from);
fs.writeFileSync(
  path.join(out, 'README.txt'),
  `A 3D house to walk through together. It needs Node.js 20 or newer and nothing else.

Start:   node server.cjs
It asks for a password for guests and one for the host (Enter = the same).
Guests open the address it prints; the host opens the same address with /host at the end.

On a server: PASSWORD=... HOST_PASSWORD=... PORT=8080 node server.cjs
Nothing is saved: after a restart it starts from the beginning.

Use https for guests on other computers. Browsers only let the page use the graphics chip for
light on https or localhost; without it loading takes much longer. Any service that puts https
in front works, as long as it passes on websockets, for example:
  cloudflared tunnel --url http://localhost:8080
`,
);
// nothing that tells where the house is
const secret = [id, model.site.title, os.homedir()]
    .filter(s => s && s !== title && s !== 'sample')
    .map(s => s.toLowerCase()),
  files = fs.readdirSync(pub, { recursive: true }).filter(f => /\.(js|html|css)$/.test(f)),
  found = files.flatMap(f => {
    const s = fs.readFileSync(path.join(pub, f), 'utf8').toLowerCase();
    return secret.filter(w => s.includes(w)).map(w => `${f}: "${w}"`);
  });
if (found.length) {
  fs.rmSync(pub, { recursive: true });
  fail(`Stopped: the house's name or address is still in the bundle.\n${found.join('\n')}`);
}
const size = fs.readdirSync(out, { recursive: true }).reduce((n, f) => {
  const s = fs.statSync(path.join(out, f));
  return n + (s.isFile() ? s.size : 0);
}, 0);
console.log(
  `bundles/${id}: ${(size / 1e6).toFixed(1)} MB. Start it with: node bundles/${id}/server.cjs`,
);
