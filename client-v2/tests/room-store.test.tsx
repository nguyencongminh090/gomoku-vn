/** Room events and moves against a fake SocketClient, with v1's real board, codec and clock maths. */
import { options, render } from 'preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { GameState } from '../src/types';

const h = vi.hoisted(() => {
  let handlers = new Map<string, Array<(...a: any[]) => void>>();
  let user = { userId: 'me', displayName: 'Me', isGuest: true };
  const makeClient = () => {
    const map = new Map<string, Array<(...a: any[]) => void>>();
    const c = {
      socket: null as any, emit: vi.fn(), acks: [] as Array<{ data: any; cb: (e: Error | null, r?: any) => void }>,
      on(ev: string, cb: (...a: any[]) => void) { map.set(ev, [...(map.get(ev) ?? []), cb]); return c; },
      emitAck(_ev: string, data: any, _ms: number, cb: any) { c.acks.push({ data, cb }); },
      enter: vi.fn(), detach: vi.fn(), destroy: vi.fn(), bindStatusBanner() {}, _reportPresence: vi.fn(),
    };
    c.socket = { on: c.on, auth: {} as Record<string, unknown> };
    handlers = map;
    return c;
  };
  let client = makeClient();
  let sharedCount = 0;
  return {
    get client() { return client; },
    get user() { return user; },
    setUser(u: typeof user) { user = u; },
    shared() {
      sharedCount++;
      if (sharedCount > 1) client = makeClient();
      return client;
    },
    fire: (ev: string, d?: unknown) => (handlers.get(ev) ?? []).forEach((f) => f(d)),
  };
});
vi.mock('../src/v1', async (orig) => {
  const real = await orig<typeof import('../src/v1')>();
  return {
    ...real,
    GvnSession: {
      getUser: () => h.user,
      setUser(u: any) { h.setUser(u); },
      hasBelievedSession: () => true,
      logout: async () => true,
    },
    SocketClient: { shared: () => h.shared() },
  };
});

const store = await import('../src/room-store');
const { connect, getClient, logout, me } = await import('../src/socket');
const { navigate, roomPath, route } = await import('../src/router');
const { MovedCodec } = await import('../src/v1');
const { default: Room } = await import('../src/pages/room');
const { Login } = await import('../src/pages/login');
const encode = (MovedCodec as any).encode as (p: object) => unknown[];

const ID = '#AAA';
const user = (id: string, slot: 1 | 2) => ({ userId: id, displayName: id, slot, ready: false, presence: 'active', avatarUrl: null });
const sync = (activeColor: 'black' | 'white') => ({ black: 600, white: 600, activeColor, running: true, deadline: Date.now() + 600_000, serverTime: Date.now() });
const gameState = (o: Partial<GameState> = {}): GameState => ({
  gameId: 'g1', roomId: ID, boardSize: 15, board: Array.from({ length: 15 }, () => Array(15).fill(0)), walls: [], portals: [], firstMoveZones: [],
  players: [{ userId: 'me', displayName: 'me', color: 'BLACK' }, { userId: 'opp', displayName: 'opp', color: 'WHITE' }],
  currentTurn: 'me', moveHistory: [], moveCount: 0, status: 'ongoing', result: null, undoOffer: null, rated: false, winningRule: 'freestyle', timerSync: sync('black'), ...o,
});
const joined = (o: object = {}) => ({ roomId: ID, roomName: 'r', hostId: 'me', users: [user('me', 1), user('opp', 2)], state: 'playing', readyDeadline: null, serverTime: Date.now(), settings: { boardSize: 15 }, ...o });
const moved = (x: number, y: number, n: number) => h.fire('game:moved2', encode({
  x, y, color: n % 2 ? 'BLACK' : 'WHITE', nextTurn: n % 2 ? 'opp' : 'me', moveCount: n, gameOver: false, result: null, timerSync: sync(n % 2 ? 'white' : 'black'),
}));
const sent = (ev: string) => h.client.emit.mock.calls.filter(([e]) => e === ev).length;
const board = () => (document.getElementById('game-canvas') as any).__gboard;
const flush = () => vi.advanceTimersByTimeAsync(20);

let started = false;
beforeEach(async () => {
  vi.useFakeTimers({ now: 1_000_000 });
  vi.stubGlobal('scrollTo', () => {});
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  document.body.innerHTML = '<div id="app"></div>';
  h.setUser({ userId: 'me', displayName: 'Me', isGuest: true });
  me.value = h.user;
  if (!started) { connect(); store.startRoomStore(); started = true; }
  else if (!getClient()) { connect(); }
  navigate(roomPath(ID));
  h.fire('room:joined', joined({ gameState: gameState(), timerSync: sync('black') }));
  render(<Room />, document.getElementById('app')!);
  await flush();
  vi.clearAllMocks();
  h.client.acks.length = 0;
});
afterEach(async () => { render(null, document.getElementById('app')!); navigate('/'); await flush(); store.elsewhere.value = null; vi.useRealTimers(); });

test('moves and clock ticks render no component', async () => {
  let renders = 0;
  const o = options as any; const old = o.__r;
  o.__r = (v: unknown) => { renders++; old?.(v); };
  for (let n = 1; n <= 6; n++) { moved(n, n, n); await vi.advanceTimersByTimeAsync(1000); }
  expect(store.currentGame()!.moveCount).toBe(6);
  expect(document.querySelector('[data-testid=clock-black]')!.textContent).toBe('9:59');
  expect(renders).toBe(0);
  h.fire('game:ended', { result: { winner: 'me' } });
  await flush();
  expect(renders).toBeGreaterThan(0); // the counter does count
  o.__r = old;
});

test('own move: stone at once, sent once, confirmed by the broadcast', () => {
  board().onCellClick(7, 7);
  board().onCellClick(8, 8); // one is in flight
  expect(board().optimisticStone).toMatchObject({ x: 7, y: 7 });
  expect(h.client.acks).toHaveLength(1);
  moved(7, 7, 1);
  expect(board().optimisticStone).toBeNull();
  board().onCellClick(8, 8); // not my turn
  expect(h.client.acks).toHaveLength(1);
});

test('refused move takes the stone back', () => {
  board().onCellClick(7, 7);
  h.client.acks[0]!.cb(null, { error: 'no', code: 'X' });
  expect(board().optimisticStone).toBeNull();
  expect(store.log.value.at(-1)).toBe('no');
});

test('lost ack: one retry with the same move id, then a resync', () => {
  board().onCellClick(7, 7);
  h.client.acks[0]!.cb(new Error('timeout'));
  expect(h.client.acks[1]!.data).toEqual(h.client.acks[0]!.data);
  expect(sent('game:resync')).toBe(0);
  h.client.acks[1]!.cb(new Error('timeout'));
  expect([h.client.acks.length, sent('game:resync')]).toEqual([2, 1]);
});

test('acked but never broadcast → resync', async () => {
  board().onCellClick(7, 7);
  h.client.acks[0]!.cb(null, {});
  await vi.advanceTimersByTimeAsync(2600);
  expect(sent('game:resync')).toBe(1);
});

test('replayed move ignored, a gap resyncs', () => {
  moved(1, 1, 1); moved(1, 1, 1);
  expect([store.currentGame()!.moveHistory.length, sent('game:resync')]).toEqual([1, 0]);
  moved(3, 3, 3);
  expect([store.currentGame()!.moveCount, sent('game:resync')]).toEqual([1, 1]);
});

test('a silent opponent is asked about by the watchdog', async () => {
  h.fire('room:joined', joined({ gameState: gameState({ currentTurn: 'opp' }), timerSync: sync('white') }));
  await vi.advanceTimersByTimeAsync(84_000);
  expect(sent('game:resync')).toBe(1);
});

test('view-only tab cannot move', () => {
  h.fire('room:control', { roomId: ID, controlling: false });
  board().onCellClick(7, 7);
  expect(h.client.acks).toHaveLength(0);
  h.fire('room:control', { roomId: ID, controlling: true });
});

test('room:updated merges a patch', () => {
  h.fire('room:updated', { users: { upserts: [{ ...user('opp', 2), presence: 'disconnected' }], removed: [] } });
  expect(store.room.value!.users.map((u) => u.presence)).toEqual(['active', 'disconnected']);
  h.fire('room:updated', { users: { removed: ['opp'] } });
  expect(store.room.value!.users).toHaveLength(1);
  expect(store.room.value!.roomName).toBe('r');
});

test('leaving the route detaches and offers the way back; returning enters again', () => {
  navigate('/rankings');
  expect(h.client.detach).toHaveBeenCalledTimes(1);
  expect([store.elsewhere.value, store.room.value]).toEqual([ID, null]);
  navigate(roomPath(ID));
  expect(h.client.enter).toHaveBeenCalledWith({ roomId: ID });
  expect(store.elsewhere.value).toBeNull();
});

test('an unasked room:joined on another page never navigates', () => {
  navigate('/rankings');
  store.elsewhere.value = null;
  h.fire('room:joined', joined({ gameState: gameState() }));
  expect([route.value.name, store.elsewhere.value, store.room.value]).toEqual(['rankings', ID, null]);
  h.fire('room:destroyed', { code: 'ROOM_GONE' }); // reconnect of a user who is in no room any more
  expect([route.value.name, store.elsewhere.value]).toEqual(['rankings', null]);
});

test('room closed while in it → home with the reason', () => {
  h.fire('room:destroyed', { message: 'closed' });
  expect([route.value.name, store.notice.value, store.room.value]).toEqual(['home', 'closed', null]);
});

test('a join refused by the tab limit is sent again when admitted', () => {
  navigate('/'); navigate(roomPath(ID));
  h.client.enter.mockClear();
  h.fire('session:me'); expect(h.client.enter).not.toHaveBeenCalled();
  h.fire('session:tab_limit'); h.fire('session:me');
  expect(h.client.enter).toHaveBeenCalledTimes(1);
});

test('logout in an active room clears state, stops timers, and re-entering after re-login joins again', async () => {
  // Arm opponent turn watchdog + running clock + elsewhere banner.
  h.fire('room:joined', joined({ gameState: gameState({ currentTurn: 'opp' }), timerSync: sync('white') }));
  store.elsewhere.value = '#OTHER';
  const oldClient = h.client;

  expect(await logout()).toBe(true);
  navigate('/login');

  expect(oldClient.destroy).toHaveBeenCalledTimes(1);
  expect(getClient()).toBeNull();
  expect(store.room.value).toBeNull();
  expect(store.game.value).toBeNull();
  expect(store.currentGame()).toBeNull();
  expect(store.elsewhere.value).toBeNull();
  expect(store.clock.deadline).toBeNull();

  // Advancing timers must not tick the stopped clock or fire the old turn watchdog.
  const tickBefore = { ...store.clock.values };
  await vi.advanceTimersByTimeAsync(90_000);
  expect(store.clock.values).toEqual(tickBefore);
  expect(oldClient.emit).not.toHaveBeenCalledWith('game:resync', expect.anything());

  // Re-login and open the same roomId: must emit enter() (room:join) on the new socket,
  // and only one route→auth.page effect must remain active.
  h.setUser({ userId: 'u2', displayName: 'User 2', isGuest: false });
  me.value = h.user;
  const newClient = connect()!;
  expect(newClient).not.toBe(oldClient);

  let authWrites = 0;
  let authVal = newClient.socket!.auth;
  Object.defineProperty(newClient.socket!, 'auth', {
    get: () => authVal,
    set: (v) => { authWrites++; authVal = v; },
    configurable: true,
  });

  navigate(roomPath(ID));
  expect(newClient.enter).toHaveBeenCalledWith({ roomId: ID });
  expect(authWrites).toBe(1);
});

test('re-login as a different user destroys the old client and opens a new socket', async () => {
  const oldClient = h.client;
  store.elsewhere.value = ID;
  navigate('/login');
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
    ok: true,
    json: async () => ({ user: { userId: 'userB', displayName: 'User B', isGuest: false } }),
  } as any);

  render(<Login />, document.getElementById('app')!);
  await flush();
  const guestBtn = document.querySelector('[data-testid=guest]') as HTMLButtonElement;
  guestBtn.click();
  await flush();

  fetchSpy.mockRestore();
  expect(oldClient.destroy).toHaveBeenCalledTimes(1);
  expect(getClient()).not.toBeNull();
  expect(getClient()).not.toBe(oldClient);
  expect(me.value?.userId).toBe('userB');
  expect(store.room.value).toBeNull();
  expect(store.elsewhere.value).toBeNull();
});
