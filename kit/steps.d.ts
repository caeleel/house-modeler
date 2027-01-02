// What each step of the kit (index.js) is handed by those before it, for the type checker; nothing here runs.
export type Begin = ReturnType<typeof import('./begin.js').begin>;
export type Faces = Begin & ReturnType<typeof import('./faces.js').faces>;
export type Declare = Faces & ReturnType<typeof import('./declare.js').declare>;
export type Things = Declare & ReturnType<typeof import('./objects.js').things>;
export type Shapes = Things & ReturnType<typeof import('./shapes.js').shapes>;
export type Soft = Shapes & ReturnType<typeof import('./soft.js').soft>;
export type Wires = Soft & ReturnType<typeof import('./wires.js').wires>;
export type Sashes = Wires & ReturnType<typeof import('./casement.js').sashes>;
export type Place = Sashes & ReturnType<typeof import('./place.js').place>;
export type WallsUp = Place & ReturnType<typeof import('./walls.js').wallsUp>;
export type Pocket = WallsUp & ReturnType<typeof import('./pocket.js').pocket>;
export type Doors = Pocket & ReturnType<typeof import('./doors.js').doors>;
export type OpenUp = Doors & ReturnType<typeof import('./openings.js').openUp>;
export type RoofsOn = OpenUp & ReturnType<typeof import('./roofs.js').roofsOn>;
export type Finish = RoofsOn & ReturnType<typeof import('./finish.js').finish>;
