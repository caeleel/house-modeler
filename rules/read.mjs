// What Claude is told, taken apart for the page: the files, when each is loaded, their sentences, and which of those look like dead weight. Only hints: whether a sentence can go is for a person to say
import fs from 'fs';
import path from 'path';
import { createHash } from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';

export const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const run = promisify(execFile),
  git = async (...a) =>
    (await run('git', ['-C', root, ...a], { maxBuffer: 5e7 })).stdout.split('\n').filter(Boolean),
  CODE = /\.(m?js|json|html|css|sh|swift|metal|cpp|mm|h)$/,
  LONG = 600, // letters in one sentence
  ALIKE = 0.5; // share of words two sentences have in common
export const tokens = n => Math.round(n / 4); // about; what a model really counts differs a little
export const hash = s => createHash('sha256').update(s).digest('hex').slice(0, 16);

// name -> { group, full }. Notes of houses are only looked at here: a house has its own history
export function files() {
  const out = new Map([['CLAUDE.md', 'always']]),
    dir = path.join(root, '.claude/rules');
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).sort() : [])
    if (f.endsWith('.md')) out.set(`.claude/rules/${f}`, 'topic');
  for (const h of fs.readdirSync(path.join(root, 'houses')).sort())
    for (const f of ['CLAUDE.md', 'NOTES.md'])
      if (fs.existsSync(path.join(root, 'houses', h, f))) out.set(`houses/${h}/${f}`, 'house');
  return out;
}
export const read = name => fs.readFileSync(path.join(root, name), 'utf8');

// the lines of the header between --- and ---, and the patterns in it
export function header(text) {
  const l = text.split('\n'),
    end = l[0] === '---' ? l.indexOf('---', 1) : -1;
  if (end < 0) return { end: 0, paths: [] };
  const paths = l
    .slice(1, end)
    .map(s => s.match(/^\s+- ['"]?(.+?)['"]?\s*$/)?.[1])
    .filter(Boolean);
  return { end: end + 1, paths };
}
// sentences as they stand in the file: { from, to (not included), text, kind }. One that runs over several lines is one piece
export function pieces(text) {
  const l = text.split('\n'),
    out = [];
  let code = false;
  for (let i = header(text).end; i < l.length; i++) {
    const s = l[i],
      fence = /^\s*```/.test(s);
    if (fence || code) {
      if (fence) code = !code;
      out.push({ from: i, to: i + 1, text: s, kind: 'code' });
      continue;
    }
    if (!s.trim()) continue;
    if (/^#+ /.test(s)) {
      out.push({ from: i, to: i + 1, text: s, kind: 'heading' });
      continue;
    }
    if (/^\s*\|/.test(s)) {
      out.push({ from: i, to: i + 1, text: s, kind: 'table' });
      continue;
    }
    let to = i + 1;
    while (
      to < l.length &&
      !/[.:!?|]['"`)*]*$/.test(l[to - 1].trimEnd()) &&
      l[to].trim() &&
      !/^\s*([-*] |\d+\. |#|\||```)/.test(l[to])
    )
      to++;
    out.push({ from: i, to, text: l.slice(i, to).join('\n'), kind: 'text' });
    i = to - 1;
  }
  return out;
}

const wordsOf = s =>
  new Set(
    s
      .replace(/`[^`]*`/g, ' ')
      .toLowerCase()
      .match(/[a-z]{4,}/g) || [],
  );
// every file name there is, and every word in the tool's own code
async function known() {
  const tracked = [
      ...new Set(await git('ls-files', '--cached', '--others', '--exclude-standard')),
    ].filter(f => fs.existsSync(path.join(root, f))),
    all = [...tracked],
    words = new Set();
  for (const h of fs.readdirSync(path.join(root, 'houses')))
    for (const f of fs.globSync('{*,{rooms,reference,stills,working}/*}', {
      cwd: path.join(root, 'houses', h),
    }))
      all.push(`houses/${h}/${f}`);
  for (const f of tracked)
    if (CODE.test(f) && f !== 'package-lock.json' && !f.startsWith('rules/'))
      for (const w of read(f).match(/[A-Za-z_$][\w$]*/g) || []) words.add(w);
  return { tracked, all: [...new Set(all)], words };
}
// names in `backticks` that lead nowhere any more
function gone(text, { all, words }) {
  const out = [];
  for (const [, s] of text.matchAll(/`([^`\n]+)`/g)) {
    if (/[<>*\s@:$]|^\/|^\.|^http/.test(s)) continue;
    if (/\.(m?js|json|html|css|md|sh)$/.test(s)) {
      const fits = f =>
        path.matchesGlob(f, s) || path.matchesGlob(f, `**/${s}`) || words.has(path.parse(s).name);
      if (!all.some(fits)) out.push(s);
    } else if (/^[A-Za-z_]\w{3,}(\(\))?$/.test(s) && !words.has(s.replace('()', ''))) out.push(s);
  }
  return [...new Set(out)];
}
// how all of it together has grown: { date, size } for each day something changed
async function growth() {
  const days = new Map();
  for (const c of await git(
    'log',
    '--format=%h %ad',
    '--date=short',
    '--',
    'CLAUDE.md',
    '.claude/rules',
  )) {
    const [id, day] = c.split(' ');
    if (!days.has(day)) days.set(day, id);
  }
  const list = await Promise.all(
    [...days].map(async ([date, id]) => ({
      date,
      size: (await git('ls-tree', '-lr', id, 'CLAUDE.md', '.claude/rules')).reduce(
        (n, l) => n + +l.split(/\s+/)[3],
        0,
      ),
    })),
  );
  return list.reverse();
}

export async function survey() {
  const k = await known(),
    changed = new Set(
      (await git('status', '--porcelain', '--', 'CLAUDE.md', '.claude')).map(l => l.slice(3)),
    ),
    list = [...files()].map(([name, group]) => {
      const text = read(name),
        { paths } = header(text);
      return {
        name,
        group,
        hash: hash(text),
        size: text.length,
        changed: changed.has(name),
        paths: paths.map(p => ({ p, n: k.all.filter(f => path.matchesGlob(f, p)).length })),
        pieces: pieces(text).map(p => ({ ...p, hints: [] })),
      };
    });
  const told = list.filter(f => f.group !== 'house'),
    said = told.flatMap(f =>
      f.pieces
        .filter(p => p.kind === 'text')
        .map(p => ({ f, p, w: wordsOf(p.text) }))
        .filter(q => q.w.size >= 7),
    );
  for (const f of list)
    for (const p of f.pieces) {
      if (p.kind !== 'text') continue;
      if (/\(([^()]*[,;] )?user\b/.test(p.text)) p.wish = true;
      if (p.text.length > LONG) p.hints.push({ t: 'long', text: `${p.text.length} letters` });
      if (f.group === 'house') continue;
      const g = gone(p.text, k);
      if (g.length) p.hints.push({ t: 'gone', text: g.join(', ') });
    }
  for (let i = 0; i < said.length; i++)
    for (let j = i + 1; j < said.length; j++) {
      const a = said[i],
        b = said[j],
        both = [...a.w].filter(w => b.w.has(w)).length;
      if (both / (a.w.size + b.w.size - both) < ALIKE) continue;
      a.p.hints.push({
        t: 'twice',
        text: b.p.text.trim().slice(0, 120),
        file: b.f.name,
        at: b.p.from,
      });
      b.p.hints.push({
        t: 'twice',
        text: a.p.text.trim().slice(0, 120),
        file: a.f.name,
        at: a.p.from,
      });
    }
  // what comes along when one file is worked on: the dearest of each kind
  const rules = list.filter(f => f.group === 'topic'),
    sets = new Map();
  for (const f of k.all) {
    const r = rules.filter(q => q.paths.some(({ p }) => path.matchesGlob(f, p)));
    if (!r.length) continue;
    const key = r.map(q => q.name).join();
    if (!sets.has(key))
      sets.set(key, {
        file: f,
        rules: r.map(q => q.name),
        size: r.reduce((n, q) => n + q.size, 0),
      });
  }
  return {
    files: list,
    loads: [...sets.values()].sort((a, b) => b.size - a.size).slice(0, 6),
    growth: await growth(),
  };
}

// ---------- changes, as pure functions on the text
// Without the first line of a list entry, the next line of it takes over its dash
export function without(text, from, to) {
  const l = text.split('\n'),
    dash = l[from].match(/^(\s*)- /);
  l.splice(from, to - from);
  if (dash && l[from]?.startsWith(`${dash[1]}  `) && !/^\s*([-*] |\d+\. )/.test(l[from]))
    l[from] = `${dash[1]}- ${l[from].slice(dash[1].length + 2)}`;
  if (!l[from]?.trim() && !l[from - 1]?.trim() && from > 0) l.splice(from, 1);
  return l.join('\n');
}
export function instead(text, from, to, put) {
  const l = text.split('\n');
  l.splice(from, to - from, ...put.replace(/\s+$/, '').split('\n'));
  return l.join('\n');
}
// at the end of another file
export function added(text, piece) {
  const l = piece.split('\n'),
    dent = l[0].match(/^\s*/)[0].length;
  return `${text.trimEnd()}\n\n${l.map(s => s.slice(Math.min(dent, s.match(/^\s*/)[0].length))).join('\n')}\n`;
}
