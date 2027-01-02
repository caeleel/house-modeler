// What the kit's functions take, for the type checker only (`npm run types`): it finds misspelled options and wrong values in houses and library items, which the kit itself mostly passes over. What the options mean stands in .claude/rules/kit.md.
// A new option in the kit needs its line here. Points are number[], not pairs, so that they can come from variables.
type P = number[];
type Source = 'plan' | 'user' | 'photo' | 'assumed';
type End = 'start' | 'end';
type Side = 'left' | 'right';
type Axis = 'x' | 'y';
type Compass = 'n' | 's' | 'e' | 'w';
type Mat = string;

interface Product {
  make: string;
  model?: string | null;
  no?: string;
  url?: string;
}
export interface Material {
  color?: string;
  rough?: number;
  metal?: number;
  from?: Mat;
  glow?: number;
  lamp?: boolean;
  size?: number;
  pattern?: string;
  image?: string;
  tint?: boolean;
  grain?: 'long' | 'level' | 'x' | 'y' | 'up';
  matte?: boolean;
  boards?: {
    w?: number;
    l?: number;
    gap?: number;
    vary?: number;
    shift?: number;
    stack?: boolean;
  } | null;
  raise?: number;
  relief?: number;
  gloss?: number;
  vary?: number;
  match?: boolean;
  opacity?: number;
  frost?: number;
  reflect?: number;
  milky?: boolean;
  haze?: number;
  flutes?: number;
  clear?: boolean;
  stain?: number;
  ghost?: number;
  inner?: boolean;
  thin?: boolean;
  pierced?: boolean;
  polished?: number;
  folds?: boolean;
  soft?: boolean | 'fluffy';
  leaf?: string;
  bark?: number;
  through?: number;
  shades?: string[];
  pick?: boolean;
  group?: string;
}
interface Wall {
  from: P;
  to: P;
  thick?: number;
  line?: 'center' | Side;
  height?: number;
  z?: number;
  left?: Mat;
  right?: Mat;
  edge?: Mat;
  top?: Mat;
  free?: boolean;
  butt?: End;
  gutter?: {
    side: Side;
    in: number;
    wide: number;
    deep: number;
    from: number;
    to: number;
    mat: Mat;
    drop?: number;
    top?: Mat;
  };
  source?: Source;
}
interface Hole {
  in: string;
  at?: number;
  center?: number;
  width: number;
  sill?: number;
  head?: number;
  trim?: Mat;
  casing?: number | boolean;
  source?: Source;
}
interface Opening extends Hole {
  niche?: number;
  back?: Mat;
  side?: Side;
}
interface Window extends Hole {
  panes?: P;
  grille?: P;
  frame?: Mat;
  rail?: number;
  glass?: Mat;
  outside?: Mat;
  outsideFrame?: Mat;
  slide?: End;
  round?: boolean | 'bottom';
  open?: boolean;
  pullMat?: Mat;
}
interface Door extends Hole {
  type?: 'swing' | 'double' | 'slider' | 'pocket' | 'pivot';
  hinge?: End;
  into?: Side;
  style?: 'panel' | 'flush' | 'glass';
  mat?: Mat;
  frame?: Mat;
  glass?: Mat;
  outside?: Mat;
  outsideFrame?: Mat;
  knob?: boolean;
  stile?: number;
  rail?: number;
  angle?: number;
  open?: boolean;
  stop?: boolean;
  pivot?: number;
  threshold?: Mat;
  seal?: Mat;
  hinges?: { z: number[]; high?: number; mat?: Mat };
  lite?: {
    from: P;
    z: P;
    bars?: { up?: any[]; level?: any[] };
    wide?: number;
    mat?: Mat;
    outside?: Mat;
    deep?: number;
    glass?: Mat;
    panes?: { across: P; down: P; glass?: Mat; round?: boolean; cover?: Mat }[];
    rim?: number;
  };
  pull?: number;
  pullMat?: Mat;
  pullRound?: boolean;
  pullKnurl?: number;
  pullArc?: number;
  pullTilt?: number;
  pullFoot?: Mat;
  pullOffset?: number;
  pullReach?: number;
  pullIn?: number;
  jamb?: boolean;
  lock?: Mat;
  lockSide?: Side;
  lockHeight?: number;
}
interface Room {
  name?: string;
  rect?: P;
  outline?: P[];
  floor?: Mat;
  walls?: Mat;
  ceiling?: number | 'roof' | null;
  ceilingMat?: Mat;
  holes?: P[];
  ceilingHoles?: P[];
  z?: number;
  source?: Source;
}
interface Roof {
  type?: 'flat' | 'shed' | 'gable' | 'hip' | 'hypar';
  rect?: P;
  outline?: P[];
  z?: number;
  pitch?: number;
  ridge?: Axis;
  low?: 'left' | 'right' | 'top' | 'bottom';
  corners?: { sw: number; se: number; ne: number; nw: number };
  overhang?: number;
  thick?: number;
  top?: Mat;
  under?: Mat;
  fascia?: Mat;
  sheets?: { run?: Axis; wave?: number; depth?: number; width?: number; over?: number };
  source?: Source;
}
interface Placed {
  at: P;
  z?: number;
  turn?: number;
  context?: boolean;
  staging?: boolean;
}
interface Thing extends Placed {
  layer?: 'roof';
  front?: Compass;
  product?: Product;
  open?: boolean;
  door?: string;
  leaf?: 'a' | 'b';
  grip?: boolean;
  slide?: P;
  flip?: { at: P; deg: number };
  roll?: { top: number; up: number; into?: boolean | number };
  sets?: string;
  source?: Source;
}
interface Piece {
  id?: string;
  mat?: Mat;
  solid?: boolean;
}
interface Plant {
  at: P;
  z: number;
  height: number;
  spread: number;
  depth?: number;
  kind?: string;
  seed?: number;
  context?: boolean;
  solid?: boolean;
  form?: 'round' | 'tall' | 'upright' | 'open' | 'mound' | 'skirt' | 'umbrella' | 'weeping';
  leaf?: Mat;
  bark?: Mat;
  bloom?: Mat;
  avoid?: P[][];
  pads?: P[];
  clumps?: number | P[];
  arms?: P[];
  against?: boolean;
  bare?: number | boolean;
  lean?: number | P;
  bend?: number | P;
  rise?: number | P;
  // numbers that shape the plant (kit/kinds.js)
  clear?: number;
  dense?: number;
  trunk?: number;
  trunks?: number;
  n?: number;
  size?: number;
  wide?: number;
  card?: number;
  blooms?: number;
  splay?: number;
  gnarl?: number;
  taper?: number;
  step?: number;
  tip?: number;
  wild?: number;
  droop?: number;
  arch?: number;
  foot?: number;
  loose?: number;
  fall?: number;
}
export interface Asset {
  name: string;
  size: string;
  r: number;
  group?: string;
  materials?: Record<string, Material>;
  product?: Product;
  clear?: number;
  hang?: number;
  cable?: number;
  overhead?: boolean;
  build(kit: Kit, o: any): void;
}
type Alternative =
  (() => unknown) | { label?: string; build?: () => unknown; rejected?: string | null };

export interface Kit {
  house(o: {
    title: string;
    lat?: number;
    lon?: number;
    north?: number;
    ground?: number;
    horizon?: number;
    exterior?: Mat;
    spacer?: Mat;
  }): void;
  material(name: Mat, o: Material): void;
  level(id: string, o: { z: number; ceiling: number; height?: number; source?: Source }): void;
  wall(id: string, o: Wall): void;
  window(id: string, o: Window): void;
  door(id: string, o: Door): void;
  opening(id: string, o: Opening): void;
  room(id: string, o: Room): void;
  roof(id: string, o: Roof): void;
  skylight(
    id: string,
    o: {
      in: string;
      rect: P;
      also?: string[];
      curb?: number;
      shaft?: Mat;
      frame?: Mat;
      source?: Source;
    },
  ): void;
  stair(
    id: string,
    o: {
      from: P;
      to: P;
      width: number;
      z0: number;
      z1: number;
      risers: number;
      mat?: Mat;
      riser?: Mat;
      block?: boolean;
      source?: Source;
    },
  ): void;
  slab(
    id: string,
    o: {
      rect?: P;
      outline?: P[];
      z: number;
      thick?: number;
      mat?: Mat;
      context?: boolean;
      source?: Source;
    },
  ): void;
  ground(id: string, o: { rect: P; z: number | P; along?: Axis }): void;
  terrain(id: string, o: { faces: P[][]; mat?: Mat; out?: P; context?: boolean }): void;
  view(id: string, o: { name: string; eye: P; target: P }): void;
  option(id: string, alternatives: Record<string, Alternative>): void;
  empty(...boxes: { x: P; y: P; z: P }[]): void;

  object(id: string, o: Thing, fn: () => unknown): void;
  /** the library's own settings differ from item to item, so any are let through */
  asset(id: string, o: Thing & { id?: string } & Record<string, any>): void;
  ownAsset(id: string, o: Asset): void;
  staging(fn: () => unknown): void;
  powerAt(o: { at?: P; z: number; toward?: P }): void;
  tree(id: string, o: Plant): void;

  box(o: Piece & { x: P; y: P; z: P; tip?: { axis: Axis; deg: number; at: P } }): void;
  cyl(o: Piece & { at: P; r: number; r2?: number; z: P; seg?: number }): void;
  prism(o: Piece & { outline: P[]; x?: P; y?: P; z?: P; holes?: P[][]; wrap?: boolean }): void;
  rod(o: Piece & { from: P; to: P; r: number; seg?: number }): void;
  knurl(o: Piece & { from: P; to: P; r: number; grooves?: number }): void;
  tube(o: Piece & { points: P[]; r: number; seg?: number; even?: boolean }): void;
  lathe(o: Piece & { at: P; profile: P[]; seg?: number; even?: boolean }): void;
  beam(o: Piece & { from: P; to: P; w: number; d: number; lean?: number }): void;
  pane(o: Piece & { points: P[] }): void;
  spacer(o: { points: P[]; mat?: Mat }): void;
  cloth(
    o: Piece & {
      grid: any[];
      flip?: boolean;
      around?: boolean;
      smooth?: boolean;
      light?: ArrayLike<number>;
      crease?: number;
      shade?: ArrayLike<number>;
      uv?: ArrayLike<number>;
    },
  ): void;
  cane(
    o: Piece & { outline: P[]; at: (s: number, t: number) => P; hole?: number; bend?: number },
  ): void;
  casement(
    o: Piece & {
      from: P;
      to: P;
      z: P;
      hinge: End;
      swing: Side;
      outside?: Mat;
      angle?: number;
      open?: boolean;
      rail?: number;
      gap?: number;
      glass?: Mat;
      lock?: Mat;
      frameless?: boolean;
      hinges?: number[];
      both?: boolean;
      leaf?: { thick?: number; back?: Mat; edge?: Mat; pull?: P; pullMat?: Mat };
    },
  ): void;
  bulb(o: {
    at: P;
    z: number;
    r: number;
    h?: number;
    power: number;
    share?: number;
    color?: string;
    kelvin?: number;
    hidden?: boolean;
    beam?: number;
    toward?: P;
    soft?: number;
    lens?: number;
    door?: string;
    day?: boolean;
    part?: boolean;
  }): void;

  // wiring, sheets, framing and pipes (wiring-and-sheets.md, details.md, framing.md)
  paddle(place: number, at: P, led?: string, rock?: string[]): void;
  breaker(
    id: string,
    o: {
      name: string;
      amps: number;
      protect?: string;
      volts?: number;
      watts?: number;
      short?: string;
      note?: string;
    },
  ): void;
  circuit(
    id: string,
    o: {
      name: string;
      at: any[];
      feeds: string[];
      breaker?: string;
      note?: string;
      load?: number;
    },
  ): void;
  device(
    id: string,
    o: {
      name: string;
      kind?: string;
      of?: string;
      at?: P;
      z?: number;
      faces?: Compass;
      breaker?: string;
      gfci?: boolean;
      note?: string;
    },
  ): void;
  fixture(
    tag: string,
    o: {
      name: string;
      mount: 'ceiling' | 'pendant' | 'wall' | 'recessed' | 'strip' | 'spot';
      of: string[];
      note?: string;
      buy?: string;
      make?: string;
      faces?: Compass;
      count?: number;
      kelvin?: number;
    },
  ): void;
  drawings(o: { plan?: any; plates?: any; panel?: string; open?: string[] }): void;
  detail(
    id: string,
    o: {
      name: string;
      scale: number;
      view: 'Section' | 'Plan' | 'Elevation';
      where: string;
      show: P;
      cut: any[];
      cols?: P;
      cells?: P;
      top?: number;
      place?: P;
      for?: string[];
      resolve?: string[];
      draw(d: any): void;
    },
  ): void;
  frame(
    wall: string,
    o: {
      stud?: string;
      none?: string;
      foot?: number;
      top?: (x: number, y: number) => number;
      tops?: number;
      layers?: { left?: any[]; right?: any[] };
      against?: Side | 'middle';
      run?: (number | null)[];
      start?: number;
      every?: number;
      depth?: number;
      under?: number[];
      bears?: boolean;
      blocks?: any[];
      holes?: any[];
      posts?: number[];
      with?: string[];
      second?: boolean;
      header?: string;
      pocket?: number;
      source?: Source;
    },
  ): void;
  member(
    id: string,
    o: { kind?: string; size: string; x: P; y: P; z: any[]; source?: Source },
  ): void;
  pipe(
    id: string,
    o: { kind?: 'drain' | 'vent'; size: number; points: P[]; source?: Source },
  ): void;
  structure(kind: string, of: string[]): void;
}
