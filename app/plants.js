// How trees look: pictures of leaf sprays drawn here on small canvases, and a material that lets sun through the leaves.
// Plants have no light grid. Their soft light is the open sky and ground, dimmed by how deep in the crown a point is (`tone.a`, from kit/trees.js).
import * as THREE from 'three';
const N = 512, made = new Map();
function picture(kind) {
  if (made.has(kind)) return made.get(kind); const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d', { willReadFrequently: true }); let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, grey = v => `rgb(${v | 0},${v | 0},${v | 0})`;
  g.translate(0, N); g.scale(N, -N); g.lineCap = 'round'; const twig = (a, b, w) => { g.strokeStyle = grey(95); g.lineWidth = w; g.beginPath(); g.moveTo(...a); g.quadraticCurveTo((a[0] + b[0]) / 2 + .02, (a[1] + b[1]) / 2, ...b); g.stroke(); };
  const leaf = (x, y, a, l, w, v) => { g.save(); g.translate(x, y); g.rotate(a); const q = g.createLinearGradient(-w, 0, w, 0); q.addColorStop(0, grey(v * .86)); q.addColorStop(.5, grey(v)); q.addColorStop(.51, grey(v * 1.12)); q.addColorStop(1, grey(v * .98)); g.fillStyle = q; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-w * 1.25, l * .3, -w, l * .75, 0, l); g.bezierCurveTo(w, l * .75, w * 1.25, l * .3, 0, 0); g.fill(); g.strokeStyle = grey(Math.min(255, v * 1.25)); g.lineWidth = .005; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, l * .9); g.stroke(); g.restore(); };
  if (kind === 'broad') { twig([.5, 0], [.5, .72], .014); for (let i = 0; i < 15; i++) { const t = i / 14, d = i % 2 ? 1 : -1; leaf(.5, .06 + t * .64, d * (1.35 - t * 1.15) + (r() - .5) * .3, .27 + r() * .09, .052 + r() * .016, 165 + r() * 60); } }
  if (kind === 'small') { for (let k = 0; k < 5; k++) { const a = (k - 2) * .4, b = [.5 - Math.sin(a) * .8 * .75, .06 + Math.cos(a) * .75]; twig([.5, .02], b, .01); for (let i = 0; i < 13; i++) { const t = .2 + i / 13 * .8, d = i % 2 ? 1 : -1; leaf(.5 + (b[0] - .5) * t, .02 + (b[1] - .02) * t, a + d * (1.1 - t * .5) + (r() - .5) * .5, .1 + r() * .045, .032 + r() * .012, 160 + r() * 70); } } }
  if (kind === 'lace') { twig([.5, 0], [.5, .6], .008); for (const [x, y, a, l] of [[.5, .55, 0, .42], [.47, .4, .75, .38], [.53, .36, -.8, .38], [.48, .2, 1.25, .36], [.52, .16, -1.3, .36]]) { const px = x - Math.sin(a) * .07, py = y + Math.cos(a) * .07; twig([x, y], [px, py], .006); const v = 160 + r() * 60; for (let k = -3; k <= 3; k++) { const b = a + k * .42, m = l * (1 - Math.abs(k) * .13); leaf(px, py, b, m, .017, v + r() * 20); for (let j = 1; j < 5; j++) for (const d of [-1, 1]) leaf(px - Math.sin(b) * m * j * .19, py + Math.cos(b) * m * j * .19, b + d * .55, m * .22, .008, v); } } }
  if (kind === 'needle') { twig([.5, 0], [.5, .5], .03); for (let i = 0; i < 210; i++) { const t = r(), a = (r() - .5) * 2.5 * (1.1 - t * .4), y = .04 + t * .44, l = .34 + r() * .16; g.strokeStyle = grey(120 + r() * 120); g.lineWidth = .0085; g.beginPath(); g.moveTo(.5, y); g.quadraticCurveTo(.5 - Math.sin(a) * l * .5, y + Math.cos(a) * l * .5, .5 - Math.sin(a * 1.05) * l, y + Math.cos(a * 1.05) * l * .98); g.stroke(); } }
  if (kind === 'flower') for (let i = 0; i < 5; i++) { const a = i * 1.2566; leaf(.5, .5, a, .44, .17, 225 + (i % 2) * 20); }
  // the empty parts get the average leaf colour, so no dark rims show from far away
  const d = g.getImageData(0, 0, N, N).data, o = new Uint8Array(d.length); let sum = 0, w = 0; for (let i = 0; i < d.length; i += 4) { sum += (d[i] / 255) ** 2.2 * d[i + 3]; w += d[i + 3]; } const avg = sum / w, a8 = Math.round(avg ** (1 / 2.2) * 255); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4, j = ((N - 1 - y) * N + x) * 4; for (let k = 0; k < 3; k++) o[j + k] = d[i + 3] > 40 ? d[i + k] : a8; o[j + 3] = d[i + 3]; }
  const t = new THREE.DataTexture(o, N, N); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; const q = { t, avg }; made.set(kind, q); return q;
}
export function plantMaterial(m, light, white, WB) {
  const pic = m.leaf && picture(m.leaf), o = new THREE.MeshStandardMaterial({ color: m.color, roughness: m.rough ?? .7, side: m.leaf ? THREE.DoubleSide : THREE.FrontSide }); if (pic) { o.map = pic.t; o.color.multiplyScalar(1 / pic.avg); o.alphaTest = .5; o.alphaToCoverage = true; } o.shadowSide = THREE.DoubleSide;
  o.onBeforeCompile = s => {
    Object.assign(s.uniforms, { white, skyE: light.sky, groundE: light.ground, through: { value: m.through || 0 }, rugged: { value: m.bark || 0 } });
    s.vertexShader = 'attribute vec4 tone; varying vec4 vTone; varying vec2 vBark;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvTone = tone; vBark = uv;');
    s.fragmentShader = 'uniform vec3 white, skyE, groundE; uniform float through, rugged; varying vec4 vTone; varying vec2 vBark;\n' + s.fragmentShader
      .replace('#include <map_fragment>', m.leaf ? `#include <map_fragment>
        { vec2 a = dFdx(vMapUv) * ${N}., b = dFdy(vMapUv) * ${N}.; diffuseColor.a *= 1. + .22 * max(0., .5 * log2(max(dot(a, a), dot(b, b)))); } // thin leaves would vanish in the distance
        diffuseColor.rgb *= vTone.rgb;` : `float h1 = sin(vBark.x * 44. + sin(vBark.y * 5.) * 2.) * sin(vBark.y * 9. + sin(vBark.x * 19.) * 2.), h2 = sin(vBark.x * 88. + sin(vBark.y * 13.) * 1.7); diffuseColor.rgb *= 1. + rugged * (.22 * h1 + .14 * h2);`)
      .replace('#include <normal_fragment_maps>', m.leaf ? 'normal = normalize(vNormal);' : '') // both faces of a card shade alike
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
        void RE_Plant(const in IncidentLight l, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial mat, inout ReflectedLight r) { RE_Direct_Physical(l, p, n, v, cn, mat, r); r.directSpecular *= .2; r.directDiffuse += through * l.color * saturate(.15 - .7 * dot(n, l.direction)) * mat.diffuseColor * vec3(1.15, 1.2, .55) * RECIPROCAL_PI; }
        #undef RE_Direct
        #define RE_Direct RE_Plant`)
      .replace('#include <lights_fragment_maps>', '{ float up = .5 + .5 * inverseTransformDirection(normal, viewMatrix).y; irradiance += mix(groundE, skyE, up) * vTone.a; }')
      .replace('#include <tonemapping_fragment>', WB);
  };
  o.customProgramCacheKey = () => 'plant' + (m.leaf ? 'leaf' : 'bark'); return o;
}
