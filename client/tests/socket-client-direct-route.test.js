/**
 * #415 — socket-direct route in socket-client.js.
 *
 * Pins: no `gvn_sock` cookie → `io(opts)` exactly as before; cookie → `io(url, opts)` with the
 * one-time nonce in the query (never in auth, never re-sent after fallback); fallback re-points the ONE Manager to the page origin (never a second socket),
 * on ticket refusal at any time, on the first failed connect, or after DIRECT_MAX_FAILS failed
 * reconnects of a socket that had connected; the fallback sticks for the tab.
 *
 * @jest-environment jsdom
 */

'use strict';

const fs = require('fs');
const path = require('path');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'js', 'socket-client.js'), 'utf8');

function makeSocketStub() {
  const handlers = {};
  const sock = {
    on: jest.fn((ev, fn) => { (handlers[ev] = handlers[ev] || []).push(fn); }),
    off: jest.fn(), emit: jest.fn(), disconnect: jest.fn(), connect: jest.fn(),
    io: { on: jest.fn(), uri: null, timeout: jest.fn(), opts: {} },
    auth: {},
    fire: (ev, ...a) => (handlers[ev] || []).forEach((fn) => fn(...a)),
  };
  return sock;
}

function setup({ cookie = null } = {}) {
  delete window.SocketClient;
  window.__gvnSharedClient = null;
  document.cookie.split(';').forEach((c) => { document.cookie = c.split('=')[0].trim() + '=; Max-Age=0; path=/'; });
  if (cookie) document.cookie = cookie;
  const calls = [];
  let sock;
  window.io = (...args) => { calls.push(args); sock = makeSocketStub(); const o = args[1] || args[0]; sock.auth = o.auth; sock.io.opts = { query: o.query }; return sock; };
  window.GvnSession = {
    hasBelievedSession: () => true, legacyToken: () => null,
    applyServerIdentity: jest.fn(), getUser: () => null, clearUser: jest.fn(),
  };
  // eslint-disable-next-line no-eval
  window.eval(SRC);
  const client = new window.SocketClient();
  return { calls, sock, client };
}

const routeCookie = (u = 'https://direct.example', n = 'NONCE1') =>
  `gvn_sock=${encodeURIComponent(JSON.stringify({ u, n }))}; path=/`;

beforeEach(() => { sessionStorage.clear(); });

test('no route cookie → io(opts) unchanged, no ticket', () => {
  const { calls } = setup();
  expect(calls).toHaveLength(1);
  expect(calls[0]).toHaveLength(1);
  expect(calls[0][0].auth).toEqual({ clientId: expect.any(String), page: 'lobby', roomPage: false }); // #422 page marker + F573 clientId
  expect(calls[0][0].timeout).toBe(12000);
});

test('route cookie → io(url, opts) with nonce in query, not auth, and short timeout', () => {
  const { calls } = setup({ cookie: routeCookie() });
  expect(calls[0][0]).toBe('https://direct.example');
  expect(calls[0][1].query).toEqual({ gvn_n: 'NONCE1' });
  expect(calls[0][1].auth).toEqual({ clientId: expect.any(String), page: 'lobby', roomPage: false }); // #422 page marker + F573 clientId; nonce stays out of auth
  expect(calls[0][1].withCredentials).toBe(true); // carries the direct host's HttpOnly cookie on reconnect
  expect(calls[0][1].timeout).toBe(window.SocketClient.DIRECT_TIMEOUT_MS);
  expect(calls[0][1].transports).toEqual(['websocket', 'polling']);
});

test.each([
  ['not JSON', 'gvn_sock=garbage; path=/'],
  ['non-http url', routeCookie('javascript:alert(1)')],
  ['missing nonce', `gvn_sock=${encodeURIComponent(JSON.stringify({ u: 'https://d.example' }))}; path=/`],
])('malformed cookie (%s) → CF path', (_n, cookie) => {
  const { calls } = setup({ cookie });
  expect(calls[0]).toHaveLength(1);
});

test('recent path failure in this tab → CF path even with a cookie', () => {
  sessionStorage.setItem('gvn_sock_off', String(Date.now() - 60e3));
  const { calls } = setup({ cookie: routeCookie() });
  expect(calls[0]).toHaveLength(1);
});

test('path failure older than DIRECT_OFF_MS → direct again', () => {
  sessionStorage.setItem('gvn_sock_off', String(Date.now() - 16 * 60e3));
  const { calls } = setup({ cookie: routeCookie() });
  expect(calls[0][0]).toBe('https://direct.example');
});

test('first connect fails → same socket re-pointed to origin, nonce dropped, remembered', () => {
  const { calls, sock } = setup({ cookie: routeCookie() });
  sock.fire('connect_error', new Error('timeout'));
  expect(sock.io.uri).toBe(window.location.origin);
  expect(sock.io.timeout).toHaveBeenCalledWith(12000);
  expect(sock.io.opts.query).toEqual({});
  expect(Number(sessionStorage.getItem('gvn_sock_off'))).toBeGreaterThan(Date.now() - 5000);
  expect(sock.connect).not.toHaveBeenCalled(); // transport error: retry waits for a new ticket
  expect(calls).toHaveLength(1); // never a second io()
});

test('ticket refused → fallback obtains a fresh CF ticket before reconnect', async () => {
  jest.useFakeTimers();
  window.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ ticket: 'fresh' }) });
  const { sock } = setup({ cookie: routeCookie() });
  sock.fire('connect');
  await jest.advanceTimersByTimeAsync(0);
  expect(JSON.parse(window.fetch.mock.calls[0][1].body).route).toBe('direct');
  sock.connect.mockClear();
  sock.fire('connect_error', new Error('AUTH_TICKET'));
  await jest.advanceTimersByTimeAsync(1500);
  expect(JSON.parse(window.fetch.mock.calls[1][1].body).route).toBe('cf');
  expect(sock.io.opts.query).toEqual({ gvn_t: 'fresh' });
  delete window.fetch;
  jest.useRealTimers();
  expect(sock.io.uri).toBe(window.location.origin);
  expect(sock.connect).toHaveBeenCalledTimes(1);
  // e.g. phone slept past the ticket TTL: not remembered, the next page load goes direct again
  expect(sessionStorage.getItem('gvn_sock_off')).toBeNull();
  const again = setup({ cookie: routeCookie() });
  expect(again.calls[0][0]).toBe('https://direct.example');
});

test('connected once → tolerates blips, falls back after DIRECT_MAX_FAILS in a row', () => {
  const { sock } = setup({ cookie: routeCookie() });
  const max = window.SocketClient.DIRECT_MAX_FAILS;
  sock.fire('connect');
  for (let i = 0; i < max - 1; i++) sock.fire('connect_error', new Error('xhr poll error'));
  expect(sock.io.uri).toBeNull();
  sock.fire('connect'); // a success resets the streak
  for (let i = 0; i < max - 1; i++) sock.fire('connect_error', new Error('xhr poll error'));
  expect(sock.io.uri).toBeNull();
  sock.fire('connect_error', new Error('xhr poll error'));
  expect(sock.io.uri).toBe(window.location.origin);
});

test('AUTH_TICKET never sends the user to login', () => {
  const { sock } = setup({ cookie: routeCookie() });
  sock.fire('connect_error', new Error('AUTH_TICKET'));
  expect(window.GvnSession.clearUser).not.toHaveBeenCalled();
});

describe('F631 ticket lifecycle', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    delete window.fetch;
    delete window.turnstile;
    jest.useRealTimers();
  });

  test('waits for proof, then gets a distinct ticket after a transport drop', async () => {
    window.turnstile = { render: jest.fn(() => 'widget'), remove: jest.fn() };
    window.fetch = jest.fn()
      .mockResolvedValueOnce({ status: 403, json: async () => ({ sitekey: 'public', action: 'socket_ticket' }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ ticket: 'one' }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ ticket: 'two' }) });
    const { sock, client } = setup();
    await jest.advanceTimersByTimeAsync(0);
    expect(sock.connect).not.toHaveBeenCalled();
    const [box, options] = window.turnstile.render.mock.calls[0];
    expect(options.action).toBe('socket_ticket');
    options.callback('proof');
    await jest.advanceTimersByTimeAsync(0);
    expect(box.isConnected).toBe(false);
    expect(JSON.parse(window.fetch.mock.calls[1][1].body)).toEqual({ route: 'cf', response: 'proof' });
    expect(sock.io.opts.query.gvn_t).toBe('one');
    sock.fire('connect');
    sock.fire('disconnect', 'ping timeout');
    await jest.advanceTimersByTimeAsync(1500);
    expect(sock.io.opts.query.gvn_t).toBe('two');
    expect(sock.connect).toHaveBeenCalledTimes(2);
    expect(window.turnstile.render).toHaveBeenCalledTimes(1);
    client.destroy();
  });

  // #633: a fixed box at left:50% is shrink-to-fit into half the viewport, so a phone (< 600 px)
  // squeezed the 300 px widget to ~180-195 px and its checkbox could not be seen or tapped.
  test('the challenge overlay spans the full viewport width and centres the widget', async () => {
    window.turnstile = { render: jest.fn(() => 'widget'), remove: jest.fn() };
    window.fetch = jest.fn()
      .mockResolvedValueOnce({ status: 403, json: async () => ({ sitekey: 'public', action: 'socket_ticket' }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ ticket: 'one' }) });
    const { client } = setup();
    await jest.advanceTimersByTimeAsync(0);
    const [box, options] = window.turnstile.render.mock.calls[0];
    const overlay = box.parentElement;
    expect(overlay.parentElement).toBe(document.body);
    expect(overlay.style.position).toBe('fixed');
    expect(overlay.style.left).toBe('0px');
    expect(overlay.style.right).toBe('0px');
    expect(overlay.style.display).toBe('flex');
    expect(overlay.style.justifyContent).toBe('center');
    expect(overlay.style.transform).toBe('');
    expect(overlay.style.pointerEvents).toBe('none');
    expect(box.style.pointerEvents).toBe('auto');
    options.callback('proof');
    await jest.advanceTimersByTimeAsync(0);
    expect(overlay.isConnected).toBe(false);
    client.destroy();
  });

  test('outage never opens a socket, destruction cancels the pending retry', async () => {
    window.fetch = jest.fn().mockResolvedValue({ status: 503, ok: false });
    const { sock, client } = setup();
    await jest.advanceTimersByTimeAsync(1500);
    expect(window.fetch).toHaveBeenCalledTimes(2);
    client.destroy();
    await jest.advanceTimersByTimeAsync(10000);
    expect(window.fetch).toHaveBeenCalledTimes(2);
    expect(sock.connect).not.toHaveBeenCalled();
  });
});
