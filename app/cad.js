// The 3D file viewer in Plans: shows a CAD or 3D file by itself, to turn around and look at. It never touches the house model.
// Rhino files are read with Rhino's own reader (rhino3dm, MIT), everything else with three.js loaders, which are only fetched when needed.
import * as THREE from 'three';
import { fileUrl, readAs } from './units.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
export const SHEET = /\.(pdf|png|jpe?g|webp|dxf)$/i,
  MODEL = /\.(3dm|obj|stl|ply|glb|dae|fbx|3ds)$/i;
const url = fileUrl,
  TINTS = ['#d8d3c8', '#8d99a6', '#b08968', '#6f7f8f', '#a9b48c', '#c4a98a', '#9fb0b8'];
const FEET = {
  Millimeters: 1 / 304.8,
  Centimeters: 1 / 30.48,
  Meters: 1 / 0.3048,
  Kilometers: 1000 / 0.3048,
  Inches: 1 / 12,
  Feet: 1,
  Yards: 3,
  Miles: 5280,
};
const face = c =>
    new THREE.MeshStandardMaterial({
      color: c,
      roughness: 0.9,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    }),
  LOADERS = {
    obj: ['OBJLoader'],
    stl: ['STLLoader', 1],
    ply: ['PLYLoader', 1],
    glb: ['GLTFLoader'],
    dae: ['ColladaLoader'],
    fbx: ['FBXLoader'],
    '3ds': ['TDSLoader'],
  };
let rhino = null;
async function read3dm(buf) {
  rhino ||= import('/lib/rhino3dm/rhino3dm.module.min.js').then(m => m.default());
  rhino.catch(() => (rhino = null));
  const R = await rhino,
    doc = R.File3dm.fromByteArray(new Uint8Array(buf));
  if (!doc) throw new Error('this does not look like a Rhino file');
  const g = new THREE.Group(),
    layers = [],
    groups = new Map();
  let missed = 0;
  for (const l of doc.layers) layers.push({ name: l.name, color: l.color, on: l.visible });
  const unit = Object.keys(FEET).find(k => R.UnitSystem[k] === doc.settings.modelUnitSystem);
  const at = i => {
    if (!groups.has(i)) {
      const l = layers[i],
        c = l?.color,
        black = !c || c.r + c.g + c.b < 30,
        q = new THREE.Group();
      q.name = l?.name || 'other';
      q.visible = l?.on !== false;
      const tint = black ? TINTS[groups.size % TINTS.length] : `rgb(${c.r},${c.g},${c.b})`;
      q.userData = {
        face: face(tint),
        line: new THREE.LineBasicMaterial({ color: black ? '#4b5a68' : tint }),
      };
      groups.set(i, q);
      g.add(q);
    }
    return groups.get(i);
  };
  const mesh = (q, m) => {
    if (!m) return false;
    const b = new THREE.BufferGeometryLoader().parse(m.toThreejsJSON());
    if (!b.attributes.position?.count) return false;
    if (!b.attributes.normal) b.computeVertexNormals();
    q.add(new THREE.Mesh(b, q.userData.face));
    return true;
  };
  const line = (q, c) => {
    const P = [],
      n = c.pointCount;
    if (n) for (let i = 0; i < n; i++) P.push(c.point(i));
    else {
      const d = c.domain,
        a = d.T0 ?? d[0],
        b = d.T1 ?? d[1];
      for (let i = 0; i <= 64; i++) P.push(c.pointAt(a + ((b - a) * i) / 64));
    }
    q.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(
          P.map(p => new THREE.Vector3(p.X ?? p[0], p.Y ?? p[1], p.Z ?? p[2])),
        ),
        q.userData.line,
      ),
    );
  };
  for (const o of doc.objects)
    try {
      const x = o.geometry,
        q = at(o.attributes.layerIndex),
        T = x.constructor.name;
      let ok = false;
      if (T === 'Mesh') ok = mesh(q, x);
      else if (T === 'Extrusion') ok = mesh(q, x.getMesh(R.MeshType.Any));
      else if (T === 'Brep') {
        for (const f of x.faces) ok = mesh(q, f.getMesh(R.MeshType.Any)) || ok;
        if (!ok)
          for (const e of x.edges) {
            line(q, e);
            ok = true;
          }
      } else if (/Curve$/.test(T)) {
        line(q, x);
        ok = true;
      }
      if (!ok) missed++;
    } catch {
      missed++;
    }
  doc.delete?.();
  return { g, unit, zUp: true, missed };
}
async function read(house, file) {
  const ext = file.split('.').pop().toLowerCase(),
    u = url(house, file);
  if (ext === '3dm') {
    const r = await fetch(u);
    if (!r.ok) throw new Error('the file could not be read');
    return read3dm(await r.arrayBuffer());
  }
  const [name, bare] = LOADERS[ext],
    L = new (await import(`three/addons/loaders/${name}.js`))[name](),
    x = await L.loadAsync(u);
  let g = x.scene || x;
  if (bare) {
    if (!x.attributes.normal) x.computeVertexNormals();
    g = new THREE.Group();
    const m = face(TINTS[0]);
    if (x.attributes.color) {
      m.vertexColors = true;
      m.color.set('#fff');
    }
    g.add(
      x.index || ext === 'stl'
        ? new THREE.Mesh(x, m)
        : new THREE.Points(x, new THREE.PointsMaterial({ size: 0.02, color: '#55606b' })),
    );
  }
  if (ext === 'obj')
    g.traverse(o => {
      if (o.isMesh) o.material = face(TINTS[0]);
    });
  return {
    g,
    unit: ext === 'glb' ? 'Meters' : null,
    zUp: ext === 'stl' || ext === 'ply' || ext === '3ds',
    missed: 0,
  };
}
export class ModelView {
  constructor(canvas) {
    this.c = canvas;
    const R = (this.R = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }));
    R.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#9a9286', 2));
    const s = (this.sun = new THREE.DirectionalLight('#ffffff', 2.2));
    this.scene.add(s, s.target);
    this.cam = new THREE.PerspectiveCamera(35, 1, 0.1, 1e5);
    this.orbit = new OrbitControls(this.cam, canvas);
    this.orbit.addEventListener('change', () => this.draw());
  }
  async show(house, file) {
    const my = (this.token = {}),
      key = `${readAs(house)}/${file}`;
    if (this.key === key) return this.draw();
    const m = await read(house, file);
    if (this.token !== my) return;
    if (this.root) {
      this.scene.remove(this.root);
      this.root.traverse(o => {
        o.geometry?.dispose();
        for (const x of [o.material].flat()) x?.dispose?.();
      });
    }
    const root = (this.root = new THREE.Group());
    root.add(m.g);
    if (m.zUp) m.g.rotation.x = -Math.PI / 2;
    let tris = 0;
    root.traverse(o => {
      if (o.isMesh) tris += (o.geometry.index?.count || o.geometry.attributes.position.count) / 3;
    });
    if (tris < 3e5) {
      const L = [],
        mat = new THREE.LineBasicMaterial({ color: '#3a4148', transparent: true, opacity: 0.45 });
      root.traverse(o => {
        if (o.isMesh) L.push(o);
      });
      for (const o of L)
        o.add(new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 25), mat));
    }
    this.scene.add(root);
    this.key = key;
    root.updateMatrixWorld(true);
    const b = (this.box = new THREE.Box3().setFromObject(root));
    if (b.isEmpty()) throw new Error('there is nothing in it that can be drawn');
    const s = b.getSize(new THREE.Vector3()),
      k = FEET[m.unit],
      f = v => (k ? `${Math.round(v * k * 10) / 10}'` : `${+v.toPrecision(3)}`);
    this.info = `${f(s.x)} × ${f(s.z)}, ${f(s.y)} high${k ? '' : ' (units not given)'}${m.missed ? ` · ${m.missed} piece${m.missed > 1 ? 's' : ''} of a kind not shown` : ''}`;
    this.fit();
  }
  fit(dir = [-0.55, 0.75, 0.9]) {
    if (!this.root) return;
    const c = this.box.getCenter(new THREE.Vector3()),
      r = this.box.getSize(new THREE.Vector3()).length() / 2 || 1,
      a = (this.c.clientWidth || 4) / (this.c.clientHeight || 3),
      d = (r / Math.sin((17.5 * Math.PI) / 180) / Math.min(1, a)) * 0.82;
    this.cam.near = r / 500;
    this.cam.far = r * 40;
    this.cam.position.copy(c).addScaledVector(new THREE.Vector3(...dir).normalize(), d);
    this.orbit.target.copy(c);
    this.sun.target.position.copy(c);
    this.sun.position.copy(c).add(new THREE.Vector3(-r, r * 2, r * 0.6));
    this.orbit.update();
    this.draw();
  }
  draw(w = this.c.clientWidth, h = this.c.clientHeight) {
    if (!w || !h || !this.root) return;
    const s = this.R.getSize(new THREE.Vector2());
    if (s.x !== w || s.y !== h) this.R.setSize(w, h, false);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
    this.R.render(this.scene, this.cam);
  }
}
