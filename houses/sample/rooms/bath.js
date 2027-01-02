export default ({ room, object, box, cyl }) => {
  room('bath', { name: 'Bathroom', rect: [17, 8, 24, 16], floor: 'tile', ceiling: 8 });
  object('vanity', { at: [21.75, 8.5] }, () => {
    box({ x: [0, 2], y: [0, 3.5], z: [0.6, 2.8], mat: 'walnut' });
    box({ x: [0, 2], y: [0, 3.5], z: [2.8, 2.87], mat: 'stone' });
    cyl({ at: [1, 1.75], r: 0.6, z: [2.87, 3.2], mat: 'white' });
  });
};
