// Between house feet [x, y, z] and three.js (x, z, -y), and other small sums the 3D view needs everywhere
import * as THREE from 'three';

export const EYE = 5.3,
  REACH = 30; /* how far away a door's pull can be clicked */
// id: of one thing of the user's, or a Set of several
export const isOf = (m, id) =>
    m.userData.part?.kind === 'asset' &&
    (id instanceof Set ? id.has(m.userData.part.id) : m.userData.part.id === id),
  T = p => new THREE.Vector3(p[0], p[2], -p[1]),
  H = v => [v.x, -v.z, v.y],
  LIFT = 8,
  DUCK = 3.55 /* how far crouching lowers the eye: to 1'-9" */,
  clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const inPoly = (P, x, y) => {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++)
    if (
      P[i][1] > y !== P[j][1] > y &&
      x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]
    )
      c = !c;
  return c;
};
