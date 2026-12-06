/**
 * #560 — the tournament match page sends/receives moves the way the room does: optimistic stone,
 * positional `tmatch:move2` with an ack + one same-moveId retry, positional `tmatch:moved2`,
 * gap → re-subscribe, and an incrementally-appended move list.
 *
 * @jest-environment jsdom
 * @jest-environment-options {"url": "http://localhost/tournament-match.html?tournamentId=t1&pairingId=p1"}
 */
'use strict';
const fs = require('fs');
const path = require('path');
const MovedCodec = require('../js/moved-codec.js');

const BODY_HTML = fs.readFileSync(path.join(__dirname, '..', 'tournament-match.html'), 'utf8')
  .match(/<body[^>]*>([\s\S]*)<\/body>/i)[1];

const P1 = { userId: 'u1', displayName: 'One', color: 'BLACK' };
const P2 = { userId: 'u2', displayName: 'Two', color: 'WHITE' };
let sc, br;

function init(me = 'u1', over = {}) {
  document.body.innerHTML = BODY_HTML;
  window.GvnSession = { requireAuth: jest.fn(), getUser: jest.fn(() => ({ userId: me, displayName: 'X', isGuest: false })) };
  window.t = jest.fn((k) => k);
  window.alert = jest.fn();
  window.requestAnimationFrame = jest.fn((cb) => cb());
  window.audioManager = { playMoveSound: jest.fn(), playTimerTickSound: jest.fn() };
  window.MovedCodec = MovedCodec;
  window.BoardRenderer = class {
    constructor(_c, opts) { this.opts = opts; this.optimisticStone = null; this.setState = jest.fn(); this.resize = jest.fn(); br = this; }
    setOptimisticStone(s) { this.optimisticStone = s; }
  };
  window.SocketClient = class {
    constructor() { this._h = {}; this.emitted = []; this.acks = []; sc = this; }
    emit(ev, d) { this.emitted.push([ev, d]); }
    emitAck(ev, d, ms, cb) { this.acks.push({ ev, d, cb }); }
    onReconnect() {}
    on(ev, cb) { (this._h[ev] = this._h[ev] || []).push(cb); }
    bindStatusBanner() {}
    trigger(ev, p) { (this._h[ev] || []).forEach((cb) => cb(p)); }
  };
  jest.resetModules();
  require('../js/tournament-match.js');
  sc.trigger('tmatch:init', {
    tournamentId: 't1', pairingId: 'p1', status: 'ongoing', boardSize: 15,
    board: Array.from({ length: 15 }, () => Array(15).fill(0)),
    moveCount: 0, moveHistory: [], walls: [], portals: [], firstMoveZones: [],
    currentTurn: 'u1', result: null, swap2: { enabled: false }, players: [P1, P2],
    timer: { black: 300, white: 300 }, timerSync: null, series: null, ...over,
  });
}
const click = (x, y) => br.opts.onCellClick(x, y);
const subs = () => sc.emitted.filter(([ev]) => ev === 'tmatch:subscribe').length;

describe('sending a move', () => {
  test('draws the stone at once and sends one positional move2 [x,y,moveId,pairingId]', () => {
    init();
    click(7, 8);
    expect(br.optimisticStone).toEqual({ x: 7, y: 8, color: 'BLACK' });
    expect(window.audioManager.playMoveSound).toHaveBeenCalledWith(false);
    expect(sc.acks).toHaveLength(1);
    const { ev, d } = sc.acks[0];
    expect(ev).toBe('tmatch:move2');
    expect([d[0], d[1], d[3]]).toEqual([7, 8, 'p1']);
    expect(d[2]).toMatch(/^[0-9a-z]{8}$/);
    expect(sc.emitted.some(([e]) => e === 'tmatch:move')).toBe(false); // the old object event is gone
  });

  test('ack timeout → resend with the SAME moveId; second timeout → re-subscribe', () => {
    init();
    click(7, 8);
    const first = sc.acks[0];
    first.cb(new Error('timeout'));
    expect(sc.acks).toHaveLength(2);
    expect(sc.acks[1].d).toEqual(first.d);
    const before = subs();
    sc.acks[1].cb(new Error('timeout'));
    expect(subs()).toBe(before + 1);
  });

  test('a refused move rolls the overlay back with a quiet chat line, never a blocking alert (like the room)', () => {
    init();
    click(7, 8);
    sc.acks[0].cb(null, { error: 'x', code: 'FORBIDDEN_ZONE' });
    expect(br.optimisticStone).toBeNull();
    expect(window.alert).not.toHaveBeenCalled();
    const sys = document.querySelectorAll('#chat-messages .chat-msg--system');
    expect(sys).toHaveLength(1);
    expect(sys[0].textContent).toContain('err.forbidden_zone');
    expect(sc.acks).toHaveLength(1); // never retried
  });

  // Room parity (game-ui.js onCellClick): a click the client already knows is pointless never leaves the page.
  test.each([
    ['an occupied cell', () => { init(); sc.trigger('tmatch:moved2', MovedCodec.encode({ x: 2, y: 2, color: 'BLACK', moveCount: 1 })); sc.trigger('tmatch:moved2', MovedCodec.encode({ x: 3, y: 3, color: 'WHITE', moveCount: 2 })); click(2, 2); }],
    ['the opponent\'s turn', () => { init('u2'); click(7, 8); }],
    ['a spectator', () => { init('spec'); click(7, 8); }],
  ])('a click on %s sends nothing and shows nothing', (_n, act) => {
    act();
    expect(sc.acks).toHaveLength(0);
    expect(br.optimisticStone).toBeNull();
    expect(window.alert).not.toHaveBeenCalled();
    expect(window.audioManager.playMoveSound).not.toHaveBeenCalledWith(false);
  });

  test('a second click while the first move is in flight is ignored (one optimistic stone at a time)', () => {
    init();
    click(7, 8);
    click(9, 9);
    expect(sc.acks).toHaveLength(1);
    expect(br.optimisticStone).toEqual({ x: 7, y: 8, color: 'BLACK' });
  });

  test('ack timeout / failed retry are told in the chat, not by alert', () => {
    init();
    click(7, 8);
    sc.acks[0].cb(new Error('timeout'));
    sc.acks[1].cb(new Error('timeout'));
    const lines = [...document.querySelectorAll('#chat-messages .chat-msg--system')].map((e) => e.textContent);
    expect(lines).toEqual(['room.move_retrying', 'room.move_failed']);
    expect(window.alert).not.toHaveBeenCalled();
  });

  test('no retry once the game is over (the move itself may have won)', () => {
    init();
    click(7, 8);
    sc.trigger('tmatch:moved2', MovedCodec.encode({ x: 7, y: 8, color: 'BLACK', moveCount: 1, gameOver: true, result: { winner: 'u1' }, timer: { black: 1, white: 2 } }));
    sc.acks[0].cb(new Error('timeout'));
    expect(sc.acks).toHaveLength(1);
  });
});

describe('receiving moved2', () => {
  test('applies the move, clears the overlay, flips the turn, plays the opponent sound', () => {
    init('u2');
    sc.trigger('tmatch:moved2', MovedCodec.encode({ x: 3, y: 4, color: 'BLACK', moveCount: 1, timerSync: { black: 290, white: 300, serverTime: Date.now(), running: true } }));
    const last = br.setState.mock.calls.pop()[0];
    expect(last.board[4][3]).toBe(1);
    expect(last.isMyTurn).toBe(true); // nextTurn derived from the seat list
    expect(window.audioManager.playMoveSound).toHaveBeenCalledWith(true);
  });

  test('the mover keeps the optimistic stone off the board state once confirmed', () => {
    init();
    click(3, 4);
    sc.trigger('tmatch:moved2', MovedCodec.encode({ x: 3, y: 4, color: 'BLACK', moveCount: 1 }));
    expect(br.optimisticStone).toBeNull();
    expect(window.audioManager.playMoveSound).toHaveBeenCalledTimes(1); // only the click sound
  });

  test('a replay of a move already applied is ignored; a gap re-subscribes instead of applying', () => {
    init('u2');
    sc.trigger('tmatch:moved2', MovedCodec.encode({ x: 3, y: 4, color: 'BLACK', moveCount: 1 }));
    const calls = br.setState.mock.calls.length;
    sc.trigger('tmatch:moved2', MovedCodec.encode({ x: 3, y: 4, color: 'BLACK', moveCount: 1 }));
    expect(br.setState.mock.calls.length).toBe(calls);
    const before = subs();
    sc.trigger('tmatch:moved2', MovedCodec.encode({ x: 5, y: 5, color: 'BLACK', moveCount: 3 }));
    expect(subs()).toBe(before + 1);
    expect(br.setState.mock.calls.length).toBe(calls);
  });

  test('tmatch:init (resync) clears a stuck optimistic stone', () => {
    init();
    click(1, 1);
    sc.trigger('tmatch:init', { tournamentId: 't1', pairingId: 'p1', status: 'ongoing', boardSize: 15, board: Array.from({ length: 15 }, () => Array(15).fill(0)), moveCount: 0, moveHistory: [], walls: [], portals: [], firstMoveZones: [], currentTurn: 'u1', swap2: { enabled: false }, players: [P1, P2], timerSync: null, series: null });
    expect(br.optimisticStone).toBeNull();
  });
});

describe('move list', () => {
  test('appends one cell/span per move and equals a full rebuild', () => {
    init('u2');
    const mv = [[1, 1, 'BLACK'], [2, 2, 'WHITE'], [3, 3, 'BLACK'], [4, 4, 'WHITE'], [5, 5, 'BLACK']];
    mv.forEach(([x, y, color], i) => sc.trigger('tmatch:moved2', MovedCodec.encode({ x, y, color, moveCount: i + 1 })));
    const grid = document.getElementById('moves-grid') || document.querySelector('.moves-grid');
    const list = document.querySelector('.moves:not(.moves-grid)') || document.getElementById('move-list');
    const incremental = { g: grid.innerHTML, l: list.innerHTML };
    // a resync rebuilds from moveHistory through the full render
    sc.trigger('tmatch:init', { tournamentId: 't1', pairingId: 'p1', status: 'ongoing', boardSize: 15, board: Array.from({ length: 15 }, () => Array(15).fill(0)), moveCount: 5, moveHistory: mv.map(([x, y, color]) => ({ x, y, color })), walls: [], portals: [], firstMoveZones: [], currentTurn: 'u2', swap2: { enabled: false }, players: [P1, P2], timerSync: null, series: null });
    expect(grid.querySelectorAll('li')).toHaveLength(5);
    const norm = (h) => h.replace(/ class=""/g, '');
    expect(norm(incremental.g)).toBe(norm(grid.innerHTML));
    expect(norm(incremental.l)).toBe(norm(list.innerHTML));
  });
});
