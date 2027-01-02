// "24' 6 1/2"", "24-6", "24.5", "24 ft 6 in", "7.5 m", "300cm" -> feet, or null
export function parseLength(t) {
  t = String(t)
    .trim()
    .toLowerCase()
    .replace(/[’′]/g, "'")
    .replace(/[”″]|''/g, '"')
    .replace(/feet|foot|ft\.?/g, "'")
    .replace(/inches|inch|in\.?/g, '"');
  const metric = t.match(/^(\d*\.?\d+)\s*(mm|cm|m)$/);
  if (metric) return (metric[1] * { mm: 0.001, cm: 0.01, m: 1 }[metric[2]]) / 0.3048 || null;
  const N = '(\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d*\\.?\\d+)',
    num = s =>
      s === undefined
        ? 0
        : s
            .trim()
            .split(/\s+/)
            .reduce((a, p) => a + (p.includes('/') ? p.split('/')[0] / p.split('/')[1] : +p), 0);
  const m =
    t.match(new RegExp(`^${N}\\s*'\\s*-?\\s*(?:${N}\\s*"?)?$`)) ||
    t.match(new RegExp(`^(\\d+)\\s*-\\s*${N}\\s*"?$`));
  if (m) return num(m[1]) + num(m[2]) / 12 || null;
  const i = t.match(new RegExp(`^${N}\\s*"$`));
  if (i) return num(i[1]) / 12 || null;
  return /^\d*\.?\d+$/.test(t) && +t > 0 ? +t : null;
}
export const feet = v => {
  const s = Math.round(Math.abs(v) * 24) / 2,
    f = Math.floor(s / 12),
    i = s - f * 12;
  return `${v < 0 ? '-' : ''}${f}'-${Math.floor(i)}${i % 1 ? ' 1/2' : ''}"`;
};
// an older version of the house that is being looked at (history.js): its files come out of git, under houses/<id>@<version>/. turn goes up when the files change to another branch, so that nothing read before is used again
export const past = { v: null, turn: 0 };
export const folder = house => (past.v ? `${house}@${past.v.hash}` : house),
  readAs = house => `${folder(house)}~${past.turn}`;
// a file in Plans: the user's are in reference/, the pictures Claude made are listed as working/<name>, those taken out of a video as stills/<video>/<name>
export const VIDEO = /\.(mov|mp4|m4v|webm)$/i,
  filmOf = f => (f?.startsWith('stills/') ? f.slice(7, f.lastIndexOf('/')) : null);
export const fileUrl = (house, f) =>
  `/houses/${VIDEO.test(f) ? house /* git keeps no videos: always today's */ : folder(house)}/${/^(working|stills)\//.test(f) ? '' : 'reference/'}${f.split('/').map(encodeURIComponent).join('/')}`;
// for measuring: feet, inches and fractions down to 1/`part` of an inch
export const exact = (v, part = 16) => {
  const s = Math.round(Math.abs(v) * 12 * part),
    f = Math.floor(s / 12 / part),
    i = Math.floor(s / part) - f * 12;
  let n = s % part,
    d = part;
  while (n && n % 2 === 0) {
    n /= 2;
    d /= 2;
  }
  return `${f}'-${i}${n ? ` ${n}/${d}` : ''}"`;
};
