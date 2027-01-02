// Contact shadows: a soft darkening where things meet or stand on one another, as under a bowl on a table (user: things seemed to float). The soft light cannot show those, as its nodes stand 5" and more apart.
// Worked out from what is on the screen: before the picture, the depth of the house is drawn by itself, each pixel looks around itself for what rises in front of it within REACH, and the picture is darkened by that.
// Kept short and light, so that rooms do not get dirty corners: the larger shades are in the soft light already. Plants cover what is behind them, but are not shaded themselves. Off in the pencil view.
import * as THREE from 'three';
const REACH = 0.5, // feet
  DARK = 3.4,
  FAR = [24, 40]; // feet from the eye between which they fade away: farther off they are a pixel wide
const V =
    'varying vec2 p; void main() { p = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }',
  HEAD = `uniform sampler2D depth; uniform mat4 back; varying vec2 p;
    vec3 at(vec2 q) { vec4 h = back * vec4(vec3(q, texture2D(depth, q).r) * 2. - 1., 1.); return h.xyz / h.w; }`;
export class Contact {
  /** @type {any} */
  a;
  /** @type {any} */
  b;
  /** @type {any} */
  whole;
  /** @type {any} */
  rest;
  constructor() {
    this.u = {
      depth: { value: null },
      kind: { value: null }, // which way the surface looks, and in the alpha 1 = to be shaded, 0 = plants and the sky
      back: { value: new THREE.Matrix4() },
      lens: { value: new THREE.Vector2() },
      px: { value: new THREE.Vector2() }, // one pixel of the whole picture
      shade: { value: null },
      half: { value: new THREE.Vector2() }, // the size of the shade, half as fine
    };
    const pass = (code, more) =>
      new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        blending: THREE.NoBlending,
        toneMapped: false,
        uniforms: this.u,
        vertexShader: V,
        fragmentShader: HEAD + code,
        ...more,
      });
    // the turn of the rays differs in every block of 4 x 4 pixels in the same way, and the blur goes over just such a block: no noise, and nothing that swims as one moves
    this.look = pass(`uniform sampler2D kind; uniform vec2 lens, px;
      void main() {
        vec3 P = at(p); float far = -P.z; gl_FragColor = vec4(1., far, 0., 1.);
        vec4 face = texture2D(kind, p); if (face.a < .5 || far > ${FAR[1].toFixed(1)}) return;
        vec3 N = normalize(face.xyz * 2. - 1.);
        vec2 R = min(${REACH.toFixed(2)} * .5 * lens / far, vec2(.3)); // on the picture
        if (R.y < px.y * 2.) return;
        vec2 c = mod(floor(gl_FragCoord.xy), 4.); float turn = (mod(c.x * 5. + c.y * 11. + c.x * c.y * 3., 16.) + .5) / 16., sum = 0.;
        for (int i = 0; i < 16; i++) {
          float k = (float(i) + .5 + .5 * (turn - .5)) / 16., a = 6.2832 * (float(i) * .618 + turn);
          vec2 q = p + R * k * vec2(cos(a), sin(a)); if (q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1.) continue;
          vec3 v = at(q) - P; float vv = dot(v, v), f = max(0., 1. - vv / ${(REACH * REACH).toFixed(4)});
          sum += f * max(0., (dot(v, N) - .006 - .0015 * far) / sqrt(vv + 1e-5)); // what lies nearly flat, such as joints, casts none
        }
        gl_FragColor.r = 1. - ${DARK.toFixed(2)} * sum / 16. * (1. - smoothstep(${FAR.map(v => v.toFixed(1)).join()}, far));
      }`);
    this.blur = pass(`uniform sampler2D shade; uniform vec2 half_;
      void main() {
        vec2 c = texture2D(shade, p).rg; float s = 0., all = 0.;
        for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) { vec2 o = texture2D(shade, p + vec2(x, y) / half_).rg; float w = max(1e-4, 1. - abs(o.g - c.g) / (.02 * c.g + .05)); s += w * o.r; all += w; }
        gl_FragColor = vec4(s / all, c.g, 0., 1.);
      }`);
    // over the picture, as fine as that is: of the four nearest spots of the shade those count that lie as deep as the pixel, so it keeps to the edges. The picture is already as bright as the screen shows it, hence the power
    this.lay = pass(
      `uniform sampler2D shade, kind; uniform vec2 half_;
      void main() {
        if (texture2D(kind, p).a < .5) discard;
        float far = -at(p).z, s = 0., all = 0.; vec2 g = p * half_ - .5, i = floor(g), f = g - i;
        for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) { vec2 o = texture2D(shade, (i + vec2(x, y) + .5) / half_).rg, b = mix(1. - f, f, vec2(x, y)); float w = (b.x * b.y + .01) * max(1e-4, 1. - abs(o.g - far) / (.02 * far + .05)); s += w * o.r; all += w; }
        gl_FragColor = vec4(vec3(pow(clamp(s / all, .25, 1.), .4545)), 1.);
      }`,
      {
        blending: THREE.CustomBlending,
        blendSrc: THREE.ZeroFactor,
        blendDst: THREE.SrcColorFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
        transparent: true,
      },
    );
    this.u.half_ = this.u.half;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.over = new THREE.Mesh(this.quad.geometry, this.lay);
    this.over.frustumCulled = this.over.visible = false;
    this.over.renderOrder = 1e9;
    this.over.raycast = () => {};
    this.sheet = new THREE.Scene();
    this.sheet.add(this.quad);
    this.cam = new THREE.Camera();
    // taken from the surface itself: from the depth, which is rounded, flat walls got stripes
    this.solid = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false });
    this.solid.onBeforeCompile = o => {
      o.vertexShader =
        'varying vec3 vAt;\n' +
        o.vertexShader.replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nvAt = mvPosition.xyz;',
        );
      o.fragmentShader =
        'varying vec3 vAt;\n' +
        o.fragmentShader.replace(
          '#include <dithering_fragment>',
          `vec3 n = normalize(cross(dFdx(vAt), dFdy(vAt))); if (dot(n, vAt) > 0.) n = -n;
          gl_FragColor = vec4(n * .5 + .5, 1.);`,
        );
    };
    this.solid.customProgramCacheKey = () => 'contact';
    this.leaves = new Map(); // by picture
    this.size = new THREE.Vector2();
  }
  leaf(m) {
    const k = m.map || null;
    if (!this.leaves.has(k))
      this.leaves.set(
        k,
        Object.assign(
          new THREE.MeshBasicMaterial({
            map: k,
            alphaTest: k ? 0.5 : 0,
            side: THREE.DoubleSide,
            toneMapped: false,
          }),
          {
            onBeforeCompile: o => {
              o.fragmentShader = o.fragmentShader.replace(
                '#include <dithering_fragment>',
                'gl_FragColor = vec4(0.);',
              );
            },
            customProgramCacheKey: () => 'contact leaf',
          },
        ),
      );
    return this.leaves.get(k);
  }
  target(R) {
    const { x, y } = R.getDrawingBufferSize(this.size);
    if (this.rt?.width === x && this.rt.height === y) return;
    this.dispose();
    this.rt = new THREE.WebGLRenderTarget(x, y, {
      depthTexture: new THREE.DepthTexture(x, y),
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });
    const half = [Math.ceil(x / 2), Math.ceil(y / 2)];
    [this.a, this.b] = [0, 1].map(
      () =>
        new THREE.WebGLRenderTarget(.../** @type {Vec2} */ (half), {
          type: THREE.HalfFloatType,
          format: THREE.RGBAFormat,
          depthBuffer: false,
          minFilter: THREE.NearestFilter,
          magFilter: THREE.NearestFilter,
        }),
    );
    this.u.half.value.set(.../** @type {Vec2} */ (half));
    this.u.px.value.set(1 / x, 1 / y);
  }
  // everything that stands still as one piece: hundreds of drawing commands on top of those of the picture made walking uneven (user). Made anew when something is added, hidden, moved or taken away
  gather(list) {
    const was = this.still || [];
    if (list.length === was.length && list.every((m, i) => m.geometry === was[i])) return;
    this.still = list.map(m => m.geometry);
    this.whole?.geometry.dispose();
    const size = g => (g.index || g.attributes.position).count,
      all = new Float32Array(this.still.reduce((n, g) => n + size(g), 0) * 3);
    let at = 0;
    for (const g of this.still) {
      const p = g.attributes.position.array;
      if (!g.index) {
        all.set(p, at);
        at += p.length;
      } else for (const i of g.index.array) for (let k = 0; k < 3; k++) all[at++] = p[i * 3 + k];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      'position',
      new THREE.BufferAttribute(all, 3).onUpload(function () {
        this.array = new Float32Array(0); // the graphics chip has it now
      }),
    );
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); // or three.js measures the emptied list
    this.whole ||= new THREE.Mesh(g, this.solid);
    this.whole.geometry = g;
    this.whole.frustumCulled = false;
    this.rest ||= new THREE.Scene().add(this.whole);
  }
  // before the picture is drawn; root: the group with all parts of the house. It leaves a sheet in the scene that the picture draws last, over all else: laid on afterwards, the chip had to put the whole picture away and fetch it again. Call `done` after the picture
  ready(R, scene, root, cam) {
    this.target(R);
    const was = R.getRenderTarget(),
      clear = R.autoClear,
      shadows = R.shadowMap.needsUpdate,
      back = scene.background,
      color = R.getClearColor(new THREE.Color()),
      alpha = R.getClearAlpha(),
      eye = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld),
      put = [],
      still = [],
      hidden = [],
      hide = o => {
        if (!o.visible) return;
        o.visible = false;
        hidden.push(o);
      };
    for (const o of scene.children) if (o !== root && !o.isLight) hide(o);
    for (const m of root.children) {
      if (!m.visible) continue;
      const o = m.material,
        part = m.userData.part,
        b = m.geometry?.boundingBox;
      if (!m.isMesh || o.transparent || o.opacity < 1) hide(m);
      else if (
        !part?.plant &&
        !part?.dyn &&
        !m.position.lengthSq() &&
        m.quaternion.w === 1 &&
        m.scale.y === 1
      ) {
        still.push(m);
        hide(m);
      } else if (b && !part?.dyn && b.distanceToPoint(eye) > FAR[1] + 5) hide(m);
      else {
        put.push([m, o]);
        m.material = part?.plant ? this.leaf(o) : this.solid;
      }
    }
    const go = (m, to) => {
      this.quad.material = m;
      R.setRenderTarget(to);
      R.render(this.sheet, this.cam);
    };
    const u = this.u,
      e = cam.projectionMatrix.elements;
    try {
      this.gather(still);
      R.shadowMap.needsUpdate = false; // or the shadows would be drawn now, with most of the house hidden
      scene.background = null;
      R.setRenderTarget(this.rt);
      R.setClearColor(0, 0);
      R.autoClear = true;
      R.render(scene, cam);
      R.autoClear = false;
      R.render(this.rest, cam);
      u.depth.value = this.rt.depthTexture;
      u.kind.value = this.rt.texture;
      u.back.value.copy(cam.projectionMatrix).invert();
      u.lens.value.set(e[0], e[5]);
      u.shade.value = null;
      go(this.look, this.a);
      u.shade.value = this.a.texture;
      go(this.blur, this.b);
      u.shade.value = this.b.texture;
    } finally {
      for (const [m, o] of put) m.material = o;
      for (const o of hidden) o.visible = true;
      scene.background = back;
      R.shadowMap.needsUpdate = shadows;
      R.autoClear = clear;
      R.setClearColor(color, alpha);
      R.setRenderTarget(was);
    }
    if (this.over.parent !== scene) scene.add(this.over);
    this.over.visible = true;
  }
  done() {
    this.over.visible = false;
  }
  dispose() {
    this.rt?.depthTexture.dispose();
    for (const r of [this.rt, this.a, this.b]) r?.dispose();
    this.rt = null;
  }
  // switched off: nothing stays on the chip
  free() {
    this.dispose();
    this.whole?.geometry.dispose();
    this.still = null;
  }
}
