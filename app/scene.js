// The 3D view: draws a built model, walks around in it, picks objects. House feet [x, y, z] map to three.js (x, z, -y).
import { sides, away } from './front.js';
import { past, folder, readAs } from './units.js';
import * as THREE from 'three';
import { aim3, centersOf, edgesOf } from './measure.js';
import { Xray } from './xray.js';
import { Pencil } from './pencil.js';
import { Foliage, loose } from './foliage.js';
import { Contact } from './contact.js';
import { Gleam, gleam, gleaming, shines } from './gleam.js';
import { Mirror, mir, polish } from './mirror.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Light } from './light.js';
import { daylight } from './light-core.js';
import { Lights, Pool, alike } from './keep.js';
import { Ahead, keepShown } from './ahead.js';
import { PATTERNS, draw, surface } from './textures.js';
import { kelvinOf, tint } from '../kit/lamps.js';
import { plantMaterial, mark } from './plants.js';
export const EYE = 5.3,
  REACH = 30; /* how far away a door's pull can be clicked */
const isOf = (m, id) => m.userData.part?.kind === 'asset' && m.userData.part.id === id,
  T = p => new THREE.Vector3(p[0], p[2], -p[1]),
  H = v => [v.x, -v.z, v.y],
  LIFT = 8,
  DUCK = 3.55 /* how far crouching lowers the eye: to 1'-9" */,
  clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const inPoly = (P, x, y) => {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++)
    if (
      P[i][1] > y !== P[j][1] > y &&
      x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]
    )
      c = !c;
  return c;
};

function pattern(kind) {
  // greyscale, multiplied by the material colour
  const c = document.createElement('canvas'),
    n = (c.width = c.height = 512),
    g = c.getContext('2d');
  let s = 7;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647,
    grey = v => `rgb(${v},${v},${v})`;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, n, n);
  if (kind === 'planks')
    for (let i = 0; i < 16; i++) {
      const h = n / 16,
        off = r() * n;
      for (const x of [off - n, off]) {
        g.fillStyle = grey(215 + r() * 40);
        g.fillRect(x, i * h, n, h);
      }
      for (let k = 0; k < 14; k++) {
        g.fillStyle = `rgba(90,60,30,${r() * 0.07})`;
        g.fillRect(0, i * h + r() * h, n, 1);
      }
      g.fillStyle = 'rgba(40,25,10,.35)';
      g.fillRect(0, i * h, n, 1);
      g.fillRect(off, i * h, 1.5, h);
    }
  if (kind === 'boards') {
    g.fillStyle = grey(110);
    g.fillRect(0, 0, n * 0.035, n);
    g.fillStyle = grey(235);
    g.fillRect(n * 0.5, 0, n * 0.5, n);
  }
  if (kind === 'siding') {
    const q = g.createLinearGradient(0, 0, 0, n);
    q.addColorStop(0, '#fff');
    q.addColorStop(0.93, '#eee');
    q.addColorStop(0.95, '#888');
    q.addColorStop(1, '#999');
    g.fillStyle = q;
    g.fillRect(0, 0, n, n);
  }
  if (kind === 'tile') {
    g.fillStyle = grey(170);
    g.fillRect(0, 0, n, n);
    g.fillStyle = '#fff';
    g.fillRect(4, 4, n - 8, n - 8);
  }
  if (kind === 'speckle')
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${r() * 0.12})`;
      const d = 1 + r() * 4;
      g.fillRect(r() * n, r() * n, d, d);
    }
  return c;
}

// soft light comes from the grids (as three's light map); reflections are a plain sky, dimmed to the light at that spot so rooms do not mirror a sky they cannot see
const LIT = THREE.ShaderChunk.lights_fragment_maps
  .replace(/iblIrradiance \+= .*;/, '')
  .replace(/$/, '\n#ifdef GLAZED\nradiance *= sGlint;\n#endif\n')
  .replace('= lightMapTexel.rgb', '= ( vLent.g > 0. ? vLent : lightMapTexel.rgb )')
  .replace('irradiance += lightMapIrradiance;', 'irradiance += max( lightMapIrradiance, fill );')
  .replace(
    /radiance \+= getIBLRadiance\((.*)\);/g,
    (m, a) =>
      `\n#ifdef USE_LIGHTMAP\nradiance += getIBLRadiance(${a}) * dot( lightMapIrradiance, vec3( .106 ) );\n#else\nradiance += getIBLRadiance(${a});\n#endif\n`,
  );
for (const k of ['color_pars_vertex', 'color_pars_fragment'])
  THREE.ShaderChunk[k] = THREE.ShaderChunk[k].replace(/varying vec/g, 'centroid varying vec'); // the shade of folds, read inside each triangle: past the edge of a thin one it ran on into black specks
// a pixel that a spotlight does not reach, outside its cone or turned away from it, skips that light's shadow and shine: the answer is 0 anyway, and with several garden lights working it out for every leaf made the view slow at night. Leaves let light through (BOTH_SIDES), so for them only the cone counts
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(
  /(getSpotLightInfo\([^;]*;)([\s\S]*?)(RE_Direct\([^;]*;)/,
  (m, info, body, shine) => `${info}
		#ifndef BOTH_SIDES
		directLight.visible = directLight.visible && dot( geometryNormal, directLight.direction ) > 0.0;
		#endif
		if ( directLight.visible ) {${body}${shine}
		}`,
);
const LUMENS = 3000 * 0.0929; // see `lumens`; the second number turns square feet into square meters
const white = { value: new THREE.Vector3(1, 1, 1) },
  fill = { value: new THREE.Vector3() }, // fill: a little sky in every corner while the roof is off in Overview
  WB = '#ifdef TONE_MAPPING\ngl_FragColor.rgb *= white;\n#endif\n#include <tonemapping_fragment>'; // white balance, on screen but not while metering
// white balance: how much to multiply red, green and blue with against light of color c, at strength p. Very warm light would take red under .7 or blue over 1.6: then all three are balanced less, together. Limiting each by itself left green alone, and everything looked olive. The same in render/photo.swift
const balance = (c, p) => {
  const at = p => {
      const g = c.map(v => v ** -p),
        n = g[0] * 0.21 + g[1] * 0.72 + g[2] * 0.07;
      return g.map(v => v / n);
    },
    ok = g => g.every(v => v >= 0.7 && v <= 1.6) && g[1] <= g[0] * 1.3;
  /* wood all around makes the light seem redder than it is: more green than that and white things turn green */ let g =
    at(p);
  if (ok(g)) return g;
  let a = 0,
    b = p;
  for (let i = 0; i < 12; i++) {
    const m = (a + b) / 2;
    if (ok(at(m))) a = m;
    else b = m;
  }
  return at(a);
};
// clear glass, as of a thin tumbler (material `clear`): see-through where one looks straight at it, only its edges, seen at a slant, draw a line
// colored glass: it multiplies what is behind it by its color, more so where one looks along it, as through a thicker layer
const stainedGlass = (o, m) => {
  const was = o.onBeforeCompile,
    c = new THREE.Color(m.color).convertLinearToSRGB(),
    T = [c.r, c.g, c.b].map(v => (1 + (v - 1) * m.stain).toFixed(4));
  o.color.set(m.color);
  Object.assign(o, {
    blending: THREE.CustomBlending,
    blendSrc: THREE.DstColorFactor,
    blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    toneMapped: false,
  });
  o.onBeforeCompile = (s, r) => {
    was(s, r);
    s.fragmentShader = s.fragmentShader.replace(
      '#include <dithering_fragment>',
      x =>
        `${x}\ngl_FragColor = vec4(pow(vec3(${T}), vec3(1. / max(.35, abs(dot(normalize(vViewPosition), normalize(normal)))))), 1.);`,
    );
  };
  o.customProgramCacheKey = () => `stained ${T}`;
  return o;
};
const clearGlass = o => {
  const was = o.onBeforeCompile;
  o.onBeforeCompile = s => {
    was(s);
    s.fragmentShader = s.fragmentShader.replace(
      '#include <opaque_fragment>',
      m =>
        `diffuseColor.a = mix(diffuseColor.a, .55, pow(1. - min(1., abs(dot(normalize(vViewPosition), normalize(normal)))), 3.5));\n${m}`,
    );
  };
  o.customProgramCacheKey = () => 'clear';
  return o;
};
// shade: what the pencil view (pencil.js) reads in the picture's alpha: 1.25 = a lampshade or something fluffy, such as a towel, which get the lightest lines, 1.6 = other cloth
const lit = (o, x, shade, shiny, metal) => {
  const pol = shiny ? polish(shiny) : null;
  o.onBeforeCompile = s => {
    s.uniforms.white = white;
    s.uniforms.fill = fill;
    /* `lent`: light of a new piece until it has its own, see `borrow`. Pieces without it read 0 there */ s.vertexShader =
      'attribute vec3 lent; varying vec3 vLent;\n' +
      s.vertexShader.replace('#include <uv_vertex>', m => `${m}\nvLent = lent;`);
    if (x) {
      Object.assign(s.uniforms, x.uniforms);
      s.fragmentShader = s.fragmentShader
        .replace('#include <map_pars_fragment>', m => `${m}\n${x.head}`)
        .replace('#include <map_fragment>', () => x.map)
        .replace('#include <normal_fragment_maps>', () => x.normal)
        .replace('#include <roughnessmap_fragment>', m => `${m}\n${x.rough}`);
    }
    s.uniforms.mark = mark;
    if (pol) {
      Object.assign(s.uniforms, mir);
      s.fragmentShader =
        pol.head + s.fragmentShader.replace('#include <aomap_fragment>', m => `${pol.code}\n${m}`);
    }
    if (metal) {
      Object.assign(s.uniforms, gleam);
      s.fragmentShader = s.fragmentShader.replace(
        '#include <common>',
        m => `${m}\n${gleaming.head}`,
      );
    }
    s.fragmentShader =
      'uniform vec3 white, fill; uniform float mark; varying vec3 vLent;\n' +
      s.fragmentShader
        .replace('#include <lights_fragment_maps>', () => LIT + (metal ? gleaming.code : ''))
        .replace(
          '#include <tonemapping_fragment>',
          shade
            ? `if (mark > ${shade === 'lawn' ? 1.5 : 0.5}) gl_FragColor.a = ${shade === 'lawn' ? 0.9 : shade};\n${WB}`
            : WB,
        );
  };
  o.customProgramCacheKey = () =>
    'lit' +
    (shade ? ` shade ${shade}` : '') +
    (shiny ? ` polished ${shiny}` : '') +
    (metal ? ' gleam' : '') +
    (x?.key || '');
  return o;
};
const linear = hex => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b].map(v => Math.min(0.85, v * 0.95));
};

const hashes = new WeakMap(),
  hashOf = a => {
    let h = hashes.get(a);
    if (h === undefined) {
      h = 7;
      for (let i = 0; i < a.length; i++) h = Math.imul(h ^ Math.round(a[i] * 1000), 16777619);
      hashes.set(a, h);
    }
    return h;
  }; // a kept model brings the same arrays again

export class Scene {
  /** @type {Mirror} */
  mirror;
  /** @type {Pencil} */
  pencil;
  /** @type {Foliage} */
  brush;
  /** @type {Contact} */
  contact;
  /** @type {Xray} */
  xray;
  /** @type {Gleam} */
  gleam;
  /** @type {any} */
  soil;
  /** @type {any} */
  onLamps;
  /** @type {any} */
  upTo;
  /** @type {any} */
  gone;
  /** @type {string | null} what Move has in hand */
  held;
  /** @type {any} */
  led;
  /** @type {any} */
  covered;
  /** @type {any} */
  ondraw;
  /** @type {any} */
  onlevel;
  /** @type {any} */
  clean;
  constructor(canvas, onChange) {
    this.canvas = canvas;
    this.onChange = onChange;
    const R = (this.R = new THREE.WebGLRenderer({ canvas, antialias: true }));
    R.shadowMap.enabled = true;
    R.shadowMap.type = THREE.PCFSoftShadowMap;
    R.shadowMap.autoUpdate = false;
    R.toneMapping = THREE.AgXToneMapping;
    R.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(65, 1, 0.1, 2000);
    this.sun = new THREE.DirectionalLight(0xffffff, 4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(4096);
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.bias = -0.00004;
    this.scene.add(this.sun, this.sun.target);
    this.soft = new Light(
      (img, soft) => this.showLight(img, soft),
      () => {
        if (this.wantLight) {
          this.baked = this.wantLight = null;
          this.relight();
        }
      },
    );
    this.soft.zone = (x, y, z) => this.roomAt([x, y, z])?.id ?? '';
    this.ahead = new Ahead(this);
    this.soft.onAhead = m => this.ahead.got(m);
    this.soft.onDropped = () => this.ahead.dropped();
    this.soft.evening = () => (this.model ? this.lampsOn([0, 0, -1]) : []);
    /* what will be lit after dark, to get that ready beforehand */ this.plantLight = {
      sky: { value: new THREE.Vector3() },
      ground: { value: new THREE.Vector3() },
    };
    this.makeSky();
    this.expo = null;
    this.meterAt = 0;
    this.meterRT = new THREE.WebGLRenderTarget(48, 30, { type: THREE.FloatType });
    this.meterPx = new Float32Array(48 * 30 * 4);
    this.root = new THREE.Group();
    this.solids = new WeakMap();
    this.lines = new THREE.Group();
    this.edges = new THREE.Group();
    this.wires = new THREE.Group();
    this.lines.add(this.edges, this.wires);
    /* what is drawn over the house: the selection's outline and the wiring */ this.scene.add(
      this.root,
      this.lines,
    );
    this.yaw = 0;
    this.pitch = 0;
    this.pos = [0, 0, EYE];
    this.duck = 0;
    this.eyeUp = 0;
    this.mode = 'walk';
    this.keys = new Set();
    this.sel = [];
    this.texCache = new Map();
    // what was shown a moment ago, for flipping back (keep.js): shapes, some three times their own numbers with the model's and those on the graphics chip, materials by count, and light
    const shapes = m => new Set([m.geometry, m.userData.full, m.userData.loose].filter(Boolean));
    this.shapes = new Pool(
      16e7,
      m =>
        [...shapes(m)].reduce(
          (s, g) => s + Object.values(g.attributes).reduce((s, a) => s + a.array.byteLength, 0) * 3,
          0,
        ),
      m => shapes(m).forEach(g => g.dispose()),
    );
    this.paints = new Pool(
      40,
      () => 1,
      s => (this.cast ||= []).push(s.o),
    );
    this.lights = new Lights();
    this.drawn = {};
    this.loading = new Set();
    this.hour = 14;
    this.day = 80;
    this.open = new Map();
    this.switched = new Map();
    this.levels = new Map();
    this.dirty = true;
    this.roof = false;
    this.orbit = /** @type {OrbitControls & { object: THREE.PerspectiveCamera }} */ (
      new OrbitControls(new THREE.PerspectiveCamera(40, 1, 0.5, 2000), canvas)
    );
    this.orbit.enabled = false;
    this.orbit.maxPolarAngle = 1.5;
    this.orbit.addEventListener('change', () => {
      this.dirty = true;
      this.onChange();
    });
    this.last = 0;
    const loop = t => {
      requestAnimationFrame(loop);
      this.tick(t);
    };
    requestAnimationFrame(loop);
  }
  makeSky() {
    const t = (this.skyTex = new THREE.DataTexture(
      new Float32Array(96 * 24 * 4),
      96,
      24,
      THREE.RGBAFormat,
      THREE.FloatType,
    ));
    t.wrapS = THREE.RepeatWrapping;
    t.magFilter = t.minFilter = THREE.LinearFilter;
    this.R.getContext().getExtension('OES_texture_float_linear');
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(1500, 48, 24),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          white,
          t: { value: t },
          sun: { value: new THREE.Vector3() },
          glare: { value: new THREE.Vector3() },
        },
        vertexShader:
          'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: `uniform sampler2D t; uniform vec3 sun, glare, white; varying vec3 d; void main() { vec3 n = normalize(d); vec2 h = normalize(n.xz + 1e-6); float a = atan(-h.y, h.x) / 6.2831853; vec2 q = vec2(a, sqrt(max(n.y, 0.)) * .958 + .021); gl_FragColor = vec4(textureGrad(t, q, vec2(0.), vec2(0.)).rgb + glare * smoothstep(.99985, .99995, dot(n, sun)), 1.);
      ${WB}
      #include <colorspace_fragment>
    }`,
      }),
    );
    this.dome.renderOrder = -1;
    this.dome.frustumCulled = false;
    this.scene.add(this.dome);
    const g = new THREE.SphereGeometry(10, 32, 24),
      c = [];
    for (let i = 0; i < g.attributes.position.count; i++) {
      const y = g.attributes.position.getY(i) / 10,
        v = y > 0 ? 1.5 - 0.6 * y : 0.75 + 0.1 * y;
      c.push(v, v, v);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    const s = new THREE.Scene();
    s.add(
      new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })),
    );
    const pm = new THREE.PMREMGenerator(this.R);
    this.env = pm.fromScene(s).texture;
    pm.dispose();
  }
  /** @returns {THREE.PerspectiveCamera} */
  get active() {
    return /** @type {THREE.PerspectiveCamera} */ (
      this.mode === 'walk' ? this.cam : this.orbit.object
    );
  }
  // once pictures have loaded, the light is worked out again: until then their surfaces bounce it as plain gray
  texture(m, house) {
    const key = `${m.image ? readAs(house) : ''}|${m.image || m.pattern}|${m.size || 1}|${m.turn || 0}`;
    if (this.texCache.has(key)) return this.texCache.get(key);
    let t;
    if (m.image) {
      const p = new Promise(res => {
        t = new THREE.TextureLoader().load(
          `/houses/${folder(house)}/${m.image.split('/').map(encodeURIComponent).join('/')}`,
          x => {
            const a = x.image.width / x.image.height;
            x.repeat.set(1 / (m.size || 1), a / (m.size || 1));
            this.dirty = true;
            res(undefined);
          },
          undefined,
          () => {
            console.warn('missing image', m.image);
            res(undefined);
          },
        );
      });
      this.loading.add(p);
      p.then(() => {
        this.loading.delete(p);
        if (!this.loading.size && this.wantLight) this.relight();
      });
    } else t = new THREE.CanvasTexture(pattern(m.pattern));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.repeat.setScalar(1 / (m.size || 1));
    t.rotation = ((m.turn || 0) * Math.PI) / 180;
    this.texCache.set(key, t);
    return t;
  }
  // three's material for one of the model's, kept in `mats`
  material(mats, name, model, house) {
    if (mats.has(name)) return mats.get(name);
    const m = model.materials[name];
    if (m.leaf || m.bark) {
      const o = plantMaterial(m, this.plantLight, white, WB);
      mats.set(name, o);
      return o;
    }
    const o = new THREE.MeshStandardMaterial({
      color: m.color,
      roughness: m.rough ?? 0.7,
      metalness: m.metal ?? 0,
      vertexColors: !!m.folds,
    });
    const drawn =
      !m.image && PATTERNS[m.pattern] && (this.drawn[m.pattern] ||= draw(this.R, m.pattern));
    if (drawn) o.map = drawn.map;
    else if (m.pattern || m.image) o.map = this.texture(m, house);
    if (m.image && m.tint !== true) o.color.set('#ffffff');
    if (m.matte) {
      o.roughness = 1;
      o.envMapIntensity = 0;
    }
    if (m.frost) o.color.multiplyScalar(m.reflect ?? 0.4);
    /* what a milky sheet throws back; the rest goes through it or is lost */ if (m.opacity) {
      o.transparent = true;
      o.opacity = m.opacity;
      o.side = THREE.DoubleSide;
      o.depthWrite = false;
    }
    if (m.ghost) {
      o.transparent = true;
      o.opacity = m.ghost;
      o.depthWrite = false;
    }
    /* only looks see-through: for light and shadows it is as solid as any wall */ if (m.glow) {
      o.emissive.set(m.color);
      o.emissiveIntensity = m.glow;
    }
    if (m.lamp) o.color.set('#f6f5f2');
    /* a bulb that is off is white, whatever the color of its light */ o.shadowSide =
      THREE.DoubleSide;
    if (!shines(m)) o.envMap = this.env;
    if (m.opacity < 0.5) o.color.multiplyScalar(0.1);
    lit(
      o,
      drawn && surface(drawn, m),
      o.transparent
        ? 0
        : m.milky || m.soft === 'fluffy'
          ? 1.25
          : m.soft || m.pattern === 'linen'
            ? 1.6
            : m.pattern === 'turf'
              ? 'lawn'
              : 0,
      m.polished,
      shines(m),
    );
    o.userData.polished = !!m.polished;
    if (m.clear) clearGlass(o);
    if (m.stain) stainedGlass(o, m);
    mats.set(name, o);
    return o;
  }
  shape(p, folds) {
    const g = new THREE.BufferGeometry(),
      f = a => {
        const o = new Float32Array(a.length);
        for (let i = 0; i < a.length; i += 3) {
          o[i] = a[i];
          o[i + 1] = a[i + 2];
          o[i + 2] = -a[i + 1];
        }
        return new THREE.BufferAttribute(o, 3);
      };
    g.setAttribute('position', f(p.pos));
    g.setAttribute('normal', f(p.nor));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(p.uv, 2));
    if (folds) {
      const n = p.pos.length / 3,
        c = new Float32Array(n * 3).fill(1);
      if (p.shade) for (let i = 0; i < n; i++) c.fill(p.shade[i], i * 3, i * 3 + 3);
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    }
    g.setIndex(p.idx);
    const q = g.toNonIndexed();
    g.dispose();
    g.copy(q);
    g.setIndex(null);
    return g;
  }
  // a color being tried in the picker: only what one sees, until it is kept and the house is built again
  tint(name, color) {
    const m = this.mats?.get(name);
    if (m?.color) {
      m.color.set(color);
      this.dirty = true;
    }
  }
  // For the light until the new one is there: a piece that only got another material keeps what it had, and where something went or moved away, what it stood on is uncovered (`freed`, see `uncover` in light.js)
  changed(gone, kept) {
    const left = gone.filter(
        m => m !== this.ground && !m.userData.part.plant && !kept.has(m.geometry),
      ),
      by = new Map(),
      name = m => {
        const { kind, id, pos, idx } = m.userData.part;
        return `${kind} ${id} ${pos.length} ${idx.length} ${pos[0]} ${pos[1]} ${pos[2]}`;
      };
    for (const m of left) by.set(name(m), m);
    for (const m of this.root.children) {
      if (m.userData.part.plant || m.geometry.attributes.uv1) continue;
      const k = name(m),
        o = by.get(k),
        [a, b] = [o?.userData.part, m.userData.part];
      if (
        !o?.geometry.attributes.uv1 ||
        !['pos', 'nor', 'idx'].every(e => a[e].every((v, i) => v === b[e][i]))
      )
        continue;
      by.delete(k);
      left.splice(left.indexOf(o), 1);
      for (const e of ['uv1', 'lent']) {
        const l = o.geometry.attributes[e];
        if (l) m.geometry.setAttribute(e, new THREE.BufferAttribute(l.array, l.itemSize));
      }
      this.fresh = true;
    }
    this.freed = [];
    for (const m of left) {
      const b = m.geometry.boundingBox;
      if (!b || m.userData.part.context) continue;
      const size = b.getSize(new THREE.Vector3());
      if (size.x * size.y * size.z < 600)
        this.freed.push([b.min.x, -b.max.z, b.min.y, b.max.x, -b.min.z, b.max.y]);
      /* larger ones, as all the siding in one piece, hold half the house */
    }
  }
  setModel(model, house) {
    if (house !== this.house) {
      this.soft.clear();
      this.fade = null;
      this.shapes.clear();
      this.paints.clear();
      this.lights.clear();
      this.expo = null;
      this.baked = null;
      this.wantLight = null;
    }
    const same = house === this.house,
      spare = new Map(),
      gone = this.root.children.slice(),
      kept = new Set(),
      stock = this.stock || new Map(),
      next = (this.stock = new Map()); // what an edit leaves as it was keeps its shape on the graphics chip and its material. Made anew, every move of a chair sent the whole house to the chip and had the browser write all drawing programs again, while the page stood still
    const nameOf = p => `${p.kind}|${p.id}|${p.mat}|${p.dyn?.key || ''}|${!!p.dyn?.grip}`;
    if (same)
      for (const m of gone) {
        const k = nameOf(m.userData.part);
        if (spare.has(k)) spare.get(k).push(m);
        else spare.set(k, [m]);
      }
    const twin = p => {
      if (p.dyn?.into !== undefined || !same) return null;
      /* the slats of a shutter change their shape as they move */ const name = nameOf(p),
        l = spare.get(name),
        fits = m => {
          const q = m.userData.part;
          return (
            !!q.plant === !!p.plant &&
            m.userData.folds === !!model.materials[p.mat].folds &&
            ['pos', 'nor', 'uv', 'idx', 'shade', 'tone'].every(k => alike(q[k], p[k]))
          );
        },
        i = l ? l.findIndex(fits) : -1;
      if (i >= 0) return l.splice(i, 1)[0];
      const back = this.shapes.take(name, fits);
      /* its places in the picture of the light are those of back then */ for (const k of [
        'uv1',
        'lent',
      ])
        back?.geometry.deleteAttribute(k);
      return back;
    };
    this.root.clear();
    for (const [k, t] of this.texCache)
      if (
        k[0] !== '|' &&
        !k.startsWith(`${house}~${past.turn}|`) &&
        !k.startsWith(`${readAs(house)}|`)
      ) {
        t.dispose();
        this.texCache.delete(k);
      }
    /* pictures of versions looked at before */ this.model = model;
    this.house = house;
    this.built = (this.built || 0) + 1;
    const was = this.baked && this.dyn;
    this.dyn = new Map();
    /* was: a door that still borrows light goes on doing so after an edit */ const mats =
        new Map(),
      box = new THREE.Box3(),
      mat = name => {
        if (mats.has(name)) return mats.get(name);
        const d = model.materials[name],
          key = `${d.image ? readAs(house) : ''}${JSON.stringify(d)}`,
          old = stock.get(name)?.key === key ? stock.get(name) : this.paints.take(`${name}|${key}`);
        let o;
        if (same && old) {
          o = old.o;
          if (stock.get(name) === old) stock.delete(name);
          mats.set(name, o);
          o.color.copy(old.color);
          /* a color may have been tried on it */ if (o.emissive) {
            o.emissive.copy(old.glow);
            o.emissiveIntensity = old.power;
          }
          next.set(name, old);
        } else {
          o = this.material(mats, name, model, house);
          next.set(name, {
            key,
            o,
            color: o.color.clone(),
            glow: o.emissive?.clone(),
            power: o.emissiveIntensity,
          });
        }
        return o;
      };
    this.mats = mats;
    for (const p of model.parts) {
      const old = twin(p),
        folds = !!model.materials[p.mat].folds;
      if (p.plant) {
        this.addPlant(p, mat(p.mat), this.root, old).userData.folds = folds;
        if (old) {
          kept.add(old.geometry);
          kept.add(old.userData.full);
        }
        if (!p.context)
          for (const s of [0, 1])
            box.expandByPoint(
              T(
                [0, 1, 2].map(k => {
                  let v = s ? -1e9 : 1e9;
                  for (let i = k; i < p.pos.length; i += 3)
                    v = s ? Math.max(v, p.pos[i]) : Math.min(v, p.pos[i]);
                  return v;
                }),
              ),
            );
        continue;
      }
      const g = old ? old.geometry : this.shape(p, folds);
      if (old) kept.add(g);
      const m = new THREE.Mesh(g, mat(p.mat));
      m.userData.part = p;
      m.userData.folds = folds;
      m.castShadow = !model.materials[p.mat].opacity;
      m.receiveShadow = true;
      this.root.add(m);
      if (!old) g.computeBoundingBox();
      if (!p.context) box.union(g.boundingBox);
      if (p.dyn) {
        if (!this.dyn.has(p.dyn.key))
          this.dyn.set(p.dyn.key, {
            d: p.dyn,
            m: [],
            t: this.open.get(p.dyn.door) ?? p.dyn.open,
            l: this.open.get(p.dyn.turns) || 0,
            lent: !!was?.get(p.dyn.key)?.lent,
          });
        this.dyn.get(p.dyn.key).m.push(m);
      }
    }
    this.changed(gone, kept);
    for (const m of gone) {
      const whole = [m.geometry, m.userData.full, m.userData.loose].filter(Boolean);
      if (
        same &&
        m !== this.ground &&
        m.userData.part.dyn?.into === undefined &&
        !whole.some(g => kept.has(g))
      )
        this.shapes.put(nameOf(m.userData.part), m);
      else for (const g of new Set(whole)) if (!kept.has(g)) g.dispose();
    }
    if (same) for (const [name, s] of stock) this.paints.put(`${name}|${s.key}`, s);
    else
      this.cast = [
        ...(this.cast || []),
        ...[...stock.values()].map(s => s.o),
      ]; /* let go after the next picture, so that new materials can take over their drawing programs */
    // door leaves as things to bump into: the outline of each, closed
    for (const d of this.dyn.values()) {
      const w =
        model.walls.find(
          w => w.id === model.openings.find(o => o.kind === 'door' && o.id === d.d.door)?.in,
        ) || d.d.wall;
      if (!w) continue;
      let best = null;
      for (const m of d.m) {
        const q = m.userData.part.pos,
          b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
        for (let i = 0; i < q.length; i += 3) {
          const v = [
            q[i] * w.u[0] + q[i + 1] * w.u[1],
            q[i] * w.v[0] + q[i + 1] * w.v[1],
            q[i + 2],
          ];
          for (let k = 0; k < 3; k++) {
            b[k] = Math.min(b[k], v[k]);
            b[k + 3] = Math.max(b[k + 3], v[k]);
          }
        }
        const a = (b[3] - b[0]) * (b[5] - b[2]);
        if (!best || a > best.a) best = { a, b };
      }
      const b = best.b;
      d.leaf = {
        P: [
          [b[0], b[1]],
          [b[3], b[1]],
          [b[3], b[4]],
          [b[0], b[4]],
        ].map(([s, t]) => [s * w.u[0] + t * w.v[0], s * w.u[1] + t * w.v[1]]),
        z0: b[2],
        z1: b[5],
      };
    }
    {
      const P = [...this.dyn.values()].flatMap(d => d.m),
        held = new Set(P.filter(m => m.userData.part.dyn.grip).map(m => m.userData.part.dyn.door));
      this.grips = P.filter(m => {
        const y = m.userData.part.dyn;
        m.userData.whole = !y.grip && !y.turns;
        return y.grip || (y.turns && !y.shift) || !held.has(y.door);
      });
    }
    this.knobs = Map.groupBy(
      this.root.children.filter(m => m.userData.part?.sets),
      m => m.userData.part.sets,
    ); // objects that a click on them switches to the next alternative of an option
    for (const d of this.dyn.values()) this.poseDoor(d);
    this.box = box.isEmpty()
      ? new THREE.Box3(new THREE.Vector3(-10, 0, -10), new THREE.Vector3(10, 10, 10))
      : box;
    // the ground: one grid near the house, its edge values carried on to the horizon
    const G = (this.groundData = this.groundOf());
    const gg = new THREE.BufferGeometry();
    gg.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        G.idx.flatMap(i => [G.pos[i * 3], G.pos[i * 3 + 2], -G.pos[i * 3 + 1]]),
        3,
      ),
    );
    gg.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(
        G.idx.flatMap(() => [0, 1, 0]),
        3,
      ),
    );
    const gr = new THREE.Mesh(
      gg,
      (this.soil ||= lit(new THREE.MeshStandardMaterial({ roughness: 1, envMap: this.env }))),
    );
    gr.material.color.set(model.materials.grass.color);
    gr.receiveShadow = true;
    gr.userData.part = { id: 'ground', kind: 'site', mat: 'grass', src: null };
    this.root.add(gr);
    this.ground = gr;
    this.sel = this.sel
      .map(
        s =>
          model.parts.find(p => p.id === s.id && p.kind === s.kind && p.mat === s.mat) ||
          model.parts.find(p => p.id === s.id && p.kind === s.kind),
      )
      .filter(Boolean)
      .map(p => ({ id: p.id, kind: p.kind, mat: p.mat, src: p.src }));
    this.outline();
    this.light(false);
    this.relight();
    this.visible();
    if (this.xrayOn) this.setXray(true);
    this.dirty = true;
  }
  // trees come as finished meshes. They are picked by their rough stand-in, not leaf by leaf
  addPlant(p, mat, to = this.root, old = null) {
    const was = old && (old.userData.full || old.geometry),
      g = was || new THREE.BufferGeometry(),
      f = a => {
        const o = new Float32Array(a.length);
        for (let i = 0; i < a.length; i += 3) {
          o[i] = a[i];
          o[i + 1] = a[i + 2];
          o[i + 2] = -a[i + 1];
        }
        return new THREE.BufferAttribute(o, 3);
      };
    if (!was) {
      g.setAttribute('position', f(p.pos));
      g.setAttribute('normal', f(p.nor));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(p.uv, 2));
      g.setAttribute('tone', new THREE.Float32BufferAttribute(p.tone, 4));
      g.setIndex(p.idx);
    }
    const m = new THREE.Mesh(g, mat);
    m.userData.part = p;
    m.castShadow = m.receiveShadow = true;
    to.add(m);
    if (!p.proxy) return m;
    m.userData.full = g;
    if (old?.userData.loose) m.userData.loose = old.userData.loose;
    if (this.foliageOn) this.thin(m);
    const q = new THREE.BufferGeometry();
    q.setAttribute('position', f(p.proxy.pos));
    q.setIndex(p.proxy.idx);
    const stand = new THREE.Mesh(q);
    m.raycast = (r, hits) => {
      const l = [];
      stand.raycast(r, l);
      for (const h of l) hits.push({ ...h, object: m });
    };
    return m;
  }
  // a tree of fewer, larger leaf cards while foliage is painted (foliage.js), or its full self
  thin(m, on = true) {
    const u = m.userData,
      g = on ? (u.loose ??= loose(u.full)) : u.full;
    if (g && g !== m.geometry) {
      m.geometry.dispose();
      m.geometry = g;
    }
  }
  // shift, at: a bolt that comes out and a turn that goes round, on a door that slides
  poseDoor(d) {
    for (const m of d.m) {
      const k = d.t;
      if (d.d.kind === 'slide') {
        m.position.set(d.d.by[0] * k, 0, -d.d.by[1] * k);
        if (d.d.into !== undefined) this.slats(m, d.d, k);
        else if (d.d.lift) {
          const [s, up] = this.rolled(m.userData.part.pos, d.d, k);
          m.scale.y = s;
          m.position.y = up;
        }
        if (d.d.shift) m.position.add(T([...d.d.shift, 0]).multiplyScalar(d.l));
        if (d.d.at) {
          const P = T(d.d.at);
          m.quaternion.setFromAxisAngle(
            T([...d.d.axis, 0]).normalize(),
            d.d.ang * (d.d.turns ? d.l : k),
          );
          m.position.add(P).sub(P.clone().applyQuaternion(m.quaternion));
        }
      } else {
        const P = T([...d.d.piv, 0]);
        const a = (d.d.hub ? d.d.swing : d.d.ang) * k,
          up = new THREE.Vector3(0, 1, 0);
        m.quaternion.setFromAxisAngle(up, a);
        m.position.copy(P).sub(P.clone().applyAxisAngle(up, a));
        if (d.d.hub) {
          const h = T(d.d.hub),
            q = new THREE.Quaternion().setFromAxisAngle(
              T([...d.d.axis, 0]).normalize(),
              d.d.ang * d.l,
            );
          m.position.add(h.clone().sub(h.clone().applyQuaternion(q)).applyQuaternion(m.quaternion));
          m.quaternion.multiply(q);
        }
      }
      const host = this.dyn.get(d.d.on);
      if (host) {
        const P = T([...host.d.piv, 0]),
          up = new THREE.Vector3(0, 1, 0),
          y = m.position.y;
        m.quaternion.setFromAxisAngle(up, host.d.ang * host.t);
        m.position.copy(P).sub(P.clone().applyAxisAngle(up, host.d.ang * host.t));
        m.position.y += y;
      }
    }
    for (const r of this.dyn.values()) if (r.d.on && r.d.on === d.d.key) this.poseDoor(r);
    this.R.shadowMap.needsUpdate = true;
  }
  // a curtain of slats that goes up into its box (`roll` with `into`): every slat rises until it is inside, and stays there, flat
  slats(m, d, k) {
    if (m.userData.up === k) return;
    m.userData.up = k;
    const g = m.geometry,
      a = g.attributes.position,
      { pos, idx } = m.userData.part,
      own = a.count === idx.length;
    for (let i = 0; i < a.count; i++)
      a.array[i * 3 + 1] = Math.min(pos[(own ? idx[i] : i) * 3 + 2] + d.lift * k, d.into);
    a.needsUpdate = true;
    g.computeBoundingBox();
    g.computeBoundingSphere();
  }
  // how far a piece has moved, as one number; on a door's own shade both movements count
  stood(m) {
    const d = this.dyn.get(m.userData.part.dyn?.key);
    return d ? d.t + 8 * (this.dyn.get(d.d.on)?.t || 0) : null;
  }
  // a shade that rolls up (`roll`): the cloth, which reaches its top, gets shorter from below, and the hem rises. How much a piece shrinks in height, and then moves up
  rolled(pos, d, k) {
    let lo = 1e9,
      hi = -1e9;
    for (let i = 2; i < pos.length; i += 3) {
      lo = Math.min(lo, pos[i]);
      hi = Math.max(hi, pos[i]);
    }
    if (hi < d.top - 0.02) return [1, d.lift * k];
    const s = Math.max(0.002, 1 - (d.lift * k) / (hi - lo));
    return [s, hi * (1 - s)];
  }
  // something large that tips about a level line (`flip`), such as a panel that swings down over an opening: the light follows it. Small levers do not matter to it
  tips(d, pos) {
    if (d.lift) return true;
    if (!d.at || !d.axis || d.turns || d.kind !== 'slide') return false;
    for (let c = 0; c < 3; c++) {
      let a = 1e9,
        b = -1e9;
      for (let i = c; i < pos.length; i += 3) {
        a = Math.min(a, pos[i]);
        b = Math.max(b, pos[i]);
      }
      if (b - a > 1.5) return true;
    }
    return false;
  }
  tipOver(v, d, k, o = [0, 0, 0]) {
    const [x, y] = d.axis,
      l = Math.hypot(x, y),
      u = [x / l, y / l, 0],
      c = Math.cos(d.ang * k),
      s = Math.sin(d.ang * k),
      out = v.slice();
    for (let i = 0; i < v.length; i += 3) {
      const p = [v[i] - o[0], v[i + 1] - o[1], v[i + 2] - o[2]],
        n = (p[0] * u[0] + p[1] * u[1]) * (1 - c),
        q = [u[1] * p[2], -u[0] * p[2], u[0] * p[1] - u[1] * p[0]];
      for (let j = 0; j < 3; j++) out[i + j] = o[j] + p[j] * c + q[j] * s + u[j] * n;
    }
    return out;
  }
  // Walls that run on into the soil have nodes under the floor. Nothing is down there, so they took the ground below for sunlit, and that came up the wall as a bright patch (user). A sheet under the lowest rooms, which only a ray from above can meet, and from behind, tells them that they are inside something
  underside(M) {
    let lo = 1e9;
    for (const p of M.parts)
      if (p.kind === 'wall' && !p.context)
        for (let i = 2; i < p.pos.length; i += 3) lo = Math.min(lo, p.pos[i]);
    if (!(lo < M.site.ground + 0.3)) return null;
    /* a house on posts is open below */ const pos = [],
      nor = [],
      idx = [];
    for (const p of M.parts)
      if (p.kind === 'room' && !p.context)
        for (let t = 0; t < p.idx.length; t += 3) {
          const q = [0, 1, 2].map(k => p.idx[t + k] * 3);
          if (q.some(i => p.nor[i + 2] < 0.9 || p.pos[i + 2] > M.site.ground + 4)) continue;
          for (const k of [0, 2, 1]) {
            idx.push(pos.length / 3);
            pos.push(p.pos[q[k]], p.pos[q[k] + 1], lo - 0.05);
            nor.push(0, 0, -1);
          }
        }
    return idx.length
      ? { key: 'under the floors', pos, nor, idx, rgb: [0, 0, 0], glow: null, step: 50 }
      : null;
  }
  // the ground as four corners each for a piece near the house (`core`) and those around it
  groundOf() {
    const mid = this.box.getCenter(new THREE.Vector3()),
      gx = [-700, -110, 110, 700].map(v => mid.x + v),
      gy = [-700, -110, 110, 700].map(v => -mid.z + v),
      gz = (this.model.site.horizon ?? this.model.site.ground) - 0.02,
      G = { pos: [], nor: [], idx: [], core: null };
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        const s = G.pos.length / 3;
        if (i === 1 && j === 1) G.core = G.idx.length;
        for (const [a, b] of [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ]) {
          G.pos.push(gx[i + a], gy[j + b], gz);
          G.nor.push(0, 0, 1);
        }
        G.idx.push(s, s + 1, s + 2, s, s + 2, s + 3);
      }
    return G;
  }
  // what the light depends on, as light-core.js wants it, for the model on show. meshes: all pieces but plants and the ground, in order; plants: those with a rough stand-in
  lightParts(meshes, plants) {
    const M = this.model,
      R = M.rooms.length ? M.rooms.flatMap(r => r.outline) : [[1e9, 1e9]],
      x0 = Math.min(...R.map(p => p[0])) - 0.8,
      x1 = Math.max(...R.map(p => p[0])) + 0.8,
      y0 = Math.min(...R.map(p => p[1])) - 0.8,
      y1 = Math.max(...R.map(p => p[1])) + 0.8,
      house = [x0, x1, y0, y1];
    const parts = meshes.map(m => {
      const p = m.userData.part,
        a = M.materials[p.mat],
        d = p.dyn && this.dyn.get(p.dyn.key);
      let { pos, nor } = p.flat || p;
      if (d?.t) {
        const k = d.t,
          sw = d.d.kind !== 'slide',
          by = (d.d.hub ? d.d.swing : d.d.ang) * k,
          c = Math.cos(by),
          s = Math.sin(by),
          turn = (v, o) => {
            const r = v.slice();
            for (let i = 0; i < v.length; i += 3) {
              const x = v[i] - o[0],
                y = v[i + 1] - o[1];
              r[i] = o[0] + x * c - y * s;
              r[i + 1] = o[1] + x * s + y * c;
            }
            return r;
          };
        if (sw) {
          pos = turn(pos, d.d.piv);
          nor = turn(nor, [0, 0]);
        } else if (d.d.into !== undefined)
          pos = pos.map((v, i) => (i % 3 < 2 ? v : Math.min(v + d.d.lift * k, d.d.into)));
        else if (d.d.lift) {
          const [s, up] = this.rolled(pos, d.d, k);
          pos = pos.map((v, i) => (i % 3 < 2 ? v : v * s + up));
        } else if (this.tips(d.d, pos)) {
          pos = this.tipOver(pos, d.d, k, d.d.at);
          nor = this.tipOver(nor, d.d, k);
        } else {
          pos = pos.map((v, i) => (i % 3 < 2 ? v + d.d.by[i % 3] * k : v));
        }
      }
      {
        const host = this.dyn.get(d?.d.on);
        if (host?.t) {
          const q = host.d.ang * host.t,
            c = Math.cos(q),
            s = Math.sin(q),
            turn = (v, o) => {
              const r = v.slice();
              for (let i = 0; i < v.length; i += 3) {
                const x = v[i] - o[0],
                  y = v[i + 1] - o[1];
                r[i] = o[0] + x * c - y * s;
                r[i + 1] = o[1] + x * s + y * c;
              }
              return r;
            };
          pos = turn(pos, host.d.piv);
          nor = turn(nor, [0, 0]);
        }
      }
      const rgb = a.image
        ? this.average(m.material.map)
        : linear(a.color).map(v => (a.frost ? v * (a.reflect ?? 0.4) : v));
      return {
        key: `${p.kind} ${p.id} ${p.mat} ${p.dyn?.key || ''}${p.dyn?.grip ? ' grip' : ''}`,
        pos,
        nor,
        idx: p.idx,
        weave: p.weave?.length ? p.weave : null,
        rgb,
        glow: a.glow && !a.lamp ? rgb.map(v => v * a.glow) : null,
        glass: a.opacity < 0.5,
        inner: a.inner,
        thin: a.thin,
        pierced: a.pierced,
        frost: a.frost ? a.frost / (a.reflect ?? 0.4) : 0,
        join: p.kind === 'wall' && !p.dyn,
        level: p.kind === 'slab' ? `${a.color} ${!!p.context}` : null,
        far: p.context,
        step: { house, far: !!p.context },
      };
    });
    for (const {
      userData: { part: p },
    } of plants)
      parts.push({
        key: `tree ${p.id}`,
        ...p.proxy,
        rgb: linear(M.materials[p.mat].color).map(v => v * 0.8),
        glow: null,
        step: 50,
        rough: true,
      });
    const G = this.groundData,
      i = G.core;
    parts.push({
      key: 'ground',
      pos: G.pos,
      nor: G.nor,
      idx: G.idx.slice(i, i + 6),
      rgb: linear(M.materials.grass.color),
      step: 6,
    });
    const under = this.underside(M);
    if (under) parts.push(under);
    for (const l of M.lamps)
      l.rgb = linear(M.materials[l.mat].color).map(
        v => v * M.materials[l.mat].glow * (l.share ?? 1),
      );
    const stand = meshes.map(m => this.stood(m)),
      lampH = M.lamps.flatMap(l => [...l.rgb, ...l.at, ...(l.dir || []), ...(l.cone || [])]),
      own = parts.map((p, i) => {
        let h = 7;
        const mix = v => {
            h = Math.imul(h ^ Math.round(v * 1000), 16777619);
          },
          q = meshes[i]?.userData.part,
          a = stand[i] != null ? (q.flat || q).pos : p.pos;
        // what its grids and the rays depend on, for light-patch.js; its color does not count
        p.stand = stand[i] ?? null;
        p.mark = [
          q ? `${q.kind} ${q.id} ${q.dyn?.key || ''}${q.dyn?.grip ? ' grip' : ''}` : p.key,
          hashOf(a),
          hashOf(stand[i] != null ? (q.flat || q).nor : p.nor),
          hashOf(p.idx),
          p.idx.length,
          p.weave ? hashOf(p.weave) : '',
          ...[p.glass, p.inner, p.thin, p.pierced, p.join, p.rough, p.far, p.glow].map(v => +!!v),
          p.frost || 0,
          p.level || '',
          typeof p.step === 'number' ? p.step : '',
        ].join('|');
        for (const c of p.key) mix(c.charCodeAt(0));
        mix(hashOf(a) / 1000);
        p.rgb.forEach(mix);
        (p.glow || []).forEach(mix);
        mix(p.glass ? 1 : 2);
        mix(p.frost || 0);
        return h;
      }),
      h = this.mixed({ own, stand, lampH });
    return {
      parts,
      h,
      // to keep with the light
      kept: {
        h,
        keys: parts.map(p => p.key),
        spots: parts.map(p => [p.pos[0], p.pos[1], p.pos[2]]),
        own,
        lampH,
        stand,
        clear: parts.map(p => (p.glass && !p.inner) || !!p.frost),
      },
    };
  }
  // the same for a model that is not on show, or null when it has a picture that was never on show
  lightAside(model) {
    const A = Object.create(this),
      box = new THREE.Box3(),
      v = new THREE.Vector3(),
      f = Math.fround;
    A.model = model;
    A.dyn = new Map();
    A.mats = new Map();
    const all = model.parts.map(p => {
      const d = p.dyn;
      if (d) {
        if (!A.dyn.has(d.key))
          A.dyn.set(d.key, {
            d,
            m: [],
            t: this.open.get(d.door) ?? d.open,
            l: this.open.get(d.turns) || 0,
          });
      }
      if (!p.context)
        for (let i = 0; i < p.pos.length; i += 3)
          box.expandByPoint(
            p.plant
              ? v.set(p.pos[i], p.pos[i + 2], -p.pos[i + 1])
              : v.set(f(p.pos[i]), f(p.pos[i + 2]), f(-p.pos[i + 1])),
          );
      return { userData: { part: p } };
    });
    for (const m of all) {
      const name = m.userData.part.mat,
        d = model.materials[name];
      if (!d.image || m.userData.part.plant) continue;
      const key = `${readAs(this.house)}${JSON.stringify(d)}`,
        o = this.stock.get(name);
      m.material =
        o?.key === key ? o.o : this.paints.list.find(e => e.name === `${name}|${key}`)?.thing.o;
      if (!m.material) return null;
    }
    A.box = box.isEmpty()
      ? new THREE.Box3(new THREE.Vector3(-10, 0, -10), new THREE.Vector3(10, 10, 10))
      : box;
    A.groundData = A.groundOf();
    return {
      ...A.lightParts(
        all.filter(m => !m.userData.part.plant),
        all.filter(m => m.userData.part.proxy),
      ),
      lamps: model.lamps,
      sky: { dir: this.dir, on: A.lampsOn() },
    };
  }
  // nothing moves, and the light is finished: time for things that may be needed later
  get calm() {
    const L = this.soft;
    return !(
      !L.chip ||
      L.solver !== L.chip ||
      !L.whole ||
      L.owed ||
      L.quiet ||
      L.waiting ||
      this.fade ||
      this.keys.size ||
      !this.baked?.own ||
      this.wantLight !== this.baked.h ||
      [...this.dyn.values()].some(d => d.going)
    );
  }
  // trace the soft light again: after an edit, or when a door has moved
  relight() {
    this.ahead.clear();
    const M = this.model,
      meshes = this.root.children.filter(m => m !== this.ground && !m.userData.part.plant),
      { parts, h, kept } = this.lightParts(
        meshes,
        this.root.children.filter(m => m.userData.part.proxy),
      ),
      { keys, spots, stand } = kept;
    this.beams(M.lamps);
    const on = this.lampsOn();
    this.shine(on);
    this.lightMeshes = meshes;
    this.tex ||= this.gridTexture(new Uint16Array([0x3555, 0x3555, 0x3555, 0x3c00]), 1, 1);
    if (this.baked?.h === h) {
      this.wantLight = h;
      this.placeLight(this.baked.luv);
      if (this.soft.waiting) this.soft.keep();
      this.soft.sun(this.dir, on);
      return;
    } // an edit that changes nothing visible keeps its light
    if (
      this.baked &&
      this.baked.h === this.wantLight &&
      this.soft.whole &&
      !this.soft.waiting &&
      this.soft.now?.done
    )
      this.lights.put({ ...this.baked, sky: this.soft.sky, baked: this.baked, now: this.soft.now });
    const show = b => {
        const old = this.tex;
        this.fade = null;
        this.tex = this.gridTexture(b.img, b.width, b.height);
        this.baked = {
          ...kept,
          luv: b.luv,
          first: b.first || stand,
          uid: b.uid,
        };
        this.placeLight(b.luv);
        old?.dispose();
        this.lit = (this.lit || 0) + 1;
        this.dirty = true;
      },
      bake = ({ dir, on }, quiet) => {
        this.soft.bake(parts, dir, M.lamps, on, show, quiet);
      },
      sky = { dir: this.dir, on },
      again = this.lights.take(h, sky);
    if (again) {
      // shown a moment ago
      const old = this.tex,
        { now, baked } = again;
      this.fade = this.freed = null;
      this.fresh = false;
      this.wantLight = h;
      this.baked = baked;
      this.tex = this.gridTexture(now.img, now.width, now.img.length / 4 / now.width);
      for (const d of this.dyn.values()) if (!d.going) d.lent = false;
      this.placeLight(baked.luv);
      old?.dispose();
      this.lit = (this.lit || 0) + 1;
      this.dirty = true;
      this.soft.restore(now, sky, s => bake(s, true));
      return;
    }
    // only what was nearly black is brightened: doing more than that came out further from the true light
    if (this.freed?.length && this.soft.uncover(this.freed)) this.showLight(this.soft.now.img);
    this.freed = null;
    if (this.fresh || [...meshes, this.ground].some(m => !m.geometry.attributes.uv1))
      this.placeLight(this.borrow(keys, spots, meshes), true);
    this.fresh = false;
    if (this.wantLight === h && this.soft.waiting) return;
    this.wantLight = h;
    bake(sky); // the view goes on with the old light until the grids are laid out
  }
  // another picture of the light, over what shows now: at once, or softly, over some half a second
  showLight(img, soft) {
    const I = this.tex.image,
      doors = [...(this.dyn?.values() || [])];
    if (soft && doors.some(d => d.going)) {
      this.owed = img;
      return;
    } // light for how a door stood before it moved on: what comes after it stops counts
    this.owed = null;
    this.fade = null;
    if (soft && I.data.length === img.length) {
      const from = I.data.slice();
      let ok = true;
      if (doors.some(d => d.lent)) {
        // faces that borrow light go back to their own places, with what they show now
        this.lightMeshes.forEach((m, k) => {
          const uv = m.geometry.attributes.uv1?.array,
            own = this.baked?.luv[k];
          if (uv && own && uv !== own && uv.length === own.length) keepShown(from, I, own, uv);
        });
        ok = this.unlift();
      }
      if (ok) {
        this.fade = { from, to: img, t: 0 };
        I.data = from.slice();
        this.tex.needsUpdate = true;
        this.dirty = true;
        return;
      }
    }
    I.data = img;
    this.unlift();
    this.lit = (this.lit || 0) + 1;
    this.tex.needsUpdate = true;
    this.dirty = true;
  }
  fading(dt) {
    const { from, to } = this.fade,
      t = (this.fade.t += dt / 0.6);
    if (t >= 1) return this.showLight(to);
    const q = t * t * (3 - 2 * t),
      d = this.tex.image.data;
    for (let i = 0; i < d.length; i++) d[i] = from[i] + (to[i] - from[i]) * q;
    /* half floats count up evenly with the logarithm of the light, near enough: even steps for the eye */
    this.tex.needsUpdate = true;
    this.dirty = true;
  }
  // finished light, all of it showing: for pictures and photos
  async settled() {
    await this.soft.settled();
    if (this.fade) this.showLight(this.fade.to);
  }
  // one number for all the light depends on: what every part is, and how far each door stands open
  mixed({ own, stand, lampH }) {
    let h = 7;
    const mix = v => {
      h = Math.imul(h ^ Math.round(v * 1000), 16777619);
    };
    lampH.forEach(mix);
    own.forEach((v, i) => {
      h = Math.imul(h ^ v, 16777619);
      if (stand[i]) mix(stand[i]);
    });
    return h;
  }
  // doors have moved, nothing else: their pieces take their grids along, and only light that passes there is worked out again. `first` = how they stood when the grids were laid out, `stand` = at the last light
  shiftLight() {
    const b = this.baked;
    if (!b?.own || this.wantLight !== b.h || this.soft.waiting) return false;
    const stand = this.lightMeshes.map(m => this.stood(m)),
      moves = this.doorMoves(
        stand,
        stand.flatMap((s, i) => (s === b.stand[i] ? [] : [i])),
      );
    if (!moves) return false;
    if (!moves.length) return true;
    if (!this.soft.move(moves, this.lampsOn())) return false;
    b.stand = stand;
    b.h = this.wantLight = this.mixed(b);
    return true;
  }
  // how to take a door to its other state and back, for ahead.js; null if only a new layout can
  doorAhead(door, goal) {
    const all = [...this.dyn.values()],
      own = all.filter(d => d.d.door === door),
      keys = new Set(own.map(d => d.d.key)),
      which = this.lightMeshes.flatMap((m, i) => {
        const k = m.userData.part.dyn?.key;
        return keys.has(k) || keys.has(this.dyn.get(k)?.d.on) ? [i] : [];
      }),
      stand = () => this.lightMeshes.map(m => this.stood(m)),
      was = own.map(d => d.t),
      open = this.open.get(door),
      back = this.doorMoves(stand(), which);
    own.forEach(d => (d.t = goal));
    this.open.set(door, goal);
    const moves = this.doorMoves(stand(), which),
      on = this.lampsOn();
    own.forEach((d, i) => (d.t = was[i]));
    if (open === undefined) this.open.delete(door);
    else this.open.set(door, open);
    return back?.length && moves ? { moves, back, on } : null;
  }
  doorMoves(stand, which) {
    const b = this.baked,
      list = this.lightMeshes,
      moves = [];
    for (const i of which) {
      if (b.clear[i] && b.first[i]) return null;
      /* laid out with this glass door open: light is aimed at where it stood then */ const { d } =
          this.dyn.get(list[i].userData.part.dyn.key),
        k = stand[i] - b.first[i];
      if (this.tips(d, list[i].userData.part.pos)) return null;
      /* laid out anew */ moves.push({
        part: b.uid?.[i] ?? i,
        stand: stand[i],
        door: d.door,
        ...(d.kind === 'slide'
          ? { by: [d.by[0] * k, d.by[1] * k] }
          : { ang: (d.hub ? d.swing : d.ang) * k, piv: d.piv }),
      });
    }
    return moves;
  }
  // where each corner of each surface sits in the picture of the light; the last one is the ground
  placeLight(luv, lent) {
    this.lightMeshes.forEach((m, k) => {
      const g = m.geometry;
      if (!lent && g.attributes.lent) g.deleteAttribute('lent');
      if (g.attributes.uv1?.array !== luv[k])
        g.setAttribute('uv1', new THREE.BufferAttribute(luv[k], 2));
    });
    const G = this.groundData,
      q = luv.at(-1),
      xs = [q[0], q[2]],
      ys = [q[1], q[5]],
      mid = this.box.getCenter(new THREE.Vector3());
    this.ground.geometry.setAttribute(
      'uv1',
      new THREE.Float32BufferAttribute(
        G.idx.flatMap(v => [
          G.pos[v * 3] < mid.x ? xs[0] : xs[1],
          G.pos[v * 3 + 1] < -mid.z ? ys[0] : ys[1],
        ]),
        2,
      ),
    );
    this.setLightMap(this.tex);
    for (const d of this.dyn.values()) if (d.lent) this.lift(d);
  }
  // until an edit has its own light: what kept its shape keeps its light, and what is new or of another shape takes, corner by corner, the light in the air around it (`lent`), or where that is unknown one spot of the nearest surface
  borrow(keys, spots, meshes) {
    const o = this.baked,
      at = o && new Map(o.keys.map((k, i) => [k, i])),
      end = performance.now() + 150; // what is left over by then takes the one spot
    return keys.map((k, i) => {
      const n = (meshes[i]?.geometry.attributes.position.count ?? 6) * 2,
        out = new Float32Array(n).fill(0.5);
      if (!o) return out;
      const own = meshes[i]?.geometry.attributes.uv1?.array;
      if (own?.length === n) return own;
      /* kept from before the edit, its light too. By name it could get that of another piece: cushions and their piping share one, and went black */ let j =
        at.get(k);
      if (j !== undefined && o.luv[j].length === n) return o.luv[j];
      const p = meshes[i]?.userData.part,
        air = p && this.soft.air;
      if (air && !p.dyn) {
        const c = new Float32Array((n / 2) * 3),
          all = new Map();
        let ok = true;
        for (let q = 0; ok && q < n / 2; q++) {
          const v = p.idx[q] * 3;
          if (q % 64 === 0 && performance.now() > end) ok = false;
          if (!all.has(v)) all.set(v, air.near(p.pos.slice(v, v + 3), p.nor.slice(v, v + 3)));
          const l = all.get(v);
          ok = !!l;
          if (l) for (let e = 0; e < 3; e++) c[q * 3 + e] = Math.max(1e-4, l[e]);
        }
        if (ok) meshes[i].geometry.setAttribute('lent', new THREE.BufferAttribute(c, 3));
      }
      if (j === undefined) {
        let d = 1e9;
        o.spots.forEach((p, q) => {
          const e = Math.hypot(p[0] - spots[i][0], p[1] - spots[i][1], p[2] - spots[i][2]);
          if (e < d && o.luv[q].length) {
            d = e;
            j = q;
          }
        });
      }
      const l = o.luv[j];
      if (l?.length)
        for (let q = 0; q < n; q += 2) {
          out[q] = l[0];
          out[q + 1] = l[1];
        }
      return out;
    });
  }
  gridTexture(img, w, h) {
    const t = new THREE.DataTexture(img, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.channel = 1;
    t.needsUpdate = true;
    return t;
  }
  // spotlights: live lights with shadows, which light plants too. The grids add what bounces off
  beams(lamps) {
    for (const s of this.spots || []) {
      this.scene.remove(s, s.target);
      s.dispose();
    }
    this.spots = [];
    for (const l of lamps)
      if (l.dir) {
        const s = (l.spot = new THREE.SpotLight(
          0xffffff,
          Math.PI * l.r * l.r,
          0,
          Math.acos(l.cone[0]),
          1,
          2,
        ));
        s.color.setRGB(.../** @type {Vec3} */ (l.rgb));
        s.penumbra = 1 - Math.acos(l.cone[1]) / Math.acos(l.cone[0]);
        s.position.copy(T(l.at));
        s.target.position.copy(T(l.at.map((v, i) => v + l.dir[i])));
        s.castShadow = true;
        s.shadow.mapSize.setScalar(1024);
        s.shadow.camera.near = 0.04;
        s.shadow.camera.far = 60;
        // counts in the shadow map's own depth, so what it skips grows with the distance squared: at 10 ft from the lamp 1/4", while -.0001 left out everything within 3", and cups cast the shadow of their rim alone, a ring (user)
        s.shadow.bias = -0.00001;
        // feet; less leaves fine stripes on walls lit at a slant, the more so the wider the beam, as its shadow is coarser
        s.shadow.normalBias = Math.max(0.03, 0.032 * Math.tan(s.angle));
        s.shadow.radius = 2;
        s.visible = false;
        const f = new THREE.SpotLight(0xffffff, s.intensity * 0.14, 6, s.angle, 1, 1.4);
        f.color.copy(s.color);
        f.position.copy(s.position);
        f.target = s.target;
        f.visible = false;
        s.fill = f;
        this.scene.add(s, s.target, f);
        this.spots.push(s, f);
      }
    this.warming = this.warm().catch(e => {
      console.warn('spotlights not made ready beforehand:', e);
      this.warmed = true;
      this.shine();
    }); // f: what bounces around between leaves, which have no grids; it has no shadows and ends after 6 ft
  }
  // Three writes a drawing program for each kind of material and number of lights. Those with the spotlights used to be made at the first dusk, all at once, while the page stood still: slow on Windows. Now the browser makes them in the background, and until they are there the spotlights wait. Once lit, they stay so through an edit
  async warm() {
    const id = (this.warmId = (this.warmId || 0) + 1),
      wait = ms => new Promise(r => setTimeout(r, ms)),
      R = this.R,
      L = this.spots;
    if (this.litHouse !== this.house) this.warmed = false;
    if (!L.length) {
      this.warmed = true;
      return;
    }
    await Promise.all([wait(300), ...this.loading]);
    if (id !== this.warmId) return this.warming;
    const was = L.map(s => s.visible),
      rt = R.getRenderTarget(),
      made = new Set();
    for (const l of this.model.lamps)
      if (l.spot && !l.door) l.spot.visible = l.spot.fill.visible = true;
    try {
      for (const t of [this.meterRT, null]) {
        R.setRenderTarget(t);
        for (const m of R.compile(this.scene, this.cam))
          for (const p of /** @type {any} */ (R.properties.get(m)).programs?.values() || [])
            made.add(p);
      }
    } finally {
      L.forEach((s, i) => (s.visible = was[i]));
      R.setRenderTarget(rt);
    }
    for (const p of made)
      while (!p.isReady()) {
        await wait(50);
        if (id !== this.warmId) return this.warming;
      }
    this.warmed = true;
    this.litHouse = this.house;
    this.shine();
  }
  // how bright each lamp is now: 0 = off, 1 = as in the code, else what the user set with the slider (lights.json). Lamps come on by themselves at dusk, or with their door, until the user switches one
  lampsOn(dir = this.dir) {
    return this.model.lamps.map(l =>
      (this.switched.get(l.id) ??
      (l.door
        ? !!(
            this.open.get(l.door) ??
            [...(this.dyn?.values() || [])].find(d => d.d.door === l.door)?.d.open
          )
        : l.day || dir[2] < 0.05))
        ? this.strength(l)
        : 0,
    );
  } // three numbers for one that is lit: what its red, green and blue are multiplied with
  // what the user set for a lamp: its brightness, and its color temperature if that is another than in the code
  setting(id) {
    const v = this.levels.get(id) ?? 1;
    return typeof v === 'number' ? { level: v } : { level: v.level ?? 1, kelvin: v.kelvin };
  }
  lampColor(l) {
    return new THREE.Color(this.model.materials[l.mat].color).toArray();
  }
  kelvin(id) {
    return kelvinOf(this.lampColor(this.model.lamps.find(l => l.id === id)));
  }
  strength(l) {
    const { level, kelvin } = this.setting(l.id);
    return kelvin ? tint(this.lampColor(l), kelvin).map(v => v * level) : [level, level, level];
  }
  dim(id, to) {
    const { level, kelvin } = { ...this.setting(id), ...to };
    this.levels.set(id, kelvin ? { level, kelvin } : level);
    if (
      !this.model.lamps.find(l => l.id === id)?.door &&
      !this.lampsOn()[this.model.lamps.findIndex(l => l.id === id)]
    )
      this.switched.set(id, true);
    this.shine();
    this.soft.sun(this.dir, this.lampsOn());
  } // the rays stay as they are: it only takes adding up
  shine(on = this.lampsOn()) {
    const beams = !!this.warmed && this.model.lamps.some((l, i) => l.spot && !l.door && on[i]);
    /* all spotlights or none, those that are off at no strength: see `warm`. One with a switch of its own comes and goes by itself: 16 pictures, shadows included, is all a surface can take */ this.model.lamps.forEach(
      (l, i) => {
        const m = this.mats?.get(l.mat);
        const t = on[i] || [0, 0, 0],
          c = this.lampColor(l).map((v, k) => v * t[k]),
          glow = this.model.materials[l.mat].glow;
        if (m) {
          m.emissive.setRGB(...c);
          m.emissiveIntensity = glow;
        }
        const s = l.spot;
        if (s) {
          s.intensity = Math.PI * l.r * l.r * (on[i] ? 1 : 0);
          s.fill.intensity = s.intensity * 0.14;
          if (l.rgb) {
            s.color.setRGB(...l.rgb.map((v, k) => v * t[k]));
            s.fill.color.copy(s.color);
          }
        }
        const seen = l.door ? !!on[i] : beams;
        if (s && s.visible !== seen) {
          s.visible = s.fill.visible = seen;
          this.R.shadowMap.needsUpdate = true;
        }
      },
    );
    for (const p of this.model.paddles || []) {
      const m = p.led && this.mats?.get(p.led);
      if (!m) continue;
      const c = this.model.circuits.find(c =>
        c.at.some(a => a.plate === p.plate && a.place === p.place),
      );
      m.emissive.setRGB(1, 0.97, 0.92);
      m.emissiveIntensity = c?.feeds.some(id =>
        this.model.lamps.some((l, i) => l.id === id && on[i]),
      )
        ? 0.4
        : 0.012;
    }
    /* the light bars on touch dimmers */ this.tip();
    this.dirty = true;
    this.onLamps?.();
  }
  setLightMap(t) {
    for (const [n, m] of this.mats)
      if (
        !(this.model.materials[n].opacity < 0.5) &&
        !this.model.materials[n].leaf &&
        !this.model.materials[n].bark
      ) {
        if (!m.lightMap) m.needsUpdate = true;
        m.lightMap = t;
      }
    const g = this.ground.material;
    if (!g.lightMap) g.needsUpdate = true;
    g.lightMap = t;
  }
  average(map) {
    const i = map?.image;
    if (!i?.width) return [0.4, 0.4, 0.4];
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(i, 0, 0, 1, 1);
    const [r, h, b] = g.getImageData(0, 0, 1, 1).data;
    return linear(`rgb(${r},${h},${b})`);
  }
  expose(/** @type {number[]} */ [e, r, g, b, k]) {
    this.R.toneMappingExposure = e;
    white.value.set(r, g, b);
    for (const [n, m] of this.mats || [])
      if (this.model.materials[n].opacity < 0.5) m.envMapIntensity = k;
  }
  // exposure: set by the time of day (and by day lower outdoors than in), as on a camera left alone, so that a lamp makes a room brighter instead of everything else darker (user). What is in view only nudges it. Indoors, light tinted by wood and walls is partly balanced out too. Returns [exposure, red, green, blue, what glass reflects]: outdoors the sky, indoors only the light of the room, or a shower door would lay a gray haze over the tile behind it
  meter(cam) {
    this.meterShot(cam);
    this.R.readRenderTargetPixels(this.meterRT, 0, 0, 48, 30, this.meterPx);
    return this.meterRead(cam, this.meterPx);
  }
  meterShot(cam) {
    mir.mirrorOn.value = 0;
    const R = this.R,
      k = this.lines.visible;
    this.lines.visible = false;
    R.setRenderTarget(this.meterRT);
    R.render(this.scene, cam);
    R.setRenderTarget(null);
    this.lines.visible = k;
  }
  // the same without waiting for the graphics chip, for the live view: reading at once held up one frame ten times a second, and walking went in waves (user)
  async meterSoon(cam) {
    if (this.metering) return;
    this.metering = true;
    const model = this.model,
      at = cam.clone();
    try {
      this.meterShot(cam);
      const px = new Float32Array(48 * 30 * 4);
      await this.R.readRenderTargetPixelsAsync(this.meterRT, 0, 0, 48, 30, px);
      if (this.model === model && !this.xrayOn)
        this.goal = this.meterRead(at, px, cam !== this.orbit.object);
    } catch {
      /* the chip was taken away: the next one comes with the next picture */
    } finally {
      this.metering = false;
    }
  }
  meterRead(cam, p, walk = cam !== this.orbit.object) {
    let s = 0,
      w = 0;
    const c = [0, 0, 0];
    for (let y = 0; y < 30; y++)
      for (let x = 0; x < 48; x++) {
        const i = (y * 48 + x) * 4,
          l = p[i] * 0.21 + p[i + 1] * 0.72 + p[i + 2] * 0.07,
          q = 1.2 - Math.hypot(x / 24 - 1, y / 15 - 1) * 0.6;
        if (!(l >= 0)) continue;
        s += Math.log(l + 0.002) * q;
        w += q;
        for (let k = 0; k < 3; k++) c[k] += (p[i + k] / (l + 0.02)) * q;
      }
    const inside = walk && this.roomAt(H(cam.position)),
      g = balance(
        c.map(v => Math.max(0.2, v / w)),
        inside ? 0.55 : 0.12,
      );
    const q = clamp((0.05 - (this.dir?.[2] ?? 1)) / 0.2, 0, 1),
      night = q * q * (3 - 2 * q),
      [e0, m0] = inside ? [11, 0.02] : [2, 0.07],
      base = e0 * (17 / e0) ** night,
      mid = m0 * (0.0045 / m0) ** night;
    return [
      base * clamp(Math.exp(s / w) / mid, 0.2, 5) ** -0.12,
      ...g,
      Math.max(1e-4, inside ? Math.min(this.zenith, Math.exp(s / w)) : this.zenith),
    ];
  }
  light(send = true) {
    // solar time; day of the year; site.north = degrees clockwise from the top of the plan to true north
    const s = this.model.site,
      r = Math.PI / 180,
      dec = 23.44 * r * Math.sin((2 * Math.PI * (this.day - 81)) / 365),
      h = (this.hour - 12) * 15 * r,
      la = s.lat * r,
      up = Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(h),
      N = Math.cos(la) * Math.sin(dec) - Math.sin(la) * Math.cos(dec) * Math.cos(h),
      E = -Math.cos(dec) * Math.sin(h),
      a = s.north * r,
      x = E * Math.cos(a) + N * Math.sin(a),
      y = N * Math.cos(a) - E * Math.sin(a);
    const c = this.box.getCenter(new THREE.Vector3()),
      R = this.box.getSize(new THREE.Vector3()).length() / 2 + 4;
    this.sun.position.copy(c).addScaledVector(T([x, y, Math.max(up, 0.02)]).normalize(), 420);
    this.sun.target.position.copy(c);
    Object.assign(this.sun.shadow.camera, {
      left: -R,
      right: R,
      top: R,
      bottom: -R,
      near: 1,
      far: 900,
    });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.dir = [x, y, up];
    const L = daylight(this.dir),
      px = this.skyTex.image.data;
    this.sun.intensity = 1;
    this.sun.color.setRGB(.../** @type {Vec3} */ (L.sun));
    this.sun.shadow.autoUpdate = L.sun[0] > 0 || !this.sun.shadow.map;
    /* black at night, but never taken away: another number of lights means new drawing programs for everything (`warm`) */ for (
      let j = 0;
      j < 24;
      j++
    )
      for (let i = 0; i < 96; i++) {
        const a = ((i + 0.5) / 96) * 2 * Math.PI,
          z = (j / 23) ** 2,
          q = Math.sqrt(1 - z * z);
        px.set(L.sky([Math.cos(a) * q, Math.sin(a) * q, z]), (j * 96 + i) * 4);
      }
    {
      const E = [0, 0, 0],
        n = 48;
      for (let i = 0; i < n; i++) {
        const z = Math.sqrt((i + 0.5) / n),
          a = i * 2.39996,
          q = Math.sqrt(1 - z * z),
          c = L.sky([Math.cos(a) * q, Math.sin(a) * q, z]);
        for (let k = 0; k < 3; k++) E[k] += (c[k] * Math.PI) / n;
      }
      this.plantLight.sky.value.set(.../** @type {Vec3} */ (E));
      this.plantLight.ground.value.set(
        .../** @type {Vec3} */ (
          E.map((v, k) => (v + L.sun[k] * Math.max(0, up)) * [0.13, 0.15, 0.08][k])
        ),
      );
    }
    this.skyTex.needsUpdate = true;
    const S = this.dome.material.uniforms;
    S.sun.value.copy(T(this.dir));
    S.glare.value.set(...L.sun.map(v => v * 8));
    this.zenith = L.sky([0, 0, 1])[1];
    this.shine();
    if (send) {
      this.soft.sun(this.dir, this.lampsOn());
      this.visible();
    }
    this.R.shadowMap.needsUpdate = true;
    this.dirty = true;
  }
  // the finished picture, or a pencil drawing of it (pencil.js)
  paint(cam, pencil = this.pencilOn) {
    mir.mirrorOn.value = 0;
    const floors = pencil ? [] : this.root.children.filter(m => m.material?.userData.polished);
    if (floors.length)
      (this.mirror ||= new Mirror()).draw(
        this.R,
        this.scene,
        cam,
        floors,
        this.lines,
        this.root.children.filter(m => m.userData.part?.kind === 'wall' && !m.material.transparent),
        this.root.children,
      );
    const by = pencil
      ? (this.pencil ||= new Pencil())
      : this.foliageOn
        ? (this.brush ||= new Foliage())
        : null;
    const shade = this.contactOn && !pencil && (this.contact ||= new Contact());
    shade && shade.ready(this.R, this.scene, this.root, cam);
    try {
      if (by)
        by.draw(
          this.R,
          this.scene,
          cam,
          this.lines,
          [...this.mats.values()].filter(o => o.alphaToCoverage),
        );
      else this.R.render(this.scene, cam);
    } finally {
      shade && shade.done();
    }
  }
  setContact(on) {
    this.contactOn = !!on;
    if (!on) this.contact?.free();
    this.dirty = true;
  }
  // paints the plants over a lifelike picture `img`, w x h, that is already on the 2D canvas g; `apart` = not the size and shape of the view. The live view lies hidden under it meanwhile
  paintOver(g, img, cam, w, h, /** @type {any} */ { apart = false, roof } = {}) {
    if (!this.foliageOn) return;
    const R = this.R,
      pr = R.getPixelRatio();
    cam.updateMatrixWorld();
    this.dome.position.copy(cam.position);
    if (roof !== undefined) this.visible(roof, null);
    if (apart) {
      R.setPixelRatio(1);
      R.setSize(w, h, false);
    }
    try {
      (this.brush ||= new Foliage()).over(
        R,
        this.scene,
        cam,
        this.lines,
        [...this.mats.values()].filter(o => o.alphaToCoverage),
        img,
      );
      g.drawImage(R.domElement, 0, 0, w, h);
    } finally {
      if (roof !== undefined) this.visible();
      if (apart) {
        R.setPixelRatio(pr);
        this.resize();
      }
    }
  }
  setFoliage(on) {
    this.foliageOn = !!on;
    for (const m of this.root.children) if (m.userData.full) this.thin(m, this.foliageOn);
    if (!on) this.brush?.dispose();
    this.R.shadowMap.needsUpdate = true;
    this.dirty = true;
  }
  setPencil(on) {
    this.pencilOn = !!on;
    if (!on) this.pencil?.dispose();
    this.dirty = true;
  }
  // the X-ray view (xray.js) in place of the normal one
  setXray(on) {
    on = !!on && !!this.model?.framing.members.length;
    if (on) (this.xray ||= new Xray()).load(this.model);
    if (this.xrayOn !== on) this.sel = [];
    this.xrayOn = on;
    this.outline();
  }
  visible(
    roof = this.mode === 'walk' || this.roof,
    upTo = this.mode === 'walk' ? null : this.upTo,
  ) {
    const z = upTo && this.model.levels.find(l => l.id === upTo)?.z;
    fill.value.set(
      .../** @type {Vec3} */ (
        !roof && this.dir
          ? [1, 0.97, 0.93].map(v => v * daylight(this.dir).sky([0, 0, 1])[1] * 1.7)
          : [0, 0, 0]
      ),
    );
    for (const m of this.root.children) {
      const p = m.userData.part,
        lv = this.model.levels.find(l => l.id === p.level);
      m.userData.stays = (roof || p.layer !== 'roof') && (z == null || !lv || lv.z <= z + 0.01);
      m.visible =
        m.userData.stays &&
        !this.tipped?.has(p.mat) &&
        !(p.kind === 'asset' && this.gone?.has(p.id));
    }
    this.R.shadowMap.needsUpdate = true;
    this.dirty = true;
  }
  // gone: things of the user's that were just taken away. They disappear at once, the model is built without them a little later (building.js)
  vanish(id, yes) {
    (this.gone ||= new Set())[yes ? 'add' : 'delete'](id);
    this.visible();
  }
  outline() {
    this.xray?.outline(this.xrayOn ? this.sel : []);
    for (const l of this.edges.children) l.geometry.dispose();
    this.edges.clear();
    for (const s of this.sel)
      if (s.kind === 'asset') {
        const b = new THREE.Box3();
        for (const m of this.root.children)
          if (m.userData.part.kind === 'asset' && m.userData.part.id === s.id) {
            m.updateMatrixWorld();
            b.expandByObject(m);
          }
        if (!b.isEmpty()) {
          const l = new THREE.Box3Helper(b, 0x1769ff);
          /** @type {THREE.Material} */ (l.material).depthTest = false;
          /** @type {THREE.Material} */ (l.material).transparent = true;
          this.edges.add(l);
        }
      } else
        for (const m of this.root.children) {
          const p = m.userData.part;
          if (p.id !== s.id || p.kind !== s.kind || p.mat !== s.mat) continue;
          const l = new THREE.LineSegments(
            new THREE.EdgesGeometry(m.geometry, 20),
            new THREE.LineBasicMaterial({
              color: 0x1769ff,
              depthTest: false,
              transparent: true,
              opacity: 0.9,
            }),
          );
          l.position.copy(m.position);
          l.rotation.copy(m.rotation);
          this.edges.add(l);
        }
    this.dirty = true;
  }
  select(hit, more) {
    const s =
      hit && hit.part.kind !== 'site'
        ? {
            id: hit.part.id,
            kind: hit.part.kind,
            mat: hit.part.mat,
            src: hit.part.src,
            at: hit.at,
            ...(hit.part.member && { member: hit.part.member }),
          }
        : null;
    const same =
      s &&
      this.sel.findIndex(
        q =>
          q.id === s.id &&
          q.kind === s.kind &&
          q.member === s.member &&
          (s.kind === 'asset' || q.mat === s.mat),
      );
    this.sel = !s
      ? more
        ? this.sel
        : []
      : more
        ? same >= 0
          ? this.sel.filter((_, i) => i !== same)
          : [...this.sel, s]
        : [s];
    this.outline();
    this.onChange();
  }
  // takes the user to what is selected (user): in Walk to a spot a few feet in front of it (front.js), looking at it; in Overview the camera comes near and keeps its direction
  visit() {
    const to = this.sel.length && this.spotBefore();
    if (!to) return;
    if (this.mode !== 'walk') {
      const { target, object: cam } = this.orbit,
        back = cam.position.clone().sub(target),
        far = clamp(
          (to.size * 0.9) / Math.tan((cam.fov * Math.PI) / 360),
          6,
          Math.max(6, back.length()),
        ),
        at = T(to.at);
      this.glide = {
        t: 0,
        target: [target.clone(), at],
        eye: [cam.position.clone(), at.clone().add(back.setLength(far))],
      };
      return;
    }
    const e = [to.eye[0], to.eye[1], to.eye[2] + this.eyeUp - this.duck],
      d = to.at.map((v, i) => v - e[i]),
      turn = Math.atan2(-d[0], d[1]) - this.yaw;
    this.air = this.perch = false;
    this.glide = {
      t: Math.hypot(...to.eye.map((v, i) => v - this.pos[i])) > 40 ? 1 : 0, // not a flight over the whole lot
      pos: [[...this.pos], to.eye],
      yaw: this.yaw,
      pitch: this.pitch,
      dy: Math.atan2(Math.sin(turn), Math.cos(turn)),
      dp: clamp(Math.atan2(d[2], Math.hypot(d[0], d[1])), -1.5, 1.5) - this.pitch,
    };
  }
  // { eye, at, size } for what is selected, or null
  spotBefore() {
    const b = new THREE.Box3(),
      one = this.sel.length === 1 ? this.sel[0] : null,
      mine = p => this.sel.some(s => p.id === s.id && p.kind === s.kind);
    if (!this.xrayOn)
      for (const m of this.root.children)
        if (mine(m.userData.part)) {
          m.updateMatrixWorld();
          b.expandByObject(m);
        }
    if (b.isEmpty()) for (const s of this.sel) if (s.at) b.expandByPoint(T(s.at));
    if (b.isEmpty()) return null;
    let lo = [b.min.x, -b.max.z, b.min.y],
      hi = [b.max.x, -b.min.z, b.max.y];
    const small = () => Math.max(hi[0] - lo[0], hi[1] - lo[1]) <= 12;
    // of a wall, a floor, a roof or something else large one wants the place that was clicked
    if (one?.at && (one.kind === 'wall' || !small())) {
      lo = lo.map((v, i) => Math.max(v, one.at[i] - 2));
      hi = hi.map((v, i) => Math.min(v, one.at[i] + 2));
    }
    const at = lo.map((v, i) => (v + hi[i]) / 2),
      half = lo.map((v, i) => (hi[i] - v) / 2),
      size = Math.hypot(...half),
      room = p => this.roomAt(p)?.id,
      cam = new THREE.PerspectiveCamera(this.cam.fov, this.cam.aspect),
      spots = [];
    for (const { dir, q } of sides(this.model, one, lo, hi, this.pos)) {
      const deep = Math.abs(dir[0]) * half[0] + Math.abs(dir[1]) * half[1],
        across = 2 * (Math.abs(dir[1]) * half[0] + Math.abs(dir[0]) * half[1]),
        d = away(across, 2 * half[2], this.cam.fov, this.cam.aspect);
      for (const k of [1, 0.7, 0.45]) {
        const l = deep + Math.max(2, d * k),
          x = at[0] + dir[0] * l,
          y = at[1] + dir[1] * l,
          z = this.groundAt(x, y, lo[2]),
          [px, py] = this.push(x, y, z);
        if (Math.hypot(px - x, py - y) > 0.4) continue; // no room to stand
        const near = [at[0] + dir[0] * (deep + 0.5), at[1] + dir[1] * (deep + 0.5), z + 1];
        const known = q > 8 && /^(wall|door|window|opening)$/.test(one.kind), // no need to see its very middle: an open door leaves a hole there
          same = room(near) === room([px, py, z + 1]);
        spots.push({
          eye: [px, py, z + EYE],
          known,
          q: q + k / 2 - (same ? 0 : known ? 0.5 : 6),
        });
      }
    }
    spots.sort((a, b) => b.q - a.q);
    // the first from which it can be seen
    for (const s of spots.slice(0, 14)) {
      if (this.xrayOn) break;
      if (s.known) return { eye: s.eye, at, size };
      cam.position.copy(T(s.eye));
      cam.lookAt(T(at));
      cam.updateMatrixWorld();
      // its middle, or a spot above, below or beside that, as of a shelf behind the front of another thing
      for (const [u, v] of [
        [0, 0],
        [0, 0.6],
        [0, -0.6],
        [0.6, 0],
        [-0.6, 0],
      ]) {
        const a = [at[0] + half[0] * u, at[1] + half[1] * u, at[2] + half[2] * v],
          n = T(a).project(cam),
          h = this.pick(n.x, n.y, cam, false) || this.pick(n.x, n.y, cam);
        if (h && mine(h.part)) return { eye: s.eye, at, size };
      }
    }
    if (spots.length) return { eye: spots[0].eye, at, size };
    const l = Math.hypot(half[0], half[1]) + 3,
      a = Math.atan2(this.pos[1] - at[1], this.pos[0] - at[0]),
      p = [at[0] + Math.cos(a) * l, at[1] + Math.sin(a) * l];
    return { eye: [...p, this.groundAt(...p, lo[2]) + EYE], at, size };
  }
  // the floor below a thing, never the top of a table or a bed
  groundAt(x, y, z) {
    const was = this.through;
    this.through = true;
    try {
      return this.floorAt(x, y, z);
    } finally {
      this.through = was;
    }
  }
  gliding(dt) {
    const g = this.glide;
    if (!!g.pos !== (this.mode === 'walk')) return (this.glide = null);
    g.t = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : Math.min(1, g.t + dt / 0.6);
    const k = g.t * g.t * (3 - 2 * g.t);
    if (g.pos) {
      this.pos = g.pos[0].map((v, i) => v + (g.pos[1][i] - v) * k);
      this.yaw = g.yaw + g.dy * k;
      this.pitch = g.pitch + g.dp * k;
      this.aim();
    } else {
      this.orbit.target.lerpVectors(.../** @type {[THREE.Vector3, THREE.Vector3]} */ (g.target), k);
      this.orbit.object.position.lerpVectors(
        .../** @type {[THREE.Vector3, THREE.Vector3]} */ (g.eye),
        k,
      );
      this.orbit.update();
      this.dirty = true;
    }
    if (g.t === 1) {
      this.glide = null;
      this.onChange();
    }
  }
  // for the ruler (measure.js): the eye, the pointer and everything it could catch, in house feet. Doors count where they stand; plants do not
  // only, but: the id of a thing of the user's to look at alone, or to look past
  spot(nx, ny, only = null, but = null) {
    if (!this.model) return null;
    const cam = this.active;
    cam.updateMatrixWorld();
    const e = cam.matrixWorld.elements,
      h = i => [e[i], -e[i + 2], e[i + 1]],
      t = Math.tan((cam.fov * Math.PI) / 360),
      at = p => {
        const o = new Float32Array(p.length);
        for (let i = 0; i < p.length; i += 3) {
          o[i] = p[i];
          o[i + 1] = -p[i + 2];
          o[i + 2] = p[i + 1];
        }
        return o;
      };
    const solid = m => {
      m.updateMatrixWorld();
      const key = m.matrixWorld.elements.map(v => v.toFixed(5)).join(),
        was = this.solids.get(m);
      if (was?.key === key && was.g === m.geometry) return was;
      let g = m.geometry.clone().applyMatrix4(m.matrixWorld);
      if (g.index) g = g.toNonIndexed();
      const P = at(g.attributes.position.array),
        b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
      for (let i = 0; i < P.length; i++) {
        const k = i % 3;
        if (P[i] < b[k]) b[k] = P[i];
        if (P[i] > b[k + 3]) b[k + 3] = P[i];
      }
      const p = m.userData.part;
      let E, C;
      const s = {
        key,
        g: m.geometry,
        P,
        box: b,
        both: m.material.side === THREE.DoubleSide,
        on: p ? `${p.kind} "${p.id}"` : 'the frame',
        edges: () => (E ||= P.length < 2e5 ? edgesOf(P) : []),
        centers: () => (C ||= P.length < 2e5 ? centersOf(P) : []),
      };
      this.solids.set(m, s);
      return s;
    };
    const L = this.xrayOn
      ? this.xray.wood
      : this.root.children.filter(
          m =>
            m.visible &&
            !m.userData.part.plant &&
            m.userData.part.kind !== 'tree' &&
            (!only || isOf(m, only)) &&
            !(but && isOf(m, but)),
        );
    return aim3(
      {
        o: [cam.position.x, -cam.position.z, cam.position.y],
        r: h(0),
        u: h(4),
        f: h(8).map(v => -v),
        x: nx * t * cam.aspect,
        y: ny * t,
        s: (2 * t) / this.canvas.clientHeight,
      },
      L.map(solid),
    );
  }
  pick(nx, ny, cam = this.active, glass = true) {
    if (!this.model) return null;
    const r = new THREE.Raycaster();
    cam.updateMatrixWorld();
    r.setFromCamera(new THREE.Vector2(nx, ny), cam);
    if (this.xrayOn) return this.xray.pick(r);
    const h = r.intersectObjects(
      this.root.children.filter(
        m => m.visible && (glass || !this.model.materials[m.userData.part.mat]?.opacity),
      ),
    )[0];
    return h ? { part: h.object.userData.part, at: H(h.point) } : null;
  }

  // ---- things from the library: a preview that follows the mouse, and where it can stand
  // a spot under the mouse with something flat to stand on. Pointing at a wall gives the floor in front of it; r = how much room the thing needs. Plants and glass are looked through
  standing(nx, ny, r = 0.5, hang = 0, cam = this.active) {
    // hang: it hangs that far down from whatever is above the spot
    const R = new THREE.Raycaster();
    cam.updateMatrixWorld();
    R.setFromCamera(new THREE.Vector2(nx, ny), cam);
    const h = R.intersectObjects(
      this.root.children.filter(
        m =>
          m.visible &&
          !(this.held && isOf(m, this.held)) &&
          !m.userData.part.plant &&
          !(this.model.materials[m.userData.part.mat]?.opacity < 0.5),
      ),
    )[0];
    if (!h) return null;
    let p = H(h.point);
    const n = H(h.face.normal.clone().transformDirection(h.object.matrixWorld));
    if (n[2] < 0.7) {
      const l = Math.hypot(n[0], n[1]) || 1,
        d = n[0] * (cam.position.x - h.point.x) - n[1] * (cam.position.z - h.point.z) < 0 ? -1 : 1;
      p = [p[0] + (n[0] / l) * d * (r + 0.02), p[1] + (n[1] / l) * d * (r + 0.02), p[2]];
      p[2] = this.floorAt(...p);
    }
    if (hang) {
      const up = new THREE.Raycaster(
        T([p[0], p[1], p[2] + 0.2]),
        new THREE.Vector3(0, 1, 0),
        0,
        40,
      );
      up.camera = cam;
      const c = up.intersectObjects(
        this.root.children.filter(m => m.visible && !m.userData.part.plant),
      )[0];
      return c ? [p[0], p[1], p[2] + 0.2 + c.distance - hang] : null;
    }
    return [...this.push(p[0], p[1], p[2], r), p[2]];
  }
  ghost(model, r = 0.5) {
    // null takes it away
    if (this.preview) {
      this.scene.remove(this.preview);
      this.preview.traverse(o => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
      this.preview = null;
      this.dirty = true;
    }
    if (!model) return;
    const g = (this.preview = new THREE.Group()),
      mats = new Map(),
      sky = this.dir ? daylight(this.dir).sky([0, 0, 1])[1] : 1;
    for (const p of model.parts) {
      const m = this.material(mats, p.mat, model, this.house);
      if (p.plant) {
        this.addPlant(p, m, g);
        continue;
      }
      m.emissive.set(m.color);
      m.emissiveIntensity = sky * 0.8;
      g.add(new THREE.Mesh(this.shape(p), m));
    } // no soft light has been worked out for it yet, so it shines a little
    for (const m of g.children) m.castShadow = false;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(r + 0.03, r + 0.11, 48),
      new THREE.MeshBasicMaterial({
        color: 0x1769ff,
        toneMapped: false,
        depthTest: false,
        transparent: true,
        side: THREE.DoubleSide,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    g.add(ring);
    g.visible = false;
    this.scene.add(g);
  }
  ghostAt(p, turn = 0) {
    if (!this.preview) return;
    this.preview.visible = !!p;
    if (p) this.preview.position.copy(T(p));
    this.preview.rotation.y = (turn * Math.PI) / 180;
    this.dirty = true;
  }
  // ---- for the move tool (move.js). held: the id of the thing in the user's hand, which nothing else should run into
  viewKey() {
    const c = this.active;
    c.updateMatrixWorld();
    return c.matrixWorld.elements.map(v => v.toFixed(4)).join() + c.fov;
  }
  ray(nx, ny, cam = this.active) {
    const R = new THREE.Raycaster();
    cam.updateMatrixWorld();
    R.setFromCamera(new THREE.Vector2(nx, ny), cam);
    return { o: H(R.ray.origin), d: H(R.ray.direction) };
  }
  struck(nx, ny, but, cam = this.active) {
    const R = new THREE.Raycaster();
    cam.updateMatrixWorld();
    R.setFromCamera(new THREE.Vector2(nx, ny), cam);
    const h = R.intersectObjects(
      this.root.children.filter(m => m.visible && !isOf(m, but) && !m.userData.part.plant),
    )[0];
    return h
      ? {
          p: H(h.point),
          far: h.distance,
          n: H(h.face.normal.clone().transformDirection(h.object.matrixWorld)),
        }
      : null;
  }
  top(id, z) {
    let h = z;
    for (const p of this.model.parts)
      if (p.kind === 'asset' && p.id === id)
        for (let i = 2; i < p.pos.length; i += 3) h = Math.max(h, p.pos[i]);
    return h;
  }
  reach(id, at) {
    let r = 0.3;
    for (const p of this.model.parts)
      if (p.kind === 'asset' && p.id === id)
        for (let i = 0; i < p.pos.length; i += 3)
          r = Math.max(r, Math.hypot(p.pos[i] - at[0], p.pos[i + 1] - at[1]));
    return r;
  }
  // shows it elsewhere before the model is built again: from = where it was built, to, both [x, y, z]; deg = how far it is turned from there
  carry(id, from, to, deg) {
    const a = (deg * Math.PI) / 180,
      O = T(from).applyAxisAngle(new THREE.Vector3(0, 1, 0), a),
      P = T(to).sub(O);
    for (const m of this.root.children)
      if (isOf(m, id)) {
        m.rotation.y = a;
        m.position.copy(P);
      }
    this.outline();
    clearTimeout(this.carried);
    this.carried = setTimeout(() => {
      this.R.shadowMap.needsUpdate = true;
      this.dirty = true;
    }, 120);
  }

  // ---- moving about
  // the highest floor within a foot's width, so thresholds and small gaps between floors do not swallow anyone
  floorAt(x, y, z) {
    return Math.max(
      ...[
        [0, 0],
        [0.3, 0],
        [-0.3, 0],
        [0, 0.3],
        [0, -0.3],
      ].map(([a, b]) => this.floorUnder(x + a, y + b, z)),
    );
  }
  floorUnder(x, y, z) {
    let best = this.model.site.ground;
    for (const f of this.model.floors)
      if (
        f.z <= z + 1.2 &&
        f.z > best &&
        inPoly(f.P, x, y) &&
        !f.holes.some(
          h =>
            x > Math.min(h[0], h[2]) &&
            x < Math.max(h[0], h[2]) &&
            y > Math.min(h[1], h[3]) &&
            y < Math.max(h[1], h[3]),
        )
      )
        best = f.z;
    for (const s of this.model.ramps)
      if (inPoly(s.P, x, y)) {
        const h =
          s.z0 +
          clamp(((x - s.from[0]) * s.u[0] + (y - s.from[1]) * s.u[1]) / s.L, 0, 1) * (s.z1 - s.z0);
        if (h <= z + (s.ground ? 3 : 1.2) && h > best)
          best = h; /* whoever got below the sidewalk comes up again */
      }
    for (const s of this.firm()) if (s.z1 < z + 1 && s.z1 > best && inPoly(s.P, x, y)) best = s.z1;
    return best;
  } // anything low enough to step over can also be stood on
  // inside the ground or another solid (after a fall, or an edit that put something here): the top of it, to be lifted onto
  buried(x, y, z) {
    const s = this.firm().filter(
      s => s.z0 < z + 2 && s.z1 > z + 2 && s.z1 < z + 8 && inPoly(s.P, x, y),
    );
    return s.length ? Math.max(...s.map(s => s.z1)) : null;
  }
  // one step from a to b: no walking off a drop of more than 3 ft; slide along its edge instead
  step(a, b, z) {
    const ok = p => this.floorAt(...p, z) > z - 3;
    if (this.floorAt(...a, z) <= z - 3) return b;
    return [b, [b[0], a[1]], [a[0], b[1]]].find(ok) || a;
  }
  // door leaves where they stand now; one that is still opening blocks the doorway until it is well out of the way
  leaves() {
    return [...this.dyn.values()]
      .filter(d => d.leaf && !d.d.hub && !d.d.on)
      .map(d => {
        const k = Math.abs(d.t) < 0.6 ? 0 : Math.sign(d.t),
          c = Math.cos(d.d.ang * k),
          s = Math.sin(d.d.ang * k),
          o = d.d.piv;
        return {
          ...d.leaf,
          ...(d.d.lift && { z0: d.leaf.z0 + d.d.lift * d.t }),
          door: d.d.door,
          shut: k === 0,
          P: d.leaf.P.map(p =>
            d.d.kind === 'slide'
              ? [p[0] + d.d.by[0] * k, p[1] + d.d.by[1] * k]
              : [
                  o[0] + (p[0] - o[0]) * c - (p[1] - o[1]) * s,
                  o[1] + (p[0] - o[0]) * s + (p[1] - o[1]) * c,
                ],
          ),
        };
      });
  }
  // the leaves of real doors, not of cupboards, showers and the like
  doorLeaves() {
    const m = this.model;
    if (this.doorsOf !== m) {
      this.doorsOf = m;
      this.doorIds = new Set(m.openings.filter(o => o.kind === 'door').map(o => o.id));
    }
    return this.leaves().filter(l => this.doorIds.has(l.door));
  }
  // what stops people: everything, or nothing at all in ghost mode (user)
  firm() {
    return this.through ? [] : this.model.solids;
  }
  setThrough(on) {
    this.through = on;
    if (on || !this.model) return;
    // whoever stands inside something is moved out beside it, not lifted on top
    for (let i = 0; i < 4; i++)
      [this.pos[0], this.pos[1]] = this.push(this.pos[0], this.pos[1], this.pos[2] - EYE);
    this.aim();
    this.onChange();
  }
  push(x, y, z, r = 0.55) {
    const all = [
      ...this.firm().filter(s => !this.held || s.on !== `asset ${this.held}`),
      ...(this.through ? [] : this.leaves()),
    ];
    for (let it = 0; it < 2; it++)
      for (const s of all) {
        if (s.z1 < z + 1 || s.z0 > z + 5.5) continue;
        let bd = 1e9,
          bx,
          by;
        for (let i = 0; i < s.P.length; i++) {
          const a = s.P[i],
            b = s.P[(i + 1) % s.P.length],
            dx = b[0] - a[0],
            dy = b[1] - a[1],
            t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1),
            px = a[0] + dx * t,
            py = a[1] + dy * t,
            d = Math.hypot(x - px, y - py);
          if (d < bd) {
            bd = d;
            bx = px;
            by = py;
          }
        }
        const inside = inPoly(s.P, x, y);
        if (!inside && bd >= r) continue;
        const k = (inside ? -(r + bd) : r - bd) / (bd || 1e-6);
        x += (x - bx) * k;
        y += (y - by) * k;
      }
    return [x, y];
  }
  roomAt(p) {
    return (
      this.model?.rooms
        .filter(r => r.z <= p[2] + 0.1 && inPoly(r.outline, p[0], p[1]))
        .sort((a, b) => b.z - a.z)[0] || null
    );
  }
  aim() {
    const p = this.pos;
    this.cam.position.copy(
      T([p[0], p[1], p[2] - EYE + Math.max(0.4, EYE + this.eyeUp - this.duck)]),
    ); // eyeUp (not lift, which is what opens doors): the photobook's height slider; it too moves only the view
    // crouching lowers only the view: the body goes on walking and bumping into things at full height
    this.cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    this.dirty = true;
  }
  place(eye, target) {
    this.glide = null;
    this.air = this.perch = false;
    this.duck = 0;
    this.pos = [...eye];
    const d = T(target).sub(T(eye));
    this.yaw = Math.atan2(-d.x, -d.z);
    this.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
    this.aim();
    this.onChange();
  }
  frame() {
    const c = this.box.getCenter(new THREE.Vector3()),
      s = this.box.getSize(new THREE.Vector3()).length(),
      o = this.orbit;
    o.target.copy(c);
    o.object.position
      .copy(c)
      .add(
        new THREE.Vector3(0.35, 0.85, 0.75)
          .normalize()
          .multiplyScalar(
            (s * 1.45 * Math.tan((20 * Math.PI) / 180)) / Math.tan((o.object.fov * Math.PI) / 360),
          ),
      );
    o.update();
  }
  // how wide the view is, in degrees from top to bottom, one for Walk and one for Overview. Overview moves nearer or farther with it, so the house keeps its size and only the perspective changes
  setFov(mode, deg) {
    const c = mode === 'walk' ? this.cam : this.orbit.object,
      t = f => Math.tan((f * Math.PI) / 360);
    if (!(deg >= 10 && deg <= 110) || c.fov === deg) return;
    if (mode !== 'walk')
      c.position
        .sub(this.orbit.target)
        .multiplyScalar(t(c.fov) / t(deg))
        .add(this.orbit.target);
    c.fov = deg;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    this.dirty = true;
    this.onChange();
  }
  setMode(m) {
    this.mode = m;
    this.orbit.enabled = m === 'overview';
    if (this.model) this.visible();
    this.dirty = true;
    this.onChange();
  }
  // paddles that tip are in the model twice, on and off: `tipped` = the materials of those that do not show now
  tip() {
    const both = new Set(),
      out = new Set();
    for (const p of this.model.paddles || [])
      if (p.rock) {
        const c = this.model.circuits.find(c =>
          c.at.some(a => a.plate === p.plate && a.place === p.place),
        );
        p.rock.forEach(m => both.add(m));
        out.add(p.rock[c && this.circuitOn(c) ? 1 : 0]);
      }
    this.tipped = out;
    for (const m of this.root.children) {
      const n = m.userData.part?.mat;
      if (!both.has(n)) continue;
      const v =
        (m.userData.stays ?? true) &&
        !out.has(n) &&
        !(m.userData.part.kind === 'asset' && this.gone?.has(m.userData.part.id));
      if (m.visible !== v) {
        m.visible = v;
        this.R.shadowMap.needsUpdate = true;
      }
    }
  }
  circuitOn(c) {
    return c.feeds.some(id =>
      this.model.lamps.some(l => l.id === id) ? this.isLit(id) : this.switched.get(id),
    );
  } // a fan has no lamp: only its switch is remembered
  isLit(id) {
    const on = this.lampsOn();
    return this.model.lamps.some((l, i) => l.id === id && on[i]);
  }
  switchLamp(id) {
    this.switched.set(id, !this.isLit(id));
    this.shine();
    this.soft.sun(this.dir, this.lampsOn());
  }
  // a circuit goes on or off as one, like a real pair of 3-way switches: off when any of it is lit
  flipCircuit(c) {
    const on = !this.circuitOn(c);
    for (const id of c.feeds) this.switched.set(id, on);
    this.shine();
    this.soft.sun(this.dir, this.lampsOn());
    return on;
  }
  // the switch on a plate under the mouse
  paddleAt(nx, ny) {
    if (this.mode !== 'walk' || !this.model?.paddles?.length) return null;
    const cam = this.active,
      R = new THREE.Raycaster();
    cam.updateMatrixWorld();
    R.setFromCamera(new THREE.Vector2(nx, ny), cam);
    if (!this.model.paddles.some(p => R.ray.distanceToPoint(T(p.at)) < 0.2)) return null;
    /* looked at first, since pick goes through the whole house */ const c = this.pick(nx, ny);
    if (c?.part.kind !== 'asset' || Math.hypot(...c.at.map((v, i) => v - this.pos[i])) > 16)
      return null;
    const far = p => Math.hypot(...p.at.map((v, i) => v - c.at[i])),
      p = this.model.paddles.filter(p => p.plate === c.part.id).sort((a, b) => far(a) - far(b))[0];
    return p && far(p) < 0.16 ? { paddle: p } : null;
  }
  // the wiring over the view: colored lines through walls and all, a square at each switch, a ball at each light. null takes it away
  showWires(list) {
    for (const m of this.wires.children) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.wires.clear();
    this.dirty = true;
    if (!list) return;
    const add = (g, color, p) => {
      const m = new THREE.Mesh(
        g,
        new THREE.MeshBasicMaterial({
          color,
          depthTest: false,
          transparent: true,
          toneMapped: false,
        }),
      );
      m.renderOrder = 9;
      if (p) m.position.copy(T(p));
      this.wires.add(m);
    };
    for (const { color, switches, lights, line } of list) {
      for (let i = 1; i < line.length; i++) {
        const a = T(line[i - 1]),
          b = T(line[i]),
          d = a.distanceTo(b);
        if (d < 0.01) continue;
        const m = a.clone().lerp(b, 0.5);
        m.y -= Math.min(0.5, d * 0.06);
        add(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, m, b), 16, 0.014, 6), color);
      }
      for (const p of switches) add(new THREE.BoxGeometry(0.1, 0.1, 0.1), color, p);
      for (const p of lights) add(new THREE.SphereGeometry(0.09, 16, 12), color, p);
    }
  }
  // about how many lumens the lamps of an object give, before any shade: [all together, how many separate lights]. Worked out from size and strength of what glows (a stretched ball, or a lens with its cone); LUMENS is set so that a room as light as the evening's exposure expects (`mid` in `meter`) is as light as a real living room, some 13 cd/m2. Daylight is drawn weaker than that against the lamps, so do not compare the two
  lumens(id) {
    const own = this.model.lamps.filter(l => l.id === id),
      { level } = this.setting(id),
      p = 1.6075;
    return [
      level *
        own.reduce((s, { r, h, mat, share, dir, cone }) => {
          const m = this.model.materials[mat],
            rgb = linear(m.color).map(
              v => v * m.glow * (share ?? 1),
            ) /* not l.rgb: a new lamp only gets that once its light is traced */,
            lum = rgb[0] * 0.21 + rgb[1] * 0.72 + rgb[2] * 0.07;
          if (!dir)
            return (
              s +
              Math.PI *
                lum *
                4 *
                Math.PI *
                ((r ** (2 * p) + 2 * (r * h) ** p) / 3) ** (1 / p) *
                LUMENS
            );
          const [c0, c1] = cone;
          let f = 1 - c1;
          f += (c1 - c0) / 2;
          return s + 2 * Math.PI * f * Math.PI * r * r * lum * LUMENS;
        }, 0),
      own.some(l => l.part) ? 1 : own.length,
    ];
  }
  // the handle, knob or lock under the mouse, with some slack around small ones. A door without any is taken hold of anywhere
  handle(nx, ny, px = 9) {
    return this.xrayOn
      ? null
      : this.gripAt(nx, ny, px) || this.knobAt(nx, ny, px) || this.paddleAt(nx, ny);
  }
  knobAt(nx, ny, px) {
    if (!this.model || this.mode !== 'walk' || !this.knobs?.size) return null;
    const cam = this.active,
      R = new THREE.Raycaster();
    cam.updateMatrixWorld();
    R.setFromCamera(new THREE.Vector2(nx, ny), cam);
    const per = (2 * Math.tan((cam.fov * Math.PI) / 360)) / this.canvas.clientHeight;
    for (const [sets, l] of this.knobs) {
      const B = new THREE.Box3();
      for (const m of l) if (m.visible) B.union(m.geometry.boundingBox);
      if (B.isEmpty()) continue;
      const far = B.getCenter(new THREE.Vector3()).distanceTo(cam.position);
      if (far > 16) continue;
      const q = R.ray.intersectBox(B.expandByScalar(far * per * px), new THREE.Vector3());
      if (!q) continue;
      const c = this.pick(nx, ny);
      if (
        !c ||
        c.part.sets === sets ||
        T(c.at).distanceTo(cam.position) > q.distanceTo(R.ray.origin) - 0.05
      )
        return { sets };
    }
    return null;
  }
  gripAt(nx, ny, px) {
    if (!this.model || this.mode !== 'walk') return null;
    const cam = this.active,
      R = new THREE.Raycaster(),
      V = new THREE.Vector3(),
      B = new THREE.Box3(),
      M = new THREE.Matrix4(),
      ray = new THREE.Ray(),
      near = [];
    cam.updateMatrixWorld();
    R.setFromCamera(new THREE.Vector2(nx, ny), cam);
    const per = (2 * Math.tan((cam.fov * Math.PI) / 360)) / this.canvas.clientHeight;
    for (const m of this.grips) {
      if (!m.visible) continue;
      B.copy(m.geometry.boundingBox);
      const mid = B.getCenter(V).applyMatrix4(m.matrixWorld),
        far = mid.distanceTo(cam.position);
      if (far > REACH) continue;
      const off = R.ray.distanceToPoint(mid);
      if (!m.userData.whole) B.expandByScalar(far * per * px);
      ray.copy(R.ray).applyMatrix4(M.copy(m.matrixWorld).invert());
      if (B.containsPoint(ray.origin)) continue;
      const q = ray.intersectBox(B, new THREE.Vector3());
      if (q) near.push({ m, off, t: q.distanceTo(ray.origin) });
    }
    if (!near.length) return null;
    const c = this.pick(nx, ny),
      t = c ? T(c.at).distanceTo(cam.position) : 1e9,
      own = c?.part.dyn;
    if (t > REACH && !near.some(n => !n.m.userData.whole)) return null;
    const hit =
      near.find(n => n.m.userData.part === c?.part) ||
      near
        .filter(
          n =>
            !n.m.userData.whole &&
            n.t < REACH &&
            (n.t < t + 0.02 || own?.door === n.m.userData.part.dyn.door),
        )
        .sort((a, b) => a.off - b.off)[0];
    return hit ? hit.m.userData.part.dyn : null;
  }
  // moves what handle() found: opens or closes, turns a lock, or swings a cover aside
  operate(h) {
    if (h.hub) {
      this.open.set(h.turns, this.open.get(h.turns) ? 0 : 1);
      return;
    }
    const id = h.door,
      now = [...this.dyn.values()].filter(d => d.d.door === id),
      k = now.find(d => d.d.at),
      shut = !(this.open.get(id) ?? now[0]?.d.open),
      locked = k && this.open.get(k.d.turns);
    if (h.turns) {
      if (!shut || k?.t) return 'Close the door before locking it.';
      this.open.set(h.turns, locked ? 0 : 1);
      return locked ? 'Unlocked' : 'Locked';
    }
    if (locked) return 'It is locked. Click the small round lock below the pull.';
    if (now.length) {
      const { both: n, piv, open } = now[0].d;
      this.open.set(
        id,
        (this.open.get(id) ?? open)
          ? 0
          : n && (this.pos[0] - piv[0]) * n[0] + (this.pos[1] - piv[1]) * n[1] > 0
            ? -1
            : 1,
      );
      const own = this.model.lamps.filter(l => l.door === id);
      if (own.length) {
        for (const l of own) this.switched.delete(l.id);
        this.shine();
      }
    }
  }
  // a door that starts to move shows faces that were shut in, the leaf's own and what stands behind it, and those are black until new light is there. Meanwhile they borrow light: the leaf from its other side, the rest a dimmer one
  lift(d) {
    const img = this.tex?.image,
      D = img?.data;
    if (!D || !this.baked) return;
    const half = h => {
      const e = (h >> 10) & 31,
        f = h & 1023;
      return e ? 2 ** (e - 15) * (1 + f / 1024) : f / 2 ** 24;
    };
    const faces = m => {
      // the pieces of a mesh that hang together, with a spot in the picture of the light and how bright it is there
      const a = m.geometry.attributes.uv1,
        p = m.userData.part;
      if (!a || this.model.materials[p.mat].opacity < 0.5) return [];
      const up = Int32Array.from({ length: p.pos.length / 3 }, (_, i) => i),
        top = i => {
          while (up[i] !== i) i = up[i] = up[up[i]];
          return i;
        };
      for (let i = 0; i < p.idx.length; i += 3)
        for (const j of [1, 2]) up[top(p.idx[i + j])] = top(p.idx[i]);
      const all = new Map();
      for (let i = 0; i < a.count; i++) {
        const t = top(p.idx[i]),
          f = all.get(t) || all.set(t, { m, v: [], x0: 9, x1: -9, y0: 9, y1: -9 }).get(t),
          x = a.getX(i),
          y = a.getY(i);
        f.v.push(i);
        f.x0 = Math.min(f.x0, x);
        f.x1 = Math.max(f.x1, x);
        f.y0 = Math.min(f.y0, y);
        f.y1 = Math.max(f.y1, y);
      } // the mesh has every triangle's corners to itself: corner i is p.idx[i]
      for (const f of all.values()) {
        f.flat = f.v.length <= 6;
        if (f.flat) {
          f.x = (f.x0 + f.x1) / 2;
          f.y = (f.y0 + f.y1) / 2;
        } else {
          const i = f.v[f.v.length >> 1];
          f.x = a.getX(i);
          f.y =
            a.getY(
              i,
            ); /* a rounded piece has several grids: the middle between them is somewhere else */
        }
        const o =
          (clamp((f.y * img.height) | 0, 0, img.height - 1) * img.width +
            clamp((f.x * img.width) | 0, 0, img.width - 1)) *
          4;
        f.l = half(D[o]) * 0.21 + half(D[o + 1]) * 0.72 + half(D[o + 2]) * 0.07;
        if (p.weave?.length) {
          const l = [];
          for (let q = 0; q < f.v.length; q += Math.max(1, f.v.length >> 5))
            l.push(
              half(
                D[
                  (clamp((a.getY(f.v[q]) * img.height) | 0, 0, img.height - 1) * img.width +
                    clamp((a.getX(f.v[q]) * img.width) | 0, 0, img.width - 1)) *
                    4 +
                    1
                ],
              ),
            );
          f.l = l.sort((a, b) => a - b)[l.length >> 1];
        } /* cloth and other curved sheets: what most of it has */
      }
      return [...all.values()];
    };
    const give = (dark, { x, y }) => {
        for (const m of new Set(dark.map(f => f.m))) {
          const c = m.geometry.attributes.uv1.array.slice();
          for (const f of dark)
            if (f.m === m)
              for (const i of f.v) {
                c[i * 2] = x;
                c[i * 2 + 1] = y;
              }
          m.geometry.setAttribute('uv1', new THREE.BufferAttribute(c, 2));
        }
      },
      near = (l, to) =>
        l.reduce((a, b) => (Math.abs(Math.log(a.l / to)) < Math.abs(Math.log(b.l / to)) ? a : b));
    const own = d.m.flatMap(faces),
      leaf = own.filter(f => !f.m.userData.part.dyn.grip && f.flat),
      most = Math.max(0, ...leaf.map(f => f.l)),
      lit = leaf.filter(f => f.l > most * 0.12);
    if (!(most > 0)) return;
    const mid = Math.exp(lit.reduce((s, f) => s + Math.log(f.l), 0) / lit.length);
    give(
      own.filter(f => !(f.l > most * 0.12)),
      near(lit, mid),
    );
    const box = new THREE.Box3();
    for (const m of d.m) box.union(m.geometry.boundingBox);
    box.expandByScalar(2.2);
    const by = this.root.children
        .filter(
          m =>
            m !== this.ground &&
            !m.userData.part.dyn &&
            !m.userData.part.plant &&
            m.geometry.boundingBox?.intersectsBox(box),
        )
        .flatMap(faces),
      V = new THREE.Vector3(),
      opens = Math.abs(this.open.get(d.d.door) ?? d.d.open) > Math.abs(d.t),
      all = f => {
        for (let i = 1; i < 6; i++)
          for (let j = 1; j < 6; j++) {
            const o =
              (clamp(((f.y0 + ((f.y1 - f.y0) * i) / 6) * img.height) | 0, 0, img.height - 1) *
                img.width +
                clamp(((f.x0 + ((f.x1 - f.x0) * j) / 6) * img.width) | 0, 0, img.width - 1)) *
              4;
            if (half(D[o + 1]) > mid * 0.06) return false;
          }
        return true;
      } /* dark all over, not only in its middle, as a wall behind a cabinet is */,
      shut = !opens
        ? []
        : by.filter(
            f =>
              f.l < mid * 0.06 &&
              all(f) &&
              box.containsPoint(V.fromBufferAttribute(f.m.geometry.attributes.position, f.v[0])),
          );
    give(shut, near([...lit, ...by.filter(f => f.l > mid * 0.1 && f.flat)], mid * 0.35));
  }
  // the new light has come: every surface back to its own
  unlift() {
    const l = [...(this.dyn?.values() || [])];
    if (
      !this.baked ||
      this.wantLight !== this.baked.h ||
      this.soft.waiting ||
      !l.some(d => d.lent) ||
      l.some(d => d.going)
    )
      return !l.some(d => d.lent);
    for (const d of l) d.lent = false;
    this.placeLight(this.baked.luv);
    return true;
  }
  // the nearest surface straight above (1) or below (-1) the eye, trees aside: ceilings to bump into, and roofs to stand on that are not floors
  plumb(dir, far) {
    const r = new THREE.Raycaster(T(this.pos), new THREE.Vector3(0, dir, 0), 0, far);
    this.cam.updateMatrixWorld();
    r.camera = this.cam;
    return (
      r.intersectObjects(
        this.root.children.filter(
          m => m.visible && !m.userData.part.plant && m.userData.part.kind !== 'tree',
        ),
      )[0]?.distance ?? null
    );
  }
  tick(t) {
    const dt = Math.min(0.05, (t - this.last) / 1000);
    this.last = t;
    if (!this.model || this.canvas.hidden) return;
    for (const d of this.dyn.values())
      if (d.d.turns) {
        const g = this.open.get(d.d.turns) || 0;
        if (d.l !== g) {
          d.l = Math.abs(g - d.l) < dt * 4 ? g : d.l + Math.sign(g - d.l) * dt * 4;
          this.poseDoor(d);
          this.dirty = true;
        }
      }
    for (const d of this.dyn.values()) {
      const g = this.open.get(d.d.door) ?? d.d.open;
      if (d.t !== g) {
        if (!d.going) {
          // its light is known: room and door change along. Else what was shut in borrows some until the new light is there
          const known = this.ahead.begin(d.d.door, g);
          d.going = true;
          if (!known) {
            d.lent = true;
            this.lift(d);
          }
        }
        d.t = Math.abs(g - d.t) < dt * 1.8 ? g : d.t + Math.sign(g - d.t) * dt * 1.8;
        this.poseDoor(d);
        if (d.t === g) {
          d.going = false;
          if (this.sel.length) this.outline();
          this.moved = true;
        }
        this.dirty = true;
      }
    }
    if (
      this.moved &&
      [...this.dyn.values()].every(d => d.t === (this.open.get(d.d.door) ?? d.d.open))
    ) {
      this.moved = false;
      const known = this.ahead.end(),
        quick = this.shiftLight(),
        owed = this.owed;
      this.owed = null;
      if (!quick) this.relight();
      else if (owed && this.soft.whole && !this.soft.waiting) this.showLight(owed, true);
      /* nothing newer comes */ else if (known) this.showLight(known, true);
    } else this.ahead.step();
    this.ahead.tick(t);
    if (this.fade) this.fading(dt);
    if (this.soft.owed && t - this.soft.since > 5000 && !this.keys.size) this.soft.pay();
    if (this.glide) this.gliding(dt);
    if (this.led) this.led(dt); /* a guest's view, moved by the host's (share.js) */
    else if (this.mode === 'walk' && !this.glide) {
      const K = this.keys,
        on = (...keys) => Number(keys.some(k => K.has(k))),
        f = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'),
        r = on('KeyD') - on('KeyA'),
        q = on('ArrowLeft') - on('ArrowRight');
      if (q) {
        this.yaw += q * dt * 1.6;
        this.aim();
        this.onChange();
      }
      const low = K.has('Crouch') ? DUCK : 0;
      if (this.duck !== low) {
        this.duck =
          Math.abs(low - this.duck) < 0.02
            ? low
            : this.duck + (low - this.duck) * Math.min(1, dt * 12);
        this.aim();
        this.onChange();
      }
      const up = this.buried(this.pos[0], this.pos[1], this.pos[2] - EYE);
      if (up !== null) {
        this.pos[2] = up + EYE;
        this.aim();
        this.onChange();
      }
      const z = this.pos[2] - EYE,
        rise = K.has('Space');
      let F = this.floorAt(this.pos[0], this.pos[1], z);
      if (this.through && !this.air && !rise && F < z - 3) F = z; // a ghost that leaves the house through a wall stays at that height, so it can also come back in
      if (rise) this.air = true;
      if (this.air || this.perch) {
        const d = this.plumb(-1, EYE + 2),
          top = d === null ? -1e9 : this.pos[2] - d,
          was = this.perch;
        this.perch = !this.through && top > F + 0.02 && top < z + 1.2;
        if (this.perch) F = top;
        if (was && z - F > 1.2) this.air = true;
      } // perch: standing on something that is not a floor, such as a roof
      // frames come at uneven times, but are shown evenly: each step takes the average of the last ones, and what that leaves over little by little
      if (f || r) {
        const even = this.pace ? this.pace.even + (dt - this.pace.even) * 0.12 : dt,
          owed = (this.pace?.owed || 0) + dt - even,
          go = even + owed * 0.1;
        this.pace = { even, owed: owed * 0.9 };
        const v =
            ((K.has('ShiftLeft') || K.has('ShiftRight') ? 11 : low ? 2.5 : 5.5) * go) /
            Math.hypot(f, r),
          sx = -Math.sin(this.yaw) * f + Math.cos(this.yaw) * r,
          sy = Math.cos(this.yaw) * f + Math.sin(this.yaw) * r;
        let to = this.pos.slice(0, 2);
        for (let i = 0, n = Math.ceil(v / 0.2); i < n; i++)
          to = this.push(to[0] + (sx * v) / n, to[1] + (sy * v) / n, z);
        /* in short steps: running in one long step went through walls */ const [x, y] =
          this.air || this.perch || this.through ? to : this.step(this.pos.slice(0, 2), to, z);
        this.pos[0] = x;
        this.pos[1] = y;
        this.aim();
        this.onChange();
      } else this.pace = null;
      if (rise) {
        const go = LIFT * dt,
          d = this.through ? null : this.plumb(1, go + 0.5);
        this.pos[2] += d === null ? go : clamp(d - 0.5, 0, go);
        this.aim();
        this.onChange();
      } else if (this.air && z - F > LIFT * dt) {
        this.pos[2] -= LIFT * dt;
        this.aim();
        this.onChange();
      } else if (((this.air = false), Math.abs(F - z) > 0.003)) {
        this.pos[2] += (F - z) * Math.min(1, dt * 12);
        this.aim();
        this.onChange();
      }
    }
    if (this.covered) {
      if (this.dirty) {
        this.dirty = false;
        this.active.updateMatrixWorld();
        this.ondraw?.();
      }
      return;
    } // a photo is on top
    if (this.xrayOn) this.goal = null;
    else if (this.dirty && t - this.meterAt > 200) {
      this.meterAt = t;
      this.meterSoon(this.active);
    }
    if (this.goal && this.expo && this.goal.some((v, i) => Math.abs(v / this.expo[i] - 1) > 0.01)) {
      this.expo = this.expo.map((v, i) => v * (this.goal[i] / v) ** (1 - Math.exp(-dt * 4)));
      this.dirty = true;
    }
    if (this.dirty) this.draw();
    else if (this.mode === 'walk' && this.warmed && !this.fade && !this.pencilOn && !this.keys.size)
      this.reflect(dt, t);
  }
  // what metal mirrors (gleam.js), a little per frame while nothing moves. Waits until the light has come to rest
  reflect(dt, t) {
    const key = this.gleamKey();
    if (this.gleamWas !== key) {
      this.gleamWas = key;
      this.gleamAt = t;
    }
    if (t - this.gleamAt < 300) return;
    mir.mirrorOn.value = 0;
    this.gleam ||= new Gleam(this.R);
    this.gleam.house(this.model);
    const fresh = this.gleam.step(this.scene, this.root, this.dome, key, this.roomAt(this.pos)?.id);
    if (this.gleam.ease(dt) || fresh) this.dirty = true;
  }
  gleamKey() {
    return [
      this.house,
      this.built,
      this.lit,
      this.dir,
      this.lampsOn().join(),
      [...this.dyn.values()].map(d => +d.t.toFixed(2)),
    ].join('|');
  }
  resize() {
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.R.setSize(w, h, false);
    for (const c of [this.cam, this.orbit.object]) {
      c.aspect = w / h;
      c.updateProjectionMatrix();
    }
    this.dirty = true;
  }
  draw(cam = this.active) {
    this.dirty = false;
    if (this.xrayOn) {
      this.R.render(this.xray.scene, cam);
      this.ondraw?.();
      return;
    }
    this.expo ||= this.meter(cam);
    this.expose(this.expo);
    this.onlevel?.(this.expo[0]);
    this.dome.position.copy(cam.position);
    const t = performance.now();
    this.paint(cam);
    if (this.timed) {
      this.timed = false;
      if (this.soft.how.edit) this.soft.how.edit.draw = performance.now() - t;
    }
    if (this.cast) {
      for (const o of this.cast) o.dispose();
      this.cast = null;
    }
    this.ondraw?.();
  }
  depth(p, cam = this.active) {
    return T(p).sub(cam.position).dot(cam.getWorldDirection(new THREE.Vector3()));
  }
  inAir(nx, ny, d, cam = this.active) {
    const v = new THREE.Vector3(nx, ny, 0.5).unproject(cam).sub(cam.position);
    return H(
      v.multiplyScalar(d / v.dot(cam.getWorldDirection(new THREE.Vector3()))).add(cam.position),
    );
  } // the spot at that depth where there is nothing to hit, such as the sky
  project(p, cam = this.active) {
    const v = T(p).project(cam);
    return v.z > 1 || v.z < -1 ? null : [(v.x + 1) / 2, (1 - v.y) / 2];
  }
  // a picture from any camera, leaving the user's view as it was
  // a camera where the user's is, for a picture of another shape: the largest part of that shape in the middle of what they see, as the photobook's frame marks it
  framed(aspect) {
    const a = this.active,
      c = a.clone();
    c.fov =
      aspect > a.aspect
        ? (Math.atan((Math.tan((a.fov * Math.PI) / 360) * a.aspect) / aspect) * 360) / Math.PI
        : a.fov;
    c.aspect = aspect;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    return c;
  }
  // the view as it is now, for the photobook: twice as fine as `width` x `height`, so lines keep the weight they have on the screen. Without the selection's outline; the wiring stays when it is on
  async still(width, height) {
    const cam = this.framed(width / height);
    /* as it was when the button was pressed, even when the light still has to finish */ await Promise.all(
      [...this.loading, this.settled(), this.warming],
    );
    const R = this.R,
      pr = R.getPixelRatio(),
      lines = this.lines.visible;
    try {
      this.edges.visible = false;
      R.setPixelRatio(2);
      R.setSize(width, height, false);
      if (this.xrayOn) R.render(this.xray.scene, cam);
      else {
        this.dome.position.copy(cam.position);
        this.expose((this.expo ||= this.meter(cam)));
        this.paint(cam);
      }
      return this.canvas.toDataURL('image/jpeg', 0.95);
    } finally {
      this.edges.visible = true;
      this.lines.visible = lines;
      R.setPixelRatio(pr);
      this.resize();
      if (!this.canvas.hidden) this.draw();
    }
  }
  async shot(/** @type {any} */ { foliage, ...o }) {
    const was = !!this.foliageOn;
    if (foliage === undefined || foliage === was) return this.picture(o);
    this.setFoliage(foliage);
    try {
      return await this.picture(o);
    } finally {
      this.setFoliage(was);
    }
  }
  async picture({
    eye,
    target,
    fov = 65,
    hour,
    roof = true,
    width = 1280,
    height = 800,
    xray = this.xrayOn,
    pencil = this.pencilOn,
  }) {
    if (xray) {
      const was = this.xrayOn,
        cam = new THREE.PerspectiveCamera(fov, width / height, 0.1, 2000),
        pr = this.R.getPixelRatio();
      cam.position.copy(T(eye));
      cam.lookAt(T(target));
      cam.updateMatrixWorld();
      this.setXray(true);
      if (!this.xrayOn) throw new Error('This house has no framing yet (`frame` in the kit).');
      this.R.setPixelRatio(1);
      this.R.setSize(width, height, false);
      this.R.render(this.xray.scene, cam);
      const url = this.canvas.toDataURL('image/jpeg', 0.9),
        c = this.pick(0, 0, cam);
      if (!was) this.setXray(false);
      this.R.setPixelRatio(pr);
      this.resize();
      if (!this.canvas.hidden) this.draw();
      return { url, center: c };
    }
    await Promise.all([...this.loading, this.settled(), this.warming]);
    const cam = new THREE.PerspectiveCamera(fov, width / height, 0.1, 2000);
    cam.position.copy(T(eye));
    cam.lookAt(T(target));
    cam.updateMatrixWorld();
    const h0 = this.hour,
      pr = this.R.getPixelRatio();
    let other = null;
    if (hour !== undefined && hour !== h0) {
      this.hour = hour;
      this.light(false);
      const d = this.dir;
      this.hour = h0;
      this.light(false);
      const img = await this.soft.once(d, this.lampsOn(d));
      this.hour = hour;
      this.light(false);
      if (img) {
        const { width, height } = this.tex.image;
        if (img.length === width * height * 4) {
          other = this.gridTexture(img, width, height);
          this.setLightMap(other);
        }
      }
    }
    this.visible(roof, null);
    this.lines.visible = false;
    this.R.setPixelRatio(1);
    this.R.setSize(width, height, false);
    this.dome.position.copy(cam.position);
    const near =
      this.warmed && !pencil && roof !== false && this.mode === 'walk' && this.roomAt(eye)?.id;
    if (near) {
      mir.mirrorOn.value = 0;
      this.gleam ||= new Gleam(this.R);
      this.gleam.house(this.model);
      this.gleam.now(this.scene, this.root, this.dome, this.gleamKey(), near);
      this.dome.position.copy(cam.position);
    }
    this.expose(this.meter(cam));
    this.paint(cam, pencil);
    const url = this.canvas.toDataURL('image/jpeg', 0.88),
      c = this.pick(0, 0, cam);
    this.lines.visible = !this.clean;
    this.hour = h0;
    if (hour !== undefined && hour !== h0) this.light(false);
    if (other) {
      this.setLightMap(this.tex);
      other.dispose();
    }
    this.visible();
    this.R.setPixelRatio(pr);
    this.resize();
    if (!this.canvas.hidden) this.draw();
    return { url, center: c };
  }
  // a good place to look at something from: tries a ring of spots and keeps the clearest
  viewOf(name) {
    const M = this.model,
      [k, ...rest] = name.split(' '),
      match = M.parts.filter(p => p.id === name),
      ps = match.length ? match : M.parts.filter(p => p.kind === k && p.id === rest.join(' '));
    if (!ps.length)
      throw new Error(
        `Nothing is called "${name}". Names: ${[...new Set(M.parts.map(p => `${p.kind} ${p.id}`))].slice(0, 80).join(', ')}`,
      );
    const kind = ps[0].kind,
      id = ps[0].id,
      lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (const p of ps.filter(p => p.kind === kind))
      for (let i = 0; i < p.pos.length; i++) {
        lo[i % 3] = Math.min(lo[i % 3], p.pos[i]);
        hi[i % 3] = Math.max(hi[i % 3], p.pos[i]);
      }
    const c = lo.map((v, i) => (v + hi[i]) / 2),
      size = Math.hypot(...lo.map((v, i) => hi[i] - v));
    let best = null;
    const keep = this.root.children.map(m => m.visible);
    this.root.children.forEach(m => (m.visible = true));
    for (const s of [1, 0.7, 0.45])
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2,
          d = clamp(size * 1.1, 4, 60) * s,
          x = c[0] + Math.cos(a) * d,
          y = c[1] + Math.sin(a) * d,
          lv = M.levels.filter(l => l.z <= c[2] + 0.5).pop() || M.levels[0],
          fz = this.floorAt(x, y, lv ? lv.z : 0),
          e = [x, y, fz + EYE];
        if (M.solids.some(q => q.z1 > e[2] && q.z0 < e[2] && inPoly(q.P, x, y))) continue;
        const cam = new THREE.PerspectiveCamera(65, 1.6);
        cam.position.copy(T(e));
        cam.lookAt(T(c));
        let see = 0;
        for (const [u, v] of [
          [0, 0],
          [0.2, 0],
          [-0.2, 0],
          [0, 0.2],
          [0, -0.2],
        ]) {
          const h = this.pick(u, v, cam, false);
          if (h?.part.id === id && h.part.kind === kind) see++;
        }
        const q = see * 10 + s * 3 + (this.roomAt(e) ? 2 : 0);
        if (see && (!best || q > best.q)) best = { q, eye: e, target: c };
      }
    this.root.children.forEach((m, i) => (m.visible = keep[i]));
    if (best) return best;
    const d = Math.max(8, size * 1.2);
    return { eye: [c[0] + d * 0.6, c[1] - d * 0.8, hi[2] + d * 0.5], target: c };
  }
  viewIn(name) {
    const r = this.model.rooms.find(r => r.id === name || r.name === name);
    if (!r)
      throw new Error(
        `No room is called "${name}". Rooms: ${this.model.rooms.map(r => r.id).join(', ')}`,
      );
    const xs = r.outline.map(p => p[0]),
      ys = r.outline.map(p => p[1]),
      z = r.z + EYE,
      B = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    let best = null; // stand near a corner and look along the longest clear line
    for (const x of [B[0] + 1.6, B[2] - 1.6])
      for (const y of [B[1] + 1.6, B[3] - 1.6]) {
        const [px, py] = this.push(x, y, r.z);
        if (!inPoly(r.outline, px, py)) continue;
        const t = [B[0] + B[2] - px, B[1] + B[3] - py],
          d = Math.hypot(t[0] - px, t[1] - py);
        if (!best || d > best.d) best = { d, eye: [px, py, z], target: [...t, z - 1.2] };
      }
    const c = [(B[0] + B[2]) / 2, (B[1] + B[3]) / 2];
    return best || { eye: [...c, z], target: [c[0], c[1] + 5, z - 0.5] };
  }
}
