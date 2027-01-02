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
  fir: {
    size: [4, 12],
    px: [2048, 2048],
    bump: 0.5,
    code: `
    float w = fbm(p, ivec2(7, 3), 1, 3), w2 = fbm(p, ivec2(26, 9), 2, 2), f = p.x * 150. + 48. * w + 3. * w2, knot = 0.;
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { ivec2 g = ivec2(4, 5), c = ivec2(floor(p * vec2(g))) + ivec2(i, j), k = (c + g) % g; if (rnd(k, 31) > .3) continue; vec2 d = (p - (vec2(c) + .2 + .6 * vec2(rnd(k, 32), rnd(k, 33))) / vec2(g)) * vec2(4., 12.); float r = .022 + .03 * rnd(k, 34), e = length(d * vec2(1., .55)); f += 9. * exp(-dot(d * vec2(1., .3), d * vec2(1., .3)) / (r * r * 14.)); knot = max(knot, 1. - smoothstep(r * .75, r * 1.25, e)); }
    float l = late(f, fwidth(f)) * (.3 + .75 * vn(p, ivec2(11, 4), 5)), fib = fbm(p, ivec2(420, 12), 6, 2), tone = fbm(p, ivec2(14, 3), 7, 4);
    c = vec3(.93, .9, .86) * (.84 + .42 * (tone - .5) + .32 * (fib - .5)); c *= mix(vec3(1.), vec3(.68, .5, .36), clamp(l, 0., 1.)); c *= mix(vec3(1.), vec3(.42, .27, .17), knot * .85); h = .5 + .25 * l + .3 * (fib - .5);`,
  },
  // vertical grain softwood for joinery: sawn so the year rings show as fine, nearly straight lines
  finegrain: {
    size: [2, 8],
    px: [2048, 2048],
    bump: 0.2,
    code: `
    float w = fbm(p, ivec2(4, 1), 51, 3), w2 = fbm(p, ivec2(24, 4), 52, 2), f = p.x * 210. + 16. * w + .9 * w2, l = late(f, fwidth(f)) * (.35 + .65 * vn(p, ivec2(17, 2), 53)), fib = fbm(p, ivec2(500, 14), 54, 2), tone = fbm(p, ivec2(18, 1), 55, 4);
    c = vec3(.94, .91, .87) * (.88 + .24 * (tone - .5) + .15 * (fib - .5)); c *= mix(vec3(1.), vec3(.73, .59, .45), clamp(l, 0., 1.)); h = .5 + .12 * l + .25 * (fib - .5);`,
  },
  // poured concrete: cloudy, sandy, with small air holes
  concrete: {
    size: [6, 6],
    px: [2048, 2048],
    bump: 0.5,
    code: `
    float cl = fbm(p, ivec2(5, 5), 61, 5), md = fbm(p, ivec2(38, 38), 62, 4), sand = fbm(p, ivec2(700, 700), 63, 2), hole = 0.;
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { ivec2 n = ivec2(64), q = ivec2(floor(p * vec2(n))) + ivec2(i, j), k = (q + n) % n; if (rnd(k, 64) > .16) continue; vec2 d = p * vec2(n) - vec2(q) - .15 - .7 * vec2(rnd(k, 65), rnd(k, 66)); float r = .035 + .11 * pow(rnd(k, 67), 4.); hole = max(hole, 1. - smoothstep(r * .6, r * 1.1, length(d))); }
    c = vec3(.8, .795, .78) * (1. + .3 * (cl - .5) + .16 * (md - .5) + .22 * (sand - .5)) * (1. - .5 * hole); h = .6 + .16 * (sand - .5) + .1 * (md - .5) - .5 * hole;`,
  },
  // rough poured concrete: sand and pebbles showing through the cement, more in some places than others, air holes of all sizes, pits and a few hairline cracks
  aggregate: {
    size: [5, 5],
    px: [2048, 2048],
    bump: 0.8,
    code: `
    float cl = fbm(p, ivec2(4, 4), 81, 5), bare = smoothstep(.36, .62, fbm(p, ivec2(6, 6), 82, 4)), md = fbm(p, ivec2(44, 44), 83, 4), sand = fbm(p, ivec2(560, 560), 84, 2), grit = vn(p, ivec2(420, 420), 85), hole = 0., st = 0.; vec3 sc = vec3(.6); vec2 wob = vec2(vn(p, ivec2(300, 300), 86), vn(p, ivec2(300, 300), 87)) - .5;
    for (int l = 0; l < 2; l++) { ivec2 n = ivec2(l == 0 ? 84 : 190); int s = 90 + l * 12; for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { ivec2 q = ivec2(floor(p * vec2(n))) + ivec2(i, j), k = (q + n) % n; if (rnd(k, s) > .2 + .7 * bare) continue;
      vec2 d = p * vec2(n) - vec2(q) - .2 - .6 * vec2(rnd(k, s + 1), rnd(k, s + 2)) + wob * .3; float an = 6.2831853 * rnd(k, s + 3), r = .16 + .3 * rnd(k, s + 4); d = mat2(cos(an), sin(an), -sin(an), cos(an)) * d; d.y *= 1.1 + .7 * rnd(k, s + 5); float a = (1. - smoothstep(r * .7, r, length(d))) * (.35 + .65 * rnd(k, s + 6)); if (a <= st) continue; st = a; float t = rnd(k, s + 7); sc = t < .4 ? vec3(.62, .61, .59) : t < .62 ? vec3(.78, .72, .62) : t < .8 ? vec3(.42, .42, .43) : t < .92 ? vec3(.93, .92, .88) : vec3(.6, .47, .38); } }
    for (int l = 0; l < 2; l++) { ivec2 n = ivec2(l == 0 ? 58 : 13); int s = 120 + l * 8; for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { ivec2 q = ivec2(floor(p * vec2(n))) + ivec2(i, j), k = (q + n) % n; if (rnd(k, s) > (l == 0 ? .2 : .3)) continue; vec2 d = p * vec2(n) - vec2(q) - .2 - .6 * vec2(rnd(k, s + 1), rnd(k, s + 2)) + wob * (l == 0 ? .1 : .06); float r = l == 0 ? .04 + .14 * pow(rnd(k, s + 3), 3.) : .03 + .05 * rnd(k, s + 3); hole = max(hole, 1. - smoothstep(r * .6, r * 1.1, length(d * vec2(1., 1. + .5 * rnd(k, s + 4))))); } }
    float crack = 0.; for (int l = 0; l < 2; l++) { vec2 e = l == 0 ? p : p.yx; float at = .31 + .34 * float(l) + .16 * (fbm(vec2(.5, e.y), ivec2(1, 3), 140 + l, 2) - .5) + .035 * (fbm(vec2(.5, e.y), ivec2(1, 19), 144 + l, 5) - .5), on = smoothstep(.5, .72, vn(vec2(.5, e.y), ivec2(1, 4), 150 + l)); crack = max(crack, on * (1. - smoothstep(.0002 + .0003 * on, .0009 + .0004 * on, abs(e.x - at)))); }
    c = vec3(.72, .71, .69) * (1. + .34 * (cl - .5) + .2 * (md - .5) + .34 * (sand - .5) + .16 * (grit - .5)); c = mix(c, sc * (.94 + .3 * (sand - .5)), st * .85); c *= (1. - .55 * hole) * (1. - .45 * crack); h = .55 + .2 * (sand - .5) + .14 * (md - .5) + .14 * st - .5 * hole - .22 * crack;`,
  },
  // concrete cast against rough boards: their raised grain pressed into it as wandering loops, with small air holes. Needs `boards`. The pale scuffs are not in the tile but laid over the whole wall while drawing (SCUFF), so that they run on across the joints: a board all pale between two dark ones made the boards far too plain to see (user)
  boardform: {
    size: [4, 8],
    px: [2048, 2048],
    bump: 0.9,
    code: `
    float w = fbm(p, ivec2(15, 6), 601, 2), j = fbm(p, ivec2(130, 44), 602, 3), rag = fbm(p, ivec2(300, 150), 612, 3), f = 15. * w + p.x * 62. + 1.5 * j + .4 * (rag - .5), s = fract(f), aa = clamp(fwidth(f), .03, .4);
    float band = smoothstep(.42 - aa, .42 + aa, s) * (1. - smoothstep(1. - 2. * aa, 1., s)) * (.55 + .45 * s) * (.35 + .65 * smoothstep(.3, .6, vn(p, ivec2(18, 7), 607))), fib = fbm(p, ivec2(520, 26), 603, 2), ru = fbm(p, ivec2(170, 60), 605, 3), sand = fbm(p, ivec2(900, 1000), 606, 1), hole = 0.;
    { ivec2 n = ivec2(110, 220), k = ivec2(floor(p * vec2(n))) % n; if (rnd(k, 608) < .05) { float r = .06 + .2 * pow(rnd(k, 611), 3.); hole = 1. - smoothstep(r * .6, r * 1.1, length(fract(p * vec2(n)) - .3 - .4 * vec2(rnd(k, 609), rnd(k, 610)))); } }
    c = vec3(.62) * (1. + .2 * (fib - .5) + .18 * (sand - .5) + .36 * (ru - .5) + .22 * (rag - .5)) * (1. - .3 * band) * (1. - .45 * hole); h = .6 - .4 * band + .12 * (fib - .5) + .1 * (sand - .5) - .35 * hole;`,
  },
  // concrete cast against sawn boards 7" wide, after photos of a real wall: faint grain, knots, pinholes, smudges of lime. The seams between the boards, their uneven tone and the stains across them are added while drawing (PLANK)
  plankform: {
    size: [4, 8],
    px: [2048, 2048],
    bump: 0.9,
    code: `
    float w = fbm(p, ivec2(9, 3), 701, 3), f = p.x * 96. + 20. * w, knot = 0., ring = 0., hole = 0.;
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { ivec2 g = ivec2(7), c0 = ivec2(floor(p * vec2(g))) + ivec2(i, j), k = ((c0 % g) + g) % g; if (rnd(k, 702) > .42) continue; vec2 d = (p - (vec2(c0) + .2 + .6 * vec2(rnd(k, 703), rnd(k, 704))) / vec2(g)) * vec2(4., 8.); float r = .035 + .05 * rnd(k, 705), e = length(d * vec2(1., .6 + .35 * rnd(k, 717))) * (.72 + .56 * fbm(p, ivec2(24, 48), 718, 3));
      f += 6. * exp(-(d.x * d.x + .12 * d.y * d.y) / (r * r * 7.)) * clamp(d.x / r, -1., 1.); float a = 1. - smoothstep(r * .8, r * 1.25, e + .012 * (vn(p, ivec2(70, 140), 706) - .5)); knot = max(knot, a); ring = max(ring, a * (.5 + .5 * cos(e / r * 13. + 5. * fbm(p, ivec2(50, 90), 707, 2)))); }
    f += 1.3 * fbm(p, ivec2(90, 16), 708, 2); float s = fract(f), line = smoothstep(.3, .85, s) * (1. - smoothstep(.88, 1., s)) * smoothstep(.3, .65, vn(p, ivec2(16, 10), 709)) * (1. - knot), fib = fbm(p, ivec2(420, 26), 710, 2), sand = fbm(p, ivec2(800, 1100), 711, 1), ru = fbm(p, ivec2(60, 50), 712, 4), nick = smoothstep(.72, .84, vn(p, ivec2(170, 36), 713)) * smoothstep(.45, .7, vn(p, ivec2(14, 12), 714));
    for (int l = 0; l < 2; l++) { ivec2 n = l == 0 ? ivec2(96, 192) : ivec2(44, 88), k = ivec2(floor(p * vec2(n))) % n; int sd = 720 + 10 * l; if (rnd(k, sd) < (l == 0 ? .02 : .012)) { float r = .08 + .2 * pow(rnd(k, sd + 1), 3.); vec2 d = fract(p * vec2(n)) - .3 - .4 * vec2(rnd(k, sd + 2), rnd(k, sd + 3)); hole = max(hole, 1. - smoothstep(r * .6, r * 1.1, length(d * vec2(1., .5 + .5 * rnd(k, sd + 4))) * (.6 + .8 * vn(p, ivec2(260, 520), 716)))); } }
    float lime = smoothstep(.5, .72, .6 * fbm(p, ivec2(10, 9), 715, 4) + .4 * ru);
    c = vec3(.62) * (1. + .12 * (fib - .5) + .12 * (sand - .5) + .22 * (ru - .5)) * (1. - .1 * line) * (1. - .12 * nick) * (1. - .07 * knot - .17 * ring) * (1. - .55 * hole) * (1. + .16 * lime); h = .6 - .2 * line + .14 * (fib - .5) + .12 * (sand - .5) + .22 * (ru - .5) - .2 * nick - .12 * knot - .28 * ring - .4 * hole;`,
  },
  // sand finish stucco, floated by hand
  stucco: {
    size: [4, 4],
    px: [2048, 2048],
    bump: 1,
    code: `
    float cl = fbm(p, ivec2(4, 5), 71, 4), fl = fbm(p, ivec2(22, 26), 72, 3), gr = fbm(p, ivec2(330, 330), 73, 2), big = smoothstep(.62, .85, vn(p, ivec2(190, 190), 74)); h = .4 + .5 * (gr - .5) + .22 * big + .25 * (fl - .5);
    c = vec3(.86) * (1. + .1 * (cl - .5) + .08 * (fl - .5) + .3 * (gr - .5) + .05 * big);`,
  },
  // washed linen: a loose weave with thicker threads here and there, and the soft creases it keeps from being washed
  linen: {
    size: [2, 2],
    px: [2048, 2048],
    bump: 1.6,
    code: `
    vec2 w = p + .02 * (vec2(fbm(p, ivec2(5, 5), 401, 3), fbm(p, ivec2(5, 5), 402, 3)) - .5); float a = fbm(w, ivec2(5, 8), 403, 3), b = fbm(w, ivec2(13, 10), 404, 3), crease = pow(1. - abs(a * 2. - 1.), 7.) * .8 + pow(1. - abs(b * 2. - 1.), 6.) * .4, soft = fbm(p, ivec2(9, 9), 405, 3);
    float tx = vn(p, ivec2(420, 9), 406), ty = vn(p, ivec2(9, 420), 407), slub = smoothstep(.72, .95, vn(p, ivec2(300, 14), 408)) + smoothstep(.72, .95, vn(p, ivec2(14, 300), 409)), th = tx + ty - 1.;
    c = vec3(.8) * (1. + .09 * th + .06 * slub + .1 * (soft - .5) + .05 * crease); h = .4 + .3 * crease + .25 * (soft - .5) + .05 * th + .03 * slub;`,
  },
  // furniture hardwood such as walnut: soft bands and short dark pores
  hardwood: {
    size: [2, 8],
    px: [1024, 2048],
    bump: 0.3,
    code: `
    float a = fbm(p, ivec2(60, 3), 11, 3), b = fbm(p, ivec2(6, 2), 12, 4), pore = smoothstep(.66, .82, vn(p, ivec2(300, 36), 13)), fig = sin((p.x * 7. + b * 6.) * 6.2831853);
    float v = .78 + .3 * (a - .5) + .07 * fig + .35 * (b - .5) - .13 * pore; c = v * vec3(1., .97 + .02 * fig, .93 + .04 * fig); h = .6 - .4 * pore;`,
  },
  // hardwood picked for an even look, as rift sawn oak or select walnut: fine straight grain, short pores, no dark streaks
  quiet: {
    size: [2, 8],
    px: [2048, 2048],
    bump: 0.2,
    code: `
    float w = fbm(p, ivec2(4, 1), 411, 2), a = fbm(p + vec2(.012 * w, 0.), ivec2(90, 2), 412, 3), b = fbm(p, ivec2(5, 1), 413, 3), fib = fbm(p, ivec2(420, 10), 414, 2), pore = smoothstep(.68, .84, vn(p, ivec2(380, 44), 415));
    c = vec3(.9, .885, .865) * (1. + .15 * (a - .5) + .1 * (b - .5) + .12 * (fib - .5) - .08 * pore); h = .6 - .35 * pore + .1 * (fib - .5);`,
  },
  // oak veneer, sliced flat off the log: tall arches between nearly straight lines, in strips 6" wide laid side by side like the pages of a book, so each strip mirrors the next
  crown: {
    size: [2, 4],
    px: [2048, 2048],
    bump: 0.25,
    code: `
    float s = p.x * 4., n = floor(s), x = s - n; if (mod(n, 2.) > .5) x = 1. - x; vec2 m = vec2(x * .25, p.y); float X = (x - .47 - .08 * (vn(m, ivec2(4, 3), 71) - .5)) * .5, bend = fbm(m, ivec2(12, 4), 72, 2), jag = fbm(m, ivec2(90, 14), 73, 2) - .5, near = exp(-X * X * 90.);
    float f = 36. * p.y + 58. * (.9 + .2 * vn(m, ivec2(4, 2), 74)) * sqrt(X * X + .0012) + 2.2 * bend + (.5 + 1.5 * near) * jag + .2 * vn(p, ivec2(8, 6), 75), l = late(f, fwidth(f)) * (.45 + .6 * vn(m, ivec2(24, 9), 76));
    float fib = fbm(p, ivec2(520, 16), 77, 2), pore = smoothstep(.6, .8, vn(p, ivec2(640, 70), 78)) * (.25 + .75 * l), tone = fbm(m, ivec2(12, 2), 79, 3);
    c = vec3(.94, .9, .84) * (.9 + .2 * (tone - .5) + .16 * (fib - .5) + .03 * (rnd(ivec2(int(n), 0), 80) - .5)); c *= mix(vec3(1.), vec3(.72, .58, .44), clamp(l, 0., 1.)); c *= 1. - .22 * pore; h = .55 - .3 * pore + .15 * (fib - .5);`,
  },
  // solid oak stained dark: the same arches, with open pores that took the stain and stand out nearly black
  darkoak: {
    size: [2, 4],
    px: [2048, 2048],
    bump: 0.5,
    code: `
    float s = p.x * 4., n = floor(s), x = s - n; if (mod(n, 2.) > .5) x = 1. - x; vec2 m = vec2(x * .25, p.y); float X = (x - .47 - .12 * (vn(m, ivec2(4, 3), 171) - .5)) * .5, bend = fbm(m, ivec2(12, 4), 172, 2), jag = fbm(m, ivec2(90, 14), 173, 2) - .5, near = exp(-X * X * 90.);
    float f = 22. * p.y + 66. * (.9 + .2 * vn(m, ivec2(4, 2), 174)) * sqrt(X * X + .0012) + 2.6 * bend + (.5 + 1.5 * near) * jag, l = late(f, fwidth(f)) * (.55 + .6 * vn(m, ivec2(24, 9), 176));
    float fib = fbm(p, ivec2(420, 14), 177, 2), pore = smoothstep(.5, .74, vn(p, ivec2(560, 52), 178)) * (.3 + .7 * smoothstep(.1, .6, l)), tone = fbm(m, ivec2(12, 2), 179, 3);
    c = vec3(.94, .9, .86) * (.9 + .4 * (tone - .5) + .3 * (fib - .5)); c *= mix(vec3(1.), vec3(.5, .42, .36), clamp(l, 0., 1.)); c *= 1. - .5 * pore; h = .6 - .45 * pore - .1 * l + .15 * (fib - .5);`,
  },
  // velvet: short pile, brushed a little this way and that; the larger marks and the way it lightens toward its edges are added while drawing (VELVET)
  velvet: {
    size: [2, 2],
    px: [2048, 2048],
    bump: 0.7,
    code: `
    vec2 w = p + .03 * (vec2(fbm(p, ivec2(6), 601, 3), fbm(p, ivec2(6), 602, 3)) - .5); float pile = fbm(p, ivec2(430, 300), 603, 2), rib = vn(w, ivec2(260, 14), 604), brush = fbm(w, ivec2(22, 9), 605, 3);
    c = vec3(.75) * (1. + .2 * (pile - .5) + .07 * (rib - .5) + .16 * (brush - .5)); h = .5 + .22 * (pile - .5) + .08 * (rib - .5) + .5 * (brush - .5);`,
  },
  // burl veneer: swirling figure crowded with small dark eyes, light and dark clouds, no direction and no repeat within 3'
  burl: {
    size: [3, 3],
    px: [2560, 2560],
    bump: 0.06,
    code: `
    vec2 w = p + .03 * (vec2(fbm(p, ivec2(14), 501, 3), fbm(p, ivec2(14), 502, 3)) - .5); w += .0107 * (vec2(fbm(w, ivec2(45), 503, 3), fbm(w, ivec2(45), 504, 3)) - .5);
    float cloud = fbm(w, ivec2(10, 9), 505, 4), f = fbm(w, ivec2(24, 20), 506, 3) * 34., line = smoothstep(.25, .9, abs(fract(f) - .5) * 2.), fine = fbm(w, ivec2(225, 180), 507, 2), many = smoothstep(.44, .6, fbm(p, ivec2(12, 11), 508, 3)), eye = 0., halo = 0.;
    for (int l = 0; l < 2; l++) { ivec2 g = ivec2(l == 0 ? 66 : 126); for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { ivec2 c0 = ivec2(floor(w * vec2(g))) + ivec2(i, j), k = ((c0 % g) + g) % g; if (rnd(k, 510 + l) > .03 + .42 * many) continue; vec2 d = w * vec2(g) - vec2(c0) - .15 - .7 * vec2(rnd(k, 512 + l), rnd(k, 514 + l)); float r = .1 + .17 * rnd(k, 516 + l), e = length(d); eye = max(eye, (1. - smoothstep(r * .5, r, e)) * (.5 + .5 * rnd(k, 518 + l))); halo = max(halo, exp(-pow((e - r * 1.9) / (r * .7), 2.)) * .6); } }
    float g1 = fbm(w, ivec2(16, 11), 520, 3), flame = smoothstep(.2, .8, abs(fract(g1 * 13.) - .5) * 2.) * smoothstep(.2, .62, fbm(p, ivec2(12, 9), 522, 2));
    float dark = clamp(.42 * smoothstep(.3, .72, cloud) + .3 * flame + .3 * line * (.5 + .5 * many) + .5 * eye + .35 * (fine - .5) - .2 * halo - .06, 0., 1.);
    c = mix(vec3(1., .74, .52), vec3(.36, .17, .1), dark) * (.92 + .3 * (cloud - .5)); h = .5;`,
  },
  // honed slate: dark, even, with faint clouds drawn out in one direction and a few thin pale veins
  slate: {
    size: [6, 6],
    px: [2048, 2048],
    bump: 0.18,
    code: `
    vec2 w = p + vec2(.02, .012) * (vec2(fbm(p, ivec2(4, 4), 81, 3), fbm(p, ivec2(4, 4), 82, 3)) - .5); float cl = fbm(w, ivec2(4, 7), 83, 4), st = fbm(w, ivec2(14, 60), 84, 4), sand = fbm(p, ivec2(620, 620), 85, 2), r = abs(fbm(w, ivec2(3, 5), 86, 4) - .5), vein = (1. - smoothstep(.0015, .006, r)) * smoothstep(.5, .7, vn(p, ivec2(5, 5), 87));
    c = vec3(.6, .615, .63) * (1. + .34 * (cl - .5) + .3 * (st - .5) + .16 * (sand - .5)); c = mix(c, vec3(.92, .93, .92), .3 * vein); h = .5 + .3 * (st - .5) + .2 * (sand - .5);`,
  },
  // softwood plywood: a sheet peeled off the log, so the rings show as big wandering loops
  plywood: {
    size: [4, 8],
    px: [2048, 2048],
    bump: 0.25,
    code: `
    float w = fbm(p, ivec2(5, 2), 21, 2), j = fbm(p, ivec2(34, 7), 22, 3), f = 44. * w + 2.4 * j + p.x * 6., l = late(f, fwidth(f)) * (.4 + .7 * vn(p, ivec2(7, 5), 23)), fib = fbm(p, ivec2(380, 14), 24, 2), t = fbm(p, ivec2(3, 2), 25, 3), check = smoothstep(.8, .9, vn(p, ivec2(260, 22), 26));
    c = vec3(.95, .91, .85) * (.86 + .24 * (t - .5) + .16 * (fib - .5) - .07 * check); c *= mix(vec3(1.), vec3(.74, .55, .38), clamp(l, 0., 1.)); h = .5 + .2 * l + .25 * (fib - .5) - .2 * check;`,
  },
  // birch plywood, stained: peeled off the log like the softwood above but calm, broad faint loops, fine fibers and short flecks, a little cloudy where the wood drinks more stain (a cloudier one without loops, after a photo, was turned down (user))
  birchply: {
    size: [4, 8],
    px: [2048, 2048],
    bump: 0.12,
    code: `
    float w = fbm(p, ivec2(4, 2), 621, 2), j = fbm(p, ivec2(26, 6), 622, 3), f = 24. * w + 1.8 * j + p.x * 4., l = late(f, fwidth(f)) * (.3 + .7 * vn(p, ivec2(6, 5), 623)), fib = fbm(p, ivec2(420, 18), 624, 2), blot = fbm(p, ivec2(9, 7), 625, 4), fleck = smoothstep(.74, .88, vn(p, ivec2(420, 60), 626));
    c = vec3(.92, .89, .85) * (.95 + .2 * (blot - .5) + .12 * (fib - .5) - .07 * fleck); c *= mix(vec3(1.), vec3(.87, .79, .7), clamp(l, 0., 1.)); h = .5 + .1 * l + .2 * (fib - .5) - .1 * fleck;`,
  },
  // weathering steel with its coat of rust: orange and brown blooms in soft patches, fine grain, dark specks
  rust: {
    size: [3, 3],
    px: [2048, 2048],
    bump: 0.45,
    code: `
    vec2 w = p + .05 * vec2(fbm(p, ivec2(6, 6), 301, 3), fbm(p, ivec2(6, 6), 302, 3)); float a = fbm(w, ivec2(5, 5), 303, 5), b = fbm(w, ivec2(17, 17), 304, 4), m = fbm(p, ivec2(90, 90), 305, 3), g = fbm(p, ivec2(520, 520), 306, 2), speck = smoothstep(.68, .82, vn(p, ivec2(230, 230), 307)) * smoothstep(.4, .6, b);
    c = mix(vec3(.3, .16, .1), vec3(.62, .31, .14), smoothstep(.32, .66, .6 * a + .4 * b)); c = mix(c, vec3(.8, .45, .2), .55 * smoothstep(.54, .72, .45 * b + .55 * m)); c *= (.78 + .44 * g) * (.86 + .28 * m) * (1. - .45 * speck); h = .5 + .3 * (m - .5) + .3 * (g - .5) - .2 * speck;`,
  },
  // corrugated metal sheets, waves 2 2/3" apart and 3/4" deep running along v: a side lap every 2 2/3 feet, a row of screws on the crests every 3 feet
  corrugated: {
    size: [2.6667, 3],
    px: [2048, 1024],
    bump: 8,
    code: `
    float wave = .5 + .5 * cos(p.x * 75.39822), lap = smoothstep(.0012, .0, abs(p.x - .012)), dirt = fbm(p, ivec2(9, 3), 341, 4); vec2 q = vec2(abs(fract(p.x * 6.) - .5) / 6. * 2.6667, abs(p.y - .5) * 3.); float d = length(vec2(.5 / 6. * 2.6667 - q.x, q.y)), screw = 1. - smoothstep(.016, .02, d), washer = 1. - smoothstep(.026, .03, d);
    c = vec3(.8) * (.94 + .06 * wave) * (1. + .1 * (dirt - .5) * (1.5 - wave)); c *= 1. - .3 * lap - .18 * washer * (1. - screw) - .1 * screw; h = wave;`,
  },
  // a glazed pot left out in the weather: cloudy, with dark and pale runs down its sides
  glaze: {
    size: [3, 3],
    px: [1024, 1024],
    bump: 0.2,
    code: `
    vec2 w = p + vec2(.012, 0.) * (fbm(p, ivec2(7, 9), 321, 2) - .5); float cl = fbm(p, ivec2(6, 5), 322, 4), sand = fbm(p, ivec2(300, 300), 323, 2), dark = smoothstep(.52, .7, fbm(w, ivec2(26, 2), 324, 5)), pale = smoothstep(.5, .75, fbm(w, ivec2(38, 3), 325, 5));
    c = vec3(.5, .52, .55) * (1. + .4 * (cl - .5) + .22 * (sand - .5)); c = mix(c, vec3(.78, .8, .83), .3 * pale); c *= 1. - .34 * dark; h = .5 - .15 * dark + .12 * (sand - .5);`,
  },
  // square wall tiles of 4", laid in straight rows, with a thick shiny glaze, as amber: cloudy, pooled and darker toward the edges, a thin bright line where it runs thin on the edge itself, small pale flecks, lighter joints of 1/8". Tone, tilt and the ripples of each tile are added while drawing (GLAZED in SURFACE), so they never repeat
  tileglaze: {
    size: [8 / 3, 8 / 3],
    px: [2048, 2048],
    bump: 2.4,
    code: `
    vec2 t = p * 8., i = floor(t), f = (t - i) / 3.; float wob = .0012 * (fbm(p, ivec2(60, 60), 651, 2) - .5), d = min(min(f.x, 1. / 3. - f.x), min(f.y, 1. / 3. - f.y)) + wob; vec2 m = min(f, 1. / 3. - f); float r = .007; if (m.x < .0052 + r && m.y < .0052 + r) d = min(d, .0052 + r - length(.0052 + r - m)); // rounded corners
    float body = smoothstep(.0045, .006, d), rim = 1. - smoothstep(.0065, .0115, d), cl = fbm(p, ivec2(20, 20), 652, 4), fine = fbm(p, ivec2(150, 150), 653, 2), pool = (1. - smoothstep(.012, .07 + .05 * (cl - .5), d)), fleck = 0.;
    for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) { ivec2 n = ivec2(150), q = ivec2(floor(p * 150.)) + ivec2(a, b), k = (q + n) % n; if (rnd(k, 655) > .34) continue; vec2 e = p * 150. - vec2(q) - .2 - .6 * vec2(rnd(k, 656), rnd(k, 657)); e.y *= .7 + .6 * rnd(k, 658); float R = .14 + .3 * rnd(k, 659), l = length(e); fleck = max(fleck, (smoothstep(R * 1.15, R * .8, l) - .45 * smoothstep(R * .7, R * .2, l)) * (.3 + .7 * rnd(k, 660))); }
    c = vec3(.5, .28, .08) * (1. + .75 * (cl - .5) + .2 * (fine - .5)); c *= mix(vec3(1.), vec3(.56, .48, .42), pool * .85); c *= 1. + vec3(.3, .4, .45) * fleck; c *= mix(vec3(1.), vec3(1.7, 2., 2.2), rim * .8); c = mix(vec3(.85, .93, .95), c, body); h = .25 + .6 * smoothstep(.003, .016, d);`,
  },
  // the same tiles in tenmoku: an iron glaze, nearly black where it is thick, breaking to rust where it runs thin along the edges
  tenmokutileglaze: {
    size: [8 / 3, 8 / 3],
    px: [2048, 2048],
    bump: 2.4,
    code: `
    vec2 t = p * 8., i = floor(t), f = (t - i) / 3.; float wob = .0012 * (fbm(p, ivec2(60, 60), 651, 2) - .5), d = min(min(f.x, 1. / 3. - f.x), min(f.y, 1. / 3. - f.y)) + wob; vec2 m = min(f, 1. / 3. - f); float r = .007; if (m.x < .0052 + r && m.y < .0052 + r) d = min(d, .0052 + r - length(.0052 + r - m)); // rounded corners
    float body = smoothstep(.0045, .006, d), rim = 1. - smoothstep(.0065, .0115, d), cl = fbm(p, ivec2(20, 20), 652, 4), fine = fbm(p, ivec2(150, 150), 653, 2), pool = (1. - smoothstep(.012, .07 + .05 * (cl - .5), d)), fleck = 0.;
    for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) { ivec2 n = ivec2(150), q = ivec2(floor(p * 150.)) + ivec2(a, b), k = (q + n) % n; if (rnd(k, 655) > .34) continue; vec2 e = p * 150. - vec2(q) - .2 - .6 * vec2(rnd(k, 656), rnd(k, 657)); e.y *= .7 + .6 * rnd(k, 658); float R = .14 + .3 * rnd(k, 659), l = length(e); fleck = max(fleck, (smoothstep(R * 1.15, R * .8, l) - .45 * smoothstep(R * .7, R * .2, l)) * (.3 + .7 * rnd(k, 660))); }
    float thin = (1. - smoothstep(.0065, .012 + .016 * cl, d)), warm = smoothstep(.5, .8, cl + .15 * (fine - .5)); vec3 rust = vec3(.89, .34, .15); // red, green and blue are each scaled up by themselves, since so dark a color would fall into steps
    c = vec3(.08, .054, .08) * (1. + .5 * (cl - .5) + .2 * (fine - .5)); c = mix(c, rust, .1 * warm + .1 * fleck); c = mix(c, rust * (.8 + .4 * fine), thin * .85); c = mix(vec3(.89, .86, .86), c, body); h = .25 + .6 * smoothstep(.003, .016, d);`,
  },
  // the same tiles in an even cobalt blue glaze (user: dark, little variation): a touch deeper where it pools, paler on the edges; each channel scaled by itself, so that the joints stay pale beside so deep a blue; its own, since the joints of the amber one would turn bright blue
  bluetileglaze: {
    size: [8 / 3, 8 / 3],
    px: [2048, 2048],
    bump: 2.4,
    code: `
    vec2 t = p * 8., i = floor(t), f = (t - i) / 3.; float wob = .0012 * (fbm(p, ivec2(60, 60), 651, 2) - .5), d = min(min(f.x, 1. / 3. - f.x), min(f.y, 1. / 3. - f.y)) + wob; vec2 m = min(f, 1. / 3. - f); float r = .007; if (m.x < .0052 + r && m.y < .0052 + r) d = min(d, .0052 + r - length(.0052 + r - m)); // rounded corners
    float body = smoothstep(.0045, .006, d), rim = 1. - smoothstep(.0065, .0115, d), cl = fbm(p, ivec2(20, 20), 652, 4), fine = fbm(p, ivec2(150, 150), 653, 2), pool = (1. - smoothstep(.012, .07 + .05 * (cl - .5), d)), fleck = 0.;
    for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) { ivec2 n = ivec2(150), q = ivec2(floor(p * 150.)) + ivec2(a, b), k = (q + n) % n; if (rnd(k, 655) > .34) continue; vec2 e = p * 150. - vec2(q) - .2 - .6 * vec2(rnd(k, 656), rnd(k, 657)); e.y *= .7 + .6 * rnd(k, 658); float R = .14 + .3 * rnd(k, 659), l = length(e); fleck = max(fleck, (smoothstep(R * 1.15, R * .8, l) - .45 * smoothstep(R * .7, R * .2, l)) * (.3 + .7 * rnd(k, 660))); }
    c = vec3(.035, .11, .6) * (1. + .2 * (cl - .5) + .06 * (fine - .5)); c *= mix(vec3(1.), vec3(.8, .82, .88), pool * .7); c *= 1. + vec3(.5, .35, .15) * fleck * .12; c *= mix(vec3(1.), vec3(1.7, 1.45, 1.2), rim * .6); c = mix(vec3(.94, .9, .76), c, body); h = .25 + .6 * smoothstep(.003, .016, d);`,
  },
  // the same tiles in Oribe green, a copper glaze: deep bottle green that ran a little before it set, nearly black green where it pools, paler and yellower where it is thin
  oribetileglaze: {
    size: [8 / 3, 8 / 3],
    px: [2048, 2048],
    bump: 2.4,
    code: `
    vec2 t = p * 8., i = floor(t), f = (t - i) / 3.; float wob = .0012 * (fbm(p, ivec2(60, 60), 671, 2) - .5), d = min(min(f.x, 1. / 3. - f.x), min(f.y, 1. / 3. - f.y)) + wob; vec2 m = min(f, 1. / 3. - f); float r = .007; if (m.x < .0052 + r && m.y < .0052 + r) d = min(d, .0052 + r - length(.0052 + r - m)); // rounded corners
    float body = smoothstep(.0045, .006, d), rim = 1. - smoothstep(.0065, .0115, d), cl = fbm(p, ivec2(20, 20), 672, 4), fine = fbm(p, ivec2(150, 150), 673, 2), pool = (1. - smoothstep(.012, .07 + .05 * (cl - .5), d)), fleck = 0.;
    for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) { ivec2 n = ivec2(150), q = ivec2(floor(p * 150.)) + ivec2(a, b), k = (q + n) % n; if (rnd(k, 675) > .34) continue; vec2 e = p * 150. - vec2(q) - .2 - .6 * vec2(rnd(k, 676), rnd(k, 677)); e.y *= .7 + .6 * rnd(k, 678); float R = .14 + .3 * rnd(k, 679), l = length(e); fleck = max(fleck, (smoothstep(R * 1.15, R * .8, l) - .45 * smoothstep(R * .7, R * .2, l)) * (.3 + .7 * rnd(k, 680))); }
    float run = fbm(p, ivec2(44, 10), 685, 4), thick = smoothstep(.34, .68, .55 * cl + .45 * run); c = vec3(.038, .19, .088) * (1. + .2 * (fine - .5)); c *= mix(vec3(1.75, 1.32, 1.3), vec3(.5, .66, .78), thick); c *= mix(vec3(1.), vec3(.55, .7, .82), pool * .6); c *= 1. + vec3(.5, .3, .2) * fleck * .35; c *= mix(vec3(1.), vec3(4.6, 2.1, 2.2), rim * .7); c = mix(vec3(.66, .91, .92), c, body); h = .25 + .6 * smoothstep(.003, .016, d);`,
  },
  // the same tiles in an even burgundy, a wine red glaze: darker where it pools, redder on the edges
  burgundytileglaze: {
    size: [8 / 3, 8 / 3],
    px: [2048, 2048],
    bump: 2.4,
    code: `
    vec2 t = p * 8., i = floor(t), f = (t - i) / 3.; float wob = .0012 * (fbm(p, ivec2(60, 60), 691, 2) - .5), d = min(min(f.x, 1. / 3. - f.x), min(f.y, 1. / 3. - f.y)) + wob; vec2 m = min(f, 1. / 3. - f); float r = .007; if (m.x < .0052 + r && m.y < .0052 + r) d = min(d, .0052 + r - length(.0052 + r - m)); // rounded corners
    float body = smoothstep(.0045, .006, d), rim = 1. - smoothstep(.0065, .0115, d), cl = fbm(p, ivec2(20, 20), 692, 4), fine = fbm(p, ivec2(150, 150), 693, 2), pool = (1. - smoothstep(.012, .07 + .05 * (cl - .5), d)), fleck = 0.;
    for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) { ivec2 n = ivec2(150), q = ivec2(floor(p * 150.)) + ivec2(a, b), k = (q + n) % n; if (rnd(k, 695) > .34) continue; vec2 e = p * 150. - vec2(q) - .2 - .6 * vec2(rnd(k, 696), rnd(k, 697)); e.y *= .7 + .6 * rnd(k, 698); float R = .14 + .3 * rnd(k, 699), l = length(e); fleck = max(fleck, (smoothstep(R * 1.15, R * .8, l) - .45 * smoothstep(R * .7, R * .2, l)) * (.3 + .7 * rnd(k, 700))); }
    c = vec3(.35, .02, .055) * (1. + .24 * (cl - .5) + .06 * (fine - .5)); c *= mix(vec3(1.), vec3(.72, .8, .8), pool * .7); c *= 1. + vec3(.3, .3, .3) * fleck * .12; c *= mix(vec3(1.), vec3(1.5, 1.9, 1.6), rim * .6); c = mix(vec3(.95, .95, .92), c, body); h = .25 + .6 * smoothstep(.003, .016, d);`,
  },
  // pottery glazes, small in scale. Dark blue cells with pale lines between them, as on a leopard's coat
  spotglaze: {
    size: [0.5, 0.5],
    px: [1024, 1024],
    bump: 0.05,
    code: `
    vec2 w = p + .012 * (vec2(fbm(p, ivec2(16, 16), 431, 2), fbm(p, ivec2(16, 16), 432, 2)) - .5); ivec2 n = ivec2(22); float d1 = 9., d2 = 9.; for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { ivec2 q = ivec2(floor(w * vec2(n))) + ivec2(i, j), k = ((q % n) + n) % n; float d = length(w * vec2(n) - vec2(q) - .1 - .8 * vec2(rnd(k, 433), rnd(k, 434))); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
    float cell = smoothstep(.1, .34, d2 - d1), cl = fbm(p, ivec2(9, 9), 435, 3); c = mix(vec3(.72, .76, .64), vec3(.1, .15, .4) * (.7 + .9 * cl), cell); h = .5;`,
  },
  // glaze that broke into darker patches and freckles
  poolglaze: {
    size: [0.5, 0.5],
    px: [1024, 1024],
    bump: 0.05,
    code: `
    vec2 w = p + .06 * (vec2(fbm(p, ivec2(7, 7), 441, 3), fbm(p, ivec2(7, 7), 442, 3)) - .5); float a = fbm(w, ivec2(8, 8), 443, 4), b = fbm(p, ivec2(60, 60), 444, 2), patch_ = smoothstep(.53, .58, a + .12 * (b - .5)), fleck = smoothstep(.68, .76, vn(p, ivec2(70, 70), 445)), cl = fbm(p, ivec2(5, 5), 446, 3);
    c = vec3(.86) * (.8 + .4 * cl); c *= mix(vec3(1.), vec3(.42, .33, .27), .85 * patch_); c *= mix(vec3(1.), vec3(.5, .42, .36), .6 * fleck); h = .5;`,
  },
  // two glazes stirred into each other
  swirlglaze: {
    size: [0.5, 0.5],
    px: [1024, 1024],
    bump: 0.05,
    code: `
    vec2 w = p + .16 * (vec2(fbm(p, ivec2(4, 4), 451, 2), fbm(p, ivec2(4, 4), 452, 2)) - .5); w += .05 * (vec2(fbm(w, ivec2(9, 9), 453, 2), fbm(w, ivec2(9, 9), 454, 2)) - .5); float f = fbm(w, ivec2(6, 6), 455, 2) * 9., s = abs(fract(f) - .5) * 2., line = smoothstep(.62, .95, s), cl = fbm(p, ivec2(5, 5), 456, 3);
    c = vec3(.86, .87, .86) * (.82 + .36 * cl); c *= mix(vec3(1.), vec3(.62, .52, .4), .8 * line); h = .5;`,
  },
  // Glazes for whole cups and bowls: one tile goes once around, and four different ones stand over one another (`k` = which, `y` = 0 at the foot to 1 at the rim), see kit/assets/tableware.js. Colors are the glaze's own: the material's color must be the tile's average.
  // fired with wood: pale ash melting down over iron red; charcoal, brown and speckled ash; white with one orange flame; brown with ash on a shoulder
  firedglaze: {
    size: [1, 1],
    px: [1024, 2048],
    bump: 0.05,
    code: `
    float k = floor(p.y * 4.), y = p.y * 4. - k, X = p.x, grain = vn(p, ivec2(260, 340), 501), cl = fbm(p, ivec2(5, 12), 502, 4) - .5, run = fbm(p, ivec2(34, 6), 503, 3) - .5, b = fbm(p, ivec2(3, 8), 504, 3) - .5;
    if (k < 1.) { float e = y - .5 - .5 * b - .5 * run; c = mix(vec3(.3, .085, .03), vec3(.13, .035, .02), clamp(smoothstep(.1, .45, -e) * (.4 + cl), 0., 1.)); c = mix(c, mix(vec3(.55, .27, .06), vec3(.7, .72, .63), smoothstep(.1, .34, e + .35 * (grain - .5) + .3 * cl)), smoothstep(-.04, .06, e)); c = mix(c, vec3(.2, .07, .03), smoothstep(.93, .99, y + .1 * cl)); }
    else if (k < 2.) { float s = .5 + .5 * sin(6.2831853 * (X + .16 * y) + 3. * b), ash = 1. - smoothstep(.18, .3, s + .6 * cl); c = mix(vec3(.27, .1, .035), vec3(.045, .045, .05), smoothstep(.55, .75, s + .5 * cl)); c = mix(c, vec3(.52, .46, .33), ash * smoothstep(.3, .5, grain + .35)); c = mix(c, vec3(.2, .2, .21), smoothstep(.52, .75, fbm(p, ivec2(22, 60), 506, 4)) * .6 * smoothstep(.5, .7, s)); }
    else if (k < 3.) { float m = .5 + .27 * sin(6.2831853 * X + 1.) + .12 * sin(12.566371 * X + 2.2) + .25 * b - y; c = mix(vec3(.74, .77, .7), vec3(.68, .28, .06), smoothstep(-.02, .06, m) * (1. - smoothstep(.08, .5, m))); c = mix(c, vec3(.72, .47, .33), smoothstep(.2, .5, m) * .75); c = mix(c, vec3(.6, .38, .16), (1. - smoothstep(0., .1, abs(m + .09))) * smoothstep(.42, .6, grain) * .8); }
    else { float s = .5 + .5 * sin(6.2831853 * X + 2.5 * b + 2.); c = mix(vec3(.42, .16, .045), vec3(.16, .06, .035), smoothstep(.45, .7, fbm(p, ivec2(6, 14), 507, 4) + .25 * (.5 - y))); c = mix(c, vec3(.62, .58, .45), smoothstep(.8, 1.05, s * .6 + .55 * y + .7 * run + .3 * (grain - .5))); }
    c *= 1. + .25 * cl; h = .5;`,
  },
  // two with broad strokes of a full brush, amber and brown over cream; two pale ones with rust spots and a rust foot, olive where the glazes meet
  brushglaze: {
    size: [1, 1],
    px: [1024, 2048],
    bump: 0.05,
    code: `
    float k = floor(p.y * 4.), y = p.y * 4. - k, grain = vn(p, ivec2(220, 300), 521), cl = fbm(p, ivec2(5, 12), 522, 4) - .5; int K = int(k); vec2 w = vec2(p.x, y) + vec2(.02, .12) * (vec2(fbm(p, ivec2(12, 30), 523, 3), fbm(p, ivec2(12, 30), 524, 3)) - .5);
    if (k < 2.) { c = mix(vec3(.74, .62, .42), vec3(.62, .48, .29), smoothstep(0., .3, cl)); for (int i = 0; i < 11; i++) { ivec2 q = ivec2(i, K); vec2 d = vec2((fract(w.x - (float(i) + .8 * rnd(q, 530)) / 11. + .5) - .5) * 3.4, w.y - .12 - .76 * rnd(q, 531)); float an = (rnd(q, 532) - .5) * 1.6, f = rnd(q, 535); d = mat2(cos(an), -sin(an), sin(an), cos(an)) * d; float e = length(d / vec2(.32 + .22 * rnd(q, 533), .2 + .13 * rnd(q, 534))), on = 1. - smoothstep(.94, 1.02, e), den = clamp(.72 + .35 * smoothstep(.3, 1., e) + .8 * (grain - .5) * smoothstep(-.2, 1., d.x / .4), 0., 1.); c = mix(c, f < .45 ? vec3(.5, .2, .035) : f < .8 ? vec3(.12, .07, .037) : vec3(.27, .085, .032), on * den * .95); } }
    else { float low = .2 + .32 * (fbm(p, ivec2(4, 4), 541, 2) - .35) + .3 * rnd(ivec2(0, K), 542), f = 1.3 * (1. - smoothstep(-.02, .06, w.y - low)); for (int i = 0; i < 16; i++) { ivec2 q = ivec2(i, K); float r = rnd(q, 552); vec2 d = vec2((fract(w.x - rnd(q, 550) + .5) - .5) * 3.4, w.y - .15 - .8 * rnd(q, 551)); f = max(f, 1.3 * (1. - smoothstep(.62, 1.18, length(d) / (.05 + .2 * r * r)))); }
      c = mix(vec3(.62, .58, .47), vec3(.5, .45, .33), smoothstep(0., .3, cl)); c = mix(c, vec3(.2, .15, .07), smoothstep(.05, .4, f)); c = mix(c, vec3(.24, .075, .03), smoothstep(.5, 1.1, f + .5 * cl)); c = mix(c, vec3(.2, .15, .17), smoothstep(.1, .35, cl) * smoothstep(1., 1.3, f) * .6); }
    c *= 1. + .2 * cl; h = .5;`,
  },
  // amber with dark drops that ran a little way down
  dropglaze: {
    size: [1, 1],
    px: [2048, 2048],
    bump: 0.05,
    code: `
    float cl = fbm(p, ivec2(5, 10), 562, 4) - .5, m = 0.; ivec2 n = ivec2(26, 24); vec2 w = (p + vec2(.008, .004) * (vec2(fbm(p, ivec2(30, 60), 563, 2), fbm(p, ivec2(30, 60), 568, 2)) - .5)) * vec2(n);
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { ivec2 q = ivec2(floor(w)) + ivec2(i, j), t = ((q % n) + n) % n; if (rnd(t, 564) > .5 * (.35 + 1.2 * vn(vec2(t) / vec2(n), ivec2(6, 9), 569))) continue; vec2 d = w - vec2(q) - .2 - .6 * vec2(rnd(t, 565), rnd(t, 566)); float r = .14 + .26 * rnd(t, 567); d /= vec2(r, r * (2.2 - smoothstep(0., .8, d.y) * .4)); d.x *= 1. + .35 * d.y; m = max(m, 1. - smoothstep(.75, 1.12, length(d))); }
    c = mix(vec3(.5, .24, .035), vec3(.36, .14, .02), smoothstep(-.05, .3, cl)); c = mix(c, vec3(.12, .03, .01), smoothstep(0., .5, m)); c = mix(c, vec3(.018, .014, .016), smoothstep(.5, .95, m + .4 * cl)); h = .5 + .2 * m;`,
  },
  // raw white clay pressed and torn like coral: pores of many sizes, fine grit
  coral: {
    size: [0.5, 0.5],
    px: [1024, 1024],
    bump: 0.5,
    code: `
    float pit = 0.; for (int l = 0; l < 2; l++) { ivec2 n = ivec2(l == 0 ? 34 : 80); for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { ivec2 q = ivec2(floor(p * vec2(n))) + ivec2(i, j), k = ((q % n) + n) % n; if (rnd(k, 461 + l) > .5) continue; float r = .18 + .3 * rnd(k, 463 + l), d = length(p * vec2(n) - vec2(q) - vec2(rnd(k, 465 + l), rnd(k, 467 + l))); pit = max(pit, (1. - smoothstep(r * .45, r, d)) * (l == 0 ? 1. : .6)); } }
    float g = fbm(p, ivec2(50, 50), 471, 3), cl = fbm(p, ivec2(6, 6), 472, 3); c = vec3(.86, .84, .8) * (.9 + .1 * cl + .1 * g) * (1. - .14 * pit); h = clamp(.75 + .3 * (g - .5) - .6 * pit, 0., 1.);`,
  },
  // rough fired clay, as of breeze blocks left outdoors: coarse sand grains standing out, pits between them, patches fired darker and a chalky pale bloom
  rawclay: {
    size: [5, 5],
    px: [2560, 2560],
    bump: 1.5,
    code: `
    float cl = fbm(p, ivec2(5, 5), 601, 5), fire = smoothstep(.47, .64, fbm(p, ivec2(8, 7), 602, 5)), md = fbm(p, ivec2(46, 46), 603, 4), sand = fbm(p, ivec2(430, 430), 604, 2), bloom = smoothstep(.48, .63, fbm(p, ivec2(11, 9), 605, 5)) * smoothstep(.3, .58, fbm(p, ivec2(150, 150), 606, 3)), grain = 0., tint = .5, pit = 0.;
    for (int l = 0; l < 2; l++) { ivec2 n = ivec2(l == 0 ? 330 : 190); int s = 610 + l * 8; for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { ivec2 q = ivec2(floor(p * vec2(n))) + ivec2(i, j), k = (q + n) % n; if (rnd(k, s) > (l == 0 ? .6 : .22)) continue; vec2 d = p * vec2(n) - vec2(q) - .2 - .6 * vec2(rnd(k, s + 1), rnd(k, s + 2)); float r = .25 + .3 * rnd(k, s + 3), a = 1. - smoothstep(r * .45, r, length(d)); if (a > grain) { grain = a; tint = rnd(k, s + 4); } } }
    for (int l = 0; l < 2; l++) { ivec2 n = ivec2(l == 0 ? 120 : 44); int s = 630 + l * 8; for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { ivec2 q = ivec2(floor(p * vec2(n))) + ivec2(i, j), k = (q + n) % n; if (rnd(k, s) > (l == 0 ? .3 : .15)) continue; vec2 d = p * vec2(n) - vec2(q) - .2 - .6 * vec2(rnd(k, s + 1), rnd(k, s + 2)) + .5 * (vec2(vn(p, ivec2(260, 260), 640), vn(p, ivec2(260, 260), 641)) - .5); float r = (l == 0 ? .12 : .07) + (l == 0 ? .22 : .13) * rnd(k, s + 3); pit = max(pit, 1. - smoothstep(r * .5, r * 1.1, length(d))); } }
    c = vec3(.6) * (1. + .4 * (cl - .5) + .3 * (md - .5) + .4 * (sand - .5)); c *= mix(1., .72 + .62 * tint, grain * .6); c *= mix(vec3(1.), vec3(.66, .6, .57), fire * .75); c = mix(c, vec3(.74, .8, .86), bloom * .42); c *= 1. - .4 * pit; h = .5 + .24 * grain + .2 * (sand - .5) + .3 * (md - .5) - .45 * pit;`,
  },
  // matte powder coat on metal: a dry skin of fine fused grains, all one color, rounded bumps close together. Use with `matte: true`
  powder: {
    size: [1, 1],
    px: [2048, 2048],
    bump: 1.3,
    code: `
    float g = 0.; for (int l = 0; l < 2; l++) { ivec2 n = ivec2(l == 0 ? 170 : 310); int s = 660 + l * 8; for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { ivec2 q = ivec2(floor(p * vec2(n))) + ivec2(i, j), k = (q + n) % n; vec2 d = p * vec2(n) - vec2(q) - vec2(rnd(k, s + 1), rnd(k, s + 2)); float r = .45 + .4 * rnd(k, s + 3); g = max(g, (l == 0 ? 1. : .7) * (.55 + .45 * rnd(k, s + 4)) * (1. - smoothstep(0., r, length(d)))); } }
    float f = fbm(p, ivec2(420, 420), 680, 2); c = vec3(.7) * (.9 + .16 * g + .08 * (f - .5)); h = .25 + .6 * g + .15 * (f - .5);`,
  },
  // garden soil: crumbs of every size heaped on each other, dark gaps between, a few pale bits of bark and grit
  soil: {
    size: [3, 3],
    px: [2048, 2048],
    bump: 4,
    code: `
    float lump = fbm(p, ivec2(7, 7), 201, 4), fine = fbm(p, ivec2(360, 360), 202, 2), damp = fbm(p, ivec2(5, 5), 203, 3), best = .16 + .2 * fine; c = vec3(.1, .08, .065) * (.6 + .8 * fine); h = best; vec2 wob = vec2(vn(p, ivec2(210, 210), 204), vn(p, ivec2(210, 210), 205)) - .5;
    for (int l = 0; l < 3; l++) { ivec2 n = ivec2(l == 0 ? 26 : l == 1 ? 62 : 140); int s = 210 + l * 12; float big = l == 0 ? 1. : l == 1 ? .8 : .62; for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { ivec2 q = ivec2(floor(p * vec2(n))) + ivec2(i, j), k = (q + n) % n; if (rnd(k, s) > (l == 0 ? .42 : .85)) continue;
      vec2 d = p * vec2(n) - vec2(q) - vec2(rnd(k, s + 1), rnd(k, s + 2)) + wob * (l == 0 ? .5 : .4); float an = 6.2831853 * rnd(k, s + 3), r = .28 + .34 * rnd(k, s + 4); d = mat2(cos(an), sin(an), -sin(an), cos(an)) * d; d.y *= 1.05 + .6 * rnd(k, s + 5); float e = length(d) / r; if (e > 1.) continue; float z = big * (.35 + .65 * sqrt(1. - e * e)) * (.6 + .4 * rnd(k, s + 6)) + .14 * (fine - .5); if (z <= best) continue; best = z; h = z;
      float t = rnd(k, s + 7); vec3 g = t < .5 ? vec3(.5, .41, .34) : t < .85 ? vec3(.62, .5, .4) : t < .97 ? vec3(.4, .33, .28) : vec3(.86, .78, .68); c = g * (.16 + 1.15 * z * z) * (.65 + .7 * fine) * (.8 + .4 * rnd(k, s + 8)); } }
    { ivec2 n = ivec2(17); for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { ivec2 q = ivec2(floor(p * vec2(n))) + ivec2(i, j), k = (q + n) % n; if (rnd(k, 250) > .16) continue; vec2 d = p * vec2(n) - vec2(q) - vec2(rnd(k, 251), rnd(k, 252)); float an = 6.2831853 * rnd(k, 253); d = mat2(cos(an), sin(an), -sin(an), cos(an)) * d; d.y += .15 * d.x * d.x; float le = .22 + .4 * rnd(k, 254), w = .03 + .035 * rnd(k, 255); if (abs(d.x) > le || abs(d.y) > w * (1. - .6 * d.x * d.x / (le * le))) continue; c = mix(vec3(.72, .53, .38), vec3(.5, .4, .33), rnd(k, 256)) * (.5 + .4 * fine); h = max(h, .5); } }
    c *= (.86 + .3 * (lump - .5)) * (1. - .3 * smoothstep(.5, .7, damp)); h = clamp(.8 * h + .3 * (lump - .5), 0., 1.);`,
  },
  // artificial grass: thousands of separate blades leaning every way, greens of three batches, some curled tan thatch below
  turf: {
    size: [2, 2],
    px: [2048, 2048],
    bump: 0.9,
    code: `
    const int N = 104; float best = -1.; c = vec3(.05, .07, .03); h = 0.; ivec2 o = ivec2(floor(p * float(N)));
    for (int i = -5; i <= 5; i++) for (int j = -5; j <= 5; j++) for (int b = 0; b < 2; b++) { ivec2 q = o + ivec2(i, j), k = (q + N) % N; int s = 41 + b * 9; bool tan_ = b == 0 && rnd(k, s) < .22; float an = 6.2831853 * rnd(k, s + 1), len = (tan_ ? 2.2 : 2.6 + 2.2 * rnd(k, s + 2)); vec2 d = p * float(N) - vec2(q) - vec2(rnd(k, s + 3), rnd(k, s + 4)), dir = vec2(cos(an), sin(an)), sd = vec2(-dir.y, dir.x);
      float t = dot(d, dir) / len; if (t < 0. || t > 1.) continue; float x = dot(d, sd) - (rnd(k, s + 5) - .5) * 1.6 * t * t, wd = (tan_ ? .13 : .21) * (1. - .75 * t * t); if (abs(x) > wd) continue;
      float z = (tan_ ? .1 : .35) + .35 * rnd(k, s + 6) + .3 * t; if (z <= best) continue; best = z; float m = rnd(k, s + 7), rib = abs(x) / wd; vec3 g = tan_ ? vec3(.62, .52, .25) : m < .45 ? vec3(.2, .5, .13) : m < .8 ? vec3(.27, .6, .16) : vec3(.38, .66, .2); c = g * (.2 + .95 * t) * (1. - .22 * smoothstep(.0, .3, .3 - rib)) * (.25 + .85 * z); h = z * (1. - .15 * rib); }`,
  },
};
export function draw(R, name) {
  // → { rt, map, avg, size, bump }
  const P = PATTERNS[name],
    cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    scene = new THREE.Scene(),
    quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  scene.add(quad);
  const old = R.getRenderTarget(),
    alpha = R.getClearAlpha();
  const V = 'out vec2 q; void main() { q = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    mat = (body, uniforms = {}) =>
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        uniforms,
        depthTest: false,
        depthWrite: false,
        blending: THREE.NoBlending,
        vertexShader: V,
        fragmentShader: `precision highp float; precision highp int; in vec2 q; out vec4 o_;${NOISE}\n${body}`,
      });
  const rt = new THREE.WebGLRenderTarget(.../** @type {Vec2} */ (P.px), {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
      anisotropy: 8,
      depthBuffer: false,
    }),
    dot1 = new THREE.WebGLRenderTarget(1, 1, { type: THREE.FloatType, depthBuffer: false });
  const run = (m, t) => {
    quad.material = m;
    R.setRenderTarget(t);
    R.render(scene, cam);
    m.dispose();
  };
  run(
    mat(
      `void main() { vec2 p = q; vec3 c = vec3(1.); float h = .5; ${P.code} o_ = vec4(clamp(c, 0., 1.), clamp(h, 0., 1.)); }`,
    ),
    rt,
  );
  run(
    mat('uniform sampler2D t; void main() { o_ = textureLod(t, vec2(.5), 20.); }', {
      t: { value: rt.texture },
    }),
    dot1,
  );
  const px = new Float32Array(4);
  R.readRenderTargetPixels(dot1, 0, 0, 1, 1, px);
  R.setRenderTarget(old);
  R.setClearAlpha(alpha);
  dot1.dispose();
  quad.geometry.dispose();
  return {
    rt,
    map: rt.texture,
    avg: [...px.slice(0, 3)].map(v => Math.max(0.02, v)),
    size: P.size,
    bump: P.bump,
  };
}
// put a pattern on a standard material. boards: { w, l, gap, vary, stack } in feet; without l they run the full length, with stack the ends line up, as for paving
// one number per material for the drawing programs: how shiny the patches of rough concrete are, or, on glazed tiles, how much they differ from one another (`vary`: 1 = handmade, 0 = all alike). The renderer gets the same one (app/photo.js)
export const slot = m => (/tileglaze/.test(m.pattern) ? (m.vary ?? 1) : (m.gloss ?? 0.8));
export const surface = (tex, m) => {
  const b = m.boards;
  return {
    key: `surface${b ? 'B' : ''}${b?.stack ? 'S' : ''}${/turf|soil/.test(m.pattern) ? 'T' : ''}${/concrete|stucco|aggregate|rawclay|boardform|plankform/.test(m.pattern) ? 'M' : ''}${m.pattern === 'aggregate' ? 'G' : ''}${m.pattern === 'boardform' ? 'F' : ''}${m.pattern === 'turf' ? 'L' : ''}${/tileglaze/.test(m.pattern) ? 'Z' : ''}${m.pattern === 'plankform' ? 'P' : ''}${m.pattern === 'velvet' ? 'V' : ''}`,
    uniforms: {
      sAvg: { value: new THREE.Vector3(...tex.avg) },
      sSize: { value: new THREE.Vector2(...tex.size) },
      sBump: { value: tex.bump * (m.relief ?? 1) },
      sBoard: { value: new THREE.Vector4(b?.w || 1, b?.l || 0, b?.gap ?? 0.008, b?.vary ?? 0.3) },
      sShift: { value: b?.shift || 0 },
      sGloss: { value: slot(m) },
    },
    head: `${b ? '#define BOARDS\n' : ''}${b?.stack ? '#define STACK\n' : ''}${/concrete|stucco|aggregate|rawclay|boardform|plankform/.test(m.pattern) ? '#define CLOUDS\n' : ''}${m.pattern === 'aggregate' ? '#define SHEEN\n' : ''}${m.pattern === 'boardform' ? '#define SCUFF\n' : ''}${/turf|soil/.test(m.pattern) ? '#define TURF\n' : ''}${m.pattern === 'turf' ? '#define LAWN\n' : ''}${/tileglaze/.test(m.pattern) ? '#define GLAZED\n' : ''}${m.pattern === 'plankform' ? '#define PLANK\n' : ''}${m.pattern === 'velvet' ? '#define VELVET\n' : ''}uniform vec3 sAvg; uniform vec2 sSize; uniform float sBump, sShift, sGloss; uniform vec4 sBoard; vec2 sSlope; float sShine = 0.; vec3 sGlint = vec3(1.);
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
#ifdef SCUFF
  { vec2 e = vMapUv + vec2(.05 * sNoise(vMapUv * vec2(3., 2.2) + vec2(0., 40.)), 0.); float big = .6 * sNoise(e * vec2(1.1, .33) + vec2(3., 0.)) + .4 * sNoise(e * vec2(2.7, .8) + vec2(9., 5.)), mid = sNoise(e * vec2(8., 1.25) + vec2(20., 7.)), dust = mix(sNoise(e * vec2(64., 22.) + vec2(0., 90.)), .5, smoothstep(.2, .8, length(vec2(a.x, b.x)) * 64.));
    float q = smoothstep(.485, .59, .35 * big + .28 * mid + .19 * sNoise(e * vec2(25., 5.) + vec2(60., 2.)) + .18 * dust) * (.5 + .5 * smoothstep(.3, .62, t.a)); tone *= (.9 + .31 * q) * (1. + .12 * (big - .5) + .08 * (mid - .5)); gap = mix(gap, 1., .65); }
#endif
#ifdef PLANK
  { float W = sBoard.x, L = sBoard.y, x = (vMapUv.x + sShift) / W, i = floor(x), dx = (x - i) * W, d = min(dx, W - dx), q = sNoise(vMapUv * vec2(2., 1.1) + vec2(40., i * 7.)), wob = .006 * (sNoise(vMapUv * vec2(9., 16.)) - .5), wide = .013 + length(vec2(a.x, b.x)), seam = (1. - smoothstep(.002, wide, abs(d + wob))) * (.25 + .75 * smoothstep(.3, .6, q)) * .013 / wide; if (L > 0.) { float y = vMapUv.y / L + sHash(vec2(i, 7.)).x, e = (y - floor(y)) * L; e = min(e, L - e); seam = max(seam, .7 * (1. - smoothstep(.002, .012 + length(vec2(a.y, b.y)), e)) * .012 / (.012 + length(vec2(a.y, b.y)))); }
    float under = dx < W * .5 ? (1. - smoothstep(0., .05, d)) * smoothstep(.3, .6, q) : 0., big = .6 * sNoise(vMapUv * vec2(.9, .45) + vec2(3., 0.)) + .4 * sNoise(vMapUv * vec2(2.3, 1.3) + vec2(9., 5.)); vec2 o = vMapUv + vec2(.12 * sNoise(vMapUv * vec2(5., 4.) + vec2(0., 40.)), .16 * sNoise(vMapUv * vec2(4., 3.) + vec2(9., 0.)));
    float blot = smoothstep(.5, .74, .4 * sNoise(o * vec2(2.2, 1.9) + vec2(20., 7.)) + .28 * sNoise(o * vec2(6.5, 5.6) + vec2(60., 2.)) + .2 * sNoise(o * vec2(17., 14.) + vec2(11., 30.)) + .12 * sNoise(o * vec2(45., 38.) + vec2(0., 70.)));
    tone *= (1. + .16 * (big - .5)) * (1. - .24 * blot) * (1. + .17 * (.6 * sNoise(o * vec2(5., 4.) + vec2(33., 80.)) + .4 * sNoise(o * vec2(15., 12.) + vec2(5., 0.)) - .5)) * (1. - .1 * under); gap = 1. - .34 * seam; edge *= .5 * (.3 + .7 * q); }
#endif
#ifdef TURF
  { vec2 s2; const mat2 r = mat2(.8, .6, -.6, .8); vec4 u = sTile(r * p + 5.3, r * a, r * b, s2); float m = smoothstep(.42, .58, sNoise(p * 1.7)); k = mix(k, u.rgb / sAvg, m); sSlope = mix(sSlope, s2 * r, m); tone = .8 + .24 * sNoise(p * .55) + .16 * sNoise(p * 3.1); }
#endif
#ifdef LAWN
  // yellower and bluer greens in loose patches, a few feet down to a few inches across: one even green looked flat, and left the brush of the painted plants nothing to work with
  // painted (foliage.js): tufts some 3" across, each of one green, with crisp ragged edges that the brush keeps. They lie on the ground, so they stay put when one moves; far away they melt into the patches
  { vec2 o = p; float tuft = 0.; if (mark > 1.5) { const float S = 4.6; vec2 u = p * S + .5 * vec2(sNoise(p * 13.), sNoise(p * 13. + 31.)) + .25 * vec2(sNoise(p * 37.), sNoise(p * 37. + 11.)), c0 = floor(u), best = c0; float near = 9.; for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { vec2 c = c0 + vec2(float(i), float(j)); vec3 h = sHash(c + 71.); vec2 d = u - c - h.xy; float l = dot(d, d) - .35 * h.z; if (l < near) { near = l; best = c + h.xy; tuft = h.z - .5; } } float far = smoothstep(.15, .6, max(length(a), length(b)) * S); o = mix(best / S, p, far); tuft *= 1. - far; }
    float w1 = sNoise(o * .7 + 21.), w2 = sNoise(o * 2.3 + 3. * w1 + 40.), w3 = sNoise(o * 6.5 + 70.); k *= mix(vec3(.74, .87, .95), vec3(1.36, 1.14, .82), smoothstep(.28, .72, .45 * w1 + .33 * w2 + .22 * w3 + .07 * tuft)) * (1. + .24 * (w3 - .5) + .2 * tuft); }
#endif
#ifdef SHEEN
  // where the cement was pressed smooth against the form it is denser: darker, flatter and shinier, in patches that never repeat; and a second turned copy of the tile hides its repeat
  { vec2 s2; const mat2 r = mat2(.8, .6, -.6, .8); vec4 u = sTile(r * p + 2.7, r * a, r * b, s2); float m = smoothstep(.44, .56, sNoise(p * .83 + 31.)); k = mix(k, u.rgb / sAvg, m); sSlope = mix(sSlope, s2 * r, m);
    vec2 w = p + .5 * vec2(sNoise(p * 1.9 + 4.), sNoise(p * 1.9 + 17.)); float g = smoothstep(.42, .7, .62 * sNoise(w * .75 + 3.) + .28 * sNoise(w * 2.6) + .1 * sNoise(w * 11.)) * sGloss; sShine = g; k = mix(k, vec3(dot(k, vec3(.3333))), .31 * g); tone *= 1. - .16 * g + .1 * (sNoise(w * 1.3 + 50.) - .5); sSlope *= 1. - .75 * g; }
#endif
#ifdef GLAZED
  { vec2 i = floor(p * 3.); vec3 h = sHash(i + 311.), q = sHash(i + 97.); float near = 1. - smoothstep(.12, .6, 3. * max(length(a), length(b))); tone = 1. + (h.z - .5) * .36 * sGloss * (.35 + .65 * near); k *= mix(vec3(1.), mix(vec3(1.05, .95, .88), vec3(.98, 1.04, 1.06), q.x), .7 * sGloss); edge = (.5 + .5 * sGloss) * near * (.06 * (h.xy - .5) + .06 * (vec2(sNoise(p * 9. + 50. * q.yz), sNoise(p * 9. + 50. * q.zy + 31.)) - .5)) + (1. - smoothstep(.2, .7, 60. * max(length(a), length(b)))) * .045 * (vec2(sNoise(p * vec2(85., 48.) + 9.), sNoise(p * vec2(70., 55.) + 77.)) - .5); }
#endif
#ifdef VELVET
  // where a hand went over it the pile lies another way: soft-edged patches that catch the light differently, and a few crushed lines
  { vec2 w = p + .22 * vec2(sNoise(p * 2.3 + 4.), sNoise(p * 2.3 + 17.)); float m1 = sNoise(w * vec2(3.1, 1.9) + 8.), m2 = sNoise(w * vec2(8., 4.5) + 30.), line = (1. - smoothstep(0., .07, abs(sNoise(w * vec2(2.6, 3.4) + 50.) - .5))) * sNoise(w * 3. + 70.); tone = .86 + .18 * m1 + .1 * m2 + .1 * line; edge = .5 * (vec2(m1, sNoise(w * vec2(2.2, 3.3) + 61.)) - .5) + .26 * (vec2(m2, sNoise(w * 7. + 90.)) - .5); }
#endif
  sSlope = sSlope * sBump * 2.2 + edge * .5; diffuseColor.rgb *= k * tone * gap; }`,
    rough: 'roughnessFactor = mix(roughnessFactor, .24, sShine);',
    normal: `{ vec3 e0 = dFdx(-vViewPosition), e1 = dFdy(-vViewPosition), n = normal, c1 = cross(e1, n), c0 = cross(n, e0); vec2 s0 = dFdx(vMapUv), s1 = dFdy(vMapUv); vec3 U = c1 * s0.x + c0 * s1.x, V = c1 * s0.y + c0 * s1.y; float d = max(dot(U, U), dot(V, V)); if (d > 0.) normal = normalize(n - (U * sSlope.x + V * sSlope.y) * inversesqrt(d) * float(faceDirection)); }
#ifdef VELVET
  // one looks into the pile where it faces the eye, and onto the sides of its threads, which shine, where it turns away. The same in trace.metal
  { float g = 1. - clamp(dot(normalize(vViewPosition), normal), 0., 1.); diffuseColor.rgb *= .6 + 1.7 * g * g; }
#endif
#ifdef GLAZED
  // the live view has only an even gray sky to reflect, in which no glaze looks wet: so here the reflection gets bright windows and lamps and dark gaps between them, which the ripples break up. Lifelike light reflects the real room instead
  { vec3 r = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix); float az = atan(r.z, r.x) * 1.9, w = smoothstep(.27, .47, abs(fract(az) - .5)) * smoothstep(-.14, .04, r.y) * (1. - smoothstep(.16, .36, r.y)), lamp = smoothstep(.44, .56, r.y) * (1. - smoothstep(.6, .74, r.y)) * smoothstep(.3, .46, abs(fract(az * 1.5 + .3) - .5)); sGlint = vec3(1., .92, .8) * (.3 + 2.6 * w + 3.5 * lamp); }
#endif`,
  };
};
