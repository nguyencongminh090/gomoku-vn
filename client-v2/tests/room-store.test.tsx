/** Room events and moves against a fake SocketClient, with v1's real board, codec and clock maths. */
import { options, render } from 'preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { GameState } from '../src/types';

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
vi.mock('@v1/js/engine/engine-host.js', () => ({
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
