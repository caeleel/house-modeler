// Photo quality: packs what the 3D view is showing (shapes, materials, open doors, sun) for the renderer in render/, and asks it for pictures.
import * as THREE from 'three';
import { daylight } from './light-core.js'; import { PATTERNS } from './textures.js';
const KIND = { solid: 0, glass: 1, frost: 2, leaf: 3, bark: 4 };
export function pack(S, shown = m => m.visible) {
  const M = S.model, meshes = S.root.children.filter(m => m.userData.part && shown(m)), mats = [], names = new Map(), textures = [], texAt = new Map();
  const texture = (key, make) => { if (!texAt.has(key)) { texAt.set(key, textures.length); textures.push(make()); } return texAt.get(key); };
  const canvas = img => { const c = document.createElement('canvas'); c.width = Math.min(2048, img.width); c.height = Math.round(img.height * c.width / img.width); const g = c.getContext('2d', { willReadFrequently: true }); g.translate(0, c.height); g.scale(1, -1); g.drawImage(img, 0, 0, c.width, c.height); return { w: c.width, h: c.height, srgb: 1, data: g.getImageData(0, 0, c.width, c.height).data }; };
  const material = name => {
    if (names.has(name)) return names.get(name); const m = M.materials[name], o = S.mats.get(name), mirror = name === 'mirror' || m.mirror, kind = m.leaf ? 'leaf' : m.bark ? 'bark' : m.frost ? 'frost' : m.opacity < .5 ? 'glass' : 'solid', a = new Float32Array(32), c = new THREE.Color(m.image && m.tint !== true ? '#ffffff' : m.color); let col = [c.r, c.g, c.b], tex = -1; const drawn = !m.image && PATTERNS[m.pattern] && S.drawn[m.pattern];
    if (kind === 'leaf') { col = o.color.toArray(); const t = o.map; tex = texture(`leaf ${m.leaf}`, () => ({ w: t.image.width, h: t.image.height, srgb: 1, data: t.image.data })); }
    else if (drawn) { const [w, h] = PATTERNS[m.pattern].px; tex = texture(`drawn ${m.pattern}`, () => { const data = new Uint8Array(w * h * 4); S.R.readRenderTargetPixels(drawn.rt, 0, 0, w, h, data); return { w, h, srgb: 0, data }; }); }
    else if (o?.map?.image?.width) { const t = o.map; tex = texture(`image ${m.image || m.pattern}`, () => canvas(t.image)); t.updateMatrix(); const e = t.matrix.elements; a.set([e[0], e[3], e[6], 0, e[1], e[4], e[7], 0], 20); }
    a.set([...col, mirror ? .02 : Math.max(.03, m.rough ?? .7)], 0); a.set([mirror ? 1 : m.metal ?? 0, KIND[kind], tex, m.through || 0], 4); if (drawn) { const b = m.boards; a.set([...drawn.avg, drawn.bump * (m.relief ?? 1)], 8); a.set([b?.w || 1, b?.l || 0, b?.gap ?? .008, b?.vary ?? .3], 12); a.set([...drawn.size, b?.shift || 0, (b ? 1 : 0) + (b?.stack ? 2 : 0) + (/concrete|stucco/.test(m.pattern) ? 4 : 0) + (m.pattern === 'turf' ? 8 : 0)], 16); }
    a.set([...(m.glow ? new THREE.Color(m.color).toArray().map(v => v * m.glow) : [0, 0, 0]), m.bark || 0], 28); names.set(name, mats.length); mats.push(a); return names.get(name);
  };
  const solid = m => { const a = M.materials[m.userData.part.mat]; return !a.leaf && !(a.opacity < .5); }, order = [...meshes.filter(solid), ...meshes.filter(m => !solid(m))]; let nv = 0, ni = 0, opaque = 0; for (const m of order) { const g = m.geometry, n = g.attributes.position.count; nv += n; ni += g.index ? g.index.count : n; if (solid(m)) opaque = ni / 3; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), tone = new Uint8Array(nv * 4).fill(127), idx = new Uint32Array(ni), tm = new Uint16Array(ni / 3), windows = []; let v = 0, i = 0; const p = new THREE.Vector3(), N = new THREE.Matrix3();
  for (const m of order) {
    const g = m.geometry, P = g.attributes.position, n = P.count, k = material(m.userData.part.mat), i0 = i; m.updateMatrixWorld(); N.getNormalMatrix(m.matrixWorld); for (let q = 0; q < n; q++) { p.fromBufferAttribute(P, q).applyMatrix4(m.matrixWorld).toArray(pos, (v + q) * 3); p.fromBufferAttribute(g.attributes.normal, q).applyMatrix3(N).normalize().toArray(nor, (v + q) * 3); } if (g.attributes.uv) uv.set(g.attributes.uv.array, v * 2); if (g.attributes.tone) { const t = g.attributes.tone.array; for (let q = 0; q < n * 4; q++) tone[v * 4 + q] = Math.min(255, t[q] * 127.5); }
    if (g.index) for (let q = 0; q < g.index.count; q++) idx[i++] = v + g.index.array[q]; else for (let q = 0; q < n; q++) idx[i++] = v + q; tm.fill(k, i0 / 3, i / 3); if (mats[k][5] === KIND.glass && !m.userData.part.context) windows.push(portal(pos, idx, i0, i)); v += n;
  }
  const portals = windows.filter(w => w && w[3] > .3).sort((a, b) => b[3] - a[3]).slice(0, 24), L = new Float32Array(mats.length * 32), W = new Float32Array(portals.length * 16); mats.forEach((a, k) => L.set(a, k * 32)); portals.forEach((a, k) => W.set(a, k * 16));
  const parts = [], head = { tris: ni / 3, opaque, portalCount: portals.length, textures: [] }; let at = 0; const add = a => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); parts.push(b); const r = [at, b.length]; at += b.length; const pad = (4 - at % 4) % 4; if (pad) { parts.push(new Uint8Array(pad)); at += pad; } return r; };
  Object.entries({ pos, nor, uv, tone, idx, tm, mats: L, portals: W }).forEach(([k, a]) => head[k] = add(a)); for (const t of textures) head.textures.push([t.w, t.h, add(t.data)[0], t.srgb]); return { head, blob: new Blob(parts) };
}
// the flat rectangle around a pane of glass: light is aimed at it
function portal(pos, idx, a, b) {
  const at = k => new THREE.Vector3().fromArray(pos, idx[k] * 3), e = new THREE.Vector3(), f = new THREE.Vector3(); let best = 0, n = null; for (let k = a; k < b; k += 3) { const o = at(k), c = e.copy(at(k + 1)).sub(o).clone().cross(f.copy(at(k + 2)).sub(o)), l = c.length(); if (l > best * 1.001) { best = l; n = c.divideScalar(l); } } if (!n) return null;
  const u = Math.abs(n.y) > .99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0).cross(n).normalize(); u.addScaledVector(n, -u.dot(n)).normalize(); const w = n.clone().cross(u), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let k = a; k < b; k++) { const p = at(k); [u, w, n].forEach((d, q) => { const s = p.dot(d); lo[q] = Math.min(lo[q], s); hi[q] = Math.max(hi[q], s); }); }
  const O = new THREE.Vector3().addScaledVector(u, lo[0]).addScaledVector(w, lo[1]).addScaledVector(n, (lo[2] + hi[2]) / 2), x = hi[0] - lo[0], y = hi[1] - lo[1]; return [...O, x * y, ...u.multiplyScalar(x), 0, ...w.multiplyScalar(y), 0, ...n, 0];
}
export function view(S, cam, width, height) {
  cam.updateMatrixWorld(); const e = cam.matrixWorld.elements, h = Math.tan(cam.fov * Math.PI / 360), d = S.dir, up = d[2], c = (v, a, b) => Math.max(a, Math.min(b, v)), sun = daylight(d).sun;
  return { width, height, pos: [e[12], e[13], e[14]], right: [e[0], e[1], e[2], h * width / height], up: [e[4], e[5], e[6], h], fwd: [-e[8], -e[9], -e[10]], sunDir: [d[0], d[2], -d[1]], sun: up > 0 ? sun : [0, 0, 0], sky: [c((up + .14) / .34, 0, 1) ** 2, c(1 - Math.abs(up) / .3, 0, 1), 0], inside: cam !== S.orbit.object && !!S.roomAt([e[12], -e[14], e[13]]) };
}
// what the packed scene depends on, so that it is only sent again when something changed
export const stamp = (S, roof = '') => [S.house, S.built, roof, S.root.children.filter(m => m.visible).length, ...[...S.dyn.values()].map(d => d.t)].join();
let sent = null, n = 0;
export async function send(S, key, shown) { if (sent?.key === key) return sent.id; const { head, blob } = pack(S, shown), id = `${Date.now()}-${++n}`; const r = await fetch('/api/photo/scene', { method: 'POST', headers: { 'x-scene': encodeURIComponent(JSON.stringify({ ...head, id })) }, body: blob }); if (!r.ok) throw new Error((await r.json()).error); sent = { key, id }; return id; }
export async function take(S, key, shown, v, signal) { // → { blob, info }
  for (let go = 0; ; go++) { const scene = await send(S, key, shown), r = await fetch('/api/photo/view', { method: 'POST', body: JSON.stringify({ ...v, scene }), signal }); if (r.ok) return { blob: await r.blob(), info: JSON.parse(r.headers.get('x-info')) }; if (r.status === 410 && !go) { sent = null; continue; } throw new Error((await r.json()).error); }
}
const pause = ms => new Promise(r => setTimeout(r, ms));
// works up to `samples` in short turns, so that moving away stops it at once
export async function finish(S, key, shown, v, signal) { for (;;) { const x = await take(S, key, shown, { ...v, budgetMs: 400 }, signal); if (x.info.samples >= v.samples) return x; } }
// Shows a photo over the live view whenever it holds still: a quick rough one first, then better ones
export class Photo {
  constructor(S, canvas, img, tell) { Object.assign(this, { S, canvas, img, tell, on: false, held: 0, seen: null, since: 0, run: null }); setInterval(() => this.tick(), 60); }
  set(on) { this.on = on; this.clear(); this.tell(on ? 'Photo' : ''); }
  clear() { this.run?.abort(); this.run = null; this.seen = null; this.img.hidden = true; }
  key() { const S = this.S, c = S.active; return [stamp(S), S.mode, S.hour, S.day, this.canvas.clientWidth, this.canvas.clientHeight, ...c.matrixWorld.elements.map(v => v.toFixed(4))].join(); }
  tick() {
    if (!this.on || this.held || document.hidden || this.canvas.hidden || !this.S.model?.walls.length) { if (this.run || !this.img.hidden) this.clear(); return; } const k = this.key(), t = performance.now(), S = this.S;
    if (k !== this.seen) { this.clear(); this.seen = k; this.since = t; this.tell('Photo'); return; } if (this.run || t - this.since < 300 || [...S.dyn.values()].some(d => d.t !== (S.open.get(d.d.door) ?? d.d.open))) return; this.go();
  }
  async go() {
    const a = this.run = new AbortController(), S = this.S, cam = S.active, W = this.canvas.clientWidth, H = this.canvas.clientHeight, key = stamp(S), full = Math.min(Math.min(devicePixelRatio, 1.5), 2048 / Math.max(W, H)), live = () => this.run === a; this.tell('Photo: starting…');
    try {
      await Promise.all([...S.loading]); for (const [scale, samples] of [[full / 2, 6], [full, 12], [full, 48], [full, 192]]) { const x = await finish(S, key, undefined, { ...view(S, cam, Math.round(W * scale), Math.round(H * scale)), samples }, a.signal); if (!live()) return; const u = URL.createObjectURL(x.blob), next = new Image(); next.src = u; await next.decode(); if (!live()) { URL.revokeObjectURL(u); return; } const old = this.img.src; this.img.src = u; await this.img.decode().catch(() => {}); if (old.startsWith('blob:')) URL.revokeObjectURL(old); if (!live()) return; this.img.hidden = false; this.tell(samples < 192 ? 'Photo: refining…' : 'Photo: done'); }
    } catch (e) { if (live()) { this.tell('Photo', e.message); this.on = false; this.clear(); } }
  }
  // one finished picture from any camera, for Claude. The user's own photo waits meanwhile
  async shot({ eye, target, fov = 65, hour, roof = true, width = 1280, height = 800, samples = 64 }) {
    const S = this.S; this.held++; this.clear(); try { await Promise.all([...S.loading]); const cam = new THREE.PerspectiveCamera(fov, width / height, .1, 2000), T = p => new THREE.Vector3(p[0], p[2], -p[1]); cam.position.copy(T(eye)); cam.lookAt(T(target)); const h0 = S.hour; if (hour !== undefined) { S.hour = hour; S.light(false); } const v = view(S, cam, width, height); if (hour !== undefined) { S.hour = h0; S.light(false); }
      const { blob } = await finish(S, `${stamp(S)} ${roof}`, m => roof || m.userData.part.layer !== 'roof', { ...v, samples }); return await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); }); } finally { this.held--; await pause(0); }
  }
}
