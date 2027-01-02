// Soft reflections in polished floors (material `polished`, 0 to 1), as of windows in a waxed concrete floor. The house is drawn once more, small, as seen from under the floor, and the floor shows that picture blurred (the more, the farther a thing is from the floor), more up and down than sideways, as a slightly rough floor does, and stronger the flatter one looks along it.
import * as THREE from 'three';
export const mir = {
  mirrorMap: { value: null },
  mirrorTo: { value: new THREE.Matrix4() },
  mirrorUp: { value: new THREE.Vector3() },
  mirrorOn: { value: 0 },
};
// put into the shader of a polished material, after its light is known: takes the place of the plain sky it would reflect
export const polish = k => ({
  head: 'uniform sampler2D mirrorMap; uniform mat4 mirrorTo; uniform vec3 mirrorUp; uniform float mirrorOn;\n',
  code: `if (mirrorOn > 0. && dot(normalize(vNormal), mirrorUp) > .98) {
  vec4 q = mirrorTo * vec4(-vViewPosition, 1.), sum = texture2D(mirrorMap, q.xy / q.w); // blurred beforehand (Mirror.blur)
  float c = clamp(dot(normalize(vViewPosition), normalize(vNormal)), 0., 1.); reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, sum.rgb / max(sum.a, 1e-3) * (.04 + .96 * pow(1. - c, 5.)) * ${(k * 1.8).toFixed(3)}, smoothstep(.02, .15, sum.a)); } /* 1.8: by the book it is fainter than such floors look in photos, whose windows are brighter than the screen can show */
`,
});
const WIDE = 0.8; // the picture from below is taken wider than the view by this share, so that the blur near the edge knows what lies beyond: a lamp does not flash up or vanish as it leaves the view
const FLAT = 0.02, // feet: what lies flatter on the floor, such as drawn cracks, tape and joints, is left out of the picture from below. Their edges came and went between the pixels, and left sooty dots along the cracks (user)
  LOW = 0.004, // where that picture begins above the floor. No higher: along the foot of a wall one then looks into the wall and out on its other side, and the trees in the street glinted there (user)
  FULL = 2, // see `far`
  STEP = [0.07, 0.27]; // the two smaller blurs, as shares of the full one
export class Mirror {
  constructor() {
    // the blur works on a picture a quarter as large, made from four samples to a pixel and without leaving any out: picking single ones made small lamps flicker on the floor as one moved
    const V =
        'varying vec2 p; void main() { p = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }',
      pass = (uniforms, body) =>
        new THREE.ShaderMaterial({
          depthTest: false,
          depthWrite: false,
          blending: THREE.NoBlending,
          toneMapped: false,
          uniforms: { t: { value: null }, ...uniforms },
          vertexShader: V,
          fragmentShader: `uniform sampler2D t; uniform vec2 d; varying vec2 p; void main() { ${body} }`,
        });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.sheet = new THREE.Scene();
    this.sheet.add(this.quad);
    this.small = pass(
      { d: { value: new THREE.Vector2() } },
      'vec4 s = vec4(0.); for (int i = 0; i < 4; i++) s += min(texture2D(t, p + d * vec2(i < 2 ? -1. : 1., i == 0 || i == 2 ? -1. : 1.)), vec4(40.)); gl_FragColor = s * .25;',
    );
    // steps of less than a pixel also in the largest picture (1200 high), or lamps get stripes
    const gauss = n =>
      pass(
        { d: { value: new THREE.Vector2() } },
        `vec4 s = vec4(0.); float all = 0.; for (int i = -${n}; i <= ${n}; i++) { float x = float(i) / ${(n / 2.5).toFixed(2)}, w = exp(-.5 * x * x); vec2 q = p + d * x; if (q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1.) s += w * texture2D(t, q); all += w; } gl_FragColor = s / all;`,
      );
    this.soft = gauss(32);
    this.fine = gauss(8);
    // How blurred each spot should be, 0 to 1: what stands on the floor or close above it is mirrored nearly sharp, what is far from it blurred all the way, as on a real satin floor. With one blur for all, the windows were smeared over chair legs and the undersides of tables, so the gloss seemed to ignore what stood on it (user).
    // Worked out from the depth of the picture from below. FULL = 2: what is as far from the floor as the eye is, or farther, is blurred all the way, as windows and lamps mostly are. Near things count for more (x / y), so that a foot and its mirror image meet without a bright gap; z = whether anything counts there at all
    this.far = pass(
      {
        depth: { value: null },
        back: { value: new THREE.Matrix4() },
        ground: { value: new THREE.Vector4() },
        d: { value: new THREE.Vector2() },
      },
      `vec4 s = vec4(0.); for (int i = 0; i < 4; i++) { vec2 q = p + d * vec2(i < 2 ? -1. : 1., i == 0 || i == 2 ? -1. : 1.); float a = clamp(texture2D(t, q).a, 0., 1.), z = texture2D(depth, q).r, f = 1.;
        if (z < 1.) { vec4 h = back * vec4(vec3(q, z) * 2. - 1., 1.); vec3 hit = h.xyz / h.w; float far = length(hit), on = -ground.w / dot(ground.xyz, hit / far); if (on > 0.) f = clamp(${FULL.toFixed(1)} * (1. - on / far), 0., 1.); }
        float w = a * .03 / (f + .03); s += vec4(f * w, w, a, 1.); } gl_FragColor = s * .25;`,
    );
    this.far.fragmentShader = `uniform sampler2D depth; uniform mat4 back; uniform vec4 ground;\n${this.far.fragmentShader}`;
    // the blurs put together. Where one has nothing (the lid at the foot of a wall), the next wider one steps in
    this.blend = pass(
      Object.fromEntries(['l0', 'l1', 'l2', 'l3', 'f1', 'f2'].map(k => [k, { value: null }])),
      `vec4 o = texture2D(l0, p), a = texture2D(l1, p), b = texture2D(l2, p), c = texture2D(l3, p); vec4 u = texture2D(f1, p), v = texture2D(f2, p);
      float f = mix(mix(1., v.x / max(v.y, 1e-5), smoothstep(.01, .1, v.z)), u.x / max(u.y, 1e-5), smoothstep(.05, .5, u.z));
      a = mix(o, a, smoothstep(.1, 1., f / ${STEP[0]})); // right at the floor not blurred at all, or a bright window leaks in between a foot and its image
      float x = clamp(log(max(f, 1e-3) / ${STEP[0]}) / log(${(STEP[1] / STEP[0]).toFixed(3)}), 0., 2.), A = clamp(1. - x, 0., 1.) * smoothstep(.05, .5, a.a), B = (1. - clamp(x - 1., 0., 1.) - A) * smoothstep(.05, .5, b.a);
      gl_FragColor = vec4((A * a.rgb / max(a.a, 1e-3) + B * b.rgb / max(b.a, 1e-3) + (1. - A - B) * c.rgb / max(c.a, 1e-3)) * c.a, c.a);`,
    );
    this.blend.fragmentShader = `uniform sampler2D l0, l1, l2, l3, f1, f2;\n${this.blend.fragmentShader}`;
    this.cam = new THREE.PerspectiveCamera();
    this.size = new THREE.Vector2();
    this.cone = new THREE.Frustum();
    // Right at the foot of a wall the blur reaches past it, where the view from below looks into the next room or out at the street. A lid over everything but the floor itself closes that off: it is black with alpha 0, and what has no alpha does not count in the blur
    this.lid = new THREE.Mesh(
      new THREE.PlaneGeometry(800, 800).rotateX(Math.PI / 2),
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        blending: THREE.NoBlending,
        uniforms: { open: { value: null }, box: { value: new THREE.Vector4() } },
        vertexShader:
          'varying vec2 p; void main() { vec4 w = modelMatrix * vec4(position, 1.); p = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader:
          'uniform sampler2D open; uniform vec4 box; varying vec2 p; float in_(vec2 q) { vec2 u = (q - box.xy) / box.zw; return u.x > 0. && u.x < 1. && u.y > 0. && u.y < 1. ? texture2D(open, u).r : 0.; } void main() { const float e = .3; /* floors run to the middle of the walls */ if (min(min(in_(p + vec2(e, 0.)), in_(p - vec2(e, 0.))), min(in_(p + vec2(0., e)), in_(p - vec2(0., e)))) > .5) discard; gl_FragColor = vec4(0.); }',
      }),
    );
    this.lid.frustumCulled = false;
    this.lid.renderOrder = -2;
    // The same for walls that stand on the floor, between two rooms of it: whatever a wall hides from the eye is no neighbor of the floor in front of it. So the walls as one sees them are drawn over the picture, upside down as in a mirror, also with alpha 0
    this.veil = new THREE.Group();
    this.hide = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      blending: THREE.NoBlending,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: { view: { value: new THREE.Matrix4() }, h: { value: 0 } },
      vertexShader:
        'uniform mat4 view; uniform float h; varying float y; void main() { vec4 w = modelMatrix * vec4(position, 1.); y = w.y - h; w.y = 2. * h - w.y; gl_Position = view * w; }',
      fragmentShader:
        'varying float y; void main() { if (y < 0.) discard; gl_FragColor = vec4(0.); }',
    });
    // and whoever looks into a wall all the same, through the sliver cut off at its foot, sees nothing that counts
    this.core = new THREE.Group();
    this.dark = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      blending: THREE.NoBlending,
      vertexShader:
        'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'void main() { gl_FragColor = vec4(0.); }',
    });
    this.flat = new THREE.WebGLRenderTarget(1024, 1024, { depthBuffer: false });
    this.above = new THREE.Scene();
    this.above.background = new THREE.Color(0);
    this.chalk = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
  }
  blur(R) {
    const { width: w, height: t } = this.rt,
      { half, quart, out } = this.sheets,
      go = (m, from, to, x = 0, y = 0) => {
        m.uniforms.t.value = from?.texture;
        m.uniforms.d?.value.set(x, y);
        this.quad.material = m;
        R.setRenderTarget(to);
        R.render(this.sheet, this.cam);
      },
      // up and down, then sideways; `by` = share of the full blur
      two = (m, from, tmp, to, by) => {
        go(m, from, tmp, 0, 0.0465 * WIDE * by);
        go(m, tmp, to, (0.021 * WIDE * by * t) / w, 0);
      };
    const [tmp, pic, l1, far, f1] = half,
      [low, tmp4, l2, l3, far4, f2] = quart;
    go(this.small, this.rt, pic, 0.5 / w, 0.5 / t);
    go(this.small, this.rt, low, 1 / w, 1 / t);
    two(this.fine, pic, tmp, l1, STEP[0]);
    two(this.fine, low, tmp4, l2, STEP[1]);
    two(this.soft, low, tmp4, l3, 1);
    this.far.uniforms.depth.value = this.rt.depthTexture;
    go(this.far, this.rt, far, 0.5 / w, 0.5 / t);
    go(this.small, far, far4, 0.5 / w, 0.5 / t);
    two(this.fine, far, tmp, f1, STEP[0]);
    two(this.fine, far4, tmp4, f2, STEP[1]);
    Object.entries({ l0: pic, l1, l2, l3, f1, f2 }).forEach(([k, r]) => {
      this.blend.uniforms[k].value = r.texture;
    });
    go(this.blend, null, out);
  }
  // the floor underfoot: the highest one straight below the eye. In a doorway without one, the nearest
  under(floors, eye) {
    let best = -1e9,
      near = 1e9,
      side = -1e9;
    for (const m of floors) {
      const b = m.geometry.boundingBox;
      if (!m.visible || b.min.y > eye.y - 0.05) continue;
      const off = Math.hypot(
        Math.max(b.min.x - eye.x, 0, eye.x - b.max.x),
        Math.max(b.min.z - eye.z, 0, eye.z - b.max.z),
      );
      if (off < near && b.max.y < eye.y) {
        near = off;
        side = b.max.y;
      }
      if (off > 0) continue;
      const a = m.geometry.attributes.position.array;
      for (let i = 0; i < a.length; i += 9) {
        const x = [a[i], a[i + 3], a[i + 6]],
          z = [a[i + 2], a[i + 5], a[i + 8]],
          k = (x[1] - x[0]) * (z[2] - z[0]) - (x[2] - x[0]) * (z[1] - z[0]);
        if (k > -1e-6) continue;
        /* seen from above only */ const s =
            ((eye.x - x[0]) * (z[2] - z[0]) - (x[2] - x[0]) * (eye.z - z[0])) / k,
          t = ((x[1] - x[0]) * (eye.z - z[0]) - (eye.x - x[0]) * (z[1] - z[0])) / k;
        if (s < -1e-4 || t < -1e-4 || s + t > 1.0001) continue;
        const y = a[i + 1] + s * (a[i + 4] - a[i + 1]) + t * (a[i + 7] - a[i + 1]);
        if (y < eye.y - 0.05 && y > best) best = y;
      }
    }
    return best > -1e8 ? best : near < 1.5 ? side : -1e9;
  }
  // the outline of the floor at height h, seen from above, with those a small step higher or lower. Drawn again only when the floors are others
  mask(R, floors, h) {
    const own = floors.filter(m => Math.abs(m.geometry.boundingBox.max.y - h) < 0.6),
      key = h + own.map(m => m.uuid).join();
    if (key === this.key) return;
    this.key = key;
    const b = own.reduce((b, m) => b.union(m.geometry.boundingBox), new THREE.Box3()),
      w = b.max.x - b.min.x,
      d = b.max.z - b.min.z;
    this.above.clear();
    for (const m of own) this.above.add(new THREE.Mesh(m.geometry, this.chalk));
    const c = new THREE.OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, 0.1, 20);
    c.position.set(b.min.x + w / 2, h + 5, b.min.z + d / 2);
    c.up.set(0, 0, 1);
    c.lookAt(c.position.x, h, c.position.z);
    c.updateMatrixWorld();
    // seen from above with +z up on the picture, x runs to the left: turned here so that the mask reads x and z straight
    c.projectionMatrix.elements[0] *= -1;
    const was = R.getRenderTarget();
    R.setRenderTarget(this.flat);
    R.clear();
    R.render(this.above, c);
    R.setRenderTarget(was);
    this.lid.material.uniforms.open.value = this.flat.texture;
    this.lid.material.uniforms.box.value.set(b.min.x, b.min.z, w, d);
  }
  // floors: the meshes of polished materials. Only the floor one stands on (the highest one below the eye) is exact; others a step higher or lower share its picture
  draw(R, scene, cam, floors, lines, walls = [], parts = []) {
    mir.mirrorOn.value = 0;
    cam.updateMatrixWorld();
    const eye = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
    this.cone.setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(
        cam.projectionMatrix,
        cam.matrixWorldInverse.copy(cam.matrixWorld).invert(),
      ),
    );
    const h = this.under(floors, eye);
    if (
      h < -1e8 ||
      eye.y - h > 12 ||
      !floors.some(m => m.visible && this.cone.intersectsBox(m.geometry.boundingBox))
    )
      return;
    const s = R.getDrawingBufferSize(this.size),
      of = Math.min(1, 1200 / (s.x / 2 / WIDE), 1200 / (s.y / 2 / WIDE)),
      four = v => Math.max(4, Math.round(((v / 2 / WIDE) * of) / 4) * 4),
      w = four(s.x),
      t = four(s.y);
    if (this.rt?.width !== w || this.rt.height !== t) {
      if (this.rt) {
        const { half, quart, out } = this.sheets;
        this.rt.depthTexture.dispose();
        for (const r of [this.rt, ...half, ...quart, out]) r.dispose();
      }
      const some = (n, k) =>
        Array.from(
          { length: n },
          () =>
            new THREE.WebGLRenderTarget(w / k, t / k, {
              type: THREE.HalfFloatType,
              depthBuffer: false,
            }),
        );
      this.rt = new THREE.WebGLRenderTarget(w, t, {
        type: THREE.HalfFloatType,
        samples: 4,
        depthTexture: new THREE.DepthTexture(w, t),
      });
      this.sheets = { half: some(5, 2), quart: some(6, 4), out: some(1, 1)[0] };
    }
    const turn = new THREE.Matrix4().extractRotation(cam.matrixWorld),
      down = v => v.set(v.x, 2 * h - v.y, v.z),
      look = new THREE.Vector3(0, 0, -1).applyMatrix4(turn).add(eye),
      up = new THREE.Vector3(0, 1, 0).applyMatrix4(turn),
      c = this.cam;
    up.y = -up.y;
    c.position.copy(down(eye.clone()));
    c.up.copy(up);
    c.lookAt(down(look));
    c.near = cam.near;
    c.far = cam.far;
    c.updateMatrixWorld();
    c.projectionMatrix.copy(cam.projectionMatrix);
    for (const i of [0, 5, 8, 9]) c.projectionMatrix.elements[i] *= WIDE;
    mir.mirrorTo.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(c.projectionMatrix)
      .multiply(c.matrixWorldInverse)
      .multiply(cam.matrixWorld);
    {
      const key = walls.map(m => m.uuid).join();
      if (key !== this.walls) {
        this.walls = key;
        this.veil.clear();
        this.core.clear();
        for (const m of walls) {
          const o = new THREE.Mesh(m.geometry, this.hide);
          o.frustumCulled = false;
          o.renderOrder = 1e6;
          this.veil.add(o);
          this.core.add(new THREE.Mesh(m.geometry, this.dark));
        }
      }
      this.veil.children.forEach((o, i) => {
        o.visible = this.core.children[i].visible = walls[i].visible;
      });
      this.hide.uniforms.view.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
      this.hide.uniforms.h.value = h;
    }
    // what lies under the floor must not get in the way: the near end of the view is laid along the floor (Lengyel's oblique clipping, as in three's Reflector)
    const p = new THREE.Plane(new THREE.Vector3(0, 1, 0), -h - LOW).applyMatrix4(
        c.matrixWorldInverse,
      ),
      k = new THREE.Vector4(p.normal.x, p.normal.y, p.normal.z, p.constant),
      e = c.projectionMatrix.elements,
      q = new THREE.Vector4(
        (Math.sign(k.x) + e[8]) / e[0],
        (Math.sign(k.y) + e[9]) / e[5],
        -1,
        (1 + e[10]) / e[14],
      );
    k.multiplyScalar(2 / k.dot(q));
    e[2] = k.x;
    e[6] = k.y;
    e[10] = k.z + 1;
    e[14] = k.w;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    this.far.uniforms.back.value.copy(c.projectionMatrixInverse);
    this.far.uniforms.ground.value.set(p.normal.x, p.normal.y, p.normal.z, p.constant);
    this.mask(R, floors, h);
    this.lid.position.y = h + LOW + 0.006; // above where the view from below begins
    scene.add(this.lid, this.veil, this.core);
    const was = R.getRenderTarget(),
      seen = lines.visible,
      shown = [
        ...floors.filter(m => m.visible),
        ...parts.filter(m => {
          const b = m.visible && m.geometry?.boundingBox;
          return b && !floors.includes(m) && b.max.y > h && b.max.y < h + FLAT;
        }),
      ];
    lines.visible = false;
    for (const m of shown) m.visible = false;
    const hot = new Map();
    scene.traverse(o => {
      const m = o.material;
      if (m?.emissiveIntensity > 40) hot.set(m, m.emissiveIntensity);
    });
    for (const m of hot.keys())
      m.emissiveIntensity = 40; /* held down before the edges are smoothed, not after: a lamp two pixels wide and far brighter than that filled every pixel it touched, and swelled and shrank as one moved */
    try {
      R.setRenderTarget(this.rt);
      R.clear();
      R.render(scene, c);
      this.blur(R);
    } finally {
      for (const [m, v] of hot) m.emissiveIntensity = v;
      scene.remove(this.lid, this.veil, this.core);
      R.setRenderTarget(was);
      lines.visible = seen;
      for (const m of shown) m.visible = true;
    }
    mir.mirrorMap.value = this.sheets.out.texture;
    mir.mirrorUp.value.set(0, 1, 0).transformDirection(cam.matrixWorldInverse);
    mir.mirrorOn.value = 1;
  }
}
