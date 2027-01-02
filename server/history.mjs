// The history of a house: its own git repo, read and changed through git. Looking at an old version reads it out of git (`show`, `infoAt`) and leaves the files alone; only `change` and `step` touch them.
// Two kinds of commits (user). Versions, which the user names and the History column lists: "[VERSION] what they wrote". Steps, which make themselves: one for each message Claude answered, one for each edit in the page; undo and redo walk along them, versions included, and the column leaves them out. A commit made by hand in a terminal is no step, so it is listed too.
// Nothing is ever taken out of the history: undo and redo add a commit with the files as they were. The last lines of a message say what it is: "Step: edit | undo | redo"; "State: <hash>" = the files are again those of that commit; "Redo-to: <hash>" = how far redo can go. So a new change, which has no Redo-to, ends redo by itself.
import fs from 'fs';
import path from 'path';
import { execFile, spawn } from 'child_process';
const HASH = /^[0-9a-f]{40}$/,
  NAME = /^[a-z0-9][a-z0-9-]{0,59}$/,
  fail = (code, m) => {
    throw Object.assign(new Error(m), { code });
  };
const git = (d, args, max = 64e6) =>
    new Promise((res, rej) =>
      execFile(
        'git',
        ['--no-optional-locks', '-C', d, ...args],
        {
          maxBuffer: max,
          timeout: 60000,
          env: {
            ...Object.fromEntries(
              Object.entries(process.env).filter(
                ([k]) => !/^GIT_(DIR|WORK_TREE|INDEX_FILE|PREFIX)$/.test(k),
              ),
            ),
            GIT_TERMINAL_PROMPT: '0',
            LC_ALL: 'C',
          },
        },
        (e, out, err) =>
          e
            ? rej(
                Object.assign(
                  new Error((err || e.message).trim().split('\n').slice(0, 4).join(' ')),
                  { code: 422, exit: e.code },
                ),
              )
            : res(out),
      ),
    ),
  quiet = (d, args) =>
    git(d, args).then(
      s => s.trim(),
      () => '',
    );
// a house without a repo of its own lies inside the tool's: that one must never be touched from here
const own = d => fs.existsSync(path.join(d, '.git'));
const toolOwns = async d => !!(await quiet(d, ['ls-files', '--', '.'])); // the sample house
export const branchOf = d => {
  try {
    return (
      fs.readFileSync(path.join(d, '.git/HEAD'), 'utf8').match(/^ref: refs\/heads\/(.+)/)?.[1] ||
      null
    );
  } catch {
    return null;
  }
};
const unsaved = async d =>
  (await git(d, ['status', '--porcelain', '-z', '-uall', '--no-renames']))
    .split('\0')
    .filter(Boolean)
    .map(l => l.slice(3));

const TAG = '[VERSION] ',
  bare = t => (t.startsWith(TAG) ? t.slice(TAG.length) : t),
  LINE =
    '--format=%H%x1f%ct%x1f%s%x1f%T%x1f%P%x1f%(trailers:key=Step,valueonly,separator=%x2C)%x1f%(trailers:key=State,valueonly,separator=%x2C)%x1f%(trailers:key=Redo-to,valueonly,separator=%x2C)%x1e';
const commits = async (d, ...args) =>
  (await git(d, ['log', LINE, ...args]))
    .split('\x1e')
    .map(s => s.trim())
    .filter(Boolean)
    .map(s => {
      const [hash, at, text, tree, parents, step, state, redo] = s.split('\x1f');
      return {
        hash,
        at: at * 1000,
        text: bare(text),
        tree,
        parent: parents.split(' ')[0],
        step: !!step,
        state,
        redo,
      };
    });
// where the house stands on the line of its changes: the one that undo takes back, the one before it, and the one redo brings again. Undone commits and bare version names change no file, so they are no stops of their own
async function line(d) {
  if (!(await quiet(d, ['rev-parse', '--verify', '-q', 'HEAD']))) return {};
  const l = await commits(d, '--first-parent', '-3000'),
    by = new Map(l.map(c => [c.hash, c])),
    real = c => c && (by.get(c.state) || c),
    prev = c => {
      let p = real(by.get(c.parent));
      for (let i = 0; p && p.tree === c.tree && i < l.length; i++) p = real(by.get(p.parent));
      return p;
    };
  const head = l[0],
    cur = real(head),
    back = prev(cur);
  let on = null;
  if (head.redo) {
    let x = by.get(head.redo);
    for (let i = 0; x && i < l.length; i++) {
      const p = prev(x);
      if (p?.hash === cur.hash) {
        on = x;
        break;
      }
      x = p;
    }
  }
  return { head, cur, back, on, tip: head.redo || cur.hash };
}
// what undo and redo would do now. Changes that are in no commit yet come first, as old as the file touched last
export async function steps(d) {
  if (!own(d)) return { undo: null, redo: null };
  const [{ cur, back, on }, l] = await Promise.all([line(d), unsaved(d)]),
    brief = c => c && { text: c.text, at: c.at };
  if (l.length)
    return {
      undo: cur && {
        text: label(d) || 'the latest changes',
        at: Math.max(
          0,
          ...l.map(f => {
            try {
              return fs.statSync(path.join(d, f)).mtimeMs;
            } catch {
              return 0;
            }
          }),
        ),
      },
      redo: null,
    };
  return { undo: back ? brief(cur) : null, redo: brief(on) || null };
}
// Claude leaves a few words on its change in .step.tmp (kept out of git)
const LABEL = '.step.tmp',
  label = d => {
    try {
      return fs.readFileSync(path.join(d, LABEL), 'utf8').trim().split('\n')[0].slice(0, 160);
    } catch {
      return '';
    }
  };
// all that is not committed yet becomes one step, or only the files `of` accepts; `mine` = it is Claude's, whose own words win over `text`
export const step = (d, text, /** @type {any} */ { of, mine } = {}) =>
  queue(() => keep(d, text, of, mine));
async function keep(d, text, of, mine) {
  if (!own(d) || joining(d) || !branchOf(d)) return false;
  const l = (await unsaved(d)).filter(f => f !== LABEL && (!of || of(f))),
    said = !of && mine !== false && label(d);
  if (!of) fs.rmSync(path.join(d, LABEL), { force: true });
  if (l.length) {
    const some = (...a) =>
      [...Array(Math.ceil(l.length / 500))].map((_, i) => [
        ...a,
        '--',
        ...l.slice(i * 500, i * 500 + 500),
      ]);
    if (of) {
      for (const a of some('add', '-A')) await git(d, ['--literal-pathspecs', ...a]);
      await git(d, [
        '--literal-pathspecs',
        ...QUICK,
        '-m',
        said || text,
        '-m',
        'Step: edit',
        '--',
        ...l,
      ]);
    } else {
      await git(d, ['add', '-A']);
      await git(d, [...QUICK, '-m', said || text, '-m', 'Step: edit']);
    }
  }
  return l.length > 0;
}
const QUICK = ['-c', 'commit.gpgsign=false', 'commit', '-q', '--no-verify'],
  joining = d =>
    ['MERGE_HEAD', 'rebase-merge', 'rebase-apply', 'CHERRY_PICK_HEAD'].some(f =>
      fs.existsSync(path.join(d, '.git', f)),
    );
async function walk(d, what) {
  await keep(d, 'Changes outside the viewer');
  const { head, cur, back, on, tip } = await line(d),
    to = what === 'undo' ? back : on;
  if (!to)
    fail(409, what === 'undo' ? 'There is nothing left to undo.' : 'There is nothing to redo.');
  const text = what === 'undo' ? cur.text : on.text;
  const made = (
    await git(d, [
      'commit-tree',
      to.tree,
      '-p',
      head.hash,
      '-m',
      `${what === 'undo' ? 'Undo' : 'Redo'}: ${text}`,
      '-m',
      `Step: ${what}\nState: ${to.hash}${to.hash === tip ? '' : `\nRedo-to: ${tip}`}`,
    ])
  ).trim();
  await git(d, ['merge', '-q', '--ff-only', made]);
  return text; // refuses rather than writing over a file that changed just now
}

export async function history(d) {
  if (!own(d)) return { tracked: false, tool: await toolOwns(d) };
  const [heads, now] = await Promise.all([
      git(d, [
        'for-each-ref',
        'refs/heads',
        '--sort=-committerdate',
        '--format=%(refname:short)%09%(objectname)',
      ]),
      steps(d),
    ]),
    l = heads
      .trim()
      .split('\n')
      .filter(Boolean)
      .map(s => s.split('\t')),
    main = ['main', 'master'].find(n => l.some(b => b[0] === n)) || l[0]?.[0],
    branch = branchOf(d);
  const plain = ({ hash, at, text }) => ({ hash, at, text }),
    branches = await Promise.all(
      l.map(async ([name, head]) => {
        const mine = name !== main,
          [log, base] = await Promise.all([
            commits(
              d,
              '-4000',
              `refs/heads/${name}`,
              ...(mine ? ['--not', `refs/heads/${main}`] : []),
              '--',
            ),
            mine ? quiet(d, ['merge-base', `refs/heads/${main}`, `refs/heads/${name}`]) : '',
          ]),
          near = base ? await commits(d, '-300', base) : [],
          from = near[0] && { ...near[0], text: (near.find(c => !c.step) || near[0]).text };
        return {
          name,
          head,
          from: from && plain(from),
          loose: log.filter(c => c.step).length,
          commits: log
            .filter(c => !c.step)
            .slice(0, 400)
            .map(plain),
        };
      }),
    );
  // what differs from the last version of the open branch
  const here = branches.find(b => b.name === branch),
    last = here?.commits[0]?.hash || here?.from?.hash,
    names = t => t.split('\0').filter(Boolean),
    changed = last
      ? [
          ...new Set(
            (
              await Promise.all([
                git(d, ['diff', '--name-only', '--no-renames', '-z', last]),
                git(d, ['ls-files', '-o', '--exclude-standard', '-z']),
              ])
            ).flatMap(names),
          ),
        ].filter(f => f !== LABEL)
      : await unsaved(d);
  return {
    tracked: true,
    branch,
    main,
    steps: now,
    unsaved: changed.length,
    files: changed.slice(0, 40),
    now: changed.length ? null : last || null,
    branches: branches.sort((a, b) => Number(b.name === main) - Number(a.name === main)),
  };
}

// one change at a time. what: 'start' | 'save' { note } (a version) | 'undo' | 'redo' | 'branch' { name, from } | 'switch' { name } | 'delete' { name, head } (head = its last commit as the user saw it). Undo and redo answer with the words on the change
let busy = Promise.resolve();
const queue = f => {
  const p = busy.then(f);
  busy = p.catch(() => {});
  return p;
};
export const change = (d, o) => queue(() => doit(d, o));
async function doit(d, { what, note, name, from, head }) {
  if (what === 'start') {
    if (own(d)) fail(409, 'This house already keeps versions.');
    if (await toolOwns(d)) fail(409, 'This house belongs to the tool.');
    const f = path.join(d, '.gitignore');
    if (!fs.existsSync(f)) fs.writeFileSync(f, '.DS_Store\n.*.tmp\n');
    await git(d, ['init', '-b', 'main']);
    return;
  }
  if (!own(d)) fail(409, 'This house keeps no versions yet.');
  if (joining(d))
    fail(409, 'Two versions are being joined right now. That has to be finished first.');
  if (what === 'save') {
    const text = String(note || '')
      .trim()
      .slice(0, 2000);
    if (!text) fail(400, 'Write a few words about what changed.');
    if (!branchOf(d)) fail(409, 'No branch is open. Start one first.');
    const any = await quiet(d, ['rev-parse', '--verify', '-q', 'HEAD']);
    if (any && !(await history(d)).unsaved)
      fail(409, 'Nothing has changed since the last version.');
    if (any) await keep(d, 'Changes outside the viewer');
    // the name alone: what changed is in the steps before it. Undo and redo go on from where they were
    if (any) {
      const { cur, tip } = await line(d);
      await git(d, [
        'commit',
        '--allow-empty',
        '-m',
        TAG + text,
        '-m',
        `State: ${cur.hash}${tip === cur.hash ? '' : `\nRedo-to: ${tip}`}`,
      ]);
    } else {
      await git(d, ['add', '-A']);
      await git(d, ['commit', '-m', TAG + text]);
    }
    return;
  }
  if (what === 'undo' || what === 'redo') return walk(d, what);
  if (typeof name !== 'string' || (what === 'branch' && !NAME.test(name)))
    fail(400, 'Use letters, numbers and dashes for the name.');
  const there = !!(await quiet(d, ['rev-parse', '--verify', '-q', `refs/heads/${name}`])),
    clean = () => keep(d, 'Changes outside the viewer');
  if (what === 'branch') {
    if (there) fail(409, `There is already a branch called "${name}".`);
    if (!(await quiet(d, ['rev-parse', '--verify', '-q', 'HEAD'])))
      fail(409, 'Save a first version before starting a branch.');
    if (from) {
      if (!HASH.test(from)) fail(400, 'unknown version');
      await clean();
    }
    await git(d, ['switch', '-c', name, ...(from ? [from] : [])]);
    return;
  } // from now on: unsaved changes come along
  if (what === 'switch') {
    if (!there) fail(404, `There is no branch called "${name}".`);
    await clean();
    await git(d, ['switch', name]);
    return;
  }
  if (what === 'delete') {
    // never the open or the main one. Its last version stays findable under refs/deleted, so git keeps everything in it and a branch deleted by mistake can be brought back
    if (!there) fail(404, `There is no branch called "${name}".`);
    const h = await history(d);
    if (name === h.branch) fail(409, 'You are on this branch. Switch to another one first.');
    if (name === h.main) fail(409, 'The main branch cannot be deleted.');
    if (!HASH.test(head || '') || head !== h.branches.find(b => b.name === name)?.head)
      fail(409, 'This branch has changed meanwhile. Look at it again first.');
    await git(d, ['update-ref', `refs/deleted/${head.slice(0, 12)}/${name}`, head]);
    await git(d, ['branch', '-D', '--', name]);
    return;
  }
  fail(400, 'bad request');
}

// ---- a house from elsewhere: a public repo, by its link
// what people paste: the clone link, the page of the repo or of one of its branches, also without https://, and the ssh form
export function repoOf(link) {
  let t = String(link || '')
    .trim()
    .replace(/^git@([\w.-]+):/, 'https://$1/')
    .replace(/^ssh:\/\/git@/, 'https://');
  if (!t || t.length > 400 || /[\s\\]/.test(t)) fail(400, 'Paste the link of a git repository.');
  if (!/^[a-z][a-z+.-]*:/i.test(t)) t = `https://${t}`;
  let u;
  try {
    u = new URL(t);
  } catch {
    fail(400, 'That is not a link.');
  }
  if (u.protocol !== 'https:') fail(400, 'The link has to start with https://.');
  if (u.username || u.password)
    fail(400, 'Leave names and passwords out of the link: only public repositories can be added.');
  const [, where, rest = ''] = u.pathname
      .replace(/\/+$/, '')
      .match(/^(.*?)(?:\/(?:-\/)?tree\/(.+))?$/),
    name = where
      .split('/')
      .pop()
      .replace(/\.git$/i, '');
  if (!name || where.split('/').length < 3)
    fail(400, 'The link should name one repository, as in https://github.com/someone/their-house.');
  return {
    url: `https://${u.host}${where.replace(/\.git$/i, '')}.git`,
    name,
    branch: decodeURIComponent(rest),
  };
}
export const sourceOf = async d => {
  if (!own(d)) return null;
  try {
    return repoOf(await quiet(d, ['remote', 'get-url', 'origin'])).url.toLowerCase();
  } catch {
    return null;
  }
};
// into a new folder `to`. Only over https and without the user's stored sign-ins; links to files outside the folder are written as plain text
export async function fetchRepo({ url, branch }, to) {
  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/.test(k))),
    GIT_TERMINAL_PROMPT: '0',
    GIT_ALLOW_PROTOCOL: 'https',
    GIT_LFS_SKIP_SMUDGE: '1',
    LC_ALL: 'C',
  };
  await new Promise((res, rej) =>
    execFile(
      'git',
      [
        '-c',
        'credential.helper=',
        '-c',
        'core.askPass=',
        'clone',
        '-q',
        '--no-recurse-submodules',
        '-c',
        'core.symlinks=false',
        '--',
        url,
        to,
      ],
      { env, timeout: 15 * 60000, maxBuffer: 1e7 },
      (e, _, err) =>
        !e
          ? res(undefined)
          : rej(
              Object.assign(
                new Error(
                  e.killed
                    ? 'That took too long.'
                    : /could not read Username|Authentication failed|not found|terminal prompts disabled/i.test(
                          err,
                        )
                      ? 'There is no public repository at that link.'
                      : /Could not resolve host|unable to access/i.test(err)
                        ? 'Could not reach that site.'
                        : `Git could not get it: ${(err || e.message).trim().split('\n').pop().slice(0, 200)}`,
                ),
                { code: 422 },
              ),
            ),
    ),
  );
  // the other branches too, or History would only show one
  const here = branchOf(to),
    all = (await git(to, ['for-each-ref', 'refs/remotes/origin', '--format=%(refname:lstrip=3)']))
      .trim()
      .split('\n')
      .filter(b => b && b !== 'HEAD');
  for (const b of all)
    if (b !== here) await git(to, ['branch', '-q', '--track', '--', b, `refs/remotes/origin/${b}`]);
  if (branch) {
    if (!all.includes(branch)) fail(404, `That repository has no branch called "${branch}".`);
    if (branch !== here) await git(to, ['switch', '-q', branch]);
  }
}

// ---- an old version. A file in it, straight out of git
export function show(d, at, file, r, head) {
  if (!own(d) || !HASH.test(at)) return Promise.resolve(false);
  return new Promise(res => {
    const p = spawn('git', ['-C', d, 'cat-file', 'blob', `${at}:${file}`], {
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    let on = false;
    p.on('error', () => (on ? r.destroy() : res(false)));
    p.stdout.once('data', c => {
      on = true;
      r.writeHead(200, head);
      r.write(c);
      p.stdout.pipe(r);
      res(true);
    });
    p.on('close', code => {
      if (!on && !code) {
        on = true;
        r.writeHead(200, head);
        r.end();
        res(true);
      } else if (!on) res(false);
    });
    r.on('close', () => p.kill());
  });
}
export async function infoAt(d, at) {
  // names of the files, and a reader for the small ones
  if (!own(d) || !HASH.test(at)) fail(404, 'unknown version');
  const names = (await git(d, ['ls-tree', '-r', '-z', '--name-only', at]))
      .split('\0')
      .filter(Boolean),
    text = f =>
      names.includes(f) ? git(d, ['cat-file', 'blob', `${at}:${f}`]) : Promise.resolve('');
  return {
    names,
    text,
    json: async (f, other) => {
      try {
        return JSON.parse(await text(f));
      } catch {
        return other;
      }
    },
  };
}
