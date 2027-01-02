// Videos in Plans, such as a walk through the site: Claude cannot watch one, so ffmpeg (on this computer) takes pictures out of it.
//   look: small pictures spread over a stretch of it, on one sheet, each with its time; keeps nothing
//   keep: full pictures of chosen moments, put into stills/<name of the video>/, where the page shows them under the player
// tools.mjs runs this file as a program for each call: node server/video.mjs '{"what":"look","house":"...","file":"..."}'
import { execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import fs from 'fs';
import path from 'path';
import os from 'os';
const run = promisify(execFile),
  HOUSES = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'houses');
export const VIDEO = /\.(mov|mp4|m4v|webm)$/i,
  STILL = /^(\d+)m(\d\d\.\d)s(?: (.*))?\.jpg$/; // 0m12.4s Kitchen from the door.jpg
export const when = f => {
  const m = f.match(STILL);
  return m ? m[1] * 60 + +m[2] : 0;
};
const tool = name =>
  ['/opt/homebrew/bin', '/usr/local/bin']
    .map(d => path.join(d, name))
    .find(f => fs.existsSync(f)) || name;
const ff = (name, args) =>
  run(tool(name), args, { maxBuffer: 6e7 }).catch(e => {
    throw new Error(
      e.code === 'ENOENT'
        ? 'Taking pictures out of a video needs ffmpeg. On a Mac: brew install ffmpeg'
        : `ffmpeg: ${(e.stderr || e.message).trim().split('\n').slice(-3).join(' ')}`,
    );
  });
const grab = (...a) => ff('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...a]);
const pool = async (l, n, f) => {
  const out = [];
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < l.length) {
        const k = i++;
        out[k] = await f(l[k], k);
      }
    }),
  );
  return out;
};
const secs = v => {
  if (typeof v === 'number') return v;
  const m = String(v)
    .trim()
    .match(/^(?:(\d+):)?(?:(\d+):)?(\d+(?:\.\d+)?)$/);
  if (!m) throw new Error(`"${v}" is not a time; write seconds, or 1:23.5`);
  return String(v)
    .split(':')
    .reduce((a, p) => a * 60 + +p, 0);
};
const clock = t => {
  const d = Math.round(t * 10);
  return `${Math.floor(d / 600)}:${((d % 600) / 10).toFixed(1).padStart(4, '0')}`;
};

async function facts(file) {
  const j = JSON.parse(
      (
        await ff('ffprobe', [
          '-v',
          'error',
          '-show_entries',
          'format=duration:stream=codec_type,codec_name,width,height,color_transfer:stream_side_data=rotation',
          '-of',
          'json',
          file,
        ])
      ).stdout,
    ),
    v = j.streams.find(s => s.codec_type === 'video'),
    long = +j.format.duration;
  if (!v || !(long > 0)) throw new Error('there is no picture in that file');
  const turned = Math.abs(v.side_data_list?.find(s => s.rotation)?.rotation || 0) % 180 === 90,
    hdr = /arib-std-b67|smpte2084/.test(v.color_transfer || '');
  // phones film in HDR; taken as it is, a still comes out pale and gray
  return {
    long,
    wide: turned ? v.height : v.width,
    high: turned ? v.width : v.height,
    sound: j.streams.some(s => s.codec_type === 'audio'),
    hdr,
    tone: hdr
      ? 'zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=mobius:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p,'
      : '',
  };
}
async function look(src, { from, to, count = 20 }) {
  const f = await facts(src),
    a = Math.max(0, secs(from ?? 0)),
    b = Math.min(f.long, secs(to ?? f.long));
  if (!(b > a)) throw new Error(`the video is ${clock(f.long)} long`);
  const n = Math.max(1, Math.min(30, Math.round(count))),
    times = Array.from({ length: n }, (_, i) => a + ((b - a) * (i + 0.5)) / n),
    d = fs.mkdtempSync(path.join(os.tmpdir(), 'video-'));
  try {
    const up = f.high > f.wide,
      cols = Math.min(n, up ? 6 : n > 12 ? 4 : 3),
      w = Math.floor(1560 / cols),
      font = [
        '/System/Library/Fonts/Helvetica.ttc',
        '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
      ].find(q => fs.existsSync(q));
    let text = !!font;
    const one = (t, i) => {
      const go = label =>
        grab(
          '-ss',
          t.toFixed(3),
          '-i',
          src,
          '-frames:v',
          '1',
          '-vf',
          `scale=${w}:-2,${f.tone}setsar=1${label ? `,drawtext=fontfile=${font}:text='${clock(t).replace(':', '\\:')}':x=6:y=6:fontsize=20:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=5` : ''}`,
          '-q:v',
          '3',
          path.join(d, `${String(i).padStart(3, '0')}.jpg`),
        );
      return text
        ? go(true).catch(() => {
            text = false;
            return go(false);
          })
        : go(false);
    };
    await pool(times, 4, one);
    const sheet = path.join(d, 'sheet.jpg');
    await grab(
      '-framerate',
      '1',
      '-i',
      path.join(d, '%03d.jpg'),
      '-frames:v',
      '1',
      '-vf',
      `tile=${cols}x${Math.ceil(n / cols)}:padding=6:color=white`,
      '-q:v',
      '3',
      sheet,
    );
    return {
      image: `data:image/jpeg;base64,${fs.readFileSync(sheet).toString('base64')}`,
      text: `${clock(f.long)} long, ${f.wide} x ${f.high}${f.hdr ? ', HDR' : ''}${f.sound ? ', with sound (which nobody has listened to)' : ''}. ${n} pictures from ${clock(a)} to ${clock(b)}, left to right, then down, at: ${times.map(clock).join(', ')}.`,
    };
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
}
// the least blurred frame within .4 s of a moment: someone who walks and turns blurs most of them
async function sharpest(src, t, long) {
  const a = Math.max(0, Math.min(t, long - 0.1) - 0.4);
  try {
    const { stdout } = await grab(
      '-ss',
      a.toFixed(3),
      '-t',
      '.8',
      '-i',
      src,
      '-vf',
      'scale=640:-2,format=yuv420p,blurdetect,metadata=print:file=-',
      '-an',
      '-f',
      'null',
      '-',
    );
    let at = 0,
      best = null;
    for (const l of stdout.split('\n')) {
      const p = l.match(/pts_time:([\d.]+)/),
        q = l.match(/lavfi\.blur=([\d.]+)/);
      if (p) at = +p[1];
      if (q && (!best || +q[1] < best[1])) best = [at, +q[1]];
    }
    return best ? a + best[0] : t;
  } catch {
    return t;
  }
}
async function keep(src, d, name, { stills, clear }) {
  if (!Array.isArray(stills) || !stills.length) throw new Error('say which moments to keep');
  const f = await facts(src),
    want = stills.map(s => ({
      t: secs(s.at),
      name: String(s.name || '')
        .normalize('NFC')
        .replace(/[^\p{L}\p{N}._ ()'-]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80),
    })),
    off = want.find(s => s.t < 0 || s.t > f.long);
  if (off) throw new Error(`${clock(off.t)} is not in the video, which is ${clock(f.long)} long`);
  const to = path.join(d, 'stills', name),
    tmp = path.join(d, `.stills-${process.pid}`);
  fs.mkdirSync(tmp, { recursive: true }); // made out of sight and moved in at once, so the page draws itself anew only once
  try {
    const made = await pool(want, 3, async s => {
      const t = await sharpest(src, s.t, f.long),
        k = Math.round(t * 10),
        file = `${Math.floor(k / 600)}m${((k % 600) / 10).toFixed(1).padStart(4, '0')}s${s.name ? ` ${s.name}` : ''}.jpg`;
      await grab(
        '-ss',
        Math.max(0, t - 0.001).toFixed(3),
        '-i',
        src,
        '-frames:v',
        '1',
        '-vf',
        `scale='if(gte(iw,ih),min(2560,iw),-2)':'if(gte(iw,ih),-2,min(2560,ih))',${f.tone}setsar=1`,
        '-q:v',
        '2',
        path.join(tmp, file),
      );
      if (!fs.existsSync(path.join(tmp, file))) throw new Error(`no picture at ${clock(t)}`);
      return file;
    });
    if (clear)
      for (const q of fs.existsSync(to) ? fs.readdirSync(to) : [])
        if (STILL.test(q)) fs.rmSync(path.join(to, q));
    fs.mkdirSync(to, { recursive: true });
    for (const q of new Set(made)) fs.renameSync(path.join(tmp, q), path.join(to, q));
    return {
      text: `Kept, and shown under the video in Plans; view_sheet opens them:\n${made.map(q => `stills/${name}/${q}`).join('\n')}`,
    };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  try {
    const a = JSON.parse(process.argv[2]),
      name = path.basename(a.file || '');
    if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(a.house || '') || !VIDEO.test(name))
      throw new Error('give a house and the name of a video in its Plans');
    const d = path.join(HOUSES, a.house),
      src = path.join(d, 'reference', name);
    if (!fs.existsSync(src)) throw new Error(`no file "${name}" in houses/${a.house}/reference`);
    process.stdout.write(
      JSON.stringify(a.what === 'keep' ? await keep(src, d, name, a) : await look(src, a)),
    );
  } catch (e) {
    process.stdout.write(JSON.stringify({ error: e.message }));
  }
