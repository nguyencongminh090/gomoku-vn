'use strict';

/**
 * TournamentMatchHandler.test.js — Unit tests for the tournament match
 * gameplay socket domain (Phase 4, TODO.md #48 / instruction.md B48).
 *
 * Strategy: TournamentManager is mocked (this suite isn't re-testing
 * PairingLifecycle/round-advancement — TournamentManager.test.js and
 * PairingLifecycle.test.js already do that), but GameEngine and
 * tournamentState are REAL — driving actual moves through a real engine is
 * what actually exercises startMatch's color/timer-slot wiring and
 * _endMatch's winner->entryId translation, which a mocked engine couldn't
 * catch a mismatch in.
 */

jest.useFakeTimers();

jest.mock('../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));

const mockTournamentManager = {
  getTournament: jest.fn(),
  getPairing: jest.fn(),
  recordPairingResult: jest.fn(),
  isAutoQueueWaiting: jest.fn(() => false), // F642: real behaviour in tournament-auto-queue-waiting.test.js
};
jest.mock('../managers/tournament/TournamentManager', () => mockTournamentManager);

const mockFindSocketsByUserId = jest.fn(() => []);
jest.mock('../socket/state', () => ({ findSocketsByUserId: mockFindSocketsByUserId }));

const mockChatManager = { handleMessage: jest.fn() };
jest.mock('../managers/ChatHandler', () => mockChatManager);

// TournamentManager is mocked above (this suite isn't re-testing it), but
// TournamentMatchHandler.js now also requires db/database.js directly, to
// persist per-game history (TODO.md #78) — real database.js, real
// better-sqlite3 API, backed by :memory: instead of the real gomoku.db file
// (same technique as TournamentManager.test.js/save-game.test.js), so
// saveTournamentGame's actual SQL runs for real and can be asserted on.
jest.mock('better-sqlite3', () => {
  const Actual = jest.requireActual('better-sqlite3');
  return function MockedDatabase() {
    return new Actual(':memory:');
  };
});

const TournamentMatchHandler = require('../socket/handlers/TournamentMatchHandler');
const tournamentState = require('../socket/tournamentState');
const database = require('../db/database');
const config = require('../config');

// This suite mocks TournamentManager (see header comment) and never creates
// real tournaments/tournament_pairings/tournament_players rows for its
// made-up ids ('t1', 'p1', 'e1'/'e2') — referential integrity across those
// tables is TournamentManager.test.js's job, where the real manager creates
// them. tournament_games' FK columns would otherwise reject every
// saveTournamentGame() call _endMatch now makes (TODO.md #78) against
// parent rows this file deliberately never creates.
database.db.pragma('foreign_keys = OFF');

// ── Mock io/socket helpers ──────────────────────────────────────────────────

let socketSeq = 0;

function makeIo() {
  const roomAdapter = new Map(); // room -> Set<socketId>, mirrors io.sockets.adapter.rooms
  const socketRegistry = new Map(); // socketId -> socket, mirrors io.sockets.sockets
  const io = {
    _toEmitted: {},
    to: jest.fn(function (room) {
      return {
        emit: jest.fn((event, data) => {
          if (!io._toEmitted[room]) io._toEmitted[room] = [];
          io._toEmitted[room].push({ event, data });
        }),
      };
    }),
    in: jest.fn(function () { return { socketsLeave: jest.fn() }; }),
    sockets: { adapter: { rooms: roomAdapter }, sockets: socketRegistry },
  };
  return io;
}

/**
 * Registers the socket into `io`'s room adapter as a real connection would,
 * so `_getSpectators`' room-membership read (TODO.md #50) sees it — plain
 * `fire()` calls bypass Socket.io's real room/broadcast machinery entirely,
 * so without this a mock socket's `.join()` would never show up anywhere.
 */
function makeSocket(io, userId, displayName, auth) {
  socketSeq++;
  const id = `sock-${socketSeq}`;
  const handlers = {};
  const socket = {
    id,
    ticketVerified: true, user: { userId, displayName, isGuest: false },
    handshake: { auth: auth || {} },
    rooms: new Set(),
    _emitted: [],
    leave: jest.fn(function (room) { this.rooms.delete(room); }),
    join: jest.fn(function (room) {
      this.rooms.add(room);
      if (!io.sockets.adapter.rooms.has(room)) io.sockets.adapter.rooms.set(room, new Set());
      io.sockets.adapter.rooms.get(room).add(id);
    }),
    emit: jest.fn(function (event, data) { this._emitted.push({ event, data }); }),
    on: jest.fn((event, fn) => { handlers[event] = fn; }),
    // socket.to(room).emit — everyone in the room but this socket (#566 tmatch:resumed).
    _toEmitted: {},
    to: jest.fn((room) => ({
      emit: (event, data) => { (socket._toEmitted[room] = socket._toEmitted[room] || []).push({ event, data }); },
    })),
  };
  socket._handlers = handlers;
  io.sockets.sockets.set(id, socket);
  return socket;
}

function fire(socket, event, payload, ack) {
  return socket._handlers[event](payload || {}, ack);
}

function sockEmit(socket, event) {
  return [...socket._emitted].reverse().find((e) => e.event === event);
}

function fakeTimer() {
  return {
    onTimeout: null,
    getTimers: jest.fn(() => ({ black: 300, white: 300 })),
    getSync: jest.fn(() => ({ deadline: Date.now() + 300_000 })),
    switchTurn: jest.fn(),
    remapForSwap2: jest.fn(),
    addTime: jest.fn(),
    start: jest.fn(),
    destroy: jest.fn(),
  };
}

/** Basic 8x8 freestyle ruleSet, no walls/portals/swap2. */
function ruleSet(overrides = {}) {
  return {
    boardSize: 8, winningRule: 'freestyle',
    ruleWall: false, rulePortal: false, ruleSwap2: false,
    timerMode: 'per_game', timerSeconds: 300, timerIncrementSeconds: 0,
    seriesMode: 'single', seriesGameCount: null, seriesTargetScore: null, seriesMargin: null,
    ...overrides,
  };
}

function setupTournamentAndPairing({ boardSize = 8, ruleSwap2 = false } = {}) {
  const entry1 = { entryId: 'e1', userId: 'u1', displayName: 'Player One', isGuest: false };
  const entry2 = { entryId: 'e2', userId: 'u2', displayName: 'Player Two', isGuest: false };
  const tournament = {
    tournamentId: 't1',
    ruleSet: ruleSet({ boardSize, ruleSwap2 }),
    entries: new Map([[entry1.entryId, entry1], [entry2.entryId, entry2]]),
  };
  const pairing = {
    pairingId: 'p1', player1EntryId: entry1.entryId, player2EntryId: entry2.entryId, state: 'InProgress',
    games: [], seriesScore: null,
  };

  mockTournamentManager.getTournament.mockReturnValue(tournament);
  mockTournamentManager.getPairing.mockReturnValue(pairing);

  return { tournament, pairing, entry1, entry2 };
}

beforeEach(() => {
  jest.clearAllMocks();
  tournamentState.tournamentGameMap.clear();
  tournamentState.tournamentTimerMap.clear();
  for (const g of tournamentState.tournamentGraceTimers.values()) clearTimeout(g.timeout);
  tournamentState.tournamentGraceTimers.clear();
  // Default: pairing completes outright (seriesComplete key absent, same as
  // TournamentManager.recordPairingResult's real 'single'-mode return
  // shape) — individual tests override this via mockReturnValueOnce for
  // series-in-progress scenarios.
  mockTournamentManager.recordPairingResult.mockReturnValue({ pairing: {}, tournament: {} });
});

// ---------------------------------------------------------------------------
// startMatch
// ---------------------------------------------------------------------------

describe('TournamentMatchHandler — startMatch', () => {
  test('creates a GameEngine with player1=BLACK/player2=WHITE (matching the timer\'s black/white slot convention) and emits tmatch:init', () => {
    const { entry1, entry2 } = setupTournamentAndPairing();
    const timer = fakeTimer();
    tournamentState.tournamentTimerMap.set('p1', timer);
    const io = makeIo();

    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    const match = tournamentState.tournamentGameMap.get('p1');
    expect(match).toBeDefined();
    expect(match.engine.players[0]).toMatchObject({ userId: entry1.userId, color: 'BLACK' });
    expect(match.engine.players[1]).toMatchObject({ userId: entry2.userId, color: 'WHITE' });
    expect(match.entryByUserId.get(entry1.userId)).toBe(entry1.entryId);
    expect(match.userIdByEntry.get(entry2.entryId)).toBe(entry2.userId);

    expect(typeof timer.onTimeout).toBe('function');
    const emitted = io._toEmitted['tournament-match:p1'];
    expect(emitted).toContainEqual(expect.objectContaining({ event: 'tmatch:init' }));
  });

  test('no-ops when the pairing is not InProgress (e.g. still Negotiating)', () => {
    const { pairing } = setupTournamentAndPairing();
    pairing.state = 'Negotiating';
    const io = makeIo();

    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    expect(tournamentState.tournamentGameMap.has('p1')).toBe(false);
  });

  test('no-ops when the tournament or pairing has since vanished', () => {
    mockTournamentManager.getTournament.mockReturnValue(null);
    mockTournamentManager.getPairing.mockReturnValue(null);
    const io = makeIo();

    expect(() => TournamentMatchHandler.startMatch(io, 't1', 'ghost')).not.toThrow();
    expect(tournamentState.tournamentGameMap.has('ghost')).toBe(false);
  });

  // ── Series (TODO.md #50): color alternation + series info in tmatch:init ──

  test('gameIndex 0 (no games played yet): player1=BLACK/player2=WHITE, series.gameIndex=0', () => {
    const { entry1, entry2 } = setupTournamentAndPairing();
    const io = makeIo();

    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    const match = tournamentState.tournamentGameMap.get('p1');
    expect(match.engine.players[0]).toMatchObject({ userId: entry1.userId, color: 'BLACK' });
    expect(match.engine.players[1]).toMatchObject({ userId: entry2.userId, color: 'WHITE' });

    const init = io._toEmitted['tournament-match:p1'].find((e) => e.event === 'tmatch:init');
    expect(init.data.series).toMatchObject({ gameIndex: 0, seriesMode: 'single', scores: null });
  });

  test('gameIndex 1 (one game already played): colors flip to player1=WHITE/player2=BLACK', () => {
    const { pairing, entry1, entry2 } = setupTournamentAndPairing();
    pairing.games = [{ index: 0, winnerEntryId: entry1.entryId, endedAt: new Date().toISOString() }];
    pairing.seriesScore = { [entry1.entryId]: 1, [entry2.entryId]: 0 };
    const io = makeIo();

    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    const match = tournamentState.tournamentGameMap.get('p1');
    // Stone color alternates (planning.md decision 4)...
    expect(match.engine.players[0]).toMatchObject({ userId: entry2.userId, color: 'BLACK' });
    expect(match.engine.players[1]).toMatchObject({ userId: entry1.userId, color: 'WHITE' });
    // ...but the TimerManager slot / entryByUserId mapping stays FIXED to
    // player1/player2 regardless of which stone color they hold this game.
    expect(match.entryByUserId.get(entry1.userId)).toBe(entry1.entryId);
    expect(match.entryByUserId.get(entry2.userId)).toBe(entry2.entryId);

    const init = io._toEmitted['tournament-match:p1'].find((e) => e.event === 'tmatch:init');
    expect(init.data.series).toMatchObject({
      gameIndex: 1,
      scores: [
        { displayName: entry1.displayName, score: 1 },
        { displayName: entry2.displayName, score: 0 },
      ],
    });
  });

  test('gameIndex 2 (two games played): colors flip back to game-0 assignment', () => {
    const { entry1, entry2, pairing } = setupTournamentAndPairing();
    pairing.games = [
      { index: 0, winnerEntryId: entry1.entryId, endedAt: new Date().toISOString() },
      { index: 1, winnerEntryId: entry2.entryId, endedAt: new Date().toISOString() },
    ];
    const io = makeIo();

    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    const match = tournamentState.tournamentGameMap.get('p1');
    expect(match.engine.players[0]).toMatchObject({ userId: entry1.userId, color: 'BLACK' });
    expect(match.engine.players[1]).toMatchObject({ userId: entry2.userId, color: 'WHITE' });
  });

  test('ruleSwap2 pairing: seats still alternate (both colors null, Swap2 decides for real)', () => {
    const { entry1, entry2, pairing } = setupTournamentAndPairing({ ruleSwap2: true });
    pairing.games = [{ index: 0, winnerEntryId: entry1.entryId, endedAt: new Date().toISOString() }];
    const io = makeIo();

    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    const match = tournamentState.tournamentGameMap.get('p1');
    expect(match.engine.players[0]).toMatchObject({ userId: entry2.userId, color: null });
    expect(match.engine.players[1]).toMatchObject({ userId: entry1.userId, color: null });
  });
});

// ---------------------------------------------------------------------------
// tmatch:subscribe — direct page navigation / spectator join
// ---------------------------------------------------------------------------

describe('TournamentMatchHandler — tmatch:subscribe', () => {
  test('a participant navigating straight to the match URL gets tmatch:init and joins the room', () => {
    const { entry1 } = setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    const p1socket = makeSocket(io, entry1.userId, 'Player One');
    TournamentMatchHandler.register(io, p1socket);

    fire(p1socket, 'tmatch:subscribe', { tournamentId: 't1', pairingId: 'p1' });

    expect(p1socket.join).toHaveBeenCalledWith('tournament-match:p1');
    expect(sockEmit(p1socket, 'tmatch:init')).toBeDefined();
  });

  test('a spectator (not a participant) can also subscribe — unlike tmatch:move/resign, watching is not restricted to the two players', () => {
    setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    const spectator = makeSocket(io, 'spectator1', 'Spectator');
    TournamentMatchHandler.register(io, spectator);

    fire(spectator, 'tmatch:subscribe', { tournamentId: 't1', pairingId: 'p1' });

    expect(spectator.join).toHaveBeenCalledWith('tournament-match:p1');
    expect(sockEmit(spectator, 'tmatch:init')).toBeDefined();
    expect(sockEmit(spectator, 'tmatch:error')).toBeUndefined();
  });

  test('subscribing to a pairing with no live match (never started, or already ended) is rejected', () => {
    setupTournamentAndPairing();
    const io = makeIo();
    // Deliberately never call startMatch() — tournamentGameMap stays empty.

    const socket = makeSocket(io, 'u1', 'Player One');
    TournamentMatchHandler.register(io, socket);

    fire(socket, 'tmatch:subscribe', { tournamentId: 't1', pairingId: 'p1' });

    expect(sockEmit(socket, 'tmatch:error').data.code).toBe('NO_ACTIVE_MATCH');
    expect(socket.join).not.toHaveBeenCalled();
  });

  test('subscribing with a mismatched tournamentId is rejected the same way', () => {
    const { entry1 } = setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    const socket = makeSocket(io, entry1.userId, 'Player One');
    TournamentMatchHandler.register(io, socket);

    fire(socket, 'tmatch:subscribe', { tournamentId: 'wrong-tournament', pairingId: 'p1' });

    expect(sockEmit(socket, 'tmatch:error').data.code).toBe('NO_ACTIVE_MATCH');
  });
});

// ---------------------------------------------------------------------------
// tmatch:move — gameplay decision table: wrong turn / non-participant / win / draw
// ---------------------------------------------------------------------------

describe('TournamentMatchHandler — tmatch:move', () => {
  test('a non-participant is rejected with NO_ACTIVE_MATCH', () => {
    setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    const outsider = makeSocket(io, 'spectator1', 'Spectator');
    TournamentMatchHandler.register(io, outsider);

    fire(outsider, 'tmatch:move2', [0, 0, null, 'p1']);

    expect(sockEmit(outsider, 'tmatch:error').data.code).toBe('NO_ACTIVE_MATCH');
  });

  test('moving out of turn is rejected by the engine and forwarded as tmatch:error', () => {
    const { entry2 } = setupTournamentAndPairing(); // player1=black moves first
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    const p2socket = makeSocket(io, entry2.userId, 'Player Two');
    TournamentMatchHandler.register(io, p2socket);

    fire(p2socket, 'tmatch:move2', [0, 0, null, 'p1']);

    expect(sockEmit(p2socket, 'tmatch:error').data.code).toBe('NOT_YOUR_TURN');
  });

  test('five in a row ends the match, broadcasts tmatch:ended, and records the winning entryId', () => {
    const { entry1, entry2 } = setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    const p1socket = makeSocket(io, entry1.userId, 'Player One');
    const p2socket = makeSocket(io, entry2.userId, 'Player Two');
    TournamentMatchHandler.register(io, p1socket);
    TournamentMatchHandler.register(io, p2socket);

    const move = (socket, x, y) => fire(socket, 'tmatch:move2', [x, y, null, 'p1']);

    // Black (entry1) builds a horizontal five; White (entry2) plays elsewhere.
    move(p1socket, 0, 0); move(p2socket, 0, 1);
    move(p1socket, 1, 0); move(p2socket, 1, 1);
    move(p1socket, 2, 0); move(p2socket, 2, 1);
    move(p1socket, 3, 0); move(p2socket, 3, 1);
    move(p1socket, 4, 0); // five in a row for entry1

    const ended = io._toEmitted['tournament-match:p1'].find((e) => e.event === 'tmatch:ended');
    expect(ended.data.result.winner).toBe(entry1.userId);
    expect(mockTournamentManager.recordPairingResult).toHaveBeenCalledWith('t1', 'p1', entry1.entryId);
    expect(tournamentState.tournamentGameMap.has('p1')).toBe(false);
  });

  test('resigning ends the match in favor of the opponent', () => {
    const { entry1, entry2 } = setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    const p1socket = makeSocket(io, entry1.userId, 'Player One');
    TournamentMatchHandler.register(io, p1socket);

    fire(p1socket, 'tmatch:resign', { tournamentId: 't1', pairingId: 'p1' });

    expect(mockTournamentManager.recordPairingResult).toHaveBeenCalledWith('t1', 'p1', entry2.entryId);
    expect(tournamentState.tournamentGameMap.has('p1')).toBe(false);
  });

  test('a fully-filled board with no line ends the match as a draw', () => {
    // 4x4 board: physically impossible to form 5-in-a-row, so filling every
    // cell is guaranteed to hit the board-full draw branch deterministically.
    const { entry1, entry2 } = setupTournamentAndPairing({ boardSize: 4 });
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    const p1socket = makeSocket(io, entry1.userId, 'Player One');
    const p2socket = makeSocket(io, entry2.userId, 'Player Two');
    TournamentMatchHandler.register(io, p1socket);
    TournamentMatchHandler.register(io, p2socket);

    const cells = [];
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) cells.push([x, y]);

    let turn = p1socket;
    for (const [x, y] of cells) {
      const before = tournamentState.tournamentGameMap.get('p1');
      if (!before) break; // match already ended
      fire(turn, 'tmatch:move2', [x, y, null, 'p1']);
      turn = turn === p1socket ? p2socket : p1socket;
    }

    const ended = io._toEmitted['tournament-match:p1'].find((e) => e.event === 'tmatch:ended');
    expect(ended.data.result.winner).toBe('draw');
    expect(mockTournamentManager.recordPairingResult).toHaveBeenCalledWith('t1', 'p1', 'draw');
  });
});

// ---------------------------------------------------------------------------
// Tournament games history (TODO.md #78) — one tournament_games row per
// INDIVIDUAL game, persisted from _endMatch, never overwritten by the next
// game in a series (unlike pairing.moves, which the next game DOES clobber).
// ---------------------------------------------------------------------------

describe('TournamentMatchHandler — tournament games history (_endMatch persistence)', () => {
  // This file shares one :memory: DB across every test (no per-test reset —
  // see the file's other tests, which all reuse 't1'/'p1' too); without this,
  // getTournamentGames('t1') here would also pick up rows from earlier tests
  // in this file that happen to end a match under the same made-up ids.
  beforeEach(() => {
    database.db.exec('DELETE FROM tournament_games');
  });

  test.each([[0, 'black', 'e2'], [1, 'white', 'e2']])('Swap2 game %i saves P1 relative to this game', (index, choice, black) => {
    const { pairing } = setupTournamentAndPairing({ ruleSwap2: true });
    if (index) pairing.games.push({ index: 0, winnerEntryId: 'e1' });
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const { engine } = tournamentState.tournamentGameMap.get('p1');
    for (let x = 0; x < 3; x++) engine.placeOpeningStone(engine.firstPlayerId, x, 0);
    engine.swap2Choice(engine.secondPlayerId, choice);
    const socket = makeSocket(io, 'u1', 'Player One');
    TournamentMatchHandler.register(io, socket);
    fire(socket, 'tmatch:resign', { tournamentId: 't1', pairingId: 'p1' });
    const [game] = database.getTournamentGames('t1');
    expect(database.getTournamentGameById(game.id)).toMatchObject({
      game_index: index, black_entry_id: black, opening_record: index ? 'swap2_3_black' : 'swap2_3_white',
    });
  });

  test('five in a row persists exactly one tournament_games row with correct entries/winner/moves', () => {
    const { entry1, entry2 } = setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    const p1socket = makeSocket(io, entry1.userId, 'Player One');
    const p2socket = makeSocket(io, entry2.userId, 'Player Two');
    TournamentMatchHandler.register(io, p1socket);
    TournamentMatchHandler.register(io, p2socket);

    const move = (socket, x, y) => fire(socket, 'tmatch:move2', [x, y, null, 'p1']);
    move(p1socket, 0, 0); move(p2socket, 0, 1);
    move(p1socket, 1, 0); move(p2socket, 1, 1);
    move(p1socket, 2, 0); move(p2socket, 2, 1);
    move(p1socket, 3, 0); move(p2socket, 3, 1);
    move(p1socket, 4, 0); // five in a row for entry1 (BLACK)

    const games = database.getTournamentGames('t1');
    expect(games).toHaveLength(1);
    expect(games[0]).toMatchObject({
      tournament_id: 't1', pairing_id: 'p1', game_index: 0,
      black_entry_id: entry1.entryId, white_entry_id: entry2.entryId,
      black_player_name: 'Player One', white_player_name: 'Player Two',
      winner: 'BLACK',
    });

    const full = database.getTournamentGameById(games[0].id);
    expect(full.opening_record).toBe('ordinary');
    expect(full.moves).toHaveLength(9);
    expect(full.winner_name).toBe('Player One');
  });

  test('resigning persists a row crediting the OTHER color as winner, reason "resign"', () => {
    const { entry1, entry2 } = setupTournamentAndPairing(); // player1=entry1=BLACK
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    const p1socket = makeSocket(io, entry1.userId, 'Player One');
    TournamentMatchHandler.register(io, p1socket);
    fire(p1socket, 'tmatch:resign', { tournamentId: 't1', pairingId: 'p1' });

    const [game] = database.getTournamentGames('t1');
    expect(game.winner).toBe('WHITE'); // entry2 benefits from entry1's resign
    expect(game.reason).toBe('resign');
  });

  test('a board-full draw persists a row with winner="draw"', () => {
    const { entry1, entry2 } = setupTournamentAndPairing({ boardSize: 4 });
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    const p1socket = makeSocket(io, entry1.userId, 'Player One');
    const p2socket = makeSocket(io, entry2.userId, 'Player Two');
    TournamentMatchHandler.register(io, p1socket);
    TournamentMatchHandler.register(io, p2socket);

    const cells = [];
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) cells.push([x, y]);
    let turn = p1socket;
    for (const [x, y] of cells) {
      if (!tournamentState.tournamentGameMap.get('p1')) break;
      fire(turn, 'tmatch:move2', [x, y, null, 'p1']);
      turn = turn === p1socket ? p2socket : p1socket;
    }

    const [game] = database.getTournamentGames('t1');
    expect(game.winner).toBe('draw');
  });

  test('a guest player still saves with a real entry_id (unlike casual games\' null guest player_id)', () => {
    const entry1 = { entryId: 'e1', userId: 'u1', displayName: 'Player One', isGuest: false };
    const entry2 = { entryId: 'e2', userId: 'guest_1', displayName: 'Khách', isGuest: true };
    mockTournamentManager.getTournament.mockReturnValue({
      tournamentId: 't1', ruleSet: ruleSet(), entries: new Map([[entry1.entryId, entry1], [entry2.entryId, entry2]]),
    });
    mockTournamentManager.getPairing.mockReturnValue({
      pairingId: 'p1', player1EntryId: entry1.entryId, player2EntryId: entry2.entryId, state: 'InProgress',
      games: [], seriesScore: null,
    });
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    const p1socket = makeSocket(io, entry1.userId, 'Player One');
    TournamentMatchHandler.register(io, p1socket);
    fire(p1socket, 'tmatch:resign', { tournamentId: 't1', pairingId: 'p1' });

    const [game] = database.getTournamentGames('t1');
    expect(game.white_entry_id).toBe(entry2.entryId); // guest still gets a real entry_id, not null
    expect(game.white_player_name).toBe('Khách');
  });

  test('a multi-game series persists ONE ROW PER GAME — the first game\'s moves survive the second game starting', () => {
    const { entry1, entry2 } = setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1'); // game 0

    mockTournamentManager.recordPairingResult.mockReturnValueOnce({
      tournament: {}, pairing: {}, seriesComplete: false,
    });
    mockTournamentManager.getPairing
      .mockReturnValueOnce({
        pairingId: 'p1', player1EntryId: entry1.entryId, player2EntryId: entry2.entryId, state: 'InProgress',
        games: [], seriesScore: null,
      })
      .mockReturnValueOnce({
        pairingId: 'p1', player1EntryId: entry1.entryId, player2EntryId: entry2.entryId, state: 'Ready',
        games: [{ index: 0, winnerEntryId: entry2.entryId }],
        seriesScore: { [entry1.entryId]: 0, [entry2.entryId]: 1 },
      });

    const p1socket = makeSocket(io, entry1.userId, 'Player One');
    TournamentMatchHandler.register(io, p1socket);
    fire(p1socket, 'tmatch:resign', { tournamentId: 't1', pairingId: 'p1' }); // game 0 ends, entry2 wins

    // Game 1: pairing.games now has one entry, so gameIndex should be 1.
    mockTournamentManager.getPairing.mockReturnValue({
      pairingId: 'p1', player1EntryId: entry1.entryId, player2EntryId: entry2.entryId, state: 'InProgress',
      games: [{ index: 0, winnerEntryId: entry2.entryId }], seriesScore: { [entry1.entryId]: 0, [entry2.entryId]: 1 },
    });
    mockTournamentManager.recordPairingResult.mockReturnValueOnce({ tournament: {}, pairing: {} }); // series decided
    TournamentMatchHandler.startMatch(io, 't1', 'p1'); // game 1
    const p1socket2 = makeSocket(io, entry1.userId, 'Player One');
    TournamentMatchHandler.register(io, p1socket2);
    fire(p1socket2, 'tmatch:resign', { tournamentId: 't1', pairingId: 'p1' }); // game 1 ends

    const games = database.getTournamentGames('t1');
    expect(games).toHaveLength(2);
    expect(games.map((g) => g.game_index).sort()).toEqual([0, 1]);
  });
});

// ---------------------------------------------------------------------------
// _endMatch series transition (TODO.md #50) — via tmatch:resign, the
// simplest single-move path to a game-ending result.
// ---------------------------------------------------------------------------

describe('TournamentMatchHandler — series transition (_endMatch)', () => {
  test('series NOT complete: tmatch:ended carries seriesComplete=false + running score, and the match room stays joined', () => {
    const { entry1, entry2 } = setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1'); // consumes the default pairing mock

    // Now arrange the two getPairing() calls _endMatch itself makes: one for
    // `pairing.moves = ...`, one (after recordPairingResult) for the
    // now-updated running score.
    mockTournamentManager.recordPairingResult.mockReturnValueOnce({
      tournament: {}, pairing: {}, seriesComplete: false,
    });
    mockTournamentManager.getPairing
      .mockReturnValueOnce({
        pairingId: 'p1', player1EntryId: entry1.entryId, player2EntryId: entry2.entryId, state: 'InProgress',
        games: [], seriesScore: null,
      })
      .mockReturnValueOnce({
        pairingId: 'p1', player1EntryId: entry1.entryId, player2EntryId: entry2.entryId, state: 'Ready',
        games: [{ index: 0, winnerEntryId: entry1.entryId }],
        seriesScore: { [entry1.entryId]: 1, [entry2.entryId]: 0 },
      });

    const p1socket = makeSocket(io, entry1.userId, 'Player One');
    TournamentMatchHandler.register(io, p1socket);
    fire(p1socket, 'tmatch:resign', { tournamentId: 't1', pairingId: 'p1' });

    const ended = io._toEmitted['tournament-match:p1'].find((e) => e.event === 'tmatch:ended');
    expect(ended.data.series).toEqual({
      seriesComplete: false,
      absenceUntil: null, // #558 (mocked manager: no window)
      scores: [
        { displayName: entry1.displayName, score: 1, avatarUrl: null },
        { displayName: entry2.displayName, score: 0, avatarUrl: null },
      ],
    });
    // The GameEngine itself is torn down (a fresh one is built for the next
    // game once both players re-check-in)...
    expect(tournamentState.tournamentGameMap.has('p1')).toBe(false);
    // ...but socketsLeave is NOT called — players/spectators stay in the
    // match room to receive the next game's tmatch:init automatically.
    expect(io.in).not.toHaveBeenCalled();
  });

  test('series complete (or single-mode, or double_elim replay): the match room is torn down as before', () => {
    const { entry1, entry2 } = setupTournamentAndPairing();
    // Default mock (see beforeEach) returns no seriesComplete key — same
    // shape as a real single-mode/fully-decided completion.
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    const p1socket = makeSocket(io, entry1.userId, 'Player One');
    TournamentMatchHandler.register(io, p1socket);
    fire(p1socket, 'tmatch:resign', { tournamentId: 't1', pairingId: 'p1' });

    const ended = io._toEmitted['tournament-match:p1'].find((e) => e.event === 'tmatch:ended');
    expect(ended.data.series.seriesComplete).toBe(true);
    expect(io.in).toHaveBeenCalledWith('tournament-match:p1');
  });

  test('a decided series carries the PAIRING\'s overall winner, which can differ from who won this last game', () => {
    // Series tied 1-1 after 2 games: entry2 won game 1, entry1 (who just
    // resigned this game) actually... construct the scenario explicitly:
    // pairing.result reflects the SERIES winner (entry2), even though THIS
    // game's engine result says entry1's opponent (entry2) is who benefits
    // from the resign — i.e. the two must be capable of disagreeing, which
    // this test asserts by pointing them at different entries.
    const { entry1, entry2 } = setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    mockTournamentManager.recordPairingResult.mockReturnValueOnce({
      tournament: {}, pairing: {}, // seriesComplete absent -> complete
    });
    mockTournamentManager.getPairing
      .mockReturnValueOnce({
        pairingId: 'p1', player1EntryId: entry1.entryId, player2EntryId: entry2.entryId, state: 'InProgress',
        games: [], seriesScore: null,
      })
      .mockReturnValueOnce({
        pairingId: 'p1', player1EntryId: entry1.entryId, player2EntryId: entry2.entryId, state: 'Completed',
        games: [
          { index: 0, winnerEntryId: entry2.entryId },
          { index: 1, winnerEntryId: entry1.entryId },
        ],
        seriesScore: { [entry1.entryId]: 1, [entry2.entryId]: 1 },
        result: { winnerEntryId: null, reason: 'draw' }, // series tied overall
      });

    const p1socket = makeSocket(io, entry1.userId, 'Player One');
    TournamentMatchHandler.register(io, p1socket);
    fire(p1socket, 'tmatch:resign', { tournamentId: 't1', pairingId: 'p1' }); // this GAME: entry2 wins

    const ended = io._toEmitted['tournament-match:p1'].find((e) => e.event === 'tmatch:ended');
    expect(ended.data.result.winner).toBe(entry2.userId); // this game's winner
    expect(ended.data.series.seriesIsDraw).toBe(true);     // but the SERIES tied overall
    expect(ended.data.series.seriesWinnerUserId).toBeNull();
  });

  test('a decided series with a real overall winner resolves seriesWinnerUserId to that player\'s userId', () => {
    const { entry1, entry2 } = setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    mockTournamentManager.recordPairingResult.mockReturnValueOnce({ tournament: {}, pairing: {} });
    mockTournamentManager.getPairing
      .mockReturnValueOnce({
        pairingId: 'p1', player1EntryId: entry1.entryId, player2EntryId: entry2.entryId, state: 'InProgress',
        games: [], seriesScore: null,
      })
      .mockReturnValueOnce({
        pairingId: 'p1', player1EntryId: entry1.entryId, player2EntryId: entry2.entryId, state: 'Completed',
        games: [{ index: 0, winnerEntryId: entry1.entryId }, { index: 1, winnerEntryId: entry1.entryId }],
        seriesScore: { [entry1.entryId]: 2, [entry2.entryId]: 0 },
        result: { winnerEntryId: entry1.entryId, reason: 'series_decided' },
      });

    const p1socket = makeSocket(io, entry1.userId, 'Player One');
    TournamentMatchHandler.register(io, p1socket);
    fire(p1socket, 'tmatch:resign', { tournamentId: 't1', pairingId: 'p1' });

    const ended = io._toEmitted['tournament-match:p1'].find((e) => e.event === 'tmatch:ended');
    expect(ended.data.series.seriesWinnerUserId).toBe(entry1.userId);
    expect(ended.data.series.seriesIsDraw).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Timeout — TimerManager.onTimeout wiring set up by startMatch
// ---------------------------------------------------------------------------

describe('TournamentMatchHandler — timeout', () => {
  test('a clock timeout ends the match in favor of the other entry', () => {
    const { entry1, entry2 } = setupTournamentAndPairing();
    const timer = fakeTimer();
    tournamentState.tournamentTimerMap.set('p1', timer);
    const io = makeIo();

    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    timer.onTimeout(entry1.entryId); // entry1 (black) times out

    expect(mockTournamentManager.recordPairingResult).toHaveBeenCalledWith('t1', 'p1', entry2.entryId);
    const ended = io._toEmitted['tournament-match:p1'].find((e) => e.event === 'tmatch:ended');
    expect(ended.data.result.reason).toBe('timeout');
    expect(tournamentState.tournamentGameMap.has('p1')).toBe(false);
  });

  test('a timeout for an entryId no longer in the match is a safe no-op', () => {
    setupTournamentAndPairing();
    const timer = fakeTimer();
    tournamentState.tournamentTimerMap.set('p1', timer);
    const io = makeIo();

    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    expect(() => timer.onTimeout('unknown-entry')).not.toThrow();
    expect(mockTournamentManager.recordPairingResult).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// resyncOnConnect
// ---------------------------------------------------------------------------

describe('TournamentMatchHandler — resyncOnConnect', () => {
  test('a participant reconnecting mid-match rejoins the match room and gets tmatch:init', () => {
    const { entry1 } = setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    const reconnecting = makeSocket(io, entry1.userId, 'Player One');
    TournamentMatchHandler.resyncOnConnect(io, reconnecting);

    expect(reconnecting.join).toHaveBeenCalledWith('tournament-match:p1');
    expect(sockEmit(reconnecting, 'tmatch:init')).toBeDefined();
  });

  test('a user with no live match is left untouched', () => {
    setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    const bystander = makeSocket(io, 'someone-else', 'Bystander');
    TournamentMatchHandler.resyncOnConnect(io, bystander);

    expect(bystander.join).not.toHaveBeenCalled();
    expect(sockEmit(bystander, 'tmatch:init')).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Chat + spectator presence (TODO.md #50 step 7 — "audience support")
// ---------------------------------------------------------------------------

describe('TournamentMatchHandler — tmatch:chat_message', () => {
  const realChatHandler = jest.requireActual('../managers/ChatHandler');

  /** Wire `io.to(room).emit` so it also delivers into each member socket's `_emitted` list. */
  function makeDeliveringIo() {
    const io = makeIo();
    io.to = jest.fn(function (room) {
      return {
        emit: jest.fn((event, data) => {
          if (!io._toEmitted[room]) io._toEmitted[room] = [];
          io._toEmitted[room].push({ event, data });
          const members = io.sockets.adapter.rooms.get(room);
          if (members) {
            for (const sockId of members) {
              const s = io.sockets.sockets.get(sockId);
              if (s) s.emit(event, data);
            }
          }
        }),
      };
    });
    return io;
  }

  afterEach(() => {
    mockChatManager.handleMessage.mockReset();
    mockFindSocketsByUserId.mockReset();
    mockFindSocketsByUserId.mockReturnValue([]);
  });

  test('a player in the match room can chat — relayed via managers/ChatHandler, scoped to the match room', () => {
    const { entry1 } = setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const p1socket = makeSocket(io, entry1.userId, 'Player One');
    TournamentMatchHandler.register(io, p1socket);
    fire(p1socket, 'tmatch:subscribe', { tournamentId: 't1', pairingId: 'p1' }); // joins the room

    fire(p1socket, 'tmatch:chat_message', { pairingId: 'p1', text: 'gg' });

    expect(p1socket.rooms.has(TournamentMatchHandler.matchRoom('p1'))).toBe(true);
    expect(p1socket.rooms.has(TournamentMatchHandler.matchSpectatorRoom('p1'))).toBe(false);
    expect(mockChatManager.handleMessage).toHaveBeenCalledWith(io, p1socket, 'tournament-match:p1', 'gg');
  });

  test('a subscribed spectator joins the spectator room and their chat routes there only (#570)', () => {
    setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const spectator = makeSocket(io, 'spectator1', 'Spectator');
    TournamentMatchHandler.register(io, spectator);
    fire(spectator, 'tmatch:subscribe', { tournamentId: 't1', pairingId: 'p1' });

    fire(spectator, 'tmatch:chat_message', { pairingId: 'p1', text: 'hi all' });

    expect(spectator.rooms.has(TournamentMatchHandler.matchRoom('p1'))).toBe(true);
    expect(spectator.rooms.has(TournamentMatchHandler.matchSpectatorRoom('p1'))).toBe(true);
    expect(mockChatManager.handleMessage).toHaveBeenCalledWith(io, spectator, 'tmatch:p1:spectators', 'hi all');
  });

  test('a socket that never joined the match room is rejected with MUST_BE_IN_MATCH_TO_CHAT', () => {
    setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const outsider = makeSocket(io, 'outsider1', 'Outsider');
    TournamentMatchHandler.register(io, outsider); // never subscribes/joins

    fire(outsider, 'tmatch:chat_message', { pairingId: 'p1', text: 'gg' });

    expect(mockChatManager.handleMessage).not.toHaveBeenCalled();
    expect(sockEmit(outsider, 'tmatch:error').data.code).toBe('MUST_BE_IN_MATCH_TO_CHAT');
  });

  test('spectator chat reaches spectators only and is hidden from multi-tab players; player chat & system messages reach all (#570)', () => {
    mockChatManager.handleMessage.mockImplementation(realChatHandler.handleMessage);
    const { entry1, entry2 } = setupTournamentAndPairing();
    const io = makeDeliveringIo();

    // p1tab1 is auto-joined by startMatch; p1tab2 joins via tmatch:subscribe (multi-tab player)
    const p1tab1 = makeSocket(io, entry1.userId, 'Player One');
    const p1tab2 = makeSocket(io, entry1.userId, 'Player One');
    const p2sock = makeSocket(io, entry2.userId, 'Player Two');
    const spec1 = makeSocket(io, 'spec-a', 'Spectator A');
    const spec2 = makeSocket(io, 'spec-b', 'Spectator B');
    mockFindSocketsByUserId.mockImplementation((_, uid) => (uid === entry1.userId ? [p1tab1] : []));

    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    for (const s of [p1tab1, p1tab2, p2sock, spec1, spec2]) TournamentMatchHandler.register(io, s);
    fire(p1tab2, 'tmatch:subscribe', { tournamentId: 't1', pairingId: 'p1' });
    fire(p2sock, 'tmatch:subscribe', { tournamentId: 't1', pairingId: 'p1' });
    fire(spec1, 'tmatch:subscribe', { tournamentId: 't1', pairingId: 'p1' });
    fire(spec2, 'tmatch:subscribe', { tournamentId: 't1', pairingId: 'p1' });

    const chatMsgs = (sock) => sock._emitted.filter((e) => e.event === 'chat:message').map((e) => e.data);

    // 1. Spectator -> spectator visible; spectator -> players (all tabs) hidden
    fire(spec1, 'tmatch:chat_message', { pairingId: 'p1', text: 'play H8!' });
    expect(chatMsgs(spec1)).toHaveLength(1);
    expect(chatMsgs(spec1)[0].text).toBe('play H8!');
    expect(chatMsgs(spec2)).toHaveLength(1);
    expect(chatMsgs(spec2)[0].text).toBe('play H8!');
    expect(chatMsgs(p1tab1)).toHaveLength(0);
    expect(chatMsgs(p1tab2)).toHaveLength(0);
    expect(chatMsgs(p2sock)).toHaveLength(0);

    // 2. Player -> players and spectators visible
    fire(p1tab1, 'tmatch:chat_message', { pairingId: 'p1', text: 'glhf' });
    for (const s of [p1tab1, p1tab2, p2sock]) {
      expect(chatMsgs(s).map((m) => m.text)).toEqual(['glhf']);
    }
    for (const s of [spec1, spec2]) {
      expect(chatMsgs(s).map((m) => m.text)).toEqual(['play H8!', 'glhf']);
    }

    // 3. System messages (e.g. a declined draw) reach both players and spectators
    fire(p1tab1, 'tmatch:draw_offer', { tournamentId: 't1', pairingId: 'p1' });
    fire(p2sock, 'tmatch:draw_decline', { tournamentId: 't1', pairingId: 'p1' });
    for (const s of [p1tab1, p1tab2, p2sock, spec1, spec2]) {
      const sys = chatMsgs(s).filter((m) => m.isSystem);
      expect(sys).toHaveLength(1);
      expect(sys[0].code).toBe('GAME_DRAW_DECLINED');
    }

    realChatHandler.cleanupUser(entry1.userId);
    realChatHandler.cleanupUser('spec-a');
  });

  test('profanity filtering and rate limiting stay intact for spectator chat (#570)', () => {
    mockChatManager.handleMessage.mockImplementation(realChatHandler.handleMessage);
    const { entry1 } = setupTournamentAndPairing();
    const io = makeDeliveringIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const p1sock = makeSocket(io, entry1.userId, 'Player One');
    const spec1 = makeSocket(io, 'spec-rl', 'Spectator RL');
    const spec2 = makeSocket(io, 'spec-rl-2', 'Spectator RL2');
    for (const s of [p1sock, spec1, spec2]) {
      TournamentMatchHandler.register(io, s);
      fire(s, 'tmatch:subscribe', { tournamentId: 't1', pairingId: 'p1' });
    }

    // Profanity is masked and still hidden from players
    fire(spec1, 'tmatch:chat_message', { pairingId: 'p1', text: 'what the shit' });
    const spec2Msgs = spec2._emitted.filter((e) => e.event === 'chat:message');
    expect(spec2Msgs).toHaveLength(1);
    expect(spec2Msgs[0].data.text).toBe('what the ****');
    expect(p1sock._emitted.filter((e) => e.event === 'chat:message')).toHaveLength(0);

    // Exceed rate limit (1 already sent above; send up to CHAT_RATE_LIMIT, then 1 more)
    for (let i = 1; i < config.CHAT_RATE_LIMIT; i++) {
      fire(spec1, 'tmatch:chat_message', { pairingId: 'p1', text: `msg ${i}` });
    }
    fire(spec1, 'tmatch:chat_message', { pairingId: 'p1', text: 'too fast' });

    expect(sockEmit(spec1, 'chat:error')?.data.code).toBe('CHAT_RATE_LIMITED');
    expect(spec2._emitted.filter((e) => e.event === 'chat:message')).toHaveLength(config.CHAT_RATE_LIMIT);

    realChatHandler.cleanupUser('spec-rl');
  });

  test('chat after match ended (missing from tournamentGameMap, e.g. between series games) does not throw and keeps spectator isolation (#570)', () => {
    const { entry1 } = setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const p1sock = makeSocket(io, entry1.userId, 'Player One');
    const spec = makeSocket(io, 'spec-end', 'Spectator');
    for (const s of [p1sock, spec]) {
      TournamentMatchHandler.register(io, s);
      fire(s, 'tmatch:subscribe', { tournamentId: 't1', pairingId: 'p1' });
    }

    // Simulate _endMatch deleting the active game entry while sockets remain in rooms (series gap)
    tournamentState.tournamentGameMap.delete('p1');

    expect(() => fire(spec, 'tmatch:chat_message', { pairingId: 'p1', text: 'nice game 1' })).not.toThrow();
    expect(mockChatManager.handleMessage).toHaveBeenLastCalledWith(io, spec, 'tmatch:p1:spectators', 'nice game 1');

    expect(() => fire(p1sock, 'tmatch:chat_message', { pairingId: 'p1', text: 'ready for g2' })).not.toThrow();
    expect(mockChatManager.handleMessage).toHaveBeenLastCalledWith(io, p1sock, 'tournament-match:p1', 'ready for g2');
  });

  test('_endMatch (series complete) and forceCancelMatch leave both matchRoom and matchSpectatorRoom (#570)', () => {
    const { entry1 } = setupTournamentAndPairing();
    mockTournamentManager.recordPairingResult.mockReturnValue({ seriesComplete: true });
    const io = makeIo();
    const leaveCalls = [];
    io.in = jest.fn((room) => ({
      socketsLeave: jest.fn((target) => leaveCalls.push({ inRoom: room, left: target })),
    }));
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const p1sock = makeSocket(io, entry1.userId, 'Player One');
    TournamentMatchHandler.register(io, p1sock);
    fire(p1sock, 'tmatch:subscribe', { tournamentId: 't1', pairingId: 'p1' });

    fire(p1sock, 'tmatch:resign', { tournamentId: 't1', pairingId: 'p1' });

    expect(leaveCalls).toContainEqual({ inRoom: 'tournament-match:p1', left: 'tournament-match:p1' });
    expect(leaveCalls).toContainEqual({ inRoom: 'tmatch:p1:spectators', left: 'tmatch:p1:spectators' });

    // Also verify forceCancelMatch
    leaveCalls.length = 0;
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    TournamentMatchHandler.forceCancelMatch(io, 't1', 'p1');
    expect(leaveCalls).toContainEqual({ inRoom: 'tournament-match:p1', left: 'tournament-match:p1' });
    expect(leaveCalls).toContainEqual({ inRoom: 'tmatch:p1:spectators', left: 'tmatch:p1:spectators' });
  });
});

describe('TournamentMatchHandler — tmatch:presence', () => {
  test('starting a match broadcasts presence with no spectators yet (players are excluded from the spectator list)', () => {
    setupTournamentAndPairing();
    const io = makeIo();

    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    const presence = io._toEmitted['tournament-match:p1'].find((e) => e.event === 'tmatch:presence');
    expect(presence.data.spectators).toEqual([]);
  });

  test('a spectator subscribing is broadcast to everyone in the room, not just themselves', () => {
    const { entry1 } = setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const p1socket = makeSocket(io, entry1.userId, 'Player One');
    TournamentMatchHandler.register(io, p1socket);
    fire(p1socket, 'tmatch:subscribe', { tournamentId: 't1', pairingId: 'p1' });

    const spectator = makeSocket(io, 'spectator1', 'Spectator');
    TournamentMatchHandler.register(io, spectator);
    fire(spectator, 'tmatch:subscribe', { tournamentId: 't1', pairingId: 'p1' });

    const presenceEvents = io._toEmitted['tournament-match:p1'].filter((e) => e.event === 'tmatch:presence');
    const latest = presenceEvents[presenceEvents.length - 1];
    expect(latest.data.spectators).toEqual([{ userId: 'spectator1', displayName: 'Spectator' }]);
  });

  test('the SAME spectator joining with two sockets (two tabs) is only counted once', () => {
    setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    const tab1 = makeSocket(io, 'spectator1', 'Spectator');
    TournamentMatchHandler.register(io, tab1);
    fire(tab1, 'tmatch:subscribe', { tournamentId: 't1', pairingId: 'p1' });

    const tab2 = makeSocket(io, 'spectator1', 'Spectator');
    TournamentMatchHandler.register(io, tab2);
    fire(tab2, 'tmatch:subscribe', { tournamentId: 't1', pairingId: 'p1' });

    const presenceEvents = io._toEmitted['tournament-match:p1'].filter((e) => e.event === 'tmatch:presence');
    const latest = presenceEvents[presenceEvents.length - 1];
    expect(latest.data.spectators).toHaveLength(1);
  });

  test('a spectator disconnecting is removed from the next presence broadcast', () => {
    setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    const spectator = makeSocket(io, 'spectator1', 'Spectator');
    TournamentMatchHandler.register(io, spectator);
    fire(spectator, 'tmatch:subscribe', { tournamentId: 't1', pairingId: 'p1' });

    // Simulate what Socket.io does on a real disconnect: remove the socket
    // from the room adapter, THEN fire 'disconnecting' — the handler defers
    // its own re-broadcast via setImmediate specifically so it runs after
    // this, see the doc comment on that listener.
    io.sockets.adapter.rooms.get('tournament-match:p1').delete(spectator.id);
    fire(spectator, 'disconnecting', {});
    jest.advanceTimersByTime(0); // flushes the setImmediate() the handler defers its re-broadcast onto

    const presenceEvents = io._toEmitted['tournament-match:p1'].filter((e) => e.event === 'tmatch:presence');
    const latest = presenceEvents[presenceEvents.length - 1];
    expect(latest.data.spectators).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// tmatch:draw_offer / draw_accept / draw_decline (TODO.md #57)
// ---------------------------------------------------------------------------

describe('TournamentMatchHandler — draw offer', () => {
  test('a participant offering a draw broadcasts tmatch:draw_offered (a toast), with no chat line', () => {
    const { entry1 } = setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const p1socket = makeSocket(io, entry1.userId, 'Player One');
    TournamentMatchHandler.register(io, p1socket);

    fire(p1socket, 'tmatch:draw_offer', { tournamentId: 't1', pairingId: 'p1' });

    const offered = io._toEmitted['tournament-match:p1'].find((e) => e.event === 'tmatch:draw_offered');
    expect(offered.data).toMatchObject({ pairingId: 'p1', from: entry1.userId, fromName: 'Player One' });
    expect(io._toEmitted['tournament-match:p1'].some((e) => e.event === 'chat:message')).toBe(false);
  });

  test('a non-participant offering a draw is rejected with NO_ACTIVE_MATCH', () => {
    setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const outsider = makeSocket(io, 'spectator1', 'Spectator');
    TournamentMatchHandler.register(io, outsider);

    fire(outsider, 'tmatch:draw_offer', { tournamentId: 't1', pairingId: 'p1' });

    expect(sockEmit(outsider, 'tmatch:error').data.code).toBe('NO_ACTIVE_MATCH');
  });

  test('offering a draw while one is already pending is rejected by the engine', () => {
    const { entry1 } = setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const p1socket = makeSocket(io, entry1.userId, 'Player One');
    TournamentMatchHandler.register(io, p1socket);

    fire(p1socket, 'tmatch:draw_offer', { tournamentId: 't1', pairingId: 'p1' });
    fire(p1socket, 'tmatch:draw_offer', { tournamentId: 't1', pairingId: 'p1' });

    expect(sockEmit(p1socket, 'tmatch:error').data.code).toBe('DRAW_OFFER_PENDING');
  });

  test('the opponent accepting ends the match as a draw and records it via recordPairingResult', () => {
    const { entry1, entry2 } = setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const p1socket = makeSocket(io, entry1.userId, 'Player One');
    const p2socket = makeSocket(io, entry2.userId, 'Player Two');
    TournamentMatchHandler.register(io, p1socket);
    TournamentMatchHandler.register(io, p2socket);

    fire(p1socket, 'tmatch:draw_offer', { tournamentId: 't1', pairingId: 'p1' });
    fire(p2socket, 'tmatch:draw_accept', { tournamentId: 't1', pairingId: 'p1' });

    const ended = io._toEmitted['tournament-match:p1'].find((e) => e.event === 'tmatch:ended');
    expect(ended.data.result.winner).toBe('draw');
    expect(mockTournamentManager.recordPairingResult).toHaveBeenCalledWith('t1', 'p1', 'draw');
    expect(tournamentState.tournamentGameMap.has('p1')).toBe(false);
  });

  test('the offering player cannot accept their own draw offer', () => {
    const { entry1 } = setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const p1socket = makeSocket(io, entry1.userId, 'Player One');
    TournamentMatchHandler.register(io, p1socket);

    fire(p1socket, 'tmatch:draw_offer', { tournamentId: 't1', pairingId: 'p1' });
    fire(p1socket, 'tmatch:draw_accept', { tournamentId: 't1', pairingId: 'p1' });

    expect(sockEmit(p1socket, 'tmatch:error').data.code).toBe('CANNOT_SELF_ACCEPT');
    expect(tournamentState.tournamentGameMap.has('p1')).toBe(true); // match still live
  });

  test('accepting with no pending offer is rejected', () => {
    const { entry2 } = setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const p2socket = makeSocket(io, entry2.userId, 'Player Two');
    TournamentMatchHandler.register(io, p2socket);

    fire(p2socket, 'tmatch:draw_accept', { tournamentId: 't1', pairingId: 'p1' });

    expect(sockEmit(p2socket, 'tmatch:error').data.code).toBe('NO_DRAW_OFFER');
  });

  test('the opponent declining clears the offer without ending the match', () => {
    const { entry1, entry2 } = setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const p1socket = makeSocket(io, entry1.userId, 'Player One');
    const p2socket = makeSocket(io, entry2.userId, 'Player Two');
    TournamentMatchHandler.register(io, p1socket);
    TournamentMatchHandler.register(io, p2socket);

    fire(p1socket, 'tmatch:draw_offer', { tournamentId: 't1', pairingId: 'p1' });
    fire(p2socket, 'tmatch:draw_decline', { tournamentId: 't1', pairingId: 'p1' });

    const declined = io._toEmitted['tournament-match:p1'].find((e) => e.event === 'tmatch:draw_declined');
    expect(declined.data).toMatchObject({ pairingId: 'p1', by: entry2.userId });
    expect(tournamentState.tournamentGameMap.has('p1')).toBe(true);

    // The offer is really cleared server-side — a fresh offer now succeeds.
    fire(p1socket, 'tmatch:draw_offer', { tournamentId: 't1', pairingId: 'p1' });
    expect(sockEmit(p1socket, 'tmatch:error')).toBeUndefined();
  });

  test('declining your own draw offer is rejected', () => {
    const { entry1 } = setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const p1socket = makeSocket(io, entry1.userId, 'Player One');
    TournamentMatchHandler.register(io, p1socket);

    fire(p1socket, 'tmatch:draw_offer', { tournamentId: 't1', pairingId: 'p1' });
    fire(p1socket, 'tmatch:draw_decline', { tournamentId: 't1', pairingId: 'p1' });

    expect(sockEmit(p1socket, 'tmatch:error').data.code).toBe('CANNOT_SELF_DECLINE');
  });
});

// ---------------------------------------------------------------------------
// Bonus-time requests removed in F569 (fixed clock rules in tournament rooms)
// ---------------------------------------------------------------------------

describe('TournamentMatchHandler — bonus-time disabled (F569)', () => {
  test('tmatch:request_time / time_accept / time_decline are not registered and do not mutate the clock', () => {
    const { entry1, entry2 } = setupTournamentAndPairing();
    const timer = fakeTimer();
    tournamentState.tournamentTimerMap.set('p1', timer);
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const p1socket = makeSocket(io, entry1.userId, 'Player One');
    const p2socket = makeSocket(io, entry2.userId, 'Player Two');
    TournamentMatchHandler.register(io, p1socket);
    TournamentMatchHandler.register(io, p2socket);

    expect(p1socket._handlers['tmatch:request_time']).toBeUndefined();
    expect(p1socket._handlers['tmatch:time_accept']).toBeUndefined();
    expect(p1socket._handlers['tmatch:time_decline']).toBeUndefined();
    expect(p2socket._handlers['tmatch:request_time']).toBeUndefined();
    expect(p2socket._handlers['tmatch:time_accept']).toBeUndefined();
    expect(p2socket._handlers['tmatch:time_decline']).toBeUndefined();

    const match = tournamentState.tournamentGameMap.get('p1');
    expect(match._timeRequestsUsed).toBeUndefined();
    expect(match._timeRequestPending).toBeUndefined();

    // Even if a stale/crafted client emits these events over socket.io, no listener runs.
    p1socket._handlers['tmatch:request_time']?.({ tournamentId: 't1', pairingId: 'p1' });
    p2socket._handlers['tmatch:time_accept']?.({ tournamentId: 't1', pairingId: 'p1' });
    p2socket._handlers['tmatch:time_decline']?.({ tournamentId: 't1', pairingId: 'p1' });

    expect(timer.addTime).not.toHaveBeenCalled();
    const roomEvents = (io._toEmitted['tournament-match:p1'] || []).map((e) => e.event);
    expect(roomEvents).not.toContain('tmatch:time_offered');
    expect(roomEvents).not.toContain('tmatch:time_granted');
    expect(roomEvents).not.toContain('tmatch:time_declined');
    expect(roomEvents).not.toContain('tmatch:timer_sync');
  });
});

// ---------------------------------------------------------------------------
// listLiveMatches (TODO.md #60 — live-matches browser aggregation)
// ---------------------------------------------------------------------------

describe('TournamentMatchHandler — listLiveMatches', () => {
  /** Registers a second tournament/pairing ('t2'/'p2') alongside 't1'/'p1'. */
  function setupSecondTournamentAndPairing() {
    const entry3 = { entryId: 'e3', userId: 'u3', displayName: 'Player Three', isGuest: false };
    const entry4 = { entryId: 'e4', userId: 'u4', displayName: 'Player Four', isGuest: false };
    const tournament2 = {
      tournamentId: 't2',
      name: 'Second Tournament',
      ruleSet: ruleSet(),
      entries: new Map([[entry3.entryId, entry3], [entry4.entryId, entry4]]),
    };
    const pairing2 = {
      pairingId: 'p2', player1EntryId: entry3.entryId, player2EntryId: entry4.entryId, state: 'InProgress',
      games: [], seriesScore: null,
    };
    return { tournament2, pairing2, entry3, entry4 };
  }

  /** Wires getTournament/getPairing to dispatch by id across several fixtures. */
  function mockMultiTournament(fixtures) {
    // fixtures: Array<{ tournament, pairing }>
    mockTournamentManager.getTournament.mockImplementation(
      (tournamentId) => (fixtures.find((f) => f.tournament.tournamentId === tournamentId) || {}).tournament || null);
    mockTournamentManager.getPairing.mockImplementation(
      (pairingId) => (fixtures.find((f) => f.pairing.pairingId === pairingId) || {}).pairing || null);
  }

  test('zero live matches: returns an empty array', () => {
    const io = makeIo();
    expect(TournamentMatchHandler.listLiveMatches(io)).toEqual([]);
  });

  test('one live match: joins tournament name + both player names + series info', () => {
    const { tournament, entry1, entry2 } = setupTournamentAndPairing();
    tournament.name = 'First Tournament';
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    const matches = TournamentMatchHandler.listLiveMatches(io);
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({
      tournamentId: 't1',
      tournamentName: 'First Tournament',
      pairingId: 'p1',
      player1: { userId: entry1.userId, displayName: entry1.displayName },
      player2: { userId: entry2.userId, displayName: entry2.displayName },
      series: { seriesMode: 'single', gameIndex: 0 },
      spectatorCount: 0,
    });
    expect(typeof matches[0].startedAt).toBe('number');
  });

  test('several matches across different tournaments: all present, newest-started first', () => {
    const { tournament, pairing } = setupTournamentAndPairing();
    const { tournament2, pairing2 } = setupSecondTournamentAndPairing();
    mockMultiTournament([{ tournament, pairing }, { tournament: tournament2, pairing: pairing2 }]);
    const io = makeIo();

    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    jest.advanceTimersByTime(1000); // ensure a distinct, later startedAt for p2
    TournamentMatchHandler.startMatch(io, 't2', 'p2');

    const matches = TournamentMatchHandler.listLiveMatches(io);
    expect(matches.map((m) => m.pairingId)).toEqual(['p2', 'p1']); // newest first
    expect(matches.map((m) => m.tournamentId).sort()).toEqual(['t1', 't2']);
  });

  test('a match ending mid-list is removed from subsequent queries', () => {
    const { tournament, pairing } = setupTournamentAndPairing();
    const { tournament2, pairing2 } = setupSecondTournamentAndPairing();
    mockMultiTournament([{ tournament, pairing }, { tournament: tournament2, pairing: pairing2 }]);
    const io = makeIo();

    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    TournamentMatchHandler.startMatch(io, 't2', 'p2');
    expect(TournamentMatchHandler.listLiveMatches(io)).toHaveLength(2);

    const p1socket = makeSocket(io, 'u1', 'Player One');
    TournamentMatchHandler.register(io, p1socket);
    fire(p1socket, 'tmatch:resign', { tournamentId: 't1', pairingId: 'p1' });

    const matches = TournamentMatchHandler.listLiveMatches(io);
    expect(matches).toHaveLength(1);
    expect(matches[0].pairingId).toBe('p2');
  });

  test('spectatorCount reflects _getSpectators (a joined non-player socket counts, players do not)', () => {
    setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    const spectatorSocket = makeSocket(io, 'u-spectator', 'Onlooker');
    spectatorSocket.join(TournamentMatchHandler.matchRoom('p1'));

    const matches = TournamentMatchHandler.listLiveMatches(io);
    expect(matches[0].spectatorCount).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// broadcastLiveMatchesUpdate throttle + diff (TODO.md #87)
// ---------------------------------------------------------------------------

describe('TournamentMatchHandler — broadcastLiveMatchesUpdate throttle + diff (TODO.md #87)', () => {
  const LIVE_MATCHES_ROOM = 'live-matches-lobby';

  // Earlier tests elsewhere in this file call startMatch() (which schedules
  // broadcastLiveMatchesUpdate's setImmediate) without ever flushing it —
  // they don't care about the live-matches broadcast. Fake timers aren't
  // reset between tests, so a stale pending immediate (bound to a PREVIOUS
  // test's `io`) can still be sitting in the queue when this block starts.
  // Drain it before every test here so `_liveMatchesUpdateTimer`'s guard
  // starts clear, or the first startMatch()/forceCancelMatch() call in a
  // test would silently no-op against that stale scheduling instead of
  // queuing its own.
  beforeEach(() => {
    jest.advanceTimersByTime(0);
  });

  function makeEntry(n) {
    return { entryId: `e${n}`, userId: `u${n}`, displayName: `Player ${n}`, isGuest: false };
  }

  function liveMatchesEmits(io) {
    return (io._toEmitted[LIVE_MATCHES_ROOM] || []).filter((e) => e.event === 'live_matches:list');
  }

  /**
   * `_lastLiveMatchesBroadcast` (the skip-if-unchanged snapshot) is
   * module-level and persists across every test in this file — a fixture
   * with the same ids as the shared `setupTournamentAndPairing()` default
   * ('t1'/'p1'/'e1'/'e2') would serialize identically to whatever an
   * earlier test in the suite already broadcast (fake timers freeze
   * `Date.now()`, so even `startedAt` matches), and get silently skipped.
   * Every test below uses its own uniquely-idd tournament/pairing so it
   * can never collide with that leftover state.
   */
  function setupUniqueTournamentAndPairing(suffix) {
    const entry1 = { entryId: `e-${suffix}-1`, userId: `u-${suffix}-1`, displayName: `P1-${suffix}`, isGuest: false };
    const entry2 = { entryId: `e-${suffix}-2`, userId: `u-${suffix}-2`, displayName: `P2-${suffix}`, isGuest: false };
    const tournament = {
      tournamentId: `t-${suffix}`,
      name: `Tournament ${suffix}`,
      ruleSet: ruleSet(),
      entries: new Map([[entry1.entryId, entry1], [entry2.entryId, entry2]]),
    };
    const pairing = {
      pairingId: `p-${suffix}`, player1EntryId: entry1.entryId, player2EntryId: entry2.entryId, state: 'InProgress',
      games: [], seriesScore: null,
    };
    mockTournamentManager.getTournament.mockReturnValue(tournament);
    mockTournamentManager.getPairing.mockReturnValue(pairing);
    return { tournament, pairing, entry1, entry2 };
  }

  test('a single match-lifecycle event still flushes live_matches:list on the very next tick (no perceptible delay)', () => {
    setupUniqueTournamentAndPairing('solo');
    const io = makeIo();

    TournamentMatchHandler.startMatch(io, 't-solo', 'p-solo');

    expect(liveMatchesEmits(io)).toHaveLength(0);
    jest.advanceTimersByTime(0);
    expect(liveMatchesEmits(io)).toHaveLength(1);
    expect(liveMatchesEmits(io)[0].data.matches).toHaveLength(1);
  });

  test('forceCancelMatch looped over every live pairing of one tournament (real tournament_cancelled shape, TournamentHandler.js) collapses into a single broadcast', () => {
    const entries = [1, 2, 3, 4, 5, 6].map(makeEntry);
    const tournament = {
      tournamentId: 't1',
      name: 'Cascade Tournament',
      ruleSet: ruleSet(),
      entries: new Map(entries.map((e) => [e.entryId, e])),
    };
    const pairings = {
      pA: { pairingId: 'pA', player1EntryId: 'e1', player2EntryId: 'e2', state: 'InProgress', games: [], seriesScore: null },
      pB: { pairingId: 'pB', player1EntryId: 'e3', player2EntryId: 'e4', state: 'InProgress', games: [], seriesScore: null },
      pC: { pairingId: 'pC', player1EntryId: 'e5', player2EntryId: 'e6', state: 'InProgress', games: [], seriesScore: null },
    };
    mockTournamentManager.getTournament.mockReturnValue(tournament);
    mockTournamentManager.getPairing.mockImplementation((pairingId) => pairings[pairingId] || null);

    const io = makeIo();
    for (const pairingId of ['pA', 'pB', 'pC']) {
      TournamentMatchHandler.startMatch(io, 't1', pairingId);
      jest.advanceTimersByTime(0); // flush each start's own broadcast so it doesn't count toward the cascade below
    }
    io._toEmitted[LIVE_MATCHES_ROOM] = [];

    // Mirrors TournamentHandler.js's tournament_cancelled listener exactly:
    // loop over every live pairing of the cancelled tournament, calling
    // forceCancelMatch once per pairing, all synchronously in one tick.
    for (const pairingId of ['pA', 'pB', 'pC']) {
      TournamentMatchHandler.forceCancelMatch(io, 't1', pairingId);
    }
    jest.advanceTimersByTime(0);

    const cascadeEmits = liveMatchesEmits(io);
    expect(cascadeEmits).toHaveLength(1); // not 3
    expect(cascadeEmits[0].data.matches).toEqual([]); // all 3 pairings cancelled
  });

  test('a flush whose resulting list is unchanged from the last broadcast is skipped', () => {
    setupUniqueTournamentAndPairing('unchanged');
    const io = makeIo();

    TournamentMatchHandler.startMatch(io, 't-unchanged', 'p-unchanged');
    jest.advanceTimersByTime(0);
    expect(liveMatchesEmits(io)).toHaveLength(1);

    // Nothing about the live-matches list actually changed since the last
    // broadcast — a second, separate flush with identical underlying state
    // must not re-send it.
    TournamentMatchHandler.broadcastLiveMatchesUpdate(io);
    jest.advanceTimersByTime(0);
    expect(liveMatchesEmits(io)).toHaveLength(1);
  });

  test('a flush whose resulting list genuinely changed is sent again', () => {
    const { tournament: tournament1, pairing: pairing1 } = setupUniqueTournamentAndPairing('changedA');
    const entry3 = { entryId: 'e-changedB-1', userId: 'u-changedB-1', displayName: 'P1-changedB', isGuest: false };
    const entry4 = { entryId: 'e-changedB-2', userId: 'u-changedB-2', displayName: 'P2-changedB', isGuest: false };
    const tournament2 = {
      tournamentId: 't-changedB',
      name: 'Tournament changedB',
      ruleSet: ruleSet(),
      entries: new Map([[entry3.entryId, entry3], [entry4.entryId, entry4]]),
    };
    const pairing2 = {
      pairingId: 'p-changedB', player1EntryId: entry3.entryId, player2EntryId: entry4.entryId, state: 'InProgress',
      games: [], seriesScore: null,
    };
    mockTournamentManager.getTournament.mockImplementation(
      (tournamentId) => (tournamentId === 't-changedB' ? tournament2 : tournament1)
    );
    mockTournamentManager.getPairing.mockImplementation(
      (pairingId) => (pairingId === 'p-changedB' ? pairing2 : pairing1)
    );

    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't-changedA', 'p-changedA');
    jest.advanceTimersByTime(0);
    expect(liveMatchesEmits(io)).toHaveLength(1);

    TournamentMatchHandler.startMatch(io, 't-changedB', 'p-changedB');
    jest.advanceTimersByTime(0);
    expect(liveMatchesEmits(io)).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// Renju Taraguchi-10 / Yamaguchi opening over tmatch:swap2_* (#427)
// ---------------------------------------------------------------------------

describe('TournamentMatchHandler — Renju opening (#427)', () => {
  function setupRenju(openingRule) {
    const ctx = setupTournamentAndPairing({ boardSize: 15 });
    ctx.tournament.ruleSet = ruleSet({ boardSize: 15, winningRule: 'renju', openingRule });
    const timer = fakeTimer();
    tournamentState.tournamentTimerMap.set('p1', timer);
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const s1 = makeSocket(io, 'u1', 'Player One');
    const s2 = makeSocket(io, 'u2', 'Player Two');
    TournamentMatchHandler.register(io, s1);
    TournamentMatchHandler.register(io, s2);
    return { ...ctx, io, timer, s1, s2, match: tournamentState.tournamentGameMap.get('p1') };
  }

  test('engine starts the opening with colours unassigned; swap moves the clock to the new mover', () => {
    const { match, timer, s1, s2 } = setupRenju('taraguchi10');
    expect(match.engine.openingRule).toBe('taraguchi10');
    expect(match.engine.players.map((p) => p.color)).toEqual([null, null]);
    fire(s1, 'tmatch:swap2_place', { tournamentId: 't1', pairingId: 'p1', x: 7, y: 7 });
    expect(timer.switchTurn).toHaveBeenLastCalledWith('white');
    fire(s2, 'tmatch:swap2_choice', { tournamentId: 't1', pairingId: 'p1', choice: 'swap' });
    expect(match.engine.currentTurn).toBe('u1');
    expect(timer.switchTurn).toHaveBeenLastCalledWith('black');
  });

  test('Yamaguchi declare passes payload.n through', () => {
    const { match, s1 } = setupRenju('yamaguchi');
    for (const [x, y] of [[7, 7], [7, 6], [7, 5]]) fire(s1, 'tmatch:swap2_place', { tournamentId: 't1', pairingId: 'p1', x, y });
    fire(s1, 'tmatch:swap2_choice', { tournamentId: 't1', pairingId: 'p1', choice: 'declare', n: 4 });
    expect(match.engine.offerN).toBe(4);
  });

  test('per_move: each Yamaguchi opening stone refreshes the mover\'s window (#427)', () => {
    const { timer, s1, io } = setupRenju('yamaguchi');
    timer.refreshPerMove = jest.fn(() => true);
    for (const [x, y] of [[7, 7], [7, 6], [7, 5]]) fire(s1, 'tmatch:swap2_place', { tournamentId: 't1', pairingId: 'p1', x, y });
    expect(timer.refreshPerMove.mock.calls).toEqual([['black'], ['black'], ['black']]);
    expect(io._toEmitted['tournament-match:p1'].filter((e) => e.event === 'tmatch:timer_sync')).toHaveLength(3);
  });

  test('#430: resign mid-opening saves provisional colours and a colour winner, not a raw id', () => {
    const { s1, s2 } = setupRenju('taraguchi10');
    const P = { tournamentId: 't1', pairingId: 'p1' };
    fire(s1, 'tmatch:swap2_place', { ...P, x: 7, y: 7 });
    fire(s2, 'tmatch:swap2_choice', { ...P, choice: 'swap' }); // u2 takes over Black
    fire(s1, 'tmatch:resign', P);
    const game = database.getTournamentGames('t1').pop();
    expect(game.black_player_name).toBe('Player Two');
    expect(game.white_player_name).toBe('Player One');
    expect(game.winner).toBe('BLACK');
  });

  test('B428: tmatch:swap2_state carries players, with colours once the opening ends', () => {
    const { io, s1, s2 } = setupRenju('yamaguchi');
    const P = { tournamentId: 't1', pairingId: 'p1' };
    for (const [x, y] of [[7, 7], [7, 6], [7, 5]]) fire(s1, 'tmatch:swap2_place', { ...P, x, y });
    fire(s1, 'tmatch:swap2_choice', { ...P, choice: 'declare', n: 1 });
    fire(s2, 'tmatch:swap2_choice', { ...P, choice: 'stay' });
    fire(s2, 'tmatch:swap2_place', { ...P, x: 0, y: 0 });
    fire(s1, 'tmatch:swap2_place', { ...P, x: 3, y: 3 });
    fire(s2, 'tmatch:swap2_place', { ...P, x: 3, y: 3 });
    const last = io._toEmitted['tournament-match:p1'].filter((e) => e.event === 'tmatch:swap2_state').pop().data;
    expect(last.openingPhase).toBe('play');
    expect(last.players).toEqual([
      { userId: 'u1', displayName: 'Player One', color: 'BLACK', avatarUrl: null },
      { userId: 'u2', displayName: 'Player Two', color: 'WHITE', avatarUrl: null },
    ]);
  });
});

// ---------------------------------------------------------------------------
// #473 — match players and series scores carry the same avatarUrl as the room
// ---------------------------------------------------------------------------

describe('TournamentMatchHandler — avatars (#473)', () => {
  const U1_URL = '/api/profile/avatar/u1.webp?v=7';

  beforeAll(() => {
    const ins = database.db.prepare(
      "INSERT OR REPLACE INTO users (id, username, password_hash, display_name, created_at, avatar_v) VALUES (?, ?, 'x', ?, ?, ?)");
    ins.run('u1', 'p1user', 'Player One', Date.now(), 7); // uploaded photo
    ins.run('u2', 'p2user', 'Player Two', Date.now(), null); // no photo
  });
  afterAll(() => { database.db.prepare("DELETE FROM users WHERE id IN ('u1', 'u2')").run(); });

  const avatars = (players) => players.map((p) => [p.userId, p.avatarUrl]);

  test('startMatch tmatch:init players carry avatarUrl (null without a photo)', () => {
    setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const init = io._toEmitted['tournament-match:p1'].find((e) => e.event === 'tmatch:init').data;
    expect(avatars(init.players)).toEqual([['u1', U1_URL], ['u2', null]]);
  });

  test('tmatch:subscribe and resyncOnConnect send the same avatarUrl', () => {
    setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const spectator = makeSocket(io, 'viewer', 'Viewer');
    TournamentMatchHandler.register(io, spectator);
    fire(spectator, 'tmatch:subscribe', { tournamentId: 't1', pairingId: 'p1' });
    expect(avatars(sockEmit(spectator, 'tmatch:init').data.players)).toEqual([['u1', U1_URL], ['u2', null]]);

    const p1socket = makeSocket(io, 'u1', 'Player One');
    TournamentMatchHandler.resyncOnConnect(io, p1socket);
    expect(avatars(sockEmit(p1socket, 'tmatch:init').data.players)).toEqual([['u1', U1_URL], ['u2', null]]);
  });

  test('a guest player gets no avatar lookup (null), even with a userId', () => {
    const { entry1 } = setupTournamentAndPairing();
    entry1.isGuest = true;
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const init = io._toEmitted['tournament-match:p1'].find((e) => e.event === 'tmatch:init').data;
    expect(init.players[0].avatarUrl).toBeNull();
  });

  test('series scores carry avatarUrl, and the colour-flipped game keeps them on the right player', () => {
    const { tournament, pairing, entry1, entry2 } = setupTournamentAndPairing();
    tournament.ruleSet = ruleSet({ seriesMode: 'fixedCount', seriesGameCount: 3 });
    pairing.games = [{ index: 0, winnerEntryId: entry1.entryId }];
    pairing.seriesScore = { [entry1.entryId]: 1, [entry2.entryId]: 0 };
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const init = io._toEmitted['tournament-match:p1'].find((e) => e.event === 'tmatch:init').data;
    expect(init.series.scores).toEqual([
      { displayName: 'Player One', score: 1, avatarUrl: U1_URL },
      { displayName: 'Player Two', score: 0, avatarUrl: null },
    ]);
    expect(avatars(init.players)).toEqual([['u2', null], ['u1', U1_URL]]); // game 2: seats flipped
  });

  test('tmatch:swap2_state players keep avatarUrl (the page replaces its players with these)', () => {
    const ctx = setupTournamentAndPairing({ boardSize: 15 });
    ctx.tournament.ruleSet = ruleSet({ boardSize: 15, winningRule: 'renju', openingRule: 'taraguchi10' });
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const s1 = makeSocket(io, 'u1', 'Player One');
    TournamentMatchHandler.register(io, s1);
    fire(s1, 'tmatch:swap2_place', { tournamentId: 't1', pairingId: 'p1', x: 7, y: 7 });
    const st = io._toEmitted['tournament-match:p1'].filter((e) => e.event === 'tmatch:swap2_state').pop().data;
    expect(avatars(st.players)).toEqual([['u1', U1_URL], ['u2', null]]);
  });
});

// ---------------------------------------------------------------------------
// #560 — room-style move path: tmatch:move2 [x,y,moveId,pairingId] + ack, tmatch:moved2 positional frame
// ---------------------------------------------------------------------------
describe('TournamentMatchHandler — tmatch:move2 / tmatch:moved2 (#560)', () => {
  function boot() {
    const { entry1, entry2 } = setupTournamentAndPairing();
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const p1 = makeSocket(io, entry1.userId, 'Player One');
    const p2 = makeSocket(io, entry2.userId, 'Player Two');
    TournamentMatchHandler.register(io, p1);
    TournamentMatchHandler.register(io, p2);
    const move2 = (socket, x, y, moveId, pairingId = 'p1') => {
      const ack = jest.fn();
      socket._handlers['tmatch:move2']([x, y, moveId, pairingId], ack);
      return ack;
    };
    const moved2 = () => io._toEmitted['tournament-match:p1'].filter((e) => e.event === 'tmatch:moved2');
    return { io, p1, p2, entry1, move2, moved2 };
  }

  test('accepted move: one positional broadcast (no ids), ack {ok, moveCount}, no tournamentId/pairingId on the wire', () => {
    const { p1, move2, moved2 } = boot();
    const ack = move2(p1, 3, 4, 'm1');
    expect(ack).toHaveBeenCalledWith({ ok: true, moveCount: 1 });
    const frames = moved2();
    expect(frames).toHaveLength(1);
    const [x, y, moveCount, flags] = frames[0].data;
    expect([x, y, moveCount]).toEqual([3, 4, 1]);
    expect(flags & 1).toBe(0); // black moved
    expect(JSON.stringify(frames[0].data)).not.toMatch(/t1|p1/);
  });

  test('a retried moveId replays to the retrying socket only and does not move twice', () => {
    const { p1, move2, moved2 } = boot();
    move2(p1, 3, 4, 'm1');
    const ack = move2(p1, 3, 4, 'm1');
    expect(ack).toHaveBeenCalledWith({ ok: true, moveCount: 1, duplicate: true });
    expect(moved2()).toHaveLength(1); // room broadcast unchanged
    expect(p1._emitted.filter((e) => e.event === 'tmatch:moved2')).toHaveLength(1); // the replay
    expect(tournamentState.tournamentGameMap.get('p1').engine.moveCount).toBe(1);
  });

  test('engine rejection travels back on the ack, not as a second tmatch:error', () => {
    const { p2, move2, moved2 } = boot();
    const ack = move2(p2, 0, 0, 'm1'); // black moves first
    expect(ack).toHaveBeenCalledWith({ error: expect.any(String), code: 'NOT_YOUR_TURN' });
    expect(sockEmit(p2, 'tmatch:error')).toBeUndefined();
    expect(moved2()).toHaveLength(0);
  });

  test('a non-participant or unknown pairing gets NO_ACTIVE_MATCH on the ack', () => {
    const { io, move2, p1 } = boot();
    const outsider = makeSocket(io, 'spectator1', 'Spectator');
    TournamentMatchHandler.register(io, outsider);
    expect(move2(outsider, 0, 0, 'm1')).toHaveBeenCalledWith(expect.objectContaining({ code: 'NO_ACTIVE_MATCH' }));
    expect(move2(p1, 0, 0, 'm2', 'nope')).toHaveBeenCalledWith(expect.objectContaining({ code: 'NO_ACTIVE_MATCH' }));
  });

  test('a malformed frame is refused, not thrown', () => {
    const { p1 } = boot();
    const ack = jest.fn();
    expect(() => p1._handlers['tmatch:move2']('garbage', ack)).not.toThrow();
    expect(ack).toHaveBeenCalledWith(expect.objectContaining({ code: 'NO_ACTIVE_MATCH' }));
  });

  test('a positional move without an ack still plays and broadcasts moved2', () => {
    const { p1, moved2 } = boot();
    fire(p1, 'tmatch:move2', [1, 1, null, 'p1']);
    expect(moved2()).toHaveLength(1);
  });

  test('a winning move broadcasts the gameOver frame (with result) before tmatch:ended', () => {
    const { io, p1, p2, move2 } = boot();
    for (let i = 0; i < 4; i++) { move2(p1, i, 0, `a${i}`); move2(p2, i, 1, `b${i}`); }
    move2(p1, 4, 0, 'a4');
    const events = io._toEmitted['tournament-match:p1'].map((e) => e.event);
    const last = io._toEmitted['tournament-match:p1'].filter((e) => e.event === 'tmatch:moved2').pop();
    expect(last.data[3] & 2).toBe(2); // OVER flag
    expect(last.data[7].winner).toBeDefined();
    expect(events.indexOf('tmatch:ended')).toBeGreaterThan(events.lastIndexOf('tmatch:moved2'));
  });
});

// #565 — clock slots follow stone colour (page + moved-codec read them that way), not player1/player2 seats.
describe('TournamentMatchHandler — clock slots follow stone colour (#565)', () => {
  const TimerManager = require('../managers/TimerManager');
  // Built exactly as PairingLifecycle.markReady does: seats, before any engine exists.
  const realTimer = (entry1, entry2) => new TimerManager({
    roomId: 'p1', mode: 'per_game', seconds: 300, blackPlayerId: entry1.entryId, whitePlayerId: entry2.entryId,
  });

  test('odd game: player2 holds BLACK, so black clock = player2 and player2 moves first on it', () => {
    const { pairing, entry1, entry2 } = setupTournamentAndPairing();
    pairing.games = [{ index: 0, winnerEntryId: entry1.entryId, endedAt: new Date().toISOString() }];
    const timer = realTimer(entry1, entry2);
    tournamentState.tournamentTimerMap.set('p1', timer);
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');

    expect(timer.blackPlayerId).toBe(entry2.entryId);
    expect(timer.whitePlayerId).toBe(entry1.entryId);
    expect(timer.getSync().activeColor).toBe('black'); // the first mover's clock runs, not player1's

    const p2 = makeSocket(io, entry2.userId, 'Player Two');
    TournamentMatchHandler.register(io, p2);
    fire(p2, 'tmatch:move2', [3, 3, null, 'p1']);
    expect(timer.getSync().activeColor).toBe('white'); // player1 (WHITE) is now on the clock

    // timeout of the white slot loses player1, not player2
    expect(timer.whitePlayerId).toBe(entry1.entryId);
  });

  test('even game keeps the old mapping (player1 = black slot)', () => {
    const { entry1, entry2 } = setupTournamentAndPairing();
    const timer = realTimer(entry1, entry2);
    tournamentState.tournamentTimerMap.set('p1', timer);
    TournamentMatchHandler.startMatch(makeIo(), 't1', 'p1');
    expect(timer.blackPlayerId).toBe(entry1.entryId);
    expect(timer.getSync().activeColor).toBe('black');
  });

  test('Swap2: slots are first/second-mover placeholders until colours resolve, then remapped in place', () => {
    const { pairing, entry1, entry2 } = setupTournamentAndPairing({ ruleSwap2: true });
    pairing.games = [{ index: 0, winnerEntryId: entry1.entryId, endedAt: new Date().toISOString() }];
    const timer = realTimer(entry1, entry2);
    tournamentState.tournamentTimerMap.set('p1', timer);
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    // game 2: player2 opens, so 'black' placeholder = player2
    expect(timer.blackPlayerId).toBe(entry2.entryId);

    const match = tournamentState.tournamentGameMap.get('p1');
    const engine = match.engine;
    const first = engine.firstPlayerId;
    const firstSock = makeSocket(io, first, 'First');
    TournamentMatchHandler.register(io, firstSock);
    fire(firstSock, 'tmatch:swap2_place', { tournamentId: 't1', pairingId: 'p1', x: 3, y: 3 });
    fire(firstSock, 'tmatch:swap2_place', { tournamentId: 't1', pairingId: 'p1', x: 4, y: 3 });
    fire(firstSock, 'tmatch:swap2_place', { tournamentId: 't1', pairingId: 'p1', x: 5, y: 3 });
    // second player keeps colours as-is: picks WHITE side → they become WHITE, first becomes BLACK
    const second = engine.secondPlayerId;
    const secondSock = makeSocket(io, second, 'Second');
    TournamentMatchHandler.register(io, secondSock);
    fire(secondSock, 'tmatch:swap2_choice', { tournamentId: 't1', pairingId: 'p1', choice: 'white' });

    expect(engine.colorsAssigned).toBe(true);
    const blackUser = engine.players.find((p) => p.color === 'BLACK').userId;
    const blackEntry = match.entryByUserId.get(blackUser);
    expect(timer.blackPlayerId).toBe(blackEntry);
    expect(timer.getSync().activeColor).toBe('white'); // WHITE moves first after Swap2
  });

  test('Renju opening that ends on swap2_place (picked 5th) remaps the clock and syncs it', () => {
    const { entry1, entry2 } = setupTournamentAndPairing({ boardSize: 15 });
    const ctx = tournamentState;
    const timer = realTimer(entry1, entry2);
    const spy = jest.spyOn(timer, 'remapForSwap2');
    ctx.tournamentTimerMap.set('p1', timer);
    require('../managers/tournament/TournamentManager').getTournament('t1').ruleSet =
      Object.assign({}, require('../managers/tournament/TournamentManager').getTournament('t1').ruleSet,
        { boardSize: 15, winningRule: 'renju', openingRule: 'yamaguchi', ruleSwap2: false });
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const s1 = makeSocket(io, 'u1', 'Player One');
    const s2 = makeSocket(io, 'u2', 'Player Two');
    TournamentMatchHandler.register(io, s1);
    TournamentMatchHandler.register(io, s2);
    const P = { tournamentId: 't1', pairingId: 'p1' };
    for (const [x, y] of [[7, 7], [7, 6], [7, 5]]) fire(s1, 'tmatch:swap2_place', { ...P, x, y });
    fire(s1, 'tmatch:swap2_choice', { ...P, choice: 'declare', n: 1 });
    fire(s2, 'tmatch:swap2_choice', { ...P, choice: 'stay' });
    fire(s2, 'tmatch:swap2_place', { ...P, x: 0, y: 0 });
    fire(s1, 'tmatch:swap2_place', { ...P, x: 3, y: 3 });
    spy.mockClear();
    io._toEmitted['tournament-match:p1'].length = 0;
    fire(s2, 'tmatch:swap2_place', { ...P, x: 3, y: 3 });
    const engine = tournamentState.tournamentGameMap.get('p1').engine;
    expect(engine.colorsAssigned).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);
    const black = engine.players.find((p) => p.color === 'BLACK').userId;
    expect(timer.blackPlayerId).toBe(black === 'u1' ? entry1.entryId : entry2.entryId);
    expect(io._toEmitted['tournament-match:p1'].some((e) => e.event === 'tmatch:timer_sync')).toBe(true);
  });
});

// #566 — disconnect grace: the clock pauses while a seated player has no socket (room parity, #494 budget).
describe('TournamentMatchHandler — disconnect grace (#566)', () => {
  const TimerManager = require('../managers/TimerManager');
  const ROOM = 'tournament-match:p1';
  const GRACE = config.DISCONNECT_GRACE_MS;

  function setup() {
    const ctx = setupTournamentAndPairing();
    const timer = new TimerManager({
      roomId: 'p1', mode: 'per_game', seconds: 300, blackPlayerId: ctx.entry1.entryId, whitePlayerId: ctx.entry2.entryId,
    });
    timer.start(); // PairingLifecycle.markReady starts it before startMatch
    tournamentState.tournamentTimerMap.set('p1', timer);
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const s1 = makeSocket(io, 'u1', 'Player One');
    const s2 = makeSocket(io, 'u2', 'Player Two');
    TournamentMatchHandler.register(io, s1);
    TournamentMatchHandler.register(io, s2);
    return { ...ctx, timer, io, s1, s2 };
  }
  const emitted = (io, event) => (io._toEmitted[ROOM] || []).filter((e) => e.event === event);
  afterEach(() => { for (const t of tournamentState.tournamentTimerMap.values()) t.destroy(); });

  test('last socket of a seated player drops: clock stops, tmatch:interrupted carries the paused clock', () => {
    const { io, s1, timer } = setup();
    fire(s1, 'disconnect');
    expect(timer.getSync().running).toBe(false);
    const [ev] = emitted(io, 'tmatch:interrupted');
    expect(ev.data).toMatchObject({ pairingId: 'p1', playerId: 'u1', playerName: 'Player One', secondsLeft: GRACE / 1000 });
    expect(ev.data.timerSync).toMatchObject({ running: false, deadline: null });
    // Slots stay colour-keyed (#565): pausing does not relabel them.
    expect(timer.blackPlayerId).toBe('e1');
  });

  test('another socket of the same player still open: no pause', () => {
    const { io, s1, timer } = setup();
    mockFindSocketsByUserId.mockReturnValueOnce([{ id: 'other-tab' }]);
    fire(s1, 'disconnect');
    expect(timer.getSync().running).toBe(true);
    expect(emitted(io, 'tmatch:interrupted')).toHaveLength(0);
  });

  test('a spectator dropping changes nothing', () => {
    const { io, timer } = setup();
    const spec = makeSocket(io, 'u9', 'Watcher');
    TournamentMatchHandler.register(io, spec);
    fire(spec, 'disconnect');
    expect(timer.getSync().running).toBe(true);
    expect(emitted(io, 'tmatch:interrupted')).toHaveLength(0);
  });

  test('return resumes the clock and charges the budget; the next drop gets only what is left', () => {
    const { io, s1, timer } = setup();
    fire(s1, 'disconnect');
    jest.advanceTimersByTime(20_000);
    expect(timer.getTimers().black).toBe(300); // paused: no ticks while away

    const back = makeSocket(io, 'u1', 'Player One', { tmatchPairingId: 'p1' });
    TournamentMatchHandler.resyncOnConnect(io, back);
    expect(timer.getSync().running).toBe(true);
    expect(back._toEmitted[ROOM]).toContainEqual(expect.objectContaining({
      event: 'tmatch:resumed', data: expect.objectContaining({ playerId: 'u1', stillAway: [] }),
    }));
    const init = sockEmit(back, 'tmatch:init');
    expect(init.data.timerSync.running).toBe(true); // resumed BEFORE the init went out
    expect(init.data.disconnected).toEqual([]);
    const engine = tournamentState.tournamentGameMap.get('p1').engine;
    expect(engine.absence.left.u1).toBe(GRACE - 20_000);

    TournamentMatchHandler.register(io, back);
    fire(back, 'disconnect');
    expect(emitted(io, 'tmatch:interrupted')[1].data.secondsLeft).toBe((GRACE - 20_000) / 1000);
  });

  test('budget out: the disconnected player loses the game through _endMatch', () => {
    const { io, s1 } = setup();
    fire(s1, 'disconnect');
    jest.advanceTimersByTime(GRACE);
    expect(mockTournamentManager.recordPairingResult).toHaveBeenCalledWith('t1', 'p1', 'e2');
    const [ended] = emitted(io, 'tmatch:ended');
    expect(ended.data.result).toEqual({ winner: 'u2', reason: 'timeout' });
    expect(tournamentState.tournamentGameMap.has('p1')).toBe(false);
    expect(tournamentState.tournamentGraceTimers.size).toBe(0);
  });

  test('both offline: the first to return does not restart the clock; the second does', () => {
    const { io, s1, s2, timer } = setup();
    fire(s1, 'disconnect');
    fire(s2, 'disconnect');
    const b1 = makeSocket(io, 'u1', 'Player One', { tmatchPairingId: 'p1' });
    TournamentMatchHandler.resyncOnConnect(io, b1);
    expect(timer.getSync().running).toBe(false);
    expect(b1._toEmitted[ROOM][0].data.stillAway).toEqual(['u2']);
    expect(sockEmit(b1, 'tmatch:init').data.disconnected).toEqual([
      expect.objectContaining({ playerId: 'u2', playerName: 'Player Two' }),
    ]);
    const b2 = makeSocket(io, 'u2', 'Player Two', { tmatchPairingId: 'p1' });
    TournamentMatchHandler.resyncOnConnect(io, b2);
    expect(timer.getSync().running).toBe(true);
  });

  test('a spectator subscribing during the pause sees who is away', () => {
    const { io, s1 } = setup();
    fire(s1, 'disconnect');
    jest.advanceTimersByTime(5_000);
    const spec = makeSocket(io, 'u9', 'Watcher');
    TournamentMatchHandler.register(io, spec);
    fire(spec, 'tmatch:subscribe', { tournamentId: 't1', pairingId: 'p1' });
    expect(sockEmit(spec, 'tmatch:init').data.disconnected).toEqual([
      { playerId: 'u1', playerName: 'Player One', secondsLeft: GRACE / 1000 - 5 },
    ]);
  });

  test('a grace left over from game 1 cannot end game 2 of the series', () => {
    const { io, s1, s2, pairing } = setup();
    fire(s1, 'disconnect');
    mockTournamentManager.recordPairingResult.mockReturnValueOnce({ seriesComplete: false });
    fire(s2, 'tmatch:resign', { tournamentId: 't1', pairingId: 'p1' }); // u2 resigns while u1 is away
    expect(tournamentState.tournamentGraceTimers.size).toBe(0);
    pairing.games = [{ index: 0, winnerEntryId: 'e1', endedAt: new Date().toISOString() }];
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    jest.advanceTimersByTime(GRACE + 1_000);
    expect(tournamentState.tournamentGameMap.get('p1').engine.status).toBe('ongoing');
    expect(emitted(io, 'tmatch:ended')).toHaveLength(1);
  });

  test('a stale timeout whose game was replaced is ignored even if its entry survived', () => {
    const { io, s1, pairing } = setup();
    fire(s1, 'disconnect');
    // Replace the game behind the handler's back (no _endMatch): the old engine's grace must not touch the new one.
    const stale = [...tournamentState.tournamentGraceTimers.values()][0];
    tournamentState.tournamentGameMap.delete('p1');
    pairing.games = [{ index: 0, winnerEntryId: 'e1', endedAt: new Date().toISOString() }];
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    expect(tournamentState.tournamentGraceTimers.get('p1:u1')).toBe(stale);
    jest.advanceTimersByTime(GRACE);
    expect(tournamentState.tournamentGameMap.get('p1').engine.status).toBe('ongoing');
    expect(emitted(io, 'tmatch:ended')).toHaveLength(0);
  });

  test('a user in two live matches: grace is per pairing, and returning on one match page resumes only that pairing (#567)', () => {
    const ctx = setup();
    const t2 = new TimerManager({ roomId: 'p2', mode: 'per_game', seconds: 300, blackPlayerId: 'e1', whitePlayerId: 'e3' });
    t2.start();
    tournamentState.tournamentTimerMap.set('p2', t2);
    const entry3 = { entryId: 'e3', userId: 'u3', displayName: 'Player Three', isGuest: false };
    ctx.tournament.entries.set('e3', entry3);
    const p2 = { pairingId: 'p2', player1EntryId: 'e1', player2EntryId: 'e3', state: 'InProgress', games: [], seriesScore: null };
    mockTournamentManager.getPairing.mockImplementation((id) => (id === 'p2' ? p2 : ctx.pairing));
    TournamentMatchHandler.startMatch(ctx.io, 't1', 'p2');

    fire(ctx.s1, 'disconnect');
    expect([...tournamentState.tournamentGraceTimers.keys()].sort()).toEqual(['p1:u1', 'p2:u1']);
    expect(ctx.timer.getSync().running).toBe(false);
    expect(t2.getSync().running).toBe(false);

    // Match page for p1 resumes only p1; p2 stays paused until its own match page connects.
    TournamentMatchHandler.resyncOnConnect(ctx.io, makeSocket(ctx.io, 'u1', 'Player One', { tmatchPairingId: 'p1' }));
    expect(ctx.timer.getSync().running).toBe(true);
    expect(t2.getSync().running).toBe(false);
    expect([...tournamentState.tournamentGraceTimers.keys()]).toEqual(['p2:u1']);

    TournamentMatchHandler.resyncOnConnect(ctx.io, makeSocket(ctx.io, 'u1', 'Player One', { tmatchPairingId: 'p2' }));
    expect(t2.getSync().running).toBe(true);
    expect(tournamentState.tournamentGraceTimers.size).toBe(0);
  });

  // #567: room #422 parity — only tournament-match.html for that pairing resumes the clock.
  test.each([
    ['home / tournament list (no tmatchPairingId)', { roomPage: false }],
    ['room page (no tmatchPairingId)', { roomPage: true, roomId: 'r1' }],
    ['another tournament pairing', { roomPage: false, tmatchPairingId: 'other-pairing' }],
    ['empty auth', {}],
  ])('non-match-page socket (%s) joins the room but leaves the clock stopped and keeps grace running (#567)', (_label, auth) => {
    const { io, s1, timer } = setup();
    fire(s1, 'disconnect');
    jest.advanceTimersByTime(15_000);

    const other = makeSocket(io, 'u1', 'Player One', auth);
    TournamentMatchHandler.register(io, other);
    TournamentMatchHandler.resyncOnConnect(io, other);

    expect(other.rooms.has(ROOM)).toBe(true); // Trap: resyncOnConnect still joins the match room
    expect(timer.getSync().running).toBe(false);
    expect(other._toEmitted[ROOM]).toBeUndefined();
    const init = sockEmit(other, 'tmatch:init');
    expect(init.data.timerSync.running).toBe(false);
    expect(init.data.disconnected).toEqual([
      { playerId: 'u1', playerName: 'Player One', secondsLeft: GRACE / 1000 - 15 },
    ]);

    // Closing that non-match tab does NOT restart the grace window — it still expires at GRACE total.
    fire(other, 'disconnect');
    jest.advanceTimersByTime(GRACE - 15_000);
    expect(mockTournamentManager.recordPairingResult).toHaveBeenCalledWith('t1', 'p1', 'e2');
  });

  test('tmatch:subscribe resumes grace when handshake had no tmatchPairingId, and is idempotent after resyncOnConnect (#567)', () => {
    const { io, s1, timer } = setup();
    fire(s1, 'disconnect');
    jest.advanceTimersByTime(10_000);

    // Cached client without auth.tmatchPairingId: resyncOnConnect leaves grace running, tmatch:subscribe resumes it.
    const cached = makeSocket(io, 'u1', 'Player One', {});
    TournamentMatchHandler.register(io, cached);
    TournamentMatchHandler.resyncOnConnect(io, cached);
    expect(timer.getSync().running).toBe(false);

    fire(cached, 'tmatch:subscribe', { tournamentId: 't1', pairingId: 'p1' });
    expect(timer.getSync().running).toBe(true);
    expect(cached._toEmitted[ROOM]).toHaveLength(1);
    expect(cached._toEmitted[ROOM][0]).toMatchObject({
      event: 'tmatch:resumed', data: expect.objectContaining({ playerId: 'u1', stillAway: [] }),
    });
    const inits = cached._emitted.filter((e) => e.event === 'tmatch:init');
    expect(inits[inits.length - 1].data.timerSync.running).toBe(true);
    expect(inits[inits.length - 1].data.disconnected).toEqual([]);

    // Re-subscribing is a no-op (no duplicate tmatch:resumed).
    fire(cached, 'tmatch:subscribe', { tournamentId: 't1', pairingId: 'p1' });
    expect(cached._toEmitted[ROOM]).toHaveLength(1);
  });

  // F572: presence at a match = a socket on THIS match page, not any socket of the user.
  describe('F572 attachment', () => {
    const page = (io, auth) => {
      const s = makeSocket(io, 'u1', 'Player One', auth);
      TournamentMatchHandler.register(io, s);
      return s;
    };
    test.each([
      ['home / lobby page', { roomPage: false }, false],
      ['room page', { roomPage: true, roomId: 'r1' }, false],
      ['another match page', { roomPage: false, tmatchPairingId: 'p9' }, false],
      ['this match page', { roomPage: false, tmatchPairingId: 'p1' }, true],
      ['old client that cannot say where it is', {}, true],
    ])('match socket drops while the other live socket is: %s', (_c, auth, running) => {
      const { io, timer } = setup();
      const s = page(io, { roomPage: false, tmatchPairingId: 'p1' });
      mockFindSocketsByUserId.mockReturnValueOnce([page(io, auth)]);
      fire(s, 'disconnect');
      expect(timer.getSync().running).toBe(running);
      expect(emitted(io, 'tmatch:interrupted')).toHaveLength(running ? 0 : 1);
    });

    test('unsubscribe = same grace as a drop, its later drop does not restart it, subscribe resumes', () => {
      const { io, timer } = setup();
      const s = page(io, { roomPage: false });
      fire(s, 'tmatch:subscribe', { tournamentId: 't1', pairingId: 'p1' });
      fire(s, 'tmatch:unsubscribe', { pairingId: 'p1' });
      expect(s.rooms.has(ROOM)).toBe(false);
      expect(timer.getSync().running).toBe(false);
      expect(emitted(io, 'tmatch:interrupted').map((e) => e.data.secondsLeft)).toEqual([GRACE / 1000]);
      jest.advanceTimersByTime(20_000);
      fire(s, 'tmatch:unsubscribe', { pairingId: 'p1' }); // repeat: nothing
      expect(emitted(io, 'tmatch:interrupted')).toHaveLength(1);

      fire(s, 'tmatch:subscribe', { tournamentId: 't1', pairingId: 'p1' });
      expect(timer.getSync().running).toBe(true);
      expect(tournamentState.tournamentGameMap.get('p1').engine.absence.left.u1).toBe(GRACE - 20_000);

      fire(s, 'tmatch:unsubscribe', { pairingId: 'p1' });
      fire(s, 'disconnect');
      jest.advanceTimersByTime(GRACE - 20_000);
      expect(mockTournamentManager.recordPairingResult).toHaveBeenCalledWith('t1', 'p1', 'e2');
    });

    test.each([[undefined], [{}], [{ pairingId: 5 }], [{ pairingId: 'nope' }]])('unsubscribe with payload %j changes nothing', (payload) => {
      const { io, timer } = setup();
      fire(page(io, { roomPage: false, tmatchPairingId: 'p1' }), 'tmatch:unsubscribe', payload);
      expect(timer.getSync().running).toBe(true);
    });

    test('a spectator unsubscribing leaves both rooms and pauses nothing', () => {
      const { io, timer } = setup();
      const spec = makeSocket(io, 'u9', 'Watcher', { roomPage: false });
      TournamentMatchHandler.register(io, spec);
      fire(spec, 'tmatch:subscribe', { tournamentId: 't1', pairingId: 'p1' });
      fire(spec, 'tmatch:unsubscribe', { pairingId: 'p1' });
      expect([...spec.rooms].filter((r) => r.includes('p1'))).toEqual([]);
      expect(timer.getSync().running).toBe(true);
    });
  });

  // #568: server-side enforcement — no moves or opening actions while any seated player is in grace.
  test('rejects tmatch:move2 with and without ack with MATCH_INTERRUPTED while opponent is away, then allows once back (#568)', () => {
    const { io, s1, s2 } = setup();
    const match = tournamentState.tournamentGameMap.get('p1');

    // u1 plays a valid opening move before u1 drops (captures moveId for idempotency check).
    const ackBefore = jest.fn();
    fire(s1, 'tmatch:move2', [3, 3, 'm1', 'p1'], ackBefore);
    expect(ackBefore).toHaveBeenCalledWith(expect.objectContaining({ ok: true, moveCount: 1 }));

    // u1 drops while it is u2's turn -> grace starts.
    fire(s1, 'disconnect');

    // u2 tries to move via tmatch:move2 (ack) and tmatch:move2 (no ack): both rejected.
    const ackDuring = jest.fn();
    fire(s2, 'tmatch:move2', [3, 4, 'm2', 'p1'], ackDuring);
    expect(ackDuring).toHaveBeenCalledWith(expect.objectContaining({ code: 'MATCH_INTERRUPTED' }));
    expect(match.engine.moveCount).toBe(1);

    fire(s2, 'tmatch:move2', [3, 4, null, 'p1']);
    expect(sockEmit(s2, 'tmatch:error').data).toMatchObject({ code: 'MATCH_INTERRUPTED' });
    expect(match.engine.moveCount).toBe(1);

    // Idempotent retry of a move that landed before grace still replays its ack cleanly.
    const ackReplay = jest.fn();
    fire(s1, 'tmatch:move2', [3, 3, 'm1', 'p1'], ackReplay);
    expect(ackReplay).toHaveBeenCalledWith(expect.objectContaining({ ok: true, moveCount: 1, duplicate: true }));

    // u1 returns on the match page -> grace clears -> u2 can move again.
    const back = makeSocket(io, 'u1', 'Player One', { tmatchPairingId: 'p1' });
    TournamentMatchHandler.resyncOnConnect(io, back);
    const ackAfter = jest.fn();
    fire(s2, 'tmatch:move2', [3, 4, 'm2', 'p1'], ackAfter);
    expect(ackAfter).toHaveBeenCalledWith(expect.objectContaining({ ok: true, moveCount: 2 }));
    expect(match.engine.moveCount).toBe(2);
  });

  test('rejects tmatch:swap2_place and tmatch:swap2_choice with MATCH_INTERRUPTED during grace (#568)', () => {
    setupTournamentAndPairing({ ruleSwap2: true });
    const io = makeIo();
    TournamentMatchHandler.startMatch(io, 't1', 'p1');
    const s1 = makeSocket(io, 'u1', 'Player One');
    const s2 = makeSocket(io, 'u2', 'Player Two');
    TournamentMatchHandler.register(io, s1);
    TournamentMatchHandler.register(io, s2);
    const match = tournamentState.tournamentGameMap.get('p1');

    // u2 drops during Swap2 opening (u1's turn to place stone 1).
    fire(s2, 'disconnect');

    fire(s1, 'tmatch:swap2_place', { tournamentId: 't1', pairingId: 'p1', x: 3, y: 3 });
    expect(sockEmit(s1, 'tmatch:error').data).toMatchObject({ code: 'MATCH_INTERRUPTED' });
    expect(match.engine.moveCount).toBe(0);

    // u2 returns; u1 places the 3 opening stones so it is u2's swap2_choice turn.
    const back2 = makeSocket(io, 'u2', 'Player Two', { tmatchPairingId: 'p1' });
    TournamentMatchHandler.register(io, back2);
    TournamentMatchHandler.resyncOnConnect(io, back2);
    fire(s1, 'tmatch:swap2_place', { tournamentId: 't1', pairingId: 'p1', x: 3, y: 3 });
    fire(s1, 'tmatch:swap2_place', { tournamentId: 't1', pairingId: 'p1', x: 3, y: 4 });
    fire(s1, 'tmatch:swap2_place', { tournamentId: 't1', pairingId: 'p1', x: 4, y: 3 });
    expect(match.engine.openingPhase).toBe('p2choice');

    // u1 drops -> u2 cannot submit swap2_choice while u1 is away.
    fire(s1, 'disconnect');
    fire(back2, 'tmatch:swap2_choice', { tournamentId: 't1', pairingId: 'p1', choice: 'black' });
    expect(sockEmit(back2, 'tmatch:error').data).toMatchObject({ code: 'MATCH_INTERRUPTED' });
    expect(match.engine.openingPhase).toBe('p2choice');
  });

  describe('F573 multi-tab match control', () => {
    test('second tab on same match is view-only (NOT_CONTROLLING_TAB), tmatch:take_control transfers control, unsubscribe promotes sibling', () => {
      setupTournamentAndPairing();
      const io = makeIo();
      const s1a = makeSocket(io, 'u1', 'Player One', { tmatchPairingId: 'p1' });
      const s1b = makeSocket(io, 'u1', 'Player One', { tmatchPairingId: 'p1' });
      const s2 = makeSocket(io, 'u2', 'Player Two', { tmatchPairingId: 'p1' });
      mockFindSocketsByUserId.mockImplementation((_io, uid, excludeId) => {
        const list = uid === 'u1' ? [s1a, s1b] : uid === 'u2' ? [s2] : [];
        return excludeId ? list.filter((s) => s.id !== excludeId) : list;
      });
      TournamentMatchHandler.register(io, s1a);
      TournamentMatchHandler.register(io, s1b);
      TournamentMatchHandler.register(io, s2);
      TournamentMatchHandler.startMatch(io, 't1', 'p1');

      // s1a got control; s1b is view-only.
      expect(s1a._emitted).toContainEqual({ event: 'tmatch:control', data: { pairingId: 'p1', controlling: true } });
      expect(s1b._emitted).toContainEqual({ event: 'tmatch:control', data: { pairingId: 'p1', controlling: false } });

      // View-only tab cannot move, resign, or offer draw.
      const ackRefused = jest.fn();
      fire(s1b, 'tmatch:move2', [7, 7, 'm1', 'p1'], ackRefused);
      expect(ackRefused).toHaveBeenCalledWith(expect.objectContaining({ error: expect.any(String), code: 'NOT_CONTROLLING_TAB' }));
      fire(s1b, 'tmatch:resign', { tournamentId: 't1', pairingId: 'p1' });
      expect(sockEmit(s1b, 'tmatch:error').data).toMatchObject({ code: 'NOT_CONTROLLING_TAB' });
      s1b._emitted.length = 0;
      fire(s1b, 'tmatch:draw_offer', { tournamentId: 't1', pairingId: 'p1' });
      expect(sockEmit(s1b, 'tmatch:error').data).toMatchObject({ code: 'NOT_CONTROLLING_TAB' });

      // Takeover transfers control to s1b and demotes s1a.
      s1a._emitted.length = 0;
      s1b._emitted.length = 0;
      fire(s1b, 'tmatch:take_control', { tournamentId: 't1', pairingId: 'p1' });
      expect(s1a._emitted).toContainEqual({ event: 'tmatch:control', data: { pairingId: 'p1', controlling: false } });
      expect(s1b._emitted).toContainEqual({ event: 'tmatch:control', data: { pairingId: 'p1', controlling: true } });

      // Now s1b can move and s1a is refused.
      const ackOk = jest.fn();
      fire(s1b, 'tmatch:move2', [7, 7, 'm2', 'p1'], ackOk);
      expect(ackOk).toHaveBeenCalledWith(expect.objectContaining({ ok: true, moveCount: 1 }));
      const ackA = jest.fn();
      fire(s1a, 'tmatch:move2', [8, 8, 'm3', 'p1'], ackA);
      expect(ackA).toHaveBeenCalledWith(expect.objectContaining({ error: expect.any(String), code: 'NOT_CONTROLLING_TAB' }));

      // Unsubscribing controlling s1b auto-promotes s1a without starting disconnect grace.
      s1a._emitted.length = 0;
      fire(s1b, 'tmatch:unsubscribe', { pairingId: 'p1' });
      expect(s1a._emitted).toContainEqual({ event: 'tmatch:control', data: { pairingId: 'p1', controlling: true } });
      expect(tournamentState.tournamentGraceTimers.size).toBe(0);
    });
  });
});
