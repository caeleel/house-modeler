// Houses backed up to the user's own GitHub: connect once, then each house gets a private repo there. So far only a trial (`node server/github.mjs <client id>`), to see what GitHub allows; the viewer does not use it yet.
// By way of a GitHub App and its device flow (a code typed in on github.com): that needs no secret of ours and no address GitHub can call back.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
const run = promisify(execFile),
  wait = s => new Promise(r => setTimeout(r, s * 1000));

async function login(where, data) {
  const r = await fetch(`https://github.com/login/${where}`, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!r.ok) throw new Error(`GitHub answered ${r.status} to ${where}`);
  return r.json();
}
export async function askCode(client_id) {
  const o = await login('device/code', { client_id });
  if (!o.device_code) throw new Error(o.error_description || o.error || 'no code from GitHub');
  return o;
}
// waits until the user has typed the code: { access_token, refresh_token, expires_in, ... }
export async function awaitToken(client_id, { device_code, interval = 5, expires_in = 900 }) {
  const end = Date.now() + expires_in * 1000;
  while (Date.now() < end) {
    await wait(interval);
    const o = await login('oauth/access_token', {
      client_id,
      device_code,
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
    });
    if (o.access_token) return o;
    if (o.error === 'slow_down') interval = o.interval || interval + 5;
    else if (o.error !== 'authorization_pending') throw new Error(o.error_description || o.error);
  }
  throw new Error('the code has run out');
}
export async function renew(client_id, refresh_token) {
  const o = await login('oauth/access_token', {
    client_id,
    refresh_token,
    grant_type: 'refresh_token',
  });
  if (!o.access_token) throw new Error(o.error_description || o.error || 'not renewed');
  return o;
}
export async function api(token, route, data) {
  const r = await fetch(`https://api.github.com${route}`, {
      method: data ? 'POST' : 'GET',
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
        'user-agent': 'house-modeler',
      },
      body: data && JSON.stringify(data),
    }),
    o = await r.json().catch(() => ({}));
  if (!r.ok)
    throw new Error(
      [`GitHub answered ${r.status}: ${o.message}`, ...(o.errors || []).map(e => e.message)].join(
        '; ',
      ),
    );
  return o;
}
export const createRepo = (token, name) => api(token, '/user/repos', { name, private: true });
// Only with this token: sign-ins stored on the computer stay out of it. It goes by way of the environment, as a command line can be read by every program
export function push(token, dir, url) {
  const set = [
    ['credential.helper', ''],
    [
      'http.https://github.com/.extraheader',
      `Authorization: Basic ${Buffer.from(`x-access-token:${token}`).toString('base64')}`,
    ],
  ];
  const env = {
    ...process.env,
    GIT_TERMINAL_PROMPT: '0',
    GIT_CONFIG_COUNT: String(set.length),
  };
  set.forEach(([k, v], i) => {
    env[`GIT_CONFIG_KEY_${i}`] = k;
    env[`GIT_CONFIG_VALUE_${i}`] = v;
  });
  return run('git', ['-C', dir, 'push', url, 'refs/heads/*:refs/heads/*'], { env });
}

async function trial(id) {
  const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))),
    step = async (what, f) => {
      try {
        const o = await f();
        console.log(`ok      ${what}`);
        return o;
      } catch (e) {
        console.log(`FAILED  ${what}: ${e.stderr || e.message}`);
        throw e;
      }
    };
  const code = await step('ask for a code', () => askCode(id));
  console.log(`\nOpen ${code.verification_uri} and type in ${code.user_code}\n`);
  let t = await step('connect', () => awaitToken(id, code));
  if (t.refresh_token)
    t = await step('renew the access without a secret', () => renew(id, t.refresh_token));
  else console.log('note    the access does not expire, so there was nothing to renew');
  const all = async () =>
    (await api(t.access_token, '/user/installations')).installations.map(
      i => `${i.account.login}: ${i.repository_selection} repositories`,
    );
  console.log(
    `note    installed on ${(await step('ask where it is installed', all)).join(', ') || 'nothing'}`,
  );
  const repo = await step('create a private repo', () =>
    createRepo(t.access_token, `house-modeler-trial-${Date.now().toString(36)}`),
  );
  console.log(`note    ${repo.html_url}, private: ${repo.private}`);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'house-'));
  try {
    fs.cpSync(path.join(root, 'houses/sample'), d, { recursive: true });
    const git = (...a) => run('git', ['-C', d, ...a]);
    await git('init', '-q', '-b', 'main');
    await git('add', '-A');
    await git(
      ...['-c', 'user.name=House modeler', '-c', 'user.email=trial@example.invalid'],
      ...['-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'The sample house'],
    );
    await step('push the sample house', () => push(t.access_token, d, repo.clone_url));
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
  await step('read it back', () =>
    api(t.access_token, `/repos/${repo.full_name}/contents/house.js`),
  );
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const id = process.argv[2];
  if (!id) console.log('node server/github.mjs <client id of the GitHub App>');
  else await trial(id).catch(() => (process.exitCode = 1));
}
