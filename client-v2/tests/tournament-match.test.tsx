/**
 * tournament-match.test.tsx — Vitest coverage for v2 Tournament Match store & page (F597):
 *   - route parsing + page:set (F586)
 *   - SPA enter / detach (F572) & leave to casual room without clobbering
 *   - 0 Preact re-renders on moves (tmatch:moved2) and clock ticks
 *   - #568 pause enforcement (tmatch:interrupted / disconnected on init blocks moves & stops clock)
 *   - #558 series progression, between-games ready check-in & live absence countdown
 *   - F573 multi-tab control (view-only, takeover, single-tab sound)
 *   - Swap2 opening & Renju forbidden points
 *   - Draw offer, two-tap resign, chat & spectator presence, #561 chained assignment
 *   - F642 auto-queue: straight to the match page, waiting state, casual-game banner, next-match auto-move
 */
import { options, render } from 'preact';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => {
  let handlers = new Map<string, Array<(...a: any[]) => void>>();
  let reconnectCbs: Array<() => void> = [];
  let user = { userId: 'u1', displayName: 'Alice', isGuest: false };
  const sounds: string[] = [];
  const makeClient = () => {
    const map = new Map<string, Array<(...a: any[]) => void>>();
    reconnectCbs = [];
    const c = {
      socket: null as any,
      emit: vi.fn(),
      acks: [] as Array<{ ev: string; data: any; cb: (e: Error | null, r?: any) => void }>,
      on(ev: string, cb: (...a: any[]) => void) { map.set(ev, [...(map.get(ev) ?? []), cb]); return c; },
      off(ev: string, cb: (...a: any[]) => void) { map.set(ev, (map.get(ev) ?? []).filter((f) => f !== cb)); return c; },
      onReconnect(cb: () => void) { reconnectCbs.push(cb); },
      emitAck(ev: string, data: any, _ms: number, cb: any) { c.acks.push({ ev, data, cb }); },
      enter: vi.fn((place: { roomId?: string; tournamentId?: string; pairingId?: string }) => {
        if (place.pairingId) c.socket.auth.tmatchPairingId = place.pairingId;
      }),
      detach: vi.fn(() => { delete c.socket.auth.tmatchPairingId; }),
      destroy: vi.fn(),
      bindStatusBanner() {},
      _reportPresence: vi.fn(),
    };
    c.socket = {
      connected: true,
      auth: {} as Record<string, unknown>,
      on: c.on,
      off: c.off,
      emit: vi.fn(),
    };
    handlers = map;
    return c;
  };
  let client = makeClient();
  const SocketClientStub: any = {
    shared: () => client,
    assignmentHandler: undefined as ((a: unknown) => boolean) | undefined,
  };
  return {
    get client() { return client; },
    get user() { return user; },
    sounds,
    SocketClientStub,
    setUser(u: typeof user) { user = u; },
    resetClient() { client = makeClient(); return client; },
    fire: (ev: string, d?: unknown) => (handlers.get(ev) ?? []).forEach((f) => f(d)),
    triggerReconnect: () => reconnectCbs.forEach((f) => f()),
  };
});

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
      assignedMatchUrl: (a: any) => (a ? `/tournament-match?tournamentId=${a.tournamentId}&pairingId=${a.pairingId}` : null),
    },
    SocketClient: h.SocketClientStub,
  };
});

const { setLang, t } = await import('../src/i18n');
const { navigate, parse, route, tournamentMatchPath, tournamentPath } = await import('../src/router');
const { connect, disconnect, me, pageForRoute } = await import('../src/socket');
const { BoardRenderer, MovedCodec } = await import('../src/v1');
const store = await import('../src/tmatch-store');
const roomStoreMod = await import('../src/room-store');
const { default: TournamentMatchPage } = await import('../src/pages/tournament-match');

const encode = (MovedCodec as any).encode as (p: object) => unknown[];
const flush = () => vi.advanceTimersByTimeAsync(20);

// Install fake audio into kit
const realKit = await import('../src/tmatch-kit');
store.installTMatchKit({
  Renju: realKit.Renju,
  RenjuOpeningUI: realKit.RenjuOpeningUI,
  Coords: realKit.Coords,
  audio: {
    playMoveSound: (opp?: boolean) => h.sounds.push(opp ? 'move-opp' : 'move-own'),
    playWinSound: () => h.sounds.push('win'),
    playLoseSound: () => h.sounds.push('lose'),
    playTimerTickSound: () => h.sounds.push('tick'),
    getChannelVolume: () => 1,
    setChannelVolume() {},
    preview() {},
  },
});

await setLang('en');
store.startTMatchStore();

const blankBoard = (n = 15) => Array.from({ length: n }, () => Array(n).fill(0));
const makeInit = (over: Record<string, any> = {}) => ({
  tournamentId: 'T1',
  pairingId: 'P1',
  gameId: 'G1',
  roomId: 'match:P1',
  boardSize: 15,
  board: blankBoard(15),
  players: [
    { userId: 'u1', displayName: 'Alice', color: 'BLACK' },
    { userId: 'u2', displayName: 'Bob', color: 'WHITE' },
  ],
  walls: [],
  portals: [],
  firstMoveZones: [],
  currentTurn: 'u1',
  moveHistory: [],
  moveCount: 0,
  status: 'ongoing',
  result: null,
  undoOffer: null,
  rated: true,
  winningRule: 'freestyle',
  swap2: null,
  timer: { black: 300, white: 300 },
  timerSync: { black: 300, white: 300, activeColor: 'black', deadline: Date.now() + 300_000, serverTime: Date.now(), running: true },
  series: null,
  disconnected: [],
  ...over,
});

let host: HTMLDivElement;

beforeEach(async () => {
  vi.useFakeTimers({ now: 2_000_000 });
  vi.stubGlobal('scrollTo', () => {});
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  h.setUser({ userId: 'u1', displayName: 'Alice', isGuest: false });
  h.sounds.length = 0;
  me.value = h.user;
  h.resetClient();
  navigate('/', { replace: true });
  connect();
  host = document.createElement('div');
  document.body.appendChild(host);
  await flush();
});

afterEach(async () => {
  render(null, host);
  host.remove();
  navigate('/', { replace: true });
  await flush();
  disconnect();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('tournament routes & page:set (F586)', () => {
  test('parses tournament and tournament-match URLs and maps pageForRoute', () => {
    expect(parse(new URL('/v2/tournaments', 'http://x')).name).toBe('tournament');
    expect(parse(new URL('/v2/tournament?id=T1', 'http://x'))).toMatchObject({ name: 'tournament' });
    expect(parse(new URL('/v2/tournament.html?id=T1', 'http://x')).query.get('id')).toBe('T1');
    const tm = parse(new URL('/v2' + tournamentMatchPath('T1', 'P1'), 'http://x'));
    expect([tm.name, tm.query.get('tournamentId'), tm.query.get('pairingId')]).toEqual(['tournament-match', 'T1', 'P1']);
    expect(pageForRoute('tournament')).toBe('tournament');
    expect(pageForRoute('tournament-match')).toBe('tmatch');
    expect(pageForRoute('room')).toBe('room');
    expect(pageForRoute('home')).toBe('lobby');
  });

  test('navigating to tournament and tournament-match emits page:set', () => {
    h.client.socket.emit.mockClear();
    navigate(tournamentPath('T1'));
    expect(h.client.socket.emit).toHaveBeenCalledWith('page:set', { page: 'tournament' });
    navigate(tournamentMatchPath('T1', 'P1'));
    expect(h.client.socket.emit).toHaveBeenCalledWith('page:set', { page: 'tmatch' });
    navigate('/');
    expect(h.client.socket.emit).toHaveBeenCalledWith('page:set', { page: 'lobby' });
  });
});

describe('F572 route enter / detach & absence grace', () => {
  test('entering calls enter({tournamentId, pairingId}) and leaving triggers detach() + tmatchElsewhere', () => {
    navigate(tournamentMatchPath('T1', 'P1'));
    expect(h.client.enter).toHaveBeenCalledWith({ tournamentId: 'T1', pairingId: 'P1' });

    h.fire('tmatch:init', makeInit());
    expect(store.isLeaveLocked()).toBe(true);

    // Leave via SPA nav while match is ongoing
    navigate(tournamentPath('T1'));
    expect(h.client.detach).toHaveBeenCalledTimes(1);
    expect(store.tmatchElsewhere.value).toEqual({ tournamentId: 'T1', pairingId: 'P1' });
    expect(store.matchMeta.value).toBeNull();

    // Re-enter clears tmatchElsewhere
    navigate(tournamentMatchPath('T1', 'P1'));
    expect(store.tmatchElsewhere.value).toBeNull();
  });

  test('leaving tournament-match directly to /room emits tmatch:unsubscribe without calling full detach()', () => {
    navigate(tournamentMatchPath('T1', 'P1'));
    h.fire('tmatch:init', makeInit());
    h.client.detach.mockClear();
    h.client.socket.emit.mockClear();

    navigate('/room?id=R1');
    expect(h.client.detach).not.toHaveBeenCalled();
    expect(h.client.socket.emit).toHaveBeenCalledWith('tmatch:unsubscribe', { pairingId: 'P1' });
  });
});

describe('imperative board & clock (0 Preact re-renders per move / tick)', () => {
  test('a missing broadcast resubscribes on ack and accepts a compact match snapshot', () => {
    navigate(tournamentMatchPath('T1', 'P1'));
    h.fire('tmatch:init', makeInit());
    store.play(7, 7);
    h.client.acks[0]!.cb(null, { ok: true, moveCount: 1 });
    expect(h.client.emit).toHaveBeenCalledWith('tmatch:subscribe', { tournamentId: 'T1', pairingId: 'P1' });
    h.fire('tmatch:init', makeInit({ board: '2'.repeat(112) + '3' + '2'.repeat(112), moveHistory: 'AgE5wOgH', moveCount: 1 }));
    expect(store.currentMatchState()!.board[7]![7]).toBe(1);
    expect(store.currentMatchState()!.moveHistory).toEqual([{ x: 7, y: 7, color: 'BLACK', timestamp: 1000 }]);
  });

  test('moves and clock ticks do not trigger Preact renders', async () => {
    navigate(tournamentMatchPath('T1', 'P1'));
    render(<TournamentMatchPage />, host);
    h.fire('tmatch:init', makeInit());
    await flush();

    let renders = 0;
    const prev = (options as any)._render;
    (options as any)._render = (vnode: any) => { renders++; prev?.(vnode); };
    try {
      h.fire('tmatch:moved2', encode({
        x: 7, y: 7, color: 'BLACK', nextTurn: 'u2', moveCount: 1, gameOver: false, result: null,
        timer: { black: 299, white: 300 },
        timerSync: { black: 299, white: 300, activeColor: 'white', deadline: Date.now() + 300_000, serverTime: Date.now(), running: true },
      }));
      await vi.advanceTimersByTimeAsync(4000);
      expect(renders).toBe(0);
    } finally {
      (options as any)._render = prev;
    }

    expect(store.currentMatchState()?.moveCount).toBe(1);
    expect(host.querySelector('[data-testid="tmatch-moves"] li')?.textContent).toContain('H8');
    expect(host.querySelector('[data-testid="tmatch-clock-white"]')?.textContent).toBe('4:56');
  });
});

describe('#568 pause enforcement & #566 disconnect grace', () => {
  test('tmatch:interrupted locks moves, stops clock, shows away toast; tmatch:resumed unlocks', async () => {
    navigate(tournamentMatchPath('T1', 'P1'));
    render(<TournamentMatchPage />, host);
    h.fire('tmatch:init', makeInit());
    await flush();

    h.fire('tmatch:interrupted', {
      pairingId: 'P1',
      playerId: 'u2',
      playerName: 'Bob',
      secondsLeft: 60,
      timerSync: { black: 295, white: 300, activeColor: 'black', deadline: null, serverTime: Date.now(), running: false },
    });
    await flush();

    expect(store.currentMatchState()?.status).toBe('interrupted');
    expect(store.awayNotices.value).toHaveLength(1);
    expect(host.querySelector('[data-testid="tmatch-away-notice"]')).not.toBeNull();

    // Attempting to play while interrupted must NOT send tmatch:move2
    store.play(7, 7);
    expect(h.client.acks).toHaveLength(0);

    // Clock stays frozen while interrupted
    await vi.advanceTimersByTimeAsync(5000);
    expect(host.querySelector('[data-testid="tmatch-clock-black"]')?.textContent).toBe('4:55');

    // Resume restores ongoing and allows play
    h.fire('tmatch:resumed', {
      pairingId: 'P1',
      playerId: 'u2',
      playerName: 'Bob',
      timerSync: { black: 295, white: 300, activeColor: 'black', deadline: Date.now() + 295_000, serverTime: Date.now(), running: true },
    });
    await flush();
    expect(store.currentMatchState()?.status).toBe('ongoing');
    expect(store.awayNotices.value).toHaveLength(0);

    store.play(7, 7);
    expect(h.client.acks).toHaveLength(1);
    expect(h.client.acks[0]!.ev).toBe('tmatch:move2');
  });

  test('chat: drop and return are not announced (a toast shows the absence); system codes are translated', () => {
    navigate(tournamentMatchPath('T1', 'P1'));
    h.fire('tmatch:init', makeInit());
    h.fire('tmatch:interrupted', { pairingId: 'P1', playerId: 'u2', playerName: 'Bob', secondsLeft: 45 });
    expect(store.awayNotices.value).toHaveLength(1);
    h.fire('tmatch:resumed', { pairingId: 'P1', playerId: 'u2', playerName: 'Bob' });
    expect(store.awayNotices.value).toHaveLength(0);
    expect(store.chat.value).toEqual([]);
    h.fire('chat:message', { isSystem: true, code: 'GAME_DRAW_DECLINED', vars: { name: 'Bob' } });
    expect(store.chat.value).toEqual([{ sys: true, text: 'Bob declined the draw' }]);
  });

  test('tmatch:init with disconnected players immediately enters interrupted state', () => {
    navigate(tournamentMatchPath('T1', 'P1'));
    h.fire('tmatch:init', makeInit({
      disconnected: [{ playerId: 'u2', playerName: 'Bob', secondsLeft: 45 }],
      timerSync: { black: 300, white: 300, activeColor: 'black', deadline: null, serverTime: Date.now(), running: false },
    }));
    expect(store.currentMatchState()?.status).toBe('interrupted');
    store.play(7, 7);
    expect(h.client.acks).toHaveLength(0);
  });

  // #597 review: the server keeps the engine 'ongoing' during grace and accepts resign/draw (only moves and
  // the opening are blocked, #568); v1 kept the action bar visible while the opponent was away.
  test('while interrupted, resign and draw offer stay available (only board moves are locked)', async () => {
    navigate(tournamentMatchPath('T1', 'P1'));
    render(<TournamentMatchPage />, host);
    h.fire('tmatch:init', makeInit({
      disconnected: [{ playerId: 'u2', playerName: 'Bob', secondsLeft: 45 }],
      timerSync: { black: 300, white: 300, activeColor: 'black', deadline: null, serverTime: Date.now(), running: false },
    }));
    await flush();
    expect(store.currentMatchState()?.status).toBe('interrupted');
    const resignBtn = host.querySelector<HTMLButtonElement>('[data-testid="tmatch-act-resign"]');
    expect(resignBtn).not.toBeNull();
    h.client.emit.mockClear();
    resignBtn!.click();
    await flush();
    host.querySelector<HTMLButtonElement>('[data-testid="tmatch-act-resign"]')!.click();
    expect(h.client.emit).toHaveBeenCalledWith('tmatch:resign', { tournamentId: 'T1', pairingId: 'P1' });
    store.offerDraw();
    expect(h.client.emit).toHaveBeenCalledWith('tmatch:draw_offer', { tournamentId: 'T1', pairingId: 'P1' });
  });
});

describe('#597 review: leave lock (TODO #62/#88)', () => {
  test('a seated player cannot leave mid-match through the back control (mouse or keyboard)', async () => {
    navigate(tournamentMatchPath('T1', 'P1'));
    render(<TournamentMatchPage />, host);
    h.fire('tmatch:init', makeInit());
    await flush();
    const back = host.querySelector<HTMLElement>('[data-testid="tmatch-back"]')!;
    back.click();
    back.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await flush();
    expect(route.value.name).toBe('tournament-match');

    // Released once the pairing is decided.
    h.fire('tmatch:ended', { pairingId: 'P1', result: { winner: 'u1', reason: 'resign' } });
    await flush();
    const released = host.querySelector<HTMLAnchorElement>('[data-testid="tmatch-back"]')!;
    expect(released.tagName).toBe('A');
    expect(released.getAttribute('href')).toContain('/tournament?id=T1');
  });

  test('the bar\'s ⚙ opens v1\'s settings panel over the match, without leaving it (#604 mimic (a))', async () => {
    navigate(tournamentMatchPath('T1', 'P1'));
    render(<TournamentMatchPage />, host);
    h.fire('tmatch:init', makeInit());
    await flush();
    const gear = host.querySelector<HTMLButtonElement>('.topnav__right #btn-settings.topnav__btn--icon')!;
    expect(gear).not.toBeNull();
    gear.click();
    await vi.waitFor(() => expect(document.querySelector('#gset-overlay.visible .gset-panel')).not.toBeNull());
    expect(route.value.name).toBe('tournament-match');
  });
});

describe('#558 series progression & absence countdown', () => {
  test('between-games transition shows ready button + absence countdown and clears on next tmatch:init', async () => {
    navigate(tournamentMatchPath('T1', 'P1'));
    render(<TournamentMatchPage />, host);
    h.fire('tmatch:init', makeInit({
      series: { seriesMode: 'fixedCount', gameIndex: 0, seriesGameCount: 3, scores: null },
    }));
    await flush();

    h.fire('tmatch:ended', {
      pairingId: 'P1',
      result: { winner: 'u1', reason: 'win' },
      series: {
        seriesComplete: false,
        scores: [{ displayName: 'Alice', score: 1 }, { displayName: 'Bob', score: 0 }],
        absenceUntil: Date.now() + 125_000,
      },
    });
    await flush();

    expect(h.sounds).toContain('win');
    expect(store.isLeaveLocked()).toBe(true);
    expect(host.querySelector('[data-testid="tmatch-series-overlay"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="tmatch-absence-countdown"]')?.textContent).toContain('2:05');

    // Click ready -> emits tournament:ready and switches to waiting
    (host.querySelector('[data-testid="tmatch-series-ready"]') as HTMLButtonElement).click();
    await flush();
    expect(h.client.emit).toHaveBeenCalledWith('tournament:ready', { tournamentId: 'T1', pairingId: 'P1' });
    expect(host.querySelector('[data-testid="tmatch-series-waiting"]')).not.toBeNull();

    // Next game tmatch:init clears transition overlay
    h.fire('tmatch:init', makeInit({
      gameId: 'G2',
      series: { seriesMode: 'fixedCount', gameIndex: 1, seriesGameCount: 3, scores: [{ displayName: 'Alice', score: 1 }, { displayName: 'Bob', score: 0 }] },
    }));
    await flush();
    expect(host.querySelector('[data-testid="tmatch-series-overlay"]')).toBeNull();
  });

  test('final series outcome uses seriesWinnerUserId / seriesIsDraw override and unlocks leave', async () => {
    navigate(tournamentMatchPath('T1', 'P1'));
    render(<TournamentMatchPage />, host);
    h.fire('tmatch:init', makeInit({
      series: { seriesMode: 'fixedCount', gameIndex: 1, seriesGameCount: 2, scores: [{ displayName: 'Alice', score: 1 }, { displayName: 'Bob', score: 0 }] },
    }));
    await flush();

    // Bob wins game 2, tying the 2-game series 1-1 -> overall draw!
    h.fire('tmatch:ended', {
      pairingId: 'P1',
      result: { winner: 'u2', reason: 'resign' },
      series: { seriesComplete: true, seriesWinnerUserId: null, seriesIsDraw: true, scores: [{ displayName: 'Alice', score: 1 }, { displayName: 'Bob', score: 1 }] },
    });
    await flush();

    expect(store.isLeaveLocked()).toBe(false);
    expect(store.finalOutcome.value?.seriesOverride).toEqual({ winnerUserId: null, isDraw: true });
    expect(host.querySelector('[data-testid="tmatch-result-overlay"]')).not.toBeNull();
  });
});

describe('F573 multi-tab control, draw/resign, chat, spectators, #561 assignment', () => {
  test('view-only sibling tab blocks actions/sounds and can take control', async () => {
    navigate(tournamentMatchPath('T1', 'P1'));
    render(<TournamentMatchPage />, host);
    h.fire('tmatch:init', makeInit());
    h.fire('tmatch:control', { pairingId: 'P1', controlling: false });
    await flush();

    expect(store.controlling.value).toBe(false);
    expect(host.querySelector('[data-testid="tmatch-view-only"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="tmatch-actions"]')).toBeNull();

    store.play(7, 7);
    expect(h.client.acks).toHaveLength(0);

    (host.querySelector('[data-testid="tmatch-take-control"]') as HTMLButtonElement).click();
    expect(h.client.emit).toHaveBeenCalledWith('tmatch:take_control', { tournamentId: 'T1', pairingId: 'P1' });
  });

  test('draw offer flow & two-tap resign', async () => {
    navigate(tournamentMatchPath('T1', 'P1'));
    render(<TournamentMatchPage />, host);
    h.fire('tmatch:init', makeInit());
    await flush();

    h.fire('tmatch:draw_offered', { pairingId: 'P1', from: 'u2', fromName: 'Bob' });
    await flush();
    expect(host.querySelector('[data-testid="tmatch-draw-offer"]')).not.toBeNull();
    (host.querySelector('[data-testid="tmatch-draw-decline"]') as HTMLButtonElement).click();
    expect(h.client.emit).toHaveBeenCalledWith('tmatch:draw_decline', { tournamentId: 'T1', pairingId: 'P1' });
    h.fire('tmatch:draw_declined', { pairingId: 'P1' });
    await flush();
    expect(host.querySelector('[data-testid="tmatch-draw-offer"]')).toBeNull();

    // Two-tap resign
    const resignBtn = host.querySelector('[data-testid="tmatch-act-resign"]') as HTMLButtonElement;
    resignBtn.click();
    await flush();
    expect(h.client.emit).not.toHaveBeenCalledWith('tmatch:resign', expect.anything());
    expect(host.querySelector('[data-testid="tmatch-confirm-prompt"]')).not.toBeNull();
    resignBtn.click();
    expect(h.client.emit).toHaveBeenCalledWith('tmatch:resign', { tournamentId: 'T1', pairingId: 'P1' });
  });

  test('chat sends tmatch:chat_message, decodes received text, tracks spectators, and spectator is never leave-locked', async () => {
    h.setUser({ userId: 'spec1', displayName: 'Spec', isGuest: false });
    me.value = h.user;
    navigate(tournamentMatchPath('T1', 'P1'));
    render(<TournamentMatchPage />, host);
    h.fire('tmatch:init', makeInit());
    await flush();

    expect(store.isLeaveLocked()).toBe(false);
    expect(host.querySelector('[data-testid="tmatch-actions"]')).toBeNull();

    h.fire('tmatch:presence', { pairingId: 'P1', spectators: [{ userId: 'spec1', displayName: 'Spec' }] });
    await flush();
    expect(store.spectators.value).toHaveLength(1);

    expect(store.sendChat('hi <all>')).toBe(true);
    expect(h.client.emit).toHaveBeenCalledWith('tmatch:chat_message', { tournamentId: 'T1', pairingId: 'P1', text: 'hi <all>' });

    h.fire('chat:message', { fromId: 'u2', from: 'Bob', text: 'gl &lt;hf&gt;' });
    await flush();
    expect(host.querySelector('[data-testid="tmatch-chat"]')?.textContent).toContain('gl <hf>');
  });

  test('#561 assignmentHandler keeps active match player on overlay and SPA-navigates otherwise', async () => {
    navigate(tournamentMatchPath('T1', 'P1'));
    render(<TournamentMatchPage />, host);
    h.fire('tmatch:init', makeInit());
    await flush();

    // Chained assignment while playing P1 -> stays here, stored on nextAssignment
    const handled = h.SocketClientStub.assignmentHandler({ tournamentId: 'T1', pairingId: 'P2', opponentName: 'Carol' });
    expect(handled).toBe(true);
    expect(route.value.name).toBe('tournament-match');
    expect(store.nextAssignment.value?.pairingId).toBe('P2');

    // Finish match -> overlay shows next match link
    h.fire('tmatch:ended', { pairingId: 'P1', result: { winner: 'u1', reason: 'win' } });
    await flush();
    expect(host.querySelector('[data-testid="tmatch-next-note"]')?.textContent).toContain('Carol');

    // On lobby -> F642: assignmentHandler SPA-navigates straight to the match page (no ?ready= stopover)
    navigate('/');
    const handled2 = h.SocketClientStub.assignmentHandler({ tournamentId: 'T1', pairingId: 'P3', opponentName: 'Dave' });
    expect(handled2).toBe(true);
    expect(route.value.name).toBe('tournament-match');
    expect([route.value.query.get('tournamentId'), route.value.query.get('pairingId')]).toEqual(['T1', 'P3']);
  });

  test('F642 decision 4: the result overlay moves on to the next match after 10 s', async () => {
    navigate(tournamentMatchPath('T1', 'P1'));
    render(<TournamentMatchPage />, host);
    h.fire('tmatch:init', makeInit());
    await flush();
    h.SocketClientStub.assignmentHandler({ tournamentId: 'T1', pairingId: 'P2', opponentName: 'Carol' });
    await vi.advanceTimersByTimeAsync(15_000); // assigned mid-game: no countdown before the result
    expect(route.value.query.get('pairingId')).toBe('P1');
    h.fire('tmatch:ended', { pairingId: 'P1', result: { winner: 'u1', reason: 'win' } });
    await flush();
    expect(host.querySelector('[data-testid="tmatch-auto-next"]')?.textContent).toMatch(/next match in 10 s/);
    expect(host.querySelector('[data-testid="tmatch-go-next"]')?.getAttribute('href')).toContain('pairingId=P2');
    await vi.advanceTimersByTimeAsync(9_000);
    expect(route.value.query.get('pairingId')).toBe('P1');
    await vi.advanceTimersByTimeAsync(1_500);
    expect([route.value.name, route.value.query.get('pairingId')]).toEqual(['tournament-match', 'P2']);
    expect(h.client.enter).toHaveBeenLastCalledWith({ tournamentId: 'T1', pairingId: 'P2' });
  });

  test('F642 decision 1: seated in a live casual game -> banner with Join, no navigation', async () => {
    const roomStore = await import('../src/room-store');
    const { App } = await import('../src/app');
    roomStore.elsewhere.value = 'R1'; // left the casual room mid-game
    navigate('/');
    render(<App />, host);
    await flush();
    const handled = h.SocketClientStub.assignmentHandler({ tournamentId: 'T1', pairingId: 'P5', opponentName: 'Eve', noShowAt: Date.now() + 600_000 });
    expect(handled).toBe(true);
    expect(route.value.name).toBe('home');
    await flush();
    const banner = host.querySelector('[data-testid="tmatch-pending"]');
    expect(banner?.textContent).toContain('Eve');
    expect(host.querySelector('[data-testid="tmatch-pending-countdown"]')?.textContent).toBe('10:00 left to join.');
    (host.querySelector('[data-testid="tmatch-pending-join"]') as HTMLElement).click();
    await flush();
    expect([route.value.name, route.value.query.get('pairingId')]).toEqual(['tournament-match', 'P5']);
    expect(store.pendingMatch.value).toBeNull();
    roomStore.elsewhere.value = null;
  });

  test('F642 decision 1: the banner survives a reload until the no-show time', () => {
    const roomStore = roomStoreMod;
    roomStore.elsewhere.value = 'R1';
    h.SocketClientStub.assignmentHandler({ tournamentId: 'T1', pairingId: 'P7', opponentName: 'Gus', noShowAt: Date.now() + 60_000 });
    expect(store.pendingMatch.value?.pairingId).toBe('P7');
    store.pendingMatch.value = null; // "reload": the signal is gone, sessionStorage is not
    sessionStorage.setItem('gvn_aq_pending', JSON.stringify({ tournamentId: 'T1', pairingId: 'P7', opponentName: 'Gus', noShowAt: Date.now() + 60_000 }));
    store.restorePending();
    expect(store.pendingMatch.peek()?.pairingId).toBe('P7');
    store.pendingMatch.value = null;
    sessionStorage.setItem('gvn_aq_pending', JSON.stringify({ tournamentId: 'T1', pairingId: 'P7', noShowAt: Date.now() - 1 }));
    store.restorePending();
    expect(store.pendingMatch.value).toBeNull();
    expect(sessionStorage.getItem('gvn_aq_pending')).toBeNull();
    roomStore.elsewhere.value = null;
  });

  test('F642 decision 1: the banner drops itself at the no-show time', async () => {
    const { App } = await import('../src/app');
    const roomStore = await import('../src/room-store');
    roomStore.game.value = { gameId: 'G', status: 'ongoing', players: [{ userId: 'u1', displayName: 'Alice', color: 'BLACK' }], rated: true, result: null, opening: false } as any;
    navigate('/room?id=R1');
    expect(route.value.name).toBe('room');
    render(<App />, host);
    h.SocketClientStub.assignmentHandler({ tournamentId: 'T1', pairingId: 'P6', opponentName: 'Fay', noShowAt: Date.now() + 3_000 });
    expect(route.value.name).toBe('room');
    await flush();
    expect(host.querySelector('[data-testid="tmatch-pending"]')).not.toBeNull();
    await vi.advanceTimersByTimeAsync(4_000);
    expect(store.pendingMatch.value).toBeNull();
    roomStore.game.value = null;
  });

  test('F642 waiting state: card with opponent + countdown, cleared by tmatch:init', async () => {
    navigate(tournamentMatchPath('T1', 'P1'));
    render(<TournamentMatchPage />, host);
    h.fire('tmatch:waiting', { tournamentId: 'T1', pairingId: 'P1', tournamentName: 'Cup', noShowAt: Date.now() + 125_000, opponent: { displayName: 'Bob' } });
    await flush();
    const card = host.parentElement!.querySelector('[data-testid="tmatch-waiting"]') ?? document.querySelector('[data-testid="tmatch-waiting"]');
    expect(card?.textContent).toContain('Opponent: Bob');
    expect(card?.textContent).toContain('Cup');
    expect(document.querySelector('[data-testid="tmatch-waiting-countdown"]')?.textContent).toBe('Your opponent has 2:05 to join or forfeits');
    expect(route.value.name).toBe('tournament-match');

    h.fire('tmatch:init', makeInit());
    await flush();
    expect(document.querySelector('[data-testid="tmatch-waiting"]')).toBeNull();
    expect(store.waiting.value).toBeNull();
    expect(document.querySelector('[data-testid="tournament-match-page"]')?.getAttribute('data-status')).toBe('ongoing');
  });

  test('F642 waiting for another pairing or after init is ignored', () => {
    navigate(tournamentMatchPath('T1', 'P1'));
    h.fire('tmatch:waiting', { tournamentId: 'T1', pairingId: 'P9', noShowAt: null, opponent: null });
    expect(store.waiting.value).toBeNull();
    h.fire('tmatch:init', makeInit());
    h.fire('tmatch:waiting', { tournamentId: 'T1', pairingId: 'P1', noShowAt: null, opponent: null });
    expect(store.waiting.value).toBeNull();
  });

  test('F642 walkover while waiting: toast + back to the tournament', async () => {
    const { toasts } = await import('../src/shell-store');
    navigate(tournamentMatchPath('T1', 'P1'));
    h.fire('tmatch:waiting', { tournamentId: 'T1', pairingId: 'P1', noShowAt: Date.now() + 1000, opponent: { displayName: 'Bob' } });
    h.fire('tmatch:waiting_closed', { tournamentId: 'T1', pairingId: 'P1', state: 'Walkover', reason: 'walkover', winnerUserId: 'u1' });
    expect(toasts.value.at(-1)?.text).toBe('Your opponent did not show up: you win by walkover.');
    expect([route.value.name, route.value.query.get('id')]).toEqual(['tournament', 'T1']);
  });

  test('F642 walkover close arriving after the next assignment already moved the player: toast only', async () => {
    const { toasts } = await import('../src/shell-store');
    navigate(tournamentMatchPath('T1', 'P1'));
    h.fire('tmatch:waiting', { tournamentId: 'T1', pairingId: 'P1', noShowAt: null, opponent: null });
    h.SocketClientStub.assignmentHandler({ tournamentId: 'T1', pairingId: 'P2', opponentName: 'Carol' });
    expect(route.value.query.get('pairingId')).toBe('P2');
    h.fire('tmatch:waiting_closed', { tournamentId: 'T1', pairingId: 'P1', state: 'Walkover', reason: 'walkover', winnerUserId: 'u1' });
    expect(toasts.value.at(-1)?.text).toBe('Your opponent did not show up: you win by walkover.');
    expect(route.value.query.get('pairingId')).toBe('P2');
  });

  test('F642 a refused check-in before any game leaves the empty page', () => {
    navigate(tournamentMatchPath('T1', 'P1'));
    h.fire('tmatch:error', { code: 'LIVE_GAME_CONFLICT', message: 'busy' });
    expect(route.value.name).toBe('tournament');
  });

  test('NO_ACTIVE_MATCH and tournament_cancelled redirect back to tournament detail', () => {
    navigate(tournamentMatchPath('T1', 'P1'));
    h.fire('tmatch:error', { code: 'NO_ACTIVE_MATCH', message: 'No active match' });
    expect(route.value.name).toBe('tournament');
    expect(route.value.query.get('id')).toBe('T1');

    navigate(tournamentMatchPath('T1', 'P1'));
    h.fire('tmatch:init', makeInit());
    h.fire('tmatch:ended', { pairingId: 'P1', result: { winner: 'draw', reason: 'tournament_cancelled' } });
    expect(route.value.name).toBe('tournament');
    expect(route.value.query.get('id')).toBe('T1');
  });
});

test('tmatch seat clocks carry their time in the commit that creates them', async () => {
  navigate(tournamentMatchPath('T1', 'P1'));
  render(<TournamentMatchPage />, host);
  h.fire('tmatch:init', makeInit());
  await flush();
  render(null, host);
  render(<TournamentMatchPage />, host); // no flush: nothing deferred to an effect has run yet
  expect(host.querySelector('[data-testid="tmatch-clock-white"]')!.textContent).toMatch(/^\d+:\d\d$/);
});

// #610: the phone's Back button must not leave a loaded match; the page's own controls still do.
describe('system Back on a match (#610)', () => {
  test('Back stays, the hint follows the leave lock, and the page releases it on leave', async () => {
    const { startRouter } = await import('../src/router');
    const { toasts } = await import('../src/shell-store');
    startRouter();
    const back = async () => { history.back(); await vi.advanceTimersByTimeAsync(50); };
    navigate(tournamentPath('T1'));
    navigate(tournamentMatchPath('T1', 'P1'));
    render(<TournamentMatchPage />, host);
    h.fire('tmatch:init', makeInit());
    await flush();

    await back();
    expect(route.value.name).toBe('tournament-match');
    expect(toasts.value.at(-1)?.text).toBe('The match is still on, so Back is off.');

    h.fire('tmatch:init', makeInit({ status: 'finished', result: { winner: 'u1', reason: 'resign' } }));
    await flush();
    await back();
    expect(route.value.name).toBe('tournament-match');
    expect(toasts.value.at(-1)?.text).toBe('To leave, use the arrow button at the top.');

    expect(navigate(tournamentPath('T1'))).toBe(true);
    render(null, host);
    await flush();
    await back(); // released: Back works again
    expect(route.value.name).toBe('tournament-match');
  });
});

describe('#620 phone click-mode switch', () => {
  test('seated player toggles 1×/2×; the picked cell is dropped', async () => {
    const { isPhone } = await import('../src/room-extras');
    isPhone.value = true;
    localStorage.setItem('gomoku_click_mode', 'double');
    try {
      navigate(tournamentMatchPath('T1', 'P1'));
      render(<TournamentMatchPage />, host);
      h.fire('tmatch:init', makeInit());
      await flush();
      const b = (document.getElementById('match-canvas') as any).__gboard;
      b._pendingCell = { x: 3, y: 3 };
      const btn = host.querySelector<HTMLButtonElement>('[data-testid=click-mode]')!;
      expect(btn.textContent).toBe('2×');
      btn.click();
      await flush();
      expect([btn.textContent, b.clickMode, b._pendingCell]).toEqual(['1×', 'single', null]);
    } finally {
      isPhone.value = false;
      localStorage.removeItem('gomoku_click_mode');
    }
  });
});

describe('#669 a lost tmatch:moved2 while the socket stays up', () => {
  const subscribes = () => h.client.emit.mock.calls.filter((c) => c[0] === 'tmatch:subscribe').length;
  const opponentTurn = () => makeInit({
    currentTurn: 'u2',
    timerSync: { black: 300, white: 300, activeColor: 'white', deadline: Date.now() + 300_000, serverTime: Date.now(), running: true },
  });
  const enter = (init: Record<string, unknown>) => {
    navigate(tournamentMatchPath('T1', 'P1'));
    h.fire('tmatch:init', init);
    h.client.emit.mockClear();
  };

  test('the turn watchdog asks for the state again', async () => {
    enter(opponentTurn());
    await vi.advanceTimersByTimeAsync(84_000);
    expect(subscribes()).toBe(1);
  });

  test('coming back to the tab asks for the state again', () => {
    enter(opponentTurn());
    window.dispatchEvent(new Event('focus'));
    expect(subscribes()).toBe(1);
  });

  test('the recovered snapshot keeps a pending draw offer', () => {
    enter(opponentTurn());
    h.fire('tmatch:draw_offered', { pairingId: 'P1', from: 'u2', fromName: 'Bob' });
    h.fire('tmatch:init', opponentTurn());
    expect(store.drawOffer.value).toMatchObject({ from: 'u2' });
  });

  test('repeats with backoff while nothing changes', async () => {
    enter(opponentTurn());
    await vi.advanceTimersByTimeAsync(84_000);
    await vi.advanceTimersByTimeAsync(82_000);
    expect(subscribes()).toBe(1);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(subscribes()).toBe(2);
  });

  test.each([
    ['my turn', () => makeInit()],
    ['paused for an absent player', () => ({ ...opponentTurn(), disconnected: [{ playerId: 'u2', playerName: 'Bob', secondsLeft: 60 }] })],
    ['a viewer', () => ({ ...opponentTurn(), players: [{ userId: 'u3', displayName: 'C', color: 'BLACK' }, { userId: 'u2', displayName: 'Bob', color: 'WHITE' }] })],
  ] as Array<[string, () => Record<string, unknown>]>)('stays quiet: %s', async (_, init) => {
    enter(init());
    await vi.advanceTimersByTimeAsync(200_000);
    expect(subscribes()).toBe(0);
  });

  test('an ack without a moveCount and no broadcast asks again', async () => {
    enter(makeInit());
    render(<TournamentMatchPage />, host);
    await flush();
    store.play(7, 7);
    h.client.acks[0]!.cb(null, { ok: true });
    await vi.advanceTimersByTimeAsync(2600);
    expect(subscribes()).toBe(1);
  });

  test.each([
    ['the match is over', null],
    ['the series goes on', { scores: [], seriesComplete: false }],
  ])('a resync answered after the game ended keeps the result: %s', (_, series) => {
    enter(opponentTurn());
    window.dispatchEvent(new Event('focus'));
    h.fire('tmatch:ended', { pairingId: 'P1', result: { winner: 'u1', reason: 'resign' }, series });
    h.fire('tmatch:error', { message: 'x', code: 'NO_ACTIVE_MATCH' });
    expect(route.value.name).toBe('tournament-match');
    expect(series ? store.seriesTransition.value : store.finalOutcome.value).not.toBeNull();
  });

  test('a new position drops the old draw offer', () => {
    enter(opponentTurn());
    h.fire('tmatch:draw_offered', { pairingId: 'P1', from: 'u2', fromName: 'Bob' });
    h.fire('tmatch:init', { ...opponentTurn(), moveCount: 1 });
    expect(store.drawOffer.value).toBeNull();
  });

  test('in an opening, the watchdog waits on the other player only', async () => {
    const swap2 = { enabled: true, rule: 'swap2', openingPhase: 'place3', firstPlayerId: 'u2', secondPlayerId: 'u1', colorsAssigned: false };
    enter({ ...opponentTurn(), swap2 });
    await vi.advanceTimersByTimeAsync(84_000);
    expect(subscribes()).toBe(1);
    h.fire('tmatch:swap2_state', { pairingId: 'P1', currentTurn: 'u1', openingPhase: 'choose' });
    await vi.advanceTimersByTimeAsync(200_000);
    expect(subscribes()).toBe(1);
  });

  test('a move drops the draw offer, and a later resync does not bring it back', () => {
    enter(opponentTurn());
    h.fire('tmatch:draw_offered', { pairingId: 'P1', from: 'u2', fromName: 'Bob' });
    h.fire('tmatch:moved2', encode({
      x: 7, y: 7, color: 'WHITE', nextTurn: 'u1', moveCount: 1, gameOver: false, result: null,
      timer: { black: 300, white: 299 },
      timerSync: { black: 300, white: 299, activeColor: 'black', deadline: Date.now() + 300_000, serverTime: Date.now(), running: true },
    }));
    expect(store.drawOffer.value).toBeNull();
    h.fire('tmatch:init', { ...opponentTurn(), currentTurn: 'u1', moveCount: 1 });
    expect(store.drawOffer.value).toBeNull();
  });

  test.each([
    ['place3', 'WHITE'],
    ['choose', null],
  ])('a resync into opening phase %s leaves the preview colour %s', async (openingPhase, colour) => {
    const swap2 = { enabled: true, rule: 'swap2', openingPhase: 'place3', firstPlayerId: 'u1', secondPlayerId: 'u2', colorsAssigned: false };
    const setState = vi.spyOn(BoardRenderer.prototype as any, 'setState');
    enter(makeInit({ swap2 }));
    render(<TournamentMatchPage />, host);
    await flush();
    h.fire('tmatch:swap2_state', { pairingId: 'P1', currentTurn: 'u1', openingPhase: 'place3', nextColor: 'WHITE' });
    window.dispatchEvent(new Event('focus'));
    h.fire('tmatch:init', makeInit({ swap2: { ...swap2, openingPhase } }));
    expect((setState.mock.calls.at(-1)![0] as any).myColor).toBe(colour);
  });
});

// #434: a match in play must not have its socket dropped to leave long-polling (B672).
test.each([
  ['ongoing', 'u1', false], ['interrupted', 'u1', false], ['finished', 'u1', true], ['ongoing', 'spectator', true],
])('quiet reconnect: %s match seen by %s → %s', async (status, viewer, want) => {
  h.setUser({ userId: viewer, displayName: viewer, isGuest: false });
  me.value = h.user;
  navigate(tournamentMatchPath('T1', 'P1'));
  h.fire('tmatch:init', makeInit({ status }));
  await flush();
  expect((h.client as any).quietReconnectOk()).toBe(want);
});


// #672, was client/tests/tournament-match-board-resize (#90): only the board's first paint lays it out.
test('moves never resize the board again', async () => {
  const resize = vi.spyOn(BoardRenderer.prototype as any, 'resize');
  navigate(tournamentMatchPath('T1', 'P1'));
  render(<TournamentMatchPage />, host);
  h.fire('tmatch:init', makeInit());
  await flush();
  const after = resize.mock.calls.length;
  expect(after).toBeGreaterThan(0);
  for (let n = 1; n <= 3; n++) h.fire('tmatch:moved2', encode({ x: n, y: 7, color: n % 2 ? 'BLACK' : 'WHITE', nextTurn: n % 2 ? 'u2' : 'u1', moveCount: n, gameOver: false, result: null }));
  await flush();
  expect(store.currentMatchState()!.moveCount).toBe(3);
  expect(resize.mock.calls.length).toBe(after);
});

// was client/tests/tournament-match-opening-colours
describe('a Renju opening to normal play', () => {
  const opening = { enabled: true, rule: 'yamaguchi', openingPhase: 'rx_pick', step: 'pick', firstPlayerId: 'u1', secondPlayerId: 'u2', colorsAssigned: false, tentativeBlackId: 'u1', offers: [{ x: 3, y: 3 }], offerN: 1 };
  const seats = (a: string | null, b: string | null) => [{ userId: 'u1', displayName: 'Alice', color: a }, { userId: 'u2', displayName: 'Bob', color: b }];
  const start = async (userId: string) => {
    h.setUser({ userId, displayName: userId, isGuest: false });
    me.value = h.user;
    const drawn = vi.spyOn(BoardRenderer.prototype as any, 'setState');
    navigate(tournamentMatchPath('T1', 'P1'));
    render(<TournamentMatchPage />, host);
    h.fire('tmatch:init', makeInit({ winningRule: 'renju', currentTurn: 'u2', moveCount: 4, swap2: opening, players: seats(null, null) }));
    await flush();
    return () => drawn.mock.calls.at(-1)![0] as any;
  };
  const colours = async (board: number[][], currentTurn: string) => {
    h.fire('tmatch:swap2_state', { tournamentId: 'T1', pairingId: 'P1', board, moveCount: 8, moveHistory: [], currentTurn, openingPhase: 'play',
      swap2: { ...opening, openingPhase: 'play', step: null, offers: [], colorsAssigned: true }, players: seats('BLACK', 'WHITE'), lastStone: null, nextColor: null });
    await flush();
  };

  test('mid-opening draws the offers; the finished opening makes it a normal board for my colour', async () => {
    const last = await start('u2');
    expect(last()).toMatchObject({ offers: [{ x: 3, y: 3 }], interactive: true });
    await colours(blankBoard(), 'u2');
    expect(last()).toMatchObject({ myColor: 'WHITE', interactive: true, isMyTurn: true, offers: [] });
  });

  test('Black gets the forbidden marks once colours arrive', async () => {
    const last = await start('u1');
    const board = blankBoard();
    for (const [x, y] of [[5, 7], [6, 7], [7, 5], [7, 6]]) board[y!]![x!] = 1;
    for (const [x, y] of [[0, 0], [0, 2], [0, 4], [0, 6]]) board[y!]![x!] = 2;
    await colours(board, 'u1');
    expect(last().forbidden).toContainEqual({ x: 7, y: 7 });
  });
});

// #672, tournament-match-move2
describe('move2: one stone at a time, resend once, refusals stay in the chat', () => {
  const lines = () => [...document.querySelectorAll('#chat-messages .chat-msg--system')].map((e) => e.textContent);
  const stone = vi.fn();
  const start = async (over: Record<string, any> = {}) => {
    stone.mockClear();
    vi.spyOn(BoardRenderer.prototype as any, 'setOptimisticStone').mockImplementation(function (this: any, s: any) { this.optimisticStone = s; stone(s); });
    navigate(tournamentMatchPath('T1', 'P1'));
    render(<TournamentMatchPage />, host);
    h.fire('tmatch:init', makeInit(over));
    await flush();
    h.client.emit.mockClear();
    h.sounds.length = 0;
  };
  const resubscribed = () => h.client.emit.mock.calls.filter(([e]) => e === 'tmatch:subscribe').length;
  const move = (x: number, y: number, moveCount: number, color = 'BLACK', over: object = {}) =>
    h.fire('tmatch:moved2', encode({ x, y, color, nextTurn: color === 'BLACK' ? 'u2' : 'u1', moveCount, gameOver: false, result: null, ...over }));

  test('the stone shows at once and goes out as [x, y, moveId, pairingId]; a second click waits', async () => {
    await start();
    store.play(7, 8);
    expect(stone).toHaveBeenCalledWith({ x: 7, y: 8, color: 'BLACK' });
    expect(h.sounds).toEqual(['move-own']);
    store.play(9, 9);
    expect(h.client.acks).toHaveLength(1);
    const { ev, data } = h.client.acks[0]!;
    expect(ev).toBe('tmatch:move2');
    expect(data).toEqual([7, 8, expect.stringMatching(/^[0-9a-z]{8}$/), 'P1']);
  });

  test('a missed ack resends the SAME move id; the second miss re-subscribes; both are said in the chat', async () => {
    await start();
    store.play(7, 8);
    h.client.acks[0]!.cb(new Error('timeout'));
    expect(h.client.acks[1]!.data).toEqual(h.client.acks[0]!.data);
    expect(resubscribed()).toBe(0);
    h.client.acks[1]!.cb(new Error('timeout'));
    await flush();
    expect(h.client.acks).toHaveLength(2);
    expect(resubscribed()).toBe(1);
    expect(lines()).toEqual([t('room.move_retrying'), t('room.move_failed')]);
  });

  test('a refused move takes the stone back with one chat line, never a retry or an alert', async () => {
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
    await start();
    store.play(7, 8);
    h.client.acks[0]!.cb(null, { error: 'x', code: 'FORBIDDEN_ZONE' });
    await flush();
    expect(lines()).toHaveLength(1);
    expect(h.client.acks).toHaveLength(1);
    expect(alert).not.toHaveBeenCalled();
    store.play(9, 9); // the overlay is gone: a new move goes out
    expect(h.client.acks).toHaveLength(2);
  });

  test.each([
    ['an occupied cell', { board: (() => { const b = blankBoard(); b[2]![2] = 1; return b; })() }, 'u1'],
    ['the opponent’s turn', { currentTurn: 'u2' }, 'u1'],
    ['a spectator', {}, 'spec'],
  ])('a click on %s sends nothing and sounds nothing', async (_n, over, who) => {
    h.setUser({ userId: who, displayName: who, isGuest: false });
    me.value = h.user;
    await start(over);
    store.play(2, 2);
    expect(h.client.acks).toHaveLength(0);
    expect(stone).not.toHaveBeenCalled();
    expect(h.sounds).toEqual([]);
  });

  test('no retry once the game is over (the move itself may have won)', async () => {
    await start();
    store.play(7, 8);
    move(7, 8, 1, 'BLACK', { gameOver: true, result: { winner: 'u1' } });
    h.client.acks[0]!.cb(new Error('timeout'));
    expect(h.client.acks).toHaveLength(1);
  });

  test('moved2 applies the move and flips the turn; only the opponent’s move sounds; a replay is ignored', async () => {
    await start();
    store.play(3, 4);
    move(3, 4, 1);
    expect(h.sounds).toEqual(['move-own']);
    move(5, 5, 2, 'WHITE');
    expect(store.currentMatchState()).toMatchObject({ moveCount: 2, currentTurn: 'u1' });
    expect(store.currentMatchState()!.board[5]![5]).toBe(2);
    expect(h.sounds).toEqual(['move-own', 'move-opp']);
    move(5, 5, 2, 'WHITE');
    expect(store.currentMatchState()!.moveHistory).toHaveLength(2);
    expect(resubscribed()).toBe(0);
    move(6, 6, 4, 'WHITE'); // a gap: ask again, apply nothing
    expect(resubscribed()).toBe(1);
    expect(store.currentMatchState()!.board[6]![6]).toBe(0);
  });

  test('tmatch:init (resync) clears a stuck optimistic stone', async () => {
    await start();
    store.play(1, 1);
    h.fire('tmatch:init', makeInit());
    store.play(2, 2);
    expect(h.client.acks).toHaveLength(2);
  });

  test('appending moves one by one equals a full rebuild', async () => {
    await start();
    const moves = [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5]].map(([x, y], i) => ({ x: x!, y: y!, color: i % 2 ? 'WHITE' : 'BLACK' }));
    moves.forEach((m, i) => move(m.x, m.y, i + 1, m.color));
    await flush();
    const html = () => ['moves-grid', 'moves-list'].map((id) => document.getElementById(id)!.innerHTML.replace(/ class=""/g, ''));
    const appended = html();
    expect(document.querySelectorAll('#moves-grid li')).toHaveLength(5);
    h.fire('tmatch:init', makeInit({ moveHistory: moves, moveCount: 5, currentTurn: 'u2' }));
    await flush();
    expect(html()).toEqual(appended);
  });
});

// #672, tournament-match-arena
describe('match arena: seats, score card, controls', () => {
  const photo = '/api/profile/avatar/u1.webp?v=7';
  const players = [
    { userId: 'u1', displayName: 'Alice', color: 'BLACK', avatarUrl: photo },
    { userId: 'u2', displayName: 'Bob', color: 'WHITE', avatarUrl: 'https://evil.example/x.png' },
  ];
  const show = async (over: Record<string, any> = {}) => {
    navigate(tournamentMatchPath('T1', 'P1'));
    render(<TournamentMatchPage />, host);
    h.fire('tmatch:init', makeInit(over));
    await flush();
  };
  const src = (sel: string) => [...document.querySelectorAll(`${sel} img`)].map((i) => i.getAttribute('src'));

  test('me at the bottom; the clock, turn and low-time marks sit on the right cards; no score card for one game', async () => {
    h.setUser({ userId: 'u2', displayName: 'Bob', isGuest: false });
    me.value = h.user;
    await show({ timer: { black: 65, white: 9 }, timerSync: { black: 65, white: 9, activeColor: 'black', deadline: null, running: false, serverTime: Date.now() } });
    const [top, bottom] = ['seatcard-top', 'seatcard-bottom'].map((id) => document.getElementById(id)!);
    expect([top!.textContent, bottom!.textContent]).toEqual([expect.stringContaining('Alice'), expect.stringContaining('Bob')]);
    expect(top!.textContent).toContain('1:05');
    expect(top!.classList.contains('seatcard--turn')).toBe(true);
    expect(bottom!.classList.contains('seatcard--low')).toBe(true);
    expect(document.querySelector('[data-testid=tmatch-scorecard]')).toBeNull();
  });

  test('phones: the series score sits in the third tab, which is labelled as score', async () => {
    const roomExtras = await import('../src/room-extras');
    roomExtras.isPhone.value = true;
    await show({ series: { seriesMode: 'fixedCount', gameIndex: 0, seriesGameCount: 2, scores: null } });
    const tab = [...document.querySelectorAll<HTMLButtonElement>('.tab-btn')].find((b) => b.textContent!.includes(t('room.tab_scores')))!;
    tab.click();
    await flush();
    expect(document.querySelector('.tab-content--active [data-testid=tmatch-scorecard] .score-hero__num')!.textContent).toBe('0 – 0');
    roomExtras.isPhone.value = false;
  });

  test('a series shows the score; before the first result it is 0 – 0 with the players’ photos (#473)', async () => {
    const series = { seriesMode: 'fixedCount', gameIndex: 0, seriesGameCount: 3, scores: null };
    await show({ players, series });
    const card = () => document.querySelector('[data-testid=tmatch-scorecard]')!;
    expect(card().querySelector('.score-hero__num')!.textContent).toBe('0 – 0');
    expect(src('.score-hero__av')[0]).toBe(photo);
    h.fire('tmatch:init', makeInit({ players, series: { ...series, scores: [{ displayName: 'Alice', score: 1, avatarUrl: photo }, { displayName: 'Bob', score: 0 }] } }));
    await flush();
    expect(card().querySelector('.score-hero__num')!.textContent).toBe('1 – 0');
    expect(src('.score-hero__av')[0]).toBe(photo);
  });

  test('#473: the seat photo is the player’s; a URL from elsewhere is not loaded, a broken photo gets the stand-in', async () => {
    await show({ players });
    expect(src('#seatcard-bottom .seatcard__av')).toContain(photo);
    expect(src('.seatcard__av')).not.toContain('https://evil.example/x.png');
    const img = document.querySelector<HTMLImageElement>('#seatcard-bottom img.seatcard__img')!;
    img.dispatchEvent(new Event('error'));
    await flush();
    expect(src('#seatcard-bottom .seatcard__av')).not.toContain(photo);
  });

  test('F569: draw and resign only — a tournament match has no add-time', async () => {
    await show();
    expect([...document.querySelectorAll('#match-actions button.act')].map((b) => b.getAttribute('data-testid'))).toEqual(['tmatch-act-draw', 'tmatch-act-resign']);
    expect(document.querySelector('#time-prompt-area')).toBeNull();
    h.fire('tmatch:time_offered', { pairingId: 'P1', from: 'u2' });
    await flush();
    expect(document.querySelector('#game-toasts .gtoast')).toBeNull();
  });
});
