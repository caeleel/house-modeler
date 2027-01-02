// npm run assets:pictures [-- id ...]: draws the pictures shown in the Library, those that are missing or the ones named. It uses the viewer page that is open in the user's browser, which is covered meanwhile (`asset_picture` in app/commands.js): no second browser
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { ASSETS } from './index.js';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'pictures'),
  file = id => path.join(dir, `${id}.jpg`),
  only = process.argv.slice(2),
  ids = only.length ? only : Object.keys(ASSETS).filter(id => !fs.existsSync(file(id))),
  URL = `http://localhost:${process.env.PORT || 5180}/api/command`;
for (const id of ids) if (!ASSETS[id]) throw new Error(`no asset "${id}"`);
const ask = async id => {
  const r = await fetch(URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ cmd: 'asset_picture', args: { id } }),
    }),
    o = await r.json();
  if (!r.ok || !o.image) throw new Error(o.error || `no picture of ${id}`);
  return o.image;
};
const done = [];
try {
  for (const id of ids) {
    done.push([id, await ask(id)]);
    console.log(id);
  }
} finally {
  for (const [id, url] of done)
    fs.writeFileSync(file(id), Buffer.from(url.split(',')[1], 'base64'));
} // at the end, since a change in here makes the page build its house again
