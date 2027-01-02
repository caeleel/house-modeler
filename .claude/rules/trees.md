---
paths:
  - 'houses/**/{garden,site,plants}*.js'
  - 'houses/*/house.js'
  - 'kit/trees.js'
  - 'kit/kinds.js'
  - 'kit/low-plants.js'
  - 'kit/plant-pieces.js'
  - 'app/plants.js'
---

# Trees and plants

- `tree(id, { at, z, height, spread, depth, kind, seed, clear, trunk, bend, lean, pads, avoid, leaf, bark, context })`: a grown tree; `z` = soil at its foot, `height` above that, `spread` across (`depth` = north-south).
  Kinds in `kit/kinds.js`: avocado, broadleaf, golden, pittosporum, myrtle, shrub, fatsia (`against: true` = its flat back on a wall at its +y side,
  `depth` = how far it comes forward, `size` = its largest leaves, `n` = how many), huckleberry, bamboo, birch, maple, vinemaple (slim stems fanning
  out from one foot, leaves in layers; `depth` along a fence), manzanita, pine, podocarpus; `carpet` = a round mat of ground cover (`bare` = open
  middle); `hedge` is a clipped box (`spread` along x, `depth` along y, `fall` = drop of the top toward +x, `foot` = thickness at the ground as a
  share of the top, `loose` = 0 freshly cut to 1 overgrown); plants for pots: silverleaf, agave (aloes too), lavender,  cactus (`spread` = how thick,
  `arms`: [[x, y, height, radius], ...]); low plants: grass, feather, fern, treefern, foxtail, honeybush, rosette, and Bay Area natives swordfern,
  iris, fescue, alumroot, columbine, seasidedaisy and the shrubs coffeeberry and ceanothus (for the low ones `height` is that of the leaves, flowers
  stand above; `bloom` = another petal material); `form`: 'round' | 'tall' (one trunk to the top) | 'upright' | 'open' | 'mound' | 'skirt' (widest at
  the ground) | 'umbrella' (forking trunks leaning out by `splay` under a wide low crown of separate `clumps`, a number or a list of [x, y, z, radius,
  half height] from its foot; `gnarl` 0 to 1); `taper` (.5 = half as thick after 2 feet) thins branches faster | 'weeping' overrides the kind's shape,
  `blooms` = number of white flowers, `dense` = leafiness; `clear` = share of the height without leaves; `pads: [[x, y, z, radius, thickness], ...]`
  (from its foot) makes separate cushions, as on a cloud-pruned pine; `avoid: [[[x0, x1], [y0, y1], [z0, z1]], ...]` (house coordinates) keeps it out
  of buildings and fences; another `seed` = another tree.
  Leaf materials take `leaf: 'broad' | 'small' | 'oval' | 'lace' | 'needle' | 'long' | 'hanging'`, 'palm' (maple leaves in pairs), or a whole leaf 'blades' | 'frond' | 'plume' | 'toothed' | 'petal' | 'sword' | 'strap' | 'lobed' | 'hand', and `through` (sun shining through).
