// Shared by the MCP server and the hook: talking to the viewer server on this computer.
export const PORT = +(process.env.PORT || 5180),
  BASE = `http://127.0.0.1:${PORT}`;
export async function call(path, data, timeout = 60000) {
  const r = await fetch(BASE + path, {
      signal: AbortSignal.timeout(timeout),
      ...(data
        ? {
            method: 'POST',
            body: JSON.stringify(data),
            headers: { 'content-type': 'application/json' },
          }
        : {}),
    }),
    o = await r.json();
  if (!r.ok) throw new Error(o.error || `viewer server error ${r.status}`);
  return o;
}
