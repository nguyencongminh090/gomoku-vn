/**
 * #566: a seated player's disconnect pauses the clock and locks the board until they return (room parity).
 *
 * @jest-environment jsdom
 * @jest-environment-options {"url": "http://localhost/tournament-match.html?tournamentId=t1&pairingId=p1"}
 */

'use strict';

const fs = require('fs');
const path = require('path');

const HTML_PATH = path.join(__dirname, '..', 'tournament-match.html');
const BODY_HTML = (() => {
  const html = fs.readFileSync(HTML_PATH, 'utf8');
  const match = html.match(/<body[^>]*>([\s\S]*)<\/body>/i);
  if (!match) throw new Error('tournament-match.html: <body> tag not found');
  return match[1];
})();

const PAIRING_ID = 'p1';
const TOURNAMENT_ID = 't1';
const PLAYER1 = { userId: 'u-player-1', displayName: 'Player One', color: 'BLACK' };
const PLAYER2 = { userId: 'u-player-2', displayName: 'Player Two', color: 'WHITE' };

let lastSocketClient;

function basePayload(overrides = {}) {
  return {
    tournamentId: TOURNAMENT_ID,
    pairingId: PAIRING_ID,
    status: 'ongoing',
    boardSize: 15,
    board: [],
    moveCount: 0,
    moveHistory: [],
    walls: [],
    portals: [],
    firstMoveZones: [],
    currentTurn: PLAYER1.userId,
    result: null,
    swap2: { enabled: false },
    players: [PLAYER1, PLAYER2],
    timer: null,
    timerSync: null,
    series: null,
    ...overrides,
  };
}

// Sets up a fresh DOM (from the real page markup) and every global
// tournament-match.js reaches for at module load, as the signed-in identity
// `sessionUserId` — or `null` for a not-signed-in viewer, matched against
// `window.GvnSession.getUser()` returning null.
function setupPage(sessionUserId) {
  document.body.innerHTML = BODY_HTML;

  window.GvnSession = {
    requireAuth: jest.fn(),
    getUser: jest.fn(() => (sessionUserId ? { userId: sessionUserId, displayName: 'Test User', isGuest: false } : null)),
  };
  window.t = jest.fn((key) => key);
  window.requestAnimationFrame = jest.fn();
  window.BoardRenderer = class {
    setState(st) { window.__lastBoardState = st; }
    resize() {}
  };

  lastSocketClient = null;
  window.SocketClient = class {
    constructor() {
      this._handlers = {};
      lastSocketClient = this;
    }
    emit() {}
    onReconnect() {}
    on(event, cb) {
      (this._handlers[event] = this._handlers[event] || []).push(cb);
    }
    bindStatusBanner() {}
    trigger(event, payload) {
      (this._handlers[event] || []).forEach((cb) => cb(payload));
    }
  };
}

function loadTournamentMatchModule() {
  jest.resetModules();
  require('../js/tournament-match.js');
}


const sync = (running) => ({
  black: 300, white: 280, activeColor: 'black', running,
  deadline: running ? Date.now() + 300_000 : null, serverTime: Date.now(),
});
const clockText = () => [...document.querySelectorAll('[data-clock-text]')].map((e) => e.textContent);
const awayToast = () => document.getElementById('away-prompt-area').textContent;
const systemLines = () => [...document.querySelectorAll('#chat-messages .chat-msg--system')].map((e) => e.textContent);

describe('tournament-match.js disconnect grace (#566)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  test('opponent drops: clock freezes, board locks, room string shown; resume unlocks and runs the clock', () => {
    setupPage(PLAYER1.userId);
    loadTournamentMatchModule();
    lastSocketClient.trigger('tmatch:init', basePayload({ timerSync: sync(true) }));
    expect(window.__lastBoardState.interactive).toBe(true);

    lastSocketClient.trigger('tmatch:interrupted', {
      pairingId: PAIRING_ID, playerId: PLAYER2.userId, playerName: PLAYER2.displayName, secondsLeft: 60, timerSync: sync(false),
    });
    expect(window.__lastBoardState.interactive).toBe(false);
    expect(window.t).toHaveBeenCalledWith('room.disconnected', { name: PLAYER2.displayName, seconds: 60 });
    expect(systemLines()).toContain('room.disconnected');
    expect(awayToast()).toContain('room.disconnected'); // visible with the chat sheet closed (phone)
    const frozen = clockText();
    jest.advanceTimersByTime(5_000);
    expect(clockText()).toEqual(frozen); // no local countdown while paused

    lastSocketClient.trigger('tmatch:resumed', {
      pairingId: PAIRING_ID, playerId: PLAYER2.userId, playerName: PLAYER2.displayName, stillAway: [], timerSync: sync(true),
    });
    expect(window.__lastBoardState.interactive).toBe(true);
    expect(systemLines()).toContain('room.reconnected');
    expect(awayToast()).toBe('');
    jest.advanceTimersByTime(3_000);
    expect(clockText()).not.toEqual(frozen);
  });

  test('a spectator gets the named resume line; the board stays locked while someone is still away', () => {
    setupPage('u-viewer');
    loadTournamentMatchModule();
    lastSocketClient.trigger('tmatch:init', basePayload({ timerSync: sync(true) }));
    for (const p of [PLAYER1, PLAYER2]) {
      lastSocketClient.trigger('tmatch:interrupted', { pairingId: PAIRING_ID, playerId: p.userId, playerName: p.displayName, secondsLeft: 60, timerSync: sync(false) });
    }
    lastSocketClient.trigger('tmatch:resumed', {
      pairingId: PAIRING_ID, playerId: PLAYER1.userId, playerName: PLAYER1.displayName, stillAway: [PLAYER2.userId], timerSync: sync(false),
    });
    expect(window.t).toHaveBeenCalledWith('sys.player_reconnected_waiting', { name: PLAYER1.displayName });
    lastSocketClient.trigger('tmatch:resumed', {
      pairingId: PAIRING_ID, playerId: PLAYER2.userId, playerName: PLAYER2.displayName, stillAway: [], timerSync: sync(true),
    });
    expect(window.t).toHaveBeenCalledWith('sys.player_reconnected_resumed', { name: PLAYER2.displayName });
    expect(window.t).not.toHaveBeenCalledWith('room.reconnected');
  });

  test('reload during a pause: tmatch:init.disconnected locks the board and shows who is away', () => {
    setupPage(PLAYER1.userId);
    loadTournamentMatchModule();
    lastSocketClient.trigger('tmatch:init', basePayload({
      timerSync: sync(false),
      disconnected: [{ playerId: PLAYER2.userId, playerName: PLAYER2.displayName, secondsLeft: 42 }],
    }));
    expect(window.__lastBoardState.interactive).toBe(false);
    expect(window.t).toHaveBeenCalledWith('room.disconnected', { name: PLAYER2.displayName, seconds: 42 });
    expect(awayToast()).toContain('room.disconnected');
    lastSocketClient.trigger('tmatch:ended', { pairingId: PAIRING_ID, result: { winner: PLAYER1.userId, reason: 'timeout' }, series: null });
    expect(awayToast()).toBe('');
  });

  test('events for another pairing are ignored', () => {
    setupPage(PLAYER1.userId);
    loadTournamentMatchModule();
    lastSocketClient.trigger('tmatch:init', basePayload({ timerSync: sync(true) }));
    lastSocketClient.trigger('tmatch:interrupted', { pairingId: 'other', playerId: PLAYER2.userId, playerName: 'x', secondsLeft: 60, timerSync: sync(false) });
    expect(window.__lastBoardState.interactive).toBe(true);
  });
});
