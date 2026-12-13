'use strict';

/**
 * vps-deploy ws-check.js (fix-log 2026-12-13): a network failure on the PC's link (fetch failed, websocket error,
 * timeout) is retried with a fresh guest + one-time ticket; a server verdict is never retried.
 */
const { run, isTransient, TRIES } = require('../../.claude/skills/vps-deploy/ws-check');

const BASE = 'https://play.test';

/** fetch stub: guest + ticket; `fail` = how many first calls reject like undici on a dropped TCP connect. */
function fakeFetch({ fail = 0, ticketStatus = 200 } = {}) {
  let n = 0;
  const calls = [];
  const fn = jest.fn(async (url) => {
    calls.push(url);
    if (n++ < fail) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ETIMEDOUT' } });
    if (url.endsWith('/api/auth/guest')) return { status: 200, headers: { getSetCookie: () => ['sid=s1; Path=/'] } };
    return { status: ticketStatus, json: async () => (ticketStatus === 200 ? { ticket: `t${calls.length}` } : { sitekey: 'k' }) };
  });
  fn.calls = calls;
  return fn;
}

/** socket.io-client stub: each new socket takes the next outcome ('connect' or an error message). */
function fakeIo(outcomes) {
  const seen = [];
  const io = jest.fn((_base, opts) => {
    const handlers = {};
    const outcome = outcomes.shift();
    seen.push({ opts, outcome });
    setImmediate(() => (outcome === 'connect' ? handlers.connect() : handlers.connect_error(new Error(outcome))));
    return { on: (ev, fn) => { handlers[ev] = fn; }, close: () => {} };
  });
  io.seen = seen;
  return io;
}

const quiet = { log: () => {}, sleep: async () => {} };

describe('ws-check retries network failures only', () => {
  test('classifies network failures vs server verdicts', () => {
    for (const m of ['fetch failed ETIMEDOUT', 'websocket error', 'FAIL TIMEOUT (expected connect)', 'xhr poll error']) expect(isTransient(m)).toBe(true);
    for (const m of ['AUTH_TICKET', 'AUTH_ORIGIN', 'AUTH_INVALID', 'SOCKET CONNECTED']) expect(isTransient(m)).toBe(false);
  });

  test('all green on the first try', async () => {
    const io = fakeIo(['AUTH_TICKET', 'connect']);
    expect(await run({ base: BASE, origin: BASE, io, fetchFn: fakeFetch(), ...quiet })).toBe(0);
    expect(io.seen[1].opts.query.gvn_t).toBeTruthy();
  });

  test('a websocket error on the ticketed socket is retried with a fresh ticket, then passes', async () => {
    const io = fakeIo(['AUTH_TICKET', 'websocket error', 'connect']);
    const fetchFn = fakeFetch();
    expect(await run({ base: BASE, origin: BASE, io, fetchFn, ...quiet })).toBe(0);
    expect(io.seen[1].opts.query.gvn_t).not.toBe(io.seen[2].opts.query.gvn_t); // one-time ticket re-issued
  });

  test('fetch failed before any socket is retried', async () => {
    const io = fakeIo(['AUTH_TICKET', 'connect']);
    expect(await run({ base: BASE, origin: BASE, io, fetchFn: fakeFetch({ fail: 2 }), ...quiet })).toBe(0);
  });

  test(`network failure ${TRIES}x still fails, and says so`, async () => {
    const log = jest.fn();
    const io = fakeIo(['AUTH_TICKET', ...Array(TRIES).fill('websocket error')]);
    expect(await run({ base: BASE, origin: BASE, io, fetchFn: fakeFetch(), log, sleep: async () => {} })).toBe(1);
    expect(log.mock.calls.at(-1).join(' ')).toMatch(/ticket-socket: FAIL .*network failure 3x/);
  });

  test('a server verdict is never retried: ticketed socket refused AUTH_TICKET fails at once', async () => {
    const io = fakeIo(['AUTH_TICKET', 'AUTH_TICKET', 'connect']);
    expect(await run({ base: BASE, origin: BASE, io, fetchFn: fakeFetch(), ...quiet })).toBe(1);
    expect(io).toHaveBeenCalledTimes(2);
  });

  test('raw socket that connects without a ticket is a gate failure, not retried', async () => {
    const io = fakeIo(['connect', 'connect']);
    expect(await run({ base: BASE, origin: BASE, io, fetchFn: fakeFetch(), ...quiet })).toBe(1);
    expect(io).toHaveBeenCalledTimes(1);
  });

  test('Turnstile on: raw AUTH_TICKET is the pass, no ticketed socket', async () => {
    const io = fakeIo(['AUTH_TICKET']);
    expect(await run({ base: BASE, origin: BASE, io, fetchFn: fakeFetch({ ticketStatus: 403 }), ...quiet })).toBe(0);
    expect(io).toHaveBeenCalledTimes(1);
  });

  test('foreign origin: AUTH_ORIGIN passes, no ticket fetched', async () => {
    const io = fakeIo(['AUTH_ORIGIN']);
    const fetchFn = fakeFetch();
    expect(await run({ base: BASE, origin: 'https://evil.example', io, fetchFn, ...quiet })).toBe(0);
    expect(fetchFn.calls.some((u) => u.includes('socket-ticket'))).toBe(false);
  });
});
