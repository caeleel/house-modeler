// What the type checker (`npm run types`) cannot see by itself. Nothing here runs.
declare module '/lib/*';
declare type Vec2 = [number, number];
declare type Vec3 = [number, number, number];
declare type Box4 = [number, number, number, number];
declare const WorkerGlobalScope: any;
// in a worker, with a list of what moves over instead of being copied
declare function postMessage(message: any, transfer?: Transferable[]): void;
interface Window {
  __hm?: any;
}
// events and what they come from are used without first asking of which kind they are
interface EventTarget {
  closest?: any;
  type?: any;
  value?: any;
  files?: any;
  checked?: any;
}
interface Event {
  key?: any;
  repeat?: any;
  metaKey?: any;
  ctrlKey?: any;
  shiftKey?: any;
  pointerId?: any;
}
