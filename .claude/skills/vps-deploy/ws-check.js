// Real websocket check: node ws-check.js <base-url> <origin>   (run from the repo root: needs node_modules/socket.io-client).
// Own origin: guest login -> POST /api/socket-ticket:
//   - Turnstile ON:  403 + sitekey -> handshake without ticket must fail AUTH_TICKET (browser pass still needed for full connect).
//   - Turnstile OFF: 200 + ticket  -> handshake without ticket must fail AUTH_TICKET, AND handshake with ticket must connect.
//   - 503 = TURNSTILE_* missing or Siteverify down = FAIL (browsers cannot connect).
// Foreign origin: handshake must fail AUTH_ORIGIN. Exit 0 = PASS.
const { io } = require(process.cwd() + '/node_modules/socket.io-client');
const base = process.argv[2], origin = process.argv[3];
const own = new URL(base).origin === new URL(origin).origin;

function probe(opts, expect) {
  return new Promise((resolve) => {
    const s = io(base, { transports: ['websocket'], reconnection: false, ...opts });
    const done = (ok, msg) => { s.close(); resolve({ ok, msg }); };
    s.on('connect', () => done(expect === 'connect', (expect === 'connect' ? 'PASS ' : 'FAIL ') + 'SOCKET CONNECTED'));
    s.on('connect_error', (e) => {
      const ok = e.message === expect;
      done(ok, (ok ? 'PASS ' : 'FAIL ') + 'CONNECT_ERROR ' + e.message + ' (expected ' + expect + ')');
    });
    setTimeout(() => done(false, 'FAIL TIMEOUT (expected ' + expect + ')'), 8000);
  });
}

(async () => {
  const headers = { 'content-type': 'application/json', origin };
  const r = await fetch(base + '/api/auth/guest', { method: 'POST', headers, body: '{}' });
  const cookie = (r.headers.getSetCookie() || []).map((c) => c.split(';')[0]).join('; ');
  console.log('guest', r.status, cookie ? 'cookie-ok' : 'NO-COOKIE');
  let ticket = null;
  if (own) {
    const t = await fetch(base + '/api/socket-ticket', { method: 'POST', headers: { ...headers, cookie }, body: '{"route":"cf"}' });
    const body = await t.json().catch(() => ({}));
    if (t.status === 503) { console.log('FAIL ticket 503: TURNSTILE_* env missing or Siteverify down; browsers cannot connect'); process.exit(1); }
    if (t.status === 403 && body.sitekey) {
      console.log('ticket 403 challenge-required (Turnstile on)');
    } else if (t.status === 200 && body.ticket) {
      ticket = body.ticket;
      console.log('ticket 200 issued (Turnstile off)');
    } else {
      console.log('FAIL ticket', t.status, 'UNEXPECTED');
      process.exit(1);
    }
  }
  const extraHeaders = { Origin: origin, Cookie: cookie };
  const raw = await probe({ extraHeaders }, own ? 'AUTH_TICKET' : 'AUTH_ORIGIN');
  console.log('raw-socket:', raw.msg);
  if (!raw.ok) process.exit(1);
  if (ticket) {
    const live = await probe({ extraHeaders, query: { gvn_t: ticket } }, 'connect');
    console.log('ticket-socket:', live.msg);
    if (!live.ok) process.exit(1);
  }
  process.exit(0);
})();
