// Sample cabin: a small made-up house that shows how the kit is used. Feet; x = right on the plan, y = up on the plan.
import bath from './rooms/bath.js';

export default kit => {
  const {
    house,
    level,
    wall,
    window,
    door,
    room,
    roof,
    skylight,
    object,
    box,
    cyl,
    rod,
    option,
    material,
  } = kit;

  house({
    title: 'Sample cabin',
    lat: 37.77,
    lon: -122.42,
    north: 0,
    ground: -0.5,
    exterior: 'vertical',
  });
  level('main', { z: 0, ceiling: 8.5 });

  // outside walls, on centerlines, clockwise from the bottom left corner
  wall('west', { from: [0, 0], to: [0, 16], thick: 0.5 });
  wall('north', { from: [0, 16], to: [24, 16], thick: 0.5 });
  wall('east', { from: [24, 16], to: [24, 0], thick: 0.5 });
  wall('south', { from: [24, 0], to: [0, 0], thick: 0.5 });
  wall('bath-west', { from: [17, 16], to: [17, 8], thick: 0.375 });
  wall('bath-south', { from: [17, 8], to: [24, 8], thick: 0.375 });

  // `at` runs from the wall's `from` end to the near edge of the opening
  door('front', {
    in: 'south',
    at: 3,
    width: 3,
    head: 7,
    into: 'right',
    style: 'glass',
    mat: 'fir',
  });
  window('south-big', {
    in: 'south',
    at: 9,
    width: 9,
    sill: 1.5,
    head: 7.5,
    panes: [3, 1],
    frame: 'fir',
  });
  window('west', { in: 'west', at: 5, width: 5, sill: 3, head: 7, grille: [3, 2] });
  window('bath', { in: 'east', at: 3, width: 2, sill: 5, head: 7 });
  door('bath', { in: 'bath-south', at: 1, width: 2.5, head: 6.67, into: 'left' });

  room('studio', {
    name: 'Studio',
    outline: [
      [0, 0],
      [24, 0],
      [24, 8],
      [17, 8],
      [17, 16],
      [0, 16],
    ],
    ceiling: 'roof',
  });
  bath(kit);

  roof('main', {
    type: 'gable',
    ridge: 'x',
    rect: [-0.25, -0.25, 24.25, 16.25],
    z: 8.5,
    pitch: 6,
    overhang: 1.2,
    thick: 0.8,
    top: 'metalroof',
    under: 'fir',
  });
  skylight('studio', { in: 'main', rect: [6, 10, 9, 13] });

  option('counter', {
    stone: { label: 'Stone', build: () => counter('stone') },
    walnut: { label: 'Walnut', build: () => counter('walnut') },
    steel: { label: 'Steel', build: () => counter('steel'), rejected: 'too cold with the fir' },
  });
  function counter(top) {
    object('kitchen counter', { at: [4, 13.75] }, () => {
      box({ x: [0, 12], y: [0, 2], z: [0.33, 2.95], mat: 'fir' });
      box({ x: [0, 12], y: [0.25, 2], z: [0, 0.33], mat: 'black' });
      box({ x: [-0.05, 12.05], y: [-0.08, 2], z: [2.95, 3.02], mat: top });
    });
  }
  object('table', { at: [12, 6], turn: 20, staging: true }, () => {
    cyl({ at: [0, 0], r: 2, z: [2.3, 2.42], mat: 'walnut' });
    cyl({ at: [0, 0], r: 0.2, z: [0, 2.3], mat: 'black' });
  });
};
