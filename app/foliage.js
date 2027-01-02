// Painted foliage: plants give the impression of leaves instead of thousands of real ones (user's idea, after the pencil view). Two parts:
// `loose` makes a tree out of a quarter of its leaf cards, each larger, and a brush then goes over the finished picture, only where there is foliage. The house itself is not touched.
// The brush (a Kuwahara filter): around each point the leaves are averaged in eight directions and the calmest directions win, so leaves run together into flat dabs with crisp edges between light and shade. Small gaps close, dabs get a loose darker edge here and there, as if gone over with a pencil.
// No blotches of color fixed to the screen: they stand still while the garden moves behind them, like dirt on a window, which looked uncanny (user). Three smaller things still are, back at the user's wish: a faint fine grain, the wobble of the plants' edges (`ragged`) and where their outlines fade (`hand`).
// Buildings in the background stay as they are: neither dabs of paint nor a blur, as if out of focus, was right (user). What keeps a lawn from turning into one flat green are its patches of different greens (user; `LAWN` in textures.js).
// Plants say in the picture's alpha that they are leaves (`mark` in plants.js), as for the pencil view. Lawns say it with a mark of their own (.9) and are painted first, by themselves: they keep their edge against paving and walls, without the ragged rim of plants, and the plants then go over them.
import * as THREE from 'three';
import { mark } from './plants.js';
const KEEP = 4,
  GROW = 1.6; // one card in KEEP stays, GROW times as large
// only cards that carry a picture of a whole spray; long leaves made of strips, as on ferns and grasses, stay as they are. Answers null when there is nothing to leave out
export function loose(g) {
  const P = g.attributes.position.array,
    U = g.attributes.uv.array,
    I = g.index.array,
    n = P.length / 12;
  if (n < 200 || n % 1 || I.length !== n * 6) return null;
  const out = [];
  for (let q = 0; q < n; q++) {
    let lo = 1,
      hi = 0;
    for (let k = 0; k < 4; k++) {
      const v = U[(q * 4 + k) * 2 + 1];
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    if (hi - lo < 0.9) return null;
    if (q % KEEP === 0) out.push(q);
  }
  const o = new THREE.BufferGeometry(),
    pos = new Float32Array(out.length * 12),
    idx = [];
  out.forEach((q, j) => {
    for (let a = 0; a < 3; a++) {
      let m = 0;
      for (let k = 0; k < 4; k++) m += P[q * 12 + k * 3 + a] / 4;
      for (let k = 0; k < 4; k++) pos[j * 12 + k * 3 + a] = m + (P[q * 12 + k * 3 + a] - m) * GROW;
    }
    for (let k = 0; k < 6; k++) idx.push(I[q * 6 + k] - q * 4 + j * 4);
  });
  o.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  for (const [name, size] of /** @type {[string, number][]} */ ([
    ['normal', 3],
    ['uv', 2],
    ['tone', 4],
  ])) {
    const A = g.attributes[name].array,
      B = new Float32Array(out.length * 4 * size);
    out.forEach((q, j) => B.set(A.subarray(q * 4 * size, (q + 1) * 4 * size), j * 4 * size));
    o.setAttribute(name, new THREE.BufferAttribute(B, size));
  }
  o.setIndex(idx);
  return o;
}
// first pass: the leaves alone on a coarser grid, one point per pixel of the page, times their share
const LEAVES = `
uniform sampler2D shade; uniform vec2 cells; uniform float lawn; varying vec2 at;
float share(float a) { return lawn > .5 ? smoothstep(.02, .08, 1. - a) * (1. - smoothstep(.13, .18, 1. - a)) : smoothstep(.2, .55, (1. - a) / .7); }
void main() { vec4 s = vec4(0.); for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) { vec4 c = texture2D(shade, at + (vec2(float(x), float(y)) - .5) * .5 / cells); s += vec4(c.rgb, 1.) * share(c.a) * .25; } gl_FragColor = s; }`;
// the same for a lifelike picture (photo.js): the colors come from it, upside down, and where the leaves are from the live view
const PHOTO = LEAVES.replace('uniform sampler2D shade;', 'uniform sampler2D shade, photo;').replace(
  'vec4 c = texture2D(shade, at + (vec2(float(x), float(y)) - .5) * .5 / cells);',
  'vec2 u = at + (vec2(float(x), float(y)) - .5) * .5 / cells; vec4 c = vec4(texture2D(photo, vec2(u.x, 1. - u.y)).rgb, texture2D(shade, u).a);',
);
const BRUSH = `
uniform sampler2D few; uniform vec2 cells; uniform float reach, lawn; varying vec2 at;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y); }
void main() {
  vec4 mid = texture2D(few, at); float near = mid.a; if (lawn > .5 && near < .02) discard; for (int i = 0; i < 8; i++) { float a = float(i) * .7854; near = max(near, texture2D(few, at + vec2(cos(a), sin(a)) * reach * .6 / cells).a); } if (near < .02) discard;
  vec2 f = at * cells; vec3 sum = vec3(0.); float total = 0., cover = mid.a * 2., weight = 2.; float tones[8]; float held[8];
  for (int k = 0; k < 8; k++) {
    float a = float(k) * .7854; vec4 m = mid * .6; float sq = dot(mid.rgb, vec3(.3, .6, .1)); sq = mid.a > .001 ? sq * sq / mid.a * .6 : 0.; float full = .6;
    for (int j = 1; j <= 3; j++) for (int s = -1; s <= 1; s++) { float r = float(j) / 3., b = a + float(s) * .34, e = exp(-1.6 * r * r); vec4 c = texture2D(few, at + vec2(cos(b), sin(b)) * r * reach / cells); float l = dot(c.rgb, vec3(.3, .6, .1)); m += c * e; sq += c.a > .001 ? l * l / c.a * e : 0.; full += e; if (j < 3) { cover += c.a * e; weight += e; } }
    vec3 c = m.rgb / max(m.a, 1e-4); float l = dot(c, vec3(.3, .6, .1)), v = sqrt(max(0., sq / max(m.a, 1e-4) - l * l)), w = min(1., m.a / full * 2.5) / (1. + pow(v * 55., 8.)) + 1e-6 * m.a; sum += c * w; total += w; tones[k] = l; held[k] = m.a / full;
  }
  vec3 c = sum / max(total, 1e-9); cover /= weight;
  float ragged = (noise(f / 5.) - .5) * .3 + (noise(f / 14. + 9.) - .5) * .22, whole = smoothstep(.4, .52, cover + ragged * step(.1, cover)), a = max(lawn > .5 ? 0. : whole, smoothstep(.3, .7, mid.a)); if (a < .01) discard;
  float step1 = 0.; for (int k = 0; k < 4; k++) step1 = max(step1, abs(tones[k] - tones[k + 4]) * smoothstep(.2, .5, min(held[k], held[k + 4])));
  float rim = (1. - smoothstep(.45, .62, cover + ragged)) * whole, hand = smoothstep(.35, .65, noise(f / 34. + 5.)), line = lawn > .5 ? 0. : max(.3 * smoothstep(.09, .26, step1), .38 * rim) * hand;
  c *= 1. + (noise(f / 2.6) - .5) * .06; c *= 1. - line; float g = dot(c, vec3(.333)); c = max(vec3(0.), c + (c - g) * .12);
  gl_FragColor = vec4(c, a);
}`;
const VERT = 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0., 1.); }';
export class Foliage {
  constructor() {
    const v = x => ({ value: x }),
      u = (this.u = {
        shade: v(null),
        photo: v(null),
        few: v(null),
        cells: v(new THREE.Vector2()),
        reach: v(7),
        lawn: v(0),
      }),
      pass = (fragmentShader, more) =>
        new THREE.ShaderMaterial({
          uniforms: u,
          vertexShader: VERT,
          fragmentShader,
          depthTest: false,
          depthWrite: false,
          toneMapped: false,
          blending: THREE.NoBlending,
          ...more,
        }),
      one = THREE.OneFactor;
    this.first = pass(LEAVES);
    this.lifelike = pass(PHOTO);
    this.brush = pass(BRUSH, {
      transparent: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: one,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.seal = pass('void main() { gl_FragColor = vec4(0., 0., 0., 1.); }', {
      transparent: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.ZeroFactor,
      blendDst: one,
      blendSrcAlpha: one,
      blendDstAlpha: one,
    }); // takes the marks out again, or the page would shine through the plants
    this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.first);
    this.sheet.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.sheet);
    this.cam = new THREE.Camera();
    this.size = new THREE.Vector2();
  }
  target(R) {
    const s = R.getDrawingBufferSize(this.size),
      k = R.getPixelRatio(),
      w = Math.max(1, Math.round(s.x / k)),
      h = Math.max(1, Math.round(s.y / k));
    if (this.shot?.image.width === s.x && this.shot.image.height === s.y && this.few.width === w)
      return;
    this.dispose();
    this.shot = new THREE.FramebufferTexture(s.x, s.y);
    this.shot.minFilter = this.shot.magFilter = THREE.LinearFilter;
    this.few = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false });
    this.u.cells.value.set(w, h);
    this.u.reach.value = Math.min(11, Math.max(4, (7 * h) / 800));
    this.u.shade.value = this.shot;
    this.u.few.value = this.few.texture;
  }
  // the lawn first, then the plants over it
  brushes(R, first, go) {
    for (const lawn of [1, 0]) {
      this.u.lawn.value = lawn;
      const clear = R.autoClear;
      R.autoClear = true;
      R.setRenderTarget(this.few);
      go(first);
      R.setRenderTarget(null);
      R.autoClear = clear;
      go(this.brush);
    }
  }
  // leaves: the materials of leaves; lines: what lies over the house, drawn last so that the brush does not smear it
  draw(R, scene, cam, lines, leaves) {
    this.target(R);
    const seen = lines.visible,
      clear = R.autoClear,
      go = m => {
        this.sheet.material = m;
        R.render(this.scene, this.cam);
      };
    lines.visible = false;
    mark.value = 2;
    for (const o of leaves) o.alphaToCoverage = false;
    try {
      R.render(scene, cam);
    } finally {
      lines.visible = seen;
      mark.value = 0;
      for (const o of leaves) o.alphaToCoverage = true;
    }
    R.copyFramebufferToTexture(this.shot);
    try {
      R.autoClear = false;
      this.brushes(R, this.first, go);
      go(this.seal);
      if (seen) R.render(lines, cam);
    } finally {
      R.setRenderTarget(null);
      R.autoClear = clear;
    }
  }
  // the painted plants alone, for a lifelike picture `img` taken from `cam`: left on the renderer's canvas, see-through everywhere else
  over(R, scene, cam, lines, leaves, img) {
    this.target(R);
    const { x, y } = this.size,
      seen = lines.visible,
      clear = R.autoClear,
      c = R.getClearColor(new THREE.Color()),
      a = R.getClearAlpha(),
      t = new THREE.Texture(img),
      go = m => {
        this.sheet.material = m;
        R.render(this.scene, this.cam);
      };
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = t.flipY = false;
    t.needsUpdate = true;
    this.mask ||= new THREE.WebGLRenderTarget(x, y);
    lines.visible = false;
    mark.value = 2;
    for (const o of leaves) o.alphaToCoverage = false;
    try {
      R.setRenderTarget(this.mask);
      R.render(scene, cam);
    } finally {
      lines.visible = seen;
      mark.value = 0;
      for (const o of leaves) o.alphaToCoverage = true;
    }
    this.u.photo.value = t;
    this.u.shade.value = this.mask.texture;
    try {
      R.setRenderTarget(null);
      R.setClearColor(0, 0);
      R.clear();
      R.autoClear = false;
      this.brushes(R, this.lifelike, go);
    } finally {
      R.setRenderTarget(null);
      R.setClearColor(c, a);
      R.autoClear = clear;
      this.u.shade.value = this.shot;
      this.u.photo.value = null;
      t.dispose();
    }
  }
  dispose() {
    this.shot?.dispose();
    this.few?.dispose();
    this.mask?.dispose();
    this.shot = this.few = this.mask = null;
  }
}
