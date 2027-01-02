// What one sees while waiting (user): a plain screen with the name of the house until the first picture of it stands, instead of a page full of buttons and nothing else; then a small black ring turning slowly in the corner of the view, with "Loading lights..." beside it, for as long as the light is still being worked out.
// Bundles have a screen of their own (share.js).
const $ = /** @type {(id: string) => any} */ (id => document.getElementById(id)),
  frame = () =>
    Promise.race([new Promise(requestAnimationFrame), new Promise(r => setTimeout(r, 500))]); // a tab in the background draws no frames
let turn = 0;
// a house is being opened: gives what to call when it stands. Of several started in a row only the last one counts
export function loading() {
  const n = ++turn,
    d = $('loading');
  if (!d) return { name() {}, done() {} };
  $('loadname').textContent = '';
  d.classList.remove('gone');
  d.hidden = false;
  return {
    name: t => n === turn && ($('loadname').textContent = t || ''),
    async done(now) {
      if (n !== turn || d.hidden) return;
      if (!now) {
        await frame();
        await frame(); // the first picture is drawn in between
        if (n !== turn) return;
        d.classList.add('gone');
        await new Promise(r => setTimeout(r, 350));
        if (n !== turn) return;
      }
      d.hidden = true;
    },
  };
}
// scene(): the Scene, or null. Short work, as a door whose light is known, shows no ring
export function lightRing(scene) {
  let seen = null,
    open = false,
    since = 0;
  setInterval(() => {
    const S = scene(),
      ready = S?.model && S.soft.ready;
    if (ready && ready !== seen) {
      seen = ready;
      open = true;
      ready.then(() => ready === seen && (open = false));
    }
    const busy = !!ready && (open || S.loading.size > 0); // the light waits for the patterns to be there
    if (!busy) since = 0;
    else since ||= performance.now();
    $('lightring').hidden = !busy || performance.now() - since < 500;
  }, 200);
}
