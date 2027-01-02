// Lays out the grids off the page's thread: for a full house that takes a second or two, which would freeze the view.
import { prepare } from './light-core.js';
const buffers = (o, out = []) => {
  if (ArrayBuffer.isView(o)) out.push(o.buffer);
  else if (o && typeof o === 'object')
    for (const v of Object.values(o)) if (typeof v === 'object') buffers(v, out);
  return out;
};
onmessage = ({ data: { id, parts, budget, lamps } }) => {
  try {
    const { luv, sig, spots, data } = prepare(parts, budget, lamps);
    postMessage({ id, luv, sig, spots, data }, [...new Set([...buffers(luv), ...buffers(data)])]);
  } catch (e) {
    postMessage({ id, why: e.stack || String(e) });
  }
};
