// The photo renderer's light: follows rays from the camera through the house, bouncing until they reach the sun or sky.
// World space is three.js's (feet, y up). Materials mirror app/shading.js, app/textures.js and app/plants.js, so a photo matches the live view.
#include <metal_stdlib>
#include <metal_raytracing>
using namespace metal; using namespace raytracing;
struct Mat { float4 color, p, avg, board, size, uv0, uv1, glow; }; // color+rough | metal, kind, texture, through | average+bump | w, l, gap, vary | tile w, h, shift, flags | uv rows | glow+bark
struct Portal { float4 o, u, v, n; }; // a window: corner, two sides, normal; o.w = area
struct Cam { float4 pos, right, up, fwd, sunDir, sunE, sky, leafSky, leafGround; uint4 n; uint4 m; }; // right.w, up.w: half sizes; sky: day, low, 1 if the stored soft light may be used, above 0 for a frame of a moving picture (light without surface colour, no brighter than this); leafSky, leafGround: soft light on plants; n: width, height, first sample, samples; m: portals, opaque triangles, max bounces, first row of this strip
enum { SOLID, GLASS, FROST, LEAF, BARK, MILK }; // MILK: frost that is `milky`, such as resin, paper or opal plastic: it scatters light inside, so a lamp inside makes all of it glow and does not show itself
constant float PI = M_PI_F;

struct Rng { uint s; float next() { s = s * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return float(((w >> 22u) ^ w) >> 8u) / 16777216.; } float2 two() { float a = next(); return float2(a, next()); } };
static uint mixh(uint v) { v ^= v >> 16; v *= 0x7feb352du; v ^= v >> 15; v *= 0x846ca68bu; return v ^ (v >> 16); }
static float lum(float3 c) { return dot(c, float3(.21, .72, .07)); }
static float3x3 basis(float3 n) { float s = n.z >= 0 ? 1. : -1., a = -1. / (s + n.z), b = n.x * n.y * a; return float3x3(float3(1. + s * n.x * n.x * a, s * b, -s * n.x), float3(b, s + n.y * n.y * a, -n.y), n); }

// the same sky as daylight() in app/light-core.js
static float3 sky(float3 d, constant Cam &C) {
  float e = max(d.y, 0.), t = pow(1. - e, 2.5), s = max(0., dot(d, C.sunDir.xyz)), glow = .5 * pow(s, 8.) * (1. - .6 * e), low = C.sky.y;
  float3 zen(.21, .35, .67), hor(.56 + .28 * low, .62 + .02 * low, .7 - .18 * low); return C.sky.x * (mix(zen, hor, t) * .82 + glow * float3(1., .85, .65)) + .004 * float3(.6, .8, 1.3);
}

// ---------- patterns: boards, gaps and grain, as in app/textures.js
static float3 sHash(float2 p) { float3 q = fract(float3(p.xyx) * float3(.1031, .1030, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
static float sNoise(float2 p) { float2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(sHash(i).x, sHash(i + float2(1., 0.)).x, f.x), mix(sHash(i + float2(0., 1.)).x, sHash(i + 1.).x, f.x), f.y); }
constexpr sampler rep(address::repeat, filter::linear, mip_filter::linear);
typedef array<texture2d<float>, 120> Tex; // surface pictures; `most` in photo.swift is the same number, and the soft light comes after them. Metal takes 128 in all
static float4 sTile(texture2d<float> T, float2 p, float2 size, float fp, thread float2 &s) {
  float2 px = float2(T.get_width(), T.get_height()), e = max(float2(fp), .7 * size / 2048.); float l = log2(max(max(fp * px.x / size.x, fp * px.y / size.y), 1e-4)); float4 t = T.sample(rep, p / size, level(l));
  s = float2(T.sample(rep, (p + float2(e.x, 0.)) / size, level(l)).a, T.sample(rep, (p + float2(0., e.y)) / size, level(l)).a) - t.a; s *= .0035 / max(e, .0035); return t;
}
static float3 pattern(constant Mat &m, texture2d<float> T, float2 uv, float fp, thread float2 &slope, thread float &shine) {
  uint fl = uint(m.size.w); float2 p = uv, size = m.size.xy, edge = 0.; float tone = 1., gap = 1.;
  if (fl & 1) { float W = m.board.x, L = m.board.y, x = (p.x + m.size.z) / W, i = floor(x), j = 0., g = m.board.z * .5, dx = (x - i) * W, d = min(dx, W - dx); edge.x = (dx < W * .5 ? -1. : 1.) * (1. - smoothstep(g, g + .012, d));
    float open = mix(clamp((d - g) / max(fp, .0005) + .5, 0., 1.), 1. - 2. * g / W, smoothstep(.25, .8, fp / W)); if (L > 0.) { float y = p.y / L + (fl & 2 ? 0. : sHash(float2(i, 7.)).x); j = floor(y); float dy = (y - j) * L, e = min(dy, L - dy); open *= mix(clamp((e - g * .6) / max(fp, .0005) + .5, 0., 1.), 1. - 1.2 * g / L, smoothstep(.1, .5, fp)); }
    float3 h = sHash(float2(i + 311., j + 97.)); p += floor(h.xy * 997.) * float2(.37, .73); tone = 1. + (h.z - .5) * m.board.w * (1. - smoothstep(.4, 1.2, fp / W)); gap = mix(.07, 1., open); edge *= 1. - smoothstep(.004, .02, fp); }
  if (fl & 4) tone *= .94 + .07 * sNoise(uv * .31) + .05 * sNoise(uv * .9 + 9.);
  float4 t = sTile(T, p, size, fp, slope); float3 k = t.rgb / m.avg.rgb;
  if (fl & 32) { float2 e = uv + float2(.05 * sNoise(uv * float2(3., 2.2) + float2(0., 40.)), 0.); float big = .6 * sNoise(e * float2(1.1, .33) + float2(3., 0.)) + .4 * sNoise(e * float2(2.7, .8) + float2(9., 5.)), mid = sNoise(e * float2(8., 1.25) + float2(20., 7.)), dust = mix(sNoise(e * float2(64., 22.) + float2(0., 90.)), .5, smoothstep(.2, .8, fp * 64.));
    float q = smoothstep(.485, .59, .35 * big + .28 * mid + .19 * sNoise(e * float2(25., 5.) + float2(60., 2.)) + .18 * dust) * (.5 + .5 * smoothstep(.3, .62, t.a)); tone *= (.9 + .31 * q) * (1. + .12 * (big - .5) + .08 * (mid - .5)); gap = mix(gap, 1., .65); } // pale scuffs over a whole wall of board formed concrete
  if (fl & 256) { float W = m.board.x, L = m.board.y, x = (uv.x + m.size.z) / W, i = floor(x), dx = (x - i) * W, d = min(dx, W - dx), q = sNoise(uv * float2(2., 1.1) + float2(40., i * 7.)), wob = .006 * (sNoise(uv * float2(9., 16.)) - .5), wide = .013 + fp, seam = (1. - smoothstep(.002, wide, abs(d + wob))) * (.25 + .75 * smoothstep(.3, .6, q)) * .013 / wide; if (L > 0.) { float y = uv.y / L + sHash(float2(i, 7.)).x, e = (y - floor(y)) * L; e = min(e, L - e); seam = max(seam, .7 * (1. - smoothstep(.002, .012 + fp, e)) * .012 / (.012 + fp)); }
    float under = dx < W * .5 ? (1. - smoothstep(0., .05, d)) * smoothstep(.3, .6, q) : 0., big = .6 * sNoise(uv * float2(.9, .45) + float2(3., 0.)) + .4 * sNoise(uv * float2(2.3, 1.3) + float2(9., 5.)); float2 o = uv + float2(.12 * sNoise(uv * float2(5., 4.) + float2(0., 40.)), .16 * sNoise(uv * float2(4., 3.) + float2(9., 0.)));
    float blot = smoothstep(.5, .74, .4 * sNoise(o * float2(2.2, 1.9) + float2(20., 7.)) + .28 * sNoise(o * float2(6.5, 5.6) + float2(60., 2.)) + .2 * sNoise(o * float2(17., 14.) + float2(11., 30.)) + .12 * sNoise(o * float2(45., 38.) + float2(0., 70.)));
    tone *= (1. + .16 * (big - .5)) * (1. - .24 * blot) * (1. + .17 * (.6 * sNoise(o * float2(5., 4.) + float2(33., 80.)) + .4 * sNoise(o * float2(15., 12.) + float2(5., 0.)) - .5)) * (1. - .1 * under); gap = 1. - .34 * seam; edge *= .5 * (.3 + .7 * q); } // concrete cast against boards: ragged seams, stains
  if (fl & 8) { float2 s2; const float2x2 r(float2(.8, .6), float2(-.6, .8)); float4 u = sTile(T, r * p + 5.3, size, fp, s2); float q = smoothstep(.42, .58, sNoise(p * 1.7)); k = mix(k, u.rgb / m.avg.rgb, q); slope = mix(slope, s2 * r, q); tone = .8 + .24 * sNoise(p * .55) + .16 * sNoise(p * 3.1); }
  if (fl & 64) { float w1 = sNoise(p * .7 + 21.), w2 = sNoise(p * 2.3 + 3. * w1 + 40.), w3 = sNoise(p * 6.5 + 70.); k *= mix(float3(.74, .87, .95), float3(1.36, 1.14, .82), smoothstep(.28, .72, .45 * w1 + .33 * w2 + .22 * w3)) * (1. + .24 * (w3 - .5)); } // patches of yellower and bluer green in a lawn
  if (fl & 16) { float2 s2; const float2x2 r(float2(.8, .6), float2(-.6, .8)); float4 u = sTile(T, r * p + 2.7, size, fp, s2); float q = smoothstep(.44, .56, sNoise(p * .83 + 31.)); k = mix(k, u.rgb / m.avg.rgb, q); slope = mix(slope, s2 * r, q);
    float2 w = p + .5 * float2(sNoise(p * 1.9 + 4.), sNoise(p * 1.9 + 17.)); float g = smoothstep(.42, .7, .62 * sNoise(w * .75 + 3.) + .28 * sNoise(w * 2.6) + .1 * sNoise(w * 11.)) * m.uv0.x; shine = g; k = mix(k, float3(dot(k, float3(.3333))), .31 * g); tone *= 1. - .16 * g + .1 * (sNoise(w * 1.3 + 50.) - .5); slope *= 1. - .75 * g; }
  if (fl & 128) { float2 i = floor(p * 3.); float3 h = sHash(i + 311.), q = sHash(i + 97.); float V = m.uv0.x; tone = 1. + (h.z - .5) * .36 * V; k *= mix(float3(1.), mix(float3(1.05, .95, .88), float3(.98, 1.04, 1.06), q.x), .7 * V); edge = (.5 + .5 * V) * (.06 * (h.xy - .5) + .06 * (float2(sNoise(p * 9. + 50. * q.yz), sNoise(p * 9. + 50. * q.zy + 31.)) - .5)) + (1. - smoothstep(.2, .7, 60. * fp)) * .045 * (float2(sNoise(p * float2(85., 48.) + 9.), sNoise(p * float2(70., 55.) + 77.)) - .5); } // glazed tiles: each its own tone, tilt and ripples
  if (fl & 512) { float2 w = p + .22 * float2(sNoise(p * 2.3 + 4.), sNoise(p * 2.3 + 17.)); float m1 = sNoise(w * float2(3.1, 1.9) + 8.), m2 = sNoise(w * float2(8., 4.5) + 30.), line = (1. - smoothstep(0., .07, abs(sNoise(w * float2(2.6, 3.4) + 50.) - .5))) * sNoise(w * 3. + 70.); tone = .86 + .18 * m1 + .1 * m2 + .1 * line; edge = .5 * (float2(m1, sNoise(w * float2(2.2, 3.3) + 61.)) - .5) + .26 * (float2(m2, sNoise(w * 7. + 90.)) - .5); } // velvet, brushed this way and that
  slope = slope * m.avg.w * 2.2 + edge * .5; return k * tone * gap;
}

// ---------- the scene. Walls and the like are "opaque" to the chip; for glass and leaves it calls one of two small tests in the middle of a ray
typedef intersection_function_table<triangle_data> Gaps;
struct Scene { primitive_acceleration_structure as; Gaps near, clear; constant Mat *mats; constant Portal *portals; constant Cam &C; };
struct Hit { bool ok; float t; uint tri; float2 b; };
static float fres(float c, float f0) { return f0 + (1. - f0) * pow(clamp(1. - c, 0., 1.), 5.); }
static float3 glassTint(float3 c, float stain) { return mix(float3(1.), c, stain > 0. ? stain : .12); } // stain: how strongly colored glass tints what is behind it
static bool leafAt(uint tri, float2 b, const device uint *idx, const device packed_float2 *uvs, const device uchar *alpha, uint which) { float2 uv = float2(uvs[idx[tri * 3]]) * (1. - b.x - b.y) + float2(uvs[idx[tri * 3 + 1]]) * b.x + float2(uvs[idx[tri * 3 + 2]]) * b.y; uint2 p = min(uint2(fract(uv) * 512.), 511u); return alpha[which * 262144u + p.y * 512u + p.x] > 127; }
// looking: glass counts, the empty parts of a leaf picture do not
[[intersection(triangle, triangle_data)]] bool nearTest(uint p [[primitive_id]], float2 b [[barycentric_coord]], const device uint *idx [[buffer(0)]], const device packed_float2 *uvs [[buffer(1)]], const device ushort *tm [[buffer(2)]], const device Mat *mats [[buffer(3)]], const device uchar *alpha [[buffer(4)]], constant uint &solid [[buffer(6)]]) { uint tri = p + solid; const device Mat &m = mats[tm[tri]]; return uint(m.p.y) != LEAF || leafAt(tri, b, idx, uvs, alpha, uint(m.size.x)); }
// light on its way: glass only dims it
[[intersection(triangle, triangle_data)]] bool clearTest(uint p [[primitive_id]], float2 b [[barycentric_coord]], float3 d [[direction]], const device uint *idx [[buffer(0)]], const device packed_float2 *uvs [[buffer(1)]], const device ushort *tm [[buffer(2)]], const device Mat *mats [[buffer(3)]], const device uchar *alpha [[buffer(4)]], const device packed_float3 *pos [[buffer(5)]], constant uint &solid [[buffer(6)]], ray_data float3 &T [[payload]]) {
  uint tri = p + solid; const device Mat &m = mats[tm[tri]]; if (uint(m.p.y) == LEAF) return leafAt(tri, b, idx, uvs, alpha, uint(m.size.x)); if (uint(m.p.y) != GLASS) return true;
  float3 a = float3(pos[idx[tri * 3]]), n = normalize(cross(float3(pos[idx[tri * 3 + 1]]) - a, float3(pos[idx[tri * 3 + 2]]) - a)); T *= glassTint(m.color.rgb, m.p.w) * (1. - fres(abs(dot(n, d)), .04)); return false;
}
static Hit closest(thread const Scene &S, float3 o, float3 d) { intersector<triangle_data> q; q.assume_geometry_type(geometry_type::triangle); auto r = q.intersect(ray(o, d, 0., INFINITY), S.as, S.near); Hit h; h.ok = r.type != intersection_type::none; h.t = r.distance; h.tri = r.primitive_id + (r.geometry_id ? S.C.m.y : 0); h.b = r.triangle_barycentric_coord; return h; }
// how much light gets from here to the sky that way: none past anything solid, most of it through window glass
static float3 clearTo(thread const Scene &S, float3 o, float3 d) { intersector<triangle_data> q; q.assume_geometry_type(geometry_type::triangle); q.accept_any_intersection(true); float3 T = 1.; return q.intersect(ray(o, d, 0., INFINITY), S.as, S.clear, T).type == intersection_type::none ? T : float3(0.); }

// ---------- lamps, flattened balls that shine evenly: aimed at too. They follow the windows in the list
static float3 lampLight(thread const Scene &S, float3 P, thread Rng &R, thread float3 &l, bool beam = false) { // beam: the spotlights, which come after the others
  uint a = S.C.m.x, all = 0, n = 0; while (all < 40 && S.portals[a + all].o.w > 0.) { if (S.portals[a + all].v.w < .5) n++; all++; } if (beam) { a += n; n = all - n; } if (!n) return 0.; constant Portal &w = S.portals[a + min(n - 1, uint(R.next() * n))]; float r = w.o.w, h = w.u.w; float3 k(1. / r, 1. / h, 1. / r), D = w.o.xyz - P, q = D * k; float d2 = dot(D, D), ql = length(q); if (ql <= 1.02) return 0.; float cone = 1.; if (beam) { cone = smoothstep(w.n.w, w.v.x, -dot(D, w.n.xyz) / sqrt(d2)); if (cone <= 0.) return 0.; }
  float A = PI * r * sqrt((r * r * D.y * D.y + h * h * (D.x * D.x + D.z * D.z)) / d2); float2 u = R.two(); float s = sqrt(u.x) * .98, f = 2. * PI * u.y; l = normalize(D + basis(q / ql) * float3(s * cos(f), s * sin(f), 0.) / k);
  float3 e = l * k; float aa = dot(e, e), bb = dot(e, q), t = (bb - sqrt(max(0., bb * bb - aa * (ql * ql - 1.)))) / aa - .012; if (t <= 0.) return w.u.xyz * cone * A / d2 * n;
  intersector<triangle_data> I; I.assume_geometry_type(geometry_type::triangle); I.accept_any_intersection(true); float3 T = 1.; return I.intersect(ray(P + l * .003, l, 0., t), S.as, S.clear, T).type == intersection_type::none ? w.u.xyz * T * (cone * A / d2 * n) : float3(0.);
}

// ---------- windows, aimed at so that rooms come out smooth
static float seen(constant Portal &w, float3 p) { float3 c = w.o.xyz + .5 * (w.u.xyz + w.v.xyz) - p; float d2 = dot(c, c); return w.o.w * max(abs(dot(c, w.n.xyz)), .05 * sqrt(d2)) / (sqrt(d2) * (d2 + w.o.w)); }
static float portalPdf(thread const Scene &S, float3 p, float3 d) {
  float sum = 0., pdf = 0.; for (uint i = 0; i < S.C.m.x; i++) { constant Portal &w = S.portals[i]; float k = seen(w, p); sum += k; float c = dot(d, w.n.xyz); if (abs(c) < 1e-5) continue; float t = dot(w.o.xyz - p, w.n.xyz) / c; if (t <= 0.) continue; float3 q = p + d * t - w.o.xyz; float a = dot(q, w.u.xyz) / dot(w.u.xyz, w.u.xyz), b = dot(q, w.v.xyz) / dot(w.v.xyz, w.v.xyz); if (a < 0. || a > 1. || b < 0. || b > 1.) continue; pdf += k * t * t / (abs(c) * w.o.w); }
  return sum > 0. ? pdf / sum : 0.;
}
static float3 portalDir(thread const Scene &S, float3 p, thread Rng &R) { float sum = 0.; for (uint i = 0; i < S.C.m.x; i++) sum += seen(S.portals[i], p); float r = R.next() * sum; uint i = 0; for (; i + 1 < S.C.m.x; i++) { r -= seen(S.portals[i], p); if (r <= 0.) break; } constant Portal &w = S.portals[i]; float2 u = R.two(); return normalize(w.o.xyz + w.u.xyz * u.x + w.v.xyz * u.y - p); }

// ---------- surfaces: a matte part under a glossy one (GGX)
struct Surf { float3 n, ng, dif, f0, thru; float a; };
static float smith(float c, float a2) { return 2. * c / (c + sqrt(a2 + (1. - a2) * c * c)); }
static float specP(thread const Surf &s, float3 v) { float f = lum(s.f0 + (1. - s.f0) * pow(clamp(1. - dot(s.n, v), 0., 1.), 5.)), d = lum(s.dif + s.thru); return clamp(f / (f + d + 1e-4), .08, d > 1e-3 ? .9 : 1.); }
static float3 eval(thread const Surf &s, float3 v, float3 l, thread float &pdf) { // light carried from l to v, times the cosine
  float nl = dot(s.n, l), nv = max(dot(s.n, v), 1e-3), ps = specP(s, v), pt = lum(s.thru) / (lum(s.thru) + lum(s.dif) + 1e-5); pdf = 0.;
  if (nl <= 0.) { pdf = (1. - ps) * pt * -nl / PI; return s.thru * -nl / PI; }
  float3 h = normalize(v + l); float nh = max(dot(s.n, h), 0.), vh = max(dot(v, h), 0.), a2 = s.a * s.a, q = nh * nh * (a2 - 1.) + 1., D = a2 / (PI * q * q), G1 = smith(nv, a2), G = G1 * smith(nl, a2); float3 F = s.f0 + (1. - s.f0) * pow(1. - vh, 5.);
  pdf = ps * D * G1 / (4. * nv) + (1. - ps) * (1. - pt) * nl / PI; return s.dif * (1. - F) * nl / PI + F * D * G / (4. * nv);
}
static float3 choose(thread const Surf &s, float3 v, thread Rng &R, thread bool &gloss) {
  float ps = specP(s, v), pt = lum(s.thru) / (lum(s.thru) + lum(s.dif) + 1e-5); float3x3 B = basis(s.n); float2 u = R.two(); gloss = R.next() < ps;
  if (!gloss) { float r = sqrt(u.x), f = 2. * PI * u.y; float3 d = B * float3(r * cos(f), r * sin(f), sqrt(max(0., 1. - u.x))); return R.next() < pt ? d - 2. * dot(d, s.n) * s.n : d; }
  float3 V = v * B, H = normalize(float3(s.a * V.xy, max(V.z, 1e-3))); float l2 = dot(H.xy, H.xy); float3 T1 = l2 > 0. ? float3(-H.y, H.x, 0.) / sqrt(l2) : float3(1., 0., 0.), T2 = cross(H, T1); float r = sqrt(u.x), f = 2. * PI * u.y, t1 = r * cos(f), t2 = r * sin(f), k = .5 * (1. + H.z); t2 = (1. - k) * sqrt(1. - t1 * t1) + k * t2; float3 N = t1 * T1 + t2 * T2 + sqrt(max(0., 1. - t1 * t1 - t2 * t2)) * H; N = normalize(float3(s.a * N.xy, max(1e-6, N.z))); return reflect(-v, B * N);
}

kernel void trace(primitive_acceleration_structure as [[buffer(0)]], const device packed_float3 *pos [[buffer(1)]], const device packed_float3 *nor [[buffer(2)]], const device packed_float2 *uvs [[buffer(3)]], const device uchar4 *tone [[buffer(4)]], const device uint *idx [[buffer(5)]], const device ushort *tm [[buffer(6)]], constant Mat *mats [[buffer(7)]], constant Portal *portals [[buffer(8)]], constant Cam &C [[buffer(9)]],
  device packed_float3 *oc [[buffer(10)]], device packed_float3 *oa [[buffer(11)]], device packed_float3 *on [[buffer(12)]], Gaps near [[buffer(13)]], Gaps clear [[buffer(15)]], const device packed_float2 *luv [[buffer(14)]], device float4 *place [[buffer(16)]], texture2d<float> soft [[texture(120)]], Tex tex [[texture(0)]], uint2 at [[thread_position_in_grid]]) {
  uint2 g = at + uint2(0, C.m.w);  uint W = C.n.x, H = C.n.y; if (g.x >= W || g.y >= H) return; Scene S = { as, near, clear, mats, portals, C }; uint px = g.y * W + g.x; float3 sumC = 0., sumA = 0., sumN = 0.; float pixel = 2. * C.up.w / H; float4 spot = 0.;
  for (uint sm = 0; sm < C.n.w; sm++) {
    uint k = C.n.z + sm; Rng R = { mixh(px * 9781u + mixh(k * 6271u + 77u)) }; float2 j = R.two(); // soft-edged pixels: a tent about a pixel wide
    j = select(1. - sqrt(2. - 2. * j), sqrt(2. * j) - 1., j < .5) * .75 + .5; if (C.sky.w > 0.) j = .5; float2 s = (float2(g) + j) / float2(W, H) * 2. - 1.;
    float3 o = C.pos.xyz, d = normalize(C.fwd.xyz + C.right.xyz * C.right.w * s.x - C.up.xyz * C.up.w * s.y), L = 0., beta = 1., alb = 0., nn = 0., pp = 0.; float pdfB = 0., foot = 0., spread = pixel; bool first = true, open = true, spread1 = false; float3 d0 = d; float far = 0.; uint bounce = 0;
    float3 ro = 0., rd = 0., rb = 0.; float rw = 0.; // what the window glass in front reflects is a second, separate path, so that the view through it stays steady
    for (uint leg = 0; leg < 2; leg++) { if (leg) { float q = min(1., rw * 5.); if (rw <= 0. || R.next() >= q) break; o = ro; d = rd; beta = rb * rw / q; first = false; bounce = 1; pdfB = 0.; spread1 = false; open = true; spread = pixel; }
    for (uint step = 0; step < 48; step++) {
      Hit h = closest(S, o, d);
      if (!h.ok) { float w = 1.; if (pdfB > 0. && C.m.x) { float q = portalPdf(S, pp, d); w = pdfB / (pdfB + q); } float3 e = sky(d, C) * w; if (open && dot(d, C.sunDir.xyz) > .99998) e += C.sunE.xyz * 12.; float3 c = beta * e; if (bounce) c *= min(1., 12. / max(lum(c), 1e-6)); L += c; if (first) { alb = 1.; spot = float4(C.pos.xyz + d0 * 1e5, 1e5); } break; }
      uint3 i(idx[h.tri * 3], idx[h.tri * 3 + 1], idx[h.tri * 3 + 2]); constant Mat &m = mats[tm[h.tri]]; uint kind = uint(m.p.y); float3 b(1. - h.b.x - h.b.y, h.b), A = float3(pos[i.x]), e1 = float3(pos[i.y]) - A, e2 = float3(pos[i.z]) - A, cr = cross(e1, e2), ng = normalize(cr), n = normalize(float3(nor[i.x]) * b.x + float3(nor[i.y]) * b.y + float3(nor[i.z]) * b.z);
      float3 P = o + d * h.t; far += h.t; foot += h.t * spread; if (dot(ng, d) > 0.) ng = -ng;
      if (kind == GLASS) { float F = fres(-dot(ng, d), .04); if (first) { rw += F; if (R.next() * rw < F) { ro = P + ng * .002; rd = reflect(d, ng); rb = beta; } beta *= glassTint(m.color.rgb, m.p.w) * (1. - F); o = P - ng * .002; } else if (R.next() < F) { d = reflect(d, ng); o = P + ng * .002; pdfB = 0.; } else { beta *= glassTint(m.color.rgb, m.p.w); o = P - ng * .002; } continue; }
      float2 t0 = float2(uvs[i.x]), d1 = float2(uvs[i.y]) - t0, d2 = float2(uvs[i.z]) - t0, uv = t0 + d1 * h.b.x + d2 * h.b.y; float3 col = m.color.rgb; float cosv = max(.15, -dot(ng, d)), fp = foot / cosv * .7; int ti = int(m.p.z);
      float flute = 0., shine = 0.; // flute: place across a rib of fluted glass, -1 to 1; shine: smooth patches in concrete
      if (kind == LEAF) { float3 q = float3(tone[i.x].rgb) * b.x + float3(tone[i.y].rgb) * b.y + float3(tone[i.z].rgb) * b.z; col *= tex[ti].sample(rep, uv, level(0.)).rgb * q / 127.5; float3 cn = n - 2. * min(0., dot(n, ng)) * ng; n = normalize(ng + .7 * cn); } // the leaves of a spray do not lie flat: shade it partly as the rounded crown it belongs to
      else if (kind == BARK) { float h1 = sin(uv.x * 44. + sin(uv.y * 5.) * 2.) * sin(uv.y * 9. + sin(uv.x * 19.) * 2.), h2 = sin(uv.x * 88. + sin(uv.y * 13.) * 1.7); col *= 1. + m.glow.w * (.22 * h1 + .14 * h2); }
      else if (kind == FROST && m.p.w > 0.) { if (dot(float3(nor[i.x]), d) < 0.) { float3 t = normalize(cross(float3(0., 1., 0.), ng)); flute = fract(dot(P, t) / m.p.w) * 2. - 1.; n = normalize(ng + t * flute * .9); col *= 1. - .55 * smoothstep(.8, 1., abs(flute)); } } // fluted glass: upright ribs on the face where light comes in, each a tall lens; little gets through the grooves between them
      else if (ti >= 0 && m.size.x > 0.) { float2 sl; col *= pattern(m, tex[ti], uv, fp, sl, shine); float hand = dot(cr, n) < 0. ? -1. : 1.; float3 c1 = cross(e2, n), c0 = cross(n, e1), U = c1 * d1.x + c0 * d2.x, V = c1 * d1.y + c0 * d2.y; float q = max(dot(U, U), dot(V, V)); if (q > 0.) n = normalize(n - (U * sl.x + V * sl.y) * rsqrt(q) * hand); }
      else if (ti >= 0) { float3 q(uv, 1.); float2 st(dot(m.uv0.xyz, q), dot(m.uv1.xyz, q)); col *= tex[ti].sample(rep, st, level(log2(max(fp * length(m.uv0.xy) * tex[ti].get_width(), 1e-4)))).rgb; }
      if (dot(n, ng) < 0.) n = -n; float3 v = -d; if (dot(n, v) < .02) n = normalize(n + v * (.03 - dot(n, v))); if (kind == SOLID && ti >= 0 && m.size.x > 0. && (uint(m.size.w) & 512)) { float g = 1. - clamp(dot(n, v), 0., 1.); col *= .6 + 1.7 * g * g; } /* velvet: dark where it faces the eye, light where it turns away */ col = clamp(col, 0., .95);
      bool look = kind == SOLID && m.color.w <= .03 && m.p.x > .9; if (first && !(look && bounce < 3)) { alb = mix(col, float3(1.), kind == SOLID ? m.p.x * .5 : 0.); nn = n; first = false; spot = float4(C.pos.xyz + d0 * far, far); } // in a mirror, what it shows is what matters to the denoiser
      if (m.glow.x + m.glow.y + m.glow.z > 0. && (m.p.w >= 0. || pdfB == 0.)) L += beta * m.glow.xyz; // lamps are aimed at below, so they only count here when seen directly or in a mirror
      if (kind == FROST && m.glow.w > 0. && R.next() < m.glow.w) kind = MILK; // haze: this share of the light meets a thread or a fiber and scatters, the rest goes on and only blurs
      if (kind == FROST) { float2 u = R.two(); float a = m.color.w * m.color.w * .8, c = sqrt((1. - u.x) / (1. + (a * a - 1.) * u.x)), z = sqrt(1. - c * c); float3 hn = basis(flute == 0. ? ng : n) * float3(z * cos(2. * PI * u.y), z * sin(2. * PI * u.y), c); float F = fres(max(dot(v, hn), 0.), .04); if (R.next() < F) { d = reflect(d, hn); if (dot(d, ng) <= 0.) break; o = P + ng * .002; } else { beta *= sqrt(col); d = normalize(d - hn * .55 * a - (flute == 0. ? float3(0.) : (n - ng * dot(n, ng)) * .75)); if (dot(d, ng) >= 0.) break; o = P - ng * .002; } pdfB = 0.; open = false; bounce++; if (bounce > C.m.z * 2) break; continue; }
      Surf s; s.n = n; s.ng = ng; float metal = m.p.x; float rough = mix(m.color.w, .24, shine); s.a = max(rough * rough, .0012); s.dif = col * (1. - metal); s.f0 = mix(float3(.04), col, metal); s.thru = 0.; if (kind == LEAF) { s.f0 = .04; s.thru = col * m.p.w * float3(1.15, 1.2, .55) * .7; } if (kind == MILK) { s.dif = col * .4; s.thru = col * (m.glow.w > 0. ? .5 : m.p.w); } // as bright as in the live view // the sheen of the sky on leaves is what makes them look paler at the edges
      // after one scattering the soft light the live view has worked out for this spot (sky and every bounce) ends the path; only the sun is still checked. Very near things are followed further, as those grids are too coarse for corners
      bool known = C.sky.z > 0. && spread1 && h.t > .5;
      if (known) { float3 E; if (kind == LEAF || kind == BARK) { float3 cn = normalize(float3(nor[i.x]) * b.x + float3(nor[i.y]) * b.y + float3(nor[i.z]) * b.z); E = mix(C.leafGround.xyz, C.leafSky.xyz, .5 + .5 * cn.y) * (float(tone[i.x].a) * b.x + float(tone[i.y].a) * b.y + float(tone[i.z].a) * b.z) / 127.5; } else { constexpr sampler ls(filter::linear, address::clamp_to_edge); E = max(soft.sample(ls, float2(luv[i.x]) * b.x + float2(luv[i.y]) * b.y + float2(luv[i.z]) * b.z, level(0.)).rgb, 0.); } L += beta * (s.dif + s.thru + s.f0) * E / PI; }
      bool mirror = s.a < .004; float3 up = P + ng * .002, dn = P - ng * (kind == MILK ? .018 : .002); // past the sheet's other face
      if (C.sunE.x > 0.) { float2 u = R.two(); float r = sqrt(u.x) * .00465, f = 2. * PI * u.y; float3 l = normalize(basis(C.sunDir.xyz) * float3(r * cos(f), r * sin(f), 1.)); float pd; Surf q = s; if (mirror) q.f0 = 0.; float side = dot(l, ng); float3 e = eval(q, v, l, pd); if (lum(e) > 1e-5 && (dot(l, n) > 0.) == (side > 0.)) { float3 c = beta * e * C.sunE.xyz * clearTo(S, side > 0. ? up : dn, l); if (bounce) c *= min(1., 12. / max(lum(c), 1e-6)); L += c; } }
      if (!mirror) { float3 l = 0., q = lampLight(S, P, R, l, true); if (lum(q) > 0.) { float side = dot(l, ng), pd; float3 e = eval(s, v, l, pd); if (lum(e) > 1e-7 && (dot(l, n) > 0.) == (side > 0.) && (side > 0. || kind == LEAF)) { float3 c = beta * e * q; if (bounce) c *= min(1., 12. / max(lum(c), 1e-6)); L += c; } } } // spotlights: like the sun, not in the soft light
      if (known) break;
      if (!mirror) { float3 l = 0., q = lampLight(S, dot(v, ng) > 0. ? up : dn, R, l); if (lum(q) > 0.) { float side = dot(l, ng), pd; float3 e = eval(s, v, l, pd); if (lum(e) > 1e-7 && side > 0. && dot(l, n) > 0.) { float3 c = beta * e * q; if (bounce) c *= min(1., 12. / max(lum(c), 1e-6)); L += c; } } }
      if (kind == MILK) { float3 l = 0., q = lampLight(S, dn, R, l); float side = -dot(l, ng); if (side > 0. && lum(q) > 0.) { float3 c = beta * s.thru * q * side / PI; if (bounce) c *= min(1., 12. / max(lum(c), 1e-6)); L += c; } }
      if (C.m.x && !mirror) { float3 l = portalDir(S, P, R); float side = dot(l, ng), pd; float3 e = eval(s, v, l, pd); if (lum(e) > 1e-5 && (dot(l, n) > 0.) == (side > 0.)) { float q = portalPdf(S, P, l); if (q > 1e-5) { float3 c = beta * e * sky(l, C) / (q + pd) * clearTo(S, side > 0. ? up : dn, l); if (bounce) c *= min(1., 12. / max(lum(c), 1e-6)); L += c; } } }
      if (++bounce > C.m.z) break; bool gloss; float3 l = choose(s, v, R, gloss); float side = dot(l, ng), pd; if ((dot(l, n) > 0.) != (side > 0.)) break; float3 e = eval(s, v, l, pd); if (pd < 1e-6) break; beta *= e / pd; pdfB = mirror ? 0. : pd; open = open && mirror; pp = P; o = side > 0. ? up : dn; d = l; spread1 = spread1 || !(gloss && s.a < .06); if (!mirror) spread = max(spread, gloss ? s.a * .3 : .08);
      if (bounce > 1) { float q = min(.95, max(beta.x, max(beta.y, beta.z))); if (R.next() > q) break; beta /= q; }
    } }
    if (all(isfinite(L))) sumC += L; sumA += alb; sumN += nn;
  }
  if (C.sky.w > 0.) { float3 a = max(sumA / C.n.w, .03), c = sumC / C.n.w / a; oc[px] = c * min(1., C.sky.w / max(lum(c), 1e-6)); oa[px] = a; on[px] = sumN / C.n.w; place[px] = spot; return; }
  if (C.n.z == 0) { oc[px] = 0.; oa[px] = 0.; on[px] = 0.; } oc[px] = packed_float3(float3(oc[px]) + sumC); oa[px] = packed_float3(float3(oa[px]) + sumA); on[px] = packed_float3(float3(on[px]) + sumN);
}

// ---------- moving pictures: light found in earlier frames is carried along to where the same spot is seen now, so each frame only has to add a little. The denoiser goes first, as it expects fresh noise
struct Then { float4 pos, right, up, fwd; uint4 n; }; // the camera one frame ago; n: width, height, 1 if there is a frame to carry over, most frames to remember
kernel void carry(const device packed_float3 *c [[buffer(0)]], const device packed_float3 *a [[buffer(1)]], const device packed_float3 *nr [[buffer(2)]], const device float4 *place [[buffer(3)]], const device float4 *was [[buffer(4)]], const device float4 *placeWas [[buffer(5)]], device float4 *now [[buffer(6)]], device packed_float3 *out [[buffer(7)]], constant Then &T [[buffer(8)]], const device float4 *skinWas [[buffer(9)]], device float4 *skin [[buffer(10)]], uint2 g [[thread_position_in_grid]]) {
  int W = T.n.x, H = T.n.y, i = g.y * W + g.x; float3 alb = max(float3(a[i]), .03), light = max(float3(c[i]), 0.), n = float3(nr[i]); float4 p = place[i], sum = 0., col = 0.; float w = 0.;
  if (T.n.z) { float3 r = p.xyz - T.pos.xyz; float z = dot(r, T.fwd.xyz); if (z > .05) { float2 q = float2(dot(r, T.right.xyz) / (z * T.right.w), -dot(r, T.up.xyz) / (z * T.up.w)) * .5 + .5; q = q * float2(W, H) - .5; int2 b = int2(floor(q)); float2 f = q - float2(b);
    for (int k = 0; k < 4; k++) { int2 s = b + int2(k & 1, k >> 1); if (s.x < 0 || s.y < 0 || s.x >= W || s.y >= H) continue; int j = s.y * W + s.x; float3 e = placeWas[j].xyz - p.xyz; float l = length(e); if (p.w < 9e4 ? !(l < .008 * p.w || (l < .06 * p.w && abs(dot(e, n)) < .004 * p.w)) : placeWas[j].w < 9e4) continue; float m = (k & 1 ? f.x : 1. - f.x) * (k >> 1 ? f.y : 1. - f.y); sum += was[j] * m; col += skinWas[j] * m; w += m; } } }
  float4 o = w > .05 ? sum / w : float4(0.); float age = min(o.w, float(T.n.w) - 1.) + 1.; float3 v = mix(o.rgb, light, 1. / age); if (!all(isfinite(v))) v = 0.; float3 k = mix(w > .05 ? col.rgb / w : alb, alb, 1. / min(age, 10.)); now[i] = float4(v, age); skin[i] = float4(k, 0.); out[i] = packed_float3(v * k);
}

// ---------- turning sums into averages, and light into a picture (AgX exactly as three.js does it, so that photos have the colors and contrast of the live view, which the user likes: only the light differs)
kernel void average(const device packed_float3 *a [[buffer(0)]], device packed_float3 *b [[buffer(1)]], constant float &k [[buffer(2)]], uint i [[thread_position_in_grid]]) { b[i] = packed_float3(float3(a[i]) * k); }
static float3 agx(float3 c) {
  const float3x3 toRec(float3(.6274, .0691, .0164), float3(.3293, .9195, .0880), float3(.0433, .0113, .8956)), fromRec(float3(1.6605, -.1246, -.0182), float3(-.5876, 1.1329, -.1006), float3(-.0728, -.0083, 1.1187));
  const float3x3 in(float3(.856627153315983, .137318972929847, .11189821299995), float3(.0951212405381588, .761241990602591, .0767994186031903), float3(.0482516061458583, .101439036467562, .811302368396859)), out(float3(1.1271005818144368, -.1413297634984383, -.14132976349843826), float3(-.11060664309660323, 1.157823702216272, -.11060664309660294), float3(-.016493938717834573, -.016493938717834257, 1.2519364065950405));
  c = in * (toRec * c); c = clamp((log2(max(c, 1e-10)) + 12.47393) / (4.026069 + 12.47393), 0., 1.); float3 x2 = c * c, x4 = x2 * x2; c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + .4298 * x2 + .1191 * c - .00232; return clamp(fromRec * pow(max(out * c, 0.), 2.2), 0., 1.);
}
kernel void develop(const device packed_float3 *a [[buffer(0)]], device uchar4 *o [[buffer(1)]], constant float4 &k [[buffer(2)]], constant uint2 &size [[buffer(3)]], uint i [[thread_position_in_grid]]) { float3 c = agx(max(float3(a[i]), 0.) * k.xyz * k.w);
  if (size.x) { int W = size.x, x = i % W, y = i / W; float3 m = 0.; float lo = lum(sqrt(c)), hi = lo; for (int q = 0; q < 4; q++) { int2 p = clamp(int2(x, y) + (q < 2 ? int2(q * 2 - 1, 0) : int2(0, q * 2 - 5)), int2(0), int2(size) - 1); float3 e = agx(max(float3(a[p.y * W + p.x]), 0.) * k.xyz * k.w); m += e * .25; float l = lum(sqrt(e)); lo = min(lo, l); hi = max(hi, l); } c = mix(c, m, .55 * smoothstep(.06, .2, hi - lo)); } // moving frames: soften the steps along edges
  c = select(1.055 * pow(c, 1. / 2.4) - .055, c * 12.92, c < .0031308); uint h = mixh(i); c += ((h & 255) / 255. - .5) / 255.; o[i] = uchar4(uchar3(clamp(c, 0., 1.) * 255. + .5), 255); }
