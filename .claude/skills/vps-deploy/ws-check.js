// Real websocket check: node ws-check.js <base-url> <origin>   (run from the repo root: needs node_modules/socket.io-client).
// Since #631 a script cannot get a socket ticket (that needs a Turnstile pass), so a headless client is EXPECTED to be refused.
// Own origin: guest login -> POST /api/socket-ticket must ask for a challenge (403 + sitekey; 503 = TURNSTILE_* missing =
// every browser socket refused) -> handshake must reach the ticket gate (AUTH_TICKET: transport, origin and session all passed).
// Foreign origin: handshake must fail AUTH_ORIGIN. Exit 0 = PASS. A connect without a ticket = the gate is open = FAIL.
// Proof that a real player connects is still a browser pass (POST /api/socket-ticket 200 + "[Socket] Connected" in pm2 logs).
const { io } = require(process.cwd() + '/node_modules/socket.io-client');
const base = process.argv[2], origin = process.argv[3];
const own = new URL(base).origin === new URL(origin).origin;
(async () => {
  const headers = { 'content-type': 'application/json', origin };
  const r = await fetch(base + '/api/auth/guest', { method: 'POST', headers, body: '{}' });
  const cookie = (r.headers.getSetCookie() || []).map((c) => c.split(';')[0]).join('; ');
  console.log('guest', r.status, cookie ? 'cookie-ok' : 'NO-COOKIE');
  if (own) {
    const t = await fetch(base + '/api/socket-ticket', { method: 'POST', headers: { ...headers, cookie }, body: '{"route":"cf"}' });
    const body = await t.json().catch(() => ({}));
    if (t.status === 503) { console.log('FAIL ticket 503: TURNSTILE_* env missing or Siteverify down; browsers cannot connect'); process.exit(1); }
    console.log('ticket', t.status, t.status === 403 && body.sitekey ? 'challenge-required (Turnstile configured)' : 'UNEXPECTED');
    if (t.status !== 403 || !body.sitekey) process.exit(1);
  }
  const s = io(base, { transports: ['websocket'], extraHeaders: { Origin: origin, Cookie: cookie }, reconnection: false });
  const done = (m, c) => { console.log(m); s.close(); process.exit(c); };
  const expected = own ? 'AUTH_TICKET' : 'AUTH_ORIGIN';
  s.on('connect', () => done('FAIL SOCKET CONNECTED without a ticket (' + origin + '): gate open', 1));
  s.on('connect_error', (e) => done((e.message === expected ? 'PASS ' : 'FAIL ') + 'CONNECT_ERROR ' + e.message + ' (expected ' + expected + ')', e.message === expected ? 0 : 1));
  setTimeout(() => done('FAIL TIMEOUT', 2), 8000);
})();
