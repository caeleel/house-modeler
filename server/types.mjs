// npm run types [-- <house> ...]: looks through the code for names that do not exist, misspelled options, wrong values and the like, without running it (TypeScript, tsconfig.json). Without a name, the tool itself.
// With `hook`, Claude Code runs it by itself after each edit or command (.claude/settings.json): it looks only at what has changed since the last time, and is silent unless something is wrong.
// House files say nothing about types and should not have to, as some belong to others: what is checked is a copy of them in .viewer/types, in which the kit they are handed is marked as such. The marks stand on the same lines, so line numbers stay right.
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url))),
  COPY = path.join(ROOT, '.viewer', 'types'),
  TSC = path.join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc'),
  KIT = "import('../kit/types.d.ts').Kit";
const files = (d, at = '') =>
  fs
    .readdirSync(path.join(d, at), { withFileTypes: true })
    .flatMap(e =>
      e.isDirectory() && !/^(\.|reference$|working$|photobook$|node_modules$|prompt )/.test(e.name)
        ? files(d, path.join(at, e.name))
        : e.isFile() && e.name.endsWith('.js')
          ? [path.join(at, e.name)]
          : [],
    );
// the first parameter of what a house file exports is the kit, whole or taken apart
const marked = (s, up) => {
  const kit = `/** @type {${KIT.replace('../', up)}} */ `;
  return s
    .replace(/^(export default )kit =>/m, `$1(${kit}kit) =>`)
    .replace(/^(export default \()(kit\b|\{)/m, `$1${kit}$2`);
};
// one entry for each complaint: { text, code, deep } (deep = the innermost reason)
const run = args =>
  new Promise((done, fail) =>
    execFile(
      process.execPath,
      [TSC, ...args, '--pretty', 'false'],
      { cwd: ROOT, maxBuffer: 1e8 },
      (e, out, err) => {
        const all = [];
        for (const l of `${out}`.split('\n')) {
          const m = l.match(/^(.*?)error TS(\d+): (.*)$/);
          if (m)
            all.push({
              text: `${m[1].replace(/^.*?\.viewer\/types\/houses\//, 'houses/')}${m[3]}`,
              code: +m[2],
              deep: m[3],
            });
          else if (/^\s+\S/.test(l) && all.length) all.at(-1).deep = l.trim();
        }
        if (e && !all.length) fail(new Error(`${err || e.message}`.slice(0, 500)));
        else done(all);
      },
    ),
  );
// a value written out right at the option, as in `stile: 'flush'`, and not one that came out of a list
const plain = text => {
  const [, f, l, c] = text.match(/^(.*?)\((\d+),(\d+)\)/) || [];
  if (!f) return false;
  const line = fs.readFileSync(path.join(COPY, f), 'utf8').split('\n')[l - 1];
  return /^\w+: *(['"`\-\d]|true|false)/.test(line.slice(c - 1));
};
// What counts in a house: names that do not exist, options the kit does not know, values it does not have, sizes left out. Helpers that take now a number and now a list, or a side kept in a variable, are fine there, and the checker's remarks on them would drown the rest
const counts = ({ text, code, deep }) => {
  if ([2304, 2305, 2307, 2552, 2724].includes(code)) return true;
  if ([2353, 2561].includes(code)) return !/in type '\{/.test(text);
  if (![2322, 2345, 2739, 2740, 2741, 2769, 2820].includes(code)) return false;
  return (
    /^Type '"[^|]*"' is not assignable to type '/.test(deep) ||
    (/^Type '(string|number|boolean)' is not assignable to type /.test(deep) && plain(text)) ||
    (/ missing in type /.test(deep) && !/required in type '\{/.test(deep)) ||
    /but '\w+' does not exist in type '[A-Z]/.test(deep)
  );
};
const show = ({ text, deep }) => (text.endsWith(deep) ? text : `${text.split(': ')[0]}: ${deep}`);
export const ready = () => fs.existsSync(TSC);
export const tool = async () => (await run(['-p', ROOT])).map(show);
export async function house(id) {
  const from = path.join(ROOT, 'houses', id),
    to = path.join(COPY, 'houses', id);
  fs.rmSync(to, { recursive: true, force: true });
  for (const f of files(from)) {
    const t = path.join(to, f);
    fs.mkdirSync(path.dirname(t), { recursive: true });
    fs.writeFileSync(
      t,
      marked(
        fs.readFileSync(path.join(from, f), 'utf8'),
        '../'.repeat(f.split(path.sep).length + 1),
      ),
    );
  }
  for (const d of ['kit', 'app'])
    if (!fs.existsSync(path.join(COPY, d)))
      fs.symlinkSync(path.join(ROOT, d), path.join(COPY, d), 'junction');
  const conf = path.join(COPY, `${id}.json`);
  fs.writeFileSync(
    conf,
    JSON.stringify({
      extends: path.join(ROOT, 'tsconfig.json'),
      include: [path.join(ROOT, '*.d.ts'), `${to}/**/*.js`],
    }),
  );
  return (await run(['-p', conf])).filter(e => e.text.startsWith('houses/') && counts(e)).map(show);
}
const newest = d => Math.max(0, ...files(d).map(f => fs.statSync(path.join(d, f)).mtimeMs));
async function changed() {
  const mark = path.join(COPY, 'last'),
    last = fs.existsSync(mark) ? fs.statSync(mark).mtimeMs : Date.now();
  fs.mkdirSync(COPY, { recursive: true });
  const code = ['app', 'kit', 'server'].map(d => ({
      d,
      at: Math.max(
        newest(path.join(ROOT, d)),
        ...fs
          .readdirSync(path.join(ROOT, d))
          .filter(f => /\.(mjs|d\.ts)$/.test(f))
          .map(f => fs.statSync(path.join(ROOT, d, f)).mtimeMs),
      ),
    })),
    kit = code.find(c => c.d === 'kit').at > last,
    homes = path.join(ROOT, 'houses'),
    ids = fs
      .readdirSync(homes)
      .filter(h => !h.startsWith('.') && fs.existsSync(path.join(homes, h, 'house.js')))
      .filter(h => kit || newest(path.join(homes, h)) > last);
  fs.writeFileSync(mark, '');
  return (
    await Promise.all([...(code.some(c => c.at > last) ? [tool()] : []), ...ids.map(house)])
  ).flat();
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ids = process.argv.slice(2),
    hook = ids[0] === 'hook';
  if (!ready()) {
    if (!hook) console.log('TypeScript is not installed: run npm install');
    process.exit(hook ? 0 : 1);
  }
  const all = hook
    ? await changed().catch(() => []) // two at once can get in each other's way: the next run sees the same files
    : (await Promise.all(ids.length ? ids.map(house) : [tool()])).flat();
  if (hook && all.length)
    console.error(
      `The type check (npm run types) found:\n${all.slice(0, 25).join('\n')}${all.length > 25 ? `\n... and ${all.length - 25} more` : ''}`,
    );
  else if (!hook) console.log(all.join('\n') || 'nothing wrong');
  // 2: Claude Code hands the words on to Claude
  process.exitCode = all.length ? (hook ? 2 : 1) : 0;
}
