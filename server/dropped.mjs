// Files dropped on Claude Code's window in the page (app/prompt.js). A browser does not tell where a file lies, so a copy is kept here for Claude to open, and its path goes into the terminal.
// They stand in .viewer/dropped/ (not in git, never served) and go after a week; what belongs to a house Claude copies to its reference/.
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { randomUUID } from 'crypto';
import { pipeline } from 'stream/promises';
import { fileURLToPath } from 'url';
const dir = path.join(
    path.dirname(path.dirname(fileURLToPath(import.meta.url))),
    '.viewer/dropped',
  ),
  WEEK = 7 * 864e5,
  MOST = 300e6;

function clear() {
  for (const n of fs.readdirSync(dir)) {
    const f = path.join(dir, n);
    if (Date.now() - fs.statSync(f).mtimeMs > WEEK) fs.rmSync(f, { recursive: true, force: true });
  }
}
// each in a folder of its own, so it keeps its name
export async function keepDropped(q, name) {
  const plain =
      path
        .basename(name || '')
        .normalize('NFC')
        .replace(/[^\p{L}\p{N}._-]+/gu, '-')
        .replace(/^[.-]+/, '')
        .slice(-100) || 'file',
    d = path.join(dir, randomUUID().slice(0, 8)),
    f = path.join(d, plain);
  fs.mkdirSync(dir, { recursive: true });
  clear();
  fs.mkdirSync(d);
  let n = 0;
  try {
    await pipeline(
      q,
      async function* (from) {
        for await (const c of from) {
          n += c.length;
          if (n > MOST) throw Object.assign(new Error('that file is over 300 MB'), { code: 413 });
          yield c;
        }
      },
      fs.createWriteStream(f),
    );
  } catch (e) {
    fs.rmSync(d, { recursive: true, force: true });
    throw e;
  }
  // Claude Code takes no HEIC, which is what an iPhone makes; sips is part of macOS, and elsewhere the file stays as it is
  if (/\.hei[cf]$/i.test(f)) {
    const jpg = f.replace(/\.[^.]*$/, '.jpg');
    try {
      await promisify(execFile)('sips', ['-s', 'format', 'jpeg', f, '--out', jpg]);
      return { path: jpg };
    } catch {}
  }
  return { path: f };
}
