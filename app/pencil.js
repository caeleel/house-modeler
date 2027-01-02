// The pencil view: the finished picture of a frame is drawn once more as if by hand, with graphite on paper. It needs only that picture and how far away each point is (its depth), so the house itself is not drawn a second time.
// Outlines: over a flat surface 1 / distance changes evenly from pixel to pixel, so where it bends is a corner and where it jumps an edge. Shade: soft graphite, darker where the picture is, with a little hatching in the darkest places that lies on the surfaces (it stays put as one walks).
// Plants (marked in the picture's alpha, `mark` in plants.js) are loose soft clumps with a faint outline and a few leaves drawn here and there: a line around each leaf made them dark and busy (user, who also wants a clean drawing with only a little hatching).
// A house is also shown like this while its first light is being worked out, and then fades into the lit view (user; `veiling` in scene-looks.js).
// Colored pencil (user, who liked how that fade looks halfway) is the same drawing with the colors of its picture washed in, `wash` of them. The picture is there anyway, so the house is not drawn again for it; without contact shadows and floor reflections, as in the pencil view (fine with the user).
// Rougher, scribbled outlines were tried here and taken out (user): worked out pixel by pixel they come as loose bits and far too many lines. Strokes as by hand need the edges of the model, one stroke for each.
// It is turned on in View options; there is no key for it (user). The last choice is kept for each house (`choose` in looks.js), and guests of a bundle see it when the host turns it on.
import * as THREE from 'three';
import { mark } from './plants.js';
import { white } from './shading.js';
export const WASH = 0.5;
// These three are for colored pencil alone: plain pencil keeps its thin, calm lines (user). `bold` in the program = how much of them, so that one view changes over into the other
const TREMBLE = '3.',
  SHAKE = '1.6';
const WEIGHT = '.75'; // heavier lines (user): how dark they are beside their thin core, where the line is about twice as wide. 0 = the core alone
const VIVID = '1.35'; // how much stronger the colors are than in the picture, as paper and lead take some of them away (user)
// First pass. x: 1 / distance, with gaps under some 3 pixels wide closed: a joint between two doors is narrower than a pixel, so its depth is hit on one pixel and missed on the next, which gave dashed lines. y: how deep such a gap is here, z: how much darker than on both sides
export const TONE =
  'float tone(vec3 c) { c = max(c, 0.) * expo; return sqrt(1. - exp(-2.2 * dot(c, vec3(.2126, .7152, .0722)))); }';
// How finely 1 / distance is known: depth comes in steps. On a wall 100 feet away they are nearly as large as the bends that count as an edge, and without leaving them out it flickers all over as one moves
const STEP = 'float grit() { return 6e-8 / near; }';
export const CLOSE = `
uniform highp sampler2D shade, depth; uniform vec2 cells, lens; uniform float near, far, expo; varying vec2 at;
float inv(vec2 u) { return (far - texture2D(depth, u).r * (far - near)) / (near * far); }
${TONE}
float light(vec2 u) { return tone(textureLod(shade, u, 0.).rgb); }
${STEP}
// a shallow gap, as where one sees only the side of a joint at a slant: the surfaces on both sides run on in the same direction, and the pixel lies behind both. d = 2 pixels; answers where the surface would be
float level(vec2 d, float w, float k) { float a = inv(at - d), b = inv(at + d), p = a - inv(at - d * 1.5), q = inv(at + d * 1.5) - b, l = a + 2. * p, r = b - 2. * q; return abs(p - q) < .12 * k && abs(l - r) < 8. * k && w < (a + b) * .5 - .04 * k - 5. * grit() ? min(l, r) : 0.; } // the last test: not on a rounded surface
void main() {
  vec2 t = 2. / cells, x = vec2(t.x, 0.), y = vec2(0., t.y); float w = inv(at), k = w * 2. * lens.y / cells.y, side = max(min(inv(at + x), inv(at - x)), min(inv(at + y), inv(at - y))), gap = smoothstep(2.2, 3., (side - w) / k); // the corner of a room gives 2 at most
  float a = level(x, w, k), b = level(y, w, k), c = max(a, b); if (c > w + .04 * k + 5. * grit()) { side = c; gap = 1.; }
  float l = light(at), dim = max(min(light(at + x), light(at - x)), min(light(at + y), light(at - y))) - l;
  gl_FragColor = vec4(mix(w, side, gap), gap, max(dim, 0.), 1.);
}`;
export const FRAG = `
uniform highp sampler2D shade, depth, closed; uniform vec2 size, cells, lens; /* size of the drawing and of the picture under it */ uniform float near, far, expo, px, amount, wash, bold, brush; uniform vec3 eye, white; uniform mat3 turn; varying vec2 at;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y); }
float inv(vec2 u) { return texture2D(closed, u).r; } // 1 / distance
vec3 spot(vec2 u, float w) { return eye + turn * (vec3((u * 2. - 1.) * lens, -1.) / w); }
${TONE}
float light(vec2 u) { return tone(textureLod(shade, u, 0.).rgb); }
float leafy(float a) { return clamp((1. - a) / .7, 0., 1.); } // share of leaves
vec2 mid(vec2 u) { return (clamp(floor(u * cells), vec2(3.), cells - 4.) + .5) / cells; } // depth is only true in the middle of a pixel: read in between, flat walls get steps
${STEP}
// how strongly an outline runs through u; r = half its width in pixels
vec2 edges(vec2 u, float r) { // x: from the shapes, y: from the picture

  vec2 s = max(vec2(1.), floor(r * cells / size + .5)) / cells, o = mid(u); float w = inv(o), k = w * s.y * 2. * lens.y, e = 0.;
  e = max(e, abs(inv(o + vec2(s.x, 0.)) + inv(o - vec2(s.x, 0.)) - 2. * w)); e = max(e, abs(inv(o + vec2(0., s.y)) + inv(o - vec2(0., s.y)) - 2. * w));
  e = max(e, .7 * abs(inv(o + s) + inv(o - s) - 2. * w)); e = max(e, .7 * abs(inv(o + vec2(s.x, -s.y)) + inv(o - vec2(s.x, -s.y)) - 2. * w));
  float shape = smoothstep(.35, 1.1, max(0., e - 6. * grit()) / k) * mix(1., .45, smoothstep(25., 90., 1. / w)); // what is far off gets lighter lines
  float l = light(u), n = light(u + vec2(0., s.y)), z = light(u - vec2(0., s.y)), g = light(u + vec2(s.x, 0.)), v = light(u - vec2(s.x, 0.));
  float step1 = max(abs(g - v), abs(n - z)), slit = max(g + v, n + z) - 2. * l; // and where the picture changes on a flat surface: the edge of a tile or a shadow, and thin dark joints, as between cabinet doors
  return vec2(shape, max(.4 * smoothstep(.12, .35, step1), .8 * smoothstep(.035, .13, slit)));
}
float leaves(vec2 u) { return smoothstep(.15, .6, leafy(textureLod(shade, u, 1.).a)); }
float outline(vec2 u, float r) { vec2 e = edges(u, r); return max(e.x, e.y) * (1. - leaves(u)); }
// a joint narrower than a pixel, as one even stroke: what is dark and deep is averaged along the three directions of the house, each of which points to its vanishing point on the screen
float joint(vec2 u) {
  float best = 0.; vec2 v = (u * 2. - 1.) * lens;
  for (int a = 0; a < 3; a++) {
    vec3 A = vec3(turn[0][a], turn[1][a], turn[2][a]); vec2 d = (A.xy + v * A.z) / lens * cells; float n = length(d); if (n < 1e-4) continue; d /= n * cells; float all = 0., deep = 0., black = 0.; vec2 sum = vec2(0.); // the two halves, so that the stroke stops where the joint does
    for (int i = -8; i <= 8; i++) { float j = float(i), e = exp(-j * j / 30.); vec4 c = texture2D(closed, u + d * j * (2. + abs(j) * .4)); float g = e * max(smoothstep(.01, .045, c.z), c.y); sum += i < 0 ? vec2(g, 0.) : i > 0 ? vec2(0., g) : vec2(g * .5); all += e; deep += c.y; black += e * smoothstep(.02, .04, c.z); }
    best = max(best, smoothstep(.12, .36, (sum.x + sum.y) / all) * smoothstep(.01, .1, min(sum.x, sum.y) / all) * max(smoothstep(.4, 1.6, deep), .8 * smoothstep(.6, .9, black / all))); // black: a joint that stands exactly between two columns of pixels is never hit in the depth, but dark all along
  }
  return best;
}
vec2 glow(vec2 u) { float a = textureLod(shade, u, 0.).a; return vec2(clamp((a - 1.) * 4., 0., 1.), smoothstep(1.3, 1.5, a)); } // x: a lampshade or cloth, y: cloth that is not fluffy
// one layer of strokes: q = place on the surface, qx, qy = how it changes from one pixel to the next, gap = pixels between strokes. Their distance on the surface doubles in steps, so it looks about the same near and far; every other stroke fades out toward the next step
float strokes(vec2 q, vec2 qx, vec2 qy, float turned, float gap, float seed) {
  vec2 d = vec2(cos(turned), sin(turned)); float g = max(length(vec2(dot(qx, d), dot(qy, d))), 1e-7), L = log2(g * gap), per = exp2(floor(L)), odd = 1. - fract(L), u = dot(q, d), v = dot(q, vec2(-d.y, d.x));
  u += (noise(vec2(u, v) / (per * 16.) + seed) - .5) * per * 1.5; float i = floor(u / per + .5), off = abs(u / per - i) * per / g;
  float run = v / (per * 30.) + hash(vec2(i, seed)) * 9., c = floor(run), f = run - c, press = (.5 + .5 * hash(vec2(i + seed, c))) * smoothstep(0., .1, f) * smoothstep(1., .75, f);
  return press * (mod(i, 2.) < .5 ? 1. : odd) * (1. - smoothstep(.35 * px, 1.25 * px, off));
}
void main() {
  vec2 p = 1. / size, f = at * size / px, t = 1. / cells, m = mid(at); float w = inv(m); bool sky = texture2D(depth, m).r >= 1.;
  // the picture blurred a little, and more for plants
  vec3 near1 = vec3(0.), wide = vec3(0.); float cover = 0., lod = log2(max(1., px * cells.y / size.y));
  for (int i = 0; i < 8; i++) { float a = float(i) * .7854; vec2 d = vec2(cos(a), sin(a)) * p * px; near1 += textureLod(shade, at + d * 3., lod + 1.).rgb / 8.; vec4 c = textureLod(shade, at + d * 9., lod + 3.); wide += c.rgb / 8.; cover += leafy(c.a) / 8.; }
  float plant = smoothstep(.2, .6, cover), dark = 1. - smoothstep(.08, .74, tone(near1)), mass = .12 + .4 * (1. - smoothstep(.2, .8, tone(wide))); if (sky) dark *= .4;
  // the place on the surface, along the two of its axes that face the eye most
  vec2 q = at * size, qx = vec2(1., 0.), qy = vec2(0., 1.);
  if (!sky) {
    vec2 h = vec2(t.x, 0.), v = vec2(0., t.y), in1 = (at - m) * cells, less = cells / size; float a = inv(m + h), b = inv(m - h), c = inv(m + v), d = inv(m - v); vec3 o = spot(m, w);
    vec3 x = abs(a - w) < abs(b - w) ? spot(m + h, a) - o : o - spot(m - h, b), y = abs(c - w) < abs(d - w) ? spot(m + v, c) - o : o - spot(m - v, d), n = abs(cross(x, y)); o += x * in1.x + y * in1.y; x *= less.x; y *= less.y;
    if (n.y >= n.x && n.y >= n.z) { q = o.xz; qx = x.xz; qy = y.xz; } else if (n.x > n.z) { q = o.zy; qx = x.zy; qy = y.zy; } else { q = o.xy; qx = x.xy; qy = y.xy; }
    float most = 5. * 2. * lens.y / (size.y * w); qx *= min(1., most / max(length(qx), 1e-7)); qy *= min(1., most / max(length(qy), 1e-7));
  }
  float s = max(.4 * smoothstep(.45, .8, dark) * strokes(q, qx, qy, .72, 6. * px, 1.), .4 * smoothstep(.68, .95, dark) * strokes(q, qx, qy, 1.12, 6. * px, 7.)) * (1. - plant);
  // the hand is never quite steady, and goes over most lines twice
  vec2 h = vec2(noise(f / 38.), noise(f / 38. + 40.)) - .5, h2 = vec2(noise(f / 55. + 80.), noise(f / 55. + 120.)) - .5; float press = .6 + .4 * noise(f / 60. + 9.);
  // and it trembles: quick and small (user; slow wide waves looked wrong). SHAKE = how far, in pixels of the screen, TREMBLE = from one wobble to the next
  vec2 shake = (vec2(noise(f / ${TREMBLE} + 160.), noise(f / ${TREMBLE} + 200.)) - .5) * ${SHAKE}, shake2 = (vec2(noise(f / ${TREMBLE} + 240.), noise(f / ${TREMBLE} + 280.)) - .5) * ${SHAKE};
  vec2 u1 = at + (h * 1.6 + shake * bold) * px * p; vec2 e1 = edges(u1, .9 * px); if (bold > 0.) e1 = max(e1, bold * ${WEIGHT} * edges(u1, 1.6 * px)); float leaf = leaves(u1), line = max(e1.x, e1.y) * (1. - leaf), full = 0.; if (line > .05) for (int i = 0; i < 4; i++) { float a = float(i) * 1.5708 + .6; full += .25 * step(.3, outline(u1 + vec2(cos(a), sin(a)) * 6. * px * p, .9 * px)); }
  line *= 1. - .65 * smoothstep(.5, 1., full); line = max(line, .8 * (1. - leaf) * joint(u1)) * press; // small carving all in lines gets lighter ones
  float calm = 1. - .75 * smoothstep(.5, .8, cover); line *= calm; // what shows through gaps between leaves
  line = max(line, .3 * calm * outline(at + (h2 * 4. + shake2 * bold) * px * p, .75 * px) * smoothstep(.45, .7, noise(f / 90. + 30.)));
  float rim = abs(cover - .45) / max(fwidth(cover), .004) / px; line = max(line, .38 * press * (1. - smoothstep(.5, 1.6, rim)) * smoothstep(.3, .6, noise(f / 45. + 60.))); // the loose outline of a clump of leaves
  // lampshades and cloth: the same crisp lines, only lighter (user; a smudged edge on bedding looked blurred)
  vec2 r1 = 2. * px * p; vec2 shine = max(glow(u1), max(max(glow(u1 + vec2(r1.x, 0.)), glow(u1 - vec2(r1.x, 0.))), max(glow(u1 + vec2(0., r1.y)), glow(u1 - vec2(0., r1.y))))); line *= 1. - mix(.62 * shine.x, .5 + .4 * smoothstep(.4, .9, full), shine.y); // cloth not as light as a lamp, or pillows lose their edge; tight pleats are left to the shade
  // here and there a few real leaves are drawn, so that a soft clump still looks like foliage (user). The spots stay with the tree
  if (leaf > .05) { vec3 o = spot(m, w); vec2 b = vec2(o.x + .7 * o.z, o.y) * exp2(floor(log2(w * 26.))); float tuft = smoothstep(.6, .74, noise(b + 11.)) * smoothstep(.25, .5, noise(b * 3.1)); line = max(line, .6 * press * tuft * leaf * max(e1.x, .5 * e1.y)); }
  // paper and lead: the same spot of the screen gets another piece of them with each brush
  vec2 b = f + brush * vec2(137.3, 271.9); float grain = .55 * noise(b / 1.1) + .3 * noise(b / 2.3 + 7.) + .15 * noise(b / 6. + 3.);
  vec2 lay = mat2(.75, .66, -.66, .75) * b; float side = noise(lay / vec2(2.6, 46.)) * .6 + noise(lay / vec2(7., 90.) + 5.) * .4; // the broad side of the lead leaves a faint direction in the shade
  float soft = mix(dark * (.2 + .42 * dark), mass * .62, plant) * (.72 + .56 * side) * (.72 + .56 * (1. - grain));
  line *= smoothstep(-.12, .5, line + .4 + .25 * shine.y - grain); float lead = 1. - (1. - soft) * (1. - s * smoothstep(-.1, .5, s + .45 - grain)); lead = max(max(line, lead), shine.y * (1. - (1. - line) * (1. - lead))); lead = clamp(lead, 0., 1.);
  vec3 paper = vec3(.968, .957, .93) * (.975 + .04 * grain); vec3 sheet = mix(paper, vec3(.16, .16, .18), lead * .92);
  #ifdef TONE_MAPPING
  if (wash > 0.) { vec3 c = linearToOutputTexel(vec4(toneMapping(max(textureLod(shade, at, 0.).rgb, 0.) * white), 1.)).rgb; c = clamp(mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, ${VIVID}), 0., 1.); sheet = mix(sheet, c, wash); } // the color as the normal view shows it, a little stronger
  #endif
  gl_FragColor = vec4(sheet, amount);
}`;

const VERT = 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0., 1.); }';
export class Pencil {
  was = new THREE.Matrix4(); // where the eye was at the last frame in colored pencil
  frames = 0;
  constructor() {
    const v = x => ({ value: x });
    this.u = {
      shade: v(null),
      depth: v(null),
      closed: v(null),
      size: v(new THREE.Vector2()),
      cells: v(new THREE.Vector2()),
      lens: v(new THREE.Vector2()),
      near: v(0.1),
      far: v(2000),
      expo: v(1),
      px: v(1),
      amount: v(1),
      wash: v(0),
      bold: v(0),
      brush: v(0),
      white,
      eye: v(new THREE.Vector3()),
      turn: v(new THREE.Matrix3()),
    };
    const { shade, depth, cells, lens, near, far, expo } = this.u;
    this.close = this.pass({ shade, depth, cells, lens, near, far, expo }, CLOSE);
    this.pen = this.pass(this.u, FRAG);
    this.pen.toneMapped = true; // only makes the function there for the color
    this.pen.transparent = true;
    this.pen.blending = THREE.NormalBlending;
    this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.pen);
    this.sheet.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.sheet);
    this.cam = new THREE.Camera();
  }
  pass(uniforms, fragmentShader) {
    return new THREE.ShaderMaterial({
      uniforms,
      vertexShader: VERT,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.NoBlending,
    });
  }
  // one pass over the whole picture, into `to` or onto the screen
  over(R, material, to) {
    this.sheet.material = material;
    try {
      R.setRenderTarget(to);
      R.render(this.scene, this.cam);
    } finally {
      R.setRenderTarget(null);
    }
  }
  // the picture under the drawing: at most some 2.5 million pixels, which is plenty for tones and lines this wide
  target(R) {
    const s = R.getDrawingBufferSize(this.u.size.value),
      k = Math.min(1, Math.sqrt(2.5e6 / (s.x * s.y))),
      w = Math.max(1, Math.round(s.x * k)),
      h = Math.max(1, Math.round(s.y * k));
    if (this.rt?.width === w && this.rt.height === h) return this.rt;
    this.dispose();
    const d = new THREE.DepthTexture(w, h, THREE.FloatType);
    d.minFilter = d.magFilter = THREE.NearestFilter;
    this.rt = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      depthTexture: d,
      samples: 4,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    });
    this.flat = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.FloatType,
      depthBuffer: false,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });
    return this.rt;
  }
  // the picture and how far away each point is, for the drawing. leaves: the materials of leaves; lines: what lies over the house (the outline of the selection, the wiring), which stays as it is
  take(R, scene, cam, lines, leaves) {
    const rt = this.target(R),
      u = this.u,
      seen = lines.visible;
    lines.visible = false;
    mark.value = 1;
    for (const o of leaves) o.alphaToCoverage = false;
    /* or their mark in the alpha would punch holes in them */ try {
      R.setRenderTarget(rt);
      R.render(scene, cam);
    } finally {
      R.setRenderTarget(null);
      lines.visible = seen;
      mark.value = 0;
      for (const o of leaves) o.alphaToCoverage = true;
    }
    u.shade.value = rt.texture;
    u.cells.value.set(rt.width, rt.height);
    u.depth.value = rt.depthTexture;
    u.near.value = cam.near;
    u.far.value = cam.far;
    u.expo.value = R.toneMappingExposure;
    u.px.value = Math.max(1, R.getPixelRatio());
    const t = Math.tan((cam.fov * Math.PI) / 360) / cam.zoom;
    u.lens.value.set(t * cam.aspect, t);
    cam.getWorldPosition(u.eye.value);
    u.turn.value.setFromMatrix4(cam.matrixWorld);
    u.closed.value = null;
    this.over(R, this.close, this.flat);
    u.closed.value = this.flat.texture;
  }
  // The grain of paper and lead stays put on the screen, which shows as soon as the house moves under it. In colored pencil it is therefore one of five, another every second frame while one moves (user). Standing still it rests, and nothing is drawn for it
  turnBrush(cam, wash) {
    const b = this.u.brush;
    if (!wash) {
      b.value = 0;
      return;
    }
    if (this.was.equals(cam.matrixWorld)) return;
    this.was.copy(cam.matrixWorld);
    if (++this.frames % 2 === 0) b.value = (b.value + 1 + Math.floor(Math.random() * 4)) % 5;
  }
  // amount: 1 = only the drawing, less = over the picture that is already there; wash: how much of the colors is in it
  draw(R, scene, cam, lines, leaves, amount = 1, wash = 0) {
    const clear = R.autoClear;
    this.take(R, scene, cam, lines, leaves);
    this.u.amount.value = amount;
    this.u.wash.value = wash;
    this.u.bold.value = wash / WASH;
    this.turnBrush(cam, wash);
    R.autoClear = amount >= 1;
    try {
      this.over(R, this.pen, null);
    } finally {
      R.autoClear = clear;
    }
    if (lines.visible) {
      R.autoClear = false;
      try {
        R.render(lines, cam);
      } finally {
        R.autoClear = clear;
      }
    }
  }
  dispose() {
    this.rt?.depthTexture.dispose();
    this.rt?.dispose();
    this.flat?.dispose();
    this.rt = this.flat = null;
  }
}
