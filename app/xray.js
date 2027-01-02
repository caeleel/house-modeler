// The X-ray view: what is inside the walls (`model.framing`, kit/framing.js), with the house around it as a faint shell. A scene of its own with simple flat shading, so the light, the photos and the normal view never deal with it.
import * as THREE from 'three';
const T = p => new THREE.Vector3(p[0], p[2], -p[1]),
  PAPER = '#f6f4ee',
  SIDES = [
    [0, 3, 2, 1],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [1, 2, 6, 5],
    [2, 3, 7, 6],
    [3, 0, 4, 7],
  ];
// the groups of the legend: which kinds of piece, and their color
export const GROUPS = [
  ['drawn', 'Rafters, posts and glass beams of the design', '#8a5a33'],
  ['studs', 'Studs', '#e0bd86', /stud$/],
  ['plates', 'Plates and sills', '#c99a58', /plate|sill/],
  ['rafter studs', 'Extra studs under rafters', '#e8842c', /under a rafter/],
  ['headers', 'Headers over openings', '#c8483a', /header/],
  ['blocking', 'Boards to screw things to', '#6fa05c', /blocking|furring/],
  ['floor', 'Floor', '#8fa9bf', /joist|beam/],
  ['other', 'Other', '#9a93a8', /./],
];
export const PIPES = [
  ['vent', 'Vent pipes, up through the roof', '#7b52b5'],
  ['drain', 'Drain pipes', '#1f8a94'],
];
const ORDER = ['rafter studs', 'headers', 'blocking', 'plates', 'floor', 'studs', 'other']; // the first that fits
export const groupOf = m =>
  m.kind === 'stud for a wall that meets here'
    ? 'studs'
    : ORDER.find(k => /** @type {RegExp} */ (GROUPS.find(g => g[0] === k)[3]).test(m.kind));

export class Xray {
  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(PAPER);
    const s = new THREE.DirectionalLight('#ffffff', 1.5);
    s.position.set(-0.5, 1, 0.8);
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#b9b2a6', 2.1), s);
    this.root = new THREE.Group();
    this.mark = new THREE.Group();
    this.scene.add(this.root, this.mark);
    this.wood = [];
  }
  clear(g) {
    g.traverse(o => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
    g.clear();
  }
  load(model) {
    if (this.model === model) return;
    this.model = model;
    this.clear(this.root);
    this.clear(this.mark);
    this.wood = [];
    const pen = new THREE.LineBasicMaterial({
      color: '#4a3a28',
      transparent: true,
      opacity: 0.55,
      toneMapped: false,
    });
    const add = (tri, line, color, own) => {
      if (!tri.length) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(
        g,
        new THREE.MeshLambertMaterial({
          color,
          side: THREE.DoubleSide,
          toneMapped: false,
          polygonOffset: true,
          polygonOffsetFactor: 1,
          polygonOffsetUnits: 1,
        }),
      );
      m.userData = own;
      const l = new THREE.BufferGeometry();
      if (line) l.setAttribute('position', new THREE.Float32BufferAttribute(line, 3));
      this.root.add(m, new THREE.LineSegments(line ? l : new THREE.EdgesGeometry(g, 20), pen));
      this.wood.push(m);
    };
    const { members, bones } = model.framing,
      push = (a, p) => a.push(p[0], p[2], -p[1]);
    for (const [key, , color] of GROUPS) {
      const own = members.filter(m => groupOf(m) === key),
        tri = [],
        line = [];
      for (const { P } of own)
        for (const f of SIDES) {
          for (const i of [0, 1, 2, 0, 2, 3]) push(tri, P[f[i]]);
          for (let i = 0; i < 4; i++)
            if (f[i] < f[(i + 1) % 4]) {
              push(line, P[f[i]]);
              push(line, P[f[(i + 1) % 4]]);
            }
        }
      add(tri, line, color, { members: own });
    }
    const flat = p => p.idx.flatMap(i => [p.pos[i * 3], p.pos[i * 3 + 2], -p.pos[i * 3 + 1]]),
      clear = p => model.materials[p.mat].opacity < 0.5;
    for (const p of model.parts)
      if (p.kind === 'object' && !clear(p) && bones.some(b => b.id === p.id))
        add(flat(p), null, GROUPS[0][2], { part: p, bone: bones.find(b => b.id === p.id).kind });
    for (const p of model.framing.pipes || []) {
      const q = p.points.map(T),
        m = new THREE.MeshLambertMaterial({
          color: PIPES.find(k => k[0] === p.kind)?.[2] || '#888',
          toneMapped: false,
        }),
        add = (g, at) => {
          const o = new THREE.Mesh(g, m);
          o.position.copy(at);
          o.userData = { pipe: p };
          this.root.add(o);
          this.wood.push(o);
          return o;
        };
      q.forEach((b, i) => {
        if (i && i < q.length - 1) add(new THREE.SphereGeometry(p.r, 20, 12), b);
        if (!i) return;
        const a = q[i - 1],
          d = b.clone().sub(a);
        add(
          new THREE.CylinderGeometry(p.r, p.r, d.length(), 24),
          a.clone().add(b).multiplyScalar(0.5),
        ).quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      });
    }
    // the shell: walls, floors, windows, doors and roof, so one sees where one is
    const shell = (kinds, opacity) => {
      const tri = model.parts
        .filter(p => kinds.includes(p.kind) && !p.context && !p.plant)
        .map(flat)
        .flat();
      if (!tri.length) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3));
      const m = new THREE.Mesh(
        g,
        new THREE.MeshBasicMaterial({
          color: '#5d7488',
          transparent: true,
          opacity,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        }),
      );
      m.renderOrder = 2;
      this.root.add(m);
    };
    shell(['wall', 'room'], 0.07);
    shell(['window', 'door'], 0.16);
    shell(['roof'], 0.03);
  }
  // the piece under the mouse, in the form Scene.pick gives
  pick(ray) {
    const h = ray.intersectObjects(this.wood)[0];
    if (!h) return null;
    const { members, part, pipe } = h.object.userData,
      at = [h.point.x, -h.point.z, h.point.y];
    if (part) return { part, at };
    if (pipe)
      return {
        at,
        part: {
          id: pipe.id,
          kind: 'pipe',
          mat: `${String(pipe.size).replace('.25', ' 1/4').replace('.5', ' 1/2')}" ${pipe.kind} pipe${pipe.assumed ? ', proposed' : ''}`,
          src: pipe.src,
        },
      };
    const m = members[Math.floor(h.faceIndex / 12)];
    return {
      at,
      part: {
        id: m.wall ? `${m.kind}, wall "${m.wall}"` : m.id,
        kind: 'frame',
        mat: m.size || '',
        src: m.src,
        member: m,
      },
    };
  }
  outline(sel) {
    this.clear(this.mark);
    for (const s of sel)
      if (s.member) {
        const l = [];
        for (const f of SIDES)
          for (let i = 0; i < 4; i++)
            for (const k of [f[i], f[(i + 1) % 4]]) l.push(...T(s.member.P[k]).toArray());
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(l, 3));
        const m = new THREE.LineSegments(
          g,
          new THREE.LineBasicMaterial({ color: '#1769ff', depthTest: false, toneMapped: false }),
        );
        m.renderOrder = 5;
        this.mark.add(m);
      }
  }
}
