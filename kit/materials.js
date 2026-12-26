// Stock materials. color: hex as seen in daylight. rough/metal: 0..1. size: feet covered by one repeat of the pattern or image.
// frost: how much light gets through, scattered; the pane hides what is behind it and must be a box, not a flat pane.
// pattern: planks | boards | siding | tile | speckle, or a realistic one from app/textures.js: fir | finegrain | hardwood | plywood | turf | concrete | stucco.
// grain: which way the wood runs: 'long' (the long side of each piece, for solid wood), 'level' (sideways, along the piece), 'x', 'y' or 'up'.
// 'fir panel' is for cabinet and door fronts, so a set of them always matches; 'fine fir' for their shelves, tops and rails.
// boards: { w, l, gap, vary, shift, stack }: lay it as separate boards that wide and long (feet; no l = full length), each with its own grain and shade.
// A house adds or overrides these with material('name', {...}).
export const MATERIALS = {
  paint: { color: '#efede8', rough: .9 }, trim: { color: '#f5f4f0', rough: .5 }, plaster: { color: '#dedad2', rough: .95 },
  siding: { color: '#d9d5cb', rough: .8, pattern: 'siding', size: .5 }, stucco: { color: '#ddd8cc', rough: .95, pattern: 'stucco' }, vertical: { color: '#a47a53', rough: .75, pattern: 'fir', grain: 'up', boards: { w: .46, gap: .012 } },
  oak: { color: '#d2b48c', rough: .55, pattern: 'hardwood', grain: 'x', boards: { w: .33, l: 6, gap: .004 } }, walnut: { color: '#6b4a34', rough: .5, pattern: 'hardwood', grain: 'x', boards: { w: .42, l: 6, gap: .004 } }, fir: { color: '#c8955f', rough: .6, pattern: 'fir', grain: 'long' }, 'fine fir': { color: '#c8955f', rough: .5, pattern: 'finegrain', grain: 'long' }, 'fir panel': { color: '#c8955f', rough: .5, pattern: 'finegrain', grain: 'up' }, plywood: { color: '#d3a26b', rough: .7, pattern: 'plywood', grain: 'long' },
  tile: { color: '#e4e2dc', rough: .25, pattern: 'tile', size: 1 }, concrete: { color: '#a9a7a2', rough: .85, pattern: 'concrete' }, stone: { color: '#c9c6bf', rough: .35, pattern: 'speckle', size: 2 },
  roofing: { color: '#55565a', rough: .95, pattern: 'speckle', size: 1 }, metalroof: { color: '#5f666b', rough: .45, metal: .5, pattern: 'boards', size: 1.33 },
  glass: { color: '#dbe8ea', rough: .05, opacity: .16 }, frosted: { color: '#eef3f3', rough: .6, frost: .5 }, mirror: { color: '#cfd8da', rough: .08, metal: .2 },
  steel: { color: '#b9bcbe', rough: .3, metal: .9 }, black: { color: '#1d1d1f', rough: .5 }, white: { color: '#f7f7f5', rough: .35 }, fabric: { color: '#b8b2a6', rough: 1 },
  // plants: leaf = the picture on the sprays (broad | small | lace | needle | flower), through = how much sun shines through a leaf
  'avocado leaf': { color: '#3f5524', rough: .5, leaf: 'broad', through: .4 }, 'green leaf': { color: '#53692f', rough: .6, leaf: 'broad', through: .5 }, 'golden leaf': { color: '#74742e', rough: .65, leaf: 'small', through: .6 }, 'maple leaf': { color: '#6a2016', rough: .7, leaf: 'lace', through: .8 }, 'manzanita leaf': { color: '#5f7048', rough: .6, leaf: 'small', through: .35 }, 'pine needles': { color: '#36522a', rough: .7, leaf: 'needle', through: .3 },
  'fresh leaf': { color: '#6f8026', rough: .55, leaf: 'broad', through: .7 }, 'dark leaf': { color: '#3b5222', rough: .5, leaf: 'broad', through: .35 }, 'birch leaf': { color: '#66793a', rough: .6, leaf: 'small', through: .7 }, 'white blossom': { color: '#f0eef2', rough: .8, leaf: 'flower', through: .3 }, 'birch bark': { color: '#c9c3b8', rough: .8, bark: .5 },
  'grey bark': { color: '#7a6d5e', rough: .95, bark: 1 }, 'maple bark': { color: '#6f6354', rough: .9, bark: .6 }, 'manzanita bark': { color: '#6e2f1f', rough: .55, bark: .35 }, 'pine bark': { color: '#5e4638', rough: 1, bark: 1.4 },
  grass: { color: '#7f9160', rough: 1 }, turf: { color: '#3c5f29', rough: .85, pattern: 'turf' }, cut: { color: '#3c3d40', rough: 1 },
};
