// Real websocket check: node ws-check.js <base-url> <origin>   (run from the repo root: needs node_modules/socket.io-client).
// Own origin: guest login -> POST /api/socket-ticket:
//   - Turnstile ON:  403 + sitekey -> handshake without ticket must fail AUTH_TICKET (browser pass still needed for full connect).
//   - Turnstile OFF: 200 + ticket  -> handshake without ticket must fail AUTH_TICKET, AND handshake with ticket must connect.
//   - 503 = TURNSTILE_* missing or Siteverify down = FAIL (browsers cannot connect).
// Foreign origin: handshake must fail AUTH_ORIGIN. Exit 0 = PASS.
//
// Each step is retried (fresh guest + fresh one-time ticket) when the answer is a NETWORK failure, not a server
// verdict: the PC's link to the Cloudflare edge drops TCP connects now and then ("fetch failed", "websocket error",
// timeouts), which once read as a broken ticket gate (fix-log 2026-12-13). A server verdict (AUTH_*, connect,
// a ticket status) is never retried.
const TRIES = 3;
const TRANSIENT = /fetch failed|websocket error|xhr poll error|timeout|ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENETUNREACH|EAI_AGAIN|socket hang up/i;
const isTransient = (msg) => TRANSIENT.test(String(msg || ''));

/** @returns {Promise<{ok: boolean, msg: string, transient: boolean}>} */
function probe(io, base, opts, expect) {
  return new Promise((resolve) => {
    const s = io(base, { transports: ['websocket'], reconnection: false, ...opts });
    let settled = false;
    const done = (ok, msg, transient = false) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      s.close();
      resolve({ ok, msg, transient });
    };
    s.on('connect', () => done(expect === 'connect', (expect === 'connect' ? 'PASS ' : 'FAIL ') + 'SOCKET CONNECTED'));
    s.on('connect_error', (e) => {
      const ok = e.message === expect;
      done(ok, (ok ? 'PASS ' : 'FAIL ') + 'CONNECT_ERROR ' + e.message + ' (expected ' + expect + ')', !ok && isTransient(e.message));
    });
    const timer = setTimeout(() => done(false, 'FAIL TIMEOUT (expected ' + expect + ')', true), 8000);
  });
}

/** Run `step` until it gives a server verdict (or TRIES network failures). */
async function retry(step, { log, sleep, label }) {
  let r;
  for (let i = 1; i <= TRIES; i++) {
    try {
      r = await step();
    } catch (e) {
      if (!isTransient(e && (e.message + ' ' + (e.cause && e.cause.code)))) throw e;
      r = { ok: false, msg: 'FAIL ' + e.message + (e.cause && e.cause.code ? ' ' + e.cause.code : ''), transient: true };
    }
    if (!r.transient) return r;
    if (i < TRIES) {
      log(`${label}: network failure (${r.msg}), retry ${i}/${TRIES - 1}`);
      await sleep(1500 * i);
    }
  }
  return { ...r, msg: r.msg + ` (network failure ${TRIES}x: check the PC's connection before blaming the server)` };
}

/** Guest session (+ ticket for the own origin): {cookie, ticket} or {fail: msg}. Network errors throw. */
async function login(fetchFn, base, origin, own, log) {
  const headers = { 'content-type': 'application/json', origin };
  const r = await fetchFn(base + '/api/auth/guest', { method: 'POST', headers, body: '{}' });
  const cookie = (r.headers.getSetCookie() || []).map((c) => c.split(';')[0]).join('; ');
  log('guest', r.status, cookie ? 'cookie-ok' : 'NO-COOKIE');
  if (!own) return { cookie, ticket: null };
  const t = await fetchFn(base + '/api/socket-ticket', { method: 'POST', headers: { ...headers, cookie }, body: '{"route":"cf"}' });
  const body = await t.json().catch(() => ({}));
  if (t.status === 503) return { fail: 'FAIL ticket 503: TURNSTILE_* env missing or Siteverify down; browsers cannot connect' };
  if (t.status === 403 && body.sitekey) { log('ticket 403 challenge-required (Turnstile on)'); return { cookie, ticket: null }; }
  if (t.status === 200 && body.ticket) { log('ticket 200 issued (Turnstile off)'); return { cookie, ticket: body.ticket }; }
  return { fail: 'FAIL ticket ' + t.status + ' UNEXPECTED' };
}

/** @returns {Promise<number>} exit code */
async function run({ base, origin, io, fetchFn = fetch, log = console.log, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const own = new URL(base).origin === new URL(origin).origin;
  const ctx = { log, sleep };
  const session = async () => {
    const s = await login(fetchFn, base, origin, own, log);
    if (s.fail) { log(s.fail); return null; }
    return s;
  };

  let turnstileOn = false;
  const raw = await retry(async () => {
    const s = await session();
    if (!s) return { ok: false, msg: 'FAIL login', transient: false };
    turnstileOn = own && !s.ticket;
    return probe(io, base, { extraHeaders: { Origin: origin, Cookie: s.cookie } }, own ? 'AUTH_TICKET' : 'AUTH_ORIGIN');
  }, { ...ctx, label: 'raw-socket' });
  log('raw-socket:', raw.msg);
  if (!raw.ok) return 1;
  if (!own || turnstileOn) return 0;

  // A ticket is single-use: every attempt logs in again for a fresh one.
  const live = await retry(async () => {
    const s = await session();
    if (!s || !s.ticket) return { ok: false, msg: 'FAIL no ticket', transient: false };
    return probe(io, base, { extraHeaders: { Origin: origin, Cookie: s.cookie }, query: { gvn_t: s.ticket } }, 'connect');
  }, { ...ctx, label: 'ticket-socket' });
  log('ticket-socket:', live.msg);
  return live.ok ? 0 : 1;
}

module.exports = { run, retry, probe, isTransient, TRIES };

if (require.main === module) {
  const { io } = require(process.cwd() + '/node_modules/socket.io-client');
  run({ base: process.argv[2], origin: process.argv[3], io })
    .then((code) => process.exit(code))
    .catch((e) => { console.log('FAIL', e.message); process.exit(1); });
}
