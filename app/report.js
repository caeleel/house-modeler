// What Claude Code is told about this page
import {
  client,
  api,
  house,
  model,
  error,
  mode,
  marks,
  staging,
  S,
  V,
  sub,
  store,
  in3d,
} from './state.js';
import { exact, past, VIDEO } from './units.js';
import { film } from './film.js';
import { onPaper } from './paper.js';
import { ruler } from './rule.js';

let st;
export const report = () => {
  clearTimeout(st);
  st = setTimeout(push, 120);
};
export function push() {
  clearTimeout(st);
  if (S && house && model)
    store.set('cam', { pos: S.pos, yaw: S.yaw, pitch: S.pitch, hour: S.hour, day: S.day });
  const s = {
    focused: document.hasFocus(),
    house,
    mode,
    past: past.v,
    selected: S?.sel || [],
    error,
    warnings: model?.warnings.length,
    options: model?.options.filter(o => !o.decided).map(o => ({ id: o.id, chosen: o.chosen })),
    marks: marks.filter(m => m.mode === kindOf()).map(m => ({ on: m.on })),
    measured: ruler.on
      ? ruler
          .of(kindOf())
          .map(m => ({ d: exact(m.d, m.step), square: m.sq, from: m.a, to: m.to, on: m.on }))
      : [],
  };
  if (house && mode === 'sheets' && !V.d && V.file) {
    s.file = V.file;
    if (VIDEO.test(V.file)) s.film = { at: film.currentTime || 0, on: !film.paused };
  }
  if (house && mode === 'sheets' && V.d)
    s.sheet = { key: `${V.file}#${V.page}`, region: V.region(), ptPerFt: V.sheet?.ptPerFt };
  if (house && mode === 'build') s.list = sub;
  if (house && in3d() && model) {
    const c = S.pick(0, 0),
      cam = S.active,
      p = cam.position,
      d = cam.getWorldDirection(p.clone()),
      eye = [p.x, -p.z, p.y];
    Object.assign(s, {
      eye,
      target: c?.at || [eye[0] + d.x * 10, eye[1] - d.z * 10, eye[2] + d.y * 10],
      room: mode === 'walk' ? S.roomAt(S.pos)?.id : null,
      center:
        c && `${c.part.kind} "${c.part.id}" (${c.part.mat}${c.part.src ? `, ${c.part.src}` : ''})`,
      hour: S.hour,
      day: S.day,
      bare: !staging,
    });
  }
  if (S && model) {
    const q = S.soft;
    s.light = {
      chip: !!q.chip,
      ...q.how,
      ahead: S.ahead.told(),
      wait: q.asked ? (performance.now() - q.asked) / 1000 : 0,
    };
  }
  return api(`/api/state?client=${client}`, s).catch(() => {});
}
export const kindOf = () =>
  mode === 'build'
    ? onPaper()
      ? `paper ${sub}`
      : 'lists'
    : mode === 'sheets'
      ? `${V?.file}#${V?.page}`
      : '3d';
