// The groups of the 3D view hold meshes only, so their children count as such.
import 'three';
declare module 'three' {
  interface Object3D {
    geometry?: any;
    material?: any;
    isMesh?: any;
  }
  interface SpotLight {
    fill?: SpotLight;
  }
}
