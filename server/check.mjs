// npm run check -- <house>: builds a house without a browser and prints its problems.
import { fileURLToPath, pathToFileURL } from 'url';
import path from 'path';
import fs from 'fs';
import { build } from '../kit/index.js';
import { TRADES } from '../app/estimate.js';
import { describe } from '../kit/framing.js';
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export async function checkHouse(id, choices) {
  const m = await import(`${pathToFileURL(path.join(root, 'houses', id, 'house.js'))}`);
  const read = (n, d) => {
    const f = path.join(root, 'houses', id, n);
    return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : d;
  };
  const o = build(m.default, {
    choices: choices || read('choices.json', {}),
    decisions: read('decisions.json', {}),
    placed: read('placed.json', []),
    colors: read('colors.json', {}),
  });
  if (read('labor.json', []).length)
    for (const f of ['buy.json', 'labor.json']) {
      const l = read(f, []).filter(
        r => !r.dismissed && r.for !== 'My own' && !Object.hasOwn(TRADES, r.trade),
      );
      if (l.length)
        o.warnings.push({
          msg: `${f}: no known "trade" for the estimate on ${l.map(r => r.id).join(', ')}`,
        });
    }
  return o;
}
export function report(id, m) {
  const f = v => v.toFixed(2),
    a = P =>
      Math.abs(
        P.reduce((s, p, i) => {
          const q = P[(i + 1) % P.length];
          return s + p[0] * q[1] - q[0] * p[1];
        }, 0) / 2,
      );
  return [
    `${id}: ${m.levels.length} levels, ${m.walls.length} walls, ${m.openings.length} openings, ${m.rooms.length} rooms, ${m.objects.length} objects`,
    ...m.rooms.map(
      r =>
        `  room ${r.id} (${r.level}): ${a(r.outline).toFixed(0)} sq ft to wall centerlines  ${r.src}`,
    ),
    ...m.options.map(
      o =>
        `  option ${o.id}: ${o.alts.map(x => (x.name === o.chosen ? `[${x.name}]` : x.name) + (x.rejected ? ' (rejected)' : '')).join(' ')}${o.decided ? ' - decided by the user, picker put away' : ''}`,
    ),
    ...m.circuits.map(
      c =>
        `  circuit ${c.name}: ${c.feeds.map(f => f.replace(/^\w+ /, '')).join(', ')} <- ${c.at.map(a => `${a.plate} #${a.place + 1}`).join(' + ')}`,
    ),
    ...(m.framing.members.length
      ? [
          `  framing: ${m.framing.members.length} pieces`,
          ...m.framing.walls.map(r => `    ${describe(r)}`),
        ]
      : []),
    ...(m.framing.pipes.length
      ? [`  pipes: ${m.framing.pipes.map(p => `${p.id} ${p.size}"`).join(', ')}`]
      : []),
    ...(m.parts.some(p => p.staged)
      ? [
          `  staging: ${new Set(m.parts.filter(p => p.staged).map(p => `${p.kind} ${p.id}`)).size} things; electrical boxes without it: ${[...new Set(m.boxes.map(p => p.stands.replace(/^\w+ /, '')))].join(', ') || 'none'}`,
        ]
      : []),
    m.warnings.length ? `${m.warnings.length} warning(s):` : 'no warnings',
    ...m.warnings.map(w => `  - ${w.msg}  ${w.src || ''}`),
  ].join('\n');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ids = process.argv[2]
    ? [process.argv[2]]
    : fs
        .readdirSync(path.join(root, 'houses'))
        .filter(d => fs.existsSync(path.join(root, 'houses', d, 'house.js')));
  for (const id of ids)
    try {
      console.log(report(id, await checkHouse(id)));
    } catch (e) {
      console.log(`${id}: does not build\n${e.stack}`);
      process.exitCode = 1;
    }
}
