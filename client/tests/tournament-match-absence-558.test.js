/**
 * #558: the mid-series transition overlay shows a countdown to the between-games absence limit.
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
    setState() {}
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

function backLink() {
  return document.getElementById('back-to-tournament');
}

function isLocked() {
  const el = backLink();
  return el.classList.contains('detail-back--disabled') && el.getAttribute('aria-disabled') === 'true';
}


const endedPayload = (absenceUntil) => ({
  pairingId: PAIRING_ID,
  result: { winner: PLAYER1.userId, reason: 'five_in_a_row' },
  series: { seriesComplete: false, scores: [{ displayName: 'a', score: 1 }, { displayName: 'b', score: 0 }], absenceUntil },
});
const el = () => document.getElementById('series-transition-absence');

describe('tournament-match.js absence countdown (#558)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  test('shows the remaining time, ticks down and hides at zero', () => {
    setupPage(PLAYER1.userId);
    loadTournamentMatchModule();
    lastSocketClient.trigger('tmatch:init', basePayload({ series: { seriesMode: 'fixedCount', gameIndex: 0 } }));
    lastSocketClient.trigger('tmatch:ended', endedPayload(Date.now() + 15 * 60 * 1000));
    expect(el().style.display).toBe('');
    expect(window.t).toHaveBeenCalledWith('tmatch.series_absence_countdown', { time: '15:00' });
    jest.advanceTimersByTime(61 * 1000);
    expect(window.t).toHaveBeenCalledWith('tmatch.series_absence_countdown', { time: '13:59' });
    jest.advanceTimersByTime(15 * 60 * 1000);
    expect(el().style.display).toBe('none');
  });

  test('no absenceUntil -> nothing shown', () => {
    setupPage(PLAYER1.userId);
    loadTournamentMatchModule();
    lastSocketClient.trigger('tmatch:init', basePayload({ series: { seriesMode: 'fixedCount', gameIndex: 0 } }));
    lastSocketClient.trigger('tmatch:ended', endedPayload(null));
    expect(el().style.display).toBe('none');
  });

  test('next game starting hides it', () => {
    setupPage(PLAYER1.userId);
    loadTournamentMatchModule();
    lastSocketClient.trigger('tmatch:init', basePayload({ series: { seriesMode: 'fixedCount', gameIndex: 0 } }));
    lastSocketClient.trigger('tmatch:ended', endedPayload(Date.now() + 60000));
    lastSocketClient.trigger('tmatch:init', basePayload({ series: { seriesMode: 'fixedCount', gameIndex: 1 } }));
    jest.advanceTimersByTime(1000);
    expect(document.getElementById('series-transition-overlay').classList.contains('visible')).toBe(false);
    expect(el().style.display).toBe('none');
  });
});
