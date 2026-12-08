/**
 * multi-tab-client.test.js — F573 client-side tests (jsdom):
 *   - SocketClient: in-memory clientId preserved across reconnects, session:logout, session:tab_limit
 *   - GvnSession.assignedMatchUrl: one redirect for tabs open together, again for a reopened tab
 *   - SocketClient: auth.page names the page type
 *   - private-chat.js: silent:true appends message without sound
 *   - game-ui.js + room-socket.js: room:control view-only banner, board lock, takeover emit, sound gating
 *
 * @jest-environment jsdom
 */

'use strict';

const fs = require('fs');
const path = require('path');

const JS = (...p) => fs.readFileSync(path.join(__dirname, '..', 'js', ...p), 'utf8');
const SESSION_SRC = JS('session.js');
const SOCKET_CLIENT_SRC = JS('socket-client.js');
const PRIVATE_CHAT_SRC = JS('private-chat.js').replace(/^import .*$/m, 'const client = window.__client;');
const GAME_UI_SRC = JS('game-ui.js');
const ROOM_SOCKET_SRC = JS('room-socket.js');

function makeMockSocket() {
  const handlers = {};
  const ioHandlers = {};
  return {
    connected: true,
    auth: {},
    handlers,
    ioHandlers,
    on: jest.fn((ev, cb) => { (handlers[ev] = handlers[ev] || []).push(cb); }),
    off: jest.fn(),
    emit: jest.fn(),
    emitAck: jest.fn(),
    connect: jest.fn(),
    disconnect: jest.fn(),
    timeout: jest.fn(() => ({ emit: jest.fn() })),
    io: { on: jest.fn((ev, cb) => { (ioHandlers[ev] = ioHandlers[ev] || []).push(cb); }) },
    fire(ev, ...args) { for (const fn of (handlers[ev] || []).slice()) fn(...args); },
    fireIo(ev, ...args) { for (const fn of (ioHandlers[ev] || []).slice()) fn(...args); },
  };
}

describe('F573 SocketClient multi-tab lifecycle', () => {
  let replaceSpy;

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    delete window.SocketClient;
    window.__gvnSharedClient = null;
    replaceSpy = jest.fn();
    delete window.location;
    window.location = { pathname: '/index.html', search: '', origin: 'http://localhost', replace: replaceSpy, assign: jest.fn() };
    window.t = (k, vars) => (vars && vars.max !== undefined ? `${k}:${vars.max}` : k);
    window.eval(SESSION_SRC);
    window.GvnSession.setUser({ userId: 'u1', displayName: 'Alice', isGuest: false });
    window.eval(SOCKET_CLIENT_SRC);
  });

  test('in-memory clientId is distinct per tab instance and preserved across reconnect_attempt', () => {
    const auths = [];
    const socks = [];
    window.io = (opts) => {
      const s = makeMockSocket();
      s.auth = opts.auth;
      auths.push(opts.auth);
      socks.push(s);
      return s;
    };

    const c1 = new window.SocketClient();
    const c2 = new window.SocketClient();
    expect(typeof auths[0].clientId).toBe('string');
    expect(auths[0].clientId.length).toBeGreaterThan(0);
    expect(auths[0].clientId).not.toBe(auths[1].clientId);

    // Same-tab reconnect preserves its clientId and adds reconnect: true.
    socks[0].fireIo('reconnect_attempt', 1);
    expect(socks[0].auth.clientId).toBe(auths[0].clientId);
    expect(socks[0].auth.reconnect).toBe(true);
    c1.destroy();
    c2.destroy();
  });

  test('session:logout clears GvnSession and redirects to login.html without setting gvn_kicked_notice', () => {
    const sock = makeMockSocket();
    window.io = () => sock;
    const c = new window.SocketClient();

    sock.fire('session:logout', { code: 'SESSION_LOGGED_OUT' });

    expect(window.GvnSession.getUser()).toBeNull();
    expect(sessionStorage.getItem('gvn_kicked_notice')).toBeNull();
    expect(sock.disconnect).toHaveBeenCalled();
    expect(replaceSpy).toHaveBeenCalledWith('login.html');
    expect(c.socket).toBeNull();
  });

  test('session:tab_limit stops reconnecting, renders banner (even if bound later), does NOT clear session or redirect', () => {
    const sock = makeMockSocket();
    let ioCalls = 0;
    window.io = () => { ioCalls++; return sock; };
    const shared = window.SocketClient.shared();
    const tabLimitEv = jest.fn();
    window.addEventListener('gvn:tab_limit', tabLimitEv);

    sock.fire('session:tab_limit', { code: 'TOO_MANY_TABS', limit: 5 });

    expect(tabLimitEv).toHaveBeenCalledTimes(1);
    expect(replaceSpy).not.toHaveBeenCalled();
    expect(window.GvnSession.getUser()).not.toBeNull();
    expect(shared.socket).toBeNull();
    // Late script calling SocketClient.shared() gets the same stopped instance (no reconnect storm).
    expect(window.SocketClient.shared()).toBe(shared);
    expect(ioCalls).toBe(1);

    // Binding the status banner AFTER session:tab_limit arrived still shows the message immediately.
    const banner = document.createElement('div');
    shared.bindStatusBanner(banner);
    expect(banner.classList.contains('visible')).toBe(true);
    expect(banner.textContent).toBe('conn.too_many_tabs:5');
    window.removeEventListener('gvn:tab_limit', tabLimitEv);
  });
});

describe('F573 GvnSession.assignedMatchUrl: once per tab, once for the tabs open together', () => {
  const A = { tournamentId: 't1', pairingId: 'p1' };
  const URL_P1 = 'tournament.html?id=t1&ready=p1';
  const loc = { pathname: '/index.html', search: '' };
  let now;

  /** A browser tab = its own sessionStorage (kept across page loads) + the shared localStorage. */
  function makeTab() {
    const own = {};
    const load = () => {
      sessionStorage.clear();
      for (const [k, v] of Object.entries(own)) sessionStorage.setItem(k, v);
      window.eval(SESSION_SRC); // a page load in this tab
    };
    const save = () => {
      for (const k of Object.keys(own)) delete own[k];
      for (let i = 0; i < sessionStorage.length; i++) own[sessionStorage.key(i)] = sessionStorage.getItem(sessionStorage.key(i));
    };
    const tab = { assigned: (a = A, l = loc) => { load(); const url = window.GvnSession.assignedMatchUrl(a, l); save(); return url; } };
    load(); save();
    return tab;
  }

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    now = 1_800_000_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
  });
  afterEach(() => { jest.restoreAllMocks(); });

  test('tabs open together redirect once, however late the others hear of the assignment', () => {
    const t1 = makeTab();
    const t2 = makeTab();
    const t3 = makeTab();
    now += 60_000;
    expect(t1.assigned()).toBe(URL_P1);
    expect(t1.assigned()).toBeNull();
    expect(t2.assigned()).toBeNull();
    now += 10 * 60_000; // a hidden tab gets no assignments from the HTTP beat until it is shown
    expect(t2.assigned()).toBeNull();
    expect(t3.assigned()).toBeNull();
  });

  test.each([[1000], [60 * 60_000]])('tab closed, site reopened %i ms later: redirected again, once', (gap) => {
    const t1 = makeTab();
    now += 5000;
    expect(t1.assigned()).toBe(URL_P1);
    now += gap;
    const reopened = makeTab();
    now += 3000;
    expect(reopened.assigned()).toBe(URL_P1);
    expect(reopened.assigned()).toBeNull();
  });

  test('a tab already on the check-in page counts as the one redirect', () => {
    const t1 = makeTab();
    const t2 = makeTab();
    expect(t1.assigned(A, { pathname: '/tournament.html', search: '?id=t1' })).toBeNull();
    expect(t2.assigned()).toBeNull();
    expect(t2.assigned({ ...A, pairingId: 'p2' })).toBe('tournament.html?id=t1&ready=p2');
  });

  test('broken shared value: still redirects', () => {
    const t1 = makeTab();
    for (const bad of ['{', 'null', '[]', '5']) {
      localStorage.setItem('gvn_aq_assigned_at', bad);
      expect(t1.assigned({ ...A, pairingId: `p-${bad}` })).not.toBeNull();
    }
  });
});

describe('F573 handshake names the page type', () => {
  test.each([
    ['/', 'lobby'], ['/index.html', 'lobby'], ['/en/', 'lobby'], ['/en/index.html', 'lobby'],
    ['/room.html', 'room'], ['/room', 'room'],
    ['/tournament.html', 'tournament'], ['/tournament-match.html', 'tmatch'],
    ['/en', 'lobby'], ['/en/room.html', 'room'], ['/en/tournament.html', 'tournament'],
  ])('%s → %s', (pathname, page) => {
    let auth;
    delete window.location;
    window.location = { pathname, search: '', origin: 'http://localhost', replace: jest.fn(), assign: jest.fn() };
    window.eval(SESSION_SRC);
    window.GvnSession.setUser({ userId: 'u1', displayName: 'Alice', isGuest: false });
    window.eval(SOCKET_CLIENT_SRC);
    window.io = (opts) => { auth = opts.auth; return makeMockSocket(); };
    const c = new window.SocketClient();
    expect(auth.page).toBe(page);
    c.destroy();
  });
});

describe('F573 private-chat.js silent:true sound dedup', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div id="private-chat-container"></div>
      <div id="modal-online-users"><input id="online-users-search" /><ul id="online-users-list"></ul></div>
    `;
    window.t = (k) => k;
    window.EscapeUtils = require('../js/escape-utils.js');
    window.GvnSession = { getUser: () => ({ userId: 'u2', displayName: 'Bob', isGuest: false }) };
    global.fetch = jest.fn(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ messages: [], hasMore: false }) }));
    window.audioManager = { playMessageSound: jest.fn() };
    const sock = makeMockSocket();
    window.__client = {
      socket: sock,
      on: (ev, cb) => sock.on(ev, cb),
      emit: (ev, data) => sock.emit(ev, data),
      emitAck: jest.fn(),
      getUserInfo: () => ({ userId: 'u2', displayName: 'Bob', isGuest: false }),
    };
    window._dmSock = sock;
    window.eval(PRIVATE_CHAT_SRC);
  });

  test('silent:true delivers DM to chat window without playing sound; audible copy plays sound', () => {
    window._dmSock.fire('private_message:receive', {
      messageId: 'm1', fromUserId: 'u1', fromUsername: 'Alice', conversationWith: 'u1',
      text: 'silent copy', timestamp: Date.now(), silent: true,
    });
    expect(window.audioManager.playMessageSound).not.toHaveBeenCalled();
    expect(document.getElementById('private-chat-container').textContent).toContain('silent copy');

    window._dmSock.fire('private_message:receive', {
      messageId: 'm2', fromUserId: 'u1', fromUsername: 'Alice', conversationWith: 'u1',
      text: 'audible copy', timestamp: Date.now(),
    });
    expect(window.audioManager.playMessageSound).toHaveBeenCalledTimes(1);
    expect(document.getElementById('private-chat-container').textContent).toContain('audible copy');
  });
});

describe('F573 room game-control UI & sound gating (game-ui + room-socket)', () => {
  let mockClient;
  let boardStates;
  let lastOnCellClick;

  beforeEach(() => {
    jest.useFakeTimers();
    document.body.innerHTML = `
      <div id="room-entry-overlay" class="visible"></div>
      <div id="board-area"></div>
      <div id="control-prompt-area"></div>
      <div id="draw-prompt-area"></div>
      <div id="time-prompt-area"></div>
      <div id="undo-prompt-area"></div>
      <div id="confirm-prompt-area"></div>
      <div id="game-controls"></div>
      <ol id="moves-list"></ol>
      <ol id="moves-grid"></ol>
    `;
    boardStates = [];
    lastOnCellClick = null;
    window.t = (k) => k;
    window.showToast = jest.fn();
    window.ChatUI = { appendSystemMessage: jest.fn(), appendChatMessage: jest.fn() };
    window.RoomUI = { updateUI: jest.fn(), renderPlayerCards: jest.fn(), updateCardClocks: jest.fn() };
    window.RoomIntent = { send: jest.fn(() => true) };
    window.TimerSyncCore = {
      clockOffsetMs: () => 0,
      displayShaveSec: () => 0,
      compensatedRemainingSec: () => 60,
      transitDelaySec: () => 0,
      halfRttEma: () => 0,
    };
    window.MovedCodec = {
      encodeMove: (m) => [m.x, m.y, m.moveId],
      decode: (arr) => ({ x: arr[0], y: arr[1], color: arr[2], nextTurn: arr[3], moveCount: arr[4] }),
    };
    window.BoardRenderer = function (_canvas, opts) {
      lastOnCellClick = opts.onCellClick;
      return {
        optimisticStone: null,
        setOptimisticStone: jest.fn(function (s) { this.optimisticStone = s; }),
        setState: jest.fn((st) => boardStates.push(st)),
        resize: jest.fn(),
      };
    };
    window.audioManager = {
      playMoveSound: jest.fn(),
      playTimerTickSound: jest.fn(),
      playWinSound: jest.fn(),
      playLoseSound: jest.fn(),
    };

    const sock = makeMockSocket();
    mockClient = {
      socket: sock,
      on: (ev, cb) => sock.on(ev, cb),
      emit: jest.fn(),
      emitAck: jest.fn(),
      releaseEvents: jest.fn(),
      fire: (ev, data) => sock.fire(ev, data),
    };
    window.RoomClient = mockClient;
    window.RoomState = {
      myUser: { userId: 'u1', displayName: 'Alice', isGuest: false },
      roomData: { roomId: 'r1', settings: { boardSize: 15, winningRule: 'freestyle' }, users: [] },
      myRole: 'player',
      mySlot: 1,
      isReady: false,
      standRequested: false,
      gameState: null,
      controlling: true,
      timerValues: { black: 60, white: 60 },
      halfRttMs: 0,
      drawOfferPending: null,
      timeRequestPending: null,
      undoOfferPending: null,
      predictedTurn: { active: false, forColor: null, snapshotTimerValues: null, switchedAtLocalTs: null },
      boardDisplayMode: 'paper',
      clickMode: 'single',
      boardRenderer: null,
    };
    window.eval(GAME_UI_SRC);
    window.eval(ROOM_SOCKET_SRC);
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  test('room:control false locks board, renders view-only banner with takeControl button, silences audio; true restores play', () => {
    const gs = {
      boardSize: 15,
      board: Array.from({ length: 15 }, () => Array(15).fill(0)),
      walls: [], portals: [], firstMoveZones: [],
      status: 'ongoing',
      currentTurn: 'u1',
      moveCount: 0,
      moveHistory: [],
      players: [
        { userId: 'u1', displayName: 'Alice', color: 'BLACK' },
        { userId: 'u2', displayName: 'Bob', color: 'WHITE' },
      ],
    };
    mockClient.fire('game:init', gs);

    // Initially controlling: board interactive, controls visible, no control prompt.
    expect(boardStates.at(-1)).toMatchObject({ interactive: true, isMyTurn: true, peek: false });
    expect(document.getElementById('game-controls').innerHTML).not.toBe('');
    expect(document.getElementById('control-prompt-area').innerHTML).toBe('');

    // Flip to view-only tab.
    mockClient.fire('room:control', { roomId: 'r1', controlling: false });
    expect(window.RoomState.controlling).toBe(false);
    expect(boardStates.at(-1)).toMatchObject({ interactive: false, isMyTurn: false, peek: true });
    expect(document.getElementById('game-controls').innerHTML).toBe('');
    const promptEl = document.getElementById('control-prompt-area');
    expect(promptEl.textContent).toContain('room.view_only_tab');
    expect(promptEl.querySelector('[data-action="takeControl"]')).not.toBeNull();

    // Board click on view-only tab sends nothing.
    lastOnCellClick(7, 7);
    expect(mockClient.emitAck).not.toHaveBeenCalled();

    // Opponent move + win sound are silenced on view-only tab.
    mockClient.fire('game:moved2', [7, 7, 'BLACK', 'u2', 1]);
    expect(window.audioManager.playMoveSound).not.toHaveBeenCalled();

    // Clicking takeover emits room:take_control.
    window.takeControl();
    expect(mockClient.emit).toHaveBeenCalledWith('room:take_control', { roomId: 'r1' });

    // Flipping back to controlling:true clears prompt and restores controls & board interactivity.
    mockClient.fire('room:control', { roomId: 'r1', controlling: true });
    expect(document.getElementById('control-prompt-area').innerHTML).toBe('');
    expect(document.getElementById('game-controls').innerHTML).not.toBe('');
    expect(boardStates.at(-1)).toMatchObject({ interactive: true, peek: false });

    // Audio plays again once controlling.
    mockClient.fire('game:ended', { result: { winner: 'u1', reason: 'five_in_a_row' } });
    expect(window.audioManager.playWinSound).toHaveBeenCalledTimes(1);
  });
});
