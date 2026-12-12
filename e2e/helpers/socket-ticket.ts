// For the two raw Socket.IO probes on the local fixture server only.
export async function guestSocketOptions(origin: string) {
  if (process.env.E2E_TURNSTILE !== '1' || !['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname)) {
    throw new Error('Use the local Turnstile fixture described in e2e/README.md');
  }
  const guest = await fetch(origin + '/api/auth/guest', { method: 'POST' });
  if (!guest.ok) throw new Error('Guest login failed: ' + guest.status);
  const cookie = guest.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  const res = await fetch(origin + '/api/socket-ticket', {
    method: 'POST', headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ route: 'cf', response: 'local-response' }),
  });
  if (!res.ok) throw new Error('Socket ticket failed: ' + res.status);
  return { extraHeaders: { cookie }, query: { gvn_t: (await res.json()).ticket }, auth: { roomPage: false } };
}
