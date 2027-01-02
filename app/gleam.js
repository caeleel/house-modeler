// What metal reflects in the live view (user: a steel stool looked like clay). Each room is photographed all around from one spot in its middle, blurred in steps as rough metal needs it, and metal in that room mirrors this picture. As the picture is from one spot only, the direction is corrected as if the room were a plain box, so that windows and lamps stand where they should. Everything else keeps the plain sky of `env` in scene-sky.js, dimmed to the light around it.
// Pictures are taken anew when the light or the house has changed, one side of one room per frame and only while nothing moves, or walking would stutter. Until then the old ones stay.
import * as THREE from 'three';
const ROOMS = 12, // layers; in a house with more rooms the smallest go without
  SIZE = 128, // pixels along a side of the cube
  W = 3 * Math.max(SIZE, 112),
  H = 4 * SIZE,
  SOFT = 12, // frames over which a newer picture takes the place of the old one
  EYE = 4.6; // feet over the floor
const vecs = () => Array.from({ length: ROOMS }, () => new THREE.Vector3());
export const gleam = {
  gleamMap: { value: null },
  gleamLo: { value: vecs() },
  gleamHi: { value: vecs() },
  gleamAt: { value: vecs() },
  gleamOn: { value: new Array(ROOMS).fill(0) },
};
// three's own reading of such a blurred picture (PMREM), from one layer of many
const read = THREE.ShaderChunk.cube_uv_reflection_fragment
  .replace('#ifdef ENVMAP_TYPE_CUBE_UV', '')
  .replace(/#endif\s*$/, '')
  .replace(/\b(getFace|getUV|bilinearCubeUV|roughnessToMip|textureCubeUV)\b/g, 'gleam_$1')
  .replace(/sampler2D envMap, /g, '')
  .replace(/gleam_(bilinearCubeUV|textureCubeUV)\( envMap, /g, 'gleam_$1( ')
  .replace(
    /#ifdef texture2DGradEXT[\s\S]*?#endif/,
    'return texture(gleamMap, vec3(uv, gleamLayer)).rgb;',
  )
  .replace(/CUBEUV_MAX_MIP/g, `${Math.log2(SIZE).toFixed(1)}`)
  .replace(/CUBEUV_TEXEL_WIDTH/g, `${1 / W}`)
  .replace(/CUBEUV_TEXEL_HEIGHT/g, `${1 / H}`);
export const shines = m => (m.metal ?? 0) >= 0.3 && !m.matte && !m.opacity && !m.ghost;
export const gleaming = {
  head: `uniform highp sampler2DArray gleamMap; uniform vec3 gleamLo[${ROOMS}], gleamHi[${ROOMS}], gleamAt[${ROOMS}]; uniform float gleamOn[${ROOMS}]; float gleamLayer = 0.;
${read}
vec3 gleamWay(vec3 p, vec3 d, vec3 lo, vec3 hi, vec3 at) { d += vec3(1e-5); vec3 t = max((lo - p) / d, (hi - p) / d); return p + d * min(t.x, min(t.y, t.z)) - at; }
// rgb: what is mirrored, a: how much of it counts. E = the soft light at this spot: under a table or in a corner, where less comes in than the picture of the room tells, the metal is darker too
vec4 gleamed(vec3 v, vec3 n, float rough, vec3 E) {
  mat3 V = mat3(viewMatrix); vec3 p = cameraPosition - vViewPosition * V;
  for (int i = 0; i < ${ROOMS}; i++) { vec3 lo = gleamLo[i], hi = gleamHi[i];
    if (gleamOn[i] <= 0. || any(lessThan(p, lo - .1)) || any(greaterThan(p, hi + .1))) continue;
    gleamLayer = float(i); p = clamp(p, lo + .02, hi - .02);
    vec3 r = normalize(mix(reflect(-v, n), n, rough * rough)) * V, c = gleam_textureCubeUV(gleamWay(p, r, lo, hi, gleamAt[i]), rough).rgb;
    if (E.g >= 0.) { const vec3 L = vec3(.21, .72, .07); float most = dot(gleam_textureCubeUV(n * V, 1.).rgb, L) * PI; c *= clamp(sqrt(dot(E, L) / max(most, 1e-5)), .25, 1.); }
    return vec4(c, gleamOn[i]); }
  return vec4(0.); }
`,
  // `env` as a formula instead of a picture: a surface can take 16 pictures at most, shadows included, so this one makes way for the room's
  code: `
  {
    #ifdef USE_LIGHTMAP
    vec3 E = lightMapIrradiance; float soft = dot(E, vec3(.106));
    #else
    vec3 E = vec3(-1.); float soft = 1.;
    #endif
    vec3 up = normalize(mix(reflect(-geometryViewDir, geometryNormal), geometryNormal, material.roughness * material.roughness)) * mat3(viewMatrix);
    float w = .05 + material.roughness, sky = mix(.75 + .1 * min(up.y, 0.), 1.5 - .6 * max(up.y, 0.), smoothstep(-w, w, up.y));
    vec4 room = gleamed(geometryViewDir, geometryNormal, material.roughness, E);
    radiance += mix(vec3(sky * soft), room.rgb, room.a);
  }
`,
};
const T = (x, y, z) => new THREE.Vector3(x, z, -y),
  inside = (P, x, y) => {
    let c = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++)
      if (
        P[i][1] > y !== P[j][1] > y &&
        x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]
      )
        c = !c;
    return c;
  },
  away = (P, x, y) =>
    Math.min(
      ...P.map((a, i) => {
        const b = P[(i + 1) % P.length],
          dx = b[0] - a[0],
          dy = b[1] - a[1],
          t = Math.max(
            0,
            Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)),
          );
        return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
      }),
    );
// rooms as boxes, each with a free spot near its middle: [smallest first, as a niche may lie within the box of a larger room]
export function boxes(model) {
  return model.rooms
    .map(({ id, outline: P, z }) => {
      const x = P.map(p => p[0]),
        y = P.map(p => p[1]),
        [x0, x1, y0, y1] = [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)],
        solid = (model.solids || []).filter(s => s.z0 < z + EYE + 0.5 && s.z1 > z + EYE - 0.5);
      let best = null,
        most = -1e9;
      for (let i = 1; i < 12; i++)
        for (let j = 1; j < 12; j++) {
          const a = x0 + ((x1 - x0) * i) / 12,
            b = y0 + ((y1 - y0) * j) / 12;
          if (!inside(P, a, b) || solid.some(s => inside(s.P, a, b))) continue;
          const free = Math.min(3, away(P, a, b), ...solid.map(s => away(s.P, a, b))),
            off = Math.hypot(a - (x0 + x1) / 2, b - (y0 + y1) / 2);
          if (free - off * 0.15 > most) {
            most = free - off * 0.15;
            best = [a, b];
          }
        }
      return (
        best && { id, x0, x1, y0, y1, z, at: T(...best, z + EYE), size: (x1 - x0) * (y1 - y0) }
      );
    })
    .filter(Boolean)
    .sort((a, b) => b.size - a.size)
    .slice(0, ROOMS)
    .reverse();
}
export class Gleam {
  constructor(R) {
    this.R = R;
    this.cube = new THREE.WebGLCubeRenderTarget(SIZE, { type: THREE.HalfFloatType });
    this.eyes = new THREE.CubeCamera(0.1, 2000, this.cube);
    this.eyes.coordinateSystem = R.coordinateSystem;
    this.eyes.updateCoordinateSystem();
    this.pm = new THREE.PMREMGenerator(R);
    this.all = new THREE.WebGLArrayRenderTarget(W, H, ROOMS, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
      depthBuffer: false,
    });
    gleam.gleamMap.value = this.all.texture;
    this.copy = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        blending: THREE.NormalBlending,
        toneMapped: false,
        transparent: true,
        uniforms: { t: { value: null }, k: { value: 1 } },
        vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
        fragmentShader:
          'uniform sampler2D t; uniform float k; void main() { gl_FragColor = vec4(texelFetch(t, ivec2(gl_FragCoord.xy), 0).rgb, k); }',
      }),
    );
    this.copy.frustumCulled = false;
    this.sheet = new THREE.Scene().add(this.copy);
    this.rooms = [];
  }
  // another house, or its rooms have changed
  house(model) {
    if (this.model === model) return;
    this.model = model;
    const now = boxes(model),
      name = r => `${r.id} ${[r.x0, r.x1, r.y0, r.y1, r.z]}`,
      same =
        now.length === this.rooms.length && now.every((r, i) => name(r) === name(this.rooms[i]));
    if (same)
      now.forEach((r, i) => {
        // something now stands where the picture was taken from
        if (this.rooms[i].at.distanceTo(r.at) < 0.01) return;
        this.rooms[i] = r;
        gleam.gleamOn.value[i] = 0;
      });
    else {
      this.rooms = now;
      gleam.gleamOn.value.fill(0);
    }
    this.job = null;
  }
  // one step of work: a side of the picture of a room, or at last its blurring. key = all that the light depends on; near = the room one is in. Answers whether something new is to be seen
  step(scene, root, dome, key, near) {
    if (this.job && this.job.key !== key) this.job = null;
    if (!this.job) {
      const i = [this.rooms.findIndex(r => r.id === near), ...this.rooms.keys()].find(
        i => this.rooms[i] && this.rooms[i].key !== key,
      );
      if (i === undefined) return false;
      this.job = { i, key, side: 0 };
    }
    const { R, job } = this,
      r = this.rooms[job.i],
      was = R.getRenderTarget();
    if (job.side < 6) {
      const at = r.at,
        hidden = scene.children.filter(o => o !== root && o !== dome && !o.isLight && o.visible),
        hot = new Map();
      if (!job.side) job.top = this.ceiling(root, at);
      for (const o of hidden) o.visible = false;
      scene.traverse(o => {
        const m = o.material;
        if (m?.emissiveIntensity > 40) hot.set(m, m.emissiveIntensity);
      });
      for (const m of hot.keys()) m.emissiveIntensity = 40; // or a tiny bulb leaves squares on the metal
      try {
        this.eyes.position.copy(at);
        this.eyes.updateMatrixWorld();
        dome?.position.copy(at);
        R.setRenderTarget(this.cube, job.side);
        R.render(scene, this.eyes.children[job.side]);
      } finally {
        for (const [m, v] of hot) m.emissiveIntensity = v;
        for (const o of hidden) o.visible = true;
        R.setRenderTarget(was);
      }
      job.side++;
      return false;
    }
    const U = this.copy.material.uniforms,
      clear = R.autoClear,
      n = r.key ? SOFT : 1;
    try {
      if (job.side === 6) {
        this.blurred = this.pm.fromCubemap(this.cube.texture, this.blurred || null);
        U.t.value = this.blurred.texture;
      }
      U.k.value = 1 / (n + 6 - job.side); // in even steps, each over what is there already
      R.autoClear = false;
      R.setRenderTarget(this.all, job.i);
      R.render(this.sheet, this.eyes.children[0]);
    } finally {
      R.autoClear = clear;
      R.setRenderTarget(was);
    }
    if (++job.side < 6 + n) return true;
    gleam.gleamLo.value[job.i].set(r.x0, r.z, -r.y1);
    gleam.gleamHi.value[job.i].set(r.x1, job.top, -r.y0);
    gleam.gleamAt.value[job.i].copy(r.at);
    r.key = key;
    this.job = null;
    return true;
  }
  // the room one is in, all at once: for a picture that is asked for
  now(scene, root, dome, key, near) {
    const i = this.rooms.findIndex(r => r.id === near);
    if (i < 0) return;
    this.job = null;
    while (this.rooms[i].key !== key) this.step(scene, root, dome, key, near);
    gleam.gleamOn.value[i] = 1;
  }
  ceiling(root, at) {
    const ray = new THREE.Raycaster(at, new THREE.Vector3(0, 1, 0), 0, 30),
      hit = ray.intersectObjects(
        root.children.filter(m => m.visible && !m.userData.part?.plant),
        false,
      )[0];
    return at.y + (hit?.distance ?? 5);
  }
  // new rooms come in softly
  ease(dt) {
    let more = false;
    this.rooms.forEach((r, i) => {
      const on = gleam.gleamOn.value;
      if (!r.key || on[i] >= 1) return;
      on[i] = Math.min(1, on[i] + dt / 0.5);
      more = true;
    });
    return more;
  }
}
