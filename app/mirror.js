// Soft reflections in polished floors (material `polished`, 0 to 1), as of windows in a waxed concrete floor. The house is drawn once more, small, as seen from under the floor, and the floor shows that picture blurred, more up and down than sideways, as a slightly rough floor does, and stronger the flatter one looks along it.
import * as THREE from 'three';
export const mir = { mirrorMap: { value: null }, mirrorTo: { value: new THREE.Matrix4() }, mirrorUp: { value: new THREE.Vector3() }, mirrorOn: { value: 0 } };
// put into the shader of a polished material, after its light is known: takes the place of the plain sky it would reflect
export const polish = k => ({ head: 'uniform sampler2D mirrorMap; uniform mat4 mirrorTo; uniform vec3 mirrorUp; uniform float mirrorOn;\n', code: `if (mirrorOn > 0. && dot(normalize(vNormal), mirrorUp) > .98) {
  vec4 q = mirrorTo * vec4(-vViewPosition, 1.); vec2 at = q.xy / q.w, size = vec2(textureSize(mirrorMap, 0)); float lod = log2(size.y * .026), all = 0.; vec4 sum = vec4(0.);
  for (int i = -3; i <= 3; i++) for (int j = -1; j <= 1; j++) { float w = exp(-float(i * i) * .22 - float(j * j) * .7); sum += w * min(textureLod(mirrorMap, clamp(at + vec2(float(j) * .024 * size.y / size.x, float(i) * .03), 0., 1.), lod), vec4(40.)); all += w; }
  float c = clamp(dot(normalize(vViewPosition), normalize(vNormal)), 0., 1.); reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, sum.rgb / max(sum.a, 1e-3) * (.04 + .96 * pow(1. - c, 5.)) * ${(k * 1.8).toFixed(3)}, smoothstep(.02, .15, sum.a / all)); } /* 1.8: by the book it is fainter than such floors look in photos, whose windows are brighter than the screen can show */
` });
export class Mirror {
  constructor() {
    this.cam = new THREE.PerspectiveCamera(); this.size = new THREE.Vector2(); this.cone = new THREE.Frustum();
    // Right at the foot of a wall the blur reaches past it, where the view from below looks into the next room or out at the street. A lid over everything but the floor itself closes that off: it is black with alpha 0, and what has no alpha does not count in the blur
    this.lid = new THREE.Mesh(new THREE.PlaneGeometry(800, 800).rotateX(Math.PI / 2), new THREE.ShaderMaterial({ side: THREE.DoubleSide, blending: THREE.NoBlending, uniforms: { open: { value: null }, box: { value: new THREE.Vector4() } }, vertexShader: 'varying vec2 p; void main() { vec4 w = modelMatrix * vec4(position, 1.); p = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'uniform sampler2D open; uniform vec4 box; varying vec2 p; float in_(vec2 q) { vec2 u = (q - box.xy) / box.zw; return u.x > 0. && u.x < 1. && u.y > 0. && u.y < 1. ? texture2D(open, u).r : 0.; } void main() { const float e = .3; /* floors run to the middle of the walls */ if (min(min(in_(p + vec2(e, 0.)), in_(p - vec2(e, 0.))), min(in_(p + vec2(0., e)), in_(p - vec2(0., e)))) > .5) discard; gl_FragColor = vec4(0.); }' })); this.lid.frustumCulled = false; this.lid.renderOrder = -2;
    this.flat = new THREE.WebGLRenderTarget(1024, 1024, { depthBuffer: false }); this.above = new THREE.Scene(); this.above.background = new THREE.Color(0); this.chalk = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false });
  }
  // the outline of the floor at height h, seen from above. Drawn again only when the floors are others
  mask(R, floors, h) {
    const own = floors.filter(m => Math.abs(m.geometry.boundingBox.max.y - h) < .02), key = h + own.map(m => m.uuid).join(); if (key === this.key) return; this.key = key; const b = own.reduce((b, m) => b.union(m.geometry.boundingBox), new THREE.Box3()), w = b.max.x - b.min.x, d = b.max.z - b.min.z;
    this.above.clear(); for (const m of own) this.above.add(new THREE.Mesh(m.geometry, this.chalk)); const c = new THREE.OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, .1, 20); c.position.set(b.min.x + w / 2, h + 5, b.min.z + d / 2); c.up.set(0, 0, 1); c.lookAt(c.position.x, h, c.position.z); c.updateMatrixWorld();
    // seen from above with +z up on the picture, x runs to the left: turned here so that the mask reads x and z straight
    c.projectionMatrix.elements[0] *= -1; const was = R.getRenderTarget(); R.setRenderTarget(this.flat); R.clear(); R.render(this.above, c); R.setRenderTarget(was); this.lid.material.uniforms.open.value = this.flat.texture; this.lid.material.uniforms.box.value.set(b.min.x, b.min.z, w, d);
  }
  // floors: the meshes of polished materials. Only the floor one stands on (the highest one below the eye) is exact; others a step higher or lower share its picture
  draw(R, scene, cam, floors, lines) {
    mir.mirrorOn.value = 0; cam.updateMatrixWorld(); const eye = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld); this.cone.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse.copy(cam.matrixWorld).invert()));
    let h = -1e9; for (const m of floors) { const y = m.geometry.boundingBox.max.y; if (m.visible && y < eye.y - .05 && y > h && m.geometry.boundingBox.max.x - m.geometry.boundingBox.min.x > 3 && eye.x > m.geometry.boundingBox.min.x - 1 && eye.x < m.geometry.boundingBox.max.x + 1 && eye.z > m.geometry.boundingBox.min.z - 1 && eye.z < m.geometry.boundingBox.max.z + 1) h = y; }
    if (h < -1e8 || eye.y - h > 12 || !floors.some(m => m.visible && this.cone.intersectsBox(m.geometry.boundingBox))) return;
    const s = R.getDrawingBufferSize(this.size), w = Math.min(960, Math.round(s.x / 2)), t = Math.max(1, Math.round(w * s.y / s.x)); if (this.rt?.width !== w || this.rt.height !== t) { this.rt?.dispose(); this.rt = new THREE.WebGLRenderTarget(w, t, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); }
    const turn = new THREE.Matrix4().extractRotation(cam.matrixWorld), down = v => v.set(v.x, 2 * h - v.y, v.z), look = new THREE.Vector3(0, 0, -1).applyMatrix4(turn).add(eye), up = new THREE.Vector3(0, 1, 0).applyMatrix4(turn), c = this.cam; up.y = -up.y; c.position.copy(down(eye.clone())); c.up.copy(up); c.lookAt(down(look)); c.near = cam.near; c.far = cam.far; c.updateMatrixWorld(); c.projectionMatrix.copy(cam.projectionMatrix);
    mir.mirrorTo.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse).multiply(cam.matrixWorld);
    // what lies under the floor must not get in the way: the near end of the view is laid along the floor (Lengyel's oblique clipping, as in three's Reflector)
    const p = new THREE.Plane(new THREE.Vector3(0, 1, 0), -h - .004).applyMatrix4(c.matrixWorldInverse), k = new THREE.Vector4(p.normal.x, p.normal.y, p.normal.z, p.constant), e = c.projectionMatrix.elements, q = new THREE.Vector4((Math.sign(k.x) + e[8]) / e[0], (Math.sign(k.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); k.multiplyScalar(2 / k.dot(q)); e[2] = k.x; e[6] = k.y; e[10] = k.z + 1; e[14] = k.w; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    this.mask(R, floors, h); this.lid.position.y = h + .01; scene.add(this.lid);
    const was = R.getRenderTarget(), seen = lines.visible, shown = floors.filter(m => m.visible); lines.visible = false; for (const m of shown) m.visible = false; try { R.setRenderTarget(this.rt); R.clear(); R.render(scene, c); } finally { scene.remove(this.lid); R.setRenderTarget(was); lines.visible = seen; for (const m of shown) m.visible = true; }
    mir.mirrorMap.value = this.rt.texture; mir.mirrorUp.value.set(0, 1, 0).transformDirection(cam.matrixWorldInverse); mir.mirrorOn.value = 1;
  }
}
