// The 3D view: sun, sky and exposure
import * as THREE from 'three';
import { mir } from './mirror.js';
import { daylight } from './light-core.js';
import { T, H, clamp } from './space.js';
import { white, WB, balance } from './shading.js';

export const sky = /** @satisfies {ThisType<import('./scene.js').Scene>} */ ({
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
  },
  expose(/** @type {number[]} */ [e, r, g, b, k]) {
    this.R.toneMappingExposure = e;
    white.value.set(r, g, b);
    for (const [n, m] of this.mats || [])
      if (this.model.materials[n].opacity < 0.5) m.envMapIntensity = k;
  },
  // exposure: set by the time of day (and by day lower outdoors than in), as on a camera left alone, so that a lamp makes a room brighter instead of everything else darker (user). What is in view only nudges it. Indoors, light tinted by wood and walls is partly balanced out too. Returns [exposure, red, green, blue, what glass reflects]: outdoors the sky, indoors only the light of the room, or a shower door would lay a gray haze over the tile behind it
  meter(cam) {
    this.meterShot(cam);
    this.R.readRenderTargetPixels(this.meterRT, 0, 0, 48, 30, this.meterPx);
    return this.meterRead(cam, this.meterPx);
  },
  meterShot(cam) {
    mir.mirrorOn.value = 0;
    const R = this.R,
      k = this.lines.visible;
    this.lines.visible = false;
    R.setRenderTarget(this.meterRT);
    R.render(this.scene, cam);
    R.setRenderTarget(null);
    this.lines.visible = k;
  },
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
  },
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
  },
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
  },
});
