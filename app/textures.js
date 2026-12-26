// Surface patterns, drawn once on the graphics chip when first needed; nothing is downloaded. Each tile repeats without seams and holds
// colour relative to the material's own (its average is divided out when used, so the material colour stays the average) and height in alpha.
// Tile coordinates are feet: u across the grain, v along it. Boards, gaps and shifts from piece to piece are added while drawing (see SURFACE).
import * as THREE from 'three';
const NOISE = `
uint pcg(uint v) { uint s = v * 747796405u + 2891336453u, w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
float rnd(ivec2 c, int seed) { return float(pcg(uint(c.x) + pcg(uint(c.y) + pcg(uint(seed)))) >> 8u) / 16777216.; }
float vn(vec2 p, ivec2 f, int seed) { p *= vec2(f); ivec2 i = ivec2(floor(p)); vec2 t = fract(p); t = t * t * t * (t * (t * 6. - 15.) + 10.); ivec2 a = ((i % f) + f) % f, b = (a + 1) % f; return mix(mix(rnd(a, seed), rnd(ivec2(b.x, a.y), seed), t.x), mix(rnd(ivec2(a.x, b.y), seed), rnd(b, seed), t.x), t.y); }
float fbm(vec2 p, ivec2 f, int seed, int oct) { float s = 0., a = 1., n = 0.; for (int i = 0; i < oct; i++) { s += a * vn(p, f, seed + i * 17); n += a; a *= .5; f *= 2; } return s / n; }
float late(float f, float w) { float s = fract(f), q = clamp(fwidth(f), .02, .5); return smoothstep(.35, .9, s) * (1. - smoothstep(1. - max(.07, q), 1., s)) * (1. - smoothstep(.35, .8, w)); } // dark late wood builds up slowly through a year ring, then stops
`;
export const PATTERNS = {
  // sawn softwood: year rings cut by the saw, straight in places and arched in others, with a knot here and there
  fir: { size: [4, 12], px: [2048, 2048], bump: .5, code: `
    float w = fbm(p, ivec2(7, 3), 1, 3), w2 = fbm(p, ivec2(26, 9), 2, 2), f = p.x * 150. + 48. * w + 3. * w2, knot = 0.;
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { ivec2 g = ivec2(4, 5), c = ivec2(floor(p * vec2(g))) + ivec2(i, j), k = (c + g) % g; if (rnd(k, 31) > .3) continue; vec2 d = (p - (vec2(c) + .2 + .6 * vec2(rnd(k, 32), rnd(k, 33))) / vec2(g)) * vec2(4., 12.); float r = .022 + .03 * rnd(k, 34), e = length(d * vec2(1., .55)); f += 9. * exp(-dot(d * vec2(1., .3), d * vec2(1., .3)) / (r * r * 14.)); knot = max(knot, 1. - smoothstep(r * .75, r * 1.25, e)); }
    float l = late(f, fwidth(f)) * (.3 + .75 * vn(p, ivec2(11, 4), 5)), fib = fbm(p, ivec2(420, 12), 6, 2), tone = fbm(p, ivec2(14, 3), 7, 4);
    c = vec3(.93, .9, .86) * (.84 + .42 * (tone - .5) + .32 * (fib - .5)); c *= mix(vec3(1.), vec3(.68, .5, .36), clamp(l, 0., 1.)); c *= mix(vec3(1.), vec3(.42, .27, .17), knot * .85); h = .5 + .25 * l + .3 * (fib - .5);` },
  // vertical grain softwood for joinery: sawn so the year rings show as fine, nearly straight lines
  finegrain: { size: [2, 8], px: [2048, 2048], bump: .2, code: `
    float w = fbm(p, ivec2(4, 1), 51, 3), w2 = fbm(p, ivec2(24, 4), 52, 2), f = p.x * 210. + 16. * w + .9 * w2, l = late(f, fwidth(f)) * (.35 + .65 * vn(p, ivec2(17, 2), 53)), fib = fbm(p, ivec2(500, 14), 54, 2), tone = fbm(p, ivec2(18, 1), 55, 4);
    c = vec3(.94, .91, .87) * (.88 + .24 * (tone - .5) + .15 * (fib - .5)); c *= mix(vec3(1.), vec3(.73, .59, .45), clamp(l, 0., 1.)); h = .5 + .12 * l + .25 * (fib - .5);` },
  // poured concrete: cloudy, sandy, with small air holes
  concrete: { size: [6, 6], px: [2048, 2048], bump: .5, code: `
    float cl = fbm(p, ivec2(5, 5), 61, 5), md = fbm(p, ivec2(38, 38), 62, 4), sand = fbm(p, ivec2(700, 700), 63, 2), hole = 0.;
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { ivec2 n = ivec2(64), q = ivec2(floor(p * vec2(n))) + ivec2(i, j), k = (q + n) % n; if (rnd(k, 64) > .16) continue; vec2 d = p * vec2(n) - vec2(q) - .15 - .7 * vec2(rnd(k, 65), rnd(k, 66)); float r = .035 + .11 * pow(rnd(k, 67), 4.); hole = max(hole, 1. - smoothstep(r * .6, r * 1.1, length(d))); }
    c = vec3(.8, .795, .78) * (1. + .3 * (cl - .5) + .16 * (md - .5) + .22 * (sand - .5)) * (1. - .5 * hole); h = .6 + .16 * (sand - .5) + .1 * (md - .5) - .5 * hole;` },
  // sand finish stucco, floated by hand
  stucco: { size: [4, 4], px: [2048, 2048], bump: 1, code: `
    float cl = fbm(p, ivec2(4, 5), 71, 4), fl = fbm(p, ivec2(22, 26), 72, 3), gr = fbm(p, ivec2(330, 330), 73, 2), big = smoothstep(.62, .85, vn(p, ivec2(190, 190), 74)); h = .4 + .5 * (gr - .5) + .22 * big + .25 * (fl - .5);
    c = vec3(.86) * (1. + .1 * (cl - .5) + .08 * (fl - .5) + .3 * (gr - .5) + .05 * big);` },
  // furniture hardwood such as walnut: soft bands and short dark pores
  hardwood: { size: [2, 8], px: [1024, 2048], bump: .3, code: `
    float a = fbm(p, ivec2(60, 3), 11, 3), b = fbm(p, ivec2(6, 2), 12, 4), pore = smoothstep(.66, .82, vn(p, ivec2(300, 36), 13)), fig = sin((p.x * 7. + b * 6.) * 6.2831853);
    float v = .78 + .3 * (a - .5) + .07 * fig + .35 * (b - .5) - .13 * pore; c = v * vec3(1., .97 + .02 * fig, .93 + .04 * fig); h = .6 - .4 * pore;` },
  // softwood plywood: a sheet peeled off the log, so the rings show as big wandering loops
  plywood: { size: [4, 8], px: [2048, 2048], bump: .25, code: `
    float w = fbm(p, ivec2(5, 2), 21, 2), j = fbm(p, ivec2(34, 7), 22, 3), f = 44. * w + 2.4 * j + p.x * 6., l = late(f, fwidth(f)) * (.4 + .7 * vn(p, ivec2(7, 5), 23)), fib = fbm(p, ivec2(380, 14), 24, 2), t = fbm(p, ivec2(3, 2), 25, 3), check = smoothstep(.8, .9, vn(p, ivec2(260, 22), 26));
    c = vec3(.95, .91, .85) * (.86 + .24 * (t - .5) + .16 * (fib - .5) - .07 * check); c *= mix(vec3(1.), vec3(.74, .55, .38), clamp(l, 0., 1.)); h = .5 + .2 * l + .25 * (fib - .5) - .2 * check;` },
  // artificial grass: thousands of separate blades leaning every way, greens of three batches, some curled tan thatch below
  turf: { size: [2, 2], px: [2048, 2048], bump: .9, code: `
    const int N = 104; float best = -1.; c = vec3(.05, .07, .03); h = 0.; ivec2 o = ivec2(floor(p * float(N)));
    for (int i = -5; i <= 5; i++) for (int j = -5; j <= 5; j++) for (int b = 0; b < 2; b++) { ivec2 q = o + ivec2(i, j), k = (q + N) % N; int s = 41 + b * 9; bool tan_ = b == 0 && rnd(k, s) < .22; float an = 6.2831853 * rnd(k, s + 1), len = (tan_ ? 2.2 : 2.6 + 2.2 * rnd(k, s + 2)); vec2 d = p * float(N) - vec2(q) - vec2(rnd(k, s + 3), rnd(k, s + 4)), dir = vec2(cos(an), sin(an)), sd = vec2(-dir.y, dir.x);
      float t = dot(d, dir) / len; if (t < 0. || t > 1.) continue; float x = dot(d, sd) - (rnd(k, s + 5) - .5) * 1.6 * t * t, wd = (tan_ ? .13 : .21) * (1. - .75 * t * t); if (abs(x) > wd) continue;
      float z = (tan_ ? .1 : .35) + .35 * rnd(k, s + 6) + .3 * t; if (z <= best) continue; best = z; float m = rnd(k, s + 7), rib = abs(x) / wd; vec3 g = tan_ ? vec3(.62, .52, .25) : m < .45 ? vec3(.2, .5, .13) : m < .8 ? vec3(.27, .6, .16) : vec3(.38, .66, .2); c = g * (.2 + .95 * t) * (1. - .22 * smoothstep(.0, .3, .3 - rib)) * (.25 + .85 * z); h = z * (1. - .15 * rib); }` },
};
export function draw(R, name) { // → { rt, map, avg, size, bump }
  const P = PATTERNS[name], cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), scene = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad); const old = R.getRenderTarget(), alpha = R.getClearAlpha();
  const V = 'out vec2 q; void main() { q = uv; gl_Position = vec4(position.xy, 0., 1.); }', mat = (body, uniforms = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: V, fragmentShader: `precision highp float; precision highp int; in vec2 q; out vec4 o_;${NOISE}\n${body}` });
  const rt = new THREE.WebGLRenderTarget(...P.px, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8, depthBuffer: false }), dot1 = new THREE.WebGLRenderTarget(1, 1, { type: THREE.FloatType, depthBuffer: false });
  const run = (m, t) => { quad.material = m; R.setRenderTarget(t); R.render(scene, cam); m.dispose(); }; run(mat(`void main() { vec2 p = q; vec3 c = vec3(1.); float h = .5; ${P.code} o_ = vec4(clamp(c, 0., 1.), clamp(h, 0., 1.)); }`), rt); run(mat('uniform sampler2D t; void main() { o_ = textureLod(t, vec2(.5), 20.); }', { t: { value: rt.texture } }), dot1);
  const px = new Float32Array(4); R.readRenderTargetPixels(dot1, 0, 0, 1, 1, px); R.setRenderTarget(old); R.setClearAlpha(alpha); dot1.dispose(); quad.geometry.dispose(); return { rt, map: rt.texture, avg: [...px.slice(0, 3)].map(v => Math.max(.02, v)), size: P.size, bump: P.bump };
}
// put a pattern on a standard material. boards: { w, l, gap, vary, stack } in feet; without l they run the full length, with stack the ends line up, as for paving
export const surface = (tex, m) => { const b = m.boards; return { key: `surface${b ? 'B' : ''}${b?.stack ? 'S' : ''}${m.pattern === 'turf' ? 'T' : ''}${/concrete|stucco/.test(m.pattern) ? 'M' : ''}`,
  uniforms: { sAvg: { value: new THREE.Vector3(...tex.avg) }, sSize: { value: new THREE.Vector2(...tex.size) }, sBump: { value: tex.bump * (m.relief ?? 1) }, sBoard: { value: new THREE.Vector4(b?.w || 1, b?.l || 0, b?.gap ?? .008, b?.vary ?? .3) }, sShift: { value: b?.shift || 0 } },
  head: `${b ? '#define BOARDS\n' : ''}${b?.stack ? '#define STACK\n' : ''}${/concrete|stucco/.test(m.pattern) ? '#define CLOUDS\n' : ''}${m.pattern === 'turf' ? '#define TURF\n' : ''}uniform vec3 sAvg; uniform vec2 sSize; uniform float sBump, sShift; uniform vec4 sBoard; vec2 sSlope;
vec3 sHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
float sNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(sHash(i).x, sHash(i + vec2(1., 0.)).x, f.x), mix(sHash(i + vec2(0., 1.)).x, sHash(i + 1.).x, f.x), f.y); }
vec4 sTile(vec2 p, vec2 a, vec2 b, out vec2 s) { vec2 e = max(vec2(length(vec2(a.x, b.x)), length(vec2(a.y, b.y))), .7 * sSize / 2048.); vec4 t = textureGrad(map, p / sSize, a / sSize, b / sSize); s = vec2(textureGrad(map, (p + vec2(e.x, 0.)) / sSize, a / sSize, b / sSize).a, textureGrad(map, (p + vec2(0., e.y)) / sSize, a / sSize, b / sSize).a) - t.a; s *= .0035 / max(e, .0035); return t; }
`,
  map: `{ vec2 p = vMapUv, a = dFdx(p), b = dFdy(p); float tone = 1., gap = 1.; vec2 edge = vec2(0.);
#ifdef BOARDS
  { float W = sBoard.x, L = sBoard.y, x = (p.x + sShift) / W, i = floor(x), fw = length(vec2(a.x, b.x)), fl = length(vec2(a.y, b.y)), j = 0., g = sBoard.z * .5, dx = (x - i) * W, d = min(dx, W - dx); edge.x = (dx < W * .5 ? -1. : 1.) * (1. - smoothstep(g, g + .012, d));
    float open = mix(clamp((d - g) / max(fw, .002) + .5, 0., 1.), 1. - 2. * g / W, smoothstep(.25, .8, fw / W)); if (L > 0.) { 
#ifdef STACK
    float y = p.y / L;
#else
    float y = p.y / L + sHash(vec2(i, 7.)).x;
#endif
     j = floor(y); float dy = (y - j) * L, e = min(dy, L - dy); open *= mix(clamp((e - g * .6) / max(fl, .002) + .5, 0., 1.), 1. - 1.2 * g / L, smoothstep(.1, .5, fl)); }
    vec3 h = sHash(vec2(i + 311., j + 97.)); p += floor(h.xy * 997.) * vec2(.37, .73); tone = 1. + (h.z - .5) * sBoard.w * (1. - smoothstep(.4, 1.2, fw / W)); gap = mix(.07, 1., open); edge *= 1. - smoothstep(.004, .02, fw); }
#endif
#ifdef CLOUDS
  tone *= .94 + .07 * sNoise(vMapUv * .31) + .05 * sNoise(vMapUv * .9 + 9.);
#endif
  vec4 t = sTile(p, a, b, sSlope); vec3 k = t.rgb / sAvg;
#ifdef TURF
  { vec2 s2; const mat2 r = mat2(.8, .6, -.6, .8); vec4 u = sTile(r * p + 5.3, r * a, r * b, s2); float m = smoothstep(.42, .58, sNoise(p * 1.7)); k = mix(k, u.rgb / sAvg, m); sSlope = mix(sSlope, s2 * r, m); tone = .8 + .24 * sNoise(p * .55) + .16 * sNoise(p * 3.1); }
#endif
  sSlope = sSlope * sBump * 2.2 + edge * .5; diffuseColor.rgb *= k * tone * gap; }`,
  normal: `{ vec3 e0 = dFdx(-vViewPosition), e1 = dFdy(-vViewPosition), n = normal, c1 = cross(e1, n), c0 = cross(n, e0); vec2 s0 = dFdx(vMapUv), s1 = dFdy(vMapUv); vec3 U = c1 * s0.x + c0 * s1.x, V = c1 * s0.y + c0 * s1.y; float d = max(dot(U, U), dot(V, V)); if (d > 0.) normal = normalize(n - (U * sSlope.x + V * sSlope.y) * inversesqrt(d) * float(faceDirection)); }` }; };
