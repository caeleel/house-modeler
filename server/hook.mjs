// Claude Code runs this before each message; what it prints is added to the message. With `done` it runs after the answer. Both tell the viewer, which makes one step to undo out of all that was changed in between (history.mjs). Silent when the viewer is not running.
import { call } from './client.mjs';
const done = process.argv[2] === 'done';
await call('/api/turn', { on: !done }, done ? 20000 : 3000).catch(() => {});
if (!done)
  try {
    const { text } = await call('/api/context', null, 1200);
    if (text !== 'No viewer page is open.')
      console.log(
        `<viewer>\nWhat the user's house viewer is showing right now:\n${text}\n</viewer>`,
      );
  } catch {}
