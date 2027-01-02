// Staging: the furniture, lamps and other loose things of a house (`staged` in the kit), which the Staging switch in the bar leaves out of the view.
// Only the view: drawings, lists, plans and the model check keep using the whole model
export const isStaged = m => !!m && m.parts.some(p => p.staged);
export const bare = m => {
  const kept = l => l.filter(x => !x.staged);
  return {
    ...m,
    parts: [...kept(m.parts), ...m.boxes],
    lamps: kept(m.lamps),
    solids: kept(m.solids),
  };
}; // where a staged lamp was, its electrical box shows
