/**
 * shared/js/socket-client.js + session.js — guards ported from v1's client/tests (B672, deleted by ba638961):
 * #131 connect options, #415 direct route, #631 ticket, F572 enter/detach, #435 liveness, #472 onReconnect,
 * #367/F525 banner, #434 re-upgrade, #227 server disconnect, F573/B576 tabs, #206 kick, #102 completeLogin.
 * #728 quick reconnect, #731 first ticket from the page's head.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { raw } from './css-sheets';
import { fakeSocket, loadShared, stubLocation, type FakeSocket } from './fake-socket';

const w = window as any;
const USER = { userId: 'u1', displayName: 'Alice', isGuest: false };

let SC: any;
let Session: any;
let clients: any[] = [];
let ioCalls: any[][] = [];
let sock: FakeSocket;
let loc: ReturnType<typeof stubLocation>;

beforeEach(async () => {
  vi.useFakeTimers();
  localStorage.clear();
  sessionStorage.clear();
  ({ SocketClient: SC, GvnSession: Session } = await loadShared());
  Session.setUser(USER);
  clients = [];
  ioCalls = [];
  loc = stubLocation('/');
  vi.stubGlobal('t', (k: string, v?: { n?: number; max?: number }) => (v ? `${k}:${v.n ?? v.max}` : k));
  vi.stubGlobal('io', (...args: any[]) => {
    ioCalls.push(args);
    sock = fakeSocket();
    const opts = args[args.length - 1];
    sock.auth = opts.auth;
    sock.io.opts = { query: opts.query };
    return sock;
  });
});

afterEach(() => {
  for (const c of clients) c.destroy();
  w.__gvnSharedClient = null;
  w.__gvnTicket = null;
  document.cookie = 'gvn_sock=; Max-Age=0; path=/';
  document.body.innerHTML = '';
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Skip the HTTP ticket: opening the socket is just `connect()`. Not used by the ticket tests. */
const noTicket = () => vi.spyOn(SC.prototype, '_openWithTicket').mockImplementation(function (this: any) {
  this.socket?.connect(); // no `connected` check of its own: the callers' guards are what is tested
});
/** A client on a page, with the ticket step skipped. */
function open(url = '/') {
  loc = stubLocation(url);
  noTicket();
  const client = new SC();
  clients.push(client);
  return client;
}
const hidden = (v: boolean) => vi.spyOn(document, 'hidden', 'get').mockReturnValue(v);
const tick = (ms: number) => vi.advanceTimersByTime(ms);

describe('#131 connect options', () => {
  const opts = () => ioCalls[0]![0];

  test('explicit connect timeout between the 7 s and 15 s SYN-retransmit rungs', () => {
    open();
    expect(opts().timeout).toBe(12000);
    expect(opts().timeout).toBeGreaterThan(10000);
    expect(opts().timeout).toBeLessThan(15000);
  });

  test('websocket first with fallback; every attempt waits for a ticket', () => {
    open();
    expect(opts().transports).toEqual(['websocket', 'polling']);
    expect(opts().tryAllTransports).toBe(true);
    expect(opts().autoConnect).toBe(false);
    expect(opts().reconnection).toBe(false);
  });

  test('cookie auth; a leftover pre-#68 token is never sent over the socket', () => {
    vi.spyOn(Session, 'legacyToken').mockReturnValue('legacy-jwt');
    open();
    expect(opts().withCredentials).toBe(true);
    expect(opts().auth).toEqual({ clientId: expect.any(String), page: 'lobby', roomPage: false });
  });

  test('no believed session: to login without opening a socket', () => {
    Session.clearUser();
    open();
    expect(ioCalls).toHaveLength(0);
    expect(loc.replace).toHaveBeenCalledWith('login.html');
  });
});

describe('handshake names the page and its board (#422, #492, #567, F573)', () => {
  test.each([
    ['/', 'lobby'], ['/index.html', 'lobby'], ['/en', 'lobby'], ['/en/', 'lobby'], ['/classroom', 'lobby'],
    ['/room', 'room'], ['/room.html', 'room'], ['/en/room', 'room'], ['/room.html/x', 'lobby'],
    ['/tournament', 'tournament'], ['/en/tournament', 'tournament'], ['/tournament-match', 'tmatch'],
    ['/tournament-match.html/x', 'lobby'],
  ])('%s → %s', (path, page) => {
    open(path);
    expect(ioCalls[0]![0].auth.page).toBe(page);
    expect(ioCalls[0]![0].auth.roomPage).toBe(page === 'room');
  });

  test.each([
    ['/room?id=%23A3F', { roomId: '#A3F' }],
    ['/room', {}],
    ['/?id=x', {}],
    ['/tournament-match?tournamentId=t1&pairingId=p1', { tmatchPairingId: 'p1' }],
    ['/tournament-match?tournamentId=t1', {}],
    ['/tournament?pairingId=p1', {}],
  ])('%s → board %o', (url, board) => {
    open(url);
    const { clientId, page, roomPage, ...rest } = ioCalls[0]![0].auth;
    expect(rest).toEqual(board);
  });

  test('clientId: one per client, kept across a reconnect, which is flagged', () => {
    open();
    const first = sock;
    const id = first.auth.clientId;
    open();
    expect(id).toEqual(expect.any(String));
    expect(sock.auth.clientId).not.toBe(id);
    first.fire('connect');
    first.fire('disconnect', 'transport close');
    tick(1500);
    expect(first.auth).toMatchObject({ clientId: id, reconnect: true });
  });

  test('presence: the lobby reports it on connect, the room page leaves it to the room (#492)', () => {
    const reports = (url: string) => {
      open(url);
      sock.connected = true;
      sock.fire('connect');
      return sock.emit.mock.calls.filter(([ev]: [string]) => ev === 'presence:set').length;
    };
    expect(reports('/')).toBe(1);
    expect(reports('/room?id=r1')).toBe(0);
  });
});

describe('#415 direct route', () => {
  const cookie = (v: string) => { document.cookie = `gvn_sock=${v}; path=/`; };
  const route = (u = 'https://direct.example', n = 'NONCE1') => cookie(encodeURIComponent(JSON.stringify({ u, n })));
  const refuse = (msg: string) => sock.fire('connect_error', new Error(msg));

  test('no cookie: io(opts) only', () => {
    open();
    expect(ioCalls[0]).toHaveLength(1);
  });

  test('cookie: io(url, opts), nonce in the query and not in auth, short timeout', () => {
    route();
    open();
    const [url, o] = ioCalls[0]!;
    expect(url).toBe('https://direct.example');
    expect(o.query).toEqual({ gvn_n: 'NONCE1' });
    expect(o.auth).toEqual({ clientId: expect.any(String), page: 'lobby', roomPage: false });
    expect(o.withCredentials).toBe(true);
    expect(o.timeout).toBe(SC.DIRECT_TIMEOUT_MS);
  });

  test.each([
    ['not JSON', 'garbage'],
    ['non-http url', encodeURIComponent(JSON.stringify({ u: 'javascript:alert(1)', n: 'n' }))],
    ['missing nonce', encodeURIComponent(JSON.stringify({ u: 'https://d.example' }))],
  ])('malformed cookie (%s): normal path', (_n, value) => {
    cookie(value);
    open();
    expect(ioCalls[0]).toHaveLength(1);
  });

  test.each([[60_000, 1], [16 * 60_000, 2]])('path failed %i ms ago → io() gets %i argument(s)', (ago, args) => {
    sessionStorage.setItem('gvn_sock_off', String(Date.now() - ago));
    route();
    open();
    expect(ioCalls[0]).toHaveLength(args);
  });

  test('first connect fails: the same socket is re-pointed to the origin, nonce dropped, remembered', () => {
    route();
    open();
    refuse('timeout');
    expect(sock.io.uri).toBe('http://localhost');
    expect(sock.io.timeout).toHaveBeenCalledWith(12000);
    expect(sock.io.opts.query).toEqual({});
    expect(Number(sessionStorage.getItem('gvn_sock_off'))).toBe(Date.now());
    expect(ioCalls).toHaveLength(1);
  });

  test('connected once: blips tolerated, falls back after DIRECT_MAX_FAILS in a row', () => {
    route();
    open();
    const blips = (n: number) => { for (let i = 0; i < n; i++) refuse('xhr poll error'); };
    sock.fire('connect');
    blips(SC.DIRECT_MAX_FAILS - 1);
    sock.fire('connect'); // a success resets the streak
    blips(SC.DIRECT_MAX_FAILS - 1);
    expect(sock.io.uri).toBeNull();
    blips(1);
    expect(sock.io.uri).toBe('http://localhost');
  });

  test('refused ticket: back to the normal path with a fresh ticket, not remembered, never to login', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ticket: 'fresh' }) });
    vi.stubGlobal('fetch', fetch);
    route();
    const client = new SC();
    clients.push(client);
    sock.fire('connect');
    await vi.advanceTimersByTimeAsync(0);
    expect(JSON.parse(fetch.mock.calls[0]![1].body).route).toBe('direct');
    sock.connect.mockClear();
    refuse('AUTH_TICKET');
    await vi.advanceTimersByTimeAsync(1500);
    expect(JSON.parse(fetch.mock.calls[1]![1].body).route).toBe('cf');
    expect(sock.io.opts.query).toEqual({ gvn_t: 'fresh' });
    expect(sock.io.uri).toBe('http://localhost');
    expect(sock.connect).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem('gvn_sock_off')).toBeNull();
    expect(Session.getUser()).not.toBeNull();
    expect(loc.replace).not.toHaveBeenCalled();
  });
});

describe('#631 ticket', () => {
  const ok = (ticket: string) => ({ ok: true, json: async () => ({ ticket }) });
  const challenge = { status: 403, json: async () => ({ sitekey: 'public', action: 'socket_ticket' }) };
  const make = () => { const c = new SC(); clients.push(c); return c; };
  const widget = () => {
    const turnstile = { render: vi.fn((..._a: any[]) => 'widget'), remove: vi.fn() };
    vi.stubGlobal('turnstile', turnstile);
    return turnstile;
  };

  test('waits for the proof, then takes a new ticket after a drop', async () => {
    const turnstile = widget();
    const fetch = vi.fn().mockResolvedValueOnce(challenge).mockResolvedValueOnce(ok('one')).mockResolvedValueOnce(ok('two'));
    vi.stubGlobal('fetch', fetch);
    make();
    await vi.advanceTimersByTimeAsync(0);
    expect(sock.connect).not.toHaveBeenCalled();
    const [box, options] = turnstile.render.mock.calls[0]!;
    expect(options.action).toBe('socket_ticket');
    options.callback('proof');
    await vi.advanceTimersByTimeAsync(0);
    expect(box.isConnected).toBe(false);
    expect(JSON.parse(fetch.mock.calls[1]![1].body)).toEqual({ route: 'cf', response: 'proof' });
    expect(sock.io.opts.query.gvn_t).toBe('one');
    sock.fire('connect');
    sock.fire('disconnect', 'ping timeout');
    await vi.advanceTimersByTimeAsync(1500);
    expect(sock.io.opts.query.gvn_t).toBe('two');
    expect(sock.connect).toHaveBeenCalledTimes(2);
    expect(turnstile.render).toHaveBeenCalledTimes(1);
  });

  // #633: a fixed box at left:50% shrinks to half a phone's width and hid the widget's checkbox.
  test('the challenge overlay spans the viewport, centres the widget and lets clicks through', async () => {
    const turnstile = widget();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(challenge).mockResolvedValueOnce(ok('one')));
    make();
    await vi.advanceTimersByTimeAsync(0);
    const [box, options] = turnstile.render.mock.calls[0]!;
    const overlay = box.parentElement as HTMLElement;
    expect(overlay.parentElement).toBe(document.body);
    expect(overlay.style).toMatchObject({ position: 'fixed', left: '0px', right: '0px', display: 'flex', justifyContent: 'center', transform: '', pointerEvents: 'none' });
    expect(box.style.pointerEvents).toBe('auto');
    options.callback('proof');
    await vi.advanceTimersByTimeAsync(0);
    expect(overlay.isConnected).toBe(false);
  });

  test('outage: no socket opened, retries, destroy cancels them', async () => {
    const fetch = vi.fn().mockResolvedValue({ status: 503, ok: false });
    vi.stubGlobal('fetch', fetch);
    const client = make();
    await vi.advanceTimersByTimeAsync(1500);
    expect(fetch).toHaveBeenCalledTimes(2);
    client.destroy();
    await vi.advanceTimersByTimeAsync(10000);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(sock.connect).not.toHaveBeenCalled();
  });
});

describe("#731 the page's head asks for the first ticket (public/js/early-ticket.js)", () => {
  const HEAD = raw('../public/js/early-ticket.js');
  const ok = (ticket: string) => ({ ok: true, status: 200, json: async () => ({ ticket }) });
  const make = () => { const c = new SC(); clients.push(c); return c; };
  const DIRECT = `gvn_sock=${encodeURIComponent(JSON.stringify({ u: 'https://direct.example.test', n: 'nonce' }))}; path=/`;
  let fetch: ReturnType<typeof vi.fn>;
  beforeEach(() => { fetch = vi.fn(async () => ok('own')); vi.stubGlobal('fetch', fetch); });
  const head = () => (0, eval)(HEAD);
  const routes = () => fetch.mock.calls.map(([, o]: any) => JSON.parse(o.body).route);

  test('one request per page load: the socket opens with the answer the head got', async () => {
    fetch.mockResolvedValueOnce(ok('early'));
    head();
    expect(fetch.mock.calls[0]).toMatchObject(['/api/socket-ticket', { method: 'POST', credentials: 'same-origin' }]);
    make();
    await vi.advanceTimersByTimeAsync(0);
    expect(sock.connect).toHaveBeenCalledTimes(1);
    expect(sock.io.opts.query.gvn_t).toBe('early');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test('it is good for one connection: the next one asks for its own', async () => {
    fetch.mockResolvedValueOnce(ok('early'));
    head();
    make();
    await vi.advanceTimersByTimeAsync(0);
    sock.fire('connect_error', new Error('timeout'));
    await vi.advanceTimersByTimeAsync(1500);
    expect(sock.io.opts.query.gvn_t).toBe('own');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test.each([
    ['is for the other route', { route: 'direct', age: 0, res: async () => ok('early') }],
    ['may expire before the socket arrives', { route: 'cf', age: 20_000, res: async () => ok('early') }],
    ['was lost on the way', { route: 'cf', age: 0, res: async () => { throw new TypeError('Failed to fetch'); } }],
  ])('the app asks by itself, at once, when the early answer %s', async (_n, { route, age, res }) => {
    w.__gvnTicket = { route, at: Date.now() - age, res: res() };
    make();
    await vi.advanceTimersByTimeAsync(0);
    expect(sock.io.opts.query.gvn_t).toBe('own');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test('a challenge sent to the head is shown by the app', async () => {
    const turnstile = { render: vi.fn((..._a: any[]) => 'widget'), remove: vi.fn() };
    vi.stubGlobal('turnstile', turnstile);
    fetch.mockResolvedValueOnce({ status: 403, json: async () => ({ sitekey: 'public', action: 'socket_ticket' }) });
    head();
    make();
    await vi.advanceTimersByTimeAsync(0);
    turnstile.render.mock.calls[0]![1].callback('proof');
    await vi.advanceTimersByTimeAsync(0);
    expect(JSON.parse(fetch.mock.calls[1]![1].body)).toEqual({ route: 'cf', response: 'proof' });
    expect(sock.io.opts.query.gvn_t).toBe('own');
  });

  test.each([
    ['no direct route', () => {}, 'cf'],
    ['direct route', () => { document.cookie = DIRECT; }, 'direct'],
    ['direct route that failed in this tab a moment ago', () => { document.cookie = DIRECT; sessionStorage.setItem(SC.DIRECT_OFF_KEY, String(Date.now() - 1000)); }, 'cf'],
    ['direct route that failed long ago', () => { document.cookie = DIRECT; sessionStorage.setItem(SC.DIRECT_OFF_KEY, String(Date.now() - SC.DIRECT_OFF_MS - 1)); }, 'direct'],
  ])('it asks for the route the app will take: %s', async (_n, given, route) => {
    given();
    head();
    make();
    await vi.advanceTimersByTimeAsync(0);
    expect(routes()).toEqual([route]); // the app took it, so it chose the same route
    expect(sock.connect).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['signed out', () => localStorage.clear()],
    ['an old token has to be exchanged first', () => localStorage.setItem('gvn_token', 'x.y.z')],
    ['kicked: the page shows the notice and opens no socket', () => sessionStorage.setItem('gvn_kicked_notice', '1')],
    ['the app was faster', () => { w.__gvnSharedClient = {}; }],
    ['storage is blocked', () => { vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('denied', 'SecurityError'); }); }],
  ])('no request: %s', (_n, given) => {
    given();
    expect(head).not.toThrow();
    expect(fetch).not.toHaveBeenCalled();
    expect(w.__gvnTicket ?? null).toBeNull();
  });
});

describe('F572 enter / detach', () => {
  const on = (auth: Record<string, unknown>, connected = true) => {
    const client = open();
    Object.assign(sock, { auth: { ...auth }, connected });
    sock.emit.mockClear();
    return client;
  };

  test.each([
    ['room', { roomPage: true, roomId: '#A1', reconnect: true }, [['room:detach']]],
    ['room page before its room is known', { roomPage: true, reconnect: true }, [['room:detach']]],
    ['match', { roomPage: false, tmatchPairingId: 'p1', reconnect: true }, [['tmatch:unsubscribe', { pairingId: 'p1' }]]],
    ['no board', { roomPage: false, reconnect: true }, []],
  ])('detach from %s, once', (_c, auth, emits) => {
    const client = on(auth);
    client.detach();
    client.detach();
    expect(sock.emit.mock.calls).toEqual(emits);
    expect(sock.auth).toEqual({ roomPage: false, reconnect: true });
  });

  test('detach while offline only changes the next handshake', () => {
    const client = on({ roomPage: true, roomId: '#A1' }, false);
    client.detach();
    expect(sock.emit).not.toHaveBeenCalled();
    expect(sock.auth).toEqual({ roomPage: false });
  });

  test.each([
    ['a room from no board', { roomPage: false }, { roomId: '#B2' }, [['room:join', { roomId: '#B2' }]], { roomPage: true, roomId: '#B2' }],
    ['the same room again: no detach', { roomPage: true, roomId: '#B2' }, { roomId: '#B2' }, [['room:join', { roomId: '#B2' }]], { roomPage: true, roomId: '#B2' }],
    ['a match from a room', { roomPage: true, roomId: '#B2' }, { tournamentId: 't1', pairingId: 'p1' },
      [['room:detach'], ['tmatch:subscribe', { tournamentId: 't1', pairingId: 'p1' }]], { roomPage: false, tmatchPairingId: 'p1' }],
  ])('enter %s', (_c, auth, place, emits, after) => {
    const client = on(auth);
    client.enter(place);
    expect(sock.emit.mock.calls).toEqual(emits);
    expect(sock.auth).toEqual(after);
  });
});

describe('#435 liveness probe', () => {
  function live() {
    const client = open();
    const engine = { close: vi.fn() };
    sock.connected = true;
    sock.io.engine = engine;
    return { client, engine };
  }
  const every = () => tick(SC.LIVENESS_EVERY_MS);

  test('net:ping with an ack deadline; a dead path is found within 10 s', () => {
    live();
    every();
    expect(sock.pings).toHaveLength(1);
    // the server's wrappedOn turns a bare ack fn into {}: a payload is required
    expect(sock.pings[0]).toMatchObject({ ev: 'net:ping', ms: SC.LIVENESS_ACK_MS, data: {} });
    expect(SC.LIVENESS_EVERY_MS + SC.LIVENESS_ACK_MS).toBeLessThanOrEqual(10000);
  });

  test('#728 direct route: a shorter deadline, until the tab falls back to Cloudflare', () => {
    document.cookie = `gvn_sock=${encodeURIComponent(JSON.stringify({ u: 'https://direct.example', n: 'N1' }))}; path=/`;
    const { client } = live();
    every();
    expect(sock.pings[0]!.ms).toBe(SC.LIVENESS_ACK_DIRECT_MS);
    expect(SC.LIVENESS_ACK_DIRECT_MS).toBeGreaterThan(1400); // three TCP retransmissions: 0.2 + 0.4 + 0.8 s
    sock.pings[0]!.cb(null);
    client._fallbackToCf(true);
    every();
    expect(sock.pings[1]!.ms).toBe(SC.LIVENESS_ACK_MS);
  });

  test('acked: engine stays open and the next probe goes out', () => {
    const { engine } = live();
    every();
    sock.pings[0]!.cb(null);
    every();
    expect(engine.close).not.toHaveBeenCalled();
    expect(sock.pings).toHaveLength(2);
  });

  test('no ack: engine closed, no second io()', () => {
    const { engine } = live();
    every();
    sock.pings[0]!.cb(new Error('timeout'));
    expect(engine.close).toHaveBeenCalledTimes(1);
    expect(ioCalls).toHaveLength(1);
  });

  test('one probe in flight at a time', () => {
    live();
    tick(SC.LIVENESS_EVERY_MS * 3);
    expect(sock.pings).toHaveLength(1);
  });

  test('ack error after a disconnect, or from a replaced engine: nothing closed', () => {
    const { engine } = live();
    every();
    sock.connected = false;
    sock.pings[0]!.cb(new Error('disconnected'));
    sock.connected = true;
    every();
    const fresh = { close: vi.fn() };
    sock.io.engine = fresh;
    sock.pings[1]!.cb(new Error('timeout'));
    expect(engine.close).not.toHaveBeenCalled();
    expect(fresh.close).not.toHaveBeenCalled();
  });

  test('disconnected or hidden: no probe; becoming visible probes at once', () => {
    live();
    sock.connected = false;
    every();
    sock.connected = true;
    const h = hidden(true);
    every();
    expect(sock.pings).toHaveLength(0);
    h.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(sock.pings).toHaveLength(1);
  });

  test('destroy() stops probing', () => {
    const { client } = live();
    client.destroy();
    sock.connected = true; // even a socket that claims to be up is not probed
    tick(SC.LIVENESS_EVERY_MS * 2);
    expect(sock.pings).toHaveLength(0);
  });
});

test('#472 onReconnect: not on the first connect, once per connect after a drop (graceful restart included)', () => {
  const client = open();
  const cb = vi.fn();
  client.onReconnect(cb);
  sock.fire('connect');
  expect(cb).not.toHaveBeenCalled();
  sock.fire('disconnect', 'io server disconnect');
  sock.fire('connect');
  sock.fire('connect');
  expect(cb).toHaveBeenCalledTimes(1);
  sock.fire('disconnect', 'transport close');
  sock.fire('connect');
  expect(cb).toHaveBeenCalledTimes(2);
});

describe('status banner (#367, F525)', () => {
  function banner() {
    const client = open();
    const el = document.createElement('div');
    client.bindStatusBanner(el);
    const shown = () => el.classList.contains('visible');
    return { client, el, shown };
  }

  test('a blip that reconnects within 8 s never shows it', () => {
    const { shown } = banner();
    expect(SC.BANNER_DELAY_MS).toBe(8000);
    sock.fire('disconnect', 'transport close');
    tick(7999);
    expect(shown()).toBe(false);
    sock.fire('connect');
    tick(20000);
    expect(shown()).toBe(false);
  });

  test('a long drop shows the latest status, updates in place, hides on connect', () => {
    const { client, el, shown } = banner();
    vi.spyOn(SC.prototype, '_retry').mockImplementation(() => {}); // the attempts are set by hand
    sock.fire('disconnect', 'transport close');
    client._setStatus('reconnecting', 2);
    tick(8000);
    expect(shown()).toBe(true);
    expect(el.textContent).toBe('conn.reconnecting_attempt:2');
    client._setStatus('reconnecting', 3);
    expect(el.textContent).toBe('conn.reconnecting_attempt:3');
    sock.fire('connect');
    expect(shown()).toBe(false);
  });

  test('a second drop restarts the full delay', () => {
    const { el, shown } = banner();
    // Keep the retry from replacing the "disconnected" text.
    vi.spyOn(SC.prototype, '_retry').mockImplementation(() => {});
    sock.fire('disconnect', 'transport close');
    tick(5000);
    sock.fire('connect');
    sock.fire('disconnect', 'transport close');
    tick(5000);
    expect(shown()).toBe(false);
    tick(3000);
    expect(shown()).toBe(true);
    expect(el.textContent).toBe('conn.disconnected_retrying');
  });

  test('server:restarting shows at once, stays through drop and retries; a later drop reads as ordinary', () => {
    const { el, shown } = banner();
    sock.fire('server:restarting', { resumable: true });
    expect(shown()).toBe(true);
    expect(el.textContent).toBe('conn.server_restarting');
    sock.fire('disconnect', 'io server disconnect');
    tick(9000);
    expect(el.textContent).toBe('conn.server_restarting');
    sock.fire('connect');
    expect(shown()).toBe(false);
    vi.spyOn(SC.prototype, '_retry').mockImplementation(() => {});
    sock.fire('disconnect', 'transport close');
    tick(8000);
    expect(el.textContent).toBe('conn.disconnected_retrying');
  });
});

describe('#434 leave a stuck long-polling transport', () => {
  const engineOf = (name: string) => ({ transport: { name }, close: vi.fn() });
  function setup(transport = 'polling') {
    const client = open();
    const socket = sock;
    socket.autoAck = true;
    const connect = (name: string) => {
      const engine = engineOf(name);
      socket.io.engine = engine;
      socket.connected = true;
      socket.fire('connect');
      return engine;
    };
    return { client, socket, engine: connect(transport), connect };
  }
  const delay = (i = 0) => SC.REUPGRADE_DELAYS_MS[i] as number;

  test('polling: closed after the first delay, not before', () => {
    const { engine } = setup();
    tick(delay() - 1);
    expect(engine.close).not.toHaveBeenCalled();
    tick(1);
    expect(engine.close).toHaveBeenCalledTimes(1);
  });

  test('websocket, or upgraded on its own before the timer: left alone', () => {
    const ws = setup('websocket');
    const up = setup('polling');
    up.engine.transport = { name: 'websocket' };
    tick(60 * 60_000);
    expect(ws.engine.close).not.toHaveBeenCalled();
    expect(up.engine.close).not.toHaveBeenCalled();
  });

  test('replaced engine, disconnected or destroyed: nothing', () => {
    const replaced = setup();
    replaced.socket.io.engine = engineOf('polling');
    const down = setup();
    down.socket.connected = false;
    const gone = setup();
    gone.client.destroy();
    tick(delay());
    for (const s of [replaced, down, gone]) expect(s.engine.close).not.toHaveBeenCalled();
  });

  test('hidden tab: waits, closes once visible', () => {
    const { engine } = setup();
    const h = hidden(true);
    tick(delay() + SC.REUPGRADE_RECHECK_MS * 3);
    expect(engine.close).not.toHaveBeenCalled();
    h.mockReturnValue(false);
    tick(SC.REUPGRADE_RECHECK_MS);
    expect(engine.close).toHaveBeenCalledTimes(1);
  });

  test('page says not quiet, or its hook throws: waits', () => {
    const { client, engine } = setup();
    client.quietReconnectOk = () => false;
    tick(delay() + SC.REUPGRADE_RECHECK_MS * 2);
    client.quietReconnectOk = () => { throw new Error('x'); };
    tick(SC.REUPGRADE_RECHECK_MS);
    expect(engine.close).not.toHaveBeenCalled();
    client.quietReconnectOk = () => true;
    tick(SC.REUPGRADE_RECHECK_MS);
    expect(engine.close).toHaveBeenCalledTimes(1);
  });

  test('liveness probe awaiting its ack: waits for the next recheck', () => {
    const { socket, engine } = setup();
    socket.autoAck = false;
    tick(delay());
    expect(socket.pings).toHaveLength(1);
    expect(engine.close).not.toHaveBeenCalled();
    socket.autoAck = true;
    socket.pings[0]!.cb(null);
    tick(SC.REUPGRADE_RECHECK_MS);
    expect(engine.close).toHaveBeenCalledTimes(1);
  });

  test('delays grow, then it gives up (websocket really blocked); the list is short', () => {
    const { connect, engine } = setup();
    let current = engine;
    for (const ms of SC.REUPGRADE_DELAYS_MS as number[]) {
      tick(ms - 1);
      expect(current.close).not.toHaveBeenCalled();
      tick(1);
      expect(current.close).toHaveBeenCalledTimes(1);
      current = connect('polling');
    }
    tick(24 * 60 * 60_000);
    expect(current.close).not.toHaveBeenCalled();
    expect(SC.REUPGRADE_DELAYS_MS.length).toBeLessThanOrEqual(3);
    expect(delay()).toBeGreaterThanOrEqual(10000);
  });

  test('a websocket connect resets the delays', () => {
    const { connect } = setup();
    tick(delay(0));
    connect('polling');
    tick(delay(1));
    connect('websocket');
    const again = connect('polling');
    tick(delay(0));
    expect(again.close).toHaveBeenCalledTimes(1);
  });
});

describe('#227 reconnect after a drop', () => {
  function connected() {
    const client = open();
    sock.connect.mockClear();
    sock.fire('connect');
    return client;
  }

  test('io server disconnect: connect() after 1–5 s, flagged as a reconnect', () => {
    connected();
    sock.fire('disconnect', 'io server disconnect');
    tick(999);
    expect(sock.connect).not.toHaveBeenCalled();
    tick(4001);
    expect(sock.connect).toHaveBeenCalledTimes(1);
    expect(sock.auth.reconnect).toBe(true);
  });

  test.each([['transport close', 1], ['ping timeout', 1], ['io client disconnect', 0]])('%s → %i retry', (reason, n) => {
    connected();
    sock.fire('disconnect', reason);
    tick(10000);
    expect(sock.connect).toHaveBeenCalledTimes(n);
  });

  test('already back when the timer fires: no second connect', () => {
    connected();
    sock.fire('disconnect', 'io server disconnect');
    sock.connected = true;
    tick(10000);
    expect(sock.connect).not.toHaveBeenCalled();
  });
});

describe('#728 quick attempt with the leftover ticket', () => {
  const quick = () => SC.RESUME_DELAY_MS + SC.RESUME_JITTER_MS;
  let fetch: ReturnType<typeof vi.fn>;
  /** Connected and admitted, holding the ticket the server hands out; the ticket request itself is not stubbed. */
  async function admitted(leftover: unknown = { ticket: 'left', ttl: 120_000 }) {
    fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ticket: 'posted' }) });
    vi.stubGlobal('fetch', fetch);
    const client = new SC();
    clients.push(client);
    await vi.advanceTimersByTimeAsync(0);
    sock.fire('connect');
    if (leftover) sock.fire('session:ticket', leftover);
    fetch.mockClear();
    sock.connect.mockClear();
    return client;
  }
  const drop = (reason = 'transport close') => sock.fire('disconnect', reason);
  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const ping = () => sock.io.on.mock.calls.find((c: any[]) => c[0] === 'ping')![1]();

  test('a drop: back within the jitter window, flagged as a reconnect, no ticket request', async () => {
    await admitted();
    drop();
    await wait(SC.RESUME_DELAY_MS - 1);
    expect(sock.connect).not.toHaveBeenCalled(); // never a synchronous stampede
    await wait(SC.RESUME_JITTER_MS + 1);
    expect(sock.connect).toHaveBeenCalledTimes(1);
    expect(sock.io.opts.query.gvn_t).toBe('left');
    expect(sock.auth.reconnect).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
    expect(quick()).toBeLessThan(1000); // the point of it: ahead of the old first wait
  });

  test.each(['websocket error', 'timeout', 'AUTH_TICKET'])('it is refused at once (%s): the usual loop from its first step, with a requested ticket', async (why) => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    await admitted();
    drop();
    await wait(SC.RESUME_DELAY_MS);
    sock.fire('connect_error', new Error(why));
    await wait(999);
    expect(sock.connect).toHaveBeenCalledTimes(1);
    await wait(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(sock.connect).toHaveBeenCalledTimes(2);
    expect(sock.io.opts.query.gvn_t).toBe('posted');
    // and only once: the next failure goes on with the loop, not with another quick attempt
    sock.fire('connect_error', new Error(why));
    await wait(1999);
    expect(sock.connect).toHaveBeenCalledTimes(2);
    await wait(1);
    expect(sock.connect).toHaveBeenCalledTimes(3);
  });

  test.each([['direct', true], ['cf', false]])('the quick attempt on %s: short timeout %s, and only for that attempt', async (route, short) => {
    if (route === 'direct') document.cookie = `gvn_sock=${encodeURIComponent(JSON.stringify({ u: 'https://direct.example', n: 'N1' }))}; path=/`;
    await admitted();
    sock.io.timeout.mockClear();
    let during: unknown = 'untouched';
    sock.connect.mockImplementation(() => { during = sock.io.timeout.mock.lastCall?.[0] ?? 'untouched'; });
    drop();
    await wait(quick());
    expect(sock.connect).toHaveBeenCalledTimes(1);
    expect(during).toBe(short ? SC.RESUME_DIRECT_TIMEOUT_MS : 'untouched');
    expect(sock.io.timeout.mock.lastCall?.[0]).toBe(short ? SC.DIRECT_TIMEOUT_MS : undefined);
    expect(SC.RESUME_DIRECT_TIMEOUT_MS).toBeGreaterThan(1000); // one lost connection request is repeated after 1 s: let that one land
    expect(SC.RESUME_DIRECT_TIMEOUT_MS).toBeLessThan(3000); // and do not sit out the next one
  });

  // The second step is 2000 ms, counted from the start of the attempt that failed.
  test.each([
    ['is refused at once', 0, 2000],
    ['takes part of the step', 700, 1300],
    ['hangs until the direct timeout', 4000, 50],
    ['hangs until the Cloudflare timeout', 12_000, 50],
    ['fails after the clock was set back an hour', -3_600_000, 2000],
  ])('an attempt that %s: the next one follows after what is left of the step', async (_, took, left) => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    await admitted(null);
    drop();
    await wait(1000);
    expect(sock.connect).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + took);
    sock.fire('connect_error', new Error('timeout'));
    await wait(left - 1);
    expect(sock.connect).toHaveBeenCalledTimes(1);
    await wait(1);
    expect(sock.connect).toHaveBeenCalledTimes(2);
  });

  test.each([['transport close', 1000], ['io server disconnect', 1000]])('%s after an hour online: the first step is not shortened by the time spent connected', async (why, first) => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    await admitted(null);
    vi.setSystemTime(Date.now() + 3_600_000);
    drop(why);
    await wait(first - 1);
    expect(sock.connect).not.toHaveBeenCalled();
    await wait(1);
    expect(sock.connect).toHaveBeenCalledTimes(1);
  });

  test('a second drop without a fresh ticket uses the usual loop', async () => {
    await admitted();
    drop();
    await wait(quick());
    sock.fire('connect');
    drop();
    await wait(999);
    expect(sock.connect).toHaveBeenCalledTimes(1);
    await wait(501);
    expect(sock.io.opts.query.gvn_t).toBe('posted');
  });

  test.each<[string, () => void]>([
    ['the server closed the socket', () => drop('io server disconnect')],
    ['the server is restarting', () => { sock.fire('server:restarting', {}); drop(); }],
  ])('not used when %s: the leftover ticket died with that process', async (_n, act) => {
    await admitted();
    act();
    await wait(999);
    expect(sock.connect).not.toHaveBeenCalled();
    await wait(4001);
    expect(sock.connect).toHaveBeenCalledTimes(1);
    expect(sock.io.opts.query.gvn_t).toBe('posted');
  });

  test.each([[120_000, 'left'], [120_001, 'posted']])('last heard from the server %i ms before the drop → %s', async (silent, used) => {
    await admitted();
    await wait(3600_000);
    ping(); // an engine ping: the socket was alive on the server at this moment
    vi.setSystemTime(Date.now() + silent);
    drop('ping timeout');
    await wait(1500);
    expect(sock.io.opts.query.gvn_t).toBe(used);
  });

  describe('the browser reports being offline, then online', () => {
    const online = (v: boolean) => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(v);
      window.dispatchEvent(new Event(v ? 'online' : 'offline'));
    };

    const failLocally = () => sock.fire('connect_error', new Error('websocket error'));

    test.each([[7000, 'left'], [121_000, 'posted']])('offline for %i ms: back at once with the %s ticket', async (gone, used) => {
      await admitted();
      fetch.mockRejectedValue(new TypeError('Failed to fetch'));
      online(false);
      drop();
      await wait(quick());
      expect(sock.connect).toHaveBeenCalledTimes(1); // onLine can be wrong, so it is tried
      failLocally();
      await wait(gone);
      expect(sock.connect).toHaveBeenCalledTimes(1); // the loop cannot even fetch a ticket
      sock.connect.mockClear();
      fetch.mockResolvedValue({ ok: true, json: async () => ({ ticket: 'posted' }) });
      online(true);
      await wait(used === 'left' ? quick() : 1500);
      expect(sock.connect).toHaveBeenCalledTimes(1);
      expect(sock.io.opts.query.gvn_t).toBe(used);
      // failing now goes on from the loop's first steps, not with the long waits it had reached
      failLocally();
      await wait(used === 'left' ? 1500 : 2500);
      expect(sock.connect).toHaveBeenCalledTimes(2);
      expect(sock.io.opts.query.gvn_t).toBe('posted'); // the leftover one was spent
    });

    test('a kept ticket is dropped once the usual loop got through, or the server closed the socket', async () => {
      await admitted();
      online(false);
      drop();
      await wait(quick());
      failLocally();
      await wait(1500);
      expect(sock.io.opts.query.gvn_t).toBe('posted');
      sock.fire('connect');
      sock.connect.mockClear();
      drop();
      online(true);
      await wait(quick());
      expect(sock.connect).not.toHaveBeenCalled();
      await wait(1500);
      sock.fire('connect');
      sock.fire('session:ticket', { ticket: 'left2', ttl: 120_000 });
      sock.connect.mockClear();
      sock.fire('disconnect', 'io server disconnect');
      online(true);
      await wait(quick());
      expect(sock.connect).not.toHaveBeenCalled();
    });

    test('an online event inside the jitter window does not cancel the quick attempt', async () => {
      await admitted();
      drop(); // the OS killed the socket first, the events come after it
      await wait(SC.RESUME_DELAY_MS - 1);
      online(true);
      await wait(quick());
      expect(sock.connect).toHaveBeenCalledTimes(1);
      expect(sock.io.opts.query.gvn_t).toBe('left');
      expect(fetch).not.toHaveBeenCalled();
    });

    test('a socket that still looks connected is probed at once; an attempt under way is left alone', async () => {
      await admitted();
      sock.connected = true;
      sock.io.engine = { close: vi.fn() };
      online(true);
      expect(sock.pings).toHaveLength(1);
      sock.connected = false;
      drop();
      await wait(quick());
      online(true);
      await wait(quick());
      expect(sock.connect).toHaveBeenCalledTimes(1);
    });
  });

  test('a tab-limit notice, a sign-out and destroy() leave no quick attempt behind', async () => {
    await admitted();
    sock.fire('session:tab_limit', { limit: 5 });
    drop('io server disconnect');
    await wait(5000);
    expect(sock.connect).not.toHaveBeenCalled();

    const client = await admitted();
    const socket = sock;
    drop();
    client.destroy();
    await wait(5000);
    expect(socket.connect).not.toHaveBeenCalled();
  });

  test('a session that ended meanwhile goes to login', async () => {
    await admitted();
    drop();
    await wait(quick());
    sock.fire('connect_error', new Error('AUTH_INVALID'));
    expect(loc.replace).toHaveBeenCalledWith('login.html');
  });

  test('direct route: its failure neither counts against the route nor leaves it; the next refusal does', async () => {
    document.cookie = `gvn_sock=${encodeURIComponent(JSON.stringify({ u: 'https://direct.example', n: 'N1' }))}; path=/`;
    await admitted();
    drop();
    await wait(quick());
    sock.fire('connect_error', new Error('AUTH_TICKET')); // the leftover ticket was too old
    expect(sock.io.uri).toBeNull();
    await wait(1500);
    expect(JSON.parse(fetch.mock.calls[0]![1].body).route).toBe('direct');
    for (let i = 1; i < SC.DIRECT_MAX_FAILS; i++) sock.fire('connect_error', new Error('websocket error'));
    expect(sock.io.uri).toBeNull();
    sock.fire('connect_error', new Error('websocket error'));
    expect(sock.io.uri).toBe('http://localhost');
  });
});

describe('forced sign-out', () => {
  // login.tsx picks the wording from this mark (auth-lab.test.tsx).
  test.each([
    [undefined, '1'], [{ code: 'SESSION_KICKED' }, '1'], [{ code: 'ACCOUNT_LOCKED' }, 'locked'],
  ])('session:kicked %o: notice %s, to login, shared profile kept, no reconnect', (info, mark) => {
    const client = open();
    const socket = sock;
    socket.connect.mockClear();
    socket.fire('session:kicked', info);
    socket.fire('disconnect', 'io server disconnect');
    tick(10000);
    expect(sessionStorage.getItem('gvn_kicked_notice')).toBe(mark);
    expect(loc.replace).toHaveBeenCalledWith('login.html');
    expect(client.socket).toBeNull();
    expect(socket.connect).not.toHaveBeenCalled();
    // localStorage is shared by every tab: a sibling that was not kicked must keep its profile
    expect(Session.getUser()).not.toBeNull();
  });

  test('session:logout: profile cleared, to login, no "another device" notice', () => {
    const client = open();
    sock.fire('session:logout', { code: 'SESSION_LOGGED_OUT' });
    expect(Session.getUser()).toBeNull();
    expect(sessionStorage.getItem('gvn_kicked_notice')).toBeNull();
    expect(sock.disconnect).toHaveBeenCalled();
    expect(loc.replace).toHaveBeenCalledWith('login.html');
    expect(client.socket).toBeNull();
  });
});

describe('F573 / B576 tab limit', () => {
  const refuse = () => {
    sock.fire('session:tab_limit', { code: 'TOO_MANY_TABS', limit: 5 });
    sock.fire('disconnect', 'io server disconnect');
  };
  const delays = () => SC.TAB_LIMIT_RETRY_DELAYS_MS as number[];
  beforeEach(() => { vi.spyOn(Math, 'random').mockReturnValue(0); });

  test('bounded retries, one notice, banner even if bound late, then stops for good', () => {
    noTicket();
    const shared = SC.shared();
    clients.push(shared);
    const event = vi.fn();
    window.addEventListener('gvn:tab_limit', event);
    sock.auth.reconnect = true; // left by a drop before admission: a fresh room page would get ROOM_GONE (#367)
    refuse();
    expect(loc.replace).not.toHaveBeenCalled();
    expect(Session.getUser()).not.toBeNull();
    const el = document.createElement('div');
    shared.bindStatusBanner(el);
    expect(el.classList.contains('visible')).toBe(true);
    expect(el.textContent).toBe('conn.too_many_tabs:5');
    sock.connect.mockClear();
    expect(delays().length).toBeGreaterThanOrEqual(2);
    delays().forEach((ms, i) => {
      tick(ms - 1);
      expect(sock.connect).toHaveBeenCalledTimes(i);
      tick(1);
      expect(sock.connect).toHaveBeenCalledTimes(i + 1);
      expect(sock.auth.reconnect).toBeUndefined();
      sock.fire('connect');
      expect(el.classList.contains('visible')).toBe(true);
      refuse();
    });
    expect(shared.socket).toBeNull();
    expect(event).toHaveBeenCalledTimes(1);
    expect(SC.shared()).toBe(shared);
    tick(60 * 60_000);
    expect(sock.connect).toHaveBeenCalledTimes(delays().length);
    expect(ioCalls).toHaveLength(1);
    window.removeEventListener('gvn:tab_limit', event);
  });

  test('admitted on a retry (session:me): banner hidden, listeners kept, presence resumes', () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    const client = open();
    const el = document.createElement('div');
    client.bindStatusBanner(el);
    const onLobby = vi.fn();
    client.on('lobby:update', onLobby);
    refuse();
    tick(delays()[0]!);
    sock.connected = true;
    sock.fire('connect');
    expect(el.classList.contains('visible')).toBe(true);
    sock.fire('session:me', USER);
    expect(el.classList.contains('visible')).toBe(false);
    expect(sock.emit).toHaveBeenCalledWith('presence:set', { presence: 'active' });
    sock.fire('lobby:update', { rooms: [] });
    expect(onLobby).toHaveBeenCalledWith({ rooms: [] });
  });

  test('a hidden tab defers the retry until it is visible, once', () => {
    open();
    const h = hidden(true);
    sock.fire('session:tab_limit', { limit: 5 });
    sock.connect.mockClear();
    tick(delays()[0]! + 60_000);
    expect(sock.connect).not.toHaveBeenCalled();
    h.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    sock.connected = true;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(sock.connect).toHaveBeenCalledTimes(1);
  });

  test('connect errors during the retries stay bounded', () => {
    const client = open();
    sock.fire('session:tab_limit', { limit: 5 });
    for (const ms of delays()) {
      tick(ms);
      sock.fire('connect_error', new Error('xhr poll error'));
    }
    expect(client.socket).toBeNull();
    expect(loc.replace).not.toHaveBeenCalled();
  });

  test('AUTH_INVALID during a retry still signs out', () => {
    open();
    sock.fire('session:tab_limit', { limit: 5 });
    tick(delays()[0]!);
    sock.fire('connect_error', new Error('AUTH_INVALID'));
    expect(loc.replace).toHaveBeenCalledWith('login.html');
    expect(Session.getUser()).toBeNull();
  });
});

// standalone/oauth-complete.js is the caller.
describe('#102 GvnSession.completeLogin', () => {
  test('caches the profile and goes to the lobby', () => {
    Session.clearUser();
    Session.completeLogin(USER);
    expect(JSON.parse(localStorage.getItem('gvn_user')!)).toEqual(USER);
    expect(loc.replace).toHaveBeenCalledWith('index.html');
  });

  test('no user: still goes, cache untouched', () => {
    Session.clearUser();
    Session.completeLogin(undefined);
    expect(localStorage.getItem('gvn_user')).toBeNull();
    expect(loc.replace).toHaveBeenCalledWith('index.html');
  });
});
