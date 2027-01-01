// The versions of a house, for the History tab: its own git repo, read and changed through git. Looking at an old version reads it out of git (`show`, `infoAt`) and leaves the files alone; only `change` touches them.
import fs from 'fs'; import path from 'path'; import { execFile, spawn } from 'child_process';
const HASH = /^[0-9a-f]{40}$/, NAME = /^[a-z0-9][a-z0-9-]{0,59}$/, fail = (code, m) => { throw Object.assign(new Error(m), { code }); };
const git = (d, args, max = 64e6) => new Promise((res, rej) => execFile('git', ['--no-optional-locks', '-C', d, ...args], { maxBuffer: max, timeout: 60000, env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_(DIR|WORK_TREE|INDEX_FILE|PREFIX)$/.test(k))), GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' } }, (e, out, err) => e ? rej(Object.assign(new Error((err || e.message).trim().split('\n').slice(0, 4).join(' ')), { code: 422, exit: e.code })) : res(out))), quiet = (d, args) => git(d, args).then(s => s.trim(), () => '');
// a house without a repo of its own lies inside the tool's: that one must never be touched from here
const own = d => fs.existsSync(path.join(d, '.git'));
const toolOwns = async d => !!await quiet(d, ['ls-files', '--', '.']); // the sample house
export const branchOf = d => { try { return fs.readFileSync(path.join(d, '.git/HEAD'), 'utf8').match(/^ref: refs\/heads\/(.+)/)?.[1] || null; } catch { return null; } };
const unsaved = async d => (await git(d, ['status', '--porcelain', '-z', '-uall', '--no-renames'])).split('\0').filter(Boolean).map(l => l.slice(3));

export async function history(d) {
  if (!own(d)) return { tracked: false, tool: await toolOwns(d) }; const [heads, changed] = await Promise.all([git(d, ['for-each-ref', 'refs/heads', '--sort=-committerdate', '--format=%(refname:short)%09%(objectname)']), unsaved(d)]), l = heads.trim().split('\n').filter(Boolean).map(s => s.split('\t')), main = ['main', 'master'].find(n => l.some(b => b[0] === n)) || l[0]?.[0], branch = branchOf(d);
  const branches = await Promise.all(l.map(async ([name, head]) => { const mine = name !== main, [log, base] = await Promise.all([git(d, ['log', '-400', '--format=%H%x1f%ct%x1f%s%x1e', `refs/heads/${name}`, ...mine ? ['--not', `refs/heads/${main}`] : [], '--']), mine ? quiet(d, ['merge-base', `refs/heads/${main}`, `refs/heads/${name}`]) : '']); return { name, head, base, commits: log.split('\x1e').map(s => s.trim()).filter(Boolean).map(s => { const [hash, at, text] = s.split('\x1f'); return { hash, at: at * 1000, text }; }) }; }));
  return { tracked: true, branch, main, unsaved: changed.length, files: changed.slice(0, 40), branches: branches.sort((a, b) => (b.name === main) - (a.name === main)) };
}

// one change at a time. what: 'start' | 'save' { note } | 'branch' { name, from } | 'switch' { name } | 'delete' { name, head } (head = its last version as the user saw it)
let busy = Promise.resolve(); export const change = (d, o) => { const p = busy.then(() => doit(d, o)); busy = p.catch(() => { }); return p; };
async function doit(d, { what, note, name, from, head }) {
  if (what === 'start') { if (own(d)) fail(409, 'This house already keeps versions.'); if (await toolOwns(d)) fail(409, 'This house belongs to the tool.'); const f = path.join(d, '.gitignore'); if (!fs.existsSync(f)) fs.writeFileSync(f, '.DS_Store\n.*.tmp\n'); await git(d, ['init', '-b', 'main']); return; }
  if (!own(d)) fail(409, 'This house keeps no versions yet.'); if (['MERGE_HEAD', 'rebase-merge', 'rebase-apply', 'CHERRY_PICK_HEAD'].some(f => fs.existsSync(path.join(d, '.git', f)))) fail(409, 'Two versions are being joined right now. That has to be finished first.');
  if (what === 'save') { const text = String(note || '').trim().slice(0, 2000); if (!text) fail(400, 'Write a few words about what changed.'); if (!(await unsaved(d)).length) fail(409, 'Nothing has changed since the last version.'); if (!branchOf(d)) fail(409, 'No branch is open. Start one first.'); await git(d, ['add', '-A']); await git(d, ['commit', '-m', text]); return; }
  if (typeof name !== 'string' || what === 'branch' && !NAME.test(name)) fail(400, 'Use letters, numbers and dashes for the name.'); const there = !!await quiet(d, ['rev-parse', '--verify', '-q', `refs/heads/${name}`]), clean = async () => { const n = (await unsaved(d)).length; if (n) fail(409, `${n} file${n > 1 ? 's have' : ' has'} changes that are not saved. Save a version first.`); };
  if (what === 'branch') { if (there) fail(409, `There is already a branch called "${name}".`); if (!await quiet(d, ['rev-parse', '--verify', '-q', 'HEAD'])) fail(409, 'Save a first version before starting a branch.'); if (from) { if (!HASH.test(from)) fail(400, 'unknown version'); await clean(); } await git(d, ['switch', '-c', name, ...from ? [from] : []]); return; } // from now on: unsaved changes come along
  if (what === 'switch') { if (!there) fail(404, `There is no branch called "${name}".`); await clean(); await git(d, ['switch', name]); return; }
  if (what === 'delete') { // never the open or the main one. Its last version stays findable under refs/deleted, so git keeps everything in it and a branch deleted by mistake can be brought back
    if (!there) fail(404, `There is no branch called "${name}".`); const h = await history(d); if (name === h.branch) fail(409, 'You are on this branch. Switch to another one first.'); if (name === h.main) fail(409, 'The main branch cannot be deleted.');
    if (!HASH.test(head || '') || head !== h.branches.find(b => b.name === name)?.head) fail(409, 'This branch has changed meanwhile. Look at it again first.'); await git(d, ['update-ref', `refs/deleted/${head.slice(0, 12)}/${name}`, head]); await git(d, ['branch', '-D', '--', name]); return;
  } fail(400, 'bad request');
}

// ---- an old version. A file in it, straight out of git
export function show(d, at, file, r, head) {
  if (!own(d) || !HASH.test(at)) return Promise.resolve(false); return new Promise(res => { const p = spawn('git', ['-C', d, 'cat-file', 'blob', `${at}:${file}`], { stdio: ['ignore', 'pipe', 'ignore'] }); let on = false; p.on('error', () => on ? r.destroy() : res(false)); p.stdout.once('data', c => { on = true; r.writeHead(200, head); r.write(c); p.stdout.pipe(r); res(true); }); p.on('close', code => { if (!on && !code) { on = true; r.writeHead(200, head); r.end(); res(true); } else if (!on) res(false); }); r.on('close', () => p.kill()); });
}
export async function infoAt(d, at) { // names of the files, and a reader for the small ones
  if (!own(d) || !HASH.test(at)) fail(404, 'unknown version'); const names = (await git(d, ['ls-tree', '-r', '-z', '--name-only', at])).split('\0').filter(Boolean), text = f => names.includes(f) ? git(d, ['cat-file', 'blob', `${at}:${f}`]) : Promise.resolve('');
  return { names, text, json: async (f, other) => { try { return JSON.parse(await text(f)); } catch { return other; } } };
}
