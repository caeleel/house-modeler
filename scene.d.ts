// The class in app/scene.js has the methods of all its parts (for the type checker; nothing here runs).
import type * as THREE from 'three';
import type { building } from './app/scene-model.js';
import type { doors } from './app/scene-doors.js';
import type { litBy } from './app/scene-lit.js';
import type { softLight } from './app/scene-light.js';
import type { lamps } from './app/scene-lamps.js';
import type { sky } from './app/scene-sky.js';
import type { looks } from './app/scene-looks.js';
import type { walking } from './app/scene-walk.js';
import type { going } from './app/scene-go.js';
import type { picking } from './app/scene-pick.js';
import type { pictures } from './app/scene-pictures.js';
type Building = typeof building;
type Doors = typeof doors;
type LitBy = typeof litBy;
type SoftLight = typeof softLight;
type Lamps = typeof lamps;
type Sky = typeof sky;
type Looks = typeof looks;
type Walking = typeof walking;
type Going = typeof going;
type Picking = typeof picking;
type Pictures = typeof pictures;
declare module './app/scene.js' {
  interface Scene
    extends
      Building,
      Doors,
      LitBy,
      SoftLight,
      Lamps,
      Sky,
      Looks,
      Walking,
      Going,
      Picking,
      Pictures {
    // what it keeps track of, as far as app/scene.js does not say so itself
    model: any; // as it shows: without loose things while staging is off
    house: string;
    built: number; // counts the times the model was set
    mats: Map<string, any>;
    stock: Map<string, any>; // shapes an edit left as they were
    box: THREE.Box3;
    dyn: Map<any, any>; // what moves: doors, shades, switches
    doorsOf: any; // the model that doorIds is for
    doorIds: Set<string>;
    knobs: Map<any, any>;
    grips: any[];
    tipped: Set<any>;
    ground: THREE.Mesh<THREE.BufferGeometry, any>;
    groundData: { pos: any[]; nor: any[]; idx: any[]; core: any };
    dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
    skyTex: THREE.DataTexture;
    env: THREE.Texture;
    dir: number[]; // toward the sun
    zenith: number;
    metering: boolean;
    lit: number; // counts the times light was asked for
    litHouse: string;
    lightMeshes: any[];
    tex: THREE.DataTexture; // the light on show
    fade: any; // from the light before to the one on show
    freed: any[];
    fresh: boolean;
    spots: any[];
    warmed: boolean;
    warming: Promise<any>;
    warmId: number;
    gleamAt: number;
    gleamWas: string;
    glide: any; // on the way to another spot
    preview: THREE.Group; // what is being placed
    carried: any;
    through: any; // ghost mode
    xrayOn: any;
    pencilOn: boolean;
    foliageOn: boolean;
    contactOn: boolean;
  }
}
