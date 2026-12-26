// Claude Code runs this before each message; what it prints is added to the message. Silent when the viewer is not running.
import { call } from './client.mjs';
try { const { text } = await call('/api/context', null, 1200); if (text !== 'No viewer page is open.') console.log(`<viewer>\nWhat the user's house viewer is showing right now:\n${text}\n</viewer>`); } catch { }
