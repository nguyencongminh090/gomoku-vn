/** Room events and moves against a fake SocketClient, with v1's real board, codec and clock maths. */
import { options, render } from 'preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { GameState } from '../src/types';
import { answerConfirm, confirmOpen, mountConfirmHost } from './confirm-host';

const h = vi.hoisted(() => {
  let handlers = new Map<string, Array<(...a: any[]) => void>>();
  let user = { userId: 'me', displayName: 'Me', isGuest: true };
  const engineReleased: string[] = [];
  const engineStarts: Array<{ purpose: string; gameId: string; takeover?: boolean }> = [];
  const makeClient = () => {
    const map = new Map<string, Array<(...a: any[]) => void>>();
    const c = {
      socket: null as any, emit: vi.fn(), acks: [] as Array<{ ev: string; data: any; cb: (e: Error | null, r?: any) => void }>,
      on(ev: string, cb: (...a: any[]) => void) { map.set(ev, [...(map.get(ev) ?? []), cb]); return c; },
      emitAck(ev: string, data: any, _ms: number, cb: any) { c.acks.push({ ev, data, cb }); },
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
    engineStarts,
    engineReleased,
    setUser(u: typeof user) { user = u; },
    shared() {
      sharedCount++;
      if (sharedCount > 1) client = makeClient();
      return client;
    },
    fire: (ev: string, d?: unknown) => (handlers.get(ev) ?? []).forEach((f) => f(d)),
  };
});
vi.mock('@shared/js/engine/engine-host.js', () => ({
  EngineHost: class FakeEngineHost {
    state = 'idle'; leaseId: string | null = null; variant: string | null = 'multi'; worker: unknown = null; WorkerCtor: unknown = class {};
    constructor(public socket: any, public opts: { onState?: (s: string) => void } = {}) {}
    async start(args: { purpose: string; gameId: string; takeover?: boolean }) {
      h.engineStarts.push(args);
      this.leaseId = `lease-${args.gameId}`;
      this.state = 'ready';
      return { ok: true, leaseId: this.leaseId };
    }
    dispose() { if (this.leaseId) h.engineReleased.push(this.leaseId); this.leaseId = null; this.state = 'disposed'; }
  },
}));
vi.mock('../src/v1', async (orig) => {
  const real = await orig<typeof import('../src/v1')>();
  return {
    ...real,
    GvnSession: {
      getUser: () => h.user,
      setUser(u: any) { h.setUser(u); },
      clearUser() {},
      hasBelievedSession: () => true,
      logout: async () => true,
    },
    SocketClient: { shared: () => h.shared() },
  };
});

const store = await import('../src/room-store');
const { engine, runEngine } = await import('../src/engine');
const { EnginePanel } = await import('../src/engine-panel');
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
const { isPhone } = await import('../src/room-extras');
const { raw } = await import('./css-sheets');
const { t, setLang } = await import('../src/i18n');
const { setClickMode } = await import('../src/click-mode');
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
  h.engineStarts.length = 0;
  h.engineReleased.length = 0;
});
afterEach(async () => { render(null, document.getElementById('app')!); navigate('/'); await flush(); engine.dispose('route'); store.elsewhere.value = null; vi.useRealTimers(); });

// #672, room-socket-strict-presence. Keep first: the store starts once, so its poll runs on this test’s fake clock.
test('presence: blur with the tab visible reports away, focus active; no repeats; the poll catches a missed blur', async () => {
  const focus = vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  const reports = () => h.client.emit.mock.calls.filter(([e]) => e === 'room:presence').map(([, d]) => d.presence);
  window.dispatchEvent(new Event('focus'));
  h.client.emit.mockClear();
  focus.mockReturnValue(false);
  window.dispatchEvent(new Event('blur'));
  window.dispatchEvent(new Event('blur'));
  expect(reports()).toEqual(['away']);
  focus.mockReturnValue(true);
  window.dispatchEvent(new Event('focus'));
  expect(reports()).toEqual(['away', 'active']);
  focus.mockReturnValue(false);
  await vi.advanceTimersByTimeAsync(2100);
  expect(reports()).toEqual(['away', 'active', 'away']);
  // and nothing once no room is shown
  navigate('/');
  await flush();
  h.client.emit.mockClear();
  focus.mockReturnValue(true);
  window.dispatchEvent(new Event('focus'));
  expect(reports()).toEqual([]);
  focus.mockRestore();
});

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

test('ack ahead of the board requests recovery immediately, without a second watchdog request', async () => {
  board().onCellClick(7, 7);
  h.client.acks[0]!.cb(null, { ok: true, moveCount: 1 });
  expect(sent('game:resync')).toBe(1);
  await vi.advanceTimersByTimeAsync(2600);
  expect(sent('game:resync')).toBe(1);
});

test('a timed-out ack after the broadcast cannot retry over the next move', () => {
  board().onCellClick(7, 7);
  moved(7, 7, 1); moved(8, 7, 2);
  board().onCellClick(7, 8);
  h.client.acks[0]!.cb(new Error('timeout'));
  expect(h.client.acks).toHaveLength(2);
  expect(board().optimisticStone).toMatchObject({ x: 7, y: 8 });
});

test.each(['game:init', 'room:joined'])('compact %s restores cells and move history before the next delta', (event) => {
  expect(h.client.socket.auth.snapshot).toBe(1);
  const g = { ...gameState(), board: '01' + '2'.repeat(110) + '3' + '2'.repeat(112), moveCount: 1, moveHistory: 'AgE5wOgH' };
  h.fire(event, event === 'game:init' ? g : joined({ gameState: g }));
  expect(store.currentGame()!.board[0]!.slice(0, 3)).toEqual([-2, -1, 0]);
  expect(store.currentGame()!.board[7]![7]).toBe(1);
  expect(store.currentGame()!.moveHistory).toEqual([{ x: 7, y: 7, color: 'BLACK', timestamp: 1000 }]);
  moved(8, 7, 2);
  expect(store.currentGame()!.board[7]![8]).toBe(2);
  expect(sent('game:resync')).toBe(0);
});

test('chat: a player who drops gets one line; coming back adds none', () => {
  h.fire('game:interrupted', { playerName: 'Opp', secondsLeft: 60 });
  expect(store.chat.value.map((l) => l.text)).toEqual(['room.disconnected']);
  h.fire('game:resumed', { playerId: 'opp' });
  expect(store.chat.value).toHaveLength(1);
  expect(store.game.value?.status).toBe('ongoing');
});

test('refused move takes the stone back', () => {
  board().onCellClick(7, 7);
  h.client.acks[0]!.cb(null, { error: 'no', code: 'X' });
  expect(board().optimisticStone).toBeNull();
  expect(store.chat.value.at(-1)?.text).toBe('⚠ no');
});

test('a refusal that arrives after another update still takes its own stone back', () => {
  board().onCellClick(7, 7);
  moved(3, 3, 1);
  expect(board().optimisticStone).not.toBeNull();
  h.client.acks[0]!.cb(null, { error: 'no', code: 'X' });
  expect(board().optimisticStone).toBeNull();
  expect(store.chat.value.at(-1)?.text).toBe('⚠ no');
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
  store.takeControl();
  expect(h.client.emit).toHaveBeenCalledWith('room:take_control', { roomId: ID });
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

test('the closing reason hides by itself, and a newer one gets its full time (#612)', async () => {
  h.fire('room:destroyed', { message: 'closed' });
  await vi.advanceTimersByTimeAsync(4000);
  store.notice.value = 'newer';
  await vi.advanceTimersByTimeAsync(4000);
  expect(store.notice.value).toBe('newer');
  await vi.advanceTimersByTimeAsync(1100);
  expect(store.notice.value).toBe('');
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

test('spectator analysing g1 disposes engine on rematch (g2) and later analyses g2, not g1', async () => {
  const spectators = [{ userId: 'p1', displayName: 'P1', color: 'BLACK' as const }, { userId: 'p2', displayName: 'P2', color: 'WHITE' as const }];
  h.fire('room:joined', joined({
    users: [user('p1', 1), user('p2', 2)],
    gameState: gameState({ gameId: 'g1', status: 'finished', players: spectators, result: { winner: 'p1' } }),
    timerSync: sync('black'),
  }));
  await flush();

  const run1 = runEngine('g1');
  await flush();
  const analyze1 = h.client.acks.find((a) => a.ev === 'v2:analyze');
  expect(analyze1?.data).toMatchObject({ leaseId: 'lease-g1', gameId: 'g1' });
  analyze1!.cb(null, { ok: true, ply: 0, variant: 'multi', threads: 4, best: { line: [{ x: 7, y: 7 }], depth: 10, winrateBlack: 0.5, mateIn: null }, stats: { nps: 50_000 } });
  await run1;
  expect(engine.active).toBe(true);
  expect(engine.targetGameId).toBe('g1');

  // Players start Game 2 while spectator is watching: engine must dispose even though spectator is not in players.
  h.fire('game:init', gameState({ gameId: 'g2', status: 'ongoing', players: spectators }));
  expect(engine.active).toBe(false);
  expect(engine.state.value).toBe('disposed');
  expect(engine.stopReason.value).toBe('game');
  expect(h.engineReleased).toEqual(['lease-g1']);

  // Game 2 finishes; running analysis on g2 must open a lease for g2, not reuse g1.
  h.fire('game:ended', { result: { winner: 'p2' } });
  await flush();
  h.client.acks.length = 0;
  const run2 = runEngine('g2');
  await flush();
  const analyze2 = h.client.acks.find((a) => a.ev === 'v2:analyze');
  expect(h.engineStarts.map((s) => s.gameId)).toEqual(['g1', 'g2']);
  expect(analyze2?.data).toMatchObject({ leaseId: 'lease-g2', gameId: 'g2' });
  analyze2!.cb(null, { ok: true, ply: 0, variant: 'multi', threads: 4, best: null, stats: null });
  await run2;
});

test('runEngine disposes previous target if switching games while active, and EnginePanel hides stale results', async () => {
  const runLab = runEngine('lab');
  await flush();
  h.client.acks.find((a) => a.ev === 'v2:analyze')!.cb(null, {
    ok: true, ply: 1, variant: 'multi', threads: 4,
    best: { line: [{ x: 7, y: 7 }], depth: 12, winrateBlack: 0.5, mateIn: null },
    stats: { nps: 100_000 },
  });
  await runLab;

  // Render EnginePanel for a different gameId ('g2') while engine holds a result for 'lab'.
  render(<EnginePanel gameId="g2" boardSize={17} />, document.getElementById('app')!);
  await flush();
  expect(document.querySelector('[data-testid=engine]')!.getAttribute('data-state')).toBe('idle');
  expect(document.querySelector('[data-testid=engine-result]')).toBeNull();

  // Calling runEngine('g2') while engine is still active on 'lab' must dispose 'lab' and start 'g2'.
  h.client.acks.length = 0;
  const runG2 = runEngine('g2');
  await flush();
  expect(h.engineReleased).toEqual(['lease-lab']);
  expect(h.engineStarts.map((s) => s.gameId)).toEqual(['lab', 'g2']);
  const analyzeG2 = h.client.acks.find((a) => a.ev === 'v2:analyze');
  expect(analyzeG2?.data).toMatchObject({ leaseId: 'lease-g2', gameId: 'g2' });
  analyzeG2!.cb(null, {
    ok: true, ply: 0, variant: 'multi', threads: 4,
    best: { line: [{ x: 8, y: 8 }], depth: 14, winrateBlack: 0.55, mateIn: null },
    stats: { nps: 120_000 },
  });
  await runG2;
  await flush();
  expect(document.querySelector('[data-testid=engine-result]')).not.toBeNull();
  expect(document.querySelector('[data-testid=engine-result] dd')!.textContent).toBe('I9');
});

test('reconnect room:joined with a live game stops an auto-resumed engine', async () => {
  h.fire('room:joined', joined({ gameState: gameState({ gameId: 'g1', status: 'finished', result: { winner: 'me' } }), timerSync: sync('black') }));
  const run1 = runEngine('g1');
  await flush();
  h.client.acks.find((a) => a.ev === 'v2:analyze')!.cb(null, { ok: true, ply: 0, variant: 'multi', threads: 4, best: null, stats: null });
  await run1;
  expect(engine.active).toBe(true);

  // Socket drops and reconnects: session:me auto-restarts g1, then room:joined brings live g2.
  h.fire('disconnect');
  expect(engine.state.value).toBe('disposed');
  h.fire('session:me');
  expect(engine.active).toBe(true);
  h.fire('room:joined', joined({ gameState: gameState({ gameId: 'g2', status: 'ongoing' }), timerSync: sync('black') }));
  expect(engine.active).toBe(false);
  expect(engine.stopReason.value).toBe('game');
});

test('room:error ALREADY_IN_ANOTHER_ROOM while entering #BBB preserves elsewhere pointing to #AAA', () => {
  navigate(roomPath('#BBB'));
  expect(store.elsewhere.value).toBe(ID);
  expect(store.room.value).toBeNull();

  h.fire('room:error', { code: 'ALREADY_IN_ANOTHER_ROOM', message: 'already in another room' });
  expect(route.value.name).toBe('home');
  expect(store.elsewhere.value).toBe(ID);
  expect(store.notice.value).toBe('already in another room');
});

test('navigating away from #BBB before room:error preserves elsewhere pointing to #AAA', () => {
  navigate(roomPath('#BBB'));
  expect(store.elsewhere.value).toBe(ID);
  expect(store.room.value).toBeNull();

  // User backs out to Rankings before the server replies with room:error.
  navigate('/rankings');
  expect(route.value.name).toBe('rankings');
  expect(store.elsewhere.value).toBe(ID);
});

test('room:joined resync clears stale draw/time offers while keeping server undoOffer', () => {
  h.fire('game:draw_offered', { from: 'opp', fromName: 'Opp' });
  h.fire('game:time_offered', { from: 'opp', fromName: 'Opp', bonus: 60 });
  expect(store.offers.value.draw).toBeDefined();
  expect(store.offers.value.time).toBeDefined();

  const undoOffer = { from: 'opp', fromName: 'Opp' };
  h.fire('room:joined', joined({ gameState: gameState({ undoOffer }), timerSync: sync('black') }));
  expect(store.offers.value).toEqual({ undo: undoOffer });

  // Without undoOffer on resync, all offers are cleared.
  h.fire('room:joined', joined({ gameState: gameState({ undoOffer: null }), timerSync: sync('black') }));
  expect(store.offers.value).toEqual({ undo: undefined });
});

test('onMoved stops the clock when d.gameOver is true', async () => {
  const before = document.querySelector('[data-testid=clock-white]')!.textContent;
  h.fire('game:moved2', encode({
    x: 7, y: 7, color: 'BLACK', nextTurn: 'opp', moveCount: 1,
    gameOver: true, result: { winner: 'me' }, timerSync: sync('white'),
  }));
  expect(store.currentGame()!.status).toBe('finished');
  const afterMove = { ...store.clock.values };
  await vi.advanceTimersByTimeAsync(5000);
  expect(store.clock.values).toEqual(afterMove);
  expect(document.querySelector('[data-testid=clock-white]')!.textContent).toBe(before);
});

test('a finished game in the room offers no engine analysis (it lives on Replay)', async () => {
  h.fire('room:joined', joined({ gameState: gameState({ gameId: 'g1', status: 'finished', result: { winner: 'me' } }), timerSync: sync('black') }));
  await flush();
  expect(document.querySelector('[data-testid=result]')).not.toBeNull();
  expect(document.querySelector('[data-testid=engine]')).toBeNull();
  expect(document.querySelector('[data-testid=engine-run]')).toBeNull();
});

test('Offers only show to seated players in ongoing games and hide answer buttons on view-only tabs', async () => {
  // Controlling seated player in ongoing game sees offer and both Accept/Decline buttons.
  h.fire('game:draw_offered', { from: 'opp', fromName: 'Opp' });
  await flush();
  const offer = document.querySelector('[data-testid=offer-draw]');
  expect(offer).not.toBeNull();
  expect(offer!.querySelectorAll('button')).toHaveLength(2);

  // View-only sibling tab sees the offer notice without Accept/Decline buttons.
  h.fire('room:control', { roomId: ID, controlling: false });
  await flush();
  const viewOnlyOffer = document.querySelector('[data-testid=offer-draw]');
  expect(viewOnlyOffer).not.toBeNull();
  expect(viewOnlyOffer!.querySelectorAll('button')).toHaveLength(0);

  // Interrupted game hides offers even for controlling player.
  h.fire('room:control', { roomId: ID, controlling: true });
  h.fire('game:interrupted', { playerName: 'Opp', secondsLeft: 60 });
  await flush();
  expect(document.querySelector('[data-testid=offer-draw]')).toBeNull();

  // Spectator in ongoing game never sees offer prompts or buttons.
  const otherPlayers = [{ userId: 'p1', displayName: 'P1', color: 'BLACK' as const }, { userId: 'p2', displayName: 'P2', color: 'WHITE' as const }];
  h.fire('room:joined', joined({ users: [user('p1', 1), user('p2', 2)], gameState: gameState({ players: otherPlayers, currentTurn: 'p1' }), timerSync: sync('black') }));
  h.fire('game:draw_offered', { from: 'p1', fromName: 'P1' });
  await flush();
  expect(document.querySelector('[data-testid=offer-draw]')).toBeNull();
});

test('room:kicked clears elsewhere when away on another route, and game:swap2_state clears cancelled undo offer', () => {
  // game:swap2_state with undoCancelled clears pending undo offer.
  h.fire('game:undo_offered', { from: 'opp', fromName: 'Opp' });
  expect(store.offers.value.undo).toBeDefined();
  h.fire('game:swap2_state', {
    board: store.currentGame()!.board,
    currentTurn: 'me',
    moveCount: 0,
    swap2: { enabled: true, openingPhase: 'place3' },
    players: store.currentGame()!.players,
    undoCancelled: true,
  });
  expect(store.offers.value.undo).toBeUndefined();

  // Leaving to another route sets elsewhere; room:kicked arriving while away must clear elsewhere.
  navigate('/rankings');
  expect(store.elsewhere.value).toBe(ID);
  h.fire('room:kicked', { code: 'KICKED', message: 'kicked' });
  expect(store.elsewhere.value).toBeNull();
  expect(route.value.name).toBe('rankings');
});

test('room:joined resync, game:init, and game:interrupted without timerSync stop or reset the running clock', async () => {
  // 1. Live game clock is running; resync arrives after the game finished (server cleaned up timerMap, so no timerSync).
  await vi.advanceTimersByTimeAsync(2000);
  expect(store.clock.values.black).toBe(598);
  h.fire('room:joined', joined({ gameState: gameState({ status: 'finished', result: { winner: 'me' } }) }));
  const finishedValues = { ...store.clock.values };
  await vi.advanceTimersByTimeAsync(5000);
  expect(store.clock.values).toEqual(finishedValues);

  // 2. Restart a live game, then resync with no active gameState resets and stops the clock.
  h.fire('room:joined', joined({ gameState: gameState(), timerSync: sync('black') }));
  await vi.advanceTimersByTimeAsync(1000);
  expect(store.clock.values.black).toBe(599);
  h.fire('room:joined', joined({ gameState: undefined }));
  expect(store.clock.values).toEqual({ black: 0, white: 0 });
  expect(store.clock.deadline).toBeNull();
  await vi.advanceTimersByTimeAsync(5000);
  expect(store.clock.values).toEqual({ black: 0, white: 0 });

  // 3. Double-disconnect game:init (otherStillAway: timer=null, no timerSync) stops any running local interval.
  h.fire('room:joined', joined({ gameState: gameState(), timerSync: sync('black') }));
  await vi.advanceTimersByTimeAsync(1000);
  const beforeInit = { ...store.clock.values };
  h.fire('game:init', gameState({ timer: undefined, timerSync: undefined }));
  await vi.advanceTimersByTimeAsync(5000);
  expect(store.clock.values).toEqual(beforeInit);

  // 4. game:interrupted without timerSync also stops the local countdown.
  h.fire('room:joined', joined({ gameState: gameState(), timerSync: sync('black') }));
  await vi.advanceTimersByTimeAsync(1000);
  const beforeInt = { ...store.clock.values };
  h.fire('game:interrupted', { playerName: 'Opp', secondsLeft: 60 });
  await vi.advanceTimersByTimeAsync(5000);
  expect(store.clock.values).toEqual(beforeInt);
});

test('navigating to /room?id=... while login is in flight still joins the room once connect() runs', async () => {
  expect(await logout()).toBe(true);
  navigate('/login');
  expect(getClient()).toBeNull();

  let resolveDirect!: () => void;
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((url: any) => {
    if (String(url) === '/api/auth/guest') {
      return Promise.resolve({ ok: true, json: async () => ({ user: { userId: 'u-nav', displayName: 'Nav', isGuest: true } }) } as any);
    }
    return new Promise((resolve) => { resolveDirect = () => resolve({ ok: true, status: 204 } as any); });
  });

  render(<Login />, document.getElementById('app')!);
  await flush();
  (document.querySelector('[data-testid=guest]') as HTMLButtonElement).click();
  await flush();

  // User navigates to /room?id=#ROOM2 while /v2/direct-route is still in flight (getClient() is still null).
  navigate(roomPath('#ROOM2'));
  expect(getClient()).toBeNull();

  // Login finishes and opens the socket without re-navigating (sameRoute is false).
  resolveDirect();
  await flush();
  fetchSpy.mockRestore();

  expect(getClient()).not.toBeNull();
  expect(h.client.enter).toHaveBeenCalledTimes(1);
  expect(h.client.enter).toHaveBeenCalledWith({ roomId: '#ROOM2' });
});

test('createRoom guards double-clicks and clears creating on route change or socket disconnect', () => {
  navigate('/');
  vi.clearAllMocks();

  // Rapid double-click emits room:create only once while in flight.
  store.createRoom({ ranked: false });
  store.createRoom({ ranked: false });
  expect(sent('room:create')).toBe(1);

  // Navigating away clears creating, so an unsolicited room:joined later offers elsewhere instead of hijacking.
  navigate('/rankings');
  h.fire('room:joined', joined({ roomId: '#OLD1', gameState: gameState({ roomId: '#OLD1' }) }));
  expect(route.value.name).toBe('rankings');
  expect(store.elsewhere.value).toBe('#OLD1');

  // Socket disconnect while creating also clears creating, allowing retry after reconnect and preventing hijack.
  navigate('/');
  store.elsewhere.value = null;
  vi.clearAllMocks();
  store.createRoom({ ranked: false });
  expect(sent('room:create')).toBe(1);
  h.fire('disconnect');
  h.fire('room:joined', joined({ roomId: '#OLD2', gameState: gameState({ roomId: '#OLD2' }) }));
  expect(route.value.name).toBe('home');
  expect(store.elsewhere.value).toBe('#OLD2');

  // After clearing, a fresh createRoom works and enters the newly created room.
  store.createRoom({ ranked: false });
  expect(sent('room:create')).toBe(2);
  h.fire('room:joined', joined({ roomId: '#NEW1', gameState: undefined }));
  expect(route.value.name).toBe('room');
  expect(route.value.query.get('id')).toBe('#NEW1');
});

// ── F591: full room parity ─────────────────────────────────────────────────

const { audio } = await import('../src/room-kit');
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid=${id}]`);
const click = async (id: string) => { q(id)!.click(); await flush(); };
const swap2State = (sw: object, o: object = {}) => h.fire('game:swap2_state', {
  board: Array.from({ length: 15 }, () => Array(15).fill(0)), currentTurn: 'me', moveCount: 0,
  players: [{ userId: 'me', displayName: 'me', color: null }, { userId: 'opp', displayName: 'opp', color: null }],
  swap2: { enabled: true, colorsAssigned: false, firstPlayerId: 'me', secondPlayerId: 'opp', ...sw }, ...o,
});
const openingGame = () => h.fire('room:joined', joined({ gameState: gameState({
  players: [{ userId: 'me', displayName: 'me', color: null }, { userId: 'opp', displayName: 'opp', color: null }],
  swap2: { enabled: true, openingPhase: 'place3', colorsAssigned: false, firstPlayerId: 'me', secondPlayerId: 'opp' } as any,
}), timerSync: sync('black') }));
const sounds = () => {
  const s = { move: vi.spyOn(audio!, 'playMoveSound').mockImplementation(() => {}), tick: vi.spyOn(audio!, 'playTimerTickSound').mockImplementation(() => {}),
    win: vi.spyOn(audio!, 'playWinSound').mockImplementation(() => {}), lose: vi.spyOn(audio!, 'playLoseSound').mockImplementation(() => {}) };
  return s;
};

test('Swap2: my placement goes to game:swap2_place with the next-colour preview; not my turn or a view-only tab sends nothing', async () => {
  openingGame();
  swap2State({ openingPhase: 'place3' }, { nextColor: 'WHITE', lastStone: { x: 1, y: 1 } });
  await flush();
  expect(board().myColor).toBe('WHITE');
  expect(board().lastMove).toEqual({ x: 1, y: 1 });
  expect(q('opening')!.textContent).toBe('game.swap2_place_title');
  // Clocks already run in the opening: first player = black.
  expect(q('seat-1')!.querySelector('[data-testid=clock-black]')).not.toBeNull();
  board().onCellClick(7, 7);
  expect(h.client.emit).toHaveBeenCalledWith('game:swap2_place', { x: 7, y: 7 });
  expect(h.client.acks).toHaveLength(0); // never a game:move2
  h.fire('room:control', { roomId: ID, controlling: false });
  board().onCellClick(8, 8);
  h.fire('room:control', { roomId: ID, controlling: true });
  swap2State({ openingPhase: 'place3' }, { currentTurn: 'opp' });
  board().onCellClick(9, 9);
  expect(sent('game:swap2_place')).toBe(1);
});

test('Swap2 choices: second player picks a side, first player a colour; the opponent sees a hint', async () => {
  openingGame();
  swap2State({ openingPhase: 'p2choice', secondPlayerId: 'me', firstPlayerId: 'opp' });
  await flush();
  await click('choice-place');
  expect(h.client.emit).toHaveBeenCalledWith('game:swap2_choice', { choice: 'place' });
  swap2State({ openingPhase: 'p1choice' }, { currentTurn: 'me' });
  await flush();
  await click('choice-white');
  expect(h.client.emit).toHaveBeenCalledWith('game:swap2_choice', { choice: 'white' });
  swap2State({ openingPhase: 'p1choice', firstPlayerId: 'opp', secondPlayerId: 'me' }, { currentTurn: 'opp' });
  await flush();
  expect(q('opening')!.textContent).toBe('game.swap2_opponent_choosing_color');
  expect(q('act-undo')).not.toBeNull(); // undo stays open through the opening (#128)
});

test('Renju opening: steps come from renju-opening-ui, buttons and declare emit swap2_choice, zone and offers reach the board', async () => {
  openingGame();
  swap2State({ openingPhase: 'opening', rule: 'yamaguchi', step: 'offer', stoneColor: 'BLACK', zone: 2, offers: [{ x: 3, y: 3 }], offerN: 2 });
  await flush();
  expect(board().offers).toEqual([{ x: 3, y: 3 }]);
  expect(board().firstMoveZones).toHaveLength(25);
  expect(board().myColor).toBe('BLACK');
  board().onCellClick(5, 5);
  expect(h.client.emit).toHaveBeenCalledWith('game:swap2_place', { x: 5, y: 5 });
  swap2State({ openingPhase: 'opening', rule: 'taraguchi10', step: 'swap', zone: null });
  await flush();
  (q('opening')!.querySelector('[data-arg=swap]') as HTMLElement).click();
  expect(h.client.emit).toHaveBeenCalledWith('game:swap2_choice', { choice: 'swap' });
  swap2State({ openingPhase: 'opening', rule: 'yamaguchi', step: 'declare', maxN: 4 });
  await flush();
  (q('opening')!.querySelector('[data-action=rxDeclare]') as HTMLElement).click();
  expect(h.client.emit).toHaveBeenCalledWith('game:swap2_choice', { choice: 'declare', n: 2 });
  // A spectator-like click while it's the opponent's step sends nothing.
  swap2State({ openingPhase: 'opening', rule: 'yamaguchi', step: 'swap' }, { currentTurn: 'opp' });
  board().onCellClick(6, 6);
  expect(sent('game:swap2_place')).toBe(1);
});

test('Renju: Black sees forbidden cells on its turn only; moves still render no component', async () => {
  const b = Array.from({ length: 15 }, () => Array<number>(15).fill(0));
  const put = (x: number, y: number, v: number) => { b[y]![x] = v; };
  put(5, 7, 1); put(6, 7, 1); put(7, 5, 1); put(7, 6, 1); // (7,7) makes a double three
  put(0, 0, 2); put(2, 0, 2); put(4, 0, 2); put(6, 0, 2);
  h.fire('room:joined', joined({ settings: { boardSize: 15, winningRule: 'renju' }, gameState: gameState({ board: b, moveCount: 8, winningRule: 'renju' }), timerSync: sync('black') }));
  await flush();
  expect(board().forbidden).toContainEqual({ x: 7, y: 7 });
  let renders = 0;
  const o = options as any; const old = o.__r;
  o.__r = (v: unknown) => { renders++; old?.(v); };
  board().onCellClick(10, 10);
  h.fire('game:moved2', encode({ x: 10, y: 10, color: 'BLACK', nextTurn: 'opp', moveCount: 9, gameOver: false, result: null, timerSync: sync('white') }));
  await vi.advanceTimersByTimeAsync(1000);
  o.__r = old;
  expect(renders).toBe(0);
  expect(board().forbidden).toEqual([]); // White to move
});

test('requests: undo / time / draw (two taps) / resign (two taps); one at a time; rated hides undo and time', async () => {
  await click('act-undo');
  await click('act-time');
  expect([sent('game:undo_request'), sent('game:request_time')]).toEqual([1, 1]);
  await click('act-draw');
  expect(sent('game:draw_offer')).toBe(0);
  expect(q('confirm-prompt')!.textContent).toContain('room.confirm_draw');
  await click('act-draw');
  expect(sent('game:draw_offer')).toBe(1);
  h.fire('game:draw_offered', { from: 'me' });
  await flush();
  expect((q('act-draw') as HTMLButtonElement).disabled).toBe(true);
  expect(q('waiting-draw')).not.toBeNull();
  store.request('draw');
  expect(sent('game:draw_offer')).toBe(1);
  await click('act-resign');
  await vi.advanceTimersByTimeAsync(3100); // the arm runs out
  await click('act-resign');
  expect(sent('game:resign')).toBe(0);
  await click('act-resign');
  expect(sent('game:resign')).toBe(1);
  h.fire('room:joined', joined({ gameState: gameState({ rated: true }), timerSync: sync('black') }));
  await flush();
  expect([q('act-undo'), q('act-time'), !!q('act-draw')]).toEqual([null, null, true]);
  store.request('undo');
  expect(sent('game:undo_request')).toBe(1);
});

test('view-only tab: no actions, no requests, no answers, no sounds', async () => {
  const s = sounds();
  h.fire('room:control', { roomId: ID, controlling: false });
  await flush();
  expect([q('act-draw'), q('act-resign')]).toEqual([null, null]);
  store.request('undo'); store.resign(); store.answer('draw', true); store.openingChoice('black');
  moved(1, 1, 1);
  h.fire('game:ended', { result: { winner: 'me' } });
  expect(h.client.emit).not.toHaveBeenCalled();
  expect([s.move, s.win].map((f) => f.mock.calls.length)).toEqual([0, 0]);
  h.fire('room:control', { roomId: ID, controlling: true });
});

test('sounds: own move at the click and not again on confirm; opponent move on arrival; last 10 s beep; win / lose', async () => {
  const s = sounds();
  board().onCellClick(7, 7);
  expect(s.move.mock.calls).toEqual([[false]]);
  moved(7, 7, 1);
  expect(s.move).toHaveBeenCalledTimes(1);
  moved(8, 8, 2);
  expect(s.move.mock.calls.at(-1)).toEqual([true]);
  // My clock: 3 s left → one beep per tick; the opponent's low clock never beeps here.
  h.fire('timer:sync', { black: 3, white: 600, activeColor: 'black', running: true, deadline: Date.now() + 3000, serverTime: Date.now() });
  await vi.advanceTimersByTimeAsync(1000);
  expect(s.tick).toHaveBeenCalledTimes(1);
  h.fire('game:ended', { result: { winner: 'opp' } });
  expect([s.win, s.lose].map((f) => f.mock.calls.length)).toEqual([0, 1]);
});

test('chat: messages, system codes, rating and series lines; send with ack retry; text stays text', async () => {
  h.fire('chat:message', { from: 'opp', fromId: 'opp', text: '&lt;b&gt;hi' });
  h.fire('chat:message', { isSystem: true, code: 'SOME_EVENT', text: 'vi text' });
  h.fire('rating:update', { category: 'freestyle', players: [{ userId: 'me', before: 1500, after: 1512, delta: 12 }] });
  h.fire('series:update', { total: 3, score: { me: 1, opp: 0 } });
  await flush();
  const items = [...q('chat')!.children].map((li) => (li.querySelector('.chat-msg__bubble') ?? li).textContent);
  expect(items[0]).toBe('opproom.player_tag<b>hi');
  expect(q('chat')!.querySelector('b b')).toBeNull(); // not parsed as markup
  expect(items[1]).toBe('sys.some_event');
  expect(items.slice(2)).toEqual(['sys.rating_update', 'series.status']);
  const input = q('chat-input') as HTMLInputElement;
  input.value = '  hello  '; input.dispatchEvent(new Event('input'));
  await flush();
  await click('chat-send');
  expect(h.client.acks[0]).toMatchObject({ ev: 'chat:message', data: { text: 'hello' } });
  expect(input.value).toBe('');
  h.client.socket.connected = true;
  h.client.acks[0]!.cb(new Error('timeout'));
  h.client.acks[1]!.cb(new Error('timeout'));
  h.client.acks[2]!.cb(new Error('timeout'));
  h.client.socket.connected = false; // the fake socket has no emit for the page effect
  expect(h.client.acks.map((a) => a.data.cid)).toEqual(Array(3).fill(h.client.acks[0]!.data.cid));
  expect(store.chat.value.at(-1)!.text).toBe('⚠ room.chat_not_sent');
});

test('scores and spectators: game:ended carries the score table; host kicks a watching spectator outside a game', async () => {
  h.fire('game:ended', { result: { winner: 'me' }, scoreTable: { me: { name: 'me', win: 1 }, opp: { name: 'opp', loss: 1 } }, scoreHistory: [{ players: [{ name: 'x', win: 2 }, { name: 'y', win: 1 }] }] });
  h.fire('room:updated', { state: 'waiting', users: { upserts: [{ ...user('spec', 1), slot: null }, { ...user('away', 1), slot: null, presence: 'away' }] } });
  await flush();
  await click('tab-people');
  expect([...q('score')!.querySelectorAll('tbody tr')].map((tr) => tr.textContent)).toEqual(['me100', 'opp010']);
  expect(q('score-history')!.textContent).toContain('2–1');
  expect(q('spectators')!.textContent).toBe('specroom.kick'); // the away viewer is not listed (#373)
  await click('kick-spec');
  expect(h.client.emit).toHaveBeenCalledWith('room:kick', { userId: 'spec' });
  h.fire('room:updated', { hostId: 'opp' });
  await flush();
  expect(q('kick-spec')).toBeNull();
  store.kick('spec');
  expect(sent('room:kick')).toBe(1);
});

test('settings: the host edits outside a game (whole set, Renju openings only on 15×15); others read a summary', async () => {
  h.fire('room:updated', { state: 'waiting', settings: { boardSize: 17, winningRule: 'renju', timerMode: 'per_move', timerSeconds: 30, timerIncrementSeconds: 5 } });
  await flush();
  await click('tab-settings');
  expect((q('set-opening')!.querySelector('[value=yamaguchi]') as HTMLOptionElement).disabled).toBe(true);
  const sel = q('set-board') as HTMLSelectElement;
  sel.value = '15'; sel.dispatchEvent(new Event('change'));
  expect(h.client.emit).toHaveBeenLastCalledWith('room:settings', { settings: {
    boardSize: 15, winningRule: 'renju', ruleWall: false, rulePortal: false, ruleSwap2: false, openingRule: null, ranked: true,
    timerMode: 'per_move', timerSeconds: 30, timerIncrementSeconds: 0,
  } });
  h.fire('room:updated', { hostId: 'opp' });
  await flush();
  expect(q('settings-form')).toBeNull();
  expect(q('settings-summary')!.textContent).toBe('settings.summary');
  store.saveSettings({ boardSize: 19 });
  expect(sent('room:settings')).toBe(1);
});

test('rematch: game:init clears the opening preview and offers; chat survives', async () => {
  openingGame();
  swap2State({ openingPhase: 'place3' }, { nextColor: 'WHITE', lastStone: { x: 1, y: 1 } });
  h.fire('game:undo_offered', { from: 'opp' });
  h.fire('chat:message', { from: 'opp', fromId: 'opp', text: 'kept' });
  h.fire('game:init', gameState({ gameId: 'g2' }));
  await flush();
  expect([board().lastMove, board().myColor, store.offers.value.undo]).toEqual([null, 'BLACK', undefined]);
  expect(q('opening')).toBeNull();
  expect(q('act-draw')).not.toBeNull();
  expect(store.chat.value.at(-1)?.text).toBe('kept'); // chat survives a rematch, cleared only on leave
});

test('settings: a second change before the server echo keeps the first one', async () => {
  h.fire('room:updated', { state: 'waiting', settings: { boardSize: 17, winningRule: 'freestyle', timerMode: 'per_move', timerSeconds: 30 } });
  await flush();
  await click('tab-settings');
  const board = q('set-board') as HTMLSelectElement;
  board.value = '15'; board.dispatchEvent(new Event('change'));
  await flush(); // re-rendered with the old settings (no echo yet)
  const rule = q('set-rule') as HTMLSelectElement;
  rule.value = 'renju'; rule.dispatchEvent(new Event('change'));
  expect(h.client.emit.mock.calls.at(-1)![1]).toMatchObject({ settings: { boardSize: 15, winningRule: 'renju' } });
});

test('invite: the host lists online players and invites one; a refusal shows the server reason', async () => {
  const calls: Array<{ url: string; body?: string }> = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push({ url, body: init?.body as string | undefined });
    if (url.endsWith('/online')) return new Response(JSON.stringify({ players: [{ username: 'ann', displayName: 'Ann' }, { username: 'bob', displayName: 'Bob' }] }));
    const to = JSON.parse(init!.body as string).to;
    return to === 'ann' ? new Response('{}') : new Response(JSON.stringify({ error: 'busy' }), { status: 409 });
  });
  me.value = { ...h.user, isGuest: false };
  await flush();
  await click('invite-open');
  await flush();
  const buttons = () => [...q('invite')!.querySelectorAll<HTMLButtonElement>('li button')];
  expect(buttons().map((b) => b.textContent)).toEqual(['room.invite_btn', 'room.invite_btn']);
  buttons()[0]!.click(); await flush();
  expect(JSON.parse(calls[1]!.body!)).toEqual({ to: 'ann', roomId: ID });
  expect([buttons()[0]!.textContent, buttons()[0]!.disabled]).toEqual(['room.invite_sent', true]);
  buttons()[1]!.click(); await flush();
  expect(q('invite')!.querySelector('[role=alert]')!.textContent).toBe('busy');
  expect(buttons()[1]!.disabled).toBe(false);
  vi.unstubAllGlobals();
  me.value = h.user;
});

test('a guest host gets no invite button', async () => {
  expect(q('invite-open')).toBeNull();
});

// ── #600: rail extras ───────────────────────────────────────────────────────

const rows = () => [...document.querySelectorAll('#moves-list li')].map((li) => li.textContent);
const cur = () => document.querySelector('#moves-list .moves__cur')?.textContent;

test('moves tab: appends per move without rendering, undo and a new game rebuild', async () => {
  moved(0, 0, 1);
  await click('tab-moves');
  expect(rows()).toEqual(['1A15']); // bound after the move: drawn in full
  let renders = 0;
  const o = options as any; const old = o.__r;
  o.__r = (v: unknown) => { renders++; old?.(v); };
  moved(1, 1, 2); moved(2, 2, 3);
  expect(renders).toBe(0);
  o.__r = old;
  expect(rows()).toEqual(['1A15B14', '2C13']);
  expect(cur()).toBe('C13');
  h.fire('game:undo_applied', { cleared: [{ x: 2, y: 2 }, { x: 1, y: 1 }], currentTurn: 'opp', moveCount: 1 });
  expect([rows(), cur()]).toEqual([['1A15'], 'A15']);
  h.fire('game:init', gameState({ gameId: 'g2' }));
  await flush();
  expect(rows()).toEqual(['room.moves_empty']);
});

test('👏: played here once and sent, throttled; others’ reactions float; neither renders', async () => {
  const box = () => document.querySelector('[data-testid=reacts]')!;
  let renders = 0;
  const o = options as any; const old = o.__r;
  o.__r = (v: unknown) => { renders++; old?.(v); };
  store.react();
  store.react();
  expect([sent('room:react'), box().children.length]).toEqual([1, 5]);
  h.fire('room:react', { kind: 'heart', fromId: 'opp' });
  h.fire('room:react', { kind: 'nope', fromId: 'opp' });
  expect([box().children.length, box().children[5]!.textContent, renders]).toEqual([10, '❤️', 0]);
  o.__r = old;
});

test('rules of the table and the rated badge', async () => {
  h.fire('room:joined', joined({ settings: { boardSize: 15, winningRule: 'caro', ruleWall: true }, gameState: gameState(), timerSync: sync('black') }));
  await flush();
  expect(document.querySelector('[data-testid=mode]')!.textContent).toBe('room.mode_friendly'); // gs.rated=false wins
  await click('rules-open');
  expect([...document.querySelectorAll('[data-testid=rules] [data-rule]')].map((s) => s.getAttribute('data-rule'))).toEqual(['caro', 'wall']);
});

test('#659 spectator messages use the room photo and recover from a failed image', async () => {
  const avatarUrl = '/api/profile/avatar/zed.webp?v=7';
  h.fire('room:updated', { users: { upserts: [{ ...user('zed', 1), slot: null, frameTier: 10, avatarUrl }] } });
  h.fire('chat:message', { from: 'Zed', fromId: 'zed', text: 'hay' });
  await flush();
  const image = document.querySelector<HTMLImageElement>('.fly__av img')!;
  expect(image.getAttribute('src')).toBe(avatarUrl);
  image.dispatchEvent(new Event('error'));
  expect(image.src).toContain('player-default');
  expect(image.closest('.rk-frame--10')).not.toBeNull();
});

test('chat on the stage: a player’s line by their seat, a spectator’s passes over the board', async () => {
  (document.querySelector('[data-testid=tab-moves]') as HTMLElement).click(); // desktop: bubbles stand in for a chat out of sight (#658)
  await flush();
  h.fire('chat:message', { from: 'opp', fromId: 'opp', text: 'gg &lt;3' });
  h.fire('chat:message', { from: 'Zed', fromId: 'zed', text: 'hay' });
  await flush();
  expect(document.querySelector('[data-testid=bubble][data-user=opp]')!.textContent).toBe('gg <3');
  expect(document.querySelector('[data-testid=passing] .fly__text')!.textContent).toBe('Zed hay');
  await vi.advanceTimersByTimeAsync(9000);
  expect(document.querySelector('[data-testid=bubble]')).toBeNull();
  expect(document.querySelector('[data-testid=passing]')!.children).toHaveLength(0);
});

test('score hero: head-to-head of the seats, dots, crosstable of everyone', async () => {
  const entry = (userId: string, name: string, win: number, loss: number) => ({ userId, name, win, loss, draw: 0 });
  h.fire('room:updated', {
    scoreTable: { me: entry('me', 'me', 2, 1), opp: entry('opp', 'opp', 1, 2) },
    scoreHistory: [{ players: [entry('me', 'me', 1, 0), entry('zed', 'Zed', 0, 1)] }],
    gameLog: [{ winnerId: 'me', players: [{ userId: 'me' }, { userId: 'opp' }] }, { winnerId: 'opp', players: [{ userId: 'me' }, { userId: 'opp' }] }],
  });
  await flush();
  expect(document.querySelector('.score-hero__num')!.textContent).toBe('1–2'); // opponent first, as the cards
  expect([...document.querySelectorAll('.score-dot')].map((d) => d.className.slice(-1))).toEqual(['r', 'l']);
  expect([...document.querySelectorAll('[data-testid=crosstable] tbody tr')].map((tr) => tr.textContent)).toEqual(['1me—2–11–03', '2opp1–2—1', '3Zed0–1—0']);
});

test('phone: a swipe up on the stage opens the sheet, a swipe down or a tap does not (= room-stage.js, #604)', async () => {
  const { isPhone } = await import('../src/room-extras');
  isPhone.value = true;
  await flush();
  const stage = document.getElementById('stage')!;
  const drag = async (from: number, to: number) => {
    stage.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientY: from }));
    stage.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientY: to }));
    await flush();
    return document.getElementById('rsheet')!.dataset.open;
  };
  expect(await drag(500, 480)).toBe('false');
  expect(await drag(500, 600)).toBe('false');
  expect(await drag(600, 500)).toBe('true');
  isPhone.value = false;
});

test('seat clocks carry their time in the commit that creates them (v1 fills them in the same render)', () => {
  const host = document.getElementById('app')!;
  render(null, host);
  render(<Room />, host); // no flush: nothing deferred to an effect has run yet
  expect(document.querySelector('[data-testid=clock-black]')!.textContent).toBe('10:00');
  expect(document.querySelector('[data-testid=clock-white]')!.textContent).toBe('10:00');
});

test('bare /room (no ?id=) goes back to the lobby instead of keeping the entry overlay (#40)', async () => {
  navigate('/room');
  await flush();
  expect(route.value.name).toBe('home');
});

test('a kicked tab opens no socket until Login has read the notice (the dead cookie would reload it away)', async () => {
  expect(await logout()).toBe(true);
  sessionStorage.setItem('gvn_kicked_notice', '1');
  expect(connect()).toBeNull();
  sessionStorage.removeItem('gvn_kicked_notice');
  expect(connect()).not.toBeNull();
});

test('#609: in a room, Back keeps the room and says how to leave', async () => {
  const { startRouter } = await import('../src/router');
  const { toasts } = await import('../src/shell-store');
  startRouter();
  const popped = new Promise((done) => window.addEventListener('popstate', done, { once: true }));
  history.back();
  await vi.advanceTimersByTimeAsync(20);
  await popped;
  expect([route.value.name, route.value.query.get('id')]).toEqual(['room', ID]);
  expect(toasts.value.map((x) => x.text)).toEqual([expect.stringContaining('Rời phòng')]);
  expect(h.client.detach).not.toHaveBeenCalled();
});

test('#611: the settings tab switches board look and tap mode live; the Board look link comes back to this room', async () => {
  localStorage.clear();
  (window as any).BoardPrefs.reset();
  await click('tab-settings');
  const pick = async (v: string) => { document.querySelector<HTMLButtonElement>(`#settings-panel [data-value="${v}"]`)!.click(); await flush(); };
  const pressed = (v: string) => document.querySelector(`#settings-panel [data-value="${v}"]`)!.getAttribute('aria-pressed');
  expect([pressed('paper'), pressed('double')]).toEqual(['true', 'true']);

  await pick('stone');
  expect(board().displayMode).toBe('stone');
  expect(pressed('stone')).toBe('true');

  board()._pendingCell = { x: 7, y: 7 };
  await pick('single');
  expect([board().clickMode, board()._pendingCell, localStorage.getItem('gomoku_click_mode')]).toEqual(['single', null, 'single']);
  expect(pressed('single')).toBe('true');

  const link = document.querySelector<HTMLAnchorElement>('.board-look-link')!;
  expect(link.getAttribute('href')).toBe(`/settings?return=${encodeURIComponent(roomPath(ID))}#look`);
  localStorage.clear();
  (window as any).BoardPrefs.reset();
});

// "Leave room" lands on the Rooms page; the match-end "Back to home" button still goes home.
test('leaving a room opens the Rooms page, the match-end home button opens home', async () => {
  const left = async (leave: () => void) => {
    navigate('/'); navigate(roomPath(ID));
    h.fire('room:joined', joined());
    await flush();
    leave();
    h.fire('room:left');
    await flush();
    return [route.value.name, route.value.hash];
  };
  expect(await left(() => store.leaveRoom())).toEqual(['home', '#rooms']);
  expect(await left(() => store.leaveRoom('/'))).toEqual(['home', '']);
  expect(await left(() => {})).toEqual(['home', '#rooms']); // left by the server (another tab of this user)
});

// #620: the dock's 1×/2× switch (phone, seated only).
const clickBtn = () => document.querySelector<HTMLButtonElement>('[data-testid=click-mode]');

test('#620 click-mode switch: seated phone player flips board, storage and the settings choice', async () => {
  expect(clickBtn()).toBeNull(); // desktop
  isPhone.value = true;
  try {
    localStorage.setItem('gomoku_click_mode', 'double');
    await flush();
    expect(clickBtn()!.textContent).toBe('2×');
    clickBtn()!.click();
    await flush();
    expect([clickBtn()!.textContent, localStorage.getItem('gomoku_click_mode'), board().clickMode]).toEqual(['1×', 'single', 'single']);
    setClickMode('double'); // the Settings tab's control
    await flush();
    expect(clickBtn()!.textContent).toBe('2×');
    // The sheet's Settings tab follows the dock button.
    document.querySelector<HTMLButtonElement>('[data-testid=tab-settings]')!.click();
    await flush();
    const seg = () => document.querySelector('[role=group][aria-label="' + t('gset.click_mode_default') + '"] [aria-pressed=true], [aria-label="' + t('gset.click_mode_default') + '"] [aria-checked=true]')?.textContent;
    expect(seg()).toBe(t('settings.click_double'));
    clickBtn()!.click();
    await flush();
    expect([seg(), clickBtn()!.dataset.hint]).toEqual([t('settings.click_single'), t('settings.click_single')]);
    await vi.advanceTimersByTimeAsync(1600);
    expect(clickBtn()!.dataset.hint).toBeUndefined();
    h.fire('room:updated', { users: { removed: ['me'] } });
    await flush();
    expect(clickBtn()).toBeNull(); // spectator
  } finally {
    isPhone.value = false;
  }
});

test('#655: leaving a live game asks in the site modal (no native confirm); Cancel stays, Leave sends room:leave', async () => {
  mountConfirmHost();
  const native = vi.spyOn(window, 'confirm');
  await click('leave');
  expect(native).not.toHaveBeenCalled();
  expect(confirmOpen()).toBe(true);
  expect(sent('room:leave')).toBe(0);
  await answerConfirm(flush, false);
  expect([confirmOpen(), sent('room:leave')]).toEqual([false, 0]);
  await click('leave');
  await answerConfirm(flush);
  expect([confirmOpen(), sent('room:leave')]).toEqual([false, 1]);
  native.mockRestore();
});

// ── #658 desktop right dock and Focus Mode ──────────────────────────────────

const sel = (s: string) => document.querySelector(s) as HTMLElement | null;
const toggle = () => sel('[data-testid=dock-toggle]');
const focused = () => !!sel('main.room--focus');
const esc = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

test('#658 Focus Mode: ‹ › and Esc toggle it; clocks, board and the chosen tab survive and stay live', async () => {
  sel('[data-testid=tab-moves]')!.click();
  await flush();
  const nodes = () => ['[data-testid=clock-black]', '[data-testid=clock-white]', '#game-canvas', '#moves-grid'].map(sel);
  const before = nodes();
  expect(toggle()!.getAttribute('aria-expanded')).toBe('true');
  toggle()!.click();
  await flush();
  expect(focused()).toBe(true);
  expect(toggle()!.getAttribute('aria-expanded')).toBe('false');
  moved(7, 7, 1);
  await vi.advanceTimersByTimeAsync(3000);
  expect(sel('[data-testid=clock-white]')!.textContent).toBe('9:57');
  expect(sel('.seatcard--turn')!.dataset.clock).toBe('white');
  esc();
  await flush();
  expect(focused()).toBe(false);
  nodes().forEach((n, i) => expect(n).toBe(before[i]));
  expect(sel('[data-testid=tab-moves]')!.getAttribute('aria-selected')).toBe('true');
  expect(sel('#moves-grid')!.children).toHaveLength(1);
  toggle()!.click(); await flush();
  toggle()!.click(); await flush();
  expect(focused()).toBe(false);
});

test('#658 a chat line that arrives in Focus Mode is there, scrolled to, after reopening', async () => {
  toggle()!.click();
  await flush();
  const list = sel('#chat-messages')!;
  Object.defineProperty(list, 'scrollHeight', { value: 777, configurable: true });
  list.scrollTop = 0;
  h.fire('chat:message', { from: 'opp', fromId: 'opp', text: 'while away' });
  await flush();
  list.scrollTop = 0; // what display:none does to it
  esc();
  await flush();
  expect(list.textContent).toContain('while away');
  expect(list.scrollTop).toBe(777);
});

test('#658 Esc closes a dialog or the menu first, Focus Mode after', async () => {
  toggle()!.click();
  await flush();
  sel('[data-testid=room-menu]')!.click();
  await flush();
  esc();
  await flush();
  expect(sel('#room-menu')!.hidden).toBe(true);
  expect(focused()).toBe(true);
  mountConfirmHost();
  sel('[data-testid=leave]')!.click();
  await flush();
  expect(sel('[data-testid=confirm-dialog]')).not.toBeNull();
  esc();
  await flush();
  expect(sel('[data-testid=confirm-dialog]')).toBeNull();
  expect(focused()).toBe(true);
  esc();
  await flush();
  expect(focused()).toBe(false);
});

test('#658 requests stay answerable in Focus Mode; opening Settings from the menu reopens the dock', async () => {
  toggle()!.click();
  await flush();
  h.fire('game:draw_offered', { from: 'opp', fromName: 'opp' });
  await flush();
  expect(focused()).toBe(true);
  expect(sel('[data-testid=offer-draw] button')).not.toBeNull();
  sel('[data-testid=room-settings]')!.click();
  await flush();
  expect(focused()).toBe(false);
  expect(sel('[data-testid=tab-settings]')!.getAttribute('aria-selected')).toBe('true');
});

test('#658 an empty waiting room can collapse and reopen before anyone sits', async () => {
  h.fire('room:joined', joined({ state: 'waiting', users: [], gameState: null }));
  await flush();
  toggle()!.click(); await flush();
  expect(focused()).toBe(true);
  esc(); await flush();
  expect(focused()).toBe(false);
  toggle()!.click(); await flush();
  h.fire('game:init', gameState({ gameId: 'g2' })); await flush();
  expect(focused()).toBe(false);
});

test('#658 no toggle on phones, in a player’s opening or after a game; the next game starts expanded', async () => {
  isPhone.value = true; await flush();
  expect(toggle()).toBeNull();
  isPhone.value = false; await flush();
  toggle()!.click(); await flush();
  expect(focused()).toBe(true);
  h.fire('game:ended', { result: { winner: 'me' } }); await flush();
  expect(toggle()).toBeNull();
  expect(focused()).toBe(false);
  h.fire('game:init', gameState({ gameId: 'g2' })); await flush();
  expect(toggle()).not.toBeNull();
  expect(focused()).toBe(false);
  openingGame(); await flush();
  expect(toggle()).toBeNull();
});

test('#658 dock score line: round from the capped log, head-to-head by seat, time control; it opens the crosstable', async () => {
  const p = [{ userId: 'me' }, { userId: 'opp' }];
  h.fire('room:updated', { gameLog: [{ n: 31, winnerId: 'me', players: p }, { n: 32, winnerId: 'opp', players: p }],
    scoreTable: { me: { name: 'me', win: 2, loss: 1, draw: 0 }, opp: { name: 'opp', win: 1, loss: 2, draw: 0 } }, settings: { boardSize: 15, timerMode: 'per_move', timerSeconds: 45 } });
  await flush();
  const spans = [...sel('[data-testid=dock-head]')!.children].map((e) => e.textContent);
  expect(spans).toEqual([t('room.game_no', { n: 33 }), '1 – 2', t('settings.timer_move_low', { n: 45, inc: 0 })]);
  expect(sel('#dock-score')!.hidden).toBe(true);
  sel('[data-testid=dock-head]')!.click();
  await flush();
  expect(sel('#dock-score')!.hidden).toBe(false);
  expect(sel('#dock-score [data-testid=crosstable]')).not.toBeNull();
});

test('#658 the gutters follow the board background, also when the look changes', async () => {
  const prefs = (window as any).BoardPrefs;
  const bg = () => sel('main.room')!.style.getPropertyValue('--board-bg');
  const want = () => { const p = prefs.get(); return p[p.theme].bg; };
  expect(bg()).toBe(want());
  const was = prefs.get().theme;
  const old = bg();
  prefs.set({ theme: was === 'stone' ? 'paper' : 'stone' });
  expect(bg()).toBe(want());
  expect(bg()).not.toBe(old);
  prefs.set({ theme: was });
});

// #434 (ported by B672 from v1's seatIsQuiet table): the socket may be dropped to leave long-polling only when quiet.
const seated = [user('me', 1), user('opp', 2)];
test.each([
  ['viewer of an ongoing game', [user('a', 1), user('b', 2)], { players: [{ userId: 'a', displayName: 'a', color: 'BLACK' }, { userId: 'b', displayName: 'b', color: 'WHITE' }] }, true],
  ['seated, no game', seated, null, true],
  ['seated, game finished', seated, { status: 'finished' }, true],
  ['seated, game ongoing', seated, { status: 'ongoing' }, false],
  ['seated, opponent dropped', seated, { status: 'interrupted' }, false],
  ['seated and ready, no game', [{ ...user('me', 1), ready: true }, user('opp', 2)], null, false],
] as Array<[string, object[], Partial<GameState> | null, boolean]>)('quiet reconnect: %s', async (_l, users, game, want) => {
  h.fire('room:joined', joined({ users, gameState: game && gameState(game), timerSync: sync('black') }));
  await flush();
  expect((h.client as any).quietReconnectOk()).toBe(want);
});


// The rest of v1's renju-opening-ui (#672); offers, offer clicks, swap and declare are pinned above.
const rxStep = async (swap2: object, o: Partial<GameState> = {}) => {
  h.fire('game:init', gameState({ swap2: { enabled: true, openingPhase: `rx_${(swap2 as { step: string }).step}`, firstPlayerId: 'me', secondPlayerId: 'opp', tentativeBlackId: 'me', offers: [], maxN: 10, ...swap2 } as never, ...o }));
  await flush();
  return document.querySelector<HTMLElement>('[data-testid=opening]')!;
};

test('Renju opening, place step: central 5x5 zone on the board, Black preview, a click places', async () => {
  await rxStep({ rule: 'taraguchi10', step: 'place', stoneColor: 'BLACK', zone: 2 });
  expect(board()).toMatchObject({ interactive: true, myColor: 'BLACK', showZones: true });
  expect(board().firstMoveZones).toContainEqual({ x: 5, y: 5 });
  board().onCellClick(6, 6);
  expect(h.client.emit).toHaveBeenCalledWith('game:swap2_place', { x: 6, y: 6 });
});

test('Renju opening, centre step: one point needs no highlighted zone', async () => {
  const box = await rxStep({ rule: 'taraguchi10', step: 'place', stoneColor: 'BLACK', zone: 0 });
  expect(board().showZones).toBe(false);
  expect(box.textContent).toContain('game.rx_place_centre');
});

test('Renju opening, Taraguchi choice step: three options incl. offering 10', async () => {
  const box = await rxStep({ rule: 'taraguchi10', step: 'choice' });
  expect([...box.querySelectorAll<HTMLElement>('[data-action=swap2Choose]')].map((b) => b.dataset.arg)).toEqual(['stay', 'swap', 'offer']);
});

test('Renju opening, Yamaguchi declare: 1..10, the picked number is sent', async () => {
  const box = await rxStep({ rule: 'yamaguchi', step: 'declare' });
  const select = box.querySelector<HTMLSelectElement>('.rx-declare-n')!;
  expect([...select.options].map((o) => o.value)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
  select.value = '4';
  box.querySelector<HTMLButtonElement>('[data-action=rxDeclare]')!.click();
  expect(h.client.emit).toHaveBeenCalledWith('game:swap2_choice', { choice: 'declare', n: 4 });
});

test('Renju opening, pick step: offers on the board; the opponent only waits', async () => {
  const offers = [{ x: 1, y: 1 }, { x: 3, y: 3 }];
  await rxStep({ rule: 'yamaguchi', step: 'pick', offers, tentativeBlackId: 'opp' });
  expect(board()).toMatchObject({ offers, interactive: true });
  const waiting = await rxStep({ rule: 'yamaguchi', step: 'pick', offers }, { currentTurn: 'opp' });
  expect(board().interactive).toBe(false);
  expect(waiting.querySelector('button[data-action=swap2Choose]')).toBeNull();
  expect(waiting.textContent).toContain('game.rx_wait_pick');
});

// ── #672: v1 room guards whose behaviour v2 still has ──
const spectator = (id: string, o: object = {}) => ({ ...user(id, 1), slot: null, ...o });

test('game:absent (#493): a chat line each time, and the game stays ongoing', async () => {
  const before = store.chat.value.length;
  h.fire('game:absent', { playerName: 'Xu', abortable: false });
  expect(store.currentGame()!.status).toBe('ongoing');
  h.fire('game:absent', { playerName: 'Xu', abortable: true });
  expect(store.chat.value.slice(before).map((m) => store.systemText(m))).toEqual([t('room.absent', { name: 'Xu' }), t('room.absent_abortable', { name: 'Xu' })]);
});

// room-entry-overlay, #367
test('room:joined records the room on the socket auth for a later reconnect, keeping what was there', () => {
  h.client.socket.auth = { reconnect: true };
  h.fire('room:joined', joined({ gameState: gameState() }));
  expect(h.client.socket.auth).toMatchObject({ reconnect: true, roomId: ID });
});

// #683
test('entry overlay: hint while waiting, then fades out on room:joined', async () => {
  const app = document.getElementById('app')!;
  render(null, app);
  navigate('/');
  await flush();
  navigate(roomPath(ID));
  render(<Room />, app);
  await flush();
  const overlay = () => document.getElementById('room-entry-overlay');
  expect(overlay()!.querySelector('.game-overlay__slow')!.textContent).toBe(t('conn.lagging'));
  expect(overlay()!.classList.contains('leaving')).toBe(false);
  h.fire('room:joined', joined({ gameState: gameState() }));
  await flush();
  expect(overlay()!.classList.contains('leaving')).toBe(true);
  await vi.advanceTimersByTimeAsync(300);
  expect(overlay()).toBeNull();
});

// room-score-table-sort
test('score rows: points (draw = ½), then wins, then fewer losses', () => {
  const rows = (scoreTable: object) => store.scoreRows({ users: [], scoreTable } as never).map((e) => e.name);
  expect(rows({ a: { name: 'A', loss: 3 }, b: { name: 'B', win: 3 }, c: { name: 'C', win: 1 } })).toEqual(['B', 'C', 'A']);
  expect(rows({ a: { name: 'A', draw: 2 }, b: { name: 'B', win: 1, loss: 5 }, c: { name: 'C', win: 1, loss: 1 } })).toEqual(['C', 'B', 'A']);
});

// room-ui-viewer-presence-dot, #373
test.each(['away', 'disconnected'])('spectators: a %s guest is not listed, and the panel hides when nobody watches', async (presence) => {
  h.fire('room:updated', { users: { upserts: [spectator('g1', { presence })] } });
  await click('tab-people');
  expect(document.getElementById('users-panel')!.hidden).toBe(true);
  h.fire('room:updated', { users: { upserts: [spectator('g2', { presence: undefined })] } });
  await flush();
  expect(document.getElementById('users-panel')!.hidden).toBe(false);
  expect(q('spectators')!.textContent).toContain('g2');
  expect(q('spectators')!.textContent).not.toContain('g1');
});

// room-slot-status-active-inactive, #114/#491
test.each([
  ['playing', 'active', 'ready-dot--active pres-dot pres-dot--ok pres-dot--fill', 'room.status_active'],
  ['waiting', 'active', 'pres-dot--idle pres-dot--fill', 'room.status_waiting'],
  ['playing', 'away', 'pres-dot--warn pres-dot--half', 'room.status_away'],
  ['playing', 'disconnected', 'pres-dot--bad pres-dot--gap', 'room.status_disconnected'],
])('seat dot: room %s, presence %s', async (state, presence, cls, label) => {
  h.fire('room:updated', { state, users: { upserts: [{ ...user('opp', 2), presence, ready: state === 'waiting' }] } });
  await flush();
  const dot = q('seat-2')!.querySelector('.ready-dot')!;
  expect(dot.className).toContain(cls);
  expect(dot.getAttribute('aria-label')).toBe(t(label));
});

// room-copy-code-qr
test('the table code copies on click; the QR dialog shows an svg and closes', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  document.getElementById('room-id-nav')!.click();
  expect(writeText).toHaveBeenCalledWith(ID);
  await click('qr-open');
  await vi.waitFor(() => expect(q('qr')!.querySelector('.room-qr__img svg')).not.toBeNull());
  [...q('qr')!.querySelectorAll('button')].find((b) => b.textContent === t('common.close_x'))!.click();
  await flush();
  expect(q('qr')).toBeNull();
});

// room-site-links, #191
test('site links: hidden only while a seated player’s game is on', async () => {
  const links = () => document.getElementById('room-site-links');
  expect(links()).toBeNull();
  h.fire('game:ended', { result: { winner: 'me' } });
  await flush();
  expect([...links()!.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['/', '/#rooms', '/tournaments', '/rankings', '/clubs', '/puzzles']);
  h.fire('room:joined', joined({ users: [user('a', 1), user('opp', 2), spectator('me')], gameState: gameState({ players: [] }) }));
  await flush();
  expect(links()).not.toBeNull();
});

// room-settings-notice, #286 (last: setLang keeps its dictionary loaded for the file)
test('the settings-changed line names what changed and falls back to the generic one', async () => {
  await setLang('vi');
  const line = (changes: unknown[]) => store.systemText({ isSystem: true, code: 'ROOM_SETTINGS_CHANGED', vars: { changes } } as never);
  const named = line([{ k: 'boardSize', v: 19 }, { k: 'ranked', v: false }]);
  expect(named).toContain('19×19');
  expect(named).toContain('tắt');
  expect(named).not.toContain('{detail}');
  expect(line([])).toBe(t('sys.room_settings_changed'));
});

// #672, room-chat-ack-retry
const say = async (text: string) => {
  const input = q('chat-input') as HTMLInputElement;
  input.value = text; input.dispatchEvent(new Event('input'));
  await flush();
  await click('chat-send');
};

test('chat: an ack ends it; a miss while offline is resent on the next connect; each message has its own id', async () => {
  const socket = h.client.socket;
  const once: Array<() => void> = [];
  socket.once = (ev: string, fn: () => void) => { if (ev === 'connect') once.push(fn); };
  await say('a');
  h.client.acks[0]!.cb(null, { ok: true });
  expect(h.client.acks).toHaveLength(1);
  await say('b');
  expect(h.client.acks[1]!.data.cid).not.toBe(h.client.acks[0]!.data.cid);
  socket.connected = false;
  h.client.acks[1]!.cb(new Error('disconnected'));
  expect(h.client.acks).toHaveLength(2); // nothing sent into a dead socket
  socket.connected = true;
  once.forEach((f) => f());
  expect(h.client.acks).toHaveLength(3);
  expect(h.client.acks[2]!.data).toEqual(h.client.acks[1]!.data);
  h.client.acks[2]!.cb(null, { ok: true });
  socket.connected = false; // the fake socket has no emit for the page effect
});

// #672, room-ui-card-clocks and room-start-modal-countdown-server-clock
const waiting = async (o: object = {}) => {
  h.fire('room:joined', joined({ state: 'waiting', gameState: null, timerSync: null, ...o }));
  await flush();
};
const card = (where: 'top' | 'bottom') => document.getElementById(`seatcard-${where}`)!;

test('seats: I am at the bottom; a watcher sees seat #1 there', async () => {
  await waiting({ users: [user('opp', 1), user('me', 2)] });
  expect([card('bottom').dataset.slot, card('top').dataset.slot]).toEqual(['2', '1']);
  await waiting({ users: [user('p1', 1), user('p2', 2)] });
  expect([card('bottom').dataset.slot, card('top').dataset.slot]).toEqual(['1', '2']);
});

test('seats: an empty one offers "take seat" to a standing viewer only, locked outside the creator’s clubs (F453)', async () => {
  const watcher = (canSit: boolean) => ({ userId: 'me', displayName: 'me', slot: null, canSit });
  await waiting({ users: [user('opp', 1), watcher(true)] });
  expect(q('sit-2')).not.toBeNull();
  await waiting({ users: [user('opp', 1), watcher(false)] });
  expect(q('sit-2')).toBeNull();
  expect((document.querySelector('.seatcard__sit--locked') as HTMLButtonElement).disabled).toBe(true);
  await waiting({ users: [user('opp', 1), watcher(true)], state: 'playing' });
  expect(q('sit-2')).toBeNull();
  await waiting({ users: [user('me', 1)] });
  expect(q('sit-2')).toBeNull(); // already seated
});

test('seat names are text, with the full name in the tooltip (#413)', async () => {
  const long = '<img src=x> Nguyễn Hoàng Long Đại Việt 2026';
  await waiting({ users: [{ ...user('me', 1), displayName: long }, user('opp', 2)] });
  const name = card('bottom').querySelector('.seatcard__name')!;
  expect(name.textContent).toBe(long);
  expect(name.getAttribute('title')).toBe(long);
  expect(name.querySelector('img')).toBeNull();
});

test.each([[11, false], [10, true]])('a clock at %i s marks the card low: %s', async (secs, low) => {
  h.fire('timer:sync', { black: secs, white: 60, activeColor: 'black', running: true, deadline: Date.now() + secs * 1000, serverTime: Date.now() });
  await flush();
  expect(card('bottom').classList.contains('seatcard--low')).toBe(low);
  expect(card('top').classList.contains('seatcard--low')).toBe(false);
});

test.each([-8400, 0, 5000])('#170: the ready countdown follows the server clock, device off by %i ms', async (skew) => {
  const serverNow = () => Date.now() + skew;
  await waiting({ serverTime: serverNow(), readyDeadline: serverNow() + 15_000 });
  const left = () => document.querySelector('.start-modal__countdown span:last-of-type')!.textContent;
  expect(left()).toBe('15');
  await vi.advanceTimersByTimeAsync(2_500);
  expect(left()).toBe('13'); // ceil
  await vi.advanceTimersByTimeAsync(20_000);
  expect(left()).toBe('0'); // never negative
});

test('#170: room:updated moves the server offset; a stamp that is no number leaves it', async () => {
  await waiting();
  h.fire('room:updated', { serverTime: Date.now() + 5000 });
  expect(store.clock.serverNow()).toBe(Date.now() + 5000);
  for (const serverTime of [undefined, NaN, 'soon']) h.fire('room:updated', { serverTime });
  expect(store.clock.serverNow()).toBe(Date.now() + 5000);
  h.fire('room:updated', { serverTime: Date.now() });
});

// #672, room-nav-rules
test('nav popovers: one of menu and rules at a time; inside clicks keep it, outside and Escape close it', async () => {
  const menu = () => document.getElementById('room-menu')!.hidden;
  const rules = () => document.getElementById('rules-pop')!.hidden;
  await click('room-menu');
  expect([menu(), rules()]).toEqual([false, true]);
  await click('rules-open');
  expect([menu(), rules()]).toEqual([true, false]);
  document.getElementById('rules-pop-title')!.click();
  await flush();
  expect(rules()).toBe(false);
  await click('rules-open');
  expect(rules()).toBe(true);
  await click('room-menu');
  document.getElementById('btn-menu-rules')!.click();
  await flush();
  expect([menu(), rules()]).toEqual([true, false]);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  await flush();
  expect(rules()).toBe(true);
  await click('rules-open');
  document.getElementById('stage')!.click();
  await flush();
  expect(rules()).toBe(true);
});

// #692: v1 put the focus back on the button that opened the popover.
const el = (sel: string) => document.querySelector<HTMLElement>(sel)!;
const pressEsc = async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await flush(); };

test('Escape on the rules popover puts the focus back on its opener', async () => {
  await click('rules-open');
  el('.rules-pop__more a').focus();
  await pressEsc();
  expect(document.activeElement).toBe(q('rules-open'));
});

test('rules opened from the menu: Escape focuses the nav rules button, not the item hidden in the menu', async () => {
  await click('room-menu');
  el('#btn-menu-rules').click();
  await flush();
  el('.rules-pop__more a').focus();
  await pressEsc();
  expect(document.activeElement).toBe(q('rules-open'));
});

// #711: the menu closes over its own rules item; jsdom keeps focus on a hidden element, so check where it is.
const openRulesFromMenu = async () => {
  await click('room-menu');
  el('#btn-menu-rules').focus();
  el('#btn-menu-rules').click();
  await flush();
};

test('rules opened from the menu move the focus to the nav rules button, and Escape leaves it there', async () => {
  await openRulesFromMenu();
  expect(document.getElementById('rules-pop')!.hidden).toBe(false);
  expect(document.activeElement).toBe(q('rules-open'));
  await pressEsc();
  expect(document.getElementById('rules-pop')!.hidden).toBe(true);
  expect(document.activeElement).toBe(q('rules-open'));
});

test('rules opened from the menu: Escape with focus moved elsewhere does not steal it', async () => {
  await openRulesFromMenu();
  q('leave')!.focus();
  await pressEsc();
  expect(document.getElementById('rules-pop')!.hidden).toBe(true);
  expect(document.activeElement).toBe(q('leave'));
});

test('Escape with focus inside the menu puts it back on the menu button', async () => {
  await click('room-menu');
  el('#btn-room-settings').focus();
  await pressEsc();
  expect(document.getElementById('room-menu')!.hidden).toBe(true);
  expect(document.activeElement).toBe(q('room-menu'));
});

test.each([['rules-open', 'rules-pop', '.rules-pop__more a'], ['room-menu', 'room-menu', '#btn-room-settings']])(
  'focus is not stolen (%s): Escape with focus elsewhere, or a click outside', async (opener, pop, inside) => {
    await click(opener);
    q('leave')!.focus();
    await pressEsc();
    expect(document.getElementById(pop)!.hidden).toBe(true);
    expect(document.activeElement).toBe(q('leave'));
    for (const from of ['[data-testid=leave]', inside]) {
      await click(opener);
      el(from).focus();
      el('#stage').click();
      await flush();
      expect(document.getElementById(pop)!.hidden).toBe(true);
      expect(document.activeElement).not.toBe(q(opener));
    }
  });

test.each([
  ['a ranked room, two members', { ranked: true }, false, 'room.mode_rated'],
  ['an unranked room', { ranked: false }, false, 'room.mode_friendly'],
  ['a ranked room with a guest seated', { ranked: true }, true, 'room.mode_friendly'],
])('before a game the badge says what the server will do: %s', async (_n, settings, isGuest, mode) => {
  await waiting({ settings: { boardSize: 15, ...settings }, users: [user('me', 1), { ...user('opp', 2), isGuest }] });
  expect(q('mode')!.textContent).toBe(t(mode));
});

// #672, room-stage
const chatLine = async (from: string, text = 'x') => { h.fire('chat:message', { from, fromId: from, text }); await flush(); };

test('phone: lines count up while the sheet is closed (9+ cap); opening lands on Chat and clears; the scrim and Escape close', async () => {
  isPhone.value = true;
  await flush();
  await click('tab-moves');
  await chatLine('opp');
  expect(q('unread')!.textContent).toBe('1');
  for (let i = 0; i < 9; i++) await chatLine('opp');
  expect(q('unread')!.textContent).toBe('9+');
  await click('sheet-open');
  expect([q('sheet')!.dataset.open, q('unread'), q('tab-chat')!.getAttribute('aria-selected')]).toEqual(['true', null, 'true']);
  await chatLine('opp');
  expect(q('unread')).toBeNull(); // read as it arrives
  await click('sheet-scrim');
  expect(q('sheet')!.dataset.open).toBe('false');
  await click('sheet-open');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  await flush();
  expect(q('sheet')!.dataset.open).toBe('false');
  isPhone.value = false;
});

test('passing lines: at most 3, text only; a newer bubble replaces the old one', async () => {
  await click('tab-moves');
  for (const n of [1, 2, 3, 4]) await chatLine('zed', n === 4 ? '<b>4</b>' : String(n));
  const fly = [...q('passing')!.querySelectorAll('.fly__text')].map((e) => e.textContent);
  expect(fly).toEqual(['zed 2', 'zed 3', 'zed <b>4</b>']);
  expect(q('passing')!.querySelector('.fly__text b b')).toBeNull();
  await chatLine('opp', 'first');
  await chatLine('opp', 'second');
  expect([...document.querySelectorAll('[data-testid=bubble]')].map((b) => b.textContent)).toEqual(['second']);
});

test('reactions on screen are capped at 25', () => {
  for (let i = 0; i < 8; i++) h.fire('room:react', { kind: 'clap', fromId: 'opp' });
  expect(q('reacts')!.children).toHaveLength(25);
});

test('audience: hidden when nobody watches; 3 faces + "+N"; tap lists names; Escape and an outside press close', async () => {
  const stack = () => document.getElementById('aud-stack')!;
  const pop = () => document.getElementById('aud-pop')!;
  expect(stack().hidden).toBe(true);
  h.fire('room:updated', { state: 'waiting', users: { upserts: ['a', 'b', 'c', 'd', '<i>e'].map((n) => ({ ...user(n, 1), slot: null })) } });
  await flush();
  expect(stack().querySelectorAll('.aud__av')).toHaveLength(3);
  expect(stack().querySelector('.aud__more')!.textContent).toBe('+2');
  const tap = async () => { stack().click(); await flush(); };
  await tap();
  expect(pop().hidden).toBe(false);
  expect([...pop().querySelectorAll('.aud-pop__name')].map((e) => e.textContent)).toEqual(['a', 'b', 'c', 'd', '<i>e']);
  expect(pop().querySelectorAll('.btn-kick')).toHaveLength(5); // host, between games
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  await flush();
  expect(pop().hidden).toBe(true);
  await tap();
  document.getElementById('stage')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
  await flush();
  expect(pop().hidden).toBe(true);
});

// #672, ranked-toggle-rating-ui
test('the ranked toggle defaults on, is sent as chosen, and only a seated guest locks it', async () => {
  const box = async (o: object = {}) => {
    await waiting({ settings: { boardSize: 15, ...o }, users: [user('me', 1), user('opp', 2)] });
    await click('tab-settings');
    return [...q('settings-form')!.querySelectorAll('.toggle-row')].find((l) => l.textContent!.includes(t('room.ranked')))!.querySelector<HTMLInputElement>('input, [role=switch]')!;
  };
  expect((await box({ ranked: false })).checked).toBe(false);
  const input = await box();
  expect([input.checked, input.disabled]).toEqual([true, false]);
  input.click();
  await flush();
  expect(h.client.emit).toHaveBeenLastCalledWith('room:settings', { settings: expect.objectContaining({ ranked: false }) });
  h.fire('room:updated', { users: { upserts: [{ ...user('w', 1), slot: null, isGuest: true }] } });
  await flush();
  expect(input.disabled).toBe(false);
  h.fire('room:updated', { users: { upserts: [{ ...user('opp', 2), isGuest: true }] } });
  await flush();
  expect(input.disabled).toBe(true);
});

test('rating and series lines say my own delta, the score, the end and the Elo swap; junk adds nothing', async () => {
  await setLang('en');
  const last = (n: number) => store.chat.value.slice(-n).map((l) => l.text);
  h.fire('rating:update', { category: 'caro', players: [{ userId: 'opp', before: 1000, after: 1010, delta: 10 }, { userId: 'me', before: 1500, after: 1488, delta: -12, provisional: true }] });
  expect(last(1)[0]).toContain('1500');
  expect(last(1)[0]).toContain('−12');
  expect(last(1)[0]).not.toContain('1010');
  expect(last(1)[0]).toContain(t('sys.rating_provisional'));
  h.fire('series:end', { total: 3, score: { me: 2, opp: 1 }, winnerId: 'me', rating: { swap: { winnerId: 'me', winnerAfter: 1520 } } });
  const [end, swap] = last(2);
  expect(end).not.toContain('series.');
  expect(swap).toContain('1520');
  h.fire('series:end', { total: 2, score: { me: 1, opp: 1 }, winnerId: null });
  expect(last(1)[0]).not.toBe(end);
  const count = store.chat.value.length;
  for (const [ev, d] of [['series:update', {}], ['series:end', undefined], ['rating:update', { category: 'caro' }]] as const) h.fire(ev, d);
  expect(store.chat.value).toHaveLength(count);
  await setLang('vi');
});

test('no room, chat, rules or series text is joined with "·" (vi and en)', () => {
  const strings = raw('src/shared/js/i18n.js').split('\n').filter((l) => /^\s*'(room|chat|rules|series|sys|start_modal)\./.test(l));
  expect(strings.length).toBeGreaterThan(100);
  expect(strings.filter((l) => l.includes('·'))).toEqual([]);
  const code = ['src/pages/room.tsx', 'src/room-extras.tsx', 'src/room-store.ts'].map(raw).join('\n')
    .replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*/gm, '');
  expect(code).not.toContain('·');
});

// #672, room-nav-rules: the ≡ menu and the ticket
test('the ticket names the table in its title; Leave stays on the bar; invite copies the link; settings closes the menu', async () => {
  const writeText = vi.fn(async () => {});
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  await waiting({ roomName: 'Bàn của Long' });
  const ticket = document.getElementById('room-id-nav')!;
  expect(ticket.querySelector('.rnav__code-text')!.textContent).toBe(ID);
  expect(ticket.title).toContain('Bàn của Long');
  const menu = () => document.getElementById('room-menu')!;
  expect(menu().contains(q('leave'))).toBe(false);
  await click('room-menu');
  expect(menu().querySelector('.rmenu__title')!.textContent).not.toContain('·');
  await click('copy-link');
  expect(writeText).toHaveBeenCalledWith(expect.stringContaining('AAA'));
  await click('room-settings');
  expect(menu().hidden).toBe(true);
});

// #672, room-stage: the remaining sheet, bubble and score-hero cases
test('phone sheet: out of the tab order while closed; the grab bar and the sheet button close it too', async () => {
  isPhone.value = true;
  await flush();
  const sheet = () => q('sheet')!;
  expect(sheet().hasAttribute('inert')).toBe(true);
  for (const close of [() => document.getElementById('rsheet-grab')!.click(), () => q('sheet-open')!.click()]) {
    await click('sheet-open');
    expect([sheet().dataset.open, sheet().hasAttribute('inert')]).toEqual(['true', false]);
    close();
    await flush();
    expect(sheet().dataset.open).toBe('false');
  }
  isPhone.value = false;
});

test('a bubble points from my card in my colour; the opponent’s does not', async () => {
  await click('tab-moves');
  await chatLine('me', 'mine');
  await chatLine('opp', 'theirs');
  const cls = (id: string) => document.querySelector(`[data-testid=bubble][data-user=${id}]`)!.classList.contains('speech--mine');
  expect([cls('me'), cls('opp')]).toEqual([true, false]);
});

test('score hero with one player left, or nobody seated: 0–0, no doubled name, the crosstable stays', async () => {
  const entry = (userId: string, win: number) => ({ userId, name: userId, win, loss: 0, draw: 0 });
  await waiting({ users: [user('me', 1)], scoreTable: { me: entry('me', 2), gone: entry('gone', 1) } });
  await click('tab-people');
  isPhone.value = true;
  await flush();
  const hero = () => document.querySelector('#score-hero')!;
  const names = () => [...hero().querySelectorAll('.score-hero__name')].map((e) => e.textContent).sort();
  const rows = () => hero().querySelectorAll('[data-testid=crosstable] tbody tr').length;
  expect([hero().querySelector('.score-hero__num')!.textContent, names(), rows()]).toEqual(['0–0', ['me', '—'], 2]);
  h.fire('room:updated', { users: { removed: ['me'] } });
  await flush();
  expect([hero().querySelector('.score-hero__num')!.textContent, names(), rows()]).toEqual(['0–0', ['—', '—'], 2]);
  isPhone.value = false;
});
